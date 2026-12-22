-- =============================================================================
-- Migration 003: Auth Onboarding (Passenger Self-Signup + Admin Driver Onboarding)
-- Idempotent: آمن للتشغيل لأول مرة أو إعادة التشغيل بدون أخطاء.
-- =============================================================================
-- يعتمد على الجداول والـ enums المعرّفة في supabase/schema.sql:
--   - public.profiles (role public.user_role: 'driver' | 'passenger' | 'admin')
--   - public.passenger_profiles (wallet_balance_yer, rating_avg, total_trips)
--   - public.driver_profiles (license_number, national_id, is_verified, status, active_vehicle_id, wallet_balance_yer)
--   - public.vehicles (driver_id, plate_number, brand, model, year, color, category, seats_count, is_active)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Trigger تلقائي لإنشاء ملف الراكب عند تسجيل أي مستخدم جديد في auth.users
--    أمان صارم:
--    - يتجاهل تماماً أي role أو flag قادم من raw_user_meta_data لمنع تصعيد الصلاحيات.
--    - يفرض role = 'passenger' دائماً داخل السيرفر.
--    - يوفر قيماً احتياطية آمنة إذا أُنشئ المستخدم يدوياً من لوحة Supabase بدون metadata
--      حتى لا يفشل إنشاء حساب الأدمن.
--    - غير قابل للاستدعاء كـ RPC من المتصفح (revoke execute from public, anon, authenticated).
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_raw_name text;
  v_full_name text;
  v_raw_phone text;
  v_phone text;
  v_city text;
begin
  v_raw_name := nullif(trim(coalesce(new.raw_user_meta_data->>'full_name', '')), '');
  if v_raw_name is null then
    v_raw_name := nullif(trim(split_part(coalesce(new.email, ''), '@', 1)), '');
  end if;
  if v_raw_name is null or char_length(v_raw_name) < 2 then
    v_full_name := 'مستخدم جديد';
  else
    v_full_name := left(v_raw_name, 120);
  end if;

  v_raw_phone := regexp_replace(coalesce(new.raw_user_meta_data->>'phone', ''), '[^0-9+]', '', 'g');
  if v_raw_phone ~ '^(\+967|967|00967)?0?(7[01378][0-9]{7})$' then
    v_phone := '+967' || substring(v_raw_phone from '(7[01378][0-9]{7})$');
  elsif v_raw_phone <> '' then
    v_phone := left(v_raw_phone, 24);
  else
    -- قيمة احتياطية فريدة عند إنشاء الحساب يدوياً من لوحة Supabase بدون رقم هاتف
    v_phone := 'pending-' || left(replace(new.id::text, '-', ''), 12);
  end if;

  v_city := coalesce(nullif(trim(coalesce(new.raw_user_meta_data->>'city', '')), ''), 'صنعاء');

  -- فرض دور الراكب بشكل ثابت داخل السيرفر (تجاهل أي role في raw_user_meta_data)
  insert into public.profiles (
    id, role, full_name, phone, email, city, is_active
  ) values (
    new.id, 'passenger', v_full_name, v_phone, new.email, v_city, true
  )
  on conflict (id) do nothing;

  insert into public.passenger_profiles (
    id, wallet_balance_yer, rating_avg, total_trips
  ) values (
    new.id, 0, 5.00, 0
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- منع استدعاء دالة الـ Trigger مباشرة كـ RPC من المتصفح
revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 2. ترقية حساب مستخدم موجود إلى سائق مع إنشاء مركبته الأولى (Transaction واحدة)
--    محمية بصلاحية public.is_admin() فقط.
--    ملاحظة أمنية: لا توجد أي دالة لـ anon للتحقق من وجود هاتف أو بريد.
-- -----------------------------------------------------------------------------
create or replace function public.admin_onboard_existing_user_as_driver(
  p_user_id uuid default null,
  p_email text default null,
  p_phone text default null,
  p_full_name text default null,
  p_city text default null,
  p_license_number text default null,
  p_national_id text default null,
  p_is_verified boolean default false,
  p_plate_number text default null,
  p_brand text default null,
  p_model text default null,
  p_year integer default null,
  p_color text default null,
  p_category public.vehicle_category default 'economy',
  p_seats_count integer default 4
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target_id uuid;
  v_profile public.profiles%rowtype;
  v_driver public.driver_profiles%rowtype;
  v_vehicle public.vehicles%rowtype;
  v_clean_email text;
  v_raw_phone text;
  v_norm_phone text;
  v_clean_name text;
  v_clean_city text;
  v_clean_license text;
  v_clean_national text;
  v_clean_plate text;
  v_clean_brand text;
  v_clean_model text;
  v_clean_color text;
begin
  if not public.is_admin() then
    raise exception 'صلاحية الإدارة مطلوبة لترقية الحساب إلى سائق.';
  end if;

  v_clean_email := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_raw_phone := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
  if v_raw_phone ~ '^(\+967|967|00967)?0?(7[01378][0-9]{7})$' then
    v_norm_phone := '+967' || substring(v_raw_phone from '(7[01378][0-9]{7})$');
  else
    v_norm_phone := nullif(v_raw_phone, '');
  end if;

  -- تحديد الحساب المستهدف بالمعرف أو البريد أو الهاتف
  if p_user_id is not null then
    select id into v_target_id from public.profiles where id = p_user_id;
  elsif v_clean_email is not null then
    select p.id into v_target_id
    from public.profiles p
    where lower(coalesce(p.email, '')) = v_clean_email
    limit 1;

    if v_target_id is null then
      select u.id into v_target_id
      from auth.users u
      where lower(coalesce(u.email, '')) = v_clean_email
      limit 1;
    end if;
  elsif v_norm_phone is not null then
    select p.id into v_target_id
    from public.profiles p
    where p.phone = v_norm_phone
       or p.phone = replace(v_norm_phone, '+967', '')
    limit 1;
  else
    raise exception 'يرجى تحديد معرف المستخدم أو البريد الإلكتروني أو رقم الهاتف.';
  end if;

  if v_target_id is null then
    raise exception 'لم يتم العثور على حساب مستخدم مطابق للبيانات المدخلة.';
  end if;

  -- قفل الصف لضمان سلامة المعاملة الذرية
  select * into v_profile from public.profiles where id = v_target_id for update;
  if not found then
    raise exception 'ملف المستخدم غير موجود في جدول profiles.';
  end if;

  if v_profile.role = 'admin' then
    raise exception 'لا يمكن ترقية حساب مدير (admin) إلى حساب سائق.';
  end if;

  if exists (select 1 from public.driver_profiles where id = v_target_id) then
    raise exception 'هذا الحساب مسجّل كسائق بالفعل. استخدم خيار تعديل/إضافة المركبة من تفاصيل السائق.';
  end if;

  -- التحقق من الحقول المطلوبة للسائق والمركبة
  v_clean_license := nullif(trim(coalesce(p_license_number, '')), '');
  v_clean_national := nullif(trim(coalesce(p_national_id, '')), '');
  v_clean_plate := nullif(trim(coalesce(p_plate_number, '')), '');
  v_clean_brand := nullif(trim(coalesce(p_brand, '')), '');
  v_clean_model := nullif(trim(coalesce(p_model, '')), '');
  v_clean_color := nullif(trim(coalesce(p_color, '')), '');
  v_clean_name := coalesce(nullif(trim(coalesce(p_full_name, '')), ''), v_profile.full_name);
  v_clean_city := coalesce(nullif(trim(coalesce(p_city, '')), ''), v_profile.city, 'صنعاء');

  if v_clean_license is null then
    raise exception 'رقم رخصة القيادة مطلوب.';
  end if;
  if v_clean_plate is null or v_clean_brand is null or v_clean_model is null or v_clean_color is null then
    raise exception 'بيانات المركبة كاملة مطلوبة (رقم اللوحة، الماركة، الموديل، اللون).';
  end if;
  if p_year is null or p_year < 1990 or p_year > 2035 then
    raise exception 'سنة صنع المركبة يجب أن تكون بين 1990 و 2035.';
  end if;
  if p_seats_count is null or p_seats_count < 2 or p_seats_count > 12 then
    raise exception 'عدد المقاعد يجب أن يكون بين 2 و 12.';
  end if;

  -- تحديث الدور والبيانات الأساسية في profiles
  update public.profiles
  set
    role = 'driver',
    full_name = v_clean_name,
    phone = coalesce(
      case
        when v_norm_phone is not null and v_profile.phone like 'pending-%' then v_norm_phone
        when v_norm_phone is not null then v_norm_phone
        else null
      end,
      v_profile.phone
    ),
    city = v_clean_city,
    updated_at = now()
  where id = v_target_id
  returning * into v_profile;

  -- إنشاء ملف السائق بحالة OFFLINE ورصيد 0
  insert into public.driver_profiles (
    id, license_number, national_id, is_verified, status, wallet_balance_yer
  ) values (
    v_target_id,
    v_clean_license,
    v_clean_national,
    coalesce(p_is_verified, false),
    'OFFLINE',
    0
  )
  returning * into v_driver;

  -- إنشاء المركبة الأولى وتعيينها كمركبة نشطة
  insert into public.vehicles (
    driver_id, plate_number, brand, model, year, color, category, seats_count, is_active
  ) values (
    v_target_id,
    v_clean_plate,
    v_clean_brand,
    v_clean_model,
    p_year,
    v_clean_color,
    coalesce(p_category, 'economy'),
    p_seats_count,
    true
  )
  returning * into v_vehicle;

  update public.driver_profiles
  set active_vehicle_id = v_vehicle.id
  where id = v_target_id
  returning * into v_driver;

  return jsonb_build_object(
    'driver_id', v_driver.id,
    'vehicle_id', v_vehicle.id,
    'role', v_profile.role,
    'is_verified', v_driver.is_verified,
    'status', v_driver.status
  );
end;
$$;

revoke execute on function public.admin_onboard_existing_user_as_driver(
  uuid, text, text, text, text, text, text, boolean, text, text, text, integer, text, public.vehicle_category, integer
) from public, anon;
grant execute on function public.admin_onboard_existing_user_as_driver(
  uuid, text, text, text, text, text, text, boolean, text, text, text, integer, text, public.vehicle_category, integer
) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. إضافة أو تعديل مركبة سائق وتعيينها كمركبة نشطة (محمية بـ is_admin())
-- -----------------------------------------------------------------------------
create or replace function public.admin_upsert_driver_vehicle(
  p_driver_id uuid,
  p_vehicle_id uuid default null,
  p_plate_number text default null,
  p_brand text default null,
  p_model text default null,
  p_year integer default null,
  p_color text default null,
  p_category public.vehicle_category default 'economy',
  p_seats_count integer default 4,
  p_set_active boolean default true
)
returns public.vehicles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vehicle public.vehicles%rowtype;
  v_clean_plate text;
  v_clean_brand text;
  v_clean_model text;
  v_clean_color text;
begin
  if not public.is_admin() then
    raise exception 'صلاحية الإدارة مطلوبة لإدارة مركبات السائقين.';
  end if;

  if not exists (select 1 from public.driver_profiles where id = p_driver_id for update) then
    raise exception 'ملف السائق غير موجود.';
  end if;

  v_clean_plate := nullif(trim(coalesce(p_plate_number, '')), '');
  v_clean_brand := nullif(trim(coalesce(p_brand, '')), '');
  v_clean_model := nullif(trim(coalesce(p_model, '')), '');
  v_clean_color := nullif(trim(coalesce(p_color, '')), '');

  if v_clean_plate is null or v_clean_brand is null or v_clean_model is null or v_clean_color is null then
    raise exception 'يرجى تعبئة جميع بيانات المركبة (اللوحة، الماركة، الموديل، اللون).';
  end if;
  if p_year is null or p_year < 1990 or p_year > 2035 then
    raise exception 'سنة صنع المركبة يجب أن تكون بين 1990 و 2035.';
  end if;
  if p_seats_count is null or p_seats_count < 2 or p_seats_count > 12 then
    raise exception 'عدد المقاعد يجب أن يكون بين 2 و 12.';
  end if;

  if p_vehicle_id is not null then
    update public.vehicles
    set
      plate_number = v_clean_plate,
      brand = v_clean_brand,
      model = v_clean_model,
      year = p_year,
      color = v_clean_color,
      category = coalesce(p_category, category),
      seats_count = p_seats_count,
      is_active = case when p_set_active then true else is_active end,
      updated_at = now()
    where id = p_vehicle_id
      and driver_id = p_driver_id
    returning * into v_vehicle;

    if not found then
      raise exception 'المركبة غير موجودة أو لا تتبع هذا السائق.';
    end if;
  else
    insert into public.vehicles (
      driver_id, plate_number, brand, model, year, color, category, seats_count, is_active
    ) values (
      p_driver_id,
      v_clean_plate,
      v_clean_brand,
      v_clean_model,
      p_year,
      v_clean_color,
      coalesce(p_category, 'economy'),
      p_seats_count,
      coalesce(p_set_active, true)
    )
    returning * into v_vehicle;
  end if;

  if coalesce(p_set_active, true) then
    update public.vehicles
    set is_active = false, updated_at = now()
    where driver_id = p_driver_id
      and id <> v_vehicle.id
      and is_active = true;

    update public.driver_profiles
    set active_vehicle_id = v_vehicle.id, updated_at = now()
    where id = p_driver_id;
  end if;

  return v_vehicle;
end;
$$;

revoke execute on function public.admin_upsert_driver_vehicle(
  uuid, uuid, text, text, text, integer, text, public.vehicle_category, integer, boolean
) from public, anon;
grant execute on function public.admin_upsert_driver_vehicle(
  uuid, uuid, text, text, text, integer, text, public.vehicle_category, integer, boolean
) to authenticated;

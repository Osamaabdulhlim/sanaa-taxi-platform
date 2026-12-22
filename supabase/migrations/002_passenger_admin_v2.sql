-- =============================================================================
-- تاكسي صنعاء (Sana'a Taxi Platform) — Migration 002: Passenger & Admin v2
-- ترقية آمنة وقابلة لإعادة التشغيل (Idempotent) فوق schema v1 دون فقدان البيانات.
-- العملة: الريال اليمني (YER) — جميع المبالغ INTEGER بدون كسور عشرية.
-- ترتيب أقفال الصفوف الموحّد لمنع Deadlock في جميع دوال RPC:
--   1) public.trips  ->  2) public.driver_profiles  ->  3) public.passenger_profiles
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. جدول ملفات الركاب (public.passenger_profiles) + الحماية + RLS
-- -----------------------------------------------------------------------------
create table if not exists public.passenger_profiles (
  id uuid primary key references public.profiles(id) on delete cascade,
  wallet_balance_yer integer not null default 0 check (wallet_balance_yer >= 0),
  rating_avg numeric(3,2) not null default 5.00 check (rating_avg >= 1.00 and rating_avg <= 5.00),
  total_trips integer not null default 0 check (total_trips >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_passenger_profiles_updated_at on public.passenger_profiles;
create trigger trg_passenger_profiles_updated_at
  before update on public.passenger_profiles
  for each row execute function public.handle_updated_at();

create or replace function public.protect_passenger_sensitive_columns()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.wallet_balance_yer = 0;
      new.rating_avg = 5.00;
      new.total_trips = 0;
    else
      new.id = old.id;
      new.wallet_balance_yer = old.wallet_balance_yer;
      new.rating_avg = old.rating_avg;
      new.total_trips = old.total_trips;
      new.created_at = old.created_at;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_passenger_sensitive_columns on public.passenger_profiles;
create trigger trg_protect_passenger_sensitive_columns
  before insert or update on public.passenger_profiles
  for each row execute function public.protect_passenger_sensitive_columns();

alter table public.passenger_profiles enable row level security;

drop policy if exists "passenger_profiles_select_own_or_admin" on public.passenger_profiles;
create policy "passenger_profiles_select_own_or_admin"
  on public.passenger_profiles for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists "passenger_profiles_insert_own_or_admin" on public.passenger_profiles;
create policy "passenger_profiles_insert_own_or_admin"
  on public.passenger_profiles for insert
  with check (auth.uid() = id or public.is_admin());

drop policy if exists "passenger_profiles_update_own_or_admin" on public.passenger_profiles;
create policy "passenger_profiles_update_own_or_admin"
  on public.passenger_profiles for update
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

-- -----------------------------------------------------------------------------
-- 2. جدول رفض الطلبات (public.trip_rejections) + RLS + دالة reject_trip
-- -----------------------------------------------------------------------------
create table if not exists public.trip_rejections (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  driver_id uuid not null references public.driver_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint uq_trip_rejections_trip_driver unique (trip_id, driver_id)
);

create index if not exists idx_trip_rejections_driver_trip
  on public.trip_rejections (driver_id, trip_id);

alter table public.trip_rejections enable row level security;

drop policy if exists "trip_rejections_select_own_or_admin" on public.trip_rejections;
create policy "trip_rejections_select_own_or_admin"
  on public.trip_rejections for select
  using (auth.uid() = driver_id or public.is_admin());

drop policy if exists "trip_rejections_insert_own_driver" on public.trip_rejections;
create policy "trip_rejections_insert_own_driver"
  on public.trip_rejections for insert
  with check (
    auth.uid() = driver_id
    and exists (select 1 from public.driver_profiles dp where dp.id = auth.uid())
  );

drop policy if exists "trip_rejections_delete_admin_only" on public.trip_rejections;
create policy "trip_rejections_delete_admin_only"
  on public.trip_rejections for delete
  using (public.is_admin());

create or replace function public.reject_trip(p_trip_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_driver_id uuid := auth.uid();
begin
  if v_driver_id is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  if p_trip_id is null then
    raise exception 'معرّف الرحلة غير صالح.';
  end if;

  if not exists (select 1 from public.driver_profiles where id = v_driver_id) then
    raise exception 'حساب السائق غير موجود.';
  end if;

  if not exists (select 1 from public.trips where id = p_trip_id) then
    return;
  end if;

  insert into public.trip_rejections (trip_id, driver_id)
  values (p_trip_id, v_driver_id)
  on conflict (trip_id, driver_id) do nothing;
end;
$$;

revoke execute on function public.reject_trip(uuid) from public, anon;
grant execute on function public.reject_trip(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. تضييق سياسة INSERT المباشرة على جدول trips لتصبح للأدمن فقط
--    (الراكب ينشئ الطلبات حصرياً عبر create_trip_request)
-- -----------------------------------------------------------------------------
drop policy if exists "trips_insert_passenger_or_admin" on public.trips;
drop policy if exists "trips_insert_admin_only" on public.trips;
create policy "trips_insert_admin_only"
  on public.trips for insert
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 4. إغلاق كشف جميع مواقع السائقين عبر public_driver_cards
--    وتوفير get_nearby_drivers و get_assigned_driver_card
-- -----------------------------------------------------------------------------
create or replace view public.public_driver_cards as
select
  dp.id,
  p.full_name,
  p.avatar_url,
  dp.is_verified,
  dp.status,
  dp.rating_avg,
  dp.total_trips,
  dp.current_lat,
  dp.current_lng,
  dp.last_location_updated_at,
  v.plate_number as vehicle_plate_number,
  v.brand as vehicle_brand,
  v.model as vehicle_model,
  v.year as vehicle_year,
  v.color as vehicle_color,
  v.category as vehicle_category
from public.driver_profiles dp
join public.profiles p on p.id = dp.id
left join public.vehicles v on v.id = dp.active_vehicle_id
where public.is_admin()
  and p.is_active = true
  and dp.status <> 'SUSPENDED';

revoke all on public.public_driver_cards from public, anon, authenticated;

-- إرجاع السائقين الموثّقين المتاحين (ONLINE_IDLE) القريبين فقط بدون أي حقول حساسة
create or replace function public.get_nearby_drivers(
  p_lat double precision,
  p_lng double precision,
  p_radius_km numeric default 5
)
returns table (
  id uuid,
  full_name text,
  avatar_url text,
  rating_avg numeric(3,2),
  total_trips integer,
  current_lat double precision,
  current_lng double precision,
  distance_km numeric(8,2),
  vehicle_brand text,
  vehicle_model text,
  vehicle_year integer,
  vehicle_color text,
  vehicle_category public.vehicle_category
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_radius numeric;
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'الإحداثيات المرسلة غير صالحة.';
  end if;

  v_radius := least(greatest(coalesce(p_radius_km, 5), 0.5), 25);

  return query
  with candidates as (
    select
      dp.id,
      p.full_name,
      p.avatar_url,
      dp.rating_avg,
      dp.total_trips,
      dp.current_lat,
      dp.current_lng,
      (
        6371 * 2 * asin(
          sqrt(
            least(
              1.0,
              power(sin(radians((dp.current_lat - p_lat) / 2)), 2) +
              cos(radians(p_lat)) * cos(radians(dp.current_lat)) *
              power(sin(radians((dp.current_lng - p_lng) / 2)), 2)
            )
          )
        )
      )::numeric as calc_distance_km,
      v.brand as vehicle_brand,
      v.model as vehicle_model,
      v.year as vehicle_year,
      v.color as vehicle_color,
      v.category as vehicle_category
    from public.driver_profiles dp
    join public.profiles p on p.id = dp.id
    join public.vehicles v on v.id = dp.active_vehicle_id and v.is_active = true
    where dp.is_verified = true
      and dp.status = 'ONLINE_IDLE'
      and p.is_active = true
      and dp.current_lat is not null
      and dp.current_lng is not null
  )
  select
    c.id,
    c.full_name,
    c.avatar_url,
    c.rating_avg,
    c.total_trips,
    c.current_lat,
    c.current_lng,
    round(c.calc_distance_km, 2)::numeric(8,2) as distance_km,
    c.vehicle_brand,
    c.vehicle_model,
    c.vehicle_year,
    c.vehicle_color,
    c.vehicle_category
  from candidates c
  where c.calc_distance_km <= v_radius
  order by c.calc_distance_km asc
  limit 30;
end;
$$;

revoke execute on function public.get_nearby_drivers(double precision, double precision, numeric) from public, anon;
grant execute on function public.get_nearby_drivers(double precision, double precision, numeric) to authenticated;

-- إرجاع بطاقة السائق المعيّن وموقعه الحي للراكب صاحب الرحلة أو الأدمن فقط
create or replace function public.get_assigned_driver_card(p_trip_id uuid)
returns table (
  trip_id uuid,
  driver_id uuid,
  full_name text,
  avatar_url text,
  driver_phone text,
  rating_avg numeric(3,2),
  total_trips integer,
  current_lat double precision,
  current_lng double precision,
  last_location_updated_at timestamptz,
  vehicle_plate_number text,
  vehicle_brand text,
  vehicle_model text,
  vehicle_year integer,
  vehicle_color text,
  vehicle_category public.vehicle_category
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_trip public.trips%rowtype;
begin
  if v_user_id is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  select * into v_trip
  from public.trips
  where id = p_trip_id;

  if not found then
    return;
  end if;

  if v_trip.passenger_id is distinct from v_user_id and not public.is_admin() then
    raise exception 'غير مصرح لك بعرض بيانات سائق هذه الرحلة.';
  end if;

  if v_trip.driver_id is null then
    return;
  end if;

  return query
  select
    v_trip.id as trip_id,
    dp.id as driver_id,
    p.full_name,
    p.avatar_url,
    p.phone as driver_phone,
    dp.rating_avg,
    dp.total_trips,
    dp.current_lat,
    dp.current_lng,
    dp.last_location_updated_at,
    v.plate_number as vehicle_plate_number,
    v.brand as vehicle_brand,
    v.model as vehicle_model,
    v.year as vehicle_year,
    v.color as vehicle_color,
    v.category as vehicle_category
  from public.driver_profiles dp
  join public.profiles p on p.id = dp.id
  left join public.vehicles v on v.id = coalesce(v_trip.vehicle_id, dp.active_vehicle_id)
  where dp.id = v_trip.driver_id;
end;
$$;

revoke execute on function public.get_assigned_driver_card(uuid) from public, anon;
grant execute on function public.get_assigned_driver_card(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. دالة إنشاء طلب رحلة من السيرفر (create_trip_request)
-- -----------------------------------------------------------------------------
create or replace function public.create_trip_request(
  p_pickup_address text,
  p_pickup_lat double precision,
  p_pickup_lng double precision,
  p_dropoff_address text,
  p_dropoff_lat double precision,
  p_dropoff_lng double precision,
  p_trip_distance_km numeric,
  p_estimated_duration_min integer,
  p_requested_vehicle_category public.vehicle_category default 'economy',
  p_payment_method public.trip_payment_method default 'cash',
  p_pickup_landmark text default null,
  p_dropoff_landmark text default null
)
returns public.trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_passenger_id uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_passenger public.passenger_profiles%rowtype;
  v_rule public.pricing_rules%rowtype;
  v_raw_fare numeric;
  v_floored_fare numeric;
  v_straight_km numeric;
  v_estimated_fare_yer integer;
  v_trip public.trips%rowtype;
begin
  if v_passenger_id is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  if nullif(trim(coalesce(p_pickup_address, '')), '') is null
     or nullif(trim(coalesce(p_dropoff_address, '')), '') is null then
    raise exception 'يرجى تحديد عنوان الانطلاق وعنوان الوجهة.';
  end if;

  if p_pickup_lat not between -90 and 90 or p_pickup_lng not between -180 and 180
     or p_dropoff_lat not between -90 and 90 or p_dropoff_lng not between -180 and 180 then
    raise exception 'إحداثيات الرحلة غير صالحة.';
  end if;

  if p_trip_distance_km is null or p_trip_distance_km <= 0 then
    raise exception 'مسافة الرحلة التقديرية غير صالحة.';
  end if;

  -- التحقق من أن المسافة المرسلة لا تقل عن 80% من مسافة Haversine المستقيمة
  v_straight_km := (
    6371 * 2 * asin(
      sqrt(
        least(
          1.0,
          power(sin(radians((p_dropoff_lat - p_pickup_lat) / 2)), 2) +
          cos(radians(p_pickup_lat)) * cos(radians(p_dropoff_lat)) *
          power(sin(radians((p_dropoff_lng - p_pickup_lng) / 2)), 2)
        )
      )
    )
  )::numeric;

  if v_straight_km > 0.2 and p_trip_distance_km < (v_straight_km * 0.8) then
    raise exception 'المسافة التقديرية (% كم) أقل بشكل غير منطقي من المسافة المستقيمة بين النقطتين (% كم).',
      round(p_trip_distance_km, 2), round(v_straight_km, 2);
  end if;

  if p_estimated_duration_min is null or p_estimated_duration_min <= 0 then
    raise exception 'مدة الرحلة التقديرية غير صالحة.';
  end if;

  select * into v_profile
  from public.profiles
  where id = v_passenger_id
    and is_active = true;

  if not found then
    raise exception 'حساب المستخدم غير موجود أو غير مفعّل.';
  end if;

  -- إنشاء سجل passenger_profiles إن لم يوجد ثم قفله لمنع طلبَين متزامنَين
  insert into public.passenger_profiles (id)
  values (v_passenger_id)
  on conflict (id) do nothing;

  select * into v_passenger
  from public.passenger_profiles
  where id = v_passenger_id
  for update;

  if exists (
    select 1
    from public.trips t
    where t.passenger_id = v_passenger_id
      and t.status in ('PENDING', 'EN_ROUTE_TO_PICKUP', 'ARRIVED_AT_PICKUP', 'IN_PROGRESS')
  ) then
    raise exception 'لديك طلب رحلة معلّق أو رحلة نشطة بالفعل.';
  end if;

  -- حساب الأجرة التقديرية داخل السيرفر فقط (عدم الوثوق بأي أجرة مرسلة من العميل)
  select * into v_rule
  from public.pricing_rules
  where is_active = true
    and city = coalesce(nullif(trim(v_profile.city), ''), 'صنعاء')
    and vehicle_category = p_requested_vehicle_category
  order by effective_from desc
  limit 1;

  if v_rule.id is null then
    select * into v_rule
    from public.pricing_rules
    where is_active = true
      and vehicle_category = p_requested_vehicle_category
    order by effective_from desc
    limit 1;
  end if;

  if v_rule.id is null then
    raise exception 'لا توجد قاعدة تسعيرة فعّالة لهذه الفئة حالياً.';
  end if;

  if v_rule.rounding_step_yer is null or v_rule.rounding_step_yer <= 0 then
    raise exception 'إعداد خطوة التقريب في قاعدة التسعيرة غير صالح.';
  end if;

  v_raw_fare := v_rule.base_fare_yer
    + (p_trip_distance_km * v_rule.per_km_yer)
    + (p_estimated_duration_min * v_rule.per_minute_yer);
  v_floored_fare := greatest(v_raw_fare, v_rule.minimum_fare_yer);
  v_estimated_fare_yer := (round(v_floored_fare / v_rule.rounding_step_yer) * v_rule.rounding_step_yer)::integer;

  if p_payment_method = 'wallet' and v_passenger.wallet_balance_yer < v_estimated_fare_yer then
    raise exception 'رصيد المحفظة غير كافٍ (% ر.ي) لتغطية الأجرة التقديرية (% ر.ي).',
      v_passenger.wallet_balance_yer, v_estimated_fare_yer;
  end if;

  insert into public.trips (
    passenger_id,
    driver_id,
    vehicle_id,
    pricing_rule_id,
    requested_vehicle_category,
    status,
    currency,
    pickup_address,
    pickup_landmark,
    pickup_lat,
    pickup_lng,
    dropoff_address,
    dropoff_landmark,
    dropoff_lat,
    dropoff_lng,
    trip_distance_km,
    estimated_duration_min,
    estimated_fare_yer,
    payment_method,
    passenger_name_snapshot,
    passenger_phone_snapshot,
    requested_at
  )
  values (
    v_passenger_id,
    null,
    null,
    v_rule.id,
    p_requested_vehicle_category,
    'PENDING',
    'YER',
    trim(p_pickup_address),
    nullif(trim(coalesce(p_pickup_landmark, '')), ''),
    p_pickup_lat,
    p_pickup_lng,
    trim(p_dropoff_address),
    nullif(trim(coalesce(p_dropoff_landmark, '')), ''),
    p_dropoff_lat,
    p_dropoff_lng,
    round(p_trip_distance_km, 2),
    p_estimated_duration_min,
    v_estimated_fare_yer,
    p_payment_method,
    v_profile.full_name,
    v_profile.phone,
    now()
  )
  returning * into v_trip;

  return v_trip;
end;
$$;

revoke execute on function public.create_trip_request(
  text, double precision, double precision,
  text, double precision, double precision,
  numeric, integer, public.vehicle_category, public.trip_payment_method,
  text, text
) from public, anon;
grant execute on function public.create_trip_request(
  text, double precision, double precision,
  text, double precision, double precision,
  numeric, integer, public.vehicle_category, public.trip_payment_method,
  text, text
) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. تحديث accept_trip و complete_trip بترتيب الأقفال الموحّد:
--    trips -> driver_profiles -> passenger_profiles
-- -----------------------------------------------------------------------------
create or replace function public.accept_trip(p_trip_id uuid)
returns public.trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_driver_id uuid := auth.uid();
  v_trip public.trips%rowtype;
  v_driver public.driver_profiles%rowtype;
  v_vehicle_category public.vehicle_category;
  v_has_active_trip boolean;
begin
  if v_driver_id is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  -- (1) قفل صف الرحلة أولاً
  select * into v_trip
  from public.trips
  where id = p_trip_id
    and status = 'PENDING'
    and driver_id is null
  for update;

  if not found then
    raise exception 'عذراً، لم تعد هذه الرحلة متاحة أو تم قبولها من سائق آخر.';
  end if;

  -- (2) قفل صف السائق ثانياً
  select * into v_driver
  from public.driver_profiles
  where id = v_driver_id
  for update;

  if not found then
    raise exception 'حساب السائق غير موجود.';
  end if;

  if not v_driver.is_verified then
    raise exception 'حساب السائق غير موثّق بعد لقبول الرحلات.';
  end if;

  if v_driver.status = 'SUSPENDED' then
    raise exception 'حساب السائق موقوف حالياً.';
  end if;

  if v_driver.status <> 'ONLINE_IDLE' then
    raise exception 'يجب أن تكون متصلاً ومتاحاً (ONLINE_IDLE) لقبول الطلبات.';
  end if;

  if v_driver.active_vehicle_id is null then
    raise exception 'لا توجد مركبة نشطة مرتبطة بحساب السائق.';
  end if;

  select category into v_vehicle_category
  from public.vehicles
  where id = v_driver.active_vehicle_id
    and driver_id = v_driver_id
    and is_active = true;

  if v_vehicle_category is null then
    raise exception 'المركبة المرتبطة بحساب السائق غير فعّالة.';
  end if;

  if v_vehicle_category <> v_trip.requested_vehicle_category then
    raise exception 'فئة مركبتك لا تطابق الفئة المطلوبة لهذه الرحلة.';
  end if;

  select exists (
    select 1
    from public.trips
    where driver_id = v_driver_id
      and status in ('EN_ROUTE_TO_PICKUP', 'ARRIVED_AT_PICKUP', 'IN_PROGRESS')
  ) into v_has_active_trip;

  if v_has_active_trip then
    raise exception 'لديك رحلة نشطة بالفعل. يرجى إكمالها قبل قبول طلب جديد.';
  end if;

  update public.trips
  set
    driver_id = v_driver_id,
    vehicle_id = v_driver.active_vehicle_id,
    status = 'EN_ROUTE_TO_PICKUP',
    accepted_at = now()
  where id = p_trip_id
  returning * into v_trip;

  update public.driver_profiles
  set status = 'BUSY'
  where id = v_driver_id;

  return v_trip;
end;
$$;

revoke execute on function public.accept_trip(uuid) from public, anon;
grant execute on function public.accept_trip(uuid) to authenticated;

create or replace function public.complete_trip(
  p_trip_id uuid,
  p_actual_distance_km numeric,
  p_actual_duration_min integer
)
returns public.trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_driver_id uuid := auth.uid();
  v_trip public.trips%rowtype;
  v_rule public.pricing_rules%rowtype;
  v_driver public.driver_profiles%rowtype;
  v_passenger public.passenger_profiles%rowtype;
  v_raw_fare numeric;
  v_floored_fare numeric;
  v_final_fare_yer integer;
  v_commission_yer integer;
  v_driver_earning_yer integer;
  v_new_driver_balance_yer integer;
  v_new_passenger_balance_yer integer;
  v_ref text;
begin
  if v_driver_id is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  if p_actual_distance_km is null or p_actual_distance_km < 0 then
    raise exception 'المسافة الفعلية للرحلة غير صالحة.';
  end if;

  if p_actual_duration_min is null or p_actual_duration_min < 0 then
    raise exception 'المدة الفعلية للرحلة غير صالحة.';
  end if;

  -- TODO (شرط قبل الإطلاق التجاري الكامل):
  -- التحقق من تطابق p_actual_distance_km و p_actual_duration_min مع مسار GPS الحقيقي
  -- المسجّل على السيرفر لمنع التلاعب بالأجرة النهائية.

  -- (1) قفل صف الرحلة أولاً
  select * into v_trip
  from public.trips
  where id = p_trip_id
    and driver_id = v_driver_id
    and status = 'IN_PROGRESS'
  for update;

  if not found then
    raise exception 'الرحلة غير موجودة أو ليست في حالة قيد التنفيذ لهذا السائق.';
  end if;

  -- (2) قفل صف السائق ثانياً
  select * into v_driver
  from public.driver_profiles
  where id = v_driver_id
  for update;

  -- (3) ضمان وجود وقفل صف الراكب ثالثاً (ترتيب أقفال موحّد يمنع Deadlock)
  insert into public.passenger_profiles (id)
  values (v_trip.passenger_id)
  on conflict (id) do nothing;

  select * into v_passenger
  from public.passenger_profiles
  where id = v_trip.passenger_id
  for update;

  if v_trip.pricing_rule_id is not null then
    select * into v_rule
    from public.pricing_rules
    where id = v_trip.pricing_rule_id;
  end if;

  if v_rule.id is null then
    select * into v_rule
    from public.pricing_rules
    where is_active = true
      and vehicle_category = v_trip.requested_vehicle_category
    order by effective_from desc
    limit 1;
  end if;

  if v_rule.id is null then
    raise exception 'لا توجد قاعدة تسعيرة فعالة لحساب أجرة هذه الرحلة.';
  end if;

  -- حساب الأجرة والعمولة داخل السيرفر (مطابق تماماً لـ src/utils/pricing.ts)
  v_raw_fare := v_rule.base_fare_yer
    + (p_actual_distance_km * v_rule.per_km_yer)
    + (p_actual_duration_min * v_rule.per_minute_yer);

  v_floored_fare := greatest(v_raw_fare, v_rule.minimum_fare_yer);
  v_final_fare_yer := (round(v_floored_fare / v_rule.rounding_step_yer) * v_rule.rounding_step_yer)::integer;
  v_commission_yer := round(v_final_fare_yer * v_rule.commission_rate)::integer;
  v_driver_earning_yer := v_final_fare_yer - v_commission_yer;

  v_new_driver_balance_yer := v_driver.wallet_balance_yer;
  v_new_passenger_balance_yer := v_passenger.wallet_balance_yer;
  v_ref := 'TRIP-' || upper(left(replace(v_trip.id::text, '-', ''), 8));

  if v_trip.payment_method = 'cash' then
    -- الدفع النقدي: استلم السائق كامل المبلغ نقداً، لذا يُخصم فقط قيد العمولة السالب من السائق
    if v_commission_yer > 0 then
      v_new_driver_balance_yer := v_new_driver_balance_yer - v_commission_yer;

      insert into public.wallet_transactions (
        profile_id, trip_id, type, currency, amount_yer, balance_after_yer, description, reference_code
      ) values (
        v_driver_id,
        v_trip.id,
        'COMMISSION_DEDUCTION',
        'YER',
        -v_commission_yer,
        v_new_driver_balance_yer,
        'خصم عمولة المنصة لرحلة نقدية',
        v_ref
      );
    end if;
  else
    -- الدفع عبر المحفظة: التحقق من كفاية رصيد الراكب ثم الخصم الذري وتسجيل القيود للطرفين
    if v_new_passenger_balance_yer < v_final_fare_yer then
      raise exception 'رصيد محفظة الراكب غير كافٍ (% ر.ي) لسداد الأجرة النهائية (% ر.ي).',
        v_new_passenger_balance_yer, v_final_fare_yer;
    end if;

    if v_final_fare_yer > 0 then
      v_new_passenger_balance_yer := v_new_passenger_balance_yer - v_final_fare_yer;

      insert into public.wallet_transactions (
        profile_id, trip_id, type, currency, amount_yer, balance_after_yer, description, reference_code
      ) values (
        v_trip.passenger_id,
        v_trip.id,
        'ADJUSTMENT',
        'YER',
        -v_final_fare_yer,
        v_new_passenger_balance_yer,
        'دفع أجرة رحلة عبر المحفظة',
        v_ref
      );

      v_new_driver_balance_yer := v_new_driver_balance_yer + v_final_fare_yer;

      insert into public.wallet_transactions (
        profile_id, trip_id, type, currency, amount_yer, balance_after_yer, description, reference_code
      ) values (
        v_driver_id,
        v_trip.id,
        'TRIP_EARNING',
        'YER',
        v_final_fare_yer,
        v_new_driver_balance_yer,
        'إيراد رحلة مدفوعة عبر المحفظة',
        v_ref
      );
    end if;

    if v_commission_yer > 0 then
      v_new_driver_balance_yer := v_new_driver_balance_yer - v_commission_yer;

      insert into public.wallet_transactions (
        profile_id, trip_id, type, currency, amount_yer, balance_after_yer, description, reference_code
      ) values (
        v_driver_id,
        v_trip.id,
        'COMMISSION_DEDUCTION',
        'YER',
        -v_commission_yer,
        v_new_driver_balance_yer,
        'خصم عمولة المنصة لرحلة محفظة',
        v_ref
      );
    end if;
  end if;

  update public.trips
  set
    pricing_rule_id = v_rule.id,
    trip_distance_km = round(p_actual_distance_km, 2),
    actual_duration_min = p_actual_duration_min,
    final_fare_yer = v_final_fare_yer,
    commission_yer = v_commission_yer,
    driver_earning_yer = v_driver_earning_yer,
    status = 'COMPLETED',
    completed_at = now()
  where id = v_trip.id
  returning * into v_trip;

  update public.driver_profiles
  set
    wallet_balance_yer = v_new_driver_balance_yer,
    total_trips = total_trips + 1,
    status = case when status = 'SUSPENDED' then 'SUSPENDED' else 'ONLINE_IDLE' end
  where id = v_driver_id;

  update public.passenger_profiles
  set
    wallet_balance_yer = v_new_passenger_balance_yer,
    total_trips = total_trips + 1
  where id = v_trip.passenger_id;

  return v_trip;
end;
$$;

revoke execute on function public.complete_trip(uuid, numeric, integer) from public, anon;
grant execute on function public.complete_trip(uuid, numeric, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. تحديث get_available_pending_trips (مطابقة الفئة + الأقدم أولاً + استبعاد المرفوضة)
-- -----------------------------------------------------------------------------
create or replace function public.get_available_pending_trips()
returns table (
  id uuid,
  passenger_id uuid,
  driver_id uuid,
  vehicle_id uuid,
  pricing_rule_id uuid,
  requested_vehicle_category public.vehicle_category,
  status public.trip_status,
  currency text,
  pickup_address text,
  pickup_landmark text,
  pickup_lat double precision,
  pickup_lng double precision,
  dropoff_address text,
  dropoff_landmark text,
  dropoff_lat double precision,
  dropoff_lng double precision,
  pickup_distance_km numeric(8,2),
  pickup_eta_min integer,
  trip_distance_km numeric(8,2),
  estimated_duration_min integer,
  actual_duration_min integer,
  estimated_fare_yer integer,
  final_fare_yer integer,
  commission_yer integer,
  driver_earning_yer integer,
  payment_method public.trip_payment_method,
  cancelled_by public.trip_cancelled_by,
  cancel_reason text,
  passenger_name_snapshot text,
  passenger_phone_snapshot text,
  passenger_rating smallint,
  driver_rating smallint,
  requested_at timestamptz,
  accepted_at timestamptz,
  arrived_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_driver_id uuid := auth.uid();
  v_driver_category public.vehicle_category;
begin
  if v_driver_id is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  -- التحقق من أهلية السائق ووجود مركبة نشطة ومطابقة الفئة
  select v.category into v_driver_category
  from public.driver_profiles dp
  join public.vehicles v
    on v.id = dp.active_vehicle_id
   and v.driver_id = dp.id
   and v.is_active = true
  where dp.id = v_driver_id
    and dp.is_verified = true
    and dp.status = 'ONLINE_IDLE';

  if v_driver_category is null then
    return;
  end if;

  return query
  select
    t.id,
    t.passenger_id,
    t.driver_id,
    t.vehicle_id,
    t.pricing_rule_id,
    t.requested_vehicle_category,
    t.status,
    t.currency,
    t.pickup_address,
    t.pickup_landmark,
    t.pickup_lat,
    t.pickup_lng,
    t.dropoff_address,
    t.dropoff_landmark,
    t.dropoff_lat,
    t.dropoff_lng,
    t.pickup_distance_km,
    t.pickup_eta_min,
    t.trip_distance_km,
    t.estimated_duration_min,
    t.actual_duration_min,
    t.estimated_fare_yer,
    t.final_fare_yer,
    t.commission_yer,
    t.driver_earning_yer,
    t.payment_method,
    t.cancelled_by,
    t.cancel_reason,
    t.passenger_name_snapshot,
    null::text as passenger_phone_snapshot, -- محجوب قبل القبول لحماية خصوصية الراكب
    t.passenger_rating,
    t.driver_rating,
    t.requested_at,
    t.accepted_at,
    t.arrived_at,
    t.started_at,
    t.completed_at,
    t.cancelled_at,
    t.updated_at
  from public.trips t
  where t.status = 'PENDING'
    and t.driver_id is null
    and t.requested_vehicle_category = v_driver_category
    and not exists (
      select 1
      from public.trip_rejections tr
      where tr.trip_id = t.id
        and tr.driver_id = v_driver_id
    )
  order by t.requested_at asc
  limit 10;
end;
$$;

revoke execute on function public.get_available_pending_trips() from public, anon;
grant execute on function public.get_available_pending_trips() to authenticated;

-- -----------------------------------------------------------------------------
-- 8. دوال الراكب والتقييم
-- -----------------------------------------------------------------------------
create or replace function public.cancel_trip_by_passenger(
  p_trip_id uuid,
  p_reason text default null
)
returns public.trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_passenger_id uuid := auth.uid();
  v_trip public.trips%rowtype;
begin
  if v_passenger_id is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  -- (1) قفل صف الرحلة أولاً
  select * into v_trip
  from public.trips
  where id = p_trip_id
  for update;

  if not found then
    raise exception 'الرحلة غير موجودة.';
  end if;

  if v_trip.passenger_id is distinct from v_passenger_id and not public.is_admin() then
    raise exception 'غير مصرح لك بإلغاء هذه الرحلة.';
  end if;

  if v_trip.status not in ('PENDING', 'EN_ROUTE_TO_PICKUP', 'ARRIVED_AT_PICKUP') then
    raise exception 'لا يمكن إلغاء الرحلة في حالتها الحالية (%).', v_trip.status;
  end if;

  update public.trips
  set
    status = 'CANCELLED',
    cancelled_by = 'passenger',
    cancel_reason = nullif(trim(coalesce(p_reason, '')), ''),
    cancelled_at = now()
  where id = p_trip_id
  returning * into v_trip;

  -- (2) قفل وإعادة السائق المعيّن إلى ONLINE_IDLE (ما لم يكن موقوفاً)
  if v_trip.driver_id is not null then
    perform 1
    from public.driver_profiles
    where id = v_trip.driver_id
    for update;

    update public.driver_profiles
    set status = case when status = 'SUSPENDED' then 'SUSPENDED' else 'ONLINE_IDLE' end
    where id = v_trip.driver_id;
  end if;

  return v_trip;
end;
$$;

revoke execute on function public.cancel_trip_by_passenger(uuid, text) from public, anon;
grant execute on function public.cancel_trip_by_passenger(uuid, text) to authenticated;

create or replace function public.submit_trip_rating(
  p_trip_id uuid,
  p_rating smallint
)
returns public.trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_trip public.trips%rowtype;
  v_avg numeric(3,2);
begin
  if v_user_id is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'قيمة التقييم يجب أن تكون بين 1 و 5.';
  end if;

  -- (1) قفل صف الرحلة أولاً
  select * into v_trip
  from public.trips
  where id = p_trip_id
  for update;

  if not found then
    raise exception 'الرحلة غير موجودة.';
  end if;

  if v_trip.status <> 'COMPLETED' then
    raise exception 'لا يمكن التقييم إلا بعد إكمال الرحلة.';
  end if;

  if v_user_id = v_trip.passenger_id then
    if v_trip.driver_rating is not null then
      raise exception 'تم تقييم السائق لهذه الرحلة مسبقاً.';
    end if;

    update public.trips
    set driver_rating = p_rating
    where id = p_trip_id
    returning * into v_trip;

    if v_trip.driver_id is not null then
      perform 1 from public.driver_profiles where id = v_trip.driver_id for update;

      select coalesce(round(avg(driver_rating)::numeric, 2), 5.00)::numeric(3,2)
      into v_avg
      from public.trips
      where driver_id = v_trip.driver_id
        and status = 'COMPLETED'
        and driver_rating is not null;

      update public.driver_profiles
      set rating_avg = v_avg
      where id = v_trip.driver_id;
    end if;
  elsif v_user_id = v_trip.driver_id then
    if v_trip.passenger_rating is not null then
      raise exception 'تم تقييم الراكب لهذه الرحلة مسبقاً.';
    end if;

    update public.trips
    set passenger_rating = p_rating
    where id = p_trip_id
    returning * into v_trip;

    insert into public.passenger_profiles (id)
    values (v_trip.passenger_id)
    on conflict (id) do nothing;

    perform 1 from public.passenger_profiles where id = v_trip.passenger_id for update;

    select coalesce(round(avg(passenger_rating)::numeric, 2), 5.00)::numeric(3,2)
    into v_avg
    from public.trips
    where passenger_id = v_trip.passenger_id
      and status = 'COMPLETED'
      and passenger_rating is not null;

    update public.passenger_profiles
    set rating_avg = v_avg
    where id = v_trip.passenger_id;
  else
    raise exception 'غير مصرح لك بتقييم هذه الرحلة.';
  end if;

  return v_trip;
end;
$$;

revoke execute on function public.submit_trip_rating(uuid, smallint) from public, anon;
grant execute on function public.submit_trip_rating(uuid, smallint) to authenticated;

-- -----------------------------------------------------------------------------
-- 9. دوال لوحة تحكم الأدمن (كلها محمية بـ public.is_admin())
-- -----------------------------------------------------------------------------
create or replace function public.admin_set_driver_verification(
  p_driver_id uuid,
  p_is_verified boolean
)
returns public.driver_profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_driver public.driver_profiles%rowtype;
begin
  if not public.is_admin() then
    raise exception 'صلاحية الأدمن مطلوبة لتنفيذ هذا الإجراء.';
  end if;

  update public.driver_profiles
  set is_verified = p_is_verified
  where id = p_driver_id
  returning * into v_driver;

  if not found then
    raise exception 'ملف السائق غير موجود.';
  end if;

  return v_driver;
end;
$$;

revoke execute on function public.admin_set_driver_verification(uuid, boolean) from public, anon;
grant execute on function public.admin_set_driver_verification(uuid, boolean) to authenticated;

create or replace function public.admin_set_driver_status(
  p_driver_id uuid,
  p_status public.driver_status
)
returns public.driver_profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_driver public.driver_profiles%rowtype;
begin
  if not public.is_admin() then
    raise exception 'صلاحية الأدمن مطلوبة لتنفيذ هذا الإجراء.';
  end if;

  update public.driver_profiles
  set status = p_status
  where id = p_driver_id
  returning * into v_driver;

  if not found then
    raise exception 'ملف السائق غير موجود.';
  end if;

  return v_driver;
end;
$$;

revoke execute on function public.admin_set_driver_status(uuid, public.driver_status) from public, anon;
grant execute on function public.admin_set_driver_status(uuid, public.driver_status) to authenticated;

create or replace function public.admin_upsert_pricing_rule(
  p_id uuid default null,
  p_city text default 'صنعاء',
  p_vehicle_category public.vehicle_category default 'economy',
  p_base_fare_yer integer default 500,
  p_per_km_yer integer default 250,
  p_per_minute_yer integer default 20,
  p_minimum_fare_yer integer default 1000,
  p_commission_rate numeric default 0.1200,
  p_rounding_step_yer integer default 100,
  p_is_active boolean default true
)
returns public.pricing_rules
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rule public.pricing_rules%rowtype;
begin
  if not public.is_admin() then
    raise exception 'صلاحية الأدمن مطلوبة لتنفيذ هذا الإجراء.';
  end if;

  if p_base_fare_yer < 0 or p_per_km_yer < 0 or p_per_minute_yer < 0 or p_minimum_fare_yer < 0 then
    raise exception 'قيم التسعيرة يجب أن تكون أرقاماً صحيحة غير سالبة.';
  end if;

  if p_commission_rate < 0 or p_commission_rate > 1 then
    raise exception 'نسبة العمولة يجب أن تكون بين 0 و 1.';
  end if;

  if p_rounding_step_yer <= 0 then
    raise exception 'خطوة التقريب يجب أن تكون أكبر من صفر.';
  end if;

  if p_id is not null and exists (select 1 from public.pricing_rules where id = p_id) then
    update public.pricing_rules
    set
      city = trim(p_city),
      vehicle_category = p_vehicle_category,
      base_fare_yer = p_base_fare_yer,
      per_km_yer = p_per_km_yer,
      per_minute_yer = p_per_minute_yer,
      minimum_fare_yer = p_minimum_fare_yer,
      commission_rate = p_commission_rate,
      rounding_step_yer = p_rounding_step_yer,
      is_active = p_is_active
    where id = p_id
    returning * into v_rule;
  else
    insert into public.pricing_rules (
      id, city, vehicle_category, currency,
      base_fare_yer, per_km_yer, per_minute_yer, minimum_fare_yer,
      commission_rate, rounding_step_yer, is_active
    )
    values (
      coalesce(p_id, gen_random_uuid()),
      trim(p_city),
      p_vehicle_category,
      'YER',
      p_base_fare_yer,
      p_per_km_yer,
      p_per_minute_yer,
      p_minimum_fare_yer,
      p_commission_rate,
      p_rounding_step_yer,
      p_is_active
    )
    returning * into v_rule;
  end if;

  return v_rule;
end;
$$;

revoke execute on function public.admin_upsert_pricing_rule(
  uuid, text, public.vehicle_category, integer, integer, integer, integer, numeric, integer, boolean
) from public, anon;
grant execute on function public.admin_upsert_pricing_rule(
  uuid, text, public.vehicle_category, integer, integer, integer, integer, numeric, integer, boolean
) to authenticated;

create or replace function public.admin_cancel_trip(
  p_trip_id uuid,
  p_reason text default null
)
returns public.trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trip public.trips%rowtype;
begin
  if not public.is_admin() then
    raise exception 'صلاحية الأدمن مطلوبة لتنفيذ هذا الإجراء.';
  end if;

  -- (1) قفل صف الرحلة أولاً
  select * into v_trip
  from public.trips
  where id = p_trip_id
  for update;

  if not found then
    raise exception 'الرحلة غير موجودة.';
  end if;

  if v_trip.status in ('COMPLETED', 'CANCELLED') then
    raise exception 'لا يمكن إلغاء رحلة منتهية أو ملغاة مسبقاً.';
  end if;

  update public.trips
  set
    status = 'CANCELLED',
    cancelled_by = 'admin',
    cancel_reason = nullif(trim(coalesce(p_reason, '')), ''),
    cancelled_at = now()
  where id = p_trip_id
  returning * into v_trip;

  -- (2) قفل وإعادة السائق المعيّن إلى ONLINE_IDLE ما لم يكن SUSPENDED
  if v_trip.driver_id is not null then
    perform 1 from public.driver_profiles where id = v_trip.driver_id for update;

    update public.driver_profiles
    set status = case when status = 'SUSPENDED' then 'SUSPENDED' else 'ONLINE_IDLE' end
    where id = v_trip.driver_id;
  end if;

  return v_trip;
end;
$$;

revoke execute on function public.admin_cancel_trip(uuid, text) from public, anon;
grant execute on function public.admin_cancel_trip(uuid, text) to authenticated;

create or replace function public.admin_adjust_wallet(
  p_profile_id uuid,
  p_target text,
  p_type public.wallet_transaction_type,
  p_amount_yer integer,
  p_description text
)
returns public.wallet_transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_balance integer;
  v_driver public.driver_profiles%rowtype;
  v_passenger public.passenger_profiles%rowtype;
  v_tx public.wallet_transactions%rowtype;
  v_ref text;
begin
  if not public.is_admin() then
    raise exception 'صلاحية الأدمن مطلوبة لتعديل المحفظة.';
  end if;

  if p_amount_yer is null or p_amount_yer = 0 then
    raise exception 'مبلغ التعديل يجب أن يكون عدداً صحيحاً غير صفري.';
  end if;

  -- التحقق من توافق إشارة المبلغ مع نوع الحركة المالية
  if p_type in ('TOP_UP', 'BONUS', 'TRIP_EARNING') and p_amount_yer < 0 then
    raise exception 'نوع الحركة (%) يتطلب مبلغاً موجباً أكبر من صفر.', p_type;
  end if;

  if p_type in ('WITHDRAWAL', 'COMMISSION_DEDUCTION') and p_amount_yer > 0 then
    raise exception 'نوع الحركة (%) يتطلب مبلغاً سالباً أقل من صفر.', p_type;
  end if;

  if nullif(trim(coalesce(p_description, '')), '') is null then
    raise exception 'يرجى كتابة سبب/وصف واضح للحركة المالية.';
  end if;

  v_ref := 'ADM-' || upper(left(replace(gen_random_uuid()::text, '-', ''), 8));

  if p_target = 'driver' then
    select * into v_driver
    from public.driver_profiles
    where id = p_profile_id
    for update;

    if not found then
      raise exception 'ملف السائق غير موجود.';
    end if;

    v_new_balance := v_driver.wallet_balance_yer + p_amount_yer;

    update public.driver_profiles
    set wallet_balance_yer = v_new_balance
    where id = p_profile_id;
  elsif p_target = 'passenger' then
    if not exists (select 1 from public.profiles where id = p_profile_id) then
      raise exception 'حساب المستخدم غير موجود في profiles.';
    end if;

    insert into public.passenger_profiles (id)
    values (p_profile_id)
    on conflict (id) do nothing;

    select * into v_passenger
    from public.passenger_profiles
    where id = p_profile_id
    for update;

    if not found then
      raise exception 'ملف الراكب غير موجود.';
    end if;

    v_new_balance := v_passenger.wallet_balance_yer + p_amount_yer;
    if v_new_balance < 0 then
      raise exception 'لا يمكن أن يصبح رصيد محفظة الراكب سالباً (% ر.ي).', v_new_balance;
    end if;

    update public.passenger_profiles
    set wallet_balance_yer = v_new_balance
    where id = p_profile_id;
  else
    raise exception 'الهدف غير صالح. استخدم driver أو passenger فقط.';
  end if;

  insert into public.wallet_transactions (
    profile_id,
    trip_id,
    type,
    currency,
    amount_yer,
    balance_after_yer,
    description,
    reference_code
  )
  values (
    p_profile_id,
    null,
    p_type,
    'YER',
    p_amount_yer,
    v_new_balance,
    trim(p_description),
    v_ref
  )
  returning * into v_tx;

  return v_tx;
end;
$$;

revoke execute on function public.admin_adjust_wallet(
  uuid, text, public.wallet_transaction_type, integer, text
) from public, anon;
grant execute on function public.admin_adjust_wallet(
  uuid, text, public.wallet_transaction_type, integer, text
) to authenticated;

-- -----------------------------------------------------------------------------
-- 10. Realtime Publication (Idempotent عبر pg_publication_tables)
-- ملاحظة خصوصية هامة حول موقع السائق الحي للراكب:
-- لا ننشر جدول public.driver_profiles إلى supabase_realtime لأنه يحتوي حقولاً
-- حساسة (national_id, license_number, wallet_balance_yer) ومقيّد بـ RLS للسائق والأدمن.
-- بدلاً من ذلك يقرأ الراكب موقع السائق المعيّن عبر RPC get_assigned_driver_card(trip_id)
-- دورياً، أو عبر قناة Realtime Broadcast منفصلة مخصّصة للرحلة (trip:<id>:location).
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'trips'
  ) then
    alter publication supabase_realtime add table public.trips;
  end if;
end $$;

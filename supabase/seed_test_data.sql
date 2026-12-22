-- =============================================================================
-- تاكسي صنعاء (Sana'a Taxi) — بيانات اختبار حقيقية لقاعدة Supabase
-- ملف منفصل تماماً عن supabase/schema.sql (لا يُشغَّل في الإنتاج).
--
-- خطوات الاستخدام:
-- 1. تأكد من تشغيل supabase/schema.sql أولاً بنجاح.
-- 2. من لوحة Supabase: Authentication -> Users -> أضف مستخدمَين (سائق + راكب).
-- 3. انسخ UUID الخاص بكل مستخدم واستبدل <DRIVER_UID> و <PASSENGER_UID> أدناه فقط.
-- 4. شغّل هذا الملف في Supabase SQL Editor.
-- =============================================================================

do $$
declare
  -- استبدل القيمتين التاليتين بمعرّفات UUID الفعلية من auth.users:
  v_driver_id uuid := '<DRIVER_UID>'::uuid;
  v_passenger_id uuid := '<PASSENGER_UID>'::uuid;

  v_vehicle_id uuid := '00000000-0000-4000-8000-000000000201'::uuid;
  v_test_trip_id uuid := '00000000-0000-4000-8000-000000000301'::uuid;
  v_pricing_rule_id uuid;
begin
  -- التحقق من وجود المستخدمين في auth.users
  if not exists (select 1 from auth.users where id = v_driver_id) then
    raise exception 'معرّف السائق (%) غير موجود في auth.users. أنشئ المستخدم أولاً من Authentication -> Users.', v_driver_id;
  end if;

  if not exists (select 1 from auth.users where id = v_passenger_id) then
    raise exception 'معرّف الراكب (%) غير موجود في auth.users. أنشئ المستخدم أولاً من Authentication -> Users.', v_passenger_id;
  end if;

  if v_driver_id = v_passenger_id then
    raise exception 'يجب أن يكون معرّف السائق مختلفاً عن معرّف الراكب.';
  end if;

  -- جلب قاعدة التسعيرة الفعّالة لصنعاء (economy)
  select id into v_pricing_rule_id
  from public.pricing_rules
  where city = 'صنعاء'
    and vehicle_category = 'economy'
    and is_active = true
  order by effective_from desc
  limit 1;

  if v_pricing_rule_id is null then
    raise exception 'لم يتم العثور على قاعدة تسعيرة فعّالة لصنعاء (economy). شغّل supabase/schema.sql أولاً.';
  end if;

  -- 1. ملف السائق الأساسي (profiles)
  insert into public.profiles (
    id, role, full_name, phone, city, is_active
  )
  values (
    v_driver_id,
    'driver',
    'أحمد محمد الهمداني',
    '+967771000001',
    'صنعاء',
    true
  )
  on conflict (id) do update
  set
    role = 'driver',
    full_name = excluded.full_name,
    is_active = true;

  -- 2. الملف التشغيلي للسائق (driver_profiles) — موثّق وبِرصيد 5,000 ريال يمني
  insert into public.driver_profiles (
    id,
    license_number,
    national_id,
    is_verified,
    status,
    rating_avg,
    total_trips,
    current_lat,
    current_lng,
    last_location_updated_at,
    wallet_balance_yer
  )
  values (
    v_driver_id,
    'SAN-DRV-TEST-001',
    '01010000001',
    true,
    'ONLINE_IDLE',
    4.90,
    0,
    15.3694,
    44.1910,
    now(),
    5000
  )
  on conflict (id) do update
  set
    is_verified = true,
    status = 'ONLINE_IDLE',
    wallet_balance_yer = 5000,
    current_lat = excluded.current_lat,
    current_lng = excluded.current_lng,
    last_location_updated_at = now();

  -- 3. مركبة economy تجريبية وربطها بحقل active_vehicle_id للسائق
  insert into public.vehicles (
    id,
    driver_id,
    plate_number,
    brand,
    model,
    year,
    color,
    category,
    seats_count,
    is_active
  )
  values (
    v_vehicle_id,
    v_driver_id,
    'صنعاء-1-99001',
    'تويوتا',
    'كورولا',
    2018,
    'أبيض',
    'economy',
    4,
    true
  )
  on conflict (id) do update
  set
    driver_id = v_driver_id,
    category = 'economy',
    is_active = true;

  update public.driver_profiles
  set active_vehicle_id = v_vehicle_id
  where id = v_driver_id;

  -- 4. ملف الراكب التجريبي (profiles)
  insert into public.profiles (
    id, role, full_name, phone, city, is_active
  )
  values (
    v_passenger_id,
    'passenger',
    'سالم علي القاضي',
    '+967772000001',
    'صنعاء',
    true
  )
  on conflict (id) do update
  set
    role = 'passenger',
    full_name = excluded.full_name,
    is_active = true;

  -- 5. رحلة PENDING تجريبية داخل صنعاء: من شارع الجامعة إلى حدة
  -- الحساب حسب قاعدة 500 / 250 / 20 / تقريب 100:
  -- 500 + (4.2 × 250) + (12 × 20) = 1790 -> تقريب لأقرب 100 = 1800 ر.ي
  insert into public.trips (
    id,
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
    pickup_distance_km,
    pickup_eta_min,
    trip_distance_km,
    estimated_duration_min,
    estimated_fare_yer,
    payment_method,
    passenger_name_snapshot,
    passenger_phone_snapshot,
    requested_at
  )
  values (
    v_test_trip_id,
    v_passenger_id,
    null,
    null,
    v_pricing_rule_id,
    'economy',
    'PENDING',
    'YER',
    'شارع الجامعة - صنعاء',
    'بوابة جامعة صنعاء القديمة',
    15.3526,
    44.1977,
    'حدة - صنعاء',
    'جولة المصباحي',
    15.3249,
    44.2055,
    1.40,
    5,
    4.20,
    12,
    1800,
    'cash',
    'سالم علي القاضي',
    '+967772000001',
    now()
  )
  on conflict (id) do update
  set
    passenger_id = v_passenger_id,
    driver_id = null,
    vehicle_id = null,
    pricing_rule_id = v_pricing_rule_id,
    status = 'PENDING',
    requested_at = now(),
    accepted_at = null,
    arrived_at = null,
    started_at = null,
    completed_at = null,
    cancelled_at = null;

  -- مسح أي رفض سابق لنفس الرحلة التجريبية حتى تعود للظهور عند إعادة التشغيل
  delete from public.trip_rejections
  where trip_id = v_test_trip_id
    and driver_id = v_driver_id;

  raise notice 'تم تجهيز بيانات الاختبار بنجاح. الرحلة التجريبية: %', v_test_trip_id;
end $$;

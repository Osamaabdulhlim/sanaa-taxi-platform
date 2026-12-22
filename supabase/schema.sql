-- =============================================================================
-- تاكسي صنعاء (Sana'a Taxi Platform) — Supabase PostgreSQL Schema
-- العملة الافتراضية: الريال اليمني (YER) — جميع المبالغ المالية INTEGER بدون كسور
-- جاهز للتنفيذ في Supabase SQL Editor (Idempotent-friendly where possible)
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Enums (مطابقة لأنواع src/types/index.ts)
-- -----------------------------------------------------------------------------
do $$ begin
  create type public.user_role as enum ('driver', 'passenger', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.vehicle_category as enum ('economy', 'comfort', 'family');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.driver_status as enum ('OFFLINE', 'ONLINE_IDLE', 'BUSY', 'SUSPENDED');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.trip_status as enum (
    'PENDING',
    'EN_ROUTE_TO_PICKUP',
    'ARRIVED_AT_PICKUP',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.trip_cancelled_by as enum ('driver', 'passenger', 'admin', 'system');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.trip_payment_method as enum ('cash', 'wallet');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.wallet_transaction_type as enum (
    'TRIP_EARNING',
    'COMMISSION_DEDUCTION',
    'TOP_UP',
    'WITHDRAWAL',
    'BONUS',
    'ADJUSTMENT'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.notification_category as enum (
    'trip',
    'wallet',
    'account',
    'support',
    'system'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.support_ticket_category as enum (
    'payment',
    'trip_issue',
    'account',
    'safety',
    'other'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.support_ticket_priority as enum ('low', 'normal', 'high', 'urgent');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.support_ticket_status as enum ('open', 'in_progress', 'resolved', 'closed');
exception when duplicate_object then null; end $$;

-- -----------------------------------------------------------------------------
-- 2. Utility Triggers
-- -----------------------------------------------------------------------------
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Tables
-- -----------------------------------------------------------------------------

-- 3.1 الملفات الأساسية للمستخدمين (مربوطة مع auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.user_role not null default 'passenger',
  full_name text not null check (char_length(trim(full_name)) >= 2),
  phone text not null unique,
  email text,
  avatar_url text,
  city text not null default 'صنعاء',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.2 الملف التشغيلي للسائق (id هو نفسه profiles.id لمنع الازدواجية)
create table if not exists public.driver_profiles (
  id uuid primary key references public.profiles(id) on delete cascade,
  license_number text not null unique,
  national_id text unique,
  is_verified boolean not null default false,
  status public.driver_status not null default 'OFFLINE',
  rating_avg numeric(3,2) not null default 5.00 check (rating_avg >= 1.00 and rating_avg <= 5.00),
  total_trips integer not null default 0 check (total_trips >= 0),
  current_lat double precision check (current_lat is null or (current_lat between -90 and 90)),
  current_lng double precision check (current_lng is null or (current_lng between -180 and 180)),
  last_location_updated_at timestamptz,
  active_vehicle_id uuid,
  wallet_balance_yer integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.3 المركبات
create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.driver_profiles(id) on delete cascade,
  plate_number text not null unique,
  brand text not null,
  model text not null,
  year integer not null check (year between 1990 and 2035),
  color text not null,
  category public.vehicle_category not null default 'economy',
  seats_count integer not null default 4 check (seats_count between 2 and 12),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ربط active_vehicle_id بعد إنشاء جدول vehicles
do $$ begin
  alter table public.driver_profiles
    add constraint fk_driver_active_vehicle
    foreign key (active_vehicle_id)
    references public.vehicles(id)
    on delete set null;
exception when duplicate_object then null; end $$;

-- 3.4 قواعد التسعيرة بالريال اليمني (INTEGER)
create table if not exists public.pricing_rules (
  id uuid primary key default gen_random_uuid(),
  city text not null default 'صنعاء',
  vehicle_category public.vehicle_category not null default 'economy',
  currency text not null default 'YER' check (currency = 'YER'),
  base_fare_yer integer not null check (base_fare_yer >= 0),
  per_km_yer integer not null check (per_km_yer >= 0),
  per_minute_yer integer not null check (per_minute_yer >= 0),
  minimum_fare_yer integer not null check (minimum_fare_yer >= 0),
  commission_rate numeric(5,4) not null check (commission_rate >= 0 and commission_rate <= 1),
  rounding_step_yer integer not null default 100 check (rounding_step_yer > 0),
  is_active boolean not null default true,
  effective_from timestamptz not null default now(),
  effective_to timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.5 الرحلات
create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  passenger_id uuid not null references public.profiles(id) on delete restrict,
  driver_id uuid references public.driver_profiles(id) on delete set null,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  pricing_rule_id uuid references public.pricing_rules(id) on delete set null,
  requested_vehicle_category public.vehicle_category not null default 'economy',
  status public.trip_status not null default 'PENDING',
  currency text not null default 'YER' check (currency = 'YER'),

  pickup_address text not null,
  pickup_landmark text,
  pickup_lat double precision not null check (pickup_lat between -90 and 90),
  pickup_lng double precision not null check (pickup_lng between -180 and 180),

  dropoff_address text not null,
  dropoff_landmark text,
  dropoff_lat double precision not null check (dropoff_lat between -90 and 90),
  dropoff_lng double precision not null check (dropoff_lng between -180 and 180),

  -- فصل مسافة الوصول عن مسافة الرحلة الفعلية
  pickup_distance_km numeric(8,2) check (pickup_distance_km is null or pickup_distance_km >= 0),
  pickup_eta_min integer check (pickup_eta_min is null or pickup_eta_min >= 0),
  trip_distance_km numeric(8,2) not null check (trip_distance_km >= 0),
  estimated_duration_min integer not null check (estimated_duration_min >= 0),
  actual_duration_min integer check (actual_duration_min is null or actual_duration_min >= 0),

  -- كافة المبالغ بالريال اليمني (INTEGER)
  estimated_fare_yer integer not null check (estimated_fare_yer >= 0),
  final_fare_yer integer check (final_fare_yer is null or final_fare_yer >= 0),
  commission_yer integer check (commission_yer is null or commission_yer >= 0),
  driver_earning_yer integer check (driver_earning_yer is null or driver_earning_yer >= 0),

  payment_method public.trip_payment_method not null default 'cash',
  cancelled_by public.trip_cancelled_by,
  cancel_reason text,
  passenger_name_snapshot text,
  passenger_phone_snapshot text,
  passenger_rating smallint check (passenger_rating is null or passenger_rating between 1 and 5),
  driver_rating smallint check (driver_rating is null or driver_rating between 1 and 5),

  requested_at timestamptz not null default now(),
  accepted_at timestamptz,
  arrived_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  updated_at timestamptz not null default now()
);

-- 3.6 دفتر حركات المحفظة (Immutable Financial Ledger)
create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete restrict,
  trip_id uuid references public.trips(id) on delete set null,
  type public.wallet_transaction_type not null,
  currency text not null default 'YER' check (currency = 'YER'),
  amount_yer integer not null check (amount_yer <> 0),
  balance_after_yer integer not null,
  description text not null,
  reference_code text,
  created_at timestamptz not null default now()
);

-- 3.7 الإشعارات
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  category public.notification_category not null default 'system',
  title text not null,
  body text not null,
  is_read boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 3.8 تذاكر الدعم الفني
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  created_by_id uuid not null references public.profiles(id) on delete cascade,
  created_by_role public.user_role not null,
  trip_id uuid references public.trips(id) on delete set null,
  subject text not null check (char_length(trim(subject)) >= 3),
  message text not null check (char_length(trim(message)) >= 5),
  category public.support_ticket_category not null default 'other',
  priority public.support_ticket_priority not null default 'normal',
  status public.support_ticket_status not null default 'open',
  assigned_admin_id uuid references public.profiles(id) on delete set null,
  resolution_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- 3.9 سجل رفض الطلبات المعلّقة من قِبل السائقين (لمنع إعادة عرض نفس الطلب للسائق)
create table if not exists public.trip_rejections (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  driver_id uuid not null references public.driver_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint uq_trip_rejections_trip_driver unique (trip_id, driver_id)
);

-- 3.10 الملف التشغيلي والمحفظة للراكب (v2)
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

-- Triggers for updated_at
drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_driver_profiles_updated_at on public.driver_profiles;
create trigger trg_driver_profiles_updated_at
  before update on public.driver_profiles
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_vehicles_updated_at on public.vehicles;
create trigger trg_vehicles_updated_at
  before update on public.vehicles
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_pricing_rules_updated_at on public.pricing_rules;
create trigger trg_pricing_rules_updated_at
  before update on public.pricing_rules
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_trips_updated_at on public.trips;
create trigger trg_trips_updated_at
  before update on public.trips
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_support_tickets_updated_at on public.support_tickets;
create trigger trg_support_tickets_updated_at
  before update on public.support_tickets
  for each row execute function public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Indexes
-- -----------------------------------------------------------------------------
create index if not exists idx_trips_pending_category
  on public.trips (requested_at asc, requested_vehicle_category)
  where status = 'PENDING' and driver_id is null;

create index if not exists idx_trip_rejections_driver_trip
  on public.trip_rejections (driver_id, trip_id);

create index if not exists idx_trips_driver_active
  on public.trips (driver_id, status)
  where status in ('EN_ROUTE_TO_PICKUP', 'ARRIVED_AT_PICKUP', 'IN_PROGRESS');

create index if not exists idx_trips_driver_history
  on public.trips (driver_id, requested_at desc);

create index if not exists idx_trips_passenger_history
  on public.trips (passenger_id, requested_at desc);

create index if not exists idx_wallet_transactions_profile_created
  on public.wallet_transactions (profile_id, created_at desc);

create index if not exists idx_wallet_transactions_trip
  on public.wallet_transactions (trip_id)
  where trip_id is not null;

create index if not exists idx_notifications_recipient_unread
  on public.notifications (recipient_id, is_read, created_at desc);

create index if not exists idx_pricing_rules_active_lookup
  on public.pricing_rules (city, vehicle_category, effective_from desc)
  where is_active = true;

create index if not exists idx_support_tickets_creator
  on public.support_tickets (created_by_id, created_at desc);

create index if not exists idx_support_tickets_status_priority
  on public.support_tickets (status, priority, created_at desc);

-- -----------------------------------------------------------------------------
-- 5. Security Helpers & Safe Public View for Driver Cards
-- -----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and is_active = true
  );
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- View محصور للأدمن فقط (v2): تم إغلاق القراءة المباشرة على جميع مواقع السائقين عن الركاب،
-- ويُستخدم بدلاً منها الدالتان get_nearby_drivers و get_assigned_driver_card.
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

-- -----------------------------------------------------------------------------
-- 6. Row Level Security (RLS)
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.driver_profiles enable row level security;
alter table public.passenger_profiles enable row level security;
alter table public.vehicles enable row level security;
alter table public.pricing_rules enable row level security;
alter table public.trips enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.notifications enable row level security;
alter table public.support_tickets enable row level security;
alter table public.trip_rejections enable row level security;

-- profiles
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin"
  on public.profiles for update
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

-- منع غير الأدمن من تعديل الأعمدة الحساسة في profiles (SECURITY INVOKER)
create or replace function public.protect_profile_sensitive_columns()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    new.id = old.id;
    new.role = old.role;
    new.is_active = old.is_active;
    new.created_at = old.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_sensitive_columns on public.profiles;
create trigger trg_protect_profile_sensitive_columns
  before update on public.profiles
  for each row execute function public.protect_profile_sensitive_columns();

-- driver_profiles (حصري للسائق صاحب الحساب والأدمن فقط — محجوب عن الركاب لحماية national_id و license_number و wallet_balance_yer)
drop policy if exists "driver_profiles_select_own_or_admin" on public.driver_profiles;
create policy "driver_profiles_select_own_or_admin"
  on public.driver_profiles for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists "driver_profiles_update_own_status_location" on public.driver_profiles;
create policy "driver_profiles_update_own_status_location"
  on public.driver_profiles for update
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

-- منع السائق من تعديل الأعمدة الحساسة أو الحالة الموقوفة/المشغولة مباشرة من العميل (SECURITY INVOKER)
-- مهم: بدون SECURITY DEFINER حتى يعكس current_user هوية المنفّذ الفعلي (authenticated/anon)،
-- بينما تستمر دوال RPC (المملوكة لـ postgres) بالعمل بشكل طبيعي.
create or replace function public.protect_driver_sensitive_columns()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    new.id = old.id;
    new.wallet_balance_yer = old.wallet_balance_yer;
    new.is_verified = old.is_verified;
    new.rating_avg = old.rating_avg;
    new.total_trips = old.total_trips;
    new.national_id = old.national_id;
    new.license_number = old.license_number;
    new.active_vehicle_id = old.active_vehicle_id;
    new.created_at = old.created_at;

    if old.status = 'SUSPENDED' and new.status is distinct from old.status then
      raise exception 'حساب السائق موقوف ولا يمكن تغيير حالته مباشرة.';
    end if;

    if old.status = 'BUSY' and new.status is distinct from old.status then
      raise exception 'لا يمكن تغيير حالة السائق مباشرة أثناء وجود رحلة نشطة.';
    end if;

    if new.status in ('BUSY', 'SUSPENDED') and new.status is distinct from old.status then
      raise exception 'غير مصرح بتعيين حالة السائق إلى % مباشرة.', new.status;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_driver_sensitive_columns on public.driver_profiles;
create trigger trg_protect_driver_sensitive_columns
  before update on public.driver_profiles
  for each row execute function public.protect_driver_sensitive_columns();

-- vehicles
drop policy if exists "vehicles_select_own_or_admin" on public.vehicles;
create policy "vehicles_select_own_or_admin"
  on public.vehicles for select
  using (auth.uid() = driver_id or public.is_admin());

drop policy if exists "vehicles_manage_admin" on public.vehicles;
create policy "vehicles_manage_admin"
  on public.vehicles for all
  using (public.is_admin())
  with check (public.is_admin());

-- pricing_rules (متاحة للقراءة للمستخدمين المسجلين، والتعديل للأدمن فقط)
drop policy if exists "pricing_rules_select_active" on public.pricing_rules;
create policy "pricing_rules_select_active"
  on public.pricing_rules for select
  using (is_active = true or public.is_admin());

drop policy if exists "pricing_rules_manage_admin" on public.pricing_rules;
create policy "pricing_rules_manage_admin"
  on public.pricing_rules for all
  using (public.is_admin())
  with check (public.is_admin());

-- trips
-- قرار أمني لخصوصية رقم هاتف العميل:
-- تم تضييق سياسة SELECT المباشرة على جدول trips لتشمل فقط (الأدمن، أو صاحب الرحلة الراكب، أو السائق المعيّن بعد القبول).
-- أما الرحلات المعلّقة غير المعيّنة (PENDING) فتُجلب حصرياً عبر الدالة public.get_available_pending_trips()
-- التي تُخفي عمود passenger_phone_snapshot وتُعيده NULL حتى يقبل السائق الرحلة فعلياً عبر accept_trip().
drop policy if exists "trips_select_authorized" on public.trips;
create policy "trips_select_authorized"
  on public.trips for select
  using (
    public.is_admin()
    or auth.uid() = passenger_id
    or auth.uid() = driver_id
  );

drop policy if exists "trips_insert_passenger_or_admin" on public.trips;
drop policy if exists "trips_insert_admin_only" on public.trips;
create policy "trips_insert_admin_only"
  on public.trips for insert
  with check (public.is_admin());

-- passenger_profiles (حصري للراكب صاحب الحساب والأدمن)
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

drop policy if exists "trips_update_admin_only" on public.trips;
create policy "trips_update_admin_only"
  on public.trips for update
  using (public.is_admin())
  with check (public.is_admin());

-- wallet_transactions (قراءة للمالك أو الأدمن فقط — الكتابة عبر دوال RPC أو الأدمن)
drop policy if exists "wallet_tx_select_own_or_admin" on public.wallet_transactions;
create policy "wallet_tx_select_own_or_admin"
  on public.wallet_transactions for select
  using (auth.uid() = profile_id or public.is_admin());

drop policy if exists "wallet_tx_insert_admin_only" on public.wallet_transactions;
create policy "wallet_tx_insert_admin_only"
  on public.wallet_transactions for insert
  with check (public.is_admin());

-- notifications
drop policy if exists "notifications_select_own_or_admin" on public.notifications;
create policy "notifications_select_own_or_admin"
  on public.notifications for select
  using (auth.uid() = recipient_id or public.is_admin());

drop policy if exists "notifications_update_own_read" on public.notifications;
create policy "notifications_update_own_read"
  on public.notifications for update
  using (auth.uid() = recipient_id or public.is_admin())
  with check (auth.uid() = recipient_id or public.is_admin());

-- منع غير الأدمن من تعديل أي عمود في notifications غير is_read (SECURITY INVOKER)
create or replace function public.protect_notification_immutable_columns()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    new.id = old.id;
    new.recipient_id = old.recipient_id;
    new.category = old.category;
    new.title = old.title;
    new.body = old.body;
    new.metadata = old.metadata;
    new.created_at = old.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_notification_immutable_columns on public.notifications;
create trigger trg_protect_notification_immutable_columns
  before update on public.notifications
  for each row execute function public.protect_notification_immutable_columns();

-- support_tickets
drop policy if exists "support_tickets_select_own_or_admin" on public.support_tickets;
create policy "support_tickets_select_own_or_admin"
  on public.support_tickets for select
  using (auth.uid() = created_by_id or public.is_admin());

drop policy if exists "support_tickets_insert_own" on public.support_tickets;
create policy "support_tickets_insert_own"
  on public.support_tickets for insert
  with check (auth.uid() = created_by_id);

drop policy if exists "support_tickets_update_admin" on public.support_tickets;
create policy "support_tickets_update_admin"
  on public.support_tickets for update
  using (public.is_admin())
  with check (public.is_admin());

-- trip_rejections (يقرأ ويسجّل السائق رفضاته فقط، والأدمن لإدارة السجل)
drop policy if exists "trip_rejections_select_own_or_admin" on public.trip_rejections;
create policy "trip_rejections_select_own_or_admin"
  on public.trip_rejections for select
  using (auth.uid() = driver_id or public.is_admin());

drop policy if exists "trip_rejections_insert_own_driver" on public.trip_rejections;
create policy "trip_rejections_insert_own_driver"
  on public.trip_rejections for insert
  with check (
    auth.uid() = driver_id
    and exists (
      select 1
      from public.driver_profiles dp
      where dp.id = auth.uid()
    )
  );

drop policy if exists "trip_rejections_delete_admin_only" on public.trip_rejections;
create policy "trip_rejections_delete_admin_only"
  on public.trip_rejections for delete
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- 7. Atomic RPC Functions
-- -----------------------------------------------------------------------------

-- 7.1 قبول الرحلة ذرياً (ترتيب أقفال موحّد: trips -> driver_profiles)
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

  select * into v_trip
  from public.trips
  where id = p_trip_id
    and status = 'PENDING'
    and driver_id is null
  for update;

  if not found then
    raise exception 'عذراً، لم تعد هذه الرحلة متاحة أو تم قبولها من سائق آخر.';
  end if;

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

-- 7.2 إكمال الرحلة (ترتيب أقفال موحّد: trips -> driver_profiles -> passenger_profiles)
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
  -- التحقق من تطابق p_actual_distance_km و p_actual_duration_min مع مسار GPS الحقيقي على السيرفر.

  select * into v_trip
  from public.trips
  where id = p_trip_id
    and driver_id = v_driver_id
    and status = 'IN_PROGRESS'
  for update;

  if not found then
    raise exception 'الرحلة غير موجودة أو ليست في حالة قيد التنفيذ لهذا السائق.';
  end if;

  select * into v_driver
  from public.driver_profiles
  where id = v_driver_id
  for update;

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

-- 7.3 تحديث حالة الرحلة المصرّح بها للسائق (وصول / بدء / إلغاء)
create or replace function public.update_trip_status(
  p_trip_id uuid,
  p_status public.trip_status,
  p_cancel_reason text default null
)
returns public.trips
language plpgsql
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
  where id = p_trip_id
  for update;

  if not found then
    raise exception 'الرحلة غير موجودة.';
  end if;

  if v_trip.driver_id is distinct from v_user_id and not public.is_admin() then
    raise exception 'غير مصرح لك بتعديل حالة هذه الرحلة.';
  end if;

  if p_status = 'ARRIVED_AT_PICKUP' and v_trip.status = 'EN_ROUTE_TO_PICKUP' then
    update public.trips
    set status = 'ARRIVED_AT_PICKUP', arrived_at = now()
    where id = p_trip_id
    returning * into v_trip;
  elsif p_status = 'IN_PROGRESS' and v_trip.status = 'ARRIVED_AT_PICKUP' then
    update public.trips
    set status = 'IN_PROGRESS', started_at = now()
    where id = p_trip_id
    returning * into v_trip;
  elsif p_status = 'CANCELLED' and v_trip.status in ('EN_ROUTE_TO_PICKUP', 'ARRIVED_AT_PICKUP') then
    update public.trips
    set
      status = 'CANCELLED',
      cancelled_by = case when public.is_admin() then 'admin'::public.trip_cancelled_by else 'driver'::public.trip_cancelled_by end,
      cancel_reason = nullif(trim(coalesce(p_cancel_reason, '')), ''),
      cancelled_at = now()
    where id = p_trip_id
    returning * into v_trip;

    perform 1 from public.driver_profiles where id = v_trip.driver_id for update;

    update public.driver_profiles
    set status = case when status = 'SUSPENDED' then 'SUSPENDED' else 'ONLINE_IDLE' end
    where id = v_trip.driver_id;
  else
    raise exception 'انتقال حالة الرحلة غير مسموح به من % إلى %.', v_trip.status, p_status;
  end if;

  return v_trip;
end;
$$;

revoke execute on function public.update_trip_status(uuid, public.trip_status, text) from public, anon;
grant execute on function public.update_trip_status(uuid, public.trip_status, text) to authenticated;

-- 7.4 جلب الطلبات المعلّقة للسائق الموثّق والمتاح (مطابقة الفئة + الأقدم أولاً + استبعاد المرفوضة)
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

-- 7.5 تسجيل رفض السائق لطلب معلّق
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

-- 7.6 إرجاع السائقين الموثّقين المتاحين القريبين فقط بدون أي حقول حساسة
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

-- 7.7 إرجاع بطاقة السائق المعيّن للراكب صاحب الرحلة أو الأدمن فقط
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

  select * into v_trip from public.trips where id = p_trip_id;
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

-- 7.8 إنشاء طلب رحلة من السيرفر (v2)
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
  where id = v_passenger_id and is_active = true;

  if not found then
    raise exception 'حساب المستخدم غير موجود أو غير مفعّل.';
  end if;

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
    passenger_id, driver_id, vehicle_id, pricing_rule_id,
    requested_vehicle_category, status, currency,
    pickup_address, pickup_landmark, pickup_lat, pickup_lng,
    dropoff_address, dropoff_landmark, dropoff_lat, dropoff_lng,
    trip_distance_km, estimated_duration_min, estimated_fare_yer,
    payment_method, passenger_name_snapshot, passenger_phone_snapshot, requested_at
  )
  values (
    v_passenger_id, null, null, v_rule.id,
    p_requested_vehicle_category, 'PENDING', 'YER',
    trim(p_pickup_address), nullif(trim(coalesce(p_pickup_landmark, '')), ''), p_pickup_lat, p_pickup_lng,
    trim(p_dropoff_address), nullif(trim(coalesce(p_dropoff_landmark, '')), ''), p_dropoff_lat, p_dropoff_lng,
    round(p_trip_distance_km, 2), p_estimated_duration_min, v_estimated_fare_yer,
    p_payment_method, v_profile.full_name, v_profile.phone, now()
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

-- 7.9 إلغاء الرحلة بواسطة الراكب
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

  select * into v_trip from public.trips where id = p_trip_id for update;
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

  if v_trip.driver_id is not null then
    perform 1 from public.driver_profiles where id = v_trip.driver_id for update;
    update public.driver_profiles
    set status = case when status = 'SUSPENDED' then 'SUSPENDED' else 'ONLINE_IDLE' end
    where id = v_trip.driver_id;
  end if;

  return v_trip;
end;
$$;

revoke execute on function public.cancel_trip_by_passenger(uuid, text) from public, anon;
grant execute on function public.cancel_trip_by_passenger(uuid, text) to authenticated;

-- 7.10 التقييم المتبادل بعد إكمال الرحلة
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

  select * into v_trip from public.trips where id = p_trip_id for update;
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

    update public.trips set driver_rating = p_rating where id = p_trip_id returning * into v_trip;

    if v_trip.driver_id is not null then
      perform 1 from public.driver_profiles where id = v_trip.driver_id for update;
      select coalesce(round(avg(driver_rating)::numeric, 2), 5.00)::numeric(3,2)
      into v_avg
      from public.trips
      where driver_id = v_trip.driver_id and status = 'COMPLETED' and driver_rating is not null;

      update public.driver_profiles set rating_avg = v_avg where id = v_trip.driver_id;
    end if;
  elsif v_user_id = v_trip.driver_id then
    if v_trip.passenger_rating is not null then
      raise exception 'تم تقييم الراكب لهذه الرحلة مسبقاً.';
    end if;

    update public.trips set passenger_rating = p_rating where id = p_trip_id returning * into v_trip;

    insert into public.passenger_profiles (id) values (v_trip.passenger_id) on conflict (id) do nothing;
    perform 1 from public.passenger_profiles where id = v_trip.passenger_id for update;

    select coalesce(round(avg(passenger_rating)::numeric, 2), 5.00)::numeric(3,2)
    into v_avg
    from public.trips
    where passenger_id = v_trip.passenger_id and status = 'COMPLETED' and passenger_rating is not null;

    update public.passenger_profiles set rating_avg = v_avg where id = v_trip.passenger_id;
  else
    raise exception 'غير مصرح لك بتقييم هذه الرحلة.';
  end if;

  return v_trip;
end;
$$;

revoke execute on function public.submit_trip_rating(uuid, smallint) from public, anon;
grant execute on function public.submit_trip_rating(uuid, smallint) to authenticated;

-- 7.11 دوال لوحة تحكم الأدمن (محمية بـ public.is_admin())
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

  update public.driver_profiles set is_verified = p_is_verified where id = p_driver_id returning * into v_driver;
  if not found then raise exception 'ملف السائق غير موجود.'; end if;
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

  update public.driver_profiles set status = p_status where id = p_driver_id returning * into v_driver;
  if not found then raise exception 'ملف السائق غير موجود.'; end if;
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
    ) values (
      coalesce(p_id, gen_random_uuid()), trim(p_city), p_vehicle_category, 'YER',
      p_base_fare_yer, p_per_km_yer, p_per_minute_yer, p_minimum_fare_yer,
      p_commission_rate, p_rounding_step_yer, p_is_active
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

  select * into v_trip from public.trips where id = p_trip_id for update;
  if not found then raise exception 'الرحلة غير موجودة.'; end if;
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
    select * into v_driver from public.driver_profiles where id = p_profile_id for update;
    if not found then raise exception 'ملف السائق غير موجود.'; end if;
    v_new_balance := v_driver.wallet_balance_yer + p_amount_yer;
    update public.driver_profiles set wallet_balance_yer = v_new_balance where id = p_profile_id;
  elsif p_target = 'passenger' then
    if not exists (select 1 from public.profiles where id = p_profile_id) then
      raise exception 'حساب المستخدم غير موجود في profiles.';
    end if;

    insert into public.passenger_profiles (id)
    values (p_profile_id)
    on conflict (id) do nothing;

    select * into v_passenger from public.passenger_profiles where id = p_profile_id for update;
    if not found then raise exception 'ملف الراكب غير موجود.'; end if;
    v_new_balance := v_passenger.wallet_balance_yer + p_amount_yer;
    if v_new_balance < 0 then
      raise exception 'لا يمكن أن يصبح رصيد محفظة الراكب سالباً (% ر.ي).', v_new_balance;
    end if;
    update public.passenger_profiles set wallet_balance_yer = v_new_balance where id = p_profile_id;
  else
    raise exception 'الهدف غير صالح. استخدم driver أو passenger فقط.';
  end if;

  insert into public.wallet_transactions (
    profile_id, trip_id, type, currency, amount_yer, balance_after_yer, description, reference_code
  ) values (
    p_profile_id, null, p_type, 'YER', p_amount_yer, v_new_balance, trim(p_description), v_ref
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
-- 8. Realtime Publication (Idempotent via pg_publication_tables)
-- ملاحظة خصوصية: لا ننشر driver_profiles في supabase_realtime لحماية الحقول الحساسة.
-- يُجلب موقع السائق المعيّن للراكب عبر get_assigned_driver_card(trip_id) أو Broadcast خاص بالرحلة.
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

-- -----------------------------------------------------------------------------
-- 9. Seed Data: قاعدة التسعيرة الافتراضية لصنعاء (economy) بدون تكرار
-- فتح العداد: 500 ر.ي | الكيلومتر: 250 ر.ي | الدقيقة: 20 ر.ي | الحد الأدنى: 1,000 ر.ي | التقريب: 100 ر.ي | العمولة: 12%
-- -----------------------------------------------------------------------------
insert into public.pricing_rules (
  id, city, vehicle_category, currency,
  base_fare_yer, per_km_yer, per_minute_yer, minimum_fare_yer,
  commission_rate, rounding_step_yer, is_active
)
select
  '00000000-0000-4000-8000-000000000101',
  'صنعاء',
  'economy',
  'YER',
  500,
  250,
  20,
  1000,
  0.1200,
  100,
  true
where not exists (
  select 1 from public.pricing_rules
  where city = 'صنعاء' and vehicle_category = 'economy' and is_active = true
)
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- 10. Auth Onboarding (Synced with migrations/003_auth_onboarding.sql)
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

revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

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

  update public.profiles
  set
    role = 'driver',
    full_name = v_clean_name,
    phone = coalesce(
      case
        when v_norm_phone is not null then v_norm_phone
        else null
      end,
      v_profile.phone
    ),
    city = v_clean_city,
    updated_at = now()
  where id = v_target_id
  returning * into v_profile;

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

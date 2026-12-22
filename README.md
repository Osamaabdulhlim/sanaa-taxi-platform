# تاكسي صنعاء — تطبيق السائق (v1.0)

تطبيق ويب متجاوب وقابل للتثبيت (**PWA**) باللغة العربية (**RTL**) مخصص لسائقي التاكسي في صنعاء، مبني بمعمارية جاهزة للتوسع مستقبلاً إلى منصة كاملة (تطبيق السائق + تطبيق الراكب + لوحة تحكم الأدمن)، مع اعتماد **الريال اليمني (YER)** بأعداد صحيحة بدون كسور عشرية.

## التقنيات المعتمدة
- **الواجهة**: React + Vite + TypeScript + Tailwind CSS (خط `Cairo`)
- **إدارة الحالة**: Zustand
- **قاعدة البيانات والمصادقة**: Supabase (PostgreSQL + RLS + RPC + Auth + Realtime) مع وضع تجربة مستقل (`mock`)
- **الخرائط والتوجيه**: Leaflet + OpenStreetMap (مع بديل تلقائي CARTO Voyager) + OSRM

---

## 1. التشغيل المحلي (وضع التجربة Mock)

1. تثبيت الاعتمادات:
   ```bash
   npm install
   ```
2. (اختياري) نسخ ملف متغيرات البيئة:
   ```bash
   cp .env.example .env
   ```
   > الافتراضي هو `VITE_DATA_MODE="mock"` ولا يحتاج أي مفاتيح أو حساب Supabase.
3. تشغيل خادم التطوير:
   ```bash
   npm run dev
   ```
4. بناء نسخة الإنتاج والتحقق من TypeScript:
   ```bash
   npm run lint
   npm run build
   ```

---

## 2. ربط مشروع Supabase الحقيقي

1. أنشئ مشروعاً جديداً على [Supabase](https://supabase.com/).
2. افتح **SQL Editor** داخل لوحة التحكم ونفّذ كامل محتوى الملف:
   ```
   supabase/schema.sql
   ```
   يقوم السكربت بإنشاء الجداول، والسياسات الأمنية (**RLS**)، والـ Triggers، ودوال الـ RPC الذرية (`accept_trip`، `complete_trip`، `update_trip_status`، `get_available_pending_trips`)، وبذور تسعيرة صنعاء الافتراضية (`economy`).
3. فعّل **Realtime** لجدول `public.trips`:
   من لوحة Supabase: `Database -> Publications -> supabase_realtime` وتأكد من تفعيل الجدول `trips` (يضيفه ملف `schema.sql` تلقائياً إن أمكن).
4. أنشئ حساب سائق عبر `Authentication -> Users` وأضف سجلّه المقابل في جدولي `public.profiles` (`role = 'driver'`) و `public.driver_profiles` (`is_verified = true`).
5. انسخ القيم التالية من `Project Settings -> API` إلى ملف `.env`:
   ```env
   VITE_DATA_MODE="supabase"
   VITE_SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
   VITE_SUPABASE_ANON_KEY="YOUR_ANON_PUBLIC_KEY"
   ```
   > **تحذير أمني:** لا تضع أبداً مفتاح `service_role` في ملف `.env` للواجهة الأمامية أو أي متغير يبدأ بـ `VITE_`.
6. أعد تشغيل `npm run dev` أو أعد بناء التطبيق بـ `npm run build`.

---

## 3. تطبيق ويب قابل للتثبيت (PWA) و Capacitor

- يحتوي المشروع على `public/manifest.webmanifest` و `public/icon.svg` و `public/sw.js` (يخزّن الهيكل الأساسي فقط في وضع الإنتاج ولا يخزّن أبداً طلبات Supabase أو OSRM أو مربعات الخرائط).
- لإظهار أفضل دعم للأيقونات على iOS و Android عند النشر النهائي، يُنصح بتوليد نسختَي PNG (`192x192` و `512x512` مع `apple-touch-icon.png`) من `public/icon.svg`.
- **جاهزية Android / iOS:** التطبيق مصمّم داخل حاوية جوال متجاوبة ويدعم مناطق الأمان (`safe-area-inset-bottom`)، ويمكن تغليفه لاحقاً كـ تطبيق Android/iOS أصلي عبر **Capacitor** مباشرة باستخدام مخرجات مجلد `dist/` بعد `npm run build`.

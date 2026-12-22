# Edge Function: `admin-create-driver`

دالة سحابية آمنة لإنشاء حساب سائق جديد (Auth + `profiles` + `driver_profiles` + `vehicles`) بواسطة الأدمن فقط، مع **Rollback إلزامي** (`auth.admin.deleteUser`) عند فشل أي إدراج في قاعدة البيانات.

## المتغيرات المطلوبة في بيئة Supabase (Server-side فقط)
تُحقن المتغيرات التالية تلقائياً بواسطة منصة Supabase داخل بيئة Edge Functions، ولا تُوضع أبداً في كود الواجهة أو متغيرات `VITE_`:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ALLOWED_ORIGIN` (اختياري وموصى به لتقييد CORS بنطاق لوحة الإدارة في الإنتاج).

## خطوات النشر
```bash
# 1. تسجيل الدخول وربط المشروع (مرة واحدة)
supabase login
supabase link --project-ref <YOUR_PROJECT_REF>

# 2. تطبيق ترقية قاعدة البيانات أولاً
# نفّذ supabase/migrations/003_auth_onboarding.sql من SQL Editor أو عبر db push

# 3. نشر الدالة
supabase functions deploy admin-create-driver
```

> ملاحظة: إذا لم تكن الدالة منشورة بعد، سيعرض تطبيق الأدمن رسالة عربية واضحة ويمكنك استخدام خيار «ترقية حساب موجود» كبديل فوري عبر RPC `admin_onboard_existing_user_as_driver`.

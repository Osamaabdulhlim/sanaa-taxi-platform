import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const ALLOWED_ORIGIN = Deno.env.get('ALLOWED_ORIGIN')?.trim() || '';

function buildCorsHeaders(req: Request): Record<string, string> {
  const requestOrigin = req.headers.get('Origin') ?? '';
  const allowOrigin = ALLOWED_ORIGIN || requestOrigin;

  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };

  if (allowOrigin) {
    headers['Access-Control-Allow-Origin'] = allowOrigin;
  }

  return headers;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function normalizeYemenPhone(input: string): string | null {
  const cleaned = input.trim().replace(/[^\d+]/g, '');
  let digits = cleaned.replace(/^\+/, '');
  if (digits.startsWith('00967')) digits = digits.slice(5);
  else if (digits.startsWith('967')) digits = digits.slice(3);
  if (digits.startsWith('0') && digits.length === 10) digits = digits.slice(1);
  if (!/^7[01378]\d{7}$/.test(digits)) {
    return null;
  }
  return `+967${digits}`;
}

type VehicleCategory = 'economy' | 'comfort' | 'family';
const VALID_CATEGORIES = new Set<VehicleCategory>(['economy', 'comfort', 'family']);

interface CreateDriverPayload {
  fullName?: unknown;
  phone?: unknown;
  city?: unknown;
  email?: unknown;
  password?: unknown;
  licenseNumber?: unknown;
  nationalId?: unknown;
  isVerified?: unknown;
  vehicle?: {
    plateNumber?: unknown;
    brand?: unknown;
    model?: unknown;
    year?: unknown;
    color?: unknown;
    category?: unknown;
    seatsCount?: unknown;
  };
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'طريقة الطلب غير مدعومة.' }, 405, corsHeaders);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
    return jsonResponse(
      { error: 'إعدادات الخادم غير مكتملة لتنفيذ إنشاء حساب السائق.' },
      500,
      corsHeaders,
    );
  }

  // 1. التحقق من JWT للمتصل وتأكيد صلاحية الإدارة (admin) قبل أي عملية
  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'مطلوب رمز تحقق صالح لتنفيذ العملية.' }, 401, corsHeaders);
  }

  const callerClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userErr } = await callerClient.auth.getUser();
  if (userErr || !userData?.user) {
    return jsonResponse({ error: 'انتهت الجلسة أو رمز التحقق غير صالح.' }, 401, corsHeaders);
  }

  const { data: callerProfile, error: roleErr } = await adminClient
    .from('profiles')
    .select('role')
    .eq('id', userData.user.id)
    .single();

  if (roleErr || !callerProfile || callerProfile.role !== 'admin') {
    return jsonResponse({ error: 'صلاحية الإدارة مطلوبة لإنشاء حساب سائق.' }, 403, corsHeaders);
  }

  // 2. التحقق الصارم من صحة المدخلات
  let body: CreateDriverPayload;
  try {
    body = (await req.json()) as CreateDriverPayload;
  } catch {
    return jsonResponse({ error: 'صيغة البيانات المرسلة غير صالحة.' }, 400, corsHeaders);
  }

  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const city =
    typeof body.city === 'string' && body.city.trim() ? body.city.trim() : 'صنعاء';
  const email =
    typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const rawPhone = typeof body.phone === 'string' ? body.phone : '';
  const normalizedPhone = normalizeYemenPhone(rawPhone);
  const licenseNumber =
    typeof body.licenseNumber === 'string' ? body.licenseNumber.trim() : '';
  const nationalId =
    typeof body.nationalId === 'string' && body.nationalId.trim()
      ? body.nationalId.trim()
      : null;
  const isVerified = Boolean(body.isVerified);

  const vehicleRaw = body.vehicle ?? {};
  const plateNumber =
    typeof vehicleRaw.plateNumber === 'string' ? vehicleRaw.plateNumber.trim() : '';
  const brand = typeof vehicleRaw.brand === 'string' ? vehicleRaw.brand.trim() : '';
  const model = typeof vehicleRaw.model === 'string' ? vehicleRaw.model.trim() : '';
  const color = typeof vehicleRaw.color === 'string' ? vehicleRaw.color.trim() : '';
  const year = Number(vehicleRaw.year);
  const seatsCount =
    vehicleRaw.seatsCount === undefined ? 4 : Number(vehicleRaw.seatsCount);
  const category = (
    typeof vehicleRaw.category === 'string' ? vehicleRaw.category.trim() : 'economy'
  ) as VehicleCategory;

  if (fullName.length < 2) {
    return jsonResponse({ error: 'الاسم الكامل يجب أن يكون حرفين على الأقل.' }, 400, corsHeaders);
  }
  if (!normalizedPhone) {
    return jsonResponse(
      { error: 'رقم الهاتف اليمني غير صالح (يجب أن يبدأ بـ 77/78/73/71/70 ومن 9 أرقام).' },
      400,
      corsHeaders,
    );
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonResponse({ error: 'يرجى إدخال بريد إلكتروني صحيح.' }, 400, corsHeaders);
  }
  if (password.length < 8) {
    return jsonResponse({ error: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.' }, 400, corsHeaders);
  }
  if (!licenseNumber) {
    return jsonResponse({ error: 'رقم رخصة القيادة مطلوب.' }, 400, corsHeaders);
  }
  if (!plateNumber || !brand || !model || !color) {
    return jsonResponse(
      { error: 'بيانات المركبة مطلوبة كاملة (اللوحة، الماركة، الموديل، اللون).' },
      400,
      corsHeaders,
    );
  }
  if (!Number.isInteger(year) || year < 1990 || year > 2035) {
    return jsonResponse({ error: 'سنة الصنع يجب أن تكون بين 1990 و 2035.' }, 400, corsHeaders);
  }
  if (!VALID_CATEGORIES.has(category)) {
    return jsonResponse({ error: 'فئة المركبة غير صالحة.' }, 400, corsHeaders);
  }
  if (!Number.isInteger(seatsCount) || seatsCount < 2 || seatsCount > 12) {
    return jsonResponse({ error: 'عدد المقاعد يجب أن يكون بين 2 و 12.' }, 400, corsHeaders);
  }

  // 3. إنشاء مستخدم Auth ثم إكمال الإدراج في DB مع Rollback إلزامي عند أي فشل
  const { data: createdAuth, error: createAuthErr } =
    await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        phone: normalizedPhone,
        city,
      },
    });

  if (createAuthErr || !createdAuth?.user) {
    const rawMsg = (createAuthErr?.message || '').toLowerCase();
    const arabicMsg = rawMsg.includes('already') || rawMsg.includes('registered')
      ? 'البريد الإلكتروني مسجّل مسبقاً. استخدم خيار «ترقية حساب موجود».'
      : 'تعذّر إنشاء حساب الدخول للسائق. تحقق من البيانات وحاول مجدداً.';
    return jsonResponse({ error: arabicMsg }, 409, corsHeaders);
  }

  const newUserId = createdAuth.user.id;

  try {
    // قد يكون Trigger handle_new_user() أنشأ صف profiles تلقائياً كـ passenger؛ نحدّثه لدور driver
    const { error: profileErr } = await adminClient.from('profiles').upsert(
      {
        id: newUserId,
        role: 'driver',
        full_name: fullName,
        phone: normalizedPhone,
        email,
        city,
        is_active: true,
      },
      { onConflict: 'id' },
    );
    if (profileErr) {
      throw new Error(
        profileErr.code === '23505'
          ? 'رقم الهاتف مسجّل مسبقاً لحساب آخر.'
          : 'فشل تحديث الملف الأساسي للسائق.',
      );
    }

    const { error: driverErr } = await adminClient.from('driver_profiles').insert({
      id: newUserId,
      license_number: licenseNumber,
      national_id: nationalId,
      is_verified: isVerified,
      status: 'OFFLINE',
      wallet_balance_yer: 0,
    });
    if (driverErr) {
      throw new Error(
        driverErr.code === '23505'
          ? 'رقم الرخصة أو الهوية الوطنية مسجّل مسبقاً.'
          : 'فشل إنشاء الملف التشغيلي للسائق.',
      );
    }

    const { data: vehicleRow, error: vehicleErr } = await adminClient
      .from('vehicles')
      .insert({
        driver_id: newUserId,
        plate_number: plateNumber,
        brand,
        model,
        year,
        color,
        category,
        seats_count: seatsCount,
        is_active: true,
      })
      .select('id')
      .single();

    if (vehicleErr || !vehicleRow) {
      throw new Error(
        vehicleErr?.code === '23505'
          ? 'رقم لوحة المركبة مسجّل مسبقاً.'
          : 'فشل تسجيل بيانات المركبة.',
      );
    }

    const { error: linkErr } = await adminClient
      .from('driver_profiles')
      .update({ active_vehicle_id: vehicleRow.id })
      .eq('id', newUserId);

    if (linkErr) {
      throw new Error('فشل ربط المركبة النشطة بملف السائق.');
    }

    return jsonResponse(
      {
        driverId: newUserId,
        vehicleId: vehicleRow.id,
        email,
        phone: normalizedPhone,
        isVerified,
      },
      201,
      corsHeaders,
    );
  } catch (dbErr) {
    // Rollback إلزامي: حذف مستخدم Auth عند فشل أي خطوة لاحقة في قاعدة البيانات
    await adminClient.auth.admin.deleteUser(newUserId);

    const safeMessage =
      dbErr instanceof Error && dbErr.message
        ? dbErr.message
        : 'تعذّر إكمال تسجيل السائق وتم التراجع عن إنشاء الحساب بأمان.';

    return jsonResponse({ error: safeMessage }, 400, corsHeaders);
  }
});

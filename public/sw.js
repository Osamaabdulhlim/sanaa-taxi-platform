/* Service Worker خفيف وآمن لتطبيق تاكسي صنعاء - السائق
 * يخزّن الهيكل الأساسي (App Shell) فقط، ولا يخزّن أبداً طلبات Supabase أو OSRM أو مربعات الخرائط.
 */
const CACHE_NAME = 'sanaa-taxi-driver-shell-v1';
const APP_SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon.svg',
];

function shouldBypassCache(url) {
  const hostname = url.hostname.toLowerCase();
  const pathname = url.pathname.toLowerCase();

  // عدم تخزين APIs الحية أو التوجيه أو مربعات الخرائط مطلقاً
  if (
    hostname.includes('supabase.co') ||
    hostname.includes('supabase.in') ||
    hostname.includes('project-osrm.org') ||
    hostname.includes('tile.openstreetmap.org') ||
    hostname.includes('basemaps.cartocdn.com') ||
    pathname.startsWith('/rest/') ||
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/realtime/')
  ) {
    return true;
  }

  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_URLS))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (shouldBypassCache(url)) return;

  // استراتيجية Network-First لصفحات التنقل حتى يحصل السائق دائماً على أحدث نسخة
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match('/index.html').then((cached) => cached || Response.error()),
      ),
    );
    return;
  }

  // استراتيجية Cache-First مع تحديث في الخلفية لملفات الهيكل الثابتة من نفس النطاق فقط
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      }),
    );
  }
});

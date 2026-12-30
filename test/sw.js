/* رقم البيلد — بيتزوّد مع كل نسخة، زي نسخة الإنتاج (النسخة التجريبية مفيش كاش). */
const BUILD = 110;
/* نسخة التجربة: مفيش كاش خالص — كل حاجة من الشبكة، والسيرفس وركر القديم بيتشال */
self.addEventListener('install', function (e) { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  /* مفيش مسح لكاش التطبيق الأساسي — بس بنستلم الصفحات */
  e.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-store' }).catch(function () { return fetch(e.request); }));
});

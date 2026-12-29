/* رقم الكاش = رقم البيلد. أي bump للنسخة في index.html لازم يتعمل معاه bump للرقم ده،
   وإلا الصفحة المحفوظة على الموبايل تفضل تفتح على نسخة قديمة.
   فحص سريع قبل أي نشر: node chkver.mjs */
const BUILD = 101;
const CACHE = 'agoor-v' + BUILD;
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './cloud.js','./firebase-config.js','./calc.js',
  './app.js',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './logo.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      /* reload: بنجيب الملفات من الشبكة مش من كاش المتصفح، عشان التحديث ما يعلّقش على نسخة قديمة */
      .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  /* أي حاجة برّه السايت (فايربيز وغيرها): من الشبكة على طول، مفيش تدخّل */
  if (url.origin !== self.location.origin) return;

  /* الصفحة نفسها: من الشبكة الأول، عشان أي فتحة جديدة تاخد آخر index. الكاش للطوارئ بس */
  const isDoc = req.mode === 'navigate' || (req.headers.get('accept') || '').indexOf('text/html') !== -1;
  if (isDoc) {
    e.respondWith(
      fetch(new Request(req.url, { cache: 'no-store' }))
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  /* الملفات: كاش الأول، والبحث بالمفتاح الكامل بالـ ?v= عشان أي bump للنسخة يعدّي من الكاش.
     ولو مفيش نت بنقبل نسخة الكاش القديمة عشان التطبيق يفتح أوفلاين */
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }));
    })
  );
});

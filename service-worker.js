const CACHE_NAME = "manasatk-v149";
const CORE = ["./", "./index.html", "./api.js", "./panels.js", "./ux.js","./request-wire.js","./services-wire.js","./customer.js","./occasion.js", "./admin-add.js", "./owner-top.js","./mtk.js","./quotes.js","./visits.js","./notebook.js","./calculator.js","./invite.js","./guests.js","./inv-artwork.js","./inv-tpl.js","./invite-studio.js","./card.js","./announce.js","./charity.js","./jsqr.js","./tickets.js","./qr.js","./receipt.js", "./portal/", "./portal/index.html", "./manifest.webmanifest", "./assets/logo.webp", "./assets/icon-192.png", "./assets/icon-512.png",
"./assets/fonts/tajawal-arabic-400.woff2", "./assets/fonts/tajawal-arabic-500.woff2", "./assets/fonts/tajawal-arabic-700.woff2", "./assets/fonts/tajawal-latin-400.woff2", "./assets/fonts/tajawal-latin-500.woff2", "./assets/fonts/tajawal-latin-700.woff2", "./assets/fonts/amiri-arabic-700.woff2", "./assets/fonts/amiri-latin-700.woff2",
"./assets/img/photo-1464366400600-7168b8af9bc3.webp", "./assets/img/photo-1470229722913-7c0e2dbbafd3.webp", "./assets/img/photo-1492144534655-ae79c964c9d7.webp", "./assets/img/photo-1492684223066-81342ee5ff30.webp", "./assets/img/photo-1492691527719-9d1e07e534b4.webp", "./assets/img/photo-1501386761578-eac5c94b800a.webp", "./assets/img/photo-1503376780353-7e6692767b70.webp", "./assets/img/photo-1506157786151-b8491531f063.webp", "./assets/img/photo-1507504031003-b417219a0fde.webp", "./assets/img/photo-1511578314322-379afb476865.webp", "./assets/img/photo-1511795409834-ef04bbd61622.webp", "./assets/img/photo-1516035069371-29a1b244cc32.webp", "./assets/img/photo-1516280440614-37939bbacd81.webp", "./assets/img/photo-1519167758481-83f550bb49b3.webp", "./assets/img/photo-1519741497674-611481863552.webp", "./assets/img/photo-1523362628745-0c100150b504.webp", "./assets/img/photo-1548839140-29a749e1cf4d.webp", "./assets/img/photo-1555244162-803834f70033.webp", "./assets/img/photo-1555939594-58d7cb561ad1.webp"];
self.addEventListener("install", event => event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener("activate", event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  // نداءات الخادم ودومينه ما تنخزن أبداً: البيانات لازم تكون طازجة.
  const url = new URL(request.url);
  const isApi = url.pathname.indexOf("/api/") !== -1;
  const crossOrigin = url.origin !== self.location.origin;
  if (isApi || crossOrigin) {
    event.respondWith(fetch(request));
    return;
  }

  // صفحات HTML: الشبكة أولاً حتى يوصل أي إصلاح فوراً، والكاش بديل عند انقطاع الإنترنت.
  const isDoc = request.mode === "navigate" || url.pathname === "/" || url.pathname.endsWith("/index.html");
  if (isDoc) {
    event.respondWith(fetch(request).then(response => {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      return response;
    }).catch(() => caches.match(request).then(hit => hit || caches.match("./index.html"))));
    return;
  }

  // ملفات الكود والأنماط: الشبكة أولاً مثل الصفحات، حتى ما يختلط إصدار جديد بصفحة قديمة من الكاش.
  const isCode = url.pathname.endsWith(".js") || url.pathname.endsWith(".css");
  if (isCode) {
    event.respondWith(fetch(request).then(response => {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      return response;
    }).catch(() => caches.match(request)));
    return;
  }

  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    const copy = response.clone();
    caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
    return response;
  }).catch(() => caches.match("./index.html"))));
});


// 바로 서비스 워커: 앱·자세 인식 모델을 저장해 인터넷 없이도 동작
const V = 'baro-v15';
const SHELL = ['./', 'index.html', 'style.css', 'data.js', 'session.js', 'coach.js', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'vendor/fonts/Pretendard.woff2'];
const AI = ['vendor/mediapipe/vision_bundle.mjs', 'vendor/mediapipe/wasm/vision_wasm_internal.js', 'vendor/mediapipe/wasm/vision_wasm_internal.wasm', 'models/pose_landmarker_lite.task'];

self.addEventListener('install', e => {
  // cache: 'reload' 로 브라우저 HTTP 캐시(Pages max-age=600)를 건너뛰어 새·옛 파일이 섞이지 않게
  const fresh = l => l.map(u => new Request(u, { cache: 'reload' }));
  e.waitUntil(caches.open(V).then(c => c.addAll(fresh(SHELL)).then(() => c.addAll(fresh(AI)).catch(() => {}))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== V + '-fonts').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  if (u.origin === location.origin) {
    // 저장본을 먼저 보여주고, 온라인이면 뒤에서 새 버전으로 갱신
    const net = fetch(r, { cache: 'no-cache' }).then(async res => { if (res.ok && res.type === 'basic') (await caches.open(V)).put(r, res.clone()); return res; }).catch(() => null);
    e.waitUntil(net);
    e.respondWith(caches.open(V).then(async c => {
      const hit = await c.match(r, { ignoreSearch: true }) || (r.mode === 'navigate' ? await c.match('index.html') : null);
      return hit || (await net) || new Response('오프라인', { status: 503 });
    }));
  } else if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(V + '-fonts').then(async c => {
      const hit = await c.match(r);
      if (hit) return hit;
      try { const res = await fetch(r); c.put(r, res.clone()); return res; } catch (err) { return new Response('', { status: 503 }); }
    }));
  }
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow('./index.html#home')));
});

// 바로 서비스 워커: 앱·자세 인식 모델을 저장해 인터넷 없이도 동작
//
// 앱 파일(SHELL)은 버전마다 따로 저장하고, 설치할 때 한꺼번에 받는다(addAll: 하나라도 실패하면 아무것도 바뀌지 않는다).
// 실행 중에는 저장본만 쓰고 파일을 하나씩 갈아 끼우지 않는다 → 배포 직후나 연결이 끊겨도 옛 파일과 새 파일이 섞이지 않는다.
// 새 버전은 이 파일(sw.js)이 바뀌면 설치된다. 그래서 V 끝에 앱 파일들의 지문을 둔다: 앱 파일을 고치면 지문이 달라져야 하고,
// 안 맞으면 tests/platform.test.js가 실패한다(고치기: node tests/platform.test.js --fix). 앞부분(baro-vNN)은 배포할 때 올린다.
// 그때 app.js의 VER도 함께 올린다(설정 맨 아래의 '바로 v8.13 (NN)': NN이 다르면 같은 테스트가 실패한다. --fix는 그 줄을 고치지 않는다).
const V = 'baro-v65-77fabd72';
// 자세 인식 파일(약 15MB)은 따로 저장하고 MediaPipe·모델 파일이 바뀔 때만 다시 받는다 (앱을 올릴 때마다 다시 받지 않는다)
const AIV = 'baro-ai-0.10.21-9f9704e8';
const SHELL = ['./', 'index.html', 'style.css', 'golf.css', 'data.js', 'session.js', 'coach.js', 'pose-art.js', 'golf-art.js', 'golf.js', 'vendor/voice/player.js', 'vendor/voice/ko.json', 'vendor/voice/ko.bin', 'vendor/account/config.js', 'vendor/amplitude/totals.js', 'vendor/amplitude/client.js', 'vendor/amplitude/consent.js', 'vendor/amplitude/consent.css', 'vendor/amplitude/privacy.html', 'vendor/amplitude/replay.js', 'vendor/amplitude/engage.js', 'vendor/amplitude/analytics.js', 'vendor/amplitude/flags.js', 'vendor/account/control-views.js', 'vendor/account/portfolio.js', 'vendor/account/records.js', 'vendor/account/account.js', 'vendor/account/account.css', 'vendor/account/firebase.js', 'vendor/account/firebase-sdk.js', 'vendor/auto-update.js', 'resume-trial.js', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'vendor/fonts/Pretendard.woff2'];
const AI = ['vendor/mediapipe/vision_bundle.mjs', 'vendor/mediapipe/wasm/vision_wasm_internal.js', 'vendor/mediapipe/wasm/vision_wasm_internal.wasm', 'models/pose_landmarker_lite.task'];

// cache: 'reload' 로 브라우저 HTTP 캐시(Pages max-age=600)를 건너뛰어 새·옛 파일이 섞이지 않게
const fresh = l => l.map(u => new Request(u, { cache: 'reload' }));
const BASE = new URL('./', self.location).pathname;
const rel = u => (u.pathname.startsWith(BASE) ? u.pathname.slice(BASE.length) : null); // 이 앱 폴더 기준 경로
const offline = () => new Response('오프라인', { status: 503 });

// 앱 파일 전체를 한꺼번에 받아 저장 (설치할 때, 그리고 저장본에서 앱 파일이 빠진 것을 알았을 때)
let shelling = null;
const precache = () => shelling || (shelling = caches.open(V).then(c => c.addAll(fresh(SHELL))).finally(() => { shelling = null; }));

// 자세 인식 파일 채우기: 이미 있으면 그대로, 옛 버전의 저장본에 있으면 옮겨 담고, 그래도 없는 것만(net일 때) 내려받는다.
// 새로 채워 넣은 것이 있으면 열려 있는 화면에 알린다('오프라인 사용' 표시 갱신)
let filling = null;
function fillAI(net) {
  if (filling) return filling;
  return filling = (async () => {
    const c = await caches.open(AIV);
    let got = 0, miss = 0;
    for (const u of AI) {
      if (await c.match(u)) continue;
      try {
        const old = await caches.match(u);
        if (old) { await c.put(u, old); got++; continue; }
        if (!net) { miss++; continue; }
        const res = await fetch(new Request(u, { cache: 'reload' }));
        if (res.ok) { await c.put(u, res); got++; } else miss++;
      } catch (e) { miss++; }
    }
    if (got && !miss) for (const w of await self.clients.matchAll()) w.postMessage('ai-ready');
    return !miss;
  })().finally(() => { filling = null; });
}

self.addEventListener('install', e => {
  // 앱 파일만 받으면 바로 넘겨받는다(1초 안팎). 자세 인식 파일은 옛 저장본에서 옮겨 담기만 하고, 없는 것은 화면이 열린 뒤에 받는다
  e.waitUntil(precache().then(() => fillAI(false).catch(() => {})).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // 이 앱의 옛 저장본만 지운다 (같은 주소를 쓰는 다른 페이지의 저장본은 건드리지 않는다)
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('baro-') && k !== V && k !== AIV).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  // The installed app must also open with no connection. Never cache remote
  // assignments. If no SDK was loaded, the bridge retries online after consent.
  if (r.method === 'GET' && r.destination === 'script' && self.navigator?.onLine === false &&
      r.url === 'https://cdn.amplitude.com/script/efaa643dccf91b5196f35e380ebb9cf9.experiment.js') {
    e.respondWith(new Response('', { headers: { 'Content-Type': 'application/javascript', 'Cache-Control': 'no-store' } }));
    return;
  }
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;
  const path = rel(u);
  if (path != null && AI.includes(path)) {
    // 자세 인식 파일: 저장본만. 없으면 네트워크에서 받아 저장해 둔다
    e.respondWith(caches.open(AIV).then(async c => {
      const hit = await c.match(r, { ignoreSearch: true }) || await caches.match(r, { ignoreSearch: true });
      if (hit) return hit;
      try { const res = await fetch(r); if (res.ok && res.type === 'basic') e.waitUntil(c.put(r, res.clone()).catch(() => {})); return res; } catch (err) { return offline(); }
    }));
    return;
  }
  // 앱 파일: 이 버전의 저장본만 쓴다 (뒤에서 한 파일씩 새로 받아 덮어쓰지 않는다)
  e.respondWith(caches.open(V).then(async c => {
    const hit = await c.match(r, { ignoreSearch: true }) || (r.mode === 'navigate' ? await c.match('index.html') : null);
    if (hit) return hit;
    try {
      const res = await fetch(r);
      if (path != null && (SHELL.includes(path) || path === '')) e.waitUntil(precache().catch(() => {})); // 저장본이 비었다: 전체를 한꺼번에 다시 채운다
      return res;
    } catch (err) { return offline(); }
  }));
  if (r.mode === 'navigate') e.waitUntil(fillAI(true).catch(() => {})); // 앱을 열 때 빠진 자세 인식 파일이 있으면 채운다
});
// 화면이 '자세 인식 파일이 아직 없다'고 알려 오면 받아 둔다 (처음 설치한 직후)
self.addEventListener('message', e => {
  if (e.data === 'ai') e.waitUntil(fillAI(true).catch(() => {}));
  if (e.data === 'baro:check-assets') e.waitUntil((async () => {
    const cache = await caches.open(V);
    const urls = new Set((await cache.keys()).map(r => r.url));
    const ready = SHELL.every(path => urls.has(new URL(path, self.location).href));
    e.source?.postMessage({ type: 'baro:assets', version: Number(V.split('-')[1].slice(1)), ready });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow('./index.html#home')));
});

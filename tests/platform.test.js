// 배포·오프라인 캐시·파일 사이 약속·배포 전 브라우저 확인의 설치 규칙 테스트: node tests/platform.test.js
//   앱 파일을 고쳐 지문이 달라졌으면: node tests/platform.test.js --fix  (sw.js의 V·AIV 끝 8글자를 지금 파일에 맞춘다)
const fs = require('fs'), path = require('path'), crypto = require('crypto'), vm = require('vm');
const D = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(D, f), 'utf8');
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) fail++; };

/* ---------- 1) 서비스 워커의 파일 목록 = 실제 파일 = index.html = 배포 목록 ---------- */
let sw = read('sw.js');
const list = name => new Function('return ' + sw.match(new RegExp('const ' + name + ' = (\\[[^\\]]*\\]);'))[1])();
const SHELL = list('SHELL'), AI = list('AI');
const files = l => l.filter(f => f !== './');
ok(files(SHELL).concat(AI).every(f => fs.existsSync(path.join(D, f))), '서비스 워커 목록의 파일이 모두 있음 (' + (SHELL.length + AI.length) + '개)');
ok(new Set(SHELL.concat(AI)).size === SHELL.length + AI.length && !SHELL.some(f => AI.includes(f)), '목록에 중복 없음');
const html = read('index.html');
const setup = 'window.experimentConfig={instanceName:"baro-align",consentOptions:{consentRequired:true,consentStatus:"denied"}}'
const signature = "sha256-" + crypto.createHash("sha256").update(setup).digest("base64")
// The approved external experiment is optional and must never enter the offline shell.
const projectKey = read('vendor/account/config.js').match(/projectKey: '([a-f0-9]{32})', region: 'US'/)[1];
const tag = '<script src="https://cdn.amplitude.com/script/' + projectKey + '.experiment.js" id="amplitude-web-experiment" referrerpolicy="no-referrer"></script>';
const boot = '<script>' + setup + '</script>';
ok(html.includes(boot + '\n' + tag) && html.indexOf(boot) === html.indexOf('<script') && html.indexOf(tag) < html.indexOf('</head>') &&
  html.indexOf(tag) > html.indexOf('Content-Security-Policy'), '초기 거부 설정 다음에 Web Experiment 전용 태그가 head에 있음');
const localHtml = html.replace(tag, '').replace(boot, '');
const refs = [...localHtml.matchAll(/<(?:script[^>]*\ssrc|link[^>]*\shref)="([^"]+)"/g)].map(m => m[1]);
ok(refs.length >= 8 && refs.every(f => SHELL.includes(f)), 'index.html이 싣는 파일은 모두 SHELL에 있음: ' + refs.filter(f => !SHELL.includes(f)).join(', '));
// 거꾸로도 본다: 저장만 해 두고 싣지 않는 스크립트가 없어야 한다 (태그가 빠지면 오류 없이 그 기능만 사라진다: pose-art.js가 빠지면 조용히 막대 그림만 나온다)
// 순서도 약속이다: app.js는 열리자마자 첫 화면을 그리므로 그 앞에 나머지가 모두 있어야 하고(뒤에 실린 그림 파일은 첫 화면에서 쓰이지 않는다), golf.js는 golf-art.js를 쓴다
const scripts = [...localHtml.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(m => m[1]), shellJs = SHELL.filter(f => /\.js$/.test(f));
const deferred = ['vendor/account/firebase.js', 'vendor/account/firebase-sdk.js', 'vendor/amplitude/replay.js', 'vendor/amplitude/engage.js', 'vendor/amplitude/analytics.js', 'vendor/amplitude/flags.js'];
ok(deferred.every(f => SHELL.includes(f)) && read('vendor/account/account.js').includes("import('./firebase.js')") && read(deferred[0]).includes("from './firebase-sdk.js'"), '회원 인증 모듈과 분석 SDK는 오프라인 저장 후 필요할 때만 불러옴');
ok(shellJs.every(f => scripts.includes(f) || deferred.includes(f)) && new Set(scripts).size === scripts.length, 'SHELL의 스크립트는 모두 index.html이 한 번씩 실음: 빠진 것 ' + shellJs.filter(f => !scripts.includes(f) && !deferred.includes(f)).join(', '));
ok(SHELL.includes('vendor/amplitude/privacy.html') && refs.includes('vendor/amplitude/consent.css'), '오프라인에서도 약관과 선택 동의 화면을 열 수 있음');
const ORDER = ['data.js', 'session.js', 'coach.js', 'pose-art.js', 'golf-art.js', 'golf.js', 'vendor/voice/player.js', 'vendor/account/config.js', 'vendor/amplitude/totals.js', 'vendor/amplitude/client.js', 'vendor/amplitude/consent.js', 'vendor/account/control-views.js', 'vendor/account/portfolio.js', 'vendor/account/records.js', 'vendor/account/account.js', 'vendor/auto-update.js', 'resume-trial.js', 'app.js'];
ok(scripts.join() === ORDER.join(), '스크립트를 싣는 순서: ' + ORDER.join(' → ') + ' (지금 ' + scripts.join(' → ') + ')');
ok(!/<script[^>]*\s(?:async|defer|type="module")/.test(html), '스크립트는 적힌 순서대로 실림 (async · defer · module 없음)');
ok(!/<script(?![^>]*\ssrc=)[^>]*>/.test(html.replace(boot, '')) && !/\son[a-z]+\s*=/.test(html), '승인된 초기 거부 설정 외 인라인 스크립트와 이벤트 속성 없음');
const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1].split(';').map(s => s.trim()) || [];
ok(["default-src 'none'", "base-uri 'none'", "object-src 'none'", "manifest-src 'self'", "worker-src 'self'", "font-src 'self'"].every(d => policy.includes(d)) &&
  policy.includes("script-src 'self' 'wasm-unsafe-eval' https://apis.google.com https://cdn.amplitude.com https://app.amplitude.com '" + signature + "'") &&
  policy.includes("connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://api2.amplitude.com https://api.eu.amplitude.com https://sr-client-cfg.amplitude.com https://api-sr.amplitude.com https://flag.lab.amplitude.com https://api.lab.amplitude.com https://gs.amplitude.com") &&
  policy.includes("img-src 'self' data: blob: https://engagement-static.amplitude.com") &&
  policy.includes("frame-src 'self' https://golfer-maker-mvp.firebaseapp.com") && policy.includes("media-src 'self' blob:") && policy.includes("form-action 'none'"),
  'CSP는 Firebase 인증 및 기록 저장과 승인한 통계 목적지만 허용하고 영상은 로컬에서 재생');
// 설치 정보(manifest)가 가리키는 아이콘도 실제로 있고 저장 목록에 있어야 한다(브라우저 확인에서는 아이콘을 받지 않아 걸리지 않는다).
// 주소는 모두 상대 주소여야 한다: GitHub Pages는 사이트를 /<저장소 이름>/ 아래에 두므로 '/'로 시작하는 주소는 사이트 밖을 가리킨다
const man = JSON.parse(read('manifest.webmanifest')), icons = (man.icons || []).map(i => i.src), rel = u => typeof u === 'string' && !/^(\/|[a-z][a-z0-9+.-]*:)/i.test(u);
const badIcon = icons.filter(f => !rel(f) || !SHELL.includes(f) || !fs.existsSync(path.join(D, f)));
ok(icons.length > 0 && !badIcon.length && rel(man.start_url) && rel(man.scope), `manifest의 아이콘 ${icons.length}개가 모두 있고 SHELL에 있음, 시작 주소 · 범위 · 아이콘은 상대 주소` + (badIcon.length ? ' ✗ ' + badIcon.join(', ') : ''));
const yml = read('.github/workflows/pages.yml'), cp = (yml.match(/cp -r ([^\n]+) _site\//) || [])[1] || '';
const top = [...new Set(files(SHELL).concat(AI, ['sw.js']).map(f => f.split('/')[0]))];
ok(top.every(f => cp.split(/\s+/).includes(f)), '배포 목록(pages.yml)에 모든 앱 파일·폴더가 있음: 빠진 것 ' + top.filter(f => !cp.split(/\s+/).includes(f)).join(', '));
const tests = fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js'));
ok(tests.every(f => yml.includes('node tests/' + f)), '배포 전에 모든 테스트 파일을 돌림: 빠진 것 ' + tests.filter(f => !yml.includes('node tests/' + f)).join(', '));
// 배포 전 브라우저 확인(tests/e2e/smoke.js)도 돌린다: test 다음에 돌고, build는 그것까지 통과해야 돈다 → 실패하면 배포되지 않는다(사이트는 그대로)
const job = n => (yml.match(new RegExp('\\n  ' + n + ':\\n((?:(?:    .*)?\\n)*)')) || [])[1] || ''; // jobs 아래 그 작업의 줄들 (다음 작업이나 그 앞의 주석에서 끝난다)
const needs = n => ((job(n).match(/^    needs: *(.+)$/m) || [])[1] || '').replace(/[\[\]\s]/g, '').split(',').filter(Boolean);
ok(/^      - run: node tests\/e2e\/smoke\.js$/m.test(job('smoke')) && fs.existsSync(path.join(__dirname, 'e2e', 'smoke.js')) && /^    timeout-minutes: \d+$/m.test(job('smoke')), '배포 전에 브라우저 확인(tests/e2e/smoke.js)을 돌림 (제한 시간 있음)');
ok(needs('smoke').includes('test') && needs('build').includes('smoke') && needs('deploy').includes('build'), `브라우저 확인이 실패하면 배포하지 않음: test → smoke → build → deploy (지금 smoke ← ${needs('smoke')}, build ← ${needs('build')}, deploy ← ${needs('deploy')})`);
ok(needs('build').includes('test') && needs('build').includes('accounts') && needs('build').includes('webkit') &&
  job('accounts').includes('run: node tests/e2e/google.js') && job('webkit').includes('run: BARO_WEBKIT=1 node tests/e2e/google.js') &&
  /--project demo-golfer-maker --only auth,firestore .*tests\/e2e\/accounts\.js/.test(job('accounts')) &&
  !job('accounts').includes('BARO_AUTH_ONLY') && needs('published').includes('deploy') &&
  /^      - run: node tests\/e2e\/published\.js$/m.test(job('published')),
  '회원 검사에는 두 에뮬레이터가 필요함 · 검사 후에만 배포 · 배포한 주소에서 다시 확인');
// 그 순서를 무력하게 만드는 것도 없어야 한다: 실패해도 넘어가는 표시(continue-on-error)나 조건(if)이 붙으면 확인이 실패하거나 건너뛰어도 배포될 수 있다.
// test 작업은 테스트 파일을 하나씩 그대로 돌린다('|| true' 같은 덧붙임이 있으면 실패해도 통과한다)
const runsOf = n => [...job(n).matchAll(/^ +(?:- )?run: *(.*)$/gm)].map(m => m[1]);
ok(!/^ *(?:- *)?(?:continue-on-error|if) *:/m.test(yml), '워크플로에 continue-on-error · if 없음 (확인이 실패하거나 건너뛴 채로 배포되는 길이 없음)');
ok(runsOf('test').slice().sort().join('\n') === tests.map(f => 'node tests/' + f).sort().join('\n'), 'test 작업의 명령은 테스트 파일을 하나씩 그대로 돌리는 것뿐 (덧붙인 것 없음)');

/* ---------- 2) 지문: 앱 파일이 바뀌면 캐시 이름(V)도 바뀌어야 새 버전이 사용자에게 간다 ---------- */
// 서비스 워커는 저장본만 쓰므로(파일을 하나씩 갈아 끼우지 않음), sw.js가 그대로면 고친 앱 파일이 영영 전달되지 않는다
const print = l => { const h = crypto.createHash('sha256'); for (const f of files(l)) { h.update(f + '\0'); h.update(fs.readFileSync(path.join(D, f))); h.update('\0'); } return h.digest('hex').slice(0, 8); };
const want = { V: print(SHELL), AIV: print(AI) };
// 지문이 빠져 있어도(배포할 때 'baro-v25'라고만 적은 경우) 읽고, --fix가 붙여 준다
const RE = { V: /const V = '(baro-v\d+)(?:-([0-9a-f]{8}))?';/, AIV: /const AIV = '(baro-ai-[\d.]+)(?:-([0-9a-f]{8}))?';/ };
const names = { V: sw.match(RE.V), AIV: sw.match(RE.AIV) };
if (process.argv.includes('--fix') && names.V && names.AIV) {
  const next = sw.replace(names.V[0], `const V = '${names.V[1]}-${want.V}';`).replace(names.AIV[0], `const AIV = '${names.AIV[1]}-${want.AIV}';`);
  if (next !== sw) { fs.writeFileSync(path.join(D, 'sw.js'), next); sw = next; console.log(`     sw.js 지문을 맞췄어요: V …-${want.V}, AIV …-${want.AIV}`); }
  names.V = sw.match(RE.V); names.AIV = sw.match(RE.AIV);
}
ok(!!names.V && names.V[2] === want.V, `sw.js의 V 지문이 앱 파일과 맞음 (지금 ${names.V ? names.V[2] : '없음'}, 파일 ${want.V}) — 다르면: node tests/platform.test.js --fix`);
ok(!!names.AIV && names.AIV[2] === want.AIV, `sw.js의 AIV 지문이 자세 인식 파일과 맞음 (지금 ${names.AIV ? names.AIV[2] : '없음'}, 파일 ${want.AIV})`);
ok(/MediaPipe Tasks Vision 0\.10\.21/.test(read('README.md')) === /baro-ai-0\.10\.21-/.test(sw), 'AIV의 MediaPipe 버전이 README와 같음');
// 판 이름표(app.js의 VER, v7.4): 설정 화면 맨 아래 맺음말의 '바로 v7.4 (NN)'. NN은 위의 V 앞부분(baro-vNN)과 같아야 한다 — 배포할 때 sw.js의 NN만 올리고 이름표를 잊으면 여기서 실패한다.
// --fix는 지문(V · AIV의 끝 8글자)만 맞춘다. 이름표는 손으로 올린다(어느 판인지는 사람이 정한다)
const appSrc = read('app.js'), ver = appSrc.match(/\nconst VER = \{ name: '(v\d+\.\d+)', sw: (\d+) \};\n/), nn = names.V ? +names.V[1].slice(6) : NaN;
ok(!!ver && JSON.parse(read('analytics/properties.json')).protocol.app_version === ver[1].slice(1),
  '분석용 앱 버전과 앱 화면의 출시 버전 일치');
ok(!!ver && (appSrc.match(/\bconst VER\b/g) || []).length === 1 && +ver[2] === nn && /<p class="note">영상은 전송하지 않아요\. 운동 기록은 동의한 경우에만 계정에 저장해요\.<br>바로 \$\{VER\.name\} \(\$\{VER\.sw\}\)<\/p>/.test(appSrc),
  `판 이름표(app.js의 VER)의 묶음 번호가 sw.js의 baro-vNN과 같고, 설정 화면 맺음말에 그 이름과 번호가 적힘 (지금 VER ${ver ? ver[1] + ' · ' + ver[2] : '없음'}, sw.js ${nn}) — 다르면 app.js의 VER을 손으로 올린다(--fix는 고치지 않는다)`);

/* ---------- 3) 서비스 워커 동작 (가짜 캐시·네트워크로 실제 sw.js를 돌린다) ---------- */
function world(net) { // net: url → 내용 (없으면 실패). 돌려주는 값: 이벤트 보내기, 캐시 들여다보기, 요청 기록
  const stores = new Map(), log = [], posted = [], L = {};
  const base = 'https://x.test/app/', abs = u => new URL(typeof u === 'string' ? u : u.url, base).href.split('#')[0];
  const key = (u, o) => { const a = abs(u); return o && o.ignoreSearch ? a.split('?')[0] : a; };
  class Req { constructor(u, o = {}) { this.url = abs(u); this.method = o.method || 'GET'; this.mode = o.mode || 'cors'; this.cache = o.cache || 'default'; } }
  class Res { constructor(body, o = {}) { this.body = body; this.status = o.status || 200; this.ok = this.status >= 200 && this.status < 300; this.type = 'basic'; } clone() { return new Res(this.body, { status: this.status }); } }
  const fetch = async r => { const u = abs(r); log.push(u.replace(base, '') || './'); if (!(u in net) || net[u] == null) throw new Error('net'); return new Res(net[u]); };
  const cacheOf = name => { if (!stores.has(name)) stores.set(name, new Map()); const m = stores.get(name); return {
    match: async (u, o) => { for (const [k, v] of m) if ((o && o.ignoreSearch ? k.split('?')[0] : k) === key(u, o)) return v.clone(); },
    put: async (u, res) => { m.set(abs(u), res); },
    addAll: async reqs => { const got = await Promise.all(reqs.map(async r => { const res = await fetch(r); if (!res.ok) throw new Error('bad'); return [abs(r), res]; })); for (const [k, v] of got) m.set(k, v); } }; };
  const caches = { open: async n => cacheOf(n), keys: async () => [...stores.keys()], delete: async n => stores.delete(n),
    match: async (u, o) => { for (const n of stores.keys()) { const hit = await cacheOf(n).match(u, o); if (hit) return hit; } } };
  const self = { location: new URL(base + 'sw.js'), addEventListener: (t, f) => { L[t] = f; }, skipWaiting: async () => { self.skipped = true; },
    clients: { claim: async () => {}, matchAll: async () => [{ postMessage: m => posted.push(m) }], openWindow: async () => {} } };
  vm.runInNewContext(sw, { self, caches, fetch, Request: Req, Response: Res, URL, location: self.location });
  const fire = async (type, init = {}) => { const waits = []; let resp; const e = Object.assign({ waitUntil: p => waits.push(p), respondWith: p => { resp = p; } }, init); L[type](e); const r = resp ? await resp : undefined; await Promise.all(waits); return r; };
  const get = (u, mode) => fire('fetch', { request: new Req(u, { mode }) });
  const seed = (name, tag, l) => { const m = new Map(); for (const f of l) m.set(base + (f === './' ? '' : f), new Res(tag + ':' + f)); stores.set(name, m); }; // 이미 깔려 있던 저장본
  const bodies = n => [...(stores.get(n) || new Map()).values()].map(v => v.body);
  return { fire, get, seed, bodies, stores, log, posted, self, base, keysOf: n => [...(stores.get(n) || new Map()).keys()].map(k => k.replace(base, '') || './') };
}
const site = tag => { const o = {}; for (const f of SHELL.concat(AI)) o['https://x.test/app/' + (f === './' ? '' : f)] = tag + ':' + f; return o; };
const Vn = sw.match(/const V = '([^']+)';/)[1], AIn = sw.match(/const AIV = '([^']+)';/)[1]; // 지금 sw.js에 적힌 캐시 이름 그대로
(async () => {
  { // 처음 설치: 앱 파일만 받고 바로 넘겨받는다. 자세 인식 파일은 화면이 열린 뒤(알림 또는 다음 실행)에 받는다
    const W = world(site('new'));
    await W.fire('install');
    ok(W.self.skipped && W.keysOf(Vn).length === SHELL.length && W.keysOf(AIn).length === 0 && !W.log.some(u => AI.includes(u)), `설치: 앱 파일 ${SHELL.length}개만 받고 넘겨받음 (자세 인식 15MB를 기다리지 않음)`);
    await W.fire('activate');
    await W.fire('message', { data: 'ai' });
    ok(W.keysOf(AIn).length === AI.length && W.posted.includes('ai-ready'), '화면이 알리면 자세 인식 파일을 받아 두고 다 받았다고 알림');
    const n = W.log.length;
    const a = await W.get('app.js'), h = await W.get('index.html?source=pwa', 'navigate'), m = await W.get('models/pose_landmarker_lite.task');
    ok(a.body === 'new:app.js' && h.body === 'new:index.html' && m.body === 'new:models/pose_landmarker_lite.task' && W.log.length === n, '실행 중: 저장본만 쓰고 네트워크 요청 0번 (뒤에서 한 파일씩 갈아 끼우지 않음)');
  }
  { // 옛 버전(파일마다 뒤에서 갱신하던 v24)이 깔린 기기에 새 버전이 설치될 때
    const W = world(site('new'));
    W.seed('baro-v24', 'old', SHELL.concat(AI)); W.seed('other-site', 'x', ['a.js']);
    await W.fire('install');
    ok(W.keysOf(AIn).length === AI.length && !W.log.some(u => AI.includes(u)), '새 버전 설치: 자세 인식 파일은 옛 저장본에서 옮겨 담고 다시 내려받지 않음');
    ok(W.bodies('baro-v24').every(b => b.startsWith('old:')) && W.bodies(Vn).length === SHELL.length && W.bodies(Vn).every(b => b.startsWith('new:')), '설치하는 동안 옛 저장본은 그대로, 새 저장본은 전부 새 파일');
    await W.fire('activate');
    ok(!W.stores.has('baro-v24') && W.stores.has(Vn) && W.stores.has(AIn) && W.stores.has('other-site'), '넘겨받으면 이 앱의 옛 저장본만 지움 (다른 페이지의 저장본은 그대로)');
  }
  { // 새 버전을 받다가 한 파일이 실패: 설치가 통째로 실패하고 섞인 저장본이 생기지 않는다
    const net = site('new'); net['https://x.test/app/golf.js'] = null;
    const W = world(net); let threw = false;
    try { await W.fire('install'); } catch (e) { threw = true; }
    ok(threw && !W.self.skipped && W.keysOf(Vn).length === 0, '한 파일이라도 못 받으면 설치 실패: 새 저장본에 아무것도 남지 않음 (옛·새 파일이 섞이지 않음)');
  }
  { // 인터넷 없음
    const W2 = world({}); W2.seed(Vn, 'new', SHELL);
    const h = await W2.get('', 'navigate'), deep = await W2.get('index.html#stats', 'navigate'), settings = await W2.get('index.html#settings', 'navigate'), miss = await W2.get('nope.js'), wasm = await W2.get('vendor/mediapipe/wasm/vision_wasm_internal.wasm');
    ok(h.body === 'new:./' && deep.body === 'new:index.html' && settings.body === 'new:index.html' && miss.status === 503 && wasm.status === 503, '오프라인에서 홈과 기록, 설정을 열 수 있고 없는 파일은 503을 돌려준다');
  }
  { // 저장본이 비워진 뒤 온라인으로 열면: 네트워크로 보여 주고 앱 파일 전체를 한꺼번에 다시 채운다
    const W = world(site('new'));
    const h = await W.get('index.html', 'navigate');
    ok(h.body === 'new:index.html' && W.keysOf(Vn).length === SHELL.length && W.keysOf(AIn).length === AI.length, '저장본이 비어 있으면 스스로 다시 채움 (앱 파일 전체 + 자세 인식 파일)');
  }

  /* ---------- 4) 파일 사이 약속 ---------- */
  global.window = {};
  require(D + '/data.js'); require(D + '/session.js'); require(D + '/golf.js');
  const SC = window.SC, Gf = window.Golf, app = read('app.js'), golf = read('golf.js');
  const used = (src, obj) => [...new Set([...src.matchAll(new RegExp('\\b' + obj + '\\.([A-Za-z_]\\w*)', 'g'))].map(m => m[1]))];
  const UI = ['attach', 'open', 'close', 'award', 'reward', 'summary', 'sync']; // 브라우저에서만 생기는 것 (golf.js 아래쪽)
  const missG = used(app, 'Golf').filter(k => !(k in Gf) && !UI.includes(k));
  ok(!missG.length && UI.every(k => new RegExp('\\b' + k + '\\b').test(golf.slice(golf.lastIndexOf('return Object.assign(api')))), 'app.js가 쓰는 Golf.* 가 모두 있음: 없는 것 ' + missG.join(', '));
  const missS = used(app, 'SC').concat(used(golf, 'SC')).filter(k => !(k in SC));
  ok(!missS.length, 'app.js · golf.js가 쓰는 SC.* 가 모두 있음: 없는 것 ' + [...new Set(missS)].join(', '));
  // 캐디 조언이 권하는 운동은 지금 도감에 있는 운동이어야 한다 (없는 id면 결과 화면이 멈춘다)
  const tips = [Gf.caddie({ lat: 9, short: 0, putts3: 0 }, { dist: 0, acc: 0, stab: 0 }), Gf.caddie({ lat: 0, short: 9, putts3: 0 }, { dist: 0, acc: 0, stab: 0 }), Gf.caddie({ lat: 0, short: 0, putts3: 9 }, { dist: 0, acc: 0, stab: 0 }), Gf.caddie({ lat: 0, short: 0, putts3: 0 }, { dist: 90, acc: 90, stab: 90 })];
  const ids = tips.flatMap(t => t.ex);
  ok(tips.every(t => t && typeof t.t === 'string') && ids.length === 9 && ids.every(id => SC.EX[id] && !SC.EX[id].retired), '캐디 조언의 운동 9가지가 모두 도감에 있음');
  // 능력치 ← 목적 짝이 앱(결과 화면 표시)과 골프(계산)에서 같다
  const from = new Function('return ' + app.match(/const STAT_FROM = (\{[^}]*\})/)[1])(), e1 = { date: '2026-12-12', min: 30, lv: 'normal', holes: [{ id: 'wallSit', sets: 2, sec: 40, d: 0 }] };
  const x = Gf.xpSplit(e1), topStat = Object.keys(x).sort((a, b) => x[b] - x[a])[0];
  ok(from[topStat] === SC.EX.wallSit.goal && Object.values(from).sort().join() === Object.keys(SC.GOALS).sort().join(), '결과 화면의 능력치 출처 표시가 골프 계산과 같은 짝: ' + JSON.stringify(from));

  /* ---------- 5) 캐릭터 색: 운동 캐릭터(pose-art.js)는 투어 캐릭터(golf-art.js)의 색을 손으로 옮겨 적어 쓴다 ---------- */
  // 한쪽만 고치면 같은 사람이 화면마다 다른 색으로 나온다. 적힌 모양(줄바꿈·따옴표·대소문자·#fff 줄임)이 아니라 값을 견준다
  const palette = src => {
    const one = n => (src.match(new RegExp('\\b' + n + ' = ([\'"])(#[0-9a-fA-F]{3,8})\\1')) || [])[2];
    const i = src.search(/\bLOOK = \{/); let look = null;
    if (i >= 0) { const a = src.indexOf('{', i); let d = 0, j = a; for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && !--d) break; } try { look = new Function('return ' + src.slice(a, j + 1))(); } catch (e) {} }
    return { INK: one('INK'), INK2: one('INK2'), LIME: one('LIME'), LOOK: look || {} };
  };
  const hex = v => { const h = String(v).trim().toLowerCase(); return /^#[0-9a-f]{3}$/.test(h) ? '#' + [...h.slice(1)].map(c => c + c).join('') : h; };
  const PAL = { pose: palette(read('pose-art.js')), golf: palette(read('golf-art.js')) }, LINES = ['INK', 'INK2', 'LIME'];
  const offL = LINES.filter(k => !PAL.pose[k] || !PAL.golf[k] || hex(PAL.pose[k]) !== hex(PAL.golf[k]));
  ok(!offL.length, '선·그늘 선·라임 색(INK · INK2 · LIME)이 pose-art.js와 golf-art.js에서 같음' + (offL.length ? ' ✗ ' + offL.map(k => `${k} ${PAL.pose[k]} ≠ ${PAL.golf[k]}`).join(', ') : ''));
  // 약속: 투어 캐릭터의 색 칸은 모두 운동 캐릭터에도 같은 값으로 있다. 운동 캐릭터에만 있어도 되는 칸은 허리띠(belt) 하나뿐이다(투어 그림에는 허리띠가 없다): 견줄 상대가 없어 견주지 않는다.
  // 그 밖의 칸이 운동 캐릭터에만 있으면 실패한다(투어 쪽에서 칸을 지우면 그 색은 더는 견줘지지 않으므로). 몸 치수(BODY)는 두 그림이 서로 달라 견주지 않는다
  const offK = [], only = []; let cells = 0;
  for (const g of Object.keys(PAL.golf.LOOK)) for (const k of Object.keys(PAL.golf.LOOK[g])) {
    const a = PAL.golf.LOOK[g][k], b = (PAL.pose.LOOK[g] || {})[k]; cells++;
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.some((v, n) => hex(v) !== hex(b[n]))) offK.push(`${g}.${k} ${JSON.stringify(b)} ≠ ${JSON.stringify(a)}`);
  }
  for (const g of Object.keys(PAL.pose.LOOK)) for (const k of Object.keys(PAL.pose.LOOK[g])) if (!(PAL.golf.LOOK[g] && k in PAL.golf.LOOK[g]) && !only.includes(k)) only.push(k);
  const both = ['golf', 'pose'].every(f => Object.keys(PAL[f].LOOK).sort().join() === 'f,m');
  const extra = only.filter(k => k !== 'belt');
  ok(both && cells >= 2 && !offK.length && !extra.length, `캐릭터 색(LOOK: 남·여 ${cells}칸)이 pose-art.js와 golf-art.js에서 같음 (운동 캐릭터에만 있는 허리띠 belt와 몸 치수 BODY는 견주지 않음)` + (both ? '' : ' ✗ LOOK을 읽지 못함') + (offK.length ? ' ✗ ' + offK.join(', ') : '') + (extra.length ? ` ✗ 운동 캐릭터에만 있는 칸: ${extra.join(' · ')}` : ''));

  /* ---------- 6) 배포 전 브라우저 확인 도구(tests/e2e)의 설치 규칙: 버전·해시 고정, 새 버전은 7일 뒤에 ---------- */
  const e2e = f => read('tests/e2e/' + f), pkg = JSON.parse(e2e('package.json')), pm = pkg.packageManager || '';
  const pv = (pm.match(/^pnpm@(\d+)\.(\d+)\.(\d+)\+sha512\.[0-9a-f]{128}$/) || []).slice(1).map(Number);
  // minimumReleaseAge · trustPolicy는 pnpm 10.21부터 둘 다 지켜진다. 해시(+sha512)까지 적어야 내려받은 pnpm이 그 파일인지 corepack이 확인한다
  ok(pv.length === 3 && (pv[0] > 10 || (pv[0] === 10 && pv[1] >= 21)), `pnpm을 버전과 해시로 고정(packageManager: pnpm@10.21 이상 + sha512): 지금 ${pm.slice(0, 40) || '없음'}`);
  const deps = Object.entries(Object.assign({}, pkg.dependencies, pkg.devDependencies)), lock = e2e('pnpm-lock.yaml');
  const loose = deps.filter(([n, v]) => !/^\d+\.\d+\.\d+$/.test(v) || !lock.includes(`\n  ${n}@${v}:\n    resolution: {integrity: sha512-`)).map(([n, v]) => n + '@' + v);
  ok(pkg.private === true && deps.length > 0 && !loose.length, `확인 도구의 의존성 ${deps.length}개가 정확한 버전(^ · ~ · 주소 없음)이고 잠금 파일에 같은 버전·해시로 있음` + (loose.length ? ' ✗ ' + loose.join(', ') : ''));
  const ws = e2e('pnpm-workspace.yaml'), age = +((ws.match(/^minimumReleaseAge: *(\d+) *$/m) || [])[1] || 0);
  ok(age >= 10080 && /^trustPolicy: *no-downgrade *$/m.test(ws), `올라온 지 7일(10080분)이 안 된 버전과 출처 증명이 약해진 버전은 설치하지 않음 (지금 ${age}분)`);
  // 배포 작업: corepack으로 그 pnpm을(해시까지 같은 값으로) 준비한 뒤에만 pnpm을 쓰고, 잠금 파일 그대로 설치한다. npm · yarn으로 설치하지 않는다
  const sj = job('smoke'), at = t => sj.indexOf(t), steps = ['- run: corepack enable\n', `- run: corepack prepare ${pm} --activate\n`, '- run: pnpm install --frozen-lockfile\n        working-directory: tests/e2e\n', '- run: node tests/e2e/smoke.js\n', '- run: node tests/e2e/usage.js\n'];
  ok(!!pm && steps.every((t, n) => at(t) >= 0 && (!n || at(steps[n - 1]) < at(t))) && sj.search(/run: *pnpm\b/) > at(steps[1]) && !/\b(npm (install|i|ci|exec)|npx|yarn)\b/.test(yml), '배포 작업이 packageManager와 같은 pnpm(버전·해시)을 corepack으로 준비하고 잠금 파일 그대로 설치함 (--frozen-lockfile · npm/yarn 없음)');
  // smoke 작업이 하는 일은 이 다섯 명령과 액션 둘뿐이다: 내려받아 돌리는 스크립트나 브라우저 내려받기 같은 단계가 끼어들면 실패한다
  const wantRun = ['corepack enable', `corepack prepare ${pm} --activate`, 'pnpm install --frozen-lockfile', 'node tests/e2e/smoke.js', 'node tests/e2e/usage.js', 'node tests/e2e/weekly.js', 'node tests/e2e/upgrade.js'], usesS = [...sj.matchAll(/\buses: *([^@\s]+)/g)].map(m => m[1]);
  ok(runsOf('smoke').join('\n') === wantRun.join('\n') && usesS.join() === 'actions/checkout,actions/setup-node', `smoke 작업의 단계는 정해진 것뿐: 액션 2개(checkout · setup-node)와 명령 ${wantRun.length}개 (지금 액션 ${usesS.length}개 · 명령 ${runsOf('smoke').length}개)`);
  const uses = [...yml.matchAll(/\buses: *(\S+)(.*)/g)], badU = uses.filter(m => !/^actions\/[\w-]+@[0-9a-f]{40}$/.test(m[1]) || !/^ # v\d/.test(m[2])).map(m => m[1]);
  ok(uses.length >= 5 && !badU.length, `워크플로의 액션 ${uses.length}개가 모두 actions/* 이고 커밋 SHA로 고정(태그는 주석)` + (badU.length ? ' ✗ ' + badU.join(', ') : ''));

  console.log(fail ? `\n${fail} FAILED` : '\n모두 통과');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

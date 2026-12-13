// 배포·오프라인 캐시·파일 사이 약속 테스트: node tests/platform.test.js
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
const refs = [...html.matchAll(/<(?:script[^>]*\ssrc|link[^>]*\shref)="([^"]+)"/g)].map(m => m[1]);
ok(refs.length >= 8 && refs.every(f => SHELL.includes(f)), 'index.html이 싣는 파일은 모두 SHELL에 있음: ' + refs.filter(f => !SHELL.includes(f)).join(', '));
// 거꾸로도 본다: 저장만 해 두고 싣지 않는 스크립트가 없어야 한다 (태그가 빠지면 오류 없이 그 기능만 사라진다: pose-art.js가 빠지면 조용히 막대 그림만 나온다)
// 순서도 약속이다: app.js는 열리자마자 첫 화면을 그리므로 그 앞에 나머지가 모두 있어야 하고(뒤에 실린 그림 파일은 첫 화면에서 쓰이지 않는다), golf.js는 golf-art.js를 쓴다
const scripts = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(m => m[1]), shellJs = SHELL.filter(f => /\.js$/.test(f));
ok(shellJs.every(f => scripts.includes(f)) && new Set(scripts).size === scripts.length, 'SHELL의 스크립트는 모두 index.html이 한 번씩 실음: 빠진 것 ' + shellJs.filter(f => !scripts.includes(f)).join(', '));
const ORDER = ['data.js', 'session.js', 'coach.js', 'pose-art.js', 'golf-art.js', 'golf.js', 'app.js'];
ok(scripts.join() === ORDER.join(), '스크립트를 싣는 순서: ' + ORDER.join(' → ') + ' (지금 ' + scripts.join(' → ') + ')');
ok(!/<script[^>]*\s(?:async|defer|type="module")/.test(html), '스크립트는 적힌 순서대로 실림 (async · defer · module 없음)');
ok(!/<script(?![^>]*\ssrc=)[^>]*>/.test(html) && !/\son[a-z]+\s*=/.test(html), 'index.html에 태그 안 스크립트·on… 속성 없음 (CSP가 막는다)');
ok(/http-equiv="Content-Security-Policy"/.test(html) && /script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval';/.test(html) && /connect-src 'self'/.test(html) && !/script-src[^;]*'unsafe-inline'/.test(html), 'CSP: 같은 출처 스크립트만, 바깥 연결 없음');
const yml = read('.github/workflows/pages.yml'), cp = (yml.match(/cp -r ([^\n]+) _site\//) || [])[1] || '';
const top = [...new Set(files(SHELL).concat(AI, ['sw.js']).map(f => f.split('/')[0]))];
ok(top.every(f => cp.split(/\s+/).includes(f)), '배포 목록(pages.yml)에 모든 앱 파일·폴더가 있음: 빠진 것 ' + top.filter(f => !cp.split(/\s+/).includes(f)).join(', '));
const tests = fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js'));
ok(tests.every(f => yml.includes('node tests/' + f)), '배포 전에 모든 테스트 파일을 돌림: 빠진 것 ' + tests.filter(f => !yml.includes('node tests/' + f)).join(', '));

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
    const h = await W2.get('', 'navigate'), deep = await W2.get('index.html#stats', 'navigate'), miss = await W2.get('nope.js'), wasm = await W2.get('vendor/mediapipe/wasm/vision_wasm_internal.wasm');
    ok(h.body === 'new:./' && deep.body === 'new:index.html' && miss.status === 503 && wasm.status === 503, '오프라인: 저장된 앱은 열리고, 없는 파일은 503');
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

  console.log(fail ? `\n${fail} FAILED` : '\n모두 통과');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

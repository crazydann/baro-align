// 배포 전 브라우저 확인: node tests/e2e/smoke.js   (처음 한 번: tests/e2e에서 pnpm install --frozen-lockfile)
//   배포 묶음을 pages.yml의 복사 목록 그대로 임시 폴더에 만들고, GitHub Pages처럼 하위 경로(/baro/) 아래에 올려 실제 브라우저(헤드리스 크롬)로 열어 본다.
//   A. 서비스 워커 없이 처음 연 앱: 홈(꾸밈이 먹었는지) → 루틴 시트 → 가장 짧은 운동을 끝까지(첫 운동에 '쉬움'을 누른다) → 기록 탭의 설정에 있는 '목소리' 줄 · 도감 전체 → 바로 투어의 장면과 스윙 한 번
//   B. 서비스 워커를 켠 앱: 앱 파일과 자세 인식 파일이 저장되고, 인터넷을 끊고 다시 열어도 홈이 뜬다
//   C. 쓰던 기록 위에 연 앱(업데이트한 뒤의 첫 실행): v7.0이 남긴 저장본(state-v70.json)을 넣고 토요일(주말 대회가 열리는 날)에 연다 → 홈 → 기록 탭 → 일정을 바꿔 저장 → 다시 열기 → 투어(치던 라운드)
//   스크립트 오류, 콘솔 오류, 실패한 같은 출처 요청, 앱이 띄운 알림 줄(#warn)이 하나라도 있으면 실패한다. 브라우저를 못 열어도 실패한다(건너뛰지 않는다).
//   보지 않는 것: 아이폰 사파리, 카메라와 자세 인식, 음성(소리가 나는지 · 어떤 목소리인지: 헤드리스 크롬에는 목소리가 없다), 알림, 백업 내보내기 · 불러오기
// 환경 변수
//   SMOKE_SRC     확인할 소스 폴더 (기본: 이 저장소). 그 폴더는 읽기만 한다
//   SMOKE_CHROME  쓸 브라우저 실행 파일(주면 그것만 쓴다). 없으면 CHROME_BIN, 그것이 안 열리면 설치된 크롬(channel: 'chrome'). 브라우저를 내려받지 않는다
//   SMOKE_SHOTS   폴더를 주면 확인한 화면마다, 그리고 실패한 자리의 화면을 그 폴더에 PNG로 남긴다
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const T0 = Date.now();
const SRC = path.resolve(process.env.SMOKE_SRC || path.join(__dirname, '..', '..'));
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) fail++; return !!c; };
let STEP = '준비'; // 지금 하는 일 (끝나지 않고 멈췄을 때 어디서 멈췄는지 적는다)
// 오류를 한 줄로: 첫 줄(앞의 'page.evaluate: Error: ' 같은 머리말은 뗀다) + 무엇을 기다리다 멈췄는지 + 오류가 난 자리(파일:줄)
const first = e => {
  const m = String(e && e.message || e).replace(/\u001b\[[0-9;]*m/g, ''), l = m.split('\n')[0].replace(/^[A-Za-z]+\.[A-Za-z]+: (Error: )?/, '');
  const w = (m.match(/waiting for (.+)/) || [])[1], at = (m.match(/\n\s+at .*?([\w.-]+\.js:\d+):\d+/) || [])[1];
  return l + (w ? ` — 기다린 것: ${w}` : '') + (at ? ` (${at})` : '');
};

/* ---------- 1) 배포 묶음: pages.yml의 cp 목록 그대로 (tests/platform.test.js와 같은 줄을 읽는다) ---------- */
function bundle() {
  const yml = fs.readFileSync(path.join(SRC, '.github/workflows/pages.yml'), 'utf8'), cp = (yml.match(/cp -r ([^\n]+) _site\//) || [])[1] || '';
  const names = cp.split(/\s+/).filter(Boolean), miss = names.filter(n => !fs.existsSync(path.join(SRC, n)));
  if (!ok(names.length > 0 && !miss.length, `배포 목록(pages.yml) ${names.length}개가 모두 소스에 있음${miss.length ? ': 없는 것 ' + miss.join(', ') : ''}`)) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'baro-smoke-'));
  for (const n of names) fs.cpSync(path.join(SRC, n), path.join(dir, n), { recursive: true });
  fs.writeFileSync(path.join(dir, '.nojekyll'), '');
  return dir;
}

/* ---------- 2) 작은 파일 서버 (127.0.0.1, 빈 포트). GitHub Pages처럼 max-age=600을 붙이고, 사이트를 하위 경로 아래에 둔다 ---------- */
// GitHub Pages의 주소는 /<저장소 이름>/ 이다: '/'로 시작하는 주소('/sw.js' 등)는 거기서 사이트 밖이라 404가 된다. 여기서도 이 경로 밖은 모두 404로 답하고 적어 둔다
const ROOT = '/baro/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.task': 'application/octet-stream', '.tflite': 'application/octet-stream', '.binarypb': 'application/octet-stream' };
function serve(dir) {
  const log = []; // 보낸 응답: [상태, 경로]
  const srv = http.createServer((req, res) => {
    let p = '/';
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) {}
    const q = p.startsWith(ROOT) ? p.slice(ROOT.length - 1) : '', get = req.method === 'GET', hd = req.method === 'HEAD';
    const file = path.join(dir, q.endsWith('/') ? q + 'index.html' : q);
    const st = (get || hd) && q && file.startsWith(dir + path.sep) && fs.existsSync(file) ? fs.statSync(file) : null;
    const code = !get && !hd ? 405 : st && st.isFile() ? 200 : 404;
    log.push([code, p]);
    if (code !== 200) { res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end(hd ? undefined : '없음'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'max-age=600' });
    if (hd) res.end(); else fs.createReadStream(file).pipe(res);
  });
  return new Promise(done => srv.listen(0, '127.0.0.1', () => done({ srv, log, base: `http://127.0.0.1:${srv.address().port}${ROOT}` })));
}
const head = url => new Promise(done => {
  const r = http.request(url, { method: 'HEAD' }, res => { res.resume(); done({ status: res.statusCode, type: res.headers['content-type'] || '', size: +res.headers['content-length'] || 0 }); });
  r.on('error', () => done({ status: 0, type: '', size: 0 })); r.end();
});

/* ---------- 3) 브라우저: 내려받지 않고 있는 것을 쓴다. 못 열면 건너뛰지 않고 실패 ---------- */
// SMOKE_CHROME을 주면 그것만 쓴다. 없으면 CHROME_BIN → 설치된 크롬(channel: 'chrome') 순서로 해 보고 처음 열리는 것을 쓴다(하나가 안 열려도 다음 것을 해 본다)
// 못 열었을 때는 브라우저가 남긴 말까지 적는다: Actions에서는 그 한 번의 기록이 원인을 알 수 있는 전부다
const browserLog = e => {
  const m = String(e && e.message || e).replace(/\u001b\[[0-9;]*m/g, ''), i = m.indexOf('Browser logs:'), j = m.indexOf('Call log:');
  const l = (i < 0 ? '' : m.slice(i + 13, j < i ? undefined : j)).split('\n').map(x => x.trim()).filter(x => x && !/\]\s+#\d+ 0x|\b\w{2,3}: [0-9a-f]{16}\b|end of stack trace/.test(x));
  return l.slice(0, 30).map(x => x.slice(0, 300)).concat(l.length > 30 ? [`(… ${l.length - 30}줄 더)`] : []);
};
async function launch() {
  let chromium;
  try { ({ chromium } = require('playwright-core')); } catch (e) { ok(false, 'playwright-core가 없어요 — tests/e2e에서 pnpm install --frozen-lockfile 을 먼저 돌려 주세요'); return null; }
  const E = process.env, exe = k => [`${k}=${E[k]}`, { executablePath: E[k] }];
  const ways = E.SMOKE_CHROME ? [exe('SMOKE_CHROME')] : (E.CHROME_BIN ? [exe('CHROME_BIN')] : []).concat([["설치된 크롬(channel: 'chrome')", { channel: 'chrome' }]]), no = [];
  for (const [how, opt] of ways) {
    STEP = '브라우저 열기 · ' + how;
    try {
      const b = await chromium.launch(Object.assign({ headless: true, timeout: 30000 }, opt));
      ok(true, `브라우저를 엶: ${how} · ${b.version()}`);
      for (const [h, e] of no) console.log(`       먼저 해 본 ${h} 는 열리지 않았어요: ${first(e)}`);
      return b;
    } catch (e) { no.push([how, e]); }
  }
  ok(false, '브라우저를 열지 못했어요 — 이 확인은 건너뛸 수 없어요. SMOKE_CHROME에 크롬 실행 파일 경로를 주세요');
  for (const [how, e] of no) { console.log(`       ${how}: ${first(e)}`); for (const l of browserLog(e)) console.log('         ' + l); }
  if (os.tmpdir().length > 60) console.log(`       임시 폴더 경로가 길면 크롬이 뜨지 못해요(소켓 경로 길이 제한): 지금 ${os.tmpdir().length}자 — TMPDIR을 짧은 경로로 바꿔 보세요`);
  return null;
}

/* ---------- 화면에서 일어난 문제 모으기: 스크립트 오류 · 콘솔 오류 · 실패한 같은 출처 요청 ---------- */
function watch(ctx, base, bad) {
  const site = new URL(base).origin + '/', same = u => u.startsWith(site), rel = u => (u.startsWith(base) ? u.slice(base.length) || './' : u.slice(site.length - 1)); // 사이트 경로 밖으로 나간 요청은 '/'부터 적는다
  ctx.on('weberror', e => bad.push('스크립트 오류: ' + first(e.error())));
  ctx.on('console', m => { if (m.type() === 'error') bad.push('콘솔 오류: ' + first(m.text()).slice(0, 300)); });
  ctx.on('requestfailed', r => { if (same(r.url())) bad.push(`요청 실패: ${rel(r.url())} (${(r.failure() || {}).errorText || '?'})`); });
  ctx.on('response', r => { if (same(r.url()) && r.status() >= 400) bad.push(`요청 실패: ${rel(r.url())} (HTTP ${r.status()})`); });
}
// 여기까지 문제가 없었는가 (있었으면 그 목록을 찍는다)
// page를 주면 앱이 스스로 띄운 알림 줄(#warn)도 본다: 기록을 못 읽음 · 저장 실패 · 투어를 못 엶 같은 일을 앱은 오류 없이 그 줄로만 알린다
// 한 파일을 못 받으면 함께 받던 나머지 요청은 중단된다(ERR_ABORTED): 그런 것은 한 줄로 모아 맨 뒤에 적는다
async function clean(bad, at, page) {
  if (page) try { const w = await page.evaluate(() => { const w = document.querySelector('#warn'); return w && !w.hidden ? (w.querySelector('span') || w).textContent.trim() : ''; }); if (w) bad.push('앱의 알림 줄: ' + w.slice(0, 200)); } catch (e) {}
  const all = [...new Set(bad.splice(0))], cut = / \(net::ERR_ABORTED\)$/, l = all.filter(x => !cut.test(x)), ab = all.filter(x => cut.test(x)).map(x => x.replace(/^요청 실패: /, '').replace(cut, ''));
  ok(!all.length, `${at}: 스크립트 오류 · 콘솔 오류 · 실패한 요청${page ? ' · 앱의 알림 줄' : ''} 없음${all.length ? ' — ' + all.length + '건' : ''}`);
  for (const x of l) console.log('       ' + x);
  if (ab.length) console.log(`       중단된 요청 ${ab.length}건: ${ab.join(', ')}`);
}
// 가로로 넘치지 않는가: 문서, 그리고 화면을 덮은 상자(시트 · 운동 화면 · 투어)
async function fits(page, at, boxes = []) {
  const over = await page.evaluate(sel => {
    const d = document.documentElement, out = [];
    if (d.scrollWidth > d.clientWidth) out.push(`문서 ${d.scrollWidth}>${d.clientWidth}`);
    for (const s of sel) { const el = document.querySelector(s); if (el && el.scrollWidth > el.clientWidth) out.push(`${s} ${el.scrollWidth}>${el.clientWidth}`); }
    return out;
  }, boxes);
  ok(!over.length, `${at}: 가로로 넘치지 않음${over.length ? ' — ' + over.join(', ') : ''}`);
  await shot(page, at);
}
/* 꾸밈(CSS)이 먹었는가. 꾸밈 파일은 깨져도 오류가 나지 않는다: 맨 위에 '{' 하나가 잘못 들어가면 브라우저는 파일 전체를 그 규칙 안으로 읽고, 글자만 위에서부터 쌓인 화면이 된다.
 *   파일마다: 중괄호의 짝이 맞고, 브라우저가 읽은 규칙 수가 파일에 적힌 맨 바깥 블록 수의 90% 이상이다
 *   화면에서: 아래 탭 줄이 화면 아래에 붙어 있고(position: fixed), 앱 글꼴(Pretendard)이 실린다. 화면을 덮는 상자(운동 화면 · 투어)는 그 자리에서 covers로 본다 */
function blocks(css) { // n 맨 바깥 블록 수 / open 끝났을 때 안 닫힌 깊이 / low 닫는 괄호가 남은 적이 있으면 음수
  const s = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"[^"\n]*"|'[^'\n]*'/g, '');
  let d = 0, n = 0, low = 0;
  for (const ch of s) { if (ch === '{') d++; else if (ch === '}') { d--; if (!d) n++; if (d < low) low = d; } }
  return { n, open: d, low };
}
async function styled(page, dir) {
  const got = await page.evaluate(async () => {
    const sheets = [...document.querySelectorAll('link[rel="stylesheet"]')].map(l => { let n = -1; try { n = l.sheet.cssRules.length; } catch (e) {} return { href: l.getAttribute('href') || '', n }; });
    const t = document.querySelector('#tabs'), tabs = t ? { pos: getComputedStyle(t).position, gap: Math.round(innerHeight - t.getBoundingClientRect().bottom) } : null;
    let font = 0; try { font = (await document.fonts.load('16px Pretendard', '바로')).length; } catch (e) {}
    return { sheets, tabs, font };
  });
  const off = [], seen = [];
  for (const s of got.sheets) {
    let b = null; try { b = blocks(fs.readFileSync(path.join(dir, s.href.split(/[?#]/)[0]), 'utf8')); } catch (e) {}
    if (!b) off.push(`${s.href} 을 묶음에서 읽지 못함`);
    else if (b.open || b.low) off.push(`${s.href} 의 중괄호 짝이 맞지 않음(${b.open ? '안 닫힌 { ' + b.open + '개' : '남는 }'})`);
    else if (s.n < Math.max(1, b.n * 0.9)) off.push(b.n ? `${s.href} 에서 브라우저가 읽은 규칙 ${Math.max(0, s.n)}개(파일에는 ${b.n}개)` : `${s.href} 에 규칙이 없음`);
    seen.push(`${s.href} ${s.n}개`);
  }
  if (!got.sheets.length) off.push('꾸밈 파일이 실리지 않음');
  if (!got.tabs || got.tabs.pos !== 'fixed' || Math.abs(got.tabs.gap) > 1) off.push(`아래 탭 줄이 화면 아래에 붙어 있지 않음(${got.tabs ? got.tabs.pos + ' · 아래로 ' + got.tabs.gap + 'px' : '없음'})`);
  if (!got.font) off.push('글꼴 Pretendard가 실리지 않음');
  ok(!off.length, `꾸밈이 먹음: 규칙 ${seen.join(' · ')}, 아래 탭 줄이 화면 아래에 붙어 있음, 글꼴 Pretendard가 실림${off.length ? ' ✗ ' + off.join(' · ') : ''}`);
}
// 화면을 덮어야 하는 상자(운동 화면 · 투어)가 정말 화면 전체를 덮는가. 꾸밈이 안 먹으면 그 상자는 문서 맨 아래에 놓인 보통 상자가 된다
const covers = (page, sel) => page.evaluate(s => {
  const el = document.querySelector(s); if (!el) return false;
  const r = el.getBoundingClientRect();
  return getComputedStyle(el).position === 'fixed' && r.left <= 0.5 && r.top <= 0.5 && r.right >= innerWidth - 0.5 && r.bottom >= innerHeight - 0.5;
}, sel);
// 그림 자리(캔버스 자체, 또는 캔버스를 품은 칸)마다 그림이 있는가: 캔버스를 다른 캔버스에 옮겨 그려 화소를 읽는다
// 돌려주는 값(자리마다) { id 운동, svg 막대 그림으로 바뀌어 있는가, w · h 캔버스 크기(없으면 0), ink 투명하지 않은 화소 비율, hues 색 가짓수 }
const figs = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s)].map(el => {
  const cv = el.tagName === 'CANVAS' ? el : el.querySelector('canvas.pfig'), o = { id: el.dataset.ex || '', svg: el.tagName !== 'CANVAS' && !!el.querySelector('svg.pose'), w: 0, h: 0, ink: 0, hues: 0 };
  if (!cv || !cv.width || !cv.height) return o;
  const w = Math.min(cv.width, 160), h = Math.max(1, Math.round(cv.height * w / cv.width));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(cv, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data, hues = new Set(); let ink = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 24) { ink++; hues.add((px[i] >> 4) << 8 | (px[i + 1] >> 4) << 4 | px[i + 2] >> 4); }
  return Object.assign(o, { w: cv.width, h: cv.height, ink: ink / (w * h), hues: hues.size });
}), sel);
const drawn = p => !!p && p.w > 0 && p.ink > 0.02 && p.hues >= 8; // 빈 캔버스나 한 가지 색으로 칠한 캔버스가 아니다
const inkText = p => (!p || !p.w ? '캔버스 없음' : `${p.w}×${p.h}` + (drawn(p) ? '' : ` · 칠한 화소 ${Math.round(p.ink * 100)}% · 색 ${p.hues}가지`));
let shots = 0;
async function shot(page, name) {
  const d = process.env.SMOKE_SHOTS; if (!d || !page) return;
  try {
    fs.mkdirSync(d, { recursive: true });
    // 들어오는 움직임(2초 안에 끝나는 것)이 끝난 화면을 찍는다
    await page.evaluate(() => Promise.all(document.getAnimations().filter(a => { const t = a.effect && a.effect.getComputedTiming(); return a.playState === 'running' && t && t.endTime - (a.currentTime || 0) < 2000; }).map(a => a.finished.catch(() => {}))).then(() => null));
    await page.screenshot({ path: path.join(d, String(++shots).padStart(2, '0') + '-' + name.replace(/[^\w가-힣]+/g, '-') + '.png') });
  } catch (e) {}
}

const VIEW = { viewport: { width: 390, height: 763 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul' }; // 홈 화면에 설치한 앱의 크기
const WAIT = 15000; // 한 걸음을 기다리는 가장 긴 시간(ms). 평소에는 바로 지나간다
const KEY = 'baro.v1';
const NOW = new Date('2026-12-16T10:00:00+09:00'); // A에서 쓰는 가짜 시계의 지금: 수요일 오전 (주말 대회가 열리지 않는 날)
const SAT = new Date('2026-12-19T10:00:00+09:00'); // C에서 쓰는 가짜 시계의 지금: 토요일 오전 (주말 대회가 열리는 날, 견본의 마지막 운동 한 주 뒤)
const stored = page => page.evaluate(k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, KEY); // 지금 저장돼 있는 기록

/* ---------- A. 서비스 워커 없이, 저장된 것 없이 처음 연 앱 ---------- */
async function flowA(browser, base, dir) {
  const bad = [], ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, VIEW));
  ctx.setDefaultTimeout(WAIT); watch(ctx, base, bad);
  // 시계를 세워 두고 이 스크립트가 돌린다: 날짜에 따라 달라지는 추천·인사말이 늘 같고, 운동 시간은 몇 초에 지나가며, 화면 속 타이머가 돈 횟수가 실행마다 같다
  const run = ms => ctx.clock.runFor(ms); // 시계를 ms만큼 돌린다 (그 사이의 타이머와 그림 프레임이 차례로 돈다)
  // 화면이 실제로 한 번 갱신될 때까지 (가짜 시계와 상관없는 브라우저의 프레임: IntersectionObserver의 첫 알림이 그때 온다. 앱이 그림을 미뤄 둔 알림도 같은 때 온다)
  const frame = () => page.evaluate(() => new Promise(r => { const io = new IntersectionObserver(() => { io.disconnect(); r(null); }); io.observe(document.documentElement); }));
  // 그림은 다음 프레임에 그려진다: 그 자리들이 모두 그려지거나 막대 그림으로 바뀔 때까지 프레임을 돌리며 다시 읽는다 (시계로 2초까지). 자리가 아예 없으면 기다리지 않는다
  const waitFigs = async sel => { let l = []; for (let i = 0; i < 40; i++) { l = await figs(page, sel); if (l.every(x => x.svg || drawn(x))) break; await frame(); await run(50); } return l; };
  const waitDrawn = async sel => (await waitFigs(sel))[0] || null;
  let page = null, at = '';
  const step = s => { at = s; STEP = 'A · ' + s; };
  try {
    step('처음 열기');
    await ctx.clock.install({ time: NOW });
    await ctx.clock.pauseAt(NOW);
    page = await ctx.newPage();
    await page.goto(base);
    await page.locator('#view [data-start]').waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => null));
    ok(await page.evaluate(() => document.querySelector('#view').dataset.r === 'home' && !!document.querySelector('#tabs a.on[data-r="home"]')), '처음 열기: 홈이 그려지고 시작 버튼이 있음');
    await styled(page, dir);
    await fits(page, '홈');
    await clean(bad, '홈', page);

    step('루틴 시트');
    await page.locator('#view [data-routine]').click();
    await page.locator('#sheetBody [data-start]').waitFor();
    const steps = await page.locator('#sheetBody button[data-ex]').count();
    ok(steps > 0, `오늘 루틴 시트가 열림: 운동 ${steps}가지`);
    await fits(page, '루틴 시트', ['#sheetBody']);
    await page.locator('#sheetBody [data-close]').first().click();
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    ok(await page.locator('#view [data-start]').isVisible(), '루틴 시트를 닫으면 홈으로 돌아옴');

    step('운동');
    const min = await page.evaluate(() => Math.min(...[...document.querySelectorAll('#view [data-min]')].map(b => +b.dataset.min)));
    await page.locator(`#view [data-min="${min}"]`).click();
    await page.locator(`#view [data-min="${min}"][aria-checked="true"]`).waitFor();
    // 카메라 없이 한다 (카메라 권한은 주지 않는다): 카메라 스위치가 켜져 있으면 끈다
    const cam = page.locator('#view #camQuick[aria-checked="true"]');
    if (await cam.count()) await cam.click();
    await page.locator('#view [data-start]').click();
    await page.locator('#play #quit').waitFor();
    const fig = await waitDrawn('#play canvas.pfig.live'), stick0 = await page.locator('#play svg.pose.live').count();
    ok(drawn(fig) && !stick0, `운동이 시작됨: 운동 화면의 큰 그림이 캐릭터(캔버스)로 그려짐 ${inkText(fig)}${stick0 ? ' · 막대 그림으로 바뀌어 있음' : ''}`);
    ok(await covers(page, '#play'), '운동 화면이 화면 전체를 덮음');
    await fits(page, '운동 화면', ['#play']);
    // 1초씩 넘긴다: 한 번에 타이머 한 박자(운동 화면의 1초)와 그림 한 장.
    // 첫 운동이 끝나고 '얼마나 힘들었나요?'가 뜨면 '쉬움'을 누른다. 그 뒤로는 누르지 않는다(8초 뒤 저절로 '적당'으로 넘어간다): 누르는 길과 저절로 넘어가는 길을 다 지난다
    const MAX = min * 60 * 4, easy = '#play #pRate:not([hidden]) [data-rate="-1"]'; let sec = 0, done = false, rated = false;
    for (;;) {
      const s = await page.evaluate(q => ({ done: !!document.querySelector('#play #home'), rate: !!document.querySelector(q) }), easy);
      if ((done = s.done) || sec >= MAX) break;
      if (s.rate && !rated) { await page.locator(easy).click(); rated = true; continue; }
      await ctx.clock.fastForward(1000); sec++;
    }
    ok(done && rated && sec >= min * 60 * 0.9, `${min}분 운동을 끝까지: 첫 운동 뒤 '쉬움'을 누르고 결과 화면이 뜸 (시계로 ${Math.floor(sec / 60)}분 ${sec % 60}초${done ? '' : ' 동안 결과 화면이 안 뜸'}${rated ? '' : " · '얼마나 힘들었나요?'가 안 뜸"})`);
    if (!done) throw new Error('결과 화면이 뜨지 않았어요');
    await fits(page, '결과 화면', ['#play']);
    step('결과 → 홈');
    await page.locator('#play #home').click();
    await page.locator('#play').waitFor({ state: 'hidden' });
    await page.locator('#view [data-start]').waitFor();
    const st = await stored(page), h = st && Array.isArray(st.history) ? st.history : [], e = h[0] || {};
    const whole = h.length === 1 && e.min === min && Array.isArray(e.holes) && e.holes.length > 0 && e.holes.every((x, i) => x.d === (i ? 0 : -1) && !x.skip) && !e.partial && !e.cut && e.dur >= min * 60 * 0.9;
    ok(!!st && st.demo === false && whole, `저장된 기록(${KEY})에 끝낸 운동이 정확히 1개, 첫 운동은 '쉬움' (지금 ${h.length}개${h.length === 1 ? ` · ${e.min}분 · ${(e.holes || []).length}가지 · ${e.dur}초 · 체감 ${(e.holes || []).map(x => x.d).join(',')}` : ''})`);
    await clean(bad, '운동', page);

    step('기록 탭');
    await page.locator('#tabs a[data-r="stats"]').click();
    await page.locator('#view #libD').waitFor();
    await fits(page, '기록 탭');
    // 설정의 '목소리' 줄 (v7.3): 말하기 기능이 있는 브라우저에서만 그린다. 소리는 보지 않는다: 줄의 모양과 이름, 그리고 '들어 보기'가 음성 안내를 꺼 둔 채로도 누른 그 자리에서 말하기를 부르는지만 본다
    step('목소리 줄');
    const vox = await page.evaluate(() => {
      const speech = 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function', row = document.querySelector('#view .set.vox'); if (!row) return { speech, row: false };
      const q = s => row.querySelector(s), sel = q('#voxSel'), btn = q('#voxTry'), lab = q('label'), help = sel && document.getElementById(sel.getAttribute('aria-describedby') || ''), sw = document.querySelector('#swVoice');
      const box = el => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, h: r.height }; }, R = box(row), inRow = el => { const b = box(el); return b.h >= 44 && b.l >= R.l - 0.5 && b.r <= R.r + 0.5; };
      return { speech, row: true, after: !!sw && sw.closest('.set').nextElementSibling === row, lab: !!lab && lab.htmlFor === 'voxSel' && lab.textContent.trim() === '목소리', first: sel ? sel.options[0].textContent : '', auto: !!sel && sel.value === '' && sel.selectedIndex === 0,
        help: help ? help.textContent.trim() : '', btn: btn ? btn.textContent.trim() + '|' + (btn.getAttribute('aria-label') || '') : '', fit: !!sel && !!btn && inRow(sel) && inRow(btn) && R.r <= innerWidth };
    });
    ok(vox.speech ? vox.row && vox.after && vox.lab && vox.first === '자동 · 기기 기본 목소리' && vox.auto && /아이폰/.test(vox.help) && vox.btn === '들어 보기|목소리 들어 보기' && vox.fit : !vox.row,
      vox.speech ? `설정의 '목소리' 줄: '음성 안내' 바로 아래, 이름표가 선택 칸에 이어져 있고 첫 칸 '${vox.first}'가 골라져 있음, 설명 줄과 '들어 보기' 버튼이 있고 줄 안에 들어감` : "말하기 기능이 없는 브라우저: '목소리' 줄을 그리지 않음");
    if (vox.speech && vox.row) {
      // 음성 안내를 끄고 누른다. 말하기를 부르는 것을 지켜본다(부른 그대로 넘긴다). 앞의 운동에서 이미 말한 화면이라 앱은 하던 말을 끊고 0.25초 뒤에 말한다: 시계를 0.3초 돌린다
      await page.locator('#view #swVoice[aria-checked="true"]').click();
      await page.locator('#view #swVoice[aria-checked="false"]').waitFor();
      await page.evaluate(() => { const s = window.speechSynthesis, speak = s.speak.bind(s); window.__said = []; s.speak = u => { window.__said.push({ text: u.text, lang: u.lang, voice: u.voice ? u.voice.name : '', rate: u.rate }); return speak(u); }; });
      await page.locator('#view #voxTry').click();
      await run(300);
      const said = await page.evaluate(() => window.__said), off = await stored(page);
      ok(said.length === 1 && said[0].text === '올리기 삼, 이, 일. 여기까지' && said[0].lang === 'ko-KR' && !!off && off.voice === false && off.vox === '',
        `'들어 보기': 음성 안내를 꺼 둔 채로도 누르면 말하기를 한 번 부름 ("${said[0] ? said[0].text : ''}" · ${said[0] ? said[0].lang : '?'}${said[0] && said[0].voice ? ' · ' + said[0].voice : ' · 목소리는 정하지 않음'}). 저장된 선택은 자동('')`);
    } else ok(!vox.row, "말하기 기능이 없는 브라우저: '들어 보기'도 없음");
    step('기록 탭');
    await page.locator('#libD > summary').click();
    const tile = '#libBody button[data-ex]';
    await page.locator(tile).first().waitFor();
    // 작은 그림은 보이려 할 때 그린다: 칸을 하나씩 화면 가운데로 올려 모두 그리게 한 뒤, 칸마다 화소를 읽는다 (그리지 못한 운동은 앱이 오류 없이 막대 그림으로 바꿔 둔다)
    const n = await page.locator(tile).count();
    for (let i = 0; i < n; i++) { await page.locator(tile).nth(i).evaluate(el => el.scrollIntoView({ block: 'center' })); await frame(); await run(50); }
    const lib = await waitFigs(tile), stick1 = lib.filter(x => x.svg).map(x => x.id), blank = lib.filter(x => !x.svg && !drawn(x)).map(x => x.id);
    ok(lib.length > 0 && !stick1.length && !blank.length, `도감이 펼쳐짐: ${lib.length}가지를 끝까지 내려 보니 모두 캐릭터 그림으로 그려짐${stick1.length ? ' ✗ 막대 그림으로 바뀐 것: ' + stick1.join(', ') : ''}${blank.length ? ' ✗ 빈 그림: ' + blank.join(', ') : ''}`);
    await fits(page, '도감');
    step('운동 안내');
    await page.locator(tile).first().click();
    await page.locator('#sheetBody .pose.live').first().waitFor();
    const big = await waitDrawn('#sheetBody canvas.pfig.live');
    const stick = await page.locator('#sheetBody svg.pose').count();
    ok(drawn(big) && !stick, `운동 안내의 큰 그림이 캐릭터(캔버스)로 그려짐 ${inkText(big)}${stick ? ' · 막대 그림으로 바뀌어 있음' : ''}`);
    await fits(page, '운동 안내', ['#sheetBody']);
    await page.locator('#sheetBody [data-close]').first().click();
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    await clean(bad, '기록 탭 · 도감', page);

    step('바로 투어');
    await page.locator('#view [data-golf]').click();
    await page.locator('#golf [data-g]').first().waitFor();
    // 처음에는 캐릭터부터 고른다 → 투어 홈 → 라운드 시작 → 치는 화면
    const pick = page.locator('#golf [data-g="gender"][data-v="m"]');
    if (await pick.count()) await pick.click();
    await page.locator('#golf [data-g="new"]').waitFor();
    // 투어는 화면이 바뀐 뒤 0.4초 동안 '라운드 시작'도 스윙도 받지 않는다(잘못 누름 막기): 화면을 보고 누르기까지의 1초를 시계로 돌린다.
    // (투어는 '누른 때'를 이벤트의 실제 시각으로도 재는데, 앞의 운동에서 가짜 시계가 몇 분 앞서 있어 여기서는 늘 가짜 시계의 지금으로 잰다)
    await run(1000);
    await page.locator('#golf [data-g="new"]').click();
    await page.locator('#golf #gStage').waitFor();
    const stage = await waitDrawn('#golf #gStage');
    ok(drawn(stage), `바로 투어의 장면이 그려짐 ${inkText(stage)}`);
    ok(await covers(page, '#golf'), '바로 투어가 화면 전체를 덮음 (golf.css가 먹음)');
    await fits(page, '바로 투어', ['#golf']);
    step('스윙');
    await run(1000);
    await page.locator('#golf #gSwing').click();
    await page.locator('#golf .play-g[data-ph="power"]').waitFor();
    await run(500);
    const pow = await page.evaluate(() => { const el = document.querySelector('#gPow'); return el ? parseFloat(el.style.width) || 0 : 0; });
    ok(pow > 0, '스윙을 누르면 힘 게이지가 차오름');
    await clean(bad, '바로 투어', page);
  } catch (e) {
    ok(false, `${at}: ${first(e)}`);
    await clean(bad, at);
    await shot(page, '실패-' + at);
  } finally { await ctx.close(); }
}

/* ---------- B. 서비스 워커를 켠 앱: 저장 → 인터넷 없이 다시 열기 ---------- */
async function flowB(browser, base, dir, log) {
  const sw = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8');
  const list = name => { const m = sw.match(new RegExp('const ' + name + ' = (\\[[^\\]]*\\]);')); return m ? new Function('return ' + m[1])() : null; };
  const name = k => (sw.match(new RegExp('const ' + k + " = '([^']+)';")) || [])[1];
  const SHELL = list('SHELL'), AI = list('AI'), V = name('V'), AIV = name('AIV');
  if (!ok(!!SHELL && !!AI && !!V && !!AIV, `sw.js에서 목록과 저장본 이름을 읽음 (앱 파일 ${SHELL ? SHELL.length : '?'}개 · 자세 인식 파일 ${AI ? AI.length : '?'}개)`)) return;
  // 자세 인식 파일(약 15MB)은 설치 뒤에 앱이 스스로 받는다. 먼저 묶음에 있고 서버가 200으로 주는지부터 본다
  const got = await Promise.all(AI.map(async f => { const r = await head(base + f), size = fs.existsSync(path.join(dir, f)) ? fs.statSync(path.join(dir, f)).size : -1; return { f, r, good: r.status === 200 && r.size === size && (!f.endsWith('.wasm') || r.type === 'application/wasm') }; }));
  const badAI = got.filter(x => !x.good);
  ok(!badAI.length, `자세 인식 파일 ${AI.length}개가 묶음에 있고 HTTP 200으로 옴${badAI.length ? ': ' + badAI.map(x => `${x.f} (HTTP ${x.r.status})`).join(', ') : ''}`);

  const bad = [], ctx = await browser.newContext(Object.assign({ serviceWorkers: 'allow' }, VIEW));
  ctx.setDefaultTimeout(WAIT); watch(ctx, base, bad);
  let page = null, at = '';
  const step = s => { at = s; STEP = 'B · ' + s; };
  // 저장본 c에 아직 없는 파일들. 다 들어올 때까지(길어야 ms) 다시 본다 — waitForFunction은 비동기 함수를 기다려 주지 않으므로 화면 안에서 돈다
  const missing = (c, files, ms) => page.evaluate(async ([c, l, ms]) => {
    const end = performance.now() + ms; let miss = l;
    for (;;) {
      if (await caches.has(c)) { const k = await caches.open(c); miss = []; for (const u of l) if (!(await k.match(u))) miss.push(u); }
      if (!miss.length || performance.now() >= end) return miss;
      await new Promise(r => setTimeout(r, 50));
    }
  }, [c, files, ms]);
  try {
    step('서비스 워커 설치');
    page = await ctx.newPage();
    await page.goto(base);
    await page.locator('#view [data-start]').waitFor();
    // 서비스 워커가 넘겨받을 때까지. 설치가 실패하면(앱 파일을 하나라도 못 받음) 기다리지 않고 여기서 멈춘다
    await page.evaluate(ms => new Promise((done, no) => {
      const why = '서비스 워커 설치가 실패했어요 (앱 파일을 하나라도 못 받으면 설치되지 않아요)', stop = f => v => { clearTimeout(t); f(v); };
      const t = setTimeout(() => navigator.serviceWorker.getRegistration().then(reg => no(new Error(reg ? '서비스 워커가 켜지지 않았어요' : why))), ms);
      navigator.serviceWorker.ready.then(stop(() => done(null)));
      navigator.serviceWorker.getRegistration().then(reg => { const w = reg && reg.installing; if (w) w.addEventListener('statechange', () => { if (w.state === 'redundant') stop(no)(new Error(why)); }); });
    }), WAIT - 2000);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const miss = await missing(V, SHELL, 0);
    ok(!miss.length, `서비스 워커가 켜지고 저장본 ${V}에 앱 파일 ${SHELL.length}개가 모두 있음${miss.length ? ': 빠진 것 ' + miss.join(', ') : ''}`);
    step('자세 인식 파일 저장');
    const left = await missing(AIV, AI, WAIT);
    ok(!left.length, `화면이 열린 뒤 자세 인식 파일 ${AI.length}개가 저장본 ${AIV}에 채워짐 (앱이 스스로 받는다)${left.length ? ': 빠진 것 ' + left.join(', ') : ''}`);
    await clean(bad, '서비스 워커 설치');

    step('오프라인으로 다시 열기');
    const before = log.length;
    await ctx.setOffline(true);
    await page.reload();
    await page.locator('#view [data-start]').waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => null));
    const ctl = await page.evaluate(() => !!navigator.serviceWorker.controller);
    ok(ctl && log.length === before, `인터넷을 끊고 다시 열어도 홈이 뜸 (서비스 워커가 저장본으로 응답 · 서버에 온 요청 ${log.length - before}건)`);
    await fits(page, '오프라인 홈');
    await clean(bad, '오프라인');
  } catch (e) {
    ok(false, `${at}: ${first(e)}`);
    await clean(bad, at);
    await shot(page, '실패-' + at);
  } finally { await ctx.close(); }
}

/* ---------- C. 쓰던 기록 위에 연 앱: 업데이트한 뒤의 첫 실행 (쓰는 사람에게는 늘 이 길이다) ---------- */
// 견본 state-v70.json: v7.0의 앱을 브라우저에서 2주쯤 쓴 뒤 localStorage(baro.v1)에 남은 문자열 그대로다
//   (운동 5번: '쉬움' · '힘듦'을 누른 것과 중간에 나간 것 포함 / 주간 체크 1번 / 출생 연도 / 바꾼 일정 / 캐릭터를 고르고 치던 라운드)
// 새 버전이 저장 모양을 바꿔도 이 파일은 고치지 않는다: 쓰던 사람의 기기에 남아 있는 것이 이 모양이다. 새 모양의 견본이 필요해지면 파일을 하나 더 둔다
async function flowC(browser, base) {
  let raw = '', old = null;
  try { raw = fs.readFileSync(path.join(__dirname, 'state-v70.json'), 'utf8').trim(); old = JSON.parse(raw); } catch (e) {}
  if (!ok(!!old && Array.isArray(old.history) && old.history.length > 0 && Array.isArray(old.checks) && !!old.plan && !!old.golf, `쓰던 기록 견본(state-v70.json)을 읽음: 운동 ${old && old.history ? old.history.length : '?'}번`)) return;
  // 기록이 그대로인가: 운동마다 날짜 · 끝낸 시각 · 분 · 운동 시간과 동작별 id · 세트 · 초 · 체감을 견주고, 주간 체크 수를 견준다 (새 버전이 칸을 더하는 것은 괜찮다)
  const sig = s => JSON.stringify((s && Array.isArray(s.history) ? s.history : []).map(e => [e.date, e.t, e.min, e.dur, (e.holes || []).map(x => [x.id, x.sets, x.sec, x.d])]));
  const kept = s => !!s && s.demo === false && sig(s) === sig(old) && Array.isArray(s.checks) && s.checks.length === old.checks.length;
  const told = s => `운동 ${s && Array.isArray(s.history) ? s.history.length : '?'}/${old.history.length}번 · 주간 체크 ${s && Array.isArray(s.checks) ? s.checks.length : '?'}/${old.checks.length}번${kept(s) ? '' : ' ✗ 견본과 다름'}`;
  // 저장된 것이 있는 채로 연다 (첫 화면을 받기 전에 localStorage에 들어 있다)
  const bad = [], ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', storageState: { cookies: [], origins: [{ origin: new URL(base).origin, localStorage: [{ name: KEY, value: raw }] }] } }, VIEW));
  ctx.setDefaultTimeout(WAIT); watch(ctx, base, bad);
  let page = null, at = '';
  const step = s => { at = s; STEP = 'C · ' + s; };
  try {
    step('쓰던 기록으로 열기');
    await ctx.clock.install({ time: SAT });
    await ctx.clock.pauseAt(SAT);
    page = await ctx.newPage();
    await page.goto(base);
    await page.locator('#view [data-start]').waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => null));
    const s0 = await stored(page), mine = await page.evaluate(() => { const d = document.querySelector('#demo'); return !!d && d.hidden; });
    ok(kept(s0) && mine, `쓰던 기록 위에 열기: 홈이 그려지고 내 기록으로 열림 (${told(s0)}${mine ? '' : " ✗ '예시 기록' 줄이 떠 있음"})`);
    await fits(page, '쓰던 기록의 홈');
    await clean(bad, '쓰던 기록의 홈', page);

    step('기록 탭');
    await page.locator('#tabs a[data-r="stats"]').click();
    await page.locator('#view #libD').waitFor();
    await fits(page, '쓰던 기록의 기록 탭');
    // 저장 한 번: 일정 시트에서 견본에 없던 요일을 켠다(누르자마자 저장된다)
    step('일정 바꾸기');
    const day = [0, 1, 2, 3, 4, 5, 6].find(d => !(old.plan.days || []).includes(d)), on = s => !!s && !!s.plan && Array.isArray(s.plan.days) && s.plan.days.includes(day);
    await page.locator('#view [data-plan]').first().click();
    await page.locator('#sheetBody #planTime').waitFor();
    await fits(page, '일정 시트', ['#sheetBody']);
    await page.locator(`#sheetBody [data-day="${day}"]`).click();
    await page.locator(`#sheetBody [data-day="${day}"][aria-pressed="true"]`).waitFor();
    await page.locator('#sheetBody [data-close]').first().click();
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    const s1 = await stored(page);
    ok(kept(s1) && on(s1), `일정을 바꿔 저장한 뒤에도 기록이 그대로 (${told(s1)}${on(s1) ? '' : ' ✗ 켠 요일이 저장되지 않음'})`);
    await clean(bad, '기록 탭 · 일정', page);

    step('다시 열기');
    await page.reload();
    await page.locator('#view #libD').waitFor();
    const s2 = await stored(page);
    ok(kept(s2) && on(s2), `다시 열어도 기록과 바꾼 일정이 그대로 (${told(s2)}${on(s2) ? '' : ' ✗ 켠 요일이 사라짐'})`);

    step('바로 투어');
    await page.locator('#view [data-golf]').click();
    await page.locator('#golf [data-g]').first().waitFor();
    // 캐릭터를 이미 고른 기록이라 바로 투어 홈이 뜨고, 치던 라운드가 남아 있다(이어하기). 토요일이라 주말 대회 쪽 화면도 함께 그려진다(그 줄이 있는지는 따지지 않는다: 오류만 본다)
    const tour = await page.evaluate(() => ({ pick: !!document.querySelector('#golf [data-g="gender"]'), resume: !!document.querySelector('#golf [data-g="resume"]') }));
    const s3 = await stored(page);
    ok(!tour.pick && tour.resume && kept(s3), `투어가 쓰던 그대로 열림: 고른 캐릭터와 치던 라운드(이어하기)가 남아 있음 (${told(s3)}${tour.pick ? ' ✗ 캐릭터를 다시 고르라고 함' : ''}${tour.resume ? '' : ' ✗ 치던 라운드가 없음'})`);
    ok(await covers(page, '#golf'), '쓰던 기록의 투어가 화면 전체를 덮음');
    await fits(page, '쓰던 기록의 투어', ['#golf']);
    await clean(bad, '쓰던 기록의 투어', page);
  } catch (e) {
    ok(false, `${at}: ${first(e)}`);
    await clean(bad, at);
    await shot(page, '실패-' + at);
  } finally { await ctx.close(); }
}

(async () => {
  let dir = null, web = null, browser = null;
  // 어디선가 멈춰도 끝은 난다 (CI의 제한 시간보다 먼저, 어디서 멈췄는지 적고)
  setTimeout(() => { console.log(`FAIL 3분 안에 끝나지 않았어요 — 멈춘 자리: ${STEP}`); try { if (dir) fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} process.exit(1); }, 180000).unref();
  try {
    console.log(`소스: ${SRC}`);
    dir = bundle();
    if (dir) {
      web = await serve(dir);
      browser = await launch();
      if (browser) {
        await flowA(browser, web.base, dir);
        await flowB(browser, web.base, dir, web.log);
        await flowC(browser, web.base);
        // 서버가 '없음'으로 답한 요청: 화면 쪽에서 놓쳤더라도(서비스 워커가 한 요청, 사이트 경로 밖으로 나간 요청 등) 여기서 걸린다
        STEP = '마무리';
        const nf = [...new Set(web.log.filter(x => x[0] >= 400).map(x => `${x[1]} (HTTP ${x[0]})`))];
        ok(!nf.length, `서버가 주지 못한 파일 없음 (사이트 경로 ${ROOT} 밖으로 나간 요청 포함)${nf.length ? ': ' + nf.join(', ') : ''}`);
      }
    }
  } catch (e) { ok(false, '확인을 끝까지 돌리지 못했어요: ' + first(e)); }
  finally {
    if (browser) await browser.close().catch(() => {});
    if (web) { web.srv.closeAllConnections(); await new Promise(r => web.srv.close(r)); }
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(`\n걸린 시간 ${((Date.now() - T0) / 1000).toFixed(1)}초`);
  console.log(fail ? `${fail} FAILED` : '모두 통과');
  process.exit(fail ? 1 : 0);
})();

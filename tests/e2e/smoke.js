// 배포 전 브라우저 확인: node tests/e2e/smoke.js   (처음 한 번: tests/e2e에서 pnpm install --frozen-lockfile)
//   배포 묶음을 pages.yml의 복사 목록 그대로 임시 폴더에 만들고, GitHub Pages처럼 하위 경로(/baro/) 아래에 올려 실제 브라우저(헤드리스 크롬)로 열어 본다.
//   A. 서비스 워커 없이 처음 연 앱: 홈(꾸밈이 먹었는지) → 루틴 시트 → 가장 짧은 운동을 끝까지(첫 운동에 '쉬움'을 누른다) → 월간 리포트 · 설정의 '목소리' 줄 · 도감 전체 → 바로 투어의 장면과 스윙 한 번
//   B. 서비스 워커를 켠 앱: 앱·자세 인식·음성 파일 저장 → 인터넷 없이 다시 열기 → 바로 코치 미리 듣기와 운동 소개, 일시정지
//   C. 쓰던 기록 위에 연 앱(업데이트한 뒤의 첫 실행): v7.0이 남긴 저장본(state-v70.json)을 넣고 토요일(주말 대회가 열리는 날)에 연다 → 홈 → 기록 탭 → 일정을 바꿔 저장 → 다시 열기 → 기록 백업을 내보내고 그 파일을 다시 불러오기(불러왔다는 알림 줄을 '확인'으로 닫는다) → 투어(치던 라운드)
//   D. 말하기 기능을 말없는 가짜로 바꿔 끼운 앱: 설정의 '들어 보기' → 기본 목소리가 신호를 주지 않으면 목록의 첫 목소리로 넘어가 다시 읽고 설명 줄이 바뀐다 → 목소리를 고르면 · 자동으로 되돌리면 그 줄과 저장된 선택
//   E. 크롬의 가짜 카메라를 준 앱(실제 시간): '카메라 코치'를 켜고 시작 → 인식 표시가 뜰 때까지(자세 인식 파일을 읽어 영상 한 장을 분석한다) → '카메라 끄기' → 나가기
//   F. 작은 화면에서 첫 체감 입력 전 탭을 닫고 한 시간 뒤 이어하기 → 결과와 중복 방지 → 퍼팅 마지막 샷과 캐디 추천
//   G. 카메라 판정과 음성을 모의로 주고 반복 오류가 결과와 다음 같은 동작의 첫 안내로 이어지는지 본다
//   H. 320px 야간 테마와 동작 줄이기에서 네 탭, 운동 옵션, 운동 도감, 비교 시범, 옷장, 새 코스, 설정과 성장 기록을 확인한다
//   스크립트 오류, 콘솔 오류, 실패한 같은 출처 요청, 앱이 띄운 알림 줄(#warn)이 하나라도 있으면 실패한다(E에서 자세 인식 묶음이 남긴 콘솔 오류만은 적기만 한다). 브라우저를 못 열어도 실패한다(건너뛰지 않는다).
//   보지 않는 것: 아이폰 사파리, 진짜 카메라 · 몸을 알아보는지 · 판정(E의 가짜 카메라 그림에는 사람이 없다), 스피커로 들리는 소리·발음·박자(B는 실제 음성 버퍼, D는 기기 음성의 안전장치 확인), 알림, 백업을 공유 시트로 내보내는 길(아이폰이 가는 길. 여기서는 내려받기 링크로 간다)
// 환경 변수
//   SMOKE_SRC     확인할 소스 폴더 (기본: 이 저장소). 그 폴더는 읽기만 한다
//   SMOKE_CHROME  쓸 브라우저 실행 파일(주면 그것만 쓴다). 없으면 CHROME_BIN, 그것이 안 열리면 설치된 크롬(channel: 'chrome'). 브라우저를 내려받지 않는다
//   SMOKE_SHOTS   폴더를 주면 확인한 화면마다, 그리고 실패한 자리의 화면을 그 폴더에 PNG로 남긴다
const { mockExperiment } = require('./pilot');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const T0 = Date.now();
const SRC = path.resolve(process.env.SMOKE_SRC || path.join(__dirname, '..', '..'));
let fail = 0;
function ok(c, m) {
  console.log((c ? 'ok  ' : 'FAIL') + ' ' + m);
  if (!c) {
    fail++;
    if (process.env.GITHUB_ACTIONS === 'true') {
      const detail = (STEP + ' — ' + m).split(/[\r\n]/)[0].replace(/https?:\/\/\S+/g, '[URL]').slice(0, 450).replace(/%/g, '%25');
      console.log('::error file=tests/e2e/smoke.js,title=Mobile smoke::' + detail);
    }
  }
  return !!c;
}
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
  const log = []; // 보낸 응답 [상태, 경로, 서비스 워커 설치·갱신용 요청인가]
  const srv = http.createServer((req, res) => {
    let p = '/';
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) {}
    const q = p.startsWith(ROOT) ? p.slice(ROOT.length - 1) : '', get = req.method === 'GET', hd = req.method === 'HEAD';
    const file = path.join(dir, q.endsWith('/') ? q + 'index.html' : q);
    const st = (get || hd) && q && file.startsWith(dir + path.sep) && fs.existsSync(file) ? fs.statSync(file) : null;
    const code = !get && !hd ? 405 : st && st.isFile() ? 200 : 404;
    log.push([code, p, req.headers['service-worker'] === 'script']);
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
// 가짜 카메라(v7.4, 흐름 E): 크롬이 스스로 만들어 내는 움직이는 그림을 카메라로 내주고, 카메라를 써도 되는지 묻는 창은 띄우지 않고 허락한다. 진짜 카메라는 쓰지 않는다. 카메라를 켜지 않는 다른 흐름에는 아무 일도 하지 않는다
const FAKE_CAM = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
async function launch() {
  let chromium;
  try { ({ chromium } = require('playwright-core')); } catch (e) { ok(false, 'playwright-core가 없어요 — tests/e2e에서 pnpm install --frozen-lockfile 을 먼저 돌려 주세요'); return null; }
  const E = process.env, exe = k => [`${k}=${E[k]}`, { executablePath: E[k] }];
  const ways = E.SMOKE_CHROME ? [exe('SMOKE_CHROME')] : (E.CHROME_BIN ? [exe('CHROME_BIN')] : []).concat([["설치된 크롬(channel: 'chrome')", { channel: 'chrome' }]]), no = [];
  for (const [how, opt] of ways) {
    STEP = '브라우저 열기 · ' + how;
    try {
      const b = await chromium.launch(Object.assign({ headless: true, timeout: 30000, args: FAKE_CAM }, opt));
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
// soft를 주면: 자세 인식 묶음(vendor/mediapipe)이 남긴 콘솔 오류는 거기에 따로 모은다(적기만 하고 실패로 치지 않는다: 흐름 E)
async function watch(ctx, base, bad, soft) {
  await mockExperiment(ctx);
  const site = new URL(base).origin + '/', same = u => u.startsWith(site), rel = u => (u.startsWith(base) ? u.slice(base.length) || './' : u.slice(site.length - 1)); // 사이트 경로 밖으로 나간 요청은 '/'부터 적는다
  ctx.on('weberror', e => bad.push('스크립트 오류: ' + first(e.error())));
  ctx.on('console', m => { if (m.type() === 'error') (soft && String((m.location() || {}).url || '').startsWith(base + 'vendor/mediapipe/') ? soft : bad).push('콘솔 오류: ' + first(m.text()).slice(0, 300)); });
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
const CAM_WAIT = 30000; // E에서 카메라가 켜져 인식 표시가 뜨기를 기다리는 가장 긴 시간(ms). 자세 인식 파일(약 15MB)을 읽고 첫 장을 분석하는 데 개발 환경(GPU 없음)에서 6~9초 걸렸다
const KEY = 'baro.v1';
const DEVICE = 'baro:device', COACH_LABEL = '바로 코치 · AI 음성', DEVICE_LABEL = '자동 · 기기 기본 목소리';
const NOW = new Date('2026-12-16T10:00:00+09:00'); // A에서 쓰는 가짜 시계의 지금: 수요일 오전 (주말 대회가 열리지 않는 날)
const SAT = new Date('2026-12-19T10:00:00+09:00'); // C에서 쓰는 가짜 시계의 지금: 토요일 오전 (주말 대회가 열리는 날, 견본의 마지막 운동 한 주 뒤)
const stored = page => page.evaluate(k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, KEY); // 지금 저장돼 있는 기록

// 설정에서 새로고침한 경우에도 소리 항목은 다시 접혀 있다.
async function openSound(page) {
  if (new URL(page.url()).hash !== '#settings') await page.locator('#settingsLink').click();
  await page.locator('#settingsPanel [data-st="sound"] > summary').click();
  await page.locator('#voxSel').waitFor();
}
// Web Audio의 시계는 Playwright의 가짜 시계와 별개다. 시간을 빨리 넘기는 운동은 기기 음성으로, 실제 음성 파일은 B에서 확인한다.
async function selectDevice(page) {
  await openSound(page);
  await page.locator('#voxSel').selectOption(DEVICE);
  await page.locator('#tabs [data-r="home"]').click();
  await page.locator('#view [data-start]').waitFor();
}

const startInView = page => page.evaluate(() => {
  const button = document.querySelector('#view [data-start]'), r = button.getBoundingClientRect();
  return r.bottom <= document.querySelector('#tabs').getBoundingClientRect().top && r.top > 0 &&
    document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === button;
});

/* ---------- A. 서비스 워커 없이, 저장된 것 없이 처음 연 앱 ---------- */
async function flowA(browser, base, dir) {
  const bad = [], ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, VIEW));
  ctx.setDefaultTimeout(WAIT); await watch(ctx, base, bad);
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
    ok(await startInView(page), '390px 첫 화면에서 시작 버튼 전체가 탭 위로 보임');
    await fits(page, '홈');
    await clean(bad, '홈', page);

    step('한 동작 체험');
    const beforeTrial = JSON.stringify(await stored(page));
    ok(await page.locator('#trialQuick').evaluate(b => {
      b.disabled = true;
      b.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      b.disabled = false;
      return document.querySelector('#sheet').hidden;
    }), '비활성화된 체험 버튼의 지연 클릭은 실행하지 않음');
    await page.locator('#trialQuick').click();
    await run(1000);
    await page.locator('#trialPause').click();
    const trialPause = page.locator('#trialPause');
    const area = await trialPause.boundingBox();
    ok(area.width >= 44 && area.height >= 44, '체험 정지와 재생 버튼은 44px 이상');
    await ctx.clock.fastForward(299);
    await trialPause.click();
    ok(await trialPause.textContent() === '계속하기', '300ms 안에 다시 눌러도 일시정지를 유지');
    const left = await page.locator('#trialLeft').textContent();
    await ctx.clock.fastForward(31000);
    ok(left === '29' && await page.locator('#trialLeft').textContent() === left, '체험 일시정지 중에는 시간이 줄지 않음');
    await page.locator('#trialPause').click();
    await trialPause.click();
    ok(await trialPause.textContent() === '일시정지', '재생 직후 중복 입력도 무시');
    await ctx.clock.fastForward(30000);
    await page.locator('#trialStart10').waitFor();
    ok(await page.locator('.trial-choices button').evaluateAll(buttons =>
      buttons.map(b => b.textContent).join('|') === '10분 본 운동 바로 시작|30분 운동 시작|홈으로' &&
      buttons[0].getBoundingClientRect().bottom <= innerHeight), '체험 결과는 10분 본 운동, 30분 운동, 홈 순서');
    ok(await page.locator('#play').isHidden() && beforeTrial === JSON.stringify(await stored(page)), '체험 완료 시 정규 루틴을 제안하고 기록·일정·보상은 그대로 둠');
    await page.locator('#trialReturn').click();

    step('루틴 시트');
    await page.locator('#view [data-routine]').click();
    await page.locator('#sheetBody [data-start]').waitFor();
    const steps = await page.locator('#sheetBody button[data-ex]').count();
    ok(steps > 0, `오늘 루틴 시트가 열림: 운동 ${steps}가지`);
    ok(/약 \d+분/.test(await page.locator('#sheetBody .routine-estimate').textContent()), '준비·휴식 포함 전체 시간 표시');
    await page.locator('#sheetBody .sitem').first().click();
    ok(await page.locator('#trialStart').evaluate(b => b.getBoundingClientRect().bottom <= innerHeight), '긴 설명도 스크롤 없이 체험 시작 가능');
    await page.locator('#trialStart').click();
    await page.keyboard.press('Escape');
    ok(await page.locator('#trialStart').isVisible() && beforeTrial === JSON.stringify(await stored(page)), '체험 도중 나가면 운동 설명으로 복귀');
    await page.evaluate(() => {
      document.querySelector('#sheetBody .lrn').remove();
      document.querySelector('#trialStart').click();
    });
    ok(await page.locator('#trialStart').isVisible(), '설명을 다시 그리는 도중에는 체험을 시작하지 않음');
    await page.locator('#sheetBody .back').click();
    const gear = await page.locator('#view .gear-note').textContent();
    ok(gear && gear === await page.locator('#sheetBody .gear-note').textContent() && !/밴드/.test(gear) && !await page.locator('#sheetBody [data-ex="pallof"]').count(), '홈과 루틴의 준비물이 같고 밴드 운동이 없음');
    await fits(page, '루틴 시트', ['#sheetBody']);
    await page.locator('#sheetBody [data-close]').first().click();
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    ok(await page.locator('#view [data-start]').isVisible(), '루틴 시트를 닫으면 홈으로 돌아옴');

    step('화면 전환 중 클릭');
    await page.evaluate(() => {
      // 같은 프레임에 탭 이동과 시간 선택이 겹쳤다. hashchange 콜백은 아직 오지 않았다.
      location.hash = '#exercises';
      document.querySelector('#view [data-min="5"]').click();
    });
    await page.locator('#view[data-r="exercises"]').waitFor();
    await page.locator('#tabs [data-r="home"]').click();
    await page.locator('#view [data-routine]').click();
    await page.evaluate(() => {
      document.querySelector('#sheetBody [data-start]').click();
      document.querySelector('#sheetBody [data-close]').click();
    });
    const cancelled = await page.evaluate(() => navigator.locks.request('baro-play',
      { signal: AbortSignal.timeout(3000) }, () => document.querySelector('#play').hidden));
    ok(cancelled, '시트를 바로 닫으면 운동을 시작하지 않고 잠금을 해제함');
    await clean(bad, '탭 전환과 운동 시작 취소', page);

    step('운동');
    await selectDevice(page);
    const min = await page.evaluate(() => Math.min(...[...document.querySelectorAll('#view [data-min]')].map(b => +b.dataset.min)));
    await page.locator(`#view [data-min="${min}"]`).click();
    await page.locator(`#view [data-min="${min}"][aria-checked="true"]`).waitFor();
    ok(await page.locator('#view [data-start]').textContent() === `${min}분 운동 시작 · ${await page.locator('.strip button').count()}개 동작`, '선택한 시간과 동작 수로 시작 버튼 갱신');
    ok(await page.locator('#workoutOptions:not([open]) > summary').isVisible() && !await page.locator('#camQuick').isVisible() &&
      await page.locator('#view [data-start]').isEnabled(), '시간만 골라도 난이도와 카메라를 펼치지 않고 바로 시작할 수 있음');
    await page.locator('#view [data-start]').click();
    await page.locator('#play #quit').waitFor();
    ok(await page.locator('#pSoon').isVisible() && (await page.locator('#pSoon').textContent()).startsWith('다음 동작') &&
      await page.locator('#pCount').isVisible() && await page.locator('#pLeft').isVisible(), '정규 운동 시작 직후 순서·다음 동작·남은 시간 표시');
    const fig = await waitDrawn('#play canvas.pfig.live'), stick0 = await page.locator('#play svg.pose.live').count();
    ok(drawn(fig) && !stick0, `운동이 시작됨: 운동 화면의 큰 그림이 캐릭터(캔버스)로 그려짐 ${inkText(fig)}${stick0 ? ' · 막대 그림으로 바뀌어 있음' : ''}`);
    ok(await covers(page, '#play'), '운동 화면이 화면 전체를 덮음');
    await fits(page, '운동 화면', ['#play']);
    // 1초씩 넘긴다: 한 번에 타이머 한 박자(운동 화면의 1초)와 그림 한 장.
    // 첫 운동이 끝나고 '얼마나 힘들었나요?'가 뜨면 '쉬움'을 누른다. 그 뒤로는 누르지 않는다(8초 뒤 저절로 '적당'으로 넘어간다): 누르는 길과 저절로 넘어가는 길을 다 지난다
    const MAX = min * 60 * 4, easy = '#play #pRate:not([hidden]) [data-rate="-1"]'; let sec = 0, done = false, rated = false, extended = false;
    for (;;) {
      const s = await page.evaluate(q => ({ rest: !!document.querySelector('#pTimer.resting'), done: !!document.querySelector('#play #home'), rate: !!document.querySelector(q) }), easy);
      if ((done = s.done) || sec >= MAX) break;
      if (s.rest && !extended) {
        const left = async () => Number(await page.locator('#pLeft').textContent());
        const before = await left();
        await page.locator('#restMore').click();
        extended = (await left()) === before + 10 && !!(await page.locator('#restBreath').textContent());
        if (!extended) throw new Error('휴식 10초를 추가하지 못했어요');
        await shot(page, '세트 사이 휴식');
      }
      if (s.rate && !rated) { await page.locator(easy).click(); rated = true; continue; }
      await ctx.clock.fastForward(1000); sec++;
    }
    ok(done && rated && sec >= min * 60 * 0.9, `${min}분 운동을 끝까지: 첫 운동 뒤 '쉬움'을 누르고 결과 화면이 뜸 (시계로 ${Math.floor(sec / 60)}분 ${sec % 60}초${done ? '' : ' 동안 결과 화면이 안 뜸'}${rated ? '' : " · '얼마나 힘들었나요?'가 안 뜸"})`);
    if (!done) throw new Error('결과 화면이 뜨지 않았어요');
    await run(800);
    const settled = await page.locator('.result-hero, .res .tiles').evaluateAll(rows => {
      const labels = rows.flatMap(r => [...r.querySelectorAll('[data-tally]')]);
      return labels.length >= 2 && labels.every(b => b.textContent === b.previousElementSibling.textContent);
    });
    ok(extended && settled && drawn((await figs(page, '.result-avatar'))[0]), '세트 사이 휴식에 10초 추가 · 완료 화면에 캐릭터 표시');
    await fits(page, '결과 화면', ['#play']);
    step('결과에서 체감 남기기');
    const before = await stored(page), holes = before.history[0].holes;
    await page.locator('#play .late-rate summary').click();
    ok(holes.length > 1 && !holes[0].pending && holes.slice(1).every(x => x.pending && x.d === 0) &&
      !await page.locator('[data-late="0"]').count() && await page.locator('.late-row').count() === holes.length - 1,
      '8초 자동 진행한 동작만 결과에서 체감 입력을 받음');
    await page.locator('[data-late="1"][data-value="1"]').click();
    const hard = await stored(page), id = holes[1].id;
    ok(hard.history[0].holes[1].d === 1 && !hard.history[0].holes[1].pending && hard.prog[id] < before.prog[id] &&
      JSON.stringify(hard.golf) === JSON.stringify(before.golf), '힘듦으로 바꾸면 다음 추천 시간이 짧아지고 투어 보상은 그대로');
    await page.locator('[data-late="1"][data-value="0"]').click();
    const changed = await stored(page);
    ok(!changed.history[0].holes[1].pending && changed.prog[id] === before.prog[id] && changed.history[0].t === before.history[0].t &&
      JSON.stringify(changed.golf) === JSON.stringify(before.golf), '적당으로 고치면 다음 추천 배율이 돌아오고 같은 기록과 보상을 유지함');
    await fits(page, '체감 입력', ['#play']);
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
    const metric = key => page.locator(`#monthlyReport [data-metric="${key}"] b`).textContent();
    ok(await metric('days') === '1일' && await metric('minutes') === Math.round(e.dur / 60) + '분' &&
      await metric('alignment') === '–' && await metric('camera') === '–', '월간 리포트는 내 운동 하루만 반영하고 미측정 지수와 카메라 인정률은 비워 둠');
    // 운동 전에 고른 기기 음성이 예시에서 내 기록으로 넘어온 뒤에도 유지되고, 음성 안내를 꺼도 미리 들을 수 있다.
    step('목소리 줄');
    await openSound(page);
    const vox = await page.evaluate(() => {
      const speech = 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function', row = document.querySelector('#view .set.vox'); if (!row) return { speech, row: false };
      const q = s => row.querySelector(s), sel = q('#voxSel'), btn = q('#voxTry'), lab = q('label'), help = sel && document.getElementById(sel.getAttribute('aria-describedby') || ''), sw = document.querySelector('#swVoice');
      const box = el => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, h: r.height }; }, R = box(row), inRow = el => { const b = box(el); return b.h >= 44 && b.l >= R.l - 0.5 && b.r <= R.r + 0.5; };
      return { speech, row: true, after: !!sw && sw.closest('.set').nextElementSibling === row, lab: !!lab && lab.htmlFor === 'voxSel' && lab.textContent.trim() === '목소리', first: sel?.options[0]?.textContent, second: sel?.options[1]?.textContent, device: sel?.value,
        help: help ? help.textContent.trim() : '', btn: btn ? btn.textContent.trim() + '|' + (btn.getAttribute('aria-label') || '') : '', fit: !!sel && !!btn && inRow(sel) && inRow(btn) && R.r <= innerWidth };
    });
    ok(vox.speech && vox.row && vox.after && vox.lab && vox.first === COACH_LABEL && vox.second === DEVICE_LABEL && vox.device === DEVICE && /아이폰/.test(vox.help) && vox.btn === '들어 보기|목소리 들어 보기' && vox.fit,
      "설정에서 바로 코치 다음에 기기 기본 목소리가 있고 운동 전에 고른 기기 음성을 유지함. 이름표·설명·들어 보기 버튼이 줄 안에 들어감");
    if (vox.speech && vox.row) {
      // 음성 안내를 끄고 누른다. 말하기를 부르는 것을 지켜본다(부른 그대로 넘긴다). 앞의 운동에서 이미 말한 화면이라 앱은 하던 말을 끊고 0.25초 뒤에 말한다: 시계를 0.3초 돌린다
      await page.locator('#view #swVoice[aria-checked="true"]').click();
      await page.locator('#view #swVoice[aria-checked="false"]').waitFor();
      await page.evaluate(() => { const s = window.speechSynthesis, speak = s.speak.bind(s); window.__said = []; s.speak = u => { window.__said.push({ text: u.text, lang: u.lang, voice: u.voice ? u.voice.name : '', rate: u.rate }); return speak(u); }; });
      await page.locator('#view #voxTry').click();
      await run(300);
      const said = await page.evaluate(() => window.__said), off = await stored(page);
      ok(said.length === 1 && said[0].text === '올리기 삼, 이, 일. 여기까지' && said[0].lang === 'ko-KR' && !!off && off.voice === false && off.vox === DEVICE,
        `음성 안내를 꺼도 기기 음성으로 미리 듣기를 한 번 호출함 (${said[0]?.text || '없음'})`);
    }
    step('기록 탭');
    await page.locator('#tabs [data-r="stats"]').click();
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
    ok(await page.locator('#golf [data-g="five"]').count() === 3, '18홀과 함께 세 가지 5타 도전을 고를 수 있음');
    // 화면 전환 후 시계를 진행하지 않아도 첫 탭으로 시작한다. 스윙은 연속 탭을 막는 유예를 유지한다.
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
// 브라우저의 실제 MP3 디코딩과 Web Audio 재생을 그대로 두고, 음성 신호가 있는 버퍼의 시작·종료·중단만 기록한다.
// 휴대폰 오디오 잠금을 푸는 무음 버퍼나 비프음(oscillator)은 음성으로 세지 않는다.
function observeAudio() {
  const nodes = new WeakMap(), clips = window.__clips = [];
  const proto = AudioBufferSourceNode.prototype, start = proto.start, stop = proto.stop;
  proto.start = function (...args) {
    const result = start.apply(this, args), buffer = this.buffer;
    if (buffer && buffer.duration > 0.05 && buffer.getChannelData(0).some(v => Math.abs(v) > 0.005)) {
      const clip = { ended: false, stopped: false };
      nodes.set(this, clip); clips.push(clip);
      this.addEventListener('ended', () => { clip.ended = true; }, { once: true });
    }
    return result;
  };
  proto.stop = function (...args) {
    const result = stop.apply(this, args), clip = nodes.get(this);
    if (clip && !clip.ended && (!args[0] || args[0] <= this.context.currentTime + 0.1)) clip.stopped = true;
    return result;
  };
}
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
  ctx.setDefaultTimeout(WAIT); await watch(ctx, base, bad);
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
    const voiceFiles = ['player.js', 'ko.json', 'ko.bin'].map(f => 'vendor/voice/' + f);
    ok(voiceFiles.every(f => SHELL.includes(f)) && !(await missing(V, voiceFiles, 0)).length, '바로 코치 재생기와 한국어 음성 파일이 앱과 함께 저장됨');
    step('자세 인식 파일 저장');
    const left = await missing(AIV, AI, WAIT);
    ok(!left.length, `화면이 열린 뒤 자세 인식 파일 ${AI.length}개가 저장본 ${AIV}에 채워짐 (앱이 스스로 받는다)${left.length ? ': 빠진 것 ' + left.join(', ') : ''}`);
    await clean(bad, '서비스 워커 설치');

    step('오프라인으로 다시 열기');
    // 기기 음성은 호출 여부만 살피고, 바로 코치는 실제 시계로 재생한다.
    await ctx.addInitScript(fakeSpeech, VOICES);
    await ctx.addInitScript(observeAudio);
    const before = log.length;
    // Playwright에서 페이지가 오프라인이어도 Chromium 자체의 워커 갱신 확인은 서버에 닿는다.
    // 브라우저가 붙인 전용 헤더와 sw.js 경로가 모두 맞는 경우만 제외한다.
    const appRequests = () => log.slice(before).filter(([, path, worker]) => !(worker && path === ROOT + 'sw.js'));
    await ctx.setOffline(true);
    await page.reload();
    await page.locator('#view [data-start]').waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => null));
    const ctl = await page.evaluate(() => !!navigator.serviceWorker.controller);
    ok(ctl && !appRequests().length, `인터넷을 끊고 다시 열어도 홈이 뜸 (서비스 워커가 저장본으로 응답 · 앱 요청 ${appRequests().length}건)`);
    await fits(page, '오프라인 홈');
    await clean(bad, '오프라인');

    step('인터넷 없이 바로 코치 들어 보기');
    const openVoice = async () => {
      await openSound(page);
      await page.locator('#voxD').filter({ hasText: /오프라인/, hasNotText: /준비 중/ }).waitFor();
      return page.locator('#voxSel').inputValue();
    };
    const choice = await openVoice();
    await page.locator('#swSound[aria-checked="true"]').click();
    await page.locator('#swVoice[aria-checked="true"]').click();
    const disabled = await stored(page);
    ok(choice === '' && disabled.vox === '' && !disabled.sound && !disabled.voice, '오프라인에서 기본 바로 코치를 유지한 채 비프음과 음성 안내를 끔');
    await page.locator('#voxTry').click();
    await page.waitForFunction(() => window.__clips.length && window.__clips.every(c => c.ended && !c.stopped));
    ok(await page.evaluate(() => !window.__said.length && !navigator.onLine), '두 소리 설정을 꺼도 들어 보기에서 기기 합성 없이 저장된 바로 코치 음성을 재생함');

    step('인터넷 없이 첫 운동 안내와 일시정지');
    await page.locator('#swVoice[aria-checked="false"]').click();
    await page.reload();
    const restored = await openVoice(), prefs = await stored(page);
    ok(restored === '' && prefs.vox === '' && !prefs.sound && prefs.voice, '다시 열어도 바로 코치와 음성 켬·비프음 끔 설정을 유지함');
    await page.locator('#tabs [data-r="home"]').click();
    await page.locator('#view [data-min="5"]').click();
    await page.locator('#view [data-start]').click();
    await page.waitForFunction(() => window.__clips.some(c => !c.ended && !c.stopped));
    await page.locator('#play #pause').click();
    await page.waitForFunction(() => window.__clips.some(c => c.stopped && c.ended));
    const stopped = await page.evaluate(() => ({
      paused: document.querySelector('#pause').textContent.includes('계속'),
      offline: !navigator.onLine, calls: window.__said.length, pending: window.__clips.filter(c => !c.ended && !c.stopped).length
    }));
    ok(stopped.paused && stopped.offline && !stopped.calls && !stopped.pending && !appRequests().length, '첫 운동 소개를 바로 코치로 재생하고 일시정지하면 재생이 멈춤. 기기 합성과 앱의 서버 요청 없음');
    await clean(bad, '오프라인 바로 코치', page);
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
  ctx.setDefaultTimeout(WAIT); await watch(ctx, base, bad);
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
    await page.locator('#settingsLink').click();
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
    await page.locator('#settingsPanel').waitFor();
    const s2 = await stored(page);
    ok(kept(s2) && on(s2), `다시 열어도 기록과 바꾼 일정이 그대로 (${told(s2)}${on(s2) ? '' : ' ✗ 켠 요일이 사라짐'})`);

    // 기록 백업(v7.4): 접힌 '기록 관리'를 펴고 '내보내기'를 눌러 내려받은 파일을 읽는다. 헤드리스 크롬에는 공유 시트가 없어 앱은 내려받기 링크로 보낸다(아이폰이 가는 길인 공유 시트는 여기서 열 수 없다)
    step('백업 내보내기');
    try { // 여기서 멈춰도 뒤의 투어는 본다
      const day8 = SAT.toLocaleDateString('sv-SE', { timeZone: VIEW.timezoneId }), want = `baro-backup-${day8}.json`, line = '마지막 백업 ' + day8.slice(5).replace('-', '/'); // 가짜 시계의 오늘: 2026-12-19
      await page.locator('#view details.mng > summary').click();
      ok(await page.locator('details.mng .note:visible').filter({ hasText: '암호화 없이' }).count() === 1, '내보내기 전에 백업 파일의 보관 주의사항을 보여 줌');
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.locator('#view #backupOut').click()]);
      let text = '', bk = null;
      try { text = fs.readFileSync(await dl.path(), 'utf8'); bk = JSON.parse(text); } catch (e) {}
      await page.locator('#view #backupOut:text-is("내보냈어요")').waitFor();
      const d = bk && bk.data && typeof bk.data === 'object' ? bk.data : null, s3 = await stored(page), shown = (await page.locator('#view #bkD').textContent()).trim();
      ok(dl.suggestedFilename() === want && !!bk && bk.app === 'baro' && kept(d) && on(d) && d.bk > 0 && kept(s3) && s3.bk === d.bk && shown === line,
        `백업 내보내기: 내려받은 ${dl.suggestedFilename()} 에 기록과 바꾼 일정이 그대로 들어 있고(${told(d)}), 백업한 때가 파일과 저장된 기록에 같이 적히며 버튼은 '내보냈어요' · 그 줄은 '${shown}'${shown === line ? '' : ` ✗ '${line}'이어야 함`}${d && s3 && s3.bk === d.bk && d.bk > 0 ? '' : ' ✗ 백업한 때가 없거나 서로 다름'}`);
      // 1분 뒤 그 파일을 그대로 다시 불러온다: 기록이 있으므로 바꿀지 묻고, 확인하면 같은 기록이 다시 들어온다(화면을 다시 그려 버튼이 '내보내기'로 돌아온다).
      // 불러온 때가 백업한 때로 새로 적힌다 → 저장된 값이 파일의 값보다 뒤여야 한다(불러온 것이 정말 저장됐다는 표시)
      step('백업 불러오기');
      if (!kept(d)) ok(false, '그 파일을 다시 불러오기: 내보낸 파일이 맞지 않아 해 보지 않음');
      else {
        await ctx.clock.runFor(60000);
        let asked = '';
        page.once('dialog', q => { asked = q.message(); q.accept().catch(() => {}); });
        await page.locator('#view #backupIn').setInputFiles({ name: want, mimeType: 'application/json', buffer: Buffer.from(text, 'utf8') });
        await page.locator('#view #backupOut:text-is("내보내기")').waitFor({ state: 'attached' });
        const s4 = await stored(page), n = old.history.length;
        ok(asked === `지금 기록(${n}회)을 백업 기록(${n}회)으로 바꿀까요?` && kept(s4) && on(s4) && s4.bk > d.bk,
          `그 파일을 다시 불러오기: '${asked}'에 확인을 누르면 기록과 바꾼 일정이 그대로이고 백업한 때는 불러온 때로 (${told(s4)}${on(s4) ? '' : ' ✗ 켠 요일이 사라짐'}${s4 && s4.bk > d.bk ? '' : ' ✗ 불러온 것이 저장되지 않음'})`);
        // 불러오면 위쪽 알림 줄(#warn)이 무엇이 들어왔는지 한 번 알린다(v7.4): 그 글을 보고 '확인'으로 닫는다. 닫지 않으면 바로 아래의 '앱의 알림 줄 없음'에서 걸린다
        const line = `백업을 불러왔어요 · 운동 ${n}회 · 주간 체크 ${old.checks.length}회`, top = () => page.evaluate(() => { const w = document.querySelector('#warn'), q = s => (w && w.querySelector(s) ? w.querySelector(s).textContent.trim() : ''); return { shown: !!w && !w.hidden, text: q('span'), btn: q('button') }; });
        const w1 = await top();
        if (w1.shown && w1.btn === '확인') await page.locator('#warn #warnOk').click();
        const w2 = await top();
        ok(w1.shown && w1.text === line && w1.btn === '확인' && !w2.shown, `불러온 뒤 위쪽 알림 줄이 들어온 것을 알림: ${w1.shown ? `'${w1.text}'` : '안 뜸'}${w1.text === line ? '' : ` ✗ '${line}'이어야 함`} — '확인'을 누르면 사라짐${w2.shown ? ' ✗ 그대로 떠 있음' : ''}`);
        // 확인 창이 열린 동안 다른 창이 먼저 저장하고 아직 storage 알림이 오지 않은 상황.
        step('백업 확인 중 저장본 변경');
        const newer = { ...s4, sound: !s4.sound };
        await page.evaluate(({ key, newer }) => {
          window.confirm = () => { localStorage.setItem(key, JSON.stringify(newer)); return true; };
        }, { key: KEY, newer });
        await page.locator('#view #backupIn').setInputFiles({ name: want, mimeType: 'application/json', buffer: Buffer.from(text, 'utf8') });
        await page.locator('#view details.mng label').filter({ hasText: '다시 선택' }).waitFor({ state: 'attached' });
        ok(JSON.stringify(await stored(page)) === JSON.stringify(newer) && !(await top()).shown &&
          await page.locator('#backupIn').isEnabled(), '다른 창에서 바꾼 기록을 유지하고 복원 성공 표시 없이 다시 파일을 고를 수 있음');
        await page.reload();
        await page.locator('#settingsPanel').waitFor();
      }
    } catch (e) { ok(false, `${at}: ${first(e)}`); }
    await clean(bad, '백업 내보내기 · 불러오기', page);

    step('바로 투어');
    await page.locator('#tabs [data-r="stats"]').click();
    await page.locator('#view [data-golf]').click();
    await page.locator('#golf [data-g]').first().waitFor();
    // 캐릭터를 이미 고른 기록이라 바로 투어 홈이 뜨고, 치던 라운드가 남아 있다(이어하기). 토요일이라 주말 대회 쪽 화면도 함께 그려진다(그 줄이 있는지는 따지지 않는다: 오류만 본다)
    const tour = await page.evaluate(() => ({ pick: !!document.querySelector('#golf [data-g="gender"]'), resume: !!document.querySelector('#golf [data-g="resume"]') }));
    const s5 = await stored(page);
    ok(!tour.pick && tour.resume && kept(s5), `투어가 쓰던 그대로 열림: 고른 캐릭터와 치던 라운드(이어하기)가 남아 있음 (${told(s5)}${tour.pick ? ' ✗ 캐릭터를 다시 고르라고 함' : ''}${tour.resume ? '' : ' ✗ 치던 라운드가 없음'})`);
    ok(await covers(page, '#golf'), '쓰던 기록의 투어가 화면 전체를 덮음');
    await fits(page, '쓰던 기록의 투어', ['#golf']);
    await clean(bad, '쓰던 기록의 투어', page);
  } catch (e) {
    ok(false, `${at}: ${first(e)}`);
    await clean(bad, at);
    await shot(page, '실패-' + at);
  } finally { await ctx.close(); }
}

/* ---------- D. 말없는 가짜 말하기: 목소리 안전장치와 설정의 설명 줄 (v7.4) ---------- */
// 헤드리스 크롬에는 목소리가 없어 A는 '목소리' 줄의 모양만 본다. 여기서는 앱이 뜨기 전에 말하기 기능을 가짜로 바꿔 끼운다(소리는 없다):
//   한국어 목소리 둘(아이폰의 기계음 이름)을 내주고, 부른 말을 모두 적고(window.__said), 목소리를 정한 말에만 시작 · 끝 신호를 준다. 언어만 준 말에는 소리도 신호도 없다
//   = 앱이 말하는 '기본 목소리가 응답하지 않는 기기'. 앱은 4초(SC.VOX.FIRST) 뒤 목록의 첫 목소리로 넘어가 읽던 말을 다시 읽고, 설정의 설명 줄을 고쳐야 한다
// 진짜 SpeechSynthesisUtterance는 가짜 목소리 객체를 받지 않으므로 그것도 보통 클래스로 바꾼다. 신호를 주는 타이머는 앱과 같은 시계(여기서는 가짜 시계)로 돈다
// 보는 것은 앱의 규칙이 브라우저 안에서 도는가뿐이다. 실제 목소리가 어떤지, 아이폰이 정말 이렇게 답하는지는 말해 주지 않는다. SC.VOX의 숫자를 바꾸면 여기의 4.8초도 함께 고친다
const VOICES = ['Eddy', 'Flo'], vkey = n => 'com.apple.eloquence.ko-KR.' + n;
function fakeSpeech(names) {
  const said = window.__said = [], voices = names.map(n => ({ name: n, lang: 'ko-KR', voiceURI: 'com.apple.eloquence.ko-KR.' + n, localService: true, default: false }));
  let timers = [];
  const later = (f, ms) => timers.push(setTimeout(f, ms));
  class Utterance { constructor(t) { this.text = t === undefined ? '' : String(t); this.lang = ''; this.voice = null; this.rate = this.pitch = this.volume = 1; this.onstart = this.onend = this.onerror = null; } }
  const synth = { speaking: false, pending: false, paused: false, onvoiceschanged: null, getVoices: () => voices.slice(), addEventListener() {}, removeEventListener() {}, pause() {}, resume() {},
    cancel() { timers.forEach(clearTimeout); timers = []; },
    speak(u) {
      said.push({ text: u.text, lang: u.lang, voice: u.voice ? u.voice.name : '' });
      if (!u.voice) return; // 언어만 준 말: 소리도 신호도 없다
      later(() => u.onstart && u.onstart({}), 20); later(() => u.onend && u.onend({}), 2000);
    } };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true, writable: true });
}
async function flowD(browser, base) {
  const bad = [], ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, VIEW));
  ctx.setDefaultTimeout(WAIT); await watch(ctx, base, bad);
  const run = ms => ctx.clock.runFor(ms);
  let page = null, at = '';
  const step = s => { at = s; STEP = 'D · ' + s; };
  const AUTO = /^자동은 기기의 기본 한국어 목소리예요/, FORCED = '기본 목소리가 응답하지 않아 목록의 첫 목소리로 말해요';
  const view = () => page.evaluate(() => { const sel = document.querySelector('#voxSel'); return { help: document.querySelector('#voxD').textContent.trim(), vals: [...sel.options].map(o => o.value), names: [...sel.options].map(o => o.textContent.trim()), val: sel.value, said: window.__said.slice() }; });
  const told = l => l.map(x => `"${x.text}" · ${x.lang || '언어 없음'} · ${x.voice || '목소리는 정하지 않음'}`).join(' → ') || '없음';
  try {
    step('가짜 말하기로 열기');
    await ctx.clock.install({ time: NOW });
    await ctx.clock.pauseAt(NOW);
    await ctx.addInitScript(fakeSpeech, VOICES);
    page = await ctx.newPage();
    await page.goto(base);
    await page.locator('#view [data-start]').waitFor();
    await openSound(page);
    const initial = await view();
    ok(initial.vals.join('|') === ['', DEVICE, ...VOICES.map(vkey)].join('|') && initial.val === '' && initial.names[0] === COACH_LABEL &&
      initial.names[1] === DEVICE_LABEL && /준비 중|오프라인/.test(initial.help) && !initial.said.length,
      `첫 선택은 바로 코치, 다음은 기기 기본과 한국어 목소리 두 가지 (${initial.names.join(', ')})`);
    await page.locator('#voxSel').selectOption(DEVICE);
    const v0 = await view();
    ok(v0.val === DEVICE && AUTO.test(v0.help) && !v0.said.length && (await stored(page)).vox === DEVICE,
      '기기 기본 목소리를 선택하면 설명이 바뀌고 선택이 저장됨');

    // 그 화면에서 처음 하는 말이라 누른 그 자리에서 말한다. 자동이고 목록에는 기계음뿐이다 → 목소리를 정하지 않고 언어만 준다
    step('들어 보기');
    await page.locator('#view #voxTry').click();
    await run(300);
    const v1 = await view(), a = v1.said[0] || {};
    ok(v1.said.length === 1 && !!a.text && a.lang === 'ko-KR' && !a.voice && AUTO.test(v1.help), `'들어 보기': 말하기를 한 번 부름, 언어만 주고 목소리는 정하지 않음 (${told(v1.said)})`);
    // 그 말에 아무 신호가 없다 → 누른 뒤 4초(SC.VOX.FIRST)가 지나면 목록의 첫 목소리로 넘어가 같은 말을 다시 읽고(0.25초 쉬고), 설명 줄이 바뀐다. 누른 뒤 4.8초에 본다
    step('안전장치');
    await run(4500);
    const v2 = await view(), b = v2.said[1] || {};
    ok(v2.said.length === 2 && b.text === a.text && b.lang === 'ko-KR' && b.voice === VOICES[0] && v2.help === FORCED,
      `신호가 없으면 4.8초 안에 목록의 첫 목소리(${VOICES[0]})로 같은 말을 다시 읽고 설명 줄이 '${FORCED}'로 바뀜 (말하기 ${v2.said.length}번: ${told(v2.said)}${v2.help === FORCED ? '' : ` ✗ 설명 줄 '${v2.help}'`})`);

    // 목소리를 직접 고르면 그 줄은 다시 보통 설명으로(넘어간 것은 자동일 때의 이야기다), 자동으로 되돌리면 다시 넘어간 설명으로. 고른 것은 바로 저장된다
    step('목소리 고르기');
    await page.locator('#view #voxSel').selectOption(vkey(VOICES[1]));
    await run(100);
    const v3 = await view(), s3 = await stored(page);
    ok(v3.val === vkey(VOICES[1]) && AUTO.test(v3.help) && !!s3 && s3.vox === vkey(VOICES[1]), `목소리(${VOICES[1]})를 고르면 설명 줄이 보통 설명으로 돌아오고 고른 것이 저장됨 (저장된 선택 '${s3 ? s3.vox : '?'}'${AUTO.test(v3.help) ? '' : ` ✗ 설명 줄 '${v3.help}'`})`);
    await page.locator('#view #voxSel').selectOption(DEVICE);
    await run(100);
    const v4 = await view(), s4 = await stored(page);
    ok(v4.val === DEVICE && v4.help === FORCED && !!s4 && s4.vox === DEVICE, `기기 기본으로 되돌리면 대체 목소리 설명이 다시 표시됨 (${v4.help})`);
    await page.locator('#voxSel').selectOption('');
    const coach = await view();
    ok(coach.val === '' && /준비 중|오프라인/.test(coach.help) && (await stored(page)).vox === '', '바로 코치로 되돌리면 설명과 저장된 선택도 복원됨');
    await fits(page, '목소리 줄');
    await clean(bad, '목소리 안전장치', page);

    // 같은 설정으로 다시 열되 음성 색인만 깨진 경우. 서버 오류와 구별되도록 정상 응답에 읽을 수 없는 JSON을 담는다.
    step('바로 코치 파일 손상 시 기기 음성으로 전환');
    let broken = false;
    await page.route('**/vendor/voice/ko.json*', route => {
      broken = true;
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{' });
    });
    await page.reload();
    await run(2000); // 서비스 워커를 막은 환경에서 음성 파일을 직접 불러오기까지의 대기 시간
    await openSound(page);
    await page.locator('#voxD').filter({ hasText: /불러오지 못해 기기/ }).waitFor();
    await page.locator('#voxTry').click();
    await run(300);
    const fallback = await view();
    ok(broken && fallback.val === '' && (await stored(page)).vox === '' && fallback.said.length === 1 && fallback.said[0].lang === 'ko-KR' && fallback.said[0].text === '올리기 삼, 이, 일. 여기까지',
      '음성 색인을 읽지 못하면 기기 음성으로 미리 듣기를 제공하고 저장된 바로 코치 선택은 바꾸지 않음');
    await clean(bad, '음성 파일 오류 시 대체 안내', page);
  } catch (e) {
    ok(false, `${at}: ${first(e)}`);
    await clean(bad, at);
    await shot(page, '실패-' + at);
  } finally { await ctx.close(); }
}

/* ---------- E. 크롬의 가짜 카메라로 카메라 모드를 한 번 켰다 끈다 (v7.4) ---------- */
// 다른 흐름은 모두 카메라 스위치를 끄고 돈다: 카메라를 켜는 순간에 나는 스크립트 오류는 거기서 보이지 않는다. 여기서는 실제 시간으로 돈다(가짜 시계 없음: 자세 인식 파일을 읽고 영상이 들어오는 데 실제 시간이 든다)
//   처음 연 앱 → 가장 짧은 시간 → '카메라 코치'를 켬 → '카메라로 시작' → '바로 시작'(익히는 시간에는 인식 표시를 띄우지 않으므로 세트로 넘어간다) → 인식 표시가 뜰 때까지 → '카메라 끄기' → 나가기
// '켜졌다'는 인식 표시(#pSig)가 뜬 것으로 본다: 영상의 한 장이 자세 인식을 거쳐 화면까지 온 것이다. 내 모습 칸과 '카메라 끄기' 버튼은 준비 중에도 떠 있어 그것만으로는 알 수 없다
// 가짜 그림에는 사람이 없다 → 앱은 '몸이 안 보여요'라고 한다. 켜지고 꺼지는 길에 오류가 없는지만 본다: 몸을 알아보는지 · 판정이 맞는지 · 실제 카메라와 아이폰은 보지 못한다
// 브라우저가 카메라나 WebGL을 내주지 않으면(이 스크립트가 직접 물어본다) 켜질 수 없다: 그때는 앱이 제 글로 알리는지(카메라를 쓸 수 없어요 · 자세 인식을 시작하지 못했어요 · 카메라가 멈췄어요)만 보고 지나간다.
// 둘 다 내주는 브라우저에서 켜지지 않으면 실패다. 어느 길로 갔는지는 그 줄에 적는다
// 자세 인식 묶음(vendor/mediapipe)이 남기는 콘솔 오류는 적기만 한다: 그래픽 쪽 준비가 안 되면 묶음이 오류를 적고 앱은 CPU로 다시 해 본다(coach.js의 load). 앱의 파일에서 난 콘솔 오류는 실패다
async function flowE(browser, base) {
  const bad = [], soft = [], ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', permissions: ['camera'] }, VIEW));
  ctx.setDefaultTimeout(WAIT); await watch(ctx, base, bad, soft);
  let page = null, at = '';
  const step = s => { at = s; STEP = 'E · ' + s; };
  const NOTE = /카메라를 쓸 수 없어요|자세 인식을 시작하지 못했어요|카메라가 멈췄어요/;
  // 운동 화면의 카메라 쪽 모습 (화면 안에서 돈다)
  const look = () => page.evaluate(() => {
    const q = s => document.querySelector(s), v = q('#cv'), box = q('#camBox'), r = box.getBoundingClientRect(), txt = el => (el && !el.hidden ? el.textContent.trim() : '');
    return { camon: q('#pStage').classList.contains('camon'), box: !box.hidden && r.width > 0 && r.height > 0, w: v.videoWidth, h: v.videoHeight, live: !!v.srcObject, play: !v.paused && v.readyState >= 2 && v.currentTime > 0, bones: q('#cc').width,
      btn: txt(q('#camBtn')), sig: txt(q('#pSig')), fb: txt(q('#pFb')), big: q('#pTimer').classList.contains('bigon'), ring: getComputedStyle(q('#ring')).display !== 'none' };
  });
  try {
    step('처음 열기');
    page = await ctx.newPage();
    await page.goto(base);
    await page.locator('#view [data-start]').waitFor();
    // 이 브라우저가 내주는 것 (앱과 상관없이 직접 물어본다): 카메라를 한 번 열었다 닫는다 · WebGL
    const cap = await page.evaluate(async () => {
      let gl = false, cam = '';
      try { const c = document.createElement('canvas'); gl = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) {}
      try { const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); s.getTracks().forEach(t => t.stop()); } catch (e) { cam = (e && e.name) || '오류'; }
      return { gl, cam };
    }), able = cap.gl && !cap.cam, has = `카메라 ${cap.cam ? '없음(' + cap.cam + ')' : '있음'} · WebGL ${cap.gl ? '있음' : '없음'}`;

    step('카메라로 시작');
    const min = await page.evaluate(() => Math.min(...[...document.querySelectorAll('#view [data-min]')].map(b => +b.dataset.min)));
    await page.locator(`#view [data-min="${min}"]`).click();
    await page.locator(`#view [data-min="${min}"][aria-checked="true"]`).waitFor();
    const options = page.locator('#workoutOptions > summary');
    await options.click();
    await page.locator('#view #camQuick[aria-checked="false"]').click();
    await page.locator('#view #camQuick[aria-checked="true"]').waitFor();
    await options.click();
    ok(!await page.locator('#camQuick').isVisible() && (await options.innerText()).includes('카메라 켬') &&
      await page.locator('#view [data-cam-check]').isVisible(), '옵션을 접어도 카메라가 켜져 있음을 알 수 있고 10초 점검을 바로 열 수 있음');
    const st0 = await stored(page), label = (await page.locator('#view [data-start]').textContent()).trim();
    step('운동 전 카메라 점검');
    await page.locator('#view [data-cam-check]').click();
    if (able) {
      // 소프트웨어 WebGL로 다음 프레임을 분석하는 동안 시간이 흐른다. 첫 판정이 뜬 그 자리에서 트랙을 잡는다.
      const live = await page.waitForFunction(() => {
        const track = document.querySelector('#checkVideo').srcObject?.getVideoTracks()[0];
        if (track && /^\d+초$/.test(document.querySelector('#checkClock').textContent))
          return { track, on: track.readyState === 'live' && document.querySelector('#play').hidden };
      }, null, { timeout: CAM_WAIT });
      ok(await live.evaluate(s => s.on), '점검 중 카메라가 켜지고 운동은 시작되지 않음');
      await fits(page, '카메라 점검', ['#sheetBody']);
      await page.locator('#checkAgain').waitFor();
      ok(await live.evaluate(s => s.track.readyState === 'ended') && await page.locator('#checkVideo').evaluate(v => !v.srcObject) &&
        /구도를 조정/.test(await page.locator('#checkHint').textContent()), '사람이 없는 영상은 구도 조정 안내 후 점검을 마치고 카메라를 놓음');
      await live.dispose();
    } else await page.locator('#checkAgain').waitFor({ timeout: CAM_WAIT + 5000 });
    await page.locator('#sheetBody [data-check-back]').click();
    ok(JSON.stringify(st0) === JSON.stringify(await stored(page)), '점검 전후 저장본이 같음 (기록 · 시간 · 보상 변화 없음)');
    step('카메라로 운동 시작');
    await page.locator('#view [data-start]').click();
    await page.locator('#play #camBtn').waitFor();
    ok(label === `${min}분 카메라로 시작 · ${await page.locator('.strip button').count()}개 동작` && await covers(page, '#play'), `'카메라 코치'를 켜면 시작 버튼이 '${label}', 누르면 운동 화면에 카메라 버튼이 있음 (이 브라우저: ${has})`);
    await page.locator('#play #next').click(); // 바로 시작

    // 인식 표시가 뜨거나(켜짐), 앱이 못 켠다고 알릴 때까지 0.1초마다 본다(그 알림은 6초 뒤 사라진다). 그 사이에 스크립트 오류가 나면 더 기다리지 않는다
    step('카메라 켜짐');
    const end = Date.now() + CAM_WAIT, broke = () => bad.some(x => x.startsWith('스크립트 오류'));
    let got = null, s1 = null;
    for (;;) {
      s1 = await look();
      got = s1.sig ? 'on' : NOTE.test(s1.fb) ? 'note' : null;
      if (got || Date.now() >= end || broke()) break;
      await new Promise(r => setTimeout(r, 100));
    }
    if (!got) ok(false, `${broke() ? '스크립트 오류가 나서 더 기다리지 않음' : CAM_WAIT / 1000 + '초 안에 카메라가 켜지지도, 앱이 못 켠다고 알리지도 않음'} (버튼 '${s1.btn}' · 안내 줄 '${s1.fb}' · 영상 ${s1.w}×${s1.h} · 이 브라우저: ${has})`);
    else if (got === 'on') {
      ok(s1.camon && s1.box && s1.w > 0 && s1.h > 0 && s1.play && s1.bones === s1.w && s1.btn === '카메라 끄기' && s1.big && !s1.ring,
        `카메라가 켜짐: 내 모습 칸에 가짜 카메라의 영상 ${s1.w}×${s1.h}이 흐르고, 인식 표시 '${s1.sig}', 버튼은 '${s1.btn}', 남은 시간 원 자리에 큰 숫자${s1.play ? '' : ' ✗ 영상이 흐르지 않음'}${s1.big && !s1.ring ? '' : ' ✗ 큰 숫자가 없음'}`);
      await fits(page, '카메라 화면', ['#play']);
      // 끄기는 눌림 이벤트를 바로 보낸다: GPU 없는 브라우저의 자세 인식이 영상 한 장마다 화면 쪽 일을 0.2초씩 붙들어, 진짜로 누르면(버튼이 가만히 있는지 여러 번 물어본다) 한 번에 3초가 걸린다
      step('카메라 끄기');
      await page.locator('#play #camBtn').dispatchEvent('click');
      await page.locator('#play #camBtn:text-is("카메라 다시 켜기")').waitFor();
      const s2 = await look();
      ok(!s2.camon && !s2.box && !s2.live && !s2.sig && !s2.big && s2.ring, `'카메라 끄기'를 누르면 내 모습 칸과 인식 표시가 사라지고 카메라를 놓으며, 남은 시간 원이 돌아오고 버튼은 '${s2.btn}'`);
    } else {
      // 켜질 수 없는 브라우저에서만 지나간다
      ok(!able, `카메라가 켜지지 않음 → 앱이 '${s1.fb}'(으)로 알림 (이 브라우저: ${has})${able ? ' ✗ 카메라와 WebGL이 있는 브라우저인데 켜지지 않았어요' : ' — 켜질 수 없는 브라우저라 여기까지만 본다'}`);
      await fits(page, '카메라를 못 켠 화면', ['#play']);
    }

    step('나가기');
    await page.locator('#play #quit').click();
    await page.locator('#play #quit').click(); // '정말 나갈까요?'
    await page.locator('#play').waitFor({ state: 'hidden' });
    await page.locator('#view [data-start]').waitFor();
    const st = await stored(page), n = s => (s && Array.isArray(s.history) ? s.history.length : -1);
    ok(!!st && st.cam === true && st.demo === true && !st.draft && n(st) === n(st0), `나가면 홈으로 돌아옴: 켠 '카메라 코치'는 저장돼 있고, 끝내지 않은 운동은 기록에 남지 않음(예시 기록 그대로 ${n(st)}개)`);
    await clean(bad, '카메라 모드', page);
  } catch (e) {
    ok(false, `${at}: ${first(e)}`);
    await clean(bad, at);
    await shot(page, '실패-' + at);
  } finally {
    if (soft.length) { const l = [...new Set(soft)]; console.log(`       (실패로 치지 않음) 자세 인식 묶음(vendor/mediapipe)이 남긴 콘솔 오류 ${l.length}건:`); for (const x of l.slice(0, 6)) console.log('         ' + x.slice(0, 200)); }
    await ctx.close();
  }
}

/* ---------- F. 320px 화면에서 운동과 5타 도전 이어하기 ---------- */
async function flowF(browser, base) {
  const bad = [], ctx = await browser.newContext({ ...VIEW, viewport: { width: 320, height: 568 }, serviceWorkers: 'block' });
  ctx.setDefaultTimeout(WAIT); await watch(ctx, base, bad);
  let page;
  const click = sel => page.locator(sel).click();
  async function until(sel) {
    for (let i = 0; i < 600; i++) {
      if (await page.locator(sel).isVisible()) return i;
      await ctx.clock.fastForward(1000);
    }
    throw new Error(sel + ' 화면이 나타나지 않음');
  }
  try {
    STEP = 'F · 체감 입력 전 닫기';
    await ctx.clock.install({ time: NOW });
    await ctx.clock.pauseAt(NOW);
    page = await ctx.newPage();
    await page.goto(base);
    await selectDevice(page);
    const localTrial = () => page.evaluate(() => JSON.parse(localStorage.getItem('baro.resume-trial.v1.guest')));
    await click('#settingsLink');
    await click('#settingsPanel [data-st="prefs"] > summary');
    ok(await page.getAttribute('.amp-private #swResumeTrial', 'aria-checked') === 'false' && await localTrial() === null,
      '이어하기 안내 비교는 기본으로 꺼져 있고 설정과 결과는 리플레이에서 가림');
    await click('#swResumeTrial');
    await click('#tabs [data-r="home"]');
    await click('#view [data-min="5"]');
    await click('#view [data-start]');
    await until('#pRate [data-rate="0"]');
    const checkpoint = (await stored(page)).draft;
    ok(checkpoint && checkpoint.res.length === 1 && checkpoint.res[0].pending && checkpoint.dur > 0, '첫 동작의 체감을 고르기 전부터 완료한 분량이 남아 있음');
    ok((await localTrial()).length === 0, '운동 시작과 첫 동작 완료는 이어하기 실험에 포함하지 않음');
    await page.close();
    await ctx.clock.fastForward(3600000);
    STEP = 'F · 다음 동작부터 이어하기';
    page = await ctx.newPage();
    await page.goto(base);
    await page.locator('[data-continue-workout]').waitFor();
    await fits(page, '작은 화면에서 이어하기');
    await click('[data-continue-workout]');
    await page.locator('#pCount').waitFor();
    ok(await page.locator('#pCount').textContent() === '2/2' && !(await stored(page)).history.length, '다음 동작부터 재개하고 중간 기록은 따로 남지 않음');
    const [trial] = await localTrial();
    ok(trial.result === 'unknown' && ['A', 'B'].includes(trial.arm) &&
      await page.locator('#resumeNote').isVisible() === (trial.arm === 'B') &&
      await page.locator('#next').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight),
      '이어하기 준비 화면에서만 해당 안내를 보여 주고 320px에서도 시작 버튼이 보임');
    const elapsed = await until('#play #home');
    const end = await stored(page), e = end.history[0];
    const comparison = await localTrial();
    ok(comparison.length === 1 && comparison[0].result === 'done' && comparison[0].arm === trial.arm &&
      !JSON.stringify(end).includes('resumeTrial'), '재개한 다음 동작 완료를 한 번만 비교하고 운동 저장본과 분리');
    ok(!end.draft && end.history.length === 1 && e.holes.length === 2 && e.started === checkpoint.t0 &&
      e.dur >= checkpoint.dur && e.dur <= checkpoint.dur + elapsed + 1 && e.t - e.started >= 3600000, '완료한 두 동작을 한 번만 기록하고 닫힌 한 시간은 제외함');
    // 과거 탭의 낡은 임시 기록이 다시 섞인 상황. 투어는 퍼팅 네 타를 친 상태로 준비한다.
    const seed = JSON.parse(JSON.stringify(end));
    seed.draft = checkpoint;
    seed.profile.gender = 'm';
    seed.golf.test = true;
    seed.golf.five = { putt: { shots: [1, 0, 0, 1] } };
    await page.evaluate(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [KEY, seed]);
    await page.reload();
    await page.locator('#view [data-start]').waitFor();
    ok(!await page.locator('[data-continue-workout]').count(), '기록된 운동과 같은 시작 시각의 임시 기록은 이어하기에 나오지 않음');
    STEP = 'F · 퍼팅 5타와 캐디';
    await click('#tabs [data-r="stats"]');
    await click('#view [data-golf]');
    const putt = '#golf [data-g="five"][data-k="putt"]';
    await page.locator(putt).waitFor();
    const saved = await stored(page);
    ok(saved.history.length === 1 && saved.golf.balls === end.golf.balls && saved.golf.coins === end.golf.coins &&
      JSON.stringify(saved.golf.paid) === JSON.stringify(end.golf.paid), '투어를 다시 열어도 운동 기록과 보상을 중복으로 받지 않음');
    await ctx.clock.runFor(800);
    await click(putt);
    await ctx.clock.runFor(900);
    for (const dt of [500, 300, 800]) {
      await click('#gSwing');
      await ctx.clock.runFor(dt);
    }
    await until('.gfive-result');
    const g = (await stored(page)).golf;
    ok([2, 3].includes(g.five.putt.best) && !g.five.putt.shots.length && g.balls === saved.golf.balls &&
      JSON.stringify(g.round) === JSON.stringify(saved.golf.round), '퍼팅 5타의 개인 최고를 저장하고 무제한 모드의 공과 18홀은 유지함');
    await fits(page, '작은 화면 5타 결과', ['#golf']);
    await ctx.clock.runFor(800);
    const tip = '.gfive-result [data-g="caddie"][data-k="birdDog"]';
    await click(tip);
    ok((await stored(page)).golf.caddie === 'birdDog', '퍼팅 캐디의 버드독을 다음 루틴에 담음');
    await click(tip);
    ok(!(await stored(page)).golf.caddie, '같은 버튼에서 담기 취소');
    await click(tip);
    await click('.gfive-result [data-g="workout"]');
    await click('#view [data-routine]');
    ok(await page.locator('#sheetBody button[data-ex="birdDog"]').count() === 1, '5분 루틴에도 캐디가 추천한 버드독이 한 번 들어감');
    await click('#sheetBody [data-uncaddie]');
    ok(!(await stored(page)).golf.caddie && !await page.locator('#sheetBody [data-uncaddie]').count(), '루틴에서 직접 캐디 추천 취소');
    await clean(bad, '이어하기와 5타 도전', page);
  } catch (e) {
    ok(false, `${STEP}: ${first(e)}`);
    await clean(bad, STEP);
    await shot(page, '실패-' + STEP);
  } finally { await ctx.close(); }
}

/* ---------- G. 판정이 연속한 영상과 서로 다른 두 번의 실수 구별 ---------- */
async function flowG(browser, base) {
  const bad = [], ctx = await browser.newContext({ ...VIEW, serviceWorkers: 'block' });
  ctx.setDefaultTimeout(WAIT); await watch(ctx, base, bad);
  let page;
  try {
    STEP = 'G · 반복 오류와 다음 소개';
    await ctx.clock.install({ time: NOW });
    await ctx.clock.pauseAt(NOW);
    await ctx.addInitScript(fakeSpeech, VOICES);
    page = await ctx.newPage();
    await page.goto(base);
    await selectDevice(page);
    // 실제 카메라의 시작과 해제는 E에서 본다. 여기서는 브릿지의 두 번의 실수를 정해진 순서대로 보낸다.
    await page.evaluate(() => {
      window.Coach.open = ({ onState, onFrame }) => {
        setTimeout(() => onState('on'), 5);
        window.bridgeFrame = bad => onFrame({ ok: true, sig: 3, view: 'side', good: true, reps: 0, vt: 0, score: 70, rej: 0,
          errs: bad ? [window.Coach.E.arch] : [], faults: bad ? ['arch'] : [], msg: bad ? window.Coach.E.arch : '좋아요! 그대로' });
        return { setExercise() {}, setActive() {}, setZoom() {}, stop() {}, result: () => ({ form: 70, reps: 2, vt: 20, rej: 0 }) };
      };
    });
    await page.locator('#view [data-min="5"]').click();
    await page.locator('#workoutOptions > summary').click();
    await page.locator('#camQuick[aria-checked="false"]').click();
    await page.locator('#view [data-start]').click();
    await page.locator('#play #next').click();
    for (const fault of [true, false, true]) for (let i = 0; i < 9; i++) {
      await ctx.clock.runFor(100);
      await page.evaluate(f => window.bridgeFrame(f), fault);
    }
    // 세트별 '완료'와 '적당'을 눌러 나머지 운동을 마친다.
    for (let i = 0; i < 32 && !await page.locator('#play #home').count(); i++) {
      await page.locator('#play #pRate:not([hidden]) [data-rate="0"], #play #next:visible').first().click();
    }
    const h = (await stored(page)).history[0].holes[0];
    ok(h.id === 'bridge' && h.fault?.code === 'arch' && h.fault.n === 2 &&
      /2번.*갈비뼈를 내려요/s.test(await page.locator('.res .posture').textContent()), '반복한 허리 젖힘을 두 번으로 세고 결과에 교정 안내 표시');
    await page.locator('#play #home').click();
    await page.reload();
    await page.locator('#workoutOptions > summary').click();
    await page.locator('#camQuick[aria-checked="true"]').click();
    await page.locator('#view [data-start]').click();
    await page.locator('#play #pName').waitFor();
    await ctx.clock.runFor(500);
    const lines = await page.evaluate(() => window.__said.map(s => s.text));
    ok((await stored(page)).vox === DEVICE && lines.join(' ').split('갈비뼈를 내려요').length === 2, '다시 열어도 기기 음성 선택을 유지하고 같은 동작의 첫 소개에 짧은 교정을 한 번만 붙임');
    await clean(bad, '개인 맞춤 교정', page);
  } catch (e) {
    ok(false, `${STEP}: ${first(e)}`);
    await clean(bad, STEP);
    await shot(page, '실패-' + STEP);
  } finally { await ctx.close(); }
}

/* ---------- H. 작은 화면에서 빠른 시작 · 도감 · 투어 · 성장 기록 ---------- */
async function flowH(browser, base) {
  const bad = [], ctx = await browser.newContext({ ...VIEW, viewport: { width: 320, height: 568 }, colorScheme: 'dark', reducedMotion: 'reduce', serviceWorkers: 'block' });
  ctx.setDefaultTimeout(WAIT); await watch(ctx, base, bad);
  let page;
  const click = s => page.locator(s).click();
  const run = async () => ctx.clock.runFor(750);
  const golf = async sel => { await run(); await click('#golf ' + sel); };
  const avatar = () => page.locator('#heroAvatar').evaluate(c => c.toDataURL());
  try {
    STEP = 'H · 홈';
    await ctx.clock.install({ time: NOW }); await ctx.clock.pauseAt(NOW);
    page = await ctx.newPage(); await page.goto(base);
    await page.locator('#view [data-start]').waitFor();
    ok(await page.locator('#tabs [data-r]').count() === 4 && await startInView(page) && drawn((await figs(page, '#heroAvatar'))[0]), '320px 홈은 첫 화면에 캐릭터와 시작 버튼, 네 탭이 보임');
    const initial = await avatar();
    await click('#view .strip #preview0');
    ok(await page.locator('#sheetBody .lrn').isVisible(), '홈의 동작 그림을 누르면 바로 운동 안내가 열림');
    await click('#sheetBody [data-close]');
    STEP = 'H · 운동 도감';
    await click('#tabs [data-r="exercises"]');
    await page.locator('#exerciseQuery').waitFor();
    ok(await page.locator('.exercise-tile').count() === 28 && await page.locator('#exercise-pallof').count() === 1, '도감에는 밴드 동작을 포함한 28가지 운동이 그대로 있음');
    await fits(page, '운동 탭');
    await page.fill('#exerciseQuery', '둔근');
    await click('[data-goal="strength"]');
    await click('[data-favorite="bridge"]');
    await page.fill('#exerciseQuery', ''); await click('[data-goal="all"]'); await click('#savedOnly');
    ok(await page.locator('.exercise-tile').count() === 1 && await page.locator('#exercise-bridge').isVisible(), '부위와 목적을 함께 검색한 뒤 즐겨찾기만 모아 봄');
    await page.reload(); await click('#savedOnly');
    ok((await stored(page)).favorites.join() === 'bridge' && await page.locator('.exercise-tile').count() === 1, '새로 열어도 즐겨찾기 유지');
    STEP = 'H · 비교 시범';
    await click('#exercise-bridge'); await click('#sheet [data-compare]'); await click('#sheet [data-muscles]'); await run();
    const comparison = await figs(page, '#sheet .study-stage canvas');
    const visible = await page.locator('#sheet .study-stage').evaluate(stage => {
      const box = stage.closest('.sheet').getBoundingClientRect(), r = stage.getBoundingClientRect();
      return r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
    });
    ok(visible && comparison.length === 2 && comparison.every(drawn) && await page.locator('#sheet .muscle-label').isVisible(), '바른 자세와 흔한 실수 그림을 나란히 그리며 근육을 강조함');
    await fits(page, '자세 비교', ['#sheetBody']);
    await click('#sheet [data-lslow]'); await click('#sheet [data-freeze]'); await ctx.clock.runFor(100);
    await click('#sheet [data-freeze]');
    ok(await page.locator('#sheet [data-lslow][aria-checked="true"]').count() === 1 && await page.locator('#sheet [data-freeze]').textContent() === '재생', '동작 줄이기에서도 절반 속도로 직접 재생하고 정지할 수 있음');
    await click('#sheet [data-close]');
    STEP = 'H · 투어 옷장';
    await click('#tabs [data-r="tour"]');
    await golf('[data-g="gender"][data-v="m"]');
    await golf('[data-g="closet"]');
    await golf('[data-g="swatch"][data-k="shirt"][data-v="1"]');
    await fits(page, '옷장 미리 보기', ['#golf']);
    const coins = (await stored(page)).golf.coins;
    await golf('[data-g="wear"]');
    const applied = (await stored(page)).golf;
    ok(applied.look.shirt === 1 && applied.coins === coins, '무료 상의를 적용하고 코인을 그대로 둠');
    await golf('[data-g="home"]');
    for (const k of ['mountain', 'night']) {
      await golf('[data-g="course"][data-k="' + k + '"]');
      ok((await stored(page)).golf.course === k && await page.locator('.course[data-course="' + k + '"]').count() === 1, k + ' 코스 선택을 저장하고 표지를 바꿈');
    }
    await fits(page, '야간 코스', ['#golf']);
    await golf('[data-g="new"]'); await page.locator('#gStage').waitFor(); await run();
    ok((await stored(page)).golf.round.course === 'night' && drawn((await figs(page, '#gStage'))[0]), '선택한 야간 코스로 18홀 라운드 시작');
    await fits(page, '야간 홀', ['#golf']);
    await golf('.gbar [data-g="home"]'); await golf('[data-g="close"]');
    await click('#tabs [data-r="home"]'); await page.locator('#heroAvatar').waitFor();
    ok(initial !== await avatar() && drawn((await figs(page, '#heroAvatar'))[0]), '투어에서 적용한 상의를 홈 캐릭터에 반영함');
    STEP = 'H · 운동 옵션';
    const options = page.locator('#workoutOptions > summary');
    ok(await page.locator('#workoutOptions:not([open])').count() === 1 && (await options.innerText()).includes('보통') &&
      (await options.innerText()).includes('카메라 끔') && !await page.locator('#camQuick').isVisible(), '처음에는 운동 옵션이 접혀 있고 난이도와 카메라 상태만 보임');
    await options.press('Enter');
    await click('#workoutOptions button[data-lv="easy"]');
    ok(await page.locator('#workoutOptions[open] button[data-lv="easy"][aria-checked="true"]').isVisible() &&
      await page.locator('#camQuick').isVisible() && (await stored(page)).level === 'easy', '키보드로 옵션을 열고 난이도를 바꿔도 펼친 상태와 선택이 유지됨');
    await fits(page, '작은 화면에서 운동 옵션', ['#workoutOptions']);
    ok(await startInView(page), '운동 옵션을 펼쳐도 시작 버튼을 하단 탭이 가리지 않음');
    await options.click();
    ok((await options.innerText()).includes('이지') && !await page.locator('#camQuick').isVisible(), '접은 뒤에도 바꾼 난이도가 표시됨');
    STEP = 'H · 설정';
    await click('#settingsLink'); await page.locator('#settingsPanel').waitFor();
    ok(await page.evaluate(() => location.hash === '#settings' && document.activeElement.id === 'settingsPanel' &&
      !document.querySelector('#tabs [aria-current="page"], #growthGraph')), '설정 바로가기가 별도 설정 화면으로 초점을 이동함');
    ok(await page.locator('#accountOpen').isVisible() && await page.locator('#settingsPanel [data-plan]').isVisible() &&
      !await page.locator('#settingsPanel details[open], #birthYear:visible, #voxSel:visible, #wipe:visible').count(),
      '계정과 일정은 바로 열 수 있고, 출생 연도·목소리·기록 삭제는 접혀 있음');
    await fits(page, '작은 화면에서 설정', ['#settingsPanel']);
    await click('#settingsPanel [data-st="prefs"] > summary');
    ok(await page.locator('#birthYear').isVisible() && await page.locator('#swCam').isVisible() &&
      await page.locator('button[data-mode]:visible').count() === 2 && await page.locator('button[data-gender]:visible').count() === 2 &&
      !await page.locator('#voxSel').isVisible(), '운동 설정만 열어 동작 구성·출생 연도·성별·카메라를 확인함');
    await fits(page, '작은 화면에서 운동 설정', ['#settingsPanel']);
    await click('#swCam[aria-checked="false"]');
    await click('#settingsLink[aria-label="설정 닫기"]');
    await options.waitFor();
    const summary = await options.innerText();
    ok(summary.includes('이지') && summary.includes('카메라 켬') && !await page.locator('#camQuick').isVisible() &&
      await page.locator('#view [data-cam-check]').isVisible(), '홈에 돌아오면 난이도와 설정에서 켠 카메라가 접힌 줄에 함께 반영됨');
    STEP = 'H · 성장 기록';
    await click('#tabs [data-r="stats"]'); await page.locator('#growthGraph').waitFor();
    ok(!await page.locator('#settingsPanel, #birthYear, #voxSel').count(), '기록 탭에 설정 항목이 중복되지 않음');
    await click('[data-trend="minutes"]');
    ok((await page.locator('#growthGraph h2').textContent()).includes('운동 시간'), '성장 그래프 항목을 전환함');
    await click('[data-period="month"]'); await click('[data-muscle="abs"]');
    ok(await page.locator('[data-period="month"][aria-pressed="true"]').count() === 1 && (await page.locator('#muscleDetail h3').textContent()).includes('복부'), '근육 지도에서 이번 달 복부 기록을 확인함');
    await fits(page, '근육 지도');
    const days = page.locator('[data-log-date]'), detail = page.locator('#dayDetail'), prev = await detail.textContent();
    await page.locator('[data-log-date][aria-pressed="false"]').first().click();
    ok(await days.count() === 28 && prev !== await detail.textContent(), '4주 달력에서 날짜를 선택하면 세부 기록이 바뀜');
    await fits(page, '4주 달력'); await clean(bad, '운동 탭 · 코스 · 성장 기록', page);
  } catch (e) {
    ok(false, STEP + ' ' + first(e)); await clean(bad, STEP); await shot(page, '실패-' + STEP);
  } finally { await ctx.close(); }
}

(async () => {
  let dir = null, web = null, browser = null;
  // 어디선가 멈춰도 끝은 난다 (CI의 제한 시간보다 먼저, 어디서 멈췄는지 적고)
  setTimeout(() => { ok(false, '3분 안에 끝나지 않았어요 — 멈춘 자리: ' + STEP); try { if (dir) fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} process.exit(1); }, 180000).unref();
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
        await flowD(browser, web.base);
        await flowE(browser, web.base);
        await flowF(browser, web.base);
        await flowG(browser, web.base);
        await flowH(browser, web.base);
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

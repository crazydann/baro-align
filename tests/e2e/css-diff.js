// 꾸밈(style.css)을 정리해도 화면이 그대로인지 보는 손 도구: node tests/e2e/css-diff.js <옛 style.css> [--kill '<지금 style.css에서 지워 볼 글>']
//   배포 전 확인(pages.yml의 smoke 작업)에는 넣지 않는다: 꾸밈을 지우거나 합칠 때 손으로 돌린다 (처음 한 번: tests/e2e에서 pnpm install --frozen-lockfile)
//   한 화면에서 지금의 꾸밈으로 모든 요소(와 ::before · ::after)의 계산된 꾸밈을 속성 하나하나, 그리고 요소의 자리(상자)를 읽고,
//   그 자리에서 꾸밈만 옛 것으로 바꿔 다시 읽어 견준다. 화면(상태)마다 · 화면 크기마다 · 밝은/어두운 테마마다. 다른 것이 하나도 없어야 '모두 같음'이다.
//   지나는 화면: 처음 연 홈(예시) · 루틴 시트 · 운동 안내 · 새 동작 미리 익히기 / 쓰던 기록의 홈 · 기록 탭(접힌 줄을 모두 펼침 · 도감) · 도감의 운동 안내 · 주간 체크 · 설정 · 일정 ·
//     카메라 없이 하는 운동(준비 · 운동 · 휴식 · 반대쪽 준비 · 체감 · 결과) · 바로 투어 / 카메라로 하는 운동(크롬의 가짜 카메라: 익히기 · 기다림 · 운동 · 큰 숫자 칸과 인식 테두리를 바꿔 넣은 것 · 체감 · 결과)
//   --kill: 거꾸로 확인(이 도구가 정말 잡아내는가). 지금 꾸밈에서 그 글을 지운 것을 '옛 것' 자리에 놓는다 → 다른 것이 나와야 통과다
//   --probe '<선택자>;;<선택자>…': 지나는 화면마다 그 선택자에 걸리는 요소를 세어, 가장 많았던 수를 끝에 적는다 (지우려는 규칙이 정말 아무 데도 걸리지 않는지 볼 때)
//   보지 않는 것: 아이폰 사파리(크롬이 아는 문법을 사파리가 모를 때의 대비책은 여기서 드러나지 않는다), 자세가 인식된 카메라 화면(가짜 카메라에는 사람이 없다: 그 모양은 글을 바꿔 넣어 본다), 누르고 있는 동안(:active) · 가리킨 동안(:hover)의 꾸밈
// 환경 변수: SMOKE_CHROME · CHROME_BIN (smoke.js와 같다), CSSDIFF_SIZES='320x568,390x763,393x793' (기본), CSSDIFF_SRC 확인할 소스 폴더(기본: 이 저장소)
const { mockExperiment } = require('./pilot');
const fs = require('fs'), path = require('path'), http = require('http');
const SRC = path.resolve(process.env.CSSDIFF_SRC || path.join(__dirname, '..', '..')), argv = process.argv.slice(2), kill = argv.includes('--kill') ? argv[argv.indexOf('--kill') + 1] : null;
const probe = argv.includes('--probe') ? argv[argv.indexOf('--probe') + 1].split(';;').map(x => x.trim()).filter(Boolean) : [], hits = probe.map(() => 0);
const oldFile = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--kill' && argv[i - 1] !== '--probe');
const SIZES = (process.env.CSSDIFF_SIZES || '320x568,390x763,393x793').split(',').map(s => s.split('x').map(Number));
const NOW = new Date('2026-12-16T10:00:00+09:00'), KEY = 'baro.v1', ROOT = '/baro/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const serve = () => new Promise(done => { const srv = http.createServer((req, res) => {
  let p = '/'; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) {}
  const q = p.startsWith(ROOT) ? p.slice(ROOT.length - 1) : '', file = path.join(SRC, q.endsWith('/') ? q + 'index.html' : q);
  if (!q || !file.startsWith(SRC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end('없음'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(file).pipe(res);
}); srv.listen(0, '127.0.0.1', () => done({ srv, base: `http://127.0.0.1:${srv.address().port}${ROOT}` })); });
// 자세 인식 모델 대신: 아무도 보이지 않는다고 답하는 것 (15MB 모델을 싣지 않고 카메라 화면의 모양만 본다)
const MODEL = 'export const PoseLandmarker = { createFromOptions: async () => ({ detectForVideo: () => ({ landmarks: [] }) }) };';

/* ---------- 화면 안에서 도는 부분 ---------- */
// 꾸밈 파일의 <link>를 <style> 둘(지금 것 · 옛 것)로 바꿔 둔다: 켜고 끄는 것이 그 자리에서 바로 먹는다(파일을 다시 받지 않는다)
const SETUP = ([now, old]) => { const link = document.querySelector('link[rel="stylesheet"][href="style.css"]'), a = document.createElement('style'), b = document.createElement('style');
  a.textContent = now; b.textContent = old; link.replaceWith(a, b); window.__css = { a, b };
  // 글꼴은 꾸밈마다 따로 실린다: 옛 꾸밈을 한 번 켜서 그쪽 글꼴까지 실어 둔다(안 그러면 처음 견줄 때만 글자 폭이 다르게 나온다)
  const ready = () => { void document.body.offsetHeight; return document.fonts.ready; };
  a.sheet.disabled = true; return ready().then(() => { a.sheet.disabled = false; b.sheet.disabled = true; return ready(); }).then(() => null); };
// 읽고 → 바꾸고 → 읽고 → 되돌리고 → 견준다. 움직임(animation · transition)은 읽기 전에 끝 모습으로 보낸다(끝이 없는 것은 처음 모습에 세운다)
const COUNT = sels => sels.map(q => { try { return document.querySelectorAll(q).length; } catch (e) { return -1; } });
const COMPARE = () => { const { a, b } = window.__css;
  const calm = () => { for (const an of document.getAnimations()) { try { an.finish(); } catch (e) { try { an.pause(); an.currentTime = 0; } catch (e2) {} } } };
  const one = (el, pe) => { const cs = getComputedStyle(el, pe); if (pe && cs.content === 'none') return 'content:none;'; let s = ''; for (let i = 0; i < cs.length; i++) s += cs[i] + ':' + cs.getPropertyValue(cs[i]) + ';'; return s; };
  const els = () => [document.documentElement, ...document.body.querySelectorAll('*')];
  const read = () => { void document.body.offsetHeight; calm(); return els().map(el => { const r = el.getBoundingClientRect(); return [one(el), one(el, '::before'), one(el, '::after'), [r.x, r.y, r.width, r.height].map(v => v.toFixed(2)).join(',')]; }); };
  // 읽기 전에 한 번 바꿨다 되돌린다: 가로 화면에서 가운데로 모는 여백(margin:auto)의 계산된 값이, 처음 읽을 때는 0px로, 꾸밈을 갈아 끼운 뒤에는 쓰인 값(122px)으로 나왔다
  // (같은 파일끼리 견줘도 다르다고 나왔다). 두 번 다 '갈아 끼운 뒤'에 읽으면 같은 파일은 늘 같게 나온다
  const flip = old => { a.sheet.disabled = old; b.sheet.disabled = !old; void document.body.offsetHeight; };
  flip(true); flip(false); const A = read(); flip(true); const B = read(); flip(false); calm();
  const name = el => { const l = []; for (let e = el; e && e.nodeType === 1 && l.length < 4; e = e.parentElement) l.unshift(e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : '')); return l.join(' > '); };
  const what = (x, y) => { const p = x.split(';'), q = y.split(';'), d = []; for (let i = 0; i < Math.max(p.length, q.length) && d.length < 3; i++) if (p[i] !== q[i]) d.push(`${p[i]} → ${(q[i] || '').replace(/^[^:]*:/, '')}`); return d.join(' | '); };
  const all = els(), out = []; let n = 0;
  for (let i = 0; i < A.length; i++) for (let k = 0; k < 4; k++) if (A[i][k] !== B[i][k]) { n++; if (out.length < 6) out.push(`${name(all[i])}${['', '::before', '::after', ' 자리'][k]}: ${k === 3 ? A[i][k] + ' → ' + B[i][k] : what(A[i][k], B[i][k])}`); }
  return { n, out, els: A.length, props: A[0][0].split(';').length - 1 }; };

/* ---------- 화면을 지나며 견주기 ---------- */
let states = 0, diffs = 0, fail = 0; const lines = [], names = new Set();
async function walk(browser, base, css, w, h, scheme) {
  const tag = `${w}×${h} ${scheme === 'dark' ? '어두운' : '밝은'} 테마`, mineRaw = fs.readFileSync(path.join(__dirname, 'state-v70.json'), 'utf8').trim();
  const open = async (o = {}) => { // o.state 저장본(없으면 처음 연 앱) · o.cam 카메라 권한을 주고 모델을 바꿔치기
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block', permissions: o.cam ? ['camera'] : [],
      storageState: o.state ? { cookies: [], origins: [{ origin: new URL(base).origin, localStorage: [{ name: KEY, value: o.state }] }] } : undefined });
    ctx.setDefaultTimeout(20000); await ctx.clock.install({ time: NOW }); await ctx.clock.pauseAt(NOW);
    await mockExperiment(ctx);
    const page = await ctx.newPage();
    if (o.cam) await page.route('**/vendor/mediapipe/vision_bundle.mjs', r => r.fulfill({ contentType: 'text/javascript; charset=utf-8', body: MODEL }));
    await page.goto(base); await page.locator('#view [data-start]').waitFor(); await page.evaluate(SETUP, css);
    const frame = () => page.evaluate(() => new Promise(r => { const io = new IntersectionObserver(() => { io.disconnect(); r(null); }); io.observe(document.documentElement); }));
    const at = async name => { await frame(); await ctx.clock.runFor(50); const r = await page.evaluate(COMPARE); states++; diffs += r.n; names.add(name);
      if (probe.length) (await page.evaluate(COUNT, probe)).forEach((c, i) => { hits[i] = c < 0 ? -1 : Math.max(hits[i], c); });
      if (r.n) { lines.push(`✗ ${tag} · ${name}: 다른 것 ${r.n}개 (요소 ${r.els}개)`); for (const x of r.out) lines.push('     ' + x.slice(0, 300)); } return r; };
    const tap = sel => page.evaluate(s => { const el = document.querySelector(s); if (!el) throw new Error('없음: ' + s); el.click(); }, sel); // 화면을 내리지 않고 누른다
    const play = async (names, cam) => { // 운동 화면: 단계가 바뀔 때마다 1초 뒤의 화면을 견준다. names = 견줄 단계들
      const seen = new Set(), P = () => page.evaluate(() => { const q = s => document.querySelector(s), ring = q('#ring'), rate = q('#pRate'); return q('#play #home') ? 'done' : rate && !rate.hidden ? 'rate' : !ring ? '' : (q('#pPhase') || {}).textContent || ''; });
      for (let i = 0; i < 900 && seen.size < names.length; i++) { const t = await P(), k = names.find(n => !seen.has(n) && (n === t || (n === '운동' && /운동 중|바른/.test(t)) || (n === '준비' && /준비$|자리 잡으면|보고 준비/.test(t) && !/반대쪽/.test(t)) || (n === '반대쪽' && /반대쪽/.test(t)) || (n === '휴식' && /휴식/.test(t)) || (n === 'rate' && t === 'rate') || (n === 'done' && t === 'done')));
        if (k) { seen.add(k); if (k !== 'rate' && k !== 'done') await ctx.clock.runFor(1000); await at(`${cam ? '카메라로 하는' : '카메라 없이 하는'} 운동 · ${{ rate: '체감', done: '결과' }[k] || k}`); }
        if (t === 'done') break;
        if (cam && /자리 잡으면|자세를 잡으면/.test(t) && i % 3 === 2) await tap('#next'); // 가짜 카메라에는 사람이 없다: '바로 시작' · 다음 단계는 눌러서 넘긴다
        else await ctx.clock.fastForward(1000); }
      return [...seen]; };
    return { ctx, page, at, tap, play, frame };
  };
  // 1) 처음 연 앱(예시 기록)
  let T = await open();
  await T.at('처음 연 홈(예시)');
  await T.tap('#view [data-routine]'); await T.page.locator('#sheetBody [data-start]').waitFor(); await T.at('루틴 시트');
  await T.page.evaluate(() => { for (const d of document.querySelectorAll('#sheetBody details')) d.open = true; }); await T.at('루틴 시트(접힌 줄을 펼침)');
  await T.tap('#sheetBody .sitem'); await T.page.locator('#sheetBody .lrn').waitFor(); await T.at('루틴에서 연 운동 안내');
  await T.tap('#sheetBody [data-routine]'); await T.page.locator('#sheetBody [data-learn]').waitFor(); await T.tap('#sheetBody [data-learn]'); await T.page.locator('#sheetBody .lpos').waitFor(); await T.at('새 동작 미리 익히기');
  await T.ctx.close();
  // 2) 쓰던 기록(state-v70.json: smoke.js의 C와 같은 견본)
  T = await open({ state: mineRaw });
  await T.at('쓰던 기록의 홈');
  await T.tap('#tabs a[data-r="stats"]'); await T.page.locator('#view #libD').waitFor(); await T.at('기록 탭');
  await T.page.evaluate(() => { for (const d of document.querySelectorAll('#view details')) { d.open = true; } }); await T.page.locator('#libBody button[data-ex]').first().waitFor(); await T.at('기록 탭(접힌 줄을 모두 펼침 · 도감)');
  await T.tap('#libBody button[data-ex]'); await T.page.locator('#sheetBody .lrn').waitFor(); await T.at('도감의 운동 안내'); await T.tap('#sheetBody [data-close]');
  await T.tap('#view [data-check]'); await T.page.locator('#sheetBody #saveCheck').waitFor(); await T.at('주간 체크 시트'); await T.tap('#sheetBody [data-close]');
  await T.tap('#settingsLink'); await T.page.locator('#settingsPanel').waitFor(); await T.at('설정');
  for (const key of ['prefs', 'sound', 'mng']) {
    const row = '#settingsPanel [data-st="' + key + '"] > summary';
    await T.tap(row); await T.at('설정 · ' + key); await T.tap(row);
  }
  await T.tap('#view [data-plan]'); await T.page.locator('#sheetBody #planTime').waitFor(); await T.at('일정 시트'); await T.tap('#sheetBody [data-close]');
  await T.tap('#tabs a[data-r="home"]'); await T.page.locator('#view [data-min="5"]').waitFor(); await T.tap('#view [data-min="5"]');
  await T.tap('#workoutOptions > summary'); await T.at('홈 · 난이도와 카메라');
  if (await T.page.locator('#view #camQuick[aria-checked="true"]').count()) await T.tap('#view #camQuick');
  await T.tap('#view [data-start]'); await T.page.locator('#play #quit').waitFor();
  const off = await T.play(['준비', '운동', '휴식', '반대쪽', 'rate', 'done']);
  if (off.length < 6) { fail++; lines.push(`✗ ${tag} · 카메라 없이 하는 운동: 지나지 못한 단계가 있음 (지난 것: ${off.join(', ')})`); }
  await T.tap('#play #home'); await T.page.locator('#view [data-start]').waitFor(); await T.at('운동을 마친 뒤의 홈');
  await T.tap('#tabs a[data-r="stats"]'); await T.page.locator('#view [data-golf]').waitFor(); await T.tap('#view [data-golf]'); await T.page.locator('#golf [data-g]').first().waitFor(); await T.at('바로 투어');
  await T.ctx.close();
  // 3) 카메라로 하는 운동 (크롬의 가짜 카메라)
  T = await open({ state: mineRaw.replace('"cam":false', '"cam":true'), cam: true });
  await T.tap('#view [data-min="5"]'); await T.tap('#view [data-start]'); await T.page.locator('#play #quit').waitFor();
  let on = false; for (let i = 0; i < 40 && !on; i++) { await T.ctx.clock.runFor(250); on = await T.page.evaluate(() => { const c = document.querySelector('#camBox'), s = document.querySelector('#pStage'); return !!c && !c.hidden && s.classList.contains('camon'); }); }
  if (!on) { fail++; lines.push(`✗ ${tag} · 카메라로 하는 운동: 가짜 카메라가 켜지지 않아 보지 못함`); }
  else {
    await T.at('카메라로 하는 운동 · 켜진 직후');
    const cam = await T.play(['준비', '운동'], true);
    // 사람이 인식됐을 때의 모양은 글과 표시를 바꿔 넣어 본다: 큰 숫자 칸(횟수/목표 · 초 · 대기 · 반대쪽)과 인식 테두리(좋음 · 고칠 것 · 틀림)
    for (const [name, html, cls] of [['큰 숫자 12/15회 · 좋음', '<b>12<i>/15</i><u>회</u></b><small>인정 · 남은 3회</small>', 'rec-good'], ['큰 숫자 30초 · 고칠 것', '<b>30<u>초</u></b><small>인정 · 남은 15초</small>', 'rec-warn'], ['대기 · 틀림', '<b class="wait">대기</b><small>인식되면 시작</small>', 'rec-bad'], ['반대쪽 대기', '<em>반대쪽 · 왼쪽</em><b class="wait">대기</b>', 'rec-none']]) {
      await T.page.evaluate(([html, cls]) => { const b = document.querySelector('#pBig'), t = document.querySelector('#pTimer'), p = document.querySelector('#play'), f = document.querySelector('#pFb'), s = document.querySelector('#pSig'); b.hidden = false; b.innerHTML = html; b.className = 'bignum' + (cls === 'rec-good' ? ' ok' : cls === 'rec-bad' ? ' no' : ''); t.classList.add('bigon'); p.classList.remove('rec-good', 'rec-warn', 'rec-bad', 'rec-none'); p.classList.add(cls); f.hidden = false; f.className = 'fb' + (cls === 'rec-bad' ? ' bad' : cls === 'rec-warn' ? ' warn' : ''); f.textContent = '허리가 꺾였어요 · 갈비뼈를 내려요'; s.hidden = false; }, [html, cls]);
      const r = await T.page.evaluate(COMPARE); states++; diffs += r.n; names.add('카메라로 하는 운동 · ' + name); if (probe.length) (await T.page.evaluate(COUNT, probe)).forEach((c, i) => { hits[i] = c < 0 ? -1 : Math.max(hits[i], c); }); if (r.n) { lines.push(`✗ ${tag} · 카메라로 하는 운동 · ${name}: 다른 것 ${r.n}개`); for (const x of r.out) lines.push('     ' + x.slice(0, 300)); } }
    await T.tap('#skip'); for (let i = 0; i < 400; i++) { if (await T.page.evaluate(() => !!document.querySelector('#play #home'))) break; if (await T.page.evaluate(() => { const r = document.querySelector('#pRate'); return !!r && !r.hidden; }) && i % 2 === 0) { if (i < 4) await T.at('카메라로 하는 운동 · 체감'); await T.ctx.clock.fastForward(1000); } else await T.tap('#skip').catch(() => T.ctx.clock.fastForward(1000)); }
    await T.at('카메라로 하는 운동 · 결과');
    if (cam.length < 2) { fail++; lines.push(`✗ ${tag} · 카메라로 하는 운동: 지나지 못한 단계가 있음 (지난 것: ${cam.join(', ')})`); }
  }
  await T.ctx.close();
}

(async () => {
  const now = fs.readFileSync(path.join(SRC, 'style.css'), 'utf8');
  if (kill ? !now.includes(kill) : !oldFile || !fs.existsSync(oldFile)) { console.log(kill ? `지금 style.css에 그 글이 없어요: ${kill}` : '쓰는 법: node tests/e2e/css-diff.js <옛 style.css> [--kill \'<지워 볼 글>\']'); process.exit(2); }
  const old = kill ? now.replace(kill, '') : fs.readFileSync(oldFile, 'utf8');
  let chromium; try { ({ chromium } = require('playwright-core')); } catch (e) { console.log('playwright-core가 없어요 — tests/e2e에서 pnpm install --frozen-lockfile 을 먼저 돌려 주세요'); process.exit(2); }
  const E = process.env, args = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], ways = E.SMOKE_CHROME ? [{ executablePath: E.SMOKE_CHROME }] : (E.CHROME_BIN ? [{ executablePath: E.CHROME_BIN }] : []).concat([{ channel: 'chrome' }]);
  let browser = null; for (const o of ways) { try { browser = await chromium.launch(Object.assign({ headless: true, args }, o)); break; } catch (e) {} }
  if (!browser) { console.log('브라우저를 열지 못했어요 — SMOKE_CHROME에 크롬 실행 파일 경로를 주세요'); process.exit(2); }
  const web = await serve(), t0 = Date.now();
  console.log(`소스: ${SRC}\n견주는 것: 지금 style.css(${now.length}자) ↔ ${kill ? `거기서 "${kill.slice(0, 80)}"를 지운 것` : oldFile + `(${old.length}자)`}${now === old ? ' — 두 파일이 글자까지 같아요' : ''}\n브라우저: ${browser.version()}`);
  try { for (const [w, h] of SIZES) for (const scheme of ['light', 'dark']) { const s0 = states, d0 = diffs; try { await walk(browser, web.base, [now, old], w, h, scheme); } catch (e) { fail++; const m = String(e.message || e).replace(/\u001b\[[0-9;]*m/g, ''), wf = (m.match(/waiting for (.+)/) || [])[1]; lines.push(`✗ ${w}×${h} ${scheme}: 끝까지 지나지 못함 — ${m.split('\n')[0]}${wf ? ' (기다린 것: ' + wf + ')' : ''}`); }
    console.log(`${diffs === d0 ? 'ok  ' : 'DIFF'} ${w}×${h} ${scheme === 'dark' ? '어두운' : '밝은'} 테마: 화면 ${states - s0}가지, 다른 것 ${diffs - d0}개`); } }
  finally { await browser.close().catch(() => {}); web.srv.closeAllConnections(); await new Promise(r => web.srv.close(r)); }
  for (const l of lines.slice(0, 80)) console.log(l); if (lines.length > 80) console.log(`(… ${lines.length - 80}줄 더)`);
  console.log(`\n지난 화면 ${names.size}가지: ${[...names].join(' / ')}`);
  probe.forEach((q, i) => console.log(`선택자 ${q} → ${hits[i] < 0 ? '읽을 수 없는 선택자' : hits[i] ? '걸리는 요소가 있음(가장 많을 때 ' + hits[i] + '개)' : '어느 화면에서도 걸리지 않음'}`));
  console.log(`화면 ${states}가지를 견줌 · 다른 것 ${diffs}개${fail ? ` · 지나지 못한 곳 ${fail}군데` : ''} · 걸린 시간 ${((Date.now() - t0) / 1000).toFixed(0)}초`);
  const good = kill ? diffs > 0 && !fail : !diffs && !fail;
  console.log(kill ? (diffs > 0 ? '거꾸로 확인: 지운 것을 잡아냄' : '거꾸로 확인 실패: 지웠는데도 다른 것이 없어요(그 글은 어느 화면에도 쓰이지 않거나, 이 도구가 보지 못하는 것)') : !diffs && !fail ? '모두 같음' : '같지 않음');
  process.exit(good ? 0 : 1);
})();

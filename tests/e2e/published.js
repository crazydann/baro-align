// GitHub Pages 배포 후 실행
//   node tests/e2e/published.js
// 로컬 서버에서 실행
//   SMOKE_CHROME=/usr/bin/chromium node tests/e2e/published.js --local http://127.0.0.1:8000/
// 로그인하거나 기록을 보내지 않는다. 새 브라우저에서 배포 파일의 GET만 허용하고 계정 화면은 오프라인에서 연다.
'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const LIVE = 'https://crazydann.github.io/baro-align/';
const read = file => readFileSync(path.join(__dirname, '../..', file));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const message = e => String(e?.message ?? e).split('\n')[0];

function target(args) {
  if (!args.length) return LIVE;
  assert(args.length === 2 && args[0] === '--local', 'node tests/e2e/published.js [--local http://127.0.0.1:8000/]');
  const u = new URL(args[1]);
  assert(u.protocol === 'http:' && u.hostname === '127.0.0.1' && !u.username && !u.password && !u.search && !u.hash,
    '--local은 http://127.0.0.1 주소만 허용해요');
  if (!u.pathname.endsWith('/')) u.pathname += '/';
  return u.href;
}

// 지금 배포한 커밋에서만 파일 목록과 지문을 읽는다. 응답 본문을 코드로 평가하지 않는다.
function expected() {
  const sw = read('sw.js');
  const value = key => JSON.parse(sw.toString().match(new RegExp('const ' + key + ' = ([^;]+);'))[1].replaceAll("'", '"'));
  const sets = [[value('V'), value('SHELL')], [value('AIV'), value('AI')]];
  const entries = sets.flatMap(([cache, files]) => files.map(file => ({
    cache, file, hash: sha(read(file === './' ? 'index.html' : file))
  })));
  return { worker: sha(sw), entries };
}

async function launch() {
  const { SMOKE_CHROME, CHROME_BIN } = process.env;
  const browsers = SMOKE_CHROME ? [SMOKE_CHROME] : [CHROME_BIN].filter(Boolean).concat('');
  for (const exe of browsers) {
    try {
      return await chromium.launch({ headless: true, timeout: 30000, ...(exe ? { executablePath: exe } : { channel: 'chrome' }) });
    } catch (e) {
      if (SMOKE_CHROME || !exe) throw e;
      console.warn('CHROME_BIN 실행 실패, 설치된 Chrome으로 다시 시도합니다.', message(e));
    }
  }
}

// 새 주소와 실제 등록 주소 모두에서 같은 서비스 워커가 보일 때만 설치한다.
async function probe(base, hash, end) {
  for (const file of ['sw.js?qa=' + Date.now(), 'sw.js']) {
    const signal = AbortSignal.timeout(Math.max(0, Math.min(12000, end - Date.now())));
    const r = await fetch(base + file, { redirect: 'error', cache: 'no-store', signal });
    assert(r.ok, file + ' HTTP ' + r.status);
    const got = sha(Buffer.from(await r.arrayBuffer()));
    assert.equal(got, hash, file + ' SHA-256 불일치 ' + got + ' (기대값 ' + hash + ')');
  }
}

async function install(browser, base, entries, end) {
  const context = await browser.newContext({
    viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true,
    locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'allow'
  });
  const errors = [];
  const timer = setTimeout(() => context.close({ reason: '배포 대기 3분 초과' }).catch(() => {}), end - Date.now());
  try {
    const allowed = new Set(entries.map(e => new URL(e.file, base).href).concat(base + 'sw.js'));
    await context.route('**/*', route => {
      const r = route.request();
      if (r.method() === 'GET' && allowed.has(r.url()) && r.url().startsWith(base)) return route.continue();
      errors.push('배포 목록 밖의 요청을 차단함 ' + r.method() + ' ' + new URL(r.url()).pathname);
      return route.abort();
    });
    context.on('weberror', e => errors.push(message(e.error())));
    context.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    context.on('response', r => { if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + new URL(r.url()).pathname); });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const home = await page.goto(base, { timeout: 30000 });
    assert.equal(sha(await home.body()), entries.find(e => e.file === './').hash, '홈 HTML이 아직 이전 버전이에요');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 45000 });
    const result = await page.evaluate(async list => {
      const sw = await navigator.serviceWorker.ready;
      const deadline = performance.now() + 45000;
      // 카메라 모델은 설치된 다음에 따로 저장된다. 받은 파일은 한 번씩만 읽고 빠진 파일만 기다린다.
      const missing = new Set(list), wrong = [];
      do {
        for (const entry of missing) {
          const r = await caches.match(entry.file, { cacheName: entry.cache });
          if (!r) continue;
          missing.delete(entry);
          const bytes = await crypto.subtle.digest('SHA-256', await r.arrayBuffer());
          const hash = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
          if (!r.ok || hash !== entry.hash) wrong.push(entry.file + ' ' + hash);
        }
        if (!missing.size || wrong.length) break;
        await new Promise(resolve => setTimeout(resolve, 500));
      } while (performance.now() < deadline);
      return { scope: sw.scope, script: navigator.serviceWorker.controller.scriptURL,
        missing: [...missing].map(e => e.file), wrong, caches: await caches.keys() };
    }, entries);
    assert.equal(result.scope, base);
    assert.equal(result.script, base + 'sw.js');
    assert(!result.wrong.length, '저장본 SHA-256 불일치 ' + result.wrong.join(', '));
    assert(!result.missing.length, '저장본 누락 ' + result.missing.join(', '));
    console.log('ok  ' + result.caches.join(', ') + ' · sw.js와 저장한 파일 ' + entries.length + '개의 SHA-256이 모두 일치함');
    return { context, page, errors };
  } catch (e) {
    await context.close();
    throw new Error([message(e), ...errors].join(' / '));
  } finally { clearTimeout(timer); }
}

// Pages의 파일별 배포 시차만 재시도한다. 파일이 모두 맞으면 이후 화면 오류는 즉시 실패로 처리한다.
async function waitForPublish(browser, base) {
  const { worker, entries } = expected();
  const end = Date.now() + 180000;
  let last;
  do {
    try {
      await probe(base, worker, end);
      return await install(browser, base, entries, end);
    } catch (e) {
      last = e;
      console.warn('배포 대기 중', message(e));
      await sleep(Math.max(0, Math.min(10000, end - Date.now())));
    }
  } while (Date.now() < end);
  throw last;
}

async function fits(page, where, selectors) {
  const bad = await page.evaluate(async selectors => {
    await document.fonts.ready;
    const bad = [];
    if (innerWidth !== 320 || document.documentElement.scrollWidth > 320) bad.push('문서');
    for (const s of selectors) {
      const el = document.querySelector(s), box = el?.getBoundingClientRect();
      if (!box?.width || box.left < -0.5 || box.right > 320.5 || el.scrollWidth > el.clientWidth + 1) bad.push(s);
    }
    return bad;
  }, selectors);
  assert(!bad.length, where + ' 가로 폭 또는 표시 오류 ' + bad.join(', '));
}

async function offline({ context, page, errors }, base) {
  await context.setOffline(true);
  const reload = await page.reload();
  assert(reload.fromServiceWorker() && !(await page.evaluate(() => navigator.onLine)), '오프라인으로 다시 열기 실패');
  const manifest = await page.locator('link[rel="manifest"]').evaluate(el => el.href);
  assert.equal(manifest, base + 'manifest.webmanifest');
  const app = await page.evaluate(async url => (await fetch(url)).json(), manifest);
  const start = new URL(app.start_url, manifest).href;
  assert.equal(new URL(app.scope, manifest).href, base);
  assert.equal(app.display, 'standalone');
  assert.equal(start, base + 'index.html#home');
  for (const size of [192, 512]) {
    const icon = app.icons.find(i => i.sizes === size + 'x' + size);
    assert(icon && new URL(icon.src, manifest).href.startsWith(base), '설치 아이콘 누락 ' + size);
    const dimensions = await page.evaluate(async src => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, new URL(icon.src, manifest).href);
    assert.deepEqual(dimensions, [size, size]);
  }
  assert((await page.goto(start)).fromServiceWorker(), '앱 시작 주소를 오프라인에서 열 수 없어요');
  await page.locator('#view [data-start]').click({ trial: true });
  await fits(page, '앱 시작 화면', ['#view', '#tabs']);
  console.log('ok  오프라인 새로고침 · standalone 설치 정보와 아이콘, 시작 주소 · 비회원 홈');

  await page.locator('#settingsLink').click();
  await page.locator('#voxD').filter({ hasText: '오프라인', hasNotText: '준비 중' }).waitFor();
  assert.equal(await page.locator('#voxSel').inputValue(), '');
  await page.locator('button#accountOpen').waitFor();
  assert.match(await page.locator('#accountDetail').textContent(), /비회원/);
  await fits(page, '설정', ['#settingsPanel', '#accountOpen']);
  await page.locator('#accountOpen').click();
  await page.locator('#sheet #accountPanel #accountTitle').waitFor();
  await fits(page, '계정', ['#sheetBody', '#accountPanel']);
  await page.locator('#sheetBody > button.close[data-close]').click();
  await page.locator('#sheet').waitFor({ state: 'hidden' });
  assert.match(await page.locator('#accountDetail').textContent(), /비회원/);
  assert(!(await page.locator('#warn').isVisible()), '앱에 경고가 표시됐어요');
  assert(!errors.length, errors.join(' / '));
  console.log('ok  320×568에서 바로 코치 오프라인 준비 완료 · 설정과 계정 화면에 가로 넘침 없음');
}

(async () => {
  const base = target(process.argv.slice(2));
  console.log('배포 확인', base);
  const browser = await launch();
  try {
    const site = await waitForPublish(browser, base);
    await offline(site, base);
  } finally { await browser.close(); }
})().catch(e => { console.error('FAIL', e); process.exitCode = 1; });

setTimeout(() => { console.error('FAIL 배포 확인이 5분을 넘겼어요'); process.exit(1); }, 300000).unref();

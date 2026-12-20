// GitHub Pages 배포 후 실행
//   node tests/e2e/published.js
// 로컬 서버에서 실행
//   SMOKE_CHROME=/usr/bin/chromium node tests/e2e/published.js --local http://127.0.0.1:8000/
// 로그인하거나 기록을 보내지 않는다. 공개 사이트 검사에서만 Firebase 승인 도메인을 한 번 조회한다.
'use strict';
const assert = require('node:assert/strict');
const { acceptPilot, mockPilot, mockExperiment, checkFirstNotice } = require('./pilot');
const { createHash } = require('node:crypto');
const { readFileSync, mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const LIVE = 'https://crazydann.github.io/baro-align/';
const read = file => readFileSync(path.join(__dirname, '../..', file));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const message = e => String(e?.message ?? e).split('\n')[0];

// v8.27부터 처음 방문한 비회원의 참여 안내 단계는 결정 전에도 익명으로 집계한다.
// 공개 사이트 검사에서도 운영 프로젝트로 보내지 않고 이 브라우저에서 받아 형식만 확인한다.
const ENDPOINT = 'https://api2.amplitude.com/2/httpapi';
const NOTICE = new Set(JSON.parse(read('analytics/events.json')).automatic.notice.map(e => e.name));
const APP_VERSION = JSON.parse(read('analytics/properties.json')).protocol.app_version;

// 사용자 ID 없이 안내 화면의 익명 범위로 보낸 묶음만 받는다.
function anonymousNotice(events) {
  return Array.isArray(events) && events.length > 0 && events.every(e => NOTICE.has(e.event_type) &&
    e.user_id === undefined && e.app_version === APP_VERSION && e.event_properties?.screen_id === 'pilot_notice' &&
    e.event_properties.identity_scope === 'anonymous' && e.event_properties.visitor_type === 'anonymous');
}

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

async function launch(dir) {
  const { SMOKE_CHROME, CHROME_BIN } = process.env;
  const browsers = SMOKE_CHROME ? [SMOKE_CHROME] : [CHROME_BIN].filter(Boolean).concat('');
  for (const exe of browsers) {
    try {
      const opts = { headless: true, timeout: 30000, ...(exe ? { executablePath: exe } : { channel: 'chrome' }) };
      if (!dir) return await chromium.launch(opts);
      return await chromium.launchPersistentContext(path.join(dir, 'profile'), {
        ...opts, viewport: null, args: ['--no-first-run', '--no-default-browser-check'],
        env: { ...process.env, HOME: dir, XDG_CONFIG_HOME: path.join(dir, 'config'),
          XDG_DATA_HOME: path.join(dir, 'data'), XDG_CACHE_HOME: path.join(dir, 'cache'),
          XDG_STATE_HOME: path.join(dir, 'state'), XDG_RUNTIME_DIR: dir }
      });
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

async function guestOnly(context, base, entries, errors, notices = []) {
  const allowed = new Set(entries.map(e => new URL(e.file, base).href).concat(base + 'sw.js'));
  const cors = { 'Access-Control-Allow-Origin': new URL(base).origin, 'Access-Control-Allow-Headers': '*' };
  await context.route('**/*', route => {
    const r = route.request();
    if (r.method() === 'GET' && allowed.has(r.url()) && r.url().startsWith(base)) return route.continue();
    if (r.url() === ENDPOINT && r.method() === 'OPTIONS') return route.fulfill({ headers: cors, status: 204 });
    if (r.url() === ENDPOINT && r.method() === 'POST') {
      let events;
      try { events = r.postDataJSON()?.events; } catch {}
      if (anonymousNotice(events)) {
        notices.push(...events);
        return route.fulfill({ headers: cors, json: { code: 200, events_ingested: events.length } });
      }
    }
    errors.push('배포 목록 밖의 요청을 차단함 ' + r.method() + ' ' + new URL(r.url()).pathname);
    return route.abort();
  });
  await mockExperiment(context);
  context.on('weberror', e => errors.push(message(e.error())));
  context.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  context.on('response', r => { if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + new URL(r.url()).pathname); });
}

async function install(browser, base, entries, end) {
  const context = await browser.newContext({
    viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true,
    locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'allow'
  });
  const errors = [], notices = [];
  const timer = setTimeout(() => context.close({ reason: '배포 대기 3분 초과' }).catch(() => {}), end - Date.now());
  try {
    await guestOnly(context, base, entries, errors, notices);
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
    return { context, page, errors, notices };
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

// 첫 게스트가 누르기 전에 한 화면이 열려야 한다. 초안만 바꾸고 전송 동의는 하지 않는다.
async function reviewGuestConsent(page, notices) {
  const dialog = page.locator('#consent-center[open]');
  const all = dialog.locator('[data-choice=all]');
  const accept = dialog.locator('[data-consent=accept]');
  const terms = dialog.locator('[data-consent=terms]');
  const decline = dialog.locator('[data-consent=decline]');
  await checkFirstNotice(page);
  await fits(page, '비회원 시범 서비스 참여', ['#consent-center']);
  assert.equal(await dialog.locator('input:checked').count(), 0);
  assert.match(await dialog.innerText(), /시범 서비스/);
  assert.match(await dialog.innerText(), /가상 광고·팝업 반응 테스트/);
  assert.match(await dialog.innerText(), /실제 구매나 마케팅 수신 신청은 없어요/);
  assert.match(await dialog.innerText(), /미국/);
  assert.match(await dialog.innerText(), /30일/);
  assert(await accept.isDisabled() && await decline.isEnabled());
  await page.keyboard.press('Escape');
  assert(await dialog.isVisible());
  await all.tap();
  assert(await terms.isChecked() && await accept.isDisabled());
  assert(!await dialog.locator('[data-consent=age]').isChecked());
  assert(!await dialog.locator('[data-consent=overseas]').isChecked());
  await dialog.locator('[data-consent=overseas]').tap();
  assert(await accept.isDisabled());
  await dialog.locator('[data-consent=age]').tap();
  assert(await accept.isEnabled());
  await terms.tap();
  assert(await accept.isDisabled());
  await decline.tap();
  const back = dialog.locator('[data-consent=back]');
  await back.waitFor();
  await page.keyboard.press('Escape');
  assert(await back.isVisible());
  // 결정 전 단계만 익명으로 받았는지 확인한다. 거절한 브라우저의 안내는 다시 집계하지 않는다.
  const clicks = () => notices.filter(e => e.event_type === 'pilot_notice_clicked')
    .sort((a, b) => a.event_id - b.event_id).map(e => e.event_properties.notice_target);
  for (let n = 0; n < 100 && (clicks().length < 5 || !notices.some(e => e.event_type === 'pilot_notice_decided')); n++) await sleep(50);
  assert.deepEqual(clicks(), ['all', 'overseas', 'age', 'terms', 'decline']);
  const types = new Set(notices.map(e => e.event_type));
  for (const name of ['pilot_notice_viewed', '[Amplitude] Page Viewed', 'pilot_notice_choice_changed', 'pilot_notice_decided']) {
    assert(types.has(name), '공개 사이트의 익명 안내 이벤트 누락 ' + name);
  }
  assert.deepEqual(notices.filter(e => e.event_type === 'pilot_notice_decided').map(e => e.event_properties.decision), ['declined']);
  const counted = notices.length;
  await page.reload();
  await all.waitFor();
  assert.equal(await dialog.locator('input:checked').count(), 0);
  await sleep(1000);
  assert.equal(notices.length, counted, '거절한 브라우저의 안내를 다시 집계했어요');
  console.log('ok  시범 서비스 참여 거절 시 진입 차단 · 다시 방문하면 새 안내 · 결정 전 안내 ' + counted + '건 익명 수신, 거절 후 중단');
}

async function accountPreview({ page, notices }, base) {
  const firebase = await page.evaluate(() => window.BaroConfig.firebase);
  assert.equal(firebase.projectId, 'golfer-maker-mvp');
  assert.equal(firebase.authDomain, 'golfer-maker-mvp.firebaseapp.com');
  assert.equal(firebase.appId, '1:653777966785:web:2a48cabbdcf7a8b455a640');
  assert.ok(/^AIza[\w-]{35}$/.test(firebase.apiKey), '웹 앱 API 키 형식을 확인하세요');

  if (base !== LIVE) {
    assert(!await page.locator('#consent-center').isVisible());
    return previewForms(page);
  }
  await reviewGuestConsent(page, notices);
  const endpoint = new URL('https://identitytoolkit.googleapis.com/v1/projects');
  endpoint.searchParams.set('key', firebase.apiKey);
  await page.route(endpoint.href, route => {
    if (route.request().method() === 'GET') return route.continue();
    return route.abort();
  }, { times: 1 });
  const result = await page.evaluate(async url => {
    const response = await fetch(url, { credentials: 'omit', cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(15000) });
    if (!response.ok) return { status: response.status };
    const info = await response.json();
    return { status: response.status, project: String(info.projectId),
      authorized: info.authorizedDomains?.includes(location.hostname) };
  }, endpoint.href);
  assert.equal(result.status, 200, 'Firebase 프로젝트 설정 조회 실패 (HTTP ' + result.status + ')');
  assert.ok([firebase.projectId, '653777966785'].includes(result.project), '공통 Firebase 프로젝트 불일치');
  assert.equal(result.authorized, true, 'Firebase 승인 도메인에서 crazydann.github.io를 확인하세요');
  console.log('ok  Firebase에서 공통 프로젝트 및 공개 로그인 도메인 확인');
}

async function previewForms(page) {
  // 운영 SDK를 초기화한 화면만 확인한다. 가입, 로그인, 메일 발송은 실행하지 않는다.
  await page.locator('#settingsLink').click();
  await page.locator('#accountOpen').click();
  await page.locator('#baroGoogle:enabled').waitFor();
  await page.locator('#baroLogin:enabled').waitFor();
  await fits(page, '로그인', ['#baroGoogle', '#baroForm', '#baroLogin']);
  await page.locator('#baroSignup').click();
  await page.locator('#baroCreate:enabled').waitFor();
  await page.locator('#baroBack').click();
  await page.locator('#baroForgot').click();
  await page.locator('#baroSendReset:enabled').waitFor();
  await page.locator('#accountPanel [data-close]').click();
  await page.locator('#sheet').waitFor({ state: 'hidden' });
  console.log('ok  바로 전용 Firebase 웹 앱 · Google 및 이메일 로그인, 가입, 비밀번호 재설정 화면');
}

// 공개 사이트에서는 참여하지 않는다. 지문이 일치한 파일로 별도 로컬 프로필에서 로그인 화면을 확인한다.
async function previewIsolated(browser) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 320, height: 568 },
    isMobile: true, hasTouch: true, locale: 'ko-KR' });
  try {
    const files = new Map(expected().entries.map(e => [new URL(e.file, LIVE).href, e.file]));
    const errors = [];
    context.on('weberror', e => errors.push(message(e.error())));
    await context.route('**/*', route => {
      const request = route.request(), file = files.get(request.url());
      if (file && request.method() === 'GET') {
        return route.fulfill({ path: path.resolve(__dirname, '../..', file === './' ? 'index.html' : file) });
      }
      errors.push('외부 요청 차단 ' + new URL(request.url()).pathname);
      return route.abort();
    });
    await mockPilot(context);
    const page = await context.newPage();
    await page.goto(LIVE);
    await acceptPilot(page);
    await previewForms(page);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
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
  // 설치 캐시와 오프라인 전용 프로필만 사용하고 이 세션은 다시 연결하지 않는다.
  if (base === LIVE) await acceptPilot(page);
  await page.locator('#view [data-start]').click({ trial: true });
  await fits(page, '앱 시작 화면', ['#view', '#tabs']);
  console.log('ok  오프라인 새로고침 · standalone 설치 정보와 아이콘, 시작 주소 · 비회원 홈');

  await page.locator('#settingsLink').click();
  await page.locator('#settingsPanel').waitFor();
  assert.equal(new URL(page.url()).hash, '#settings');
  assert.equal(await page.locator('#settingsPanel details[open]').count(), 0);
  await fits(page, '설정', ['#settingsPanel', '#accountOpen', '[data-st="prefs"] > summary', '[data-st="sound"] > summary']);
  await page.locator('#settingsPanel [data-st="sound"] > summary').click();
  await page.locator('#voxD').filter({ hasText: '오프라인', hasNotText: '준비 중' }).waitFor();
  assert.equal(await page.locator('#voxSel').inputValue(), '');
  await page.locator('button#accountOpen').waitFor();
  assert.match(await page.locator('#accountDetail').textContent(), /비회원/);
  await fits(page, '소리 설정', ['#settingsPanel', '#voxD', '#voxTry']);
  await page.locator('#accountOpen').click();
  await page.locator('#sheet #accountPanel #accountTitle').waitFor();
  await page.locator('#baroGoogle:disabled').waitFor();
  await page.locator('#baroLogin:disabled').waitFor();
  await fits(page, '계정', ['#sheetBody', '#accountPanel']);
  await page.locator('#sheetBody > button.close[data-close]').click();
  await page.locator('#sheet').waitFor({ state: 'hidden' });
  assert.match(await page.locator('#accountDetail').textContent(), /비회원/);
  assert(!(await page.locator('#warn').isVisible()), '앱에 경고가 표시됐어요');
  assert(!errors.length, errors.join(' / '));
  console.log('ok  320×568에서 바로 코치 오프라인 준비 완료 · 설정과 계정 화면에 가로 넘침 없음');
}

// Chrome의 PWA 설치는 일반 프로필이 필요하다. 앱과 바로가기 모두 이 실행 전용 임시 홈에 격리한다.
async function standalone(base) {
  const dir = mkdtempSync(path.join(tmpdir(), 'baro-pwa-'));
  const manifestId = base + 'index.html', errors = [];
  let context;
  try {
    context = await launch(dir);
    context.setDefaultTimeout(15000);
    await guestOnly(context, base, expected().entries, errors);
    const page = context.pages()[0];
    await page.goto(base, { timeout: 30000 });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 45000 });
    // 온라인에서는 참여하지 않는다. 설치 후 오프라인에서만 격리된 테스트 기기의 설정을 변경한다.
    if (base === LIVE) {
      await page.locator('#consent-center[open] [data-consent=decline]').click();
      await page.locator('#consent-center[open] [data-consent=back]').waitFor();
    }
    const cdp = await context.newCDPSession(page);
    await cdp.send('PWA.install', { manifestId, installUrlOrBundleUrl: base });
    try {
      await cdp.send('PWA.changeAppUserSettings', { manifestId, displayMode: 'standalone' });
      if (base === LIVE) {
        await context.setOffline(true);
        await page.waitForFunction(() => !navigator.onLine);
        await page.locator('#consent-center[open] [data-consent=back]').click();
        await acceptPilot(page);
      }
      await page.locator('#settingsLink').click();
      await page.locator('#settingsPanel [data-st="prefs"] > summary').click();
      await page.locator('#birthYear').fill('1994');
      await page.locator('#birthYear').blur();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('baro.v1'))?.profile.birth === 1994);
      await context.setOffline(true);
      const [app] = await Promise.all([context.waitForEvent('page'), cdp.send('PWA.launch', { manifestId })]);
      await app.locator('#view [data-start]').waitFor();
      assert.equal(await app.evaluate(() => navigator.onLine), false);
      assert(!await app.locator('#consent-center').isVisible());
      assert(await app.evaluate(() => matchMedia('(display-mode: standalone)').matches), 'PWA가 독립 창으로 열리지 않았어요');
      await app.setViewportSize({ width: 320, height: 568 });
      await app.locator('#settingsLink').click();
      await app.locator('#settingsPanel [data-st="prefs"] > summary').click();
      await fits(app, '설치한 앱의 운동 설정', ['#settingsPanel', '#birthYear']);
      assert.equal(await app.locator('#birthYear').inputValue(), '1994');
      await app.locator('#accountOpen').click();
      await app.locator('#baroLogin:disabled').waitFor();
      await fits(app, '설치한 앱의 계정', ['#sheetBody', '#accountPanel']);
      assert(!errors.length, errors.join(' / '));
    } finally { await cdp.send('PWA.uninstall', { manifestId }); }
  } finally {
    try { await context?.close(); }
    finally { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); }
  }
  console.log('ok  Chrome에 PWA 설치 · 오프라인 독립 창 실행 · 비회원 설정 유지 · 설치 제거');
}

(async () => {
  const base = target(process.argv.slice(2));
  console.log('배포 확인', base);
  const browser = await launch();
  try {
    const site = await waitForPublish(browser, base);
    await accountPreview(site, base);
    await offline(site, base);
    if (base === LIVE) await previewIsolated(browser);
  } finally { await browser.close(); }
  await standalone(base);
})().catch(e => {
  if (process.env.GITHUB_ACTIONS) console.error('::error::' + message(e).replace(/AIza[\w-]{35}/g, '[web key]').slice(0, 300));
  console.error('FAIL', e);
  process.exitCode = 1;
});

setTimeout(() => { console.error('FAIL 배포 확인이 5분을 넘겼어요'); process.exit(1); }, 300000).unref();

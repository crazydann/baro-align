// SMOKE_CHROME=/usr/bin/chromium node tests/e2e/weekly.js
// 합성 운동과 로컬 수신기로 앱의 운동일 기준, 주간 목표 변경, 노출·보호를 확인한다.
'use strict';
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const path = require('node:path');
const { chromium, webkit } = require('playwright-core');
const { acceptPilot, mockPilot } = require('./pilot');
const base = 'https://crazydann.github.io/baro-align/', root = path.resolve(__dirname, '../..');

async function run(browser) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', isMobile: true, hasTouch: true, locale: 'ko-KR',
    timezoneId: 'Asia/Seoul', viewport: { width: 320, height: 568 }, reducedMotion: 'reduce', colorScheme: 'dark' });
  const errors = [], events = [];
  ctx.on('weberror', e => errors.push(e.error().message));
  await ctx.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(base)) {
      const file = path.resolve(root, new URL(url).pathname.slice('/baro-align/'.length) || 'index.html');
      if (file.startsWith(root + path.sep)) return route.fulfill({ path: file });
    }
    errors.push('Unexpected request ' + new URL(url).pathname);
    return route.abort();
  });
  await mockPilot(ctx, events);
  const page = await ctx.newPage();
  page.setDefaultTimeout(9000);
  const count = () => events.filter(e => e.event_type === 'weekly_recap_viewed').length;
  const weeklyViews = async n => {
    // The title can be tappable even when the text below it is behind the tab
    // bar. Only the intro counts as a view. Read it before waiting for a hit.
    const intro = page.locator('#weeklyRecap[open] #recapIntro');
    await intro.waitFor({ state: 'visible' });
    await intro.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    for (let i = 0; i < 100 && count() < n; i++) await delay(30);
    assert.equal(count(), n, 'weekly recap exposure count');
  };
  const tap = sel => page.locator(sel).first().tap();
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('baro.v1')));
  const fits = () => page.locator('#weeklyRecap').evaluate(el => el.scrollWidth <= el.clientWidth &&
    [...el.querySelectorAll('button')].every(b => b.scrollWidth <= b.clientWidth && b.offsetHeight >= 44));
  await page.clock.setFixedTime(new Date('2026-12-16T10:00:00+09:00'));
  await page.goto(base);
  await acceptPilot(page);
  await tap('#tabs [data-r=stats]');
  await page.locator('#growthGraph').waitFor();
  assert.equal(await page.locator('#weeklyRecap').count(), 0);
  await tap('#demoClear');
  await tap('#weeklyToggle');
  await page.locator('#weeklyRecap[open]').waitFor();
  assert.match(await page.innerText('#recapIntro'), /다음 월요일/);
  assert.deepEqual((await read()).weekGoals, [{ from: '2026-12-14', goal: 3 }]);
  await weeklyViews(1);
  // This is a Playwright touchscreen tap in both Chromium and mobile WebKit.
  // A compatibility mouse click must not create a second row or change its type.
  const statsTaps = () => events.filter(e => e.event_type === 'ui_clicked' &&
    e.event_properties.action_id === 'route:stats');
  for (let i = 0; i < 100 && !statsTaps().length; i++) await delay(30);
  assert.deepEqual(statsTaps().map(e => e.event_properties.click_method), ['touch']);
  console.log('ok   예시 기록 제외 · 초기 안내와 첫 목표 저장');

  await page.evaluate(() => {
    const s = SC.fresh();
    const exercise = (date, extra = {}) => ({ date, t: Date.parse(date + 'T09:00:00+09:00'), min: 5, dur: 120,
      holes: [{ id: 'bridge', sets: 1, sec: 60, d: 0 }], ...extra });
    s.history = [exercise('2026-11-04'), exercise('2026-11-16', { dur: 3 }), exercise('2026-11-25'),
      exercise('2026-11-25', { t: 7 }), exercise('2026-11-28', { partial: true }),
      exercise('2026-12-03'), exercise('2026-12-08'), exercise('2026-12-12'), exercise('2026-12-14')];
    s.weekGoals = [{ from: '2026-11-09', goal: 3 }, { from: '2026-11-23', goal: 2 }];
    s.plan.days = [1, 3];
    localStorage.setItem('baro.v1', JSON.stringify(s));
  });
  await page.reload();
  await page.locator('#weeklyToggle').waitFor();
  assert.equal(count(), 1);
  assert.equal(await page.locator('#weeklyRecap.amp-private').count(), 1);
  assert.match(await page.innerText('#weeklyToggle'), /2\/5주 달성/);
  await tap('#weeklyToggle');
  await weeklyViews(2);
  assert.match(await page.innerText('#recapIntro'), /다시 채운 적이 2번/);
  assert.equal(await page.locator('[data-recap-week]').count(), 8);
  assert.equal(await page.locator('.recap-grid .unknown').count(), 3);
  assert.equal(await page.locator('.recap-grid .met').count(), 2);
  await tap('[data-recap-week="2026-11-23"]');
  assert.match(await page.innerText('#recapDetail'), /한 주 쉬고 수요일/);
  assert.equal(await page.locator('#recapDetail .active').count(), 2);
  assert(await fits());
  await tap('[data-recap-week="2026-11-02"]');
  assert.match(await page.innerText('#recapDetail'), /1일 운동 · 목표 정보 없음/);
  await page.setViewportSize({ width: 390, height: 763 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addStyleTag({ content: 'body { font-size: 20px }' });
  assert(await fits());
  await tap('#weeklyToggle');
  await tap('#weeklyToggle');
  assert.equal((await page.locator('[data-recap-week="2026-11-02"]').getAttribute('aria-pressed')), 'true');
  await tap('#settingsLink');
  await tap('#settingsPanel [data-plan]');
  await tap('#sheetBody [data-day="5"]');
  await tap('#sheetBody [data-close]');
  const state = await read();
  assert.deepEqual(state.weekGoals, [{ from: '2026-11-09', goal: 3 }, { from: '2026-11-23', goal: 2 },
    { from: '2026-12-14', goal: 3 }]);
  assert.equal(count(), 2);
  assert.doesNotMatch(JSON.stringify(events), /weekGoals|weeklyToggle|recap-week|2026-11|목표 달성/);
  console.log('ok   320px·390px, 운동일·부분 저장·복귀 · 한 번만 노출하고 날짜와 목표는 전송하지 않음');
  // The simulated return is five days later. Drain today's mocked WebKit
  // fetches before navigating, to avoid aborting their CORS preflight.
  await page.waitForLoadState('networkidle');
  assert.deepEqual(errors, []);
  await page.clock.setFixedTime(new Date('2026-12-21T10:00:00+09:00'));
  // Model the return visit from an iOS home screen in mobile WebKit and Chromium.
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  await page.reload();
  // 8.28: a guest's participation lasts up to 30 days, so five days later the visit simply continues.
  await page.locator('#tabs [data-r=stats]').waitFor();
  await page.waitForTimeout(500);
  assert.equal(await page.locator('#consent-center[open]').count(), 0, '30일 안의 재방문에 참여를 다시 묻지 않아요');
  await tap('#tabs [data-r=stats]');
  await tap('#weeklyToggle');
  await weeklyViews(3);
  assert.match(await page.innerText('#weeklyToggle'), /2\/6주 달성/);
  assert.match(await page.innerText('#recapDetail'), /1일 운동 · 목표 3일/);
  assert.deepEqual((await read()).history, state.history);
  // The first app switch has no pagehide. On the next one it comes after hidden.
  const signals = name => events.filter(e => e.event_type === name && e.event_properties.display_mode === 'standalone');
  const visible = yes => page.evaluate(show => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: !show });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: show ? 'visible' : 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  }, yes);
  await page.waitForLoadState('networkidle');
  assert.deepEqual(errors, []);
  await visible(false);
  await visible(true);
  await visible(false);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  for (let i = 0; i < 100 && (signals('page_exited').length < 2 ||
    signals('session_backgrounded').length < 2 || !signals('session_resumed').length); i++) await delay(30);
  assert.equal(signals('session_backgrounded').length, 2);
  assert.equal(signals('session_resumed').length, 1);
  assert.deepEqual(signals('page_exited').map(e => e.event_properties.page_state), ['hidden', 'hidden']);
  console.log('ok   홈 화면 실행에서 앱 전환 두 번, 복귀 한 번, pagehide 중복 없음');
  assert.deepEqual(errors, []);
  console.log('ok   다음 월요일에 일요일까지의 목표로 집계 · 과거 운동 보존');
  await ctx.close();
}

(async () => {
  const executablePath = process.env.SMOKE_CHROME || process.env.CHROME_BIN;
  const browser = process.env.BARO_WEBKIT ? await webkit.launch() :
    await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
  try { await run(browser); } finally { await browser.close(); }
})().catch(error => {
  // Surface the failing assertion in the job summary without including
  // recorded payloads, personal history, URLs or authentication data.
  const line = error.stack?.match(/weekly\.js:(\d+):/)?.[1] || '1';
  const kind = error.code === 'ERR_ASSERTION' ? 'assertion' :
    error.name === 'TimeoutError' ? 'timeout' : 'browser error';
  const count = Number.isInteger(error.expected) && Number.isInteger(error.actual)
    ? ' (expected ' + error.expected + ', saw ' + error.actual + ')' : '';
  console.error('::error file=tests/e2e/weekly.js,line=' + line + '::Weekly recap ' + kind + count);
  console.error(error);
  process.exitCode = 1;
});

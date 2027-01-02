// 합성 게스트와 회원의 행동, 실제 HTTP 페이로드를 검사한다. 모든 요청은 이 프로세스에서 처리한다.
'use strict';
const assert = require('node:assert/strict');
const { acceptPilot, mockPilot, checkFirstNotice } = require('./pilot');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '../..');
const origin = 'https://crazydann.github.io', base = origin + '/baro-align/';
const key = 'baro.v1';
const marker = 'PrivateSearch321';
const firstHome = 'pilot_first_login_home_viewed';

async function fixture(browser, memberOnly = false) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    serviceWorkers: 'block', reducedMotion: 'reduce', locale: 'ko-KR', timezoneId: 'Asia/Seoul'
  });
  const events = [], errors = [], totals = { counters: new Map(), guestCounters: new Map() };
  ctx.on('weberror', e => errors.push(e.error().message));
  await ctx.route('**/*', route => {
    const req = route.request(), url = req.url();
    if (url.startsWith(base)) {
      const file = path.resolve(root, new URL(url).pathname.slice('/baro-align/'.length) || 'index.html');
      if (file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) return route.fulfill({ path: file });
    }
    errors.push('Unexpected request ' + new URL(url).pathname);
    return route.abort();
  });
  await mockPilot(ctx, events, [], totals);
  const config = fs.readFileSync(path.join(root, 'vendor/account/config.js'), 'utf8');
  await ctx.route(base + 'vendor/account/config.js', route => route.fulfill({
    contentType: 'text/javascript', body: config + '\nwindow.BaroConfig.amplitude.trafficClass = "qa";'
  }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(9000);
  page.setDefaultNavigationTimeout(30000);
  const tap = selector => page.locator(selector).first().tap();
  const count = name => events.filter(e => e.event_type === name && (!memberOnly || e.event_properties.visitor_type === 'member')).length;
  async function expectCounts(expected) {
    for (let n = 0; n < 100 && Object.keys(expected).some(name => count(name) < expected[name]); n++) await delay(30);
    assert.deepEqual(errors, []);
    assert(events.every(e => e.event_properties.traffic_class === 'qa'), 'local QA tag');
    for (const [name, n] of Object.entries(expected)) assert.equal(count(name), n, name);
  }
  async function expectAction(name, id, expected) {
    const count = () => events.filter(e => e.event_type === name && e.event_properties.action_id === id).length;
    for (let n = 0; n < 100 && count() < expected; n++) await delay(30);
    assert.equal(count(), expected, name + ' ' + id);
  }
  return { ctx, page, tap, events, totals, expectCounts, expectAction };
}

async function verifyDirectGuest(browser) {
  const { ctx, page, tap, events, totals, expectCounts } = await fixture(browser);
  const { counters, guestCounters } = totals;
  const analytics = [];
  ctx.on('request', req => {
    const url = new URL(req.url());
    if (url.hostname.endsWith('.amplitude.com') && url.hostname !== 'cdn.amplitude.com') analytics.push(url.hostname);
  });
  async function endVisit(number) {
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    for (let n = 0; n < 100 && (!guestCounters.has('guest_new_browser') ||
      guestCounters.get('event_page_exited') !== number); n++) await delay(30);
    assert.equal(guestCounters.get('event_page_exited'), number);
    assert.equal(guestCounters.get('guest_new_browser'), 1);
    assert.equal(counters.size, 0, '비회원 이용은 회원 합계에 중복 기록하지 않음');
    await expectCounts({ service_opened: 0, trial_started: 0 });
    assert.deepEqual(events, []);
    assert.deepEqual(analytics, []);
    assert.equal(await page.evaluate(() => localStorage.getItem('portfolio.guest.v5')), null);
  }
  await page.goto(base);
  await page.locator('#trialQuick').waitFor();
  assert.equal(await page.locator('dialog[open]').count(), 0);
  await delay(650);
  await tap('#trialQuick');
  await tap('#trialPause');
  await tap('#trialPause');
  await tap('#trialReturn');
  await endVisit(1);
  for (const name of ['event_first_open', 'visit_home', 'action_id_trialQuick',
    'event_trial_started', 'event_trial_cancelled']) assert.equal(guestCounters.get(name), 1, name);
  assert(guestCounters.get('view_id_trialQuick') > 0);
  assert(guestCounters.get('content_today') > 0);
  assert.equal(guestCounters.get('event_ui_clicked'), 4);
  assert.equal(guestCounters.get('action_id_trialPause'), 2);
  await page.reload();
  await page.locator('#trialQuick').waitFor();
  await endVisit(2);
  assert.equal(guestCounters.get('event_first_open'), 1);
  assert.equal(guestCounters.get('event_page_open'), 2);
  const before = new Map(guestCounters);
  await page.reload();
  await tap('#settingsLink');
  const opt = page.locator('[data-product-totals]');
  await opt.waitFor();
  assert(await opt.isChecked());
  await opt.uncheck();
  assert(!await opt.isChecked());
  await page.goto(base);
  await tap('#trialQuick');
  await tap('#trialReturn');
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await delay(450);
  assert.deepEqual(guestCounters, before);
  assert.equal(counters.size, 0);
  assert.deepEqual(analytics, []);
  await expectCounts({ service_opened: 0, trial_started: 0 });
  await ctx.close();
  console.log('ok   비회원의 첫 실행·노출·반복 클릭 집계, 회원 합계 중복 없음, 재방문 중복과 설정 해제 후 전송 없음');
}

async function verifyGuestSettings(browser) {
  const { ctx, page, tap, events, expectCounts } = await fixture(browser);
  const requests = [];
  ctx.on('request', req => {
    const url = new URL(req.url());
    // The static Web Experiment script is fetched on initial load in denied mode.
    if (url.hostname.endsWith('.amplitude.com') &&
        !(url.hostname === 'cdn.amplitude.com' && url.pathname.endsWith('.experiment.js'))) requests.push(url.hostname);
  });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(base);
  const offer = page.locator('#guestAnalysis'), dialog = page.locator('#consent-center[open]');
  const absent = () => assert(!requests.length && !events.length, '참여 전 상세 분석 요청 없음');
  const trial = page.locator('#trialQuick');
  await trial.waitFor();
  assert.equal(await offer.count(), 0);
  assert(await trial.evaluate(el => {
    const rect = el.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth &&
      el.scrollWidth <= el.clientWidth && document.querySelector('[data-start]').getBoundingClientRect().bottom <=
      document.getElementById('tabs').getBoundingClientRect().top;
  }));
  await checkFirstNotice(page);
  assert.equal(await dialog.locator('input:checked').count(), 0);
  assert(await dialog.locator('[data-consent=accept]').isDisabled());
  await tap('[data-consent=continue]');
  await dialog.waitFor({ state: 'hidden' });
  await tap('#trialQuick');
  await tap('#trialReturn');
  absent();
  await checkFirstNotice(page);
  await tap('[data-consent=decline]');
  await dialog.waitFor({ state: 'hidden' });
  assert(!await offer.isVisible());
  await page.reload();
  await page.locator('#trialQuick').waitFor();
  assert(!await offer.isVisible());
  absent();
  await expectCounts({ service_opened: 0 });
  await ctx.close();

  const guest = await fixture(browser);
  await guest.page.goto(base);
  await checkFirstNotice(guest.page);
  await acceptPilot(guest.page);
  await guest.expectCounts({ service_opened: 1, pilot_notice_decided: 1 });
  assert(!await guest.page.locator('#guestAnalysis').isVisible());
  assert(guest.events.every(row => !row.user_id && row.event_properties.visitor_type === 'guest'));
  await guest.tap('#trialQuick');
  await guest.tap('#trialReturn');
  await guest.page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await guest.expectCounts({ trial_started: 1, trial_cancelled: 1, page_exited: 1 });
  for (let n = 0; n < 100 && !guest.totals.guestCounters.has('event_trial_started'); n++) await delay(30);
  assert.equal(guest.totals.guestCounters.get('event_trial_started'), 1);
  assert.equal(guest.totals.counters.size, 0);
  await guest.ctx.close();
  console.log('ok   비회원 홈 즉시 진입, 직접 설정 열기, 변경 없이 복귀·거절·참여 확인, 참여 전 상세 요청 없음');
}

async function verifyGuestReturns(browser) {
  const { ctx, page, totals, events, expectCounts } = await fixture(browser);
  const { guestCounters, counters } = totals;
  const expected = new Map([['guest_new_browser', 1]]);
  // 자정 직전 첫 실행 후 2분 뒤는 한국 날짜로 다음 날이다.
  const midnight = Date.parse('2026-12-21T00:00:00+09:00');
  let visits = 0;
  totals.rejected = 0;
  for (const [day, returning] of [[0, 0], [1, 1], [1, 1], [3, 2], [7, 3], [8, 3], [28, 4]]) {
    visits++;
    totals.rejectRetention = day === 8;
    await page.clock.setFixedTime(new Date(midnight + (day ? (day - 1) * 86400000 + 60000 : -60000)));
    await page.goto(base);
    await page.locator('#trialQuick').waitFor();
    await page.waitForFunction(() =>
      JSON.parse(localStorage.getItem('product.guestDays.baro'))?.last === Math.floor((Date.now() + 32400000) / 86400000));
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    if (returning) expected.set('guest_returning_browser', returning);
    if ([1, 7, 28].includes(day)) expected.set('guest_retained_d' + day, 1);
    const pending = () => guestCounters.get('event_page_exited') !== visits ||
      (day === 8 && !totals.rejected) || [...expected].some(([key, count]) => guestCounters.get(key) !== count);
    for (let n = 0; n < 100 && pending(); n++) await delay(30);
    assert.equal(guestCounters.get('event_page_open'), visits);
    assert.equal(guestCounters.get('event_page_exited'), visits);
    assert.equal(counters.size, 0);
    assert.equal(guestCounters.get('event_first_open'), 1);
    assert.deepEqual(new Map([...guestCounters].filter(([key]) => key.startsWith('guest_'))), expected);
  }
  assert.equal(totals.rejected, 1);
  assert.deepEqual(events, []);
  await expectCounts({ service_opened: 0 });
  await ctx.close();
  console.log('ok   비회원 한국 날짜 기준 D1·D7·D28, 같은 날 중복 제외와 이전 규칙에서 기존 집계 유지');
}

// Check the HTTP rows of one workout through overlays, suspension, a full
// reload, and the result panel. No real camera or external traffic is needed.
async function verifyTrialWorkout(browser) {
  for (const scenario of ['complete', 'abort', 'quota', 'retry']) {
    const { ctx, page, tap, events, totals, expectCounts } = await fixture(browser);
    const rows = name => events.filter(e => e.event_type === name).map(e => e.event_properties);
    async function workoutTransition(name) {
      const matching = () => rows(name).filter(p => p.screen_id === 'workout');
      for (let n = 0; n < 100 && !matching().length; n++) await delay(30);
      const records = matching();
      assert.equal(records.length, 1, scenario + ' ' + name);
      return records[0];
    }
    const minutes = scenario === 'abort' ? 30 : 10;
    const fails = scenario === 'quota' || scenario === 'retry';
    const saved = scenario === 'complete' || scenario === 'retry';
    try {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(base);
      await acceptPilot(page);
      await tap('#view [data-min="5"]');
      await tap('#trialQuick');
      await page.evaluate(() => {
        const now = performance.now.bind(performance);
        performance.now = () => now() + 31000;
      });
      await page.locator('#trialStart10').waitFor();
      await page.evaluate(() => { delete performance.now; });
      await expectCounts({ trial_completed: 1, workout_started: 0 });
      await tap('#trialStart' + minutes);
      await expectCounts({ workout_started: 1 });
      const start = rows('workout_started')[0];
      const id = start.workout_session_id;
      assert.match(id, /^[a-f0-9]{64}$/);
      assert.equal(start.entry_point, 'trial_result');
      assert.equal(start.planned_minutes, minutes);
      assert.equal((await workoutTransition('screen_viewed')).workout_session_id, id);
      assert.equal(await page.evaluate(k => JSON.parse(localStorage.getItem(k)).min, key), 5);
      if (fails) {
        // Fail only a write that contains a completed workout, after the
        // draft was created. A transient failure permits the reward retry.
        await page.evaluate(({ key, marker, once }) => {
          const write = Storage.prototype.setItem;
          let failed = false;
          Storage.prototype.setItem = function (k, v) {
            if (k === key && (!once || !failed) && JSON.parse(v).history?.length) {
              failed = true;
              throw new DOMException(marker, 'QuotaExceededError');
            }
            return write.apply(this, arguments);
          };
        }, { key, marker, once: scenario === 'retry' });
      }
      if (scenario === 'abort') {
        await tap('#quit');
        await tap('#quit');
      } else {
        // Finish a movement with real feedback before advancing to the result.
        for (let i = 0; i < 35 && !await page.locator('#pRate').isVisible(); i++) await tap('#next');
        await tap('#pRate [data-rate="0"]');
        for (let i = 0; i < 15 && await page.locator('#skip').isVisible(); i++) await tap('#skip');
        await page.locator('#play #home').waitFor();
      }
      await expectCounts({ workout_exit_selected: Number(scenario === 'abort'),
        workout_completed: Number(saved), workout_save_failed: Number(fails) });
      // The screen transition is observed on the next animation frame.
      // An earlier pagehide would cancel it and test a different journey.
      const exit = await workoutTransition('screen_exited');
      assert.equal(exit.exit_reason, scenario === 'abort' ? 'user_aborted' : 'completed');
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
      const action = 'action_id_trialStart' + minutes;
      for (let n = 0; n < 100 && (!totals.guestCounters.has(action) ||
        !totals.guestCounters.has('event_workout_started') ||
        (saved && !totals.guestCounters.has('event_workout_completed')) ||
        (fails && !totals.guestCounters.has('event_workout_save_failed'))); n++) await delay(30);
      assert.equal(rows('screen_exited').filter(p => p.screen_id === 'workout').length, 1);
      assert.equal(totals.guestCounters.get(action), 1);
      assert.equal(totals.guestCounters.get('event_workout_started'), 1);
      assert.equal(totals.guestCounters.get('event_workout_completed') || 0, Number(saved));
      assert.equal(totals.guestCounters.get('event_workout_save_failed') || 0, Number(fails));
      assert.equal(rows('workout_completed').length, Number(saved));
      assert.equal(rows('workout_save_failed').length, Number(fails));
      if (fails) assert.equal(rows('workout_save_failed')[0].error_category, 'quota_exceeded');
      for (const row of [exit, ...rows('workout_exit_selected'), ...rows('workout_save_failed'), ...rows('workout_completed')]) {
        assert.equal(row.workout_session_id, id);
      }
      assert(!JSON.stringify(events).includes(marker));
      assert(!JSON.stringify(events).includes('workoutKey'));
      assert(events.every(e => e.event_properties.traffic_class === 'qa'));
      console.log('ok   qa · trial_result', minutes, scenario, 'saved', Number(saved), 'errors', Number(fails));
    } finally { await ctx.close(); }
  }
}

async function verifyWorkoutExits(browser) {
  const { ctx, page, tap, events, totals, expectCounts } = await fixture(browser);
  const rows = (name, screen) => events.filter(e => e.event_type === name)
    .map(e => e.event_properties).filter(p => !screen || p.screen_id === screen);
  async function waitFor(name, screen, count) {
    for (let i = 0; i < 100 && rows(name, screen).length < count; i++) await delay(30);
    const all = rows(name, screen);
    assert.equal(all.length, count, name + ' ' + screen);
    return all.at(-1);
  }
  async function hideAndResume(screen, id, reason) {
    const visible = yes => page.evaluate(show => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: !show });
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: show ? 'visible' : 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    }, yes);
    const prior = rows('page_exited', screen).length;
    await visible(false);
    const hidden = await waitFor('session_backgrounded', screen, 1);
    const exit = await waitFor('page_exited', screen, prior + 1);
    assert.equal(exit.page_state, 'hidden');
    for (const event of [hidden, exit]) {
      assert.equal(event.workout_session_id, id);
      assert.equal(event.exit_reason, reason);
    }
    await visible(true);
    await waitFor('session_resumed', screen, 1);
  }
  try {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    await page.goto(base);
    await acceptPilot(page);
    await tap('#view [data-min="5"]');
    await tap('#view [data-start]');
    const start = await waitFor('workout_started', 'workout', 1);
    assert.equal(start.planned_minutes, 5);
    assert.equal(start.entry_point, undefined);
    const first = start.workout_session_id;
    assert.match(first, /^[a-f0-9]{64}$/);
    await waitFor('screen_viewed', 'workout', 1);
    await tap('#figBtn');
    const overlay = await waitFor('screen_exited', 'workout', 1);
    assert.equal(overlay.exit_reason, undefined, '운동 안내 열기는 중단이 아님');
    await tap('#sheetBody .close');
    await waitFor('screen_viewed', 'workout', 2);
    await hideAndResume('workout', first, 'backgrounded');
    await tap('#quit');
    await expectCounts({ workout_exit_selected: 0 });
    await tap('#quit');
    const abort = await waitFor('screen_exited', 'workout', 2);
    assert.equal(abort.exit_reason, 'user_aborted');
    assert.equal(abort.workout_session_id, first);
    await expectCounts({ workout_exit_selected: 1, workout_completed: 0 });
    await tap('#view [data-start]');
    const second = (await waitFor('workout_started', 'workout', 2)).workout_session_id;
    assert.match(second, /^[a-f0-9]{64}$/);
    assert.notEqual(first, second);
    await waitFor('screen_viewed', 'workout', 3);
    await tap('#skip');
    await expectCounts({ workout_navigation_applied: 1 });
    await page.reload();
    await tap('[data-continue-workout]');
    assert.equal((await waitFor('workout_resumed', 'workout', 1)).workout_session_id, second);
    await waitFor('screen_viewed', 'workout', 4);
    for (let i = 0; i < 30 && !await page.locator('#pRate').isVisible(); i++) await tap('#next');
    await tap('#pRate [data-rate="0"]');
    assert.equal((await waitFor('workout_completed', 'workout', 1)).workout_session_id, second);
    const finished = await waitFor('screen_exited', 'workout', 3);
    assert.equal(finished.exit_reason, 'completed');
    assert.equal(finished.workout_session_id, second);
    assert.equal((await waitFor('workout_result_viewed', 'workout_result', 1)).workout_session_id, second);
    await waitFor('screen_viewed', 'workout_result', 1);
    await hideAndResume('workout_result', second, 'completed');
    await tap('#play #home');
    const result = await waitFor('screen_exited', 'workout_result', 1);
    assert.equal(result.exit_reason, 'completed');
    assert.equal(result.workout_session_id, second);
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    const home = await waitFor('page_exited', 'home', 1);
    assert.equal(home.workout_session_id, undefined);
    assert.equal(home.exit_reason, undefined);
    await expectCounts({ workout_completed: 1, workout_exit_selected: 1, workout_result_viewed: 1 });
    assert.doesNotMatch(JSON.stringify(events), /workoutKey|workout_key/);
    assert(!totals.guestCounters.has('screen_workout_result'));
    console.log('ok   운동 안내·백그라운드·직접 중단·재실행 후 이어하기·결과 이탈 구분');
  } finally { await ctx.close(); }
}

async function verify(browser) {
  const { ctx, page, tap, events, expectCounts, expectAction } = await fixture(browser);

  // 이전에 공유를 거절한 비회원도 시범 서비스 참여 전 모든 항목을 다시 확인한다.
  await page.addInitScript(() => {
    if (!sessionStorage.visited) {
      localStorage.setItem('baro-align.analytics.v3.declined', '20261216');
      sessionStorage.visited = '1';
    }
  });
  await page.goto(base);
  const center = page.locator('#consent-center[open]');
  const all = center.locator('[data-choice=all]');
  const accept = center.locator('[data-consent=accept]'), decline = center.locator('[data-consent=decline]');
  const action = key => center.locator('[data-consent="' + key + '"]').tap();
  await checkFirstNotice(page);
  assert.equal(await center.locator('input:checked').count(), 0);
  assert(await accept.isDisabled() && await decline.isEnabled());
  assert.equal(await center.locator('[data-consent=close]').count(), 0);
  await page.keyboard.press('Escape');
  await center.waitFor({ state: 'hidden' });
  await checkFirstNotice(page);
  await all.tap();
  assert(!await center.locator('[data-consent=age]').isChecked());
  assert(!await center.locator('[data-consent=overseas]').isChecked());
  await action('age');
  assert(await accept.isDisabled());
  await action('overseas');
  for (const scope of ['terms', 'stats', 'replay', 'engage', 'marketing', 'link']) {
    const box = center.locator(scope === 'terms' ? '[data-consent=terms]' : '[data-choice=' + scope + ']');
    assert(await box.isChecked() && await accept.isEnabled());
    await box.tap();
    assert(!await all.isChecked() && await accept.isDisabled(), scope);
    await box.tap();
    assert(await all.isChecked() && await accept.isEnabled());
  }
  await action('decline');
  await center.waitFor({ state: 'hidden' });
  await checkFirstNotice(page);
  assert.equal(await center.locator('input:checked').count(), 0);
  await action('continue');
  await center.waitFor({ state: 'hidden' });
  await page.reload();
  await page.locator('#trialQuick').waitFor();
  assert.equal(await center.count(), 0);
  await page.evaluate(() => window.ConsentCenter.open());
  await all.waitFor();
  assert.equal(events.length, 0);
  await acceptPilot(page);
  // 거절 기록이 있는 브라우저의 안내 단계는 참여한 세션에서 그 신원으로 함께 보낸다(3차 안내).
  await expectCounts({ service_opened: 1, pilot_notice_decided: 1 });
  const opened = events.find(e => e.event_type === 'service_opened');
  assert(events.some(e => e.event_type === 'pilot_notice_clicked' && e.event_properties.notice_target === 'accept'));
  assert(!events.some(e => e.event_type === 'ui_clicked'), '참여 안내는 일반 클릭에서 제외');
  for (const step of events.filter(e => e.event_properties.screen_id === 'pilot_notice')) {
    assert.deepEqual([step.device_id, step.session_id], [opened.device_id, opened.session_id]);
    assert(step.time <= opened.time && step.event_id < opened.event_id, step.event_type);
  }
  assert.equal(events.find(e => e.event_type === 'pilot_notice_decided').event_properties.decision, 'accepted');
  const receipt = () => page.evaluate(() => JSON.parse(localStorage.getItem('portfolio.guest.v5')));
  const guest = await receipt();
  assert.equal(guest.version, 'guest-20261219-v6');
  assert.deepEqual([guest.baro, guest.golf, guest.link], [15, 0, false]);
  await page.setViewportSize({ width: 320, height: 568 });
  await tap('#settingsLink');
  await tap('#accountOpen');
  await page.locator('#baroForm').waitFor();
  assert(await page.locator('#sheetBody').evaluate(el => el.scrollWidth <= el.clientWidth));
  assert(await page.locator('#accountPanel .account-legal a').count() >= 2);

  // 참여 내역을 확인하고 취소해도 로그인 폼을 유지한다.
  await page.fill('#baroEmail', 'test@example.com');
  await tap('#baroUsage');
  assert(await center.locator('[data-choice=marketing]').isChecked());
  assert.equal(await center.locator('input:not(:checked)').count(), 0);
  await page.keyboard.press('Escape');
  await center.waitFor({ state: 'hidden' });
  assert.equal(await page.inputValue('#baroEmail'), 'test@example.com');

  // 오프라인에서도 즉시 철회한다. 연결이 복구되어도 다시 참여하기 전에는 전송하지 않는다.
  await ctx.setOffline(true);
  await page.waitForFunction(() => !navigator.onLine);
  await tap('#baroUsage');
  await action('decline');
  await center.waitFor({ state: 'hidden' });
  assert.equal(await receipt(), null);
  const before = events.length;
  await ctx.setOffline(false);
  await page.waitForFunction(() => navigator.onLine);
  await tap('#baroUsage');
  assert.equal(await center.locator('input:checked').count(), 0);
  assert.equal(events.length, before);
  await acceptPilot(page);
  await tap('#sheetBody [data-close]');
  await page.setViewportSize({ width: 390, height: 844 });
  await tap('#tabs [data-r="home"]');
  await page.locator('#view [data-start]').waitFor();
  await page.reload();
  assert(!await center.isVisible());
  assert.equal(await page.locator('#baroInvite').count(), 0);
  await tap('#view [data-min="10"]');
  await tap('#view [data-min="5"]');
  await tap('#view [data-min="5"]');
  await tap('#view [data-routine]');
  await tap('#sheetBody [data-close]');
  await expectCounts({ routine_previewed: 1, routine_selection_changed: 2, workout_started: 0 });
  await tap('#trialQuick');
  await tap('#trialPause');
  await tap('#trialReturn');
  await expectCounts({ trial_started: 1, trial_pause_changed: 1, trial_cancelled: 1, trial_completed: 0, workout_started: 0 });
  await expectAction('control_activated', 'id:trialReturn', 1);
  await tap('#view [data-start]');
  await tap('#pause');
  await tap('#pause');
  await tap('#quit');
  await expectCounts({ workout_started: 1, workout_pause_changed: 2, workout_exit_selected: 0 });
  await tap('#quit');
  await expectCounts({ workout_exit_selected: 1, workout_partial_saved: 0, workout_completed: 0 });

  // 일부만 마친 뒤 직접 나가기. 이어하기는 재실행 뒤에만 검증한다.
  await tap('#view [data-start]');
  await tap('#skip');
  // 첫 운동에서 실제 터치 2회를 따로 검증했다. 이번에는 3초 확인 창 안에 연속 입력한다.
  await page.locator('#quit').dblclick();
  await expectCounts({ workout_started: 2, workout_exit_selected: 2, workout_partial_saved: 1,
    workout_feedback_resolved: 0, workout_completed: 0, workout_result_viewed: 0 });
  await tap('#view [data-start]');
  await tap('#skip');
  await expectCounts({ workout_started: 3, workout_navigation_applied: 2 });
  await page.reload();
  await tap('[data-continue-workout]');
  await expectCounts({ workout_started: 3, workout_recovery_resolved: 1, workout_resumed: 1, workout_completed: 0 });
  for (let i = 0; i < 30 && !await page.locator('#pRate').isVisible(); i++) await tap('#next');
  await tap('#pRate [data-rate="0"]');
  await tap('#play #home');
  await expectCounts({ workout_feedback_resolved: 1, workout_partial_saved: 1, workout_completed: 1, workout_result_viewed: 1 });

  // 입력은 확정할 때 한 건만. 검색어, 선택한 동작, 체감과 운동 정보가 들어가면 실패한다.
  await tap('#tabs [data-r="exercises"]');
  await page.locator('#exerciseQuery').fill(marker);
  await page.locator('#exerciseQuery').blur();
  await expectCounts({ library_discovery_used: 1 });
  await page.locator('#exerciseQuery').fill('');
  await tap('[data-favorite]');
  await tap('.exercise-tile [data-ex]');
  await tap('#sheetBody [data-freeze]');
  await tap('#trialStart');
  await page.evaluate(() => {
    const now = performance.now.bind(performance);
    performance.now = () => now() + 31000;
  });
  await page.locator('#sheetBody [data-start]').waitFor();
  await page.evaluate(() => { delete performance.now; });
  await tap('#trialReturn');
  await expectCounts({ trial_started: 2, trial_completed: 1, trial_cancelled: 1, workout_started: 3, workout_completed: 1 });
  await expectAction('control_activated', 'id:trialStart', 1);
  await tap('#sheetBody [data-close]');
  await expectCounts({ library_favorite_changed: 1, demo_guide_viewed: 1, demo_control_used: 1 });

  // 5타 도전에서 이어 치는 마지막 샷. 애니메이션과 과거 결과 보기로 중복 완료가 생기지 않아야 한다.
  await page.evaluate(key => {
    const state = JSON.parse(localStorage.getItem(key));
    state.profile.gender = 'm';
    state.golf.test = true;
    state.golf.five = { putt: { shots: [1, 0, 0, 1] } };
    localStorage.setItem(key, JSON.stringify(state));
  }, key);
  await page.reload();
  await tap('#tabs [data-r="stats"]');
  await expectCounts({ progress_report_viewed: 1 });
  await tap('#tabs [data-golf]');
  await tap('#golf [data-g="five"][data-k="putt"]');
  await page.locator('.play-g:not(.wait) #gSwing').waitFor();
  await tap('[data-g="sfx"]');
  await expectCounts({ setting_changed: 1 });
  assert.equal(events.find(e => e.event_type === 'setting_changed').event_properties.setting_id, 'tour_sound');
  await page.keyboard.press('Space');
  await delay(450);
  for (const ms of [250, 100]) { await tap('#gSwing'); await delay(ms); }
  await page.locator('.gfive-result').waitFor();
  await expectCounts({ baro_tour_entered: 1, baro_tour_play_resumed: 1, baro_tour_play_started: 0,
    baro_tour_shot_taken: 1, baro_tour_play_finished: 1 });
  await expectAction('control_activated', 'tour:swing', 3);
  await expectAction('ui_clicked', 'tour:swing', 3);
  await delay(800); // 결과가 뜬 직후에는 스윙의 연속 탭을 버리는 구간이 있다.
  await tap('.gfive-result [data-g="caddie"]');
  await tap('.gfive-result [data-g="caddie"]');
  await expectCounts({ baro_tour_caddie_changed: 2 });
  await tap('.gfive-result [data-g="five"]');
  await expectCounts({ baro_tour_play_started: 1, baro_tour_play_finished: 1 });

  assert(!JSON.stringify(events).includes(marker));
  assert(!JSON.stringify(events).includes('test@example.com'));
  const allowed = new Set(Object.keys(require('../../analytics/properties.json').defined));
  // 공식 SDK 표준 이벤트는 이벤트마다 등록한 필드만 더 쓸 수 있다.
  const standard = new Map(require('../../analytics/events.json').automatic.standard.map(e => [e.name, new Set(e.fields)]));
  // 참여 안내 단계는 안내에 등록한 속성만 쓴다.
  const notice = new Map(require('../../analytics/events.json').automatic.notice.map(e => [e.name, new Set(e.properties)]));
  for (const event of events) {
    assert.equal(event.user_id, undefined);
    assert.equal(event.event_properties.service, 'baro-align');
    assert.equal(event.event_properties.visitor_type, 'guest');
    assert.equal(event.event_properties.identity_scope, 'guest_app');
    assert.equal(event.event_properties.entry_type, 'unmarked');
    for (const prop of Object.keys(event.event_properties)) {
      assert(prop === 'traffic_class' || allowed.has(prop) || standard.get(event.event_type)?.has(prop) ||
        (event.event_properties.screen_id === 'pilot_notice' && notice.get(event.event_type)?.has(prop)), event.event_type + ' ' + prop);
    }
  }
  // 새로고침에 끊긴 요청은 다음 페이지에서 같은 insert_id로 다시 올 수 있다. 수신기(pilot.js)는 같은 내용인지 확인하고 한 번만 센다.
  assert.equal(new Set(events.map(e => e.insert_id)).size, events.length);
  await expectCounts({ [firstHome]: 0 });
  console.log('ok   모바일 게스트 동의, 루틴, 중단·부분 저장·복구·완료, 도감, 투어, 민감정보 제외');
  await ctx.close();
}

async function verifyLists(browser) {
  const { ctx, page, tap, events, expectCounts, expectAction } = await fixture(browser);
  const props = name => events.filter(e => e.event_type === name).map(e => e.event_properties);
  try {
    await page.goto(base);
    await acceptPilot(page);
    await tap('#tabs [data-r="stats"]');
    await tap('[data-check]');
    await tap('#saveCheck');
    await expectCounts({ weekly_check_incomplete: 1, weekly_check_finished: 0 });
    await tap('[data-ck]');
    await tap('#saveCheck');
    await expectCounts({ weekly_check_finished: 1 });
    assert.deepEqual(props('weekly_check_finished').map(p => p.outcome), ['succeeded']);

    await tap('#settingsLink');
    await tap('#settingsPanel [data-plan]');
    await tap('#sheet [data-day]');
    await page.locator('#planTime').press('ArrowUp');
    const time = await page.locator('#planTime').inputValue();
    await page.locator('#planTime').blur();
    await expectCounts({ schedule_change_finished: 2 });
    assert.deepEqual(props('schedule_change_finished').map(p => p.outcome), ['succeeded', 'succeeded']);
    await expectAction('control_activated', 'id:planTime', 1);
    await tap('#sheet .close');
    await tap('[data-st=mng] > summary');
    // A file picker can open before the next IntersectionObserver callback.
    await page.locator('label[for="backupIn"]').evaluate(el => el.scrollIntoView({ block: 'center' }));
    await expectAction('control_viewed', 'id:backupIn', 1);
    // Hold the read open so even a fast device sees the disabled state.
    // Changing state must not count a second view of the same picker.
    await page.evaluate(() => {
      const read = File.prototype.text;
      File.prototype.text = function () {
        File.prototype.text = read;
        return new Promise(resolve => { window.finishBackupRead = () => resolve(read.call(this)); });
      };
    });
    const picker = page.waitForEvent('filechooser');
    await tap('label[for="backupIn"]');
    await (await picker).setFiles({ name: marker + '.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await page.waitForFunction(() => window.finishBackupRead && document.querySelector('#backupIn:disabled'));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expectAction('control_viewed', 'id:backupIn', 1);
    await page.evaluate(() => window.finishBackupRead());
    await expectCounts({ backup_failed: 1, backup_finished: 0 });
    await expectAction('control_activated', 'id:backupIn', 1);
    const backupStates = name => props(name).filter(p => p.action_id === 'id:backupIn').map(p => p.control_state);
    assert.deepEqual(backupStates('control_viewed'), ['enabled']);
    assert.deepEqual(backupStates('control_activated'), ['enabled']);
    assert(!JSON.stringify(events).includes(marker));
    assert(!props('schedule_change_finished').some(p => JSON.stringify(p).includes(time)));

    // A swing fires when pressed. Releasing off the button must still
    // produce one activation per press without requiring a click.
    await page.evaluate(key => {
      const s = JSON.parse(localStorage.getItem(key));
      s.profile.gender = 'm';
      s.golf.test = true;
      localStorage.setItem(key, JSON.stringify(s));
    }, key);
    await page.reload();
    await tap('#tabs [data-golf]');
    await tap('#golf [data-g=five]');
    await page.locator('.play-g:not(.wait) #gSwing').waitFor();
    const rect = await page.locator('#gSwing').boundingBox();
    for (let i = 0; i < 3; i++) {
      await page.mouse.move(rect.x + rect.width / 2, rect.y + 10);
      await page.mouse.down();
      await page.mouse.move(5, 5);
      await page.mouse.up();
      await delay(240);
    }
    await expectCounts({ baro_tour_shot_taken: 1 });
    await expectAction('control_activated', 'tour:swing', 3);
    await expectAction('ui_clicked', 'tour:swing', 3);
    console.log('ok   주간 체크·일정 저장, 파일 선택과 실패, 스윙 누른 뒤 바깥에서 떼기');
  } finally { await ctx.close(); }
}

// Firebase와 CDN만 대체한다. 가입 화면, 참여 설정, G&S 전달·대기열은 배포 코드를 거친다.
// Success means ten seconds elapsed. No recognition or camera sample goes into the event.
async function verifyCheck(browser) {
  const { ctx, page, tap, events, expectCounts } = await fixture(browser);
  try {
    await page.goto(base);
    await acceptPilot(page);
    await page.evaluate(() => {
      window.Coach.open = hooks => {
        window.cameraFixture = hooks;
        return { stop() { window.stopped = (window.stopped || 0) + 1; } };
      };
    });
    await tap('#workoutOptions > summary');
    await tap('#camQuick');
    await tap('#view [data-cam-check]');
    await page.evaluate(() => cameraFixture.onState('denied'));
    await expectCounts({ camera_check_started: 0, camera_check_failed: 1, camera_check_completed: 0 });
    await tap('#checkAgain');
    await page.evaluate(() => cameraFixture.onFrame({ hint: 'body' }));
    await tap('#sheetBody [data-close]');
    await page.evaluate(() => cameraFixture.onState('error'));
    await expectCounts({ camera_check_started: 1, camera_check_interrupted: 1, camera_check_failed: 1 });
    await tap('#view [data-cam-check]');
    // A delayed frame can run ahead of the timer tick after a main-thread pause.
    await page.evaluate(() => {
      const start = performance.now();
      cameraFixture.onFrame({ hint: 'body' });
      try {
        performance.now = () => start + 11000;
        cameraFixture.onFrame({ hint: 'body' });
      } finally { delete performance.now; }
    });
    await expectCounts({ camera_check_started: 2, camera_check_failed: 2, camera_check_completed: 0 });
    await tap('#checkAgain');
    await page.evaluate(() => {
      const start = performance.now();
      try {
        performance.now = () => start + 31000;
        cameraFixture.onFrame({ hint: 'body' });
      } finally { delete performance.now; }
    });
    await expectCounts({ camera_check_started: 2, camera_check_failed: 3, camera_check_completed: 0 });
    await tap('#checkAgain');
    await page.evaluate(() => {
      const start = performance.now();
      try {
        for (let elapsed = 0; elapsed <= 11000; elapsed += 1000) {
          performance.now = () => start + elapsed;
          cameraFixture.onFrame({ hint: 'body' });
        }
      } finally { delete performance.now; }
    });
    await tap('#sheetBody [data-close]');
    await expectCounts({ camera_check_started: 3, camera_check_completed: 1, camera_check_failed: 3,
      camera_check_interrupted: 1, workout_started: 0, workout_completed: 0 });
    assert.equal(await page.evaluate(() => window.stopped), 5);
    for (const e of events.filter(e => e.event_type.startsWith('camera_check_'))) {
      assert.equal(e.app_version, require('../../analytics/properties.json').protocol.app_version);
      assert.deepEqual(Object.keys(e.event_properties).sort(),
        ['display_mode', 'entry_type', 'identity_scope', 'schema_version', 'screen_id', 'service', 'traffic_class', 'visitor_type']);
    }
    console.log('ok   카메라 점검 준비 실패 · 직접 중단 · 정상 종료 · 인식 정보 없음');
  } finally { await ctx.close(); }
}

async function verifyActions(browser) {
  const { ctx, page, tap, events, expectCounts, expectAction } = await fixture(browser);
  const props = name => events.filter(e => e.event_type === name).map(e => e.event_properties);
  const clicks = action => props('control_activated').filter(p => p.action_id === action).length;
  try {
    await page.route(base + 'vendor/account/firebase.js', route => route.fulfill({
      contentType: 'text/javascript',
      body: `
        export function connect(_, observe) {
          let retries = 0;
          function reject() { throw new Error('sensitive-example'); }
          return {
            ready: Promise.resolve().then(() => observe(null)),
            current: () => null,
            async login() { reject(); },
            async signup() { reject(); },
            async resetPassword() { if (!retries++) reject(); },
            async prepareGoogle() {},
            async google() { throw { code: 'auth/popup-closed-by-user' }; }
          };
        }
      `
    }));
    await page.goto(base);
    await acceptPilot(page);
    await tap('#workoutOptions > summary');
    await page.locator('#workoutOptions button[data-lv][aria-checked=true]').press('ArrowRight');
    await expectCounts({ routine_selection_changed: 1 });
    assert.equal(clicks('data:lv'), 1);
    await tap('#settingsLink');
    await tap('[data-st=sound] > summary');
    await tap('#swSound');
    await tap('#swVoice');
    await expectCounts({ setting_changed: 2 });
    assert.deepEqual(props('setting_changed').map(p => p.setting_id).sort(), ['sound', 'voice']);
    assert(props('setting_changed').every(p => ['on', 'off'].includes(p.option_id)));
    await tap('#accountOpen');
    await expectCounts({ auth_screen_viewed: 1 });
    await expectAction('ui_clicked', 'id:accountOpen', 1);
    const entry = events.find(e => e.event_type === 'ui_clicked' && e.event_properties.action_id === 'id:accountOpen');
    assert.equal(entry.app_version, require('../../analytics/properties.json').protocol.app_version);
    const { screen_id, click_method, click_target } = entry.event_properties;
    assert.deepEqual([screen_id, click_method, click_target], ['settings', 'touch', 'button']);
    await page.fill('#baroEmail', 'sensitive@example.test');
    await page.fill('#baroPassword', 'private-password');
    await tap('#baroLogin');
    await expectCounts({ auth_started: 1, auth_finished: 1, auth_screen_viewed: 1 });
    await tap('#baroSignup');
    await page.fill('#baroPassword', 'private-password');
    await tap('#baroCreate');
    await expectCounts({ auth_started: 2, auth_finished: 2 });
    await tap('#baroBack');
    await tap('#baroForgot');
    await tap('#baroSendReset');
    await expectCounts({ password_reset_requested: 1 });
    await tap('#baroSendReset');
    await expectCounts({ password_reset_requested: 2 });
    await tap('#baroGoogle');
    if (await page.locator('#baroOpenGoogle').isVisible()) await tap('#baroOpenGoogle');
    await expectCounts({ auth_started: 3, auth_finished: 3 });
    assert.deepEqual(props('auth_started').map(p => p.intent), ['email_login', 'email_signup', 'google']);
    assert.deepEqual(props('auth_finished').map(p => p.outcome), ['failed', 'failed', 'cancelled']);
    assert.equal(props('signup_completed').length, 0);
    assert.deepEqual(props('password_reset_requested').map(p => p.outcome), ['failed', 'succeeded']);
    for (const stage of ['email_login', 'email_signup', 'email_recovery']) {
      assert(props('screen_viewed').some(p => p.screen_id === stage), stage);
      assert(!props('control_viewed').some(p => p.screen_id === stage), 'No inputs in control impressions');
      assert(!props('ui_clicked').some(p => p.screen_id === stage), 'No clicks inside authentication forms');
    }
    assert.doesNotMatch(JSON.stringify(events), /sensitive|private-password|example\.test/);
    console.log('ok   방향키 선택, 설정 반영, 가입·로그인 실패와 취소, 재설정 요청 결과와 민감정보 제외');
  } finally { await ctx.close(); }
}

async function verifyFirstHome(browser, scenario) {
  const { ctx, page, tap, events, expectCounts } = await fixture(browser, true);
  const syncing = scenario === 'syncing' || scenario === 'peer';
  const script = body => ({ body, contentType: 'text/javascript' });
  await page.route(base + 'vendor/account/firebase.js', route => route.fulfill(script(`
    export function connect(_, observe) {
      const user = { uid: 'SyntheticBaro01', email: 'tester@example.test', verified: true };
      let current = sessionStorage.signedIn ? user : null;
      return {
        current: () => current, ready: Promise.resolve().then(() => observe(current)),
        verifiedEmail: uid => current?.uid === uid && current.verified ? current.email : null,
        login() { sessionStorage.signedIn = '1'; observe(current = user); return user.uid; },
        async logout() {
          await new Promise(resolve => setTimeout(resolve, 100));
          delete sessionStorage.signedIn;
          observe(current = null);
        },
        read() {
          if (window.failRead) throw new Error('synthetic-read-failure');
          return window.recordFixture;
        },
        remove() {
          if (window.failRemove) throw new Error('synthetic-removal-failure');
          window.recordFixture = null;
        },
        enrolled: () => !!sessionStorage.joined,
        join() { sessionStorage.joined = '1'; return ${scenario !== 'other-device'}; },
        readConsent() {
          const current = JSON.parse(sessionStorage.receipt || 'null');
          if (current) return { ...current, since: JSON.parse(sessionStorage.since || 'null') };
          return ${scenario === 'syncing'} ? { golf: 15, baro: 0, link: false, revision: 1,
            since: { golf: Date.now() - 1000, baro: 0 } } : null;
        },
        async saveConsent(revision, value, since) {
          if (${syncing}) await new Promise(resolve => { window.finishSync = resolve; });
          const next = { ...value, revision: revision + 1 };
          sessionStorage.receipt = JSON.stringify(next);
          sessionStorage.since = JSON.stringify(since);
          return { ...next, since };
        }
      };
    }
  `)));
  await page.route('https://cdn.amplitude.com/engagement-browser/prod/index.min.js.gz', route => route.fulfill(script(`
    window.guideEvents = [];
    window.engagement = {
      boot({ user }) {
        if (!user.user_id || window.finishBoot) return;
        window.guideUser = user.user_id;
        window.guideEvents = [];
        return new Promise(resolve => { window.finishBoot = resolve; });
      },
      forwardEvent: event => window.guideEvents.push(event),
      shutdown() {}
    };
  `)));
  async function login() {
    // Firebase's verified account can differ from the submitted address.
    await page.fill('#baroEmail', 'typed@example.test');
    await page.fill('#baroPassword', 'SyntheticPass');
    await tap('#baroLogin');
  }
  async function backHome() {
    await tap('#sheetBody [data-close]');
    await tap('#tabs [data-r="home"]');
    await page.locator('#view [data-start]').waitFor();
  }
  const waitForView = (screen, count = 1) => page.waitForFunction(([screen, count]) =>
    window.guideEvents.filter(e => e.event_type === 'screen_viewed' &&
      e.event_properties.screen_id === screen).length >= count, [screen, count]);
  async function finishBoot(previous = 0) {
    await page.waitForFunction(() => !!window.finishBoot);
    await assertDelivery(previous, 0);
    if (scenario === 'left-home') {
      await tap('#tabs [data-r="exercises"]');
      await page.locator('#exerciseQuery').waitFor();
    }
    await page.evaluate(() => window.finishBoot());
    if (scenario === 'left-home') {
      await waitForView('exercises');
      const homeVisits = () => page.evaluate(() => window.guideEvents.filter(e =>
        e.event_type === 'screen_viewed' && e.event_properties.screen_id === 'home').length);
      assert.equal(await homeVisits(), 0, '도감을 보는 동안 이전 홈 방문을 가이드에 전달하지 않는다');
      await tap('#tabs [data-r="home"]');
      await waitForView('home');
      assert.equal(await homeVisits(), 1, '준비 후 실제로 돌아온 홈만 전달한다');
    } else await waitForView('home');
    // SDK가 준비된 뒤 화면 관찰과 전달이 일어날 프레임까지 확인한다.
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  }
  async function assertDelivery(expected, local = expected) {
    await expectCounts({ [firstHome]: expected, first_login_home_viewed: 0 });
    assert(!await page.evaluate(() => window.guideEvents.some(e => e.event_type === 'first_login_home_viewed')));
    const forwarded = await page.evaluate(name => window.guideEvents.filter(e => e.event_type === name), firstHome);
    assert.equal(forwarded.length, local);
    for (const e of forwarded) assert.equal(e.event_properties.service, 'baro-align');
    for (const e of events.filter(e => e.event_type === firstHome)) {
      assert.equal(e.event_properties.service, 'baro-align');
      assert.equal(e.event_properties.visitor_type, 'member');
      assert.equal(e.event_properties.identity_scope, syncing ? 'member_linked' : 'member_app');
    }
    for (const { user_id, ...event } of events) {
      assert.equal(user_id, event.event_properties.visitor_type === 'member' ? 'tester@example.test' : undefined);
      assert.doesNotMatch(JSON.stringify(event), /SyntheticBaro01|@example\.test|SyntheticPass/);
    }
    assert.match(await page.evaluate(() => window.guideUser), /^[a-f0-9]{64}$/);
    assert.doesNotMatch(JSON.stringify(forwarded), /SyntheticBaro01/);
    assert.doesNotMatch(await page.evaluate(() => JSON.stringify([window.guideEvents, localStorage, sessionStorage])),
      /@example\.test|SyntheticPass/);
  }

  const dialog = page.locator('#consent-center[open]');
  async function reloadMember() {
    await page.reload();
    if (new URL(page.url()).hash !== '#settings') await tap('#settingsLink');
    await page.locator('#accountOpen', { hasText: '바로 회원' }).waitFor();
    await tap('#accountOpen');
    await page.locator('#baroCompare').waitFor();
    assert.equal(await dialog.count(), 0, '로그인 복원 시 상세 분석 안내를 자동으로 열지 않는다');
    assert.equal(await page.evaluate(() => !!window.guideEvents), false);
  }
  async function startWithoutConsent() {
    await backHome();
    await tap('#view [data-start]');
    await page.locator('#play #next').waitFor();
    assert.equal(await dialog.count(), 0);
    await expectCounts({ service_opened: 0, workout_started: 0, [firstHome]: 0 });
    assert(!events.some(e => e.event_properties.visitor_type === 'member'));
  }
  await page.goto(base);
  if (scenario === 'returning') {
    await page.locator('#trialQuick').waitFor();
    assert.equal(await dialog.count(), 0);
    assert.equal(events.length, 0);
    // 직전 버전에서 이미 통계와 실험에 참여하던 회원의 다음 접속을 재현한다.
    await page.evaluate(() => {
      sessionStorage.signedIn = sessionStorage.joined = '1';
      sessionStorage.receipt = JSON.stringify({ golf: 0, baro: 0, link: false, revision: 4, legacy: true });
      localStorage.setItem('baro.auth.present', '1');
      localStorage.setItem('portfolio.choice.v3.SyntheticBaro01', JSON.stringify({
        golf: 0, baro: 15, link: false, projects: { baro: 'US:' + window.BaroConfig.amplitude.projectKey },
        version: '20261216-pilot-v1', time: Date.now(), revision: 4, dirty: false, age: true, overseas: true
      }));
    });
    await reloadMember();
    await tap('#baroUsage');
    await dialog.waitFor();
    assert.equal(await dialog.locator('input:checked').count(), 0);
    await tap('[data-consent=decline]');
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => JSON.parse(sessionStorage.receipt).revision === 5);
    assert.deepEqual(await page.evaluate(() => JSON.parse(sessionStorage.receipt)),
      { golf: 0, baro: 0, link: false, revision: 5 });
    await reloadMember();
    await startWithoutConsent();
    assert.equal(events.length, 0, '참여 전 안내와 거절은 전송하지 않는다');
    console.log('ok   기존 로그인 복원 시 자동 안내 없음, 직접 설정에서 거절 후 재방문과 운동 가능');
    await ctx.close();
    return;
  }
  if (scenario !== 'declined') await acceptPilot(page);
  await tap('#settingsLink');
  await tap('#accountOpen');
  await login();
  if (scenario === 'peer') {
    // A companion-only receipt can be reconciled while the new Baro
    // membership's own participation dialog is still awaiting a decision.
    await page.evaluate(() => {
      const time = Date.now() - 60000;
      const consent = { golf: 15, baro: 0, link: false, revision: 1 };
      const since = { golf: time };
      const project = 'US:test-peer';
      sessionStorage.receipt = JSON.stringify(consent);
      sessionStorage.since = JSON.stringify(since);
      localStorage.setItem('portfolio.joined.v3.golf.SyntheticBaro01', project);
      localStorage.setItem('portfolio.choice.v3.SyntheticBaro01', JSON.stringify({
        ...consent, projects: { golf: project }, version: '20261219-pilot-v3',
        since, time, dirty: false, age: true, overseas: true
      }));
    });
  }
  await tap('#baroJoin');
  await page.locator('#baroCompare').waitFor();
  if (scenario === 'other-device') {
    assert.equal(await dialog.count(), 0, '다른 기기에서 이미 가입한 경우 안내를 다시 열지 않는다');
    await tap('#baroUsage');
  }
  await dialog.waitFor();
  assert.equal(await dialog.locator('input:checked').count(), 0);
  if (scenario === 'declined' || scenario === 'no-marketing') {
    if (scenario === 'no-marketing') {
      await tap('[data-choice=all]');
      await tap('[data-consent=age]');
      await tap('[data-consent=overseas]');
      await tap('[data-choice=marketing]');
      assert(await dialog.locator('[data-consent=accept]').isDisabled());
    }
    await tap('[data-consent=decline]');
    await dialog.waitFor({ state: 'hidden' });
    await startWithoutConsent();
    await reloadMember();
    await expectCounts({ service_opened: 0, [firstHome]: 0 });
    console.log('ok   신규 회원 ' + (scenario === 'declined' ? '참여 거절' : '가상 광고·팝업 반응 테스트 미동의') +
      ' 후 즉시 운동 가능, 재접속 시 로그인 유지와 자동 안내·회원 이벤트 없음');
    await ctx.close();
    return;
  }
  await acceptPilot(page);
  await expectCounts({ service_opened: syncing ? 0 : 1, [firstHome]: 0 });
  assert.equal(await page.evaluate(() => !!window.finishBoot), false);
  await backHome();
  if (syncing) {
    await page.waitForFunction(() => !!window.finishSync);
    assert(!events.some(e => e.event_properties.visitor_type === 'member'));
    await page.evaluate(() => window.finishSync());
    await expectCounts({ service_opened: 1 });
  }
  assert.deepEqual(await page.evaluate(() => JSON.parse(sessionStorage.receipt)), {
    baro: 15, golf: syncing ? 15 : 0, link: syncing, revision: syncing ? 2 : 1
  });
  const signups = scenario === 'other-device' ? 0 : 1;
  await expectCounts({ signup_completed: signups, membership_activated: signups, auth_finished: 0 });
  assert.equal(events.filter(e => e.event_type === 'signup_completed').length, signups);
  await finishBoot();
  if (syncing) {
    await assertDelivery(1);
    console.log('ok   골퍼 메이커의 기존 동의와 회원 동기화 지연 시 신규 가입과 첫 홈 안내 각 1회', scenario);
  } else if (scenario === 'new') {
    await assertDelivery(1);
    await tap('#view [data-min="5"]');
    await tap('#settingsLink');
    await tap('#accountOpen');
    await page.evaluate(() => {
      const date = '2025-01-01';
      const r = SC.recommend(SC.recInput(SC.fresh(), 5, date));
      const entry = SC.makeEntry(date, r, r.steps.map(() => ({ d: 0, form: null, reps: null })), r.est, Date.parse(date), false);
      window.recordFixture = { version: 1, revision: 1, updatedAt: 1, count: 1, payload: JSON.stringify([entry]) };
      window.failRead = true;
    });
    await tap('#baroCompare');
    await expectCounts({ records_comparison_failed: 1, records_comparison_finished: 0 });
    await page.evaluate(() => { window.failRead = false; });
    await tap('#baroCompare');
    await tap('#baroRestore');
    await page.evaluate(() => { window.failRead = true; });
    await tap('#baroConfirmRestore');
    await expectCounts({ records_comparison_finished: 1, restore_started: 1, restore_failed: 1, restore_finished: 0 });
    await page.evaluate(() => { window.failRead = false; });
    await tap('#baroConfirmRestore');
    await expectCounts({ restore_started: 2, restore_failed: 1, restore_finished: 1 });
    await tap('#baroCompare');
    await tap('#baroRemove');
    await page.evaluate(() => { window.failRemove = true; });
    await tap('#baroConfirmRemove');
    await expectCounts({ records_removal_started: 1, records_removal_failed: 1, records_removal_finished: 0 });
    await page.evaluate(() => { window.failRemove = false; });
    await tap('#baroConfirmRemove');
    await expectCounts({ records_removal_started: 2, records_removal_failed: 1, records_removal_finished: 1 });
    assert.doesNotMatch(JSON.stringify(events), /synthetic-read-failure|synthetic-removal-failure|2025-01-01/);
    await tap('#baroLogout');
    await expectCounts({ logout_requested: 1 });
    // 로그아웃으로 이전 비회원 선택은 지워진다. 계정의 동의를 비회원에게 적용하지 않는다.
    await page.locator('#baroLogin').waitFor();
    assert.equal(await dialog.count(), 0);
    await page.evaluate(() => window.ConsentCenter.open());
    await dialog.waitFor();
    assert.equal(await dialog.locator('input:checked').count(), 0);
    await acceptPilot(page);
    await login();
    await page.locator('#baroCompare').waitFor();
    await backHome();
    await waitForView('home', 2);
    await expectCounts({ service_opened: 2, signup_completed: 1, membership_activated: 1, auth_finished: 1 });
    assert.equal(events.find(e => e.event_type === 'auth_finished').event_properties.outcome, 'succeeded');
    await assertDelivery(1);
    await page.reload();
    await finishBoot(1);
    await expectCounts({ signup_completed: 1, membership_activated: 1, auth_finished: 1 });
    const ids = await page.evaluate(() => [window.experimentIntegration.getUser().user_id, window.guideUser]);
    assert.equal(ids[0], ids[1]);
    await assertDelivery(1, 0);
    console.log('ok   신규 회원 첫 홈에서 HTTP·G&S 각 1회, 재로그인과 새로고침 중복 없음');
  } else {
    await assertDelivery(0);
    console.log('ok   ' + ({
      'other-device': '다른 기기에서 먼저 가입한 회원에게 가입 안내 중복 없음',
      'left-home': 'G&S 준비 중 도감으로 이동한 뒤 홈에 돌아와도 가입 안내 없음'
    })[scenario]);
  }
  await ctx.close();
}

async function verifyDeadClick(browser) {
  const { ctx, page, tap, events, expectCounts } = await fixture(browser);
  const type = '[Amplitude] Dead Click';
  const button = page.locator('#trialQuick');
  // Keep the real touchscreen click and SDK. Stop only the trip to the
  // document-level handler, so the home screen does not respond to this tap.
  const blockStartOnce = () => button.evaluate(el => {
    el.addEventListener('click', e => e.stopPropagation(), { once: true });
  });
  await page.goto(base);
  await acceptPilot(page);
  await expectCounts({ '[Amplitude] Page Viewed': 1 });
  await page.waitForLoadState('networkidle');
  await button.evaluate((el, value) => el.setAttribute('aria-label', value), marker);
  await blockStartOnce();
  await tap('#trialQuick');
  // The plugin cancels its 3 s timer on a DOM mutation or navigation.
  await delay(3200);
  await expectCounts({ [type]: 1, trial_started: 0 });
  const dead = events.find(e => e.event_type === type);
  const props = dead.event_properties;
  assert.match(dead.library, /^amplitude-ts\//);
  assert.equal(props.screen_id, 'home');
  assert.equal(props['[Amplitude] Element ID'], 'trialQuick');
  assert.equal(props['[Amplitude] Page URL'], base);
  assert.equal(props['[Amplitude] Element Text'], undefined);
  assert(!JSON.stringify(dead).includes(marker));

  // The same unresponsive tap inside a protected area is excluded.
  await button.evaluate(el => el.classList.add('amp-private'));
  await blockStartOnce();
  await tap('#trialQuick');
  await delay(3500);
  await expectCounts({ [type]: 1, trial_started: 0 });
  // Let the normal tap open the trial. No second Dead Click may be sent.
  await button.evaluate(el => {
    el.classList.remove('amp-private');
    el.removeAttribute('aria-label');
  });
  await tap('#trialQuick');
  await page.locator('#trialPause').waitFor();
  await delay(3500);
  await expectCounts({ [type]: 1, trial_started: 1 });
  await ctx.close();
  console.log('ok   공식 SDK Dead Click · 체험 버튼 무응답만 1회, 보호 영역과 정상 시작은 제외');
}

(async () => {
  const executablePath = process.env.SMOKE_CHROME || process.env.CHROME_BIN;
  const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
  try {
    await verifyDirectGuest(browser);
    await verifyGuestSettings(browser);
    await verifyGuestReturns(browser);
    await verifyTrialWorkout(browser);
    await verifyWorkoutExits(browser);
    await verify(browser);
    await verifyLists(browser);
    await verifyCheck(browser);
    await verifyActions(browser);
    await verifyDeadClick(browser);
    for (const scenario of ['returning', 'declined', 'no-marketing', 'other-device', 'left-home', 'syncing', 'peer', 'new']) {
      await verifyFirstHome(browser, scenario);
    }
  } finally { await browser.close(); }
})().catch(e => {
  const lines = [...String(e.stack).matchAll(/usage\.js:(\d+):/g)].map(m => m[1]);
  if (process.env.GITHUB_ACTIONS && lines.length) {
    console.error('::error file=tests/e2e/usage.js,line=' + lines[0] + '::Usage QA at lines ' + lines.join(', '));
  }
  console.error(e);
  process.exitCode = 1;
});

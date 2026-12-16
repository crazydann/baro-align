// 합성 게스트와 회원의 행동, 실제 HTTP 페이로드를 검사한다. 모든 요청은 이 프로세스에서 처리한다.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '../..');
const origin = 'https://crazydann.github.io', base = origin + '/baro-align/';
const endpoint = 'https://api2.amplitude.com/2/httpapi';
const key = 'baro.v1';
const marker = 'PrivateSearch321';
const firstHome = 'first_login_home_viewed';

async function fixture(browser) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    serviceWorkers: 'block', reducedMotion: 'reduce', locale: 'ko-KR', timezoneId: 'Asia/Seoul'
  });
  const events = [], errors = [];
  ctx.on('weberror', e => errors.push(e.error().message));
  await ctx.route('**/*', route => {
    const req = route.request(), url = req.url();
    if (url.startsWith(base)) {
      const file = path.resolve(root, new URL(url).pathname.slice('/baro-align/'.length) || 'index.html');
      if (file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) return route.fulfill({ path: file });
    } else if (url === endpoint) {
      const headers = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'content-type' };
      if (req.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
      events.push(...req.postDataJSON().events);
      return route.fulfill({ headers, json: { code: 200, events_ingested: 1 } });
    }
    errors.push('Unexpected request ' + new URL(url).pathname);
    return route.abort();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(9000);
  const tap = selector => page.locator(selector).first().tap();
  const count = name => events.filter(e => e.event_type === name).length;
  async function expectCounts(expected) {
    for (let n = 0; n < 100 && Object.keys(expected).some(name => count(name) < expected[name]); n++) await delay(30);
    assert.deepEqual(errors, []);
    for (const [name, n] of Object.entries(expected)) assert.equal(count(name), n, name);
  }
  return { ctx, page, tap, events, expectCounts };
}

async function verify(browser) {
  const { ctx, page, tap, events, expectCounts } = await fixture(browser);

  // 홈의 시간 선택과 시트의 재렌더를 운동 시작이나 완료로 집계하지 않는다.
  await page.goto(base);
  const center = page.locator('#consent-center[open]');
  const feature = key => page.locator('[data-choice="baro:' + key + '"]');
  const stats = feature('stats'), replay = feature('replay'), engagement = feature('engage');
  const both = center.locator('[data-choice=both]'), link = center.locator('[data-choice=link]');
  const accept = center.locator('[data-consent=accept]');
  const action = key => center.locator('[data-consent="' + key + '"]').tap();
  await center.waitFor();
  assert.equal(await center.locator('input:checked').count(), 0);
  assert(await accept.isDisabled());
  await both.tap();
  assert(await link.isEnabled() && !await link.isChecked());
  await link.tap();
  assert(await link.isChecked());
  await stats.tap();
  assert(!await both.isChecked() && await link.isDisabled() && !await link.isChecked());
  await action('close');
  await center.waitFor({ state: 'hidden' });
  assert(await page.locator('#baroInvite').isVisible());
  await tap('#baroInviteSetup');
  assert.equal(await center.locator('input:checked').count(), 0);
  await action('close');
  await center.waitFor({ state: 'hidden' });
  await tap('#baroInviteDecline');
  assert(!await page.locator('#baroInvite').isVisible());
  await tap('#view [data-min="5"]');
  await page.setViewportSize({ width: 320, height: 568 });
  await tap('#settingsLink');
  await tap('#accountOpen');
  await page.locator('#baroForm').waitFor();
  assert(await page.locator('#sheetBody').evaluate(el => el.scrollWidth <= el.clientWidth));
  assert(await page.locator('#accountPanel .account-legal a').count() >= 2);
  assert(!await page.locator('#baroDecline').isVisible());
  assert.equal(events.length, 0);

  // 앱 내에서 허용 범위를 바꾸고 취소해도 로그인 폼을 유지한다.
  await page.fill('#baroEmail', 'test@example.com');
  await tap('#baroUsage');
  assert(!await stats.isChecked());
  await action('options');
  assert(await replay.isDisabled());
  assert(await engagement.isDisabled());
  await stats.tap();
  assert(await engagement.isEnabled());
  assert(!await engagement.isChecked());
  await engagement.tap();
  assert(await engagement.isChecked());
  assert(!await replay.isChecked());
  await replay.tap();
  await engagement.tap();
  assert(!await engagement.isChecked());
  assert(await replay.isChecked());
  await engagement.tap();
  // 두 앱에서 이 앱만으로 돌아오면 선택에서 빠진 앱의 상세 항목도 해제된다.
  await both.tap();
  const golfReplay = center.locator('[data-choice="golf:replay"]');
  const golfEngage = center.locator('[data-choice="golf:engage"]');
  await golfReplay.tap();
  await golfEngage.tap();
  await stats.tap();
  assert(await golfReplay.isDisabled() && !await golfReplay.isChecked());
  assert(await golfEngage.isDisabled() && !await golfEngage.isChecked());
  await page.keyboard.press('Escape');
  await center.waitFor({ state: 'hidden' });
  assert.equal(await page.inputValue('#baroEmail'), 'test@example.com');

  // 오프라인에서도 철회할 수 있다. 통계 재동의는 이전 선택을 복구하지 않는다.
  await ctx.setOffline(true);
  await page.waitForFunction(() => !navigator.onLine);
  await tap('#baroUsage');
  await action('decline');
  await center.waitFor({ state: 'hidden' });
  assert.equal(events.length, 0);
  await ctx.setOffline(false);
  await page.waitForFunction(() => navigator.onLine);
  await tap('#baroUsage');
  await stats.tap();
  assert(!await replay.isChecked());
  assert(!await engagement.isChecked());
  assert(await accept.isDisabled());
  await action('age');
  assert(await accept.isDisabled());
  await action('overseas');
  assert(await accept.isEnabled());
  assert.equal(events.length, 0);
  await action('accept');
  await center.waitFor({ state: 'hidden' });
  assert.match(await page.locator('#baroUsageStatus').innerText(), /공유하고 있어요/);
  await tap('#sheetBody [data-close]');
  await page.setViewportSize({ width: 390, height: 844 });
  await tap('#tabs [data-r="home"]');
  await page.locator('#view [data-start]').waitFor();
  await page.reload();
  assert(!await center.isVisible());
  assert(!await page.locator('#baroInvite').isVisible());
  await tap('#view [data-min="10"]');
  await tap('#view [data-min="5"]');
  await tap('#view [data-min="5"]');
  await tap('#view [data-routine]');
  await tap('#sheetBody [data-close]');
  await expectCounts({ routine_previewed: 1, routine_selection_changed: 2, workout_started: 0 });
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
  await tap('#quit');
  await tap('#quit');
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
  for (const ms of [450, 250, 100]) { await tap('#gSwing'); await delay(ms); }
  await page.locator('.gfive-result').waitFor();
  await expectCounts({ baro_tour_entered: 1, baro_tour_play_resumed: 1, baro_tour_play_started: 0,
    baro_tour_shot_taken: 1, baro_tour_play_finished: 1 });
  await delay(800); // 결과가 뜬 직후에는 스윙의 연속 탭을 버리는 구간이 있다.
  await tap('.gfive-result [data-g="caddie"]');
  await tap('.gfive-result [data-g="caddie"]');
  await expectCounts({ baro_tour_caddie_changed: 2 });
  await tap('.gfive-result [data-g="five"]');
  await expectCounts({ baro_tour_play_started: 1, baro_tour_play_finished: 1 });

  assert(!JSON.stringify(events).includes(marker));
  assert(!JSON.stringify(events).includes('test@example.com'));
  const allowed = new Set(['service', 'schema_version', 'display_mode', 'action_id', 'screen_id', 'entry_type', 'visitor_type', 'identity_scope']);
  for (const event of events) {
    assert.equal(event.user_id, undefined);
    assert.equal(event.event_properties.service, 'baro-align');
    assert.equal(event.event_properties.visitor_type, 'guest');
    assert.equal(event.event_properties.identity_scope, 'guest_app');
    assert.equal(event.event_properties.entry_type, 'unmarked');
    for (const prop of Object.keys(event.event_properties)) assert(allowed.has(prop), prop);
  }
  assert.equal(new Set(events.map(e => e.insert_id)).size, events.length);
  await expectCounts({ [firstHome]: 0 });
  console.log('ok   모바일 게스트 동의, 루틴, 중단·부분 저장·복구·완료, 도감, 투어, 민감정보 제외');
  await ctx.close();
}

// Firebase와 CDN만 대체한다. 가입 화면, 참여 설정, G&S 전달·대기열은 배포 코드를 거친다.
async function verifyFirstHome(browser, scenario) {
  const { ctx, page, tap, events, expectCounts } = await fixture(browser);
  const script = body => ({ body, contentType: 'text/javascript' });
  await page.route(base + 'vendor/account/firebase.js', route => route.fulfill(script(`
    export function connect(_, observe) {
      const user = { uid: 'SyntheticBaro01', email: 'tester@example.test', verified: true };
      let current = sessionStorage.signedIn ? user : null;
      return {
        current: () => current, ready: Promise.resolve().then(() => observe(current)),
        login() { sessionStorage.signedIn = '1'; observe(current = user); },
        logout() { delete sessionStorage.signedIn; observe(current = null); },
        enrolled: () => !!sessionStorage.joined,
        join() { sessionStorage.joined = '1'; return ${scenario !== 'other-device'}; },
        readConsent: () => JSON.parse(sessionStorage.receipt || 'null') ||
          (${scenario === 'syncing'} ? { golf: 1, baro: 0, link: false, revision: 1 } : null),
        async saveConsent(revision, value) {
          if (${scenario === 'syncing'}) await new Promise(resolve => { window.finishSync = resolve; });
          const next = { ...value, revision: revision + 1 };
          sessionStorage.receipt = JSON.stringify(next);
          return next;
        }
      };
    }
  `)));
  await page.route('https://cdn.amplitude.com/script/*.experiment.js', route => route.fulfill(script(
    'window.webExperiment = { setConsentStatus() {}, trackEvent() {} };')));
  await page.route('https://cdn.amplitude.com/engagement-browser/prod/index.min.js.gz', route => route.fulfill(script(`
    window.guideEvents = [];
    window.engagement = {
      boot: () => window.finishBoot ? undefined : new Promise(resolve => { window.finishBoot = resolve; }),
      forwardEvent: event => window.guideEvents.push(event),
      shutdown() {}
    };
  `)));
  async function login() {
    await page.fill('#baroEmail', 'tester@example.test');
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
      await tap('#tabs [data-r="home"]');
      await waitForView('home', 2);
    } else await waitForView('home');
    // SDK가 준비된 뒤 화면 관찰과 전달이 일어날 프레임까지 확인한다.
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  }
  async function assertDelivery(expected, local = expected) {
    await expectCounts({ [firstHome]: expected });
    const forwarded = await page.evaluate(name => window.guideEvents.filter(e => e.event_type === name), firstHome);
    assert.equal(forwarded.length, local);
    for (const e of forwarded) assert.equal(e.event_properties.service, 'baro-align');
    for (const e of events.filter(e => e.event_type === firstHome)) {
      assert.equal(e.event_properties.service, 'baro-align');
      assert.equal(e.event_properties.visitor_type, 'member');
      assert.match(e.user_id, /^[a-f0-9]{64}$/);
    }
    assert.doesNotMatch(JSON.stringify([events, forwarded]), /SyntheticBaro01|tester@|SyntheticPass/);
  }

  await page.goto(base);
  await tap('[data-consent=decline]');
  await tap('#settingsLink');
  await tap('#accountOpen');
  await login();
  await tap('#baroJoin');
  await page.locator('#baroCompare').waitFor();
  if (scenario === 'declined') {
    await tap('#baroDecline');
    await backHome();
    await tap('#settingsLink');
    await tap('#accountOpen');
    assert.equal(events.length, 0);
  }
  await tap('#baroUsage');
  await tap('[data-choice="baro:stats"]');
  await tap('[data-consent=options]');
  await tap('[data-choice="baro:engage"]');
  for (const action of ['age', 'overseas', 'accept']) await tap('[data-consent=' + action + ']');
  const syncing = scenario === 'syncing';
  await expectCounts({ service_opened: syncing ? 0 : 1, [firstHome]: 0 });
  assert.equal(await page.evaluate(() => !!window.guideEvents), false);
  await backHome();
  if (syncing) {
    await page.waitForFunction(() => !!window.finishSync);
    assert.equal(events.length, 0);
    await page.evaluate(() => window.finishSync());
    await expectCounts({ service_opened: 1 });
  }
  await finishBoot();
  if (syncing) {
    await assertDelivery(1);
    console.log('ok   골퍼 메이커의 기존 동의가 있어 회원 동기화가 늦어져도 첫 홈에서 확인 후 한 번만 안내');
  } else if (scenario === 'new') {
    await assertDelivery(1);
    await tap('#view [data-min="5"]');
    await tap('#settingsLink');
    await tap('#accountOpen');
    await tap('#baroLogout');
    await login();
    await page.locator('#baroCompare').waitFor();
    await backHome();
    await waitForView('home', 2);
    await expectCounts({ service_opened: 2 });
    await assertDelivery(1);
    await page.reload();
    await finishBoot(1);
    await assertDelivery(1, 0);
    console.log('ok   신규 회원 첫 홈에서 HTTP·G&S 각 1회, 재로그인과 새로고침 중복 없음');
  } else {
    await assertDelivery(0);
    console.log('ok   ' + ({
      declined: '첫 홈 이후 참여한 회원에게 가입 안내 소급 없음',
      'other-device': '다른 기기에서 먼저 가입한 회원에게 가입 안내 중복 없음',
      'left-home': 'G&S 준비 중 도감으로 이동한 뒤 홈에 돌아와도 가입 안내 없음'
    })[scenario]);
  }
  await ctx.close();
}

(async () => {
  const executablePath = process.env.SMOKE_CHROME || process.env.CHROME_BIN;
  const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
  try {
    await verify(browser);
    for (const scenario of ['declined', 'other-device', 'left-home', 'syncing', 'new']) await verifyFirstHome(browser, scenario);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

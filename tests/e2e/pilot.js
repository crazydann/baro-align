// 시범 서비스의 실제 참여 버튼을 사용한다. 새 브라우저 프로필에서만 실행한다.
'use strict';
const assert = require('node:assert/strict');
const isolated = new WeakSet();

// 처음에는 홈이 바로 보이고, 상세 참여 설정은 선택해서 연다.
async function checkFirstNotice(page) {
  const dialog = page.locator('#consent-center[open]');
  await page.locator('#view .home-shell').waitFor();
  assert.equal(await dialog.count(), 0);
  assert.equal(await page.locator('#guestAnalysis, dialog[open]').count(), 0);
  assert(await page.locator('#trialQuick').isEnabled());
  assert(await page.locator('#view [data-start]').first().isEnabled());
  // The settings entry point is exercised separately through #baroUsage.
  await page.evaluate(() => window.ConsentCenter.open());
  await dialog.waitFor();
  assert.equal(await page.locator('dialog[open]').count(), 1);
  const intro = await dialog.locator('#cc-intro').innerText();
  assert.match(intro, /사용자 행동을 추적해 서비스를 개선하는 비영리 시범 서비스/);
  assert.doesNotMatch(intro, /Amplitude/i);
  const transfer = await dialog.locator('.cc-transfer').innerText();
  assert.match(transfer, /Amplitude, Inc\. \(미국\)/);
  assert.match(transfer, /privacy@amplitude\.com/);
  assert.equal(await page.locator('#baroInvite, #baroInviteSetup, #baroInviteDecline').count(), 0);
  const background = await page.locator('body > :visible:not(#consent-center)').allInnerTexts();
  assert.doesNotMatch(background.join('\n'), /시범 서비스|시범 참여|참여 안내|가상 광고|이용 통계 공유|사용자 행동을 추적/);
}

async function acceptPilot(page) {
  assert(isolated.has(page.context()) || await page.evaluate(() => !navigator.onLine),
    '모의 수신기나 오프라인 프로필 없이 시범 참여할 수 없어요.');
  const dialog = page.locator('#consent-center[open]');
  if (!await dialog.isVisible()) await page.evaluate(() => window.ConsentCenter.open());
  await dialog.locator('[data-choice=all]').click();
  const accept = dialog.locator('[data-consent=accept]');
  assert(await accept.isDisabled());
  await dialog.locator('[data-consent=age]').click();
  assert(await accept.isDisabled());
  await dialog.locator('[data-consent=overseas]').click();
  await accept.click();
  await dialog.waitFor({ state: 'hidden' });
}

// 참여 전 내려받는 Web Experiment는 프로젝트에 맞는 정적 스크립트만 로컬에서 대체한다.
async function mockExperiment(context, totals) {
  // 외부 쓰기를 막고, 식별 정보 없이 일별 개수만 증가시키는지 검사한다.
  await context.route('https://firestore.googleapis.com/v1/projects/golfer-maker-mvp/databases/(default)/documents:commit', route => {
    const req = route.request();
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, *' };
    if (req.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    assert.equal(req.method(), 'POST');
    for (const key of ['authorization', 'cookie', 'referer']) assert.equal(req.headers()[key], undefined);
    const payload = req.postDataJSON();
    assert.deepEqual(Object.keys(payload), ['writes']);
    assert(payload.writes.length > 0);
    const paths = new Set();
    for (const write of payload.writes) {
      const { name } = write.update;
      const match = /^projects\/golfer-maker-mvp\/databases\/\(default\)\/documents\/pilotTotals\/baro\/days\/\d+\/(counters|guestCounters)\/((?:event|screen|view|content|action|reach|visit)_[a-zA-Z0-9_]+|guest_(?:new_browser|returning_browser|retained_d(?:1|7|28)))$/.exec(name);
      assert(match, 'Unexpected counter path');
      const [, collection, metric] = match;
      const retention = metric.startsWith('guest_');
      if (retention) assert.equal(collection, 'guestCounters');
      paths.add(retention ? 'retention' : /^(action|view)_id_trialStart(10|30)$/.test(metric) ? 'trial:' + collection : collection);
      const n = write.updateTransforms[0].increment.integerValue;
      assert(Number.isInteger(+n) && +n >= 1 && +n <= 500);
      assert.deepEqual(write, { update: { name }, updateMask: { fieldPaths: [] },
        updateTransforms: [{ fieldPath: 'count', increment: { integerValue: n } }] });
      if (totals && !(retention && totals.rejectRetention)) {
        const counts = totals[collection];
        counts.set(metric, (counts.get(metric) || 0) + Number(n));
      }
    }
    assert.equal(paths.size, 1, '회원·비회원·재방문은 각각 별도로 전송해야 해요.');
    if (paths.has('retention') && totals?.rejectRetention) {
      totals.rejected += payload.writes.length;
      return route.fulfill({ headers, status: 403, json: { error: { status: 'PERMISSION_DENIED' } } });
    }
    return route.fulfill({ headers, json: {} });
  });
  const config = require('node:fs').readFileSync(require.resolve('../../vendor/account/config.js'), 'utf8');
  const key = config.match(/projectKey: '([a-f0-9]{32})', region: 'US'/)[1];
  await context.route(`https://cdn.amplitude.com/script/${key}.experiment.js`, route => {
    const request = route.request();
    assert.equal(request.method(), 'GET');
    assert.equal(request.resourceType(), 'script');
    assert.equal(request.headers().referer, undefined);
    return route.fulfill({ contentType: 'text/javascript', body: `
      window.webExperiment = {
        isStub: true, trackEvent() {},
        setConsentStatus(status) { this.isStub = status !== 'granted' }
      };
    ` });
  });
}

// 합성 참여자의 분석은 로컬에서만 수신한다. 실제 Replay, G&S, 실험 서버에는 접근하지 않는다.
async function mockPilot(context, events = [], resent = [], totals) {
  const seen = new Map();
  const headers = { 'Access-Control-Allow-Origin': 'https://crazydann.github.io', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, *' };
  await context.route('https://api2.amplitude.com/2/httpapi', route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    const batch = req.postDataJSON().events;
    // Amplitude keeps one event per insert_id. A row that a reload cancelled
    // can be resent from the next page (3차 안내); it must be the same row.
    for (const event of batch) {
      assert.notEqual(event.event_type, 'guest_daily_metric', '비회원 합계는 서버에서만 내보내야 해요.');
      assert.notEqual(event.event_type, 'guest_live_metric', '비회원 당일 누계는 서버에서만 내보내야 해요.');
      const prior = seen.get(event.insert_id);
      if (prior) {
        assert.deepEqual(event, prior, '재전송한 이벤트가 바뀌었어요: ' + event.event_type);
        resent.push(event.event_type);
        continue;
      }
      seen.set(event.insert_id, event);
      events.push(event);
    }
    return route.fulfill({ headers, json: { code: 200, events_ingested: batch.length } });
  });
  await context.route('https://sr-client-cfg.amplitude.com/config/**', route => route.fulfill({
    headers, json: { configs: { sessionReplay: { sr_sampling_config: { capture_enabled: false } } } }
  }));
  // 기능 플래그는 배정 없이 기본 동작으로 둔다. 요청 형식은 product-standards/capture.py가 검사한다.
  const flag = body => route => route.request().method() === 'OPTIONS' ?
    route.fulfill({ headers, status: 204 }) : route.fulfill({ headers, json: body });
  await context.route('https://flag.lab.amplitude.com/sdk/v2/flags**', flag([]));
  await context.route('https://api.lab.amplitude.com/sdk/v2/vardata**', flag({}));
  const script = body => route => route.fulfill({ contentType: 'text/javascript', body });
  await mockExperiment(context, totals);
  await context.route('https://cdn.amplitude.com/engagement-browser/prod/index.min.js.gz',
    script('window.engagement = { boot() {}, forwardEvent() {}, shutdown() {} };'));
  isolated.add(context);
}

module.exports = { acceptPilot, mockPilot, mockExperiment, checkFirstNotice };

// 선택적 이용 통계 검사 — node tests/portfolio.test.js. 실제 네트워크와 계정을 쓰지 않는다.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const modulePath = require.resolve('../vendor/account/portfolio.js');
const portfolio = require(modulePath);
const uid = 'demoSharedMember01';
const verified = 'verified+player@example.test';
const expected = '8b23d8c5374605f8229100d40884c5d040b3440fba42b298965cee27af847fa1';
const project = { projectKey: 'only-this-app', region: 'US' };
const open = 'service_opened', complete = 'workout_completed';

function fixture(settings = project, location = {}, storage = new Map()) {
  const calls = [], auth = { current: uid };
  const env = {
    location: { origin: 'https://crazydann.github.io', pathname: '/baro-align/', hash: '#invite=private', ...location },
    navigator: { onLine: true },
    matchMedia: () => ({ matches: false }),
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key)
    },
    fetch: async (url, request) => {
      calls.push({ url, ...request, body: JSON.parse(request.body) });
      return { ok: true };
    }
  };
  const member = () => auth.current;
  return { client: portfolio.create(settings, member, env, undefined, id => id === auth.current ? verified : null), member, auth, storage, env, calls };
}

async function check() {
  const window = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../vendor/amplitude/client.js'), 'utf8'), { window });
  vm.runInNewContext(fs.readFileSync(modulePath, 'utf8'), { window });
  assert.equal(window.BaroPortfolio.create().configured, false);
  assert.equal(await portfolio.userId(uid), expected);
  assert.notEqual(await portfolio.userId(uid.toLowerCase()), expected);
  for (const invalid of ['private@example.test', null, '', ' ' + uid, uid + '\n', 'x'.repeat(129), [uid]]) {
    await assert.rejects(portfolio.userId(invalid));
  }
  console.log('ok   브라우저와 Node 모듈 지원 · 공통 UID의 대소문자 보존과 SHA-256 예시 일치');

  for (const f of [fixture({}), fixture({ projectKey: '', region: 'EU' }), fixture({ ...project, projectKey: ' ' }),
    fixture({ ...project, projectKey: 'AIzaFirebaseKey' }), fixture({ ...project, region: 'unknown' }),
    fixture({ ...project, region: 'constructor' }), fixture(project, { origin: 'http://localhost' }),
    fixture(project, { pathname: '/golfer_maker/' }), fixture(project, { pathname: '/baro-align/tests/' })]) {
    let reads = 0;
    f.env.localStorage.getItem = () => { reads++; return 'yes'; };
    assert.equal(f.client.configured, false);
    assert.equal(f.client.isEnabled(), false);
    assert.equal(f.client.setConsent(true), false);
    assert.equal(await f.client.record(open), false);
    assert.equal(reads + f.storage.size + f.calls.length, 0);
  }
  console.log('ok   미설정 키, Firebase 키, 잘못된 리전, 개발 환경과 다른 서비스에서는 저장소 조회나 전송 없음');

  {
    const { auth, client, storage, calls } = fixture();
    storage.set('gm-usage-v1-' + uid, 'yes');
    assert.equal(client.configured, true);
    for (auth.current of [null, undefined, 'private@example.test', { uid }]) {
      assert.equal(client.setConsent(true), false);
      assert.equal(await client.record(open), false);
    }
    auth.current = uid;
    for (const value of ['yes', 1, 'true', 'false', {}, null]) assert.equal(client.setConsent(value), false);
    assert.equal(client.isEnabled(), false);
    assert.equal(await client.record(complete), false);
    assert.equal(client.setConsent(true), true);
    assert.equal(client.isEnabled(), true);
    assert.equal(fixture(project, {}, storage).client.isEnabled(), true);
    assert.equal(fixture({ ...project, region: 'EU' }, {}, storage).client.isEnabled(), false);
    assert.equal(fixture({ ...project, projectKey: 'another-app' }, {}, storage).client.isEnabled(), false);
    assert.equal(fixture().client.isEnabled(), false);
    auth.current = 'anotherMember';
    assert.equal(client.isEnabled(), false);
    assert.equal(await client.record(complete), false);
    assert.equal(client.setConsent(true), true);
    assert.equal(client.setConsent(false), true);
    auth.current = uid;
    assert.equal(client.isEnabled(), true);
    assert.deepEqual(calls, []);
    assert.equal(client.setConsent(false), true);
    assert.deepEqual([...storage], [['gm-usage-v1-' + uid, 'yes']]);
  }
  {
    // 같은 계정이 두 앱에 가입했더라도 이 앱에서 다른 앱을 대신해 참여할 수 없다.
    const { client, calls, storage } = fixture();
    storage.set('portfolio.joined.v3.golf.' + uid, 'US:peer-app');
    client.bindConsentCloud(() => null);
    const form = client.choice();
    assert(form.pending && form.paired);
    for (let baro = 1; baro < 15; baro++) {
      assert.equal(form.save({ baro, golf: 0, link: false }, true), false);
    }
    assert.equal(form.save({ baro: 15, golf: 0, link: false }), false);
    assert.equal(form.save({ baro: 15, golf: 15, link: true }, true), false);
    assert.equal(client.setConsent(true), false);
    assert.equal(client.choice().pending, true);
    assert.deepEqual(calls, []);
  }
  console.log('ok   회원별 · 기기별 명시적 동의만 적용 · 다른 앱의 동의와 분리 · 소급 전송 없음');

  {
    const { client, env, calls, storage } = fixture();
    const workoutKey = 1701234567890, spoof = 'a'.repeat(64);
    const detail = { workoutKey, workout_session_id: spoof, message: 'private error text' };
    const last = () => calls.at(-1).body.events[0].event_properties;
    env.document = { querySelector: q => q === '#play:not([hidden])' ? {} : null, getElementById: () => null };
    assert(client.setConsent(true));
    assert(await client.record('workout_started', {
      ...detail, entry_point: 'private input', planned_minutes: '10', traffic_class: 'qa',
    }));
    for (const field of ['entry_point', 'planned_minutes', 'traffic_class']) assert(!(field in last()));
    for (const minutes of [5, 10, 30, 60]) {
      assert(await client.record('workout_started', { ...detail, planned_minutes: minutes, entry_point: 'trial_result' }));
      assert.equal(last().planned_minutes, minutes);
      assert.equal(last().entry_point, 'trial_result');
    }
    const id = last().workout_session_id;
    assert.match(id, /^[0-9a-f]{64}$/);
    assert.notEqual(id, spoof);
    for (const error_category of ['quota_exceeded', 'storage_blocked', 'newer_version', 'storage_error']) {
      assert(await client.record('workout_save_failed', { ...detail, finished: true, error_category }));
      assert.equal(last().error_category, error_category);
      assert.equal(last().workout_session_id, id);
      assert(!('finished' in last()));
    }
    assert(await client.record('workout_save_failed', { ...detail, error_category: 'private input' }));
    assert(!('error_category' in last()));
    for (const name of ['workout_completed', 'page_exited']) {
      assert(await client.record(name, { ...detail, error_category: 'quota_exceeded' }));
      assert(!('error_category' in last()));
      assert.equal(last().workout_session_id, id);
    }
    assert.equal(last().exit_reason, 'completed');
    const restored = fixture(project, {}, storage);
    restored.env.document = { querySelector: () => null, getElementById: () => null };
    for (const name of ['workout_save_failed', 'workout_partial_saved']) {
      assert(await restored.client.record(name, { ...detail, error_category: 'quota_exceeded' }));
      const props = restored.calls.at(-1).body.events[0].event_properties;
      assert.equal(props.workout_session_id, id);
      assert.equal(props.screen_id, 'home');
    }
    assert(await restored.client.record('page_exited'));
    assert(!('workout_session_id' in restored.calls.at(-1).body.events[0].event_properties));
    assert.doesNotMatch(JSON.stringify([...calls, ...restored.calls]), /workoutKey|1701234567890|private error text|private input/);
  }
  console.log('ok   실패 분류와 운동 회차는 허용한 이벤트에만 전송 · 직접 복구 시 시작과 연결하고 홈 이탈은 분리');

  // Hold the SDK boot notification until the original screen or consent may be gone.
  for (const mode of ['member', 'stats-only', 'no-marketing', 'private-url', 'hidden', 'offline', 'switched',
    'revoked', 'marketing-revoked']) {
    const { client, env, auth } = fixture(project, { hash: '#home' });
    const boot = Promise.withResolvers();
    let frame, bridge, ready = false, seen = 0;
    env.document = { querySelector: () => null, getElementById: () => null };
    env.MutationObserver = class { observe() {} disconnect() {} };
    env.requestAnimationFrame = next => { frame = next; return 1; };
    env.cancelAnimationFrame = () => { frame = null; };
    env.ProductEngagement = { start(options) {
      bridge = options;
      boot.resolve();
      return { get ready() { return ready; }, forward() {}, visible() {} };
    } };
    if (mode === 'private-url') env.location.search = '?test=1';
    if (mode === 'stats-only' || mode === 'no-marketing') {
      // SDK의 부분 허용 상태는 클라우드에 연결하지 않은 테스트 인스턴스에서만 재현한다.
      assert.equal(client.setConsent(true), true);
      if (mode === 'no-marketing') assert.equal(client.setEngagement(true), true);
      client.activate();
      assert.equal(client.marketingEnabled(), false);
    } else {
      assert.equal(client.choice().save({ baro: 15, golf: 0, link: false }, true), true);
      assert.equal(client.marketingEnabled(), true);
    }
    assert.equal(await client.record('first_login_home_viewed'), false);
    assert.equal(await client.record('pilot_first_login_home_viewed'), false);
    client.onMemberGuideView('home', () => { seen++; });
    frame();
    if (mode === 'stats-only' || mode === 'private-url') {
      assert.equal(bridge, undefined);
      assert.equal(seen, 0);
      continue;
    }
    await client.record(complete);
    const timeout = setTimeout(() => boot.reject(Error('Guide did not start')), 3000);
    try { await boot.promise } finally { clearTimeout(timeout) }
    assert.ok(bridge);
    assert.equal(bridge.userId, '1c4db275c7f97929702a41752b21ff67eb64bafd91dd09cf50ffa16ae4a7acbe');
    assert.equal(seen, 0);
    if (mode === 'hidden') env.document.hidden = true;
    if (mode === 'offline') env.navigator.onLine = false;
    if (mode === 'switched') auth.current = 'anotherMember';
    if (mode === 'revoked') client.setEngagement(false);
    if (mode === 'marketing-revoked') {
      assert.equal(client.setEngagement(false), true);
      assert.equal(client.setEngagement(true), true);
      assert.equal(client.engagementEnabled(), true);
      assert.equal(client.marketingEnabled(), false);
    }
    ready = true;
    bridge.onReady();
    frame?.();
    bridge.onReady();
    frame?.();
    assert.equal(seen, mode === 'member' ? 1 : 0, mode);
  }
  console.log('ok   가이드 준비 시점에 회원·가상 광고 테스트 동의·화면·온라인 상태를 다시 확인하고 한 번만 실행');

  {
    const { client, env, calls } = fixture(project, { pathname: '/baro-align/index.html' });
    client.setConsent(true);
    const start = Date.now();
    assert.deepEqual(await Promise.all([client.record(open), client.record(open)]), [true, false]);
    client.setConsent(true);
    assert.equal(await client.record(open), false);
    for (const name of ['unknown', 'golfer_created', 'constructor', [complete]]) assert.equal(await client.record(name), false);
    env.navigator.standalone = true;
    assert.equal(await client.record(complete, { email: 'member@example.test', hash: env.location.hash, form: 80 }), true);
    env.navigator.standalone = false;
    env.matchMedia = query => ({ matches: query === '(display-mode: standalone)' });
    assert.equal(await client.record(complete), true);
    assert.equal(calls.length, 3);
    const ids = new Set();
    for (const [i, call] of calls.entries()) {
      assert.equal(call.url, 'https://api2.amplitude.com/2/httpapi');
      assert.equal(call.method, 'POST');
      assert.equal(call.credentials, 'omit');
      assert.equal(call.referrerPolicy, 'no-referrer');
      assert.equal(call.redirect, 'error');
      assert.deepEqual(call.headers, { 'Content-Type': 'application/json' });
      const { time, insert_id, session_id, device_id } = call.body.events[0];
      assert.match(device_id, /^[a-f0-9-]{36}$/);
      assert.equal(device_id, calls[0].body.events[0].device_id);
      assert.equal(session_id, calls[0].body.events[0].time);
      assert(Number.isSafeInteger(time) && time >= start && time <= Date.now());
      assert.match(insert_id, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
      ids.add(insert_id);
      assert.deepEqual(call.body, { api_key: project.projectKey, events: [{
        app_version: '8.42', event_id: i + 1, user_id: verified, event_type: i ? complete : open, time, insert_id, device_id, session_id,
        // No IP field or geolocation directive, including first open.
        platform: 'Web',
        event_properties: { service: 'baro-align', schema_version: 1, display_mode: i ? 'standalone' : 'browser',
          entry_type: 'unmarked', visitor_type: 'member', identity_scope: 'member_app' }
      }] });
    }
    assert.equal(ids.size, calls.length);
    // The rejected form field, not the word inside "platform".
    assert.doesNotMatch(JSON.stringify(calls), /demoSharedMember01|member@|invite|"form"|github\.io/);
  }
  console.log('ok   앱 시작 한 번 · 운동 완료별 고유 UUID · 지정한 Amplitude 프로젝트 한 곳에 공통 필드만 전송');

  {
    const { client, auth, env, calls, storage } = fixture();
    client.setConsent(true);
    const pending = client.record(complete);
    client.setConsent(false);
    client.setConsent(true);
    assert.equal(await pending, false);
    const signedOut = client.record(complete);
    client.reset();
    assert.equal(await signedOut, false);
    const switched = client.record(complete);
    auth.current = 'anotherMember';
    client.setConsent(true);
    assert.equal(await switched, false);
    const otherTab = fixture(project, {}, storage);
    auth.current = uid;
    const revoked = client.record(complete);
    otherTab.client.setConsent(false);
    assert.equal(await revoked, false);
    client.setConsent(true);
    const disconnected = client.record(complete);
    env.navigator.onLine = false;
    assert.equal(await disconnected, false);
    assert.equal(await client.record(complete), false);
    assert.deepEqual(calls, []);
    env.navigator.onLine = true;
    let aborted = false;
    env.fetch = async (_, request) => {
      client.setConsent(false);
      aborted = request.signal.aborted;
      return { ok: true };
    };
    assert.equal(await client.record(complete), false);
    assert.equal(aborted, true);
  }
  console.log('ok   전송 직전 동의 철회 · 로그아웃 · 계정 전환 · 다른 탭의 철회 · 오프라인 감지 · 전송 중 취소');

  {
    const { client, calls, env, storage } = fixture({ ...project, region: 'EU' });
    const fail = () => { throw Error('unavailable'); };
    const offline = portfolio.create(project, fail, env);
    assert.equal(offline.isEnabled(), false);
    assert.equal(await offline.record(complete), false);
    client.setConsent(true);
    assert.equal(await client.record(complete), true);
    assert.equal(calls[0].url, 'https://api.eu.amplitude.com/2/httpapi');
    env.fetch = fail;
    assert.equal(await client.record(complete), false);
    env.fetch = async () => ({ ok: false });
    assert.equal(await client.record(complete), false);
    env.localStorage.removeItem = fail;
    assert.equal(client.setConsent(false), false);
    assert.equal(client.isEnabled(), false);
    assert.equal(await client.record(complete), false);
    env.localStorage.getItem = env.localStorage.setItem = fail;
    assert.equal(client.setConsent(true), false);
    assert.equal(client.isEnabled(), false);
    assert.equal(await client.record(open), false);
    assert.equal(calls.length, 1);
    // 8.28: the transient network failure waits for a later visit of the same
    // participation, without the email. A failed response is not kept.
    assert.equal(storage.size, 2);
    const kept = JSON.parse(storage.get('baro-align.analytics.retry.v1'));
    assert.equal(kept.rows.length, 1);
    assert.equal(kept.rows[0].event_type, complete);
    assert.ok(!('user_id' in kept.rows[0]) && !JSON.stringify(kept).includes('@'));
  }
  console.log('ok   EU 전송 경로 · 저장소와 통신 오류 시 중단 · 일시 실패만 이메일 없이 재전송 대기');
}
check().catch(error => { console.error(error); process.exitCode = 1; });

// demo-golfer-maker의 Auth와 Firestore 에뮬레이터를 띄운 뒤 node tests/e2e/accounts.js
// BARO_AUTH_ONLY=1은 로컬 점검용이다. 이때는 Firestore 규칙·트랜잭션을 검증하지 않는다.
'use strict';
const assert = require('node:assert/strict');
const { mockExperiment } = require('./pilot');
const fs = require('node:fs'), http = require('node:http'), path = require('node:path');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const AUTH = 'http://127.0.0.1:9099', STORE = 'http://127.0.0.1:8080', PROJECT = 'demo-golfer-maker';
const ROOT = path.resolve(__dirname, '../..'), MOUNT = '/baro-align/', GUEST = 'baro.v1';
const config = { firebase: { projectId: PROJECT, apiKey: 'demo-key', appId: '1:123:web:baro' }, emulator: true, amplitude: {} };
const authOnly = process.env.BARO_AUTH_ONLY === '1';
const memory = new Map(), writes = [], errors = [];
const account = 'baro-' + randomUUID() + '@example.test', password = 'Test-' + randomUUID(), reset = 'New-' + randomUUID();

// 로컬 단독 검사에서도 기본 SDK의 인증과 바로의 계정 어댑터는 그대로 거친다.
// 두 브라우저가 같은 문서를 읽도록 Firestore 함수만 메모리 저장소에 연결한다.
const memoryStore = `
  const doc = (_, ...parts) => parts.join('/');
  const serverTimestamp = () => Date.now();
  async function getDoc(key) {
    const data = await window.testGetDoc(key);
    if (data?.updatedAt) { const t = data.updatedAt; data.updatedAt = { toMillis: () => t }; }
    return { exists: () => !!data, data: () => data };
  }
  async function runTransaction(_, run) {
    const pending = [];
    const result = await run({ get: getDoc, set: (key, data) => pending.push([key, data]), delete: key => pending.push([key, null]) });
    for (const write of pending) await window.testSetDoc(...write);
    return result;
  }`;

// 실제 파일 서버를 127.0.0.1에만 연다. 서비스 워커가 받는 설정과 CSP도 테스트용이다.
function serve(req, res) {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
  const file = pathname.startsWith(MOUNT) ? pathname.slice(MOUNT.length) || 'index.html' : '';
  const send = (type, body) => { res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
  const js = 'text/javascript; charset=utf-8';
  if (file === 'vendor/account/config.js') return send(js, 'window.BaroConfig=' + JSON.stringify(config) + ';');
  if (authOnly && file === 'vendor/account/firebase.js') {
    const adapter = fs.readFileSync(path.join(ROOT, file), 'utf8');
    return send(js, adapter.replace(/doc,\s*getDoc,\s*serverTimestamp,\s*runTransaction/, '') + memoryStore);
  }
  if (file === 'index.html') {
    const html = fs.readFileSync(path.join(ROOT, file), 'utf8')
      .replace(/connect-src [^;"]+/, "connect-src 'self' http://127.0.0.1:*")
      .replace(/frame-src [^;"]+/, "frame-src 'self' http://127.0.0.1:*");
    return send('text/html; charset=utf-8', html);
  }
  const types = { '.js': js, '.mjs': js, '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2',
    '.wasm': 'application/wasm', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
  if (!/^(?:(?:icons|models|vendor)\/[\w./-]+|[\w.-]+)$/.test(file) || file.includes('..')) return res.writeHead(404).end();
  fs.readFile(path.join(ROOT, file), (err, data) => err ? res.writeHead(404).end() :
    send(types[path.extname(file)] || 'application/octet-stream', data));
}

// 메일 본문이나 인증 링크를 열지 않고 에뮬레이터에 생성된 해당 메일의 코드만 사용한다.
async function request(url, body, admin = false) {
  const headers = { 'Content-Type': 'application/json' };
  if (admin) headers.Authorization = 'Bearer owner';
  const r = await fetch(url, { method: body ? 'POST' : 'GET', body: JSON.stringify(body), headers,
    redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (admin && r.status === 404 && url.startsWith(STORE + '/')) return null;
  assert.ok(r.ok, new URL(url).pathname + ' HTTP ' + r.status);
  return r.json();
}
const identity = AUTH + '/identitytoolkit.googleapis.com/v1';
async function uidOf(email) {
  const { users } = await request(identity + '/projects/' + PROJECT + '/accounts:lookup', { email: [email] }, true);
  assert.equal(users?.length, 1);
  return users[0].localId;
}
async function applyCode(type) {
  const inbox = AUTH + '/emulator/v1/projects/' + PROJECT + '/oobCodes';
  for (let i = 0; i < 50; i++) {
    const { oobCodes } = await request(inbox);
    const code = oobCodes.find(x => x.email === account && x.requestType === type);
    if (code) {
      const body = { oobCode: code.oobCode }, verify = type === 'VERIFY_EMAIL';
      if (!verify) body.newPassword = reset;
      return request(identity + '/accounts:' + (verify ? 'update' : 'resetPassword') + '?key=demo-key', body);
    }
    await delay(100);
  }
  assert.fail('에뮬레이터 메일 없음 · ' + type);
}
const docKey = (group, uid) => 'services/baro-align/' + group + '/' + uid;
const read = (group, uid) => readDocument(docKey(group, uid));
async function readDocument(key) {
  if (authOnly) return memory.get(key) || null;
  const result = await request(STORE + '/v1/projects/' + PROJECT + '/databases/(default)/documents/' + key, undefined, true);
  const decode = fields => Object.fromEntries(Object.entries(fields).map(([k, v]) =>
    [k, v.mapValue ? decode(v.mapValue.fields) :
      v.integerValue != null ? Number(v.integerValue) : v.stringValue ?? v.booleanValue ?? v.timestampValue]));
  return result && decode(result.fields);
}

// Only the demo emulator can seed the previous notice. Read and replace it
// through the app's normal authenticated adapter, preserving the old receipt.
async function seedPriorConsent(key, time) {
  const paths = [key, key + '/receipts/1'], version = '20261216-pilot-v1';
  if (authOnly) {
    for (const path of paths) memory.set(path, { version, revision: 1, updatedAt: time,
      golf: 0, baro: 15, link: false, since: { golf: 0, baro: time } });
    return;
  }
  const root = 'projects/' + PROJECT + '/databases/(default)/documents';
  const fields = {
    version: { stringValue: version }, revision: { integerValue: '1' }, link: { booleanValue: false },
    baro: { integerValue: '15' }, golf: { integerValue: '0' }, updatedAt: { timestampValue: new Date(time).toISOString() },
    since: { mapValue: { fields: { baro: { integerValue: String(time) }, golf: { integerValue: '0' } } } },
  };
  await request(STORE + '/v1/' + root + ':commit', {
    writes: paths.map(path => ({ update: { name: root + '/' + path, fields }, currentDocument: { exists: false } })),
  }, true);
}
const stored = (page, key = GUEST) => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
const click = (page, id) => page.locator('#' + id).click();
const visible = (page, id) => page.locator('#' + id).waitFor();
async function panel(page) {
  if (new URL(page.url()).hash !== '#settings') await click(page, 'settingsLink');
  await click(page, 'accountOpen');
  await visible(page, 'accountPanel');
}
async function submit(page, create = false) {
  await page.fill('#baroEmail', account);
  await page.fill('#baroPassword', create ? password : reset);
  await click(page, create ? 'baroCreate' : 'baroLogin');
  await visible(page, create ? 'baroRefresh' : 'baroCompare');
}
async function logout(page) {
  await click(page, 'baroLogout');
  await visible(page, 'baroLogin');
}
// 같은 출처와 공통 계정이어도 앱 이름별로 Firebase 로그인 상태가 분리돼야 한다.
async function golferMaker(page, login) {
  return page.evaluate(async ({ firebase, emulator, credentials }) => {
    const sdk = await import('./vendor/account/firebase-sdk.js');
    const app = sdk.initializeApp({ ...firebase, appId: '1:123:web:golfer' }, 'golfer-maker');
    const auth = sdk.initializeAuth(app, { persistence: [sdk.indexedDBLocalPersistence, sdk.browserLocalPersistence] });
    sdk.connectAuthEmulator(auth, emulator, { disableWarnings: true });
    await auth.authStateReady();
    const before = auth.currentUser?.uid ?? null;
    if (credentials) await sdk.signInWithEmailAndPassword(auth, credentials.email, credentials.password);
    else if (auth.currentUser) await sdk.getIdToken(auth.currentUser, true);
    return [before, auth.currentUser?.uid ?? null];
  }, { firebase: config.firebase, emulator: AUTH, credentials: login ? { email: account, password: reset } : null });
}
async function fits(page) {
  assert.ok(await page.evaluate(() => [document.documentElement, document.querySelector('#sheetBody'),
    document.querySelector('#accountPanel')].every(el => el.scrollWidth <= el.clientWidth + 1)), '작은 화면에서 계정 창 가로 넘침');
}

async function device(browser, base, receiver) {
  const ctx = await browser.newContext({ viewport: receiver ? { width: 320, height: 568 } : { width: 390, height: 800 },
    isMobile: true, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  ctx.setDefaultTimeout(15000);
  ctx.on('weberror', e => errors.push(e.error().message));
  const allowed = [new URL(base).origin, AUTH, STORE];
  await ctx.route(/^https?:\/\//, route => {
    const { origin } = new URL(route.request().url());
    if (allowed.includes(origin)) return route.continue();
    errors.push('외부 요청 차단 · ' + origin);
    return route.abort();
  });
  await mockExperiment(ctx);
  if (authOnly) {
    await ctx.exposeFunction('testGetDoc', key => memory.get(key));
    await ctx.exposeFunction('testSetDoc', (key, data) => { writes.push(key); memory.set(key, data); });
  } else {
    ctx.on('request', r => {
      if (r.method() !== 'POST' || !r.url().startsWith(STORE + '/') || !r.url().includes('/documents:commit')) return;
      for (const w of r.postDataJSON().writes) {
        const name = w.update?.name || w.delete || w.transform?.document;
        if (name) writes.push(name.split('/documents/')[1]);
      }
    });
  }
  const page = await ctx.newPage();
  await page.goto(base);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  // 사용자 설정, 투어 보상과 운동은 기기마다 다르다. 앱에서 쓰는 추천·완료 함수로 기록을 만든다.
  await page.evaluate(other => {
    const s = SC.fresh(), date = other ? '2025-01-02' : '2025-01-01';
    s.voice = other;
    s.plan.time = other ? '06:15' : '20:45';
    s.profile = other ? { birth: 1992, gender: 'f' } : { birth: 1984, gender: 'm' };
    s.favorites = [other ? 'birdDog' : 'wallSit'];
    const r = SC.recommend(SC.recInput(s, other ? 10 : 5, date));
    s.history.push(SC.makeEntry(date, r, r.steps.map(() => ({ d: 0, form: null, reps: null })), r.est, Date.parse(date), false));
    s.golf = Golf.blank(s.history);
    s.golf.coins = other ? 31 : 19;
    localStorage.setItem('baro.v1', JSON.stringify(s));
  }, receiver);
  await page.reload();
  await page.locator('#view [data-start]').waitFor();
  await panel(page);
  await visible(page, 'baroLogin');
  await fits(page);
  return page;
}

async function run(browser, base) {
  const first = await device(browser, base, false), original = await stored(first);
  assert.equal(original.history.length, 1);
  await click(first, 'baroSignup');
  await submit(first, true);
  const uid = await uidOf(account), linked = GUEST + '.account.' + uid;
  assert.equal(await first.locator('#baroJoin, #baroCompare').count(), 0);
  assert.equal(await read('members', uid), null);
  await applyCode('VERIFY_EMAIL');
  await click(first, 'baroRefresh');
  await visible(first, 'baroJoin');
  assert.equal(await read('members', uid), null);
  assert.equal(await read('workouts', uid), null);
  assert.deepEqual(writes, []);
  await click(first, 'baroJoin');
  await visible(first, 'baroCompare');
  const membership = await read('members', uid);
  assert.deepEqual(Object.keys(membership).sort(), ['joinedAt', 'version']);
  assert.ok(membership.joinedAt && membership.version === 1);
  assert.equal(await read('workouts', uid), null);
  console.log('ok   이메일 가입·인증 후에도 바로 가입을 눌러야 회원 문서만 생성');

  await logout(first);
  await click(first, 'baroForgot');
  await first.fill('#baroEmail', account);
  await click(first, 'baroSendReset');
  await applyCode('PASSWORD_RESET');
  await visible(first, 'baroLogin');
  await submit(first);
  assert.deepEqual(await golferMaker(first, true), [null, uid]);
  await click(first, 'baroCompare');
  await visible(first, 'baroConsent');
  assert.equal(await first.isChecked('#baroConsent'), false);
  assert.ok(await first.isDisabled('#baroUpload'));
  await first.check('#baroConsent');
  assert.equal(await read('workouts', uid), null);
  assert.equal(await stored(first, linked), null);
  assert.deepEqual(writes, [docKey('members', uid)]);
  await click(first, 'baroUpload');
  await first.waitForFunction(k => localStorage.getItem(k) !== null, linked);
  await visible(first, 'baroCompare');
  assert.match(await first.innerText('#accountNotice'), /저장했어요/);
  const saved = await read('workouts', uid);
  assert.deepEqual(Object.keys(saved).sort(), ['count', 'payload', 'revision', 'updatedAt', 'version']);
  assert.deepEqual([saved.version, saved.revision, saved.count], [1, 1, 1]);
  assert.deepEqual(JSON.parse(saved.payload), original.history);
  assert.deepEqual((await stored(first, linked)).history, original.history);
  await logout(first);
  assert.deepEqual((await stored(first)).history, original.history);
  console.log('ok   비밀번호 재설정·재로그인 · 비교와 동의 후 직접 저장한 운동만 전송');
  await first.reload();
  await panel(first);
  await visible(first, 'baroLogin');
  assert.deepEqual(await golferMaker(first, false), [uid, uid]);
  console.log('ok   같은 이메일과 UID로 별도 로그인 · 바로 로그아웃과 새로고침 후에도 골퍼 메이커 인증 유지');

  const second = await device(browser, base, true), local = await stored(second);
  await submit(second);
  await click(second, 'baroCompare');
  await visible(second, 'baroRestore');
  await fits(second);
  await click(second, 'baroRestore');
  await visible(second, 'baroConfirmRestore');
  assert.equal(await stored(second, linked), null);
  assert.deepEqual((await stored(second)).history, local.history);
  await click(second, 'baroConfirmRestore');
  await second.waitForFunction(k => localStorage.getItem(k) !== null, linked);
  await visible(second, 'baroCompare');
  assert.match(await second.innerText('#accountNotice'), /가져왔어요/);
  const merged = await stored(second, linked);
  assert.deepEqual(merged.history, original.history.concat(local.history));
  for (const key of ['voice', 'profile', 'plan', 'favorites']) assert.deepEqual(merged[key], local[key]);
  assert.equal(merged.golf.coins, local.golf.coins);
  assert.deepEqual(await read('workouts', uid), saved);
  await second.click('#sheetBody .close');
  await second.locator('#settingsPanel [data-st="prefs"] > summary').click();
  await second.fill('#birthYear', '1990');
  await second.locator('#birthYear').blur();
  await second.waitForFunction(k => JSON.parse(localStorage.getItem(k))?.profile.birth === 1990, linked);
  await panel(second);
  await logout(second);
  assert.deepEqual((await stored(second)).history, local.history);
  assert.deepEqual((await stored(second)).profile, local.profile);
  assert.equal(await second.inputValue('#birthYear'), '1992');
  await submit(second);
  assert.equal(await second.inputValue('#birthYear'), '1990');
  await logout(second);
  console.log('ok   두 번째 기기에서 직접 확인한 뒤에만 합치기 · 기기 설정과 투어 보상 유지');

  // 실제 인증 응답이 취소보다 늦게 오더라도 로그인 상태를 바꾸지 않는다.
  let release;
  const holdResponse = new Promise(resolve => { release = resolve; });
  const idp = url => url.origin === AUTH && url.pathname.endsWith('/accounts:signInWithIdp');
  const started = second.waitForRequest(req => idp(new URL(req.url())));
  await second.route(idp, async route => {
    const response = await route.fetch();
    await holdResponse;
    await route.fulfill({ response });
  }, { times: 1 });
  await click(second, 'baroGoogle');
  await started;
  await click(second, 'baroCancelGoogle');
  await visible(second, 'baroLogin');
  await second.evaluate(async () => {
    const sdk = await import('./vendor/account/firebase-sdk.js');
    const helper = sdk.initializeApp(window.BaroConfig.firebase, 'baro-align-google');
    const auth = sdk.initializeAuth(helper, { persistence: sdk.inMemoryPersistence });
    let received = false;
    const stop = sdk.onAuthStateChanged(auth, user => {
      if (user) received = true;
      else if (received) { stop(); window.lateGoogleCleared = true; }
    });
  });
  release();
  await second.waitForFunction(() => window.lateGoogleCleared);
  assert.equal(await second.evaluate(() => localStorage.getItem('baro.auth.present')), null);
  await visible(second, 'baroLogin');
  console.log('ok   취소 뒤 도착한 Google 응답이 로그인 상태를 바꾸지 않음');

  await click(second, 'baroGoogle');
  await visible(second, 'baroJoin');
  const google = await uidOf('baro-emulator@example.test');
  assert.notEqual(google, uid);
  assert.equal(await read('members', google), null);
  assert.equal(await read('workouts', google), null);
  assert.equal(await stored(second, GUEST + '.account.' + google), null);
  assert.equal(await second.inputValue('#birthYear'), '1992');
  await logout(second);
  assert.deepEqual(writes, [docKey('members', uid), docKey('workouts', uid)]);
  console.log('ok   다른 Google 계정으로 전환해도 바로 가입·운동 전송 없음');

  await submit(second);
  await click(second, 'baroCompare');
  await click(second, 'baroRemove');
  await visible(second, 'baroConfirmRemove');
  assert.deepEqual(await read('workouts', uid), saved);
  await click(second, 'baroConfirmRemove');
  await visible(second, 'baroCompare');
  assert.equal(await read('workouts', uid), null);
  assert.deepEqual(await read('members', uid), membership);
  assert.deepEqual((await stored(second, linked)).history, merged.history);
  assert.deepEqual((await stored(second)).history, local.history);
  console.log('ok   삭제를 확인한 테스트 계정의 서버 운동만 삭제 · 가입 상태와 기기 기록 유지');

  await second.context().setOffline(true);
  const response = await second.reload();
  assert.ok(response.fromServiceWorker());
  assert.equal(await second.evaluate(() => navigator.onLine), false);
  await second.waitForFunction(() => document.querySelector('#birthYear')?.value === '1990');
  await panel(second);
  await visible(second, 'baroLogout');
  assert.match(await second.innerText('#accountNotice'), /인터넷/);
  await logout(second);
  assert.ok(await second.isDisabled('#baroLogin'));
  assert.equal(await second.inputValue('#birthYear'), '1992');
  await second.click('#sheetBody .close');
  await second.goto(base);
  await second.locator('#view [data-start]').waitFor();
  assert.deepEqual((await stored(second)).history, local.history);
  assert.deepEqual((await stored(second, linked)).history, merged.history);
  assert.deepEqual(writes, [docKey('members', uid), docKey('workouts', uid), docKey('workouts', uid)]);
  assert.deepEqual(errors, []);
  console.log('ok   오프라인에서 서비스 워커로 다시 열기 · 회원 설정 복원 후 로그아웃하면 비회원 기록으로 복귀');

  // 앞서 가입하지 않은 Google 계정으로 같은 가입 요청이 두 번 도착한 경우를 검증한다.
  await click(first, 'baroGoogle');
  await visible(first, 'baroJoin');
  const created = await first.evaluate(async () => {
    const { connect } = await import('./vendor/account/firebase.js');
    const api = connect(window.BaroConfig.firebase, () => {}, true);
    try {
      await api.ready;
      const { uid } = api.current();
      return [await api.join(uid), await api.join(uid),
        api.verifiedEmail(uid), api.verifiedEmail('not-the-current-member')];
    } finally { api.close(); }
  });
  assert.deepEqual(created, [true, false, 'baro-emulator@example.test', null]);
  assert.equal(writes.filter(key => key === docKey('members', google)).length, 1);
  assert.equal(await read('workouts', google), null);
  assert.deepEqual(errors, []);
  console.log('ok   바로 가입을 확정한 요청만 신규 회원으로 판정 · 두 번째 가입 요청에는 쓰기 없음');

  const consentPath = 'analyticsConsents/' + google;
  const approvedAt = Date.now() - 86400000;
  await seedPriorConsent(consentPath, approvedAt - 86400000);
  const archived = await readDocument(consentPath + '/receipts/1');
  const consents = await first.evaluate(async approvedAt => {
    const { connect } = await import('./vendor/account/firebase.js');
    const api = connect(window.BaroConfig.firebase, () => {}, true);
    try {
      await api.ready;
      const prior = await api.readConsent();
      const allow = { baro: 15, golf: 0, link: false };
      const since = { baro: approvedAt, golf: 0 };
      for (const [choice, dates] of [[{ ...allow, baro: 13 }, since], [allow, undefined]]) {
        try {
          await api.saveConsent(prior.revision, choice, dates);
          throw new Error('부분 동의 또는 시각이 없는 동의가 저장됐어요.');
        } catch (e) { if (e.code !== 'consent/invalid') throw e; }
      }
      const grant = await api.saveConsent(prior.revision, { ...allow, email: 'unused@example.test' },
        { ...since, email: 'unused@example.test' });
      const stop = await api.saveConsent(grant.revision, { ...allow, baro: 0 });
      const current = await api.readConsent();
      return [prior, grant, stop, current].map(({ time, ...value }) => value);
    } finally { api.close(); }
  }, approvedAt);
  assert.deepEqual(consents[0], { revision: 1, golf: 0, baro: 0, link: false, legacy: true });
  assert.deepEqual(await readDocument(consentPath + '/receipts/1'), archived);
  for (const [revision, baro] of [[2, 15], [3, 0]]) {
    const receipt = await readDocument(consentPath + '/receipts/' + revision);
    assert.ok(receipt.updatedAt);
    const expected = { revision, baro, golf: 0, link: false, since: { baro: baro ? approvedAt : 0, golf: 0 } };
    assert.deepEqual(consents[revision - 1], expected);
    assert.deepEqual(receipt, { version: '20261219-pilot-v3', ...expected, updatedAt: receipt.updatedAt });
    if (revision === 3) assert.deepEqual(await readDocument(consentPath), receipt);
  }
  assert.deepEqual(consents[3], consents[2]);
  assert.equal(await read('workouts', google), null);
  assert.deepEqual(errors, []);
  console.log('ok   이전 안내 권한 미승계 · 새 동의 시각과 철회 이력 보존 · 증빙에 이메일 없음');
}

async function main() {
  console.log(authOnly ? '로컬 단독 검사 · Auth 에뮬레이터 + 메모리 문서 (Firestore 미검증)' : '통합 검사 · Auth + Firestore 에뮬레이터');
  const server = http.createServer(serve);
  let browser;
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const executablePath = process.env.SMOKE_CHROME || process.env.CHROME_BIN;
    browser = await chromium.launch({ ...(executablePath ? { executablePath } : { channel: 'chrome' }),
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
    await run(browser, 'http://127.0.0.1:' + server.address().port + MOUNT);
  } catch (error) {
    if (errors.length) console.error(errors);
    throw error;
  } finally {
    if (browser) await browser.close();
    server.closeAllConnections();
    server.close();
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });

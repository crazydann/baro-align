// 회원이 확인하는 운동 기록 비교만 검사한다. 네트워크와 계정은 필요 없다.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
global.window = {};
require('../data.js'); require('../session.js'); require('../golf.js');
const { SC, Golf } = window;
const { compare } = require('../vendor/account/records.js');
const ok = (test, message) => { assert(test, message); console.log('ok   ' + message); };
const invalid = fn => assert.throws(fn, { code: 'records/invalid' });
const large = fn => assert.throws(fn, { code: 'records/too-large' });
const today = '2026-12-15';
const snapshot = rows => ({ version: 1, revision: 1, count: rows.length, updatedAt: 1234, payload: JSON.stringify(rows) });
const check = (history, remote = null) => compare(SC, { ...SC.fresh(), history }, remote);
const plan = { min: 5, level: 'normal', steps: [{ id: 'bridge', sets: 2, sec: 45 }, { id: 'hipFlexor', sets: 1, sec: 40 }] };
const results = [{ d: 0, form: 80, reps: 8, v: 79, pending: true, fault: { code: 'arch', n: 2 } },
  { d: 1, form: 90, reps: null, v: 76 }];
const a = { ...SC.makeEntry(today, plan, results, 280, 2000, true), started: 1000 };
const b = { ...SC.cutEntry(today, plan, results.slice(0, 1), 90, 4000, true), started: 3000 };
const c = SC.cutEntry(today, { ...plan, steps: plan.steps.concat(plan.steps[0]) }, results, 180, 5000, true);
const context = { window: {}, TextEncoder };
vm.runInNewContext(fs.readFileSync(require.resolve('../vendor/account/records.js'), 'utf8'), context);
ok(context.window.BaroRecords.compare(SC, SC.fresh(), null).payload === '[]' && check([]).mergedCount === 0,
  '브라우저와 Node에서 빈 기록을 비교할 수 있다');

{
  const secret = 'https://private.invalid/secret';
  const marked = { ...a, profile: secret, camera: { frames: [secret] }, toJSON: () => secret,
    holes: [{ ...a.holes[0], pose: [[1, 2, 3]], url: secret, fault: { code: 'arch', n: 2, note: secret } }, a.holes[1]],
    load: { ...a.load, constructor: 42, private: 1 } };
  const state = { ...SC.fresh(), profile: { birth: 1976 }, checks: [{ date: today, wall: 2 }], golf: { coins: 300 },
    draft: { t0: 55 }, history: [marked, { ...b, demo: true }], favorites: ['bridge'], vox: secret };
  const before = JSON.stringify(state), out = compare(SC, state, null);
  assert.deepEqual(JSON.parse(out.payload), [a]);
  assert.deepEqual(out.history, [a]);
  ok(out.localCount === 1 && !out.payload.includes(secret) && JSON.stringify(state) === before,
    '운동 결과만 공개하고 사용자 설정·카메라 데이터·임의 필드·목록에 섞인 예시 기록을 빼며 원본을 유지한다');
  out.history[0].holes[0].fault.n++;
  ok(marked.holes[0].fault.n === 2, '비교본의 자세 오류를 바꿔도 기기 기록은 그대로다');
  const demo = compare(SC, { ...state, demo: true }, snapshot([c]));
  ok(demo.localCount === 0 && demo.remoteOnly === 1 && demo.payload === JSON.stringify(demo.history),
    '예시 화면에서는 기기의 모든 예시를 빼고 계정 운동만 가져온다');
}

{
  const reversed = { ...a, load: Object.fromEntries(Object.entries(a.load).reverse()) };
  const out = check([c, a], snapshot([b, reversed]));
  assert.deepEqual([out.localCount, out.remoteCount, out.localOnly, out.remoteOnly, out.conflicts, out.mergedCount], [2, 2, 1, 1, 0, 3]);
  assert.deepEqual(out.history, [a, b, c]);
  ok(out.payload === check([reversed, b], snapshot([c, a])).payload,
    '필드 순서와 저장·가져오기 방향에 관계없이 날짜·시각 순서로 합치고 공통 운동은 한 번만 남긴다');
  const state = SC.readState({ v: 3, history: JSON.parse(out.payload) }).state;
  assert.deepEqual(state.history, [a, b, c]);
  ok(state.history[0].holes[0].pending && SC.postureCue([state.history[0]], 'bridge', 'normal') === '갈비뼈를 내려요' &&
    state.history[1].cut && state.history[2].partial, '미응답·인정 시간·자세 점수·반복 오류·단순 및 일반 중간 종료를 보존한다');
  const again = check(out.history, snapshot(out.history));
  const g = { started: true, balls: 0, paid: [] };
  Golf.pay(g, state, today);
  const coins = g.coins, balls = g.balls, xp = { ...g.xp };
  Golf.pay(g, { history: again.history }, today);
  assert.deepEqual(g.xp, xp);
  ok(again.payload === out.payload && !again.localOnly && !again.remoteOnly && g.coins === coins && g.balls === balls &&
    check([a, a], snapshot([a, a])).mergedCount === 1, '같은 기록을 다시 비교해도 운동·공·코인·경험치가 늘지 않는다');
}

{
  const old = SC.readState({ v: 1, history: [{ date: '2024-02-29', c: 'quick', s: [0, 0, 1] }] }).state.history[0];
  const historical = { ...a, holes: [{ id: 'pallof', sets: 1, sec: 20, d: 0 }, { id: 'clamshell', sets: 1, sec: 20, d: 1 }] };
  const result = check([old, historical], snapshot([old]));
  assert.deepEqual(result.history[0], old);
  ok(result.mergedCount === 2 && result.history[1].holes.length === 2, '끝낸 시각이 없는 옛 기록과 밴드·은퇴 동작의 이력을 남긴다');
  for (const [here, there] of [[a, { ...a, dur: 200 }], [a, { ...a, t: 2100 }], [a, { ...b, t: a.started }],
    [old, { ...old, dur: 500 }], [a, { ...a, holes: [{ ...a.holes[0], form: 99 }, a.holes[1]] }]]) {
    const out = check([here], snapshot([there]));
    assert.equal(out.conflicts, 1);
    assert.equal(out.payload, null);
    assert.equal(out.history, null);
  }
  ok(check([a, { ...a, t: 2100 }]).conflicts === 1, '시작·종료 시각 또는 옛 보상 식별자가 같고 값이 다르면 양쪽을 모두 보호한다');
}

{
  const remote = snapshot([a]);
  for (const changes of [{ version: 2 }, { revision: '1' }, { revision: 0 }, { count: 2 }, { payload: '{' },
    { payload: '{}' }, { payload: null }, { extra: 'private' }]) invalid(() => check([a], { ...remote, ...changes }));
  for (const changes of [{ t: -1 }, { date: '2025-02-29' }, { dur: 86401 }, { cam: 'on' }, { lv: 'other' }, { holes: [] }]) {
    invalid(() => check([a, { ...b, ...changes }]));
    invalid(() => check([a], snapshot([a, { ...b, ...changes }])));
  }
  for (const changes of [{ id: 'constructor' }, { id: 'unknown' }, { id: 'https://example.org' }, { sets: 0 }, { form: 102 },
    { d: 9 }, { reps: -1 }, { fault: { code: 'other', n: 3 } }, { fault: { code: 'arch', n: 1 } }]) {
    const row = { ...a, holes: [{ ...a.holes[0], ...changes }] };
    invalid(() => check([row]));
    invalid(() => check([], snapshot([row])));
  }
  for (const changes of [{ demo: true }, { profile: {} }, { load: { constructor: 1 } }, { holes: [{ ...a.holes[0], video: [] }] },
    { holes: [{ ...a.holes[0], fault: { ...a.holes[0].fault, frames: [] } }] }]) invalid(() => check([], snapshot([{ ...a, ...changes }])));
  console.log('ok   계정의 잘못된 문서·모르는 항목·손상된 운동은 일부만 살리거나 기본값으로 바꾸지 않고 중단한다');
}

{
  const remote = snapshot([a]);
  const exact = remote.payload.padEnd(800000, ' ');
  assert.equal(check([], { ...remote, payload: exact }).remoteCount, 1);
  large(() => check([], { ...remote, payload: exact + ' ' }));
  large(() => check([], { ...remote, payload: '가'.repeat(270000) }));
  large(() => check(Array(5000).fill(a)));
  large(() => check(Array(20001).fill(a)));
  large(() => check([], { ...remote, count: 20001 }));
  const many = start => Array.from({ length: 1500 }, (_, i) => ({ ...a, t: start + i, started: start + i + 100000 }));
  const first = many(1), second = many(2000);
  assert(check(first).payload.length < 800000);
  large(() => check(first, snapshot(second)));
  console.log('ok   기기와 계정, 합친 결과에 2만 건 및 UTF-8 80만 바이트 한도를 적용한다');
}

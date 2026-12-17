// node tests/resume-trial.test.js
'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { create } = require('../resume-trial.js');
global.window = {};
require('../data.js');
require('../session.js');
const { shift } = window.SC;

function setup() {
  const data = new Map();
  const clock = { day: '2026-12-18', ms: 0, owner: null, coin: 0.9 };
  const storage = {
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: k => data.delete(k),
  };
  const open = () => create({
    shift, storage: () => storage, now: () => clock.ms, today: () => clock.day,
    profile: () => clock.owner, random: () => clock.coin,
  });
  return { data, clock, storage, open, trial: open() };
}

test('명시적으로 켜고 준비 화면이 보인 날만 관찰한다', () => {
  const { data, trial } = setup();
  assert.equal(trial.prepare(), null);
  assert.equal(trial.summary(), null);
  assert.equal(data.size, 0);
  assert(trial.enable(true));
  const p = trial.prepare();
  p.endStep();
  p.feedback(true);
  assert.equal(trial.summary()[1].days, 0);
  assert.deepEqual([...data.values()], ['[]']);
});

test('첫 재개만 집계하고 당일에는 재실행해도 배정과 미확인을 유지한다', () => {
  const { open, clock, trial } = setup();
  trial.enable(true);
  const first = trial.prepare();
  assert.equal(first.arm, 'B');
  first.shown();
  clock.coin = 0.1;
  const again = open().prepare();
  assert.equal(again.arm, 'B');
  again.shown();
  again.endStep();
  again.feedback(true);
  assert.deepEqual(trial.summary()[1], { days: 1, done: 0, miss: 0, partial: 0, unknown: 1 });
  clock.day = shift(clock.day, 1);
  const next = open().prepare();
  assert.equal(next.arm, 'A');
  next.shown();
  next.partial(true);
  assert.equal(trial.summary()[0].partial, 1);
});

test('마지막 세트 종료가 10분 이내면 자정이나 체감 입력 대기를 넘어도 완료다', () => {
  const { clock, trial, data } = setup();
  trial.enable(true);
  const p = trial.prepare();
  p.shown();
  clock.day = shift(clock.day, 1);
  clock.ms += 600000;
  p.endStep();
  clock.ms += 8000;
  p.feedback(true);
  p.partial(true);
  p.feedback(false);
  assert.equal(trial.summary()[1].done, 1);
  assert.deepEqual(JSON.parse([...data.values()][0]), [{ day: '2026-12-18', arm: 'B', result: 'done' }]);
});

test('미완료, 저장한 부분, 결과 미확인을 구분한다', () => {
  const { clock, trial } = setup();
  trial.enable(true);
  function play(fn) {
    const p = trial.prepare();
    p.shown();
    fn(p);
    clock.day = shift(clock.day, 1);
  }
  play(p => { clock.ms += 600001; p.endStep(); p.feedback(true); });
  play(p => p.feedback(false)); // 건너뜀
  play(p => { p.endStep(); p.feedback(false); }); // 못 끝냄
  play(p => p.partial(true));
  play(p => p.partial(false));
  play(p => { p.endStep(); p.partial(true); });
  play(p => { clock.ms--; p.endStep(); p.feedback(true); });
  assert.deepEqual(trial.summary()[1], { days: 7, done: 1, miss: 3, partial: 1, unknown: 2 });
});

test('회원 전환과 중간 해제 후에는 이전 시도가 결과를 기록하지 않는다', () => {
  const { data, clock, trial } = setup();
  trial.enable(true);
  const p = trial.prepare();
  p.shown();
  clock.owner = 'member-1';
  assert.equal(trial.summary(), null);
  trial.enable(true);
  p.endStep();
  p.feedback(true);
  assert.equal(trial.summary()[1].days, 0);
  const other = trial.prepare();
  other.shown();
  trial.enable(false);
  other.partial(true);
  assert.equal(trial.summary(), null);
  clock.owner = null;
  assert.equal(trial.summary()[1].unknown, 1);
  trial.enable(false);
  assert.equal(data.size, 0);
});

test('최근 12주의 첫 재개 기록만 집계한다', () => {
  const { clock, trial, data } = setup();
  trial.enable(true);
  for (let i = 0; i < 87; i++) {
    clock.day = shift(clock.day, 1);
    trial.prepare().shown();
  }
  assert.equal(trial.summary()[1].days, 84);
  assert.equal(JSON.parse([...data.values()][0]).length, 84);
  clock.day = shift(clock.day, 84);
  assert.equal(trial.summary()[1].days, 0);
});

test('손상된 저장소나 저장 실패가 운동을 막지 않는다', () => {
  const { storage, trial } = setup();
  storage.getItem = () => '[{"arm":"B","result":"invalid"}]';
  assert.equal(trial.prepare(), null);
  storage.getItem = () => '[]';
  storage.setItem = () => { throw Error('full'); };
  trial.prepare().shown();
  assert(!trial.enable(true));
  storage.getItem = () => { throw Error('private'); };
  assert.equal(trial.summary(), null);
});

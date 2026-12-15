// 기록(저장 상태) 테스트: node tests/state.test.js
// 운동 기록 만들기·카메라 인정 비율, 옛 버전 옮기기, 저장본·백업 점검(잘못된 파일·태그가 든 글자), 끊긴 운동 되살리기, 기록 → 투어 지급
global.window = {};
const D = require('path').join(__dirname, '..');
require(D + '/data.js'); require(D + '/session.js'); require(D + '/golf.js');
const SC = window.SC, Gf = window.Golf;
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) fail++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const today = '2026-12-12';
const read = d => SC.readState(d, Gf.clean);

{
  const clean = read({ ...SC.fresh(), favorites: ['bridge', 'bridge', null, '__proto__', 'constructor', 'birdDog', '<svg>'] }).state;
  ok(same(clean.favorites, ['bridge', 'birdDog']) && same(SC.prefsOf(clean).favorites, clean.favorites), '즐겨찾기는 유효한 동작만 한 번씩 백업하고 예시 기록을 끝내도 유지');
  ok(!('favorites' in read({ ...SC.fresh(), favorites: 'bridge' }).state) && !('favorites' in read(SC.fresh()).state), '잘못된 즐겨찾기와 이전 저장본에 빈 목록을 강제로 쓰지 않는다');
}

/* ---------- 1) 운동 기록 만들기 ---------- */
const rec = SC.recommend({ minutes: 30, today, level: 'hard' });
const resOk = rec.steps.map((h, i) => ({ d: i === 1 ? 1 : 0, form: 80, reps: null, v: Math.round(SC.planSec(h) * 0.75) }));
{
  const e = SC.makeEntry(today, rec, resOk, 1795.4, 1234, true);
  ok(e.date === today && e.t === 1234 && e.min === 30 && e.lv === 'hard' && e.cam === true && e.dur === 1795 && e.holes.length === 9, '기록: 날짜·t·분·난이도·카메라·운동 시간');
  ok(e.holes.every((h, i) => h.id === rec.steps[i].id && h.sets === rec.steps[i].sets && h.sec === rec.steps[i].sec && h.v === resOk[i].v), '운동마다 id·세트·초 + 결과(체감·자세·인정 초)');
  ok(Math.abs(e.vr - 0.75) <= 0.01, '카메라 인정 비율 = 인정 초 ÷ 계획 초 → ' + e.vr);
  ok(Object.keys(e.load).length > 0 && Object.values(e.load).every(v => v > 0), '단련 부위 시간이 채워짐');
  const off = SC.makeEntry(today, rec, resOk.map(r => ({ d: r.d, form: null, reps: null })), 1800, 1, false);
  ok(off.cam === false && off.vr === 0 && off.holes.every(h => !('v' in h)), '카메라 없이 한 운동: cam false, vr 0, 인정 초 없음');
  ok(SC.camRate([{ id: 'plank', sec: 40, sets: 2, d: 0, v: 60 }, { id: 'ppt', sec: 40, sets: 1, d: 2, v: 0 }]) === 0.75, "인정 비율은 끝낸 운동만: 80초 중 60초 = 0.75 ('못 끝냄'은 빼고)");
  ok(SC.camRate([{ id: 'plank', sec: 40, sets: 1, d: 0, v: 999 }]) === 1 && SC.camRate([]) === 0, '인정 초는 계획 시간을 넘지 않음, 빈 기록은 0');
  ok(SC.planSec({ id: 'hipFlexor', sec: 45, sets: 2 }) === 180 && SC.planSec({ id: 'plank', sec: 40, sets: 2 }) === 80, '계획 시간: 좌우 운동은 2배');
  // 이 기록이 그대로 투어의 공·코인·성장 점수가 된다 (앱 ↔ 골프 약속)
  const g = { balls: 0, paid: [], started: false }, w = Gf.pay(g, { history: [e] }, today);
  ok(Gf.ballsFor(e) === 30 && w.balls === 30 && w.coins === Math.round(30 * e.vr) && Math.abs(Gf.xpFor(e) - 34.5) < 1e-9, `30분 하드 카메라 운동 → 공 ${w.balls}개 · 코인 ${w.coins}개 · 성장 ${Gf.xpFor(e)}점`);
  ok(Gf.pay(g, { history: [e] }, today).balls === 0 && g.balls === 30, '같은 기록은 두 번 지급되지 않음');
  // 일시정지한 시간은 운동 시간이 아니다: 9분 쉬고 몇 초 만에 넘긴 10분 루틴(흘러간 시간 20초)은 공 0개
  const r10 = SC.recommend({ minutes: 10, today }), tap = SC.makeEntry(today, r10, r10.steps.map(() => ({ d: 0, form: null, reps: null })), 20, 5, false);
  ok(Gf.ballsFor(tap) === 0 && Gf.ballsFor({ ...tap, dur: 560 }) === 10, '운동 시간(dur)은 실제로 흘러간 시간: 20초면 공 0개, 9분 20초면 10개');
}

// 결과에서 체감을 바꾸더라도 방금 끝낸 운동의 시간, 인정률, 지급 내역은 같다.
{
  const e = SC.makeEntry(today, rec, resOk.map((r, i) => ({ ...r, pending: i === 0 })), 1800, 321, true);
  const s = read({ ...SC.fresh(), history: [e] }).state, entry = s.history[0], id = entry.holes[0].id;
  const result = { e: entry, before: { [id]: 1.2 }, unanswered: [0] };
  const g = { balls: 0, paid: [], started: false }, paid = Gf.pay(g, s, today);
  ok(entry.holes[0].pending && entry.holes.slice(1).every(h => !h.pending), '미응답과 직접 고른 적당은 저장 후에도 구별한다');
  ok(!SC.lateRate(result, s.prog, 1, -1) && !SC.lateRate(result, s.prog, 0, 2) && entry.holes[1].d === 1, '직접 답한 동작과 완료 여부는 결과에서 바꾸지 않는다');
  ok(SC.lateRate(result, s.prog, 0, -1) && s.prog[id] === 1.32 && !entry.holes[0].pending, '결과에서 쉬움을 고르면 다음 추천에 쓸 배율이 늘어난다');
  ok(SC.lateRate(result, s.prog, 0, 1) && s.prog[id] === 1.08 && SC.lateRate(result, s.prog, 0, 1) && s.prog[id] === 1.08, '답을 고치거나 연달아 눌러도 운동 직전 배율 기준으로 한 번만 반영한다');
  ok(entry.t === e.t && entry.dur === e.dur && entry.vr === e.vr && paid.balls === Gf.ballsFor(entry) && Gf.pay(g, s, today).balls === 0, '결과에서 다시 골라도 운동 시간 · 카메라 인정률 · 공과 지급 열쇠는 그대로');
  ok(SC.lateRate(result, s.prog, 0, 0) && s.prog[id] === 1.2 && !read(s).state.history[0].holes[0].pending, '적당으로 바꾸면 시간은 원래대로, 답은 저장본에 남는다');
}

/* ---------- 2) 저장본·백업 점검 ---------- */
{
  const fault = { code: 'sag', n: 2 }, step = { id: 'plank', sets: 2, sec: 20 }, r = { min: 5, level: 'normal', steps: [step] };
  const res = [{ d: 0, form: 71, reps: 0, v: 34, fault }], e = SC.makeEntry(today, r, res, 80, 1234, true);
  const state = { ...SC.fresh(), history: [e], draft: { date: today, t0: 1500, r, res, dur: 80, cam: true } };
  const clean = read(JSON.parse(JSON.stringify(state))).state;
  ok(same(clean.history[0].holes[0].fault, fault) && same(clean.draft.res[0].fault, fault), '자세 교정: 완료 기록·임시 기록 모두 코드와 횟수만 보존');
  const cue = history => SC.postureCue(history, 'plank', 'normal');
  ok(cue(clean.history) === '골반을 말아요' && !SC.postureCue(clean.history, 'plank', 'hard') && !SC.postureCue(clean.history, 'bridge', 'normal'), '자세 교정: 다음에 같은 동작일 때만 안내하고 다른 변형과 구별');
  const better = SC.makeEntry(today, r, [{ d: 0, v: 40 }], 80, 4567, true);
  ok(!cue([e, better]) && !cue([{ ...e, cam: false }]), '자세 교정: 이후 교정 없이 끝냈거나 카메라 기록이 아니면 안내하지 않음');
  const invalid = [{ code: '<img>', n: 2 }, { code: 'constructor', n: 2 }, { code: 'arch', n: 2 }, { code: 'sag', n: 1 }, { code: 'sag', n: '2' }];
  ok(invalid.every(f => !read({ ...SC.fresh(), history: [{ ...e, holes: [{ ...e.holes[0], fault: f }] }] }).state.history[0].holes[0].fault), '자세 교정: 불러온 오류가 동작과 맞지 않거나 횟수가 잘못됐으면 버림');
}
const hist = n => Array.from({ length: n }, (_, i) => SC.makeEntry(SC.shift(today, i - n), SC.recommend({ minutes: 30, today: SC.shift(today, i - n), level: 'normal' }), resOk.map(r => ({ d: r.d, form: r.form, reps: r.reps })), 1800, Date.parse(SC.shift(today, i - n) + 'T08:00:00'), false));
const good = () => Object.assign(SC.fresh(), { level: 'hard', cam: true, min: 10, history: hist(3), checks: [{ date: SC.shift(today, -2), wall: 2, rot: 1, core: 3 }], prog: { plank: 1.21, ppt: 0.9 }, profile: { birth: 1976, gender: 'f' } });
{
  const s = good(), r = read(JSON.parse(JSON.stringify(s)));
  ok(r && r.dropped === 0 && same(r.state, s), '앱이 만든 저장본은 점검을 거쳐도 그대로 (값·순서까지)');
  // 투어 상태까지 포함한 왕복
  const g = { balls: 0, paid: [], started: false }; Gf.pay(g, { history: s.history }, today); Gf.rollWeeks(g, s.history, today, false);
  Object.assign(g, { v: 6, test: false, sfx: true, clubs: { driver: 2 }, stats: Gf.statsOf(g.xp), holesTotal: 3, round: Gf.newRound('links', today, 'f'), rounds: [{ date: today, course: 'links', g: 'f', holes: 18, total: 101, par: 72, strokes: Array(18).fill(5), mull: 1 }] });
  const s2 = Object.assign(good(), { golf: g }), r2 = read(JSON.parse(JSON.stringify(s2)));
  ok(r2 && same(r2.state, JSON.parse(JSON.stringify(s2))), '투어 상태(공·코인·능력치·클럽·라운드·주간 기록)도 그대로');
  ok(read(null) === null && read('x') === null && read([]) === null && read({ v: 4, history: [] }) === null && read({ v: 3 }) === null && read({ app: 'other', v: 3, history: 'x' }) === null, '바로 기록이 아닌 것은 받지 않음 (null · 글자 · 배열 · 더 새 버전 · 기록 없음)');
  // 감사에서 앱을 멈추게 했던 파일들
  ok(read({ v: 3, history: [{ date: today, t: 1, min: 30, dur: 100, load: {} }] }) === null, '운동 목록이 없는 기록 하나뿐인 파일 → 받지 않음 (지금 기록을 덮어쓰지 않는다)');
  const odd = read({ v: 3, plan: null, checks: null, golf: 'x', prog: 'y', profile: 7, min: 'abc', level: 'extreme', history: s.history.concat([{ date: today, min: 30 }, null, { date: 'soon', min: 30, holes: [] }]) });
  ok(odd && odd.dropped === 3 && odd.state.history.length === 3 && same(odd.state.plan, SC.fresh().plan) && same(odd.state.checks, []) && !('golf' in odd.state) && same(odd.state.prog, {}) && odd.state.min === 30 && odd.state.level === 'normal' && odd.state.profile.birth === null, 'plan·checks·golf·prog·profile이 엉뚱한 값이어도 기본값으로, 모양이 틀린 기록 3개만 뺌');
  const p2 = read({ v: 3, history: [], plan: { days: [1, 1, 9, 'x', 3], time: 730, min: 7, lead: -5, notify: 'yes' } }).state.plan;
  ok(same(p2, { days: [1, 3], time: '07:30', min: 30, lead: 10, notify: true }), '일정: 요일 0~6만, 시간은 HH:MM, 분은 5·10·30·60 → ' + JSON.stringify(p2));
  // 글자가 태그로 읽힐 수 있는 칸: 숫자·날짜 모양이 아니면 버린다
  const X = '<img src=x onerror=alert(1)>', e0 = s.history[0];
  const evil = read({ v: 3, notified: X, min: X, level: X, prog: { plank: X, [X]: 1 }, profile: { birth: X, gender: X }, plan: { time: X, min: X, days: [X] },
    checks: [{ date: X, wall: 1 }, { date: today, wall: X, rot: 2 }],
    history: [{ ...e0, date: X }, { ...e0, min: X }, { ...e0, t: X, dur: X, vr: X, lv: X, load: { abs: X, [X]: 3 }, holes: e0.holes.map((h, i) => (i ? h : { ...h, form: X, reps: X, v: X, d: X })) }, { ...e0, holes: [{ ...e0.holes[0], id: X }] }, { ...e0, holes: [{ ...e0.holes[0], sets: X }] }],
    golf: { balls: X, coins: X, holesTotal: X, paid: [X, 't1'], xp: { dist: X, acc: 5, stab: X }, clubs: { driver: X, iron: 3 }, weeks: [{ week: X }, { week: 20261207, xp: X, min: X, days: X, vmin: X, score: X, par: X, holes: X }],
      rounds: [{ date: X, holes: 18, total: 90, par: 72 }, { date: today, holes: X, total: 90, par: 72 }, { date: today, course: X, holes: 18, total: 90, par: 72, strokes: [X, 4] }],
      round: { course: 'links', hole: 0, strokes: [], cur: X, ball: { x: 0, y: 0, lie: 'tee' }, seed: X, last: X, toast: { t: X, k: X }, mull: X, stats: { miss: X } }, comp: { week: X }, seen: X, week: { mon: X } } });
  const out = JSON.stringify(evil.state);
  ok(evil && !/[<>]/.test(out) && !out.includes('onerror=alert(1)>') , '태그가 든 글자는 어느 칸에도 그대로 남지 않음 (꺾쇠 0개)');
  ok(evil.state.history.length === 1 && evil.dropped === 5 && evil.state.history[0].holes[0].form === null && evil.state.history[0].holes[0].d === 0 && evil.state.history[0].dur === 0 && !('lv' in evil.state.history[0]), '날짜·분·운동 id·세트가 틀린 기록은 빼고, 나머지 칸은 기본값으로');
  const G = evil.state.golf;
  ok(G.balls === 0 && G.coins === 0 && G.holesTotal === 0 && same(G.paid, ['t1']) && same(G.xp, { dist: 0, acc: 5, stab: 0 }) && same(G.clubs, { driver: 0, iron: 3 }) && G.weeks.length === 1 && G.weeks[0].score === 0 && G.rounds.length === 1 && same(G.rounds[0].strokes, [4]) && G.comp === null && G.week === null, '투어: 숫자 칸은 숫자로, 모양이 틀린 주간·라운드 기록은 뺌');
  ok(G.round && G.round.cur === 0 && G.round.mull === 0 && !/[<>]/.test(G.round.last + G.round.seed + G.round.toast.t) && G.round.stats.miss === 0, '치던 라운드는 이어 칠 수 있게 남기고 글자만 안전하게');
  for (const bad of [{}, 'x', { course: 'links', hole: 99, strokes: [], ball: { x: 0, y: 0, lie: 'tee' } }, { course: 'links', hole: 0, strokes: 'x', ball: { x: 0, y: 0, lie: 'tee' } }, { course: 'links', hole: 0, strokes: [], ball: null }, { course: 'moon', hole: 0, strokes: [], ball: { x: 0, y: 0, lie: 'tee' } }, { course: 'links', hole: 2, strokes: [4], ball: { x: 0, y: 0, lie: 'tee' } }, { course: 'links', hole: 0, strokes: [], ball: { x: 0, y: 0, lie: '<b>' } }])
    if (Gf.cleanRound(bad) !== null) ok(false, '모양이 틀린 라운드는 버림: ' + JSON.stringify(bad));
  ok(Gf.clean({ round: {}, rounds: [null], weeks: [null], paid: {}, stats: 'x', week: [] }).round === null && Gf.clean({ stats: 'x', week: [] }).stats === null && Gf.clean('x') === null && Gf.clean(null) === null, '투어 화면을 멈추게 했던 값(round {} · rounds [null] · weeks [null] · paid {})이 걸러짐');
  // 손으로 고친 분: 숫자가 아니거나 음수·터무니없는 값은 공도 성장 점수도 0 (예전에는 능력치가 null이 되거나 공이 10억 개가 됐다)
  ok(Gf.ballsFor({ min: 'abc', holes: e0.holes }) === 0 && Gf.ballsFor({ min: -30, holes: e0.holes }) === 0 && Gf.ballsFor({ min: NaN }) === 0 && Gf.ballsFor({ min: 1e9, holes: e0.holes }) === 60 && Gf.xpFor({ min: 'abc', holes: e0.holes, lv: 'hard' }) === 0, "분이 'abc' · −30 · NaN이면 0개, 10억 분은 60개까지");
}

/* ---------- 3) 옛 버전 저장본 ---------- */
{
  const v1 = read({ v: 1, voice: true, history: [{ date: '2025-03-01', c: 'pelvis', s: [0, 1, -1] }, { date: '2025-03-02', c: 'quick', s: [0, 0, 2] }], posture: [{ date: '2025-03-01', v: 2 }] });
  ok(v1 && v1.state.v === 3 && v1.state.voice === true && v1.state.history.length === 2 && v1.state.history[0].holes.length === 9 && v1.state.history[1].min === 5 && same(v1.state.checks, [{ date: '2025-03-01', wall: 2 }]) && v1.state.prog.hipFlexor === 0.9, 'v1(코스 이름만 있던 기록) → 운동 목록·체크·시간 배율로');
  const v2 = read({ v: 2, history: [{ date: '2025-06-01', t: 5, min: 10, dur: 600, holes: [{ id: 'plank', sets: 2, sec: 40, d: 0 }], load: { abs: 50 } }] });
  ok(v2 && v2.state.history[0].holes[0].form === null && v2.state.history[0].load.abs === 50 && !('lv' in v2.state.history[0]) && !('cam' in v2.state.history[0]), 'v2 기록은 난이도·카메라 칸 없이 그대로 (난이도 없는 기록 = 이지)');
  ok(read({ v: 1, history: [{ date: '2025-03-01', c: 'pelvis' }] }) === null, '망가진 v1 기록은 받지 않음 (오류 없이 null)');
  const old3 = read({ v: 3, demo: false, shuf: 4, history: [{ date: '2026-01-05', t: 9, min: 30, dur: 1700, holes: [{ id: 'gone', sets: 2, sec: 40, d: 0, form: null }, { id: 'plank', sets: 2, sec: 40, d: 1, form: 77 }], load: {} }], checks: [], prog: {}, plan: { days: [2], time: '21:00', min: 10, lead: 5, notify: true } });
  ok(old3 && !('shuf' in old3.state) && old3.state.level === 'normal' && old3.state.history[0].holes[0].id === 'gone' && old3.state.history[0].holes[0].reps === null && old3.state.plan.time === '21:00' && old3.state.profile.gender === null, 'v6 이전의 v3 저장본: 없는 칸은 기본값, 도감에서 빠진 운동 id도 기록에는 남음');
  ok(SC.goalSec(old3.state.history[0]).strength > 0 && Gf.ballsFor(old3.state.history[0]) === 30, '그 기록으로 목적별 시간·공 계산이 됨');
}

/* ---------- 4) 끊긴 운동(임시 기록) ---------- */
{
  const t0 = Date.parse('2026-12-13T23:57:04'), steps = rec.steps.map(h => ({ id: h.id, sets: h.sets, sec: h.sec }));
  const draft = { t0, date: '2026-12-13', cam: true, dur: 612, r: { min: 30, level: 'hard', steps }, res: resOk.slice(0, 3) };
  const r = read(Object.assign(good(), { draft }));
  ok(r && same(r.state.draft, draft), '임시 기록은 저장본에 그대로 실림');
  const e = SC.draftEntry(r.state.draft);
  ok(e.partial === true && e.date === '2026-12-13' && e.t === t0 && e.holes.length === 3 && e.dur === 612 && e.lv === 'hard' && e.cam === true && e.vr > 0, '되살린 기록: 끝낸 3가지까지 중간 종료, 날짜는 시작한 날(자정을 넘겨도), 운동 시간은 마지막으로 끝낸 때까지');
  ok(Gf.ballsFor(e) === 10 && Gf.entryKey(e) === Gf.entryKey(SC.draftEntry(draft)), '공은 30분 × 3/9 = 10개, 두 번 되살아나도 같은 열쇠(한 번만 지급)');
  ok(Gf.weekId(e.date) === 20261207, '일요일 밤에 시작한 운동은 그 주의 운동 점수로');
  for (const bad of [{ ...draft, res: [] }, { ...draft, date: 'x' }, { ...draft, t0: 'x' }, { ...draft, r: { ...draft.r, min: 7 } }, { ...draft, r: { ...draft.r, steps: [{ id: 'nope', sets: 1, sec: 30 }] } }, { ...draft, res: resOk.concat(resOk) }, 'x', null])
    if ('draft' in read(Object.assign(good(), { draft: bad })).state) ok(false, '모양이 틀린 임시 기록은 버림: ' + JSON.stringify(bad).slice(0, 60));
  ok(true, '모양이 틀린 임시 기록 8가지는 버림');
  const plan = { min: 30, mode: 'full', level: 'hard', steps: steps.map((s, i) => i === 3 ? { ...s, rest: 35 } : s) };
  const play = { r: plan, t0, lv: plan.level, camMode: true, camState: 'on', learned: 22, act: 612.4 };
  const results = resOk.slice(0, 3); results[2] = { ...results[2], pending: true };
  const v1 = SC.workoutDraft(play, draft.date, results);
  const restore = (d, history = []) => read({ ...SC.fresh(), history, draft: JSON.parse(JSON.stringify(d)) }).state.draft;
  const dr = restore(v1);
  ok(same(dr, v1) && SC.canResume(dr) && dr.r.steps[dr.res.length].rest === 35 && dr.res[2].pending,
    'v7.5 임시 기록 왕복 · 체감 미응답, 카메라, 익힌 시간, 다음 동작의 세트 사이 휴식까지 유지');
  ok(!SC.canResume(restore(draft)) && !SC.canResume(restore({ ...v1, v: 2 })) && !SC.canResume(restore({ ...v1, r: { ...plan, mode: 'unknown' } })),
    '옛 임시 기록 · 모르는 판이나 구성은 이어 하지 않고 완료한 부분만 기록');
  const bandAt = i => restore({ ...v1, r: { ...plan, steps: steps.map((s, j) => i === j ? { ...s, id: 'pallof' } : s) } });
  ok(!SC.canResume(bandAt(3)) && !SC.canResume(bandAt(7)) && SC.canResume(bandAt(2)) && SC.draftEntry(bandAt(7)).holes.length === 3,
    '남은 동작에 밴드가 있으면 끝낸 부분만 기록하고, 이미 끝낸 동작에만 있으면 이어 할 수 있다');
  ok(!SC.workoutDraft({ ...play, camState: 'off' }, today, results).camOn && !SC.workoutDraft({ ...play, camFile: true }, today, results).camOn,
    '카메라를 껐거나 영상 파일로 연습하던 운동을 이어갈 때 카메라를 저절로 켜지 않음');
  const all = restore({ ...v1, res: resOk }), complete = SC.draftEntry(all);
  ok(!SC.canResume(all) && !complete.partial && !complete.cut && complete.date === draft.date && complete.dur === 612 &&
    complete.holes.length === steps.length, '마지막 체감 화면에서 끊기면 완료한 기록으로 되살림');
  const resumed = { ...SC.makeEntry(dr.date, dr.r, dr.res.concat(resOk.slice(3)), dr.dur + 480, t0 + 86400e3, dr.cam), started: t0 };
  const once = read({ ...SC.fresh(), draft: dr, history: [resumed] }).state, g = { balls: 0, paid: [] };
  const pay1 = Gf.pay(g, once, today), pay2 = Gf.pay(g, once, today);
  ok(!once.draft && !restore(dr, [SC.draftEntry(dr)]) && once.history.length === 1 && once.history[0].dur === 1092 &&
    once.history[0].t === resumed.t && pay1.balls > 0 && !pay2.balls && !pay2.coins, '이튿날 끝내도 실제 진행 시간만 더하고, 같은 임시 기록이 남아도 기록 · 보상 한 번');
}

/* ---------- 5) 동작 구성(단순 · 일반)과 한 번 보는 알림 (v7) ---------- */
{
  ok(SC.fresh().mode === 'simple' && !('tip' in SC.fresh()) && Object.keys(SC.fresh()).indexOf('mode') === Object.keys(SC.fresh()).indexOf('level') + 1, '새 상태: 동작 구성은 단순, 알림 없음');
  ok(SC.okMode('full') === 'full' && SC.okMode('simple') === 'simple' && [undefined, null, '', 'x', 'FULL', 5, {}, 'constructor', '<b>'].every(m => SC.okMode(m) === 'simple'), '동작 구성: 일반·단순만 받고 그 밖의 값은 단순');
  const full = read(JSON.parse(JSON.stringify(Object.assign(good(), { mode: 'full' })))), simp = read(JSON.parse(JSON.stringify(good())));
  ok(full.state.mode === 'full' && simp.state.mode === 'simple' && !('tip' in full.state) && !('tip' in simp.state) && same(full.state, Object.assign(good(), { mode: 'full' })), '저장본·백업의 동작 구성은 그대로 (v7 저장본에는 알림이 붙지 않음)');
  // v7 이전 저장본: 동작 구성이 없다 → 단순으로, 내 운동 기록이 있으면 홈에서 한 번 알린다
  const old = () => { const o = JSON.parse(JSON.stringify(good())); delete o.mode; return o; };
  const up = read(old());
  ok(up.state.mode === 'simple' && up.state.tip === 'mode' && up.dropped === 0 && same({ ...up.state, tip: undefined }, { ...good(), tip: undefined }), 'v6 저장본(기록 있음) → 단순 + 알림, 나머지는 그대로');
  ok(read(JSON.parse(JSON.stringify(up.state))).state.tip === 'mode', '확인하기 전에 저장된 알림은 다시 열어도 남음');
  ok(!('tip' in read(Object.assign(old(), { history: [] })).state) && !('tip' in read(Object.assign(old(), { demo: true })).state) && !('tip' in read({ v: 3, history: [] }).state), '새 사용자(기록 없음)·예시 기록에는 알림 없음');
  ok(read({ v: 1, history: [{ date: '2025-03-01', c: 'pelvis', s: [0, 1, -1] }] }).state.tip === 'mode' && read({ v: 2, history: [{ date: '2025-06-01', t: 5, min: 10, dur: 600, holes: [{ id: 'plank', sets: 2, sec: 40, d: 0 }], load: {} }] }).state.mode === 'simple', 'v1·v2 저장본도 단순 + 알림');
  for (const bad of ['x', 5, null, ['full'], { a: 1 }, 'constructor', '<img src=x onerror=alert(1)>']) {
    const r = read(Object.assign(old(), { mode: bad, tip: bad }));
    if (r.state.mode !== 'simple' || r.state.tip !== 'mode' || /[<>]/.test(JSON.stringify(r.state))) ok(false, '엉뚱한 동작 구성은 단순으로: ' + JSON.stringify(bad));
  }
  ok(!('tip' in read(Object.assign(JSON.parse(JSON.stringify(good())), { tip: '<b>' })).state) && read(Object.assign(JSON.parse(JSON.stringify(good())), { mode: 'full', tip: 'mode' })).state.tip === 'mode', '엉뚱한 동작 구성 7가지는 단순으로, 알림 칸은 mode만 받음');
  ok(read(Object.assign(JSON.parse(JSON.stringify(good())), { level: 'constructor' })).state.level === 'normal' && SC.lvKey('constructor') === 'easy' && SC.lvKey('toString') === 'easy' && SC.recommend({ minutes: 5, today, level: 'constructor' }).level === 'easy'
    && !('lv' in read(Object.assign(JSON.parse(JSON.stringify(good())), { history: [{ ...good().history[0], lv: 'constructor' }] })).state.history[0]), "물려받는 이름('constructor')은 난이도로 읽히지 않음");
}

/* ---------- 6) 단순 구성의 기록: 끝까지 한 운동, 중간에 끝난 운동 (v7) ---------- */
{
  const rs = SC.recommend({ minutes: 30, today, level: 'normal', mode: 'simple' }), res = n => rs.steps.slice(0, n).map((h, i) => ({ d: i ? 0 : 1, form: 70, reps: null, v: SC.planSec(h) }));
  const e = SC.makeEntry(today, rs, res(5), rs.est, 99, true);
  ok(rs.steps.length === 5 && e.holes.length === 5 && !('mode' in e) && Gf.ballsFor(e) === 30 && Object.keys(e).join() === Object.keys(SC.makeEntry(today, rec, resOk, 1800, 1, true)).join(), '단순 30분을 끝까지: 기록의 모양은 일반과 같다, 공 30개');
  // 중간 종료: 바로 투어는 partial 기록의 계획 수를 일반의 가짓수(30분 9가지)로 센다 → 단순은 계획한 5가지를 모두 적고 못 한 것은 건너뜀으로
  const c = SC.cutEntry(today, rs, res(2), 700, 5, true);
  ok(c.cut === true && !c.partial && c.holes.length === 5 && c.holes.slice(0, 2).every(h => h.d < 2 && !h.skip) && c.holes.slice(2).every((h, i) => h.d === 2 && h.skip && h.v === 0 && h.form === null && h.id === rs.steps[i + 2].id && h.sets === rs.steps[i + 2].sets), '단순 중간 종료: 계획 5가지를 모두 담고 못 한 3가지는 건너뜀');
  ok(Gf.ballsFor(c) === 12 && Gf.xpFor(c) === 12 && c.vr === 1 && Gf.coinsFor(c) === 12, `공 = 30분 × 2/5 = ${Gf.ballsFor(c)}개 (일반의 9가지로 세면 6개), 카메라 인정 비율은 끝낸 운동만`);
  ok(Object.keys(c.load).length > 0 && SC.goalSec(c).pelvis + SC.goalSec(c).mobility + SC.goalSec(c).strength === SC.goalSec({ holes: c.holes.slice(0, 2) }).pelvis + SC.goalSec({ holes: c.holes.slice(0, 2) }).mobility + SC.goalSec({ holes: c.holes.slice(0, 2) }).strength, '목적별 시간·단련 부위는 끝낸 운동만');
  ok(c.holes.every(h => SC.nextProg(1, h.d, h.skip) === (h.skip ? 1 : SC.nextProg(1, h.d))), '못 한 운동의 시간 배율은 그대로 (건너뜀)');
  const back = read(Object.assign(good(), { history: [c] }));
  ok(back && back.dropped === 0 && same(back.state.history[0], c), '그 기록은 저장본 점검을 거쳐도 그대로 (cut 표시까지)');
  // 일반 구성은 지금까지와 같은 모양(끝낸 운동까지만 + partial)
  const p = SC.cutEntry(today, rec, resOk.slice(0, 3), 600, 7, true);
  ok(p.partial === true && !('cut' in p) && p.holes.length === 3 && Gf.ballsFor(p) === 10, '일반 중간 종료: 끝낸 3가지까지 + partial, 공 30 × 3/9 = 10개 (v6.1과 같음)');
  // 끊긴 운동 되살리기도 같은 규칙
  const d = { t0: 123456, date: today, cam: false, dur: 400, r: { min: 30, level: 'normal', steps: rs.steps.map(h => ({ id: h.id, sets: h.sets, sec: h.sec })) }, res: res(1).map(r => ({ d: r.d, form: null, reps: null })) }; // 앱(saveDraft)이 적는 모양: 운동마다 id·세트·초
  const rd = read(Object.assign(good(), { draft: d })), de = SC.draftEntry(rd.state.draft);
  ok(same(rd.state.draft, d) && de.cut === true && de.holes.length === 5 && de.holes.filter(h => h.d < 2).length === 1 && de.t === 123456 && Gf.ballsFor(de) === 6 && !de.holes.some(h => 'v' in h), '되살린 단순 기록: 계획 5가지 중 1가지, 공 6개');
}

/* ---------- 7) 화면이 그대로 가져다 쓰는 규칙들 (v7 검토: app.js의 이 줄들을 망가뜨려도 시험이 모르고 지나갔다 → 순수 함수로 옮겨 여기서 시험한다) ---------- */
{
  // 이어 가는 설정: 예시 기록에서 내 기록으로, 운동 기록 지우기, 저장된 예시 기록 다시 만들기가 모두 이 목록
  const st = Object.assign(good(), { mode: 'full', voice: true, sound: false, golf: { balls: 3 }, tip: 'mode', notified: 'x', draft: { a: 1 } }), pf = SC.prefsOf(st);
  ok(same(Object.keys(pf), ['plan', 'min', 'level', 'mode', 'voice', 'vox', 'sound', 'cam', 'profile', 'golf']) && pf.mode === 'full' && pf.level === 'hard' && pf.min === 10 && pf.cam === true && pf.voice === true && pf.sound === false && pf.profile === st.profile && pf.plan === st.plan && pf.golf === st.golf, '이어 가는 설정: 일정 · 시간 · 난이도 · 동작 구성 · 음성 · 고른 목소리 · 소리 · 카메라 · 프로필 (+ 투어)');
  ok(!('golf' in SC.prefsOf(good())) && !['history', 'checks', 'prog', 'tip', 'draft', 'notified', 'demo'].some(k => k in pf), '운동 기록 · 체크 · 시간 배율 · 알림 · 임시 기록은 이어 가지 않음');
  const wiped = Object.assign(SC.fresh(), SC.prefsOf(st));
  ok(wiped.mode === 'full' && wiped.level === 'hard' && wiped.history.length === 0 && same(wiped.prog, {}) && wiped.profile.birth === 1976 && !('tip' in wiped), "운동 기록을 지워도 '일반' 구성 · 난이도 · 출생 연도는 그대로");
  // 추천에 넘기는 것: 동작 구성 · 난이도 · 출생 연도가 빠지지 않고, 예시 기록이면 빈 기록으로
  const a = SC.recInput(st, 30, today);
  ok(a.mode === 'full' && a.level === 'hard' && a.minutes === 30 && a.today === today && a.history === st.history && a.checks === st.checks && a.prog === st.prog && a.born === st.profile && same(a.target, SC.targetFor(1976, 2026).t), '추천 입력: 내 기록 · 고른 시간 · 난이도 · 동작 구성 · 나이에 맞춘 비중 · 출생 연도');
  const dm = SC.recInput(Object.assign(good(), { demo: true }), 5, today);
  ok(dm.history.length === 0 && dm.checks.length === 0 && same(dm.prog, {}) && dm.mode === 'simple' && dm.level === 'hard', '예시 기록이면 빈 기록으로 짠다 (시작하면 예시가 지워지므로 미리 본 루틴과 같아야 한다)');
  const rs = SC.recommend(SC.recInput(good(), 30, today)), rf = SC.recommend(SC.recInput(Object.assign(good(), { mode: 'full' }), 30, today));
  ok(rs.mode === 'simple' && rs.steps.length === 5 && rf.mode === 'full' && rf.steps.length === 9 && rs.level === 'hard', '그 입력으로 짠 루틴: 단순 5가지 · 일반 9가지 (동작 구성이 엔진까지 간다)');
  // 두 탭: 이 탭에서 마지막으로 맞춘 뒤 바꾼 값이면 이 탭 것, 아니면 그쪽 것 (지운 알림도 값이다)
  ok(SC.pick3('simple', 'simple', 'full') === 'full' && SC.pick3('simple', 'full', 'simple') === 'full' && SC.pick3('simple', 'full', 'full') === 'full' && SC.pick3('mode', 'mode', undefined) === undefined && SC.pick3('mode', undefined, 'mode') === undefined && SC.pick3(undefined, undefined, 'mode') === 'mode', '두 탭의 동작 구성·알림: 바꾼 쪽의 값 (운동 중이던 탭이 다른 탭에서 닫은 알림을 되살리지 않는다)');
  // 백업 불러오기의 동작 구성과 알림
  const imp = (d, prev) => { const r = read(JSON.parse(JSON.stringify(d))).state; return SC.importMode(r, d, prev); };
  const v6 = () => { const o = JSON.parse(JSON.stringify(good())); delete o.mode; return o; };
  const mine = m => Object.assign(good(), { mode: m }), demo = m => Object.assign(good(), { mode: m, demo: true, history: [] });
  ok(imp(v6(), mine('full')).mode === 'full' && !('tip' in imp(v6(), mine('full'))) && imp(v6(), mine('simple')).mode === 'simple' && !('tip' in imp(v6(), mine('simple'))), '옛 백업을 쓰던 기기에: 지금 고른 구성 그대로, 알림 없음');
  ok(imp(v6(), demo('simple')).tip === 'mode' && imp(v6(), demo('simple')).mode === 'simple', '옛 백업을 처음 쓰는 기기에(단순): 단순으로 바뀌었다고 한 번 알림');
  ok(imp(v6(), demo('full')).mode === 'full' && !('tip' in imp(v6(), demo('full'))), "옛 백업을 처음 쓰는 기기에서 '일반'을 고른 뒤 불러오면: 일반 그대로, '동작 가짓수를 줄였어요' 알림은 없음");
  ok(imp(Object.assign(good(), { mode: 'full', tip: 'mode' }), mine('simple')).mode === 'full' && !('tip' in imp(Object.assign(good(), { mode: 'full', tip: 'mode' }), mine('simple'))) && imp(Object.assign(good(), { tip: 'mode' }), mine('full')).tip === 'mode' && imp(good(), mine('full')).mode === 'simple', 'v7 백업은 백업의 구성대로, 알림은 결과가 단순일 때만 남는다');
  // 프로필: 출생 연도를 고친 자취(ch)는 모양이 맞는 것만
  const P = p => read(Object.assign(JSON.parse(JSON.stringify(good())), { profile: p })).state.profile;
  ok(same(P({ birth: 1976, gender: 'f', ch: [{ until: '2026-12-21', birth: null }] }), { birth: 1976, gender: 'f', ch: [{ until: '2026-12-21', birth: null }] }) && same(P({ birth: 1976, gender: 'f' }), { birth: 1976, gender: 'f' }), '출생 연도를 고친 자취는 저장본에 그대로, 없으면 칸도 없음');
  const bad = P({ birth: 1976, gender: 'm', ch: [null, 'x', { until: '<b>', birth: 1970 }, { until: '2026-01-05', birth: '<i>' }, { until: '2026-03-02', birth: 1800 }, { until: '2026-06-01', birth: 1970, x: '<u>' }, { until: '2026-02-02', birth: null }] });
  ok(same(bad, { birth: 1976, gender: 'm', ch: [{ until: '2026-02-02', birth: null }, { until: '2026-06-01', birth: 1970 }] }) && same(P({ birth: null, gender: null, ch: 'x' }), { birth: null, gender: null }) && P({ birth: 1976, ch: Array.from({ length: 20 }, (_, i) => ({ until: SC.shift('2026-01-05', i * 7), birth: 1970 })) }).ch.length === 6, '모양이 틀린 자취는 빼고 날짜 순서로 6개까지');
  // 운동 화면의 준비 단계: 익히는 시간인가 · 카메라 인식을 기다리는가
  const T = SC.T, W = o => SC.isWaiting({ gate: true, stalled: false, phase: 'prep', ready: false, left: T.PREP, ...o });
  ok(SC.isLearning('prep', T.PREP_NEW) && SC.isLearning('prep', T.PREP + 1) && SC.isLearning('prep', T.PREP_FIRST) && !SC.isLearning('prep', T.PREP) && !SC.isLearning('switch', 30) && !SC.isLearning('work', 30) && !SC.isLearning('rest', 30), '익히는 시간: 준비 가운데 보통 준비 시간(5초)보다 많이 남은 앞부분');
  ok(W({}) && W({ phase: 'switch' }) && W({ phase: 'switch', left: 30 }) && !W({ left: T.PREP_NEW }) && !W({ left: T.PREP + 1 }) && !W({ gate: false }) && !W({ stalled: true }) && !W({ ready: true }) && !W({ phase: 'work' }) && !W({ phase: 'rest' }) && !W({ phase: 'rate' }), '인식을 기다리는 것은 카메라가 켜져 있고 멈추지 않았고 아직 인식 전인 준비·반대쪽 준비에서만, 새 동작을 익히는 동안에는 기다리지 않는다');
}

/* ---------- 8) 음성 안내의 기본값 (v7.1 소리로 세기): 새 사용자는 켜짐, 쓰던 사람은 처음 한 번만 켜 주고 그 뒤로는 고른 대로 ---------- */
{
  const rt = st => read(JSON.parse(JSON.stringify(st))).state; // 저장했다 다시 읽기
  const v70 = (o = {}) => { const x = JSON.parse(JSON.stringify(good())); delete x.von; return Object.assign(x, { voice: false }, o); }; // v7.0까지의 저장본: 켜 준 표시(von)가 없다
  ok(SC.fresh().voice === true && SC.fresh().von === 1 && SC.fresh().sound === true, '새 상태: 음성 안내 켜짐(+ 켜 준 표시), 비프음 켜짐');
  const a = rt(v70());
  ok(a.voice === true && a.von === 1 && rt(v70({ voice: true })).voice === true && a.history.length === 3 && a.level === 'hard' && a.cam === true, 'v7.0 저장본(음성 안내 꺼짐)을 처음 열면 한 번 켜 준다. 기록과 다른 설정은 그대로');
  ok(same(rt(a), a) && rt(rt(a)).voice === true, '켜 준 상태를 저장했다 다시 열어도 그대로');
  const off = rt(Object.assign({}, a, { voice: false }));
  ok(off.voice === false && off.von === 1 && rt(off).voice === false && rt(rt(off)).voice === false, '그 뒤에 끄면 꺼진 채로 남는다 (다시 열어도 다시 켜지 않는다)');
  ok(rt(Object.assign({}, off, { voice: true })).voice === true, '다시 켠 것도 그대로');
  ok([true, '1', 2, 0, null, 'x'].every(v => { const r = rt(Object.assign(v70(), { von: v })); return r.voice === true && r.von === 1; }) && rt(Object.assign(v70(), { von: 1, voice: 'yes' })).voice === true && rt(Object.assign(v70(), { von: 1, voice: 0 })).voice === false, '켜 준 표시는 1일 때만 표시로 본다 (엉뚱한 값이면 한 번 켜 준다), 저장하는 표시는 늘 1');
  const o1 = read({ v: 1, voice: false, history: [{ date: '2025-03-01', c: 'pelvis', s: [0, 1, -1] }] }).state, o2 = read({ v: 2, history: [{ date: '2025-06-01', t: 5, min: 10, dur: 600, holes: [{ id: 'plank', sets: 2, sec: 40, d: 0 }], load: {} }] }).state;
  ok(o1.voice === true && o1.von === 1 && o2.voice === true && o2.von === 1 && SC.migrate({ v: 2, voice: false, history: [] }).voice === true, '더 옛 저장본(v1 · v2)도 한 번 켜 준다');
  ok(Object.assign(SC.fresh(), SC.prefsOf(off)).voice === false && Object.assign(SC.fresh(), SC.prefsOf(off)).von === 1 && Object.assign(SC.fresh(), SC.prefsOf(a)).voice === true, '기록을 지우거나 예시 기록에서 넘어올 때(fresh + 이어 가는 설정): 고른 값과 표시가 이어진다');
  // 백업
  const imp = (d, prev) => { const r = read(JSON.parse(JSON.stringify(d))).state; return SC.importMode(r, d, prev); };
  ok(imp(v70(), off).voice === false && imp(v70({ voice: true }), off).voice === false && imp(v70(), off).von === 1, '옛 백업(표시 없음)을 음성 안내를 끈 기기에 불러오면: 꺼진 채 (백업에는 v7.1에서 고른 값이 없다)');
  ok(imp(v70(), a).voice === true && imp(v70(), Object.assign(SC.fresh(), { demo: true })).voice === true, '옛 백업을 켜 둔 기기 · 처음 쓰는 기기에 불러오면: 켜짐');
  ok(imp(off, a).voice === false && imp(a, off).voice === true && imp(off, a).von === 1, 'v7.1 백업은 백업에 적힌 값대로 (끈 백업은 꺼짐, 켠 백업은 켜짐)');
  // 두 탭: 이 탭에서 바꾼 것이 아니면 그쪽 값 — 켜 주기만 하고 건드리지 않은 탭이 다른 탭에서 끈 것을 되켜지 않는다
  ok(SC.pick3(true, true, false) === false && SC.pick3(true, false, true) === false && SC.pick3(false, true, false) === true && SC.pick3(true, true, true) === true && SC.pick3(false, false, true) === true, '두 탭의 음성 안내: 바꾼 쪽의 값');
  const app = require('fs').readFileSync(D + '/app.js', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  ok(/prefs\.voice = SC\.pick3\(synced\.p\.voice, S\.voice, E\.voice\)/.test(app) && /p: \{ mode: S\.mode, tip: S\.tip, voice: S\.voice, vox: S\.vox \}/.test(app), '화면: 두 탭을 합칠 때 음성 안내도 바꾼 쪽의 값(SC.pick3)');
}

/* ---------- 20) 난이도 설명 줄의 투어 성장 (v7.2): 배율 숫자 대신 말로. 실제 배율(Golf.LVMUL)과 짝이 맞는가 ---------- */
{
  const t = Object.fromEntries(SC.LEVEL_KEYS.map(lv => [lv, SC.growText(Gf.LVMUL[lv])]));
  ok(t.easy === '투어 성장은 조금 천천히' && t.normal === '' && t.hard === '투어 성장은 조금 빨리', `이지(×${Gf.LVMUL.easy}) 조금 천천히 · 보통(×${Gf.LVMUL.normal}) 적지 않음 · 하드(×${Gf.LVMUL.hard}) 조금 빨리`);
  ok(Gf.LVMUL.easy < Gf.LVMUL.normal && Gf.LVMUL.normal < Gf.LVMUL.hard && Gf.xpFor(SC.makeEntry(today, rec, resOk, 1800, 1, false)) > Gf.xpFor({ ...SC.makeEntry(today, rec, resOk, 1800, 1, false), lv: 'easy' }), '말과 같은 방향: 같은 운동이면 하드의 성장 점수가 이지보다 큼');
}

/* ---------- 21) 백업한 때(bk) · '그대로'를 고른 날(up) (v7.2): 새 상태 · 옛 버전 옮기기 · 점검 · 백업 파일 왕복 · 두 탭 합치기 ---------- */
{
  const f = SC.fresh(), keys = Object.keys(f);
  ok(f.bk === 0 && f.up === '' && keys.indexOf('bk') === keys.indexOf('plan') + 1 && keys.indexOf('up') === keys.indexOf('bk') + 1 && keys.indexOf('prog') === keys.indexOf('up') + 1, "새 상태: 백업한 적 없음(bk 0), '그대로'를 고른 적 없음(up '')");
  const t = Date.parse('2026-11-20T21:14:03'), with_ = () => Object.assign(good(), { bk: t, up: '2026-11-30' });
  const r = read(JSON.parse(JSON.stringify(with_())));
  ok(r && r.dropped === 0 && r.state.bk === t && r.state.up === '2026-11-30' && same(r.state, with_()), '저장본에 적힌 값은 점검을 거쳐도 그대로 (값 · 순서까지)');
  // 옛 버전: 그 칸이 없다 → 0 · ''
  const v6 = () => { const o = JSON.parse(JSON.stringify(good())); delete o.bk; delete o.up; delete o.mode; return o; };
  const v1 = read({ v: 1, history: [{ date: '2025-03-01', c: 'pelvis', s: [0, 1, -1] }] }), v2 = read({ v: 2, history: [{ date: '2025-06-01', t: 5, min: 10, dur: 600, holes: [{ id: 'plank', sets: 2, sec: 40, d: 0 }], load: {} }] });
  ok(read(v6()).state.bk === 0 && read(v6()).state.up === '' && v1.state.bk === 0 && v1.state.up === '' && v2.state.bk === 0 && v2.state.up === '' && SC.migrate({ v: 1, history: [] }).bk === 0 && SC.migrate({ v: 2, history: [] }).up === '', "v1 · v2 · v6 저장본(그 칸이 없음) → bk 0 · up ''");
  // 엉뚱한 값
  const X = '<img src=x onerror=alert(1)>';
  for (const bad of [X, 'x', -5, 1e15, NaN, null, {}, [1], true, Infinity]) {
    const b = read(Object.assign(JSON.parse(JSON.stringify(good())), { bk: bad, up: bad })).state;
    if (b.bk !== 0 || b.up !== '' || /[<>]/.test(JSON.stringify(b))) ok(false, '엉뚱한 bk · up은 없는 것으로: ' + JSON.stringify(bad));
  }
  ok(read(Object.assign(JSON.parse(JSON.stringify(good())), { bk: 1234.6, up: '2026-13-45' })).state.bk === 1235 && read(Object.assign(JSON.parse(JSON.stringify(good())), { up: '2026-02-31x' })).state.up === '', '엉뚱한 값 10가지는 0 · 빈 글자로, 소수는 반올림, 날짜 모양이 아니면 버림');
  // 백업 파일 왕복: 앱이 내보내는 모양({ app, exported, data: { ...S, bk: 내보낸 때 } })을 그대로 읽는다. 불러온 뒤 앱은 bk를 불러온 날로 다시 적는다(app.js importBackup)
  const S0 = Object.assign(good(), { bk: 0, up: '2026-12-01' }), now = Date.parse('2026-12-12T07:40:00');
  const file = JSON.stringify({ app: 'baro', exported: new Date(now).toISOString(), data: { ...S0, bk: now } }), j = JSON.parse(file), back = read(j.app === 'baro' ? j.data : j);
  ok(back && back.dropped === 0 && back.state.bk === now && back.state.up === '2026-12-01' && same({ ...back.state, bk: 0 }, S0) && S0.bk === 0, '백업 파일 왕복: 파일에는 내보낸 때가 들어 있고 나머지는 그대로 (내보내기 전의 상태는 건드리지 않음)');
  ok(SC.backupDue(Object.assign(back.state, { bk: Date.parse('2027-03-01T09:00:00') }), Date.parse('2027-03-01T09:00:05')) === null, '불러온 날을 백업한 날로 적으면 그날은 알리지 않음');
  // 이어 가는 설정(예시 → 내 기록, 운동 기록 지우기)에는 들어가지 않는다: 지운 기록에는 백업할 것이 없다
  ok(!('bk' in SC.prefsOf(with_())) && !('up' in SC.prefsOf(with_())) && Object.assign(SC.fresh(), SC.prefsOf(with_())).bk === 0, '운동 기록을 지우면 백업한 때도 처음으로');
  // 두 탭: 어느 탭에서 했든 나중 것
  const L = SC.laterMarks;
  ok(same(L({ bk: 5, up: '' }, { bk: 9, up: '2026-12-01' }), { bk: 9, up: '2026-12-01' }) && same(L({ bk: 9, up: '2026-12-05' }, { bk: 5, up: '2026-12-01' }), { bk: 9, up: '2026-12-05' }) && same(L({ bk: 0, up: '' }, { bk: 0, up: '' }), { bk: 0, up: '' }) && same(L({}, { bk: t }), { bk: t, up: '' }) && same(L({ bk: 'x', up: '<b>' }, { bk: -1, up: 7 }), { bk: 0, up: '' }),
    '두 탭 합치기: 백업한 때와 그대로를 고른 날은 나중 것 (한쪽에만 있으면 그 값, 엉뚱한 값은 없는 것으로)');
}

/* ---------- 22) 백업 알림(SC.backupDue): 내보낸 지 30일 · 그 뒤 운동 20번 · 한 번도 안 했으면 운동 20번째부터 ---------- */
{
  const did = e => Gf.ballsFor(e) > 0, day0 = '2026-10-01';
  // n일 동안 매일 아침 8시에 끝낸 운동
  const mk = (n, extra) => Object.assign(SC.fresh(), { history: Array.from({ length: n }, (_, i) => { const d = SC.shift(day0, i); return SC.makeEntry(d, rec, resOk.map(r => ({ d: r.d, form: null, reps: null })), 1800, Date.parse(d + 'T08:00:00'), false); }) }, extra);
  const at = (d, hm = '09:00:00') => Date.parse(SC.shift(day0, d) + 'T' + hm);
  ok(SC.BK.days === 30 && SC.BK.works === 20, '기준: 30일 · 운동 20번');
  ok(SC.backupDue(mk(19), at(19), did) === null && same(SC.backupDue(mk(20), at(19), did), { never: true, works: 20 }) && SC.backupText(SC.backupDue(mk(20), at(19), did)) === '기록을 백업해 둘까요?' && !/없어요|한 적/.test(SC.backupText({ never: true, works: 99 })), '적힌 적 없음: 운동 19번까지는 조용, 20번째부터 "기록을 백업해 둘까요?" (묻는 말: v7.0까지는 내보낸 때를 적지 않아, 백업한 적이 없다고는 앱이 알 수 없다)');
  // v7.0에서 넘어온 사람(운동 25번, bk가 없는 저장본): 같은 말로 묻는다
  { const old = JSON.parse(JSON.stringify(mk(25))); delete old.bk; delete old.up; const st = read(old).state;
    ok(st.bk === 0 && same(SC.backupDue(st, at(25), did), { never: true, works: 25 }) && SC.backupText(SC.backupDue(st, at(25), did)) === '기록을 백업해 둘까요?', 'v7.0 저장본(운동 25번)을 연 뒤의 한 줄: "기록을 백업해 둘까요?"'); }
  ok(SC.backupDue(mk(40, { demo: true }), at(40), did) === null && SC.backupDue(null, at(1)) === null && SC.backupDue({ history: 'x' }, at(1)) === null && SC.backupDue(SC.fresh(), at(1)) === null, '예시 기록 · 빈 상태에는 알리지 않음');
  // 10일째 저녁에 내보냄 → 그 뒤로 센다
  const s = n => mk(n, { bk: at(9, '21:00:00') });
  ok(SC.backupDue(s(10), at(9, '21:00:01'), did) === null && SC.backupDue(s(29), at(28), did) === null && same(SC.backupDue(s(29), at(28), did), null), '내보낸 직후 · 19일 뒤(운동 19번): 조용');
  ok(same(SC.backupDue(s(30), at(29), did), { days: 20, works: 20 }) && SC.backupText(SC.backupDue(s(30), at(29), did)) === '백업한 지 20일', '그 뒤 운동 20번째(20일 뒤): "백업한 지 20일"');
  ok(SC.backupDue(s(10), at(38), did) === null && same(SC.backupDue(s(10), at(39), did), { days: 30, works: 0 }) && same(SC.backupDue(s(12), at(45), did), { days: 36, works: 2 }), '운동이 없어도 30일이 지나면: 29일째 조용 → 30일째 "백업한 지 30일"');
  // 내보낸 날 그 전에 끝낸 운동은 백업에 들어 있다(세지 않음), 그 뒤에 끝낸 운동은 센다
  const same_ = mk(10, { bk: at(9, '07:00:00') });
  ok(SC.backupDue(mk(30, { bk: at(9, '07:00:00') }), at(29), did).works === 21 && SC.backupDue(mk(30, { bk: at(9, '09:00:00') }), at(29), did).works === 20 && SC.backupDue(same_, at(9, '12:00:00'), did) === null, '내보낸 날의 운동: 내보내기 전에 끝낸 것은 세지 않고 뒤에 끝낸 것은 센다');
  // (재검토) 경계 둘: 내보낸 그날에는 그 뒤로 운동을 20번 해도 알리지 않는다(다음 날부터) · 내보낸 바로 그 순간(ms)에 끝난 운동은 백업에 든 것으로 친다
  { const t0 = at(9, '06:00:00'), many = Object.assign(SC.fresh(), { bk: t0, history: Array.from({ length: 21 }, (_, i) => SC.makeEntry(SC.shift(day0, 9), rec, resOk.map(r => ({ d: r.d, form: null, reps: null })), 1800, t0 + 60000 * (i + 1), false)) });
    ok(SC.backupDue(many, at(9, '23:00:00'), did) === null && same(SC.backupDue(many, at(10, '00:00:01'), did), { days: 1, works: 21 }), '내보낸 날에 운동 21번: 그날은 조용, 다음 날 "백업한 지 1일"');
    const edge = n => Object.assign(SC.fresh(), { bk: t0, history: Array.from({ length: 20 }, (_, i) => SC.makeEntry(SC.shift(day0, 9), rec, resOk.map(r => ({ d: r.d, form: null, reps: null })), 1800, t0 + (i < n ? 0 : 1 + i), false)) });
    ok(SC.backupDue(edge(1), at(11), did) === null && same(SC.backupDue(edge(0), at(11), did), { days: 2, works: 20 }), '내보낸 순간에 끝난 운동 하나는 세지 않는다(19번 → 조용) · 1ms 뒤부터는 센다(20번 → 알림)'); }
  // 운동으로 치지 않는 기록(전부 건너뜀)은 세지 않는다
  const skipped = mk(25); skipped.history.slice(0, 8).forEach(e => e.holes.forEach(h => { h.d = 2; h.skip = true; }));
  ok(SC.backupDue(skipped, at(25), did) === null && SC.backupDue(skipped, at(25)) === null && SC.backupDue(mk(25), at(25)).works === 25, '전부 건너뛴 기록은 운동으로 세지 않음 (기준을 안 넘겨도 끝낸 동작이 있는 기록만)');
  ok(SC.backupText(null) === '' && !/[×%]/.test(SC.backupText({ days: 31, works: 3 }) + SC.backupText({ never: true })), '알릴 것이 없으면 빈 글자');
}

/* ---------- 23) 백업한 때가 앞날로 적혀 있으면 없는 것으로 (검토: 기기 시계가 틀린 채 내보냈거나 손으로 고친 저장본이면 알림이 영영 뜨지 않았다) ---------- */
{
  const did = e => Gf.ballsFor(e) > 0, day0 = '2026-10-01', now = Date.parse('2026-10-26T09:00:00');
  const mk = (n, extra) => Object.assign(SC.fresh(), { history: Array.from({ length: n }, (_, i) => { const d = SC.shift(day0, i); return SC.makeEntry(d, rec, resOk.map(r => ({ d: r.d, form: null, reps: null })), 1800, Date.parse(d + 'T08:00:00'), false); }) }, extra);
  const far = Date.parse('2100-01-01T00:00:00'), soon = now + 2 * 864e5;
  ok(SC.bkAt({ bk: now - 1 }, now) === now - 1 && SC.bkAt({ bk: now }, now) === now && SC.bkAt({ bk: now + 1 }, now) === 0 && SC.bkAt({ bk: far }, now) === 0 && SC.bkAt({ bk: 'x' }, now) === 0 && SC.bkAt({}, now) === 0 && SC.bkAt(null, now) === 0, '백업한 때로 믿는 값(SC.bkAt): 지금까지의 시각만. 앞날 · 엉뚱한 값 · 없음은 0');
  ok(same(SC.backupDue(mk(25, { bk: far }), now, did), { never: true, works: 25 }) && same(SC.backupDue(mk(25, { bk: soon }), now, did), { never: true, works: 25 }) && SC.backupDue(mk(19, { bk: far }), now, did) === null, '앞날(2100년 · 이틀 뒤)로 적힌 백업: 한 번도 안 한 것으로 치고 운동 20번째부터 알린다 (전에는 영영 조용했다)');
  ok(same(SC.backupDue(mk(25, { bk: far }), now + 400 * 864e5, did), { never: true, works: 25 }) && SC.backupDue(mk(25, { bk: now - 3600e3 }), now, did) === null, '1년 뒤에도 마찬가지 / 한 시간 전에 내보낸 백업은 그대로 조용');
  // 저장본을 읽을 때는 지금이 몇 시인지 모른다: 앞날 값도 그대로 읽고, 쓰는 쪽(알림 · 설정의 줄 · 두 탭 합치기)이 지금과 견준다
  ok(SC.readState({ v: 3, history: [], bk: far }, Gf.clean).state.bk === far, '읽을 때는 그대로 둔다(판단은 지금 시각을 아는 쪽이)');
  const L = SC.laterMarks;
  ok(same(L({ bk: now - 5, up: '2026-10-20' }, { bk: far, up: '2027-01-01' }, now), { bk: now - 5, up: '2026-10-20' }) && same(L({ bk: far, up: '2027-01-01' }, { bk: 0, up: '' }, now), { bk: 0, up: '' }) && same(L({ bk: now - 5, up: '2026-10-26' }, { bk: now - 9, up: '2026-10-01' }, now), { bk: now - 5, up: '2026-10-26' }),
    '두 탭 합치기에 지금 시각을 주면: 앞날로 적힌 백업한 때 · 그대로를 고른 날은 버리고 나머지 가운데 나중 것');
  ok(same(L({ bk: 5, up: '2026-12-01' }, { bk: far, up: '2027-01-01' }), { bk: far, up: '2027-01-01' }), '지금 시각을 안 주면 전과 같다(나중 것)');
}

/* ---------- 24) 고른 목소리(vox) (v7.3): 새 상태 · 옛 저장본 · 점검 · 이어 가는 설정 · 백업 왕복 · 두 탭 합치기 ---------- */
{
  const rt = st => read(JSON.parse(JSON.stringify(st))).state, yuna = 'com.apple.voice.compact.ko-KR.Yuna', eddy = 'com.apple.eloquence.ko-KR.Eddy';
  { const f = SC.fresh(), keys = Object.keys(f); ok(f.vox === '' && keys.indexOf('vox') === keys.indexOf('von') + 1 && keys.indexOf('sound') === keys.indexOf('vox') + 1, "새 상태: 고른 목소리 없음(vox '' = 자동)"); }
  { const s = Object.assign(good(), { vox: eddy }), r = read(JSON.parse(JSON.stringify(s))); ok(r && r.dropped === 0 && r.state.vox === eddy && same(r.state, s) && rt(rt(s)).vox === eddy && rt(Object.assign(good(), { vox: '한국어 대한민국' })).vox === '한국어 대한민국' && rt(Object.assign(good(), { vox: 'Korean|ko' })).vox === 'Korean|ko', '저장본에 적힌 선택은 점검을 거쳐도 그대로 (값 · 순서까지, 다시 저장해도)'); }
  // 옛 저장본: 그 칸이 없다 → '' (자동)
  { const v72 = JSON.parse(JSON.stringify(good())); delete v72.vox; const v70 = JSON.parse(JSON.stringify(v72)); delete v70.von; delete v70.bk; delete v70.up;
    const v1 = read({ v: 1, history: [{ date: '2025-03-01', c: 'pelvis', s: [0, 1, -1] }] }).state, v2 = read({ v: 2, vox: eddy, history: [{ date: '2025-06-01', t: 5, min: 10, dur: 600, holes: [{ id: 'plank', sets: 2, sec: 40, d: 0 }], load: {} }] }).state;
    ok(read(v72).state.vox === '' && same(read(v72).state, Object.assign(good(), { vox: '' })) && read(v70).state.vox === '' && v1.vox === '' && v2.vox === '' && SC.migrate({ v: 1, history: [] }).vox === '', "v7.2 · v7.0 · v1 · v2 저장본(그 칸이 없음) → vox '' (자동). 다른 값은 그대로"); }
  // 엉뚱한 값: 글자가 아닌 것 · 너무 긴 것 · 태그로 읽힐 글자나 제어 문자가 든 것 → '' (다듬어서 받지 않는다: 다듬은 글자는 어느 목소리의 열쇠도 아니다)
  { const bad = ['<img src=x onerror=alert(1)>', 'a"b', "a'b", 'a&b', 'a`b', 'a\nb', 'a\u0000b', 'x'.repeat(SC.VOX.MAX + 1), 5, 0, NaN, null, true, {}, [eddy], ['x']];
    const out = bad.map(b => read(Object.assign(JSON.parse(JSON.stringify(good())), { vox: b })).state);
    ok(out.every(s => s.vox === '' && !/[<>]/.test(JSON.stringify(s))) && bad.every(b => SC.okVox(b) === '') && rt(Object.assign(good(), { vox: 'x'.repeat(SC.VOX.MAX) })).vox.length === SC.VOX.MAX && SC.okVox(yuna) === yuna && SC.okVox('') === '', `엉뚱한 vox ${bad.length}가지는 빈 글자(자동)로. ${SC.VOX.MAX}자까지의 보통 글자는 그대로`); }
  // 이어 가는 설정: 운동 기록을 지우거나 예시 기록에서 넘어와도 고른 목소리는 남는다
  { const s = Object.assign(good(), { vox: yuna }), pf = SC.prefsOf(s), wiped = Object.assign(SC.fresh(), pf);
    ok(SC.PREFS.includes('vox') && pf.vox === yuna && wiped.vox === yuna && wiped.history.length === 0 && Object.assign(SC.fresh(), SC.prefsOf(good())).vox === '', '이어 가는 설정에 고른 목소리가 들어 있다: 기록을 지워도 · 예시 기록에서 넘어와도 그대로'); }
  // 백업 파일 왕복, 그리고 불러올 때: 백업에 적힌 값 그대로(다른 설정과 같다). 그 기기의 목록에 없는 목소리면 Voice가 자동으로 말한다(SC.voicePick)
  { const S0 = Object.assign(good(), { vox: eddy }), file = JSON.stringify({ app: 'baro', exported: '2026-12-12T00:00:00.000Z', data: S0 }), j = JSON.parse(file), back = read(j.data).state, prev = Object.assign(good(), { vox: yuna });
    const old = JSON.parse(JSON.stringify(good())); delete old.vox;
    ok(back.vox === eddy && SC.importMode(back, j.data, prev).vox === eddy && SC.importMode(read(old).state, old, prev).vox === yuna && SC.importMode(read(old).state, old, SC.fresh()).vox === '' && SC.voicePick([{ name: 'Yuna', lang: 'ko-KR', voiceURI: yuna }], back.vox).voice.voiceURI === yuna, '백업 파일 왕복: 고른 목소리도 그대로. 불러오면 백업의 값 — 이 기기에 없는 목소리면 자동으로 말한다. 그 칸이 없는 옛 백업이면 이 기기에서 고른 것 그대로'); }
  // (검토) 백업의 vox 칸이 모양이 틀린 값이면(손댄 파일) 칸이 없는 백업처럼 이 기기에서 고른 것 그대로다. 전에는 숫자면 이 기기의 선택이 남고, 너무 긴 글자면 자동으로 바뀌었다(같은 '틀린 값'이 달리 다뤄졌다)
  { const prev = Object.assign(good(), { vox: yuna }), imp = (v, pv = prev) => { const dd = Object.assign(JSON.parse(JSON.stringify(good())), { vox: v }); return SC.importMode(read(JSON.parse(JSON.stringify(dd))).state, dd, pv).vox; }, long = 'x'.repeat(SC.VOX.MAX);
    ok(imp(12345) === yuna && imp('y'.repeat(10000)) === yuna && imp(long + 'x') === yuna && imp(null) === yuna && imp({ a: 1 }) === yuna && imp('"><img src=x>') === yuna && imp('a\nb') === yuna && imp('y'.repeat(10000), SC.fresh()) === '' && imp(long) === long && imp(eddy) === eddy && imp('') === '' && imp('한국어 대한민국') === '한국어 대한민국',
      "백업의 vox가 틀린 값(숫자 · 너무 긴 글자 · 태그 글자 · 줄바꿈 · 객체 · null)이면 어느 것이든 이 기기에서 고른 것 그대로(처음 쓰는 기기면 자동). 바른 값이면 백업의 값('' = 자동도 값이다)"); }
  // 두 탭: 이 탭에서 바꾼 것이 아니면 그쪽 값 (음성 안내와 같다)
  { const app = require('fs').readFileSync(D + '/app.js', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    ok(SC.pick3('', '', eddy) === eddy && SC.pick3('', yuna, eddy) === yuna && SC.pick3(eddy, '', eddy) === '' && /prefs\.vox = SC\.pick3\(synced\.p\.vox, S\.vox, E\.vox\)/.test(app) && /p: \{ mode: S\.mode, tip: S\.tip, voice: S\.voice, vox: S\.vox \}/.test(app), '두 탭의 고른 목소리: 바꾼 쪽의 값 (건드리지 않은 탭이 다른 탭에서 고른 목소리를 자동으로 되돌리지 않는다)'); }
}

/* 성장 기록 · 날짜별 운동과 근육 지도 */
{
  const d = '2027-01-02', prev = '2026-12-31';
  const make = (date, level, dur, id = 'bridge') => SC.makeEntry(date, { level, min: 5, steps: [{ id, sets: 2, sec: 30 }] }, [{ d: 0, form: 70, v: 30 }], dur, 0, true);
  const history = [make(prev, 'normal', 175), make(d, 'normal', 164), make(d, 'easy', 126), make(d, 'hard', 100), make(d, 'normal', 12), make('2027-01-03', 'easy', 307)];
  history[1].holes.push({ ...history[1].holes[0], d: 2 }, { ...history[1].holes[0], skip: true });
  const before = JSON.stringify(history), did = e => Gf.ballsFor(e) > 0, log = SC.trainingLog(history, '2027-01-01', d, did);
  ok(same(Object.keys(log.dates), [d]) && log.dates[d].entries.length === 3 && log.dates[d].seconds === 390, '운동 달력은 하루 여러 회의 운동 시간을 합산하고 앞날·기간 밖·몇 초 만에 넘긴 기록은 제외');
  ok(log.load.glute === 180 && log.load.ham === 120 && log.load.abs === 60, '근육 지도는 끝낸 동작의 단련 비중만 합산하고 건너뜀과 못 끝냄은 제외');
  ok(log.byRegion.glute.bridge.count === 2 && log.byRegion.glute.bridge.seconds === 120 && log.byRegion.glute['bridge@hard'].seconds === 60, '기본 동작은 모으고 하드의 한 발 브릿지는 별도 표시');
  const both = make(d, 'easy', 180, 'hipFlexor');
  ok(same(SC.trainingLog([both], d, d, did).load, both.load) && before === JSON.stringify(history), '좌우 동작의 시간은 기존 부위별 기록과 같고 화면 계산은 원본을 그대로 둔다');
  ok(!SC.measuredCamera({ id: 'bridge', v: 0, form: null, d: 0 }) && SC.measuredCamera({ id: 'bridge', v: 0, form: 70, d: 0 }), '인정률 그래프에서 미측정과 실제 0%를 구분');
}

/* 월간 운동 리포트 */
{
  const hole = (form, v, id = 'bridge', sec = 40) => ({ id, sets: 1, sec, form, v, d: 0 });
  const entry = (date, holes, extra) => ({ date, holes, min: 5, cam: true, dur: 120, lv: 'normal', ...extra });
  const report = (s, date = '2027-01-12') => SC.monthlyReport(s, date, e => Gf.ballsFor(e) > 0);
  const state = { ...SC.fresh(), history: [
    entry('2026-12-01', [hole(60, 15), hole(70, 15, 'ppt')], { lv: 'easy' }),
    entry('2026-12-12', [hole(70, 30)]),
    entry('2026-12-13', [hole(97, 40)]),
    entry('2027-01-01', [hole(80, 40), hole(null, 0), { ...hole(99, 40, 'ppt'), d: 2 }]),
    entry('2027-01-01', [hole(90, 0, 'hipFlexor', 60)]),
    entry('2027-01-03', [hole(null, null)], { cam: false, dur: 68 }),
    entry('2027-01-04', [hole(10, 5)], { dur: 5 }),
    entry('2027-01-05', [{ ...hole(10, 5), skip: true }]),
    entry('2027-01-06', [hole(100, 40)], { demo: true }),
    entry('2027-01-12', [hole(70, 20)]),
    entry('2027-01-13', [hole(100, 40)])
  ], checks: [
    { date: '2026-12-12', wall: 3 }, { date: '2026-12-13', wall: 1 },
    { date: '2027-01-01', wall: 1 }, { date: '2027-01-02' }, { date: '2027-01-08', wall: 1, demo: true },
    { date: '2027-01-12', rot: 2 }, { date: '2027-01-13', rot: 3 }
  ] };
  const before = JSON.stringify(state), r = report(state);
  ok(r.previous.from === '2026-12-01' && r.previous.to === '2026-12-12' && r.previous.days === 2 && r.previous.minutes === 4 && r.previous.alignment === 35 && r.previous.camera === 50, '월간 리포트 · 1월은 전년 12월 같은 날짜까지만 비교');
  ok(r.current.days === 3 && r.current.minutes === 7, '같은 날은 하루, 시간은 합계에서 반올림. 예시·전부 건너뜀·몇 초 만에 넘김·내일은 제외');
  ok(r.current.alignment === 78 && r.current.camera === 30, '측정된 정렬 지수만 평균. 카메라는 인정 60초 ÷ 계획 200초, 좌우·실제 0초 포함, 미측정·못 끝냄 제외');
  ok(r.comparable === 1 && same(r.improved, [{ id: 'bridge', lv: 'normal', gain: 10 }]) && r.focus.region === 'glute' && r.focus.move.score === 75, '같은 동작의 자세 평균 65 → 75점, 다음 집중 부위는 브릿지의 둔근');
  ok(report({ ...state, demo: true }) === null && before === JSON.stringify(state), '예시 상태는 리포트 없음, 계산 전후 저장 원본 그대로');
  const none = report(SC.fresh());
  ok(none.current.days === 0 && none.current.minutes === null && none.current.alignment === null && none.current.camera === null && !none.improved.length && !none.focus, '기록이 없으면 측정값·개선 동작·집중 부위도 없음');
  const old = report({ ...SC.fresh(), history: [entry('2027-01-01', [hole(null, 0)], { dur: 0 })] });
  ok(old.current.days === 1 && old.current.minutes === null && old.current.camera === null && old.focus.region === 'abs' && !old.focus.move, '시간을 모르는 옛 기록과 카메라 미측정은 수치에서 제외, 자세 점수가 없으면 단련 시간이 짧은 부위 안내');
  const hard = report({ ...state, history: [state.history[0], entry('2027-01-12', [hole(95, 0)], { lv: 'hard' })] });
  ok(hard.current.camera === 0 && !hard.comparable && !hard.improved.length, '측정된 인정률 0%는 보존. 한 발 브릿지와 기본 브릿지는 비교하지 않음');
  const ranked = report({ ...SC.fresh(), history: [
    entry('2026-12-01', [hole(60, 10), hole(60, 10, 'ppt'), hole(60, 10, 'hipFlexor')]),
    entry('2027-01-01', [hole(62, 15), hole(70, 15, 'ppt'), hole(80, 15, 'hipFlexor')])
  ] });
  ok(ranked.comparable === 3 && same(ranked.improved.map(m => [m.id, m.gain]), [['hipFlexor', 20], ['ppt', 10]]), '가장 많이 개선된 두 동작만 오름폭이 큰 순서대로');
  const oldBand = report({ ...SC.fresh(), history: [
    entry('2026-12-01', [hole(40, 10, 'pallof')]),
    entry('2027-01-01', [hole(50, 10, 'pallof'), hole(75, 30, 'bridge')])
  ] });
  ok(oldBand.improved[0].id === 'pallof' && oldBand.focus.move.id === 'bridge', '밴드 동작은 지난달과 비교하되 다음 집중 동작으로 권하지 않음');
  ok(report(SC.fresh(), '2024-03-31').previous.to === '2024-02-29' && report(SC.fresh(), '2025-03-31').previous.to === '2025-02-28' && report(SC.fresh(), '2026-05-01').previous.to === '2026-04-01', '지난달이 짧으면 말일까지 비교 · 윤년, 평년, 월초');
}

console.log(fail ? `\n${fail} FAILED` : '\n모두 통과');
process.exit(fail ? 1 : 0);

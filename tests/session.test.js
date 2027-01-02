// 추천 엔진 테스트: node tests/session.test.js
global.window = {};
const D = require('path').join(__dirname, '..');
require(D + '/data.js'); require(D + '/session.js');
const SC = window.SC, EX = SC.EX;
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) fail++; };
const today = '2026-12-12';
const entry = (date, ids, extra = {}) => ({ date, holes: ids.map(id => ({ id, sets: 2, sec: 40, d: 0, form: null, ...(extra[id] || {}) })) });

// 주간 목표는 종료된 주에만 적용한다. 실제 운동 인정 기준은 앱에서 쓰는 함수를 그대로 받는다.
{
  const s = SC.fresh(), report = (state, date) => SC.weeklyRecap(state, date, e => !e.skipped);
  ok(!report({ ...s, demo: true }, today) && report(s, today).known === 0,
    '지난 8주 · 예시 기록은 제외하고 옛 목표를 현재 값으로 채우지 않음');
  s.plan.days = [];
  SC.rememberWeekGoal(s, '2026-12-15');
  s.plan.days = [5];
  SC.rememberWeekGoal(s, '2026-12-21');
  s.plan.days = [1, 3];
  SC.rememberWeekGoal(s, '2026-12-27');
  SC.rememberWeekGoal(s, '2027-01-02');
  ok(JSON.stringify(s.weekGoals) === JSON.stringify([{ from: '2026-12-14', goal: 3 }, { from: '2026-12-21', goal: 2 }]),
    '지난 8주 · 선택한 요일이 없으면 3일, 주 중 바뀐 목표는 일요일의 최종 값만 유지');
  s.history = [{ date: '2026-12-13' }, { date: '2026-12-15', skipped: true }, { date: '2026-12-16', demo: true },
    { date: '2026-12-22' }, { date: '2026-12-22' }, { date: '2026-12-26', partial: true }, { date: '2027-01-04' }];
  const before = JSON.stringify(s), r = report(s, '2027-01-04');
  ok(r.weeks.length === 8 && r.weeks[0].from === '2026-11-09' && r.weeks[7].to === '2027-01-03' &&
    report(s, '2027-01-03').weeks[7].to === '2026-12-27', '지난 8주 · 월요일부터 일요일까지, 연도 경계와 진행 중인 이번 주 제외');
  ok(r.known === 3 && r.met === 1 && r.returns === 1 && r.weeks[4].hit === null && r.weeks[5].hit === false &&
    r.weeks[6].back && r.weeks[6].count === 2 && r.weeks[6].days.join() === 'false,true,false,false,false,true,false' &&
    r.weeks[7].count === 0 && JSON.stringify(s) === before,
    '지난 8주 · 같은 날은 한 번, 인정된 부분 기록 포함, 예시·건너뜀 제외, 목표 미상과 0일 구분, 복귀 주만 집계');
  const clean = SC.readState({ ...SC.fresh(), weekGoals: [...s.weekGoals, null, { from: '2026-12-12', goal: 5 },
    { from: '2026-12-07', goal: 0 }, { from: '<svg>', goal: 7 }, { from: '2026-12-14', goal: 9 }] }).state;
  ok(JSON.stringify(clean.weekGoals) === JSON.stringify(s.weekGoals) && !('weekGoals' in SC.prefsOf(clean)),
    '지난 8주 · 백업을 읽을 때 잘못된 목표 제외, 운동 기록 삭제 때 목표 변경 이력도 삭제');
  for (let i = 0; i < 20; i++) {
    s.plan.days = i % 2 ? [1, 3] : [2];
    SC.rememberWeekGoal(s, SC.shift('2027-01-04', 7 * i));
  }
  ok(s.weekGoals.length === 9 && report(s, '2027-05-17').known === 8, '지난 8주 · 주마다 바꿔도 9개로 8주와 현재 목표 복원');
}

// 1) 이력 없음: 모든 시간에서 예산을 지키고 세 목적이 다 들어감
for (const m of SC.MINUTES) {
  const r = SC.recommend({ minutes: m, today });
  const ids = r.steps.map(s => s.id);
  ok(r.steps.length === SC.STEPS[m] && Math.abs(r.est - m * 60) <= m * 60 * 0.05, `${m}분: ${r.steps.length}개, 예상 ${(r.est / 60).toFixed(1)}분`);
  if (m >= 10) ok(r.mix.pelvis && r.mix.mobility && r.mix.strength, `${m}분 목적 혼합 ${JSON.stringify(r.mix)}`);
  ok(ids.every((id, i) => i === 0 || id !== ids[i - 1]), `${m}분 같은 운동 연속 없음`);
}
ok(/첫 운동/.test(SC.recommend({ minutes: 30, today }).reasons[0]), '첫 운동 이유');

// 2) 최근 하체·코어만 했고 골반 정렬은 오래 안 함 → 골반 정렬 우선
const strong = ['plank', 'bear', 'sidePlank', 'wgs', 'hip9090', 'address', 'openBook'];
const h2 = [entry('2026-12-06', ['ppt', 'breath9090', 'hipFlexor', 'bridge']), entry('2026-12-10', strong), entry('2026-12-11', strong)];
let r = SC.recommend({ history: h2, minutes: 30, today });
ok(r.focus === 'pelvis', '골반 정렬 공백 → 우선: ' + r.focus + ' / ' + r.reasons[0]);
{ const G = SC.goalSec({ holes: r.steps.map(x => ({ ...x, d: 0 })) }); ok(G.pelvis >= G.strength && G.pelvis >= G.mobility, '골반 정렬 기여 시간이 가장 큼 ' + JSON.stringify(Object.fromEntries(Object.entries(G).map(([k, v]) => [k, Math.round(v)])))); }

// 3) 주간 체크에서 회전(유연성)이 낮음 → 유연성 비중 증가
const base = SC.recommend({ history: [entry('2026-12-11', ['ppt', 'wgs', 'plank'])], minutes: 30, today });
r = SC.recommend({ history: [entry('2026-12-11', ['ppt', 'wgs', 'plank'])], checks: [{ date: '2026-12-09', wall: 1, rot: 3, core: 1 }], minutes: 30, today });
ok(r.focus === 'mobility' && r.mix.mobility >= base.mix.mobility, '회전 체크 낮음 → 유연성 우선 ' + JSON.stringify(r.mix) + ' / ' + r.reasons[0]);

// 4) 체감 '힘듦' 누적 → 시간 줄이고 이유 표시
const p = SC.nextProg(SC.nextProg(1, 1), 1);
ok(p === 0.81, '힘듦 2번 → 배율 ' + p);
const plain = SC.fit('plank', 100, 1), easy = SC.fit('plank', 100, 0.81);
ok(easy.sec < plain.sec && SC.fit('plank', 100, 1.3).sec > plain.sec, `배율 적용 fit: ${plain.sets}x${plain.sec} → ${easy.sets}x${easy.sec}`);
r = SC.recommend({ history: h2, prog: { hipFlexor: 0.81 }, minutes: 30, today });
ok(r.reasons.some(x => /고관절 굴곡근.*줄였/.test(x)) || !r.steps.some(s => s.id === 'hipFlexor'), '난이도 조정 이유: ' + r.reasons.join(' | '));

// 5) 자세 점수 낮은 운동은 다시 연습
r = SC.recommend({ history: [entry('2026-12-05', ['deadbug'], { deadbug: { form: 55 } }), entry('2026-12-11', ['catCow', 'hip9090'])], minutes: 30, today });
ok(r.steps.some(s => s.id === 'deadbug') && r.reasons.some(x => /데드버그.*55점/.test(x)), '자세 연습: ' + r.reasons.join(' | '));

// 6) 자세 위치 순서 (본운동이 누워서 → 서서)
const POS = SC.POS, pos = r.steps.slice(2, -1).map(s => POS.indexOf(EX[s.id].pos));
ok(pos.every((v, i) => i === 0 || v >= pos[i - 1]), '자세 순서 ' + pos.join(','));

// 7) 정렬 지수
ok(SC.alignIndex({ wall: 2, rot: 3, core: 1 }) === 63, '정렬 지수 = ' + SC.alignIndex({ wall: 2, rot: 3, core: 1 }));
// 8) 교체된 운동(클램쉘)은 추천하지 않음, 새 운동은 모두 후보에 들어감
{
  const seen = new Set();
  for (let k = 0; k < 40; k++) for (const m of [10, 30, 60]) SC.recommend({ minutes: m, today, seed: 's' + k }).steps.forEach(s => seen.add(s.id));
  ok(!seen.has('clamshell'), '클램쉘은 추천에서 빠짐');
  ok(!seen.has('pallof') && !SC.canRecommend('pallof') && !SC.canRecommend('clamshell') && !SC.canRecommend('constructor') && !SC.canRecommend('gone') && SC.canRecommend('openBook'), '밴드 동작과 교체된 동작은 새 추천에서 제외');
  const fresh = ['sideAbd', 'wallSit', 'sldl', 'rockback', 'hipIR', 'tRot'].filter(id => !seen.has(id));
  ok(!fresh.length, '새 운동이 추천에 등장 (빠진 것: ' + fresh.join(',') + ')');
  ok(Object.values(EX).every(e => e.ev && 'ABC'.includes(e.ev.lv) && e.ev.t), '모든 운동에 근거 등급');
}
// 9) 나이별 추천 비중
{
  const a = SC.targetFor(1976, 2026), b = SC.targetFor(null, 2026), c = SC.targetFor(1960, 2026);
  ok(a.age === 50 && a.t.strength === 0.3 && a.t.pelvis === 0.35, '50세 → ' + JSON.stringify(a.t));
  ok(b.age == null && b.t === SC.TARGET, '나이 모름 → 기본 비중');
  ok(c.t.strength === 0.35, '66세 → 하체·코어 35%');
  for (const t of [a.t, b.t, c.t]) ok(Math.abs(t.pelvis + t.mobility + t.strength - 1) < 1e-9, '비중 합 100%');
  const r2 = SC.recommend({ history: h2, minutes: 30, today, target: a.t });
  ok(r2.reasons.some(x => /목표\(35%\)/.test(x)), '추천 이유에 맞춤 비중 사용: ' + r2.reasons[0]);
}
// 10) 잘못된 출생 연도(미래)도 기본 비중으로, 60분 루틴은 같은 운동을 반복하지 않음
ok(SC.targetFor(2030, 2026).t === SC.TARGET, '미래 출생 연도 → 기본 비중 (오류 없음)');
{
  let rep = 0;
  for (let k = 0; k < 200; k++) { const ids = SC.recommend({ history: h2, minutes: 60, today, seed: 'r' + k }).steps.map(s => s.id); if (new Set(ids).size < ids.length) rep++; }
  ok(rep === 0, '60분 200회 중 반복 포함 ' + rep + '회');
}
// 11) '다른 구성' 없이 항상 가장 좋은 구성: 시드와 무관하게 같은 결과
{ const a = SC.recommend({ history: h2, minutes: 30, today, seed: 'a' }), b = SC.recommend({ history: h2, minutes: 30, today, seed: 'zz' });
  ok(a.steps.map(x => x.id).join() === b.steps.map(x => x.id).join(), '같은 조건이면 같은 루틴'); }

/* ---------- 난이도 (이지 · 보통 · 하드) ---------- */
const LV = SC.LEVEL_KEYS, sig = r => r.steps.map(h => h.id + ':' + h.sets + ':' + h.sec).join(',') + '|' + r.est;
const dens = r => r.work / r.est; // 운동 밀도 = 실제로 움직이는 시간 ÷ 전체 시간
const cases = { '이력 없음': {}, '이력 있음': { history: h2 }, '배율·체크': { history: h2, prog: { hipFlexor: 0.81, plank: 1.21, bridge: 1.1, catCow: 0.9 }, checks: [{ date: '2026-12-09', wall: 3, rot: 2, core: 1 }], target: SC.targetFor(1976, 2026).t } };
// 12) 이지 = 난이도가 생기기 전과 같은 운동 구성·휴식·템포. level을 안 주면 이지
//     운동 고르기와 순서는 v5.4 그대로이고, v6.1부터 운동별 시간만 목표 비중에 맞춰 달라진다(아래 16). 아래 값은 v6.1 기준 고정값
{
  const ids54 = { // v5.4 코드가 고른 운동과 순서
    '5': 'breath9090,ppt,address',
    '10': 'breath9090,ppt,hipIR,catCow,wallSit,hipFlexor',
    '30': 'breath9090,ppt,reverseCrunch,sidePlank,catCow,hip9090,address,wallSit,hipFlexor',
    '60': 'breath9090,ppt,catCow,reverseCrunch,bridge,hipIR,sideAbd,sidePlank,birdDog,tRot,bear,wgs,hip9090,address,wallSit,splitSquat,hipFlexor,child'
  };
  const was = {
    '5': 'breath9090:1:45,ppt:2:50,address:2:40|294',
    '10': 'breath9090:1:45,ppt:2:40,hipIR:2:40,catCow:2:40,wallSit:2:40,hipFlexor:1:45|598',
    '30': 'breath9090:4:45,ppt:3:40,reverseCrunch:3:40,sidePlank:2:30,catCow:4:40,hip9090:4:45,address:4:40,wallSit:3:40,hipFlexor:2:45|1777',
    '60': 'breath9090:5:45,ppt:5:40,catCow:5:40,reverseCrunch:5:40,bridge:4:40,hipIR:3:40,sideAbd:2:40,sidePlank:1:30,birdDog:1:45,tRot:2:40,bear:3:30,wgs:3:40,hip9090:3:45,address:3:40,wallSit:3:40,splitSquat:2:40,hipFlexor:2:45,child:3:40|3594'
  };
  for (const m of SC.MINUTES) {
    const e = SC.recommend({ minutes: m, today, level: 'easy' }), n = SC.recommend({ minutes: m, today });
    ok(e.steps.map(h => h.id).join() === ids54[m], `이지 ${m}분: 운동 구성·순서는 v5.4 그대로`);
    ok(sig(e) === was[m] && sig(n) === was[m], `이지 ${m}분 = 난이도 없이 부른 결과 = 고정값`);
  }
  ok(sig(SC.recommend({ ...cases['이력 있음'], minutes: 30, today, level: 'easy' })) === 'breath9090:4:45,ppt:5:40,reverseCrunch:3:40,deadbug:3:45,hipIR:3:40,catCow:4:40,tRot:2:40,wallSit:3:40,hipFlexor:2:45|1812', '이지 30분(이력 있음) = 고정값');
  ok(sig(SC.recommend({ ...cases['배율·체크'], minutes: 60, today, level: 'easy' })) === 'breath9090:5:45,ppt:5:40,catCow:5:35,reverseCrunch:5:40,bridge:4:45,hipIR:3:40,sideAbd:3:40,plank:2:50,birdDog:1:45,tRot:2:40,rockback:2:40,wgs:2:40,address:3:40,wallSit:3:40,sldl:1:45,splitSquat:2:40,hipFlexor:2:35,child:3:40|3594', '이지 60분(배율·체크) = 고정값');
  const r0 = SC.recommend({ minutes: 30, today }), bad = SC.recommend({ minutes: 30, today, level: 'extreme' });
  ok(r0.level === 'easy' && r0.rest === 15 && bad.level === 'easy', 'level 없음·모르는 값 → 이지, 휴식 15초');
}
// 13) 모든 난이도 × 모든 시간: 전체 시간 ±3%, 밀도는 이지 < 보통 < 하드, 운동 구성은 같음
for (const name in cases) for (const m of SC.MINUTES) {
  const R = LV.map(lv => SC.recommend({ ...cases[name], minutes: m, today, level: lv }));
  const err = R.map(r => Math.abs(r.est - m * 60) / (m * 60)), d = R.map(dens);
  ok(err.every(e => e <= 0.03 + 1e-9), `${name} ${m}분 시간 ±3%: ` + R.map((r, i) => `${LV[i]} ${(r.est / 60).toFixed(2)}분`).join(' · '));
  ok(d[0] < d[1] && d[1] < d[2], `${name} ${m}분 밀도 이지 < 보통 < 하드: ` + d.map(x => (x * 100).toFixed(1) + '%').join(' < '));
  ok(R.every(r => r.steps.map(h => h.id).join() === R[0].steps.map(h => h.id).join()), `${name} ${m}분 난이도가 달라도 같은 운동 순서`);
  ok(R.every((r, i) => r.level === LV[i] && r.rest === SC.LEVELS[LV[i]].rest && r.est === r.steps.reduce((s, h) => s + SC.stepCost(h, LV[i]), 0) && r.steps.every(h => h.sets >= 1 && h.sets <= 5 && h.sec >= 15 && h.sec <= 75 && h.sec % 5 === 0)), `${name} ${m}분 level·rest·est·세트 범위`);
}
ok([15, 10, 8].every((v, i) => SC.restOf(LV[i]) === v), '세트 사이 휴식 15 · 10 · 8초');
// 14) 같은 조건이면 같은 루틴 (난이도별로도, 시드와 무관하게)
for (const lv of LV) {
  const a = SC.recommend({ history: h2, minutes: 30, today, level: lv, seed: 'a' }), b = SC.recommend({ history: h2, minutes: 30, today, level: lv, seed: 'zz' });
  ok(JSON.stringify(a) === JSON.stringify(SC.recommend({ history: h2, minutes: 30, today, level: lv, seed: 'a' })) && sig(a) === sig(b), `${lv}: 같은 조건이면 같은 루틴`);
}
// 15) 체감 배율이 극단이어도(전부 ×1.6, 전부 ×0.6, 섞임) 모든 난이도·시간에서 ±3%, 밀도가 거꾸로 가지 않음
{
  const ids = Object.keys(EX), mk = f => Object.fromEntries(ids.map((id, i) => [id, f(i)]));
  const progs = [mk(() => 1.6), mk(() => 0.6), mk(i => [0.6, 1, 1.6, 1.21, 0.81][i % 5]), mk(i => [1.3, 0.7][i % 2])];
  let worst = 0, inv = 0, n = 0;
  for (const prog of progs) for (const hist of [[], h2]) for (const m of SC.MINUTES) {
    const R = LV.map(lv => SC.recommend({ history: hist, prog, minutes: m, today, level: lv }));
    R.forEach(r => { worst = Math.max(worst, Math.abs(r.est - m * 60) / (m * 60)); n++; });
    if (dens(R[1]) < dens(R[0]) - 1e-9 || dens(R[2]) < dens(R[1]) - 1e-9) inv++;
  }
  ok(worst <= 0.03 + 1e-9, `극단 배율 ${n}가지: 최대 오차 ${(worst * 100).toFixed(2)}%`);
  ok(inv === 0, '극단 배율에서도 밀도 역전 없음 (역전 ' + inv + ')');
  // 무작위 배율·기록 800가지 × 5분: 모두 1세트라 줄일 휴식이 없는 짧은 루틴에서도 밀도가 거꾸로 가지 않는다 (v6 검토: 이 가운데 3가지에서 0.2%p 역전이 있었음)
  let seed = 12345, inv2 = 0, worst2 = 0; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let k = 0; k < 800; k++) {
    const prog = {}; for (const id of ids) if (rnd() < 0.7) prog[id] = Math.round((0.6 + rnd()) * 100) / 100;
    const hist = []; for (let j = Math.floor(rnd() * 6); j > 0; j--) hist.push({ date: SC.shift(today, -Math.floor(rnd() * 20)), min: 10, holes: Array.from({ length: 6 }, () => ({ id: ids[Math.floor(rnd() * ids.length)], sets: 2, sec: 30, d: Math.floor(rnd() * 4) - 1, form: null, reps: null })) });
    hist.sort((a, b) => (a.date < b.date ? -1 : 1));
    const R = LV.map(lv => SC.recommend({ history: hist, prog, minutes: 5, today, level: lv }));
    R.forEach(r => { worst2 = Math.max(worst2, Math.abs(r.est - 300) / 300); });
    if (dens(R[1]) < dens(R[0]) - 1e-9 || dens(R[2]) < dens(R[1]) - 1e-9) inv2++;
  }
  ok(inv2 === 0 && worst2 <= 0.03 + 1e-9, `무작위 배율·기록 800가지 5분: 밀도 역전 ${inv2}, 최대 오차 ${(worst2 * 100).toFixed(2)}%`);
}
// 16) 난이도 데이터: 모든 운동에 보통·하드 문구와 요령, 템포는 한 번에 12초 이하(호흡 16초), 변형 자세는 관절이 다 있음
{
  const live = Object.keys(EX).filter(id => !EX[id].retired), JOINTS = ['H', 'N', 'P', 'E1', 'W1', 'E2', 'W2', 'K1', 'F1', 'K2', 'F2'];
  let miss = [], slow = [], pose = [], text = [];
  for (const id of live) for (const lv of ['normal', 'hard']) {
    const x = SC.exAt(id, lv), sec = SC.holdSec(id, lv), t = SC.repText(id, lv, sec);
    // 반복 안내는 이지와 달라야 한다(무엇이 달라졌는지 보이게). 문구의 틀이 같아도({s}초 유지) 그 난이도의 시간으로 채운 글이 다르면 된다. 이름이 바뀌는 변형은 이름이 다르다
    if (!x.cue || (!x.variant && t === SC.repText(id, 'easy', SC.holdSec(id, 'easy'))) || x.cues.length !== 4 || x.cues[3] !== x.cue) miss.push(id + '/' + lv);
    if (x.tp && (x.tp.length !== 4 || !x.mv || x.tp.reduce((a, b) => a + b, 0) / x.per > (x.mv[0] === '내쉬기' ? 16 : 12))) slow.push(id + '/' + lv); // 호흡은 한 번이 길어도 됨
    if (!JOINTS.every(k => Array.isArray(x.A[k]) && Array.isArray(x.B[k])) || (x.variant && x.name === EX[id].name)) pose.push(id + '/' + lv);
    if (/[{}]|null|undefined|NaN/.test(t) || (x.tp ? !/\d+회/.test(t) : !t.includes(sec + '초'))) text.push(id + '/' + lv + ' ' + t);
  }
  ok(!miss.length, '보통·하드 문구·요령 (빠진 것: ' + miss.join(',') + ')');
  ok(!slow.length, '템포 4구간·한 번에 12초 이하 (어긋난 것: ' + slow.join(',') + ')');
  ok(!pose.length, '변형 자세 관절·이름 (어긋난 것: ' + pose.join(',') + ')');
  // 이지도 그 세트의 값으로 채운다: 세트 시간이 체감 배율·단순 구성에 따라 달라지므로 '12회' · '40초'처럼 못 박은 숫자는 그림·타이머와 어긋난다
  for (const id of live) for (const sec of [SC.holdSec(id, 'easy'), 60]) {
    const x = SC.exAt(id, 'easy'), t = SC.repText(id, 'easy', sec);
    if (/[{}]|null|undefined|NaN/.test(t) || (x.tp ? !t.includes(SC.repsIn(id, 'easy', sec) + '회') : !t.includes(sec + '초'))) text.push(id + '/easy ' + t);
  }
  ok(!text.length, '반복 안내 문구가 채워짐: 이지도 그 세트의 횟수·초로 (어긋난 것: ' + text.join(' | ') + ')');
  // 이지는 기본 운동 그대로, 안내 그림도 기존 속도(4.4초)가 기본
  ok(live.every(id => { const x = SC.exAt(id, 'easy'); return x.name === EX[id].name && x.reps === EX[id].reps && x.cues.join() === EX[id].cues.join() && !x.variant && !x.cue && x.A === EX[id].A && x.B === EX[id].B; }), '이지 = 기본 운동 그대로');
  ok(SC.exAt('bridge', 'easy').tp === SC.TP0 && SC.TP0.reduce((a, b) => a + b, 0).toFixed(1) === '4.4' && SC.exAt('plank', 'hard').tp === null, '이지 템포 = 기존 4.4초, 버티기는 템포 없음');
  ok(SC.exAt('bridge').lv === 'easy' && SC.exAt('bridge', 'x').lv === 'easy', '난이도 없는 호출은 이지');
  // 유지 시간: 보통 ×1.15, 하드 ×1.3 (5초 단위). 변형이 이미 힘든 운동은 늘리지 않음. 스트레칭은 60초 안쪽
  ok(SC.holdSec('wallSit', 'easy') === 40 && SC.holdSec('wallSit', 'normal') === 45 && SC.holdSec('wallSit', 'hard') === 50, '벽 앉기 40 → 45 → 50초');
  ok(SC.holdSec('plank', 'hard') === 40 && SC.holdSec('sidePlank', 'hard') === 30 && SC.exAt('plank', 'hard').variant, '플랭크·사이드 플랭크 하드는 변형, 시간은 그대로');
  ok(SC.holdSec('hipFlexor', 'hard') === 60 && SC.holdSec('hipFlexor', 'hard', 0.81) < 60, '고관절 스트레치 하드 60초, 체감 배율도 함께 적용');
  // 반복 수 = 세트 시간 ÷ 템포
  ok(SC.repsIn('bridge', 'normal', 45) === 6 && SC.repsIn('hip9090', 'normal', 50) === 10 && SC.repsIn('plank', 'normal', 45) === null, '반복 수 계산 (브릿지 45초 6회, 90/90 전환 50초 10회)');
  ok(SC.repText('bridge', 'hard', 50) === '좌우 번갈아 5회 · 위에서 2초, 4초에 내리기' && SC.repText('plank', 'normal', 45) === '45초 유지' && SC.repText('bridge', 'easy', 40) === '9회 · 정점에서 1초' && SC.repText('bridge', 'easy', 60) === '13회 · 정점에서 1초' && SC.repText('wallSit', 'easy', 50) === '50초 유지, 숨은 계속' && SC.repText('hip9090', 'easy', 45) === '좌우 번갈아 10회', '반복 안내 문구 (이지의 횟수 = 안내 그림이 그 시간에 하는 횟수)');
}
// 17) 시간 배분(v6.1): 추천대로 계속 하면 목적별 실제 시간 비중이 목표 비중 가까이로 간다.
//     고치기 전에는 30분 보통 주 4회(76년생)가 31/48/21 (목표 35/35/30), 매일 60분이 28/38/35 (목표 40/35/25)였고
//     '이번 주 ○○ 비중이 목표보다 낮아요'가 거의 매번 나왔다
{
  const sim = (p, weeks = 12) => {
    const tgt = SC.targetFor(p.birth, 2026).t, hist = [], tot = { pelvis: 0, mobility: 0, strength: 0 };
    let day = '2026-01-05', low = 0, n = 0, worst = 0, head = 0;
    for (let w = 0; w < weeks; w++) for (let d = 0; d < 7; d++, day = SC.shift(day, 1)) {
      if (!p.days.includes(d)) continue;
      const r = SC.recommend({ history: hist, minutes: p.min, today: day, target: tgt, level: p.lv }), e = { date: day, min: p.min, holes: r.steps.map(h => ({ ...h, d: 0 })) }, g = SC.goalSec(e);
      for (const k in tot) tot[k] += g[k];
      if (r.reasons.some(x => /목표\(\d+%\)보다 낮아요/.test(x))) low++;
      if (Object.keys(g).some(k => g[k] > g[r.focus] + 1e-9)) head++; // 제목이 실제로 시간이 가장 많은 목적이 아님
      worst = Math.max(worst, Math.abs(r.est - p.min * 60) / (p.min * 60)); hist.push(e); n++;
    }
    const s = tot.pelvis + tot.mobility + tot.strength;
    return { off: Math.max(...Object.keys(tot).map(k => Math.abs(tot[k] / s - tgt[k]))), txt: Object.keys(tot).map(k => Math.round(tot[k] / s * 100)).join('/') + ' (목표 ' + Object.keys(tot).map(k => Math.round(tgt[k] * 100)).join('/') + ')', low, n, worst, head };
  };
  const owner = sim({ min: 30, lv: 'normal', days: [1, 3, 5, 6], birth: 1976 }), def30 = sim({ min: 30, lv: 'normal', days: [0, 2, 4], birth: null });
  const d60 = sim({ min: 60, lv: 'normal', days: [0, 1, 2, 3, 4, 5, 6], birth: null }), e10 = sim({ min: 10, lv: 'easy', days: [0, 1, 2, 3, 4], birth: null });
  ok(owner.off <= 0.03 && owner.low <= 2, `30분 보통 주 4회(76년생): 실제 비중 ${owner.txt}, '목표보다 낮아요' ${owner.low}/${owner.n}회`);
  ok(def30.off <= 0.03 && def30.low <= 2, `30분 보통 주 3회: 실제 비중 ${def30.txt}, '목표보다 낮아요' ${def30.low}/${def30.n}회`);
  ok(e10.off <= 0.04 && e10.low <= 3, `10분 이지 주 5회: 실제 비중 ${e10.txt}, '목표보다 낮아요' ${e10.low}/${e10.n}회`);
  // 매일 60분은 골반 정렬이 주목적인 운동이 4가지뿐이라 40%에 다 닿지는 못한다(한 운동을 1.35배보다 길게 하지 않음). 그래도 7%p 안
  ok(d60.off <= 0.07 && d60.low <= 2, `매일 60분: 실제 비중 ${d60.txt}, '목표보다 낮아요' ${d60.low}/${d60.n}회`);
  ok([owner, def30, d60, e10].every(x => x.worst <= 0.03 + 1e-9 && x.head === 0), '그 모든 루틴이 시간 ±3% 안, 제목(○○ 중심)은 시간이 가장 많이 가는 목적');
  // 한 운동의 시간은 같은 시간으로 나눴을 때의 0.75~1.35배 예산에서 출발한다: 30분 루틴에서 한 운동이 6분을 넘지 않는다
  const r30 = LV.map(lv => SC.recommend({ history: h2, minutes: 30, today, level: lv, target: SC.targetFor(1976, 2026).t }));
  ok(r30.every(r => r.steps.every(h => SC.stepCost(h, r.level) <= 360)), '30분 루틴: 한 운동이 6분을 넘지 않음 (가장 긴 것 ' + Math.max(...r30.flatMap(r => r.steps.map(h => SC.stepCost(h, r.level)))) + '초)');
  const rr = SC.recommend({ history: h2, minutes: 30, today });
  ok(rr.top === 'pelvis' && SC.GOALS[rr.focus] && rr.need[rr.top] >= Math.max(...Object.values(rr.need)) - 1e-9, 'top = 오늘 가장 보강이 필요한 목적, focus = 제목: ' + rr.top + ' / ' + rr.focus);
}

/* ---------- 동작 구성: 단순 · 일반 (v7) ---------- */
const POOL = SC.SIMPLE, NS = SC.SIMPLE_N, idsOf = r => r.steps.map(h => h.id), tgt50 = SC.targetFor(1976, 2026).t;
const simple = a => SC.recommend({ today, ...a, mode: 'simple' });
// 씨앗이 정해진 난수 (시험마다 같은 입력)
const lcg = seed => { let s = seed; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, int = k => Math.floor(rnd() * k); return { rnd, int, one: a => a[int(a.length)] }; };
// (v7.2 재검토) 위의 lcg는 곱이 2^53을 넘어 반올림되므로 10,466번 뽑으면 같은 수가 되풀이된다(18번의 '씨앗 입력 480가지'는 서로 다른 입력이 38가지뿐이었다).
// 옛 고리와 그 지문은 그대로 두고, 새로 쓰는 고리는 이 생성기(mulberry32: 정수 곱은 Math.imul)로 한다
const rng32 = seed => { let a = seed >>> 0; const rnd = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, int = k => Math.floor(rnd() * k); return { rnd, int, one: x => x[int(x.length)] }; };
// app.js의 함수 하나를 그 글자 그대로 가져와 돌린다(브라우저 없이). env = 그 함수가 바깥에서 쓰는 이름들: 함수가 바깥 변수에 값을 넣으면 env의 같은 이름에 들어간다
//   (v7.2 재검토: app.js의 줄을 정규식으로만 확인했더니, 확인하는 글자는 그대로 두고 동작만 바꾼 변경을 시험이 몰랐다)
const appSrc = require('fs').readFileSync(D + '/app.js', 'utf8');
const appFn = (head, env, tail = '\n}') => { const i = appSrc.indexOf(head); if (i < 0) throw new Error('app.js에 없음: ' + head); const src = appSrc.slice(i, appSrc.indexOf(tail, i) + tail.length); return new Function('env', 'with (env) { return (' + src.replace(/^(async )?function \w+/, '$1function').replace(/;$/, '') + '); }')(env); };
const later = []; // 기다려야 하는 시험(공유 시트처럼 약속으로 끝나는 것): 맨 끝에서 차례로 돌린다
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
// 18) 일반 모드는 단순 모드가 생기기 전과 똑같다: v6.1의 recommend를 씨앗 입력 480가지(기록·체크·체감 배율·시간·난이도·나이)로 돌려 둔 지문과 비교한다.
//     mode를 안 주거나 'full'·모르는 값을 줘도 같은 결과이고, 루틴에 mode: 'full'만 더 붙는다
{
  const all = Object.keys(EX).concat(['gone']);
  const make = R => { const cases = []; for (let k = 0; k < 480; k++) {
    const day = SC.shift('2026-01-01', R.int(700)), hist = [];
    for (let j = R.int(4) ? R.int(30) : 0; j > 0; j--) hist.push({ date: SC.shift(day, -R.int(R.int(3) ? 15 : 60)), t: R.int(1e6), min: R.one(SC.MINUTES), lv: R.one(['easy', 'normal', 'hard', undefined]), dur: R.int(3600),
      holes: Array.from({ length: 1 + R.int(12) }, () => ({ id: R.one(all), sets: 1 + R.int(5), sec: 15 + 5 * R.int(13), d: R.int(8) ? R.int(3) - 1 : 2, form: R.int(3) ? null : 40 + R.int(60), reps: null })) });
    hist.sort(byDate);
    const checks = []; for (let j = R.int(3) ? R.int(4) : 0; j > 0; j--) { const c = { date: SC.shift(day, -R.int(40)) }; for (const q of ['wall', 'rot', 'core']) if (R.int(4)) c[q] = 1 + R.int(3); checks.push(c); }
    checks.sort(byDate);
    const prog = {}; if (R.int(3)) for (const id of all) if (R.int(2)) prog[id] = Math.round((0.6 + R.rnd()) * 100) / 100;
    const a = { history: hist, checks, prog, minutes: R.one(SC.MINUTES), today: day, seed: 's' + R.int(99) };
    const l = R.one(['easy', 'normal', 'hard', undefined, 'x']); if (l !== undefined) a.level = l;
    const b = R.one([null, null, 1976, 1960, 1990]); if (b) a.target = SC.targetFor(b, +day.slice(0, 4)).t;
    cases.push(a);
  } return cases; };
  // (재검토) lcg로 뽑은 480가지는 수가 되풀이돼 서로 다른 입력이 38가지뿐이다. 그 지문(was · now)은 그대로 두고, 같은 방법으로 rng32에서 뽑은 480가지(모두 다르다)의 지문을 하나 더 견준다
  const cases = make(lcg(20261213)), cases2 = make(rng32(20261213));
  const print = (extra, list = cases) => { const H = {}, crypto = require('crypto'); let modes = true;
    for (const a of list) { const r = SC.recommend({ ...a, ...extra }); modes = modes && r.mode === 'full'; delete r.mode; (H[a.minutes] = H[a.minutes] || crypto.createHash('sha256')).update(JSON.stringify(r)); }
    return SC.MINUTES.map(m => H[m].digest('hex').slice(0, 12)).join(' ') + (modes ? '' : ' (mode가 full이 아님)'); };
  const was = '16870693371a 06542e065eae a542e94d3dd4 8a21b3f0d1dd'; // 5 · 10 · 30 · 60분 (v6.1, 이 시험을 넣기 전의 코드로 만든 값)
  // v7.2: 정적 스트레칭의 한 세트 상한이 75 → 60초가 됐다(SC.SEC_MAX.stretch). 그 상한만 75로 되돌리면 지금도 v6.1과 똑같은 결과여야 한다 (달라진 것은 그 상한뿐)
  //   (검토) 되돌릴 때 숫자 60을 써넣으면 엔진의 상한을 65 · 75 · 90으로 바꿔도 이 뒤의 시험이 모두 통과한다 → 바꾸기 전에 엔진의 값을 확인하고, 그 값으로 되돌린다
  const cap0 = SC.SEC_MAX.stretch;
  ok(cap0 === 60, '엔진의 정적 스트레칭 상한(session.js SEC_MAX.stretch)은 60초: ' + cap0);
  SC.SEC_MAX.stretch = 75;
  try {
    ok(cases.filter(c => c.history.length).length > 300 && print({}) === was, '일반 모드 = v6.1과 같은 결과 (씨앗 입력 480가지, mode 없이, 스트레칭 상한을 75초로 되돌렸을 때): ' + print({}));
    ok(print({ mode: 'full' }) === was && print({ mode: 'x' }) === was, "mode: 'full'·모르는 값도 같은 결과");
    // 둘째 지문: v6.1의 session.js · data.js(git d06df9c)로 같은 480가지를 돌려 만든 값
    const was2 = 'a2007cdd22c5 43f86d12d474 b0a50c42cbab 6f9dd547b91d', distinct = new Set(cases2.map(c => JSON.stringify(c))).size;
    // v7.5부터 밴드가 필요한 운동은 빠진다. 옛 지문은 그 제한도 원래대로 한 상태에서 검증한다.
    const gear = EX.pallof.gear;
    let before;
    try {
      delete EX.pallof.gear;
      before = cases2.map(a => SC.recommend(a));
      ok(distinct === 480 && new Set(cases.map(c => JSON.stringify(c))).size < 100 && cases2.filter(c => c.history.length).length > 300 && print({}, cases2) === was2 && print({ mode: 'full' }, cases2) === was2, `일반 모드 = v6.1과 같은 결과, 서로 다른 입력 ${distinct}가지로도 (스트레칭 75초, 밴드 허용): ` + print({}, cases2));
    } finally { EX.pallof.gear = gear; }
    const band = r => idsOf(r).includes('pallof');
    ok(before.some(band) && cases2.every((a, i) => {
      const r = SC.recommend(a);
      return !band(r) && (band(before[i]) || JSON.stringify(r) === JSON.stringify(before[i]));
    }), '밴드 운동이 들어 있던 조합만 바뀌고 나머지는 지문 그대로');
  } finally { SC.SEC_MAX.stretch = cap0; }
  // 그 480가지 가운데 60초 상한으로 달라지는 루틴. 대부분은 상한이 없을 때 60초를 넘는 정적 스트레칭이 있던 루틴이다
  //   (늘 그런 것은 아니다: 시간을 맞추는 ±10초 조정이 낮아진 기본 시간을 가운데로 삼아, 60초이던 스트레칭이 50~55초가 되는 루틴도 드물게 있다 — 이 480가지에는 없다)
  { let diff = 0, long = 0;
    for (const a of cases2) { SC.SEC_MAX.stretch = 75; let x; try { x = SC.recommend(a); } finally { SC.SEC_MAX.stretch = cap0; } const y = SC.recommend(a); if (JSON.stringify(x.steps) !== JSON.stringify(y.steps)) { diff++; if (x.steps.some(h => SC.isStretch(h.id, a.level) && h.sec > 60)) long++; } if (y.steps.some(h => h.sec > SC.maxSec(h.id, a.level))) diff = -1e9; }
    ok(SC.SEC_MAX.stretch === 60 && diff > 20 && long > 20 && long <= diff, `60초 상한으로 달라지는 것: 480가지 가운데 ${diff}가지 (그 가운데 60초를 넘는 스트레칭이 있던 루틴 ${long}가지), 어느 결과에도 상한을 넘는 세트는 없음`); }
  // 60초 상한에서의 지문: 이 입력들 가운데 5분 · 30분 묶음만 달라진다. 10분 · 60분 묶음은 v6.1 그대로
  //   (재검토) 달라지는 것은 스트레칭이 60초를 넘던 루틴만이 아니다: 시간을 맞추는 ±10초 조정(tune)이 낮아진 기본 시간(70 → 60초)을 가운데로 삼으므로,
  //   60초이던 스트레칭이 50~55초가 되는 루틴도 있다(30~60초 권장 안이다). 상한을 75초로 되돌리면 모두 v6.1과 같다(위)
  const now = 'a59fa692b8d9 06542e065eae aee936d56b16 8a21b3f0d1dd';
  ok(SC.SEC_MAX.stretch === 60 && print({}) === now && print({ mode: 'full' }) === now && now.split(' ')[1] === was.split(' ')[1] && now.split(' ')[3] === was.split(' ')[3], '일반 모드, 스트레칭 60초 상한(v7.2): ' + print({}));
  ok(cases.every(a => SC.recommend(a).steps.every(h => h.sec <= SC.maxSec(h.id, a.level))), '그 480가지 어디에도 60초를 넘는 정적 스트레칭이 없음');
}
// 준비물과 바로 투어 캐디 동작(v7.5): 홈과 루틴 시트가 같은 목록을 쓴다.
{
  const gear = (...ids) => SC.gearFor(ids.map(id => ({ id }))).join();
  ok(gear('wallSit', 'breath9090', 'hipFlexor', 'birdDog', 'address') === '매트,벽,쿠션,클럽 또는 막대' && gear('wallSit') === '벽' && gear('hinge') === '' && gear('pallof') === '밴드', '준비물은 동작에 맞춰 한 번씩. 지난 팔로프 프레스 정보도 남아 있음');
  const s = Object.assign(SC.fresh(), { history: [entry('2026-12-05', ['pallof'])], prog: { pallof: 1.3 }, golf: {} });
  const pick = m => SC.recommend(SC.recInput(s, m, today));
  for (const mode of ['simple', 'full']) {
    s.mode = mode;
    const bad = [];
    for (const level of LV) for (const m of SC.MINUTES) {
      s.level = level;
      const base = pick(m);
      for (const id of ['openBook', 'wallSit', 'birdDog', 'pallof', 'gone']) {
        s.golf.caddie = id;
        const r = pick(m), ids = idsOf(r);
        if (SC.CADDIE.includes(id) ? !ids.includes(id) : sig(r) !== sig(base)) bad.push(id);
        if (ids.includes('pallof') || new Set(ids).size !== base.steps.length || Math.abs(r.est - m * 60) > m * 60 * 0.03) bad.push(m + level + id);
        delete s.golf.caddie;
      }
      if (sig(base) !== sig(pick(m))) bad.push('취소');
    }
    ok(!bad.length, `${mode}: 모든 시간과 난이도에서 캐디 동작 1회 · 밴드 제외 · 가짓수와 ±3% 유지 · 취소하면 복귀 (${bad.join()})`);
  }
  ok(s.history[0].holes[0].id === 'pallof' && s.prog.pallof === 1.3, '추천 뒤에도 기존 밴드 운동 기록과 체감 배율 유지');
}
// 19) 기본 동작 묶음: 도감에 있고 교체되지 않은 운동 10가지 안팎, 세 목적을 모두 덮고, 준비·마무리로 쓸 동작이 있고, 보통·하드로 올라갈 길이 있다
{
  ok(POOL.length >= 8 && POOL.length <= 12 && new Set(POOL).size === POOL.length && POOL.every(id => EX[id] && !EX[id].retired), `기본 동작 ${POOL.length}가지: 모두 도감에 있고 교체되지 않은 운동`);
  const prim = g => POOL.filter(id => EX[id].goal === g).length;
  ok(Object.keys(SC.GOALS).every(g => prim(g) >= 3), '세 목적이 주목적인 동작이 각각 3가지 이상: ' + Object.keys(SC.GOALS).map(g => SC.GOALS[g] + ' ' + prim(g)).join(' · '));
  const role = r => POOL.filter(id => (EX[id].role || []).includes(r));
  ok(role('warm').length >= 2 && role('cool').length >= 2 && new Set(role('warm').concat(role('cool'))).size >= 3, `준비 ${role('warm').join('·')} / 마무리 ${role('cool').join('·')}`);
  ok(POOL.every(id => ['normal', 'hard'].every(l => { const x = SC.exAt(id, l), e = SC.exAt(id, 'easy'); return x.cue && (x.variant || SC.repText(id, l, SC.holdSec(id, l)) !== SC.repText(id, 'easy', SC.holdSec(id, 'easy'))) && (x.variant || (x.tp && x.tp.join() !== (e.tp || []).join()) || SC.holdSec(id, l) > SC.holdSec(id, 'easy')); })), '모든 기본 동작이 보통·하드에서 템포·유지 시간·변형으로 달라짐');
  ok(POOL.filter(id => 'AB'.includes(EX[id].ev.lv)).length >= POOL.length / 2, '근거 등급 A·B가 절반 이상: ' + POOL.map(id => EX[id].ev.lv).join(''));
  ok(SC.MINUTES.every(m => NS[m] < SC.STEPS[m] && NS[m] >= 2) && [2, 3, 5, 10].join() === SC.MINUTES.map(m => NS[m]).join() && NS[60] === POOL.length, '가짓수 5분 2 · 10분 3 · 30분 5 · 60분 10 = 기본 동작 모두 (일반 3 · 6 · 9 · 18)');
  // 뼈대(빠지지 않는 동작)와 세트 상한의 자료: 모두 기본 동작이고, 처음 묶음이 뼈대를 갖췄다
  ok(SC.SIMPLE_KEEP.every(([n, ids]) => n <= NS[30] && ids.length && ids.every(id => POOL.includes(id)) && POOL.slice(0, n).some(id => ids.includes(id))) && SC.SIMPLE_KEEP.map(x => x[0]).join() === '2,3,5', '뼈대: 5분부터 굴곡근 스트레치 · 10분부터 둔근 동작 · 30분부터 골반을 마는 드릴 (처음 묶음에 모두 있음)');
  ok(Object.keys(SC.SIMPLE_SETS).every(id => POOL.includes(id) && SC.SIMPLE_SETS[id] >= 3 && SC.SIMPLE_SETS[id] <= 4) && SC.SIMPLE_SETS.hipFlexor === 3 && SC.SIMPLE_SETS.wallSit === 4, '세트 상한: 스트레칭 3 · 버티기 4 · 몸 푸는 드릴 4');
  ok(SC.MODES.simple.name === '단순' && SC.MODES.full.name === '일반' && Object.keys(SC.MODES).length === 2, '동작 구성 두 가지: 단순 · 일반');
}
// 20) 단순 모드의 루틴: 가짓수, 기본 동작에서만, 서로 다른 동작, 짧은 루틴의 동작은 긴 루틴에도, 순서(준비 → 누워서 … 서서 → 마무리), 이유
{
  const POSI = id => SC.POS.indexOf(EX[id].pos), cool = id => (EX[id].role || []).includes('cool');
  for (const [name, a] of [['이력 없음', {}], ['이력 있음', { history: h2 }], ['배율·체크', { ...cases['배율·체크'] }]]) {
    const R = SC.MINUTES.map(m => simple({ ...a, minutes: m, level: 'normal' }));
    ok(R.every((r, i) => r.steps.length === NS[SC.MINUTES[i]] && new Set(idsOf(r)).size === r.steps.length && idsOf(r).every(id => POOL.includes(id)) && r.mode === 'simple' && r.min === SC.MINUTES[i]), `단순 ${name}: ${R.map(r => r.steps.length).join(' · ')}가지, 모두 기본 동작, 겹치지 않음`);
    ok(R.every((r, i) => i === 0 || idsOf(R[i - 1]).every(id => idsOf(r).includes(id))), `단순 ${name}: 5분 ⊂ 10분 ⊂ 30분 ⊂ 60분`);
    ok(R.every(r => { const ids = idsOf(r), pos = ids.slice(0, -1).map(POSI), runs = pos.filter((v, i) => !i || v !== pos[i - 1]); return new Set(runs).size === runs.length && (r.steps.length < 3 || ids[ids.length - 1] === 'hipFlexor') && (r.steps.length < 5 || (EX[ids[0]].role || []).includes('warm')); }), `단순 ${name}: 같은 자세끼리 붙어 있고(자세 바꿈이 가장 적다), 준비 동작으로 시작해 굴곡근 스트레치로 끝남`);
    ok(R.every(r => /단순 구성/.test(r.reasons[0]) && /설정에서 '일반'/.test(r.reasons[0]) && r.reasons.length >= 2 && r.reasons.every(x => !/undefined|NaN|null/.test(x))), `단순 ${name}: 이유 첫 줄 = 단순 구성임과 바꾸는 곳 / ${R[2].reasons.length}줄`);
    ok(R.every(r => SC.GOALS[r.focus] && SC.GOALS[r.top] && r.rest === 10 && r.level === 'normal' && r.steps.every(h => ['id,sets,sec', 'id,sets,sec,rest'].includes(Object.keys(h).join()) && (h.rest === undefined || (h.rest > r.rest && h.rest % 5 === 0)))), `단순 ${name}: 루틴의 모양은 일반과 같다 (+ mode, 휴식이 다른 운동에만 rest)`);
  }
  const first = SC.MINUTES.map(m => idsOf(simple({ minutes: m })).join());
  ok(first.join(' | ') === 'bridge,hipFlexor | hipIR,bridge,hipFlexor | ppt,hipIR,bridge,wallSit,hipFlexor | ppt,breath9090,hipIR,bridge,openBook,sideAbd,catCow,birdDog,wallSit,hipFlexor', '첫 주의 묶음: ' + first.join(' | '));
  ok(/첫 주/.test(simple({ minutes: 30 }).reasons[1]) && /같은 자세끼리/.test(simple({ minutes: 30 }).reasons.join()) && simple({ minutes: 5 }).reasons.every(x => !/같은 자세끼리|누워서 → 서서/.test(x)) && /기본 짝/.test(simple({ minutes: 5 }).reasons[1]), '첫 주 이유, 2가지뿐인 5분에는 순서 설명 대신 왜 이 두 가지인지');
  ok(/쉬운 기본 동작/.test(simple({ minutes: 30, level: 'normal' }).reasons[0]) && !/쉬운/.test(simple({ minutes: 30, level: 'hard' }).reasons[0]) && /변형 동작/.test(simple({ minutes: 30, level: 'hard' }).reasons.join()), "하드는 변형 동작이 들어가므로 '쉬운'이라고 하지 않음");
  ok(simple({ minutes: 7 }).steps.length === NS[30], '모르는 시간은 30분의 가짓수');
}
// 사용자를 흉내 낸다: weeks주 동안 요일마다 mins(d)분(0이면 쉼)을 그날의 추천대로 한다. 돌려주는 값 = 주마다 [그 주 월요일의 4가지 시간 묶음, 그 주에 받은 루틴들]
function follow({ weeks = 12, mins, lv = 'normal', mode = 'simple', target, seed = 1, rate = false, form = false, check = null, start = '2026-01-05' }) {
  const R = lcg(seed), hist = [], checks = [], prog = {}, out = [];
  let day = start;
  for (let w = 0; w < weeks; w++) {
    const args = () => ({ history: hist, checks, prog, today: day, target, level: lv });
    const wk = { sets: SC.MINUTES.map(m => idsOf(simple({ ...args(), minutes: m })).slice().sort().join()), got: [] };
    for (let d = 0; d < 7; d++, day = SC.shift(day, 1)) {
      const m = mins(d, w, R); if (!m) continue;
      const r = SC.recommend({ ...args(), minutes: m, mode: typeof mode === 'function' ? mode(w) : mode });
      const holes = r.steps.map(h => ({ ...h, d: rate ? R.one([-1, 0, 0, 0, 1, 2]) : 0, form: form && R.int(3) === 0 ? 50 + R.int(50) : null, reps: null }));
      if (rate) holes.forEach(h => { prog[h.id] = SC.nextProg(prog[h.id], h.d); });
      hist.push({ date: day, t: Date.parse(day + 'T08:00:00'), min: m, lv, dur: r.est, holes }); wk.got.push(r);
      if (check && d === 6) checks.push({ date: day, ...check(w, R) });
    }
    out.push(wk);
  }
  return out;
}
const diff = (a, b) => a.split(',').filter(id => !b.split(',').includes(id)).length; // 새로 들어온 동작 수
// 21) 한 주(월~일) 동안은 같은 동작: 그 주에 무엇을 했든(추천대로, 일반 구성으로, 다른 시간으로, 주간 체크를 새로 해도) 같은 시간·난이도면 같은 루틴
{
  const base = follow({ weeks: 5, mins: d => (d % 2 ? 0 : 30), target: tgt50, seed: 3 });
  const hist = []; let day = '2026-01-05';
  for (const wk of base) for (const r of wk.got) { while (new Date(day + 'T12:00:00').getDay() % 2 === 0) day = SC.shift(day, 1); hist.push({ date: day, min: 30, holes: r.steps.map(h => ({ ...h, d: 0, form: null })) }); day = SC.shift(day, 1); }
  const mon = '2026-02-09', R = lcg(9), all = Object.keys(EX).filter(id => !EX[id].retired);
  let bad = [], sigs = 0;
  for (const plan of ['추천대로', '일반 구성으로', '아무 운동이나', '체크만']) {
    const h = hist.slice(), checks = [{ date: '2026-02-01', wall: 2, rot: 2, core: 2 }], want = {};
    for (let d = 0; d < 7; d++) {
      const t = SC.shift(mon, d);
      for (const m of SC.MINUTES) for (const lv of LV) {
        const r = simple({ history: h, checks, minutes: m, today: t, level: lv, target: tgt50 }), k = m + lv, s = sig(r);
        if (d === 0) want[k] = s; else if (want[k] !== s) bad.push(`${plan} ${t} ${m}분 ${lv}`);
        sigs++;
      }
      // 그날의 운동: 계획에 따라 다르게 (같은 주의 기록이 달라져도 위 결과는 그대로여야 한다)
      const m = R.one(SC.MINUTES);
      if (plan === '추천대로') h.push({ date: t, min: m, holes: simple({ history: h, checks, minutes: m, today: t, target: tgt50 }).steps.map(x => ({ ...x, d: 0, form: 90 })) });
      if (plan === '일반 구성으로') h.push({ date: t, min: m, holes: SC.recommend({ history: h, checks, minutes: m, today: t, target: tgt50 }).steps.map(x => ({ ...x, d: 0, form: 40 })) });
      if (plan === '아무 운동이나') h.push({ date: t, min: m, holes: Array.from({ length: 4 }, () => ({ id: R.one(all), sets: 3, sec: 60, d: 0, form: 30 })) });
      if (d === 2) checks.push({ date: t, wall: 3, rot: 3, core: 1 });
    }
  }
  ok(!bad.length && sigs === 4 * 7 * 12, `한 주 7일 × 네 가지 한 주 × 4시간 × 3난이도: 동작·세트·시간이 모두 그대로 (달라진 것 ${bad.length}: ${bad.slice(0, 3).join(', ')})`);
  ok(LV.every(lv => SC.MINUTES.every(m => idsOf(simple({ history: hist, minutes: m, today: mon, level: lv })).join() === idsOf(simple({ history: hist, minutes: m, today: SC.shift(mon, 6) })).join())), '난이도가 달라도 같은 동작과 순서');
  ok(idsOf(simple({ history: hist, minutes: 30, today: mon, target: tgt50 })).join() !== '' && sig(simple({ history: hist, minutes: 30, today: SC.shift(mon, 3), prog: { bridge: 0.81, catCow: 1.21, hipFlexor: 0.9 } })) !== sig(simple({ history: hist, minutes: 30, today: SC.shift(mon, 3) })), '같은 주라도 체감을 고르면 그 동작의 시간은 달라진다');
}
// 22) 주가 바뀔 때: 5·10분은 한 가지, 30분은 두 가지까지만 바뀐다(60분은 10가지를 모두 해서 그대로). 여러 사용자 × 12주, 실제로 하는 시간뿐 아니라 네 가지 시간 모두에서.
//     바뀐 바로 다음 주에는 바뀌지 않고(새 동작은 적어도 2주), 운동을 쉰 주 뒤에는 바뀌지 않는다
{
  const users = [
    ['5분 매일', { mins: () => 5, target: tgt50 }], ['30분 주 3회', { mins: d => (d % 2 ? 0 : 30), target: tgt50 }], ['60분 매일', { mins: () => 60, target: tgt50 }],
    ['10분 주 5회 이지', { mins: d => (d < 5 ? 10 : 0), lv: 'easy' }], ['30분 주 4회 하드 66세', { mins: d => ([0, 2, 4, 5].includes(d) ? 30 : 0), lv: 'hard', target: SC.targetFor(1960, 2026).t }],
    ['체감·자세 점수가 들쭉날쭉', { mins: d => (d % 2 ? 0 : 30), rate: true, form: true, seed: 5 }], ['시간을 섞어서', { mins: (d, w, R) => R.one([0, 5, 10, 30, 60]), seed: 7, rate: true }],
    ['주간 체크가 오락가락', { mins: d => (d % 2 ? 0 : 30), check: (w, R) => ({ wall: 1 + R.int(3), rot: 1 + R.int(3), core: 1 + R.int(3) }), seed: 11 }],
    ['한 주 걸러 쉼', { mins: (d, w) => (w % 2 ? 0 : d % 2 ? 0 : 30), seed: 13 }], ['일반과 단순을 오가며', { mins: () => 30, mode: w => (w % 3 ? 'simple' : 'full'), form: true, seed: 17 }]
  ];
  for (let k = 0; k < 20; k++) users.push(['무작위 ' + k, { mins: (d, w, R) => (R.int(3) ? R.one(SC.MINUTES) : 0), rate: true, form: true, seed: 100 + k, lv: LV[k % 3], check: k % 2 ? (w, R) => ({ wall: 1 + R.int(3), rot: 1 + R.int(3), core: 1 + R.int(3) }) : null, target: k % 4 ? tgt50 : undefined }]);
  let worst = [0, 0, 0, 0], over = [], twice = [], idle = [], moved = 0, total = 0;
  const cap = [1, 1, 2, 0], runs = {}; // 60분은 기본 동작을 모두 하므로 바뀌지 않는다
  for (const [name, u] of users) {
    const W = follow(u); runs[name] = W;
    for (let w = 1; w < W.length; w++) {
      const ch = W[w].sets.map((s, i) => diff(s, W[w - 1].sets[i]));
      ch.forEach((c, i) => { worst[i] = Math.max(worst[i], c); if (c > cap[i]) over.push(`${name} ${w + 1}주 ${SC.MINUTES[i]}분 ${c}가지`); });
      total++; if (ch.some(c => c)) moved++;
      if (w > 1 && ch.some(c => c) && W[w - 1].sets.some((s, i) => diff(s, W[w - 2].sets[i]))) twice.push(`${name} ${w}·${w + 1}주`);
      if (!W[w - 1].got.length && ch.some(c => c)) idle.push(`${name} ${w + 1}주`);
    }
  }
  ok(!over.length, `주가 바뀔 때 새로 들어온 동작: 5 · 10 · 30 · 60분에서 가장 많을 때 ${worst.join(' · ')}가지 (사용자 ${users.length}명 × 12주) ${over.slice(0, 3).join(', ')}`);
  ok(!twice.length, '바뀐 바로 다음 주에는 바뀌지 않음 (새 동작은 적어도 2주) ' + twice.slice(0, 3).join(', '));
  ok(!idle.length, '운동을 쉰 주 뒤에는 바뀌지 않음 ' + idle.slice(0, 3).join(', '));
  ok(moved > total * 0.1 && moved < total * 0.5, `그래도 가끔은 바뀐다: ${total}번의 주 바뀜 가운데 ${moved}번`);
  // 30분 주 3회: 처음 4주는 그대로, 12주 동안 본 동작이 일반보다 훨씬 적다
  const o = runs['30분 주 3회'], seen = W => new Set(W.flatMap(x => x.got.flatMap(idsOf))).size, full = follow({ mins: d => (d % 2 ? 0 : 30), target: tgt50, mode: 'full' });
  ok(o.slice(0, 4).every(x => x.sets[2] === o[0].sets[2]) && seen(o) >= 6 && seen(o) <= POOL.length && seen(full) >= 2 * seen(o), `30분 주 3회 12주: 본 동작 단순 ${seen(o)}가지 · 일반 ${seen(full)}가지, 처음 4주는 같은 묶음`);
  ok(o.every(x => new Set(x.got.map(sig)).size === 1), '그 12주 모두 한 주 안에서는 세트·시간까지 같은 루틴');
}
// 23) 단순 모드의 시간: 4시간 × 3난이도 × 여러 기록·배율에서 전체 시간 ±3%, 밀도는 이지 < 보통 < 하드, 세트는 6까지(시간을 못 맞출 때만 8까지), 한 세트 15~75초
{
  for (const name in cases) for (const m of SC.MINUTES) {
    const R = LV.map(lv => simple({ ...cases[name], minutes: m, level: lv })), d = R.map(dens);
    ok(R.every(r => Math.abs(r.est - m * 60) <= m * 60 * 0.03 + 1e-9) && d[0] < d[1] && d[1] < d[2], `단순 ${name} ${m}분: ` + R.map((r, i) => `${LV[i]} ${(r.est / 60).toFixed(2)}분 ${(d[i] * 100).toFixed(1)}%`).join(' < '));
    ok(R.every((r, i) => r.level === LV[i] && r.rest === SC.LEVELS[LV[i]].rest && r.est === r.steps.reduce((s, h) => s + SC.stepCost(h, LV[i]), 0) && r.work === r.steps.reduce((s, h) => s + h.sets * h.sec * (EX[h.id].sides ? 2 : 1), 0) && r.steps.every(h => h.sets >= 1 && h.sets <= 6 && h.sec >= 15 && h.sec <= 75 && h.sec % 5 === 0)), `단순 ${name} ${m}분 level·rest·est·work, 6세트 이하`);
  }
  const R = lcg(777), all = Object.keys(EX);
  let worst = 0, inv = 0, n = 0, range = 0, maxSets = 0, six = 0, steps = 0, big = 0;
  for (let k = 0; k < 160; k++) {
    const day = SC.shift('2026-03-02', R.int(300)), hist = [];
    for (let w = R.int(14); w > 0; w--) for (let j = R.int(5); j > 0; j--) hist.push({ date: SC.shift(day, -7 * w - R.int(7)), min: R.one(SC.MINUTES),
      holes: Array.from({ length: 2 + R.int(6) }, () => ({ id: R.one(R.int(3) ? POOL : all), sets: 1 + R.int(5), sec: 15 + 5 * R.int(13), d: R.int(8) ? R.int(3) - 1 : 2, form: R.int(3) ? null : 40 + R.int(60), reps: null })) });
    hist.sort(byDate);
    const checks = []; for (let j = R.int(3); j > 0; j--) checks.push({ date: SC.shift(day, -R.int(60)), wall: 1 + R.int(3), rot: 1 + R.int(3), core: 1 + R.int(3) });
    checks.sort(byDate);
    const pm = R.int(5), prog = {}; for (const id of all) prog[id] = pm === 0 ? 1 : pm === 1 ? 1.6 : pm === 2 ? 0.6 : Math.round((0.6 + R.rnd()) * 100) / 100;
    const target = R.one([SC.TARGET, tgt50, SC.targetFor(1960, 2026).t]);
    for (const m of SC.MINUTES) {
      const X = LV.map(lv => simple({ history: hist, checks, prog, minutes: m, today: day, target, level: lv })), d = X.map(dens);
      X.forEach(r => { n++; worst = Math.max(worst, Math.abs(r.est - m * 60) / (m * 60));
        for (const h of r.steps) { steps++; maxSets = Math.max(maxSets, h.sets); if (h.sets > 6) six++; if (h.sets < 1 || h.sets > 8 || h.sec < 15 || h.sec > 75 || h.sec % 5) range++; if (SC.stepCost(h, r.level) > 2 * r.est / r.steps.length) big++; } });
      if (d[1] < d[0] - 1e-9 || d[2] < d[1] - 1e-9) inv++;
    }
  }
  ok(worst <= 0.03 + 1e-9 && inv === 0, `단순 무작위 기록·배율 ${n}가지: 최대 오차 ${(worst * 100).toFixed(2)}%, 밀도 역전 ${inv}`);
  ok(range === 0 && maxSets <= 8 && six < steps * 0.05 && big === 0, `세트 1~8(7세트 이상은 ${six}/${steps}), 한 세트 15~75초, 한 동작이 평균의 두 배를 넘지 않음`);
  // 버티기(벽 앉기)는 시간이 길어져도 한 세트가 기본 시간 +10초를 넘지 않는다. 60분에도 6세트
  const w60 = LV.map(lv => simple({ minutes: 60, level: lv, target: tgt50 }).steps.find(h => h.id === 'wallSit'));
  ok(w60.every((h, i) => h && h.sets <= 6 && h.sec <= SC.holdSec('wallSit', LV[i]) + 10), '60분: 벽 앉기 ' + w60.map(h => h.sets + '×' + h.sec + '초').join(' · ') + ' (기본 40 · 45 · 50초)');
  // 체감 '힘듦' → 그 동작의 몫이 줄고 버티기는 한 세트도 짧아진다, '쉬움' → 늘어난다 (일반 모드의 '다음엔 −10%'와 같은 약속)
  const cost = (r, id) => SC.stepCost(r.steps.find(h => h.id === id), r.level), b30 = simple({ minutes: 30, level: 'normal' });
  const hard = simple({ minutes: 30, level: 'normal', prog: { bridge: 0.81 } }), easy = simple({ minutes: 30, level: 'normal', prog: { bridge: 1.21 } }), wsit = simple({ minutes: 30, level: 'normal', prog: { wallSit: 0.81 } });
  ok(cost(hard, 'bridge') < cost(b30, 'bridge') && cost(easy, 'bridge') > cost(b30, 'bridge') && hard.reasons.some(x => /글루트 브릿지.*줄였/.test(x)), `브릿지 30분: 힘듦 ${cost(hard, 'bridge')}초 < 그대로 ${cost(b30, 'bridge')}초 < 쉬움 ${cost(easy, 'bridge')}초`);
  ok(wsit.steps.find(h => h.id === 'wallSit').sec < b30.steps.find(h => h.id === 'wallSit').sec, '벽 앉기 힘듦 → 한 세트가 짧아짐');
}
// 24) 목적 비중은 가짓수가 아니라 시간으로 맞춘다: 12주를 추천대로 하면 실제 시간 비중이 목표 가까이 (5분은 2가지뿐이라 5%p까지)
{
  const share = W => { const t = { pelvis: 0, mobility: 0, strength: 0 }; for (const x of W) for (const r of x.got) { const g = SC.goalSec({ holes: r.steps }); for (const k in t) t[k] += g[k]; } const s = t.pelvis + t.mobility + t.strength; return Object.keys(t).map(k => t[k] / s); };
  const off = (W, t) => Math.max(...share(W).map((v, i) => Math.abs(v - Object.values(t)[i]))), pc = W => share(W).map(v => Math.round(v * 100)).join('/');
  const u5 = follow({ mins: () => 5, target: tgt50 }), u30 = follow({ mins: d => (d % 2 ? 0 : 30), target: tgt50 }), u60 = follow({ mins: () => 60, target: tgt50 }), u10 = follow({ mins: d => (d < 5 ? 10 : 0), lv: 'easy' });
  ok(off(u30, tgt50) <= 0.03 && off(u60, tgt50) <= 0.04 && off(u10, SC.TARGET) <= 0.05, `12주 실제 비중: 30분 주 3회 ${pc(u30)} · 60분 매일 ${pc(u60)} (목표 35/35/30) · 10분 주 5회 ${pc(u10)} (목표 40/35/25)`);
  // 5분은 뼈대 두 가지(굴곡근 스트레치 + 둔근 동작)라 목표 비중에 닿지 않는다: 골반 정렬 쪽으로 기운 50 · 20 · 30 안팎. 둘은 같은 몫으로 한다
  const s5 = share(u5), half = u5.every(x => x.got.every(r => { const c = r.steps.map(h => SC.stepCost(h, r.level)); return Math.abs(c[0] - c[1]) <= 45; }));
  ok(s5[0] > 0.45 && s5[0] < 0.55 && s5[1] > 0.15 && s5[2] > 0.25 && half, `5분 매일 12주: ${pc(u5)} (교정의 기본 짝을 지키느라 유연성은 목표보다 낮다), 두 동작의 시간 차이는 45초 안`);
  // 한 번의 루틴에서도: 30분 이상이면 세 목적이 모두 15% 이상
  ok([u30, u60].every(W => W.every(x => x.got.every(r => { const g = SC.goalSec({ holes: r.steps }), s = g.pelvis + g.mobility + g.strength; return Object.values(g).every(v => v / s >= 0.15); }))), '30·60분 루틴은 한 번 안에서도 세 목적이 모두 15% 이상');
  // 주간 체크에서 회전(유연성)이 부족 → 유연성 시간이 늘어난다
  const rot = follow({ mins: d => (d % 2 ? 0 : 30), target: tgt50, check: () => ({ wall: 1, rot: 3, core: 1 }) });
  ok(share(rot)[1] > share(u30)[1] + 0.02 && rot.some(x => x.got.some(r => r.reasons.some(t => /유연성 점수가 35점/.test(t)))), `회전 체크 부족 → 유연성 ${Math.round(share(u30)[1] * 100)}% → ${Math.round(share(rot)[1] * 100)}%, 이유에 표시`);
  // 자세 점수가 낮은 기본 동작은 다음 주 묶음에 들어온다(다시 연습)
  const hist = u30.slice(0, 2).flatMap((x, w) => x.got.map((r, i) => ({ date: SC.shift('2026-01-05', w * 7 + i * 2), min: 30, holes: r.steps.map(h => ({ ...h, d: 0, form: null })) })));
  const low = hist.concat([{ date: '2026-01-17', min: 10, holes: [{ id: 'birdDog', sets: 2, sec: 40, d: 0, form: 52 }] }]);
  const a = simple({ history: hist, minutes: 30, today: '2026-01-19', target: tgt50 }), b = simple({ history: low, minutes: 30, today: '2026-01-19', target: tgt50 });
  ok(!idsOf(a).includes('birdDog') && idsOf(b).includes('birdDog') && b.reasons.some(x => /버드독 자세 점수가 52점/.test(x)) && b.reasons.some(x => /이번 주에 바뀐 동작: 버드독/.test(x)), '자세 점수 52점인 버드독 → 다음 주 묶음에: ' + b.reasons.slice(1, 3).join(' | '));
}
// 25) 화면이 그림 파일(pose-art.js = PoseArt)을 쓰는 약속 (docs/V7.md 3장·5장). 브라우저 없이 app.js의 글자만 본다
{
  const app = require('fs').readFileSync(D + '/app.js', 'utf8');
  // 막대 그림을 직접 부르는 곳은 두 군데뿐: 캐릭터 그림을 쓸 수 없을 때(poseFig)와 그리지 못했을 때(figFail). 화면은 모두 poseFig를 거친다
  const direct = app.split('\n').filter(l => /poseSVG\(/.test(l) && !/^function poseSVG\(/.test(l));
  ok(direct.length === 2 && direct.every(l => /return poseSVG\(id, live, lv\)|cv\.outerHTML = poseSVG\(/.test(l)), '막대 그림은 캐릭터 그림을 못 쓸 때만: poseSVG를 직접 부르는 곳 ' + direct.length + '군데');
  ok((app.match(/poseFig\(/g) || []).length >= 8, '그림이 나오는 일곱 자리(홈의 줄·루틴 시트·도감·운동 안내·운동 중·다음 운동·평가)가 poseFig를 부름');
  // PoseArt에서 쓰는 것은 약속된 다섯 가지뿐
  const used = [...new Set([...app.matchAll(/PoseArt\.(\w+)/g)].map(m => m[1]))];
  ok(used.length > 0 && used.every(k => ['has', 'aspect', 'paint', 'guide', 'free'].includes(k)) && ['has', 'aspect', 'paint', 'free'].every(k => used.includes(k)), 'PoseArt에서 쓰는 것: ' + used.join(' · '));
  // paint에 주는 spec의 키는 약속된 것만, 작은 그림과 큰 그림이 각각 필요한 키를 갖춤
  const KEYS = ['id', 'lv', 'gender', 'kind', 'marks', 'ghost', 'step', 'bad', 'side', 'dark', 'still', 'ms', 'compare', 'muscles'];
  const specs = [...app.matchAll(/PoseArt\.paint\(\s*\w+\s*,\s*\{([^}]*)\}/g)].map(m => m[1].split(',').map(x => x.split(':')[0].trim()).filter(Boolean));
  const thumb = specs.filter(k => !k.includes('side')), live = specs.filter(k => k.includes('side'));
  ok(specs.length >= 2 && specs.every(k => k.every(x => KEYS.includes(x)) && ['id', 'lv', 'gender', 'kind', 'dark'].every(x => k.includes(x))), 'paint의 spec 키: ' + specs.map(k => k.join(',')).join(' / '));
  ok(thumb.length >= 1 && live.length >= 1 && live.every(k => k.includes('marks')) && /kind: 'thumb'/.test(app) && /kind: 'live'/.test(app), "작은 그림은 kind 'thumb', 큰 그림은 kind 'live' + marks + side");
  // 그림 쪽이 정한 것에 맞춘 약속: 같은 장 건너뛰기는 그림 쪽에 맡기고(앱이 따로 기억해 건너뛰면 비워진 캔버스가 빈 채로 남는다), 줄어든 움직임의 한 장은 still로,
  // 단계별 보기의 번호 점 그림은 표시(marks)를 끄고 청한다. 앱은 캔버스에 직접 그리거나 지우지 않는다(크기 0으로 메모리를 돌려주는 것만)
  ok(!/\._k\b/.test(app) && /still: one/.test(app) && /figLive\(el, t, [^;]*, quiet, still.matches \? 0 : ms\)/.test(app) && /marks: step == null/.test(app), '큰 그림: 같은 장은 그림 쪽이 가려냄 · 줄어든 움직임은 멈춘 그림 한 장(still) · 번호 점 그림은 표시 없이');
  ok(!/getContext\(['"]2d['"]\)/.test(app.split('/* ---------- 캐릭터 그림 ----------')[1].split('/* ---------- 수평계')[0]) && !/clearRect/.test(app) && /figRefresh\(true\)/.test(app), '캐릭터 그림 캔버스는 그림 쪽만 그림(앱은 지우지도 덧그리지도 않음) · 앱으로 돌아오면 다시 그림');
  // 자세 익히기(5.3): 큰 그림은 고른 단계(step)를, 작은 그림은 흔한 실수(bad)를 넘길 수 있고, 익히기 자료는 guide에서 받는다
  ok(live.every(k => k.includes('step')) && thumb.every(k => k.includes('bad')) && used.includes('guide'), '단계별 보기: 큰 그림에 step, 흔한 실수 그림에 bad, 자료는 PoseArt.guide');
  // '새 동작'을 세는 법과 준비 시간은 session.js 한 곳에만 있다: 화면은 SC.isNew · SC.planned(새 동작 id들은 .fresh) · SC.prepSec를 부르기만 한다
  const code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''); // 주석을 뺀 코드
  ok(['SC.isNew(', 'SC.isChanged(', 'SC.planned(', 'SC.prepSec(', 'SC.guideSteps(', 'SC.stepAt(', 'SC.stepName(', 'SC.introText('].every(x => code.includes(x)) && !/NEW_N|doneCount|doneAt|PREP_NEW|PREP_FIRST/.test(code), "새 동작 규칙과 준비 시간은 session.js의 것을 부름 (app.js에 따로 세는 코드 없음)");
  // v7.2: 홈 카드와 루틴 시트가 같은 한 줄 버튼(learnBtn)을 쓴다 — 새 동작 수 + 더 걸리는 시간(분·초). 새 동작이 없으면 나오지 않는다
  ok(/const learnBtn = \(pl, from\) => \(!pl\.extra \? '' : `<button class="xtra" data-learn="0" data-from="\$\{from\}"><b>새 동작 \$\{pl\.fresh\.length\}개 미리 익히기<\/b><span>운동이 \$\{SC\.durText\(pl\.extra\)\}쯤 길어져요<\/span>/.test(app) && /\$\{learnBtn\(pl, 'home'\)\}/.test(app) && /\$\{learnBtn\(pl, 'routine'\)\}/.test(app), "홈 카드와 루틴 시트에 미리 익히기 한 줄: 새 동작 수와 운동이 길어지는 시간('운동이 2분 5초쯤 길어져요')");
  /* 화면이 엔진·기록의 규칙을 그대로 쓰는가 (검토에서 이 줄들을 하나씩 망가뜨려도 시험이 모르고 지나갔다). 규칙 자체는 session.js의 순수 함수로 옮겨 state.test.js에서 시험하고,
     여기서는 app.js가 그 함수를 그 자리에서 부르는지만 본다 */
  const fn = (name, end) => { const a = code.indexOf(name); return a < 0 ? '' : code.slice(a, code.indexOf(end || '\n}', a)); };
  ok(/const r = SC\.recommend\(SC\.recInput\(S, m, today\(\)\)\);/.test(fn('function rec(')) && /JSON\.stringify\(S\.profile\)/.test(fn('function rec(')), '추천: SC.recInput(S, 분, 오늘)을 그대로 넘긴다 (동작 구성·난이도·출생 연도가 빠지지 않는다)');
  ok(/const keepPrefs = \(\) => SC\.prefsOf\(S\);/.test(code) && /Object\.assign\(demo\(\), SC\.prefsOf\(r\.state\)\)/.test(fn('function parse(')) && (code.match(/Object\.assign\(fresh\(\), keepPrefs\(\)\)/g) || []).length === 3, "이어 가는 설정은 SC.prefsOf 한 목록: 예시 기록 끄기 · 운동 기록 지우기 · 예시에서 회원 기록으로 전환 · 저장된 예시 기록 다시 만들기");
  const mg = fn('function mergeExt(');
  ok(/prefs = SC\.prefsOf\(S\)/.test(mg) && /prefs\.mode = SC\.pick3\(synced\.p\.mode, S\.mode, E\.mode\)/.test(mg) && /tip = SC\.pick3\(synced\.p\.tip, S\.tip, E\.tip\)/.test(mg) && /if \(tip\) S\.tip = tip; else delete S\.tip;/.test(mg) && /p: \{ mode: S\.mode, tip: S\.tip, voice: S\.voice, vox: S\.vox \}/.test(code), '두 탭 합치기: 설정은 같은 목록, 동작 구성과 알림은 이 탭에서 바꿨을 때만 이 탭 것');
  ok(/const learning = \(\) => !!P && SC\.isLearning\(P\.phase, P\.left\);/.test(code) && /const waiting = \(\) => SC\.isWaiting\(\{ gate: camGate\(\), stalled: camGate\(\) && camStalled\(\), phase: P\.phase, ready: P\.ready, left: P\.left \}\);/.test(code), '카메라 인식을 기다릴지·익히는 시간인지는 SC.isWaiting · SC.isLearning');
  ok((code.match(/P\.left = P\.total = prepNow\(\)/g) || []).length === 2 && /const prepNow = \(\) => SC\.prepSec\(P\.fresh\[cur\(\)\.id\] \|\| 0\);/.test(code) && /fresh: pl\.kinds/.test(fn('function startSession(')) && /P\.left = P\.total = prepNow\(\)/.test(fn('function rate(')), '긴 준비는 첫 운동(startSession)과 다음 운동(rate) 모두에서: 준비 시간은 SC.prepSec(새 동작의 단계)');
  ok(/const e = SC\.cutEntry\(/.test(fn('function savePartial(')) && /const e = SC\.draftEntry\(S\.draft\)/.test(fn('async function recoverDraft(')), '중간에 끝난 운동은 SC.cutEntry의 모양으로 (단순 구성의 공·성장 점수가 맞게)');
  ok(/case 'tipOk': delete S\.tip; save\(\); route\(\); break;/.test(code) && /case 'tipFull': S\.mode = 'full'; delete S\.tip; save\(\);/.test(code) && /S\.mode = okMode\(d\.mode\); delete S\.tip; save\(\);/.test(code), '알림은 확인 · 일반으로 되돌리기 · 설정에서 직접 고르기 어느 쪽이든 지워서 저장');
  ok(/SC\.importMode\(m, d, prev\);/.test(fn('async function importBackup(')) && /S\.profile = SC\.setBirth\(S\.profile, /.test(code), '백업의 동작 구성·알림은 SC.importMode, 출생 연도는 SC.setBirth로');
  ok(/P\.left = P\.total = h\.rest \|\| P\.rest;/.test(fn('function advance(')) && /if \(P\.left !== full \|\| P\.total !== full\) P\.left = P\.total = full;/.test(fn('function tick(')), '세트 사이 휴식은 그 운동의 값(rest)이 있으면 그 값, 인식을 기다릴 때 타이머 원은 가득 찬 데서');
  // 기록 탭은 도감에서 끝난다. 계정과 설정은 따로 연다.
  const sv = fn('function statsView(');
  ok(!/settingsPanel|accountOpen|birthYear|swVoice|backupOut/.test(sv) && sv.trimEnd().endsWith('${libSection()}`;'), '기록 탭 맨 아래에는 접힌 도감이 남고 계정과 설정은 별도 화면에서 연다');
  ok(/<details class="card libd" id="libD"\$\{libOpen \? ' open' : ''\}><summary>/.test(app) && /\$\{libOpen \? libBody\(\) : ''\}/.test(app) && /if \(v\.dataset\.r !== r\) libOpen = false/.test(app), '도감은 details/summary: 접혀 있으면 안쪽을 만들지 않고, 탭을 새로 열면 접힌다');
  /* 그림을 그리는 길의 줄들 (통합 검토에서 하나씩 망가뜨려도 시험이 모르고 지나간 것들). 브라우저 없이 글자만 보므로 '그 줄이 그 자리에 있는가'까지만 지킨다 */
  // 그리지 못하면(false · 오류) 그 자리에서 막대 그림으로: 작은 그림과 큰 그림 모두
  ok(/if \(!ok\) figFail\(cv\);/.test(fn('function figPaint(')) && /if \(!ok\) figFail\(cv\);/.test(fn('function figLive(')) && /artBad\.add\(artKey\(id, lv\)\); cv\.outerHTML = poseSVG\(/.test(fn('function figFail(')), '그리지 못한 그림은 작은 그림 · 큰 그림 모두 figFail로 (막대 그림으로 바꾸고 그 운동은 다시 청하지 않음)');
  // 작은 그림은 화면에 올린 뒤 figScan이 맡아 보일 때 그린다(끝 자세 t = 1). 흔한 실수 그림은 data-bad의 번호로
  ok(/if \(!cv\.classList\.contains\('live'\)\) figWatch\(cv\);/.test(fn('function figScan(')) && /if \(within\(0\)\) return figPaint\(cv\);/.test(fn('function figWatch(')) && /kind: 'thumb', dark: figDark\(cv\), bad \}, 1\);/.test(fn('function figPaint(')), '작은 그림: figScan → figWatch → figPaint, 끝 자세(t = 1)로');
  ok(/figQ\.splice\(i, 1\); figPaint\(cv\);/.test(fn('function figDrain(')) && /if \(!seen && one\)/.test(fn('function figDrain(')), '기다리는 작은 그림: 화면 안에 들어온 것은 그 프레임에 모두, 화면 밖의 것은 한 프레임에 한 장');
  // 좌우 운동의 두 번째 쪽: 운동 화면은 P.side, 익히기 화면은 그 화면에 적어 둔 쪽(data-side)
  ok(/const side = trial \? trial\.side : play && P \? P\.side : L && L\.dataset\.side \? 1 : 0;/.test(fn('function animate(')) && /\$\{lrnView\(h\.id, P\.lv, P\.side\)\}/.test(fn('function playLearn(')) && /\$\{side \? ' data-side="1"' : ''\}/.test(fn('function lrnView(')), '양쪽 운동의 두 번째 쪽은 체험과 단계별 보기에서도 뒤집힘');
  // 그림 쪽이 준 글(흔한 실수)은 화면에 넣기 전에 esc를 거친다
  ok(/text: esc\(x\.text\), fix: esc\(x\.fix\)/.test(fn('function guideOf(')), '흔한 실수의 글은 esc를 거쳐 화면에');
  // 시트: 열려 있는 동안 밑의 앱은 꺼 두고 초점을 시트로, 닫으면 연 버튼으로
  ok(/a\.inert = !\$\('#play'\)\.hidden \|\| tourOpen\(\) \|\| !\$\('#sheet'\)\.hidden;/.test(fn('function syncInert(')) && /if \(sh\.hidden\) sheetFrom = openerKey\(document\.activeElement\);/.test(fn('function openSheet(')) && /syncInert\(\);/.test(fn('function openSheet(')) && /const k = sheetFrom; sheetFrom = ''; route\(\);/.test(fn('function closeSheet(')), '시트가 열리면 밑의 앱은 inert · 초점은 시트로, 닫으면 연 버튼으로 돌아감');
  // 운동 화면 배치(style.css): 첫 화면에 가두는 줄들과, 가둘 수 없는 낮은 화면(가로로 돌린 폰)에서 푸는 줄
  const css = require('fs').readFileSync(D + '/style.css', 'utf8'), low = (css.match(/@media \(max-height:547px\),\(max-width:374px\) and \(max-height:559px\)\{([\s\S]*?)\n\}/) || [])[1] || '';
  ok(/\.fold\{[^}]*max-height:calc\(100vh - var\(--top\)\)/.test(css) && /\.stage \.figb\{flex:0 1 auto;height:calc\(var\(--pw\)\/var\(--ar,1\.54\)\)/.test(css) && /#pPose,#pPose>\.pwrap\{display:contents\}/.test(css), '운동 화면: 첫 화면(.fold)은 화면 높이까지, 줄어드는 것은 그림 상자');
  ok(/\.fold\{max-height:none\}/.test(low) && /\.fold>\.stage\{flex:none\}/.test(low) && /\.stage \.figb\{flex:none;/.test(low), '낮은 화면(높이 548px 아래 · 폭 375px보다 좁은 폰은 560px 아래)에서는 첫 화면에 가두지 않고 스크롤 (그림 위로 남은 시간·버튼이 겹치지 않게)');
  // 카메라 모드(.fold.cm)는 그림 아래에 카메라 버튼 줄이 더 있다: 카메라 화면이 없을 때(익히는 시간 · 카메라 끔)는 그만큼(58px) 높은 화면부터 가둔다
  const lowCm = (css.match(/@media \(max-height:605px\),\(max-width:374px\) and \(max-height:617px\)\{([\s\S]*?)\n\}/) || [])[1] || '';
  ok(/\.fold\.cm\{max-height:none\}/.test(lowCm) && /\.fold\.cm>\.stage\{flex:none\}/.test(lowCm) && /\.fold\.cm>\.stage:not\(\.camon\) \.figb\{flex:none;/.test(lowCm) && /<div class="fold\$\{P\.camMode \? ' cm' : ''\}">/.test(app), '카메라 모드의 낮은 화면(606px 아래 · 좁은 폰은 618px 아래): 카메라 버튼 줄이 남은 시간 위로 겹치지 않게 쌓아 스크롤');
  // 카메라가 켜져 있을 때(v7.1): 내 모습은 늘 화면에 있고 그 위에는 아무것도 얹지 않는다 — 인식 표시 · 템포 칩은 위 한 줄(.cst), 안내 줄은 아래 칸(.fbz), 큰 숫자는 남은 시간 줄(원의 자리)
  const rawFn = name => { const i = app.indexOf(name); return i < 0 ? '' : app.slice(i, app.indexOf('\n}', i)); }; // 주석을 빼지 않은 글에서 그 함수만 (운동 화면의 뼈대에 든 'video/*'가 주석의 시작으로 읽혀 그 뒤가 잘려 나가므로)
  ok(/\$\('#camBox'\)\.hidden = !on;/.test(rawFn('function renderCam(')) && /\$\('#pStage'\)\.classList\.toggle\('camon', on\);/.test(rawFn('function renderCam(')) && /\$\('#pStage'\)\.classList\.toggle\('lrn', lrn\);/.test(rawFn('function renderCam(')) && /lrn = on && learning\(\), show = on && !lrn/.test(rawFn('function renderCam(')), '카메라가 켜져 있으면 내 모습은 늘 보인다: 새 동작을 익히는 동안에도(.lrn: 큰 그림 아래에 함께)');
  ok(/<div class="cst"><div class="sig" id="pSig" hidden><\/div><div class="tempo" id="pTempo" aria-hidden="true" hidden><\/div><\/div>\s*<div class="fbz"><div class="fb" id="pFb"/.test(app) && /<div class="timer" id="pTimer"><div class="ring" id="ring">[\s\S]*?<\/div><div class="bignum" id="pBig" hidden><\/div>/.test(app) && !/<div class="camz">[\s\S]*?id="pBig"[\s\S]*?<div id="pPose">/.test(app), '운동 화면의 뼈대: 인식 표시 · 템포 칩은 .cst, 안내 줄은 .fbz, 큰 숫자는 남은 시간 줄에 (내 모습 칸 안에는 영상과 뼈대뿐)');
  ok(/\n#pBig\{background:#ffffff14;[^}]*\}/.test(css) && !/#pBig\{[^}]*position:absolute/.test(css) && /\.cst \.sig,\.cst \.tempo\{position:static;transform:none\}/.test(css) && /\.stage\.camon \.fbz \.fb\{position:static;/.test(css) && !/\.camz \.tempo\{position:absolute/.test(css), '내 모습 위에 얹던 것들(인식 표시 · 템포 칩 · 큰 숫자 · 안내 줄)은 이제 제자리에 놓인다(겹쳐 띄우지 않는다)');
  ok(/\.stage\.camon \.cam\{flex:0 1 auto;width:100%;height:var\(--camh\);min-height:130px\}/.test(css) && /\.stage\.camon:not\(\.lrn\) \.camz\{order:0;flex:0 1 auto;min-height:0;display:flex;flex-direction:column\}/.test(css) && /\.stage\.camon:not\(\.lrn\) \.fbz\{flex:none;display:flex;align-items:center;min-height:60px;/.test(css), '첫 화면 안에서 줄어드는 것은 내 모습뿐 · 안내 줄 칸은 높이를 잡아 둔다(글이 바뀔 때 내 모습이 들썩이지 않게)');
  ok(/\.stage\.lrn \.camz\{display:contents\}/.test(css) && /\.stage\.lrn \.cam\{order:2;height:calc\(var\(--pw\)\/var\(--ar,1\.54\)\);min-height:96px;/.test(css) && /\.stage\.inwork~\.timer \.chipv,\.stage\.camon:not\(\.lrn\)~\.timer \.chipv,/.test(css) && /\.stage\.camon:not\(\.lrn\) \.pmeta,\.stage\.camon:not\(\.lrn\) \.pcue\{display:none\}/.test(css) && /\$\('#pStage'\)\.style\.setProperty\('--ar', /.test(rawFn('function updPlay(')), '익히는 동안: 큰 그림(단계 칸 · 설명 한 줄 · 폰 위치 안내)은 그대로, 그 아래에 내 모습이 같은 높이로(같은 비율로 줄어든다)');
  const side = (css.match(/@media \(max-height:724px\)\{([\s\S]*?)\n\}/) || [])[1] || '';
  const lowest = (css.match(/@media \(max-height:547px\),\(max-width:374px\) and \(max-height:559px\)\{\s*\.fold\.cm\.oncam\{([\s\S]*?)\n\}/) || [])[0] || '';
  ok(/\.fold\.cm\.oncam\{--top:44px;max-height:calc\(100vh - var\(--top\)\)\}\s*\.fold\.cm\.oncam>\.stage\{flex:0 1 auto\}/.test(lowCm) && /\.fold\.cm\.oncam\{max-height:none\}\s*\.fold\.cm\.oncam>\.stage\{flex:none\}\s*\.fold\.cm \.stage\.camon:not\(\.lrn\) \.cam\{flex:none;height:min\(calc\(var\(--pw\)\*\.75 - 60px\),190px\)\}/.test(lowest) && css.indexOf(lowest) > css.indexOf(lowCm) && /\.fold>\.stage\.lrn\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\);grid-template-rows:minmax\(96px,min\(calc\(var\(--pw\)\*1\.2\),40vh,calc\(\(var\(--pw\)\*2 \+ 8px\)\/var\(--ar,1\.54\)\)\)\) auto auto auto;/.test(side) && /\.fold>\.stage\.lrn \.figb\{grid-area:1\/1;/.test(side) && /\.fold>\.stage\.lrn \.cam\{grid-area:1\/2;/.test(side), '낮은 화면: 익히는 동안에는 그림과 내 모습을 나란히(높이 724px 아래) · 카메라가 인식하는 동안에는 606px 아래에서도 가둔다(내 모습이 줄어든다) · 아주 낮은 화면(548px 아래)만 쌓아 스크롤');
  ok(/@media \(max-width:374px\),\(max-height:700px\)\{\s*#pBig\{padding:2px 12px\}#pBig b\{font-size:56px\}/.test(css) && /\n#pBig b\{display:block;font-size:clamp\(56px,16vw,96px\);/.test(css) && /\.cbtn\{position:relative\}\.cbtn::after\{content:"";position:absolute;inset:-2px 0\}/.test(css) && /\.cbtn\{[^}]*min-height:40px/.test(css), '큰 숫자의 글자는 어느 화면에서도 56px 이상(숫자 높이 40px쯤: 2~3m에서 읽힌다) · 카메라 버튼(40px)의 누를 자리는 44px');
  ok(/\.cam video,\.cam canvas\{[^}]*object-fit:contain;transition:transform \.25s linear\}/.test(css) && /\.cam\.snap video,\.cam\.snap canvas\{transition:none\}/.test(css) && /onFrame: \(fb, v\) => \{[^\n]*camZoom\(fb, v\); renderFb\(\); \}/.test(app) && /if \(!v \|\| \(P\.zAt && now - P\.zAt < SC\.ZOOM\.TICK/.test(rawFn('function camZoom(')) && /for \(const e of els\) \{ e\.style\.transformOrigin = '0 0'; e\.style\.transform = c\.css; \}/.test(rawFn('function zoomApply(')) && /if \(P\.cam && P\.cam\.setZoom\) P\.cam\.setZoom\(c\.k \* Math\.min\(sz\[0\] \/ vv\[0\], sz\[1\] \/ vv\[1\]\) \/ Math\.min\(pw \/ vv\[0\], pw \* 0\.75 \/ vv\[1\]\)\);/.test(rawFn('function zoomApply(')) && /camRO = new ResizeObserver\(/.test(rawFn('function camWatch(')), '내 모습 확대: 영상과 뼈대 캔버스에 같은 transform 하나 · 0.1초에 한 번 · 칸의 크기는 바뀔 때만 잰다 · 뼈대의 선 굵기는 배율을 알려 그대로');
  ok(/const x = curX\(\), body = fb\.view === 'none' \|\| fb\.sig === 0 \? null : v\.box;/.test(rawFn('function camZoom(')) && /resetSeen\(\); zoomOff\(\);\s*\}/.test(rawFn('function camStop(')), "몸이 안 보이면('몸이 안 보여요'와 같은 기준) 상자를 넘기지 않는다 → 1초 뒤 영상 전체 · 카메라를 끄면 확대도 푼다");
  ok(/\.pcap\.tp span>u,\.pcap\.half span>i\{visibility:hidden\}/.test(css) && /<i>\$\{n\} <b>\$\{v\}초<\/b><\/i><u aria-hidden="true">\$\{n\}<\/u>/.test(app) && !/\.pcap\.half span b\{display:none\}/.test(css), '템포 칸: 절반 속도로 초를 감춰도 칸의 폭이 그대로 (준비 → 운동에서 줄이 바뀌지 않음)');
  // 흐름을 막거나 그림을 틀리게 만드는 줄들 (재확인에서 하나씩 망가뜨려도 시험이 모르고 지나간 것)
  ok(/renderTop\(\); syncInert\(\); figScan\(\);/.test(fn('function route(')), '화면을 다시 그릴 때마다 syncInert (시트를 닫은 뒤 밑의 앱이 꺼진 채로 남지 않음)');
  ok(/\$\('#sheet'\)\.hidden = true; \$\('#sheetBody'\)\.innerHTML = '';/.test(fn('function startSession(')), '운동을 시작하면 열려 있던 시트(루틴 · 운동 안내)를 닫음');
  ok(/P\.phase = 'work'; P\.left = P\.total = h\.sec; P\.at = 0;/.test(fn('function advance(')), '세트가 시작될 때 그림의 시계를 0으로 (버티기의 들어가는 움직임 · 반복 수가 처음부터)');
  ok(/figLive\(el, t, quiet \|\| flip \|\| stay \? 0 : Math\.floor\(ms \/ per\), side, null, quiet, still.matches \? 0 : ms\)/.test(fn('function animate(')), '번갈아 하는 동작(고관절 와이퍼 · 데드버그 · 한 발 브릿지): 그림에 몇 바퀴째인지(k)를 넘겨 홀수 바퀴에 반대쪽');
  {
    const draws = [], cv = { clientWidth: 192, clientHeight: 150, dataset: { ex: 'bridge', lv: 'normal' },
      nextElementSibling: { classList: { contains: k => k === 'compare-pose' }, dataset: { bad: '1' } } };
    const draw = appFn('function figLive(', { figGender: () => 'f', figDark: () => false, highlightMuscles: true,
      window: { PoseArt: { paint: (c, spec, t, k) => draws.push({ spec, t, k }) } } });
    draw(cv, 0.423, 7, 1, null, false, 1600);
    ok(draws.length === 2 && draws[0].spec.muscles && draws[1].spec.compare && draws[1].spec.bad === 1 &&
      draws.every(d => d.spec.id === 'bridge' && d.spec.side === 1 && d.t === 0.423 && d.k === 7 && d.spec.ms === 1600),
      '자세 비교에서 바른 자세와 실수는 같은 위치·반복·방향·시계로 움직이고 근육은 바른 자세에서 강조');
    const rest = appFn('function restBreath(', {}), P = { phase: 'rest', left: 13, total: 17, act: 60 };
    let updates = 0;
    const logged = [], usage = { record: (...args) => logged.push(args) };
    const more = appFn('function extendRest(', { P, usage, updTimer() { updates++; }, announce() {} });
    more();
    ok(P.left === 23 && P.total === 27 && rest(P.total - P.left) === '내쉬기 3' && rest(7) === '들이쉬기 3' &&
      P.act === 60 && updates === 1, '휴식 10초 추가는 호흡 순서와 실제 진행 시간을 바꾸지 않는다');
    P.phase = 'work'; more();
    ok(JSON.stringify(logged) === '[["workout_rest_extended"]]', '실제 휴식 연장만 한 번 기록하며 운동 정보를 보내지 않음');
    const outcome = appFn('function saveOutcome(', { usage });
    logged.length = 0;
    for (const entry of [{ cut: true, t: 13 }, { partial: true, t: 14 }, { started: 15, t: 16 }]) {
      outcome(false, entry);
      outcome(true, entry);
    }
    ok(JSON.stringify(logged) === JSON.stringify([
      ['workout_save_failed', { workoutKey: 13, finished: false, error_category: 'storage_error' }], ['workout_partial_saved', { workoutKey: 13 }],
      ['workout_save_failed', { workoutKey: 14, finished: false, error_category: 'storage_error' }], ['workout_partial_saved', { workoutKey: 14 }],
      ['workout_save_failed', { workoutKey: 15, finished: true, error_category: 'storage_error' }], ['workout_completed', { workoutKey: 15 }]
    ]), '실패·부분 저장·전체 저장 구분. 직접 복구한 임시 기록과 마지막 동작 뒤 저장 오류에도 회차 키를 전달');
    // Exercise the actual storage boundary, including a transient failure that
    // is resolved by a subsequent save of the same in-memory result.
    for (const [name, category] of [['QuotaExceededError', 'quota_exceeded'], ['SecurityError', 'storage_blocked'],
      ['NotAllowedError', 'storage_blocked'], ['private@example.test', 'storage_error'], ['newer', 'newer_version']]) {
      logged.length = 0;
      const entry = { started: 123, t: 456 }, history = [entry];
      const env = { KEY: 'baro.v1', S: { history }, P: {}, dry: false, newer: name === 'newer', saveBad: false,
        lastRaw: null, today: () => today, SC: { rememberWeekGoal() {} }, markSynced() {}, renderTop() {}, saveOutcome: outcome,
        localStorage: { getItem: () => env.lastRaw, setItem() { throw new DOMException('private message', name); } } };
      env.save = appFn('function save(', env);
      const write = appFn('function saveWorkout(', env);
      const saved = write(entry);
      env.P.result = { e: entry, saved, pendingCompletion: !saved };
      ok(!saved && !env.save() && JSON.stringify(logged) === JSON.stringify([
        ['workout_save_failed', { workoutKey: 123, finished: true, error_category: category }]
      ]), '저장 실패는 최초 한 번만 분류하고 원문과 기록을 보내지 않음 · ' + category);
      env.newer = false;
      env.localStorage.setItem = () => {};
      if (name === 'SecurityError') {
        history.length = 0;
        ok(env.save() && logged.length === 1, '다른 화면에서 기록이 교체되면 미저장 운동의 완료를 만들지 않음');
      } else {
        ok(env.save() && env.save() && env.P.result.saved && !env.P.result.pendingCompletion &&
          logged.length === 2 && logged[1][0] === 'workout_completed' && logged[1][1].workoutKey === 123,
          '같은 운동의 재저장 성공 후 완료는 정확히 한 번 · ' + category);
      }
    }
    ok(P.left === 23 && P.total === 27 && updates === 1, '휴식이 끝난 뒤에는 10초 연장이 운동 시간을 바꾸지 않는다');
  }
  ok(/artOn\(\) && !artBad\.has\(artKey\(id, lv\)\) && !!window\.PoseArt\.has\(/.test(fn('function artHas(')), '한 번 그리지 못한 운동은 다시 캐릭터 그림으로 청하지 않음 (artHas가 artBad를 봄)');
  ok(/rt = SC\.lvKey\(r\.level\) === lv \? restText\(r\) : ''/.test(code), '난이도 설명 줄: 지금 고른 난이도의 줄에는 추천된 루틴의 휴식을 넣음');
  ok(/const n = work && ex\.tp \? SC\.repsIn\(ex\.id, ex\.lv, cur\(\)\.sec\) : 0;/.test(fn('function animate(')), "몇 번째인지('1/6')는 줄어든 움직임에서도 셈 (템포 칩과 함께)");
  ok(/const el = k \? \$\('#view'\)\.querySelector\(k\) : null; if \(el\) try \{ el\.focus\(\{ preventScroll: true \}\); \}/.test(fn('function closeSheet(')), '시트를 닫으면 초점이 연 버튼으로 돌아감');
  ok(/\.lbi canvas\{align-self:center;width:min\(100%,280px\)/.test(css), '흔한 실수 그림은 크게(폭 280px까지): 작으면 바른 자세와 구별되지 않는다');
}
// 25-1) 안내 그림의 박자와 버티기 (session.js '안내 그림의 박자'): 가만히 버티는 동작은 운동 중에 한 번만 가서 끝 자세에 머문다
{
  const live = Object.keys(EX).filter(id => !EX[id].retired), LV3 = ['easy', 'normal', 'hard'], sum = a => a.reduce((x, y) => x + y, 0);
  const stays = live.filter(id => SC.figStays(id, 'easy')).join(), keyOf = (id, lv) => id + '@' + lv;
  ok(stays === 'hipFlexor,bear,plank,sidePlank,singleLeg,wrist,wallSit,child' && live.every(id => LV3.every(lv => !SC.exAt(id, lv).tp || !SC.figStays(id, lv))), '가만히 버티는 동작 = 템포가 없는 여덟 가지: ' + stays);
  const moving = live.flatMap(id => LV3.filter(lv => !SC.exAt(id, lv).tp && !SC.figStays(id, lv)).map(lv => keyOf(id, lv))).join();
  ok(moving === 'bear@hard,singleLeg@hard' && SC.figStays('plank', 'hard') && SC.figStays('sidePlank', 'hard') && SC.figStays('wallSit', 'hard'), '움직이며 버티는 변형(운동 중에도 그림이 되풀이): ' + moving);
  ok(live.every(id => LV3.every(lv => { const x = SC.exAt(id, lv), tp = SC.figTp(id, lv); return tp.length === 4 && tp.every(v => v >= 0) && sum(tp) >= 4 && sum(tp) <= 16 && (!x.tp || tp === x.tp); })) && SC.figTp('wallSit', 'normal') === SC.TP0 && SC.figTp('bridge', 'hard') === SC.exAt('bridge', 'hard').tp, '그림의 박자: 반복 운동은 그 난이도의 템포, 버티기는 기본 박자(4.4초)');
  // 설명 글의 초와 그림이 같다: '한 손씩 3초 떼기' → 끝 자세(손을 어깨에 댄 자리)에 3초
  ok(/3초/.test(SC.exAt('bear', 'hard').reps) && /3초/.test(SC.exAt('bear', 'hard').cues[1]) && SC.figTp('bear', 'hard')[1] === 3 && /천천히/.test(SC.exAt('singleLeg', 'hard').cues[1]) && SC.figTp('singleLeg', 'hard')[0] >= 2.5, '베어 플랭크 손 떼기: 그림도 손을 3초 떼고 있음 · 한발 밸런스 발 뻗기: 천천히(3초에) 돌림');
  // 움직이며 버티는 변형도 시간으로 하는 운동 그대로다: 템포(횟수·템포 칩·카메라의 빠르기 판정)가 생기지 않는다
  ok(SC.exAt('bear', 'hard').tp === null && SC.repsIn('bear', 'hard', 35) === null && SC.exAt('singleLeg', 'hard').tp === null, '움직이며 버티는 변형에 템포가 생기지는 않음 (횟수를 세지 않는다)');
  const T0 = SC.TP0, reach = (T0[3] * 0.75 + T0[0]) * 1000;
  ok(!SC.holdAt(0, T0) && !SC.holdAt(reach - 1, T0) && SC.holdAt(reach, T0) && SC.holdAt(45000, T0) && Math.abs(reach - 2000) < 1, `버티기의 운동 중: 세트가 시작되고 ${(reach / 1000).toFixed(1)}초(시작 자세에서 숨 고르기 + 가는 시간) 뒤부터 끝 자세에 머묾`);
  const app = require('fs').readFileSync(D + '/app.js', 'utf8'), code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const an = code.slice(code.indexOf('function animate('), code.indexOf('function figSvg('));
  ok(/tp = SC\.figTp\(ex\.id, ex\.lv\)/.test(an) && /const stay = \(work \|\| trial\) && SC\.figStays\(ex\.id, ex\.lv\), held = stay && SC\.holdAt\(ms, tp\);/.test(an) && /quiet \|\| held \? \[1, 2\] : cycle\(ms, tp\)/.test(an) && !/SC\.TP0/.test(code), '화면: 그림의 박자는 SC.figTp, 버티기는 정규 운동과 체험 중에 끝 자세에 머묾(SC.figStays · SC.holdAt). 준비·세트 사이·익히기 화면은 지금처럼 되풀이');
  ok(/stay && cs === 2 \? ex\.cues\[2\] \|\| ex\.cues\[1\]/.test(an) && /② \$\{SC\.figStays\(ex\.id, ex\.lv\) \? '유지' : '동작'\}/.test(code), "버티는 동안의 표시: '② 유지' 칸이 켜지고, 설명 한 줄은 버틸 때 지킬 것(셋째 줄)");
  // 줄어든 움직임: 그림은 멈춘 한 장이지만 템포 칸은 남은 시간 옆 템포 칩과 같은 시계를 따른다
  // 이지는 템포 칩이 없다: 멈춘 그림(끝 자세) 밑의 칸과 설명 줄도 '② 동작'에 그대로 둔다 (그림은 끝 자세인데 '① 시작 자세'가 켜지지 않게)
  ok(/const cs = quiet && work && ex\.tp && ex\.lv !== 'easy' \? cycle\(ms, tp\)\[1\] : sg/.test(an) && /x\.dataset\.seg\.includes\(cs\)/.test(an) && /on = !!ex && !!ex\.tp && P\.lv !== 'easy'/.test(code), '줄어든 움직임의 운동 중: 템포 칸이 템포 칩과 같은 구간을 밝힘 (보통·하드. 템포 칩이 없는 이지는 그림과 같은 칸에 머묾)');
  // 그림의 시계를 남은 시간에 맞추기(SC.figSync): 1.5초 넘게 어긋났을 때만. 버튼으로 시작하면 다음 1초 눈금까지 1초 가까이 늦는데 그건 그대로 둔다
  { const B = 7000, f = SC.figSync;
    ok([0, -50, -500, -950, -1000, -1499, 500, 999, 1500].every(d => f(B + d, B) === B + d), "그림의 시계: '바로 시작'·이어 가기로 1초까지 늦거나 한 눈금 앞선 것은 그대로 (그림이 건너뛰지 않음)");
    ok(f(B - 1501, B) === B + 500 && f(B + 1501, B) === B + 500 && f(0, 20000) === 20500 && f(30000, 5000) === 5500, '그림의 시계: 1.5초 넘게 어긋나면(화면이 꺼졌다 켜짐 · 화면 밖 시간 돌려줌) 남은 시간에 맞춤');
    // v7.1: 화면은 세트 시계를 SC.setClock으로 돌린다. 카메라가 이끌지 않을 때(kind null)는 SC.figSync 그대로다 (카메라 없는 운동은 달라지지 않는다)
    ok(/P\.at = SC\.setClock\(P\.at \|\| 0, dt, P\.gk, P\.hold, \(P\.total - P\.left\) \* 1000\);/.test(an) && !/P\.at < base/.test(an), '화면: 운동 중 그림의 시계는 SC.setClock으로 (남은 시간에 맞추기는 그 안의 SC.figSync)');
    ok([[0, 16, 0], [6000, 16, 7000], [6990, 500, 7000], [3000, 16, 7000], [9000, 16, 7000], [7000, 1000, 7000]].every(([at, dt, base]) => [false, true].every(hold => SC.setClock(at, dt, null, hold, base) === f(at + dt, base) && SC.setClock(at, dt, undefined, hold, base) === f(at + dt, base))), '세트 시계: 카메라가 이끌지 않으면 언제나 지금까지와 같은 값 (SC.figSync)'); }
  // 난이도 설명 줄의 휴식은 지금 루틴의 값
  ok(/const restText = r => \{ const v = r\.steps\.filter\(h => h\.sets > 1\)\.map\(h => SC\.restIn\(h, r\.level\)\)/.test(code) && /LEVELS\[lv\]\.desc\.replace\(\/휴식 \\d\+초\/, rt\)/.test(code) && LV3.every(lv => /휴식 \d+초/.test(SC.LEVELS[lv].desc)), "난이도 설명 줄의 '휴식 N초'는 추천된 루틴의 세트 사이 휴식으로 바꿔 적음");
}
// 26) 새 동작(docs/V7.md 5.3): 그 동작(그 난이도의 변형)을 끝낸 적이 2번 미만이면 새 동작. 세는 법은 여기(session.js) 한 곳
//     + 달라진 점: 아는 동작인데 난이도를 올려 하는 법이 달라진 것 (변형이 아닌 동작의 그 난이도 요령)
{
  const { isNew, doneCount, moveKey } = SC, newMoves = (h, steps, lv) => SC.planned(h, steps, lv).fresh; // 루틴의 새 동작 id들(화면이 쓰는 값 그대로)
  const E = (date, lv, holes) => ({ date, t: 0, min: 30, ...(lv ? { lv } : {}), dur: 1800, holes: holes.map(h => (typeof h === 'string' ? { id: h, sets: 2, sec: 40, d: 0 } : { sets: 2, sec: 40, d: 0, ...h })), load: {} });
  ok(SC.NEW_N === 2, '새 동작의 기준: 끝낸 적 2번 미만');
  const live = Object.keys(EX).filter(id => !EX[id].retired);
  ok(live.every(id => SC.LEVEL_KEYS.every(lv => isNew([], id, lv))) && isNew(undefined, 'bridge', 'normal') && isNew(null, 'bridge'), '기록이 없으면 모든 동작이 새 동작 (기록이 없거나 난이도를 안 줘도 멈추지 않음)');
  const once = [E('2026-12-01', 'normal', ['bridge', 'hipFlexor'])], twice = once.concat([E('2026-12-02', 'normal', ['bridge', 'hipFlexor'])]);
  ok(isNew(once, 'bridge', 'normal') && !isNew(twice, 'bridge', 'normal') && isNew(twice, 'catCow', 'normal'), '한 번 끝냄 → 아직 새 동작 · 두 번 끝냄 → 아님 · 안 해 본 동작은 그대로 새 동작');
  // 난이도: 이지와 보통은 같은 동작(템포만 다르다)이라 함께 세고, 이름·자세가 달라지는 변형(하드의 한 발 브릿지)은 따로 센다
  ok(moveKey('bridge', 'easy') === moveKey('bridge', 'normal') && moveKey('bridge', 'hard') !== moveKey('bridge', 'normal') && SC.exAt('bridge', 'hard').variant, '브릿지: 이지·보통은 같은 동작, 하드는 변형(' + SC.exAt('bridge', 'hard').name + ')');
  ok(!isNew(twice, 'bridge', 'easy') && isNew(twice, 'bridge', 'hard'), '보통으로 두 번 한 브릿지: 이지에서도 아는 동작, 하드의 한 발 브릿지는 새 동작');
  const hardTwice = [E('2026-12-01', 'hard', ['bridge', 'hipFlexor']), E('2026-12-02', 'hard', ['bridge', 'hipFlexor'])];
  ok(!isNew(hardTwice, 'bridge', 'hard') && isNew(hardTwice, 'bridge', 'normal') && isNew(hardTwice, 'bridge', 'easy'), '하드 변형만 두 번: 그 변형은 아는 동작, 기본 브릿지는 아직 새 동작 (변형은 따로 센다)');
  ok(!SC.exAt('hipFlexor', 'hard').variant && SC.LEVEL_KEYS.every(lv => !isNew(hardTwice, 'hipFlexor', lv)), '변형이 없는 동작(굴곡근 스트레치)은 어느 난이도로 했든 함께 센다');
  const mixed = [E('2026-12-01', 'easy', ['ppt']), E('2026-12-02', 'normal', ['ppt'])];
  ok(!isNew(mixed, 'ppt', 'normal') && !isNew(mixed, 'ppt', 'easy') && isNew(mixed, 'ppt', 'hard'), '이지 한 번 + 보통 한 번 = 두 번');
  ok(!isNew([E('2026-01-01', null, ['plank']), E('2026-01-02', null, ['plank'])], 'plank', 'easy') && isNew([E('2026-01-01', null, ['plank']), E('2026-01-02', null, ['plank'])], 'plank', 'hard') && !isNew([E('2026-01-01', 'extreme', ['plank']), E('2026-01-02', undefined, ['plank'])], 'plank', 'normal'), '난이도가 없는(또는 모르는) 옛 기록은 이지로 센다');
  // 끝낸 것만: 못 끝냄(d 2) · 건너뜀 · 중간에 끝나 하지 못한 운동은 세지 않는다. 체감 쉬움·적당·힘듦은 모두 끝낸 것
  const rated = [E('2026-12-01', 'normal', [{ id: 'bridge', d: -1 }, { id: 'catCow', d: 1 }, { id: 'ppt', d: 2 }, { id: 'hipIR', d: 2, skip: true }]), E('2026-12-02', 'normal', [{ id: 'bridge', d: 1 }, { id: 'catCow', d: 0 }, { id: 'ppt', d: 2 }, { id: 'hipIR', d: 0, skip: true }])];
  ok(!isNew(rated, 'bridge', 'normal') && !isNew(rated, 'catCow', 'normal') && isNew(rated, 'ppt', 'normal') && isNew(rated, 'hipIR', 'normal'), "쉬움·적당·힘듦은 끝낸 것으로, '못 끝냄'과 건너뜀은 세지 않음");
  for (const mode of ['simple', 'full']) {
    const r = SC.recommend({ minutes: 30, today, level: 'normal', mode }), res = [{ d: 0, form: null, reps: null }, { d: 1, form: null, reps: null }];
    const cut = SC.cutEntry(today, r, res, 600, 1, false), n = doneCount([cut, cut]);
    ok(Object.keys(n).length === 2 && r.steps.slice(0, 2).every(h => n[h.id] === 2) && newMoves([cut, cut], r.steps, 'normal').join() === r.steps.slice(2).map(h => h.id).join(), `중간에 끝난 운동(${mode === 'simple' ? '단순: 못 한 운동을 건너뜀으로 적음' : '일반: 끝낸 운동까지만 적음'}): 끝낸 2가지만 센다`);
  }
  ok(doneCount([E('2026-12-01', 'normal', ['bridge', 'bridge'])]).bridge === 2 && !isNew([E('2026-12-01', 'normal', ['bridge', 'bridge'])], 'bridge', 'normal'), '한 번의 운동에 같은 동작이 두 번 있으면 두 번');
  // 교체된 운동 · 도감에 없는 id: 새 동작이 아니고(익힐 일이 없다), 기록에 남아 있어도 세지 않고 지나간다
  const odd = [E('2026-12-01', 'normal', ['clamshell', 'nope', 'constructor', 'toString', '__proto__', 'bridge']), null, {}, { holes: null }, { holes: [null, 7, {}, { id: 5 }] }, E('2026-12-02', 'normal', ['bridge'])];
  ok(EX.clamshell.retired && !isNew([], 'clamshell', 'normal') && ['nope', 'constructor', 'toString', '__proto__', '', 5, null, undefined].every(id => !isNew([], id, 'normal')), '교체된 운동(클램쉘)과 도감에 없는 id는 새 동작이 아님');
  let cnt = null; try { cnt = doneCount(odd); } catch (e) {}
  ok(cnt && JSON.stringify(Object.keys(cnt).sort()) === '["bridge","clamshell"]' && cnt.bridge === 2 && !isNew(odd, 'bridge', 'normal'), '이상한 기록(없는 id · 물려받는 이름 · 빈 칸)이 섞여도 멈추지 않고 아는 운동만 센다: ' + JSON.stringify(cnt));
  // 새 동작의 단계: 한 번도 끝낸 적 없으면 2(처음), 한 번 끝냈으면 1(아직 낯섦), 두 번부터 0
  ok(SC.freshOf([], 'bridge', 'normal') === 2 && SC.freshOf(once, 'bridge', 'normal') === 1 && SC.freshOf(twice, 'bridge', 'normal') === 0 && SC.freshOf(twice, 'bridge', 'hard') === 2 && SC.freshOf([], 'clamshell', 'normal') === 0 && SC.freshOf([], 'nope', 'normal') === 0, '새 동작의 단계: 처음 2 · 한 번 해 봄 1 · 아는 동작 0 (변형은 따로, 교체된 운동·없는 id는 0)');
  // 달라진 점: 아는 동작인데 그 난이도에서 하는 법이 달라지고(요령 한 줄) 그 난이도로 끝낸 적이 2번 미만일 때. 새 동작·변형 동작·이지는 해당 없음
  const n2 = [E('2026-12-01', 'normal', ['hipFlexor', 'wallSit', 'bridge']), E('2026-12-02', 'normal', ['hipFlexor', 'wallSit', 'bridge'])], h1 = n2.concat([E('2026-12-03', 'hard', ['hipFlexor'])]), h2x = h1.concat([E('2026-12-04', 'hard', ['hipFlexor'])]);
  ok(SC.isChanged(n2, 'hipFlexor', 'hard') && SC.isChanged(h1, 'hipFlexor', 'hard') && !SC.isChanged(h2x, 'hipFlexor', 'hard') && SC.isChanged(h2x, 'wallSit', 'hard'), '보통으로 익힌 굴곡근 스트레치를 하드로: 두 번 끝낼 때까지 달라진 점을 알린다 (동작마다 따로)');
  ok(!SC.isChanged(n2, 'hipFlexor', 'normal') && !SC.isChanged(n2, 'hipFlexor', 'easy') && !SC.isChanged(n2, 'bridge', 'hard') && isNew(n2, 'bridge', 'hard') && !SC.isChanged([], 'hipFlexor', 'hard') && !SC.isChanged(n2, 'nope', 'hard') && !SC.isChanged(n2, 'clamshell', 'hard'), '그 난이도로 이미 익혔거나 · 이지이거나 · 변형 동작(새 동작으로 센다)이거나 · 아직 새 동작이면 달라진 점이 아님');
  ok(SC.isChanged([E('2026-01-01', null, ['hipIR']), E('2026-01-02', 'easy', ['hipIR'])], 'hipIR', 'normal'), '이지로만 한 동작을 보통으로 올리면 보통의 요령이 달라진 점');
  // 루틴의 새 동작: 루틴 순서대로, 같은 동작은 한 번만
  const steps = ['catCow', 'bridge', 'hipIR', 'bridge', 'hipFlexor'].map(id => ({ id, sets: 2, sec: 40 }));
  ok(newMoves([], steps, 'normal').join() === 'catCow,bridge,hipIR,hipFlexor' && newMoves(twice, steps, 'normal').join() === 'catCow,hipIR' && newMoves(twice, steps, 'hard').join() === 'catCow,bridge,hipIR' && newMoves(twice, [], 'normal').length === 0, '루틴의 새 동작: 순서대로 · 같은 동작은 한 번 · 난이도에 따라 (하드면 한 발 브릿지가 다시 새 동작)');
}
// 27) 새 동작의 준비 시간과 계획 시간. 고른 시간 ±3%의 약속은 '익히기 덤을 뺀 루틴 시간'(est)에 대한 것이다:
//     새 동작이 있으면 그 운동마다 준비가 길어져(처음 하는 동작 30초 = +25초, 한 번 해 본 동작 15초 = +10초) 전체(total)는 그만큼 더 걸리고, 화면은 그 시간을 따로 알린다
{
  const { T, planned, prepSec, stepCost } = SC, D1 = T.PREP_FIRST - T.PREP, D2 = T.PREP_NEW - T.PREP;
  ok(T.PREP === 5 && T.PREP_NEW === 15 && T.PREP_FIRST === 30 && prepSec(false) === 5 && prepSec() === 5 && prepSec(0) === 5 && prepSec(true) === 15 && prepSec(1) === 15 && prepSec(2) === 30, '준비 시간: 보통 5초, 한 번 해 본 새 동작 15초, 처음 하는 동작 30초');
  ok([['bridge', 'normal'], ['hipFlexor', 'hard'], ['plank', 'easy']].every(([id, lv]) => stepCost({ id, sets: 3, sec: 40 }, lv, 2) - stepCost({ id, sets: 3, sec: 40 }, lv) === D1 && stepCost({ id, sets: 3, sec: 40 }, lv, 1) - stepCost({ id, sets: 3, sec: 40 }, lv) === D2 && stepCost({ id, sets: 3, sec: 40 }, lv, false) === stepCost({ id, sets: 3, sec: 40 }, lv)), '운동 하나의 시간: 새 동작이면 준비만 길다 (세트·좌우 전환·휴식·평가는 같다)');
  ok(stepCost({ id: 'wallSit', sets: 4, sec: 50, rest: 30 }, 'normal') - stepCost({ id: 'wallSit', sets: 4, sec: 50 }, 'normal') === 3 * 20 && SC.restIn({ id: 'wallSit', rest: 30 }, 'normal') === 30 && SC.restIn({ id: 'wallSit' }, 'hard') === 8, '세트 사이 휴식: 운동에 rest가 있으면 그 값, 없으면 그 난이도의 값');
  let worst = 0, over = 0, n = 0;
  for (const mode of ['simple', 'full']) for (const m of SC.MINUTES) for (const lv of SC.LEVEL_KEYS) {
    const r = SC.recommend({ minutes: m, today, level: lv, mode }), p = planned([], r.steps, lv);
    const good = p.est === r.est && Math.abs(p.est - m * 60) <= m * 60 * 0.03 && p.fresh.length === new Set(r.steps.map(h => h.id)).size && p.first === p.fresh.length && p.fresh.every(id => p.kinds[id] === 2) && p.extra === r.steps.length * D1 && p.total === p.est + p.extra && p.changed.length === 0;
    if (!good) ok(false, `${mode} ${m}분 ${lv}: ${JSON.stringify(p)}`);
    worst = Math.max(worst, Math.abs(p.est - m * 60) / (m * 60)); if (p.total > m * 60 * 1.03) over++; n++;
  }
  ok(worst <= 0.03 && over > 0, `첫 운동(모든 동작이 처음) ${n}가지 구성: 루틴 시간(est)은 고른 시간 ±${(worst * 100).toFixed(1)}% 안, 익히기 덤을 더한 전체는 ${over}가지에서 +3%를 넘는다 → 약속은 est에 대한 것이고 덤은 따로 알린다`);
  // 같은 루틴을 한 번 하면 덤이 줄고(15초 준비), 두 번 하면 없다
  const r = SC.recommend({ minutes: 30, today, level: 'normal', mode: 'simple' }), done = SC.makeEntry(today, r, r.steps.map(() => ({ d: 0, form: null, reps: null })), r.est, 1, false);
  const p0 = planned([], r.steps, 'normal'), p1 = planned([done], r.steps, 'normal'), p2 = planned([done, done], r.steps, 'normal'), ph = planned([done, done], r.steps, 'hard');
  ok(p0.extra === r.steps.length * D1 && p1.extra === r.steps.length * D2 && p1.first === 0 && p1.fresh.length === r.steps.length && p2.extra === 0 && p2.total === r.est && p2.fresh.length === 0, `30분 단순: 처음 ${p0.extra}초 · 두 번째 ${p1.extra}초 더, 세 번째부터는 덤 없음`);
  const vars = r.steps.filter(h => SC.exAt(h.id, 'hard').variant).map(h => h.id);
  ok(ph.fresh.join() === vars.join() && ph.extra === vars.length * D1 && ph.changed.join() === r.steps.filter(h => !vars.includes(h.id)).map(h => h.id).join() && p2.changed.length === 0, `보통으로 익힌 루틴을 하드로 바꾸면 변형 동작 ${vars.length}가지만 다시 새 동작(처음), 나머지 ${ph.changed.length}가지는 달라진 점`);
  // 같은 동작이 루틴에 두 번 나오면 준비도 두 번 길다 (새 동작 수는 한 가지)
  const dup = ['bridge', 'catCow', 'bridge'].map(id => ({ id, sets: 1, sec: 30 })), pd = planned([], dup, 'normal');
  ok(pd.fresh.join() === 'bridge,catCow' && pd.extra === 3 * D1, '같은 새 동작이 두 번 나오는 루틴: 새 동작 2가지, 긴 준비 3번');
  // 단순 구성으로 한 주: 같은 동작이 이어지므로 첫날·둘째 날만 길고 셋째 날부터는 고른 시간 그대로
  const hist = [], ex = [];
  for (let d = 0; d < 5; d++) { const day = SC.shift('2026-12-14', d), x = SC.recommend({ history: hist, minutes: 10, today: day, level: 'normal', mode: 'simple' }); ex.push(planned(hist, x.steps, 'normal').extra); hist.push(SC.makeEntry(day, x, x.steps.map(() => ({ d: 0, form: null, reps: null })), x.est, d + 1, false)); }
  ok(ex.join() === [75, 30, 0, 0, 0].join(), '단순 10분을 월~금 매일: 익히기 덤 ' + ex.join(' · ') + '초');
  ok(SC.durText(50) === '50초' && SC.durText(60) === '1분' && SC.durText(75) === '1분 15초' && SC.durText(180) === '3분' && SC.durText(450) === '7분 30초', '더 걸리는 시간은 1분부터 분으로: 50초 · 1분 15초 · 3분 · 7분 30초');
}
// 28) 단계별 보기의 자료: 그림 쪽 자료(PoseArt.guide)를 점검하고, 없으면 설명 줄로 단계를 만든다. 운동 소개 음성은 새 동작이면 설명 두 줄
{
  const { guideSteps, stepName, stepAt, introText } = SC, J = JSON.stringify;
  const none = guideSteps(3, null);
  ok(J(none.steps) === J([{ t: 0, cue: 0, i: 0 }, { t: 0.5, cue: 1, i: 1 }, { t: 1, cue: 2, i: 2 }]) && !none.own && none.bad.length === 0, '그림 파일이 없을 때: 설명 줄로 단계 3개(시작 t 0 · 동작 t 0.5 · 끝 t 1), 흔한 실수 없음');
  ok(guideSteps(4, undefined).steps.length === 3 && guideSteps(2, null).steps.map(x => x.cue).join() === '0,1' && guideSteps(0, null).steps.length === 0, '단계는 3개까지, 설명 줄이 적으면 그만큼만');
  // 그 난이도에서 덧붙는 요령(마지막 줄)이 있으면 끝 단계는 그 줄: 그림 파일이 없어도 달라진 점이 단계로 보인다. 그림 쪽이 준 단계는 건드리지 않는다
  ok(guideSteps(4, null, true).steps.map(x => x.cue).join() === '0,1,3' && guideSteps(4, null, false).steps.map(x => x.cue).join() === '0,1,2' && guideSteps(3, null, true).steps.map(x => x.cue).join() === '0,1,2' && guideSteps(4, { steps: [{ t: 0, cue: 0 }, { t: 0.5, cue: 1 }, { t: 1, cue: 2 }] }, true).steps.map(x => x.cue).join() === '0,1,2', '난이도 요령이 있으면 끝 단계가 그 줄을 가리킴 (설명 줄로 만든 단계만)');
  const real = { steps: [{ t: 0, cue: 0 }, { t: 0.5, cue: 1 }, { t: 1, cue: 2 }], bad: [{ key: 'arch', text: '허리가 꺾였어요', fix: '갈비뼈를 내려요' }] };
  const g = guideSteps(4, real);
  ok(g.own && J(g.steps) === J(none.steps) && J(g.bad) === J([{ i: 0, text: '허리가 꺾였어요', fix: '갈비뼈를 내려요' }]), '그림 쪽 자료 그대로: 단계 3개 + 흔한 실수(번호 · 글 · 고치는 법)');
  // 모양이 틀린 것은 빼되 그림 쪽 번호(i)는 그대로 둔다: 번호 점·실수 그림을 청할 때 그 번호를 쓴다
  const junk = guideSteps(3, { steps: [{ t: 'x', cue: 0 }, null, { t: 2, cue: 1 }, { t: 0.5, cue: 99 }, { t: 0.5 }, { t: 0.3, cue: 1 }, { t: 1, cue: 2 }, { t: 1, cue: 0 }, { t: 0, cue: 0 }], bad: [null, { text: 5, fix: 'x' }, { text: '', fix: 'x' }, { text: 'a', fix: 'b' }, { text: 'c', fix: 'd' }, { text: 'e', fix: 'f' }] });
  ok(junk.own && J(junk.steps.map(x => x.i)) === '[5,6,7]' && J(junk.bad.map(x => x.i)) === '[3,4]', '이상한 값이 섞인 자료: 쓸 수 있는 것만(단계 3개 · 실수 2개까지), 그림 쪽 번호는 그대로');
  for (const bad of [{}, { steps: 'x', bad: 7 }, { steps: [], bad: [] }, 'x', 5, [], { steps: [{ t: NaN, cue: 0 }] }]) { const o = guideSteps(3, bad); if (o.own || o.steps.length !== 3 || o.bad.length) ok(false, '쓸 단계가 없는 자료 → 설명 줄로: ' + J(bad)); }
  ok(true, '쓸 단계가 없는 자료(빈 목록 · 글자 · 숫자)는 그림 파일이 없을 때와 같다');
  const T3 = [{ t: 0 }, { t: 0.5 }, { t: 1 }], T2 = [{ t: 0 }, { t: 1 }], HOLD = [{ t: 1 }, { t: 1 }, { t: 1 }], HINGE = [{ t: 0.5 }, { t: 1 }, { t: 0.25 }], TROT = [{ t: 0 }, { t: 0 }, { t: 1 }];
  const names = st => st.map((_, i) => stepName(st, i)).join(), lit = st => [0, 1, 2, 3].map(sg => stepAt(sg, st)).join();
  ok(names(none.steps) === '시작,동작,끝' && names(T2) === '시작,끝' && names([{ t: 0 }]) === '시작' && names([{ t: 0 }, { t: 1 }, { t: 1 }]) === '시작,동작,끝' && lit([{ t: 0 }, { t: 1 }, { t: 1 }]) === '0,1,2,-1', "단계 이름: 시작 자세에서 끝 자세로 차례로 가는 단계면 시작 · 동작 · 끝 ('동작'을 끝난 자세로 보여 주는 0 → 1 → 1도)");
  // 그림 쪽 단계가 그 순서가 아니면(버티기는 모두 끝 자세, 힙힌지는 숙임 → 끝 → 일어섬, 네발 회전은 시작이 둘) 이름 없이 번호만: '시작'을 눌렀는데 숙인 자세가 나오지 않게
  ok(names(HOLD) === ',,' && names(HINGE) === ',,' && names(TROT) === ',,' && names([{ t: 0.4 }]) === '' && names([{ t: 0 }, { t: 0.5 }]) === ',' && names([{ t: 1 }, { t: 0 }]) === ',', '순서가 다른 단계(버티기 · 힙힌지 · 시작이 둘)는 번호만');
  ok(lit(T3) === '0,1,2,1' && lit(T2) === '0,-1,1,-1' && stepAt(-1, T3) === -1 && stepAt(0, []) === -1 && stepAt(0, null) === -1 && stepAt(2, 3) === -1, '움직이는 동안 밝히는 단계: 시작 자세 ① → 가는 중 ② → 끝에서 멈춤 ③ → 돌아오는 중 ②');
  ok(lit(HINGE) === '-1,0,1,2' && lit(HOLD) === '-1,0,2,-1' && lit(TROT) === '0,-1,2,-1' && lit([{ t: 0 }, { t: 1 }, { t: 0.3 }]) === '0,-1,1,2', '단계의 위치(t)로 밝힌다: 힙힌지는 숙이는 중 ① → 숙인 채 ② → 일어서는 중 ③, 버티기는 자세로 가는 중 ① → 버티는 중 ③, 끝 다음에 적힌 사이 단계는 돌아오는 중에만');
  // 음성: 해 본 동작은 지금까지와 같고, 새 동작은 반복·템포 대신 설명의 앞 두 줄
  // 어느 쪽을 보고 설지('옆모습으로 준비하세요')는 카메라 모드에서만 읽는다
  ok(introText('bridge', 'easy', 40) === '글루트 브릿지.' && introText('bridge', 'easy', 40, false, true) === '글루트 브릿지. 옆모습으로 준비하세요.' && introText('bridge', 'normal', 45) === '글루트 브릿지. 6회, 위에서 2초, 3초에 내리기.' && introText('bridge', 'normal', 45, false, true) === '글루트 브릿지. 옆모습으로 준비하세요. 6회, 위에서 2초, 3초에 내리기.', '해 본 동작의 소개: ' + introText('bridge', 'normal', 45) + ' / 카메라 모드: ' + introText('bridge', 'normal', 45, false, true));
  const nw = introText('bridge', 'normal', 45, true), cues = SC.exAt('bridge', 'normal').cues;
  ok(nw === `글루트 브릿지. 새 동작이에요. ${cues[0]}. ${cues[1]}.` && introText('bridge', 'normal', 45, true, true) === `글루트 브릿지. 새 동작이에요. 옆모습으로 준비하세요. ${cues[0]}. ${cues[1]}.` && !nw.includes(cues[2]) && !/6회/.test(nw), '새 동작의 소개: 설명 두 줄을 읽어 준다 — ' + nw);
  ok(/^한 발 브릿지\. 새 동작이에요\./.test(introText('bridge', 'hard', 40, true)) && introText('bridge', 'hard', 40, true).includes(SC.exAt('bridge', 'hard').cues[1]), '하드 변형이 새 동작이면 변형의 이름과 설명으로');
  ok(Object.keys(EX).every(id => SC.LEVEL_KEYS.every(lv => { const t = introText(id, lv, 40, true, true); return t.length <= 110 && !/undefined|\{/.test(t); })), '모든 운동의 새 동작 소개: 빈 칸 없이 110자 안 (준비 시간에 읽을 수 있는 길이)');
  // 첫 줄은 시작 자세다: 새 동작의 소개가 '어떻게 자리 잡는지'부터 말한다 (브릿지·캣카우는 움직임부터 말하고 있었다)
  ok(/누워/.test(EX.bridge.cues[0]) && /네발/.test(EX.catCow.cues[0]) && /둥글게/.test(EX.catCow.cues[0]) && /밀며/.test(EX.bridge.cues[1]) && /가슴/.test(EX.catCow.cues[1]) && !/둥글게/.test(EX.catCow.cues[1]) && POOL.every(id => EX[id].cues.length === 3 && !/카메라/.test(EX[id].cues.join())), '기본 동작의 첫 줄은 시작 자세(브릿지: 누워서, 캣카우: 네발 자세에서 등을 둥글게 만 것 = 그림의 시작 자세), 둘째 줄은 움직임(캣카우: 가슴 열기), 카메라 이야기는 설명 줄에 없음');
  // 달라진 점: 아는 동작인데 이 난이도에서 하는 법이 달라졌으면 반복·템포 대신 그 요령을 읽는다
  const ch = introText('hipFlexor', 'hard', 60, false, false, true);
  ok(ch === `하프닐링 고관절 굴곡근 스트레치. 하드에서 달라진 점. ${SC.exAt('hipFlexor', 'hard').cue}.` && introText('hipFlexor', 'easy', 45, false, false, true) === '하프닐링 고관절 굴곡근 스트레치.' && introText('wallSit', 'hard', 50, true, false, true).includes('새 동작이에요'), '달라진 점의 소개: ' + ch);
}
// 29) 단순 구성의 뼈대·세트 상한·순서 (검토: 둘째 주부터 5·10분에서 굴곡근 스트레치와 브릿지가 빠지고 돌아오지 않았고, 30분에는 골반을 마는 드릴이 한 번도 안 나왔고,
//     시간을 세트로만 채워 버티기·스트레칭이 일반 구성의 두 배를 넘었다)
{
  const users = [['5분 매일', { mins: () => 5 }], ['10분 매일', { mins: () => 10 }], ['30분 주 3회', { mins: d => (d % 2 ? 0 : 30) }], ['60분 매일', { mins: () => 60 }], ['섞어서', { mins: (d, w, R) => R.one([0, 5, 10, 30, 60]), seed: 7, rate: true, form: true }],
    ['벽 테스트 부족', { mins: d => (d % 2 ? 0 : 30), check: () => ({ wall: 3, rot: 1, core: 1 }) }], ['66세 하드', { mins: d => (d % 2 ? 0 : 30), lv: 'hard', target: SC.targetFor(1960, 2026).t }], ['기본 비중 이지', { mins: () => 10, lv: 'easy', target: SC.TARGET }]];
  let keep = [], caps = [], rests = [], order = [], n = 0, weeksOf = {};
  for (const [name, u] of users) {
    const W = follow({ target: tgt50, ...u, weeks: 16 }); weeksOf[name] = W;
    W.forEach((wk, w) => {
      const [s5, s10, s30, s60] = wk.sets.map(x => x.split(','));
      if (!s5.includes('hipFlexor') || !s10.some(id => id === 'bridge' || id === 'sideAbd') || !s30.some(id => id === 'ppt' || id === 'breath9090') || s60.length !== POOL.length) keep.push(`${name} ${w + 1}주`);
      for (const r of wk.got) { n++;
        for (const h of r.steps) {
          const x = SC.exAt(h.id, r.level), top = Math.min(SC.SIMPLE_SETS[h.id] || 6, EX[h.id].sides || x.variant ? 4 : 6);
          if (h.sets > top && !u.rate) caps.push(`${name} ${h.id} ${h.sets}세트`);
          if (h.id === 'wallSit' && h.sets > 1 && !(h.rest >= h.sec / 2)) rests.push(`${name} 벽 앉기 ${h.sets}×${h.sec} 휴식 ${h.rest}`);
        }
        const pos = idsOf(r).map(id => SC.POS.indexOf(EX[id].pos)), runs = pos.filter((v, i) => !i || v !== pos[i - 1]);
        if (new Set(runs).size !== runs.length) order.push(`${name} ${idsOf(r).join()}`);
      }
    });
  }
  ok(!keep.length, `뼈대는 16주 내내: 5분에 굴곡근 스트레치, 10분에 둔근 동작, 30분에 골반 드릴(또는 벽 호흡), 60분은 10가지 모두 (어긋난 주 ${keep.length}: ${keep.slice(0, 3).join(', ')})`);
  ok(!caps.length && n > 300, `세트 상한(${n}번의 루틴): 스트레칭 3 · 버티기와 몸 푸는 드릴 4 · 좌우 동작과 하드의 변형 4 · 그 밖 6 (넘은 것 ${caps.length}: ${caps.slice(0, 3).join(', ')})`);
  ok(!rests.length, `벽 앉기는 세트 사이에 버티는 시간의 절반 이상을 쉰다 (어긋난 것 ${rests.length}: ${rests.slice(0, 2).join(', ')})`);
  // (재검토) 그 이유 줄의 조사: 이름의 마지막 한글에 받침이 있으면 '은' — '벽 기대 앉기 (월싯)는'이 아니라 '(월싯)은' (결과의 한 문장과 같은 SC.josa)
  { const why = LV.map(level => simple({ minutes: 30, level }).reasons.find(x => /버티는 시간의 절반/.test(x)) || '');
    ok(why.every(x => /^벽 기대 앉기 \(월싯\)은 버티는 시간의 절반 넘게 쉬어야/.test(x)) && SC.josa('벽 기대 앉기 (월싯)', '은', '는') === '은' && SC.josa('플랭크', '은', '는') === '는', '이유 줄의 조사: ' + why[0]); }
  ok(!order.length, `어느 주의 루틴이든 같은 자세끼리 붙어 있다: 자세를 바꾸는 횟수가 가장 적다 (어긋난 것 ${order.length}: ${order.slice(0, 2).join(' / ')})`);
  // 한 번에 하는 양: 30분 보통의 첫 루틴과 60분. 스트레칭은 한쪽 3번, 벽 앉기는 4번에 30초 쉬고, 한 동작이 8분을 넘지 않는다
  const by = r => Object.fromEntries(r.steps.map(h => [h.id, h])), a30 = by(simple({ minutes: 30, level: 'normal', target: tgt50 })), r60 = LV.map(lv => simple({ minutes: 60, level: lv, target: tgt50 }));
  ok(a30.hipFlexor.sets === 3 && a30.hipFlexor.sec <= 60 && a30.wallSit.sets <= 4 && a30.wallSit.rest >= 25 && a30.ppt.sets <= 4 && a30.bridge.sets <= 6, `30분 보통 첫 루틴: 굴곡근 ${a30.hipFlexor.sets}×${a30.hipFlexor.sec}초 좌우 · 벽 앉기 ${a30.wallSit.sets}×${a30.wallSit.sec}초(휴식 ${a30.wallSit.rest}초) · 골반 드릴 ${a30.ppt.sets}×${a30.ppt.sec}초 · 브릿지 ${a30.bridge.sets}×${a30.bridge.sec}초`);
  ok(r60.every(r => r.steps.length === 10 && r.steps.every(h => SC.stepCost(h, r.level) <= 520 && h.sec <= 75 && (h.id !== 'wallSit' || h.sets * h.sec <= 240) && (h.id !== 'hipFlexor' || h.sets * h.sec <= 210))), '60분: 10가지를 한 동작 8분 40초 안에서, 벽 앉기는 모두 4분 · 굴곡근 스트레치는 한쪽 3분 30초까지 (' + r60[1].steps.map(h => h.sets + '×' + h.sec).join(' ') + ')');
  const hb = by(simple({ minutes: 30, level: 'hard', target: tgt50 })).bridge, h60 = by(r60[2]);
  ok(SC.exAt('bridge', 'hard').variant && hb.sets <= 4 && h60.bridge.sets <= 4 && h60.ppt.sets <= 4, `하드의 변형 동작(한 발 브릿지 · 골반 말고 한 발 떼기)은 4세트까지: 30분 ${hb.sets}×${hb.sec}초 · 60분 ${h60.bridge.sets}×${h60.bridge.sec}초`);
  // 몸 푸는 준비 동작(캣카우)이 10분의 절반을 가져가지 않는다
  const cc = weeksOf['기본 비중 이지'].flatMap(x => x.got).filter(r => idsOf(r).includes('catCow')).map(r => SC.stepCost(r.steps.find(h => h.id === 'catCow'), r.level) / r.est);
  ok(cc.every(v => v <= 0.4), `10분 묶음의 캣카우는 전체의 40% 안 (가장 클 때 ${cc.length ? Math.round(Math.max(...cc) * 100) : 0}%, ${cc.length}번)`);
  // 골반 정렬이 주목적인 동작(골반 드릴 · 벽 호흡 · 굴곡근 스트레치)의 시간: 5분에서 40% 이상, 30분에서 30% 이상 (고치기 전 4% · 25%)
  const prim = W => { let a = 0, b = 0; for (const x of W) for (const r of x.got) for (const h of r.steps) { const t = h.sets * h.sec * (EX[h.id].sides ? 2 : 1); b += t; if (['ppt', 'breath9090', 'hipFlexor'].includes(h.id)) a += t; } return a / b; };
  ok(prim(weeksOf['5분 매일']) >= 0.4 && prim(weeksOf['30분 주 3회']) >= 0.3, `골반 정렬이 주목적인 동작의 시간: 5분 매일 ${Math.round(prim(weeksOf['5분 매일']) * 100)}% · 30분 주 3회 ${Math.round(prim(weeksOf['30분 주 3회']) * 100)}%`);
}
// 30) 그 주의 루틴은 달력의 해나 설정(출생 연도)이 주중에 바뀌어도 그대로다 (검토: 수요일에 출생 연도를 넣으면 그 주의 묶음이 통째로 바뀌었고, 나이대가 넘어가는 1월 1일에도 그랬다)
{
  const R = lcg(4242);
  let moved = 0, sigs = 0, year = 0, n = 0, later = 0, limit = 0;
  for (let u = 0; u < 24; u++) {
    const hist = [], prog = {}, birth0 = u % 3 ? null : 1990, prof0 = { birth: birth0, gender: null };
    for (let day = '2026-09-07'; day < '2026-12-14'; day = SC.shift(day, 1)) { // 14주 동안 단순 구성으로
      if (R.rnd() > 0.55) continue;
      const m = R.one(SC.MINUTES), r = SC.recommend({ history: hist, prog, minutes: m, today: day, born: prof0, level: 'normal', mode: 'simple' });
      hist.push({ date: day, t: 1e12 + hist.length, min: m, lv: 'normal', dur: m * 60, holes: r.steps.map(h => ({ ...h, d: 0, form: null, reps: null })) });
    }
    const wed = '2026-12-16', busy = u % 2 === 0; // 수요일에 출생 연도를 넣는다. 짝수 번 사용자는 그 주 월요일에 이미 운동을 했다
    if (busy) { const r = SC.recommend({ history: hist, prog, minutes: 30, today: '2026-12-14', born: prof0, level: 'normal', mode: 'simple' }); hist.push({ date: '2026-12-14', t: 2e12, min: 30, lv: 'normal', dur: 1800, holes: r.steps.map(h => ({ ...h, d: 0, form: null, reps: null })) }); }
    const prof1 = SC.setBirth(prof0, 1962, wed, busy);
    for (const m of SC.MINUTES) {
      const f = (born, t) => SC.recommend({ history: hist, prog, minutes: m, today: t, born, level: 'normal', mode: 'simple' });
      const a = f(prof0, wed), b = f(prof1, wed), nx = f(prof1, '2026-12-21'), was = f(prof0, '2026-12-21'); n++;
      if (idsOf(a).slice().sort().join() !== idsOf(b).slice().sort().join()) moved++;
      if (busy && sig(a) !== sig(b)) sigs++;                              // 이미 운동한 주: 세트·시간까지 그대로
      if (sig(nx) !== sig(was)) later++;                                  // 다음 주부터는 새 비중으로 (시간 배분이 달라진다)
      if (diff(idsOf(nx).slice().sort().join(), idsOf(a).slice().sort().join()) > [1, 1, 2, 0][SC.MINUTES.indexOf(m)]) limit++; // 다음 주로 넘어갈 때도 한두 가지 한도
    }
    // 해가 바뀌어 나이대가 넘어가는 주(2026-12-28 ~ 2027-01-03): 1987년생은 40, 1967년생은 60이 된다
    const prof = { birth: u % 2 ? 1987 : 1967, gender: null }, h2 = [];
    for (let day = '2026-09-07'; day < '2026-12-28'; day = SC.shift(day, 1)) { if (R.rnd() > 0.6) continue; const m = R.one(SC.MINUTES), r = SC.recommend({ history: h2, minutes: m, today: day, born: prof, mode: 'simple' }); h2.push({ date: day, min: m, holes: r.steps.map(h => ({ ...h, d: 0 })) }); }
    for (const m of SC.MINUTES) if (sig(SC.recommend({ history: h2, minutes: m, today: '2026-12-31', born: prof, mode: 'simple' })) !== sig(SC.recommend({ history: h2, minutes: m, today: '2027-01-01', born: prof, mode: 'simple' }))) year++;
  }
  ok(moved === 0 && sigs === 0, `수요일에 출생 연도를 넣어도 그 주의 동작은 그대로 (${n}가지 가운데 달라진 것 ${moved}), 이미 운동한 주는 세트·시간까지 그대로 (달라진 것 ${sigs})`);
  ok(later > 0 && limit === 0, `고친 출생 연도는 다음 주 월요일부터 시간 배분에 반영 (${later}가지에서 달라짐), 그때도 동작은 한두 가지 한도 안`);
  ok(year === 0, '해가 바뀌어 나이대가 넘어가는 주: 12월 31일과 1월 1일의 루틴이 같다 (그 주 월요일의 나이로 센다)');
  // bornAt · setBirth: 고친 값은 정해 둔 월요일부터, 지난 주들은 그때의 값
  const p0 = { birth: null, gender: 'f' }, p1 = SC.setBirth(p0, 1976, '2026-12-16', true), p2 = SC.setBirth(p0, 1976, '2026-12-16', false), p3 = SC.setBirth(p1, 1975, '2026-12-17', true), p4 = SC.setBirth(p3, 1960, '2027-03-03', true);
  ok(p1.birth === 1976 && p1.gender === 'f' && JSON.stringify(p1.ch) === '[{"until":"2026-12-21","birth":null}]' && SC.bornAt(p1, '2026-12-14') === null && SC.bornAt(p1, '2026-12-21') === 1976 && p0.ch === undefined, '이번 주에 운동을 했으면 다음 주 월요일부터 새 출생 연도');
  ok(JSON.stringify(p2.ch) === '[{"until":"2026-12-14","birth":null}]' && SC.bornAt(p2, '2026-12-14') === 1976 && SC.bornAt(p2, '2026-12-07') === null, '아직 안 했으면 이번 주 월요일부터 (지난 주들은 그때의 값 그대로)');
  ok(p3.birth === 1975 && JSON.stringify(p3.ch) === JSON.stringify(p1.ch) && SC.bornAt(p3, '2026-12-14') === null && SC.bornAt(p3, '2026-12-21') === 1975, '같은 주에 다시 고치면 자취는 그대로 하나 (그 주 월요일에 쓰던 값)');
  ok(p4.ch.length === 2 && SC.bornAt(p4, '2026-12-14') === null && SC.bornAt(p4, '2027-02-22') === 1975 && SC.bornAt(p4, '2027-03-01') === 1975 && SC.bornAt(p4, '2027-03-08') === 1960 && SC.setBirth(p4, 1960, '2027-05-05', true).ch.length === 2, '여러 번 고쳐도 주마다 그때의 값, 같은 값으로 고치면 자취가 늘지 않음');
  ok(SC.bornAt(1976, '2026-12-14') === 1976 && SC.bornAt(null, '2026-12-14') === null && SC.bornAt({ birth: 1976 }, '2020-01-06') === 1976 && SC.bornAt({ birth: 1976, ch: 'x' }, '2020-01-06') === 1976, '출생 연도 숫자만 줘도, 자취가 없거나 모양이 틀려도 그 값');
  // born을 주면 target은 쓰지 않는다. born이 없으면 지금까지처럼 target 하나로
  ok(sig(simple({ minutes: 30, born: 1976, target: SC.TARGET })) === sig(simple({ minutes: 30, target: tgt50 })) && sig(simple({ minutes: 30, born: { birth: null } })) === sig(simple({ minutes: 30 })), 'born(출생 연도)을 주면 그 주 월요일의 나이로 비중을 정한다');
}
// 31) 힘들다고 한 동작이 많으면 실제로 덜 움직인다 (검토: 모든 동작을 다섯 번 '힘듦'으로 골라도 움직이는 시간이 2%밖에 안 줄었고, 안 줄어든 동작에도 '시간을 줄였어요'라고 적었다)
{
  for (const [min, lv] of [[30, 'normal'], [60, 'easy'], [10, 'hard']]) {
    const base = simple({ minutes: min, level: lv, target: tgt50 }), ids = idsOf(base), all = f => Object.fromEntries(ids.map(id => [id, f]));
    const hard = simple({ minutes: min, level: lv, target: tgt50, prog: all(0.6) }), mid = simple({ minutes: min, level: lv, target: tgt50, prog: all(0.81) });
    const restSum = r => r.steps.reduce((s, h) => s + (h.sets - 1) * SC.restIn(h, lv), 0);
    ok(hard.work <= base.work * 0.85 && mid.work < base.work && hard.work <= mid.work && restSum(hard) > restSum(base) && hard.rest > base.rest && Math.abs(hard.est - min * 60) <= min * 60 * 0.03, `${min}분 ${lv}: 모두 '힘듦' 두 번 → 움직이는 시간 ${base.work}초 → ${mid.work}초, 다섯 번 → ${hard.work}초 (세트 사이 ${base.rest}초 → ${hard.rest}초, 전체 시간은 ±3% 그대로)`);
    ok(hard.reasons.some(x => /힘들었던 동작이 많아 세트 사이에 \d+초씩 더 쉬어요/.test(x)) && !base.reasons.some(x => /더 쉬어요/.test(x)), `${min}분 ${lv}: 이유에 쉬는 시간을 늘렸다고 적음`);
    // '시간을 줄였어요 · 늘렸어요'는 그 동작의 움직이는 시간이 실제로 달라졌을 때만
    const work = (r, id) => { const h = r.steps.find(x => x.id === id); return h.sets * h.sec * (EX[id].sides ? 2 : 1); }, nameOf = id => SC.exAt(id, lv).name;
    let lies = [];
    for (const r of [hard, mid, simple({ minutes: min, level: lv, target: tgt50, prog: all(1.21) }), simple({ minutes: min, level: lv, target: tgt50, prog: { [ids[0]]: 0.81, [ids[1]]: 1.21 } })])
      for (const id of ids) { const said = r.reasons.find(x => x.startsWith(nameOf(id) + ': 지난 체감')); if (said && (/줄였/.test(said) ? work(r, id) >= work(base, id) : work(r, id) <= work(base, id))) lies.push(said); }
    ok(!lies.length, `${min}분 ${lv}: '시간을 줄였어요·늘렸어요'는 실제로 달라진 동작에만 (어긋난 것 ${lies.length}: ${lies[0] || ''})`);
  }
  ok(simple({ minutes: 30, prog: { bridge: 0.6 } }).rest === 15 && simple({ minutes: 30, level: 'normal', prog: { bridge: 0.6, hipIR: 0.6, ppt: 0.6, wallSit: 0.6, hipFlexor: 0.9 } }).rest > 10, '한두 동작만 힘들면 그 동작의 몫만 줄이고 쉬는 시간은 그대로, 묶음의 평균 배율이 0.85 이하일 때만 더 쉰다');
}
// 31) v7.1 카메라 모드: 바른 동작일 때만 진행 (SC.gate · SC.gateStep · SC.stallCue · SC.setCredit · SC.setClock)
{
  const G = SC.GATE, on = { cam: true, state: 'on', file: false, age: 30, phase: 'work' };
  const fbOk = { ok: true, good: true, errs: [], idle: null, msg: '좋아요! 그대로', view: 'side' };
  const lost = { ...fbOk, good: false, msg: '무릎을 굽혀 앉아요' }, sag = { ...fbOk, good: false, errs: ['엉덩이가 처졌어요 · 골반을 말아요'], msg: '엉덩이가 처졌어요 · 골반을 말아요' };
  const away = { ok: false, good: false, errs: [], view: 'none', msg: '온몸이 화면에 들어오게 2~3m 떨어져 주세요' }, turned = { ok: false, good: false, errs: [], view: 'front', msg: '몸 옆면이 카메라를 향하게 돌아서 주세요' };
  // 카메라가 이끄는 때: 카메라로 시작했고, 켜져 있고, 영상이 들어오고, 운동 중일 때만
  ok(SC.gateKind({ ...on, rep: false }) === 'time' && SC.gateKind({ ...on, rep: true, target: 6 }) === 'reps' && SC.gateKind({ ...on, rep: true, target: 0 }) === 'time' && SC.gateKind({ ...on, rep: true, target: null }) === 'time', '카메라가 이끄는 세트: 반복 운동은 reps(목표가 있을 때), 그 밖에는 time');
  const dead = [['카메라 없이 시작', { cam: false }], ['권한 없음', { state: 'denied' }], ['시작 실패', { state: 'error' }], ['끔', { state: 'off' }], ['준비 중', { state: 'loading' }], ['멈춤(stalled)', { state: 'stalled' }], ['영상이 5초 넘게 끊김', { age: G.DEAD + 1 }], ['영상 파일 연습', { file: true }]];
  ok(dead.every(([, d]) => SC.gateKind({ ...on, rep: true, target: 6, ...d }) === null && SC.gateKind({ ...on, rep: false, ...d }) === null), '죽은 카메라(' + dead.map(d => d[0]).join(' · ') + ')는 이끌지 않는다 → 시간대로');
  ok(dead.every(([, d]) => { const g = SC.gate({ ...on, rep: false, fb: lost, ...d }); return g.kind === null && g.go === true && g.done === false; }) && SC.gate(null).go === true && SC.gate({}).kind === null, '이끌지 않을 때의 판정은 늘 "간다"(go) — 자세가 틀려도, 영상이 없어도 (v7.0과 같다)');
  ok(['prep', 'switch', 'rest', 'rate', 'done'].every(ph => SC.gateKind({ ...on, phase: ph, rep: false }) === null), '준비 · 반대쪽 준비 · 휴식 · 평가에는 이끌지 않는다 (운동 중에만)');
  ok(G.DEAD === 5000 && SC.gateKind({ ...on, age: 5000, rep: false }) === 'time' && SC.gateKind({ ...on, age: 5001, rep: false }) === null, '영상이 끊긴 것으로 보는 시간은 지금까지의 5초 그대로');
  ok(SC.gateKind({ ...on, age: Infinity, rep: false }) === null && SC.gate({ ...on, age: Infinity, rep: true, target: 6, reps: 0, fb: null }).go === true, '카메라를 켠 뒤 아직 한 장도 오지 않았으면(age Infinity) 이끌지 않는다: 켜지기만 하고 영상이 없는 카메라에 서지 않는다');
  // 시간 세트(B1): 인정되는 중(fb.good)일 때만 간다
  let g = SC.gate({ ...on, rep: false, fb: fbOk }); ok(g.kind === 'time' && g.go && g.why === '' && g.msg === '', '버티기: 인정되는 중이면 간다');
  g = SC.gate({ ...on, rep: false, fb: lost }); ok(!g.go && g.why === 'pose' && g.msg === lost.msg, '버티기: 자세가 풀리면 서고, 할 일은 코치의 문구 그대로 → ' + g.msg);
  g = SC.gate({ ...on, rep: false, fb: sag }); ok(!g.go && g.why === 'form' && /골반/.test(g.msg), '버티기: 자세 오류(처진 플랭크)면 선다 → ' + g.msg);
  g = SC.gate({ ...on, rep: false, fb: { ...fbOk, good: false, idle: 'move', msg: '동작을 시작해요' } }); ok(!g.go && g.why === 'idle', '움직임을 보는 시간 운동: 움직이지 않으면 선다');
  g = SC.gate({ ...on, rep: false, fb: away }); ok(!g.go && g.why === 'none', '몸이 안 보이면 선다');
  g = SC.gate({ ...on, rep: false, fb: { ...fbOk, lead: true } }); ok(g.go && !g.undo && g.why === '' && g.msg === '', "움직임을 보는 시간 운동의 세트 첫머리(lead): 인정되는 동안은 간다 — 그림 · 템포 칩 · 세는 말이 '시작'과 함께 출발한다");
  g = SC.gate({ ...on, rep: false, fb: { ...fbOk, lead: false } }); ok(g.go && !g.undo, '첫 움직임이 보인 뒤에도 그대로 간다');
  g = SC.gate({ ...on, rep: false, fb: { ...fbOk, good: false, lead: true, idle: 'move', msg: '동작을 시작해요' } }); ok(!g.go && g.undo === true && g.why === 'idle' && g.msg === '동작을 시작해요', '첫머리가 다 가도록 움직임이 없었으면(인정이 풀렸는데 아직 lead) 거기까지 간 것을 무른다(undo) → ' + g.msg);
  ok(SC.gate({ ...on, rep: false, fb: { ...away, lead: true } }).undo === true && SC.gate({ ...on, rep: false, fb: lost }).undo === false && SC.gate({ ...on, rep: false, fb: { ...fbOk, good: false, lead: false, idle: 'move' } }).undo === false && SC.gate({ ...on, rep: true, target: 6, reps: 0, fb: { ...fbOk, good: false, lead: true } }).undo === false && SC.gate({ ...on, state: 'off', rep: false, fb: { ...lost, lead: true } }).undo === false && SC.gate({ ...on, rep: false, fb: null }).undo === false,
    '무르는 것은 움직임을 보는 시간 세트의 첫머리뿐: 첫 움직임을 본 뒤에 멈춘 것 · 버티기 · 반복 세트 · 꺼진 카메라 · 영상이 없는 때에는 무르지 않는다');
  g = SC.gate({ ...on, rep: true, target: 6, reps: 0, fb: { ...fbOk, lead: true } }); ok(g.go, '반복 세트는 lead와 상관없다');
  g = SC.gate({ ...on, rep: false, fb: turned }); ok(!g.go && g.why === 'view' && /옆면/.test(g.msg), '방향이 다르면 선다 → ' + g.msg);
  g = SC.gate({ ...on, rep: false, fb: { ...away, good: true } }); ok(g.go, '잠깐 가려진 프레임: 추적기가 이어 주는 동안(good)은 그대로 간다');
  ok([null, undefined, { wait: true, msg: '준비 중' }, { note: true, msg: '알림', errs: ['x'], ok: false }].every(fb => { const q = SC.gate({ ...on, rep: false, fb }); return q.kind === 'time' && !q.go && q.why === 'cam' && q.msg === ''; }), '아직 결과가 없으면(첫 영상 전 · 알림) 서 있되 알릴 말은 없다');
  g = SC.gate({ ...on, age: G.STALE + 1, rep: false, fb: fbOk }); ok(!g.go && g.why === 'cam', '영상이 1.5초 넘게 끊기면 묵은 판정으로 가지 않는다 (5초를 넘으면 시간대로)');
  // 반복 세트(B2): 목표를 채워야 끝난다
  const R = { ...on, rep: true, target: 6 };
  g = SC.gate({ ...R, reps: 0, fb: { ...fbOk, good: true } }); ok(g.kind === 'reps' && g.go && !g.done, '반복: 하는 중이면 메트로놈은 간다, 아직 끝나지 않음');
  ok(!SC.gate({ ...R, reps: 5, fb: fbOk }).done && SC.gate({ ...R, reps: 6, fb: fbOk }).done && SC.gate({ ...R, reps: 7, fb: fbOk }).done && SC.gate({ ...R, reps: 6, fb: null }).done, '반복: 인정된 횟수가 목표에 닿으면 끝 (5/6 아님 · 6/6 · 그 순간 영상이 없어도)');
  g = SC.gate({ ...R, reps: 2, fb: { ...fbOk, good: null } }); ok(g.go, '반복: 준비에서 막 넘어온 프레임(good null)은 서 있는 것이 아니다');
  g = SC.gate({ ...R, reps: 2, fb: { ...fbOk, good: false, idle: 'move', msg: '동작을 시작해요' } }); ok(!g.go && g.why === 'idle' && g.msg === '동작을 시작해요', '반복: 동작을 하지 않으면 선 것으로 본다 → ' + g.msg);
  g = SC.gate({ ...R, reps: 2, fb: { ...fbOk, good: false, idle: 'pose', msg: '무릎을 세우고 누워 엉덩이를 내려요' } }); ok(!g.go && g.why === 'idle', '반복: 그 운동 자세가 아니면 선 것으로 본다');
  g = SC.gate({ ...R, reps: 2, fb: turned }); ok(!g.go && g.why === 'view', '반복: 방향이 다르면 선 것으로 본다');
  // 알림(B3)
  const cue = (kind, stall, dry = stall, why = 'pose', auto = false) => SC.stallCue({ kind, stall, dry, why, auto });
  const times = (kind, n = 100) => { const t = [], o = []; for (let i = 1; i <= n; i++) { const c = cue(kind, i); if (c === 'tell') t.push(i); if (c === 'out') o.push(i); } return { t, o }; };
  { const a = times('time'), b = times('reps');
    ok(a.t[0] === 3 && b.t[0] === 2, '서 있다고 처음 알리는 때: 버티기 3초째(자세로 들어가는 중일 수 있다) · 반복 2초째 → ' + a.t[0] + ' · ' + b.t[0]);
    ok(a.t.every((x, i) => !i || x - a.t[i - 1] >= G.EVERY) && b.t.every((x, i) => !i || x - b.t[i - 1] >= G.EVERY) && a.t.length >= 10, '그 뒤로는 8초마다만 (잔소리가 되지 않게): ' + a.t.slice(0, 6).join(', '));
    ok(String(a.o) === '30,60,90' && String(b.o) === '30,60,90', '30초 동안 아무것도 인정되지 않으면, 그 뒤 30초마다 빠져나갈 길: ' + a.o.join(', ')); }
  ok(cue('time', 59) === null && cue('time', 60) === 'out' && cue('reps', 58) === 'tell' && cue('time', 27) === 'tell' && cue('time', 59, 20) === 'tell' && cue('time', 11, 29) === null && cue('time', 11, 28) === 'tell' && cue('reps', 10, 59) === null, '빠져나갈 길을 알리기 바로 앞 1초에는 할 일을 알리지 않는다 (그 말이 한두 마디 만에 끊기지 않게)');
  ok(/Voice\.say\(SC\.spoken\('잘 안 되면 화면의 완료를 누르거나 카메라를 꺼 주세요'\), 1, 1500\);/.test(require('fs').readFileSync(D + '/app.js', 'utf8')), '화면: 빠져나갈 길은 막 하던 안내가 곧(1.5초 안에) 끝나면 그 뒤에 말한다');
  ok(cue('time', 0, 0) === null && cue('time', 1) === null && cue('time', 2) === null && cue('reps', 1) === null && cue(null, 3) === null, '금방 다시 움직이면(1~2초) 알리지 않는다');
  ok(cue('time', 3, 3, 'cam') === null && cue('time', 30, 30, 'cam') === null, '영상이 잠깐 끊긴 것은 알리지 않는다');
  ok(cue('time', 3, 3, 'none', true) === null && cue('time', 3, 3, 'none', false) === 'tell', '몸이 화면 밖: 자동 일시정지가 맡을 때는 알리지 않고, 한 번도 인식되지 않은 채 시작했으면 알린다');
  ok(cue('reps', 0, 30, '') === 'out' && cue('reps', 0, 29, '') === null, '반복: 움직이고는 있어도 30초째 한 번도 인정되지 않으면 빠져나갈 길을 알린다');
  // 세트 시계와 남은 시간 (시간 세트): 인정되는 프레임에만 시계가 가고, 시계가 1초를 채울 때마다 남은 시간이 1초 준다
  ok(SC.setClock(5000, 16, 'time', true, 5000) === 5000 && SC.setClock(5000, 16, 'time', true, 9000) === 5000, '세트 시계: 시간 세트가 서 있는 동안(hold)은 그 자리에 선다');
  ok(SC.setClock(5000, 16, 'time', false, 5000) === 5016 && SC.setClock(1000, 16, 'time', false, 9000) === 1016 && SC.setClock(9000, 16, 'time', false, 1000) === 9016, '세트 시계: 인정되는 프레임에는 그만큼만 간다 — 남은 시간에 맞춰 건너뛰지 않는다 (남은 시간이 이 시계에서 나온다)');
  ok(SC.setClock(60000, 16, 'reps', false, 45000) === 60016 && SC.setClock(60000, 16, 'reps', true, 0) === 60016, '세트 시계: 반복 세트는 남은 시간과 상관없이 계속 간다 (메트로놈)');
  ok(SC.creditDue(0, 30, 30) === 0 && SC.creditDue(999, 30, 30) === 0 && SC.creditDue(1000, 30, 30) === 1 && SC.creditDue(1400, 30, 29) === 0 && SC.creditDue(2000, 30, 29) === 1, '남은 시간: 세트 시계가 1초의 경계를 넘는 순간에 1초 준다');
  ok(SC.creditDue(7300, 30, 27) === 4 && SC.creditDue(99000, 30, 2) === 2 && SC.creditDue(5000, 30, 0) === 0 && SC.creditDue(3000, 30, 20) === 0, '프레임이 끊겨 시계가 몇 초를 한꺼번에 넘으면 그만큼 한꺼번에, 남은 시간보다 많이 빼지는 않고, 시계가 뒤처져 있으면 0');
  // 한 세트를 프레임 단위로 돌려 본다 (앱의 animate + tick과 같은 차례): good(ms) = 그 순간 인정되는가
  const T = k => ({ kind: 'time', go: k, done: false, why: k ? '' : 'pose', msg: k ? '' : 'x' });
  const runSet = (sec, good, max = 200) => {
    let at = 0, left = sec, cs = 0, act = 0, s = { left: sec, dry: 0, stall: 0, told: false }, seen = 0, jumps = 0; const r = { took: null, cues: [], chirps: 0, ticks: [] };
    for (let f = 1; f <= max * 60 && r.took == null; f++) {
      const ms = f * 1000 / 60, g = T(good(ms)), b = at;
      at = SC.setClock(at, 1000 / 60, 'time', !g.go, (sec - left) * 1000); if (at < b || at - b > 17) jumps++;
      for (let k = SC.creditDue(at, sec, left); k > 0; k--) { left--; cs++; act++; r.ticks.push(+(ms / 1000).toFixed(2)); if (left <= 0) r.took = +(ms / 1000).toFixed(2); }
      if (f % 60 === 0 && r.took == null) { const n = SC.gateStep({ ...s, left }, g, { credited: cs > seen, auto: false }); seen = cs; if (n.cue) r.cues.push(n.cue + '@' + f / 60); if (n.chirp) r.chirps++; s = n; }
    }
    return Object.assign(r, { at, left, cs, act, jumps, told: s.told, stall: s.stall });
  };
  { const r = runSet(30, () => true);
    ok(r.took === 30 && r.cs === 30 && r.act === 30 && !r.cues.length && r.jumps === 0 && String(r.ticks.slice(0, 3)) === '1,2,3', `바르게 버티는 사람: 30초 세트가 ${r.took}초에 끝난다 (인정 30초 · 운동 시간 30초 · 알림 없음), 남은 시간은 시계의 1 · 2 · 3초에 준다`); }
  { const r = runSet(30, () => false);
    ok(r.took == null && r.left === 30 && r.cs === 0 && r.act === 0 && r.at === 0 && r.told, '가만히 있는 사람: 200초가 지나도 남은 시간 30초 그대로, 세트 시계 0, 인정 0초, 운동 시간 0초, 끝나지 않음');
    ok(r.cues[0] === 'tell@3' && r.cues[1] === 'tell@11' && r.cues.includes('out@30') && r.cues.includes('out@60') && r.cues.filter(c => /^out/.test(c)).length === 6, '그동안의 알림: ' + r.cues.slice(0, 6).join(' ')); }
  { const r = runSet(30, ms => ms >= 1300 && !(ms >= 10400 && ms < 16400)); // 1.3초에 자세를 잡고, 중간에 6초 풀었다 다시
    ok(Math.abs(r.took - 37.3) < 0.1 && r.cs === 30 && r.act === 30 && r.jumps === 0 && r.chirps === 1 && r.cues.join() === 'tell@13', `늦게 들어가고(1.3초) 중간에 6초 풀었다 잡은 사람: ${r.took}초에 끝남(30 + 1.3 + 6), 인정 ${r.cs}초, 운동 시간 ${r.act}초, 알림 ${r.cues}, 다시 움직일 때 높은 소리 ${r.chirps}번, 시계는 한 번도 건너뛰지 않음`);
    ok(Math.abs(r.ticks[0] - 2.3) < 0.05 && Math.abs(r.ticks[1] - r.ticks[0] - 1) < 0.02 && r.ticks[29] === r.took, '남은 시간은 인정된 시계가 1초를 채우는 순간마다 준다 (자세를 잡은 1.3초 + 1초 = 2.3초에 처음): ' + r.ticks.slice(0, 3).join(', ')); }
  { const r = runSet(20, ms => Math.floor(ms / 500) % 2 === 0); ok(Math.abs(r.took - 39.5) < 0.6 && r.cs === 20 && r.act === 20, `절반의 시간만 인정되면(0.5초씩 깜빡임) 두 배 걸린다: ${r.took}초 — 인정된 시간이 그대로 남은 시간이 된다`); }
  // 1초 눈금의 셈 (서 있는 시간과 알림)
  const s0 = { left: 30, dry: 0, stall: 0, told: false };
  let n = SC.gateStep(s0, T(true), { credited: true }); ok(n.left === 30 && n.stall === 0 && n.dry === 0 && !n.end && n.cue === null && !n.chirp, '시간 세트의 1초 눈금: 남은 시간은 건드리지 않는다(시계가 줄인다), 세트의 끝도 여기서 정하지 않는다');
  n = SC.gateStep(s0, T(false), { credited: false }); ok(n.left === 30 && n.stall === 1 && n.dry === 1 && !n.end, '인정되지 않은 1초: 서 있은 초 +1');
  n = SC.gateStep({ ...s0, stall: 5, dry: 5, told: true }, T(true), { credited: true }); ok(n.chirp && !n.told && n.stall === 0 && n.dry === 0, '알린 뒤 다시 인정되면 높은 소리, 알림 표시는 거둔다');
  n = SC.gateStep({ ...s0, stall: 1, dry: 1, told: false }, T(true), { credited: true }); ok(!n.chirp, '알리기 전에 다시 인정되면(금방 잡은 자세) 소리 없이 이어 간다');
  const Rg = (go, done, why = go ? '' : 'idle') => ({ kind: 'reps', go, done, why, msg: '' });
  n = SC.gateStep({ ...s0, left: 30 }, Rg(true, false), { credited: false }); ok(n.left === 29 && n.dry === 1 && n.stall === 0 && !n.end, '반복 세트의 1초: 시간은 메트로놈으로만 흐른다');
  n = SC.gateStep({ ...s0, left: 0, dry: 12 }, Rg(true, false), { credited: true }); ok(n.left === 0 && !n.end && n.dry === 0, '반복 세트: 시간이 다 돼도(남은 0초) 목표를 채우기 전에는 끝나지 않는다. 반복이 인정되면 dry는 0으로');
  n = SC.gateStep({ ...s0, left: 12 }, Rg(true, true), { credited: true }); ok(n.end && n.cue === null, '반복 세트: 목표를 채우면 남은 시간과 상관없이 끝');
  { let s = { ...s0 }, cues = []; for (let i = 0; i < 100; i++) { const q = SC.gateStep(s, Rg(false, false), { credited: false }); if (q.cue) cues.push(q.cue + '@' + (i + 1)); s = q; }
    ok(!s.end && s.left === 0 && cues[0] === 'tell@2' && cues[1] === 'tell@10' && cues.includes('out@30') && cues.includes('out@90'), '반복 세트에서 가만히 있는 사람: 끝나지 않고, 알림 ' + cues.slice(0, 5).join(' ')); }
  // 대체로 인정되는 사람(v7.1 재확인): 인정이 눈금에서 잠깐 끊겼다 이어지기를 되풀이해도(서 있음 → 가는 장면 → 서 있음 → 인정된 1초) 서 있은 초가 쌓이지 않고 알림이 없다.
  //   '통째로 인정된 1초가 있어야 0으로 돌아간다'로 바꾸면 여기서 1, 2, 3으로 쌓여 바르게 움직이는 사람이 '동작을 시작해요'를 듣는다(바꿔 보았다가 되돌린 까닭. session.js gateStep의 주석)
  { let s = { ...s0 }; const seq = [], cues = []; for (let i = 0; i < 40; i++) { const k = i % 4, q = SC.gateStep(s, T(k === 1 || k === 3), { credited: k === 3 }); seq.push(q.stall); if (q.cue) cues.push(q.cue + '@' + (i + 1)); s = q; }
    ok(seq.slice(0, 8).join() === '1,0,1,0,1,0,1,0' && !cues.length, `인정이 2초마다 한 눈금씩 끊기는 사람: 서 있은 초 ${seq.slice(0, 4).join(' · ')} …, 알림 없음`);
    const c = SC.gateStep({ ...s0, stall: 5, dry: 5, told: true }, T(true), { credited: false });
    ok(c.stall === 0 && c.chirp && !c.told, '서 있다가 다시 가는 사람: 가는 장면이 걸린 첫 눈금에 높은 소리(1초를 더 기다리지 않는다)'); }
  // 인정 시간
  ok(SC.setCredit({ rep: false, sec: 30, cs: 30 }) === 30 && SC.setCredit({ rep: false, sec: 30, cs: 12 }) === 12 && SC.setCredit({ rep: false, sec: 30, cs: 45 }) === 30 && SC.setCredit({ rep: false, sec: 30, cs: 0 }) === 0 && SC.setCredit({ rep: false, sec: 30 }) === 0, '세트의 인정 시간(시간 세트): 인정된 초, 세트 시간을 넘지 않음');
  ok(SC.setCredit({ rep: true, sec: 45, reps: 6, target: 6 }) === 45 && SC.setCredit({ rep: true, sec: 45, reps: 3, target: 6 }) === 22.5 && SC.setCredit({ rep: true, sec: 45, reps: 9, target: 6 }) === 45 && SC.setCredit({ rep: true, sec: 45, reps: 0, target: 6 }) === 0, '세트의 인정 시간(반복 세트): 세트 시간 × 인정된 반복 ÷ 목표, 목표를 채우면 전부, 넘겨도 세트 시간까지');
  ok(SC.setCredit({ rep: true, sec: 45, reps: 3, target: 0, cs: 7 }) === 7, '목표가 없는 반복 운동은 시간 세트처럼');
  { const holes = [{ id: 'plank', sets: 2, sec: 30, d: 0, v: SC.setCredit({ rep: false, sec: 30, cs: 30 }) * 2 }, { id: 'bridge', sets: 1, sec: 45, d: 0, v: SC.setCredit({ rep: true, sec: 45, reps: 6, target: 6 }) }];
    ok(SC.camRate(holes) === 1 && SC.camRate([{ ...holes[0], v: 999 }]) === 1 && SC.camRate([{ ...holes[0], v: 0 }, holes[1]]) < 0.5, '다 인정된 운동의 인정 비율은 1, 무엇을 넣어도 1을 넘지 않는다'); }
  // 마지막 세트의 안내
  ok(SC.repHintAt(6) === 2 && SC.repHintAt(3) === 2 && SC.repHintAt(2) === 1 && SC.repHintAt(1) === 1 && SC.hintHead(2) === '두 번 남았어요' && SC.hintHead(1) === '한 번 남았어요' && SC.hintHead() === '' && SC.hintHead(0) === '' && !/\d/.test(SC.hintHead(1) + SC.hintHead(2)), "마지막 세트의 안내: 카메라가 이끄는 반복 세트만 짧게 '두 번 남았어요'(목표가 2회 이하면 '한 번'). 그 밖의 세트는 말하지 않는다(세는 말이 '마지막' · '십 초'를 알려 준다)");
  ok(SC.nextSay('글루트 브릿지', '옆모습') === '수고했어요. 다음은 글루트 브릿지, 옆모습이에요. 힘들었으면 화면에서 골라 주세요' && SC.nextSay('플랭크') === '수고했어요. 다음은 플랭크. 힘들었으면 화면에서 골라 주세요' && SC.nextSay('') === '수고했어요. 마지막 운동이었어요. 힘들었으면 화면에서 골라 주세요' && !/\d/.test(SC.nextSay('a', 'b')), '운동 하나를 마쳤을 때: 다음 운동을 여기서 알린다 (카메라 모드면 어느 쪽을 보일지도). 세트 안에서 길게 말해 세는 말을 덮지 않는다');
  ok(/function hintNext\(k\) \{\s*P\.hinted = true;\s*if \(k\) say\(SC\.hintHead\(k\)\);\s*updNext\(\);\s*\}/.test(require('fs').readFileSync(D + '/app.js', 'utf8')) && !/남았어요\. 다음은/.test(require('fs').readFileSync(D + '/app.js', 'utf8')), "화면: 마지막 세트의 안내는 다음 운동 카드를 켜고, 말은 남은 횟수(k)가 있을 때만 — '10초 남았어요. 다음은 …'은 더 말하지 않는다");
  // 화면은 판정을 적용하기만 한다 (app.js의 글자만 본다)
  const app = require('fs').readFileSync(D + '/app.js', 'utf8'), code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const tk = code.slice(code.indexOf('function tick('), code.indexOf('function waitNudge(')), gt = code.slice(code.indexOf('function gatedTick('), code.indexOf('function tick('));
  ok(/const g = gateNow\(\);\s*P\.gk = g\.kind;\s*if \(g\.kind\) return gatedTick\(g\);/.test(tk) && /const gateIn = \(\) => \(\{ cam: P\.camMode, state: P\.camState, file: P\.camFile, age: P\.fbAt \? Date\.now\(\) - P\.fbAt : Infinity,/.test(code) && /SC\.gate\(\{ \.\.\.gateIn\(\), reps: P\.cr, fb: P\.fb \}\)/.test(code), '화면: 1초마다 SC.gate에 묻고, 카메라가 이끌 때만 gatedTick으로 간다');
  ok(/SC\.gateStep\(\{ left: P\.left, dry: P\.dry, stall: P\.stall, told: P\.told \}, g,/.test(gt) && /if \(n\.end\) return advance\(\);/.test(gt) && !/P\.left--/.test(gt) && !/P\.act\+\+/.test(gt), '화면: 카메라가 이끄는 1초 눈금은 SC.gateStep의 결과 그대로 (남은 시간도 운동 시간도 여기서 세지 않는다)');
  const an2 = code.slice(code.indexOf('function animate('), code.indexOf('function figSvg(')), cs2 = code.slice(code.indexOf('function creditSec('), code.indexOf('function unstall('));
  ok(/if \(P\.camMode\) gateFrame\(\);\s*P\.at = SC\.setClock\(/.test(an2) && /if \(P\.gk === 'time'\) for \(let k = SC\.creditDue\(P\.at, P\.total, P\.left\); k > 0 && P\.phase === 'work'; k--\) creditSec\(\);/.test(an2), '화면: 프레임마다 판정(gateFrame)을 보고 세트 시계를 돌리고, 시간 세트는 시계가 채운 초만큼만 남은 시간을 줄인다');
  ok(/P\.left--; P\.cs\+\+; P\.act\+\+;\s*if \(P\.left <= 0\) return advance\(\);/.test(cs2) && /const g = gateNow\(\), hold = g\.kind === 'time' && !g\.go/.test(code), '화면: 인정된 1초만 남은 시간 · 인정 시간 · 운동 시간에 든다 (서 있던 시간은 어디에도 들지 않는다)');
  ok(/P\.tk\+\+; P\.act\+\+; P\.left--;/.test(tk), '화면: 카메라가 이끌지 않는 1초는 지금까지와 같다 (시간대로)');
  ok(/if \(P\.phase === 'work'\) \{ P\.vdone \+= setCred\(\);/.test(code) && /vt: Math\.min\(planSec\(cur\(\)\), P\.vdone\)/.test(code), '화면: 세트가 끝날 때(시간이 다 됨 · 목표를 채움 · 완료) 그 세트의 인정 시간을 더해 기록한다');
  ok(/잘 안 되면 화면의 완료를 누르거나 카메라를 꺼 주세요/.test(code), '오래 서 있을 때 빠져나갈 길을 말해 준다');
  ok(/function animWake\(\) \{ if \(performance\.now\(\) - lastTs > 1500\) \{ cancelAnimationFrame\(animRaf\); animOn = true; animRaf = requestAnimationFrame\(animate\); \} \}/.test(code) && /P\.tk\+\+;\s*animWake\(\);/.test(gt) && (code.match(/requestAnimationFrame\(animate\)/g) || []).length === 3 && (code.match(/animRaf = requestAnimationFrame\(animate\)/g) || []).length === 3, '화면: 세트 시계를 돌리는 그림 루프가 멈춰 있으면 1초 눈금에서 다시 건다 (루프는 언제나 한 줄기: 건 것을 지우고 다시 건다)');
}

// 아래 시험의 글자에서 구간 이름과 수 사이(SC.CUE.JOIN: 지금은 빈칸)는 '+'로 적는다('내리기+삼'). 이음말을 쉼표로 바꾸면 이 줄 아래의 글자는 그대로 두고 CUE.JOIN과 그것을 적어 둔 시험 한 줄만 고친다 (v7.3)
const jn = s => s.replace(/\+/g, SC.CUE.JOIN);
const SINO9 = [2, 3, 4, 5, 6, 7, 8, 9].map(k => SC.sinoKo(k)); // 이름에 붙는 수(이 · 삼 · …)
// 32) v7.1 소리로 세기(v7.3부터 거꾸로 센다): 세트 동안 말할 것의 시간표 (SC.cueOf · SC.cueWords · SC.cueTick · SC.cueOn). 시간표는 세트 시계 위에 놓인다: 그림 · 템포 칩과 같은 시계
{
  const C = SC.CUE, list = (o, to) => SC.cueWords(o, -1, to == null ? o.sec * 1000 : to), txt = ws => ws.map(w => w.text).join('|');
  // 한글 수
  ok([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(SC.sinoKo).join() === '일,이,삼,사,오,육,칠,팔,구,십,십일' && C.JOIN === ' ' && SC.cueName('내리기', 3) === '내리기 삼' && SC.cueName('올리기', 2) === jn('올리기+이') && SC.cueName('내쉬기', 7) === jn('내쉬기+칠') && SC.cueName('올리기', 1) === '올리기' && SC.cueName('올리기', 0) === '올리기',
    "세는 말(v7.3): 구간 이름에 그 구간의 초를 붙여 말하고('내리기 삼'), 남은 초를 일 · 이 · 삼으로 센다(준비의 '삼, 이, 일'과 같은 말). 1초 남짓이면 이름만. 이름과 수 사이는 CUE.JOIN 하나(지금은 빈칸)");
  ok([500, 600, 1000, 1100, 1399, 1400, 1500, 2000, 2300, 2399, 2400, 2700, 3000, 4000, 7000].map(SC.cueN).join('') === '111112222233347', '구간을 몇 초로 세는가(cueN): 이름 하나 + 그 뒤로 0.4초 넘게 남는 1초마다 하나 → 3초 3 · 2.3초 2 · 1.5초 2 · 1.3초 1(이름만) · 7초 7');
  { const p3 = { of: 1000, n: 3, name: '내리기' }, d = SC.sayMs('내리기' + C.JOIN, C.RATE);
    ok([500, 1000, 1999, 2000, 2999, 3000, 3999, 9000].map(t => SC.cueLeft(p3, t)).join('') === '33322111' && SC.cueLeft({ of: 0 }, 5000) === 1, '남은 초(cueLeft): 구간이 시작될 때 그 구간의 초, 1초가 지날 때마다 하나씩 줄어 1까지 (구간이 시작되기 전에는 그 구간의 초)');
    ok(SC.cueNow(p3, 1000) === 3 && SC.cueNow(p3, 1999 - d) === 3 && SC.cueNow(p3, 2000 - d) === 2 && SC.cueNow(p3, 2999 - d) === 2 && SC.cueNow(p3, 3000 - d) === 1 && SC.cueNow(p3, 0, '시작, ') === 3 && SC.cueNow(p3, 2000 - SC.sayMs('시작, 내리기' + C.JOIN, C.RATE), '시작, ') === 2,
      `이름과 함께 말할 수(cueNow): 이름(과 이음말)을 다 말하고 수가 들릴 때의 남은 초. 제때 말하는 이름('내리기' ${d}ms)은 그 구간의 초 그대로이고, 늦게 말하기 시작한 이름은 그만큼 줄어든 수`); }
  ok([2, 3, 4, 5, 10, 11, 12, 14, 15, 20, 21, 22].map(SC.ordKo).join() === '두 번째,세 번째,네 번째,다섯 번째,열 번째,열한 번째,열두 번째,열네 번째,열다섯 번째,스무 번째,스물한 번째,스물두 번째', '차례: 두 번째 · 세 번째 · … · 열한 번째 · 스무 번째');
  ok([1, 2, 3, 4, 5, 6, 10, 11, 20].map(SC.repWord).join() === '한 번,두 번,세 번,네 번,다섯 번,여섯 번,열 번,열한 번,스무 번', '카메라가 인정한 횟수: 한 번 · 두 번 · … (세는 말 둘 · 셋과 헷갈리지 않게 번을 붙인다)');
  ok([5, 10, 15, 20, 25, 30, 45, 60, 75].map(SC.sinoKo).join() === '오,십,십오,이십,이십오,삼십,사십오,육십,칠십오', '초: 오 · 십 · 십오 · … · 칠십오');
  ok([0, -1, 100, 1.5, NaN, '2', null].every(n => SC.ordKo(n) === '' && SC.repWord(n) === '' && SC.sinoKo(n) === ''), '수가 아니거나 1~99 밖이면 빈 말 (엉뚱한 말을 하지 않는다)');
  ok(SC.sayMs('일', 1.1) < 450 && SC.sayMs('올리기', 1.1) < 800 && SC.sayMs('두 번째, 올리기', 1.1) > SC.sayMs('올리기', 1.1) + 500 && SC.sayMs('일', 1) > SC.sayMs('일', 1.1) && SC.sayMs('', 1) > 0 && SC.sayMs(jn('돌아오기+이'), 1.1) <= 1000 + C.LATE - 100, `말하는 데 걸리는 시간의 어림: 일 ${SC.sayMs('일', 1.1)}ms · 올리기 ${SC.sayMs('올리기', 1.1)}ms · 두 번째, 올리기 ${SC.sayMs('두 번째, 올리기', 1.1)}ms · 가장 긴 이름과 수('돌아오기 이') ${SC.sayMs(jn('돌아오기+이'), 1.1)}ms(다음 수는 1초 뒤다)`);
  // 템포 칩과 같은 셈 (app.js updTempo): 그 순간 칩이 보여 주는 구간 이름
  const chip = (tp, mv, ms) => { const [a, b, c, d] = tp, T = a + b + c + d, lead = d * 0.75, u = (ms / 1000) % T, e1 = lead + a, e2 = e1 + b, e3 = e2 + c; return u < lead ? (d >= 1 ? '멈춤' : mv[0]) : u < e1 ? mv[0] : u < e2 ? '멈춤' : u < e3 ? mv[1] : d >= 1 ? '멈춤' : mv[0]; };
  // 모든 템포 운동 × 난이도 × 세트 시간(15~75초)
  const bad = { open: [], hangul: [], order: [], gap: [], name: [], count: [], go: [], ord: [], last: [], rn: [], end: [], frames: [], split: [], lost: [], cnt: [], fin: [], first: [], endnum: [] };
  const note = (k, id, lv, sec, m) => { if (bad[k].length < 3) bad[k].push(`${id}@${lv} ${sec}초 ${m}`); };
  let sets = 0, words = 0, more = 0, fins = 0, nums = 0; const shapes = new Set(), over = { open: 0, ord: 0 }, cutOpen = new Set(), cutName = new Set(), cutEnd = new Set();
  for (const id in EX) for (const lv of SC.LEVEL_KEYS) {
    const x = SC.exAt(id, lv); if (!x.tp) continue;
    shapes.add(JSON.stringify(x.tp) + x.mv.join() + x.per);
    for (let sec = 15; sec <= 75; sec += 5) {
      const o = SC.cueOf(id, lv, sec), ws = list(o), [a, b, c, d] = o.tp.map(v => v * 1000), T = a + b + c + d, L = d * 0.75, per = o.per, end = sec * 1000;
      const startOf = r => Math.floor((r - 1) / per) * T + L + ((r - 1) % per ? a + b : 0), goOf = r => ((r - 1) % per ? c : a);
      sets++; words += ws.length;
      if (!(ws.length && ws[0].open && ws[0].at === 0 && /^시작/.test(ws[0].text) && ws.filter(w => w.open).length === 1)) note('open', id, lv, sec, ws[0] && ws[0].text);
      for (const w of ws) if (!/^[가-힣]+(,? [가-힣]+)*$/.test(w.text)) note('hangul', id, lv, sec, w.text);
      for (let i = 1; i < ws.length; i++) {
        if (!(ws[i].at > ws[i - 1].at)) note('order', id, lv, sec, ws[i].text);
        // 앞의 말이 끝날 시간(어림)보다 먼저 차례가 오는 말: 여는 말 바로 뒤(0.2초까지)와 차례를 붙인 말 바로 뒤(0.05초까지)의 수뿐이다. 구간 이름은 한 번도 겹치지 않는다
        const ov = Math.round(SC.sayMs(ws[i - 1].text, C.RATE) - (ws[i].at - ws[i - 1].at)), kind = i === 1 ? 'open' : ws[i - 1].lead ? 'ord' : '';
        if (kind) over[kind] = Math.max(over[kind], ov);
        if (ov > (kind === 'open' ? 200 : kind === 'ord' ? 50 : 0) || (ov > 0 && !ws[i].count)) note('gap', id, lv, sec, `${ws[i - 1].text} → ${ws[i].text} ${Math.round(ws[i].at - ws[i - 1].at)}ms`);
      }
      // 구간 이름은 그 구간이 시작되는 때에, 칩과 같은 이름으로. 세는 말은 그 구간 안에서, 뒤로 0.4초 넘게 남을 때만
      // 구간 이름은 그 구간이 시작되는 때에, 칩과 같은 이름으로. 세는 말은 그 구간 안에서 1초마다, 뒤로 0.4초 넘게 남을 때만
      // 거꾸로 세기(v7.3): 구간의 첫 말이 이름과 그 구간의 초 N(구간의 길이에서 여기서 따로 셈한다: 이름 하나 + 그 뒤로 0.4초 넘게 남는 1초마다 하나), 이어지는 말은 N-1 … 1. N이 1이면 이름만
      let ph = null;
      for (const w of ws) {
        if (w.count) {
          if (!ph || w.count !== ph.left - 1 || w.count < 1 || w.text !== SC.sinoKo(w.count) || w.n !== ph.N || w.at !== ph.at + (ph.N - w.count) * 1000 || chip(o.tp, o.mv, w.at + 1) !== ph.name || chip(o.tp, o.mv, w.at + C.KEEP - 1) !== ph.name) note('count', id, lv, sec, `${w.text}@${w.at}`);
          if (end - w.at < (w.count - 1) * 1000 + C.KEEP) note('endnum', id, lv, sec, `${w.text}@${w.at}`);
          if (ph) ph.left = w.count; nums++; continue; }
        if (w.open && !w.go) continue;
        if (w.fin) { ph = null; continue; } // "여기까지": 구간 이름이 아니다 (아래에서 따로 본다)
        // 세트의 끝이 자르는 구간(검토: 90/90 전환의 마지막 멈춤)은 세트에 남는 시간이 그 구간의 길이다: 2초 멈춤이 0.5초 만에 끝나면 "멈춤"(N 1), 3초 멈춤이 1.75초 만에 끝나면 "멈춤 이 · 일"(N 2).
        // v7.1이 그 구간에 놓던 말의 수와 같다(세트가 끝나기 0.4초 전까지의 말만 했다). 수 N을 말할 때는 세트가 (N - 1)초 + 0.4초 넘게 남아 있어야 한다
        const at = w.go ? startOf(w.r) : w.at, dur = Math.min(w.to, end) - w.of; let N = 1; while (dur - N * 1000 >= C.KEEP) N++;
        if (w.to > end) cutEnd.add(id + '@' + lv);
        if (w.num > 1 && end - w.of < (w.num - 1) * 1000 + C.KEEP) note('endnum', id, lv, sec, `${w.text}@${w.at}`);
        ph = { at, name: w.name, N, left: w.num };
        if (chip(o.tp, o.mv, at + 1) !== w.name) note('name', id, lv, sec, `${w.text}@${w.at} 칩 ${chip(o.tp, o.mv, at + 1)}`);
        if (w.go && !w.open && !(w.at <= at && (w.lead ? w.at >= at - w.lead - 1 && w.at + w.lead - at <= 600 : w.at === at))) note('go', id, lv, sec, `${w.text}@${w.at} 시작 ${at}`);
        // 이름과 함께 말하는 수는 그 구간의 초 N 그대로다. 그보다 작게 말하는 것은 두 가지뿐이다 (둘 다 여기서 따로 셈해 견준다):
        //   여는 말 — '시작, '을 먼저 말하느라 수가 들릴 때 구간이 이미 1초 넘게 갔으면 그때의 남은 초 (그 수는 뒤에서 다시 세지 않는다)
        //   차례 바로 앞의 구간 — 수를 붙이면 그 말이 길어져 차례가 0.1초 넘게 밀릴 때는 이름만 (v7.1과 같은 때에 다음 이름이 들리게)
        const pre = w.text.slice(0, w.text.indexOf(w.name)), nx = ws[ws.indexOf(w) + 1];
        const openNum = Math.max(1, N - Math.max(0, Math.floor((SC.sayMs('시작, ' + w.name + C.JOIN, C.RATE) - at) / 1000)));
        const squeezed = !w.open && N > 1 && !!nx && !!nx.go && nx.lead > 0 && w.at + SC.sayMs(pre + w.name + C.JOIN + SC.sinoKo(N), C.RATE) + 60 > nx.of - nx.lead + 100;
        const want = w.open ? openNum : squeezed ? 1 : N;
        if (w.n !== N || w.of !== at || w.num !== want) note('first', id, lv, sec, `${w.text}@${w.at} 구간의 초 ${N} · 말한 수 ${w.num} · 바라는 수 ${want}`);
        if (w.open && want < N) cutOpen.add(id + '@' + lv);
        if (squeezed) cutName.add(id + '@' + lv);
        if (w.num > 1) nums++;
      }
      // 차례: 첫 반복은 '시작'이 대신하고, 그 뒤로 두 번째 · 세 번째 … 마지막. 부르는 마지막 반복은 목표 횟수이거나, 세트 시간이 남으면 한 번 더
      const gos = ws.filter(w => w.go), m = gos.length, n = SC.repsIn(id, lv, sec);
      if (!(gos.every((w, i) => w.r === i + 1) && m === n)) note('ord', id, lv, sec, `부른 반복 ${m} · 목표 ${n} · 남는 시간 ${end - startOf(n + 1)}`);
      if (end - startOf(n + 1) >= goOf(n + 1) + 1000) more++; // 그림이 한 번 더 가기 시작하는 세트 (가는 구간 + 1초가 들어간다)
      if (ws.some(w => w.at >= startOf(n + 1) - 50 && !w.open && !w.fin)) note('ord', id, lv, sec, '목표를 채운 뒤에도 말함');
      // "여기까지": 부르는 마지막 반복이 끝나는 때(한 바퀴에 한 번 세는 동작은 돌아오기가 끝날 때, 두 번 세는 동작은 넘긴 뒤의 멈춤이 끝날 때)에 한 번, 세트가 2초 넘게 남았을 때만. 그 뒤로는 아무 말도 없다
      { const fin = SC.cueFin(o), want = per === 2 ? startOf(n) + goOf(n) + ((n - 1) % 2 ? d : b) : startOf(n) + a + b + c, mark = ws.filter(w => w.fin), tail = end - fin;
        if (fin !== want) note('fin', id, lv, sec, `끝나는 때 ${fin} ≠ ${want}`);
        if (mark.length !== (tail >= C.TAIL ? 1 : 0) || (mark[0] && !(mark[0].at === fin && mark[0].text === C.FIN && mark[0].of == null && ws[ws.length - 1] === mark[0]))) note('fin', id, lv, sec, `남는 시간 ${tail} · 표시 ${mark.length}`);
        if (ws.some(w => !w.open && !w.fin && w.at >= fin)) note('fin', id, lv, sec, '마지막 반복이 끝난 뒤에 구간을 부름');
        if (mark.length) { fins++; const prev = ws[ws.length - 2]; if (prev && prev.at + SC.sayMs(prev.text, C.RATE) > fin + 150) note('fin', id, lv, sec, `앞말(${prev.text})과 겹침`); } }
      gos.forEach((w, i) => { const lab = !i ? (w.open ? '시작, ' : '') : (i === m - 1 ? '마지막' : SC.ordKo(i + 1)) + ', '; if (w.text !== lab + w.name + (w.num >= 2 ? C.JOIN + SC.sinoKo(w.num) : '')) note('last', id, lv, sec, w.text); });
      // 화면의 횟수 표시(그림 아래 '3/6')와 같은 번호
      for (const w of gos) if (w.r <= n && Math.min(n, Math.floor(startOf(w.r) / T * per + 1e-9) + 1) !== w.r) note('rn', id, lv, sec, w.text);
      if (ws.some(w => !w.open && w.at > end - C.KEEP)) note('end', id, lv, sec, '');
      // 부르는 반복의 구간 이름은 빠지지 않는다 (시작 자세의 '멈춤'과 세는 말만 차례에 자리를 내준다)
      for (let r = 1; r <= m; r++) { const k = Math.floor((r - 1) / per), s0 = k * T + L, second = (r - 1) % per === 1;
        const need = per === 2 ? (second ? [[s0 + a + b, c, o.mv[1]]] : [[s0, a, o.mv[0]], [s0 + a, b, '멈춤']]) : [[s0, a, o.mv[0]], [s0 + a, b, '멈춤'], [s0 + a + b, c, o.mv[1]]];
        for (const [at, dur, name] of need) {
          if (at > end - C.KEEP) continue;
          const hd = ws.find(w => !w.count && w.name === name && (w.go ? startOf(w.r) : w.at) === at), has = !!hd; let N = 1; while (dur - N * 1000 >= C.KEEP) N++;
          if (!has && (dur >= C.NAME || at === startOf(r))) note('lost', id, lv, sec, `${r}번째 ${name}@${at}`);
          for (let j = 1; has && j < N && N - j < hd.num && at + j * 1000 <= end - C.KEEP; j++) if (!ws.some(w => w.count === N - j && w.at === at + j * 1000)) { const t = at + j * 1000; if (!ws.some(w => w.go && w.lead && w.at - 500 <= t && t <= w.at + SC.sayMs(w.text.slice(0, w.text.indexOf(w.name)) + w.name, C.RATE))) note('cnt', id, lv, sec, `${name} ${N - j}`); } // 빠진 세는 말의 자리는 차례를 말하는 중이다
        } }
      // 프레임마다 물어도(앱의 animate) 같은 말이 한 번씩, 아무 데서나 나눠 물어도 같다
      const fr = []; for (let t = -1, f = 0; t < end; f++) { const t2 = Math.min(end, f * 1000 / 60); fr.push(...SC.cueWords(o, t, t2)); t = t2; }
      if (JSON.stringify(fr) !== JSON.stringify(ws)) note('frames', id, lv, sec, `${fr.length} ≠ ${ws.length}`);
      const cut = (sec * 377) % end; if (JSON.stringify([...SC.cueWords(o, -1, cut), ...SC.cueWords(o, cut, end)]) !== JSON.stringify(ws)) note('split', id, lv, sec, cut);
    }
  }
  ok(sets > 800 && shapes.size >= 30, `모든 템포 운동 × 난이도 × 세트 시간: ${sets}세트, 템포 모양 ${shapes.size}가지, 말 ${words}개`);
  ok(!bad.open.length, "세트는 '시작'으로 연다 (0초, 한 번) " + bad.open.join(' / '));
  ok(!bad.hangul.length, '말은 모두 한글 (숫자 · 영문 없음) ' + bad.hangul.join(' / '));
  ok(!bad.order.length && !bad.gap.length && over.open > 0 && over.ord >= 0, `말이 겹치지 않는다: 시각 순서대로, 앞의 말이 끝날 시간(어림) 뒤에. 앞말이 끝나기 전에 차례가 오는 것은 수뿐이고 그것도 여는 말 바로 뒤(가장 큰 겹침 ${over.open}ms: 0.2초까지)와 차례를 붙인 말 바로 뒤(${over.ord}ms: 0.05초까지)에서만 — 그만큼은 기다렸다 말한다(0.3초 안) ` + bad.order.concat(bad.gap).join(' / '));
  ok(!bad.name.length, '구간 이름은 그 구간이 시작되는 때에, 템포 칩과 같은 이름 ' + bad.name.join(' / '));
  ok(!bad.count.length && nums > 10000, `세는 말은 남은 초(이 · 일): 그 구간 안에서 1초마다 하나씩 줄어 '일'까지(올라가거나 건너뛰거나 되풀이하지 않는다), 뒤로 0.4초 넘게 남을 때만 (구간이 끝난 뒤에 세지 않는다) — 수 ${nums}개 ` + bad.count.join(' / '));
  ok(!bad.first.length && String([...cutOpen]) === 'splitSquat@easy' && String([...cutName]) === 'splitSquat@easy', `거꾸로 세기(v7.3): 말하는 구간마다 첫 말이 이름과 그 구간의 초("내리기 삼"), 1초 남짓한 구간은 이름만. 수가 그보다 작은 것은 두 가지뿐이다 — 쉬지 않고 시작하는 긴 이름의 여는 말(수가 들릴 때의 남은 초: ${[...cutOpen]}) · 수를 붙이면 차례가 밀리는 구간(이름만: ${[...cutName]}) ` + bad.first.join(' / '));
  { const tail = (lv, sec, k) => txt(list(SC.cueOf('hip9090', lv, sec)).slice(-k)), nOf = (lv, sec) => list(SC.cueOf('hip9090', lv, sec)).filter(w => !w.count).pop().n;
    ok(!bad.endnum.length && [...cutEnd].join() === 'hip9090@easy,hip9090@normal,hip9090@hard' && SC.exAt('hip9090', 'normal').tp.join('-') === '3-2-3-2' && SC.exAt('hip9090', 'hard').tp.join('-') === '3-3-3-3'
      && tail('normal', 50, 4) === jn('마지막, 넘기기+삼|이|일|멈춤') && nOf('normal', 50) === 1 && tail('normal', 51, 2) === jn('멈춤+이|일') && tail('hard', 60, 2) === '일|멈춤' && tail('hard', 55, 2) === jn('멈춤+이|일') && nOf('hard', 55) === 2 && tail('hard', 50, 3) === jn('멈춤+삼|이|일') && tail('easy', 45, 2) === '일|멈춤',
      `세트의 끝이 자르는 구간(검토 · ${[...cutEnd].join(' · ')}의 마지막 멈춤뿐이다): 세트에 남는 만큼만 센다 — 수 N을 말할 때는 세트가 (N - 1)초 + 0.4초 넘게 남아 있다. 보통 50초 세트는 2초 멈춤이 0.5초 만에 끝난다: "…${tail('normal', 50, 2).replace('|', ' · ')}"(전에는 "멈춤 이"), 하드 60초는 "${tail('hard', 60, 1)}"(전에는 "멈춤 삼"), 하드 55초(1.75초 남음)는 "${tail('hard', 55, 2).replace('|', ' · ')}", 하드 50초(2.75초 남음)는 "${tail('hard', 50, 3).replace(/\|/g, ' · ')}" ` + bad.endnum.join(' / ')); }
  ok(!bad.go.length, '반복을 시작하는 말은 그 구간이 시작되기 전에 말하기 시작하고, 구간 이름은 구간이 바뀌는 때(0.6초 안)에 들린다 ' + bad.go.join(' / '));
  ok(!bad.ord.length && more > 100 && more < sets, `부르는 반복: 언제나 목표 횟수(화면의 'N회')까지이고 '마지막'은 그 N번째. 세트 시간이 남아 그림이 한 번 더 가기 시작하는 ${more}세트에서도 그 반복은 부르지 않는다 (마칠 수 없는 반복이다) ` + bad.ord.join(' / '));
  ok(!bad.fin.length && fins > 300 && fins < sets && C.FIN === '여기까지' && C.TAIL === 2000, `'마지막' 반복이 끝나는 순간 "${C.FIN}"라고 알려 준다: 세트가 2초 넘게 남는 ${fins}세트에서 한 번씩, 그 뒤로는 아무 말도 없다 (듣기만 하는 사람이 한 번 더 가야 하는지 머뭇거리지 않게) ` + bad.fin.join(' / '));
  ok(!bad.last.length, "차례: '시작, 올리기 이' → '두 번째, 올리기 이' → … → '마지막, 올리기 이' " + bad.last.join(' / '));
  ok(!bad.rn.length, "차례는 화면의 횟수 표시('3/6')와 같은 번호 " + bad.rn.join(' / '));
  ok(!bad.end.length, '세트가 끝나기 직전(0.4초)에는 말하지 않는다 ' + bad.end.join(' / '));
  ok(!bad.lost.length && !bad.cnt.length, "부르는 반복의 구간 이름은 빠지지 않고, 세는 말은 차례를 말할 자리와 겹칠 때만(끝의 수부터) 빠진다 " + bad.lost.concat(bad.cnt).join(' / '));
  ok(!bad.frames.length && !bad.split.length, '프레임마다 물어도, 아무 데서나 나눠 물어도 같은 말이 한 번씩 ' + bad.frames.concat(bad.split).join(' / '));
  // 눈으로 읽는 시간표 (대표 모양)
  const head = (id, lv, sec, to) => txt(list(SC.cueOf(id, lv, sec), to));
  ok(head('bridge', 'normal', 45, 15000) === jn('시작, 올리기+이|일|멈춤+이|일|내리기+삼|이|일|두 번째, 올리기+이|일|멈춤+이|일|내리기+삼|이|일|세 번째, 올리기+이'), '브릿지 보통(2-2-3): ' + head('bridge', 'normal', 45, 9000));
  ok(head('bridge', 'normal', 45).endsWith(jn('|마지막, 올리기+이|일|멈춤+이|일|내리기+삼|이|일')) && (head('bridge', 'normal', 45).match(/올리기/g) || []).length === 6 && SC.repsIn('bridge', 'normal', 45) === 6, '브릿지 보통 45초: 여섯 번, 마지막은 "마지막, 올리기 이 … 내리기 삼, 이, 일"');
  ok(head('bridge', 'easy', 40, 9000) === '시작|올리기|멈춤|내리기|두 번째, 올리기|멈춤|내리기|세 번째, 올리기', '이지(그림의 박자 1.1초씩): ' + head('bridge', 'easy', 40, 9000));
  ok(head('breath9090', 'hard', 55, 14000) === jn('시작, 내쉬기+칠|육|오|사|삼|이|일|멈춤+삼|이|일|마시기+사|삼|이|일'), '벽 호흡 하드(7-3-4): ' + head('breath9090', 'hard', 55, 14000));
  ok(head('catCow', 'normal', 40, 9000) === jn('시작|가슴 열기+삼|이|일|등 말기+삼|이|일|멈춤+이') && !/일\|멈춤[^|]*\|등 말기/.test(head('catCow', 'normal', 40)), '캣카우 보통(3-0.5-3-2): 0.5초 구간은 말하지 않는다. 시작 자세의 "멈춤 이" 뒤의 "일"은 차례("두 번째,")에 자리를 내준다 → ' + head('catCow', 'normal', 40, 9000));
  ok(head('hip9090', 'normal', 45, 12000) === jn('시작|넘기기+삼|이|일|멈춤+이|두 번째, 넘기기+삼|이|일|멈춤+이|세 번째, 넘기기+삼') && list(SC.cueOf('hip9090', 'normal', 45)).filter(w => w.go).length === SC.repsIn('hip9090', 'normal', 45), '90/90 전환(한 바퀴에 두 번): 넘길 때마다 차례 → ' + head('hip9090', 'normal', 45, 12000));
  ok(head('reverseCrunch', 'easy', 40, 8000) === jn('시작, 올리기|내리기+삼|이|두 번째, 올리기|내리기+삼|이|세 번째, 올리기') && head('splitSquat', 'easy', 40, 9000) === jn('시작, 내려가기+이|일|올라오기|두 번째, 내려가기+삼|이|일|올라오기') && head('rockback', 'easy', 40, 9000) === jn('시작, 뒤로+이|일|멈춤+이|일|돌아오기|두 번째, 뒤로+이|일|멈춤+이|일|돌아오기'),
    "초가 딱 떨어지지 않는 템포(1-0.3-2.7-0 · 3-0.3-1.5-0.2 · 1.5-2-1.2-0.3): 1초 남짓한 구간은 이름만, 2.7초는 '삼 · 이'(마지막 '일'은 차례에 자리를 내준다), 쉬지 않고 시작하는 스플릿 스쿼트의 여는 말은 수가 들릴 때의 남은 초('이')");
  { const o = SC.cueOf('bridge', 'hard', 50), ws = list(o), g = ws.filter(w => w.go);
    ok(SC.repsIn('bridge', 'hard', 50) === 5 && g.length === 5 && g[3].text === jn('네 번째, 올리기+이') && g[4].text === jn('마지막, 올리기+이') && ws[ws.length - 2].text === '일' && txt(ws.slice(-5, -1)) === jn('내리기+사|삼|이|일') && ws[ws.length - 2].at === 4 * 8500 + 375 + 4000 + 3000 && ws[ws.length - 1].text === '여기까지' && ws[ws.length - 1].at === 4 * 8500 + 375 + 8000 && SC.cueFin(o) === 42375, `세트 시간이 남는 세트(브릿지 하드 50초 · 목표 5회 · 7.6초 남음): '마지막'은 화면의 5/5와 같은 다섯 번째에, 그 반복의 내리기가 끝나는 42.4초에 "여기까지", 그 뒤는 조용히 → …${txt(ws.slice(-7))}`);
    const d1 = list(SC.cueOf('bridge', 'normal', 50)), h5 = list(SC.cueOf('hip9090', 'hard', 35)), h10 = list(SC.cueOf('hip9090', 'hard', 65)), h9 = list(SC.cueOf('hip9090', 'normal', 45)), e = list(SC.cueOf('bridge', 'normal', 45));
    ok(txt(d1.slice(-4)) === jn('내리기+삼|이|일|여기까지') && d1[d1.length - 1].at === 44875 && !e.some(w => w.fin) && SC.repsIn('hip9090', 'hard', 35) === 5 && txt(h5.slice(-4)) === jn('멈춤+삼|이|일|여기까지') && h5[h5.length - 1].at === 32250 && SC.repsIn('hip9090', 'hard', 65) === 10 && h10[h10.length - 1].fin && h10[h10.length - 1].at === 62250 && !h9.some(w => w.fin)
      && SC.cueFin(SC.cueOf('bridge', 'normal', 45, true)) === Infinity && SC.cueFin(SC.cueOf('plank', 'normal', 30)) === Infinity && SC.cueFin(null) === Infinity && !SC.cueWords(SC.cueOf('bridge', 'normal', 50, true), -1, 90000).some(w => w.fin),
      `첫날의 브릿지 50초 세트: '…내리기 삼, 이, 일' 뒤 44.9초에 "여기까지"(전에는 세트가 끝날 때까지 5.8초 동안 말이 없었다). 남는 시간이 2초가 안 되면(브릿지 45초) 말하지 않는다. 좌우로 넘기는 동작은 넘긴 뒤의 멈춤까지(90/90 전환 하드 35초 · 다섯 번: 32.3초, 65초 · 열 번: 62.3초). 버티기와 카메라가 이끄는 반복 세트에는 없다`);
    const b = list(SC.cueOf('bridge', 'normal', 50)).filter(w => w.go), b2 = list(SC.cueOf('bridge', 'normal', 20)).filter(w => w.go);
    ok(SC.repsIn('bridge', 'normal', 50) === 6 && b.length === 6 && b[5].text === jn('마지막, 올리기+이') && SC.repsIn('bridge', 'normal', 20) === 2 && b2.length === 2 && b2[1].text === jn('마지막, 올리기+이'), '브릿지 보통 50초(화면 6회) · 20초(화면 2회): 소리도 여섯 번 · 두 번, 하나 더 세지 않는다'); }
  // 템포 칩과 목소리는 같은 수를 보여 주고 말한다 (v7.3). 칩은 app.js의 updTempo를 그 글자 그대로 돌려 읽는다(가짜 화면 두 칸).
  // 칩은 보통 · 하드에서만 뜬다. 이지의 템포도 같은 셈인지 보려고, 이지는 '칩이 뜬다면 보여 줄 것'을 읽는다(P.lv만 보통으로 준다)
  { const els = { '#pTempo': { hidden: true, dataset: {}, innerHTML: '' }, '#pTempo2': { hidden: true, dataset: {}, innerHTML: '' } }, env = { $: k => els[k], SC, P: null, curX: null }, upd = appFn('function updTempo() {', env);
    const chipAt = (x, lv, fin, at, o) => { env.P = { phase: 'work', lv: lv === 'easy' ? 'normal' : lv, at, cue: { fin, o } }; env.curX = () => x; upd();
      const m = /^<b>([^<]*)<\/b>(?:<i>(\d+)<\/i>)?$/.exec(els['#pTempo'].innerHTML); return els['#pTempo'].hidden || !m ? null : { name: m[1], n: m[2] == null ? null : +m[2], same: els['#pTempo2'].innerHTML === els['#pTempo'].innerHTML }; };
    // 그 말이 들려주는 수: 글자에서 읽는다(시간표에 적힌 값이 아니라 들리는 그대로). 수 없이 이름만이면 1
    const SINO = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(SC.sinoKo), heard = w => { const i = SINO.findIndex(x => w.text === x || w.text.endsWith(C.JOIN + x)); return i < 0 ? 1 : i + 1; };
    const off = { every: [], word: [], dir: [], end: [] }; let samples = 0, matched = 0, spoken = 0, easyOn = null, ends = 0, cuts = 0;
    for (const id in EX) for (const lv of SC.LEVEL_KEYS) {
      const x = SC.exAt(id, lv); if (!x.tp) continue;
      const T = x.tp.reduce((p, q) => p + q, 0) * 1000, key = id + '@' + lv;
      if (lv === 'easy' && easyOn == null) { env.P = { phase: 'work', lv: 'easy', at: 500, cue: { fin: Infinity } }; env.curX = () => x; els['#pTempo'].hidden = false; upd(); easyOn = !els['#pTempo'].hidden; }
      // 1) 0.1초마다(두 바퀴): 차례 없이 모든 구간의 말이 다 있는 메트로놈 시간표에서, 그 순간까지 들은 마지막 말의 구간 이름 · 수 = 칩의 이름 · 수
      const om = SC.cueOf(id, lv, 60, true), wm = SC.cueWords(om, -1, 4 * T).filter(w => w.of != null); let wi = 0;
      for (let t = T + 7; t < 3 * T; t += 100) {
        while (wi + 1 < wm.length && wm[wi + 1].at <= t) wi++; const w = wm[wi].at <= t ? wm[wi] : null, chip = chipAt(x, lv, Infinity, t, om); samples++;
        if (!chip || chip.n == null || !chip.same) { if (off.every.length < 4) off.every.push(`${key} ${t}ms 칩 없음`); continue; }
        if (!w || t >= w.to) continue; // 말하지 않는 짧은 구간(0.6초보다 짧은 멈춤 · 1초보다 짧은 시작 자세)
        matched++;
        if (chip.name !== w.name || chip.n !== heard(w)) { if (off.every.length < 4) off.every.push(`${key} ${t}ms 칩 ${chip.name} ${chip.n} · 목소리 ${w.text}`); }
      }
      // 2) 실제 세트의 시간표(차례가 붙고, 차례에 자리를 내준 말은 빠진다): 수를 말하는 순간마다 칩이 그 수다. 이름에 붙은 수는 구간이 시작될 때(여는 말은 그 수가 들릴 때)의 칩과 견준다
      // 세트 시간은 60초와, 세트의 끝이 구간을 자르는 시간들(90/90 전환: 50 · 51 · 55초 — 끝에서 '멈춤' · '멈춤 이 · 일'을 말한다)
      for (const sec of id === 'hip9090' ? [60, 50, 51, 55] : [60]) { const o = SC.cueOf(id, lv, sec), ws = list(o).filter(w => w.of != null), fin = SC.cueFin(o);
        for (const w of ws) {
          if (!w.count && w.num === 1 && w.n > 1) continue; // 수를 떼고 이름만 말한 구간 (차례에 자리를 내준 것)
          const t = (w.count ? w.at : w.open && w.num > 1 ? Math.max(w.of, SC.sayMs('시작, ' + w.name + C.JOIN, C.RATE)) : w.of) + 7, chip = chipAt(x, lv, fin, t, o); spoken++;
          if (!chip || chip.name !== w.name || chip.n !== heard(w)) { if (off.word.length < 4) off.word.push(`${key} ${sec}초 ${w.text}@${w.at} 칩 ${chip && chip.name} ${chip && chip.n}`); }
        } }
      // 3) 방향: 한 구간 안에서 칩의 수는 줄어들기만 하고 1에서 끝난다 (v7.1은 1에서 올라갔다)
      for (const w of wm.filter(q => !q.count && q.of >= T && q.to <= 3 * T)) {
        const seq = []; for (let t = w.of + 7; t < w.to; t += 100) { const c = chipAt(x, lv, Infinity, t, om); if (c && c.name === w.name && seq[seq.length - 1] !== c.n) seq.push(c.n); }
        const want = []; for (let k = w.n; k >= 1; k--) want.push(k);
        if (seq.join() !== want.join() && off.dir.length < 4) off.dir.push(`${key} ${w.name} ${seq.join('·')} (바라는 것 ${want.join('·')})`);
      }
      // 4) 세트의 끝(검토): 세트의 마지막 8초를 0.1초마다 — 그때까지 들은 마지막 이름의 구간 안이면 칩의 이름이 그 이름이고, 칩의 수는 그 구간이 세트 안에서 차지하는 길이로 여기서 따로 셈한 남은 초다
      //    (세트의 끝이 자르는 구간에서 칩만 구간 전체의 길이로 세면 목소리와 어긋난다: 3초 멈춤이 1.75초 만에 끝나는 세트에서 목소리는 "멈춤 이 · 일", 칩은 3 · 2)
      for (let sec = 15; sec <= 75; sec += id === 'hip9090' ? 1 : 10) { const o = SC.cueOf(id, lv, sec), end = sec * 1000, fin = SC.cueFin(o), nm = list(o).filter(w => w.of != null && !w.count);
        for (let t = Math.max(7, end - 8000 + 7); t < Math.min(end, fin); t += 100) { const w = nm.filter(q => q.of <= t).pop(); if (!w || t >= w.to || (w.num === 1 && w.n > 1)) continue;
          const len = Math.min(w.to, end) - w.of; let N = 1; while (len - N * 1000 >= C.KEEP) N++;
          const want = N - Math.min(Math.floor((t - w.of) / 1000), N - 1), chip = chipAt(x, lv, fin, t, o); ends++; if (w.to > end) cuts++;
          if (!chip || chip.name !== w.name || chip.n !== want) { if (off.end.length < 4) off.end.push(`${key} ${sec}초 ${t}ms 칩 ${chip && chip.name} ${chip && chip.n} · 바라는 것 ${w.name} ${want}`); } } }
    }
    ok(!off.every.length && samples > 5000 && matched > samples * 0.8, `템포 칩 = 목소리(0.1초마다, 모든 템포 운동 × 난이도의 두 바퀴 ${samples}곳 가운데 말하는 구간 ${matched}곳): 칩의 구간 이름과 수가 그때까지 들은 마지막 말의 것과 같다 ` + off.every.join(' / '));
    ok(!off.word.length && spoken > 1500, `템포 칩 = 목소리(실제 세트의 말 ${spoken}개): 수를 말하는 순간마다 칩이 그 수를 보여 준다 ("내리기 삼"에 내리기 3, "이"에 2, "일"에 1. 여는 말은 그 수가 들릴 때) ` + off.word.join(' / '));
    ok(!off.dir.length && easyOn === false, '템포 칩의 수는 한 구간 안에서 그 구간의 초부터 1까지 줄어들기만 한다 (칩은 지금처럼 보통 · 하드에서만 뜬다) ' + off.dir.join(' / '));
    ok(!off.end.length && ends > 20000 && cuts > 500, `템포 칩 = 목소리, 세트의 끝에서도(마지막 8초를 0.1초마다 ${ends}곳 · 그 가운데 세트의 끝이 자르는 구간 ${cuts}곳): 칩도 세트에 남는 만큼만 센다 — 0.5초 남은 멈춤은 1, 1.75초 남은 3초 멈춤은 2 · 1 ` + off.end.join(' / ')); }
  // 세트 시계가 서 있으면 세기도 서 있다가 그 자리에서 이어진다
  { const o = SC.cueOf('bridge', 'normal', 45), out = []; let at = -1;
    for (let f = 0; f < 60 * 80 && at < 45000; f++) { const stop = f >= 200 && f < 800, t2 = stop ? at : at + 1000 / 60; if (stop && SC.cueWords(o, at, t2).length) out.push('!'); out.push(...SC.cueWords(o, at, t2)); at = t2; }
    ok(JSON.stringify(out) === JSON.stringify(list(o)) && SC.cueWords(o, 5000, 5000).length === 0 && SC.cueWords(o, 5000, 4000).length === 0, '세트 시계가 10초 서 있어도(일시정지 · 단계별 보기 · 인정되지 않는 버티기): 그동안 아무 말도 없고, 다시 가면 빠진 말 없이 이어진다'); }
  // 카메라가 이끄는 반복 세트: 차례 없이 메트로놈으로, 세트 시간이 지나도 이어진다
  { const o = SC.cueOf('bridge', 'normal', 45, true), ws = SC.cueWords(o, -1, 90000), T = 7500;
    const cyc = k => ws.filter(w => w.at > k * T + 100 && w.at <= (k + 1) * T + 100).map(w => Math.round(w.at - k * T) + w.text).join('|');
    ok(o.metro && txt(SC.cueWords(o, -1, 15000)) === jn('시작, 올리기+이|일|멈춤+이|일|내리기+삼|이|일|올리기+이|일|멈춤+이|일|내리기+삼|이|일') && !ws.some(w => /번째|마지막/.test(w.text)), '카메라가 이끄는 반복 세트: 차례를 붙이지 않는다 (세지도 않은 것을 부르지 않는다) → ' + txt(SC.cueWords(o, -1, 8000)));
    ok(ws[ws.length - 1].at > 88000 && cyc(1) === cyc(5) && cyc(1) === cyc(10) && ws.filter(w => w.go).every((w, i) => w.r === i + 1 && w.name === '올리기' && (i === 0 || w.at === i * T + 375)), '메트로놈: 세트 시간(45초)이 지나도 목표를 채울 때까지 같은 박자로, 반복을 시작하는 말은 그 구간이 시작되는 때에');
    const next = SC.cueWords(o, 7300, 7300 + C.MERGE).find(w => w.go);
    ok(next && next.name === '올리기' && next.at === 7875 && !SC.cueWords(o, 5000, 5000 + C.MERGE).some(w => w.go), "인정된 횟수를 부를 때 곧(0.7초 안에) 다음 '올리기'를 말할 차례면 한마디로 묶을 수 있다: '한 번, 올리기'"); }
  // 버티기
  const hold = sec => txt(list({ tp: null, sec }));
  ok(hold(20) === '시작, 이십 초 버티기|십 초|오|사|삼|이|일' && hold(30) === '시작, 삼십 초 버티기|이십 초|십 초|오|사|삼|이|일', '버티기 20초 · 30초: ' + hold(30));
  ok(hold(45) === '시작, 사십오 초 버티기|사십 초|삼십 초|이십 초|십 초|오|사|삼|이|일' && hold(60) === '시작, 육십 초 버티기|오십 초|사십 초|삼십 초|이십 초|십 초|오|사|삼|이|일', '버티기 45초 · 60초: ' + hold(45));
  { const w = list({ tp: null, sec: 45 }); ok(w.map(x => x.at / 1000).join() === '0,5,15,25,35,40,41,42,43,44' && w[0].open && hold(15) === '시작, 십오 초 버티기|십 초|오|사|삼|이|일' && hold(12) === '시작, 십이 초 버티기|오|사|삼|이|일', '남은 시간이 10초 단위일 때와 마지막 5초(남은 5 · 4 · 3 · 2 · 1초)에. 시작하는 말과 겹치는 것(4초 안)은 건너뛴다'); }
  ok(hold(10) === '시작|오|사|삼|이|일' && hold(8) === '시작|오|사|삼|이|일' && hold(4) === '시작|삼|이|일' && SC.cueWords({ tp: null, sec: 0 }, -1, 1000).length === 0 && hold(120) === '시작|오|사|삼|이|일', '10초 이하의 짧은 버티기는 마지막 5초만: ' + hold(8));
  { const holds = Object.keys(EX).flatMap(id => SC.LEVEL_KEYS.filter(lv => !SC.exAt(id, lv).tp).map(lv => id + '@' + lv)), mv = holds.filter(k => !SC.figStays(...k.split('@')));
    ok(holds.every(k => SC.cueOf(...k.split('@'), 30).tp === null && /^시작, 삼십 초 버티기\|이십 초/.test(txt(list(SC.cueOf(...k.split('@'), 30))))) && String(mv) === 'bear@hard,singleLeg@hard' && holds.length === 24, `템포가 없는 운동 ${holds.length}가지(움직이며 버티는 변형 ${mv.join(' · ')} 포함)는 버티기로 센다`); }
  ok(Object.keys(EX).every(id => SC.LEVEL_KEYS.every(lv => { const x = SC.exAt(id, lv), o = SC.cueOf(id, lv, 40); return x.tp ? o.tp === SC.figTp(id, lv) && o.mv === x.mv && o.n === SC.repsIn(id, lv, 40) : o.tp === null; })), '템포는 그림의 박자(SC.figTp. 이지도), 구간 이름은 템포 칩의 것, 목표 횟수는 화면 글의 것 그대로');
  // 세트 앞뒤와 말하지 않는 때
  ok(['prep', 'switch', 'rest'].every(p => [5, 4, 3, 2, 1, 0].map(l => SC.cueTick(p, l)).join() === ',,삼,이,일,') && SC.cueTick('work', 3) === '' && SC.cueTick('rate', 2) === '' && SC.cueTick('prep', 30) === '', "준비 · 반대쪽 준비 · 휴식의 마지막 3초: '삼, 이, 일'");
  // 안내에 가려 구간 이름을 못 들려줬을 때: 말할 수 있게 되자마자(다음 이름까지 1초 넘게 남았으면), 늦어도 다음 세는 말 자리에 이름을 들려준다
  { const o = SC.cueOf('bridge', 'normal', 45), ws = list(o), low = ws.find(w => w.name === '내리기' && !w.count), c2 = ws.find(w => w.count === 2 && w.of === low.of), c1 = ws.find(w => w.count === 1 && w.of === low.of), go2 = ws.find(w => w.r === 2 && w.go), say = SC.sayMs('내리기' + C.JOIN, C.RATE);
    ok(low.text === jn('내리기+삼') && c2.at === low.of + 1000 && c1.at === low.of + 2000 && SC.cueText(c2, low.of) === '이' && SC.cueText(c2, null) === jn('내리기+이') && SC.cueText(c2, 123) === jn('내리기+이') && SC.cueText(c1, low.of) === '일' && SC.cueText(c1, null) === '내리기' && SC.cueText(low, null) === jn('내리기+삼') && SC.cueText(go2, null) === jn('두 번째, 올리기+이') && SC.cueText(null, 1) === '', "세는 말 자리: 그 구간의 이름을 들려준 뒤면 수만('이'), 못 들려줬으면 이름과 그 자리의 남은 초('내리기 이'. 1초 남은 자리면 이름만)");
    ok(SC.cueCatch(low, null, low.of + 300, low.of + 3000) === jn('내리기+삼') && SC.cueCatch(low, low.of, low.of + 300, low.of + 3000) === '' && SC.cueCatch(low, null, low.of + 2100, low.of + 3000) === '' && SC.cueCatch(low, null, low.of + 2000, low.of + 3000) === '내리기' && SC.cueCatch(low, null, low.of + 300, null) === jn('내리기+삼'), '따라잡기: 이름을 못 들려준 구간은 바로 들려준다(이름과 남은 초). 다음 구간 이름까지 1초가 안 남았으면 그것을 기다린다');
    ok(SC.cueCatch(low, null, low.of + 999 - say, null) === jn('내리기+삼') && SC.cueCatch(low, null, low.of + 1000 - say, null) === jn('내리기+이') && SC.cueCatch(low, null, low.of + 500, null) === jn('내리기+이') && SC.cueNow(low, low.of + 500) === 2 && SC.cueCatch(low, null, low.of + 1999 - say, null) === jn('내리기+이') && SC.cueCatch(low, null, low.of + 2000 - say, null) === '내리기' && SC.cueNow(low, low.of + 2000 - say) === 1,
      `따라잡기의 수는 그 수가 들릴 때의 남은 초다: 3초 구간이 0.5초 지났을 때 말하기 시작하면 이름(${say}ms)을 말하는 사이 1초를 넘긴다 → '내리기 이'(그때 '삼'은 이미 지나간 수다). 1초 남짓 남았을 때 들릴 것이면 이름만`);
    ok(SC.cueCatch(go2, null, go2.at + 10, go2.of + 2000) === '' && SC.cueCatch(go2, null, go2.of, go2.of + 2000) === jn('올리기+이') && SC.cueCatch(null, null, 0, null) === '' && SC.cueCatch(c1, low.of, c1.at, c1.at + 1500) === '' && SC.cueCatch(c1, null, c1.at, c1.at + 1500) === '내리기' && SC.cueCatch(c2, null, c2.at, null) === jn('내리기+이'), '따라잡기: 아직 시작되지 않은 구간(차례를 미리 말하는 중)은 기다린다. 차례 없이 이름과 남은 초만 들려준다');
    ok(ws.every(w => (w.open && !w.go) || w.fin ? w.of == null : w.of != null && w.name && w.n >= 1 && (w.count ? w.count < w.n && w.at === w.of + (w.n - w.count) * 1000 : w.at <= w.of && w.num >= 1 && w.num <= w.n)), '시간표의 말마다 그 말이 속한 구간(시작 시각 · 이름 · 몇 초로 세는지)과 그 말이 들려주는 수가 적혀 있다');
    ok(ws.filter(w => w.of != null).every(w => w.to > w.of) && c1.to === low.to && low.to === low.of + 3000 && SC.cueCatch(low, null, low.to - 900, null) === '내리기' && SC.cueCatch(low, null, low.to - 700, null) === '' && SC.cueCatch(c1, null, low.to - 300, null) === '' && SC.cueCatch(low, null, low.to + 20, null) === '' && SC.cueCatch({ name: '멈춤', of: 1000 }, null, 99000, null) === '멈춤',
      '따라잡기: 그 구간이 0.8초도 안 남았거나 이미 끝났으면 이름을 말하지 않는다 (끝난 구간의 이름이 뒤늦게 들리지 않게). 세는 말에도 구간의 끝이 적혀 있다'); }
  // 시간표의 말을 실제로 말하게 된 때의 글자 (SC.cueSay · 검토): 구간 이름은 앞말이나 안내 뒤에서 0.7초까지 기다렸다 말한다. 제때 말하면 시간표의 글자 그대로이고, 늦게 말하게 된 이름은 수를 그때의 남은 초로 줄인다
  //   (검토: 0.69초 늦게 나온 "내리기 삼"의 '삼'이 3초 구간의 1.35초째에 들렸다 — 칩은 2. 수만 말할 자리에서 0.66초 늦게 나온 "내리기 이"의 '이'는 0.68초 남았을 때 들렸다)
  { const o = SC.cueOf('bridge', 'normal', 45), ws = list(o), low = ws.find(w => w.name === '내리기' && !w.count), c2 = ws.find(w => w.count === 2 && w.of === low.of), c1 = ws.find(w => w.count === 1 && w.of === low.of), go2 = ws.find(w => w.r === 2 && w.go);
    const say = (w, heard, late, next) => SC.cueSay(w, heard, w.at + late, next === undefined ? null : next), d = SC.sayMs('내리기' + C.JOIN, C.RATE), lead = SC.sayMs('두 번째, 올리기' + C.JOIN, C.RATE), fin = ws.find(w => w.fin) || { at: 5000, text: C.FIN, fin: true };
    ok(say(low, null, 0).text === jn('내리기+삼') && say(low, null, 0).num === 3 && say(low, null, 999 - d).text === jn('내리기+삼') && say(low, null, 1000 - d).text === jn('내리기+이') && say(low, null, 690).text === jn('내리기+이') && say(low, null, 690).num === 2 && say(low, null, 1999 - d).num === 2 && say(low, null, 2000 - d).text === '내리기' && say(low, null, 2000 - d).num === 1 && say(low, low.of, 690).text === jn('내리기+이') && say(low, null, 2900).text === '내리기',
      `말하게 된 때의 글자 — 구간 이름("내리기 삼" · 3초 구간 · 이름을 말하는 데 ${d}ms): ${999 - d}ms까지 늦어도 "내리기 삼"(수가 첫 1초 안에 들린다), 그 뒤로는 "내리기 이"(0.69초 늦게 나오면 '이'가 2초 남았을 때 들린다), ${2000 - d}ms부터는 이름만. 이름은 늦어도 버리지 않는다`);
    ok(go2.text === jn('두 번째, 올리기+이') && say(go2, null, 0).text === go2.text && say(go2, null, go2.of + 999 - lead - go2.at).text === go2.text && say(go2, null, go2.of + 1000 - lead - go2.at).text === '두 번째, 올리기' && say(go2, null, go2.of + 1000 - lead - go2.at).num === 1 && go2.of + 1000 - lead - go2.at > 400 && go2.of + 1000 - lead - go2.at < 600 && say(fin, null, 600).text === C.FIN && SC.cueSay(null, null, 0, null).text === '',
      `말하게 된 때의 글자 — 차례를 붙인 이름("두 번째, 올리기 이" · 수는 말하기 시작한 ${lead}ms 뒤에 들린다): ${go2.of + 999 - lead - go2.at}ms까지 늦어도 그대로, 더 늦으면 "두 번째, 올리기"(수가 들릴 때는 2초 구간이 1초 넘게 갔다). "여기까지"는 그대로`);
    ok(say(c2, low.of, 0).text === '이' && say(c2, low.of, 250).text === '이' && say(c2, low.of, 250).num === 2 && say(c2, null, 0).text === jn('내리기+이') && say(c2, null, 0).num === 2 && say(c1, null, 0).text === '내리기' && say(c1, null, 0).num === 1 && say(c2, null, 300).text === jn('내리기+이') && say(c2, null, 1000 - d).text === '내리기'
      && say(c2, null, 500).text === '내리기' && say(c2, null, 500).num === 1 && say(c2, null, 500, c2.at + 500 + 900).text === '' && say(c2, null, 500, c2.at + 500 + 1000).text === '내리기' && say(c1, null, 500).text === '' && say(c1, null, 500).num === 0 && say(c1, null, 200).text === '내리기' && say(c1, null, 301).text === '',
      "말하게 된 때의 글자 — 수만 말할 자리: 그 구간의 이름을 들려준 뒤면 수만('이'). 못 들려줬으면 이름과 그때의 남은 초(제때면 '내리기 이', 0.5초 늦으면 수가 들릴 때 1초 남짓 남는다: '내리기'). 0.3초를 넘겨 말하게 됐으면 따라잡기와 같다 — 그 구간이 0.8초도 안 남았거나 다음 이름이 1초 안이면 말하지 않는다(끝나 가는 구간의 이름이 다음 이름을 밀어내지 않게)");
    // 모든 템포 운동 × 난이도(40초 세트 · 카메라가 이끄는 메트로놈도): 제때(그림 세 장 = 0.05초까지 늦어도) 말하면 시간표의 글자 그대로다. 0.7초까지 0.05초씩 늦춰 보면 — 이름은 빠지지 않고,
    // 글자에 수가 있으면 그 수는 그것이 들리는 순간의 남은 초다(여기서 따로 셈한다: 구간이 세트 안에서 차지하는 길이로 센 N에서, 수가 들릴 때까지 지난 초를 뺀 것)
    // '제때 말하면 그대로'는 세트가 79초까지일 때의 말이다(검토): 80초부터의 스플릿 스쿼트 이지는 15번째 반복부터 시간표가 차례말을 늦게 시작해, 적힌 "열다섯 번째, 내려가기 삼"이 말로는 '이'가 된다(들리는 순간의 남은 초: 말이 맞다). 루틴의 한 세트는 75초까지다(SEC_MAX)
    const off = { same: [], name: [], num: [] }; let words = 0, cuts = 0;
    for (const id in EX) for (const lv of SC.LEVEL_KEYS) { if (!SC.exAt(id, lv).tp) continue;
      for (const metro of [false, true]) { const o2 = SC.cueOf(id, lv, id === 'hip9090' ? 50 : 40, metro), end = metro ? Infinity : o2.sec * 1000;
        for (const w of SC.cueWords(o2, 0, metro ? 30000 : end)) { if (w.of == null) continue; words++;
          for (const late of [0, 16, 50]) { const t = SC.cueSay(w, w.count ? null : w.of, w.at + late, null).text, t2 = SC.cueSay(w, w.of, w.at + late, null).text;
            if (t !== SC.cueText(w, null) || t2 !== w.text) { if (off.same.length < 4) off.same.push(`${id}@${lv} ${w.text}@${w.at} +${late} → ${t} / ${t2}`); } }
          const len = Math.min(w.to, end) - w.of; let N = 1; while (len - N * 1000 >= C.KEEP) N++;
          for (let late = 0; late <= C.NLATE; late += 50) { const at = w.at + late, r = SC.cueSay(w, null, at, null), k = SINO9.findIndex(x => r.text.endsWith(C.JOIN + x)) + 2;
            if (!w.count && !r.text.includes(w.name)) { if (off.name.length < 4) off.name.push(`${id}@${lv} ${w.text} +${late} → "${r.text}"`); }
            if (k < 2) { if (r.num > 1) off.num.push(`${id}@${lv} ${w.text} +${late}: 수 ${r.num}인데 글자에 없음`); continue; }
            const heardAt = at + SC.sayMs(r.text.slice(0, r.text.length - SC.sinoKo(k).length), C.RATE), left = N - Math.min(Math.max(0, Math.floor((heardAt - w.of) / 1000)), N - 1); cuts += late > 0 && k < (w.count || w.num) ? 1 : 0;
            if (k !== left || r.num !== k) { if (off.num.length < 4) off.num.push(`${id}@${lv} ${w.text}@${w.at} +${late} → "${r.text}" 들릴 때 남은 초 ${left}`); } } } } }
    ok(!off.same.length && !off.name.length && !off.num.length && words > 3000 && cuts > 3000, `말하게 된 때의 글자 — 모든 템포 운동 × 난이도(40초 세트 · 좌우로 넘기는 동작은 50초)의 말 ${words}개: 제때 말하면 시간표의 글자 그대로. 0.7초까지 늦춰 보아도 이름은 빠지지 않고, 붙인 수는 언제나 그 수가 들리는 순간의 남은 초다(늦어져 수를 줄인 곳 ${cuts}곳) ` + off.same.concat(off.name, off.num).join(' / ')); }
  // 세트를 여는 말: 운동 소개가 끝나기를 기다리느라 늦게 말하게 되면 그때의 구간 이름으로
  { const o = SC.cueOf('bridge', 'normal', 45), t = at => SC.cueOpenAt(o, at).text, h = SC.cueOf('plank', 'normal', 30), e = SC.cueOf('bridge', 'easy', 40);
    ok(t(0) === jn('시작, 올리기+이') && t(200) === jn('시작, 올리기+이') && t(250) === '시작, 올리기' && SC.cueOpenAt(o, 250).num === 1 && SC.cueOpenAt(o, 250).of === 375 && SC.cueOpenAt(o, 0).of === 375 && SC.cueOpenAt(o, 0).num === 2 && t(600) === '시작, 올리기' && t(1200) === '시작, 올리기' && SC.cueOpenAt(o, 1200).num === 1 && t(1700) === '시작' && t(2400) === '시작, 멈춤' && SC.cueOpenAt(o, 2400).of === 2375 && t(3700) === '시작' && t(4500) === jn('시작, 내리기+이') && SC.cueOpenAt(o, 4500).num === 2 && SC.cueOpenAt(o, 4500).n === 3 && SC.cueOpenAt(o, 4500).to === 7375 && t(4376) === jn('시작, 내리기+이') && [...Array(160)].every((x, i) => !/삼$/.test(t(301 + i * 50))),
      `여는 말(브릿지 보통): 붙이는 수는 그 수가 들릴 때의 남은 초 — 제때 '${t(0)}' · 0.25초 늦게('바로 시작'으로 소개를 끊은 뒤) '${t(250)}'(수가 들릴 때는 1초 남짓: 이름만. '일'은 제 자리에서 센다) · 0.6초 · 1.2초 '${t(1200)}' · 1.7초 '${t(1700)}'(올리기가 0.8초도 안 남음) · 2.4초 '${t(2400)}' · 4.5초 '${t(4500)}'(3초 구간이지만 '시작, 내리기'를 말하는 데 1.2초가 걸린다: 수가 들릴 때는 2초 남았다 → 늦은 여는 말이 '삼'을 말하는 일은 없다)`);
    { const sq = SC.cueOf('splitSquat', 'normal', 40), q = at => SC.cueOpenAt(sq, at);
      ok(q(0).text === jn('시작, 내려가기+삼') && q(0).num === 3 && q(260).text === jn('시작, 내려가기+이') && q(260).num === 2 && q(260).n === 3 && SC.cueOpenAt(SC.cueOf('reverseCrunch', 'easy', 40), 250).text === '시작, 올리기', `긴 이름으로 여는 세트(스플릿 스쿼트 보통 3초 내려가기): 제때면 '${q(0).text}', 0.26초 늦으면 '${q(260).text}' — '시작, 내려가기'를 말하는 사이 1초를 넘긴다(전에는 그 뒤의 수가 여는 말에 밀려 버려졌다)`); }
    ok(SC.cueOpenAt(h, 0).text === '시작, 삼십 초 버티기' && SC.cueOpenAt(h, 2500).text === '시작, 삼십 초 버티기' && SC.cueOpenAt(h, 3500).text === '시작' && SC.cueOpenAt(h, 0).of === null && SC.cueOpenAt(e, 0).text === '시작' && SC.cueOpenAt(e, 500).text === '시작' && SC.cueOpenAt(e, 1000).text === '시작, 올리기' && SC.cueOpenAt({ tp: null, sec: 0 }, 0).text === '', '여는 말: 버티기는 3초까지 그대로, 그림이 쉬고 시작하는 템포(이지)는 첫 구간이 시작된 뒤에만 이름을 붙인다'); }
  const on = (phase, paused, left) => SC.cueOn({ phase, paused, left });
  ok(on('work', false, 30) && on('rest', false, 3) && on('switch', false, 2) && on('prep', false, 3) && on('prep', false, SC.T.PREP) && !on('prep', false, SC.T.PREP + 1) && !on('prep', false, SC.T.PREP_FIRST) && !on('work', true, 30) && !on('rest', true, 3) && !on('rate', false, 3) && !on('done', false, 0), '말하지 않는 때: 멈춰 있을 때(일시정지 · 단계별 보기) · 체감을 고를 때 · 끝난 뒤 · 새 동작을 익히는 시간');
}

// (v7.3) 목소리 목록의 견본. 아이폰 사파리가 내준다고 알려진 모양이다(웹의 보고를 옮긴 것. 실제 기기에서 읽은 목록이 아니다): 한국어는 옛 방식 합성음(Eloquence) 여덟 가지뿐이거나 거기에 Yuna가 섞여 있고, 모든 목소리가 default로 적혀 있다
const ELO = ['Eddy', 'Flo', 'Grandma', 'Grandpa', 'Reed', 'Rocko', 'Sandy', 'Shelley'].map(n => ({ name: `${n} (한국어(대한민국))`, lang: 'ko-KR', voiceURI: 'com.apple.eloquence.ko-KR.' + n, localService: true, default: true }));
const YUNA = { name: 'Yuna', lang: 'ko-KR', voiceURI: 'com.apple.voice.compact.ko-KR.Yuna', localService: true, default: true };
const EN = [{ name: 'Samantha', lang: 'en-US', voiceURI: 'com.apple.voice.compact.en-US.Samantha', localService: true, default: true }, { name: 'Eddy (영어(미국))', lang: 'en-US', voiceURI: 'com.apple.eloquence.en-US.Eddy', localService: true, default: true }, { name: 'Kyoko', lang: 'ja-JP', voiceURI: 'com.apple.voice.compact.ja-JP.Kyoko', localService: true, default: true }];
const EDDY = ELO[0].name; // 목록의 첫 한국어 목소리(기계음)
// 33) v7.1 말하기(app.js의 Voice): 안내와 세기, 우선순위 둘. 브라우저 없이, app.js에서 그 부분만 떼어 가짜 말하기 · 가짜 시계로 돌린다
{
  const app = require('fs').readFileSync(D + '/app.js', 'utf8'), a = app.indexOf('const Voice = (() => {'), b = app.indexOf('\n})();', a);
  ok(a > 0 && b > a, 'app.js에 Voice가 있다');
  // 가짜 시계와 타이머
  const mk = (o = {}) => {
    let now = 1000, seq = 0; const timers = [], log = [], S = { voice: o.voice !== false, vox: o.vox || '' };
    const st = (fn, ms) => { const id = ++seq; timers.push({ id, at: now + Math.max(0, ms || 0), fn }); return id; }, ct = id => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); };
    const run = ms => { const end = now + ms; for (;;) { timers.sort((x, y) => x.at - y.at || x.id - y.id); const t = timers[0]; if (!t || t.at > end) break; timers.shift(); now = t.at; t.fn(); } now = end; };
    // 가짜 말하기: 말마다 길이(dur)가 있고 줄을 선다. events = 끝났다는 신호를 주는가
    //   (v7.3) voices 목소리 목록(setVoices로 바꾸면 voiceschanged를 알린다) / mute 목소리를 정하지 않은 말(언어만)을 이 기기가 어떻게 하는가:
    //     'drop' 아무 일도 없다 · 'stuck' 받아 놓고 영영 시작하지 않는다(그 뒤의 말도 줄에 선다. cancel이 풀어 준다) · 'error' 소리 없이 오류 신호만 준다. 어느 것이든 소리는 나지 않는다
    //     code 그 오류의 종류(없으면 synthesis-failed. 'none' = 아무것도 싣지 않은 신호) / muteAt(n) 언어만 준 말 가운데 n번째(0부터)가 그런가(없으면 모두) / cold 이 기기의 첫 말은 이만큼(ms) 늦게 시작한다(목소리를 불러오는 시간)
    let q = [], cur = null, voices = o.voices || [], warm = false, bares = 0; const heard = {}, flags = { paused: false };
    const dur = u => (o.dur ? o.dur(u.text) : 200 + 150 * u.text.replace(/[^가-힣]/g, '').length) / (u.rate || 1);
    const next = () => { if (cur || !q.length) return; cur = q.shift(); const u = cur; if (u.e.dead) return;
      const begin = () => { if (cur !== u) return; u.e.start = now; if (o.starts && o.events !== false && u.onstart) u.onstart({}); st(() => { if (cur !== u) return; u.e.end = now; cur = null; if (o.events !== false && u.onend) u.onend({}); next(); }, dur(u)); };
      if (o.cold && !warm) { warm = true; st(begin, o.cold); } else begin(); };
    const synth = { speak(u) { if (o.throws) throw new Error('x'); const dead = !!o.mute && !u.voice && (!o.muteAt || !!o.muteAt(bares++)); u.e = { t: now, text: u.text, rate: u.rate, lang: u.lang, voice: u.voice && u.voice.name, start: null, end: null, dead }; log.push(u.e);
        if (dead && o.mute === 'drop') return; if (dead && o.mute === 'error') { st(() => { if (!u.onerror) return; if (o.code === 'none') u.onerror(); else u.onerror({ error: 'code' in o ? o.code : 'synthesis-failed' }); }, 20); return; } q.push(u); next(); },
      cancel() { log.push({ t: now, cancel: true }); const was = cur; q = []; if (cur) { cur.e.cut = true; cur = null; if (o.events !== false && was.onerror && !was.e.dead) was.onerror({ error: 'interrupted' }); } },
      resume() {}, getVoices: () => voices, addEventListener(t, f) { (heard[t] = heard[t] || []).push(f); }, get paused() { return flags.paused; } };
    const setVoices = (l, tell = true) => { voices = l; if (tell) (heard.voiceschanged || []).forEach(f => f({})); };
    const win = { speechSynthesis: o.none ? undefined : synth, SpeechSynthesisUtterance: o.none ? undefined : function (t) { this.text = t; this.rate = 1; } };
    const V = new Function('S', 'SC', 'window', 'performance', 'setTimeout', 'clearTimeout', 'SpeechSynthesisUtterance', app.slice(a, b + 6) + '\nreturn Voice;')(S, SC, win, { now: () => now }, st, ct, win.SpeechSynthesisUtterance);
    V.init();
    return { V, S, run, log, setVoices, flags, said: () => log.filter(e => !e.cancel).map(e => e.text), cancels: () => log.filter(e => e.cancel).length, at: text => { const e = log.find(x => x.text === text); return e ? e.start - 1000 : null; }, now: () => now - 1000 };
  };
  // 안내는 비어 있으면 그 자리에서 바로 말한다 (누르는 동작 안에서 말하기가 열린다)
  { const m = mk(); m.V.say('운동 시작'); ok(m.log.length === 1 && m.log[0].t === 1000 && m.log[0].lang === 'ko-KR' && m.log[0].rate === 1 && m.cancels() === 0, '안내: 비어 있으면 미루지 않고 그 자리에서 말한다 (cancel 없이, ko-KR, 보통 속도)'); }
  // 세는 말: 속도 1.1, 안내가 말하는 중이면 버린다(나중에도 말하지 않는다 · 안내를 끊지 않는다)
  { const m = mk(); m.V.say('휴식. 다음 이 세트'); m.run(300); const r1 = m.V.count('삼'), r2 = m.V.count('이'); m.run(5000); const r3 = m.V.count('일'); m.run(1000);
    ok(r1 === false && r2 === false && r3 === true && String(m.said()) === '휴식. 다음 이 세트,일' && m.cancels() === 0 && m.log[1].rate === SC.CUE.RATE, '세는 말은 안내가 말하는 중이면 버린다: 쌓아 두었다가 뒤늦게 말하지 않고, 안내를 끊지 않는다(cancel 0번)'); }
  // 말을 함수로 주면 실제로 말하게 된 때에 정한다 (기다리다 늦어진 '시작'에 그때의 구간 이름을 붙이려고). 빈 글자면 말하지 않는다
  { const m = mk({ dur: t => (/소개/.test(t) ? 1500 : 300) }); let n = 0; m.V.say('두 번째, 글루트 브릿지 소개'); m.run(500); m.V.say(() => '시작 ' + m.now(), 1.1, 2500); m.V.count('삼'); m.run(3000); m.V.say(() => { n++; return ''; }); const r = m.V.count('이'); m.run(500);
    ok(m.cancels() === 0 && !m.log[0].cut && m.said()[1] === '시작 1500' && n === 1 && r === true && String(m.said().slice(2)) === '이', `운동 소개가 2.5초 안에 끝나면 끊지 않고 그 뒤에 말한다 (${m.said()[1]}ms), 말은 그때 정한다`); }
  { const m = mk({ dur: t => (/소개/.test(t) ? 9000 : 300) }); m.V.say('삼십 분 보통 루틴 시작. 첫 번째, 글루트 브릿지 소개'); m.run(500); m.V.say(() => '시작', 1.1, 2500); m.run(4000); ok(m.cancels() === 1 && m.log[0].cut && m.at('시작') >= 3250 && m.at('시작') <= 3300, '그보다 길게 남았으면 2.5초 뒤에 끊고 말한다'); }
  // 세는 말이 말하는 중에 안내가 오면: 끊지 않고 그 말이 끝나자마자
  { const m = mk(); m.V.count('올리기'); m.run(100); m.V.say('휴식'); const queued = m.log.length; m.run(2000);
    ok(queued === 1 && String(m.said()) === '올리기,휴식' && m.cancels() === 0 && m.at('휴식') >= 500 && m.at('휴식') <= 800, `안내가 오면 말하던 세는 말은 끝까지 하고(cancel 없이) 바로 안내: ${m.at('휴식')}ms 뒤`); }
  // 안내가 안내를 끊는다: cancel 한 번, 그 뒤 0.25초는 말하지 않는다
  { const m = mk(); m.V.say('첫 번째, 글루트 브릿지. 여섯 회'); m.run(1000); m.V.say('시작'); const n = m.said().length; m.run(2000);
    ok(n === 1 && m.cancels() === 1 && String(m.said()) === '첫 번째, 글루트 브릿지. 여섯 회,시작' && m.log[0].cut && m.at('시작') >= 1250 && m.at('시작') <= 1300, `새 안내는 말하던 안내를 끊는다(지금까지처럼). cancel 바로 뒤에는 말하지 않고 0.25초 뒤에: ${m.at('시작')}ms`); }
  { const m = mk(); m.V.say('가'); m.run(100); m.V.say('나'); m.V.say('다'); m.V.count('이'); m.run(3000); ok(String(m.said()) === '가,다' && m.cancels() === 1, '기다리는 안내는 하나뿐: 새것이 앞의 것을 대신하고, 그동안의 세는 말은 버려진다'); }
  // 잠깐 기다려 주는 안내(grace): 말하던 안내가 그 안에 끝나면 끊지 않고 이어서, 안 끝나면 그때 끊는다
  { const m = mk({ dur: t => (t === '인식됐어요' ? 900 : t === '긴 소개' ? 5000 : 300) }); m.V.say('인식됐어요'); m.run(700); m.V.say('삼', 1.1, 400); m.run(2000);
    const m2 = mk({ dur: t => (t === '인식됐어요' ? 900 : t === '긴 소개' ? 5000 : 300) }); m2.V.say('긴 소개'); m2.run(700); m2.V.say('삼', 1.1, 400); m2.run(2000);
    ok(m.cancels() === 0 && String(m.said()) === '인식됐어요,삼' && m.at('삼') >= 800 && m.at('삼') <= 950 && !m.log[0].cut && m2.cancels() === 1 && m2.log[0].cut && m2.at('삼') >= 700 + 400 + 250 && m2.at('삼') <= 700 + 400 + 300, `곧 끝날 안내는 끝까지 듣고(끊지 않음) ${m.at('삼')}ms에, 길게 남은 안내는 0.4초 뒤에 끊고 ${m2.at('삼')}ms에`); }
  // 세는 말끼리: 앞의 말이 0.3초 안에 끝나면 이어서, 아니면 버린다. 이미 0.3초 넘게 늦은 말은 버린다
  { const m = mk({ dur: t => (t === '긴말' ? 800 : 300) }); m.V.count('이'); m.run(150); const r = m.V.count('일'); m.run(1000);
    ok(r === true && String(m.said()) === '이,일' && m.at('일') >= 250 && m.at('일') <= 300, `앞의 세는 말이 곧 끝나면(0.3초 안) 그 뒤에 이어서 말한다: ${m.at('일')}ms`); }
  { const m = mk({ dur: t => (t === '긴말' ? 800 : 300) }); m.V.count('긴말'); m.run(100); m.V.count('일'); m.run(2000); ok(String(m.said()) === '긴말' && m.cancels() === 0, '앞의 세는 말이 0.3초 넘게 더 걸리면 버린다 (늦게 말하지 않는다 · 끊지도 않는다)'); }
  { const m = mk(); const r1 = m.V.count('이', 301), r2 = m.V.count('일', 299); m.run(1000); ok(r1 === false && r2 === true && String(m.said()) === '일', '0.3초 넘게 늦은 세는 말은 버린다'); }
  { const m = mk({ dur: () => 300 }); m.V.count('가'); m.run(50); m.V.count('나'); m.V.count('다'); m.run(1000); ok(String(m.said()) === '가,다', '기다리는 세는 말도 하나뿐 (줄을 세우지 않는다)'); }
  { const m = mk({ dur: () => 600 }); m.V.count('올리기'); m.run(100); const r = m.V.count('한 번', 0, 700); m.run(2000); ok(r && String(m.said()) === '올리기,한 번', '인정된 횟수는 조금 늦어도(0.7초까지) 말한다'); }
  // 세는 말의 글자를 함수로 주면 실제로 말하게 된 때에 정한다 (검토: 안내나 앞말 뒤에서 0.7초까지 기다렸다 나오는 구간 이름이, 기다리기 전에 정한 수를 그대로 말했다)
  //   비어 있으면 그 자리에서 묻고 말한다 · 앞말 뒤에서 기다리면 그 말이 끝난 때에 묻는다 · 그때 빈 글자를 돌려주면 말하지 않는다(버려졌다고 알린다) · 너무 늦어 버릴 말은 묻지도 않는다
  { const m = mk({ dur: t => (t === '긴 이름' ? 660 : 330) }), f = [], at = () => Math.round(m.now()); let n = 0;
    const r0 = m.V.count(() => { n++; return '바로 ' + at(); }, 0, 700, x => f.push('a' + x)); m.run(1000);
    m.V.count('긴 이름'); m.run(100); const r1 = m.V.count(() => { n++; return '뒤에 ' + at(); }, 0, 700, x => f.push('b' + x)), n1 = n, f1 = f.join(); m.run(1000);
    m.V.count('긴 이름'); m.run(100); const r2 = m.V.count(() => { n++; return ''; }, 0, 700, x => f.push('c' + x)); m.run(1000);
    const r3 = m.V.count(() => { n++; return ''; }, 0, 700, x => f.push('d' + x));
    m.V.count('긴 이름'); m.run(100); const r4 = m.V.count(() => { n++; return '늦음'; }, 0, 300, x => f.push('e' + x)); m.run(1000);
    ok(r0 === true && r1 === true && n1 === 1 && f1 === 'atrue' && r2 === true && r3 === false && r4 === true && n === 4 && f.join() === 'atrue,btrue,cfalse,efalse' && m.said().join('|') === '바로 0|긴 이름|뒤에 1600|긴 이름|긴 이름' && m.cancels() === 0,
      `세는 말의 글자를 함수로: 비어 있으면 그 자리에서('바로 0'), 앞말(0.6초) 뒤에서 기다린 말은 그 말이 끝난 때의 글자로('${m.said()[2]}': 0.5초 뒤). 그때 빈 글자면 말하지 않고 버려졌다고 알린다. 0.3초 넘게 기다리게 된 수는 묻지도 않고 버린다`); }
  { const d = t => (t === '인식됐어요' ? 900 : t === '긴 운동 소개 문장' ? 5000 : 300);
    const m = mk({ dur: d }); m.V.say('인식됐어요'); m.run(500); const r = m.V.count('삼', 0, 600); m.run(2000);
    const m2 = mk({ dur: d }); m2.V.say('긴 운동 소개 문장'); m2.run(500); const r2 = m2.V.count('삼', 0, 600); m2.run(6000);
    const m3 = mk({ dur: d }); m3.V.say('인식됐어요'); m3.run(500); m3.V.count('삼', 0, 600); m3.V.say('무릎을 세워요'); m3.run(3000);
    ok(r && String(m.said()) === '인식됐어요,삼' && m.cancels() === 0 && !m.log[0].cut && m.at('삼') >= 900 && m.at('삼') <= 960 && r2 && String(m2.said()) === '긴 운동 소개 문장' && m2.cancels() === 0 && !m3.said().includes('삼'), `조금 늦어도 되는 세는 말(인식된 순간의 '삼')은 곧 끝나는 안내 뒤에 이어 말하고(${m.at('삼')}ms), 길게 남은 안내는 끊지 않고 그 말을 버린다`); }
  // 끝났다는 신호가 오지 않는 기기(사파리): 어림한 길이로 '말하는 중'을 센다 → 1초마다의 세는 말이 하나도 빠지지 않고, 안내 뒤에도 다시 센다
  { const m = mk({ events: false }); const got = []; for (const w of [jn('올리기+이'), '일', jn('멈춤+이'), '일', jn('내리기+삼'), '이', '일']) { got.push(m.V.count(w)); m.run(1000); }
    ok(got.every(Boolean) && m.said().length === 7 && m.log.every((e, i) => e.start === 1000 + i * 1000), "끝 신호가 없어도 1초마다의 세는 말('올리기 이 · 일 · 멈춤 이 · 일 · 내리기 삼 · 이 · 일')이 모두 제때 나간다");
    { const m5 = mk({ events: false }), a = m5.V.count(jn('돌아오기+이')); m5.run(1000); const b = m5.V.count('일'); m5.run(1000); const late = m5.log[1] ? m5.log[1].start - 2000 : null;
      ok(a && b && m5.said().length === 2 && late >= 0 && late <= SC.CUE.LATE - 100, `끝 신호가 없는 기기에서 가장 긴 이름과 수('돌아오기 이': 어림 ${SC.sayMs(jn('돌아오기+이'), SC.CUE.RATE)}ms + 0.15초) 바로 뒤의 '일'도 버려지지 않는다: ${late}ms 늦게 나간다 (0.3초를 넘으면 버려진다 — 이음말을 길게 바꿀 때 볼 곳)`); }
    m.V.say('십 초 남았어요'); m.run(200); const d = m.V.count('이'); m.run(SC.sayMs('십 초 남았어요', 1) * 1.3 + 700); const e = m.V.count('일'); m.run(500);
    ok(d === false && e === true && m.cancels() === 0, '끝 신호가 없어도 안내가 끝났을 만큼(어림의 1.3배 + 0.7초) 지나면 다시 센다'); }
  { const m = mk({ events: false, dur: () => 5000 }); m.V.count('이'); m.run(1000); m.V.count('일'); m.run(100); ok(m.said().length === 2 && m.cancels() === 0, '어림보다 길게 말하는 목소리여도 끊지 않는다 (다음 말은 그 뒤에 이어진다)'); }
  // 멈춤
  { const m = mk(); m.V.say('긴 안내 문장입니다'); m.run(100); m.V.say('다음 안내'); m.V.count('삼'); m.V.stop(); m.run(3000); const n = m.said().length; m.V.count('이'); m.run(200); m.V.stop(); const t = m.now(); m.V.count('일'); m.run(100); const n2 = m.said().length; m.run(900);
    ok(n === 1 && m.log[0].cut && n2 === 2 && String(m.said()) === '긴 안내 문장입니다,이,일' && m.at('일') - t >= 250 && m.at('일') - t <= 300, `멈추면(일시정지 · 나가기 · 가려짐) 하던 말을 끊고 기다리던 안내도 버린다. 그 뒤 0.25초는 말하지 않는다: ${m.at('일') - t}ms 뒤`); }
  { const m = mk(); m.V.stop(); m.V.stop(); ok(m.cancels() === 0, '한 번도 말하지 않았으면 cancel도 부르지 않는다'); }
  // 꺼짐 · 말하기 기능 없음 · 오류
  { const m = mk({ voice: false }); m.V.say('가'); const r = m.V.count('이'); m.V.stop(); m.run(1000); ok(m.log.length === 0 && r === false, '음성 안내가 꺼져 있으면 아무것도 하지 않는다'); m.S.voice = true; m.V.say('켰어요'); ok(m.said().length === 1, '켜면 바로 말한다'); }
  { let threw = false, r; try { const m = mk({ none: true }); m.V.say('가'); r = m.V.count('이'); m.V.stop(); m.run(1000); } catch (e) { threw = true; } ok(!threw && r === false, '말하기 기능이 없는 브라우저: 아무 일도 없다 (오류 없음)'); }
  { let threw = false, m; try { m = mk({ throws: true }); m.V.say('가'); m.V.count('이'); m.run(5000); m.V.count('일'); m.V.stop(); } catch (e) { threw = true; } ok(!threw, 'speak가 오류를 내도 밖으로 새지 않는다'); }
  // 목소리: 한국어가 목록에 있으면 그것으로(ko-KR · ko_KR), 없으면 언어만
  { const m = mk({ voices: [{ lang: 'en-US', name: 'E', localService: true }, { lang: 'ko_KR', name: 'K2', localService: false }, { lang: 'ko-KR', name: 'K1', localService: true }] }); m.V.say('가');
    const m2 = mk({ voices: [{ lang: 'en-US', name: 'E' }] }); m2.V.say('가'); const m3 = mk({ voices: [{ lang: 'ko_KR', name: 'K2' }] }); m3.V.count('이');
    ok(m.log[0].voice === 'K1' && m.log[0].lang === 'ko-KR' && m2.log[0].voice == null && m2.log[0].lang === 'ko-KR' && m3.log[0].voice === 'K2', '한국어 목소리가 있으면 그것으로(기기 안의 것 먼저 · ko_KR도), 없으면 언어(ko-KR)만 정한다'); }
  // --- (v7.3) 목소리: 무엇으로 말할지는 SC.voicePick(아래 36), 여기서는 Voice가 그 결과대로 말하는지와 안전장치를 본다 ---
  // 아이폰처럼 한국어 목록이 기계음(Eloquence)뿐이면 목소리를 정하지 않는다(언어만 ko-KR) → 기기의 기본 한국어 목소리가 말한다. v7.1은 목록의 첫 목소리(Eddy)로 말했다
  { const m = mk({ voices: [...EN, ...ELO], starts: true }); m.V.say('운동 시작'); m.run(3000); const r = m.V.count('삼'); m.run(3000); ok(r === true && m.log.length === 2 && m.log.every(e => e.voice == null && e.lang === 'ko-KR') && m.cancels() === 0, '목소리: 한국어 목록이 기계음 여덟 가지뿐이면 안내도 세는 말도 목소리를 정하지 않고 언어(ko-KR)만 준다 (끊는 일 없이)'); }
  { const one = l => { const m = mk({ voices: l }); m.V.say('가'); m.run(2000); m.V.count('이'); return m.log.map(e => e.voice + '/' + e.lang).join(); }, y = 'Yuna/ko-KR,Yuna/ko-KR';
    ok(one([...ELO, YUNA]) === y && one([YUNA, ...ELO]) === y && one([...EN, ...ELO.slice(0, 3), YUNA, ...ELO.slice(3)]) === y, '목소리: 기계음 사이에 Yuna가 있으면(목록의 어디에 있든) Yuna로 말한다'); }
  // 고른 목소리(S.vox)는 그대로(기계음이어도). 저장된 선택이 바뀌면 다음 말부터 다시 고른다: 자동으로 돌리면 자동, 목록에 없는 것이면 자동
  { const m = mk({ voices: [...ELO, YUNA], vox: SC.voiceKey(ELO[4]) }); m.V.say('가'); m.run(2000); m.S.vox = ''; m.V.count('이'); m.run(2000); m.S.vox = 'com.apple.voice.gone'; m.V.count('일'); m.run(2000); m.S.vox = SC.voiceKey(ELO[0]); m.V.say('나');
    ok(m.log.map(e => e.voice).join('|') === `${ELO[4].name}|Yuna|Yuna|${EDDY}` && m.log.every(e => e.lang === 'ko-KR'), '목소리: 고른 목소리는 기계음이어도 그대로 쓰고, 저장된 선택이 바뀌면 다음 말부터 그것으로(자동 · 목록에 없는 선택 → 자동)'); }
  // 목록은 나중에 올 수 있다: 알림(voiceschanged)이 오면 다시 고르고, 지난번에 목록이 비어 있었으면 알림이 없어도 다시 본다. 좋은 목소리가 목록에서 사라지면 언어만
  { const m = mk(); m.V.say('가'); m.run(2000); m.setVoices([...ELO, YUNA]); m.V.count('이'); m.run(2000);
    const m2 = mk(); m2.V.say('가'); m2.run(2000); m2.setVoices([YUNA], false); m2.V.count('이'); m2.run(2000);
    const m3 = mk({ voices: [YUNA] }); m3.V.say('가'); m3.run(2000); m3.setVoices(ELO); m3.V.count('이'); m3.run(2000); m3.setVoices([...ELO, YUNA], false); m3.V.count('일');
    ok(m.log.map(e => e.voice).join() === ',Yuna' && m2.log.map(e => e.voice).join() === ',Yuna' && m3.log.map(e => e.voice + '').join() === 'Yuna,undefined,undefined', '목소리: 처음에 비어 있던 목록이 나중에 오면 그때부터 그 목소리로(알림이 없어도). 목록이 바뀌었다는 알림이 오면 다시 고른다(알림 없이 바뀐, 비어 있지 않던 목록은 다시 읽지 않는다)'); }
  // 안전장치: 목소리를 정하지 않으면 소리가 나지 않는 기기 → 아무 신호가 없으면 목록의 첫 한국어 목소리로 넘어가고, 읽던 안내를 그 목소리로 다시 읽는다.
  //   그 화면에서 언어만 주고 처음 말을 건 뒤 4초(VOX.FIRST)까지는 결론을 내지 않는다(검토: 첫 말이 2.1초 뒤에 시작하는 멀쩡한 기기가 그 화면 내내 기계음으로 넘어갔다). 그 뒤의 말은 2초(VOX.WAIT)
  { const intro = '첫 번째, 글루트 브릿지. 육 회, 위에서 이 초, 삼 초에 내리기.';
    for (const mute of ['drop', 'stuck']) { const m = mk({ voices: [...EN, ...ELO], mute }); m.V.say(intro); m.run(SC.VOX.WAIT + 500); const c1 = m.cancels(); m.run(SC.VOX.FIRST - SC.VOX.WAIT - 501); const n1 = m.log.length; m.run(1); const c2 = m.cancels(), n2 = m.log.length; m.run(300); const again = m.log[2] || {}; m.run(20000); const r = m.V.count('삼'); m.run(1000); const cnt = m.log[m.log.length - 1], f = m.V.voices();
      ok(SC.VOX.FIRST === 4000 && SC.VOX.WAIT === 2000 && c1 === 0 && n1 === 1 && m.log[0].voice == null && c2 === 1 && n2 === 2 && again.text === intro && again.voice === EDDY && again.lang === 'ko-KR' && again.rate === 1 && again.t - 1000 >= SC.VOX.FIRST + 250 && again.t - 1000 <= SC.VOX.FIRST + 300 && again.start === again.t && r === true && cnt.text === '삼' && cnt.voice === EDDY && m.cancels() === 1 && f.forced === true && f.key === '',
        `안전장치(${mute === 'drop' ? '말을 받고도 아무 일이 없는 기기' : '말을 받아 놓고 시작하지 않는 기기'}): 그 화면의 첫 말(언어만 주고 한 운동 소개)에 ${SC.VOX.FIRST / 1000}초 동안 신호가 없으면(${SC.VOX.WAIT / 1000}초에는 아직 기다린다) 끊고(cancel 한 번: 막힌 줄을 푼다) ${again.t - 1000 - SC.VOX.FIRST}ms 뒤 목록의 첫 한국어 목소리(${EDDY.split(' ')[0]})로 소개를 다시 읽는다. 그 뒤의 말도 그 목소리로`); } }
  // 세는 말은 다시 말하지 않는다(때가 지났다): 다음 말부터 그 목소리로. 끝난 것으로 본 짧은 안내는 그 뒤에 다른 말이 없었을 때만 다시 읽는다
  { const m = mk({ voices: ELO, mute: 'stuck' }), r = []; for (const w of ['삼', '이', '일', '시작', '올리기', '멈춤']) { r.push(m.V.count(w)); m.run(1000); }
    const sp = m.log.filter(e => !e.cancel);
    ok(r.every(Boolean) && sp.map(e => e.text + ':' + (e.voice ? 'E' : '-')).join() === '삼:-,이:-,일:-,시작:-,올리기:E,멈춤:E' && m.cancels() === 1 && sp[4].start - 1000 >= SC.VOX.FIRST + 250 && sp[4].start - 1000 <= SC.VOX.FIRST + 300 && sp[5].start === 6000, `안전장치: 세는 말('삼 · 이 · 일 · 시작')이 소리 없이 지나갔으면 다시 말하지 않고, 4초 뒤의 다음 말('올리기': ${sp[4].start - 5000}ms 늦게)부터 목록의 목소리로`);
    const a = mk({ voices: ELO, mute: 'drop' }); a.V.say('좋아요'); a.run(SC.VOX.FIRST - 100); const idle = a.V.idle(); a.run(400);
    const b = mk({ voices: ELO, mute: 'drop' }); b.V.say('좋아요'); b.run(1700); b.V.count('삼'); b.run(SC.VOX.FIRST);
    ok(idle === true && a.said().join() === '좋아요,좋아요' && a.log[2].voice === EDDY && b.said().join() === '좋아요,삼' && b.cancels() === 1, '안전장치: 어림으로 끝난 것으로 본 짧은 안내는 그 뒤에 다른 말이 없었으면 다시 읽고, 세는 말이 이어졌으면 다시 읽지 않는다');
    // 첫 말이 늦게 시작하는 멀쩡한 기기(시작 · 끝 신호 정상): 2.1초 · 3.9초 뒤에 시작해도 기본 목소리 그대로다. 4.5초 뒤에야 시작하면 가려내지 못한다(넘어간다: 아래 '들어 보기'로 돌아올 수 있다)
    const cold = ms => { const m = mk({ voices: ELO, starts: true, cold: ms }); m.V.say('첫 번째, 글루트 브릿지. 육 회, 위에서 이 초, 삼 초에 내리기.'); m.run(30000); m.V.count('삼'); m.run(1000); return { c: m.cancels(), v: m.log.filter(e => !e.cancel).map(e => (e.voice ? 'E' : '-')).join(''), forced: m.V.voices().forced, at: m.log[0].start - 1000 }; };
    const c21 = cold(2100), c39 = cold(3900), c45 = cold(4500);
    ok(c21.c === 0 && c21.v === '--' && !c21.forced && c21.at === 2100 && c39.c === 0 && c39.v === '--' && !c39.forced && c45.c === 1 && c45.v === '-EE' && c45.forced, `안전장치: 그 화면의 첫 말이 목소리를 불러오느라 2.1초 · 3.9초 뒤에 시작해도(시작 신호가 그때 온다) 넘어가지 않는다 — 기본 목소리 그대로, 끊지 않고 (검토: 2초를 넘기면 그 화면 내내 기계음이었다). 4초를 넘기면(4.5초) 넘어간다`); }
  // 잘못 넘어가지 않는다: 신호가 오는 기기 · 끊은 말 · 멈춰 있는 말하기 · 오류로 답하는 기기 · 줄에 서 있는 말
  { const intro = '첫 번째, 글루트 브릿지. 육 회, 위에서 이 초, 삼 초에 내리기.', slow = t => SC.sayMs(t, 1) * 1.7;
    const m = mk({ voices: ELO, starts: true, dur: slow }); m.V.say(intro); m.run(30000); m.V.count('삼'); m.run(1000); m.V.say(intro); m.run(30000);
    const e = mk({ voices: ELO }); e.V.say('좋아요'); e.run(5000); e.V.say(intro); e.run(30000);
    ok(m.cancels() === 0 && m.log.length === 3 && m.log.every(x => x.voice == null) && m.V.voices().forced === false && e.cancels() === 0 && e.log.length === 2 && e.log.every(x => x.voice == null),
      '안전장치는 신호가 오는 기기에서 넘어가지 않는다: 시작 신호가 오면 어림보다 1.7배 느린 긴 소개도 그대로(끊지 않고, 목소리를 정하지 않은 채). 끝 신호가 한 번 온 뒤로는 2초보다 긴 말도 지켜보지 않는다'); }
  { const intro = '첫 번째, 글루트 브릿지. 육 회, 위에서 이 초, 삼 초에 내리기.';
    const m = mk({ voices: ELO, mute: 'stuck' }); m.V.say(intro); m.run(1000); m.V.stop(); m.run(2000); const n1 = m.log.filter(e => !e.cancel).length, c1 = m.cancels(); m.V.say(intro); m.run(SC.VOX.WAIT - 10); const n2 = m.log.filter(e => !e.cancel).length, c2 = m.cancels(); m.run(400); const last = m.log[m.log.length - 1];
    ok(n1 === 1 && c1 === 1 && n2 === 2 && c2 === 1 && m.log.filter(e => !e.cancel)[1].voice == null && m.cancels() === 2 && last.voice === EDDY && last.t - 1000 >= 3000 + SC.VOX.WAIT + 250, '안전장치: 끊은 말(일시정지 · 나가기 · 가려짐)로는 결론을 내지 않는다. 그 뒤의 말을 새로 2초 지켜본다');
    const p = mk({ voices: ELO, mute: 'stuck' }); p.V.say(intro); p.run(1500); p.flags.paused = true; p.run(3000); const pc = p.cancels(); p.flags.paused = false; p.V.say('다음 안내'); p.run(SC.VOX.WAIT + 600);
    ok(pc === 0 && p.log.filter(e => !e.cancel && e.voice === EDDY).map(e => e.text).join() === '다음 안내', '안전장치: 말하기가 멈춰 있을 때(paused)는 결론을 내지 않는다. 풀린 뒤의 말에서 다시 본다');
    // 오류로 답하는 기기 (검토: 언어만 준 말에 오류 신호만 주고 소리를 내지 않는 기기에서 운동 내내 조용했다. v7.1은 거기서 목록의 첫 목소리로 말했다)
    //   합성을 못 한다는 오류면 바로 넘어가 읽던 안내를 다시 읽는다. 그 밖의 오류(끊김 · 종류 없는 신호)는 한 번으로는 넘어가지 않고 잇달아 두 번째에. 누르지 않고 한 말이라 막힌 것(not-allowed)은 세지 않는다
    for (const code of SC.VOX.FAIL) { const er = mk({ voices: [...EN, ...ELO], mute: 'error', code }); er.V.say(intro); er.run(19); const n0 = er.log.length; er.run(1); const c1 = er.cancels(); er.run(300); const again = er.log[2] || {}; er.run(20000); for (const w of ['삼', '이', '일']) { er.V.count(w); er.run(1000); }
      const sp = er.log.filter(e => !e.cancel);
      ok(n0 === 1 && sp[0].voice == null && c1 === 1 && again.text === intro && again.voice === EDDY && again.rate === 1 && again.t - 1000 >= 20 + 250 && again.t - 1000 <= 20 + 300 && sp.length === 5 && sp.slice(1).every(e => e.voice === EDDY && e.lang === 'ko-KR' && e.start != null) && er.cancels() === 1 && er.V.voices().forced === true,
        `안전장치: 언어만 준 말에 오류(${code})로 답하는 기기 — 2초를 기다리지 않고 바로 목록의 첫 한국어 목소리로 넘어가 읽던 소개를 다시 읽는다(${again.t - 1000}ms째). 그 뒤의 말 ${sp.length - 2}개도 그 목소리로 들린다 (검토: 넘어가지 않아 말 ${sp.length}개가 모두 소리 없이 지나갔다)`); }
    ok(SC.VOX.FAIL.join() === 'synthesis-failed,synthesis-unavailable,language-unavailable,voice-unavailable', '바로 넘어가는 오류: 합성을 못 한다 · 그 언어가 없다 · 그 목소리가 없다');
    { const soft = code => { const m = mk({ voices: ELO, mute: 'error', code }); m.V.say(intro); m.run(3000); const f1 = m.V.voices().forced, c1 = m.cancels(); m.V.say('다음 안내'); m.run(19); const c2 = m.cancels(); m.run(301); const re = m.log[m.log.length - 1]; return { f1, c1, c2, re, f2: m.V.voices().forced, n: m.log.filter(e => !e.cancel).length }; };
      const i = soft('interrupted'), u = soft(undefined), z = soft('none');
      ok([i, u, z].every(x => x.f1 === false && x.c1 === 0 && x.c2 === 0 && x.re.text === '다음 안내' && x.re.voice === EDDY && x.re.t - 1000 >= 3020 + 250 && x.re.t - 1000 <= 3020 + 300 && x.f2 === true && x.n === 3), "안전장치: 그 밖의 오류(끊김 · 종류가 적히지 않은 신호 · 빈 신호)는 한 번으로는 넘어가지 않고, 언어만 준 말에 잇달아 두 번째 오면 넘어가 그 안내를 다시 읽는다");
      const once = mk({ voices: ELO, mute: 'error', code: 'interrupted', muteAt: n => n === 0, starts: true }); once.V.say(intro); once.run(3000); once.V.say('다음 안내'); once.run(5000); once.V.say(intro); once.run(30000); once.V.count('삼'); once.run(1000);
      const na = mk({ voices: ELO, mute: 'error', code: 'not-allowed' }); for (let k = 0; k < 3; k++) { na.V.say(intro); na.run(3000); }
      ok(once.cancels() === 0 && once.log.length === 4 && once.log.every(e => e.voice == null) && once.V.voices().forced === false && na.cancels() === 0 && na.log.length === 3 && na.log.every(e => e.voice == null) && na.V.voices().forced === false, '안전장치: 한 번 끊기고 그다음 말이 제대로 시작한 기기는 넘어가지 않는다. 허락되지 않은 말(not-allowed)은 몇 번이 와도 세지 않는다(목소리와 상관없는 오류다)');
      // 앱이 끊은 말에 오는 오류 신호(끊으면 기기가 interrupted를 준다)는 세지 않는다 · 언어만으로 말이 된 뒤의 오류도 · 말하기가 멈춰 있을 때의 오류도
      const cut = mk({ voices: ELO }); for (let k = 0; k < 3; k++) { cut.V.say(intro); cut.run(500); cut.V.stop(); cut.run(500); } cut.V.say('좋아요'); cut.run(30000); cut.V.say(intro); cut.run(30000);
      const late = mk({ voices: ELO, starts: true, mute: 'error', muteAt: n => n >= 1 }); late.V.say('좋아요'); late.run(3000); for (let k = 0; k < 3; k++) { late.V.say(intro); late.run(3000); }
      const pz = mk({ voices: ELO, mute: 'error' }); pz.flags.paused = true; pz.V.say(intro); pz.run(3000); const pf = pz.V.voices().forced, pc = pz.cancels(); pz.flags.paused = false; pz.V.say(intro); pz.run(400);
      ok(cut.cancels() === 3 && cut.log.filter(e => !e.cancel).length === 5 && cut.log.every(e => e.cancel || e.voice == null) && cut.V.voices().forced === false && late.cancels() === 0 && late.log.every(e => e.voice == null) && late.V.voices().forced === false && pf === false && pc === 0 && pz.V.voices().forced === true && pz.log[pz.log.length - 1].voice === EDDY,
        '안전장치: 앱이 끊은 말(일시정지 · 나가기)에 오는 오류 신호는 세 번이 와도 세지 않는다. 언어만으로 말이 된 적이 있는 기기의 오류, 말하기가 멈춰 있는 동안의 오류로도 넘어가지 않는다(풀린 뒤의 말에서 다시 본다)'); } }
  // 줄에 서 있는 말: 목소리를 정해 한 앞의 말(고른 목소리로 한 느린 말)이 기기에서 아직 말하는 중이면, 그 뒤에 선 말(자동으로 돌린 뒤의 언어만)의 2초는 앞의 말이 끝난 뒤부터 센다
  { for (const [starts, end] of [[true, 3500], [false, 3500], [false, 2990]]) { const m = mk({ voices: ELO, vox: SC.voiceKey(ELO[0]), starts, dur: t => (t === '느린 말' ? end * SC.CUE.RATE : 300) }); m.V.count('느린 말'); m.run(1000); m.S.vox = ''; m.V.say('다음 안내'); m.run(9000); m.V.count('삼'); m.run(1000);
      ok(m.cancels() === 0 && m.log.map(e => (e.voice ? 'E' : '-') + Math.round(e.start - 1000)).join() === `E0,-${end},-10000` && m.V.voices().forced === false, `안전장치: 기기의 줄에서 앞의 말(${end / 1000}초) 뒤에 서 있던 말은 ${(end - 1000) / 1000}초 늦게 시작해도 '소리가 안 난다'고 보지 않는다 — 2초는 앞의 말이 끝난 때부터 다시 센다 (${starts ? '시작 신호를 주는 기기' : '끝 신호만 주는 기기'})`); } }
  // 대신 쓸 한국어 목소리가 목록에 없으면 바꿀 것이 없다(끊지도 않는다). 목록이 나중에 오면 그때 그 목소리로
  { const m = mk({ voices: EN, mute: 'drop' }); m.V.say('운동 시작'); m.run(5000); m.V.count('삼'); m.run(1000); const c = m.cancels(), v0 = m.log.map(e => e.voice + '').join(); m.setVoices([...EN, ...ELO]); m.V.count('이'); m.run(1000);
    ok(c === 0 && v0 === 'undefined,undefined' && m.log[2].voice === EDDY && m.V.voices().forced === true, '안전장치: 목록에 한국어 목소리가 없으면 그대로 둔다(끊지 않는다). 목록이 나중에 오면 그때부터 목록의 첫 한국어 목소리로'); }
  // 들어 보기(sample): 음성 안내가 꺼져 있어도 누른 그 자리에서, 고른 목소리로, 세는 속도로. 말하던 들어 보기는 끊고 다시. 그 밖의 말은 꺼져 있으면 여전히 하지 않는다
  { const m = mk({ voice: false, voices: [...ELO, YUNA], vox: SC.voiceKey(ELO[1]) }), r = m.V.sample(SC.VOX.SAMPLE), e = m.log[0] || {}; m.V.say('가'); const c = m.V.count('이'); m.run(500); m.S.vox = ''; m.V.sample(SC.VOX.SAMPLE); m.run(1000); const e2 = m.log[m.log.length - 1];
    ok(r === true && e.t === 1000 && e.text === '올리기 삼, 이, 일. 여기까지' && e.voice === ELO[1].name && e.lang === 'ko-KR' && e.rate === SC.CUE.RATE && c === false && m.said().join('|') === `${SC.VOX.SAMPLE}|${SC.VOX.SAMPLE}` && m.cancels() === 1 && e2.voice === 'Yuna' && e2.t - 1000 >= 750 && e2.t - 1000 <= 800,
      `들어 보기: 음성 안내가 꺼져 있어도 누른 그 자리에서 고른 목소리(${ELO[1].name.split(' ')[0]})로 "${e.text}"를 세는 속도로 말한다. 목소리를 바꿔 다시 누르면 하던 말을 끊고 새 목소리(Yuna)로. 다른 말은 꺼져 있으면 하지 않는다`);
    const s = mk({ voice: false, voices: ELO, mute: 'stuck' }); s.V.sample(SC.VOX.SAMPLE); s.run(SC.VOX.FIRST + 300); const sp = s.log.filter(x => !x.cancel);
    let threw = false, none = null, nv = null; try { const n = mk({ none: true }); none = n.V.sample(SC.VOX.SAMPLE); nv = n.V.voices(); } catch (x) { threw = true; }
    ok(sp.length === 2 && sp[0].voice == null && sp[1].voice === EDDY && sp[1].text === SC.VOX.SAMPLE && s.V.voices().forced === true && !threw && none === false && nv.has === false && nv.list.length === 0, '들어 보기: 자동인데 기본 목소리가 소리를 내지 않는 기기에서는 (그 화면의 첫 말이면 4초) 뒤 목록의 목소리로 다시 들려준다. 말하기 기능이 없으면 아무 일도 없다(has: false)');
    // 넘어간 뒤의 '들어 보기'(검토: 첫 말이 늦게 시작해 잘못 넘어간 기기가 돌아올 길이 없었다): 그 화면에서 한 번, 기본 목소리(언어만)로 다시 해 본다. 신호가 오면 그 뒤로 기본 목소리로 말하고 설정 화면에 알린다
    { const m = mk({ voices: ELO, starts: true, cold: 4500 }); let told = 0; m.V.init(() => told++); m.V.say('첫 번째, 글루트 브릿지. 육 회, 위에서 이 초, 삼 초에 내리기.'); m.run(30000);
      const f0 = m.V.voices().forced, t0 = told, at = m.now(); m.V.sample(SC.VOX.SAMPLE); m.run(300); const e1 = m.log[m.log.length - 1], f1 = m.V.voices().forced, t1 = told; m.run(5000); m.V.count('삼'); m.run(1000); m.V.sample(SC.VOX.SAMPLE); m.run(3000);
      const tail = m.log.filter(x => !x.cancel).slice(-3);
      ok(f0 === true && t0 === 1 && e1.text === SC.VOX.SAMPLE && e1.voice == null && e1.lang === 'ko-KR' && e1.t - 1000 - at >= 250 && e1.t - 1000 - at <= 300 && e1.start === e1.t && f1 === false && t1 === 2 && tail.map(x => x.text).join('|') === `${SC.VOX.SAMPLE}|삼|${SC.VOX.SAMPLE}` && tail.every(x => x.voice == null) && m.V.voices().forced === false,
        "들어 보기(넘어간 뒤): 자동인데 목록의 첫 목소리로 넘어가 있으면 기본 목소리로 한 번 더 해 본다 — 시작 신호가 오면 그 뒤의 말(세는 말 · 들어 보기)은 다시 기본 목소리로 하고, 설정 화면의 설명 줄을 고치라고 알린다");
      // 정말 소리가 나지 않는 기기: 다시 해 본 말에도 2초 동안 신호가 없으면 목록의 목소리로 다시 들려주고, 그 뒤로는 누를 때마다 바로 그 목소리로(다시 해 보는 것은 한 번뿐)
      const d = mk({ voices: ELO, mute: 'stuck' }); d.V.say('첫 번째, 글루트 브릿지. 육 회, 위에서 이 초, 삼 초에 내리기.'); d.run(30000); const at2 = d.now(); d.V.sample(SC.VOX.SAMPLE); d.run(250 + SC.VOX.WAIT - 1); const a = d.log.filter(x => !x.cancel).pop(); d.run(300); const b = d.log.filter(x => !x.cancel).pop(), fb = d.V.voices().forced; d.run(5000); const at3 = d.now(); d.V.sample(SC.VOX.SAMPLE); d.run(300); const c = d.log.filter(x => !x.cancel).pop();
      ok(a.text === SC.VOX.SAMPLE && a.voice == null && a.t - 1000 - at2 >= 250 && a.t - 1000 - at2 <= 300 && b.text === SC.VOX.SAMPLE && b.voice === EDDY && b.t - a.t >= SC.VOX.WAIT + 250 && b.t - a.t <= SC.VOX.WAIT + 300 && fb === true && c.voice === EDDY && c.t - 1000 - at3 >= 250 && c.t - 1000 - at3 <= 300 && d.V.voices().forced === true,
        `들어 보기(넘어간 뒤 · 정말 소리가 나지 않는 기기): 기본 목소리로 다시 해 본 말에 ${SC.VOX.WAIT / 1000}초 동안 신호가 없으면 목록의 목소리(${EDDY.split(' ')[0]})로 다시 들려준다. 다음부터는 누르면 바로 그 목소리로(다시 해 보는 것은 그 화면에서 한 번)`);
      // 목소리를 직접 골라 둔 동안에는 다시 해 보지 않는다(고른 목소리로 바로). 자동으로 돌린 뒤 누르면 그때 한 번 해 본다
      const g = mk({ voices: ELO, mute: 'stuck' }); g.V.say('좋아요'); g.run(30000); g.S.vox = SC.voiceKey(ELO[2]); g.V.sample(SC.VOX.SAMPLE); g.run(300); const g1 = g.log.filter(x => !x.cancel).pop(); g.run(5000); g.S.vox = ''; g.V.sample(SC.VOX.SAMPLE); g.run(300); const g2 = g.log.filter(x => !x.cancel).pop();
      ok(g1.voice === ELO[2].name && g2.voice == null && g2.text === SC.VOX.SAMPLE, '들어 보기(넘어간 뒤): 목소리를 직접 고른 동안에는 그 목소리로 바로 말한다(다시 해 보지 않는다). 자동으로 돌린 뒤 누르면 그때 한 번'); } }
  // 설정 화면에 주는 것
  { const m = mk({ voices: [...EN, ...ELO, YUNA], vox: SC.voiceKey(ELO[2]) }), v = m.V.voices(), auto = mk({ voices: [...ELO, YUNA] }).V.voices();
    m.S.vox = SC.voiceKey(ELO[5]); const k2 = m.V.voices().key; m.setVoices([YUNA], false); const v3 = m.V.voices();
    ok(v.has === true && v.key === SC.voiceKey(ELO[2]) && v.forced === false && v.list.length === 9 && v.list[0].label === 'Yuna' && !v.list[0].robot && v.list.slice(1).every(x => x.robot) && auto.key === '' && m.log.length === 0 && k2 === SC.voiceKey(ELO[5]) && v3.key === '' && v3.list.length === 1,
      'Voice.voices(): 한국어 목소리 목록(기계음이 아닌 것 먼저) · 지금 쓰이는 선택(자동이면 빈 글자). 물을 때마다 목록과 저장된 선택을 새로 읽는다(고른 뒤 다시 그린 설정에 그 선택이 보인다). 묻기만 해서는 말하지 않는다'); }
  // 설정에서 목소리를 고르면 설명 줄도 그 자리에서 따라온다. app.js의 고르는 자리(change) · voxFill · voxHelp · voxOpts를 그 글자 그대로, 진짜 Voice에 이어 돌린다
  //   (검토: 기본 목소리가 응답하지 않아 목록의 첫 목소리(Eddy)로 넘어가 있을 때 Flo를 골라도 설명 줄은 '목록의 첫 목소리로 말해요' 그대로였고,
  //    탭을 다시 연 뒤 자동으로 되돌리면 Eddy가 말하는데 '자동은 기기의 기본 한국어 목소리예요'라고 했다: 고르는 자리가 그 줄을 고치지 않았다)
  { const m = mk({ voices: ELO, mute: 'stuck' }), FORCED = '기본 목소리가 응답하지 않아 목록의 첫 목소리로 말해요', AUTO = '자동은 기기의 기본 한국어 목소리예요 · 아이폰은 웹 앱에 목소리를 몇 가지만 내줘요', flo = SC.voiceKey(ELO[1]);
    const sel = { id: 'voxSel', value: '', innerHTML: '' }, help = { textContent: '' }, on = {}; let saves = 0;
    const env = { esc: appFn('t => String(t).replace(/[&<>"]/g', {}, '[c]));'), voxH: '', Voice: m.V, S: m.S, SC, save: () => { saves++; }, $: q => (q === '#voxSel' ? sel : q === '#voxD' ? help : null), setTxt: (el, t) => { if (el && el.textContent !== t) el.textContent = t; },
      document: { activeElement: null, addEventListener: (t, f) => { on[t] = f; } } };
    const changed = [];
    env.settingChanged = appFn('function settingChanged(setting, value) {', { usage: { record: (...args) => changed.push(args) } });
    env.voxHelp = appFn('function voxHelp(forced) {', env); env.voxOpts = appFn('function voxOpts(v) {', env); env.voxFill = appFn('function voxFill() {', env); appFn("document.addEventListener('change', e => {", env, '\n});');
    const choose = key => { sel.value = key; on.change({ target: sel }); }, spoken = () => m.log.filter(x => !x.cancel), tap = ms => { const n = spoken().length; m.V.sample(SC.VOX.SAMPLE); m.run(ms); return spoken().slice(n).map(x => x.voice || '-').join(); };
    m.V.init(() => env.voxFill()); env.voxFill(); const h0 = help.textContent, o0 = sel.innerHTML;
    const v1 = tap(8000), h1 = help.textContent; // 들어 보기: 언어만 준 말에 4초 동안 신호가 없다 → Eddy로 넘어간다
    choose(flo); const h2 = help.textContent, o2 = sel.innerHTML, s2 = saves, x2 = m.S.vox; // Flo를 고른다: 설명 줄만 고친다. 선택 칸의 목록은 그 자리에서 갈아 끼우지 않는다(초점이 선택 칸에 없는 브라우저에서도)
    env.voxFill(); const o2b = sel.innerHTML; // 그 뒤에 목록이 다시 왔다(voiceschanged): 그때는 고른 것을 표시해 다시 그린다
    const v3 = tap(3000); // 고른 목소리로 바로 (기본 목소리를 다시 해 보지 않는다)
    help.textContent = env.voxHelp(m.V.voices().forced); // 탭을 다시 열었다(voxRow가 그 줄을 새로 그린다)
    env.document.activeElement = sel; choose(''); const h4 = help.textContent, o4 = sel.innerHTML; // 자동으로 되돌린다(고르는 중: 선택 칸에 초점)
    const v5 = tap(8000), h5 = help.textContent; // 자동에서 처음 누른 것: 기본 목소리를 한 번 다시 해 보고, 2초 동안 신호가 없어 Eddy로 다시 들려준다
    ok(changed.length === 2 && changed.every(([name, props]) => name === 'setting_changed' &&
      JSON.stringify(props) === JSON.stringify({ setting_id: 'voice_source', option_id: 'changed' })),
      '목소리 변경은 종류만 두 번 기록하고 선택한 목소리 이름은 제외');
    ok(typeof on.change === 'function' && h0 === AUTO && v1 === `-,${EDDY}` && h1 === FORCED && x2 === flo && s2 === 1 && h2 === AUTO && o0.length > 0 && o2 === o0 && (o2b.match(/ selected/g) || []).length === 1 && o2b.includes(`<option value="${flo}" selected>Flo · 기계음</option>`)
      && v3 === ELO[1].name && m.S.vox === '' && saves === 2 && h4 === FORCED && o4 === o2b && v5 === `-,${EDDY}` && h5 === FORCED,
      `설정에서 목소리를 고르면 설명 줄이 그 자리에서 따라온다: 목록의 첫 목소리로 넘어간 뒤("${h1}") Flo를 고르면 그 말이 사라지고(선택 칸의 목록은 그 자리에서 갈아 끼우지 않는다. 목록이 다시 오면 Flo를 표시해 그린다), 자동으로 되돌리면 다시 그 말이다 — 그때 말하는 것은 ${EDDY.split(' ')[0]}다. 고른 목소리로 들어 본 것은 '기본 목소리를 한 번 다시 해 보기'를 쓰지 않는다`); }
  { const vt = app.slice(a, b);
    ok(/u\.lang = 'ko-KR'; if \(v\) u\.voice = v; u\.rate = rate;/.test(vt) && (vt.match(/getVoices\(\)/g) || []).length === 1 && /SC\.voicePick\(all, want, bare < 0\)/.test(vt) && !/localService/.test(vt) && /syn\(\)\.speak\(u\); used = true; last = me;\s*if \(!v\) watch\(me\); else \{ busy = me; me\.at = now\(\); \}/.test(vt) && /unwatch\(\); busy = null;[^\n]*\n\s*if \(!used\) return;\s*gen\+\+;/.test(vt),
      "Voice: 언어는 늘 ko-KR, 목소리는 SC.voicePick이 준 것이 있을 때만 정한다(목록을 읽는 곳도 고르는 규칙도 한 곳). 언어만 준 말만 지켜보고, 끊으면 지켜보기를 거둔다"); }
  // 화면이 시간표를 적용하는 자리 (app.js의 글자만 본다)
  const code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''), fn = name => { const i = code.indexOf(name); return code.slice(i, code.indexOf('\nfunction ', i + 10)); };
  const vc = code.slice(code.indexOf('const Voice = (() => {'), code.indexOf('\n})();', code.indexOf('const Voice = (() => {')));
  ok((vc.match(/\.cancel\(\)/g) || []).length === 1 && /function hush\(\)[\s\S]*?\.cancel\(\)/.test(vc) && !/count\([^)]*\) \{[^}]*hush\(\)/.test(vc.slice(vc.indexOf('count(text'), vc.indexOf('stop()'))), '말을 끊는 곳(cancel)은 hush 한 곳뿐이고, 세는 말은 그것을 부르지 않는다');
  ok(!/speechSynthesis\.(speak|cancel)\(/.test(code.replace(vc, '')) && /const say = text => Voice\.say\(SC\.spoken\(text\)\);/.test(code) && /function releaseAudio\(\) \{[^\n]*Voice\.stop\(\); \}/.test(code), '화면의 모든 말은 Voice를 거친다 (speechSynthesis를 직접 부르는 곳이 없다)');
  ok(/for \(let k = SC\.creditDue\(P\.at, P\.total, P\.left\); k > 0 && P\.phase === 'work'; k--\) creditSec\(\);\s*cueFrame\(\);/.test(code) && /while \(c\.q\.length && c\.q\[0\]\.at <= at\)/.test(fn('function cueFrame(')) && /const name = w\.of != null && \(!w\.count \|\| c\.heard !== w\.of\);\s*if \(!name\) \{ Voice\.count\(w\.text, at - w\.at, w\.fin \? SC\.CUE\.NLATE : SC\.CUE\.LATE\); continue; \}/.test(fn('function cueFrame(')) && /SC\.cueSay\(w, c\.heard, P\.at, nx \? nx\.at : null\);\s*num = s\.num; return s\.text;\s*\}, at - w\.at, SC\.CUE\.NLATE, ok => \{ if \(ok\) \{ c\.heard = w\.of; c\.num = num; \} \}\);/.test(fn('function cueFrame(')) && /SC\.cueCatch\(c\.ph, c\.heard, at, nx \? nx\.at : null\)/.test(fn('function cueFrame(')), '화면: 프레임마다 세트 시계(P.at)를 돌린 바로 뒤에 그 시계가 지나간 말을 한다 (그림 · 템포 칩과 같은 시계)');
  ok(/if \(w\.at === c\.skip\) \{ c\.heard = w\.of; c\.num = c\.sn; continue; \}\s*if \(w\.count && c\.heard === w\.of && w\.count >= Math\.max\(2, c\.num\)\) continue;/.test(fn('function cueFrame(')) && /if \(late && Voice\.idle\(\) && Voice\.count\(late\)\) \{ c\.heard = c\.ph\.of; c\.num = SC\.cueNow\(c\.ph, at\); \}/.test(fn('function cueFrame(')) && /if \(w\.of != null\) \{ c\.heard = w\.of; c\.num = w\.num;/.test(fn('function cueOpen(')) && /if \(fold\) \{ c\.skip = nx\.at; c\.sn = nx\.num; \}/.test(fn('function cueRepSay(')) && /const text = !fold \? word : \(\) => \{ const s = SC\.cueSay\(\{ \.\.\.nx, text: word \+ ', ' \+ SC\.cueName\(nx\.name, nx\.num\) \}, null, P && P\.cue === c \? P\.at : nx\.at\); c\.sn = s\.num; return s\.text; \};\s*const took = Voice\.count\(text, 0, SC\.CUE\.NLATE,/.test(fn('function cueRepSay(')),
    "화면(v7.3): 이름과 함께 들려준 수를 적어 두고(c.num), 그 수와 그보다 큰 수는 다시 세지 않는다 — 늦게 말한 이름(여는 말 · 따라잡기 · 기다렸다 나온 이름)이 그때의 남은 초를 말한 뒤에 같은 수가 또 나오지 않게(수 없이 이름만 말했으면 '일'은 센다). 인정된 횟수에 묶는 이름도 수와 함께('한 번, 올리기 이'), 그 수도 말하게 된 때에 정한다");
  ok(/SC\.cueWords\(c\.o, c\.upto, c\.upto \+ 10000\)/.test(fn('function cueFrame(')) && /SC\.cueOf\(cur\(\)\.id, P\.lv, cur\(\)\.sec, P\.gk === 'reps'\)/.test(fn('function cueOpen(')) && /SC\.cueOpenAt\(c\.o, P\.at\)/.test(fn('function cueOpen(')) && /function cueOpen\(grace = 4000\)/.test(code) && /\}, SC\.CUE\.RATE, grace\);/.test(fn('function cueOpen(')) && /cueOpen\(btn \? 0 : 4000\);/.test(fn('function advance(')), "화면: 시간표는 SC.cueOf · SC.cueWords 그대로, 세트를 여는 말('시작…')은 세트가 시작될 때 안내처럼 꼭 말한다");
  ok(/if \(P\.left > 0\) \{ if \(P\.phase === 'work'\) cueSec\(\); else if \(cueOk\(\)\) Voice\.count\(SC\.cueTick\(P\.phase, P\.left\)\); \}/.test(fn('function tick(')) && /hintNext\(\);\s*cueSec\(\);/.test(fn('function creditSec(')) && /SC\.cueWords\(c\.o, el - 1000, el\)/.test(fn('function cueSec(')), "화면: 버티기의 남은 시간과 준비 · 휴식의 '삼, 이, 일'은 남은 시간이 1초 줄 때 (화면의 숫자 · 끝 3초 소리와 같은 눈금)");
  ok(/if \(gk === 'reps'\) cueRep\(P\.cr\);/.test(code) && !/say\(String\(/.test(code) && /function cueRep\(n\) \{ if \(P\.cue\) \{ P\.cue\.rep = n; cueRepSay\(\); \} \}/.test(code) && /SC\.repWord\(n\)/.test(fn('function cueRepSay(')) && /SC\.repCue\(\{ next: nx, at: P\.at, lead: SC\.sayMs\(word \+ ',', SC\.CUE\.RATE\), last: n >= repGoal\(\) \}\)/.test(fn('function cueRepSay(')) && /cueRepSay\(\);\s*\}\s*$/.test(fn('function cueFrame(').trimEnd()), '화면: 카메라가 이끄는 반복 세트에서 부르는 수는 인정된 횟수(P.cr), 인정된 순간에');
  ok(!/(?:say|count)\((['`])(?:(?!\1).)*\d(?:(?!\1).)*\1/.test(code.replace(/\$\{[^}]*\}/g, '')), '화면이 직접 적은 말에는 숫자가 없다 (한글로 적는다)');
  ok(/if \(P\.paused\) \{ introMark\(\); Voice\.stop\(\);/.test(fn('function togglePause(')) && /Voice\.stop\(\);/.test(fn('function playLearn(')) && /if \(document\.hidden\) \{[^}]*Voice\.stop\(\);/.test(code) && /addEventListener\('pagehide', \(\) => \{ Voice\.stop\(\); pauseTrial\(true\); \}\)/.test(code) && (code.match(/togglePause\(\)/g) || []).length === 3, '화면: 일시정지 · 단계별 보기 · 화면이 가려질 때 말을 멈춘다');
  ok(/<span id="pCount"><\/span><button class="vbtn" id="voiceBtn"><\/button><\/div>/.test(code) && !/P\.camMode \? '[^']*voiceBtn/.test(code) && /case 'voiceBtn': \{\s*if \(S\.voice\) introMark\(\);\s*S\.voice = !S\.voice; save\(\); settingChanged\('voice', S\.voice\); updVoice\(\); renderCam\(\);\s*if \(S\.voice\) introRedo\('음성 안내를 켰어요'\); else Voice\.stop\(\);/.test(code), '화면: 음성 안내 켬 · 끔 버튼은 카메라 없이도 운동 화면 맨 윗줄에 있다 (스위치는 하나: S.voice)');
  // --- 검토 반영 ---
  // 안내를 말하는 중인가(guiding): 운동 소개가 끝난 뒤에 '삼, 이, 일'을 시작하려고 본다. 세는 말은 안내가 아니다
  { const m = mk({ dur: t => (/소개/.test(t) ? 3000 : 300) }); const g0 = m.V.guiding(); m.V.count('이'); const g1 = m.V.guiding(); m.run(500); m.V.say('두 번째, 글루트 브릿지 소개'); const g2 = m.V.guiding(); m.run(2900); const g3 = m.V.guiding(); m.run(200); const g4 = m.V.guiding();
    m.V.say('가'); m.V.say('나'); const g5 = m.V.guiding(); m.run(100); const g6 = m.V.guiding(); m.V.stop(); const g7 = m.V.guiding();
    ok(!g0 && !g1 && g2 && g3 && !g4 && g5 && g6 && !g7, '안내를 말하는 중(또는 말하려고 기다리는 중)에만 guiding — 세는 말 · 끝난 뒤 · 멈춘 뒤에는 아니다'); }
  // 끝났다는 신호가 오는 기기에서는 신호를 믿는다: 어림보다 느린 목소리여도 세는 말이 기기의 줄에 쌓이지 않고 버려진다
  { const slow = t => (200 + 190 * t.replace(/[^가-힣]/g, '').length) * 1.7, m = mk({ dur: slow }); const said = [];
    m.V.count('올리기'); m.run(3000); // 첫 말의 끝 신호가 왔다 → 그 뒤로는 신호를 믿는다
    for (const w of [jn('두 번째, 올리기+이'), '일', jn('멈춤+이'), '일', jn('내리기+삼'), '이', '일']) { said.push(m.V.count(w)); m.run(1000); }
    const sp = m.log.filter(e => !e.cancel);
    ok(sp.every(e => e.start - e.t <= 300) && sp.length < 8 && sp.length >= 4 && m.cancels() === 0, `느린 목소리(어림의 1.7배)에 끝 신호가 오면: 줄 선 말 없이(가장 늦은 시작 ${Math.max(...sp.map(e => e.start - e.t))}ms) 못 말할 것은 버린다 — ${sp.map(e => e.text).join(' · ')}`);
    const m2 = mk({ dur: t => (t === '멈춘 말' ? 60000 : 300) }); m2.V.count('올리기'); m2.run(1000); m2.V.count('멈춘 말'); m2.run(SC.sayMs('멈춘 말', SC.CUE.RATE) * 1.7 + 300 - 100); const busy = m2.V.idle(); m2.run(200); const r = m2.V.count('일');
    const m4 = mk({ dur: t => (t === '멈춘 안내' ? 60000 : 300) }); m4.V.count('올리기'); m4.run(1000); m4.V.say('멈춘 안내'); m4.run(SC.sayMs('멈춘 안내', 1) * 3 + 2000 - 100); const g1 = m4.V.guiding(); m4.run(200); const g2 = m4.V.guiding();
    ok(busy === false && r === true && m2.said().includes('일') && g1 === true && g2 === false, '끝 신호를 놓쳐도 갇히지 않는다: 세는 속도의 짧은 말은 어림의 1.7배 + 0.3초, 안내는 어림의 3배 + 2초 뒤에 다시 말한다 (1초 남짓한 말 하나에 4~5초씩 막히지 않게)');
    const m3 = mk({ events: false, dur: slow }); const got = []; for (const w of [jn('올리기+이'), '일', jn('멈춤+이')]) { got.push(m3.V.count(w)); m3.run(1000); } ok(got.every(Boolean) && m3.said().length === 3, '끝 신호가 한 번도 안 온 기기에서는 지금처럼 어림으로 센다 (말이 빠지지 않는다)'); }
  // 그 화면의 첫 말(운동 소개)부터 느린 목소리: 시작 신호가 오면 그 안내는 넉넉히 기다린다 → 소개가 끝나기 전에 '말이 끝났다'고 보지 않는다
  { const m = mk({ dur: t => (/소개/.test(t) ? SC.sayMs(t, 1) * 1.7 : 300), starts: true }), t = '십 분 보통 루틴 시작. 첫 번째, 글루트 브릿지 소개. 여섯 회, 위에서 이 초, 삼 초에 내리기.'; m.V.say(t);
    m.run(SC.sayMs(t, 1) * 1.3 + 800); const g1 = m.V.guiding(), r = m.V.count('삼'); m.run(SC.sayMs(t, 1) * 0.4 - 700); const g2 = m.V.guiding(); m.run(400); const r2 = m.V.count('이');
    const m0 = mk({ dur: t => (/소개/.test(t) ? SC.sayMs(t, 1) * 1.7 : 300), events: false }); m0.V.say(t); m0.run(SC.sayMs(t, 1) * 1.3 + 800);
    ok(g1 === true && r === false && g2 === false && r2 === true && m.said().join() === t + ',이' && m0.V.guiding() === false, '첫 안내가 어림보다 1.7배 느려도: 시작 신호가 온 기기에서는 끝날 때까지 안내 중으로 본다 (세는 말이 그 위에 줄 서지 않는다). 신호가 전혀 없는 기기는 지금처럼 어림으로'); }
  // 화면: 검토에서 고친 자리들
  const tk2 = fn('function tick('), rs = fn('function recSignal('), gf = fn('function gateFrame('), gu = fn('function gateUndo('), cf = fn('function cueFrame(');
  ok(/if \(SC\.introWait\(\{ phase: P\.phase, left: P\.left, guiding: Voice\.guiding\(\), held: P\.iw \}\)\) \{ P\.iw\+\+; P\.tk\+\+; P\.act\+\+; return; \}\s*if \(P\.phase === 'prep' && P\.left === 4 && P\.iw >= SC\.CUE\.INTRO\) Voice\.free\(\);\s*const lrn = learning\(\);/.test(tk2) && /P\.gk = null; P\.iw = 0;/.test(fn('function rate(')) && /fbAt: 0, iw: 0, u0: \{ at: 0, left: 0, cs: 0 \}, ld: false \};/.test(code), "화면: 운동 소개가 읽히는 동안에는 준비의 마지막 3초를 시작하지 않는다 (SC.introWait · 운동마다 다시 센다)");
  ok(/if \(!P\.ready && P\.okSince && now - P\.okSince >= 1000 && !\(Voice\.guiding\(\) && now - P\.okSince < 1000 \+ SC\.CUE\.INTRO \* 1000\)\) \{/.test(rs), "화면: 카메라가 시작 자세를 알아봐도 안내가 끝난 뒤에 '삼, 이, 일'을 시작한다 (SC.CUE.INTRO초까지만 기다린다)");
  ok(/if \(ld && !P\.ld\) P\.u0 = \{ at: P\.at, left: P\.left, cs: P\.cs \};\s*if \(g\.kind !== 'time' \|\| \(g\.go && !ld\)\) P\.ld = false; else if \(ld\) P\.ld = true;\s*if \(g\.undo && \(P\.at > P\.u0\.at \|\| P\.cs > P\.u0\.cs\)\) gateUndo\(\);/.test(gf) && /const u = P\.u0, back = P\.cs - u\.cs;\s*P\.act -= back; P\.dry \+= back; P\.left = u\.left; P\.at = u\.at; P\.cs = P\.credSeen = u\.cs;/.test(gu) && /heard: null, rep: 0, ph: SC\.cuePh\(P\.cue\.o, u\.at\)/.test(gu) && /P\.dry = 0; P\.u0 = \{ at: 0, left: h\.sec, cs: 0 \}; P\.ld = false;/.test(fn('function advance(')),
    '화면: 움직임 없이 지나간 첫 움직임을 기다리는 시간은 무른다 — 그 시간이 열린 자리(P.u0: 세트의 시작, 또는 멈췄다 이어 간 자리)까지만. 그 앞에 인정된 것은 남는다 (SC.gate의 undo. 동작은 아래 35에서 돌려 본다)');
  ok(/const metro = c\.o\.metro \|\| P\.gk === 'reps', at = P\.at;/.test(cf) && !/P\.total - P\.left/.test(cf) && !/Date\.now|performance\.now/.test(cf), '화면: 템포가 있는 세트의 세는 말은 세트 시계(P.at) 하나만 본다 (남은 시간이나 벽시계로 세지 않는다). 한 번 카메라가 이끈 반복 세트는 끝까지 차례 없는 시간표');
  ok(/const n = P\.phase === 'work' && P\.gk === 'reps' \? repGoal\(\) : 0, r = Math\.min\(n, P\.cr\);\s*setTxt\(\$\('#pLeft'\), n \? `\$\{r\}\/\$\{n\}` : String\(P\.left\)\);/.test(app) && /\(RING \* \(1 - \(n \? \(n - r\) \/ n : P\.left \/ P\.total\)\)\)/.test(app), '화면: 카메라가 이끄는 반복 세트의 원은 인정된 횟수/목표를 보여 준다 (남은 시간이 아니라)');
  ok(/const repGoal = \(\) => \(isRep\(\) \? SC\.repsIn\(cur\(\)\.id, P\.lv, cur\(\)\.sec\) \|\| 0 : 0\);/.test(code), '화면: 반복 세트의 목표는 화면 글의 횟수 그대로 (SC.repsIn)');
  ok(/if \(!P\.paused && P\.seenInWork && !seen && P\.lostAt && now - P\.lostAt > 5000\) \{\s*P\.paused = true; P\.autoPaused = true;/.test(rs), '화면: 운동 중 몸이 5초 넘게 안 보이면 저절로 멈춘다 (카메라가 이끄는 세트에서도)');
  ok(/if \(g\.msg && Date\.now\(\) - P\.lastSay > 4500\) \{ P\.lastSay = Date\.now\(\); say\(g\.msg\); \}/.test(code.slice(code.indexOf('function gatedTick('), code.indexOf('function tick('))), '화면: 서 있을 때의 할 일은 방금(4.5초 안) 말한 것이면 다시 말하지 않는다 (소리만)');
  ok(/case 'skip': if \(P\.phase === 'work'\) P\.vdone \+= setCred\(\); P\.phase = 'rate'; P\.cres = null; navigated\(\); rate\(2, true\); break;/.test(code) && /P\.res\.push\(rateResult\(d, skip, auto\)\);/.test(fn('function rate(')) && /const keep = !!skip && P\.camMode;/.test(fn('function rateResult(')) && /reps: d >= 2 && !keep \? null : r\.reps, \.\.\.\(P\.camMode \? \{ v: d >= 2 && !keep \? 0 : Math\.round\(r\.vt \|\| 0\) \} : \{\}\)/.test(fn('function rateResult(')), '화면: 건너뛰기도 그때까지 카메라가 인정한 시간 · 반복을 기록에 남긴다 (하던 세트의 것까지)');
  ok(/const hushed = \(\) => !!P && \(P\.phase === 'rate' \|\| \(P\.paused && !P\.autoPaused\)\);/.test(code) && /!entering && !brief && !hushed\(\) && Date\.now\(\) - P\.lastSay > 4500/.test(code) && /if \(!hushed\(\) && !Voice\.guiding\(\) && \(!P\.saidSeen \|\| now - P\.saidSeen > 15000\)\) \{ P\.saidSeen = now; say\('인식됐어요'\); \}/.test(rs) && /if \(!hushed\(\) && !\(P\.phase !== 'work' && Voice\.guiding\(\)\)\) say\('몸이 화면 밖이에요'\);/.test(rs) && /if \(!Voice\.guiding\(\)\) \{ if \(pose && !P\.posed && now - P\.lastSay > 6000\) \{ P\.lastSay = now; say\(fb\.fix \|\| fb\.msg\); \} P\.posed = pose; \}/.test(rs), "화면: 직접 멈춰 둔 동안(일시정지 · 단계별 보기)과 체감을 고르는 화면에서는 카메라 안내도 말하지 않는다. '인식됐어요'는 운동 소개를 끊지 않는다(소리만)");
  ok(/\{ tp: x\.tp, per: x\.per, key: SC\.moveKey\(cur\(\)\.id, P\.lv\) \}/.test(code), '화면: 추적기에 변형 동작의 열쇠를 준다 (골반 말고 한 발 떼기는 다리의 움직임을 본다)');
  ok(/say\(`휴식\. 다음은 \$\{SC\.ordKo\(P\.set\)\} 세트`\)/.test(code) && /say\(SC\.nextSay\(n \? xName\(n\.id, P\.lv\) : '', n && P\.camMode \? VIEWS\[EX\[n\.id\]\.view\] : ''\)\)/.test(code), "화면: '휴식. 다음은 두 번째 세트' · '수고했어요. 다음은 …' (숫자 없이, 다음 운동은 세트가 끝난 뒤에)");
  ok(/if \(was === 'on'\) say\('카메라가 꺼졌어요\. 시간대로 이어 가요'\)/.test(code) && /say\('카메라가 멈췄어요\. 시간대로 이어 가요'\)/.test(code) && /if \(led\) say\('카메라를 껐어요\. 시간대로 이어 가요'\)/.test(code), '화면: 카메라가 이끌던 세트에서 카메라가 꺼지거나 멈추면 말로도 알린다');
}

// 34) v7.1 검토 반영: 말로 옮기기(SC.spoken) · 운동 소개를 기다리기(SC.introWait) · 인정된 횟수를 말할 때(SC.repCue)
{
  const sp = SC.spoken, HAN = /^[가-힣]+([ ,.!?]+[가-힣]+)*[.!?]?$/;
  ok(sp('90/90 벽 호흡') === '구십 구십 벽 호흡' && sp('엎드려 Y 레이즈') === '엎드려 와이 레이즈' && sp('한발 힙힌지 (맨몸 RDL)') === '한발 힙힌지, 맨몸 알디엘' && sp('벽 기대 앉기 (월싯)') === '벽 기대 앉기, 월싯' && sp('플랭크 (골반 말기). 45초 유지.') === '플랭크, 골반 말기. 사십오 초 유지.', '말로 옮기기: 이름의 숫자 · 영문 · 괄호 → ' + sp('90/90 고관절 전환 (손 떼고)'));
  ok(sp('온몸이 화면에 들어오게 2~3m 떨어져 주세요') === '온몸이 화면에 들어오게 이삼 미터 떨어져 주세요' && sp('허리가 꺾였어요 · 갈비뼈를 내려요') === '허리가 꺾였어요, 갈비뼈를 내려요' && sp('좌우 각 35초, 발을 앞·옆으로') === '좌우 각 삼십오 초, 발을 앞, 옆으로' && sp('누워서 무릎을 90도로 들어요') === '누워서 무릎을 구십 도로 들어요' && sp('무릎을 바닥에서 3cm만 띄우기') === '무릎을 바닥에서 삼 센티미터만 띄우기', '말로 옮기기: 기호와 단위 → ' + sp('2~3m · 90도'));
  ok(sp('2번째, 글루트 브릿지. 6회, 위에서 2초, 3초에 내리기.') === '두 번째, 글루트 브릿지. 육 회, 위에서 이 초, 삼 초에 내리기.' && sp('10분 보통 루틴 시작. 첫 번째, x') === '십 분 보통 루틴 시작. 첫 번째,' && sp('1시간 하드 루틴 시작') === '한 시간 하드 루틴 시작' && sp('자세 점수 100점') === '자세 점수 백 점' && sp('자세 점수 85점') === '자세 점수 팔십오 점' && sp('1번') === '한 번' && sp('12번째') === '열두 번째' && sp('20회') === '이십 회', '말로 옮기기: 수는 단위에 맞춰 (번 · 번째 · 시간은 한 · 두, 그 밖은 일 · 이)');
  ok(sp('') === '' && sp(null) === '' && sp('이어서 할게요') === '이어서 할게요' && sp('좋아요! 그대로') === '좋아요! 그대로' && sp('시작, 삼십 초 버티기') === '시작, 삼십 초 버티기', '이미 한글인 말은 그대로');
  { // 실제로 말하게 되는 글: 모든 운동 이름 × 난이도, 운동 소개(새 동작 · 아는 동작 · 달라진 점, 카메라 있음 · 없음), 코치의 문구
    if (!window.Coach) require(D + '/coach.js');
    const C = window.Coach, bad = [], seen = new Set(), chk = t => { const o = sp(t); seen.add(t); if (!HAN.test(o)) bad.push(`${t} → ${o}`); };
    for (const id in EX) for (const lv of SC.LEVEL_KEYS) { const x = SC.exAt(id, lv); chk(x.name);
      for (const sec of [15, 30, 45, 75]) for (const fresh of [0, 1]) for (const cam of [false, true]) for (const ch of [false, true]) { chk(`${SC.LEVELS[lv].name} 루틴 시작. 첫 번째, ` + SC.introText(id, lv, sec, fresh, cam, ch)); chk('12번째, ' + SC.introText(id, lv, sec, fresh, cam, ch)); }
      chk(SC.nextSay(x.name, SC.VIEWS[x.view])); }
    for (const k in C.E) chk(C.E[k]);
    for (const id in C.POSE) { if (C.POSE[id].msg) chk(C.POSE[id].msg); if (C.POSE[id].fix) chk(C.POSE[id].fix); }
    for (const k in C.IDLE_MSG) chk(C.IDLE_MSG[k]);
    for (const k in C.HINT) chk(C.HINT[k]);
    chk(C.WHY_FAST); { const t = C.tracker('plank', 'side'); chk(t.step(null, 1, 0).msg); chk(t.step(Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 })), 1, 33).msg); }
    for (const t of ['10분 보통 루틴 시작. 첫 번째, 글루트 브릿지.', '60분', '5분', '휴식. 다음은 두 번째 세트', '운동 끝. 수고했어요. 자세 점수 92점', '잘 안 되면 화면의 완료를 누르거나 카메라를 꺼 주세요', '인식이 잘 안 되면 바로 시작을 누르거나 카메라를 꺼 주세요', '카메라가 멈췄어요. 시간대로 이어 가요', '화면 밖이라 잠시 멈췄어요', '무릎을 세우고 누워 주세요. 바로 시작을 눌러도 돼요']) chk(t);
    ok(!bad.length && seen.size > 300, `안내로 말하는 글 ${seen.size}가지: 옮기고 나면 한글 · 쉼표 · 마침표뿐이다 (숫자 · 영문 · 기호 없음)` + (bad.length ? ' ✗ ' + bad.slice(0, 5).join(' | ') : '')); }
  // 운동 소개를 기다리기
  const iw = (phase, left, guiding, held) => SC.introWait({ phase, left, guiding, held });
  ok(iw('prep', 4, true, 0) && iw('prep', 4, true, SC.CUE.INTRO - 1) && !iw('prep', 4, true, SC.CUE.INTRO) && !iw('prep', 4, false, 0) && !iw('prep', 5, true, 0) && !iw('prep', 3, true, 0) && !iw('prep', 15, true, 0) && !iw('rest', 4, true, 0) && !iw('switch', 4, true, 0) && !iw('work', 4, true, 0) && iw('prep', 4, true) && SC.CUE.INTRO >= 8,
    "운동 소개가 읽히는 중이면 준비의 남은 4초에서 기다린다(다음 눈금이 '삼'): 소개가 끝나면 바로, 길어도 " + SC.CUE.INTRO + '초 뒤에는 간다. 휴식 · 반대쪽 준비 · 운동 중에는 기다리지 않는다');
  { // 아는 동작의 준비(5초)에 소개가 6.4초 걸릴 때: 1초 눈금을 흉내 낸다 → 소개가 끝난 다음 눈금부터 삼 · 이 · 일
    const runPrep = (introMs, cap) => { let left = SC.T.PREP, held = 0; const said = []; for (let t = 1; t <= 40 && left > 0; t++) { if (SC.introWait({ phase: 'prep', left, guiding: t * 1000 <= introMs, held })) { held++; continue; } left--; const w = SC.cueTick('prep', left); if (w) said.push(`${w}@${t}`); } return { said: said.join(' '), held }; };
    const a = runPrep(6400), b = runPrep(1500), c = runPrep(60000);
    ok(a.said === '삼@7 이@8 일@9' && a.held === 5 && b.said === '삼@2 이@3 일@4' && b.held === 0 && c.held === SC.CUE.INTRO && c.said === `삼@${SC.CUE.INTRO + 2} 이@${SC.CUE.INTRO + 3} 일@${SC.CUE.INTRO + 4}`, `준비 5초에 소개가 6.4초: ${a.said} (소개 뒤에) · 소개가 짧으면 지금처럼 ${b.said} · 끝없이 말하는 것처럼 보여도 ${SC.CUE.INTRO}초만 기다린다`); }
  ok(SC.rateWait({ left: 1, guiding: true, held: 0 }) && SC.rateWait({ left: 1, guiding: true, held: SC.CUE.RATEW - 1 }) && !SC.rateWait({ left: 1, guiding: true, held: SC.CUE.RATEW }) && !SC.rateWait({ left: 1, guiding: false, held: 0 }) && !SC.rateWait({ left: 2, guiding: true, held: 0 }) && !SC.rateWait({ left: 8, guiding: true }) && SC.rateWait({ left: 1, guiding: true }),
    "체감 고르기의 마지막 1초: '수고했어요. 다음은 …'이 아직 읽히는 중이면 끝나기를 기다렸다 넘어간다 (" + SC.CUE.RATEW + '초까지만)');
  { const app = require('fs').readFileSync(D + '/app.js', 'utf8');
    ok(/P\.tk\+\+; P\.act\+\+;\s*if \(SC\.rateWait\(\{ left: P\.rateLeft, guiding: Voice\.guiding\(\), held: P\.rw \}\)\) \{ P\.rw\+\+; return; \}[^\n]*\n\s*P\.rateLeft--;/.test(app) && /P\.rateLeft = T\.RATE; P\.rw = 0;/.test(app), '화면: 체감 고르기의 자동 넘어가기는 하던 말이 끝난 뒤에 (SC.rateWait)');
    ok(/if \(n >= repGoal\(\)\) \{ c\.q = \[\]; c\.upto = Infinity; \}/.test(app), '화면: 목표를 채운 횟수를 말한 뒤에는 메트로놈의 말을 그친다 (세트가 곧 끝난다)'); }
  // 인정된 횟수를 말할 때: 세는 말 사이에 끼우지 않는다
  const rc = (next, at, last) => SC.repCue({ next, at, lead: 650, last });
  ok(rc({ at: 6375, count: 3 }, 6370) === 'wait' && rc({ at: 6375, count: 3 }, 5000) === 'wait', "인정된 횟수: 다음에 말할 것이 세는 말이면 기다린다 ('둘 · 두 번 · 셋'이 되지 않게)");
  ok(rc({ at: 7875 }, 6700) === 'wait' && rc({ at: 7875 }, 7200) === 'fold' && rc({ at: 7875 }, 7226) === 'fold' && rc({ at: 7875 }, 7174) === 'wait' && rc({ at: 9000 }, 7000) === 'now' && rc({ at: 8650 }, 7000) === 'wait' && rc({ at: 8651 }, 7000) === 'now', "다음 구간 이름까지 1초 넘게 비면 따로('한 번'), 아니면 그 이름 앞에 붙여 한마디로('한 번, 올리기': 말하는 시간만큼 앞에서 시작)");
  ok(rc(null, 5000) === 'now' && rc({ at: 6375, count: 3 }, 6370, true) === 'now' && rc({ at: 7875 }, 7000, true) === 'now', '말할 것이 더 없거나, 목표를 채운 마지막 횟수는 바로 말한다 (곧 세트가 끝난다)');
  { // 브릿지 보통을 박자대로 하는 사람: 내리기의 2초째('일')에 인정된다 → '일' 다음, 다음 '올리기' 앞에 붙는다
    const o = SC.cueOf('bridge', 'normal', 45, true), q = SC.cueWords(o, 0, 20000), said = []; let rep = 0;
    for (let at = 0; at <= 16000; at += 25) {
      if (at === 6375 || at === 13875) rep = at === 6375 ? 1 : 2;
      while (q.length && q[0].at <= at) { const w = q.shift(); if (w.at !== said.skip) said.push(w.text); }
      if (rep) { const how = SC.repCue({ next: q[0] || null, at, lead: SC.sayMs(SC.repWord(rep) + ',', SC.CUE.RATE), last: false }); if (how !== 'wait') { said.push(SC.repWord(rep) + (how === 'fold' ? ', ' + SC.cueName(q[0].name, q[0].num) : '')); if (how === 'fold') said.skip = q[0].at; rep = 0; } }
    }
    ok(said.join('|') === jn('일|멈춤+이|일|내리기+삼|이|일|한 번, 올리기+이|일|멈춤+이|일|내리기+삼|이|일|두 번, 올리기+이'), '박자대로 하는 브릿지(카메라): ' + said.join(' · ')); }
}
// 35) v7.1 두 번째 검토 반영: 운동 화면의 진행을 돌려 본다 — app.js에서 진행 부분(Voice · 세트의 진행 · 일시정지 · 카메라 알림 · 그림 루프의 운동 부분)을 떼어 가짜 시계 · 가짜 타이머 · 가짜 말하기 · 가짜 화면 · 가짜 코치로 돌린다.
//     세트 시작 → 인정 → 일시정지 → 이어 가기 → 서 있음을 실제 코드로 지나간다 (글자만 견주는 시험은 동작이 틀려도 통과한다: 검토에서 세트 전체가 0초로 되돌아가는 것을 아무 시험도 보지 못했다)
{
  const app = require('fs').readFileSync(D + '/app.js', 'utf8');
  function rig(o = {}) {
    const cut = (a, b) => { const i = app.indexOf(a), j = app.indexOf(b, i + 1); if (i < 0 || j < 0) throw new Error('app.js에서 찾지 못함: ' + (i < 0 ? a : b)); return app.slice(i, j); };
    const src = [cut('const Voice = (() => {', '\nVoice.init('), 'const say = text => Voice.say(SC.spoken(text));',
      cut('let P = null, timer = 0;', '\nfunction rate(d, skip, auto) {'), cut(app.includes('function introMark()') ? 'function introMark()' : 'function togglePause()', '\n// 운동 중에 그림을 눌렀다'), cut('function camDown(st, was) {', '\nfunction camStop() {'),
      'function frame(dt) { lastDt = dt; ' + cut("  if (P && P.phase === 'work' && !P.paused) {", '\n  // 새 동작의 준비 시간') + ' }',
      // (v7.4) o.rec = 인식 표시(진짜 recSignal: 화면 밖이면 저절로 멈추고 돌아오면 이어 간다)도 떼어 온다. 틀은 그것을 부르지 않는다(renderFb가 빈 함수다): 시험이 영상 한 장마다 직접 부른다
      o.rec ? cut('const hushed = () =>', '\n// 카메라가 켜져 있는 동안의 큰 숫자') : '',
      // drop = 운동 화면이 닫힌 것처럼 P만 비운다(말하기는 멈추지 않는다: 기다리던 말이 그 뒤에 무엇을 하는지 보려고)
      'return { Voice, startSession, advance, tick, frame, togglePause, cueRep, camDown, introRedo, tickPart, retick, waitText, P: () => P, drop: () => { P = null; }' + (o.rec ? ', recSignal' : '') + ' };'].join('\n');
    // 가짜 시계와 타이머 (setTimeout · setInterval: 1초 눈금과 말하기의 타이머가 제 시각에 돈다)
    let now = 1e6, seq = 0, h = null; const timers = [];
    const add = (fn, ms, every) => { const id = ++seq; timers.push({ id, at: now + Math.max(0, ms || 0), fn, every }); return id; }, del = id => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); };
    const runTo = end => { for (;;) { timers.sort((x, y) => x.at - y.at || x.id - y.id); const t = timers[0]; if (!t || t.at > end) break; now = t.at; if (t.every) t.at += t.every; else timers.shift(); t.fn(); } now = end; };
    // 가짜 말하기: 말마다 길이(앱의 어림 SC.sayMs × k)가 있고 줄을 선다. M = { k 빠르기, start 시작 신호를 주는가, end 끝 신호 'on' | 'late'(lag ms 늦게) | 'never' }
    //   (v7.3) mute = 목소리를 정하지 않은 말(언어만)은 받아 놓고 영영 시작하지 않는다(소리도 신호도 없다. cancel이 풀어 준다) / o.voices 목소리 목록 / o.vox 저장된 선택
    const M = { k: 1, start: true, end: 'on', lag: 400, mute: false, ...(o.voice || {}) }, said = [];
    let q = [], cur = null;
    const next = () => { if (cur || !q.length) return; const u = cur = q.shift(); if (u.e.dead) return; u.e.start = now; const Pn = h && h.P(); u.e.at = Pn ? Pn.at : null; u.e.ph = Pn ? Pn.phase : null; if (M.start && u.onstart) u.onstart({});
      add(() => { if (cur !== u) return; u.e.end = now; cur = null; if (M.end === 'on' && u.onend) u.onend({}); if (M.end === 'late' && u.onend) add(() => { if (!u.e.cut) u.onend({}); }, M.lag); next(); }, SC.sayMs(u.text, u.rate) * M.k); };
    const synth = { speak(u) { u.e = { t: now, text: u.text, rate: u.rate, lang: u.lang, voice: u.voice ? u.voice.name : null, dead: !!M.mute && !u.voice, start: null, end: null }; said.push(u.e); q.push(u); next(); },
      cancel() { said.push({ t: now, cancel: true }); const was = cur; q.forEach(u => { u.e.cut = true; }); q = []; if (cur) { cur.e.cut = true; cur.e.end = now; cur = null; if (M.end !== 'never' && was.onerror && !was.e.dead) was.onerror({ error: 'interrupted' }); } },
      resume() {}, getVoices: () => o.voices || [], addEventListener() {} };
    // 가짜 화면: 무엇을 찾아도 빈 칸 하나. '완료' 버튼은 가로 화면처럼 첫 화면 아래에 있고(위 531 · 화면 높이 390), 보이게 내리면 운동 화면의 스크롤이 368이 된다
    const els = {}, calls = [];
    const el = k => els[k] || (els[k] = { hidden: false, textContent: '', innerHTML: '', scrollTop: 0, style: {}, dataset: {}, firstChild: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, focus() {}, blur() {},
      getBoundingClientRect: () => (k === '#next' ? { top: 531 - els['#play'].scrollTop, bottom: 595 - els['#play'].scrollTop } : { top: 0, bottom: 10 }), scrollIntoView() { calls.push('scroll:' + k); els['#play'].scrollTop = 368; } });
    el('#play');
    const known = d => ({ date: d, t: 1, min: 5, lv: 'normal', cam: false, vr: 0, dur: 300, holes: Object.keys(EX).map(id => ({ id, sets: 1, sec: 30, d: 0, form: null, reps: null })), load: {} }); // 아는 동작(두 번 해 봄): 소개가 짧다
    const S = { voice: o.voiceOn !== false, vox: o.vox || '', sound: true, cam: o.cam !== false, history: [known('2026-11-20'), known('2026-11-21')], level: 'normal' };
    const noop = new Set(['clearTrial', 'realStart', 'holdPlay', 'buildPlay', 'animKick', 'wake', 'updPlay', 'updTimer', 'updBig', 'updNext', 'renderFb', 'renderCam', 'syncInert', 'animWake', 'figScan', 'buzz', 'beep', 'camNote', 'saveDraft', 'save', 'camStart', 'camStop', 'rate', 'introRedo']);
    const env = { movementTrial: null, usage: { record(name) { calls.push(name); } }, SC, EX, T: SC.T, LEVELS: SC.LEVELS, VIEWS: SC.VIEWS, Coach: { REPS: ['bridge'] }, S, $: el, still: { matches: false }, shownAt: 0, lastDt: 0, myT0: 0,
      window: { speechSynthesis: synth, SpeechSynthesisUtterance: function (t) { this.text = t; this.rate = 1; } }, document: { hidden: false, body: { style: {} }, activeElement: null }, navigator: {}, innerHeight: 390,
      performance: { now: () => now }, Date: { now: () => now }, setTimeout: (f, ms) => add(f, ms), clearTimeout: del, setInterval: (f, ms) => add(f, ms, ms), clearInterval: del,
      minLabel: m => m + '분', planSec: x => x.sec * x.sets * (EX[x.id].sides ? 2 : 1), xName: (id, lv) => SC.exAt(id, lv).name };
    env.SpeechSynthesisUtterance = env.window.SpeechSynthesisUtterance;
    // 떼어 낸 코드가 찾는 이름은 모두 여기서 준다: 위의 것, 아무 일도 하지 않는 화면 그리기(noop: 부른 것은 적어 둔다), 그 밖의 이름은 오류(틀이 모르는 것에 기대지 않게)
    const scope = new Proxy(env, { has: (t, k) => typeof k === 'string' && (k in t || !(k in globalThis)), get: (t, k) => { if (typeof k !== 'string') return undefined; if (k in t) return t[k]; if (noop.has(k)) return () => { calls.push(k); }; throw new Error('틀에 없는 이름: ' + k); }, set: (t, k, v) => { t[k] = v; return true; } });
    h = new Function('env', 'with (env) {\n' + src + '\n}')(scope);
    // 가짜 코치: coach.js가 화면에 주는 것(ok · good · lead · idle · errs · msg · view) 그대로. 움직임을 보는 시간 운동은 켜질 때마다(세트 시작 · 이어 가기 · 카메라를 다시 켬)
    // 첫 움직임을 기다리는 시간(lead)이 열리고, 그동안은 자세만 맞아도 인정된다. 움직임이 보이면 닫히고, 끝내 안 보이면 인정이 풀린 채 lead로 남는다
    const LEAD = 3400, STILL = 4500, GRACE = 1000, C = { on: false, actAt: 0, lead: false, movedAt: null, okAt: null }, who = { seen: true, pose: true, moving: false, reps: 0 };
    const feed = () => { const P = h.P(); if (!P || P.camState !== 'on') return; const active = P.phase === 'work' && !P.paused, rep = env.Coach.REPS.includes(P.r.steps[P.i].id);
      if (active !== C.on) { C.on = active; C.actAt = now; C.lead = active && !rep; C.movedAt = null; }
      let good = rep ? null : false, idle = null, msg = '좋아요! 그대로';
      if (C.on && !rep) { if (who.moving) { C.movedAt = now; C.lead = false; }
        const moved = (C.movedAt != null && now - C.movedAt <= STILL) || (C.lead && now - C.actAt <= LEAD);
        if (who.pose && moved) C.okAt = now;
        good = C.okAt != null && now - C.okAt <= GRACE;
        if (who.pose && !moved) { idle = 'move'; msg = '동작을 시작해요'; } }
      else if (C.on) { good = who.moving; if (!who.moving) { idle = 'move'; msg = '동작을 시작해요'; } }
      P.fb = { ok: who.seen, good, lead: C.on && C.lead, idle, errs: [], msg, view: who.seen ? 'side' : 'none', vt: 0, reps: who.reps, rej: 0, start: true, sig: who.seen ? 3 : 0 }; P.fbAt = P.frameAt = now; };
    // 시간을 보낸다: 50ms마다 영상 한 장(코치) → 그림 한 프레임(animate의 운동 부분). 타이머는 제 시각에
    const run = (ms, each) => { for (let t = 0; t < ms; t += 50) { runTo(now + 50); if (!env.freeze) feed(); h.frame(50); if (each) each(); } };
    const until = (f, max = 90000) => { let t = 0; while (!f() && t < max) { run(250); t += 250; } return t; };
    // 운동을 시작한다(진짜 startSession). 카메라 모드면 카메라는 켜진 것으로. go = 소개가 끝난 뒤 세트를 연다 / credit = 카메라가 반복 하나를 인정했다(recSignal이 하는 일)
    const start = (steps, level = 'normal') => { h.startSession({ min: 5, level, steps }); const P = h.P(); if (P.camMode) { P.camState = 'on'; P.cam = { setActive() {}, result: () => ({ form: null, reps: null, vt: 0, rej: 0 }), stop() {} }; } return P; };
    const go = () => { until(() => !h.Voice.guiding(), 20000); h.advance(); };
    const credit = () => { const P = h.P(); who.reps++; P.gk = 'reps'; P.cr++; h.cueRep(P.cr); };
    return { h, V: h.Voice, env, who, C, M, run, until, start, go, credit, said, calls, els, now: () => now, heard: () => said.filter(e => !e.cancel && e.start != null).map(e => e.text), cancels: () => said.filter(e => e.cancel).length };
  }
  // 같은 실수가 있었던 동작을 다시 할 때만 시작 안내에 한 번 붙인다. 일시정지 뒤의 소개·다음 세트에는 붙이지 않는다.
  { const R = rig({ cam: false }), e = R.env.S.history.at(-1);
    e.cam = true; e.holes.find(h => h.id === 'plank').fault = { code: 'sag', n: 2 };
    R.start([{ id: 'plank', sets: 2, sec: 20 }]); R.run(300); R.h.togglePause(); R.h.togglePause(); R.go(); R.h.advance(true); R.run(6000);
    ok(R.heard()[0].includes('골반을 말아요') && R.heard().join(' ').split('골반을 말아요').length === 2, '자세 교정: 소개가 끊기거나 세트가 바뀌어도 다음 운동 소개에서 한 번만 읽음'); }
  // --- '동작을 시작해요'를 말하는 때 (app.js의 renderFb를 그 글자 그대로 돌린다): 카메라가 이끄는 세트에서는 뜨는 순간에 말하지 않고(2~3초째의 알림에 맡긴다), 카메라가 이끌지 않으면(영상 파일 연습) 지금처럼 바로 말한다.
  //     방향이 틀렸거나 그 운동의 자세가 아닐 때의 말은 카메라가 이끌어도 바로 한다 (v7.1 마무리: 바르게 움직이는 사람이 일렁이는 화면에서 인정이 잠깐 끊길 때마다 꾸중을 들었다) ---
  { const fbOf = (idle, msg, ok = true) => ({ ok, good: false, idle, errs: [], msg, view: ok ? 'side' : 'front', vt: 0, reps: 0, rej: 0, score: null, hint: '' });
    const mk = gk => { const said = [], P = { fb: null, phase: 'work', lv: 'normal', camMode: true, camState: 'on', camFile: !gk, gk, cs: 5, stall: 0, lastErr: '', lastSay: 0, rejAt: 0, hint: null, repsHtml: '', ready: true, paused: false };
      const env = { P, SC, Coach: { REPS: [] }, $: () => ({ hidden: false, className: '', innerHTML: '' }), cur: () => ({ id: 'catCow', sec: 30 }), learning: () => false, credNow: () => 5, camGate: () => !!gk, isLost: fb => !!fb.ok && fb.good === false && !fb.errs.length, isStuck: () => false,
        waiting: () => false, sideName: () => '', setTxt() {}, resting: () => false, recSignal() {}, updBig() {}, hushed: () => false, say: t => said.push(t), Date: { now: () => 1e6 } };
      const fn = appFn('function renderFb() {', env); return { said, show: fb => { P.fb = fb; P.lastSay = 0; fn(); return said.length; }, P }; };
    const led = mk('time'), a = led.show(fbOf('move', '동작을 시작해요')), a2 = led.P.lastErr, b = led.show(fbOf('pose', '네발 자세를 잡아 주세요')), c = led.show(fbOf(null, '몸 옆면이 카메라를 향하게 돌아서 주세요', false));
    const rp = mk('reps'), d = rp.show(fbOf('move', '동작을 시작해요')), e = rp.show(fbOf('deep', '끝까지 움직여요')), free = mk(null), f = free.show(fbOf('move', '동작을 시작해요'));
    ok(a === 0 && a2 === 'lost:move' && b === 1 && c === 2 && d === 0 && e === 1 && f === 1 && free.said[0] === '동작을 시작해요' && led.said.join('|') === '네발 자세를 잡아 주세요|몸 옆면이 카메라를 향하게 돌아서 주세요',
      `renderFb(실제 함수): 카메라가 이끄는 세트에서 "동작을 시작해요"는 뜨는 순간에 말하지 않는다(시간 세트 ${a}번 · 반복 세트 ${d}번). 자세 · 방향 · "끝까지 움직여요"는 바로 말하고, 카메라가 이끌지 않을 때는 "동작을 시작해요"도 바로 말한다(${f}번)`); }
  // --- '바로 시작' · '완료'를 1초보다 빨리 이어 눌러도 흐른 시간이 운동 시간에 남는다 (app.js의 'next' 처리: tickPart → advance → retick. v7.1 마무리: 누를 때마다 1초 눈금을 새로 시작해, 빨리 누르면 눈금이 한 번도 오지 않고
  //     운동 시간이 0:00으로 적혔다 → 0초 기록은 시간에 맞춘 상한 없이 공을 다 받았다) ---
  { const R = rig({ cam: false }), P = R.start([{ id: 'plank', sets: 3, sec: 30 }]), press = () => { R.h.tickPart(); P.left = 0; R.h.advance(true); R.h.retick(); };
    R.run(250); press(); const a = P.act; R.run(250); press(); R.run(250); press(); const b = P.act, ph = P.phase; R.run(1600); press(); const c = P.act;
    ok(Math.abs(a - 0.25) < 0.06 && Math.abs(b - 0.75) < 0.06 && ph === 'work' && Math.abs(c - 2.35) < 0.06, `0.25초마다 세 번 누름: 운동 시간 ${b.toFixed(2)}초(전에는 0초). 눈금 하나 뒤 0.6초에 누르면 그 0.6초도 남는다 → ${c.toFixed(2)}초`);
    ok(/case 'next': case 'bigGo': tickPart\(\); P\.left = 0; advance\(true\); navigated\(\); retick\(\); break;/.test(app), "화면: '바로 시작' · '완료'는 눈금을 새로 시작하기 앞서 지난 눈금 뒤의 시간을 더한다(tickPart)");
    P.paused = true; R.run(300); const d = P.act; R.h.tickPart(); ok(P.act === d, '멈춰 있는 동안에는 더하지 않는다'); }
  { const R = rig({ cam: false }), P = R.start([{ id: 'plank', sets: 3, sec: 30 }]); R.run(1300); R.h.togglePause(); R.run(10500); R.h.togglePause(); R.run(150); const d = P.act; R.h.tickPart(); const add = P.act - d;
    ok(add > 0.1 && add < 0.2, `일시정지 10.5초 뒤 이어 가서 0.15초 만에 누름: 그 0.15초만 더한다(${add.toFixed(2)}초) — 멈춰 있던 동안의 눈금 뒤 시간(0.95초)은 운동 시간이 아니다 (재확인)`);
    ok(/function tickPart\(\) \{ if \(P && tickAt && !P\.paused && !waiting\(\) && !\(P\.phase === 'work' && P\.gk\)\) P\.act \+= Math\.max\(0, Math\.min\(1, \(performance\.now\(\) - tickAt\) \/ 1000\)\); \}/.test(app), 'tickPart: 몸을 기다리는 중 · 카메라가 이끄는 세트에서는 더하지 않고, 한 번에 1초를 넘지 않는다(잠들었다 깬 탭)'); }
  // (v7.4) 화면 밖이라 저절로 멈췄다가 돌아와 저절로 이어 간 뒤에도 같다: 이어 간 때부터 잰다(recSignal의 resync). 진짜 recSignal을 영상 한 장마다 돌린다.
  //   카메라가 이끌지 않는 세트(영상 파일 연습)에서만 보인다: 카메라가 이끄는 세트는 눈금 뒤의 시간을 아예 더하지 않는다(아래). 돌아온 몸이 1초 눈금 뒤 0.5초에 보이게 맞춘다 → 1초 뒤(다시 눈금 뒤 0.5초) 이어 간다:
  //   그때부터 재지 않으면 멈춰 있던 동안의 마지막 눈금부터 재어, 0.2초 뒤에 누른 '완료'가 0.7초를 더한다
  { const R = rig({ rec: true }), P = R.start([{ id: 'plank', sets: 1, sec: 45 }]); P.camFile = true; R.go(); R.who.moving = true;
    const each = () => { if (P.fb) R.h.recSignal(P.fb, 'plank'); }, spin = (f, max) => { let t = 0; while (!f() && t < max) { R.run(50, each); t += 50; } return t; };
    const left = P.left; spin(() => P.left < left, 3000); const tickT = R.now(); R.run(1500, each); // 눈금이 오는 때를 알아 둔다. 몸이 보인 채로 1.5초
    R.who.seen = false; const lost = spin(() => P.paused, 9000), auto = P.autoPaused; R.run(3000, each); // 화면 밖 5초 → 저절로 멈춤. 3초 더 멈춰 있다
    spin(() => (R.now() - tickT) % 1000 === 450, 1100); R.who.seen = true; const back = spin(() => !P.paused, 3000), ph = (R.now() - tickT) % 1000;
    R.run(200, each); const d = P.act; R.h.tickPart(); const add = P.act - d;
    ok(P.gk === null && auto && lost > 5000 && lost <= 5200 && !P.paused && !P.autoPaused && back >= 1000 && back <= 1100 && ph === 500 && Math.abs(add - 0.2) < 0.06,
      `화면 밖 ${(lost / 1000).toFixed(2)}초에 저절로 멈췄다가 돌아와 ${(back / 1000).toFixed(2)}초 뒤 저절로 이어 간다(영상 파일 연습, 눈금 뒤 ${ph / 1000}초): 0.2초 만에 누른 '완료'는 그 0.2초만 더한다(${add.toFixed(2)}초) — 멈춰 있던 동안의 눈금 뒤 시간은 운동 시간이 아니다`); }
  { const R = rig(), P = R.start([{ id: 'bridge', sets: 1, sec: 45 }]); R.go(); R.who.moving = true; R.run(1400); const gk = P.gk, d = P.act; R.h.tickPart(); ok(!!gk && P.act === d, `카메라가 이끄는 세트(${gk})에서 '완료': 눈금 뒤의 시간을 더하지 않는다(인정된 시간만 운동 시간이다)`); }
  ok(/'바른 동작만 세어요'/.test(app) && !/바른 동작만 세요/.test(app) && /카메라를 쓸 수 없어요 · 설정에서 카메라를 허용해 주세요/.test(app) && !/브라우저 설정에서 카메라/.test(app), "문구: '바른 동작만 세어요' · '설정에서 카메라를 허용해 주세요'");
  ok(/id="camBox" role="img" aria-label="내 모습" hidden>/.test(app) && /<canvas id="cc" aria-hidden="true">/.test(app) && !/b\.setAttribute\('aria-label', '음성 안내'\)/.test(app), '읽어 주는 이름: 카메라 칸은 "내 모습", 뼈대 캔버스는 읽지 않고, 음성 버튼의 이름은 보이는 글자 그대로');
  // --- 자세는 잡혔고 운동 소개가 끝나기를 기다리는 동안의 한 줄 (app.js의 waitText): '자리 잡으면 시작'이 아니라 '안내가 끝나면 시작' ---
  { const R = rig(), P = R.start([{ id: 'plank', sets: 1, sec: 30 }]); R.run(300); const g = R.V.guiding(), before = R.h.waitText(); P.okSince = R.now(); const held = R.h.waitText(); P.phase = 'switch'; const sw = R.h.waitText();
    // (v7.4) 기다린 1초가 지난 뒤(재촉하는 말을 읽는 도중)에 자세가 잡혔으면 그 말이 끝날 때까지 '안내가 끝나면 시작'. 자세가 안 잡혔거나 말이 끝났으면 그대로 '반대쪽 자세를 잡으면 시작'
    P.waitSec = 10; const sw10 = R.h.waitText(); P.okSince = 0; const swNo = R.h.waitText(); P.okSince = R.now(); P.waitSec = 1; const sw1 = R.h.waitText(); P.waitSec = 0; P.phase = 'prep';
    R.until(() => !R.V.guiding(), 20000); const after = R.h.waitText(); P.phase = 'switch'; P.waitSec = 10; const swEnd = R.h.waitText(); P.waitSec = 0; P.phase = 'prep';
    ok(sw === '반대쪽 자세를 잡으면 시작', `반대쪽 준비: 말하는 중('반대쪽')에도 "${sw}" (재확인: 0.7초 동안 '안내가 끝나면 시작'으로 바뀌었다)`);
    ok(g && sw10 === '안내가 끝나면 시작' && sw1 === '안내가 끝나면 시작' && swNo === '반대쪽 자세를 잡으면 시작' && swEnd === '반대쪽 자세를 잡으면 시작' && /`<b class="wait">대기<\/b>\$\{sw \? '' : introHeld\(\) \? '<small>곧 시작<\/small>' : needPose\(\) \? '' : '<small>인식되면 시작<\/small>'\}`\);/.test(app),
      `반대쪽 준비에서 기다리는 중(1초 넘게)에 안내를 읽는 동안 자세가 잡히면 "${sw10}", 자세가 안 잡혔으면 "${swNo}", 안내가 끝났으면 "${swEnd}". 큰 칸은 반대쪽 준비에서 그대로('반대쪽 · 왼쪽' + '대기': 작은 글을 더하면 칸이 높아져 내 모습이 줄어든다)`);
    ok(g && before !== '안내가 끝나면 시작' && held === '안내가 끝나면 시작' && after === before && /introHeld\(\) \? '<small>곧 시작<\/small>'/.test(app), `카메라 모드의 준비: 인식됐고 소개가 읽히는 동안에는 "${held}"(큰 칸은 "곧 시작"), 그 밖에는 "${before}"`); }
  // --- 카메라 화면의 연결 (v7.1 마무리: 아래 다섯 가지는 되돌려도 통과하는 시험이 없었다). app.js의 bigShow · renderCam · camZoom · zoomApply를 그 글자 그대로 돌린다 ---
  { const mkEl = () => { const cls = new Set(); return { hidden: false, textContent: '', style: {}, clientWidth: 300, clientHeight: 400, classList: { contains: c => cls.has(c), toggle: (c, on) => { if (on) cls.add(c); else cls.delete(c); }, add: c => cls.add(c), remove: c => cls.delete(c) }, parentElement: null, cls }; };
    const els = {}, $ = k => els[k] || (els[k] = Object.assign(mkEl(), { parentElement: mkEl() })), env = { $, S: { voice: true }, innerWidth: 393, camRO: true, camSize: [300, 400], camPw: 353 };
    env.bigShow = appFn('function bigShow(on) {', env, ' }');
    env.bigShow(true); const a = !$('#pBig').hidden && $('#pTimer').cls.has('bigon'); env.bigShow(false); const b = $('#pBig').hidden && !$('#pTimer').cls.has('bigon');
    ok(a && b, '큰 숫자를 띄우면 남은 시간 줄에 .bigon이 붙고(원이 자리를 비킨다), 내리면 큰 숫자가 숨고 .bigon도 떨어진다 (bigShow)');
    // 카메라가 꺼지면(끔 · 죽음) 큰 숫자를 내려 남은 시간의 원이 돌아온다
    Object.assign(env, { P: { camState: 'on', camMode: true, camFile: false, fb: null, seen: true }, gateSync() {}, learning: () => false, renderFb() {}, zoomApply() {} });
    const rc = appFn('function renderCam() {', env); rc(); env.bigShow(true); env.P.camState = 'off'; rc();
    ok($('#pBig').hidden && !$('#pTimer').cls.has('bigon') && $('#camBox').hidden && $('#camBtn').textContent === '카메라 다시 켜기', '카메라를 끄면 큰 숫자가 내려가고 남은 시간의 원이 돌아온다 (renderCam → bigShow(false))');
    // 내 모습 확대: 운동 중에는 한 템포보다 길게 붙들어 두고(반복마다 화면이 숨 쉬지 않게), 영상 파일 연습은 거울로 뒤집지 않는다
    const seen = { hold: [], mir: [] }, SCz = Object.assign(Object.create(SC), { zoomHold: (w, c) => { seen.hold.push([w, c]); return SC.zoomHold(w, c); }, zoomCss: (...q) => { seen.mir.push(q[5]); return SC.zoomCss(...q); } });
    let t = 5000; const env2 = { SC: SCz, $, performance: { now: () => t }, P: { phase: 'work', paused: false, camFile: false, z: null, zAt: 0, zv: null, zCss: '', cam: { setZoom() {} } }, curX: () => ({ tp: [2, 1, 3, 0.5] }), camSize: [300, 400], camPw: 353 };
    env2.zoomApply = appFn('function zoomApply(snap) {', env2); const cz = appFn('function camZoom(fb, v) {', env2), v = { box: [0.3, 0.2, 0.7, 0.9], w: 480, h: 640 };
    cz({ view: 'side', sig: 3 }, v); t += 200; env2.P.paused = true; cz({ view: 'side', sig: 3 }, v); t += 200; env2.P.paused = false; env2.P.camFile = true; env2.P.zCss = ''; cz({ view: 'side', sig: 3 }, v);
    ok(JSON.stringify(seen.hold) === '[[true,6.5],[false,6.5],[true,6.5]]' && seen.mir[0] === true && seen.mir[seen.mir.length - 1] === false && SC.ZOOM.M === 0.12 && SC.zoomHold(true, 6.5) > SC.zoomHold(false, 6.5),
      `내 모습 확대(camZoom · zoomApply 실제 함수): 운동 중에는 템포 길이(6.5초)와 함께 붙들고, 카메라는 거울로 · 영상 파일은 그대로 보여 주며, 몸 둘레의 여백은 12% → ${JSON.stringify(seen.hold)} · 거울 ${seen.mir}`); }
  const OB = [{ id: 'openBook', sets: 1, sec: 35 }], BR = [{ id: 'bridge', sets: 1, sec: 45 }];
  // --- 움직임을 보는 세트: 무르는 것은 지금의 '첫 움직임을 기다리는 시간'이 열린 자리까지만 (오픈북 35초, 두 번째 쪽) ---
  { const R = rig(), P = R.start(OB); P.side = 1; R.go(); R.who.moving = true; R.run(15300);
    const a = { cs: P.cs, left: P.left, at: Math.round(P.at), act: P.act };
    R.h.togglePause(); R.who.moving = false; R.run(6000); R.h.togglePause(); let peak = 0; R.run(7000, () => { peak = Math.max(peak, P.cs); });
    const b = { cs: P.cs, left: P.left, at: Math.round(P.at), act: P.act }, told = R.heard().includes('동작을 시작해요');
    R.who.moving = true; const took = R.until(() => P.phase !== 'work');
    ok(a.cs === 15 && a.left === 20 && b.cs === 15 && b.left === 20 && Math.abs(b.at - a.at) < 100 && b.act === a.act && peak >= 18 && told, `15초 인정된 뒤 일시정지했다 이어 가서 7초 동안 움직이지 않은 사람: 15초 인정 · 남은 20초가 그대로 남는다 — 이어 간 뒤 움직임 없이 간 ${peak - 15}초만 무른다 (검토: 세트 전체가 0초 · 남은 35초로 되돌아갔다) → ${JSON.stringify(b)}`);
    ok(P.phase === 'rate' && P.vdone === 35 && took >= 19500 && took <= 21000 && P.act - a.act === 20, `다시 움직이면 섰던 자리에서 이어 가 남은 20초 뒤에 끝난다(${took / 1000}초): 인정 35초, 서 있던 시간은 운동 시간에 들지 않는다`); }
  { const R = rig(), P = R.start(OB); P.side = 1; R.go(); const act0 = P.act; let peak = 0; R.run(30000, () => { peak = Math.max(peak, P.cs); });
    ok(P.cs === 0 && P.left === 35 && P.at === 0 && P.act === act0 && peak >= 3 && peak <= 5 && P.phase === 'work' && R.heard().filter(t => t === '동작을 시작해요').length >= 2, `세트를 시작하고 움직이지 않은 사람: 첫머리 ${peak}초를 무르고 0초 인정 · 남은 35초 · 세트 시계 0 (지금까지와 같다)`);
    const R2 = rig(), P2 = R2.start(OB); P2.side = 1; R2.go(); const act2 = P2.act;
    for (let i = 0; i < 6; i++) { R2.run(2000); R2.h.togglePause(); R2.run(1000); R2.h.togglePause(); } R2.run(8000);
    ok(P2.cs === 0 && P2.left === 35 && P2.at === 0 && P2.act === act2, '가만히 있는 사람이 2초마다 멈췄다 이어 가기를 여섯 번: 움직임을 보지 못한 시간은 이어 붙여도 끝내 0초 인정 (무르는 자리가 이어 갈 때마다 앞으로 옮겨 가지 않는다)'); }
  { const R = rig(), P = R.start(OB); P.side = 1; R.go(); R.who.moving = true; R.run(10300);
    P.camState = 'off'; P.fb = null; R.who.moving = false; R.run(8000); const off = { cs: P.cs, left: P.left };
    P.camState = 'on'; P.fbAt = 0; R.C.on = false; R.run(8000);
    ok(off.cs === 10 && off.left === 17 && P.cs === 10 && P.left === 17, `10초 인정 뒤 카메라를 8초 껐다 켜고 가만히 있은 사람: 인정 10초 · 남은 17초 그대로 (검토: 0초 · 35초로 되돌아갔다) → 인정 ${P.cs}초 · 남은 ${P.left}초`); }
  // --- 가로 화면: 빠져나갈 길을 말하며 내린 화면은 세트가 다시 가거나 단계가 바뀌면 되돌린다 ---
  { const R = rig(), P = R.start(BR); R.els['#play'].scrollTop = 368; R.h.advance(true);
    ok(P.phase === 'work' && R.els['#play'].scrollTop === 0, '작은 화면에서 바로 시작을 누르려고 아래로 내려도 카메라 세트가 열리면 내 모습이 다시 보인다'); }
  { const R = rig(), P = R.start(BR); R.go(); R.run(31500);
    const out = R.heard().some(t => /완료를 누르거나 카메라를 꺼 주세요/.test(t)), down = R.els['#play'].scrollTop, n = R.calls.filter(c => c === 'scroll:#next').length;
    R.who.moving = true; R.run(1000); R.credit(); R.run(1500);
    ok(out && down === 368 && n === 1 && P.cr === 1 && R.els['#play'].scrollTop === 0, `가로 화면: 30초 서 있어 빠져나갈 길을 말할 때 '완료'가 보이게 내리고(스크롤 ${down}), 다시 움직여 세트가 가면 맨 위로 되돌린다(스크롤 ${R.els['#play'].scrollTop}) — 카메라 화면 · 큰 숫자 · 안내 줄이 화면 밖에 남지 않게`);
    const R2 = rig(), P2 = R2.start(BR); R2.go(); R2.run(31500); const d2 = R2.els['#play'].scrollTop; R2.h.togglePause(); const p2 = R2.els['#play'].scrollTop; R2.h.togglePause(); R2.h.advance(true);
    ok(d2 === 368 && p2 === 368 && R2.els['#play'].scrollTop === 0 && P2.phase === 'rate', "가로 화면: 내린 채로 일시정지하면 그대로 두고(버튼을 누르려는 참이다), '완료'로 단계가 바뀌면 되돌린다");
    const R3 = rig(); R3.env.innerHeight = 844; R3.start(BR); R3.go(); R3.run(31500);
    ok(R3.els['#play'].scrollTop === 0 && !R3.calls.includes('scroll:#next') && !R3.h.P().outScroll, "세로 화면('완료'가 이미 보인다): 내리지 않고, 되돌릴 것도 없다"); }
  // --- 카메라가 이끄는 반복 세트: 인정된 횟수는 세는 말 사이에 끼지 않고, 안내에 밀려 사라지지도 않는다 ---
  { const R = rig(), P = R.start(BR); R.go(); R.who.moving = true;
    R.until(() => P.at >= 5600); R.credit(); R.until(() => P.at >= 9000);
    const w = R.heard(), i = w.indexOf(jn('한 번, 올리기+이'));
    ok(i > 0 && w[i - 1] === '일' && w[i - 2] === '이' && !w.includes('한 번') && w.filter(t => /올리기/.test(t)).length === 2, `'내리기 삼, 이' 뒤에 인정된 횟수: 세는 말 사이에 끼우지 않고 '일' 뒤 다음 구간 이름 앞에 붙인다(이름의 수는 그대로: '한 번, 올리기 이') → ${w.slice(-6).join(' · ')}`);
    P.cr = 3; R.who.reps = 3; R.until(() => P.at >= 13100); R.credit(); R.until(() => P.at >= 24000); // 마지막 세트에서 네 번째가 인정된다(두 번 남음)
    const v = R.heard(), a = v.findIndex(t => /^네 번/.test(t)), b = v.indexOf('두 번 남았어요'), after = v.slice(b + 1);
    ok(a > 0 && b > a && after.some(t => /올리기|멈춤|내리기/.test(t)), `마지막 세트: 방금 인정된 '네 번'을 말한 뒤에 '두 번 남았어요' (검토: 안내가 먼저 나가 '네 번'도 다음 '올리기'도 들리지 않았다) → ${v.slice(Math.max(0, a - 1), b + 4).join(' · ')}`);
    P.cr = 5; R.who.reps = 5; R.credit(); R.run(1500);
    ok(P.phase === 'rate' && R.heard().includes('여섯 번'), '목표를 채운 마지막 횟수는 바로 말하고 세트가 끝난다'); }
  { const R = rig(), P = R.start(BR); R.go(); R.who.moving = true; R.until(() => P.at >= 5500); R.V.say('허리가 꺾였어요, 갈비뼈를 내려요'); R.run(100); R.credit(); R.until(() => P.at >= 12500); // 안내(2.8초)가 말하는 중에 첫 번째가 인정된다
    const w = R.heard(), g = w.indexOf('허리가 꺾였어요, 갈비뼈를 내려요'), one = w.findIndex(t => /^한 번/.test(t));
    ok(g > 0 && one > g && !R.said[g].cut && w.slice(g + 1).filter(t => /^한 번/.test(t)).length === 1, `안내가 말하는 중에 인정된 횟수: 안내를 끊지 않고, 기다리다 버려져도 사라지지 않는다 — 안내가 끝난 뒤 다음 기회에 한 번 말한다 → ${w.slice(g, one + 2).join(' · ')}`); }
  { const R = rig({ cam: false }), P = R.start(BR); R.until(() => P.phase === 'work'); R.until(() => P.at >= 4200); R.V.say('인식됐어요'); R.until(() => P.at >= 7000); // '내리기 삼'(4.4초)이 안내(1.1초) 뒤에서 0.7초 넘게 기다리다 버려진다
    const w = R.heard(), g = w.indexOf('인식됐어요');
    ok(g > 0 && w[g + 1] === jn('내리기+이') && w[g + 2] === '일' && !R.said.some(e => e.cut), `안내 뒤에서 기다리다 버려진 구간 이름은 들려준 것이 아니다: 안내가 끝나자마자 이름과 그때의 남은 초부터 말한다('이'만이 아니라 '내리기 이'. '삼'은 이미 지나간 수다) → ${w.slice(g - 1, g + 3).join(' · ')}`); }
  // --- 세트를 여는 말과 운동 소개 ---
  { const R = rig({ cam: false }); R.start(BR); R.run(3000); const t0 = R.now(); R.h.advance(true); R.run(4000);
    const op = R.said.find(e => /^시작/.test(e.text || '')), intro = R.said[0], len = SC.sayMs(intro.text, 1);
    const R2 = rig({ cam: false }); R2.start(BR); R2.run(len - 2000); const t2 = R2.now(); R2.h.advance(); R2.run(6000); const op2 = R2.said.find(e => /^시작/.test(e.text || ''));
    ok(intro.cut && op && op.text === '시작, 올리기' && op.start - t0 <= 400 && R.heard().slice(2, 5).join() === jn('일,멈춤+이,일') && R.said.find(e => e.text === '일').start - t0 <= 1375 + 150 && op2 && op2.start - t2 >= 1900 && !R2.said[0].cut && R2.cancels() === 0, `'바로 시작'을 누르면 읽던 소개를 끊고 ${op && op.start - t0}ms 뒤에 '시작, 올리기 · 일 · 멈춤 이'(여는 말이 0.26초 늦어 수가 들릴 때는 올리기가 1초 남짓 남는다: 이름만 말하고 '일'은 제 자리에서) (검토: 소개가 세트의 첫 4초를 덮어 첫 반복의 세는 말이 없었다). 제 시간에 시작한 세트는 지금처럼 소개가 끝나기를 기다린다(${op2 && op2.start - t2}ms)`); }
  { const R = rig({ cam: false }), P = R.start(BR); R.run(2000); R.h.togglePause(); R.run(6000); R.h.togglePause(); R.until(() => P.phase === 'work'); R.run(1000);
    const w = R.heard(), i = w.indexOf('첫 번째, 글루트 브릿지');
    ok(R.said[0].cut && i === 1 && w.slice(i + 1, i + 5).join() === jn('삼,이,일,시작, 올리기+이'), `준비 중에 소개가 일시정지에 끊겼다: 이어 가면 무슨 운동인지부터 다시 말하고 그 뒤에 삼 · 이 · 일 · 시작 → ${w.slice(1, 6).join(' · ')}`);
    const R2 = rig({ cam: false }), P2 = R2.start(BR); R2.until(() => P2.left <= 3); R2.h.togglePause(); R2.run(3000); R2.h.togglePause(); R2.until(() => P2.phase === 'work');
    const R3 = rig({ cam: false, voiceOn: false }), P3 = R3.start(BR);
    ok(!R2.heard().includes('첫 번째, 글루트 브릿지') && !P2.introCut && P3.introCut === true && R3.said.length === 0, '소개를 다 들은 뒤에 멈췄다 이어 가면 다시 말하지 않는다. 음성을 끈 채 시작한 운동은 소개를 못 들은 것으로 적어 둔다(준비 중에 켜면 함께 말한다)');
    const R4 = rig({ cam: false, voiceOn: false }), P4 = R4.start(BR); R4.until(() => P4.left <= 2); R4.env.S.voice = true; R4.h.introRedo('음성 안내를 켰어요'); const l4 = P4.left; R4.until(() => P4.phase === 'work'); R4.run(1500);
    ok(l4 === 4 && String(R4.heard()) === jn('음성 안내를 켰어요. 첫 번째, 글루트 브릿지,삼,이,일,시작, 올리기+이,일') && R4.cancels() === 0, `음성을 끈 채 시작해 '삼, 이, 일'이 이미 가는 중에 켰다: 무슨 운동인지 함께 말하고, 그 말이 끝난 뒤에 다시 삼 · 이 · 일 · 시작 (말이 세트의 첫머리를 덮지 않는다) → ${R4.heard().join(' · ')}`);
    ok(SC.spoken(SC.introShort(2, 'bridge', 'normal')) === '두 번째, 글루트 브릿지' && SC.spoken(SC.introShort(1, 'breath9090', 'hard')) === '첫 번째, 구십 구십 벽 호흡' && /function introMark\(\) \{ if \(P && P\.phase === 'prep' && Voice\.guiding\(\)\) P\.introCut = true; \}/.test(app) && /introMark\(\); Voice\.stop\(\); if \(P\.cue\) P\.cue\.heard = null;/.test(app.slice(app.indexOf('function playLearn('))) && /updPlay\(\); resync\(\);\s*introRedo\(\);/.test(app.slice(app.indexOf('function tick('), app.indexOf('function waitNudge('))),
      "끊긴 소개의 짧은 꼴은 'N번째, 이름'. 단계별 보기로 끊겨도 적어 두고, 닫고 3초 뒤 이어 갈 때 다시 말한다"); }
  { const R = rig(), P = R.start(BR); P.okSince = R.now(); R.run(5000); const during = P.waitSec || 0; R.until(() => !R.V.guiding(), 20000); R.run(3200);
    ok(during === 0 && P.waitSec >= 3, '시작 자세는 이미 잡혔고 운동 소개가 끝나기를 기다리는 동안에는 재촉하는 시간을 세지 않는다 (소개가 끝난 뒤부터 센다)'); }
  // --- 죽은 카메라는 말로도 알린다 ---
  { const R = rig(), P = R.start(BR); R.run(1500); P.camState = 'denied'; R.h.camDown('denied', 'loading'); R.until(() => P.phase === 'work');
    const w = R.heard(), i = w.indexOf('카메라를 쓸 수 없어요. 시간대로 할게요');
    const Re = rig(), Pe = Re.start(BR); Re.run(1500); Pe.camState = 'error'; Re.h.camDown('error', 'loading'); Re.run(15000);
    ok(i === 1 && !R.said[0].cut && R.cancels() === 0 && w.slice(i + 1, i + 4).join() === '삼,이,일' && Re.heard()[1] === w[i] && !Re.said[0].cut, `카메라를 켜지 못했다(권한 없음 · 시작 실패): 읽던 소개를 끊지 않고 그 뒤에 '${w[i]}', 그다음에 삼 · 이 · 일 (검토: 화면의 알림뿐이라 2~3m 떨어진 사람은 결과 화면에서야 알았다)`);
    const line = '카메라가 멈췄어요. 시간대로 이어 가요', R2 = rig(), P2 = R2.start(BR); R2.go(); R2.who.moving = true; R2.run(4000);
    R2.env.freeze = true; R2.run(4500); const early = P2.camState; R2.run(3000); const st1 = P2.camState, n1 = R2.calls.filter(c => c === 'camStart').length;
    P2.camState = 'on'; P2.frameAt = R2.now(); R2.run(7000); // 다시 연결됐다는데 영상은 여전히 오지 않는다: 또 멈춘 것으로 다루되 말은 되풀이하지 않는다
    ok(early === 'on' && st1 === 'stalled' && n1 === 2 && R2.calls.includes('camNote') && P2.camState === 'stalled' && R2.calls.filter(c => c === 'camStart').length === 3 && R2.heard().filter(t => t === line).length === 1, `카메라는 켜져 있다는데 판정이 5초 넘게 오지 않는다(분석이 죽음): 멈춘 카메라로 다룬다 — 알림 · '${line}' · 다시 연결. 다시 연결해도 안 오면 또 그렇게 다루되 말은 운동 하나에 한 번`);
    const R3 = rig(), P3 = R3.start(BR); R3.go(); R3.run(3000); R3.env.freeze = true; R3.env.shownAt = R3.now() + 4000; R3.run(8000); const a3 = P3.camState; R3.run(2500);
    const R4 = rig(), P4 = R4.start(BR); R4.go(); R4.run(3000); P4.camFile = true; R4.env.freeze = true; R4.run(9000);
    ok(a3 === 'on' && P3.camState === 'stalled' && P4.camState === 'on', '화면이 가려졌다 돌아온 직후 5초는 영상이 돌아오기를 기다린 뒤에 그렇게 다룬다. 영상 파일 연습은 그렇게 다루지 않는다'); }
  // --- 카메라 없이: 마지막 반복이 끝나는 순간 "여기까지" (첫날의 브릿지 50초 세트) ---
  { const R = rig({ cam: false }), P = R.start([{ id: 'bridge', sets: 2, sec: 50 }]); R.until(() => P.phase === 'work'); const t0 = R.now(); R.until(() => P.phase !== 'work');
    const inSet = R.said.filter(e => e.start != null && e.start >= t0 && e.start < t0 + 50000), fin = inSet.find(e => e.text === '여기까지'), last = inSet[inSet.length - 1];
    ok(fin && last === fin && Math.abs(fin.start - t0 - 44875) <= 120 && inSet[inSet.length - 2].text === '일' && inSet.slice(-4, -1).map(e => e.text).join('|') === jn('내리기+삼|이|일') && R.now() - t0 >= 50000 && R.now() - t0 < 50300 && P.cue.fin === 44875,
      `카메라 없는 브릿지 50초: '…내리기 삼 · 이 · 일' 뒤 ${fin && ((fin.start - t0) / 1000).toFixed(2)}초에 "여기까지", 세트는 지금처럼 50초에 끝난다 (검토: 마지막 수 뒤 5.8초 동안 말이 없고 그림은 한 번 더 가기 시작했다)`); }
  // --- 카메라 모드, 움직임을 보는 세트의 자투리: "여기까지"를 듣고 멈춘 사람의 세트가 남은 시간 뒤에 끝난다 (캣카우 보통 40초: 마지막 반복이 33.5초에 끝나고 6.5초가 남는다) ---
  { const R = rig(), P = R.start([{ id: 'catCow', sets: 1, sec: 40 }]); R.go(); R.who.moving = true; R.until(() => P.at >= P.cue.fin);
    const at = P.at, n0 = R.heard().length; R.who.moving = false; const took = R.until(() => P.phase !== 'work', 40000), after = R.heard().slice(n0);
    ok(P.cue.fin === 33500 && at < 33700 && P.phase === 'rate' && took >= 6000 && took <= 7000 && P.vdone === 40 && !after.includes('동작을 시작해요') && R.heard().includes('여기까지'), `카메라가 보는 캣카우 40초: 마지막 반복 뒤 "여기까지"를 듣고 시작 자세에서 쉬면 ${took / 1000}초 뒤(남은 6.5초)에 세트가 끝난다 — 인정 40초, '동작을 시작해요' 없이 (검토 뒤 확인: 전에는 2초를 남기고 서서 다시 움직여야 끝났다)`);
    const R2 = rig(), P2 = R2.start([{ id: 'catCow', sets: 1, sec: 40 }]); R2.go(); R2.who.moving = true; R2.until(() => P2.at >= P2.cue.fin); R2.who.moving = false; R2.who.pose = false; R2.run(12000);
    ok(P2.phase === 'work' && P2.left >= 4 && P2.cs <= 36, '자투리에서도 자세를 풀면(일어나 버림) 지금처럼 선다: 남은 시간이 가지 않는다'); }
  // --- 말하기(Voice): 기다리던 세는 말이 끝내 어떻게 됐는지 알려 준다 · 구간 이름은 조금 더 기다린다 ---
  { const R = rig(), V = R.V, f = []; const fate = k => ok2 => f.push(k + ':' + ok2);
    V.count('돌아오기', 0, 300, fate('a')); R.run(100); const r1 = V.count('일', 0, 300, fate('b')); const mid = f.join(); R.run(1500); // '돌아오기'는 0.83초: '일'은 0.3초 넘게 기다려야 한다 → 버려진다
    ok(r1 === true && mid === 'a:true' && f.join() === 'a:true,b:false' && String(R.heard()) === '돌아오기', "기다리게 된 세는 말은 true를 돌려주지만 '말했다'는 아니다: 실제로 말했는지 버려졌는지는 fate로 한 번 알려 준다 (검토: 기다리다 버려진 구간 이름을 들려준 것으로 적어, 다시 말할 기회가 사라졌다)");
    const R2 = rig(), g = []; R2.V.count('돌아오기'); R2.run(300); const r2 = R2.V.count(jn('두 번째, 뒤로+이'), 0, SC.CUE.NLATE, x => g.push(x)), r3 = R2.V.count('일', 0, SC.CUE.LATE, x => g.push('c' + x)); R2.run(2000);
    ok(SC.CUE.NLATE === 700 && r2 && r3 && String(g) === 'false,cfalse' && String(R2.heard()) === '돌아오기', '기다리는 세는 말은 하나뿐: 새 말이 자리를 차지하면 앞의 말은 버려졌다고 알린다');
    const R3 = rig(), k = []; R3.V.count('돌아오기'); R3.run(300); R3.V.count('두 번째, 뒤로', 0, SC.CUE.NLATE, x => k.push(x)); R3.run(2000);
    const R4 = rig(), k4 = []; R4.V.count('돌아오기'); R4.run(300); R4.V.count('두 번째, 뒤로', 0, SC.CUE.LATE, x => k4.push(x)); R4.run(2000);
    ok(String(k) === 'true' && String(R3.heard()) === '돌아오기,두 번째, 뒤로' && String(k4) === 'false' && String(R4.heard()) === '돌아오기', "구간 이름은 앞말이 0.7초 안에 끝나면 이어서 말한다(수는 0.3초): '돌아오기'가 0.5초 더 걸려도 '두 번째, 뒤로'가 빠지지 않는다");
    const R5 = rig(), k5 = []; R5.V.count('돌아오기'); R5.run(300); R5.V.count('멈춤', 0, 700, x => k5.push(x)); R5.V.say('휴식'); R5.V.count('가', 0, 700, x => k5.push('q' + x)); R5.V.stop(); R5.run(1000);
    const R6 = rig(), k6 = []; R6.V.count('돌아오기'); R6.run(300); R6.V.count('멈춤', 0, 700, x => k6.push(x)); R6.V.stop();
    ok(String(k5) === 'false' && String(k6) === 'false', '안내가 오거나 멈추면 기다리던 세는 말은 버려졌다고 알린다 (안내가 기다리는 동안의 세는 말은 받지 않는다: false)'); }
  // 끝 신호가 0.4초씩 늦게 오는 기기: 이지 락백의 '두 번째, 뒤로' … '마지막, 뒤로'가 빠지지 않는다
  { const R = rig({ cam: false, voice: { end: 'late', lag: 400 } }), P = R.start([{ id: 'rockback', sets: 1, sec: 40 }]); R.h.P().lv = 'easy'; P.side = 1; R.until(() => P.phase === 'work'); R.until(() => P.phase !== 'work');
    const w = R.heard(), back = w.filter(t => /뒤로/.test(t));
    ok(SC.repsIn('rockback', 'easy', 40) === 8 && back.length === 8 && back[0] === jn('시작, 뒤로+이') && back[1] === jn('두 번째, 뒤로+이') && back[7] === jn('마지막, 뒤로+이') && w.filter(t => t === '돌아오기').length === 8 && w.filter(t => t === jn('멈춤+이')).length === 8, `끝 신호가 0.4초 늦는 목소리: 락백 이지 40초의 '뒤로' 여덟 번이 모두 들린다 (검토: 첫 번 뒤로는 '돌아오기'만 되풀이됐다) → ${back.join(' · ')}`); }
  // 시작 신호만 오고 끝 신호가 오지 않는 기기: 세트를 여는 말이 그 뒤 3초를 막지 않고, 운동 소개도 처음 한 번만 넉넉히 기다린다
  { const R = rig({ voice: { end: 'never' } }), V = R.V; V.say(jn('시작, 올리기+이'), SC.CUE.RATE); R.run(1400); const r = V.count('일'); R.run(1000); const r2 = V.count(jn('멈춤+이'));
    ok(r === true && r2 === true && String(R.heard()) === jn('시작, 올리기+이,일,멈춤+이') && R.said[1].start - R.said[0].start <= 1375 + 150 && R.said[2].start - R.said[0].start === 2400, `시작 신호만 오는 기기: 여는 말 '시작, 올리기 이' 뒤의 '일 · 멈춤 이'가 나간다 — '일'은 여는 말의 어림(${SC.sayMs(jn('시작, 올리기+이'), SC.CUE.RATE)}ms + 0.15초)이 지나는 ${R.said[1].start - R.said[0].start}ms에 (검토: 여는 말이 3.9초 동안 '말하는 중'이라 세트마다 첫머리의 세는 말이 사라졌다)`);
    const intro = '첫 번째, 글루트 브릿지. 육 회, 위에서 이 초, 삼 초에 내리기.', est = SC.sayMs(intro, 1), R2 = rig({ voice: { end: 'never' } });
    R2.V.say(intro); R2.run(est * 2 + 1400); const g1 = R2.V.guiding(); R2.run(200); const g2 = R2.V.guiding(); R2.V.say(intro); R2.run(est * 1.3 + 600); const g3 = R2.V.guiding(); R2.run(200); const g4 = R2.V.guiding();
    const R3 = rig(); R3.V.say(intro); R3.run(est + 100); const e1 = R3.V.guiding(); R3.V.say(intro); R3.run(est * 1.3 + 900); const e2 = R3.V.guiding();
    ok(g1 === true && g2 === false && g3 === true && g4 === false && e1 === false && e2 === false, '시작 신호만 오는 기기: 첫 안내는 끝 신호를 넉넉히(어림의 2배 + 1.5초) 기다려 보고, 오지 않았으면 그 뒤로는 신호가 없는 기기처럼 어림(1.3배 + 0.7초)으로 센다 — 운동마다 준비가 15초로 늘어나고 삼 · 이 · 일이 사라지지 않게');
    const Rf = rig({ voice: { end: 'never' } }); Rf.V.say(intro); Rf.run(11000); const f1 = Rf.V.guiding(); Rf.V.free(); const f2 = Rf.V.guiding(), c1 = Rf.V.count('삼'); Rf.run(1000); Rf.V.say(intro); Rf.run(est * 1.3 + 900); const f3 = Rf.V.guiding();
    const Ra = rig({ voice: { k: 2.5 } }); Ra.V.count('이'); Ra.run(2000); Ra.V.say(intro); Ra.run(11000); Ra.V.free(); const a1 = Ra.V.guiding(), a2 = Ra.V.count('삼');
    ok(f1 === true && f2 === false && c1 === true && f3 === false && Rf.cancels() === 0 && a1 === true && a2 === false, '놓아주기(Voice.free): 끝 신호가 한 번도 온 적 없는 기기에서 기다릴 만큼 기다린 안내는 끝난 것으로 본다(끊지는 않는다) → 세는 말이 나간다. 끝 신호가 오는 기기의 느린 목소리는 놓아주지 않는다(정말 말하는 중이다)');
    const Rd = rig({ cam: false, voice: { end: 'never' } }), Pd = Rd.start(BR); Rd.until(() => Pd.phase === 'work'); const td = Rd.now(); Rd.run(2000);
    const wd = Rd.heard(), od = Rd.said.find(e => /^시작/.test(e.text || ''));
    ok(wd.slice(1, 6).join() === jn('삼,이,일,시작, 올리기+이,일') && od.start - td <= 50 && Rd.cancels() === 0, `시작 신호만 오는 기기의 첫 운동: 준비가 소개를 기다릴 만큼 기다린 뒤(열 번) 놓아주고 삼 · 이 · 일 · 시작 (검토: 첫 세트는 세는 말 없이 시작하고 '시작'이 2.4초 늦었다) → ${wd.slice(1, 6).join(' · ')}`);
    const R4 = rig(), V4 = R4.V; V4.say(jn('시작, 올리기+이'), SC.CUE.RATE); R4.run(SC.sayMs(jn('시작, 올리기+이'), SC.CUE.RATE) - 100); const q = V4.count('일'); R4.run(600); V4.say('긴 안내 문장입니다'); R4.run(200); const q2 = V4.count('이');
    ok(q === true && String(R4.heard().slice(0, 2)) === jn('시작, 올리기+이,일') && q2 === false, "여는 말이 막 끝나려는 참이면 세는 말은 0.3초까지 기다렸다 말한다(여는 말이 조금 늦게 나온 세트에서 첫 '일'이 빠지지 않게). 보통 속도의 안내 중에는 지금처럼 버린다"); }
  // --- 판정 · 시간표 · 화면의 작은 규칙들 ---
  { const on = { cam: true, state: 'on', file: false, age: 30, phase: 'work', rep: false }, still = { ok: true, good: false, idle: 'move', errs: [], msg: '동작을 시작해요', view: 'side' };
    const g0 = SC.gate({ ...on, fb: still }), g1 = SC.gate({ ...on, tail: true, fb: still }), g2 = SC.gate({ ...on, tail: true, fb: { ...still, lead: true } });
    ok(!g0.go && g0.why === 'idle' && g0.rest === false && g1.go && g1.rest === true && g1.msg === '' && !g1.undo && g2.go && g2.rest && !g2.undo && SC.gate({ ...on, tail: true, fb: { ...still, good: true, idle: null } }).rest === false, '부르는 마지막 반복이 끝난 뒤의 자투리(tail): 자세는 그대로인데 움직임만 없는 것은 쉬는 것(rest)으로 보아 간다 ("여기까지"라고 해 놓고 \'동작을 시작해요\'라고 하지 않는다. 무르지도 않는다)');
    ok(!SC.gate({ ...on, tail: true, fb: { ...still, idle: null } }).go && !SC.gate({ ...on, tail: true, fb: { ...still, ok: false, view: 'none' } }).go && !SC.gate({ ...on, tail: true, fb: { ...still, errs: ['x'] } }).go && !SC.gate({ ...on, tail: true, fb: { ...still, idle: 'pose' } }).go && !SC.gate({ ...on, tail: true, rep: true, target: 6, reps: 2, fb: still }).go && SC.gate({ ...on, tail: true, state: 'off', fb: still }).kind === null,
      '자투리에서도 자세가 풀리거나 · 화면 밖이거나 · 자세 오류가 있으면 선다. 반복 세트와 꺼진 카메라에는 상관없다');
    ok(/const isLost = fb => P\.phase === 'work' && !P\.paused && !!fb\.ok && fb\.good === false && !fb\.errs\.length && !resting\(fb\);/.test(app) && /const resting = fb => !!P && P\.phase === 'work' && !!SC\.gate\(\{ \.\.\.gateIn\(\), reps: P\.cr, fb \}\)\.rest;/.test(app) && /: resting\(fb\) \? `\$\{SC\.CUE\.FIN\} · 잠깐 쉬어요` : fb\.msg\)\);/.test(app) && /cls = fb\.good \|\| resting\(fb\) \? 'ok' : 'no';/.test(app),
      "화면: 자투리에서 쉬는 동안에는 '멈췄다'고 보지 않는다 — 안내 줄은 '여기까지 · 잠깐 쉬어요', 큰 숫자는 인정되는 색 그대로, '동작을 시작해요'를 말하지 않는다");
    ok(/tail: P\.phase === 'work' && !!P\.cue && P\.at >= P\.cue\.fin \}\);/.test(app) && /const o = SC\.cueOf\(cur\(\)\.id, P\.lv, cur\(\)\.sec, P\.gk === 'reps'\);\s*const c = P\.cue = \{ o, fin: SC\.cueFin\(o\),/.test(app) && /c\.fin = SC\.cueFin\(c\.o\);/.test(app), '화면: 자투리인지는 세트 시계가 SC.cueFin을 지났는지로 본다 (시간표가 바뀌면 다시 셈한다)'); }
  { const o = SC.cueOf('bridge', 'normal', 50), go3 = SC.cueWords(o, -1, 50000).find(w => w.r === 3 && w.go), p = t => { const w = SC.cuePh(o, t); return w ? w.name + '@' + w.of : null; };
    ok(p(0) === '올리기@375' && p(3000) === '멈춤@2375' && p(5000) === '내리기@4375' && p(go3.at - 1) === '내리기@11875' && p(go3.at) === '올리기@15375' && SC.cuePh(SC.cueOf('bridge', 'easy', 40), 0) === null && SC.cuePh(SC.cueOf('plank', 'normal', 30), 5000) === null && SC.cuePh(null, 0) === null,
      '세트 시계의 그 자리에 말하고 있을 구간(SC.cuePh): 무른 뒤 그 자리부터 다시 셀 때 그 구간의 이름부터 들려준다 → ' + [0, 3000, 5000].map(p).join(' · '));
    ok([0, 0.5, 0.99, 1, 1.5, 2, 2.99].map(e => SC.chipCount(e, 3)).join('') === '3332211' && [0, 1, 2, 2.2].map(e => SC.chipCount(e, 2.3)).join('') === '2111' && SC.chipCount(0.4, 0.5) === 1 && [0, 1, 2, 3, 3.9].map(e => SC.chipCount(e, 4)).join('') === '43211' && SC.chipCount(-1, 3) === 3 && [0, 1, 1.4].map(e => SC.chipCount(e, 1.5)).join('') === '211' && SC.chipCount(0, 1.3) === 1 && [0, 1, 6, 6.9].map(e => SC.chipCount(e, 7)).join('') === '7611',
      "템포 칩의 수는 목소리처럼 거꾸로 센다(v7.3. v7.1은 올려 세었다): 3초 구간은 3 · 2 · 1('내리기 삼 · 이 · 일'과 같은 순간에 바뀐다), 목소리가 세지 않는 자리(뒤로 0.4초가 안 남는 초)는 처음부터 세지 않는다 → 2.3초 구간은 2 · 1");
    const tempo = app.slice(app.indexOf('function updTempo('), app.indexOf('/* ---------- 수평계'));
    ok(/const cut = P\.cue && P\.cue\.o && !P\.cue\.o\.metro \? P\.cue\.o\.sec - \(P\.at \/ 1000 - sg\[1\]\) : Infinity;\s*const n = SC\.chipCount\(sg\[1\], Math\.min\(sg\[2\], cut\)\), h = sg\[0\] \+ n;/.test(tempo) && /u < e1 \? \[ex\.mv\[0\], u - lead, a\] : u < e2 \? \['멈춤', u - e1, b\] : u < e3 \? \[ex\.mv\[1\], u - e2, c\] : rest\(u - e3\)/.test(tempo) && !/Math\.ceil/.test(tempo) && /if \(P\.cue && P\.at >= P\.cue\.fin\) \{ if \(el\.dataset\.h !== 'fin'\) \{ el\.dataset\.h = 'fin'; el\.innerHTML = el2\.innerHTML = `<b>\$\{SC\.CUE\.FIN\}<\/b>`; \} return; \}/.test(tempo),
      '화면: 템포 칩의 수는 SC.chipCount 하나가 정한다(구간에서 지난 초와 구간의 길이 → 남은 초: 목소리와 같은 셈. 세트의 끝이 자르는 구간은 세트에 남는 시간이 그 길이다). 자투리에는 구간 대신 "여기까지"만 보여 준다');
    ok(/: Math\.min\(P\.at, P\.cue \? P\.cue\.fin : Infinity\)\) : L \?/.test(app) && /Math\.min\(n, \(P\.gk === 'reps' \? P\.cr : Math\.floor\(P\.at \/ per \* ex\.per\)\) \+ 1\) \+ '\/' \+ n/.test(app), '화면: 자투리에는 그림이 마지막 반복이 끝난 자리에 머문다(한 번 더 가기 시작하지 않는다). 카메라가 이끄는 반복 세트의 그림 밑 n/N은 인정된 횟수 다음 번'); }
  { const it = (id, lv, cam) => SC.spoken(SC.introText(id, lv, 40, true, cam, false));
    ok(it('singleLeg', 'easy', false) === '한발 밸런스, 골반 수평. 새 동작이에요. 한쪽 무릎을 들어 한발로 서기, 든 쪽 골반이 떨어지지 않게. 양 어깨도 수평 유지.' && /카메라에 등을 보이고 서기/.test(it('singleLeg', 'easy', true)) && it('rockback', 'normal', false) === '내전근 락백. 새 동작이에요. 네발 자세에서 한 다리를 옆으로 곧게 뻗기. 등을 평평하게 둔 채 엉덩이를 뒤꿈치 쪽으로 보내기.' && /카메라 쪽 다리/.test(it('rockback', 'normal', true)) && it('clamshell', 'easy', false) === '클램쉘. 새 동작이에요. 옆으로 누워 무릎 사십오 도. 발은 붙인 채 위쪽 무릎만 열기.'
      && Object.keys(EX).every(id => SC.LEVEL_KEYS.every(lv => !/카메라/.test(it(id, lv, false)) && it(id, lv, false).split('. ').length >= 4)), '새 동작의 소개: 카메라 없이 하는 운동에서는 설명 줄의 카메라 이야기를 읽지 않는다(괄호 속 · 쉼표로 붙은 마디는 그것만 빼고, 줄 전체가 그 이야기면 다음 줄을 읽는다). 카메라 모드에서는 그대로');
    const lines = Object.keys(EX).flatMap(id => SC.LEVEL_KEYS.flatMap(lv => { const x = SC.exAt(id, lv); return [x.name, ...x.cues, x.cue || '']; })), sp = SC.spoken;
    ok(sp('클럽(또는 막대)을 잡고 어드레스 자세로 서기') === '클럽을 잡고 어드레스 자세로 서기' && sp('밴드를 옆쪽(문고리 등)에 걸고') === '밴드를 옆쪽, 문고리 등에 걸고' && sp('네발 자세(손은 어깨 아래)에서 내쉬기') === '네발 자세, 손은 어깨 아래에서 내쉬기' && sp('공(작은 것)이 좋아요') === '공이 좋아요' && sp('자세 (팔은 옆)가슴을 펴기') === '자세, 팔은 옆가슴을 펴기' && sp('플랭크 (골반 말기). 45초 유지.') === '플랭크, 골반 말기. 사십오 초 유지.'
      && !lines.some(t => /, [^,.]*[가-힣](?:을|를|이|가|은|는|과|와)(?= )/.test(sp(t)) && /\)(?:을|를|이|가|은|는|과|와)/.test(t)), "말로 옮기기: 괄호 바로 뒤에 받침을 타는 조사(을 · 를 · 이 · 가 …)가 붙으면 괄호 속은 읽지 않는다 — 쉼표로 풀면 '클럽, 또는 막대을'처럼 조사가 어긋난다(검토). 그 밖의 괄호는 지금처럼 쉼표로 → " + sp(EX.address.cues[0])); }
  ok(/if \(P\.phase === 'prep' && P\.left === 4 && P\.iw >= SC\.CUE\.INTRO\) Voice\.free\(\);/.test(app) && /if \(Voice\.guiding\(\)\) Voice\.free\(\);[^\n]*\n\s*P\.ready = true;/.test(app) && /free\(\) \{ if \(cur && !cur\.clip && cur\.long && !ends\) \{ noEnd = true; done\(cur\); \} \},/.test(app), '화면(글자): 준비가 안내를 기다릴 만큼 기다렸으면(카메라 없이 · 카메라로 인식된 뒤 모두) 끝 신호 없는 안내를 놓아준다');
  ok(/if \(g\.kind === 'reps' && isLastWork\(\) && !P\.hinted && !\(P\.cue && P\.cue\.rep\)\) \{/.test(app) && /if \(how === 'wait'\) return;/.test(app.slice(app.indexOf('function cueRepSay('), app.indexOf('function hintNext('))) && /b\.scrollIntoView\(\{ block: 'center' \}\); P\.outScroll = true;/.test(app) && /if \(was && !P\.stall\) scrollBack\(\);/.test(app) && /unstall\(\); scrollBack\(\); \}/.test(app.slice(app.indexOf('function clearAuto('), app.indexOf('const camGate'))),
    "화면(글자): '두 번 남았어요'는 인정된 횟수가 말할 차례를 기다리는 동안 미루고, 인정된 횟수는 세는 말 사이에 끼우지 않고(wait), 내린 화면은 세트가 다시 가거나 단계가 바뀔 때 되돌린다");

  /* ----- v7.3 거꾸로 세기: 운동 화면을 돌려 듣는다 (가짜 말하기 · 가짜 시계). 들은 말과 그 시각은 가짜 목소리의 것이다: 말의 길이는 앱의 어림(SC.sayMs) 그대로, 끝 신호가 오는 기기.
   *       실제 아이폰의 목소리가 어림보다 빠른지 느린지, '올리기 이'가 어떻게 들리는지는 여기서 알 수 없다.
   *       CUE_LOG=1 이면 두 세트(보통 브릿지 · 하드 버드독)에서 들은 말을 시각과 함께 적고, CUE_SWEEP=1 이면 느린 목소리의 표를 적는다 ----- */
  // 들은 수가 참인가: 운동 중에 들은 수(이름에 붙은 수 · 수만 말한 것)마다, 그 수가 들리기 시작한 순간의 세트 시계에서 그 구간의 남은 초(SC.cueLeft = 템포 칩의 수)와 같은지 본다 → 틀린 것들
  const SINO = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => (k ? SC.sinoKo(k) : '')), J = SC.CUE.JOIN;
  const numIn = t => { const k = SINO.findIndex((x, i) => i && (t === x || t.endsWith(J + x))); return k > 0 ? { k, pre: t === SINO[k] ? '' : t.slice(0, t.length - (J + SINO[k]).length) } : null; };
  const untrue = (R, o, from = 0) => { const names = SC.cueWords(o, -1, 300000).filter(w => w.of != null && !w.count), bad = [];
    for (const e of R.said) { if (e.cancel || e.start == null || e.start < from || e.ph !== 'work') continue; const n = numIn(e.text); if (!n) continue;
      const at = e.at + (n.pre ? SC.sayMs(n.pre + J, e.rate) * R.M.k : 0), ph = names.filter(w => w.of <= at).pop();
      if (!ph || at >= ph.to || (n.pre && !n.pre.endsWith(ph.name)) || SC.cueLeft(ph, at) !== n.k) bad.push(`${e.text}@${Math.round(e.at)}`); }
    return bad; };
  // 세트 하나를 듣는다: 세트가 시작된 때부터 끝날 때까지 들은 말 [{ text, t 말이 나오기 시작한 때의 세트 시계(ms: 틀의 그림 한 장이 50ms라 그 눈금으로 적힌다) }]. t0 = 세트 시계가 0이던 때
  const hearSet = (R, P) => { R.until(() => P.phase === 'work', 60000); const t0 = R.now() - P.at, o = P.cue.o; R.until(() => P.phase !== 'work', 120000); const t1 = R.now();
    return { t0, o, sec: Math.round((t1 - t0) / 1000), words: R.said.filter(e => !e.cancel && e.start != null && e.ph === 'work' && e.start >= t0 && e.start <= t1).map(e => ({ text: e.text, t: e.start - t0 })) }; };
  const stamp = ws => ws.map(w => `${w.text} ${(w.t / 1000).toFixed(2)}`).join(' · ');
  // 세트 시계가 at에 닿을 때까지 그림 한 장(50ms)씩 보낸다 (시계가 서 있어도 끝없이 돌지 않게 200초까지만)
  const clockTo = (R, P, at) => { for (let i = 0; i < 4000 && P.at < at; i++) R.run(50); };
  // --- 보통 브릿지 한 세트 · 하드 버드독 한 세트: 시간표의 말이 하나도 빠지지 않고 그 차례대로 들리고, 들은 수는 모두 그 순간의 남은 초다 ---
  { const R = rig({ cam: false }), P = R.start([{ id: 'bridge', sets: 2, sec: 50 }]), S1 = hearSet(R, P), tt = SC.cueWords(S1.o, -1, 50000), all = R.heard(), i0 = all.indexOf(S1.words[0].text), before = all.slice(i0 - 3, i0).join();
    ok(before === '삼,이,일' && S1.words.map(w => w.text).join('|') === tt.map(w => w.text).join('|') && S1.words.slice(0, 9).map(w => w.text).join('|') === jn('시작, 올리기+이|일|멈춤+이|일|내리기+삼|이|일|두 번째, 올리기+이|일') && S1.words.slice(-8).map(w => w.text).join('|') === jn('마지막, 올리기+이|일|멈춤+이|일|내리기+삼|이|일|여기까지') && S1.sec === 50,
      `보통 브릿지 50초(카메라 없이)를 듣는다: "삼, 이, 일" 뒤에 ${S1.words.slice(0, 9).map(w => w.text).join(' · ')} … ${S1.words.slice(-8).map(w => w.text).join(' · ')} — 시간표의 말 ${tt.length}개가 모두 그 차례대로`);
    const lag = S1.words.map((w, i) => w.t - tt[i].at), bad = untrue(R, S1.o, S1.t0);
    ok(!bad.length && S1.words.filter(w => numIn(w.text)).length === 6 * 7 && Math.max(...lag) <= 100 && Math.min(...lag) >= 0, `들은 수 ${S1.words.filter(w => numIn(w.text)).length}개(여섯 번 × '올리기 이 · 일 · 멈춤 이 · 일 · 내리기 삼 · 이 · 일')가 모두 그 순간의 남은 초이고(구간의 남은 초 = 템포 칩의 수), 말마다 시간표의 때에서 ${Math.round(Math.max(...lag))}ms 안에 나온다(틀의 그림 한 장이 50ms) ` + bad.join(' / '));
    if (process.env.CUE_LOG) console.log('     [보통 브릿지 50초] ' + stamp(S1.words)); }
  { const R = rig({ cam: false }), P = R.start([{ id: 'birdDog', sets: 1, sec: 45 }]); R.until(() => P.phase === 'prep'); P.lv = 'hard'; const S1 = hearSet(R, P), tt = SC.cueWords(S1.o, -1, 45000), lag = S1.words.map((w, i) => w.t - (tt[i] ? tt[i].at : 0)), bad = untrue(R, S1.o, S1.t0);
    ok(SC.exAt('birdDog', 'hard').tp.join('-') === '2-6-2-0.5' && S1.words.map(w => w.text).join('|') === tt.map(w => w.text).join('|') && S1.words.slice(0, 11).map(w => w.text).join('|') === jn('시작, 뻗기+이|일|멈춤+육|오|사|삼|이|일|돌아오기+이|일|두 번째, 뻗기+이') && !bad.length && Math.max(...lag) <= 100 && Math.min(...lag) >= 0,
      `하드 버드독 45초(2-6-2)를 듣는다: ${S1.words.slice(0, 11).map(w => w.text).join(' · ')} … — 말 ${tt.length}개가 모두 들리고 수는 모두 참이다. 가장 긴 이름과 수("돌아오기 이": 어림 ${SC.sayMs(jn('돌아오기+이'), SC.CUE.RATE)}ms) 뒤의 "일"도 제때(${Math.round(Math.max(...lag))}ms 안) ` + bad.join(' / '));
    if (process.env.CUE_LOG) console.log('     [하드 버드독 45초 · 첫 쪽] ' + stamp(S1.words)); }
  // --- 어림한 목소리로는 어느 운동 × 난이도에서도 수가 버려지지 않는다: 가장 긴 세트(75초 · 정적 스트레칭이 아니므로 모두 75초까지)와 짧은 세트(20초)를 실제 화면 코드로 듣는다 ---
  { const lost = [], late = { name: 0, num: 0, who: '' }; let sets = 0, heardN = 0, numN = 0;
    for (const id in EX) for (const lv of SC.LEVEL_KEYS) { if (!SC.exAt(id, lv).tp) continue;
      for (const sec of [20, 75]) { const R = rig({ cam: false }), P = R.start([{ id, sets: 1, sec }]); P.lv = lv; const S1 = hearSet(R, P), tt = SC.cueWords(S1.o, -1, sec * 1000); sets++; heardN += S1.words.length; numN += S1.words.filter(w => numIn(w.text)).length;
        if (S1.words.map(w => w.text).join('|') !== tt.map(w => w.text).join('|')) { if (lost.length < 4) lost.push(`${id}@${lv} ${sec}초: ${tt.filter(w => !S1.words.some(x => x.text === w.text && Math.abs(x.t - w.at) < 800)).map(w => w.text + '@' + Math.round(w.at)).slice(0, 3).join(' ')}`); continue; }
        const bad = untrue(R, S1.o, S1.t0); if (bad.length && lost.length < 4) lost.push(`${id}@${lv} ${sec}초 틀린 수 ${bad.slice(0, 3).join(' ')}`);
        S1.words.forEach((w, i) => { const d = w.t - tt[i].at, k = tt[i].count ? 'num' : 'name'; if (d > late[k]) { late[k] = d; if (k === 'num') late.who = `${id}@${lv} "${tt[i - 1].text}" 뒤의 "${w.text}"`; } }); } }
    ok(!lost.length && sets > 120 && numN > 3000 && late.num <= SC.CUE.LATE && late.name <= 100, `어림한 목소리(끝 신호가 오는 기기)로 모든 템포 운동 × 난이도의 20초 · 75초 세트 ${sets}개를 듣는다: 시간표의 말 ${heardN}개가 하나도 버려지지 않고, 들은 수 ${numN}개(이름에 붙은 수 · 수만 말한 것)는 모두 그 순간의 남은 초다. 가장 늦게 나온 수는 ${Math.round(late.num)}ms(${late.who}. 틀의 그림 한 장 50ms를 더한 값), 이름은 ${Math.round(late.name)}ms 안 ` + lost.join(' / ')); }
  // --- 목소리가 어림보다 느리면: 먼저 빠지는 것은 수다. 이름(여는 말 · 차례 · 구간 이름 · "여기까지")은 빠지지 않는다 ---
  { const run = k => { const R = rig({ cam: false, voice: { k } }), P = R.start([{ id: 'bridge', sets: 1, sec: 50 }]), S1 = hearSet(R, P), tt = SC.cueWords(S1.o, -1, 50000), names = tt.filter(w => !w.count), got = S1.words.filter(w => !/^[일이삼사오육칠팔구]$/.test(w.text));
      return { names: names.map(w => w.text).join('|') === got.map(w => w.text).join('|'), nn: names.length, nums: tt.filter(w => w.count).length, heard: S1.words.length - got.length, lag: Math.round(Math.max(...got.map((w, i) => (names[i] ? w.t - names[i].at : Infinity)))), off: untrue(R, S1.o, S1.t0).length, first: S1.words.slice(0, 8).map(w => w.text).join(' · ') }; };
    const a = run(1), b = run(1.3), c = run(1.7);
    ok(a.names && b.names && c.names && a.heard === a.nums && a.off === 0 && b.heard < a.nums && c.heard < b.heard && c.heard > 0 && b.lag <= SC.CUE.NLATE + 50 && c.lag <= SC.CUE.NLATE + 50,
      `느린 목소리(보통 브릿지 50초 · 이름 ${a.nn}개 · 수 ${a.nums}개): 이름은 1.3배 · 1.7배 느려도 하나도 빠지지 않고(말하기 시작하는 때는 ${b.lag}ms · ${c.lag}ms 안), 수가 먼저 빠진다 — 수만 말하는 말 ${a.heard} → ${b.heard}(1.3배) → ${c.heard}(1.7배)개. 다만 말이 길어진 만큼 이름에 붙은 수는 늦게 들린다: 들릴 때 이미 지나간 수 ${a.off} → ${b.off} → ${c.off}개. 1.3배: ${b.first} … / 1.7배: ${c.first} …`); }
  // --- 느린 목소리의 표 (CUE_SWEEP=1 node tests/session.test.js 일 때만 · 1분쯤 걸린다): 모든 템포 운동 × 난이도 × 세트 시간(15~75초)을 목소리 빠르기 1 · 1.3 · 1.7배로 듣고 무엇이 빠지고 늦는지 적는다.
  //     이음말(CUE.JOIN)이나 목소리를 바꾼 뒤에 다시 돌려 본다. 가짜 목소리의 표다: 실제 기기의 목소리가 어림보다 얼마나 느린지는 이 표가 말해 주지 않는다 ---
  if (process.env.CUE_SWEEP) for (const k of [1, 1.3, 1.7]) {
    const tot = { sets: 0, names: 0, nameLost: 0, nums: 0, numLost: 0, off: 0, start: 0, land: 0 }, lostBy = {}, noName = [], worst = { start: '', land: '' };
    for (const id in EX) for (const lv of SC.LEVEL_KEYS) { if (!SC.exAt(id, lv).tp) continue;
      for (let sec = 15; sec <= 75; sec += 5) { const R = rig({ cam: false, voice: { k } }), P = R.start([{ id, sets: 1, sec }]); P.lv = lv; const S1 = hearSet(R, P), tt = SC.cueWords(S1.o, -1, sec * 1000); tot.sets++; tot.off += untrue(R, S1.o, S1.t0).length;
        let j = 0; // 시간표의 말을 차례대로, 들은 말과 짝짓는다(같은 글자 · 제때에서 0.8초 안)
        tt.forEach((w, i) => { let m = -1; for (let q = j; q < S1.words.length && S1.words[q].t <= w.at + 800; q++) if (S1.words[q].text === w.text && S1.words[q].t >= w.at - 100) { m = q; break; }
          if (m >= 0) j = m + 1;
          if (w.count) { tot.nums++; if (m < 0) { tot.numLost++; const key = `${id}@${lv} "${tt[i - 1].text}" 뒤의 "${w.text}"`.replace(/"[^",]*번째, /, '"N번째, '); lostBy[key] = (lostBy[key] || 0) + 1; } return; }
          tot.names++;
          // 이름은 글자가 달라져도(따라잡기: '내리기 이') 그 구간 안에서 들리면 들은 것이다
          const any = m >= 0 ? S1.words[m] : S1.words.find(x => (w.name ? x.text.includes(w.name) : x.text === w.text) && x.t >= w.at - 100 && x.t < (w.to || w.at + 1500));
          if (!any) { tot.nameLost++; if (noName.length < 6) noName.push(`${id}@${lv} ${sec}초 ${w.text}@${Math.round(w.at)}`); return; }
          const d = Math.round(any.t - w.at); if (d > tot.start) { tot.start = d; worst.start = `${id}@${lv} ${any.text}`; }
          if (w.lead && m >= 0) { const land = Math.round(any.t + w.lead * k - w.of); if (land > tot.land) { tot.land = land; worst.land = `${id}@${lv} ${w.text}`; } } }); } }
    const top = Object.entries(lostBy).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([t, n]) => `${t} ×${n}`).join(' · ');
    console.log(`     [목소리 ${k}배 느림 · 세트 ${tot.sets}개] 이름 ${tot.names}개 가운데 못 들은 것 ${tot.nameLost} · 수만 말하는 말 ${tot.nums}개 가운데 버려진 것 ${tot.numLost} · 들릴 때 이미 지나간 수 ${tot.off} · 이름이 가장 늦게 시작한 것 ${tot.start}ms(${worst.start}) · 차례 뒤의 이름이 구간 시작보다 가장 늦게 들린 것 ${tot.land}ms(${worst.land})`);
    if (top) console.log('       많이 버려진 수: ' + top);
    if (noName.length) console.log('       못 들은 이름: ' + noName.join(' / '));
  }
  // --- 멈췄다 이어 갈 때(일시정지 · 단계별 보기 뒤의 3초): 이름을 그때의 남은 초와 함께 다시 들려주고, 이미 지나간 수 · 방금 말한 수는 다시 말하지 않는다 (브릿지 보통: 내리기 4.375~7.375초) ---
  { const go = at => { const R = rig({ cam: false }), P = R.start([{ id: 'bridge', sets: 1, sec: 45 }]); R.until(() => P.phase === 'work', 60000); clockTo(R, P, at); return { R, P }; };
    const after = (x, n0) => x.R.said.filter((e, i) => i >= n0 && !e.cancel && e.start != null).map(e => e.text);
    const pause = (at, ms = 3000) => { const x = go(at); x.R.h.togglePause(); x.R.run(ms); const n0 = x.R.said.length, t1 = x.R.now(); x.R.h.togglePause(); clockTo(x.R, x.P, 8900); return { w: after(x, n0), bad: untrue(x.R, x.P.cue.o, t1), quiet: x.R.said.filter(e => !e.cancel && e.start > t1 - ms + 300 && e.start < t1).length }; };
    const p1 = pause(4500), p2 = pause(4900), p3 = pause(5600), p4 = pause(6500);
    ok(p1.w.join('|') === jn('내리기+삼|이|일|두 번째, 올리기+이|일') && p2.w.join('|') === jn('내리기+이|일|두 번째, 올리기+이|일') && p3.w.join('|') === jn('내리기+이|일|두 번째, 올리기+이|일') && p4.w.join('|') === jn('두 번째, 올리기+이|일') && ![p1, p2, p3, p4].some(p => p.bad.length || p.quiet),
      `3초 구간(내리기)에서 멈췄다 이어 간다: 0.1초 지난 데서 → ${p1.w.slice(0, 3).join(' · ')} / 0.5초 지난 데서 → ${p2.w.slice(0, 2).join(' · ')}('삼'은 수가 들릴 때 이미 지나간 수다. '이'를 두 번 말하지 않는다) / 1.2초 지난 데서 → ${p3.w.slice(0, 2).join(' · ')} / 0.9초 남은 데서 → 다음 이름(${p4.w[0]})을 기다린다. 들은 수는 모두 그 순간의 남은 초이고, 멈춰 있는 동안에는 말이 없다 ` + [p1, p2, p3, p4].flatMap(p => p.bad).join(' / '));
    // 단계별 보기를 닫았다(P.resume: 3 · 2 · 1을 세고 이어 간다 — tick의 그 갈래). 2초 멈춤(2.375~4.375초)의 0.3초 지난 데서 열었다
    const x = go(2700); x.P.paused = true; x.R.V.stop(); x.P.cue.heard = null; x.R.run(2000); const n0 = x.R.said.length, t1 = x.R.now(); x.P.resume = 3; let wait = 0; while (x.P.paused && wait < 9000) { x.R.run(50); wait += 50; } clockTo(x.R, x.P, 5500);
    const w = after(x, n0), bad = untrue(x.R, x.P.cue.o, t1);
    ok(w.join('|') === jn('멈춤+이|일|내리기+삼|이') && !bad.length && wait > 2000 && wait <= 3000 && x.R.said.slice(n0).every(e => e.cancel || e.start >= t1 + wait - 50), `단계별 보기를 닫고 3 · 2 · 1 뒤(${wait / 1000}초. 그동안은 말이 없다) 이어 간다(2초 멈춤의 0.3초 지난 데서): ${w.join(' · ')} ` + bad.join(' / ')); }
  // --- (검토) 안내 뒤에서 기다렸다 나오는 구간 이름: 이름은 0.7초까지 기다렸다 말한다 → 글자는 말하게 된 그때 정한다(SC.cueSay). 기다리기 전에 정한 수를 그대로 말하면 이미 지나간 수가 들린다 ---
  //     보통 브릿지: 올리기 0.375~2.375 · 멈춤 ~4.375 · 내리기 ~7.375 · 두 번째 올리기 7.875~9.875. 안내의 길이는 앱의 어림(인식됐어요 1.1초 · 음성 안내를 켰어요 1.67초 · 허리가 꺾였어요, 갈비뼈를 내려요 2.99초)
  { const hear = (at0, guide, cam) => { const R = rig(cam ? {} : { cam: false }), P = R.start([{ id: 'bridge', sets: 1, sec: 45 }]); if (cam) { R.go(); R.who.moving = true; R.until(() => P.at >= 5600); R.credit(); } else R.until(() => P.phase === 'work', 60000);
      clockTo(R, P, at0); const t1 = R.now(), n0 = R.said.length; R.V.say(guide); clockTo(R, P, 11500); const ws = R.said.filter((e, i) => i > n0 && !e.cancel && e.start != null);
      return { w: ws.map(e => e.text).join('|'), at: ws.map(e => e.at), g: R.said[n0].text, bad: untrue(R, P.cue.o, t1) }; };
    // 이름("내리기 삼" · 4.375초)이 안내 뒤에서 0.43초 · 0.63초 기다린다: 이름을 말하는 0.65초 뒤 '수'가 들릴 때는 구간이 1.08초 · 1.28초 갔다 → "내리기 이". 그 뒤의 '이'는 다시 말하지 않고 '일'은 제 자리에
    const a = hear(3700, '인식됐어요'), a2 = hear(3900, '인식됐어요');
    ok(a.g === '인식됐어요' && a.w.startsWith(jn('내리기+이|일|두 번째, 올리기+이|일')) && a2.w.startsWith(jn('내리기+이|일|두 번째, 올리기+이|일')) && a.at[0] >= 4750 && a.at[0] <= 4850 && a2.at[0] >= 4950 && a2.at[0] <= 5050 && !a.bad.length && !a2.bad.length,
      `안내("인식됐어요") 뒤에서 0.4~0.6초 기다렸다 나온 이름: "내리기 삼"이 아니라 "${a.w.split('|')[0]}" — 수가 들릴 때는 3초 구간이 1초 넘게 갔다. 이어서 ${a.w.split('|').slice(1, 3).join(' · ')} (검토: '삼'이 2초 남았을 때 들렸다) ` + a.bad.concat(a2.bad).join(' / '));
    // 이름을 못 들려준 구간의 '이' 자리(5.375초)에서 이름과 함께 말할 것이 안내 뒤에서 0.5초 기다린다(안내 4.2~5.87초): 수가 들릴 때(6.52초)는 1초 남짓 남는다 → 이름만. '일'은 제 자리(6.375초. 이름이 끝나는 6.52초에)
    const b = hear(4200, '음성 안내를 켰어요');
    ok(b.w.startsWith(jn('내리기|일|두 번째, 올리기+이|일')) && b.at[0] >= 5800 && b.at[0] <= 5900 && !b.bad.length, `수만 말할 자리의 이름이 안내("음성 안내를 켰어요") 뒤에서 0.5초 기다렸다 나온다: "내리기 이"가 아니라 "${b.w.split('|')[0]}" · ${b.w.split('|')[1]} (검토: '이'가 0.68초 남았을 때 들렸다) ` + b.bad.join(' / '));
    // 긴 안내(3.9~6.89초)가 '일' 자리(6.375초)까지 덮었다: 그 자리의 이름은 0.5초 기다렸지만 구간이 0.49초밖에 안 남았고 다음 이름이 0.17초 뒤다 → 말하지 않는다. 다음 이름 "두 번째, 올리기 이"가 제때(7.06초) 나온다
    const c = hear(3900, '허리가 꺾였어요, 갈비뼈를 내려요');
    ok(c.w.startsWith(jn('두 번째, 올리기+이|일|멈춤+이')) && c.at[0] <= 7100 && !c.bad.length, `끝나 가는 구간의 이름은 뒤늦게 말하지 않는다: 긴 안내 뒤에 바로 "${c.w.split('|')[0]}"(세트 시계 ${c.at[0]}ms: 제때) (검토: "내리기"가 구간이 끝나기 0.35초 전에 나와 다음 "두 번째, 올리기 이"를 0.5초 밀었고, 그 '이'는 1초 남았을 때 들렸다) ` + c.bad.join(' / '));
    // 차례를 붙인 이름(7.06초에 말하기 시작할 "두 번째, 올리기 이")이 안내(5.9~7.57초) 뒤에서 0.51초 기다린다: 수는 1.34초 뒤(8.91초)에 들린다 = 2초 구간의 1.03초째 → "두 번째, 올리기". '일'은 제 자리(8.875초)에
    const d = hear(5900, '음성 안내를 켰어요');
    ok(d.w.startsWith(jn('두 번째, 올리기|일|멈춤+이|일')) && d.at[0] >= 7500 && d.at[0] <= 7600 && d.at[1] >= 8850 && d.at[1] <= 8950 && !d.bad.length, `차례를 붙인 이름이 안내 뒤에서 0.5초 기다렸다 나온다: "${d.w.split('|')[0]}" · ${d.w.split('|')[1]} — 수 없이 이름만 말하고 '일'을 제 자리에서 센다 ` + d.bad.join(' / '));
    // 카메라가 이끄는 반복 세트: 인정된 횟수와 한마디로 묶은 이름("한 번, 올리기 이" · 7.18초에 말하기 시작할 것)이 안내(6.7~7.8초) 뒤에서 0.62초 기다린다 → 수는 8.96초 = 구간의 1.09초째에 들린다 → "한 번, 올리기" · '일'
    const e = hear(6700, '인식됐어요', true);
    ok(e.w.startsWith(jn('한 번, 올리기|일|멈춤+이|일')) && !e.bad.length, `인정된 횟수와 묶은 이름이 안내 뒤에서 기다렸다 나온다: "${e.w.split('|')[0]}" · ${e.w.split('|')[1]} (묶은 이름의 수도 말하게 된 때에 정한다) ` + e.bad.join(' / '));
    // 묶은 이름의 수가 2 이상으로 줄었을 때(3초 구간): 그 수를 '들려준 수'로 적어 두어 같은 수를 또 세지 않는다. 스플릿 스쿼트 보통(3-2-2): 내려가기 0.375~3.375 · 멈춤 ~5.375 · 올라오기 ~7.375 · 다음 내려가기 7.875~10.875.
    //   5.6초에 인정된 '한 번'은 7.18초에 "한 번, 내려가기 삼"으로 말하기 시작할 것인데, 안내("좋아요" 6.85~7.57초) 뒤에서 0.39초 기다린다 → 수는 8.91초 = 구간의 1.03초째에 들린다 → "한 번, 내려가기 이". 8.875초의 '이'는 다시 말하지 않고 '일'(9.875초)을 센다
    { const fold = at0 => { const R = rig(); R.env.Coach.REPS.push('splitSquat'); const P = R.start([{ id: 'splitSquat', sets: 1, sec: 45 }]); R.go(); R.who.moving = true; R.until(() => P.at >= 5600); R.credit(); clockTo(R, P, at0); const t1 = R.now(), n0 = R.said.length; R.V.say('좋아요'); clockTo(R, P, 12500);
        return { w: R.said.filter((x, i) => i > n0 && !x.cancel && x.start != null).map(x => x.text).join('|'), bad: untrue(R, P.cue.o, t1) }; }, f1 = fold(6850), f2 = fold(6900), f0 = fold(6750);
      ok(SC.exAt('splitSquat', 'normal').tp.join('-') === '3-2-2-0.5' && f1.w.startsWith(jn('한 번, 내려가기+이|일|멈춤+이|일')) && f2.w.startsWith(jn('한 번, 내려가기+이|일|멈춤+이|일')) && f0.w.startsWith(jn('한 번, 내려가기+삼|이|일|멈춤+이')) && !f1.bad.length && !f2.bad.length && !f0.bad.length,
        `인정된 횟수와 묶은 3초 구간의 이름이 0.4초 기다렸다 나온다: "${f1.w.split('|')[0]}" · ${f1.w.split('|')[1]} — 줄여 말한 수('이')를 제 자리에서 또 세지 않는다(0.3초만 기다렸으면 "${f0.w.split('|').slice(0, 3).join(' · ')}" 그대로) ` + f1.bad.concat(f2.bad, f0.bad).join(' / ')); }
    // (v7.4) 묶은 말이 그 이름의 자리를 지난 뒤에야 나올 때: 시간표는 그 자리를 지나며 '들려준 수'를 처음 정한 수(삼)로 적어 두었다 → 실제로 말한 수(이)로 고쳐 적는다(cueRepSay의 끝). 그러지 않으면 '이'를 제 자리에서 또 센다
    //   하드 90/90 전환(3-3-3-3 · 카메라가 이끈다): 넘기기 2.25~5.25 · 멈춤 5.25~8.25. 안내("좋아요" 4.6~5.32초)가 읽히는 4.7초에 인정된 '한 번'은 안내 뒤에서 0.62초 기다려 5.32초(멈춤의 자리 5.25초를 지난 뒤)에 나온다
    //   → 수는 구간의 1초째를 넘겨 들린다 → "한 번, 멈춤 이". 6.25초의 '이'는 다시 말하지 않고 '일'(7.25초)을 센다
    { const R = rig(); R.env.Coach.REPS.push('hip9090'); const P = R.start([{ id: 'hip9090', sets: 1, sec: 60 }], 'hard'); R.go(); R.who.moving = true; clockTo(R, P, 4600); const t1 = R.now(), n0 = R.said.length; R.V.say('좋아요'); clockTo(R, P, 4700); R.credit(); clockTo(R, P, 5400);
      const num = P.cue.num, heard = P.cue.heard; clockTo(R, P, 8000); const ws = R.said.filter((x, i) => i > n0 && !x.cancel && x.start != null), bad = untrue(R, P.cue.o, t1);
      ok(SC.exAt('hip9090', 'hard').tp.join('-') === '3-3-3-3' && P.lv === 'hard' && P.gk === 'reps' && ws.map(x => x.text).join('|') === jn('한 번, 멈춤+이|일') && ws[0].at > 5250 && ws[0].at <= 5350 && heard === 5250 && num === 2 && !bad.length,
        `묶은 말이 그 이름의 자리(5.25초)를 지나 ${ws[0] ? (ws[0].at / 1000).toFixed(2) : '?'}초에 나온다: "${ws.map(x => x.text).join('" · "')}" — 들려준 수를 실제로 말한 수(${num})로 적어, 줄여 말한 '이'를 제 자리에서 또 세지 않는다 ` + bad.join(' / ')); }
    // (v7.4) 안내 뒤에서 기다리던 구간 이름은 그 사이에 세트가 끝났거나(쉬는 시간) 멈췄거나 운동 화면이 닫혔으면 말하지 않는다: 이름의 글자는 말하게 된 때에 정하고(cueFrame), 그때 다시 본다.
    //   "내리기 삼"(4.375초)이 안내("인식됐어요" 3.7~4.8초) 뒤에서 기다리는 4.5초에, 말하기는 멈추지 않고(Voice.stop 없이) 상태만 바꾼다 → 2초 동안 더 나오는 말이 없고 오류도 없다. 그대로 두면 4.8초에 "내리기 이"가 나온다
    { const wait = how => { const R = rig({ cam: false }), P = R.start([{ id: 'bridge', sets: 1, sec: 45 }]); R.until(() => P.phase === 'work', 60000); clockTo(R, P, 3700); const n0 = R.said.length; R.V.say('인식됐어요'); clockTo(R, P, 4500);
        const held = !R.V.idle(); if (how === 'drop') R.h.drop(); else if (how === 'rest') P.phase = 'rest'; else if (how === 'paused') P.paused = true;
        let err = ''; try { R.run(2000); } catch (e) { err = String((e && e.message) || e); }
        return { held, err, idle: R.V.idle(), w: R.said.filter((e, i) => i > n0 && !e.cancel && e.start != null).map(e => e.text).join('|') }; };
      const as = wait(''), drop = wait('drop'), rest = wait('rest'), paused = wait('paused'), quiet = x => x.held && !x.err && x.w === '' && x.idle, tell = x => (x.err ? '오류: ' + x.err : x.w ? `"${x.w}"` : '말 없음');
      ok(as.held && as.w === jn('내리기+이|일') && quiet(drop) && quiet(rest), `안내 뒤에서 기다리던 이름: 그대로면 "${as.w.split('|')[0]}"가 나오고, 그 사이에 운동 화면이 닫혔으면 ${tell(drop)} · 쉬는 시간이 됐으면 ${tell(rest)}`);
      ok(quiet(paused), `안내 뒤에서 기다리던 이름: 그 사이에 멈췄으면 ${tell(paused)}`); }
    // 어느 때에 어떤 안내가 끼어들어도(세트 시계 1~12초, 0.1초마다 × 안내 세 가지): 그 뒤로 듣는 수는 모두 그 순간의 남은 초다
    const lies = []; let runs = 0;
    for (const g of ['인식됐어요', '음성 안내를 켰어요', '허리가 꺾였어요, 갈비뼈를 내려요']) for (let at0 = 1000; at0 <= 12000; at0 += 100) { const R = rig({ cam: false }), P = R.start([{ id: 'bridge', sets: 1, sec: 45 }]); R.until(() => P.phase === 'work', 60000); clockTo(R, P, at0); const t1 = R.now(); R.V.say(g); clockTo(R, P, 17000); runs++;
      const u = untrue(R, P.cue.o, t1); if (u.length && lies.length < 6) lies.push(`${g.slice(0, 5)}@${at0}: ${u.join()}`); }
    ok(!lies.length && runs === 333, `안내가 세트의 어느 때에 끼어들어도(${runs}가지): 그 뒤에 듣는 수는 모두 그 순간의 남은 초다 (검토 전의 코드에서는 53가지에서 지나간 수가 들렸다) ` + lies.join(' / ')); }
  // --- 음성 안내를 운동 중에 켠다 · 읽던 소개 때문에 여는 말이 늦는다 · 카메라가 이끄는 세트가 서 있다가 다시 간다 ---
  { const R = rig({ cam: false, voiceOn: false }), P = R.start([{ id: 'birdDog', sets: 1, sec: 45 }]); R.until(() => P.phase === 'prep'); P.lv = 'hard'; R.until(() => P.phase === 'work', 60000); clockTo(R, P, 2500);
    const silent = R.said.length; R.env.S.voice = true; R.h.introRedo('음성 안내를 켰어요'); const t1 = R.now(); clockTo(R, P, 10500);
    const w = R.heard(), bad = untrue(R, P.cue.o, t1);
    ok(silent === 0 && w.join('|') === jn('음성 안내를 켰어요|멈춤+사|삼|이|일|돌아오기+이|일|두 번째, 뻗기+이') && !bad.length, `음성 안내를 끈 채 하던 세트에서 켠다(하드 버드독의 6초 멈춤, 0.1초 지난 데서): 켰다는 말이 끝난 뒤 이름과 그때의 남은 초부터 → ${w.slice(1, 6).join(' · ')} ` + bad.join(' / ')); }
  { const R = rig({ cam: false }); R.start([{ id: 'bridge', sets: 1, sec: 45 }]); const len = SC.sayMs(R.said[0].text, 1); R.run(len - 1000); const P = R.h.P(), t1 = R.now(); R.h.advance(); clockTo(R, P, 5500);
    const w = R.said.filter(e => !e.cancel && e.start >= t1).map(e => e.text), op = R.said.find(e => /^시작/.test(e.text || '')), bad = untrue(R, P.cue.o, t1);
    ok(!R.said[0].cut && op.at >= 900 && op.at <= 1100 && w.join('|') === jn('시작, 올리기|멈춤+이|일|내리기+삼|이') && !bad.length, `운동 소개가 1초 더 읽히는 동안 세트가 시작됐다: 여는 말은 소개 뒤(세트 시계 ${op.at}ms)에 "${w[0]}" — 수가 들릴 때는 올리기가 1초 남짓 남는다: 수 없이 이름만, 지나간 '일'도 말하지 않는다 → ${w.join(' · ')} ` + bad.join(' / ')); }
  { const R = rig(), P = R.start([{ id: 'openBook', sets: 1, sec: 35 }]); P.side = 1; R.go(); R.who.moving = true; clockTo(R, P, 600);
    R.who.pose = false; let still = 0, at0 = -1; for (let i = 0; i < 60; i++) { R.run(50); if (P.at === at0) still += 50; at0 = P.at; } const held = P.at, n0 = R.said.length, t1 = R.now(); R.who.pose = true; clockTo(R, P, 4600);
    const w = R.said.filter((e, i) => i >= n0 && !e.cancel && e.start != null).map(e => e.text), bad = untrue(R, P.cue.o, t1);
    ok(P.gk === 'time' && SC.exAt('openBook', 'normal').tp.join('-') === '3-2-2-0.5' && still >= 1500 && held >= 1500 && held <= 1800 && w.join('|') === jn('열기+이|일|멈춤+이|일') && !bad.length,
      `카메라가 이끄는 세트(오픈북 3-2-2)가 ${still / 1000}초 서 있다가 다시 간다(3초 열기의 ${((held - 375) / 1000).toFixed(1)}초 지난 데서): 이름과 그때의 남은 초부터 → ${w.join(' · ')} ` + bad.join(' / ')); }
  // --- '바로 시작'으로 소개를 끊고 연 세트(여는 말이 0.26초 늦다): 긴 이름으로 여는 세트에서도 수가 버려지지 않고, 들은 수는 모두 참이다 ---
  { const press = id => { const R = rig({ cam: false }), P = R.start([{ id, sets: 1, sec: 40 }]); R.run(3000); const t1 = R.now(), n0 = R.said.length; R.h.advance(true); clockTo(R, P, 4700); return { w: R.said.filter((e, i) => i >= n0 && !e.cancel && e.start != null).map(e => e.text), bad: untrue(R, P.cue.o, t1), cut: R.said[0].cut }; };
    const a = press('splitSquat'), b = press('bridge');
    ok(a.cut && a.w.join('|') === jn('시작, 내려가기+이|일|멈춤+이|일') && !a.bad.length && b.w.join('|') === jn('시작, 올리기|일|멈춤+이|일|내리기+삼') && !b.bad.length,
      `'바로 시작'으로 연 스플릿 스쿼트(3초 내려가기): ${a.w.join(' · ')} — 여는 말이 그 수가 들릴 때의 남은 초('이')를 말하고 그 뒤의 '일'이 제 자리에 온다 (시간표 그대로 '삼'을 말하면 바로 뒤의 '이'가 0.4초 늦어 버려진다). 브릿지: ${b.w.join(' · ')} ` + a.bad.concat(b.bad).join(' / ')); }
  // --- 음성 안내가 꺼져 있으면 아무 말도 없고, 세트의 길이와 운동 시간은 켠 때와 같다 (달라지는 것은 템포 칩의 방향뿐이다) ---
  { const one = voiceOn => { const R = rig({ cam: false, voiceOn }), P = R.start([{ id: 'bridge', sets: 2, sec: 50 }]); R.until(() => P.phase === 'work', 60000); const t0 = R.now(), a0 = P.act; R.until(() => P.phase !== 'work', 120000); return { len: R.now() - t0, act: P.act - a0, said: R.said.length, next: P.phase }; };
    const on = one(true), off = one(false);
    ok(off.said === 0 && on.said > 40 && on.len === off.len && on.act === off.act && on.act === 50 && on.next === 'rest' && off.next === 'rest', `음성 안내를 끄면 아무 말도 없다(말 ${off.said}개). 세트의 길이(${off.len / 1000}초) · 운동 시간(${off.act}초) · 다음 단계는 켠 때와 같다`); }
  // --- (v7.3) 목소리: 운동 화면의 진행 안에서 — 무엇으로 말하든 '언제 무엇을 말하는지'는 그대로다. 기본 목소리가 소리를 내지 않는 기기에서도 세트는 들린다 ---
  { const one = o => { const R = rig({ cam: false, ...o }), P = R.start([{ id: 'bridge', sets: 1, sec: 50 }]); R.until(() => P.phase === 'work', 60000); R.until(() => P.phase !== 'work', 120000); return R; };
    const sig = R => JSON.stringify(R.said.map(e => (e.cancel ? ['x', e.t] : [e.text, e.t, e.start, e.rate]))), voice = R => [...new Set(R.said.filter(e => !e.cancel).map(e => e.voice + '/' + e.lang))].join();
    const none = one({}), ios = one({ voices: [...EN, ...ELO] }), yuna = one({ voices: [...ELO, YUNA] }), mine = one({ voices: [...ELO, YUNA], vox: SC.voiceKey(ELO[3]) });
    ok(none.heard().length > 40 && sig(ios) === sig(none) && sig(yuna) === sig(none) && sig(mine) === sig(none) && voice(ios) === 'null/ko-KR' && voice(yuna) === 'Yuna/ko-KR' && voice(mine) === ELO[3].name + '/ko-KR',
      `브릿지 한 세트(말 ${none.heard().length}개): 목록이 기계음뿐이면 모든 말이 목소리 없이 언어(ko-KR)만, Yuna가 있으면 모두 Yuna, 고른 목소리가 있으면 모두 그것 — 말과 그 시각은 어느 경우나 목록이 없을 때와 똑같다`);
    // 끝 신호를 주지 않는 기기(시작 신호만) · 끝 신호가 늦는 기기 · 느린 목소리: 언어만 준 말이 들리는 한 넘어가지 않는다
    const never = one({ voices: ELO, voice: { end: 'never' } }), never0 = one({ voice: { end: 'never' } }), late = one({ voices: ELO, voice: { end: 'late', lag: 400 } }), slow = one({ voices: ELO, voice: { k: 1.7 } }), slow0 = one({ voice: { k: 1.7 } });
    ok(voice(never) === 'null/ko-KR' && sig(never) === sig(never0) && voice(late) === 'null/ko-KR' && voice(slow) === 'null/ko-KR' && sig(slow) === sig(slow0) && never.cancels() === never0.cancels(),
      `끝 신호를 주지 않는 기기(시작 신호만) · 끝 신호가 0.4초 늦는 기기 · 어림보다 1.7배 느린 목소리: 한 세트 내내 목소리를 정하지 않은 채 그대로다 (끊은 횟수도 목록이 없을 때와 같다: ${never.cancels()}번)`); }
  { // 목소리를 정하지 않으면 소리가 나지 않는 기기: 운동 소개에 2초 동안 신호가 없으면 목록의 첫 목소리로 소개를 다시 읽고, '삼, 이, 일'부터 세트의 모든 말이 그 목소리로 들린다
    const base = rig({ cam: false }), P0 = base.start([{ id: 'bridge', sets: 1, sec: 50 }]); base.until(() => P0.phase === 'work', 60000); base.until(() => P0.phase !== 'work', 120000);
    const R = rig({ cam: false, voices: ELO, voice: { mute: true } }), P = R.start([{ id: 'bridge', sets: 1, sec: 50 }]), t0 = R.said[0].t, intro = R.said[0].text; R.until(() => P.phase === 'work', 60000); R.until(() => P.phase !== 'work', 120000);
    const sp = R.said.filter(e => !e.cancel), x = R.said[1], re = R.said[2];
    ok(sp[0].voice === null && sp[0].start === null && x.cancel && x.t - t0 === SC.VOX.FIRST && re.text === intro && re.voice === EDDY && re.start - t0 >= SC.VOX.FIRST + 250 && re.start - t0 <= SC.VOX.FIRST + 300 && sp.slice(1).every(e => e.voice === EDDY && e.lang === 'ko-KR' && e.start != null) && R.heard().join('|') === base.heard().join('|') && R.cancels() === 1,
      `기본 목소리가 소리를 내지 않는 기기에서 시작한 운동: ${SC.VOX.FIRST / 1000}초 뒤(그 화면의 첫 말이다) 소개를 목록의 첫 목소리(${EDDY.split(' ')[0]})로 다시 읽고(${re.start - t0}ms째), 그 뒤 '삼, 이, 일' · 여는 말 · 세는 말 ${sp.length - 2}개가 모두 그 목소리로 들린다. 들은 말은 보통 기기와 같다`);
    // 그 2초가 차는 때에 화면이 가려져 있으면 결론을 내지 않는다(그 말로는). 다시 보인 뒤의 말에서 새로 본다
    const H = rig({ cam: false, voices: ELO, voice: { mute: true } }), V = H.V; H.env.S.voice = true; V.say(intro); H.run(SC.VOX.FIRST - 100); H.env.document.hidden = true; H.run(2000); const c1 = H.cancels(); H.env.document.hidden = false; V.stop(); H.run(500); V.say(intro); H.run(SC.VOX.WAIT + 400);
    const hs = H.said.filter(e => !e.cancel);
    ok(c1 === 0 && hs.length === 3 && hs[0].voice === null && hs[1].voice === null && hs[2].voice === EDDY && hs[2].text === intro, '안전장치: 지켜보는 시간이 차는 때에 화면이 가려져 있으면 넘어가지 않는다. 다시 보인 뒤의 말을 새로(2초) 지켜본다'); }
}

// 36) v7.3 목소리 고르기 (SC.voicePick): 목록(브라우저가 내주는 그대로)과 저장된 선택 → 말할 목소리(null = 정하지 않고 언어만) + 설정 화면의 목록. 견본 목록은 위(33 앞)의 ELO · YUNA · EN
{
  const P = SC.voicePick, key = SC.voiceKey, nm = r => (r.voice ? r.voice.name : null), labels = r => r.list.map(x => x.label + (x.robot ? '*' : '')).join('|');
  // 아이폰: 한국어가 Eloquence 여덟 가지뿐 → 정하지 않는다(null). v7.1의 규칙(목록의 첫 한국어 목소리)이면 Eddy였다
  { const r = P([...EN, ...ELO], ''); ok(r.voice === null && r.key === '' && r.forced === false && labels(r) === 'Eddy*|Flo*|Grandma*|Grandpa*|Reed*|Rocko*|Sandy*|Shelley*' && r.list.every((x, i) => x.key === ELO[i].voiceURI), '아이폰 같은 목록(한국어는 기계음 여덟 가지뿐): 목소리를 정하지 않는다(null → 기기의 기본 한국어 목소리). 설정의 목록에는 여덟 가지가 기계음으로 표시된다'); }
  { const a = P([...ELO, YUNA], ''), b = P([YUNA, ...ELO], ''), c = P([...EN, ...ELO.slice(0, 5), YUNA, ...ELO.slice(5)], '');
    ok(a.voice === YUNA && b.voice === YUNA && c.voice === YUNA && [a, b, c].every(r => r.key === '' && r.list[0].label === 'Yuna' && !r.list[0].robot && r.list.length === 9 && r.list.slice(1).every(x => x.robot)), '기계음 + Yuna(목록의 앞 · 뒤 · 가운데 어디든): Yuna. 돌려주는 것은 목록에 있던 그 객체이고, 설정의 목록은 기계음이 아닌 것부터'); }
  // 기계음 가려내기: voiceURI의 eloquence, 또는 괄호 앞의 이름(사파리는 voiceURI가 이름과 같을 수 있다). 이름이 비슷하기만 한 것은 아니다
  { const byUri = { name: '어떤 목소리', lang: 'ko-KR', voiceURI: 'com.apple.Eloquence.ko-KR.Whoever' }, byName = n => ({ name: n, lang: 'ko-KR', voiceURI: n }), R = SC.voiceRobot;
    ok(ELO.every(R) && R(byUri) && R(byName('Eddy (한국어(대한민국))')) && R(byName('grandma')) && R(byName('Shelley（한국어）')) && R(byName('Rocko [ko-KR]')) && R({ name: 'Zarvox', lang: 'ko-KR' }) && !R(YUNA) && !R(byName('Eddyson')) && !R(byName('Sandy Kim')) && !R(byName('Yuna (Eddy)')) && !R({ name: 'Google 한국의', lang: 'ko-KR' }) && !R({}) && P([byName('Eddy (한국어(대한민국))'), byName('Flo (한국어(대한민국))')], '').voice === null,
      '기계음: voiceURI에 eloquence(대소문자 무관)가 있거나 괄호 앞의 이름이 여덟 가지 가운데 하나(voiceURI가 이름과 같은 목록에서도) · 장난 목소리. 이름이 비슷하기만 한 목소리는 아니다'); }
  // 같은 것이 두 번(사파리): 한 번만. 이름이 같은 다른 목소리는 번호를 붙여 구분한다
  { const twin = { ...YUNA }, plain = { name: 'Yuna', lang: 'ko-KR', voiceURI: 'Yuna' }, other = { name: 'Yuna', lang: 'ko-KR', voiceURI: 'com.apple.ttsbundle.Yuna-compact' };
    const r = P([...ELO, ...ELO, YUNA, twin], ''), s = P([plain, { ...plain }, plain], ''), t = P([YUNA, other], '');
    ok(r.list.length === 9 && r.voice === YUNA && s.list.length === 1 && s.voice === plain && s.list[0].key === 'Yuna' && labels(t) === 'Yuna|Yuna 2' && t.list[0].key !== t.list[1].key && t.voice === YUNA, '같은 목소리가 두 번 나오는 목록: 한 번만 보여 주고 처음 것을 쓴다. 이름은 같고 열쇠가 다른 목소리는 번호를 붙인다(Yuna · Yuna 2)'); }
  { const all = [P([], ''), P(null, ''), P(undefined, ''), P('x', ''), P({}, ''), P([null, 3, 'ko-KR', {}], ''), P(EN, ''), P([], 'x', true)];
    ok(all.every(r => r.voice === null && r.key === '' && r.forced === false && r.list.length === 0), '빈 목록 · 목록이 아닌 것 · 한국어가 없는 목록: null(언어만), 설정의 목록은 비어 있다'); }
  // 데스크톱 크롬: 인터넷이 필요한 'Google 한국의'와 기기 안의 'Microsoft Heami' → 기기 안의 것. 인터넷이 필요한 것뿐이면 그것
  { const G = { name: 'Google 한국의', lang: 'ko-KR', voiceURI: 'Google 한국의', localService: false, default: false }, H = { name: 'Microsoft Heami - Korean (Korean)', lang: 'ko-KR', voiceURI: 'Microsoft Heami - Korean (Korean)', localService: true, default: true };
    const en = { name: 'Google US English', lang: 'en-US', voiceURI: 'Google US English', localService: false, default: false }, a = P([en, G, H], ''), b = P([H, en, G], ''), c = P([en, G], '');
    ok(a.voice === H && b.voice === H && c.voice === G && labels(a) === 'Google 한국의 · 온라인|Microsoft Heami - Korean' && a.list[1].key === 'Microsoft Heami - Korean (Korean)', '데스크톱 크롬(Google 한국의 = 인터넷 필요 · Microsoft Heami = 기기 안): 순서와 상관없이 기기 안의 것. 인터넷이 필요한 것뿐이면 그것을 쓰고, 목록에는 온라인이라고 적는다'); }
  // 안드로이드: 기기 안의 한국어 목소리 하나(lang이 ko_KR). voiceURI가 없으면 열쇠는 이름|언어
  { const A = { name: '한국어 대한민국', lang: 'ko_KR', voiceURI: '한국어 대한민국', localService: true, default: false }, bare = { name: 'Korean', lang: 'ko' }, r = P([{ name: 'English United States', lang: 'en_US', voiceURI: 'English United States', localService: true }, A], ''), s = P([bare], '');
    ok(r.voice === A && r.list.length === 1 && r.list[0].key === '한국어 대한민국' && r.list[0].label === '한국어 대한민국' && s.voice === bare && s.list[0].key === 'Korean|ko' && P([bare], 'Korean|ko').key === 'Korean|ko', '안드로이드 같은 목록(기기 안의 한국어 목소리 하나 · ko_KR): 그 목소리. voiceURI가 없으면 이름|언어가 열쇠'); }
  // 음질: 프리미엄 > 고품질 > 보통 > compact (이름이나 voiceURI에 적힌 것. 한글 표기도). 기기 안의 것이 음질보다 먼저, 같으면 목록 순서
  { const v = (name, uri, local = true) => ({ name, lang: 'ko-KR', voiceURI: uri, localService: local }), C = v('Yuna', 'com.apple.voice.compact.ko-KR.Yuna'), O = v('Sora', 'com.apple.speech.synthesis.voice.sora'), E = v('Yuna (Enhanced)', 'com.apple.voice.enhanced.ko-KR.Yuna'), Pm = v('Yuna (Premium)', 'com.apple.voice.premium.ko-KR.Yuna');
    const Ek = v('유나(고품질)', 'yuna-e'), Pk = v('유나(프리미엄)', 'yuna-p'), O2 = v('Minsu', 'minsu'), Rp = v('Jian (Premium)', 'jian-remote', false), all = [C, O, E, Pm];
    const perms = [[0, 1, 2, 3], [3, 2, 1, 0], [1, 3, 0, 2], [2, 0, 3, 1]].map(p => p.map(i => all[i]));
    ok(perms.every(l => P([...ELO, ...l], '').voice === Pm) && P([C, O, E], '').voice === E && P([E, O, C], '').voice === E && P([C, O], '').voice === O && P([O, C], '').voice === O && P([C], '').voice === C && P([C, Ek], '').voice === Ek && P([Ek, Pk], '').voice === Pk && P([O, O2], '').voice === O && P([O2, O], '').voice === O2 && P([Rp, C], '').voice === C && P([Rp], '').voice === Rp,
      '음질: 프리미엄 > 고품질 > 보통 > compact(순서와 상관없이 · 한글 표기도). 음질이 같으면 목록 순서, 인터넷이 필요한 프리미엄보다 기기 안의 compact가 먼저');
    ok(labels(P([C, E, Pm, Rp], '')) === 'Yuna|Yuna · 고품질|Yuna · 프리미엄|Jian · 프리미엄 · 온라인', '설정의 이름: 괄호 앞의 이름 + 음질(고품질 · 프리미엄) + 온라인'); }
  // 저장된 선택: 목록에 있으면 그대로(기계음이어도), 없으면 자동. 엉뚱한 값도 자동
  { const kE = key(ELO[5]), a = P([...ELO, YUNA], kE), b = P([...ELO, YUNA], key(YUNA)), c = P(ELO, kE), gone = P([...ELO, YUNA], 'com.apple.voice.premium.ko-KR.Gone'), gone2 = P(ELO, 'com.apple.voice.compact.ko-KR.Yuna');
    ok(a.voice === ELO[5] && a.key === kE && b.voice === YUNA && b.key === key(YUNA) && c.voice === ELO[5] && gone.voice === YUNA && gone.key === '' && gone2.voice === null && gone2.key === '' && [3, {}, [], null, undefined, true, 'Yuna'].every(w => { const r = P([...ELO, YUNA], w); return r.voice === YUNA && r.key === ''; }),
      '저장된 선택이 목록에 있으면 그대로 쓴다(Yuna가 있어도 고른 기계음 Rocko로). 목록에서 사라졌으면 자동(Yuna, 없으면 null)이고 key는 빈 글자. 열쇠가 아닌 값도 자동'); }
  // 한국어가 아닌 목소리는 보지 않는다: en · ja, 그리고 ko로 시작하지만 한국어가 아닌 kok(콘칸어). ko · ko-KR · ko_KR · KO-kr은 한국어
  { const L = lang => ({ name: 'V ' + lang, lang, voiceURI: 'v:' + lang }), r = P([L('en-US'), L('ja-JP'), L('kok-IN'), L('kok'), L('zh-KO'), L(''), { name: 'no lang' }, { name: 'num', lang: 5 }], ''), k = ['ko', 'ko-KR', 'ko_KR', 'KO-kr', 'ko-Kore-KR'].map(l => P([L('en-US'), L(l)], '').voice);
    ok(r.voice === null && r.list.length === 0 && k.every(v => v && /^v:ko/i.test(v.voiceURI)) && P([...EN, YUNA], key(EN[0])).voice === YUNA && P([...EN, YUNA], key(EN[0])).key === '', '한국어가 아닌 목소리(en · ja · kok · lang 없음)는 고르지도 보여 주지도 않는다. 저장된 선택이 다른 언어의 목소리여도 쓰지 않는다'); }
  // must(언어만 주면 소리가 나지 않는 기기로 드러났다): 좋은 목소리가 없을 때만 목록의 첫 한국어 목소리를(기계음이어도)
  { const a = P([...EN, ...ELO], '', true), b = P([...ELO, YUNA], '', true), c = P(EN, '', true), d = P(ELO, key(ELO[6]), true), e = P([ELO[2], ELO[0]], 'gone', true);
    ok(a.voice === ELO[0] && a.forced === true && a.key === '' && b.voice === YUNA && b.forced === false && c.voice === null && c.forced === false && d.voice === ELO[6] && d.forced === false && d.key === key(ELO[6]) && e.voice === ELO[2] && e.forced === true && P(ELO, '', false).voice === null,
      'must: 기계음뿐인 목록에서는 목록의 첫 한국어 목소리(Eddy)를 준다(forced). Yuna가 있으면 Yuna, 고른 것이 있으면 고른 것, 한국어가 없으면 여전히 null'); }
  // 열쇠는 그대로 저장할 수 있는 글자다(SC.okVox를 거쳐도 그대로): 태그로 읽힐 글자와 제어 문자를 빼고 VOX.MAX자까지. 목록은 받은 것을 건드리지 않는다
  { const nasty = [{ name: '<img src=x onerror=alert(1)>', lang: 'ko-KR', voiceURI: '"><script>x</script>' }, { name: 'a'.repeat(500), lang: 'ko-KR', voiceURI: 'u'.repeat(500) }, { name: "탭\t줄\n'`&", lang: 'ko-KR' }], src = [...ELO, YUNA, ...nasty], copy = src.slice(), r = P(src, '');
    ok(r.list.length === 12 && r.list.every(x => x.key && SC.okVox(x.key) === x.key && x.key.length <= SC.VOX.MAX && !/[<>&"'`\u0000-\u001f]/.test(x.key) && x.label.length <= 60) && new Set(r.list.map(x => x.key)).size === 12 && r.list.every(x => P(src, x.key).key === x.key) && src.every((v, i) => v === copy[i]) && JSON.stringify(Object.keys(r).sort()) === '["forced","key","list","voice"]' && JSON.stringify(Object.keys(r.list[0])) === '["key","label","robot"]',
      `열쇠: 저장해도 되는 글자만(${SC.VOX.MAX}자까지), 목소리마다 다르고, 그 열쇠로 다시 찾으면 그 목소리다. 받은 목록의 순서는 건드리지 않는다. 돌려주는 모양 { voice, key, forced, list: [{ key, label, robot }] }`); }
  // 설정의 '목소리' 줄 (app.js의 voxRow · voxOpts · voxHelp · voxFill을 그 글자 그대로 돌린다)
  { const esc = appFn('t => String(t).replace(/[&<>"]/g', {}, '[c]));'), list = P([...ELO, YUNA, { name: '<b>"굵게"</b>', lang: 'ko-KR', voiceURI: 'x"y' }], '').list;
    let cur = { has: true, list, key: list[2].key, forced: false };
    const env = { esc, voxH: '', voxLate: false, Voice: { voices: () => cur } }; env.voxHelp = appFn('function voxHelp(forced) {', env); env.voxOpts = appFn('function voxOpts(v) {', env);
    const row = appFn('function voxRow() {', env), html = row(), opts = [...html.matchAll(/<option value="([^"]*)"( selected)?>([^<]*)<\/option>/g)].map(m => m[1] + (m[2] ? '!' : '') + '=' + m[3]);
    ok(/^<div class="set vox"><label for="voxSel">목소리<\/label><button class="btn ghost" id="voxTry" aria-label="목소리 들어 보기">들어 보기<\/button><span class="selw"><select id="voxSel" aria-describedby="voxD">.*<\/select><\/span><small class="st" id="voxD" aria-live="polite">자동은 기기의 기본 한국어 목소리예요 · 아이폰은 웹 앱에 목소리를 몇 가지만 내줘요<\/small><\/div>$/.test(html) && opts.length === 11 && opts[0] === '=자동 · 기기 기본 목소리' && opts[1] === `${key(YUNA)}=Yuna` && opts[2] === 'xy=&lt;b&gt;&quot;굵게&quot;&lt;/b&gt;' && opts[3] === `${key(ELO[0])}!=Eddy · 기계음` && opts.filter(o => /!=/.test(o)).length === 1 && opts.slice(3).every(o => / · 기계음$/.test(o)) && !/<b>/.test(html),
      "설정의 '목소리' 줄: 이름표(label for) · 선택 칸(설명 줄과 이어짐) · 설명 줄은 바뀌면 화면 읽기에 알린다(aria-live) · '들어 보기' 버튼(이름: 목소리 들어 보기). 첫 칸은 '자동 · 기기 기본 목소리', 그다음 한국어 목소리(기계음은 '· 기계음'), 지금 쓰이는 선택에 표시. 목소리 이름의 태그 글자는 글자로만 보인다");
    cur = { has: false, list: [], key: '', forced: false }; const hidden = row(); cur = { has: true, list: [], key: '', forced: true }; const forced = row();
    ok(hidden === '' && /<small class="st" id="voxD" aria-live="polite">기본 목소리가 응답하지 않아 목록의 첫 목소리로 말해요<\/small>/.test(forced) && (forced.match(/<option/g) || []).length === 1, "말하기 기능이 없는 브라우저에서는 '목소리' 줄을 그리지 않는다. 기본 목소리가 응답하지 않아(신호가 없었다 · 오류로 답했다) 목록의 것으로 말하는 중이면 설명 줄이 그렇게 알린다 — '소리가 나지 않는다'고 하지 않는다(검토: 첫 말이 늦게 시작했을 뿐인 기기에서는 틀린 말이었다)");
    // 목록이 나중에 왔다(voxFill): 그 줄만 고친다. 고르는 중(선택 칸에 초점)이면 목록은 그대로 두고, 목록이 그대로면 다시 그리지 않는다
    cur = { has: true, list: [], key: '', forced: false }; row(); let sets = 0; const sel = { set innerHTML(v) { sets++; this.h = v; }, h: env.voxH }, help = { textContent: env.voxHelp(false) };
    const env2 = Object.assign(env, { $: q => (q === '#voxSel' ? sel : q === '#voxD' ? help : null), document: { activeElement: null }, setTxt: (el, t) => { if (el && el.textContent !== t) el.textContent = t; } }), fill = appFn('function voxFill() {', env2);
    fill(); const s0 = sets; cur = { has: true, list, key: '', forced: false }; fill(); const s1 = sets, h1 = sel.h; fill(); const s2 = sets; cur = { has: true, list: list.slice(0, 2), key: '', forced: true }; env2.document.activeElement = sel; fill(); const s3 = sets, t3 = help.textContent; env2.document.activeElement = null; fill();
    ok(s0 === 0 && s1 === 1 && (h1.match(/<option/g) || []).length === 11 && s2 === 1 && s3 === 1 && t3 === '기본 목소리가 응답하지 않아 목록의 첫 목소리로 말해요' && sets === 2 && (sel.h.match(/<option/g) || []).length === 3, "목록이 나중에 오면 선택 칸만 다시 채운다: 그대로면 건드리지 않고, 고르는 중이면 목록은 두고 설명 줄만 고친다");
    // 실제 focusout 핸들러에서 선택이 끝나면 목록을 한 번만 갱신하고, 운동 검색과 구분한다.
    { const src = appSrc.match(/\ndocument\.addEventListener\('focusout', (e => \{[\s\S]*?^\})\);/m)[1], timers = [];
      let searches = 0;
      Object.assign(env2, { setTimeout: (f, ms) => { timers.push([f, ms]); }, voxFill: fill, finishExerciseSearch: () => searches++ });
      const out = new Function('env', 'with (env) { return (' + src + '); }')(env2), tick = () => { const l = timers.splice(0); l.forEach(([f]) => f()); return l.length; };
      out({ target: { id: 'exerciseQuery' } });
      ok(searches === 1 && timers.length === 0, '운동 검색에서 초점이 떠나면 검색만 마무리한다');
      cur = { has: true, list: list.slice(0, 2), key: '', forced: false }; env2.document.activeElement = null; row(); sel.h = env.voxH; sets = 0;
      out({ target: { id: 'voxSel' } }); const idle = timers.length; // 목록이 그대로인 채 초점이 떠남(고르기만 했을 때도 이렇다): 아무것도 하지 않는다
      env2.document.activeElement = sel; cur = { has: true, list, key: list[1].key, forced: false }; fill(); const during = sets, late = env2.voxLate; // 고르는 중에 목록이 왔다(그 사이 둘째 목소리를 골랐다)
      out({ target: { id: 'other' } }); const other = timers.length; out({ target: { id: 'voxSel' } }); const queued = timers.length, wait = timers[0] ? timers[0][1] : -1, before = sets;
      env2.document.activeElement = null; tick(); const after = sets, picked = (sel.h.match(/<option value="([^"]*)" selected>/g) || []).join(), n2 = (sel.h.match(/<option/g) || []).length;
      fill(); out({ target: { id: 'voxSel' } }); const again = sets, more = timers.length;
      ok(!!src && idle === 0 && during === 0 && late === true && other === 0 && queued === 1 && wait === 0 && before === 0 && after === 1 && n2 === 11 && picked === `<option value="${list[1].key}" selected>` && again === 1 && more === 0 && env2.voxLate === false,
        `고르는 중에 온 목록: 초점이 있는 동안에는 그대로(${during}번), 초점이 떠나면 한 박자 뒤 한 번 채우고(${after}번 · ${n2}칸 · 고른 것에 표시) 그 뒤로는 다시 그리지 않는다. 목록이 그대로였으면 초점이 떠나도 아무 일도 없다`); } }
  // 화면의 자리 (글자만 본다): 설정에서 '음성 안내' 바로 아래, 누르면 들어 보기, 고르면 저장
  { const code = appSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    ok(/id="swVoice"[^\n]*<\/div>\s*\$\{voxRow\(\)\}\s*<\/details>/.test(code) && /case 'voxTry':\s*if \(!P\) \{ clearTimeout\(audioOff\); releaseAudio\(\); \}\s*Voice\.sample\(SC\.VOX\.SAMPLE\);\s*void usage\.record\('voice_preview_requested'\);\s*break;/.test(code) && /if \(e\.target\.id === 'voxSel'\) \{\s*if \(Voice\.voices\(\)\.trainer\) Voice\.stop\(\);\s*const previous = S\.vox;\s*S\.vox = SC\.okVox\(e\.target\.value\); save\(\);\s*if \(S\.vox !== previous\) settingChanged\('voice_source'\);\s*setTxt\(\$\('#voxD'\), voxHelp\(Voice\.voices\(\)\.forced\)\);\s*\}/.test(code) && /Voice\.init\(\(\) => voxFill\(\)\);/.test(code) && /prefs\.vox = SC\.pick3\(synced\.p\.vox, S\.vox, E\.vox\)/.test(code) && SC.VOX.SAMPLE === '올리기 삼, 이, 일. 여기까지' && SC.spoken(SC.VOX.SAMPLE) === SC.VOX.SAMPLE && SC.VOX.WAIT === 2000 && SC.VOX.FIRST === 4000,
      "화면: '목소리' 줄은 설정의 '음성 안내' 바로 아래. '들어 보기'는 선택한 목소리를 재생하고, 바꾸면 미리 듣기를 멈추고 바로 저장하고 설명 줄만 고친다(다음 말부터 그 목소리. 선택 칸의 목록은 그 자리에서 갈아 끼우지 않는다). 두 탭이면 바꾼 쪽의 값"); }
}

/* ---------- v7.2 화면 간결화: 화면의 문구 (session.js '화면의 문구') ---------- */
// 40) 루틴 한 줄의 분량(SC.qtyText): 한 가지 단위로만 적는다 — 횟수로 하는 동작은 '회', 시간으로 하는 동작은 '초'. 숫자는 엔진의 것(세트 · 초 · SC.repsIn)
{
  const q = SC.qtyText, live = Object.keys(EX).filter(id => !EX[id].retired), LV3 = SC.LEVEL_KEYS;
  ok(q({ id: 'bridge', sets: 6, sec: 50 }, 'normal') === `6세트 · 한 세트 ${SC.repsIn('bridge', 'normal', 50)}회` && q({ id: 'bridge', sets: 1, sec: 50 }, 'normal') === `${SC.repsIn('bridge', 'normal', 50)}회`, '횟수로 하는 동작: ' + q({ id: 'bridge', sets: 6, sec: 50 }, 'normal') + ' (한 세트면 ' + q({ id: 'bridge', sets: 1, sec: 50 }, 'normal') + ')');
  ok(q({ id: 'wallSit', sets: 4, sec: 50 }, 'normal') === '4세트 · 50초씩' && q({ id: 'wallSit', sets: 1, sec: 50 }, 'normal') === '50초', '버티는 동작: 4세트 · 50초씩 (한 세트면 50초)');
  ok(q({ id: 'hipFlexor', sets: 3, sec: 65 }, 'normal') === '좌우 3번 · 65초씩' && q({ id: 'hipFlexor', sets: 1, sec: 50 }, 'easy') === '좌우 50초씩' && q({ id: 'sidePlank', sets: 2, sec: 30 }, 'easy') === '좌우 2번 · 30초씩', '좌우로 하는 스트레칭·버티기: 좌우 3번 · 65초씩');
  ok(EX.sideAbd.sides && !!SC.exAt('sideAbd', 'normal').tp && q({ id: 'sideAbd', sets: 4, sec: 40 }, 'normal') === `좌우 4번 · 한쪽 ${SC.repsIn('sideAbd', 'normal', 40)}회` && q({ id: 'sideAbd', sets: 1, sec: 40 }, 'normal') === `좌우 ${SC.repsIn('sideAbd', 'normal', 40)}회씩`, '좌우로 하는 반복: ' + q({ id: 'sideAbd', sets: 4, sec: 40 }, 'normal'));
  ok(q({ id: 'wallSit', sets: 4, sec: 50, rest: 30 }, 'normal') === '4세트 · 50초씩 · 휴식 30초' && q({ id: 'wallSit', sets: 1, sec: 50, rest: 30 }, 'normal') === '50초' && !/휴식/.test(q({ id: 'bridge', sets: 6, sec: 50 }, 'normal')), '세트 사이 휴식은 그 난이도의 값과 다른 동작(rest)에만 덧붙임 (한 세트면 쉴 일이 없다)');
  // 모든 운동 × 난이도: 횟수 줄에는 초가 없고 시간 줄에는 회가 없다(휴식은 빼고). 횟수는 SC.repsIn 그대로, 템포가 없는 동작은 초
  let bad = [];
  for (const id of live) for (const lv of LV3) for (const sets of [1, 3]) {
    const t = q({ id, sets, sec: 45 }, lv), n = SC.repsIn(id, lv, 45), body = t.replace(/ · 휴식 \d+초$/, '');
    const good = n ? body.endsWith(n + '회' + (EX[id].sides && sets === 1 ? '씩' : '')) && !/초/.test(body) : /45초(씩)?$/.test(body) && !/회/.test(body);
    if (!good || /[×%]/.test(t) || (!!EX[id].sides) !== /^좌우 /.test(t) || (sets > 1) !== new RegExp(EX[id].sides ? '^좌우 ' + sets + '번 · ' : '^' + sets + '세트 · ').test(t)) bad.push(`${id}@${lv}×${sets}: ${t}`);
  }
  ok(!bad.length, `모든 운동 × 난이도 × (1 · 3세트) ${live.length * 6}가지: 한 줄에 단위 하나, 좌우 동작은 '좌우 N번' · 그 밖에는 'N세트' (어긋난 것 ${bad.length}: ${bad.slice(0, 3).join(' / ')})`);
  // 추천 루틴의 줄: 단순 구성의 버티기(벽 앉기)는 더 쉬므로 그 초가 붙는다
  const r = SC.recommend({ minutes: 30, today, level: 'normal', mode: 'simple' }), ws = r.steps.find(h => h.id === 'wallSit');
  ok(!!ws && ws.rest > SC.restOf('normal') && q(ws, 'normal') === `${ws.sets}세트 · ${ws.sec}초씩 · 휴식 ${ws.rest}초` && r.steps.filter(h => !h.rest).every(h => !/휴식/.test(q(h, 'normal'))), '단순 30분 보통의 벽 앉기: ' + (ws ? q(ws, 'normal') : '없음'));
}
// 41) 결과 화면의 한 문장(SC.adjustText): 체감으로 다음 시간이 달라진 동작을 배율 없이 말로. 이름은 두 가지까지
{
  const a = SC.adjustText, j = SC.josa;
  ok(j('브릿지', '을', '를') === '를' && j('오픈북', '을', '를') === '을' && j('누워서 고관절 내회전 (와이퍼)', '을', '를') === '를' && j('벽 기대 앉기 (월싯)', '을', '를') === '을' && j('90/90 벽 호흡', '과', '와') === '과' && j('캣카우', '과', '와') === '와' && j('RDL', '을', '를') === '을', '조사: 마지막 한글의 받침을 본다 (괄호·영문으로 끝나면 그 앞의 한글)');
  // (검토 반영) '한 세트를'이라고 짚는다: 체감은 한 세트의 길이를 바꾸고 세트 수는 그만큼 줄 수 있다. 무엇을 넘길지는 SC.seenChanges(47번)
  ok(a([['글루트 브릿지', 1, 1.1]]) === '다음엔 글루트 브릿지 한 세트를 조금 길게 해요' && a([['오픈북', 1.1, 0.99]]) === '다음엔 오픈북 한 세트를 조금 짧게 해요', '한 가지: ' + a([['글루트 브릿지', 1, 1.1]]));
  ok(a([['90/90 벽 호흡', 1, 1.1], ['글루트 브릿지', 1, 1.1]]) === '다음엔 90/90 벽 호흡과 글루트 브릿지 한 세트를 조금 길게 해요', '같은 쪽 두 가지: ' + a([['90/90 벽 호흡', 1, 1.1], ['글루트 브릿지', 1, 1.1]]));
  ok(a([['캣카우', 1, 1.1], ['버드독', 1, 1.1], ['오픈북', 1, 1.1]]) === '다음엔 캣카우와 버드독 등 3가지는 한 세트를 조금 길게 해요', '같은 쪽 세 가지부터는 두 가지만 적고 등 N가지: ' + a([['캣카우', 1, 1.1], ['버드독', 1, 1.1], ['오픈북', 1, 1.1]]));
  ok(a([['캣카우', 1, 1.1], ['벽 기대 앉기 (월싯)', 1, 0.9]]) === '다음엔 캣카우 한 세트를 조금 길게, 벽 기대 앉기 (월싯) 한 세트를 조금 짧게 해요' && a([['캣카우', 1, 1.1], ['버드독', 1, 1.1], ['오픈북', 1, 0.9], ['브릿지', 1, 0.9]]) === '다음엔 캣카우 등 2가지는 한 세트를 조금 길게, 오픈북 등 2가지는 한 세트를 조금 짧게 해요', '길게 · 짧게가 다 있으면 한 가지씩: ' + a([['캣카우', 1, 1.1], ['벽 기대 앉기 (월싯)', 1, 0.9]]));
  ok(a([['플랭크', 1, 0.8]]) === '다음엔 플랭크 한 세트를 더 짧게 해요' && a([['플랭크', 1, 0.8], ['브릿지', 1, 0.9]]) === '다음엔 플랭크와 브릿지 한 세트를 조금 짧게 해요', "'못 끝냄'만큼 줄었으면 '더 짧게' (체감 버튼의 글과 같은 말)");
  ok(a([]) === '' && a(null) === '' && a([['브릿지', 1.6, 1.6], ['플랭크', 0.6, 0.6]]) === '', '달라진 것이 없으면(상한 · 하한에 닿음) 문장도 없음');
  // 실제 배율로: 쉬움 +10% · 힘듦 −10% · 못 끝냄 −20%, 건너뜀은 그대로
  const step = (d, skip) => a([['브릿지', 1, SC.nextProg(1, d, skip)]]);
  ok(step(-1) === '다음엔 브릿지 한 세트를 조금 길게 해요' && step(0) === '' && step(1) === '다음엔 브릿지 한 세트를 조금 짧게 해요' && step(2) === '다음엔 브릿지 한 세트를 더 짧게 해요' && step(2, true) === '', '체감 네 가지 → 쉬움 조금 길게 · 적당 없음 · 힘듦 조금 짧게 · 못 끝냄 더 짧게 · 건너뜀 없음');
  ok([a([['브릿지', 1, 1.1], ['캣카우', 1, 0.9]]), a([['a', 1, 1.1], ['b', 1, 1.1], ['c', 1, 1.1]])].every(t => !/[×%]|배율/.test(t)), '문장에 ×, %, 배율이 없음');
}
// 42) 배율 · 퍼센트를 말로 (docs의 v7.2 '문구'): 체감 버튼, 난이도 설명 줄, 결과, 기록 탭. 난이도 줄의 템포 말과 '휴식 N초'는 그대로다
{
  ok(SC.growText(0.85) === '투어 성장은 조금 천천히' && SC.growText(1) === '' && SC.growText(1.15) === '투어 성장은 조금 빨리', '난이도 줄의 투어 성장: 이지 조금 천천히 · 보통은 적지 않음 · 하드 조금 빨리');
  ok(SC.LEVELS.easy.desc === '편한 템포 · 휴식 15초' && SC.LEVELS.normal.desc === '느린 템포 · 휴식 10초' && SC.LEVELS.hard.desc === '더 느리게 · 변형 동작 · 휴식 8초', '난이도 줄의 템포 말과 휴식 초는 그대로');
  const app = require('fs').readFileSync(D + '/app.js', 'utf8'), code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const fn = (name, end) => { const i = code.indexOf(name); return i < 0 ? '' : code.slice(i, code.indexOf(end || '\n}', i)); };
  const rate = fn('const RATE = [', '];');
  ok(["{ d: -1, name: '쉬움', label: '다음엔 조금 길게' }", "{ d: 0, name: '적당', label: '그대로' }", "{ d: 1, name: '힘듦', label: '다음엔 조금 짧게' }", "{ d: 2, name: '못 끝냄', label: '다음엔 더 짧게' }"].every(x => rate.includes(x)) && !/[%×]|\d/.test(rate.replace(/d: -?\d/g, '')), '체감 버튼: 쉬움 · 다음엔 조금 길게 / 적당 · 그대로 / 힘듦 · 다음엔 조금 짧게 / 못 끝냄 · 다음엔 더 짧게');
  const ld = fn('const lvDesc = ', '\n');
  ok(/SC\.growText\(Golf\.LVMUL\[lv\]\)/.test(ld) && !/성장 ×|×\$\{/.test(code), '난이도 설명 줄: 성장 배율 숫자 대신 SC.growText(그 난이도의 배율)');
  const res = fn('function renderResult('), sv = fn('function statsView('), set = fn('function settingsView(');
  ok(/const adj = SC\.adjustText\(seenAdj\(\)\.map\(\(\[id, a, b\]\) => \[xName\(id, e\.lv\), a, b\]\)\);/.test(res) && !/×|배율|LVMUL/.test(res), '결과 화면: 달라진 시간은 SC.adjustText의 한 문장으로(적을 동작은 seenAdj가 고른다), 배율(×)은 적지 않음');
  ok(!/배율|>×\$\{/.test(sv) && /동작별 시간 조절 되돌리기<small class="st">쉬움·힘듦으로 바뀐 시간을 처음으로 돌려요<\/small>/.test(set) && /id="resetProg">되돌리기</.test(set), "기록 표에는 시간 배율 칸이 없고 설정에서 동작별 시간 조절을 되돌린다");
  // (v7.4) 이미 상한(한쪽 60초)에 닿은 정적 스트레칭의 '쉬움'은 '다음엔 조금 길게'가 아니라 '스트레칭은 60초까지'. RATE는 그대로 두고 그리는 자리(renderRate)에서만 바꾼다.
  //   app.js의 RATE · nbsp · renderRate를 그 글자 그대로 돌린다(가짜 화면): 모든 운동 × 난이도에서 그 운동의 상한 초와 5초 모자란 초를 넣어 본다
  { const RATE = new Function('return ' + rate.slice(rate.indexOf('[')) + ']')(), nbsp = new Function('return ' + (appSrc.match(/\nconst nbsp = (t => [^\n]*?); \/\//) || [, 'null'])[1])();
    const draw = (id, sec, lv, camMode, next) => { const el = { innerHTML: '' }, h = { id, sets: 1, sec };
      appFn('function renderRate() {', { $: () => el, P: { lv, camMode: !!camMode, cres: null, rateHold: false, rateLeft: 8, i: 0, fresh: {} }, cur: () => h, curX: () => SC.exAt(id, lv), nextStep: () => next || null, RATE, SC, EX, VIEWS: SC.VIEWS, Coach: { REPS: [] }, planSec: SC.planSec, poseFig: () => '', xName: (i, l) => SC.exAt(i, l).name, nbsp, figScan() {} })();
      return el.innerHTML; };
    const second = html => RATE.map(x => (html.match(new RegExp(`<button data-rate="${x.d}"[^>]*><b>${x.name}</b><span>([^<]*)</span>`)) || [])[1]);
    const live = Object.keys(EX).filter(id => !EX[id].retired), bad = []; let tops = 0, rest = 0;
    for (const id of live) for (const lv of SC.LEVEL_KEYS) { const max = SC.maxSec(id, lv), st = SC.isStretch(id, lv);
      for (const sec of [max, max - 5]) { const got = second(draw(id, sec, lv)), top = st && sec >= max, want = RATE.map(x => (x.d === -1 && top ? '스트레칭은 60초까지' : x.label)); if (top) tops++; else rest++;
        if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${id}/${lv}/${sec}초: ${got[0]}`); } }
    const hf = second(draw('hipFlexor', 60, 'normal')), br = second(draw('bridge', 75, 'normal')), pk = second(draw('plank', 75, 'normal'));
    ok(SC.SEC_MAX.stretch === 60 && hf[0] === '스트레칭은 60초까지' && hf.slice(1).join() === '그대로,다음엔 조금 짧게,다음엔 더 짧게' && br[0] === '다음엔 조금 길게' && pk[0] === '다음엔 조금 길게' && tops > 0 && rest > tops && !bad.length,
      `체감 화면의 '쉬움': 한쪽 60초에 닿은 정적 스트레칭은 "${hf[0]}", 그 밖에는 "${br[0]}" (모든 운동 × 난이도: 상한인 스트레칭 ${tops}가지만 바뀌고 나머지 ${rest}가지는 그대로${bad.length ? ' ✗ ' + bad.slice(0, 4).join(' | ') : ''})`);
    const rf = appSrc.slice(appSrc.indexOf('function renderRate() {'), appSrc.indexOf('\n}', appSrc.indexOf('function renderRate() {'))); // 주석을 빼지 않은 글에서(운동 화면 뼈대의 'video/*' 뒤는 주석으로 읽혀 잘려 나간다)
    ok(/const top = SC\.isStretch\(h\.id, P\.lv\) && h\.sec >= SC\.maxSec\(h\.id, P\.lv\);/.test(rf) && /<span>\$\{x\.d === -1 && top \? `스트레칭은 \$\{SC\.SEC_MAX\.stretch\}초까지` : x\.label\}<\/span>/.test(rf) && !/60/.test(rf),
      "그 글의 숫자는 엔진의 상한(SC.SEC_MAX.stretch)에서 온다: 화면 쪽에 '60'을 적어 두지 않는다. 조건은 정적 스트레칭(SC.isStretch)이고 그 세트가 상한(SC.maxSec) 이상일 때"); }
}
// 43) 화면의 차례 (v7.2). 브라우저 없이 app.js의 글자만 본다: 무엇이 어느 화면의 어디에 있는가
{
  const app = require('fs').readFileSync(D + '/app.js', 'utf8'), code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const fn = (name, end) => { const i = code.indexOf(name); return i < 0 ? '' : code.slice(i, code.indexOf(end || '\n}', i)); };
  const inOrder = (src, list) => list.every((x, i) => src.indexOf(x) >= 0 && (!i || src.indexOf(x) > src.indexOf(list[i - 1])));
  // 홈에서 운동 시작 버튼과 동작 미리 보기는 설정을 펼치지 않아도 사용할 수 있다.
  const hv = fn('function homeView(');
  ok(inOrder(hv, ['class="hello"', '${interruptedCard(S.draft)}', '${levelRow()}', '${timeSeg(S.min)}', '${homeNote()}', 'GOALS[r.focus]', 'r.steps.length', 'data-routine', '${gearNote(r)}', 'class="strip"', "${learnBtn(pl, 'home')}", 'id="workoutOptions"', '</details>', "${checkBtn('camQuick')}", '${startBtn()}', '${weekCard()}']),
    '홈은 인사, 이어하기, 정렬 지수, 시간 선택과 알림, 루틴과 준비물, 새 동작 미리 익히기, 접힌 옵션, 카메라 점검, 운동 시작, 주간 기록 순서다');
  const options = (hv.match(/<details\b[^>]*id="workoutOptions"[\s\S]*?<\/details>/) || [''])[0];
  ok(inOrder(options, ["stFold('options')", '<summary', 'LEVELS[S.level].name', "S.cam ? '켬' : '끔'", '</summary>', '${lvPick()}', "${camSwitch('camQuick')}"]) && !/<details[^>]*\bopen\b/.test(options) && !/lvPick\(|camSwitch\(/.test(hv.replace(options, '')) && (hv.match(/startBtn\(\)/g) || []).length === 1,
    '난이도 선택과 카메라 전환은 한 곳에 접혀 있고 홈의 시작 버튼은 하나다');
  ok(!/nextCard\(\)|mixBar|whyd|이렇게 짠 이유|class="gs"|다음 체크|checkcta/.test(hv), '홈 카드에는 비율 막대 · 이렇게 짠 이유가 없고, 세 가지 점수와 다음 체크는 기록 탭으로');
  const lr = fn('function levelRow(');
  ok(/level\(c, true\)/.test(lr) && /return due \? `<button class="hero lvrow" data-check>\$\{body\}<\/button>` : `<a class="hero lvrow" href="#stats">/.test(lr) && /주간 체크 · 1분/.test(lr) && /const homeNote = \(\) => /.test(code), '수평계 한 줄: 체크할 때면 주간 체크를 열고 아니면 기록 탭으로 (첫 체크의 입구도 이 줄)');
  // 루틴 시트: 제목 한 줄 → 미리 익히기 → 목록 → 접힌 두 줄(난이도 · 카메라 코치 / 이렇게 짠 이유 안에 비율 막대) → 시작
  const rs = fn('function routineSheet(');
  ok(inOrder(rs, ['<h2 class="rtitle">오늘 루틴 · ${minLabel(r.min)} · ${r.steps.length}가지 · ${MODES[okMode(r.mode)].name}</h2>', "${learnBtn(pl, 'routine')}", '<ol class="steplist">', "${fold('opt', '난이도 · 카메라 코치', `${lvPick()}${camSwitch('camSheet')}`)}", "${fold('why', '이렇게 짠 이유', `${mixBar(r)}<ul class=\"why\">", '<div class="go2 stick">${startBtn()}</div>']), '루틴 시트의 차례: 제목 → 미리 익히기 → 목록 → 접힌 난이도·카메라 → 접힌 이유(비율 막대) → 시작');
  ok(/<details class="whyd shd" data-sh="\$\{k\}"\$\{shOpen\[k\] \? ' open' : ''\}><summary>/.test(rs) && /if \(!restore\) shOpen = \{\};/.test(rs) && /if \(!d \|\| !d\.dataset \|\| !d\.dataset\.sh\) return;\s+const now = d\.open && !shOpen\[d\.dataset\.sh\];\s+shOpen\[d\.dataset\.sh\] = d\.open;/.test(code), '접힌 줄은 details/summary: 새로 열면 접혀 있고, 시트 안에서 다시 그릴 때는 펼친 그대로');
  ok(/<span>\$\{nbsp\(SC\.qtyMain\(h, lv\)\)\}<\/span>\$\{SC\.qtyRest\(h\) \? `<span>\$\{nbsp\(SC\.qtyRest\(h\)\)\}<\/span>` : ''\}/.test(rs) && !/gTag|repText|stepInfo/.test(rs) && /some = nw\.length > 0 && nw\.length < new Set\(r\.steps\.map\(h => h\.id\)\)\.size/.test(rs) && /newTag\(some && nw\.includes\(h\.id\)\)/.test(rs), "루틴의 한 줄: 분량 한 줄(SC.qtyMain) + 그 난이도와 다른 휴식은 다음 줄(SC.qtyRest), 목적 칩 없음, '새 동작' 표시는 일부만 새 동작일 때");
  // 결과: 타일 → 바로 투어 두 줄 → 한 문장 → (체크할 때만) 주간 체크 → 알림 자리 → 홈으로 → 접힌 '오늘 운동 자세히'
  const rr = fn('function renderResult(');
  ok(inOrder(rr, ['오늘 운동 끝', '<div class="tiles', '운동 시간', '완료', '연속', '카메라 인정', 'class="golfcta" data-golf', '<p class="dim adj">', 'data-check>1분 체크', '${resultNote()}', 'id="home">홈으로', '<details class="resd"><summary>오늘 운동 자세히</summary>', '<div class="gw dark">', '<div class="bm dark">', 'class="dim lrnr"', '</details>']), '결과의 차례: 타일 → 바로 투어 → 한 문장 → 주간 체크 → 알림 자리 → 홈으로 → 접힌 자세히(목적 막대 · 몸 지도 · 익히기 문장)');
  ok(!/data-plan|다음 운동|class="rl"|∞|grow/.test(rr) && /\$\{checkDue\(\) \? `<div class="nextplan">/.test(rr) && /!S\.golf\.test/.test(rr), "결과에서 뺀 것: 다음 운동 줄 · 부위별 시간 목록 · 운동 점수 줄 · 테스트 모드의 '지금 공 ∞개'. 주간 체크는 할 때만");
  ok(/const upTxt = ups\.map\(u => `\$\{GOALS\[STAT_FROM\[u\.k\]\]\} → \$\{STAT_NAME\[u\.k\]\} \+\$\{u\.to - u\.from\}`\);/.test(rr), '바로 투어 둘째 줄: 어느 목적의 운동이 어느 능력치가 됐는지 (v6.1의 약속)');
  // (v7.4) 카메라 없이 시작한 운동(P.camMode가 아님): 폰 위치 안내(#pView)를 감추고 '옆모습' 같은 말을 적지 않는다. '다음 운동' 칸의 분량은 두 모드 모두 루틴 시트와 같은 말(SC.qtyMain)
  { const raw = name => { const i = appSrc.indexOf(name); return i < 0 ? '' : appSrc.slice(i, appSrc.indexOf('\n}', i)); }; // 주석을 빼지 않은 글에서(운동 화면 뼈대의 'video/*' 뒤는 주석으로 읽혀 잘려 나간다)
    const up = raw('function updPlay() {'), VIEWS = SC.VIEWS, views = new RegExp(Object.values(VIEWS).join('|'));
    ok(/\$\('#pView'\)\.hidden = !P\.camMode;\s+if \(P\.camMode\) \$\('#pView'\)\.innerHTML = `\$\{camGuide\(h\.id\)\}<span><b>\$\{VIEWS\[ex\.view\]\}<\/b><small>\$\{camText\(h\.id\)\}<\/small><\/span>`;/.test(up) && (up.match(/pView/g) || []).length === 2 && /\[hidden\]\{display:none!important\}/.test(require('fs').readFileSync(D + '/style.css', 'utf8')),
      '운동 화면의 폰 위치 안내(#pView): 카메라로 시작한 운동에서만 채우고, 아니면 감춘다([hidden]은 꾸밈보다 세다)');
    // updNext · renderRate를 그 글자 그대로 돌린다(가짜 화면): 모든 운동 × 난이도 × 세트 1 · 3
    const nbsp = new Function('return ' + (appSrc.match(/\nconst nbsp = (t => [^\n]*?); \/\//) || [, 'null'])[1])(), RATE = new Function('return ' + (appSrc.match(/\nconst RATE = (\[[\s\S]*?\n\]);/) || [, '[]'])[1])();
    const last = html => (html.match(/<span>([^<]*)<\/span><\/div>(<\/div>)?$/) || [])[1];
    const nextTxt = (camMode, n, lv) => { const el = { innerHTML: '', classList: { toggle() {} } };
      appFn('function updNext() {', { $: () => el, P: { camMode, phase: 'work', hinted: false, lv, fresh: {}, set: 1 }, nextStep: () => n, cur: () => ({ id: 'bridge', sets: 2, sec: 40 }), xName: (i, l) => SC.exAt(i, l).name, poseFig: () => '', VIEWS, EX, nbsp, SC, figScan() {} })(); return last(el.innerHTML); };
    const rateTxt = (camMode, n, lv) => { const el = { innerHTML: '' }, h = { id: 'bridge', sets: 2, sec: 40 };
      appFn('function renderRate() {', { $: () => el, P: { lv, camMode, cres: null, rateHold: false, rateLeft: 8, i: 0, fresh: {} }, cur: () => h, curX: () => SC.exAt(h.id, lv), nextStep: () => n, RATE, SC, EX, VIEWS, Coach: { REPS: [] }, planSec: SC.planSec, poseFig: () => '', xName: (i, l) => SC.exAt(i, l).name, nbsp, figScan() {} })(); return last(el.innerHTML); };
    const live = Object.keys(EX).filter(id => !EX[id].retired), bad = []; let cnt = 0;
    for (const id of live) for (const lv of SC.LEVEL_KEYS) for (const sets of [1, 3]) { const n = { id, sets, sec: 40 }, q = nbsp(SC.qtyMain(n, lv)), v = VIEWS[EX[id].view]; cnt++;
      const a = nextTxt(false, n, lv), b = nextTxt(true, n, lv), c = rateTxt(false, n, lv), d = rateTxt(true, n, lv);
      if (a !== q || c !== q || b !== `${v} · ${q}` || d !== `${v}으로 준비 · ${q}` || /×/.test(a + b + c + d) || views.test(a + c)) bad.push(`${id}/${lv}/${sets}: ${a} | ${b} | ${c} | ${d}`); }
    const hf = { id: 'hipFlexor', sets: 1, sec: 60 }, br = { id: 'bridge', sets: 5, sec: 40 };
    ok(nextTxt(false, hf, 'normal') === '좌우\u00a060초씩' && nextTxt(true, hf, 'normal') === '옆모습 · 좌우\u00a060초씩' && rateTxt(false, br, 'normal') === `5세트 · 한\u00a0세트\u00a0${SC.repsIn('bridge', 'normal', 40)}회` && rateTxt(true, br, 'normal') === `옆모습으로 준비 · 5세트 · 한\u00a0세트\u00a0${SC.repsIn('bridge', 'normal', 40)}회` && cnt > 100 && !bad.length,
      `'다음 운동' 칸과 체감 화면의 다음 칸: 카메라 없이는 "${nextTxt(false, hf, 'normal')}" · "${rateTxt(false, br, 'normal')}", 카메라로는 "${nextTxt(true, hf, 'normal')}" · "${rateTxt(true, br, 'normal')}" (운동 × 난이도 × 세트 ${cnt}가지: 분량은 SC.qtyMain 그대로, '×' 없음, 카메라 없이는 방향 말 없음${bad.length ? ' ✗ ' + bad.slice(0, 3).join(' || ') : ''})`);
    // 옆모습 표시(vTag)와 운동 안내의 폰 위치 칸: 카메라 코치를 켰을 때만. 운동 중의 단계별 보기는 그 운동을 카메라로 시작했는가로 정한다
    const S = { cam: false }, vTag = new Function('env', 'with (env) { return (' + (appSrc.match(/\nconst vTag = ([^\n]*);\n/) || [, 'null'])[1] + '); }')({ S, VIEWS, EX });
    const off = [vTag('bridge'), vTag('bridge', true)]; S.cam = true; const on = [vTag('bridge'), vTag('bridge', false)];
    ok(off[0] === '' && off[1] === '<span class="vt">옆모습</span>' && on[0] === '<span class="vt">옆모습</span>' && on[1] === '' && /\$\{gTag\(h\.id\)\}\$\{vTag\(h\.id, P\.camMode\)\}/.test(fn('function playLearn(')) && /\$\{gTag\(id\)\}\$\{vTag\(id\)\}<span class="lrp">/.test(fn('function learnSheet(')) && /\$\{S\.cam \? `<div class="cgrow">\$\{camGuide\(id\)\}<p>\$\{camText\(id\)\}<\/p><\/div>` : ''\}/.test(fn('function exSheet(')) && (code.match(/class="cgrow"/g) || []).length === 2 && fn('function cameraCheck(').includes('class="cgrow"'),
      "'옆모습' 표시와 운동 안내의 폰 위치 칸은 카메라 코치를 켰을 때만(운동 중의 단계별 보기는 카메라로 시작한 운동일 때만)");
    ok(!/stepInfo/.test(appSrc) && !/세트 × /.test(appSrc), "쓰이지 않게 된 stepInfo('5세트 × 40초')는 지웠다"); }
  // (v7.4) 익히기 화면의 요령 줄과 '천천히': 꾸밈의 글자만 본다 (화면에서 잰 값은 docs)
  { const css = require('fs').readFileSync(D + '/style.css', 'utf8');
    ok(/\n\.lcues li\.lvc\{counter-increment:none\}\.lcues li\.lvc::before\{content:none\}/.test(css) && /\n\.lcues li\{counter-increment:lc;/.test(css) && /<li class="lvc"><span>\$\{lvTag\(ex\.lv\)\}\$\{x\}<\/span><\/li>/.test(fn('function lrnView(')),
      '익히기 화면의 난이도 요령 줄: 번호를 세지도 붙이지도 않는다(단계 1~3 뒤에 4가 붙지 않게). 난이도 표시는 그대로 앞에');
    ok(/\n\.sheet \.lrn \.pcap\.half \.rs\{display:none\}/.test(css) && /\n\.pcap\.half \.rs\{display:inline-grid\}/.test(css) && /\n\.play \.pcap \.rs\{display:inline-grid\}/.test(css) && /<em class="hs">천천히<\/em>/.test(code) && /<span>천천히<\/span><i class="sw"/.test(fn('function lrnView(')),
      "익히기 화면(시트)의 템포 줄에는 '천천히'를 적지 않는다(바로 아래 스위치가 말한다). 운동 화면의 '천천히' 자리는 그대로"); }
  // 홈에서 '시작'은 운동 한 곳에만 쓴다. 예시를 끄는 자리는 그대로 유지한다.
  { const css = require('fs').readFileSync(D + '/style.css', 'utf8'), html = require('fs').readFileSync(D + '/index.html', 'utf8');
    const top = html.match(/<header class="top">([\s\S]*?)<\/header>/)[1];
    ok(inOrder(top, ['class="brand"', 'id="demo" hidden', 'id="demoClear" aria-label="예시 기록 끄기">예시 기록', 'id="settingsLink"']) && !top.includes('시작') &&
      /<\/header>\s*<div class="demo warn" id="warn" role="status" hidden>/.test(html) && (html.match(/id="demo"/g) || []).length === 1 &&
      /\.top \.demo button\{[^}]*min-height:44px/.test(css) && /\$\('#demo'\)\.hidden = !S\.demo;/.test(code),
      '예시 기록은 맨 위 줄에서 44px 이상 영역을 눌러 끌 수 있다. 다른 시작 버튼은 없고 알림은 아래에 따로 보인다'); }
  // (v7.4) 쓰이지 않던 꾸밈 규칙을 지웠다: 그 이름을 붙이는 곳이 화면 쪽 어디에도 없고(class= · classList), 꾸밈에도 남아 있지 않다.
  //   지워도 화면이 그대로인지는 tests/e2e/css-diff.js로 본다(손 도구: 화면마다 계산된 꾸밈을 지우기 전의 파일과 견준다)
  { const read = f => require('fs').readFileSync(D + '/' + f, 'utf8'), css = read('style.css'), src = ['app.js', 'golf.js', 'golf-art.js', 'pose-art.js', 'index.html'].map(read).join('\n').replace(/\$\{[^}]*\}/g, ' ');
    const gone = ['sub', 'idx', 'gs', 'checkcta', 'rl', 'ups'], made = gone.filter(c => new RegExp('class(?:Name)?\\s*=\\s*\\\\?["\'`][^"\'`]*\\b' + c + '\\b').test(src) || new RegExp("classList\\.\\w+\\('" + c + "'").test(src)), left = gone.filter(c => new RegExp('\\.' + c + '(?![\\w-])').test(css));
    ok(!made.length && !left.length && !/\.mix i span|\.gw small|\.steplist li>div|\.pcap span\.hint|\.bm \.lead small|\.demo\.warn\.bad button/.test(css) && (css.match(/\.sheet \.lname\{/g) || []).length === 1 && /class="sub3"/.test(read('app.js')) && require('fs').existsSync(D + '/tests/e2e/css-diff.js'),
      `쓰이지 않는 꾸밈 규칙이 없다: ${gone.map(c => '.' + c).join(' · ')}와 걸리는 요소가 없는 여섯 규칙${made.length ? ' ✗ 아직 붙이는 곳: ' + made.join(', ') : ''}${left.length ? ' ✗ 꾸밈에 남은 것: ' + left.join(', ') : ''}`); }
  // (v7.4) 뒤의 규칙에 덮여 한 번도 이기지 못하는 선언이 없다: 같은 선택자(글자 그대로) · 같은 @media 안에서 같은 속성을 두 번 적지 않는다(버전마다 덧쓰던 것을 한 자리로 모았다).
  //   하나는 일부러 남긴다: .tabs의 background는 뒤의 값 color-mix(…)를 모르는 옛 사파리를 위한 대비책이다. 새로 덧쓸 일이 생기면 그 규칙의 값을 그 자리에서 고친다
  { const css = require('fs').readFileSync(D + '/style.css', 'utf8'), clean = css.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')), norm = t => t.replace(/\s+/g, ' ').trim(), rules = [], stack = []; let at = 0;
    for (let p = 0; p < clean.length; p++) { const ch = clean[p];
      if (ch === '{') { stack.push({ pre: clean.slice(at, p).trim(), open: p }); at = p + 1; }
      else if (ch === '}') { const top = stack.pop(); if (top && !/^@/.test(top.pre)) rules.push({ sel: norm(top.pre), media: norm(stack.map(x => x.pre).join(' ')), body: clean.slice(top.open + 1, p) }); at = p + 1; }
      else if (ch === ';' && !stack.length) at = p + 1; }
    for (const r of rules) r.decls = /keyframes/.test(r.media) ? null : r.body.split(';').map(d => d.trim()).filter(Boolean).map(d => { const k = d.indexOf(':'); return [d.slice(0, k).trim(), d.slice(k + 1).trim()]; });
    const dead = [];
    for (let i = 0; i < rules.length; i++) { const a = rules[i]; if (!a.decls) continue;
      for (const [prop, val] of a.decls) { let by = null;
        for (let j = i + 1; j < rules.length; j++) { const b = rules[j]; if (!b.decls || a.sel !== b.sel || a.media !== b.media) continue; const m = b.decls.find(([q, w]) => q === prop && (/!important/.test(w) || !/!important/.test(val))); if (m) by = m[1]; }
        if (by != null) dead.push(`${a.sel}{${prop}:${val}} ← ${by}`); } }
    ok(rules.length > 800 && dead.length === 1 && /^\.tabs\{background:var\(--bg\)\} ← color-mix\(/.test(dead[0]),
      `꾸밈(style.css) 규칙 ${rules.length}개: 뒤의 같은 규칙에 덮이는 선언은 대비책 하나뿐(${dead.length}개${dead.length === 1 ? ': ' + dead[0] : dead.length ? ' ✗ ' + dead.slice(0, 4).join(' | ') : ''})`); }
  // (v7.4) 카메라 모드의 큰 숫자 옆 목표(/N)의 크기: 꾸밈의 글자만 본다
  { const css = require('fs').readFileSync(D + '/style.css', 'utf8');
    ok(/\n#pBig b i\{font-style:normal;font-size:\.42em;/.test(css) && /\n@media \(min-width:390px\)\{#pBig b i\{font-size:\.48em\}\}/.test(css) && (css.match(/#pBig b i\{/g) || []).length === 2,
      '카메라 모드의 큰 숫자 옆 목표(/N): 폭 390px부터 .48em, 그보다 좁으면 전처럼 .42em (더 키우면 두 자리 수에서 옆 글이 접혀 내 모습이 줄어든다)'); }
}

/* ---------- v7.2: 정적 스트레칭 60초 상한 · 쉬워지면 한 번 알리기 · 기록 탭 ---------- */
// 44) 정적 스트레칭은 한 세트(한쪽) 60초까지: 체감 배율 · 난이도 배율 · 시간을 맞추는 조정 어디서도 넘지 않는다. 그 밖의 동작은 75초 그대로이고 시간 목표 ±3%와 밀도 순서도 그대로
{
  const live = Object.keys(EX).filter(id => !EX[id].retired), LV3 = SC.LEVEL_KEYS, st = live.filter(id => SC.isStretch(id, 'easy'));
  ok(st.join() === 'hipFlexor,wrist,child' && LV3.every(l => live.every(id => SC.isStretch(id, l) === st.includes(id))) && SC.SEC_MAX.stretch === 60 && SC.SEC_MAX.other === 75, '정적 스트레칭 = 템포 없이 늘리는 동작 셋(굴곡근 스트레치 · 손목 스트레치 · 차일드 포즈), 난이도와 무관');
  ok(st.every(id => LV3.every(l => [1, 1.21, 1.6, 10].every(p => SC.holdSec(id, l, p) <= 60))) && SC.holdSec('hipFlexor', 'easy', 1.6) === 60 && SC.holdSec('hipFlexor', 'normal', 1.6) === 60 && SC.holdSec('hipFlexor', 'hard') === 60 && SC.holdSec('child', 'normal', 1.6) === 60,
    '굴곡근 스트레치 ×1.6: 이지 ' + SC.holdSec('hipFlexor', 'easy', 1.6) + ' · 보통 ' + SC.holdSec('hipFlexor', 'normal', 1.6) + ' · 하드 ' + SC.holdSec('hipFlexor', 'hard', 1.6) + '초 (전에는 70 · 75 · 75초)');
  ok(SC.holdSec('hipFlexor', 'easy') === 45 && SC.holdSec('hipFlexor', 'normal') === 50 && SC.holdSec('hipFlexor', 'hard', 0.81) === 45 && SC.holdSec('wrist', 'hard', 1.6) === 60 && SC.holdSec('wrist', 'easy') === 30, '60초 아래의 값은 그대로 (굴곡근 이지 45 · 보통 50초, 힘듦으로 줄인 값도)');
  ok(SC.holdSec('wallSit', 'normal', 1.6) === 75 && SC.holdSec('plank', 'normal', 1.6) === 75 && SC.holdSec('bridge', 'hard', 1.6) === 75 && SC.maxSec('wallSit', 'hard') === 75 && SC.maxSec('bridge', 'easy') === 75, '버티기 · 반복 동작의 상한은 75초 그대로');
  // 두 구성 × 네 시간 × 세 난이도 × 체감 배율(없음 · 모두 ×1.6 · 섞임) × 주가 다른 기록: 스트레칭 60초, 전체 시간 ±3%, 밀도가 거꾸로 가지 않음
  const R = lcg(72), progs = [{}, Object.fromEntries(live.map(id => [id, 1.6])), Object.fromEntries(live.map((id, i) => [id, [1.6, 1, 1.33, 1.6, 0.81][i % 5]]))];
  let n = 0, long = 0, worst = 0, inv = 0, seen = 0;
  for (const mode of ['simple', 'full']) for (let k = 0; k < 24; k++) {
    const day = SC.shift('2026-03-02', R.int(200)), hist = [];
    for (let w = R.int(5); w > 0; w--) for (const off of [0, 2, 4]) { const d = SC.shift(day, -7 * w + off - 7), r = SC.recommend({ history: hist, minutes: R.one([10, 30]), today: d, level: 'normal', mode }); hist.push(SC.makeEntry(d, r, r.steps.map(() => ({ d: R.int(3) - 1, form: null, reps: null })), r.est, 1, false)); }
    for (const prog of progs) for (const m of SC.MINUTES) {
      const X = LV3.map(level => SC.recommend({ history: hist, prog, minutes: m, today: day, level, mode, target: tgt50 })), d = X.map(dens);
      X.forEach(r => { n++; worst = Math.max(worst, Math.abs(r.est - m * 60) / (m * 60)); for (const h of r.steps) if (st.includes(h.id)) { seen++; if (h.sec > 60) long++; } });
      if (d[1] < d[0] - 1e-9 || d[2] < d[1] - 1e-9) inv++;
    }
  }
  ok(long === 0 && seen > 500 && worst <= 0.03 + 1e-9 && inv === 0, `루틴 ${n}가지(단순 · 일반): 60초 넘는 스트레칭 ${long}/${seen}, 시간 오차 최대 ${(worst * 100).toFixed(2)}%, 밀도 역전 ${inv}`);
  // 상한 때문에 생기는 드문 경우: 지난주에 10분만 세 번 한 사람의 30분 묶음(골반 드릴 · 브릿지 · 캣카우 · 벽 앉기 · 굴곡근 스트레치)은 체감 배율이 모두 ×1.6이면 세트가 다 상한에 닿는다.
  //   굴곡근 스트레치를 65~70초로 늘릴 수 없게 되자 하드가 벽 앉기(쉬는 시간 40초)에 한 세트를 더해 보통보다 밀도가 낮아졌다 → 반복 동작에 한 세트를 더하는 쪽으로 고친다
  const h3 = []; [0, 2, 4].forEach(o => { const d = SC.shift('2026-10-05', o), r = simple({ history: h3, minutes: 10, today: d, level: 'normal' }); h3.push(SC.makeEntry(d, r, r.steps.map(() => ({ d: 0, form: null, reps: null })), r.est, 1, false)); });
  const all16 = Object.fromEntries(POOL.map(id => [id, 1.6])), C = LV3.map(level => simple({ history: h3, prog: all16, minutes: 30, today: '2026-10-18', level })), cd = C.map(dens), ws = C.map(r => r.steps.find(h => h.id === 'wallSit'));
  ok(idsOf(C[2]).join() === 'ppt,bridge,catCow,wallSit,hipFlexor' && cd[0] < cd[1] && cd[1] < cd[2] && C.every(r => Math.abs(r.est - 1800) <= 54) && ws.every(h => h.sets === 3) && C[2].steps.find(h => h.id === 'bridge').sets === 5 && C.every(r => r.steps.find(h => h.id === 'hipFlexor').sec === 60 && r.steps.every(h => h.sets <= 6)),
    '세트가 모두 상한인 30분 묶음(×1.6): 밀도 ' + cd.map(x => (x * 100).toFixed(1) + '%').join(' < ') + ' · 하드는 ' + C[2].steps.map(h => h.sets + '×' + h.sec).join(' ') + ' (벽 앉기 3세트 그대로, 한 발 브릿지에 한 세트)');
  const cap0 = SC.SEC_MAX.stretch; // 엔진의 값(위에서 60임을 확인했다)으로 되돌린다: 숫자를 써넣지 않는다
  SC.SEC_MAX.stretch = 75;
  try { const O = LV3.map(level => simple({ history: h3, prog: all16, minutes: 30, today: '2026-10-18', level })), od = O.map(dens); ok(od[0] < od[1] && od[1] < od[2] && O[2].steps.find(h => h.id === 'bridge').sets === 4 && O[2].steps.find(h => h.id === 'hipFlexor').sec === 70, '상한을 75초로 되돌리면 그 묶음은 전과 같다: 하드 ' + O[2].steps.map(h => h.sets + '×' + h.sec).join(' ')); }
  finally { SC.SEC_MAX.stretch = cap0; }
  // 새로 시작한 사람(체감 배율 없음)의 단순 30분: 이지 · 보통은 그대로이고, 하드만 70 → 60초
  const f30 = LV3.map(level => simple({ minutes: 30, level }).steps.find(h => h.id === 'hipFlexor'));
  ok(f30.map(h => h.sets + '×' + h.sec).join(' · ') === '3×55 · 3×60 · 3×60', '단순 30분 굴곡근 스트레치(새로 시작): ' + f30.map(h => h.sets + '×' + h.sec).join(' · ') + ' (하드는 전에 3×70)');
}
// 45) 쉬워지면 한 번 알리기 (session.js '쉬워지면 한 번 알리기'): 2주 · 운동한 날 4일 · 모두 쉬움·적당 · 절반 이상이 체감 배율 상한일 때 다음 단계를 권한다
{
  ok(SC.PROG_TOP === 1.6 && SC.nextProg(SC.PROG_TOP, -1) === SC.PROG_TOP && SC.nextProg(1.46, -1) === SC.PROG_TOP && SC.UP.span === 14 && SC.UP.days === 4 && SC.UP.wait === 28, "체감 배율의 상한 ×1.6 = nextProg가 자르는 값 ('쉬움' 다섯 번에 닿는다), 2주 · 4일 · 4주");
  const D0 = '2026-09-07'; // 월요일
  // 실제 엔진으로 하루씩: sched(d) 그날 운동하는가 / rate(h, i, k) 체감(-1 쉬움 · 0 적당 · 1 힘듦 · 2 못 끝냄 · 'skip') / 홈을 열 때마다 묻고 pick('yes' · 'no' · 없으면 두기)대로 답한다
  //   quit(k, d) 몇 가지만 하고 나가는가(0 = 끝까지. v7.4: 앱의 중간 종료처럼 SC.cutEntry로 적는다 — 일반은 끝낸 것까지만, 단순은 나머지를 건너뜀으로)
  const sim = ({ level = 'easy', mode = 'simple', minutes = 10, days = 84, sched = () => true, rate = () => -1, pick, at = {}, quit = () => 0 }) => {
    const s = Object.assign(SC.fresh(), { level, mode }), ev = []; let k = 0, open = false;
    const ask = (d, day) => { const o = SC.levelUp(s, day); if (!o) { open = false; return; } if (!open) ev.push([d + 1, s.level + '/' + s.mode, o.kind + ':' + o.to, o]); open = true; if (pick === 'yes') { SC.takeUp(s, o, day); open = false; } else if (pick === 'no') { SC.keepUp(s, day); open = false; } };
    for (let d = 0; d < days; d++) {
      const day = SC.shift(D0, d); if (at[d]) at[d](s, day);
      ask(d, day);
      if (!sched(d)) continue;
      const r = SC.recommend(SC.recInput(s, minutes, day)), res = r.steps.map((h, i) => { const x = rate(h, i, k, d); return x === 'skip' ? { d: 2, form: null, reps: null, skip: true } : { d: x, form: null, reps: null }; });
      const q = quit(k, d), done = q > 0 && q < res.length ? res.slice(0, q) : res;
      done.forEach((x, i) => { s.prog[r.steps[i].id] = SC.nextProg(s.prog[r.steps[i].id], x.d, x.skip); });
      s.history.push(done === res ? SC.makeEntry(day, r, res, r.est, Date.parse(day + 'T08:00:00') + r.est * 1000, false) : SC.cutEntry(day, r, done, r.est / 2, Date.parse(day + 'T08:00:00') + r.est * 500, false)); k++;
      ask(d, day);
    }
    return { ev, s, days: ev.map(e => e[0]), asks: ev.map(e => e[2]) };
  };
  // 12주 동안 모두 쉬움, 매일: 단순은 14일째에 처음 권하고, 올리면 새 난이도에서 다시 2주
  const yes = sim({ pick: 'yes' }), no = sim({ pick: 'no' }), idle = sim({});
  ok(yes.days.join() === '14,27,40' && yes.asks.join() === 'level:normal,level:hard,mode:full' && yes.s.level === 'hard' && yes.s.mode === 'full', '단순 · 이지 · 매일 10분, 늘 올리기: ' + yes.ev.map(e => `${e[0]}일째 ${e[2]}`).join(' → ') + ' → 하드 · 일반에서 끝');
  ok(no.days.join() === '14,42,70' && no.asks.every(a => a === 'level:normal') && no.s.level === 'easy' && no.s.up === SC.shift(D0, 69) && Object.values(no.s.prog).every(v => v === 1.6), '늘 그대로: ' + no.days.join(' · ') + '일째 (4주에 한 번), 난이도와 시간 조절은 그대로');
  ok(idle.days.join() === '14' && SC.levelUp(idle.s, SC.shift(D0, 84)) !== null, '누르지 않고 두면: 14일째에 한 번 뜬 채로 있다 (새로 뜨는 일은 없음)');
  const t0 = yes.ev[0][3];
  ok(t0.kind === 'level' && t0.to === 'normal' && t0.ids.length >= 3 && t0.ids.every(id => POOL.includes(id)), '권하는 것: { kind: level, to: normal, ids: 최근 2주에 한 동작 ' + t0.ids.length + '가지 }');
  // 올리기 · 그대로가 상태에 하는 일
  { const s = Object.assign(SC.fresh(), { level: 'easy', prog: { bridge: 1.6, hipFlexor: 1.6, hipIR: 1.33, plank: 1.21, deadbug: 0.81 }, up: '2026-01-01' });
    SC.takeUp(s, { kind: 'level', to: 'normal', ids: ['bridge', 'hipFlexor', 'hipIR'] });
    ok(s.level === 'normal' && s.mode === 'simple' && JSON.stringify(s.prog) === '{"deadbug":0.81}' && s.up === '', '올리기: 난이도를 바꾸고 쉬움으로 늘어난 시간을 모두 처음으로 — 그 사이에 하지 않은 동작(플랭크 ×1.21)도. 줄여 둔 동작(데드버그 ×0.81)은 그대로');
    s.prog.sidePlank = 1.1; SC.takeUp(s, { kind: 'mode', to: 'full', ids: ['plank'] });
    ok(s.mode === 'full' && s.level === 'normal' && JSON.stringify(s.prog) === '{"deadbug":0.81}' && !SC.takeUp({ level: 'easy', mode: 'simple' }, { kind: 'level', to: 'normal', ids: ['bridge'] }).prog, '넓히기: 동작 구성을 일반으로 (늘어난 시간은 마찬가지로 모두 처음으로 · 시간 조절이 없는 상태에도 멈추지 않음)');
    ok(SC.keepUp(s, '2026-12-13').up === '2026-12-13' && s.level === 'normal' && s.mode === 'full', '그대로: 그날만 적는다'); }
  // 구성 · 난이도마다: 처음 권하는 날과 권하는 것
  const first = (level, mode, minutes) => { const r = sim({ level, mode, minutes, pick: 'yes' }); return [r.days, r.asks]; };
  ok(first('normal', 'simple', 30)[1].join() === 'level:hard,mode:full' && first('hard', 'simple', 30)[1].join() === 'mode:full' && first('hard', 'simple', 30)[0][0] === 14, '단순 30분: 보통 → 하드 → 일반 구성, 하드에서는 일반 구성 하나만');
  const fe = first('easy', 'full', 30), fh = first('hard', 'full', 30);
  ok(fe[1].join() === 'level:normal,level:hard' && fe[0][0] >= 14 && fe[0][0] <= 21 && fh[0].length === 0, `일반 30분 이지: ${fe[0].join(' · ')}일째 (동작이 많아 절반이 상한에 닿는 날) · 하드 · 일반은 권할 것이 없음(${fh[0].length})`);
  // 힘듦 · 못 끝냄 · 건너뜀
  ok(sim({ rate: (h, i) => (i === 1 ? 1 : -1) }).days.length === 0 && sim({ rate: (h, i) => (i === 2 ? 'skip' : -1) }).days.length === 0 && sim({ rate: (h, i, k) => (k % 10 === 9 && !i ? 2 : -1) }).days.length === 0, '한 동작을 늘 힘듦으로 고르거나, 늘 하나를 건너뛰거나, 열흘에 한 번 못 끝내면: 12주 동안 한 번도 권하지 않음');
  const once = sim({ rate: (h, i, k) => (k === 9 && i === 1 ? 1 : -1), pick: 'no' }), skip1 = sim({ rate: (h, i, k) => (k === 11 && i === 2 ? 'skip' : -1), pick: 'no' });
  ok(once.days[0] === 24 && skip1.days[0] === 26, `10일째에 한 번 힘듦 → ${once.days[0]}일째(그다음 운동부터 2주), 12일째에 한 번 건너뜀 → ${skip1.days[0]}일째`);
  // (v7.4) 둘째 길 — 체감을 누르지 않아도 4주에 한 번은 묻는다 (session.js upTime). 이 자리의 시험은 전에 '모두 적당(쉬움 없음): 시간 조절이 그대로라 권하지 않음'이었다: 일부러 바꿨다.
  //   체감 창은 8초 뒤에 '적당'으로 닫히므로 폰에서 떨어져 따라 하는 사람은 배율이 늘 1이라 첫째 길(절반이 상한)에 닿을 일이 없고, 12주째에도 첫 주와 같은 운동인데 한 번도 묻지 않았다.
  //   ⑤ 센 운동의 첫날이 27일 전(4주째) ⑥ 마지막 날이 14일 전까지 ⑦ 마지막 날과 그 앞 27일 사이에 운동한 날 8일. 이지 · 보통에서 난이도만 묻고(why: 'time'), 첫째 길이 권할 때는 첫째 길이 먼저다
  ok(SC.UP.tspan === 28 && SC.UP.tdays === 8 && SC.UP.tspan === SC.UP.wait, '둘째 길: 4주 · 운동한 날 8일 (그대로 뒤에 쉬는 4주와 같은 길이)');
  const mid = () => 0, byTime = r => r.ev.length > 0 && r.ev.every(e => e[3].why === 'time' && e[3].kind === 'level'), J = x => JSON.stringify(x);
  const m0 = sim({ rate: mid }), mNo = sim({ rate: mid, pick: 'no' }), mYes = sim({ rate: mid, pick: 'yes' });
  ok(m0.days.join() === '28' && byTime(m0) && m0.asks[0] === 'level:normal' && (SC.levelUp(m0.s, SC.shift(D0, 84)) || {}).why === 'time' && m0.s.level === 'easy' && m0.s.mode === 'simple' && m0.s.up === '' && Object.values(m0.s.prog).every(v => v === 1),
    '모두 적당(쉬움 없음), 두기: 28일째(4주째)에 처음 묻고 떠 있다 — 난이도와 시간 조절은 저절로 달라지지 않는다');
  ok(mNo.days.join() === '28,56,84' && byTime(mNo) && mNo.asks.every(a => a === 'level:normal') && mNo.s.level === 'easy' && mNo.s.up === SC.shift(D0, 83), '모두 적당, 늘 그대로: ' + mNo.days.join(' · ') + '일째 (4주에 한 번), 난이도는 그대로');
  ok(mYes.days.join() === '28,56' && byTime(mYes) && mYes.asks.join() === 'level:normal,level:hard' && mYes.s.level === 'hard' && mYes.s.mode === 'simple' && mYes.s.up === SC.shift(D0, 55) && SC.levelUp(mYes.s, SC.shift(D0, 84)) === null,
    '모두 적당, 늘 올리기: ' + mYes.ev.map(e => `${e[0]}일째 ${e[2]}`).join(' → ') + ' → 하드 · 단순에서 끝 (이 길로는 일반 구성을 권하지 않는다)');
  ok(J(mNo.s.history) === J(m0.s.history) && J(mYes.s.history.slice(0, 27)) === J(m0.s.history.slice(0, 27)) && mYes.s.history[27].lv === 'normal' && m0.s.history[27].lv === 'easy',
    '묻는 것과 그대로는 루틴을 바꾸지 않는다: 두기 · 그대로의 84일 기록이 같고, 올리기도 누르기 전 27일은 같다(28일째 운동부터 보통)');
  ok(no.ev.length === 3 && yes.ev.length === 3 && [...no.ev, ...yes.ev, ...idle.ev].every(e => e[3].why === undefined), '모두 쉬움인 사람은 전과 같다: 14 · 42 · 70일째(올리면 14 · 27 · 40일째) 모두 첫째 길(쉬워졌어요)로 묻는다');
  // 주 3회 · 주 2회도 4주에 한 번(28일에 8일이 주 2회다), 주 1회는 묻지 않는다. 보통에서는 하드를 묻고, 하드에서는 이 길로 아무것도 묻지 않는다(일반 구성은 첫째 길만 권한다)
  const mwf = sim({ rate: mid, sched: d => [0, 2, 4].includes(d % 7), pick: 'no' }), tw = sim({ rate: mid, sched: d => [0, 3].includes(d % 7), pick: 'no' }), wk = sim({ rate: mid, sched: d => d % 7 === 0 });
  ok(mwf.days.join() === '28,56,84' && tw.days.join() === '28,56,84' && byTime(mwf) && byTime(tw) && wk.days.length === 0 && wk.s.history.length === 12, `누르지 않는 사람: 주 3회 ${mwf.days.join(' · ')}일째 · 주 2회(월 · 목) ${tw.days.join(' · ')}일째 · 주 1회는 묻지 않음`);
  const nrm = sim({ rate: mid, level: 'normal', pick: 'yes' }), hs = sim({ rate: mid, level: 'hard' }), hf = sim({ rate: mid, level: 'hard', mode: 'full' }), ef = sim({ rate: mid, mode: 'full', pick: 'yes' });
  ok(nrm.days.join() === '28' && nrm.asks[0] === 'level:hard' && byTime(nrm) && nrm.s.level === 'hard' && nrm.s.mode === 'simple' && hs.days.length === 0 && hf.days.length === 0 && ef.days.join() === '28,56' && byTime(ef) && ef.asks.join() === 'level:normal,level:hard' && ef.s.mode === 'full',
    '보통 · 단순: 28일째 하드, 그 뒤로 없음 / 하드 · 단순과 하드 · 일반: 12주 동안 없음 / 이지 · 일반: 28 · 56일째(구성은 그대로)');
  // 힘듦 · 못 끝냄을 고르면 그다음 운동부터 다시 4주. 건너뛰거나 중간에 끝낸 운동은 세지 않을 뿐, 다시 세게 하지는 않는다(첫째 길의 ③보다 느슨하다)
  const h10 = sim({ rate: (h, i, k) => (k === 9 && i === 1 ? 1 : 0), pick: 'no' }), s12 = sim({ rate: (h, i, k) => (k === 11 && i === 2 ? 'skip' : 0), pick: 'no' });
  const q12 = sim({ rate: mid, quit: k => (k === 11 ? 1 : 0), pick: 'no' }), p12 = sim({ rate: mid, mode: 'full', quit: k => (k === 11 ? 2 : 0), pick: 'no' });
  ok(h10.days.join() === '38,66' && byTime(h10) && s12.days.join() === '28,56,84' && q12.days.join() === '28,56,84' && q12.s.history[11].cut === true && p12.days.join() === '28,56,84' && p12.s.history[11].partial === true,
    `10일째에 한 번 힘듦 → ${h10.days[0]}일째(그다음 운동부터 4주) · 12일째에 한 번 건너뜀 → ${s12.days[0]}일째 · 12일째에 중간 종료(단순 · 일반) → ${q12.days[0]} · ${p12.days[0]}일째`);
  ok(sim({ rate: (h, i, k) => (k % 10 === 9 && !i ? 1 : 0) }).days.length === 0 && sim({ rate: (h, i, k) => (k % 10 === 9 && !i ? 2 : 0) }).days.length === 0 && sim({ rate: (h, i) => (i === 2 ? 'skip' : 0) }).days.length === 0 && sim({ rate: mid, quit: () => 2 }).days.length === 0,
    '열 번에 한 번 힘듦(또는 못 끝냄) · 늘 하나를 건너뜀 · 늘 두 가지만 하고 나감: 12주 동안 한 번도 묻지 않음');
  // 경계: 모두 적당인 10분 운동을 날짜만 달리해서(offs = 오늘보다 며칠 전, 오래된 것부터)
  { const t = SC.shift(D0, 60), mk = offs => { const s = Object.assign(SC.fresh(), { level: 'easy', mode: 'simple' }); for (const o of offs) { const day = SC.shift(t, -o), r = SC.recommend(SC.recInput(s, 10, day)); s.history.push(SC.makeEntry(day, r, r.steps.map(() => ({ d: 0, form: null, reps: null })), r.est, 1, false)); } return s; };
    const up = (offs, day = t) => SC.levelUp(mk(offs), day), on = o => !!o && o.why === 'time' && o.kind === 'level' && o.to === 'normal' && o.ids.length >= 3;
    const A8 = [27, 24, 21, 18, 15, 12, 9, 6], B8 = [26, 24, 21, 18, 15, 12, 9, 6];
    ok(on(up(A8)) && up(B8) === null && on(up(B8, SC.shift(t, 1))), '⑤ 4주째: 첫 운동이 27일 전이면 묻고 26일 전이면 묻지 않는다(이튿날 묻는다)');
    ok(on(up([35, 32, 29, 26, 23, 20, 17, 14])) && up([36, 33, 30, 27, 24, 21, 18, 15]) === null && Array.from({ length: 9 }, (_, i) => on(up(A8, SC.shift(t, i)))).every(Boolean) && up(A8, SC.shift(t, 9)) === null,
      '⑥ 마지막 운동이 14일 전이면 묻고 15일 전이면 묻지 않는다 · 쉬는 날이 지나도 그때까지는 떠 있다');
    ok(up([27, 24, 21, 18, 15, 12, 9]) === null && up([27, 27, 24, 21, 18, 15, 12, 9]) === null && on(up([41, 39, 30, 27, 24, 21, 18, 15, 12])) && up([41, 40, 30, 27, 24, 21, 18, 15, 12]) === null,
      '⑦ 운동한 날 8일: 7일이면(하루에 두 번 해도 하루) 묻지 않는다 · 마지막 운동의 27일 전까지 세고 28일 전은 세지 않는다');
    { const a = mk(A8), b = mk(A8); a.up = SC.shift(t, -27); b.up = SC.shift(t, -28);
      ok(SC.levelUp(a, t) === null && on(SC.levelUp(b, t)) && SC.levelUp({ ...mk(A8), demo: true }, t) === null, "'그대로'를 고른 지 27일이면 묻지 않고 28일이면 다시 묻는다(첫째 길과 같은 4주) · 예시 기록에는 묻지 않는다"); }
    // 끊는 것: 힘듦 · 못 끝냄을 '고른' 운동, 난이도나 구성이 다른 운동. 끊지 않고 세지만 않는 것: 건너뜀이 있는 운동 · 중간 종료 (건너뜀과 중간 종료가 채운 d: 2는 고른 것이 아니다)
    const C9 = [27, 24, 21, 18, 15, 12, 9, 6, 3], ed = f => { const s = mk(C9); f(s.history); return SC.levelUp(s, t); };
    ok(on(ed(() => {})) && ed(h => { h[1].holes[0].d = 1; }) === null && ed(h => { h[1].holes[0].d = 2; }) === null && ed(h => { h[1].lv = 'normal'; }) === null && ed(h => { h[1].partial = true; }) === null,
      '24일 전 운동에서 힘듦 · 못 끝냄을 골랐거나 그 운동이 다른 난이도 · 다른 구성이면: 거기서 끊겨(센 첫날 21일 전) 묻지 않는다');
    ok(on(ed(h => { Object.assign(h[1].holes[0], { d: 2, skip: true }); })) && on(ed(h => { h[1].cut = true; })) && on(ed(h => { h[8].cut = true; })) && ed(h => { h[0].cut = true; }) === null && ed(h => { h[1].cut = true; h[2].holes[0].skip = true; }) === null,
      '건너뜀 · 중간 종료는 끊지 않고 세지만 않는다: 가운데나 맨 뒤 하나가 그래도 묻는다 · 첫 운동이 그러면 4주가 안 되고(센 첫날 24일 전), 둘이 그러면 8일이 안 돼 묻지 않는다');
    // ⑥ ⑦의 '마지막 운동'은 세지 않는 운동(건너뜀 · 중간 종료)이어도 된다: 마지막으로 '센' 운동에서부터 세면, 어제 운동한 사람의 알림이 운동하지 않은 아침에 사라진다(센 운동이 15일 전이 되는 날)
    { const cutAt = (offs, n) => { const s = mk(offs); s.history.slice(-n).forEach(e => { e.cut = true; }); return s; }, two = Array.from({ length: 14 }, (_, i) => 28 - i); // 28 ~ 15일 전에 날마다
      const a = cutAt([...two, 10, 5, 1], 3), stay = Array.from({ length: 14 }, (_, i) => on(SC.levelUp(a, SC.shift(t, i))));
      ok(on(SC.levelUp(a, t)) && stay.every(Boolean) && SC.levelUp(a, SC.shift(t, 14)) === null && SC.levelUp(mk(two), t) === null && on(SC.levelUp(mk(two), SC.shift(t, -1))),
        '센 운동은 15일 전이 마지막이어도 그 뒤로 중간에 끝낸 운동이 있으면(어제) 알림은 그대로다: 마지막 운동 뒤 14일째까지 · 그런 운동이 없으면 15일째에 없다');
      ok(on(SC.levelUp(cutAt([27, 26, 25, 24, 23, 22, 21, 20, 0], 1), t)) && SC.levelUp(cutAt([28, 27, 26, 25, 24, 23, 22, 21, 0], 1), t) === null,
        '창은 세지 않는 운동을 해도 옮겨 간다: 오늘 중간에 끝낸 운동의 27일 전까지 센 날이 8일이면 묻고, 7일이면(하루가 28일 전) 그 운동 뒤로 묻지 않는다'); }
  }
  // 쉬움을 가끔만 고르는 사람(브릿지만 늘 쉬움 = 네 가지 가운데 하나만 상한): 첫째 길에는 닿지 않고 28일째에 둘째 길로 묻는다. 올리면 늘어난 시간은 이 길에서도 처음으로 돌아간다(올리기는 한 가지: takeUp)
  //   그 사람의 알림은 그것을 말한다(o.reset → 첫째 길과 같은 둘째 줄). 늘어난 시간이 없는 사람(m0)에게는 말하지 않는다
  { const one = sim({ rate: h => (h.id === 'bridge' ? -1 : 0), days: 28 }), t28 = SC.shift(D0, 28), o = SC.levelUp(one.s, t28), was = { ...one.s.prog }, txt = o ? SC.upText(o, 'simple') : {};
    if (o) SC.takeUp(one.s, o, t28);
    ok(one.days.join() === '28' && byTime(one) && !!o && o.why === 'time' && o.ids.length === 4 && was.bridge === 1.6 && Object.values(was).filter(v => v > 1).length === 1 && one.s.level === 'normal' && one.s.up === t28 && !('bridge' in one.s.prog) && Object.values(one.s.prog).every(v => v === 1),
      '브릿지만 늘 쉬움(×1.6), 나머지는 적당: 28일째에 둘째 길로 묻고, 올리면 브릿지의 늘어난 시간은 처음으로');
    const o0 = SC.levelUp(m0.s, SC.shift(D0, 84)), low = Object.assign(SC.fresh(), JSON.parse(J(m0.s))); low.prog.bridge = 0.81;
    ok(o.reset === true && txt.head === '4주째 같은 난이도예요' && `${txt.ask} ${txt.more}.` === '보통으로 올려 볼까요? 쉬움으로 늘어난 시간은 처음으로 돌려요.' && !!o0 && o0.why === 'time' && !('reset' in o0) && SC.upText(o0, 'simple').more === '힘들면 홈에서 다시 내릴 수 있어요'
      && !('reset' in SC.levelUp(low, SC.shift(D0, 84))) && !('reset' in SC.levelUp(sim({ days: 20 }).s, SC.shift(D0, 20))),
      "둘째 길의 글은 올리면 달라지는 것을 말한다: 쉬움으로 늘어난 시간이 있으면 '쉬움으로 늘어난 시간은 처음으로 돌려요', 없으면(줄여 둔 동작뿐이어도) '힘들면 홈에서 다시 내릴 수 있어요' · 첫째 길의 값에는 reset이 없다"); }
  // 둘째 길은 답하면(올리기 · 그대로) 4주 동안 다시 묻지 않는다. 올리고 나서 새 난이도로 한 번도 운동하지 않고 홈에서 도로 내려도 같은 물음이 곧바로 다시 뜨지 않는다
  //   (올릴 때 그날을 적지 않으면 기록이 그대로라 내리자마자 다시 물었다). 첫째 길의 올리기는 그날을 적지 않는다(늘어난 시간이 처음으로 돌아가 2주가 다시 걸린다)
  { const t = SC.shift(D0, 84), s = Object.assign(SC.fresh(), JSON.parse(J(m0.s))), o = SC.levelUp(s, t);
    SC.takeUp(s, o, t); const upAt = s.up, lv1 = s.level; s.level = 'easy'; // 올리기 → 홈에서 도로 이지
    const quiet = Array.from({ length: 28 }, (_, i) => SC.levelUp(s, SC.shift(t, i)) === null), bare = Object.assign(SC.fresh(), JSON.parse(J(m0.s)));
    SC.takeUp(bare, o); bare.level = 'easy'; // today 없이 부르면(옛 부르는 꼴) 적지 않는다: 그러면 곧바로 다시 묻는다 — 앱이 today를 넘기는지는 아래 '올리기는 SC.takeUp' 시험이 본다
    const e1 = sim({ days: 20 }).s, oe = SC.levelUp(e1, SC.shift(D0, 20)); SC.takeUp(e1, oe, SC.shift(D0, 20));
    ok(!!o && o.why === 'time' && lv1 === 'normal' && upAt === t && quiet.slice(0, 14).every(Boolean) && bare.up === '' && (SC.levelUp(bare, t) || {}).why === 'time' && !!oe && oe.why === undefined && e1.up === '' && SC.takeUp({ level: 'easy', mode: 'simple', prog: {}, up: 'x' }, { kind: 'level', to: 'normal', ids: [], why: 'time' }, '2026-13-45').up === '',
      '둘째 길로 올린 날을 적는다(S.up): 곧바로 도로 내려도 다시 묻지 않는다 · 첫째 길의 올리기와 날짜가 아닌 값은 적지 않는다'); }
  // 둘째 길의 글: 쉬워졌다고 하지 않는다(체감을 고른 적이 없을 수 있다). 지난 기간과 되돌릴 길만 적는다. 앱은 '${ask} ${more}.'로 잇는다
  { const a = SC.upText({ kind: 'level', to: 'normal', why: 'time' }, 'simple'), b = SC.upText({ kind: 'level', to: 'hard', why: 'time' }, 'full'), all = Object.values(a).concat(Object.values(b)).join(' ');
    ok(a.head === '4주째 같은 난이도예요' && a.ask === '보통으로 올려 볼까요?' && a.more === '힘들면 홈에서 다시 내릴 수 있어요' && a.yes === '올리기' && a.no === '그대로' && b.head === a.head && b.more === a.more && b.yes === a.yes && b.no === a.no
      && `${b.ask} ${b.more}.` === '하드로 올려 볼까요? 힘들면 홈에서 다시 내릴 수 있어요.' && !/[×%]|배율|쉬워|쉬움/.test(all) && SC.upText({ kind: 'level', to: 'hard' }, 'simple').head === '기본 동작이 쉬워졌어요',
      "둘째 길의 글: '4주째 같은 난이도예요 / 하드로 올려 볼까요? 힘들면 홈에서 다시 내릴 수 있어요.' [올리기][그대로] — 쉬워졌다는 말이 없다 (첫째 길의 글은 그대로)"); }
  // 쉬는 날에도 그대로(보통 · 주 3회 · 누르지 않음 · 두기, 12주 뒤로 3주 쉼): 28일째 아침에 처음 뜬 뒤로 아침 · 저녁 모두 떠 있고, 마지막 운동 뒤 14일째까지 · 15일째부터는 없다
  { const s = Object.assign(SC.fresh(), { level: 'normal', mode: 'simple' }), seen = [], work = d => d < 84 && [0, 2, 4].includes(d % 7), lastW = 81;
    for (let d = 0; d < 104; d++) { const day = SC.shift(D0, d), am = !!SC.levelUp(s, day);
      if (work(d)) { const r = SC.recommend(SC.recInput(s, 10, day)); s.history.push(SC.makeEntry(day, r, r.steps.map(() => ({ d: 0, form: null, reps: null })), r.est, Date.parse(day + 'T08:00:00'), false)); }
      seen.push([am, !!SC.levelUp(s, day)]); }
    const first = seen.findIndex(x => x[0] || x[1]), on = seen.slice(first, lastW + 15), off = seen.slice(lastW + 15);
    ok(s.history.length === 36 && s.history[35].date === SC.shift(D0, lastW) && first === 27 && seen[27][0] && on.length === 69 && on.every(x => x[0] && x[1]) && off.length === 8 && off.every(x => !x[0] && !x[1]) && s.level === 'normal',
      `누르지 않는 주 3회, 두기: ${first + 1}일째 아침(쉬는 날)에 처음 뜨고, 그 뒤 ${on.length}일은 아침 · 저녁 모두 떠 있다. 마지막 운동 뒤 15일째부터는 없다 · 난이도는 끝까지 보통`); }
  // 여러 사람 × 12주를 두기 · 그대로 · 올리기로 한 번씩 (매일 · 주 3회 · 주 1회 × 늘 쉬움 · 누르지 않음 · 섞어서(쉬움 · 힘듦 · 못 끝냄 · 건너뜀 · 중간 종료) × 이지 · 보통 · 하드 × 단순 · 일반 = 54명, 5 · 10 · 30분):
  //   ⓐ 묻는 것은 상태를 바꾸지 않는다 ⓑ 올리기를 누르지 않으면 난이도 · 구성은 끝까지 그대로 ⓒ 두기와 그대로의 기록(날마다 한 루틴) · 시간 조절이 같고, 올리기도 처음 누른 날의 앞까지는 같다
  //   ⓓ 그대로 뒤 27일은 어느 길로도 묻지 않는다 ⓔ 둘째 길은 이지 · 보통에서 난이도만 묻는다 ⓕ 누르지 않는 사람이 하드면 한 번도 묻지 않고, 올리기만 눌러도 일반 구성으로 가지 않는다
  { const SCH = { 매일: () => true, '주 3회': d => [0, 2, 4].includes(d % 7), '주 1회': d => d % 7 === 0 }, hash = (u, k, i) => rng32(u * 7919 + k * 131 + i).rnd();
    const TAP = { 쉬움: () => () => -1, 누르지않음: () => mid, 섞어서: u => (h, i, k) => { const q = hash(u, k, i); return q < 0.3 ? -1 : q < 0.33 ? 1 : q < 0.34 ? 2 : q < 0.38 ? 'skip' : 0; } };
    let u = 0, dirty = 0, moved = 0, diff = 0, early = 0, loud = 0, bad = 0, hardAsk = 0, wide = 0, byT = 0, byE = 0, tPeople = 0;
    for (const sc of Object.keys(SCH)) for (const tp of Object.keys(TAP)) for (const level of SC.LEVEL_KEYS) for (const mode of ['simple', 'full']) {
      const me = ++u, base = { level, mode, minutes: [10, 5, 30][me % 3], sched: SCH[sc], rate: TAP[tp](me), quit: tp === '섞어서' ? k => (hash(me, k, 99) < 0.05 ? 1 : 0) : () => 0 };
      const pure = new Proxy({}, { get: () => (s, day) => { const j = J(s); SC.levelUp(s, day); if (J(s) !== j) dirty++; } });
      const a = sim({ ...base, at: pure }), b = sim({ ...base, pick: 'no' }), c = sim({ ...base, pick: 'yes' });
      if (a.s.level !== level || a.s.mode !== mode || b.s.level !== level || b.s.mode !== mode) moved++;
      if (J(a.s.history) !== J(b.s.history) || J(a.s.prog) !== J(b.s.prog)) diff++;
      const d1 = c.ev.length ? SC.shift(D0, c.ev[0][0] - 1) : '9999', before = h => h.filter(e => e.date < d1);
      if (J(before(c.s.history)) !== J(before(a.s.history))) early++;
      if (b.days.some((d, i) => i && d - b.days[i - 1] < 28)) loud++;
      for (const e of [...a.ev, ...b.ev, ...c.ev]) { if (e[3].why === 'time') { byT++; if (e[3].kind !== 'level' || /^hard/.test(e[1]) || !['normal', 'hard'].includes(e[3].to)) bad++; } else { byE++; if (e[3].why !== undefined) bad++; } }
      if (b.ev.some(e => e[3].why === 'time')) tPeople++;
      if (tp === '누르지않음') { if (level === 'hard') hardAsk += a.ev.length + b.ev.length + c.ev.length; if (c.asks.includes('mode:full') || c.s.mode !== mode) wide++; }
    }
    ok(u === 54 && dirty === 0 && moved === 0 && diff === 0 && early === 0 && loud === 0 && bad === 0 && hardAsk === 0 && wide === 0 && byT >= 30 && byE >= 30 && tPeople >= 10,
      `54명 × 12주 × (두기 · 그대로 · 올리기): 묻다가 바뀐 상태 ${dirty} · 저절로 바뀐 난이도 · 구성 ${moved} · 두기와 그대로의 기록이 다른 사람 ${diff} · 올리기 전에 달라진 사람 ${early} · 그대로 뒤 4주 안에 다시 물은 사람 ${loud} · 둘째 길이 난이도 말고 다른 것을 물은 일 ${bad} (둘째 길 ${byT}번 · 첫째 길 ${byE}번, 둘째 길로 물은 사람 ${tPeople}명)`); }
  // 주 2회 · 주 1회
  const twice = sim({ minutes: 30, sched: d => [0, 3].includes(d % 7), pick: 'yes' }), weekly = sim({ minutes: 30, sched: d => d % 7 === 0 });
  ok(twice.days.join() === '15,32,50' && twice.asks.join() === 'level:normal,level:hard,mode:full' && weekly.days.length === 0, `주 2회(월 · 목) 30분: ${twice.days.join(' · ')}일째 (운동 5번에 상한) · 주 1회는 2주에 4일을 못 채워 권하지 않음`);
  // 중간에 끝낸 운동 · 난이도나 구성이 다른 기록에서 다시 센다. 예시 기록 · 모양이 틀린 값
  const base = sim({ days: 20 }).s, today = SC.shift(D0, 20), cl = () => JSON.parse(JSON.stringify(base));
  ok(SC.levelUp(base, today) !== null && SC.levelUp({ ...cl(), demo: true }, today) === null && SC.levelUp(null, today) === null && SC.levelUp({ ...cl(), history: 'x' }, today) === null, '20일 동안 모두 쉬움: 권함 / 예시 기록 · 빈 값에는 권하지 않음');
  { const a = cl(); a.history[a.history.length - 1].cut = true; const b = cl(); b.history[b.history.length - 3].lv = 'normal'; const c = cl(); c.level = 'normal'; const d = cl(); d.mode = 'full'; const e = cl(); e.prog = {};
    ok(SC.levelUp(a, today) === null && SC.levelUp(b, today) === null && SC.levelUp(c, today) === null && SC.levelUp(d, today) === null && SC.levelUp(e, today) === null, '마지막 운동이 중간 종료 · 사흘 전 운동이 다른 난이도 · 지금 난이도나 구성이 기록과 다름 · 시간 조절이 처음 그대로 → 권하지 않음'); }
  { const a = cl(); a.up = SC.shift(today, -27); const b = cl(); b.up = SC.shift(today, -28); const c = cl(); c.up = SC.shift(today, 5); const d = cl(); d.up = '<b>';
    ok(SC.levelUp(a, today) === null && SC.levelUp(b, today) !== null && SC.levelUp(c, today) !== null && SC.levelUp(d, today) !== null, "'그대로'를 고른 지 27일이면 묻지 않고 28일이면 다시 묻는다 (앞날의 날짜 · 엉뚱한 값은 없는 것으로)"); }
  ok(SC.entryMode({ min: 30, holes: Array(5) }) === 'simple' && SC.entryMode({ min: 30, holes: Array(9) }) === 'full' && SC.entryMode({ min: 30, holes: Array(3), partial: true }) === 'full' && SC.MINUTES.every(m => SC.STEPS[m] !== NS[m]), '기록의 동작 구성은 가짓수로 가린다 (일반 3 · 6 · 9 · 18 / 단순 2 · 3 · 5 · 10: 겹치지 않음)');
  // 올린 뒤 손으로 되돌린 사람: 되돌린 난이도에서 다시 2주
  const back = sim({ pick: 'yes', at: { 20: s => { s.level = 'easy'; } } });
  ok(back.days[0] === 14 && back.days[1] === 34 && back.asks[1] === 'level:normal', '올린 뒤 21일째에 손으로 이지로 되돌리면: 이지에서 다시 2주(34일째)');
  // 알림의 글
  const T = (kind, to, mode) => SC.upText({ kind, to }, mode);
  ok(T('level', 'normal', 'simple').head === '기본 동작이 쉬워졌어요' && T('level', 'normal', 'simple').ask === '보통으로 올려 볼까요?' && T('level', 'hard', 'simple').ask === '하드로 올려 볼까요?' && T('mode', 'full', 'simple').ask === '일반 구성으로 넓혀 볼까요?' && T('level', 'hard', 'full').head === '지금 동작이 쉬워졌어요', '글: 기본 동작이 쉬워졌어요 · 보통으로 올려 볼까요? / 하드로 올려 볼까요? / 일반 구성으로 넓혀 볼까요?');
  ok(T('level', 'normal').yes === '올리기' && T('mode', 'full').yes === '넓히기' && [T('level', 'normal'), T('level', 'hard'), T('mode', 'full')].every(t => t.no === '그대로' && !/[×%]|배율/.test(Object.values(t).join(' '))), '버튼: 올리기(구성은 넓히기) · 그대로. ×, %, 배율이 없음');
  // (재검토) 주 2회(화 · 금)를 모두 쉬움으로, 답하지 않고 두기: 한 번 뜬 뒤로는 운동하는 날 아침에도 떠 있다
  //   (고치기 전에는 운동하는 날 아침마다 사라졌다가 운동을 마치면 다시 떴다: 넷째 운동이 꼭 14일 전이라 '최근 14일에 4일'에서 빠졌다)
  { const s = Object.assign(SC.fresh(), { level: 'easy', mode: 'simple' }), seen = [];
    for (let d = 0; d < 56; d++) { const day = SC.shift(D0, d), am = !!SC.levelUp(s, day);
      if ([1, 4].includes(d % 7)) { const r = SC.recommend(SC.recInput(s, 10, day)); r.steps.forEach(h => { s.prog[h.id] = SC.nextProg(s.prog[h.id], -1); }); s.history.push(SC.makeEntry(day, r, r.steps.map(() => ({ d: -1, form: null, reps: null })), r.est, Date.parse(day + 'T08:00:00'), false)); }
      seen.push((am ? 'a' : '-') + (SC.levelUp(s, day) ? 'p' : '-')); }
    const first = seen.findIndex(x => x !== '--'), after = seen.slice(first + 1);
    ok(first === 15 && seen[first] === '-p' && after.length === 40 && after.every(x => x === 'ap'), `주 2회(화 · 금) 10분, 두기: ${first + 1}일째 운동을 마친 뒤 처음 뜨고, 그 뒤 ${after.length}일은 아침 · 저녁 모두 떠 있다 (운동하는 날 아침 포함: ${after.filter((x, i) => [1, 4].includes((first + 1 + i) % 7)).length}일)`); }
  // 창의 끝(v7.4: 창은 오늘이 아니라 마지막 운동에서 끝난다): 넷째 운동일이 마지막 운동의 꼭 14일 전이면 센다, 15일 전이면 세지 않는다. 운동 다섯 번(배율은 상한)을 날짜만 달리해서
  { const mk = offs => { const s = Object.assign(SC.fresh(), { level: 'easy', mode: 'simple' }), t = SC.shift(D0, 30); for (const o of offs) { const day = SC.shift(t, -o), r = SC.recommend(SC.recInput(s, 10, day)); r.steps.forEach(h => { s.prog[h.id] = SC.nextProg(s.prog[h.id], -1); }); s.history.push(SC.makeEntry(day, r, r.steps.map(() => ({ d: -1, form: null, reps: null })), r.est, 1, false)); } return [s, t]; };
    const [a, ta] = mk([20, 17, 10, 7, 3]), [b, tb] = mk([21, 18, 10, 7, 3]), [c, tc] = mk([14, 14, 13, 12, 11]); // c: 운동한 날은 나흘(하루에 두 번)
    ok(SC.levelUp(a, ta) !== null && SC.levelUp(b, tb) === null && Object.values(c.prog).every(v => v === 1.6) && SC.levelUp(c, tc) !== null, '운동한 날 세기: 마지막 운동과 그 앞 14일(넷째 운동일이 마지막 운동의 14일 전이면 권하고 15일 전이면 권하지 않는다)');
    // 운동하지 않은 날이 지나도 그대로다: 마지막 운동 뒤 14일째까지 떠 있고 15일째부터는 권하지 않는다 (a의 마지막 운동은 사흘 전, c는 11일 전)
    const stays = (s, t, n) => Array.from({ length: n }, (_, i) => SC.levelUp(s, SC.shift(t, i)) !== null);
    ok(stays(a, ta, 12).every(Boolean) && SC.levelUp(a, SC.shift(ta, 12)) === null && stays(c, tc, 4).every(Boolean) && SC.levelUp(c, SC.shift(tc, 4)) === null && SC.levelUp(b, SC.shift(tb, 5)) === null,
      '쉬는 날이 지나도 알림은 그대로: 마지막 운동 뒤 14일째까지 · 15일째부터는 권하지 않는다 (고치기 전에는 오늘부터 세어서 c는 이튿날 사라졌다)'); }
  // (v7.4) 요일이 주마다 다른 주 2회(8주, 10분, 모두 쉬움)를 답하지 않고 두기: 한 번 뜬 뒤로는 운동하지 않은 날에도, 운동하는 날 아침에도 떠 있다.
  //   마지막 운동(53일째) 뒤 14일째까지 떠 있다가 15일째에 사라진다 (고치기 전에는 운동하는 날 아침마다, 또 쉰 지 아흐레째에 사라졌다)
  { const cal = [[0, 3], [1, 5], [2, 4], [0, 6], [3, 5], [1, 2], [4, 6], [0, 3]], work = new Set(cal.flatMap((w, i) => w.map(o => 7 * i + o))), lastW = Math.max(...work);
    const s = Object.assign(SC.fresh(), { level: 'easy', mode: 'simple' }), seen = [];
    for (let d = 0; d < lastW + 20; d++) { const day = SC.shift(D0, d), am = !!SC.levelUp(s, day);
      if (work.has(d)) { const r = SC.recommend(SC.recInput(s, 10, day)); r.steps.forEach(h => { s.prog[h.id] = SC.nextProg(s.prog[h.id], -1); }); s.history.push(SC.makeEntry(day, r, r.steps.map(() => ({ d: -1, form: null, reps: null })), r.est, Date.parse(day + 'T08:00:00'), false)); }
      seen.push([am, !!SC.levelUp(s, day)]); }
    const first = seen.findIndex(x => x[1]), on = seen.slice(first + 1, lastW + 15), off = seen.slice(lastW + 15);
    ok(work.size === 16 && lastW === 52 && first === 16 && !seen[first][0] && on.length === 50 && on.every(x => x[0] && x[1]) && off.length === 5 && off.every(x => !x[0] && !x[1]),
      `요일이 주마다 다른 주 2회, 두기: ${first + 1}일째 운동을 마친 뒤 처음 뜨고, 그 뒤 ${on.length}일은 아침 · 저녁 모두 떠 있다(운동하는 날 아침 ${[...work].filter(d => d > first).length}번 · 쉬는 날 ${on.length - [...work].filter(d => d > first).length}일). 마지막 운동 뒤 15일째부터는 없다`); }
  // (v7.4) 주 1회는 요일이 어떻게 바뀌어도 권하지 않는다: 서로 다른 네 주의 운동은 가장 붙어도 일요일 → 3주 뒤 월요일 = 15일 사이(창은 14일 앞까지)
  { const cal = [0, 2, 4, 1, 6, 0, 0, 0, 6, 0, 0, 0], work = new Set(cal.map((o, i) => 7 * i + o)), s = Object.assign(SC.fresh(), { level: 'easy', mode: 'simple' }); let shown = 0, tight = 0;
    for (let d = 0; d < 84; d++) { const day = SC.shift(D0, d); if (SC.levelUp(s, day)) shown++;
      if (work.has(d)) { const r = SC.recommend(SC.recInput(s, 10, day)); r.steps.forEach(h => { s.prog[h.id] = SC.nextProg(s.prog[h.id], -1); }); s.history.push(SC.makeEntry(day, r, r.steps.map(() => ({ d: -1, form: null, reps: null })), r.est, Date.parse(day + 'T08:00:00'), false));
        if (s.history.length >= 4 && SC.shift(day, -15) === s.history[s.history.length - 4].date) tight++; }
      if (SC.levelUp(s, day)) shown++; }
    ok(shown === 0 && tight === 2 && s.history.length === 12 && Object.values(s.prog).filter(v => v === 1.6).length >= 3, `요일이 바뀌는 주 1회 12주: 한 번도 권하지 않음 (넷째 운동이 꼭 15일 전인 날 ${tight}번 포함)`); }
  // (v7.4) 주 2회를 아무 요일에나 하는 40명 × 12주(쉬움 · 적당): 운동하지 않은 사이에(쉬는 날, 운동하는 날 아침) 답하지 않은 알림이 사라지는 일은 없다.
  //   운동을 마친 바로 뒤에는 사라질 수 있다(새 창에 운동한 날이 4일이 안 되거나, 창에 새로 들어온 동작이 아직 상한에 닿지 않았을 때): 고치지 않은 것 — 수만 적어 둔다
  { const R = rng32(7402); let idle = 0, after = 0, ever = 0;
    for (let u = 0; u < 40; u++) { const s = Object.assign(SC.fresh(), { level: 'easy', mode: 'simple' }); let on = false, any = false, days2 = [];
      for (let d = 0; d < 84; d++) { const day = SC.shift(D0, d); if (d % 7 === 0) days2 = [R.int(7), R.int(7)];
        const am = !!SC.levelUp(s, day), rest = s.history.length ? Math.round((Date.parse(day) - Date.parse(s.history[s.history.length - 1].date)) / 864e5) : 0;
        if (on && !am && rest <= SC.UP.span) idle++; on = am;
        if (days2.includes(d % 7)) { const r = SC.recommend(SC.recInput(s, 10, day)), res = r.steps.map(() => ({ d: R.int(10) < 7 ? -1 : 0, form: null, reps: null }));
          res.forEach((x, i) => { s.prog[r.steps[i].id] = SC.nextProg(s.prog[r.steps[i].id], x.d); }); s.history.push(SC.makeEntry(day, r, res, r.est, Date.parse(day + 'T08:00:00'), false));
          const pm = !!SC.levelUp(s, day); if (on && !pm) after++; on = pm; }
        any = any || on; }
      if (any) ever++; }
    ok(idle === 0 && ever >= 30 && after > 0, `아무 요일에나 주 2회 하는 40명 × 12주: 알림을 본 사람 ${ever}명, 운동하지 않은 사이에 사라진 것 ${idle}번 (운동을 마친 바로 뒤에 사라진 것 ${after}번은 남아 있다)`); }
  // 절반: 최근에 한 동작의 꼭 절반이 상한이면 권한다(5분 = 두 가지 가운데 하나). 그보다 적으면 권하지 않는다
  { const s5 = sim({ minutes: 5, days: 20 }).s, t5 = SC.shift(D0, 20), ids = SC.levelUp(s5, t5).ids, half = JSON.parse(JSON.stringify(s5)), none = JSON.parse(JSON.stringify(s5));
    half.prog[ids[0]] = 1.46; none.prog[ids[0]] = 1.46; none.prog[ids[1]] = 1.46;
    ok(ids.length === 2 && SC.levelUp(half, t5) !== null && SC.levelUp(none, t5) === null, '두 가지 가운데 하나만 상한(꼭 절반)이어도 권한다 · 하나도 아니면 권하지 않는다'); }
  // 견주는 동작은 그 사이(오늘과 그 앞 14일)에 한 것만: 20일 전에 30분(다섯 가지)을 한 번 하고 그 뒤로 5분(두 가지)만 한 사람 — 두 가지가 상한이면 권한다
  { const s = Object.assign(SC.fresh(), { level: 'easy', mode: 'simple' }), t = SC.shift(D0, 20);
    for (let d = 0; d < 20; d++) { const day = SC.shift(D0, d), r = SC.recommend(SC.recInput(s, d ? 5 : 30, day)); r.steps.forEach(h => { s.prog[h.id] = SC.nextProg(s.prog[h.id], -1); }); s.history.push(SC.makeEntry(day, r, r.steps.map(() => ({ d: -1, form: null, reps: null })), r.est, 1, false)); }
    const o = SC.levelUp(s, t), low = Object.keys(s.prog).filter(id => s.prog[id] < 1.6);
    ok(!!o && o.ids.length === 2 && low.length === 3 && low.every(id => s.prog[id] === 1.1) && o.ids.every(id => s.prog[id] === 1.6) && !o.ids.some(id => low.includes(id)), '그 사이에 한 동작(두 가지)만 견준다: 20일 전에 한 번 한 세 가지(×1.1)는 견주지 않는다');
    SC.takeUp(s, o);
    ok(s.level === 'normal' && JSON.stringify(s.prog) === '{}', '올리면 그 세 가지(20일 전에 쉬움으로 늘려 둔 ×1.1)도 처음으로 돌아간다 (v7.4: 전에는 ×1.1인 채 남았다)'); }
  // (v7.4) 일반 구성: 3주 전에 60분을 한 번 하고(모두 쉬움) 그 뒤로 날마다 10분만 한 사람. 22일째에 올리면 — 첫날 늘려 두고 그 뒤로 나오지 않은 동작도 처음으로 돌아간다
  //   (고치기 전에는 최근 2주에 한 동작만 돌려서 브릿지 · 데드버그 들이 ×1.1인 채 남았다: 다시 나오면 늘어난 시간 + 더 센 난이도. 알림은 '쉬움으로 늘어난 시간은 처음으로 돌려요'라고 한다)
  { const s = Object.assign(SC.fresh(), { level: 'easy', mode: 'full' }), t = SC.shift(D0, 21);
    for (let d = 0; d <= 21; d++) { const day = SC.shift(D0, d), r = SC.recommend(SC.recInput(s, d ? 10 : 60, day)); r.steps.forEach(h => { s.prog[h.id] = SC.nextProg(s.prog[h.id], -1); }); s.history.push(SC.makeEntry(day, r, r.steps.map(() => ({ d: -1, form: null, reps: null })), r.est, 1, false)); }
    const o = SC.levelUp(s, t), lastOf = id => s.history.filter(e => e.holes.some(h => h.id === id)).slice(-1)[0].date, old = Object.keys(s.prog).filter(id => s.prog[id] > 1 && !o.ids.includes(id));
    const was = { ...s.prog }; SC.takeUp(s, o);
    ok(!!o && o.kind === 'level' && o.to === 'normal' && s.level === 'normal' && s.mode === 'full' && old.length >= 3 && old.includes('bridge') && lastOf('bridge') === D0 && old.every(id => was[id] === 1.1 && lastOf(id) <= SC.shift(t, -20)) && Object.keys(s.prog).length === 0,
      `일반 구성, 3주 전에 쉬움으로 늘려 두고 그 뒤로 하지 않은 동작 ${old.length}가지(${old.join(' · ')})도 올리면 처음으로: 남은 시간 조절 ${JSON.stringify(s.prog)}`); }
  // 올리기는 쉬움으로 늘어난 시간만 처음으로 돌린다. 힘듦으로 줄여 둔 동작은 그대로 (재검토: 알림은 '쉬움으로 늘어난 시간은 처음으로 돌려요'라고만 하는데 줄여 둔 동작까지 기본 길이로 되돌렸다)
  { const s = sim({ days: 20 }).s, t = SC.shift(D0, 20), o0 = SC.levelUp(s, t); s.prog[o0.ids[1]] = 0.81; s.prog.plank = 0.9;
    const o = SC.levelUp(s, t), was = { ...s.prog }; SC.takeUp(s, o);
    ok(!!o && o.ids.includes(o0.ids[1]) && s.level === 'normal' && s.prog[o0.ids[1]] === 0.81 && s.prog.plank === 0.9 && o.ids.filter(id => was[id] > 1).length === o.ids.length - 1 && o.ids.length >= 3 && o.ids.every(id => was[id] > 1 ? !(id in s.prog) : s.prog[id] === was[id]) && T('level', 'normal', 'simple').more === '쉬움으로 늘어난 시간은 처음으로 돌려요',
      '올리기: 늘어난 동작(×1.6)만 처음으로, 줄여 둔 동작(×0.81)은 그대로 — 알림의 글과 같다'); }
}
// 46) 기록 탭 · 알림 · 백업의 자리 (v7.2). 브라우저 없이 app.js의 글자만 본다
{
  const app = require('fs').readFileSync(D + '/app.js', 'utf8'), code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const fn = (name, end) => { const i = code.indexOf(name); return i < 0 ? '' : code.slice(i, code.indexOf(end || '\n}', i)); };
  const inOrder = (src, list) => list.every((x, i) => src.indexOf(x) >= 0 && (!i || src.indexOf(x) > src.indexOf(list[i - 1])));
  const sv = fn('function statsView(');
  ok(inOrder(sv, ['<h2>정렬 지수 추세</h2>', '<div class="gw sco">', 'data-check>주간 체크하기</button>', '다음 체크 ${md(SC.shift(c.date, 7))}', '${tourCard()}', '<div class="nums">', '<h2>최근 운동</h2>', "${stFold('more')}", '<h2>최근 4주</h2>', "<details class=\"card libd std\" ${stFold('det')}><summary><h2>자세한 기록</h2></summary>", '<h3>목적별 비중 · 이번 주</h3>', '<h3>단련 부위 · 이번 주 vs 지난주</h3>', '<h3>자세 점수 추세</h3>', '<h3>동작별 기록</h3>', '${libSection()}']),
    '기록 탭의 차례: 정렬 지수 추세(세 가지 점수 · 다음 체크) → 바로 투어 → 숫자 셋 → 최근 운동(더 보기) → 최근 4주 → 접힌 자세한 기록(넷) → 도감');
  ok(/rounds\.slice\(0, 3\)\.map\(round\)/.test(sv) && /rounds\.length > 3 \? `<details class="fold2" \$\{stFold\('more'\)\}><summary><span class="c">더 보기<\/span>/.test(sv) && /GKEYS\.map\(g => `<div><span>\$\{GOALS\[g\]\}<\/span><i><em class="\$\{g\}" style="width:\$\{sc\[g\] \|\| 0\}%"><\/em><\/i><b>\$\{sc\[g\] \?\? '–'\}<\/b><\/div>`\)/.test(sv), "최근 운동은 세 줄 + '더 보기', 정렬 지수 카드에 가장 최근 체크의 세 가지 점수");
  ok(/used = Object\.keys\(REGIONS\)\.filter\(r => Math\.round\(\(wk\[r\] \|\| 0\) \/ 60\) \|\| Math\.round\(\(prev\[r\] \|\| 0\) \/ 60\)\)/.test(sv) && /\$\{used\.map\(r => /.test(sv) && !/Object\.keys\(REGIONS\)\.map/.test(sv), '단련 부위: 두 주 모두 0분인 부위는 줄을 만들지 않음');
  const set = fn('function settingsView('), keep = set.split('<details')[0];
  const groups = set.match(/<details\b[\s\S]*?<\/details>/g) || [], [prefs = '', sound = '', mng = ''] = groups;
  ok(/settings: settingsView/.test(code) && /id="settingsPanel"[^>]*tabindex="-1"/.test(keep) && inOrder(keep, ['id="accountOpen"', 'data-plan']) && !/birthYear|data-gender|data-mode|id="sw|backupOut|resetProg|id="wipe"|tourReset|오프라인 사용/.test(keep),
    '설정 화면에서는 계정과 일정에 바로 접근하고 개인 정보와 운동 옵션, 기록 관리는 접어 둔다');
  ok(groups.length === 3 && inOrder(prefs, ["stFold('prefs')", '<summary', '운동과 프로필', '</summary>', 'data-mode=', '출생 연도<small class="st">선택', 'id="birthYear"', '성별<small class="st">선택', 'data-gender=', 'id="swCam"']) && inOrder(sound, ["stFold('sound')", '<summary', '소리와 음성', '</summary>', 'id="swSound"', 'id="swVoice"', 'voxRow()']),
    '운동 설정을 펼치면 동작 구성, 출생 연도, 성별과 카메라가 보이고 소리 설정을 펼치면 비프음, 음성 안내와 목소리가 보인다');
  ok(inOrder(mng, ["stFold('mng', hasLost() || saveBad)", '<summary', '기록 관리', '</summary>', '오프라인 사용', 'id="backupOut"', 'id="backupIn"', 'id="lostOut"', 'id="resetProg"', 'id="wipe"', 'id="tourReset"']) && inOrder(set, ['id="tourReset"', '영상은 전송하지 않아요']),
    '기록 관리에 오프라인 사용, 백업과 초기화 기능을 모으고 읽지 못한 기록이 있거나 저장에 실패하면 자동으로 펼친다. 맺음말에서 영상 전송 정책을 안내한다');
  ok(/let stOpen = \{\};/.test(code) && /const stFold = \(k, force\) => `data-st="\$\{k\}"\$\{stOpen\[k\] \|\| force \? ' open' : ''\}`;/.test(code) && /if \(v\.dataset\.r !== r\) stOpen = \{\};/.test(fn('function route(')) && inOrder(code, ['key = d.dataset?.st', 'd.open && !stOpen[key]', 'stOpen[key] = d.open;', "area.scrollIntoView({ block: 'nearest' })"]),
    '접힌 줄은 다른 화면에서 돌아왔을 때 접히고 같은 화면에서는 다시 그린 뒤에도 열려 있다. 처음 펼칠 때만 보이게 스크롤한다');
  // 홈의 알림 자리: 한 번에 하나 (동작 구성 알림이 먼저), 올리기 · 그대로
  ok(/const homeNote = \(\) => tipNote\(\) \|\| upNote\(\);/.test(code) && /const o = SC\.levelUp\(S, today\(\)\); if \(!o\) return '';/.test(fn('const upNote = ', '\n')) && /id="upYes">\$\{t\.yes\}<\/button><button class="btn ghost" id="upNo">\$\{t\.no\}<\/button>/.test(code), '홈의 알림 자리: 동작 구성 알림이 없을 때 쉬워졌어요 알림 (SC.levelUp · SC.upText)');
  ok(/case 'upYes': \{[^}]*const o = SC\.levelUp\(S, today\(\)\);[\s\S]{0,80}SC\.takeUp\(S, o, today\(\)\); save\(\); recCache = null;/.test(code) && /case 'upNo': SC\.keepUp\(S, today\(\)\); save\(\); suggestionResolved\(\); route\(\);/.test(code) && /if \(SC\.backToSimple\(S, d\.mode\)\) SC\.keepUp\(S, today\(\)\);/.test(code), '올리기는 SC.takeUp(오늘 날짜와 함께: 둘째 길은 그날을 적는다), 그대로는 SC.keepUp으로 저장. 설정에서 하드 · 일반 → 단순으로 직접 돌아오면(SC.backToSimple) 4주 동안 묻지 않음');
  // 백업: 공유 시트 → 내려받기 링크, 둘 다 하지는 않는다. 결과 화면의 한 줄
  const sf = fn('async function sendFile('), xb = fn('async function exportBackup(');
  ok(/navigator\.canShare && navigator\.share && navigator\.canShare\(\{ files: \[file\] \}\)/.test(sf) && /try \{ await navigator\.share\(\{ files: \[file\] \}\); return 'shared'; \}/.test(sf) && /if \(e && e\.name === 'AbortError'\) return 'cancel';/.test(sf) && /return \(await saveFile\(name, text, type\)\) \? 'saved' : 'fail';/.test(sf), '내보내기: 공유할 수 있으면 공유 시트(닫으면 cancel), 아니면 내려받기 링크');
  ok(/if \(S\.demo\) return 'none';/.test(xb) && /data: \{ \.\.\.S, bk: now \}/.test(xb) && /if \(how === 'shared' \|\| how === 'saved'\) \{ S\.bk = Math\.max\(SC\.bkAt\(S, Date\.now\(\)\), now\); save\(\); \}/.test(xb) && /case 'backupOut': case 'bkNow': \{/.test(code), '백업을 내보냈을 때만 그때를 적는다(파일에도 같은 값). 설정의 버튼과 결과의 한 줄이 같은 길');
  ok(/const b = SC\.backupDue\(S, Date\.now\(\), didWork\); return b \? `<button class="bkn" id="bkNow">\$\{SC\.backupText\(b\)\} · <u>내보내기<\/u><br><small>\$\{backupPrivacy\}<\/small><\/button>` : '';/.test(fn('const resultNote = ', '\n')), '결과 화면에서 SC.backupDue가 알릴 때만 백업 보관 안내와 내보내기 버튼 표시');
  ok(/m\.bk = Date\.now\(\);/.test(fn('async function importBackup(')) && /const marks = SC\.laterMarks\(S, E, Date\.now\(\)\);/.test(fn('function mergeExt(')) && /Object\.assign\(S, marks\);/.test(fn('function mergeExt(')), '백업을 불러온 날 = 백업한 날, 두 탭을 합칠 때는 나중 것(SC.laterMarks)');
  const css = require('fs').readFileSync(D + '/style.css', 'utf8');
  ok(/\.fold2 summary\{[^}]*min-height:48px/.test(css) && /\.bkn\{[^}]*min-height:44px/.test(css) && /\.how summary\{min-height:0;padding:12px 0\}/.test(css) && /\.fold2 \.o,\.fold2\[open\] \.c\{display:none\}/.test(css), "누르는 자리: 접힌 줄 48px · 결과의 백업 줄 44px · '어떻게 계산하나요' 45px");
}
/* ---------- v7.2 검토 반영: 결과의 한 문장 · 루틴 한 줄 · 그림 줄 이름 · 구성을 눌러 보기 · 운동한 날 세기 · 누르는 자리 ---------- */
// 47) 결과의 한 문장은 다음에 열릴 루틴에서 그 동작의 한 세트가 실제로 달라질 때만 적는다 (SC.seenChanges · SC.nextRoutines)
//     (검토: 배율이 바뀐 동작을 모두 적었더니 다음 날 루틴이 그대로인 동작에도 '조금 길게 해요'라고 했다 — 60초 상한의 굴곡근 스트레치는 늘 그랬다)
//     (재검토: 방금 한 루틴을 같은 날 · 같은 기록으로 다시 짜서 견줬더니, 일반 구성은 적힌 동작의 70%가 다음 날 루틴에 없었고
//      단순 구성은 주의 마지막 운동 뒤에 열에 하나꼴로 어긋났다 → 이 운동을 기록에 넣은 뒤 오늘부터 이레 동안 실제로 추천될 루틴과 견준다)
{
  const unit = (h, lv) => SC.repsIn(h.id, lv, h.sec) || h.sec, R = rng32(4747), monOf = d => SC.shift(d, -((new Date(d + 'T12:00:00').getDay() + 6) % 7));
  // 사람 하나: 구성 · 난이도 · 그 주(월요일 mon) 앞의 1~3주를 월 · 수 · 금으로 한 기록
  const person = (mode, mon) => {
    const s = Object.assign(SC.fresh(), { level: R.one(SC.LEVEL_KEYS), mode, profile: { birth: 1972, gender: 'm' } });
    for (let w = R.int(3) + 1; w > 0; w--) for (const off of [0, 2, 4]) {
      const d = SC.shift(mon, -7 * w + off), r = SC.recommend(SC.recInput(s, R.one([10, 30]), d)), res = r.steps.map(() => ({ d: R.int(3) - 1, form: null, reps: null }));
      res.forEach((x, i) => { s.prog[r.steps[i].id] = SC.nextProg(s.prog[r.steps[i].id], x.d); });
      s.history.push(SC.makeEntry(d, r, res, r.est, 1, false));
    }
    return s;
  };
  // 그날 운동하고, 앱이 하는 대로(app.js finish → seenAdj) 문장에 적을 동작을 고른다. rate(h, i) = 체감
  const work = (s, min, day, rate = () => R.one([-1, -1, 0, 1, 2])) => {
    const r = SC.recommend(SC.recInput(s, min, day)), before = { ...s.prog }, res = r.steps.map((h, i) => ({ d: rate(h, i), form: null, reps: null }));
    res.forEach((x, i) => { s.prog[r.steps[i].id] = SC.nextProg(s.prog[r.steps[i].id], x.d); });
    s.history.push(SC.makeEntry(day, r, res, r.est, 2, false));
    return { r, min, day, before, seen: SC.seenChanges(r, SC.nextRoutines(s, min, day), before, s.prog).map(c => c[0]), changed: [...new Set(r.steps.map(h => h.id))].filter(id => (before[id] || 1) !== (s.prog[id] || 1)) };
  };
  // 그 뒤 어느 날에 실제로 추천되는 루틴(여기서 따로 짠다)에 그 동작이 있고, 한 세트가 체감대로 달라져 있는가
  const holds = (w, s, day, id) => { const next = SC.recommend(SC.recInput(s, w.min, day)), x = w.r.steps.find(h => h.id === id), y = next.steps.find(h => h.id === id); return !!y && Math.sign(unit(y, next.level) - unit(x, w.r.level)) === Math.sign((s.prog[id] || 1) - (w.before[id] || 1)); };
  // 단순 구성: 화 · 금 · 일요일에 운동한 사람 30명씩. 적힌 동작 = 이번 주의 남은 날(오늘 다시 열 때 포함)과 다음 주(월 · 수) 어느 날에 열어도 맞는 동작, 꼭 그것뿐
  //   (다음 운동이 이번 주일지 다음 주일지는 모른다. 월요일에는 묶음과 시간 가중치를 다시 정한다)
  {
    let n = 0, listed = 0, quiet = 0, wrong = 0, capped = 0, weekOnly = 0; const by = {};
    for (const off of [1, 4, 6]) for (let k = 0; k < 30; k++) {
      const mon = SC.shift('2026-09-07', 7 * R.int(8)), s = person('simple', mon), day = SC.shift(mon, off), w = work(s, R.one(SC.MINUTES), day), next = SC.shift(mon, 7);
      const days = [day, SC.shift(day, 1), next, SC.shift(next, 2)];
      for (const id of w.changed) {
        const on = days.map(d => holds(w, s, d, id)), all = on.every(Boolean), is = w.seen.includes(id), thisWeek = days.every((d, i) => monOf(d) !== mon || on[i]);
        n++; if (is) { listed++; by[off] = (by[off] || 0) + 1; } else quiet++;
        if (is !== all) wrong++;
        if (thisWeek && !all) weekOnly++; // 이번 주 루틴에서는 맞지만 다음 주 월요일 루틴에서는 아닌 것: 적지 않는다
        const h = w.r.steps.find(x => x.id === id); if (id === 'hipFlexor' && h.sec === 60 && s.prog[id] > w.before[id]) { capped++; if (is) wrong++; }
      }
      if (w.seen.some(id => !w.changed.includes(id))) wrong++;
    }
    ok(wrong === 0 && listed >= 60 && quiet >= 60 && [1, 4, 6].every(o => by[o] >= 10) && weekOnly >= 5 && capped >= 5, `단순 구성 90명(화 · 금 · 일요일 운동): 배율이 바뀐 동작 ${n}개 가운데 적는 것 ${listed} · 적지 않는 것 ${quiet} — 이번 주와 다음 주의 실제 루틴과 어긋난 것 ${wrong} (이번 주에만 맞아 적지 않는 것 ${weekOnly}, 60초에 닿은 굴곡근 스트레치를 쉬움으로 고른 ${capped}번은 모두 적지 않음)`);
  }
  // 일반 구성: 날마다 동작이 바뀐다. 적힌 동작 = 오늘부터 이레 뒤까지 어느 날에 열어도 그 루틴에 있고 한 세트가 체감대로 달라진 동작, 꼭 그것뿐
  {
    let n = 0, listed = 0, wrong = 0, gone = 0, later = 0;
    for (let k = 0; k < 60; k++) {
      const mon = SC.shift('2026-09-07', 7 * R.int(8)), s = person('full', mon), day = SC.shift(mon, R.int(7)), w = work(s, R.one(SC.MINUTES), day), tomorrow = SC.recommend(SC.recInput(s, w.min, SC.shift(day, 1)));
      for (const id of w.changed) {
        const on = [0, 1, 2, 3, 4, 5, 6, 7].map(d => holds(w, s, SC.shift(day, d), id)), is = w.seen.includes(id);
        n++; if (is) listed++;
        if (is !== on.every(Boolean)) wrong++;
        if (!tomorrow.steps.some(h => h.id === id)) { gone++; if (is) wrong++; } // 내일 루틴에 없는 동작
        else if (on[1] && !on.every(Boolean)) later++;                             // 내일은 맞지만 그 뒤 며칠 사이에 빠지거나 그대로인 동작
      }
    }
    ok(wrong === 0 && listed >= 30 && gone >= 100 && later >= 10, `일반 구성 60명: 배율이 바뀐 동작 ${n}개 가운데 적는 것 ${listed} — 이레 동안의 실제 루틴과 어긋난 것 ${wrong} (내일 루틴에 없는 ${gone}개 · 내일만 맞는 ${later}개는 적지 않음)`);
  }
  // 검토가 본 경우 그대로. 일반 구성 · 5분을 새로 시작해 모두 쉬움: 방금 한 세 동작이 내일 루틴에 하나도 없다 → 적을 것이 없다(전에는 '90/90 고관절 전환 한 세트를 조금 길게'라고 했다)
  {
    const s = Object.assign(SC.fresh(), { mode: 'full', level: 'normal', profile: { birth: 1972, gender: 'm' } }), w = work(s, 5, '2026-12-09', () => -1), tom = SC.recommend(SC.recInput(s, 5, '2026-12-10'));
    ok(idsOf(w.r).join() === 'breath9090,ppt,hip9090' && w.changed.length === 3 && !idsOf(tom).some(id => w.changed.includes(id)) && w.seen.length === 0, `일반 5분, 첫 운동을 모두 쉬움으로: 오늘 ${idsOf(w.r).join(' · ')} → 내일 ${idsOf(tom).join(' · ')} — 적는 동작 ${w.seen.length}개`);
    const s2 = Object.assign(SC.fresh(), { mode: 'full', level: 'hard', profile: { birth: 1972, gender: 'm' } }), w2 = work(s2, 30, '2026-12-09', () => -1);
    ok(w2.changed.length === 9 && w2.seen.join() === 'ppt' && [0, 1, 3, 7].every(d => holds(w2, s2, SC.shift('2026-12-09', d), 'ppt')), `일반 30분 하드, 모두 쉬움: 아홉 가지 가운데 이레 내내 루틴에 있는 ${w2.seen.join(' · ')}만 적는다`);
  }
  // 새로 시작한 사람이 단순 5분을 모두 쉬움으로 끝내면 브릿지(3세트 · 6회 → 2세트 · 9회)와 굴곡근 스트레치(55 → 60초)는 한 세트가 길어진다. 다음 날 또 쉬움이면 스트레칭은 60초에 닿아 더 적지 않는다
  {
    const s = Object.assign(SC.fresh(), { profile: { birth: 1972, gender: 'm' } }), a = work(s, 5, '2026-12-09', () => -1), b = work(s, 5, '2026-12-10', () => -1);
    ok(a.seen.join() === 'bridge,hipFlexor' && b.changed.includes('hipFlexor') && !b.seen.includes('hipFlexor'), '새로 시작한 단순 5분, 모두 쉬움: 첫날은 ' + a.seen.join(' · ') + ' / 둘째 날은 ' + (b.seen.join(' · ') || '없음') + ' (스트레칭은 60초에 닿아 더 적지 않는다)');
    const r = a.r, nx = SC.nextRoutines(s, 5, '2026-12-10');
    ok(SC.seenChanges(r, nx, {}, {}).length === 0 && SC.seenChanges(r, nx, { bridge: 1.6 }, { bridge: 1.6 }).length === 0 && SC.seenChanges(r, nx, null, null).length === 0 && SC.seenChanges(r, nx, {}, { gone: 1.1, plank: 1.1 }).length === 0 && SC.seenChanges(r, [], {}, { bridge: 1.1 }).length === 0 && SC.seenChanges(null, nx, {}, { bridge: 1.1 }).length === 0, '배율이 그대로이거나 그 루틴에 없는 동작이면, 견줄 루틴이 없으면 적을 것이 없음');
  }
  // 견줄 루틴들(SC.nextRoutines): 일반은 오늘부터 이레 뒤까지 날마다(8개), 단순은 이번 주의 것과 다음 주 월요일의 것(2개). 방금 한 운동이 들어 있는 기록 · 지금의 배율 · 고른 시간으로 짠다
  {
    const s = person('simple', '2026-10-05'), f = person('full', '2026-10-05'), sg = r => r.steps.map(h => `${h.id}:${h.sets}x${h.sec}`).join(' '), at = (st, d) => sg(SC.recommend(SC.recInput(st, 30, d)));
    for (const d of ['2026-10-06', '2026-10-09', '2026-10-11']) { // 화 · 금 · 일
      const a = SC.nextRoutines(s, 30, d).map(sg), b = SC.nextRoutines(f, 30, d).map(sg);
      if (!(a.length === 2 && a[0] === at(s, d) && a[1] === at(s, '2026-10-12') && b.length === 8 && b.every((x, i) => x === at(f, SC.shift(d, i))))) ok(false, '견줄 루틴들이 다름: ' + d);
    }
    ok(SC.nextRoutines(s, 30, '2026-10-12').length === 2 && sg(SC.nextRoutines(s, 30, '2026-10-12')[1]) === at(s, '2026-10-19') && SC.nextRoutines(s, 10, '2026-10-06').every(r => r.mode === 'simple' && r.min === 10 && r.level === s.level) && SC.nextRoutines({ ...s, mode: 'x' }, 10, '2026-10-06').length === 8 && SC.nextRoutines(f, 60, '2026-10-06').every(r => r.mode === 'full' && r.min === 60 && r.level === f.level),
      "견줄 루틴들: 단순 2개(이번 주 · 다음 주 월요일) · 일반 8개(오늘 ~ 이레 뒤), 그 상태의 난이도 · 구성 · 고른 시간으로 (구성은 recommend와 같은 기준: 'simple'이 아니면 일반)");
  }
  // 화면 쪽(app.js의 seenAdj를 그 글자 그대로 돌린다): 방금 한 루틴(P.r)과 지금 상태(S)로 고르고, 한 번만 셈한다. 운동을 시작한 뒤 바뀐 난이도 · 구성은 쓰지 않는다
  {
    const run = (mode, min, day, patch) => {
      const s = person(mode, monOf(day)), lv = s.level, w = work(s, min, day), changes = w.changed.map(id => [id, w.before[id] || 1, s.prog[id]]);
      const env = { SC, S: Object.assign(s, patch || {}), P: { r: w.r, lv, result: { e: s.history[s.history.length - 1], changes } } };
      let calls = 0; env.SC = { ...SC, nextRoutines: (...a) => { calls++; return SC.nextRoutines(...a); } };
      const fn = appFn('function seenAdj(', env), got = fn(), again = fn();
      return { w, got, again, calls, changes, s, lv };
    };
    let bad = 0, some = 0, empty = 0;
    for (let k = 0; k < 24; k++) {
      const x = run(k % 3 ? 'simple' : 'full', R.one(SC.MINUTES), SC.shift('2026-09-07', R.int(56)));
      if (x.got.map(c => c[0]).join() !== x.w.seen.join() || x.again !== x.got || x.calls !== (x.changes.length ? 1 : 0)) bad++;
      if (x.got.some(([id, p, q]) => { const c = x.changes.find(y => y[0] === id); return !c || c[1] !== p || c[2] !== q; })) bad++;
      if (x.got.length) some++; if (x.got.length < x.changes.length) empty++;
    }
    ok(bad === 0 && some >= 6 && empty >= 6, `app.js seenAdj(실제 함수): 24번 모두 SC.seenChanges(방금 한 루틴, SC.nextRoutines(지금 상태))와 같은 동작 · 전 → 후 배율, 한 번만 셈함 (적을 것이 있는 ${some}번 · 바뀐 동작 일부만 적는 ${empty}번, 어긋난 것 ${bad})`);
    // 운동 중에 다른 탭에서 난이도 · 구성이 바뀌었어도 시작할 때의 것으로 견준다
    const y = run('simple', 30, '2026-10-06', null), z = (() => { const s = JSON.parse(JSON.stringify(y.s)), env = { SC, S: Object.assign(s, { level: y.lv === 'hard' ? 'easy' : 'hard', mode: 'full' }), P: { r: y.w.r, lv: y.lv, result: { e: s.history[s.history.length - 1], changes: y.changes } } }; return appFn('function seenAdj(', env)(); })();
    ok(JSON.stringify(z) === JSON.stringify(y.got), '저장된 난이도 · 구성이 그 사이 바뀌었어도 시작할 때의 난이도 · 구성으로 견준다');
    // 결과 화면은 그 목록을 이름으로 바꿔 SC.adjustText에 넘긴다
    ok(/const adj = SC\.adjustText\(seenAdj\(\)\.map\(\(\[id, a, b\]\) => \[xName\(id, e\.lv\), a, b\]\)\);/.test(appSrc), '결과 화면의 문장은 seenAdj가 고른 동작으로만 만든다');
    // 운동 직후와 체감을 고쳐 적은 뒤에 같은 함수로 운동 전과 후를 비교한다.
    const diff = appFn('function progChanges(', { S: { prog: { bridge: 1.1, ppt: 1, plank: 0.99 } } });
    const got = diff({ holes: ['bridge', 'ppt', 'plank', 'bridge'].map(id => ({ id })) }, { plank: 1.1 });
    ok(/const before = \{ \.\.\.S\.prog \};\s+e\.holes\.forEach\(h => \{ S\.prog\[h\.id\] = SC\.nextProg\(S\.prog\[h\.id\], h\.d, h\.skip\); \}\);\s+const changes = progChanges\(e, before\);/.test(appSrc)
      && JSON.stringify(got) === JSON.stringify([['bridge', 1, 1.1], ['plank', 1.1, 0.99]]), '운동을 끝낼 때 달라진 배율을 [동작, 전, 후]로 한 번씩 적어 둔다');
  }
}
// 48) 루틴 한 줄의 휴식은 따로(다음 줄), 좌우 동작은 '번', 홈 그림 줄의 짧은 이름
{
  const ws = { id: 'wallSit', sets: 4, sec: 65, rest: 35 };
  ok(SC.qtyMain(ws, 'normal') === '4세트 · 65초씩' && SC.qtyRest(ws) === '휴식 35초' && SC.qtyText(ws, 'normal') === '4세트 · 65초씩 · 휴식 35초' && SC.qtyRest({ ...ws, sets: 1 }) === '' && SC.qtyRest({ id: 'bridge', sets: 6, sec: 50 }) === '', '분량과 휴식을 따로: ' + SC.qtyMain(ws, 'normal') + ' / ' + SC.qtyRest(ws) + ' (한 줄로 이으면 qtyText)');
  const live = Object.keys(EX).filter(id => !EX[id].retired);
  ok(live.every(id => SC.LEVEL_KEYS.every(l => [1, 3].every(sets => { const h = { id, sets, sec: 45, rest: 30 }; return SC.qtyText(h, l) === [SC.qtyMain(h, l), SC.qtyRest(h)].filter(Boolean).join(' · ') && !/휴식/.test(SC.qtyMain(h, l)); }))), '모든 운동 × 난이도: qtyText = qtyMain( · qtyRest), 분량 쪽에는 휴식이 없음');
  ok(SC.qtyText({ id: 'openBook', sets: 3, sec: 40 }, 'hard') === `좌우 3번 · 한쪽 ${SC.repsIn('openBook', 'hard', 40)}회` && SC.qtyText({ id: 'hipFlexor', sets: 2, sec: 60 }, 'hard') === '좌우 2번 · 60초씩' && live.every(id => SC.LEVEL_KEYS.every(l => !/좌우 \d+세트/.test(SC.qtyText({ id, sets: 3, sec: 45 }, l)))), "좌우 동작은 횟수로 하든 시간으로 하든 '좌우 N번' (검토: 한 목록에 '좌우 3세트'와 '좌우 2번'이 섞였다): " + SC.qtyText({ id: 'openBook', sets: 3, sec: 40 }, 'hard'));
  // 그림 줄의 이름: 두 줄에 안 들어가던 세 가지(브라우저에서 잰 것: 칸 96px · 12px 글자에서 세 줄)만 짧게. 다른 화면의 이름(exAt.name)은 그대로
  const N = (id, l) => SC.stripName(id, l);
  ok(N('hipFlexor', 'normal') === '고관절 굴곡근 스트레치' && N('wgs', 'easy') === '그레이티스트 스트레치' && N('hip9090', 'hard') === '90/90 전환 (손 떼고)' && N('hip9090', 'normal') === '90/90 고관절 전환' && SC.exAt('hipFlexor', 'normal').name === '하프닐링 고관절 굴곡근 스트레치' && SC.exAt('hip9090', 'hard').name === '90/90 고관절 전환 (손 떼고)', '그림 줄의 짧은 이름: ' + [N('hipFlexor', 'normal'), N('wgs', 'easy'), N('hip9090', 'hard')].join(' · '));
  const short = live.flatMap(id => SC.LEVEL_KEYS.map(l => [id, l])).filter(([id, l]) => N(id, l) !== SC.exAt(id, l).name).map(([id, l]) => id + '@' + l);
  ok(short.slice().sort().join() === 'hip9090@hard,hipFlexor@easy,hipFlexor@hard,hipFlexor@normal,wgs@easy,wgs@hard,wgs@normal' && live.every(id => SC.LEVEL_KEYS.every(l => N(id, l).length <= 17)), '짧은 이름을 쓰는 것은 그 셋뿐(굴곡근 스트레치 · 그레이티스트 스트레치 · 하드의 90/90 전환), 그림 줄의 이름은 모두 17자 이하(가장 긴 와이퍼가 두 줄에 들어간다)');
  { const keep = EX.bridge.short; EX.bridge.short = '브릿지'; SC.exAt('bridge', 'hard').short = '브릿지'; // 기본 동작에 short가 생겨도 이름이 다른 변형은 물려받지 않는다
    const v = N('bridge', 'hard'); delete SC.exAt('bridge', 'hard').short; if (keep === undefined) delete EX.bridge.short; else EX.bridge.short = keep;
    ok(SC.exAt('bridge', 'hard').variant && v === '한 발 브릿지', '변형 동작은 기본 동작의 짧은 이름을 물려받지 않음: ' + v); }
  const app = require('fs').readFileSync(D + '/app.js', 'utf8'), code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const fn = (name, end) => { const i = code.indexOf(name); return i < 0 ? '' : code.slice(i, code.indexOf(end || '\n}', i)); };
  const hv = fn('function homeView(');
  ok(/<span>\$\{i \+ 1\}\. \$\{SC\.stripName\(h\.id, r\.level\)\}<\/span>/.test(hv) && !/stripName/.test(fn('function routineSheet(')) && /<b>\$\{xName\(h\.id, lv\)\}<\/b>/.test(fn('function routineSheet(')), '짧은 이름은 홈의 그림 줄에만 (루틴 시트는 제 이름)');
}
// 49) 설정에서 동작 구성을 눌러 보기만 해도 난이도 알림이 사라지던 것 · 하루에 여러 번 운동한 날 세기
{
  const B = SC.backToSimple;
  ok(B({ mode: 'full', level: 'hard' }, 'simple') === true && B({ mode: 'full', level: 'normal' }, 'simple') === false && B({ mode: 'full', level: 'easy' }, 'simple') === false && B({ mode: 'simple', level: 'hard' }, 'simple') === false && B({ mode: 'full', level: 'hard' }, 'full') === false && B({ mode: 'simple', level: 'hard' }, 'full') === false && B({ mode: 'full', level: 'x' }, 'simple') === false,
    "'그대로'로 적는 것은 하드에서 일반 → 단순으로 돌아올 때만 (다음 단계가 구성 넓히기일 때)");
  // 매일 10분, 모두 쉬움으로 n일 → 그날 홈을 연 상태
  const D0 = '2026-09-07', run = (level, mode, days, per = () => 1) => {
    const s = Object.assign(SC.fresh(), { level, mode });
    for (let d = 0; d < days; d++) for (let j = per(d); j > 0; j--) { const day = SC.shift(D0, d), r = SC.recommend(SC.recInput(s, 10, day)), res = r.steps.map(() => ({ d: -1, form: null, reps: null })); res.forEach((x, i) => { s.prog[r.steps[i].id] = SC.nextProg(s.prog[r.steps[i].id], x.d); }); s.history.push(SC.makeEntry(day, r, res, r.est, Date.parse(day + 'T08:00:00') + j, false)); }
    return s;
  };
  const press = (s, mode, day) => { if (B(s, mode)) SC.keepUp(s, day); s.mode = SC.okMode(mode); }; // 앱의 d.mode 처리와 같은 두 줄
  for (const lv of ['easy', 'normal']) {
    const s = run(lv, 'simple', 14), day = SC.shift(D0, 14), was = SC.levelUp(s, day);
    press(s, 'full', day); press(s, 'simple', day);
    const now = SC.levelUp(s, day);
    ok(!!was && was.kind === 'level' && s.up === '' && !!now && now.to === was.to, `${lv} · 단순에서 알림이 떠 있을 때 설정에서 일반 → 단순을 눌러 봐도: 그대로를 고른 날은 비어 있고 알림(${was && was.to})은 남는다`);
  }
  { const s = run('hard', 'simple', 14), day = SC.shift(D0, 14), was = SC.levelUp(s, day);
    press(s, 'full', day); const mid = s.up; press(s, 'simple', day);
    ok(!!was && was.kind === 'mode' && mid === '' && s.up === day && SC.levelUp(s, day) === null && SC.levelUp(s, SC.shift(day, 27)) === null, '하드 · 단순에서는 전과 같다: 일반으로 갔다가 단순으로 돌아오면 그날을 적고 4주 동안 넓히자고 묻지 않음'); }
  // 운동한 '날'을 센다(횟수가 아니다): 하루에 세 번씩 이틀 운동(여섯 번, 배율은 상한) → 2주에 4일을 못 채워 권하지 않는다. 같은 여섯 번을 엿새에 나눠 하면 권한다
  const two = run('easy', 'simple', 2, () => 3), six = run('easy', 'simple', 6), day13 = SC.shift(D0, 13);
  ok(two.history.length === 6 && six.history.length === 6 && Object.values(two.prog).every(v => v === 1.6) && SC.levelUp(two, day13) === null && SC.levelUp(six, day13) !== null, '하루에 세 번씩 이틀(운동 6번): 권하지 않음 / 엿새에 한 번씩(운동 6번): 권함');
}
// 50) 누르는 자리 · 시트의 접힌 줄 · 새 동작이 있는 날의 홈 카드 · 내보내기를 두 번 누를 때 (검토). 브라우저 없이 글자만 본다
{
  const app = require('fs').readFileSync(D + '/app.js', 'utf8'), code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''), css = require('fs').readFileSync(D + '/style.css', 'utf8');
  const fn = (name, end) => { const i = code.indexOf(name); return i < 0 ? '' : code.slice(i, code.indexOf(end || '\n}', i)); };
  ok(/\.shd summary\{min-height:48px/.test(css) && /\.resd summary\{[^}]*min-height:56px/.test(css) && /\.lvrow\{[^}]*min-height:76px/.test(css) && /\.whyd summary\{[^}]*display:flex/.test(css), '누르는 자리: 시트의 접힌 줄 48px · 결과의 접힌 줄 56px · 홈의 수평계 한 줄 76px');
  // 시트: 난이도를 누르면 누른 칸이 제자리에(스크롤을 맞춘다), 접힌 줄을 방금 펼쳤으면 안쪽이 시작 버튼 위로 올라온다
  const kf = fn('function keepFocus(');
  ok(/const sb = \$\('#sheetBody'\), y = sb\.contains\(t\) \? t\.getBoundingClientRect\(\)\.top : null;/.test(kf) && /if \(inSheet && y != null\) sb\.scrollTop \+= el\.getBoundingClientRect\(\)\.top - y;/.test(kf) && /if \(had\) el\.focus\(\{ preventScroll: true \}\);/.test(kf) && kf.indexOf('sb.scrollTop +=') > kf.indexOf('redraw();'), '시트 안에서 다시 그린 뒤 누른 버튼이 같은 높이에 남게 스크롤을 맞춘다 (초점이 버튼에 없어도)');
  // 그 함수를 그대로 돌려 본다: 시트 안에서 난이도 칸을 누르면 다시 그린 뒤 같은 칸을 찾아 스크롤을 그만큼 옮기고(목록이 120px 길어졌다), 초점이 있었으면 초점도 준다
  {
    const run = (focused, data, inSheet = true) => { const t = { id: data.id || '', dataset: data, getBoundingClientRect: () => ({ top: 500 }) }, got = { asked: [], focus: [], redrawn: 0 };
      const el = { getBoundingClientRect: () => ({ top: 620 }), focus: o => got.focus.push(o) }, sb = { scrollTop: 100, contains: x => inSheet && x === t, querySelector: k => { got.asked.push('sheet ' + k); return el; } }, view = { querySelector: k => { got.asked.push('view ' + k); return el; } };
      appFn('function keepFocus(', { document: { activeElement: focused ? t : null }, $: q => (q === '#sheetBody' ? sb : q === '#view' ? view : { hidden: !inSheet }) })(t, () => { got.redrawn++; }); return { ...got, top: sb.scrollTop }; };
    const a = run(true, { lv: 'hard' }), b = run(false, { lv: 'hard' }), c = run(true, { id: 'camSheet' }), d = run(true, { lv: 'easy' }, false), e = run(true, { plan: '' });
    ok(a.redrawn === 1 && a.asked.join() === 'sheet button[data-lv="hard"]' && a.top === 220 && a.focus.length === 1 && !!a.focus[0] && a.focus[0].preventScroll === true && b.top === 220 && b.focus.length === 0 && c.asked.join() === 'sheet #camSheet' && c.top === 220 && d.asked.join() === 'view button[data-lv="easy"]' && d.top === 100 && d.focus.length === 1 && e.redrawn === 1 && e.asked.length === 0 && e.top === 100,
      'app.js keepFocus(실제 함수): 난이도 칸 · 카메라 스위치를 다시 찾아 스크롤을 옮기고(500 → 620px이면 +120), 초점은 있었을 때만. 홈에서는 스크롤을 건드리지 않는다');
  }
  // 실제 첫 화면은 브라우저에서 재고, 여기서는 작은 화면에서 누르는 자리와 시트의 고정 버튼을 점검한다.
  const tapHeight = selector => {
    const rule = css.split(selector + '{')[1]?.split('}')[0] || '';
    return Number(rule.match(/min-height:(\d+)px/)?.[1] || 0);
  };
  ok(['.rec [data-routine],.week-plan', '.rec.lrn button.xtra', '#workoutOptions summary', '.workout-prefs .check-link', '.rec .go2 .btn'].every(selector => tapHeight(selector) >= 44) &&
    /\.rec \.strip div\{width:96px;padding:6px 6px 8px\}/.test(css) && /\.go2\.stick\{position:sticky;bottom:calc\(-24px - env\(safe-area-inset-bottom,0px\)\);padding:12px 0/.test(css),
    '홈의 자세히, 일정, 미리 익히기, 옵션, 점검, 시작 버튼은 높이가 44px 이상이고 그림은 96px 칸 안에 있다. 시트의 시작 버튼은 아래에 고정된다');
  ok(/const now = d\.open && !shOpen\[d\.dataset\.sh\];\s+shOpen\[d\.dataset\.sh\] = d\.open;\s+if \(now\) try \{ d\.scrollIntoView\(\{ block: 'nearest' \}\); \}/.test(code) && /\.sheet\{scroll-padding-bottom:calc\(96px \+ env\(safe-area-inset-bottom,0px\)\)\}/.test(css), '접힌 줄을 방금 펼쳤을 때만 보이는 자리로 올린다(붙어 있는 시작 버튼만큼은 뺀 자리)');
  // 접혀 있을 때는 요약을 읽고, 펼쳤을 때는 실제 스위치에 연결된 도움말을 읽는다.
  {
    const src = code.slice(code.indexOf('const checkBtn = '), code.indexOf('\n', code.indexOf('const startBtn = ')));
    const buttons = new Function('S', 'minLabel', src + '\nreturn { checkBtn, camSwitch, startBtn };');
    const label = m => m + '분', plan = { min: 10, steps: [{}, {}, {}] };
    const { camSwitch: cs, checkBtn, startBtn } = buttons({ cam: false }, label), on = buttons({ cam: true }, label);
    const described = id => {
      const html = cs(id);
      return html.includes('<small id="' + id + 'D">켜면 코인도 받아요 · 시작한 뒤엔 못 켜요</small>') &&
        html.includes('id="' + id + '" aria-checked="false" aria-label="카메라 코치" aria-describedby="' + id + 'D"');
    };
    ok(described('camQuick') && described('camSheet') && !/\.camset small\{[^}]*display:none/.test(css) && /\.sr\{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect\(0 0 0 0\);white-space:nowrap\}/.test(css),
      '홈 옵션과 루틴 시트 양쪽에서 카메라 스위치에 도움말을 연결하고 펼치면 화면에도 표시한다');
    ok(!checkBtn('camQuick') && !cs('camSheet').includes('data-cam-check') && startBtn(plan).includes('>10분 운동 시작 · 3개 동작<') &&
      on.checkBtn('camQuick').includes('data-cam-check="camQuick"') && !on.camSwitch('camQuick').includes('data-cam-check') &&
      on.camSwitch('camSheet').includes('data-cam-check="camSheet"') && on.startBtn(plan).includes('>10분 카메라로 시작 · 3개 동작<'),
      '카메라를 켰을 때만 홈 요약 옆과 루틴 시트 스위치 옆에 점검 버튼을 하나씩 표시하고 시작 버튼에도 카메라를 알린다');
  }
  ok(/@media \(max-width:350px\)\{\.lvn>span\{flex-direction:column/.test(css), '폭 350px 아래: 변화 칩을 숫자 아래 줄로 (수평계가 줄어들지 않게)');
  // 내보내기(app.js의 sendFile · saveFile · exportBackup을 그 글자 그대로 돌린다): 공유 시트가 떠 있는 동안 다시 눌리면 아무것도 하지 않는다
  //   → 공유와 내려받기가 함께 나가지 않고, 닫은 시트가 백업으로 적히지 않는다. 답이 영영 오지 않아도 1분 뒤에는 다시 받는다(재검토: 앱을 다시 열 때까지 내보내기가 죽어 있었다)
  later.push(async () => {
    const hold = +(/const SEND_HOLD = (\d+);/.exec(code) || [])[1];
    const mk = share => { const env = { SEND_HOLD: hold, sending: 0, now: 1e12, Date: { now: () => env.now }, File: function (parts, name, o) { this.name = name; this.type = o.type; }, shares: 0, saves: 0, saveOk: true, saveFile: async () => { env.saves++; return env.saveOk; } };
      env.navigator = share === null ? {} : { canShare: () => true, share: d => { env.shares++; return share(env, d); } }; env.send = appFn('async function sendFile(', env); return env; };
    const abort = () => Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' })), refuse = () => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })), never = () => new Promise(() => {});
    const A = mk(() => Promise.resolve()), a1 = await A.send('f', 't', 'application/json'), a2 = await A.send('f', 't', 'application/json');
    ok(hold === 60000 && a1 === 'shared' && a2 === 'shared' && A.shares === 2 && A.saves === 0 && A.sending === 0, '공유 시트로 보냄: shared, 내려받기는 하지 않음, 끝나면 다시 받는다');
    const B = mk(abort), C = mk(refuse), D2 = mk(null), E2 = mk(refuse); E2.saveOk = false;
    ok(await B.send('f', 't', 'a') === 'cancel' && B.saves === 0 && await C.send('f', 't', 'a') === 'saved' && C.shares === 1 && C.saves === 1 && await D2.send('f', 't', 'a') === 'saved' && D2.saves === 1 && await E2.send('f', 't', 'a') === 'fail', '시트를 그냥 닫으면 cancel(내려받지 않음) · 다른 까닭으로 안 열리면 내려받기 링크 · 공유를 못 하는 브라우저도 내려받기 · 둘 다 안 되면 fail');
    // 답이 오지 않는 공유: 떠 있는 동안(1분 안) 다시 눌러도 아무 일도 없다
    let settle = null; const F = mk(env => new Promise((res, rej) => { settle = { res, rej }; })), first = F.send('f', 't', 'a');
    F.now += 500; const again = [await F.send('f', 't', 'a'), await F.send('f', 't', 'a')]; F.now += hold - 501; const edge = await F.send('f', 't', 'a');
    ok(again.join() === 'cancel,cancel' && edge === 'cancel' && F.shares === 1 && F.saves === 0, '공유 시트가 떠 있는 동안(59.999초까지) 다시 눌러도: 둘째 공유도 내려받기도 없음');
    settle.rej(Object.assign(new Error('x'), { name: 'AbortError' }));
    ok(await first === 'cancel' && F.sending === 0 && F.saves === 0, '그 시트를 닫으면 cancel이고 다시 받는다');
    // 영영 답이 없는 공유: 1분이 지나면 다시 받는다. 먼저 것이 뒤늦게 끝나도 나중 것의 표시는 지우지 않는다
    const G = mk(never); G.send('f', 't', 'a'); G.now += hold - 1; const g1 = await G.send('f', 't', 'a'); G.now += 1;
    let late = null; G.navigator.share = () => { G.shares++; return new Promise(res => { late = res; }); };
    const g2 = G.send('f', 't', 'a'), at = G.sending; G.now += 10; const g3 = await G.send('f', 't', 'a');
    ok(g1 === 'cancel' && G.shares === 2 && at === 1e12 + hold && g3 === 'cancel', '답이 없는 공유: 1분이 되기 전에는 그대로, 1분이 지나면 새로 공유한다(그 공유가 떠 있는 동안은 다시 막는다)');
    late(); ok(await g2 === 'shared' && G.sending === 0, '새 공유가 끝나면 표시를 지운다');
    const H = mk(never); let h1 = null; H.navigator.share = () => new Promise((res, rej) => { h1 = rej; }); const hp = H.send('f', 't', 'a'); H.now += hold; H.navigator.share = never; H.send('f', 't', 'a'); const mark = H.sending;
    h1(Object.assign(new Error('x'), { name: 'AbortError' })); await hp;
    ok(mark === 1e12 + hold && H.sending === mark, '먼저 것이 뒤늦게 끝나도 나중에 시작한 내보내기의 표시는 그대로');
    // 내려받기 링크: 누르는 데 실패하면 저장한 것으로 치지 않는다
    const dom = fail => ({ document: { createElement: () => ({ click: () => { if (fail) throw new Error('no'); }, remove: () => {} }), body: { appendChild: () => {} } }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }, Blob: function () {}, setTimeout: () => 0 });
    ok(await appFn('async function saveFile(', dom(false))('n', 't', 'a') === true && await appFn('async function saveFile(', dom(true))('n', 't', 'a') === false, '내려받기 링크를 누르지 못하면 saveFile은 false');
    // 백업한 때는 보냈을 때만 적는다. 파일에도 같은 값
    const backupEvents = [], backupResult = appFn('function backupResult(', { usage: { record: name => backupEvents.push(name) } });
    const exporter = env => {
      env.localOwner = env.signedInUid = null;
      env.backupOwner = appFn('function backupOwner(', env);
      return appFn('async function exportBackup(', env);
    };
    const xb = async (how, demo) => { const env = { SC, sending: 0, backupResult, S: { demo: !!demo, history: [], bk: 5 }, saved: 0, save: () => { env.saved++; }, today: () => '2026-12-13', file: null, sendFile: async (n, t) => { env.file = JSON.parse(t); return how; } }; const got = await exporter(env)(); return { got, env }; };
    const x1 = await xb('shared'), x2 = await xb('saved'), x3 = await xb('cancel'), x4 = await xb('fail'), x5 = await xb('shared', true);
    ok(backupEvents.join() === 'backup_finished,backup_finished,backup_cancelled,backup_failed', '백업 파일의 내용 없이 기기 내보내기 성공·취소·실패만 구분');
    ok(x1.got === 'shared' && x1.env.S.bk > 5 && x1.env.file.data.bk === x1.env.S.bk && x1.env.file.app === 'baro' && x1.env.saved === 1 && x2.env.S.bk > 5 && x2.env.saved === 1 && x3.env.S.bk === 5 && x3.env.saved === 0 && x4.env.S.bk === 5 && x4.env.saved === 0 && x5.got === 'none' && x5.env.file === null,
      '백업한 때: 공유했거나 내려받았을 때만 적고 저장(파일의 값과 같다). 시트를 닫았거나 실패했으면 그대로, 예시 기록은 내보내지 않음');
    // (v7.4) 백업한 때는 뒤로 가지 않는다: 첫 공유가 답이 없어 61초 뒤에 다시 눌러 내려받았고(그때를 적음), 그 뒤에야 첫 공유가 '보냄'으로 끝난 경우.
    //   전에는 먼저 누른 때로 되돌아가서, 가장 새 파일에 적힌 때보다 61초 앞이 됐다. 파일에 적는 값은 저마다 누른 때 그대로다
    const mk2 = bk => { const env = { SC, sending: 0, backupResult, S: { demo: false, history: [], bk }, saved: 0, save: () => { env.saved++; }, today: () => '2026-12-13', now: 1e12, Date: Object.assign(function (t) { return new Date(t); }, { now: () => env.now }), files: [], answers: [],
      sendFile: (n, t) => { env.files.push(JSON.parse(t)); return new Promise(res => env.answers.push(res)); } }; env.run = exporter(env); return env; };
    const replaced = mk2(0), previousEvents = backupEvents.length, sending = replaced.run();
    replaced.S = { bk: 24 };
    replaced.answers[0]('shared');
    ok(await sending === 'cancel' && replaced.S.bk === 24 && !replaced.saved && backupEvents.length === previousEvents,
      '공유 시트가 늦게 닫혀도 다른 프로필의 백업 시각이나 분석 기록을 바꾸지 않음');
    let current = true;
    const moved = mk(() => { current = false; return refuse(); });
    ok(await moved.send('f', 't', 'a', () => current) === 'cancel' && !moved.saves,
      '공유 중에 계정을 바꾸면 이전 회원의 파일을 대신 내려받지 않음');
    const L = mk2(5), p1 = L.run(); L.now += 61000; const p2 = L.run(); L.answers[1]('saved'); const r2 = await p2, mid = L.S.bk; L.now += 3000; L.answers[0]('shared'); const r1 = await p1;
    ok(r1 === 'shared' && r2 === 'saved' && mid === 1e12 + 61000 && L.S.bk === mid && L.saved === 2 && L.files[0].data.bk === 1e12 && L.files[1].data.bk === mid && L.files[1].exported === new Date(mid).toISOString(),
      `먼저 연 공유가 나중 내려받기보다 늦게 끝나도 백업한 때는 나중 것 그대로 (뒤로 간 시간 ${(mid - L.S.bk) / 1000}초 · 파일의 값은 저마다 누른 때)`);
    // 한 번만 내보내면 그때 · 차례대로 두 번이면 나중 것 · 앞날로 적혀 있던 값(시계를 되돌린 기기)은 지금으로 바로잡힌다
    const M = mk2(5), m1 = M.run(); M.answers[0]('shared'); await m1; const one = M.S.bk; M.now += 5000; const m2 = M.run(); M.answers[1]('saved'); await m2;
    const F2 = mk2(1e12 + 864e5), f1 = F2.run(); F2.answers[0]('shared'); await f1;
    ok(one === 1e12 && M.S.bk === 1e12 + 5000 && M.saved === 2 && F2.S.bk === 1e12 && F2.files[0].data.bk === 1e12, '한 번 내보내면 그때를, 이어서 또 내보내면 나중 때를 적는다 · 앞날로 적혀 있던 값은 지금으로');
  });
  // 다른 탭이 저장해서 다시 그릴 때는 저장하지 않는다(app.js의 storage 처리 · save · pullExt를 그 글자 그대로 돌린다).
  //   (재검토: 옛 버전 탭과 새 버전 탭이 둘 다 기록 탭이면 — 기록 탭은 그리면서 투어를 맞추고 저장한다 — 옛 탭은 bk · up을 빼고 쓰고 새 탭은 넣어 쓰며 끝없이 서로 다시 썼다)
  {
    const tabs = [], store = { v: null, writes: 0, getItem: () => store.v, set(who, raw) { store.v = raw; store.writes++; for (const t of tabs) if (t !== who) t.queue.push(raw); } };
    const newTab = () => { const env = { KEY: 'baro.v1', S: null, lastRaw: null, dry: false, newer: false, saveBad: false, extPending: false, recCache: null, P: null, queue: [], renders: 0, dryAt: [], document: { hidden: false }, Golf: {}, tourOpen: () => false, markSynced: () => {}, renderTop: () => {}, mergeExt: () => {},
        SC, today: () => today, parse: raw => SC.readState(JSON.parse(raw), null), window: { addEventListener: (t, f) => { env.onStorage = f; } } };
      env.localStorage = { getItem: () => store.v, setItem: (k, raw) => store.set(env, raw) };
      env.save = appFn('function save(', env); env.pullExt = appFn('function pullExt(', env);
      env.route = () => { env.renders++; env.dryAt.push(env.dry); env.save(); }; // 기록 탭을 그리면 투어를 맞추고 저장한다(tourCard → Golf.summary → save)
      appFn("window.addEventListener('storage', e => {", env, '\n});');
      env.deliver = raw => env.onStorage({ key: 'baro.v1', newValue: raw }); return env; };
    const oldTab = () => { const t = { queue: [], last: null, deliver: raw => { if (raw === t.last) return; const d = JSON.parse(raw); delete d.bk; delete d.up; const mine = JSON.stringify(d); t.last = mine; if (mine !== store.v) store.set(t, mine); } }; return t; }; // v7.0: bk · up을 모른다. 받은 것을 그려 보고 제 모양으로 다시 쓴다
    const pump = () => { let n = 0; for (let again = true; again && n < 200;) { again = false; for (const t of tabs) while (t.queue.length && n < 200) { n++; again = true; t.deliver(t.queue.shift()); } } return n; };
    const st = Object.assign(SC.fresh(), { demo: false }); st.history.push(SC.makeEntry('2026-12-01', SC.recommend({ minutes: 5, today: '2026-12-01' }), [{ d: 0, form: null, reps: null }, { d: 0, form: null, reps: null }, { d: 0, form: null, reps: null }], 300, 5, false));
    const A = newTab(), B = oldTab(); tabs.push(A, B);
    store.v = JSON.stringify(st); A.S = SC.readState(JSON.parse(store.v), null).state; A.lastRaw = store.v; store.writes = 0;
    ok(!A.save(null) && !A.save('outdated') && store.writes === 0 && store.v === A.lastRaw,
      '백업 저장 직전 최신 값이 선택 당시와 다르면 빈 저장소에서 시작한 복원도 중단');
    B.deliver(store.v); const n1 = pump(), w1 = store.writes; // 옛 탭이 열려 제 모양으로 한 번 쓴다 → 새 탭이 받아 다시 그린다
    ok(w1 === 1 && n1 === 1 && A.renders === 1 && A.dryAt.join() === 'true' && A.dry === false && A.lastRaw === store.v && !('bk' in JSON.parse(store.v)), `옛 버전 탭 + 새 버전 탭(둘 다 기록 탭): 옛 탭이 한 번 쓰고 끝 — 저장 ${w1}번, 새 탭은 저장 없이 ${A.renders}번 다시 그림 (고치기 전에는 끝없이 주고받았다)`);
    // 그 뒤 새 탭에서 무언가 누르면(직접 저장) 저장되고, 옛 탭이 한 번 더 고쳐 쓴 뒤 멈춘다
    A.S.sound = false; A.save(); const n2 = pump();
    ok(store.writes === 3 && n2 === 2 && JSON.parse(store.v).sound === false && A.S.sound === false && A.renders === 2 && A.dryAt.every(Boolean), `새 탭에서 설정을 바꾸면: 저장되고(${store.writes - w1}번에서 멈춤) 값이 남는다`);
    // 다시 그리다 오류가 나도 저장이 막힌 채로 남지 않는다 / 운동 중이면 미뤄 둔다
    const C = newTab(); C.S = A.S; C.lastRaw = 'x'; C.route = () => { throw new Error('boom'); }; let threw = false; try { C.deliver(store.v); } catch (e) { threw = true; }
    const D2 = newTab(); D2.S = A.S; D2.lastRaw = 'x'; D2.P = { phase: 'work' }; D2.deliver(store.v);
    ok(threw && C.dry === false && D2.renders === 0 && D2.extPending === true && D2.lastRaw === 'x', '다시 그리다 오류가 나도 저장 막음은 풀린다 · 운동 중인 탭은 받지 않고 미뤄 둔다');
  }
  // (재검토) 운동 안내에서 키보드로 '루틴'으로 돌아오면 초점은 떠났던 그 줄에(app.js의 routineSheet를 그 글자 그대로 돌린다). 전에는 맨 위의 '닫기'로 갔다
  {
    const r = simple({ minutes: 10, caddie: 'birdDog' }), asked = [], focused = [];
    const env = { SC, MODES: SC.MODES, okMode: SC.okMode, shOpen: {}, routineTop: 321, opened: null, rec: () => r, planOf: () => ({ fresh: [], changed: [], extra: 0 }), minLabel: m => m + '분', learnBtn: () => '', newTag: () => '', chTag: () => '', poseFig: () => '', xName: id => id, nbsp: t => t, lvPick: () => '', camSwitch: () => '', mixBar: () => '', startBtn: () => '',
      openSheet: (html, top) => { env.opened = { html, top }; }, $: sel => ({ querySelector: q => { asked.push(sel + ' ' + q); return q.includes('"bridge"') ? { focus: o => focused.push(o) } : null; } }) };
    env.gearNote = appFn('function gearNote(', env);
    env.S = { golf: { caddie: 'birdDog' } };
    env.caddieNote = appFn('function caddieNote(', env);
    const sheet = appFn('function routineSheet(', env);
    sheet(false);
    ok(/준비물 · 매트 · 쿠션/.test(env.opened.html) && /캐디 추천 · birdDog/.test(env.opened.html) && /data-uncaddie/.test(env.opened.html), '루틴 시트는 준비물과 캐디 추천 취소 버튼을 보여 준다');
    sheet(true, 'bridge'); const a = { top: env.opened.top, asked: asked.slice(), focused: focused.slice() };
    sheet(true, ''); sheet(false); sheet(true, 'nope');
    ok(a.top === 321 && a.asked.join() === '#sheetBody .sitem[data-ex="bridge"]' && a.focused.length === 1 && !!a.focused[0] && a.focused[0].preventScroll === true && focused.length === 1 && /data-ex="bridge" data-back="routine"/.test(env.opened.html), '운동 안내에서 돌아온 루틴 시트: 보던 위치 그대로, 초점은 떠났던 줄(.sitem[data-ex])에 스크롤 없이. 그 줄이 없거나 터치로 돌아오면 그대로');
    ok(/<button class="back" data-routine="\$\{id\}" aria-label="루틴으로">/.test(fn('function exSheet(')) && /if \('routine' in d\) \{\s*routineSheet\(t\.classList\.contains\('back'\), document\.activeElement === t \? d\.routine : ''\);\s*if \(!document\.hidden && \$\('#sheetBody \.rtitle'\)\) void usage\.record\('routine_previewed'\);\s*return;\s*\}/.test(code), "운동 안내의 '루틴' 버튼은 그 동작의 id를 넘긴다(키보드 초점이 그 버튼에 있을 때만 초점을 옮긴다)");
  }
  // (재검토) 좁은 화면 · 움직임 줄이기 · 밝은 화면의 회색 글자
  {
    ok(/(^|\n)\.set>\.btn,\.set \.acts \.btn\{flex:none;white-space:nowrap\}/.test(css) && /@media \(max-width:349px\)\{\.set>\.btn\[data-sure\],\.set \.acts \.btn\[data-sure\]\{flex:0 1 auto;white-space:normal;word-break:keep-all\}\}/.test(css) && /case 'tourReset':\s+if \(sure\(t, '한 번 더 누르면 초기화'\)\) \{[^}]*\}\s+break;/.test(code) && /const k = t\.dataset\.sure = String\(now\); t\.textContent = ask;/.test(fn('function sure(')),
      "설정 줄의 버튼은 한 줄로. 한 번 더 묻는 동안(data-sure)의 긴 글만 폭 350px 아래에서 띄어쓰기에서 줄을 바꾼다 (320px에서 '한 번 더 누르면 초기화'가 왼쪽 글을 낱말 가운데서 갈랐다)");
    ok(/@media \(prefers-reduced-motion:reduce\)\{[^{}]*\.libd summary::after\{transition:none\}\}/.test(css) && /@media \(prefers-reduced-motion:reduce\)\{\.resd summary::after,\.whyd summary::after\{transition:none\}\}/.test(css), "움직임 줄이기: 접힌 줄의 화살표가 돌지 않는다('자세한 기록' · 도감 포함)");
    // 대비: 작은 회색 글자(--soft)가 카드색(--card) · 바탕 · 흰 면 위에서 4.5:1 이상 (밝은 화면 · 어두운 화면)
    const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const light = css.slice(css.indexOf(':root{'), css.indexOf('@media (prefers-color-scheme:dark)')), dark = css.slice(css.indexOf('@media (prefers-color-scheme:dark)')).split('\n')[0], tok = (src, k) => (new RegExp('--' + k + ':(#[0-9a-f]{6})').exec(src) || [])[1];
    const pairs = [light, dark].flatMap(src => ['card', 'bg', 'surface'].map(k => ratio(tok(src, 'soft'), tok(src, k))));
    ok(pairs.length === 6 && pairs.every(x => x >= 4.5), '작은 회색 글자의 대비(밝은 화면 카드 · 바탕 · 흰 면, 어두운 화면 같은 셋): ' + pairs.map(x => x.toFixed(2)).join(' · ') + ' (모두 4.5 이상. 고치기 전에는 밝은 화면의 카드 위가 4.25)');
  }
  // 기록 탭: 수평계가 무엇을 뜻하는지 한 줄 (홈의 한 줄에는 글자가 없다)
  const sv = fn('function statsView(');
  ok(/const tilt = c && c\.wall \? `<p class="tilt">\$\{level\(c, true\)\}<span><b>/.test(sv) && /골반이 앞으로 조금 기울었어요/.test(sv) && /<\/b>가운데가 중립 · 왼쪽은 전방경사<\/span>/.test(sv) && sv.indexOf('${tilt}') > sv.indexOf('<div class="gw sco">') && sv.indexOf('${tilt}') < sv.indexOf('data-check>주간 체크하기'), '기록 탭 정렬 지수 카드: 세 가지 점수 아래에 수평계의 뜻 한 줄 (벽 테스트를 한 체크가 있을 때)');
  ok(/const bk = S\.demo \? 0 : SC\.bkAt\(S, Date\.now\(\)\);/.test(fn('const bkLine = ', '\n')), "설정의 '마지막 백업': 앞날로 적힌 값은 적지 않음(SC.bkAt)");
}
// 51) 정적 스트레칭의 60초 상한 때문에 높은 난이도가 세트 상한을 올리는 단계로 넘어갈 때, 제 상한 안에서 시간이 맞는 아래 난이도는 그 결과를 둔다
//     (검토: 60초 상한 뒤로 하드가 시간을 못 채워 세 난이도가 함께 '세트 상한 + 1' 단계로 넘어가는 일이 3배쯤 늘었다 → 스트레칭이 60초를 넘지 않던 이지 · 보통까지 스트레칭 4세트 · 드릴 5세트)
//     (재검토: 그 규칙이 60초 상한과 무관한 묶음도 바꿨고 — 이지가 하드보다 긴 70~75초 세트 — '못 끝냄'으로 줄인 동작의 한 세트를 두 배로 늘렸다
//      → 상한이 닿을 수 있는 묶음에서만, 힘들다고 한 동작이 길어지지 않을 때만, 밀도 순서가 지켜질 때만 쓴다. 그 밖에는 함께 넘어간 결과 그대로다)
{
  const LV3 = SC.LEVEL_KEYS, sig = r => r.steps.map(h => `${h.id}:${h.sets}x${h.sec}`).join(' ');
  const capOf = (id, lv) => Math.min(SC.SIMPLE_SETS[id] || 6, EX[id].sides || SC.exAt(id, lv).variant ? 4 : 6), over = r => r.steps.filter(h => h.sets > capOf(h.id, r.level)).map(h => h.id);
  // 44번의 그 묶음(지난주에 10분만 세 번 한 사람의 30분: 골반 드릴 · 브릿지 · 캣카우 · 벽 앉기 · 굴곡근 스트레치), 체감 배율 없이
  const h3 = []; [0, 2, 4].forEach(o => { const d = SC.shift('2026-10-05', o), r = simple({ history: h3, minutes: 10, today: d, level: 'normal' }); h3.push(SC.makeEntry(d, r, r.steps.map(() => ({ d: 0, form: null, reps: null })), r.est, 1, false)); });
  const C = LV3.map(level => simple({ history: h3, minutes: 30, today: '2026-10-18', level })), cd = C.map(dens);
  ok(sig(C[0]) === 'ppt:4x75 bridge:6x55 catCow:4x75 wallSit:4x50 hipFlexor:3x55' && sig(C[1]) === 'ppt:4x75 bridge:6x55 catCow:4x75 wallSit:4x55 hipFlexor:3x60' && !over(C[0]).length && !over(C[1]).length,
    '그 묶음의 이지 · 보통은 상한 안(스트레칭 3 · 드릴 4 · 버티기 4세트)에서 그대로: ' + sig(C[1]) + ' (고치기 전에는 ppt:5x50 bridge:5x50 catCow:5x60 wallSit:4x50 hipFlexor:4x60)');
  ok(sig(C[2]) === 'ppt:5x50 bridge:5x50 catCow:5x65 wallSit:4x50 hipFlexor:4x60' && over(C[2]).join() === 'ppt,bridge,catCow,hipFlexor' && cd[0] < cd[1] && cd[1] < cd[2] && C.every(r => Math.abs(r.est - 1800) <= 54),
    '하드만 세트 상한 + 1 (굴곡근 스트레치를 70초로 늘릴 수 없어 제 상한 안에서는 30분을 못 채운다): ' + sig(C[2]) + ' · 밀도 ' + cd.map(x => (x * 100).toFixed(1) + '%').join(' < '));
  // 그 묶음에 체감 배율 하나씩: 규칙을 쓰는 조건 셋(재검토). at75 = 60초 상한이 없을 때(75초)의 결과 = v7.0의 결과
  const at = prog => LV3.map(level => simple({ history: h3, prog, minutes: 30, today: '2026-10-18', level })), sg3 = X => X.map(sig).join(' | ');
  const at75 = prog => { const keep = SC.SEC_MAX.stretch; SC.SEC_MAX.stretch = 75; try { return at(prog); } finally { SC.SEC_MAX.stretch = keep; } };
  // ⓐ 굴곡근 스트레치를 힘듦으로 줄여 둔 사람(×0.72): 어느 난이도에서도 60초에 닿지 않는다 → 60초 상한과 무관하게 넘어간 것이므로 v7.0과 똑같다
  //   (고치기 전에는 이지가 ppt:4x75 bridge:6x70 catCow:4x75 — 하드의 5x60 · 5x60 · 5x65보다 긴 세트 — 가 됐다)
  { const X = at({ hipFlexor: 0.72 });
    ok(sig(X[0]) === 'ppt:5x50 bridge:6x45 catCow:5x60 wallSit:5x45 hipFlexor:4x40' && sig(X[1]) === 'ppt:5x55 bridge:6x50 catCow:5x60 wallSit:5x40 hipFlexor:4x45' && sig(X[2]) === 'ppt:5x60 bridge:5x60 catCow:5x65 wallSit:4x55 hipFlexor:4x45' && sg3(X) === sg3(at75({ hipFlexor: 0.72 })),
      '60초 상한이 닿지 않는 묶음(굴곡근 스트레치 ×0.72)은 세 난이도 모두 상한이 없을 때와 같은 결과: 이지 ' + sig(X[0])); }
  { const R2 = rng32(5151); let n = 0, diff = 0, up = 0; // 굴곡근 스트레치가 ×0.85 이하면(하드의 기본 시간 50초 + 10초 = 60초) 다른 동작의 배율이 무엇이든 60초 상한은 아무것도 바꾸지 않는다
    for (let k = 0; k < 40; k++) { const prog = { hipFlexor: R2.one([0.6, 0.72, 0.81, 0.85]) }; for (let j = R2.int(3); j > 0; j--) prog[R2.one(['ppt', 'bridge', 'catCow', 'wallSit'])] = R2.one([0.72, 0.9, 1.1, 1.33, 1.6]);
      const X = at(prog); n++; if (sg3(X) !== sg3(at75(prog))) diff++; if (over(X[2]).length) up++; }
    ok(diff === 0 && up >= 10, `굴곡근 스트레치가 60초에 닿지 않는 40가지: 60초 상한이 있든 없든 같은 루틴 (다른 것 ${diff}, 하드가 세트 상한을 넘는 ${up}가지 포함)`); }
  // ⓐ (v7.4) 60초 상한이 닿을 수는 있어도 아무것도 바꾸지 않은 묶음. 굴곡근 스트레치 ×0.9: 하드의 기본 시간 55초 + 10초 = 65초라 '닿을 수 있다'.
  //   그런데 상한을 풀어도 세 난이도는 똑같이 세트 상한 + 1 단계까지 간다(하드의 스트레칭은 4세트 · 55초: 60초를 넘지 않는다) → 상한 때문에 넘어간 것이 아니므로 v7.0과 같아야 한다.
  //   (고치기 전에는 '닿을 수 있는가'만 봐서 이지 · 보통이 '세트 상한 안의 결과'를 받았다: ppt:4x75 bridge:6x60 catCow:4x75 — 닿지 않는 ×0.89의 5x45 · 6x40 · 5x60과 한 단계 사이에 갈렸다)
  { const X = at({ hipFlexor: 0.9 }), L = at75({ hipFlexor: 0.9 });
    ok(sig(X[0]) === 'ppt:5x45 bridge:6x40 catCow:5x60 wallSit:5x40 hipFlexor:4x50' && sig(X[1]) === 'ppt:5x55 bridge:5x50 catCow:5x60 wallSit:4x50 hipFlexor:4x55' && sig(X[2]) === 'ppt:5x55 bridge:5x55 catCow:5x65 wallSit:4x50 hipFlexor:4x55' && sg3(X) === sg3(L)
      && sg3(X) === sg3(at({ hipFlexor: 0.89 })) && L.every(r => r.steps.every(h => !(SC.isStretch(h.id, r.level) && h.sec > 60))) && SC.SEC_MAX.stretch === 60 && dens(X[0]) < dens(X[1]) && dens(X[1]) < dens(X[2]),
      '60초 상한이 닿을 수는 있어도 넘어간 까닭이 아닌 묶음(굴곡근 스트레치 ×0.9)은 세 난이도 모두 상한이 없을 때와 같은 결과(= ×0.89의 결과): 이지 ' + sig(X[0]) + ' (고치기 전에는 ppt:4x75 bridge:6x60 catCow:4x75 wallSit:4x50 hipFlexor:3x50)'); }
  { const R4 = rng32(7451); let n = 0, both = 0, low = 0, top = 0, mixed = 0; // 굴곡근 스트레치 ×0.9~1.1(닿을 수 있다)에 다른 동작의 배율을 섞은 60가지
    for (let k = 0; k < 60; k++) { const prog = { hipFlexor: R4.one([0.9, 0.97, 0.99, 1.1]) }; for (let j = R4.int(3); j > 0; j--) prog[R4.one(['ppt', 'bridge', 'catCow', 'wallSit'])] = R4.one([0.72, 0.81, 0.9, 1.1, 1.33, 1.6]);
      const X = at(prog), L = at75(prog), free = L.every(r => r.steps.every(h => !(SC.isStretch(h.id, r.level) && h.sec > 60))); n++;
      if (L.some(r => over(r).length) && free) { both++; if (sig(X[0]) !== sig(L[0]) || sig(X[1]) !== sig(L[1])) low++; if (sig(X[2]) !== sig(L[2])) top++; } // 상한을 풀어도 세트 상한을 넘기는 묶음(푼 결과에 60초 넘는 스트레칭은 없다)
      if (!over(X[0]).length && over(X[2]).length) mixed++; }
    ok(n === 60 && both === 22 && low === 0 && top === 1 && mixed === 17 && SC.SEC_MAX.stretch === 60, `굴곡근 스트레치가 60초에 닿을 수 있는 60가지: 상한이 없어도 세트 상한을 넘기는 ${both}가지의 이지 · 보통은 상한이 없을 때와 같은 루틴(다른 것 ${low}. 고치기 전에는 11) · 상한 때문에 하드만 넘기는 ${mixed}가지는 이지를 상한 안에 둔다`); }
  // ⓑ 브릿지를 못 끝냄으로 줄여 둔 사람(×0.8): 상한 안의 결과는 반복 동작을 75초까지 늘리는 단계의 것이라 브릿지가 6세트 · 55초가 된다 → 쓰지 않는다(함께 넘어간 결과: 6세트 · 30초)
  { const X = at({ bridge: 0.8 }), b = X.map(r => r.steps.find(h => h.id === 'bridge'));
    ok(sig(X[0]) === 'ppt:5x50 bridge:6x30 catCow:5x60 wallSit:5x40 hipFlexor:4x55' && sig(X[1]) === 'ppt:5x50 bridge:5x40 catCow:5x65 wallSit:4x55 hipFlexor:4x60' && b.every(h => h.sec <= 40) && dens(X[0]) < dens(X[1]) && dens(X[1]) < dens(X[2]),
      "힘들다고 한 동작(브릿지 ×0.8)이 길어지는 '상한 안의 결과'는 쓰지 않는다: 이지 " + sig(X[0]) + ' (고치기 전에는 bridge:6x55)'); }
  // 아래 난이도부터 이어진 데까지만: 이지가 바뀌지 않으면(벽 앉기 ×0.8이 길어진다) 보통도 바꾸지 않는다
  { const X = at({ hipFlexor: 0.9, wallSit: 0.8 });
    ok(sig(X[0]) === 'ppt:5x55 bridge:6x40 catCow:5x60 wallSit:5x35 hipFlexor:4x50' && sig(X[1]) === 'ppt:5x55 bridge:6x45 catCow:5x65 wallSit:4x45 hipFlexor:4x55' && over(X[1]).length > 0, '이지를 바꾸지 않으면 보통도 그대로(아래 난이도부터 이어진 데까지만): 보통 ' + sig(X[1])); }
  // ⓒ 섞으면 밀도 순서가 어긋나는 경우(벽 앉기 ×1.1): 섞지 않는다
  { const X = at({ wallSit: 1.1 }), d = X.map(dens);
    ok(sig(X[0]) === 'ppt:5x45 bridge:5x45 catCow:5x60 wallSit:4x55 hipFlexor:4x55' && sig(X[1]) === 'ppt:5x45 bridge:5x50 catCow:5x60 wallSit:4x55 hipFlexor:4x60' && sig(X[2]) === 'ppt:5x50 bridge:5x50 catCow:5x65 wallSit:4x45 hipFlexor:4x60' && d[0] < d[1] && d[1] < d[2] && X.every(r => r.steps.every(h => h.sets <= capOf(h.id, r.level) + 1)),
      '섞으면 밀도 순서가 어긋나는 묶음(벽 앉기 ×1.1)은 함께 넘어간 결과 그대로: 밀도 ' + d.map(x => (x * 100).toFixed(1) + '%').join(' < ')); }
  // 상한 안의 결과는 시간이 맞은 첫 단계의 것(한 세트를 기본 시간의 1.5배까지만 늘린 ①이 맞으면 75초까지 늘리는 ②는 쓰지 않는다)
  { const X = at({ bridge: 1.46 });
    ok(sig(X[0]) === 'ppt:4x60 bridge:6x75 catCow:4x60 wallSit:4x50 hipFlexor:3x55' && sig(X[1]) === 'ppt:4x65 bridge:6x65 catCow:4x70 wallSit:4x50 hipFlexor:3x60' && !over(X[0]).length && !over(X[1]).length && over(X[2]).length > 0, '상한 안의 결과는 시간이 맞은 첫 단계의 것(브릿지 ×1.46): 이지 ' + sig(X[0])); }
  // 단순 구성도 달라진 것은 60초 상한과 그 뒤처리뿐이다: 스트레칭 상한을 75초로 되돌리면 v7.0(git 220cc31의 session.js · data.js)과 같은 루틴.
  //   입력 150가지(엔진을 쓰지 않고 만든 기록 · 체크 · 체감 배율 · 시간 · 나이) × 세 난이도의 지문. 스트레칭만의 상한이 없으면 위의 규칙도 쓰지 않는다
  {
    const R3 = rng32(72070), cases = [];
    for (let k = 0; k < 150; k++) {
      const day = SC.shift('2026-03-02', R3.int(300)), hist = [];
      for (let w = R3.int(6); w > 0; w--) for (const off of R3.one([[0, 2, 4], [1, 4], [0, 1, 2, 3, 4, 5, 6]])) { if (!R3.int(5)) continue; const n = R3.one([2, 3, 5, 10]); hist.push({ date: SC.shift(day, -7 * w - ((new Date(day + 'T12:00:00').getDay() + 6) % 7) + off), t: 1, min: { 2: 5, 3: 10, 5: 30, 10: 60 }[n], lv: R3.one(LV3), dur: 600, holes: POOL.slice().sort(() => R3.rnd() - 0.5).slice(0, n).map(id => ({ id, sets: 1 + R3.int(5), sec: 20 + 5 * R3.int(10), d: R3.int(6) ? R3.int(3) - 1 : 2, form: R3.int(4) ? null : 50 + R3.int(50), reps: null })) }); }
      hist.sort(byDate);
      const prog = {}; if (R3.int(4)) for (const id of POOL) if (R3.int(2)) prog[id] = R3.one([0.6, 0.66, 0.73, 0.81, 0.9, 1.1, 1.21, 1.33, 1.46, 1.6]);
      const checks = R3.int(2) ? [{ date: SC.shift(day, -R3.int(20)), wall: 1 + R3.int(3), rot: 1 + R3.int(3), core: 1 + R3.int(3) }] : [];
      const b = R3.one([null, 1976, 1960]); cases.push({ history: hist, checks, prog, minutes: R3.one(SC.MINUTES), today: day, mode: 'simple', ...(b ? { born: { birth: b }, target: SC.targetFor(b, +day.slice(0, 4)).t } : {}) });
    }
    const print = () => { const H = require('crypto').createHash('sha256'); for (const a of cases) for (const level of LV3) { const r = SC.recommend({ ...a, level }); H.update(JSON.stringify([r.steps, r.est, r.rest, r.level, r.mode])); } return H.digest('hex').slice(0, 16); };
    const keep = SC.SEC_MAX.stretch; let at75; SC.SEC_MAX.stretch = 75; try { at75 = print(); } finally { SC.SEC_MAX.stretch = keep; }
    ok(keep === 60 && new Set(cases.map(c => JSON.stringify(c))).size === 150 && at75 === 'f7d67585af9cf9ed' && print() !== at75, '단순 구성 = v7.0과 같은 결과 (입력 150가지 × 세 난이도, 스트레칭 상한을 75초로 되돌렸을 때): ' + at75);
  }
  // 날마다 시간을 바꿔 가며 하는 사람들: 이지 · 보통이 상한을 넘는 30분 루틴은 드물고(전에는 이 흉내에서 이지 6/806 · 보통 16/724), 시간 ±3%와 밀도 순서는 그대로
  const R = lcg(777); let n = 0, ov = { easy: 0, normal: 0, hard: 0 }, worst = 0, inv = 0;
  for (let k = 0; k < 60; k++) {
    const mset = R.one([[10, 30], [5, 10, 30], [30, 60], [10, 30, 60]]), sched = R.one([[0, 2, 4], [0, 1, 2, 3, 4, 5, 6], [1, 4]]), weeks = 1 + R.int(5), bias = R.int(3), lvU = R.one(LV3), hist = [], prog = {};
    for (let d = 0; d < weeks * 7; d++) {
      if (!sched.includes(d % 7)) continue;
      const m = R.one(mset), day = SC.shift('2026-09-07', d), X = LV3.map(level => simple({ history: hist, prog, minutes: m, today: day, level })), dd = X.map(dens);
      if (m === 30) { n++; X.forEach(r => { if (over(r).length) ov[r.level]++; }); }
      X.forEach(r => { worst = Math.max(worst, Math.abs(r.est - m * 60) / (m * 60)); });
      if (dd[1] < dd[0] - 1e-9 || dd[2] < dd[1] - 1e-9) inv++;
      const r = X[LV3.indexOf(lvU)], res = r.steps.map(() => ({ d: bias === 0 ? 0 : bias === 1 ? -1 : R.int(3) - 1, form: null, reps: null }));
      res.forEach((x, i) => { prog[r.steps[i].id] = SC.nextProg(prog[r.steps[i].id], x.d); });
      hist.push(SC.makeEntry(day, r, res, r.est, 1, false));
    }
  }
  ok(n > 150 && ov.easy + ov.normal <= n * 0.02 && worst <= 0.03 + 1e-9 && inv === 0, `시간을 바꿔 가며 하는 60명의 30분 루틴 ${n}가지: 세트 상한을 넘는 것 이지 ${ov.easy} · 보통 ${ov.normal} · 하드 ${ov.hard}, 시간 오차 최대 ${(worst * 100).toFixed(2)}%, 밀도 역전 ${inv}`);
}
// 카메라 모드의 내 모습 확대 (v7.1): SC.zoomTrack(둘레를 차분히 따라가기) · zoomWin(보여 줄 창) · zoomCss(transform 하나)
{
  const Z = SC.ZOOM, mul = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const R = mul(20261214), E = 1e-6, inside = (e, w, vw, vh) => e[0] * vw >= w.x - E && e[2] * vw <= w.x + w.w + E && e[1] * vh >= w.y - E && e[3] * vh <= w.y + w.h + E;
  const STREAMS = [[480, 640], [640, 480], [1280, 720], [720, 1280]];
  // 1) 창: 둘레를 자르지 않는다 · 칸과 같은 비율 · 배율은 1 ~ MAX · 영상 밖을 비추지 않는다(창이 영상보다 크면 가운데) · 여백을 두르고 나면 한쪽은 꽉 찬다
  let cut = 0, ratio = 0, lim = 0, out = 0, loose = 0, thin = 0, n = 0;
  for (let i = 0; i < 6000; i++) {
    const [vw, vh] = STREAMS[i % 4], aw = 150 + R() * 450, ah = 96 + R() * 330, x0 = R() * 0.9, y0 = R() * 0.9, e = [x0, y0, Math.min(1, x0 + 0.02 + R() * 0.9), Math.min(1, y0 + 0.02 + R() * 0.9)];
    const w = SC.zoomWin(e, vw, vh, aw, ah), s0 = Math.min(aw / vw, ah / vh), s = w.k * s0; n++;
    if (!inside(e, w, vw, vh)) cut++;
    if (Math.abs(w.w / w.h - aw / ah) > 1e-9 || Math.abs(w.w * s - aw) > 1e-6) ratio++;
    if (!(w.k >= 1 - 1e-9 && w.k <= Z.MAX + 1e-9)) lim++;
    for (const [p, len, full] of [[w.x, w.w, vw], [w.y, w.h, vh]]) if (len <= full + E ? p < -E || p + len > full + E : Math.abs(p + len / 2 - full / 2) > E) out++;
    const m = Z.M * Math.max((e[2] - e[0]) * vw, (e[3] - e[1]) * vh), px = Math.min(vw, e[2] * vw + m) - Math.max(0, e[0] * vw - m), py = Math.min(vh, e[3] * vh + m) - Math.max(0, e[1] * vh - m);
    if (w.k > 1 + 1e-9 && w.k < Z.MAX - 1e-9 && Math.abs(px - w.w) > 1e-6 && Math.abs(py - w.h) > 1e-6) loose++; // 한계에 걸리지 않았으면 여백 두른 상자가 폭이나 높이 한쪽을 채운다
    if (w.w < px - E || w.h < py - E) thin++; // 여백까지 다 보인다(영상 가장자리에 닿은 쪽의 여백은 영상까지만)
  }
  ok(n === 6000 && !cut && !ratio && !lim && !out && !loose && !thin, `내 모습의 창(세로 · 가로 스트림, 칸 6000가지): 관절 상자를 자르지 않고(${cut}) 칸과 같은 비율(${ratio}) · 배율 1~${Z.MAX}(${lim}) · 영상 밖을 비추지 않고(${out}) · 여백 ${Z.M * 100}%까지 넣어 한쪽을 채운다(${loose} · ${thin})`);
  // 2) 몸이 없으면 영상 전체(가운데) · 누운 몸은 폭을, 선 몸은 높이를 채운다 (세로 480×640 스트림, 내 모습 칸 353×266)
  const full = SC.zoomWin(null, 480, 640, 353, 266), lie = SC.zoomWin([0.17, 0.66, 0.83, 0.76], 480, 640, 353, 266), std = SC.zoomWin([0.44, 0.26, 0.56, 0.76], 480, 640, 353, 266), s0 = 266 / 640;
  ok(full.k === 1 && Math.abs(full.y) < E && Math.abs(full.h - 640) < E && Math.abs(full.x + full.w / 2 - 240) < E && full.w > 480, '몸이 안 보이면 영상 전체를 가운데에 (배율 1)');
  ok(0.66 * 480 * lie.k * s0 >= 353 * 0.78 && lie.k > 2 && 0.5 * 640 * std.k * s0 >= 266 * 0.78 && Math.abs(std.k - 1 / (0.5 + 2 * Z.M * 0.5)) < 1e-6, `누운 몸은 칸의 폭을(관절 폭 ${Math.round(0.66 * 480 * lie.k * s0)}/353px · ${lie.k.toFixed(2)}배), 선 몸은 칸의 높이를(관절 높이 ${Math.round(0.5 * 640 * std.k * s0)}/266px · ${std.k.toFixed(2)}배) 채운다`);
  ok(SC.zoomWin([0.49, 0.49, 0.51, 0.51], 480, 640, 353, 266).k === Z.MAX && SC.zoomWin([0, 0, 1, 1], 640, 480, 353, 266).k === 1, `배율의 한계: 아무리 작아도 ${Z.MAX}배까지, 화면을 가득 채운 몸은 1배`);
  // 3) transform: 창의 모서리가 칸의 모서리에 온다. 거울(셀카)이면 좌우만 뒤집힌다. 영상 파일(거울 아님)도 같은 셈
  let off = 0, fmt = 0;
  for (let i = 0; i < 2000; i++) {
    const [vw, vh] = STREAMS[i % 4], aw = 150 + R() * 450, ah = 96 + R() * 330, x0 = R() * 0.8, y0 = R() * 0.8, e = i % 9 ? [x0, y0, Math.min(1, x0 + 0.05 + R() * 0.6), Math.min(1, y0 + 0.05 + R() * 0.6)] : null, mir = i % 2 === 0;
    const w = SC.zoomWin(e, vw, vh, aw, ah), c = SC.zoomCss(w, vw, vh, aw, ah, mir), f0 = Math.min(aw / vw, ah / vh), ox = (aw - vw * f0) / 2, oy = (ah - vh * f0) / 2;
    const at = (px, py) => [c.tx + (mir ? -c.k : c.k) * (ox + px * f0), c.ty + c.k * (oy + py * f0)]; // 영상의 점(px)이 칸의 어디에 오는가
    const a = at(mir ? w.x + w.w : w.x, w.y), b = at(mir ? w.x : w.x + w.w, w.y + w.h);
    if (Math.abs(a[0]) > 1e-6 || Math.abs(a[1]) > 1e-6 || Math.abs(b[0] - aw) > 1e-6 || Math.abs(b[1] - ah) > 1e-6) off++;
    const mm = /^translate\((-?[\d.]+)px,(-?[\d.]+)px\) scale\((-?[\d.]+),([\d.]+)\)$/.exec(c.css);
    if (!mm || Math.abs(+mm[1] - c.tx) > 0.006 || Math.abs(+mm[2] - c.ty) > 0.006 || Math.abs(+mm[3] - (mir ? -c.k : c.k)) > 0.006 || Math.abs(+mm[4] - c.k) > 0.006) fmt++;
  }
  ok(!off && !fmt, `transform 하나로 창을 칸에 맞춘다(2000가지: 거울 · 거울 아님 · 몸 없음): 모서리가 어긋난 것 ${off} · 글의 모양이 틀린 것 ${fmt}`);
  // 4) 둘레: 처음 보이면 바로 그 상자, 커질 때는 그 프레임에 바로(관절이 잘리지 않는다)
  const A = [0.2, 0.6, 0.8, 0.78], B = [0.2, 0.42, 0.8, 0.78];
  let z = SC.zoomTrack(null, A, 0);
  ok(z.e.join() === A.join() && SC.zoomTrack(z, B, 33).e.join() === B.join() && SC.zoomTrack(z, [0.1, 0.6, 0.8, 0.78], 33).e[0] === 0.1, '둘레: 처음 보인 상자 그대로 시작하고, 팔다리가 나가면 그 프레임에 바로 넓힌다');
  // 5) 반복 운동(한 번에 6초 · 10초 · 14초): 첫 반복 뒤로는 둘레가 숨쉬지 않는다 (닿았던 곳을 한 번 반복하는 시간보다 길게 품는다)
  const mix = (p, q, u) => p.map((v, i) => v + (q[i] - v) * u);
  for (const cyc of [6, 10, 14]) {
    const hold = SC.zoomHold(true, cyc); let zz = null, moved = 0, cutN = 0, last = null;
    for (let t = 0; t <= cyc * 6000; t += 100) { const u = (1 - Math.cos(2 * Math.PI * t / (cyc * 1000))) / 2, b = mix(A, B, u); zz = SC.zoomTrack(zz, b, t, hold); if (zz.e.some((v, i) => (i < 2 ? b[i] < v - 1e-12 : b[i] > v + 1e-12))) cutN++; if (t > cyc * 1000 && last && zz.e.some((v, i) => v !== last[i])) moved++; last = zz.e; }
    ok(hold > cyc * 1000 && !moved && !cutN && zz.e.join() === B.join(), `한 번에 ${cyc}초인 반복을 여섯 번: 둘레는 첫 반복에서 넓어진 뒤 그대로(바뀐 눈금 ${moved}) · 관절을 자른 눈금 ${cutN} · 품는 시간 ${hold / 1000}초`);
  }
  ok(SC.zoomHold(true, 0) === Z.HOLD && SC.zoomHold(true, 3) === Z.HOLD && SC.zoomHold(true, 9.5) === 11875 && SC.zoomHold(false, 9.5) === 2000, '품는 시간: 운동 중에는 한 번 반복하는 시간의 1.25배(적어도 6초), 자리를 잡는 동안에는 2초');
  // 6) 관절이 떨려도(영상의 1%) 둘레는 가만히: 처음 3초 뒤로 30초 동안 움직인 길이가 거의 없다
  { let zz = null, path = 0, last = null; const Rn = mul(7);
    for (let t = 0; t <= 33000; t += 100) { const b = A.map(v => v + (Rn() - 0.5) * 0.02); zz = SC.zoomTrack(zz, b, t, SC.zoomHold(true, 6)); if (t > 3000 && last) path += zz.e.reduce((x, v, i) => x + Math.abs(v - last[i]), 0); last = zz.e; }
    ok(path < 0.012 && zz.e.every((v, i) => Math.abs(v - A[i]) <= 0.0101), `1% 떨리는 관절을 33초 지켜봄: 둘레의 네 변이 움직인 길이의 합 ${path.toFixed(4)} (영상 폭의 1.2% 아래)`); }
  // 7) 몸이 작아지면(일어섰다 누움 · 멀어짐) 품는 시간 뒤에 천천히 줄어든다: 한 눈금에 남은 차이의 일부만, 끝은 DEAD 안쪽. 그동안에도 지금의 상자는 자르지 않는다
  { const big = [0.3, 0.2, 0.7, 0.8], small = [0.2, 0.62, 0.8, 0.76], hold = SC.zoomHold(false); let zz = null, t = 0, stepMax = 0, cutN = 0, at1 = null, firstMove = null, last = null;
    for (; t <= 2000; t += 100) zz = SC.zoomTrack(zz, big, t, hold);
    for (; t <= 14000; t += 100) { zz = SC.zoomTrack(zz, small, t, hold); if (inside(small, { x: zz.e[0], y: zz.e[1], w: zz.e[2] - zz.e[0], h: zz.e[3] - zz.e[1] }, 1, 1) === false) cutN++; if (last) { const d = Math.max(...zz.e.map((v, i) => Math.abs(v - last[i]))); stepMax = Math.max(stepMax, last[1] !== zz.e[1] ? d : 0); if (firstMove == null && zz.e[1] !== last[1]) firstMove = t; } last = zz.e; if (t === 6000) at1 = zz.e[1]; }
    ok(zz.e[0] === 0.2 && zz.e[2] === 0.8 && firstMove >= 2100 + hold - Z.STEP && firstMove <= 2100 + hold + Z.STEP && stepMax < 0.05 && !cutN && at1 > 0.3 && at1 < 0.6 && zz.e[1] >= 0.62 - Z.DEAD - 1e-9 && zz.e[1] <= 0.62 && zz.e[3] <= 0.76 + Z.DEAD + 1e-9, `선 몸 → 누운 몸: 폭은 바로 넓히고, 높이는 ${((firstMove - 2100) / 1000).toFixed(1)}초 뒤부터 천천히(한 눈금에 많아야 영상의 ${(stepMax * 100).toFixed(1)}%) 줄여 ${Z.DEAD * 100}% 안쪽에서 선다`); }
  // 8) 몸이 안 보임: LOST(1초) 안에는 그 둘레 그대로, 넘으면 영상 전체. 다시 보이면 그 상자부터
  { let zz = SC.zoomTrack(null, A, 0); zz = SC.zoomTrack(zz, A, 500); const a = SC.zoomTrack(zz, null, 900), b = SC.zoomTrack(a, null, 1400), c = SC.zoomTrack(b, null, 1600), d = SC.zoomTrack(c, B, 1700);
    ok(a.e && a.e.join() === A.join() && b.e && !c.e && !c.hist.length && d.e.join() === B.join() && SC.zoomTrack(null, null, 0).e === null && SC.zoomTrack(zz, [0.5, 0.5, NaN, 0.6], 2500).e === null && SC.zoomWin(c.e, 480, 640, 353, 266).k === 1, `몸이 안 보이면 ${Z.LOST / 1000}초까지는 그대로, 그 뒤에는 영상 전체 · 다시 보이면 그 상자부터 · 모양이 틀린 상자는 안 보이는 것으로`); }
  // 9) 영상 밖으로 나간 관절(0~1을 벗어난 값)은 영상 가장자리까지만 · 상태를 고치지 않는다(돌려준 것이 새 상태)
  { const z0 = SC.zoomTrack(null, [-0.2, 0.3, 1.3, 0.9], 0), keep = JSON.stringify(z0), z1 = SC.zoomTrack(z0, [0.1, 0.3, 0.9, 0.9], 100);
    ok(z0.e.join() === '0,0.3,1,0.9' && JSON.stringify(z0) === keep && z1 !== z0, '영상 밖의 관절은 가장자리까지만 · 앞의 상태는 그대로 둔다'); }
}
/* ---------- v7.4 쓰는 사람들의 말(앱 리뷰 종합)로 다시 본 화면: 작은 덧붙임과 바로잡음 ---------- */
// 52) 한 번 더 묻고 지우는 버튼(app.js의 sure): 두 번 톡톡 두드린 것으로는 지워지지 않는다 — 첫 누름 뒤 1초가 지나서 누른 것만 받아들이고, 5초 동안 없으면 처음 글로 돌아간다
//     app.js의 그 함수를 글자 그대로 돌린다(가짜 시계 · 가짜 버튼)
{
  const code = appSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const SURE = new Function('return ' + (appSrc.match(/\nconst SURE = (\{[^\n]*\});\n/) || [, 'null'])[1])();
  let now = 1e6, timers = [];
  const sure = appFn('function sure(t, ask) {', { SURE, Date: { now: () => now }, setTimeout: (f, ms) => { timers.push({ f, at: now + ms }); } });
  const adv = ms => { now += ms; const due = timers.filter(x => x.at <= now); timers = timers.filter(x => x.at > now); due.forEach(x => x.f()); }; // 시계를 돌린다(때가 된 타이머가 돈다)
  const btn = () => ({ dataset: {}, textContent: '지우기' }), ASK = '한 번 더 누르면 삭제', armed = b => b.textContent === ASK && 'sure' in b.dataset;
  ok(!!SURE && SURE.MIN === 1000 && SURE.MAX === 5000, '한 번 더 묻는 버튼: 받아들이는 누름은 첫 누름 뒤 1초부터, 5초 뒤에는 처음으로');
  { const b = btn(), a0 = sure(b, ASK), s0 = armed(b); adv(150); const a1 = sure(b, ASK), s1 = armed(b); adv(849); const a2 = sure(b, ASK); adv(1); const a3 = sure(b, ASK);
    ok(a0 === false && s0 && a1 === false && s1 && a2 === false && a3 === true, `두 번 톡톡(150ms 뒤 한 번 더)은 지우지 않고 글도 그대로('${b.textContent}'), 0.999초 뒤도 아니고, 1초가 된 누름부터 받아들인다`); }
  { const b = btn(); sure(b, ASK); const l = []; for (const ms of [300, 300, 300]) { adv(ms); l.push(sure(b, ASK)); } adv(100); const late = sure(b, ASK);
    ok(l.join() === 'false,false,false' && late === true, '그 사이의 누름이 1초를 다시 세게 하지 않는다: 0.3 · 0.6 · 0.9초의 누름은 버리고 1초의 누름은 받는다 (첫 누름부터 잰다)'); }
  { const b = btn(); sure(b, ASK); adv(4999); const still = armed(b), a = sure(b, ASK);
    const c = btn(); sure(c, ASK); adv(5000); const back = c.textContent === '지우기' && !('sure' in c.dataset), a1 = sure(c, ASK), again = armed(c); adv(999); const a2 = sure(c, ASK); adv(1); const a3 = sure(c, ASK);
    ok(still && a === true && back && a1 === false && again && a2 === false && a3 === true, "5초가 되기 전까지는 묻는 글 그대로(4.999초의 누름은 받는다). 5초가 되면 처음 글('지우기')로 돌아가고, 그 뒤의 누름은 다시 첫 누름이다(지우지 않고 묻기만)"); }
  { // 타이머가 제때 돌지 못했어도(화면이 가려져 있던 동안) 5초가 지난 누름은 받아들이지 않는다: 다시 묻고, 늦게 돈 옛 타이머가 그 물음을 거두지 않는다. 다시 5초 뒤에는 처음 글로
    const b = btn(); sure(b, ASK); const held = timers; timers = []; now += 7000; const a = sure(b, ASK), s = armed(b); held.forEach(x => x.f()); const s2 = armed(b); adv(1000); const a2 = sure(b, ASK);
    const c = btn(); sure(c, ASK); const held2 = timers; timers = []; now += 5000; sure(c, ASK); held2.forEach(x => x.f()); adv(5000);
    ok(a === false && s && s2 && a2 === true && c.textContent === '지우기' && !('sure' in c.dataset), '타이머가 늦어도 5초가 지난 누름은 첫 누름으로 친다(지우지 않는다) · 늦게 돈 옛 타이머는 새 물음을 거두지 않는다 · 처음 글을 잊지 않는다'); }
  { const b = { dataset: {}, textContent: '초기화' }; sure(b, '한 번 더 누르면 초기화'); const t1 = b.textContent; adv(5000);
    const sw = (code.match(/switch \(t\.id\) \{[\s\S]*?\n  \}\n\}\);/) || [''])[0], cases = [['wipe', '한 번 더 누르면 삭제'], ['tourReset', '한 번 더 누르면 초기화'], ['wipeAll', '한 번 더 누르면 삭제'], ['lostDel', '한 번 더']];
    ok(t1 === '한 번 더 누르면 초기화' && b.textContent === '초기화' && sw.length > 1000 && cases.every(([id, ask]) => new RegExp(`case '${id}':\\s+if \\(sure\\(t, '${ask}'\\)\\) \\{[^\\n]*\\}\\s+break;`).test(sw)) && !/dataset\.sure/.test(sw) && (code.match(/\bsure\(t, /g) || []).length === 5,
      "지우는 버튼 넷(운동 기록 지우기 · 바로 투어 처음부터 · 처음부터 시작 · 읽지 못한 기록 지우기)이 모두 그 길로 간다: 묻는 글은 전과 같고('한 번 더 누르면 삭제' · '한 번 더 누르면 초기화' · '한 번 더'), 받아들였을 때만 지운다"); }
}
// 53) 정렬 지수가 처음 체크와 같을 때: 오른 것처럼 보이는 초록색 '+0'이 아니라 '처음과 같아요'(홈의 한 줄 · 기록 탭의 '최근 체크' 줄). 오르거나 내린 날의 글과 색은 그대로
//     홈의 한 줄(levelRow)과 기록 탭의 그 조각을 app.js의 글자 그대로 돌린다
{
  const css = require('fs').readFileSync(D + '/style.css', 'utf8');
  const row = (a, b) => { const checks = [Object.assign({ date: '2026-11-16' }, a)].concat(b ? [Object.assign({ date: '2026-12-11' }, b)] : []); return appFn('function levelRow() {', { S: { checks }, SC, lastCheck: () => checks[checks.length - 1], checkDue: () => false, level: () => '' })(); };
  const chip = h => (h.match(/<i class="([^"]*)">([^<]*)<\/i>/) || ['', '', '']).slice(1).join('|');
  const mid = { wall: 2, rot: 2, core: 2 }, low = { wall: 3, rot: 3, core: 3 }, one = { wall: 1, rot: 2, core: 2 };
  ok(chip(row(mid, mid)) === 'same|처음과 같아요' && chip(row({ wall: 1, rot: 2, core: 3 }, { wall: 3, rot: 2, core: 1 })) === 'same|처음과 같아요' && !/\+0|처음보다/.test(row(mid, mid)),
    "홈의 한 줄: 지수가 처음과 같으면(65 · 65, 답은 달라도 지수가 같은 63 · 63) 칩은 '처음과 같아요'(class same) — '+0'도 '처음보다'도 없다");
  ok(chip(row(low, mid)) === 'up|처음보다 +30' && chip(row(mid, one)) === 'up|처음보다 +8' && chip(row(one, mid)) === 'down|처음보다 -8' && chip(row(mid)) === '|' && chip(row({})) === '|',
    "홈의 한 줄: 올랐으면 '처음보다 +30'(up), 내렸으면 '처음보다 -8'(down) 그대로. 체크가 한 번뿐이거나 없으면 칩이 없다");
  const expr = (appSrc.match(/<h3 class="sub3">최근 체크 \$\{md\(c\.date\)\}(\$\{d0 != null \? `[^\n]*?` : ''\})<\/h3>/) || [])[1] || "${'없음'}";
  const sub = (idx, d0) => new Function('env', 'with (env) { return `' + expr + '`; }')({ idx, d0, first: { date: '2026-11-16' }, md: t => t.slice(5).replace('-', '/') });
  ok(sub(65, 65) === '<small>처음(11/16)과 같아요</small>' && sub(65, 35) === '<small>처음(11/16)보다 +30</small>' && sub(65, 73) === '<small>처음(11/16)보다 -8</small>' && sub(65, null) === '',
    `기록 탭의 '최근 체크' 줄: 같으면 '${sub(65, 65).replace(/<[^>]+>/g, '')}', 다르면 전처럼 '${sub(65, 35).replace(/<[^>]+>/g, '')}' · '${sub(65, 73).replace(/<[^>]+>/g, '')}'`);
  ok(/\.lvn i\{[^}]*color:#cdf24a;/.test(css) && /\n\.lvn i\.down\{color:#ff9d8c\}\n\.lvn i\.same\{color:#ffffffb3\}/.test(css), '같은 지수의 칩은 라임(올랐다)도 빨강(내렸다)도 아닌 옅은 흰색');
  // 접힌 설명의 덧붙인 두 문장: 숫자는 엔진의 것 — 세 가지를 모두 답한 체크에서 하나가 한 단계 오르면 지수는 8~10 오른다(27가지 × 오를 수 있는 칸)
  //   하나나 둘만 답한 체크는 답한 것만 평균 내므로 한 단계가 더 크다(12~30) → 글은 '세 가지를 모두 골랐을 때'라고 적는다 (독립 확인의 지적: '세 가지 가운데'는 그 경우에 맞지 않았다)
  const steps = []; for (const w of [1, 2, 3]) for (const r of [1, 2, 3]) for (const c of [1, 2, 3]) { const a = { wall: w, rot: r, core: c }; for (const k of ['wall', 'rot', 'core']) if (a[k] > 1) steps.push(SC.alignIndex(Object.assign({}, a, { [k]: a[k] - 1 })) - SC.alignIndex(a)); }
  ok(steps.length === 54 && Math.min(...steps) === 8 && Math.max(...steps) === 10 && /자가 체크라 대략적인 추세로 봐 주세요\. 세 가지를 모두 골랐을 때 하나가 한 단계 오르면 지수가 8~10쯤 올라요\. 단계 안에서 좋아진 것은 지수에 안 보여요\.<\/p><\/details>/.test(appSrc),
    `'정렬 지수는 어떻게 계산하나요?'의 끝에 한 단계의 크기를 적는다: 세 가지를 모두 골랐을 때 하나가 한 단계 오르면 ${Math.min(...steps)}~${Math.max(...steps)} (엔진의 값 ${steps.length}가지)`);
  const part = []; for (const ks of [['wall'], ['rot'], ['core'], ['wall', 'rot'], ['wall', 'core'], ['rot', 'core']]) for (const v of [1, 2, 3]) for (const u of [1, 2, 3]) { const a = {}; ks.forEach((k, i) => { a[k] = i ? u : v; }); if (ks.length === 1 && u > 1) continue; for (const k of ks) if (a[k] > 1) part.push(SC.alignIndex(Object.assign({}, a, { [k]: a[k] - 1 })) - SC.alignIndex(a)); }
  ok(part.length === 42 && Math.min(...part) === 12 && Math.max(...part) === 30 && !/세 가지 가운데 하나가 한 단계/.test(appSrc),
    `하나나 둘만 고른 체크는 한 단계가 더 크다(${Math.min(...part)}~${Math.max(...part)}, ${part.length}가지): 그래서 글이 '세 가지를 모두 골랐을 때'라고 말한다`);
}
// 54) 연속 일수는 이틀부터 보여 준다(app.js의 streakOr): 그 아래면 그 자리에 이번 주 목표(이번 주에 운동한 날 / 목표). 홈의 주간 카드 · 기록 탭의 첫 숫자 · 결과의 셋째 칸
//     쉬는 날을 둔 일정으로 하는 사람은 운동하는 날 아침마다 '0일 연속'을 봤다. 그 조각들을 app.js의 글자 그대로 돌린다
{
  const code = appSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const src = (appSrc.match(/\nconst streakOr = (\(\) => \{[^\n]*\});\n/) || [])[1] || '() => []';
  const or = (n, wk, goal) => new Function('env', 'with (env) { return (' + src + '); }')({ streak: () => n, weekRounds: () => wk, weekGoal: () => goal });
  const tpl = (re, env) => { const m = appSrc.match(re); return m ? new Function('env', 'with (env) { return `' + m[0] + '`; }')(env) : '없음'; };
  ok(or(0, 0, 3)().join() === '0/3일,false' && or(1, 1, 3)().join() === '1/3일,false' && or(1, 4, 7)().join() === '4/7일,false' && or(2, 2, 3)().join() === '2일,true' && or(57, 7, 3)().join() === '57일,true',
    "연속 0일 · 1일이면 이번 주 목표('0/3일' · '1/3일' · '4/7일'), 이틀부터 연속 일수('2일' · '57일')");
  // 홈의 주간 카드: 작은 줄
  const next = (at, alert) => appFn('function nextCard() {', { S: { plan: { min: 10 } }, nextAt: () => at, reminder: () => alert, minLabel: m => m + '분', dayLabel: () => '내일 9:00' });
  const card = (n, wk, min, nextCard = next(null, null)) => { const f = or(n, wk, 3); return appFn('function weekCard() {', { nextCard, weekRounds: () => wk, weekGoal: () => 3, workDays: () => new Set(), ymd: () => '', dayOff: () => new Date(), weekMin: () => min, streakOr: f })(); };
  const small = h => (h.match(/<div class="wtxt">.*<span>([^<]*)<\/span><\/div>/) || [])[1];
  ok(small(card(0, 0, 0)) === '0분' && small(card(1, 1, 21)) === '21분' && small(card(2, 2, 21)) === '2일 연속 · 21분' && small(card(56, 0, 0)) === '56일 연속 · 0분' && /<b>1<small>\/3<\/small><\/b>/.test(card(1, 1, 21)),
    `홈의 주간 카드: 연속이 이틀 미만이면 '연속' 없이 '${small(card(1, 1, 21))}', 이틀부터 '${small(card(2, 2, 21))}' (링의 1/3은 그대로)`);
  const none = card(0, 0, 0), planned = card(0, 0, 0, next(new Date(), null)), now = card(0, 0, 0, next(new Date(), { state: 'now', n: new Date() }));
  ok(/data-plan>운동 일정/.test(none) && !/일정 없음|일정 정하기|data-planstart/.test(none) && /data-plan>다음 운동/.test(planned) && planned.includes('내일 9:00 · 10분') &&
    now.includes('data-planstart') && now.includes('바로 시작'),
    '주간 카드에서 일정이 없으면 작은 일정 버튼만, 있으면 다음 시각과 운동 시간, 알림 때는 바로 시작 버튼을 보여 준다');
  // 기록 탭의 첫 숫자 · 결과의 셋째 칸: 그 조각을 돌린다
  const num = (sv, row) => tpl(/<div><b>\$\{sv\}<\/b><span>\$\{row \? '연속 운동' : '이번 주 목표'\}<\/span><\/div>/, { sv, row }), tile = (sv, row) => tpl(/<div><b>\$\{sv\}<\/b>\$\{row \? '연속' : '이번 주'\}<\/div>/, { sv, row });
  const fnOf = name => { const i = code.indexOf(name); return i < 0 ? '' : code.slice(i, code.indexOf('\n}', i)); }, used = n => /const \[sv, row\] = streakOr\(\);/.test(fnOf(n)) || /, \[sv, row\] = streakOr\(\);/.test(fnOf(n));
  ok(num('0/3일', false) === '<div><b>0/3일</b><span>이번 주 목표</span></div>' && num('56일', true) === '<div><b>56일</b><span>연속 운동</span></div>' && tile('1/3일', false) === '<div><b>1/3일</b>이번 주</div>' && tile('57일', true) === '<div><b>57일</b>연속</div>',
    "기록 탭의 첫 숫자는 '0/3일 / 이번 주 목표' 또는 '56일 / 연속 운동', 결과의 셋째 칸은 '1/3일 / 이번 주' 또는 '57일 / 연속'");
  ok(used('function weekCard(') && used('function statsView(') && used('function renderResult(') && (code.match(/\bstreak\(\)/g) || []).length === 2 && /<div><b>\$\{sv\}<\/b>\$\{row \? '연속' : '이번 주'\}<\/div>/.test(fnOf('function renderResult(')) && /\$\{row \? '연속 운동' : '이번 주 목표'\}/.test(fnOf('function statsView(')),
    '세 자리가 모두 같은 값(streakOr)을 쓴다: 연속 일수를 따로 적는 곳이 없다');
}
// 55) 백업을 불러오면 위쪽 알림 줄에 무엇이 들어왔는지 한 번 알린다: '백업을 불러왔어요 · 운동 56회 · 주간 체크 4회'. 읽을 수 없어 뺀 기록이 있으면 전처럼 그 글
//     app.js의 importBackup을 그 글자 그대로 돌린다(가짜 파일 · 가짜 화면): 알림은 바꾸고 저장하고 다시 그린 뒤에 나오고, 실패하면(바로 백업이 아님 · 바꾸지 않겠다고 답함) 나오지 않는다
later.push(async () => {
  const day = k => SC.shift('2026-10-19', k), entry = k => { const r = SC.recommend(SC.recInput(Object.assign(SC.fresh(), { demo: false }), 10, day(k))); return SC.makeEntry(day(k), r, r.steps.map(() => ({ d: 0, form: null, reps: null })), r.est, Date.parse(day(k) + 'T08:00:00+09:00'), false); };
  const data = (n, c) => Object.assign(SC.fresh(), { demo: false, history: Array.from({ length: n }, (x, k) => entry(k)), checks: Array.from({ length: c }, (x, k) => ({ date: day(k * 7), wall: 2, rot: 2, core: 2 })) });
  const run = async (text, prev, yes = true, hooks = {}) => { const log = [], lab = { textContent: '불러오기 ' };
    const env = { S: prev, SC, backupResult: how => { env.outcome = how; }, Golf: { clean: null }, confirm: q => { log.push('물음'); env.asked = q; return yes; }, recCache: 1, dry: false, notice: '', homeView: () => { log.push('그려 봄'); return ''; }, statsView: () => { log.push('기록'); }, settingsView: () => { log.push('설정'); }, save: () => { log.push('저장'); return true; }, route: () => { log.push('그림'); }, renderTop: () => { log.push('알림 줄:' + env.notice); } };
    Object.assign(env, {
      P: null, newer: false, saveBad: false, tourOpen: () => false, signedInUid: null, localOwner: null,
      KEY: 'baro.v1', lastRaw: 'old', accountKey: uid => 'baro.v1.account.' + uid,
      localStorage: { getItem: key => key === env.KEY ? env.raw : env.memberRaw }, raw: 'old'
    });
    env.backupOwner = appFn('function backupOwner(', env);
    hooks.start?.(env);
    const input = { parentElement: { isConnected: true, firstChild: lab }, value: 'x' };
    const file = { text: async () => { await Promise.resolve(); hooks.read?.(env); return text; } };
    await appFn('async function importBackup(file, input) {', env)(file, input);
    if (input.disabled || input.value || env.dry) throw Error('복원 뒤 파일 선택 또는 그리기 상태가 복구되지 않음');
    return { outcome: env.outcome, notice: env.notice, log: log.join(' → '), S: env.S, lab: lab.textContent.trim(), asked: env.asked || '' }; };
  const wrap = d => JSON.stringify({ app: 'baro', exported: '2026-12-14', data: d }), empty = () => Object.assign(SC.fresh(), { demo: false });
  const a = await run(wrap(data(8, 4)), empty()), bare = await run(JSON.stringify(data(3, 0)), Object.assign(SC.fresh(), { demo: true }));
  ok(a.notice === '백업을 불러왔어요 · 운동 8회 · 주간 체크 4회' && a.log === '그려 봄 → 기록 → 설정 → 저장 → 그림 → 알림 줄:백업을 불러왔어요 · 운동 8회 · 주간 체크 4회' && a.S.history.length === 8 && a.S.checks.length === 4 && bare.notice === '백업을 불러왔어요 · 운동 3회 · 주간 체크 0회',
    `백업 불러오기가 끝나면 위쪽 알림 줄에 한 번: '${a.notice}' (들어온 운동 · 주간 체크 기록의 수. 저장하고 다시 그린 뒤에 띄운다: ${a.log})`);
  const had = Object.assign(empty(), { history: [entry(0), entry(1)] }), over = await run(wrap(data(8, 1)), had), no = await run(wrap(data(8, 1)), had, false);
  ok(over.asked === '지금 기록(2회)을 백업 기록(8회)으로 바꿀까요?' && over.notice === '백업을 불러왔어요 · 운동 8회 · 주간 체크 1회' && no.notice === '' && no.S === had && !/알림 줄|저장/.test(no.log),
    '기록이 있으면 전처럼 먼저 묻고, 바꾸면 알린다. 바꾸지 않겠다고 답하면 기록도 알림 줄도 그대로');
  // 파일 읽기와 확인 창은 다른 프로필을 연 뒤에 끝날 수 있다. 예외 처리도 옛 기록을 덮어쓰면 안 된다.
  const other = data(1, 0), file = wrap(data(4, 0));
  const switchUser = { read(env) { env.S = other; env.localOwner = env.signedInUid = 'other'; } };
  const changed = await run(file, had, true, switchUser), invalid = await run('bad', had, true, switchUser);
  const signIn = await run(file, had, true, { read(env) { env.signedInUid = 'member'; } });
  const linked = await run(file, had, true, { start(env) { env.signedInUid = 'member'; }, read(env) { env.memberRaw = 'new'; } });
  ok(changed.S === other && invalid.S === other && signIn.S === had && linked.S === had &&
    [changed, invalid, signIn, linked].every(r => !r.log && !r.outcome && !r.notice),
    '읽는 동안 회원 전환·로그인·회원 기록 연결 시 묻기, 이전 기록 덮어쓰기, 다른 회원으로 결과 전송 모두 중단');
  const write = await run(file, had, true, { read(env) { env.raw = 'new'; } });
  const saved = await run(file, had, true, { read(env) { env.raw = env.lastRaw = 'new'; } });
  const confirmWrite = await run(file, had, true, { start(env) { env.confirm = () => { env.raw = 'new'; return true; }; } });
  ok([write, saved, confirmWrite].every(r => r.S === had && !/저장/.test(r.log) && !r.notice && !r.outcome),
    '읽는 동안 또는 확인 창에서 다른 탭이나 현재 탭이 저장하면 최신 저장본 유지');
  const failed = await run(file, had, true, { start(env) { env.save = () => false; } });
  const previewFailed = await run(file, had, true, { start(env) { env.statsView = () => { throw Error('preview'); }; } });
  ok([failed, previewFailed].every(r => r.S === had && !r.notice && r.outcome === 'fail'),
    '저장 실패와 미리 보기 오류 시 기기의 메모리 상태를 유지하고 성공을 알리지 않음');
  const d9 = data(8, 2); d9.history[3] = { date: '엉터리' }; const drop = await run(wrap(d9), empty()), bad = await run('{"hello":1}', had), junk = await run('바로 아님', had);
  ok(a.outcome === 'saved' && no.outcome === 'cancel' && junk.outcome === 'fail', '복원 요청의 완료·취소·실패 결과 구분');
  ok(drop.notice === '백업에서 읽을 수 없는 기록 1개는 빼고 불러왔어요' && drop.S.history.length === 7 && bad.notice === '' && bad.lab === '바로 백업 파일이 아니에요' && bad.S === had && junk.notice === '' && junk.lab === '바로 백업 파일이 아니에요' && !/알림 줄/.test(bad.log + junk.log),
    "읽을 수 없어 뺀 기록이 있으면 그 글 그대로('백업에서 읽을 수 없는 기록 1개는 빼고 불러왔어요'). 바로 백업이 아닌 파일은 버튼의 글로만 알리고 알림 줄은 띄우지 않는다");
});
// 56) '알림 받기' 스위치는 알림을 보낼 수 있을 때만 켜진다(알림 기능이 있고 허용돼 있을 때). 켤 수 없으면 꺼진 채로 두고 까닭을 옆에 적는다. 켜졌을 때의 글에는 한계를: 앱이 열려 있을 때만 알린다
//     app.js의 permText · canNotify · 일정 시트 · 스위치를 누른 때의 줄들을 그 글자 그대로 돌린다(가짜 알림 기능)
later.push(async () => {
  const canSrc = (appSrc.match(/\nconst canNotify = (\(\) => [^\n]*);\n/) || [])[1] || '() => true', body = (appSrc.match(/\n    case 'swNotify': \{[^\n]*\n([\s\S]*?)\n      break;\n    \}/) || [])[1] || '';
  // perm = 지금의 권한('없음'이면 알림 기능이 없는 환경) · answer = 허용을 물으면 돌아오는 답(없으면 묻지 못하는 것으로: 던진다)
  const world = (perm, stored, answer) => { const N = perm === '없음' ? null : { permission: perm, asked: 0, requestPermission: async () => { N.asked++; if (!answer) throw new Error('물을 수 없음'); N.permission = answer; return answer; } };
    const env = { usage: { record(name) { env.event = name; } }, window: N ? { Notification: N } : {}, S: { plan: { days: [1, 3, 5], time: '07:30', min: 30, lead: 10, notify: stored }, notified: 'x' }, saves: 0, save: () => { env.saves++; }, pt: { textContent: '' }, t: { on: null, setAttribute: (k, v) => { env.t.on = String(v); } }, sheet: '', said: [], announce: x => { env.said.push(x); } };
    if (N) env.Notification = N;
    env.$ = q => (q === '#permTxt' ? env.pt : null); env.canNotify = new Function('env', 'with (env) { return (' + canSrc + '); }')(env); env.permText = appFn('function permText() {', env);
    env.tap = async () => { await new Function('env', 'with (env) { return (async () => {\n' + body + '\n}); }')(env)(); return `${env.t.on}|${env.S.plan.notify}|${env.pt.textContent}`; };
    env.drawn = () => { let h = ''; appFn('function planSheet() {', Object.assign({ openSheet: x => { h = x; }, DAYS: ['일', '월', '화', '수', '목', '금', '토'], timeSeg: () => '' }, env))(); env.sheet = h; return (h.match(/id="swNotify" aria-checked="([^"]*)"/) || [])[1] + '|' + (h.match(/id="permTxt">([^<]*)</) || [])[1]; };
    env.asked = () => (N ? N.asked : 0); return env; };
  const NO = '차단됨 · 브라우저 설정에서 허용', YES = '허용됨 · 앱이 열려 있을 때만 알려요', ASK = '처음 켤 때 허용을 물어봐요', NONE = '이 환경은 알림 미지원';
  { const a = world('denied', false), d0 = a.drawn(), t1 = await a.tap(), t2 = await a.tap(), b = world('없음', false), e0 = b.drawn(), u1 = await b.tap();
    ok(a.event === 'reminder_change_finished' && b.event === a.event, '알림 요청이 끝난 사실만 기록하고 권한 상태를 보내지 않음');
    ok(!!body && d0 === 'false|' + NO && t1 === 'false|false|' + NO && t2 === t1 && a.asked() === 0 && a.saves === 2 && a.S.notified === '' && e0 === 'false|' + NONE && u1 === 'false|false|' + NONE,
      `알림이 차단돼 있거나 알림 기능이 없으면 눌러도 켜지지 않는다: 꺼진 채 '${NO}' · '${NONE}' (저장되는 값도 꺼짐. 전에는 켜진 것으로 보이고 그렇게 저장됐다)`); }
  { const a = world('granted', false), d0 = a.drawn(), t1 = await a.tap(), d1 = a.drawn(), t2 = await a.tap();
    ok(d0 === 'false|' + YES && t1 === 'true|true|' + YES && d1 === 'true|' + YES && t2 === 'false|false|' + YES && a.asked() === 0, `허용돼 있으면 전처럼 켜지고 꺼진다. 옆의 글은 '${YES}'`); }
  { const a = world('default', false, 'granted'), d0 = a.drawn(), t1 = await a.tap(), n1 = a.asked(), t2 = await a.tap(), b = world('default', false, 'denied'), u1 = await b.tap(), c = world('default', false, 'default'), v1 = await c.tap(), e = world('default', false), w1 = await e.tap();
    ok(d0 === 'false|' + ASK && t1 === 'true|true|' + YES && n1 === 1 && t2 === 'false|false|' + YES && a.asked() === 1 && u1 === 'false|false|' + NO && b.asked() === 1 && v1 === 'false|false|' + ASK && w1 === 'false|false|' + ASK,
      '아직 묻지 않았으면 켜려 할 때 한 번 허용을 묻는다: 허용하면 켜지고, 거절하면 꺼진 채 까닭이 바뀌고, 답하지 않았거나 물을 수 없으면 꺼진 채 그대로 (끌 때는 묻지 않는다)'); }
  { const a = world('denied', true), d0 = a.drawn(), t1 = await a.tap(), b = world('granted', true), e0 = b.drawn(), u1 = await b.tap(), c = world('없음', true), f0 = c.drawn(), q = world('default', true, 'granted'), g0 = q.drawn(), w1 = await q.tap();
    ok(d0 === 'false|' + NO && t1 === 'false|false|' + NO && e0 === 'true|' + YES && u1 === 'false|false|' + YES && b.asked() === 0 && f0 === 'false|' + NONE && g0 === 'false|' + ASK && w1 === 'true|true|' + YES && q.asked() === 1,
      '저장된 값이 켜짐이어도 허용돼 있지 않으면 꺼진 것으로 그린다(누르면 꺼짐으로 저장 · 아직 묻지 않은 상태면 그 누름이 켜는 누름이라 허용을 묻는다). 허용돼 있으면 켜진 채이고 누르면 꺼진다'); }
  // 화면 읽기 프로그램: 스위치는 옆의 글(#permTxt)을 설명으로 달고, 켜려 했는데 꺼진 채면 그 까닭을 읽어 준다(전에는 눌러도 달라진 것이 없어 조용했다). 켜지거나 끌 때는 읽지 않는다(스위치의 상태가 읽힌다)
  { const a = world('denied', false); a.drawn(); const tied = /<small class="st" id="permTxt">[^<]*<\/small><\/span><button class="sw" role="switch" id="swNotify" aria-checked="false" aria-label="알림 받기" aria-describedby="permTxt"><\/button>/.test(a.sheet);
    await a.tap(); await a.tap(); const b = world('없음', false); await b.tap(); const g = world('granted', false); await g.tap(); await g.tap(); const y = world('default', false, 'granted'); await y.tap(); await y.tap();
    const n = world('default', false, 'denied'); await n.tap(); const q = world('default', false); await q.tap(); const on = world('granted', true); await on.tap();
    ok(tied && a.said.join('/') === NO + '/' + NO && b.said.join('/') === NONE && g.said.length === 0 && y.said.length === 0 && n.said.join('/') === NO && q.said.join('/') === ASK && on.said.length === 0,
      `'알림 받기' 스위치는 옆의 글을 설명으로 달고(aria-describedby), 켜려 했는데 꺼진 채면 그 까닭을 읽어 준다: '${NO}' · '${NONE}' · '${ASK}'. 켜지거나 끌 때는 읽지 않는다`); }
});
// 57) 위쪽 알림 줄의 확인은 보이는 줄만 닫는다(app.js의 case 'warnOk'를 그 글자 그대로 돌린다): '저장된 기록을 읽지 못했어요'가 떠 있는 동안 백업을 불러왔으면
//     그 줄을 닫은 다음에 '백업을 불러왔어요 …'가 보이고, 한 번 더 눌러야 닫힌다. 전에는 첫 확인에 둘이 함께 지워져서, 깨진 기록 뒤에 백업을 되살린 사람만 그 줄을 보지 못했다
{
  const line = (appSrc.match(/\n    case 'warnOk': ([^\n]*?) break;/) || [])[1] || '', IMP = '백업을 불러왔어요 · 운동 56회 · 주간 체크 0회';
  const top = env => (env.lost && !env.lostSeen ? '읽지 못함' : env.notice ? env.notice : '');
  const tap = env => { new Function('env', 'with (env) { ' + line + ' }')(env); return top(env); };
  const a = { lost: true, lostSeen: false, notice: IMP, drawn: 0, renderTop: () => { a.drawn++; } }, a0 = top(a), a1 = tap(a), a2 = tap(a);
  const b = { lost: false, lostSeen: false, notice: IMP, renderTop: () => {} }, b1 = tap(b);
  const c = { lost: true, lostSeen: false, notice: '', renderTop: () => {} }, c1 = tap(c);
  const d = { lost: true, lostSeen: true, notice: IMP, renderTop: () => {} }, d1 = tap(d);
  ok(!!line && a0 === '읽지 못함' && a1 === IMP && a2 === '' && a.drawn === 2 && a.lostSeen === true && b1 === '' && b.lostSeen === false && c1 === '' && c.lostSeen === true && d1 === '',
    `'읽지 못했어요'가 떠 있을 때 백업을 불러오면: 확인 → '${a1}' → 확인 → 없음 (보이는 줄만 닫는다). 그 줄이 없을 때의 확인은 전과 같다`);
  // 줄의 차례는 app.js의 renderTop을 그 글자 그대로 돌려서 본다: 더 새 버전 > 저장 실패 > 읽지 못함 > 한 번 보는 알림. 확인은 이 차례에 기대어 '보이는 줄'을 닫는다
  const shown = f => { const w = { dataset: {}, innerHTML: '', hidden: true, classList: { toggle: () => {} } }, env = Object.assign({ newer: false, saveBad: false, lost: false, lostSeen: false, notice: '', S: { demo: false }, $: q => (q === '#warn' ? w : { hidden: false }) }, f); appFn('function renderTop() {', env)(); return w.hidden ? '' : w.innerHTML.replace(/<[^>]+>/g, '|').split('|').filter(Boolean)[0] || ''; };
  const all = { newer: true, saveBad: true, lost: true, notice: IMP };
  const order = [shown(all), shown({ ...all, newer: false }), shown({ ...all, newer: false, saveBad: false }), shown({ ...all, newer: false, saveBad: false, lostSeen: true }), shown({ ...all, newer: false, saveBad: false, lost: false }), shown({})];
  ok(/^더 새 버전/.test(order[0]) && /^저장하지 못했어요/.test(order[1]) && /^저장된 기록을 읽지 못했어요/.test(order[2]) && order[3] === IMP && order[4] === IMP && order[5] === '',
    `위쪽 알림 줄의 차례(renderTop): 더 새 버전 > 저장 실패 > 읽지 못함 > 한 번 보는 알림 (지금: ${order.map(x => x.slice(0, 12)).join(' > ')})`);
}
// 기다리는 시험이 끝나지 않으면(답이 오지 않는 약속을 기다리게 되면) node는 할 일이 없어 0으로 끝난다 → 끝까지 갔는지 확인하고, 아니면 실패로 끝낸다
let finished = false;
process.on('exit', () => { if (!finished) { console.log('FAIL 기다리는 시험이 끝나지 않음(답이 오지 않는 약속을 기다렸다)'); process.exitCode = 1; } });
(async () => { for (const f of later) await f(); finished = true; process.exit(fail ? 1 : 0); })().catch(e => { finished = true; console.log('FAIL 기다리는 시험이 멈춤: ' + ((e && e.stack) || e)); process.exit(1); });

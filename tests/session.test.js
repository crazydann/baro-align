// 추천 엔진 테스트: node tests/session.test.js
global.window = {};
const D = require('path').join(__dirname, '..');
require(D + '/data.js'); require(D + '/session.js');
const SC = window.SC, EX = SC.EX;
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) fail++; };
const today = '2026-12-12';
const entry = (date, ids, extra = {}) => ({ date, holes: ids.map(id => ({ id, sets: 2, sec: 40, d: 0, form: null, ...(extra[id] || {}) })) });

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
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
// 18) 일반 모드는 단순 모드가 생기기 전과 똑같다: v6.1의 recommend를 씨앗 입력 480가지(기록·체크·체감 배율·시간·난이도·나이)로 돌려 둔 지문과 비교한다.
//     mode를 안 주거나 'full'·모르는 값을 줘도 같은 결과이고, 루틴에 mode: 'full'만 더 붙는다
{
  const R = lcg(20261213), all = Object.keys(EX).concat(['gone']), cases = [];
  for (let k = 0; k < 480; k++) {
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
  }
  const print = extra => { const H = {}, crypto = require('crypto'); let modes = true;
    for (const a of cases) { const r = SC.recommend({ ...a, ...extra }); modes = modes && r.mode === 'full'; delete r.mode; (H[a.minutes] = H[a.minutes] || crypto.createHash('sha256')).update(JSON.stringify(r)); }
    return SC.MINUTES.map(m => H[m].digest('hex').slice(0, 12)).join(' ') + (modes ? '' : ' (mode가 full이 아님)'); };
  const was = '16870693371a 06542e065eae a542e94d3dd4 8a21b3f0d1dd'; // 5 · 10 · 30 · 60분 (v6.1, 이 시험을 넣기 전의 코드로 만든 값)
  ok(cases.filter(c => c.history.length).length > 300 && print({}) === was, '일반 모드 = v6.1과 같은 결과 (씨앗 입력 480가지, mode 없이): ' + print({}));
  ok(print({ mode: 'full' }) === was && print({ mode: 'x' }) === was, "mode: 'full'·모르는 값도 같은 결과");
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
  const KEYS = ['id', 'lv', 'gender', 'kind', 'marks', 'ghost', 'step', 'bad', 'side', 'dark', 'still']; // still = 멈춘 그림 한 장(줄어든 움직임): 그림 쪽이 덧붙인 키
  const specs = [...app.matchAll(/PoseArt\.paint\(\s*\w+\s*,\s*\{([^}]*)\}/g)].map(m => m[1].split(',').map(x => x.split(':')[0].trim()).filter(Boolean));
  const thumb = specs.filter(k => !k.includes('side')), live = specs.filter(k => k.includes('side'));
  ok(specs.length >= 2 && specs.every(k => k.every(x => KEYS.includes(x)) && ['id', 'lv', 'gender', 'kind', 'dark'].every(x => k.includes(x))), 'paint의 spec 키: ' + specs.map(k => k.join(',')).join(' / '));
  ok(thumb.length >= 1 && live.length >= 1 && live.every(k => k.includes('marks')) && /kind: 'thumb'/.test(app) && /kind: 'live'/.test(app), "작은 그림은 kind 'thumb', 큰 그림은 kind 'live' + marks + side");
  // 그림 쪽이 정한 것에 맞춘 약속: 같은 장 건너뛰기는 그림 쪽에 맡기고(앱이 따로 기억해 건너뛰면 비워진 캔버스가 빈 채로 남는다), 줄어든 움직임의 한 장은 still로,
  // 단계별 보기의 번호 점 그림은 표시(marks)를 끄고 청한다. 앱은 캔버스에 직접 그리거나 지우지 않는다(크기 0으로 메모리를 돌려주는 것만)
  ok(!/\._k\b/.test(app) && /still: one/.test(app) && /figLive\(el, t, [^;]*, quiet\)/.test(app) && /marks: step == null/.test(app), '큰 그림: 같은 장은 그림 쪽이 가려냄 · 줄어든 움직임은 멈춘 그림 한 장(still) · 번호 점 그림은 표시 없이');
  ok(!/getContext\(['"]2d['"]\)/.test(app.split('/* ---------- 캐릭터 그림 ----------')[1].split('/* ---------- 수평계')[0]) && !/clearRect/.test(app) && /figRefresh\(true\)/.test(app), '캐릭터 그림 캔버스는 그림 쪽만 그림(앱은 지우지도 덧그리지도 않음) · 앱으로 돌아오면 다시 그림');
  // 자세 익히기(5.3): 큰 그림은 고른 단계(step)를, 작은 그림은 흔한 실수(bad)를 넘길 수 있고, 익히기 자료는 guide에서 받는다
  ok(live.every(k => k.includes('step')) && thumb.every(k => k.includes('bad')) && used.includes('guide'), '단계별 보기: 큰 그림에 step, 흔한 실수 그림에 bad, 자료는 PoseArt.guide');
  // '새 동작'을 세는 법과 준비 시간은 session.js 한 곳에만 있다: 화면은 SC.newMoves · SC.isNew · SC.planned · SC.prepSec를 부르기만 한다
  const code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''); // 주석을 뺀 코드
  ok(['SC.isNew(', 'SC.isChanged(', 'SC.planned(', 'SC.prepSec(', 'SC.guideSteps(', 'SC.stepAt(', 'SC.stepName(', 'SC.introText('].every(x => code.includes(x)) && !/NEW_N|doneCount|doneAt|PREP_NEW|PREP_FIRST/.test(code), "새 동작 규칙과 준비 시간은 session.js의 것을 부름 (app.js에 따로 세는 코드 없음)");
  ok(/새 동작이 있어 \$\{SC\.durText\(pl\.extra\)\}쯤 더 걸려요/.test(app) && /새 동작 \$\{nw\.length\}개 미리 익히기/.test(app) && /data-learn="0" data-from="home"><b>새 동작 \$\{pl\.fresh\.length\}개 미리 익히기/.test(app) && /\$\{recMeta\(r, planOf\(r\), true\)\}/.test(app), '루틴 요약에 더 걸리는 시간(분·초), 루틴 시트와 홈 카드에 미리 익히기 버튼');
  /* 화면이 엔진·기록의 규칙을 그대로 쓰는가 (검토에서 이 줄들을 하나씩 망가뜨려도 시험이 모르고 지나갔다). 규칙 자체는 session.js의 순수 함수로 옮겨 state.test.js에서 시험하고,
     여기서는 app.js가 그 함수를 그 자리에서 부르는지만 본다 */
  const fn = (name, end) => { const a = code.indexOf(name); return a < 0 ? '' : code.slice(a, code.indexOf(end || '\n}', a)); };
  ok(/const r = SC\.recommend\(SC\.recInput\(S, m, today\(\)\)\);/.test(fn('function rec(')) && /JSON\.stringify\(S\.profile\)/.test(fn('function rec(')), '추천: SC.recInput(S, 분, 오늘)을 그대로 넘긴다 (동작 구성·난이도·출생 연도가 빠지지 않는다)');
  ok(/const keepPrefs = \(\) => SC\.prefsOf\(S\);/.test(code) && /Object\.assign\(demo\(\), SC\.prefsOf\(r\.state\)\)/.test(fn('function parse(')) && (code.match(/Object\.assign\(fresh\(\), keepPrefs\(\)\)/g) || []).length === 2, "이어 가는 설정은 SC.prefsOf 한 목록: 내 기록으로 시작 · 운동 기록 지우기 · 저장된 예시 기록 다시 만들기");
  const mg = fn('function mergeExt(');
  ok(/prefs = SC\.prefsOf\(S\)/.test(mg) && /prefs\.mode = SC\.pick3\(synced\.p\.mode, S\.mode, E\.mode\)/.test(mg) && /tip = SC\.pick3\(synced\.p\.tip, S\.tip, E\.tip\)/.test(mg) && /if \(tip\) S\.tip = tip; else delete S\.tip;/.test(mg) && /p: \{ mode: S\.mode, tip: S\.tip, voice: S\.voice \}/.test(code), '두 탭 합치기: 설정은 같은 목록, 동작 구성과 알림은 이 탭에서 바꿨을 때만 이 탭 것');
  ok(/const learning = \(\) => !!P && SC\.isLearning\(P\.phase, P\.left\);/.test(code) && /const waiting = \(\) => SC\.isWaiting\(\{ gate: camGate\(\), stalled: camGate\(\) && camStalled\(\), phase: P\.phase, ready: P\.ready, left: P\.left \}\);/.test(code), '카메라 인식을 기다릴지·익히는 시간인지는 SC.isWaiting · SC.isLearning');
  ok((code.match(/P\.left = P\.total = prepNow\(\)/g) || []).length === 2 && /const prepNow = \(\) => SC\.prepSec\(P\.fresh\[cur\(\)\.id\] \|\| 0\);/.test(code) && /fresh: pl\.kinds/.test(fn('function startSession(')) && /P\.left = P\.total = prepNow\(\)/.test(fn('function rate(')), '긴 준비는 첫 운동(startSession)과 다음 운동(rate) 모두에서: 준비 시간은 SC.prepSec(새 동작의 단계)');
  ok(/const e = SC\.cutEntry\(/.test(fn('function savePartial(')) && /const e = SC\.draftEntry\(S\.draft\)/.test(fn('async function recoverDraft(')), '중간에 끝난 운동은 SC.cutEntry의 모양으로 (단순 구성의 공·성장 점수가 맞게)');
  ok(/case 'tipOk': delete S\.tip; save\(\); route\(\); break;/.test(code) && /case 'tipFull': S\.mode = 'full'; delete S\.tip; save\(\);/.test(code) && /S\.mode = okMode\(d\.mode\); delete S\.tip; save\(\);/.test(code), '알림은 확인 · 일반으로 되돌리기 · 설정에서 직접 고르기 어느 쪽이든 지워서 저장');
  ok(/SC\.importMode\(m, d, prev\);/.test(fn('async function importBackup(')) && /S\.profile = SC\.setBirth\(S\.profile, /.test(code), '백업의 동작 구성·알림은 SC.importMode, 출생 연도는 SC.setBirth로');
  ok(/P\.left = P\.total = h\.rest \|\| P\.rest;/.test(fn('function advance(')) && /if \(P\.left !== full \|\| P\.total !== full\) P\.left = P\.total = full;/.test(fn('function tick(')), '세트 사이 휴식은 그 운동의 값(rest)이 있으면 그 값, 인식을 기다릴 때 타이머 원은 가득 찬 데서');
  // 도감은 기록 탭 맨 아래(설정 카드와 맺음말 다음)에 접힌 채로 있다
  const sv = app.slice(app.indexOf('function statsView()'), app.indexOf('let draftCheck'));
  ok(sv.indexOf('<h2>설정</h2>') > 0 && sv.indexOf('<h2>설정</h2>') < sv.indexOf('기록과 영상은 이 기기에만 남아요') && sv.indexOf('기록과 영상은 이 기기에만 남아요') < sv.indexOf('${libSection()}') && /\$\{libSection\(\)\}`;\s*\}\s*$/.test(sv.trim()), '도감은 기록 탭의 맨 끝: 설정 → 맺음말 → 도감');
  ok(/<details class="card libd" id="libD"\$\{libOpen \? ' open' : ''\}><summary>/.test(app) && /\$\{libOpen \? libBody\(\) : ''\}/.test(app) && /if \(v\.dataset\.r !== r\) libOpen = false/.test(app), '도감은 details/summary: 접혀 있으면 안쪽을 만들지 않고, 탭을 새로 열면 접힌다');
  /* 그림을 그리는 길의 줄들 (통합 검토에서 하나씩 망가뜨려도 시험이 모르고 지나간 것들). 브라우저 없이 글자만 보므로 '그 줄이 그 자리에 있는가'까지만 지킨다 */
  // 그리지 못하면(false · 오류) 그 자리에서 막대 그림으로: 작은 그림과 큰 그림 모두
  ok(/if \(!ok\) figFail\(cv\);/.test(fn('function figPaint(')) && /if \(!ok\) figFail\(cv\);/.test(fn('function figLive(')) && /artBad\.add\(artKey\(id, lv\)\); cv\.outerHTML = poseSVG\(/.test(fn('function figFail(')), '그리지 못한 그림은 작은 그림 · 큰 그림 모두 figFail로 (막대 그림으로 바꾸고 그 운동은 다시 청하지 않음)');
  // 작은 그림은 화면에 올린 뒤 figScan이 맡아 보일 때 그린다(끝 자세 t = 1). 흔한 실수 그림은 data-bad의 번호로
  ok(/if \(!cv\.classList\.contains\('live'\)\) figWatch\(cv\);/.test(fn('function figScan(')) && /if \(within\(0\)\) return figPaint\(cv\);/.test(fn('function figWatch(')) && /kind: 'thumb', dark: figDark\(cv\), bad \}, 1\);/.test(fn('function figPaint(')), '작은 그림: figScan → figWatch → figPaint, 끝 자세(t = 1)로');
  ok(/figQ\.splice\(i, 1\); figPaint\(cv\);/.test(fn('function figDrain(')) && /if \(!seen && one\)/.test(fn('function figDrain(')), '기다리는 작은 그림: 화면 안에 들어온 것은 그 프레임에 모두, 화면 밖의 것은 한 프레임에 한 장');
  // 좌우 운동의 두 번째 쪽: 운동 화면은 P.side, 익히기 화면은 그 화면에 적어 둔 쪽(data-side)
  ok(/const side = play && P \? P\.side : L && L\.dataset\.side \? 1 : 0;/.test(fn('function animate(')) && /\$\{lrnView\(h\.id, P\.lv, P\.side\)\}/.test(fn('function playLearn(')) && /\$\{side \? ' data-side="1"' : ''\}/.test(fn('function lrnView(')), '두 번째 쪽의 그림: 운동 중 단계별 보기도 그쪽으로 뒤집힘');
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
  ok(/@media \(max-height:559px\)\{\s*\.cam\{max-height:250px\}\s*#pBig b\{font-size:56px\}\s*\}/.test(css), '낮은 화면의 카메라 화면은 250px까지 (그 위에 얹는 것들이 서로 겹치지 않는 높이)');
  // 카메라를 켠 작은 배치(그림이 카메라 구석에): 첫 화면 안에서 줄어들 것이 없으므로 높이에 가두지 않는다 (가두면 높이 560~630px쯤에서 카메라 화면·버튼이 남은 시간 위로 겹쳤다)
  const inset = (css.match(/@media \(max-height:764px\),\(min-width:381px\) and \(max-height:779px\),\(min-width:400px\) and \(max-height:806px\)\{([\s\S]*?)\n\}/) || [])[1] || '';
  ok(/\.stage\.camon #pPose\{display:block;position:absolute;/.test(inset) && /\.fold\.oncam\{max-height:none\}\.fold\.oncam>\.stage\{flex:none\}/.test(inset), '카메라를 켠 작은 배치에서는 첫 화면에 가두지 않음 (모자라면 차례로 쌓아 스크롤)');
  ok(/@media \(max-width:374px\),\(max-height:568px\)\{\.camz #pBig\{padding:2px 12px\}\}/.test(css) && /\.cbtn\{position:relative\}\.cbtn::after\{content:"";position:absolute;inset:-2px 0\}/.test(css) && /\.cbtn\{[^}]*min-height:40px/.test(css), '낮은 카메라 화면: 큰 숫자 칸이 안내 줄에 닿지 않게 여백을 줄임 · 카메라 버튼(40px)의 누를 자리는 44px');
  ok(/\.pcap\.tp span>u,\.pcap\.half span>i\{visibility:hidden\}/.test(css) && /<i>\$\{n\} <b>\$\{v\}초<\/b><\/i><u aria-hidden="true">\$\{n\}<\/u>/.test(app) && !/\.pcap\.half span b\{display:none\}/.test(css), '템포 칸: 절반 속도로 초를 감춰도 칸의 폭이 그대로 (준비 → 운동에서 줄이 바뀌지 않음)');
  // 흐름을 막거나 그림을 틀리게 만드는 줄들 (재확인에서 하나씩 망가뜨려도 시험이 모르고 지나간 것)
  ok(/renderTop\(\); syncInert\(\); figScan\(\);/.test(fn('function route(')), '화면을 다시 그릴 때마다 syncInert (시트를 닫은 뒤 밑의 앱이 꺼진 채로 남지 않음)');
  ok(/\$\('#sheet'\)\.hidden = true; \$\('#sheetBody'\)\.innerHTML = '';/.test(fn('function startSession(')), '운동을 시작하면 열려 있던 시트(루틴 · 운동 안내)를 닫음');
  ok(/P\.phase = 'work'; P\.left = P\.total = h\.sec; P\.at = 0;/.test(fn('function advance(')), '세트가 시작될 때 그림의 시계를 0으로 (버티기의 들어가는 움직임 · 반복 수가 처음부터)');
  ok(/figLive\(el, t, quiet \|\| flip \|\| stay \? 0 : Math\.floor\(ms \/ per\), side, null, quiet\)/.test(fn('function animate(')), '번갈아 하는 동작(고관절 와이퍼 · 데드버그 · 한 발 브릿지): 그림에 몇 바퀴째인지(k)를 넘겨 홀수 바퀴에 반대쪽');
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
  ok(/tp = SC\.figTp\(ex\.id, ex\.lv\)/.test(an) && /const stay = work && SC\.figStays\(ex\.id, ex\.lv\), held = stay && SC\.holdAt\(ms, tp\);/.test(an) && /quiet \|\| held \? \[1, 2\] : cycle\(ms, tp\)/.test(an) && !/SC\.TP0/.test(code), '화면: 그림의 박자는 SC.figTp, 버티기의 운동 중에는 끝 자세에 머묾(SC.figStays · SC.holdAt). 준비·세트 사이·익히기 화면은 지금처럼 되풀이');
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
  const { isNew, newMoves, doneCount, moveKey } = SC;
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
  g = SC.gate({ ...on, rep: false, fb: { ...fbOk, lead: true } }); ok(!g.go && g.why === 'idle' && g.msg === '', "움직임을 보는 시간 운동의 세트 첫머리(lead): 첫 움직임이 보일 때까지는 가지 않는다. 그때의 '좋아요'는 알릴 말이 아니다");
  g = SC.gate({ ...on, rep: false, fb: { ...fbOk, lead: false } }); ok(g.go, '첫 움직임이 보인 뒤에는 간다');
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
  // 인정 시간
  ok(SC.setCredit({ rep: false, sec: 30, cs: 30 }) === 30 && SC.setCredit({ rep: false, sec: 30, cs: 12 }) === 12 && SC.setCredit({ rep: false, sec: 30, cs: 45 }) === 30 && SC.setCredit({ rep: false, sec: 30, cs: 0 }) === 0 && SC.setCredit({ rep: false, sec: 30 }) === 0, '세트의 인정 시간(시간 세트): 인정된 초, 세트 시간을 넘지 않음');
  ok(SC.setCredit({ rep: true, sec: 45, reps: 6, target: 6 }) === 45 && SC.setCredit({ rep: true, sec: 45, reps: 3, target: 6 }) === 22.5 && SC.setCredit({ rep: true, sec: 45, reps: 9, target: 6 }) === 45 && SC.setCredit({ rep: true, sec: 45, reps: 0, target: 6 }) === 0, '세트의 인정 시간(반복 세트): 세트 시간 × 인정된 반복 ÷ 목표, 목표를 채우면 전부, 넘겨도 세트 시간까지');
  ok(SC.setCredit({ rep: true, sec: 45, reps: 3, target: 0, cs: 7 }) === 7, '목표가 없는 반복 운동은 시간 세트처럼');
  { const holes = [{ id: 'plank', sets: 2, sec: 30, d: 0, v: SC.setCredit({ rep: false, sec: 30, cs: 30 }) * 2 }, { id: 'bridge', sets: 1, sec: 45, d: 0, v: SC.setCredit({ rep: true, sec: 45, reps: 6, target: 6 }) }];
    ok(SC.camRate(holes) === 1 && SC.camRate([{ ...holes[0], v: 999 }]) === 1 && SC.camRate([{ ...holes[0], v: 0 }, holes[1]]) < 0.5, '다 인정된 운동의 인정 비율은 1, 무엇을 넣어도 1을 넘지 않는다'); }
  // 마지막 세트의 안내
  ok(SC.repHintAt(6) === 2 && SC.repHintAt(3) === 2 && SC.repHintAt(2) === 1 && SC.repHintAt(1) === 1 && SC.hintHead(2) === '두 번 남았어요' && SC.hintHead(1) === '한 번 남았어요' && SC.hintHead() === '10초 남았어요' && !/\d/.test(SC.hintHead(1) + SC.hintHead(2)), "마지막 세트의 안내: 시간 세트는 '10초 남았어요', 카메라가 이끄는 반복 세트는 '두 번 남았어요'(목표가 2회 이하면 '한 번') — 숫자 없이 한글로");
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

// 32) v7.1 소리로 세기: 세트 동안 말할 것의 시간표 (SC.cueOf · SC.cueWords · SC.cueTick · SC.cueOn). 시간표는 세트 시계 위에 놓인다: 그림 · 템포 칩과 같은 시계
{
  const C = SC.CUE, list = (o, to) => SC.cueWords(o, -1, to == null ? o.sec * 1000 : to), txt = ws => ws.map(w => w.text).join('|');
  // 한글 수
  ok([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 20, 21, 34, 99].map(SC.numKo).join() === '하나,둘,셋,넷,다섯,여섯,일곱,여덟,아홉,열,열하나,열둘,스물,스물하나,서른넷,아흔아홉', '세는 말: 하나 · 둘 · … · 열하나 · 스물 · 서른넷');
  ok([2, 3, 4, 5, 10, 11, 12, 14, 15, 20, 21, 22].map(SC.ordKo).join() === '두 번째,세 번째,네 번째,다섯 번째,열 번째,열한 번째,열두 번째,열네 번째,열다섯 번째,스무 번째,스물한 번째,스물두 번째', '차례: 두 번째 · 세 번째 · … · 열한 번째 · 스무 번째');
  ok([1, 2, 3, 4, 5, 6, 10, 11, 20].map(SC.repWord).join() === '한 번,두 번,세 번,네 번,다섯 번,여섯 번,열 번,열한 번,스무 번', '카메라가 인정한 횟수: 한 번 · 두 번 · … (세는 말 둘 · 셋과 헷갈리지 않게 번을 붙인다)');
  ok([5, 10, 15, 20, 25, 30, 45, 60, 75].map(SC.sinoKo).join() === '오,십,십오,이십,이십오,삼십,사십오,육십,칠십오', '초: 오 · 십 · 십오 · … · 칠십오');
  ok([0, -1, 100, 1.5, NaN, '2', null].every(n => SC.numKo(n) === '' && SC.ordKo(n) === '' && SC.repWord(n) === '' && SC.sinoKo(n) === ''), '수가 아니거나 1~99 밖이면 빈 말 (엉뚱한 말을 하지 않는다)');
  ok(SC.sayMs('둘', 1.1) < 450 && SC.sayMs('올리기', 1.1) < 800 && SC.sayMs('두 번째, 올리기', 1.1) > SC.sayMs('올리기', 1.1) + 500 && SC.sayMs('둘', 1) > SC.sayMs('둘', 1.1) && SC.sayMs('', 1) > 0, `말하는 데 걸리는 시간의 어림: 둘 ${SC.sayMs('둘', 1.1)}ms · 올리기 ${SC.sayMs('올리기', 1.1)}ms · 두 번째, 올리기 ${SC.sayMs('두 번째, 올리기', 1.1)}ms`);
  // 템포 칩과 같은 셈 (app.js updTempo): 그 순간 칩이 보여 주는 구간 이름
  const chip = (tp, mv, ms) => { const [a, b, c, d] = tp, T = a + b + c + d, lead = d * 0.75, u = (ms / 1000) % T, e1 = lead + a, e2 = e1 + b, e3 = e2 + c; return u < lead ? (d >= 1 ? '멈춤' : mv[0]) : u < e1 ? mv[0] : u < e2 ? '멈춤' : u < e3 ? mv[1] : d >= 1 ? '멈춤' : mv[0]; };
  // 모든 템포 운동 × 난이도 × 세트 시간(15~75초)
  const bad = { open: [], hangul: [], order: [], gap: [], name: [], count: [], go: [], ord: [], last: [], rn: [], end: [], frames: [], split: [], lost: [], cnt: [] };
  const note = (k, id, lv, sec, m) => { if (bad[k].length < 3) bad[k].push(`${id}@${lv} ${sec}초 ${m}`); };
  let sets = 0, words = 0, more = 0; const shapes = new Set();
  for (const id in EX) for (const lv of SC.LEVEL_KEYS) {
    const x = SC.exAt(id, lv); if (!x.tp) continue;
    shapes.add(JSON.stringify(x.tp) + x.mv.join() + x.per);
    for (let sec = 15; sec <= 75; sec += 5) {
      const o = SC.cueOf(id, lv, sec), ws = list(o), [a, b, c, d] = o.tp.map(v => v * 1000), T = a + b + c + d, L = d * 0.75, per = o.per, end = sec * 1000;
      const startOf = r => Math.floor((r - 1) / per) * T + L + ((r - 1) % per ? a + b : 0), goOf = r => ((r - 1) % per ? c : a);
      sets++; words += ws.length;
      if (!(ws.length && ws[0].open && ws[0].at === 0 && /^시작/.test(ws[0].text) && ws.filter(w => w.open).length === 1)) note('open', id, lv, sec, ws[0] && ws[0].text);
      for (const w of ws) if (!/^[가-힣]+( [가-힣]+)*(, [가-힣]+( [가-힣]+)*)?$/.test(w.text)) note('hangul', id, lv, sec, w.text);
      for (let i = 1; i < ws.length; i++) {
        if (!(ws[i].at > ws[i - 1].at)) note('order', id, lv, sec, ws[i].text);
        if (ws[i].at - ws[i - 1].at < SC.sayMs(ws[i - 1].text, C.RATE) - (i === 1 ? 200 : 0)) note('gap', id, lv, sec, `${ws[i - 1].text} → ${ws[i].text} ${Math.round(ws[i].at - ws[i - 1].at)}ms`);
      }
      // 구간 이름은 그 구간이 시작되는 때에, 칩과 같은 이름으로. 세는 말은 그 구간 안에서, 뒤로 0.4초 넘게 남을 때만
      let ph = null;
      for (const w of ws) {
        if (w.count) { if (!ph || w.at !== ph.at + (w.count - 1) * 1000 || chip(o.tp, o.mv, w.at + 1) !== ph.name || chip(o.tp, o.mv, w.at + C.KEEP - 1) !== ph.name) note('count', id, lv, sec, `${w.text}@${w.at}`); continue; }
        if (w.open && !w.go) continue;
        const at = w.go ? startOf(w.r) : w.at; ph = { at, name: w.name };
        if (chip(o.tp, o.mv, at + 1) !== w.name) note('name', id, lv, sec, `${w.text}@${w.at} 칩 ${chip(o.tp, o.mv, at + 1)}`);
        if (w.go && !w.open && !(w.at <= at && (w.lead ? w.at >= at - w.lead - 1 && w.at + w.lead - at <= 600 : w.at === at))) note('go', id, lv, sec, `${w.text}@${w.at} 시작 ${at}`);
      }
      // 차례: 첫 반복은 '시작'이 대신하고, 그 뒤로 두 번째 · 세 번째 … 마지막. 부르는 마지막 반복은 목표 횟수이거나, 세트 시간이 남으면 한 번 더
      const gos = ws.filter(w => w.go), m = gos.length, n = SC.repsIn(id, lv, sec), room = end - startOf(n + 1) >= goOf(n + 1) + C.PART;
      if (!(gos.every((w, i) => w.r === i + 1) && m === (room ? n + 1 : n))) note('ord', id, lv, sec, `부른 반복 ${m} · 목표 ${n} · 남는 시간 ${end - startOf(n + 1)}`);
      if (m > n) more++;
      gos.forEach((w, i) => { const lab = !i ? (w.open ? '시작, ' : '') : (i === m - 1 ? '마지막' : SC.ordKo(i + 1)) + ', '; if (w.text !== lab + w.name) note('last', id, lv, sec, w.text); });
      // 화면의 횟수 표시(그림 아래 '3/6')와 같은 번호
      for (const w of gos) if (w.r <= n && Math.min(n, Math.floor(startOf(w.r) / T * per + 1e-9) + 1) !== w.r) note('rn', id, lv, sec, w.text);
      if (ws.some(w => !w.open && w.at > end - C.KEEP)) note('end', id, lv, sec, '');
      // 부르는 반복의 구간 이름은 빠지지 않는다 (시작 자세의 '멈춤'과 세는 말만 차례에 자리를 내준다)
      for (let r = 1; r <= m; r++) { const k = Math.floor((r - 1) / per), s0 = k * T + L, second = (r - 1) % per === 1;
        const need = per === 2 ? (second ? [[s0 + a + b, c, o.mv[1]]] : [[s0, a, o.mv[0]], [s0 + a, b, '멈춤']]) : [[s0, a, o.mv[0]], [s0 + a, b, '멈춤'], [s0 + a + b, c, o.mv[1]]];
        for (const [at, dur, name] of need) {
          if (at > end - C.KEEP) continue;
          const has = ws.some(w => w.name === name && (w.go ? startOf(w.r) : w.at) === at);
          if (!has && (dur >= C.NAME || at === startOf(r))) note('lost', id, lv, sec, `${r}번째 ${name}@${at}`);
          for (let j = 1; has && dur - j * 1000 >= C.KEEP && at + j * 1000 <= end - C.KEEP; j++) if (!ws.some(w => w.count === j + 1 && w.at === at + j * 1000)) { const t = at + j * 1000; if (!ws.some(w => w.go && w.lead && w.at - 500 <= t && t <= w.at + SC.sayMs(w.text, C.RATE))) note('cnt', id, lv, sec, `${name} ${j + 1}`); } // 빠진 세는 말의 자리는 차례를 말하는 중이다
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
  ok(!bad.order.length && !bad.gap.length, '말이 겹치지 않는다: 시각 순서대로, 앞의 말이 끝날 시간(어림) 뒤에 ' + bad.order.concat(bad.gap).join(' / '));
  ok(!bad.name.length, '구간 이름은 그 구간이 시작되는 때에, 템포 칩과 같은 이름 ' + bad.name.join(' / '));
  ok(!bad.count.length, '세는 말(둘 · 셋 …)은 그 구간 안에서 1초마다, 뒤로 0.4초 넘게 남을 때만 (구간이 끝난 뒤에 세지 않는다) ' + bad.count.join(' / '));
  ok(!bad.go.length, '반복을 시작하는 말은 그 구간이 시작되기 전에 말하기 시작하고, 구간 이름은 구간이 바뀌는 때(0.6초 안)에 들린다 ' + bad.go.join(' / '));
  ok(!bad.ord.length && more > 100 && more < sets, `부르는 반복: 목표 횟수(화면의 'N회'), 세트 시간이 남아 그림이 한 번 더 가면(가는 구간 + 1초가 들어가면) 그 반복까지 — ${more}세트가 한 번 더 ` + bad.ord.join(' / '));
  ok(!bad.last.length, "차례: '시작, 올리기' → '두 번째, 올리기' → … → '마지막, 올리기' " + bad.last.join(' / '));
  ok(!bad.rn.length, "차례는 화면의 횟수 표시('3/6')와 같은 번호 " + bad.rn.join(' / '));
  ok(!bad.end.length, '세트가 끝나기 직전(0.4초)에는 말하지 않는다 ' + bad.end.join(' / '));
  ok(!bad.lost.length && !bad.cnt.length, "부르는 반복의 구간 이름은 빠지지 않고, 세는 말은 차례를 말할 자리와 겹칠 때만 빠진다 " + bad.lost.concat(bad.cnt).join(' / '));
  ok(!bad.frames.length && !bad.split.length, '프레임마다 물어도, 아무 데서나 나눠 물어도 같은 말이 한 번씩 ' + bad.frames.concat(bad.split).join(' / '));
  // 눈으로 읽는 시간표 (대표 모양)
  const head = (id, lv, sec, to) => txt(list(SC.cueOf(id, lv, sec), to));
  ok(head('bridge', 'normal', 45, 15000) === '시작, 올리기|둘|멈춤|둘|내리기|둘|셋|두 번째, 올리기|둘|멈춤|둘|내리기|둘|셋|세 번째, 올리기', '브릿지 보통(2-2-3): ' + head('bridge', 'normal', 45, 9000));
  ok(/마지막, 올리기\|둘\|멈춤\|둘\|내리기\|둘\|셋$/.test(head('bridge', 'normal', 45)) && (head('bridge', 'normal', 45).match(/올리기/g) || []).length === 6 && SC.repsIn('bridge', 'normal', 45) === 6, '브릿지 보통 45초: 여섯 번, 마지막은 "마지막, 올리기 … 내리기, 둘, 셋"');
  ok(head('bridge', 'easy', 40, 9000) === '시작|올리기|멈춤|내리기|두 번째, 올리기|멈춤|내리기|세 번째, 올리기', '이지(그림의 박자 1.1초씩): ' + head('bridge', 'easy', 40, 9000));
  ok(head('breath9090', 'hard', 55, 14000) === '시작, 내쉬기|둘|셋|넷|다섯|여섯|일곱|멈춤|둘|셋|마시기|둘|셋|넷', '벽 호흡 하드(7-3-4): ' + head('breath9090', 'hard', 55, 14000));
  ok(head('catCow', 'normal', 40, 9000) === '시작|가슴 열기|둘|셋|등 말기|둘|셋|멈춤' && !/셋\|멈춤\|등 말기/.test(head('catCow', 'normal', 40)), '캣카우 보통(3-0.5-3-2): 0.5초 구간은 말하지 않는다 → ' + head('catCow', 'normal', 40, 9000));
  ok(head('hip9090', 'normal', 45, 12000) === '시작|넘기기|둘|셋|멈춤|두 번째, 넘기기|둘|셋|멈춤|세 번째, 넘기기' && list(SC.cueOf('hip9090', 'normal', 45)).filter(w => w.go).length === SC.repsIn('hip9090', 'normal', 45), '90/90 전환(한 바퀴에 두 번): 넘길 때마다 차례 → ' + head('hip9090', 'normal', 45, 12000));
  ok(head('reverseCrunch', 'easy', 40, 8000) === '시작, 올리기|내리기|둘|두 번째, 올리기|내리기|둘|세 번째, 올리기' && head('splitSquat', 'easy', 40, 9000) === '시작, 내려가기|둘|셋|올라오기|두 번째, 내려가기|둘|셋|올라오기' && head('rockback', 'easy', 40, 9000) === '시작, 뒤로|둘|멈춤|둘|돌아오기|두 번째, 뒤로|둘|멈춤|둘|돌아오기', '초가 딱 떨어지지 않는 템포(1-0.3-2.7-0 · 3-0.3-1.5-0.2 · 1.5-2-1.2-0.3)');
  { const o = SC.cueOf('bridge', 'hard', 50), ws = list(o), g = ws.filter(w => w.go);
    ok(SC.repsIn('bridge', 'hard', 50) === 5 && g.length === 6 && g[4].text === '다섯 번째, 올리기' && g[5].text === '마지막, 올리기' && ws[ws.length - 1].at <= 49600, `세트 시간이 남는 세트(브릿지 하드 50초 · 목표 5회 · 7.5초 남음): 그림이 가는 여섯 번째까지 부르고 '마지막'은 거기에 → …${txt(ws.slice(-7))}`); }
  // 세트 시계가 서 있으면 세기도 서 있다가 그 자리에서 이어진다
  { const o = SC.cueOf('bridge', 'normal', 45), out = []; let at = -1;
    for (let f = 0; f < 60 * 80 && at < 45000; f++) { const stop = f >= 200 && f < 800, t2 = stop ? at : at + 1000 / 60; if (stop && SC.cueWords(o, at, t2).length) out.push('!'); out.push(...SC.cueWords(o, at, t2)); at = t2; }
    ok(JSON.stringify(out) === JSON.stringify(list(o)) && SC.cueWords(o, 5000, 5000).length === 0 && SC.cueWords(o, 5000, 4000).length === 0, '세트 시계가 10초 서 있어도(일시정지 · 단계별 보기 · 인정되지 않는 버티기): 그동안 아무 말도 없고, 다시 가면 빠진 말 없이 이어진다'); }
  // 카메라가 이끄는 반복 세트: 차례 없이 메트로놈으로, 세트 시간이 지나도 이어진다
  { const o = SC.cueOf('bridge', 'normal', 45, true), ws = SC.cueWords(o, -1, 90000), T = 7500;
    const cyc = k => ws.filter(w => w.at > k * T + 100 && w.at <= (k + 1) * T + 100).map(w => Math.round(w.at - k * T) + w.text).join('|');
    ok(o.metro && txt(SC.cueWords(o, -1, 15000)) === '시작, 올리기|둘|멈춤|둘|내리기|둘|셋|올리기|둘|멈춤|둘|내리기|둘|셋' && !ws.some(w => /번째|마지막/.test(w.text)), '카메라가 이끄는 반복 세트: 차례를 붙이지 않는다 (세지도 않은 것을 부르지 않는다) → ' + txt(SC.cueWords(o, -1, 8000)));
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
  { const o = SC.cueOf('bridge', 'normal', 45), ws = list(o), low = ws.find(w => w.text === '내리기'), c2 = ws.find(w => w.count === 2 && w.of === low.of), c3 = ws.find(w => w.count === 3 && w.of === low.of), go2 = ws.find(w => w.r === 2 && w.go);
    ok(SC.cueText(c2, low.of) === '둘' && SC.cueText(c2, null) === '내리기' && SC.cueText(c2, 123) === '내리기' && SC.cueText(low, null) === '내리기' && SC.cueText(go2, null) === '두 번째, 올리기' && SC.cueText(null, 1) === '', "세는 말 자리: 그 구간의 이름을 들려준 뒤면 수('둘'), 못 들려줬으면 수 대신 이름('내리기')");
    ok(SC.cueCatch(low, null, low.of + 300, low.of + 3000) === '내리기' && SC.cueCatch(low, low.of, low.of + 300, low.of + 3000) === '' && SC.cueCatch(low, null, low.of + 2100, low.of + 3000) === '' && SC.cueCatch(low, null, low.of + 2000, low.of + 3000) === '내리기' && SC.cueCatch(low, null, low.of + 300, null) === '내리기', '따라잡기: 이름을 못 들려준 구간은 바로 들려준다. 다음 구간 이름까지 1초가 안 남았으면 그것을 기다린다');
    ok(SC.cueCatch(go2, null, go2.at + 10, go2.of + 2000) === '' && SC.cueCatch(go2, null, go2.of, go2.of + 2000) === '올리기' && SC.cueCatch(null, null, 0, null) === '' && SC.cueCatch(c3, low.of, c3.at, c3.at + 1500) === '' && SC.cueCatch(c3, null, c3.at, c3.at + 1500) === '내리기', '따라잡기: 아직 시작되지 않은 구간(차례를 미리 말하는 중)은 기다린다. 차례 없이 이름만 들려준다');
    ok(ws.every(w => w.open && !w.go ? w.of == null : w.of != null && w.name && (w.count ? w.at === w.of + (w.count - 1) * 1000 : w.at <= w.of)), '시간표의 말마다 그 말이 속한 구간(시작 시각 · 이름)이 적혀 있다'); }
  // 세트를 여는 말: 운동 소개가 끝나기를 기다리느라 늦게 말하게 되면 그때의 구간 이름으로
  { const o = SC.cueOf('bridge', 'normal', 45), t = at => SC.cueOpenAt(o, at).text, h = SC.cueOf('plank', 'normal', 30), e = SC.cueOf('bridge', 'easy', 40);
    ok(t(0) === '시작, 올리기' && t(250) === '시작, 올리기' && SC.cueOpenAt(o, 0).of === 375 && t(1200) === '시작, 올리기' && t(1700) === '시작' && t(2400) === '시작, 멈춤' && SC.cueOpenAt(o, 2400).of === 2375 && t(3700) === '시작' && t(4500) === '시작, 내리기', `여는 말을 늦게 말할 때(브릿지 보통): 1.2초 '${t(1200)}' · 1.7초 '${t(1700)}'(올리기가 0.8초도 안 남음) · 2.4초 '${t(2400)}' · 4.5초 '${t(4500)}'`);
    ok(SC.cueOpenAt(h, 0).text === '시작, 삼십 초 버티기' && SC.cueOpenAt(h, 2500).text === '시작, 삼십 초 버티기' && SC.cueOpenAt(h, 3500).text === '시작' && SC.cueOpenAt(h, 0).of === null && SC.cueOpenAt(e, 0).text === '시작' && SC.cueOpenAt(e, 500).text === '시작' && SC.cueOpenAt(e, 1000).text === '시작, 올리기' && SC.cueOpenAt({ tp: null, sec: 0 }, 0).text === '', '여는 말: 버티기는 3초까지 그대로, 그림이 쉬고 시작하는 템포(이지)는 첫 구간이 시작된 뒤에만 이름을 붙인다'); }
  const on = (phase, paused, left) => SC.cueOn({ phase, paused, left });
  ok(on('work', false, 30) && on('rest', false, 3) && on('switch', false, 2) && on('prep', false, 3) && on('prep', false, SC.T.PREP) && !on('prep', false, SC.T.PREP + 1) && !on('prep', false, SC.T.PREP_FIRST) && !on('work', true, 30) && !on('rest', true, 3) && !on('rate', false, 3) && !on('done', false, 0), '말하지 않는 때: 멈춰 있을 때(일시정지 · 단계별 보기) · 체감을 고를 때 · 끝난 뒤 · 새 동작을 익히는 시간');
}

// 33) v7.1 말하기(app.js의 Voice): 안내와 세기, 우선순위 둘. 브라우저 없이, app.js에서 그 부분만 떼어 가짜 말하기 · 가짜 시계로 돌린다
{
  const app = require('fs').readFileSync(D + '/app.js', 'utf8'), a = app.indexOf('const Voice = (() => {'), b = app.indexOf('\n})();', a);
  ok(a > 0 && b > a, 'app.js에 Voice가 있다');
  // 가짜 시계와 타이머
  const mk = (o = {}) => {
    let now = 1000, seq = 0; const timers = [], log = [], S = { voice: o.voice !== false };
    const st = (fn, ms) => { const id = ++seq; timers.push({ id, at: now + Math.max(0, ms || 0), fn }); return id; }, ct = id => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); };
    const run = ms => { const end = now + ms; for (;;) { timers.sort((x, y) => x.at - y.at || x.id - y.id); const t = timers[0]; if (!t || t.at > end) break; timers.shift(); now = t.at; t.fn(); } now = end; };
    // 가짜 말하기: 말마다 길이(dur)가 있고 줄을 선다. events = 끝났다는 신호를 주는가
    let q = [], cur = null;
    const dur = u => (o.dur ? o.dur(u.text) : 200 + 150 * u.text.replace(/[^가-힣]/g, '').length) / (u.rate || 1);
    const next = () => { if (cur || !q.length) return; cur = q.shift(); const u = cur; u.e.start = now; st(() => { if (cur !== u) return; u.e.end = now; cur = null; if (o.events !== false && u.onend) u.onend({}); next(); }, dur(u)); };
    const synth = { speak(u) { if (o.throws) throw new Error('x'); u.e = { t: now, text: u.text, rate: u.rate, lang: u.lang, voice: u.voice && u.voice.name, start: null, end: null }; log.push(u.e); q.push(u); next(); },
      cancel() { log.push({ t: now, cancel: true }); const was = cur; q = []; if (cur) { cur.e.cut = true; cur = null; if (o.events !== false && was.onerror) was.onerror({ error: 'interrupted' }); } },
      resume() {}, getVoices: () => o.voices || [], addEventListener() {} };
    const win = { speechSynthesis: o.none ? undefined : synth, SpeechSynthesisUtterance: o.none ? undefined : function (t) { this.text = t; this.rate = 1; } };
    const V = new Function('S', 'SC', 'window', 'performance', 'setTimeout', 'clearTimeout', 'SpeechSynthesisUtterance', app.slice(a, b + 6) + '\nreturn Voice;')(S, SC, win, { now: () => now }, st, ct, win.SpeechSynthesisUtterance);
    V.init();
    return { V, S, run, log, said: () => log.filter(e => !e.cancel).map(e => e.text), cancels: () => log.filter(e => e.cancel).length, at: text => { const e = log.find(x => x.text === text); return e ? e.start - 1000 : null; }, now: () => now - 1000 };
  };
  // 안내는 비어 있으면 그 자리에서 바로 말한다 (누르는 동작 안에서 말하기가 열린다)
  { const m = mk(); m.V.say('운동 시작'); ok(m.log.length === 1 && m.log[0].t === 1000 && m.log[0].lang === 'ko-KR' && m.log[0].rate === 1 && m.cancels() === 0, '안내: 비어 있으면 미루지 않고 그 자리에서 말한다 (cancel 없이, ko-KR, 보통 속도)'); }
  // 세는 말: 속도 1.1, 안내가 말하는 중이면 버린다(나중에도 말하지 않는다 · 안내를 끊지 않는다)
  { const m = mk(); m.V.say('휴식. 다음 이 세트'); m.run(300); const r1 = m.V.count('삼'), r2 = m.V.count('이'); m.run(5000); const r3 = m.V.count('일'); m.run(1000);
    ok(r1 === false && r2 === false && r3 === true && String(m.said()) === '휴식. 다음 이 세트,일' && m.cancels() === 0 && m.log[1].rate === SC.CUE.RATE, '세는 말은 안내가 말하는 중이면 버린다: 쌓아 두었다가 뒤늦게 말하지 않고, 안내를 끊지 않는다(cancel 0번)'); }
  // 말을 함수로 주면 실제로 말하게 된 때에 정한다 (기다리다 늦어진 '시작'에 그때의 구간 이름을 붙이려고). 빈 글자면 말하지 않는다
  { const m = mk({ dur: t => (/소개/.test(t) ? 1500 : 300) }); let n = 0; m.V.say('두 번째, 글루트 브릿지 소개'); m.run(500); m.V.say(() => '시작 ' + m.now(), 1.1, 2500); m.V.count('삼'); m.run(3000); m.V.say(() => { n++; return ''; }); const r = m.V.count('둘'); m.run(500);
    ok(m.cancels() === 0 && !m.log[0].cut && m.said()[1] === '시작 1500' && n === 1 && r === true && String(m.said().slice(2)) === '둘', `운동 소개가 2.5초 안에 끝나면 끊지 않고 그 뒤에 말한다 (${m.said()[1]}ms), 말은 그때 정한다`); }
  { const m = mk({ dur: t => (/소개/.test(t) ? 9000 : 300) }); m.V.say('삼십 분 보통 루틴 시작. 첫 번째, 글루트 브릿지 소개'); m.run(500); m.V.say(() => '시작', 1.1, 2500); m.run(4000); ok(m.cancels() === 1 && m.log[0].cut && m.at('시작') >= 3250 && m.at('시작') <= 3300, '그보다 길게 남았으면 2.5초 뒤에 끊고 말한다'); }
  // 세는 말이 말하는 중에 안내가 오면: 끊지 않고 그 말이 끝나자마자
  { const m = mk(); m.V.count('올리기'); m.run(100); m.V.say('휴식'); const queued = m.log.length; m.run(2000);
    ok(queued === 1 && String(m.said()) === '올리기,휴식' && m.cancels() === 0 && m.at('휴식') >= 500 && m.at('휴식') <= 800, `안내가 오면 말하던 세는 말은 끝까지 하고(cancel 없이) 바로 안내: ${m.at('휴식')}ms 뒤`); }
  // 안내가 안내를 끊는다: cancel 한 번, 그 뒤 0.25초는 말하지 않는다
  { const m = mk(); m.V.say('첫 번째, 글루트 브릿지. 여섯 회'); m.run(1000); m.V.say('시작'); const n = m.said().length; m.run(2000);
    ok(n === 1 && m.cancels() === 1 && String(m.said()) === '첫 번째, 글루트 브릿지. 여섯 회,시작' && m.log[0].cut && m.at('시작') >= 1250 && m.at('시작') <= 1300, `새 안내는 말하던 안내를 끊는다(지금까지처럼). cancel 바로 뒤에는 말하지 않고 0.25초 뒤에: ${m.at('시작')}ms`); }
  { const m = mk(); m.V.say('가'); m.run(100); m.V.say('나'); m.V.say('다'); m.V.count('둘'); m.run(3000); ok(String(m.said()) === '가,다' && m.cancels() === 1, '기다리는 안내는 하나뿐: 새것이 앞의 것을 대신하고, 그동안의 세는 말은 버려진다'); }
  // 잠깐 기다려 주는 안내(grace): 말하던 안내가 그 안에 끝나면 끊지 않고 이어서, 안 끝나면 그때 끊는다
  { const m = mk({ dur: t => (t === '인식됐어요' ? 900 : t === '긴 소개' ? 5000 : 300) }); m.V.say('인식됐어요'); m.run(700); m.V.say('삼', 1.1, 400); m.run(2000);
    const m2 = mk({ dur: t => (t === '인식됐어요' ? 900 : t === '긴 소개' ? 5000 : 300) }); m2.V.say('긴 소개'); m2.run(700); m2.V.say('삼', 1.1, 400); m2.run(2000);
    ok(m.cancels() === 0 && String(m.said()) === '인식됐어요,삼' && m.at('삼') >= 800 && m.at('삼') <= 950 && !m.log[0].cut && m2.cancels() === 1 && m2.log[0].cut && m2.at('삼') >= 700 + 400 + 250 && m2.at('삼') <= 700 + 400 + 300, `곧 끝날 안내는 끝까지 듣고(끊지 않음) ${m.at('삼')}ms에, 길게 남은 안내는 0.4초 뒤에 끊고 ${m2.at('삼')}ms에`); }
  // 세는 말끼리: 앞의 말이 0.3초 안에 끝나면 이어서, 아니면 버린다. 이미 0.3초 넘게 늦은 말은 버린다
  { const m = mk({ dur: t => (t === '긴말' ? 800 : 300) }); m.V.count('둘'); m.run(150); const r = m.V.count('셋'); m.run(1000);
    ok(r === true && String(m.said()) === '둘,셋' && m.at('셋') >= 250 && m.at('셋') <= 300, `앞의 세는 말이 곧 끝나면(0.3초 안) 그 뒤에 이어서 말한다: ${m.at('셋')}ms`); }
  { const m = mk({ dur: t => (t === '긴말' ? 800 : 300) }); m.V.count('긴말'); m.run(100); m.V.count('셋'); m.run(2000); ok(String(m.said()) === '긴말' && m.cancels() === 0, '앞의 세는 말이 0.3초 넘게 더 걸리면 버린다 (늦게 말하지 않는다 · 끊지도 않는다)'); }
  { const m = mk(); const r1 = m.V.count('둘', 301), r2 = m.V.count('셋', 299); m.run(1000); ok(r1 === false && r2 === true && String(m.said()) === '셋', '0.3초 넘게 늦은 세는 말은 버린다'); }
  { const m = mk({ dur: () => 300 }); m.V.count('가'); m.run(50); m.V.count('나'); m.V.count('다'); m.run(1000); ok(String(m.said()) === '가,다', '기다리는 세는 말도 하나뿐 (줄을 세우지 않는다)'); }
  { const m = mk({ dur: () => 600 }); m.V.count('올리기'); m.run(100); const r = m.V.count('한 번', 0, 700); m.run(2000); ok(r && String(m.said()) === '올리기,한 번', '인정된 횟수는 조금 늦어도(0.7초까지) 말한다'); }
  { const d = t => (t === '인식됐어요' ? 900 : t === '긴 운동 소개 문장' ? 5000 : 300);
    const m = mk({ dur: d }); m.V.say('인식됐어요'); m.run(500); const r = m.V.count('삼', 0, 600); m.run(2000);
    const m2 = mk({ dur: d }); m2.V.say('긴 운동 소개 문장'); m2.run(500); const r2 = m2.V.count('삼', 0, 600); m2.run(6000);
    const m3 = mk({ dur: d }); m3.V.say('인식됐어요'); m3.run(500); m3.V.count('삼', 0, 600); m3.V.say('무릎을 세워요'); m3.run(3000);
    ok(r && String(m.said()) === '인식됐어요,삼' && m.cancels() === 0 && !m.log[0].cut && m.at('삼') >= 900 && m.at('삼') <= 960 && r2 && String(m2.said()) === '긴 운동 소개 문장' && m2.cancels() === 0 && !m3.said().includes('삼'), `조금 늦어도 되는 세는 말(인식된 순간의 '삼')은 곧 끝나는 안내 뒤에 이어 말하고(${m.at('삼')}ms), 길게 남은 안내는 끊지 않고 그 말을 버린다`); }
  // 끝났다는 신호가 오지 않는 기기(사파리): 어림한 길이로 '말하는 중'을 센다 → 1초마다의 세는 말이 하나도 빠지지 않고, 안내 뒤에도 다시 센다
  { const m = mk({ events: false }); const got = []; for (const w of ['올리기', '둘', '멈춤', '둘', '내리기', '둘', '셋']) { got.push(m.V.count(w)); m.run(1000); }
    ok(got.every(Boolean) && m.said().length === 7 && m.log.every((e, i) => e.start === 1000 + i * 1000), '끝 신호가 없어도 1초마다의 세는 말이 모두 제때 나간다');
    m.V.say('십 초 남았어요'); m.run(200); const d = m.V.count('둘'); m.run(SC.sayMs('십 초 남았어요', 1) * 1.3 + 700); const e = m.V.count('셋'); m.run(500);
    ok(d === false && e === true && m.cancels() === 0, '끝 신호가 없어도 안내가 끝났을 만큼(어림의 1.3배 + 0.7초) 지나면 다시 센다'); }
  { const m = mk({ events: false, dur: () => 5000 }); m.V.count('둘'); m.run(1000); m.V.count('셋'); m.run(100); ok(m.said().length === 2 && m.cancels() === 0, '어림보다 길게 말하는 목소리여도 끊지 않는다 (다음 말은 그 뒤에 이어진다)'); }
  // 멈춤
  { const m = mk(); m.V.say('긴 안내 문장입니다'); m.run(100); m.V.say('다음 안내'); m.V.count('둘'); m.V.stop(); m.run(3000); const n = m.said().length; m.V.count('셋'); m.run(200); m.V.stop(); const t = m.now(); m.V.count('넷'); m.run(100); const n2 = m.said().length; m.run(900);
    ok(n === 1 && m.log[0].cut && n2 === 2 && String(m.said()) === '긴 안내 문장입니다,셋,넷' && m.at('넷') - t >= 250 && m.at('넷') - t <= 300, `멈추면(일시정지 · 나가기 · 가려짐) 하던 말을 끊고 기다리던 안내도 버린다. 그 뒤 0.25초는 말하지 않는다: ${m.at('넷') - t}ms 뒤`); }
  { const m = mk(); m.V.stop(); m.V.stop(); ok(m.cancels() === 0, '한 번도 말하지 않았으면 cancel도 부르지 않는다'); }
  // 꺼짐 · 말하기 기능 없음 · 오류
  { const m = mk({ voice: false }); m.V.say('가'); const r = m.V.count('둘'); m.V.stop(); m.run(1000); ok(m.log.length === 0 && r === false, '음성 안내가 꺼져 있으면 아무것도 하지 않는다'); m.S.voice = true; m.V.say('켰어요'); ok(m.said().length === 1, '켜면 바로 말한다'); }
  { let threw = false, r; try { const m = mk({ none: true }); m.V.say('가'); r = m.V.count('둘'); m.V.stop(); m.run(1000); } catch (e) { threw = true; } ok(!threw && r === false, '말하기 기능이 없는 브라우저: 아무 일도 없다 (오류 없음)'); }
  { let threw = false, m; try { m = mk({ throws: true }); m.V.say('가'); m.V.count('둘'); m.run(5000); m.V.count('셋'); m.V.stop(); } catch (e) { threw = true; } ok(!threw, 'speak가 오류를 내도 밖으로 새지 않는다'); }
  // 목소리: 한국어가 목록에 있으면 그것으로(ko-KR · ko_KR), 없으면 언어만
  { const m = mk({ voices: [{ lang: 'en-US', name: 'E', localService: true }, { lang: 'ko_KR', name: 'K2', localService: false }, { lang: 'ko-KR', name: 'K1', localService: true }] }); m.V.say('가');
    const m2 = mk({ voices: [{ lang: 'en-US', name: 'E' }] }); m2.V.say('가'); const m3 = mk({ voices: [{ lang: 'ko_KR', name: 'K2' }] }); m3.V.count('둘');
    ok(m.log[0].voice === 'K1' && m.log[0].lang === 'ko-KR' && m2.log[0].voice == null && m2.log[0].lang === 'ko-KR' && m3.log[0].voice === 'K2', '한국어 목소리가 있으면 그것으로(기기 안의 것 먼저 · ko_KR도), 없으면 언어(ko-KR)만 정한다'); }
  // 화면이 시간표를 적용하는 자리 (app.js의 글자만 본다)
  const code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''), fn = name => { const i = code.indexOf(name); return code.slice(i, code.indexOf('\nfunction ', i + 10)); };
  const vc = code.slice(code.indexOf('const Voice = (() => {'), code.indexOf('\n})();', code.indexOf('const Voice = (() => {')));
  ok((vc.match(/\.cancel\(\)/g) || []).length === 1 && /function hush\(\)[\s\S]*?\.cancel\(\)/.test(vc) && !/count\([^)]*\) \{[^}]*hush\(\)/.test(vc.slice(vc.indexOf('count(text'), vc.indexOf('stop()'))), '말을 끊는 곳(cancel)은 hush 한 곳뿐이고, 세는 말은 그것을 부르지 않는다');
  ok(!/speechSynthesis\.(speak|cancel)\(/.test(code.replace(vc, '')) && /const say = text => Voice\.say\(text\);/.test(code) && /function releaseAudio\(\) \{[^\n]*Voice\.stop\(\); \}/.test(code), '화면의 모든 말은 Voice를 거친다 (speechSynthesis를 직접 부르는 곳이 없다)');
  ok(/for \(let k = SC\.creditDue\(P\.at, P\.total, P\.left\); k > 0 && P\.phase === 'work'; k--\) creditSec\(\);\s*cueFrame\(\);/.test(code) && /while \(c\.q\.length && c\.q\[0\]\.at <= at\)/.test(fn('function cueFrame(')) && /const w = c\.q\.shift\(\), t = SC\.cueText\(w, c\.heard\);/.test(fn('function cueFrame(')) && /Voice\.count\(t, at - w\.at\)/.test(fn('function cueFrame(')) && /SC\.cueCatch\(c\.ph, c\.heard, at, nx \? nx\.at : null\)/.test(fn('function cueFrame(')), '화면: 프레임마다 세트 시계(P.at)를 돌린 바로 뒤에 그 시계가 지나간 말을 한다 (그림 · 템포 칩과 같은 시계)');
  ok(/SC\.cueWords\(c\.o, c\.upto, c\.upto \+ 10000\)/.test(fn('function cueFrame(')) && /SC\.cueOf\(cur\(\)\.id, P\.lv, cur\(\)\.sec, P\.gk === 'reps'\)/.test(fn('function cueOpen(')) && /SC\.cueOpenAt\(c\.o, P\.at\)/.test(fn('function cueOpen(')) && /\}, SC\.CUE\.RATE, 4000\);/.test(fn('function cueOpen(')) && /cueOpen\(\);/.test(fn('function advance(')), "화면: 시간표는 SC.cueOf · SC.cueWords 그대로, 세트를 여는 말('시작…')은 세트가 시작될 때 안내처럼 꼭 말한다");
  ok(/if \(P\.left > 0\) \{ if \(P\.phase === 'work'\) cueSec\(\); else if \(cueOk\(\)\) Voice\.count\(SC\.cueTick\(P\.phase, P\.left\)\); \}/.test(fn('function tick(')) && /hintNext\(\);\s*cueSec\(\);/.test(fn('function creditSec(')) && /SC\.cueWords\(c\.o, el - 1000, el\)/.test(fn('function cueSec(')), "화면: 버티기의 남은 시간과 준비 · 휴식의 '삼, 이, 일'은 남은 시간이 1초 줄 때 (화면의 숫자 · 끝 3초 소리와 같은 눈금)");
  ok(/if \(gk === 'reps'\) cueRep\(P\.cr\);/.test(code) && !/say\(String\(/.test(code) && /SC\.repWord\(n\)/.test(fn('function cueRep(')), '화면: 카메라가 이끄는 반복 세트에서 부르는 수는 인정된 횟수(P.cr), 인정된 순간에');
  ok(!/(?:say|count)\((['`])(?:(?!\1).)*\d(?:(?!\1).)*\1/.test(code.replace(/\$\{[^}]*\}/g, '')), '화면이 직접 적은 말에는 숫자가 없다 (한글로 적는다)');
  ok(/if \(P\.paused\) \{ Voice\.stop\(\);/.test(fn('function togglePause(')) && /Voice\.stop\(\);/.test(fn('function playLearn(')) && /if \(document\.hidden\) \{[^}]*Voice\.stop\(\);/.test(code) && /addEventListener\('pagehide', \(\) => Voice\.stop\(\)\)/.test(code) && (code.match(/togglePause\(\)/g) || []).length === 3, '화면: 일시정지 · 단계별 보기 · 화면이 가려질 때 말을 멈춘다');
  ok(/<span id="pCount"><\/span><button class="vbtn" id="voiceBtn"><\/button><\/div>/.test(code) && !/P\.camMode \? '[^']*voiceBtn/.test(code) && /case 'voiceBtn': S\.voice = !S\.voice; save\(\); updVoice\(\);[^\n]*if \(S\.voice\) say\('음성 안내를 켰어요'\); else Voice\.stop\(\);/.test(code), '화면: 음성 안내 켬 · 끔 버튼은 카메라 없이도 운동 화면 맨 윗줄에 있다 (스위치는 하나: S.voice)');
}
process.exit(fail ? 1 : 0);

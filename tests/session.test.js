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
    ok(distinct === 480 && new Set(cases.map(c => JSON.stringify(c))).size < 100 && cases2.filter(c => c.history.length).length > 300 && print({}, cases2) === was2 && print({ mode: 'full' }, cases2) === was2, `일반 모드 = v6.1과 같은 결과, 서로 다른 입력 ${distinct}가지로도 (스트레칭 상한을 75초로 되돌렸을 때): ` + print({}, cases2));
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
  // v7.2: 홈 카드와 루틴 시트가 같은 한 줄 버튼(learnBtn)을 쓴다 — 새 동작 수 + 더 걸리는 시간(분·초). 새 동작이 없으면 나오지 않는다
  ok(/const learnBtn = \(pl, from\) => \(!pl\.extra \? '' : `<button class="xtra" data-learn="0" data-from="\$\{from\}"><b>새 동작 \$\{pl\.fresh\.length\}개 미리 익히기<\/b><span>운동이 \$\{SC\.durText\(pl\.extra\)\}쯤 길어져요<\/span>/.test(app) && /\$\{learnBtn\(pl, 'home'\)\}/.test(app) && /\$\{learnBtn\(pl, 'routine'\)\}/.test(app), "홈 카드와 루틴 시트에 미리 익히기 한 줄: 새 동작 수와 운동이 길어지는 시간('운동이 2분 5초쯤 길어져요')");
  /* 화면이 엔진·기록의 규칙을 그대로 쓰는가 (검토에서 이 줄들을 하나씩 망가뜨려도 시험이 모르고 지나갔다). 규칙 자체는 session.js의 순수 함수로 옮겨 state.test.js에서 시험하고,
     여기서는 app.js가 그 함수를 그 자리에서 부르는지만 본다 */
  const fn = (name, end) => { const a = code.indexOf(name); return a < 0 ? '' : code.slice(a, code.indexOf(end || '\n}', a)); };
  ok(/const r = SC\.recommend\(SC\.recInput\(S, m, today\(\)\)\);/.test(fn('function rec(')) && /JSON\.stringify\(S\.profile\)/.test(fn('function rec(')), '추천: SC.recInput(S, 분, 오늘)을 그대로 넘긴다 (동작 구성·난이도·출생 연도가 빠지지 않는다)');
  ok(/const keepPrefs = \(\) => SC\.prefsOf\(S\);/.test(code) && /Object\.assign\(demo\(\), SC\.prefsOf\(r\.state\)\)/.test(fn('function parse(')) && (code.match(/Object\.assign\(fresh\(\), keepPrefs\(\)\)/g) || []).length === 2, "이어 가는 설정은 SC.prefsOf 한 목록: 내 기록으로 시작 · 운동 기록 지우기 · 저장된 예시 기록 다시 만들기");
  const mg = fn('function mergeExt(');
  ok(/prefs = SC\.prefsOf\(S\)/.test(mg) && /prefs\.mode = SC\.pick3\(synced\.p\.mode, S\.mode, E\.mode\)/.test(mg) && /tip = SC\.pick3\(synced\.p\.tip, S\.tip, E\.tip\)/.test(mg) && /if \(tip\) S\.tip = tip; else delete S\.tip;/.test(mg) && /p: \{ mode: S\.mode, tip: S\.tip \}/.test(code), '두 탭 합치기: 설정은 같은 목록, 동작 구성과 알림은 이 탭에서 바꿨을 때만 이 탭 것');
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
    ok(/P\.at = SC\.figSync\(\(P\.at \|\| 0\) \+ dt, \(P\.total - P\.left\) \* 1000\);/.test(an) && !/P\.at < base/.test(an), '화면: 운동 중 그림의 시계는 SC.figSync로 맞춤'); }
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
  const res = fn('function renderResult('), sv = fn('function statsView(');
  ok(/const adj = SC\.adjustText\(seenAdj\(\)\.map\(\(\[id, a, b\]\) => \[xName\(id, e\.lv\), a, b\]\)\);/.test(res) && !/×|배율|LVMUL/.test(res), '결과 화면: 달라진 시간은 SC.adjustText의 한 문장으로(적을 동작은 seenAdj가 고른다), 배율(×)은 적지 않음');
  ok(!/배율|>×\$\{/.test(sv) && /동작별 시간 조절 되돌리기<small class="st">쉬움·힘듦으로 바뀐 시간을 처음으로 돌려요<\/small>/.test(sv) && /id="resetProg">되돌리기</.test(sv), "기록 탭: 표에 시간 배율 칸이 없고, 설정은 '동작별 시간 조절 되돌리기'");
}
// 43) 화면의 차례 (v7.2). 브라우저 없이 app.js의 글자만 본다: 무엇이 어느 화면의 어디에 있는가
{
  const app = require('fs').readFileSync(D + '/app.js', 'utf8'), code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const fn = (name, end) => { const i = code.indexOf(name); return i < 0 ? '' : code.slice(i, code.indexOf(end || '\n}', i)); };
  const inOrder = (src, list) => list.every((x, i) => src.indexOf(x) >= 0 && (!i || src.indexOf(x) > src.indexOf(list[i - 1])));
  // 홈: 인사 → 수평계 한 줄 → 시간 · 난이도 → 한 번 보는 알림 → 루틴 카드(제목 · 칩 하나 · 그림 줄 · 미리 익히기 · 카메라 코치 · 자세히 · 시작) → 나머지
  const hv = fn('function homeView(');
  ok(inOrder(hv, ['class="hello"', '${levelRow()}', '오늘 몇 분 할까요?', '${timeSeg(S.min)}', '${lvPick()}', '${homeNote()}', '<div class="rec${pl.extra ? \' lrn\' : \'\'}">', '${recChip(r)}', 'class="strip"', "${learnBtn(pl, 'home')}", "${camSwitch('camQuick', !!pl.extra)}", 'data-routine>자세히</button>${startBtn()}', '${nextCard()}', '${weekCard()}']), '홈의 차례: 인사 → 수평계 한 줄 → 시간 · 난이도 → 알림 자리 → 루틴 카드 → 나머지');
  ok(!/mixBar|whyd|이렇게 짠 이유|class="gs"|다음 체크|checkcta/.test(hv), '홈 카드에는 비율 막대 · 이렇게 짠 이유가 없고, 세 가지 점수와 다음 체크는 기록 탭으로');
  const lr = fn('function levelRow(');
  ok(/level\(c, true\)/.test(lr) && /return due \? `<button class="hero lvrow" data-check>\$\{body\}<\/button>` : `<a class="hero lvrow" href="#stats">/.test(lr) && /1분 주간 체크로 시작/.test(lr) && /const homeNote = \(\) => /.test(code), '수평계 한 줄: 체크할 때면 주간 체크를 열고 아니면 기록 탭으로 (첫 체크의 입구도 이 줄)');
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
  const sim = ({ level = 'easy', mode = 'simple', minutes = 10, days = 84, sched = () => true, rate = () => -1, pick, at = {} }) => {
    const s = Object.assign(SC.fresh(), { level, mode }), ev = []; let k = 0, open = false;
    const ask = (d, day) => { const o = SC.levelUp(s, day); if (!o) { open = false; return; } if (!open) ev.push([d + 1, s.level + '/' + s.mode, o.kind + ':' + o.to, o]); open = true; if (pick === 'yes') { SC.takeUp(s, o); open = false; } else if (pick === 'no') { SC.keepUp(s, day); open = false; } };
    for (let d = 0; d < days; d++) {
      const day = SC.shift(D0, d); if (at[d]) at[d](s, day);
      ask(d, day);
      if (!sched(d)) continue;
      const r = SC.recommend(SC.recInput(s, minutes, day)), res = r.steps.map((h, i) => { const x = rate(h, i, k, d); return x === 'skip' ? { d: 2, form: null, reps: null, skip: true } : { d: x, form: null, reps: null }; });
      res.forEach((x, i) => { s.prog[r.steps[i].id] = SC.nextProg(s.prog[r.steps[i].id], x.d, x.skip); });
      s.history.push(SC.makeEntry(day, r, res, r.est, Date.parse(day + 'T08:00:00') + r.est * 1000, false)); k++;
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
  { const s = Object.assign(SC.fresh(), { level: 'easy', prog: { bridge: 1.6, hipFlexor: 1.6, hipIR: 1.33, plank: 1.21 }, up: '2026-01-01' });
    SC.takeUp(s, { kind: 'level', to: 'normal', ids: ['bridge', 'hipFlexor', 'hipIR'] });
    ok(s.level === 'normal' && s.mode === 'simple' && JSON.stringify(s.prog) === '{"plank":1.21}' && s.up === '', '올리기: 난이도를 바꾸고 그 동작들의 시간 조절만 처음으로 (다른 동작은 그대로)');
    SC.takeUp(s, { kind: 'mode', to: 'full', ids: ['plank'] });
    ok(s.mode === 'full' && s.level === 'normal' && JSON.stringify(s.prog) === '{}', '넓히기: 동작 구성을 일반으로');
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
  ok(sim({ rate: () => 0 }).days.length === 0, '모두 적당(쉬움 없음): 시간 조절이 그대로라 권하지 않음');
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
  // 창의 끝: 넷째 운동일이 꼭 14일 전이면 센다, 15일 전이면 세지 않는다. 운동 다섯 번(배율은 상한)을 날짜만 달리해서
  { const mk = offs => { const s = Object.assign(SC.fresh(), { level: 'easy', mode: 'simple' }), t = SC.shift(D0, 30); for (const o of offs) { const day = SC.shift(t, -o), r = SC.recommend(SC.recInput(s, 10, day)); r.steps.forEach(h => { s.prog[h.id] = SC.nextProg(s.prog[h.id], -1); }); s.history.push(SC.makeEntry(day, r, r.steps.map(() => ({ d: -1, form: null, reps: null })), r.est, 1, false)); } return [s, t]; };
    const [a, ta] = mk([17, 14, 10, 7, 3]), [b, tb] = mk([18, 15, 10, 7, 3]), [c, tc] = mk([14, 14, 13, 12, 11]); // c: 운동한 날은 나흘(하루에 두 번)
    ok(SC.levelUp(a, ta) !== null && SC.levelUp(b, tb) === null && Object.values(c.prog).every(v => v === 1.6) && SC.levelUp(c, tc) !== null && SC.levelUp(c, SC.shift(tc, 1)) === null, '운동한 날 세기: 오늘과 그 앞 14일(넷째 운동일이 14일 전이면 권하고 15일 전이면 권하지 않는다)'); }
  // 절반: 최근에 한 동작의 꼭 절반이 상한이면 권한다(5분 = 두 가지 가운데 하나). 그보다 적으면 권하지 않는다
  { const s5 = sim({ minutes: 5, days: 20 }).s, t5 = SC.shift(D0, 20), ids = SC.levelUp(s5, t5).ids, half = JSON.parse(JSON.stringify(s5)), none = JSON.parse(JSON.stringify(s5));
    half.prog[ids[0]] = 1.46; none.prog[ids[0]] = 1.46; none.prog[ids[1]] = 1.46;
    ok(ids.length === 2 && SC.levelUp(half, t5) !== null && SC.levelUp(none, t5) === null, '두 가지 가운데 하나만 상한(꼭 절반)이어도 권한다 · 하나도 아니면 권하지 않는다'); }
  // 견주는 동작은 그 사이(오늘과 그 앞 14일)에 한 것만: 20일 전에 30분(다섯 가지)을 한 번 하고 그 뒤로 5분(두 가지)만 한 사람 — 두 가지가 상한이면 권한다
  { const s = Object.assign(SC.fresh(), { level: 'easy', mode: 'simple' }), t = SC.shift(D0, 20);
    for (let d = 0; d < 20; d++) { const day = SC.shift(D0, d), r = SC.recommend(SC.recInput(s, d ? 5 : 30, day)); r.steps.forEach(h => { s.prog[h.id] = SC.nextProg(s.prog[h.id], -1); }); s.history.push(SC.makeEntry(day, r, r.steps.map(() => ({ d: -1, form: null, reps: null })), r.est, 1, false)); }
    const o = SC.levelUp(s, t), low = Object.keys(s.prog).filter(id => s.prog[id] < 1.6);
    ok(!!o && o.ids.length === 2 && low.length === 3 && o.ids.every(id => s.prog[id] === 1.6) && !o.ids.some(id => low.includes(id)), '그 사이에 한 동작(두 가지)만 본다: 20일 전에 한 번 한 세 가지(×1.1)는 견주지도, 돌려놓지도 않는다'); }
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
  ok(inOrder(sv, ['<h2>정렬 지수 추세</h2>', '<div class="gw sco">', 'data-check>주간 체크하기</button>', '다음 체크 ${md(SC.shift(c.date, 7))}', '${tourCard()}', '<div class="nums">', '<h2>최근 운동</h2>', "${stFold('more')}", '<h2>최근 4주</h2>', "<details class=\"card libd std\" ${stFold('det')}><summary><h2>자세한 기록</h2></summary>", '<h3>목적별 비중 · 이번 주</h3>', '<h3>단련 부위 · 이번 주 vs 지난주</h3>', '<h3>자세 점수 추세</h3>', '<h3>동작별 기록</h3>', '</div></details>\n  <section class="card"><h2>설정</h2>', '기록과 영상은 이 기기에만 남아요', '${libSection()}']),
    '기록 탭의 차례: 정렬 지수 추세(세 가지 점수 · 다음 체크) → 바로 투어 → 숫자 셋 → 최근 운동(더 보기) → 최근 4주 → 접힌 자세한 기록(넷) → 설정 → 맺음말 → 도감');
  ok(/rounds\.slice\(0, 3\)\.map\(round\)/.test(sv) && /rounds\.length > 3 \? `<details class="fold2" \$\{stFold\('more'\)\}><summary><span class="c">더 보기<\/span>/.test(sv) && /GKEYS\.map\(g => `<div><span>\$\{GOALS\[g\]\}<\/span><i><em class="\$\{g\}" style="width:\$\{sc\[g\] \|\| 0\}%"><\/em><\/i><b>\$\{sc\[g\] \?\? '–'\}<\/b><\/div>`\)/.test(sv), "최근 운동은 세 줄 + '더 보기', 정렬 지수 카드에 가장 최근 체크의 세 가지 점수");
  ok(/used = Object\.keys\(REGIONS\)\.filter\(r => Math\.round\(\(wk\[r\] \|\| 0\) \/ 60\) \|\| Math\.round\(\(prev\[r\] \|\| 0\) \/ 60\)\)/.test(sv) && /\$\{used\.map\(r => /.test(sv) && !/Object\.keys\(REGIONS\)\.map/.test(sv), '단련 부위: 두 주 모두 0분인 부위는 줄을 만들지 않음');
  const set = sv.slice(sv.indexOf('<h2>설정</h2>')), keep = set.slice(0, set.indexOf('<details')), mng = set.slice(set.indexOf('<details'), set.indexOf('</details>'));
  ok(inOrder(keep, ['동작 구성', '출생 연도', '성별', '다음 운동 일정·알림', 'id="swSound"', 'id="swVoice"', 'id="swCam"']) && !/backupOut|resetProg|id="wipe"|tourReset|오프라인 사용/.test(keep), '설정에 남는 줄: 동작 구성 · 출생 연도 · 성별 · 일정·알림 · 비프음 · 음성 안내 · 카메라 코치 (카메라 스위치는 세 곳 그대로: V6 7절)');
  ok(/<details class="fold2 mng" \$\{stFold\('mng', hasLost\(\) \|\| saveBad\)\}><summary>기록 관리 · 백업 · 지우기<\/summary>/.test(mng) && inOrder(mng, ['오프라인 사용', 'id="backupOut"', 'id="backupIn"', 'id="lostOut"', 'id="resetProg"', 'id="wipe"', 'id="tourReset"']), "접힌 '기록 관리 · 백업 · 지우기': 오프라인 사용 · 기록 백업 · 시간 조절 되돌리기 · 운동 기록 지우기 · 바로 투어 처음부터 (읽지 못한 기록이 있거나 저장이 안 되면 펼친 채)");
  ok(/let stOpen = \{\};/.test(code) && /const stFold = \(k, force\) => `data-st="\$\{k\}"\$\{stOpen\[k\] \|\| force \? ' open' : ''\}`;/.test(code) && /if \(v\.dataset\.r !== r\) stOpen = \{\};/.test(fn('function route(')) && /if \(d && d\.dataset && d\.dataset\.st\) stOpen\[d\.dataset\.st\] = d\.open;/.test(code), '접힌 줄은 details/summary: 탭을 새로 열면 접혀 있고, 같은 탭에서 다시 그릴 때는 펼친 그대로');
  // 홈의 알림 자리: 한 번에 하나 (동작 구성 알림이 먼저), 올리기 · 그대로
  ok(/const homeNote = \(\) => tipNote\(\) \|\| upNote\(\);/.test(code) && /const o = SC\.levelUp\(S, today\(\)\); if \(!o\) return '';/.test(fn('const upNote = ', '\n')) && /id="upYes">\$\{t\.yes\}<\/button><button class="btn ghost" id="upNo">\$\{t\.no\}<\/button>/.test(code), '홈의 알림 자리: 동작 구성 알림이 없을 때 쉬워졌어요 알림 (SC.levelUp · SC.upText)');
  ok(/case 'upYes': \{[^}]*const o = SC\.levelUp\(S, today\(\)\);[\s\S]{0,80}SC\.takeUp\(S, o\); save\(\); recCache = null;/.test(code) && /case 'upNo': SC\.keepUp\(S, today\(\)\); save\(\); route\(\);/.test(code) && /if \(SC\.backToSimple\(S, d\.mode\)\) SC\.keepUp\(S, today\(\)\);/.test(code), '올리기는 SC.takeUp, 그대로는 SC.keepUp으로 저장. 설정에서 하드 · 일반 → 단순으로 직접 돌아오면(SC.backToSimple) 4주 동안 묻지 않음');
  // 백업: 공유 시트 → 내려받기 링크, 둘 다 하지는 않는다. 결과 화면의 한 줄
  const sf = fn('async function sendFile('), xb = fn('async function exportBackup(');
  ok(/navigator\.canShare && navigator\.share && navigator\.canShare\(\{ files: \[file\] \}\)/.test(sf) && /try \{ await navigator\.share\(\{ files: \[file\] \}\); return 'shared'; \}/.test(sf) && /if \(e && e\.name === 'AbortError'\) return 'cancel';/.test(sf) && /return \(await saveFile\(name, text, type\)\) \? 'saved' : 'fail';/.test(sf), '내보내기: 공유할 수 있으면 공유 시트(닫으면 cancel), 아니면 내려받기 링크');
  ok(/if \(S\.demo\) return 'none';/.test(xb) && /data: \{ \.\.\.S, bk: now \}/.test(xb) && /if \(how === 'shared' \|\| how === 'saved'\) \{ S\.bk = now; save\(\); \}/.test(xb) && /case 'backupOut': case 'bkNow': \{/.test(code), '백업을 내보냈을 때만 그때를 적는다(파일에도 같은 값). 설정의 버튼과 결과의 한 줄이 같은 길');
  ok(/const b = SC\.backupDue\(S, Date\.now\(\), didWork\); return b \? `<button class="bkn" id="bkNow">\$\{SC\.backupText\(b\)\} · <u>내보내기<\/u><\/button>` : '';/.test(fn('const resultNote = ', '\n')), '결과 화면의 한 줄: SC.backupDue가 알릴 때만, 줄 전체가 내보내기 버튼');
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
    // 운동을 끝낼 때(finish) 적어 두는 것: [동작, 운동 전 배율, 운동 후 배율] 이 순서로 — 뒤집히면 문장이 거꾸로 나온다(운동 화면 쪽이라 돌려 보지 않고 그 줄만 본다)
    ok(/const before = \{ \.\.\.S\.prog \}, changes = \[\];\s+e\.holes\.forEach\(h => \{ S\.prog\[h\.id\] = SC\.nextProg\(S\.prog\[h\.id\], h\.d, h\.skip\); \}\);\s+for \(const id of new Set\(e\.holes\.map\(h => h\.id\)\)\) if \(\(before\[id\] \|\| 1\) !== S\.prog\[id\]\) changes\.push\(\[id, before\[id\] \|\| 1, S\.prog\[id\]\]\);/.test(appSrc), '운동을 끝낼 때 달라진 배율을 [동작, 전, 후]로 적어 둔다');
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
  // 첫 화면에 들어오는지는 브라우저에서 잰다(배포 전 브라우저 확인). 여기서는 그 크기를 만든 규칙이 지워지거나 바뀌지 않았는지만 본다
  ok(/\.today \.rec\.lrn\{padding-top:12px\}/.test(css) && /\.rec \.strip div\{width:96px;padding:6px 6px 8px\}/.test(css) && /\.go2\.stick\{position:sticky;bottom:calc\(-24px - env\(safe-area-inset-bottom,0px\)\);padding:12px 0/.test(css) && /\.rec\.lrn \.strip\{margin-top:8px;padding-bottom:2px\}/.test(css) && /\.rec\.lrn \.go2\{margin-top:10px\}/.test(css),
    '크기를 만든 규칙: 새 동작이 있는 날의 카드 안쪽 여백 12px · 그림 줄의 칸 96px · 시트의 붙어 있는 시작 버튼 여백 12px');
  ok(/const now = d\.open && !shOpen\[d\.dataset\.sh\];\s+shOpen\[d\.dataset\.sh\] = d\.open;\s+if \(now\) try \{ d\.scrollIntoView\(\{ block: 'nearest' \}\); \}/.test(code) && /\.sheet\{scroll-padding-bottom:calc\(96px \+ env\(safe-area-inset-bottom,0px\)\)\}/.test(css), '접힌 줄을 방금 펼쳤을 때만 보이는 자리로 올린다(붙어 있는 시작 버튼만큼은 뺀 자리)');
  // 새 동작이 있는 날의 홈 카드: 미리 익히기 줄만큼 줄인다(카메라 코치의 작은 설명은 그날만 숨기되 스위치의 설명으로는 남는다)
  { // 카메라 코치의 작은 설명: 그날의 홈 카드에서는 눈에 보이지 않게만(.sr) — 스위치의 설명(aria-describedby)으로는 읽혀야 하므로 display:none이 아니다(재검토). app.js의 camSwitch를 그대로 돌린다
    const src = code.slice(code.indexOf('const camSwitch = '), code.indexOf('\n', code.indexOf('const camSwitch = '))), cs = new Function('env', 'with (env) { return (' + src.slice(src.indexOf('=') + 1).replace(/;\s*$/, '') + '); }')({ S: { cam: false } });
    const quiet = cs('camQuick', true), plain = cs('camSheet');
    ok(/<div class="rec\$\{pl\.extra \? ' lrn' : ''\}">/.test(fn('function homeView(')) && /\$\{camSwitch\('camQuick', !!pl\.extra\)\}/.test(fn('function homeView(')) && /<small id="camQuickD" class="sr">켜면 코인도 받아요 · 시작한 뒤엔 못 켜요<\/small>/.test(quiet) && /id="camQuick" aria-checked="false" aria-label="카메라 코치" aria-describedby="camQuickD"/.test(quiet) && /<small id="camSheetD">/.test(plain)
      && /\.sr\{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect\(0 0 0 0\);white-space:nowrap\}/.test(css) && !/\.camset small\{[^}]*display:none/.test(css) && /\.rec\.lrn button\.xtra\{[^}]*min-height:44px\}/.test(css),
      '새 동작이 있는 날(.rec.lrn): 카메라 코치의 작은 설명은 눈에 보이지 않게만 하고(.sr — 스위치의 설명으로 읽힌다) 사이를 좁힘, 미리 익히기 줄은 44px. 루틴 시트의 설명은 그대로 보인다'); }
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
    const xb = async (how, demo) => { const env = { S: { demo: !!demo, history: [], bk: 5 }, saved: 0, save: () => { env.saved++; }, today: () => '2026-12-13', file: null, sendFile: async (n, t) => { env.file = JSON.parse(t); return how; } }; const got = await appFn('async function exportBackup(', env)(); return { got, env }; };
    const x1 = await xb('shared'), x2 = await xb('saved'), x3 = await xb('cancel'), x4 = await xb('fail'), x5 = await xb('shared', true);
    ok(x1.got === 'shared' && x1.env.S.bk > 5 && x1.env.file.data.bk === x1.env.S.bk && x1.env.file.app === 'baro' && x1.env.saved === 1 && x2.env.S.bk > 5 && x2.env.saved === 1 && x3.env.S.bk === 5 && x3.env.saved === 0 && x4.env.S.bk === 5 && x4.env.saved === 0 && x5.got === 'none' && x5.env.file === null,
      '백업한 때: 공유했거나 내려받았을 때만 적고 저장(파일의 값과 같다). 시트를 닫았거나 실패했으면 그대로, 예시 기록은 내보내지 않음');
  });
  // 다른 탭이 저장해서 다시 그릴 때는 저장하지 않는다(app.js의 storage 처리 · save · pullExt를 그 글자 그대로 돌린다).
  //   (재검토: 옛 버전 탭과 새 버전 탭이 둘 다 기록 탭이면 — 기록 탭은 그리면서 투어를 맞추고 저장한다 — 옛 탭은 bk · up을 빼고 쓰고 새 탭은 넣어 쓰며 끝없이 서로 다시 썼다)
  {
    const tabs = [], store = { v: null, writes: 0, getItem: () => store.v, set(who, raw) { store.v = raw; store.writes++; for (const t of tabs) if (t !== who) t.queue.push(raw); } };
    const newTab = () => { const env = { KEY: 'baro.v1', S: null, lastRaw: null, dry: false, newer: false, saveBad: false, extPending: false, recCache: null, P: null, queue: [], renders: 0, dryAt: [], document: { hidden: false }, Golf: {}, tourOpen: () => false, markSynced: () => {}, renderTop: () => {}, mergeExt: () => {},
        parse: raw => SC.readState(JSON.parse(raw), null), window: { addEventListener: (t, f) => { env.onStorage = f; } } };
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
    const r = simple({ minutes: 10 }), asked = [], focused = [];
    const env = { SC, MODES: SC.MODES, okMode: SC.okMode, shOpen: {}, routineTop: 321, opened: null, rec: () => r, planOf: () => ({ fresh: [], changed: [], extra: 0 }), minLabel: m => m + '분', learnBtn: () => '', newTag: () => '', chTag: () => '', poseFig: () => '', xName: id => id, nbsp: t => t, lvPick: () => '', camSwitch: () => '', mixBar: () => '', startBtn: () => '',
      openSheet: (html, top) => { env.opened = { html, top }; }, $: sel => ({ querySelector: q => { asked.push(sel + ' ' + q); return q.includes('"bridge"') ? { focus: o => focused.push(o) } : null; } }) };
    const sheet = appFn('function routineSheet(', env);
    sheet(true, 'bridge'); const a = { top: env.opened.top, asked: asked.slice(), focused: focused.slice() };
    sheet(true, ''); sheet(false); sheet(true, 'nope');
    ok(a.top === 321 && a.asked.join() === '#sheetBody .sitem[data-ex="bridge"]' && a.focused.length === 1 && !!a.focused[0] && a.focused[0].preventScroll === true && focused.length === 1 && /data-ex="bridge" data-back="routine"/.test(env.opened.html), '운동 안내에서 돌아온 루틴 시트: 보던 위치 그대로, 초점은 떠났던 줄(.sitem[data-ex])에 스크롤 없이. 그 줄이 없거나 터치로 돌아오면 그대로');
    ok(/<button class="back" data-routine="\$\{id\}" aria-label="루틴으로">/.test(fn('function exSheet(')) && /if \('routine' in d\) \{ routineSheet\(t\.classList\.contains\('back'\), document\.activeElement === t \? d\.routine : ''\); return; \}/.test(code), "운동 안내의 '루틴' 버튼은 그 동작의 id를 넘긴다(키보드 초점이 그 버튼에 있을 때만 초점을 옮긴다)");
  }
  // (재검토) 좁은 화면 · 움직임 줄이기 · 밝은 화면의 회색 글자
  {
    ok(/(^|\n)\.set>\.btn,\.set \.acts \.btn\{flex:none;white-space:nowrap\}/.test(css) && /@media \(max-width:349px\)\{\.set>\.btn\[data-sure\],\.set \.acts \.btn\[data-sure\]\{flex:0 1 auto;white-space:normal;word-break:keep-all\}\}/.test(css) && /case 'tourReset':\s+if \(t\.dataset\.sure\) \{[^}]*\}\s+else \{ t\.dataset\.sure = '1'; t\.textContent = '한 번 더 누르면 초기화'; \}/.test(code),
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
// 기다리는 시험이 끝나지 않으면(답이 오지 않는 약속을 기다리게 되면) node는 할 일이 없어 0으로 끝난다 → 끝까지 갔는지 확인하고, 아니면 실패로 끝낸다
let finished = false;
process.on('exit', () => { if (!finished) { console.log('FAIL 기다리는 시험이 끝나지 않음(답이 오지 않는 약속을 기다렸다)'); process.exitCode = 1; } });
(async () => { for (const f of later) await f(); finished = true; process.exit(fail ? 1 : 0); })().catch(e => { finished = true; console.log('FAIL 기다리는 시험이 멈춤: ' + ((e && e.stack) || e)); process.exit(1); });

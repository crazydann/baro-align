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
    if (!x.cue || x.reps === EX[id].reps || x.cues.length !== 4 || x.cues[3] !== x.cue) miss.push(id + '/' + lv);
    if (x.tp && (x.tp.length !== 4 || !x.mv || x.tp.reduce((a, b) => a + b, 0) / x.per > (x.mv[0] === '내쉬기' ? 16 : 12))) slow.push(id + '/' + lv); // 호흡은 한 번이 길어도 됨
    if (!JOINTS.every(k => Array.isArray(x.A[k]) && Array.isArray(x.B[k])) || (x.variant && x.name === EX[id].name)) pose.push(id + '/' + lv);
    if (/[{}]|null|undefined|NaN/.test(t) || (x.tp ? !/\d+회/.test(t) : !t.includes(sec + '초'))) text.push(id + '/' + lv + ' ' + t);
  }
  ok(!miss.length, '보통·하드 문구·요령 (빠진 것: ' + miss.join(',') + ')');
  ok(!slow.length, '템포 4구간·한 번에 12초 이하 (어긋난 것: ' + slow.join(',') + ')');
  ok(!pose.length, '변형 자세 관절·이름 (어긋난 것: ' + pose.join(',') + ')');
  ok(!text.length, '반복 안내 문구가 채워짐 (어긋난 것: ' + text.join(' | ') + ')');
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
  ok(SC.repText('bridge', 'hard', 50) === '좌우 번갈아 5회 · 위에서 2초, 4초에 내리기' && SC.repText('plank', 'normal', 45) === '45초 유지' && SC.repText('bridge', 'easy', 40) === EX.bridge.reps, '반복 안내 문구');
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
  ok(POOL.every(id => ['normal', 'hard'].every(l => { const x = SC.exAt(id, l), e = SC.exAt(id, 'easy'); return x.cue && x.reps !== e.reps && (x.variant || (x.tp && x.tp.join() !== (e.tp || []).join()) || SC.holdSec(id, l) > SC.holdSec(id, 'easy')); })), '모든 기본 동작이 보통·하드에서 템포·유지 시간·변형으로 달라짐');
  ok(POOL.filter(id => 'AB'.includes(EX[id].ev.lv)).length >= POOL.length / 2, '근거 등급 A·B가 절반 이상: ' + POOL.map(id => EX[id].ev.lv).join(''));
  ok(SC.MINUTES.every(m => NS[m] < SC.STEPS[m] && NS[m] >= 2) && [2, 3, 5, 7].join() === SC.MINUTES.map(m => NS[m]).join() && NS[60] < POOL.length, '가짓수 5분 2 · 10분 3 · 30분 5 · 60분 7 (일반 3 · 6 · 9 · 18)');
  ok(SC.MODES.simple.name === '단순' && SC.MODES.full.name === '일반' && Object.keys(SC.MODES).length === 2, '동작 구성 두 가지: 단순 · 일반');
}
// 20) 단순 모드의 루틴: 가짓수, 기본 동작에서만, 서로 다른 동작, 짧은 루틴의 동작은 긴 루틴에도, 순서(준비 → 누워서 … 서서 → 마무리), 이유
{
  const POSI = id => SC.POS.indexOf(EX[id].pos), cool = id => (EX[id].role || []).includes('cool');
  for (const [name, a] of [['이력 없음', {}], ['이력 있음', { history: h2 }], ['배율·체크', { ...cases['배율·체크'] }]]) {
    const R = SC.MINUTES.map(m => simple({ ...a, minutes: m, level: 'normal' }));
    ok(R.every((r, i) => r.steps.length === NS[SC.MINUTES[i]] && new Set(idsOf(r)).size === r.steps.length && idsOf(r).every(id => POOL.includes(id)) && r.mode === 'simple' && r.min === SC.MINUTES[i]), `단순 ${name}: ${R.map(r => r.steps.length).join(' · ')}가지, 모두 기본 동작, 겹치지 않음`);
    ok(R.every((r, i) => i === 0 || idsOf(R[i - 1]).every(id => idsOf(r).includes(id))), `단순 ${name}: 5분 ⊂ 10분 ⊂ 30분 ⊂ 60분`);
    ok(R.every(r => { const ids = idsOf(r), k = ids.findIndex(cool), mid = ids.slice(1, k < 1 ? ids.length : k).map(POSI); return mid.every((v, i) => i === 0 || v >= mid[i - 1]) && (k < 0 || ids.slice(k).every(id => cool(id) || k === ids.length - 1)); }), `단순 ${name}: 본운동은 누워서 → 서서 순서, 마무리 동작은 끝에`);
    ok(R.every(r => /단순 구성/.test(r.reasons[0]) && /설정에서 '일반'/.test(r.reasons[0]) && r.reasons.length >= 2 && r.reasons.every(x => !/undefined|NaN|null/.test(x))), `단순 ${name}: 이유 첫 줄 = 단순 구성임과 바꾸는 곳 / ${R[2].reasons.length}줄`);
    ok(R.every(r => SC.GOALS[r.focus] && SC.GOALS[r.top] && r.rest === 10 && r.level === 'normal' && r.steps.every(h => Object.keys(h).join() === 'id,sets,sec')), `단순 ${name}: 루틴의 모양은 일반과 같다 (+ mode)`);
  }
  const first = SC.MINUTES.map(m => idsOf(simple({ minutes: m })).join());
  ok(first.join(' | ') === 'bridge,hipFlexor | catCow,bridge,hipFlexor | catCow,bridge,hipIR,wallSit,hipFlexor | ppt,bridge,hipIR,openBook,catCow,wallSit,hipFlexor', '첫 주의 묶음: ' + first.join(' | '));
  ok(/첫 주/.test(simple({ minutes: 30 }).reasons[1]) && simple({ minutes: 5 }).reasons.every(x => !/누워서 → 서서/.test(x)), '첫 주 이유, 2가지뿐인 5분에는 순서 설명을 붙이지 않음');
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
// 22) 주가 바뀔 때: 5·10분은 한 가지, 30·60분은 두 가지까지만 바뀐다. 여러 사용자 × 12주, 실제로 하는 시간뿐 아니라 네 가지 시간 모두에서.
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
  const cap = [1, 1, 2, 2], runs = {};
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
  ok(off(u5, tgt50) <= 0.05 && off(u30, tgt50) <= 0.03 && off(u60, tgt50) <= 0.04 && off(u10, SC.TARGET) <= 0.05, `12주 실제 비중: 5분 매일 ${pc(u5)} · 30분 주 3회 ${pc(u30)} · 60분 매일 ${pc(u60)} (목표 35/35/30) · 10분 주 5회 ${pc(u10)} (목표 40/35/25)`);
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
  const KEYS = ['id', 'lv', 'gender', 'kind', 'marks', 'ghost', 'step', 'bad', 'side', 'dark'];
  const specs = [...app.matchAll(/PoseArt\.paint\(\s*\w+\s*,\s*\{([^}]*)\}/g)].map(m => m[1].split(',').map(x => x.split(':')[0].trim()).filter(Boolean));
  const thumb = specs.filter(k => !k.includes('side')), live = specs.filter(k => k.includes('side'));
  ok(specs.length >= 2 && specs.every(k => k.every(x => KEYS.includes(x)) && ['id', 'lv', 'gender', 'kind', 'dark'].every(x => k.includes(x))), 'paint의 spec 키: ' + specs.map(k => k.join(',')).join(' / '));
  ok(thumb.length >= 1 && live.length >= 1 && live.every(k => k.includes('marks')) && /kind: 'thumb'/.test(app) && /kind: 'live'/.test(app), "작은 그림은 kind 'thumb', 큰 그림은 kind 'live' + marks + side");
  // 자세 익히기(5.3): 큰 그림은 고른 단계(step)를, 작은 그림은 흔한 실수(bad)를 넘길 수 있고, 익히기 자료는 guide에서 받는다
  ok(live.every(k => k.includes('step')) && thumb.every(k => k.includes('bad')) && used.includes('guide'), '단계별 보기: 큰 그림에 step, 흔한 실수 그림에 bad, 자료는 PoseArt.guide');
  // '새 동작'을 세는 법과 준비 시간은 session.js 한 곳에만 있다: 화면은 SC.newMoves · SC.isNew · SC.planned · SC.prepSec를 부르기만 한다
  const code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''); // 주석을 뺀 코드
  ok(['SC.newMoves(', 'SC.isNew(', 'SC.planned(', 'SC.prepSec(', 'SC.guideSteps(', 'SC.introText('].every(x => code.includes(x)) && !/NEW_N|doneCount|PREP_NEW/.test(code), "새 동작 규칙과 준비 시간은 session.js의 것을 부름 (app.js에 따로 세는 코드 없음)");
  ok(/새 동작이 있어 \$\{pl\.extra\}초쯤 더 걸려요/.test(app) && /새 동작 \$\{nw\.length\}개 미리 익히기/.test(app), '루틴 요약에 더 걸리는 시간, 루틴 시트에 미리 익히기 버튼');
  // 도감은 기록 탭 맨 아래(설정 카드와 맺음말 다음)에 접힌 채로 있다
  const sv = app.slice(app.indexOf('function statsView()'), app.indexOf('let draftCheck'));
  ok(sv.indexOf('<h2>설정</h2>') > 0 && sv.indexOf('<h2>설정</h2>') < sv.indexOf('기록과 영상은 이 기기에만 남아요') && sv.indexOf('기록과 영상은 이 기기에만 남아요') < sv.indexOf('${libSection()}') && /\$\{libSection\(\)\}`;\s*\}\s*$/.test(sv.trim()), '도감은 기록 탭의 맨 끝: 설정 → 맺음말 → 도감');
  ok(/<details class="card libd" id="libD"\$\{libOpen \? ' open' : ''\}><summary>/.test(app) && /\$\{libOpen \? libBody\(\) : ''\}/.test(app) && /if \(v\.dataset\.r !== r\) libOpen = false/.test(app), '도감은 details/summary: 접혀 있으면 안쪽을 만들지 않고, 탭을 새로 열면 접힌다');
}
// 26) 새 동작(docs/V7.md 5.3): 그 동작(그 난이도의 변형)을 끝낸 적이 2번 미만이면 새 동작. 세는 법은 여기(session.js) 한 곳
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
  // 루틴의 새 동작: 루틴 순서대로, 같은 동작은 한 번만
  const steps = ['catCow', 'bridge', 'hipIR', 'bridge', 'hipFlexor'].map(id => ({ id, sets: 2, sec: 40 }));
  ok(newMoves([], steps, 'normal').join() === 'catCow,bridge,hipIR,hipFlexor' && newMoves(twice, steps, 'normal').join() === 'catCow,hipIR' && newMoves(twice, steps, 'hard').join() === 'catCow,bridge,hipIR' && newMoves(twice, [], 'normal').length === 0, '루틴의 새 동작: 순서대로 · 같은 동작은 한 번 · 난이도에 따라 (하드면 한 발 브릿지가 다시 새 동작)');
}
// 27) 새 동작의 준비 시간과 계획 시간. 고른 시간 ±3%의 약속은 '익히기 덤을 뺀 루틴 시간'(est)에 대한 것이다:
//     새 동작이 있으면 그 운동마다 준비가 T.PREP_NEW − T.PREP = 10초 길어져 전체(total)는 그만큼 더 걸리고, 화면은 그 초를 따로 알린다
{
  const { T, planned, prepSec, stepCost } = SC, D = T.PREP_NEW - T.PREP;
  ok(T.PREP === 5 && T.PREP_NEW === 15 && prepSec(false) === 5 && prepSec() === 5 && prepSec(true) === 15, '준비 시간: 보통 5초, 새 동작 15초');
  ok([['bridge', 'normal'], ['hipFlexor', 'hard'], ['plank', 'easy']].every(([id, lv]) => stepCost({ id, sets: 3, sec: 40 }, lv, true) - stepCost({ id, sets: 3, sec: 40 }, lv) === D && stepCost({ id, sets: 3, sec: 40 }, lv, false) === stepCost({ id, sets: 3, sec: 40 }, lv)), '운동 하나의 시간: 새 동작이면 준비만 10초 길다 (세트·좌우 전환·휴식·평가는 같다)');
  let worst = 0, over = 0, n = 0;
  for (const mode of ['simple', 'full']) for (const m of SC.MINUTES) for (const lv of SC.LEVEL_KEYS) {
    const r = SC.recommend({ minutes: m, today, level: lv, mode }), p = planned([], r.steps, lv);
    const good = p.est === r.est && Math.abs(p.est - m * 60) <= m * 60 * 0.03 && p.fresh.length === new Set(r.steps.map(h => h.id)).size && p.extra === r.steps.length * D && p.total === p.est + p.extra;
    if (!good) ok(false, `${mode} ${m}분 ${lv}: ${JSON.stringify(p)}`);
    worst = Math.max(worst, Math.abs(p.est - m * 60) / (m * 60)); if (p.total > m * 60 * 1.03) over++; n++;
  }
  ok(worst <= 0.03 && over > 0, `첫 운동(모든 동작이 새 동작) ${n}가지 구성: 루틴 시간(est)은 고른 시간 ±${(worst * 100).toFixed(1)}% 안, 익히기 덤을 더한 전체는 ${over}가지에서 +3%를 넘는다 → 약속은 est에 대한 것이고 덤은 따로 알린다`);
  // 같은 루틴을 한 번 하면 아직 덤이 있고, 두 번 하면 없다
  const r = SC.recommend({ minutes: 30, today, level: 'normal', mode: 'simple' }), done = SC.makeEntry(today, r, r.steps.map(() => ({ d: 0, form: null, reps: null })), r.est, 1, false);
  const p1 = planned([done], r.steps, 'normal'), p2 = planned([done, done], r.steps, 'normal'), ph = planned([done, done], r.steps, 'hard');
  ok(p1.extra === r.steps.length * D && p2.extra === 0 && p2.total === r.est && p2.fresh.length === 0, `30분 단순: 처음과 두 번째는 ${p1.extra}초 더, 세 번째부터는 덤 없음`);
  const vars = r.steps.filter(h => SC.exAt(h.id, 'hard').variant).length;
  ok(ph.fresh.length === vars && ph.extra === vars * D, `보통으로 익힌 루틴을 하드로 바꾸면 변형 동작 ${vars}가지만 다시 새 동작`);
  // 같은 동작이 루틴에 두 번 나오면 준비도 두 번 길다 (새 동작 수는 한 가지)
  const dup = ['bridge', 'catCow', 'bridge'].map(id => ({ id, sets: 1, sec: 30 })), pd = planned([], dup, 'normal');
  ok(pd.fresh.join() === 'bridge,catCow' && pd.extra === 3 * D, '같은 새 동작이 두 번 나오는 루틴: 새 동작 2가지, 긴 준비 3번');
  // 단순 구성으로 한 주: 같은 동작이 이어지므로 첫날·둘째 날만 길고 셋째 날부터는 고른 시간 그대로
  const hist = [], ex = [];
  for (let d = 0; d < 5; d++) { const day = SC.shift('2026-12-14', d), x = SC.recommend({ history: hist, minutes: 10, today: day, level: 'normal', mode: 'simple' }); ex.push(planned(hist, x.steps, 'normal').extra); hist.push(SC.makeEntry(day, x, x.steps.map(() => ({ d: 0, form: null, reps: null })), x.est, d + 1, false)); }
  ok(ex.join() === [30, 30, 0, 0, 0].join(), '단순 10분을 월~금 매일: 익히기 덤 ' + ex.join(' · ') + '초');
}
// 28) 단계별 보기의 자료: 그림 쪽 자료(PoseArt.guide)를 점검하고, 없으면 설명 줄로 단계를 만든다. 운동 소개 음성은 새 동작이면 설명 두 줄
{
  const { guideSteps, stepName, stepAt, introText } = SC, J = JSON.stringify;
  const none = guideSteps(3, null);
  ok(J(none.steps) === J([{ t: 0, cue: 0, i: 0 }, { t: 0.5, cue: 1, i: 1 }, { t: 1, cue: 2, i: 2 }]) && !none.own && none.bad.length === 0, '그림 파일이 없을 때: 설명 줄로 단계 3개(시작 t 0 · 동작 t 0.5 · 끝 t 1), 흔한 실수 없음');
  ok(guideSteps(4, undefined).steps.length === 3 && guideSteps(2, null).steps.map(x => x.cue).join() === '0,1' && guideSteps(0, null).steps.length === 0, '단계는 3개까지, 설명 줄이 적으면 그만큼만');
  const real = { steps: [{ t: 0, cue: 0 }, { t: 0.5, cue: 1 }, { t: 1, cue: 2 }], bad: [{ key: 'arch', text: '허리가 꺾였어요', fix: '갈비뼈를 내려요' }] };
  const g = guideSteps(4, real);
  ok(g.own && J(g.steps) === J(none.steps) && J(g.bad) === J([{ i: 0, text: '허리가 꺾였어요', fix: '갈비뼈를 내려요' }]), '그림 쪽 자료 그대로: 단계 3개 + 흔한 실수(번호 · 글 · 고치는 법)');
  // 모양이 틀린 것은 빼되 그림 쪽 번호(i)는 그대로 둔다: 번호 점·실수 그림을 청할 때 그 번호를 쓴다
  const junk = guideSteps(3, { steps: [{ t: 'x', cue: 0 }, null, { t: 2, cue: 1 }, { t: 0.5, cue: 99 }, { t: 0.5 }, { t: 0.3, cue: 1 }, { t: 1, cue: 2 }, { t: 1, cue: 0 }, { t: 0, cue: 0 }], bad: [null, { text: 5, fix: 'x' }, { text: '', fix: 'x' }, { text: 'a', fix: 'b' }, { text: 'c', fix: 'd' }, { text: 'e', fix: 'f' }] });
  ok(junk.own && J(junk.steps.map(x => x.i)) === '[5,6,7]' && J(junk.bad.map(x => x.i)) === '[3,4]', '이상한 값이 섞인 자료: 쓸 수 있는 것만(단계 3개 · 실수 2개까지), 그림 쪽 번호는 그대로');
  for (const bad of [{}, { steps: 'x', bad: 7 }, { steps: [], bad: [] }, 'x', 5, [], { steps: [{ t: NaN, cue: 0 }] }]) { const o = guideSteps(3, bad); if (o.own || o.steps.length !== 3 || o.bad.length) ok(false, '쓸 단계가 없는 자료 → 설명 줄로: ' + J(bad)); }
  ok(true, '쓸 단계가 없는 자료(빈 목록 · 글자 · 숫자)는 그림 파일이 없을 때와 같다');
  ok([0, 1, 2].map(i => stepName(none.steps, i)).join() === '시작,동작,끝' && stepName([{ t: 0 }, { t: 1 }], 0) + stepName([{ t: 0 }, { t: 1 }], 1) === '시작끝' && stepName([{ t: 0.4 }], 0) === '동작', '단계 이름: 시작 · 동작 · 끝');
  ok([0, 1, 2, 3].map(sg => stepAt(sg, 3)).join() === '0,1,2,1' && [0, 1, 2, 3].map(sg => stepAt(sg, 2)).join() === '0,-1,1,-1' && stepAt(-1, 3) === -1 && stepAt(0, 0) === -1, '움직이는 동안 밝히는 단계: 시작 자세 ① → 가는 중 ② → 끝에서 멈춤 ③ → 돌아오는 중 ②');
  // 음성: 해 본 동작은 지금까지와 같고, 새 동작은 반복·템포 대신 설명의 앞 두 줄
  ok(introText('bridge', 'easy', 40) === '글루트 브릿지. 옆모습으로 준비하세요.' && introText('bridge', 'normal', 45) === '글루트 브릿지. 옆모습으로 준비하세요. 6회, 위에서 2초, 3초에 내리기.', '해 본 동작의 소개: ' + introText('bridge', 'normal', 45));
  const nw = introText('bridge', 'normal', 45, true), cues = SC.exAt('bridge', 'normal').cues;
  ok(nw === `글루트 브릿지. 새 동작이에요. 옆모습으로 준비하세요. ${cues[0]}. ${cues[1]}.` && !nw.includes(cues[2]) && !/6회/.test(nw), '새 동작의 소개: 설명 두 줄을 읽어 준다 — ' + nw);
  ok(/^한 발 브릿지\. 새 동작이에요\./.test(introText('bridge', 'hard', 40, true)) && introText('bridge', 'hard', 40, true).includes(SC.exAt('bridge', 'hard').cues[1]), '하드 변형이 새 동작이면 변형의 이름과 설명으로');
  ok(Object.keys(EX).every(id => SC.LEVEL_KEYS.every(lv => { const t = introText(id, lv, 40, true); return t.length <= 110 && !/undefined|\{/.test(t); })), '모든 운동의 새 동작 소개: 빈 칸 없이 110자 안 (15초 준비에 읽을 수 있는 길이)');
}
process.exit(fail ? 1 : 0);

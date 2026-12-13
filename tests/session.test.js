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
process.exit(fail ? 1 : 0);

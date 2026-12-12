global.window = {}; const D = require('path').join(__dirname, '..');
require(D + '/data.js'); require(D + '/coach.js');
const { EX } = window.SC, C = window.Coach;
// 막대인간 포즈 → 가짜 랜드마크 (옆모습: 좌우 관절을 살짝만 어긋나게)
function lm(f, far = 2) {
  const a = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }));
  const put = (i, p, dx = 0) => a[i] = { x: (p[0] + dx) / 200, y: p[1] / 130, visibility: 0.95 };
  put(0, f.H, 4); put(7, f.H); put(8, f.H);
  put(11, f.N); put(12, f.N, far); put(13, f.E1); put(14, f.E2); put(15, f.W1); put(16, f.W2);
  put(23, f.P); put(24, f.P, far); put(25, f.K1); put(26, f.K2); put(27, f.F1); put(28, f.F2);
  return a;
}
const asp = 200 / 130;
const run = (id, f) => { const t = C.tracker(id, EX[id].view); let o; for (let i = 0; i < 20; i++) o = t.step(lm(f), asp); return o; };
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) fail++; };
const P = C.build(lm(EX.plank.B), asp);
ok(C.view(P) === 'side', 'plank seen as side view: ' + C.view(P));
let o = run('plank', EX.plank.A); ok(o.ok && o.errs.length === 0, 'good plank → no error (' + o.msg + ')');
o = run('plank', { ...EX.plank.B, P: [86, 116] }); ok(o.errs.includes(C.E.sag), 'sagging plank → ' + o.msg);
o = run('plank', { ...EX.plank.B, P: [86, 80] }); ok(o.errs.includes(C.E.pike), 'piked plank → ' + o.msg);
o = run('hipFlexor', EX.hipFlexor.B); ok(o.errs.length === 0, 'upright half-kneel → ' + o.msg);
o = run('hipFlexor', { ...EX.hipFlexor.B, N: [120, 60], H: [130, 52] }); ok(o.errs.includes(C.E.upright), 'leaning half-kneel → ' + o.msg);
// 반복: 브릿지 A↔B 왕복 3번
{ const t = C.tracker('bridge', 'side'); let r; for (let k = 0; k < 3; k++) { for (let i = 0; i < 6; i++) r = t.step(lm(EX.bridge.A), asp); for (let i = 0; i < 6; i++) r = t.step(lm(EX.bridge.B), asp); } ok(r.reps === 3, 'bridge reps = ' + r.reps); }
{ const t = C.tracker('hinge', 'side'); let r; for (let k = 0; k < 2; k++) { for (let i = 0; i < 6; i++) r = t.step(lm(EX.hinge.A), asp); for (let i = 0; i < 6; i++) r = t.step(lm(EX.hinge.B), asp); } ok(r.reps === 2, 'hinge reps = ' + r.reps); }
// 앞/뒤 판별: 정면으로 선 사람 (사람 왼쪽 어깨 = 이미지 오른쪽)
const front = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));
Object.assign(front, { 0: { x: .5, y: .15, visibility: .99 }, 11: { x: .6, y: .3, visibility: .99 }, 12: { x: .4, y: .3, visibility: .99 }, 23: { x: .56, y: .55, visibility: .99 }, 24: { x: .44, y: .55, visibility: .99 }, 25: { x: .56, y: .72 }, 26: { x: .44, y: .72 }, 27: { x: .56, y: .9 }, 28: { x: .44, y: .9 }, 15: { x: .62, y: .5 }, 16: { x: .38, y: .5 } });
ok(C.view(C.build(front, 0.75)) === 'front', 'facing camera → front');
const back = front.map((q, i) => ({ ...q })); [[11, 12], [23, 24], [25, 26], [27, 28], [15, 16]].forEach(([a, b]) => { const t = back[a].x; back[a].x = back[b].x; back[b].x = t; });
ok(C.view(C.build(back, 0.75)) === 'back', 'back to camera → back');
// 한발 서기: 골반 떨어짐
const drop = back.map(q => ({ ...q })); drop[23].y = 0.6;
{ const t = C.tracker('singleLeg', 'back'); let r; for (let i = 0; i < 20; i++) r = t.step(drop, 0.75); ok(r.errs.includes(C.E.drop), 'single leg hip drop → ' + r.msg); }
// 측면 요구인데 정면이면 안내
{ const t = C.tracker('plank', 'side'); const r = t.step(front, 0.75); ok(!r.ok && /옆면/.test(r.msg), 'wrong view → ' + r.msg); }
// 어드레스: 기준 저장 후 스웨이
{ const t = C.tracker('address', 'front'); let r; for (let i = 0; i < 14; i++) r = t.step(front, 0.75); const sw = front.map(q => ({ ...q, x: q.x + 0.09 })); for (let i = 0; i < 20; i++) r = t.step(sw, 0.75); ok(r.errs.includes(C.E.sway), 'address sway → ' + r.msg); }
{ const t = C.tracker('plank', 'side'); let r; for (let i = 0; i < 30; i++) r = t.step(lm(EX.plank.A), asp); ok(r.score === 100, 'form score ' + r.score); }
// 위 자세에서 시작해 가만히 있으면 반복 0 (이전: 1로 셈)
{ const t = C.tracker('bridge', 'side'); let r; for (let i = 0; i < 12; i++) r = t.step(lm(EX.bridge.B), asp); ok(r.reps === 0, 'start at top, no movement → reps ' + r.reps); }
// 준비·휴식(비활성) 중 동작은 반복·점수에 안 들어감
{ const t = C.tracker('bridge', 'side'); t.active = false; let r; for (let k = 0; k < 2; k++) { for (let i = 0; i < 6; i++) r = t.step(lm(EX.bridge.A), asp); for (let i = 0; i < 6; i++) r = t.step(lm(EX.bridge.B), asp); } ok(r.reps === 0 && t.valid === 0, 'inactive frames ignored → reps ' + r.reps); }
// 새 운동: 반복 카운트(애니메이션 A↔B)와 월싯 깊이 안내
const reps = (id, n) => { const t = C.tracker(id, 'side'); let r; for (let k = 0; k < n; k++) { for (let i = 0; i < 6; i++) r = t.step(lm(EX[id].A), asp); for (let i = 0; i < 6; i++) r = t.step(lm(EX[id].B), asp); } return r.reps; };
ok(reps('sldl', 3) === 3, 'single-leg RDL reps = ' + reps('sldl', 3));
ok(reps('rockback', 2) === 2, 'rockback reps = ' + reps('rockback', 2));
{ const st = f => C.RULES.sideAbd(C.build(lm(f), asp)).st; ok(st(EX.sideAbd.A) === 0 && st(EX.sideAbd.B) === 1, 'side-lying abduction up/down ' + st(EX.sideAbd.A) + '→' + st(EX.sideAbd.B)); }
o = run('wallSit', EX.wallSit.B); ok(o.ok && o.errs.length === 0, 'wall sit at 90° → ' + o.msg);
o = run('wallSit', EX.wallSit.A); ok(o.errs.includes(C.E.sitLower), 'wall sit too high → ' + o.msg);
// 인식 신호: 전신이 크게 보이면 3, 멀면 '가까이', 안 보이면 0
{
  const full = front.map(q => ({ ...q, visibility: 0.95 }));
  ok(C.signal(full).sig === 3 && C.signal(full).hint === '', 'full body → signal 3');
  const small = full.map(q => ({ ...q, x: 0.5 + (q.x - 0.5) * 0.3, y: 0.5 + (q.y - 0.5) * 0.3 }));
  ok(C.signal(small).hint === 'far', 'small in frame → come closer');
  ok(C.signal(null).sig === 0, 'nobody → signal 0');
  const half = full.map((q, i) => i >= 23 ? { ...q, visibility: 0.1 } : q);
  ok(C.signal(half).hint === 'body', 'legs cut off → show whole body');
  const t = C.tracker('plank', 'side'); let r; for (let i = 0; i < 5; i++) r = t.step(lm(EX.plank.A), asp); ok(typeof r.sig === 'number', 'tracker returns signal ' + r.sig);
  // 옆모습: 먼 쪽 팔다리가 안 보여도(가까운 쪽만) 충분히 인식
  const nearOnly = full.map((q, i) => [12, 14, 16, 24, 26, 28].includes(i) ? { ...q, visibility: 0.1 } : q);
  ok(C.signal(nearOnly).sig === 3 && C.signal(nearOnly).hint === '', 'side view, near limbs only → signal ' + C.signal(nearOnly).sig);
}
process.exit(fail ? 1 : 0);

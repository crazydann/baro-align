global.window = {}; const D = require('path').join(__dirname, '..');
require(D + '/data.js'); require(D + '/session.js'); require(D + '/coach.js');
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
// 같은 자세의 영상 여러 장과, 돌아왔다가 다시 흐트러진 자세를 구별한다.
{
  const watch = window.SC.faultWatch('plank'), t = C.tracker('plank', 'side');
  const sag = { ...EX.plank.B, P: [86, 116] };
  let now = 0;
  const show = (pose, n) => { for (let i = 0; i < n; i++) watch.feed(t.step(pose && lm(pose), asp, now += 100), now); };
  show(sag, 40); show(null, 15); show(sag, 20);
  ok(!watch.result(), '자세 교정: 한 번 처진 채 가려졌다 다시 보인 자세는 기록하지 않음');
  show(EX.plank.B, 20); show(sag, 20);
  ok(watch.result()?.code === 'sag' && watch.result().n === 2, '자세 교정: 회복한 뒤 다시 처졌을 때만 두 번째로 셈');
  watch.nextSet(); show(sag, 18);
  ok(watch.result()?.n === 3, '자세 교정: 다음 세트에서도 반복한 실수를 이어서 셈');
  const w = window.SC.faultWatch('bridge');
  const burst = (faults, n, sig = 3) => { for (let i = 0; i < n; i++) w.feed({ ok: true, sig, faults }, now += 100); };
  for (let i = 0; i < 3; i++) { burst(['arch'], 5); burst([], 10); burst(['arch'], 10, 1); burst(['sag'], 10); }
  ok(!w.result(), '자세 교정: 0.6초보다 짧은 오류·신호 부족·다른 운동의 오류는 제외');
}
o = run('hipFlexor', EX.hipFlexor.B); ok(o.errs.length === 0, 'upright half-kneel → ' + o.msg);
o = run('hipFlexor', { ...EX.hipFlexor.B, N: [120, 60], H: [130, 52] }); ok(o.errs.includes(C.E.upright), 'leaning half-kneel → ' + o.msg);
// 반복: 브릿지 A↔B 왕복 3번 (v6: 시작 자세로 돌아와야 1회. 올라간 채 끝나면 그 반복은 세지 않음)
const home = (t, f) => { let r; for (let i = 0; i < 6; i++) r = t.step(lm(f), asp); return r; };
{ const t = C.tracker('bridge', 'side'); let r; for (let k = 0; k < 3; k++) { for (let i = 0; i < 6; i++) r = t.step(lm(EX.bridge.A), asp); for (let i = 0; i < 6; i++) r = t.step(lm(EX.bridge.B), asp); } ok(r.reps === 2, 'bridge up 3 times, back down twice → reps ' + r.reps); r = home(t, EX.bridge.A); ok(r.reps === 3, 'bridge reps = ' + r.reps); }
{ const t = C.tracker('hinge', 'side'); let r; for (let k = 0; k < 2; k++) { for (let i = 0; i < 6; i++) r = t.step(lm(EX.hinge.A), asp); for (let i = 0; i < 6; i++) r = t.step(lm(EX.hinge.B), asp); } r = home(t, EX.hinge.A); ok(r.reps === 2, 'hinge reps = ' + r.reps); }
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
const reps = (id, n) => { const t = C.tracker(id, 'side'); let r; for (let k = 0; k < n; k++) { for (let i = 0; i < 6; i++) r = t.step(lm(EX[id].A), asp); for (let i = 0; i < 6; i++) r = t.step(lm(EX[id].B), asp); } return home(t, EX[id].A).reps; };
ok(reps('sldl', 3) === 3, 'single-leg RDL reps = ' + reps('sldl', 3));
ok(reps('rockback', 2) === 2, 'rockback reps = ' + reps('rockback', 2));
{ const st = f => C.RULES.sideAbd(C.build(lm(f), asp)).st; ok(st(EX.sideAbd.A) === 0 && st(EX.sideAbd.B) === 1, 'side-lying abduction up/down ' + st(EX.sideAbd.A) + '→' + st(EX.sideAbd.B)); }
o = run('wallSit', EX.wallSit.B); ok(o.ok && o.errs.length === 0, 'wall sit at 90° → ' + o.msg);
o = run('wallSit', EX.wallSit.A); ok(o.errs.includes(C.E.sitLower), 'wall sit too high → ' + o.msg);
// 벽 앉기의 깊이: 설명이 '처음엔 높게, 익숙해지면 90도까지'라서 무릎 140도 아래면 앉은 것으로 본다(coach.js의 SIT). 거의 선 자세만 '더 굽혀 앉아요'
// sitAt(무릎 각도): 발은 제자리, 골반은 벽을 따라 오르내리고(허벅지·정강이 길이 28), 윗몸은 골반과 함께 움직인다
const sitAt = th => {
  const B = EX.wallSit.B, d2 = 2 * 784 * (1 - Math.cos(th * Math.PI / 180)), y = 120 - Math.sqrt(d2 - 784), d = Math.sqrt(d2), h = Math.sqrt(784 - d2 / 4), dy = y - B.P[1];
  const K = [96 + h * (120 - y) / d, (y + 120) / 2 - h * 28 / d], up = k => [B[k][0], B[k][1] + dy];
  return { H: up('H'), N: up('N'), E1: up('E1'), W1: up('W1'), E2: up('E2'), W2: up('W2'), P: [82, y], K1: K, F1: [110, 120], K2: [K[0] + 2, K[1]], F2: [112, 120] };
};
{ const kn = f => { const u = [f.P[0] - f.K1[0], f.P[1] - f.K1[1]], v = [f.F1[0] - f.K1[0], f.F1[1] - f.K1[1]]; return Math.acos((u[0] * v[0] + u[1] * v[1]) / Math.hypot(...u) / Math.hypot(...v)) * 180 / Math.PI; };
  ok(Math.abs(kn(sitAt(90)) - 90) < 4 && Math.abs(kn(sitAt(135)) - 135) < 4, 'sitAt builds the asked knee angle: ' + kn(sitAt(90)).toFixed(0) + '° · ' + kn(sitAt(135)).toFixed(0) + '°');
  for (const th of [107, 120, 133]) { o = run('wallSit', sitAt(th)); ok(o.ok && o.errs.length === 0, 'wall sit at ' + th + '° (higher than 90°) is accepted → ' + o.msg); }
  o = run('wallSit', sitAt(150)); ok(o.errs.includes(C.E.sitLower) && /굽혀/.test(C.E.sitLower) && !/90/.test(C.E.sitLower), 'wall sit at 150° (barely bent) → ' + o.msg);
  // 기준(SIT 140도)이 시작 자세(152도쯤) 쪽으로 밀려 올라가지 않게: 143도는 아직 앉은 것이 아니다
  o = run('wallSit', sitAt(143)); ok(o.errs.includes(C.E.sitLower), 'wall sit at 143° is not yet a sit (the limit stays near 140°) → ' + o.msg); }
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
  const missing = ids => full.map((p, i) => ids.includes(i) ? { ...p, visibility: 0.1 } : p);
  ok([full, nearOnly, missing([0, 7, 31])].every(l => !C.framingHint(l)), '운동 전 구도 점검은 옆모습과 뒷모습에서도 머리와 발끝이 보이면 통과');
  ok([null, half, missing([0, 7, 8]), missing([31, 32])].every(l => C.framingHint(l) === 'body'), '운동 전 구도 점검은 머리나 발끝이 가려지면 전신 안내');
  ok(C.framingHint(small) === 'far' && C.framingHint(full.map((p, i) => i === 31 ? { ...p, y: 1.04 } : p)) === 'near', '운동 전 구도 점검은 너무 작거나 발끝이 잘리면 거리 조절 안내');
}
// 난이도 변형 동작(하드)도 지금 규칙으로 그대로 판정된다: 반복은 세어지고, 바른 자세에 오류가 뜨지 않음
{
  const X = id => window.SC.exAt(id, 'hard');
  const vreps = (id, n) => { const x = X(id), t = C.tracker(id, 'side'); let r; for (let k = 0; k < n; k++) { for (let i = 0; i < 6; i++) r = t.step(lm(x.A), asp); for (let i = 0; i < 6; i++) r = t.step(lm(x.B), asp); } return home(t, x.A); };
  let r = vreps('bridge', 3); ok(X('bridge').variant && r.reps === 3 && !r.errs.length, 'single-leg bridge (hard) reps = ' + r.reps + ' · ' + r.msg);
  r = vreps('hinge', 2); ok(r.reps === 2 && !r.errs.length, 'hands-behind-head hinge (hard) reps = ' + r.reps + ' · ' + r.msg);
  r = vreps('ppt', 2); ok(r.reps === 0 && !r.errs.length, 'pelvic tilt march (hard): no rule, no false error');
  for (const id of ['plank', 'bear']) { const o = run(id, X(id).B); ok(X(id).variant && o.ok && o.errs.length === 0, id + ' hard variant → ' + o.msg); }
  o = run('plank', { ...X('plank').B, P: [86, 116] }); ok(o.errs.includes(C.E.sag), 'long-lever plank sagging → ' + o.msg);
  const sp = f => C.RULES.sidePlank(C.build(lm(f), asp)).errs;
  ok(!sp(X('sidePlank').A).length && !sp(X('sidePlank').B).length, 'side plank with top-leg lift → no hip error');
  ok(sp({ ...X('sidePlank').B, P: [100, 112] }).includes('hipUp'), 'side plank with leg lift, hips dropped → hipUp');
}
/* ---------- v6 카메라 인정: 시작 자세 · 바른 반복만 세기 · 인정 시간 ---------- */
{
  const SC = window.SC, X = (id, lv) => SC.exAt(id, lv);
  // 앞·뒤에서 본 모습: 어깨·골반을 몸통과 직각 방향으로 벌려 놓는다 (옆모습은 lm 그대로)
  const lmV = (f, view) => {
    if (view === 'side') return lm(f);
    const a = lm(f, 0), up = [f.N[0] - f.P[0], f.N[1] - f.P[1]], k = (view === 'front' ? 1 : -1) * 0.3;
    const put = (i, p, d) => a[i] = { x: (p[0] - up[1] * k * d) / 200, y: (p[1] + up[0] * k * d) / 130, visibility: 0.95 };
    put(11, f.N, 1); put(12, f.N, -1); put(23, f.P, 0.7); put(24, f.P, -0.7);
    return a;
  };
  // 시간이 흐르는 가짜 영상(초당 30장). steps = [[자세 | (u => 자세) | null(아무도 없음), 초], ...]
  const mix = (a, b) => u => { const o = {}; for (const k in a) { const q = b[k] || a[k]; o[k] = [a[k][0] + (q[0] - a[k][0]) * u, a[k][1] + (q[1] - a[k][1]) * u]; } return o; };
  const film = (t, steps, view = 'side') => { let o; t.clock = t.clock || 0; for (const [f, sec] of steps) { const n = Math.round(sec * 30); for (let i = 0; i < n; i++) { t.clock += 1000 / 30; o = t.step(f === null ? null : lmV(typeof f === 'function' ? f((i + 1) / n) : f, view), asp, t.clock); } } return o; };
  const trk = (id, lv, active = true) => { const x = X(id, lv), t = C.tracker(id, EX[id].view, { tp: x.tp, per: x.per, key: SC.moveKey(id, lv) }); t.active = active; return t; };
  // 템포대로 한 번: 시작 자세에서 d초 → a초에 가서 → b초 멈추고 → c초에 돌아옴
  const one = (x, k = 1) => { const [a, b, c, d] = x.tp.map(v => v * k); return [[x.A, d], [mix(x.A, x.B), a], [x.B, b], [mix(x.B, x.A), c]]; };
  const near = (v, want, tol) => Math.abs(v - want) <= tol;
  const STANDING = EX.hinge.A, LYING = EX.bridge.A;

  // 1) 시작 자세 (준비 단계 = 비활성). 모든 운동·난이도의 시작 자세(A)는 통과해야 한다: 제대로 준비한 사람을 막으면 안 됨
  {
    const bad = [];
    for (const id of Object.keys(EX).filter(k => !EX[k].retired)) for (const lv of SC.LEVEL_KEYS) {
      const t = trk(id, lv, false), o = film(t, [[X(id, lv).A, 1]], EX[id].view);
      if (!o.ok || o.start === false) bad.push(id + '/' + lv + ':' + o.fix);
    }
    ok(!bad.length, 'start pose A passes the gate for every exercise and level' + (bad.length ? ' ✗ ' + bad.join(', ') : ''));
    let t = trk('bridge', 'normal', false), o = film(t, [[STANDING, 1]]);
    ok(o.ok && o.start === false && /누워/.test(o.fix), 'bridge: standing is not the start pose → ' + o.fix);
    o = film(t, [[LYING, 1]]); ok(o.start === true && o.fix === null, 'bridge: lying with knees up → start ok (' + o.msg + ')');
    o = film(t, [[EX.bridge.B, 1]]); ok(o.start === false, 'bridge: hips already up → not the start pose');
    t = trk('plank', 'normal', false); o = film(t, [[STANDING, 1]]); ok(o.start === false && /엎드려/.test(o.fix), 'plank: standing → ' + o.fix);
    o = film(t, [[EX.proneY.A, 1]]); ok(o.start === true, 'plank: lying face down is a fine place to start');
    t = trk('hinge', 'hard', false); o = film(t, [[LYING, 1]]); ok(o.start === false && /서/.test(o.fix), 'hinge: lying down → ' + o.fix);
    o = film(t, [[X('hinge', 'hard').A, 1]]); ok(o.start === true, 'hinge hard variant start pose ok');
    t = trk('wallSit', 'easy', false); o = film(t, [[LYING, 1]]); ok(o.start === false, 'wall sit: lying → not the start pose');
    // 준비·휴식 중(비활성)에는 '버티는 자세에 아직 안 들어갔다'는 오류(sitLower · hover)를 알리지 않는다: 시작 자세가 맞는 자세다. 세트가 시작되면 바로 알린다
    for (const [id, key] of [['wallSit', 'sitLower'], ['bear', 'hover']]) {
      const p = trk(id, 'normal', false); let q = film(p, [[EX[id].A, 3]]);
      ok(q.ok && q.start === true && !q.errs.length && q.msg === '좋아요! 그대로' && q.vt === 0, id + ': the start pose during prepare is not an error → ' + q.msg);
      p.active = true; q = film(p, [[EX[id].A, 3]]);
      ok(q.errs.includes(C.E[key]) && q.msg === C.E[key] && q.good === false && q.vt < 0.2, id + ': once the set starts the same pose is told → ' + q.msg + ' (' + q.vt.toFixed(1) + 's earned)');
      p.active = false; q = film(p, [[EX[id].A, 2]]);
      ok(!q.errs.length && q.msg === '좋아요! 그대로', id + ': resting in the start pose between sets is not an error either');
    }
    { const p = trk('plank', 'normal', false), q = film(p, [[{ ...EX.plank.B, P: [86, 116] }, 2]]); ok(q.errs.includes(C.E.sag), 'other posture errors are still told during prepare → ' + q.msg); }
    t = trk('hipFlexor', 'easy', false); o = film(t, [[STANDING, 1]]); ok(o.start === false && /무릎/.test(o.fix), 'hip flexor stretch: standing → ' + o.fix);
    t = trk('child', 'easy', false); o = film(t, [[EX.child.A, 1]]); ok(o.ok && o.start === null, 'no rule can judge child pose → start is null (view only)');
    t = trk('bridge', 'normal', false); o = film(t, [[EX.sidePlank.A, 0.5]], 'front'); ok(!o.ok && o.start === null, 'wrong view comes first: ' + o.msg);
    // 떨림: 시작 자세에서 관절이 조금 흔들려도 판정이 깜빡이지 않는다
    t = trk('bridge', 'normal', false); let flips = 0, prev = null;
    for (let i = 0; i < 90; i++) { const j = lm(LYING).map(q => ({ ...q, x: q.x + Math.sin(i * 1.7) * 0.004, y: q.y + Math.cos(i * 2.3) * 0.004 })); o = t.step(j, asp, i * 33); if (prev !== null && o.start !== prev) flips++; prev = o.start; }
    ok(o.start === true && flips === 0, 'start pose is steady under jitter (flips ' + flips + ')');
    t = trk('bridge', 'normal', true); o = film(t, [[LYING, 0.5]]); ok(o.start === null, 'during work the start gate is off');
  }

  // 2) 바른 반복 1회: 시작 → 끝 → 시작, 템포대로 → 1회 인정, 인정 시간 ≈ 걸린 시간
  {
    const x = X('bridge', 'normal'), t = trk('bridge', 'normal'), o = film(t, [...one(x), [x.A, 0.3]]);
    ok(o.reps === 1 && o.rej === 0, 'bridge at tempo ' + x.tp.join('-') + ' → valid reps ' + o.reps);
    // 반복은 시작 위치로 읽히는 순간(내려오는 길의 3분의 2쯤: 그림이 움직이는 폭의 30%)에 세어진다. 그 뒤 다 내려오는 시간은 다음 반복의 몫이다
    ok(o.vt > 6 && o.vt <= 7.8, 'a valid rep credits its time: ' + o.vt.toFixed(1) + 's of 7.8s');
    const o2 = film(t, [...one(x), ...one(x), [x.A, 0.3]]); ok(o2.reps === 3 && near(o2.vt, 22.5, 1.5), '3 reps in a row → ' + o2.reps + ' reps, ' + o2.vt.toFixed(1) + 's verified of 23.1s');
    // 끝까지 갔다가 돌아오지 않은 반복은 세지 않는다
    const t2 = trk('bridge', 'normal'), o3 = film(t2, [[x.A, 0.5], [mix(x.A, x.B), 2], [x.B, 4]]);
    ok(o3.reps === 0 && o3.rej === 0, 'up but not back down yet → not counted');
  }
  // 3) 너무 빠른 반복: 낮은 소리용 rej + 이유. 시간도 인정되지 않는다
  {
    const x = X('bridge', 'normal'), t = trk('bridge', 'normal');
    let o = film(t, [[x.A, 0.5], [mix(x.A, x.B), 0.5], [mix(x.B, x.A), 0.5], [x.A, 0.5]]); // 끝 위치에 0.3초도 머물지 않는 것(0.6초 만에 다녀옴)은 떨림과 가를 수 없어 세지도 거부하지도 않는다(v7.1)
    ok(o.reps === 0 && o.rej === 1 && o.why === C.WHY_FAST && o.vt === 0, 'bounced in 1s → rejected: ' + o.why);
    o = film(t, [...one(x), [x.A, 0.3]]); ok(o.reps === 1 && o.rej === 1, 'the next rep at tempo counts again');
    // 템포보다 조금 빠른 정도(2배)는 봐준다
    const t2 = trk('bridge', 'normal'), o2 = film(t2, [...one(x, 0.5), [x.A, 0.3]]); ok(o2.reps === 1 && o2.rej === 0, 'twice as fast as the tempo is still accepted (lenient)');
    // 이지(기본 속도 4.4초)도 휙휙 하는 반복은 거른다
    const e = X('bridge', 'easy'), t3 = trk('bridge', 'easy'); let o4 = film(t3, [[e.A, 0.3], [mix(e.A, e.B), 0.45], [mix(e.B, e.A), 0.45], [e.A, 0.3]]); ok(o4.rej === 1 && o4.reps === 0, 'easy: 0.9s rep rejected');
    o4 = film(t3, [...one(e), [e.A, 0.3]]); ok(o4.reps === 1, 'easy: rep at the guide speed counts');
  }
  // 4) 자세 오류가 난 반복: 숙일 때 등이 굽은 힙힌지 → 세지 않고 이유를 알려 준다
  {
    const x = X('hinge', 'normal'), round = { ...x.B, H: [132, 70] }, t = trk('hinge', 'normal');
    let o = film(t, [[x.A, 0.5], [mix(x.A, round), 3], [round, 1], [mix(round, x.A), 2], [x.A, 0.5]]);
    ok(o.reps === 0 && o.rej === 1 && o.why === C.E.round && o.vt === 0, 'hinge with a rounded back → rejected: ' + o.why);
    o = film(t, [...one(x), [x.A, 0.3]]); ok(o.reps === 1 && o.rej === 1, 'clean hinge afterwards counts');
    // 잠깐(0.2초) 스친 오류로는 탈락시키지 않는다
    const t2 = trk('hinge', 'normal'), o2 = film(t2, [[x.A, 0.5], [mix(x.A, x.B), 3], [round, 0.2], [x.B, 0.8], [mix(x.B, x.A), 2], [x.A, 0.5]]);
    ok(o2.reps === 1 && o2.rej === 0, 'a 0.2s wobble does not reject the rep');
  }
  // 5) 버티기 인정 시간: 자세가 맞는 동안만 쌓인다
  {
    const x = X('plank', 'normal'), t = trk('plank', 'normal');
    let o = film(t, [[x.B, 10]]); ok(near(o.vt, 10, 0.2) && o.good === true && o.kind === 'time', 'plank held 10s → ' + o.vt.toFixed(1) + 's verified');
    o = film(t, [[{ ...x.B, P: [86, 116] }, 5]]); ok(near(o.vt, 10, 1.3) && o.good === false, 'sagging 5s adds nothing (' + o.vt.toFixed(1) + 's) → ' + o.msg);
    o = film(t, [[EX.proneY.A, 5]]); ok(near(o.vt, 10, 2.5) && o.good === false, 'lying flat 5s adds nothing (' + o.vt.toFixed(1) + 's) → ' + o.msg);
    const v0 = o.vt; o = film(t, [[STANDING, 5]]); ok(o.vt - v0 < 1.1, 'standing up adds nothing');
    o = film(t, [[x.B, 5]]); ok(near(o.vt - v0, 5, 1.2) && o.good === true, 'back in the plank → counting again');
    // 가림·떨림: 0.5초 동안 관절을 못 찾아도 이어서 인정
    const t2 = trk('plank', 'normal'), o2 = film(t2, [[x.B, 3], [null, 0.5], [x.B, 3]]); ok(near(o2.vt, 6.5, 0.2), 'a 0.5s dropout is bridged: ' + o2.vt.toFixed(1) + 's of 6.5s');
    const t3 = trk('plank', 'normal'), o3 = film(t3, [[x.B, 3], [null, 5], [x.B, 3]]); ok(near(o3.vt, 7, 0.3), 'a 5s dropout is not: ' + o3.vt.toFixed(1) + 's');
    // 준비·휴식·일시정지(비활성) 중에는 쌓이지 않는다
    const t4 = trk('plank', 'normal', false); let o4 = film(t4, [[x.B, 5]]); ok(o4.vt === 0, 'holding during prep earns nothing');
    t4.active = true; o4 = film(t4, [[x.B, 4]]); t4.active = false; o4 = film(t4, [[x.B, 4]]); ok(near(o4.vt, 4, 0.2), 'only the active 4s count: ' + o4.vt.toFixed(1) + 's');
    // 벽 앉기: 무릎이 충분히 굽혀졌을 때만 / 한발 서기: 한 발을 들었을 때만
    const w = trk('wallSit', 'easy'); let ow = film(w, [[EX.wallSit.B, 5]]); ok(near(ow.vt, 5, 0.2), 'wall sit at 90° → ' + ow.vt.toFixed(1) + 's');
    ow = film(w, [[EX.wallSit.A, 5]]); ok(ow.vt < 6.3 && ow.good === false, 'wall sit too high adds nothing → ' + ow.msg);
    { const wh = trk('wallSit', 'easy'); let oh = film(wh, [[sitAt(107), 5]]); ok(near(oh.vt, 5, 0.2) && oh.good === true, 'wall sit at the picture\'s height (107°) earns the time → ' + oh.vt.toFixed(1) + 's');
      oh = film(wh, [[sitAt(133), 5]]); ok(near(oh.vt, 10, 0.3) && oh.good === true, 'a little higher than the picture (133°) still earns → ' + oh.vt.toFixed(1) + 's');
      const wl = trk('wallSit', 'easy'); const ol = film(wl, [[sitAt(150), 5]]); ok(ol.vt < 0.5 && ol.good === false, 'barely bent (150°) earns nothing → ' + ol.vt.toFixed(1) + 's · ' + ol.msg);
      const wm = trk('wallSit', 'easy'); const om = film(wm, [[sitAt(143), 5]]); ok(om.vt < 0.5 && om.good === false, '143° earns nothing either → ' + om.vt.toFixed(1) + 's · ' + om.msg); }
    const s1 = trk('singleLeg', 'easy'); let os = film(s1, [[EX.singleLeg.A, 5]], 'back'); ok(os.vt === 0 && os.good === false, 'both feet down earns nothing → ' + os.msg);
    // 자세가 바뀐 것은 반 초쯤 지나야 받아들인다(v7.1: 한 장만 우연히 맞아 보이는 관절 떨림에 인정되지 않게) → 발을 든 뒤 0.6초쯤부터 쌓인다
    os = film(s1, [[EX.singleLeg.B, 5]], 'back'); ok(near(os.vt, 4.4, 0.3), 'one foot up → ' + os.vt.toFixed(1) + 's of 5s (the pose is accepted about half a second after it is taken)');
    const sp = trk('sidePlank', 'easy'); let op = film(sp, [[EX.sidePlank.B, 5]], 'front'); ok(near(op.vt, 5, 0.2), 'side plank → ' + op.vt.toFixed(1) + 's');
    op = film(sp, [[{ ...EX.sidePlank.B, P: [100, 112] }, 5]], 'front'); ok(op.vt < 6.3 && op.good === false, 'side plank with hips dropped adds nothing → ' + op.msg);
    // 규칙이 없는 운동: 그 자세 위치(네발)로 화면에 보이면 인정, 서 있으면 아님
    const c = trk('catCow', 'normal'); let oc = film(c, [[mix(EX.catCow.A, EX.catCow.B), 3], [mix(EX.catCow.B, EX.catCow.A), 3]]); ok(near(oc.vt, 6, 0.2), 'cat-cow on all fours → ' + oc.vt.toFixed(1) + 's');
    oc = film(c, [[STANDING, 5]]); ok(oc.vt < 7.2, 'cat-cow while standing adds nothing');
    const ch = trk('child', 'easy'), och = film(ch, [[EX.child.B, 5]]); ok(near(och.vt, 5, 0.2), 'child pose (no rule): visible in the right view → ' + och.vt.toFixed(1) + 's');
  }
  // 6) 반복 운동의 인정 시간: 바른 반복이 있어야 시간이 인정된다
  {
    const x = X('bridge', 'hard');
    let t = trk('bridge', 'hard'), o = film(t, [[STANDING, 20]]); ok(o.reps === 0 && o.vt === 0, 'standing still for 20s earns nothing');
    t = trk('bridge', 'hard'); o = film(t, [[x.A, 20]]); ok(o.reps === 0 && o.vt === 0 && t.vsec() === 0, 'lying still in the start pose earns nothing');
    t = trk('bridge', 'hard'); o = film(t, [[x.B, 20]]); ok(o.reps === 0 && t.vsec() === 0, 'holding the top without ever starting earns nothing');
    // 쉬다가 한 번 한 것을 길게 쳐주지 않는다: 한 번에 인정되는 시간에는 상한이 있다
    t = trk('bridge', 'hard'); o = film(t, [[x.A, 30], ...one(x), [x.A, 0.3]]); ok(o.reps === 1 && o.vt < 15, 'a rep after a 30s rest credits ' + o.vt.toFixed(1) + 's, not 38s');
    // 세트가 끝날 때 올라가 있던 마지막 반복: 횟수는 안 세지만 시간은 인정 (끝 위치까지 바르게 갔을 때)
    t = trk('bridge', 'hard'); film(t, [...one(x), [x.A, 0.5], [mix(x.A, x.B), 2], [x.B, 2]]);
    const committed = t.vt, total = t.vsec(); ok(t.reps === 1 && total - committed > 3.5, 'rep in progress at the end of the set: time ' + committed.toFixed(1) + ' → ' + total.toFixed(1) + 's');
    t.active = false; o = film(t, [[x.B, 0.2]]); ok(near(o.vt, total, 0.2), 'that tail is kept when the set ends');
    // 좌우로 넘기는 동작(90/90): 넘길 때마다 1회
    const h = X('hip9090', 'normal'), th = trk('hip9090', 'normal');
    const sw = [[h.A, 2], [mix(h.A, h.B), 3], [h.B, 2], [mix(h.B, h.A), 3]];
    o = film(th, [...sw, ...sw, [h.A, 0.5]], 'front'); ok(o.reps === 4 && o.rej === 0 && near(o.vt, 19, 2.5), '90/90 switches: ' + o.reps + ' reps, ' + o.vt.toFixed(1) + 's of 20.5s');
    const tf = trk('hip9090', 'normal'); o = film(tf, [[h.A, 0.5], [mix(h.A, h.B), 0.3], [mix(h.B, h.A), 0.3], [mix(h.A, h.B), 0.3], [h.B, 0.3]], 'front'); ok(o.reps === 0 && o.rej >= 2, '90/90 flipped back and forth in under a second → rejected ×' + o.rej);
    // 버드독(각도 기준으로 바꾼 규칙): 네발 → 뻗기 → 네발
    const b = X('birdDog', 'normal'), tb = trk('birdDog', 'normal'); o = film(tb, [...one(b), ...one(b), [b.A, 0.3]]); ok(o.reps === 2, 'bird dog reps = ' + o.reps);
    // 리버스 크런치: 안내 그림대로(시작 105도 ↔ 끝 80도) 하면 세어진다
    const rc = X('reverseCrunch', 'normal'), tr = trk('reverseCrunch', 'normal'); o = film(tr, [...one(rc), ...one(rc), [rc.A, 0.3]]); ok(o.reps === 2 && o.rej === 0, 'reverse crunch following the guide → reps ' + o.reps);
    // 팔로프 프레스: 화면에서는 미는 동작을 셀 수 없어 반복 대신 '바로 서서 버틴 시간'으로 인정 (첫 0.4초는 기준 자세 저장)
    const pf = X('pallof', 'normal'), tpf = trk('pallof', 'normal'); o = film(tpf, [[mix(pf.A, pf.B), 2], [pf.B, 3], [mix(pf.B, pf.A), 2]], 'front');
    ok(o.kind === 'time' && !C.REPS.includes('pallof') && near(o.vt, 6.6, 0.3), 'pallof press: verified by time → ' + o.vt.toFixed(1) + 's of 7s');
    const sa = X('sideAbd', 'normal'), ts = trk('sideAbd', 'normal'); o = film(ts, [...one(sa), ...one(sa), [sa.A, 0.3]], 'front'); ok(o.reps === 2 && o.ok, 'side-lying leg raise reps = ' + o.reps);
  }
  // 어드레스 회전(기준 자세를 먼저 저장하는 운동): 준비 중 기준 저장 → 시작 자세 ok → 어깨가 돌아갔다 돌아오면 1회
  {
    const x = X('address', 'normal'), t = C.tracker('address', 'front', { tp: x.tp, per: x.per }); t.active = false;
    const turn = u => front.map((q, i) => (i === 11 || i === 12 ? { ...q, x: 0.5 + (q.x - 0.5) * (1 - 0.6 * u) } : q)); // 어깨 폭이 40%까지 줄어듦 = 몸통 회전
    let now = 0, o; const feed = (f, sec) => { const n = Math.round(sec * 30); for (let i = 0; i < n; i++) { now += 1000 / 30; o = t.step(typeof f === 'function' ? turn(f((i + 1) / n)) : turn(f), 0.75, now); } };
    feed(0, 0.2); ok(o.start === false && /기준 자세/.test(o.fix), 'address: saving the base pose first → ' + o.fix);
    feed(0, 1); ok(o.start === true, 'address: base saved, standing still → start ok');
    t.active = true; feed(0, 0.5); feed(u => u, 3); feed(1, 1); feed(u => 1 - u, 2); feed(0, 0.5);
    ok(o.reps === 1 && o.rej === 0 && o.vt > 5, 'address turn and back at tempo → reps ' + o.reps + ', ' + o.vt.toFixed(1) + 's verified');
    feed(u => u, 0.25); feed(u => 1 - u, 0.25); feed(0, 0.3); ok(o.reps === 1 && o.rej === 1, 'address: a 0.5s flick is rejected');
  }
  // 7) 카메라가 쓰는 묶음(session): 운동 중에만 쌓이고, 결과에 인정 시간이 들어 있다
  {
    const x = X('bridge', 'normal'), s = C.session(); let now = 0, o;
    ok(s.result().vt === 0 && s.result().reps === null && s.feed(lm(x.A), asp, 0) === null, 'session without an exercise is empty');
    const feed = (f, sec) => { const n = Math.round(sec * 30); for (let i = 0; i < n; i++) { now += 1000 / 30; o = s.feed(lm(typeof f === 'function' ? f((i + 1) / n) : f), asp, now); } };
    s.setExercise('bridge', 'side', false, { tp: x.tp, per: x.per });
    feed(x.A, 1); ok(o.start === true && o.vt === 0, 'session: prep → start pose ok');
    for (const [f, sec] of one(x)) feed(f, sec); ok(s.result().reps === 0, 'session: reps during prep are ignored');
    s.setActive(true); for (let k = 0; k < 2; k++) for (const [f, sec] of one(x)) feed(f, sec); feed(x.A, 0.3);
    const r = s.result(); ok(r.reps === 2 && near(r.vt, 15, 1.5) && r.rej === 0 && r.form === 100, 'session: 2 valid reps, ' + r.vt.toFixed(1) + 's verified, form ' + r.form);
    s.setActive(false); feed(x.A, 3); ok(near(s.result().vt, r.vt, 0.01), 'session: rest adds nothing');
  }

  /* ---------- v6 검토 반영 ---------- */
  const cyc = (ms, tp) => { // 안내 그림(app.js cycle)과 같은 식: 그 템포로 A↔B를 오가는 위치 0~1
    const [a, b, c, d] = tp, lead = d * 0.75, u = (ms / 1000) % (a + b + c + d), e = v => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, v)))) / 2;
    return u < lead ? 0 : u < lead + a ? e((u - lead) / a) : u < lead + a + b ? 1 : u < lead + a + b + c ? 1 - e((u - lead - a - b) / c) : 0;
  };
  const guide = (x, sec, depth = 1) => [[u => mix(x.A, x.B)(depth * cyc(u * sec * 1000, x.tp || SC.TP0)), sec]]; // 안내 그림을 sec초 동안 그대로 따라 하는 사람
  const live = Object.keys(EX).filter(k => !EX[k].retired);
  // 8) 버티기·규칙 없는 운동: 그 난이도의 동작 자세(B)로 버티면 인정된다. 변형 동작(손 떼기 등)과, 카메라 쪽 팔다리가 바뀐 경우도
  {
    const swap = f => ({ ...f, E1: f.E2, W1: f.W2, E2: f.E1, W2: f.W1, K1: f.K2, F1: f.F2, K2: f.K1, F2: f.F1 });
    const bad = [];
    for (const id of live.filter(k => !C.REPS.includes(k) && !SC.exAt(k, 'easy').tp)) for (const lv of SC.LEVEL_KEYS) for (const [tag, f] of [['B', X(id, lv).B], ['B 좌우 바뀜', swap(X(id, lv).B)]]) {
      const t = trk(id, lv), o = film(t, [[f, 5]], EX[id].view);
      if (!near(o.vt, 5, 0.3) || o.good !== true) bad.push(`${id}/${lv} ${tag}: ${o.vt.toFixed(1)}s "${o.msg}"`);
    }
    ok(!bad.length, 'every hold exercise is credited in its own pose B at every level' + (bad.length ? ' ✗ ' + bad.join(' | ') : ''));
    const bh = X('bear', 'hard'), t = trk('bear', 'hard'), o = film(t, [[bh.A, 3], [mix(bh.A, bh.B), 1], [bh.B, 3], [mix(bh.B, bh.A), 1]]);
    ok(bh.variant && near(o.vt, 8, 0.3), 'bear plank with one hand lifted keeps counting: ' + o.vt.toFixed(1) + 's of 8s');
    const t2 = trk('bear', 'hard'), o2 = film(t2, [[EX.proneY.A, 5]]); ok(o2.vt < 1.2 && o2.good === false, 'lying flat on the front is still not a bear plank');
    // 엉뚱한 자세는 인정하지 않는다: 누워서 하는 손목 스트레칭, 누워서 하는 캣카우, 팔을 내리고 선 팔로프
    const still = (id, f, view) => { const t = trk(id, 'normal'), o = film(t, [[f, 6]], view || EX[id].view); return o; };
    ok(still('wrist', LYING).vt < 1.2 && still('wrist', EX.proneY.A).vt < 1.2 && near(still('wrist', EX.wrist.B).vt, 6, 0.3), 'wrist stretch: credited standing with an arm out, not lying down');
    ok(still('catCow', LYING).vt < 1.2 && still('catCow', EX.proneY.A).vt < 1.2 && near(film(trk('catCow', 'normal'), guide(X('catCow', 'normal'), 9)).vt, 9, 0.5), 'cat-cow: all fours only, not lying on the back or front');
    ok(still('catCow', EX.catCow.A).vt === 0 && still('catCow', EX.catCow.A).idle === 'move', 'cat-cow: holding still on all fours earns nothing (the head has to move with the spine)');
    ok(still('ppt', EX.proneY.A).vt < 1.2 && near(still('ppt', EX.ppt.A).vt, 6, 0.3), 'pelvic tilt: lying with the knees up, not face down');
    const pa = still('pallof', STANDING, 'front'); ok(pa.vt < 1.2 && /가슴/.test(pa.msg), 'pallof: standing with the arms down earns nothing → ' + pa.msg);
    ok(near(still('pallof', EX.pallof.B, 'front').vt, 5.6, 0.4), 'pallof: hands in front of the chest → credited (after the base pose is saved)');
  }
  // 9) 움직임을 보는 운동(오픈북·네발 흉추 회전·와이퍼): 가만히 있으면 인정이 멈추고, 템포대로 움직이면 다 인정된다
  for (const id of ['openBook', 'tRot', 'hipIR']) {
    const x = X(id, 'hard'), view = EX[id].view;
    let t = trk(id, 'hard'), o = film(t, [[x.A, 20]], view);
    ok(o.vt === 0 && o.good === false && o.idle === 'move' && o.msg === C.IDLE_MSG.move, id + ': holding still earns nothing → ' + o.msg);
    t = trk(id, 'hard'); o = film(t, guide(x, 40), view); ok(near(o.vt, 40, 1) && o.good === true && o.idle === null, id + ': following the guide at the hard tempo → ' + o.vt.toFixed(1) + 's of 40s');
    o = film(t, [[x.A, 25]], view); ok(o.vt < 40 + x.tp.reduce((a, b) => a + b, 0) + 4.5, id + ': after stopping, credit runs out within about one tempo (' + o.vt.toFixed(1) + 's)');
  }
  // 10) 반복 운동: 세트가 끝날 때 붙는 '진행 중인 반복' 시간은 정말 진행 중일 때만. 끝 위치처럼 보이는 자세로 쉬거나 화면 밖이면 0
  {
    const x = X('bridge', 'normal'), flat = { ...x.A, K1: [134, 115], K2: [134, 115], F1: [172, 115], F2: [172, 115] }; // 다리를 펴고 누워 쉼 (어깨-골반-무릎이 일직선 = 끝 위치처럼 보임)
    const end = t => { t.active = false; return film(t, [[null, 0.1]]).vt; };
    for (const [name, f] of [['lying flat', flat], ['standing up', STANDING], ['parked at the top', x.B]]) {
      const t = trk('bridge', 'normal'); film(t, [[x.A, 1], [mix(x.A, f), 0.5], [f, 18.5]]);
      const shown = t.vt, total = t.vsec(), o = film(t, [[f, 0.1]]);
      ok(shown === 0 && total === 0 && o.good === false && o.score === null, `bridge, ${name} for the rest of a 20s set: 0s shown, 0s at the end, no form score ("${o.msg}")`);
    }
    // 바른 반복 1회 뒤 화면 밖으로: 자동 일시정지(5초 뒤)에 시간이 더 붙지 않는다
    let t = trk('bridge', 'normal'); film(t, [...one(x), [x.A, 0.5], [mix(x.A, x.B), 2], [x.B, 0.5]]); const v1 = t.vt; film(t, [[null, 5]]);
    ok(t.reps === 1 && t.vsec() === v1 && end(t) === v1, 'left the frame mid-rep: nothing is added at auto-pause (' + v1.toFixed(1) + 's stays)');
    // 세트가 끝나는 순간 올라가 있던 진짜 반복은 지금처럼 인정
    t = trk('bridge', 'normal'); film(t, [...one(x), [x.A, 0.5], [mix(x.A, x.B), 2], [x.B, 1.5]]); const v2 = t.vt, tot = t.vsec();
    ok(tot - v2 > 3.5 && near(end(t), tot, 0.1), 'a rep really in progress at the end still counts: ' + v2.toFixed(1) + ' → ' + tot.toFixed(1) + 's');
    // 90/90: 한 번 넘기고 그대로 앉아 있으면 꼬리 시간 없음
    const h = X('hip9090', 'normal'), th = trk('hip9090', 'normal'); film(th, [[h.A, 2], [mix(h.A, h.B), 3], [h.B, 20]], 'front');
    ok(th.reps === 1 && th.vsec() === th.vt, '90/90: one switch then sitting still → no tail (' + th.vt.toFixed(1) + 's)');
  }
  // 11) 반복 운동을 하고 있지 않을 때: '좋아요' 대신 무엇을 할지 알려 주고(good false · idle), 그동안은 자세 점수에 넣지 않는다
  {
    const x = X('bridge', 'normal');
    let t = trk('bridge', 'normal'), o = film(t, [[x.A, 1], [STANDING, 3]]);
    ok(o.good === false && o.idle === 'pose' && /누워/.test(o.msg), 'bridge, standing 3s into the set → ' + o.msg);
    t = trk('bridge', 'normal'); o = film(t, [[x.A, 5]]); ok(o.good === true && o.idle === null && o.msg === '좋아요! 그대로', 'a short rest in the start pose is not flagged');
    o = film(t, [[x.A, 7]]); ok(o.good === false && o.idle === 'move' && o.msg === C.IDLE_MSG.move, 'no rep for a whole tempo cycle → ' + o.msg);
    o = film(t, [...one(x), [x.A, 0.3]]); ok(o.good === true && o.idle === null && o.reps === 1 && o.score === 100, 'the next valid rep clears it (reps ' + o.reps + ', form ' + o.score + ')');
    t = trk('bridge', 'normal'); o = film(t, [[x.A, 0.5], [mix(x.A, x.B), 2], [x.B, 14]]); ok(o.idle === 'back' && o.msg === C.IDLE_MSG.back, 'parked at the top → ' + o.msg);
    for (const [id, depth] of [['hinge', 0.45], ['splitSquat', 0.45], ['sideAbd', 0.45]]) { // 끝 위치 기준은 그림이 움직이는 폭의 55%쯤이다(v7.1): 그보다 얕은 반복은 세지 않는다
      const y = X(id, 'normal'), ty = trk(id, 'normal'), oy = film(ty, guide(y, 30, depth), EX[id].view);
      ok(oy.reps === 0 && oy.vt === 0 && oy.idle === 'deep' && oy.msg === C.IDLE_MSG.deep && oy.score === null, `${id} at ${depth * 100}% depth for 30s → "${oy.msg}", no reps, no form score`);
    }
    // 템포대로 하는 사람에게는 어느 운동·난이도에서도 뜨지 않는다
    const flagged = [];
    for (const id of C.REPS.filter(k => !EX[k].retired && k !== 'address')) for (const lv of SC.LEVEL_KEYS) {
      const y = X(id, lv), ty = trk(id, lv); let n = 0; ty.clock = 0;
      for (let i = 0; i < 45 * 30; i++) { ty.clock += 1000 / 30; const oy = ty.step(lmV(mix(y.A, y.B)(cyc(ty.clock, y.tp)), EX[id].view), asp, ty.clock); if (oy.good === false) n++; }
      if (n) flagged.push(id + '/' + lv + ' ' + n);
    }
    ok(!flagged.length, 'following the guide is never flagged as idle' + (flagged.length ? ' ✗ ' + flagged.join(', ') : ''));
  }
  // 12) 기준 자세(어드레스 회전·팔로프): 가만히 선 가장 최근 자세가 기준. 걸어 들어오던 모습이 기준으로 남지 않는다
  {
    const man = (s = 1, dx = 0, rot = 1, hands = 0.5) => { // 정면으로 선 사람: s 화면 속 크기, dx 좌우 위치, rot 어깨 폭 비율(몸통 회전), hands 손 높이
      const a = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 })), put = (i, x, y) => a[i] = { x: 0.5 + dx + (x - 0.5) * s, y: 0.55 + (y - 0.55) * s, visibility: 0.99 };
      put(0, .5, .15); put(7, .52, .14); put(8, .48, .14); put(11, .5 + .1 * rot, .3); put(12, .5 - .1 * rot, .3); put(13, .5 + .12 * rot, .42); put(14, .5 - .12 * rot, .42); put(15, .5 + .05 * rot, hands); put(16, .5 - .05 * rot, hands);
      put(23, .56, .55); put(24, .44, .55); put(25, .56, .72); put(26, .44, .72); put(27, .56, .9); put(28, .44, .9);
      return a;
    };
    const play = (id, prep, work, sec = 30) => { // prep: [[자세, 초], ...] 준비 단계 → sec초 운동 (work(t) = 그 순간의 자세)
      const x = X(id, 'normal'), t = C.tracker(id, 'front', { tp: x.tp, per: x.per }); t.active = false; let now = 0, o;
      for (const [f, s] of prep) for (let i = 0; i < s * 30; i++) { now += 1000 / 30; o = t.step(f, 0.75, now); }
      const start = o.start; t.active = true;
      for (let i = 0; i < sec * 30; i++) { now += 1000 / 30; o = t.step(work(i / 30 * 1000), 0.75, now); }
      return { start, reps: t.reps, rej: t.rej, vt: t.vsec(), msg: o.msg };
    };
    const tp = X('address', 'normal').tp, turn = (s = 1, dx = 0) => ms => man(s, dx, 1 - 0.55 * cyc(ms, tp));
    let r = play('address', [[man(), 3]], turn()); ok(r.start === true && r.reps === 4 && r.rej === 0, 'address, set up in place → 4 reps in 30s');
    r = play('address', [[man(1.5), 0.5], [man(), 5]], turn()); ok(r.start === true && r.reps === 4 && r.rej === 0, 'address, first seen 1.5× closer (walking back) → still ' + r.reps + ' reps');
    r = play('address', [[man(1, -0.12), 0.5], [man(), 5]], turn()); ok(r.reps === 4 && r.rej === 0, 'address, first seen off-centre → ' + r.reps + ' reps, ' + r.rej + ' rejected');
    r = play('address', [[man(1.6), 0.5], [man(), 3]], turn()); ok(r.start === true && r.reps === 4, 'address, first seen 1.6× closer → the start gate opens (' + r.start + ')');
    // '바로 시작'으로 기준이 틀린 채 시작해도 운동 중에 바로잡힌다 (몇 초 뒤부터 인정)
    r = play('address', [[man(1.5), 1]], turn()); ok(r.reps >= 2, 'address, started with a base from 1.5× closer → recovers during the set (' + r.reps + ' reps)');
    r = play('address', [[man(1, -0.12), 1]], turn()); ok(r.reps >= 2, 'address, started with an off-centre base → recovers (' + r.reps + ' reps, ' + r.rej + ' rejected)');
    // 진짜 스웨이(돌릴 때마다 골반이 옆으로 밀림)는 그대로 잡힌다
    r = play('address', [[man(), 3]], ms => man(1, 0.09 * cyc(ms, tp), 1 - 0.55 * cyc(ms, tp))); ok(r.reps === 0 && r.rej >= 3 && /스웨이/.test(C.E.sway), 'address with a real sway on every turn is still rejected (' + r.rej + ')');
    // 템포가 가장 느린 하드(끝에서 3초)에서도 돌린 자세가 기준으로 바뀌지 않는다
    { const xh = X('address', 'hard'), t = C.tracker('address', 'front', { tp: xh.tp, per: 1 }); t.active = false; let now = 0; for (let i = 0; i < 90; i++) { now += 1000 / 30; t.step(man(), 0.75, now); } t.active = true; for (let i = 0; i < 50 * 30; i++) { now += 1000 / 30; t.step(man(1, 0, 1 - 0.55 * cyc(i / 30 * 1000, xh.tp)), 0.75, now); } ok(t.reps === 5 && t.rej === 0, 'address hard (3s hold at the end): ' + t.reps + ' reps in 50s'); }
    const press = (s = 1) => () => man(s, 0, 1, 0.38); // 팔로프: 두 손을 가슴 앞에
    r = play('pallof', [[man(1, 0, 1, 0.38), 3]], press()); ok(near(r.vt, 30, 0.5), 'pallof, set up in place → ' + r.vt.toFixed(1) + 's of 30s');
    r = play('pallof', [[man(1.3, 0, 1, 0.38), 0.5], [man(1, 0, 1, 0.38), 5]], press()); ok(near(r.vt, 30, 0.5), 'pallof, first seen 1.3× closer → ' + r.vt.toFixed(1) + 's of 30s (was 0)');
    r = play('pallof', [[man(1, 0, 1, 0.38), 3]], () => man(1, 0, 0.7, 0.38), 5); ok(r.vt < 1.5 && /돌아가요|정면/.test(r.msg), 'pallof with the trunk turned is still flagged → ' + r.msg);
  }
  // 13) 화면의 목표 반복 수(SC.repsIn)는 안내 그림을 그대로 따라 하면 채울 수 있다
  {
    const short = [];
    for (const id of C.REPS.filter(k => !EX[k].retired && k !== 'address')) for (const lv of ['normal', 'hard']) for (const sec of [20, 30, 45, 50, 60, 75]) {
      const y = X(id, lv), t = trk(id, lv), o = film(t, guide(y, sec), EX[id].view), want = SC.repsIn(id, lv, sec);
      if (o.reps < want) short.push(`${id}/${lv} ${sec}s ${o.reps}/${want}`);
    }
    ok(!short.length, 'the rep target shown on screen is reachable at the guide tempo' + (short.length ? ' ✗ ' + short.join(', ') : ''));
  }

  /* ---------- v7.1 카메라 모드: 바른 동작일 때만 진행 ----------
   * 진짜 추적기에 가짜 영상을 넣고, 앱의 1초 눈금과 똑같이 SC.gate → SC.gateStep으로 세트를 돌려 본다 (app.js의 gatedTick이 하는 일).
   * play(id, lv, sec, 사람) → { took 세트가 끝나기까지 걸린 초(끝나지 않으면 null), cs 인정된 초, reps 인정된 반복, act 운동 시간(초), tells 알린 때들, outs, chirps, msgs 알린 말, cred 세트의 인정 시간 } */
  const man71 = (rot = 1, hands = 0.5, dx = 0) => { // 정면으로 선 사람 (어드레스 회전 · 팔로프): rot 어깨 폭 비율, hands 손 높이
    const a = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 })), put = (i, x, y) => a[i] = { x: x + dx, y, visibility: 0.99 };
    put(0, .5, .15); put(7, .52, .14); put(8, .48, .14); put(11, .5 + .1 * rot, .3); put(12, .5 - .1 * rot, .3); put(13, .5 + .12 * rot, .42); put(14, .5 - .12 * rot, .42); put(15, .5 + .05 * rot, hands); put(16, .5 - .05 * rot, hands);
    put(23, .56, .55); put(24, .44, .55); put(25, .56, .72); put(26, .44, .72); put(27, .56, .9); put(28, .44, .9);
    return a;
  };
  let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 - 0.5; };
  const shake = (l, amp) => (amp ? l.map(q => ({ x: q.x + rnd() * 2 * amp, y: q.y + rnd() * 2 * amp, visibility: q.visibility })) : l);
  // 사람: ms(세트가 시작되고 지난 시간, 준비 중에는 음수) → 관절(또는 null). 기본은 그 운동의 안내 그림을 그대로 따라 하는 사람
  //   k 느리게(1.2 = 20% 느림) · depth 깊이 · enter 버티기 자세로 들어가는 시간(ms) · jit 떨림(화면 대비) · drop [주기, 길이](ms) 영상 끊김 · rel [주기, 길이, 풀린 자세] 버티다 잠깐 풀기 · bad 자세 바꾸기 · still 가만히
  const person = (id, lv, o = {}) => {
    const x = X(id, lv), view = EX[id].view, tp = SC.figTp(id, lv), stays = SC.figStays(id, lv), depth = o.depth == null ? 1 : o.depth;
    const F = p => (id === 'address' ? man71(1 - 0.55 * p) : id === 'pallof' ? man71(1, 0.38) : lmV(o.bad ? o.bad(mix(x.A, x.B)(p)) : mix(x.A, x.B)(p), view));
    return ms => {
      if (o.drop && ms > 0 && ms % o.drop[0] < o.drop[1]) return null;
      let p = 0;
      if (o.rel && ms > 3000 && ms % o.rel[0] < o.rel[1]) return shake(lmV(o.rel[2], view), o.jit);
      if (ms > 0 && !o.still) p = stays ? Math.min(1, ms / (o.enter || 1200)) * depth : (o.lo || 0) + (1 - (o.lo || 0)) * cyc(ms / (o.k || 1), tp) * depth; // lo = 시작 자리로 다 돌아오지 않는 사람
      const l = shake(o.pose ? lmV(o.pose, view) : F(p), o.jit);
      return o.post ? o.post(l, p) : l; // post = 관절 손질(어깨선 돌리기 · 좌우 바꾸기 · 가리기)
    };
  };
  const play = (id, lv, sec, who, max = sec * 4, fps = 30) => { // fps = 가짜 영상의 초당 장 수 (가만히 있는 긴 영상은 10장으로 줄여 돌린다)
    const x = X(id, lv), t = C.tracker(id, EX[id].view, { tp: x.tp, per: x.per, key: SC.moveKey(id, lv) }), rep = C.REPS.includes(id), target = rep ? SC.repsIn(id, lv, sec) || 0 : 0;
    let now = 0, fb = null, at = 0, left = sec, cs = 0, s = { left: sec, dry: 0, stall: 0, told: false }, seen = 0, vs = 0;
    const r = { took: null, tells: [], outs: [], chirps: 0, msgs: [], act: 0, target, start: null, undos: 0, peak: 0 };
    const gate = () => SC.gate({ cam: true, state: 'on', file: false, age: 0, phase: 'work', rep, target, reps: t.reps, fb });
    t.active = false; for (let i = 0; i < 2 * fps; i++) { now += 1000 / fps; fb = t.step(who(-1), asp, now); } r.start = fb.start; // 준비 2초: 시작 자세
    t.active = true; const t0 = now;
    for (let i = 1; i <= max && r.took == null; i++) {
      for (let f = 0; f < fps && r.took == null; f++) { // 프레임마다: 판정 → 세트 시계 → (시간 세트) 시계가 채운 초만큼 남은 시간이 준다
        now += 1000 / fps; fb = t.step(who(now - t0), asp, now);
        const g = gate();
        if (g.undo && (at > 0 || cs > 0)) { r.peak = Math.max(r.peak, cs); r.act -= cs; s.dry += cs; left = sec; at = 0; cs = seen = 0; r.undos++; } // 세트의 첫머리를 무른다 (app.js gateUndo와 같게)
        at = SC.setClock(at, 1000 / fps, g.kind, g.kind === 'time' && !g.go, (sec - left) * 1000);
        if (g.kind === 'time') for (let k = SC.creditDue(at, sec, left); k > 0; k--) { left--; cs++; r.act++; if (left <= 0) r.took = +((now - t0) / 1000).toFixed(1); }
      }
      if (r.took != null) break;
      const g = gate(), mark = rep ? t.reps : cs; // 1초 눈금: 서 있는 시간과 알림, 반복 세트의 끝
      if (g.kind === 'reps' && t.vt > vs) { r.act += t.vt - vs; vs = t.vt; }
      const n = SC.gateStep({ ...s, left: rep ? s.left : left }, g, { credited: mark > seen, auto: false }); seen = mark;
      if (n.chirp) r.chirps++;
      if (n.cue === 'tell') { r.tells.push(i); r.msgs.push(g.msg); } if (n.cue === 'out') r.outs.push(i);
      s = n; if (n.end) r.took = i;
    }
    return Object.assign(r, { cs, left: rep ? s.left : left, at, reps: t.reps, rej: t.rej, why: t.why, fb, cred: SC.setCredit({ rep, sec, cs, reps: t.reps, target }) });
  };
  // 줄인 것: 14)의 세트 시간은 넷(20 · 30 · 45 · 60초)에서 짧은 것 하나와 긴 것 하나로. 목표 횟수가 세트 시간마다 채워지는지는 13)이 여섯 가지 시간으로 본다
  const B2 = C.REPS.filter(k => !EX[k].retired), B1 = live.filter(k => !C.REPS.includes(k)), SECS = [20, 45];
  ok(B2.length === 13 && B1.length === 15 && live.length === 28, '28가지 가운데 반복으로 진행하는 운동 13가지(B2), 인정된 시간으로 진행하는 운동 15가지(B1)');
  // 추적기가 더한 값 lead: 움직임을 보는 시간 운동(오픈북 · 와이퍼 · 네발 회전)에서 세트의 첫 움직임이 아직 안 보였는가. 그 밖의 운동과 준비 중에는 늘 false
  {
    const x = X('openBook', 'normal'), t = trk('openBook', 'normal', false); let o = film(t, [[x.A, 1]], 'front'); ok(o.lead === false, '준비 중에는 lead가 아니다');
    t.active = true; o = film(t, [[x.A, 2]], 'front'); ok(o.lead === true && o.good === true && o.vt === 0, '세트를 시작해 아직 움직이지 않은 2초: 추적기는 good이지만 lead (인정 시간은 아직 0)');
    o = film(t, guide(x, 8), 'front'); ok(o.lead === false && o.good === true && o.vt > 7, '움직임이 보이면 lead가 풀리고 그동안의 시간도 돌려받는다 (' + o.vt.toFixed(1) + '초)');
    const t2 = trk('openBook', 'normal'); o = film(t2, [[x.A, 6]], 'front'); ok(o.lead === true && o.good === false && o.idle === 'move', '끝내 움직이지 않으면 인정이 멈춘다(good false · "' + o.msg + '")');
    ok(film(trk('plank', 'normal'), [[EX.plank.B, 2]]).lead === false && film(trk('ppt', 'normal'), [[EX.ppt.A, 2]]).lead === false && film(trk('bridge', 'normal'), [[EX.bridge.A, 2]]).lead === false, '버티기 · 자세만 보는 운동 · 반복 운동은 lead가 없다');
  }
  // 14) 안내 그림을 그대로 따라 하는 사람은 모든 운동 · 난이도에서 계획한 시간쯤에 세트를 끝낸다 (버티기: 몇 초 안, 반복: 계획 시간 + 한 번 안)
  {
    const bad = [], warn = []; let worstH = 0, worstR = 0;
    for (const id of B1) for (const lv of SC.LEVEL_KEYS) for (const sec of SECS) {
      const r = play(id, lv, sec, person(id, lv));
      if (r.start === false) bad.push(`${id}/${lv} 시작 자세 아님`);
      if (r.took == null || r.took > sec + 3 || r.cs !== sec || r.cred !== sec || r.act !== sec) bad.push(`${id}/${lv} ${sec}s → ${r.took}s (인정 ${r.cs}, 운동 시간 ${r.act})`);
      if (r.tells.length || r.outs.length) warn.push(`${id}/${lv} ${sec}s 알림 ${r.tells}`);
      worstH = Math.max(worstH, (r.took || 999) - sec);
    }
    ok(!bad.length, `버티기 · 시간 운동 15가지 × 난이도 3 × 세트 시간 ${SECS.length}: 바르게 하면 계획 시간 + 3초 안에 끝나고 인정 시간 = 세트 시간 (가장 늦은 것 +${worstH}초)` + (bad.length ? ' ✗ ' + bad.slice(0, 6).join(' | ') : ''));
    ok(!warn.length, '그동안 한 번도 "서 있다"고 알리지 않는다' + (warn.length ? ' ✗ ' + warn.slice(0, 6).join(' | ') : ''));
    const bad2 = [], warn2 = [];
    for (const id of B2) for (const lv of SC.LEVEL_KEYS) for (const sec of SECS) {
      const x = X(id, lv), T = x.tp.reduce((a, b) => a + b, 0), one1 = T / x.per, r = play(id, lv, sec, person(id, lv));
      if (r.start === false) bad2.push(`${id}/${lv} 시작 자세 아님`);
      if (r.took == null || r.took > sec + one1 + 1 || r.reps < r.target || r.cred !== sec) bad2.push(`${id}/${lv} ${sec}s 목표 ${r.target} → ${r.took}s (${r.reps}회, 거부 ${r.rej} ${r.why})`);
      if (r.tells.length || r.outs.length || r.rej) warn2.push(`${id}/${lv} ${sec}s 알림 ${r.tells} 거부 ${r.rej}`);
      if (r.act > (r.took || 0) + 1 || r.act < r.target * one1 * 0.8) bad2.push(`${id}/${lv} ${sec}s 운동 시간 ${r.act.toFixed(1)}s / 걸린 ${r.took}s`);
      worstR = Math.max(worstR, ((r.took || 999) - sec) / one1);
    }
    ok(!bad2.length, `반복 운동 13가지 × 난이도 3 × 세트 시간 ${SECS.length}: 안내 박자대로 하면 계획 시간 + 한 번 안에 목표를 채우고 인정 시간 = 세트 시간 (가장 늦은 것: 계획 시간 + ${worstR.toFixed(2)}번)` + (bad2.length ? ' ✗ ' + bad2.slice(0, 8).join(' | ') : ''));
    ok(!warn2.length, '그동안 거부된 반복도 "서 있다"는 알림도 없다' + (warn2.length ? ' ✗ ' + warn2.slice(0, 6).join(' | ') : ''));
  }
  // 15) 가만히 있는 사람 · 시작 자세가 아닌 사람: 세트가 끝나지 않고, 인정도 운동 시간도 0, 무엇을 할지 듣고, 30초 뒤 빠져나갈 길을 듣는다
  {
    const bad = [];
    for (const id of live) for (const lv of SC.LEVEL_KEYS) {
      const rep = C.REPS.includes(id), sec = 30;
      for (const [who, name] of [[person(id, lv, { pose: id === 'hinge' || id === 'sldl' || id === 'wallSit' || id === 'wrist' || id === 'splitSquat' ? LYING : STANDING }), '엉뚱한 자세'], [person(id, lv, { still: true }), '시작 자세로 가만히'], [() => null, '화면에 없음']]) {
        const r = play(id, lv, sec, who, 100, 10); // 줄인 것: 100초짜리 가만히 있는 영상은 초당 10장 (장마다 같은 그림이다. 초당 30장으로는 19)의 표가 떨림과 함께 본다)
        // 시작 그림이 곧 버티는 자세인 운동(플랭크 등: 가만히 있는 것이 운동이다)과 움직임이 화면에 안 보이는 시간 운동(골반 말기 · 호흡 등)은 그 자세로 가만히 있으면 인정된다 → 아래에서 따로 적는다
        if (!rep && name === '시작 자세로 가만히' && r.took != null) continue;
        if (r.took != null || r.cred !== 0 || r.act !== 0) bad.push(`${id}/${lv} ${name}: 끝남 ${r.took} 인정 ${r.cred} 운동 시간 ${r.act}`);
        // 알릴 말은 코치의 문구. 움직임을 보는 운동의 첫 알림(3초째)만은 소리뿐일 수 있다: 추적기가 바로 그때 '동작을 시작해요'로 바꾸고, 화면이 그 문구를 따로 읽어 준다
        else if (!r.tells.length || !r.outs.includes(30) || !r.outs.includes(60) || r.msgs.slice((C.POSE[id] || {}).mv ? 1 : 0).some(m => !m) || /좋아요/.test(r.msgs.join())) bad.push(`${id}/${lv} ${name}: 알림 ${r.tells} 길 안내 ${r.outs} "${r.msgs[0]}"`);
      }
    }
    ok(!bad.length, '모든 운동 · 난이도: 화면에 없거나, 엉뚱한 자세거나, (움직여야 하는 운동에서) 시작 자세로 가만히 있으면 100초가 지나도 세트가 끝나지 않고 인정 0 · 운동 시간 0, 할 일을 듣고 30초 · 60초에 빠져나갈 길을 듣는다' + (bad.length ? ' ✗ ' + bad.slice(0, 8).join(' | ') : ''));
    // 시작 그림의 자세로 가만히 있어도 시간이 가는 운동을 적어 둔다: 그 자세가 곧 버티는 자세인 세 가지(가만히 있는 것이 운동)와, 움직임이 화면에 안 보여 자세만 보는 네 가지(coach.js의 POSE 설명)
    const lenient = B1.filter(id => play(id, 'normal', 30, person(id, 'normal', { still: true }), 60).took != null);
    ok(String(lenient) === 'ppt,breath9090,hipFlexor,plank,pallof,wrist,child', '시작 그림의 자세로 가만히 있어도 시간이 가는 운동: 버티기 셋(hipFlexor · plank · wrist) + 움직임이 화면에 안 보이는 넷(ppt · breath9090 · pallof · child). 사이드 플랭크는 골반을 바닥에 내려놓은 시작 그림으로는 가지 않는다 → ' + lenient.join(' · '));
    const mvs = B1.filter(id => (C.POSE[id] || {}).mv);
    // 세트의 첫머리(그림이 처음 가는 구간 + 1초)는 '시작'과 함께 시계가 가지만, 그동안 움직임이 없으면 무른다 → 가만히 있는 사람은 1초도 얻지 못하고, 서고 3초 뒤에 '동작을 시작해요'
    ok(String(mvs) === 'catCow,openBook,hipIR,tRot' && mvs.every(id => SC.LEVEL_KEYS.every(lv => { const q = play(id, lv, 30, person(id, lv, { still: true }), 60); return q.took == null && q.cs === 0 && q.act === 0 && q.left === 30 && q.at === 0 && q.undos === 1 && q.peak >= 2 && q.peak <= 8 && q.tells[0] >= 6 && q.tells[0] <= 11 && q.msgs[0] === C.IDLE_MSG.move; })), '움직임을 보는 시간 운동(캣카우 · 오픈북 · 와이퍼 · 네발 회전): 가만히 있으면 세트의 첫머리 몇 초가 갔다가 처음으로 되돌아간다(인정 0 · 운동 시간 0 · 남은 시간 그대로) → "' + C.IDLE_MSG.move + '"');
    ok(SC.LEVEL_KEYS.every(lv => play('ppt', lv, 30, person('ppt', lv, { still: true }), 60).took != null === (lv !== 'hard')) && C.POSE['ppt@hard'].mv && !C.POSE.ppt.mv, '골반 말기: 이지 · 보통은 화면에서 움직임이 안 보여 자세만 본다. 하드(한 발 떼기)는 다리가 움직여야 간다');
    let r = play('plank', 'normal', 30, person('plank', 'normal', { pose: EX.proneY.A }), 70); ok(r.took == null && r.cs === 0 && r.act === 0 && r.tells[0] === 3 && /팔꿈치/.test(r.msgs[0]) && r.outs.includes(30), '플랭크인데 엎드려만 있음(시작 자세 그대로) → 3초째 "' + r.msgs[0] + '"');
    r = play('bridge', 'normal', 30, person('bridge', 'normal', { pose: STANDING }), 40); ok(/누워/.test(r.msgs[0]) && r.tells[0] <= 5, '브릿지인데 서 있음 → ' + r.tells[0] + '초째 "' + r.msgs[0] + '"');
    r = play('bridge', 'normal', 30, person('bridge', 'normal', { still: true }), 40); ok(r.msgs[0] === C.IDLE_MSG.move && r.tells[0] <= X('bridge', 'normal').tp.reduce((a, b) => a + b, 0) + 6, '브릿지 시작 자세로 누워만 있음 → ' + r.tells[0] + '초째 "' + r.msgs[0] + '"');
    r = play('wallSit', 'normal', 30, person('wallSit', 'normal', { still: true }), 40); ok(r.tells[0] === 3 && /굽혀/.test(r.msgs[0]), '벽 앉기인데 서 있기만 함 → 3초째 "' + r.msgs[0] + '"');
    r = play('plank', 'normal', 30, () => null, 40); ok(r.tells[0] === 3 && /화면/.test(r.msgs[0]), '아무도 안 보임(한 번도 인식되지 않은 채 시작) → 3초째 "' + r.msgs[0] + '"');
  }
  // 16) 틀린 자세는 세트를 앞으로 보내지 않고, 고칠 것을 알려 준다 (처진 플랭크 · 거의 안 굽힌 벽 앉기 · 허리가 꺾인 브릿지 · 너무 빠른 반복)
  {
    let r = play('plank', 'normal', 30, person('plank', 'normal', { bad: f => ({ ...f, P: [86, 116] }) }), 70);
    ok(r.took == null && r.cs === 0 && r.act === 0 && r.msgs[0] === C.E.sag && r.outs.includes(30), '처진 플랭크: 시간이 가지 않고 → "' + r.msgs[0] + '"');
    r = play('wallSit', 'easy', 30, person('wallSit', 'easy', { pose: sitAt(150) }), 70);
    ok(r.took == null && r.cs === 0 && r.act === 0 && r.msgs[0] === C.E.sitLower, '거의 안 굽힌 벽 앉기(150도): 시간이 가지 않고 → "' + r.msgs[0] + '"');
    r = play('wallSit', 'easy', 30, person('wallSit', 'easy', { pose: sitAt(120) }), 70); ok(r.took === 30 || r.took === 31, '120도로 앉으면 그대로 간다 (' + r.took + '초)');
    // 허리가 꺾인 브릿지: 엉덩이를 어깨–무릎 선보다 훨씬 높이 밀어 올림
    const arch = f => ({ ...f, P: [f.P[0], f.P[1] - 6 * Math.max(0, (EX.bridge.A.P[1] - f.P[1]) / (EX.bridge.A.P[1] - EX.bridge.B.P[1]))] });
    ok(C.RULES.bridge(C.build(lm(arch(EX.bridge.B)), asp)).errs.includes('arch') && !C.RULES.bridge(C.build(lm(EX.bridge.B), asp)).errs.length, '허리가 꺾인 브릿지 자세를 추적기가 알아본다 (바른 끝 자세는 오류 없음)');
    r = play('bridge', 'normal', 30, person('bridge', 'normal', { bad: arch }), 70);
    ok(r.took == null && r.reps === 0 && r.rej >= 5 && r.why === C.E.arch && r.cred === 0 && r.act === 0 && r.outs.includes(30), `허리가 꺾인 브릿지: 한 번도 세지 않고(거부 ${r.rej}번) 이유는 "${r.why}", 30초 뒤 빠져나갈 길`);
    r = play('bridge', 'normal', 30, person('bridge', 'normal', { k: 0.25 }), 70);
    ok(r.took == null && r.reps === 0 && r.rej >= 10 && r.why === C.WHY_FAST && r.act === 0 && r.outs.includes(30), `너무 빠른 브릿지(안내의 4배 빠르기: 1.9초에 한 번): 세지 않고(거부 ${r.rej}번) "${r.why}"`);
    r = play('hinge', 'normal', 30, person('hinge', 'normal', { depth: 0.5 }), 70);
    ok(r.took == null && r.reps === 0 && r.msgs.includes(C.IDLE_MSG.deep), '절반만 숙이는 힙힌지: 세지 않고 → "' + C.IDLE_MSG.deep + '"');
    // 차일드 포즈(v7.1에 버티는 자세 판정을 더했다): 서 있거나 다리를 펴고 엎드린 사람은 가지 않고, 그림의 자세(A · B)는 간다
    for (const [name, f] of [['서 있음', STANDING], ['다리를 펴고 엎드림', EX.proneY.A], ['플랭크', EX.plank.B]]) { r = play('child', 'easy', 30, person('child', 'easy', { pose: f }), 40); ok(r.took == null && r.cs === 0 && /엎드려/.test(r.msgs[0]), '차일드 포즈인데 ' + name + ': 시간이 가지 않고 → "' + r.msgs[0] + '"'); }
    ok([EX.child.A, EX.child.B].every(f => play('child', 'easy', 30, person('child', 'easy', { pose: f }), 40).took === 30), '차일드 포즈: 그림의 시작 · 끝 자세는 그대로 인정');
    r = play('sidePlank', 'normal', 30, person('sidePlank', 'normal', { bad: f => ({ ...f, P: [100, 112] }) }), 40);
    ok(r.took == null && r.cs === 0 && /골반/.test(r.msgs[0]), '골반이 처진 사이드 플랭크: 시간이 가지 않고 → "' + r.msgs[0] + '"');
  }
  // 17) 바르게 하는 사람은 조금 서툴러도 갇히지 않는다: 관절 떨림(화면의 1~2%), 0.3초 끊김, 안내보다 20% 느린 반복, 1초 안쪽으로 풀린 버티기
  {
    const bad = [], note = [];
    // 줄인 것: 떨림 1% · 0.3초 끊김 · 20% 느리게를 하나씩 보던 세 줄은 19)의 표로 옮겼다(더 센 값으로, 조건마다 한 칸씩). 여기서는 가장 센 두 가지만 예전 막대 그림(초당 30장)으로 본다
    const cases = [['떨림 2%', { jit: 0.02 }, 2.5], ['떨림 1% + 끊김 + 20% 느리게', { jit: 0.01, drop: [5000, 300], k: 1.2 }, 2]];
    for (const [name, o, slack] of cases) for (const lv of SC.LEVEL_KEYS) {
      for (const id of B2) { // 반복: 목표를 채운다. 느리게 하면 그만큼 늦게 끝나되(× k) 넉넉히 한두 번 안
        const x = X(id, lv), one1 = x.tp.reduce((a, b) => a + b, 0) / x.per, sec = 45, k = o.k || 1, r = play(id, lv, sec, person(id, lv, o), 400);
        if (r.took == null || r.took > sec * k + one1 * k * (1 + slack) + 2) bad.push(`${name} ${id}/${lv}: ${r.took}s (목표 ${r.target}, ${r.reps}회, 거부 ${r.rej} ${r.why})`);
        else if (r.rej) note.push(`${name} ${id}/${lv} 거부 ${r.rej}`);
      }
      for (const id of B1) { // 시간 운동: 몇 초 안에 끝난다 (느리게는 시간 운동에 뜻이 없다)
        const sec = 30, r = play(id, lv, sec, person(id, lv, o), 200);
        if (r.took == null || r.took > sec + 3 + 4 * slack) bad.push(`${name} ${id}/${lv}: ${r.took}s (인정 ${r.cs})`);
      }
    }
    ok(!bad.length, '모든 운동 · 난이도 × ' + cases.map(c => c[0]).join(' / ') + ': 세트가 끝난다' + (bad.length ? ' ✗ ' + bad.slice(0, 10).join(' | ') : ''));
    console.log('     (떨림 · 끊김 속에서 거부된 반복이 있었던 경우 ' + note.length + '건' + (note.length ? ': ' + note.slice(0, 6).join(', ') : '') + ')');
    // 풀린 자세: 그 자세로 가만히 있으면 인정되지 않는 자세 (엎드림 · 벽에 기대 섬 · 골반이 처짐 · 두 발로 섬 · 일어섬 · 팔을 내림)
    const REL = { plank: EX.proneY.A, wallSit: EX.wallSit.A, sidePlank: { ...EX.sidePlank.B, P: [100, 112] }, singleLeg: EX.singleLeg.A, hipFlexor: STANDING, wrist: STANDING };
    for (const id in REL) {
      const dead = play(id, 'normal', 30, person(id, 'normal', { pose: REL[id] }), 40);
      if (dead.took != null || dead.cs) bad.push(`${id}: 풀린 자세가 인정됨`);
      const r = play(id, 'normal', 30, person(id, 'normal', { rel: [7000, 800, REL[id]] }), 120);
      if (r.took == null || r.took > 34 || r.tells.length) bad.push(`풀림 0.8초 ${id}: ${r.took}s 알림 ${r.tells}`);
    }
    ok(!bad.length, '버티다 0.8초 풀렸다 다시 잡는 것(7초마다)은 서지 않는다: 추적기가 1초까지 이어 준다 (' + Object.keys(REL).join(' · ') + ')' + (bad.length ? ' ✗ ' + bad.slice(-7).join(' | ') : ''));
    const r = play('plank', 'normal', 30, person('plank', 'normal', { rel: [10000, 4000, EX.proneY.A] }), 120);
    ok(r.took != null && r.took >= 39 && r.took <= 46 && r.cs === 30 && r.act === 30 && r.chirps >= 2, `플랭크를 10초마다 4초씩 풀면 그만큼 늦게 끝난다: ${r.took}초 (인정 30초 · 운동 시간 30초 · 다시 잡을 때 높은 소리 ${r.chirps}번)`);
  }
  // 18) v7.1 검토 반영: 바르게 하는 사람이 판정 때문에 갇히던 경우들
  {
    // 와이퍼: 움직임은 '지나간 자리의 폭'으로 본다. 시작 자리로 다 돌아오지 않아도(10~20%), 폭이 절반이어도(뻣뻣한 고관절), 떨려도 세트가 제시간에 끝난다
    const bad = [];
    for (const lv of SC.LEVEL_KEYS) for (const [name, o] of [['10%까지만 돌아옴', { lo: 0.1 }], ['20%까지만 돌아옴', { lo: 0.2 }], ['20% + 떨림 1%', { lo: 0.2, jit: 0.01 }], ['폭 절반', { depth: 0.5 }], ['폭 절반 + 떨림 1%', { depth: 0.5, jit: 0.01 }]]) {
      seed = 11; const r = play('hipIR', lv, 45, person('hipIR', lv, o), 180);
      if (r.took == null || r.took > 48 || r.tells.length) bad.push(`${lv} ${name}: ${r.took}s 알림 ${r.tells}`);
    }
    ok(!bad.length, '와이퍼: 시작 자리로 다 돌아오지 않거나 절반 폭으로 해도 갇히지 않는다 (움직임은 지나간 자리의 폭으로 본다)' + (bad.length ? ' ✗ ' + bad.slice(0, 5).join(' | ') : ''));
    // 움직임을 보는 운동: 멈추면 그 템포의 가장 긴 멈춤 + 3.5초(+ 이어 주는 1초) 안에 인정이 멈춘다. 번갈아 하는 와이퍼는 가려진 쪽 차례를 기다려 한 템포 + 3초
    for (const id of ['openBook', 'tRot', 'catCow', 'hipIR']) {
      const x = X(id, 'normal'), T = x.tp.reduce((a, b) => a + b, 0), lim = id === 'hipIR' ? T + 3 : Math.max(x.tp[1], x.tp[3]) + 3.5, t = trk(id, 'normal');
      let o = film(t, guide(x, 20), EX[id].view); const v0 = o.vt; o = film(t, [[x.A, lim + 5]], EX[id].view);
      ok(near(v0, 20, 0.5) && o.good === false && o.idle === 'move' && o.vt - v0 <= lim + 2 && o.vt - v0 >= lim - 1, `${id}: 20초 따라 하다 멈추면 ${(o.vt - v0).toFixed(1)}초 뒤 인정이 멈춘다 (기준 ${lim}초 + 이어 주는 1초. 멈추며 시작 자세로 돌아간 것도 움직임이다)`);
    }
    // 관절 떨림(화면의 1%)만으로는 '움직였다'가 되지 않는다: 가만히 있는 사람은 떨림 속에서도 인정 0 (움직임의 폭을 작게 보는 와이퍼 · 캣카우도)
    { const bad = [];
      for (const id of ['hipIR', 'catCow', 'openBook', 'tRot']) for (const lv of SC.LEVEL_KEYS) { seed = 3; const r = play(id, lv, 30, person(id, lv, { still: true, jit: 0.01 }), 90); if (r.took != null || r.cs || r.act) bad.push(`${id}/${lv}: 인정 ${r.cs}초`); }
      ok(!bad.length, '움직임을 보는 운동: 가만히 있는 사람은 관절이 1% 떨려도 인정되지 않는다' + (bad.length ? ' ✗ ' + bad.join(' | ') : '')); }
    // 지켜볼 관절(캣카우의 머리)이 안 보이면 움직임을 따지지 않는다: 자세만 보는 운동처럼 인정한다
    { const hide = l => l.map((q, i) => (i === 0 || i === 7 || i === 8 ? { ...q, visibility: 0.1 } : q));
      const r = play('catCow', 'normal', 30, person('catCow', 'normal', { still: true, post: hide }), 60);
      ok(r.took != null && r.took <= 31 && r.cs === 30 && !r.undos, '캣카우: 머리가 화면에서 안 보이면 움직임을 따지지 않는다 (판정할 수 없는 것으로 막지 않는다)'); }
    // 몸통을 돌리는 운동: 어깨선이 60도 돌아(다른 방향처럼 보여도) 세트가 서지 않는다. 어깨선의 회전만 더한 사람(막대 그림은 두 어깨가 한 점이라 이 효과가 없다)
    const W = 0.7, tor = l => Math.hypot(((l[11].x + l[12].x) - (l[23].x + l[24].x)) / 2 * asp, ((l[11].y + l[12].y) - (l[23].y + l[24].y)) / 2);
    const sideRot = deg => (l, p) => { const d = W * tor(l) * Math.sin(deg * Math.PI / 180 * p), ux = (l[11].x - l[23].x) * asp, uy = l[11].y - l[23].y, n = Math.hypot(ux, uy) || 1, px = -uy / n, py = ux / n, k = py < 0 ? 1 : -1;
      const o = l.map(q => ({ ...q })); o[11] = { ...o[11], x: o[11].x + k * px * d / asp, y: o[11].y + k * py * d }; return o; }; // 옆모습: 위쪽 어깨가 몸통에 수직으로 들린다
    const frontRot = deg => (l, p) => { const k = Math.cos(deg * Math.PI / 180 * p), mx = (l[11].x + l[12].x) / 2, my = (l[11].y + l[12].y) / 2, dx = (l[11].x - l[12].x) * asp, dy = l[11].y - l[12].y, n = Math.hypot(dx, dy) || 1, h = W * tor(l) / 2 * k;
      const o = l.map(q => ({ ...q })); o[11] = { ...o[11], x: mx + dx / n * h / asp, y: my + dy / n * h }; o[12] = { ...o[12], x: mx - dx / n * h / asp, y: my - dy / n * h }; return o; }; // 앞모습(옆으로 누움): 쌓여 있던 두 어깨가 겹쳐 보인다
    { const bad = [], views = new Set();
      for (const [id, mk] of [['tRot', sideRot], ['openBook', frontRot], ['wgs', sideRot]]) for (const lv of SC.LEVEL_KEYS) {
        const x = X(id, lv), one1 = x.tp.reduce((a, b) => a + b, 0), r = play(id, lv, 45, person(id, lv, { post: mk(60) }), 180);
        views.add(C.view(C.build(mk(60)(lmV(x.B, EX[id].view), 1), asp)) !== EX[id].view);
        if (r.took == null || r.took > 45 + one1 + 1 || r.tells.length || r.rej) bad.push(`${id}/${lv}: ${r.took}s 알림 ${r.tells} "${r.msgs[0] || ''}"`);
      }
      ok(!bad.length && String([...views]) === 'true', '네발 흉추 회전 · 오픈북 · 월드 그레이티스트: 가슴을 60도 열어 어깨선이 다른 방향처럼 보여도 "돌아서 주세요" 없이 세트가 끝난다' + (bad.length ? ' ✗ ' + bad.join(' | ') : ''));
      // 처음부터 엉뚱한 방향이면 여전히 가지 않는다 (맞는 방향으로 한 번도 보인 적이 없다)
      const t = C.tracker('tRot', 'side', { tp: X('tRot', 'normal').tp }); let o; t.active = true; for (let i = 0; i < 90; i++) o = t.step(front, 0.75, i * 33);
      ok(o.ok === false && /옆면/.test(o.msg) && o.good === false, '네발 흉추 회전: 처음부터 카메라를 정면으로 보고 있으면 방향 안내가 나온다 → ' + o.msg); }
    // 옆으로 누워 하는 동작과 팔로프: 등을 카메라 쪽으로 해도(반대쪽을 하려고 돌아누움) 된다. 고관절 전환 · 어드레스는 정면이어야 한다
    { const swapLR = l => { const o = l.map(q => ({ ...q })); for (const [a, b] of [[11, 12], [13, 14], [15, 16], [23, 24], [25, 26], [27, 28], [7, 8]]) { o[a] = { ...l[b] }; o[b] = { ...l[a] }; } return o; };
      const run1 = id => play(id, 'normal', 30, person(id, 'normal', { post: swapLR }), 60);
      const okIds = ['sidePlank', 'openBook', 'sideAbd', 'pallof'].filter(id => { const r = run1(id); return r.fb.view === 'back' && r.start !== false && r.took != null && r.took <= 30 + 8; });
      const no = ['hip9090', 'address'].filter(id => run1(id).took == null);
      ok(String(okIds) === 'sidePlank,openBook,sideAbd,pallof' && String(no) === 'hip9090,address', '등을 카메라 쪽으로 해도 되는 동작: 사이드 플랭크 · 오픈북 · 옆으로 누워 다리 들기 · 팔로프(기준 자세도 그 방향으로 잡는다) → ' + okIds.join(' · ')); }
    // 끝 위치 기준: 안내 그림이 움직이는 폭의 70%만 가도 인정된다 (설명이 '허리가 뜨기 직전까지만'인 데드버그 등). 절반도 안 가면 여전히 세지 않는다
    { const bad = [];
      for (const id of ['deadbug', 'reverseCrunch', 'sideAbd', 'sldl', 'rockback', 'splitSquat', 'bridge', 'hinge', 'birdDog']) for (const lv of SC.LEVEL_KEYS) {
        const x = X(id, lv), one1 = x.tp.reduce((a, b) => a + b, 0) / x.per, r = play(id, lv, 45, person(id, lv, { depth: 0.7 }), 180), h = play(id, lv, 30, person(id, lv, { depth: 0.4 }), 40);
        if (r.took == null || r.took > 45 + one1 + 1 || r.rej) bad.push(`${id}/${lv} 70%: ${r.took}s 거부 ${r.rej}`);
        if (h.took != null || h.reps) bad.push(`${id}/${lv} 40%: ${h.reps}회`);
      }
      ok(!bad.length, '반복 운동의 끝 위치 기준: 그림의 70%까지 가면 인정되고 40%로는 세지 않는다 (데드버그 · 리버스 크런치 · 다리 들기 · 한발 힙힌지 · 락백 · 스플릿 스쿼트 · 브릿지 · 힙힌지 · 버드독)' + (bad.length ? ' ✗ ' + bad.slice(0, 6).join(' | ') : ''));
      seed = 7; const n = SC.LEVEL_KEYS.reduce((a, lv) => a + play('reverseCrunch', lv, 45, person('reverseCrunch', lv, { jit: 0.01 }), 180).rej, 0);
      ok(n === 0, '리버스 크런치: 끝 기준을 낮춰도 관절 떨림(1%)만으로 "너무 빠른 반복"이 세어지지 않는다 (두 기준 사이 10도)'); }
  }
  /* ---------- 19) v7.1 판정 여유: 바르게 하는 사람은 통과하고(반쪽 1), 운동하지 않는 사람은 통과하지 못한다(반쪽 2) ----------
   * 카메라가 이끄는 세트는 인정된 만큼만 앞으로 간다. 규칙이 조금만 빡빡해도 바르게 하는 사람이 끝나지 않는 세트 앞에 누워 있게 되므로, 여유를 표로 못 박아 둔다.
   * 사람은 그 운동의 그림(A · B)으로 만든 3차원 몸이고, 카메라는 그 몸을 조건대로(기울기 · 화면 비율 · 크기 · 돌아섬 · 떨림 · 끊김 …) 찍어 진짜 추적기에 넣는다. 세트는 앱과 같은 순서로 돈다(SC.gate → SC.setClock → SC.creditDue, 1초마다 SC.gateStep).
   * 표의 칸마다 단언한다. 통과하지 못하는 칸은 이름 붙인 예외(EXC1 · EXC2 · EXC3 · EXC4 · KEEP · CANT)로만 둘 수 있고, 예외는 '아직 예외인가'를 단언한다(규칙이 나아지면 여기서 알게 된다).
   * COACH_SWEEP=1 node tests/coach.test.js 로 표 전체를 본다. 가짜 관절로 한 확인이다: 진짜 영상의 인식 오차는 여기에 없다 */
  {
    const SHOW = !!process.env.COACH_SWEEP, LV = SC.LEVEL_KEYS, t19 = Date.now(); let frames19 = 0;
    // 난수: Math.imul로 만든 32비트 생성기 (씨앗이 같으면 늘 같은 값. 53비트를 넘지 않고, 주기는 2^32)
    const rng = s0 => { let a = s0 >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let v = a; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; }; };
    const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

    /* 몸: 막대 그림(그림 단위 200×130) → 관절 15개의 자리 [x, y, z] (z = 카메라 쪽이 +)
     * 관절 순서: 0 코 · 1 왼귀 · 2 오른귀 · 3 왼어깨 · 4 오른어깨 · 5 왼팔꿈치 · 6 오른팔꿈치 · 7 왼손 · 8 오른손 · 9 왼골반 · 10 오른골반 · 11 왼무릎 · 12 오른무릎 · 13 왼발 · 14 오른발 */
    const IDX = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28], FK = ['H', 'N', 'P', 'E1', 'W1', 'E2', 'W2', 'K1', 'F1', 'K2', 'F2'];
    const HS = 0.33, HH = 0.2, EAR = 0.1; // 어깨 · 골반 · 귀의 반폭 (몸통 길이 대비)
    const KIND = { sidePlank: 'lie', openBook: 'lie', sideAbd: 'lie', clamshell: 'lie', hip9090: 'front', singleLeg: 'back', pallof: 'pallof', address: 'address' }, kindOf = id => KIND[id] || 'side';
    const TURN = { tRot: 50, openBook: 55, wgs: 50, address: 63 }; // 몸통을 돌리는 동작: 그림의 끝 자세에서 어깨선이 돈 각도(도). 어드레스 63도 = 어깨의 가로 폭이 45%로 줄어드는 만큼
    const flat = f => { const a = new Float64Array(22); FK.forEach((k, i) => { a[2 * i] = f[k][0]; a[2 * i + 1] = f[k][1]; }); return a; };
    // 몸 비율 바꾸기: 관절 각도는 그대로 두고 몸통(kt) · 다리(kl) 길이만 바꾼다 (골반에서부터 다시 잇는다. 어깨 · 골반의 폭은 그대로)
    const prop = (f, kt, kl) => {
      if (kt === 1 && kl === 1) return f;
      const Pv = f.P, N = [Pv[0] + (f.N[0] - Pv[0]) * kt, Pv[1] + (f.N[1] - Pv[1]) * kt], mv = a => [N[0] + a[0] - f.N[0], N[1] + a[1] - f.N[1]], o = { P: Pv, N, H: mv(f.H) };
      for (const s of ['1', '2']) {
        o['E' + s] = mv(f['E' + s]); o['W' + s] = mv(f['W' + s]);
        const K = [Pv[0] + (f['K' + s][0] - Pv[0]) * kl, Pv[1] + (f['K' + s][1] - Pv[1]) * kl]; o['K' + s] = K;
        o['F' + s] = [K[0] + (f['F' + s][0] - f['K' + s][0]) * kl, K[1] + (f['F' + s][1] - f['K' + s][1]) * kl];
      }
      return o;
    };
    // 그림 하나(f: 숫자 줄) → 관절 15개(o). T0 = 그 사람의 몸통 길이, th = 어깨선이 돈 각도(라디안)
    const body = (kind, f, T0, th, o) => {
      const hs = HS * T0, hh = HH * T0, er = EAR * T0, Hx = f[0], Hy = f[1], Nx = f[2], Ny = f[3], Px = f[4], Py = f[5], ux = Nx - Px, uy = Ny - Py, ul = Math.hypot(ux, uy) || 1;
      let nx = uy / ul, ny = -ux / ul; if (ny > 0) { nx = -nx; ny = -ny; } // 몸통에 수직이고 위쪽을 보는 방향
      const c = Math.cos(th), s = Math.sin(th), put = (i, x, y, z) => { o[3 * i] = x; o[3 * i + 1] = y; o[3 * i + 2] = z; }, lim = (i, j, z) => put(i, f[2 * j], f[2 * j + 1], z);
      if (kind === 'side') { // 옆모습(그림대로 오른쪽을 본다): 카메라 쪽 = 오른쪽 팔다리(그림의 1), 먼 쪽 = 왼쪽(2). 몸통을 돌리면 바닥을 짚은 먼 쪽 어깨는 제자리, 카메라 쪽 어깨가 그 둘레로 돌아 위로 열린다
        put(0, Hx + 4, Hy, 0); put(1, Hx, Hy, -er); put(2, Hx, Hy, er);
        put(3, Nx, Ny, -hs); put(4, Nx + 2 * hs * s * nx, Ny + 2 * hs * s * ny, -hs + 2 * hs * c);
        lim(5, 5, -hs); lim(6, 3, hs); lim(7, 6, -hs); lim(8, 4, hs); put(9, Px, Py, -hh); put(10, Px, Py, hh); lim(11, 9, -hh); lim(12, 7, hh); lim(13, 10, -hh); lim(14, 8, hh);
      } else if (kind === 'lie') { // 카메라를 보고 옆으로 누움(머리가 왼쪽): 위쪽 = 왼쪽 팔다리(2), 바닥 쪽 = 오른쪽(1). 가슴을 열면(오픈북) 바닥 쪽 어깨는 제자리, 위쪽 어깨가 뒤로 넘어간다
        put(0, Hx, Hy, 8); put(1, Hx + er * nx, Hy + er * ny, 0); put(2, Hx - er * nx, Hy - er * ny, 0);
        put(4, Nx - hs * nx, Ny - hs * ny, 0); put(3, Nx - hs * nx + 2 * hs * c * nx, Ny - hs * ny + 2 * hs * c * ny, -2 * hs * s);
        lim(5, 5, 0); lim(6, 3, 0); lim(7, 6, 0); lim(8, 4, 0); put(9, Px + hh * nx, Py + hh * ny, 0); put(10, Px - hh * nx, Py - hh * ny, 0); lim(11, 9, 0); lim(12, 7, 0); lim(13, 10, 0); lim(14, 8, 0);
      } else { // 앞모습(front: 그림의 오른쪽 = 사람의 왼쪽) · 뒷모습(back: 그림의 오른쪽 = 사람의 오른쪽). 팔은 그림에서 더 그쪽에 있는 것, 다리는 1 · 2 그대로
        const k = kind === 'back' ? -1 : 1, e1 = k * (f[6] - f[10]) >= 0, w1 = k * (f[8] - f[12]) >= 0;
        put(0, Hx, Hy, 8 * k); put(1, Hx + k * er, Hy, 0); put(2, Hx - k * er, Hy, 0); put(3, Nx + k * hs, Ny, 0); put(4, Nx - k * hs, Ny, 0);
        lim(5, e1 ? 3 : 5, 0); lim(6, e1 ? 5 : 3, 0); lim(7, w1 ? 4 : 6, 0); lim(8, w1 ? 6 : 4, 0); put(9, Px + k * hh, Py, 0); put(10, Px - k * hh, Py, 0);
        lim(11, k > 0 ? 7 : 9, 0); lim(12, k > 0 ? 9 : 7, 0); lim(13, k > 0 ? 8 : 10, 0); lim(14, k > 0 ? 10 : 8, 0);
      }
    };
    // 그림이 카메라가 보는 모습이 아닌 두 동작(그림은 옆에서 그렸고 카메라는 앞에서 본다): 앞에서 본 몸을 따로 만든다 → (p, o) => 관절 15개
    //   팔로프: 서서 두 손을 가슴 앞에 모았다가(p 0) 카메라 쪽으로 민다(p 1). 화면에서는 손이 거의 제자리다
    //   어드레스 회전: 윗몸을 카메라 쪽으로 숙인 자세(그림의 45도)에서 어깨선이 척추를 축으로 돈다. 숙인 만큼, 돈 어깨선은 화면에서 세로로 선다(가로 폭은 cos, 높이 차는 sin × sin(숙인 각도))
    const bodyFront = (id, x, T0, kt, kl) => {
      const f = prop(x.A, kt, kl), hs = HS * T0, hh = HH * T0, er = EAR * T0, put = (o, i, a, b, c) => { o[3 * i] = a; o[3 * i + 1] = b; o[3 * i + 2] = c; };
      if (id === 'pallof') {
        const cx = f.N[0], sy = f.N[1], hy = f.P[1];
        return (p, o) => {
          const ey = sy + (x.A.E1[1] - x.A.N[1]) + (x.B.E1[1] - x.A.E1[1]) * p, wy = sy + (x.A.W1[1] - x.A.N[1]) + (x.B.W1[1] - x.A.W1[1]) * p, ex = (hs + 3) * (1 - 0.5 * p);
          put(o, 0, cx, f.H[1], 8); put(o, 1, cx + er, f.H[1], 0); put(o, 2, cx - er, f.H[1], 0); put(o, 3, cx + hs, sy, 0); put(o, 4, cx - hs, sy, 0);
          put(o, 5, cx + ex, ey, 8 + 10 * p); put(o, 6, cx - ex, ey, 8 + 10 * p); put(o, 7, cx + 2, wy, 14 + 30 * p); put(o, 8, cx - 2, wy, 14 + 30 * p);
          put(o, 9, cx + hh, hy, 0); put(o, 10, cx - hh, hy, 0); put(o, 11, f.K1[0], f.K1[1], 0); put(o, 12, f.K2[0], f.K2[1], 0); put(o, 13, f.F1[0], f.F1[1], 0); put(o, 14, f.F2[0], f.F2[1], 0);
        };
      }
      const cx = 100, z0 = f.P[0], tilt = Math.atan2(f.N[0] - f.P[0], f.P[1] - f.N[1]), ct = Math.cos(tilt), st = Math.sin(tilt), full = TURN.address * Math.PI / 180, nz = f.N[0] - z0, wz = f.W1[0] - z0;
      return (p, o) => { // 그림의 높이(y)는 그대로, 그림의 앞뒤(x)는 깊이(z)로
        const th = full * p, c = Math.cos(th), s = Math.sin(th), wy = f.W1[1] + (x.B.W1[1] - x.A.W1[1]) * p * 0.6, wx = cx - 22 * s, ey = (f.N[1] + wy) / 2 + 4;
        put(o, 3, cx + hs * c, f.N[1] + hs * s * st, nz + hs * s * ct); put(o, 4, cx - hs * c, f.N[1] - hs * s * st, nz - hs * s * ct);
        put(o, 0, cx, f.H[1], f.H[0] - z0 + 6); put(o, 1, cx + er, f.H[1], f.H[0] - z0); put(o, 2, cx - er, f.H[1], f.H[0] - z0);
        put(o, 5, (cx + hs * c + wx) / 2 + 3, ey, nz * 0.6); put(o, 6, (cx - hs * c + wx) / 2 - 3, ey, nz * 0.6); put(o, 7, wx + 1, wy, wz); put(o, 8, wx - 1, wy, wz); // 팔: 가운데서 클럽을 잡고, 돌리면 손이 옆 · 위로
        put(o, 9, cx + hh, f.P[1], 0); put(o, 10, cx - hh, f.P[1], 0);
        put(o, 11, cx + hh + 2, f.K1[1], f.K1[0] - z0); put(o, 12, cx - hh - 2, f.K2[1], f.K2[0] - z0); put(o, 13, cx + hh + 4, f.F1[1], f.F1[0] - z0); put(o, 14, cx - hh - 4, f.F2[1], f.F2[0] - z0);
      };
    };
    /* 사람 + 카메라 → 추적기에 넣을 관절 33개
     * c(조건): roll 폰이 기운 각도(도. 화면 위에서 통째로 돌린다) · asp 화면 비율(가로/세로) · zoom 몸의 크기(1 = 그림에서와 같게) · corner 구석으로 · mir 좌우 거울 · yaw 몸이 돌아선 각도(도) · kt · kl 몸통 · 다리 길이 배율
     *   jit 관절 떨림(화면 대비, 장마다 새로) · farVis 먼 쪽 관절의 보임 · pose 그 자세로만 · poseKind 그 자세를 보는 방향 · bad(그림, p) 자세 바꾸기 · as 다른 운동의 그림으로
     *   slow 느린 떨림(크기는 jit과 같은 뜻: 같은 크기의 jit과 고르게 흩어진 정도가 같다. 절반은 장마다 새로, 절반은 0.35초에 걸쳐 천천히 일렁인다 — 관절 인식이 내는 떨림은 걸러진 것이라 대개 이렇게 느리다. 화면의 세로 길이 대비로 가로 · 세로가 같다)
     *   drift [가로 폭, 주기(ms), 세로 폭, 주기(ms)] 온몸이 화면에서 통째로 천천히 오간다(폰이 밀리거나 자리를 조금씩 옮김) */
    const FILL = { x: 0.5, y: 0.5, visibility: 0.1 };
    const camera = (id, lv, c = {}) => {
      const src = c.as || id, x = X(src, lv), kind = kindOf(src), kt = c.kt || 1, kl = c.kl || 1, T0 = Math.hypot(x.A.N[0] - x.A.P[0], x.A.N[1] - x.A.P[1]);
      const fA = flat(prop(x.A, kt, kl)), fB = flat(prop({ ...x.A, ...x.B }, kt, kl)), ft = new Float64Array(22), q = new Float64Array(45);
      // 좌우를 번갈아 하는 동작(데드버그 · 와이퍼 · 한 발 브릿지 · 한 발 떼기): 홀수 번째에는 카메라 쪽과 먼 쪽 팔다리(1 ↔ 2)가 하는 일을 바꾼다
      const sw12 = f => ({ ...f, E1: f.E2, W1: f.W2, E2: f.E1, W2: f.W1, K1: f.K2, F1: f.F2, K2: f.K1, F2: f.F1 }), alt = /번갈아/.test(x.reps) && x.per !== 2;
      const gA = alt ? flat(prop(sw12(x.A), kt, kl)) : fA, gB = alt ? flat(prop(sw12({ ...x.A, ...x.B }), kt, kl)) : fB;
      const turn = (TURN[src] || 0) * Math.PI / 180, custom = !c.pose && (kind === 'pallof' || kind === 'address') ? bodyFront(src, x, T0, kt, kl) : null;
      const bk = c.pose ? c.poseKind || (kind === 'pallof' || kind === 'address' ? 'front' : kind) : custom ? 'front' : kind, fP = c.pose ? flat(prop(c.pose, kt, kl)) : null;
      const pts = (p, odd) => {
        if (fP) return body(bk, fP, T0, 0, q);
        if (custom) return custom(p, q);
        const a = odd ? gA : fA, b = odd ? gB : fB;
        for (let i = 0; i < 22; i++) ft[i] = a[i] + (b[i] - a[i]) * p;
        body(bk, c.bad ? flat(c.bad(Object.fromEntries(FK.map((k, i) => [k, [ft[2 * i], ft[2 * i + 1]]])), p)) : ft, T0, turn * p, q);
      };
      const yaw = (c.yaw || 0) * Math.PI / 180, cy = Math.cos(yaw), sy = Math.sin(yaw), roll = (c.roll || 0) * Math.PI / 180, cr = Math.cos(roll), sr = Math.sin(roll);
      const zoom = c.zoom || 1, Dc = 300 / zoom, asp = c.asp || 200 / 130, mir = !!c.mir, far = c.farVis == null ? 0.95 : c.farVis, ox = 100, oy = 65, jit = c.jit || 0;
      const slow = c.slow || 0, sd = slow * 0.577 * Math.SQRT1_2, wob = new Float64Array(30), drift = c.drift || null, TAU = 2 * Math.PI; let last = null;
      const gauss = rnd => { let g = 0; for (let k = 0; k < 6; k++) g += rnd(); return (g - 3) * Math.SQRT2; }; // 평균 0 · 표준편차 1
      pts(0); const cx = (q[9] + q[12] + q[27] + q[30]) / 4; // 몸의 가운데(돌아서는 축): 어깨 · 골반의 가운데
      // 그 사람의 한 점(i) → 화면(그림 단위)의 자리 [u, v]: 돌아섬(세로축 둘레로: 그 방향으로 줄어들고, 가까운 쪽 · 먼 쪽 관절이 벌어진다) → 원근(카메라까지 그림 단위 300 ≈ 3m) → 거울 → 폰의 기울기
      let u = 0, v = 0;
      const proj = i => {
        const X0 = q[3 * i] - cx, Z0 = q[3 * i + 2], s = Dc / (Dc - (-X0 * sy + Z0 * cy)), dy = (q[3 * i + 1] - oy) * s;
        let dx = (cx + X0 * cy + Z0 * sy - ox) * s; if (mir) dx = -dx;
        u = ox + dx * cr - dy * sr; v = oy + dx * sr + dy * cr;
      };
      // 화면 틀: 동작 내내 몸이 다 들어오게(시작 · 중간 · 끝 자세의 테두리) 잡는다. 몸이 화면을 채우는 정도는 그림(200×130)에서와 같게(선 사람은 화면 높이의 77%쯤, 누운 사람은 폭의 57%쯤, 네발은 47%쯤)
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of fP ? [0] : [0, 0.5, 1]) { pts(p); for (let i = 0; i < 15; i++) { proj(i); x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); } }
      const fill = Math.min(0.9, Math.max((y1 - y0) / 130, (x1 - x0) / 200)) * zoom, fh = Math.max(y1 - y0, (x1 - x0) / asp) / fill, fw = fh * asp;
      let fx = (x0 + x1) / 2, fy = (y0 + y1) / 2;
      if (c.corner) { fx = x0 - 0.04 * fw + fw / 2; fy = y1 + 0.04 * fh - fh / 2; } // 몸을 화면의 왼쪽 아래 구석으로 (관절은 모두 화면 안)
      const vis = IDX.map((_, j) => (bk === 'side' && j > 0 && (j % 2 === 1) === !mir ? far : 0.95)); // 먼 쪽 관절(옆모습에서만): 그림대로면 왼쪽, 거울이면 오른쪽
      return { asp, alt, fill, frame(p, rnd, odd, ms) { // odd = 번갈아 하는 동작의 홀수 번째인가, ms = 그 장의 시각(느린 떨림 · 밀림에 쓴다. 없으면 앞 장에서 66ms 뒤로 본다)
        pts(p, odd); const l = new Array(33).fill(FILL);
        const a = slow ? Math.exp(-(ms == null || last == null ? 66 : Math.max(1, ms - last)) / (c.tau || 350)) : 0, b = Math.sqrt(1 - a * a); if (ms != null) last = ms;
        const mx = drift && ms != null ? drift[0] * Math.sin(TAU * ms / drift[1]) : 0, my = drift && ms != null ? drift[2] * Math.sin(TAU * ms / drift[3]) : 0;
        for (let i = 0; i < 15; i++) {
          proj(i); const j = mir && i > 0 ? (i % 2 ? i + 1 : i - 1) : i; // 거울: 왼쪽 · 오른쪽 이름이 바뀐다 (반대쪽을 보는 진짜 사람)
          let nx = jit ? (rnd() * 2 - 1) * jit : 0, ny = jit ? (rnd() * 2 - 1) * jit : 0;
          if (slow) { wob[2 * i] = wob[2 * i] * a + gauss(rnd) * sd * b; wob[2 * i + 1] = wob[2 * i + 1] * a + gauss(rnd) * sd * b; nx += (wob[2 * i] + gauss(rnd) * sd) / asp; ny += wob[2 * i + 1] + gauss(rnd) * sd; }
          l[IDX[j]] = { x: 0.5 + (u - fx) / fw + nx + mx, y: 0.5 + (v - fy) / fh + ny + my, visibility: vis[j] };
        }
        return l;
      } };
    };
    /* 세트 하나를 앱(app.js의 animate · gateFrame · gatedTick)과 같은 순서로 돌린다. 영상 한 장마다: 추적기 → SC.gate → (무르기) → SC.setClock → SC.creditDue. 1초마다: SC.gateStep
     * o: sec 세트 시간 · max 지켜볼 시간(초) · c 조건(camera의 것 + depth 깊이 · lo 덜 돌아옴 · k 느리게(1.3 = 30% 느림) · fps · irr 들쭉날쭉한 간격 · drop [주기, 길이](ms) 사람이 안 잡히는 장)
     *    who(ms) → 동작 위치 p(0 시작 자세 ~ 1 끝 자세) | null(사람이 없음) | 관절 배열. 주지 않으면 안내 그림을 조건대로 따라 하는 사람 */
    const ENTER = 1500; // 버티기: 세트가 시작되고 자세에 들어가는 시간(ms)
    const sweep = (id, lv, o = {}) => {
      const c = o.c || {}, x = X(id, lv), cam = camera(id, lv, c), asp = cam.asp, rep = C.REPS.includes(id), sec = o.sec, target = rep ? SC.repsIn(id, lv, sec) || 0 : 0;
      const tp = SC.figTp(id, lv), stays = SC.figStays(id, lv), T = tp[0] + tp[1] + tp[2] + tp[3], per = x.per === 2 ? 2 : 1, k = c.k || 1, depth = c.depth == null ? 1 : c.depth, lo = c.lo || 0;
      const rnd = rng(hash(id + lv + (o.name || '')) ^ (o.seed || 0)), fps = c.fps || 15, drop = c.drop || null, pz = C.POSE[SC.moveKey(id, lv)] || C.POSE[id] || {};
      const t = C.tracker(id, EX[id].view, { tp: x.tp, per: x.per, key: SC.moveKey(id, lv) });
      const who = o.who || (ms => (ms <= 0 ? 0 : stays ? Math.min(1, ms / ENTER) * depth : lo + (depth - lo) * cyc(ms / k, tp)));
      const feed = (ms, at) => { if (drop && ms > 0 && ms % drop[0] < drop[1]) return null; const p = who(ms); return p == null ? null : typeof p === 'number' ? cam.frame(p, rnd, cam.alt && !o.who && ms > 0 && Math.floor(ms / (T * k * 1000)) % 2 === 1, at) : p; };
      const nextDt = c.irr ? () => 66 + (rnd() * 2 - 1) * 40 : () => 1000 / fps;
      const poseMsg = [pz.msg, pz.fix, C.START_MSG, C.BASE_MSG].filter(Boolean), settle = stays ? ENTER + 500 : 500; // 자세에 들어가는 동안의 '자세를 잡아 주세요'는 세지 않는다
      let now = 0, fb = null, at = 0, left = sec, cs = 0, s = { left: sec, dry: 0, stall: 0, told: false }, seen = 0, tick = 1, n = 0;
      const r = { took: null, tells: [], target, undos: 0, wrong: 0, wrongMsg: '', said: {}, nag: 0, nagMsg: '' };
      const gate = () => SC.gate({ cam: true, state: 'on', file: false, age: 0, phase: 'work', rep, target, reps: t.reps, fb });
      t.active = false; while (now < 2000) { now += nextDt(); fb = t.step(feed(-1, now), asp, now); n++; } r.start = fb.start; r.prepMsg = fb.fix || (fb.ok ? '' : fb.msg); // 준비 2초: 시작 자세
      t.active = true; const t0 = now, max = (o.max || sec * 1.3 + T * k / per + 3) * 1000;
      while (now - t0 < max && r.took == null) {
        const dt = nextDt(); now += dt; const ms = now - t0, l = feed(ms, now); fb = t.step(l, asp, now); n++;
        const g = gate();
        if (g.undo && (at > 0 || cs > 0)) { s.dry += cs; left = sec; at = 0; cs = seen = 0; r.undos++; } // 세트의 첫머리를 무른다 (app.js gateUndo와 같게)
        at = SC.setClock(at, dt, g.kind, g.kind === 'time' && !g.go, (sec - left) * 1000);
        if (g.kind === 'time') for (let d = SC.creditDue(at, sec, left); d > 0; d--) { left--; cs++; if (left <= 0) r.took = ms / 1000; }
        if (l && ms > settle && (!fb.ok || fb.idle === 'pose' || poseMsg.includes(fb.msg))) { r.wrong += dt / 1000; r.wrongMsg = fb.msg; } // 하고 있는데 '돌아서 주세요' · '시작 자세를 잡아 주세요'가 나온 시간
        else if (l && ms > settle && fb.idle) { r.nag += dt / 1000; r.nagMsg = fb.msg; } // 하고 있는데 '동작을 시작해요' · '끝까지 움직여요' · '시작 자세로 돌아와요'가 나온 시간
        if (!g.go && g.msg) r.said[g.msg] = (r.said[g.msg] || 0) + dt;
        while (ms >= tick * 1000 && r.took == null) { // 1초 눈금: 서 있는 시간과 알림, 반복 세트의 끝
          const g2 = gate(), mark = rep ? t.reps : cs, st = SC.gateStep({ ...s, left: rep ? s.left : left }, g2, { credited: mark > seen, auto: false }); seen = mark;
          if (st.cue === 'tell') r.tells.push(g2.msg); s = st; if (st.end) r.took = tick; tick++;
        }
      }
      frames19 += n;
      const el = r.took != null ? r.took * 1000 : now - t0; let done = 0; // done = 그 사람이 실제로 마친 반복 수: 한 바퀴에서 끝 → 시작으로 돌아온 때 (좌우로 넘기는 동작은 넘길 때마다)
      if (!stays && !o.who) { const lead = tp[3] * 0.75, ends = per === 2 ? [lead + tp[0], lead + tp[0] + tp[1] + tp[2]] : [lead + tp[0] + tp[1] + tp[2]]; for (let i = 0; i * T * k * 1000 < el; i++) for (const e of ends) if ((i * T + e) * k * 1000 <= el + 400) done++; }
      const top = Object.keys(r.said).sort((a, b) => r.said[b] - r.said[a])[0] || ''; // 서 있는 동안 가장 오래 보여 준 말
      return Object.assign(r, { el: el / 1000, cs, reps: t.reps, rej: t.rej, why: t.why, fb, done, rep, sec, stays, T: T * k / per, top });
    };

    /* ----- 반쪽 1: 바르게 하는 사람은 통과한다 -----
     * 조건은 하나씩 센 값으로, 마지막 줄만 여럿을 섞은 '평범한 저녁'. 통과 = 반복 운동: 한 반복의 80% 이상이 인정되고, 세트(목표 SC.repsIn)가 계획 시간 × 1.3 + 한 번 안에 끝난다
     *   시간 운동: 자세에 들어간 뒤 버틴 시간의 85% 이상이 인정되고, 세트가 계획 시간 + 15% 안에 끝난다. 어느 쪽이든 하는 동안 '돌아서 주세요' · '시작 자세를 잡아 주세요'가 모두 합쳐 2초를 넘지 않는다.
     *   꾸중도 센다(v7.1 검증): 반복이 거부되거나('너무 빨라요') '동작을 시작해요' · '끝까지 움직여요'가 뜨는 것은 떨림 1%까지는 한 번도 없어야 하고, 2%에서는 세트에 한 번(1초)까지 */
    const COND = [
      ['그림대로', {}], ['깊이 85%', { depth: 0.85 }], ['깊이 75%', { depth: 0.75 }], ['20%까지만 돌아옴', { lo: 0.2 }], ['25% 빠르게', { k: 0.8 }], ['30% 느리게', { k: 1.3 }],
      ['기울기 +5도', { roll: 5 }], ['기울기 -5도', { roll: -5 }], ['기울기 +10도', { roll: 10 }], ['기울기 -10도', { roll: -10 }],
      ['세로 9:16', { asp: 9 / 16 }], ['세로 3:4', { asp: 3 / 4 }], ['가로 4:3', { asp: 4 / 3 }], ['가로 16:9', { asp: 16 / 9 }],
      ['작게(0.7배)', { zoom: 0.7 }], ['구석으로', { corner: true }], ['좌우 거울', { mir: true }],
      ['돌아섬 +15도', { yaw: 15 }], ['돌아섬 -15도', { yaw: -15 }], ['돌아섬 +25도', { yaw: 25 }], ['돌아섬 -25도', { yaw: -25 }],
      ['다리 길고 몸통 짧게', { kl: 1.12, kt: 0.88 }], ['다리 짧고 몸통 길게', { kl: 0.88, kt: 1.12 }],
      ['떨림 1%', { jit: 0.01 }], ['떨림 2%', { jit: 0.02 }], ['초당 10장', { fps: 10 }], ['초당 30장', { fps: 30 }], ['들쭉날쭉 66±40ms', { irr: true }],
      ['0.3초 끊김(4초마다)', { drop: [4000, 300] }], ['먼 쪽 관절 흐림(0.3)', { farVis: 0.3 }],
      ['평범한 저녁', { depth: 0.85, roll: 5, jit: 0.01, fps: 15, k: 1.15, lo: 0.1, yaw: 10, asp: 3 / 4 }],
      // 조건 둘이 겹친 것(v7.1 검증에서: 하나씩은 통과하던 칸이 둘이 겹치자 0회였다) · 느린 떨림
      ['깊이 75% × 돌아섬 +15도', { depth: 0.75, yaw: 15 }], ['깊이 75% × 돌아섬 -15도', { depth: 0.75, yaw: -15 }], ['깊이 75% × 기울기 +10도', { depth: 0.75, roll: 10 }], ['깊이 75% × 기울기 -10도', { depth: 0.75, roll: -10 }],
      ['20%까지만 × 돌아섬 +15도', { lo: 0.2, yaw: 15 }], ['20%까지만 × 돌아섬 -15도', { lo: 0.2, yaw: -15 }],
      ['느린 떨림 1%', { slow: 0.01 }], ['느린 떨림 1% × 세로 3:4 × 초당 30장', { slow: 0.01, asp: 3 / 4, fps: 30 }], ['느린 떨림 2%', { slow: 0.02 }]
    ];
    // 세트 시간: 반복 운동은 목표가 3회는 되게(이지 20초 · 보통 30초 · 하드 30초, 한 번이 긴 하드의 버드독 · 월드 그레이티스트 · 락백은 40초), 가만히 버티는 운동 12초, 움직이는 시간 운동 18초
    const secOf = (id, lv) => (C.REPS.includes(id) ? (lv === 'easy' ? 20 : SC.repsIn(id, lv, 30) >= 3 ? 30 : 40) : SC.figStays(id, lv) ? 12 : 18);
    const good = (id, lv, name, c, o = {}) => {
      const sec = secOf(id, lv), r = sweep(id, lv, { sec, c, name, ...o }), why = [];
      if (r.start === false) why.push('시작 자세 아님(' + r.prepMsg + ')');
      if (r.rep) {
        if (r.took == null || r.took > sec * 1.3 + r.T) why.push(`안 끝남(${r.reps}/${r.target}회)`);
        if (r.reps < 0.8 * r.done - 1e-9) why.push(`인정 ${r.reps}/${r.done}회`);
      } else {
        const held = r.el - (r.stays ? ENTER / 1000 : 0);
        if (r.took == null || r.took > sec * 1.15) why.push(`안 끝남(${r.cs}/${sec}초)`);
        if (r.cs < 0.85 * held - 1e-9) why.push(`인정 ${r.cs}/${held.toFixed(1)}초`);
      }
      if (r.wrong > 2) why.push(`엉뚱한 안내 ${r.wrong.toFixed(1)}초(${r.wrongMsg})`);
      // 바르게 하는 사람의 반복이 거부되면 낮은 소리와 함께 '너무 빨라요' 같은 말을 듣는다: 떨림 1%까지는 한 번도 없어야 하고, 2%에서는 세트에 한 번까지
      if (r.rep && r.rej > (Math.max(c.jit || 0, c.slow || 0) > 0.01 ? 1 : 0)) why.push(`거부 ${r.rej}회(${r.why})`);
      // '동작을 시작해요' · '끝까지 움직여요'도 바르게 하는 사람이 들을 말이 아니다: 떨림 1%까지는 한 번도 뜨지 않아야 하고, 2%에서는 1초까지
      if (r.nag > (Math.max(c.jit || 0, c.slow || 0) > 0.01 ? 1 : 0)) why.push(`하고 있는데 "${r.nagMsg}" ${r.nag.toFixed(1)}초`);
      return { ok: !why.length, why: why.join(' · '), r };
    };
    // 이름 붙인 예외: 폰 한 대로는 판정을 기대하기 어려운 조건. '운동|조건' → 까닭 (세 난이도 모두)
    const EXC1 = {
      'address|깊이 75% × 돌아섬 +15도': '폰이 정면에서 비켜 있으면, 그쪽으로 돌리는 어깨선은 화면에서 먼저 정면을 지나간 뒤에야 좁아진다: 15도 비켜 선 사람이 그림의 75%(47도)만 돌리면 32도 돌린 것으로 읽힌다(끝 위치 기준은 42도). 끝까지 돌리면, 반대쪽으로 돌리면, 10도까지 비켜 서면 센다',
      'singleLeg|느린 떨림 2%|normal': '골반선의 기울기(기준 7도)는 몸통 길이의 40%밖에 떨어져 있지 않은 두 골반 관절로 잰다: 관절이 화면의 2%씩 천천히 일렁이면 그만큼 기운 것으로 읽혀 "골반이 한쪽으로 떨어져요"가 1초쯤 나오고, 12초 세트가 13.9초에 끝난다(기준 13.8초). 1%에서는 나오지 않는다'
    };
    ok(live.every(id => C.RULES[id] || C.POSE[id]) && live.filter(id => !C.RULES[id]).join() === 'ppt,breath9090,catCow,openBook,hipIR,tRot,child', '코치는 28가지 운동을 모두 판정한다: 규칙(RULES)이 있는 21가지 + 자세(POSE)와 움직임으로 보는 7가지(ppt · breath9090 · catCow · openBook · hipIR · tRot · child)');
    {
      const used = new Set(); let cells = 0, exc = 0;
      for (const id of live) {
        const bad = [];
        for (const [name, c] of COND) {
          const key = id + '|' + name, cellsOf = LV.map(lv => good(id, lv, name, c)); cells += 3;
          const excOf = lv => (EXC1[key] ? key : EXC1[key + '|' + lv] ? key + '|' + lv : null); // '운동|조건'은 세 난이도 모두, '운동|조건|난이도'는 그 난이도만
          cellsOf.forEach((g, i) => { const e = excOf(LV[i]); if (e) { used.add(e); exc++; if (g.ok) bad.push(`${name}/${LV[i]}: 이제 통과한다 → 예외(EXC1)에서 지운다`); } else if (!g.ok) bad.push(`${name}/${LV[i]}: ${g.why}`); });
          if (SHOW) console.log('     ' + id.padEnd(14) + name.padEnd(30) + cellsOf.map((g, i) => (excOf(LV[i]) ? '예외' + (g.ok ? '(통과!)' : '') : g.ok ? 'ok' : '✗ ' + g.why).padEnd(6)).join(' | '));
        }
        ok(!bad.length, `판정 여유 ${id}: 바르게 하면 조건 ${COND.length}가지 × 난이도 3에서 세트가 제때 끝난다` + (bad.length ? ' ✗ ' + bad.slice(0, 6).join(' | ') : ''));
      }
      ok(Object.keys(EXC1).every(k => used.has(k)), `반쪽 1: ${cells}칸 가운데 이름 붙인 예외 ${exc}칸 — ` + Object.entries(EXC1).map(([k, v]) => k + ' (' + v + ')').join(' / '));
    }
    // 떨림이 든 조건은 운에 기대지 않는다: 씨앗을 바꿔도 통과 (움직임의 폭이 작은 운동과 기준 자세를 잡는 운동만 골라 본다)
    { const bad = [];
      for (const id of ['reverseCrunch', 'proneY', 'hipIR', 'catCow', 'address', 'pallof', 'wallSit', 'sideAbd']) for (const [name, c] of COND.filter(q => q[1].jit)) for (const seed of [104729, 15485863]) { const g = good(id, 'normal', name, c, { seed }); if (!g.ok) bad.push(`${id} ${name} 씨앗 ${seed}: ${g.why}`); }
      ok(!bad.length, '떨림이 든 조건(1% · 2% · 평범한 저녁)은 씨앗을 바꿔도 통과한다' + (bad.length ? ' ✗ ' + bad.slice(0, 5).join(' | ') : '')); }

    /* 그림과 다르게 생긴 몸: 진짜 몸의 관절은 그림의 자리에 있지 않다 (같은 통과 기준으로 본다)
     *   v7.1 검증에서: 네발 자세의 그림은 몸통이 2도 기울었는데, 팔이 허벅지보다 긴 보통 사람은 어깨가 골반보다 8~16도 높다 → 뻗은 다리를 몸통 선에 견주던 버드독이 바른 반복을 모두 거부했다.
     *   그림은 손 · 발 · 무릎 관절을 바닥 선 위에 그리지만 진짜 관절은 바닥에서 몇 cm 떠 있다(그림 단위 1 ≈ 1.6cm). 엎드려 Y에서 팔과 함께 가슴이 들리는 사람도 있다 */
    {
      const FL = 120, U = 1.6, hi = (f, k) => q => [f[q][0], FL - (FL - f[q][1]) * k], ARM = ['N', 'H', 'E1', 'W1', 'E2', 'W2'];
      // 어깨가 골반보다 deg도 높은 네발 자세: 손은 바닥에 둔 채 윗몸의 높이를 그만큼 늘인다(팔이 긴 몸). 뻗은 팔도 어깨를 따라 올라간다
      const tall = deg => (id, lv) => { const A = X(id, lv).A, k = 1 + Math.hypot(A.N[0] - A.P[0], A.N[1] - A.P[1]) * Math.sin(deg * Math.PI / 180) / (FL - A.N[1]); return { bad: f => { const o = { ...f }, up = hi(f, k); for (const q of ARM) o[q] = up(q); return o; } }; };
      const QUAD = ['birdDog', 'bear', 'catCow', 'rockback', 'tRot'];
      const ANAT = [
        ['네발 자세에서 어깨가 골반보다 12도 높은 몸', QUAD, tall(12)], ['네발 자세에서 어깨가 골반보다 16도 높은 몸', QUAD, tall(16)],
        ['팔과 함께 가슴이 들리는 엎드려 Y(어깨가 10cm쯤)', ['proneY'], () => ({ bad: (f, p) => { const o = { ...f }; for (const q of ARM) o[q] = [f[q][0], f[q][1] - 6 * p]; return o; } })],
        ['손목(4cm) · 발목(7cm) · 무릎(5cm) 관절이 바닥에서 떠 있는 베어 플랭크, 무릎을 8cm 띄움', ['bear'], () => ({ bad: (f, p) => { const o = { ...f }; for (const n of ['1', '2']) { o['W' + n] = [f['W' + n][0], Math.min(f['W' + n][1], FL - 4 / U)]; o['F' + n] = [f['F' + n][0], FL - 7 / U]; o['K' + n] = [f['K' + n][0], FL - (5 + 8 * Math.min(1, (FL - f['K' + n][1]) / 10)) / U]; } return o; } })],
        // 발끝을 세운 네발 자세: 발목 관절이 무릎 관절보다 7~12cm 높아 정강이가 10~15도 들려 있다 (v7.1 마무리: 무릎이 접힌 각도로 재던 락백이 이 몸의 시작 자세를 '시작 위치'로 읽지 못해 한 번도 세지 않았다)
        ['발끝을 세워 발목 관절이 무릎 관절보다 7cm 높은 락백', ['rockback'], () => ({ bad: f => ({ ...f, F1: [f.F1[0], FL - 7 / U], F2: [f.F2[0], FL - 7 / U] }) }), true],
        ['발끝을 세워 발목 관절이 무릎 관절보다 12cm 높은 락백', ['rockback'], () => ({ bad: f => ({ ...f, F1: [f.F1[0], FL - 12 / U], F2: [f.F2[0], FL - 12 / U] }) }), true],
        ['팔꿈치(4cm) · 발목(6cm) 관절이 바닥에서 떠 있는 사이드 플랭크', ['sidePlank'], () => ({ bad: f => ({ ...f, E1: [f.E1[0], FL - 4 / U], W1: [f.W1[0], FL - 3 / U], F1: [f.F1[0], FL - 6 / U], F2: [f.F2[0], Math.min(f.F2[1], FL - 14 / U)] }) })]
      ], WITH = [['', {}], [' × 기울기 +10도', { roll: 10 }], [' × 기울기 -10도', { roll: -10 }], [' × 돌아섬 +15도', { yaw: 15 }], [' × 돌아섬 -15도', { yaw: -15 }], [' × 깊이 75%', { depth: 0.75 }], [' × 떨림 1%', { jit: 0.01 }]];
      const BACK = [[' × 20%까지만 돌아옴', { lo: 0.2 }], [' × 20%까지만 돌아옴 × 느린 떨림 1%', { lo: 0.2, slow: 0.01 }], [' × 25%까지만 돌아옴', { lo: 0.25 }]]; // 발끝을 세운 락백에만 더 보는 조건: 시작 자세로 덜 돌아옴
      // 이름 붙인 예외: '몸|운동|겹친 조건' (세 난이도 모두) 또는 '…|난이도'
      const EXC3 = {
        '손목(4cm) · 발목(7cm) · 무릎(5cm) 관절이 바닥에서 떠 있는 베어 플랭크, 무릎을 8cm 띄움|bear|깊이 75%|easy': '무릎을 6cm만 띄운 것이다. 손목 – 발목 관절을 이은 바닥 선이 무릎 자리에서 바닥보다 6cm쯤 높아, 무릎 관절(5cm + 띄운 6cm)이 그 선 위로 몸통 길이의 7%(띄웠다고 보기 시작하는 높이)를 겨우 넘는다: 늦게 인정된다. 8cm(주먹 하나)부터 넉넉하다 — 설명의 "3cm만"으로는 카메라가 알아보지 못한다',
        '손목(4cm) · 발목(7cm) · 무릎(5cm) 관절이 바닥에서 떠 있는 베어 플랭크, 무릎을 8cm 띄움|bear|깊이 75%|normal': '위와 같다'
      };
      const bad = [], used = new Set(); let cells = 0;
      for (const [body, ids, mk, back] of ANAT) for (const id of ids) for (const [w, c] of back ? WITH.concat(BACK) : WITH) {
        const key = body + '|' + id + '|' + w.replace(/^ × /, ''), cellsOf = LV.map(lv => good(id, lv, body + w, { ...mk(id, lv), ...c })); cells += 3;
        cellsOf.forEach((g, i) => { const e = EXC3[key] ? key : EXC3[key + '|' + LV[i]] ? key + '|' + LV[i] : null; if (e) { used.add(e); if (g.ok) bad.push(`${id}/${LV[i]} ${body}${w}: 이제 통과한다 → 예외(EXC3)에서 지운다`); } else if (!g.ok) bad.push(`${id}/${LV[i]} ${body}${w}: ${g.why}`); });
        if (SHOW) console.log('     ' + id.padEnd(10) + (body + w).padEnd(60) + cellsOf.map(g => (g.ok ? 'ok' : '✗ ' + g.why).padEnd(6)).join(' | '));
      }
      ok(!bad.length && Object.keys(EXC3).every(k => used.has(k)), `그림과 다르게 생긴 몸 ${ANAT.length}가지(어깨가 높은 네발 자세 12도 · 16도, 가슴이 들리는 엎드려 Y, 바닥에서 떠 있는 관절, 발끝을 세운 락백 7cm · 12cm) × 겹친 조건 ${WITH.length}가지(발끝을 세운 락백은 덜 돌아오는 것 ${BACK.length}가지 더): ${cells}칸에서 바르게 하면 세트가 제때 끝난다` + (bad.length ? ' ✗ ' + bad.slice(0, 8).join(' | ') : ''));
    }

    /* 가려진 손(v7.4): 락백은 바닥에 댄 무릎에서 그 무릎 쪽 손으로 이은 선을 바닥으로 삼아 허벅지가 선 각도를 잰다. 그 손이 안 보이면 반대쪽 손을 쓰고, 흐리게(보임 0.4 아래) 잡힌 손의 자리는 믿지 않는다(coach.js RULES.rockback).
     *   그 손이 앞의 다리에 가린 사람: 관절 인식은 가려진 관절을 낮은 보임 값으로, 때로는 엉뚱한 자리에 내놓는다. 그림을 조건대로 따라 하는 사람(sweep의 그 사람)의 관절에서 그 손 하나만 바꾼다 — 안 보임(보임 0.05) · 흐리게 엉뚱한 자리에(보임 0.25 · 화면 한가운데).
     *   반대쪽 손을 쓰지 않고 화면의 수평에서 재면 폰이 10도 기운 화면에서 75%까지 가는 반복을 한 번도 세지 못하고, 흐린 손의 자리를 믿으면 폰이 반듯해도 한 번도 세지 못한다 */
    { const HIDE = [['안 보임', q => ({ ...q, visibility: 0.05 })], ['흐리게 엉뚱한 자리에 잡힘', () => ({ x: 0.5, y: 0.5, visibility: 0.25 })]], WITH = [['', {}], [' × 깊이 75% × 기울기 +10도', { depth: 0.75, roll: 10 }], [' × 깊이 75% × 기울기 -10도', { depth: 0.75, roll: -10 }]];
      // 바닥에 댄 무릎 = 화면에서 더 낮은 무릎(관절 25 왼무릎 · 26 오른무릎), 그쪽 손 = 15 왼손 · 16 오른손
      const hidden = (lv, c, hide) => { const cam = camera('rockback', lv, c), tp = SC.figTp('rockback', lv), rnd = rng(hash('rockback' + lv + '가려진 손')), d = c.depth == null ? 1 : c.depth;
        return ms => { const l = cam.frame(ms <= 0 ? 0 : d * cyc(ms, tp), rnd, false, ms), w = l[25].y >= l[26].y ? 15 : 16; l[w] = hide(l[w]); return l; }; };
      const bad = []; let cells = 0;
      for (const [hn, hide] of HIDE) for (const [w, c] of WITH) { const cellsOf = LV.map(lv => good('rockback', lv, '손 ' + hn + w, c, { who: hidden(lv, c, hide) })); cells += 3;
        cellsOf.forEach((g, i) => { if (!g.ok) bad.push(`${LV[i]} ${hn}${w}: ${g.why}`); });
        if (SHOW) console.log('     ' + 'rockback'.padEnd(10) + ('바닥에 댄 무릎 쪽 손이 ' + hn + w).padEnd(60) + cellsOf.map(g => (g.ok ? 'ok' : '✗ ' + g.why).padEnd(6)).join(' | ')); }
      ok(!bad.length, `락백에서 바닥에 댄 무릎 쪽 손이 가려진 사람(${HIDE.map(q => q[0]).join(' · ')}) × (그대로 · 깊이 75% × 기울기 ±10도) × 난이도 3: ${cells}칸에서 반대쪽 손으로 재어 세트가 제때 끝난다` + (bad.length ? ' ✗ ' + bad.slice(0, 8).join(' | ') : ''));
    }

    /* 떨림이 움직임만큼 큰 화면에서 움직임을 보는 운동(캣카우 · 오픈북 · 와이퍼 · 네발 회전 · 골반 말고 한 발 떼기)
     *   '움직였다'는 가만히 있는 관절들이 떨린 폭의 두 배를 넘어야 한다(반쪽 2: 가만히 있는 사람의 세트가 떨림만으로 끝나지 않게). 그래서 작게 찍힌 세로 화면에서 관절이 천천히 크게 일렁이면
     *   머리 · 무릎만 조금 움직이는 캣카우 · 와이퍼는 바르게 따라 해도 '동작을 시작해요'에 설 수 있다: 가만히 있는 사람과 가를 수 없는 칸이다. 어느 칸이 그런지 여기 적어 두고, 그때 듣는 말이 '동작을 시작해요'인지 본다 */
    {
      const HEAVY = [['더 느린 떨림 1%(0.8초) × 세로 3:4', { slow: 0.01, tau: 800, asp: 3 / 4 }], ['더 느린 떨림 1%(0.8초) × 세로 9:16 × 초당 30장', { slow: 0.01, tau: 800, asp: 9 / 16, fps: 30 }], ['더 느린 떨림 1%(0.8초) × 가로 4:3', { slow: 0.01, tau: 800, asp: 4 / 3 }], ['느린 떨림 1.5% × 세로 3:4 × 초당 30장', { slow: 0.015, asp: 3 / 4, fps: 30 }], ['느린 떨림 2% × 세로 3:4 × 초당 30장', { slow: 0.02, asp: 3 / 4, fps: 30 }], ['폭 절반 × 느린 떨림 1% × 세로 3:4 × 초당 30장', { depth: 0.5, slow: 0.01, asp: 3 / 4, fps: 30 }]];
      const WHY4 = '가만히 있는 관절이 일렁인 폭이 지켜보는 관절(머리 · 무릎)이 움직인 폭의 절반을 넘는다 → 떨림과 가를 수 없어 "동작을 시작해요"에 선다(가만히 있는 사람을 통과시키지 않는 쪽을 골랐다). 가까이 가거나 가로로 놓아 몸이 크게 찍히면, 또는 크게 움직이면 간다';
      const EXC4 = ['catCow|easy|느린 떨림 2% × 세로 3:4 × 초당 30장', 'catCow|easy|폭 절반 × 느린 떨림 1% × 세로 3:4 × 초당 30장', 'catCow|normal|느린 떨림 2% × 세로 3:4 × 초당 30장', 'catCow|normal|폭 절반 × 느린 떨림 1% × 세로 3:4 × 초당 30장',
        'catCow|hard|느린 떨림 1.5% × 세로 3:4 × 초당 30장', 'catCow|hard|느린 떨림 2% × 세로 3:4 × 초당 30장', 'catCow|hard|폭 절반 × 느린 떨림 1% × 세로 3:4 × 초당 30장',
        'hipIR|hard|더 느린 떨림 1%(0.8초) × 세로 9:16 × 초당 30장', // v7.1 마무리: 떨림이 0.8초에 걸쳐 일렁이면(진짜 인식 오차에 더 가까울 수 있다) 좁은 세로 화면의 와이퍼(하드)는 1%에서도 선다. 다른 생성기(몸이 화면의 55%, 떨림 전부가 느린 것)로는 세로 3:4의 캣카우 · 와이퍼도 여덟 세트에 한두 세트가 늦게 끝났다
        'hipIR|easy|느린 떨림 2% × 세로 3:4 × 초당 30장', 'hipIR|easy|폭 절반 × 느린 떨림 1% × 세로 3:4 × 초당 30장', 'hipIR|normal|느린 떨림 2% × 세로 3:4 × 초당 30장', 'hipIR|normal|폭 절반 × 느린 떨림 1% × 세로 3:4 × 초당 30장', 'hipIR|hard|느린 떨림 2% × 세로 3:4 × 초당 30장'];
      const bad = [], seen = []; let cells = 0;
      for (const id of live) for (const lv of LV) { if (!(C.POSE[SC.moveKey(id, lv)] || C.POSE[id] || {}).mv) continue;
        for (const [name, c] of HEAVY) { const key = id + '|' + lv + '|' + name, g = good(id, lv, name, c); cells++;
          if (EXC4.includes(key)) { seen.push(key); if (g.ok) bad.push(`${key}: 이제 통과한다 → 예외(EXC4)에서 지운다`); else if (g.r.top !== C.IDLE_MSG.move) bad.push(`${key}: 서 있는 동안 들은 말 "${g.r.top}"`); }
          else if (!g.ok) bad.push(`${key}: ${g.why}`);
          if (SHOW) console.log('     ' + id.padEnd(10) + (lv + ' ' + name).padEnd(46) + (g.ok ? 'ok' : '✗ ' + g.why + ' "' + g.r.top + '"')); } }
      ok(!bad.length && seen.length === EXC4.length, `떨림이 움직임만큼 큰 화면(세로 3:4 · 초당 30장 · 느린 떨림 1.5% · 2% · 폭 절반 + 1%, 0.8초에 걸쳐 일렁이는 1%는 세로 3:4 · 9:16 · 가로 4:3)에서 움직임을 보는 운동 ${cells}칸: 이름 붙인 예외(EXC4) ${EXC4.length}칸은 "동작을 시작해요"에 서고 나머지는 제때 끝난다 — ${WHY4}` + (bad.length ? ' ✗ ' + bad.slice(0, 12).join(' | ') : ''));
    }

    /* ----- 반쪽 2: 운동하지 않는 사람은 통과하지 못한다 -----
     * 통과하지 못한다 = 90초(초당 30장으로 찍는 줄은 60초) 동안 반복은 0회(떨림 2%에서는 1회까지), 시간은 2초까지만 인정되고, 세트가 끝나지 않고, 그동안 맞는 말을 듣는다.
     * 줄인 것: 가만히 있는 사람의 90초 영상은 초당 10장으로 돌린다(떨림이 든 것도. 표 밖에서 초당 30 · 15 · 10장을 씨앗 여덟 개씩 견줘 보았을 때 새는 정도가 같았다). 움직이는 사람의 영상은 초당 15장 그대로 */
    const still = () => 0, STANDS = ['hinge', 'sldl', 'wallSit', 'wrist', 'splitSquat', 'singleLeg', 'pallof', 'address', 'hipFlexor', 'hip9090'];
    const dots = (id, lv) => { const rnd = rng(hash('dots' + id + lv)); return () => { const a = []; for (let i = 0; i < 33; i++) a.push({ x: rnd(), y: rnd(), visibility: 0.9 }); return a; }; };
    // 시작 그림의 자세로 가만히 있어도 시간이 가는 운동(이름 붙인 예외): 그 자세가 곧 버티는 자세이거나, 움직임이 화면에서 보이지 않아 자세만 본다
    const KEEP = {
      hipFlexor: '시작 그림(한쪽 무릎을 꿇고 선 자세)이 곧 늘리는 자세', plank: '시작 그림이 곧 버티는 자세', wrist: '시작 그림이 곧 늘리는 자세',
      'bear@hard': '변형(손 떼기)의 시작 그림이 무릎을 띄운 버티는 자세', 'singleLeg@hard': '변형(발 뻗기)의 시작 그림이 한 발로 선 자세', 'sidePlank@hard': '변형(다리 들기)의 시작 그림이 골반을 든 버티는 자세',
      ppt: '골반을 마는 움직임이 화면에서 보이지 않는다(하드의 한 발 떼기는 다리로 본다)', breath9090: '호흡은 화면에서 보이지 않는다', pallof: '카메라 쪽으로 미는 동작이라 화면에서 손이 제자리다', child: '엉덩이를 뒤로 보내는 작은 움직임만 있어 자세만 본다'
    };
    const keepOf = (id, lv) => KEEP[SC.moveKey(id, lv)] || (id === 'ppt' && lv === 'hard' ? null : KEEP[id]) || null; // 'bear@hard'처럼 적힌 것은 그 변형만, 'plank'처럼 적힌 것은 세 난이도 모두(ppt는 이지 · 보통만)
    const leak = (r, lim = 0) => r.took != null || (r.rep ? r.reps > lim : r.cs > 2);
    // 가만히 있는 사람이 들어야 할 말: 반복 운동 · 움직임을 보는 운동은 '동작을 시작해요', 버티기는 그 자세로 들어가라는 말
    const HOLD_SAY = { bear: C.E.hover, wallSit: C.E.sitLower, singleLeg: C.POSE.singleLeg.fix, sidePlank: C.POSE.sidePlank.fix };
    const idleSay = (id, lv) => HOLD_SAY[id] || C.IDLE_MSG.move;
    {
      const ROWS = [
        ['시작 자세로 가만히', () => ({ who: still, c: { fps: 10 } }), 0, (id, lv) => [idleSay(id, lv)]],
        ['가만히 + 떨림 1%', () => ({ who: still, c: { jit: 0.01, fps: 10 } }), 0, (id, lv) => [idleSay(id, lv)]],
        ['가만히 + 떨림 2%', () => ({ who: still, c: { jit: 0.02, fps: 10 } }), 1, (id, lv) => [idleSay(id, lv)]],
        // 세로 화면 · 초당 30장 · 느린 떨림 · 온몸이 통째로 밀림 (v7.1 검증에서: 가만히 있는 사람의 캣카우 · 와이퍼 세트가 느린 떨림 1.5%의 세로 화면에서 30초 만에 저절로 끝났고, 무릎을 댄 베어 플랭크가 세로 화면에서 더 인정됐다)
        //   듣는 말: 떨림이 크면 시작 위치를 살짝 벗어났다 돌아온 것으로 읽혀 '끝까지 움직여요'가 될 수 있다. 통째로 밀리는 사람의 어드레스 회전은 정말로 골반 · 머리가 옆으로 간 것이다
        ['가만히 + 떨림 2% (세로 3:4 · 초당 30장)', () => ({ who: still, c: { jit: 0.02, asp: 3 / 4, fps: 30 } }), 1, (id, lv) => [idleSay(id, lv), C.IDLE_MSG.deep]],
        ['가만히 + 느린 떨림 1.5% (세로 3:4 · 초당 30장)', () => ({ who: still, c: { slow: 0.015, asp: 3 / 4, fps: 30 } }), 1, (id, lv) => [idleSay(id, lv), C.IDLE_MSG.deep]],
        ['가만히 + 느린 떨림 2% (초당 15장)', () => ({ who: still, c: { slow: 0.02 } }), 1, (id, lv) => [idleSay(id, lv), C.IDLE_MSG.deep]],
        ['가만히 + 온몸이 통째로 밀림(20초에 ±5%)', () => ({ who: still, c: { drift: [0.05, 20000, 0.03, 27000], jit: 0.005 } }), 0, (id, lv) => [idleSay(id, lv), ...(id === 'address' ? [C.E.sway, C.E.head] : [])]],
        ['가만히 + 온몸이 통째로 밀림(6초에 ±3% · 세로 3:4 · 초당 30장)', () => ({ who: still, c: { drift: [0.03, 6000, 0.015, 4300], jit: 0.005, asp: 3 / 4, fps: 30 } }), 0, (id, lv) => [idleSay(id, lv), ...(id === 'address' ? [C.E.sway, C.E.head] : [])]],
        // 서서 하는 운동인데 누워 있음 · 바닥에서 하는 운동인데 서 있음: 그 운동의 자세 오류가 아니라 시작 자세(또는 방향)를 알려 준다
        ['엉뚱한 자세(서 있음 · 누워 있음)', id => ({ who: still, c: { fps: 10, pose: STANDS.includes(id) ? LYING : STANDING, poseKind: STANDS.includes(id) ? 'side' : kindOf(id) === 'lie' ? 'front' : 'side' } }), 0, id => [C.POSE[id].msg || C.START_MSG, C.VIEW_MSG[EX[id].view]]],
        ['아무도 없음(떨리는 점뿐)', (id, lv) => ({ who: dots(id, lv), c: { fps: 10 } }), 0, () => [C.VIEW_MSG.none]]
      ];
      // 이름 붙인 예외(반쪽 2): '줄|운동|난이도' → 까닭. 아직 새는지를 단언한다(막히면 여기서 지운다)
      const EXC2 = { // 지금은 없다 (v7.1: 무릎을 댄 베어 플랭크가 세로 화면의 느린 떨림 속에서 몇 초 인정되던 것은, 띄운 무릎을 0.4초에 걸쳐 보고 7%를 넘어야 받기로 하면서 2초 안으로 들어왔다)
      }, used2 = new Set();
      const keptOk = [];
      for (const [name, mk, lim, say] of ROWS) {
        const bad = [];
        for (const id of live) {
          const cellsOf = LV.map(lv => {
            const o = mk(id, lv), r = sweep(id, lv, { sec: 30, max: o.c.fps === 30 ? 60 : 90, name, ...o }), kept = /가만히/.test(name) ? keepOf(id, lv) : null, e2 = name + '|' + id + '|' + lv; // 초당 30장으로 찍는 줄은 60초만(세트 시간의 두 배)
            if (kept) { if (r.took == null) bad.push(`${id}/${lv}: 이제 인정되지 않는다 → 예외(KEEP)에서 지운다`); else keptOk.push(id + '/' + lv); return '예외'; }
            if (EXC2[e2]) { used2.add(e2); if (!leak(r, lim) || r.took != null) bad.push(`${id}/${lv}: ${r.took != null ? '세트가 끝난다(예외는 몇 초 새는 것까지다)' : '이제 새지 않는다 → 예외(EXC2)에서 지운다'}`); return '예외'; }
            if (leak(r, lim)) { bad.push(`${id}/${lv}: ${r.rep ? r.reps + '회' : r.cs + '초'} 인정${r.took != null ? ' · 세트가 끝남' : ''}`); return '✗'; }
            if (!say(id, lv).includes(r.top)) { bad.push(`${id}/${lv}: 들은 말 "${r.top}"`); return '✗ 말'; }
            return 'ok';
          });
          if (SHOW) console.log('     ' + id.padEnd(14) + name.padEnd(20) + cellsOf.map(v => v.padEnd(5)).join(' | '));
        }
        ok(!bad.length, `운동하지 않는 사람 — ${name}: 28가지 × 난이도 3, 90초 동안 인정되지 않고 세트가 끝나지 않으며 맞는 말을 듣는다` + (bad.length ? ' ✗ ' + bad.slice(0, 6).join(' | ') : ''));
      }
      const kept = [...new Set(keptOk)];
      ok(kept.length === 23, `이름 붙인 예외(KEEP) ${kept.length}칸: 시작 그림의 자세로 가만히 있어도 시간이 가는 운동 — ` + Object.entries(KEEP).map(([k, v]) => k + ' (' + v + ')').join(' / '));
      ok(Object.keys(EXC2).every(k => used2.has(k)), `이름 붙인 예외(EXC2) ${Object.keys(EXC2).length}칸: 가만히 있는데 몇 초 인정되는 칸` + Object.entries(EXC2).map(([k, v]) => ' — ' + k + ' (' + v + ')').join(''));
    }
    // 그림의 35%까지만 가는 반복: 한 번도 세지 않고 '끝까지 움직여요'(끝 위치에 못 미침) 또는 '동작을 시작해요'(시작 위치를 벗어나지 못함)를 듣는다.
    // 시간 운동은 끝 위치를 따지지 않는다(버티는 깊이 · 움직이는 폭은 '아프지 않은 범위까지'): 이 줄은 반복 운동 13가지만
    { const bad = [];
      for (const id of B2) for (const lv of LV) { const r = sweep(id, lv, { sec: 30, max: 60, c: { depth: 0.35 }, name: '35%' }); if (leak(r) || ![C.IDLE_MSG.deep, C.IDLE_MSG.move].includes(r.top)) bad.push(`${id}/${lv}: ${r.reps}회 "${r.top}"`);
        if (SHOW) console.log('     ' + id.padEnd(14) + ('그림의 35%까지만/' + lv).padEnd(24) + `${r.reps}회 "${r.top}"`); }
      ok(!bad.length, '운동하지 않는 사람 — 그림의 35%까지만: 반복 운동 13가지 × 난이도 3에서 한 번도 세지 않고 "끝까지 움직여요" · "동작을 시작해요"를 듣는다' + (bad.length ? ' ✗ ' + bad.slice(0, 6).join(' | ') : '')); }
    // 두 기준 사이에 멈춰 있는 사람(v7.1 마무리): 시작 위치와 끝 위치 사이 어딘가(그림이 움직이는 폭의 30 · 40 · 50 · 60%)에서 가만히 있으면 관절 떨림만으로 두 기준을 넘나들어 반복이 세어지고 세트가 끝났다
    //   (무릎을 골반 위에 세우고 가만히 누운 리버스 크런치가 그림의 50%쯤이다). 한 번 하는 동안 읽은 값이 오간 폭(coach.js의 TRAVEL)을 보게 한 뒤에는 끝나지 않는다. 30초 세트를 90초 동안 지켜본다
    //   이름 붙인 예외(EXC5): 세로 화면에 작게 찍힌 몸에서 관절이 천천히 1%씩 일렁이면, 그 떨림이 읽은 값을 그림의 폭만큼 흔드는 운동이 있다(움직이는 사람과 가를 수 없다)
    { const MID = [['떨림 1%', { jit: 0.01 }], ['느린 떨림 1%', { slow: 0.01 }], ['느린 떨림 1% × 세로 3:4', { slow: 0.01, asp: 3 / 4 }]], AT = [0.3, 0.4, 0.5, 0.6];
      const EXC5 = {
      };
      const bad = [], used = new Set(); let cells = 0, most = 0;
      for (const id of B2) for (const lv of LV) for (const [name, c] of MID) {
        let fin = 0, top = 0; for (const p of AT) { const r = sweep(id, lv, { sec: 30, max: 90, who: () => p, c, name: name + p }); cells++; if (r.took != null) fin++; top = Math.max(top, r.reps); }
        const key = id + '|' + lv + '|' + name; most = Math.max(most, EXC5[key] ? 0 : top);
        if (EXC5[key]) { used.add(key); if (!fin) bad.push(`${key}: 이제 끝나지 않는다 → 예외(EXC5)에서 지운다`); } else if (fin) bad.push(`${key}: 세트가 끝남(${fin}/${AT.length}칸, ${top}회)`);
        if (SHOW) console.log('     ' + id.padEnd(14) + (lv + ' ' + name).padEnd(34) + (fin ? '✗ 세트가 끝남 ' + fin + '칸' : 'ok') + ` (많아야 ${top}회)`);
      }
      ok(!bad.length && Object.keys(EXC5).every(k => used.has(k)), `운동하지 않는 사람 — 시작 위치와 끝 위치 사이(30 · 40 · 50 · 60%)에 멈춰 있음: 반복 운동 ${B2.length}가지 × 난이도 3 × 떨림 세 가지(${cells}칸)에서 90초 동안 세트가 끝나지 않는다. 이름 붙인 예외(EXC5) ${Object.keys(EXC5).length}칸` + Object.entries(EXC5).map(([k, v]) => ' — ' + k + ' (' + v + ')').join('') + (bad.length ? ' ✗ ' + bad.slice(0, 12).join(' | ') : '')); }
    // 끝에서 쉬지 않고 이어 하는 사람(v7.1 재확인): 가는 시간 · 오는 시간은 안내 그대로인데 양 끝에서 0.15초만 머문다(이지: 한 번에 4.4초가 아니라 2.4초쯤). 깊이 80% · 20%까지 돌아옴.
    //   이지는 한 번 가는 데 1초쯤이라, 읽은 값을 0.6초에 걸쳐 고르면 오간 폭이 실제보다 줄어(1.4~1.5배. 기준 1.7배) 바르게 한 반복이 '끝까지 움직여요'에 걸리고 세트가 끝나지 않았다.
    //   고르는 시간을 그 난이도의 가는 · 오는 시간에 맞춘 뒤(coach.js Q_K)에는 모두 세고, 세트가 목표 횟수 + 한 번 안에 끝난다
    //   (v7.4) 깊이 75% · 20%까지 돌아옴도 본다: 바르게 하는 사람 가운데 오간 폭이 가장 작다(어드레스 회전이 1.8~1.9배). 오간 폭의 기준(TRAVEL 1.7)을 1.9로 올리거나 고르는 시간의 배수(Q_K 0.3)를 0.45로 늘리면 이 칸에서 걸린다
    { const bad = [], PAIRS = [['75% · 20%', 0.75, 0.2], ['80% · 20%', 0.8, 0.2], ['85% · 15%', 0.85, 0.15]]; let cells = 0;
      for (const id of B2) { if (X(id, 'easy').per === 2) continue; // 좌우로 넘기는 동작(90/90 전환)은 오간 폭을 보지 않는다
        const tp = SC.figTp(id, 'easy'), fast = [tp[0], 0.15, tp[2], 0.15], T2 = fast[0] + fast[1] + fast[2] + fast[3];
        for (const [name, d, lo] of PAIRS) {
          const r = sweep(id, 'easy', { sec: 20, max: 60, who: ms => (ms <= 0 ? 0 : lo + (d - lo) * cyc(ms, fast)), name: '쉬지 않고 ' + name }); cells++;
          const need = (r.target + 1) * T2 + 2;
          if (r.took == null || r.took > need) bad.push(`${id} ${name}: ${r.took == null ? '끝나지 않음' : r.took + '초'}(${r.reps}/${r.target}회 · 기준 ${need.toFixed(1)}초 · "${r.top || ''}")`);
          if (SHOW) console.log('     ' + id.padEnd(14) + ('쉬지 않고 ' + name).padEnd(24) + (r.took == null ? '✗ 끝나지 않음' : r.took + '초') + ` (${r.reps}/${r.target}회)`);
        } }
      ok(!bad.length, `끝에서 쉬지 않고 이어 하는 사람(이지, 깊이 75 · 80 · 85%): 반복 운동 ${cells / PAIRS.length}가지 × ${PAIRS.length}칸에서 바른 반복을 모두 세고 세트가 제때 끝난다` + (bad.length ? ' ✗ ' + bad.slice(0, 8).join(' | ') : '')); }
    // 안내의 두 배 빠르기로 하는 사람(v7.4): 가는 시간 · 멈춤 · 오는 시간이 모두 절반이고, 깊이 80% · 20%까지 돌아온다. '너무 빨라요'는 움직이는 시간이 안내의 30%에 못 미칠 때다(coach.js FAST): 절반은 바른 반복이다.
    //   읽은 값을 고르는 시간은 가는 시간 · 오는 시간 가운데 짧은 쪽에 맞춘다(coach.js Q_K). 긴 쪽에 맞추면 두 시간이 다른 이지 동작(리버스 크런치: 가는 데 1초 · 오는 데 2.7초, 스플릿 스쿼트: 3초 · 1.5초)의 빠른 반복이 깎여 세어지지 않는다
    { const bad = [], name = '두 배 빠르게 × 깊이 80% × 20%까지만'; let cells = 0;
      for (const id of B2) { if (X(id, 'easy').per === 2) continue; // 좌우로 넘기는 동작(90/90 전환)은 오간 폭을 보지 않는다
        const cellsOf = LV.map(lv => good(id, lv, name, { k: 0.5, depth: 0.8, lo: 0.2 })); cells += 3;
        cellsOf.forEach((g, i) => { if (!g.ok) bad.push(`${id}/${LV[i]}: ${g.why}`); });
        if (SHOW) console.log('     ' + id.padEnd(14) + name.padEnd(30) + cellsOf.map(g => (g.ok ? 'ok' : '✗ ' + g.why).padEnd(6)).join(' | ')); }
      ok(!bad.length, `안내의 두 배 빠르기로 하는 사람(깊이 80% · 20%까지 돌아옴): 반복 운동 ${cells / 3}가지 × 난이도 3에서 바른 반복을 세고 세트가 제때 끝난다` + (bad.length ? ' ✗ ' + bad.slice(0, 8).join(' | ') : '')); }
    /* 세트 사이에 판정이 새지 않는다(v7.4): 오간 폭은 그 세트에서 읽은 값으로만 잰다(세트가 시작되면 고르게 한 값과 적어 둔 값을 비운다: coach.js의 t.qs · t.qh).
     *   1세트가 끝 위치에서 끝나고(그림대로 두 번 하고 세 번째의 끝 자세에서), 쉬는 4초 동안 시작 자세로 돌아와 기다린 사람의 2세트는 처음 하는 세트와 똑같이 판정된다. 2세트에서는 세 번 한다: 작게(깊이 65% · 30%까지 돌아옴) 또는 바르게(75% · 20%).
     *   비우지 않으면 1세트의 끝 위치에서 읽은 값이 2세트의 첫 반복에 섞인다: 작게 돌린 어드레스 회전의 첫 반복이 세어지고, 이지 리버스 크런치는 한 번이 빠진다.
     *   세트 둘을 추적기 하나로 이어 돌려야 해서 sweep을 쓰지 않는다: 같은 몸 · 같은 카메라로 인정된 횟수와 거부된 횟수만 견준다 */
    { const set2 = (id, lv, d, lo, after) => { const x = X(id, lv), cam = camera(id, lv, {}), t = C.tracker(id, EX[id].view, { tp: x.tp, per: x.per, key: SC.moveKey(id, lv) }), tp = SC.figTp(id, lv), T = tp[0] + tp[1] + tp[2] + tp[3], rnd = rng(1);
        let now = 0; const go = (p, active, ms) => { t.active = active; for (const end = now + ms; now < end;) { now += 1000 / 15; frames19++; t.step(cam.frame(typeof p === 'function' ? p(now) : p, rnd, false, now), cam.asp, now); } };
        go(0, false, 2000); // 준비 2초
        if (after) { const t1 = now; go(n => cyc(n - t1, tp), true, (2 * T + tp[3] * 0.75 + tp[0] + tp[1] / 2) * 1000); const t2 = now; go(n => 1 - Math.max(0, Math.min(1, (n - t2 - 500) / 1500)), false, 4000); } // 1세트 → 쉬는 동안 끝 자세에 0.5초, 1.5초에 걸쳐 시작 자세로, 2초 기다림
        const r0 = t.reps, j0 = t.rej, t3 = now; go(n => lo + (d - lo) * cyc(n - t3, tp), true, 3 * T * 1000 + 500);
        return `${t.reps - r0}회 · 거부 ${t.rej - j0}`; };
      const bad = [], MOVES = [['65% · 30%', 0.65, 0.3], ['75% · 20%', 0.75, 0.2]]; let cells = 0;
      for (const id of B2) { if (X(id, 'easy').per === 2) continue;
        for (const lv of LV) for (const [name, d, lo] of MOVES) { const alone = set2(id, lv, d, lo, false), after = set2(id, lv, d, lo, true); cells++;
          if (alone !== after) bad.push(`${id}/${lv} ${name}: 처음 하는 세트 ${alone} ≠ 끝 위치에서 끝난 세트 다음 ${after}`);
          if (SHOW) console.log('     ' + id.padEnd(14) + ('2세트 ' + name + '/' + lv).padEnd(24) + `처음 하는 세트 ${alone} · 끝 위치에서 끝난 세트 다음 ${after}`); } }
      ok(!bad.length, `세트 사이에 판정이 새지 않는다: 끝 위치에서 끝난 세트 다음의 세트(깊이 65% · 30% / 75% · 20%로 세 번)는 처음 하는 세트와 똑같이 세고 거부한다 — 반복 운동 ${cells / 6}가지 × 난이도 3 × 2칸` + (bad.length ? ' ✗ ' + bad.slice(0, 8).join(' | ') : '')); }
    // 움직임을 보는 운동에서 한 번 움직이고 멈춘 사람: 그 한 번(한 템포)과 기다려 주는 시간만 인정되고 세트는 선다.
    // 기다려 주는 시간 = 그 템포의 가장 긴 멈춤 + 3.5초(+ 이어 주는 1초). 좌우를 번갈아 하는 와이퍼 · 한 발 떼기는 가려진 쪽 차례를 기다려 한 템포 + 3초
    { const bad = [], seenMv = [];
      for (const id of live) for (const lv of LV) {
        const pz = C.POSE[SC.moveKey(id, lv)] || C.POSE[id] || {}; if (!pz.mv) continue; seenMv.push(SC.moveKey(id, lv));
        const tp = SC.figTp(id, lv), T = tp.reduce((a, b) => a + b, 0), tail = pz.alt ? T + 3 : Math.max(tp[1], tp[3]) + 3.5;
        const r = sweep(id, lv, { sec: 60, max: 90, who: ms => (ms <= 0 || ms > T * 1000 ? 0 : cyc(ms, tp)), name: '한 번' });
        // + 3.5초: 이어 주는 1초, 고르게 한 자리가 멈춘 자리를 따라오는 1~2초, 초 단위 올림
        if (r.took != null || r.cs > T + tail + 3.5 || r.cs < T - 1.5 || r.fb.msg !== C.IDLE_MSG.move) bad.push(`${id}/${lv}: ${r.cs}초 인정(한 템포 ${T}초 + ${tail}초) "${r.fb.msg}"`);
        if (SHOW) console.log('     ' + id.padEnd(14) + ('한 번 움직이고 멈춤/' + lv).padEnd(24) + `${r.cs}초 인정 (한 템포 ${T}초 + 기다림 ${tail}초) "${r.fb.msg}"`);
      }
      ok(!bad.length && [...new Set(seenMv)].join() === 'ppt@hard,catCow,openBook,hipIR,tRot', '운동하지 않는 사람 — 한 번 움직이고 멈춤(캣카우 · 오픈북 · 와이퍼 · 네발 회전 · 골반 말고 한 발 떼기): 그 한 번과 기다려 주는 시간만 인정되고 세트가 서서 "동작을 시작해요"' + (bad.length ? ' ✗ ' + bad.join(' | ') : '')); }
    // 코치가 아는 자세 오류: 세트가 가지 않고, 그 오류를 말한다 (반복 운동은 반복이 거부되고 그 까닭이 남는다)
    { const rot = (f, d) => { const a = d * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), r = q => [f.P[0] + (q[0] - f.P[0]) * cs - (q[1] - f.P[1]) * sn, f.P[1] + (q[0] - f.P[0]) * sn + (q[1] - f.P[1]) * cs]; return { ...f, N: r(f.N), H: r(f.H), E1: r(f.E1), W1: r(f.W1), E2: r(f.E2), W2: r(f.W2) }; };
      const arch = f => ({ ...f, P: [f.P[0], f.P[1] - 6 * Math.max(0, (EX.bridge.A.P[1] - f.P[1]) / (EX.bridge.A.P[1] - EX.bridge.B.P[1]))] });
      const FORM = [
        ['plank', '엉덩이가 처진 플랭크', { c: { bad: f => ({ ...f, P: [86, 116] }) } }, C.E.sag], ['plank', '엉덩이를 치켜든 플랭크', { c: { bad: f => ({ ...f, P: [86, 80] }) } }, C.E.pike],
        ['wallSit', '거의 안 굽힌 벽 앉기(150도)', { c: { pose: sitAt(150) } }, C.E.sitLower], ['bridge', '허리가 꺾인 브릿지', { c: { bad: arch } }, C.E.arch], ['bridge', '안내의 4배 빠르기', { c: { k: 0.25 } }, C.WHY_FAST],
        ['hinge', '등이 굽은 힙힌지', { c: { bad: (f, p) => ({ ...f, H: [f.H[0] + (132 - EX.hinge.B.H[0]) * p, f.H[1] + (70 - EX.hinge.B.H[1]) * p] }) } }, C.E.round],
        ['sidePlank', '골반이 처진 사이드 플랭크', { c: { bad: f => ({ ...f, P: [100, 112] }) } }, C.E.hipUp], ['hipFlexor', '상체를 숙인 하프닐링', { c: { bad: f => ({ ...f, N: [120, 60], H: [130, 52] }) } }, C.E.upright],
        // 같은 갈래 안에서 기운 것은 자세 오류 그대로: 상체를 35도 숙인 스플릿 스쿼트는 '다리를 앞뒤로 벌리고 서요'가 아니라 '상체를 세워요'
        ['splitSquat', '상체를 숙인 스플릿 스쿼트(35도)', { c: { bad: f => rot(f, 35) } }, C.E.upright], ['bear', '엉덩이를 치켜든 베어 플랭크', { c: { bad: f => ({ ...f, P: [f.P[0], f.P[1] - 22] }) } }, C.E.flat],
        ['singleLeg', '두 발로 서 있기', { c: { pose: EX.singleLeg.A } }, C.POSE.singleLeg.fix], ['pallof', '팔을 내리고 서 있기', { c: { pose: STANDING, poseKind: 'front' } }, C.POSE.pallof.fix]
      ], bad = [];
      for (const [id, name, o, want] of FORM) for (const lv of LV) { const r = sweep(id, lv, { sec: 30, max: 45, name, ...o }), said = r.rep && r.rej ? r.why : r.top; if (leak(r) || said !== want) bad.push(`${id}/${lv} ${name}: ${r.rep ? r.reps + '회' : r.cs + '초'} "${said}"`);
        if (SHOW) console.log('     ' + id.padEnd(14) + (name + '/' + lv).padEnd(34) + `${r.rep ? r.reps + '회 · 거부 ' + r.rej : r.cs + '초'} "${said}"`); }
      ok(!bad.length, `운동하지 않는 사람 — 틀린 자세 ${FORM.length}가지 × 난이도 3: 세트가 가지 않고 그 오류를 말한다 (${FORM.map(q => q[1]).join(' · ')})` + (bad.length ? ' ✗ ' + bad.slice(0, 6).join(' | ') : ''));
      // (v7.4) 틀린 자세로 두 기준 사이에 멈춰 있는 사람: 관절 떨림(2%)이 만든 '반복'은 세지 않되, 까닭을 말해 준다 — 자세 오류를 오간 폭보다 먼저 본다(coach.js judge의 차례).
      //   차례가 바뀌면 떨림으로 보고 말없이 넘어간다: 등이 굽은 채 반쯤 숙이고 서 있는 사람이 아무 말도 듣지 못한다. 등이 굽은 힙힌지를 그림의 46% · 50%에 세워 90초 동안 본다
      { const round = FORM.find(q => q[1] === '등이 굽은 힙힌지')[2].c.bad, bad2 = []; let least = Infinity;
        for (const lv of LV) for (const p of [0.46, 0.5]) { const r = sweep('hinge', lv, { sec: 30, max: 90, who: () => p, c: { jit: 0.02, bad: round }, name: '등이 굽은 채 멈춤 ' + p }); least = Math.min(least, r.rej);
          if (leak(r) || r.rej < 1 || r.why !== C.E.round) bad2.push(`${lv} ${p * 100}%: ${r.reps}회 · 거부 ${r.rej} "${r.rej ? r.why : ''}"`);
          if (SHOW) console.log('     ' + 'hinge'.padEnd(14) + (`등이 굽은 채 ${p * 100}%에 멈춤/` + lv).padEnd(34) + `${r.reps}회 · 거부 ${r.rej} "${r.why}"`); }
        ok(!bad2.length, `운동하지 않는 사람 — 등이 굽은 채 두 기준 사이(그림의 46% · 50%)에 멈춘 힙힌지 × 난이도 3, 떨림 2%: 한 번도 세지 않고, 떨림이 만든 반복을 "${C.E.round}"로 거부한다(적어도 ${least}번)` + (bad2.length ? ' ✗ ' + bad2.join(' | ') : '')); } }
    // 같은 시작 자세에서 다른 운동을 하는 사람: 규칙이 가를 수 있는 짝은 막고, 가를 수 없는 짝은 여기에 적어 둔다(CANT: '차례인 운동' → 그 차례에 해도 통과하는 다른 운동들).
    //   통과 = 세트가 끝난다. 버티는 운동을 하려고 자세에 들어가는 한 번의 움직임으로 몇 초 인정됐다가 서는 것(오픈북 차례의 사이드 플랭크)은 막은 것으로 친다
    //   관절이 0.5% 떨리는 화면으로, 세트 시간의 두 배 동안 지켜본다(앱은 스스로 넘어가지 않는다: 문턱에 걸친 짝이 떨림 속에서 늦게라도 끝나는지 본다)
    { const FAM = { 누워서: ['ppt', 'breath9090', 'bridge', 'reverseCrunch', 'deadbug', 'hipIR'], 네발: ['birdDog', 'bear', 'catCow', 'rockback', 'tRot', 'child'], 엎드려: ['plank', 'proneY'], 서서: ['hinge', 'sldl', 'wallSit', 'wrist', 'splitSquat', 'hipFlexor'], '옆으로 누워': ['sidePlank', 'openBook', 'sideAbd'] };
      const CANT = {
        normal: { ppt: 'breath9090 bridge reverseCrunch deadbug hipIR', breath9090: 'ppt bridge reverseCrunch deadbug hipIR', hipIR: 'reverseCrunch deadbug', tRot: 'birdDog', child: 'birdDog bear catCow rockback tRot', sldl: 'hinge', wallSit: 'splitSquat hipFlexor', wrist: 'wallSit', hipFlexor: 'splitSquat' },
        hard: { ppt: 'reverseCrunch deadbug hipIR', breath9090: 'ppt bridge reverseCrunch deadbug hipIR', hipIR: 'ppt reverseCrunch deadbug', tRot: 'birdDog bear', child: 'birdDog bear catCow rockback tRot' }
      }, bad = []; let pairs = 0, cant = 0;
      for (const lv of ['normal', 'hard']) for (const fam in FAM) { if (lv === 'hard' && fam !== '누워서' && fam !== '네발') continue; // 하드는 규칙이 달라지는 변형(한 발 떼기 · 손 떼기)이 있는 두 갈래만
        for (const e of FAM[fam]) {
          const pass = FAM[fam].filter(o => o !== e).filter(o => { pairs++; const tp = SC.figTp(e, lv), st = SC.figStays(o, lv); return sweep(e, lv, { sec: 20, max: 40, c: { as: o, fps: 10, jit: 0.005 }, who: ms => (ms <= 0 ? 0 : st ? Math.min(1, ms / ENTER) : cyc(ms, tp)), name: 'x' + o }).took != null; }).join(' ');
          cant += pass ? pass.split(' ').length : 0;
          if (pass !== (CANT[lv][e] || '')) bad.push(`${lv} ${e} 차례에 통과하는 운동: "${pass}" (표에는 "${CANT[lv][e] || ''}")`);
          if (SHOW) console.log('     ' + lv.padEnd(7) + fam.padEnd(7) + (e + ' 차례').padEnd(18) + (pass ? '가르지 못함: ' + pass : '모두 막음'));
        } }
      ok(!bad.length, `운동하지 않는 사람 — 같은 시작 자세에서 다른 운동: ${pairs}짝 가운데 ${pairs - cant}짝은 막고, 가르지 못하는 ${cant}짝은 표(CANT)에 적어 둔다 (자세만 보는 골반 말기 · 호흡 · 차일드 포즈, 다리 · 팔의 움직임만 보는 와이퍼 · 네발 회전, 두 발 힙힌지와 한발 힙힌지, 벽 앉기와 스플릿 스쿼트 · 하프닐링, 손목 스트레칭과 벽 앉기. 브릿지 차례의 데드버그는 골반이 바닥에서 떠야 끝 위치로 보아 막는다)` + (bad.length ? ' ✗ ' + bad.join(' | ') : '')); }
    // 가만히 있는 사람은 폰이 기울었거나 몸이 돌아서 있어도 인정되지 않는다 (규칙을 몸에 견줘 재도록 바꾸며 함께 막은 것: 무릎을 바닥에 댄 네발 자세가 기운 화면에서 베어 플랭크로 인정됐다)
    { const bad = [];
      for (const id of live) for (const lv of LV) { if (keepOf(id, lv)) continue; for (const [name, c] of [['기울기 -10도', { roll: -10 }], ['돌아섬 +25도', { yaw: 25 }]]) { const r = sweep(id, lv, { sec: 30, max: 30, who: still, c: { ...c, fps: 10 }, name }); if (leak(r)) bad.push(`${id}/${lv} ${name}: ${r.rep ? r.reps + '회' : r.cs + '초'}`); } }
      ok(!bad.length, '운동하지 않는 사람 — 폰이 10도 기울었거나 몸이 25도 돌아서 있어도, 시작 자세로 가만히 있으면 인정되지 않는다' + (bad.length ? ' ✗ ' + bad.slice(0, 6).join(' | ') : '')); }
    /* ----- 이번에 바꾼 규칙을 하나씩 (표가 깨졌을 때 어느 규칙인지 바로 보이게) ----- */
    {
      const R1 = () => rng(1), at = (id, lv, p, c = {}) => { const cam = camera(id, lv, c); return C.build(cam.frame(p, R1()), cam.asp); };
      const rule = (id, lv, p, c, ctx = {}) => C.RULES[id](at(id, lv, p, c), ctx), ROLLS = [{}, { roll: 10 }, { roll: -10 }];
      // 시작 · 끝 위치의 기준
      { const bad = [];
        for (const id of B2.filter(k => k !== 'address' && k !== 'hip9090')) for (const lv of LV) { const v = [0, 0.2, 0.35, 0.75, 1].map(p => rule(id, lv, p).st); if (!(v[0] === 0 && v[1] === 0 && v[2] !== 1 && v[3] === 1 && v[4] === 1)) bad.push(id + '/' + lv + ' ' + v); }
        ok(!bad.length, '반복 운동의 기준(11가지 × 난이도 3): 그림이 움직이는 폭의 20%까지는 시작 위치, 75%부터는 끝 위치, 35%는 끝 위치가 아니다' + (bad.length ? ' ✗ ' + bad.join(' | ') : '')); }
      // 방향 판정: 한쪽 어깨 · 골반만 또렷해도 본다
      { const cam = camera('bridge', 'normal', { farVis: 0.3 }), l = cam.frame(0, R1()), dim = l.map(q => ({ ...q, visibility: Math.min(q.visibility, 0.3) }));
        ok(C.view(C.build(l, cam.asp)) === 'side' && C.view(C.build(dim, cam.asp)) === 'none', '방향 판정: 먼 쪽 어깨 · 골반의 보임이 낮아도(0.3) 옆모습으로 본다. 양쪽 다 흐리면 안 보이는 것'); }
      // 브릿지: 일직선을 지나 더 민 자세는 '시작 위치'가 아니라 끝 위치 + 허리 꺾임
      { const r = rule('bridge', 'normal', 1, { bad: f => ({ ...f, P: [f.P[0], f.P[1] - 12] }) });
        ok(r.st === 1 && r.errs.includes('arch') && !rule('bridge', 'normal', 1).errs.length, '브릿지: 골반을 일직선 너머로 12만큼 더 민 자세도 끝 위치로 읽고(시작 위치로 읽지 않는다) "허리가 꺾였어요"'); }
      // 버드독: 손발의 높이를 몸통 선에서 잰다 → 폰이 기울어도 바른 자세에 오류가 없고, 정말 높이 든 다리 · 팔은 기운 화면에서도 잡는다
      { const hiLeg = { bad: f => ({ ...f, F2: [f.F2[0], f.F2[1] - 16], K2: [f.K2[0], f.K2[1] - 8] }) }, hiArm = { bad: f => ({ ...f, W1: [f.W1[0], f.W1[1] - 16], E1: [f.E1[0], f.E1[1] - 8] }) };
        ok(ROLLS.every(c => LV.every(lv => !rule('birdDog', lv, 1, c).errs.length)) && ROLLS.every(c => rule('birdDog', 'normal', 1, { ...c, ...hiLeg }).errs.includes('legHigh') && rule('birdDog', 'normal', 1, { ...c, ...hiArm }).errs.includes('armHigh')),
          '버드독: 폰이 ±10도 기울어도 그림대로 뻗은 자세에는 오류가 없고, 골반 · 어깨 위로 높이 든 다리 · 팔은 기운 화면에서도 잡는다'); }
      // 한발 밸런스 · 팔로프: 골반선 · 어깨선을 몸통 선에 견준다
      { const tip = (id, c, i, d, ctx) => { const cam = camera(id, 'normal', c), l = cam.frame(1, R1()); l[i] = { ...l[i], y: l[i].y + d }; return C.RULES[id](C.build(l, cam.asp), ctx).errs; };
        const pb = c => { const P0 = at('pallof', 'normal', 1, c); return { base: { hx: P0.mH.x, nx: P0.nose.x, sw: P0.sw } }; };
        // 기운 화면에서는 골반이 떨어진 것과 윗몸이 기운 것의 이름이 바뀔 수 있다(화면의 수평을 모르므로). 어느 쪽이든 오류로 잡혀 세트가 선다
        ok(ROLLS.every(c => !rule('singleLeg', 'normal', 1, c).errs.length && tip('singleLeg', c, 23, 0.035).length) && tip('singleLeg', {}, 23, 0.035).join() === 'drop', '한발 밸런스: 폰이 ±10도 기울어도 바르게 선 자세에는 오류가 없고, 한쪽 골반이 떨어진 것은 기운 화면에서도 잡는다(곧은 화면에서는 "골반이 한쪽으로 떨어져요")');
        ok(rule('singleLeg', 'normal', 1, { bad: f => { const a = 14 * Math.PI / 180, q = v => [f.P[0] + (v[0] - f.P[0]) * Math.cos(a) - (v[1] - f.P[1]) * Math.sin(a), f.P[1] + (v[0] - f.P[0]) * Math.sin(a) + (v[1] - f.P[1]) * Math.cos(a)]; return { ...f, N: q(f.N), H: q(f.H), E1: q(f.E1), W1: q(f.W1), E2: q(f.E2), W2: q(f.W2) }; } }).errs.join() === 'lean', '한발 밸런스: 윗몸이 통째로 14도 기울면 "상체가 옆으로 기울었어요"(골반이 떨어진 것과 가려 말한다)');
        ok(ROLLS.every(c => !rule('pallof', 'normal', 1, c, pb(c)).errs.length && tip('pallof', c, 11, 0.045, pb(c)).includes('level')), '팔로프: 폰이 ±10도 기울어도 바르게 선 자세에는 오류가 없고, 한쪽 어깨가 처진 것은 기운 화면에서도 잡는다'); }
      // 엎드려 Y · 락백 · 어드레스 회전
      ok([{}, { roll: -10 }, { roll: 10 }].every(c => rule('proneY', 'normal', 0, c).st === 0 && rule('proneY', 'normal', 1, c).st === 1), '엎드려 Y 레이즈: 손의 높이를 몸통 선에서 잰다 → 폰이 ±10도 기울어도 엎드린 자세는 시작 위치, 든 자세는 끝 위치');
      ok([{ yaw: -25 }, { yaw: 25 }, { mir: true }].every(c => rule('rockback', 'normal', 0, c).st === 0 && rule('rockback', 'normal', 1, c).st === 1), '락백: 바닥에 댄 무릎 위에 허벅지가 선 각도(바닥 선 = 그 무릎 → 짚은 손)로 잰다 → 몸이 ±25도 돌아서 있어도 시작 · 끝 위치를 읽는다');
      { const a0 = at('address', 'normal', 0), a1 = at('address', 'normal', 1), b = { base: { hx: a0.mH.x, nx: a0.nose.x, sw: a0.swx } };
        ok(a1.swx / a0.swx < 0.5 && a1.sw / a0.sw > 0.7 && C.RULES.address(a1, b).st === 1 && C.RULES.address(a0, b).st === 0 && C.RULES.address(at('address', 'normal', 0.35), b).st !== 1,
          `어드레스 회전: 윗몸을 숙인 자세에서 끝까지 돌리면 어깨의 가로 폭은 ${(a1.swx / a0.swx * 100).toFixed(0)}%로 줄지만 두 어깨 사이 거리는 ${(a1.sw / a0.sw * 100).toFixed(0)}%에 그친다 → 가로 폭으로 센다 (35%만 돌린 것은 세지 않는다)`); }
      // 사이드 플랭크 · 베어 플랭크: 바닥 선(받친 팔 – 발)에서 뜬 높이로
      ok(ROLLS.every(c => ['easy', 'normal'].every(lv => !C.POSE.sidePlank.hold(at('sidePlank', lv, 0, c)) && C.POSE.sidePlank.hold(at('sidePlank', lv, 1, c)) && C.POSE.sidePlank.hold(at('sidePlank', lv, 0.75, c)))), '사이드 플랭크: 골반을 바닥에 내려놓은 시작 그림은 버티는 자세가 아니고, 골반을 든 자세(75%만 들어도)는 폰이 ±10도 기울어도 버티는 자세');
      ok([{}, { roll: 10 }, { roll: -10 }, { yaw: 25 }, { yaw: -25 }].every(c => ['easy', 'normal'].every(lv => rule('bear', lv, 0, c).errs.includes('hover') && !rule('bear', lv, 1, c).errs.length)), '베어 플랭크: 무릎을 바닥에 댄 네발 자세는 폰이 기울거나 몸이 돌아서 있어도 "무릎을 살짝 띄워요", 띄운 자세는 오류 없음');
      // 버티는 자세는 한 장만 맞아 보여서는 인정되지 않는다 · 한 번 튄 관절은 그 자리에서 새로 본다 · 끝 위치를 두세 장만 다녀온 것은 반복이 아니다
      { const cam = camera('wallSit', 'normal', {}), t = C.tracker('wallSit', 'side', {}); t.active = true; let o, hits = 0;
        for (let i = 0; i < 300; i++) { const lucky = i % 12 === 11; o = t.step(cam.frame(lucky ? 0.45 : 0, R1()), cam.asp, i * 66); if (lucky && C.POSE.wallSit.hold(C.build(cam.frame(0.45, R1()), cam.asp), false)) hits++; }
        ok(hits === 25 && o.vt === 0 && o.good === false, '벽에 기대 서 있는 사람: 열두 장에 한 장씩 앉은 것처럼 보여도(관절 떨림) 20초 동안 1초도 인정되지 않는다 (전에는 그런 한 장마다 1초)'); }
      { const cam = camera('plank', 'normal', {}), t = C.tracker('plank', 'side', {}); t.active = true; let o;
        const sh = d => cam.frame(1, R1()).map(q => ({ ...q, x: q.x + d }));
        for (let i = 0; i < 60; i++) o = t.step(sh(0), cam.asp, i * 66); const v0 = o.vt; for (let i = 60; i < 120; i++) o = t.step(sh(0.2), cam.asp, i * 66);
        ok(v0 > 3.5 && o.vt - v0 > 3.8 && o.good === true, '관절이 한 번 화면을 건너뛰는 것(다시 잡힘)은 그 자리에서 이어 본다: 플랭크 ' + o.vt.toFixed(1) + '초 인정'); }
      { const x = X('bridge', 'normal'), cam = camera('bridge', 'normal', {}), t = C.tracker('bridge', 'side', { tp: x.tp, per: 1 }); t.active = true; let o, i = 0;
        const feed = (p, n) => { for (let k = 0; k < n; k++) o = t.step(cam.frame(p, R1()), cam.asp, ++i * 66); };
        feed(0, 30); feed(0.7, 2); feed(0, 15); const blip = [o.reps, o.rej].join();
        feed(0.5, 3); feed(1, 4); feed(0.5, 3); feed(0, 15);
        ok(blip === '0,0' && o.reps === 0 && o.rej === 1 && o.why === C.WHY_FAST, '끝 위치를 두 장(0.13초) 다녀온 것은 반복이 아니다(세지도 거부하지도 않는다). 0.7초 만에 다녀온 것은 지금처럼 "너무 빨라요"'); }
      // 자세의 큰 갈래: 엉뚱한 자세에는 자세 오류 대신 시작 자세를 말한다 (준비 중에도)
      { const t = C.tracker('plank', 'side', {}), cam = camera('plank', 'normal', { pose: STANDING }); t.active = false; let o; for (let i = 0; i < 30; i++) o = t.step(cam.frame(0, R1()), cam.asp, i * 66);
        const prep = !o.errs.length && o.fix === C.POSE.plank.msg; t.active = true; for (let i = 30; i < 90; i++) o = t.step(cam.frame(0, R1()), cam.asp, i * 66);
        ok(prep && !o.errs.length && o.msg === C.POSE.plank.msg && o.good === false && o.vt === 0, '플랭크 차례에 서 있는 사람: "엉덩이가 처졌어요" 대신 "' + o.msg + '" (자세 오류 표시 없음 · 인정 없음)'); }
    }
    // 리버스 크런치의 시작 그림에서 무릎을 골반 둘레로 돌려 고관절 각도를 v도로 맞춘 그림 (아래 두 묶음이 함께 쓴다)
    const hipAtRC = v => { const f = EX.reverseCrunch.A, a = Math.atan2(-(f.N[1] - f.P[1]), f.N[0] - f.P[0]) - v * Math.PI / 180, o = { ...f }; for (const n of ['1', '2']) { const L = Math.hypot(f['K' + n][0] - f.P[0], f['K' + n][1] - f.P[1]), K = [f.P[0] + L * Math.cos(a), f.P[1] - L * Math.sin(a)]; o['F' + n] = [K[0] + f['F' + n][0] - f['K' + n][0], K[1] + f['F' + n][1] - f['K' + n][1]]; o['K' + n] = K; } return o; };
    /* ----- 기준 숫자를 하나씩 못 박는다: 기준 바로 안쪽 자세와 바로 바깥쪽 자세 -----
     * 표(조건 × 난이도)는 규칙이 바뀐 것은 알아채지만 숫자가 3~4도 움직인 것은 지나쳤다(v7.1 검증: 기준을 옮긴 68가지 가운데 40가지가 통과). 여기서는 좌우가 겹친 막대 그림을 그 숫자에 맞춰 세워 본다 */
    {
      const bad = [], RAD = Math.PI / 180, dirOf = (a, b) => Math.atan2(-(b[1] - a[1]), b[0] - a[0]) / RAD, at = (o, a, L) => [o[0] + L * Math.cos(a * RAD), o[1] - L * Math.sin(a * RAD)], len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const PP = (f, far = 0) => C.build(lm(f, far), asp), st = (id, f, ctx = {}) => C.RULES[id](PP(f), ctx).st, errs = (id, f, ctx = {}) => C.RULES[id](PP(f), ctx).errs;
      // 그림 f의 무릎(과 그 아래 발)을 골반 둘레로 돌려 고관절 각도(몸통 축 골반 → 어깨와 허벅지 사이)를 v도로 / 발을 무릎 둘레로 돌려 무릎 각도를 v도로 (sg = 도는 쪽)
      const hipAt = (f, v, legs = ['1', '2'], sg = 1) => { const o = { ...f }, a = dirOf(f.P, f.N); for (const n of legs) { const K = at(f.P, a - sg * v, len(f['K' + n], f.P)); o['F' + n] = [K[0] + f['F' + n][0] - f['K' + n][0], K[1] + f['F' + n][1] - f['K' + n][1]]; o['K' + n] = K; } return o; };
      const kneeAt = (f, v, legs = ['1', '2'], sg = 1) => { const o = { ...f }; for (const n of legs) o['F' + n] = at(f['K' + n], dirOf(f['K' + n], f.P) + sg * v, len(f['F' + n], f['K' + n])); return o; };
      // pin(이름, v → 참 · 거짓, 기준, 여유): 기준보다 여유만큼 아래에서는 lo, 위에서는 hi여야 한다
      const pin = (name, f, thr, eps, lo, hi) => { const a = f(thr - eps), b = f(thr + eps); if (a !== lo || b !== hi) bad.push(`${name} ${thr}: ${thr - eps} → ${a}(기대 ${lo}), ${thr + eps} → ${b}(기대 ${hi})`); };
      const B = EX.bridge, RC = EX.reverseCrunch, Q = EX.birdDog;
      // 반복 운동의 끝 · 시작 위치 (각도, ±1.5도)
      pin('브릿지 끝 위치(고관절)', v => st('bridge', hipAt(B.B, v)) === 1, 168, 1.5, false, true); pin('브릿지 시작 위치', v => st('bridge', hipAt(B.A, v)) === 0, 157, 1.5, true, false);
      pin('버드독 끝 위치(뻗은 다리의 고관절)', v => st('birdDog', hipAt(Q.B, v, ['2'])) === 1, 140, 1.5, false, true); pin('버드독 시작 위치', v => st('birdDog', hipAt(Q.B, v, ['2'])) === 0, 125, 1.5, true, false);
      pin('데드버그 끝 위치(뻗는 다리의 무릎)', v => st('deadbug', kneeAt(EX.deadbug.A, v, ['2'], -1)) === 1, 138, 1.5, false, true); pin('데드버그 시작 위치', v => st('deadbug', kneeAt(EX.deadbug.A, v, ['2'], -1)) === 0, 127, 1.5, true, false);
      pin('리버스 크런치 끝 위치(고관절)', v => st('reverseCrunch', hipAt(RC.A, v)) === 1, 91, 0.7, true, false); pin('리버스 크런치 시작 위치', v => st('reverseCrunch', hipAt(RC.A, v)) === 0, 95.5, 0.7, false, true);
      pin('힙힌지 끝 위치(고관절)', v => st('hinge', hipAt(EX.hinge.A, v)) === 1, 135, 1.5, true, false); pin('힙힌지 시작 위치', v => st('hinge', hipAt(EX.hinge.A, v)) === 0, 153, 1.5, false, true);
      pin('한발 힙힌지 끝 위치(더 접힌 쪽 고관절)', v => st('sldl', hipAt(EX.sldl.A, v)) === 1, 137, 1.5, true, false); pin('한발 힙힌지 시작 위치', v => st('sldl', hipAt(EX.sldl.A, v)) === 0, 155, 1.5, false, true);
      pin('스플릿 스쿼트 끝 위치(더 굽힌 무릎)', v => st('splitSquat', kneeAt(EX.splitSquat.A, v)) === 1, 124, 1.5, true, false); pin('스플릿 스쿼트 시작 위치', v => st('splitSquat', kneeAt(EX.splitSquat.A, v)) === 0, 140, 1.5, false, true);
      // 락백: 바닥에 댄 무릎 위에 허벅지가 선 각도(무릎 → 골반 선이 바닥 선 무릎 → 짚은 손에서 선 각도). 골반을 그 무릎 둘레로 돌려 v도로 세운다(윗몸은 골반을 따라간다). 발목은 어디에 있어도 같다(발끝을 세워 12cm 들린 발목)
      { const RB = EX.rockback.A, L = len(RB.P, RB.K1), thighAt = (v, lift = 0) => { const Pn = at(RB.K1, 180 - v, L), dx = Pn[0] - RB.P[0], dy = Pn[1] - RB.P[1]; return { ...RB, P: Pn, N: [RB.N[0] + dx, RB.N[1] + dy], H: [RB.H[0] + dx, RB.H[1] + dy], F1: [RB.F1[0], RB.F1[1] - lift], F2: [RB.F2[0], RB.F2[1] - lift] }; };
        for (const lift of [0, 7.5]) { pin(`락백 끝 위치(허벅지가 선 각도. 발목 ${lift})`, v => st('rockback', thighAt(v, lift)) === 1, 68, 1, true, false); pin(`락백 시작 위치(발목 ${lift})`, v => st('rockback', thighAt(v, lift)) === 0, 75, 1, false, true); }
        // 손이 안 보이면 화면의 수평에서 잰다(같은 기준). 무릎과 같은 쪽 손이 안 보이면 반대쪽 손으로
        const hid = (v, ids) => { const l = lm(thighAt(v), 0); for (const i of ids) l[i] = { ...l[i], visibility: 0.1 }; return C.RULES.rockback(C.build(l, asp)).st; };
        pin('락백 끝 위치(손이 안 보일 때)', v => hid(v, [15, 16]) === 1, 68, 1, true, false); pin('락백 시작 위치(한 손만 보일 때)', v => hid(v, [15]) === 0, 75, 1, false, true); }
      { const SA = EX.sideAbd.A, leg = v => ({ ...SA, F2: at(SA.P, dirOf(SA.P, SA.F1) + v, len(SA.F2, SA.P)) }), sa = f => C.RULES.sideAbd(C.build(lmV(f, 'front'), asp)).st;
        pin('옆으로 누워 다리 들기 끝 위치(두 다리가 벌어진 각도)', v => sa(leg(v)) === 1, 20, 1.5, false, true); pin('옆으로 누워 다리 들기 시작 위치', v => sa(leg(v)) === 0, 14, 1.5, true, false); }
      // 손의 높이로 보는 두 동작 (몸통 길이 대비)
      { const W = EX.wgs.A, T0 = len(W.N, W.P), hand = k => ({ ...W, W1: [W.W1[0], W.N[1] - k * T0] });
        pin('월드 그레이티스트 끝 위치(든 손이 어깨 위로)', k => st('wgs', hand(k)) === 1, 0.1, 0.03, false, true); pin('월드 그레이티스트 시작 위치(어깨 아래로)', k => st('wgs', hand(k)) === 0, -0.1, 0.03, true, false);
        const Y = EX.proneY.A, TY = len(Y.N, Y.P), flatLegs = { K1: [62, Y.P[1]], F1: [36, Y.P[1]], K2: [62, Y.P[1]], F2: [36, Y.P[1]] }, arms = k => ({ ...Y, ...flatLegs, W1: [178, Y.N[1] - k * TY], W2: [178, Y.N[1] - k * TY] }); // 다리를 바닥과 나란히 놓으면 '위쪽'이 화면의 위쪽이다
        pin('엎드려 Y 끝 위치(손이 어깨보다 높이)', k => st('proneY', arms(k)) === 1, 0.055, 0.01, false, true); pin('엎드려 Y 시작 위치', k => st('proneY', arms(k)) === 0, -0.015, 0.01, true, false);
        const noFeet = k => { const l = lm(arms(k), 0); l[27] = { ...l[27], visibility: 0.1 }; l[28] = { ...l[28], visibility: 0.1 }; return C.RULES.proneY(C.build(l, asp)).st; }; // 발목이 안 보이면 몸통 선의 방향으로 잰다: 그림의 몸통은 어깨 쪽이 2.3도 높아, 40만큼 앞에 있는 손이 0.033만큼 낮게 읽힌다(기준은 같다)
        pin('엎드려 Y 끝 위치(발목이 안 보일 때)', k => noFeet(k) === 1, 0.055 + 0.033, 0.02, false, true); pin('엎드려 Y 시작 위치(발목이 안 보일 때)', k => noFeet(k) === 0, -0.015 + 0.033, 0.02, true, false); }
      // 브릿지: 고관절이 펴져도 골반이 바닥에 있으면(어깨 – 발을 이은 선 위로 6%를 못 넘으면) 끝 위치가 아니다
      { const flat = y => ({ ...hipAt(B.A, 175), F1: [160, y], F2: [160, y] }), up = f => { const P0 = PP(f), a = P0.S, c = P0.la.y > P0.ra.y ? P0.la : P0.ra, L = Math.hypot(a.x - c.x, a.y - c.y); return -(P0.H.y - (a.y + (c.y - a.y) * (P0.H.x - a.x) / (c.x - a.x))) / L; };
        const lo = flat(129), hi = flat(139);
        if (!(up(lo) > 0.03 && up(lo) < 0.05 && st('bridge', lo) !== 1 && up(hi) > 0.07 && up(hi) < 0.09 && st('bridge', hi) === 1)) bad.push(`브릿지의 골반 높이 0.06: ${up(lo).toFixed(3)} → ${st('bridge', lo)}, ${up(hi).toFixed(3)} → ${st('bridge', hi)}`); }
      // 버드독: 뻗은 발 · 손의 높이(받친 팔과 허벅지가 선 방향으로 잰다. 그림의 받친 손을 어깨 바로 아래에 두면 그 방향이 화면의 위쪽이다)
      { const T0 = len(Q.A.N, Q.A.P), base = { ...Q.B, W2: [Q.B.N[0], 120], E2: [Q.B.N[0], 104] }, e = f => errs('birdDog', f);
        pin('버드독 다리 높이(골반 위로)', k => e({ ...base, F2: [base.F2[0], base.P[1] - k * T0] }).includes('legHigh'), 0.22, 0.02, false, true);
        pin('버드독 팔 높이(어깨 위로)', k => e({ ...base, W1: [base.W1[0], base.N[1] - k * T0] }).includes('armHigh'), 0.33, 0.03, false, true);
        const hid = lm({ ...base, F2: [base.F2[0], base.P[1] - 0.4 * T0] }, 0); for (const i of [12, 14, 16, 23, 25, 27]) hid[i] = { ...hid[i], visibility: 0.2 }; // 받친 팔(먼 쪽)과 받친 다리(가까운 쪽)가 모두 안 보임
        if (C.RULES.birdDog(C.build(hid, asp)).errs.length) bad.push('버드독: 받친 팔과 허벅지가 안 보이면 높이를 따지지 않는다'); }
      // 베어 플랭크: 무릎을 띄운 높이(바닥 선 손 – 발에서, 몸통 길이 대비) · 등의 기울기
      { const G = EX.bear.A, T0 = len(G.N, G.P), kn = k => ({ ...G, K1: [G.K1[0], 120 - k * T0], K2: [G.K2[0], 120 - k * T0] }), hold = (f, was) => C.POSE.bear.hold(PP(f), was);
        pin('베어 플랭크: 띄웠다고 보기 시작하는 높이', k => hold(kn(k), false), 0.07, 0.015, false, true); pin('베어 플랭크: 띄운 뒤에 내려놓았다고 보는 높이', k => hold(kn(k), true), 0.03, 0.008, false, true);
        pin('베어 플랭크: "무릎을 살짝 띄워요"', k => errs('bear', kn(k)).includes('hover'), 0.05, 0.015, true, false);
        const tip = d => { const y = 90 - 48 * d / Math.sqrt(1 - d * d); return { ...kn(0.2), N: [G.P[0] + 48, y], H: [G.P[0] + 62, y - 8], P: [G.P[0], 90] }; }; // d = 어깨가 골반보다 높은 만큼(몸통 길이 대비 = 기운 각도의 사인)
        pin('베어 플랭크: 엉덩이를 치켜듦(골반이 어깨보다 높이)', d => errs('bear', tip(d)).includes('flat'), -0.17, 0.04, true, false); pin('베어 플랭크: 어깨가 골반보다 너무 높음', d => errs('bear', tip(d)).includes('flat'), 0.5, 0.05, false, true); }
      // 벽 앉기: 앉았다고 보기 시작하는 무릎 각도 135도 · 앉은 뒤에는 143도까지 · '더 굽혀 앉아요'는 140도
      { const sit = v => kneeAt(EX.wallSit.B, v), hold = (v, was) => C.POSE.wallSit.hold(PP(sit(v)), was);
        pin('벽 앉기: 앉았다고 보기 시작하는 무릎 각도', v => hold(v, false), 135, 1.5, true, false); pin('벽 앉기: 앉은 뒤에 일어섰다고 보는 무릎 각도', v => hold(v, true), 143, 1.5, true, false);
        pin('벽 앉기: "무릎을 조금 더 굽혀 앉아요"', v => errs('wallSit', sit(v)).includes('sitLower'), 140, 1.5, false, true); }
      // 사이드 플랭크: 골반(26%) · 어깨(30%)가 바닥 선에서 뜬 높이. 팔이 안 보일 때는 몸 선의 기울기 8도
      { const S = EX.sidePlank.B, hold = f => C.POSE.sidePlank.hold(C.build(lmV(f, 'front'), asp)), hipUp = f => { const P0 = C.build(lmV(f, 'front'), asp); return (120 / 130 - P0.mH.y) / P0.torso; };
        const lo = { ...S, P: [100, 107.2] }, hi = { ...S, P: [100, 105.6] };
        if (!(hipUp(lo) > 0.235 && hipUp(lo) < 0.26 && !hold(lo) && hipUp(hi) > 0.26 && hipUp(hi) < 0.285 && hold(hi))) bad.push(`사이드 플랭크 골반 높이 0.26: ${hipUp(lo).toFixed(3)} → ${hold(lo)}, ${hipUp(hi).toFixed(3)} → ${hold(hi)}`);
        // 받친 팔이 가려져 있고 보이는 팔(위쪽 팔)보다 몸통 길이의 15% 넘게 낮으면 바닥 선을 모르는 것으로 한다(ground) → 몸 선의 기울기로 본다. 골반을 내려놓은 시작 그림(몸 선은 10도쯤 기울었다)을 가려진 팔의 높이만 바꿔 가며 본다:
        // 바닥 선을 알면 '골반이 떠 있지 않다'(버티는 자세 아님), 모르면 기울기 8도를 넘어 버티는 자세로 읽힌다
        { const A0 = EX.sidePlank.A, T0 = len(A0.N, A0.P), low = k => { const y = 100 + k * T0, l = lmV({ ...A0, E2: [70, 100], W2: [90, 100], E1: [52, y], W1: [74, y] }, 'front'); for (const i of [13, 15]) l[i] = { ...l[i], visibility: 0.1 }; return C.POSE.sidePlank.hold(C.build(l, asp)); };
          pin('바닥 선: 가려진 받친 팔이 보이는 팔보다 낮은 높이', k => low(k), 0.15, 0.03, false, true); }
        if (!(hold({ ...S, N: [50, 103] }) && !hold({ ...S, N: [50, 107] }))) bad.push('사이드 플랭크 어깨 높이 0.3: 어깨가 팔꿈치 위로 17만큼 들리면 버티는 자세, 13이면 아니다');
        const noArm = (f, sy) => { const l = lmV({ ...f, N: [50, sy], E1: [52, sy], E2: [52, sy], W1: [74, sy], W2: [74, sy] }, 'front'); for (const i of [13, 14, 15, 16]) l[i] = { ...l[i], visibility: 0.1 }; return C.POSE.sidePlank.hold(C.build(l, asp)); };
        if (!(noArm(S, 100) && !noArm(S, 106))) bad.push('사이드 플랭크(팔이 안 보일 때): 몸 선이 8도 넘게 기울어야 버티는 자세'); }
      // 한발 밸런스 · 팔로프: 골반선 · 어깨선이 몸통과 직각에서 벗어난 각도 (앞에서 본 사람: 골반 폭 0.09, 어깨 폭 0.15)
      { const tipped = (i, d) => { const l = back.map(q => ({ ...q })); l[i].y += d; return C.build(l, 0.75); }, T = Math.tan;
        pin('한발 밸런스: 골반이 한쪽으로 떨어짐', v => C.RULES.singleLeg(tipped(23, 0.09 * T(v * RAD))).errs.includes('drop'), 7, 1.5, false, true);
        pin('한발 밸런스: 어깨선이 기욺', v => C.RULES.singleLeg(tipped(11, 0.15 * T(v * RAD))).errs.includes('lean'), 9, 1.5, false, true);
        const P0 = C.build(front, 0.75), b = { base: { hx: P0.mH.x, nx: P0.nose.x, sw: P0.sw } }, tf = (i, d) => { const l = front.map(q => ({ ...q })); l[i].y += d; return C.build(l, 0.75); };
        pin('팔로프: 어깨 수평', v => C.RULES.pallof(tf(11, 0.15 * T(v * RAD)), b).errs.includes('level'), 10, 1.5, false, true);
        // 어드레스 회전: 어깨의 가로 폭이 기준의 74% 아래면 끝 위치, 88% 위면 시작 위치
        const wide = r => { const l = front.map(q => ({ ...q })); l[11].x = 0.5 + 0.1 * r; l[12].x = 0.5 - 0.1 * r; return C.build(l, 0.75); }, ab = { base: { hx: P0.mH.x, nx: P0.nose.x, sw: P0.swx } };
        pin('어드레스 회전 끝 위치(어깨 폭)', r => C.RULES.address(wide(r), ab).st === 1, 0.74, 0.012, true, false); pin('어드레스 회전 시작 위치', r => C.RULES.address(wide(r), ab).st === 0, 0.88, 0.012, false, true);
        // 어깨의 가로 폭(swx)은 두 발목이 몸통 길이의 20% 넘게 떨어져 있을 때만 발목을 이은 선의 방향으로 잰다(모은 발로는 바닥 방향을 알 수 없다 → 화면의 가로로). 발목 선을 20도 기울여 놓고 본다
        const feet = d => { const l = front.map(q => ({ ...q })), T0 = P0.torso, c = Math.cos(20 * RAD), sn = Math.sin(20 * RAD); l[27] = { ...l[27], x: 0.5 + d * T0 * c / 2 / 0.75, y: 0.9 + d * T0 * sn / 2 }; l[28] = { ...l[28], x: 0.5 - d * T0 * c / 2 / 0.75, y: 0.9 - d * T0 * sn / 2 }; const Q = C.build(l, 0.75); return Q.swx / Q.sw; };
        pin('어깨의 가로 폭: 발목 선으로 재기 시작하는 발 간격', d => feet(d) < 0.97, 0.2, 0.03, false, true); }
      // 자세의 큰 갈래: 바닥 운동인데 몸통이 수직에서 30도 안으로 서 있으면, 서서 하는 운동인데 수평에서 30도 안으로 누워 있으면 '시작 자세'
      { const trunk = a => PP({ ...EX.hinge.A, N: at(EX.hinge.A.P, a, 36), H: at(EX.hinge.A.P, a, 50) });
        pin('큰 갈래: 바닥 운동(플랭크)의 몸통이 선 각도', a => C.POSE.plank.fam(trunk(a)), 60, 2, true, false); pin('큰 갈래: 서서 하는 운동(벽 앉기)의 몸통이 누운 각도', a => C.POSE.wallSit.fam(trunk(a)), 30, 2, false, true); }
      // 차일드 포즈: 윗몸이 수평에서 45도 안으로 숙여져 있을 것 (발은 엉덩이 가까이 둔 채 윗몸만 세워 본다)
      { const Cc = EX.child.B, up = a => PP({ ...Cc, N: at(Cc.P, a, 46), H: at(Cc.P, a, 60) });
        pin('차일드 포즈: 윗몸을 숙인 각도', a => C.POSE.child.hold(up(a)), 45, 2, true, false); }
      ok(!bad.length, '기준 숫자 하나하나: 기준 바로 안쪽 자세는 받아들이고 바로 바깥쪽 자세는 받아들이지 않는다 (반복 운동 열 가지의 끝 · 시작 위치, 브릿지의 골반 높이, 버드독의 팔다리 높이, 베어 플랭크, 벽 앉기, 사이드 플랭크, 한발 밸런스, 팔로프, 어드레스 회전, 어깨의 가로 폭, 바닥 선, 차일드 포즈, 자세의 큰 갈래)' + (bad.length ? ' ✗ ' + bad.join(' | ') : ''));
    }
    /* ----- 내 모습 확대(v7.1 카메라 화면)에 쓰는 두 가지: 보이는 관절을 둘러싼 상자(boxOf)와 뼈대의 선 굵기(draw) -----
     * 판정과는 상관없지만 틀리면 내 모습이 엉뚱하게 잘리거나 선이 굵어진다 (v7.1 마무리: 시험이 하나도 없어, 상자에 넣는 관절 수 · 보임 기준 · 화면 안으로 자르기 · 선 굵기를 바꿔도 통과했다) */
    { const pt = (x, y, v = 0.9) => ({ x, y, visibility: v }), blank = () => Array.from({ length: 33 }, () => pt(0.5, 0.5, 0.1)), eq = (a, b) => !!a && a.length === 4 && a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
      const l = blank(); l[11] = pt(0.3, 0.2); l[12] = pt(0.6, 0.25); l[27] = pt(0.4, 0.9, 0.5); l[15] = pt(0.05, 0.5, 0.3); l[1] = pt(0.01, 0.01); // 15번은 흐려서(0.3), 1번(눈)은 그리지 않는 점이라 상자에 넣지 않는다
      const three = C.boxOf(l), two = blank(); two[11] = pt(0.3, 0.2); two[12] = pt(0.6, 0.25);
      const out = l.map(q => ({ ...q })); out[28] = pt(1.2, -0.1); out[31] = pt(-0.3, 1.4);
      ok(eq(three, [0.3, 0.2, 0.6, 0.9]) && C.boxOf(two) === null && C.boxOf(null) === null && eq(C.boxOf(out), [0, 0, 1, 1]),
        '내 모습의 상자(boxOf): 보임 0.4 이상인 그리는 관절을 모두 담고(세 개면 된다 · 보임 0.5도 담는다 · 0.3과 그리지 않는 점은 뺀다), 화면 밖으로 나간 관절은 화면 가장자리로 자르고, 관절이 둘뿐이거나 몸이 없으면 null → ' + JSON.stringify(three));
      const pen = k => { const g = { clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() {} }; C.draw({ width: 640, height: 480, getContext: () => g }, l, false, k); return g.lineWidth; };
      ok(Math.abs(pen(1) - 640 / 90) < 1e-9 && Math.abs(pen(undefined) - 640 / 90) < 1e-9 && Math.abs(pen(2) - 640 / 180) < 1e-9, `뼈대의 선 굵기(draw): 화면이 내 모습을 k배로 키워 보여 주면 선을 k분의 1로 그린다(화면에서는 같은 굵기) → 1배 ${pen(1).toFixed(2)} · 2배 ${pen(2).toFixed(2)}`); }
    /* ----- 추적기의 시간 · 떨림 기준을 하나씩 ----- */
    {
      const R1 = () => rng(1);
      // 버티기의 시작: 맞는 자세가 세 장 넘게, 0.12초 넘게 이어져야 인정이 시작된다 (한두 장 맞아 보이는 것은 떨림이다)
      { const cam = camera('plank', 'normal', {}), go = (gap, n) => { const t = C.tracker('plank', 'side', {}); t.active = true; let o; for (let i = 0; i < n; i++) o = t.step(cam.frame(1, R1()), cam.asp, 1000 + i * gap); return o.good; };
        ok(go(66, 2) === false && go(66, 3) === true && go(130, 2) === false && go(33, 4) === false && go(33, 5) === true, '버티기의 시작: 맞는 자세 두 장(0.13초)으로는 인정되지 않고, 세 장이 0.12초 넘게 이어지면 인정된다 (초당 30장에서는 다섯 장째)'); }
      // 몸통이 영상 한 장 사이에 화면 높이의 12% 넘게 튄 것: 한 번은 그 자리에서 이어 보고(다시 잡힘), 두 번 이어지면 몸이 안 보이는 것
      { const cam = camera('plank', 'normal', {}), hop = (d, n) => { const t = C.tracker('plank', 'side', {}); t.active = true; let o; for (let i = 0; i < 20; i++) o = t.step(cam.frame(1, R1()), cam.asp, i * 66); for (let k = 1; k <= n; k++) o = t.step(cam.frame(1, R1()).map(q => ({ ...q, x: q.x + k * d / cam.asp })), cam.asp, (19 + k) * 66); return o.view; };
        ok(hop(0.14, 1) === 'side' && hop(0.14, 2) === 'none' && hop(0.10, 2) === 'side', '사람이 아닌 것: 몸통이 한 장 사이에 화면 높이의 14%를 건너뛰어도 한 번은 그대로 보고, 두 번 이어지면 "몸이 안 보임". 10%씩 움직이는 것은 사람이다'); }
      // 끝 위치에 머문 시간(PEAK 0.3초): 두 기준 사이를 천천히 지나다 끝 위치가 세 장(0.2초) 읽히고 시작 위치로 돌아온 것은 세지도 거부하지도 않는다. 여섯 장(0.4초) 머물다 1초 남짓 만에 돌아온 것은 '너무 빨라요'
      { const x = X('bridge', 'normal'), cam = camera('bridge', 'normal', {}), go = top => { const t = C.tracker('bridge', 'side', { tp: x.tp, per: 1 }); t.active = true; let o, i = 0; const feed = (p, n) => { for (let k = 0; k < n; k++) o = t.step(cam.frame(p, R1()), cam.asp, ++i * 66); }; feed(0, 30); feed(0.45, 10); feed(0.8, top); feed(0.2, 15); return [o.reps, o.rej, o.why].join(); };
        ok(go(1) === '0,0,' && go(3) === '0,0,' && go(6) === '0,1,' + C.WHY_FAST, '천천히 올라가는 길에 끝 위치가 한 장(0.07초) · 세 장(0.2초) 읽혔다가 시작 위치로 읽힌 것은 떨림이다: 세지도 "너무 빨라요"라고 하지도 않는다. 0.4초 머문 것은 지금처럼 거부한다 → ' + go(3) + ' / ' + go(6)); }
      // 오간 폭(TRAVEL 1.7 · Q_T 0.6초): 시작 기준을 살짝 밑돌다가 끝 기준을 살짝 넘겨 0.5초 머물고 돌아온 것(읽은 값이 두 기준 사이 거리의 1.5배만 오갔다)은 떨림이다 — 세지 않고, '너무 빨라요'라고 하지도 않는다(오간 폭을 빠르기보다 먼저 본다).
      // 그런 것이 2.5초마다 이어져도 움직임으로 치지 않아, 한 템포 + 3초 뒤에는 '끝까지 움직여요'를 듣는다. 같은 박자로 그림의 0%와 80%를 오가면 '너무 빨라요'(진짜로 빠른 반복)
      { const x = X('bridge', 'normal'), cam = camera('bridge', 'normal', {}), qOf = p => C.RULES.bridge(C.build(cam.frame(p, R1()), cam.asp), {}).q, near = v => { let best = 0; for (let p = 0; p <= 1.0001; p += 0.005) if (Math.abs(qOf(p) - v) < Math.abs(qOf(best) - v)) best = p; return best; };
        const pS = near(-0.25), pE = near(1.25), go = (lo, hi, n) => { const t = C.tracker('bridge', 'side', { tp: x.tp, per: 1 }); t.active = true; let o, i = 0; const feed = (p, k) => { for (let j = 0; j < k; j++) o = t.step(cam.frame(p, R1()), cam.asp, ++i * 66); }; for (let r = 0; r < n; r++) { feed(lo, 30); feed(hi, 8); } feed(lo, 30); return o; };
        const one = go(pS, pE, 1), many = go(pS, pE, 8), real = go(0, 0.8, 8);
        ok(Math.abs(qOf(pS) + 0.25) < 0.1 && Math.abs(qOf(pE) - 1.25) < 0.1 && one.reps === 0 && one.rej === 0 && many.reps === 0 && many.rej === 0 && many.idle === 'deep' && many.msg === C.IDLE_MSG.deep && real.reps === 0 && real.rej >= 6 && real.why === C.WHY_FAST,
          `두 기준을 살짝씩만 넘나든 것(폭 1.5배)은 세지도 거부하지도 않고 움직임으로도 치지 않는다 → 여덟 번 이어져도 ${many.reps}회 · 거부 ${many.rej} · "${many.msg}". 같은 박자로 크게 오가면 거부 ${real.rej}번 "${real.why}"`); }
      // 한발 밸런스: 앉아서 두 발의 높이만 다른 사람(90/90으로 앉아 한 발을 든 것처럼 읽히는 자세)은 한 발로 선 것이 아니다 (골반이 디딘 발보다 충분히 위에 있어야 한다)
      { const S9 = EX.hip9090.A, T0 = Math.hypot(S9.N[0] - S9.P[0], S9.N[1] - S9.P[1]), sit = { ...S9, F1: [S9.F1[0], S9.F1[1] - 0.3 * T0] }, up = { ...EX.singleLeg.A, ...X('singleLeg', 'normal').B };
        const hold = f => C.POSE.singleLeg.hold(C.build(lmV(f, 'back'), asp)), Ps = C.build(lmV(sit, 'back'), asp);
        ok(Math.abs(Ps.la.y - Ps.ra.y) > 0.12 * Ps.torso && Math.atan2(Math.abs(Ps.mS.x - Ps.mH.x), Math.abs(Ps.mH.y - Ps.mS.y)) * 180 / Math.PI < 20 && !hold(sit) && hold(up), '한발 밸런스: 윗몸을 세우고 앉아 두 발의 높이만 다른 자세는 버티는 자세가 아니다. 한 발로 선 그림의 자세는 버티는 자세'); }
      // 그 운동의 자세를 벗어났다 돌아온 것은 반복이 아니다: 누웠다가 일어섰다가 다시 누워도(선 몸은 고관절이 펴져 '끝 위치'로 읽힌다) 브릿지 · 데드버그 · 버드독이 세어지지 않는다
      { const bad = [];
        for (const id of ['bridge', 'deadbug', 'birdDog']) for (const lv of LV) { const x = X(id, lv), lie = camera(id, lv, {}), up = camera(id, lv, { pose: STANDING }), t = C.tracker(id, 'side', { tp: x.tp, per: x.per }); t.active = true; let o, i = 0;
          for (let k = 0; k < 3; k++) { for (let n = 0; n < 45; n++) o = t.step(lie.frame(0, R1()), lie.asp, ++i * 66); for (let n = 0; n < 60; n++) o = t.step(up.frame(0, R1()), up.asp, ++i * 66); }
          for (let n = 0; n < 30; n++) o = t.step(lie.frame(0, R1()), lie.asp, ++i * 66);
          if (o.reps || o.rej || o.vt) bad.push(`${id}/${lv}: ${o.reps}회 · 거부 ${o.rej} · ${o.vt.toFixed(1)}초`); }
        ok(!bad.length, '누웠다 일어섰다만 되풀이하는 사람(동작은 한 번도 하지 않음): 브릿지 · 데드버그 · 버드독이 한 번도 세어지지 않는다 (자세를 벗어난 채 0.3초가 넘으면 하던 반복을 버린다)' + (bad.length ? ' ✗ ' + bad.join(' | ') : '')); }
      // 움직임을 보는 운동: 지켜보는 관절(캣카우의 머리)이 가만히 있는 관절들(손 · 무릎 · 발)의 일렁임보다 두 배 넘게 움직여야 한다
      { const cam = camera('catCow', 'normal', {}), x = X('catCow', 'normal'), P0 = C.build(cam.frame(0, R1()), cam.asp), r = 0.6 * 0.08 * P0.torso, TAU = 2 * Math.PI, REF = [11, 12, 13, 14, 15, 16, 25, 26, 27, 28], HEAD = [0, 7, 8];
        // 온몸은 제자리, 가만히 있는 관절은 반지름 r의 원을(3초에 한 바퀴, 관절마다 다른 때에), 머리는 그 k배의 원을 그린다. shift = 온몸이 통째로 오가는 폭
        const sway = (k, sec, shift = 0) => { const t = C.tracker('catCow', 'side', { tp: x.tp, per: x.per }); t.active = true; let o; const base = cam.frame(0, R1());
          for (let i = 0; i < sec * 15; i++) { const ms = i * 66.7, l = base.map(q => ({ ...q })), w = TAU * ms / 3000, sx = shift * Math.sin(TAU * ms / 7000) / cam.asp;
            REF.forEach((j, n) => { l[j].x += r * Math.cos(w + n) / cam.asp; l[j].y += r * Math.sin(w + n); }); HEAD.forEach(j => { l[j].x += k * r * Math.cos(w) / cam.asp; l[j].y += k * r * Math.sin(w); });
            for (const q of l) q.x += sx; o = t.step(l, cam.asp, 1000 + ms); }
          return o; };
        const a = sway(1.6, 30), b = sway(2.6, 30), c = sway(1, 30, 0.5 * P0.torso);
        ok(a.vt === 0 && a.idle === 'move' && b.vt > 20 && b.good === true && c.vt === 0, `움직임의 폭은 떨림의 두 배(NOISE)를 넘어야 한다: 머리가 다른 관절의 1.6배로 일렁이면(기준 폭 0.08은 넘는다) ${a.vt.toFixed(0)}초, 2.6배로 움직이면 30초 가운데 ${b.vt.toFixed(0)}초 인정. 온몸이 통째로 몸통 길이의 절반씩 오가도 ${c.vt.toFixed(0)}초(몸에서 잰다)`); }
      // 움직임이 한 번 보인 것으로는 인정하지 않는다(다음 움직임이 이어져야 한다) · 상자를 새로 잰 지 2초(MV_MIN)가 안 된 움직임은 앞의 것과 한 번으로 친다 · 세트 첫 장의 튄 자리는 움직임이 아니다
      { const cam = camera('catCow', 'normal', {}), x = X('catCow', 'normal'), run = (moves, sec, first = 0) => { const t = C.tracker('catCow', 'side', { tp: x.tp, per: x.per }); t.active = true; let o, at5 = null;
          for (let i = 0; i < sec * 15; i++) { const s = i / 15, p = i === 0 ? first : moves.filter(m => s >= m).length % 2; o = t.step(cam.frame(p, R1()), cam.asp, 1000 + i * 66.7); if (at5 == null && s >= 5) at5 = { lead: o.lead, good: o.good }; }
          return { o, at5, t }; };
        const once = run([1], 20), twice = run([1, 4], 20), quick = run([1, 1.3], 20), glitch = run([], 6, 1);
        ok(once.o.vt === 0 && once.o.good === false && once.o.idle === 'move', '움직임을 보는 운동: 머리를 한 번 들고 그대로 있는 사람(움직임이 한 번만 보임)은 20초 동안 1초도 인정되지 않는다 → ' + once.o.msg);
        ok(twice.o.vt > 9 && twice.o.vt < 12.5 && twice.at5.lead === false && twice.at5.good === true, `움직임이 3초 간격으로 두 번 이어지면 그때(세트 5초째에는 이미) 인정이 시작되고, 첫머리의 시간도 돌려준다: ${twice.o.vt.toFixed(1)}초 (마지막 움직임 뒤로 멈춤 2초 + 3.5초 + 이어 주는 1초까지)`);
        ok(quick.o.vt === 0 && quick.t.hit0 == null, '0.3초 만에 들었다 내린 것은 움직임 한 번이다(상자를 새로 잰 지 2초가 안 됐다): 인정되지 않는다');
        ok(glitch.t.movedAt == null && glitch.o.vt === 0, '세트의 첫 장에서 머리가 튄 자리에 찍힌 것(다음 장부터 제자리)은 움직임이 아니다: 고르게 한 자리가 자리를 잡는 첫 반 초는 상자에 넣지 않는다'); }
      // 어드레스 회전의 기준 폭: 한 템포가 지나도록 기준의 88%(시작 위치 기준)를 한 번도 못 넘으면 그동안의 가장 넓은 폭으로 옮긴다
      { const wide = r => { const l = front.map(q => ({ ...q })); l[11].x = 0.5 + 0.1 * r; l[12].x = 0.5 - 0.1 * r; return l; }, re = r => { const t = C.tracker('address', 'front', {}); t.active = false; let i = 0; for (; i < 30; i++) t.step(wide(1), 0.75, i * 66); const w0 = t.ctx.base.sw; t.active = true; for (; i < 160; i++) t.step(wide(r), 0.75, i * 66); return t.ctx.base.sw / w0; };
        ok(near(re(0.86), 0.86, 0.01) && near(re(0.9), 1, 0.01), `어드레스 회전: 어깨 폭이 기준의 86%인 채로 8초가 지나면 그 폭이 새 기준이 되고(${re(0.86).toFixed(2)}), 90%면(시작 위치로 읽힌다) 기준은 그대로다(${re(0.9).toFixed(2)})`); }
      // 한 다리만 움직이는 동작의 고관절 각도는 몸통 축(좌우의 가운데끼리)으로 잰다: 몸이 돌아서 있어도 끝 위치가 그림의 55~63%에서 읽힌다(가까운 쪽 어깨 · 골반으로만 재면 69~74%까지 밀려 75%에 걸친다)
      { const at = (id, p, c) => { const cam = camera(id, 'normal', c); return C.RULES[id](C.build(cam.frame(p, R1()), cam.asp)).st; }, TURNED = [{ yaw: 25 }, { yaw: -25 }, { mir: true, yaw: 15 }, { mir: true, yaw: -15 }, { mir: true, yaw: 25 }, { mir: true, yaw: -25 }];
        ok(TURNED.every(c => at('sldl', 0.66, c) === 1 && at('sldl', 0.27, c) === 0 && at('sldl', 0.4, c) !== 1) && TURNED.every(c => at('birdDog', 0.66, c) === 1 && at('birdDog', 0.3, c) === 0 && at('birdDog', 0.4, c) !== 1),
          '한발 힙힌지 · 버드독: 몸이 ±25도 돌아서 있어도(반대쪽을 보고 선 것도) 그림의 66%는 끝 위치, 27~30%는 시작 위치, 40%는 끝 위치가 아니다 (계약점 75% · 20% · 35%보다 안쪽까지 여유가 있다)'); }
      // 네발 흉추 회전의 버티는 자세: 어깨 가운데–골반 가운데 선이 바닥 선에서 50도 안
      { const T = EX.tRot.A, tip = a => ({ ...T, N: [T.P[0] + 48 * Math.cos(a * Math.PI / 180), T.P[1] - 48 * Math.sin(a * Math.PI / 180)], W2: [T.P[0] + 48 * Math.cos(a * Math.PI / 180), 120], E2: [T.P[0] + 48 * Math.cos(a * Math.PI / 180), 104] }), hold = a => C.POSE.tRot.hold(C.build(lm(tip(a), 0), asp));
        ok(hold(46) === true && hold(54) === false, '네발 흉추 회전: 몸통이 바닥 선에서 46도 기운 것까지는 네발 자세로 보고, 54도면 아니다'); }
      // 바닥 선(ground): 보이는 팔보다 뚜렷이(몸통 길이의 15% 넘게) 낮은 팔이 가려져 있으면 받친 쪽이 안 보이는 것 → 바닥 선을 모른다고 본다. 조금 낮은 것(6%)은 보이는 쪽으로 잰다
      { const cam = camera('bear', 'normal', { roll: -10 }), base = cam.frame(0, R1()), P0 = C.build(base, cam.asp), far = d => { const l = base.map(q => ({ ...q })); for (const i of [11, 13, 15, 23, 25, 27]) l[i].visibility = 0.3; l[15].y = l[16].y + d * P0.torso; return C.RULES.bear(C.build(l, cam.asp)).errs.includes('hover'); };
        ok(far(0.06) === true && far(0.3) === false, '베어 플랭크(폰이 10도 기울고 먼 쪽이 흐림): 가려진 손이 보이는 손보다 몸통 길이의 6% 낮으면 보이는 손으로 바닥 선을 잡아 무릎이 닿은 것을 알고("무릎을 살짝 띄워요"), 30% 낮으면(받친 손이 가려짐) 바닥 선을 모르는 것으로 한다'); }
      // 좌우로 넘기는 동작(90/90 고관절 전환)의 떨림: 0.25초(BLIP)보다 짧게 넘어갔다 돌아온 것은 세지도 거부하지도 않는다
      { const x = X('hip9090', 'normal'), cam = camera('hip9090', 'normal', {}), go = n => { const t = C.tracker('hip9090', 'front', { tp: x.tp, per: 2 }); t.active = true; let o, i = 0; const feed = (p, k) => { for (let q = 0; q < k; q++) o = t.step(cam.frame(p, R1()), cam.asp, ++i * 66); }; feed(0, 45); feed(1, 60); const r0 = o.reps; feed(0, n); feed(1, 30); return [o.reps - r0, o.rej].join(); };
        // (반대쪽으로 넘어간 것 자체는 그 앞의 자리에 4초 머물렀으므로 한 번으로 세어진다. 여기서 보는 것은 곧바로 돌아온 쪽이다)
        ok(go(3) === '1,0' && go(6) === '1,1', '90/90 고관절 전환: 반대쪽으로 읽힌 지 세 장(0.2초) 만에 돌아온 것은 떨림이다(돌아온 것을 세지도 거부하지도 않는다). 0.4초 만에 돌아온 것은 "너무 빨라요" → ' + go(3) + ' / ' + go(6)); }
      // 움직임을 보는 운동의 고르기는 시간으로 한다(MV_T초): 영상이 초당 10장이든 30장이든 같은 움직임을 같게 본다 (장 수로 고르면 초당 10장에서는 0.2초짜리 움직임이 묻힌다)
      { const cam = camera('catCow', 'normal', {}), x = X('catCow', 'normal'), bob = fps => { const t = C.tracker('catCow', 'side', { tp: x.tp, per: x.per }); t.active = true; let o; for (let i = 0; i < 12 * fps; i++) { const s = i / fps, up = (s >= 1 && s < 1.2) || (s >= 4 && s < 4.2); o = t.step(cam.frame(up ? 1 : 0, R1()), cam.asp, 1000 + i * 1000 / fps); } return o.vt; };
        ok(bob(10) > 5 && bob(30) > 5 && Math.abs(bob(10) - bob(30)) < 1.5, `머리를 0.2초씩 두 번(3초 간격) 든 것: 초당 10장에서 ${bob(10).toFixed(1)}초, 30장에서 ${bob(30).toFixed(1)}초 인정 (영상이 초당 몇 장이든 같게)`); }
      // 몸의 가운데 선(sag): 먼 쪽 어깨가 또렷하면 좌우의 가운데로, 흐리면 가까운 쪽만으로 잰다
      { const f = hipAtRC(93.5), mk = v => { const l = lm(f, 0); l[12] = { ...l[12], y: l[12].y - 8 / 130, visibility: v }; l[11] = { ...l[11], visibility: 0.95 }; return C.RULES.reverseCrunch(C.build(l, asp)).st; };
        ok(mk(0.95) === 1 && mk(0.7) === 1 && mk(0.2) === null, '리버스 크런치: 먼 쪽 어깨가 또렷하면(보임 0.7부터) 두 어깨의 가운데로 몸통을 잡고(먼 쪽 어깨가 8만큼 높으면 4.8도 더 접힌 것으로 읽힌다 → 끝 위치), 흐리면(보임 0.2) 가까운 쪽만으로 잰다(93.5도 → 끝 위치 아님)');
        // 버드독(한 다리만 뻗는다)도 몸통 축은 좌우의 가운데로: 뻗은 다리의 고관절이 137.5도일 때, 또렷한 먼 쪽 어깨가 8만큼 높으면 142도로 읽혀 끝 위치
        const Q = EX.birdDog.B, a0 = Math.atan2(-(Q.N[1] - Q.P[1]), Q.N[0] - Q.P[0]) - 137.5 * Math.PI / 180, L = Math.hypot(Q.K2[0] - Q.P[0], Q.K2[1] - Q.P[1]), K = [Q.P[0] + L * Math.cos(a0), Q.P[1] - L * Math.sin(a0)], g = { ...Q, K2: K, F2: [K[0] + Q.F2[0] - Q.K2[0], K[1] + Q.F2[1] - Q.K2[1]] };
        const bd = v => { const l = lm(g, 0); l[12] = { ...l[12], y: l[12].y - 8 / 130, visibility: v }; return C.RULES.birdDog(C.build(l, asp)).st; };
        ok(bd(0.95) === 1 && bd(0.2) !== 1, '버드독: 뻗은 다리의 고관절 각도도 몸통 축을 좌우의 가운데로 잡아 잰다(먼 쪽 어깨가 흐리면 가까운 쪽만으로)'); }
      // 움직임을 보는 운동의 나머지 세 가지: 그 자세가 아닌 동안의 움직임 · 다른 자리에 다시 잡힌 몸 · 확인을 기다리는 움직임
      { const x = X('catCow', 'normal'), cam = camera('catCow', 'normal', {}), up = camera('catCow', 'normal', { pose: STANDING }), F = 15, mk = () => { const t = C.tracker('catCow', 'side', { tp: x.tp, per: x.per }); t.active = true; return t; };
        // 그 운동의 자세가 아닌 동안 움직인 것은 치지 않는다: 서서 머리를 1.5초마다 끄덕이다가(8초) 네발 자세로 가서 가만히 있는 사람(20초)
        { const t = mk(), d = 0.4 * C.build(up.frame(0, R1()), up.asp).torso; let o, i = 0;
          for (; i < 8 * F; i++) { const l = up.frame(0, R1()).map(q => ({ ...q })); if (Math.floor(i / F / 1.5) % 2) for (const j of [0, 7, 8]) l[j].y += d; o = t.step(l, up.asp, 1000 + i * 1000 / F); }
          for (; i < 28 * F; i++) o = t.step(cam.frame(0, R1()), cam.asp, 1000 + i * 1000 / F);
          ok(o.vt === 0 && t.hit0 == null && o.idle === 'move', `캣카우: 서서 머리를 끄덕이다가 네발 자세로 가서 가만히 있으면 1초도 인정되지 않는다 (자세가 아닌 동안의 움직임 · 자세를 잡으러 가는 움직임은 치지 않는다) → ${o.vt.toFixed(1)}초 · ${o.msg}`); }
        // 다시 잡힌 몸은 움직임도 그 자리에서 새로 잰다: 3초마다 화면 높이의 14% 옆에 다른 모양(머리를 든 자세)으로 잡히는 것은 움직임이 아니다 (곁에 있는 다른 사람 · 거울에 비친 몸으로 오가는 인식)
        { const t = mk(); let o;
          for (let i = 0; i < 30 * F; i++) { const b = Math.floor(i / F / 3) % 2; o = t.step(cam.frame(b, R1()).map(q => ({ ...q, x: q.x + b * 0.14 / cam.asp })), cam.asp, 1000 + i * 1000 / F); }
          ok(o.vt === 0 && t.movedAt == null, `캣카우: 3초마다 다른 자리에 다른 모양으로 다시 잡히는 몸(한 장 사이에 화면 높이의 14%)은 30초 동안 인정되지 않는다 → ${o.vt.toFixed(1)}초`); }
        // 확인을 기다리는 움직임(상자를 새로 잰 지 2초가 안 됨)은 '안 움직였다'가 아니다: 따라 하던 사람의 폰이 한 번 튀어(마지막 움직임 4.9초 뒤) 상자를 새로 재는 사이에 다음 움직임이 시작돼도 인정이 끊기지 않는다
        { const t = mk(); let o, T = null, p = 0, sh = 0, gap = 0;
          for (let i = 0; i < 13 * F; i++) { const s = i / F, now = 1000 + i * 1000 / F;
            if (T == null) { p = s >= 1 && s < 4 ? 1 : 0; if (t.hit0 != null) T = t.movedAt; } else { if (now >= T + 4900) sh = 0.14 / cam.asp; if (now >= T + 5200) p = 1; }
            o = t.step(cam.frame(p, R1()).map(q => ({ ...q, x: q.x + sh })), cam.asp, now); if (T != null && now > T + 4000 && now < T + 8000 && !o.good) gap++; }
          ok(T != null && gap === 0, `캣카우: 움직임이 두 번 확인된 사람의 몸이 한 번 튀어 다시 잡히고 0.3초 뒤 다음 움직임이 시작되면, 그 움직임이 확인되기까지(2초)도 인정이 이어진다 → 끊긴 영상 ${gap}장`); } }
    }
    // 예전 막대 그림(초당 30장)으로도: 가만히 있는 사람의 관절이 화면의 2%씩 떨려도 캣카우 · 와이퍼가 인정되지 않는다 (v7.1 검토에서 남았던 것: 캣카우 하드가 90초에 7초 넘게 인정됐다)
    { const bad = [];
      for (const [id, sd] of [['catCow', 3], ['catCow', 7], ['hipIR', 11], ['hipIR', 4242]]) { seed = sd; const r = play(id, 'hard', 30, person(id, 'hard', { still: true, jit: 0.02 }), 90); if (r.took != null || r.cs || r.act) bad.push(`${id} 씨앗 ${sd}: ${r.cs}초`); }
      ok(!bad.length, '캣카우 · 와이퍼(하드): 가만히 있는 사람은 관절이 2% 떨려도 90초 동안 인정되지 않는다 (움직임의 폭은 가만히 있는 관절이 떨린 폭의 두 배보다 커야 한다)' + (bad.length ? ' ✗ ' + bad.join(' | ') : '')); }
    console.log(`     (판정 여유: 영상 ${frames19}장 · ${((Date.now() - t19) / 1000).toFixed(1)}초. 표 전체는 COACH_SWEEP=1. 줄인 것 — 19) 가만히 있는 사람의 90초 영상은 초당 10장(느린 떨림 2% · 20초 밀림은 초당 15장, 세로 3:4에서 초당 30장으로 찍는 세 줄은 60초만), 떨림이 움직임만큼 큰 화면은 움직임을 보는 다섯 가지만, 그림과 다른 몸은 그 몸이 문제 되는 운동만, 15) 100초 영상도 초당 10장, 14) 세트 시간 넷 → 둘, 17) 조건 다섯 → 둘)`);
  }
}
process.exit(fail ? 1 : 0);

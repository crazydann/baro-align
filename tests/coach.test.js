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
  const trk = (id, lv, active = true) => { const x = X(id, lv), t = C.tracker(id, EX[id].view, { tp: x.tp, per: x.per }); t.active = active; return t; };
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
    ok(near(o.vt, 7.5, 1), 'a valid rep credits its time: ' + o.vt.toFixed(1) + 's of 7.8s');
    const o2 = film(t, [...one(x), ...one(x), [x.A, 0.3]]); ok(o2.reps === 3 && near(o2.vt, 22.5, 1.5), '3 reps in a row → ' + o2.reps + ' reps, ' + o2.vt.toFixed(1) + 's verified of 23.1s');
    // 끝까지 갔다가 돌아오지 않은 반복은 세지 않는다
    const t2 = trk('bridge', 'normal'), o3 = film(t2, [[x.A, 0.5], [mix(x.A, x.B), 2], [x.B, 4]]);
    ok(o3.reps === 0 && o3.rej === 0, 'up but not back down yet → not counted');
  }
  // 3) 너무 빠른 반복: 낮은 소리용 rej + 이유. 시간도 인정되지 않는다
  {
    const x = X('bridge', 'normal'), t = trk('bridge', 'normal');
    let o = film(t, [[x.A, 0.5], [mix(x.A, x.B), 0.3], [mix(x.B, x.A), 0.3], [x.A, 0.5]]);
    ok(o.reps === 0 && o.rej === 1 && o.why === C.WHY_FAST && o.vt === 0, 'bounced in 0.6s → rejected: ' + o.why);
    o = film(t, [...one(x), [x.A, 0.3]]); ok(o.reps === 1 && o.rej === 1, 'the next rep at tempo counts again');
    // 템포보다 조금 빠른 정도(2배)는 봐준다
    const t2 = trk('bridge', 'normal'), o2 = film(t2, [...one(x, 0.5), [x.A, 0.3]]); ok(o2.reps === 1 && o2.rej === 0, 'twice as fast as the tempo is still accepted (lenient)');
    // 이지(기본 속도 4.4초)도 휙휙 하는 반복은 거른다
    const e = X('bridge', 'easy'), t3 = trk('bridge', 'easy'); let o4 = film(t3, [[e.A, 0.3], [mix(e.A, e.B), 0.2], [mix(e.B, e.A), 0.2], [e.A, 0.3]]); ok(o4.rej === 1 && o4.reps === 0, 'easy: 0.4s rep rejected');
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
    os = film(s1, [[EX.singleLeg.B, 5]], 'back'); ok(near(os.vt, 5, 0.3), 'one foot up → ' + os.vt.toFixed(1) + 's');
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
    ok(still('catCow', LYING).vt < 1.2 && still('catCow', EX.proneY.A).vt < 1.2 && near(still('catCow', EX.catCow.A).vt, 6, 0.3), 'cat-cow: all fours only, not lying on the back or front');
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
    for (const [id, depth] of [['hinge', 0.5], ['splitSquat', 0.6], ['sideAbd', 0.5]]) {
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
      if (ms > 0 && !o.still) p = stays ? Math.min(1, ms / (o.enter || 1200)) * depth : cyc(ms / (o.k || 1), tp) * depth;
      return shake(o.pose ? lmV(o.pose, view) : F(p), o.jit);
    };
  };
  const play = (id, lv, sec, who, max = sec * 4) => {
    const x = X(id, lv), t = C.tracker(id, EX[id].view, { tp: x.tp, per: x.per }), rep = C.REPS.includes(id), target = rep ? SC.repsIn(id, lv, sec) || 0 : 0;
    let now = 0, fb = null, at = 0, left = sec, cs = 0, s = { left: sec, dry: 0, stall: 0, told: false }, seen = 0, vs = 0;
    const r = { took: null, tells: [], outs: [], chirps: 0, msgs: [], act: 0, target, start: null };
    const gate = () => SC.gate({ cam: true, state: 'on', file: false, age: 0, phase: 'work', rep, target, reps: t.reps, fb });
    t.active = false; for (let i = 0; i < 60; i++) { now += 1000 / 30; fb = t.step(who(-1), asp, now); } r.start = fb.start; // 준비 2초: 시작 자세
    t.active = true; const t0 = now;
    for (let i = 1; i <= max && r.took == null; i++) {
      for (let f = 0; f < 30 && r.took == null; f++) { // 프레임마다: 판정 → 세트 시계 → (시간 세트) 시계가 채운 초만큼 남은 시간이 준다
        now += 1000 / 30; fb = t.step(who(now - t0), asp, now);
        const g = gate(); at = SC.setClock(at, 1000 / 30, g.kind, g.kind === 'time' && !g.go, (sec - left) * 1000);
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
  const B2 = C.REPS.filter(k => !EX[k].retired), B1 = live.filter(k => !C.REPS.includes(k)), SECS = [20, 30, 45, 60];
  ok(B2.length === 13 && B1.length === 15 && live.length === 28, '28가지 가운데 반복으로 진행하는 운동 13가지(B2), 인정된 시간으로 진행하는 운동 15가지(B1)');
  // 추적기가 더한 값 lead: 움직임을 보는 시간 운동(오픈북 · 와이퍼 · 네발 회전)에서 세트의 첫 움직임이 아직 안 보였는가. 그 밖의 운동과 준비 중에는 늘 false
  {
    const x = X('openBook', 'normal'), t = trk('openBook', 'normal', false); let o = film(t, [[x.A, 1]], 'front'); ok(o.lead === false, '준비 중에는 lead가 아니다');
    t.active = true; o = film(t, [[x.A, 2]], 'front'); ok(o.lead === true && o.good === true && o.vt === 0, '세트를 시작해 아직 움직이지 않은 2초: 추적기는 good이지만 lead (인정 시간은 아직 0)');
    o = film(t, guide(x, 8), 'front'); ok(o.lead === false && o.good === true && o.vt > 7, '움직임이 보이면 lead가 풀리고 그동안의 시간도 돌려받는다 (' + o.vt.toFixed(1) + '초)');
    const t2 = trk('openBook', 'normal'); o = film(t2, [[x.A, 6]], 'front'); ok(o.lead === true && o.good === false && o.idle === 'move', '끝내 움직이지 않으면 인정이 멈춘다(good false · "' + o.msg + '")');
    ok(film(trk('plank', 'normal'), [[EX.plank.B, 2]]).lead === false && film(trk('catCow', 'normal'), [[EX.catCow.A, 2]]).lead === false && film(trk('bridge', 'normal'), [[EX.bridge.A, 2]]).lead === false, '버티기 · 자세만 보는 운동 · 반복 운동은 lead가 없다');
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
    ok(!bad.length, `버티기 · 시간 운동 15가지 × 난이도 3 × 세트 시간 4: 바르게 하면 계획 시간 + 3초 안에 끝나고 인정 시간 = 세트 시간 (가장 늦은 것 +${worstH}초)` + (bad.length ? ' ✗ ' + bad.slice(0, 6).join(' | ') : ''));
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
    ok(!bad2.length, `반복 운동 13가지 × 난이도 3 × 세트 시간 4: 안내 박자대로 하면 계획 시간 + 한 번 안에 목표를 채우고 인정 시간 = 세트 시간 (가장 늦은 것: 계획 시간 + ${worstR.toFixed(2)}번)` + (bad2.length ? ' ✗ ' + bad2.slice(0, 8).join(' | ') : ''));
    ok(!warn2.length, '그동안 거부된 반복도 "서 있다"는 알림도 없다' + (warn2.length ? ' ✗ ' + warn2.slice(0, 6).join(' | ') : ''));
  }
  // 15) 가만히 있는 사람 · 시작 자세가 아닌 사람: 세트가 끝나지 않고, 인정도 운동 시간도 0, 무엇을 할지 듣고, 30초 뒤 빠져나갈 길을 듣는다
  {
    const bad = [];
    for (const id of live) for (const lv of SC.LEVEL_KEYS) {
      const rep = C.REPS.includes(id), sec = 30;
      for (const [who, name] of [[person(id, lv, { pose: id === 'hinge' || id === 'sldl' || id === 'wallSit' || id === 'wrist' || id === 'splitSquat' ? LYING : STANDING }), '엉뚱한 자세'], [person(id, lv, { still: true }), '시작 자세로 가만히'], [() => null, '화면에 없음']]) {
        const r = play(id, lv, sec, who, 100);
        // 시작 그림이 곧 버티는 자세인 운동(플랭크 등: 가만히 있는 것이 운동이다)과 움직임이 화면에 안 보이는 시간 운동(골반 말기 · 호흡 등)은 그 자세로 가만히 있으면 인정된다 → 아래에서 따로 적는다
        if (!rep && name === '시작 자세로 가만히' && r.took != null) continue;
        if (r.took != null || r.cred !== 0 || r.act !== 0) bad.push(`${id}/${lv} ${name}: 끝남 ${r.took} 인정 ${r.cred} 운동 시간 ${r.act}`);
        // 알릴 말은 코치의 문구. 움직임을 보는 운동의 첫 알림(3초째)만은 소리뿐일 수 있다: 추적기가 바로 그때 '동작을 시작해요'로 바꾸고, 화면이 그 문구를 따로 읽어 준다
        else if (!r.tells.length || !r.outs.includes(30) || !r.outs.includes(60) || r.msgs.slice((C.POSE[id] || {}).mv ? 1 : 0).some(m => !m) || /좋아요/.test(r.msgs.join())) bad.push(`${id}/${lv} ${name}: 알림 ${r.tells} 길 안내 ${r.outs} "${r.msgs[0]}"`);
      }
    }
    ok(!bad.length, '모든 운동 · 난이도: 화면에 없거나, 엉뚱한 자세거나, (움직여야 하는 운동에서) 시작 자세로 가만히 있으면 100초가 지나도 세트가 끝나지 않고 인정 0 · 운동 시간 0, 할 일을 듣고 30초 · 60초에 빠져나갈 길을 듣는다' + (bad.length ? ' ✗ ' + bad.slice(0, 8).join(' | ') : ''));
    // 시작 그림의 자세로 가만히 있어도 시간이 가는 운동을 적어 둔다: 그 자세가 곧 버티는 자세인 네 가지(가만히 있는 것이 운동)와, 움직임이 화면에 안 보여 자세만 보는 다섯 가지(coach.js의 POSE 설명)
    const lenient = B1.filter(id => play(id, 'normal', 30, person(id, 'normal', { still: true }), 60).took != null);
    ok(String(lenient) === 'ppt,breath9090,hipFlexor,plank,sidePlank,pallof,catCow,wrist,child', '시작 그림의 자세로 가만히 있어도 시간이 가는 운동: 버티기 넷(hipFlexor · plank · sidePlank · wrist) + 움직임이 안 보이는 다섯(ppt · breath9090 · pallof · catCow · child) → ' + lenient.join(' · '));
    const mvs = B1.filter(id => (C.POSE[id] || {}).mv);
    ok(String(mvs) === 'openBook,hipIR,tRot' && mvs.every(id => SC.LEVEL_KEYS.every(lv => { const q = play(id, lv, 30, person(id, lv, { still: true }), 60); return q.took == null && q.cs === 0 && q.act === 0 && q.tells[0] === 3 && q.msgs[1] === C.IDLE_MSG.move; })), '움직임을 보는 시간 운동(오픈북 · 와이퍼 · 네발 회전): 가만히 있으면 첫 1초도 인정되지 않는다 (세트 첫머리의 "아직 모르는" 시간은 가지 않는다) → "' + C.IDLE_MSG.move + '"');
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
    r = play('bridge', 'normal', 30, person('bridge', 'normal', { k: 0.12 }), 70);
    ok(r.took == null && r.reps === 0 && r.rej >= 10 && r.why === C.WHY_FAST && r.act === 0 && r.outs.includes(30), `너무 빠른 브릿지(안내의 8배 빠르기): 세지 않고(거부 ${r.rej}번) "${r.why}"`);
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
    const cases = [['떨림 1%', { jit: 0.01 }, 1.5], ['떨림 2%', { jit: 0.02 }, 2.5], ['0.3초 끊김(4초마다)', { drop: [4000, 300] }, 1.5], ['20% 느리게', { k: 1.2 }, 0], ['떨림 1% + 끊김 + 20% 느리게', { jit: 0.01, drop: [5000, 300], k: 1.2 }, 2]];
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
}
process.exit(fail ? 1 : 0);

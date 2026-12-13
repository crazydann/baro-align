// 자세 그림 테스트: node tests/pose.test.js
// 브라우저 없이 돈다: data.js와 pose-art.js를 가짜 window에 올리고, 그리는 명령을 세기만 하는 가짜 캔버스로 그려 본다.
const vm = require('vm'), fs = require('fs'), path = require('path');
const D = path.join(__dirname, '..');
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) fail++; };

// 가짜 2D 문맥: 어떤 메서드를 불러도 받아 주고 횟수만 센다. 값을 넣는 것도 그냥 받는다
function fakeCtx() {
  const calls = {}, grad = { addColorStop() {} };
  const c = new Proxy({}, {
    get(t, k) {
      if (k === '__calls') return calls;
      if (k in t) return t[k];
      if (typeof k !== 'string') return undefined;
      return (...a) => { calls[k] = (calls[k] || 0) + 1; if (k === 'setTransform' && a[0] < 0) calls.__flip = (calls.__flip || 0) + 1; for (const x of a) if (typeof x === 'number' && x !== x) calls.__nan = (calls.__nan || 0) + 1; return k.startsWith('create') ? grad : undefined; };
    },
    set(t, k, v) { t[k] = v; return true; }
  });
  return c;
}
function fakeCanvas(w, h) { const c = fakeCtx(); return { clientWidth: w, clientHeight: h, width: 0, height: 0, getContext: () => c, ctx: c }; }
const made = [];
const win = { devicePixelRatio: 3 };
const box = { window: win, document: { createElement: () => { const cv = fakeCanvas(0, 0); made.push(cv); return cv; } }, console, Math, Object, Array, Number, JSON };
vm.createContext(box);
for (const f of ['data.js', 'pose-art.js']) vm.runInContext(fs.readFileSync(path.join(D, f), 'utf8'), box, { filename: f });
const PA = win.PoseArt, SC = win.SC, _ = PA && PA._;

// 1) 약속한 모양
ok(PA && PA.v === 1, 'PoseArt.v === 1');
ok(Object.keys(PA).sort().join() === 'aspect,free,guide,has,paint,v', '밖에서 쓰는 것은 v·has·aspect·paint·guide·free 여섯 가지: ' + Object.keys(PA).join());
ok(['has', 'aspect', 'paint', 'guide', 'free'].every(k => typeof PA[k] === 'function'), '다섯 가지는 함수');
ok(_ && _.POSES && typeof _.solve === 'function', '시험용 들여다보기(_)는 열거되지 않는 칸에');

// 2) 자세 표: has가 표와 맞는가
const IDS = Object.keys(_.POSES), LVS = SC.LEVEL_KEYS, GS = ['m', 'f'];
const NINE = ['bridge', 'catCow', 'plank', 'hinge', 'hipFlexor', 'pallof', 'singleLeg', 'sideAbd', 'hip9090'];
ok(NINE.every(id => IDS.includes(id)), '아홉 가지 기본 꼴의 자세가 있음: ' + IDS.join());
ok(IDS.every(id => SC.EX[id]), '자세 표의 id는 모두 data.js에 있는 운동');
{
  let bad = [];
  for (const id of Object.keys(SC.EX)) for (const lv of LVS) {
    const P = _.POSES[id], want = !!P && (!SC.exAt(id, lv).variant || !!P[lv]);
    if (PA.has(id, lv) !== want) bad.push(id + '/' + lv);
  }
  ok(!bad.length, 'has(id, lv)가 자세 표와 같음 (변형 동작은 그 난이도 칸이 있을 때만)' + (bad.length ? ' ✗ ' + bad.join() : ''));
  ok(PA.has('nope') === false && PA.has() === false && PA.has(null, 'hard') === false && PA.has('toString') === false && PA.has({}, []) === false, '없는 운동·이상한 값은 has가 false');
  ok(PA.has('bridge') === true && PA.has('bridge', 'zzz') === true, '난이도를 안 주거나 이상하면 이지로 봄');
}
ok(NINE.every(id => SC.LEVEL_KEYS.every(lv => PA.has(id, lv))), '아홉 가지는 모든 난이도(변형 동작 포함: 한 발 브릿지 · 팔꿈치 멀리 · 손 머리 뒤 · 발 모으고 · 발 뻗기 · 손 떼고)가 들어 있음');
// 그 운동의 그 난이도에 자세가 들어 있는 조합
const COMBOS = []; for (const id of IDS) for (const lv of LVS) if (PA.has(id, lv)) COMBOS.push([id, lv]);

// 3) 뼈 길이: t를 0에서 1까지 11번 나눠도 2% 안에서 그대로. 성별마다 정해진 길이와도 같음
const BONES = [['hip', 'w', 'pel'], ['w', 'r', 'lum'], ['r', 'c', 'tho'], ['c', 'nb', 'nk'], ['nb', 'hd', 'hd'], ['s', 'e', 'ua'], ['e', 'wr', 'fa'], ['s2', 'e2', 'ua'], ['e2', 'wr2', 'fa'], ['h1', 'k', 'th'], ['k', 'an', 'sh'], ['h2', 'k2', 'th'], ['k2', 'an2', 'sh']];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] || 0) - (b[2] || 0)); // 앞·뒷모습은 3차원 거리(J.q)
const frames = (id, lv, g, n, swap) => { const M = _.moveOf(id, lv, g), v = new Array(_.NV), out = []; for (let i = 0; i <= n; i++) out.push(_.solve(M, _.vecAt(M.keys, i / n, v), swap)); return { M, J: out }; };
{
  let worst = 0, where = '', nan = 0;
  for (const [id, lv] of COMBOS) for (const g of GS) for (const swap of [false, true]) {
    const { M, J } = frames(id, lv, g, 10, swap);
    const zOf = (b, k) => { const n = { e: 'aN', wr: 'aN', e2: 'aF', wr2: 'aF', k: 'lN', an: 'lN', k2: 'lF', an2: 'lF' }[b]; if (!n) return 1; const z = M.st.z[swap ? n[0] + (n[1] === 'N' ? 'F' : 'N') : n]; return z ? z[k === 'ua' || k === 'th' ? 0 : 1] : 1; }; // 카메라 쪽을 향한 마디는 정해진 비율만큼 짧게 보인다
    for (const [a, b, k] of BONES) for (const j of J) {
      if (M.st.front && j.q.hd[1] > _.FLOOR - 8.41 && (k === 'nk' || k === 'hd')) continue; // 바닥에 얹은 머리는 목을 다시 놓는다
      const d = dist(j.q[a], j.q[b]), e = Math.abs(d / (M.R.L[k] * zOf(b, k)) - 1);
      if (!(d === d)) nan++; if (e > worst) { worst = e; where = `${id}/${lv}/${g} ${a}-${b}`; }
    }
  }
  ok(nan === 0, '관절 자리에 NaN 없음');
  ok(worst < 0.02, `뼈 길이가 t = 0…1(11곳)에서 2% 안: 가장 큰 차이 ${(worst * 100).toFixed(3)}% ${where}`);
  const m = _.RIG.m.L, f = _.RIG.f.L;
  ok(Object.keys(m).every(k => Math.abs(f[k] / m[k] - 0.955) < 1e-9), '여자는 모든 뼈가 4.5% 짧음');
  const tall = m.th + m.sh + 3.4 + m.pel + m.lum + m.tho + m.nk + m.hd + 10;
  ok(tall > 95 && tall < 108, `서면 키가 100쯤(틀 단위): ${tall.toFixed(1)}`);
}

// 4) 바닥: 어떤 관절도(굵기를 빼고 봐도) 바닥 밑으로 크게 내려가지 않음. 머리는 바닥 위에
{
  let worst = 0, where = '', headLow = 0;
  for (const [id, lv] of COMBOS) for (const g of GS) {
    const { M, J } = frames(id, lv, g, 10, false), B = M.R.B;
    const rad = { hip: 0, w: 0, r: 0, c: 0, s: 0, e: B.arm[1], wr: B.arm[3], e2: B.arm[1], wr2: B.arm[3], k: B.leg[1], an: 0, k2: B.leg[1], an2: 0 };
    for (const j of J) {
      for (const k in rad) { const under = j.q[k][1] + (M.st.front && k[0] === 'k' ? B.fw.leg[1] : rad[k]) - _.FLOOR; if (under > worst) { worst = under; where = `${id}/${lv}/${g} ${k}`; } }
      headLow = Math.max(headLow, j.q.hd[1] + 8.4 - _.FLOOR);
    }
  }
  ok(worst <= 0.8, `관절이 바닥 밑으로 내려가지 않음(허용 0.8): 가장 깊은 곳 ${worst.toFixed(2)} ${where}`);
  ok(headLow <= 1e-6, '머리는 바닥에 얹힘(파묻히지 않음): ' + headLow.toFixed(3));
}

// 5) 바닥을 짚은 손·발은 움직이는 동안 제자리 (IK 목표가 그대로인 팔다리)
{
  let slip = 0, where = '';
  for (const [id, lv] of COMBOS) for (const g of GS) {
    const { M, J } = frames(id, lv, g, 10, false), A = M.keys[0].v, B = M.keys[M.keys.length - 1].v;
    for (const [n, e, b] of [['aN', 'wr', 9], ['aF', 'wr2', 13], ['lN', 'an', 17], ['lF', 'an2', 21]]) {
      if (!M.st.ik[n] || A[b] !== B[b] || A[b + 1] !== B[b + 1] || M.keys.length > 2) continue;
      for (const j of J) { const d = Math.hypot(j.q[e][0] - A[b], j.q[e][1] - A[b + 1]); if (d > slip) { slip = d; where = `${id}/${lv}/${g} ${e}`; } }
    }
  }
  ok(slip < 0.6, `짚은 손·디딘 발이 미끄러지지 않음(허용 0.6): ${slip.toFixed(3)} ${where}`);
}

// 5-1) 번갈아 하는 동작(한 발 브릿지)은 홀수 번에 반대쪽 다리: 가까운 다리와 먼 다리의 자리가 바뀜
{
  const M = _.moveOf('bridge', 'hard', 'm'), v = new Array(_.NV), a = _.solve(M, _.vecAt(M.keys, 1, v), false), b = _.solve(M, _.vecAt(M.keys, 1, v), true);
  ok(M.alt === true && dist(a.an2, b.an) < 1e-6 && dist(a.k2, b.k) < 1e-6 && dist(a.an, b.an2) < 1e-6 && dist(a.an, b.an) > 3 && !_.moveOf('bridge', 'easy', 'm').alt, '한 발 브릿지: 짝수 번에는 먼 다리, 홀수 번에는 가까운 다리를 편다 (기본 브릿지는 번갈지 않음)');
  const c1 = fakeCanvas(300, 200), c2 = fakeCanvas(300, 200), c3 = fakeCanvas(300, 200);
  PA.paint(c1, { id: 'bridge', lv: 'hard', kind: 'live' }, 1, 0); PA.paint(c2, { id: 'bridge', lv: 'hard', kind: 'live' }, 1, 2); PA.paint(c3, { id: 'catCow', kind: 'live' }, 1, 1);
  ok(JSON.stringify(c1.ctx.__calls) === JSON.stringify(c2.ctx.__calls) && (c3.ctx.__calls.fill || 0) > 20, 'k는 홀짝만 본다, 번갈지 않는 동작은 k를 무시');
}

// 5-1a) 누운 동작(ppt · breath9090 · bridge · reverseCrunch · deadbug · hipIR): 시작·끝 자세가 설명(cues)과 맞는지 숫자로 본다
{
  const SUP = ['ppt', 'breath9090', 'bridge', 'reverseCrunch', 'deadbug', 'hipIR'];
  const at = (id, lv, g, t, swap, bad) => { const M = _.moveOf(id, lv, g, bad), v = new Array(_.NV); return { M, J: _.solve(M, _.vecAt(M.keys, t, v), !!swap) }; };
  const up = (J, k) => _.FLOOR - J[k][1]; // 바닥에서의 높이
  const dir = (a, b) => Math.atan2(a[1] - b[1], b[0] - a[0]) * 180 / Math.PI, near = (a, b) => Math.abs(((a - b + 540) % 360) - 180); // a에서 b를 보는 방향(도), 두 방향의 차이
  const turn = (A, B, p, q) => ((dir(B[p], B[q]) - dir(A[p], A[q]) + 540) % 360) - 180; // 그 마디가 A에서 B로 돈 각도(+ = 화면에서 반시계: 누운 몸의 골반이 뒤로 말림)
  ok(SUP.every(id => LVS.every(lv => PA.has(id, lv))) && SUP.every(id => !_.moveOf(id, 'easy', 'm').st.front), '누운 동작 여섯 가지: 모든 난이도(골반 말고 한 발 떼기 · 한 발 브릿지 포함)가 옆모습으로 들어 있음');
  ok(SUP.every(id => LVS.every(lv => { const G = PA.guide(id, lv); return G.steps.length === 3 && G.bad.length >= 1; })), '누운 동작은 모두 단계 3개 · 흔한 실수 1개 이상');
  ok(PA.guide('ppt', 'easy').bad[0].key === 'hipLift' && PA.guide('ppt', 'hard').bad[0].key === 'arch' && PA.guide('bridge', 'easy').bad.map(b => b.key).join() === 'arch,hipUp' && PA.guide('reverseCrunch', 'easy').bad.map(b => b.key).join() === 'arch,swing' && PA.guide('deadbug', 'easy').bad[0].key === 'arch' && PA.guide('hipIR', 'easy').bad[0].key === 'rotate' && PA.guide('breath9090', 'easy').bad[0].key === 'arch', '누운 동작의 실수 이름: 허리가 뜨는 것은 코치와 같은 arch, 브릿지는 arch·hipUp, 와이퍼는 rotate, 새로 지은 것은 hipLift(엉덩이가 뜸)·swing(반동)');
  const bad = [];
  for (const g of GS) {
    const R = _.RIG[g], L = R.L, B = R.B;
    // 모두 머리가 왼쪽·발이 오른쪽으로 등을 대고 누움: 머리와 등 위쪽이 바닥에
    for (const id of SUP) for (const lv of ['easy', 'hard']) { const J = at(id, lv, g, 0).J; if (!(J.hd[0] < J.c[0] && J.c[0] < J.hip[0] && up(J, 'hd') < 9.5 && up(J, 'c') < B.tor[4][1] + 1)) bad.push(`${id}/${lv}/${g} 누운 자세가 아님`); }
    { // 골반 후방경사: 엉덩이·발은 제자리, 골반이 뒤로 20도 넘게 말리고, 떠 있던 허리(2 이상)가 바닥에 닿음
      const a = at('ppt', 'easy', g, 0).J, b = at('ppt', 'easy', g, 1).J, tw = turn(a, b, 'hip', 'w'), gA = up(a, 'w') - B.tor[0][1], gB = up(b, 'w') - B.tor[0][1];
      if (!(dist(a.hip, b.hip) < 1e-6 && dist(a.an, b.an) < 1e-6 && Math.abs(up(a, 'hip') - R.h.hip) < 1e-6 && tw > 20 && gA > 2 && Math.abs(gB) < 0.6)) bad.push(`ppt/${g} 골반 ${tw.toFixed(1)}도 · 허리 밑 ${gA.toFixed(2)} → ${gB.toFixed(2)}`);
      if (!(up(at('ppt', 'easy', g, 1, false, 0).J, 'hip') - up(b, 'hip') > 4)) bad.push(`ppt/${g} 실수 hipLift: 엉덩이가 뜨지 않음`);
      // 골반 말고 한 발 떼기: 허리는 처음부터 끝까지 바닥에(끝 자세의 허리 그대로), 가까운 발이 떠서 무릎·고관절 90도, 먼 발은 바닥. 홀수 번에는 먼 발
      const M = at('ppt', 'hard', g, 0).M, h0 = at('ppt', 'hard', g, 0).J, h1 = at('ppt', 'hard', g, 1).J, hs = at('ppt', 'hard', g, 1, true).J;
      if (!(M.alt && _.arrowsOf(M, false).length === 1 && _.arrowsOf(M, true).length === 1 && dist(h0.w, b.w) < 1e-6 && dist(h1.w, b.w) < 1e-6 && dist(h0.an, b.an) < 0.6 && near(dir(h1.hip, h1.k), 90) < 3 && near(dir(h1.k, h1.an), 0) < 3 && up(h1, 'an') > 25 * R.s && Math.abs(up(h1, 'an2') - R.h.ank) < 1e-6 && dist(hs.an2, h1.an) < 1e-6 && dist(hs.an, h1.an2) < 1e-6)) bad.push(`ppt/hard/${g}`);
      if (!(up(at('ppt', 'hard', g, 1, false, 0).J, 'w') - up(h1, 'w') > 2)) bad.push(`ppt/hard/${g} 실수 arch`);
    }
    { // 90/90 벽 호흡: 벽이 있고, 발바닥이 벽에 닿고(발목에서 발바닥까지 3.4), 허벅지는 곧게 위·정강이는 바닥과 나란히. 내쉬면 골반이 말리고 뒤꿈치가 벽을 살짝(2.5 안쪽) 끌어내림
      const A = at('breath9090', 'easy', g, 0), a = A.J, b = at('breath9090', 'easy', g, 1).J, wall = ((A.M.P.props || []).find(p => p[0] === 'wall') || [0, {}])[1], wx = 100 + (wall.x - 100) * R.s, tw = turn(a, b, 'hip', 'w');
      if (!(wall.side === 1 && Math.abs(wx - a.an[0] - 3.4 * R.s) < 0.3 && Math.abs(wx - a.an2[0] - 3.4 * R.s) < 0.3 && near(dir(a.hip, a.k), 90) < 4 && near(dir(a.k, a.an), 0) < 4 && near(a.fN, 90) < 1e-6 && tw > 12 && up(a, 'r') - up(b, 'r') > 2 && dist(a.hip, b.hip) < 1e-6 && b.an[1] - a.an[1] > 0.8 && b.an[1] - a.an[1] < 2.5 && Math.abs(b.an[0] - a.an[0]) < 1e-6)) bad.push(`breath9090/${g} 골반 ${tw.toFixed(1)}도`);
    }
    { // 브릿지: 발과 등 위쪽은 제자리, 엉덩이가 7 이상 오르고, 끝 자세에서 어깨-골반-무릎이 한 줄(골반이 그 선에서 2 안쪽). 실수: arch = 허리가 더 솟음, hipUp = 엉덩이가 덜 올라옴
      const a = at('bridge', 'easy', g, 0).J, b = at('bridge', 'easy', g, 1).J, off = J => ((J.k[0] - J.s[0]) * (J.hip[1] - J.s[1]) - (J.k[1] - J.s[1]) * (J.hip[0] - J.s[0])) / dist(J.s, J.k);
      if (!(dist(a.an, b.an) < 1e-6 && dist(a.c, b.c) < 1e-6 && up(b, 'hip') - up(a, 'hip') > 7 && Math.abs(off(b)) < 2 && off(a) > 4)) bad.push(`bridge/${g} 한 줄에서 ${off(b).toFixed(2)}`);
      const x0 = at('bridge', 'easy', g, 1, false, 0).J, x1 = at('bridge', 'easy', g, 1, false, 1).J;
      if (!(up(x0, 'w') - up(b, 'w') > 4 && off(x0) < -3 && up(b, 'hip') - up(x1, 'hip') > 3 && off(x1) > 2.5)) bad.push(`bridge/${g} 실수`);
    }
    { // 리버스 크런치: 시작은 무릎·고관절 90도(발은 떠 있음), 끝은 골반이 말려 엉덩이가 살짝(3~8) 뜨고 무릎 각도는 그대로, 등 위쪽은 바닥에
      const a = at('reverseCrunch', 'easy', g, 0).J, b = at('reverseCrunch', 'easy', g, 1).J, knee = J => near(dir(J.k, J.hip), dir(J.k, J.an)), lift = up(b, 'hip') - up(a, 'hip');
      if (!(near(dir(a.hip, a.k), 90) < 3 && near(dir(a.k, a.an), 0) < 3 && up(a, 'an') > 25 * R.s && dist(a.c, b.c) < 1e-6 && lift > 3 && lift < 8 && turn(a, b, 'hip', 'w') > 15 && Math.abs(knee(a) - 90) < 3 && Math.abs(knee(b) - 90) < 3 && b.k[0] < a.k[0] - 5)) bad.push(`reverseCrunch/${g} 엉덩이 ${lift.toFixed(2)}`);
      const x0 = at('reverseCrunch', 'easy', g, 1, false, 0).J, x1 = at('reverseCrunch', 'easy', g, 1, false, 1).J;
      if (!(up(x0, 'w') - up(a, 'w') > 1.5 && up(a, 'an') - up(x0, 'an') > 10 && up(x0, 'an') > 5 && up(x1, 'hip') - up(b, 'hip') > 5 && x1.k[0] < b.k[0] - 10)) bad.push(`reverseCrunch/${g} 실수`);
    }
    { // 데드버그: 시작은 두 팔이 천장으로·무릎과 고관절 90도. 끝은 먼 팔이 머리 위로, 가까운 다리가 바닥 바로 위로 곧게(반대쪽 팔·다리), 나머지 팔다리와 몸통은 그대로. 홀수 번에는 반대쪽
      const A = at('deadbug', 'easy', g, 0), a = A.J, b = at('deadbug', 'easy', g, 1).J, s = at('deadbug', 'easy', g, 1, true).J, arm = L.ua + L.fa, leg = L.th + L.sh;
      const start = ['wr', 'wr2'].every(k => a.s[1] - a[k][1] > arm * 0.98) && [['k', 'an'], ['k2', 'an2']].every(([k, n]) => near(dir(a.hip, a[k]), 90) < 4 && near(dir(a[k], a[n]), 0) < 4);
      const end = b.wr2[0] < b.hd[0] - 8 && up(b, 'wr2') > 3 && up(b, 'wr2') < 16 && b.an[0] - b.hip[0] > leg * 0.98 && up(b, 'an') > 4 && up(b, 'an') < 13 && up(b, 'k') > B.leg[1] + 1.5 && dist(b.wr, a.wr) < 1e-6 && dist(b.an2, a.an2) < 1e-6;
      const still = ['hip', 'w', 'r', 'c', 'hd'].every(k => dist(a[k], b[k]) < 1e-6), other = dist(s.wr, b.wr2) < 1e-6 && dist(s.an2, b.an) < 1e-6 && dist(s.wr2, b.wr) < 1e-6 && dist(s.an, b.an2) < 1e-6;
      const ar = [false, true].map(sw => _.arrowsOf(A.M, sw)); // 화살표 두 개(뻗는 팔·다리)가 홀수 번에도 바뀐 쪽을 따라감
      if (!(A.M.alt && start && end && still && other && ar[0].length === 2 && ar[1].length === 2)) bad.push(`deadbug/${g} 시작 ${start} 끝 ${end} 몸통 ${still} 반대쪽 ${other} 화살표 ${ar.map(x => x.length)}`);
      if (!(up(at('deadbug', 'easy', g, 1, false, 0).J, 'w') - up(b, 'w') > 2)) bad.push(`deadbug/${g} 실수 arch`);
    }
    { // 와이퍼(고관절 내회전): 발·골반은 제자리, 가까운 무릎만 안쪽으로 넘어감(roll). 진짜 자리(J.q)에서는 무릎이 낮아지고 깊이 쪽으로 가서 옆에서 보면 다리가 짧지만 3차원 길이는 그대로.
      // 그림(J)에서는 넓게 디딘 반대쪽 발(화면 오른쪽·위) 쪽으로 무릎이 기운다. 먼 다리는 서 있음. 홀수 번에는 먼 무릎
      const A = at('hipIR', 'easy', g, 0), a = A.J, b = at('hipIR', 'easy', g, 1).J, s = at('hipIR', 'easy', g, 1, true).J, q = b.q, flat = (p, r) => Math.hypot(p[0] - r[0], p[1] - r[1]);
      const fixed = dist(a.an, b.an) < 1e-6 && dist(a.hip, b.hip) < 1e-6 && dist(a.k2, b.k2) < 1e-6 && a.q === a && b.an2[0] - b.an[0] > 8 * R.s;
      const real = q.k[1] - a.k[1] > 6 && q.k[2] > 10 && flat(q.hip, q.k) < L.th * 0.9 && Math.abs(dist(q.hip, q.k) / L.th - 1) < 1e-9 && Math.abs(dist(q.k, q.an) / L.sh - 1) < 1e-9;
      const drawn = b.k[0] - q.k[0] > 4 * R.s && b.k[1] < q.k[1] && b.k[1] - a.k[1] > 6 && flat(b.hip, b.k) < L.th * 1.02 && flat(b.k, b.an) < L.sh * 1.02;
      if (!(A.M.alt && fixed && real && drawn && dist(s.k2, b.k) < 1e-6 && dist(s.k, b.k2) < 1e-6)) bad.push(`hipIR/${g} 제자리 ${fixed} 진짜 ${real} 그림 ${drawn}`);
      if (!(up(at('hipIR', 'easy', g, 1, false, 0).J, 'hip') - up(b, 'hip') > 2.5)) bad.push(`hipIR/${g} 실수 rotate: 골반이 뜨지 않음`);
    }
  }
  ok(!bad.length, '누운 동작의 시작·끝 자세가 설명과 맞음: 골반 말기(허리 밑 공간이 닫힘) · 벽에 댄 발 90/90 · 브릿지 한 줄 · 엉덩이 살짝 떼기 · 반대쪽 팔다리 뻗기 · 무릎만 넘기기' + (bad.length ? ' ✗ ' + bad.slice(0, 8).join(' | ') : ''));
}

// 5-2) 중간 자세(keys): 곧게 가지 않는 동작. 키를 지나가고, 키 사이가 끊기지 않고, 뼈 길이는 그대로
{
  _.POSES.__k = { A: { hip: [100, 66], aN: [-90, -90], lN: { to: [100, 'ank'] } }, B: { hip: [100, 66], aN: [90, 90] }, keys: [[0.5, { hip: [100, 72], aN: [0, 20] }]] };
  const M = _.moveOf('__k', 'easy', 'm'), v = new Array(_.NV), at = t => _.solve(M, _.vecAt(M.keys, t, v), false);
  const mid = at(0.5), L = M.R.L; let jump = 0, stretch = 0, prev = at(0);
  for (let i = 1; i <= 200; i++) { const j = at(i / 200); jump = Math.max(jump, dist(j.wr, prev.wr), dist(j.hip, prev.hip)); stretch = Math.max(stretch, Math.abs(dist(j.s, j.e) / L.ua - 1), Math.abs(dist(j.hip, j.k) / L.th - 1), Math.abs(dist(j.k, j.an) / L.sh - 1)); prev = j; }
  ok(M.keys.length === 3 && Math.abs(mid.hip[1] - 72) < 1e-6 && Math.abs(mid.e[0] - (mid.s[0] + L.ua)) < 1e-6 && Math.abs(at(0).wr[1] - at(0).s[1] - L.ua - L.fa) < 1e-6 && Math.abs(at(1).s[1] - at(1).wr[1] - L.ua - L.fa) < 1e-6, '중간 자세를 끼우면 그 자세를 지나감(팔이 아래 → 앞 → 위로 돈다)');
  ok(jump < 1.2 && stretch < 1e-9, `키 사이가 끊기지 않고(1/200마다 가장 큰 이동 ${jump.toFixed(2)}) 뼈 길이는 그대로`);
  delete _.POSES.__k; PA.free();
}

// 5-3) 네발·엎드린 동작(catCow · birdDog · bear · plank · proneY · rockback · tRot · child): 시작·끝 자세가 설명(cues)과 맞는지 숫자로 본다
{
  const QP = ['catCow', 'birdDog', 'bear', 'plank', 'proneY', 'rockback', 'tRot', 'child'];
  const at = (id, lv, g, t, swap, bad) => { const M = _.moveOf(id, lv, g, bad), v = new Array(_.NV); return { M, J: _.solve(M, _.vecAt(M.keys, t, v), !!swap) }; };
  const up = (J, k) => _.FLOOR - J[k][1], flat = (p, r) => Math.hypot(p[0] - r[0], p[1] - r[1]); // 바닥에서의 높이, 화면에서의 거리
  const dir = (a, b) => Math.atan2(a[1] - b[1], b[0] - a[0]) * 180 / Math.PI, near = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  const turn = (A, B, p, q) => ((dir(B[p], B[q]) - dir(A[p], A[q]) + 540) % 360) - 180; // 그 마디가 A에서 B로 돈 각도(+ = 화면에서 반시계)
  const bow = J => ((J.c[0] - J.hip[0]) * (J.r[1] - J.hip[1]) - (J.c[1] - J.hip[1]) * (J.r[0] - J.hip[0])) / dist(J.hip, J.c); // 등 가운데가 골반–목 밑을 이은 선에서 벗어난 만큼(+ = 아래로 처짐, - = 위로 솟음)
  ok(QP.every(id => LVS.every(lv => PA.has(id, lv))) && QP.every(id => !_.moveOf(id, 'easy', 'm').st.front), '네발·엎드린 동작 여덟 가지: 모든 난이도(베어 플랭크 손 떼기 · 플랭크 팔꿈치 멀리 포함)가 옆모습으로 들어 있음');
  ok(QP.every(id => LVS.every(lv => { const G = PA.guide(id, lv); return G.steps.length === 3 && G.bad.length >= 1; })), '네발·엎드린 동작은 모두 단계 3개 · 흔한 실수 1개 이상');
  ok(PA.guide('birdDog', 'easy').bad.map(b => b.key).join() === 'legHigh,armHigh' && PA.guide('bear', 'easy').bad.map(b => b.key).join() === 'flat,arch' && PA.guide('bear', 'hard').bad.map(b => b.key).join() === 'flat,arch' && PA.guide('plank', 'hard').bad.map(b => b.key).join() === 'sag,pike'
    && PA.guide('catCow', 'easy').bad[0].key === 'arch' && PA.guide('proneY', 'easy').bad[0].key === 'arch' && PA.guide('rockback', 'easy').bad[0].key === 'round' && PA.guide('tRot', 'easy').bad[0].key === 'hipLift' && PA.guide('child', 'easy').bad[0].key === 'hipLift',
  '네발·엎드린 동작의 실수 이름: 버드독 legHigh·armHigh, 베어 flat·arch, 플랭크 sag·pike(코치와 같음), 허리 꺾임은 arch, 굽은 등은 round, 엉덩이가 뜨는 것은 hipLift');
  const bad = [];
  for (const g of GS) {
    const R = _.RIG[g], L = R.L, B = R.B, arm = L.ua + L.fa, leg = L.th + L.sh;
    { // 캣카우: 무릎·손은 제자리. 시작은 등이 둥글게 솟고(고개 숙임) 끝은 등이 아래로 처지며 가슴이 열림(고개 듦). 골반이 40도 넘게 돈다. 실수(arch): 허리만 깊이 꺾이고 팔은 곧게
      const a = at('catCow', 'easy', g, 0).J, b = at('catCow', 'easy', g, 1).J, x = at('catCow', 'easy', g, 1, false, 0).J;
      if (!(dist(a.k, b.k) < 1e-6 && dist(a.wr, b.wr) < 1e-6 && bow(a) < -5 && bow(b) > 1 && a.hd[1] > a.c[1] && b.hd[1] < b.c[1] - 4 && turn(a, b, 'hip', 'w') < -40)) bad.push(`catCow/${g} 등 ${bow(a).toFixed(1)} → ${bow(b).toFixed(1)}`);
      if (!(up(b, 'w') - up(x, 'w') > 1 && bow(x) > bow(b) + 2 && flat(x.s, x.wr) > arm * 0.985)) bad.push(`catCow/${g} 실수 arch`);
    }
    { // 버드독: 시작은 손이 어깨 아래·무릎이 골반 아래. 끝은 먼 팔이 앞으로·가까운 다리가 뒤로 바닥과 나란히(어깨·골반 높이), 몸통과 짚은 손·꿇은 무릎은 그대로
      const a = at('birdDog', 'easy', g, 0).J, b = at('birdDog', 'easy', g, 1).J;
      const start = Math.abs(a.wr[0] - a.s[0]) < 2 && Math.abs(a.wr2[0] - a.s[0]) < 2 && Math.abs(a.k[0] - a.hip[0]) < 1 && Math.abs(up(a, 'k') - R.h.knee) < 1e-6 && Math.abs(up(a, 'wr') - R.h.wrist) < 1e-6 && Math.abs(up(a, 'wr2') - R.h.wrist) < 0.8;
      const end = b.wr2[0] - b.s[0] > arm * 0.98 && Math.abs(up(b, 'wr2') - up(b, 's')) < 2 && b.hip[0] - b.an[0] > leg * 0.98 && Math.abs(up(b, 'an') - up(b, 'hip')) < 2;
      const still = ['hip', 'w', 'r', 'c', 'hd', 'wr', 'k2', 'an2'].every(k => dist(a[k], b[k]) < 1e-6);
      if (!(start && end && still && !at('birdDog', 'easy', g, 0).M.alt)) bad.push(`birdDog/${g} 시작 ${start} 끝 ${end} 몸통 ${still}`);
      const x0 = at('birdDog', 'easy', g, 1, false, 0).J, x1 = at('birdDog', 'easy', g, 1, false, 1).J;
      if (!(up(x0, 'an') - up(x0, 'hip') > 10 && up(x1, 'wr2') - up(x1, 's') > 10)) bad.push(`birdDog/${g} 실수`);
    }
    { // 베어 플랭크: 시작은 발끝을 세우고 무릎이 바닥에, 끝은 무릎만 3 뜨고(높이 뜨지 않는다) 손·발끝은 제자리, 등은 더 평평하게
      const a = at('bear', 'easy', g, 0).J, b = at('bear', 'easy', g, 1).J, lift = up(b, 'k') - up(a, 'k');
      if (!(Math.abs(up(a, 'k') - R.h.knee) < 1e-6 && Math.abs(lift - 3) < 1e-6 && dist(a.an, b.an) < 0.3 && Math.abs(up(a, 'an') - R.h.toe) < 0.6 && dist(a.wr, b.wr) < 1e-6 && a.tN > 40 && Math.abs(up(b, 'c') - up(b, 'hip')) < Math.abs(up(a, 'c') - up(a, 'hip')) && Math.abs(up(b, 'c') - up(b, 'hip')) < 5)) bad.push(`bear/${g} 무릎 ${lift.toFixed(2)} 발 ${dist(a.an, b.an).toFixed(2)}`);
      const x0 = at('bear', 'easy', g, 1, false, 0).J, x1 = at('bear', 'easy', g, 1, false, 1).J;
      if (!(up(x0, 'hip') - up(b, 'hip') > 8 && dist(x0.an, b.an) < 1 && bow(x1) > bow(b) + 2)) bad.push(`bear/${g} 실수`);
      // 손 떼기: 무릎을 띄운 채(쉬운 동작의 끝 자세 그대로) 가까운 손이 어깨로 올라가고 먼 손은 바닥에. 몸은 그대로. 홀수 번에는 먼 손
      const H = at('bear', 'hard', g, 0), h0 = H.J, h1 = at('bear', 'hard', g, 1).J, hs = at('bear', 'hard', g, 1, true).J;
      if (!(H.M.alt && dist(h0.k, b.k) < 1e-6 && dist(h0.hip, b.hip) < 1e-6 && Math.abs(up(h0, 'wr') - R.h.wrist) < 0.5 && flat(h1.wr, h1.s) < 5 && Math.abs(up(h1, 'wr2') - R.h.wrist) < 1e-6 && ['hip', 'c', 'hd', 'k', 'an'].every(k => dist(h0[k], h1[k]) < 1e-6)
        && flat(hs.wr2, hs.s) < 8 && Math.abs(up(hs, 'wr') - R.h.wrist) < 1e-6 && _.arrowsOf(H.M, false).length === 1 && _.arrowsOf(H.M, true).length === 1)) bad.push(`bear/hard/${g} 손 ${flat(h1.wr, h1.s).toFixed(1)}`);
    }
    for (const lv of ['easy', 'hard']) { // 플랭크: 발끝·손·팔꿈치는 제자리(팔꿈치는 바닥에), 골반만 20도 넘게 말린다. 기본은 팔꿈치가 어깨 아래, 하드는 한 뼘(8 이상) 앞
      const a = at('plank', lv, g, 0).J, b = at('plank', lv, g, 1).J, tw = turn(a, b, 'hip', 'w'), fwd = a.e[0] - a.s[0];
      if (!(dist(a.an, b.an) < 1e-6 && dist(a.wr, b.wr) < 1e-6 && dist(a.e, b.e) < 0.6 && up(a, 'e') < R.h.elbow + 1 && up(b, 'e') < R.h.elbow + 1 && tw > 20 && bow(a) > bow(b) + 1.5 && (lv === 'easy' ? Math.abs(fwd) < 3 : fwd > 8))) bad.push(`plank/${lv}/${g} 골반 ${tw.toFixed(1)}도 팔꿈치 ${fwd.toFixed(1)}`);
    }
    { // 엎드려 Y 레이즈: 머리가 오른쪽으로 엎드림(골반·가슴이 바닥 가까이). 시작은 손이 바닥에, 끝은 손이 6 넘게 뜨고 가슴은 조금만(4 안쪽) 들린다. 골반·다리는 그대로. 실수(arch): 가슴이 높이 들림
      const a = at('proneY', 'easy', g, 0).J, b = at('proneY', 'easy', g, 1).J, x = at('proneY', 'easy', g, 1, false, 0).J;
      if (!(a.hd[0] > a.c[0] && a.c[0] > a.hip[0] && a.hip[0] > a.k[0] && up(a, 'hip') < 8 && up(a, 'c') < 10 && up(a, 'wr') < 4 && a.wr[0] > a.hd[0] && up(b, 'wr') - up(a, 'wr') > 6 && up(b, 'c') - up(a, 'c') > 0.5 && up(b, 'c') - up(a, 'c') < 4
        && ['hip', 'k', 'an'].every(k => dist(a[k], b[k]) < 1e-6) && up(a, 'hd') > 11)) bad.push(`proneY/${g} 손 ${up(a, 'wr').toFixed(1)} → ${up(b, 'wr').toFixed(1)}`);
      if (!(up(x, 'c') - up(b, 'c') > 5)) bad.push(`proneY/${g} 실수 arch`);
    }
    { // 내전근 락백: 먼 다리는 카메라 반대쪽으로 곧게(깊이 35 이상, 3차원으로 곧은 다리), 그 발은 바닥에서 제자리. 엉덩이가 뒤(12 이상)·아래(5 이상)로, 꿇은 무릎과 짚은 손은 제자리, 등은 굽지 않음
      // 그림(J)에서는 깊이만큼 오른쪽·위로 옮겨 그려서 꿇은 허벅지 뒤에 숨지 않는다. 진짜 자리는 J.q
      const A = at('rockback', 'easy', g, 0), a = A.J, b = at('rockback', 'easy', g, 1).J; let slide = 0, low = 9, high = 0;
      for (let i = 0; i <= 10; i++) { const j = at('rockback', 'easy', g, i / 10).J; slide = Math.max(slide, dist(j.q.an2, a.q.an2)); low = Math.min(low, up(j.q, 'an2')); high = Math.max(high, up(j.q, 'an2')); }
      const deep = a.q.an2[2] < -35 && Math.abs(dist(a.q.hip, a.q.an2) / leg - 1) < 1e-6 && Math.abs(dist(b.q.hip, b.q.an2) / leg - 1) < 1e-6 && A.M.st.skew && a.q !== a;
      const drawn = a.an2[0] - a.q.an2[0] > 3 && a.q.an2[1] - a.an2[1] > 2 && a.an2[0] - a.k[0] > 4 && up(a, 'an2') < 13;
      const move = a.hip[0] - b.hip[0] > 12 && up(a, 'hip') - up(b, 'hip') > 5 && dist(a.k, b.k) < 1e-6 && dist(a.wr, b.wr) < 1e-6 && Math.abs(bow(b) - bow(a)) < 1;
      if (!(deep && drawn && move && slide < 1 && low > 1.5 && high < R.h.ank + 1.2)) bad.push(`rockback/${g} 깊이 ${deep} 그림 ${drawn} 움직임 ${move} 발 ${slide.toFixed(2)} 높이 ${low.toFixed(2)}~${high.toFixed(2)}`);
      if (!(bow(at('rockback', 'easy', g, 1, false, 0).J) < bow(b) - 4)) bad.push(`rockback/${g} 실수 round`);
    }
    { // 네발 흉추 회전: 엉덩이는 무릎보다 뒤(반쯤 앉음)에서 제자리, 짚은 먼 손도 제자리. 가까운 손은 내내 머리에(뒤통수), 팔꿈치는 어깨 아래에서 어깨 위로. 가운데에서는 팔꿈치가 카메라 쪽
      const a = at('tRot', 'easy', g, 0).J, m = at('tRot', 'easy', g, 0.5).J, b = at('tRot', 'easy', g, 1).J; let off = 0;
      for (let i = 0; i <= 10; i++) { const j = at('tRot', 'easy', g, i / 10).J; off = Math.max(off, flat(j.wr, j.hd)); }
      if (!(a.k[0] - a.hip[0] > 8 && dist(a.hip, b.hip) < 1e-6 && dist(a.wr2, b.wr2) < 1e-6 && Math.abs(up(a, 'wr2') - R.h.wrist) < 1e-6 && off < 9 && up(a, 's') - up(a, 'e') > 8 && up(b, 'e') - up(b, 's') > 12 && m.q.e[2] > 12 && b.s[1] < a.s[1] - 2
        && Math.abs(dist(m.q.s, m.q.e) / L.ua - 1) < 1e-6 && Math.abs(dist(m.q.e, m.q.wr) / L.fa - 1) < 1e-6)) bad.push(`tRot/${g} 손–머리 ${off.toFixed(1)} 팔꿈치 ${(up(a, 's') - up(a, 'e')).toFixed(1)} → ${(up(b, 'e') - up(b, 's')).toFixed(1)}`);
      const x = at('tRot', 'easy', g, 1, false, 0).J; if (!(x.hip[0] - b.hip[0] > 6 && up(x, 'hip') - up(b, 'hip') > 2)) bad.push(`tRot/${g} 실수 hipLift`);
    }
    { // 차일드 포즈: 처음부터 끝까지 무릎 꿇고 엉덩이는 발뒤꿈치 위(낮게). 시작은 상체를 세워 손을 무릎 앞에, 끝은 가슴이 내려오고 손이 15 넘게 앞으로, 머리는 낮게(바닥에 파묻히지는 않음)
      const a = at('child', 'easy', g, 0).J, b = at('child', 'easy', g, 1).J, x = at('child', 'easy', g, 1, false, 0).J;
      if (!(dist(a.hip, b.hip) < 1e-6 && dist(a.k, b.k) < 1e-6 && up(a, 'hip') < 16 && Math.abs(a.hip[0] - a.an[0]) < 5 && up(a, 'c') > 26 * R.s && up(b, 'c') < 20 && up(b, 'hd') < 15 && up(b, 'hd') > 10
        && b.wr[0] - a.wr[0] > 15 && Math.abs(up(a, 'wr') - R.h.wrist) < 1e-6 && Math.abs(up(b, 'wr') - R.h.wrist) < 1e-6 && a.wr[0] > a.k[0] && flat(b.s, b.wr) > arm * 0.9)) bad.push(`child/${g} 가슴 ${up(a, 'c').toFixed(1)} → ${up(b, 'c').toFixed(1)} 머리 ${up(b, 'hd').toFixed(1)}`);
      if (!(up(x, 'hip') - up(b, 'hip') > 8)) bad.push(`child/${g} 실수 hipLift`);
    }
  }
  ok(!bad.length, '네발·엎드린 동작의 시작·끝 자세가 설명과 맞음: 등 말기·가슴 열기 · 반대쪽 팔다리 뻗기 · 무릎만 띄우기와 손 떼기 · 골반 말기 · 팔만 들기 · 옆으로 뻗은 다리와 엉덩이 뒤로 · 팔꿈치 돌리기 · 엎드려 접기' + (bad.length ? ' ✗ ' + bad.slice(0, 8).join(' | ') : ''));
  { // 옆모습에서 깊이를 준 팔다리(d)·비스듬히 옮겨 그리기(skew): 화면에서는 짧아 보이고 3차원 길이는 그대로, skew가 없으면 그림 자리와 진짜 자리가 같음
    _.POSES.__d = { A: { hip: [100, 66], aN: { a: [0, 0], d: [60, 60] }, lN: { a: [270, 270, 0], d: [-30, -30] } }, B: { aN: { a: [0, 0], d: [0, 0] } } };
    _.POSES.__s = Object.assign({ skew: [0.2, 0.1] }, _.POSES.__d);
    const M = _.moveOf('__d', 'easy', 'm'), S = _.moveOf('__s', 'easy', 'm'), v = new Array(_.NV), a = _.solve(M, _.vecAt(M.keys, 0, v), false), b = _.solve(M, _.vecAt(M.keys, 1, v), false), s = _.solve(S, _.vecAt(S.keys, 0, v), false), L = M.R.L;
    ok(Math.abs(a.wr[0] - a.s[0] - (L.ua + L.fa) / 2) < 1e-6 && Math.abs(a.q.wr[2] - (L.ua + L.fa) * Math.sin(Math.PI / 3)) < 1e-6 && Math.abs(dist(a.q.s, a.q.e) - L.ua) < 1e-6 && Math.abs(b.wr[0] - b.s[0] - L.ua - L.fa) < 1e-6 && a.q.an[2] < -20 && dist(a.an, [a.q.an[0], a.q.an[1]]) < 1e-9,
      '옆모습의 깊이 각도(d): 60도 기운 팔은 화면에서 절반 길이, 3차원 길이는 그대로. skew가 없으면 그린 자리 = 진짜 자리');
    ok(Math.abs(s.an[0] - s.q.an[0] + s.q.an[2] * 0.2) < 1e-9 && Math.abs(s.an[1] - s.q.an[1] - s.q.an[2] * 0.1) < 1e-9 && s.an[0] > s.q.an[0] && s.an[1] < s.q.an[1] && s.wr[0] < s.q.wr[0] && dist(s.q.an, a.q.an) < 1e-9 && dist(s.hip, a.hip) < 1e-9,
      'skew: 카메라에서 먼 관절은 오른쪽·위로, 가까운 관절은 왼쪽·아래로 깊이만큼 옮겨 그림(진짜 자리 J.q와 깊이가 없는 관절은 그대로)');
    delete _.POSES.__d; delete _.POSES.__s; PA.free();
  }
}

// 6) 그리기: 자세가 있으면 true, 없거나 그릴 수 없으면 false. 어떤 경우에도 throw 없음
{
  let threw = 0, notTrue = [], sized = [], nan = 0, n = 0;
  for (const [id, lv] of COMBOS) for (const g of GS) for (const kind of ['thumb', 'live']) for (const t of [0, 0.25, 0.5, 0.75, 1]) for (const side of [0, 1]) {
    const cv = fakeCanvas(kind === 'live' ? 390 : 86, kind === 'live' ? 240 : 56);
    try { if (PA.paint(cv, { id, lv, gender: g, kind, side, dark: side === 1 }, t, side) !== true) notTrue.push([id, lv, g, kind, t].join('/')); } catch (e) { threw++; }
    nan += cv.ctx.__calls.__nan || 0; n++;
    if (cv.width !== (kind === 'live' ? 1170 : 258) || cv.height !== (kind === 'live' ? 720 : 168) || !((cv.ctx.__calls.fill || 0) > 20)) sized.push([id, lv, g, kind, t].join('/'));
  }
  ok(!sized.length, '캔버스 안쪽 크기를 CSS 크기 × DPR(3까지)에 맞추고, 몸을 그림(채우기 20번 이상)' + (sized.length ? ' ✗ ' + sized.slice(0, 5).join(' ') : ''));
  ok(threw === 0 && !notTrue.length, `자세가 있는 조합 ${n}장 모두 true, throw 없음` + (notTrue.length ? ' ✗ ' + notTrue.slice(0, 5).join(' ') : ''));
  ok(nan === 0, '그리는 명령에 NaN이 들어가지 않음: ' + nan);
  ok(made.length > 0 && made.length <= COMBOS.length * 2 * 2 + 2, `방 배경은 미리 그려 두고 다시 씀 (만든 캔버스 ${made.length}개 / 그린 장 수 ${n})`);

  const cv = () => fakeCanvas(300, 200), bad = [];
  const tryPaint = (name, fn, want) => { let r; try { r = fn(); } catch (e) { r = 'throw: ' + e.message; } if (r !== want) bad.push(name + ' → ' + r); };
  tryPaint('없는 운동', () => PA.paint(cv(), { id: 'nope', kind: 'live' }, 0.5), false);
  tryPaint('쉬는 칸·id 없음', () => PA.paint(cv(), { kind: 'live' }, 0.5), false);
  tryPaint('캔버스 null', () => PA.paint(null, { id: 'bridge' }, 0.5), false);
  tryPaint('캔버스가 아님', () => PA.paint({}, { id: 'bridge' }, 0.5), false);
  tryPaint('캔버스가 아님(문자열)', () => PA.paint('canvas', { id: 'bridge' }, 0.5), false);
  tryPaint('크기 0', () => PA.paint(fakeCanvas(0, 0), { id: 'bridge' }, 0.5), false);
  tryPaint('높이 0', () => PA.paint(fakeCanvas(200, 0), { id: 'bridge' }, 0.5), false);
  tryPaint('크기 없음', () => PA.paint({ getContext: () => fakeCtx() }, { id: 'bridge' }, 0.5), false);
  tryPaint('문맥을 못 얻음', () => PA.paint({ clientWidth: 100, clientHeight: 80, getContext: () => null }, { id: 'bridge' }, 0.5), false);
  tryPaint('문맥이 throw', () => PA.paint({ clientWidth: 100, clientHeight: 80, getContext: () => { throw new Error('x'); } }, { id: 'bridge' }, 0.5), false);
  tryPaint('spec null', () => PA.paint(cv(), null, 0.5), false);
  tryPaint('spec 문자열', () => PA.paint(cv(), 'bridge', 0.5), false);
  tryPaint('spec 숫자', () => PA.paint(cv(), 7), false);
  tryPaint('spec 없음', () => PA.paint(cv()), false);
  tryPaint('id가 객체', () => PA.paint(cv(), { id: {}, lv: [] }, 0.5), false);
  tryPaint('id가 __proto__', () => PA.paint(cv(), { id: '__proto__' }, 0.5), false);
  tryPaint('인자 없음', () => PA.paint(), false);
  // 이상한 값이 섞여도 그릴 수 있으면 그린다: 성별은 남, 종류는 thumb, t는 잘라 쓰고(숫자가 아니면 끝 자세), k는 무시
  tryPaint('성별·종류·난이도가 이상함', () => PA.paint(cv(), { id: 'bridge', lv: 'zzz', gender: 'x', kind: 42, side: 'a', dark: 'no', marks: {}, ghost: 3, step: 9, bad: -1 }, 0.5, 'k'), true);
  tryPaint('t가 범위 밖', () => PA.paint(cv(), { id: 'plank', kind: 'live' }, 9, -3) && PA.paint(cv(), { id: 'plank', kind: 'live' }, -4, 1e9), true);
  tryPaint('t가 NaN·문자열·없음', () => PA.paint(cv(), { id: 'hinge' }, NaN) && PA.paint(cv(), { id: 'hinge' }, 'x') && PA.paint(cv(), { id: 'hinge' }) && PA.paint(cv(), { id: 'hinge' }, null, null), true);
  tryPaint('아주 작은·아주 큰 캔버스', () => PA.paint(fakeCanvas(8, 5), { id: 'catCow' }, 1) && PA.paint(fakeCanvas(1, 300), { id: 'catCow', kind: 'live' }, 1) && PA.paint(fakeCanvas(2400, 60), { id: 'catCow', kind: 'live' }, 1), true);
  ok(!bad.length, '그릴 수 없으면 false, 값이 조금 이상해도 그릴 수 있으면 true, 어느 쪽도 throw 없음' + (bad.length ? ' ✗ ' + bad.join(' | ') : ''));
  // 범위 밖 t는 끝 자세와 같은 그림
  const a = fakeCanvas(300, 200), b = fakeCanvas(300, 200); PA.paint(a, { id: 'bridge', kind: 'live' }, 1); PA.paint(b, { id: 'bridge', kind: 'live' }, 7);
  ok(JSON.stringify(a.ctx.__calls) === JSON.stringify(b.ctx.__calls), 't가 1을 넘으면 끝 자세와 같은 그림');
}

// 8) 앞모습·뒷모습: 어깨 둘·고관절 둘, 카메라 쪽을 향한 마디는 짧아 보이지만 3차원 길이는 그대로(위 3번이 J.q로 잰다)
{
  const at = (id, lv, g, t, bad) => { const M = _.moveOf(id, lv, g, bad), v = new Array(_.NV); return { M, J: _.solve(M, _.vecAt(M.keys, t, v), false) }; };
  const views = { pallof: 'front', singleLeg: 'back', sideAbd: 'front', hip9090: 'front', hipFlexor: 'side', bridge: 'side' };
  ok(Object.keys(views).every(id => { const st = _.moveOf(id, 'easy', 'm').st; return (views[id] === 'side') === !st.front && (views[id] === 'back') === !!st.back; }), '보는 방향: 팔로프·옆으로 누워 다리 들기·90/90은 앞모습, 한발 밸런스는 뒷모습, 나머지는 옆모습');
  let wide = [];
  for (const id of ['pallof', 'singleLeg', 'sideAbd', 'hip9090']) for (const g of GS) for (const t of [0, 0.5, 1]) {
    const { M, J } = at(id, 'easy', g, t), F = M.R.B.fw;
    if (Math.abs(dist(J.q.s, J.q.s2) - 2 * F.sh) > 0.05 || Math.abs(dist(J.q.h1, J.q.h2) - 2 * F.hp) > 0.05) wide.push(id + '/' + g + '/' + t);
    for (const k of _.PTS) if (J[k].length !== 3 || J[k].some(x => x !== x)) wide.push(id + ' ' + k);
  }
  ok(!wide.length, '앞·뒷모습은 두 어깨·두 고관절이 정해진 너비만큼 떨어져 있고(3차원), 관절마다 [화면 x, y, 깊이]를 돌려줌' + (wide.length ? ' ✗ ' + wide.join() : ''));
  { // 팔로프: 가슴 앞에서 카메라 쪽으로 민다 → 손이 카메라에 가까워지고 아래팔은 화면에서 짧아 보인다. 왼팔은 오른팔의 거울상
    const a = at('pallof', 'easy', 'm', 0).J, b = at('pallof', 'easy', 'm', 1).J, L = _.RIG.m.L;
    ok(b.q.wr[2] - a.q.wr[2] > 15 && Math.hypot(b.wr[0] - b.e[0], b.wr[1] - b.e[1]) < L.fa * 0.8 && Math.abs(dist(b.q.e, b.q.wr) - L.fa) < 1e-6, '팔로프: 끝 자세에서 손이 카메라 쪽으로 15 이상 나오고, 아래팔은 화면에서 짧아 보이되 3차원 길이는 그대로');
    ok(Math.abs((a.q.wr[0] - 104) + (a.q.wr2[0] - 104)) < 1e-6 && Math.abs(a.q.wr[1] - a.q.wr2[1]) < 1e-6 && Math.abs((a.q.an[0] - 104) + (a.q.an2[0] - 104)) < 1e-6, '한쪽만 적은 팔다리는 가운데(mx)를 축으로 한 거울상');
    ok(dist(a.q.hip, b.q.hip) < 1e-9 && dist(a.q.c, b.q.c) < 1e-9, '팔로프: 미는 동안 몸통은 그대로(돌아가지 않음)');
  }
  { // 한발 밸런스: 선 발은 제자리, 든 발은 올라간다. 골반선과 어깨선은 수평
    const a = at('singleLeg', 'easy', 'f', 0).J, b = at('singleLeg', 'easy', 'f', 1).J;
    ok(Math.hypot(a.q.an2[0] - b.q.an2[0], a.q.an2[1] - b.q.an2[1]) < 1e-6 && a.q.an[1] - b.q.an[1] > 8, '한발 밸런스: 선 발은 제자리, 든 발은 8 이상 올라감');
    ok(Math.abs(b.q.h1[1] - b.q.h2[1]) < 1e-6 && Math.abs(b.q.s[1] - b.q.s2[1]) < 1e-6, '한발 밸런스: 끝 자세에서 골반선·어깨선이 수평');
    const d = at('singleLeg', 'easy', 'f', 1, 0).J; ok(d.q.h1[1] - d.q.h2[1] > 1.5, '흔한 실수(drop): 든 쪽 골반이 선 쪽보다 낮음');
  }
  { // 옆으로 누워 다리 들기: 아래쪽 고관절은 바닥에, 위 다리(R)가 올라간다
    const a = at('sideAbd', 'easy', 'm', 0), b = at('sideAbd', 'easy', 'm', 1), h = a.M.R.h.thigh;
    ok(Math.abs(a.J.q.h2[1] - (_.FLOOR - h)) < 1e-6 && Math.abs(b.J.q.h2[1] - (_.FLOOR - h)) < 1e-6 && a.J.q.h1[1] < a.J.q.h2[1] - 10 && a.J.q.an[1] - b.J.q.an[1] > 15, '옆으로 누워 다리 들기: 아래 고관절은 바닥, 위 고관절은 그 위, 위 발목이 15 이상 올라감');
  }
  { // 90/90: 시작과 끝은 거울상, 발은 제자리, 가운데(0.5)에서 두 무릎이 서 있다
    const a = at('hip9090', 'easy', 'm', 0).J, m = at('hip9090', 'easy', 'm', 0.5).J, b = at('hip9090', 'easy', 'm', 1).J, mir = (p, q) => Math.abs((p[0] - 100) + (q[0] - 100)) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6 && Math.abs(p[2] - q[2]) < 1e-6;
    ok(mir(a.q.k, b.q.k2) && mir(a.q.k2, b.q.k) && mir(a.q.an, b.q.an2) && a.q.k[0] > a.q.h1[0] + 10 && b.q.k2[0] < b.q.h2[0] - 10, '90/90: t=0은 두 무릎이 오른쪽, t=1은 왼쪽으로 누운 거울상');
    ok(dist(a.q.an, m.q.an) < 1e-6 && dist(a.q.an, b.q.an) < 1e-6 && m.q.k[1] < a.q.k[1] - 10 && m.q.k2[1] < a.q.k2[1] - 10, '90/90: 발은 제자리에서 돌고 무릎이 와이퍼처럼 넘어감(가운데에서 10 이상 올라옴)');
  }
  { // 좌우를 뒤집어 그리기: side: 1이면 뒤집힌 변환을 쓴다. 번갈아 하는 앞·뒷모습 동작은 홀수 번에 뒤집힌다
    const flips = (spec, k) => { const cv = fakeCanvas(300, 220); PA.paint(cv, spec, 1, k); return cv.ctx.__calls.__flip || 0; };
    _.POSES.__f = { view: 'front', alt: 1, A: { hip: [100, 66.4], aR: [280, 270] }, B: { aR: [330, 20] } };
    ok(flips({ id: 'pallof', kind: 'live' }, 0) === 0 && flips({ id: 'pallof', kind: 'live', side: 1 }, 0) > 0 && flips({ id: 'bridge', side: 1 }, 0) > 0, 'side: 1이면 좌우를 뒤집어 그림(옆모습·앞모습 모두)');
    ok(flips({ id: '__f', kind: 'live' }, 0) === 0 && flips({ id: '__f', kind: 'live' }, 1) > 0 && flips({ id: '__f', kind: 'live' }, 2) === 0 && flips({ id: '__f', kind: 'live', side: 1 }, 1) === 0, '번갈아 하는 앞·뒷모습 동작은 홀수 번(k)에 좌우가 뒤집힘(side: 1과 겹치면 다시 원래대로)');
    delete _.POSES.__f; PA.free();
  }
}

// 9) 익히기 자료: guide()의 단계·흔한 실수, 그 번호로 그리는 번호 점·실수 자세, 표시·윤곽, 소품
{
  const coach = fs.readFileSync(path.join(D, 'coach.js'), 'utf8'), E = /const E = \{([\s\S]*?)\n  \};/.exec(coach), names = E ? E[1].match(/[A-Za-z]+(?=: ')/g) : [];
  ok(names.includes('sag') && names.includes('pike') && names.includes('drop'), 'coach.js의 오류 이름을 읽음: ' + names.join());
  names.push('hipLift', 'swing'); // 누운 동작에서 새로 지은 실수 이름(카메라 코치에 같은 실수가 없다): 엉덩이가 뜸 · 반동으로 다리를 던짐
  let bad = [], nBad = 0;
  for (const [id, lv] of COMBOS) {
    const G = PA.guide(id, lv), cues = SC.exAt(id, lv).cues;
    if (NINE.includes(id) && (G.steps.length !== 3 || G.bad.length < 1)) bad.push(`${id}/${lv} 단계 ${G.steps.length} 실수 ${G.bad.length}`);
    if (G.steps.length > 3 || G.bad.length > 2) bad.push(`${id}/${lv} 너무 많음`);
    for (const st of G.steps) if (!(st.t >= 0 && st.t <= 1) || !Number.isInteger(st.cue) || !(st.cue >= 0 && st.cue < cues.length) || Object.keys(st).sort().join() !== 'cue,t') bad.push(`${id}/${lv} 단계 ${JSON.stringify(st)}`);
    G.bad.forEach((b, i) => {
      nBad++;
      if (Object.keys(b).sort().join() !== 'fix,key,text' || ![b.key, b.text, b.fix].every(x => typeof x === 'string' && x) || !/요$/.test(b.text) || !/요$/.test(b.fix) || b.text.length > 20 || b.fix.length > 34) bad.push(`${id}/${lv} 실수 ${i} 글`);
      if (!names.includes(b.key) && !['rollBack'].includes(b.key)) bad.push(`${id}/${lv} 실수 이름 ${b.key}`);
      for (const g of GS) { // 실수 자세: 멈춰 있고, 올바른 끝 자세와 눈에 띄게 다르고, 뼈 길이·바닥은 그대로 지킴
        const M = _.moveOf(id, lv, g, i), N = _.moveOf(id, lv, g), v = new Array(_.NV); if (!M) { bad.push(`${id}/${lv} 실수 ${i} 자세 없음`); continue; }
        const J = _.solve(M, _.vecAt(M.keys, 0.3, v), false), J1 = _.solve(M, _.vecAt(M.keys, 1, new Array(_.NV)), false), K = _.solve(N, _.vecAt(N.keys, 1, new Array(_.NV)), false);
        if (_.PTS.some(k => dist(J[k], J1[k]) > 1e-9)) bad.push(`${id}/${lv} 실수 ${i} 움직임`);
        if (Math.max(..._.PTS.map(k => dist(J.q[k], K.q[k]))) < 3) bad.push(`${id}/${lv} 실수 ${i} 올바른 자세와 같음`);
        for (const [a, b, k] of BONES) { if (M.st.z.aN || M.st.z.aF || (J.q.hd[1] > _.FLOOR - 8.41 && (k === 'nk' || k === 'hd'))) continue; if (Math.abs(dist(J.q[a], J.q[b]) / M.R.L[k] - 1) > 0.02) bad.push(`${id}/${lv}/${g} 실수 ${i} 뼈 ${a}-${b}`); }
        for (const k of ['hip', 'w', 'r', 'c', 'k', 'k2', 'an', 'an2', 'e', 'wr']) if (J.q[k][1] - _.FLOOR > 0.8) bad.push(`${id}/${lv}/${g} 실수 ${i} 바닥 ${k}`);
        if (!_.at(J, M.bad.red)) bad.push(`${id}/${lv} 실수 ${i} 붉게 칠할 부위`);
      }
    });
    // 단계의 번호 점을 찍을 부위가 그 자세에 있음
    const T = _.moveOf(id, lv, 'm'), S = (T.P.steps || []);
    S.forEach((st, i) => { const J = _.solve(T, _.vecAt(T.keys, st[0], new Array(_.NV)), false); if (!_.at(J, st[2])) bad.push(`${id}/${lv} 단계 ${i} 부위`); });
  }
  ok(!bad.length, `guide(): 아홉 가지는 단계 3개·흔한 실수 1~2개, 글은 짧은 해요체, 실수 이름은 coach.js의 것(없으면 새 이름), 실수 자세 ${nBad}개가 풀림` + (bad.length ? ' ✗ ' + bad.slice(0, 8).join(' | ') : ''));
  ok(PA.guide('plank', 'easy').bad.map(b => b.key).join() === 'sag,pike' && PA.guide('singleLeg', 'easy').bad.map(b => b.key).join() === 'drop,lean' && PA.guide('pallof', 'easy').bad.map(b => b.key).join() === 'rotate,level' && PA.guide('hinge', 'hard').bad.map(b => b.key).join() === 'round,squat', '실수 이름이 카메라 코치와 같음(plank sag·pike, singleLeg drop·lean, pallof rotate·level, hinge round·squat)');
  ok(_.at({ k: [1, 2], hip: [3, 6] }, 'hip+k').join() === '2,4' && _.at({ k: [1, 2] }, ['k', 2, -1]).join() === '3,1' && _.at({ k: [1, 2] }, 'zz') === null && _.at({}, null) === null, '부위 적는 법: 관절 이름 · 두 관절의 가운데 · 거기서 옮긴 곳');
  // 그리기: 번호 점은 글자 하나, 실수는 t를 무시, 표시는 live에서만, 윤곽은 따로 그려 둔 한 장을 붙임
  const P = (spec, t = 1, k = 0) => { const cv = fakeCanvas(330, 220), r = PA.paint(cv, spec, t, k); return Object.assign({ r }, cv.ctx.__calls); };
  let odd = [];
  for (const [id, lv] of COMBOS) for (const g of GS) {
    const base = { id, lv, gender: g, kind: 'live' }, n = PA.guide(id, lv);
    const plain = P(Object.assign({ marks: false }, base)), mk = P(base), th = P({ id, lv, gender: g, kind: 'thumb', marks: true });
    if (plain.r !== true || mk.r !== true || plain.fillText || mk.fillText) odd.push(id + ' 기본');
    if (plain.createRadialGradient || th.createRadialGradient || !(mk.createRadialGradient > 0)) odd.push(id + '/' + lv + ' 표시는 live에서만(빛)');
    n.steps.forEach((st, i) => { const a = P(Object.assign({ step: i }, base), st.t); if (a.r !== true || a.fillText !== 1) odd.push(`${id}/${lv} 단계 ${i}`); });
    n.bad.forEach((b, i) => { const a = P(Object.assign({ bad: i }, base), 0), c2 = P(Object.assign({ bad: i }, base), 1); if (a.r !== true || JSON.stringify(a) !== JSON.stringify(c2) || !(a.createRadialGradient > 0) || a.fillText) odd.push(`${id}/${lv} 실수 ${i}`); });
    if (P(Object.assign({ step: 7, bad: 9 }, base)).r !== true) odd.push(id + ' 없는 번호');
    const m0 = made.length, gh = P(Object.assign({ ghost: true }, base), 0), m1 = made.length, gh2 = P(Object.assign({ ghost: true }, base), 0.5);
    if (gh.r !== true || (m1 - m0 !== 3 && m1 - m0 !== 0) || made.length !== m1 || gh.drawImage !== (mk.drawImage || 0) + 1 || gh2.r !== true) odd.push(`${id}/${lv}/${g} 윤곽 ${m1 - m0}`);
  }
  ok(!odd.length, '번호 점은 숫자 하나, 실수 자세는 t와 무관하고 붉은 자리를 칠함, 표시(빛)는 live에서만, 윤곽은 한 번 만들어 두고 붙임' + (odd.length ? ' ✗ ' + odd.slice(0, 8).join(' | ') : ''));
  // 소품: 아는 종류만, 꿇은 무릎은 쿠션 위에
  const kinds = new Set(); for (const id of IDS) for (const lv of LVS) { const T = _.moveOf(id, lv, 'm'); if (T) for (const p of T.P.props || []) kinds.add(p[0]); }
  ok([...kinds].every(k => ['wall', 'cushion', 'band', 'stick'].includes(k)) && kinds.has('cushion') && kinds.has('wall') && kinds.has('band'), '소품은 벽·쿠션·밴드·막대: ' + [...kinds].join());
  { const M = _.moveOf('hipFlexor', 'easy', 'f'), J = _.solve(M, _.vecAt(M.keys, 0, new Array(_.NV)), false); ok(Math.abs(J.k[1] + M.R.B.leg[1] - (_.FLOOR - 3)) < 1e-6 && J.an2[1] > _.FLOOR - 4, '굴곡근 스트레치: 꿇은 무릎은 쿠션(두께 3) 위에, 앞발은 바닥에'); }
  { // 네 가지 소품을 모두 단 임시 동작(옆모습·앞모습)이 그려지고, 그리는 명령에 NaN이 없음
    const props = [['wall', { x: 62, side: -1 }], ['cushion', { at: 'an' }], ['band', { from: [62, 50], to: 'wr', hold: ['aN', 'aR'] }], ['stick', { a: 'wr', b: [134, 117], ext: [5, 0], club: 1, hold: ['aN'] }], ['stick', { a: 'wr', b: 'wr2' }]];
    _.POSES.__p = { A: { hip: [97.6, 66.4], aN: [296, 318], lN: { to: [97, 'ank'], foot: 0 } }, B: { aN: [300, 330] }, props };
    _.POSES.__q = { view: 'front', A: { hip: [100, 66.4], aR: [280, 300] }, B: { aR: [330, 20] }, props };
    let bad = 0; for (const id of ['__p', '__q']) for (const g of GS) for (const kind of ['live', 'thumb']) for (const side of [0, 1]) { const cv = fakeCanvas(300, 220); if (PA.paint(cv, { id, gender: g, kind, side, dark: !!side }, 0.5) !== true || cv.ctx.__calls.__nan) bad++; }
    ok(bad === 0, '소품 네 가지(벽·쿠션·밴드와 고리·막대/골프채)를 단 동작이 옆모습·앞모습 모두 그려짐');
    delete _.POSES.__p; delete _.POSES.__q; PA.free();
  }
  // 표시: 화살표 길(끝점이 틀 안), 힘 주는 부위는 mus에서, 무게가 클수록 진하게
  let mk = [];
  for (const [id, lv] of COMBOS) for (const g of GS) {
    const M = _.moveOf(id, lv, g), F = _.fitOf(M), J = _.solve(M, _.vecAt(M.keys, 1, new Array(_.NV)), false), ar = _.arrowsOf(M, false), gl = _.glows(M, J);
    if (ar.length > 2 || ar.some(a => a.pts.length < 2 || a.pts.some(p => !(p[0] >= F.x0 - 1 && p[0] <= F.x1 + 1 && p[1] >= F.y0 - 1)))) mk.push(`${id}/${lv}/${g} 화살표`);
    if (!gl.length || gl.length > 5 || gl.some(x => !(x.w >= 1 && x.w <= 3) || x.p.some(v => v !== v)) || Math.max(...gl.map(x => x.w)) !== Math.max(...Object.values(SC.EX[id].mus))) mk.push(`${id}/${lv}/${g} 빛 ${gl.length}`);
  }
  ok(!mk.length, '표시: 화살표는 2개까지이고 그림 안에, 힘 주는 부위의 빛은 mus의 무게대로(5개까지)' + (mk.length ? ' ✗ ' + mk.slice(0, 6).join(' | ') : ''));
}

// 7) 비율·안내 자료·캐시 비우기
{
  ok(IDS.every(id => PA.aspect(id, 'easy', 'thumb') === 200 / 130) && PA.aspect('nope', 'easy', 'thumb') === 200 / 130 && PA.aspect() === 200 / 130, 'thumb 비율은 언제나 200/130 (없는 운동도)');
  const asp = COMBOS.map(([id, lv]) => [id + '/' + lv, PA.aspect(id, lv, 'live')]);
  ok(asp.every(([, a]) => typeof a === 'number' && a >= 1.3 && a <= 2.3), 'live 비율은 1.3~2.3: ' + asp.map(([k, a]) => k + ' ' + a).join(', '));
  ok(PA.aspect('bridge', 'easy', 'live') > PA.aspect('hinge', 'easy', 'live') && PA.aspect('plank', 'easy', 'live') > 1.9, '누운·엎드린 동작은 가로로 길게(위쪽 빈 곳을 잘라 몸이 크게 보임), 선 동작은 세로로 넉넉히');
  // 몸이 그림에 꽉 차게: 맞춘 뒤 키(또는 몸길이)가 그림 폭·높이의 절반을 넘는다
  let small = [];
  for (const [id, lv] of COMBOS) for (const g of GS) { const M = _.moveOf(id, lv, g), a = PA.aspect(id, lv, 'live'), W = 390, H = W / a, V = _.viewOf(M, W, H, 'live'), F = _.fitOf(M), fill = Math.max((F.x1 - F.x0) * V.s / W, (_.FLOOR - F.y0 + F.d1) * V.s / H); if (fill < 0.7) small.push(`${id}/${lv}/${g} ${fill.toFixed(2)}`); }
  ok(!small.length, 'live 그림에서 동작 범위가 폭이나 높이의 70% 이상을 채움' + (small.length ? ' ✗ ' + small.join() : ''));
  const gd = PA.guide('bridge', 'easy'), g0 = PA.guide('nope'), g1 = PA.guide();
  ok([gd, g0, g1].every(x => x && Array.isArray(x.steps) && Array.isArray(x.bad)), 'guide는 언제나 { steps: [], bad: [] } 꼴 (없는 운동도 빈 목록)');
  ok(gd.steps.length <= 3 && gd.bad.length <= 2 && gd.steps.every(s => s.t >= 0 && s.t <= 1 && s.cue >= 0 && s.cue < SC.exAt('bridge', 'easy').cues.length), 'guide.steps는 3개까지, t는 0~1, cue는 그 운동 설명의 줄 번호');
  let threw = false; try { PA.free(); PA.free(); } catch (e) { threw = true; }
  const cv = fakeCanvas(390, 240);
  ok(!threw && PA.paint(cv, { id: 'bridge', kind: 'live', gender: 'f' }, 0.3) === true, 'free()로 캐시를 비운 뒤에도 그대로 그림');
}

console.log(fail ? `\n${fail}개 실패` : '\n모두 통과');
process.exit(fail ? 1 : 0);

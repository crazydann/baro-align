// 자세 그림 테스트: node tests/pose.test.js
// 브라우저 없이 돈다: data.js와 pose-art.js를 가짜 window에 올리고, 그리는 명령을 세기만 하는 가짜 캔버스로 그려 본다.
const vm = require('vm'), fs = require('fs'), path = require('path');
const D = path.join(__dirname, '..');
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) fail++; };

// 가짜 2D 문맥: 어떤 메서드를 불러도 받아 주고 횟수를 센다. 값을 넣는 것도 그냥 받는다
// __sig = 부른 차례와 숫자 인자로 만든 서명(같은 그림이면 같다: 자리만 다른 그림도 가려낸다), __log = 번호 점(arc)의 자리와 채우는 색의 차례, 옮긴 자리(translate), 둥근 네모(roundRect: 방의 매트 앞면)
function fakeCtx() {
  const calls = {}, grad = { addColorStop() {} }, log = { arc: [], fs: [], alpha: [], tr: [], rr: [] }; let sig = 7;
  const c = new Proxy({}, {
    get(t, k) {
      if (k === '__calls') return calls; if (k === '__log') return log; if (k === '__sig') return sig;
      if (k in t) return t[k];
      if (typeof k !== 'string') return undefined;
      return (...a) => {
        calls[k] = (calls[k] || 0) + 1; sig = (sig * 33 + k.length * 7 + k.charCodeAt(0)) | 0; if (k === 'setTransform' && a[0] < 0) calls.__flip = (calls.__flip || 0) + 1;
        for (const x of a) if (typeof x === 'number') { if (x !== x) calls.__nan = (calls.__nan || 0) + 1; else sig = (sig * 31 + Math.round(x * 64)) | 0; }
        if (k === 'arc') log.arc.push(a.slice(0, 3)); if (k === 'translate') log.tr.push(a.slice(0, 2)); if (k === 'roundRect') log.rr.push(a.slice(0, 4)); if (k === 'stroke' || k === 'fill') log.alpha.push(t.globalAlpha == null ? 1 : t.globalAlpha);
        return k.startsWith('create') ? grad : undefined;
      };
    },
    set(t, k, v) { t[k] = v; if (k === 'fillStyle' && typeof v === 'string') log.fs.push(v); return true; }
  });
  return c;
}
function fakeCanvas(w, h) { const c = fakeCtx(); return { clientWidth: w, clientHeight: h, width: 0, height: 0, getContext: () => c, ctx: c }; }
// CSS 크기를 주지 않은 캔버스: 보이는 크기가 안쪽 크기를 따라간다
function looseCanvas(w, h) { const c = fakeCtx(); return { width: w, height: h, get clientWidth() { return this.width; }, get clientHeight() { return this.height; }, getContext: () => c, ctx: c }; }
const made = [];
const win = { devicePixelRatio: 3 };
const box = { window: win, document: { createElement: () => { const cv = fakeCanvas(0, 0); made.push(cv); return cv; } }, console, Math, Object, Array, Number, JSON, Map, WeakMap, parseInt, parseFloat };
vm.createContext(box);
vm.runInContext(fs.readFileSync(path.join(D, 'data.js'), 'utf8'), box, { filename: 'data.js' });
const winKeys = Object.keys(win).sort().join(), boxKeys = Object.keys(box).sort().join();
vm.runInContext(fs.readFileSync(path.join(D, 'pose-art.js'), 'utf8'), box, { filename: 'pose-art.js' });
const PA = win.PoseArt, SC = win.SC, _ = PA && PA._;
// guide가 throw하면 시험이 거기서 멈추지 않고 FAIL 한 줄로 남게 감싸 둔다
let guideThrew = 0; { const g0 = PA.guide; PA.guide = (...a) => { try { return g0(...a); } catch (e) { guideThrew++; return { steps: [], bad: [] }; } }; }

// 1) 약속한 모양
ok(PA && PA.v === 1, 'PoseArt.v === 1');
ok(Object.keys(PA).sort().join() === 'aspect,free,guide,has,paint,v', '밖에서 쓰는 것은 v·has·aspect·paint·guide·free 여섯 가지: ' + Object.keys(PA).join());
ok(['has', 'aspect', 'paint', 'guide', 'free'].every(k => typeof PA[k] === 'function'), '다섯 가지는 함수');
ok(_ && _.POSES && typeof _.solve === 'function', '시험용 들여다보기(_)는 열거되지 않는 칸에');
ok(Object.keys(win).sort().join() === (winKeys ? winKeys + ',' : '') .split(',').filter(Boolean).concat('PoseArt').sort().join() && Object.keys(box).sort().join() === boxKeys, '파일을 실은 뒤 window에 늘어난 것은 PoseArt 하나뿐: ' + Object.keys(win).join());
{ // 옛 브라우저용 roundRect 채움: 없을 때만 넣고, 이미 있으면 건드리지 않는다
  const load = proto => { const w = { devicePixelRatio: 1, CanvasRenderingContext2D: function () {} }; Object.assign(w.CanvasRenderingContext2D.prototype, proto); const b = { window: w, document: {}, console, Math, Object, Array, Number, JSON, Map, WeakMap, parseInt, parseFloat }; vm.createContext(b); vm.runInContext(fs.readFileSync(path.join(D, 'pose-art.js'), 'utf8'), b, { filename: 'pose-art.js' }); return w.CanvasRenderingContext2D.prototype.roundRect; };
  const mine = function () {}; ok(load({ roundRect: mine }) === mine && typeof load({}) === 'function', 'roundRect는 없을 때만 채워 넣음(있는 것은 덮어쓰지 않음)');
}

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
// 2-1) 빠진 것이 없는가: 쉬는(retired) 운동이 아닌 data.js의 모든 운동 × 모든 난이도(이름이 바뀌는 변형 포함)에 자세와 단계 3개가 있음
{
  const LIVE = Object.keys(SC.EX).filter(id => !SC.EX[id].retired), miss = [], steps = [], vars = [];
  for (const id of LIVE) for (const lv of LVS) {
    const x = SC.exAt(id, lv), G = PA.guide(id, lv), tag = id + '/' + lv + (x.variant ? '(' + x.name + ')' : '');
    if (x.variant) { vars.push(tag); if (!(_.POSES[id] && _.POSES[id][lv])) miss.push(tag + ' 변형 칸'); }
    if (PA.has(id, lv) !== true) miss.push(tag);
    if (!(G && Array.isArray(G.steps) && G.steps.length === 3 && Array.isArray(G.bad))) steps.push(tag);
    else if (!G.steps.every(s => s.t >= 0 && s.t <= 1 && Number.isInteger(s.cue) && s.cue >= 0 && s.cue < x.cues.length)) steps.push(tag + ' 단계의 t·cue');
  }
  ok(LIVE.length >= 28 && !miss.length, `쉬지 않는 운동 ${LIVE.length}가지 × 난이도 ${LVS.length}가지 모두 has === true (변형 ${vars.length}가지는 그 난이도 칸이 따로 있음)` + (miss.length ? ' ✗ ' + miss.join() : ''));
  ok(!steps.length, '모든 운동·모든 변형의 guide().steps가 3개이고, 단계마다 t(0…1)와 그 난이도 설명의 줄 번호(cue)가 맞음' + (steps.length ? ' ✗ ' + steps.join() : ''));
  ok(Object.keys(SC.EX).filter(id => SC.EX[id].retired).every(id => LVS.every(lv => PA.has(id, lv) === false && PA.guide(id, lv).steps.length === 0)), '쉬는 운동은 자세가 없고 has가 false(앱이 막대 그림으로 돌아감)');
}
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
      const still = ['hip', 'w', 'r', 'c', 'hd'].every(k => dist(a[k], b[k]) < 1e-6), s0 = at('deadbug', 'easy', g, 0, true).J;
      // 홀수 번: 가까운 팔이 머리 위로·먼 다리가 바닥 위로(반대쪽), 나머지 둘은 제 시작 자세 그대로. 반복이 넘어가는 순간(t = 0)은 짝수 번과 똑같은 그림이라 튀지 않는다
      const other = s.wr[0] < s.hd[0] - 8 && up(s, 'wr') > 3 && up(s, 'wr') < 16 && s.an2[0] - s.hip[0] > leg * 0.98 && up(s, 'an2') > 4 && up(s, 'an2') < 13 && dist(s.wr2, a.wr2) < 1e-6 && dist(s.an, a.an) < 1e-6 && _.PTS.every(k => dist(s0[k], a[k]) < 1e-9);
      const ar = [false, true].map(sw => _.arrowsOf(A.M, sw)); // 화살표 두 개(뻗는 팔·다리)가 홀수 번에도 바뀐 쪽을 따라감
      if (!(A.M.alt && start && end && still && other && ar[0].length === 2 && ar[1].length === 2)) bad.push(`deadbug/${g} 시작 ${start} 끝 ${end} 몸통 ${still} 반대쪽 ${other} 화살표 ${ar.map(x => x.length)}`);
      if (!(up(at('deadbug', 'easy', g, 1, false, 0).J, 'w') - up(b, 'w') > 2)) bad.push(`deadbug/${g} 실수 arch`);
    }
    { // 와이퍼(고관절 내회전): 발·골반은 제자리, 한쪽 무릎만 안쪽(반대쪽 발 쪽)으로 넘어감(roll). 두 발은 깊이로 넓게 디딤(가까운 발은 카메라 쪽, 먼 발은 반대쪽), 둘 다 바닥에
      // 진짜 자리(J.q)에서는 무릎이 낮아지고 몸의 가운데를 넘어 반대쪽으로 감. 3차원에서 돌리므로 뼈 길이는 그대로.
      // 그림(J)은 위에서 비스듬히 내려다본 것(skew)이라 두 발이 앞뒤로 뚜렷이 떨어져 있고(먼 발이 오른쪽 · 12 넘게 위), 넘어가는 무릎은 반대쪽 발을 향해 감
      // 좌우를 번갈아 한다(설명과 반복 안내가 '좌우 번갈아'): 짝수 번에는 가까운 무릎이 먼 발 쪽(화면 오른쪽)으로, 홀수 번에는 먼 무릎이 가까운 발 쪽(화면 아래)으로
      const A = at('hipIR', 'easy', g, 0), a = A.J, b = at('hipIR', 'easy', g, 1).J, q = b.q, h = k => _.FLOOR - a.q[k][1];
      const fixed = dist(a.q.an, b.q.an) < 1e-6 && dist(a.hip, b.hip) < 1e-6 && dist(a.k2, b.k2) < 1e-6 && dist(a.an2, b.an2) < 1e-6 && Math.abs(h('an') - R.h.ank) < 1e-6 && Math.abs(h('an2') - R.h.ank) < 1e-6 && a.q.an[2] - a.q.an2[2] > 20 * R.s;
      const real = q.k[1] - a.q.k[1] > 6 && a.q.k[2] > 3 && q.k[2] < -3 && a.q.k[2] - q.k[2] > 12 && b.roll.lN > 12 && !a.roll && [a.q, q].every(j => Math.abs(dist(j.hip, j.k) / L.th - 1) < 1e-9 && Math.abs(dist(j.k, j.an) / L.sh - 1) < 1e-9 && Math.abs(dist(j.hip, j.k2) / L.th - 1) < 1e-9);
      const drawn = !!A.M.st.skew && a.an2[0] - a.an[0] > 8 * R.s && a.an[1] - a.an2[1] > 12 * R.s && a.k[1] - a.k2[1] > 6 * R.s && b.k[0] - a.k[0] > 8 * R.s && b.k[0] > a.an[0] && b.k[0] - q.k[0] > 2 && b.k[1] < q.k[1];
      // 홀수 번: 가까운 다리는 그대로, 먼 무릎이 카메라 쪽(가까운 발 쪽)으로 넘어와 그림에서 12 넘게 내려옴. 넘어가는 순간(t = 0)의 그림은 짝수 번과 똑같아 튀지 않음
      const s0 = at('hipIR', 'easy', g, 0, true).J, s1 = at('hipIR', 'easy', g, 1, true).J;
      const other = _.PTS.every(k => dist(s0[k], a[k]) < 1e-9) && dist(s1.k, a.k) < 1e-9 && dist(s1.an, a.an) < 1e-9 && dist(s1.an2, a.an2) < 1e-9 && a.q.k2[2] < -3 && s1.q.k2[2] > 3 && s1.q.k2[1] - a.q.k2[1] > 6 && s1.k2[1] - a.k2[1] > 12 * R.s && Math.abs(dist(s1.q.hip, s1.q.k2) / L.th - 1) < 1e-9 && Math.abs(dist(s1.q.k2, s1.q.an2) / L.sh - 1) < 1e-9;
      if (!(A.M.alt && fixed && real && drawn && other && _.arrowsOf(A.M, false).length === 1 && _.arrowsOf(A.M, true).length === 1)) bad.push(`hipIR/${g} 제자리 ${fixed} 진짜 ${real} 그림 ${drawn} 홀수 번 ${other}`);
      // 실수 rotate: 골반이 무릎을 따라 돌아 엉덩이가 바닥에서 5 넘게 뜬다(작은 그림에서도 올바른 끝 자세와 구별되게)
      if (!(up(at('hipIR', 'easy', g, 1, false, 0).J, 'hip') - up(b, 'hip') > 5)) bad.push(`hipIR/${g} 실수 rotate: 골반이 뜨지 않음`);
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
    { // 내전근 락백: 가까운 다리를 옆(카메라 쪽)으로 곧게 뻗음(깊이 35 이상, 3차원으로 곧은 다리), 그 발은 바닥에서 제자리. 엉덩이가 뒤(12 이상)·아래(5 이상)로, 꿇은 먼 무릎과 짚은 손은 제자리, 등은 굽지 않음
      // 그림(J)에서는 깊이만큼 왼쪽·아래로 옮겨 그려서(skew) 뻗은 다리가 꿇은 다리 앞으로 길게 드러난다: 화면에서 다리 길이의 60% 넘게 보이고, 발은 꿇은 무릎보다 아래(매트의 가까운 쪽)에. 진짜 자리는 J.q
      const A = at('rockback', 'easy', g, 0), a = A.J, b = at('rockback', 'easy', g, 1).J; let slide = 0, low = 9, high = 0;
      for (let i = 0; i <= 10; i++) { const j = at('rockback', 'easy', g, i / 10).J; slide = Math.max(slide, dist(j.q.an, a.q.an)); low = Math.min(low, up(j.q, 'an')); high = Math.max(high, up(j.q, 'an')); }
      const deep = a.q.an[2] > 35 && Math.abs(dist(a.q.hip, a.q.an) / leg - 1) < 1e-6 && Math.abs(dist(b.q.hip, b.q.an) / leg - 1) < 1e-6 && A.M.st.skew && a.q !== a;
      const drawn = a.q.an[0] - a.an[0] > 8 && a.an[1] - a.q.an[1] > 8 && a.an[1] > a.k2[1] + 6 && flat(a.hip, a.an) > leg * 0.6 && flat(b.hip, b.an) > leg * 0.5 && _.fitOf(A.M).d1 > 10;
      const move = a.hip[0] - b.hip[0] > 12 && up(a, 'hip') - up(b, 'hip') > 5 && dist(a.k2, b.k2) < 1e-6 && Math.abs(up(a, 'k2') - R.h.knee) < 1e-6 && dist(a.wr, b.wr) < 1e-6 && Math.abs(bow(b) - bow(a)) < 1;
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
  ok(!bad.length, '네발·엎드린 동작의 시작·끝 자세가 설명과 맞음: 등 말기·가슴 열기 · 반대쪽 팔다리 뻗기 · 무릎만 띄우기와 손 떼기 · 골반 말기 · 팔만 들기 · 카메라 쪽으로 뻗어 드러난 다리와 엉덩이 뒤로 · 팔꿈치 돌리기 · 엎드려 접기' + (bad.length ? ' ✗ ' + bad.slice(0, 8).join(' | ') : ''));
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

// 5-4) 무릎 꿇거나 선 동작(옆모습): 설명(cues)의 시작·끝 자세와 맞는가
{
  const KS = ['hipFlexor', 'wgs', 'splitSquat', 'hinge', 'wallSit', 'sldl', 'wrist'];
  const at = (id, g, t, lv = 'easy', bad) => { const M = _.moveOf(id, lv, g, bad); return Object.assign(_.solve(M, _.vecAt(M.keys, t, new Array(_.NV)), false), { M }); };
  const bend = (a, b, c) => { const v = Math.atan2(a[1] - b[1], a[0] - b[0]) - Math.atan2(c[1] - b[1], c[0] - b[0]); return Math.abs(((v * 180 / Math.PI + 540) % 360) - 180); }; // 관절 b에서 잰 각도(펴면 180)
  const aim = (a, b) => Math.atan2(a[1] - b[1], b[0] - a[0]) * 180 / Math.PI, each = fn => GS.every(g => fn(g));
  ok(KS.every(id => LVS.every(lv => PA.has(id, lv) && PA.guide(id, lv).steps.length === 3 && PA.guide(id, lv).bad.length >= 1 && !_.moveOf(id, lv, 'm').st.front)), '무릎·선 동작 일곱 가지: 모든 난이도에 옆모습 자세, 단계 3개, 흔한 실수 1개 이상');
  ok(PA.guide('splitSquat').bad.map(b => b.key).join() === 'upright,arch' && PA.guide('wallSit').bad.map(b => b.key).join() === 'kneeFwd,arch' && PA.guide('sldl').bad.map(b => b.key).join() === 'round,squat' && PA.guide('wgs').bad.map(b => b.key).join() === 'backKnee,round' && PA.guide('wrist').bad[0].key === 'elbow' && PA.guide('hipFlexor').bad.map(b => b.key).join() === 'arch,upright', '실수 이름이 카메라 코치와 같음(splitSquat upright · sldl round · wgs backKnee · wrist elbow · hipFlexor upright). 벽 기대 앉기의 첫 실수는 새 이름 kneeFwd(발이 벽에 가까움)');
  // 스플릿 스쿼트: 두 발은 제자리, 골반이 수직으로 내려가 뒷무릎이 바닥 바로 위에서 멈춘다. 상체는 곧게, 앞 정강이는 수직
  ok(each(g => { const a = at('splitSquat', g, 0), b = at('splitSquat', g, 1), gap = _.FLOOR - b.k2[1] - b.M.R.B.leg[1];
    return dist(a.an, b.an) < 1e-6 && dist(a.an2, b.an2) < 1e-6 && b.hip[1] - a.hip[1] > 10 && Math.abs(b.hip[0] - a.hip[0]) < 0.5 && gap > 1 && gap < 6 && Math.abs(b.c[0] - b.hip[0]) < 3 && Math.abs(b.k[0] - b.an[0]) < 2 && b.an[0] - b.an2[0] > 40; }),
  '스플릿 스쿼트: 발은 제자리, 골반이 10 이상 수직으로 내려가고 뒷무릎은 바닥에서 1~6 위, 상체는 곧게, 앞 정강이는 수직');
  // 벽 기대 앉기: 벽은 등 뒤, 골반이 벽을 따라 내려간다. 어떤 관절도 벽 안으로 들어가지 않는다.
  //   이지·보통은 설명대로 '처음엔 높게': 무릎 104~118도(카메라 코치가 앉았다고 보는 140도 아래), 허벅지가 앞으로 비스듬히 내려간다(무릎이 골반보다 5 넘게 낮다)
  //   하드는 요령대로 허벅지가 바닥과 나란할 때까지: 무릎 82~100도, 정강이는 수직. 이름이 같은 동작이라(변형이 아님) 표의 hard 칸에 own을 적어 덮어쓴다
  ok(each(g => ['easy', 'normal', 'hard'].every(lv => { const a = at('wallSit', g, 0, lv), b = at('wallSit', g, 1, lv), w = b.wall, k = bend(b.hip, b.k, b.an), M = b.M, deep = lv === 'hard';
    return (M.P.props || []).some(p => p[0] === 'wall' && p[1].side === -1) && w && w[1] === -1 && Math.abs(a.hip[0] - b.hip[0]) < 1e-6 && M.lv === (deep ? 'hard' : 'easy')
      && (deep ? b.hip[1] - a.hip[1] > 12 && k > 82 && k < 100 && Math.abs(b.k[0] - b.an[0]) < 2 && Math.abs(b.k[1] - b.hip[1]) < 3 : b.hip[1] - a.hip[1] > 7 && k > 104 && k < 118 && b.k[1] - b.hip[1] > 5 && b.k[0] <= b.an[0] + 0.5)
      && [a, b].every(j => ['hip', 'w', 'r', 'c', 'hd', 'e', 'wr'].every(q => j[q][0] > w[0] + 1) && Math.abs(j.hip[0] - M.R.B.pv[1] - w[0]) < 1.5 && Math.abs(j.hd[0] - 8.3 - w[0]) < 1.2); })),
  '벽 기대 앉기: 벽이 등 뒤에 있고 골반이 벽을 따라 내려감. 이지·보통은 높게(무릎 104~118도), 하드는 허벅지 수평(무릎 82~100도 · 정강이 수직). 엉덩이와 뒤통수가 벽에 닿음(벽을 뚫지 않음)');
  ok(SC.exAt('wallSit', 'hard').variant === false && /수평/.test(SC.exAt('wallSit', 'hard').reps) && _.POSES.wallSit.hard.own === 1 && !PA.guide('wallSit', 'hard').bad.some(b => /덜 앉|더 내려/.test(b.text)), '벽 기대 앉기 하드: 변형 동작은 아니지만(이름이 같음) 그림은 그 난이도의 깊이로');
  // 설명이 '처음엔 높게, 익숙해지면 90도 가까이'로 바뀐 뒤로 '덜 앉은 것'은 실수 그림에 두지 않는다. 첫 실수는 발이 벽에 가까워 무릎이 발끝 쪽으로 나간 것
  ok(each(g => ['easy', 'hard'].every(lv => { const b = at('wallSit', g, 1, lv, 0), c = at('wallSit', g, 1, lv); return Math.abs(b.hip[1] - c.hip[1]) < 1e-6 && c.an[0] - b.an[0] > 8 && b.k[0] - b.an[0] > 6 && c.k[0] - c.an[0] < 2 && b.k[0] > b.wall[0] + 1; })),
    '벽 기대 앉기의 흔한 실수(kneeFwd): 앉은 높이는 그대로, 발이 벽 쪽으로 8 넘게 다가와 무릎이 발목보다 6 넘게 앞에 있음(올바른 자세는 무릎이 발목을 넘지 않음)');
  // 한발 힙힌지: 디딘 발은 제자리, 든 발이 뒤로 올라가고 상체와 뒷다리가 한 줄
  ok(each(g => { const a = at('sldl', g, 0), b = at('sldl', g, 1), line = Math.abs(((aim(b.an2, b.hip) - aim(b.hip, b.c) + 540) % 360) - 180);
    return dist(a.an, b.an) < 1e-6 && a.an2[1] - b.an2[1] > 15 && line < 10 && bend(b.hip, b.k2, b.an2) > 170 && bend(b.hip, b.k, b.an) > 150 && aim(b.hip, b.c) < 40 && a.hip[0] - b.hip[0] > 3; }),
  '한발 힙힌지: 디딘 발은 제자리(무릎은 살짝만), 든 발이 15 이상 올라가고 상체와 뒷다리가 한 줄(10도 안), 엉덩이는 뒤로');
  // 월드 그레이티스트: 뒷무릎은 편 채, 먼 손은 바닥에 그대로, 가까운 팔이 카메라 쪽으로 돌아(가운데에서 짧아 보임) 하늘로
  ok(each(g => { const a = at('wgs', g, 0), m = at('wgs', g, 0.5), b = at('wgs', g, 1), L = b.M.R.L, arm = L.ua + L.fa;
    return [a, m, b].every(j => bend(j.hip, j.k2, j.an2) > 165 && dist(j.wr2, a.wr2) < 1e-6 && dist(j.an, a.an) < 1e-6 && dist(j.an2, a.an2) < 1e-6) && Math.abs(_.FLOOR - a.wr[1] - b.M.R.h.wrist) < 0.6 && Math.abs(_.FLOOR - a.wr2[1] - b.M.R.h.wrist) < 1e-6
      && Math.hypot(m.q.wr[0] - m.q.s[0], m.q.wr[1] - m.q.s[1]) < arm * 0.2 && Math.hypot(m.wr[0] - m.s[0], m.wr[1] - m.s[1]) < arm * 0.4 && m.wr[0] < m.q.wr[0] - 3 && m.wr[1] > m.q.wr[1] + 4 && m.q.e[2] > L.ua * 0.9 && Math.abs(dist(m.q.s, m.q.e) - L.ua) < 1e-6 && Math.abs(dist(m.q.e, m.q.wr) - L.fa) < 1e-6 && b.q === b && b.s[1] - b.wr[1] > arm * 0.95 && b.wr[1] < b.hd[1] - 12 && a.hip[1] > a.k[1] && Math.abs(a.k[0] - a.an[0]) < 2; }),
  '월드 그레이티스트: 뒷무릎을 편 깊은 런지, 먼 손·두 발은 제자리, 가까운 팔은 가운데에서 카메라 쪽을 향해 짧아 보이다가(3차원 길이는 그대로, 그림에서는 손이 어깨 왼쪽·아래로 비껴 보임) 머리 위로 곧게');
  ok(each(g => bend(at('wgs', g, 1, 'easy', 0).hip, at('wgs', g, 1, 'easy', 0).k2, at('wgs', g, 1, 'easy', 0).an2) < 130), '월드 그레이티스트의 흔한 실수(backKnee): 뒷무릎이 굽어 있음');
  // 손목 스트레치: 뻗은 팔은 팔꿈치를 편 채 제자리, 손끝이 몸 쪽으로 젖혀지고, 반대 손이 그 손가락까지 올라온다
  ok(each(g => { const a = at('wrist', g, 0), b = at('wrist', g, 1), tip = [b.wr[0] + Math.cos(b.hN * Math.PI / 180) * 6, b.wr[1] - Math.sin(b.hN * Math.PI / 180) * 6];
    return dist(a.wr, b.wr) < 1e-6 && bend(b.s, b.e, b.wr) > 175 && Math.abs(b.wr[1] - b.s[1]) < 5 && b.wr[0] - b.s[0] > 28 * b.M.R.s && b.hN - a.hN > 25 && a.hN > 45 && b.hN < 125 && dist(b.wr2, tip) < 7 && a.wr2[1] - b.wr2[1] > 25 && b.flatN === 1; }),
  '손목 스트레치: 앞으로 뻗은 팔(팔꿈치 175도 이상)은 제자리, 손끝이 25도 이상 몸 쪽으로 젖혀지고 반대 손이 손가락까지 올라옴');
  ok(each(g => bend(at('wrist', g, 1, 'easy', 0).s, at('wrist', g, 1, 'easy', 0).e, at('wrist', g, 1, 'easy', 0).wr) < 140), '손목 스트레치의 흔한 실수(elbow): 팔꿈치가 굽어 있음');
  // 굴곡근 스트레치: 가운데(0.5)까지 골반을 말고(허리띠가 12도 이상 돈다) 앞으로 밀며, 그 뒤 꿇은 쪽 팔을 위로
  ok(each(g => { const a = at('hipFlexor', g, 0), m = at('hipFlexor', g, 0.5), b = at('hipFlexor', g, 1);
    return aim(m.hip, m.w) - aim(a.hip, a.w) > 12 && m.hip[0] - a.hip[0] > 3 && dist(a.k, b.k) < 1e-6 && dist(a.an2, b.an2) < 1e-6 && m.wr[1] > m.s[1] + 20 && b.wr[1] < b.hd[1] - 10 && Math.abs(a.k2[0] - a.an2[0]) < 3; }),
  '굴곡근 스트레치: 꿇은 무릎·앞발은 제자리, 가운데까지 골반이 12도 이상 말리며 앞으로, 그 뒤 팔이 머리 위로. 시작 자세의 앞 정강이는 수직');
  // 힙힌지: 발은 제자리, 엉덩이가 뒤로, 등은 곧게(허리·등 마디가 8도 안에서 한 줄), 무릎은 살짝만. 하드는 손이 머리 뒤에
  ok(each(g => ['easy', 'hard'].every(lv => { const a = at('hinge', g, 0, lv), b = at('hinge', g, 1, lv);
    return dist(a.an, b.an) < 1e-6 && a.hip[0] - b.hip[0] > 5 && Math.abs(aim(b.w, b.r) - aim(b.r, b.c)) < 8 && aim(b.hip, b.c) < 45 && bend(b.hip, b.k, b.an) > 150 && (lv === 'easy' || (dist(a.wr, a.hd) < 9 && dist(b.wr, b.hd) < 9 && a.wr[0] < a.hd[0])); })),
  '힙힌지: 발은 제자리, 엉덩이가 5 이상 뒤로, 등은 곧게 45도 아래로 숙이고 무릎은 150도 이상. 하드는 손이 머리 뒤에 머문다');
}

// 5-5) 앞·뒷모습, 옆으로 누운 동작, 앉은 동작: 설명(cues)의 시작·끝 자세와 맞는가 (관절 자리는 눕히기·돌리기 전의 몸 좌표 J.q로 잰다: [x, y, 카메라 쪽 거리])
{
  const FS = ['sidePlank', 'pallof', 'singleLeg', 'openBook', 'hip9090', 'address', 'sideAbd'];
  const at = (id, g, t, lv = 'easy', bad) => { const M = _.moveOf(id, lv, g, bad); return Object.assign(_.solve(M, _.vecAt(M.keys, t, new Array(_.NV)), false), { M }); };
  const each = fn => GS.every(g => fn(g)), H = (J, k) => _.FLOOR - J.q[k][1], arm = J => J.M.R.L.ua + J.M.R.L.fa, leg = J => J.M.R.L.th + J.M.R.L.sh;
  ok(FS.every(id => LVS.every(lv => PA.has(id, lv) && PA.guide(id, lv).steps.length === 3 && PA.guide(id, lv).bad.length >= 1 && _.moveOf(id, lv, 'm').st.front)), '앞·뒤·옆누운·앉은 동작 일곱 가지: 모든 난이도에 자세(앞·뒷모습 뼈대), 단계 3개, 흔한 실수 1개 이상');
  const keys = (id, lv) => PA.guide(id, lv).bad.map(b => b.key).join();
  ok(keys('sidePlank', 'easy') === 'hipUp,rotate' && keys('sidePlank', 'hard') === 'hipUp,legHigh' && keys('openBook', 'easy') === 'rollBack' && keys('address', 'easy') === 'sway,head' && keys('hip9090', 'hard') === 'upright' && keys('singleLeg', 'hard') === 'drop,lean' && keys('sideAbd', 'easy') === 'rollBack,legHigh' && keys('pallof', 'hard') === 'rotate,level',
    '흔한 실수 이름: 사이드 플랭크 hipUp·rotate(하드 hipUp·legHigh), 오픈북 rollBack, 어드레스 회전 sway·head, 90/90 upright, 한발 밸런스 drop·lean, 다리 들기 rollBack·legHigh, 팔로프 rotate·level');
  // 사이드 플랭크: 팔꿈치는 제자리이고 어깨가 바로 그 위. 시작은 골반이 바닥, 가운데(0.55)에 골반이 올라 머리-골반-발이 한 줄, 끝에 위 팔이 천장으로. 두 발은 바닥에 포갠 채
  ok(each(g => { const a = at('sidePlank', g, 0), m = at('sidePlank', g, 0.55), b = at('sidePlank', g, 1), h = a.M.R.h;
    const dev = J => { const c = J.q.c, q = [(J.q.an[0] + J.q.an2[0]) / 2, (J.q.an[1] + J.q.an2[1]) / 2], p = J.q.hip, t = ((p[0] - c[0]) * (q[0] - c[0]) + (p[1] - c[1]) * (q[1] - c[1])) / ((q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2); return Math.hypot(p[0] - c[0] - (q[0] - c[0]) * t, p[1] - c[1] - (q[1] - c[1]) * t); }; // 목 밑–두 발목의 가운데를 이은 줄에서 골반 가운데가 벗어난 만큼
    return [a, m, b].every(J => dist(J.q.e2, a.q.e2) < 1e-6 && Math.abs(J.q.s2[0] - J.q.e2[0]) < 1e-6 && Math.abs(H(J, 'e2') - h.elbow) < 1e-6 && Math.abs(H(J, 'an2') - h.ank) < 0.3 && H(J, 'an') - H(J, 'an2') > 5 && dist(J.q.h2, J.q.an2) > leg(J) * 0.98)
      && Math.abs(H(a, 'h2') - h.thigh) < 1 && H(m, 'hip') - H(a, 'hip') > 8 && dev(a) > 5 && dev(m) < 1.5 && dev(b) < 1.5 && Math.abs(a.q.an2[0] - b.q.an2[0]) < 4
      && m.q.wr[1] > m.q.s[1] + 5 && b.q.s[1] - b.q.wr[1] > arm(b) * 0.98 && Math.abs(b.q.wr[0] - b.q.s[0]) < 1; }),
  '사이드 플랭크: 팔꿈치는 제자리·어깨 바로 아래, 시작은 골반이 바닥(1 안), 가운데까지 골반이 8 이상 올라 목 밑-골반-발 한 줄(1.5 안), 끝에 위 팔이 수직으로. 포갠 발은 바닥에');
  ok(each(g => { const a = at('sidePlank', g, 0, 'hard'), b = at('sidePlank', g, 1, 'hard'), e = at('sidePlank', g, 1);
    return dist(a.q.hip, e.q.hip) < 1e-6 && dist(a.q.wr, e.q.wr) < 1e-6 && dist(a.q.hip, b.q.hip) < 1e-6 && dist(a.q.an2, b.q.an2) < 1e-6 && a.q.an[1] - b.q.an[1] > 15 && Math.abs(b.q.an[1] - b.q.h1[1]) < 3 && dist(b.q.h1, b.q.an) > leg(b) * 0.97; }),
  '사이드 플랭크 다리 들기: 기본의 끝 자세에서 시작, 몸통과 아랫다리는 그대로, 윗발이 15 이상 올라 골반 높이(3 안)에서 멈춤(다리는 편 채)');
  ok(each(g => H(at('sidePlank', g, 1, 'easy', 0), 'hip') < H(at('sidePlank', g, 1), 'hip') - 4 && at('sidePlank', g, 1, 'hard', 1).q.an[1] < at('sidePlank', g, 1, 'hard').q.an[1] - 10), '사이드 플랭크의 흔한 실수: hipUp은 골반이 4 이상 낮고, legHigh는 윗발이 10 이상 더 높음');
  // 오픈북: 골반·무릎·아래 팔은 그대로. 위 팔이 앞(카메라 쪽 바닥) → 천장 → 등 뒤 바닥 쪽으로 넘어가고, 가슴이 열리며(어깨선이 60도 이상 돈다) 고개가 손을 따라간다
  ok(each(g => { const a = at('openBook', g, 0), m = at('openBook', g, 0.5), b = at('openBook', g, 1), h = a.M.R.h, L = a.M.R.L;
    return dist(a.q.h2, b.q.h2) < 1e-6 && Math.abs(H(a, 'h2') - h.thigh) < 1e-6 && dist(a.q.k, b.q.k) < 1 && dist(a.q.k2, b.q.k2) < 1e-6 && dist(a.q.wr2, b.q.wr2) < 4 && H(b, 'wr2') < 3
      && a.q.k[2] > 18 && a.q.k2[2] > 18 && Math.abs(dist(a.q.h1, a.q.an) - Math.SQRT2 * L.th) < 2.5 && Math.abs(dist(a.q.h2, a.q.an2) - Math.SQRT2 * L.th) < 2.5 && a.q.k2[1] - a.q.k[1] < 2 * h.fknee + 0.5
      && a.q.wr[2] > 20 && H(a, 'wr') < 8 && dist(a.q.wr, a.q.wr2) < 7 && H(m, 'wr') > H(m, 's') + arm(m) * 0.85 && b.q.wr[2] < -40 && H(b, 'wr') < 9 && b.q.s[2] < -12 && Math.abs(b.q.s2[2]) < 2.5 && H(b, 's2') > 2
      && a.face[0] === 0 && b.face[0] > 0.6 && [a, m, b].every(J => Math.abs(dist(J.q.s, J.q.wr) - arm(J)) < 1e-6); }),
  '오픈북: 골반·무릎(90도로 포갬)·아래 손은 그대로, 위 손이 앞 바닥(카메라 쪽 20 이상) → 어깨 위 → 등 뒤 바닥 쪽(-40 아래)으로 넘어감. 위 어깨는 뒤로, 아래 어깨는 제자리, 고개는 손 쪽으로');
  ok(each(g => { const x = at('openBook', g, 1, 'easy', 0), b = at('openBook', g, 1); return x.q.k[1] < b.q.k[1] - 5 && Math.abs(x.q.h1[2] - x.q.h2[2]) > 6; }), '오픈북의 흔한 실수(rollBack): 위 무릎이 5 이상 들리고 골반이 따라 돌아감');
  // 어드레스 회전: 골반 가운데·머리·두 발은 제자리, 어깨선이 돌아 화면에서 폭이 1/4 아래로. 채는 아래 → 왼쪽 → 위 → 오른쪽 위로 한 방향으로 돈다(두 손목을 잇는 선), 두 손은 내내 붙어 있다
  ok(each(g => { const fr = []; for (let i = 0; i <= 20; i++) fr.push(at('address', g, i / 20)); const a = fr[0], b = fr[20];
    const club = J => Math.atan2(-(J.wr2[1] - J.wr[1]), J.wr2[0] - J.wr[0]) * 180 / Math.PI; let turn = 0, back = 0, prev = club(a);
    for (const J of fr.slice(1)) { const d = ((club(J) - prev + 540) % 360) - 180; if (d > 0.5) back++; turn += d; prev = club(J); }
    return fr.every(J => dist(J.q.hip, a.q.hip) < 1e-6 && dist(J.hd, a.hd) < 1e-6 && dist(J.q.an, a.q.an) < 1e-6 && dist(J.q.an2, a.q.an2) < 1e-6 && dist(J.q.wr, J.q.wr2) > 2.4 && dist(J.q.wr, J.q.wr2) < 4.6)
      && a.q.c[2] > 10 && a.q.k[2] > 4 && a.q.k2[2] > 4 && a.face[1] > 0.4 && Math.abs(club(a) + 90) < 12 && a.wr[1] > a.hip[1] && Math.abs(a.wr[0] - a.hip[0]) < 5
      && back === 0 && turn < -200 && turn > -230 && club(b) > 35 && club(b) < 75 && b.wr[1] < b.hd[1] && b.wr[0] < b.hd[0] - 10
      && Math.abs(b.s[0] - b.s2[0]) < Math.abs(a.s[0] - a.s2[0]) * 0.25 && b.q.s[2] > b.q.s2[2] + 15 && Math.abs(b.q.h1[2] - b.q.h2[2]) > 5 && dist(b.q.s, b.q.wr) > arm(b) * 0.9; }),
  '어드레스 회전: 골반 가운데·머리·두 발은 제자리, 어깨선이 돌아 폭이 1/4 아래로(왼어깨가 카메라 쪽), 채는 아래에서 시계 방향으로만 200도 넘게 돌아 오른쪽 위로, 왼팔은 거의 편 채 손이 머리보다 높이');
  { const M = _.moveOf('address', 'easy', 'm'), st = (M.P.props || []).find(p => p[0] === 'stick'), F = _.fitOf(M), a = at('address', 'm', 0), u = [a.wr2[0] - a.wr[0], a.wr2[1] - a.wr[1]], l = Math.hypot(u[0], u[1]), tip = [a.wr2[0] + u[0] / l * st[1].ext[1], a.wr2[1] + u[1] / l * st[1].ext[1]];
    ok(st && st[1].club === 1 && st[1].a === 'wr' && st[1].b === 'wr2' && tip[1] > _.FLOOR && tip[1] < _.FLOOR + 6 && Math.abs(tip[0] - 100) < 6 && F.y0 < 2 && F.x0 < 50 && F.d1 > tip[1] - _.FLOOR, '어드레스 회전: 골프채(stick)를 두 손으로 쥐고, 시작 자세에서 헤드가 두 발 사이 앞 바닥에. 휘두르는 채의 끝까지 그림 범위에 들어감'); }
  ok(each(g => { const b = at('address', g, 1), s = at('address', g, 1, 'easy', 0), h = at('address', g, 1, 'easy', 1); return b.q.hip[0] - s.q.hip[0] > 6 && dist(s.q.an, b.q.an) < 1e-6 && Math.hypot(h.hd[0] - b.hd[0], h.hd[1] - b.hd[1]) > 5 && dist(h.q.hip, b.q.hip) < 1e-6; }), '어드레스 회전의 흔한 실수: sway는 골반이 6 이상 옆으로(발은 제자리), head는 머리가 5 이상 움직임(골반은 제자리)');
  // 한발 밸런스: 든 무릎이 앞으로(카메라 반대쪽) 올라간다. 하드는 선 발을 그대로 둔 채 든 발을 앞 → 옆 → 뒤로, 바닥에 닿지 않게
  ok(each(g => { const b = at('singleLeg', g, 1), s = b.M.R.s; return b.q.k[2] < -18 * s && b.q.an[1] < b.q.an2[1] - 12 * s && Math.abs(b.q.h1[1] - b.q.h2[1]) < 1e-6; }), '한발 밸런스: 든 무릎이 앞으로 18 이상, 발은 12 이상 올라가고 골반선은 수평');
  ok(each(g => { const a = at('singleLeg', g, 0, 'hard'), f = at('singleLeg', g, 0.42, 'hard'), b = at('singleLeg', g, 1, 'hard'), s = a.M.R.s, h = a.M.R.h.ank, up = J => J.an2[1] - J.an[1]; let low = 99, scr = 99; // up = 화면에서 든 발목이 선 발목보다 높은 만큼
    for (let i = 0; i <= 20; i++) { const J = at('singleLeg', g, i / 20, 'hard'); low = Math.min(low, H(J, 'an') - h); scr = Math.min(scr, up(J)); if (dist(J.q.an2, a.q.an2) > 1e-6 || Math.abs(J.q.h1[1] - J.q.h2[1]) > 1e-6) return false; }
    return [f, b].every(J => dist(J.q.h1, J.q.an) > leg(J) * 0.97) && dist(a.q.an, at('singleLeg', g, 1).q.an) < 1e-6 && low > 8.5 * s && f.q.an[2] < -15 * s && Math.abs(f.q.an[0] - f.q.h1[0]) < 6
      && scr > 12 * s && up(at('singleLeg', g, 0.8, 'hard')) - up(b) < 2.5 * s // 화면에서도 내내 떠 있고, 끝에 가서 바닥 높이로 내려앉지 않는다
      && b.q.an[0] - b.q.h1[0] > 18 * s && Math.abs(b.an[2] - b.h1[2]) < 5 && -b.q.an[2] < (b.q.an[0] - b.q.h1[0]) * 0.7 // 끝 자세의 다리는 화면과 나란하고(돌려 세운 몸에서 잰 깊이), 몸으로는 옆에서 35도 안쪽 앞
      && b.an[0] - b.an2[0] > 25 * s && f.an[1] < f.an2[1] - 6 && Math.abs(b.q.an[0] - SC.exAt('singleLeg', 'hard').B.F1[0]) < 6 && Math.abs(b.q.an[1] - SC.exAt('singleLeg', 'hard').B.F1[1]) < 6; }),
  '한발 밸런스 발 뻗기: 기본의 끝 자세에서 시작, 선 발은 제자리·골반선 수평, 든 발이 앞(-15) → 옆(18)으로 편 채 움직이고 내내 바닥에서 8.5 넘게 떠 있음(닿지 않게). 화면에서도 내내 선 발보다 12 넘게 높고 마지막 1/5 동안 2.5 넘게 내려가지 않음(끝 자세가 바닥을 디딘 발로 보이지 않게). 끝 자세의 다리는 화면과 나란한 옆(몸으로는 옆에서 35도 안쪽 앞), data.js의 B와 6 안');
  { // 실수 자세(하드)도 든 발이 화면에서 선 발보다 뚜렷이 높다
    ok(each(g => [0, 1].every(i => { const x = at('singleLeg', g, 1, 'hard', i); return x.an2[1] - x.an[1] > 9 * x.M.R.s && H(x, 'an') - x.M.R.h.ank > 8.5 * x.M.R.s; })), '한발 밸런스 발 뻗기의 흔한 실수 자세 둘: 든 발이 화면에서 선 발보다 9 넘게 높음(바닥을 디딘 것처럼 보이지 않음)');
  }
  // 팔로프: 끝 자세에서 두 팔이 곧게 펴짐 / 90/90 하드: 손이 가슴 앞에 모여 바닥에서 떨어져 있음
  ok(each(g => ['easy', 'hard'].every(lv => { const a = at('pallof', g, 0, lv), b = at('pallof', g, 1, lv), band = (a.M.P.props || []).find(p => p[0] === 'band'), R = a.M.R, ring = [100 + (band[1].from[0] - 100) * R.s, _.FLOOR + (band[1].from[1] - _.FLOOR) * R.s];
    const hand = J => [(J.wr[0] + J.wr2[0]) / 2, (J.wr[1] + J.wr2[1]) / 2], h0 = hand(a), h1 = hand(b), ang = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI, cross = J => Math.abs(ang(ring, hand(J)) - ang(h0, h1)); // 화면에서 밴드(고리 → 손)와 미는 방향(손이 간 길)이 엇갈린 각도
    const frac = J => { const sy = (J.s[1] + J.s2[1]) / 2; return (hand(J)[1] - sy) / ((J.h1[1] + J.h2[1]) / 2 - sy); }; // 화면에서 손의 높이: 0 = 어깨선, 1 = 골반선
    return dist(b.q.s, b.q.wr) > arm(b) * 0.96 && dist(b.q.s2, b.q.wr2) > arm(b) * 0.96 && dist(a.q.s, a.q.wr) < arm(a) * 0.5 && dist(b.q.wr, b.q.wr2) < 6 && dist(a.q.wr, a.q.wr2) < 6
      && b.q.wr[2] - a.q.wr[2] > 20 * R.s && Math.abs(b.q.wr[1] - a.q.wr[1]) < 2 && Math.abs(b.q.wr[0] - a.q.wr[0]) < 1 // 진짜 움직임은 똑바로 앞으로(카메라 쪽)
      && h1[0] - h0[0] > 5 * R.s && h1[1] - h0[1] > 0 && h1[1] - h0[1] < (h1[0] - h0[0]) * 0.6 && frac(a) < 0.4 && frac(b) < 0.5 && hand(b)[1] < b.w[1] - 5 * R.s // 화면에서: 오른쪽으로 가되 31도 넘게 내려가지 않고, 끝에서도 가슴 높이(허리띠보다 5 넘게 위)
      && cross(a) > 18 && cross(b) > 18 && Math.abs(ang(ring, h0)) < 12 && Math.abs(ang(ring, h1)) < 12 && Math.abs(ring[1] - h0[1]) < 4 * R.s && Math.hypot(h1[0] - ring[0], h1[1] - ring[1]) > Math.hypot(h0[0] - ring[0], h0[1] - ring[1]) + 5; })),
  '팔로프: 가슴 앞에 모은 두 손(서로 6 안, 팔 길이의 절반 안)을 두 팔이 곧게 펴질 때까지(96% 이상) 똑바로 앞으로 민다. 화면에서 손은 끝까지 가슴 높이(어깨선~골반선의 절반 위, 허리띠보다 5 넘게 위)이고 31도 넘게 내려가지 않음. 밴드는 가슴 높이의 고리에서 가로(12도 안)로 오고 미는 방향과 18도 넘게 엇갈림, 밴드는 늘어남');
  { // '앞으로(카메라 쪽)'를 보여 주는 것들: 다가오며 커지는 주먹(near), 손목 자리에 겹쳐 그린 주먹, 손 밑 바닥의 그림자(drop), 굵어지는 화살표(grow), 주먹을 물들이지 않는 빛
    const M = _.moveOf('pallof', 'easy', 'm'), J = t => _.solve(M, _.vecAt(M.keys, t, new Array(_.NV)), false), a = J(0), b = J(1), R = M.R, pk = p => 1 + p[2] / 85 * b.near;
    const draw = (spec, t) => { const cv = fakeCanvas(330, 250); PA.paint(cv, Object.assign({ kind: 'live', marks: false }, spec), t); return cv.ctx.__log; };
    const dropA = (id, t) => { const m = _.moveOf(id, 'easy', 'm'), j = _.solve(m, _.vecAt(m.keys, t, new Array(_.NV)), false), z = (j.wr[1] + j.wr2[1]) / 2 - (j.q.wr[1] + j.q.wr2[1]) / 2; return 0.85 * Math.min(1, Math.max(0, (z - 1.5) / 3)); };
    const hasA = (id, t, x) => draw({ id }, t).alpha.some(v => Math.abs(v - x) < 1e-9), back = lg => lg.tr.filter(p => p[1] === 0 && p[0] < -0.5 && p[0] > -3).length; // 주먹을 손목 쪽으로 당겨 놓은 횟수
    ok(b.near > 1.4 && pk(b.wr) > 1.45 && pk(b.wr2) > 1.45 && pk(a.wr) < 1.25 && pk(b.wr) > pk(a.wr) + 0.3, `팔로프: 다가온 주먹은 ${pk(b.wr).toFixed(2)}배로 크게(시작 자세 ${pk(a.wr).toFixed(2)}배)`);
    ok(back(draw({ id: 'pallof' }, 1)) >= 2 && back(draw({ id: 'singleLeg' }, 0)) === 0 && back(draw({ id: 'bridge' }, 1)) === 0, '카메라 쪽으로 뻗은 팔의 주먹은 손목 자리에 겹쳐 그림(앞·뒷모습에서 아래팔이 짧아 보일 때만). 늘어뜨린 팔·옆모습의 손은 그대로');
    ok(M.P.drop === 'wr+wr2' && dropA('pallof', 1) === 0.85 && hasA('pallof', 1, 0.85) && dropA('pallof', 0) < 0.2 && !hasA('address', 0, 0.85) && !hasA('singleLeg', 1, 0.85) && _.fitOf(M).d1 > (b.wr[1] - b.q.wr[1]) + 2, '팔로프: 내민 손 밑의 바닥(발 앞)에 그림자를 따로 그리고 매트도 거기까지 넓어짐. 손이 가슴에 있을 때는 거의 없음. 다른 동작에는 없음');
    const ar = _.arrowsOf(M, false)[0], p0 = ar.pts[0], p1 = ar.pts[ar.pts.length - 1], dn = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) * 180 / Math.PI, gl = _.glows(M, b), hc = [(b.wr[0] + b.wr2[0]) / 2, (b.wr[1] + b.wr2[1]) / 2];
    ok(ar.grow > 1.5 && dn > 0 && dn < 31 && _.arrowsOf(_.moveOf('bridge', 'easy', 'm'), false).every(x => !(x.grow > 1)), `팔로프의 화살표는 머리 쪽으로 굵어지고(${ar.grow}배) 화면에서 ${dn.toFixed(0)}도만 내려감. 다른 동작의 화살표는 그대로`);
    { // 아래팔이 카메라 쪽을 지나는 동안(화면에서 점처럼 짧아진다) 손의 방향이 한 장에 홱 돌지 않는다
      let jump = 0; for (const g of GS) { const m = _.moveOf('pallof', 'easy', g); let pv = null; for (let i = 0; i <= 100; i++) { const j = _.solve(m, _.vecAt(m.keys, i / 100, new Array(_.NV)), false); if (pv) for (const k of ['hN', 'hF']) jump = Math.max(jump, Math.abs(((j[k] - pv[k] + 540) % 360) - 180)); pv = j; } }
      ok(jump < 12, `팔로프: 미는 동안 손의 방향이 1/100마다 ${jump.toFixed(1)}도 넘게 돌지 않음(아래팔이 카메라를 향하는 순간에도)`);
    }
    ok(gl.length === 2 && gl[0].p[0] > b.w[0] + 5 && gl[1].p[0] < b.w[0] - 5 && gl.every(x => Math.abs(x.p[1] - b.w[1]) < 3 && Math.hypot(x.p[0] - hc[0], x.p[1] - hc[1]) > 5.5), '팔로프: 힘 주는 곳의 빛은 허리띠 바로 위의 양 옆구리에(내민 주먹 한가운데를 물들이지 않음)');
  }
  ok(each(g => { const a = at('pallof', g, 0), h = at('pallof', g, 0, 'hard'); return Math.abs(h.q.an[0] - h.q.an2[0]) < Math.abs(a.q.an[0] - a.q.an2[0]) * 0.5; }) && each(g => { const h = at('hip9090', g, 0, 'hard'); return H(h, 'wr') > 20 && H(h, 'wr2') > 20 && dist(h.q.wr, h.q.wr2) < 6 && H(at('hip9090', g, 0), 'wr') < 4; }), '팔로프 하드는 두 발 사이가 절반 아래로, 90/90 하드는 두 손이 바닥에서 떨어져 가슴 앞에 모임(기본은 바닥을 짚음)');
}

// 6) 그리기: 자세가 있으면 true, 없거나 그릴 수 없으면 false. 어떤 경우에도 throw 없음
{
  let threw = 0, notTrue = [], sized = [], nan = 0, n = 0;
  for (const [id, lv] of COMBOS) for (const g of GS) for (const kind of ['thumb', 'live']) for (const t of [0, 0.25, 0.5, 0.75, 1]) for (const side of [0, 1]) {
    const cv = fakeCanvas(kind === 'live' ? 390 : 86, kind === 'live' ? 240 : 56);
    try { if (PA.paint(cv, { id, lv, gender: g, kind, side, dark: side === 1 }, t, side) !== true) notTrue.push([id, lv, g, kind, t].join('/')); } catch (e) { threw++; }
    nan += cv.ctx.__calls.__nan || 0; n++;
    if (cv.width !== (kind === 'live' ? 780 : 258) || cv.height !== (kind === 'live' ? 480 : 168) || !((cv.ctx.__calls.fill || 0) > 20 || (kind === 'thumb' && cv.ctx.__calls.drawImage === 1))) sized.push([id, lv, g, kind, t].join('/'));
  }
  ok(!sized.length, '캔버스 안쪽 크기를 CSS 크기 × DPR(큰 그림은 2까지, 작은 그림은 3까지)에 맞추고, 몸을 그림(채우기 20번 이상. 같은 자세를 이미 그려 둔 작은 그림은 붙이기 한 번)' + (sized.length ? ' ✗ ' + sized.slice(0, 5).join(' ') : ''));
  ok(threw === 0 && !notTrue.length, `자세가 있는 조합 ${n}장 모두 true, throw 없음` + (notTrue.length ? ' ✗ ' + notTrue.slice(0, 5).join(' ') : ''));
  ok(nan === 0, '그리는 명령에 NaN이 들어가지 않음: ' + nan);
  { // 화소 비율의 상한: 기기가 4배여도 작은 그림은 3배, 큰 그림은 2배. 1배 기기에서는 1배
    const size = (dpr, kind) => { win.devicePixelRatio = dpr; const cv = fakeCanvas(100, 60); PA.paint(cv, { id: 'bridge', kind }, 1); return cv.width + 'x' + cv.height; };
    const got = [size(4, 'thumb'), size(4, 'live'), size(1, 'thumb'), size(1, 'live'), size(2.5, 'live'), size(0, 'live'), size(undefined, 'thumb')].join(' '); win.devicePixelRatio = 3;
    ok(got === '300x180 200x120 100x60 100x60 200x120 100x60 100x60', '화소 비율은 작은 그림 3 · 큰 그림 2까지만 따라가고(값이 없으면 1): ' + got);
  }
  { // 안쪽 크기의 상한: 아주 큰 캔버스는 긴 변 4096 · 넓이 420만 화소 안으로 줄여 그린다(그려지고 true). CSS 크기가 없는 캔버스는 부를 때마다 불어나지 않는다
    const big = fakeCanvas(20000, 20000), wide = fakeCanvas(5000, 3000), long = fakeCanvas(9000, 40); const r = [PA.paint(big, { id: 'bridge', kind: 'live' }, 1), PA.paint(wide, { id: 'bridge', kind: 'thumb' }, 1), PA.paint(long, { id: 'bridge', kind: 'live' }, 1)];
    const fits = cv => cv.width <= 4096 && cv.height <= 4096 && cv.width * cv.height <= 4.2e6 * 1.01 && cv.width > 0 && cv.height > 0 && (cv.ctx.__calls.fill || 0) > 20;
    ok(r.every(x => x === true) && fits(big) && fits(wide) && fits(long) && Math.abs(big.width - big.height) <= 1 && Math.abs(wide.width / wide.height - 5 / 3) < 0.01 && long.width === 4096, `아주 큰 캔버스는 안쪽 크기를 상한 안으로 줄여 그림: ${big.width}×${big.height}, ${wide.width}×${wide.height}, ${long.width}×${long.height}`);
    const loose = looseCanvas(300, 150), sizes = []; for (let i = 0; i < 5; i++) { PA.paint(loose, { id: 'bridge', kind: 'thumb' }, i / 4); sizes.push(loose.width + 'x' + loose.height); }
    const loose2 = looseCanvas(300, 150); for (let i = 0; i < 5; i++) PA.paint(loose2, { id: 'bridge', kind: 'live' }, i / 4);
    ok(sizes.every(x => x === '900x450') && loose2.width === 600 && loose2.height === 300, 'CSS 크기를 주지 않은 캔버스에 되풀이해 그려도 안쪽 크기가 불어나지 않음: ' + sizes.join(' '));
    const refuse = { clientWidth: 100, clientHeight: 60, get width() { return 10; }, set width(v) {}, height: 0, getContext: () => fakeCtx() };
    ok(PA.paint(refuse, { id: 'bridge' }, 1) === false, '브라우저가 안쪽 크기를 받아 주지 않으면 false');
  }
  { // padding이 있는 캔버스: 그림은 padding 안쪽 상자에 놓이므로 그 크기로 잰다(눌려 보이지 않게)
    win.getComputedStyle = el => ({ paddingLeft: el.pad + 'px', paddingRight: el.pad + 'px', paddingTop: el.pad + 'px', paddingBottom: el.pad + 'px' });
    const cv = Object.assign(fakeCanvas(220, 150), { pad: 10 }), cv0 = Object.assign(fakeCanvas(200, 130), { pad: 0 }); const r = PA.paint(cv, { id: 'bridge', kind: 'thumb' }, 1), r0 = PA.paint(cv0, { id: 'bridge', kind: 'thumb' }, 1); delete win.getComputedStyle;
    ok(r === true && r0 === true && cv.width === 600 && cv.height === 390 && cv0.width === 600 && cv0.height === 390, `padding을 뺀 안쪽 상자 크기로 그림: ${cv.width}×${cv.height}`);
  }
  { // 캐시: 큰 그림 여섯 장이 함께 움직여도(새 동작 미리 익히기) 방 배경은 장마다 한 번만 만든다. 윤곽을 켜도 마찬가지. 밀려난 캔버스는 크기를 0으로 줄여 버린다
    PA.free(); const ids = ['bridge', 'plank', 'hinge', 'catCow', 'pallof', 'openBook'], cvs = ids.map(() => fakeCanvas(390, 240)), m0 = made.length;
    for (let f = 0; f < 30; f++) ids.forEach((id, i) => PA.paint(cvs[i], { id, kind: 'live' }, f / 29));
    const m1 = made.length; for (let f = 0; f < 30; f++) ids.forEach((id, i) => PA.paint(cvs[i], { id, kind: 'live', ghost: true }, f / 29));
    const m2 = made.length; ok(m1 - m0 === 6 && m2 - m1 === 6 + 2, `큰 그림 6장 × 30프레임: 방 배경 ${m1 - m0}개(장마다 하나), 윤곽을 켜면 윤곽 6개 + 작업용 2개(${m2 - m1})`);
    const more = ['deadbug', 'child', 'wallSit', 'sldl', 'wrist', 'tRot', 'bear', 'hipIR', 'wgs', 'proneY']; more.forEach(id => PA.paint(fakeCanvas(390, 240), { id, kind: 'live' }, 1));
    const rooms = made.slice(m0, m1), live = made.slice(m0).filter(c => c.width > 0).length;
    ok(rooms.filter(c => c.width === 0 && c.height === 0).length >= 6 && live <= 8 + 6 + 2 + 2, `오래 안 쓴 방 배경은 버리고(크기 0) 8개까지만 남김: 남은 캔버스 ${live}개`);
    PA.free(); ok(made.slice(m0).every(c => c.width === 0), 'free()는 기억해 둔 캔버스를 모두 비움(크기 0)');
  }
  { // 같은 캔버스에 같은 그림을 다시 그리라고 하면 아무것도 하지 않는다(끝에서 멈춘 동안). t·k의 홀짝·spec·크기가 바뀌면 다시 그린다. free() 뒤에도 다시 그린다
    const cv = fakeCanvas(390, 240), sp = { id: 'deadbug', kind: 'live', gender: 'f' }, n = () => Object.values(cv.ctx.__calls).reduce((a, b) => a + b, 0);
    PA.paint(cv, sp, 1, 0); const n1 = n(); const r2 = PA.paint(cv, sp, 1, 0), r3 = PA.paint(cv, Object.assign({}, sp), 1, 2), r4 = PA.paint(cv, sp, 7, 0); const n2 = n();
    PA.paint(cv, sp, 0.5, 0); const n3 = n(); PA.paint(cv, sp, 0.5, 1); const n4 = n(); PA.paint(cv, Object.assign({ dark: true }, sp), 0.5, 1); const n5 = n(); PA.paint(cv, Object.assign({ dark: true }, sp), 0.5, 1); const n6 = n();
    cv.clientWidth = 300; PA.paint(cv, Object.assign({ dark: true }, sp), 0.5, 1); const n7 = n(); PA.free(); PA.paint(cv, Object.assign({ dark: true }, sp), 0.5, 1); const n8 = n();
    ok(r2 === true && r3 === true && r4 === true && n1 > 50 && n2 === n1 && n3 > n2 + 50 && n4 > n3 + 50 && n5 > n4 + 50 && n6 === n5 && n7 > n6 + 50 && n8 > n7 + 50, '같은 캔버스·같은 인자로 다시 부르면 그리지 않고 true, 무엇이든 바뀌면(t · 홀짝 · 테마 · 크기 · free) 다시 그림');
    const th = fakeCanvas(86, 56); PA.paint(th, { id: 'bridge' }, 1); const t1 = Object.values(th.ctx.__calls).reduce((a, b) => a + b, 0); PA.paint(th, { id: 'bridge' }, 1); ok(Object.values(th.ctx.__calls).reduce((a, b) => a + b, 0) === t1, '작은 그림도 같은 캔버스에 다시 그리지 않음');
  }
  { // 밖에서 캔버스를 새로 잡으면(canvas.width를 다시 넣음 · 문맥을 잃었다 되찾음 → 문맥의 속성이 처음 값으로 돌아간다) 그림이 지워졌으므로 같은 인자여도 다시 그린다
    const n = cv => Object.values(cv.ctx.__calls).reduce((a, b) => a + b, 0), reset = cv => { cv.ctx.miterLimit = 10; }; // 진짜 캔버스에서는 브라우저가 되돌려 놓는 값
    const cv = fakeCanvas(390, 240), sp = { id: 'bridge', kind: 'live' }; PA.paint(cv, sp, 1); const a = n(cv); PA.paint(cv, sp, 1); const b = n(cv); reset(cv); const r = PA.paint(cv, sp, 1), c = n(cv); PA.paint(cv, sp, 1); const d = n(cv);
    const th = fakeCanvas(86, 56), st = { id: 'bridge', kind: 'thumb' }; PA.paint(th, st, 1); PA.paint(th, st, 1); const e = n(th); reset(th); const r2 = PA.paint(th, st, 1), f = n(th), im = th.ctx.__calls.drawImage || 0; PA.paint(th, st, 1); const g = n(th);
    ok(b === a && r === true && c > b + 50 && d === c && r2 === true && f > e && im >= 1 && g === f, '캔버스를 새로 잡아 그림이 지워졌으면(문맥의 표시가 사라짐) 같은 인자여도 다시 그리고, 그 뒤에는 다시 건너뜀(큰 그림·작은 그림)');
  }
  { // 좌우를 뒤집은 큰 그림: 방은 뒤집지 않지만, 벽 앞에서 잘린 매트는 뒤집힌 벽을 따라 거울상의 자리에 놓인다(매트가 벽 밑으로 파고들지 않게). 벽이 없는 동작의 매트는 그대로
    PA.free(); const W = 330, H = 250, mat = (id, side) => { const m0 = made.length, cv = fakeCanvas(W, H); PA.paint(cv, { id, kind: 'live', side }, 1); const room = made.slice(m0).find(c => c.ctx.__log.rr.length); return room ? room.ctx.__log.rr[0] : null; };
    const a = mat('pallof', 0), b = mat('pallof', 1), c0 = mat('bridge', 0), c1 = mat('bridge', 1), M = _.moveOf('pallof', 'easy', 'm'), V = _.viewOf(M, W, H, 'live'), wall = M.P.props.find(p => p[0] === 'wall')[1].x, wx = V.ox + wall * V.s;
    ok(a && b && c0 && c1 === null && Math.abs(a[2] - b[2]) < 0.01 && Math.abs((b[0] + b[2] / 2) - (W - (a[0] + a[2] / 2))) < 0.01 && a[0] > wx - 4 * V.s && b[0] + b[2] < W - wx + 4 * V.s && Math.abs(a[0] + a[2] / 2 - W / 2) > 5,
      '뒤집은 그림(side: 1)의 매트는 뒤집힌 벽 앞에서 끝남(팔로프의 둘째 쪽). 벽이 없는 동작은 뒤집어도 같은 방 배경을 그대로 씀(새로 만들지 않음)');
  }
  { // CSS로 크기를 준 캔버스를 마침 옛 안쪽 크기와 똑같이 키워도(2배 기기에서 2배로, 3배 기기에서 3배로) 'CSS 크기가 없는 캔버스'로 잘못 보지 않고 새 크기 × 화소 비율로 다시 잡는다
    const grow = (dpr, kind, w, h, k) => { win.devicePixelRatio = dpr; const cv = fakeCanvas(w, h), sp = { id: 'bridge', kind }; PA.paint(cv, sp, 1); const a = cv.width + 'x' + cv.height; cv.clientWidth = w * k; cv.clientHeight = h * k; const r = PA.paint(cv, sp, 0.5); return a + '>' + cv.width + 'x' + cv.height + (r ? '' : '!'); };
    const got = [grow(2, 'live', 195, 150, 2), grow(3, 'live', 195, 150, 2), grow(2, 'thumb', 80, 52, 2), grow(3, 'thumb', 80, 52, 3), grow(2, 'live', 200, 150, 1.5)].join(' '); win.devicePixelRatio = 3;
    ok(got === '390x300>780x600 390x300>780x600 160x104>320x208 240x156>720x468 400x300>600x450', 'CSS 크기를 옛 안쪽 크기와 똑같이 키운 캔버스도 새 크기 × 화소 비율로 그림(흐려지지 않음): ' + got);
    // CSS 크기가 없는 캔버스는 padding이 있어도 불어나지 않고, 나중에 CSS 크기를 주면 그 크기를 따른다
    win.getComputedStyle = () => ({ paddingLeft: '10px', paddingRight: '10px', paddingTop: '5px', paddingBottom: '5px' });
    const c1 = fakeCtx(), lp = { width: 300, height: 150, get clientWidth() { return this.width + 20; }, get clientHeight() { return this.height + 10; }, getContext: () => c1 }, s1 = []; for (let i = 0; i < 4; i++) { PA.paint(lp, { id: 'bridge', kind: 'thumb' }, i / 3); s1.push(lp.width + 'x' + lp.height); }
    delete win.getComputedStyle;
    const c2 = fakeCtx(), lz = { width: 300, height: 150, css: null, get clientWidth() { return this.css ? this.css[0] : this.width; }, get clientHeight() { return this.css ? this.css[1] : this.height; }, getContext: () => c2 }, s2 = [];
    for (let i = 0; i < 2; i++) { PA.paint(lz, { id: 'bridge', kind: 'thumb' }, i); s2.push(lz.width + 'x' + lz.height); } lz.css = [200, 100]; for (let i = 0; i < 2; i++) { PA.paint(lz, { id: 'bridge', kind: 'thumb' }, i / 2); s2.push(lz.width + 'x' + lz.height); }
    ok(s1.every(x => x === '900x450') && s2.join(' ') === '900x450 900x450 600x300 600x300', 'CSS 크기가 없는 캔버스: padding이 있어도 불어나지 않고(' + s1.join(' ') + '), 나중에 CSS 크기를 주면 그 크기를 따름(' + s2.join(' ') + ')');
  }
  { // 작은 그림은 그림째 기억: 목록을 다시 만들어 새 캔버스에 같은 그림을 그리면 붙이기(drawImage) 한 번으로 끝난다. 큰 그림·움직이는 중간 자세는 기억하지 않는다
    PA.free(); const T = (spec, t) => { const cv = fakeCanvas(86, 56), r = PA.paint(cv, spec, t); return Object.assign({ r, n: Object.values(cv.ctx.__calls).reduce((a, b) => a + b, 0) }, cv.ctx.__calls); };
    const a = T({ id: 'plank', gender: 'f' }, 1), b = T({ id: 'plank', gender: 'f' }, 1), c2 = T({ id: 'plank', gender: 'm' }, 1), d = T({ id: 'plank', gender: 'f', dark: true }, 1), e = T({ id: 'plank', gender: 'f', side: 1 }, 1), f2 = T({ id: 'plank', gender: 'f' }, 0.5), g2 = T({ id: 'plank', gender: 'f' }, 0.5), h = T({ id: 'plank', gender: 'f' }, 0), h2 = T({ id: 'plank', gender: 'f' }, 0);
    ok(a.r && b.r && a.fill > 20 && !b.fill && b.drawImage === 1 && b.n <= 4 && c2.fill > 20 && d.fill > 20 && e.fill > 20 && f2.fill > 20 && g2.fill > 20 && h.fill > 20 && !h2.fill && h2.drawImage === 1, '작은 그림(멈춘 자세)은 한 번 그린 것을 기억해 새 캔버스에는 붙이기만 함. 성별·테마·좌우·자세가 다르면 따로 그림');
    for (const id of IDS) for (const gender of GS) for (const dark of [false, true]) T({ id, gender, dark }, 1);
    const again = T({ id: 'plank', gender: 'f' }, 1); ok(again.r === true && again.fill > 20, '기억해 둔 작은 그림이 많아지면 오래된 것부터 버리고, 버린 것은 다시 그림');
  }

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
      if (!names.includes(b.key) && !['rollBack', 'kneeFwd'].includes(b.key)) bad.push(`${id}/${lv} 실수 이름 ${b.key}`);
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
    const plain = P(Object.assign({ marks: false }, base)), mk = P(base), th = P({ id, lv, gender: g, kind: 'thumb', marks: true }, 0.5), th0 = P({ id, lv, gender: g, kind: 'thumb' }, 0.5);
    if (plain.r !== true || mk.r !== true || plain.fillText || mk.fillText) odd.push(id + ' 기본');
    if (plain.createRadialGradient || th0.createRadialGradient || !(mk.createRadialGradient > 0) || !(th.createRadialGradient > 0)) odd.push(id + '/' + lv + ' 표시(빛)는 live의 기본, thumb은 marks: true일 때만');
    if (_.arrowsOf(_.moveOf(id, lv, g), false).length && !(mk.stroke > plain.stroke && th.stroke > th0.stroke)) odd.push(id + '/' + lv + ' 화살표를 그리지 않음');
    n.steps.forEach((st, i) => { const a = P(Object.assign({ step: i }, base), st.t); if (a.r !== true || a.fillText !== 1) odd.push(`${id}/${lv} 단계 ${i}`); });
    n.bad.forEach((b, i) => { const a = P(Object.assign({ bad: i }, base), 0), c2 = P(Object.assign({ bad: i }, base), 1); if (a.r !== true || JSON.stringify(a) !== JSON.stringify(c2) || !(a.createRadialGradient > 0) || a.fillText) odd.push(`${id}/${lv} 실수 ${i}`); });
    const noStep = P(Object.assign({ step: 7 }, base)); if (noStep.r !== true || noStep.fillText) odd.push(id + ' 없는 단계 번호는 점 없이 그림');
    if (P(Object.assign({ bad: n.bad.length }, base)).r !== false || P(Object.assign({ bad: 9, step: 0 }, base)).r !== false || P({ id, lv, gender: g, kind: 'thumb', bad: 99 }).r !== false) odd.push(id + ' 없는 실수 번호는 false(올바른 자세로 대신 그리지 않음)');
    const m0 = made.length, gh = P(Object.assign({ ghost: true }, base), 0), m1 = made.length, gh2 = P(Object.assign({ ghost: true }, base), 0.5);
    if (gh.r !== true || ![0, 1, 3].includes(m1 - m0) || made.length !== m1 || gh.drawImage !== (mk.drawImage || 0) + 1 || gh2.r !== true) odd.push(`${id}/${lv}/${g} 윤곽 ${m1 - m0}`);
  }
  ok(!odd.length, '번호 점은 숫자 하나, 실수 자세는 t와 무관하고 붉은 자리를 칠함, 없는 실수 번호는 false, 표시(빛·화살표)는 live의 기본·thumb은 켰을 때만, 윤곽은 한 번 만들어 두고 붙임' + (odd.length ? ' ✗ ' + odd.slice(0, 8).join(' | ') : ''));
  { // 번호 점은 그 단계의 부위에 찍힌다: 그린 원(arc)의 자리가 steps[i]의 부위를 화면에 옮긴 자리와 같음(단계마다 다른 자리)
    let off = [], same = 0, nSt = 0;
    for (const [id, lv] of COMBOS) for (const g of GS) {
      const M = _.moveOf(id, lv, g), W = 330, H = 220, V = _.viewOf(M, W, H, 'live'), S = M.P.steps || [], G = PA.guide(id, lv), pts = [];
      G.steps.forEach((st, i) => {
        const cv = fakeCanvas(W, H); PA.paint(cv, { id, lv, gender: g, kind: 'live', marks: false, step: i }, st.t);
        const J = _.solve(M, _.vecAt(M.keys, st.t, new Array(_.NV)), false), p = _.at(J, S[i][2]), want = [V.ox + p[0] * V.s, V.oy + p[1] * V.s], arcs = cv.ctx.__log.arc, dot = arcs[arcs.length - 1];
        nSt++; pts.push(want); if (!dot || Math.hypot(dot[0] - want[0], dot[1] - want[1]) > 0.01 || !(dot[2] >= 9 && dot[2] <= 13) || S[i][0] !== st.t || S[i][1] !== st.cue) off.push(`${id}/${lv}/${g} 단계 ${i}`);
      });
      for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]) < 1 && G.steps[i].t === G.steps[0].t) same++;
    }
    ok(!off.length && same === 0 && nSt >= COMBOS.length * 2 * 3, `번호 점 ${nSt}개가 모두 그 단계의 부위에 찍힘(단계마다 자리가 다름)` + (off.length ? ' ✗ ' + off.slice(0, 6).join(' | ') : ''));
    const ts = id => PA.guide(id, 'easy').steps.map(x => x.t).join();
    ok(ts('bridge') === '0,0.5,1' && ts('ppt') === '0,1,1' && ts('hipFlexor') === '0,0.5,1' && ts('sidePlank') === '0,0.55,1' && ts('catCow') === '0,1,1' && ts('hinge') === '0,1,1' && ts('bear') === '0,1,1' && ts('reverseCrunch') === '0,1,1' && ts('tRot') === '0,1,1' && PA.guide('singleLeg', 'hard').steps.map(x => x.t).join() === '0,0.42,1' && PA.guide('plank', 'hard').steps.map(x => x.cue).join() === '0,1,2',
      '단계가 멈추는 곳(t)은 자세 표에 적은 그대로: 시작 자세는 0, 끝 자세는 1 (브릿지 0·0.5·1, 골반 말기 0·1·1, 힙힌지 0·1·1, 한발 발 뻗기 0·0.42·1 …)');
  }
  { // 멈춘 그림 한 장(still): 줄어든 움직임에서 t = 1 한 장만 그려도 어디서 왔는지 보이게, 화살표는 진한 채로 두고 반대쪽 끝 자세(시작 자세)를 윤곽으로 겹친다
    const shot = (spec, t) => { const cv = fakeCanvas(330, 220), r = PA.paint(cv, Object.assign({ id: 'bridge', kind: 'live' }, spec), t); return { r, calls: cv.ctx.__calls, sig: cv.ctx.__sig, alpha: cv.ctx.__log.alpha }; };
    const a = shot({}, 1), b = shot({ still: true }, 1), c2 = shot({ still: true }, 0), d = shot({ ghost: true }, 0), m0 = made.length, e = shot({ still: true }, 1), faint = x => Math.abs(x - 0.38) < 0.005; // 0.38 = 끝 자세에서 옅어진 화살표
    ok(a.r && b.r && c2.r && b.calls.drawImage === (a.calls.drawImage || 0) + 1 && a.alpha.some(faint) && !b.alpha.some(faint) && c2.sig === d.sig && b.sig !== a.sig && made.length === m0 && e.sig === b.sig, 'still: 화살표를 옅게 하지 않고, 끝 자세에는 시작 자세의 윤곽을·시작 자세에는 끝 자세의 윤곽을 겹침');
  }
  { // 단계별 보기(표시를 끈 채): 골반이 목적인 운동은 골반 수평선만은 남긴다(①과 ②의 차이가 골반 기울기뿐이라서). 다른 운동에는 없다
    const dash = (id, spec) => { const cv = fakeCanvas(330, 220); PA.paint(cv, Object.assign({ id, kind: 'live', marks: false }, spec), 1); return cv.ctx.__calls.setLineDash || 0; };
    ok(dash('ppt', { step: 1 }) > 0 && dash('breath9090', { step: 0 }) > 0 && dash('ppt', {}) === 0 && dash('bridge', { step: 1 }) === 0 && dash('ppt', { step: 9 }) > 0, '단계별 보기에서 골반 운동(ppt · breath9090)은 수평선을 함께 그림, 표시를 끄고 단계도 없으면 그리지 않음');
  }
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
  // 장면: 매트는 벽 앞에서 끝나고(벽 밑으로 파고들지 않음) 디딘 발·누운 몸은 그 매트 위에. 실수 자세의 ✕는 그림 안에
  let sc = [], walls = 0;
  for (const [id, lv] of COMBOS) for (const g of GS) for (const kind of ['live', 'thumb']) {
    const M = _.moveOf(id, lv, g), a = PA.aspect(id, lv, kind), W = kind === 'live' ? 390 : 86, H = W / a, V = _.viewOf(M, W, H, kind), wall = (M.P.props || []).find(p => p[0] === 'wall');
    if (!(V.m1 - V.m0 > 30)) sc.push(`${id}/${lv}/${g}/${kind} 매트 폭 ${(V.m1 - V.m0).toFixed(1)}`);
    if (!wall) continue; walls++;
    const wx = 100 + (wall[1].x - 100) * M.R.s, J = _.solve(M, _.vecAt(M.keys, 1, new Array(_.NV)), false), on = ['an', 'an2'].filter(k => _.FLOOR - J.q[k][1] < 5).concat(_.FLOOR - J.q.hip[1] < 9 ? ['hip'] : []);
    if (wall[1].side < 0 ? !(V.m0 > wx + 2 && V.m0 < wx + 4) : !(V.m1 < wx - 2 && V.m1 > wx - 4)) sc.push(`${id}/${lv}/${g}/${kind} 매트가 벽을 넘음`);
    if (!on.every(k => J[k][0] > V.m0 + 2 && J[k][0] < V.m1 - 2)) sc.push(`${id}/${lv}/${g}/${kind} 매트 밖 ${on.join()}`);
  }
  for (const [id, lv] of COMBOS) for (const g of GS) PA.guide(id, lv).bad.forEach((b, i) => {
    const M = _.moveOf(id, lv, g, i), J = _.solve(M, M.keys[0].v, false), red = _.at(J, M.bad.red), q = _.at(J, M.bad.x) || [red[0], red[1] - 11], W = 390, H = W / PA.aspect(id, lv, 'live'), V = _.viewOf(M, W, H, 'live'), x = V.ox + q[0] * V.s, y = V.oy + q[1] * V.s;
    if (!(x > 12 && x < W - 12 && y > 12 && y < H - 12)) sc.push(`${id}/${lv}/${g} 실수 ${i}의 ✕가 그림 밖 (${x.toFixed(0)}, ${y.toFixed(0)})`);
  });
  ok(!sc.length && walls >= 12, `장면: 벽이 있는 동작(${walls}장)의 매트는 벽 앞에서 끝나고 디딘 발·엉덩이는 매트 위, 실수 자세의 ✕는 그림 안(가장자리에서 12px 넘게)` + (sc.length ? ' ✗ ' + sc.slice(0, 6).join(' | ') : ''));
  { // 작은 그림의 매트: 옆모습은 얇은 줄(roundRect), 바닥이 펼쳐진 앞·뒷모습은 사다리꼴
    const T = id => { const cv = fakeCanvas(86, 56); PA.paint(cv, { id, kind: 'thumb' }, 1); return cv.ctx.__calls; }, a = T('bridge'), b = T('openBook'), c2 = T('hip9090');
    ok(!a.arcTo && a.roundRect >= 1 && b.arcTo === 4 && c2.arcTo === 4, '작은 그림의 매트: 옆모습은 얇은 줄, 바닥이 위아래로 펼쳐진 앞모습은 사다리꼴');
  }
  { // 어두운 카드 위의 작은 그림: 몸 둘레의 옅은 테(따로 그린 한 장을 여덟 방향으로 붙임). 밝은 카드와 큰 그림에는 없음. 작업용 캔버스는 한 장을 다시 씀
    PA.free(); const m0 = made.length, T = (id, kind, dark, g) => { const cv = fakeCanvas(86, 56); const r = PA.paint(cv, { id, kind, dark, gender: g }, 1); return Object.assign({ r }, cv.ctx.__calls); };
    const d1 = T('hinge', 'thumb', true, 'm'), d2 = T('openBook', 'thumb', true, 'f'), l1 = T('hinge', 'thumb', false, 'm'), m1 = made.length, big = T('hinge', 'live', true, 'm'), plain = T('hinge', 'live', false, 'm');
    ok(d1.r === true && d2.r === true && d1.drawImage === 8 && d2.drawImage === 8 && !l1.drawImage && m1 - m0 === 1 + 3 && big.drawImage === plain.drawImage && !d1.__nan && !d2.__nan, '어두운 카드의 작은 그림에만 몸 둘레의 테(8번 붙임), 작업용 캔버스는 한 장(+ 그림째 기억해 둔 세 장)');
  }
}

// 9-1) 그림이 인자를 제대로 따르는가: 성별, 번갈아 하는 동작의 홀짝(k), 겹치는 순서, 벽과 머리, spec을 고치지 않음
{
  const shot = (spec, t = 1, k = 0) => { const cv = fakeCanvas(330, 220), r = PA.paint(cv, spec, t, k); return { r, sig: cv.ctx.__sig, calls: cv.ctx.__calls, fs: cv.ctx.__log.fs, alpha: cv.ctx.__log.alpha }; };
  { // 같은 타임라인에서 비교할 때 실수 끝점의 반대쪽은 올바른 자세와 같아야 한다.
    const bad = [], same = (a, b) => a.every((v, j) => Object.is(v, b[j]) || Math.abs(v - b[j]) < 1e-9);
    let checked = 0;
    for (const [id, lv] of COMBOS) for (const gender of GS) PA.guide(id, lv).bad.forEach((b, index) => {
      const M = _.moveOf(id, lv, gender, index), end = M.bad.from === 0 ? 0 : 1;
      const at = t => _.compareAt(M, t, new Array(_.NV));
      const mid = shot({ id, lv, gender, kind: 'live', bad: index, compare: true, ms: 2280 }, 0.5);
      if (!same(at(1 - end), _.vecAt(M.base.keys, 1 - end, [])) || !same(at(end), M.keys[0].v) ||
        !mid.r || mid.calls.__nan || !same(M.keys[0].v, M.keys[1].v)) bad.push([id, lv, gender, index]);
      checked++;
    });
    ok(checked >= IDS.length && !bad.length, '동기 비교는 양 끝의 바른 자세와 실수 자세를 보존하고 중간 장면도 정상적으로 그림 ' + checked + '개 ' + bad.slice(0, 4).join());
    const sp = { id: 'bridge', kind: 'live', bad: 0, gender: 'm' };
    ok(shot(sp, 0).sig === shot(sp, 1).sig && shot({ ...sp, compare: true }, 0).sig !== shot({ ...sp, compare: true }, 1).sig, '기존 실수 그림은 고정, 비교 모드에서만 움직임');
  }
  {
    const sp = { id: 'wallSit', kind: 'live', gender: 'f', marks: false };
    const neutral = shot(sp), inhale = shot({ ...sp, ms: 2100 }), blink = shot({ ...sp, ms: 2840 });
    const thumb = { ...sp, kind: 'thumb' };
    ok(neutral.calls.createLinearGradient >= 10 && neutral.sig !== inhale.sig && inhale.sig !== blink.sig &&
      shot(thumb, 0.5).sig === shot({ ...thumb, ms: 2840 }, 0.5).sig, '동작에 머물 때도 입체 채색, 호흡과 눈 깜박임이 적용되고 썸네일은 고정');
    ok(!neutral.calls.createRadialGradient && shot({ ...sp, muscles: true }).calls.createRadialGradient > 0 &&
      !shot({ ...sp, marks: true, muscles: false }).calls.createRadialGradient, '근육 강조를 동작 화살표와 별개로 켜고 끌 수 있음');
    const cv = fakeCanvas(330, 220), K = _.RIG.f.K, base = JSON.stringify(K);
    PA.paint(cv, sp, 1);
    const hits = cv.ctx.__calls.fill;
    SC.look = { skin: 2, hair: 2, shirt: 1, pants: 2, shoes: 1, cap: 1 };
    PA.paint(cv, sp, 1);
    const colors = ['skin', 'hair', 'shirt', 'pants', 'shoes', 'cap'].map(k => SC.lookPalette(k, SC.look[k]));
    ok(cv.ctx.__calls.fill > hits && colors.every(c => cv.ctx.__log.fs.includes(c)) && JSON.stringify(K) === base,
      '옷장 변경은 같은 캔버스에서 즉시 반영되고 원래 인물의 색은 유지됨');
    delete SC.look;
  }
  let same = []; for (const [id, lv] of COMBOS) for (const kind of ['live', 'thumb']) { const m = shot({ id, lv, kind, gender: 'm' }, 0.5), f = shot({ id, lv, kind, gender: 'f' }, 0.5), x = shot({ id, lv, kind, gender: 'zz' }, 0.5); if (m.sig === f.sig || JSON.stringify(m.calls) === JSON.stringify(f.calls) || x.sig !== m.sig) same.push(id + '/' + lv + '/' + kind); }
  ok(!same.length, '같은 운동이라도 남·여는 다른 그림(다른 몸·머리·옷), 이상한 성별 값은 남' + (same.length ? ' ✗ ' + same.slice(0, 6).join() : ''));
  // 번갈아 하는 옆모습 동작: 홀수 번(k)에는 반대쪽 팔다리를 그린다(그림이 달라진다). 짝수 번끼리·홀수 번끼리는 같은 그림. 번갈지 않는 동작은 k와 무관
  const ALT = { deadbug: LVS, hipIR: LVS, bridge: ['hard'], ppt: ['hard'], bear: ['hard'] }, alt = [];
  for (const [id, lv] of COMBOS) for (const kind of ['live', 'thumb']) {
    const k0 = shot({ id, lv, kind }, 1, 0), k1 = shot({ id, lv, kind }, 1, 1), k2 = shot({ id, lv, kind }, 1, 2), k3 = shot({ id, lv, kind }, 1, -3), isAlt = !!ALT[id] && ALT[id].includes(lv);
    if (k2.sig !== k0.sig || k3.sig !== k1.sig || (k1.sig !== k0.sig) !== isAlt || _.moveOf(id, lv, 'm').alt !== isAlt) alt.push(id + '/' + lv + '/' + kind);
  }
  ok(!alt.length, '번갈아 하는 동작(데드버그 · 와이퍼 · 한 발 브릿지 · 한 발 떼기 · 손 떼기)은 홀수 번에 반대쪽을 그리고, 나머지는 k와 무관한 그림' + (alt.length ? ' ✗ ' + alt.slice(0, 6).join() : ''));
  { // 앞·뒷모습에서 한쪽만 적은 팔: 반대쪽은 몸의 가운데를 축으로 한 거울상이라 두 팔이 제 쪽에 있다(몸을 가로지르지 않는다)
    let bad = []; for (const g of GS) for (const t of [0, 1]) { const M = _.moveOf('singleLeg', 'easy', g), q = _.solve(M, _.vecAt(M.keys, t, new Array(_.NV)), false).q, cx = (q.s[0] + q.s2[0]) / 2;
      if (!(Math.abs((q.e[0] - cx) + (q.e2[0] - cx)) < 1e-6 && Math.abs((q.wr[0] - cx) + (q.wr2[0] - cx)) < 1e-6 && Math.abs(q.wr[1] - q.wr2[1]) < 1e-6 && q.wr[0] > q.s[0] && q.wr2[0] < q.s2[0] && q.e[0] > cx + 5 && q.e2[0] < cx - 5)) bad.push(g + '/' + t); }
    ok(!bad.length, '한발 밸런스: 왼팔은 오른팔의 거울상이고 두 팔은 제 쪽 어깨 바깥에 있음' + (bad.length ? ' ✗ ' + bad.join() : ''));
  }
  { // 옆모습의 겹치는 순서: 먼 팔다리 → 몸통 → 가까운 다리 → 머리 → 가까운 팔. 채우는 색의 차례로 본다(남: 먼 신발의 그늘진 흰색이 맨 먼저, 셔츠가 바지의 밝은 면보다 먼저)
    const a = shot({ id: 'bridge', kind: 'live', gender: 'm', marks: false }, 0).fs, first = c => a.indexOf(c), M = _.moveOf('bridge', 'easy', 'm');
    ok(M.order.join(' ') === 'aF lF T lN H aN' && first('#d3d9ee') >= 0 && first('#d3d9ee') < first('#ffffff') && first('#cdf24a') > 0 && first('#cdf24a') < first('#3d4d80') && _.moveOf('deadbug', 'easy', 'm').order.join(' ') === 'aF lF T lN aN H' && _.moveOf('pallof', 'easy', 'm').order === null && _.moveOf('address', 'easy', 'm').order.join(' ') === 'lF lN T H aF aN',
      '옆모습은 먼 팔다리 → 몸통 → 가까운 다리 → 머리 → 가까운 팔 순서로 겹쳐 그림(자세 표에 order를 적으면 그 순서, 앞·뒷모습은 비우면 깊이 순)');
    // 머리·손·신발: 저마다 한 번씩 돌려 그린다(rotate). 브릿지 = 손 둘 + 신발 둘 + 머리 하나
    const r = g => shot({ id: 'bridge', kind: 'live', gender: g, marks: false }, 0).calls.rotate;
    ok(r('m') === 5 && r('f') === 5, `옆모습의 머리를 그림(돌려 그리는 것: 손 2 · 신발 2 · 머리 1): 남 ${r('m')} · 여 ${r('f')}`);
  }
  { // 벽이 있는 동작은 벽을 그린다(몸보다 먼저 네모로 칠한다). 벽이 없는 동작에는 네모가 없다
    let bad = []; for (const [id, lv] of COMBOS) for (const kind of ['live', 'thumb']) { const wall = (_.moveOf(id, lv, 'm').P.props || []).some(p => p[0] === 'wall'), n = shot({ id, lv, kind, marks: false }, 0.5).calls.fillRect || 0; if (wall ? n < 2 : n !== 0) bad.push(`${id}/${lv}/${kind} ${n}`); }
    ok(!bad.length, '벽 소품(벽 호흡 · 벽 기대 앉기 · 팔로프)은 큰 그림·작은 그림 모두에 그려짐' + (bad.length ? ' ✗ ' + bad.slice(0, 6).join() : ''));
  }
  { // paint는 받은 spec을 고치지 않는다(얼려 둔 spec으로도 그린다)
    const sp = Object.freeze({ id: 'plank', lv: 'hard', gender: 'f', kind: 'live', marks: true, ghost: true, step: 1, side: 1, dark: true }), before = JSON.stringify(sp);
    ok(PA.paint(fakeCanvas(330, 220), sp, 0.4, 3) === true && JSON.stringify(sp) === before && Object.keys(sp).length === 9, 'paint는 spec을 고쳐 쓰지 않음');
  }
  { // 포니테일(옆모습): 서 있으면 뒤통수 뒤로 늘어지고, 얼굴이 바닥을 보는 자세(플랭크·네발)에서는 정수리 위로 솟지 않고 머리 옆면에 걸쳐 목 쪽으로 내려온다. 고개가 돌아가는 동안 튀지 않는다
    const nodes = (id, t) => { const M = _.moveOf(id, 'easy', 'f'), J = _.solve(M, _.vecAt(M.keys, t, new Array(_.NV)), false); return { J, q: _.ponyNodes(J) }; };
    const up = ['plank', 'birdDog', 'bear', 'proneY', 'rockback'].map(id => { const { J, q } = nodes(id, 1); return [id, Math.max(...q.slice(1).map(p => J.hd[1] - p[1])), q[3][1] - q[0][1]]; });
    const st = nodes('hinge', 0), hang = st.q[3][1] - st.q[0][1], behind = st.J.hd[0] - Math.max(...st.q.map(p => p[0]));
    let jump = 0, prev = null; for (const id of ['catCow', 'child', 'hinge', 'wgs', 'tRot']) { prev = null; for (let i = 0; i <= 200; i++) { const q = nodes(id, i / 200).q; if (prev) jump = Math.max(jump, ...q.map((p, k) => Math.hypot(p[0] - prev[k][0], p[1] - prev[k][1]))); prev = q; } }
    ok(up.every(x => x[1] < 9.6 && x[2] > 6) && hang > 12 && behind > 0 && jump < 2.2, `포니테일: 엎드린·네발 자세에서 머리 위로 솟지 않고(${up.map(x => x[0] + ' ' + x[1].toFixed(1)).join(', ')}) 아래로 내려옴, 서면 뒤통수 뒤로 ${hang.toFixed(1)} 늘어짐, 움직이는 동안 한 장에 ${jump.toFixed(2)} 넘게 튀지 않음`);
  }
  { // 떠 있는 발의 그림자(앞·뒷모습): 한 발로 서면 든 발 밑 바닥에 그림자가 하나 더 생긴다(바닥에 디딘 발과 구분). 두 발로 선 시작 자세에는 없다
    const M = _.moveOf('singleLeg', 'hard', 'm'), want = t => { const J = _.solve(M, _.vecAt(M.keys, t, new Array(_.NV)), false), h = _.FLOOR - J.q.an[1] - 3.4; return Math.min(1, Math.max(0, (h - 2) / 4)) * (0.9 - 0.5 * h / 50); };
    const has = (id, lv, t, a) => shot({ id, lv, kind: 'live', marks: false }, t).alpha.some(x => Math.abs(x - a) < 1e-9);
    ok([0, 0.42, 1].every(t => want(t) > 0.5 && has('singleLeg', 'hard', t, want(t))) && !has('singleLeg', 'easy', 0, want(1)) && !has('bridge', 'easy', 1, want(1)), '한발 밸런스 발 뻗기: 든 발 밑의 바닥에 떨어진 그림자를 따로 그림(시작·앞·옆 모두). 두 발로 선 자세·옆모습에는 없음');
  }
}

// 10) 비율·안내 자료·캐시 비우기
{
  ok(IDS.every(id => PA.aspect(id, 'easy', 'thumb') === 200 / 130) && PA.aspect('nope', 'easy', 'thumb') === 200 / 130 && PA.aspect() === 200 / 130, 'thumb 비율은 언제나 200/130 (없는 운동도)');
  const asp = COMBOS.map(([id, lv]) => [id + '/' + lv, PA.aspect(id, lv, 'live')]);
  ok(asp.every(([, a]) => typeof a === 'number' && a >= 1.3 && a <= 2.3), 'live 비율은 1.3~2.3: ' + asp.map(([k, a]) => k + ' ' + a).join(', '));
  ok(PA.aspect('bridge', 'easy', 'live') > PA.aspect('hinge', 'easy', 'live') && PA.aspect('plank', 'easy', 'live') > 1.9, '누운·엎드린 동작은 가로로 길게(위쪽 빈 곳을 잘라 몸이 크게 보임), 선 동작은 세로로 넉넉히');
  // 몸이 그림에 꽉 차게: 맞춘 뒤 키(또는 몸길이)가 그림 폭·높이의 절반을 넘는다
  let small = [];
  for (const [id, lv] of COMBOS) for (const g of GS) { const M = _.moveOf(id, lv, g), a = PA.aspect(id, lv, 'live'), W = 390, H = W / a, V = _.viewOf(M, W, H, 'live'), F = _.fitOf(M), fill = Math.max((F.x1 - F.x0) * V.s / W, (_.FLOOR - F.y0 + F.d1) * V.s / H); if (fill < 0.6) small.push(`${id}/${lv}/${g} ${fill.toFixed(2)}`); }
  ok(!small.length, 'live 그림에서 동작 범위가 폭이나 높이의 60% 이상을 채움' + (small.length ? ' ✗ ' + small.join() : ''));
  { // 같은 폭의 그림에서 캐릭터 크기가 운동마다 크게 다르지 않다: 가장 크게 그려지는 동작과 가장 작게 그려지는 동작의 배율이 1.5배 안(휘두르는 채가 그림에 다 들어가야 하는 어드레스 회전이 가장 작다)
    const sc = COMBOS.map(([id, lv]) => { const M = _.moveOf(id, lv, 'm'), W = 390; return [id + '/' + lv, _.viewOf(M, W, W / PA.aspect(id, lv, 'live'), 'live').s]; }).sort((a, b) => a[1] - b[1]), lo = sc[0], hi = sc[sc.length - 1], rest = sc.filter(x => !/^address/.test(x[0]));
    ok(hi[1] / lo[1] < 1.5 && hi[1] / rest[0][1] < 1.4, `큰 그림(폭 390)의 배율: ${lo[0]} ${lo[1].toFixed(2)} ~ ${hi[0]} ${hi[1].toFixed(2)} (${(hi[1] / lo[1]).toFixed(2)}배, 어드레스를 빼면 ${(hi[1] / rest[0][1]).toFixed(2)}배)`);
    // 흔한 실수 자세는 올바른 자세와 같은 배율로 그린다(나란히 놓았을 때 다른 사람처럼 작아 보이지 않게)
    let diff = []; for (const [id, lv] of COMBOS) for (const g of GS) PA.guide(id, lv).bad.forEach((b, i) => { const N = _.viewOf(_.moveOf(id, lv, g), 300, 200, 'live'), X = _.viewOf(_.moveOf(id, lv, g, i), 300, 200, 'live'); if (Math.abs(X.s / N.s - 1) > 1e-9 || Math.abs(X.ox - N.ox) > 1e-6 || Math.abs(X.oy - N.oy) > 1e-6) diff.push(`${id}/${lv}/${g}/${i}`); });
    ok(!diff.length, '흔한 실수 자세는 올바른 자세와 같은 크기·같은 자리에 그림' + (diff.length ? ' ✗ ' + diff.slice(0, 6).join() : ''));
  }
  const gd = PA.guide('bridge', 'easy'), g0 = PA.guide('nope'), g1 = PA.guide();
  ok([gd, g0, g1].every(x => x && Array.isArray(x.steps) && Array.isArray(x.bad)), 'guide는 언제나 { steps: [], bad: [] } 꼴 (없는 운동도 빈 목록)');
  ok(gd.steps.length <= 3 && gd.bad.length <= 2 && gd.steps.every(s => s.t >= 0 && s.t <= 1 && s.cue >= 0 && s.cue < SC.exAt('bridge', 'easy').cues.length), 'guide.steps는 3개까지, t는 0~1, cue는 그 운동 설명의 줄 번호');
  let threw = false; try { PA.free(); PA.free(); } catch (e) { threw = true; }
  const cv = fakeCanvas(390, 240);
  ok(!threw && PA.paint(cv, { id: 'bridge', kind: 'live', gender: 'f' }, 0.3) === true, 'free()로 캐시를 비운 뒤에도 그대로 그림');
}

// 설명(data.js)과 그림 자료(guide)가 한 짝인가: 쉬지 않는 모든 운동 × 모든 난이도에서
//   · 단계는 3개이고 차례대로 설명의 첫째·둘째·셋째 줄과 짝이다(그 줄이 그 난이도의 설명에 있다)
//   · 순서는 시작(t 0) → 동작 → 끝(t 1): 앱의 단계 칩이 '시작 · 동작 · 끝'으로 읽힌다(session.js의 SC.stepName. 순서가 다르면 번호만 나온다)
//   · 움직이는 동안 밝히는 단계(SC.stepAt): 시작 자세에서 ①, 가는 중에 ②, 끝에서 멈춘 동안 ③
//   · 흔한 실수의 글은 그 운동의 설명·요령과 어긋나지 않는다(설명이 권하는 것을 실수라고 하지 않는다)
{
  vm.runInContext(fs.readFileSync(path.join(D, 'session.js'), 'utf8'), box, { filename: 'session.js' });
  const LIVE = Object.keys(SC.EX).filter(id => !SC.EX[id].retired), off = [], seen = new Set(); let n = 0;
  for (const id of LIVE) for (const lv of LVS) {
    const x = SC.exAt(id, lv), G = PA.guide(id, lv), S = SC.guideSteps(x.cues.length, G, !!x.cue), tag = id + '/' + lv; n++;
    if (lv === 'easy' || x.variant) seen.add(tag);
    if (!S.own || S.steps.length !== 3) { off.push(tag + ' 단계 수'); continue; }
    if (S.steps.map(s => s.cue).join() !== '0,1,2' || !S.steps.every(s => typeof x.cues[s.cue] === 'string' && x.cues[s.cue])) off.push(tag + ' 설명 줄 ' + S.steps.map(s => s.cue).join());
    if (S.steps[0].t !== 0 || S.steps[2].t !== 1 || !(S.steps[1].t > 0.05 && S.steps[1].t <= 1)) off.push(tag + ' 순서 ' + S.steps.map(s => s.t).join());
    if (S.steps.map((_, i) => SC.stepName(S.steps, i)).join() !== '시작,동작,끝') off.push(tag + ' 칩 이름 ' + S.steps.map((_, i) => SC.stepName(S.steps, i) || '?').join());
    if ([0, 1, 2].map(sg => SC.stepAt(sg, S.steps)).join() !== '0,1,2') off.push(tag + ' 밝히는 단계 ' + [0, 1, 2, 3].map(sg => SC.stepAt(sg, S.steps)).join());
  }
  ok(seen.size === 37 && n === LIVE.length * 3 && !off.length, `설명과 단계가 한 짝: 운동·변형 ${seen.size}가지(난이도까지 ${n}가지) 모두 단계 3개가 설명 첫 세 줄과 차례로 짝이고, 시작(t 0) · 동작 · 끝(t 1) 순서라 칩이 '시작 · 동작 · 끝'으로 읽힘` + (off.length ? ' ✗ ' + off.slice(0, 8).join(' | ') : ''));
  // 설명이 바뀌면 그림 자료도 함께 본다는 표시: 아래 줄들은 번호 점·실수 글과 맞물려 있다
  const c = (id, lv) => SC.exAt(id, lv || 'easy').cues, bad = (id, lv) => PA.guide(id, lv || 'easy').bad.map(b => b.text + ' ' + b.fix).join(' / ');
  ok(/카메라 쪽/.test(c('rockback')[0]) && !/반대쪽/.test(c('rockback')[0]), '락백: 뻗는 다리는 카메라 쪽(그림이 보여 주는 쪽)이라고 적혀 있음 — ' + c('rockback')[0]);
  ok(/앞으로/.test(c('singleLeg', 'hard')[1]) && /옆으로/.test(c('singleLeg', 'hard')[1]) && !/뒤/.test(c('singleLeg', 'hard')[1] + SC.exAt('singleLeg', 'hard').reps), '한발 밸런스 발 뻗기: 설명과 반복 안내가 그림처럼 앞·옆만 — ' + c('singleLeg', 'hard')[1]);
  ok(/반대쪽도/.test(c('hipIR').join()) && /번갈아/.test(SC.exAt('hipIR', 'easy').reps + SC.exAt('hipIR', 'normal').reps + SC.exAt('hipIR', 'hard').reps) && _.POSES.hipIR.alt === 1, "고관절 내회전: 설명과 반복 안내가 '좌우 번갈아'이고 그림도 번갈아 함(홀수 번에는 반대쪽 무릎)");
  ok(/높게/.test(c('wallSit')[1]) && !/덜 앉|더 내려/.test(bad('wallSit')), '벽 기대 앉기: 설명이 처음엔 높게 앉으라고 하므로 덜 앉은 것을 실수로 보여 주지 않음 — ' + bad('wallSit'));
  // 벽 기대 앉기의 둘째 줄은 세 난이도가 함께 쓴다. 하드의 그림은 깊이 앉은 자세(허벅지 수평)라서 '그림처럼 높게'라고 적으면 하드에서 그림과 어긋난다
  ok(!/그림처럼/.test(c('wallSit')[1]) && c('wallSit', 'hard')[1] === c('wallSit')[1] && _.POSES.wallSit.hard.own === 1, "벽 기대 앉기: 둘째 줄이 '그림처럼'이라고 하지 않음 (하드의 그림은 깊이 앉은 자세) — " + c('wallSit')[1]);
  // 베어 플랭크 손 떼기: 운동 안내에서 손을 어깨에 대고 버티는 3초 동안 밝혀지는 줄은 셋째 줄(끝 자세의 줄)이다 → 그 줄이 버티는 3초를 말한다
  ok(/^3초 버틴 뒤/.test(c('bear', 'hard')[2]) && /3초/.test(c('bear', 'hard')[1]) && SC.figTp('bear', 'hard')[1] === 3, '베어 플랭크 손 떼기: 셋째 줄이 버티는 3초부터 말함(그림이 손을 3초 떼고 있는 동안 켜지는 줄) — ' + c('bear', 'hard')[2]);
  ok(/손은 어깨 아래/.test(c('bear')[0]) && /^e/.test(String(_.POSES.bear.steps[0][2][0])), '베어 플랭크의 첫 줄(손은 어깨 아래)은 번호 점이 짚은 팔에 찍힘');
  // 캣카우: 그림의 시작 자세(A)는 등을 둥글게 만 것(보통·하드가 '둥글게 만 채 2초'를 여기서 멈춘다). 그래서 첫 줄이 '네발 자세에서 등을 둥글게 말기', 둘째 줄이 '가슴 열기'이고 번호 점 ①은 둥글게 만 등 위에
  { const J = t => { const M = _.moveOf('catCow', 'easy', 'm'); return _.solve(M, _.vecAt(M.keys, t, new Array(_.NV)), false); }, a = J(0), b = J(1), sag = j => j.r[1] - (j.hip[1] + j.c[1]) / 2; // 등 가운데가 골반–목 밑을 잇는 선보다 얼마나 아래인가(+ = 꺾임, − = 둥글게 솟음)
    ok(/네발/.test(c('catCow')[0]) && /둥글게/.test(c('catCow')[0]) && /가슴/.test(c('catCow')[1]) && !/둥글게/.test(c('catCow')[1]) && sag(a) < -3 && sag(b) > 1 && a.hd[1] > b.hd[1] + 5 && String(_.POSES.catCow.steps[0][2][0]) === 'r' && _.POSES.catCow.steps[0][0] === 0 && SC.exAt('catCow', 'normal').mv.join() === '가슴 열기,등 말기' && /둥글게 만 채/.test(SC.exAt('catCow', 'normal').reps),
      `캣카우: 첫 줄 = 시작 자세(등을 둥글게 만 것, 등 가운데 ${sag(a).toFixed(1)}) · 둘째 줄 = 가슴 열기(${sag(b).toFixed(1)}) · 번호 점 ①은 둥근 등 위`); }
  ok(/서기/.test(c('hinge')[0]) && /숙이기/.test(c('hinge')[1]) && /서기/.test(c('hinge', 'hard')[0]) && /서기$/.test(c('singleLeg')[0]) && /한발로 서기/.test(c('singleLeg')[1]) && /뒤통수/.test(c('tRot')[0]) && /천장/.test(c('tRot')[1]) && /일직선/.test(c('sidePlank', 'hard')[0]) && /윗다리/.test(c('sidePlank', 'hard')[1]),
    '첫 줄은 시작 자세, 둘째 줄은 움직임(힙힌지: 서기 → 숙이기, 한발 밸런스: 서기 → 한발로, 네발 흉추 회전: 손은 뒤통수에 → 천장으로, 사이드 플랭크 다리 들기: 일직선 → 윗다리)');
}

// 설명 줄의 지문: 그림 자료(단계의 위치 t · 번호 점의 자리 · 흔한 실수의 글)는 설명의 첫 세 줄을 줄 번호로 가리킨다. 그래서 설명을 고치면 그림 자료도 다시 봐야 한다.
// (v7 통합 때 설명을 그림보다 나중에 고쳐, 등을 둥글게 만 그림 밑에 '네발 자세'가, 가슴을 연 그림 밑에 '등을 둥글게'가 떴다. 줄 두 개가 서로 바뀌어도 위의 시험들은 모른다)
// 아래 값이 다르다고 나오면: 그 운동을 실험실(tests/pose-lab.html?mode=teach&ids=…&g=m,f)에서 설명과 나란히 보고, 그림과 맞으면 그 값을 새 값으로 바꾼다
// 열쇠 = 운동 id(변형 동작은 id@난이도), 값 = 그 설명 첫 세 줄의 지문
{
  const print = (id, lv) => require('crypto').createHash('sha256').update(SC.exAt(id, lv).cues.slice(0, 3).join('\n')).digest('hex').slice(0, 6);
  const CUES = { ppt: '630168', 'ppt@hard': 'fc0159', breath9090: 'b27eb9', hipFlexor: 'bb2a56', bridge: '003162', 'bridge@hard': 'ff2cd0', reverseCrunch: '668a70', deadbug: '5c29ac', birdDog: '61617a', bear: '9ea363', 'bear@hard': 'a5ffb7',
    plank: '8d6ba1', 'plank@hard': '7eeab9', sidePlank: 'cb26a4', 'sidePlank@hard': '099912', pallof: '3ce6cf', 'pallof@hard': '0c5ace', catCow: '1dc083', singleLeg: '523408', 'singleLeg@hard': '187cb9', splitSquat: 'fda880', proneY: 'f0e4d5',
    openBook: '3a7567', hip9090: '89c59e', 'hip9090@hard': 'b87735', wgs: 'a4e7cc', hinge: '6c4a38', 'hinge@hard': '3f38b5', address: '928d2c', wrist: '55dcd1', sideAbd: 'fe84fc', wallSit: 'ce54fe', sldl: 'a204c0', rockback: '19d8ad',
    hipIR: '007043', tRot: 'a44272', child: 'a64697' };
  const now = {}; for (const id of Object.keys(SC.EX).filter(id => !SC.EX[id].retired)) for (const lv of LVS) { const x = SC.exAt(id, lv); if (lv === 'easy' || x.variant) now[lv === 'easy' ? id : id + '@' + lv] = print(id, lv); }
  const diff = [...new Set(Object.keys(now).concat(Object.keys(CUES)))].filter(k => now[k] !== CUES[k]);
  ok(Object.keys(now).length === 37 && !diff.length, '설명 줄이 그림을 확인한 때 그대로임(운동·변형 37가지)' + (diff.length ? ' ✗ 설명이 바뀐 운동: ' + diff.map(k => `${k} → '${now[k] || '없음'}'`).join(', ') + ' — 그림(단계 · 번호 점 · 실수 글)과 맞는지 보고 지문을 고쳐요' : ''));
}

ok(guideThrew === 0, 'guide()는 한 번도 throw하지 않음: ' + guideThrew);
console.log(fail ? `\n${fail}개 실패` : '\n모두 통과');
process.exit(fail ? 1 : 0);

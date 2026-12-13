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
      return (...a) => { calls[k] = (calls[k] || 0) + 1; for (const x of a) if (typeof x === 'number' && x !== x) calls.__nan = (calls.__nan || 0) + 1; return k.startsWith('create') ? grad : undefined; };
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
ok(['bridge', 'catCow', 'plank', 'hinge'].every(id => IDS.includes(id)), '네 가지 기본 꼴(브릿지·캣카우·플랭크·힙힌지)의 자세가 있음: ' + IDS.join());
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
ok(PA.has('bridge', 'hard') && PA.has('plank', 'hard') && PA.has('hinge', 'hard') && PA.has('catCow', 'hard'), '네 가지의 하드(한 발 브릿지 · 팔꿈치 멀리 · 손 머리 뒤)도 들어 있음');
// 그 운동의 그 난이도에 자세가 들어 있는 조합
const COMBOS = []; for (const id of IDS) for (const lv of LVS) if (PA.has(id, lv)) COMBOS.push([id, lv]);

// 3) 뼈 길이: t를 0에서 1까지 11번 나눠도 2% 안에서 그대로. 성별마다 정해진 길이와도 같음
const BONES = [['hip', 'w', 'pel'], ['w', 'r', 'lum'], ['r', 'c', 'tho'], ['c', 'nb', 'nk'], ['nb', 'hd', 'hd'], ['s', 'e', 'ua'], ['e', 'wr', 'fa'], ['s2', 'e2', 'ua'], ['e2', 'wr2', 'fa'], ['hip', 'k', 'th'], ['k', 'an', 'sh'], ['hip', 'k2', 'th'], ['k2', 'an2', 'sh']];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const frames = (id, lv, g, n, swap) => { const M = _.moveOf(id, lv, g), v = new Array(_.NV), out = []; for (let i = 0; i <= n; i++) out.push(_.solve(M, _.vecAt(M.keys, i / n, v), swap)); return { M, J: out }; };
{
  let worst = 0, where = '', nan = 0;
  for (const [id, lv] of COMBOS) for (const g of GS) for (const swap of [false, true]) {
    const { M, J } = frames(id, lv, g, 10, swap);
    const zOf = (b, k) => { const n = { e: 'aN', wr: 'aN', e2: 'aF', wr2: 'aF', k: 'lN', an: 'lN', k2: 'lF', an2: 'lF' }[b]; if (!n) return 1; const z = M.st.z[swap ? n[0] + (n[1] === 'N' ? 'F' : 'N') : n]; return z ? z[k === 'ua' || k === 'th' ? 0 : 1] : 1; }; // 카메라 쪽을 향한 마디는 정해진 비율만큼 짧게 보인다
    for (const [a, b, k] of BONES) for (const j of J) {
      const d = dist(j[a], j[b]), e = Math.abs(d / (M.R.L[k] * zOf(b, k)) - 1);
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
      for (const k in rad) { const under = j[k][1] + rad[k] - _.FLOOR; if (under > worst) { worst = under; where = `${id}/${lv}/${g} ${k}`; } }
      headLow = Math.max(headLow, j.hd[1] + 8.4 - _.FLOOR);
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
      for (const j of J) { const d = dist(j[e], [A[b], A[b + 1]]); if (d > slip) { slip = d; where = `${id}/${lv}/${g} ${e}`; } }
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

// 7) 비율·안내 자료·캐시 비우기
{
  ok(IDS.every(id => PA.aspect(id, 'easy', 'thumb') === 200 / 130) && PA.aspect('nope', 'easy', 'thumb') === 200 / 130 && PA.aspect() === 200 / 130, 'thumb 비율은 언제나 200/130 (없는 운동도)');
  const asp = COMBOS.map(([id, lv]) => [id + '/' + lv, PA.aspect(id, lv, 'live')]);
  ok(asp.every(([, a]) => typeof a === 'number' && a >= 1.3 && a <= 2.3), 'live 비율은 1.3~2.3: ' + asp.map(([k, a]) => k + ' ' + a).join(', '));
  ok(PA.aspect('bridge', 'easy', 'live') > PA.aspect('hinge', 'easy', 'live') && PA.aspect('plank', 'easy', 'live') > 1.9, '누운·엎드린 동작은 가로로 길게(위쪽 빈 곳을 잘라 몸이 크게 보임), 선 동작은 세로로 넉넉히');
  // 몸이 그림에 꽉 차게: 맞춘 뒤 키(또는 몸길이)가 그림 폭·높이의 절반을 넘는다
  let small = [];
  for (const [id, lv] of COMBOS) for (const g of GS) { const M = _.moveOf(id, lv, g), a = PA.aspect(id, lv, 'live'), W = 390, H = W / a, V = _.viewOf(M, W, H, 'live'), F = _.fitOf(M), fill = Math.max((F.x1 - F.x0) * V.s / W, (_.FLOOR - F.y0) * V.s / H); if (fill < 0.7) small.push(`${id}/${lv}/${g} ${fill.toFixed(2)}`); }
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

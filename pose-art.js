// 바로 자세 그림: 바로 투어의 골퍼(golf-art.js)와 같은 인물이 운동 자세를 보여 준다. app.js가 사용한다.
// 그림 파일 없이 캔버스로 그린다. 옆에서 본 몸에 뼈대를 세우고, 뼈 길이는 그대로 둔 채 각도만 바꿔 움직인다(팔다리가 늘어나지 않는다).
// 자세 좌표는 data.js의 틀과 같다: 200×130, 바닥 y = 120, 서면 키가 100쯤. 오른쪽을 바라보는 옆모습이 기준이다.
// 선·색·셀 채색은 골퍼 그림과 같다: 짙은 갈색 선, 기본색 + 그늘 한 톤 + 작은 하이라이트, 빛은 오른쪽 위에서.
window.PoseArt = (() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const dbg = e => { if (window.__pdebug) console.error(e); }; // 시험할 때만 오류를 보여 줌
  const RAD = Math.PI / 180, TAU = 6.2832, FLOOR = 120, CX = 100;
  // 옛 iOS 사파리(16 미만)에는 roundRect가 없음 (golf-art.js를 먼저 불렀다면 이미 채워져 있다)
  if (window.CanvasRenderingContext2D && !window.CanvasRenderingContext2D.prototype.roundRect) {
    window.CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      r = Math.max(0, Math.min(+(Array.isArray(r) ? r[2] : r) || 0, Math.abs(w) / 2, Math.abs(h) / 2));
      this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath();
    };
  }
  const K = 0.6; // 골퍼 그림의 1cm = 자세 틀의 0.6 (골퍼 키 170cm → 틀에서 102)

  /* ================================================================
     색과 몸 (golf-art.js의 LOOK·BODY와 같은 값. 그 파일은 고치지 않으므로 여기에 옮겨 적는다)
     색: [기본, 그늘, 하이라이트]
     ================================================================ */
  const INK = '#4a2d22', INK2 = '#2c1a15', LIME = '#cdf24a';
  const LOOK = {
    m: { skin: ['#ffe1c6', '#efb08f', '#fff3e2'], hair: ['#51352a', '#33211b', '#80573f'], top: ['#cdf24a', '#9cc62c', '#f1ffae'], trim: ['#ffffff', '#d6dbee'], bot: ['#3d4d80', '#29355f', '#6072ac'], hat: ['#37477f', '#242f5b', '#6072b4'], iris: ['#4b2f1f', '#94623a'], white: ['#ffffff', '#d3d9ee'], sole: ['#3b4058'], belt: ['#2b2233', '#1c1622'] },
    f: { skin: ['#ffe6d1', '#f3b698', '#fff6ec'], hair: ['#93552f', '#693923', '#d99c62'], top: ['#ffffff', '#d3d9ee', '#ffffff'], trim: ['#cdf24a', '#9cc62c'], bot: ['#3d4d80', '#29355f', '#6072ac'], hat: ['#ffffff', '#d3d9ee', '#ffffff'], iris: ['#5a3422', '#b0703e'], white: ['#ffffff', '#d3d9ee'], sole: ['#3b4058'], belt: ['#cdf24a', '#9cc62c'] }
  };
  // 뼈 길이(틀 단위, 남자). 골퍼의 비례를 옮긴 것: 허벅지·정강이 42cm, 고관절→목 밑 45cm, 위팔 29cm·아래팔 25cm, 목 밑→머리 중심 17cm
  // 척추는 골반(pel) → 허리(lum) → 등(tho) → 목(nk) → 머리(hd) 다섯 마디라서 등이 휘고 골반이 기우는 것이 보인다
  const BONE = { pel: 6.6, lum: 8.4, tho: 12, nk: 4.6, hd: 5.4, ua: 17.5, fa: 15, th: 25.2, sh: 25.2 };
  // 몸 굵기(반지름, 틀 단위). 팔 [어깨, 팔꿈치, 팔뚝, 손목] · 소매 [어깨, 끝, 길이 비율] · 다리 [골반, 무릎, 종아리, 발목]
  // tor = 몸통 단면 [배 쪽, 등 쪽] 다섯 곳: 허리띠, 허리, 갈비 아래, 가슴, 어깨 높이 / pv = 골반 [앞, 엉덩이, 아래]
  // 여자는 키가 4.5% 작고(s) 어깨·허리가 가늘다. 치마 대신 몸에 붙는 반바지(sht = [골반 쪽, 밑단, 길이 비율])
  const BODY = {
    m: { s: 1, arm: [2.9, 2.25, 2.45, 1.8], slv: [4, 3.55, 0.5], leg: [6, 4.1, 4.3, 3.1], neck: 2.5, hand: 2.45, tor: [[6, 5.6], [5.9, 5.1], [6.8, 5.9], [7.5, 6.8], [5.7, 6]], pv: [6, 7, 6.2], sh: [3.4, 0.6] },
    f: { s: 0.955, arm: [2.45, 1.85, 2, 1.45], slv: [3.2, 2.9, 0.34], leg: [5.1, 3.1, 3.3, 2], sht: [5.6, 4.9, 0.42], neck: 2.05, hand: 2.1, tor: [[5.3, 5.2], [4.6, 4.4], [5.5, 5], [6.8, 5.6], [4.9, 5.2]], pv: [5.3, 6.6, 5.8], sh: [3.25, 0.5] }
  };
  const HEAD_R = 8.4; // 머리(모자 포함)를 바닥에 뉘었을 때 중심의 높이
  const RIG = {};
  for (const g of ['m', 'f']) {
    const B = BODY[g], s = B.s, L = {}; for (const k in BONE) L[k] = BONE[k] * s;
    // h = 그 관절이 바닥에 닿아 있을 때의 높이. 자세를 적을 때 y 자리에 이름으로 쓴다(성별마다 굵기가 달라서)
    RIG[g] = { g, f: g === 'f', s, L, B, K: LOOK[g], h: { ank: 3.4 * s, toe: 5.5 * s, knee: B.leg[1], shin: Math.max(B.leg[3], 2.2 * s), wrist: B.arm[3] + 0.25, elbow: B.arm[1] + 0.15, back: B.tor[4][1] + 0.1, hip: B.pv[1] + 0.1 } };
  }

  /* ================================================================
     자세 표
     각도는 모두 '화면에서 그 뼈가 가리키는 방향'(도): 0 = 오른쪽, 90 = 위, 180 = 왼쪽, 270(-90) = 아래.
     절대 방향이라 바닥에 놓인 마디(머리·팔·정강이)는 몸통이 움직여도 그대로 있다. A에서 B로 갈 때 숫자를 그대로 잇기 때문에
     170 → 190처럼 이어지게 적는다(-170으로 적으면 반대로 돈다).
       sp: [골반, 허리, 등, 목, 머리]  고관절→허리띠, 허리띠→갈비 아래, 갈비 아래→목 밑, 목 밑→뒤통수 밑, 뒤통수 밑→머리 중심
       sh: [앞, 위]                    어깨 관절을 가슴에서 내민 만큼(등을 말면 앞으로, 가슴을 열면 뒤로)
       hip: [x, y]                     고관절 자리. 또는
       pin: [관절, x, y]               그 관절을 그 자리에 고정(몸 전체를 옮겨 맞춘다). 관절: hip w r c s e wr k an
       aN·aF: 가까운·먼 팔            [위팔, 아래팔, 손] 각도, 또는 { to: [x, y](손목), bend, hand } → 두 마디 IK
                                       reach: 1 = 곧게 편 팔로 바닥을 짚는다(어깨뼈가 움직여 길이를 맞춘다), flat: 1 = 손바닥을 바닥에
                                       각도로 적으면서 다른 것도 정하려면 { a: [각도…], hand, z }. z: [첫 마디, 둘째 마디] = 카메라 쪽을 향해
                                       짧아 보이는 비율(옆에서 본 '팔꿈치를 벌려 머리 뒤에 둔 손'). 동작 내내 같은 값이라 늘었다 줄지 않는다
       lN·lF: 가까운·먼 다리          [허벅지, 정강이, 발, 발가락] 각도, 또는 { to: [x, y](발목), bend, foot, toe } → 두 마디 IK
     x·y는 남자 기준 틀 좌표(여자는 바닥 가운데를 중심으로 줄여 쓴다). y 자리에 'ank'·'knee'·'wrist'… 를 쓰면 그 관절이 바닥에 닿는 높이.
     손·발 각도를 비우면 아래팔·정강이를 따른다(발은 정강이와 직각). aF·lF를 비우면 가까운 쪽을 따라 한다(IK 다리는 조금 앞에).
     B에는 A와 달라지는 것만 적는다. keys: [[t, {…}]] 로 중간 자세를 끼울 수 있다(곧게 가지 않는 동작).
     order: 겹치는 순서(먼저 적은 것이 뒤). 기본 'aF lF T lN H aN' (T 몸통, H 머리, l 다리, a 팔 / N 가까운 쪽, F 먼 쪽)
     alt: 1 = 좌우를 번갈아 하는 동작(홀수 번에는 가까운 쪽과 먼 쪽 팔다리를 바꿔 그린다)
     normal·hard: { A, B, … } = 그 난이도에서 동작이 달라질 때(data.js의 변형 동작). 기본 동작의 A·B에 덮어쓴다
     steps: [[t, 설명 줄 번호], …] = 익히기 화면에서 멈출 곳(guide가 돌려준다). bad: 흔한 실수(다음 작업에서 채운다)
     ================================================================ */
  const POSES = {
    // 글루트 브릿지: 어깨는 바닥에 둔 채 엉덩이를 들어 어깨-골반-무릎이 한 줄. 발은 제자리(IK), 머리와 팔은 바닥에 그대로
    bridge: {
      steps: [[0, 0], [0.5, 1], [1, 2]],
      A: { pin: ['c', 76, 'back'], sp: [188.5, 182.5, 179.5, 150, 175], aN: [-13.6, -1.3, 0], lN: { to: [128, 'ank'], foot: 0 } },
      B: { sp: [209, 206, 199, 150, 175], aN: [-17.4, -1.3, 0] },
      // 한 발 브릿지: 먼 쪽 다리를 펴서 두 허벅지를 나란히 둔 채 든다. 번갈아 하므로 홀수 번에는 가까운 다리를 편다
      hard: { alt: 1, A: { lF: [50.8, 50.8] }, B: { lF: [26.5, 26.5] } }
    },
    // 캣카우: A = 등을 둥글게 말고 골반 말기(고개 숙임), B = 가슴을 앞으로 열기(등 전체가 고르게, 고개는 앞). 무릎과 손은 제자리
    catCow: {
      steps: [[0, 0], [1, 1], [1, 2]],
      A: { pin: ['k', 97.8, 'knee'], sp: [62, 32, -11, -24, -36], aN: { to: [119.5, 'wrist'], hand: 0, flat: 1, reach: 1 }, lN: [270, 181.5, 180] },
      B: { sp: [-4, 6, 28, 42, 60] }
    },
    // 플랭크(골반 말기): A = 허리가 살짝 꺾인 보통 플랭크, B = 엉덩이를 조여 골반을 만 플랭크. 발끝은 제자리, 팔꿈치는 어깨 아래
    plank: {
      steps: [[0, 0], [1, 1], [1, 2]],
      A: { pin: ['an', 58, 'toe'], sp: [1, 10, 21, 13, 21], sh: [-0.4, 0], aN: { to: [146.6, 'wrist'], hand: 0, flat: 1 }, aF: { to: [149, 'wrist'], hand: 0, flat: 1 }, lN: [191.2, 191.2, 300, 58] },
      B: { sp: [21, 14, 8, 10, 18], sh: [0.6, 0] },
      // 팔꿈치 멀리: 팔꿈치를 어깨보다 한 뼘 앞에. 어깨가 낮아지고 몸이 바닥과 더 나란해진다(지렛대가 길어짐)
      hard: { A: { sp: [-3, 6, 17, 22, 32], aN: { to: [158, 'wrist'], hand: 0, flat: 1 }, aF: { to: [160.4, 'wrist'], hand: 0, flat: 1 }, lN: [188, 188, 297, 58] }, B: { sp: [17, 10, 4, 19, 29] } }
    },
    // 힙힌지: 엉덩이를 뒤로 밀며 등을 곧게 편 채 숙인다. 무릎은 살짝만, 정강이는 거의 수직. 발은 제자리(IK)
    hinge: {
      steps: [[0.5, 0], [1, 1], [0.25, 2]],
      A: { hip: [97.6, 66.4], sp: [88, 91, 89, 80, 90], aN: [271, 281], lN: { to: [97, 'ank'], foot: 0 } },
      B: { hip: [89, 68], sp: [38, 34, 32, 30, 38], aN: [268, 274] },
      // 손 머리 뒤: 팔꿈치를 옆으로 벌리므로 옆에서 보면 위팔이 짧게 보인다(z). 팔은 몸통과 함께 돈다
      hard: { A: { aN: { a: [100, 137, 115], z: [0.34, 0.55] } }, B: { aN: { a: [45, 82, 60] } } }
    }
  };

  /* ================================================================
     자세 풀기: 표 → 숫자 줄(v) → 관절 자리
     v = [자리 x·y, 척추 5, 어깨 2, 가까운 팔 4, 먼 팔 4, 가까운 다리 4, 먼 다리 4]
     팔다리 4칸: 각도로 적었으면 [첫 마디, 둘째 마디, 손·발, 발가락], IK면 [목표 x, y, 손·발, 발가락]
     ================================================================ */
  const NV = 25, LIMB = { aN: 9, aF: 13, lN: 17, lF: 21 }, FAR = { aN: 'aF', lN: 'lF' };
  const posOf = (R, p) => [CX + (p[0] - CX) * R.s, typeof p[1] === 'string' ? FLOOR - (R.h[p[1]] || 0) : FLOOR + (p[1] - FLOOR) * R.s];
  // 자세 한 장(src)을 v에 덮어쓴다. st = 그 동작에서 바뀌지 않는 것(고정 관절, IK 여부, 굽는 쪽, 손 모양)
  function put(R, st, v, src, first) {
    if (src.hip) { const p = posOf(R, src.hip); v[0] = p[0]; v[1] = p[1]; if (first) st.pin = null; }
    if (src.pin) { const p = posOf(R, [src.pin[1], src.pin[2]]); v[0] = p[0]; v[1] = p[1]; if (first) st.pin = src.pin[0]; }
    if (src.sp) for (let i = 0; i < 5; i++) if (src.sp[i] != null) v[2 + i] = src.sp[i];
    if (src.sh) { v[7] = src.sh[0] * R.s; v[8] = src.sh[1] * R.s; }
    const limb = (name, o, dx) => {
      const b = LIMB[name], arr = Array.isArray(o) ? o : o.a;
      if (first) { st.ik[name] = !arr; st.bend[name] = o.bend || (name[0] === 'a' ? 1 : -1); st.flat[name] = o.flat; st.reach[name] = !arr && !!o.reach; st.z[name] = o.z || null; }
      if (arr) { for (let i = 0; i < 4; i++) if (arr[i] != null) v[b + i] = arr[i]; }
      else if (o.to) { const p = posOf(R, o.to); v[b] = p[0] + dx * R.s; v[b + 1] = p[1]; }
      const end = name[0] === 'a' ? o.hand : o.foot; if (end != null) v[b + 2] = end; if (o.toe != null) v[b + 3] = o.toe;
    };
    for (const n in FAR) {
      const f = FAR[n];
      if (first) st.auto[f] = !src[f];
      if (src[n]) { limb(n, src[n], 0); if (st.auto[f]) limb(f, src[n], n === 'lN' ? 3.4 : 2); }
      if (src[f]) limb(f, src[f], 0);
    }
    return v;
  }
  // 동작 하나를 그 성별의 몸에 맞춰 풀어 둔다: 키(시각 t, 숫자 줄 v) 목록과 바뀌지 않는 것들
  function compile(P, g) {
    const R = RIG[g], st = { pin: null, ik: {}, bend: {}, flat: {}, reach: {}, z: {}, auto: {} }, v0 = new Array(NV).fill(0);
    v0[0] = CX; v0[1] = FLOOR - 53.8 * R.s; [88, 91, 89, 80, 90].forEach((a, i) => { v0[2 + i] = a; });
    for (const n in LIMB) { v0[LIMB[n]] = 270; v0[LIMB[n] + 1] = 270; v0[LIMB[n] + 2] = NaN; }
    const A = put(R, st, v0, P.A || {}, true), B = put(R, st, A.slice(), P.B || {}, false), keys = [{ t: 0, v: A }];
    for (const [t, src] of (P.keys || []).slice().sort((a, b) => a[0] - b[0])) if (t > 0 && t < 1) keys.push({ t, v: put(R, st, A.map((a, i) => lerp(a, B[i], t)), src, false) });
    keys.push({ t: 1, v: B });
    return { R, st, keys, order: (P.order || 'aF lF T lN H aN').split(' '), alt: !!P.alt };
  }
  // 키 사이를 잇는다. 키가 둘이면 곧게, 셋 이상이면 키를 지날 때 빠르기가 끊기지 않는 3차 곡선(방향이 바뀌는 키에서는 멈췄다 간다)
  function vecAt(keys, t, out) {
    const n = keys.length;
    if (n === 2 || t <= 0 || t >= 1) { const a = keys[0].v, b = keys[n - 1].v; for (let i = 0; i < NV; i++) out[i] = t <= 0 ? a[i] : t >= 1 ? b[i] : a[i] + (b[i] - a[i]) * t; return out; }
    let j = 0; while (j < n - 2 && t > keys[j + 1].t) j++;
    const K0 = keys[j - 1], K1 = keys[j], K2 = keys[j + 1], K3 = keys[j + 2], d1 = K2.t - K1.t || 1, d0 = K0 ? K1.t - K0.t || 1 : 0, d2 = K3 ? K3.t - K2.t || 1 : 0;
    const u = (t - K1.t) / d1, u2 = u * u, u3 = u2 * u, h1 = 2 * u3 - 3 * u2 + 1, h2 = u3 - 2 * u2 + u, h3 = 3 * u2 - 2 * u3, h4 = u3 - u2;
    for (let i = 0; i < NV; i++) {
      const b = K1.v[i], c = K2.v[i], w = c - b; let m1 = w, m2 = w;
      if (K0) { const a = K0.v[i]; m1 = (b - a) * w <= 0 ? 0 : ((b - a) / d0 * d1 + w / d1 * d0) / (d0 + d1) * d1; }
      if (K3) { const d = K3.v[i]; m2 = (d - c) * w <= 0 ? 0 : (w / d1 * d2 + (d - c) / d2 * d1) / (d1 + d2) * d1; }
      out[i] = h1 * b + h2 * m1 + h3 * c + h4 * m2;
    }
    return out;
  }
  const dir = a => [Math.cos(a * RAD), -Math.sin(a * RAD)];
  const ant = d => [-d[1], d[0]]; // 몸의 앞쪽(배·얼굴 쪽): 뼈 방향에서 화면 시계 방향으로 90도. 서 있으면 오른쪽, 누우면 위, 엎드리면 아래
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
  const mid = (a, b, t = 0.5) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const ang = (a, b) => Math.atan2(a[1] - b[1], b[0] - a[0]) / RAD; // a에서 b를 보는 방향(도)
  // 두 마디 IK: a에서 목표 b까지 길이 l1·l2인 두 뼈를 놓는다. s = 가운데 관절이 꺾이는 쪽. 닿지 않으면 뻗을 수 있는 데까지만(뼈는 늘어나지 않는다)
  function ik(a, b, l1, l2, s) {
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1e-6, dd = clamp(d, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3), ux = dx / d, uy = dy / d;
    const x = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd), y = Math.sqrt(Math.max(0, l1 * l1 - x * x)) * s;
    return [[a[0] + ux * x - uy * y, a[1] + uy * x + ux * y], [a[0] + ux * dd, a[1] + uy * dd]];
  }
  // 숫자 줄 → 관절 자리. swap = 가까운 쪽과 먼 쪽의 팔다리를 바꿔 그림(번갈아 하는 동작의 홀수 번)
  // 돌려주는 것: hip w r c nb hd(척추), s e wr · s2 e2 wr2(팔), k an · k2 an2(다리), 손·발 각도, 몸통 마디의 방향
  function solve(M, v, swap) {
    const R = M.R, L = R.L, st = M.st, J = {};
    const d0 = dir(v[2]), d1 = dir(v[3]), d2 = dir(v[4]), n2 = ant(d2);
    J.hip = st.pin ? [0, 0] : [v[0], v[1]];
    J.w = add(J.hip, d0, L.pel); J.r = add(J.w, d1, L.lum); J.c = add(J.r, d2, L.tho);
    J.nb = add(J.c, dir(v[5]), L.nk); J.hd = add(J.nb, dir(v[6]), L.hd);
    J.s = add(add(J.c, d2, -R.B.sh[0] + v[8]), n2, R.B.sh[1] + v[7]); J.s2 = J.s;
    const src = n => (swap ? (n[1] === 'N' ? n[0] + 'F' : n[0] + 'N') : n); // 바꿔 그릴 때는 반대쪽 칸을 읽는다
    const limbs = [['aN', 's', 'e', 'wr', L.ua, L.fa], ['aF', 's2', 'e2', 'wr2', L.ua, L.fa], ['lN', 'hip', 'k', 'an', L.th, L.sh], ['lF', 'hip', 'k2', 'an2', L.th, L.sh]];
    for (const q of limbs) { const z = st.z[src(q[0])]; if (z) { q[4] *= z[0]; q[5] *= z[1]; } } // 카메라 쪽으로 향한 마디는 그만큼 짧아 보인다(동작 내내 같은 비율)
    for (const [n, a, m, e, l1, l2] of limbs) if (!st.ik[src(n)]) { const b = LIMB[src(n)]; J[m] = add(J[a], dir(v[b]), l1); J[e] = add(J[m], dir(v[b + 1]), l2); }
    if (st.pin && J[st.pin]) { const q = J[st.pin], dx = v[0] - q[0], dy = v[1] - q[1]; for (const k in J) J[k] = [J[k][0] + dx, J[k][1] + dy]; } // 고정한 관절이 제자리에 오도록 몸 전체를 옮긴다
    for (const [n, a, m, e, l1, l2] of limbs) if (st.ik[src(n)]) {
      const b = LIMB[src(n)], to = [v[b], v[b + 1]];
      if (st.reach[src(n)]) { // 바닥을 짚은 곧은 팔: 어깨뼈를 내밀거나 당겨서(가슴의 앞뒤 방향으로) 팔 길이가 딱 맞게 한다. 캣카우에서 등이 오르내려도 손은 제자리, 팔은 곧게
        const S = J[a], ex = S[0] - to[0], ey = S[1] - to[1], La = l1 + l2 - 0.02, p = n2[0] * ex + n2[1] * ey, q = p * p - (ex * ex + ey * ey - La * La), w = q > 0 ? Math.sqrt(q) : 0;
        J[a] = add(S, n2, clamp(Math.abs(-p + w) < Math.abs(-p - w) ? -p + w : -p - w, -3 * R.s, 3.5 * R.s));
      }
      const r = ik(J[a], to, l1, l2, st.bend[src(n)]); J[m] = r[0]; J[e] = r[1];
    }
    // 머리가 바닥 밑으로 내려가면(누운 자세, 머리 크기는 남녀가 같다) 바닥 위에 얹는다: 목 두 마디를 다시 놓는다
    if (J.hd[1] > FLOOR - HEAD_R) { const r = ik(J.c, [J.hd[0], FLOOR - HEAD_R], L.nk, L.hd, (J.nb[0] - J.c[0]) * (J.hd[1] - J.c[1]) - (J.nb[1] - J.c[1]) * (J.hd[0] - J.c[0]) > 0 ? -1 : 1); J.nb = r[0]; J.hd = r[1]; }
    // 손·발 방향: 비웠으면 아래팔을 따르고, 발은 정강이와 직각
    const end = (n, m, e, foot) => { const b = LIMB[src(n)], a = v[b + 2]; return a === a ? a : ang(J[m], J[e]) + (foot ? 90 : 0); };
    J.hN = end('aN', 'e', 'wr'); J.hF = end('aF', 'e2', 'wr2'); J.fN = end('lN', 'k', 'an', 1); J.fF = end('lF', 'k2', 'an2', 1);
    J.tN = v[LIMB[src('lN')] + 3] || 0; J.tF = v[LIMB[src('lF')] + 3] || 0;
    J.flatN = st.flat[src('aN')]; J.flatF = st.flat[src('aF')];
    J.d0 = d0; J.d1 = d1; J.d2 = d2;
    return J;
  }
  // 그 운동(그 난이도)의 자세 표. 변형 동작(이름이 달라지는 하드 등)은 그 난이도 칸에 따로 적은 것만 쓴다
  const lvOf = l => (l === 'normal' || l === 'hard' ? l : 'easy');
  function tableOf(id, lv) {
    const P = typeof id === 'string' && Object.prototype.hasOwnProperty.call(POSES, id) ? POSES[id] : null; if (!P) return null;
    const key = lvOf(lv), SC = window.SC, x = SC && SC.exAt && SC.EX && SC.EX[id] ? SC.exAt(id, key) : null;
    if (!x || !x.variant) return { P, key: 'easy' };
    const V = P[key]; if (!V) return null;
    return { P: { A: Object.assign({}, P.A, V.A), B: Object.assign({}, P.B, V.B), keys: V.keys || P.keys, order: V.order || P.order, alt: V.alt == null ? P.alt : V.alt, steps: V.steps || P.steps, bad: V.bad || P.bad }, key }; // 변형은 기본 동작에서 달라지는 것만 적는다
  }
  let moves = {}, fits = {};
  function moveOf(id, lv, g) {
    const T = tableOf(id, lv); if (!T) return null;
    const k = id + '|' + T.key + '|' + g; return moves[k] || (moves[k] = Object.assign(compile(T.P, g), { key: k }));
  }
  // 그 동작이 차지하는 자리(틀 좌표): 처음부터 끝까지 몸이 지나는 범위. 그림을 이 범위에 맞춰 키운다(누운 동작이 작아 보이지 않게)
  const tmpV = new Array(NV);
  function fitOf(M) {
    if (fits[M.key]) return fits[M.key];
    let x0 = 1e9, x1 = -1e9, y0 = 1e9;
    for (let i = 0; i <= 8; i++) {
      const J = solve(M, vecAt(M.keys, i / 8, tmpV), false);
      for (const k of ['hip', 'w', 'r', 'c', 's', 'e', 'wr', 'e2', 'wr2', 'k', 'an', 'k2', 'an2']) { const p = J[k], r = k[0] === 'a' ? 7 : 6; x0 = Math.min(x0, p[0] - r); x1 = Math.max(x1, p[0] + r); y0 = Math.min(y0, p[1] - r); }
      x0 = Math.min(x0, J.hd[0] - 14); x1 = Math.max(x1, J.hd[0] + 14); y0 = Math.min(y0, J.hd[1] - 13); // 머리는 챙까지 넉넉히
      if (M.R.f) for (const p of ponyNodes(J)) { x0 = Math.min(x0, p[0] - 3); x1 = Math.max(x1, p[0] + 3); y0 = Math.min(y0, p[1] - 3); }
    }
    return (fits[M.key] = { x0, x1, y0 });
  }

  /* ================================================================
     그리기 도구 (golf-art.js와 같은 방식: 먹색으로 조금 크게 칠하고 그 위에 색을 덮어 바깥 선만 남긴다)
     ================================================================ */
  let LT = [0.62, -0.78]; // 빛이 오는 쪽. 좌우를 뒤집어 그릴 때는 x를 뒤집어 둔다(화면에서는 언제나 오른쪽 위)
  const nrm = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1; return [-dy / L, dx / L]; };
  function seg(c, a, b, ra, rb, capA = 1, capB = 1) {
    const n = nrm(a, b);
    c.moveTo(a[0] - n[0] * ra, a[1] - n[1] * ra); c.lineTo(b[0] - n[0] * rb, b[1] - n[1] * rb); c.lineTo(b[0] + n[0] * rb, b[1] + n[1] * rb); c.lineTo(a[0] + n[0] * ra, a[1] + n[1] * ra); c.closePath();
    if (capA) { c.moveTo(a[0] + ra, a[1]); c.arc(a[0], a[1], ra, 0, TAU); }
    if (capB) { c.moveTo(b[0] + rb, b[1]); c.arc(b[0], b[1], rb, 0, TAU); }
  }
  // 마디 여러 개를 한 덩어리로. caps: 1 = 시작이 둥글게, 2 = 끝이 둥글게. only: 1 = 선만, 2 = 색만(다른 덩어리와 한데 두를 때)
  function tube(c, pts, rs, col, lw, caps = 3, only = 0) {
    const n = pts.length - 1;
    for (let pass = lw && only !== 2 ? 0 : 1; pass < (only === 1 ? 1 : 2); pass++) {
      const g = pass ? 0 : lw; c.fillStyle = pass ? col : INK; c.beginPath();
      for (let i = 0; i < n; i++) {
        let a = pts[i], b = pts[i + 1]; const ca = i > 0 || caps & 1, cb = i < n - 1 || caps & 2;
        if (g && (!ca || !cb)) { const m = nrm(a, b), d = [m[1], -m[0]]; if (!ca) a = add(a, d, -g); if (!cb) b = add(b, d, g); }
        seg(c, a, b, rs[i] + g, rs[i + 1] + g, ca, cb);
      }
      c.fill();
    }
  }
  // 셀 채색한 마디: 그늘색으로 통째로 칠하고, 빛 쪽으로 조금 밀고 조금 가늘게 한 덩어리를 기본색으로 덮는다
  // → 빛 반대쪽 가장자리를 따라 그늘이 남고, 무릎·팔꿈치가 깊이 꺾여도 끊기거나 튀어나오지 않는다. hi = 빛 쪽 가장자리 안쪽의 밝은 줄
  const SH = 0.3;
  function celTube(c, pts, rs, col, dark, lw, caps = 3, only = 0, hi, root) {
    tube(c, pts, rs, dark || col, lw, caps, only);
    if (only === 1 || !dark) return;
    const n = pts.length - 1, q = [], r2 = [];
    for (let i = 0; i <= n; i++) {
      let sx = LT[0], sy = LT[1];
      if ((i === 0 && !(caps & 1)) || (i === n && !(caps & 2))) { const a = pts[i ? i - 1 : 0], b = pts[i ? i : 1], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, d = (sx * dx + sy * dy) / l; sx -= dx / l * d; sy -= dy / l * d; } // 반듯하게 잘린 끝에서는 옆으로만 민다
      const k = i || !root ? SH : 0; // root = 같은 색 몸(골반)에 이어지는 뿌리: 거기서는 그늘 없이 한 덩어리로
      q.push([pts[i][0] + sx * rs[i] * k, pts[i][1] + sy * rs[i] * k]); r2.push(rs[i] * (1 - k));
    }
    tube(c, q, r2, col, 0, caps);
    if (hi) { c.fillStyle = hi; c.beginPath(); for (let i = 0; i < n; i++) { const t0 = i ? 0 : 0.28, t1 = i === n - 1 ? 0.7 : 1, ra = lerp(rs[i], rs[i + 1], t0), rb = lerp(rs[i], rs[i + 1], t1); seg(c, add(mid(pts[i], pts[i + 1], t0), LT, ra * 0.66), add(mid(pts[i], pts[i + 1], t1), LT, rb * 0.66), ra * 0.11, rb * 0.11); } c.fill(); }
  }
  // 점들을 지나는 부드러운 곡선(캣멀-롬)의 i0~i1 구간을 지금 경로에 잇는다. 같은 점 목록을 쓰면 바깥 선과 그늘의 가장자리가 똑같이 겹친다
  function curve(c, p, i0, i1, move) {
    const n = p.length, st = i1 > i0 ? 1 : -1;
    if (move) c.moveTo(p[i0][0], p[i0][1]);
    for (let i = i0; i !== i1; i += st) {
      const a = p[clamp(i - st, 0, n - 1)], b = p[i], d = p[i + st], e = p[clamp(i + 2 * st, 0, n - 1)];
      c.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]);
    }
  }
  // 원의 그늘(잘라 내기 없이): 같은 크기의 원을 빛 쪽으로 d만큼 밀었을 때 가려지지 않는 초승달
  function crescent(c, cx, cy, r, L, d, col) {
    const p = Math.atan2(L[1], L[0]), a = Math.acos(clamp(d / (2 * r), 0, 1));
    c.fillStyle = col; c.beginPath(); c.arc(cx, cy, r, p + a, p - a + TAU); c.arc(cx + L[0] * d, cy + L[1] * d, r, p + Math.PI + a, p + Math.PI - a, true); c.fill();
  }
  // 둥근 덩어리의 그늘: path가 그린 모양 안에서, 빛 쪽으로 민 원의 바깥만 어둡게 → 빛 반대쪽에 초승달이 남는다
  function moon(c, path, cx, cy, r, L, d, col) {
    c.save(); c.beginPath(); path(); c.clip(); c.fillStyle = col; c.beginPath(); c.rect(cx - 4 * r, cy - 4 * r, 8 * r, 8 * r);
    c.moveTo(cx + L[0] * d + r, cy + L[1] * d); c.arc(cx + L[0] * d, cy + L[1] * d, r, 0, TAU); c.fill('evenodd'); c.restore();
  }

  /* ================================================================
     옆모습 머리: 골퍼의 앞모습 머리와 같은 사람(같은 눈·눈썹·입·볼, 같은 머리 모양, 남 = 남색 캡, 여 = 흰 바이저와 포니테일)
     머리 좌표: 중심이 원점, 단위는 골퍼와 같은 cm. +x가 얼굴 앞, +y가 턱 쪽. 몸이 누우면 머리도 함께 돈다
     ================================================================ */
  function facePath(c) {
    c.moveTo(-3.4, -11.2);
    c.bezierCurveTo(4, -15.4, 11.7, -11.2, 11.9, -4.2); // 이마
    c.quadraticCurveTo(12, -0.6, 11.4, 1.7); // 콧등으로
    c.quadraticCurveTo(12.3, 3.5, 13.5, 4.9); // 코끝(작고 둥글게)
    c.quadraticCurveTo(13.7, 6.5, 11.7, 6.8); // 코 밑
    c.quadraticCurveTo(11.1, 8.5, 11.5, 10); // 입 언저리
    c.bezierCurveTo(11.4, 12.5, 9.7, 13.9, 7.2, 13.8); // 턱
    c.bezierCurveTo(2.4, 13.5, -2.6, 10.7, -4.2, 6.2); // 턱선 → 귀 밑
    c.bezierCurveTo(-5.4, 1.5, -5.6, -6.6, -3.4, -11.2); // 귀 뒤 머리선
    c.closePath();
  }
  // 포니테일: 묶은 곳에서 머리 곡면을 따라 아래로 넘어간 뒤 늘어진다(중력). 누워 있으면 바닥에 얹혀 머리 위쪽으로 흘러내린다. 틀 좌표
  // 돌려주는 것 = 묶은 곳과 마디 세 개. 머리가 어느 쪽으로 돌아도 끊기지 않고 이어지게, 방향을 조건으로 가르지 않고 섞어서 정한다
  const PONY_R = [1.4, 2.7, 2.35, 0.45];
  function ponyNodes(J) {
    const ux = J.hd[0] - J.nb[0], uy = J.hd[1] - J.nb[1], a = Math.atan2(ux, -uy), ca = Math.cos(a), sa = Math.sin(a);
    const out = [-0.79 * ca + 0.61 * sa, -0.79 * sa - 0.61 * ca], nape = [-0.61 * ca - 0.79 * sa, -0.61 * sa + 0.79 * ca]; // 묶은 곳에서 머리 바깥 쪽, 곡면을 따라 목덜미 쪽
    const tn = [-out[1] * out[0] + nape[0] * 0.2, 1 - out[1] * out[1] + nape[1] * 0.2], sd = Math.abs(out[0]); // tn = 중력을 머리 곡면에 눕힌 방향 + 목덜미 쪽으로 살짝
    const L = [4.3, 6.6, 7.5], W = [[0.25 + 0.6 * sd, 0.45, 0.05 + 0.3 * (1 - sd)], [0.12, 0.6, 1], [0, 0.03, 1]];
    const q = [[J.hd[0] + (-12.2 * ca + 9.4 * sa) * K, J.hd[1] + (-12.2 * sa - 9.4 * ca) * K]], side = Math.abs(sa) > 0.3 ? Math.sign(sa) : Math.sign(out[0]) || -1;
    for (let i = 0; i < 3; i++) {
      const p = q[i]; let dx = out[0] * W[i][0] + tn[0] * W[i][1], dy = out[1] * W[i][0] + tn[1] * W[i][1] + W[i][2]; const l = Math.hypot(dx, dy) || 1; dx = dx / l * L[i]; dy = dy / l * L[i];
      // 머리를 뚫고 지나가지 않게: 머리 안에 들어온 마디는 머리 둘레로 밀어낸다(뒤통수 쪽으로 조금 치우쳐서). 고개를 숙여도 머리 뒤로 흘러내린 채 보인다
      const hx = J.hd[0] - 0.7 * ca + 1.2 * sa, hy = J.hd[1] - 0.7 * sa - 1.2 * ca, rr = 7.9 + PONY_R[i + 1] * 0.7; let vx = p[0] + dx - hx, vy = p[1] + dy - hy;
      if (vx * vx + vy * vy < rr * rr) { vx -= ca * 2.2; vy -= sa * 2.2; const vl = Math.hypot(vx, vy) || 1; dx = hx + vx / vl * rr - p[0]; dy = hy + vy / vl * rr - p[1]; }
      const yMax = FLOOR - PONY_R[i + 1] - 0.3;
      if (p[1] + dy > yMax) { dy = Math.max(-L[i], yMax - p[1]); dx = side * Math.sqrt(Math.max(0, L[i] * L[i] - dy * dy)); } // 바닥에 닿으면 바닥을 따라 정수리 쪽으로 눕는다
      q.push([p[0] + dx, p[1] + dy]);
    }
    return q;
  }
  function ponytail(c, J, Kc, lw, lod) {
    const q = ponyNodes(J), R = PONY_R;
    const ctl = [q[0], q[0], q[1], q[2], q[3], q[3]], pts = [], rs = [], cr = (a, b, d, e, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * b + (-a + d) * t + (2 * a - 5 * b + 4 * d - e) * t2 + (-a + 3 * b - 3 * d + e) * t3); };
    for (let i = 0; i <= 6; i++) { const u = i / 2, j = Math.min(2, u | 0), w = u - j, e = w * w * (3 - 2 * w); pts.push([cr(ctl[j][0], ctl[j + 1][0], ctl[j + 2][0], ctl[j + 3][0], w), cr(ctl[j][1], ctl[j + 1][1], ctl[j + 2][1], ctl[j + 3][1], w)]); rs.push(lerp(R[j], R[j + 1], e)); }
    tube(c, pts, rs, Kc.hair[0], lw);
    if (lod > 1) { c.fillStyle = Kc.hair[1]; c.beginPath(); for (let i = 2; i < 6; i++) seg(c, add(pts[i], LT, -0.75), add(pts[i + 1], LT, -0.6), rs[i] * 0.5, rs[i + 1] * 0.5); c.fill(); } // 빛 반대쪽 그늘
    tube(c, [q[0], pts[1]], [1.6, 1.75], Kc.trim[0], lw); // 머리끈
  }
  function headSide(c, J, R, lw, lod) {
    const f = R.f, Kc = R.K, [sk, skD] = Kc.skin, [hr, hrD, hrL] = Kc.hair, [ht, htD, htL] = Kc.hat;
    const ux = J.hd[0] - J.nb[0], uy = J.hd[1] - J.nb[1], a = Math.atan2(ux, -uy), ca = Math.cos(a), sa = Math.sin(a);
    const L = [LT[0] * ca + LT[1] * sa, -LT[0] * sa + LT[1] * ca]; // 머리 좌표에서 본 빛의 방향
    if (f) ponytail(c, J, Kc, lw, lod);
    c.save(); c.translate(J.hd[0], J.hd[1]); c.rotate(a); c.scale(K, K);
    const w = lw / K, ce = f ? -5.6 : -5.2; // ce = 모자 아랫단
    c.strokeStyle = INK; c.lineWidth = w; c.lineJoin = c.lineCap = 'round';
    // 뒤통수(머리카락)
    const skull = () => { c.moveTo(11.5, -2); c.ellipse(-1.2, -2, 12.7, 12.7, 0, 0, TAU); };
    c.fillStyle = hr; c.beginPath(); skull(); c.fill(); if (lod > 1) crescent(c, -1.2, -2, 12.7, L, 3.6, hrD); c.beginPath(); skull(); c.stroke();
    if (!f && lod > 1) { c.beginPath(); for (let i = 0; i < 3; i++) { const q = 2.2 + i * 0.3, x = -1.2 + Math.cos(q) * 12.3, y = -2 + Math.sin(q) * 12.3; c.moveTo(x + 1.6, y - 1.8); c.lineTo(x - 2.2, y + 3.2); c.lineTo(x + 2.6, y + 1.4); } c.fillStyle = hr; c.fill(); c.stroke(); } // 뒷머리 끝이 삐죽
    // 얼굴
    c.fillStyle = sk; c.beginPath(); facePath(c); c.fill();
    if (lod > 1) {
      moon(c, () => facePath(c), 3.5, 1, 12.2, L, 2.6, skD); // 빛 반대쪽 뺨·턱의 그늘
      c.fillStyle = skD; c.beginPath(); c.ellipse(5.2, ce + 1.2, 6.8, 2.6, 0, 0, 3.1416); c.fill(); // 모자 그늘이 이마에
    }
    c.lineWidth = w; c.beginPath(); facePath(c); c.stroke();
    // 귀
    c.fillStyle = sk; c.lineWidth = w * 0.9; c.beginPath(); c.ellipse(-4.3, 2.7, 2.3, 3.4, 0, 0, TAU); c.fill(); c.stroke();
    if (lod > 1) { c.strokeStyle = 'rgba(160,92,70,.7)'; c.lineWidth = 0.7; c.beginPath(); c.arc(-4.1, 2.9, 1.3, 2.2, 5.2); c.stroke(); c.strokeStyle = INK; }
    // 눈(하나만 보인다) · 눈썹 · 볼 · 입: 골퍼와 같은 모양을 옆에서 본 폭으로
    const EX = (f ? 3.05 : 2.75) * 0.64, EY = f ? 3.4 : 2.7, ex = 6.3, ey = f ? 2.6 : 2.3;
    if (lod < 2) { c.fillStyle = INK2; c.beginPath(); c.ellipse(ex, ey, 1.3, 2.3, 0, 0, TAU); c.fill(); }
    else {
      const lid = ey - EY, ix = ex + 0.55, iy = ey + 0.3;
      c.fillStyle = '#fffdf8'; c.beginPath(); c.ellipse(ex, ey, EX, EY, 0, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(150,84,60,.55)'; c.lineWidth = 0.55; c.beginPath(); c.ellipse(ex, ey, EX, EY, 0, 0.5, 2.64); c.stroke();
      c.fillStyle = Kc.iris[0]; c.beginPath(); c.ellipse(ix, iy, (f ? 2.3 : 1.85) * 0.66, Math.min(f ? 2.95 : 2.5, EY - 0.2), 0, 0, TAU); c.fill();
      c.fillStyle = Kc.iris[1]; c.beginPath(); c.ellipse(ix, iy + 1.25, (f ? 1.65 : 1.3) * 0.66, 1.2, 0, 0, TAU); c.fill();
      c.fillStyle = sk; c.beginPath(); c.moveTo(ex - EX - 0.9, lid - 1.3); c.lineTo(ex + EX + 0.9, lid - 1.3); c.lineTo(ex + EX + 0.9, lid + 1); c.quadraticCurveTo(ex, lid - 1.1, ex - EX - 0.9, lid + 1); c.fill(); // 눈꺼풀
      c.fillStyle = '#ffffff'; c.beginPath(); c.arc(ix + 0.6, iy - 1.3, 0.75, 0, TAU); c.fill();
      c.strokeStyle = INK2; c.lineWidth = f ? 1.45 : 1.25; c.beginPath(); c.moveTo(ex - EX - 0.6, lid + 1); c.quadraticCurveTo(ex, lid - 1.1, ex + EX + 0.6, lid + 1); // 속눈썹 선
      if (f) { c.moveTo(ex - EX - 0.5, lid + 0.9); c.lineTo(ex - EX - 1.7, lid - 0.1); }
      c.stroke();
      const by = lid - 1.7; c.strokeStyle = hrD; c.lineWidth = f ? 0.95 : 1.6; c.beginPath(); c.moveTo(ex + EX * 1.1, by + (f ? 0.2 : 0)); c.quadraticCurveTo(ex, by - (f ? 1.25 : 0.5), ex - EX * 1.2, by + (f ? 0.5 : 0.1)); c.stroke(); // 눈썹
      c.fillStyle = `rgba(255,120,120,${f ? 0.3 : 0.17})`; c.beginPath(); c.ellipse(ex - 1.5, ey + EY + 1.5, 2.5, 1.4, 0, 0, TAU); c.fill(); // 볼
      c.strokeStyle = '#a2493a'; c.lineWidth = 0.95; c.beginPath(); c.moveTo(8, 9.5); c.quadraticCurveTo(9.5, 10.5, 11, 9.3); c.stroke(); // 입: 살짝 웃음
    }
    c.strokeStyle = INK;
    // 옆머리(귀 앞으로 내려온 가닥)
    const lock = (x, wd, len) => { c.beginPath(); c.moveTo(x - wd * 0.5 - 0.8, ce - 0.5); c.lineTo(x + wd, ce - 0.5); c.quadraticCurveTo(x + wd * 1.1, ce + len * 0.55, x, ce + len); c.quadraticCurveTo(x - wd * 0.9, ce + len * 0.5, x - wd * 0.5 - 0.8, ce - 0.5); c.fillStyle = hr; c.fill(); c.lineWidth = w * 0.9; c.stroke(); };
    const brim = (x0, col) => { // 챙: 옆에서 보면 앞으로 뻗은 얇은 쐐기. 아랫단에 라임 줄
      c.fillStyle = col; c.beginPath(); c.moveTo(x0, ce - 1.3); c.bezierCurveTo(16.5, ce - 1.2, 21.6, ce + 0.3, 23.6, ce + 2.5); c.quadraticCurveTo(24.3, ce + 3.9, 22.6, ce + 3.7); c.quadraticCurveTo(16, ce + 2.3, x0 - 0.6, ce + 2.1); c.closePath(); c.fill(); c.lineWidth = w; c.stroke();
      if (lod > 1) { c.strokeStyle = LIME; c.lineWidth = 0.95; c.beginPath(); c.moveTo(x0 + 1.5, ce + 1.5); c.quadraticCurveTo(16.5, ce + 1.6, 22.4, ce + 2.9); c.stroke(); c.strokeStyle = INK; }
    };
    if (f) {
      // 정수리(돔) + 윤기, 옆머리, 앞머리, 바이저(머리를 두른 띠 + 챙)
      const dome = () => { c.moveTo(-13.9, ce + 1.4); c.bezierCurveTo(-15.4, -21, 13.6, -21, 12.3, ce + 1); c.closePath(); };
      c.fillStyle = hr; c.beginPath(); dome(); c.fill();
      if (lod > 1) { moon(c, dome, -1, -7.5, 14, L, 4.2, hrD); c.fillStyle = hrL; c.beginPath(); c.moveTo(-3 + L[0] * 6, -13.4); c.quadraticCurveTo(3 + L[0] * 6, -15.2, 7.6 + L[0] * 3, -10.4); c.quadraticCurveTo(2.6 + L[0] * 6, -12.8, -3 + L[0] * 6, -13.4); c.fill(); }
      c.lineWidth = w; c.beginPath(); dome(); c.stroke();
      lock(-1.2, 3.1, 15.5);
      if (lod > 1) { c.fillStyle = hr; c.beginPath(); c.moveTo(2.4, ce - 1); for (const [x, y] of [[3.6, 4.2], [5.4, 1], [7.2, 4.4], [8.8, 1], [10.6, 4.2], [12.2, 0.6], [12.4, -1]]) c.lineTo(x, ce + y); c.fill(); c.lineWidth = w * 0.8; c.stroke(); } // 앞머리
      const band = () => { c.moveTo(-13.9, ce + 0.1); c.quadraticCurveTo(0, ce - 3.4, 12.6, ce - 4.4); c.lineTo(12.8, ce + 1.3); c.quadraticCurveTo(0, ce + 1.9, -13.9, ce + 2); c.closePath(); };
      c.fillStyle = ht; c.beginPath(); band(); c.fill();
      c.lineWidth = w; c.beginPath(); band(); c.stroke();
      brim(11.2, htD);
    } else {
      lock(-1.8, 2.6, 8.6);
      // 캡: 크라운 + 수평계 로고 + 챙
      const crown = () => { c.moveTo(-14.2, ce + 2.3); c.bezierCurveTo(-16.2, -21.8, 13.6, -21.8, 12.5, ce + 0.3); c.quadraticCurveTo(-1, ce + 2.6, -14.2, ce + 2.3); c.closePath(); };
      c.fillStyle = ht; c.beginPath(); crown(); c.fill();
      if (lod > 1) {
        moon(c, crown, -1, -7.5, 14.2, L, 4.2, htD);
        c.fillStyle = htL; c.beginPath(); c.ellipse(-1 + L[0] * 9.4, -8 + L[1] * 7.4, 3.2, 1.3, 0.5, 0, TAU); c.fill();
        c.fillStyle = LIME; c.beginPath(); c.roundRect(4.4, ce - 7, 5.4, 2.7, 1.35); c.fill(); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(7.7, ce - 5.65, 0.8, 0, TAU); c.fill();
      }
      c.lineWidth = w; c.beginPath(); crown(); c.stroke();
      brim(10.4, htD);
    }
    c.restore();
  }

  /* ================================================================
     몸 그리기 (틀 좌표에서). 겹치는 순서는 동작마다 정한다
     ================================================================ */
  function drawFigure(c, J, M, lw, lod) {
    const R = M.R, f = R.f, Kc = R.K, Bd = R.B, [sk, skD, skL] = Kc.skin, [tp, tpD, tpL] = Kc.top, [bt, btD, btL] = Kc.bot, [tr, trD] = Kc.trim;
    const Ar = Bd.arm, Sv = Bd.slv, Lg = Bd.leg, T = Bd.tor, d0 = J.d0, d1 = J.d1, d2 = J.d2, n0 = ant(d0), n1 = ant(d1), n2 = ant(d2);
    const shade = lod > 0; // 아주 작게 보일 때는 그늘 없이 면만
    c.lineJoin = c.lineCap = 'round'; c.strokeStyle = INK;
    // 골반(바지·반바지의 윗부분): 허리띠 아랫단에서 엉덩이를 돌아 앞까지. 허리띠와 함께 기울어서 골반 기울기가 보인다
    const pv = (x, y) => [J.hip[0] + n0[0] * x + d0[0] * y, J.hip[1] + n0[1] * x + d0[1] * y], wb = R.L.pel - 1, [pf, pb, pd] = Bd.pv;
    const PV = [pv(T[0][0], wb), pv(pf, 1.2), pv(pf * 0.62, -3.6), pv(-0.6, -pd), pv(-pb * 0.82, -3.4), pv(-pb, 0.8), pv(-T[0][1], wb)];
    const pelvis = () => { c.beginPath(); curve(c, PV, 0, 6, 1); c.closePath(); };
    const pc = pv(-0.5, 0), PVL = PV.map(p => [pc[0] + (p[0] - pc[0]) * 0.76 + LT[0] * 1.35, pc[1] + (p[1] - pc[1]) * 0.76 + LT[1] * 1.35]); // 빛 쪽으로 밀어 조금 줄인 골반
    const pelvisFill = () => {
      c.fillStyle = shade ? btD : bt; pelvis(); c.fill();
      if (shade) { c.fillStyle = bt; c.beginPath(); curve(c, PVL, 0, 6, 1); c.closePath(); c.fill(); }
    };
    // 손: 바닥을 짚으면 손바닥이 바닥에 닿은 납작한 모양, 아니면 골퍼와 같은 둥근 손등 + 엄지
    const hand = (P, a, flat, far) => {
      const r = Bd.hand, col = far ? skD : sk;
      if (flat == null) flat = FLOOR - P[1] < R.h.wrist + 1 && Math.abs(Math.sin(a * RAD)) < 0.35;
      c.save(); c.translate(P[0], P[1]); c.rotate(-a * RAD);
      c.beginPath();
      if (flat) { const q = Ar[3]; c.moveTo(-0.6, -q * 0.75); c.quadraticCurveTo(2.6, -q * 0.95, 4.6, -q * 0.3); c.quadraticCurveTo(6.6, q * 0.2, 7.3, q * 0.55); c.quadraticCurveTo(7.9, q + 0.15, 6.9, q + 0.15); c.lineTo(-0.4, q + 0.15); c.closePath(); }
      else { c.ellipse(r * 1.05, 0, r * 1.12, r * 0.9, 0, 0, TAU); c.moveTo(r * 1.56, -r * 1.01); c.ellipse(r * 1.03, -r * 0.82, r * 0.56, r * 0.4, -0.35, 0, TAU); }
      c.lineWidth = lw * 2; c.stroke(); c.fillStyle = col; c.fill();
      if (lod > 1 && !far) {
        if (flat) { c.lineWidth = lw * 0.5; c.globalAlpha = 0.5; c.beginPath(); c.moveTo(4.4, 0.2); c.lineTo(6.6, 0.9); c.stroke(); c.globalAlpha = 1; }
        else { c.fillStyle = skD; c.beginPath(); c.ellipse(r * 0.95, r * 0.42, r * 0.86, r * 0.42, 0, 0, TAU); c.fill(); c.lineWidth = lw * 0.5; c.globalAlpha = 0.5; c.beginPath(); c.moveTo(r * 1.55, -r * 0.3); c.lineTo(r * 2.03, -r * 0.2); c.moveTo(r * 1.61, r * 0.1); c.lineTo(r * 2.09, r * 0.14); c.stroke(); c.globalAlpha = 1; }
      }
      c.restore();
    };
    // 팔: 살 → 반소매 → 소매 끝 띠 → 손. 먼 팔은 한 톤 어둡게
    const arm = far => {
      const S = far ? J.s2 : J.s, E = far ? J.e2 : J.e, Wr = far ? J.wr2 : J.wr, fa = mid(E, Wr, 0.38);
      if (far) tube(c, [S, E, fa, Wr], Ar, skD, lw); else celTube(c, [S, E, fa, Wr], Ar, sk, shade && skD, lw, 3, 0, lod > 1 && skL);
      hand(Wr, far ? J.hF : J.hN, far ? J.flatF : J.flatN, far);
      const se = mid(S, E, Sv[2]), n = nrm(S, E), d = [n[1], -n[0]], s0 = add(se, d, -1.2);
      if (far) tube(c, [S, se], Sv, tpD, lw, 1); else celTube(c, [S, se], Sv, tp, shade && tpD, lw, 1, 0, lod > 1 && tpL);
      c.fillStyle = far ? trD : tr; c.beginPath(); seg(c, s0, se, Sv[1], Sv[1], 0, 0); c.fill();
    };
    // 운동화: 흰 바탕에 라임 줄(골퍼의 신발 그대로, 발목이 원점). 발끝·뒤꿈치 방향이 있고, toe만큼 발가락 쪽이 젖혀진다(플랭크의 발끝 세우기)
    const shoe = (A, a, toe, far) => {
      const col = far ? Kc.white[1] : Kc.white[0], w = lw / K;
      c.save(); c.translate(A[0], A[1]); c.rotate(-a * RAD); c.scale(K, K); c.lineWidth = w * 2;
      const body = () => { c.beginPath(); c.moveTo(-4.2, 5.5); c.lineTo(-4.2, 0.6); c.bezierCurveTo(-4.2, -3, -0.2, -3.6, 2.4, -2.6); if (toe > 4) { c.bezierCurveTo(4.4, -1.9, 6.4, -1.7, 7.5, -0.6); c.quadraticCurveTo(8.5, 2.4, 7.4, 5.5); } else { c.bezierCurveTo(5.8, -1.4, 11, -0.8, 12.8, 2.4); c.quadraticCurveTo(13.6, 5.2, 11.4, 5.5); } c.closePath(); };
      const tip = () => { c.beginPath(); c.moveTo(-0.8, 0); c.lineTo(-1.2, -3.8); c.bezierCurveTo(1.6, -4.7, 5.9, -3.9, 6.1, -1.5); c.quadraticCurveTo(6.2, 0, 4.6, 0); c.closePath(); }; // 발가락 쪽(발볼을 축으로 돈다)
      body(); c.stroke();
      if (toe > 4) { c.save(); c.translate(7.4, 5.5); c.rotate(-toe * RAD); tip(); c.stroke(); c.fillStyle = col; c.fill(); c.fillStyle = Kc.sole[0]; c.beginPath(); c.moveTo(-0.8, 0.1); c.lineTo(-0.9, -1.8); c.lineTo(6, -1.8); c.quadraticCurveTo(6.2, 0.1, 4.6, 0.1); c.fill(); c.restore(); }
      body(); c.fillStyle = col; c.fill();
      if (lod > 1 && !far) { c.fillStyle = Kc.white[1]; c.beginPath(); c.moveTo(-4.2, -0.2); c.quadraticCurveTo(0.9, 3.6, 8.9, 4); c.lineTo(-4.2, 4); c.fill(); }
      c.fillStyle = Kc.sole[0]; c.beginPath(); c.moveTo(-4.2 - w * 0.4, 3.8); if (toe > 4) { c.lineTo(8, 3.8); c.lineTo(7.4, 5.7); } else { c.lineTo(13, 3.8); c.quadraticCurveTo(13.8, 5.5, 11.4, 5.7); } c.lineTo(-4.2 - w * 0.4, 5.7); c.fill();
      if (lod > 1) { c.strokeStyle = far ? '#a9c83a' : LIME; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-1.2, 1.8); c.quadraticCurveTo(3.8, 3.1, toe > 4 ? 6.6 : 8.6, toe > 4 ? 1.2 : 0.4); c.stroke(); c.strokeStyle = INK; }
      c.restore();
    };
    // 다리: 남자는 긴 바지(골반과 한 덩어리로 두른다), 여자는 맨다리 + 발목 양말 + 몸에 붙는 반바지(밑단 라임 줄)
    const fold = (H, Kn, A, r, col) => { // 무릎을 굽히면 오금 쪽에 접힌 선 하나
      const a = nrm(Kn, H), b = nrm(Kn, A), ix = -a[1] + -b[1], iy = a[0] + b[0], l = Math.hypot(ix, iy);
      if (l > 1.2 || l < 1e-3) return; // 거의 편 다리에는 그리지 않는다
      const k = (1 - l / 1.2) * 0.9; c.strokeStyle = col; c.lineWidth = lw * 0.6; c.globalAlpha = 0.6; c.beginPath(); c.moveTo(Kn[0] + ix / l * r * 0.2, Kn[1] + iy / l * r * 0.2); c.lineTo(Kn[0] + ix / l * r * (0.2 + k), Kn[1] + iy / l * r * (0.2 + k)); c.stroke(); c.globalAlpha = 1; c.strokeStyle = INK;
    };
    const leg = far => {
      const H = J.hip, Kn = far ? J.k2 : J.k, A = far ? J.an2 : J.an;
      if (!f) {
        shoe(A, far ? J.fF : J.fN, far ? J.tF : J.tN, far); // 바짓단이 신발 목을 덮는다
        const hem = mid(Kn, A, 0.93), cf = mid(Kn, hem, 0.4), pts = [H, Kn, cf, hem];
        if (far) { tube(c, pts, Lg, btD, lw, 1); return; }
        tube(c, pts, Lg, bt, lw, 1, 1); pelvisFill(); celTube(c, pts, Lg, bt, shade && btD, 0, 1, 2, lod > 1 && btL, 1);
        if (lod > 1) fold(H, Kn, A, Lg[1], INK);
      } else {
        const cf = mid(Kn, A, 0.36), pts = [H, Kn, cf, A], St = Bd.sht, he = mid(H, Kn, St[2]), n = nrm(H, Kn), d = [n[1], -n[0]], h0 = add(he, d, -1.1);
        if (far) tube(c, pts, Lg, skD, lw); else { celTube(c, pts, Lg, sk, shade && skD, lw, 3, 0, lod > 1 && skL); if (lod > 1) fold(H, Kn, A, Lg[1], '#a05c46'); }
        tube(c, [mid(Kn, A, 0.8), A], [Lg[3] + 0.6, Lg[3] + 0.45], far ? Kc.white[1] : Kc.white[0], lw, 2); // 발목 양말
        shoe(A, far ? J.fF : J.fN, far ? J.tF : J.tN, far); // 신발이 양말 끝을 덮는다
        if (far) tube(c, [H, he], St, btD, lw, 1);
        else { tube(c, [H, he], St, bt, lw, 1, 1); pelvisFill(); celTube(c, [H, he], St, bt, shade && btD, 0, 1, 2, 0, 1); }
        c.fillStyle = far ? trD : tr; c.beginPath(); seg(c, h0, he, St[1], St[1], 0, 0); c.fill(); // 밑단 라임 줄
      }
    };
    // 몸통: 목 → 폴로셔츠(척추를 따라 휜다) → 깃 → 골반 → 허리띠(남: 벨트와 버클, 여: 라임 밴드)
    const torso = () => {
      const up = dir(ang(J.nb, J.hd)), nk = Bd.neck;
      tube(c, [add(J.c, d2, -0.6), J.nb, add(J.nb, up, 2.4)], [nk + 0.3, nk, nk], skD, lw);
      const n12 = [n1[0] + n2[0], n1[1] + n2[1]], l12 = Math.hypot(n12[0], n12[1]) || 1; n12[0] /= l12; n12[1] /= l12;
      const C5 = [add(J.w, d0, 0.5), mid(J.w, J.r), J.r, mid(J.r, J.c, 0.52), add(J.c, d2, -2)], N5 = [n0, n1, n12, n2, n2], F = [], Bk = [];
      for (let i = 0; i < 5; i++) { F.push(add(C5[i], N5[i], T[i][0])); Bk.push(add(C5[i], N5[i], -T[i][1])); }
      F.push(add(add(J.c, n2, 2.7), d2, 0.9)); Bk.push(add(add(J.c, n2, -3), d2, 1.3)); // 목 밑: 앞(쇄골)과 뒤(목덜미)
      const top = add(J.c, d2, 2.3), shirt = () => { c.beginPath(); curve(c, F, 0, 5, 1); c.quadraticCurveTo(top[0], top[1], Bk[5][0], Bk[5][1]); curve(c, Bk, 5, 0); c.closePath(); };
      shirt(); c.lineWidth = lw * 2; c.stroke(); c.fillStyle = tp; c.fill();
      if (lod > 0) { // 빛 반대쪽(서 있으면 등, 엎드리면 배)을 따라 그늘, 빛 쪽 가장자리에 밝은 띠
        const back = n12[0] * LT[0] + n12[1] * LT[1] >= 0, S = back ? Bk : F, O = back ? F : Bk, band = (A, B2, k, col) => { c.fillStyle = col; c.beginPath(); curve(c, A, 0, 5, 1); for (let i = 5; i >= 0; i--) { const q = mid(A[i], B2[i], k); c.lineTo(q[0], q[1]); } c.fill(); };
        band(S, O, 0.36, tpD); if (lod > 1) band(O, S, 0.1, tpL);
      }
      // 깃: 목을 두르고 앞에서 뾰족하게 내려온다
      const cl = (x, y) => [J.c[0] + n2[0] * x + d2[0] * y, J.c[1] + n2[1] * x + d2[1] * y];
      c.fillStyle = tr; c.lineWidth = lw * 0.85; c.beginPath(); for (const [x, y] of [[-3.1, 2.5], [2.5, 2.2], [4.7, -2.5], [1.1, 0.1], [-3.3, 0.8]]) { const q = cl(x, y); c.lineTo(q[0], q[1]); } c.closePath(); c.fill(); c.stroke();
      // 골반 선 → 허리띠 → 골반 색 (가까운 다리가 골반과 한 덩어리가 되도록 다리 쪽에서 한 번 더 덮는다)
      pelvis(); c.lineWidth = lw * 2; c.stroke();
      const bq = (x, y) => [J.w[0] + n0[0] * x + d0[0] * y, J.w[1] + n0[1] * x + d0[1] * y], bf = T[0][0] + 0.2, bb = T[0][1] + 0.2;
      c.beginPath(); for (const [x, y] of [[bf, 1], [bf, -1], [-bb, -1], [-bb, 1]]) { const q = bq(x, y); c.lineTo(q[0], q[1]); } c.closePath();
      c.lineWidth = lw * 2; c.stroke(); c.fillStyle = Kc.belt[0]; c.fill();
      if (lod > 1) {
        const back = n0[0] * LT[0] + n0[1] * LT[1] >= 0, a = back ? -bb : bf, b = back ? -bb * 0.35 : bf * 0.35; c.fillStyle = Kc.belt[1]; c.beginPath(); for (const [x, y] of [[a, 1], [a, -1], [b, -1], [b, 1]]) { const q = bq(x, y); c.lineTo(q[0], q[1]); } c.fill();
        if (!f) { c.fillStyle = '#e4e8f2'; c.beginPath(); for (const [x, y] of [[bf + 0.3, 1.1], [bf + 0.3, -1.1], [bf - 1.7, -1.1], [bf - 1.7, 1.1]]) { const q = bq(x, y); c.lineTo(q[0], q[1]); } c.closePath(); c.fill(); c.lineWidth = lw * 0.7; c.stroke(); } // 버클
      }
      pelvisFill();
    };
    const parts = { aF: () => arm(1), lF: () => leg(1), T: torso, lN: () => leg(0), H: () => headSide(c, J, R, lw, lod), aN: () => arm(0) };
    for (const k of M.order) if (parts[k]) parts[k]();
  }
  // 몸이 바닥에 드리우는 부드러운 그림자: 바닥 가까이 있는 마디 밑에만
  function contactShadow(c, J, col) {
    c.fillStyle = col; c.beginPath();
    const one = (p, r) => { const h = FLOOR - p[1] - r; if (h < 3.5) { const k = 1 - Math.max(0, h) / 3.5, rx = (r + 3.5) * (0.4 + 0.6 * k); c.moveTo(p[0] + rx, FLOOR + 0.9); c.ellipse(p[0], FLOOR + 0.9, rx, 1.5 * k + 0.2, 0, 0, TAU); } };
    for (const k of ['hip', 'w', 'r', 'c', 'e', 'wr', 'e2', 'wr2', 'k', 'k2']) one(J[k], 4);
    one(J.hd, 8.4); for (const [A, a] of [[J.an, J.fN], [J.an2, J.fF]]) { one(add(A, dir(a), 3), 4.4); one(A, 3.4); }
    c.fill();
  }

  /* ================================================================
     장면: live = 차분한 손그림풍 방(벽·바닥·운동 매트). 한 번 그려 두고 붙이기만 한다
           thumb = 투명 배경에 매트 줄과 그림자만(밝은 카드·어두운 카드 어디에나 놓인다)
     V = 틀 좌표를 화면에 놓는 법: 화면 x = ox + 틀 x × s, y = oy + 틀 y × s
     ================================================================ */
  const ROOM = {
    0: { wall: ['#f4eee1', '#ebe1cf'], sun: 'rgba(255,251,232,.7)', base: ['#fbf8f0', '#d8ccb5'], floor: ['#dfcba9', '#cfb68f'], line: 'rgba(124,92,52,.13)', mat: ['#c9c5ec', '#dedcf6', '#9c97cf'], shadow: 'rgba(58,44,80,.2)' },
    1: { wall: ['#272b39', '#20232f'], sun: 'rgba(132,142,206,.1)', base: ['#343a50', '#191b25'], floor: ['#2e2c36', '#25242c'], line: 'rgba(0,0,0,.22)', mat: ['#4f4e85', '#6665a2', '#38376a'], shadow: 'rgba(0,0,0,.34)' }
  };
  function paintRoom(c, W, H, V, dark) {
    const P = ROOM[dark ? 1 : 0], s = V.s, fy = V.oy + FLOOR * s, wy = fy - 6.5 * s; // fy = 몸이 닿는 선, wy = 벽과 바닥이 만나는 선
    let g = c.createLinearGradient(0, 0, 0, wy); g.addColorStop(0, P.wall[0]); g.addColorStop(1, P.wall[1]); c.fillStyle = g; c.fillRect(0, 0, W, wy + 1);
    // 오른쪽 위 창에서 비스듬히 들어온 빛
    g = c.createLinearGradient(W * 0.55, 0, W, wy); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.45, P.sun); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g;
    c.beginPath(); c.moveTo(W * 0.62, 0); c.lineTo(W * 0.86, 0); c.lineTo(W * 0.7, wy); c.lineTo(W * 0.4, wy); c.fill();
    c.beginPath(); c.moveTo(W * 0.91, 0); c.lineTo(W * 1.02, 0); c.lineTo(W * 0.9, wy); c.lineTo(W * 0.76, wy); c.fill();
    // 붓 자국: 벽에 옅은 얼룩 몇 개
    let a = 7; const rnd = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
    c.fillStyle = dark ? 'rgba(255,255,255,.018)' : 'rgba(255,255,255,.22)'; for (let i = 0; i < 7; i++) { c.beginPath(); c.ellipse(rnd() * W, rnd() * wy * 0.9, (30 + rnd() * 70) * s * 0.4, (8 + rnd() * 14) * s * 0.4, -0.2 + rnd() * 0.4, 0, TAU); c.fill(); }
    // 바닥 + 마루 줄
    g = c.createLinearGradient(0, wy, 0, H); g.addColorStop(0, P.floor[0]); g.addColorStop(1, P.floor[1]); c.fillStyle = g; c.fillRect(0, wy, W, H - wy);
    c.strokeStyle = P.line; c.lineWidth = Math.max(0.6, 0.3 * s); c.beginPath(); for (let y = wy + 3.2 * s, k = 0; y < H; y += (3.6 + k * 1.5) * s, k++) { c.moveTo(0, y); c.lineTo(W, y); } c.stroke();
    // 걸레받이
    c.fillStyle = P.base[1]; c.fillRect(0, wy - 0.2 * s, W, 0.9 * s); c.fillStyle = P.base[0]; c.fillRect(0, wy - 2.9 * s, W, 2.8 * s);
    // 매트: 윗면(살짝 내려다봄) + 앞쪽 두께
    const x0 = V.ox + V.m0 * s, x1 = V.ox + V.m1 * s, t0 = fy - 2.6 * s, t1 = fy + 3.4 * s, th = 1.5 * s, sk = 2.2 * s, r = 1.2 * s;
    c.fillStyle = P.shadow; c.beginPath(); c.ellipse((x0 + x1) / 2, t1 + th + 0.5 * s, (x1 - x0) / 2 + 2 * s, 1.6 * s, 0, 0, TAU); c.fill();
    c.fillStyle = P.mat[2]; c.beginPath(); c.roundRect(x0 - sk, t1 - r, x1 - x0 + sk * 2, th + r, [0, 0, r, r]); c.fill();
    g = c.createLinearGradient(0, t0, 0, t1); g.addColorStop(0, P.mat[0]); g.addColorStop(1, P.mat[1]); c.fillStyle = g;
    c.beginPath(); c.moveTo(x0 + sk * 0.2, t0); c.lineTo(x1 - sk * 0.2, t0); c.lineTo(x1 + sk, t1); c.lineTo(x0 - sk, t1); c.closePath(); c.fill();
    c.strokeStyle = dark ? 'rgba(255,255,255,.1)' : 'rgba(255,255,255,.6)'; c.lineWidth = Math.max(0.6, 0.35 * s); c.beginPath(); c.moveTo(x0 - sk * 0.9, t1 - 0.2 * s); c.lineTo(x1 + sk * 0.9, t1 - 0.2 * s); c.stroke();
  }
  let rooms = [];
  function roomFor(W, H, dpr, V, dark) {
    const key = [W, H, dpr, dark ? 1 : 0, V.s.toFixed(3), V.ox.toFixed(1), V.oy.toFixed(1), V.m0.toFixed(1), V.m1.toFixed(1)].join('|');
    let r = rooms.find(x => x.key === key); if (r) return r.cv;
    if (typeof document === 'undefined' || !document.createElement) return null;
    const cv = document.createElement('canvas'); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const c = cv.getContext('2d', { alpha: false }); if (!c) return null; // 불투명하게 만들어 두면 붙일 때 섞는 계산이 없어 빠르다
    c.scale(dpr, dpr); paintRoom(c, W, H, V, dark);
    rooms.push({ key, cv }); if (rooms.length > 4) rooms.shift(); // 큰 그림 몇 장만 기억한다
    return cv;
  }
  // 그 동작을 화면(W×H)에 놓는 법: 동작이 지나는 범위가 다 들어오게 맞추고, 바닥은 아래쪽에 둔다
  const PAD = { live: [7, 6, 11], thumb: [3.5, 2.5, 4.5] }; // [옆, 위, 바닥 아래]
  function viewOf(M, W, H, kind) {
    const F = fitOf(M), [px, pt, pb] = PAD[kind], bw = F.x1 - F.x0 + px * 2, bh = FLOOR - F.y0 + pt + pb, s = Math.min(W / bw, H / bh);
    const slack = H - bh * s, cx = (F.x0 + F.x1) / 2, mw = Math.max(F.x1 - F.x0 + 10, kind === 'live' ? 112 : 0);
    return { s, ox: W / 2 - cx * s, oy: H - pb * s - slack * 0.3 - FLOOR * s, m0: cx - mw / 2, m1: cx + mw / 2 };
  }

  /* ================================================================
     밖에서 쓰는 것
     ================================================================ */
  function has(id, lv) { try { return !!tableOf(id, lv); } catch (e) { dbg(e); return false; } }
  function aspect(id, lv, kind) {
    try {
      if (kind !== 'live') return 200 / 130;
      const M = moveOf(id, lv, 'm'); if (!M) return 200 / 130;
      const F = fitOf(M), [px, pt, pb] = PAD.live;
      return Math.round(clamp((F.x1 - F.x0 + px * 2) / (FLOOR - F.y0 + pt + pb), 1.3, 2.3) * 100) / 100;
    } catch (e) { dbg(e); return 200 / 130; }
  }
  const tmpP = new Array(NV);
  function paint(canvas, spec, t = 1, k = 0) {
    let c = null;
    try {
      if (!canvas || typeof canvas.getContext !== 'function' || !spec || typeof spec !== 'object') return false;
      const g = spec.gender === 'f' ? 'f' : 'm', kind = spec.kind === 'live' ? 'live' : 'thumb', M = moveOf(spec.id, spec.lv, g); if (!M) return false;
      const W = canvas.clientWidth, H = canvas.clientHeight; if (!(W > 0) || !(H > 0)) return false;
      const dpr = clamp(window.devicePixelRatio || 1, 1, 3), pw = Math.round(W * dpr), ph = Math.round(H * dpr);
      if (canvas.width !== pw) canvas.width = pw; if (canvas.height !== ph) canvas.height = ph;
      c = canvas.getContext('2d'); if (!c) return false;
      t = typeof t === 'number' && t === t ? clamp(t, 0, 1) : 1;
      const V = viewOf(M, W, H, kind), s = V.s, dark = !!spec.dark, flip = spec.side === 1 || spec.side === true;
      const J = solve(M, vecAt(M.keys, t, tmpP), M.alt && Math.abs(Math.round(+k || 0)) % 2 === 1); // 번갈아 하는 동작의 홀수 번은 반대쪽
      c.setTransform(1, 0, 0, 1, 0, 0);
      const room = kind === 'live' ? roomFor(W, H, dpr, V, dark) : null;
      if (room) c.drawImage(room, 0, 0); else { c.clearRect(0, 0, pw, ph); if (kind === 'live') { c.setTransform(dpr, 0, 0, dpr, 0, 0); paintRoom(c, W, H, V, dark); } }
      // 틀 좌표로. 좌우를 뒤집을 때는 그림의 가운데를 축으로 뒤집고, 빛은 그대로 오른쪽 위에서 오게 한다
      if (flip) c.setTransform(-dpr * s, 0, 0, dpr * s, dpr * (W - V.ox), dpr * V.oy); else c.setTransform(dpr * s, 0, 0, dpr * s, dpr * V.ox, dpr * V.oy);
      LT = [flip ? -0.62 : 0.62, -0.78];
      if (kind === 'thumb') { c.fillStyle = dark ? 'rgba(150,146,214,.5)' : 'rgba(138,132,200,.45)'; c.beginPath(); c.roundRect(V.m0, FLOOR + 0.4, V.m1 - V.m0, 3, 1.5); c.fill(); }
      contactShadow(c, J, kind === 'thumb' ? 'rgba(30,26,60,.2)' : ROOM[dark ? 1 : 0].shadow);
      const lod = s < 0.5 ? 0 : s < 1.25 ? 1 : 2, lw = clamp(1.25 / s, 0.69, 1.9); // 선은 화면에서 1.2~1.7px쯤
      drawFigure(c, J, M, lw, lod);
      c.setTransform(1, 0, 0, 1, 0, 0);
      return true;
    } catch (e) {
      dbg(e);
      try { if (c) { for (let i = 0; i < 6; i++) c.restore(); c.setTransform(1, 0, 0, 1, 0, 0); } } catch (e2) { dbg(e2); } // 그리다 멈췄어도 다음 그림에 잘라 내기·변환이 남지 않게
      return false;
    }
  }
  // 익히기 화면용 자료: 단계별 보기에서 멈출 곳(steps)과 흔한 실수(bad). 자세 표에 적힌 것을 돌려주고, 없으면 빈 목록
  function guide(id, lv) {
    try {
      const T = tableOf(id, lv), P = T ? T.P : {}, n = T && window.SC && window.SC.exAt ? window.SC.exAt(id, lv).cues.length : 3;
      return { steps: (P.steps || []).slice(0, 3).filter(x => x[1] < n).map(x => ({ t: clamp(x[0], 0, 1), cue: x[1] })), bad: (P.bad || []).slice(0, 2).map(x => ({ key: x.key, text: x.text, fix: x.fix })) };
    } catch (e) { dbg(e); return { steps: [], bad: [] }; }
  }
  function free() { moves = {}; fits = {}; rooms = []; }
  const api = { v: 1, has, aspect, paint, guide, free };
  // 시험·실험실용(밖에서 쓰는 약속이 아니다): 자세 표와 풀이를 들여다본다
  Object.defineProperty(api, '_', { value: { POSES, RIG, BONE, moveOf, vecAt, solve, viewOf, fitOf, NV, FLOOR }, enumerable: false });
  return api;
})();

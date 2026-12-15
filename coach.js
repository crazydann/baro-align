// 바로 카메라 코치
// MediaPipe Pose Landmarker(기기 안에서만 처리, 영상은 밖으로 나가지 않음)로 33개 관절을 찾고
// 1) 앞/뒤/옆모습 판별  2) 운동별 자세 오류  3) 반복 횟수  4) 자세 점수를 계산한다.
// v6 카메라 인정: 5) 시작 자세 판정  6) 바르게 한 반복만 세기  7) 자세가 맞는 시간(인정 시간) 쌓기
window.Coach = (() => {
  const I = { nose: 0, lear: 7, rear: 8, ls: 11, rs: 12, le: 13, re: 14, lw: 15, rw: 16, lh: 23, rh: 24, lk: 25, rk: 26, la: 27, ra: 28 };

  /* ---------- 기하 ---------- */
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v: Math.min(a.v, b.v) });
  const deg = r => r * 180 / Math.PI;
  function ang(a, b, c) { // b에서의 관절 각도
    const u = sub(a, b), w = sub(c, b), n = Math.hypot(u.x, u.y) * Math.hypot(w.x, w.y) || 1;
    return deg(Math.acos(Math.max(-1, Math.min(1, (u.x * w.x + u.y * w.y) / n))));
  }
  function dev(a, b, c) { // a-c 직선에서 b가 벗어난 정도(+면 아래쪽 = 바닥 쪽), 길이 대비 비율
    const L = dist(a, c) || 1, dx = c.x - a.x;
    if (Math.abs(dx) < 1e-6) return 0;
    return (b.y - (a.y + (c.y - a.y) * (b.x - a.x) / dx)) / L;
  }
  const tilt = (a, b) => { const t = Math.abs(deg(Math.atan2(b.y - a.y, b.x - a.x))); return t > 90 ? 180 - t : t; }; // 수평에서
  const lean = (top, bot) => deg(Math.atan2(Math.abs(top.x - bot.x), Math.abs(bot.y - top.y))); // 수직에서
  // 선 a–b가 몸통 선(bot → top)과 직각에서 벗어난 정도(도). 화면의 수평 대신 몸에 견줘 잰다: 폰이 기울어져 화면이 통째로 돌아가도 값이 같다
  const skew = (a, b, top, bot) => Math.abs(90 - ang({ x: bot.x + a.x - b.x, y: bot.y + a.y - b.y }, bot, top));
  // 옆에서 본 몸의 가운데 선 위의 점들(ks = 'S' 어깨 · 'H' 골반 · 'K' 무릎 · 'A' 발목 · 'W' 손): 가까운 쪽 관절을 먼 쪽 짝과의 가운데로 옮긴 것.
  // 몸이 카메라에서 조금 돌아서 있으면 가까운 쪽 어깨와 골반이 폭이 다른 만큼 어긋나 보여, 가까운 쪽끼리 이은 몸통 선이 3~5도 틀어진다. 좌우의 가운데끼리 이으면 틀어지지 않는다.
  // 먼 쪽이 흐리면(보임 0.3 아래) 가까운 쪽 그대로, 또렷하면(0.7 위) 가운데, 그 사이는 그만큼 섞는다(보임이 오르내려도 선이 튀지 않게). 한 묶음의 점은 같은 만큼 옮긴다
  const sag = (P, ...ks) => { const w = Math.max(0, Math.min(1, (Math.min(...ks.map(k => P[k + '2'].v)) - 0.3) / 0.4)) / 2; return ks.map(k => ({ x: P[k].x + (P[k + '2'].x - P[k].x) * w, y: P[k].y + (P[k + '2'].y - P[k].y) * w })); };
  // 고관절 각도: 몸통 축(골반 → 어깨)과 그 다리의 허벅지(골반 h → 무릎 k)가 이루는 각
  const hipA = (P, h, k) => { const [s, m] = sag(P, 'S', 'H'); return ang({ x: h.x + s.x - m.x, y: h.y + s.y - m.y }, h, k); };

  /* ---------- 관절 묶음 ---------- */
  function build(lm, asp) {
    const p = {};
    for (const k in I) { const q = lm[I[k]]; p[k] = { x: q.x * asp, y: q.y, v: q.visibility ?? 1 }; }
    const lv = p.ls.v + p.lh.v + p.lk.v + p.la.v, rv = p.rs.v + p.rh.v + p.rk.v + p.ra.v;
    const n = lv >= rv ? 'l' : 'r', f = n === 'l' ? 'r' : 'l';
    const P = {
      ...p,
      S: p[n + 's'], E: p[n + 'e'], W: p[n + 'w'], H: p[n + 'h'], K: p[n + 'k'], A: p[n + 'a'], ear: p[n + 'ear'],
      S2: p[f + 's'], W2: p[f + 'w'], H2: p[f + 'h'], K2: p[f + 'k'], A2: p[f + 'a'],
      mS: mid(p.ls, p.rs), mH: mid(p.lh, p.rh), mA: mid(p.la, p.ra), mW: mid(p.lw, p.rw), mK: mid(p.lk, p.rk)
    };
    P.torso = dist(P.mS, P.mH) || 1e-3;
    P.sw = dist(p.ls, p.rs);
    // 두 어깨의 가로 폭(어드레스 회전): 바닥 방향(두 발목을 이은 선)으로 잰 폭. 화면의 가로로 재면 폰이 기울었을 때, 돌려서 세로로 선 어깨선의 높이 차가 폭에 섞여 든다. 발목이 안 보이거나 모여 있으면 화면의 가로로
    const fx = p.la.x - p.ra.x, fy = p.la.y - p.ra.y, fl = Math.hypot(fx, fy);
    P.swx = Math.min(p.la.v, p.ra.v) >= 0.4 && fl > 0.2 * P.torso ? Math.abs((p.ls.x - p.rs.x) * fx + (p.ls.y - p.rs.y) * fy) / fl : Math.abs(p.ls.x - p.rs.x);
    return P;
  }

  // 앞/뒤/옆 판별: 어깨가 겹쳐 보이면 옆모습, 아니면 몸통 위쪽 방향과 어깨 방향의 외적 부호로 앞/뒤
  function view(P) {
    // 어깨 · 골반은 좌우 가운데 한쪽만 또렷해도 본다: 옆모습에서는 먼 쪽이 몸에 가려 보임 값이 낮게 나온다 (둘 다 흐리면 안 보이는 것)
    if (Math.max(P.ls.v, P.rs.v) < 0.5 || Math.max(P.lh.v, P.rh.v) < 0.5) return 'none';
    if (P.sw / P.torso < 0.45) return 'side';
    const up = sub(P.mS, P.mH), s = sub(P.ls, P.rs);
    return up.x * s.y - up.y * s.x > 0 ? 'front' : 'back';
  }

  // 바닥 선: 바닥을 짚은 팔(보이는 팔꿈치 · 손 가운데 가장 낮은 점)과 더 낮은 쪽 발을 이은 선. 네발 · 엎드린 · 옆으로 받친 자세에서 화면의 수평 대신 쓴다 (폰이 기울어도, 몸이 조금 돌아서 있어도 몸과 함께 움직인다)
  const low = (a, b) => (b.y > a.y ? b : a);
  // 보이는 것보다 뚜렷이(몸통 길이의 15% 넘게) 더 낮은 팔 · 발이 가려져 있으면 받친 쪽이 안 보이는 것이다: 든 손(베어 플랭크의 손 떼기)을 바닥으로 잡지 않게, 그때는 바닥 선을 모르는 것으로 한다
  const ground = P => {
    const pick = q => { const v = q.filter(a => a.v >= 0.4), g = v.length ? v.reduce(low) : null; return g && !q.some(a => a.v < 0.4 && a.y - g.y > 0.15 * P.torso) ? g : null; };
    const e = pick([P.le, P.lw, P.re, P.rw]), f = pick([P.la, P.ra]);
    return e && f ? { e, f } : null;
  };
  // 바닥 선에서 q가 떠 있는 높이(몸통 길이 대비. 팔이나 발이 안 보이면 null)
  const lift = (P, q) => { const g = ground(P); return g ? -dev(g.e, q, g.f) * dist(g.e, g.f) / P.torso : null; };
  // 선 a–b가 바닥 선에서 기운 각도(바닥 선을 모르면 화면의 수평에서)
  const slant = (P, a, b) => { const g = ground(P); if (!g) return tilt(a, b); const d = Math.abs(deg(Math.atan2(b.y - a.y, b.x - a.x) - Math.atan2(g.f.y - g.e.y, g.f.x - g.e.x))) % 180; return d > 90 ? 180 - d : d; };

  // 베어 플랭크: 무릎이 바닥에서 떴는가 — 바닥 선(손 – 발)에서 더 낮은 쪽 무릎까지의 높이가 몸통 길이의 k배를 넘는가. 손이나 발이 안 보이면 화면에서 무릎이 발목보다 위인가로 본다
  const hover = (P, k) => (ground(P) ? lift(P, low(P.lk, P.rk)) > k : P.A.y - P.K.y >= 0.015);
  /* ---------- 운동별 규칙 ---------- */
  const E = {
    upright: '상체를 세워요', arch: '허리가 꺾였어요 · 갈비뼈를 내려요', sag: '엉덩이가 처졌어요 · 골반을 말아요',
    pike: '엉덩이가 너무 높아요', flat: '등을 평평하게 유지해요', hover: '무릎을 살짝 띄워요',
    hipUp: '골반을 더 들어 일직선으로', legHigh: '다리는 골반 높이까지만', armHigh: '팔은 어깨 높이까지만',
    squat: '무릎 말고 엉덩이를 뒤로 빼요', round: '등을 곧게 펴요', sway: '골반이 옆으로 밀려요 (스웨이)',
    head: '머리를 고정해요', level: '어깨 수평을 유지해요', rotate: '몸통이 돌아가요 · 정면 유지',
    drop: '골반이 한쪽으로 떨어져요', sitLower: '무릎을 조금 더 굽혀 앉아요', lean: '상체가 옆으로 기울었어요', backKnee: '뒷무릎을 펴요', elbow: '팔꿈치를 펴요'
  };
  // '버티는 자세에 아직 들어가지 않았다'는 뜻의 오류: 운동 중에만 알린다. 준비·휴식 중에는 그 자세에 들어가기 전(시작 자세: 벽에 기대 선 자세 · 무릎을 내려놓은 네발 자세)이 맞는 자세라서,
  // 바르게 준비한 사람에게 빨간 '무릎을 조금 더 굽혀 앉아요'를 띄우지 않는다 (세트가 시작되면 바로 알린다)
  const IN_SET = ['sitLower', 'hover'];
  const on = (c, k) => c ? [k] : [];
  // 반복 운동이 읽은 값 v를 시작 기준(s)이 0, 끝 기준(e)이 1이 되게 놓은 자리 q와 그 위치 st: q가 1을 넘으면 끝 위치(1), 0 아래면 시작 위치(0), 그 사이는 어느 쪽도 아님(null).
  // q는 추적기가 '정말 오갔는가'를 보는 데 쓴다(TRAVEL): 두 기준 사이에 멈춰 있는 몸은 관절 떨림만으로 두 기준을 넘나들 수 있다
  const band = (v, e, s) => { const q = (v - s) / (e - s); return { q, st: q > 1 ? 1 : q < 0 ? 0 : null }; };
  const kneeA = (P, h, k, a) => ang(P[h], P[k], P[a]);
  const SIT = 140;
  const TURN_END = 0.74, TURN_HOME = 0.88; // 어드레스 회전: 어깨의 가로 폭이 기준 자세의 이 비율 아래면 끝 위치, 위면 시작 위치
  const RULES = {
    hipFlexor: P => ({ errs: on(lean(P.S, P.H) > 20, 'upright'), st: null }),
    // 골반이 어깨 – 무릎 선 위로 넘어갔으면(d < 0) 일직선을 지나 더 민 것: 각도를 180도 너머로 이어서 센다. 안 그러면 허리를 꺾어 높이 민 자세가 '시작 위치로 돌아온 것'처럼 읽혀 '허리가 꺾였어요' 대신 '너무 빨라요'가 된다.
    // 끝 위치는 168도 위(그림이 움직이는 폭의 55%쯤: 35%만 든 것과 75%까지 든 것의 한가운데), 시작 위치는 157도 아래(엉덩이를 바닥에 다 내려놓지 않아도, 폭의 20~25%쯤 떠 있어도 된다)
    // 끝 위치는 골반이 바닥에서 떴을 때만이다(어깨와 받친 발을 이은 선 위로 그 선 길이의 6% 넘게): 누워서 다리를 뻗는 동작(데드버그)도 고관절은 펴지지만 골반은 바닥에 있다
    bridge: P => {
      const d = dev(P.S, P.H, P.K), a0 = ang(P.S, P.H, P.K), a = d < 0 ? 360 - a0 : a0, f = low(P.la, P.ra);
      const b = band(a, 168, 157);
      return { errs: on(d < -0.08, 'arch'), q: b.q, st: b.st === 1 && !(f.v < 0.4 || -dev(P.S, P.H, f) > 0.06) ? null : b.st };
    },
    plank: P => { const d = dev(P.S, P.H, P.A); return { errs: [...on(d > 0.06, 'sag'), ...on(d < -0.09, 'pike')], st: null }; },
    // 무릎이 떴는가는 바닥 선(손 – 발)에서 무릎까지의 높이로 본다(몸통 길이의 5% = 2~3cm). 화면에서 무릎이 발목보다 위인가로 보면, 폰이 10도 기울거나 몸이 돌아서 있을 때 무릎을 바닥에 댄 네발 자세가 버티는 것으로 인정됐다.
    // 등의 기울기도 바닥 선에 견준다: 어깨가 골반보다 얼마나 높은가(d: 몸통 길이 대비 = 기운 각도의 사인). 엉덩이를 치켜들어 골반이 어깨보다 10도 넘게 높으면, 또는 어깨가 30도 넘게 높으면 '등을 평평하게'.
    // 네발 자세에서 어깨는 골반보다 높은 것이 보통이다(팔이 허벅지보다 길다: 8~16도). 어느 쪽으로든 18도를 넘으면 알리던 때에는 그런 몸이 무릎을 띄우고 버텨도 인정되지 않았다. 손이나 발이 안 보이면 화면의 위아래로 본다
    bear: P => {
      const g = ground(P), d = g ? lift(P, P.S) - lift(P, P.H) : (P.H.y - P.S.y) / P.torso;
      return { errs: [...on(d < -0.17 || d > 0.5, 'flat'), ...on(!hover(P, 0.05), 'hover')], st: null };
    },
    sidePlank: P => ({ errs: on(dev(P.mS, P.mH, P.mA) > 0.06, 'hipUp'), st: null }),
    birdDog: P => {
      // 받친 손 · 발은 화면에서 더 낮은 쪽, 뻗는 손 · 발은 그 반대쪽 (몸통에서 먼 쪽으로 고르면 몸이 25도 돌아서 있을 때 뒤바뀐다)
      const hand = low(P.lw, P.rw), foot = low(P.la, P.ra), wr = hand === P.lw ? P.rw : P.lw, ank = foot === P.la ? P.ra : P.la, a = hand === P.lw ? 'l' : 'r', f = foot === P.la ? 'l' : 'r';
      // 뻗음 판정은 더 편 쪽 고관절 각도로 (발목까지의 거리 비율은 다리 길이에 따라 달라져 실제 몸에서는 맞지 않았음). 몸통 축(좌우의 가운데끼리)과 그 다리의 허벅지로 잰다(hipA)
      const h = Math.max(hipA(P, P.H, P.K), hipA(P, P.H2, P.K2));
      // 뻗은 발이 골반보다, 뻗은 손이 어깨보다 얼마나 높은가(몸통 길이 대비)는 '위쪽'을 받친 팔(손 → 어깨)과 받친 허벅지(무릎 → 골반)가 선 방향으로 잡아서 잰다: 네발 자세에서 둘은 바닥에 곧게 서 있다.
      // 화면의 위아래로 재면 폰이 5~10도만 기울어도, 몸통 선에서 재면 네발 자세에서 어깨가 골반보다 높은 몸(팔이 허벅지보다 긴 보통 사람: 8~16도)에서 바르게 뻗은 반복이 모두 거부됐다.
      // 그림은 발이 골반보다 0.04, 손이 어깨보다 0.17 높다 → 팔다리가 10도쯤 더 올라간 0.22 · 0.33부터 알린다. 받친 팔도 받친 허벅지도 안 보이면 높이는 따지지 않는다
      const up = [[hand, P[a + 's']], [P[f + 'k'], P[f + 'h']]].filter(q => q[0].v >= 0.4 && q[1].v >= 0.4).map(q => { const L = dist(q[0], q[1]) || 1; return [(q[1].x - q[0].x) / L, (q[1].y - q[0].y) / L]; });
      const over = (q, o) => up.reduce((m, u) => m + (q.x - o.x) * u[0] + (q.y - o.y) * u[1], 0) / (up.length || 1) / P.torso;
      return { errs: [...on(over(ank, P.mH) > 0.22, 'legHigh'), ...on(over(wr, P.mS) > 0.33, 'armHigh')], ...band(h, 140, 125) };
    },
    // 반복 운동의 끝 위치 기준은 안내 그림이 움직이는 폭의 35%와 75% 사이 한가운데(55%쯤)에 둔다: 35%만 가는 것은 세지 않고, 75%까지 가는 사람은 몸이 조금 돌아서 있거나 폰이 기울어도 넉넉히 센다.
    // 그림의 끝 자세에 바짝 붙이면, 설명대로 '허리가 뜨기 직전까지만' 뻗는 사람이 한 번도 인정되지 않는다. 시작 위치 기준은 폭의 20%까지 돌아온 것을 넉넉히 받는 자리에 둔다
    deadbug: P => { const k = Math.max(kneeA(P, 'lh', 'lk', 'la'), kneeA(P, 'rh', 'rk', 'ra')); return { errs: [], ...band(k, 138, 127) }; },
    // 안내 그림은 고관절이 108도(무릎 90도로 든 자세)에서 82도까지 26도만 움직인다. 91도 아래로 말아 올리면 끝 위치, 95.5도 위로 내리면 시작 위치.
    // 폭이 좁아서 몸이 15도만 돌아서 있어도 보이는 각도가 2~3도 달라진다: 두 무릎이 함께 움직이므로 어깨 · 골반 · 무릎 모두 좌우의 가운데로 잰다(sag)
    reverseCrunch: P => { const [s, h, k] = sag(P, 'S', 'H', 'K'), a = ang(s, h, k); return { errs: [], ...band(a, 91, 95.5) }; },
    hinge: P => {
      const h = ang(P.S, P.H, P.K), k = ang(P.H, P.K, P.A);
      return { errs: [...on(h < 140 && k < 130, 'squat'), ...on(P.ear.v > 0.5 && ang(P.ear, P.S, P.H) < 135, 'round')], ...band(h, 135, 153) };
    },
    splitSquat: P => { const k = Math.min(kneeA(P, 'lh', 'lk', 'la'), kneeA(P, 'rh', 'rk', 'ra')); return { errs: on(lean(P.S, P.H) > 20, 'upright'), ...band(k, 124, 140) }; },
    address: (P, c) => {
      if (!c.base) return { errs: [], st: null, needBase: true };
      // 돌린 만큼은 두 어깨의 가로 폭(P.swx)이 기준 자세보다 얼마나 줄었는가로 본다. 두 어깨 사이의 거리로 재면, 윗몸을 숙인 어드레스 자세에서는 돌린 어깨선이 화면에서 세로로 설 뿐 길이는 조금밖에 줄지 않아 끝까지 돌려도 세지 않는다.
      // 끝 위치는 폭이 TURN_END(74%) 아래로 줄었을 때(어깨가 42도쯤 돌았다), 시작 위치는 TURN_HOME(88%) 위로 돌아왔을 때. 폰이 정면에서 10~15도 비켜나 있으면 한쪽으로 돌릴 때는 폭이 덜 줄어 보이므로 넉넉히 둔다
      // (더 넉넉하게 80%로 두면, 가만히 선 사람의 어깨 폭이 관절 떨림만으로 기준을 넘나들어 '너무 빨라요'가 잘못 나온다)
      return { errs: [...on(Math.abs(P.mH.x - c.base.hx) > 0.35 * c.base.sw, 'sway'), ...on(Math.abs(P.nose.x - c.base.nx) > 0.5 * c.base.sw, 'head')], ...band(P.swx / c.base.sw, TURN_END, TURN_HOME) };
    },
    pallof: (P, c) => {
      if (!c.base) return { errs: [], st: null, needBase: true };
      const r = dist(P.mW, P.mS) / P.torso;
      return { errs: [...on(skew(P.ls, P.rs, P.mS, P.mH) > 10, 'level'), ...on(P.sw < 0.78 * c.base.sw, 'rotate')], st: r > 0.55 ? 1 : r < 0.35 ? 0 : null };
    },
    // 골반선 · 어깨선의 기울기는 몸통 선(골반 가운데 → 어깨 가운데)에 견줘 잰다(skew): 폰이 기울면 화면의 수평도 같이 기울어, 바르게 선 사람이 '골반이 떨어져요'에 걸렸다.
    // 골반선이 몸통과 직각에서 벗어났을 때 화면에서 더 기운 쪽이 골반이면 '골반이 떨어짐', 몸통이면 '상체가 기울었음'
    singleLeg: P => {
      const hp = skew(P.lh, P.rh, P.mS, P.mH), sh = skew(P.ls, P.rs, P.mS, P.mH), drop = tilt(P.lh, P.rh) >= lean(P.mS, P.mH);
      return { errs: [...on(hp > 7 && drop, 'drop'), ...on(sh > 9 || (hp > 9 && !drop), 'lean')], st: null };
    },
    hip9090: P => ({ errs: on(lean(P.mS, P.mH) > 22, 'upright'), ...band((P.mK.x - P.mH.x) / P.torso, 0.1, -0.1) }),
    clamshell: P => { const r = dist(P.lk, P.rk) / (dist(P.lh, P.rh) || 1e-3); return { errs: [], ...band(r, 1.6, 1.15) }; },
    wgs: P => {
      const k = Math.max(kneeA(P, 'lh', 'lk', 'la'), kneeA(P, 'rh', 'rk', 'ra')), top = Math.min(P.lw.y, P.rw.y);
      // 든 손이 어깨보다 몸통 길이의 10% 넘게 올라가면 끝 위치(그림은 어깨 아래 1.4에서 위 1.0까지 오간다: 그 폭의 60%쯤. 75%까지 든 손은 0.35~0.43), 어깨보다 10% 넘게 내려오면 시작 위치
      return { errs: on(k < 145, 'backKnee'), ...band((P.mS.y - top) / P.torso, 0.1, -0.1) };
    },
    // 두 다리가 벌어진 각도(골반 기준)로: 아래 무릎을 굽혀 발목이 조금 떨어져 있어도 '모은 자세'로 본다
    sideAbd: P => { const a = ang(P.la, P.mH, P.ra); return { errs: [], ...band(a, 20, 14) }; },
    // 벽 앉기로 보는 무릎 각도: SIT(140도) 아래. 설명이 '처음엔 높게, 익숙해지면 90도까지'이고 그림(이지·보통)이 107도쯤이라, 그림보다 조금 높게 앉아도 인정한다.
    // 벽 앉기의 혈압 연구들이 강도를 무릎 각도 95~135도로 처방한다(각도가 클수록 쉽다) → 135도에 관절 인식 오차만큼 여유. 거의 선 자세(시작 자세가 152도쯤)는 인정하지 않는다
    wallSit: P => ({ errs: on(kneeA(P, 'lh', 'lk', 'la') > SIT && kneeA(P, 'rh', 'rk', 'ra') > SIT, 'sitLower'), st: null }),
    // 고관절 각도는 몸통 축(좌우의 가운데끼리: sag)과 그 다리의 허벅지로 잰다(hipA. 버드독도): 가까운 쪽 어깨 · 골반에 먼 쪽 무릎을 섞어 재면 몸이 15~25도 돌아서 있을 때 각도가 10도 넘게 달라져, 그림의 75%까지 숙여도 세지 않았다
    sldl: P => {
      const h = Math.min(hipA(P, P.H, P.K), hipA(P, P.H2, P.K2));
      return { errs: on(P.ear.v > 0.5 && ang(P.ear, P.S, P.H) < 135, 'round'), ...band(h, 137, 155) };
    },
    // 바닥에 댄 무릎(화면에서 더 낮은 쪽) 위에 허벅지가 선 각도로 잰다: 무릎 → 골반 선이 바닥(그 무릎 → 짚은 손)에서 선 각도. 엉덩이를 뒤꿈치 쪽으로 보낼수록 눕는다. 그림은 90도에서 48도까지: 68도 아래면 끝 위치, 75도 위면 시작 위치.
    // 무릎과 짚은 손은 동작 내내 바닥의 제자리에 있고, 두 관절의 높이도 비슷하다(4~5cm): 폰이 기울어도, 어깨가 골반보다 높은 몸이어도 같게 읽힌다. 손은 그 무릎과 같은 쪽을 먼저 쓰고, 안 보이면 반대쪽, 둘 다 안 보이면 화면의 수평에서 잰다
    // (무릎이 접힌 각도 골반 – 무릎 – 발목으로 재던 때에는, 발끝을 세워 발목 관절이 무릎 관절보다 7~12cm 높은 사람의 시작 자세가 75도 언저리로 읽혀 한 번도 세지 않았다. 몸통과 허벅지의 각도로 재던 때에는 어깨가 높은 몸이 덜 접힌 것으로 읽혔다)
    rockback: P => {
      const s = P.lk.y >= P.rk.y ? 'l' : 'r', k = P[s + 'k'], h = P[s + 'h'], w = [P[s + 'w'], P[s === 'l' ? 'rw' : 'lw']].find(q => q.v >= 0.4);
      return { errs: [], ...band(w ? 180 - ang(h, k, w) : tilt(k, h), 68, 75) };
    },
    // 늘리는 팔만 펴면 된다 (당겨 주는 반대 팔은 굽혀져 있음): 보이는 팔 중 더 편 쪽으로 판정
    wrist: P => {
      const a = [['ls', 'le', 'lw'], ['rs', 're', 'rw']].filter(q => q.every(k => P[k].v >= 0.5)).map(q => ang(P[q[0]], P[q[1]], P[q[2]]));
      return { errs: on((a.length ? Math.max(...a) : ang(P.S, P.E, P.W)) < 155, 'elbow'), st: null };
    },
    // 손이 어깨보다 얼마나 높은가를 바닥 방향으로 잰다(몸통 길이 대비). 바닥 방향은 바닥에 놓인 다리(골반 → 발목)에서 얻는다: 화면의 위아래로 재면 폰이 기울었을 때 엎드려 있기만 해도 '든 자세'로 보이고,
    // 몸통 선(골반 → 어깨)을 손까지 늘여서 재면 어깨 · 골반의 떨림이 두 배로 커져 천천히 하는 사람이 '너무 빨라요'를 듣고, 팔과 함께 가슴을 드는 사람은 세지 않는다. 발목이 안 보이면 몸통 선의 방향으로 잰다
    // 그림은 손이 어깨 아래 0.10에서 위 0.21까지 오간다: 끝 위치는 0.055 위(폭의 50%쯤), 시작 위치는 -0.015 아래(폭의 27%쯤. 손을 바닥에 다 내려놓지 않아도 된다)
    proneY: P => {
      const [s, w, h, a] = sag(P, 'S', 'W', 'H', 'A'), o = P.A.v >= 0.4 ? a : s, dx = h.x - o.x, dy = h.y - o.y;
      const m = (dx >= 0 ? 1 : -1) * ((w.x - s.x) * dy - (w.y - s.y) * dx) / (Math.hypot(dx, dy) || 1) / P.torso; // 그 선에 수직이고 화면에서 위쪽인 방향으로
      return { errs: [], ...band(m, 0.055, -0.015) };
    }
  };
  const NONE = () => ({ errs: [], st: null });
  // 반복 횟수를 세는 운동 (규칙이 st: 0 시작 위치 / 1 끝 위치와, 읽은 값의 자리 q를 돌려줌: band)
  // 팔로프 프레스는 뺐다: 카메라를 보고 서서 카메라 쪽으로 미는 동작이라 화면(2D)에서는 손 위치가 거의 변하지 않아 셀 수 없다.
  // 대신 버티기처럼 '바로 서서 몸통이 돌아가지 않는 시간'으로 인정한다.
  const REPS = ['bridge', 'birdDog', 'deadbug', 'reverseCrunch', 'hinge', 'splitSquat', 'address', 'hip9090', 'clamshell', 'wgs', 'proneY', 'sideAbd', 'sldl', 'rockback'];

  /* ---------- 카메라 인정용 자세 판정 (v6) ----------
   * pre  시작 자세: 준비 단계에서 이 자세가 잡혀야 카운트다운을 시작한다 (반복 운동은 여기에 '끝 위치가 아닐 것'이 더해짐)
   * hold 버티기·규칙 없는 운동에서 '지금 그 자세인가': 맞는 동안만 인정 시간이 쌓인다 (없으면 몸이 보이고 방향이 맞으면 인정)
   * msg  시작 자세가 아닐 때 한 줄 / fix 운동 중 자세가 풀렸을 때 한 줄
   * 판정은 넉넉하게: 각도 여유를 크게 두고, 안 보이는 관절로는 탈락시키지 않는다. */
  const seen = (...q) => q.every(p => p.v >= 0.4);
  const horiz = P => tilt(P.S, P.H) < 40;                     // 몸통이 바닥과 나란히 (눕기·엎드리기·네발)
  const lineH = P => tilt(P.mS, P.mH) < 40;                   // 카메라를 보고 옆으로 누운 몸
  const upS = d => P => lean(P.S, P.H) < d;                   // 옆에서 본 몸통이 서 있음
  const upF = d => P => lean(P.mS, P.mH) < d;                 // 앞·뒤에서 본 몸통이 서 있음
  const feetApart = k => P => !seen(P.la, P.ra) || Math.abs(P.la.x - P.ra.x) > k * P.torso;
  const kneel = P => lean(P.S, P.H) < 30 && (!seen(P.lk, P.rk) || Math.abs(P.lk.y - P.rk.y) > 0.2 * P.torso); // 한쪽 무릎만 바닥에
  // 어깨가 팔 위로 들림 (엎드려 누운 것과 구분): 양쪽 팔 중 하나라도 어깨 아래에서 받치고 있거나, 어깨가 발보다 충분히 높을 때.
  // 한 손을 떼는 변형(베어 플랭크 손 떼기)은 카메라 쪽 손이 어깨에 올라가 있으므로 가까운 팔만 보면 안 된다
  const propped = P => {
    const y = [P.le, P.lw, P.re, P.rw].filter(q => q.v >= 0.4).map(q => q.y);
    return !y.length || Math.max(...y) - P.S.y > 0.3 * P.torso || (P.A.v >= 0.4 && P.A.y - P.S.y > 0.3 * P.torso);
  };
  const quad = P => horiz(P) && propped(P);                   // 네발 자세 (누운 것과 구분)
  const kneesUp = P => horiz(P) && (!seen(P.lk, P.rk) || P.mH.y - Math.min(P.lk.y, P.rk.y) > 0.15 * P.torso); // 누워서 무릎을 세움 (다리를 펴고 눕거나 엎드린 것과 구분)
  const onFeet = P => !seen(P.H, P.A) || Math.max(P.A.y, P.A2.y) - P.H.y > 0.7 * P.torso; // 서서 하는 동작: 골반이 발보다 충분히 위
  const arms = P => [P.lw, P.rw, P.le, P.re], knees = P => [P.lk, P.rk], head = P => [P.nose, P.ear], legs = P => [P.lk, P.rk, P.la, P.ra];
  // keep 반복 운동을 하는 내내 유지되는 자세 (없으면 pre). 운동 중 2초 넘게 벗어나 있으면 '그 운동을 하고 있지 않음'으로 본다
  // mv   움직임이 화면에서 보이는 '규칙 없는 템포 운동'에서 지켜볼 관절: 멈춤 구간보다 3.5초 넘게 안 움직이면 인정이 멈춘다 (span = '움직였다'고 볼 폭, 몸통 길이 대비. 없으면 MOVE)
  //      캣카우는 머리(등을 말고 펼 때 고개가 함께 오르내린다), 와이퍼는 무릎, 골반 말고 한 발 떼기(하드)는 다리. 지켜볼 관절이 하나도 안 보이면 움직임은 따지지 않는다(자세만 본다)
  //      움직임은 몸에서 재고(골반 가운데에서 그 관절까지), 가만히 있는 다른 관절들의 떨림보다 두 배 넘게 커야 하며, 두 번 이어서 보여야 인정이 시작된다 (추적기의 '움직임을 보는 운동' 주석)
  //      alt = 좌우를 번갈아 하는 동작: 먼 쪽 팔다리는 가까운 쪽에 가려 안 보일 수 있으므로, 한 번(한 템포)을 통째로 쉬는 것처럼 보여도 기다려 준다
  //      (골반 말기·호흡·팔로프처럼 화면에서 움직임이 거의 안 보이는 동작은 자세만 본다: 판정 때문에 바른 운동이 막히면 안 되므로)
  const POSE = {
    ppt: { pre: kneesUp, hold: kneesUp, msg: '무릎을 세우고 누워 주세요' },
    breath9090: { pre: kneesUp, hold: kneesUp, msg: '누워서 발을 벽에 대 주세요' },
    hipIR: { pre: kneesUp, hold: kneesUp, mv: knees, span: 0.08, alt: true, msg: '무릎을 세우고 누워 주세요' },
    catCow: { pre: quad, hold: quad, mv: head, span: 0.08, msg: '네발 자세를 잡아 주세요' },
    // 버티는 자세는 어깨 가운데–골반 가운데 선으로 본다: 가슴을 열면 위쪽 어깨가 들려, 가까운 쪽 어깨로 잰 몸통(horiz)은 기울어 보인다.
    // 그 선의 기울기는 바닥 선(짚은 손 – 발)에 견줘 50도까지: 어깨가 골반보다 높은 몸(8~16도)이 가슴을 열면(14도) 폰이 10도만 기울어도 화면에서는 40도를 넘는다
    tRot: { pre: quad, hold: P => slant(P, P.mS, P.mH) < 50 && propped(P), mv: arms, msg: '네발 자세를 잡아 주세요' },
    openBook: { pre: lineH, hold: lineH, mv: arms, msg: '옆으로 누워 두 팔을 앞으로 모아요' },
    hipFlexor: { pre: kneel, hold: kneel, msg: '한쪽 무릎을 꿇고 상체를 세워요' },
    // 버티는 자세: 네발 자세에서 무릎이 떴을 것. 띄운 것으로 보기 시작하는 높이는 몸통 길이의 7%, 한번 띄운 뒤에는 3%까지(벽 앉기와 같게): 무릎을 바닥에 댄 사람의 무릎이 떨림 속에서 5% 위로 읽혀 인정되지 않게
    bear: { pre: horiz, hold: (P, was) => quad(P) && hover(P, was ? 0.03 : 0.07), msg: '네발 자세를 잡아 주세요', fix: E.hover },
    plank: { pre: horiz, hold: P => tilt(P.S, P.H) < 35 && propped(P), msg: '엎드려 팔꿈치를 어깨 아래에 두세요', fix: '팔꿈치로 받치고 몸을 들어요' },
    // 버티는 자세: 팔꿈치로 받쳐 어깨가 들렸고(바닥 선에서 몸통 길이의 30% 넘게) 골반도 바닥에서 떴을 것(26% 넘게: 내려놓은 시작 그림은 20%, 그림의 75%까지 든 자세는 38%. 팔꿈치 · 발목 관절은 바닥에서 4~6cm 떠 있어 진짜 몸은 6%쯤 낮게 읽힌다).
    // 골반을 바닥에 내려놓은 시작 그림의 자세는 버티는 것이 아니다.
    // 화면의 기울기(몸 선이 8도 넘게 기울었는가)로 보면 폰이 10도만 기울어도 바른 사이드 플랭크가 '골반을 들어 올려요'에 섰다. 팔이나 발이 안 보일 때만 예전처럼 본다
    sidePlank: { pre: P => tilt(P.mS, P.mA) < 40, msg: '옆으로 누워 팔꿈치로 받쳐요', fix: '골반을 들어 올려요',
      hold: P => { const h = lift(P, P.mH); return tilt(P.mS, P.mA) < 40 && (h == null ? tilt(P.mS, P.mA) > 8 || Math.max(P.le.y, P.re.y) - Math.max(P.ls.y, P.rs.y) > 0.2 * P.torso : h > 0.26 && lift(P, P.mS) > 0.3); } },
    // 버티는 자세: 윗몸이 섰고, 발로 서 있고(골반이 디딘 발보다 충분히 위: 앉아서 두 발의 높이만 다른 자세 — 90/90으로 앉은 사람 — 는 한 발로 선 것이 아니다), 두 발의 높이가 다를 것
    singleLeg: { pre: upF(15), msg: '똑바로 서 주세요', fix: '한 발을 들어요',
      hold: P => lean(P.mS, P.mH) < 20 && onFeet(P) && (!seen(P.la, P.ra) || Math.abs(P.la.y - P.ra.y) > 0.12 * P.torso) },
    // 앉은 것으로 보기 시작하는 무릎 각도는 SIT보다 5도 깊게(135도), 한번 앉은 뒤에는 SIT + 3도까지: 벽에 기대 서 있기만 한 사람(152도)의 무릎이 떨림 속에서 140도 아래로 읽혀 인정되지 않게 (was = 방금까지 그 자세였는가)
    wallSit: { pre: upS(25), msg: '벽에 등을 대고 서 주세요', fix: '무릎을 굽혀 앉아요',
      hold: (P, was) => lean(P.S, P.H) < 30 && ang(P.H, P.K, P.A) < (was ? SIT + 3 : SIT - 5) && P.A.y - P.H.y > 0.4 * dist(P.K, P.A) },
    wrist: { pre: upS(25), msg: '서서 한 팔을 앞으로 뻗어요', fix: '한 팔을 앞으로 뻗어요',
      hold: P => lean(P.S, P.H) < 30 && Math.max(Math.abs(P.lw.x - P.ls.x), Math.abs(P.rw.x - P.rs.x)) > 0.35 * P.torso },
    bridge: { pre: horiz, msg: '무릎을 세우고 누워 엉덩이를 내려요' },
    reverseCrunch: { pre: horiz, msg: '누워서 무릎을 90도로 들어요' },
    deadbug: { pre: horiz, msg: '누워서 팔과 무릎을 들어요' },
    birdDog: { pre: horiz, msg: '네발 자세로 손과 무릎을 바닥에' },
    proneY: { pre: horiz, msg: '엎드려 팔을 머리 위로 뻗어요' },
    rockback: { pre: horiz, msg: '네발 자세로 한 다리를 옆으로 뻗어요' },
    hinge: { pre: upS(30), keep: onFeet, msg: '똑바로 서 주세요' },
    sldl: { pre: upS(30), keep: onFeet, msg: '똑바로 서 주세요' },
    splitSquat: { pre: P => lean(P.S, P.H) < 30 && feetApart(0.5)(P), msg: '다리를 앞뒤로 벌리고 서요' },
    wgs: { pre: feetApart(0.8), msg: '런지 자세로 두 손을 바닥에' },
    address: { msg: '어드레스 자세로 멈춰 주세요' },
    // 팔로프: 미는 동작은 화면에서 안 보이지만, 두 손을 가슴 앞에 들고 있는지는 보인다 (팔을 내리고 그냥 서 있는 것은 인정하지 않음)
    pallof: { pre: upF(20), msg: '카메라를 보고 똑바로 서 주세요', fix: '두 손을 가슴 앞에 모아요',
      hold: P => lean(P.mS, P.mH) < 20 && (!seen(P.lw, P.rw) || P.mH.y - Math.max(P.lw.y, P.rw.y) > 0.25 * P.torso) },
    hip9090: { pre: P => lean(P.mS, P.mH) < 30 && P.mK.y - P.mH.y < 0.5 * P.torso, msg: '앉아서 두 무릎을 한쪽으로 눕혀요' },
    clamshell: { pre: lineH, msg: '옆으로 누워 무릎을 모아요' },
    sideAbd: { pre: lineH, msg: '옆으로 누워 두 다리를 모아요' },
    // 차일드 포즈(v7.1): 카메라가 이끄는 세트에서 서 있거나 다리를 펴고 누운 사람의 시간이 가지 않게, 버티는 자세만 넉넉하게 본다 — 윗몸을 숙였고(수평에서 45도 안), 발이 엉덩이 가까이 접혀 있을 것.
    // 시작 자세(pre)는 두지 않는다: 준비 단계는 지금처럼 몸이 보이고 방향이 맞으면 시작한다
    child: { msg: '무릎 꿇고 엎드려 엉덩이를 발뒤꿈치 쪽으로', hold: P => tilt(P.S, P.H) < 45 && (!seen(P.H, P.A) || dist(P.H, P.A) < 0.9 * P.torso) }
  };
  POSE['ppt@hard'] = { ...POSE.ppt, mv: legs, alt: true }; // 변형 동작은 '운동@난이도'로 따로 둘 수 있다 (tracker의 o.key)
  // fam 자세의 큰 갈래(v7.1): 그 운동을 하는 몸통의 방향. 누워서 · 엎드려서 · 네발로 하는 운동인데 곧게 서 있거나(몸통이 수직에서 30도 안), 서서 · 앉아서 하는 운동인데 누워 있으면(수평에서 30도 안)
  //     그 운동의 자세 오류('엉덩이가 처졌어요' · '상체를 세워요')를 말해 주는 대신 시작 자세를 알려 준다. 갈래 안에서 기운 것(상체를 숙인 스플릿 스쿼트: 수직에서 20~60도)은 지금처럼 자세 오류다.
  //     윗몸을 깊이 숙이는 힙힌지 · 한발 힙힌지는 몸통 방향으로 가를 수 없어 '발로 서 있는가'로 보고, 몸통이 비스듬한 월드 그레이티스트는 두지 않는다
  const FLAT = P => lean(P.mS, P.mH) >= 30, UP = P => tilt(P.mS, P.mH) >= 30;
  for (const id of ['ppt', 'ppt@hard', 'breath9090', 'hipIR', 'bridge', 'reverseCrunch', 'deadbug', 'birdDog', 'bear', 'plank', 'sidePlank', 'catCow', 'proneY', 'rockback', 'tRot', 'openBook', 'sideAbd', 'clamshell', 'child']) POSE[id].fam = FLAT;
  for (const id of ['hipFlexor', 'singleLeg', 'wallSit', 'wrist', 'splitSquat', 'pallof', 'hip9090', 'address']) POSE[id].fam = UP;
  POSE.hinge.fam = POSE.sldl.fam = onFeet;
  // 방향 판정에서 봐주는 동작. FLIP 앞·뒤 어느 쪽으로 보여도 된다: 규칙이 앞뒤를 가리지 않고, 옆으로 누워 하는 동작은 반대쪽을 하려고 돌아누우면 등이 보인다
  // TURN 몸통을 돌리는 동작: 바르게 돌릴수록 어깨선이 돌아 다른 방향처럼 보인다 → 맞는 방향으로 한 번 보인 뒤의 운동 중에는 방향을 따지지 않는다 (안 그러면 끝까지 연 순간마다 '돌아서 주세요'가 된다)
  const FLIP = ['pallof', 'singleLeg', 'sidePlank', 'openBook', 'sideAbd'], TURN = ['tRot', 'openBook', 'wgs'];
  // 인정 기준 (넉넉하게 시작)
  const FAST = 0.3;   // 움직이는 시간이 템포의 30%보다 짧으면 '너무 빠름'
  const BAD = 0.6;    // 한 번 하는 동안 자세 오류가 이만큼(초) 이어지면 그 반복은 세지 않음
  const BLIP = 0.25;  // 좌우로 넘기는 동작: 이보다(초) 짧게 넘어갔다 돌아온 것은 반복이 아니라 관절 떨림이다: 세지도 거부하지도 않는다
  const PEAK = 0.3;   // 그 밖의 반복: 끝 위치에 머문 시간이 모두 합쳐 이보다(초) 짧은 것은 떨림이다(세지도 거부하지도 않는다). 시작 · 끝 기준 사이를 천천히 지나는 동안 끝 위치가 두세 장 읽혔다가 시작 위치로 읽히면,
                      // 시작 위치를 떠난 지는 오래여서 '너무 빨라요'가 잘못 나왔다(안내보다 천천히 하는 사람일수록, 작게 찍힌 몸일수록). 안내의 네 배 빠르기로 다녀온 반복도 끝 위치에는 0.5초쯤 머문다
  const TRAVEL = 1.7; // 반복: 한 번 하는 동안 읽은 값(q: 시작 기준 0 · 끝 기준 1)이 오간 폭이 두 기준 사이 거리의 이 배수는 되어야 센다. 두 기준 사이에 멈춰 있는 몸은 관절 떨림만으로 두 기준을 넘나든다(무릎을 골반 위에 세우고 가만히 누운 리버스 크런치,
                      // 반쯤 뻗은 채 멈춘 데드버그). 그림의 75%까지 갔다가 20%까지만 돌아오는 사람은 2.1~3배를 오가고, 고르게 흩어진 떨림 1%나 천천히 일렁이는 0.5%가 만드는 폭은 보통 · 하드에서 1.5배를 넘지 않는다(이지는 고르는 시간이 짧아(Q_K) 좁은 세로 화면이나 초당 10장 아래에서 가끔 넘는다: 그래도 세트를 끝내지는 못한다). 못 미치면 떨림으로 보고 세지도 거부하지도 않는다.
                      // (세로 화면에 작게 찍힌 몸에서 관절이 천천히 1%씩 일렁이면 데드버그 · 엎드려 Y는 떨림이 2~3배까지 흔들어 여전히 세어질 수 있다: 움직이는 사람과 가를 수 없는 화면이다. 이지에서 더 그렇고, 9:16 화면에서는 리버스 크런치 · 락백도)
  const Q_T = 0.6;    // 반복: 오간 폭은 읽은 값을 이만큼(초)에 걸쳐 고르게 한 값으로 잰다 (한 장씩의 떨림이 폭을 부풀리지 않게. 안내보다 25% 빠른 반복도 끝 위치 언저리에 1초쯤 머문다)
  const Q_K = 0.3;    // 반복: 고르는 시간은 그 난이도의 가는 시간 · 오는 시간 가운데 짧은 쪽의 이 배수를 넘지 않는다(이지는 한 번 가는 데 1초쯤 → 0.3초, 보통 · 하드는 2초 이상 → Q_T 그대로). 0.6초로만 고르면 끝에서 쉬지 않고 이어 하는 이지의 80% 깊이 반복은 오간 폭이 1.4~1.5로 읽혀 세어지지 않았다(재확인: 한발 힙힌지 26번 가운데 1번)
  const GRACE = 1;    // 버티기: 자세가 잠깐(초) 풀리거나 가려져도 이어서 인정
  const SLOW = 0.4;   // 버티기: '지금 그 자세인가'는 이만큼(초)에 걸쳐 고르게 한 값으로 본다
  const HOLD_IN = 0.12; // 버티기: 인정이 시작되려면 맞는 자세가 이만큼(초, 적어도 영상 3장) 이어져야 한다. 한 장만 우연히 맞아 보이는 것(관절 떨림)에 1초씩 인정되지 않게
  const WILD = 0.12;  // 사람이 아닌 것: 어깨 · 골반 네 점이 영상 한 장 사이에 평균 이만큼(화면 높이 대비) 넘게 옮겨 간 장이 이어지면 '몸이 안 보임'
  const AWAY = 2;     // 운동 중 이만큼(초) 그 운동 자세가 아니면 '자세 잡기' 안내
  const MOVE = 0.15;  // 움직임을 보는 운동: 지켜보는 관절이 지나간 자리의 폭이 몸통 길이의 이 비율을 넘어야 '움직였다' (동작마다 POSE의 span으로 바꿀 수 있다)
  const NOISE = 2;    // 움직임을 보는 운동: '움직였다'의 폭은 가만히 있는 관절들이 같은 동안 떨리며 지나간 자리의 폭(가운데 값)의 이 배수보다도 커야 한다
  const MV_MIN = 2;   // 움직임을 보는 운동: 상자를 새로 재기 시작해 이만큼(초)은 지나야 '움직였다'고 본다
  const MV_T = 0.35;  // 움직임을 보는 운동: 관절의 자리는 이만큼(초)에 걸쳐 고르게 한 값으로 본다
  const STILL_J = ['ls', 'rs', 'le', 're', 'lw', 'rw', 'lk', 'rk', 'la', 'ra']; // 떨림을 재는 관절 (그 동작에서 지켜보는 관절은 뺀다)
  const STILL = 3.5;  // 움직임을 보는 운동: 그 템포의 가장 긴 멈춤보다 이만큼(초) 더 안 움직이면 '움직이지 않는다' (멈춤 구간은 움직이지 않는 것이 맞다.
                      // 움직임은 기준 폭을 넘게 간 뒤에야 보이므로, 천천히 출발하고 천천히 멈추는 구간의 앞뒤 1초쯤은 멈춤처럼 보인다: 안내보다 30% 느리게 하는 사람까지 넉넉하게)
  const WHY_FAST = '너무 빨라요 · 천천히', START_MSG = '시작 자세를 잡아 주세요';
  // 운동 중인데 그 운동을 하고 있지 않을 때의 한 줄 (idle: pose 자세가 아님 / move 움직임이 없음 / deep 끝까지 가지 않음 / back 끝 위치에 머묾)
  const IDLE_MSG = { move: '동작을 시작해요', deep: '끝까지 움직여요', back: '시작 자세로 돌아와요' };
  const BASE_MSG = '기준 자세 저장 중 · 잠시 멈춰 주세요';

  /* ---------- 운동 하나를 따라가는 추적기 ---------- */
  // 멀리서도 알 수 있게: 보이는 관절 수와 화면 속 몸 크기로 인식 신호(0~3)와 거리 안내를 만든다
  const KEY = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28], TRUNK = [11, 12, 23, 24], USED = Object.values(I);
  function signal(lm) {
    if (!lm) return { sig: 0, seen: 0, hint: 'body' };
    const vis = i => (lm[i].visibility ?? 1) > 0.5;
    // 어깨·골반·무릎·발목 4묶음: 좌우 중 한쪽만 보여도 됨 (옆모습·누운 자세에서 먼 쪽 팔다리는 가려지므로)
    const groups = [[11, 12], [23, 24], [25, 26], [27, 28]], got = groups.filter(g => g.some(vis)).length;
    const v = KEY.filter(vis).map(i => lm[i]), seen = got / groups.length;
    if (got < 2 || v.length < 3) return { sig: 0, seen, hint: 'body' };
    const xs = v.map(q => q.x), ys = v.map(q => q.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), span = Math.max(x1 - x0, y1 - y0);
    const hint = got < 4 ? 'body' : span < 0.3 ? 'far' : (x0 < 0.01 || x1 > 0.99 || y0 < 0.01 || y1 > 0.99) ? 'near' : '';
    const sig = got === 4 && span >= 0.3 ? 3 : got >= 3 ? 2 : 1;
    return { sig, seen, hint };
  }
  const HINT = { body: '머리부터 발끝까지 화면에 들어오게 해 주세요', far: '조금 더 가까이 (한두 걸음)', near: '조금 뒤로 물러나 주세요' };
  // 운동 전 점검은 방향이나 자세 점수 대신 구도만 본다. 운동 중에 쓰는 네 묶음에 머리와 발끝도 확인한다.
  // 옆·뒷모습에서 코나 반대쪽 발이 가려질 수 있으므로 귀와 한쪽 발도 받아들인다.
  function framingHint(lm) {
    const { hint } = signal(lm);
    if (hint) return hint;
    const visible = i => (lm[i].visibility ?? 1) > 0.5;
    if (![0, 7, 8].some(visible) || ![31, 32].some(visible)) return 'body';
    return [0, 7, 8, 31, 32].some(i => visible(i) && Math.min(lm[i].x, lm[i].y, 1 - lm[i].x, 1 - lm[i].y) < 0.03) ? 'near' : '';
  }
  const VIEW_MSG = { side: '몸 옆면이 카메라를 향하게 돌아서 주세요', front: '카메라를 정면으로 봐 주세요', back: '카메라에 등을 보여 주세요', none: '온몸이 화면에 들어오게 2~3m 떨어져 주세요' };
  // tracker(id, want, { tp, per }): tp 그 난이도의 템포 [가기, 끝에서 멈춤, 오기, 숨 고르기](초), per 안내 그림 한 바퀴에 세는 횟수
  // step(lm, asp, now): now = 그 프레임의 시각(ms). 주지 않으면 초당 30장으로 본다.
  // 돌려주는 값에 v6에서 더한 것:
  //   start 시작 자세가 맞는가 (운동 중이 아닐 때만. 판정할 수 없는 운동은 null) / fix 시작 자세가 아닐 때 고칠 것 한 줄
  //   kind 'rep' 반복으로 인정 · 'time' 자세가 맞는 시간으로 인정
  //   reps 인정된 반복 수 / rej 인정 안 된 반복 수 / why 마지막으로 인정 안 된 이유 / vt 인정 시간(초)
  //   good 지금 인정되고 있는가 (운동 중에만. 반복 운동은 '그 운동을 하고 있는가', 준비·휴식 중 반복 운동은 null)
  //   idle good이 아닌 까닭: 'pose' 그 운동 자세가 아님 / 'move' 움직임이 없음 / 'deep' 끝까지 가지 않음 / 'back' 끝 위치에 머묾 (버티기 자세가 풀린 것은 null)
  //   lead (v7.1) 움직임을 보는 시간 운동에서 세트의 첫 움직임을 아직 확인하지 못했는가(움직임이 두 번 이어서 보여야 확인된다): good이어도 이 동안은 '인정될지 아직 모르는' 시간이다 (끝내 움직이지 않으면 화면이 그 시간을 무른다: SC.gate의 undo)
  function tracker(id, want, o = {}) {
    const rule = RULES[id] || NONE, pz = POSE[o.key] || POSE[id] || {}, rep = REPS.includes(id), keep = pz.keep || pz.pre || null;
    const based = rule.length > 1;                                                                 // 기준 자세와 견주는 규칙 (어드레스 회전·팔로프)
    const tp = o.tp || null, per = o.per === 2 ? 2 : 1;
    const cyc = tp ? (tp[0] + tp[1] + tp[2] + tp[3]) / per : 0;                                   // 템포대로 한 번에 걸리는 시간
    const one = tp ? (per === 2 ? tp[0] + tp[1] : tp[0] + tp[1] + tp[2]) : 3.2;                   // 그중 움직이는 시간 (가기 + 멈춤 + 오기)
    const minT = tp ? Math.max(1, FAST * one) : 0;                                                // 이보다 빠르면 세지 않음
    const qT = tp ? Math.min(Q_T, Q_K * Math.min(tp[0], tp[2])) : Q_T;                             // 읽은 값을 고르는 시간(초)
    const cap = (cyc || 6) * 1.5 + 2;                                                              // 한 번으로 인정해 주는 시간의 상한 (쉬다 한 번 한 것을 길게 쳐주지 않음)
    const idleT = ((cyc || 4.4) + 3) * 1000;                                                       // 이만큼(ms) 반복이 없으면 '운동을 하고 있지 않음' (안내가 바뀌고 자세 점수에서 빠짐)
    const stillT = tp && !pz.alt ? (Math.max(tp[1], tp[3]) + STILL) * 1000 : idleT;                // 움직임을 보는 운동: 이만큼(ms) 움직임이 없으면 인정이 멈춘다 (번갈아 하는 동작은 한 템포 + 3초)
    const leadT = tp ? Math.max(3, tp[3] * 0.75 + tp[0]) * 1000 : 3000;                            // 움직임을 보는 운동의 세트 첫머리: 안내 그림이 처음 가는 구간을 마칠 때까지(적어도 3초)는 첫 움직임을 기다려 준다
    const t = { id, want, kind: rep ? 'rep' : 'time', active: true, on: false, frames: 0, valid: 0, good: 0, reps: 0, rej: 0, why: '', vt: 0, st: null, err: {}, ctx: {}, sm: null,
      now: null, mark: null, rep: null, acc: { bad: 0, k: {} }, leftAt: null, flipAt: null, lastOk: false, okAt: null, hold: false, se: null, sok: false,
      seenAt: null, poseAt: null, moveAt: null, actAt: null, midAt: null, shallow: false, pv: 0, pg: 0, box: null, boxAt: 0, mv: null, movedAt: null, hit0: null, overAt: null, lead: null, faced: false, okFrom: null, okN: 0, raw: null, wild: 0, pe: null, pok: false, qs: null, qh: [] };
    // 진행 중인 반복인가: 시작 위치를 떠난 지 한 번 움직일 시간(+1초)이 안 지났고, 방금(1초 안)까지 몸이 보였고 그 운동 자세였을 때.
    // 끝 위치처럼 보이는 자세로 쉬거나 서 있는 것, 화면 밖으로 나간 것은 진행 중이 아니다 (그 시간을 인정하면 가만히 있어도 인정 시간이 붙는다)
    const live = (now, from) => now - from <= (one + 1) * 1000 && t.seenAt != null && now - t.seenAt <= 1000 && (!keep || now - t.poseAt <= 1000);
    // 아직 끝나지 않은 반복 몫: 끝 위치까지 바르게 간 반복이 진행 중일 때만, 세트가 끝나는 순간 그 시간을 인정한다 (마지막 한 번이 통째로 날아가지 않게)
    const pend = now => !t.on || !rep || t.mark == null || t.acc.bad >= BAD ? 0
      : per === 2 ? (t.lastOk && live(now, t.mark) ? Math.min((now - t.mark) / 1000, cyc || 5) : 0)
      : t.rep && live(now, t.rep.t0) ? Math.min((now - t.mark) / 1000, cap) : 0;
    // 반복 운동의 자세 점수: 프레임을 모아 두었다가(pv·pg) 반복을 한 번 마칠 때 넣는다. 운동을 하고 있지 않은 동안의 프레임은 버린다
    const commit = () => { t.valid += t.pv; t.good += t.pg; t.pv = t.pg = 0; };
    // 방금 마친 반복이 오간 폭: 시작 위치를 떠나기 1.5초 전부터 지금까지, 고르게 한 q가 지나간 범위(두 기준 사이의 거리를 1로 한 값)
    const travel = (now, from) => { let lo = Infinity, hi = -Infinity; for (let i = t.qh.length - 2; i >= 0 && t.qh[i] >= from - 1500; i -= 2) { const q = t.qh[i + 1]; if (q < lo) lo = q; if (q > hi) hi = q; } return hi - lo; };
    const judge = (now, dur, top, t0) => { // 한 번을 마쳤을 때: 자세 오류 → 오간 폭 → 너무 빠름 순으로 확인 (top = 그동안 끝 위치에 머문 시간, t0 = 시작 위치를 떠난 때. 좌우로 넘기는 동작은 둘 다 없다)
      if (minT && (top == null ? dur < BLIP : top < PEAK)) return;
      const k = Object.keys(t.acc.k).sort((a, b) => t.acc.k[b] - t.acc.k[a])[0];
      if (t.acc.bad >= BAD) { t.rej++; t.why = E[k]; t.lastOk = false; }
      else if (minT && t0 != null && travel(now, t0) < TRAVEL) return; // 오간 폭이 작다: 두 기준 사이에 멈춘 몸의 떨림이다. 세지도 거부하지도 않는다('너무 빨라요'보다 먼저 본다: 떨림이 만든 짧은 반복에 꾸중하지 않게)
      else if (minT && dur < minT) { t.rej++; t.why = WHY_FAST; t.lastOk = false; }
      else { t.reps++; t.vt += Math.min((now - t.mark) / 1000, cap); t.lastOk = true; }
      t.mark = t.moveAt = now; t.acc = { bad: 0, k: {} }; t.shallow = false; commit();
    };
    // 기준 자세 (어드레스 회전·팔로프): 가만히 선 자세의 골반·머리 위치(hx, nx)와 어깨 폭(sw).
    // 준비 중에는 '정면으로 가만히 선 가장 최근 자세'로 계속 새로 잡는다 (걸어 들어오거나 일어나는 모습이 기준이 되지 않게).
    // 운동 중에는 그대로 두되, 기준에서 벗어난 채 오래 그대로면 그 자리로 옮긴다 (자리를 옮겼거나 기준이 잘못 잡힌 것).
    // 어깨 폭은 몸통을 돌리면 좁아지기만 한다. 그래서 넓어진 쪽은 1초만 그대로여도 옮기고,
    // 좁아진 쪽은 한 템포(+2초, 적어도 6초)가 지나도록 한 번도 기준 폭 가까이 돌아오지 않았을 때만 그동안의 최대 폭으로 옮긴다 (돌린 채 멈춘 자세가 기준이 되지 않게)
    // 움직임을 보는 운동: 관절 하나(p)의 자리를 골반 가운데(c)에서 재어 시간으로 고르게 하고(w), 지나간 자리의 상자를 넓힌다 → 그 상자의 대각선.
    // 처음 반 초쯤은 고르게 한 자리가 자리를 잡는 동안이다: 평균으로 빨리 맞추고 상자에는 넣지 않는다 (첫 장의 떨린 자리에서 제자리로 돌아오는 길이 '움직임'으로 읽히지 않게)
    const roam = (m, i, p, c, w) => {
      const x = p.x - c.x, y = p.y - c.y, a = m[i] || (m[i] = { x, y, n: 0, at: t.now, b: null }), k = Math.max(w, 1 / ++a.n);
      a.x += (x - a.x) * k; a.y += (y - a.y) * k;
      if (a.n < 4 || t.now - a.at < MV_T * 1500) return 0;
      const b = a.b || (a.b = [a.x, a.y, a.x, a.y]);
      b[0] = Math.min(b[0], a.x); b[1] = Math.min(b[1], a.y); b[2] = Math.max(b[2], a.x); b[3] = Math.max(b[3], a.y);
      return Math.hypot(b[2] - b[0], b[3] - b[1]);
    };
    const win = [], span = Math.max(6, cyc + 2) * 1000;
    const steady = (k, ms, tol) => { // 최근 ms 동안 값 k가 거의 그대로였으면 그 평균, 아니면 null (tol = 어깨 폭 대비 허용 범위)
      let lo = Infinity, hi = -Infinity, sum = 0, sw = 0, n = 0, first = t.now;
      for (let i = win.length - 1; i >= 0 && t.now - win[i].t <= ms; i--) { const q = win[i]; lo = Math.min(lo, q[k]); hi = Math.max(hi, q[k]); sum += q[k]; sw += q.sw; n++; first = q.t; }
      return n >= 5 && t.now - first >= ms * 0.8 && hi - lo < tol * sw / n ? sum / n : null;
    };
    const rebase = (P, v) => {
      const b = t.ctx.base;
      win.push({ t: t.now, hx: P.mH.x, nx: P.nose.x, sw: id === 'address' ? P.swx : P.sw }); // 어드레스 회전의 기준 폭은 가로 폭
      while (t.now - win[0].t > span + 500) win.shift();
      if (!t.on || !b) {
        if (v !== want && id !== 'pallof') return; // 팔로프는 등을 보이고 서도 된다(FLIP): 그 방향으로도 기준을 잡는다
        // 허용 범위는 관절 떨림(화면의 2%)에도 '가만히 섰다'가 잡히게 넉넉히 둔다: 좁게 두면 가만히 서 있어도 기준이 잡히지 않아 '잠시 멈춰 주세요'에서 준비가 끝나지 않는다 (걸어 들어오는 모습은 반 초에 어깨 폭만큼 움직이므로 여전히 걸러진다)
        const hx = steady('hx', 500, 0.3), nx = steady('nx', 500, 0.4), sw = steady('sw', 500, 0.25);
        if (hx != null && nx != null && sw != null) t.ctx.base = { hx, nx, sw };
        return;
      }
      if (t.frames % 5) return; // 운동 중에는 가끔만 확인
      const wide = steady('sw', 1000, 0.12), hx = steady('hx', 6000, 0.15), nx = steady('nx', 6000, 0.2);
      let max = 0; for (const q of win) if (t.now - q.t <= span) max = Math.max(max, q.sw);
      if (wide != null && wide > 1.12 * b.sw) b.sw = wide; else if (t.now - win[0].t >= span * 0.9 && max < (id === 'address' ? TURN_HOME : 0.85) * b.sw) b.sw = max;
      if (hx != null && Math.abs(hx - b.hx) > 0.2 * b.sw) b.hx = hx;
      if (nx != null && Math.abs(nx - b.nx) > 0.3 * b.sw) b.nx = nx;
    };
    t.step = (lm, asp, now) => {
      t.frames++;
      if (now == null) now = t.now == null ? 0 : t.now + 1000 / 30;
      const dt = t.now == null ? 0 : Math.max(0, Math.min(0.5, (now - t.now) / 1000)); // 프레임이 끊겨도 한 번에 0.5초까지만
      t.now = now;
      if (t.active !== t.on) { // 운동 시작·멈춤(준비·휴식·일시정지)이 바뀜
        if (t.on) { const p = pend(now); t.vt += p; if (p > 0) commit(); }
        t.on = t.active; t.rep = null; t.acc = { bad: 0, k: {} }; t.lastOk = false;
        t.mark = t.on ? now : null; t.flipAt = t.on && t.st !== null ? now : null;
        t.actAt = t.moveAt = t.poseAt = now; t.midAt = null; t.shallow = false; t.pv = t.pg = 0;
        t.box = t.mv = null; t.movedAt = t.hit0 = t.overAt = null; t.lead = pz.mv && t.on ? 0 : null; t.qs = null; t.qh = [];
      }
      // okNow: 지금 프레임의 자세가 인정되는가 (버티기·규칙 없는 운동). 잠깐 풀리거나 가려지는 것은 GRACE초까지 이어서 인정
      const out = (x, okNow) => {
        if (!rep) {
          // 인정이 이어지는 중이면 맞는 한 장으로 계속 이어 가고, 끊겨 있었으면 맞는 자세가 HOLD_IN초(영상 3장) 이어진 뒤에 시작한다
          if (!okNow) { t.okFrom = null; t.okN = 0; }
          else { if (t.okFrom == null) t.okFrom = now; t.okN++; if ((t.okAt != null && now - t.okAt <= GRACE * 1000) || (t.okN >= 3 && now - t.okFrom >= HOLD_IN * 1000)) t.okAt = now; }
          t.hold = t.okAt != null && now - t.okAt <= GRACE * 1000;
          if (t.on && t.hold) { if (t.lead != null) t.lead += dt; else t.vt += dt; } // lead: 첫 움직임이 보이기 전의 시간은 따로 모아 둔다
        }
        // lead: 움직임을 보는 운동에서 세트를 시작해 아직 첫 움직임이 보이지 않았다 (그동안의 시간은 움직임이 보여야 돌려준다 → 화면은 그동안 세트를 보내되, 끝내 움직임이 없으면 무른다)
        return { errs: [], reps: t.reps, score: t.score(), sig: 0, hint: '', start: null, fix: null, kind: t.kind, vt: t.vt, good: rep ? null : t.on && t.hold, lead: !rep && t.on && t.lead != null, idle: null, rej: t.rej, why: t.why, ...x };
      };
      if (!lm) { win.length = 0; return out({ view: 'none', ok: false, msg: VIEW_MSG.none, hint: 'body' }, false); }
      // 사람이 아닌 것을 사람으로 보지 않는다: 진짜 몸은 영상 한 장 사이에 몸통이 화면을 가로질러 튀지 않는다. 한 번 튄 것(다시 잡힘)은 그 자리에서 새로 보고, 이어서 튀면 '몸이 안 보임'
      const jump = t.raw ? TRUNK.reduce((a, i) => a + Math.hypot((lm[i].x - t.raw[i].x) * asp, lm[i].y - t.raw[i].y), 0) / TRUNK.length : 0;
      t.raw = lm; t.wild = jump > WILD ? t.wild + 1 : 0;
      if (t.wild) { t.sm = null; t.mv = t.box = null; } // 다시 잡힌 몸은 움직임도 그 자리에서 새로 잰다 (건너뛴 거리가 '움직임'이 되지 않게)
      if (t.wild >= 2) { win.length = 0; return out({ view: 'none', ok: false, msg: VIEW_MSG.none, hint: 'body' }, false); }
      // 떨림 줄이기 (판정에 쓰는 관절 15개만 고른다: 영상 한 장마다 만드는 값을 줄인다)
      if (t.sm) { const o = new Array(33), m = t.sm; for (const i of USED) { const q = lm[i]; o[i] = { x: m[i].x * 0.5 + q.x * 0.5, y: m[i].y * 0.5 + q.y * 0.5, visibility: q.visibility }; } t.sm = o; } else t.sm = lm;
      const P = build(t.sm, asp), v = view(P), sg = signal(t.sm), x = { sig: sg.sig, hint: sg.hint };
      const plain = v === want || (want !== 'side' && v !== 'side' && v !== 'none' && FLIP.includes(id));
      if (plain) t.faced = true;
      const ok = plain || (id === 'address' && !!t.ctx.base && v !== 'none') // 어드레스 회전: 기준 자세를 잡은 뒤에는 몸통이 돌아가 옆모습처럼 보여도 계속 본다 (안 그러면 돌린 순간을 놓침)
        || (TURN.includes(id) && t.on && t.faced && v !== 'none');
      if (!ok) { t.se = null; t.sok = false; win.length = 0; return out({ view: v, ok, msg: VIEW_MSG[v === 'none' ? 'none' : want], ...x }, false); }
      t.seenAt = now;
      if (based) rebase(P, v);
      const r = rule(P, t.ctx);
      if (r.needBase) return out({ view: v, ok, msg: BASE_MSG, ...x, start: t.on ? null : false, fix: t.on ? null : BASE_MSG }, false); // 가만히 설 때까지 기다림
      for (const k in E) t.err[k] = (t.err[k] || 0) * 0.8 + (r.errs.includes(k) ? 0.2 : 0); // 0.5초 이상 이어지는 오류만
      const all = Object.keys(t.err).filter(k => t.err[k] > 0.5).sort((a, b) => t.err[b] - t.err[a]);
      const off = !!pz.fam && !pz.fam(P); // 자세의 큰 갈래가 다르다(누워서 하는 운동인데 서 있음 등): 자세 오류 대신 시작 자세를 알려 주고, 인정하지 않는다
      const errs = off ? [] : t.on ? all : all.filter(k => !IN_SET.includes(k)); // 알려 줄 오류 (인정 판정은 아래에서 all로: 준비 중에 걸러 낸 오류가 세트 첫머리의 인정으로 새지 않게)
      // 시작 자세 (준비 중에만): 자세 위치가 맞고, 반복 운동은 끝 위치에 가 있지 않을 것. 떨림에 깜빡이지 않게 조금 늦게 바뀐다
      let start = null;
      if (!t.on && (pz.pre || rep)) {
        const raw = (!pz.pre || pz.pre(P)) && !(rep && per === 1 && r.st === 1) ? 1 : 0;
        t.se = t.se == null ? raw : t.se * 0.7 + raw * 0.3;
        start = t.sok = t.sok ? t.se > 0.35 : t.se > 0.65;
      } else { t.se = null; t.sok = false; }
      // 버티기: 지금 그 자세인가. 한 장씩 보지 않고 SLOW초에 걸쳐 고르게 한 값(pe: 그 자세로 보인 장의 비율)이 0.7을 넘어야 그 자세로 보고, 0.3 아래로 내려가야 풀린 것으로 본다:
      // 기준 바로 바깥에 가만히 있는 사람(벽에 기대 서 있기만 함: 무릎 152도, 기준 140도)이 관절 떨림으로 열 장에 한 장꼴로 '맞는 자세'가 되어 인정되지 않게. 처음 본 장은 그대로 믿는다(이미 그 자세로 기다리는 사람을 늦추지 않는다)
      let posed = true;
      if (!rep && pz.hold) {
        const pin = pz.hold(P, t.pok) ? 1 : 0;
        t.pe = t.pe == null ? pin : t.pe + (pin - t.pe) * (1 - Math.exp(-dt / SLOW));
        posed = t.pok = t.pok ? t.pe > 0.3 : t.pe > 0.7;
      }
      let idle = null, moved = true;
      if (t.on && rep) { // 준비·휴식 중 자세는 점수와 반복에 넣지 않음 (안내는 계속)
        t.pv++; if (!errs.length) t.pg++;
        if (per === 2) { // 좌우로 번갈아 넘기는 동작: 넘어갈 때마다 1회 (넘긴 자리에서 버틴 시간 + 넘기는 시간으로 빠르기를 봄)
          if (errs.length) { t.acc.bad += dt; t.acc.k[errs[0]] = (t.acc.k[errs[0]] || 0) + dt; }
          if (r.st !== null && t.flipAt == null) t.flipAt = now;
          else if (r.st !== null && t.st !== null && r.st !== t.st) { judge(now, (now - t.flipAt) / 1000); t.flipAt = now; }
        } else { // 한 번 = 시작 위치(0) → 끝 위치(1) → 시작 위치(0)
          // 읽은 값을 고르게 해서 지난 30초치를 적어 둔다(시각, 값을 번갈아): 반복을 마칠 때 오간 폭을 잰다(travel)
          if (typeof r.q === 'number') { t.qs = t.qs == null ? r.q : t.qs + (r.q - t.qs) * (1 - Math.exp(-dt / qT)); t.qh.push(now, t.qs); if (now - t.qh[0] > 30000) t.qh.splice(0, 2); }
          if (errs.length && r.st !== 0) { t.acc.bad += dt; t.acc.k[errs[0]] = (t.acc.k[errs[0]] || 0) + dt; }
          if (r.st === 1 && t.st === 0) { t.rep = { t0: t.leftAt == null ? now : t.leftAt, top: 0, m0: t.moveAt }; t.moveAt = now; }
          if (r.st === 1 && t.rep) t.rep.top += dt;
          if (r.st === 0) {
            // 세지도 거부하지도 않은 것(떨림)은 움직임으로도 치지 않는다: '마지막으로 움직인 때'를 그 앞으로 되돌린다 → 두 기준 사이에 멈춰 있는 사람은 떨림이 이어져도 한 템포 뒤에 '끝까지 움직여요'를 듣는다
            if (t.rep) { const n = t.reps + t.rej; judge(now, (now - t.rep.t0) / 1000, t.rep.top, t.rep.t0); if (t.reps + t.rej === n) { t.moveAt = t.rep.m0; t.shallow = true; } t.rep = null; }
            else if (t.midAt != null && now - t.midAt > 500) t.shallow = true; // 시작 위치를 벗어났다가 끝까지 못 가고 돌아옴
            t.midAt = null;
            t.acc = { bad: 0, k: {} }; // 시작 위치에 머무는 동안의 흔들림은 다음 반복에 넘기지 않음
          } else if (r.st === null && t.st === 0 && t.midAt == null) t.midAt = now;
        }
        // 운동 중인데 그 운동을 하고 있지 않은가: 그 운동 자세가 아니거나(서 있음 등), 한 템포가 지나도록 반복이 진행되지 않음.
        // 인정에는 영향이 없다(인정은 반복으로만). 화면이 '좋아요' 대신 무엇을 할지 알려 주고, 그동안의 프레임은 자세 점수에서 뺀다
        // 그 운동의 자세를 벗어난 채로(일어섬 · 지나가는 다른 사람) 0.3초가 넘으면 하던 반복은 버린다: 누웠다 일어났다만 해도 서 있는 몸이 '끝 위치'로 읽혀 브릿지 · 데드버그 · 버드독이 한 번씩 세어졌다
        if ((!keep || keep(P)) && !off) t.poseAt = now; else if (now - t.poseAt > 300) { t.rep = null; t.flipAt = t.midAt = null; }
        idle = now - t.poseAt > AWAY * 1000 ? 'pose' : now - t.moveAt <= idleT ? null : t.rep ? 'back' : t.shallow ? 'deep' : 'move';
        if (idle) t.pv = t.pg = 0;
      } else if (t.on) {
        if (posed) { t.valid++; if (!errs.length) t.good++; } // 그 자세가 아닌 동안은 자세 점수에 넣지 않는다
        if (pz.mv) {
          // 지켜보는 관절이 지나간 자리의 폭으로 본다: 관절마다 '마지막으로 움직였다고 본 뒤' 지나간 자리의 범위(상자)를 넓혀 가다가 그 대각선이 기준을 넘으면 '움직였다' → 그 자리에서 새 상자.
          // (마지막 자리 한 점에서 잰 거리로 보면, 움직이는 폭이 기준의 두 배가 안 되는 동작은 시작 자리로 꼭 돌아와야만 다시 잡힌다: 와이퍼를 바르게 하는데도 '동작을 시작해요'에 갇혔다)
          // 자리는 화면이 아니라 몸에서 잰다(골반 가운데에서 그 관절까지): 사람이 통째로 조금씩 밀리거나 폰이 흔들리는 것은 움직임이 아니다.
          // 떨림에 속지 않게 MV_T초에 걸쳐 고르게 한 자리로 재고(영상이 초당 몇 장이든 같게), 한 템포가 지나도록 기준을 못 넘긴 상자는 버리고 새로 잰다(느린 흐트러짐이 쌓여 움직임이 되지 않게)
          // '움직였다'의 폭은 떨림보다 뚜렷이 커야 한다: 떨림은 그 동작에서 가만히 있는 관절들(지켜보지 않는 어깨 · 팔 · 다리)이 같은 동안 지나간 자리의 폭으로 잰다(가운데 값) → 그 NOISE배와 기준 폭 가운데 큰 쪽을 넘어야 한다.
          // (영상 한 장 사이의 떨림으로 재면 천천히 일렁이는 떨림을 놓친다: 가만히 있는 사람의 캣카우 · 와이퍼 세트가 30초 만에 끝났다. 가만히 있는 관절은 천천히 일렁이는 것까지 같은 만큼 일렁인다)
          const q = pz.mv(P), c = P.mH, base = (pz.span || MOVE) * P.torso, w = 1 - Math.exp(-dt / MV_T);
          if (!t.mv) t.mv = { q: [], r: [] };
          if (!t.box || now - t.boxAt > idleT) { t.box = true; t.boxAt = now; t.overAt = null; for (const a of t.mv.q.concat(t.mv.r)) if (a) a.b = null; }
          const still = STILL_J.map(k => P[k]).map((p, i) => (p.v < 0.4 || q.includes(p) ? -1 : roam(t.mv.r, i, p, c, w))).filter(d => d >= 0).sort((a, b) => a - b);
          const need = Math.max(base, NOISE * (still.length ? still[still.length >> 1] : 0));
          let over = false, vis = false, hid = false;
          q.forEach((p, i) => {
            if (p.v < 0.4) { hid = true; return; }
            vis = true;
            if (roam(t.mv.q, i, p, c, w) > need) over = true;
          });
          // 상자를 새로 잰 지 MV_MIN초가 안 됐으면 아직 믿지 않는다(막 재기 시작한 짧은 동안의 폭은 들쭉날쭉해서 떨림끼리도 두 배씩 차이 난다). 그때까지 넘은 채로 있으면 처음 넘은 때에 움직인 것으로 친다
          // 그 운동의 자세가 아닌 동안(자세를 잡으러 오가는 중 · 지나가는 다른 사람)의 움직임은 치지 않는다: 상자를 그 자리에서 새로 잰다
          if (!posed || off) { over = false; t.box = null; }
          t.overAt = over ? (t.overAt == null ? now : t.overAt) : null;
          const hit = over && now - t.boxAt >= MV_MIN * 1000;
          if (hit) { t.box = null; t.hit0 = t.movedAt; t.movedAt = t.overAt; t.overAt = null; }
          // '움직이고 있다' = 움직임이 방금(stillT 안) 보였고, 그 앞의 것과 이어져 있다(한 템포 + 3초 안). 한 번만 보인 것은 떨림일 수 있다: 다음 것이 보여야 인정한다.
          // 방금 = 마지막으로 확인된 움직임이 stillT 안이거나, 그 뒤 stillT 안에 시작된 움직임이 지금 확인을 기다리는 중(MV_MIN초)이거나: 확인이 늦는 만큼을 '안 움직였다'로 치지 않는다
          const fresh = t.movedAt != null && (now - t.movedAt <= stillT || (t.overAt != null && t.overAt - t.movedAt <= stillT)), sure = fresh && t.hit0 != null && t.movedAt - t.hit0 <= idleT;
          // 세트를 시작해 첫 움직임이 보이기까지의 짧은 시간은 돌려준다(첫 움직임이 제때 보였고, 다음 움직임이 이어졌을 때). 지켜볼 관절이 안 보이면 움직임을 따질 수 없다: 자세만 보는 운동처럼 인정한다
          // 번갈아 하는 동작에서 지켜볼 관절 일부가 가려져 있으면 첫 번이 가려진 쪽일 수 있다: 첫 움직임을 한 템포 더 기다려 준다 (안 그러면 먼 쪽 다리부터 시작한 사람의 세트가 '동작을 시작해요'와 함께 처음으로 되돌아간다)
          const wait = leadT + (pz.alt && hid ? cyc * 1000 : 0), timely = at => at - t.actAt <= wait + GRACE * 1000;
          if (t.lead != null && (sure || !vis)) { if (!vis || timely(t.hit0)) t.vt += t.lead; t.lead = null; }
          moved = !vis || sure || (t.lead != null && (now - t.actAt <= wait || (fresh && timely(t.movedAt))));
          // '동작을 시작해요'는 인정이 정말 멈춘 뒤에 알린다(이어 주는 GRACE초가 지난 뒤): 멈춤 구간이 조금 길어져 1초 안에 다시 움직인 사람에게 깜빡 뜨지 않게
          if (posed && !moved && !(t.okAt != null && now - t.okAt <= GRACE * 1000)) idle = 'move';
        }
      }
      if (r.st === 0) t.leftAt = now;
      if (r.st !== null) t.st = r.st;
      const msg = off ? pz.msg || START_MSG : errs.length ? E[errs[0]] : t.on && !posed ? pz.fix || pz.msg : idle ? (idle === 'pose' ? pz.msg || START_MSG : IDLE_MSG[idle]) : sg.hint ? HINT[sg.hint] : '좋아요! 그대로';
      // fix: 시작 자세가 아닐 때 무엇을 고칠지 한 줄 (준비 단계에서 화면이 msg 대신 보여 줌. 휴식 중에는 쓰지 않음)
      return out({ view: v, ok, msg, errs: errs.map(k => E[k]), faults: errs, ...x, start, fix: start === false ? pz.msg || START_MSG : null, idle, ...(rep && t.on ? { good: !idle } : {}) }, sg.sig >= 2 && !all.length && posed && moved && !off);
    };
    t.score = () => t.valid > 10 ? Math.round(t.good / t.valid * 100) : null;
    t.vsec = () => t.vt + pend(t.now); // 지금까지의 인정 시간 (진행 중인 반복 몫 포함)
    return t;
  }
  // 추적기 하나를 감싼 것. 카메라(open)가 쓰고, 화면 시험에서는 카메라 대신 가짜 관절을 넣을 때 쓴다
  function session() {
    let trk = null;
    return {
      setExercise(id, want, active, o) { trk = tracker(id, want, o); trk.active = !!active; },
      setActive(on) { if (trk) trk.active = !!on; },
      feed(lm, asp, now) { return trk ? trk.step(lm, asp, now) : null; },
      result() { return trk ? { form: trk.score(), reps: trk.reps, vt: trk.vsec(), rej: trk.rej } : { form: null, reps: null, vt: 0, rej: 0 }; }
    };
  }

  /* ---------- 카메라 / 모델 ---------- */
  const url = p => new URL(p, location.href).href;
  let model = null, loading = null;
  function load() {
    if (model) return Promise.resolve(model);
    if (!loading) loading = (async () => {
      const m = await import(url('vendor/mediapipe/vision_bundle.mjs'));
      const fs = { wasmLoaderPath: url('vendor/mediapipe/wasm/vision_wasm_internal.js'), wasmBinaryPath: url('vendor/mediapipe/wasm/vision_wasm_internal.wasm') };
      const opt = d => ({ baseOptions: { modelAssetPath: url('models/pose_landmarker_lite.task'), delegate: d }, runningMode: 'VIDEO', numPoses: 1 });
      try { model = await m.PoseLandmarker.createFromOptions(fs, opt('GPU')); }
      catch (e) { model = await m.PoseLandmarker.createFromOptions(fs, opt('CPU')); }
      return model;
    })().catch(e => { loading = null; throw e; });
    return loading;
  }

  const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];
  // k = 화면이 이 캔버스를 확대하지 않던 때보다 몇 배로 키워 보여 주는가(내 모습 확대 · setZoom): 선과 점을 그만큼 가늘게 그려, 화면에서는 늘 같은 굵기로 보인다
  function draw(cv, lm, bad, k = 1) {
    const g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    if (!lm) return;
    g.lineWidth = Math.max(5, cv.width / 90) / k; // 멀리서도 보이게 굵게
    g.lineCap = 'round';
    g.strokeStyle = bad ? '#ff5a36' : '#8fd19e';
    for (const [a, b] of BONES) {
      if ((lm[a].visibility ?? 1) < 0.4 || (lm[b].visibility ?? 1) < 0.4) continue;
      g.beginPath(); g.moveTo(lm[a].x * cv.width, lm[a].y * cv.height); g.lineTo(lm[b].x * cv.width, lm[b].y * cv.height); g.stroke();
    }
    g.fillStyle = '#ffd23f';
    for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
      if ((lm[i].visibility ?? 1) < 0.4) continue;
      g.beginPath(); g.arc(lm[i].x * cv.width, lm[i].y * cv.height, g.lineWidth * 1.3, 0, 7); g.fill();
    }
  }
  // 그려지는 관절(보이는 것)을 둘러싼 상자 [x0, y0, x1, y1] (영상 기준 0~1). 화면이 내 모습을 몸에 맞춰 크게 보여 주는 데만 쓴다(판정과는 상관없다). 셋도 안 보이면 null
  const SHOWN = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 31, 32];
  function boxOf(lm) {
    if (!lm) return null;
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0, n = 0;
    for (const i of SHOWN) {
      const q = lm[i];
      if (!q || (q.visibility ?? 1) < 0.4) continue;
      const x = Math.max(0, Math.min(1, q.x)), y = Math.max(0, Math.min(1, q.y));
      n++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    return n >= 3 ? [x0, y0, x1, y1] : null;
  }

  // 카메라 또는 영상 파일을 열고 매 프레임 분석해 onFrame(결과, 그림)을 부른다. 그림 = { box 보이는 관절의 상자(없으면 null), w, h 영상 크기(px) }: 화면이 내 모습을 맞춰 보여 주는 데 쓴다
  // onState: 'loading' → 'on' (또는 'denied' · 'error'). 켜진 뒤 영상이 5초 넘게 안 들어오면 'stalled', 다시 들어오면 'on'
  // (전화·화면 잠금·앱 전환으로 카메라가 멈췄을 때: 멈춘 그림을 계속 분석해 인정 시간이 쌓이거나, 멈춘 줄 모르고 운동하는 일이 없게)
  // 멈춤을 아는 길 세 가지: ① 카메라 트랙이 끝났거나(ended) 잠깐 끊김(muted) ② 영상이 멈춤(paused · currentTime이 그대로)
  // ③ 그림이 1.5초째 한 점도 안 바뀜 — 스트림이 멈춰도 currentTime은 계속 흐르는 브라우저가 있어서, 1초에 네 번 32×32로 줄인 그림을 견줘 본다
  //    (진짜 카메라는 가만히 있어도 잡음 때문에 늘 조금씩 다르다). 그림이 그대로인 동안은 분석도 인정도 하지 않는다
  function open({ video, canvas, file, onFrame, onState, preview = false }) {
    let stream = null, track = null, stopped = false, last = -1, raf = 0;
    let seenAt = 0, loopAt = 0, nudged = false, stalled = false, probe = null, probeAt = 0, probeSig = '', changedAt = 0, zk = 1;
    const ses = session();
    const run = async () => {
      try {
        onState('loading');
        if (file) { video.srcObject = null; video.src = URL.createObjectURL(file); video.loop = true; video.muted = true; }
        else {
          if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocam');
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
          if (stopped) return end(); // 권한 창에서 기다리는 동안 점검을 닫았으면 새로 열린 영상도 바로 놓는다
          video.srcObject = stream;
          track = stream.getVideoTracks()[0] || null;
          if (track) track.addEventListener('ended', () => { if (!stopped && !stalled) { stalled = true; onState('stalled'); } }); // 카메라가 끊김(권한 회수·다른 앱이 가져감)
        }
        if (stopped) return end();
        await video.play().catch(() => {});
        if (stopped) return end();
        await load();
        if (stopped) return end();
        onState('on');
        seenAt = loopAt = changedAt = performance.now();
        loop();
      } catch (e) { if (stopped) return end(); onState(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError' || e.message === 'nocam') ? 'denied' : 'error', e); end(); }
    };
    // 그림이 바뀌었는지 0.25초마다 본다. 돌려주는 값: 그림이 1.5초 넘게 그대로인가
    const frozen = now => {
      if (now - probeAt >= 250) {
        probeAt = now;
        try {
          if (!probe) { probe = document.createElement('canvas'); probe.width = probe.height = 32; }
          const g = probe.getContext('2d', { willReadFrequently: true });
          g.drawImage(video, 0, 0, 32, 32);
          const sig = String.fromCharCode.apply(null, g.getImageData(0, 0, 32, 32).data);
          if (sig !== probeSig) { probeSig = sig; changedAt = now; }
        } catch (e) { changedAt = now; } // 견줄 수 없으면 멈춘 것으로 보지 않는다
      }
      return now - changedAt > 1500;
    };
    const loop = () => {
      if (stopped) return;
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      if (now - loopAt > 1500) { seenAt = changedAt = now; nudged = false; } // 화면이 꺼졌다 켜짐(그동안은 이 함수도 멈춤): 멈춤 시계를 다시 잰다
      loopAt = now;
      const dead = !!track && (track.readyState === 'ended' || track.muted);
      let got = !dead && video.readyState >= 2 && !video.paused && video.currentTime !== last;
      if (got && !file && frozen(now)) { got = false; seenAt = Math.min(seenAt, changedAt); } // 시간은 흐르는데 그림이 그대로: 멈춘 스트림
      if (!got) {
        if (file) return;
        if (!nudged && now - seenAt > 2000) { nudged = true; try { const p = video.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {} } // 멈춘 영상은 한 번 깨워 본다
        if (!stalled && now - seenAt > 5000) { stalled = true; onState('stalled'); }
        return;
      }
      last = video.currentTime; seenAt = now; nudged = false;
      if (stalled) { stalled = false; onState('on'); }
      if (canvas.width !== video.videoWidth) { canvas.width = video.videoWidth; canvas.height = video.videoHeight; }
      let lm = null;
      try { lm = model.detectForVideo(video, now).landmarks[0] || null; } catch (e) { return; }
      if (preview) {
        const hint = framingHint(lm);
        draw(canvas, lm, !!hint);
        onFrame({ hint });
        return;
      }
      const out = ses.feed(lm, video.videoWidth / video.videoHeight, now);
      draw(canvas, lm, out && out.errs.length, zk);
      if (out) onFrame(out, { box: boxOf(lm), w: video.videoWidth, h: video.videoHeight });
    };
    const end = () => { cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; track = null; };
    run();
    return {
      setExercise: ses.setExercise, setActive: ses.setActive, result: ses.result,
      setZoom(k) { zk = k > 0 ? k : 1; }, // 화면이 영상과 뼈대를 (확대하지 않던 때의) k배로 보여 준다: 뼈대의 선 굵기를 화면에서 그대로 두려고
      stop() { stopped = true; end(); if (video.src && file) URL.revokeObjectURL(video.src); video.removeAttribute('src'); video.srcObject = null; }
    };
  }

  return { open, load, tracker, session, build, view, signal, framingHint, boxOf, draw, HINT, RULES, POSE, E, REPS, WHY_FAST, IDLE_MSG, VIEW_MSG, START_MSG, BASE_MSG };
})();

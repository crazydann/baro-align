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
    return P;
  }

  // 앞/뒤/옆 판별: 어깨가 겹쳐 보이면 옆모습, 아니면 몸통 위쪽 방향과 어깨 방향의 외적 부호로 앞/뒤
  function view(P) {
    if (P.mS.v < 0.5 || P.mH.v < 0.5) return 'none';
    if (P.sw / P.torso < 0.45) return 'side';
    const up = sub(P.mS, P.mH), s = sub(P.ls, P.rs);
    return up.x * s.y - up.y * s.x > 0 ? 'front' : 'back';
  }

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
  const kneeA = (P, h, k, a) => ang(P[h], P[k], P[a]);
  const SIT = 140;
  const RULES = {
    hipFlexor: P => ({ errs: on(lean(P.S, P.H) > 20, 'upright'), st: null }),
    bridge: P => { const a = ang(P.S, P.H, P.K); return { errs: on(dev(P.S, P.H, P.K) < -0.08, 'arch'), st: a > 160 ? 1 : a < 145 ? 0 : null }; },
    plank: P => { const d = dev(P.S, P.H, P.A); return { errs: [...on(d > 0.06, 'sag'), ...on(d < -0.09, 'pike')], st: null }; },
    bear: P => ({ errs: [...on(tilt(P.S, P.H) > 18, 'flat'), ...on(P.A.y - P.K.y < 0.015, 'hover')], st: null }),
    sidePlank: P => ({ errs: on(dev(P.mS, P.mH, P.mA) > 0.06, 'hipUp'), st: null }),
    birdDog: P => {
      const ank = dist(P.A, P.mH) > dist(P.A2, P.mH) ? P.A : P.A2, wr = dist(P.W, P.mS) > dist(P.W2, P.mS) ? P.W : P.W2;
      // 뻗음 판정은 더 편 쪽 고관절 각도로 (발목까지의 거리 비율은 다리 길이에 따라 달라져 실제 몸에서는 맞지 않았음)
      const h = Math.max(ang(P.S, P.H, P.K), ang(P.S, P.H, P.K2));
      return { errs: [...on(P.mH.y - ank.y > 0.15 * P.torso, 'legHigh'), ...on(P.mS.y - wr.y > 0.2 * P.torso, 'armHigh')], st: h > 150 ? 1 : h < 125 ? 0 : null };
    },
    deadbug: P => { const k = Math.max(kneeA(P, 'lh', 'lk', 'la'), kneeA(P, 'rh', 'rk', 'ra')); return { errs: [], st: k > 150 ? 1 : k < 115 ? 0 : null }; },
    // 안내 그림의 끝 자세(약 80도)까지 말아 올리면 끝 위치, 시작(무릎 90도)에서 조금 내리면 시작 위치
    reverseCrunch: P => { const a = ang(P.S, P.H, P.K); return { errs: [], st: a < 84 ? 1 : a > 94 ? 0 : null }; },
    hinge: P => {
      const h = ang(P.S, P.H, P.K), k = ang(P.H, P.K, P.A);
      return { errs: [...on(h < 140 && k < 130, 'squat'), ...on(P.ear.v > 0.5 && ang(P.ear, P.S, P.H) < 135, 'round')], st: h < 125 ? 1 : h > 160 ? 0 : null };
    },
    splitSquat: P => { const k = Math.min(kneeA(P, 'lh', 'lk', 'la'), kneeA(P, 'rh', 'rk', 'ra')); return { errs: on(lean(P.S, P.H) > 20, 'upright'), st: k < 110 ? 1 : k > 150 ? 0 : null }; },
    address: (P, c) => {
      if (!c.base) return { errs: [], st: null, needBase: true };
      return { errs: [...on(Math.abs(P.mH.x - c.base.hx) > 0.35 * c.base.sw, 'sway'), ...on(Math.abs(P.nose.x - c.base.nx) > 0.5 * c.base.sw, 'head')], st: P.sw < 0.65 * c.base.sw ? 1 : P.sw > 0.85 * c.base.sw ? 0 : null };
    },
    pallof: (P, c) => {
      if (!c.base) return { errs: [], st: null, needBase: true };
      const r = dist(P.mW, P.mS) / P.torso;
      return { errs: [...on(tilt(P.ls, P.rs) > 10, 'level'), ...on(P.sw < 0.78 * c.base.sw, 'rotate')], st: r > 0.55 ? 1 : r < 0.35 ? 0 : null };
    },
    singleLeg: P => ({ errs: [...on(tilt(P.lh, P.rh) > 7, 'drop'), ...on(tilt(P.ls, P.rs) > 9, 'lean')], st: null }),
    hip9090: P => ({ errs: on(lean(P.mS, P.mH) > 22, 'upright'), st: P.mK.x > P.mH.x + 0.1 * P.torso ? 1 : P.mK.x < P.mH.x - 0.1 * P.torso ? 0 : null }),
    clamshell: P => { const r = dist(P.lk, P.rk) / (dist(P.lh, P.rh) || 1e-3); return { errs: [], st: r > 1.6 ? 1 : r < 1.15 ? 0 : null }; },
    wgs: P => {
      const k = Math.max(kneeA(P, 'lh', 'lk', 'la'), kneeA(P, 'rh', 'rk', 'ra')), top = Math.min(P.lw.y, P.rw.y);
      return { errs: on(k < 145, 'backKnee'), st: top < P.mS.y - 0.3 * P.torso ? 1 : top > P.mS.y ? 0 : null };
    },
    // 두 다리가 벌어진 각도(골반 기준)로: 아래 무릎을 굽혀 발목이 조금 떨어져 있어도 '모은 자세'로 본다
    sideAbd: P => { const a = ang(P.la, P.mH, P.ra); return { errs: [], st: a > 25 ? 1 : a < 14 ? 0 : null }; },
    // 벽 앉기로 보는 무릎 각도: SIT(140도) 아래. 설명이 '처음엔 높게, 익숙해지면 90도까지'이고 그림(이지·보통)이 107도쯤이라, 그림보다 조금 높게 앉아도 인정한다.
    // 벽 앉기의 혈압 연구들이 강도를 무릎 각도 95~135도로 처방한다(각도가 클수록 쉽다) → 135도에 관절 인식 오차만큼 여유. 거의 선 자세(시작 자세가 152도쯤)는 인정하지 않는다
    wallSit: P => ({ errs: on(kneeA(P, 'lh', 'lk', 'la') > SIT && kneeA(P, 'rh', 'rk', 'ra') > SIT, 'sitLower'), st: null }),
    sldl: P => {
      const h = ang(P.S, P.H, P.K) < ang(P.S, P.H, P.K2) ? ang(P.S, P.H, P.K) : ang(P.S, P.H, P.K2);
      return { errs: on(P.ear.v > 0.5 && ang(P.ear, P.S, P.H) < 135, 'round'), st: h < 120 ? 1 : h > 160 ? 0 : null };
    },
    rockback: P => { const k = P.K.y >= P.K2.y ? P.K : P.K2, a = ang(P.S, P.H, k); return { errs: [], st: a < 62 ? 1 : a > 80 ? 0 : null }; },
    // 늘리는 팔만 펴면 된다 (당겨 주는 반대 팔은 굽혀져 있음): 보이는 팔 중 더 편 쪽으로 판정
    wrist: P => {
      const a = [['ls', 'le', 'lw'], ['rs', 're', 'rw']].filter(q => q.every(k => P[k].v >= 0.5)).map(q => ang(P[q[0]], P[q[1]], P[q[2]]));
      return { errs: on((a.length ? Math.max(...a) : ang(P.S, P.E, P.W)) < 155, 'elbow'), st: null };
    },
    proneY: P => ({ errs: [], st: P.W.y < P.S.y - 0.06 * P.torso ? 1 : P.W.y > P.S.y - 0.01 * P.torso ? 0 : null })
  };
  const NONE = () => ({ errs: [], st: null });
  // 반복 횟수를 세는 운동 (규칙이 st: 0 시작 위치 / 1 끝 위치를 돌려줌)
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
  const arms = P => [P.lw, P.rw, P.le, P.re], knees = P => [P.lk, P.rk];
  // keep 반복 운동을 하는 내내 유지되는 자세 (없으면 pre). 운동 중 2초 넘게 벗어나 있으면 '그 운동을 하고 있지 않음'으로 본다
  // mv   움직임이 화면에서 뚜렷한 '규칙 없는 템포 운동'에서 지켜볼 관절: 한 템포가 지나도록 안 움직이면 인정이 멈춘다
  //      (골반 말기·호흡·캣카우·팔로프처럼 화면에서 움직임이 거의 안 보이는 동작은 자세만 본다: 판정 때문에 바른 운동이 막히면 안 되므로)
  const POSE = {
    ppt: { pre: kneesUp, hold: kneesUp, msg: '무릎을 세우고 누워 주세요' },
    breath9090: { pre: kneesUp, hold: kneesUp, msg: '누워서 발을 벽에 대 주세요' },
    hipIR: { pre: kneesUp, hold: kneesUp, mv: knees, msg: '무릎을 세우고 누워 주세요' },
    catCow: { pre: quad, hold: quad, msg: '네발 자세를 잡아 주세요' },
    tRot: { pre: quad, hold: quad, mv: arms, msg: '네발 자세를 잡아 주세요' },
    openBook: { pre: lineH, hold: lineH, mv: arms, msg: '옆으로 누워 두 팔을 앞으로 모아요' },
    hipFlexor: { pre: kneel, hold: kneel, msg: '한쪽 무릎을 꿇고 상체를 세워요' },
    bear: { pre: horiz, hold: quad, msg: '네발 자세를 잡아 주세요' },
    plank: { pre: horiz, hold: P => tilt(P.S, P.H) < 35 && propped(P), msg: '엎드려 팔꿈치를 어깨 아래에 두세요', fix: '팔꿈치로 받치고 몸을 들어요' },
    sidePlank: { pre: P => tilt(P.mS, P.mA) < 40, msg: '옆으로 누워 팔꿈치로 받쳐요', fix: '골반을 들어 올려요',
      hold: P => tilt(P.mS, P.mA) < 40 && (tilt(P.mS, P.mA) > 8 || Math.max(P.le.y, P.re.y) - Math.max(P.ls.y, P.rs.y) > 0.2 * P.torso) },
    singleLeg: { pre: upF(15), msg: '똑바로 서 주세요', fix: '한 발을 들어요',
      hold: P => lean(P.mS, P.mH) < 20 && (!seen(P.la, P.ra) || Math.abs(P.la.y - P.ra.y) > 0.12 * P.torso) },
    wallSit: { pre: upS(25), msg: '벽에 등을 대고 서 주세요', fix: '무릎을 굽혀 앉아요',
      hold: P => lean(P.S, P.H) < 30 && ang(P.H, P.K, P.A) < SIT && P.A.y - P.H.y > 0.4 * dist(P.K, P.A) },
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
  // 인정 기준 (넉넉하게 시작)
  const FAST = 0.3;   // 움직이는 시간이 템포의 30%보다 짧으면 '너무 빠름'
  const BAD = 0.6;    // 한 번 하는 동안 자세 오류가 이만큼(초) 이어지면 그 반복은 세지 않음
  const GRACE = 1;    // 버티기: 자세가 잠깐(초) 풀리거나 가려져도 이어서 인정
  const AWAY = 2;     // 운동 중 이만큼(초) 그 운동 자세가 아니면 '자세 잡기' 안내
  const MOVE = 0.15;  // 움직임을 보는 운동: 지켜보는 관절이 몸통 길이의 이 비율 넘게 움직여야 '움직였다'
  const WHY_FAST = '너무 빨라요 · 천천히', START_MSG = '시작 자세를 잡아 주세요';
  // 운동 중인데 그 운동을 하고 있지 않을 때의 한 줄 (idle: pose 자세가 아님 / move 움직임이 없음 / deep 끝까지 가지 않음 / back 끝 위치에 머묾)
  const IDLE_MSG = { move: '동작을 시작해요', deep: '끝까지 움직여요', back: '시작 자세로 돌아와요' };
  const BASE_MSG = '기준 자세 저장 중 · 잠시 멈춰 주세요';

  /* ---------- 운동 하나를 따라가는 추적기 ---------- */
  // 멀리서도 알 수 있게: 보이는 관절 수와 화면 속 몸 크기로 인식 신호(0~3)와 거리 안내를 만든다
  const KEY = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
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
  const VIEW_MSG = { side: '몸 옆면이 카메라를 향하게 돌아서 주세요', front: '카메라를 정면으로 봐 주세요', back: '카메라에 등을 보여 주세요', none: '온몸이 화면에 들어오게 2~3m 떨어져 주세요' };
  // tracker(id, want, { tp, per }): tp 그 난이도의 템포 [가기, 끝에서 멈춤, 오기, 숨 고르기](초), per 안내 그림 한 바퀴에 세는 횟수
  // step(lm, asp, now): now = 그 프레임의 시각(ms). 주지 않으면 초당 30장으로 본다.
  // 돌려주는 값에 v6에서 더한 것:
  //   start 시작 자세가 맞는가 (운동 중이 아닐 때만. 판정할 수 없는 운동은 null) / fix 시작 자세가 아닐 때 고칠 것 한 줄
  //   kind 'rep' 반복으로 인정 · 'time' 자세가 맞는 시간으로 인정
  //   reps 인정된 반복 수 / rej 인정 안 된 반복 수 / why 마지막으로 인정 안 된 이유 / vt 인정 시간(초)
  //   good 지금 인정되고 있는가 (운동 중에만. 반복 운동은 '그 운동을 하고 있는가', 준비·휴식 중 반복 운동은 null)
  //   idle good이 아닌 까닭: 'pose' 그 운동 자세가 아님 / 'move' 움직임이 없음 / 'deep' 끝까지 가지 않음 / 'back' 끝 위치에 머묾 (버티기 자세가 풀린 것은 null)
  //   lead (v7.1) 움직임을 보는 시간 운동에서 세트의 첫 움직임을 아직 못 봤는가: good이어도 이 동안은 '인정될지 아직 모르는' 시간이다
  function tracker(id, want, o = {}) {
    const rule = RULES[id] || NONE, pz = POSE[id] || {}, rep = REPS.includes(id), keep = pz.keep || pz.pre || null;
    const based = rule.length > 1;                                                                 // 기준 자세와 견주는 규칙 (어드레스 회전·팔로프)
    const tp = o.tp || null, per = o.per === 2 ? 2 : 1;
    const cyc = tp ? (tp[0] + tp[1] + tp[2] + tp[3]) / per : 0;                                   // 템포대로 한 번에 걸리는 시간
    const one = tp ? (per === 2 ? tp[0] + tp[1] : tp[0] + tp[1] + tp[2]) : 3.2;                   // 그중 움직이는 시간 (가기 + 멈춤 + 오기)
    const minT = tp ? Math.max(1, FAST * one) : 0;                                                // 이보다 빠르면 세지 않음
    const cap = (cyc || 6) * 1.5 + 2;                                                              // 한 번으로 인정해 주는 시간의 상한 (쉬다 한 번 한 것을 길게 쳐주지 않음)
    const idleT = ((cyc || 4.4) + 3) * 1000;                                                       // 이만큼(ms) 반복·움직임이 없으면 '운동을 하고 있지 않음' (안내가 바뀌고 자세 점수에서 빠짐)
    const t = { id, want, kind: rep ? 'rep' : 'time', active: true, on: false, frames: 0, valid: 0, good: 0, reps: 0, rej: 0, why: '', vt: 0, st: null, err: {}, ctx: {}, sm: null,
      now: null, mark: null, rep: null, acc: { bad: 0, k: {} }, leftAt: null, flipAt: null, lastOk: false, okAt: null, hold: false, se: null, sok: false,
      seenAt: null, poseAt: null, moveAt: null, actAt: null, midAt: null, shallow: false, pv: 0, pg: 0, ref: null, movedAt: null, lead: null };
    // 진행 중인 반복인가: 시작 위치를 떠난 지 한 번 움직일 시간(+1초)이 안 지났고, 방금(1초 안)까지 몸이 보였고 그 운동 자세였을 때.
    // 끝 위치처럼 보이는 자세로 쉬거나 서 있는 것, 화면 밖으로 나간 것은 진행 중이 아니다 (그 시간을 인정하면 가만히 있어도 인정 시간이 붙는다)
    const live = (now, from) => now - from <= (one + 1) * 1000 && t.seenAt != null && now - t.seenAt <= 1000 && (!keep || now - t.poseAt <= 1000);
    // 아직 끝나지 않은 반복 몫: 끝 위치까지 바르게 간 반복이 진행 중일 때만, 세트가 끝나는 순간 그 시간을 인정한다 (마지막 한 번이 통째로 날아가지 않게)
    const pend = now => !t.on || !rep || t.mark == null || t.acc.bad >= BAD ? 0
      : per === 2 ? (t.lastOk && live(now, t.mark) ? Math.min((now - t.mark) / 1000, cyc || 5) : 0)
      : t.rep && live(now, t.rep.t0) ? Math.min((now - t.mark) / 1000, cap) : 0;
    // 반복 운동의 자세 점수: 프레임을 모아 두었다가(pv·pg) 반복을 한 번 마칠 때 넣는다. 운동을 하고 있지 않은 동안의 프레임은 버린다
    const commit = () => { t.valid += t.pv; t.good += t.pg; t.pv = t.pg = 0; };
    const judge = (now, dur) => { // 한 번을 마쳤을 때: 자세 오류 → 너무 빠름 순으로 확인
      const k = Object.keys(t.acc.k).sort((a, b) => t.acc.k[b] - t.acc.k[a])[0];
      if (t.acc.bad >= BAD) { t.rej++; t.why = E[k]; t.lastOk = false; }
      else if (minT && dur < minT) { t.rej++; t.why = WHY_FAST; t.lastOk = false; }
      else { t.reps++; t.vt += Math.min((now - t.mark) / 1000, cap); t.lastOk = true; }
      t.mark = t.moveAt = now; t.acc = { bad: 0, k: {} }; t.shallow = false; commit();
    };
    // 기준 자세 (어드레스 회전·팔로프): 가만히 선 자세의 골반·머리 위치(hx, nx)와 어깨 폭(sw).
    // 준비 중에는 '정면으로 가만히 선 가장 최근 자세'로 계속 새로 잡는다 (걸어 들어오거나 일어나는 모습이 기준이 되지 않게).
    // 운동 중에는 그대로 두되, 기준에서 벗어난 채 오래 그대로면 그 자리로 옮긴다 (자리를 옮겼거나 기준이 잘못 잡힌 것).
    // 어깨 폭은 몸통을 돌리면 좁아지기만 한다. 그래서 넓어진 쪽은 1초만 그대로여도 옮기고,
    // 좁아진 쪽은 한 템포(+2초, 적어도 6초)가 지나도록 한 번도 기준 폭 가까이 돌아오지 않았을 때만 그동안의 최대 폭으로 옮긴다 (돌린 채 멈춘 자세가 기준이 되지 않게)
    const win = [], span = Math.max(6, cyc + 2) * 1000;
    const steady = (k, ms, tol) => { // 최근 ms 동안 값 k가 거의 그대로였으면 그 평균, 아니면 null (tol = 어깨 폭 대비 허용 범위)
      let lo = Infinity, hi = -Infinity, sum = 0, sw = 0, n = 0, first = t.now;
      for (let i = win.length - 1; i >= 0 && t.now - win[i].t <= ms; i--) { const q = win[i]; lo = Math.min(lo, q[k]); hi = Math.max(hi, q[k]); sum += q[k]; sw += q.sw; n++; first = q.t; }
      return n >= 5 && t.now - first >= ms * 0.8 && hi - lo < tol * sw / n ? sum / n : null;
    };
    const rebase = (P, v) => {
      const b = t.ctx.base;
      win.push({ t: t.now, hx: P.mH.x, nx: P.nose.x, sw: P.sw });
      while (t.now - win[0].t > span + 500) win.shift();
      if (!t.on || !b) {
        if (v !== want) return;
        const hx = steady('hx', 500, 0.15), nx = steady('nx', 500, 0.2), sw = steady('sw', 500, 0.12);
        if (hx != null && nx != null && sw != null) t.ctx.base = { hx, nx, sw };
        return;
      }
      if (t.frames % 5) return; // 운동 중에는 가끔만 확인
      const wide = steady('sw', 1000, 0.12), hx = steady('hx', 6000, 0.15), nx = steady('nx', 6000, 0.2);
      let max = 0; for (const q of win) if (t.now - q.t <= span) max = Math.max(max, q.sw);
      if (wide != null && wide > 1.12 * b.sw) b.sw = wide; else if (t.now - win[0].t >= span * 0.9 && max < 0.85 * b.sw) b.sw = max;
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
        t.ref = null; t.movedAt = null; t.lead = pz.mv && t.on ? 0 : null;
      }
      // okNow: 지금 프레임의 자세가 인정되는가 (버티기·규칙 없는 운동). 잠깐 풀리거나 가려지는 것은 GRACE초까지 이어서 인정
      const out = (x, okNow) => {
        if (!rep) {
          if (okNow) t.okAt = now;
          t.hold = t.okAt != null && now - t.okAt <= GRACE * 1000;
          if (t.on && t.hold) { if (t.lead != null) t.lead += dt; else t.vt += dt; } // lead: 첫 움직임이 보이기 전의 시간은 따로 모아 둔다
        }
        // lead: 움직임을 보는 운동에서 세트를 시작해 아직 첫 움직임이 보이지 않았다 (그동안의 시간은 움직임이 보여야 돌려준다 → 화면은 그 전까지 세트를 앞으로 보내지 않는다)
        return { errs: [], reps: t.reps, score: t.score(), sig: 0, hint: '', start: null, fix: null, kind: t.kind, vt: t.vt, good: rep ? null : t.on && t.hold, lead: !rep && t.on && t.lead != null, idle: null, rej: t.rej, why: t.why, ...x };
      };
      if (!lm) { win.length = 0; return out({ view: 'none', ok: false, msg: VIEW_MSG.none, hint: 'body' }, false); }
      t.sm = t.sm ? lm.map((q, i) => ({ x: t.sm[i].x * 0.5 + q.x * 0.5, y: t.sm[i].y * 0.5 + q.y * 0.5, visibility: q.visibility })) : lm; // 떨림 줄이기
      const P = build(t.sm, asp), v = view(P), sg = signal(t.sm), x = { sig: sg.sig, hint: sg.hint };
      const ok = v === want || (want !== 'side' && v !== 'side' && v !== 'none' && (id === 'pallof' || id === 'singleLeg'))
        || (id === 'address' && !!t.ctx.base && v !== 'none'); // 어드레스 회전: 기준 자세를 잡은 뒤에는 몸통이 돌아가 옆모습처럼 보여도 계속 본다 (안 그러면 돌린 순간을 놓침)
      if (!ok) { t.se = null; t.sok = false; win.length = 0; return out({ view: v, ok, msg: VIEW_MSG[v === 'none' ? 'none' : want], ...x }, false); }
      t.seenAt = now;
      if (based) rebase(P, v);
      const r = rule(P, t.ctx);
      if (r.needBase) return out({ view: v, ok, msg: BASE_MSG, ...x, start: t.on ? null : false, fix: t.on ? null : BASE_MSG }, false); // 가만히 설 때까지 기다림
      for (const k in E) t.err[k] = (t.err[k] || 0) * 0.8 + (r.errs.includes(k) ? 0.2 : 0); // 0.5초 이상 이어지는 오류만
      const all = Object.keys(t.err).filter(k => t.err[k] > 0.5).sort((a, b) => t.err[b] - t.err[a]);
      const errs = t.on ? all : all.filter(k => !IN_SET.includes(k)); // 알려 줄 오류 (인정 판정은 아래에서 all로: 준비 중에 걸러 낸 오류가 세트 첫머리의 인정으로 새지 않게)
      // 시작 자세 (준비 중에만): 자세 위치가 맞고, 반복 운동은 끝 위치에 가 있지 않을 것. 떨림에 깜빡이지 않게 조금 늦게 바뀐다
      let start = null;
      if (!t.on && (pz.pre || rep)) {
        const raw = (!pz.pre || pz.pre(P)) && !(rep && per === 1 && r.st === 1) ? 1 : 0;
        t.se = t.se == null ? raw : t.se * 0.7 + raw * 0.3;
        start = t.sok = t.sok ? t.se > 0.35 : t.se > 0.65;
      } else { t.se = null; t.sok = false; }
      const posed = rep || !pz.hold || pz.hold(P); // 버티기: 지금 그 자세인가
      let idle = null, moved = true;
      if (t.on && rep) { // 준비·휴식 중 자세는 점수와 반복에 넣지 않음 (안내는 계속)
        t.pv++; if (!errs.length) t.pg++;
        if (per === 2) { // 좌우로 번갈아 넘기는 동작: 넘어갈 때마다 1회 (넘긴 자리에서 버틴 시간 + 넘기는 시간으로 빠르기를 봄)
          if (errs.length) { t.acc.bad += dt; t.acc.k[errs[0]] = (t.acc.k[errs[0]] || 0) + dt; }
          if (r.st !== null && t.flipAt == null) t.flipAt = now;
          else if (r.st !== null && t.st !== null && r.st !== t.st) { judge(now, (now - t.flipAt) / 1000); t.flipAt = now; }
        } else { // 한 번 = 시작 위치(0) → 끝 위치(1) → 시작 위치(0)
          if (errs.length && r.st !== 0) { t.acc.bad += dt; t.acc.k[errs[0]] = (t.acc.k[errs[0]] || 0) + dt; }
          if (r.st === 1 && t.st === 0) { t.rep = { t0: t.leftAt == null ? now : t.leftAt }; t.moveAt = now; }
          if (r.st === 0) {
            if (t.rep) { judge(now, (now - t.rep.t0) / 1000); t.rep = null; }
            else if (t.midAt != null && now - t.midAt > 500) t.shallow = true; // 시작 위치를 벗어났다가 끝까지 못 가고 돌아옴
            t.midAt = null;
            t.acc = { bad: 0, k: {} }; // 시작 위치에 머무는 동안의 흔들림은 다음 반복에 넘기지 않음
          } else if (r.st === null && t.st === 0 && t.midAt == null) t.midAt = now;
        }
        // 운동 중인데 그 운동을 하고 있지 않은가: 그 운동 자세가 아니거나(서 있음 등), 한 템포가 지나도록 반복이 진행되지 않음.
        // 인정에는 영향이 없다(인정은 반복으로만). 화면이 '좋아요' 대신 무엇을 할지 알려 주고, 그동안의 프레임은 자세 점수에서 뺀다
        if (!keep || keep(P)) t.poseAt = now;
        idle = now - t.poseAt > AWAY * 1000 ? 'pose' : now - t.moveAt <= idleT ? null : t.rep ? 'back' : t.shallow ? 'deep' : 'move';
        if (idle) t.pv = t.pg = 0;
      } else if (t.on) {
        if (posed) { t.valid++; if (!errs.length) t.good++; } // 그 자세가 아닌 동안은 자세 점수에 넣지 않는다
        if (pz.mv) { // 지켜보는 관절이 마지막 자리에서 충분히 벗어나면 '움직였다' (그 자리가 새 기준)
          const q = pz.mv(P);
          if (!t.ref) t.ref = q.map(p => ({ x: p.x, y: p.y }));
          else if (q.some((p, i) => p.v >= 0.4 && dist(p, t.ref[i]) > MOVE * P.torso)) {
            t.ref = q.map(p => ({ x: p.x, y: p.y })); t.movedAt = now;
            if (t.lead != null) { if (now - t.actAt <= 4000) t.vt += t.lead; t.lead = null; } // 세트를 시작해 첫 움직임이 보이기까지의 짧은 시간은 돌려준다
          }
          moved = (t.movedAt != null && now - t.movedAt <= idleT) || (t.lead != null && now - t.actAt <= 3000);
          if (posed && !moved) idle = 'move';
        }
      }
      if (r.st === 0) t.leftAt = now;
      if (r.st !== null) t.st = r.st;
      const msg = errs.length ? E[errs[0]] : t.on && !posed ? pz.fix || pz.msg : idle ? (idle === 'pose' ? pz.msg || START_MSG : IDLE_MSG[idle]) : sg.hint ? HINT[sg.hint] : '좋아요! 그대로';
      // fix: 시작 자세가 아닐 때 무엇을 고칠지 한 줄 (준비 단계에서 화면이 msg 대신 보여 줌. 휴식 중에는 쓰지 않음)
      return out({ view: v, ok, msg, errs: errs.map(k => E[k]), ...x, start, fix: start === false ? pz.msg || START_MSG : null, idle, ...(rep && t.on ? { good: !idle } : {}) }, sg.sig >= 2 && !all.length && posed && moved);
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
  function draw(cv, lm, bad) {
    const g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    if (!lm) return;
    g.lineWidth = Math.max(5, cv.width / 90); // 멀리서도 보이게 굵게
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

  // 카메라 또는 영상 파일을 열고 매 프레임 분석해 onFrame(결과)를 부른다
  // onState: 'loading' → 'on' (또는 'denied' · 'error'). 켜진 뒤 영상이 5초 넘게 안 들어오면 'stalled', 다시 들어오면 'on'
  // (전화·화면 잠금·앱 전환으로 카메라가 멈췄을 때: 멈춘 그림을 계속 분석해 인정 시간이 쌓이거나, 멈춘 줄 모르고 운동하는 일이 없게)
  // 멈춤을 아는 길 세 가지: ① 카메라 트랙이 끝났거나(ended) 잠깐 끊김(muted) ② 영상이 멈춤(paused · currentTime이 그대로)
  // ③ 그림이 1.5초째 한 점도 안 바뀜 — 스트림이 멈춰도 currentTime은 계속 흐르는 브라우저가 있어서, 1초에 네 번 32×32로 줄인 그림을 견줘 본다
  //    (진짜 카메라는 가만히 있어도 잡음 때문에 늘 조금씩 다르다). 그림이 그대로인 동안은 분석도 인정도 하지 않는다
  function open({ video, canvas, file, onFrame, onState }) {
    let stream = null, track = null, stopped = false, last = -1, raf = 0;
    let seenAt = 0, loopAt = 0, nudged = false, stalled = false, probe = null, probeAt = 0, probeSig = '', changedAt = 0;
    const ses = session();
    const run = async () => {
      try {
        onState('loading');
        if (file) { video.srcObject = null; video.src = URL.createObjectURL(file); video.loop = true; video.muted = true; }
        else {
          if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocam');
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
          video.srcObject = stream;
          track = stream.getVideoTracks()[0] || null;
          if (track) track.addEventListener('ended', () => { if (!stopped && !stalled) { stalled = true; onState('stalled'); } }); // 카메라가 끊김(권한 회수·다른 앱이 가져감)
        }
        if (stopped) return end();
        await video.play().catch(() => {});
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
      const out = ses.feed(lm, video.videoWidth / video.videoHeight, now);
      draw(canvas, lm, out && out.errs.length);
      if (out) onFrame(out);
    };
    const end = () => { cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; track = null; };
    run();
    return {
      setExercise: ses.setExercise, setActive: ses.setActive, result: ses.result,
      stop() { stopped = true; end(); if (video.src && file) URL.revokeObjectURL(video.src); video.removeAttribute('src'); video.srcObject = null; }
    };
  }

  return { open, load, tracker, session, build, view, signal, HINT, RULES, POSE, E, REPS, WHY_FAST, IDLE_MSG };
})();

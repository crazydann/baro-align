// 바로 카메라 코치
// MediaPipe Pose Landmarker(기기 안에서만 처리, 영상은 밖으로 나가지 않음)로 33개 관절을 찾고
// 1) 앞/뒤/옆모습 판별  2) 운동별 자세 오류  3) 반복 횟수  4) 자세 점수를 계산한다.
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
    drop: '골반이 한쪽으로 떨어져요', sitLower: '무릎 90도 가까이 더 내려가요', lean: '상체가 옆으로 기울었어요', backKnee: '뒷무릎을 펴요', elbow: '팔꿈치를 펴요'
  };
  const on = (c, k) => c ? [k] : [];
  const kneeA = (P, h, k, a) => ang(P[h], P[k], P[a]);
  const RULES = {
    hipFlexor: P => ({ errs: on(lean(P.S, P.H) > 20, 'upright'), st: null }),
    bridge: P => { const a = ang(P.S, P.H, P.K); return { errs: on(dev(P.S, P.H, P.K) < -0.08, 'arch'), st: a > 160 ? 1 : a < 145 ? 0 : null }; },
    plank: P => { const d = dev(P.S, P.H, P.A); return { errs: [...on(d > 0.06, 'sag'), ...on(d < -0.09, 'pike')], st: null }; },
    bear: P => ({ errs: [...on(tilt(P.S, P.H) > 18, 'flat'), ...on(P.A.y - P.K.y < 0.015, 'hover')], st: null }),
    sidePlank: P => ({ errs: on(dev(P.mS, P.mH, P.mA) > 0.06, 'hipUp'), st: null }),
    birdDog: P => {
      const ank = dist(P.A, P.mH) > dist(P.A2, P.mH) ? P.A : P.A2, wr = dist(P.W, P.mS) > dist(P.W2, P.mS) ? P.W : P.W2;
      const ext = dist(ank, P.mH) / P.torso;
      return { errs: [...on(P.mH.y - ank.y > 0.15 * P.torso, 'legHigh'), ...on(P.mS.y - wr.y > 0.2 * P.torso, 'armHigh')], st: ext > 0.95 ? 1 : ext < 0.65 ? 0 : null };
    },
    deadbug: P => { const k = Math.max(kneeA(P, 'lh', 'lk', 'la'), kneeA(P, 'rh', 'rk', 'ra')); return { errs: [], st: k > 150 ? 1 : k < 115 ? 0 : null }; },
    reverseCrunch: P => { const a = ang(P.S, P.H, P.K); return { errs: [], st: a < 75 ? 1 : a > 95 ? 0 : null }; },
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
    sideAbd: P => { const d = dist(P.la, P.ra) / P.torso; return { errs: [], st: d > 0.45 ? 1 : d < 0.2 ? 0 : null }; },
    wallSit: P => ({ errs: on(kneeA(P, 'lh', 'lk', 'la') > 125 && kneeA(P, 'rh', 'rk', 'ra') > 125, 'sitLower'), st: null }),
    sldl: P => {
      const h = ang(P.S, P.H, P.K) < ang(P.S, P.H, P.K2) ? ang(P.S, P.H, P.K) : ang(P.S, P.H, P.K2);
      return { errs: on(P.ear.v > 0.5 && ang(P.ear, P.S, P.H) < 135, 'round'), st: h < 120 ? 1 : h > 160 ? 0 : null };
    },
    rockback: P => { const k = P.K.y >= P.K2.y ? P.K : P.K2, a = ang(P.S, P.H, k); return { errs: [], st: a < 62 ? 1 : a > 80 ? 0 : null }; },
    wrist: P => ({ errs: on(ang(P.S, P.E, P.W) < 155, 'elbow'), st: null }),
    proneY: P => ({ errs: [], st: P.W.y < P.S.y - 0.06 * P.torso ? 1 : P.W.y > P.S.y - 0.01 * P.torso ? 0 : null })
  };
  const NONE = () => ({ errs: [], st: null });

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
  function tracker(id, want) {
    const rule = RULES[id] || NONE;
    const t = { id, want, active: true, frames: 0, valid: 0, good: 0, reps: 0, st: null, err: {}, ctx: {}, baseN: 0, sm: null };
    t.step = (lm, asp) => {
      t.frames++;
      if (!lm) return { view: 'none', ok: false, msg: VIEW_MSG.none, errs: [], reps: t.reps, score: t.score(), sig: 0, hint: 'body' };
      t.sm = t.sm ? lm.map((q, i) => ({ x: t.sm[i].x * 0.5 + q.x * 0.5, y: t.sm[i].y * 0.5 + q.y * 0.5, visibility: q.visibility })) : lm; // 떨림 줄이기
      const P = build(t.sm, asp), v = view(P), sg = signal(t.sm), x = { sig: sg.sig, hint: sg.hint };
      const ok = v === want || (want !== 'side' && v !== 'side' && v !== 'none' && (id === 'pallof' || id === 'singleLeg'));
      if (!ok) return { view: v, ok, msg: VIEW_MSG[v === 'none' ? 'none' : want], errs: [], reps: t.reps, score: t.score(), ...x };
      let r = rule(P, t.ctx);
      if (r.needBase) { // 첫 몇 프레임으로 기준 자세 저장
        t.baseN++;
        const b = t.ctx.acc || (t.ctx.acc = { hx: 0, nx: 0, sw: 0 });
        b.hx += P.mH.x; b.nx += P.nose.x; b.sw += P.sw;
        if (t.baseN >= 12) t.ctx.base = { hx: b.hx / 12, nx: b.nx / 12, sw: b.sw / 12 };
        return { view: v, ok, msg: '기준 자세 저장 중 · 잠시 멈춰 주세요', errs: [], reps: t.reps, score: t.score(), ...x };
      }
      for (const k in E) t.err[k] = (t.err[k] || 0) * 0.8 + (r.errs.includes(k) ? 0.2 : 0); // 0.5초 이상 이어지는 오류만
      const errs = Object.keys(t.err).filter(k => t.err[k] > 0.5).sort((a, b) => t.err[b] - t.err[a]);
      if (t.active) { // 준비·휴식 중 자세는 점수와 반복에 넣지 않음 (안내는 계속)
        t.valid++;
        if (!errs.length) t.good++;
        if (r.st === 1 && t.st === 0) t.reps++;
      }
      if (r.st !== null) t.st = r.st;
      return { view: v, ok, msg: errs.length ? E[errs[0]] : sg.hint ? HINT[sg.hint] : '좋아요! 그대로', errs: errs.map(k => E[k]), reps: t.reps, score: t.score(), ...x };
    };
    t.score = () => t.valid > 10 ? Math.round(t.good / t.valid * 100) : null;
    return t;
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
    g.lineWidth = Math.max(5, cv.width / 90); // 멀리서도 보이게 굵게 g.lineCap = 'round';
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
  function open({ video, canvas, file, onFrame, onState }) {
    let stream = null, stopped = false, last = -1, trk = null, raf = 0;
    const run = async () => {
      try {
        onState('loading');
        if (file) { video.srcObject = null; video.src = URL.createObjectURL(file); video.loop = true; video.muted = true; }
        else {
          if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocam');
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
          video.srcObject = stream;
        }
        if (stopped) return end();
        await video.play().catch(() => {});
        await load();
        if (stopped) return end();
        onState('on');
        loop();
      } catch (e) { if (stopped) return end(); onState(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError' || e.message === 'nocam') ? 'denied' : 'error', e); end(); }
    };
    const loop = () => {
      if (stopped) return;
      raf = requestAnimationFrame(loop);
      if (video.readyState < 2 || video.currentTime === last) return;
      last = video.currentTime;
      if (canvas.width !== video.videoWidth) { canvas.width = video.videoWidth; canvas.height = video.videoHeight; }
      let lm = null;
      try { lm = model.detectForVideo(video, performance.now()).landmarks[0] || null; } catch (e) { return; }
      const out = trk ? trk.step(lm, video.videoWidth / video.videoHeight) : null;
      draw(canvas, lm, out && out.errs.length);
      if (out) onFrame(out);
    };
    const end = () => { cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
    run();
    return {
      setExercise(id, want, active) { trk = tracker(id, want); trk.active = !!active; },
      setActive(on) { if (trk) trk.active = !!on; },
      result() { return trk ? { form: trk.score(), reps: trk.reps } : { form: null, reps: null }; },
      stop() { stopped = true; end(); if (video.src && file) URL.revokeObjectURL(video.src); video.removeAttribute('src'); video.srcObject = null; }
    };
  }

  // 반복 횟수를 세는 운동
  const REPS = ['bridge', 'birdDog', 'deadbug', 'reverseCrunch', 'hinge', 'splitSquat', 'address', 'pallof', 'hip9090', 'clamshell', 'wgs', 'proneY', 'sideAbd', 'sldl', 'rockback'];
  return { open, load, tracker, build, view, signal, HINT, RULES, E, REPS };
})();

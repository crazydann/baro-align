// 바로 투어 그림·소리: 캔버스로 그린 골퍼·스윙·공 비행 장면과 코드로 만든 효과음
// 그림·소리 파일 없이 모두 코드로 그린다(용량이 거의 늘지 않음). golf.js가 사용한다.
window.GolfArt = (() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = t => t * t * (3 - 2 * t);
  const dbg = e => { if (window.__gdebug) console.error(e); }; // 시험할 때만 오류를 보여 줌
  // 옛 iOS 사파리(16 미만)에는 roundRect가 없음
  if (window.CanvasRenderingContext2D && !CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      r = Math.max(0, Math.min(+r || 0, Math.abs(w) / 2, Math.abs(h) / 2));
      this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath();
    };
  }

  /* ================================================================
     소리: 웹 오디오로 합성 (스윙·임팩트·착지·굴러감·홀컵·박수·파도)
     ================================================================ */
  const Sfx = (() => {
    const AC = window.AudioContext || window.webkitAudioContext;
    let ctx = null, out = null, nb = null, on = true, amb = null;
    function init() {
      if (!AC) return null;
      try {
        if (!ctx) {
          ctx = new AC();
          const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -12; comp.knee.value = 6; comp.ratio.value = 6; // 겹쳐도 찢어지지 않게
          out = ctx.createGain(); out.gain.value = 2.2; out.connect(comp); comp.connect(ctx.destination);
          nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
          const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        if (ctx.state !== 'running') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
      } catch (e) { dbg(e); return null; }
      return ctx;
    }
    const ok = () => on && init();
    function noise({ t = 0, dur = 0.1, type = 'bandpass', f0 = 1000, f1 = f0, q = 1, gain = 0.1, attack = 0.003 } = {}) {
      const t0 = ctx.currentTime + t, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = nb; s.loop = true; f.type = type; f.Q.value = q;
      f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(attack, dur * 0.9)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      s.connect(f); f.connect(g); g.connect(out); s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.05);
    }
    function tone({ t = 0, dur = 0.1, type = 'sine', f0 = 440, f1 = f0, gain = 0.1, attack = 0.002 } = {}) {
      const t0 = ctx.currentTime + t, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + dur + 0.05);
    }
    const safe = fn => (...a) => { try { if (ok()) fn(...a); } catch (e) { dbg(e); } };
    const api = {
      set(v) { on = !!v; if (!on) api.ambient(false); },
      get on() { return on; },
      unlock() { if (on) init(); },
      tick: safe(() => tone({ f0: 1900, f1: 1500, dur: 0.03, type: 'triangle', gain: 0.09 })),
      // 스윙 바람 소리: lead초 뒤(임팩트)에 가장 크게
      swing: safe((power, lead) => noise({ dur: lead + 0.16, type: 'bandpass', f0: 280, f1: 2600, q: 1.3, gain: 0.03 + 0.12 * power, attack: lead * 0.92 })),
      impact: safe((kind, q, power, lieK) => {
        const p = (0.55 + 0.45 * power) * 2; // 임팩트가 가장 크게
        if (kind === 'putter') { tone({ f0: 1000, f1: 760, dur: 0.06, gain: 0.1 * p }); noise({ dur: 0.012, type: 'highpass', f0: 2600, gain: 0.08 }); return; }
        if (lieK === 'bunker') { noise({ dur: 0.38, type: 'bandpass', f0: 1500, f1: 550, q: 0.6, gain: 0.24 * p, attack: 0.004 }); noise({ dur: 0.02, type: 'highpass', f0: 3000, gain: 0.07 }); return; }
        noise({ dur: 0.014, type: 'highpass', f0: 3600, gain: 0.2 * p * (0.6 + 0.4 * q) }); // 딱
        tone({ f0: 160, f1: 90, dur: 0.06, gain: 0.2 * p }); // 묵직한 울림
        if (kind === 'driver') { // 드라이버: 금속성 울림, 정타일수록 맑게
          const b = q > 0.6 ? 1 : 0.78;
          tone({ f0: 2350 * b, f1: 2150 * b, dur: 0.22, type: 'triangle', gain: 0.11 * q + 0.03 });
          tone({ f0: 3550 * b, f1: 3300 * b, dur: 0.13, gain: 0.07 * q + 0.016 });
          if (q < 0.5) noise({ t: 0.005, dur: 0.09, type: 'bandpass', f0: 900, q: 3, gain: 0.06 });
        } else {
          noise({ dur: 0.03, type: 'bandpass', f0: 2700, q: 1.2, gain: 0.12 * p }); // 아이언 '착'
          if (lieK !== 'green') noise({ t: 0.008, dur: 0.15, type: 'lowpass', f0: 1500, f1: 380, q: 0.7, gain: 0.1 * p }); // 잔디 파이는 소리
        }
      }),
      land: safe((s, k = 1) => {
        k *= 1.3;
        if (s === 'water') { noise({ dur: 0.55, type: 'lowpass', f0: 3400, f1: 280, q: 0.8, gain: 0.26, attack: 0.005 }); for (let i = 0; i < 5; i++) tone({ t: 0.08 + i * 0.07 + Math.random() * 0.04, f0: 360 + Math.random() * 220, f1: 900 + Math.random() * 300, dur: 0.05, gain: 0.035 }); return; }
        if (s === 'bunker') { noise({ dur: 0.24, type: 'bandpass', f0: 1150, f1: 650, q: 0.7, gain: 0.16 * k, attack: 0.006 }); return; }
        if (s === 'rough' || s === 'ob') { noise({ dur: 0.13, type: 'lowpass', f0: 650, f1: 240, gain: 0.13 * k }); tone({ f0: 72, f1: 50, dur: 0.07, gain: 0.11 * k }); return; }
        tone({ f0: s === 'green' ? 115 : 88, f1: 55, dur: 0.09, gain: 0.22 * k }); noise({ dur: 0.06, type: 'lowpass', f0: 750, gain: 0.07 * k });
      }),
      roll: safe((dur, s) => { // 굴러가는 소리 (작게, 점점 줄어듦)
        if (dur < 0.15) return;
        const t0 = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = nb; src.loop = true; f.type = 'lowpass'; f.frequency.value = s === 'green' ? 340 : 230;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(s === 'green' ? 0.055 : 0.035, t0 + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        src.connect(f); f.connect(g); g.connect(out); src.start(t0); src.stop(t0 + dur + 0.05);
      }),
      cup: safe(() => { tone({ f0: 1250, f1: 1100, dur: 0.035, gain: 0.085 }); tone({ t: 0.07, f0: 900, f1: 820, dur: 0.04, gain: 0.085 }); tone({ t: 0.12, f0: 640, f1: 600, dur: 0.05, gain: 0.07 }); tone({ t: 0.14, f0: 170, f1: 120, dur: 0.1, gain: 0.11 }); }),
      chime: safe(kind => {
        const seq = { great: [1047, 1319, 1568, 2093], par: [784, 1047], over: [523, 440] }[kind] || [784];
        seq.forEach((f, i) => { tone({ t: i * 0.1, f0: f, dur: 0.4, gain: 0.065 }); tone({ t: i * 0.1, f0: f * 2, dur: 0.2, gain: 0.014 }); });
      }),
      applause: safe((sec = 2) => {
        for (let i = 0; i < 46 * sec; i++) { const t = Math.pow(Math.random(), 1.5) * sec; noise({ t, dur: 0.018 + Math.random() * 0.02, type: 'bandpass', f0: 1100 + Math.random() * 1800, q: 1.8, gain: (0.04 + Math.random() * 0.065) * (1 - t / sec * 0.6) }); }
      }),
      // 잔잔한 파도 + 가끔 새소리
      ambient(v) {
        try {
          if (!v) { if (amb) { const t = ctx.currentTime; amb.g.gain.cancelScheduledValues(t); amb.g.gain.setTargetAtTime(0.0001, t, 0.25); amb.lg.gain.setTargetAtTime(0, t, 0.25); amb.src.stop(t + 1.2); amb.lfo.stop(t + 1.2); clearInterval(amb.bird); amb = null; } return; }
          if (amb || !ok()) return;
          const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
          src.buffer = nb; src.loop = true; f.type = 'lowpass'; f.frequency.value = 500;
          g.gain.value = 0.0001; g.gain.setTargetAtTime(0.018, ctx.currentTime, 1.5);
          lfo.frequency.value = 0.09; lg.gain.value = 0.01; lfo.connect(lg); lg.connect(g.gain); lfo.start();
          src.connect(f); f.connect(g); g.connect(out); src.start();
          const bird = setInterval(() => { if (!on || !ctx || ctx.state !== 'running' || Math.random() < 0.55) return; const b = 2500 + Math.random() * 900; tone({ f0: b, f1: b * 1.25, dur: 0.07, gain: 0.01 }); tone({ t: 0.1, f0: b * 1.1, f1: b * 0.88, dur: 0.08, gain: 0.008 }); }, 5500);
          amb = { src, g, lg, lfo, bird };
        } catch (e) { dbg(e); }
      }
    };
    return api;
  })();

  /* ================================================================
     골퍼 자세 (정면에서 본 오른손잡이, 목표는 화면 오른쪽)
     단위: 1 = 1cm. 원점은 두 발 사이 땅, y는 위가 음수
     H 머리, NK 목, SL/SR 앞(왼)·뒤(오른) 어깨, EL/ER 팔꿈치, G 그립(왼손), HL/HR 골반, KL/KR 무릎, AL/AR 발목, CH 샤프트 끝(헤드)
     down 1 = 공을 내려다봄, turn 1 = 목표 쪽으로 고개를 돌림, back 1 = 클럽이 몸 뒤, HT = 클럽을 안 잡은 오른손
     ================================================================ */
  const B = {
    addr: { H: [3, -146], NK: [1.5, -132], SL: [19, -126], SR: [-18, -123], EL: [14, -101], ER: [-5, -99], G: [9, -78], HL: [12, -88], HR: [-12, -88], KL: [16, -47], KR: [-16, -47], AL: [22, -5], AR: [-22, -5], CH: [0, 0], down: 1 },
    take: { H: [2, -146], NK: [0.5, -132], SL: [12, -125], SR: [-19, -127], EL: [-6, -112], ER: [-24, -110], G: [-26, -96], HL: [11, -88], HR: [-13, -88], KL: [14, -47], KR: [-16, -47], AL: [22, -5], AR: [-22, -5], CH: [-110, -100], down: 1 },
    half: { H: [1, -146], NK: [0, -132], SL: [6, -124], SR: [-18, -130], EL: [-17, -126], ER: [-31, -116], G: [-40, -126], HL: [10, -88], HR: [-14, -88], KL: [12, -47], KR: [-17, -47], AL: [22, -5], AR: [-22, -5], CH: [-36, -210], back: 0.3, down: 1 },
    top: { H: [0, -146], NK: [-0.5, -132], SL: [3, -123], SR: [-16, -131], EL: [-14, -142], ER: [-33, -137], G: [-27, -160], HL: [9, -88], HR: [-14, -88], KL: [11, -48], KR: [-17, -47], AL: [22, -5], AR: [-22, -5], CH: [58, -156], back: 1, down: 1 },
    down: { H: [0, -146], NK: [0, -132], SL: [11, -126], SR: [-17, -128], EL: [-5, -117], ER: [-21, -110], G: [-23, -106], HL: [14, -88], HR: [-10, -88], KL: [18, -48], KR: [-13, -48], AL: [22, -5], AR: [-22, -5], CH: [-58, -180], back: 0.4, down: 1 },
    imp: { H: [2, -146], NK: [1.5, -132], SL: [20, -128], SR: [-16, -121], EL: [19, -103], ER: [-1, -99], G: [13, -79], HL: [16, -88], HR: [-8, -88], KL: [19, -48], KR: [-10, -49], AL: [22, -5], AR: [-21, -7], CH: [0, 0], down: 1 },
    rel: { H: [5, -146], NK: [4, -132], SL: [22, -131], SR: [-7, -124], EL: [32, -111], ER: [18, -104], G: [37, -100], HL: [17, -88], HR: [-3, -87], KL: [20, -48], KR: [-5, -47], AL: [22, -5], AR: [-18, -10], CH: [121, -108], turn: 0.25, down: 0.6 },
    fin: { H: [10, -149], NK: [8, -135], SL: [15, -131], SR: [2, -128], EL: [35, -150], ER: [21, -149], G: [27, -168], HL: [18, -89], HR: [4, -87], KL: [22, -48], KR: [3, -43], AL: [22, -5], AR: [-8, -12], CH: [-52, -148], turn: 0.85, back: 1, down: 0 },
    cheer: { H: [1, -150], NK: [1, -136], SL: [18, -134], SR: [-17, -134], EL: [31, -162], ER: [-30, -162], G: [25, -191], HT: [-24, -191], HL: [12, -89], HR: [-12, -89], KL: [14, -47], KR: [-14, -47], AL: [20, -5], AR: [-20, -5], CH: [-64, -193], smile: 1, down: 0 },
    sad: { H: [2, -141], NK: [1, -128], SL: [17, -121], SR: [-17, -121], EL: [15, -97], ER: [-5, -95], G: [8, -75], HL: [12, -88], HR: [-12, -88], KL: [14, -47], KR: [-14, -47], AL: [21, -5], AR: [-21, -5], CH: [30, -3], smile: -1, down: 1 }
  };
  const PB = { // 퍼팅: 어깨로 시계추
    addr: { H: [1, -143], NK: [1, -130], SL: [17, -123], SR: [-17, -122], EL: [10, -100], ER: [-9, -100], G: [2, -79], HL: [11, -89], HR: [-11, -89], KL: [13, -48], KR: [-13, -48], AL: [16, -5], AR: [-16, -5], CH: [0, 0], down: 1 },
    back: { H: [1, -143], NK: [1, -130], SL: [17, -121], SR: [-17, -124], EL: [2, -101], ER: [-16, -100], G: [-7, -79], HL: [11, -89], HR: [-11, -89], KL: [13, -48], KR: [-13, -48], AL: [16, -5], AR: [-16, -5], CH: [-26, -5], down: 1 },
    thru: { H: [1, -143], NK: [1, -130], SL: [17, -124], SR: [-17, -121], EL: [18, -100], ER: [-1, -100], G: [10, -79], HL: [11, -89], HR: [-11, -89], KL: [13, -48], KR: [-13, -48], AL: [16, -5], AR: [-16, -5], CH: [34, -5], down: 1 }
  };
  // 공(중심, 그린 반지름 3.6 = 실제의 1.7배)과 어드레스 때 샤프트 끝 위치
  const BALL = { driver: [26, -6.6], iron: [12, -3.6], approach: [8, -3.6], putter: [5, -3.6] };
  const BALL_R = 3.6, TEE = { driver: 0.03 };
  const HEADAT = { driver: b => [b[0] - 9.6, b[1] - 3], iron: b => [b[0] - 6, -7.2], approach: b => [b[0] - 6, -7.2], putter: b => [b[0] - 6, -4.5] };
  const SHAFT = { driver: 1.22, iron: 1, approach: 0.93, putter: 1 };
  const STANCE = { driver: 4, iron: 0, approach: -3, putter: 0 };
  const PTS = ['H', 'NK', 'SL', 'SR', 'EL', 'ER', 'G', 'HL', 'HR', 'KL', 'KR', 'AL', 'AR', 'CH'], SCAL = ['turn', 'back', 'smile', 'down'];
  const norm = p => { const o = {}; for (const k of PTS) o[k] = p[k].slice(); for (const k of SCAL) o[k] = p[k] || 0; if (p.HT) o.HT = p.HT.slice(); return o; };
  // 클럽마다 공 위치·샤프트 길이·스탠스를 반영한 자세 묶음
  function posesFor(kind) {
    if (!BALL[kind]) kind = 'iron';
    const ball = BALL[kind], fac = SHAFT[kind], w = STANCE[kind], src = kind === 'putter' ? Object.assign({}, B, PB) : B, out = { ball, kind };
    for (const name in src) {
      const p = norm(src[name]);
      for (const [k, s] of [['AL', 1], ['KL', 0.7], ['HL', 0.25], ['AR', -1], ['KR', -0.7], ['HR', -0.25]]) p[k][0] += s * w;
      if (name === 'addr' || name === 'imp') p.CH = HEADAT[kind](ball);
      else if (fac !== 1 && !['cheer', 'sad', 'back', 'thru'].includes(name)) p.CH = [p.G[0] + (p.CH[0] - p.G[0]) * fac, p.G[1] + (p.CH[1] - p.G[1]) * fac];
      out[name] = p;
    }
    return out;
  }
  // 캣멀-롬 보간으로 여러 자세를 부드럽게 잇기 (항상 새 객체를 돌려줌)
  const crv = (a, b, c, d, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3); };
  function poseAt(keys, t) {
    if (!(t > keys[0].t)) return norm(keys[0].p);
    if (t >= keys[keys.length - 1].t) return norm(keys[keys.length - 1].p);
    let i = 0; while (i < keys.length - 2 && t > keys[i + 1].t) i++;
    const k0 = keys[Math.max(0, i - 1)].p, k1 = keys[i].p, k2 = keys[i + 1].p, k3 = keys[Math.min(keys.length - 1, i + 2)].p;
    const u = clamp((t - keys[i].t) / ((keys[i + 1].t - keys[i].t) || 1), 0, 1), o = {};
    for (const k of PTS) o[k] = [crv(k0[k][0], k1[k][0], k2[k][0], k3[k][0], u), crv(k0[k][1], k1[k][1], k2[k][1], k3[k][1], u)];
    for (const k of SCAL) o[k] = lerp(k1[k], k2[k], u);
    return o;
  }
  const mixP = (a, b, t) => poseAt([{ t: 0, p: a }, { t: 1, p: b }], t);
  // 힘(0~1)만큼 백스윙
  function backPose(P, kind, p) {
    if (kind === 'putter') return mixP(P.addr, P.back, clamp(p, 0, 1));
    return poseAt([{ t: 0, p: P.addr }, { t: 0.33, p: P.take }, { t: 0.64, p: P.half }, { t: 1, p: P.top }], clamp(p, 0, 1));
  }
  // 다운스윙~피니시 시간표 (ms). 임팩트 시각 ti를 함께 돌려줌
  function downKeys(P, kind, from, p) {
    if (kind === 'putter') { const ti = 170 + 120 * p; return { keys: [{ t: 0, p: from }, { t: ti, p: P.addr }, { t: ti + 320, p: mixP(P.addr, P.thru, clamp(p * 1.1, 0.25, 1)) }], ti, end: ti + 320 }; }
    const ti = ({ driver: 250, iron: 260, approach: 270 }[kind] || 260) * (0.55 + 0.45 * p);
    const fin = mixP(P.rel, P.fin, clamp(p * 1.15, 0.2, 1)), rel = mixP(P.imp, P.rel, clamp(0.45 + p * 0.6, 0, 1));
    const keys = p > 0.55 ? [{ t: 0, p: from }, { t: ti * 0.55, p: P.down }, { t: ti, p: P.imp }, { t: ti + 90, p: rel }, { t: ti + 480, p: fin }]
      : [{ t: 0, p: from }, { t: ti, p: P.imp }, { t: ti + 80, p: rel }, { t: ti + 400, p: fin }];
    return { keys, ti, end: keys[keys.length - 1].t };
  }

  /* ================================================================
     골퍼 그리기 (캔버스, 골퍼 단위 좌표에서). 빛은 오른쪽 위에서
     ================================================================ */
  const C = {
    pants: '#2f3b58', pantsL: '#46557a', pantsD: '#1a2236', pantsT: '#283350',
    shirt: '#cdf24a', shirtD: '#93b71f', shirtL: '#ecff98', shirtLine: '#a2c52a',
    skin: '#f1c7a2', skinD: '#cc9872', skinL: '#fde0c4',
    cap: '#283253', capL: '#3d4a78', capD: '#161d31', hair: '#2e231b', sole: '#2a2f3a'
  };
  const LIGHT = [0.62, -0.78];
  const nrm = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1; return [-dy / L, dx / L]; };
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
  const mid = (a, b, t = 0.5) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  // 팔다리 단면 그라데이션: 빛 받는 쪽은 밝게, 반대쪽은 어둡게
  function shade(c, p, n, w, col, dark, light) {
    const s = n[0] * LIGHT[0] + n[1] * LIGHT[1] >= 0 ? 1 : -1, a = add(p, n, -w * s), b = add(p, n, w * s);
    const g = c.createLinearGradient(a[0], a[1], b[0], b[1]);
    g.addColorStop(0, dark); g.addColorStop(0.4, col); g.addColorStop(0.78, col); g.addColorStop(1, light || col);
    return g;
  }
  function limb(c, a, b, ra, rb, col, dark, light) {
    const n = nrm(a, b), a1 = add(a, n, ra), b1 = add(b, n, rb), b2 = add(b, n, -rb), a2 = add(a, n, -ra);
    c.fillStyle = shade(c, mid(a, b), n, Math.max(ra, rb), col, dark, light);
    c.beginPath(); c.moveTo(a1[0], a1[1]); c.lineTo(b1[0], b1[1]); c.lineTo(b2[0], b2[1]); c.lineTo(a2[0], a2[1]); c.closePath(); c.fill();
    c.beginPath(); c.arc(a[0], a[1], ra, 0, 7); c.fill(); c.beginPath(); c.arc(b[0], b[1], rb, 0, 7); c.fill();
  }
  // 바지 한쪽: 골반 → 무릎(부드럽게 굽힘) → 발목, 무릎 주름과 바짓단
  function leg(c, H, K, A, wH, wK, wA, col, dark, light) {
    const n1 = nrm(H, K), n2 = nrm(K, A); let nk = [n1[0] + n2[0], n1[1] + n2[1]]; const L = Math.hypot(nk[0], nk[1]) || 1; nk = [nk[0] / L, nk[1] / L];
    const h1 = add(H, n1, wH), k1 = add(K, nk, wK), a1 = add(A, n2, wA), a2 = add(A, n2, -wA), k2 = add(K, nk, -wK), h2 = add(H, n1, -wH);
    c.fillStyle = shade(c, K, nk, wK * 1.15, col, dark, light);
    c.beginPath(); c.moveTo(h1[0], h1[1]);
    let m = mid(h1, k1, 0.6); c.lineTo(m[0], m[1]); m = mid(k1, a1, 0.35); c.quadraticCurveTo(k1[0], k1[1], m[0], m[1]); c.lineTo(a1[0], a1[1]);
    c.lineTo(a2[0], a2[1]); m = mid(a2, k2, 0.65); c.lineTo(m[0], m[1]); m = mid(k2, h2, 0.4); c.quadraticCurveTo(k2[0], k2[1], m[0], m[1]); c.lineTo(h2[0], h2[1]);
    c.closePath(); c.fill();
    c.strokeStyle = 'rgba(10,14,28,.28)'; c.lineWidth = 0.9; c.lineCap = 'round';
    const c1 = add(K, nk, wK * 0.55), c2 = add(K, nk, -wK * 0.25), cc = add(mid(c1, c2), [n2[1], -n2[0]], -2.2);
    c.beginPath(); c.moveTo(c1[0], c1[1] - 1); c.quadraticCurveTo(cc[0], cc[1], c2[0], c2[1] + 1); c.stroke();
    c.strokeStyle = 'rgba(10,14,28,.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(a1[0], a1[1] - 0.6); c.lineTo(a2[0], a2[1] - 0.6); c.stroke();
  }
  function drawShoe(c, A, dir, lift) {
    c.save(); c.translate(A[0] + dir * 3.6, A[1] + 1.4); c.rotate(-dir * clamp(lift * 0.09, 0, 0.9));
    c.fillStyle = C.sole; c.beginPath(); c.ellipse(dir * 1.6, 1.6, 8.8, 2.3, 0, 0, 7); c.fill();
    const g = c.createLinearGradient(0, -4, 0, 2); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#cfd5dd');
    c.fillStyle = g; c.beginPath(); c.ellipse(dir * 1.2, -0.7, 8.2, 3.9, 0, 0, 7); c.fill();
    c.strokeStyle = '#b5d935'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-dir * 4.4, 0.2); c.quadraticCurveTo(dir * 1, 1.8, dir * 6, -1.2); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.ellipse(dir * 2.5, -2.6, 3, 0.9, 0, 0, 7); c.fill();
    c.restore();
  }
  // 클럽: 정면에서 보면 헤드는 토우 쪽 옆모습. 잘 보이게 1.5배로 그림
  function drawClub(c, p, kind) {
    const dx = p.CH[0] - p.G[0], dy = p.CH[1] - p.G[1], L = Math.hypot(dx, dy) || 1, d = [dx / L, dy / L];
    const butt = add(p.G, d, -6.5), gripEnd = add(p.G, d, 15);
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(20,24,32,.55)'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(gripEnd[0], gripEnd[1]); c.lineTo(p.CH[0], p.CH[1]); c.stroke();
    c.strokeStyle = kind === 'driver' ? '#3a4150' : '#dfe4ea'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(gripEnd[0], gripEnd[1]); c.lineTo(p.CH[0], p.CH[1]); c.stroke();
    if (kind === 'driver') { c.strokeStyle = '#cdf24a'; c.lineWidth = 1.5; const a = add(gripEnd, d, 4), b = add(gripEnd, d, 9); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
    c.strokeStyle = '#161a22'; c.lineWidth = 3.8; c.beginPath(); c.moveTo(butt[0], butt[1]); c.lineTo(gripEnd[0], gripEnd[1]); c.stroke();
    c.save(); c.translate(p.CH[0], p.CH[1]); c.rotate(Math.atan2(dy, dx) - Math.PI / 2);
    if (kind === 'driver') {
      const g = c.createRadialGradient(0, 1.5, 0.5, -2, 4, 9); g.addColorStop(0, '#6d7a8e'); g.addColorStop(0.55, '#2a313d'); g.addColorStop(1, '#151920');
      c.fillStyle = g; c.beginPath(); c.ellipse(-2, 4, 8, 4.6, 0, 0, 7); c.fill();
      c.fillStyle = '#0f1217'; c.beginPath(); c.ellipse(5.6, 4.1, 0.9, 3.6, 0, 0, 7); c.fill(); // 페이스
      c.strokeStyle = '#cdf24a'; c.lineWidth = 1; c.beginPath(); c.ellipse(-2, 4, 6.6, 3.4, 0, 3.5, 5.9); c.stroke();
      c.fillStyle = '#20252e'; c.fillRect(-1.2, -1.5, 2.4, 2.6); // 호젤
    } else if (kind === 'putter') {
      const g = c.createLinearGradient(-3, 0, 3, 0); g.addColorStop(0, '#59616d'); g.addColorStop(0.5, '#c9ced6'); g.addColorStop(1, '#6a727e');
      c.fillStyle = g; c.beginPath(); c.roundRect(-3, 0.8, 5.4, 3.6, 1.2); c.fill();
      c.fillStyle = '#cdf24a'; c.fillRect(-0.4, 1.1, 0.8, 3);
      c.fillStyle = '#3b424d'; c.fillRect(-0.7, -1.2, 1.4, 2.2);
    } else { // 아이언·어프로치: 쐐기 모양(로프트)
      const g = c.createLinearGradient(-3, 0, 3, 0); g.addColorStop(0, '#8d96a2'); g.addColorStop(0.45, '#f4f6f9'); g.addColorStop(1, '#a9b1bc');
      c.fillStyle = g; c.beginPath(); c.moveTo(-1.2, -1); c.lineTo(1.2, -1); c.lineTo(kind === 'approach' ? 3.4 : 2.6, 6.6); c.quadraticCurveTo(0, 7.6, -2.6, 6.4); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(60,66,76,.6)'; c.lineWidth = 0.4; c.beginPath(); c.moveTo(1.4, 1); c.lineTo(kind === 'approach' ? 3 : 2.3, 6); c.stroke();
    }
    c.restore();
  }
  function drawHead(c, p) {
    const t = clamp(p.turn, 0, 1), dn = clamp(p.down, 0, 1), H = p.H;
    limb(c, p.NK, add(H, [0, 9]), 5, 4.6, C.skin, C.skinD, C.skinL); // 목
    const F = [H[0] + t * 1.8, H[1] + 0.5], rx = 10.6 - t * 1.4, ry = 12.2;
    // 귀
    c.fillStyle = C.skinD; c.beginPath(); c.ellipse(F[0] - rx + t * 3, F[1] + 2.4, 2.5, 3.6, 0, 0, 7); c.fill();
    if (t < 0.45) { c.beginPath(); c.ellipse(F[0] + rx - 0.4, F[1] + 2.4, 2.5, 3.6, 0, 0, 7); c.fill(); }
    // 얼굴
    const fg = c.createRadialGradient(F[0] + 3.5, F[1] - 1, 2, F[0], F[1] + 1, 14.5); fg.addColorStop(0, C.skinL); fg.addColorStop(0.6, C.skin); fg.addColorStop(1, C.skinD);
    c.fillStyle = fg; c.beginPath(); c.ellipse(F[0], F[1], rx, ry, 0, 0, 7); c.fill();
    // 옆머리(구레나룻)
    c.fillStyle = C.hair; c.beginPath(); c.ellipse(F[0] - rx + 1.8 + t * 2, F[1] - 1 + dn, 2 + t * 2.6, 3.8, 0, 0, 7); c.fill();
    if (t < 0.5) { c.beginPath(); c.ellipse(F[0] + rx - 1.8, F[1] - 1 + dn, 2, 3.8, 0, 0, 7); c.fill(); }
    // 선글라스 (공을 볼 때는 조금 아래)
    const E = [F[0] + t * 5, F[1] - 0.4 + dn * 2], sp = 4.1 * (1 - t * 0.45);
    c.fillStyle = '#121722';
    if (t < 0.72) { c.beginPath(); c.roundRect(E[0] - sp - 3.6, E[1] - 1.7, 4.4, 3.2, 1.4); c.fill(); }
    c.beginPath(); c.roundRect(E[0] + sp - 0.8, E[1] - 1.7, 4.4 - t * 0.7, 3.2, 1.4); c.fill();
    c.strokeStyle = '#121722'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(E[0] - sp + 0.8, E[1] - 0.8); c.lineTo(E[0] + sp - 0.8, E[1] - 0.8); c.stroke();
    c.strokeStyle = 'rgba(140,215,255,.6)'; c.lineWidth = 0.6; c.beginPath(); c.moveTo(E[0] + sp, E[1] - 1); c.lineTo(E[0] + sp + 1.9, E[1] - 1); c.stroke();
    // 코
    const ny = F[1] + 4 + dn * 1.4;
    if (t < 0.55) { c.fillStyle = 'rgba(190,130,95,.55)'; c.beginPath(); c.ellipse(F[0] + t * 5.5, ny, 1.2, 1.7, 0, 0, 7); c.fill(); }
    else { c.fillStyle = C.skin; c.beginPath(); c.moveTo(F[0] + rx - 0.9, ny - 3); c.lineTo(F[0] + rx + 2.1, ny); c.lineTo(F[0] + rx - 0.6, ny + 0.9); c.fill(); }
    // 입
    const M = [F[0] + t * 4.6, F[1] + 7.4 + dn * 1.2];
    if (p.smile > 0.5) { c.fillStyle = '#7a2f2a'; c.beginPath(); c.ellipse(M[0], M[1] - 0.2, 2.9, 2.2, 0, 0, Math.PI); c.fill(); c.fillStyle = '#fff'; c.fillRect(M[0] - 2.2, M[1] - 0.2, 4.4, 0.8); }
    else { c.strokeStyle = '#8a4a3a'; c.lineWidth = 0.9; c.lineCap = 'round'; c.beginPath(); if (p.smile < -0.5) c.arc(M[0], M[1] + 2.4, 2.4, 1.15 * Math.PI, 1.85 * Math.PI); else c.arc(M[0], M[1] - 1.5, 2.6, 0.22 * Math.PI, 0.78 * Math.PI); c.stroke(); }
    // 모자: 크라운 + 수평계 로고 + 챙
    const by = F[1] - 1.4 + dn * 1.8;
    const cg = c.createLinearGradient(F[0] - rx, by - 13, F[0] + rx, by); cg.addColorStop(0, C.capD); cg.addColorStop(0.6, C.cap); cg.addColorStop(1, C.capL);
    c.fillStyle = cg; c.beginPath(); c.moveTo(F[0] - rx - 0.7, by + 0.2); c.bezierCurveTo(F[0] - rx, by - 16, F[0] + rx, by - 16, F[0] + rx + 0.7, by + 0.2); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 0.6; c.beginPath(); c.moveTo(F[0] + t * 3, by - 11.8); c.lineTo(F[0] + t * 3, by - 1); c.stroke();
    const lx = F[0] + t * 4.2, ly = by - 6;
    c.fillStyle = '#cdf24a'; c.beginPath(); c.roundRect(lx - 3.4 + t, ly - 1.2, 6.8 - t * 2, 2.4, 1.2); c.fill();
    c.fillStyle = '#ffffff'; c.beginPath(); c.arc(lx + t, ly, 0.75, 0, 7); c.fill();
    c.fillStyle = C.capD; c.beginPath(); c.ellipse(F[0] + t * 8.4, by + 0.3, 11.8 - t * 2.6, 2.6 + t * 0.8, 0, 0, 7); c.fill();
    c.strokeStyle = '#4c5a8a'; c.lineWidth = 0.7; c.beginPath(); c.ellipse(F[0] + t * 8.4, by - 0.1, 11.1 - t * 2.6, 2 + t * 0.7, 0, Math.PI, 2 * Math.PI); c.stroke();
  }
  // 골퍼 전체: ox,oy = 화면에서 두 발 사이 땅, sc = 픽셀/골퍼단위(cm)
  function drawGolfer(c, p, kind, ox, oy, sc) {
    c.save(); c.translate(ox, oy); c.scale(sc, sc);
    const sg = c.createRadialGradient(2, 0, 4, 2, 0, 48); sg.addColorStop(0, 'rgba(0,0,0,.34)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = sg; c.beginPath(); c.ellipse(6, 1, 48, 6.5, 0, 0, 7); c.fill();
    const behind = p.back > 0.5;
    if (behind) drawClub(c, p, kind);
    // 바지: 골반 → 뒷다리(어둡게) → 앞다리
    const hm = mid(p.HL, p.HR);
    c.fillStyle = C.pantsT; c.beginPath(); c.moveTo(p.HR[0] - 4, p.HR[1] - 3); c.lineTo(p.HL[0] + 4, p.HL[1] - 3); c.lineTo(p.HL[0] + 5, p.HL[1] + 10); c.lineTo(hm[0], hm[1] + 13); c.lineTo(p.HR[0] - 5, p.HR[1] + 10); c.closePath(); c.fill();
    leg(c, add(p.HR, [-0.5, 3]), p.KR, p.AR, 9.4, 7.4, 6, '#29344f', C.pantsD, '#3a4769');
    leg(c, add(p.HL, [0.5, 3]), p.KL, p.AL, 9.4, 7.4, 6, C.pants, C.pantsD, C.pantsL);
    drawShoe(c, p.AR, -1, -p.AR[1] - 5); drawShoe(c, p.AL, 1, -p.AL[1] - 5);
    // 몸통 (폴로셔츠)
    const cx = (p.SL[0] + p.SR[0] + p.HL[0] + p.HR[0]) / 4, cy = (p.SL[1] + p.SR[1] + p.HL[1] + p.HR[1]) / 4;
    const out = (a, b, k) => { const m = mid(a, b), vx = m[0] - cx, vy = m[1] - cy, L = Math.hypot(vx, vy) || 1; return [m[0] + vx / L * k, m[1] + vy / L * k]; };
    const tg = c.createLinearGradient(Math.min(p.SR[0], p.HR[0]) - 7, 0, Math.max(p.SL[0], p.HL[0]) + 7, 0); tg.addColorStop(0, C.shirtD); tg.addColorStop(0.5, C.shirt); tg.addColorStop(0.85, C.shirt); tg.addColorStop(1, C.shirtL);
    c.fillStyle = tg; c.beginPath(); c.moveTo(p.SR[0], p.SR[1] - 1);
    let m = out(p.SR, p.SL, 3); c.quadraticCurveTo(m[0], m[1], p.SL[0], p.SL[1] - 1);
    m = out(p.SL, p.HL, 3.2); c.quadraticCurveTo(m[0], m[1], p.HL[0] + 2.4, p.HL[1] + 2);
    c.quadraticCurveTo(hm[0], hm[1] + 2.5, p.HR[0] - 2.4, p.HR[1] + 2);
    m = out(p.HR, p.SR, 3.2); c.quadraticCurveTo(m[0], m[1], p.SR[0], p.SR[1] - 1); c.closePath(); c.fill();
    c.beginPath(); c.arc(p.SL[0], p.SL[1] + 1, 6.6, 0, 7); c.arc(p.SR[0], p.SR[1] + 1, 6.6, 0, 7); c.fill();
    // 셔츠 주름
    c.strokeStyle = 'rgba(80,110,10,.35)'; c.lineWidth = 0.9; c.lineCap = 'round';
    const w1 = mid(p.SR, p.HR, 0.55), w2 = mid(mid(p.SR, p.SL), hm, 0.72);
    c.beginPath(); c.moveTo(w1[0] + 2, w1[1]); c.quadraticCurveTo(lerp(w1[0], w2[0], 0.5), w1[1] + 4, w2[0], w2[1]); c.stroke();
    // 깃·단추줄
    c.fillStyle = '#b9dc36'; c.beginPath(); c.moveTo(p.NK[0] - 6.5, p.NK[1] - 0.5); c.lineTo(p.NK[0] - 0.4, p.NK[1] + 7.5); c.lineTo(p.NK[0] - 1.4, p.NK[1] - 1.6); c.fill();
    c.beginPath(); c.moveTo(p.NK[0] + 6.5, p.NK[1] - 0.5); c.lineTo(p.NK[0] + 0.4, p.NK[1] + 7.5); c.lineTo(p.NK[0] + 1.4, p.NK[1] - 1.6); c.fill();
    c.strokeStyle = C.shirtLine; c.lineWidth = 0.9; c.beginPath(); c.moveTo(p.NK[0], p.NK[1] + 6); c.lineTo(p.NK[0] + 0.3, p.NK[1] + 15.5); c.stroke();
    c.fillStyle = '#f6f9e4'; for (const k of [9.5, 13.5]) { c.beginPath(); c.arc(p.NK[0] + 0.2, p.NK[1] + k, 0.85, 0, 7); c.fill(); }
    // 벨트·버클
    c.strokeStyle = '#141820'; c.lineWidth = 3.6; c.lineCap = 'butt'; c.beginPath(); c.moveTo(p.HR[0] - 3, p.HR[1] + 2.2); c.lineTo(p.HL[0] + 3, p.HL[1] + 2.2); c.stroke();
    c.fillStyle = '#d5dbe3'; c.fillRect(hm[0] - 2.2, hm[1] + 0.3, 4.4, 3.8); c.fillStyle = '#141820'; c.fillRect(hm[0] - 1, hm[1] + 1.3, 2, 1.8);
    // 팔: 앞(왼)팔 → 뒤(오른)팔, 반소매
    const dx = p.CH[0] - p.G[0], dy = p.CH[1] - p.G[1], L = Math.hypot(dx, dy) || 1, Gt = p.HT || [p.G[0] + dx / L * 6, p.G[1] + dy / L * 6];
    const arm = (Sh, El, Hd) => {
      limb(c, Sh, El, 5.4, 4.5, C.skin, C.skinD, C.skinL); limb(c, El, Hd, 4.5, 3.6, C.skin, C.skinD, C.skinL);
      const se = mid(Sh, El, 0.5), n = nrm(Sh, El); limb(c, Sh, se, 7, 6.1, C.shirt, C.shirtD, C.shirtL);
      const h1 = add(se, n, 6.1), h2 = add(se, n, -6.1); c.strokeStyle = C.shirtLine; c.lineWidth = 1.2; c.beginPath(); c.moveTo(h1[0], h1[1]); c.lineTo(h2[0], h2[1]); c.stroke();
    };
    arm(p.SL, p.EL, p.G); arm(p.SR, p.ER, Gt);
    if (!behind) drawClub(c, p, kind);
    // 손: 왼손 흰 장갑, 오른손 맨손
    c.fillStyle = '#ffffff'; c.beginPath(); c.arc(p.G[0], p.G[1], 4.8, 0, 7); c.fill(); c.strokeStyle = '#c9ced6'; c.lineWidth = 0.7; c.stroke();
    c.fillStyle = '#d9dee5'; c.beginPath(); c.arc(p.G[0] - 1.4, p.G[1] - 1.2, 1.4, 0, 7); c.fill();
    const hg = c.createRadialGradient(Gt[0] + 1, Gt[1] - 1, 0.5, Gt[0], Gt[1], 5); hg.addColorStop(0, C.skinL); hg.addColorStop(1, C.skinD);
    c.fillStyle = hg; c.beginPath(); c.arc(Gt[0], Gt[1], 4.5, 0, 7); c.fill();
    drawHead(c, p);
    c.restore();
  }

  /* ================================================================
     공 비행 시간표: 떠서 날아감(휘어짐) → 튀김 → 굴러감
     ================================================================ */
  function apexFor(kind, D) { return kind === 'driver' ? clamp(D * 0.12, 8, 30) : kind === 'approach' ? clamp(D * 0.32, 3, 20) : clamp(D * 0.17, 7, 28); }
  function buildFlight({ a, m, b, kind, holed, aimDir, lieAt }) {
    const putt = kind === 'putter', dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
    const u = L > 0.3 ? { x: dx / L, y: dy / L } : aimDir, proj = p => (p.x - a.x) * u.x + (p.y - a.y) * u.y;
    const ad = aimDir, perp = { x: ad.y, y: -ad.x }, mv = { x: m.x - a.x, y: m.y - a.y }, along = mv.x * ad.x + mv.y * ad.y, lat = mv.x * perp.x + mv.y * perp.y;
    const carry = Math.hypot(mv.x, mv.y), Tf = putt ? 0 : clamp(900 + carry * 7, 900, 2800), apex = putt ? 0 : apexFor(kind, carry);
    const landLie = putt ? 'green' : lieAt(m.x, m.y), sF = proj(b), rem = Math.hypot(b.x - m.x, b.y - m.y);
    const bnc = { green: 0.045, fairway: 0.055, tee: 0.055, rough: 0.02, ob: 0.02 }[landLie] || 0;
    let h1 = putt ? 0 : clamp(apex * bnc, 0, 1.8), h2 = h1 * 0.3;
    if (rem < 0.6) { h1 = Math.min(h1, 0.2); h2 = 0; }
    const air = h => (h > 0.04 ? 1400 * Math.sqrt(2 * h / 9.8) : 0), d1 = air(h1), d2 = air(h2), f1 = d1 ? 0.4 : 0, f2 = d2 ? 0.2 : 0;
    const dr = putt ? clamp(450 + rem * 110, 450, 2600) : rem * (1 - f1 - f2) > 0.3 ? clamp(250 + rem * 16, 250, 1100) : 0;
    const T = Tf + d1 + d2 + dr, events = [];
    if (!putt) events.push({ t: Tf, type: 'land', surf: landLie, k: 1 });
    if (d1) events.push({ t: Tf + d1, type: 'bounce', surf: lieAt(lerp(m.x, b.x, f1), lerp(m.y, b.y, f1)), k: 0.45 });
    if (d2) events.push({ t: Tf + d1 + d2, type: 'bounce', surf: lieAt(lerp(m.x, b.x, f1 + f2), lerp(m.y, b.y, f1 + f2)), k: 0.2 });
    if (dr) events.push({ t: Tf + d1 + d2, type: 'roll', dur: dr, surf: putt ? 'green' : lieAt(b.x, b.y) });
    events.push({ t: T, type: holed ? 'cup' : 'stop' });
    function at(t) {
      if (t < Tf) {
        const w = t / Tf, X = w * (1.45 - 0.45 * w), z = apex * Math.sin(Math.PI * Math.pow(X, 1.3)); // 처음엔 빠르고 끝엔 느려짐
        const x = a.x + ad.x * along * X + perp.x * lat * X * X, y = a.y + ad.y * along * X + perp.y * lat * X * X;
        return { x, y, s: proj({ x, y }), z, phase: 'fly' };
      }
      let tt = t - Tf, f, z = 0, phase = 'roll';
      if (tt < d1) { const v = tt / d1; f = f1 * v; z = 4 * h1 * v * (1 - v); phase = 'bounce'; }
      else if ((tt -= d1) < d2) { const v = tt / d2; f = f1 + f2 * v; z = 4 * h2 * v * (1 - v); phase = 'bounce'; }
      else { tt -= d2; const v = dr ? Math.min(1, tt / dr) : 1, e = 1 - Math.pow(1 - v, 2.2); f = f1 + f2 + (1 - f1 - f2) * e; }
      const st = putt ? a : m, x = st.x + (b.x - st.x) * f, y = st.y + (b.y - st.y) * f;
      return { x, y, s: proj({ x, y }), z, phase };
    }
    return { T, at, events, sF, u, apex, putt, landLie };
  }
  // 샷 방향을 따라 1m 간격으로 지형을 읽어 띠로 만들기 (옆에서 본 장면의 땅)
  function buildStrip(lieAt, a, u, s0, s1) {
    const segs = []; let cur = null;
    for (let s = s0; s <= s1; s += 1) {
      const t = lieAt(a.x + u.x * s, a.y + u.y * s);
      if (!cur || cur.t !== t) { cur = { s0: s, s1: s + 1, t }; segs.push(cur); } else cur.s1 = s + 1;
    }
    // 공 자리 지형은 골퍼 발밑까지 넉넉하게 (벙커에 서서 치기)
    const i = segs.findIndex(g => g.s0 <= 0 && g.s1 > 0);
    if (i >= 0) {
      const g = segs[i], lo = Math.min(g.s0, -1.4), hi = Math.max(g.s1, 1.4); g.s0 = lo; g.s1 = hi;
      for (let j = i - 1; j >= 0 && segs[j].s1 > lo; j--) segs[j].s1 = Math.max(segs[j].s0, lo);
      for (let j = i + 1; j < segs.length && segs[j].s0 < hi; j++) segs[j].s0 = Math.min(segs[j].s1, hi);
    }
    return segs.filter(g => g.s1 > g.s0);
  }

  /* ================================================================
     장면: 스윙 → 임팩트 → 비행 → 착지를 옆에서. 카메라가 공을 따라가며 줌
     ================================================================ */
  const GROUND = {
    fairway: ['#8cc56a', '#4f8040'], tee: ['#96cd72', '#578a45'], rough: ['#5f914f', '#33572d'], green: ['#acdc84', '#6b9f50'],
    bunker: ['#f0e2b6', '#c9b27c'], water: ['#4d7f46', '#2c4a2a'], ob: ['#4c7c44', '#2a4626']
  };
  const DEPTH = { bunker: 0.22, water: 0.45 };
  function createStage(cv, o) {
    const c = cv.getContext('2d'), reduce = !!o.still, E = 1.4;
    let W = 0, H = 0, dpr = 1, raf = 0, last = 0, T = 0, sky = null, alive = true, drawn = 0;
    const P = posesFor(o.kind), kind = P.kind, gS = -P.ball[0] / 100; // 골퍼(두 발 사이) 위치, 공 중심 = 0
    const S = {
      phase: 'idle', p: 0, lie: o.lie || 'fairway', strip: o.strip || [], pin: o.pin || null, wind: o.wind || { x: 0, y: 0, sp: 0 },
      cam: { x: 0, k: 0 }, parts: [], arc: [], tracer: [], trA: 0, flash: null, pops: [], shake: 0, shakeT: 0, squash: 0,
      ball: { s: 0, z: (TEE[kind] && o.lie === 'tee') ? TEE[kind] : 0, vis: true, sink: 0, ps: null, pz: 0 }, pose: norm(P.addr), shot: null, idleT: Math.random() * 4,
      teeOn: !!TEE[kind] && o.lie === 'tee'
    };
    const shake = { x: 0, y: 0 };
    function resize() {
      const r = cv.getBoundingClientRect(), d = Math.min(3, window.devicePixelRatio || 1);
      if (r.width < 2 || r.height < 2) return false;
      if (Math.round(r.width * d) !== cv.width || Math.round(r.height * d) !== cv.height || d !== dpr) { dpr = d; cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); sky = null; }
      W = r.width; H = r.height; return true;
    }
    const Y0 = () => H * 0.83, k0 = () => (Y0() - H * 0.08) / 2.05;
    const sx = s => W * 0.5 + (s - S.cam.x) * S.cam.k + shake.x, sy = z => Y0() - z * S.cam.k + shake.y;
    const segAt = s => { for (const g of S.strip) if (s >= g.s0 && s < g.s1) return g; return null; };
    const typeAt = s => { const g = segAt(s); return g ? g.t : S.strip.length ? 'rough' : S.lie; };
    // 벙커·연못 단면 깊이(px): 가장자리는 완만하게
    function dipPx(s) {
      const g = segAt(s); if (!g || !DEPTH[g.t] || !S.cam.k) return 0;
      const k = S.cam.k, dp = clamp(DEPTH[g.t] * k, 4, 20), lip = Math.max(1, Math.min(dp * 1.8, (g.s1 - g.s0) * k / 3)), e = Math.min(s - g.s0, g.s1 - s) * k;
      return dp * sstep(clamp(e / lip, 0, 1));
    }
    const surfZ = s => S.cam.k ? -(typeAt(s) === 'water' ? Math.min(3, dipPx(s)) : dipPx(s)) / S.cam.k : 0; // 땅(물이면 수면) 높이(m)
    const zExag = z => z * (1 + (E - 1) * clamp(z / 2, 0, 1)); // 높이 과장: 땅 근처는 그대로, 높이 뜨면 1.4배
    const ballR = () => Math.max(2.2, BALL_R / 100 * S.cam.k);
    const camIdleX = () => kind === 'putter' ? 0.05 : 0.12;

    /* ---------- 배경: 하늘·해·구름·바다·언덕 (멀수록 천천히 움직임) ---------- */
    function drawSky() {
      const y0 = Y0();
      if (!sky) {
        sky = document.createElement('canvas'); sky.width = cv.width; sky.height = cv.height; const s = sky.getContext('2d'); s.scale(dpr, dpr);
        const g = s.createLinearGradient(0, 0, 0, y0); g.addColorStop(0, '#2f67a8'); g.addColorStop(0.5, '#7fb6de'); g.addColorStop(1, '#d8eef4');
        s.fillStyle = g; s.fillRect(0, 0, W, H);
        const sxp = W * 0.86, syp = H * 0.16, rg = s.createRadialGradient(sxp, syp, 1, sxp, syp, Math.max(70, H * 0.55));
        rg.addColorStop(0, 'rgba(255,251,232,1)'); rg.addColorStop(0.06, 'rgba(255,246,206,.95)'); rg.addColorStop(0.25, 'rgba(255,238,176,.32)'); rg.addColorStop(1, 'rgba(255,238,176,0)');
        s.fillStyle = rg; s.fillRect(0, 0, W, H);
      }
      c.drawImage(sky, 0, 0, W, H);
      // 구름
      const off = S.cam.x * 0.2 + T * 3;
      for (let i = 0; i < 7; i++) {
        const span = W + 240, x = ((i * 191 + 40 - off * (0.6 + (i % 3) * 0.25)) % span + span) % span - 120, y = H * (0.08 + (i * 37 % 5) * 0.045), s = 0.65 + (i * 29 % 7) * 0.09;
        c.fillStyle = `rgba(255,255,255,${0.5 + (i % 3) * 0.13})`;
        c.beginPath(); c.ellipse(x, y, 28 * s, 7 * s, 0, 0, 7); c.ellipse(x - 13 * s, y - 3 * s, 13 * s, 7.5 * s, 0, 0, 7); c.ellipse(x + 11 * s, y - 4.5 * s, 15 * s, 8.5 * s, 0, 0, 7); c.fill();
      }
      // 바다(수평선) + 반짝임
      const hy = y0 - H * 0.31, sh = H * 0.075;
      const sg = c.createLinearGradient(0, hy, 0, hy + sh); sg.addColorStop(0, '#5f9fca'); sg.addColorStop(1, '#3a80b3');
      c.fillStyle = sg; c.fillRect(0, hy, W, sh + 4);
      c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(0, hy, W, 1);
      c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1;
      const go = S.cam.x * 0.35;
      for (let i = 0; i < 26; i++) { const x = ((i * 53 - go) % (W + 40) + W + 40) % (W + 40) - 20, y = hy + 3 + (i * 7 % 5) * (sh / 6), w = 3 + (i * 13 % 7); if (Math.sin(T * 2.2 + i * 1.7) > 0.2) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.stroke(); } }
      // 먼 언덕(안개 낀 색) → 가까운 모래 언덕과 나무
      hills(hy + sh + 4, 0.45, '#8fb8a0', 2.6, 90, 37, 0);
      hills(y0 - H * 0.12, 1.4, '#5c9157', 6, 64, 27, 1);
    }
    function hills(base, par, col, amp, p1, p2, trees) {
      const off = S.cam.x * par * (W / 360) * 1.6;
      const yAt = X => base - (Math.sin(X / p1) * amp + Math.sin(X / p2) * amp * 0.45 + amp);
      c.fillStyle = col; c.beginPath(); c.moveTo(0, H);
      for (let x = 0; x <= W + 6; x += 6) c.lineTo(x, yAt(x + off));
      c.lineTo(W, H); c.closePath(); c.fill();
      if (trees) {
        const step = 34, first = Math.floor(off / step) - 1;
        for (let i = first; i < first + W / step + 3; i++) {
          if (((i * 7919) % 5 + 5) % 5 === 0) continue;
          const x = i * step - off + (((i * 17) % 11) + 11) % 11, y = yAt(x + off) + 2, r = 6 + (((i * 7) % 5) + 5) % 5, pine = (((i * 31) % 3) + 3) % 3 === 0;
          c.fillStyle = '#34603a';
          if (pine) { c.beginPath(); c.moveTo(x, y - r * 2.6); c.lineTo(x + r * 0.9, y); c.lineTo(x - r * 0.9, y); c.fill(); }
          else { c.beginPath(); c.arc(x, y - r * 0.7, r, 0, 7); c.arc(x + r * 0.75, y - r * 0.35, r * 0.75, 0, 7); c.arc(x - r * 0.7, y - r * 0.3, r * 0.65, 0, 7); c.fill(); c.fillStyle = 'rgba(255,255,255,.09)'; c.beginPath(); c.arc(x + r * 0.3, y - r * 1.05, r * 0.5, 0, 7); c.fill(); }
        }
      }
    }

    /* ---------- 땅: 샷 방향의 지형 띠 (단면) ---------- */
    function drawGround() {
      const y0 = Y0(), k = S.cam.k, sL = S.cam.x - W / 2 / k - 2, sR = S.cam.x + W / 2 / k + 2, toS = x => S.cam.x + (x - shake.x - W * 0.5) / k;
      const segs = S.strip.length ? S.strip : [{ s0: -1e4, s1: 1e4, t: S.lie }];
      c.fillStyle = GROUND.rough[1]; c.fillRect(0, y0, W, H - y0);
      for (const g of segs) {
        if (g.s1 < sL || g.s0 > sR) continue;
        const X0 = Math.max(-4, sx(g.s0)), X1 = Math.min(W + 4, sx(g.s1)), col = GROUND[g.t] || GROUND.rough;
        if (X1 <= X0) continue;
        const gr = c.createLinearGradient(0, y0, 0, H); gr.addColorStop(0, col[0]); gr.addColorStop(1, col[1]);
        c.fillStyle = gr; c.fillRect(X0, y0, X1 - X0 + 0.5, H - y0);
        if (DEPTH[g.t]) { // 파인 곳: 건너편 둑 + 바닥(모래/물)
          const pts = []; for (let x = X0; x < X1; x += 2) pts.push([x, y0 + dipPx(toS(x))]); pts.push([X1, y0 + dipPx(toS(X1))]);
          c.fillStyle = g.t === 'bunker' ? '#d8c387' : '#3f6b3a'; c.beginPath(); c.moveTo(X0, y0); pts.forEach(p => c.lineTo(p[0], p[1])); c.lineTo(X1, y0); c.closePath(); c.fill();
          if (g.t === 'bunker') {
            c.strokeStyle = '#f7ecca'; c.lineWidth = 1.4; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke();
            c.fillStyle = 'rgba(150,120,70,.35)'; for (let i = 0; i < pts.length; i += 2) { const p = pts[i]; c.fillRect(p[0] + (i * 7 % 5), p[1] + 3 + (i * 13 % 9), 1.2, 1.2); }
          } else { // 물: 수면(땅보다 3px 아래)
            const wy = y0 + 3, wp = pts.filter(p => p[1] > wy);
            if (wp.length > 1) {
              const wg = c.createLinearGradient(0, wy, 0, y0 + 22); wg.addColorStop(0, '#5fb2df'); wg.addColorStop(1, '#215e8c');
              c.fillStyle = wg; c.beginPath(); c.moveTo(wp[0][0], wy); wp.forEach(p => c.lineTo(p[0], p[1])); c.lineTo(wp[wp.length - 1][0], wy); c.closePath(); c.fill();
              c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 1; c.beginPath(); c.moveTo(wp[0][0], wy); c.lineTo(wp[wp.length - 1][0], wy); c.stroke();
              c.strokeStyle = 'rgba(255,255,255,.45)'; const span = wp[wp.length - 1][0] - wp[0][0];
              for (let i = 0; i < span / 14; i++) { const x = wp[0][0] + ((i * 14 + T * 12) % Math.max(1, span - 6)), y = wy + 2.5 + (i % 3) * 2.2; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 3, y - 1.2, x + 6, y); c.stroke(); }
            }
          }
          continue;
        }
        if ((g.t === 'fairway' || g.t === 'green' || g.t === 'tee') && k > 2) { // 잔디 깎은 줄무늬
          const bw = g.t === 'green' ? 1.5 : 4, a0 = Math.floor(Math.max(g.s0, sL) / bw); c.fillStyle = 'rgba(255,255,255,.075)';
          for (let n = a0; n * bw < Math.min(g.s1, sR); n++) if (n % 2 === 0) { const a = Math.max(X0, sx(n * bw)), b = Math.min(X1, sx((n + 1) * bw)); if (b > a) c.fillRect(a, y0, b - a, H - y0); }
        }
        if (g.t === 'ob') for (const s of [g.s0, g.s1]) if (s > sL && s < sR) { const x = sx(s), h = clamp(0.9 * k, 10, 30); c.fillStyle = '#f4f4f4'; c.fillRect(x - 1.5, y0 - h, 3, h); c.fillStyle = '#d24d3c'; c.fillRect(x - 1.5, y0 - h, 3, h * 0.22); }
        c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(X0, y0, X1 - X0, 1);
      }
    }
    // 러프 풀잎 (앞쪽 한 줄은 공보다 나중에 그려 공이 묻힌 느낌)
    function drawBlades(front) {
      const y0 = Y0(), k = S.cam.k, step = clamp(0.06 * k, 2.4, 5), bh = clamp(0.09 * k, 3, 9);
      for (const g of S.strip.length ? S.strip : [{ s0: -1e4, s1: 1e4, t: S.lie }]) {
        if (g.t !== 'rough' && g.t !== 'ob') continue;
        const X0 = Math.max(0, sx(g.s0)), X1 = Math.min(W, sx(g.s1));
        c.lineWidth = 1.1; c.lineCap = 'round';
        for (let x = X0 + (front ? step / 2 : 0); x < X1; x += step * (front ? 2 : 1)) {
          const i = Math.round(x + S.cam.x * k), sw = Math.sin(T * 2.2 + i * 0.07) * 1.3 + clamp(S.wind.x, -4, 4) * 0.25, h = bh * (0.7 + (((i * 37) % 10) + 10) % 10 / 25);
          c.strokeStyle = front ? '#4a8040' : (i % 3 ? '#3b6633' : '#6fa25a');
          c.beginPath(); c.moveTo(x, y0 + (front ? 2 : 1)); c.quadraticCurveTo(x + sw * 0.4, y0 - h * 0.5, x + sw, y0 - h); c.stroke();
        }
      }
    }
    function drawPin() {
      if (!S.pin || Math.abs(S.pin.lat) > 40) return;
      const x = sx(S.pin.s); if (x < -40 || x > W + 40) return;
      const k = S.cam.k, y0 = Y0() + shake.y, rx = Math.max(2.6, 0.07 * k);
      c.fillStyle = '#16251a'; c.beginPath(); c.ellipse(x, y0 + 0.5, rx, Math.max(1, rx * 0.34), 0, 0, 7); c.fill();
      const ph = Math.max(30, 2.13 * k), fw = Math.max(11, 0.5 * k), fh = Math.max(7, 0.33 * k), dir = S.wind.x < 0 ? -1 : 1, wv = Math.sin(T * 7) * fh * 0.18;
      c.strokeStyle = '#f4f4f4'; c.lineWidth = Math.max(1.3, 0.025 * k); c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y0 - ph); c.stroke();
      c.fillStyle = '#ff6b57'; c.beginPath(); c.moveTo(x, y0 - ph); c.quadraticCurveTo(x + dir * fw * 0.5, y0 - ph + wv, x + dir * fw, y0 - ph + fh * 0.5 + wv * 0.5); c.quadraticCurveTo(x + dir * fw * 0.5, y0 - ph + fh + wv, x, y0 - ph + fh); c.fill();
    }
    // 공: 아래쪽이 땅(또는 티)에 닿게. 높이 뜰수록 그림자는 작고 흐리게
    function drawBall() {
      const b = S.ball; if (!b.vis) return;
      const r = ballR(), base = surfZ(b.s), X = sx(b.s), Ys = sy(base), Y = sy(base + zExag(b.z)) - r;
      const zz = Math.max(0, b.z), sr = Math.max(1.8, r * 1.1) / (1 + zz * 0.2);
      c.fillStyle = `rgba(0,0,0,${0.3 / (1 + zz * 0.3)})`; c.beginPath(); c.ellipse(X + zz * 0.5, Ys + 0.8, sr, Math.max(0.7, sr * 0.32), 0, 0, 7); c.fill();
      if (b.ps != null && S.shot && S.shot.launched) { const px = sx(b.ps), py = sy(surfZ(b.ps) + zExag(b.pz)) - r, d = Math.hypot(X - px, Y - py); if (d > 3) { const g = c.createLinearGradient(px, py, X, Y); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.8)'); c.strokeStyle = g; c.lineWidth = r * 1.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(px, py); c.lineTo(X, Y); c.stroke(); } }
      b.ps = b.s; b.pz = b.z;
      c.save();
      if (b.sink > 0) { c.beginPath(); c.rect(0, 0, W, Ys + 0.3); c.clip(); }
      const yy = Y + b.sink * r * 2.1, sq = S.squash;
      const g = c.createRadialGradient(X - r * 0.35, yy - r * 0.4, r * 0.1, X, yy, r * 1.1); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#bfc7d1');
      c.fillStyle = g; c.beginPath(); c.ellipse(X, yy, r * (1 + sq * 0.35), r * (1 - sq * 0.28), 0, 0, 7); c.fill();
      c.strokeStyle = 'rgba(17,19,24,.3)'; c.lineWidth = 0.6; c.stroke();
      c.restore();
      if (S.teeOn) { const h = Math.max(2, TEE[kind] * S.cam.k + 1), tx = sx(0); c.fillStyle = '#f2e5c2'; c.fillRect(tx - 1, Ys - h, 2, h + 1.5); c.fillRect(tx - r * 0.55, Ys - h, r * 1.1, 1.2); }
    }
    // 공 궤적(트레이서): 하늘에 남는 빛줄기
    function drawTracer() {
      const tr = S.tracer; if (tr.length < 2 || S.trA <= 0) return;
      c.lineCap = 'round'; c.lineJoin = 'round';
      for (const [w, col] of [[6, `rgba(205,242,74,${(0.28 * S.trA).toFixed(3)})`], [2, `rgba(255,255,255,${(0.9 * S.trA).toFixed(3)})`]]) {
        c.strokeStyle = col; c.lineWidth = w; c.beginPath();
        tr.forEach(([s, z], i) => { const X = sx(s), Y = sy(z) - ballR(); i ? c.lineTo(X, Y) : c.moveTo(X, Y); });
        c.stroke();
      }
    }

    /* ---------- 효과: 파편·물방울·먼지·빛 (월드 좌표 m) ---------- */
    function burst(type, s, z, n, o2 = {}) {
      for (let i = 0; i < n; i++) {
        const r = Math.random, q = { type, s, z: z + (o2.z || 0), age: 0, life: (o2.life || 900) * (0.7 + r() * 0.6), rot: r() * 6, vr: (r() - 0.5) * 18 };
        if (type === 'chunk') Object.assign(q, { vs: 1.2 + r() * 3.2, vz: 1.5 + r() * 3, size: 0.03 + r() * 0.03, col: r() < 0.5 ? '#6b4a2b' : '#5e9a48' });
        if (type === 'blade') Object.assign(q, { vs: (r() - 0.2) * 3, vz: 1 + r() * 2.5, size: 0.05 + r() * 0.04, col: r() < 0.5 ? '#4f8a43' : '#79a85d' });
        if (type === 'sand') Object.assign(q, { vs: (o2.dir || 1) * (o2.big ? -0.8 + r() * 4.6 : 0.3 + r() * 3.6), vz: 1 + r() * (o2.big ? 5 : 4), size: (o2.big ? 0.025 : 0.015) + r() * 0.025, col: r() < 0.5 ? '#efdeb0' : '#cdb57a' });
        if (type === 'drop') { const up = i % 3 === 0; Object.assign(q, { vs: (r() - 0.5) * (up ? 1 : 3.4), vz: up ? 5 + r() * 3.5 : 2 + r() * 4, size: (up ? 0.04 : 0.025) + r() * 0.03, col: r() < 0.5 ? '#eef9ff' : '#9fd3ef' }); }
        if (type === 'dust') Object.assign(q, { vs: (r() - 0.4) * 1.2, vz: 0.2 + r() * 0.6, size: 0.08 + r() * 0.1, col: o2.col || 'rgba(214,196,150,.55)', life: o2.life || 650 });
        if (type === 'tee') Object.assign(q, { vs: -1 - r(), vz: 2.4 + r(), size: 0.05, col: '#f2e5c2', vr: 22 });
        if (type === 'conf') Object.assign(q, { vs: (r() - 0.5) * 2.4, vz: 2.5 + r() * 2.5, size: 0.035, col: ['#cdf24a', '#ff8a78', '#8fd0ff', '#ffd59a'][i % 4], life: 1600 });
        S.parts.push(q);
      }
    }
    const ring = (s, life = 700, max = 0.9, col = [255, 255, 255]) => S.parts.push({ type: 'ring', s, z: 0, age: 0, life, max, col });
    function stepParts(dt) {
      for (const q of S.parts) {
        q.age += dt * 1000;
        if (q.type === 'ring') continue;
        if (q.type === 'dust') { q.s += q.vs * dt; q.z += q.vz * dt; q.size += dt * 0.25; continue; }
        q.vz -= (q.type === 'conf' ? 3.5 : 9.8) * dt; q.s += q.vs * dt; q.z += q.vz * dt; q.rot += q.vr * dt;
        const fz = surfZ(q.s); if (q.z < fz && q.vz < 0) { q.z = fz; q.vz *= -0.25; q.vs *= 0.5; q.vr *= 0.5; if (q.type === 'drop') q.age = q.life; }
      }
      S.parts = S.parts.filter(q => q.age < q.life);
    }
    function drawParts() {
      const k = S.cam.k;
      for (const q of S.parts) {
        const a = 1 - q.age / q.life, X = sx(q.s), Y = sy(q.z);
        if (q.type === 'ring') { const rr = (0.15 + q.max * (q.age / q.life)) * k; c.strokeStyle = `rgba(${q.col.join(',')},${(a * 0.85).toFixed(2)})`; c.lineWidth = 1.3; c.beginPath(); c.ellipse(X, sy(surfZ(q.s)) + 1, Math.max(2, rr), Math.max(0.8, rr * 0.22), 0, 0, 7); c.stroke(); continue; }
        const sz = Math.max(1.4, q.size * k);
        c.globalAlpha = q.type === 'dust' ? a * 0.8 : Math.min(1, a * 1.6); c.fillStyle = q.col;
        if (q.type === 'dust') { c.beginPath(); c.arc(X, Y, sz, 0, 7); c.fill(); }
        else if (q.type === 'blade' || q.type === 'chunk' || q.type === 'tee' || q.type === 'conf') { c.save(); c.translate(X, Y); c.rotate(q.rot); const long = q.type === 'blade' || q.type === 'tee'; c.fillRect(-sz / 2, -sz * (long ? 1.4 : 0.4), sz, sz * (long ? 2.8 : 0.8)); c.restore(); }
        else { c.beginPath(); c.arc(X, Y, sz * 0.6, 0, 7); c.fill(); }
        c.globalAlpha = 1;
      }
    }
    function pop(text, kind2 = 'good', life = 1100, sub = '') { S.pops.push({ text, sub, kind: kind2, age: 0, life }); }
    function drawPops(dt) {
      for (const p of S.pops) {
        p.age += dt * 1000; const t = p.age / p.life, a = t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25, sc = t < 0.12 ? 0.6 + t / 0.12 * 0.5 : 1.1 - Math.min(0.1, t - 0.12);
        const fs = Math.round(clamp(H * 0.13, 18, 30));
        c.save(); c.globalAlpha = Math.max(0, a); c.translate(W / 2, H * 0.3); c.scale(sc, sc);
        c.font = `800 ${fs}px Pretendard, system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
        c.lineWidth = 5; c.strokeStyle = 'rgba(10,12,16,.55)'; c.strokeText(p.text, 0, 0);
        c.fillStyle = p.kind === 'good' ? '#d8ff5a' : p.kind === 'bad' ? '#ffb3a3' : '#ffffff'; c.fillText(p.text, 0, 0);
        if (p.sub) { c.font = `700 ${Math.round(fs * 0.5)}px Pretendard, system-ui, sans-serif`; c.lineWidth = 3.5; c.strokeText(p.sub, 0, fs * 0.82); c.fillStyle = '#e8edf3'; c.fillText(p.sub, 0, fs * 0.82); }
        c.restore();
      }
      S.pops = S.pops.filter(p => p.age < p.life);
    }
    function drawFlash(now) {
      const f = S.flash; if (!f) return;
      const t = (now - f.t0) / 170; if (t > 1) { S.flash = null; return; }
      const X = sx(0), Y = sy(f.z) - ballR(), r = (9 + 24 * f.q) * (0.6 + Math.max(0, t));
      const g = c.createRadialGradient(X, Y, 0, X, Y, r); g.addColorStop(0, `rgba(255,255,255,${(0.95 * (1 - t)).toFixed(3)})`); g.addColorStop(0.4, `rgba(230,255,140,${(0.55 * (1 - t)).toFixed(3)})`); g.addColorStop(1, 'rgba(230,255,140,0)');
      c.fillStyle = g; c.beginPath(); c.arc(X, Y, r, 0, 7); c.fill();
      if (f.q > 0.9) { c.strokeStyle = `rgba(255,255,255,${(0.9 * (1 - t)).toFixed(3)})`; c.lineWidth = 1.6; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.3; c.beginPath(); c.moveTo(X + Math.cos(a) * r * 0.5, Y + Math.sin(a) * r * 0.5); c.lineTo(X + Math.cos(a) * r * 1.25, Y + Math.sin(a) * r * 1.25); c.stroke(); } }
    }
    // 클럽 헤드 잔상 (다운스윙)
    function drawArc() {
      if (S.arc.length < 2) return;
      c.lineCap = 'round';
      for (let i = 1; i < S.arc.length; i++) { const a = i / S.arc.length, p0 = S.arc[i - 1], p1 = S.arc[i]; c.strokeStyle = `rgba(255,255,255,${(a * 0.6).toFixed(2)})`; c.lineWidth = 1 + a * 4; c.beginPath(); c.moveTo(sx(p0[0]), sy(p0[1])); c.lineTo(sx(p1[0]), sy(p1[1])); c.stroke(); }
    }

    /* ---------- 매 프레임 ---------- */
    const needLoop = () => !reduce || S.phase !== 'idle' || S.parts.length || S.pops.length;
    function frame(now) {
      raf = 0; if (!alive) return;
      const calm = S.phase === 'idle' && !S.parts.length && !S.pops.length; // 가만히 있을 땐 초당 30번만 그려 배터리 절약
      if (!calm || now - drawn > 30) { drawn = now; try { draw(now); } catch (e) { dbg(e); } }
      if (needLoop()) raf = requestAnimationFrame(frame);
    }
    function draw(now) {
      const dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 0.016; last = now; if (!reduce) T += dt;
      const ok = resize();
      if (ok && !S.cam.k) { S.cam.k = k0(); S.cam.x = camIdleX(); }
      update(now, dt, ok);
      if (ok) {
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawSky(); drawGround(); drawBlades(false); drawPin();
        const gz = surfZ(gS), sc = S.cam.k / 100, gx = sx(gS);
        if (gx > -250 && gx < W + 250) {
          drawGolfer(c, S.pose, kind, gx, sy(gz), sc);
          if (S.phase === 'swing' && S.shot && !S.shot.armDone) { const p = S.pose; S.arc.push([gS + p.CH[0] / 100, gz - p.CH[1] / 100]); if (S.arc.length > 8) S.arc.shift(); }
        }
        drawArc(); drawTracer(); drawFlash(now); drawBall(); drawBlades(true); drawParts(); drawPops(dt);
      }
    }
    const kick = () => { if (!raf && alive) raf = requestAnimationFrame(frame); };
    function update(now, dt, ok) {
      if (S.shake > 0) { const t = Math.max(0, now - S.shakeT) / 170; if (t > 1) { S.shake = 0; shake.x = shake.y = 0; } else { const a = S.shake * (1 - t); shake.x = (Math.random() - 0.5) * 2 * a; shake.y = (Math.random() - 0.5) * 2 * a; } }
      if (S.squash > 0) S.squash = Math.max(0, S.squash - dt * 14);
      if (S.phase === 'idle') { // 숨쉬기 + 가끔 왜글, 가끔 목표 쪽을 봄
        S.idleT += reduce ? 0 : dt; const o = norm(P.addr), br = Math.sin(S.idleT * 1.7) * 0.6;
        for (const k of ['H', 'NK', 'SL', 'SR']) o[k][1] += br;
        if (kind !== 'putter') { const wg = Math.pow(Math.max(0, Math.sin(S.idleT * 1.1)), 6), back = backPose(P, kind, 0.1); for (const k of ['G', 'CH', 'EL', 'ER']) o[k] = mid(o[k], back[k], wg); }
        const look = Math.pow(Math.max(0, Math.sin(S.idleT * 0.55 + 2.2)), 12); o.turn = 0.5 * look; o.down = 1 - 0.8 * look;
        S.pose = o;
      } else if (S.phase === 'back') S.pose = backPose(P, kind, S.p);
      else if (S.phase === 'hold') { const o = backPose(P, kind, S.p); o.CH[0] += Math.sin(T * 40) * 0.3; S.pose = o; }
      else if (S.phase === 'swing' && !reduce) swingStep(now, dt);
      if (S.shot && S.shot.over && S.trA > 0) S.trA = Math.max(0, S.trA - dt * 0.7);
      const b = S.ball; if (b.sinkT) b.sink = clamp((now - b.sinkT) / 260, 0, 1); // 홀컵에 떨어짐
      stepParts(dt);
      if (ok) camera(dt);
    }
    // 카메라: 평소엔 골퍼 클로즈업. 임팩트 직후엔 잠깐 골퍼(피니시)를 보여 주고,
    // 그다음 골퍼와 공을 함께 담다가, 멀어지면 공을 따라가며 높이에 맞춰 줌. 공은 항상 화면 안
    function camera(dt) {
      const sh = S.shot, kk = k0(), fly = !!(sh && sh.launched && !reduce);
      let tx = camIdleX(), tk = kk, keep = 0, pin = false, rate = fly ? 7 : 9;
      if (fly) {
        const st = sh.st || { s: 0, z: 0 };
        if (sh.fl.putt) { const lo = gS - 0.6, hi = Math.max(sh.fl.sF, S.pin && Math.abs(S.pin.lat) < 4 ? S.pin.s : 0, 0.5) + 0.8; tk = Math.min(kk, W * 0.86 / (hi - lo)); tx = (lo + hi) / 2; }
        else if (sh.ft > 150) {
          const za = surfZ(st.s) + zExag(Math.max(0, st.z)), kY = (Y0() - H * 0.18) / (za + 1.2), kB = W * 0.84 / (st.s + 3.6 - gS);
          if (kB > W / 80 && !sh.over && !sh.follow) { // 골퍼를 왼쪽에 둔 채 뒤로 빠지며 공을 담음 (0.25초 동안 정확히 맞춰 감)
            const e = sstep(clamp((sh.ft - 150) / 250, 0, 1)); tk = Math.exp(lerp(Math.log(kk), Math.log(Math.min(kk, kB, kY)), e)); rate = 0;
            if (sh.fr0 == null) sh.fr0 = (W * 0.5 + (gS - S.cam.x) * S.cam.k) / W; pin = lerp(sh.fr0, 0.11, e); // 골퍼의 화면 위치(비율)
          }
          else { tk = clamp(Math.min(kk * 0.55, kY), 0.8, kk); tx = st.s + W * 0.13 / tk; sh.follow = sh.follow || performance.now(); keep = clamp((performance.now() - sh.follow) / 600, 0.15, 1); }
        }
      }
      S.cam.k = rate ? Math.exp(lerp(Math.log(S.cam.k), Math.log(tk), 1 - Math.exp(-dt * rate))) : tk;
      if (pin !== false) S.cam.x = gS - (pin - 0.5) * W / S.cam.k; else S.cam.x = lerp(S.cam.x, tx, 1 - Math.exp(-dt * (fly ? 7 : 9)));
      if (keep > 0 && S.ball.vis) { // 공이 화면 밖으로 나가지 않게 (천천히 걸리도록)
        const za = surfZ(S.ball.s) + zExag(S.ball.z), kmax = (Y0() - H * 0.1) / Math.max(0.3, za); if (S.cam.k > kmax) S.cam.k = lerp(S.cam.k, kmax, keep);
        const X = W * 0.5 + (S.ball.s - S.cam.x) * S.cam.k; if (X > W * 0.88) S.cam.x += (X - W * 0.88) / S.cam.k * keep; if (X < W * 0.08) S.cam.x -= (W * 0.08 - X) / S.cam.k * keep;
      }
    }
    function swingStep(now, dt) {
      const sh = S.shot, t = Math.max(0, now - sh.t0);
      S.pose = poseAt(sh.dk.keys, t < sh.dk.ti ? sh.dk.ti * Math.pow(t / sh.dk.ti, 1.6) : t);
      if (!sh.launched && t >= sh.dk.ti) launch(now);
      if (!sh.launched) return;
      sh.ft += dt * 1000 * sh.speed;
      const ft = sh.ft, st = sh.fl.at(Math.min(ft, sh.fl.T)); sh.st = st;
      S.ball.s = st.s; S.ball.z = st.z + (st.phase === 'fly' && ft < 100 ? sh.z0 * (1 - ft / 100) : 0);
      if (st.phase === 'fly') S.tracer.push([st.s, surfZ(st.s) + zExag(S.ball.z)]);
      if (ft > 160) { sh.armDone = true; if (S.arc.length) S.arc.shift(); }
      for (const ev of sh.fl.events) if (!ev.done && ft >= ev.t) { ev.done = true; onEvent(ev, st); }
      if (sh.onFrame) sh.onFrame(st, ft);
      if (ft >= sh.fl.T) sh.over = true;
      if (ft >= sh.fl.T + sh.hold && !sh.finished) { sh.finished = true; if (sh.onDone) sh.onDone(); }
    }
    function launch(now) {
      const sh = S.shot; sh.launched = true; sh.ft = 0; sh.z0 = S.ball.z; S.squash = 1; S.flash = kind === 'putter' ? null : { t0: now, q: sh.q, z: S.ball.z + surfZ(0) }; S.trA = 1; S.tracer = [[0, surfZ(0) + S.ball.z]];
      S.shake = kind === 'driver' ? 4 * (0.6 + 0.4 * sh.q) : kind === 'putter' ? 0 : 2.6 * (0.6 + 0.4 * sh.q); S.shakeT = now;
      Sfx.impact(kind, sh.q, sh.p, S.lie);
      if (kind !== 'putter') {
        if (S.teeOn) { S.teeOn = false; burst('tee', 0.02, 0.01, 1, { life: 1100 }); burst('dust', 0.02, 0, 3, { col: 'rgba(160,190,120,.5)' }); }
        else if (S.lie === 'bunker') { burst('sand', 0.05, surfZ(0), 60, { life: 1100, big: 1 }); burst('dust', 0.1, surfZ(0) + 0.05, 12, { col: 'rgba(236,220,176,.75)', life: 900 }); }
        else if (S.lie === 'rough') { burst('blade', 0.05, 0.02, 14); burst('chunk', 0.05, 0.01, 4); }
        else if (S.lie !== 'green') { burst('chunk', 0.06, 0.01, 12); burst('blade', 0.05, 0.02, 6); }
        if (sh.q > 0.97) pop('정타!', 'good', 950); else if (sh.miss > 0.6) pop('빗맞음', 'bad', 950);
      }
      if (sh.onImpact) sh.onImpact();
    }
    function onEvent(ev, st) {
      const s = st.s, sh = S.shot;
      if (ev.type === 'land' || ev.type === 'bounce') {
        Sfx.land(ev.surf, ev.k);
        if (ev.surf === 'water') { S.ball.vis = false; burst('drop', s, surfZ(s), 48, { life: 1300 }); ring(s, 900, 1.6, [230, 246, 255]); ring(s, 1300, 2.6, [230, 246, 255]); ring(s, 1700, 3.4, [230, 246, 255]); }
        else if (ev.surf === 'bunker') { burst('sand', s, surfZ(s), 24, { dir: 1, life: 800 }); burst('dust', s, surfZ(s) + 0.05, 5, { col: 'rgba(230,214,170,.6)' }); S.ball.sink = 0.35; }
        else if (ev.surf === 'rough' || ev.surf === 'ob') burst('blade', s, 0.01, Math.round(9 * ev.k) + 2);
        else { burst('dust', s, 0.02, Math.round(6 * ev.k) + 1, { col: ev.surf === 'green' ? 'rgba(205,238,175,.6)' : 'rgba(205,190,140,.55)' }); if (ev.k > 0.5) ring(s, 600, 0.7); }
      }
      if (ev.type === 'roll') Sfx.roll(ev.dur / 1000 / sh.speed, ev.surf);
      if (ev.type === 'cup') { Sfx.cup(); S.ball.sinkT = performance.now(); ring(s, 800, 0.5, [216, 255, 90]); pop('땡그랑!', 'good', 1100); burst('conf', s, 0.1, 18); }
      if (ev.type === 'stop' && sh.label) pop(sh.label.text, 'info', sh.hold + 400, sh.label.sub);
      if (sh.onEvent) sh.onEvent(ev, st);
    }
    kick();

    return {
      setPhase(ph, p = 0) { if (S.phase === 'swing') return; S.phase = ph; S.p = p; if (ph === 'back' || ph === 'hold') Sfx.unlock(); kick(); },
      // 스윙 시작: 임팩트 때 공이 날아가고, 시간표(fl)대로 착지·굴러감. onFrame으로 지도도 같이 움직임
      swing(o2) {
        if (o2.strip) S.strip = o2.strip;
        if (o2.pin) S.pin = o2.pin;
        const from = S.phase === 'idle' ? P.addr : backPose(P, kind, S.p), dk = downKeys(P, kind, from, o2.p);
        S.shot = Object.assign({ t0: performance.now(), dk, launched: false, hold: 700, speed: 1, ft: 0 }, o2); S.phase = 'swing'; S.arc = [];
        if (kind !== 'putter') Sfx.swing(o2.p, dk.ti / 1000);
        if (reduce) { // 움직임 줄이기: 바로 결과
          S.pose = poseAt(dk.keys, dk.end); S.shot.launched = true; S.ball.vis = false; S.shot.over = true;
          Sfx.impact(kind, o2.q, o2.p, S.lie);
          if (o2.onImpact) o2.onImpact();
          if (o2.onFrame) o2.onFrame(o2.fl.at(o2.fl.T), o2.fl.T);
          setTimeout(() => { if (alive && o2.onDone) o2.onDone(); }, 300);
        }
        kick();
      },
      fast() { if (S.shot && S.shot.launched) S.shot.speed = 4; },
      destroy() { alive = false; if (raf) cancelAnimationFrame(raf); raf = 0; },
      get busy() { return S.phase === 'swing'; }
    };
  }

  /* ================================================================
     작은 그림(투어 홈·홀 결과): 배경 + 골퍼 한 자세
     ================================================================ */
  function paintThumb(cv, pose = 'addr', lieK = 'fairway', kind = 'iron') {
    const r = cv.getBoundingClientRect(), d = Math.min(3, window.devicePixelRatio || 1), W = r.width || 92, H = r.height || 92;
    cv.width = Math.round(W * d); cv.height = Math.round(H * d);
    const c = cv.getContext('2d'); c.scale(d, d);
    const y0 = H * 0.86, g = c.createLinearGradient(0, 0, 0, y0); g.addColorStop(0, '#2f67a8'); g.addColorStop(0.6, '#8cc0e2'); g.addColorStop(1, '#d8eef4'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    const sg = c.createRadialGradient(W * 0.84, H * 0.18, 1, W * 0.84, H * 0.18, H * 0.42); sg.addColorStop(0, 'rgba(255,250,225,1)'); sg.addColorStop(0.15, 'rgba(255,242,195,.65)'); sg.addColorStop(1, 'rgba(255,240,190,0)'); c.fillStyle = sg; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,255,255,.75)'; c.beginPath(); c.ellipse(W * 0.2, H * 0.17, W * 0.12, H * 0.035, 0, 0, 7); c.ellipse(W * 0.27, H * 0.14, W * 0.07, H * 0.04, 0, 0, 7); c.fill();
    c.fillStyle = '#4f93c4'; c.fillRect(0, y0 - H * 0.31, W, H * 0.075);
    c.fillStyle = '#5f9459'; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 4) c.lineTo(x, y0 - H * 0.15 - Math.sin(x / 13) * 3 - 3); c.lineTo(W, H); c.fill();
    const col = GROUND[lieK] || GROUND.fairway, gg = c.createLinearGradient(0, y0, 0, H); gg.addColorStop(0, col[0]); gg.addColorStop(1, col[1]); c.fillStyle = gg; c.fillRect(0, y0, W, H - y0);
    const P = posesFor(kind), p = P[pose] || P.addr, tall = pose === 'cheer' ? 212 : 182, sc = (y0 - H * 0.05) / tall;
    drawGolfer(c, p, P.kind, W * 0.5 - (pose === 'fin' ? 10 : 2) * sc, y0, sc);
    if (pose === 'addr') { const b = P.ball; c.fillStyle = '#fff'; c.beginPath(); c.arc(W * 0.5 + (b[0] - 2) * sc, y0 + b[1] * sc, Math.max(1.6, BALL_R * sc), 0, 7); c.fill(); }
  }

  return { Sfx, createStage, paintThumb, buildFlight, buildStrip, posesFor, backPose, drawGolfer, poseAt, downKeys };
})();

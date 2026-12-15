// 바로 투어 그림·소리: 캔버스로 그린 골퍼·스윙·공 비행 장면과 코드로 만든 효과음
// 그림·소리 파일 없이 모두 코드로 그린다(용량이 거의 늘지 않음). golf.js가 사용한다.
// v6: 배경은 손그림 애니메이션 영화풍. 18홀이 여섯 가지 풍경(링크스·솔숲·마을·모래 언덕·흰 절벽·등대)과 여덟 가지 하늘을 돈다.
//     미리 그려 둔 층을 붙이기만 해서 가볍다. 치는 땅은 비스듬히 내려다본 평면: 페어웨이·그린·벙커·연못이 그 위에 누워 있다.
//     골퍼는 갈색 선 + 셀 채색의 남·여 캐릭터(표정·포니테일·옷자락), 임팩트 프레임·잔상·셀풍 먼지와 물보라.
//     위에서 본 홀 지도(paintMap)도 같은 분위기·같은 색으로 그린 손그림: 바다와 모래사장, 숲과 밭, 이웃 홀, 깎은 줄무늬의 페어웨이, 벙커·연못·그린.
//     결과·소개 화면의 넓은 그림(paintScene)은 그 홀의 풍경 앞에 골퍼를 크게 세운 컷 장면, 작은 아이콘(paintIcon)은 같은 선과 색의 클럽·코인·공·깃발·우승컵.
window.GolfArt = (() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = t => t * t * (3 - 2 * t);
  // 시험용 스위치(하나): GolfArt.dev = { log: true } 이면 삼킨 오류를 콘솔에 보여 주고, GolfArt.dev.perf = {} 를 두면 스테이지 그리기 시간을 거기에 적는다(n · ms · max, flush: true면 그린 것을 바로 밀어낸다).
  // 평소에는 null이라 아무 일도 하지 않는다. window에는 아무것도 두지 않는다
  let dev = null;
  const dbg = e => { if (dev && dev.log) console.error(e); };
  // 캔버스 비트맵 크기 = CSS 크기 × 화면 배율. 한 변 4096 · 넓이 400만 점을 넘으면 배율을 낮춘다(투어의 가장 큰 그림이 240만 점 — 아이폰의 캔버스 한도는 1,670만 점)
  const MAXSIDE = 4096, MAXAREA = 4e6;
  const capRatio = (W, H, d) => { const w = Math.max(1, +W || 0), h = Math.max(1, +H || 0); return Math.min(d, MAXSIDE / w, MAXSIDE / h, Math.sqrt(MAXAREA / (w * h))); };
  // 비트맵 크기를 바꾼다(r = 바꾸기 전에 잰 배치 크기). 바꾸자 배치 크기가 따라 변했다면 CSS가 크기를 정해 주지 않는 것이다(golf.css를 못 받았을 때: 캔버스의 배치 크기 = 비트맵 크기).
  // 그대로 두면 '배치 크기 × 배율'로 다시 잡을 때마다 커져 몇 프레임 만에 수억 점이 되고 화면이 멈춘다. 그래서 그때는 바꾸기 전 크기로 못 박는다 — 비트맵 크기가 다시는 제 크기에서 나오지 않게
  function setBitmap(cv, bw, bh, r) {
    if (cv.width === bw && cv.height === bh) return;
    cv.width = bw; cv.height = bh;
    try { const q = cv.getBoundingClientRect(); if (cv.style && r && (Math.abs(q.width - r.width) > 1 || Math.abs(q.height - r.height) > 1)) { cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px'; } } catch (e) { dbg(e); }
  }
  // 옛 iOS 사파리(16 미만)에는 roundRect가 없음(캔버스에도, 아이콘이 쓰는 Path2D에도)
  for (const C of [window.CanvasRenderingContext2D, window.Path2D]) if (C && !C.prototype.roundRect) {
    C.prototype.roundRect = function (x, y, w, h, r) {
      r = Math.max(0, Math.min(+r || 0, Math.abs(w) / 2, Math.abs(h) / 2));
      this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath();
    };
  }

  /* ================================================================
     소리: 웹 오디오로 합성 (스윙·임팩트·착지·굴러감·홀컵·박수·파도)
     ================================================================ */
  const Sfx = (() => {
    const AC = window.AudioContext || window.webkitAudioContext;
    let ctx = null, out = null, nb = null, on = true, amb = null, relT = 0, busy = 0;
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
    // 화면이 가려져 있는 동안에는 오디오를 만들지도 깨우지도 않는다: 가려지면 바로 놓는데(아래 visibilitychange), 그 뒤에 끝난 샷(타이머로 마무리된다)이 파도 소리를 켜며 새로 만들면 돌아올 때까지 켜진 채 남는다.
    // 돌아온 뒤 화면을 누르면 다시 켜진다(golf.js의 wake)
    const shown = () => typeof document === 'undefined' || !document.hidden;
    const ok = () => on && shown() && init();
    // 오디오 놓기(컨텍스트를 닫는다): 운동 화면이 끝나면 그러듯, 다른 앱의 음악이 원래 볼륨으로 돌아가게. 다음 소리를 낼 때(화면을 누를 때) init()이 새로 만든다.
    // 투어를 닫을 때 · 화면이 가려질 때는 바로, 그 밖에는 소리가 다 난 뒤에: 파도 소리(amb)가 나는 동안은 두고, 파도를 끄면 잦아드는 1.5초 뒤, 한 번 나는 소리(차임 · 박수)는 5초 뒤
    function release() {
      clearTimeout(relT); relT = 0; busy = 0;
      if (amb) { clearInterval(amb.bird); amb = null; }
      const c = ctx; ctx = out = nb = null;
      if (c) try { const p = c.close(); if (p && p.catch) p.catch(() => {}); } catch (e) { dbg(e); }
    }
    const later = () => { clearTimeout(relT); relT = setTimeout(() => { relT = 0; if (!amb) release(); }, Math.max(1500, busy - Date.now())); };
    if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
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
    const safe = fn => (...a) => { try { if (ok()) { fn(...a); busy = Date.now() + 5000; if (!amb) later(); } } catch (e) { dbg(e); } };
    const api = {
      set(v) { on = !!v; if (!on) api.ambient(false); },
      get on() { return on; },
      unlock() { if (ok() && !amb) later(); },
      release,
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
          if (!v) { if (amb) { const t = ctx.currentTime; amb.g.gain.cancelScheduledValues(t); amb.g.gain.setTargetAtTime(0.0001, t, 0.25); amb.lg.gain.setTargetAtTime(0, t, 0.25); amb.src.stop(t + 1.2); amb.lfo.stop(t + 1.2); clearInterval(amb.bird); amb = null; } if (ctx) later(); return; }
          if (amb || !ok()) return;
          const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
          src.buffer = nb; src.loop = true; f.type = 'lowpass'; f.frequency.value = 500;
          g.gain.value = 0.0001; g.gain.setTargetAtTime(0.018, ctx.currentTime, 1.5);
          lfo.frequency.value = 0.09; lg.gain.value = 0.01; lfo.connect(lg); lg.connect(g.gain); lfo.start();
          src.connect(f); f.connect(g); g.connect(out); src.start();
          const bird = setInterval(() => { if (!on || !ctx || ctx.state !== 'running' || Math.random() < 0.55) return; const b = 2500 + Math.random() * 900; tone({ f0: b, f1: b * 1.25, dur: 0.07, gain: 0.01 }); tone({ t: 0.1, f0: b * 1.1, f1: b * 0.88, dur: 0.08, gain: 0.008 }); }, 5500);
          amb = { src, g, lg, lfo, bird }; clearTimeout(relT); relT = 0;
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
     smile 1 = 활짝 웃음, -1 = 아쉬움. 아래 표는 뼈대이고, posesFor가 성별에 맞는 몸 비례로 다듬어 돌려준다
     ================================================================ */
  const B = { // 어드레스부터 임팩트까지는 무릎을 굽히고 상체를 숙인 높이를 지키고, 피니시에서 몸을 일으킨다
    addr: { H: [3, -139.5], NK: [1.5, -126], SL: [19, -120], SR: [-18, -116.5], EL: [14, -98], ER: [-5, -96], G: [9, -76], HL: [12, -84], HR: [-12, -84], KL: [17.5, -45], KR: [-17.5, -45], AL: [22, -5], AR: [-22, -5], CH: [0, 0], down: 1 },
    take: { H: [2, -139.5], NK: [0.5, -126], SL: [12, -119.5], SR: [-19, -120.5], EL: [-6, -107], ER: [-24, -105], G: [-26, -92], HL: [11, -84], HR: [-13, -84], KL: [16, -45], KR: [-17.5, -45], AL: [22, -5], AR: [-22, -5], CH: [-110, -96], down: 1 },
    half: { H: [1, -139.5], NK: [0, -126], SL: [6, -118], SR: [-18, -124], EL: [-17, -120], ER: [-31, -110], G: [-40, -120], HL: [10, -84], HR: [-14, -84], KL: [14, -45.5], KR: [-18, -45], AL: [22, -5], AR: [-22, -5], CH: [-36, -204], back: 0.3, down: 1 },
    top: { H: [0, -139.5], NK: [-0.5, -126], SL: [3, -117], SR: [-16, -125], EL: [-14, -136], ER: [-33, -131], G: [-27, -154], HL: [9, -84], HR: [-14, -84], KL: [13, -46], KR: [-18, -45], AL: [22, -5], AR: [-22, -5], CH: [58, -150], back: 1, down: 1 },
    down: { H: [0, -139.5], NK: [0, -126], SL: [11, -120], SR: [-17, -122], EL: [-5, -111], ER: [-21, -104], G: [-23, -100], HL: [15, -84.5], HR: [-9, -84], KL: [19.5, -46], KR: [-13, -46], AL: [22, -5], AR: [-22, -5], CH: [-58, -174], back: 0.4, down: 1 },
    imp: { H: [1, -140], NK: [1.5, -126.5], SL: [21, -123.5], SR: [-14, -114], EL: [19.5, -99], ER: [0, -94], G: [13, -76], HL: [18.5, -85], HR: [-5, -85], KL: [21.5, -46], KR: [-6.5, -45], AL: [22, -5], AR: [-20, -9.5], CH: [0, 0], down: 1 },
    rel: { H: [5, -142], NK: [4, -128], SL: [22, -127], SR: [-7, -120], EL: [32, -108], ER: [18, -101], G: [37, -97], HL: [18, -86], HR: [-2, -85.5], KL: [21, -47], KR: [-4, -46], AL: [22, -5], AR: [-17, -11], CH: [121, -105], turn: 0.25, down: 0.6 },
    fin: { H: [10, -149], NK: [8, -135], SL: [15, -131], SR: [2, -128], EL: [39, -149], ER: [26, -142], G: [32, -169], HL: [18, -89], HR: [4, -87], KL: [22, -48], KR: [3, -43], AL: [22, -5], AR: [-8, -12], CH: [-52, -148], turn: 0.85, back: 1, down: 0 },
    cheer: { H: [1, -150], NK: [1, -136], SL: [18, -134], SR: [-17, -134], EL: [31, -162], ER: [-30, -162], G: [25, -191], HT: [-24, -191], HL: [12, -89], HR: [-12, -89], KL: [14, -47], KR: [-14, -47], AL: [20, -5], AR: [-20, -5], CH: [-64, -193], smile: 1, down: 0 },
    // 아쉬움: 고개를 떨구고 한 손은 모자에, 클럽은 땅에 끌린다(작게 봐도 어드레스와 다른 윤곽)
    sad: { H: [5, -133.5], NK: [1.5, -122.5], SL: [17, -115.5], SR: [-16.5, -117], EL: [23, -92], ER: [-29, -124], G: [26, -70], HT: [-5, -151], HL: [12, -86], HR: [-12, -86], KL: [15.5, -46], KR: [-15.5, -46], AL: [21, -5], AR: [-21, -5], CH: [64, -2], smile: -1, down: 1 }
  };
  const PB = { // 퍼팅: 어깨로 시계추
    addr: { H: [1, -138], NK: [1, -125], SL: [17, -118.5], SR: [-17, -117.5], EL: [10, -97], ER: [-9, -97], G: [2, -77], HL: [11, -85], HR: [-11, -85], KL: [14, -45.5], KR: [-14, -45.5], AL: [16, -5], AR: [-16, -5], CH: [0, 0], down: 1 },
    back: { H: [1, -138], NK: [1, -125], SL: [17, -116.5], SR: [-17, -119.5], EL: [2, -98], ER: [-16, -97], G: [-7, -77], HL: [11, -85], HR: [-11, -85], KL: [14, -45.5], KR: [-14, -45.5], AL: [16, -5], AR: [-16, -5], CH: [-26, -5], down: 1 },
    thru: { H: [1, -138], NK: [1, -125], SL: [17, -119.5], SR: [-17, -116.5], EL: [18, -97], ER: [-1, -97], G: [10, -77], HL: [11, -85], HR: [-11, -85], KL: [14, -45.5], KR: [-14, -45.5], AL: [16, -5], AR: [-16, -5], CH: [34, -5], down: 1 }
  };
  // 공(중심, 그린 반지름 3.6 = 실제의 1.7배)과 어드레스 때 샤프트 끝 위치
  // 정면에서 보면 공은 발끝보다 카메라 쪽에 있으므로, 골퍼는 공이 지나는 줄보다 LANE만큼 뒤(화면 위)에 선다.
  // 드라이버 공은 왼발 뒤꿈치 안쪽: 흰 공이 흰 신발에 겹치지 않고 사이로 잔디가 보인다
  const BALL = { driver: [19, -6.6], iron: [11, -3.6], approach: [8, -3.6], putter: [5, -3.6] };
  const BALL_R = 3.6, TEE = { driver: 0.03 }, LANE = 11;
  const HEADAT = { driver: b => [b[0] - 9.6, b[1] - 3 + LANE], iron: b => [b[0] - 6, -7.2 + LANE], approach: b => [b[0] - 6, -7.2 + LANE], putter: b => [b[0] - 6, -4.5 + LANE] };
  const SHAFT = { driver: 1.22, iron: 1, approach: 0.93, putter: 1 };
  const STANCE = { driver: 4, iron: 0, approach: -3, putter: 0 };
  const PTS = ['H', 'NK', 'SL', 'SR', 'EL', 'ER', 'G', 'HL', 'HR', 'KL', 'KR', 'AL', 'AR', 'CH'], SCAL = ['turn', 'back', 'smile', 'down'];
  const norm = p => { const o = {}; for (const k of PTS) o[k] = p[k].slice(); for (const k of SCAL) o[k] = p[k] || 0; if (p.HT) o.HT = p.HT.slice(); return o; };
  // 몸 비례 맞춤: 머리가 큰 6등신에 맞춰 목은 조금 길게, 어깨·골반은 조금 좁게. 여자는 키가 4.5% 작고 어깨가 더 좁다
  const FIT = { m: { s: 1, sh: 0.9, hip: 0.9 }, f: { s: 0.955, sh: 0.76, hip: 0.94 } };
  // 클럽마다 공 위치·샤프트 길이·스탠스를, 성별('m'|'f')마다 몸 비례를 반영한 자세 묶음
  function posesFor(kind, gender, ex) { // ex = 덧붙일 자세 표(결과 장면의 자세)
    if (!BALL[kind]) kind = 'iron';
    const ball = BALL[kind], fac = SHAFT[kind], w = STANCE[kind], F = FIT[gender === 'f' ? 'f' : 'm'], src = kind === 'putter' || ex ? Object.assign({}, B, kind === 'putter' ? PB : null, ex) : B, out = { ball, kind };
    for (const name in src) {
      const p = norm(src[name]), g0 = p.G, c0 = p.CH, nk = p.NK[0];
      for (const [k, s] of [['AL', 1], ['KL', 0.7], ['HL', 0.25], ['AR', -1], ['KR', -0.7], ['HR', -0.25]]) p[k][0] += s * w;
      const hc = (p.HL[0] + p.HR[0]) / 2, fit = (k, x0, f) => { p[k] = [(x0 + (p[k][0] - x0) * f) * F.s, p[k][1] * F.s]; };
      p.H = [p.NK[0] + (p.H[0] - p.NK[0]) * 1.2, p.NK[1] + (p.H[1] - p.NK[1]) * 1.2];
      for (const k of PTS) if (k !== 'CH') fit(k, k === 'SL' || k === 'SR' ? nk : hc, k === 'SL' || k === 'SR' ? F.sh : k === 'HL' || k === 'HR' ? F.hip : 1);
      if (p.HT) p.HT = [p.HT[0] * F.s, p.HT[1] * F.s];
      // 클럽: 어드레스·임팩트에서는 헤드가 공 뒤에 놓이고, 그 밖에는 손에서 뻗은 길이(샤프트·키에 비례)를 지킨다
      const cf = F.s * (fac !== 1 && !['cheer', 'sad', 'back', 'thru'].includes(name) ? fac : 1);
      p.CH = name === 'addr' || name === 'imp' ? HEADAT[kind](ball) : [p.G[0] + (c0[0] - g0[0]) * cf, p.G[1] + (c0[1] - g0[1]) * cf + (name === 'back' || name === 'thru' ? LANE : 0)];
      out[name] = p;
    }
    return out;
  }
  // 캣멀-롬 보간으로 여러 자세를 부드럽게 잇기 (항상 새 객체를 돌려줌)
  const crv = (a, b, c, d, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3); };
  // 키 사이 시간이 고르지 않아도(임팩트 뒤 70ms, 그다음 180ms…) 키를 지날 때 빠르기가 툭 끊기지 않게,
  // 기울기를 '시간당 변화'로 맞춘 3차 곡선을 쓴다. 간격이 고르면 캣멀-롬과 똑같다
  function poseAt(keys, t) {
    const n = keys.length;
    if (!(t > keys[0].t)) return norm(keys[0].p);
    if (t >= keys[n - 1].t) return norm(keys[n - 1].p);
    let i = 0; while (i < n - 2 && t > keys[i + 1].t) i++;
    const K0 = keys[i - 1], K1 = keys[i], K2 = keys[i + 1], K3 = keys[i + 2], d1 = (K2.t - K1.t) || 1, d0 = K0 ? (K1.t - K0.t) || 1 : 0, d2 = K3 ? (K3.t - K2.t) || 1 : 0;
    const u = clamp((t - K1.t) / d1, 0, 1), u2 = u * u, u3 = u2 * u, h1 = 2 * u3 - 3 * u2 + 1, h2 = u3 - 2 * u2 + u, h3 = 3 * u2 - 2 * u3, h4 = u3 - u2, o = {};
    // 방향이 바뀌는 키(예비 동작의 끝, 지나쳤다 돌아오는 피니시)에서는 기울기 0: 거기서 딱 멈췄다가 돌아온다
    const f = (a, b, c, d) => { const v = c - b; let m1 = v * 0.5, m2 = v * 0.5; if (K0) m1 = (b - a) * v <= 0 ? 0 : ((b - a) / d0 * d1 + v / d1 * d0) / (d0 + d1) * d1; if (K3) m2 = (d - c) * v <= 0 ? 0 : (v / d1 * d2 + (d - c) / d2 * d1) / (d1 + d2) * d1; return h1 * b + h2 * m1 + h3 * c + h4 * m2; };
    for (const k of PTS) { const a = K0 ? K0.p[k] : K1.p[k], b = K1.p[k], c = K2.p[k], d = K3 ? K3.p[k] : K2.p[k]; o[k] = [f(a[0], b[0], c[0], d[0]), f(a[1], b[1], c[1], d[1])]; }
    if (K1.a != null && K2.a != null) { // 클럽: 손을 중심으로 한 각도·길이로 이음 → 헤드가 둥근 길을 끊김 없는 빠르기로 지난다
      const a = f(K0 ? K0.a : K1.a, K1.a, K2.a, K3 ? K3.a : K2.a), L = f(K0 ? K0.L : K1.L, K1.L, K2.L, K3 ? K3.L : K2.L); o.CH = [o.G[0] + Math.cos(a) * L, o.G[1] + Math.sin(a) * L];
    }
    for (const k of SCAL) o[k] = lerp(K1.p[k] || 0, K2.p[k] || 0, u);
    return o;
  }
  // 키마다 클럽 각도(a)·길이(L)를 적어 둔다. dir: -1 = 다운스윙 쪽(화면에서 반시계)으로만, 1 = 백스윙 쪽으로만, 0 = 가까운 쪽으로 돈다
  function arcs(keys, dir) {
    let prev = null;
    for (const k of keys) {
      const p = k.p, dx = p.CH[0] - p.G[0], dy = p.CH[1] - p.G[1]; let a = Math.atan2(dy, dx);
      if (prev != null) { const lo = dir < 0 ? prev - 5.23 : dir > 0 ? prev - 1.05 : prev - Math.PI; a += 6.2832 * Math.ceil((lo - a) / 6.2832); } // 조금(60°)은 되돌아가도 됨
      k.a = prev = a; k.L = Math.hypot(dx, dy);
    }
    return keys;
  }
  const mixP = (a, b, t, dir) => { const keys = [{ t: 0, p: a }, { t: 1, p: b }]; return poseAt(dir == null ? keys : arcs(keys, dir), t); };
  // 힘(0~1)만큼 백스윙
  function backPose(P, kind, p) {
    if (kind === 'putter') return mixP(P.addr, P.back, clamp(p, 0, 1), 1);
    return poseAt(arcs([{ t: 0, p: P.addr }, { t: 0.33, p: P.take }, { t: 0.64, p: P.half }, { t: 1, p: P.top }], 1), clamp(p, 0, 1));
  }
  // 두 자세를 넘겨서도 섞음(t > 1이면 b를 지나 더 감): 예비 동작과, 지나쳤다 돌아오는 마무리에 씀
  const exP = (a, b, t) => { const o = norm(b); for (const k of PTS) o[k] = [a[k][0] + (b[k][0] - a[k][0]) * t, a[k][1] + (b[k][1] - a[k][1]) * t]; return o; };
  // 다운스윙~피니시 시간표 (ms). 임팩트 시각 ti를 함께 돌려줌
  // 예비 동작(꼭대기에서 살짝 더 감기며 골반이 먼저 나감) → 임팩트 → 릴리스 → 피니시를 조금 지나쳤다가 제자리로
  function downKeys(P, kind, from, p) {
    if (kind === 'putter') { const ti = 170 + 120 * p, thru = mixP(P.addr, P.thru, clamp(p * 1.1, 0.25, 1), -1); return { keys: arcs([{ t: 0, p: from }, { t: ti, p: P.addr }, { t: ti + 260, p: exP(P.addr, thru, 1.07) }, { t: ti + 600, p: thru }], -1), ti, end: ti + 600 }; }
    const ti = ({ driver: 250, iron: 260, approach: 270 }[kind] || 260) * (0.55 + 0.45 * p), big = p > 0.55;
    const fin = mixP(P.rel, P.fin, clamp(p * 1.15, 0.2, 1), -1), rel = mixP(P.imp, P.rel, clamp(0.45 + p * 0.6, 0, 1), -1);
    const ant = exP(P.addr, from, big ? 1.05 : 1.03), over = exP(rel, fin, big ? 1.07 : 1.04);
    for (const k of ['HL', 'HR', 'KL']) ant[k][0] += big ? 1.6 : 0.8;
    const keys = big ? [{ t: 0, p: from }, { t: ti * 0.16, p: ant }, { t: ti * 0.6, p: P.down }, { t: ti, p: P.imp }, { t: ti + 70, p: rel }, { t: ti + 250, p: over }, { t: ti + 440, p: fin }]
      : [{ t: 0, p: from }, { t: ti * 0.2, p: ant }, { t: ti, p: P.imp }, { t: ti + 65, p: rel }, { t: ti + 230, p: over }, { t: ti + 410, p: fin }];
    return { keys: arcs(keys, -1), ti, end: keys[keys.length - 1].t };
  }

  /* ================================================================
     골퍼 그리기 (캔버스, 골퍼 단위 좌표에서) — 손그림 애니메이션풍
     짙은 갈색 선 + 셀 채색(기본색·그늘 한 톤·작은 하이라이트). 빛은 오른쪽 위에서
     남: 짧은 머리·캡·폴로·바지 / 여: 포니테일·바이저·폴로·스커트. 얼굴은 눈·눈썹·입으로 표정을 짓는다
     선은 '먹색으로 조금 크게 칠하고 그 위에 색을 덮는' 방식이라, 겹친 마디도 한 덩어리로 깔끔하게 둘러진다
     ================================================================ */
  const INK = '#352638', INK2 = '#2c1a23', LIME = '#cdf24a';
  // 색: [기본, 그늘, 하이라이트]
  const LOOK = {
    m: { skin: ['#ffe1c6', '#efb08f', '#fff3e2'], hair: ['#51352a', '#33211b', '#80573f'], top: ['#cdf24a', '#9cc62c', '#f1ffae'], trim: ['#ffffff', '#d6dbee'], bot: ['#3d4d80', '#29355f', '#6072ac'], hat: ['#37477f', '#242f5b', '#6072b4'], iris: ['#4b2f1f', '#94623a'], white: ['#ffffff', '#d3d9ee'], sole: ['#3b4058'] },
    f: { skin: ['#ffe6d1', '#f3b698', '#fff6ec'], hair: ['#93552f', '#693923', '#d99c62'], top: ['#ffffff', '#d3d9ee', '#ffffff'], trim: ['#cdf24a', '#9cc62c'], bot: ['#3d4d80', '#29355f', '#6072ac'], hat: ['#ffffff', '#d3d9ee', '#ffffff'], iris: ['#5a3422', '#b0703e'], white: ['#ffffff', '#d3d9ee'], sole: ['#3b4058'] }
  };
  // 몸 굵기(반지름): 팔 [어깨, 팔꿈치, 팔뚝, 손목], 소매 [어깨, 끝, 길이 비율], 다리 [골반, 무릎, 종아리, 발목]. 종아리·팔뚝은 도톰하고 무릎·발목·손목은 잘록하다
  const BODY = {
    m: { arm: [4.6, 3.6, 3.9, 2.9], slv: [6.3, 5.7, 0.5], leg: [8.2, 6, 6.5, 4.9], neck: 3.7, hand: 4.1, sh: 6, waist: 2.3 },
    f: { arm: [3.8, 2.9, 3.1, 2.3], slv: [5, 4.6, 0.34], leg: [6.9, 4.4, 4.9, 2.9], neck: 3.1, hand: 3.5, sh: 4.8, waist: 3.3 }
  };
  // 늦은 오후·노을 홀에서는 골퍼도 그 빛을 받는다 (M = 그 홀의 분위기): 바탕색은 햇빛 색 쪽으로(흰 옷일수록 많이),
  // 그늘은 장면의 푸른 보랏빛 쪽으로, 하이라이트는 해의 색으로. rim = 오른쪽 가장자리에 얹는 따뜻한 테두리 빛
  // 옷장·홈·샷·결과가 같은 원색을 사용한다. 색 번호 0은 원래 남·여 캐릭터의 색.
  const sceneName = () => window.SC?.scene || 'links';
  const lookKey = () => JSON.stringify(window.SC?.look || {});
  function wardrobe(base) {
    const sc = window.SC, look = sc?.look || {}, custom = { ...base };
    const tone = (id, dark = '#182446', light = '#ffffff', a = 0.3, b = 0.36) => {
      const color = sc?.lookPalette?.(id, look[id] || 0);
      return color ? [color, mixc(color, dark, a), mixc(color, light, b)] : null;
    };
    custom.skin = tone('skin', '#532637', '#ffffff', 0.25, 0.42) || base.skin;
    custom.hair = tone('hair', '#130f24', '#ffdaac', 0.30, 0.33) || base.hair;
    custom.top = tone('shirt') || base.top;
    custom.bot = tone('pants') || base.bot;
    custom.hat = tone('cap') || base.hat;
    custom.shoe = tone('shoes') || base.white;
    custom.club = tone('club');
    custom.ball = tone('ball') || ['#ffffff', '#c6cde6', '#ffffff'];
    return custom;
  }
  let lookCache = {}, oldLook;

  function lookFor(g, M) {
    const current = lookKey();
    if (current !== oldLook) { oldLook = current; lookCache = {}; }
    const id = g === 'f' ? 'f' : 'm', base = lookCache[id] || (lookCache[id] = wardrobe(LOOK[id]));
    if (!M || !M.wm) return base;
    const key = id + M.warm + M.wm; if (lookCache[key]) return lookCache[key];
    const o = {}, wm = M.wm, shc = mixc('#3a3d8c', M.haze, 0.3);
    for (const k in base) o[k] = base[k]?.map((v, i) => { const A = hx(v), white = (A[0] * 0.3 + A[1] * 0.59 + A[2] * 0.11) / 255 > 0.86, t = white ? Math.min(0.44, wm * 1.7) : wm * 1.05; return i === 1 ? mixc(mixc(v, M.warm, t * 0.45), shc, 0.08 + wm * 0.8) : i === 2 ? mixc(mixc(v, M.warm, t * 0.5), M.sunC, 0.45) : mixc(v, M.warm, t); });
    if (wm > 0.15) o.rim = rgba(mixc(M.sunC, '#ffffff', 0.15), 0.75);
    return (lookCache[key] = o);
  }
  const LIGHT = [0.62, -0.78];
  const nrm = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1; return [-dy / L, dx / L]; };
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
  const mid = (a, b, t = 0.5) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  // 굵기가 변하는 마디 하나를 지금 경로에 더한다(끝은 둥글게 또는 반듯하게). 도는 방향을 맞춰 두어 여러 마디를 겹쳐도 구멍이 안 생긴다
  function seg(c, a, b, ra, rb, capA = 1, capB = 1) {
    const n = nrm(a, b);
    c.moveTo(a[0] - n[0] * ra, a[1] - n[1] * ra); c.lineTo(b[0] - n[0] * rb, b[1] - n[1] * rb); c.lineTo(b[0] + n[0] * rb, b[1] + n[1] * rb); c.lineTo(a[0] + n[0] * ra, a[1] + n[1] * ra); c.closePath();
    if (capA) { c.moveTo(a[0] + ra, a[1]); c.arc(a[0], a[1], ra, 0, 6.2832); }
    if (capB) { c.moveTo(b[0] + rb, b[1]); c.arc(b[0], b[1], rb, 0, 6.2832); }
  }
  // 마디 여러 개를 한 덩어리로: 먹색으로 lw만큼 크게 칠한 뒤 색을 덮으면 바깥 선만 남는다. caps: 1 = 시작이 둥글게, 2 = 끝이 둥글게
  function tube(c, pts, rs, col, lw, caps = 3) {
    const n = pts.length - 1;
    for (let pass = lw ? 0 : 1; pass < 2; pass++) {
      const g = pass ? 0 : lw; c.fillStyle = pass ? col : INK; c.beginPath();
      for (let i = 0; i < n; i++) {
        let a = pts[i], b = pts[i + 1]; const ca = i > 0 || caps & 1, cb = i < n - 1 || caps & 2;
        if (g && (!ca || !cb)) { const m = nrm(a, b), d = [m[1], -m[0]]; if (!ca) a = add(a, d, -g); if (!cb) b = add(b, d, g); } // 반듯한 끝에도 선이 생기게
        seg(c, a, b, rs[i] + g, rs[i + 1] + g, ca, cb);
      }
      c.fill();
    }
  }
  // 마디의 그늘: 빛 반대쪽 가장자리를 따라 한 톤 어둡게 (k = 그늘이 끝나는 곳. 0이면 한가운데까지)
  // lit = 1이면 반대로 빛 받는 쪽 가장자리에 밝은 띠(하이라이트)
  function shadeSeg(c, a, b, ra, rb, col, k = 0.15, lit = 0) {
    const n = nrm(a, b), s = (n[0] * LIGHT[0] + n[1] * LIGHT[1] >= 0) === !lit ? -1 : 1, x = n[0] * s, y = n[1] * s;
    c.fillStyle = col; c.beginPath(); c.moveTo(a[0] + x * ra, a[1] + y * ra); c.lineTo(b[0] + x * rb, b[1] + y * rb); c.lineTo(b[0] + x * rb * k, b[1] + y * rb * k); c.lineTo(a[0] + x * ra * k, a[1] + y * ra * k); c.fill();
  }
  // 셀 채색 한 조각: 경로를 기본색으로 칠하고 → 그늘 모양(shade가 그리는 경로)을 한 톤 어둡게 덮고 → 선
  // 그늘은 바깥 선과 똑같은 곡선을 따라 그려 잘라 내기(clip) 없이 맞춘다(가볍다)
  function cel(c, P, base, dark, shade, lw) {
    c.fillStyle = base; c.fill(P);
    if (shade) { c.fillStyle = dark; c.beginPath(); shade(); c.fill(); }
    if (lw) { c.lineWidth = lw; c.stroke(P); }
  }
  const qAt = (a, k, b, t) => mid(mid(a, k, t), mid(k, b, t), t); // 2차 곡선 위의 점
  // 3차 곡선의 앞부분(0~s)을 지금 경로에 그리고 끝점을 돌려준다: 모자·정수리 왼쪽의 초승달 그늘에 씀
  function bezHead(c, p0, p1, p2, p3, s) {
    const q0 = mid(p0, p1, s), q1 = mid(p1, p2, s), q2 = mid(p2, p3, s), r0 = mid(q0, q1, s), r1 = mid(q1, q2, s), e = mid(r0, r1, s);
    c.moveTo(p0[0], p0[1]); c.bezierCurveTo(q0[0], q0[1], r0[0], r0[1], e[0], e[1]); return e;
  }
  const crescent = (c, p0, p1, p2, p3) => { const e = bezHead(c, p0, p1, p2, p3, 0.37); c.quadraticCurveTo(e[0] - 3.6, lerp(e[1], p0[1], 0.5), p0[0] + 5.6, p0[1]); };
  // 운동화: 흰 바탕에 라임 줄. dir = 발끝 방향, lift = 뒤꿈치가 들린 만큼
  function drawShoe(c, A, dir, lift, K, lw, lod) {
    c.save(); c.translate(A[0] + dir * 2.4, A[1] + 1.6); c.rotate(-dir * clamp(lift * 0.09, 0, 0.9)); if (dir < 0) c.scale(-1, 1);
    const P = new Path2D(); P.moveTo(-6.6, 3.9); P.lineTo(-6.6, -1); P.bezierCurveTo(-6.6, -4.6, -2.6, -5.2, 0, -4.2); P.bezierCurveTo(3.4, -3, 8.6, -2.4, 10.4, 0.8); P.quadraticCurveTo(11.2, 3.6, 9, 3.9); P.closePath();
    cel(c, P, (K.shoe || K.white)[0], (K.shoe || K.white)[1], lod > 1 ? () => { c.moveTo(-6.6, -1.8); c.quadraticCurveTo(-1.5, 2, 6.5, 2.4); c.lineTo(-6.6, 2.4); } : null, lw);
    c.fillStyle = K.sole[0]; c.beginPath(); c.moveTo(-6.6 - lw * 0.4, 2.2); c.lineTo(10.6, 2.2); c.quadraticCurveTo(11.4, 3.9, 9, 4.1); c.lineTo(-6.6 - lw * 0.4, 4.1); c.fill();
    if (lod > 1) { c.strokeStyle = LIME; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-3.6, 0.2); c.quadraticCurveTo(1.4, 1.5, 6.2, -1.2); c.stroke(); c.strokeStyle = INK; }
    c.restore();
  }
  // 클럽: 정면에서 보면 헤드는 토우 쪽 옆모습. 잘 보이게 1.5배로 그림
  function drawClub(c, p, kind, lw, club) {
    const dx = p.CH[0] - p.G[0], dy = p.CH[1] - p.G[1], L = Math.hypot(dx, dy) || 1, d = [dx / L, dy / L];
    const butt = add(p.G, d, -6.5), gripEnd = add(p.G, d, 15), ln = (a, b, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); };
    c.lineCap = 'round';
    ln(gripEnd, p.CH, 1.3 + lw * 1.2, INK); ln(gripEnd, p.CH, 1.3, club ? club[0] : kind === 'driver' ? '#5d6684' : '#eef1f7');
    if (kind === 'driver') ln(add(gripEnd, d, 4), add(gripEnd, d, 9), 1.3, LIME);
    ln(butt, gripEnd, 3.2 + lw * 1.4, INK); ln(butt, gripEnd, 3.2, '#3a3546');
    c.save(); c.translate(p.CH[0], p.CH[1]); c.rotate(Math.atan2(dy, dx) - Math.PI / 2); c.strokeStyle = INK; c.lineWidth = lw * 0.9;
    if (kind === 'driver') {
      c.fillStyle = '#2f3757'; c.beginPath(); c.ellipse(-2, 4, 8, 4.7, 0, 0, 6.2832); c.fill(); if (lw) c.stroke();
      c.fillStyle = club ? club[0] : '#5d6aa0'; c.beginPath(); c.ellipse(-0.6, 2.5, 5.2, 1.7, -0.12, 0, 6.2832); c.fill(); // 크라운의 빛
      c.fillStyle = '#191d30'; c.beginPath(); c.ellipse(5.5, 4.1, 0.9, 3.5, 0, 0, 6.2832); c.fill(); // 페이스
      c.strokeStyle = LIME; c.lineWidth = 1; c.beginPath(); c.ellipse(-2, 4, 6.2, 3.1, 0, 0.5, 2.6); c.stroke();
      c.fillStyle = '#242a44'; c.fillRect(-1.2, -1.5, 2.4, 2.6); // 호젤
    } else if (kind === 'putter') {
      c.fillStyle = club ? club[2] : '#d5dae6'; c.beginPath(); c.roundRect(-3.2, 0.6, 5.8, 3.9, 1.2); c.fill(); if (lw) c.stroke();
      c.fillStyle = '#9aa3bd'; c.fillRect(-3, 3.2, 5.4, 1.1); c.fillStyle = LIME; c.fillRect(-0.5, 1, 1, 2.2);
      c.fillStyle = '#5b627a'; c.fillRect(-0.7, -1.2, 1.4, 2);
    } else { // 아이언·어프로치: 쐐기 모양(로프트)
      const w = kind === 'approach' ? 3.5 : 2.7;
      c.fillStyle = club ? club[2] : '#f3f5fa'; c.beginPath(); c.moveTo(-1.2, -1); c.lineTo(1.2, -1); c.lineTo(w, 6.6); c.quadraticCurveTo(0, 7.7, -2.7, 6.4); c.closePath(); c.fill(); if (lw) c.stroke();
      c.fillStyle = '#a9b2cb'; c.beginPath(); c.moveTo(-1.2, -1); c.lineTo(-0.2, -1); c.lineTo(-0.9, 6.9); c.lineTo(-2.7, 6.4); c.fill();
    }
    c.restore(); c.strokeStyle = INK;
  }
  // 포니테일: 머리 뒤에서 내려오는 한 가닥. fx.pony = 흔들리는 마디 세 개(골퍼 좌표). 없으면 가만히 늘어진 모양
  const ponyAnchor = (p, tilt) => { const t = clamp(p.turn, 0, 1), x = -5.2 - t * 6.6, y = -11.4 - clamp(p.down, 0, 1), cs = Math.cos(tilt), sn = Math.sin(tilt); return [p.H[0] + x * cs - y * sn, p.H[1] + x * sn + y * cs]; };
  const PONY = [[-7.2, -0.6], [-12.6, 9], [-12.2, 21.5]]; // 묶은 곳에서 본 마디 위치(가만히 있을 때)
  const headTilt = p => clamp((p.H[0] - p.NK[0]) * 0.03, -0.22, 0.22);
  function drawPony(c, p, K, lw, lod, fx) {
    const A = ponyAnchor(p, headTilt(p)), q = fx.pony || PONY.map(v => add(A, v)), ctl = [A, A, q[0], q[1], q[2], q[2]], pts = [], rs = [], R = [2.3, 4.5, 3.9, 0.7];
    for (let i = 0; i <= 6; i++) { const u = i / 2, j = Math.min(2, u | 0), w = u - j; pts.push([crv(ctl[j][0], ctl[j + 1][0], ctl[j + 2][0], ctl[j + 3][0], w), crv(ctl[j][1], ctl[j + 1][1], ctl[j + 2][1], ctl[j + 3][1], w)]); rs.push(lerp(R[j], R[j + 1], sstep(w))); }
    tube(c, pts, rs, K.hair[0], lw);
    if (lod > 1) { // 아래쪽 그늘과 윤기 한 줄
      c.fillStyle = K.hair[1]; c.beginPath(); for (let i = 2; i < 6; i++) seg(c, add(pts[i], [-1.3, 0.9]), add(pts[i + 1], [-1, 0.7]), rs[i] * 0.52, rs[i + 1] * 0.52); c.fill();
      c.strokeStyle = K.hair[2]; c.lineWidth = 1.2; c.beginPath(); c.moveTo(pts[2][0] + 1.6, pts[2][1] - 1); c.quadraticCurveTo(pts[3][0] + 1.9, pts[3][1] - 0.4, pts[4][0] + 1.3, pts[4][1]); c.stroke(); c.strokeStyle = INK;
    }
    tube(c, [A, pts[1]], [2.7, 2.9], K.trim[0], lw); // 머리끈
  }
  // 머리: 뒤통수(머리카락) → 얼굴 → 눈·눈썹·코·입 → 옆머리 → 모자(남: 캡, 여: 바이저)
  // turn 1 = 목표(오른쪽)로 돌림, down 1 = 공을 내려다봄, smile 1 = 활짝 웃음 · -1 = 아쉬움. fx.blink = 눈 감은 정도, fx.gaze = 눈길
  function drawHead(c, p, K, f, lw, lod, fx) {
    const t = clamp(p.turn, 0, 1), dn = clamp(p.down, 0, 1), sm = p.smile || 0, happy = sm > 0.5, sad = sm < -0.5, wry = sad || fx.wry;
    const [sk, skD] = K.skin, [hr, hrD, hrL] = K.hair, [ht, htD, htL] = K.hat;
    c.save(); c.translate(p.H[0], p.H[1]); c.rotate(headTilt(p));
    const xl = lerp(-12.2, -6, t), xr = 12.2 - t * 1.3, cx = t * 4.2; // 얼굴의 왼쪽 끝(귀 자리)·오른쪽 끝·턱 끝
    c.fillStyle = hr; c.beginPath(); c.ellipse(-t * 0.8, -2, 12.8, 12.7, 0, 0, 6.2832); c.fill(); if (lw) { c.lineWidth = lw; c.stroke(); }
    if (t > 0.3 && !f && lod > 1) { c.beginPath(); for (let i = 0; i < 3; i++) { const a = 2.25 + i * 0.3, x = -t * 0.8 + Math.cos(a) * 12.4, y = -2 + Math.sin(a) * 12.4; c.moveTo(x + 1.6, y - 1.8); c.lineTo(x - 2.2, y + 3.2); c.lineTo(x + 2.6, y + 1.4); } c.fill(); c.stroke(); } // 뒷머리 끝이 삐죽
    // 얼굴
    const face = new Path2D(); face.moveTo(xl, -4); face.bezierCurveTo(xl - 0.3, 6.6, lerp(xl, cx, 0.42) - 1.8, 13.1, cx, 13.4); face.bezierCurveTo(lerp(xr, cx, 0.42) + 1.8, 13.1, xr + 0.3, 6.6, xr, -4); face.bezierCurveTo(xr, -17.6, xl, -17.6, xl, -4);
    if (lod > 1) {
      const light = c.createRadialGradient(cx + 4, 1, 1, cx, 2, 13);
      light.addColorStop(0, K.skin[2]); light.addColorStop(0.42, sk); light.addColorStop(1, skD);
      c.fillStyle = light;
    } else c.fillStyle = sk;
    c.fill(face);
    if (lod > 1) { c.fillStyle = skD; c.beginPath(); c.moveTo(xl, -4); c.bezierCurveTo(xl - 0.3, 6.6, lerp(xl, cx, 0.42) - 1.8, 13.1, cx, 13.4); c.bezierCurveTo(lerp(xl, cx, 0.5) - 0.6, 11.4, xl + 2.6, 6.4, xl + 1.9, -4); c.fill(); } // 왼쪽 뺨의 그늘
    if (lw) { c.lineWidth = lw; c.stroke(face); }
    // 귀
    c.fillStyle = sk; c.lineWidth = lw * 0.9;
    c.beginPath(); c.ellipse(xl - 0.9 - t * 1.2, 2.7, 2.2, 3.3, 0, 0, 6.2832); c.fill(); if (lw) c.stroke();
    if (t < 0.3) { c.beginPath(); c.ellipse(xr + 0.9, 2.7, 2.2 * (1 - t * 2), 3.3, 0, 0, 6.2832); c.fill(); if (lw) c.stroke(); }
    const EX = f ? 3.05 : 2.75, EY = f ? 3.4 : 2.7, ey = (f ? 2.6 : 2.3) + dn * 2.2, ef = fx.effort || 0, xe = [-5 + t * 5.4, 5 + t * 3.5], wf = [1 - t * 0.12, 1 - t * 0.5], ce = (f ? -5.6 : -5.2) + dn * 1.25; // ce = 모자 아랫단
    if (lod < 2) { // 작게 보일 땐 점 두 개
      c.fillStyle = INK2; for (let i = 0; i < 2; i++) { c.beginPath(); c.ellipse(xe[i], ey, 1.5 * wf[i], happy ? 0.9 : 2.2, 0, 0, 6.2832); c.fill(); }
    } else {
      const g = fx.gaze, lx = g ? g[0] : t * 0.7, ly = g ? g[1] : dn * 0.8, open = happy ? 0 : (sad ? 0.5 : 1 - 0.32 * dn) * (1 - (fx.blink || 0)), shut = 1 - clamp(open * 3, 0, 1); // shut: 감으면 속눈썹 선이 아래로 휜다
      for (let i = 0; i < 2; i++) {
        const x = xe[i], ex = EX * wf[i], side = i ? 1 : -1;
        if (happy) { c.strokeStyle = INK2; c.lineWidth = 1.35; c.beginPath(); c.moveTo(x - ex, ey + 1.3); c.quadraticCurveTo(x, ey - 3, x + ex, ey + 1.3); c.stroke(); continue; } // 웃는 눈
        const lid = lerp(ey + EY * 0.5, ey - EY, open);
        if (open > 0.08) {
          c.fillStyle = '#fffdf8'; c.beginPath(); c.ellipse(x, ey, ex, EY, 0, 0, 6.2832); c.fill();
          c.strokeStyle = 'rgba(150,84,60,.55)'; c.lineWidth = 0.55; c.beginPath(); c.ellipse(x, ey, ex, EY, 0, 0.5, 2.64); c.stroke();
          const ix = x + lx * wf[i], iy = ey + 0.3 + ly;
          c.fillStyle = K.iris[0]; c.beginPath(); c.ellipse(ix, iy, (f ? 2.3 : 1.85) * wf[i], Math.min(f ? 2.95 : 2.5, EY - 0.2), 0, 0, 6.2832); c.fill();
          c.fillStyle = K.iris[1]; c.beginPath(); c.ellipse(ix, iy + 1.25, (f ? 1.65 : 1.3) * wf[i], 1.2, 0, 0, 6.2832); c.fill();
          c.fillStyle = INK2; c.beginPath(); c.ellipse(ix, iy - 0.3, 1.1 * wf[i], 1.5, 0, 0, TAU); c.fill();
          c.fillStyle = sk; c.beginPath(); c.moveTo(x - ex - 0.9, ey - EY - 1.3); c.lineTo(x + ex + 0.9, ey - EY - 1.3); c.lineTo(x + ex + 0.9, lid + 1); c.quadraticCurveTo(x, lid - 1.1, x - ex - 0.9, lid + 1); c.fill(); // 눈꺼풀
          if (open > 0.45) { c.fillStyle = '#ffffff'; c.beginPath(); c.arc(ix + 0.85 * wf[i], Math.max(iy - 1.3, lid + 1.1), 0.8, 0, 6.2832); c.fill(); }
        }
        c.strokeStyle = INK2; c.lineWidth = f ? 1.45 : 1.25; c.beginPath(); c.moveTo(x - ex - 0.6, lid + 1 - shut * 0.9); c.quadraticCurveTo(x, lid - 1.1 + shut * 3.2, x + ex + 0.6, lid + 1 - shut * 0.9); // 속눈썹 선
        if (f) { c.moveTo(x + side * (ex + 0.5), lid + 0.9 - shut * 0.9); c.lineTo(x + side * (ex + 1.7), lid - 0.1 + shut * 0.6); }
        c.stroke();
      }
      // 눈썹: 평소(공을 볼 때도)에는 반듯하고 차분하게. 힘을 쓰는 순간(ef)에만 안쪽이 내려가고, 아쉬우면 안쪽이 올라간다. 여자는 가늘고 둥글게, 남자는 굵고 반듯하게
      const by = ey - EY - 1.7 - (happy ? 0.9 : 0) + dn * 0.5 + (wry ? 1.3 : 0); c.strokeStyle = hrD; c.lineWidth = f ? 0.95 : 1.6;
      for (let i = 0; i < 2; i++) { const x = xe[i], ex = EX * wf[i], side = i ? 1 : -1, iy = wry ? -1.9 : happy ? 0.3 : ef * 1.25, oy = wry ? 1.2 : happy ? 0.5 : f ? 0.4 : 0; c.beginPath(); c.moveTo(x - side * ex * 0.95, by + iy); c.quadraticCurveTo(x, by - (happy ? 1.5 : f ? 1.25 : 0.5) + (iy + oy) * 0.5, x + side * ex * 1.05, by + oy); c.stroke(); }
      // 볼
      c.fillStyle = `rgba(255,120,120,${(f ? 0.3 : 0.17) + (happy ? 0.1 : 0)})`; c.beginPath(); c.ellipse(xe[0] - 1.6 * wf[0], ey + EY + 1.5, 2.6 * wf[0], 1.4, 0, 0, 6.2832); c.ellipse(xe[1] + 1.4 * wf[1], ey + EY + 1.5, 2.6 * wf[1], 1.4, 0, 0, 6.2832); c.fill();
      // 코
      const nx = 0.4 + t * 4.6, ny = 6.9 + dn * 1.8; c.strokeStyle = 'rgba(160,92,70,.8)'; c.lineWidth = 0.8; c.beginPath();
      if (t < 0.4) { c.moveTo(nx, ny - 0.8); c.lineTo(nx + 0.6, ny + 0.5); } else { c.moveTo(nx - 0.8, ny - 1.8); c.lineTo(nx + 1.1, ny + 0.3); c.lineTo(nx - 0.2, ny + 0.7); } c.stroke();
    }
    // 입
    const mx = t * 4.5, my = 9.5 + dn * 1.5;
    if (happy) {
      c.fillStyle = '#9a3630'; c.beginPath(); c.moveTo(mx - 3.4, my - 1.5); c.quadraticCurveTo(mx, my - 0.6, mx + 3.4, my - 1.5); c.bezierCurveTo(mx + 3, my + 3.6, mx - 3, my + 3.6, mx - 3.4, my - 1.5); c.fill();
      if (lod > 1) { c.strokeStyle = INK; c.lineWidth = 0.8; c.stroke(); c.fillStyle = '#ff9d8e'; c.beginPath(); c.ellipse(mx, my + 1.6, 1.8, 0.9, 0, 0, 6.2832); c.fill(); }
    } else if (lod > 1) {
      const w = (2 + 0.7 * Math.max(0, sm)) * (1 - t * 0.2) * (1 - ef * 0.25), cv = sad ? -1.5 : (0.9 + sm) * (1 - dn * 0.55) * (1 - ef * 0.9); // 힘을 쓸 땐 입을 꾹 다문다
      c.strokeStyle = '#a2493a'; c.lineWidth = 0.95; c.beginPath(); c.moveTo(mx - w, my - cv * 0.4); c.quadraticCurveTo(mx, my + cv, mx + w, my - cv * 0.4); c.stroke();
    }
    c.strokeStyle = INK;
    // 모자 그늘이 이마에 드리움
    if (lod > 1) { c.fillStyle = skD; c.beginPath(); c.ellipse(t * 4, ce + 1.2, 11 - t * 2, 2.6 + dn * 1.6, 0, 0, 3.1416); c.fill(); }
    const lock = (x, w, len, s) => { c.beginPath(); c.moveTo(x - w * 0.5 * s - 0.8 * s, ce - 0.5); c.lineTo(x + w * s, ce - 0.5); c.quadraticCurveTo(x + w * 1.1 * s, ce + len * 0.55, x + (fx.lock || 0), ce + len); c.quadraticCurveTo(x - w * 0.9 * s, ce + len * 0.5, x - w * 0.5 * s - 0.8 * s, ce - 0.5); c.fillStyle = hr; c.fill(); if (lw) { c.lineWidth = lw * 0.9; c.stroke(); } };
    const brimY = ce + 0.9 + dn * 0.5, brx = 12.6 - t * 3.4, bry = 2 + dn * 1.3 + t * 0.3, bx = t * 9.6;
    if (f) {
      // 정수리(돔) + 윤기, 옆머리 두 가닥, 앞머리
      const d0 = [-13.1 - t * 0.6, ce + 1], d1 = [-14.4, -20.6 + dn * 0.8], d2 = [14.2, -20.6 + dn * 0.8], d3 = [13.1, ce + 1], dome = new Path2D(); dome.moveTo(d0[0], d0[1]); dome.bezierCurveTo(d1[0], d1[1], d2[0], d2[1], d3[0], d3[1]); dome.closePath();
      cel(c, dome, hr, hrD, lod > 1 ? () => crescent(c, d0, d1, d2, d3) : null, lw);
      if (lod > 1) { c.fillStyle = hrL; c.beginPath(); c.moveTo(-2, -13.6 + dn); c.quadraticCurveTo(5, -15 + dn, 9.6, -10.2 + dn); c.quadraticCurveTo(4.6, -12.7 + dn, -2, -13.6 + dn); c.fill(); }
      lock(xl - 0.3, 3.1, 15.5, 1); if (t < 0.6) lock(xr + 0.3, 3.1 * (1 - t * 1.5), 15.5, -1);
      if (lod > 1) { c.fillStyle = hr; c.beginPath(); c.moveTo(-11.4, ce - 1); for (const [x, y] of [[-10.6, 4.4], [-7.6, 1], [-5, 4], [-2, 0.8], [1.4, 3.6], [3.6, 0.6], [7.8, 3.8], [9.4, 1], [11.2, 4.2], [11.8, -1]]) c.lineTo(x + t * 2, ce + y); c.fill(); c.lineWidth = lw * 0.8; c.stroke(); }
      // 바이저: 이마를 두른 띠 + 챙
      const b0 = [-13.2 - t * 0.6, ce - 0.4], bk = [t * 3, ce - 7 + dn * 2.4], b1 = [13.2, ce - 0.4], b2 = [13.2, ce + 1.2], bk2 = [t * 3, ce + 0.2 + dn * 1.6], b3 = [b0[0], ce + 1.2], band = new Path2D(); band.moveTo(b0[0], b0[1]); band.quadraticCurveTo(bk[0], bk[1], b1[0], b1[1]); band.lineTo(b2[0], b2[1]); band.quadraticCurveTo(bk2[0], bk2[1], b3[0], b3[1]); band.closePath();
      cel(c, band, ht, htD, lod > 1 ? () => { const e = qAt(b0, bk, b1, 0.28), k1 = mid(b0, bk, 0.28), g = qAt(b2, bk2, b3, 0.72), k2 = mid(bk2, b3, 0.72); c.moveTo(b0[0], b0[1]); c.quadraticCurveTo(k1[0], k1[1], e[0], e[1]); c.lineTo(g[0], g[1]); c.quadraticCurveTo(k2[0], k2[1], b3[0], b3[1]); } : null, lw);
    } else {
      lock(xl + 0.6, 2.6, 8.6, 1); if (t < 0.6) lock(xr - 0.6, 2.6 * (1 - t * 1.5), 8.6, -1); // 구레나룻 쪽 옆머리
      // 캡: 크라운 + 수평계 로고
      const top = -21.4 + dn * 1.2, k0 = [-13.2 - t * 0.6, ce + 0.6], k1 = [-14.6, top], k2 = [14.6, top], k3 = [13.2, ce + 0.6], crown = new Path2D(); crown.moveTo(k0[0], k0[1]); crown.bezierCurveTo(k1[0], k1[1], k2[0], k2[1], k3[0], k3[1]); crown.quadraticCurveTo(t * 3, ce + 1.8 + dn, k0[0], k0[1]);
      cel(c, crown, ht, htD, lod > 1 ? () => crescent(c, k0, k1, k2, k3) : null, lw);
      if (lod > 1) {
        c.fillStyle = htL; c.beginPath(); c.ellipse(6.4, -13.4 + dn, 3.2, 1.3, 0.5, 0, 6.2832); c.fill();
        const lx = t * 5.6, ly = ce - 5.6 + dn * 0.5, k = 1 - t * 0.35; c.fillStyle = LIME; c.beginPath(); c.roundRect(lx - 3.5 * k, ly - 1.35, 7 * k, 2.7, 1.35); c.fill(); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(lx + 0.8 * k, ly, 0.8, 0, 6.2832); c.fill();
      }
    }
    // 챙: 고개를 숙이면 윗면이 보인다. 앞단에 라임 줄
    c.fillStyle = dn > 0.5 ? ht : htD; c.beginPath(); c.ellipse(bx, brimY, brx, bry, 0, 0, 6.2832); c.fill(); if (lw) { c.lineWidth = lw; c.stroke(); }
    if (lod > 1) { c.strokeStyle = LIME; c.lineWidth = 0.95; c.beginPath(); c.ellipse(bx, brimY, brx - 0.9, Math.max(0.6, bry - 0.9), 0, 0.25, 2.89); c.stroke(); c.strokeStyle = INK; }
    if (K.rim && lod > 1) { c.strokeStyle = K.rim; c.lineWidth = 1.4; c.beginPath(); c.arc(-t * 0.8, -3, 12.2, -1.2, 0.2); c.stroke(); c.strokeStyle = INK; } // 노을빛이 머리 오른쪽 위에
    if (wry && lod > 1) { // 아쉬울 때 땀 한 방울
      c.fillStyle = '#bfe6ff'; c.strokeStyle = '#5f9fd0'; c.lineWidth = 0.6; c.beginPath(); c.moveTo(xr - 0.6, -3.6); c.quadraticCurveTo(xr + 1.6, 0.6, xr - 0.6, 1.2); c.quadraticCurveTo(xr - 2.8, 0.6, xr - 0.6, -3.6); c.fill(); c.stroke(); c.strokeStyle = INK;
    }
    c.restore();
  }
  // 골퍼 전체: ox,oy = 화면에서 두 발 사이 땅, sc = 픽셀/골퍼단위(cm), gender = 'm'|'f'
  // fx(없어도 됨) = { look: 분위기에 맞춘 색, pony: 포니테일 마디, hem: 옷자락이 쏠린 만큼, blink, gaze, lock, effort: 힘준 눈썹, wry: 머쓱한 눈썹과 땀, noClub: 클럽 없이 }
  const NOFX = {};
  function drawGolfer(c, p, kind, ox, oy, sc, gender, fx) {
    fx = fx || NOFX; const f = gender === 'f', K = fx.look || lookFor(gender), Bd = BODY[f ? 'f' : 'm'];
    const lod = sc < 0.17 ? 0 : sc < 0.4 ? 1 : 2, lw = lod ? clamp(1.2 / sc, 1.15, 2.3) : 0; // 선은 화면에서 1.2px쯤. 아주 작게 보일 땐 선 없이 면만
    const [sk, skD] = K.skin, [tp, tpD] = K.top, [bt, btD] = K.bot, Lg = Bd.leg, Ar = Bd.arm, Sv = Bd.slv;
    c.save(); c.translate(ox, oy); c.scale(sc, sc); c.lineJoin = c.lineCap = 'round'; c.strokeStyle = INK;
    // 발밑의 짙은 그림자(길게 눕는 그림자는 장면 쪽에서 그린다)
    c.fillStyle = 'rgba(22,40,66,.3)'; c.beginPath(); for (const [A, d] of [[p.AL, 1], [p.AR, -1]]) if (A[1] > -9) { c.moveTo(A[0] + d * 2 + 10.5, 1.8); c.ellipse(A[0] + d * 2, 1.8, 10.5, 2.1, 0, 0, 6.2832); } c.fill();
    const behind = p.back > 0.5, club = !fx.noClub;
    if (behind && club) drawClub(c, p, kind, lw, K.club);
    if (f) drawPony(c, p, K, lw, lod, fx);
    const hm = mid(p.HL, p.HR), sm = mid(p.SL, p.SR), hipR = add(p.HR, [-0.5, 3]), hipL = add(p.HL, [0.5, 3]);
    drawShoe(c, p.AR, -1, -p.AR[1] - 5, K, lw, lod); drawShoe(c, p.AL, 1, -p.AL[1] - 5, K, lw, lod);
    if (!f) { // 바지: 골반 + 두 다리를 한 덩어리로 두르고, 뒷다리는 통째로 그늘
      const eR = mid(p.KR, p.AR, 0.93), eL = mid(p.KL, p.AL, 0.93), cR = mid(p.KR, eR, 0.4), cL = mid(p.KL, eL, 0.4), legR = [hipR, p.KR, cR, eR], legL = [hipL, p.KL, cL, eL];
      const pel = () => { c.beginPath(); c.moveTo(p.HR[0] - 5, p.HR[1] - 3.4); c.lineTo(p.HL[0] + 5, p.HL[1] - 3.4); c.lineTo(p.HL[0] + 7.6, p.HL[1] + 8); c.lineTo(hm[0], hm[1] + 12.5); c.lineTo(p.HR[0] - 7.6, p.HR[1] + 8); c.closePath(); };
      if (lw) { tube(c, legR, Lg, INK, lw, 1); tube(c, legL, Lg, INK, lw, 1); pel(); c.lineWidth = lw * 2; c.stroke(); }
      tube(c, legR, Lg, btD, 0, 1); c.fillStyle = bt; pel(); c.fill(); tube(c, legL, Lg, bt, 0, 1);
      if (lod > 1) {
        shadeSeg(c, hipL, p.KL, Lg[0], Lg[1], btD, 0.35); shadeSeg(c, p.KL, cL, Lg[1], Lg[2], btD, 0.35); shadeSeg(c, cL, eL, Lg[2], Lg[3], btD, 0.35); shadeSeg(c, mid(hipL, p.KL, 0.25), p.KL, Lg[0] * 0.9, Lg[1], K.bot[2], 0.72, 1); shadeSeg(c, p.KL, cL, Lg[1], Lg[2], K.bot[2], 0.72, 1); shadeSeg(c, cL, mid(cL, eL, 0.7), Lg[2], Lg[3], K.bot[2], 0.72, 1);
        c.fillStyle = btD; c.beginPath(); c.moveTo(p.HR[0] - 7.6, p.HR[1] + 8); c.lineTo(p.HR[0] - 5, p.HR[1] - 3.4); c.lineTo(lerp(p.HR[0], p.HL[0], 0.3), p.HR[1] - 3.4); c.lineTo(hm[0], hm[1] + 12.5); c.fill(); // 골반 왼쪽 그늘
        c.lineWidth = lw * 0.6; c.globalAlpha = 0.55; c.beginPath(); // 무릎 주름, 앞주름
        for (const [K2, A2] of [[p.KR, p.AR], [p.KL, p.AL]]) { const n = nrm(K2, A2); c.moveTo(K2[0] + n[0] * 3.6, K2[1] + n[1] * 3.6 - 1); c.quadraticCurveTo(K2[0], K2[1] + 1.8, K2[0] - n[0] * 2.4, K2[1] - n[1] * 2.4 + 0.6); }
        c.moveTo(hm[0], hm[1] + 12.5); c.lineTo(hm[0] + 0.4, hm[1] + 3.5); c.stroke(); c.globalAlpha = 1;
      }
      // 벨트·버클
      c.strokeStyle = '#2b2233'; c.lineWidth = 3.4; c.lineCap = 'butt'; c.beginPath(); c.moveTo(p.HR[0] - 5.2, p.HR[1] - 1.8); c.lineTo(p.HL[0] + 5.2, p.HL[1] - 1.8); c.stroke(); c.lineCap = 'round'; c.strokeStyle = INK;
      if (lod > 1) { c.fillStyle = '#e4e8f2'; c.fillRect(hm[0] - 2.1, hm[1] - 3.4, 4.2, 3.4); c.fillStyle = '#2b2233'; c.fillRect(hm[0] - 0.9, hm[1] - 2.5, 1.8, 1.6); }
    } else { // 맨다리(뒷다리는 그늘 톤) + 발목 양말 + 스커트
      const cR = mid(p.KR, p.AR, 0.36), cL = mid(p.KL, p.AL, 0.36), rr = Lg;
      tube(c, [hipR, p.KR, cR, p.AR], rr, skD, lw); tube(c, [hipL, p.KL, cL, p.AL], rr, sk, lw);
      if (lod > 1) { shadeSeg(c, p.KL, cL, rr[1], rr[2], skD, 0.3); shadeSeg(c, cL, p.AL, rr[2], rr[3], skD, 0.3); shadeSeg(c, hipL, p.KL, rr[0], rr[1], skD, 0.3); shadeSeg(c, p.KL, cL, rr[1], rr[2], K.skin[2], 0.66, 1); c.fillStyle = skD; c.beginPath(); seg(c, mid(hipL, p.KL, 0.45), mid(hipL, p.KL, 0.66), 6, 5.4, 0, 0); c.fill(); // 스커트 그림자가 허벅지에
        c.strokeStyle = 'rgba(160,92,70,.55)'; c.lineWidth = 0.75; c.beginPath(); for (const Kn of [p.KL, p.KR]) { c.moveTo(Kn[0] - 2.4, Kn[1] + 1.4); c.quadraticCurveTo(Kn[0], Kn[1] + 3, Kn[0] + 2.6, Kn[1] + 1.2); } c.stroke(); c.strokeStyle = INK; } // 무릎 선
      tube(c, [mid(p.KR, p.AR, 0.8), p.AR], [Lg[3] + 1, Lg[3] + 0.7], K.white[1], lw, 2); tube(c, [mid(p.KL, p.AL, 0.8), p.AL], [Lg[3] + 1, Lg[3] + 0.7], K.white[0], lw, 2);
      const hs = fx.hem || 0, wc = mid(hm, sm, 0.2), wL = [wc[0] + 9.4, wc[1]], wR = [wc[0] - 9.4, wc[1]], tL = mid(hipL, p.KL, 0.5), tR = mid(hipR, p.KR, 0.5);
      const eL = [Math.max(tL[0], wc[0] + 4) + 10.6 + hs, tL[1] + 1], eR = [Math.min(tR[0], wc[0] - 4) - 10.6 + hs, tR[1] + 1], eM = [(eL[0] + eR[0]) / 2 + hs * 0.4, Math.max(eL[1], eR[1]) + 3.4];
      const sk2 = new Path2D(); sk2.moveTo(wR[0], wR[1]); sk2.lineTo(wL[0], wL[1]); sk2.quadraticCurveTo(p.HL[0] + 9.6, p.HL[1] - 1, eL[0], eL[1]); sk2.quadraticCurveTo(eM[0], eM[1], eR[0], eR[1]); sk2.quadraticCurveTo(p.HR[0] - 9.6, p.HR[1] - 1, wR[0], wR[1]);
      cel(c, sk2, bt, btD, lod > 1 ? () => { const a = mid(wR, wL, 0.34), b = qAt(eR, eM, eL, 0.3), kb = mid(eR, eM, 0.3); c.moveTo(a[0], a[1]); c.lineTo(wR[0], wR[1]); c.quadraticCurveTo(p.HR[0] - 9.6, p.HR[1] - 1, eR[0], eR[1]); c.quadraticCurveTo(kb[0], kb[1], b[0], b[1]); } : null, lw);
      if (lod > 1) {
        c.strokeStyle = K.trim[0]; c.lineWidth = 2; c.beginPath(); c.moveTo(eL[0] - 1.3, eL[1] - 2.7); c.quadraticCurveTo(eM[0], eM[1] - 3, eR[0] + 1.3, eR[1] - 2.7); c.stroke(); // 밑단 라임 줄
        c.strokeStyle = INK; c.lineWidth = lw * 0.6; c.globalAlpha = 0.5; c.beginPath(); for (const k of [0.3, 0.56, 0.8]) { const a = mid(wR, wL, k * 0.9 + 0.05), b = mid(eR, eL, k); c.moveTo(a[0], a[1] + 4); c.lineTo(b[0] + hs * 0.3, b[1] + 1.4 + Math.sin(k * 3.14) * 2.2); } c.stroke(); c.globalAlpha = 1;
      }
    }
    // 몸통(폴로셔츠): 어깨에서 허리까지. 왼쪽 3분의 1은 그늘
    const dxs = p.SL[0] - p.SR[0], dys = p.SL[1] - p.SR[1], ls = Math.hypot(dxs, dys) || 1, ux = dxs / ls, uy = dys / ls, sh = Bd.sh;
    const a0 = [p.SR[0] - ux * 1.5, p.SR[1] - uy * 1.5 - sh * 0.8], a1 = [p.SL[0] + ux * 1.5, p.SL[1] + uy * 1.5 - sh * 0.8], wc = mid(hm, sm, 0.2);
    const bL = f ? [wc[0] + 9.6, wc[1] + 1.2] : [p.HL[0] + 5.4, p.HL[1] - 1.6], bR = f ? [wc[0] - 9.6, wc[1] + 1.2] : [p.HR[0] - 5.4, p.HR[1] - 1.6], wi = Bd.waist; // 가슴에서 허리로 좁아진다(여자는 더 잘록)
    const body = new Path2D(); body.moveTo(a0[0], a0[1]); body.quadraticCurveTo(p.NK[0], p.NK[1] - 2.5, a1[0], a1[1]);
    body.bezierCurveTo(p.SL[0] + ux * sh * 1.1 + 0.6, p.SL[1] + 10, bL[0] - wi, lerp(p.SL[1], bL[1], 0.62), bL[0], bL[1]); body.quadraticCurveTo((bL[0] + bR[0]) / 2, bL[1] + 1.6, bR[0], bR[1]);
    body.bezierCurveTo(bR[0] + wi, lerp(p.SR[1], bR[1], 0.62), p.SR[0] - ux * sh * 1.1 - 0.6, p.SR[1] + 10, a0[0], a0[1]);
    cel(c, body, tp, tpD, lod > 1 ? () => { const nk = [p.NK[0], p.NK[1] - 2.5], e = qAt(a0, nk, a1, 0.34), ke = mid(a0, nk, 0.34), b = mid(bR, bL, 0.28); c.moveTo(e[0], e[1]); c.lineTo(b[0], b[1]); c.lineTo(bR[0], bR[1]); c.bezierCurveTo(bR[0] + wi, lerp(p.SR[1], bR[1], 0.62), p.SR[0] - ux * sh * 1.1 - 0.6, p.SR[1] + 10, a0[0], a0[1]); c.quadraticCurveTo(ke[0], ke[1], e[0], e[1]); } : null, lw);
    if (K.rim && lod > 1) { c.strokeStyle = K.rim; c.lineWidth = 1.5; c.beginPath(); c.moveTo(a1[0] - 1.4, a1[1] + 1.4); c.bezierCurveTo(p.SL[0] + ux * sh * 1.1 - 0.8, p.SL[1] + 10, bL[0] - wi - 1.4, lerp(p.SL[1], bL[1], 0.62), bL[0] - 1.4, bL[1] - 1); c.stroke(); c.strokeStyle = INK; } // 노을빛이 몸의 오른쪽 가장자리에
    // 셔츠의 옆선과 허리 주름은 양쪽 어깨와 골반을 따라 함께 돈다.
    if (lod > 1) {
      c.save(); c.clip(body);
      const fabric = c.createLinearGradient(a0[0], sm[1], a1[0], sm[1] - 5);
      fabric.addColorStop(0, 'rgba(19,26,62,.26)'); fabric.addColorStop(0.57, 'rgba(255,255,255,.04)');
      fabric.addColorStop(0.79, 'rgba(255,255,255,.32)'); fabric.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = fabric; c.fill(body);
      c.strokeStyle = 'rgba(32,39,62,.23)'; c.lineWidth = 1.2; c.beginPath();
      for (const d of [3, 8]) {
        c.moveTo(bR[0] + 2, bR[1] - d);
        c.quadraticCurveTo(wc[0] - 3, bR[1] - d - 0.5, bL[0] - d, bL[1] - d - 5);
      }
      c.stroke(); c.restore();
    }
    // 목 → 깃·단추줄
    const nb = add(p.H, [clamp(p.turn, 0, 1) * 1.5, 9]); tube(c, [add(p.NK, [0, 2]), nb], [Bd.neck + 0.5, Bd.neck], skD, lw);
    const [tr, trD] = K.trim; c.lineWidth = lw * 0.85;
    for (const s of [-1, 1]) { c.fillStyle = s < 0 ? trD : tr; c.beginPath(); c.moveTo(p.NK[0] + s * (Bd.neck + 0.4), p.NK[1] - 2.6); c.lineTo(p.NK[0] + s * (Bd.neck + 5.6), p.NK[1] + 2.6); c.lineTo(p.NK[0] + s * 0.5, p.NK[1] + 7.8); c.closePath(); c.fill(); if (lw) c.stroke(); }
    if (lod > 1) { c.lineWidth = lw * 0.6; c.globalAlpha = 0.55; c.beginPath(); c.moveTo(p.NK[0], p.NK[1] + 7.6); c.lineTo(lerp(p.NK[0], hm[0], 0.2), p.NK[1] + 16); c.stroke(); c.globalAlpha = 1; }
    // 팔: 살 → 반소매 → 소매 끝 띠. 백스윙에서는 앞(왼)팔이 위, 그 밖에는 뒤(오른)팔이 위
    const dx = p.CH[0] - p.G[0], dy = p.CH[1] - p.G[1], L = Math.hypot(dx, dy) || 1, Gt = p.HT || [p.G[0] + dx / L * 6, p.G[1] + dy / L * 6];
    const arm = (Sh, El, Hd) => {
      const fa = mid(El, Hd, 0.38); tube(c, [Sh, El, fa, Hd], Ar, sk, lw); // 팔뚝은 도톰하게, 손목은 가늘게
      if (lod > 1) { shadeSeg(c, Sh, El, Ar[0], Ar[1], skD, 0.2); shadeSeg(c, El, fa, Ar[1], Ar[2], skD, 0.2); shadeSeg(c, fa, Hd, Ar[2], Ar[3], skD, 0.2); shadeSeg(c, El, fa, Ar[1], Ar[2], K.skin[2], 0.62, 1); shadeSeg(c, fa, mid(fa, Hd, 0.6), Ar[2], Ar[3], K.skin[2], 0.62, 1); }
      const se = mid(Sh, El, Sv[2]), n = nrm(Sh, El), d = [n[1], -n[0]], s0 = add(se, d, -2);
      tube(c, [Sh, se], Sv, tp, lw, 1);
      if (lod > 1) { shadeSeg(c, Sh, s0, Sv[0], Sv[1], tpD, 0.3); shadeSeg(c, mid(Sh, s0, 0.2), s0, Sv[0] * 0.96, Sv[1], K.top[2], 0.7, 1); }
      c.fillStyle = tr; c.beginPath(); seg(c, s0, se, Sv[1], Sv[1], 0, 0); c.fill();
    };
    if (p.back > 0.2 && p.turn < 0.4) { arm(p.SR, p.ER, Gt); arm(p.SL, p.EL, p.G); } else { arm(p.SL, p.EL, p.G); arm(p.SR, p.ER, Gt); }
    if (!behind && club) drawClub(c, p, kind, lw, K.club);
    // 손: 왼손 흰 장갑, 오른손 맨손
    // 손: 손등은 둥글납작하고 엄지가 따로 보인다(팔뚝이 뻗은 방향으로 놓임). from = 팔꿈치
    const hand = (P2, from, col, shd) => {
      const r = Bd.hand;
      if (lod < 2) { c.fillStyle = col; c.beginPath(); c.arc(P2[0], P2[1], r, 0, 6.2832); c.fill(); if (lw) { c.lineWidth = lw; c.stroke(); } return; }
      c.save(); c.translate(P2[0], P2[1]); c.rotate(Math.atan2(P2[1] - from[1], P2[0] - from[0]));
      const P3 = new Path2D(); P3.ellipse(r * 0.22, 0, r * 1.12, r * 0.9, 0, 0, 6.2832); P3.moveTo(r * 0.726, -r * 1.012); P3.ellipse(r * 0.2, -r * 0.82, r * 0.56, r * 0.4, -0.35, 0, 6.2832);
      if (lw) { c.lineWidth = lw * 2; c.stroke(P3); } c.fillStyle = col; c.fill(P3);
      c.fillStyle = shd; c.beginPath(); c.ellipse(r * 0.12, r * 0.42, r * 0.86, r * 0.42, 0, 0, 6.2832); c.fill();
      c.lineWidth = lw * 0.5; c.globalAlpha = 0.5; c.beginPath(); c.moveTo(r * 0.72, -r * 0.3); c.lineTo(r * 1.2, -r * 0.2); c.moveTo(r * 0.78, r * 0.1); c.lineTo(r * 1.26, r * 0.14); c.stroke(); c.globalAlpha = 1; // 손가락 마디
      c.restore();
    };
    if (p.HT) { hand(Gt, p.ER, sk, skD); hand(p.G, p.EL, K.white[0], K.white[1]); } else { hand(p.G, p.EL, K.white[0], K.white[1]); hand(Gt, p.ER, sk, skD); }
    drawHead(c, p, K, f, lw, lod, fx);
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
     배경 그림: 손으로 그린 애니메이션 영화 배경 느낌. 선 없이 면과 붓 자국으로만 그린다
     빛은 오른쪽 위에서(따뜻한 색), 그늘은 차갑게(푸른 보랏빛), 멀수록 하늘빛에 묻힌다
     움직이지 않는 층(하늘·구름·바다·언덕 세 겹·땅 무늬)은 화면 밖 캔버스에 한 번만 그려 두고
     매 프레임은 붙이기만 한다. 홀(0~17)마다 시간대·날씨와 풍경 씨앗이 달라 홀마다 다른 그림이 된다
     ================================================================ */
  const TAU = Math.PI * 2;
  const hx = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const mixc = (a, b, t) => { const A = hx(a), B = hx(b); return '#' + A.map((v, i) => Math.round(lerp(v, B[i], t)).toString(16).padStart(2, '0')).join(''); };
  const rgba = (h, a) => { const A = hx(h); return `rgba(${A[0]},${A[1]},${A[2]},${+a.toFixed(3)})`; };
  // 씨앗 있는 난수: 같은 홀은 언제나 같은 풍경
  const rng = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  // 분위기(시간대·날씨). sky: 꼭대기→수평선 4색, sun: 화면 비율 위치(무대에서는 가로 위치를 홀마다 따로 정한다), cl: 구름 [햇빛 닿은 윗면, 중간, 그늘, 짙은 밑면]
  // cu 뭉게구름 크기, ci 새털구름 양, oc 하늘을 가로지르는 구름 띠, rays 햇살, sea: [먼 바다, 중간, 가까운 청록], haze·hz 멀리 낀 안개, warm·wm 햇빛 색과 세기, sat 색의 또렷함(비 갠 뒤 +, 흐린 날 −)
  const MOODS = {
    noon: { sky: ['#1b58a8', '#4a92d6', '#a3d3ee', '#e2f3f0'], sun: [0.87, 0.12], sunC: '#fff7d2', glow: 0.5, rays: 1, cl: ['#fffdf3', '#e7edf7', '#b3bbdd', '#8b95c6'], cu: 1, ci: 0.3, sea: ['#2163ab', '#3890c6', '#5cc6c4'], haze: '#cfe6f2', hz: 0.1, warm: '#fff1b8', wm: 0 },
    morning: { sky: ['#3f7cc0', '#8fbbe0', '#f0dcc8', '#fdeacf'], sun: [0.9, 0.27], sunC: '#fff4da', glow: 0.8, cl: ['#fffaf0', '#f6e6dc', '#c3bedb', '#9c9dc8'], cu: 0.8, ci: 0.55, sea: ['#4f86bd', '#76b0d0', '#a2d8cf'], haze: '#f4e6d8', hz: 0.34, warm: '#ffe4b8', wm: 0.1 },
    high: { sky: ['#2c6cb8', '#70aadc', '#bddfee', '#eaf6f0'], sun: [0.84, 0.14], sunC: '#fffbe6', glow: 0.42, cl: ['#ffffff', '#eef2f9', '#c4cbe4', '#a0aad2'], cu: 0.4, ci: 1, sea: ['#2b6eb0', '#4699c8', '#6ccac6'], haze: '#d6e9f2', hz: 0.15, warm: '#fff4c8', wm: 0 },
    summer: { sky: ['#0c479c', '#2a7acb', '#84c5ea', '#d5f0ef'], sun: [0.88, 0.1], sunC: '#fffbe0', glow: 0.45, rays: 1, cl: ['#ffffff', '#e2ecf9', '#a8b5dd', '#7c8ac2'], cu: 1.5, ci: 0.15, sea: ['#1957a4', '#2c8cc6', '#4cc8c2'], haze: '#c4e2f2', hz: 0.06, warm: '#fff3bf', wm: 0 },
    clear: { sky: ['#0a3f94', '#1f73c8', '#79c3ee', '#ddf6f3'], sun: [0.86, 0.13], sunC: '#fffdf0', glow: 0.38, cl: ['#ffffff', '#e6eefb', '#9fb0dc', '#6d7cb8'], cu: 0.7, ci: 0.1, sea: ['#124d9c', '#1f86c6', '#3ec8c0'], haze: '#c6e8f5', hz: 0.03, warm: '#fff6c8', wm: 0, sat: 0.16 },
    silver: { sky: ['#6682a6', '#9fb6ca', '#dbe5e8', '#f2f2ea'], sun: [0.86, 0.17], sunC: '#fffdf4', glow: 0.9, cl: ['#fcfcf8', '#e2e7ee', '#b1bacb', '#8b96ad'], cu: 1.05, ci: 0.2, oc: 1, sea: ['#4c7394', '#7ba2b5', '#a8cdc6'], haze: '#e2e9eb', hz: 0.3, warm: '#fff6de', wm: 0.04, sat: -0.14 },
    gold: { sky: ['#2f62a6', '#84a8cd', '#f2d2a0', '#fcd89e'], sun: [0.88, 0.29], sunC: '#fff1c4', glow: 0.95, cl: ['#fff3d4', '#f7d0ae', '#b894b6', '#8272a0'], cu: 0.9, ci: 0.5, sea: ['#3d6c9e', '#6e9eb6', '#d0c89a'], haze: '#f6d9ad', hz: 0.28, warm: '#ffc66e', wm: 0.22 },
    dusk: { sky: ['#37488f', '#8e7cb4', '#f0a78a', '#ffd29c'], sun: [0.9, 0.37], sunC: '#ffe8b4', glow: 1, cl: ['#ffdfbc', '#f3a89c', '#9874a6', '#62578c'], cu: 0.8, ci: 0.7, sea: ['#46578f', '#8c82ac', '#f1b89a'], haze: '#f2bfa6', hz: 0.32, warm: '#ff9c6c', wm: 0.34 }
  };
  // 18홀을 도는 하루: 아침 안개 → 한낮 → 높은 구름 → 비 갠 하늘 → 은빛 흐린 하늘 → … → 늦은 오후 금빛 → 마지막 홀은 노을. 같은 하늘은 세 홀까지만
  const HOLE_MOOD = ['morning', 'morning', 'noon', 'high', 'summer', 'clear', 'silver', 'summer', 'noon', 'high', 'clear', 'summer', 'silver', 'noon', 'gold', 'high', 'gold', 'dusk'];
  // 홀마다 다른 풍경: 바닷가 링크스 · 솔숲 · 붉은 지붕 마을 · 모래 언덕 · 흰 절벽 · 등대가 선 곶
  const HOLE_SCENE = ['links', 'pines', 'village', 'dunes', 'cliff', 'head', 'pines', 'links', 'cliff', 'village', 'dunes', 'head', 'links', 'pines', 'cliff', 'dunes', 'village', 'head'];
  const holeIx = h => (Number.isFinite(+h) && h != null ? ((Math.round(+h) % 18) + 18) % 18 : -1);
  const moonlight = {
    night: true, sky: ['#071438', '#1f3773', '#704e9d', '#e39d97'], sun: [0.76, 0.12], sunC: '#f8f9ff',
    glow: 0.39, cl: ['#a597cb', '#696ba9', '#374682', '#26335f'], cu: 0.24, ci: 0.03,
    sea: ['#634c91', '#27468a', '#30689b'], haze: '#475b95', hz: 0.29, warm: '#95dfff', wm: 0.19
  };
  function moodFor(m) {
    const M = MOODS[m] || MOODS[HOLE_MOOD[holeIx(m)]] || MOODS.noon;
    if (sceneName() === 'night') return moonlight;
    if (sceneName() === 'mountain') return { ...M, alpine: true, sea: ['#5c8da4', '#4398a4', '#65c9b7'], cu: M.cu * 0.58 };
    return M;
  }
  // 그 홀의 풍경 설정: 종류, 수평선 높이(±6%, 절벽 홀은 10% 낮게), 언덕 굴곡, 물가의 굽이, 해의 가로 위치(양쪽 위에 놓이는 글자를 피해 가운데 쪽)
  function sceneOpt(hi) {
    const type = scenery(hi), r = rng((hi < 0 ? 40 : hi) * 613 + 5);
    return { type, hz: (type === 'cliff' ? 0.325 : 0.36) + (r() - 0.5) * 0.043, ma: { links: 9, pines: 12, village: 14, dunes: 8, cliff: 19, head: 12 }[type] * (0.85 + r() * 0.4), fa: { links: 6, dunes: 6.5 }[type] || 3.6, sunX: 0.42 + r() * 0.22 };
  }
  // 결과 장면(paintScene)에서 가까이 선 큰 것(나무·등대)이 놓이는 쪽: 1 = 오른쪽, -1 = 왼쪽. 깃대·순위판은 그 반대쪽에 선다(golf.js가 이름표를 깃발 반대쪽에 놓는 데도 쓴다)
  const scenery = hi => {
    const type = hi < 0 ? 'links' : HOLE_SCENE[hi];
    if (sceneName() === 'links') return type;
    return type === 'head' || type === 'pines' ? 'pines' : type === 'village' || type === 'cliff' ? 'village' : 'links';
  };
  const heroSide = hi => { const t = scenery(hi); return t === 'pines' || t === 'head' ? 1 : -1; };
  const A0 = { type: "links" };
  const satc = (h, k) => { const A = hx(h), m = (A[0] + A[1] + A[2]) / 3; return '#' + A.map(v => clamp(Math.round(v + (v - m) * k), 0, 255).toString(16).padStart(2, '0')).join(''); };
  // 분위기에 맞춘 땅·나무 색: 햇빛 닿은 면은 따뜻하게, 그늘은 푸른 보랏빛으로, d(거리)가 클수록 안개 색에 묻힘
  function palette(M) {
    const hz = d => clamp(M.hz * d * 0.9 + d * 0.06, 0, 0.8), sa = M.sat || 0, S0 = c => (sa ? satc(c, sa) : c);
    const lit = (c, d = 0) => mixc(mixc(S0(c), M.night ? '#124678' : M.alpine ? '#6cf2df' : M.warm, M.night ? 0.49 : M.alpine ? 0.13 : M.wm * 0.55), M.haze, hz(d));
    const sh = (c, d = 0) => mixc(mixc(S0(c), M.night ? '#0c1e4a' : '#3a3d8c', M.night ? 0.61 : 0.08 + M.wm * 0.5), M.haze, hz(d));
    const G = (a, b) => [lit(a), sh(b)];
    return {
      lit, sh, far: [lit('#a2d0a0', 1.8), sh('#62a08e', 1.8)], farHi: lit('#d2ecae', 1.8), mid: [lit('#92d062', 1), sh('#3c8a58', 1)], midHi: lit('#cdee7a', 1), midLo: sh('#27695a', 1),
      near: [lit('#aee45a'), sh('#3f9248')], nearHi: lit('#dcf583'), nearLo: sh('#216848'),
      tree: d => [sh('#1b4a3d', d), lit('#3b8747', d), lit('#a5d957', d), sh('#4f3a2c', d)], pine: d => [sh('#153d3a', d), lit('#2a6b4f', d), lit('#7db568', d), sh('#4a3628', d)],
      sand: lit('#f1e2b2'), sandLo: sh('#c9b184'), sandFar: lit('#f3e8c6', 1.2), cliff: [lit('#f6efdc', 1.2), sh('#a9a6c0', 1.2)], roof: [lit('#e2704e', 0.7), sh('#a24c4c', 0.7)], wall: [lit('#fdf6e6', 0.7), sh('#b9b6d0', 0.7)],
      ground: { fairway: G('#a4dc68', '#5a9c49'), tee: G('#b9e984', '#6aad55'), rough: G('#76b054', '#31673c'), green: G('#bfeb8a', '#77b458'), bunker: [lit('#f8eecb'), lit('#dcc994')], ob: G('#5f9649', '#295333') },
      blade: [lit('#4f8f45'), sh('#2f6238'), lit('#86bd5a')], shadow: rgba(sh('#17344a'), 0.24)
    };
  }
  // 세로 배치: y0 = 공이 놓인 줄(땅), gb = 치는 땅의 먼 쪽 끝(공 줄보다 26u 위: 땅이 안쪽으로 펼쳐져 보인다). 수평선(hy)과 언덕 세 겹의 능선
  // o.hz = 수평선 높이(화면 높이 비율), o.ma = 가운데 언덕의 굴곡, o.fa = 물가의 굽이. 홀의 풍경마다 다르다
  function layout(H, y0, o = {}) {
    const u = H / 211, gb = y0 - Math.max(6, 26 * u), hy = Math.min(gb - 20 * u, y0 - (o.hz || 0.36) * H), sp = gb - hy;
    return { u, H, y0, gb, hy, far: { base: hy + sp * 0.36, amp: (o.fa || 3.2) * u }, mid: { base: hy + sp * 0.6, amp: (o.ma || 9) * u }, near: { base: hy + sp * 0.8, amp: 5.5 * u } };
  }
  const mk = (w, h, res) => { const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.ceil(w * res)); cv.height = Math.max(1, Math.ceil(h * res)); const s = cv.getContext('2d'); if (!s) { cv.width = cv.height = 0; throw new Error('canvas'); } s.scale(res, res); return [cv, s]; };
  // 종이 결: 밝고 어두운 작은 점을 흩뿌림 (이미 칠한 곳에만)
  function grain(s, x, y, w, h, rnd, a = 0.05) {
    s.save(); s.globalCompositeOperation = 'source-atop';
    for (const col of ['#ffffff', '#1a2440']) { s.fillStyle = col; s.globalAlpha = a; s.beginPath(); for (let i = 0, n = w * h / 55; i < n; i++) s.rect(x + rnd() * w, y + rnd() * h, 1 + rnd(), 1); s.fill(); }
    s.restore();
  }

  /* ---------- 하늘: 깊은 파랑 → 수평선의 옅은 빛, 넓은 붓 결. 해는 또렷한 알맹이 + 밝은 테 + 넓고 옅은 번짐 ---------- */
  function paintSky(s, W, H, L, M, rnd, comp) {
    const u = L.u, g = s.createLinearGradient(0, 0, 0, L.hy + 2 * u);
    g.addColorStop(0, M.sky[0]); g.addColorStop(0.45, M.sky[1]); g.addColorStop(0.82, M.sky[2]); g.addColorStop(1, M.sky[3]);
    s.fillStyle = g; s.fillRect(0, 0, W, H);
    for (let i = 0; i < 14; i++) { // 가로로 넓게 칠한 붓 결(가장자리가 번지게)
      const y = rnd() * L.hy, h = (5 + rnd() * 12) * u, x = rnd() * W, w = W * (0.25 + rnd() * 0.45), col = rnd() < 0.55 ? '#ffffff' : M.sky[0], rg = s.createRadialGradient(0, 0, 0, 0, 0, h);
      rg.addColorStop(0, rgba(col, 0.05 + rnd() * 0.06)); rg.addColorStop(1, rgba(col, 0));
      s.save(); s.translate(x, y); s.scale(w / h, 1); s.fillStyle = rg; s.fillRect(-h, -h, h * 2, h * 2); s.restore();
    }
    if (M.night) {
      // 달빛 호수. 별무리는 하늘에 고정하고 구름은 별 앞을 지나가게 한다.
      for (let i = 0; i < W * L.hy / 155; i++) {
        const x = rnd() * W, y = rnd() * L.hy * 0.9, r = (0.35 + rnd() ** 4) * u;
        s.fillStyle = rgba('#fff8d6', (0.5 + rnd() * 0.5) * (1 - y * 0.5 / L.hy));
        if (r > 1.1 * u) { s.beginPath(); star(s, x, y, r * 1.6); s.fill(); }
        else s.fillRect(x, y, Math.max(0.75, r), Math.max(0.75, r));
      }
      const x = M.sun[0] * W, y = M.sun[1] * H, r = Math.min(L.hy * 0.19, 11 * u);
      const moon = s.createRadialGradient(x, y, r, x, y, 4 * r);
      moon.addColorStop(0, 'rgba(182,229,255,.8)'); moon.addColorStop(0.35, 'rgba(172,195,255,.17)'); moon.addColorStop(1, 'rgba(127,162,253,0)');
      s.fillStyle = moon; s.fillRect(x - 4 * r, y - 4 * r, r * 8, r * 8);
      s.fillStyle = '#fffde9'; s.beginPath(); s.arc(x, y, r, 0, TAU); s.fill();
      s.fillStyle = '#dce4f4';
      for (const [dx, dy, a] of [[-0.46, 0.2, .19], [-0.21, .51, .12], [.22, -.39, .24]]) {
        s.beginPath(); s.arc(x + dx * r, y + dy * r, a * r, 0, TAU); s.fill();
      }
      return;
    }
    const X = M.sun[0] * W, Y = M.sun[1] * H, R = H * 0.95, rc = Math.max(2.5, 5 * u), rg = s.createRadialGradient(X, Y, 0, X, Y, R);
    rg.addColorStop(0, rgba(M.sunC, 0.42 * M.glow + 0.2)); rg.addColorStop(0.085, rgba(M.sunC, 0.3 * M.glow + 0.1)); rg.addColorStop(0.32, rgba(M.warm, 0.26 * M.glow)); rg.addColorStop(1, rgba(M.warm, 0));
    s.fillStyle = rg; s.fillRect(0, 0, W, H);
    if (comp || M.rays) for (let i = 0, n = comp ? 9 : 6; i < n; i++) { // 햇살: 해에서 아래로 퍼지는 옅은 빛줄기 (대회 날은 더 많이, 더 또렷이)
      const a = Math.PI * (comp ? 0.56 + i * 0.06 : 0.12 + i * 0.155) + rnd() * 0.06, w = 0.012 + rnd() * 0.02, len = H * (comp ? 1.7 : 0.6 + rnd() * 0.5), lg = s.createLinearGradient(X, Y, X + Math.cos(a) * len, Y + Math.sin(a) * len);
      lg.addColorStop(0, rgba(M.sunC, comp ? 0.2 : 0.13)); lg.addColorStop(1, rgba(M.sunC, 0));
      s.fillStyle = lg; s.beginPath(); s.moveTo(X, Y); s.lineTo(X + Math.cos(a - w) * len, Y + Math.sin(a - w) * len); s.lineTo(X + Math.cos(a + w) * len, Y + Math.sin(a + w) * len); s.fill();
    }
    const ring = s.createRadialGradient(X, Y, rc, X, Y, rc * 2.3); ring.addColorStop(0, rgba(M.sunC, 0.7)); ring.addColorStop(1, rgba(M.sunC, 0));
    s.fillStyle = ring; s.beginPath(); s.arc(X, Y, rc * 2.3, 0, TAU); s.fill();
    s.fillStyle = mixc(M.sunC, '#ffffff', 0.45); s.beginPath(); s.arc(X, Y, rc, 0, TAU); s.fill();
    grain(s, 0, 0, W, L.hy, rnd, 0.035);
  }

  /* ---------- 구름: 겹겹이 솟은 뭉게구름(윗면은 따뜻한 흰색, 밑면은 연보라 그늘), 새털구름 ---------- */
  function genCumulus(cx, base, w, h, rnd) {
    const n = Math.max(5, Math.round(w / (h * 0.24 + w * 0.04))), tp = 0.3 + rnd() * 0.4, puffs = [];
    for (let i = 0; i < n; i++) { // 기둥마다 아래에서 위로 둥근 덩어리를 쌓음. 한쪽이 탑처럼 높이 솟음
      const t = (i + 0.5) / n, prof = 0.38 * Math.pow(Math.sin(Math.PI * t), 0.6) + 0.62 * Math.exp(-Math.pow((t - tp) / 0.2, 2)), top = h * prof * (0.78 + rnd() * 0.22), x = cx + (t - 0.5) * w;
      let r = w / n * (0.8 + rnd() * 0.45), y = base - r * 0.3, first = true;
      while (first || base - y + r * 0.7 < top) {
        first = false; const px = x + (rnd() - 0.5) * r * 0.7; puffs.push([px, y, r]);
        for (let j = 0, m = 1 + (rnd() * 2.4 | 0); j < m; j++) { const a = -0.45 - rnd() * 2.25, q = r * (0.28 + rnd() * 0.26); puffs.push([px + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82, q]); } // 윗가장자리의 작은 몽우리
        y -= r * (0.7 + rnd() * 0.3); r *= 0.84 + rnd() * 0.12; if (r < w * 0.018) break;
      }
    }
    return puffs.sort((a, b) => a[1] - b[1]); // 위(뒤)에서 아래(앞)로
  }
  // 뭉게구름 하나를 따로 그려 타일에 얹는다. 불투명한 면을 차례로 덮는다(반투명 원을 겹치면 덩어리마다 동그란 테가 비친다)
  // ① 실루엣 = 그늘 색 ② 오른쪽 위로 조금 옮긴 덩어리들의 합 = 중간 톤, 더 옮긴 윗부분의 합 = 햇빛 닿은 흰색
  // ③ 큰 덩어리 밑에 초승달 그늘 몇 개(윗선은 또렷, 아래로 풀림)와 바닥의 따뜻한 반사광 ④ 바닥은 평평하게 깎고 옆구리에 하늘 틈
  function drawCumulus(s, puffs, cx, base, w, h, K, res, rnd, lt = 0) {
    const bw = w * 2, bh = h * 1.7, [cv, q] = mk(bw, bh, res); q.translate(w - cx, bh - base);
    const disc = (x, y, r) => { q.moveTo(x + r, y); q.arc(x, y, r, 0, TAU); }, all = puffs.slice();
    for (let i = 0, n = 3 + (rnd() * 4 | 0); i < n; i++) { const p = puffs[rnd() * puffs.length | 0], a = -0.1 - rnd() * 2.9, d = p[2] * (0.9 + rnd() * 0.3); all.push([p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d * 0.85, Math.max(0.5, p[2] * (0.18 + rnd() * 0.2))]); } // 가장자리에 붙은 작은 몽우리: 윤곽이 뭉툭한 한 덩어리가 되지 않게
    const lit = p => clamp(0.3 + (base - p[1]) / h * 1.7 + (clamp(0.5 + (p[0] - cx) / w, 0, 1) - 0.5) * 0.6, 0, 1.4);
    q.beginPath(); for (const p of all) disc(p[0], p[1], p[2]);
    const g = q.createLinearGradient(0, base - h, 0, base); g.addColorStop(0, K[2]); g.addColorStop(0.62, K[2]); g.addColorStop(1, K[3]);
    q.fillStyle = g; q.fill(); q.save(); q.clip();
    q.beginPath(); for (const p of all) if (lit(p) > 0.4 + lt * 0.5) disc(p[0] + p[2] * 0.12, p[1] - p[2] * 0.15, p[2] * 0.9); q.fillStyle = K[1]; q.fill();
    q.beginPath(); for (const p of all) if (lit(p) > 0.74 + lt) disc(p[0] + p[2] * 0.26, p[1] - p[2] * 0.3, p[2] * 0.74); q.fillStyle = K[0]; q.fill();
    const big = [], cs = mixc(K[1], K[2], 0.6);
    for (const p of puffs.filter(p => p[2] > w * 0.05 && lit(p) > 0.8 + lt && base - p[1] < h * 0.88).sort((a, b) => b[2] - a[2])) { if (big.length < 7 && !big.some(b => Math.hypot(b[0] - p[0], b[1] - p[1]) < (b[2] + p[2]) * 0.75)) big.push(p); }
    for (const [x, y, r] of big) { // 초승달 그늘: 덩어리 원 안에서, 오른쪽 위로 옮긴 원의 바깥쪽
      const rg = q.createRadialGradient(x, y, r * 0.58, x, y, r * 1.02); rg.addColorStop(0, rgba(cs, 0.95)); rg.addColorStop(1, rgba(cs, 0));
      q.save(); q.beginPath(); disc(x, y, r); q.clip(); q.beginPath(); q.rect(x - r * 2, y - r * 2, r * 4, r * 4); disc(x + r * 0.13, y - r * 0.36, r * 1.03); q.fillStyle = rg; q.fill('evenodd'); q.restore();
    }
    const ug = q.createLinearGradient(0, base - h * 0.3, 0, base); ug.addColorStop(0, rgba(K[3], 0)); ug.addColorStop(1, rgba(K[3], 0.85)); q.fillStyle = ug; q.fillRect(cx - w, base - h * 0.3, bw, h * 0.34); // 짙은 밑면
    q.fillStyle = 'rgba(255,233,200,.3)'; q.beginPath(); q.ellipse(cx + w * 0.04, base - h * 0.13, w * 0.4, Math.max(0.6, h * 0.035), 0, 0, TAU); q.fill(); // 땅·바다에서 올라온 따뜻한 빛
    q.restore(); q.globalCompositeOperation = 'destination-out'; q.fillStyle = '#000';
    const p1 = rnd() * TAU, p2 = rnd() * TAU; q.beginPath(); q.moveTo(cx - w, base + bh); // 바닥: 평평하지만 고르지 않게
    for (let i = 0; i <= 40; i++) { const x = cx - w + bw * i / 40; q.lineTo(x, base - h * (0.05 + 0.022 * Math.sin(i * 0.9 + p1) + 0.014 * Math.sin(i * 2.3 + p2))); } q.lineTo(cx + w, base + bh); q.fill();
    for (let i = 0, n = 1 + (rnd() * 2 | 0); i < n; i++) { const sd = i % 2 ? 1 : -1; q.beginPath(); q.ellipse(cx + sd * w * (0.4 + rnd() * 0.1), base - h * (0.1 + rnd() * 0.12), w * (0.1 + rnd() * 0.07), Math.max(0.5, h * (0.012 + rnd() * 0.01)), 0, 0, TAU); q.fill(); } // 양 끝자락에 하늘이 비치는 틈 하나둘
    const bg = q.createLinearGradient(0, base - h * 0.2, 0, base - h * 0.03); bg.addColorStop(0, 'rgba(0,0,0,0)'); bg.addColorStop(1, 'rgba(0,0,0,.5)'); q.fillStyle = bg; q.fillRect(cx - w, base - h * 0.2, bw, h * 0.2); // 바닥은 하늘에 살짝만 녹아듦
    s.drawImage(cv, cx - w, base - bh, bw, bh); cv.width = cv.height = 0;
  }
  function paintClouds(s, TW, L, M, rnd, o = {}) {
    const u = L.u, hy = L.hy, tu = TW / u, K = t => M.cl.map(c => mixc(c, M.sky[2], t)), sunX = o.sunX == null ? -1e9 : o.sunX;
    const cum = (cx, base, w, h, t, lt) => { w = Math.min(w, TW * 0.6); cx = clamp(cx, w * 0.62, TW - w * 0.62); drawCumulus(s, genCumulus(cx, base, w, h, rnd), cx, base, w, h, K(t), o.res || 2, rnd, lt); };
    s.lineCap = 'round'; s.strokeStyle = '#ffffff';
    for (let i = 0, n = Math.round(M.ci * tu / 95) + 1; i < n; i++) { // 새털구름: 가늘게 쓸어 올린 붓 자국 묶음
      const len = (60 + rnd() * 110) * u, x = rnd() * Math.max(1, TW - len * 1.3), y = (0.04 + rnd() * 0.3) * L.H, rise = (3 + rnd() * 12) * u;
      for (let j = 0; j < 8; j++) {
        const oy = (rnd() - 0.5) * 6 * u, l = len * (0.45 + rnd() * 0.55), x0 = x + rnd() * len * 0.3;
        s.globalAlpha = (0.12 + rnd() * 0.3) * (0.5 + M.ci * 0.5); s.lineWidth = (0.5 + rnd() * 1.5) * u;
        s.beginPath(); s.moveTo(x0, y + oy); s.bezierCurveTo(x0 + l * 0.3, y + oy - rise * 0.1, x0 + l * 0.7, y + oy - rise * 0.5, x0 + l, y + oy - rise * (0.8 + rnd() * 0.5)); s.stroke();
      }
    }
    if (M.ci > 0.8) for (let b = 0, nb = Math.max(1, Math.round(tu / 420)); b < nb; b++) { // 높은 구름: 잔물결처럼 늘어선 작은 구름 떼
      const bx = (b + 0.15 + rnd() * 0.5) * TW / nb, by = (0.1 + rnd() * 0.14) * L.H, bw = (130 + rnd() * 90) * u;
      for (let i = 0; i < 120; i++) {
        const t = rnd(), row = (rnd() * 7 | 0), x = clamp(bx + (t - 0.5) * bw + row * 6 * u, 8 * u, TW - 8 * u), y = by + row * 3.1 * u - Math.sin(t * Math.PI) * 7 * u + (rnd() - 0.5) * u, rx = (2 + rnd() * 3.6) * u * (0.5 + Math.sin(t * Math.PI) * 0.7), ry = rx * 0.34;
        s.globalAlpha = 0.26; s.fillStyle = M.cl[2]; s.beginPath(); s.ellipse(x - rx * 0.1, y + ry * 0.5, rx, ry, 0, 0, TAU); s.fill();
        s.globalAlpha = 0.35 + rnd() * 0.4; s.fillStyle = M.cl[0]; s.beginPath(); s.ellipse(x, y, rx, ry, 0, 0, TAU); s.fill();
      }
    }
    s.globalAlpha = 1;
    if (M.oc) for (let i = 0, n = Math.max(3, Math.round(tu / 150)); i < n; i++) cum((i + 0.1 + rnd() * 0.8) * TW / n, (0.1 + rnd() * 0.26) * L.H, (150 + rnd() * 110) * u, (12 + rnd() * 9) * u, 0.16 + rnd() * 0.24, 0.42); // 흐린 날: 하늘을 가로지르는 넓고 납작한 구름 띠
    for (let i = 0, n = Math.max(2, Math.round(tu / 110)); i < n; i++) cum((i + 0.2 + rnd() * 0.6) * TW / n, hy + (1 - rnd() * 4) * u, (40 + rnd() * 55) * u, (9 + rnd() * 13) * u * (0.7 + 0.3 * M.cu), 0.55); // 수평선에 깔린 먼 구름 띠
    const heroes = o.hero != null ? [o.hero] : M.cu > 1.2 ? [0.04 + rnd() * 0.06, 0.56 + rnd() * 0.12] : M.cu > 0.5 ? [0.04 + rnd() * 0.07] : [];
    for (let i = 0, n = Math.max(1, Math.round(tu / 300)); i < n; i++) { // 중간 크기 뭉게구름 (해 앞과 주인공 구름 자리는 비워 둠)
      const cx = (i + 0.15 + rnd() * 0.7) * TW / n, w = (75 + rnd() * 60) * u, base = hy - (12 + rnd() * 18) * u, h = (24 + rnd() * 22) * u * clamp(M.cu, 0.45, 1.2);
      if (Math.abs(cx - sunX) < w * 0.5 + 16 * u || heroes.some(hp => Math.abs(hp * TW - cx) < 110 * u)) continue;
      cum(cx, base, w, h, 0.2);
    }
    for (const hp of heroes) { // 크게 솟은 주인공 구름: 해를 가리지 않게 해 왼쪽에서 끝난다
      const base = hy - (o.low ? 5 + rnd() * 3 : 20 + rnd() * 9) * u; let w = (150 + rnd() * 60) * u; if (hp * TW < sunX) w = Math.min(w, Math.max(70 * u, (sunX - 16 * u) / 1.12));
      cum(hp * TW, base, w, Math.min(base - 5 * u, (72 + rnd() * 30) * u * Math.min(M.cu, 1.25)), 0.03);
    }
    if (o.comp) for (let i = 0; i < 4; i++) { // 대회 날: 멀고 가까운 열기구 넷
      const x = TW * (0.07 + i * 0.235 + rnd() * 0.07), y = L.H * (0.1 + rnd() * 0.2), r = (3.6 + ((i * 7 + 3) % 4) * 2.3 + rnd() * 1.5) * u, cols = [['#cdf24a', '#fffbe8'], ['#ff7a62', '#fff3d6'], ['#ffd166', '#fffbe8'], ['#8fd0ff', '#fff6ea']][i];
      s.save(); s.beginPath(); s.moveTo(x - r, y); s.bezierCurveTo(x - r, y - r * 1.35, x + r, y - r * 1.35, x + r, y); s.bezierCurveTo(x + r, y + r * 0.7, x + r * 0.3, y + r * 1.25, x + r * 0.22, y + r * 1.5); s.lineTo(x - r * 0.22, y + r * 1.5); s.bezierCurveTo(x - r * 0.3, y + r * 1.25, x - r, y + r * 0.7, x - r, y); s.closePath(); s.clip();
      for (let j = 0; j < 5; j++) { s.fillStyle = cols[j % 2]; s.fillRect(x - r + j * r * 0.4, y - r * 1.2, r * 0.42, r * 3); }
      s.fillStyle = 'rgba(60,50,110,.26)'; s.fillRect(x - r, y - r * 1.2, r * 0.75, r * 3); s.fillStyle = 'rgba(255,255,255,.3)'; s.beginPath(); s.ellipse(x + r * 0.42, y - r * 0.45, r * 0.2, r * 0.42, 0.3, 0, TAU); s.fill(); s.restore();
      s.strokeStyle = 'rgba(90,64,48,.7)'; s.lineWidth = Math.max(0.4, r * 0.05); s.beginPath(); s.moveTo(x - r * 0.2, y + r * 1.5); s.lineTo(x - r * 0.16, y + r * 1.8); s.moveTo(x + r * 0.2, y + r * 1.5); s.lineTo(x + r * 0.16, y + r * 1.8); s.stroke();
      s.fillStyle = '#6a4a34'; s.fillRect(x - r * 0.2, y + r * 1.78, r * 0.4, r * 0.3); s.strokeStyle = '#ffffff';
    }
    grain(s, 0, 0, TW, hy, rnd, 0.03);
  }

  /* ---------- 바다: 먼 쪽 짙은 파랑 → 가까운 청록. 수평선 가까이는 가늘고 긴 띠, 아래는 넓고 옅은 물결 면. 먼 곶과 등대·섬·돛단배 ---------- */
  const house = (s, P, x, y, w, h, rf) => { // 흰 벽(왼쪽 면은 그늘)·붉은 지붕·창 두 개
    s.fillStyle = P.wall[1]; s.fillRect(x - w / 2, y - h, w * 0.42, h); s.fillStyle = P.wall[0]; s.fillRect(x - w * 0.08, y - h, w * 0.58, h);
    s.fillStyle = P.roof[1]; s.beginPath(); s.moveTo(x - w * 0.58, y - h); s.lineTo(x - w * 0.3, y - h - rf); s.lineTo(x - w * 0.08, y - h); s.fill();
    s.fillStyle = P.roof[0]; s.beginPath(); s.moveTo(x - w * 0.08, y - h); s.lineTo(x - w * 0.3, y - h - rf); s.lineTo(x + w * 0.4, y - h - rf); s.lineTo(x + w * 0.58, y - h); s.fill();
    s.fillStyle = '#3b4468'; s.fillRect(x + w * 0.1, y - h * 0.7, w * 0.14, h * 0.33); s.fillRect(x + w * 0.32, y - h * 0.7, w * 0.14, h * 0.33);
  };
  // 물 건너 산맥. 한 폭을 넘어서는 능선을 반대쪽에도 그려 추적 카메라가 끝을 지나도 이어진다.
  function ridgeLine(s, W, L, M, rnd) {
    const { hy, u } = L, night = M.night;
    const facet = (col, coords) => {
      s.fillStyle = col; s.beginPath();
      for (const [x, y] of coords) s.lineTo(x, y);
      s.closePath(); s.fill();
    };
    for (let layer = 0; layer < 3; layer++) {
      const n = Math.max(3, Math.ceil(W / ((110 - 17 * layer) * u))), w = W / n;
      const col = (night ? ['#735595', '#443979', '#1e2d5f'] : ['#a4bcd6', '#6383ad', '#296679'])[layer];
      for (let i = 0; i < n; i++) {
        const center = (i + rnd() * 0.65) * w, height = (night ? 25 : 57) * u * (1 - layer * 0.34) * (0.5 + 0.5 * rnd());
        for (const off of [-W, 0, W]) {
          const x = center + off; if (x < -w || x > W + w) continue;
          s.save(); s.translate(x, hy + 1); s.scale(w, height);
          facet(col, [[-1, 0], [-.51, -.45], [-.35, -.51], [-.12, -.88], [0, -1], [.29, -.7], [.39, -.64], [.97, 0]]);
          facet(night ? '#15195730' : '#1839613a', [[-1, 0], [-.51, -.45], [-.35, -.51], [-.12, -.88], [0, -1], [-.07, -.65], [.1, -.3], [-.37, -.44], [-.26, -.15]]);
          if (!night && layer < 2) {
            facet('#f8f8ff', [[0, -1], [.29, -.7], [.34, -.67], [.15, -.76], [.17, -.68], [.08, -.75], [-.03, -.59], [-.04, -.81]]);
            facet('#ceddee', [[0, -1], [-.12, -.88], [-.29, -.61], [-.14, -.74], [-.16, -.62], [-.03, -.77]]);
          }
          s.restore();
        }
      }
    }
    if (night) {
      // 건너편 마을의 창과 수면에 끊겨 비치는 불빛.
      for (let i = 0; i < W / (4 * u); i++) {
        const x = rnd() * W;
        if (Math.cos(TAU * x * 3 / W) < -.45) continue;
        s.fillStyle = i % 2 ? '#ffdc95' : '#ffac82'; s.fillRect(x, hy - (1 + rnd() * 2) * u, 1.4 * u, u);
        s.fillStyle = '#ffcc8266'; for (let k = 0; k < 5; k++) s.fillRect(x + rnd() * 3 * u, hy + rnd() * 8 * u, (1 + rnd() * 3) * u, 0.7 * u);
      }
    } else {
      const mist = s.createLinearGradient(0, hy - 30 * u, 0, hy);
      mist.addColorStop(0, 'rgba(243,249,255,0)'); mist.addColorStop(1, 'rgba(223,250,255,.36)');
      s.fillStyle = mist; s.fillRect(0, hy - 30 * u, W, 30 * u);
    }
  }
  function paintSea(s, TW, L, M, P, rnd, A = A0) {
    const u = L.u, hy = L.hy, yb = L.far.base + L.far.amp + 4 * u, g = s.createLinearGradient(0, hy, 0, yb);
    g.addColorStop(0, M.sea[0]); g.addColorStop(0.5, M.sea[1]); g.addColorStop(1, M.sea[2]);
    s.fillStyle = g; s.fillRect(0, hy, TW, yb - hy);
    s.lineCap = 'round';
    for (let i = 0, n = Math.round(TW / u * 0.14); i < n; i++) {
      const t = Math.pow(rnd(), 2.2), y = hy + 1.1 * u + t * (yb - hy) * 0.75, len = (26 + rnd() * 110) * u * (1 - t * 0.5), x = rnd() * TW;
      s.strokeStyle = rnd() < 0.5 ? mixc(M.sea[2], '#ffffff', 0.5) : M.sea[0]; s.globalAlpha = 0.1 + rnd() * 0.2; s.lineWidth = (0.35 + rnd() * 0.5 + t * 0.8) * u;
      for (const dx of [0, -TW]) { s.beginPath(); s.moveTo(x + dx, y); s.lineTo(x + dx + len, y); s.stroke(); }
    }
    for (let i = 0, n = Math.round(TW / u / 90); i < n; i++) {
      const t = 0.35 + rnd() * 0.65, y = hy + t * (yb - hy), x = rnd() * TW, rx = (24 + rnd() * 40) * u, ry = (0.8 + rnd() * 1.6) * u;
      s.fillStyle = rnd() < 0.5 ? mixc(M.sea[2], '#ffffff', 0.35) : M.sea[0]; s.globalAlpha = 0.1 + rnd() * 0.1; for (const dx of [0, -TW, TW]) { s.beginPath(); s.ellipse(x + dx, y, rx, ry, 0, 0, TAU); s.fill(); }
    }
    s.globalAlpha = 1;
    if (M.alpine || M.night) return ridgeLine(s, TW, L, M, rnd);
    // 아주 먼 육지(옅게) → 곶과 등대 → 섬
    const hazeC = mixc(M.sea[0], M.sky[3], 0.62), far = TW * (0.1 + rnd() * 0.5), fw = TW * (0.22 + rnd() * 0.15), cl = P.cliff, landC = [mixc(P.far[0], hazeC, 0.3), mixc(P.far[1], hazeC, 0.35)];
    s.fillStyle = hazeC; s.beginPath(); s.moveTo(far, hy + 0.5); for (let i = 0; i <= 20; i++) { const t = i / 20; s.lineTo(far + fw * t, hy - Math.sin(t * Math.PI) * (2.5 + Math.sin(t * 17 + far) * 1.2 + Math.sin(t * 7) * 1) * u); } s.lineTo(far + fw, hy + 0.5); s.fill();
    const dir = rnd() < 0.5 ? 1 : -1, hw = Math.min(TW * 0.4, (95 + rnd() * 60) * u), hx0 = clamp(TW * (0.12 + rnd() * 0.7), hw + 8 * u, TW - hw - 8 * u), hh = (9 + rnd() * 5) * u, lh = rnd() < 0.8; // 곶: 한쪽 끝이 절벽
    if (A.type !== 'cliff') {
      const top = t => hy - hh * sstep(clamp(t / 0.22, 0, 1)) * (0.5 + 0.5 * sstep(clamp((t - 0.15) / 0.55, 0, 1))) * (1 - 0.08 * Math.sin(t * 9)) + (t > 0.97 ? (t - 0.97) * 30 * hh : 0);
      const lgd = s.createLinearGradient(0, hy - hh, 0, hy); lgd.addColorStop(0, landC[0]); lgd.addColorStop(1, landC[1]);
      s.fillStyle = lgd; s.beginPath(); s.moveTo(hx0, hy + 0.5); for (let i = 0; i <= 30; i++) { const t = i / 30; s.lineTo(hx0 + dir * hw * t, top(t)); } s.lineTo(hx0 + dir * hw, hy + 0.5); s.fill();
      const cg = s.createLinearGradient(0, hy - hh, 0, hy); cg.addColorStop(0, dir > 0 ? cl[0] : cl[1]); cg.addColorStop(1, mixc(cl[1], hazeC, 0.3)); // 절벽 면
      s.fillStyle = cg; s.beginPath(); s.moveTo(hx0 + dir * hw * 0.8, top(0.8) + 1.6 * u); s.lineTo(hx0 + dir * hw * 0.97, top(0.97) + 0.8 * u); s.lineTo(hx0 + dir * hw * 1.02, hy + 0.5); s.lineTo(hx0 + dir * hw * 0.7, hy + 0.5); s.fill();
      s.fillStyle = 'rgba(255,255,255,.85)'; s.fillRect(Math.min(hx0, hx0 + dir * hw * 1.04), hy + 0.2 * u, hw * 1.04, 0.9 * u); // 곶 아래 흰 파도
      if (lh && A.type !== 'head') { // 먼 등대: 흰 탑(왼쪽은 그늘), 붉은 지붕. 등대 홀에서는 가까운 큰 등대가 주인공이라 그리지 않음
        const lx = hx0 + dir * hw * 0.88, ly = top(0.88) + 0.6 * u, w = 2.3 * u, h = 8.5 * u;
        s.fillStyle = P.wall[0]; s.beginPath(); s.moveTo(lx - w / 2, ly); s.lineTo(lx - w * 0.34, ly - h); s.lineTo(lx + w * 0.34, ly - h); s.lineTo(lx + w / 2, ly); s.fill();
        s.fillStyle = P.wall[1]; s.beginPath(); s.moveTo(lx - w / 2, ly); s.lineTo(lx - w * 0.34, ly - h); s.lineTo(lx - w * 0.02, ly - h); s.lineTo(lx - w * 0.05, ly); s.fill();
        s.fillStyle = P.roof[0]; s.fillRect(lx - w * 0.4, ly - h * 0.62, w * 0.8, h * 0.13);
        s.fillStyle = '#2c3350'; s.fillRect(lx - w * 0.3, ly - h - 1.5 * u, w * 0.6, 1.6 * u); s.fillStyle = '#fff6c8'; s.fillRect(lx, ly - h - 1.3 * u, w * 0.24, 1.1 * u);
        s.fillStyle = P.roof[0]; s.beginPath(); s.moveTo(lx - w * 0.42, ly - h - 1.5 * u); s.lineTo(lx, ly - h - 3.2 * u); s.lineTo(lx + w * 0.42, ly - h - 1.5 * u); s.fill();
        house(s, P, lx - dir * 4.5 * u, ly + 0.4 * u, 3.6 * u, 2.2 * u, 1.6 * u); // 등대지기 집
      }
    } else { // 흰 절벽: 바다로 뻗은 곶. 물결치는 풀 지붕 아래로 흰 절벽이 바다까지 떨어지고, 봉우리는 수평선 위로 솟는다
      const x0 = (0.54 + rnd() * 0.1) * (A.sw || TW / 2.4), cw = Math.min(TW - x0 - 10 * u, (250 + rnd() * 70) * u), ch = (24 + rnd() * 8) * u, ph = rnd() * 6, N = 60, X = t => x0 + cw * t;
      const top = t => hy - ch * sstep(clamp(t / 0.035, 0, 1)) * (0.6 + 0.4 * Math.pow(Math.abs(Math.sin(t * 10 + ph)), 0.8)) * (1 - sstep(clamp((t - 0.5) / 0.5, 0, 1)));
      const cg = s.createLinearGradient(0, hy - ch, 0, hy); cg.addColorStop(0, cl[0]); cg.addColorStop(1, mixc(cl[0], cl[1], 0.45));
      s.fillStyle = cg; s.beginPath(); s.moveTo(X(0), hy + 0.5); for (let i = 0; i <= N; i++) s.lineTo(X(i / N), top(i / N)); s.lineTo(X(1), hy + 0.5); s.fill();
      s.save(); s.clip();
      for (let j = -1; j < 5; j++) { // 봉우리 사이 골마다 그늘진 면
        const t = ((j + 1) * Math.PI - ph) / 10; if (t < 0.01 || t > 0.8) continue; const x = X(t), w = (7 + rnd() * 7) * u, yt = top(t);
        s.fillStyle = rgba(cl[1], 0.8); s.beginPath(); s.moveTo(x - 1.5 * u, yt); s.lineTo(x + w * 0.55, top(t + w * 0.55 / cw) + 1.5 * u); s.lineTo(x + w, hy + 1); s.lineTo(x - 4 * u, hy + 1); s.fill();
      }
      s.strokeStyle = rgba(cl[1], 0.5); s.lineWidth = 0.6 * u; s.beginPath(); for (let i = 0; i < 26; i++) { const t = rnd() * 0.8, x = X(t), y1 = top(t) + (3 + rnd() * 6) * u; s.moveTo(x, y1); s.lineTo(x + (rnd() - 0.5) * u, y1 + (3 + rnd() * 9) * u); } s.stroke(); // 세로로 깎인 결
      s.restore();
      s.fillStyle = landC[0]; s.beginPath(); s.moveTo(X(0), top(0)); for (let i = 0; i <= N; i++) s.lineTo(X(i / N), top(i / N) - 0.4 * u); // 풀 지붕: 아랫단이 들쭉날쭉
      for (let i = N; i >= 0; i--) { const t = i / N; s.lineTo(X(t), top(t) + (t < 0.03 ? 0 : (2.2 + 1.3 * Math.sin(t * 55 + ph) + ch / u * 0.12 * sstep(clamp((t - 0.45) / 0.3, 0, 1))) * u)); } s.fill();
      s.strokeStyle = rgba(P.farHi, 0.9); s.lineWidth = 0.8 * u; s.beginPath(); for (let i = 1; i <= N; i++) { const t = i / N; i > 1 ? s.lineTo(X(t), top(t) + 0.3 * u) : s.moveTo(X(t), top(t) + 0.3 * u); } s.stroke();
      s.fillStyle = 'rgba(255,255,255,.9)'; s.fillRect(X(0) - 3 * u, hy + 0.1 * u, cw * 0.8, 1.1 * u); s.fillStyle = 'rgba(255,255,255,.55)'; for (let i = 0; i < 9; i++) s.fillRect(X(rnd() * 0.75) - 4 * u, hy + (1.6 + rnd() * 2.2) * u, (4 + rnd() * 9) * u, 0.6 * u); // 절벽 아래 부서지는 파도
    }
    for (let i = 0, n = 1 + (rnd() * 2 | 0); i < n; i++) { // 섬
      const iw = (26 + rnd() * 36) * u, ix = clamp(hx0 - dir * (hw * 0.5 + (40 + rnd() * 120) * u + i * 70 * u), iw, TW - iw), ih = (3.5 + rnd() * 4) * u, col = mixc(landC[1], hazeC, 0.35 + i * 0.2);
      s.fillStyle = col; s.beginPath(); s.moveTo(ix - iw / 2, hy + 0.5); s.bezierCurveTo(ix - iw * 0.3, hy - ih * 1.3, ix + iw * 0.05, hy - ih * 0.6, ix + iw * 0.2, hy - ih); s.bezierCurveTo(ix + iw * 0.35, hy - ih * 1.1, ix + iw * 0.45, hy - ih * 0.2, ix + iw / 2, hy + 0.5); s.fill();
      s.fillStyle = 'rgba(255,255,255,.7)'; s.fillRect(ix - iw / 2, hy + 0.2 * u, iw, 0.7 * u);
    }
    for (let i = 0, n = 1 + (rnd() * 2 | 0); i < n; i++) { // 돛단배
      const bx = (0.08 + rnd() * 0.84) * TW, by = hy + (2.5 + rnd() * 5) * u, bs = (1.6 + (by - hy) / u * 0.22) * u;
      s.fillStyle = '#fffdf4'; s.beginPath(); s.moveTo(bx, by - bs * 2.6); s.lineTo(bx + bs * 1.3, by - bs * 0.3); s.lineTo(bx, by - bs * 0.3); s.fill();
      s.fillStyle = '#e9e2ee'; s.beginPath(); s.moveTo(bx - bs * 0.15, by - bs * 2.2); s.lineTo(bx - bs * 0.15, by - bs * 0.3); s.lineTo(bx - bs * 0.95, by - bs * 0.3); s.fill();
      s.fillStyle = '#3a4468'; s.fillRect(bx - bs * 1.1, by - bs * 0.25, bs * 2.4, bs * 0.35); s.fillStyle = 'rgba(255,255,255,.5)'; s.fillRect(bx - bs * 2.6, by + bs * 0.2, bs * 2, 0.6 * u);
    }
    s.fillStyle = rgba(M.sky[3], 0.42); s.fillRect(0, hy - 0.4 * u, TW, 1.2 * u); // 수평선의 밝은 띠
    grain(s, 0, hy - 16 * u, TW, yb - hy + 16 * u, rnd, 0.035);
  }

  /* ---------- 언덕·나무: 능선은 타일 폭에 딱 맞는 물결의 합(이어 붙여도 끊기지 않음) ---------- */
  function ridge(which, TW, L, rnd) {
    const lam = { far: [560, 310, 180], mid: [450, 250, 140, 80], near: [480, 270, 150, 90] }[which], wt = [0.52, 0.3, 0.2, 0.1], b = L[which];
    const hs = lam.map((l, i) => [Math.max(1, Math.round(TW / (l * L.u))), wt[i], rnd() * TAU]);
    return x => { let v = 0; for (const [n, w, p] of hs) v += w * Math.sin(TAU * n * x / TW + p); return b.base - b.amp * v; };
  }
  const poly = (s, TW, ry, dy, step) => { for (let x = 0; x <= TW + step; x += step) x ? s.lineTo(x, ry(x) + dy) : s.moveTo(x, ry(x) + dy); };
  // 언덕 몸: 위는 햇빛 색, 아래는 그늘 색. 그 위에 ① 비탈을 따라 누운 큰 면(해 쪽 비탈은 밝게, 반대쪽은 차갑게. 가장자리가 또렷한 두세 톤)
  // ② 드문드문 끝이 가는 붓 자국(굵고 짧은 획 위에 가늘고 긴 획) ③ 넓은 구름 그늘 ④ 능선의 테두리 빛
  function hillBody(s, TW, ry, top, bot, col, hi, lo, o, rnd, u, inside) {
    const D = Math.max(1, Math.min(bot - top, o.vis || 1e9)), g = s.createLinearGradient(0, top, 0, top + D); g.addColorStop(0, col[0]); g.addColorStop(0.35, mixc(col[0], col[1], 0.45)); g.addColorStop(1, col[1]);
    s.save(); s.beginPath(); s.moveTo(0, bot); for (let x = 0; x <= TW + 2 * u; x += 2 * u) s.lineTo(x, ry(x)); s.lineTo(TW + 2 * u, bot); s.closePath(); s.fillStyle = g; s.fill(); s.clip();
    const st = 5 * u, runs = [], litC = mixc(col[0], hi, 0.6), shC = mixc(mixc(col[0], col[1], 0.6), lo, 0.4); let x1 = 0, sg = 0;
    for (let x = 0; x <= TW + st; x += st) { const sl = (ry(x + st) - ry(x)) / st, g2 = x > TW ? 9 : sl > 0.03 ? 1 : sl < -0.03 ? -1 : 0; if (g2 !== sg) { if (sg && x - x1 > 12 * u) runs.push([x1, x, sg]); x1 = x; sg = g2; } }
    for (const [a, b, sgn] of runs) { // 비탈 면: 능선에서 아래로 처진 렌즈 모양
      const dep = D * (sgn > 0 ? 0.2 + rnd() * 0.2 : 0.28 + rnd() * 0.24), n = Math.max(4, Math.round((b - a) / (6 * u)));
      s.fillStyle = sgn > 0 ? litC : shC; s.globalAlpha = sgn > 0 ? 0.85 : 0.6; s.beginPath();
      for (let i = 0; i <= n; i++) { const x = a + (b - a) * i / n; i ? s.lineTo(x, ry(x) - 1) : s.moveTo(x, ry(x) - 1); }
      for (let i = n; i >= 0; i--) { const t = i / n, x = a + (b - a) * t, e = Math.pow(Math.sin(Math.PI * t), 0.7); s.lineTo(x + sgn * dep * 0.6 * e, ry(x) + dep * e); }
      s.fill();
    }
    for (let i = 0, n = Math.max(2, Math.round(TW / u / 130)); i < n; i++) { // 비탈 아래쪽의 접힌 면: 능선과 나란히
      const a = rnd() * TW, w = (40 + rnd() * 70) * u, d0 = D * (0.3 + rnd() * 0.4), th = D * (0.08 + rnd() * 0.12), li = rnd() < 0.5, m = 10;
      s.fillStyle = li ? litC : shC; s.globalAlpha = li ? 0.5 : 0.42; s.beginPath();
      for (let j = 0; j <= m; j++) { const x = a + w * j / m; j ? s.lineTo(x, ry(x) + d0) : s.moveTo(x, ry(x) + d0); }
      for (let j = m; j >= 0; j--) { const t = j / m, x = a + w * t; s.lineTo(x, ry(x) + d0 + th * Math.sin(Math.PI * t)); }
      s.fill();
    }
    for (let i = 0, n = Math.max(2, Math.round(TW / u / 170)); i < n; i++) { // 넓은 구름 그늘과 햇빛 든 자리
      const x = rnd() * TW, y = top + (0.25 + rnd() * 0.5) * D, rx = (50 + rnd() * 70) * u, ry2 = Math.max(0, (0.12 + rnd() * 0.14) * D), dark = i % 2 === 0;
      s.globalAlpha = 1; s.fillStyle = rgba(dark ? lo : hi, dark ? 0.3 : 0.24); s.beginPath(); s.ellipse(x, y, rx, ry2, -0.05, 0, TAU); s.fill();
    }
    s.lineCap = 'round';
    for (let i = 0, n = Math.round(TW / u * o.dens * 0.42); i < n; i++) {
      const len = (6 + rnd() * 15) * u * o.sl, x = rnd() * (TW - len), d = Math.pow(rnd(), 1.5) * D * 0.95 + o.lw * u * 0.4, f = 1 - Math.min(1, d / D) * 0.75;
      const ya = ry(x), yb = ry(x + len), y1 = ya + d, y2 = y1 + (yb - ya) * f, sun = (yb - ya) / len > 0.02, r = rnd(), w = o.lw * u * (0.5 + rnd());
      s.strokeStyle = sun ? (r < 0.65 ? hi : col[0]) : (r < 0.6 ? lo : col[1]); s.globalAlpha = 0.2 + rnd() * 0.3;
      s.lineWidth = w * 0.55; s.beginPath(); s.moveTo(x, y1); s.quadraticCurveTo(x + len / 2, (y1 + y2) / 2 - len * 0.05, x + len, y2); s.stroke();
      s.lineWidth = w * 1.3; s.beginPath(); s.moveTo(x + len * 0.22, lerp(y1, y2, 0.22) - len * 0.018); s.quadraticCurveTo(x + len / 2, (y1 + y2) / 2 - len * 0.045, x + len * 0.7, lerp(y1, y2, 0.7) - len * 0.02); s.stroke();
    }
    // 능선: 해 쪽으로 기운 곳은 밝은 테두리 빛, 반대쪽은 옅은 그늘
    for (const sun of [1, 0]) {
      s.strokeStyle = sun ? hi : lo; s.globalAlpha = sun ? 0.8 : 0.3; s.lineWidth = (sun ? 1.5 : 2) * u * o.sl; s.beginPath(); let on = false;
      for (let x = 0; x <= TW; x += 3 * u) { const y = ry(x), hit = (ry(x + 3 * u) - y > 0.05 * u) === !!sun; if (hit) { on ? s.lineTo(x, y + 0.9 * u) : s.moveTo(x, y + 0.9 * u); } on = hit; }
      s.stroke();
    }
    s.globalAlpha = 1; if (inside) inside();
    s.restore();
  }
  // 활엽수: 들쭉날쭉한 실루엣(크기·자리가 제각각인 덩어리 8~12개) → 중간 톤 → 오른쪽 위에 모인 밝은 면 두 덩이. 큰 나무는 갈라진 줄기가 보인다
  // kind 'poplar' = 키 큰 미루나무. 그림자는 왼쪽으로 길게
  function broadleaf(s, x, y, r, K, rnd, sh, kind) {
    const tall = kind === 'poplar', rx = r * (tall ? 0.5 : 1), ryy = r * (tall ? 1.7 : 0.84), cy = y - r * 0.44 - ryy, n = 8 + (rnd() * 5 | 0), lobes = [[x, cy, Math.min(rx, ryy) * 0.8]], disc = (a, b, q) => { s.moveTo(a + q, b); s.arc(a, b, q, 0, TAU); };
    if (sh) { s.fillStyle = sh; s.beginPath(); s.ellipse(x - r * 1.45, y + r * 0.08, r * 1.75, r * 0.26, 0.04, 0, TAU); s.fill(); }
    s.strokeStyle = K[3]; s.lineWidth = Math.max(0.7, r * 0.15); s.lineCap = 'round'; s.beginPath(); s.moveTo(x, y + r * 0.05); s.lineTo(x + r * 0.05, cy + ryy * 0.4);
    if (!tall && r > 4) { s.moveTo(x + r * 0.02, y - r * 0.36); s.lineTo(x - r * 0.4, cy + ryy * 0.3); s.moveTo(x + r * 0.03, y - r * 0.46); s.lineTo(x + r * 0.44, cy + ryy * 0.25); }
    s.stroke();
    if (tall) lobes.push([x, cy - ryy * 0.5, rx * 0.62], [x, cy + ryy * 0.48, rx * 0.74]);
    for (let i = 0; i < n; i++) { const a = (i + rnd() * 0.8) / n * TAU, d = 0.5 + rnd() * 0.34; lobes.push([x + Math.cos(a) * rx * d, cy + Math.sin(a) * ryy * d, r * (0.3 + rnd() * 0.24) * (tall ? 0.6 : 1)]); }
    s.save(); s.beginPath(); for (const [a, b, q] of lobes) disc(a, b, q); s.fillStyle = K[0]; s.fill(); s.clip();
    s.beginPath(); for (const [a, b, q] of lobes) if (b < cy + ryy * 0.4 || a > x + rx * 0.1) disc(a + q * 0.2, b - q * 0.24, q * 0.84); s.fillStyle = K[1]; s.fill();
    s.beginPath(); for (const [ox, oy, k2, m] of [[0.3, -0.36, 0.3, 4], [-0.28, -0.54, 0.19, 2]]) for (let j = 0; j < m; j++) disc(x + rx * (ox + (rnd() - 0.5) * 0.42), cy + ryy * (oy + (rnd() - 0.5) * 0.3), r * k2 * (0.65 + rnd() * 0.5) * (tall ? 0.6 : 1));
    s.fillStyle = K[2]; s.fill();
    if (r > 4) { s.fillStyle = K[1]; s.globalAlpha = 0.7; for (let i = 0; i < 6; i++) { const a = 2 + rnd() * 2.6, d = rnd() * 0.75; s.beginPath(); s.ellipse(x + Math.cos(a) * rx * d, cy + Math.sin(a) * ryy * d + ryy * 0.5, r * 0.15, r * 0.08, -0.6, 0, TAU); s.fill(); } s.globalAlpha = 1; } // 그늘 쪽의 잎 붓 자국
    s.restore();
  }
  // 소나무: 층층이 처진 가지, 오른쪽 면만 밝게. 크게 그릴 때는 층을 늘리고 아랫단을 들쭉날쭉하게
  function pine(s, x, y, r, K, rnd, sh, big) {
    const h = r * 3.3, n = big ? 6 : 4, dj = 0.8 / n;
    if (sh) { s.fillStyle = sh; s.beginPath(); s.ellipse(x - r * 1.5, y + r * 0.06, r * 1.7, r * 0.2, 0.04, 0, TAU); s.fill(); }
    s.strokeStyle = K[3]; s.lineWidth = Math.max(0.7, r * 0.14); s.lineCap = 'butt'; s.beginPath(); s.moveTo(x, y); s.lineTo(x, y - h * 0.3); s.stroke();
    for (let j = 0; j < n; j++) {
      const yb = y - h * (0.13 + dj * j), ya = yb - h * (0.4 - j * 0.03) * (big ? 0.74 : 1), w = r * (1 - 0.8 / n * j) * (0.92 + rnd() * 0.16), lean = (rnd() - 0.5) * r * 0.12, sag = h * (big ? 0.035 : 0.07);
      s.fillStyle = K[0]; s.beginPath(); s.moveTo(x - w, yb); s.quadraticCurveTo(x - w * 0.3, yb - h * 0.12, x + lean, ya); s.quadraticCurveTo(x + w * 0.3, yb - h * 0.12, x + w, yb);
      if (big) for (let i = 5; i >= 0; i--) { const xa = x - w + w * 2 * (i + 0.5) / 6, xb = x - w + w * 2 * i / 6; s.quadraticCurveTo(xa, yb - sag * 2.2, xb, yb + (i % 2 ? sag : 0)); } else s.quadraticCurveTo(x, yb - sag, x - w, yb);
      s.fill();
      s.fillStyle = K[1]; s.beginPath(); s.moveTo(x + lean, ya); s.quadraticCurveTo(x + w * 0.3, yb - h * 0.12, x + w, yb); s.quadraticCurveTo(x + w * 0.5, yb - h * 0.06, x + w * 0.12, yb - h * 0.05); s.fill();
      s.fillStyle = K[2]; s.globalAlpha = 0.85; s.beginPath(); s.moveTo(x + lean + w * 0.12, ya + h * 0.07); s.quadraticCurveTo(x + w * 0.42, yb - h * 0.11, x + w, yb); s.quadraticCurveTo(x + w * 0.62, yb - h * 0.06, x + w * 0.5, yb - h * 0.09); s.fill(); s.globalAlpha = 1;
    }
  }
  // 해송: 바닷바람에 한쪽으로 휜 줄기 + 납작한 잎 뭉치 몇 층(윗면만 밝게)
  function seapine(s, x, y, r, K, rnd, sh, big) {
    const h = r * 2.9, lean = -r * (0.45 + rnd() * 0.5), tx = x + lean, ty = y - h * 0.8;
    if (sh) { s.fillStyle = sh; s.beginPath(); s.ellipse(x - r * 1.5, y + r * 0.06, r * 1.8, r * 0.2, 0.04, 0, TAU); s.fill(); }
    s.strokeStyle = K[3]; s.lineCap = 'round';
    for (const [w, k2] of [[0.2, 0.55], [0.13, 1]]) { s.lineWidth = Math.max(0.7, r * w); s.beginPath(); s.moveTo(x, y); s.quadraticCurveTo(x + lean * 0.05, y - h * 0.45 * k2, lerp(x, tx, k2 * k2), lerp(y, ty, k2)); s.stroke(); } // 밑동은 굵게
    const pads = [[lean * 1.05, -h * 0.9, r * 1.15, r * 0.42], [lean * 0.5 + r * 0.6, -h * 0.72, r * 0.7, r * 0.27], [lean * 1.5 - r * 0.3, -h * 0.68, r * 0.66, r * 0.25]]; if (big) pads.push([lean * 0.8 - r * 0.9, -h * 0.5, r * 0.5, r * 0.2], [lean * 1.25, -h * 1.02, r * 0.62, r * 0.24]);
    s.lineWidth = Math.max(0.5, r * 0.07); s.beginPath(); for (const [dx, dy] of pads) { s.moveTo(lerp(x, tx, 0.8), lerp(y, ty, 0.8)); s.lineTo(x + dx, y + dy + r * 0.1); } s.stroke();
    for (const [dx, dy, rx, ry2] of pads) {
      const px = x + dx, py = y + dy;
      s.fillStyle = K[0]; s.beginPath(); s.ellipse(px, py, rx, ry2, -0.08, 0, TAU); s.fill();
      s.fillStyle = K[1]; s.beginPath(); s.ellipse(px + rx * 0.06, py - ry2 * 0.3, rx * 0.9, ry2 * 0.68, -0.08, 0, TAU); s.fill();
      s.fillStyle = K[2]; s.beginPath(); s.ellipse(px + rx * 0.3, py - ry2 * 0.52, rx * 0.5, ry2 * 0.34, -0.08, 0, TAU); s.fill();
      if (big) { s.strokeStyle = K[0]; s.lineWidth = r * 0.04; s.beginPath(); for (let i = 0; i < 14; i++) { const a = Math.PI * (0.08 + 0.84 * i / 13), ex = px + Math.cos(a) * rx, ey = py + Math.sin(a) * ry2; s.moveTo(ex, ey - ry2 * 0.1); s.lineTo(ex + Math.cos(a) * r * 0.08, ey + r * 0.1); } s.stroke(); s.strokeStyle = K[3]; } // 아랫단의 솔잎
    }
  }
  // 먼 해안: 굽이진 물가(안으로 굽은 만은 모래밭이 넓다) → 흰 파도선 → 낮은 풀밭과 점 같은 나무. 절벽 홀은 모래밭 없이 풀밭 끝이 곧 벼랑
  function paintCoast(s, TW, L, M, P, rnd, A = A0) {
    const u = L.u, ry = ridge('far', TW, L, rnd), bot = L.mid.base + L.mid.amp + 4 * u, K = P.tree(1.8), lo = L.far.base - L.far.amp, cliff = A.type === 'cliff', dune = A.type === 'dunes';
    const bw = x => (dune ? 3.2 : 1.8) * u + (ry(x) - lo) * (dune ? 0.7 : 0.5);
    hillBody(s, TW, ry, lo, bot, P.far, P.farHi, P.far[1], { dens: 0.5, lw: 1.1, sl: 1.3, vis: 16 * u }, rnd, u, () => {
      if (cliff) { s.strokeStyle = rgba(P.far[1], 0.85); s.lineWidth = 1.6 * u; s.beginPath(); poly(s, TW, ry, 0.9 * u, 3 * u); s.stroke(); return; }
      s.fillStyle = P.sandFar; s.beginPath(); s.moveTo(0, ry(0) - 1); for (let x = 0; x <= TW + 3 * u; x += 3 * u) s.lineTo(x, ry(x) - 1); for (let x = TW + 3 * u; x >= 0; x -= 3 * u) s.lineTo(x, ry(x) + bw(x)); s.fill();
      s.strokeStyle = rgba(mixc(P.sandFar, M.sea[1], 0.4), 0.75); s.lineWidth = 0.9 * u; s.beginPath(); poly(s, TW, ry, 0.7 * u, 3 * u); s.stroke(); // 젖은 모래
    });
    if (!cliff) {
      s.strokeStyle = 'rgba(255,255,255,.92)'; s.lineWidth = 1.1 * u; s.beginPath(); poly(s, TW, ry, -0.2 * u, 3 * u); s.stroke();
      s.setLineDash([10 * u, 7 * u, 4 * u, 9 * u]); s.strokeStyle = 'rgba(255,255,255,.5)'; s.lineWidth = 0.8 * u; s.beginPath(); poly(s, TW, ry, -2.6 * u, 3 * u); s.stroke(); s.setLineDash([]);
    }
    for (let i = 0, n = TW / u / 15; i < n; i++) {
      if (rnd() < 0.45) { rnd(); rnd(); rnd(); continue; }
      const x = 4 * u + rnd() * (TW - 8 * u), y = ry(x) + (cliff ? 3.5 * u : bw(x) + 1.5 * u) + rnd() * 6 * u, r = (1.3 + rnd() * 1.5) * u;
      s.fillStyle = K[0]; s.beginPath(); s.arc(x, y - r, r, 0, TAU); s.arc(x + r * 1.1, y - r * 0.7, r * 0.7, 0, TAU); s.fill();
      s.fillStyle = K[2]; s.globalAlpha = 0.75; s.beginPath(); s.arc(x + r * 0.35, y - r * 1.3, r * 0.55, 0, TAU); s.fill(); s.globalAlpha = 1;
    }
    grain(s, 0, L.far.base - L.far.amp - 8 * u, TW, bot - L.far.base + L.far.amp + 8 * u, rnd, 0.035);
  }
  const FLOWERS = ['#ffffff', '#ffe46a', '#ff9db6', '#c9a8ff', '#ff8a66'];
  function flowers(s, x, y, rx, ry2, n, r, rnd, cols) { for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()); s.fillStyle = cols[rnd() * cols.length | 0]; s.beginPath(); s.arc(x + Math.cos(a) * d * rx, y + Math.sin(a) * d * ry2, r * (0.7 + rnd() * 0.6), 0, TAU); s.fill(); } }
  // 나무 한 그루: p 0 활엽수 · 1 소나무 · 2 낮은 덤불 · 3 미루나무 · 4 해송
  const tree = (s, t, K, Kp, rnd, sh) => { const [x, y, r, p] = t; if (p === 1) pine(s, x, y, r * 0.78, Kp, rnd, sh); else if (p === 4) seapine(s, x, y, r * 0.95, Kp, rnd, sh); else broadleaf(s, x, p === 2 ? y + r * 0.7 : y, p === 3 ? r * 0.85 : r, K, rnd, sh, p === 3 ? 'poplar' : ''); };
  // 바닷가 억새 포기: 한 뿌리에서 바람 쪽으로 휜 잎 여러 가닥
  const marram = (s, x, y, h, col, rnd) => { s.strokeStyle = col; s.lineCap = 'round'; s.beginPath(); for (let j = 0, m = 4 + (rnd() * 3 | 0); j < m; j++) { const a = (j - (m - 1) / 2) * 0.32 - 0.25 + (rnd() - 0.5) * 0.2; s.moveTo(x + (rnd() - 0.5) * h * 0.2, y); s.quadraticCurveTo(x + Math.sin(a) * h * 0.4, y - h * 0.7, x + Math.sin(a) * h * 0.9 - h * 0.25, y - h * (0.75 + rnd() * 0.4)); } s.stroke(); };
  // 가운데 언덕: 홀의 풍경에 따라 나무 무리 · 빽빽한 솔숲 · 붉은 지붕 마을과 종탑 · 억새 덮인 모래 언덕 · 양 떼가 있는 벼랑 위 풀밭
  function paintMid(s, TW, L, M, P, rnd, A = A0) {
    const u = L.u, ty = A.type, ry = ridge('mid', TW, L, rnd), bot = L.near.base + L.near.amp + 4 * u, K = P.tree(1), Kp = P.pine(1), sh = rgba(P.midLo, 0.5), list = [], sw = A.sw || TW / 2.6;
    const col = ty === 'dunes' ? [mixc(P.mid[0], P.sand, 0.34), mixc(P.mid[1], P.sandLo, 0.2)] : P.mid;
    hillBody(s, TW, ry, L.mid.base - L.mid.amp, bot, col, P.midHi, P.midLo, { dens: 0.8, lw: 1.5, sl: 1.2, vis: L.near.base - L.mid.base + L.mid.amp + L.near.amp }, rnd, u, () => {
      s.globalAlpha = 0.8; for (let i = 0, n = TW / u / 60; i < n; i++) { const x = rnd() * TW; flowers(s, x, ry(x) + (4 + rnd() * 10) * u, 9 * u, 1.6 * u, 7, 0.45 * u, rnd, ty === 'cliff' ? ['#ffe46a', '#ffd23f'] : ['#fffbe0', '#ffe9a0']); } s.globalAlpha = 1;
      if (ty === 'dunes') { s.lineWidth = 0.6 * u; for (let i = 0, n = TW / u / 9; i < n; i++) { const x = rnd() * TW; marram(s, x, ry(x) + (2 + rnd() * 12) * u, (2.4 + rnd() * 2.2) * u, rnd() < 0.5 ? P.midLo : P.midHi, rnd); } }
      if (ty === 'cliff') for (let i = 0, n = TW / u / 70; i < n; i++) { // 풀 뜯는 양 떼
        const x0 = rnd() * TW, y0 = (5 + rnd() * 8) * u;
        for (let j = 0, m = 2 + (rnd() * 4 | 0); j < m; j++) { const x = x0 + (rnd() - 0.5) * 22 * u, y = ry(x) + y0 + (rnd() - 0.5) * 4 * u; s.fillStyle = rgba(P.midLo, 0.45); s.beginPath(); s.ellipse(x - 1.2 * u, y + 0.5 * u, 1.9 * u, 0.5 * u, 0, 0, TAU); s.fill(); s.fillStyle = '#fffdf2'; s.beginPath(); s.ellipse(x, y - 0.5 * u, 1.35 * u, 0.9 * u, 0, 0, TAU); s.fill(); s.fillStyle = '#3d3550'; s.beginPath(); s.arc(x + (rnd() < 0.5 ? 1.3 : -1.3) * u, y - 0.3 * u, 0.5 * u, 0, TAU); s.fill(); }
      }
    });
    if (ty === 'village') { // 붉은 지붕 마을: 집 여러 채와 뾰족한 종탑(수평선 위로 솟는 이 홀의 표지)
      const vx = clamp((0.3 + rnd() * 0.08) * sw, 34 * u, TW - 60 * u), hs = [];
      for (let i = 0; i < 8; i++) { const x = vx + (i - 3.5) * 7.4 * u + (rnd() - 0.5) * 4 * u; hs.push([x, ry(x) + (2 + rnd() * 6.5) * u, (6.4 + rnd() * 2.8) * u, (3.7 + rnd() * 1.4) * u]); }
      hs.sort((a, b) => a[1] - b[1]);
      const cx = vx + 3 * u, cy = ry(cx) + 3.4 * u, tw2 = 4.4 * u, th = 19 * u; // 종탑: 흰 벽 + 붉은 뾰족지붕
      house(s, P, cx + 7 * u, cy, 11 * u, 6.2 * u, 4.6 * u);
      s.fillStyle = P.wall[1]; s.fillRect(cx - tw2 / 2, cy - th, tw2 * 0.45, th); s.fillStyle = P.wall[0]; s.fillRect(cx - tw2 * 0.05, cy - th, tw2 * 0.55, th);
      s.fillStyle = '#3b4468'; s.fillRect(cx + tw2 * 0.08, cy - th * 0.86, tw2 * 0.26, th * 0.14); s.fillRect(cx + tw2 * 0.08, cy - th * 0.52, tw2 * 0.22, th * 0.1);
      s.fillStyle = P.roof[1]; s.beginPath(); s.moveTo(cx - tw2 * 0.62, cy - th); s.lineTo(cx, cy - th - 9.5 * u); s.lineTo(cx, cy - th); s.fill();
      s.fillStyle = P.roof[0]; s.beginPath(); s.moveTo(cx, cy - th); s.lineTo(cx, cy - th - 9.5 * u); s.lineTo(cx + tw2 * 0.62, cy - th); s.fill();
      s.fillStyle = '#ffd98a'; s.beginPath(); s.arc(cx, cy - th - 9.8 * u, 0.7 * u, 0, TAU); s.fill();
      for (const [x, y, w, h] of hs) house(s, P, x, y, w, h, 3 * u);
      for (let i = 0; i < 7; i++) { const x = vx + (rnd() - 0.5) * 76 * u; list.push([x, ry(x) + (3 + rnd() * 6) * u, (3 + rnd() * 2.2) * u, rnd() < 0.4 ? 3 : 0]); }
    } else if (rnd() < (ty === 'links' || ty === 'head' ? 0.7 : 0.2)) { // 외딴 집 한 채
      const x = clamp(TW * (0.2 + rnd() * 0.6), 16 * u, TW - 16 * u), y = ry(x) + 2.4 * u; house(s, P, x, y, 8.5 * u, 4.6 * u, 3.2 * u);
      list.push([x - 9 * u, ry(x - 9 * u) + 2 * u, 4.4 * u, 0], [x + 10 * u, ry(x + 10 * u) + 3 * u, 3.6 * u, 1]);
    }
    if (A.comp) { // 대회 날: 언덕 위의 순위판
      const x = clamp(0.7 * sw, 20 * u, TW - 20 * u), y = ry(x) + 3 * u;
      s.fillStyle = '#5a4a56'; s.fillRect(x - 5 * u, y - 7 * u, 0.9 * u, 7 * u); s.fillRect(x + 4.1 * u, y - 7 * u, 0.9 * u, 7 * u);
      s.fillStyle = '#fffdf4'; s.fillRect(x - 6.5 * u, y - 14 * u, 13 * u, 8 * u); s.fillStyle = '#ff6b57'; s.fillRect(x - 6.5 * u, y - 14 * u, 13 * u, 2 * u);
      s.fillStyle = 'rgba(58,68,104,.6)'; for (let i = 0; i < 3; i++) s.fillRect(x - 5 * u, y - (10.8 - i * 1.7) * u, (6 + (i * 5 % 4)) * u, 0.7 * u);
      s.fillStyle = 'rgba(60,50,110,.22)'; s.fillRect(x - 6.5 * u, y - 14 * u, 3.4 * u, 8 * u); s.fillStyle = '#cdf24a'; s.beginPath(); s.moveTo(x + 6 * u, y - 14 * u); s.lineTo(x + 6 * u, y - 18 * u); s.lineTo(x + 9.5 * u, y - 16.8 * u); s.lineTo(x + 6.4 * u, y - 15.8 * u); s.fill();
    }
    if (ty === 'pines') { // 솔숲: 능선을 따라 두 줄로 빽빽이, 군데군데 틈
      for (let x = 6 * u; x < TW - 6 * u; x += (4.2 + rnd() * 4) * u) { if (rnd() < 0.1) { x += rnd() * 18 * u; continue; } list.push([x, ry(x) + (0.4 + rnd() * 2.4) * u, (3.6 + rnd() * 2.8) * u, 1]); if (rnd() < 0.55) list.push([x + 2.5 * u, ry(x + 2.5 * u) + (4.5 + rnd() * 5) * u, (3.8 + rnd() * 2.4) * u, 1]); }
    } else {
      const skip = { dunes: 0.6, cliff: 0.5 }[ty] || 0.2, pick = { links: [0, 0, 0, 4, 4, 1], village: [0, 0, 0, 3, 3, 1], dunes: [4, 4, 2, 2, 0, 4], cliff: [4, 4, 4, 0, 0, 2], head: [0, 0, 0, 1, 1, 4] }[ty] || [0, 0, 1];
      for (let i = 0, n = Math.round(TW / u / 50); i < n; i++) {
        const x = (i + 0.2 + rnd() * 0.6) * TW / n, grp = 1 + (rnd() * 3.4 | 0), sp = pick[rnd() * pick.length | 0]; if (rnd() < skip) continue;
        for (let j = 0; j < grp; j++) { const xx = clamp(x + (j - (grp - 1) / 2) * 6.5 * u + (rnd() - 0.5) * 3 * u, 14 * u, TW - 14 * u); list.push([xx, ry(xx) + (0.6 + rnd() * 5) * u, (3 + rnd() * 2.6) * u, sp]); }
      }
    }
    list.sort((a, b) => a[1] - b[1]); for (const t of list) tree(s, t, K, Kp, rnd, sh);
    grain(s, 0, L.mid.base - L.mid.amp - 36 * u, TW, bot - L.mid.base + L.mid.amp + 36 * u, rnd, 0.04);
  }
  // 가까운 언덕: 큰 나무·덤불·들꽃 무리·모래 언덕과 억새·나무 울타리. 대회 날은 깃발 줄
  function paintNear(s, TW, L, M, P, rnd, A = A0) {
    const u = L.u, ty = A.type, ry = ridge('near', TW, L, rnd), bot = L.gb + 8 * u, K = P.tree(0), Kp = P.pine(0), sh = rgba(P.nearLo, 0.55), list = [], sw = A.sw || TW / 3, dn = ty === 'dunes';
    const col = dn ? [mixc(P.near[0], P.sand, 0.3), mixc(P.near[1], P.sandLo, 0.15)] : P.near;
    hillBody(s, TW, ry, L.near.base - L.near.amp, bot, col, P.nearHi, P.nearLo, { dens: 1, lw: 1.9, sl: 1, vis: L.gb - L.near.base + L.near.amp }, rnd, u, () => {
      for (let i = 0, n = Math.round(TW / u / (dn ? 80 : ty === 'links' ? 200 : 420)); i < n; i++) { // 모래 언덕과 억새 포기
        const x = (i + 0.2 + rnd() * 0.6) * TW / n, y = ry(x) + (5 + rnd() * 4) * u, rx = (14 + rnd() * 14) * u;
        s.fillStyle = P.sand; s.beginPath(); s.ellipse(x, y, rx, 2.8 * u, 0, 0, TAU); s.fill(); s.fillStyle = rgba(P.sandLo, 0.6); s.beginPath(); s.ellipse(x - rx * 0.12, y + 1.3 * u, rx * 0.9, 1.4 * u, 0, 0, Math.PI); s.fill();
        s.lineWidth = 0.8 * u; for (let j = 0; j < 5; j++) marram(s, x + (rnd() - 0.5) * rx * 1.9, y + (rnd() - 0.2) * 2 * u, (3 + rnd() * 3) * u, rnd() < 0.6 ? P.nearLo : P.near[1], rnd);
      }
      for (let i = 0, n = TW / u / 34; i < n; i++) { const x = rnd() * TW, c0 = ty === 'cliff' ? '#ffd23f' : FLOWERS[rnd() * 5 | 0]; flowers(s, x, ry(x) + (3.5 + rnd() * 10) * u, (5 + rnd() * 9) * u, (1.2 + rnd()) * u, 6 + (rnd() * 9 | 0), 0.62 * u, rnd, [c0, c0, '#ffffff']); } // 들꽃
    });
    if (ty !== 'cliff' && rnd() < 0.8) { // 나무 울타리 한 줄
      const x0 = clamp(TW * (0.1 + rnd() * 0.7), 10 * u, TW - 90 * u), n = 7 + (rnd() * 5 | 0), dy = 2.2 * u;
      s.strokeStyle = P.lit('#e9dcc0'); s.lineWidth = 0.7 * u; for (const k of [2.2, 3.8]) { s.beginPath(); for (let i = 0; i < n; i++) { const x = x0 + i * 9 * u; i ? s.lineTo(x, ry(x) + dy - k * u) : s.moveTo(x, ry(x) + dy - k * u); } s.stroke(); }
      s.lineWidth = 1.1 * u; s.lineCap = 'butt'; s.beginPath(); for (let i = 0; i < n; i++) { const x = x0 + i * 9 * u; s.moveTo(x, ry(x) + dy + 0.5 * u); s.lineTo(x, ry(x) + dy - 5 * u); } s.stroke();
      s.strokeStyle = P.sh('#7d7790'); s.lineWidth = 0.4 * u; s.beginPath(); for (let i = 0; i < n; i++) { const x = x0 + i * 9 * u - 0.4 * u; s.moveTo(x, ry(x) + dy + 0.5 * u); s.lineTo(x, ry(x) + dy - 5 * u); } s.stroke();
    }
    if (A.comp) for (const fx of [0.1, 1.42]) { // 대회 날: 장대 사이에 걸린 삼각 깃발 줄
      const xa = clamp(fx * sw, 6 * u, TW - 110 * u), xb = xa + 92 * u, ya = ry(xa) + 3 * u, yb = ry(xb) + 3 * u, ph = 17 * u, yy = t => lerp(ya, yb, t) - ph * 0.94 + 26 * u * t * (1 - t);
      s.strokeStyle = 'rgba(255,253,244,.95)'; s.lineWidth = 0.6 * u; s.beginPath(); for (let i = 0; i <= 20; i++) { const t = i / 20; i ? s.lineTo(lerp(xa, xb, t), yy(t)) : s.moveTo(xa, yy(0)); } s.stroke();
      for (let i = 1; i < 16; i++) { const t = i / 16, x = lerp(xa, xb, t), y = yy(t); s.fillStyle = ['#ff6b57', '#cdf24a', '#fffdf4'][i % 3]; s.beginPath(); s.moveTo(x - 1.7 * u, y); s.lineTo(x + 1.7 * u, y); s.lineTo(x + 0.3 * u, y + 4.4 * u); s.fill(); }
      for (const [x, y] of [[xa, ya], [xb, yb]]) { s.fillStyle = '#fffdf4'; s.fillRect(x - 0.6 * u, y - ph, 1.2 * u, ph); s.fillStyle = 'rgba(96,104,150,.45)'; s.fillRect(x - 0.6 * u, y - ph, 0.45 * u, ph); s.fillStyle = '#ff6b57'; s.beginPath(); s.arc(x, y - ph, 1.1 * u, 0, TAU); s.fill(); }
    }
    const skip = { dunes: 0.6, cliff: 0.45, pines: 0.1 }[ty] || 0.24, pick = { links: [0, 0, 4, 1], pines: [1, 1, 1, 0], village: [0, 0, 0, 3], dunes: [4, 2, 2], cliff: [4, 4, 0], head: [0, 0, 1, 4] }[ty] || [0, 0, 1];
    for (let i = 0, n = Math.round(TW / u / 105); i < n; i++) {
      const x = (i + 0.15 + rnd() * 0.7) * TW / n, grp = 1 + (rnd() * 2.5 | 0), sp = pick[rnd() * pick.length | 0]; if (rnd() < skip) continue;
      for (let j = 0; j < grp; j++) { const xx = clamp(x + (j - (grp - 1) / 2) * 12 * u + (rnd() - 0.5) * 5 * u, 22 * u, TW - 22 * u); list.push([xx, ry(xx) + (1 + rnd() * 6) * u, (6.2 + rnd() * 4.6) * u, sp]); }
    }
    for (let i = 0, n = TW / u / 70; i < n; i++) { const x = 12 * u + rnd() * (TW - 24 * u); list.push([x, ry(x) + (3 + rnd() * 7) * u, (2.2 + rnd() * 1.6) * u, 2]); } // 낮은 덤불
    list.sort((a, b) => a[1] - b[1]); for (const t of list) tree(s, t, K, Kp, rnd, sh);
    grain(s, 0, L.near.base - L.near.amp - 30 * u, TW, bot - L.near.base + L.near.amp + 30 * u, rnd, 0.045);
  }
  /* ---------- 가까이 선 큰 것 하나(홀의 풍경마다 다름): 화면 가장자리에 걸친 큰 나무·솔숲·모래 둔덕·등대. 따로 그려 두고 배경에 얹는다 ---------- */
  // 큰 활엽수: 굵은 줄기와 갈라진 가지, 옆으로 늘어진 가지 하나, 짙은 밑동에서 햇빛 닿은 가장자리까지 세 톤 + 잎 붓 자국
  function bigTree(s, x, y, R, K, rnd) {
    const th = R * 1.3, cx = x - R * 0.04, cy = y - th - R * 0.3, rx = R * 1.12, ryy = R * 0.84, lobes = [[cx, cy, R * 0.62], [cx - R * 0.42, cy + R * 0.12, R * 0.48], [cx + R * 0.46, cy + R * 0.06, R * 0.5]], disc = (a, b, q) => { s.moveTo(a + q, b); s.arc(a, b, q, 0, TAU); };
    const bark = mixc(K[3], '#c79a6a', 0.32);
    s.fillStyle = K[3]; s.beginPath(); s.moveTo(x - R * 0.2, y + R * 0.04); s.quadraticCurveTo(x - R * 0.1, y - th * 0.3, x - R * 0.12, y - th * 0.72); s.lineTo(x - R * 0.56, cy + R * 0.2); s.lineTo(x - R * 0.42, cy + R * 0.1); s.lineTo(x - R * 0.02, y - th * 0.86); s.lineTo(x + R * 0.05, cy); s.lineTo(x + R * 0.16, cy + R * 0.02); s.lineTo(x + R * 0.1, y - th * 0.8); // 줄기와 두 갈래 가지
    s.lineTo(x + R * 0.86, cy + R * 0.5); s.lineTo(x + R * 0.88, cy + R * 0.6); s.lineTo(x + R * 0.13, y - th * 0.62); s.quadraticCurveTo(x + R * 0.1, y - th * 0.25, x + R * 0.24, y + R * 0.04); s.fill();
    s.fillStyle = bark; s.beginPath(); s.moveTo(x + R * 0.04, y); s.quadraticCurveTo(x + R * 0.0, y - th * 0.3, x + R * 0.04, y - th * 0.62); s.lineTo(x + R * 0.12, y - th * 0.62); s.quadraticCurveTo(x + R * 0.1, y - th * 0.25, x + R * 0.22, y + R * 0.02); s.fill(); // 줄기의 햇빛 받는 쪽
    for (let i = 0, n = 13 + (rnd() * 4 | 0); i < n; i++) { const a = (i + rnd() * 0.8) / n * TAU, d = 0.56 + rnd() * 0.36; lobes.push([cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ryy * d, R * (0.24 + rnd() * 0.18)]); }
    for (let i = 0; i < 4; i++) lobes.push([x + R * (0.78 + rnd() * 0.36), cy + R * (0.56 + rnd() * 0.3), R * (0.14 + rnd() * 0.1)]); // 늘어진 가지 끝의 잎
    s.save(); s.beginPath(); for (const [a, b, q] of lobes) disc(a, b, q); s.fillStyle = K[0]; s.fill(); s.clip();
    s.beginPath(); for (const [a, b, q] of lobes) if (b < cy + ryy * 0.36 || a > cx + rx * 0.2) disc(a + q * 0.18, b - q * 0.22, q * 0.86); s.fillStyle = K[1]; s.fill();
    s.beginPath(); for (const [ox, oy, k2, m] of [[0.34, -0.36, 0.3, 6], [-0.3, -0.56, 0.2, 3], [0.74, 0.12, 0.15, 3], [-0.72, -0.1, 0.13, 2]]) for (let j = 0; j < m; j++) disc(cx + rx * (ox + (rnd() - 0.5) * 0.44), cy + ryy * (oy + (rnd() - 0.5) * 0.32), R * k2 * (0.6 + rnd() * 0.55));
    s.fillStyle = K[2]; s.fill();
    for (let i = 0; i < 46; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * 0.95, px = cx + Math.cos(a) * rx * d, py = cy + Math.sin(a) * ryy * d, up = px - cx - (py - cy) * 0.8 > R * 0.1; s.fillStyle = up ? (rnd() < 0.5 ? K[2] : mixc(K[2], '#f4ffb4', 0.4)) : (rnd() < 0.6 ? K[0] : K[1]); s.globalAlpha = 0.75; s.beginPath(); s.ellipse(px, py, R * 0.075, R * 0.04, -0.6, 0, TAU); s.fill(); } // 잎 붓 자국
    s.globalAlpha = 1; s.restore();
  }
  // 큰 등대: 흰 탑(왼쪽 면은 그늘) + 붉은 띠 두 줄 + 난간 + 유리 등실과 붉은 지붕. 노을 홀에서는 불이 켜지고 빛줄기가 뻗는다
  function lighthouse(s, x, y, h, P, M, u) {
    const w = h * 0.2, wt = w * 0.62, top = y - h * 0.78, on = M.wm > 0.3, trap = (x0, x1, col) => { s.fillStyle = col; s.beginPath(); s.moveTo(x + x0 * w / 2, y); s.lineTo(x + x0 * wt / 2, top); s.lineTo(x + x1 * wt / 2, top); s.lineTo(x + x1 * w / 2, y); s.fill(); };
    if (on) { const lg = s.createLinearGradient(x, 0, x - h * 1.5, 0); lg.addColorStop(0, 'rgba(255,244,190,.5)'); lg.addColorStop(1, 'rgba(255,244,190,0)'); s.fillStyle = lg; s.beginPath(); s.moveTo(x, top - h * 0.085); s.lineTo(x - h * 1.5, top - h * 0.3); s.lineTo(x - h * 1.5, top + h * 0.06); s.fill(); }
    trap(-1, 1, P.wall[0]); trap(-1, -0.12, P.wall[1]);
    s.save(); s.beginPath(); s.moveTo(x - w / 2, y); s.lineTo(x - wt / 2, top); s.lineTo(x + wt / 2, top); s.lineTo(x + w / 2, y); s.clip();
    for (const f of [0.22, 0.56]) { s.fillStyle = P.roof[0]; s.fillRect(x - w, y - h * (f + 0.13), w * 2, h * 0.13); s.fillStyle = P.roof[1]; s.fillRect(x - w, y - h * (f + 0.13), w * 0.72, h * 0.13); } s.restore();
    s.fillStyle = '#3b4468'; s.fillRect(x - w * 0.06, y - h * 0.47, w * 0.16, h * 0.05); s.fillRect(x - w * 0.02, y - h * 0.09, w * 0.24, h * 0.09);
    s.fillStyle = '#2c3350'; s.fillRect(x - wt * 0.78, top - h * 0.025, wt * 1.56, h * 0.03); // 난간
    s.fillStyle = on ? '#fff2b0' : '#cfe6f2'; s.fillRect(x - wt * 0.42, top - h * 0.14, wt * 0.84, h * 0.115); s.fillStyle = 'rgba(44,51,80,.75)'; for (const f of [-0.42, -0.02, 0.36]) s.fillRect(x + wt * f, top - h * 0.14, wt * 0.07, h * 0.115);
    s.fillStyle = P.roof[1]; s.beginPath(); s.moveTo(x - wt * 0.6, top - h * 0.14); s.lineTo(x, top - h * 0.24); s.lineTo(x, top - h * 0.14); s.fill(); s.fillStyle = P.roof[0]; s.beginPath(); s.moveTo(x, top - h * 0.14); s.lineTo(x, top - h * 0.24); s.lineTo(x + wt * 0.6, top - h * 0.14); s.fill();
    s.fillStyle = '#2c3350'; s.fillRect(x - 0.4 * u, top - h * 0.28, 0.8 * u, h * 0.05);
    if (on) { const rg = s.createRadialGradient(x, top - h * 0.085, 0, x, top - h * 0.085, h * 0.22); rg.addColorStop(0, 'rgba(255,246,200,.85)'); rg.addColorStop(1, 'rgba(255,246,200,0)'); s.fillStyle = rg; s.beginPath(); s.arc(x, top - h * 0.085, h * 0.22, 0, TAU); s.fill(); }
  }
  function paintHero(type, u, P, M, rnd, sw, res, cvs) {
    const K = P.tree(0), Kp = P.pine(0), sh = rgba(P.nearLo, 0.55), make = (w, h) => { const a = mk(w * u, h * u, res); cvs.push(a[0]); return a; };
    const knoll = (s, w, h, top, col) => { const g = s.createLinearGradient(0, (h - top) * u, 0, h * u); g.addColorStop(0, col[0]); g.addColorStop(1, col[1]); s.fillStyle = g; s.beginPath(); s.moveTo(0, h * u); for (let i = 0; i <= 24; i++) { const t = i / 24; s.lineTo(t * w * u, (h - top * Math.pow(Math.sin(Math.PI * t), 1.3)) * u); } s.lineTo(w * u, h * u); s.fill(); }; // 발치의 풀 둔덕
    if (type === 'pines') { // 키 큰 소나무 세 그루
      const [cv, s] = make(118, 106); knoll(s, 118, 106, 9, P.near);
      for (const [x, r] of [[30, 20], [88, 22], [58, 27]]) pine(s, x * u, 101 * u, r * u * (0.9 + rnd() * 0.2), Kp, rnd, sh, 1);
      return { cv, w: 118 * u, h: 106 * u, x: sw - 62 * u, dy: 106 * u };
    }
    if (type === 'dunes') { // 한쪽으로 솟은 풀 덮인 모래 둔덕: 바람에 팬 모래 비탈, 등성이를 따라 억새, 기운 울타리
      const [cv, s] = make(180, 66), top = t => (66 - 56 * Math.pow(1 - t, 1.45) * (0.93 + 0.07 * Math.sin(t * 11))) * u, g = s.createLinearGradient(0, 8 * u, 0, 66 * u); g.addColorStop(0, P.near[0]); g.addColorStop(1, P.nearLo);
      s.fillStyle = g; s.beginPath(); s.moveTo(0, 66 * u); for (let i = 0; i <= 40; i++) s.lineTo(i / 40 * 180 * u, top(i / 40)); s.lineTo(180 * u, 66 * u); s.fill(); s.save(); s.clip();
      s.fillStyle = rgba(P.nearLo, 0.55); s.beginPath(); s.moveTo(0, 34 * u); s.quadraticCurveTo(40 * u, 40 * u, 70 * u, 66 * u); s.lineTo(0, 66 * u); s.fill(); // 그늘진 뒤쪽
      s.fillStyle = P.sand; s.beginPath(); s.moveTo(34 * u, top(34 / 180) + 2.5 * u); for (let i = 0; i <= 12; i++) { const t = (34 + i * 6.5) / 180; s.lineTo(t * 180 * u, top(t) + (2.5 + 2 * Math.sin(i * 1.7)) * u); } s.quadraticCurveTo(112 * u, 60 * u, 84 * u, 66 * u); s.lineTo(52 * u, 66 * u); s.quadraticCurveTo(58 * u, 44 * u, 34 * u, top(34 / 180) + 2.5 * u); s.fill(); // 바람에 팬 모래 비탈
      s.fillStyle = rgba(P.sandLo, 0.75); s.beginPath(); s.moveTo(52 * u, 66 * u); s.quadraticCurveTo(58 * u, 44 * u, 34 * u, top(34 / 180) + 2.5 * u); s.quadraticCurveTo(70 * u, 40 * u, 72 * u, 66 * u); s.fill();
      s.strokeStyle = 'rgba(255,252,236,.6)'; s.lineWidth = 0.7 * u; s.beginPath(); for (let j = 0; j < 4; j++) { s.moveTo((62 + j * 5) * u, (36 + j * 6) * u); s.quadraticCurveTo((84 + j * 4) * u, (38 + j * 6.5) * u, (104 + j * 2) * u, (50 + j * 4) * u); } s.stroke(); s.restore();
      for (let i = 0; i < 34; i++) { const t = Math.pow(rnd(), 1.3) * 0.86, x = t * 180 * u; s.lineWidth = (1 + rnd() * 0.5) * u; marram(s, x, top(t) + (0.5 + rnd() * 4) * u, (8 + rnd() * 9) * u, [P.nearLo, P.near[1], P.nearHi][i % 3], rnd); }
      s.strokeStyle = P.lit('#e9dcc0'); s.lineCap = 'butt'; s.lineWidth = 1.7 * u; s.beginPath(); for (let i = 0; i < 4; i++) { const t = 0.5 + i * 0.1, x = t * 180 * u, y = top(t); s.moveTo(x, y + 2 * u); s.lineTo(x + (2 - i) * u, y - 11 * u); } s.stroke();
      s.lineWidth = 0.7 * u; s.beginPath(); for (let i = 0; i < 4; i++) { const t = 0.5 + i * 0.1, x = t * 180 * u + (2 - i) * 0.7 * u, y = top(t) - 8 * u; i ? s.lineTo(x, y) : s.moveTo(x, y); } s.stroke();
      return { cv, w: 180 * u, h: 66 * u, x: -10 * u, dy: 66 * u };
    }
    if (type === 'head') { // 등대와 등대지기 집
      const [cv, s] = make(150, 84); knoll(s, 150, 84, 13, P.near);
      house(s, P, 104 * u, 76 * u, 15 * u, 8 * u, 5.4 * u); lighthouse(s, 124 * u, 75 * u, 62 * u, P, M, u);
      broadleaf(s, 84 * u, 78 * u, 6 * u, K, rnd, sh); broadleaf(s, 140 * u, 80 * u, 4.4 * u, K, rnd, sh);
      return { cv, w: 150 * u, h: 84 * u, x: sw * 0.74 - 124 * u, dy: 84 * u };
    }
    if (type === 'links' || type === 'cliff') { // 바람에 휜 큰 해송
      const [cv, s] = make(120, 100); knoll(s, 120, 100, 8, P.near); seapine(s, 84 * u, 95 * u, 29 * u, Kp, rnd, sh, 1); // 맨 위 잎 뭉치까지 들어가는 높이
      return { cv, w: 120 * u, h: 100 * u, x: -34 * u, dy: 100 * u };
    }
    const [cv, s] = make(132, 112); knoll(s, 132, 112, 8, P.near); bigTree(s, 52 * u, 107 * u, 38 * u, K, rnd); // 마을 어귀의 큰 나무
    return { cv, w: 132 * u, h: 112 * u, x: -40 * u, dy: 112 * u };
  }
  /* ---------- 치는 땅의 무늬 타일 ---------- */
  // 풀: 넓고 옅은 얼룩 몇 개(쉬는 자리) + 위로 삐친 짧은 풀 자국 무리. 먼 쪽은 잘고 드물게, 가까운 쪽은 크고 또렷하게
  // 밝은·어두운 자국만 반투명으로 얹어 어떤 풀색에도 쓴다
  function paintGrass(s, tw, h, u, kind, rnd) {
    const gr = kind === 'green', ro = kind === 'rough', LI = '#f4ffbe', DK = '#0f3a2b';
    for (let i = 0, n = Math.round(tw / u / (gr ? 70 : 38)); i < n; i++) { // 얼룩: 가로로 긴 붓 면
      const t = rnd(), y = t * h, rx = (18 + rnd() * 36) * u * (0.5 + t * 0.8), ry = Math.max(0.6, (0.9 + rnd() * 2.2) * u * (0.4 + t * 1.3)), x = rnd() * tw, rot = (rnd() - 0.5) * 0.05;
      s.fillStyle = rnd() < 0.5 ? LI : DK; s.globalAlpha = (gr ? 0.035 : 0.05) + rnd() * (ro ? 0.1 : 0.06);
      for (const dx of [0, -tw, tw]) { s.beginPath(); s.ellipse(x + dx, y, rx, ry, rot, 0, TAU); s.fill(); }
    }
    s.lineCap = 'round';
    for (let i = 0, n = Math.round((gr ? 0.5 : ro ? 0.62 : 0.34) * tw / u * h / (52 * u)); i < n; i++) { // 풀 자국 무리
      const t = Math.pow(rnd(), 0.62), per = 0.42 + t * 0.95, y = t * h, x = 5 * u + rnd() * (tw - 10 * u), li = rnd() < (ro ? 0.42 : 0.55), m = gr ? 2 + (rnd() * 2 | 0) : 3 + (rnd() * 4 | 0), a = (gr ? 0.07 : ro ? 0.16 : 0.11) + rnd() * (gr ? 0.06 : ro ? 0.2 : 0.14);
      s.strokeStyle = li ? LI : DK; s.globalAlpha = a; s.beginPath();
      for (let j = 0; j < m; j++) {
        const fx = x + (j - (m - 1) / 2) * (gr ? 1.4 : 2.2) * u * per * (0.5 + rnd()) + (rnd() - 0.5) * u, len = (gr ? 0.9 + rnd() * 0.9 : ro ? 2 + rnd() * 4.6 : 1 + rnd() * 3) * u * per, lean = (rnd() - 0.42) * len * 1.1; // 길이도 기운 정도도 제각각(나란한 빗금처럼 보이지 않게)
        s.moveTo(fx, y + (rnd() - 0.5) * 1.6 * u * per); s.quadraticCurveTo(fx + lean * 0.15, y - len * 0.6, fx + lean, y - len);
      }
      s.lineWidth = (gr ? 0.7 : ro ? 1.25 : 1) * u * per * (0.8 + rnd() * 0.5); s.stroke();
    }
    if (ro) { s.fillStyle = '#eef7b4'; s.globalAlpha = 0.5; s.beginPath(); for (let i = 0, n = tw / u * 0.16; i < n; i++) { const t = Math.pow(rnd(), 0.7), x = rnd() * tw, y = 2 * u + t * (h - 2 * u), r = (0.35 + t * 0.5) * u; s.moveTo(x + r, y); s.arc(x, y, r, 0, TAU); } s.fill(); } // 풀씨
    s.globalAlpha = 0.06; // 종이 결
    s.fillStyle = '#ffffff'; s.beginPath(); for (let i = 0, n = tw * h / 46; i < n; i++) s.rect(rnd() * tw, rnd() * h, 1, 1); s.fill();
    s.fillStyle = '#10243a'; s.beginPath(); for (let i = 0, n = tw * h / 46; i < n; i++) s.rect(rnd() * tw, rnd() * h, 1, 1); s.fill(); s.globalAlpha = 1;
  }
  // 모래: 부드러운 얼룩 + 고무래가 지나간 둥근 호 몇 묶음 + 알갱이 (곧은 줄은 없다)
  function paintSand(s, tw, h, u, rnd) {
    for (let i = 0, n = Math.round(tw / u / 20); i < n; i++) { // 얼룩
      const t = rnd(), x = rnd() * tw, y = t * h, rx = (9 + rnd() * 22) * u * (0.5 + t * 0.7), ry = Math.max(0.8, (1.6 + rnd() * 3.4) * u * (0.4 + t)), rot = (rnd() - 0.5) * 0.2;
      s.fillStyle = rnd() < 0.5 ? '#fffbe6' : '#b39258'; s.globalAlpha = 0.06 + rnd() * 0.09;
      for (const dx of [0, -tw, tw]) { s.beginPath(); s.ellipse(x + dx, y, rx, ry, rot, 0, TAU); s.fill(); }
    }
    s.globalAlpha = 1; s.lineCap = 'round';
    for (let i = 0, n = Math.max(3, Math.round(tw / u / 60)); i < n; i++) { // 고무래 자국: 나란한 호 서너 줄
      const cy = h * (0.1 + 0.85 * rnd()), per = 0.5 + cy / h * 0.8, R = (20 + rnd() * 26) * u * per, cx = R + 12 * u + rnd() * Math.max(1, tw - 2 * R - 24 * u), a0 = rnd() * TAU, sweep = 0.7 + rnd() * 0.9, m = 3 + (rnd() * 2 | 0);
      for (let j = 0; j < m; j++) for (const [dy, col, lw] of [[0, 'rgba(142,108,58,.2)', 0.85], [0.9 * u * per, 'rgba(255,252,236,.4)', 0.7]]) {
        const rr = R + j * 2.6 * u * per; s.strokeStyle = col; s.lineWidth = lw * u * per; s.beginPath(); s.ellipse(cx, cy + dy, rr, rr * 0.3, 0, a0, a0 + sweep); s.stroke();
      }
    }
    s.fillStyle = 'rgba(140,108,60,.24)'; s.beginPath(); for (let i = 0, n = tw * h / 38; i < n; i++) s.rect(rnd() * tw, rnd() * h, 1 + rnd(), 1); s.fill();
    s.fillStyle = 'rgba(255,255,255,.3)'; s.beginPath(); for (let i = 0, n = tw * h / 50; i < n; i++) s.rect(rnd() * tw, rnd() * h, 1, 1); s.fill();
  }
  // 먼 쪽 가장자리의 풀: 뒤 언덕 위로 삐죽 솟은 풀잎(타일 바닥에서 위로, 군데군데 무리 지어 높게)
  // 타일 높이는 eh + 2: 위 두 줄은 비워 둔다(이어 붙인 무늬의 아랫줄이 윗줄로 번져 밝은 실선이 생기지 않게)
  function paintEdge(s, tw, eh, u, kind, G, rnd) {
    const ro = kind === 'rough', bh = { fairway: 0.36, green: 0.2, rough: 1 }[kind] * eh, st = (ro ? 1.5 : 1.7) * u, cols = ro ? [G[0], mixc(G[0], G[1], 0.5), mixc(G[0], '#fbffd0', 0.2)] : [G[0], G[0], mixc(G[0], G[1], 0.2)], Y = eh + 2, ph = rnd() * TAU;
    s.fillStyle = G[0]; s.fillRect(0, Y - eh * 0.14, tw, eh * 0.14 + 1);
    for (let x = 0; x < tw; x += st * (ro ? 0.6 + rnd() * 0.8 : 0.4 + rnd() * 0.5)) { // 깎은 잔디는 낮고 촘촘하게(낱낱의 잎이 점선처럼 보이지 않게), 러프는 무리 지어 높게
      const clump = ro ? 0.5 + 0.5 * Math.pow(0.5 + 0.5 * Math.sin(x / tw * TAU * 6 + ph), 2) : 1, hgt = bh * (0.35 + rnd() * 0.65) * clump, lean = (rnd() - 0.35) * st * 1.6, w = st * (ro ? 0.7 + rnd() * 0.5 : 0.9 + rnd() * 0.8);
      s.fillStyle = cols[rnd() * 3 | 0]; s.beginPath(); s.moveTo(x - w, Y); s.quadraticCurveTo(x - w * 0.3, Y - hgt * 0.6, x + lean, Y - eh * 0.14 - hgt); s.quadraticCurveTo(x + w * 0.6, Y - hgt * 0.5, x + w, Y); s.fill();
    }
  }
  /* ---------- 한 홀의 장면 묶음: 미리 그린 층들. 같은 홀·같은 크기면 다시 쓰고, 다 쓰면 메모리를 돌려줌 ---------- */
  let sceneCache = null;
  const freeScene = sc => { for (const cv of sc.cvs) cv.width = cv.height = 0; sc.cvs = []; };
  function releaseScene(sc) { if (sc && --sc.refs <= 0 && sc !== sceneCache) freeScene(sc); }
  function getScene(W, H, y0, dpr, hole, comp) {
    // 층은 2배 해상도까지. 넓은 화면(태블릿·가로 화면)에서는 해상도를 낮추지 않고 타일 폭을 줄인다(캔버스 한 변 4096px 한도)
    const sw = Math.ceil(W) + 1, hh = Math.ceil(H), res = dpr > 1.25 && sw * 4 + 8 <= 4096 ? 2 : 1, hi = holeIx(hole), key = [sceneName(), sw, hh, res, hi, comp ? 1 : 0].join('|');
    if (sceneCache && sceneCache.key === key) { sceneCache.refs++; return sceneCache; }
    let sc = null;
    for (const r of res > 1 ? [2, 1] : [1]) { // 2배로 못 만들면(메모리 부족 등) 1배로, 그것도 안 되면 무늬 없는 단색 배경으로. 어느 쪽이든 게임은 계속되고, 프레임마다 다시 시도하지 않는다
      const cvs = []; try { sc = buildScene(W, H, y0, sw, hh, r, hi, comp, cvs); break; } catch (e) { dbg(e); for (const cv of cvs) cv.width = cv.height = 0; }
    }
    if (!sc) { const M = moodFor(hi < 0 ? null : hi); sc = Object.assign(sceneBits(layout(H, y0), M, palette(M), hh, null), { flat: true, sw, res: 1 }); }
    sc.key = key; sc.refs = 1;
    if (sceneCache && sceneCache.refs <= 0) freeScene(sceneCache);
    return (sceneCache = sc);
  }
  function buildScene(W, H, y0, sw, hh, res, hi, comp, cvs) {
    const A = Object.assign(sceneOpt(hi), { sw, comp }), L = layout(H, y0, A), u = L.u, M0 = moodFor(hi < 0 ? null : hi);
    // 해의 가로 위치는 홀마다 다르다. 대회 날은 하늘·바다 색이 조금 더 짙다
    const M = Object.assign({}, M0, { sun: [A.sunX, M0.sun[1]] }, comp ? { sky: M0.sky.map((c, i) => (i < 3 ? satc(c, 0.22) : c)), sea: M0.sea.map(c => satc(c, 0.16)) } : null);
    const P = palette(M), seed = (hi < 0 ? 40 : hi) * 7919 + (comp ? 4001 : 17), mk2 = (w, h, r) => { const a = mk(w, h, r); cvs.push(a[0]); return a; };
    // 이어 붙는 넓은 타일: 폭 tw 뒤에 화면 폭만큼 앞부분을 한 번 더 붙여 두어, 매 프레임 한 번만 붙이면 됨
    const tile = (mul, top, bot, par, paint) => {
      top = Math.floor(top * res) / res; // 층의 윗줄을 픽셀에 맞춤: 같은 배율로 붙일 때 번지지 않고 빠르다
      const tw = Math.round(sw * Math.min(mul, (4096 / res - sw - 2) / sw)), [cv, s] = mk2(tw + sw + 2, bot - top, res);
      s.save(); s.beginPath(); s.rect(0, 0, tw, bot - top); s.clip(); s.translate(0, -top); paint(s, tw); s.restore();
      s.setTransform(1, 0, 0, 1, 0, 0); s.drawImage(cv, 0, 0, (sw + 2) * res, cv.height, tw * res, 0, (sw + 2) * res, cv.height);
      return { cv, tw, top, h: cv.height / res, par, res };
    };
    const skyH = Math.ceil(L.hy + 4 * u), [sky, ss] = mk2(sw, skyH, 1); paintSky(ss, sw, hh, L, M, rng(seed + 1), comp); // 하늘은 수평선 위만(아래는 늘 가려짐)
    const clouds = tile(2.4, 0, L.hy + 3 * u, 0.06, (s, tw) => paintClouds(s, tw, L, M, rng(seed + 2), { comp, res, sunX: A.sunX * sw }));
    const hills = [ // 바다와 먼 해안은 한 층(붙이는 횟수를 줄임) → 가운데 언덕 → 가까운 언덕
      tile(2.4, L.hy - (M.alpine ? 62 : A.type === 'cliff' ? 42 : 28) * u, L.mid.base + L.mid.amp + 4 * u, 0.4, (s, tw) => { paintSea(s, tw, L, M, P, rng(seed + 3), A); paintCoast(s, tw, L, M, P, rng(seed + 4), A); }),
      tile(2.6, L.mid.base - L.mid.amp - (A.type === 'village' ? 36 : 20) * u, L.near.base + L.near.amp + 4 * u, 0.9, (s, tw) => paintMid(s, tw, L, M, P, rng(seed + 5), A)),
      tile(3, L.near.base - L.near.amp - 30 * u, L.gb + 8 * u, 1.5, (s, tw) => paintNear(s, tw, L, M, P, rng(seed + 6), A))
    ];
    // 가까이 선 큰 것 하나(나무·솔숲·둔덕·등대): 가까운 언덕보다 조금 더 빨리 지나간다
    const hero = paintHero(A.type, u, P, M, rng(seed + 8), sw, res, cvs); hero.y = L.gb + 5 * u - hero.dy; hero.par = 1.9; hero.period = Math.max(sw * 3.4, hero.w + sw + 40 * u);
    // 해 주변의 번짐(구름 위에도 얹힘)과 지나가는 구름 그림자
    const br = H * 0.36, [bloom, bs] = mk2(br * 2, br * 2, 1), bg = bs.createRadialGradient(br, br, 0, br, br, br);
    bg.addColorStop(0, rgba(M.sunC, 0.5 * M.glow + 0.16)); bg.addColorStop(0.2, rgba(M.sunC, 0.28 * M.glow + 0.06)); bg.addColorStop(1, rgba(M.warm, 0));
    bs.fillStyle = bg; bs.fillRect(0, 0, br * 2, br * 2);
    const [shadow, sd] = mk2(170, 24, 1), sg = sd.createRadialGradient(85, 85, 0, 85, 85, 85), shc = P.sh('#16364e');
    sg.addColorStop(0, rgba(shc, 0.3)); sg.addColorStop(0.55, rgba(shc, 0.2)); sg.addColorStop(1, rgba(shc, 0));
    sd.scale(1, 24 / 170); sd.fillStyle = sg; sd.fillRect(0, 0, 170, 170);
    // 땅 무늬: 바탕색(먼 쪽 밝게 → 가까운 쪽 짙게)과 먼 가장자리의 옅은 안개까지 칠해 둔 불투명 타일 → 지형마다 한 번만 채우면 된다
    // 위아래로 여유(GP)를 둬서, 화면이 흔들려도 타일의 윗줄·아랫줄이 서로 번지지 않는다
    const GP = 4, bd = hh - L.gb, bandH = Math.ceil(bd) + GP + 12, eh = Math.round(9 * u), tw = Math.round(256 * u), pat = {}, r6 = rng(seed + 7), PG = P.ground, hzc = mixc(M.haze, '#ffffff', 0.35);
    const gt = (name, G, paint, haze) => {
      const [cv, s] = mk2(tw, bandH, res), g = s.createLinearGradient(0, GP, 0, GP + bd); g.addColorStop(0, G[0]); g.addColorStop(0.3, mixc(G[0], G[1], 0.3)); g.addColorStop(1, G[1]);
      s.fillStyle = g; s.fillRect(0, 0, tw, bandH); s.save(); s.translate(0, GP); paint(s); s.restore();
      if (haze) { const hg = s.createLinearGradient(0, GP, 0, GP + 5 * u); hg.addColorStop(0, rgba(hzc, 0.3)); hg.addColorStop(1, rgba(hzc, 0)); s.fillStyle = hg; s.fillRect(0, 0, tw, GP + 5 * u); }
      pat[name] = ss.createPattern(cv, 'repeat');
    };
    gt('rough', PG.rough, s => paintGrass(s, tw, bd, u, 'rough', r6), 1); gt('grass', PG.fairway, s => paintGrass(s, tw, bd, u, 'fairway', r6), 1); gt('tee', PG.tee, s => paintGrass(s, tw, bd, u, 'green', r6), 1); gt('green', PG.green, s => paintGrass(s, tw, bd, u, 'green', r6), 1);
    gt('sand', PG.bunker, s => paintSand(s, tw, bd, u, r6), 0);
    const et = (name, kind, G) => { const [cv, s] = mk2(tw, eh + 2, res); paintEdge(s, tw, eh, u, kind, [mixc(G[0], hzc, 0.24), G[1]], r6); pat[name] = ss.createPattern(cv, 'repeat-x'); };
    et('eFair', 'fairway', PG.fairway); et('eGreen', 'green', PG.green); et('eRough', 'rough', PG.rough);
    return Object.assign(sceneBits(L, M, P, hh, ss), { A, sw, res, cvs, sky, skyH, clouds, hills, hero, bloom, br, shadow, pat, eh, tw, GP });
  }
  // 색·그라디언트 묶음(무늬 타일을 못 만들었을 때도 쓰는 것들). ss가 없으면 그라디언트 대신 단색
  function sceneBits(L, M, P, hh, ss) {
    const PG = P.ground, grad = {}, mid = k => mixc(PG[k][0], PG[k][1], 0.4), lg = (a, b, y1, y2) => { if (!ss) return a; const g = ss.createLinearGradient(0, y1, 0, y2); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
    for (const k in PG) grad[k] = mid(k); // 무늬를 못 쓸 때 칠할 단색
    grad.bwall = P.sh('#b89c68'); grad.wbank = P.sh('#3f6f49'); grad.wrefl = rgba(PG.ob[1], 0.42);
    grad.water = lg(mixc(M.sky[3], M.sea[2], 0.25), mixc(M.sky[1], M.sea[0], 0.5), L.gb, hh);
    grad.stL = lg('rgba(244,255,192,.115)', 'rgba(244,255,192,.035)', L.gb, hh); grad.stD = lg('rgba(29,90,60,.075)', 'rgba(29,90,60,.025)', L.gb, hh); // 깎은 줄무늬: 가까운 쪽으로 갈수록 옅게
    grad.soft = rgba(mixc(mid('fairway'), mid('rough'), 0.5), 0.62); grad.collar = rgba(mixc(mid('fairway'), mid('green'), 0.35), 0.8);
    const dabs = {}; for (const k in PG) dabs[k] = [0, 1, 2, 3, 4, 5, 6].map(j => mixc(PG[k][0], PG[k][1], (j + 0.5) / 7));
    return { L, M, P, grad, dabs, pat: {}, cvs: [], eh: 0, GP: 0 };
  }
  // 움직이지 않는 한 장짜리 배경(작은 그림·결과 장면): 같은 화가 함수를 화면 폭으로 한 번씩. o.A = 그 홀의 풍경, o.Hv = 풍경의 크기를 정하는 가상 높이, o.cl = 구름 설정
  function paintStill(c, W, H, y0, M, seed, o = {}) {
    const A = o.A, L = Object.assign(layout(o.Hv || H, y0, A), o.L || {}), P = palette(M), band = (top, bot, fn) => { c.save(); c.beginPath(); c.rect(0, top, W, bot - top); c.clip(); fn(); c.restore(); };
    paintSky(c, W, H, L, M, rng(seed + 1), o.comp);
    band(0, L.hy + 3 * L.u, () => paintClouds(c, W, L, M, rng(seed + 2), Object.assign({ comp: o.comp, hero: o.hero == null ? 0.22 : o.hero, res: 3 }, o.cl)));
    band(L.hy - (M.alpine ? 62 : M.night ? 28 : A && A.type === 'cliff' ? 42 : 18) * L.u, H, () => paintSea(c, W, L, M, P, rng(seed + 3), A));
    paintCoast(c, W, L, M, P, rng(seed + 4), A); paintMid(c, W, L, M, P, rng(seed + 5), A); if (!o.noNear) paintNear(c, W, L, M, P, rng(seed + 6), A);
    return { L, P };
  }
  // 한 장짜리 땅(작은 그림용)
  function paintTurf(c, W, H, L, P, lieK, rnd) {
    const G = P.ground[lieK] || P.ground.fairway, sand = lieK === 'bunker', kind = lieK === 'green' || lieK === 'tee' ? 'green' : lieK === 'rough' || lieK === 'ob' ? 'rough' : 'fairway', h = H - L.gb, g = c.createLinearGradient(0, L.gb, 0, H); g.addColorStop(0, G[0]); g.addColorStop(1, G[1]);
    c.fillStyle = g; c.fillRect(0, L.gb, W, h);
    c.save(); c.beginPath(); c.rect(0, L.gb, W, h); c.clip(); c.translate(0, L.gb); if (sand) paintSand(c, W, h, L.u, rnd); else paintGrass(c, W, h, L.u, kind, rnd); c.restore();
    const eh = 9 * L.u; c.save(); c.translate(0, L.gb - eh * 0.88 - 2); paintEdge(c, W, eh, L.u, sand ? 'rough' : kind, sand ? P.ground.rough : G, rnd); c.restore();
  }
  /* ================================================================
     장면: 스윙 → 임팩트 → 비행 → 착지를 옆에서. 카메라가 공을 따라가며 줌
     배경은 미리 그린 층을 붙이기만 하고, 치는 땅·깃발·풀잎·효과만 매 프레임 그린다
     ================================================================ */
  const DEPTH = { bunker: 0.22, water: 0.06 }, RANK = { ob: 1, fairway: 2, tee: 3, green: 4, water: 5, bunker: 6 }; // 파인 깊이(m), 지형을 덧칠하는 순서
  const hash = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  function createStage(cv, o) {
    const main = cv.getContext('2d'), reduce = !!o.still, E = 1.4, gender = o.gender === 'f' ? 'f' : 'm', hole = o.hole, comp = !!o.comp;
    let W = 0, H = 0, dpr = 1, raf = 0, last = 0, T = 0, Sc = null, alive = true, drawn = 0, bg = null, bgc = null, sk = null, skc = null, skKey = null, bgKey = '', camKey = '', sv = 0, c = cv.getContext('2d');
    const P = posesFor(o.kind, gender), kind = P.kind, gS = -P.ball[0] / 100; // 골퍼(두 발 사이) 위치, 공 중심 = 0
    const S = {
      phase: 'idle', p: 0, lie: o.lie || 'fairway', strip: o.strip || [], pin: o.pin || null, wind: o.wind || { x: 0, y: 0, sp: 0 },
      cam: { x: 0, k: 0 }, parts: [], smear: [], hit: null, face: 0, cheerT: 0, tracer: [], trA: 0, flash: null, pops: [], shake: 0, shakeT: 0, squash: 0,
      ball: { s: 0, z: (TEE[kind] && o.lie === 'tee') ? TEE[kind] : 0, vis: true, sink: 0, ps: null, pz: 0 }, pose: norm(P.addr), shot: null, idleT: reduce ? 0 : Math.random() * 4, // 움직임 줄이기에서는 가만히 선 어드레스(왜글 중간에 멈춘 모습이 되지 않게)
      teeOn: !!TEE[kind] && o.lie === 'tee'
    };
    const shake = { x: 0, y: 0 }, ALL = [{ s0: -1e4, s1: 1e4, t: S.lie }];
    let pend = null; // 바뀌는 중인 크기
    function resize() {
      const r = cv.getBoundingClientRect(), d = capRatio(r.width, r.height, Math.min(3, window.devicePixelRatio || 1)), bw = Math.round(r.width * d), bh = Math.round(r.height * d);
      if (r.width < 2 || r.height < 2) return false;
      if (bw !== cv.width || bh !== cv.height || d !== dpr || !Sc) {
        // 창을 끌거나 화면을 돌리는 동안에는 프레임마다 다시 그리지 않고 예전 그림을 늘려 보여 준다. 크기가 세 프레임 그대로면 그때 한 번 다시 그림
        if (Sc) { if (!pend || pend.w !== bw || pend.h !== bh || pend.d !== d) { pend = { w: bw, h: bh, d, n: 0 }; return true; } if (++pend.n < 3) return true; }
        pend = null; dpr = d; setBitmap(cv, bw, bh, r);
        if (reduce || !S.shot || !S.shot.launched) S.cam.k = 0; // 새 크기에 맞는 줌으로 바로 맞춤(대기 중일 때)
        const old = Sc; Sc = getScene(r.width, r.height, r.height * 0.83, d, hole, comp); releaseScene(old); FX.look = lookFor(gender, Sc.M); // 미리 그린 배경(같은 홀이면 다시 씀)
        try { // 대기 중 한 장(bg)과, 움직이는 동안 하늘을 합쳐 두는 한 장(sk)
          if (!bg) { bg = document.createElement('canvas'); bgc = bg.getContext('2d', { alpha: false }); sk = document.createElement('canvas'); skc = sk.getContext('2d', { alpha: false }); }
          bg.width = cv.width; bg.height = cv.height; sk.width = cv.width; sk.height = Math.max(1, Math.ceil((Sc.skyH || 1) * d)); skKey = null;
        } catch (e) { dbg(e); bgc = skc = null; }
        bgKey = camKey = '';
      } else pend = null;
      W = r.width; H = r.height; return true;
    }
    const Y0 = () => H * 0.83, k0 = () => (Y0() - H * 0.08) / 2.05;
    const sx = s => W * 0.5 + (s - S.cam.x) * S.cam.k + shake.x, sy = z => Y0() - z * S.cam.k + shake.y;
    const segAt = s => { for (const g of S.strip) if (s >= g.s0 && s < g.s1) return g; return null; };
    // 벙커 바닥·연못 수면이 둘레 땅보다 내려앉은 깊이(px): 가장자리는 완만하게
    const dipMax = t => t === 'water' ? clamp(DEPTH.water * S.cam.k, 1.5, 3.5) : clamp(DEPTH.bunker * S.cam.k, 1.5, 17);
    function dipPx(s) {
      const g = segAt(s); if (!g || !DEPTH[g.t] || !S.cam.k) return 0;
      const k = S.cam.k, dp = dipMax(g.t), lip = Math.max(1, Math.min(dp * 1.8, (g.s1 - g.s0) * k / 3)), e = Math.min(s - g.s0, g.s1 - s) * k;
      return dp * sstep(clamp(e / lip, 0, 1));
    }
    const surfZ = s => S.cam.k ? -dipPx(s) / S.cam.k : 0; // 땅(벙커 바닥·수면) 높이(m)
    const zExag = z => z > 0 ? z * (1 + (E - 1) * (1 - Math.exp(-z / 1.2))) : z; // 높이 과장: 땅 근처는 그대로, 높이 뜨면 1.4배 (꺾이는 데 없이 매끈하게)
    // 공이 그려지는 높이(m): 파인 곳(벙커·연못)의 깊이는 땅에 닿을 때만 따른다. 60cm 넘게 뜨면 평평한 땅 기준이라 궤적이 매끈한 포물선
    const airZ = (s, z) => surfZ(s) * clamp(1 - z / 0.6, 0, 1) + zExag(z);
    const ballR = () => Math.max(S.shot && S.shot.launched ? 3 : 2.2, BALL_R / 100 * S.cam.k); // 날아가는 공은 멀리서도 3px
    const camIdleX = () => kind === 'putter' ? 0.05 : 0.12;

    /* ---------- 배경: 하늘 → 구름 → 해 번짐 → 바다 → 언덕 세 겹 (멀수록 천천히 움직임) ---------- */
    function blit(t, off) { off = ((off % t.tw) + t.tw) % t.tw; c.drawImage(t.cv, Math.round(off * t.res), 0, Sc.sw * t.res, t.cv.height, 0, t.top, Sc.sw, t.h); }
    const camP = [0, 0];
    const skyLayers = co => { const M = Sc.M, br = Sc.br; c.drawImage(Sc.sky, 0, 0, Sc.sw, Sc.skyH); blit(Sc.clouds, co); c.drawImage(Sc.bloom, M.sun[0] * W - br, M.sun[1] * H - br, br * 2, br * 2); };
    function drawBackdrop(pm, co, moving) {
      const L = Sc.L, M = Sc.M, u = L.u;
      if (Sc.flat) { c.fillStyle = M.sky[1]; c.fillRect(0, 0, W, L.hy); c.fillStyle = M.sea[1]; c.fillRect(0, L.hy, W, L.far.base - L.hy); c.fillStyle = Sc.P.mid[0]; c.fillRect(0, L.far.base, W, H - L.far.base); return; } // 미리 그린 층을 못 만들었을 때: 단색 띠
      if (moving && skc) { // 카메라가 움직이는 동안: 하늘·구름·해 번짐을 한 장(불투명, 화면 해상도)에 합쳐 두고 구름이 1px 흐를 때만 다시 합친다 → 매 프레임은 한 번 붙이기
        if (skKey !== co) { skKey = co; const t = c; c = skc; c.setTransform(dpr, 0, 0, dpr, 0, 0); try { skyLayers(co); } finally { c = t; } }
        c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(sk, 0, 0); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      } else skyLayers(co);
      for (const h of Sc.hills) blit(h, pm * h.par);
      const hr = Sc.hero; if (hr) { const x = (((hr.x - pm * hr.par + hr.w) % hr.period) + hr.period) % hr.period - hr.w; if (x < W) c.drawImage(hr.cv, x, hr.y, hr.w, hr.h); }
      // 구름을 따라 천천히 지나가는 구름 그림자 (언덕 위)
      const span = W + 190 * u;
      for (let i = 0; i < 2; i++) { const x = ((((i * 0.55 + 0.25) * span + (co - pm * Sc.clouds.par) * 2 - pm * 1.1) % span) + span) % span - 180 * u; c.drawImage(Sc.shadow, x, L.mid.base - 3 * u + i * 7 * u, 170 * u, 24 * u); }
    }
    // 배경과 땅. 카메라가 멈춰 있으면(대기 중) 한 번 그려 둔 그림을 그대로 붙이고, 움직이는 동안은 바로 그림
    function drawScene() {
      const L = Sc.L, u = L.u, pm = S.cam.x * (W / 360) * 1.6, ck = `${S.cam.x.toFixed(3)}|${S.cam.k.toFixed(3)}|${shake.x}|${shake.y}|${sv}`, k = S.cam.k, sL = S.cam.x - W / 2 / k, sR = S.cam.x + W / 2 / k;
      const moving = ck !== camKey || !bgc, cf = pm * (Sc.flat ? 0.1 : Sc.clouds.par) + T * 1.5 * u, co = moving ? Math.round(cf) : Math.round(cf * 2) / 2; // 구름은 대기 중엔 반 픽셀씩, 카메라가 움직일 땐 1픽셀씩 흐름
      if (moving) { // 카메라가 실제로 움직이는 동안은 층을 늘려 붙일 때 고르게 섞지 않고 가까운 점을 그대로 쓴다(훨씬 가볍고, 움직이는 중이라 차이가 안 보인다). 멈추면 아래 길에서 곱게 다시 그림
        const fast = S.cam.x !== camP[0] || k !== camP[1]; camP[0] = S.cam.x; camP[1] = k;
        camKey = ck; bgKey = ''; c.imageSmoothingEnabled = !fast; drawBackdrop(pm, co, true); drawGround(); c.imageSmoothingEnabled = true;
      }
      else {
        let wet = false; for (const g of S.strip) if (g.t === 'water' && g.s1 > sL && g.s0 < sR) wet = true; // 연못은 잔물결이 움직이므로 매번 그림
        if (bgKey !== ck + co) { bgKey = ck + co; c = bgc; c.setTransform(dpr, 0, 0, dpr, 0, 0); try { drawBackdrop(pm, co, false); if (!wet) drawGround(); } finally { c = main; } }
        c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(bg, 0, 0); c.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (wet) drawGround();
      }
      // 물비늘: 해 아래쪽 바다에 모여 반짝임
      const M = Sc.M, sh = L.far.base - L.hy, sunX = M.sun[0] * W; c.fillStyle = '#ffffff';
      for (let i = 0; i < 16; i++) {
        const a = Math.sin(T * (1.5 + (i % 5) * 0.35) + i * 2.1); if (a < 0.2) continue;
        const row = (i * 7 % 5) / 5, x = i < 10 ? sunX + ((i * 37 % 19) / 19 - 0.5) * W * (0.1 + row * 0.3) : (((i * 97 - pm * 0.3) % W) + W) % W;
        c.globalAlpha = Math.min(1, (a - 0.2) * 1.3); c.fillRect(x, L.hy + 1.5 * u + row * sh * 0.55, (2 + (i * 13 % 5)) * u * (0.5 + row), Math.max(1, 0.9 * u));
      }
      c.globalAlpha = 1;
    }

    /* ---------- 땅: 비스듬히 내려다본 평면. 지형 조각(페어웨이·그린·벙커·연못)이 그 위에 누워 있고, 경계는 소실점 쪽으로 기운다 ---------- */
    const FZ = 0.3, PD = () => W * 1.15; // FZ: 안쪽(깊이)으로 1m = 화면에서 줌 × 0.3 px. PD: 소실점까지의 거리(화면 끝의 경계가 23°쯤 기운다)
    // 방금 만든 경로를 땅 무늬 타일(바탕색까지 칠한 불투명 타일)로 채움. 무늬는 땅(월드)에 붙고, 줌이 2배 바뀔 때마다 다시 같은 크기가 됨
    function texFill(pat, y, col) {
      if (!pat) { if (col) { c.fillStyle = col; c.fill(); } return; }
      const k = S.cam.k, z = k / Math.pow(2, Math.round(Math.log2(k))), r = Sc.res; c.save(); c.translate(sx(0), y); c.scale(z / r, 1 / r); c.fillStyle = pat; c.fill(); c.restore();
    }
    // 조각이 땅에 누운 모양: dF·dN = 먼 쪽·가까운 쪽 깊이(m), n = 둥글기(2 = 타원, 클수록 네모),
    // cF·cN = 화면에서 띠 높이의 몇 배까지만 펼칠지(없으면 제한 없음 → 가까이서 보면 띠를 꽉 채움). 벙커·연못·티는 가까이서도 건너편 턱이 보이게 제한
    function patch(g) {
      const len = g.s1 - g.s0, t = g.t;
      if (t === 'fairway') return { dF: 16, dN: 22, n: 3.2 };
      if (t === 'tee') return { dF: 3.4, dN: 3.8, n: 6, cF: 0.8, cN: 0.84 };
      if (t === 'green') return { dF: clamp(len * 0.42, 5, 14), dN: clamp(len * 0.5, 6, 18), n: 2.3 };
      if (t === 'bunker') return { dF: clamp(len * 0.4, 2.2, 8), dN: clamp(len * 0.5, 2.8, 10), n: 2, cF: 0.72, cN: 0.8, bend: 1 };
      if (t === 'water') return { dF: clamp(len * 0.4, 4, 16), dN: 60, n: 2.6, cF: 0.62 };
      return { dF: 400, dN: 400, n: 12 }; // OB: 말뚝 너머 전부
    }
    // 조각의 테두리(왼쪽·오른쪽 가장자리를 위에서 아래로). 공이 지나는 줄(y0)에서는 정확히 s0~s1이고, 멀어질수록 둥글게 오므라든다
    // 경계마다 씨앗이 달라 조금씩 비스듬하고 구불거린다(이웃한 조각은 같은 경계를 같은 모양으로 나눠 가짐)
    function outline(g, pt, y0, gb) {
      const k = S.cam.k, cx = W * 0.5 + shake.x, pd = PD(), yF = y0 - Math.min(pt.dF * k * FZ, pt.cF ? pt.cF * (y0 - gb) : 1e9), yN = y0 + Math.min(pt.dN * k * FZ, pt.cN ? pt.cN * (H + shake.y - y0) : 1e9);
      const ya = Math.max(yF, gb - 3), yb = Math.min(yN, H + 10), n = clamp(Math.ceil((yb - ya) / 4), 3, 16), half = (g.s1 - g.s0) / 2, wob = clamp(0.07 * k, 1.2, 4.5), Lp = [], Rp = [];
      const hl = hash(Math.round(g.s0 * 3) + 0.37), hr = hash(Math.round(g.s1 * 3) + 0.37), bend = pt.bend ? (hl - 0.5) * Math.min(half * k * 0.22, 16) : 0;
      for (let i = 0; i <= n; i++) {
        const y = ya + (yb - ya) * (0.5 - 0.5 * Math.cos(Math.PI * i / n)), dy = y - y0, tt = clamp(dy < 0 ? dy / (yF - y0) : dy / (yN - y0), 0, 1);
        const ins = half * (1 - Math.pow(1 - Math.pow(tt, pt.n), 1 / pt.n)), fd = 1 - tt * tt * tt, pf = 1 + dy / pd, bx = bend * Math.sin(Math.PI * (dy < 0 ? -tt : tt));
        const ex = (s, h) => cx + (sx(s) - cx) * pf + (dy * (h - 0.5) * 0.6 + (Math.sin(dy * 0.11 + h * 40) - Math.sin(h * 40)) * wob) * fd + bx;
        Lp.push([ex(g.s0 + ins, hl), y]); Rp.push([ex(g.s1 - ins, hr), y]);
      }
      return { L: Lp, R: Rp, yF, yN, ya, yb };
    }
    const trace = (o, dx = 0, dy = 0) => { const Lp = o.L, Rp = o.R; c.moveTo(Lp[0][0] + dx, Lp[0][1] + dy); for (let i = 1; i < Lp.length; i++) c.lineTo(Lp[i][0] + dx, Lp[i][1] + dy); for (let i = Rp.length - 1; i >= 0; i--) c.lineTo(Rp[i][0] + dx, Rp[i][1] + dy); c.closePath(); };
    const xAt = (P2, y) => { let i = 1; while (i < P2.length - 1 && P2[i][1] < y) i++; const a = P2[i - 1], b = P2[i]; return a[0] + (b[0] - a[0]) * clamp((y - a[1]) / ((b[1] - a[1]) || 1), 0, 1); };
    const SMOOTH = t => t === 'fairway' || t === 'tee' || t === 'green';
    function drawGround() {
      const L = Sc.L, Gd = Sc.grad, pat = Sc.pat, y0 = Y0() + shake.y, gb = L.gb + shake.y, k = S.cam.k, bot = H - gb + 10, cx = W * 0.5 + shake.x, pd = PD(), ty = gb - Sc.GP;
      const mg = (W * 0.12 + 24) / k, sL = S.cam.x - W / 2 / k - mg, sR = S.cam.x + W / 2 / k + mg, segs = S.strip.length ? S.strip : ALL, items = [];
      for (let i = 0; i < segs.length; i++) {
        const g = segs[i], t = g.t, a = segs[i - 1], b = segs[i + 1]; if (!RANK[t] || g.s1 < sL || g.s0 > sR) continue;
        let e = g;
        if (t === 'fairway') { const und = x => x && x.t !== 'rough' && x.t !== 'ob' && x.t !== 'fairway'; e = { s0: und(a) ? g.s0 - Math.min(6, (a.s1 - a.s0) * 0.5) : g.s0, s1: und(b) ? g.s1 + Math.min(6, (b.s1 - b.s0) * 0.5) : g.s1, t }; } // 그린·벙커 밑으로 조금 이어져 틈이 안 생김
        else if (t === 'tee') e = { s0: Math.max(g.s0, Math.min(-4.5, g.s1 - 6)), s1: g.s1, t }; // 티잉 구역은 공 뒤 4.5m까지만
        const pt = patch(e); items.push({ g, e, t, o: outline(e, pt, y0, gb), nb: [a ? a.t : 'rough', b ? b.t : 'rough'] });
      }
      items.sort((p, q) => RANK[p.t] - RANK[q.t]);
      // 바탕은 러프(둑·물가·띠 바깥도 같은 풀). 고운 잔디 한 조각이 보이는 땅을 다 덮고 있으면 바탕은 칠하지 않는다
      const full = it => SMOOTH(it.t) && it.o.yF < gb - 3 && it.o.yN > H + 10 && it.o.L.every(p => p[0] < -4) && it.o.R.every(p => p[0] > W + 4);
      if (!items.some(full)) { c.beginPath(); c.rect(-4, gb, W + 8, bot); texFill(pat.rough, ty, Gd.rough); }
      for (const it of items) if (it.t === 'ob') { c.beginPath(); trace(it.o); c.fillStyle = 'rgba(14,42,40,.3)'; c.fill(); } // OB: 말뚝 너머는 더 짙은 풀
      // 고운 잔디의 가장자리: 한 톤 섞인 선으로 부드럽게 하고, 거친 풀이 무리 지어 넘어온 자국을 얹는다(깊이에 붙어 있어 카메라가 움직여도 제자리)
      const bkR = [[], [], [], [], [], [], []], bkF = [[], [], [], [], [], [], []], dq = clamp(k / 30, 0.45, 1), stp = 0.08 * Math.pow(2, Math.max(0, Math.ceil(Math.log2(5 / (0.08 * k * FZ))))) * k * FZ;
      const tufts = it => {
        const o = it.o;
        for (const [P2, dir, sb, nt] of [[o.L, 1, it.e.s0, it.nb[0]], [o.R, -1, it.e.s1, it.nb[1]]]) {
          const bk = nt === 'rough' || nt === 'ob' ? bkR : it.t === 'green' && (nt === 'fairway' || nt === 'tee') ? bkF : null; if (!bk) continue;
          const hb = Math.round(sb * 3) * 0.71, fine = bk === bkF ? 0.55 : 1;
          for (let j = Math.ceil((o.ya - y0) / stp), e = Math.floor((Math.min(o.yb, H + 4) - y0) / stp); j <= e; j++) {
            const h1 = hash(j * 7.3 + hb); if (h1 < 0.28) continue;
            const y = y0 + j * stp, x = xAt(P2, y); if (x < -10 || x > W + 10) continue;
            const f = clamp((y - gb) / (H - gb), 0, 0.999), per = (0.6 + f * 0.7) * fine;
            for (let q = 0, m = 2 + (h1 * 3 | 0); q < m; q++) { const h2 = hash(j * 3.1 + q * 1.7 + hb), yy = y + (q - 1) * 1.3 * per; bk[f * 7 | 0].push(x - dir * 1.5, yy, x + dir * (1.5 + h2 * 6) * dq * per, yy - (h2 - 0.3) * 2.2 * per); }
          }
        }
      };
      const flush = (bk, cols) => { c.lineCap = 'round'; c.lineWidth = 1.9; for (let i = 0; i < 7; i++) { const a = bk[i]; if (!a.length) continue; c.strokeStyle = cols[i]; c.beginPath(); for (let j = 0; j < a.length; j += 4) { c.moveTo(a[j], a[j + 1]); c.lineTo(a[j + 2], a[j + 3]); } c.stroke(); a.length = 0; } };
      // 가장자리 선은 양옆만 따라 긋는다(화면 밖으로 잘린 위·아래를 잇는 선을 그으면 먼 가장자리에 가로 실선이 생긴다)
      const edge = (it, col, lw) => { c.strokeStyle = col; c.lineWidth = lw; c.lineJoin = c.lineCap = 'round'; c.beginPath(); for (const P2 of [it.o.L, it.o.R]) P2.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.stroke(); tufts(it); };
      // 깎은 줄무늬: 소실점으로 모이는 띠. 밝은 띠와 어두운 띠가 번갈아 놓이고 가장자리는 서로 조금 겹쳐 부드럽다. sl = 그린의 빗금(깊이에 따라 옆으로 흐름)
      const stripes = (bw, sl, colA, colB) => {
        const ya = gb - 2, yb = H + 10, fa = 1 + (ya - y0) / pd, fb = 1 + (yb - y0) / pd, sA = (ya - y0) / FZ * sl, sB = (yb - y0) / FZ * sl, ex = (W / 2 + (sl ? 240 : 40)) / k, i0 = Math.floor((S.cam.x - ex) / bw - 1.5), i1 = Math.ceil((S.cam.x + ex) / bw + 0.5);
        for (const par of [0, 1]) {
          const col = par ? colB : colA; if (!col) continue; c.fillStyle = col; c.beginPath();
          for (let i = i0; i <= i1; i++) { if (((i % 2) + 2) % 2 !== par) continue; const xa = sx((i + 0.5) * bw), xb = sx((i + 1.5) * bw); c.moveTo(cx + (xa + sA - cx) * fa - 1.6, ya); c.lineTo(cx + (xb + sA - cx) * fa + 1.6, ya); c.lineTo(cx + (xb + sB - cx) * fb + 1.6, yb); c.lineTo(cx + (xa + sB - cx) * fb - 1.6, yb); c.closePath(); }
          c.fill();
        }
      };
      const clipTo = f => { let n = 0; c.beginPath(); for (const it of items) if (f(it.t)) { trace(it.o); n++; } return n; };
      // 페어웨이·티: 짧게 깎은 잔디 + 줄무늬
      for (const it of items) if (it.t === 'fairway' || it.t === 'tee') { c.beginPath(); trace(it.o); texFill(pat[it.t === 'tee' ? 'tee' : 'grass'], ty, Gd[it.t]); edge(it, Gd.soft, clamp(0.25 * k, 1.4, 2.6)); }
      flush(bkR, Sc.dabs.rough);
      if (k > 2.4) for (const [f, bw] of [[t => t === 'fairway', 4], [t => t === 'tee', 2.2]]) { c.save(); if (clipTo(f)) { c.clip(); c.globalAlpha = clamp((k - 2.4) / 3, 0, 1); stripes(bw, 0, Gd.stL, Gd.stD); } c.restore(); }
      // 그린: 더 고운 결 + 옅은 빗금, 둘레는 한 톤 짙은 띠(프린지)
      for (const it of items) if (it.t === 'green') { c.beginPath(); trace(it.o); texFill(pat.green, ty, Gd.green); edge(it, Gd.collar, clamp(0.3 * k, 1.6, 4.5)); }
      flush(bkR, Sc.dabs.rough); flush(bkF, Sc.dabs.fairway);
      if (k > 6) { c.save(); if (clipTo(t => t === 'green')) { c.clip(); c.globalAlpha = clamp((k - 6) / 8, 0, 1); stripes(1.5, 1, 'rgba(250,255,214,.06)', null); stripes(1.5, -1, null, 'rgba(26,84,58,.045)'); } c.restore(); }
      // 연못: 둑 → 수면(하늘이 비침) → 건너편 둑이 비친 그늘 → 구름 그림자·잔물결 → 물가의 밝은 선과 젖은 테
      for (const it of items) if (it.t === 'water') {
        const o = it.o, wl = dipMax('water'), xa = o.L.reduce((m, p) => Math.min(m, p[0]), 1e9), xb = o.R.reduce((m, p) => Math.max(m, p[0]), -1e9), span = Math.max(1, xb - xa), wy = o.ya + wl, hgt = Math.max(1, Math.min(o.yb, H) - wy), rw = clamp(0.16 * k, 3, 9);
        c.beginPath(); trace(o); c.fillStyle = Gd.wbank; c.fill(); c.save(); c.clip();
        c.beginPath(); trace(o, 0, wl); c.fillStyle = Gd.water; c.fill();
        c.strokeStyle = Gd.wrefl; c.lineWidth = rw; c.beginPath(); trace(o, 0, wl + rw / 2); c.stroke();
        c.fillStyle = 'rgba(255,255,255,.2)'; // 구름이 비친 밝은 자리
        for (let i = 0; i < 2; i++) { const x = xa + ((i * 0.5 + 0.2) * span + T * 3.5) % span; c.beginPath(); c.ellipse(x, wy + hgt * (0.3 + i * 0.3), Math.min(span * 0.2, 44), Math.max(1.2, hgt * 0.06), 0, 0, 7); c.fill(); }
        c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1; c.beginPath();
        for (let i = 0, n = Math.min(40, span / 13); i < n; i++) { const f = hash(i * 1.9 + 0.3), x = xa + ((i * 13 + T * (7 + f * 8)) % Math.max(1, span - 6)), y = wy + 2.5 + f * (hgt - 4), w = 2.5 + f * 4; c.moveTo(x, y); c.quadraticCurveTo(x + w / 2, y - 1.2, x + w, y); }
        c.stroke();
        c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 1; c.beginPath(); trace(o, 0, wl); c.stroke();
        if (Sc.M.night) { // 달빛이 비치는 자리만 밝게. 물결은 바람 방향을 따라 흐른다.
          c.strokeStyle = '#bbddffc4'; c.lineWidth = 1; c.beginPath();
          for (let i = 0; i < 18; i++) {
            const u = hash(3 * i + 0.4), x = Sc.M.sun[0] * W + Math.sin(T * (S.wind.x < 0 ? -1 : 1) + i) * (4 + 15 * u);
            const y = wy + hgt * u; c.moveTo(x, y); c.lineTo(x + 2 + 6 * hash(i + 2), y);
          }
          c.stroke();
        }
        c.restore();
        c.strokeStyle = 'rgba(16,48,44,.45)'; c.lineWidth = 1.6; c.lineJoin = 'round'; c.beginPath(); trace(o); c.stroke();
        if (o.yF > gb - 2) { // 건너편 물가의 부들
          const rh = clamp(0.5 * k, 6, 22), np = o.L.length; c.lineCap = 'round';
          for (const [P2, d] of [[o.L, 1], [o.R, -1]]) { const p = P2[Math.max(1, Math.round(np * 0.16))], ex = p[0] + d * clamp(0.5 * k, 3, 26); if (ex < -12 || ex > W + 12) continue;
            for (let j = 0; j < 3; j++) {
              const x = ex + d * j * 3.2, h = rh * (0.65 + hash(Math.round(it.g.s0 * 7) + j + d) * 0.45), swy = Math.sin(T * 1.6 + j + it.g.s0) * 1.6 + clamp(S.wind.x, -4, 4) * 0.3, by = p[1] + 1.5;
              c.strokeStyle = Sc.P.blade[1]; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x, by); c.quadraticCurveTo(x + swy * 0.3, by - h * 0.5, x + swy, by - h); c.stroke();
              c.strokeStyle = '#7a5134'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(x + swy * 0.82, by - h * 0.86); c.lineTo(x + swy * 0.97, by - h * 0.99); c.stroke();
            } }
        }
      }
      // 벙커: 풀밭에 파인 콩팥 모양. 건너편 벽(그늘) → 턱이 바닥에 드리운 그림자 → 모래 바닥(고무래 자국) → 턱의 풀
      for (const it of items) if (it.t === 'bunker') {
        const o = it.o, dp = dipMax('bunker');
        c.beginPath(); trace(o); c.fillStyle = Gd.bwall; c.fill(); c.save(); c.clip();
        c.beginPath(); trace(o, 0, dp); c.fillStyle = 'rgba(138,111,69,.42)'; c.fill();
        c.beginPath(); trace(o, -Math.min(1.5, dp * 0.2), dp + Math.min(3, dp * 0.4)); texFill(pat.sand, ty + dp, Sc.P.ground.bunker[0]);
        const shade = c.createLinearGradient(0, o.yF + dp, 0, o.yF + dp + 8);
        shade.addColorStop(0, '#3f2a467a'); shade.addColorStop(1, '#3f2a4600');
        c.fillStyle = shade; c.fill();
        c.restore();
        c.strokeStyle = 'rgba(34,74,50,.5)'; c.lineWidth = 1.3; c.lineJoin = 'round'; c.beginPath(); trace(o); c.stroke();
        const st = clamp(0.07 * k, 2.6, 5), ln = clamp(0.055 * k, 1.4, 4.6), D = Sc.dabs.rough; c.lineCap = 'round'; c.lineWidth = clamp(0.03 * k, 1.1, 2.1);
        for (const [ci, far] of [[5, 1], [2, 0], [4, 0]]) { // 건너편 턱은 풀이 모래 위로 살짝 늘어지고, 이쪽 턱은 풀잎이 무리 지어 모래를 가린다(드문드문, 길이도 제각각)
          c.strokeStyle = D[ci]; c.beginPath();
          for (const P2 of [o.L, o.R]) for (let i = 1, acc = 0, n = 0; i < P2.length; i++) {
            const a = P2[i - 1], b = P2[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if ((a[1] < y0 - 1) !== !!far) continue;
            for (acc += d; acc >= st; acc -= st, n++) {
              const t = 1 - (acc - st) / (d || 1), x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, h = hash(n * 1.93 + ci * 5.1 + it.g.s0); if (x < -6 || x > W + 6 || h < (far ? 0.5 : 0.36)) continue;
              const len = ln * (far ? 0.35 + h * 0.5 : 0.3 + h * h * 1.5); c.moveTo(x, y + (far ? -0.5 : 1.2)); c.quadraticCurveTo(x + (h - 0.5) * len * 0.5, y + (far ? len * 0.5 : -len * 0.5), x + (h - 0.45) * len * 1.3, y + (far ? len : -len));
            }
          }
          c.stroke();
        }
      }
      // 먼 쪽 가장자리의 풀(뒤 언덕 위로 삐죽): 러프는 길게, 깎은 잔디는 짧게
      if (pat.eRough) {
        const eh = Sc.eh, ey = gb - eh * 0.88 - 2, cov = [];
        for (const it of items) if (SMOOTH(it.t) && it.o.yF < gb - 1) cov.push([xAt(it.o.L, gb), xAt(it.o.R, gb), it.t]);
        cov.sort((p, q) => p[0] - q[0]);
        let x = -4; c.beginPath(); for (const [a, b] of cov) { if (a > x) c.rect(x, ey, a - x, eh + 2); x = Math.max(x, b); } if (x < W + 4) c.rect(x, ey, W + 4 - x, eh + 2); texFill(pat.eRough, ey);
        for (const [a, b, t] of cov) { c.beginPath(); c.rect(a, ey, b - a, eh + 2); texFill(t === 'green' ? pat.eGreen : pat.eFair, ey); }
      }
      // OB 말뚝: 경계를 따라 안쪽으로 줄지어 선다
      for (const it of items) if (it.t === 'ob') for (const [sb, P2] of [[it.g.s0, it.o.L], [it.g.s1, it.o.R]]) {
        const xs = sx(sb), h0 = clamp(0.9 * k, 10, 30); if (xs < -60 || xs > W + 60) continue;
        for (const d of [-13, -6, 0, 7]) {
          const y = y0 + d * k * FZ; if (y < gb + 2 || y > H + 2 || (d && Math.abs(d) * k * FZ < 7)) continue;
          const x = xAt(P2, y), h = h0 * (1 + (y - y0) / pd * 2), w = Math.max(2, h * 0.1);
          c.fillStyle = Sc.P.shadow; c.fillRect(x - h * 0.7, y, h * 0.7, 1.6);
          c.fillStyle = '#fbf8ee'; c.fillRect(x - w / 2, y - h, w, h); c.fillStyle = 'rgba(96,104,150,.45)'; c.fillRect(x - w / 2, y - h, w * 0.36, h); c.fillStyle = '#e2523f'; c.fillRect(x - w / 2, y - h, w, h * 0.24);
        }
      }
      // 티 마커: 공 줄 앞뒤에 하나씩. 남 = 흰색, 여 = 산호색(지도의 티 표시와 같은 색). 대회 날에는 티 뒤로 깃발 줄
      const tee = items.find(it => it.t === 'tee' && it.g.s0 <= 0 && it.g.s1 > 0);
      if (tee) {
        const col = gender === 'f' ? ['#ff6b57', '#c2463f', '#ffc2b6'] : ['#ffffff', '#c3cae6', '#ffffff'], r0 = clamp(0.062 * k, 1.5, 5), px = (s, y) => cx + (sx(s) - cx) * (1 + (y - y0) / pd);
        if (comp) { // 낮은 말뚝 사이에 색색 깃발 줄
          const y = y0 - Math.min(2.6 * k * FZ, 0.74 * (y0 - gb)), hp = clamp(0.5 * k, 4, 38), xs = [-4.2, -1.4, 1.4, 4.2, 7].map(s => px(s, y)), sag = hp * 0.16;
          c.strokeStyle = 'rgba(255,253,244,.9)'; c.lineWidth = Math.max(0.8, hp * 0.03); c.beginPath(); for (let i = 1; i < xs.length; i++) { c.moveTo(xs[i - 1], y - hp * 0.94); c.quadraticCurveTo((xs[i - 1] + xs[i]) / 2, y - hp * 0.94 + sag * 2, xs[i], y - hp * 0.94); } c.stroke();
          for (let i = 1; i < xs.length; i++) for (let j = 1; j < 6; j++) { const t = j / 6, x = lerp(xs[i - 1], xs[i], t), yy = y - hp * 0.94 + sag * 4 * t * (1 - t), w = Math.max(1.2, hp * 0.085); c.fillStyle = ['#ff6b57', '#cdf24a', '#fffdf4'][(i + j) % 3]; c.beginPath(); c.moveTo(x - w, yy); c.lineTo(x + w, yy); c.lineTo(x + w * 0.2, yy + w * 2.6); c.fill(); }
          for (const x of xs) { c.fillStyle = Sc.P.shadow; c.fillRect(x - hp * 0.6, y, hp * 0.6, 1.4); c.fillStyle = '#fbf8ee'; c.fillRect(x - 1, y - hp, Math.max(1.6, hp * 0.07), hp); c.fillStyle = '#ff6b57'; c.fillRect(x - 1, y - hp, Math.max(1.6, hp * 0.07), hp * 0.16); }
        }
        for (const [d, cap, sz] of [[-1, 0.6 * (y0 - gb), 0.88], [1.1, 0.6 * (H - y0), 1.08]]) {
          const y = y0 + Math.sign(d) * Math.min(Math.abs(d) * k * FZ, cap), x = px(0.55, y), r = r0 * sz, m = new Path2D();
          m.moveTo(x - r, y); m.bezierCurveTo(x - r, y - r * 1.55, x + r, y - r * 1.55, x + r, y); m.quadraticCurveTo(x, y + r * 0.5, x - r, y); m.closePath();
          c.fillStyle = Sc.P.shadow; c.beginPath(); c.ellipse(x - r * 1.5, y + r * 0.12, r * 1.9, Math.max(0.7, r * 0.42), 0, 0, 7); c.fill();
          c.fillStyle = col[0]; c.fill(m);
          if (r > 2) { c.save(); c.clip(m); c.fillStyle = col[1]; c.beginPath(); c.ellipse(x - r * 0.8, y - r * 0.2, r * 0.72, r * 1.4, 0, 0, 7); c.fill(); c.fillStyle = col[2]; c.beginPath(); c.arc(x + r * 0.3, y - r * 0.72, r * 0.26, 0, 7); c.fill(); c.restore(); }
          c.strokeStyle = 'rgba(74,45,34,.8)'; c.lineWidth = Math.min(1.1, Math.max(0.7, r * 0.3)); c.stroke(m);
        }
      }
    }
    // 러프 풀잎과 들꽃·클로버 (앞줄은 공보다 나중에 그려 공이 묻힌 느낌). 한 뿌리에서 서너 잎이 부채꼴로 나고, 뿌리는 깊이가 다른 줄에 흩어져 있다
    function drawBlades(front) {
      const y0 = Y0() + shake.y, gb = Sc.L.gb + shake.y, k = S.cam.k, sL = S.cam.x - W / 2 / k, sR = S.cam.x + W / 2 / k, wnd = clamp(S.wind.x, -4, 4) * 0.25, bh = clamp(0.085 * k, 3, 9);
      const sp = 0.16 * Math.pow(2, Math.max(0, Math.ceil(Math.log2(7 / (0.16 * k))))), segs = S.strip.length ? S.strip : ALL, B = Sc.P.blade;
      const rows = front ? [[0.2, 1.15, 5]] : k > 30 ? [[-0.42, 0.78, 1], [-0.15, 0.95, 3]] : [[-0.15, 0.95, 3]]; // [깊이(m), 크기, 씨앗]
      c.lineWidth = 1.1; c.lineCap = 'round';
      for (let pass = 0; pass < 3; pass++) { // 색마다 한 번에 그림
        c.strokeStyle = B[pass]; c.beginPath();
        for (const g of segs) {
          if ((g.t !== 'rough' && g.t !== 'ob') || g.s1 < sL || g.s0 > sR) continue;
          for (const [d, sz, sd] of rows) {
            const yy = y0 + clamp(d * k * FZ, -0.6 * (y0 - gb), 0.5 * (H - y0)) + 1;
            for (let n = Math.ceil(Math.max(g.s0, sL - sp) / sp), e = Math.min(g.s1, sR + sp); n * sp < e; n++) {
              const h1 = hash(n * 1.37 + sd * 7.1), x = sx((n + h1 * 0.8) * sp), sw = Math.sin(T * 2.2 + n * 0.37 + sd) * 1.3 + wnd, m = k > 10 ? 3 + (h1 * 3 | 0) : 2;
              for (let j = 0; j < m; j++) {
                if ((n + j + sd) % 3 !== pass) continue;
                const h2 = hash(n * 3.1 + j * 1.7 + sd), h = bh * sz * (0.5 + h2 * 1.1), fan = (j - (m - 1) / 2) * bh * 0.3;
                c.moveTo(x + fan * 0.25, yy); c.quadraticCurveTo(x + fan * 0.6 + sw * 0.4, yy - h * 0.55, x + fan + sw, yy - h);
              }
            }
          }
        }
        c.stroke();
      }
      if (front || k < 16) return;
      const cell = 0.42, q0 = clamp(k / 77, 0.42, 1); // 들꽃: 데이지·미나리아재비·클로버·초롱꽃. 띠 전체에 흩어져 있고 가까울수록 크다
      for (const g of segs) {
        if (g.t !== 'rough' || g.s1 < sL || g.s0 > sR) continue;
        for (let n = Math.ceil((Math.max(g.s0, sL) + 0.2) / cell), e = Math.min(g.s1, sR) - 0.3; n * cell < e; n++) {
          const h1 = hash(n); if (h1 > 0.55) continue;
          const h2 = hash(n + 0.5), x = sx((n + h1) * cell), yb = gb + 5 + h2 * (H - gb - 8), q = q0 * (0.7 + h2 * 0.6), hg = (5 + h2 * 6) * q, sw = (Math.sin(T * 1.9 + n) * 1.5 + wnd * 1.4) * q, tx = x + sw, ty = yb - hg, ty2 = (n * 13 % 4 + 4) % 4, r = 1.5 * q;
          if (Math.abs(yb - y0 - 4) < 5 && Math.abs(x - sx(0)) < 14) continue; // 공 바로 앞은 비워 둠
          c.strokeStyle = B[1]; c.lineWidth = 0.9; c.beginPath(); c.moveTo(x, yb); c.quadraticCurveTo(x + sw * 0.3, yb - hg * 0.6, tx, ty); c.stroke();
          if (ty2 === 0) { c.fillStyle = '#ffffff'; c.beginPath(); for (let j = 0; j < 5; j++) { const a = j * 1.2566 + 0.3; c.moveTo(tx + Math.cos(a) * r + r * 0.8, ty + Math.sin(a) * r * 0.8); c.arc(tx + Math.cos(a) * r, ty + Math.sin(a) * r * 0.8, r * 0.8, 0, 7); } c.fill(); c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(tx, ty, r * 0.7, 0, 7); c.fill(); }
          else if (ty2 === 1) { c.fillStyle = '#ffdf4a'; c.beginPath(); c.arc(tx, ty, r * 1.15, 0, 7); c.fill(); c.fillStyle = '#fff6b0'; c.beginPath(); c.arc(tx + r * 0.3, ty - r * 0.3, r * 0.5, 0, 7); c.fill(); }
          else if (ty2 === 2) { c.fillStyle = B[0]; c.beginPath(); for (const a of [0.5, 2.6, 4.7]) { c.moveTo(x + Math.cos(a) * r * 1.3 + r * 1.2, yb - 1 + Math.sin(a) * r * 0.7); c.arc(x + Math.cos(a) * r * 1.3, yb - 1 + Math.sin(a) * r * 0.7, r * 1.2, 0, 7); } c.fill(); c.fillStyle = '#fff2f6'; c.beginPath(); c.arc(tx, ty, r * 1.25, 0, 7); c.fill(); c.fillStyle = '#ffc4d6'; c.beginPath(); c.arc(tx, ty + r * 0.5, r * 0.8, 0, Math.PI); c.fill(); }
          else { c.fillStyle = '#b69cf2'; c.beginPath(); c.ellipse(tx, ty + r * 0.4, r * 0.9, r * 1.4, sw * 0.1, 0, 7); c.fill(); c.fillStyle = '#e3d6ff'; c.beginPath(); c.arc(tx + r * 0.25, ty, r * 0.45, 0, 7); c.fill(); }
        }
      }
    }
    // 핀: 긴 그림자 → 홀컵 → 깃대 → 바람에 펄럭이는 깃발(마디마다 밝은 면·그늘 면)
    function drawPin() {
      if (!S.pin || Math.abs(S.pin.lat) > 40) return;
      const x = sx(S.pin.s); if (x < -60 || x > W + 60) return;
      const k = S.cam.k, y0 = Y0() + shake.y, rx = Math.max(2.6, 0.07 * k), ry = Math.max(1, rx * 0.34);
      const ph = Math.max(30, 2.13 * k), fw = Math.max(11, 0.5 * k), fh = Math.max(7, 0.33 * k), dir = S.wind.x < 0 ? -1 : 1, lw = Math.max(1.3, 0.025 * k), yt = y0 - ph;
      c.strokeStyle = Sc.P.shadow; c.lineWidth = lw * 1.2; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - 1, y0 + 1); c.lineTo(x - ph * 0.85, y0 + 1 + Math.min(ph * 0.06, H * 0.05)); c.stroke();
      c.fillStyle = Sc.P.shadow; c.beginPath(); c.ellipse(x - ph * 0.85 + dir * fw * 0.4, y0 + 1 + Math.min(ph * 0.06, H * 0.05), fw * 0.5, Math.max(1, fh * 0.12), 0, 0, 7); c.fill();
      c.fillStyle = '#14241c'; c.beginPath(); c.ellipse(x, y0 + 0.5, rx, ry, 0, 0, 7); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = 0.8; c.beginPath(); c.ellipse(x, y0 + 0.5, rx, ry, 0, Math.PI, TAU); c.stroke();
      c.lineCap = 'butt'; c.strokeStyle = '#fdfaf0'; c.lineWidth = lw; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, yt - 1); c.stroke();
      c.strokeStyle = 'rgba(104,112,160,.5)'; c.lineWidth = lw * 0.4; c.beginPath(); c.moveTo(x - lw * 0.3, y0); c.lineTo(x - lw * 0.3, yt - 1); c.stroke();
      const n = fw > 20 ? 7 : 4, spd = 5 + (S.wind.sp || 0) * 0.6, wav = t => Math.sin(T * spd - t * 5.4) * fh * 0.17 * (0.2 + t) + t * fh * 0.06, top = [], btm = [];
      for (let i = 0; i <= n; i++) { const t = i / n, X = x + dir * fw * t * (1 - 0.03 * Math.cos(T * spd - t * 4)), a = yt + wav(t); top.push([X, a]); btm.push([X, a + fh * (1 - 0.1 * t)]); }
      c.fillStyle = '#ff6b57'; c.beginPath(); top.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); for (let i = n; i >= 0; i--) c.lineTo(btm[i][0], btm[i][1]); c.closePath(); c.fill();
      for (let i = 1; i <= n; i++) { // 접힌 면
        const down = top[i][1] > top[i - 1][1] + 0.02 * fh; c.fillStyle = down ? 'rgba(150,24,44,.3)' : 'rgba(255,236,190,.2)';
        c.beginPath(); c.moveTo(top[i - 1][0], top[i - 1][1]); c.lineTo(top[i][0], top[i][1]); c.lineTo(btm[i][0], btm[i][1]); c.lineTo(btm[i - 1][0], btm[i - 1][1]); c.fill();
      }
      c.fillStyle = '#ffd98a'; c.beginPath(); c.arc(x, yt - 1, lw * 0.9, 0, 7); c.fill();
    }
    // 공: 아래쪽이 땅(또는 티)에 닿게. 높이 뜰수록 그림자는 작고 흐리게 (해가 오른쪽이라 그림자는 조금 왼쪽)
    function drawBall() {
      const b = S.ball; if (!b.vis) return;
      const r = ballR(), X = sx(b.s), Ys = sy(surfZ(b.s)), Y = sy(airZ(b.s, b.z)) - r, air = b.z > 0.25 && r < 6;
      const zz = Math.max(0, b.z), sr = Math.max(1.8, r * 1.1) / (1 + zz * 0.2);
      c.fillStyle = `rgba(14,34,48,${0.34 / (1 + zz * 0.3)})`; c.beginPath(); c.ellipse(X - r * 0.35 - zz * 0.5, Ys + 0.8, sr * 1.15, Math.max(0.7, sr * 0.32), 0, 0, 7); c.fill();
      c.save();
      if (b.sink > 0) { c.beginPath(); c.rect(0, 0, W, Ys + 0.3); c.clip(); }
      const yy = Y + b.sink * r * 2.1, sq = S.squash, rx = r * (1 + sq * 0.35), ry = r * (1 - sq * 0.28);
      // 셀풍 공: 흰 면 + 왼쪽 아래 그늘 한 톤 + 갈색 선
      const tint = FX.look.ball;
      c.fillStyle = tint[0]; c.beginPath(); c.ellipse(X, yy, rx, ry, 0, 0, 7); c.fill();
      if (r > 2.4) { c.fillStyle = tint[1]; c.beginPath(); c.ellipse(X, yy, rx, ry, 0, 0.75, 3.5); c.quadraticCurveTo(X - rx * 0.1, yy + ry * 0.55, X + rx * Math.cos(0.75), yy + ry * Math.sin(0.75)); c.fill(); }
      if (air) { c.strokeStyle = 'rgba(205,242,74,.4)'; c.lineWidth = 2; c.beginPath(); c.ellipse(X, yy, rx + 1.8, ry + 1.8, 0, 0, 7); c.stroke(); } // 흰 구름 앞에서도 보이게: 라임빛 테 + 짙은 남색 선
      c.strokeStyle = air ? 'rgba(31,42,74,.82)' : 'rgba(74,45,34,.7)'; c.lineWidth = air ? 1.2 : Math.max(0.6, r * 0.17); c.beginPath(); c.ellipse(X, yy, rx, ry, 0, 0, 7); c.stroke();
      c.restore();
      if (S.teeOn) { const h = Math.max(2, TEE[kind] * S.cam.k + 1), tx = sx(0); c.fillStyle = '#f6e9c6'; c.fillRect(tx - 1, Ys - h, 2, h + 1.5); c.fillRect(tx - r * 0.55, Ys - h, r * 1.1, 1.2); }
    }
    // 공 궤적: 하늘에 남는 빛줄기(오래된 쪽부터 옅어짐) + 날아가는 공 뒤의 짧은 혜성 꼬리
    function drawTracer() {
      const tr = S.tracer, n = tr.length; if (n < 2 || S.trA <= 0) return;
      const r = ballR(), pt = i => [sx(tr[i][0]), sy(tr[i][1]) - r];
      c.lineCap = 'round'; c.lineJoin = 'round';
      for (let j = 0; j < 3; j++) { // 세 토막: 뒤쪽일수록 옅게
        const a = Math.floor(n * j / 3), b = j === 2 ? n - 1 : Math.floor(n * (j + 1) / 3), al = S.trA * (0.4 + 0.3 * j); if (b <= a) continue;
        for (const [w, col] of [[3.4, `rgba(20,80,106,${(0.32 * al).toFixed(3)})`], [5.5, `rgba(205,242,74,${(0.3 * al).toFixed(3)})`], [1.8, `rgba(255,255,255,${(0.92 * al).toFixed(3)})`]]) { // 짙은 청록 밑줄: 하늘에서도 구름에서도 읽힘
          c.strokeStyle = col; c.lineWidth = w; c.beginPath(); for (let i = a; i <= b; i++) { const p = pt(i); i > a ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); } c.stroke();
        }
      }
      const sh = S.shot; if (!sh || !sh.st || sh.st.phase !== 'fly' || sh.over || n < 3) return;
      if (sh.q > 0.97 && !reduce) { // 정타는 꼬리 주변에 반짝이는 작은 빛을 남긴다.
        c.fillStyle = Sc.M.night ? '#9ee8ff' : '#fcffc8'; c.beginPath();
        for (let i = n - 3; i >= Math.max(0, n - 24); i--) {
          if (i % 3) continue;
          const p = pt(i), age = (n - i) / 24;
          star(c, p[0], p[1] + Math.sin(i) * (5 + age * 8), (1 - age) * 2.9);
        }
        c.fill();
      }
      const m = Math.min(6, n - 1), L = [], R = []; // 꼬리: 공 쪽은 공 굵기, 뒤로 갈수록 뾰족하게
      for (let i = 0; i <= m; i++) { const p = pt(n - 1 - i), q = pt(Math.max(0, n - 2 - i)), dx = p[0] - q[0], dy = p[1] - q[1], d = Math.hypot(dx, dy) || 1, w = r * 0.95 * (1 - i / m); L.push([p[0] - dy / d * w, p[1] + dx / d * w]); R.push([p[0] + dy / d * w, p[1] - dx / d * w]); }
      c.fillStyle = `rgba(255,255,255,${(0.85 * S.trA).toFixed(3)})`; c.beginPath(); L.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); for (let i = m; i >= 0; i--) c.lineTo(R[i][0], R[i][1]); c.fill();
    }

    /* ---------- 효과: 셀풍 파편·먼지·물보라 (월드 좌표 m). 흐려지지 않고, 또렷한 모양이 커졌다 작아지며 사라진다 ---------- */
    const PUFF = { dirt: ['#b39c6c', '#e8dab0', '#fbf4d8'], turf: ['#7fae5e', '#c5e69e', '#ecf9d0'], sand: ['#c9ae72', '#f3e4b4', '#fffadf'] }, BLOB = [[0, 0, 1], [0.85, 0.2, 0.68], [-0.8, 0.24, 0.6]];
    function burst(type, s, z, n, o2 = {}) {
      for (let i = 0; i < n; i++) {
        const r = Math.random, q = { type, s, z: z + (o2.z || 0), age: 0, life: (o2.life || 900) * (0.7 + r() * 0.6), rot: r() * 6, vr: (r() - 0.5) * 18 };
        if (type === 'chunk') Object.assign(q, { vs: 1.2 + r() * 3.2, vz: 1.5 + r() * 3, size: 0.045 + r() * 0.04, col: r() < 0.5 ? '#6aa84a' : '#8cc45c' });
        if (type === 'blade') Object.assign(q, { vs: (r() - 0.2) * 3, vz: 1 + r() * 2.5, size: 0.05 + r() * 0.04, col: r() < 0.5 ? '#4f8a43' : '#8cc45c' });
        if (type === 'sand') Object.assign(q, { vs: (o2.dir || 1) * (o2.big ? -0.8 + r() * 4.6 : 0.3 + r() * 3.6), vz: 1 + r() * (o2.big ? 5 : 4), size: (o2.big ? 0.025 : 0.015) + r() * 0.025, col: r() < 0.5 ? '#f8ecc2' : '#cdb57a' });
        if (type === 'drop') { const up = i % 3 === 0; Object.assign(q, { vs: (r() - 0.5) * (up ? 1 : 3.4), vz: up ? 5 + r() * 3.5 : 2 + r() * 4, size: (up ? 0.045 : 0.03) + r() * 0.03 }); }
        if (type === 'dust') Object.assign(q, { vs: (r() - 0.4) * 1.2 + (o2.vs || 0) * r(), vz: 0.25 + r() * 0.7, size: 0.055 + r() * 0.06, pal: PUFF[o2.pal] || PUFF.dirt, life: (o2.life || 560) * (0.8 + r() * 0.4) });
        if (type === 'tee') Object.assign(q, { vs: -1 - r(), vz: 2.4 + r(), size: 0.05, vr: 22 });
        if (type === 'conf') Object.assign(q, { vs: (r() - 0.5) * 2.4, vz: 2.5 + r() * 2.5, size: 0.035, col: ['#cdf24a', '#ff8a78', '#8fd0ff', '#ffd59a'][i % 4], life: 1600 });
        if (type === 'spark') Object.assign(q, { vs: (r() - 0.3) * 4.5, vz: 1 + r() * 3.6, size: 0.05 + r() * 0.05, col: i % 2 ? '#ffffff' : '#e9ff8f', life: 380 + r() * 220 });
        S.parts.push(q);
      }
    }
    const ring = (s, life = 700, max = 0.9, col = [255, 255, 255]) => S.parts.push({ type: 'ring', s, z: 0, age: 0, life, max, col });
    function stepParts(dt) {
      for (const q of S.parts) {
        q.age += dt * 1000;
        if (q.type === 'ring' || q.type === 'crown') continue;
        if (q.type === 'dust') { q.s += q.vs * dt; q.z += q.vz * dt; continue; }
        q.vz -= (q.type === 'conf' ? 3.5 : q.type === 'spark' ? 4 : 9.8) * dt; q.s += q.vs * dt; q.z += q.vz * dt; q.rot += q.vr * dt;
        const fz = surfZ(q.s); if (q.z < fz && q.vz < 0) { q.z = fz; q.vz *= -0.25; q.vs *= 0.5; q.vr *= 0.5; if (q.type === 'drop') q.age = q.life; }
      }
      S.parts = S.parts.filter(q => q.age < q.life);
    }
    // 물기둥: 가운데 솟는 물줄기와 양옆으로 벌어지는 물 날개 (흰 면 + 파란 선)
    function drawCrown(q, X, t) {
      const k = S.cam.k, y = sy(surfZ(q.s)) + 1, up = Math.sin(Math.PI * Math.pow(t, 0.55)), w = clamp(0.5 * k, 11, 34) * (0.6 + 0.4 * t), h = clamp(1.5 * k, 24, 78) * up; if (h < 1) return;
      const spike = (dx, lean, hh, ww) => { c.moveTo(X + dx - ww, y); c.quadraticCurveTo(X + dx - ww * 0.3 + lean * 0.5, y - hh * 0.6, X + dx + lean, y - hh); c.quadraticCurveTo(X + dx + ww * 0.5 + lean * 0.4, y - hh * 0.5, X + dx + ww, y); c.closePath(); };
      for (const [col, g] of [['#4f9fd2', 1], ['#f4fbff', 0]]) { c.fillStyle = col; c.beginPath(); spike(0, 0, h + g, w * 0.3 + g); for (const d of [-1, 1]) { spike(d * w * 0.55, d * (w * 0.7 * t + 2), h * 0.64 + g, w * 0.26 + g); spike(d * w, d * (w * 1.1 * t + 3), h * 0.35 + g, w * 0.2 + g); } c.fill(); }
      c.fillStyle = '#b9e2f6'; c.beginPath(); spike(-w * 0.08, 0, h * 0.8, w * 0.11); c.fill();
    }
    function drawParts() {
      const k = S.cam.k;
      for (const q of S.parts) {
        const t = q.age / q.life, a = 1 - t, X = sx(q.s), Y = sy(q.z);
        if (q.type === 'ring') { const rr = (0.15 + q.max * t) * k; c.strokeStyle = `rgba(${q.col.join(',')},${(a * 0.9).toFixed(2)})`; c.lineWidth = 1.2 + a; c.beginPath(); c.ellipse(X, sy(surfZ(q.s)) + 1, Math.max(2, rr), Math.max(0.8, rr * 0.22), 0, 0, 7); c.stroke(); continue; }
        if (q.type === 'crown') { drawCrown(q, X, t); continue; }
        const raw = q.size * k, sz = Math.max(1.4, raw), tiny = q.type === 'tee' || q.type === 'chunk' || q.type === 'blade' || q.type === 'conf' ? clamp((raw - 0.5) / 0.9, 0, 1) : 1; if (tiny <= 0) continue; // 줌이 멀어지면 작은 조각은 옅어지다 사라짐
        if (q.type === 'dust') { // 뭉게 덩어리: 테두리 톤 → 기본 톤 → 밝은 점
          const R = sz * 1.25 * Math.sin(Math.PI * Math.pow(t, 0.6)), fl = q.rot > 3 ? 1 : -1; if (R < 0.7) continue;
          for (const [col, g] of [[q.pal[0], 0.9], [q.pal[1], 0]]) { c.fillStyle = col; c.beginPath(); for (const [ox, oy, rr] of BLOB) { const x = X + ox * fl * R, y = Y + oy * R; c.moveTo(x + rr * R + g, y); c.arc(x, y, rr * R + g, 0, 7); } c.fill(); }
          c.fillStyle = q.pal[2]; c.beginPath(); c.arc(X + R * 0.24, Y - R * 0.3, R * 0.46, 0, 7); c.fill(); continue;
        }
        c.globalAlpha = Math.min(1, a * 2.2) * tiny;
        if (q.type === 'sand') { c.fillStyle = q.col; c.beginPath(); c.arc(X, Y, sz * 0.6, 0, 7); c.fill(); }
        else if (q.type === 'drop') { // 날아가는 방향으로 꼬리가 달린 물방울
          const rr = sz * 0.62; c.save(); c.translate(X, Y); c.rotate(Math.atan2(-q.vz, q.vs));
          for (const [col, g] of [['#4f9fd2', 0.7], ['#f4fbff', 0]]) { c.fillStyle = col; c.beginPath(); c.arc(0, 0, rr + g, -1.5708, 1.5708); c.lineTo(-2.6 * rr - g * 2, 0); c.fill(); }
          c.restore();
        } else if (q.type === 'spark') { // 네 갈래 반짝임
          const R = sz * 1.3 * Math.sin(Math.PI * t); c.fillStyle = q.col; c.beginPath(); for (let i = 0; i < 8; i++) { const an = i * 0.7854, rr = i % 2 ? R * 0.3 : R; c.lineTo(X + Math.cos(an) * rr, Y + Math.sin(an) * rr); } c.fill();
        } else {
          c.save(); c.translate(X, Y); c.rotate(q.rot);
          if (q.type === 'chunk') { c.fillStyle = '#5b3d28'; c.beginPath(); c.roundRect(-sz * 0.75 - 0.7, -sz * 0.5 - 0.7, sz * 1.5 + 1.4, sz + 1.4, sz * 0.3); c.fill(); c.fillStyle = '#8f6239'; c.beginPath(); c.roundRect(-sz * 0.75, -sz * 0.5, sz * 1.5, sz, sz * 0.3); c.fill(); c.fillStyle = q.col; c.fillRect(-sz * 0.75, -sz * 0.5, sz * 1.5, sz * 0.42); } // 뗏장: 흙 + 잔디 윗면
          else if (q.type === 'blade') { c.strokeStyle = q.col; c.lineWidth = Math.max(1.1, sz * 0.3); c.lineCap = 'round'; c.beginPath(); c.moveTo(-sz, 0); c.quadraticCurveTo(0, -sz * 0.8, sz, 0); c.stroke(); }
          else if (q.type === 'tee') { c.fillStyle = '#7a5a38'; c.fillRect(-sz * 0.3 - 0.6, -sz * 1.4 - 0.6, sz * 0.6 + 1.2, sz * 2.8 + 1.2); c.fillStyle = '#f8ecc8'; c.fillRect(-sz * 0.3, -sz * 1.4, sz * 0.6, sz * 2.8); c.fillRect(-sz * 0.7, -sz * 1.4, sz * 1.4, sz * 0.5); }
          else { c.scale(1, Math.cos(q.rot * 1.7)); c.fillStyle = q.col; c.fillRect(-sz * 0.6, -sz * 0.35, sz * 1.2, sz * 0.7); } // 색종이: 뒤집히며 떨어짐
          c.restore();
        }
        c.globalAlpha = 1;
      }
    }
    function pop(text, kind2 = 'good', life = 1100, sub = '') { S.pops.push({ text, sub, kind: kind2, age: 0, life }); }
    function drawPops(dt) {
      for (const p of S.pops) {
        p.age += dt * 1000; const t = p.age / p.life, a = t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25, sc = t < 0.12 ? 0.6 + t / 0.12 * 0.5 : 1.1 - Math.min(0.1, t - 0.12);
        const fs = Math.round(clamp(H * 0.13, 18, 30));
        c.save(); c.globalAlpha = Math.max(0, a); c.translate(W / 2, H * (p.kind === 'info' ? 0.3 : 0.15)); c.scale(sc, sc); // 맞는 순간의 글자는 골퍼 머리 위에
        c.font = `800 ${fs}px Pretendard, system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
        c.lineWidth = 5; c.strokeStyle = 'rgba(52,30,24,.78)'; c.strokeText(p.text, 0, 0);
        c.fillStyle = p.kind === 'good' ? '#e2ff6a' : p.kind === 'bad' ? '#ffc0b0' : '#ffffff'; c.fillText(p.text, 0, 0);
        if (p.sub) { c.font = `700 ${Math.round(fs * 0.5)}px Pretendard, system-ui, sans-serif`; c.lineWidth = 3.5; c.strokeText(p.sub, 0, fs * 0.82); c.fillStyle = '#fbf6ea'; c.fillText(p.sub, 0, fs * 0.82); }
        c.restore();
      }
      S.pops = S.pops.filter(p => p.age < p.life);
    }
    // 임팩트 순간의 강한 대비 그림(한두 장): 세게 맞으면 배경이 하얗게 날아가고, 맞은 자리에서 속도선이 퍼진다
    function drawImpact(t, hit) {
      const a = hit.a, first = t < 32 && a > 0.55, X = sx(0), Y = sy(hit.z) - ballR(), R = Math.hypot(W, H), n = 26, o = first ? 0 : 7;
      if (first) {
        const light = c.createRadialGradient(X, Y, 0, X, Y, H * 0.9);
        light.addColorStop(0, Sc.M.night ? '#9fd4ffad' : '#fff7c9df'); light.addColorStop(1, '#fffcd000');
        c.fillStyle = light; c.fillRect(0, 0, W, H);
      }
      c.fillStyle = first ? `rgba(62,40,58,${(0.8 * a).toFixed(2)})` : `rgba(255,255,255,${(0.8 * a * (1 - t / 105)).toFixed(2)})`; c.beginPath();
      for (let i = 0; i < n; i++) {
        const an = (i + hash(i * 3.3 + o)) / n * TAU, r0 = R * (0.15 + 0.2 * hash(i * 1.7 + o)), wd = 0.01 + 0.022 * hash(i * 5.1 + o);
        c.moveTo(X + Math.cos(an) * r0, Y + Math.sin(an) * r0); c.lineTo(X + Math.cos(an - wd) * R, Y + Math.sin(an - wd) * R); c.lineTo(X + Math.cos(an + wd) * R, Y + Math.sin(an + wd) * R);
      }
      c.fill();
    }
    // 맞는 순간의 빛: 뾰족한 별 모양이 커지며 사라짐(라임 → 흰색 두 겹)
    function drawFlash(now) {
      const f = S.flash; if (!f) return;
      const t = (now - f.t0) / 190; if (t > 1) { S.flash = null; return; }
      const X = sx(0), Y = sy(f.z) - ballR(), r = (7 + 15 * f.q) * (0.55 + 0.7 * Math.sqrt(t));
      const star = (rr, col) => { c.fillStyle = col; c.beginPath(); for (let i = 0; i < 16; i++) { const an = i / 16 * TAU + 0.2, q = i % 2 ? rr * 0.42 : rr * (i % 4 ? 0.78 : 1.25); c.lineTo(X + Math.cos(an) * q, Y + Math.sin(an) * q); } c.fill(); };
      c.globalAlpha = t < 0.45 ? 1 : 1 - (t - 0.45) / 0.55; star(r * 1.3, '#e6ff8c'); star(r * 0.85, '#ffffff'); c.globalAlpha = 1;
    }
    // 클럽 잔상: 빠르게 지나간 헤드의 자취를 초승달 모양 면으로 (프레임 사이를 잘게 나눠 매끈하게). 느릴 땐 없음
    const warp = (sh, t) => { const ti = sh.dk.ti; return t < ti ? ti * Math.pow(t / ti, 1.6) : t + 36 * (1 - Math.exp((ti - t) / 60)); }; // 다운스윙은 천천히 시작해 임팩트에서 가장 빠르고(기울기 1.6), 그 뒤로 매끈하게 풀린다
    function smearStep(sh, t) {
      const a = sh.sm0 == null ? t : sh.sm0, n = clamp(Math.ceil((t - a) / 5), 1, 7); sh.sm0 = t;
      for (let j = 1; j <= n; j++) { const tt = a + (t - a) * j / n, q = poseAt(sh.dk.keys, warp(sh, tt)); S.smear.push([q.CH[0], q.CH[1], q.G[0], q.G[1], tt]); }
      while (S.smear.length && t - S.smear[0][4] > 50) S.smear.shift();
    }
    function drawSmear(gx, gy, sc) {
      const a = S.smear, n = a.length; if (n < 3) return;
      let len = 0; for (let i = 1; i < n; i++) len += Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1]); if (len < 30) return;
      const pt = (i, f) => { const q = a[i], w = 0.4 * (i / (n - 1)) * f; return [gx + (q[0] + (q[2] - q[0]) * w) * sc, gy + (q[1] + (q[3] - q[1]) * w) * sc]; };
      const tint = FX.look.club?.[0] || (Sc.M.night ? '#83d3ff' : '#e6ff96');
      for (const [f, col] of [[1, rgba(tint, 0.47)], [0.35, 'rgba(255,255,255,.82)']]) {
        c.fillStyle = col; c.beginPath(); for (let i = 0; i < n; i++) { const p = pt(i, 0); i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); } for (let i = n - 1; i >= 0; i--) { const p = pt(i, f); c.lineTo(p[0], p[1]); } c.fill();
      }
      c.strokeStyle = rgba(tint, 0.9); c.lineWidth = 1.4; c.beginPath();
      for (let i = 0; i < n; i++) { const p = pt(i, -0.09); c.lineTo(p[0], p[1]); }
      c.stroke();
    }
    // 하늘과 풀밭의 작은 움직임: 바람이 지나가는 흰 선, 가끔 날아가는 새 떼, 풀밭의 나비 (움직임 줄이기에서는 없음)
    const air = { streaks: [], next: 0.6 + Math.random() * 2, birds: null, nextBird: 2 + Math.random() * 9, fly: Math.random() < 0.6 ? { ph: Math.random() * 6, col: ['#ffffff', '#ffe46a', '#cfe6ff'][Math.random() * 3 | 0], s: (Math.random() < 0.5 ? -1.1 : 0.9) * (1 + Math.random() * 0.6) } : null };
    function drawAir(dt) {
      if (reduce) return;
      const u = Sc.L.u, dir = S.wind.x < 0 ? -1 : 1, sp = S.wind.sp || Math.abs(S.wind.x) || 0;
      air.next -= dt;
      if (air.next < 0 && sp > 0.4 && air.streaks.length < 3) { air.next = clamp(3.4 - sp * 0.3, 0.9, 3.4) * (0.6 + Math.random() * 0.8); air.streaks.push({ x: Math.random() * W, y: H * (0.16 + Math.random() * 0.46), age: 0, life: 1.1 + Math.random() * 0.6, len: (46 + Math.random() * 60) * u, amp: (2.5 + Math.random() * 4.5) * u, ph: Math.random() * 6 }); }
      c.lineCap = 'round'; c.lineJoin = 'round';
      for (const q of air.streaks) {
        q.age += dt; const v = (60 + sp * 14) * u, x0 = q.x + dir * v * q.age, al = Math.sin(Math.PI * clamp(q.age / q.life, 0, 1));
        for (let j = 0; j < 2; j++) {
          const L2 = q.len * (j ? 0.5 : 1), oy = j * 6 * u, ox = j * 20 * u; c.strokeStyle = `rgba(255,255,255,${(al * (j ? 0.5 : 0.78)).toFixed(2)})`; c.lineWidth = (j ? 1.1 : 1.7) * Math.max(0.8, u);
          c.beginPath(); for (let i = 0; i <= 10; i++) { const w = i / 10, x = x0 - dir * (ox + w * L2), y = q.y + oy + Math.sin(w * 3.4 + q.ph + q.age * 2) * q.amp * (0.35 + w * 0.65); i ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke();
        }
      }
      air.streaks = air.streaks.filter(q => q.age < q.life);
      if (Sc.M.night) {
        // 밤에는 새와 나비 대신 풀밭의 반딧불. 멀리서 공을 따라갈 때는 그리지 않는다.
        if (S.cam.k > 30 && S.phase === 'idle') for (let i = 0; i < 9; i++) {
          const x = hash(i + 0.17) * W + Math.sin(i + 0.7 * T) * 9, y = H * (0.59 + 0.19 * hash(2 * i + 4)) + Math.cos(i + T) * 4;
          c.globalAlpha = 0.5 + Math.sin(i * 5 + 1.7 * T) * 0.4;
          c.fillStyle = '#d8ff8c45'; c.beginPath(); c.arc(x, y, 3.2, 0, TAU); c.fill();
          c.fillStyle = '#edffb9'; c.beginPath(); c.arc(x, y, 1, 0, TAU); c.fill();
        }
        c.globalAlpha = 1; return;
      }
      air.nextBird -= dt;
      if (air.nextBird < 0 && !air.birds) { const d = Math.random() < 0.5 ? 1 : -1; air.birds = { d, x: d > 0 ? -30 * u : W + 30 * u, y: H * (0.1 + Math.random() * 0.2), v: (15 + Math.random() * 9) * u, list: Array.from({ length: 2 + (Math.random() * 3 | 0) }, (_, i) => [i * (9 + Math.random() * 8) * u, (Math.random() - 0.5) * 13 * u, Math.random() * 6, 0.75 + Math.random() * 0.45]) }; }
      const fl = air.birds;
      if (fl) { // 멀리 나는 새: 날갯짓하는 짧은 두 획
        fl.x += fl.d * fl.v * dt; c.strokeStyle = 'rgba(54,60,104,.72)'; c.lineWidth = Math.max(1, 1.15 * u); c.beginPath();
        for (const [ox, oy, ph, sz] of fl.list) { const x = fl.x - fl.d * ox, y = fl.y + oy + Math.sin(T * 1.3 + ph) * 2 * u, f = Math.sin(T * 7.5 + ph), wy = Math.max(f, -0.25) * 2.8 * u * sz, ws = 4.2 * u * sz; c.moveTo(x - ws, y - wy); c.quadraticCurveTo(x - ws * 0.4, y - wy * 0.25 - 1.3 * u, x, y); c.quadraticCurveTo(x + ws * 0.4, y - wy * 0.25 - 1.3 * u, x + ws, y - wy); }
        c.stroke(); if (fl.x < -90 * u || fl.x > W + 90 * u) { air.birds = null; air.nextBird = 11 + Math.random() * 16; }
      }
      const bf = air.fly;
      if (bf && S.cam.k > 30) { // 나비: 골퍼 가까운 풀밭 위를 팔랑팔랑
        const tt = T * 0.5 + bf.ph, s = gS + bf.s + Math.sin(tt * 1.3) * 0.42 + Math.sin(tt * 2.9) * 0.12, z = 0.36 + Math.sin(tt * 1.9) * 0.16 + Math.sin(tt * 4.3) * 0.06, X = sx(s), Y = sy(z), f = Math.abs(Math.sin(T * 13 + bf.ph)), r = clamp(0.036 * S.cam.k, 1.8, 3.4);
        c.fillStyle = bf.col; c.strokeStyle = 'rgba(74,45,34,.8)'; c.lineWidth = 0.6; c.beginPath(); // 날개 두 장: 접었다 폈다
        for (const d of [-1, 1]) { const wx = d * r * (0.35 + 1.25 * f); c.moveTo(X, Y + r * 0.3); c.quadraticCurveTo(X + wx * 1.25, Y - r * 1.7, X + wx, Y - r * 0.2); c.quadraticCurveTo(X + wx * 0.9, Y + r * 0.9, X, Y + r * 0.3); }
        c.fill(); c.stroke(); c.fillStyle = 'rgba(62,42,36,.9)'; c.fillRect(X - 0.45, Y - r * 0.5, 0.9, r * 1.1);
      }
    }
    // 골퍼의 뒤따르는 움직임과 표정: 포니테일·옷자락은 몸보다 늦게 따라오고 멈추면 출렁이다 가라앉는다. 가끔 눈을 깜빡인다
    const FX = { look: null, pony: null, hem: 0, lock: 0, blink: 0, gaze: null, effort: 0 }, rig = { pv: [[0, 0], [0, 0], [0, 0]], hv: 0, pg: null, blink: 1.2 + Math.random() * 3 };
    const gripR = p => { const dx = p.CH[0] - p.G[0], dy = p.CH[1] - p.G[1], L = Math.hypot(dx, dy) || 1; return [p.G[0] + dx / L * 6, p.G[1] + dy / L * 6]; };
    function stepRig(dt) {
      const p = S.pose, g = p.G; let vx = 0, vy = 0;
      if (rig.pg && dt > 0) { vx = clamp((g[0] - rig.pg[0]) / dt, -900, 900); vy = clamp((g[1] - rig.pg[1]) / dt, -900, 900); } rig.pg = [g[0], g[1]]; // 손의 빠르기 = 몸이 도는 빠르기
      const sp = Math.hypot(vx, vy), wnd = clamp(S.wind.x, -6, 6), gust = 1 + Math.abs(wnd) * 0.3;
      if (gender === 'f') { // 포니테일: 마디마다 제자리로 돌아가려는 용수철. 몸이 빠르게 돌면 반대쪽으로 밀리고 위로 들린다
        const A = ponyAnchor(p, headTilt(p)); if (!FX.pony) FX.pony = PONY.map(v => add(A, v));
        for (let n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n, s = 0; s < n; s++) for (let i = 0; i < 3; i++) {
          const q = FX.pony[i], v = rig.pv[i], w = (i + 1) / 3, kk = 130 - i * 30, dd = 9 - i * 1.5;
          const tx = A[0] + PONY[i][0] + (wnd * 0.9 + Math.sin(T * 1.7 + i * 0.9) * 0.8 * gust) * w, ty = A[1] + PONY[i][1];
          v[0] += ((tx - q[0]) * kk - v[0] * dd - vx * 3.4 * w) * h; v[1] += ((ty - q[1]) * kk - v[1] * dd - sp * 1.5 * w) * h; q[0] += v[0] * h; q[1] += v[1] * h;
          const ex = q[0] - tx, ey = q[1] - ty, e = Math.hypot(ex, ey), lim = 8 + i * 5; if (e > lim) { q[0] = tx + ex / e * lim; q[1] = ty + ey / e * lim; } // 너무 멀리 날리지 않게
        }
      }
      const tgt = clamp(-vx * 0.012 + wnd * 0.35 + Math.sin(T * 2.1) * 0.35 * gust, -6, 6); // 스커트 자락·옆머리
      rig.hv += ((tgt - FX.hem) * 110 - rig.hv * 8) * dt; FX.hem = clamp(FX.hem + rig.hv * dt, -7, 7); FX.lock = FX.hem * 0.22;
      rig.blink -= dt; if (rig.blink < -0.15) rig.blink = 2 + Math.random() * 3.4; FX.blink = rig.blink < 0 ? Math.sin(Math.min(1, -rig.blink / 0.15) * Math.PI) : 0;
      FX.gaze = S.shot && S.shot.launched && S.face >= 0 && !S.cheerT ? [0.9, -0.5] : null; // 친 뒤에는 날아가는 공을 본다
    }

    /* ---------- 매 프레임 ---------- */
    const needLoop = () => !reduce || S.phase !== 'idle' || S.parts.length || S.pops.length || pend;
    function frame(now) {
      raf = 0; if (!alive) return;
      const calm = S.phase === 'idle' && !S.parts.length && !S.pops.length; // 가만히 있을 땐 초당 30번만 그려 배터리 절약
      if (!calm || now - drawn > 30) {
        drawn = now; const pf = dev && dev.perf, t0 = pf ? performance.now() : 0; // 시험할 때만 그리기 시간을 잼(GolfArt.dev)
        try { draw(now); } catch (e) { dbg(e); }
        if (pf) { if (pf.flush) c.getImageData(0, 0, 1, 1); const d = performance.now() - t0; pf.n = (pf.n || 0) + 1; pf.ms = (pf.ms || 0) + d; pf.max = Math.max(pf.max || 0, d); }
      }
      if (needLoop()) raf = requestAnimationFrame(frame);
    }
    // 현재 스윙 자세를 땅에 투영한다. 클럽 끝과 손의 그림자도 몸과 함께 움직인다.
    function playerShadow(x, y, sc) {
      if (sc < 0.12) return;
      const p = S.pose, hips = mid(p.HL, p.HR);
      c.save(); c.translate(x, y + 1); c.transform(sc, 0, sc * (Sc.M.night ? 0.38 : 0.65), -sc * 0.12, 0, 0);
      c.fillStyle = Sc.P.shadow; c.beginPath();
      seg(c, p.AL, p.KL, 6, 8); seg(c, p.KL, p.HL, 8, 9);
      seg(c, p.AR, p.KR, 6, 8); seg(c, p.KR, p.HR, 8, 9);
      seg(c, hips, p.NK, 14, 16); seg(c, p.NK, p.H, 8, 15);
      seg(c, p.SL, p.EL, 6, 5); seg(c, p.EL, p.G, 5, 4);
      seg(c, p.SR, p.ER, 6, 5); seg(c, p.ER, p.G, 5, 4);
      seg(c, p.G, p.CH, 1.8, 3);
      c.fill(); c.restore();
    }
    function draw(now) {
      const dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 0.016; last = now; if (!reduce) T += dt;
      let ok = false; try { ok = resize(); } catch (e) { dbg(e); } // 그림 준비가 실패해도 아래 update(샷 진행·콜백)는 돈다
      if (ok && !S.cam.k) { S.cam.k = k0(); S.cam.x = camIdleX(); }
      update(now, dt, ok);
      if (ok && Sc) {
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        const hit = S.hit && now - S.hit.t0 < 105 ? S.hit : (S.hit = null);
        drawScene(); drawBlades(false); drawPin(); drawAir(dt);
        if (hit) drawImpact(now - hit.t0, hit); // 골퍼와 공은 이 위에 또렷하게 그려짐
        const gz = surfZ(gS), sc = S.cam.k / 100, gx = sx(gS);
        if (gx > -250 && gx < W + 250) {
          const gy = sy(gz) - LANE * sc;
          playerShadow(gx, gy, sc);
          drawGolfer(c, S.pose, kind, gx, gy, sc, gender, FX);
          drawSmear(gx, gy, sc);
        }
        drawTracer(); drawFlash(now); drawBall(); drawBlades(true); drawParts(); drawPops(dt);
      }
    }
    const kick = () => { if (!raf && alive) raf = requestAnimationFrame(frame); };
    function update(now, dt, ok) {
      if (S.shake > 0) { const t = Math.max(0, now - S.shakeT) / 170; if (t > 1) { S.shake = 0; shake.x = shake.y = 0; } else { const a = S.shake * (1 - t); shake.x = (Math.random() - 0.5) * 2 * a; shake.y = (Math.random() - 0.5) * 2 * a; } }
      if (S.squash > 0) S.squash = Math.max(0, S.squash - dt * 14);
      if (S.phase === 'idle') { // 숨쉬기(어깨가 오르내리고 가슴이 살짝 넓어짐) + 가끔 왜글, 가끔 목표 쪽을 봄
        S.idleT += reduce ? 0 : dt; const o = norm(P.addr), br = Math.sin(S.idleT * 1.7);
        for (const k of ['H', 'NK', 'SL', 'SR']) o[k][1] += br * 0.6; o.H[1] += Math.sin(S.idleT * 1.7 - 0.6) * 0.25; o.SL[0] += br * 0.3; o.SR[0] -= br * 0.3;
        if (kind !== 'putter') { const wg = Math.pow(Math.max(0, Math.sin(S.idleT * 1.1)), 6), back = backPose(P, kind, 0.1); for (const k of ['G', 'CH', 'EL', 'ER']) o[k] = mid(o[k], back[k], wg); }
        const look = Math.pow(Math.max(0, Math.sin(S.idleT * 0.55 + 2.2)), 12); o.turn = 0.5 * look; o.down = 1 - 0.8 * look;
        S.pose = o;
      } else if (S.phase === 'back') S.pose = backPose(P, kind, S.p);
      else if (S.phase === 'hold') { const o = backPose(P, kind, S.p); o.CH[0] += Math.sin(T * 40) * 0.3; S.pose = o; }
      else if (S.phase === 'swing' && !reduce) swingStep(now, dt);
      if (S.phase !== 'swing') FX.effort = S.phase === 'hold' ? 0.3 : 0;
      if (!reduce) stepRig(dt);
      if (S.shot && S.shot.over && S.trA > 0) S.trA = Math.max(0, S.trA - dt * 0.7);
      const b = S.ball; if (b.sinkT) b.sink = clamp((now - b.sinkT) / 260, 0, 1); // 홀컵에 떨어짐
      stepParts(dt);
      if (ok) camera(dt);
    }
    // 카메라: 평소엔 골퍼 클로즈업. 임팩트 직후엔 잠깐 골퍼(피니시)를 보여 주고,
    // 그다음 골퍼와 공을 함께 담다가, 멀어지면 공을 따라가며 높이에 맞춰 줌. 공은 항상 화면 안
    const HOLD = 230;
    function camera(dt) {
      const sh = S.shot, kk = k0(), fly = !!(sh && sh.launched && !reduce);
      let tx = camIdleX(), tk = kk, keep = 0, pin = false, rate = fly ? 7 : 9;
      if (fly) {
        const st = sh.st || { s: 0, z: 0 };
        if (sh.fl.putt) { const lo = gS - 0.6, hi = Math.max(sh.fl.sF, S.pin && Math.abs(S.pin.lat) < 4 ? S.pin.s : 0, 0.5) + 0.8; tk = Math.min(kk, W * 0.86 / (hi - lo)); tx = (lo + hi) / 2; }
        else if (sh.ft > HOLD) { // 임팩트 뒤 잠깐은 가까이서 피니시를 보여 주고(HOLD), 그다음에 뒤로 빠진다
          const za = Math.max(0, airZ(st.s, Math.max(0, st.z))), kY = (Y0() - H * 0.18) / (za + 1.2), kB = W * 0.84 / Math.max(1, st.s + 3.6 - gS); // 파인 곳(물·벙커)의 깊이는 줌에 넣지 않음: 음수가 되면 줌이 깨진다
          const untilLand = sh.fl.events[0].t - sh.ft;
          if (kB > W / 80 && untilLand > 240 && !sh.follow) { // 골퍼를 왼쪽에 둔 채 뒤로 빠지며 공을 담음
            const e = sstep(clamp((sh.ft - HOLD) / 300, 0, 1)); tk = Math.exp(lerp(Math.log(kk), Math.log(Math.min(kk, kB, kY)), e)); rate = 0;
            if (sh.fr0 == null) sh.fr0 = (W * 0.5 + (gS - S.cam.x) * S.cam.k) / W; pin = lerp(sh.fr0, 0.11, e); // 골퍼의 화면 위치(비율)
          }
          else {
            // 비행 중에는 공 앞쪽을 넓게 보여 주다가 바운드부터 공을 중앙에 두고 가까이 따라간다.
            const landing = sstep(clamp((400 - untilLand) / 760, 0, 1));
            tk = clamp(Math.min(kk * lerp(0.5, 0.76, landing), kY), 0.8, kk);
            tx = st.s + W * lerp(0.13, 0.025, landing) / tk;
            sh.follow = sh.follow || performance.now(); keep = clamp((performance.now() - sh.follow) / 600, 0.15, 1);
          }
        }
      }
      if (!(tk > 0.5) || !isFinite(tk)) tk = kk; if (!isFinite(tx)) tx = camIdleX(); // 어떤 경우에도 깨진 값은 카메라에 넣지 않음
      const pk = S.cam.k, px = S.cam.x;
      S.cam.k = rate ? Math.exp(lerp(Math.log(S.cam.k), Math.log(tk), 1 - Math.exp(-dt * rate))) : tk;
      if (pin !== false) S.cam.x = gS - (pin - 0.5) * W / S.cam.k; else S.cam.x = lerp(S.cam.x, tx, 1 - Math.exp(-dt * (fly ? 7 : 9)));
      if (keep > 0 && S.ball.vis) { // 공이 화면 밖으로 나가지 않게 (천천히 걸리도록)
        const za = airZ(S.ball.s, Math.max(0, S.ball.z)), kmax = (Y0() - H * 0.1) / Math.max(0.3, za); if (S.cam.k > kmax) S.cam.k = lerp(S.cam.k, kmax, keep);
        const X = W * 0.5 + (S.ball.s - S.cam.x) * S.cam.k; if (X > W * 0.88) S.cam.x += (X - W * 0.88) / S.cam.k * keep; if (X < W * 0.08) S.cam.x -= (W * 0.08 - X) / S.cam.k * keep;
      }
      if (!(S.cam.k > 0) || !isFinite(S.cam.k)) S.cam.k = pk > 0 && isFinite(pk) ? pk : kk; if (!isFinite(S.cam.x)) S.cam.x = isFinite(px) ? px : camIdleX();
    }
    function swingStep(now, dt) {
      const sh = S.shot, raw = Math.max(0, now - sh.t0), ti = sh.dk.ti, hs = sh.hs || 0, t = raw < ti + hs ? Math.min(raw, ti) : raw - hs; // 세게 맞으면 임팩트 자세로 잠깐 멈췄다가(공도 함께) 터져 나감
      S.pose = poseAt(sh.dk.keys, warp(sh, t));
      FX.effort = kind === 'putter' ? 0 : sstep(clamp((t - ti * 0.45) / (ti * 0.4), 0, 1)) * (1 - sstep(clamp((t - ti - 110) / 220, 0, 1))); // 내려칠 때만 눈썹에 힘이 들어감
      if (t < ti + 330) smearStep(sh, t); else if (S.smear.length) S.smear = [];
      if (S.cheerT) { // 들어갔다: 두 팔을 번쩍 들고 활짝 웃음
        const e = sstep(clamp((now - S.cheerT - 140) / 380, 0, 1)), a = S.pose; if (e > 0) { S.pose = mixP(a, P.cheer, e); S.pose.HT = mid(gripR(a), P.cheer.HT, e); }
        S.pose.smile = 1;
      } else if (S.face) { S.pose.smile = S.face; if (S.face < 0) S.pose.down = Math.max(S.pose.down, 0.6); } // 잘 맞으면 미소, 빗맞거나 물·OB면 아쉬운 얼굴
      if (!sh.launched && t >= sh.dk.ti) launch(now);
      if (!sh.launched) return;
      if (raw >= ti + hs) sh.ft += dt * 1000 * sh.speed;
      const ft = sh.ft, st = sh.fl.at(Math.min(ft, sh.fl.T)); sh.st = st;
      S.ball.s = st.s; S.ball.z = st.z + (st.phase === 'fly' && ft < 100 ? sh.z0 * (1 - ft / 100) : 0);
      if (st.phase === 'fly') S.tracer.push([st.s, airZ(st.s, S.ball.z)]);
      for (const ev of sh.fl.events) if (!ev.done && ft >= ev.t) { ev.done = true; onEvent(ev, st); }
      if (sh.onFrame) sh.onFrame(st, ft);
      if (ft >= sh.fl.T) sh.over = true;
      if (ft >= sh.fl.T + sh.hold && !sh.finished) { sh.finished = true; if (sh.onDone) sh.onDone(); }
    }
    function launch(now) {
      const sh = S.shot; sh.launched = true; sh.ft = 0; sh.z0 = S.ball.z; S.squash = 1; S.trA = 1; S.tracer = [[0, airZ(0, S.ball.z)]];
      S.flash = kind === 'putter' ? null : { t0: now, q: sh.q, z: S.ball.z + surfZ(0) };
      S.hit = kind === 'putter' ? null : { t0: now, a: clamp((0.4 + 0.6 * sh.p) * (0.45 + 0.55 * sh.q), 0, 1), z: S.ball.z + surfZ(0) };
      S.face = sh.q > 0.97 ? 0.45 : sh.miss > 0.6 ? -1 : 0;
      S.shake = kind === 'driver' ? 4 * (0.6 + 0.4 * sh.q) : kind === 'putter' ? 0 : 2.6 * (0.6 + 0.4 * sh.q); S.shakeT = now;
      Sfx.impact(kind, sh.q, sh.p, S.lie);
      if (kind === 'putter') ring(0, 240, 0.25, [222, 253, 217]);
      else if (sh.q > 0.82) ring(0, 300, 0.9, Sc.M.night ? [136, 213, 255] : [221, 255, 121]);
      if (kind !== 'putter') {
        if (S.teeOn) { S.teeOn = false; burst('tee', 0.02, 0.01, 1, { life: 1100 }); burst('dust', 0.02, 0, 3, { pal: 'turf' }); }
        else if (S.lie === 'bunker') { burst('sand', 0.05, surfZ(0), 60, { life: 1100, big: 1 }); burst('dust', 0.1, surfZ(0) + 0.05, 9, { pal: 'sand', life: 900, vs: 1.4 }); }
        else if (S.lie === 'rough') { burst('blade', 0.05, 0.02, 14); burst('chunk', 0.05, 0.01, 4); burst('dust', 0.05, 0.02, 2, { pal: 'turf' }); }
        else if (S.lie !== 'green') { burst('chunk', 0.06, 0.01, 9); burst('blade', 0.05, 0.02, 6); burst('dust', 0.06, 0.03, 3, { pal: 'dirt', vs: 0.9 }); }
        if (sh.q > 0.97) { pop('정타!', 'good', 950); burst('spark', 0.02, S.ball.z + 0.06, 6); } else if (sh.miss > 0.6) pop('빗맞음', 'bad', 950);
      }
      if (sh.onImpact) sh.onImpact();
    }
    function onEvent(ev, st) {
      const s = st.s, sh = S.shot;
      if (ev.type === 'land' || ev.type === 'bounce') {
        Sfx.land(ev.surf, ev.k);
        if (ev.surf === 'water') { S.ball.vis = false; S.face = -1; S.parts.push({ type: 'crown', s, z: 0, age: 0, life: 760 }); burst('drop', s, surfZ(s), 30, { life: 1300 }); ring(s, 900, 1.6, [230, 246, 255]); ring(s, 1300, 2.6, [230, 246, 255]); ring(s, 1700, 3.4, [230, 246, 255]); }
        else if (ev.surf === 'bunker') { burst('sand', s, surfZ(s), 24, { dir: 1, life: 800 }); burst('dust', s, surfZ(s) + 0.05, 5, { pal: 'sand' }); S.ball.sink = 0.35; }
        else if (ev.surf === 'rough' || ev.surf === 'ob') { burst('blade', s, 0.01, Math.round(9 * ev.k) + 2); if (ev.surf === 'ob') S.face = -1; }
        else { burst('dust', s, 0.02, Math.round(5 * ev.k) + 1, { pal: ev.surf === 'green' ? 'turf' : 'dirt' }); if (ev.k > 0.5) ring(s, 600, 0.7); }
      }
      if (ev.type === 'roll') Sfx.roll(ev.dur / 1000 / sh.speed, ev.surf);
      if (ev.type === 'cup') { Sfx.cup(); S.ball.sinkT = S.cheerT = performance.now(); ring(s, 800, 0.5, [216, 255, 90]); pop('땡그랑!', 'good', 1100); burst('conf', s, 0.1, 18); burst('spark', s, 0.25, 7); }
      if (ev.type === 'stop' && sh.label) pop(sh.label.text, 'info', sh.hold + 400, sh.label.sub);
      if (sh.onEvent) sh.onEvent(ev, st);
    }
    kick();
    // 크기가 바뀌면 다시 그림(움직임 줄이기에서는 대기 중 그리기를 멈춰 두므로 꼭 필요). 처음에 크기가 0이던 캔버스가 보이게 될 때도 여기로 온다
    let ro = null; try { if (window.ResizeObserver) { ro = new ResizeObserver(() => kick()); ro.observe(cv); } else window.addEventListener('resize', kick); } catch (e) { dbg(e); }

    return {
      setPhase(ph, p = 0) { if (S.phase === 'swing') return; S.phase = ph; S.p = p; if (ph === 'back' || ph === 'hold') Sfx.unlock(); kick(); },
      // 스윙 시작: 임팩트 때 공이 날아가고, 시간표(fl)대로 착지·굴러감. onFrame으로 지도도 같이 움직임
      swing(o2) {
        if (o2.strip) { S.strip = o2.strip; sv++; }
        if (o2.pin) S.pin = o2.pin;
        const from = S.phase === 'idle' ? P.addr : backPose(P, kind, S.p), dk = downKeys(P, kind, from, o2.p);
        S.shot = Object.assign({ t0: performance.now(), dk, launched: false, hold: 700, speed: 1, ft: 0 }, o2); S.phase = 'swing'; S.smear = []; S.face = 0; S.cheerT = 0;
        S.shot.hs = kind !== 'putter' && (0.4 + 0.6 * (o2.p || 0)) * (0.45 + 0.55 * (o2.q || 0)) > 0.55 ? 34 : 0;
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
      destroy() { alive = false; if (raf) cancelAnimationFrame(raf); raf = 0; if (ro) ro.disconnect(); else window.removeEventListener('resize', kick); releaseScene(Sc); Sc = null; if (bg) bg.width = bg.height = 0; if (sk) sk.width = sk.height = 0; try { cv.width = cv.height = 0; } catch (e) {} }, // 화면의 캔버스도 비운다: 샷마다 새로 만드는 화면에서 예전 비트맵(3배 화면에서 3MB)이 치워질 때까지 남지 않게
      get busy() { return S.phase === 'swing'; }
    };
  }

  /* ================================================================
     작은 그림(투어 홈·홀 결과): 배경 + 골퍼 한 자세
     ================================================================ */
  // 네 갈래 반짝임 별을 지금 경로에 더한다
  const star = (c, x, y, r) => { for (let i = 0; i < 8; i++) { const a = i * 0.7854, rr = i % 2 ? r * 0.32 : r; i ? c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : c.moveTo(x + rr, y); } c.closePath(); };
  // 아쉬움: 머리 (x, y) 위로 처진 선 몇 줄
  const droop = (c, x, y, sc) => { c.strokeStyle = 'rgba(70,84,150,.75)'; c.lineWidth = Math.max(1, 1.5 * sc); c.lineCap = 'round'; c.beginPath(); for (const [dx, len] of [[-21, 8], [-15, 12], [-9, 9]]) { c.moveTo(x + dx * sc, y - 30 * sc); c.lineTo(x + dx * sc, y - (30 - len) * sc); } c.stroke(); };
  // 투명 배경. 옷장에서는 전신과 클럽·공, 홈과 운동 결과에서는 가슴 위까지.
  // 작은 초상에서는 얼굴과 머리카락의 원화를 그대로 쓰고, 티셔츠는 목부터 소매까지 한 선으로 잇는다.
  function portrait(c, p, K, female, W, H) {
    const scale = Math.min(W / 50, H / 51), sh = female ? 19 : 21;
    p.H = [0.7, 0]; p.NK = [0, 18]; p.turn = 0;
    c.save(); c.translate(W / 2, H - scale * 31); c.scale(scale, scale);
    c.lineWidth = 1.1; c.lineCap = c.lineJoin = 'round'; c.strokeStyle = INK;
    if (female) drawPony(c, p, K, 1.1, 2, NOFX);
    const fabric = c.createLinearGradient(-sh, 20, sh, 30);
    fabric.addColorStop(0, K.top[1]); fabric.addColorStop(0.46, K.top[0]);
    fabric.addColorStop(0.75, K.top[2]); fabric.addColorStop(1, K.top[0]);
    c.fillStyle = fabric; c.beginPath(); c.moveTo(-sh, 33);
    c.bezierCurveTo(-sh + 1, 22, -sh + 5, 25, -5, 18); c.lineTo(5, 18);
    c.bezierCurveTo(sh - 5, 25, sh - 1, 22, sh, 33); c.fill(); c.stroke();
    c.fillStyle = K.skin[1]; c.beginPath(); c.moveTo(-4, 10); c.lineTo(4, 10);
    c.lineTo(4, 18); c.lineTo(0, 26); c.lineTo(-4, 18); c.closePath(); c.fill(); c.stroke();
    for (const d of [-1, 1]) {
      c.fillStyle = K.trim[d < 0 ? 1 : 0]; c.beginPath(); c.moveTo(4 * d, 17);
      c.lineTo(9 * d, 21); c.lineTo(7 * d, 25); c.lineTo(4 * d, 23); c.lineTo(0, 27); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = K.top[1]; c.lineWidth = 0.8; c.beginPath();
      c.moveTo(d * (sh - 5), 25); c.quadraticCurveTo(d * (sh - 8), 29, d * (sh - 7), 33); c.stroke();
      c.strokeStyle = INK; c.lineWidth = 1.1;
    }
    c.beginPath(); c.moveTo(0, 27); c.lineTo(0, 32); c.stroke();
    drawHead(c, p, K, female, 1.1, 2, NOFX); c.restore();
  }
  function paintAvatar(cv, gender, bust = false) {
    if (!cv?.getBoundingClientRect) return false;
    const r = cv.getBoundingClientRect(), W = r.width, H = r.height;
    if (!W || !H) return false;
    const d = capRatio(W, H, Math.min(3, window.devicePixelRatio || 1));
    setBitmap(cv, Math.round(d * W), Math.round(d * H), r);
    const c = cv.getContext('2d'); if (!c) return false;
    c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, W, H);
    const p = posesFor('iron', gender, SB).nod, look = lookFor(gender);
    p.smile = 0.48;
    if (bust) { portrait(c, p, look, gender === 'f', W, H); return true; }
    const scale = Math.min(W / 92, H / 184), ox = W / 2 - scale, oy = H * 0.95;
    drawGolfer(c, p, 'iron', ox, oy, scale, gender, { look });
    c.fillStyle = look.ball[0]; c.strokeStyle = INK; c.lineWidth = scale;
    c.beginPath(); c.arc(ox + (p.CH[0] + 7) * scale, oy, 4.5 * scale, 0, TAU); c.fill(); c.stroke();
    return true;
  }
  function paintThumb(cv, pose = 'addr', lieK = 'fairway', kind = 'iron', gender) {
    const r = cv.getBoundingClientRect(), W = r.width || 92, H = r.height || 92, d = capRatio(W, H, Math.min(3, window.devicePixelRatio || 1));
    cv.width = cv.height = 0; setBitmap(cv, Math.round(W * d), Math.round(H * d), r); // 크기가 같아도 새로 비운다(그 위에 다시 그리므로)
    const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
    const y0 = H * 0.86, { L, P: pal } = paintStill(c, W, H, y0, moodFor('noon'), 707, { hero: 0.24 });
    paintTurf(c, W, H, L, pal, lieK, rng(11));
    const g = gender === 'f' ? 'f' : 'm', P = posesFor(kind, g), p = P[pose] || P.addr, tall = pose === 'cheer' ? 216 : 188, sc = (y0 - H * 0.05) / tall, gx = W * 0.5 - (pose === 'fin' ? 12 : 2) * sc;
    c.fillStyle = pal.shadow; c.beginPath(); c.ellipse(gx - 60 * sc, y0 + 2.5 * sc, 78 * sc, 5 * sc, 0, 0, 7); c.fill(); // 긴 그림자
    drawGolfer(c, p, P.kind, gx, y0, sc, g);
    const hx2 = gx + p.H[0] * sc, hy2 = y0 + p.H[1] * sc, u = Math.max(0.5, sc); c.lineCap = 'round';
    if (pose === 'cheer') { // 기쁨: 머리 둘레의 반짝임
      for (const [dx, dy, r, col] of [[-33, -8, 6.5, '#ffffff'], [35, -14, 5, '#f1ffae'], [-24, 22, 4, '#f1ffae'], [30, 16, 3.4, '#ffffff']]) { c.fillStyle = col; c.strokeStyle = 'rgba(74,45,34,.55)'; c.lineWidth = 0.7; c.beginPath(); star(c, hx2 + dx * sc, hy2 + dy * sc, r * u); c.fill(); c.stroke(); }
    } else if (pose === 'sad') droop(c, hx2, hy2, sc);
    if (pose === 'addr') { const b = P.ball; c.fillStyle = lookFor(g).ball[0]; c.beginPath(); c.arc(gx + b[0] * sc, y0 + (b[1] + LANE) * sc, Math.max(1.6, BALL_R * sc), 0, 7); c.fill(); }
  }

  // 멀리 놓인 그린과 거기까지 굽이지며 좁아지는 페어웨이(표지·홀 소개): gx·gy = 그린 가운데, gry = 그린의 세로 반지름, x0·w0 = 화면 아래에서 페어웨이가 시작하는 자리와 반폭, ph = 깃대 높이
  // 페어웨이의 길 fw(t) → [가운데 x, y, 반폭] 을 돌려준다(t 0 = 앞, 1 = 그린)
  // o(홀 소개가 홀마다 다르게 쓴다. 없으면 표지의 구도 그대로): bend 굽는 쪽과 세기(1 = 오른쪽으로 한 번) · s2 두 번 굽음(파 5) · nrib 페어웨이 없음(파 3) · bk 그린 둘레 벙커의 쪽들(-1 왼쪽 앞 · 1 오른쪽 · 0 뒤) · fb 페어웨이 옆 벙커 [t, 쪽]
  function farGreen(c, W, H, u, P, rnd, gx, gy, gry, x0, w0, ph, o = {}) {
    const bd0 = o.bend == null ? 1 : o.bend, grx = gry * 5.4, fw = t => { const e = 1 - Math.pow(1 - t, 1.9); return [lerp(x0, gx - grx * 0.5, t) + (o.s2 ? Math.sin(t * TAU) * 0.062 * (1 - t * 0.4) : Math.sin(t * Math.PI) * 0.07) * bd0 * W, lerp(H * 1.04, gy + gry * 0.4, e), lerp(w0, grx * 0.5, Math.pow(t, 0.75))]; };
    const ribbon = (a, b) => { c.beginPath(); for (let i = 0; i <= 12; i++) { const [x, y, w] = fw(lerp(a, b, i / 12)); i ? c.lineTo(x - w, y) : c.moveTo(x - w, y); } for (let i = 12; i >= 0; i--) { const [x, y, w] = fw(lerp(a, b, i / 12)); c.lineTo(x + w, y); } c.closePath(); };
    const fg = c.createLinearGradient(0, gy, 0, H); fg.addColorStop(0, P.ground.fairway[0]); fg.addColorStop(1, mixc(P.ground.fairway[0], P.ground.fairway[1], 0.75));
    if (!o.nrib) {
      ribbon(0, 1); c.fillStyle = fg; c.fill();
      c.fillStyle = 'rgba(255,255,214,.16)'; for (let i = 0, t = 0; i < 12; i++) { const t2 = 1 - (1 - t) * 0.78; if (i % 2 === 0) { ribbon(t, t2); c.fill(); } t = t2; }
      c.save(); ribbon(0, 1); c.clip(); c.lineCap = 'round'; // 잔디 붓 자국
      for (let i = 0; i < 90; i++) { const t = Math.pow(rnd(), 1.6), [x, y, w] = fw(t), len = (3 + rnd() * 10) * u * (1.4 - t), xx = x + (rnd() * 2 - 1) * w; c.strokeStyle = rnd() < 0.5 ? '#f6ffc4' : '#123c2e'; c.globalAlpha = 0.08 + rnd() * 0.12; c.lineWidth = (0.8 + rnd() * 1.4) * u * (1.3 - t); c.beginPath(); c.moveTo(xx, y); c.lineTo(xx + len, y - rnd() * u); c.stroke(); }
      c.globalAlpha = 1; c.restore();
    }
    // 벙커(턱 그림자 → 모래 → 햇빛 닿은 앞쪽) → 그린 → 깃발(긴 그림자)
    const sand = (bx, by, rx, ry) => {
      c.fillStyle = P.nearLo; c.beginPath(); c.ellipse(bx, by - ry * 8 / 35, rx, ry * 36 / 35, -0.05, 0, TAU); c.fill();
      c.fillStyle = P.ground.bunker[1]; c.beginPath(); c.ellipse(bx, by, rx, ry, -0.05, 0, TAU); c.fill();
      c.fillStyle = P.ground.bunker[0]; c.beginPath(); c.ellipse(bx + rx * 0.06, by + ry * 8 / 35, rx * 0.88, ry * 5 / 7, -0.05, 0, TAU); c.fill();
    };
    for (const [t, sd] of o.fb || []) { const [x, y, w] = fw(t); sand(x + sd * w * 1.22, y - w * 0.05, w * 0.42, Math.max(1.2 * u, w * 0.1)); }
    for (const sd of o.bk || [-1]) sd < 0 ? sand(gx - grx * 1.25, gy + gry * 1.5, grx * 0.5, gry * 0.7) : sd > 0 ? sand(gx + grx * 1.3, gy + gry * 0.9, grx * 0.42, gry * 0.58) : sand(gx + grx * 0.2, gy - gry * 1.1, grx * 0.46, gry * 0.5);
    c.fillStyle = P.nearLo; c.beginPath(); c.ellipse(gx, gy + gry * 0.22, grx * 1.03, gry * 1.05, 0, 0, TAU); c.fill();
    const gg = c.createLinearGradient(gx - grx, 0, gx + grx, 0); gg.addColorStop(0, mixc(P.ground.green[0], P.ground.green[1], 0.45)); gg.addColorStop(0.6, P.ground.green[0]); gg.addColorStop(1, mixc(P.ground.green[0], '#fbffd0', 0.35));
    c.fillStyle = gg; c.beginPath(); c.ellipse(gx, gy, grx, gry, 0, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,255,220,.3)'; c.lineWidth = 0.8 * u; for (const k of [0.45, 0.75]) { c.beginPath(); c.ellipse(gx, gy, grx * k, gry * k, 0, 0, TAU); c.stroke(); }
    const px = gx + grx * 0.25, fl = ph * 0.42;
    c.strokeStyle = P.shadow; c.lineWidth = 1.2 * u; c.lineCap = 'round'; c.beginPath(); c.moveTo(px, gy); c.lineTo(px - ph * 0.9, gy + gry * 0.3); c.stroke();
    c.fillStyle = '#14241c'; c.beginPath(); c.ellipse(px, gy, 1.6 * u, 0.7 * u, 0, 0, TAU); c.fill();
    c.strokeStyle = '#fdfaf0'; c.lineWidth = Math.max(1, 1.1 * u); c.lineCap = 'butt'; c.beginPath(); c.moveTo(px, gy); c.lineTo(px, gy - ph); c.stroke();
    c.fillStyle = '#ff6b57'; c.beginPath(); c.moveTo(px, gy - ph); c.quadraticCurveTo(px + fl * 0.5, gy - ph - fl * 0.14, px + fl, gy - ph + fl * 0.2); c.quadraticCurveTo(px + fl * 0.5, gy - ph + fl * 0.34, px, gy - ph + fl * 0.6); c.fill();
    c.fillStyle = 'rgba(150,24,44,.3)'; c.beginPath(); c.moveTo(px + fl * 0.45, gy - ph - fl * 0.02); c.lineTo(px + fl, gy - ph + fl * 0.2); c.lineTo(px + fl * 0.45, gy - ph + fl * 0.44); c.fill();
    return fw;
  }
  /* ================================================================
     투어 홈 표지: 코스 풍경 한 장. 뭉게구름 아래 바다로 뻗은 페어웨이와 그린, 깃발
     mood: 분위기 이름('noon'·'morning'·'high'·'summer'·'gold'·'dusk') 또는 홀 번호(0~17). 없으면 한낮
     ================================================================ */
  function paintCover(cv, o = {}) {
    const r = cv.getBoundingClientRect(), W = r.width || 320, H = r.height || 110, d = capRatio(W, H, Math.min(3, window.devicePixelRatio || 1));
    cv.width = cv.height = 0; setBitmap(cv, Math.round(W * d), Math.round(H * d), r);
    const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
    const M = moodFor(o.mood), Hv = H * 1.5, y0 = H * 0.5 + 0.36 * Hv, rnd = rng(929);
    const L = layout(Hv, y0), P = palette(M), u = L.u, band = (top, bot, fn) => { c.save(); c.beginPath(); c.rect(0, top, W, bot - top); c.clip(); fn(); c.restore(); };
    paintSky(c, W, H, L, M, rng(930), o.comp);
    band(0, L.hy + 3 * u, () => paintClouds(c, W, L, M, rng(936), { comp: o.comp, hero: 0.2, low: 1, res: 3 }));
    band(L.hy - (M.alpine ? 62 : 28) * u, H, () => paintSea(c, W, L, M, P, rng(941)));
    paintCoast(c, W, L, M, P, rng(933));
    // 앞 언덕: 왼쪽은 나무가 선 둔덕, 오른쪽은 그린이 놓인 자리
    const fy = x => H * (0.71 - 0.05 * Math.sin(x / W * 3.4 + 0.5) - 0.03 * Math.sin(x / W * 8.3 + 2));
    hillBody(c, W, fy, H * 0.62, H, P.near, P.nearHi, P.nearLo, { dens: 1.3, lw: 1.8, sl: 1.1 }, rnd, u);
    const sh = rgba(P.nearLo, 0.55), gx = W * 0.7, gy = fy(gx) + H * 0.085, gry = Math.max(3, H * 0.055), grx = gry * 5.4;
    // 페어웨이(앞에서 그린까지 굽이지며 좁아짐, 깎은 줄무늬) → 벙커 → 그린 → 깃발
    const fw = farGreen(c, W, H, u, P, rnd, gx, gy, gry, W * 0.3, W * 0.21, H * 0.27);
    // 나무·덤불·들꽃
    const K = P.tree(0), Kp = P.pine(0), tr = H * 0.115;
    for (const [fx, k, p] of [[0.045, 1.15, 0], [0.13, 0.85, 0], [0.19, 0.6, 1], [0.955, 1, 1], [0.9, 0.7, 0], [0.5, 0.42, 2], [0.57, 0.36, 2], [0.985, 0.55, 2]]) { const x = fx * W, y = fy(x) + H * 0.035; if (p === 1) pine(c, x, y, tr * k * 0.8, Kp, rnd, sh); else broadleaf(c, x, p ? y + tr * k * 0.7 : y, tr * k, K, rnd, sh); }
    for (let i = 0; i < 16; i++) { const x = rnd() * W, y = fy(x) + H * (0.05 + rnd() * 0.24), [cx, cy, cw] = fw(clamp((H * 1.04 - y) / (H * 1.04 - gy), 0, 1)); if (Math.abs(x - cx) < cw + 6 * u || Math.hypot((x - gx) / grx, (y - gy) / gry) < 1.5) continue; const c0 = FLOWERS[rnd() * 5 | 0]; flowers(c, x, y, (5 + rnd() * 8) * u, (1.2 + rnd()) * u, 6 + (rnd() * 8 | 0), 0.7 * u, rnd, [c0, c0, '#ffffff']); }
    // 방금 친 골퍼(피니시): 그린 쪽을 바라봄
    const ax = W * 0.83, ay = H * 0.94, Pg = posesFor('driver', o.gender), sc = Math.min(H * 0.84 / 182, W * 0.27 / 82);
    c.fillStyle = P.shadow; c.beginPath(); c.ellipse(ax - 60 * sc, ay + 2 * sc, 78 * sc, 5 * sc, 0, 0, TAU); c.fill();
    drawGolfer(c, Pg.fin, 'driver', ax, ay, sc, o.gender === 'f' ? 'f' : 'm', { look: lookFor(o.gender, M) });
    grain(c, 0, H * 0.6, W, H * 0.4, rnd, 0.04);
  }

  /* ================================================================
     위에서 본 홀 지도(paintMap): 바로 위에서 내려다본 손그림 지도. 무대(createStage)와 같은 분위기(moodFor)·같은 색(palette)을 쓴다
     - 지형의 테두리는 게임의 판정(golf.js lie)과 같은 공식: 러프 띠 = 중앙선 cx(y) ± half (y −15 ~ len+35), 페어웨이 = cx(y) ± fwHalf(y) (f0 ~ len−gr),
       그린 = 핀 둘레 gr, 벙커 = [x, y, r] 원, 물 = [x0, x1, y0, y1] 네모. 손그림 흔들림은 1m 안쪽이고 벙커·물은 판정보다 안으로 줄지 않는다
     - 빛은 오른쪽 위에서. 높은 것(나무·덤불·집)은 왼쪽 아래로 그림자를 떨구고, 파인 곳(벙커·연못)은 오른쪽 위 안쪽 가장자리가 그늘진다
     - 좌표: 지도 m → 화면 px. X(x) = ox + (x − view.x)·S, Y(y) = oy − (y + view.y)·S (y는 티 → 핀, 화면에서는 위쪽)
     - 배율 S(px/m)에 따라 그리는 것이 달라진다: 홀 전체(멀리) · 어프로치 · 그린 위. 붓 자국의 크기는 화면 px 기준이라 어느 배율에서도 또렷하다
     - 나무·덤불·풀 포기·밭의 자리는 지도 좌표의 격자에서 씨앗(홀 번호)으로 정한다: 같은 홀은 언제나 같은 풍경
     - 다 그린 그림은 최근 몇 장을 보관해 두고, 같은 홀·티·영역·크기로 다시 부르면 붙이기만 한다
     - 무거운 것은 '화면 전체에 걸친 복잡한 경로'의 수다(3배 화면에서 한 번에 2~4ms). 그래서 같은 색은 한 경로로 모으고, 나무·풀 포기는 작은 도장을 찍고,
       띠 모양으로 잘라 내며 그리지 않고 띠 안에 드는 것만 골라 그린다
     다른 그림(결과 장면·아이콘)에서도 쓸 수 있는 것: ih(i, j, k) 격자 난수 · vn(x, y, k) 값 잡음 · crownSprite() 위에서 본 나무 도장 · grainTile() 종이 결 타일
     (createPattern으로 한 번 칠한다) · mapPaint 안의 inner()(가장자리 안쪽 그늘·빛 띠), ell()·disc()(한 경로에 여러 개 모으기), roof()(지붕). 색은 moodFor(hole) → palette(M)
     ================================================================ */
  // 격자 칸의 난수(0~1)와 부드러운 얼룩(값 잡음)
  const ih = (i, j, k) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2246822519) | 0; n = Math.imul(n ^ n >>> 15, 0x2c1b3c6d); n = Math.imul(n ^ n >>> 12, 0x297a2d39); return ((n ^ n >>> 15) >>> 0) / 4294967296; };
  const vn = (x, y, k) => { const i = Math.floor(x), j = Math.floor(y), fx = sstep(x - i), fy = sstep(y - j); return lerp(lerp(ih(i, j, k), ih(i + 1, j, k), fx), lerp(ih(i, j + 1, k), ih(i + 1, j + 1, k), fx), fy); };
  // 홀 정보를 숫자로 다듬는다(빠진 값은 golf.js의 기본 공식으로)
  function mapHole(h, spec) {
    const num = (v, d) => (Number.isFinite(+v) && v != null ? +v : d), len = num(h.len, 0), dx = num(h.dx, 0), w = Math.max(0, num(h.w, 0)), T = h.tee || {};
    const fn = (f, d) => { try { if (typeof f === 'function') { if (Number.isFinite(f(1))) return f; if (Number.isFinite(f(h, 1))) return y => f(h, y); } } catch (e) { dbg(e); } return d; };
    const arr = (a, n) => (Array.isArray(a) ? a : []).filter(b => Array.isArray(b) && b.length >= n && b.slice(0, n).every(Number.isFinite)), half = num(spec.half, 0);
    return { par: num(h.par, 4), len, dx, w, f0: num(h.f0, 150), gr: clamp(num(h.gr, 13), 2, 60), sea: h.sea > 0 ? 1 : h.sea < 0 ? -1 : 0, tee: { x: num(T.x, 0), y: num(T.y, 0) }, fwd: !!h.fwd,
      bk: arr(h.bk, 3).filter(b => b[2] > 0), wt: arr(h.wt, 4).map(([a, b, c2, d]) => [Math.min(a, b), Math.max(a, b), Math.min(c2, d), Math.max(c2, d)]),
      slope: h.slope && Number.isFinite(h.slope.x) && Number.isFinite(h.slope.y) ? h.slope : null,
      cx: fn(spec.cx, y => dx * clamp(y / len, 0, 1)), fw: fn(spec.fwHalf, y => w / 2 + 2.5 * Math.sin(y / 23 + len)), half: half > 5 ? half : Math.max(w / 2, 20) + 32 };
  }
  // 위에서 본 나무 한 그루(작은 캔버스에 미리 그려 두고 찍는다). kind 0 활엽수 · 1 소나무 · 2 낮은 덤불(가시금작화: 노란 꽃)
  // 들쭉날쭉한 짙은 덩어리 → 오른쪽 위로 밀린 중간 톤 → 오른쪽 위에 모인 밝은 잎 뭉치 → 가장자리의 빛 몇 점
  function crownSprite(R, res, K, kind, rnd, cvs) {
    const sz = Math.ceil(R * 2.3) + 2, [cv, s] = mk(sz, sz, res), o = sz / 2, disc = (x, y, q) => { s.moveTo(x + q, y); s.arc(x, y, q, 0, TAU); };
    cvs.push(cv);
    if (kind === 1) { // 소나무: 뾰족한 별 모양 세 겹(위에서 보면 층층이 좁아진다)
      const n = 8 + (rnd() * 3 | 0), a0 = rnd() * TAU;
      for (const [k, col, d] of [[1, K[0], 0], [0.72, K[1], 0.1], [0.4, K[2], 0.2]]) { s.fillStyle = col; s.beginPath(); for (let i = 0; i < n * 2; i++) { const a = a0 + k * 0.4 + i * Math.PI / n, q = R * k * (i % 2 ? 0.56 : 1) * (0.9 + rnd() * 0.16); s.lineTo(o + d * R + Math.cos(a) * q, o - d * R + Math.sin(a) * q); } s.fill(); }
      return { cv, sz, R };
    }
    const n = kind === 2 ? 5 : 7 + (rnd() * 3 | 0), lobes = [[o, o, R * 0.6]];
    for (let i = 0; i < n; i++) { const a = (i + rnd() * 0.7) / n * TAU, q = R * (0.34 + rnd() * 0.14), d = R * 0.98 - q - rnd() * R * 0.06; lobes.push([o + Math.cos(a) * d, o + Math.sin(a) * d, q]); }
    s.save(); s.beginPath(); for (const [x, y, q] of lobes) disc(x, y, q); s.fillStyle = K[0]; s.fill(); s.clip();
    s.beginPath(); for (const [x, y, q] of lobes) disc(x + R * 0.15, y - R * 0.17, q * 0.9); s.fillStyle = K[1]; s.fill();
    s.beginPath(); for (let i = 0, m = R > 5 ? 6 : 3; i < m; i++) { const a = -0.25 * Math.PI + (rnd() - 0.5) * 2.1, d = R * (0.2 + rnd() * 0.5); disc(o + Math.cos(a) * d, o + Math.sin(a) * d, R * (0.16 + rnd() * 0.16)); } s.fillStyle = K[2]; s.fill();
    if (R > 7) { // 그늘 쪽의 잎 자국과 빛 쪽 가장자리의 밝은 점
      s.fillStyle = K[0]; s.globalAlpha = 0.55; s.beginPath(); for (let i = 0; i < 5; i++) { const a = 0.75 * Math.PI + (rnd() - 0.5) * 2.4, d = R * (0.15 + rnd() * 0.55), ex = o + Math.cos(a) * d, ey = o + Math.sin(a) * d; s.moveTo(ex + R * 0.1, ey - R * 0.084); s.ellipse(ex, ey, R * 0.13, R * 0.07, -0.7, 0, TAU); } s.fill();
      s.fillStyle = K[4] || K[2]; s.globalAlpha = 0.9; s.beginPath(); for (let i = 0; i < 4; i++) { const a = -0.25 * Math.PI + (rnd() - 0.5) * 1.5, d = R * (0.62 + rnd() * 0.22); disc(o + Math.cos(a) * d, o + Math.sin(a) * d, R * (0.06 + rnd() * 0.05)); } s.fill(); s.globalAlpha = 1;
    }
    if (kind === 2 && R > 2.5) { s.fillStyle = '#ffe46a'; s.beginPath(); for (let i = 0; i < 5; i++) { const a = rnd() * TAU, d = R * rnd() * 0.7; disc(o + Math.cos(a) * d, o + Math.sin(a) * d, Math.max(0.5, R * 0.1)); } s.fill(); }
    s.restore();
    return { cv, sz, R };
  }
  // 종이 결: 밝고 어두운 점을 흩뿌린 작은 타일(한 번만 만든다)
  let grainCv = null;
  const grainTile = () => { if (!grainCv) { const [cv, s] = mk(128, 128, 1), r = rng(77); for (const [col, a] of [['#ffffff', 0.06], ['#1a2440', 0.06]]) { s.fillStyle = col; s.globalAlpha = a; s.beginPath(); for (let i = 0; i < 2200; i++) s.rect(r() * 128 | 0, r() * 128 | 0, 1 + (r() * 2 | 0), 1); s.fill(); } grainCv = cv; } return grainCv; };

  function mapPaint(c, W, H, S, ox, oy, v, N, hi, gender, comp, res, cvs) {
    const hs = hi < 0 ? 40 : hi, M0 = moodFor(hi < 0 ? null : hi), M = comp ? Object.assign({}, M0, { sea: M0.sea.map(x => satc(x, 0.16)) }) : M0, P = palette(M), PG = P.ground;
    const seed = hs * 7919 + 311, type = HOLE_SCENE[hs] || 'links', ph = hs * 1.7 + 0.6;
    const { len, gr, half, sea, tee: T, cx: C, fw: FW } = N, pinX = N.dx;
    const X = x => ox + (x - v.x) * S, Y = y => oy - (y + v.y) * S;
    const wx0 = v.x - ox / S, wx1 = wx0 + W / S, wy1 = oy / S - v.y, wy0 = wy1 - H / S; // 상자에 보이는 범위(m)
    const far = S < 1.15, near = S >= 3.2, st = clamp(3 / S, 0.6, 8), sl = 0.7 + M.sun[1] * 2.4, Q = Math.SQRT1_2; // sl 그림자 길이: 해가 낮은 시간일수록 길다
    const disc = (x, y, q) => { c.moveTo(x + q, y); c.arc(x, y, q, 0, TAU); }, ell = (x, y, rx, ry, rot = 0) => { c.moveTo(x + rx * Math.cos(rot), y + rx * Math.sin(rot)); c.ellipse(x, y, rx, ry, rot, 0, TAU); };
    const mid = (k, t) => mixc(PG[k][0], PG[k][1], t), shC = P.sh('#17344a'), seaC = [M.sea[0], mixc(M.sea[1], '#3890c6', clamp(M.wm * 1.3, 0, 0.6)), mixc(M.sea[2], '#5cc6c4', clamp(M.wm * 2.2, 0, 0.75))]; // 금빛·노을 하늘에서도 위에서 본 바다는 물빛이 남게
    // 홀 전체를 볼 때(far)는 치는 홀의 페어웨이를 한 톤 밝게. 퍼스트 컷·프린지는 판정이 러프라서 러프 쪽 색으로(그린·페어웨이 위처럼 보이지 않게)
    const cRough = mid('rough', 0.24), cFair0 = mid('fairway', 0.14), cFair = far ? mixc(cFair0, '#f6ffc4', 0.15) : cFair0, cCut = mixc(cFair0, cRough, 0.64), cGreen = mid('green', 0.06), cFringe = mixc(cFair0, cRough, 0.34), cTee = mid('tee', 0.12);
    const cMeadow = [P.sh('#34604a'), P.lit('#4f7f4a'), P.lit('#6c954f'), P.lit('#98a85c')], cHeath = P.lit('#8f7a8c'), cStraw = P.lit('#d8cf8e'), cFloor = P.sh('#214c3a'), cSand = P.sand, cSandLo = P.sandLo, cRoof = [P.lit('#e2704e'), P.sh('#a24c4c')];
    const wob = (t, k) => 0.42 * Math.sin(t / 6.3 + k) + 0.3 * Math.sin(t / 2.7 + k * 2.3); // 손그림 흔들림(±0.72)
    // 세로로 긴 띠의 경로: y = ya ~ yb, 왼쪽 경계 fl(y) · 오른쪽 경계 fr(y). 보이는 범위 밖은 잘라 점 수를 줄인다
    const band = (ya, yb, fl, fr) => {
      const a = Math.max(ya, wy0 - 12), b = Math.min(yb, wy1 + 12); if (b <= a) return false;
      const ys = []; for (let y = a; y < b; y += st) ys.push(y); ys.push(b);
      c.moveTo(X(fl(a)), Y(a)); for (const y of ys) c.lineTo(X(fl(y)), Y(y)); for (let i = ys.length - 1; i >= 0; i--) c.lineTo(X(fr(ys[i])), Y(ys[i])); c.closePath(); return true;
    };
    // 가장자리 안쪽에 그늘·빛 띠: 경로를 (tx, ty)만큼 옮겨 굵게 그으면, 잘라낸 안쪽에는 옮긴 반대쪽 가장자리의 띠만 남는다
    const inner = (path, tx, ty, w, col) => { c.save(); c.translate(tx, ty); c.beginPath(); path(); c.restore(); c.strokeStyle = col; c.lineWidth = w; c.stroke(); };
    // 보이는 범위의 격자 칸마다 한 번씩: fn(칸 i, 칸 j)
    const cells = (g, fn, x0 = wx0, x1 = wx1, y0 = wy0, y1 = wy1) => { for (let j = Math.floor(y0 / g) - 1; j * g < y1 + g; j++) for (let i = Math.floor(x0 / g) - 1; i * g < x1 + g; i++) fn(i, j); };
    // 지붕: 용마루를 사이에 두고 해 쪽 면은 밝게, 반대쪽은 그늘. 그림자는 왼쪽 아래로
    const roof = (x, y, w, d, vert) => {
      const o = sl * Math.min(w, d) * 0.32, rw = Math.max(1, Math.min(w, d) * 0.09); c.fillStyle = rgba(shC, 0.42); c.fillRect(x - w / 2 - o, y - d / 2 + o, w, d);
      c.fillStyle = cRoof[1]; c.fillRect(x - w / 2, y - d / 2, w, d); c.fillStyle = cRoof[0]; vert ? c.fillRect(x, y - d / 2, w / 2, d) : c.fillRect(x - w / 2, y - d / 2, w, d / 2);
      c.fillStyle = 'rgba(255,240,214,.75)'; vert ? c.fillRect(x - rw / 2, y - d / 2, rw, d) : c.fillRect(x - w / 2, y - rw / 2, w, rw);
    };

    /* ---------- 지형의 뼈대(지도 좌표) ---------- */
    // 바다 쪽: 중앙선에서 모래 언덕 끝·물가까지의 거리. mapSVG의 half + 8 + 3·sin(y/31)이 바탕이고, 군데군데 언덕이 바다 쪽으로 불룩하며 바다 쪽 연못은 감싼다
    const dune = y => { let d = half + 8 + 3 * Math.sin(y / 31) + 13 * Math.pow(Math.max(0, Math.sin(y / 83 + ph)), 2) + 3 * (1 + Math.sin(y / 43 + ph * 2));
      for (const [x0, x1, y0, y1] of N.wt) { const o = sea > 0 ? x1 - C(y) : C(y) - x0; if (o > half - 6) d = Math.max(d, lerp(d, o + 10, sstep(clamp(1 - Math.max(y0 - y, y - y1, 0) / 30, 0, 1)))); } return d; };
    const shore = y => dune(y) + 12 + 4 * Math.sin(y / 37 + ph) + 2 * Math.sin(y / 13 + ph * 3);
    // 이웃 홀(바다가 아닌 쪽에 하나씩): 나무 띠 너머로 이 홀과 나란히 달리는 페어웨이
    const nbs = []; for (const s of [-1, 1]) if (s !== sea) { const r = rng(seed + s * 131); if (r() > 0.84) continue; const L = 230 + r() * 170, ya = -90 + r() * Math.max(60, len + 150 - L); nbs.push({ s, D: half + 74 + r() * 34, ya, yb: ya + L, p: r() * 6, w: 12 + r() * 4, up: r() < 0.5, k: r() * 1e4 | 0 }); }
    const nbx = (n, y) => C(y) + n.s * (n.D + 12 * Math.sin(y / 105 + n.p) + (n.p - 3) * 7 * clamp((y - (n.ya + n.yb) / 2) / 110, -1, 1)); // 살짝 굽은 홀
    // 카트 길: 바다 반대쪽(바다가 없으면 홀마다 다른 쪽) 러프 바깥을 따라 굽이지며 티에서 그린까지
    const ps = sea ? -sea : hs % 2 ? 1 : -1, pathX = y => C(y) + ps * (half + 8 + 3.5 * Math.sin(y / 39 + ph) + 2 * Math.sin(y / 17 + ph * 2));
    const hutY = T.y + 18, hutX = C(hutY) + ps * (half + 21);
    // 먼 곳(코스에서 200m쯤 떨어진 바깥)은 밭: 살짝 기운 바둑판 모양의 밭뙈기와 밭둑의 나무
    const fa = (ih(1, 2, seed) - 0.5) * 0.6, fc = Math.cos(fa), fs = Math.sin(fa), FU = 78, FV = 50;
    const farm = (x, y) => { const off = x - C(y); return (!sea || off * sea < 0) && Math.abs(off) > half + 170 + 70 * vn(y / 170, 3.7, seed + 14); };
    const fuv = (x, y) => [(x * fc + y * fs) / FU, (y * fc - x * fs) / FV], fxy = (u, w) => [u * FU * fc - w * FV * fs, u * FU * fs + w * FV * fc];
    const fLead = (a, b) => ((a + b) & 1) === 0, fWide = (a, b) => ih(fLead(a, b) ? a : a - 1, b, seed + 18) < 0.4; // 옆 칸과 합친 넓은 밭(앞 칸이 이끈다)
    // 숲의 짙기(0~1): 큰 덩어리와 작은 덩어리의 얼룩. 코스 가장자리에는 나무 띠가 서고, 길·이웃 홀·오두막 둘레·바닷가는 비운다
    const edgeW = { pines: 0.3, links: 0.16, dunes: 0.14 }[type] || 0.24, bias = { pines: 0.08, village: -0.02, dunes: -0.08, links: -0.05, cliff: -0.03 }[type] || 0;
    const wood = (x, y) => {
      const off = x - C(y), ao = Math.abs(off), d = Math.max(ao - half, -15 - y, y - len - 35); if (d < 0) return 0;
      if (sea && off * sea > 0 && ao > half) return ao < dune(y) - 5 ? 0.49 : 0;
      if (off * ps > 0 && ao > half && Math.abs(x - pathX(y)) < 5.5) return 0;
      if (farm(x, y)) { const [u, w] = fuv(x, y), a = Math.floor(u), b = Math.floor(w), ld = fLead(a, b), u0 = fWide(a, b) ? (ld ? a : a - 1) : a, u1 = fWide(a, b) ? u0 + 2 : a + 1; return Math.min(Math.min(u - u0, u1 - u) * FU, Math.abs(w - Math.round(w)) * FV) < 4 ? 0.5 + 0.14 * vn(x / 60, y / 60, seed + 15) : 0; } // 밭둑에만 나무(두 칸을 합친 넓은 밭의 가운데 금에는 밭둑이 없다)
      let w = vn(x / 115, y / 115, seed) * 0.62 + vn(x / 43, y / 43, seed + 7) * 0.38 + bias + edgeW * (1 - sstep(clamp(d / 34, 0, 1)));
      for (const n of nbs) if (n.s * off > 0 && y > n.ya - 40 && y < n.yb + 40) w *= clamp((Math.abs(x - nbx(n, y)) - n.w - 9) / 12, 0, 1);
      const hd = Math.hypot(x - hutX, y - hutY); if (hd < 22) w *= clamp((hd - 9) / 13, 0, 1);
      return w;
    };

    /* ---------- ① OB 땅: 낮은 해상도의 부드러운 밑칠(풀밭의 밝고 어두운 자리 · 숲 바닥) 위에 또렷한 붓 면(히스밭 · 마른 풀밭 · 이끼) ---------- */
    {
      const q = 6, gw = Math.ceil(W / q) + 1, gh = Math.ceil(H / q) + 1, [wc, ws] = mk(gw, gh, 1), id = ws.createImageData(gw, gh), dd = id.data; cvs.push(wc);
      const rm = cMeadow.map(hx), cf = hx(cFloor), m = q / S;
      c.fillStyle = cMeadow[1]; c.fillRect(0, 0, W, H);
      for (let j = 0, o = 0; j < gh; j++) { const y = wy1 - j * q / S, cy = C(y), inY = y > -15 + m && y < len + 35 - m, sd = sea ? shore(y) + m : 0;
        for (let i = 0; i < gw; i++, o += 4) {
          const x = wx0 + i * q / S, off = x - cy, ao = Math.abs(off); if ((inY && ao < half - m) || (sea && off * sea > sd)) continue; // 코스 띠 안과 바다는 어차피 덮인다
          const t = clamp((vn(x / 130, y / 130, seed + 11) * 0.6 + vn(x / 41, y / 41, seed + 12) * 0.4) * 1.4 - 0.2, 0, 0.999) * 3, k = t | 0, f = t - k;
          const fl = farm(x, y) ? 0.45 : sstep(clamp((vn(x / 115, y / 115, seed) * 0.62 + vn(x / 43, y / 43, seed + 7) * 0.38 + bias - 0.42) * 5, 0, 1)) * 0.8;
          for (let z = 0; z < 3; z++) { let col = rm[k][z] + (rm[k + 1][z] - rm[k][z]) * f; col += (cf[z] - col) * fl; dd[o + z] = col; }
          dd[o + 3] = 255;
        } }
      ws.putImageData(id, 0, 0); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'low'; c.drawImage(wc, -q / 2, -q / 2, gw * q, gh * q);
      // 붓 면: 바람 방향으로 누운 긴 타원. 히스(연보라) · 마른 풀(밝은 황록) · 이끼(짙은 녹색)
      const pg = Math.max(clamp(26 / S, 9, 44), 10 / S);
      for (const [k, col, lo] of [[1, rgba(cHeath, 0.42), 0.56], [2, rgba(cMeadow[3], 0.46), 0.5], [3, rgba(cMeadow[0], 0.4), 0.52]]) { c.fillStyle = col; c.beginPath();
        cells(pg, (i, j) => { if (ih(i, j, seed + k * 10) > 0.6) return; const x = (i + ih(i, j, seed + k * 10 + 1)) * pg, y = (j + ih(i, j, seed + k * 10 + 2)) * pg; if (vn(x / 95, y / 95, seed + 13 + k) < lo) return; const off = x - C(y); if ((y > -5 && y < len + 25 && Math.abs(off) < half - pg * 0.6) || (sea && off * sea > half + 60)) return; // 코스 띠 안이나 바다 밑에 깔릴 것은 건너뛴다
          const rx = pg * S * (0.3 + ih(i, j, seed + k * 10 + 3) * 0.45), ry = rx * (0.3 + ih(i, j, seed + k * 10 + 4) * 0.3), rot = -0.45 + (ih(i, j, seed + k * 10 + 5) - 0.5) * 0.7, px = X(x), py = Y(y);
          ell(px, py, rx, ry, rot); ell(px + rx * 0.5, py - ry * 0.5, rx * 0.62, ry * 0.85, rot + 0.5); });
        c.fill(); }
    }
    // 밭: 밀밭 · 풀밭 · 갈아 놓은 밭 · 유채밭. 밭 사이의 좁은 틈은 밭둑(나무가 선다). 군데군데 집이 선 마당
    const yards = [];
    if (S > 0.1) {
      const cs = [[wx0, wy0], [wx1, wy0], [wx0, wy1], [wx1, wy1]].map(([x, y]) => fuv(x, y)), us = cs.map(p => p[0]), ws2 = cs.map(p => p[1]), eu = 2.2 / FU, ev = 2.2 / FV;
      const cols = [P.lit('#c9c36c'), P.lit('#9cbb5c'), P.lit('#84ad56'), P.lit('#b79a66'), P.lit('#a9b866'), P.lit('#e3d25c')].map(k => (far ? mixc(k, cMeadow[1], 0.36) : k)), pH = type === 'village' ? 0.16 : 0.06; // 홀 전체를 볼 때는 밭 색을 풀밭 쪽으로 가라앉힌다(노란 밭이 치는 홀보다 눈에 띄지 않게)
      for (let b = Math.floor(Math.min(...ws2)); b <= Math.max(...ws2); b++) for (let a = Math.floor(Math.min(...us)) - 1; a <= Math.max(...us); a++) {
        const lead = fLead(a, b), wide = fWide(a, b); if (wide && !lead) continue;                // 옆 칸과 합친 넓은 밭은 앞 칸에서 한 번에 그린다
        const n2 = wide ? 2 : 1, [mx, my] = fxy(a + n2 / 2, b + 0.5); if (!farm(mx, my) || (wide && !farm(...fxy(a + 0.5, b + 0.5)))) continue;
        const hh = ih(a, b, seed + 16), yard = !wide && ih(a, b, seed + 17) < pH, quad = (e0, e1) => { c.beginPath(); for (const [du, dv] of [[e0, e1], [n2 - e0, e1], [n2 - e0, 1 - e1], [e0, 1 - e1]]) { const [x, y] = fxy(a + du, b + dv); c.lineTo(X(x), Y(y)); } c.closePath(); };
        quad(eu, ev); c.fillStyle = yard ? P.lit('#b9b08a') : cols[hh < 0.07 ? 5 : (hh * 97 | 0) % 5]; c.fill();
        if (yard) { yards.push([mx, my, hh]); continue; }
        c.strokeStyle = rgba(hh < 0.5 ? P.sh('#3c5a3a') : '#fff8d0', 0.16); c.lineWidth = clamp(S * 1.2, 0.8, 3); c.beginPath(); for (let k = 1, n = 4 + (hh * 31 | 0) % 3; k < n; k++) { const [xa, ya] = fxy(a + eu * 2, b + k / n), [xb, yb] = fxy(a + n2 - eu * 2, b + k / n); c.moveTo(X(xa), Y(ya)); c.lineTo(X(xb), Y(yb)); } c.stroke();
      }
    }
    // 풀밭의 마른 풀 자국: 숲이 아닌 곳에 짧은 밝은 획 몇 가닥씩
    {
      const mg = Math.max(clamp(11 / S, 3, 18), 4 / S), l = clamp(S * 2.2, 2.4, 8); c.strokeStyle = rgba(cStraw, 0.42); c.lineWidth = clamp(S * 0.4, 0.9, 1.6); c.lineCap = 'round'; c.beginPath();
      cells(mg, (i, j) => { if (ih(i, j, seed + 18) > 0.42) return; const x = (i + ih(i, j, seed + 19)) * mg, y = (j + ih(i, j, seed + 20)) * mg, w = wood(x, y); if (w > 0.5 || w === 0) return; const px = X(x), py = Y(y); for (let b = 0; b < 3; b++) { c.moveTo(px + b * l * 0.4, py + (b & 1) * l * 0.25); c.lineTo(px + b * l * 0.4 + l * 0.7, py + (b & 1) * l * 0.25 - l * 0.45); } });
      c.stroke();
    }

    /* ---------- ② 이웃 홀 · 길 ---------- */
    for (const n of nbs) {
      const fx = y => nbx(n, y), fw2 = y => (n.w + 2.4 * Math.sin(y / 27 + n.p)) * clamp(Math.min(y - n.ya, n.yb - y) / 26 + 0.45, 0.45, 1), gy2 = n.up ? n.yb + 14 : n.ya - 14, gx2 = fx(gy2), tyy = n.up ? n.ya - 24 : n.yb + 24, g2 = 11;
      if (Math.min(X(fx(n.ya)), X(fx(n.yb))) > W + 60 * S || Math.max(X(fx(n.ya)), X(fx(n.yb))) < -60 * S) continue;
      // 멀리서 볼 때: 이웃 홀은 풀밭보다 조금 밝은 한 덩어리로만(줄무늬·그린·벙커 없이) — 치는 홀과 겨루지 않게
      if (S < 1.7) { c.beginPath(); band(n.ya, n.yb, y => fx(y) - fw2(y), y => fx(y) + fw2(y)); disc(X(gx2), Y(gy2), g2 * S); c.fillStyle = rgba(mixc(cRough, cMeadow[1], 0.75), 0.5); c.fill(); continue; }
      const nRough = mixc(cRough, cMeadow[1], 0.6), nFair = mixc(cFair, cMeadow[2], 0.62), nGreen = mixc(cGreen, cMeadow[2], 0.5);
      c.beginPath(); band(n.ya - 14, n.yb + 14, y => fx(y) - fw2(y) - 8 - 2 * Math.sin(y / 19), y => fx(y) + fw2(y) + 8 + 2 * Math.cos(y / 23)); disc(X(gx2), Y(gy2), (g2 + 8) * S); c.fillStyle = rgba(nRough, 0.8); c.fill();
      c.beginPath(); if (band(n.ya, n.yb, y => fx(y) - fw2(y), y => fx(y) + fw2(y))) { c.fillStyle = nFair; c.fill(); c.save(); c.clip(); c.beginPath(); for (let y = Math.floor(n.ya / 18) * 18; y < n.yb; y += 18) c.rect(X(fx(y)) - 30 * S, Y(y + 9), 60 * S, 9 * S); c.fillStyle = 'rgba(244,255,190,.06)'; c.fill(); c.restore(); }
      c.fillStyle = mixc(nFair, nGreen, 0.4); c.beginPath(); disc(X(gx2), Y(gy2), (g2 + 2) * S); c.fill(); c.fillStyle = nGreen; c.beginPath(); disc(X(gx2), Y(gy2), g2 * S); c.fill();
      for (let k = 0; k < 3; k++) { const r = 4 + ih(k, 3, n.k) * 3, a = ih(k, 4, n.k) * TAU, ym = lerp(n.ya, n.yb, 0.35 + ih(k, 5, n.k) * 0.3), bx = k < 2 ? gx2 + Math.cos(a) * (g2 + r + 2) : fx(ym) + (n.w - 1) * (a > 3 ? 1 : -1), by = k < 2 ? gy2 + Math.sin(a) * (g2 + r + 2) : ym;
        c.fillStyle = rgba(shC, 0.3); c.beginPath(); c.ellipse(X(bx) + S * 0.5, Y(by) - S * 0.5, r * S * 1.1, r * S * 0.85, 0.3, 0, TAU); c.fill(); c.fillStyle = mixc(cSand, cMeadow[2], 0.18); c.beginPath(); c.ellipse(X(bx), Y(by), r * S * 1.05, r * S * 0.8, 0.3, 0, TAU); c.fill(); }
      c.fillStyle = mixc(cTee, cMeadow[2], 0.4); c.beginPath(); c.roundRect(X(fx(tyy)) - 5 * S, Y(tyy) - 5 * S, 10 * S, 10 * S, 2 * S); c.fill();
    }
    { // 길: 모래 깔린 좁은 길(가장자리는 짙게)
      const a = Math.max(T.y - 4, wy0 - 12), b = Math.min(len + 22, wy1 + 12), w = clamp(2.4 * S, 1.5, 9);
      if (b > a) for (const [lw, col] of [[w + 1.2, rgba(P.sh('#5c5a40'), 0.5)], [w, mixc(cSand, cMeadow[3], 0.28)]]) { c.strokeStyle = col; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); for (let y = a; y < b; y += st) c.lineTo(X(pathX(y)), Y(y)); c.lineTo(X(pathX(b)), Y(b)); c.stroke(); }
    }

    { // 돌담: 풀밭을 길게 가로지르는 낮은 담(밝은 윗면 + 왼쪽 아래 그늘)
      const ws3 = sea ? ps : -ps, wn = nbs.find(n => n.s === ws3), wallX = y => { const o = half + (sea ? 30 : 26) + 6 * Math.sin(y / 150 + ph * 3) + 2.5 * Math.sin(y / 37 + ph); return C(y) + ws3 * (wn ? Math.min(o + 8, lerp(half, Math.abs(nbx(wn, y) - C(y)) - wn.w - 9, 0.55)) : o); }, a = wy0 - 12, b = wy1 + 12, w = clamp(1.1 * S, 1.1, 5), o = Math.max(0.8, w * 0.6);
      for (const [dx2, dy2, lw, col] of [[-o, o, w, rgba(shC, 0.4)], [0, 0, w, P.lit('#c9c4b4')], [w * 0.2, -w * 0.2, w * 0.4, 'rgba(255,252,238,.8)']]) { c.strokeStyle = col; c.lineWidth = lw; c.lineCap = 'butt'; c.lineJoin = 'round'; c.setLineDash(dx2 || lw < w ? [] : [clamp(S * 9, 9, 40), 1]); c.beginPath(); for (let y = a, m = 0; y <= b; y += 14, m++) { const px = X(wallX(y)) + dx2, py = Y(y) + dy2; m ? c.lineTo(px, py) : c.moveTo(px, py); } c.stroke(); }
      c.setLineDash([]);
    }
    /* ---------- ③ 바닷가: 모래 언덕 → 모래사장(젖은 가장자리) → 흰 파도선 → 얕은 청록에서 깊은 파랑으로. 바위·섬·배·잔교 ---------- */
    if (sea && (sea > 0 ? wx1 > Math.min(C(wy0), C(wy1)) + half - 2 : wx0 < Math.max(C(wy0), C(wy1)) - half + 2)) {
      const out = sea > 0 ? wx1 + 40 : wx0 - 40, sb = (fa2, fb) => { c.beginPath(); return sea > 0 ? band(wy0 - 20, wy1 + 20, y => C(y) + fa2(y), fb ? y => C(y) + fb(y) : () => out) : band(wy0 - 20, wy1 + 20, fb ? y => C(y) - fb(y) : () => out, y => C(y) - fa2(y)); };
      const ym = (wy0 + wy1) / 2, xs = X(C(ym) + sea * shore(ym)), g = c.createLinearGradient(xs, 0, xs + sea * 170 * Math.max(S, 0.5), 0), SX = (y, d) => X(C(y) + sea * d);
      g.addColorStop(0, mixc(seaC[2], '#ffffff', 0.2)); g.addColorStop(0.1, seaC[2]); g.addColorStop(0.42, seaC[1]); g.addColorStop(1, seaC[0]);
      sb(() => half - 1, dune); c.fillStyle = mixc(cSand, cMeadow[2], 0.6); c.fill();                       // 모래 언덕(풀 섞인 모래)
      sb(dune, shore); c.fillStyle = cSand; c.fill();                                                        // 모래사장
      sb(dune, y => dune(y) + 2.4 + Math.sin(y / 7)); c.fillStyle = sea < 0 ? rgba(cSandLo, 0.55) : 'rgba(255,252,232,.55)'; c.fill(); // 언덕 턱: 바다가 왼쪽이면 그늘, 오른쪽이면 빛
      sb(y => shore(y) - 3.4 - 1.2 * Math.sin(y / 9 + ph), shore); c.fillStyle = rgba(mixc(cSand, seaC[1], 0.4), 0.85); c.fill(); // 젖은 모래
      sb(shore); c.fillStyle = g; c.fill();
      sb(shore, y => shore(y) + 7 + 2.5 * Math.sin(y / 17 + ph)); c.fillStyle = rgba(mixc(seaC[2], '#ffffff', 0.45), 0.5); c.fill();       // 얕은 물 띠 두 겹
      sb(shore, y => shore(y) + 21 + 6 * Math.sin(y / 41 + ph * 2)); c.fillStyle = rgba(seaC[2], 0.3); c.fill();
      { const dg = clamp(14 / S, 5, 20), ya2 = wy0 - 20, yb2 = wy1 + 20; c.fillStyle = rgba(cSand, 0.75); c.beginPath(); // 모래 언덕의 맨모래 자리
        for (let j = Math.floor(ya2 / dg); j * dg < yb2; j++) { const hh = ih(j, 1, seed + 83), yy = (j + hh) * dg, wd = dune(yy) - half; if (wd < 14 || hh < 0.5) continue; const rx = (2 + hh * 3.5) * S, px = SX(yy, half + 6 + ih(j, 2, seed + 83) * (wd - 11)), py = Y(yy); ell(px, py, rx, rx * 1.9, sea * 0.35); ell(px + rx * 0.5, py - rx * 1.2, rx * 0.7, rx * 1.2, -sea * 0.4); }
        c.fill();
        c.strokeStyle = rgba(cSandLo, 0.5); c.lineWidth = clamp(S * 0.35, 0.8, 1.4); c.setLineDash([clamp(S * 5, 4, 14), clamp(S * 4, 3, 11)]); c.beginPath(); // 물결이 남긴 줄
        for (const f of [0.35, 0.62]) { for (let y = ya2, m = 0; y <= yb2; y += st * 2, m++) { const px = SX(y, lerp(dune(y), shore(y) - 4, f) + Math.sin(y / 11 + f * 9)); m ? c.lineTo(px, Y(y)) : c.moveTo(px, Y(y)); } }
        c.stroke(); c.setLineDash([]);
        if (!far) { const pg2 = clamp(5 / S, 1.2, 5), r = clamp(S * 0.25, 0.8, 1.6); c.fillStyle = rgba(P.sh('#8a7a66'), 0.6); c.beginPath(); for (let j = Math.floor(ya2 / pg2); j * pg2 < yb2; j++) for (let q = 0; q < 3; q++) { const hh = ih(j, q, seed + 84); if (hh < 0.55) continue; const yy = (j + hh) * pg2; disc(SX(yy, lerp(dune(yy) + 1, shore(yy) - 1, ih(j, q, seed + 85))), Y(yy), r * (0.6 + hh * 0.7)); } c.fill(); }
      }
      { // 얕은 모래톱(밝은 청록 얼룩)과 해초 밭(짙은 얼룩): 물가에서 조금 떨어진 곳에 몇 군데
        const sp = [[], []]; for (let k = 0; k < 9; k++) { const yy = len * (ih(k, 12, seed + 86) * 1.4 - 0.2); if (yy < wy0 - 60 || yy > wy1 + 60) continue; const d = shore(yy) + 22 + ih(k, 13, seed + 86) * 120, rx = (9 + ih(k, 14, seed + 86) * 16) * S; sp[k % 3 ? 0 : 1].push([SX(yy, d), Y(yy), rx, rx * (1.5 + ih(k, 15, seed + 86))]); }
        for (const q of [0, 1]) { c.fillStyle = q ? rgba(mixc(seaC[0], '#16305c', 0.45), 0.2) : rgba(mixc(seaC[2], '#ffffff', 0.3), 0.26); c.beginPath(); for (const [x, y, rx, ry] of sp[q]) { ell(x, y, rx, ry, 0.25 * sea); ell(x + rx * 0.5, y - ry * 0.6, rx * 0.7, ry * 0.6, -0.3 * sea); } c.fill(); }
      }
      // 너울: 물가와 나란한 가늘고 끊어진 밝은 선. 멀수록 드물고 옅다
      const sm = shore(ym), y0 = wy0 - 20, y1 = wy1 + 20; c.lineCap = 'round'; c.lineWidth = clamp(S * 0.8, 0.9, 1.6);
      for (let k = 0; k < 22; k++) { const d0 = 15 + k * (8 + k * 1.5); if ((sm + d0) * S > Math.max(W, H) * 1.6) break; const f = clamp(d0 / 140, 0, 1);
        c.strokeStyle = rgba('#ffffff', 0.34 - f * 0.2); c.setLineDash([(18 + ih(k, 1, seed) * 30) * (0.5 + f), 6 + ih(k, 2, seed) * 14, 7 + ih(k, 3, seed) * 12, 9 + ih(k, 4, seed) * 22]); c.lineDashOffset = ih(k, 5, seed) * 90;
        c.beginPath(); for (let y = y0; y <= y1; y += st * 2) c.lineTo(SX(y, lerp(shore(y), sm, f) + d0 + 2.5 * Math.sin(y / 23 + k * 2.1)), Y(y)); c.stroke(); }
      c.setLineDash([]);
      { // 햇빛 반짝임: 먼 물 위의 짧은 흰 획 무리
        const gg = clamp(34 / S, 12, 70), l = clamp(S * 3, 2.5, 7); c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = clamp(S * 0.4, 0.9, 1.4); c.beginPath();
        cells(gg, (i, j) => { if (ih(i, j, seed + 87) > 0.3) return; const x = (i + ih(i, j, seed + 88)) * gg, y = (j + ih(i, j, seed + 89)) * gg; if ((x - C(y)) * sea < shore(y) + 30) return; const px = X(x), py = Y(y); for (let b = 0; b < 2; b++) { const ox2 = (ih(i + b, j, seed + 90) - 0.5) * l * 7, oy2 = (ih(i, j + b, seed + 90) - 0.5) * l * 3; c.moveTo(px + ox2, py + oy2); c.lineTo(px + ox2 + l * (0.4 + 0.9 * ih(i, j + b, seed + 91)), py + oy2); } });
        c.stroke();
      }
      const fw3 = Math.max(1.5, 1.5 / S); sb(y => shore(y) - 0.5 - 0.6 * Math.sin(y / 3.7 + ph), y => shore(y) + fw3 * 0.6 + fw3 * 0.5 * Math.sin(y / 5.3)); c.fillStyle = 'rgba(255,255,255,.94)'; c.fill(); // 물가의 흰 파도선
      c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = clamp(S * 0.9, 0.9, 2); c.setLineDash([9, 5, 4, 7]); c.beginPath(); for (let y = y0; y <= y1; y += st) c.lineTo(SX(y, shore(y) + 5 + 1.4 * Math.sin(y / 6.1 + ph)), Y(y)); c.stroke(); c.setLineDash([]);
      // 억새 포기: 모래 언덕과 모래사장 위쪽에 바람 쪽으로 누운 짧은 풀
      c.strokeStyle = rgba(P.sh('#5d7a3a'), 0.8); c.lineWidth = clamp(S * 0.4, 0.8, 1.5); c.beginPath();
      const mc = clamp(8 / S, 2.2, 12), bl = clamp(S * 1.6, 2, 7);
      for (let j = Math.floor(y0 / mc); j * mc < y1; j++) { const yy = j * mc, n = Math.ceil((dune(yy) - half + 5) / mc);
        for (let i = 0; i < n; i++) { if (ih(i, j, seed + 21) < 0.4) continue; const x = SX(yy, half + 1 + (i + ih(i, j, seed + 22)) * mc), y = Y(yy + ih(i, j, seed + 23) * mc); for (let b = -1; b <= 1; b++) { c.moveTo(x + b * bl * 0.25, y); c.lineTo(x + b * bl * 0.5 - bl * 0.3, y - bl * (0.7 + 0.3 * (b === 0))); } } }
      c.stroke();
      // 바위: 물가 가까이 두세 덩이씩. 흰 물거품 테두리, 햇빛 받은 윗면
      const rocks = []; for (let k = 0; k < 6; k++) { const ry = len * (ih(k, 7, seed + 24) * 1.3 - 0.15); if (ry < y0 || ry > y1) continue; for (let q = 0, n = 2 + (ih(k, 8, seed + 24) * 3 | 0); q < n; q++) { const yy = ry + (ih(k, q, seed + 26) - 0.5) * 18; rocks.push([SX(yy, shore(yy) + 1.5 + ih(k, q, seed + 25) * 14), Y(yy), clamp((1.5 + ih(k, q, seed + 27) * 3) * S, 1.5, 40), k * 7 + q]); } }
      const rock = (x, y, r, k, f) => { for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + k, q = r * f * (0.75 + 0.35 * ih(i, k, seed + 28)), px = x + Math.cos(a) * q, py = y + Math.sin(a) * q * 0.85; i ? c.lineTo(px, py) : c.moveTo(px, py); } c.closePath(); };
      c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); for (const [x, y, r] of rocks) ell(x - r * 0.2, y + r * 0.25, r * 1.4, r * 1.15, 0.4); c.fill();
      c.fillStyle = P.sh('#4e4f66'); c.beginPath(); for (const [x, y, r, k] of rocks) rock(x, y, r, k, 1); c.fill();
      c.fillStyle = P.lit('#b9b0a2'); c.beginPath(); for (const [x, y, r, k] of rocks) rock(x + r * 0.16, y - r * 0.2, r, k, 0.66); c.fill();
      // 작은 섬(곶·절벽 홀): 얕은 물 테두리 → 바위 → 풀. 곶 홀에는 등대(흰 몸통에 붉은 띠, 긴 그림자)
      if (type === 'head' || type === 'cliff') {
        const iy = len * (0.5 + ih(1, 9, seed) * 0.35), ix = SX(iy, shore(iy) + 85 + ih(2, 9, seed) * 60), py = Y(iy), R = clamp((15 + ih(3, 9, seed) * 9) * S, 7, 200), isl = f => { c.beginPath(); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, q = R * f * (0.8 + 0.4 * ih(i, 5, seed + 29)); c.lineTo(ix + Math.cos(a) * q * 0.8, py + Math.sin(a) * q * 1.15); } c.closePath(); };
        isl(1.5); c.fillStyle = rgba(mixc(seaC[2], '#ffffff', 0.35), 0.55); c.fill(); isl(1.12); c.fillStyle = 'rgba(255,255,255,.8)'; c.fill(); isl(1); c.fillStyle = P.sh('#5d5a70'); c.fill();
        c.save(); c.translate(R * 0.07, -R * 0.08); isl(0.86); c.fillStyle = P.lit('#c9c0ae'); c.fill(); c.translate(R * 0.05, -R * 0.05); isl(0.62); c.fillStyle = cMeadow[2]; c.fill(); c.restore();
        if (type === 'head') { const lr = clamp(2.3 * S, 2.2, 18), o = sl * lr; c.strokeStyle = rgba(shC, 0.45); c.lineWidth = lr * 1.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(ix, py); c.lineTo(ix - o * 3.2, py + o * 3.2); c.stroke();
          for (const [f, col] of [[1.25, '#d9d4c6'], [1, '#e2523f'], [0.72, '#fffdf4'], [0.34, '#ffe9a0']]) { c.fillStyle = col; c.beginPath(); disc(ix, py, lr * f); c.fill(); } }
      }
      // 돛단배 한 척: 뒤로 갈라지는 흰 물살
      { const by = len * (0.2 + ih(3, 10, seed) * 0.6), x = SX(by, shore(by) + 45 + ih(4, 10, seed) * 60), y = Y(by), L = clamp(9 * S, 7, 34), d = ih(5, 10, seed) < 0.5 ? -1 : 1;
        c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = Math.max(0.8, L * 0.07); c.lineCap = 'round'; c.beginPath(); c.moveTo(x - L * 0.55, y + d * L * 2); c.lineTo(x, y + d * L * 0.2); c.lineTo(x + L * 0.55, y + d * L * 2); c.moveTo(x - L * 0.2, y + d * L * 1.5); c.lineTo(x, y + d * L * 0.6); c.lineTo(x + L * 0.2, y + d * L * 1.5); c.stroke();
        const hull = (f, dx2, dy2) => { c.beginPath(); c.moveTo(x + dx2, y + dy2 - d * L * 0.6 * f); c.quadraticCurveTo(x + dx2 + L * 0.34 * f, y + dy2 - d * L * 0.1, x + dx2 + L * 0.2 * f, y + dy2 + d * L * 0.45 * f); c.lineTo(x + dx2 - L * 0.2 * f, y + dy2 + d * L * 0.45 * f); c.quadraticCurveTo(x + dx2 - L * 0.34 * f, y + dy2 - d * L * 0.1, x + dx2, y + dy2 - d * L * 0.6 * f); };
        hull(1, -L * 0.12, L * 0.12); c.fillStyle = rgba(shC, 0.35); c.fill(); hull(1, 0, 0); c.fillStyle = '#fffdf4'; c.fill(); hull(0.62, 0, 0); c.fillStyle = P.lit('#e0b684'); c.fill();
        c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(x, y - d * L * 0.3); c.lineTo(x + L * 0.42, y + d * L * 0.1); c.lineTo(x, y + d * L * 0.16); c.fill(); c.fillStyle = '#e2523f'; c.beginPath(); disc(x, y - d * L * 0.3, Math.max(0.8, L * 0.07)); c.fill(); }
      // 잔교(링크스·마을·모래 언덕 홀): 모래사장에서 바다로 뻗은 나무다리
      if (type === 'links' || type === 'village' || type === 'dunes') { const py = len * (0.12 + ih(6, 11, seed) * 0.7), xa = SX(py, dune(py) + 4), xb = SX(py, shore(py) + 24), y = Y(py), w = clamp(2.6 * S, 1.6, 10), o = sl * w * 0.5, x0 = Math.min(xa, xb), L = Math.abs(xb - xa);
        if (!N.wt.some(([, , a, b]) => py > a - 25 && py < b + 25)) { c.fillStyle = rgba(shC, 0.35); c.fillRect(x0 - o, y - w / 2 + o, L, w); c.fillRect(xb - w * 1.1 - o, y - w * 1.1 + o, w * 2.2, w * 2.2);
          c.fillStyle = P.lit('#b9905e'); c.fillRect(x0, y - w / 2, L, w); c.fillRect(xb - w * 1.1, y - w * 1.1, w * 2.2, w * 2.2); c.fillStyle = 'rgba(255,240,206,.5)'; c.fillRect(x0, y - w / 2, L, Math.max(0.6, w * 0.22));
          if (w > 3.5) { c.strokeStyle = rgba(P.sh('#5a4030'), 0.35); c.lineWidth = 0.8; c.beginPath(); for (let x = x0 + w * 0.6; x < x0 + L; x += w * 0.6) { c.moveTo(x, y - w / 2); c.lineTo(x, y + w / 2); } c.stroke(); } } }
    }

    /* ---------- ④ 코스: 러프 띠 → 퍼스트 컷 → 페어웨이(깎은 줄무늬) → 티 → 프린지 → 벙커 → 그린 → 연못 ---------- */
    const L0 = y => C(y) - half - 0.7 * wob(y, 1.3), R0 = y => C(y) + half + 0.7 * wob(y, 4.1), bandP = () => band(-15, len + 35, L0, R0);
    { // 러프 바깥의 긴 풀(페스큐) 띠: 코스 가장자리를 밝은 지푸라기색 획으로 두른다
      const fg = clamp(5 / S, 1.6, 7), l = clamp(S * 1.8, 2.2, 7), a = Math.max(-15, wy0 - fg), b = Math.min(len + 35, wy1 + fg); c.strokeStyle = rgba(cStraw, 0.7); c.lineWidth = clamp(S * 0.4, 0.9, 1.6); c.lineCap = 'round'; c.beginPath();
      for (const s of [-1, 1]) if (s !== sea) for (let j = Math.floor(a / fg); j * fg < b; j++) for (let q = 0; q < 3; q++) { if (ih(j, q * s, seed + 38) < 0.3) continue; const yy = (j + ih(j, q * s + 7, seed + 39)) * fg, x = X(C(yy) + s * (half + 0.4 + q * 1.7 + ih(j, q * s + 3, seed + 40) * 1.5)), y = Y(yy); c.moveTo(x, y); c.lineTo(x + l * 0.35, y - l * 0.8); c.moveTo(x + l * 0.3, y + l * 0.1); c.lineTo(x + l * 0.75, y - l * 0.6); }
      c.stroke();
    }
    c.beginPath();
    if (bandP()) {
      c.fillStyle = cRough; c.fill();
      // 띠 안에 드는 것만 골라 그린다(띠 모양으로 잘라 내며 그리는 것보다 훨씬 가볍다). m = 가장자리에서 띄울 거리
      const inB = (wx, wy, m) => wy > -15 + m && wy < len + 35 - m && Math.abs(wx - C(wy)) < half - 0.6 - m, yA = Math.max(-15, wy0), yB = Math.min(len + 35, wy1), a = clamp(S * 2.4, 1.6, 8);
      c.beginPath(); band(-15, len + 35, y => R0(y) - (a + 0.8 * Math.sin(y / 9)) / S, R0); c.fillStyle = rgba(P.sh('#143a34'), 0.24); c.fill();     // OB의 키 큰 풀·나무가 떨군 그늘(오른쪽 가장자리)
      c.beginPath(); band(-15, len + 35, L0, y => L0(y) + (a * 0.5 + 0.5 * Math.sin(y / 7)) / S); c.fillStyle = rgba(PG.rough[0], 0.4); c.fill();      // 왼쪽 가장자리의 빛
      c.beginPath(); band(-15, len + 35, y => R0(y) - 7 - 3 * Math.sin(y / 17 + ph) - 2 * Math.sin(y / 6.1), R0); band(-15, len + 35, L0, y => L0(y) + 6 + 3 * Math.sin(y / 19 + ph * 2) + 2 * Math.sin(y / 7.3)); c.fillStyle = rgba(PG.rough[1], 0.17); c.fill(); // 가장자리 쪽의 깊은 러프
      // 얼룩: 넓고 옅은 밝은·어두운 자리
      const bc = clamp(24 / S, 7, 30);
      for (const li of [1, 0]) { c.fillStyle = li ? rgba(PG.rough[0], 0.3) : rgba(PG.rough[1], 0.2); c.beginPath();
        cells(bc, (i, j) => { if ((ih(i, j, seed + 31) < 0.5) !== !!li || ih(i, j, seed + 32) < 0.2) return; const wx = (i + ih(i, j, seed + 33)) * bc, wy = (j + ih(i, j, seed + 34)) * bc, rx = bc * (0.34 + ih(i, j, seed + 35) * 0.4); if (inB(wx, wy, rx)) ell(X(wx), Y(wy), rx * S, rx * S * (0.4 + ih(i, j, seed + 36) * 0.3), -0.3 + (ih(i, j, seed + 37) - 0.5) * 1.1); }, wx0, wx1, yA, yB);
        c.fill(); }
      // 풀 포기: 무리 지어 난 풀. 멀리서는 작은 점 자국, 가까이서는 미리 그려 둔 포기 도장(짙은 잎 사이에 밝은 잎 한두 가닥)을 찍는다
      const tc = near ? 2 : clamp(7 / S, 2.4, 9), tl = clamp(S * 1.15, 2.2, 7.5), cD = rgba(PG.rough[1], far ? 0.32 : 0.62), cL = rgba(mixc(PG.rough[0], '#f4ffbe', 0.35), 0.7);
      if (far) for (const li of [0, 1]) { c.fillStyle = li ? cL : cD; c.beginPath(); cells(tc, (i, j) => { const hh = ih(i, j, seed + 41); if (hh < 0.56 || (hh < 0.78) !== !li) return; const wx = (i + ih(i, j, seed + 42)) * tc, wy = (j + ih(i, j, seed + 43)) * tc; if (inB(wx, wy, 1)) c.rect(X(wx), Y(wy), 2, 1); }, wx0, wx1, yA, yB); c.fill(); }
      else {
        const z = tl * 1.2, sw = Math.ceil(z * 2.2) + 2, sh2 = Math.ceil(z * 1.1) + 2, tf = [], rt = rng(seed + 45);
        for (let q = 0; q < 8; q++) { const [tv, ts] = mk(sw, sh2, res), m = near ? 3 + q % 3 : 2 + q % 3; cvs.push(tv); tf.push(tv); ts.lineWidth = clamp(S * 0.33, 0.9, 1.7); ts.lineJoin = 'round';
          for (const li of [0, 1]) { ts.strokeStyle = li ? cL : cD; ts.beginPath(); for (let b = 0; b < m; b++) { if (((b + q) % 3 === 0) !== !!li && q < 6) continue; const t = (b + 0.5) / m - 0.5, bx = sw / 2 + t * z * 0.55, lean = t * z * 1.5 + (rt() - 0.4) * z * 0.5, hgt = z * (1 - Math.abs(t) * 0.7) * (0.75 + rt() * 0.25); ts.moveTo(bx, sh2 - 1); if (near) ts.lineTo(bx + lean * 0.3, sh2 - 1 - hgt * 0.62); ts.lineTo(bx + lean, sh2 - 1 - hgt); } ts.stroke(); } }
        cells(tc, (i, j) => { const hh = ih(i, j, seed + 41); if (hh < 0.3) return; const wx = (i + ih(i, j, seed + 42)) * tc, wy = (j + ih(i, j, seed + 43)) * tc; if (!inB(wx, wy, 1) || vn(wx / 9, wy / 9, seed + 44) * 0.6 + vn(wx / 29, wy / 29, seed + 96) * 0.4 < 0.44) return; const k = 0.68 + 0.64 * ih(i, j, seed + 97); // 포기마다 크기가 다르고(0.7~1.3배), 크고 작은 얼룩을 따라 무리 지어 난다(빈 자리도 넓게)
          c.drawImage(tf[hh * 64 & 7], Math.round((X(wx) - sw * k / 2) * res) / res, Math.round((Y(wy) - (sh2 - 1) * k) * res) / res, sw * k, sh2 * k); }, wx0, wx1, yA, yB);
      }
      if (!far) { // 들꽃: 러프 여기저기에 무리 지어 핀 작은 흰·노란 점
        const fgc = clamp(9 / S, 2, 9), r = clamp(S * 0.22, 0.8, 1.5);
        for (const [k, col] of [[0, '#fffdf0'], [1, '#ffe46a']]) { c.fillStyle = col; c.beginPath(); cells(fgc, (i, j) => { const hh = ih(i, j, seed + 46); if (hh > 0.2 || (hh < 0.1) !== !k || vn(i * fgc / 26, j * fgc / 26, seed + 46) < 0.56) return; const wx = (i + ih(i, j, seed + 47)) * fgc, wy = (j + ih(i, j, seed + 48)) * fgc; if (!inB(wx, wy, 2)) return; const x = X(wx), y = Y(wy); for (let b = 0; b < 3; b++) disc(x + (ih(i, b, seed + 49) - 0.5) * r * 9, y + (ih(j, b, seed + 50) - 0.5) * r * 7, r); }, wx0, wx1, yA, yB); c.fill(); }
      }
    }
    { // 코스 띠의 테: 해 쪽(오른쪽) 가장자리에 밝은 선, 반대쪽에 짙은 선 — 바깥 풍경 위로 한 장 떠 보이게
      const a = Math.max(-15, wy0 - 12), b = Math.min(len + 35, wy1 + 12); c.lineCap = 'butt'; c.lineJoin = 'round';
      if (b > a) for (const [f, col, lw] of [[R0, 'rgba(255,248,234,.36)', 1.5], [L0, 'rgba(31,18,10,.26)', 2]]) { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); for (let y = a, m = 0; y < b + st; y += st, m++) { const yy = Math.min(y, b), px = X(f(yy)), py = Y(yy); m ? c.lineTo(px, py) : c.moveTo(px, py); } c.stroke(); }
    }
    // 티에서 페어웨이까지 깎아 놓은 걸음 길(판정은 러프)
    { const yb = (N.w ? N.f0 : len - gr) - 3; c.beginPath(); if (yb > T.y + 12 && band(T.y + 9, yb, y => C(y) - 1.7 - 0.4 * wob(y, 2), y => C(y) + 1.7 + 0.4 * wob(y, 5))) { c.fillStyle = rgba(cCut, 0.5); c.fill(); } }
    const gx = X(pinX), gy = Y(len), gR = gr * S;
    const ring = (r0, am, k) => { c.beginPath(); for (let i = 0, n = clamp(Math.round(r0 * S * 0.7), 20, 90); i < n; i++) { const a = i / n * TAU, q = (r0 + am * (0.6 * Math.sin(a * 3 + k) + 0.4 * Math.sin(a * 5 + k * 2))) * S, px = gx + Math.cos(a) * q, py = gy + Math.sin(a) * q; i ? c.lineTo(px, py) : c.moveTo(px, py); } c.closePath(); };
    ring(gr + 3.3, 0.9, ph); c.fillStyle = cCut; c.fill();                                                           // 그린 둘레의 퍼스트 컷(테두리가 살짝 들쭉날쭉하다)
    if (N.w > 0 && N.f0 < len - gr) {
      // 페어웨이의 테두리 경로. 두 끝의 모서리는 둥글게(반지름 4m — 판정보다 안쪽으로만 깎인다), e = 바깥으로 넓히는 양, cut = 퍼스트 컷(너비 1.5~4m, 자리마다 다르다 — 자로 그은 띠가 아니게)
      const ya = N.f0, yb = len - gr, rc = Math.min(4, (yb - ya) / 3), cutw = (y, k) => 1.5 + 2.5 * vn(y / 13 + k, k * 1.7, seed + 95);
      const fwP = (e = 0, cut = 0) => {
        const a0 = ya - e, b0 = yb + e, a = Math.max(a0, wy0 - 12), b = Math.min(b0, wy1 + 12), r = rc + e, ys = []; if (b <= a) return false;
        for (let y = a; y < b; y += (y - a0 < r || b0 - y < r + st ? Math.min(st, Math.max(0.4, r / 8)) : st)) ys.push(y); ys.push(b);
        const hw = (y, k) => { const d = Math.min(y - a0, b0 - y), q = d >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - d) * (r - d))), w = Math.max(0, FW(y) + (cut ? cutw(y, k) : 0) - q); return w + Math.min(1, w / 3) * 0.3 * wob(y, k); };
        c.moveTo(X(C(a) - hw(a, 7)), Y(a)); for (const y of ys) c.lineTo(X(C(y) - hw(y, 7)), Y(y)); for (let i = ys.length - 1; i >= 0; i--) c.lineTo(X(C(ys[i]) + hw(ys[i], 9)), Y(ys[i])); c.closePath(); return true;
      };
      c.lineJoin = 'round'; c.beginPath(); if (fwP(2.6, 1)) { c.fillStyle = cCut; c.fill(); }                           // 퍼스트 컷
      c.beginPath();
      if (fwP()) {
        c.fillStyle = cFair; c.fill(); c.save(); c.clip();
        // 깎은 줄무늬: 중앙선에 직각인 띠(도그렉을 따라 기운다) + 길이 방향의 옅은 줄
        const m = N.dx / len, sw = S < 0.45 ? 16 : 8, k0 = Math.floor(Math.max(ya - 20, wy0 - 40) / sw), k1 = Math.min(yb + 20, wy1 + 40) / sw;
        for (const odd of [1, 0]) { c.beginPath(); for (let k = k0; k < k1; k++) if ((k & 1) === odd) { const y0 = k * sw, y1 = y0 + sw, x0 = C(y0), x1 = C(y1); c.moveTo(X(x0 - 70), Y(y0 + 70 * m)); c.lineTo(X(x0 + 70), Y(y0 - 70 * m)); c.lineTo(X(x1 + 70), Y(y1 - 70 * m)); c.lineTo(X(x1 - 70), Y(y1 + 70 * m)); c.closePath(); } c.fillStyle = odd ? 'rgba(246,255,196,.15)' : 'rgba(22,84,52,.07)'; c.fill(); }
        c.beginPath(); for (let q = -27; q < 27; q += 12) band(ya, yb, y => C(y) + q, y => C(y) + q + 6); c.fillStyle = 'rgba(255,255,214,.055)'; c.fill();
        const a = clamp(S * 1.2, 1, 4.5);
        inner(() => fwP(), -a * Q, a * Q, a * 2, rgba(P.sh('#1c5a3c'), 0.2)); inner(() => fwP(), a * Q * 0.6, -a * Q * 0.6, a * 1.2, 'rgba(246,255,196,.22)');
        if (!far) { // 잔디 결: 짧고 옅은 가로 붓 자국
          const dg = clamp(6 / S, 1.2, 5), l = clamp(S * 1.6, 2.5, 8);
          for (const li of [1, 0]) { c.strokeStyle = li ? 'rgba(246,255,196,.2)' : 'rgba(22,84,52,.12)'; c.lineWidth = clamp(S * 0.3, 0.8, 1.6); c.beginPath(); cells(dg, (i, j) => { const hh = ih(i, j, seed + 58); if (hh < 0.45 || (hh < 0.72) !== !li) return; const x = X((i + ih(i, j, seed + 59)) * dg), y = Y((j + ih(i, j, seed + 60)) * dg); c.moveTo(x, y); c.lineTo(x + l * (0.5 + hh * 0.5), y - l * 0.12); }, Math.max(wx0, pinX - 60), Math.min(wx1, pinX + 60), Math.max(ya, wy0), Math.min(yb, wy1)); c.stroke(); }
        }
        c.restore();
      }
    }
    // 티 박스: 살짝 도드라진 네모 잔디 + 마커 두 개(남 흰색 · 여 산호색). 판정과 같은 자리: 앞 티는 티 둘레 12×12m, 뒤 티는 러프 띠의 끝(y −15)까지 뒤로 긴 티잉 구역
    {
      const ty0 = N.fwd ? T.y - 4 : Math.min(T.y - 4, -14.4), x = X(T.x - 6), y = Y(T.y + 8), w = 12 * S, hgt = (T.y + 8 - ty0) * S, rr = Math.min(2.2 * S, w / 3), a = clamp(S * 0.8, 0.8, 3.5);
      c.fillStyle = rgba(shC, 0.32); c.beginPath(); c.roundRect(x - a, y + a, w, hgt, rr); c.fill();
      c.fillStyle = cTee; c.beginPath(); c.roundRect(x, y, w, hgt, rr); c.fill();
      c.save(); c.clip(); c.fillStyle = 'rgba(246,255,196,.16)'; c.beginPath(); for (let i = 0; i < 6; i += 2) c.rect(x + i * 2 * S, y, 2 * S, hgt); c.fill(); c.restore();
      const col = gender === 'f' ? ['#ff6b57', '#c2463f', '#ffc2b6'] : ['#ffffff', '#c3cae6', '#ffffff'], mr = clamp(S * 0.75, 1.5, 5);
      for (const sx of [-4, 4]) { const mx = X(T.x + sx), my = Y(T.y + 2.2);
        c.fillStyle = rgba(shC, 0.4); c.beginPath(); ell(mx - mr * 0.9, my + mr * 0.9, mr * 1.2, mr * 0.8, -0.78); c.fill();
        c.fillStyle = col[1]; c.beginPath(); disc(mx, my, mr); c.fill(); c.fillStyle = col[0]; c.beginPath(); disc(mx + mr * 0.14, my - mr * 0.14, mr * 0.8); c.fill();
        if (mr > 2.4) { c.fillStyle = col[2]; c.beginPath(); disc(mx + mr * 0.32, my - mr * 0.34, mr * 0.26); c.fill(); } }
    }
    ring(gr + 1.3, 0.25, ph * 2); c.fillStyle = cFringe; c.fill();                                                     // 프린지: 1m 남짓한 좁은 띠(판정은 러프 — 그린이 넓어 보이지 않게)
    // 벙커: 판정 원보다 안으로는 줄지 않고 밖으로만 0~0.9m 나온 덩어리. 오른쪽 위 턱 아래는 그늘, 왼쪽 아래 안쪽 벽은 햇빛, 고무래 자국
    N.bk.forEach(([bx, by, r], bi) => {
      if (X(bx + r + 3) < 0 || X(bx - r - 3) > W || Y(by - r - 3) < 0 || Y(by + r + 3) > H) return;
      const k = bi * 2.7 + hs, n = clamp(Math.round(r * S * 0.9), 14, 56), blob = e => () => { for (let i = 0; i <= n; i++) { const a = i / n * TAU, q = r + e + 0.08 + 0.8 * (0.5 + 0.5 * Math.sin(a * 3 + k * 2.1) * Math.cos(a * 2 + k * 1.3)); c.lineTo(X(bx + Math.cos(a) * q), Y(by + Math.sin(a) * q)); } c.closePath(); };
      const a = clamp(r * S * 0.2, 1.1, 9), lip = clamp(S * 0.5, 0.8, 2.6);
      c.save(); c.translate(lip * 0.7, -lip * 0.7); c.beginPath(); blob(lip / S * 0.6)(); c.restore(); c.fillStyle = mixc(PG.rough[1], shC, 0.25); c.fill();   // 잔디 턱(오른쪽 위가 두껍다)
      c.beginPath(); blob(0)(); c.fillStyle = mid('bunker', 0.3); c.fill(); c.save(); c.clip();
      inner(blob(0), -a * Q, a * Q, a * 2, rgba(mixc(PG.bunker[1], '#6a5f8c', 0.38), 0.6));       // 턱 그늘
      inner(blob(0), a * Q * 0.5, -a * Q * 0.5, a, 'rgba(255,253,236,.8)');                        // 햇빛 받은 안쪽 벽
      if (S >= 0.9) { // 고무래 자국: 나란한 호 몇 줄
        const cx2 = X(bx - r * 0.5), cy2 = Y(by - r * 1.1); c.lineWidth = clamp(S * 0.22, 0.7, 1.4);
        for (const [dy, col] of [[0, rgba(P.sh('#b08e58'), 0.4)], [clamp(S * 0.3, 0.7, 1.6), 'rgba(255,253,236,.55)']]) { c.strokeStyle = col; c.beginPath(); for (let q = r * 0.5; q < r * 2.3; q += clamp(2.2 / S, 0.55, 1.6)) { c.moveTo(cx2 + q * S * Math.cos(-1.35), cy2 + dy + q * S * Math.sin(-1.35)); c.arc(cx2, cy2 + dy, q * S, -1.35, -0.15); } c.stroke(); }
      }
      c.restore();
    });
    // 그린: 고운 결(비스듬한 깎은 줄), 경사 쪽으로 살짝 짙어지는 음영, 가장자리 빛
    c.fillStyle = cGreen; c.beginPath(); disc(gx, gy, gR); c.fill();
    c.save(); c.clip();
    if (N.slope && N.slope.m > 0) { const m = Math.hypot(N.slope.x, N.slope.y) || 1, ux = N.slope.x / m, uy = -N.slope.y / m, k = clamp(m / 0.04, 0.2, 1) * 0.2, g = c.createLinearGradient(gx - ux * gR, gy - uy * gR, gx + ux * gR, gy + uy * gR);
      g.addColorStop(0, rgba('#f8ffd0', k)); g.addColorStop(0.5, rgba('#f8ffd0', 0)); g.addColorStop(0.5, rgba(P.sh('#1c5a3c'), 0)); g.addColorStop(1, rgba(P.sh('#1c5a3c'), k * 1.1)); c.fillStyle = g; c.fillRect(gx - gR, gy - gR, gR * 2, gR * 2); }
    if (S >= 1.4) { const sw = 2.2 * S; c.beginPath(); for (let d = -gR * 2; d < gR * 2; d += sw * 2) { c.moveTo(gx + d - gR, gy + gR); c.lineTo(gx + d + gR, gy - gR); c.lineTo(gx + d + gR + sw, gy - gR); c.lineTo(gx + d - gR + sw, gy + gR); c.closePath(); } c.fillStyle = 'rgba(248,255,208,.13)'; c.fill(); }
    if (near) { // 고운 결: 아주 짧은 밝은·어두운 점획
      const dg = 0.9, l = 2.6; for (const li of [1, 0]) { c.strokeStyle = li ? 'rgba(250,255,214,.3)' : 'rgba(28,90,60,.14)'; c.lineWidth = 1; c.beginPath(); cells(dg, (i, j) => { const hh = ih(i, j, seed + 72); if (hh < 0.5 || (hh < 0.75) !== !li) return; const x = X((i + ih(i, j, seed + 73)) * dg), y = Y((j + ih(i, j, seed + 74)) * dg); c.moveTo(x, y); c.lineTo(x + l * 0.7, y - l * 0.7); }, Math.max(wx0, pinX - gr), Math.min(wx1, pinX + gr), Math.max(wy0, len - gr), Math.min(wy1, len + gr)); c.stroke(); }
    }
    { const a = clamp(S * 0.9, 0.8, 4); inner(() => disc(gx, gy, gR), -a * Q, a * Q, a * 2, 'rgba(250,255,214,.3)'); inner(() => disc(gx, gy, gR), a * Q, -a * Q, a * 2, rgba(P.sh('#1c5a3c'), 0.16)); }
    c.restore();
    // 연못: 네모 판정을 그대로 덮는 못. 열린 물은 그 안에 들어앉은 둥근 윤곽이고, 네모와의 사이(모서리 쪽이 넓다)는 물에 잠긴 갈대밭(판정은 물)
    // 자로 그은 수영장처럼 보이지 않게 네모 바깥의 윤곽을 흩뜨린다: 들쭉날쭉한 늪 둑(0.5~6m, 러프에 가까운 젖은 풀빛 — 판정은 러프), 물가를 넘나드는 갈대 무리, 납작한 돌 몇 개, 짧은 나무 잔교
    // 얕은 가장자리, 둑이 떨군 그늘, 하늘과 구름의 비침, 잔물결, 수련 잎
    N.wt.forEach(([x0, x1, y0, y1], wi) => {
      if (X(x1 + 9) < 0 || X(x0 - 9) > W || Y(y0 - 9) < 0 || Y(y1 + 9) > H) return;
      const k = wi * 3.1 + hs, hw = (x1 - x0) / 2, hh2 = (y1 - y0) / 2, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, rc = Math.min(2.4, hw / 2, hh2 / 2), pts = [];
      const seg = (ax, ay, bx, by, nx, ny) => { const L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / st)); for (let i = 0; i < n; i++) pts.push([ax + (bx - ax) * i / n, ay + (by - ay) * i / n, nx, ny]); }, arc = (cx2, cy2, a0) => { for (let i = 0; i <= 5; i++) { const a = a0 + i / 5 * Math.PI / 2; pts.push([cx2 + Math.cos(a) * rc, cy2 + Math.sin(a) * rc, Math.cos(a), Math.sin(a)]); } };
      seg(x0 + rc, y0, x1 - rc, y0, 0, -1); arc(x1 - rc, y0 + rc, -Math.PI / 2); seg(x1, y0 + rc, x1, y1 - rc, 1, 0); arc(x1 - rc, y1 - rc, 0); seg(x1 - rc, y1, x0 + rc, y1, 0, 1); arc(x0 + rc, y1 - rc, Math.PI / 2); seg(x0, y1 - rc, x0, y0 + rc, -1, 0); arc(x0 + rc, y0 + rc, Math.PI);
      const dd = [0]; for (let i = 1; i < pts.length; i++) dd.push(dd[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); // 둘레를 따라 잰 거리(m)
      const per = dd[dd.length - 1] + Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]), tw = n => TAU * Math.max(1, Math.round(per / n)) / per; // 둘레를 한 바퀴 돌면 이어지는 물결 수
      const bankW = i => 0.5 + 5.5 * Math.pow(0.5 + 0.5 * Math.sin(dd[i] * tw(26) + k) * Math.cos(dd[i] * tw(11) + k * 1.9), 2) * (0.55 + 0.45 * Math.sin(dd[i] * tw(6.5) + k * 3.1)); // 늪 둑의 너비: 군데군데 불룩하다
      const outW = i => 0.25 + 1.7 * (0.5 + 0.5 * Math.sin(dd[i] * tw(24) + k * 1.3)) * (0.55 + 0.45 * Math.sin(dd[i] * tw(9) + k * 2.2));                          // 얕은 물이 네모 밖으로 넘친 만큼(안으로는 줄지 않는다)
      const pond = fn => () => { pts.forEach(([x, y, nx, ny], i) => { const q = fn(i), px = X(x + nx * q), py = Y(y + ny * q); i ? c.lineTo(px, py) : c.moveTo(px, py); }); c.closePath(); };
      // 열린 물의 윤곽: 네모 둘레의 점을 가운데 쪽으로 당긴 초타원(모서리마다 둥글기가 다르다) + 잔 굴곡
      const nq = [0, 1, 2, 3].map(q => 2.7 + 2.6 * ih(q, wi, seed + 75)), op = pts.map(([x, y], i) => { const dx = x - mx, dy = y - my, n = nq[(dx > 0 ? 0 : 1) + (dy > 0 ? 0 : 2)], dl = Math.hypot(dx, dy) || 1, f = Math.pow(Math.pow(Math.abs(dx) / hw, n) + Math.pow(Math.abs(dy) / hh2, n), -1 / n) * 0.985 - Math.min(0.2, (0.3 + 1.2 * (0.5 + 0.5 * Math.sin(dd[i] * tw(25) + k * 1.7)) + 0.5 * (0.5 + 0.5 * Math.sin(dd[i] * tw(8) + k * 2.6))) / dl); return [mx + dx * f, my + dy * f]; }); // 물가가 ±1m쯤 굽이진다
      const open = () => { op.forEach(([x, y], i) => { i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y)); }); c.closePath(); };
      const a = clamp(S * 1.3, 1.2, 6), g = c.createLinearGradient(X(x1), Y(y1), X(x0), Y(y0)), wA = mixc(M.sky[1], seaC[0], 0.4), wB = mixc(M.sky[1], seaC[1], 0.6), wC = mixc(M.sky[2], seaC[2], 0.7);
      g.addColorStop(0, wA); g.addColorStop(0.55, wB); g.addColorStop(1, wC);
      const cBank = mixc(cRough, P.sh('#35614c'), 0.62), cMarsh = mixc(wB, P.sh('#2f6a4c'), 0.5);
      c.beginPath(); pond(i => outW(i) + bankW(i))(); c.fillStyle = cBank; c.fill();                                               // 늪 둑: 젖은 풀밭(너비가 들쭉날쭉)
      c.beginPath(); pond(outW)(); c.fillStyle = cMarsh; c.fill();                                                                 // 갈대가 자라는 얕은 물: 청록빛 늪(열린 물보다 풀빛이지만 물로 읽혀야 한다 — 판정은 물)
      { const a2 = clamp(S * 0.9, 0.8, 4); c.save(); c.clip(); inner(pond(outW), -a2 * Q, a2 * Q, a2 * 2, rgba(P.sh('#1f4a3c'), 0.4)); c.restore(); }       // 오른쪽 위 둑 아래의 그늘(판 물은 땅보다 낮다)
      c.beginPath(); open(); c.fillStyle = g; c.fill(); c.save(); c.clip();
      c.strokeStyle = rgba(mixc(wC, '#ffffff', 0.3), 0.5); c.lineWidth = a * 2.6; c.beginPath(); open(); c.stroke();              // 얕은 가장자리
      inner(open, -a * Q, a * Q, a * 2, rgba(mixc(seaC[0], '#1a2a5c', 0.4), 0.4));                                                // 둑과 갈대가 떨군 그늘
      inner(open, a * Q * 0.4, -a * Q * 0.4, a * 0.8, 'rgba(255,255,255,.5)');                                                    // 맞은편 물가의 반짝임
      const cw = hw * 2 * S, chh = hh2 * 2 * S, px = X(x0), py = Y(y1);
      c.fillStyle = 'rgba(255,255,255,.2)'; c.beginPath(); for (let i = 0; i < 3; i++) { const ex = px + cw * (0.3 + ih(i, wi, seed + 51) * 0.4), ey = py + chh * (0.2 + ih(i, wi, seed + 52) * 0.6), rx = Math.min(cw, chh) * (0.14 + ih(i, wi, seed + 53) * 0.1); ell(ex, ey, rx, rx * 0.5, -0.3); ell(ex + rx * 0.8, ey + rx * 0.2, rx * 0.7, rx * 0.36, -0.3); } c.fill(); // 구름 비침
      c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = clamp(S * 0.3, 0.8, 1.4); c.lineCap = 'round'; c.beginPath();
      for (let i = 0, n = clamp(Math.round(cw * chh / 900), 3, 14); i < n; i++) { const ex = px + cw * (0.12 + 0.76 * ih(i, wi, seed + 54)), ey = py + chh * (0.1 + 0.8 * ih(i, wi, seed + 55)), l = clamp(S * 2.5, 3, 9) * (0.6 + ih(i, wi, seed + 56)); c.moveTo(ex - l, ey); c.quadraticCurveTo(ex, ey - l * 0.25, ex + l, ey); }
      c.stroke(); c.restore();
      // 갈대: 크고 작은 무리가 물가를 넘나든다(띠가 넓은 모서리에 많고, 일부는 둑 위까지), 둑 위의 짧은 풀, 수련 잎
      const rl = clamp(S * 1.5, 2, 7), stp = Math.max(1, Math.round(clamp(3.4 / S, 1, 5) / st));
      c.strokeStyle = rgba(P.lit('#a9c266'), 0.9); c.lineWidth = clamp(S * 0.35, 0.8, 1.5); c.lineCap = 'butt'; c.beginPath();
      for (let i = 0; i < pts.length; i += stp) { const [x, y, nx, ny] = pts[i], [ux, uy] = op[i], wd = Math.hypot(ux - x, uy - y), big = 0.55 + 0.9 * ih(i, 9, seed + 57 + wi); // big = 그 무리의 크기
        for (let q = 0, n = clamp(Math.round(wd / 1.6 * big), 1, 6); q < n; q++) { const hh = ih(i, q, seed + 57 + wi); if (hh < 0.3) continue; const f = (q + hh) / n - 0.22, o = f < 0 ? -f * (outW(i) + bankW(i) * 0.7) / 0.22 : 0, g = Math.max(0, f), rx = X(lerp(x, ux, g) + nx * o), ry = Y(lerp(y, uy, g) + ny * o), l = rl * big * (0.75 + hh * 0.4);
          c.moveTo(rx, ry); c.lineTo(rx + l * 0.25, ry - l * 0.8); if (hh > 0.6) { c.moveTo(rx + l * 0.35, ry + l * 0.1); c.lineTo(rx + l * 0.75, ry - l * 0.6); } } }
      c.stroke();
      if (S >= 0.7) {
        c.strokeStyle = rgba(P.sh('#3d5c2c'), 0.9); c.beginPath();
        for (let i = 0; i < pts.length; i += stp * 2) { const [x, y, nx, ny] = pts[i], hh = ih(i, wi, seed + 76); if (hh > (nx < 0 || ny < 0 ? 0.62 : 0.3)) continue; const o = outW(i) + 0.4 + hh * bankW(i), rx = X(x + nx * o), ry = Y(y + ny * o); for (let b = -1; b <= 1; b++) { c.moveTo(rx + b * rl * 0.2, ry); c.lineTo(rx + b * rl * 0.45 + rl * 0.1, ry - rl * (b ? 0.75 : 1)); } }
        c.stroke();
      }
      if (S >= 0.45) { // 둑 위의 납작한 돌 두세 개: 왼쪽 아래 그림자 → 짙은 밑동 → 햇빛 받은 윗면
        const stones = []; for (let q = 0, n = 2 + (ih(wi, 3, seed + 99) * 2 | 0); q < n; q++) { const i = (ih(q, wi, seed + 100) * pts.length) | 0, [x, y, nx, ny] = pts[i], o = outW(i) + 0.3 + bankW(i) * 0.45; stones.push([X(x + nx * o), Y(y + ny * o), clamp((0.9 + ih(q, wi, seed + 101) * 0.9) * S, 1.3, 14), q + wi * 3]); }
        const rock = (x, y, r, kk, f) => { for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + kk, q = r * f * (0.8 + 0.3 * ih(i, kk, seed + 102)), px = x + Math.cos(a) * q * 1.25, py = y + Math.sin(a) * q * 0.8; i ? c.lineTo(px, py) : c.moveTo(px, py); } c.closePath(); };
        c.fillStyle = rgba(shC, 0.34); c.beginPath(); for (const [x, y, r, kk] of stones) rock(x - r * 0.45, y + r * 0.45, r, kk, 1); c.fill();
        c.fillStyle = P.sh('#5b5a68'); c.beginPath(); for (const [x, y, r, kk] of stones) rock(x, y, r, kk, 1); c.fill();
        c.fillStyle = P.lit('#c2bbae'); c.beginPath(); for (const [x, y, r, kk] of stones) rock(x + r * 0.14, y - r * 0.16, r, kk, 0.7); c.fill();
        // 잔교: 페어웨이 쪽 물가에서 물 안으로 뻗은 짧은 널다리(끝에 말뚝 둘)
        const sd = mx > C(my) ? -1 : 1, ex = sd < 0 ? x0 : x1, jy = my + (ih(wi, 5, seed + 99) - 0.5) * hh2 * 0.9, L = Math.min(8, hw * 0.7), jw = clamp(1.5 * S, 1.6, 9), xa = X(ex + sd * 2.2), xb = X(ex - sd * L), py = Y(jy), jx = Math.min(xa, xb), jl = Math.abs(xb - xa), o = sl * jw * 0.45;
        c.fillStyle = rgba(shC, 0.36); c.fillRect(jx - o, py - jw / 2 + o, jl, jw);
        c.fillStyle = P.lit('#b9905e'); c.fillRect(jx, py - jw / 2, jl, jw); c.fillStyle = 'rgba(255,240,206,.55)'; c.fillRect(jx, py - jw / 2, jl, Math.max(0.6, jw * 0.24));
        if (jw > 3.2) { c.strokeStyle = rgba(P.sh('#5a4030'), 0.38); c.lineWidth = 0.8; c.beginPath(); for (let x = jx + jw * 0.55; x < jx + jl; x += jw * 0.55) { c.moveTo(x, py - jw / 2); c.lineTo(x, py + jw / 2); } c.stroke(); }
        c.fillStyle = P.sh('#5a4030'); c.beginPath(); for (const s2 of [-1, 1]) disc(xb, py + s2 * jw * 0.5, Math.max(0.8, jw * 0.2)); c.fill();
      }
      if (S >= 1.2) { const lr = clamp(S * 0.6, 1.4, 4.5), pads = []; for (let i = 0; i < pts.length; i += stp * 3) { if (ih(i, wi, seed + 77) > 0.3) continue; const [ux, uy] = op[i], f = 0.82 + ih(i, wi, seed + 78) * 0.12; pads.push([X(mx + (ux - mx) * f), Y(my + (uy - my) * f), lr * (0.7 + ih(i, wi, seed + 79) * 0.6)]); }
        c.fillStyle = P.sh('#3a7a4a'); c.beginPath(); for (const [x, y, r] of pads) { disc(x, y, r); disc(x + r * 1.5, y + r * 0.9, r * 0.7); } c.fill(); c.fillStyle = P.lit('#8fca6a'); c.beginPath(); for (const [x, y, r] of pads) { disc(x + r * 0.15, y - r * 0.15, r * 0.72); disc(x + r * 1.6, y + r * 0.8, r * 0.5); } c.fill(); }
    });
    if (!far) { // OB 말뚝: 흰 말뚝이 띄엄띄엄(가까이 볼 때만)
      const r = clamp(S * 0.3, 1, 2.2); c.fillStyle = rgba(shC, 0.45); c.beginPath(); for (const s of [-1, 1]) for (let y = Math.ceil(Math.max(-15, wy0) / 20) * 20; y < Math.min(len + 35, wy1); y += 20) c.rect(X(C(y) + s * (half + 0.6)) - r * 2.4, Y(y) + r * 0.4, r * 2.4, r * 0.9); c.fill();
      c.fillStyle = '#fffdf4'; c.beginPath(); for (const s of [-1, 1]) for (let y = Math.ceil(Math.max(-15, wy0) / 20) * 20; y < Math.min(len + 35, wy1); y += 20) c.rect(X(C(y) + s * (half + 0.6)) - r * 0.5, Y(y) - r * 0.5, r, r); c.fill();
    }

    /* ---------- ⑤ 나무·덤불: 그림자를 한꺼번에 깔고, 왼쪽 아래 것부터 오른쪽 위 것 순으로 찍는다 ---------- */
    {
      const g0 = Math.max(S < 0.42 ? 14 : S < 0.8 ? 11 : S < 1.5 ? 9.5 : 8.5, 3.6 / S), list = [], occ = new Set(), // 칸 크기에는 화면 기준 바닥을 둔다(터무니없이 넓은 영역을 줘도 칸 수가 화면 크기에 묶인다)
         inWater = (x, y, r) => N.wt.some(([x0, x1, y0, y1]) => x > x0 - r - 2 && x < x1 + r + 2 && y > y0 - r - 2 && y < y1 + r + 2);
      const pineT = { pines: 0.4, cliff: 0.6, head: 0.62, dunes: 0.6 }[type] || 0.7;
      cells(g0, (i, j) => {
        const x = (i + 0.5 + (ih(i, j, seed + 61) - 0.5) * 0.8) * g0, y = (j + 0.5 + (ih(i, j, seed + 62) - 0.5) * 0.8) * g0, w = wood(x, y), hh = ih(i, j, seed + 63); if (w <= 0 || hh > Math.max(0.025, (w - 0.46) * 8)) return;
        const pine = vn(x / 70, y / 70, seed + 64) > pineT || (sea && (x - C(y)) * sea > half), r = g0 * (0.46 + 0.36 * ih(i, j, seed + 65)) * (pine ? 0.8 : 1);
        if (Math.max(Math.abs(x - C(y)) - half, -15 - y, y - len - 35) < r + 0.6 || inWater(x, y, r)) return;
        list.push([X(x), Y(y), r * S, pine ? 1 : 0, ih(i, j, seed + 66) * 4 | 0, i, j]); occ.add(i * 8192 + j);
      });
      // 코스 가장자리의 가시금작화 덤불: OB 경계를 따라 띄엄띄엄
      for (const s of [-1, 1]) for (let y = Math.max(-15, Math.floor((wy0 - 6) / 5) * 5); y < Math.min(len + 35, wy1 + 6); y += 5) { const j = Math.round(y / 5), hh = ih(j, s, seed + 67); if (hh < (s === sea ? 0.72 : 0.46) || vn(y / 31, s * 2.7, seed + 98) < 0.36) continue; // 군데군데 길게 비고(잡음), 크기와 물러선 거리도 저마다 — 한 줄로 늘어서지 않게
        const q = ih(j, s, seed + 68), o = ih(j, s, seed + 70), r = 1 + q * q * 2.2, yy = y + ih(j, s, seed + 69) * 5, x = C(yy) + s * (half + r + 0.7 + o * o * 5.5); if (inWater(x, yy, r)) continue; list.push([X(x), Y(yy), r * S, 2, hh * 40 % 3 | 0]); }
      if (list.length) {
        list.sort((a, b) => (a[0] - a[1]) - (b[0] - b[1]));
        // 그림자: 숲 속(왼쪽 아래 세 칸이 모두 나무)은 어차피 가려지므로 건너뛴다
        const o = sl * 0.8 * Q; c.fillStyle = rgba(shC, 0.36); c.beginPath(); for (const [x, y, r, , , i, j] of list) if (i == null || !(occ.has((i - 1) * 8192 + j) && occ.has((i - 1) * 8192 + j - 1) && occ.has(i * 8192 + j - 1))) disc(x - r * o, y + r * o, r * 0.96); c.fill();
        const K0 = P.tree(0), KL = mixc(K0[1], K0[2], 0.6), K = [[K0[0], K0[1], KL, K0[3], K0[2]], P.pine(0), [P.sh('#1f4f3a'), P.lit('#3f7f45'), P.lit('#86b850')]], rs = rng(seed + 71), spr = [[], [], []];
        const rmax = [0, 0, 0]; for (const t of list) rmax[t[3]] = Math.max(rmax[t[3]], t[2]);
        for (let k = 0; k < 3; k++) if (rmax[k]) for (let q = 0; q < (k === 2 ? 3 : 4); q++) spr[k].push(crownSprite(rmax[k], res, k === 0 && q === 3 ? [mixc(K0[0], K0[1], 0.25), mixc(K0[1], KL, 0.5), mixc(KL, '#e9ee9a', 0.35), 0, mixc(K0[2], '#f2f5a0', 0.4)] : K[k], k, rs, cvs));
        for (const [x, y, r, k, q] of list) { const sp = spr[k][q % spr[k].length], z = sp.sz * r / sp.R; c.drawImage(sp.cv, x - z / 2, y - z / 2, z, z); }
      }
      // 출발 오두막과 밭 사이의 집들: 붉은 지붕
      const hw = clamp(8 * S, 6, 60), hx2 = X(hutX), hy2 = Y(hutY);
      if (hx2 > -hw * 2 && hx2 < W + hw * 2 && hy2 > -hw * 2 && hy2 < H + hw * 2) roof(hx2, hy2, hw, hw * 0.72, 1);
      for (const [mx, my, hh] of yards) { const u = clamp(9 * S, 4.5, 50); roof(X(mx - 8), Y(my + 3), u * 1.5, u, hh < 0.5); roof(X(mx + 12), Y(my - 6), u, u * 1.3, 1); if (hh > 0.3) roof(X(mx + 6), Y(my + 12), u * 0.8, u * 0.7, 0); }
    }

    { // 양 떼: 숲도 밭도 아닌 풀밭 한 곳에 예닐곱 마리(흰 몸, 짙은 머리, 왼쪽 아래 그림자)
      for (let k = 0; k < 8; k++) { const s = sea ? -sea : k & 1 ? 1 : -1, yy = len * (0.1 + ih(k, 16, seed + 92) * 0.85), xx = C(yy) + s * (half + 34 + ih(k, 17, seed + 92) * 110), w = wood(xx, yy); if (w < 0.2 || w > 0.42 || farm(xx, yy)) continue;
        const r = clamp(S * 1.0, 1.3, 7), fl = []; for (let q = 0, n = 5 + (ih(k, 18, seed + 92) * 4 | 0); q < n; q++) fl.push([X(xx + (ih(q, 1, seed + 93) - 0.5) * 34), Y(yy + (ih(q, 2, seed + 93) - 0.5) * 24), r * (0.8 + ih(q, 3, seed + 93) * 0.4), ih(q, 4, seed + 93) * TAU]);
        c.fillStyle = rgba(shC, 0.38); c.beginPath(); for (const [x, y, q] of fl) ell(x - q * 0.7, y + q * 0.7, q * 1.2, q * 0.8, -0.78); c.fill();
        c.fillStyle = '#fffdf2'; c.beginPath(); for (const [x, y, q, a] of fl) ell(x, y, q * 1.25, q * 0.85, a); c.fill();
        c.fillStyle = '#3a2c2a'; c.beginPath(); for (const [x, y, q, a] of fl) disc(x + Math.cos(a) * q * 1.3, y + Math.sin(a) * q * 1.3, q * 0.42); c.fill(); break; }
      if (sea) { // 갈매기: 물가 위를 나는 작은 흰 새 서너 마리(그림자는 물 위에 멀리 떨어진다)
        const z = clamp(S * 2.2, 2.6, 9), gl = []; for (let q = 0; q < 4; q++) { const yy = len * (0.15 + ih(q, 5, seed + 94) * 0.7); gl.push([X(C(yy) + sea * (shore(yy) - 8 + ih(q, 6, seed + 94) * 46)), Y(yy), z * (0.8 + ih(q, 7, seed + 94) * 0.4)]); }
        for (const [dx2, dy2, col, lw] of [[-z * 1.6, z * 1.6, rgba(shC, 0.3), 1.1], [0, 0, '#ffffff', 1]]) { c.strokeStyle = col; c.lineWidth = Math.max(1, z * 0.22) * lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); for (const [x, y, q] of gl) { c.moveTo(x + dx2 - q, y + dy2 - q * 0.25); c.quadraticCurveTo(x + dx2 - q * 0.4, y + dy2 - q * 0.55, x + dx2, y + dy2); c.quadraticCurveTo(x + dx2 + q * 0.4, y + dy2 - q * 0.55, x + dx2 + q, y + dy2 - q * 0.25); } c.stroke(); }
      }
    }
    /* ---------- ⑥ 대회 날: 티 뒤의 깃발 줄, 그린 뒤의 갤러리 줄과 구경꾼 ---------- */
    if (comp) {
      const cols = ['#ff6b57', '#cdf24a', '#fffdf4'], yb = Y(T.y - 5.5), xa = X(T.x - 9), xb = X(T.x + 9), fz = clamp(S * 1.1, 1.6, 6), n = Math.max(5, Math.round((xb - xa) / (fz * 1.9)));
      c.strokeStyle = 'rgba(255,253,244,.9)'; c.lineWidth = Math.max(0.8, fz * 0.18); c.beginPath(); c.moveTo(xa, yb); c.quadraticCurveTo((xa + xb) / 2, yb + fz, xb, yb); c.stroke();
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = lerp(xa, xb, t), y = yb + fz * 2 * t * (1 - t); c.fillStyle = cols[i % 3]; c.beginPath(); c.moveTo(x - fz * 0.55, y); c.lineTo(x + fz * 0.55, y); c.lineTo(x, y + fz * 1.3); c.fill(); }
      for (const x of [xa, xb]) { c.fillStyle = rgba(shC, 0.4); c.fillRect(x - fz * 1.6, yb + fz * 0.3, fz * 1.6, fz * 0.5); c.fillStyle = '#fffdf4'; c.beginPath(); disc(x, yb, Math.max(1, fz * 0.4)); c.fill(); }
      const rr = gr + 8.5, a0 = 0.12 * Math.PI, a1 = 0.88 * Math.PI, hit = (x, y) => N.bk.some(([bx, by, r]) => Math.hypot(x - bx, y - by) < r + 2) || N.wt.some(([p, q, r2, s2]) => x > p - 2 && x < q + 2 && y > r2 - 2 && y < s2 + 2);
      c.strokeStyle = 'rgba(255,253,244,.8)'; c.lineWidth = Math.max(0.8, S * 0.25); c.setLineDash([Math.max(2, S * 1.5), Math.max(1.5, S * 0.8)]); c.beginPath(); c.arc(gx, gy, rr * S, -a1, -a0); c.stroke(); c.setLineDash([]);
      const pr = clamp(S * 0.55, 1.1, 3.6);
      for (let i = 0, m = 26; i < m; i++) { const a2 = lerp(a0, a1, (i + ih(i, 1, seed + 82)) / m), d = rr + 1.6 + ih(i, 2, seed + 82) * 4.5, wx = pinX + Math.cos(a2) * d, wy = len + Math.sin(a2) * d; if (hit(wx, wy) || ih(i, 3, seed + 82) < 0.25) continue; const x = X(wx), y = Y(wy);
        c.fillStyle = rgba(shC, 0.4); c.beginPath(); ell(x - pr * 0.9, y + pr * 0.9, pr * 1.2, pr * 0.7, -0.78); c.fill(); c.fillStyle = ['#ff6b57', '#fffdf4', '#5aa8e6', '#ffd75a', '#cdf24a'][ih(i, 4, seed + 82) * 5 | 0]; c.beginPath(); disc(x, y, pr); c.fill(); c.fillStyle = '#4a2d22'; c.beginPath(); disc(x + pr * 0.1, y - pr * 0.1, pr * 0.5); c.fill(); }
    }

    /* ---------- ⑦ 마무리: 구름 그림자 → 따뜻한 빛과 차가운 그늘 → 종이 결 → 가장자리 어둡게 ---------- */
    { // 구름 그림자(가장자리가 부드럽다) + 오른쪽 위의 따뜻한 빛과 왼쪽 아래의 차가운 그늘 + 가장자리 어둡게: 1/4 해상도 한 장에 그려 한 번에 얹는다
      const q = 4, lw = Math.ceil(W / q), lh = Math.ceil(H / q), [lc, s] = mk(lw, lh, 1); cvs.push(lc); s.scale(lw / W, lh / H);
      if (!near) { s.fillStyle = rgba(shC, 0.13); s.beginPath(); for (let k = 0; k < 3; k++) { const r = rng(seed + 81 + k), cy = len * (0.1 + 0.4 * k + r() * 0.2), ccx = C(clamp(cy, 0, len)) + (r() - 0.5) * 320, R = 60 + r() * 60; for (let i = 0; i < 6; i++) { const a = r() * TAU, d = R * r() * 0.7, x = X(ccx + Math.cos(a) * d * 1.5), y = Y(cy + Math.sin(a) * d * 0.7), rx = R * S * (0.45 + r() * 0.25); s.moveTo(x + rx, y); s.ellipse(x, y, rx, R * S * (0.3 + r() * 0.15), 0, 0, TAU); } } s.fill(); }
      { // 치는 홀에 눈이 가게: 코스 띠 바깥의 뭍(숲·풀밭·밭·이웃 홀)을 한 톤 가라앉힌다(어둡고 덜 선명하게). 바닷가와 바다는 그대로. 이 층은 4분의 1 해상도라 띠의 가장자리에서 저절로 번진다
        const m = 5, ya = wy0 - 20, yb = wy1 + 20, inY = y => y >= -15 - m && y <= len + 35 + m, a = sea ? ya : Math.max(ya, -15 - m), b = sea ? yb : Math.min(yb, len + 35 + m), d2 = st * 2;
        const eL = y => (sea < 0 ? wx0 - 60 : inY(y) ? C(y) - half - m : C(y) + half - 2), eR = y => (sea > 0 ? wx1 + 60 : inY(y) ? C(y) + half + m : C(y) - half + 2);
        s.fillStyle = `rgba(34,48,58,${far ? 0.25 : S < 1.7 ? 0.2 : 0.14})`; s.beginPath(); s.rect(-8, -8, W + 16, H + 16);
        if (b > a) { s.moveTo(X(eL(a)), Y(a)); for (let y = a + d2; y < b; y += d2) s.lineTo(X(eL(y)), Y(y)); s.lineTo(X(eL(b)), Y(b)); s.lineTo(X(eR(b)), Y(b)); for (let y = b - d2; y > a; y -= d2) s.lineTo(X(eR(y)), Y(y)); s.lineTo(X(eR(a)), Y(a)); s.closePath(); }
        s.fill('evenodd');
      }
      let g = s.createLinearGradient(W, 0, 0, H); g.addColorStop(0, rgba(M.warm, 0.09 + M.wm * 0.4)); g.addColorStop(0.5, rgba(M.warm, M.wm * 0.1)); g.addColorStop(0.5, rgba('#3a3486', M.wm * 0.12)); g.addColorStop(1, rgba('#3a3486', 0.06 + M.wm * 0.45)); s.fillStyle = g; s.fillRect(0, 0, W, H);
      g = s.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.hypot(W, H) * 0.56); g.addColorStop(0, 'rgba(16,24,52,0)'); g.addColorStop(1, 'rgba(16,24,52,.2)'); s.fillStyle = g; s.fillRect(0, 0, W, H);
      c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'low'; c.drawImage(lc, 0, 0, W, H);
    }
    { const k = Math.max(1, Math.round(res / 2)); c.save(); c.setTransform(k, 0, 0, k, 0, 0); c.imageSmoothingEnabled = false; c.fillStyle = c.createPattern(grainTile(), 'repeat'); c.fillRect(0, 0, W * res / k + 1, H * res / k + 1); c.restore(); }
  }
  // 보관: 최근 몇 장만(아이폰 3배 화면에서 한 장이 3MB쯤)
  const mapKeep = [], MAP_KEEP = 4;
  function paintMap(cv, spec) {
    let oc = null; const cvs = [];
    try {
      const h = spec && spec.h, v = spec && spec.view;
      if (!cv || !cv.getContext || !h || !v || !(+h.len > 0) || !(+v.w > 0) || !(+v.h > 0) || !Number.isFinite(+v.x) || !Number.isFinite(+v.y)) return null;
      const r = cv.getBoundingClientRect(), W = r.width, H = r.height; if (!(W >= 2) || !(H >= 2)) return null;
      const dpr = capRatio(W, H, clamp(window.devicePixelRatio || 1, 1, 3)), bw = Math.round(W * dpr), bh = Math.round(H * dpr), vw = { x: +v.x, y: +v.y, w: +v.w, h: +v.h };
      const S = Math.min(W / vw.w, H / vw.h), ox = (W - vw.w * S) / 2, oy = (H - vw.h * S) / 2, out = { scale: S, ox, oy };
      const N = mapHole(h, spec), hi = holeIx(spec.hole), g = spec.gender === 'f' || (spec.gender == null && N.fwd) ? 'f' : 'm';
      const key = [sceneName(), hi, g, spec.comp ? 1 : 0, bw, bh, vw.x, vw.y, vw.w, vw.h, N.len, N.dx, N.w, N.f0, N.gr, N.sea, N.tee.x, N.tee.y, N.fwd ? 1 : 0, N.half, N.bk.join(';'), N.wt.join(';'), N.slope ? N.slope.x + ',' + N.slope.y : ''].join('|');
      const i = mapKeep.findIndex(m => m.key === key); let e = i < 0 ? null : mapKeep.splice(i, 1)[0];
      if (!e) {
        oc = document.createElement('canvas'); oc.width = bw; oc.height = bh; const s = oc.getContext('2d'); if (!s) throw new Error('canvas');
        s.scale(bw / W, bh / H); mapPaint(s, W, H, S, ox, oy, vw, N, hi, g, !!spec.comp, dpr, cvs);
        e = { key, cv: oc }; oc = null;
      }
      mapKeep.unshift(e); while (mapKeep.length > MAP_KEEP) { const old = mapKeep.pop(); old.cv.width = old.cv.height = 0; }
      setBitmap(cv, bw, bh, r);
      const c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.drawImage(e.cv, 0, 0);
      return out;
    } catch (err) { dbg(err); if (oc) oc.width = oc.height = 0; return null; }
    finally { for (const t of cvs) t.width = t.height = 0; } // 그리는 동안만 쓴 작은 캔버스(밑칠·나무 도장)는 바로 돌려준다
  }

  /* ================================================================
     결과·소개 장면(paintScene): 가로로 긴 한 장짜리 그림. 글자는 그리지 않는다(golf.js가 위에 올린다)
     - 배경은 무대와 같은 화가 함수를 그 홀의 풍경(HOLE_SCENE)·분위기(moodFor)·씨앗으로 부른다 → 그 홀의 세계 그대로
     - 구도는 치는 화면과 다르다: 카메라를 낮춰 땅은 화면 아래 4분의 1만 차지하고, 골퍼가 화면 높이의 절반 넘게 서서 머리는 하늘과 구름을 등진다.
       그린은 발밑에 크게 눕고, 깎은 줄무늬는 수평선 위 한 점으로 모인다
     - 골퍼와 소품(우승컵·가방)은 갈색 선의 셀 그림, 배경은 선 없는 붓 그림. 골퍼의 그림자는 그 자세 그대로 땅에 눕는다(해가 낮을수록 길게)
     - kind: holeout 그린 위(tone great 환호 · par 담담 · over 아쉬움) / round 18홀을 마친 노을빛(가까이 선 깃대, 가방을 메고 손 흔드는 골퍼)
       / comp 주말 대회(깃발 줄·풍선·순위판. tone win 우승컵 · even·first 다부진 미소 · lose 머쓱한 웃음) / intro 그 홀의 풍경을 넓게(왼쪽 아래는 글자 자리라 어둡고 차분하게)
     - 같은 kind·홀·성별·tone·크기는 언제나 같은 그림. 최근 두 장은 보관해 두고, 다시 부르면 붙이기만 한다. 그렸으면 true, 못 그렸으면 false(예외는 내지 않는다)
     ================================================================ */
  // 장면에만 쓰는 자세(B와 같은 뼈대): 주먹 불끈 · 담담한 마무리(한 손은 허리에) · 손 흔들기, 그리고 그 변주(펄쩍 · 우승컵 번쩍 · 머쓱하게 뒷머리 · 가방끈을 잡고)
  const SB = {
    pump: { H: [3, -150], NK: [1.5, -136], SL: [18.5, -133], SR: [-16.5, -135], EL: [27, -111], ER: [-33, -121], G: [25, -88], HT: [-28, -146], HL: [12.5, -89], HR: [-11.5, -89], KL: [15, -47], KR: [-15, -47], AL: [19, -5], AR: [-21, -5], CH: [33, -2], smile: 1 },
    nod: { H: [4.5, -148.5], NK: [2, -135], SL: [19, -132], SR: [-16, -133], EL: [26, -110], ER: [-28, -112], G: [23, -88], HT: [-18, -93], HL: [13, -88.5], HR: [-11, -88], KL: [15.5, -47], KR: [-13.5, -46], AL: [18, -5], AR: [-18, -5], CH: [31, -2], smile: 0.45 },
    wave: { H: [2, -150], NK: [1, -136], SL: [18, -134], SR: [-17, -134], EL: [25, -111], ER: [-33, -150], G: [21, -90], HT: [-38, -180], HL: [12, -89], HR: [-12, -89], KL: [15, -47], KR: [-12, -46], AL: [17, -5], AR: [-14, -8], CH: [30, -3], smile: 1 }
  };
  SB.leap = Object.assign({}, B.cheer, { HL: [12, -91], HR: [-12, -91], KL: [25, -63], KR: [-15, -50], AL: [10, -33], AR: [-27, -13] }); // 펄쩍: 한쪽 무릎은 접어 올리고 다른 다리는 뒤로 끌린다
  SB.hoist = Object.assign({}, B.cheer, { EL: [29, -163], ER: [-29, -163], G: [12, -190], HT: [-12, -190] });
  SB.oops = Object.assign({}, SB.nod, { ER: [-32, -142], HT: [-13, -160], smile: 1 });
  SB.hold = Object.assign({}, SB.nod, { ER: [-22, -108], HT: [3, -119], smile: 0.4 });
  // 셀 채색 한 조각(아이콘·소품): 그늘 색으로 칠하고, 빛 쪽으로 (dx, dy) 옮긴 같은 모양을 바탕색으로 덮으면 반대쪽 가장자리에 그늘이 남는다 → 덧칠(more) → 갈색 선
  function celp(c, P, base, dark, dx, dy, more) {
    c.save(); c.clip(P); c.fillStyle = dark; c.fill(P); c.translate(dx, dy); c.fillStyle = base; c.fill(P); c.translate(-dx, -dy); if (more) more(); c.restore(); c.stroke(P);
  }
  // 펄럭이는 깃발 천: 깃대 꼭대기 (x, yt)에서 dir 쪽으로. 접힌 면마다 밝고 어둡게. lw가 있으면 갈색 선(아이콘)
  function drawFlag(c, x, yt, fw, fh, dir, ph, lw) {
    const n = 7, top = [], btm = [], P = new Path2D();
    for (let i = 0; i <= n; i++) { const t = i / n, a = yt + Math.sin(ph - t * 5.4) * fh * 0.22 * (0.15 + t) + t * fh * 0.08, X = x + dir * fw * (t - 0.03 * Math.sin(t * 9 + ph) * t); top.push([X, a]); btm.push([X + dir * fw * 0.03 * t, a + fh * (1 - 0.14 * t)]); }
    top.forEach((p, i) => i ? P.lineTo(p[0], p[1]) : P.moveTo(p[0], p[1])); for (let i = n; i >= 0; i--) P.lineTo(btm[i][0], btm[i][1]); P.closePath();
    c.fillStyle = '#ff6b57'; c.fill(P);
    for (let i = 1; i <= n; i++) { c.fillStyle = top[i][1] > top[i - 1][1] + 0.02 * fh ? 'rgba(150,24,44,.3)' : 'rgba(255,236,190,.22)'; c.beginPath(); c.moveTo(top[i - 1][0], top[i - 1][1]); c.lineTo(top[i][0], top[i][1]); c.lineTo(btm[i][0], btm[i][1]); c.lineTo(btm[i - 1][0], btm[i - 1][1]); c.fill(); }
    if (lw) { c.lineWidth = lw; c.strokeStyle = INK; c.stroke(P); }
  }
  // 우승컵(64칸 안의 그림): 금빛 잔·손잡이·받침. 아이콘과 대회 우승 장면이 함께 쓴다
  function trophy(c, lw) {
    const G0 = '#ffd24a', G1 = '#e09a22', P = new Path2D(), Q = new Path2D(), R = new Path2D();
    c.lineJoin = c.lineCap = 'round'; c.strokeStyle = INK;
    for (const col of [INK, G1]) { c.strokeStyle = col; c.lineWidth = col === INK ? 3.6 + lw * 2 : 3.6; c.beginPath(); for (const s of [-1, 1]) { c.moveTo(32 + s * 15, 15); c.bezierCurveTo(32 + s * 28, 13, 32 + s * 27, 30, 32 + s * 11, 31); } c.stroke(); } // 손잡이
    c.strokeStyle = INK; c.lineWidth = lw;
    R.roundRect(18, 50, 28, 7.5, 1.6); celp(c, R, '#7a5240', '#55372c', 5, -1);
    Q.moveTo(29.5, 36); Q.lineTo(34.5, 36); Q.lineTo(35, 45); Q.lineTo(41.5, 50); Q.lineTo(22.5, 50); Q.lineTo(29, 45); Q.closePath(); celp(c, Q, G0, G1, 3.4, 0);
    P.moveTo(14.5, 10.5); P.lineTo(49.5, 10.5); P.bezierCurveTo(49.5, 27, 42, 37, 32, 38); P.bezierCurveTo(22, 37, 14.5, 27, 14.5, 10.5); P.closePath();
    celp(c, P, G0, G1, 6, -1, () => {
      c.fillStyle = '#fff6c0'; c.beginPath(); c.ellipse(43, 19, 2.1, 6.5, 0.22, 0, TAU); c.fill();
      c.fillStyle = '#c47f1c'; c.beginPath(); c.ellipse(32, 10.5, 17, 2.7, 0, 0, TAU); c.fill(); // 잔의 입
      c.fillStyle = '#fff3a8'; c.beginPath(); star(c, 30.5, 24, 6.2); c.fill();
    });
  }
  // 깃발 줄: (x0, y0) ~ (x1, y1)에 처진 줄과 삼각 깃발 n개. sag = 처진 깊이, s = 깃발 크기
  function bunting(c, x0, y0, x1, y1, sag, n, s) {
    const at = t => [lerp(x0, x1, t), lerp(y0, y1, t) + sag * 4 * t * (1 - t)], cols = ['#ff6b57', '#cdf24a', '#fffdf4', '#8fd0ff'];
    c.strokeStyle = 'rgba(255,253,244,.95)'; c.lineWidth = Math.max(0.6, s * 0.12); c.beginPath(); for (let i = 0; i <= 24; i++) { const p = at(i / 24); i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); } c.stroke();
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, [x, y] = at(t), q = at(t + 0.01); c.save(); c.translate(x, y); c.rotate(Math.atan2(q[1] - y, q[0] - x) + Math.sin(i * 2.4) * 0.12);
      c.fillStyle = cols[i % 4]; c.beginPath(); c.moveTo(-s * 0.5, 0); c.lineTo(s * 0.5, 0); c.lineTo(s * 0.06, s * 1.3); c.fill();
      c.fillStyle = 'rgba(60,50,110,.2)'; c.beginPath(); c.moveTo(-s * 0.5, 0); c.lineTo(-s * 0.14, 0); c.lineTo(s * 0.06, s * 1.3); c.fill(); c.restore();
    }
  }
  // 장면의 땅: 러프 바탕 → 먼 가장자리 한쪽의 벙커 → 프린지 → 발밑에 크게 누운 그린. hs = 큰 나무·등대가 선 쪽(-1 왼쪽, 1 오른쪽)
  function sceneGreen(c, W, H, L, P, rnd, hs) {
    const u = L.u, gb = L.gb, bd = H - gb, PG = P.ground, cx = W * (0.5 - hs * 0.07), cy = H + bd * 0.1, rx = W * 0.84, ry = bd * 0.98;
    const el = (x, y, a, b, r) => { c.beginPath(); c.ellipse(x, y, a, b, r || 0, 0, TAU); c.fill(); };
    paintTurf(c, W, H, L, P, 'rough', rnd);
    const bx = W * (0.5 - hs * 0.37), by = gb + bd * 0.15, brx = W * 0.16, bry = bd * 0.1; // 벙커: 먼 턱의 그늘 → 모래 → 햇빛 닿은 앞쪽
    c.fillStyle = P.nearLo; el(bx, by - bry * 0.3, brx * 1.03, bry * 1.05, -0.03); c.fillStyle = PG.bunker[1]; el(bx, by, brx, bry, -0.03); c.fillStyle = PG.bunker[0]; el(bx + brx * 0.04, by + bry * 0.3, brx * 0.9, bry * 0.64, -0.03);
    c.fillStyle = mixc(PG.fairway[0], PG.green[1], 0.4); el(cx, cy, rx + 6 * u, ry + 3.4 * u); // 프린지
    const gg = c.createLinearGradient(0, 0, W, 0); gg.addColorStop(0, mixc(PG.green[0], PG.green[1], 0.62)); gg.addColorStop(0.62, PG.green[0]); gg.addColorStop(1, mixc(PG.green[0], '#fbffd0', 0.3));
    c.fillStyle = gg; el(cx, cy, rx, ry);
    c.save(); c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, TAU); c.clip();
    const vx = W * (0.5 + hs * 0.16), vy = L.hy, st = W * 0.085; // 깎은 줄무늬: 수평선 위 한 점에서 퍼지는 부챗살
    c.fillStyle = 'rgba(250,255,204,.13)'; c.beginPath(); for (let i = -22; i < 22; i += 2) { c.moveTo(vx, vy); c.lineTo(vx + i * st * 1.6, vy + (H - vy) * 1.6); c.lineTo(vx + (i + 1) * st * 1.6, vy + (H - vy) * 1.6); } c.fill();
    c.fillStyle = rgba(P.nearLo, 0.2); el(W * (0.5 - hs * 0.3), H * 1.02, W * 0.42, bd * 0.4); c.fillStyle = 'rgba(255,255,214,.1)'; el(W * (0.5 + hs * 0.28), gb + bd * 0.42, W * 0.3, bd * 0.16); // 구름 그늘과 햇빛 든 자리
    c.translate(0, gb); paintGrass(c, W, bd, u, 'green', rnd); c.restore();
    c.strokeStyle = rgba(P.nearHi, 0.55); c.lineWidth = 1.1 * u; c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, Math.PI, TAU); c.stroke(); // 먼 가장자리의 밝은 테
  }
  // 깃대: 긴 그림자 → 홀컵과 그 안의 공 → 대 → 깃발. (x, y) = 홀컵, ph = 높이, kx·ky = 그림자가 눕는 방향, wv = 깃발 물결의 자리
  function scenePin(c, x, y, ph, P, kx, ky, wv, ball) { // ball = 1: 공이 홀컵을 살짝 지나쳐 멈춰 있다(아쉬운 장면)
    const lw = Math.max(1.3, ph * 0.017), fw = ph * 0.25, fh = ph * 0.165, rx = Math.max(3, ph * 0.042), ry = rx * 0.36, tx = x - ph * kx, ty = y + ph * ky;
    c.strokeStyle = c.fillStyle = P.shadow; c.lineWidth = lw * 1.3; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.lineTo(tx, ty); c.stroke();
    c.beginPath(); c.moveTo(tx, ty); c.lineTo(lerp(tx, x, 0.17), lerp(ty, y, 0.17)); c.lineTo(lerp(tx, x, 0.1) - fw * 0.9, lerp(ty, y, 0.1) + fw * 0.1); c.lineTo(tx - fw * 0.8, ty + fw * 0.03); c.fill(); // 깃발의 그림자
    c.fillStyle = '#14241c'; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill();
    if (ball) { const bx = x + rx * 2.9, by = y + ry * 1.5, br = rx * 0.46; c.fillStyle = P.shadow; c.beginPath(); c.ellipse(bx - br * 1.5 * kx, by + br * 0.75, br * 1.7 * kx, br * 0.42, 0, 0, TAU); c.fill(); c.fillStyle = '#d3d9ea'; c.beginPath(); c.arc(bx, by, br, 0, TAU); c.fill(); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(bx + br * 0.14, by - br * 0.14, br * 0.8, 0, TAU); c.fill(); }
    else { c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x + rx * 0.34, y + ry * 0.75, rx * 0.4, Math.PI, TAU); c.fill(); } // 홀컵에 떨어진 공
    c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 0.9; c.beginPath(); c.ellipse(x, y, rx, ry, 0, Math.PI, TAU); c.stroke();
    c.lineCap = 'butt'; c.strokeStyle = '#fdfaf0'; c.lineWidth = lw; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - ph); c.stroke();
    c.strokeStyle = 'rgba(104,112,160,.55)'; c.lineWidth = lw * 0.4; c.beginPath(); c.moveTo(x - lw * 0.3, y); c.lineTo(x - lw * 0.3, y - ph); c.stroke();
    drawFlag(c, x, y - ph + 1, fw, fh, -1, wv, 0);
    c.fillStyle = '#ffd98a'; c.beginPath(); c.arc(x, y - ph, lw * 0.95, 0, TAU); c.fill();
  }
  // 장면의 골퍼: 따로 그려 두었다가 ① 한 색으로 물들여 땅에 눕힌 그림자 ② 본 그림 차례로 얹는다. back·front = 골퍼 뒤·앞에 그리는 소품(골퍼 단위 좌표)
  function sceneGolfer(c, p, x, y, sc, g, fx, res, cvs, shc, kx, ky, back, front) {
    const q = v => Math.ceil(v * res) / res, bw = q(236 * sc), bh = q(262 * sc), ox = q(112 * sc), oy = q(250 * sc), [gc, gs] = mk(bw, bh, res), [hc, hs] = mk(bw, bh, res), lw = clamp(1.2 / sc, 1.15, 2.3);
    cvs.push(gc, hc); x = Math.round(x * res) / res; y = Math.round(y * res) / res;
    const prop = fn => { if (fn) { gs.save(); gs.translate(ox, oy); gs.scale(sc, sc); gs.lineJoin = gs.lineCap = 'round'; gs.strokeStyle = INK; gs.lineWidth = lw; fn(gs, lw); gs.restore(); } };
    prop(back); drawGolfer(gs, p, 'putter', ox, oy, sc, g, fx); prop(front);
    hs.setTransform(1, 0, 0, 1, 0, 0); hs.drawImage(gc, 0, 0); hs.globalCompositeOperation = 'source-in'; hs.fillStyle = shc; hs.fillRect(0, 0, hc.width, hc.height);
    c.save(); c.transform(1, 0, kx, -ky, x, y); c.globalAlpha = 0.3; c.drawImage(hc, -ox, -oy, bw, bh); c.restore();
    c.drawImage(gc, x - ox, y - oy, bw, bh);
  }
  const sceneKeep = [];
  function scenePaint(c, W, H, kind, tone, g, hi, comp, mn, res, cvs, hd) {
    const intro = kind === 'intro', round = kind === 'round', A = Object.assign(sceneOpt(hi), { sw: W, comp }), hs = heroSide(hi); // hs = 가까이 선 큰 것(나무·등대)이 놓이는 쪽
    const big = tone === 'great' || tone === 'win', M0 = moodFor(mn), seed = (hi < 0 ? 40 : hi) * 7919 + (comp ? 4001 : 17), rnd = rng(seed + 31 + kind.length * 7 + tone.length);
    // 해는 큰 나무·등대의 반대쪽 위에. 대회 날은 하늘·바다 색을 조금 더 짙게, 18홀을 잘 마친 날은 빛을 더 환하게(아쉬운 날은 차분하게)
    const M = Object.assign({}, M0, { sun: [hs > 0 ? 0.66 : M0.sun[0], M0.sun[1]] }, comp ? { sky: M0.sky.map((v, i) => (i < 3 ? satc(v, 0.22) : v)), sea: M0.sea.map(v => satc(v, 0.16)) } : null,
      round && big ? { glow: M0.glow * 1.15, rays: 1 } : round && tone === 'over' ? { glow: M0.glow * 0.8, sat: (M0.sat || 0) - 0.1 } : null);
    // 세로 배치: 땅의 먼 끝(gb)은 화면 높이의 76%(홀 소개는 60%: 땅을 더 넓게 내려다본다), 풍경의 크기는 u
    // 홀 결과의 카메라는 홀에 따라 바뀐다(늘 같은 전신 그림이 아니게): cam 1 = 버디 이상의 짝수 번째 홀은 허리 위로 바짝 당긴 그림(얼굴이 두 배로 크다), cam 2 = 보기 이상의 홀수 번째 홀은 멀찍이 물러난 그림(작은 골퍼, 긴 그림자, 홀컵을 지나친 공)
    const cam = kind === 'holeout' && hi >= 0 ? (tone === 'great' && hi % 2 === 0 ? 1 : tone === 'over' && hi % 2 === 1 ? 2 : 0) : 0;
    const u = H / (intro ? 184 : 205), gx0 = W * (0.5 + (intro ? 0 : kind === 'holeout' ? -hs * 0.05 : hs * 0.03)), gx = cam === 1 ? W * (0.5 + hs * 0.1) : gx0;
    const { L, P } = paintStill(c, W, H, H * (intro ? 0.6 : 0.76) + 26 * u, M, seed, { A, Hv: 211 * u, comp, hero: clamp(gx0 / W - hs * 0.1, 0.12, 0.88), cl: { res: Math.min(res, 2), sunX: M.sun[0] * W } });
    const gb = L.gb, bd = H - gb, hero = paintHero(A.type, u, P, M, rng(seed + 8), W, Math.min(res, 2), cvs), kx = (0.5 + M.wm * 2.6) * (cam === 2 ? 1.5 : 1), ky = 0.17 - M.wm * 0.1, shc = P.sh('#17344a');
    c.drawImage(hero.cv, intro && hs < 0 && A.type !== 'dunes' ? W - hero.w * 0.6 : hero.x, gb + 5 * u - hero.dy, hero.w, hero.h); // 홀 소개는 큰 나무를 오른쪽 가장자리로(왼쪽 아래는 글자 자리). 모래 둔덕은 왼쪽 끝이 화면 밖으로 이어지는 모양이라 제자리에
    const look = lookFor(g, M), fx = { look }, sx = M.sun[0] * W, sy = M.sun[1] * H, bl = c.createRadialGradient(sx, sy, 0, sx, sy, W * 0.6);
    bl.addColorStop(0, rgba(M.sunC, 0.16 + 0.3 * M.wm)); bl.addColorStop(1, rgba(M.warm, 0)); c.fillStyle = bl; c.fillRect(0, 0, W, H); // 해 주변의 따뜻한 번짐(배경 위에만)
    const stars = list => { c.lineWidth = 0.7; c.strokeStyle = 'rgba(74,45,34,.5)'; for (const [x, y, r, col] of list) { c.fillStyle = col || '#ffffff'; c.beginPath(); star(c, x, y, r); c.fill(); c.stroke(); } };
    const streaks = (x, y, R) => { // 셀풍 빛줄기: 골퍼 뒤에서 위로 퍼지는 가는 쐐기
      for (let i = 0; i < 9; i++) {
        const a = -Math.PI * (0.05 + 0.9 * (i + rnd() * 0.7) / 9), w = 0.018 + rnd() * 0.04, r0 = R * (0.3 + rnd() * 0.12), r1 = R * (0.85 + rnd() * 0.5), lg = c.createLinearGradient(x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a) * r1, y + Math.sin(a) * r1);
        lg.addColorStop(0, 'rgba(255,255,236,0)'); lg.addColorStop(0.22, 'rgba(255,255,236,.5)'); lg.addColorStop(1, 'rgba(255,255,236,0)');
        c.fillStyle = lg; c.beginPath(); c.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); c.lineTo(x + Math.cos(a - w) * r1, y + Math.sin(a - w) * r1); c.lineTo(x + Math.cos(a + w) * r1, y + Math.sin(a + w) * r1); c.fill();
      }
    };
    const flecks = (n, cols, top, bot) => { for (let i = 0; i < n; i++) { const s = (1.1 + rnd() * 2.2) * u; c.save(); c.translate(rnd() * W, H * lerp(top, bot, rnd())); c.rotate(rnd() * TAU); c.globalAlpha = 0.5 + rnd() * 0.5; c.fillStyle = cols[rnd() * cols.length | 0]; c.beginPath(); c.ellipse(0, 0, s, s * (0.35 + rnd() * 0.3), 0, 0, TAU); c.fill(); c.restore(); } }; // 꽃잎·색종이
    if (intro) { // 티에서 바라본 그 홀(골퍼는 작게). 앞 풍경은 홀마다 다르다(hd — golf.js가 넘긴 홀 정보에서):
      // 파 3은 페어웨이 없이 가깝고 큰 그린(물을 넘기는 홀은 앞에 연못)과 발밑의 티 마커, 파 4는 한 번 굽은 페어웨이, 파 5는 멀리 작은 그린까지 두 번 굽은 페어웨이와 옆 벙커.
      // 굽는 쪽은 핀이 치우친 쪽, 그린 둘레 벙커는 그 홀의 벙커가 놓인 쪽, 물은 물이 있는 쪽. 왼쪽 아래(글자 자리)는 늘 비워 둔다
      paintTurf(c, W, H, L, P, 'rough', rnd);
      const sc = H * 0.2 / 182, Pg = posesFor('driver', g), par = hd.par, lr = hd.lr, el = (x, y, a, b) => { c.beginPath(); c.ellipse(x, y, a, b, 0, 0, TAU); c.fill(); };
      const pond = (x, y, rx, ry) => { // 연못: 먼 둑의 그늘 → 하늘빛 물 → 구름 비침·잔물결 → 가까운 물가의 밝은 테와 갈대
        c.fillStyle = P.nearLo; el(x, y - ry * 0.2, rx * 1.03, ry * 1.08);
        const wg = c.createLinearGradient(0, y - ry, 0, y + ry); wg.addColorStop(0, mixc(M.sky[2], M.sea[2], 0.5)); wg.addColorStop(1, mixc(M.sky[1], M.sea[0], 0.55)); c.fillStyle = wg; el(x, y, rx, ry);
        c.fillStyle = 'rgba(255,255,255,.24)'; el(x - rx * 0.28, y - ry * 0.18, rx * 0.34, ry * 0.24); el(x + rx * 0.3, y + ry * 0.3, rx * 0.22, ry * 0.16);
        c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = Math.max(0.8, 0.7 * u); c.lineCap = 'round'; c.beginPath(); for (const [fx2, fy2, l] of [[-0.5, 0.35, 0.16], [0.15, -0.3, 0.2], [0.45, 0.1, 0.12]]) { c.moveTo(x + rx * (fx2 - l), y + ry * fy2); c.lineTo(x + rx * (fx2 + l), y + ry * fy2); } c.stroke();
        c.strokeStyle = rgba(P.nearHi, 0.7); c.lineWidth = Math.max(0.9, u); c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0.12 * Math.PI, 0.88 * Math.PI); c.stroke();
        c.strokeStyle = rgba(mixc(P.nearHi, '#e8f0a0', 0.4), 0.9); c.lineWidth = Math.max(0.8, 0.8 * u); c.beginPath(); for (let i = 0; i < 9; i++) { const sd = i < 5 ? -1 : 1, rx2 = x + sd * rx * (0.74 + 0.05 * (i % 5)) , ry2 = y + ry * (0.7 - 0.12 * (i % 3)), l = (3.5 + (i * 7 % 4)) * u; c.moveTo(rx2, ry2); c.lineTo(rx2 + sd * l * 0.2 + l * 0.15, ry2 - l); } c.stroke();
      };
      let ax, ay;
      if (par === 3) {
        const gxx = W * (0.57 + 0.03 * lr), gy = gb + bd * 0.31, gry = Math.max(3, bd * 0.105);
        ax = W * 0.77; ay = gb + bd * 0.87;
        c.fillStyle = rgba(P.ground.fairway[0], 0.5); c.beginPath(); c.moveTo(ax - 9 * u, ay); c.quadraticCurveTo(lerp(ax, gxx, 0.5) + lr * W * 0.05, lerp(ay, gy, 0.55), gxx + gry * 0.6, gy + gry); c.lineTo(gxx - gry * 0.4, gy + gry); c.quadraticCurveTo(lerp(ax, gxx, 0.5) + lr * W * 0.05 - 9 * u, lerp(ay, gy, 0.5), ax - 26 * u, ay); c.fill(); // 그린까지 깎아 놓은 걸음 길
        farGreen(c, W, H, u, P, rnd, gxx, gy, gry, ax, W * 0.05, H * 0.25, { nrib: 1, bk: hd.bk });
        if (hd.pond) pond(W * (0.6 + 0.02 * lr), gb + bd * 0.6, W * 0.19, bd * 0.1);
        c.fillStyle = P.nearLo; el(ax - 5 * u, ay + 2.4 * u, 43 * u, 8 * u); c.fillStyle = P.ground.tee ? P.ground.tee[0] : P.ground.fairway[0]; el(ax - 4 * u, ay + 1.2 * u, 42 * u, 7.6 * u); // 티잉 구역
        for (const s of [-1, 1]) { const mx = ax - 4 * u + s * 30 * u, my = ay + 1.5 * u + s * 1.5 * u, r = 2.5 * u; c.fillStyle = P.shadow; el(mx - r * kx * 1.6, my + r * 0.5, r * 1.5 * kx, r * 0.45); c.fillStyle = g === 'f' ? '#c2463f' : '#c3cae6'; el(mx, my - r * 0.6, r, r); c.fillStyle = g === 'f' ? '#ff6b57' : '#ffffff'; el(mx + r * 0.15, my - r * 0.75, r * 0.78, r * 0.78); } // 티 마커 둘
      } else {
        const five = par >= 5, gxx = W * (0.6 + 0.035 * lr), gy = gb + bd * (five ? 0.105 : 0.17), gry = Math.max(five ? 2 : 2.5, bd * (five ? 0.058 : 0.085)), o = hd.raw ? { bend: five ? lr * 0.9 : lr, s2: five, bk: hd.bk, fb: hd.fb } : {};
        const fw = farGreen(c, W, H, u, P, rnd, gxx, gy, gry, W * 0.73, W * 0.22, H * (five ? 0.155 : 0.2), o);
        if (hd.pond) { const [x, y, w] = fw(hd.pond > 1 ? 0.86 : 0.6); hd.pond > 1 ? pond(x + w * 0.2, y + w * 0.06, w * 2.3, Math.max(2.5 * u, w * 0.4)) : pond(x + hd.pond * w * 1.75, y - w * 0.04, w * 0.95, Math.max(2.5 * u, w * 0.2)); }
        [ax, ay] = fw(0.13);
      }
      if (M.wm > 0.05) { const wg = c.createLinearGradient(W, gb, 0, H); wg.addColorStop(0, rgba(M.warm, M.wm * 0.8)); wg.addColorStop(1, rgba(M.warm, M.wm * 0.32)); c.fillStyle = wg; c.fillRect(0, gb - u, W, H - gb + u); } // 금빛·노을 홀은 앞의 풀밭에도 따뜻한 빛을 얹는다(하늘만 물들지 않게)
      c.fillStyle = P.shadow; c.beginPath(); c.ellipse(ax - 60 * sc * kx, ay + 2 * sc, 78 * sc * kx, 5 * sc, 0, 0, TAU); c.fill();
      drawGolfer(c, Pg.addr, 'driver', ax, ay, sc, g, fx);
    } else {
      sceneGreen(c, W, H, L, P, rnd, hs);
      const sc = H * (round ? 0.52 : cam === 1 ? 1.16 : cam === 2 ? 0.47 : 0.58) / 168, fy = cam === 1 ? H + 82 * sc : gb + bd * (round ? 0.42 : cam === 2 ? 0.5 : 0.56), SP = posesFor('putter', g, SB), wv = seed % 7;
      let p, back = null, front = null;
      if (kind === 'comp') {
        // 순위판(글자 없이 칸과 줄만) → 풍선 → 머리 위를 가로지르는 깃발 줄
        const bx = W * (0.5 - hs * 0.31), bw = W * 0.2, bh = H * 0.25, by = gb + bd * 0.04 - H * 0.07, r = H * 0.036;
        c.fillStyle = P.shadow; c.beginPath(); c.ellipse(bx - bw * 0.5 * kx, gb + bd * 0.07, bw * 0.75, bd * 0.035, 0, 0, TAU); c.fill();
        c.fillStyle = '#5a4a56'; c.fillRect(bx - bw * 0.4, by - 1, bw * 0.055, H * 0.075); c.fillRect(bx + bw * 0.345, by - 1, bw * 0.055, H * 0.075);
        c.fillStyle = '#2f3a66'; c.beginPath(); c.roundRect(bx - bw / 2, by - bh, bw, bh, 2 * u); c.fill();
        c.fillStyle = P.lit('#fffdf4'); c.fillRect(bx - bw * 0.46, by - bh * 0.76, bw * 0.92, bh * 0.7); c.fillStyle = '#ff6b57'; c.fillRect(bx - bw * 0.46, by - bh * 0.94, bw * 0.92, bh * 0.14);
        for (let i = 0; i < 4; i++) { const y = by - bh * (0.66 - i * 0.16); c.fillStyle = i ? 'rgba(58,68,104,.5)' : LIME; c.fillRect(bx - bw * 0.4, y, bw * (0.46 - (i * 5 % 3) * 0.06), bh * 0.07); c.fillStyle = ['#ff6b57', '#3a4468', '#3a4468', '#8fd0ff'][i]; c.fillRect(bx + bw * 0.24, y, bw * 0.14, bh * 0.07); }
        c.fillStyle = 'rgba(60,50,110,.2)'; c.fillRect(bx - bw / 2, by - bh, bw * 0.24, bh);
        for (const [dx, dy, k, col] of [[-0.9, -0.3, 0.86, '#ffd166'], [0.85, -0.75, 0.9, LIME], [0, 0, 1, '#ff6b57']]) { // 풍선 셋
          const x = bx + hs * bw * 0.5 + dx * r * 1.1 + hs * r, y = by - bh - r * 3.6 + dy * r * 1.3;
          c.strokeStyle = 'rgba(255,253,244,.8)'; c.lineWidth = 0.5 * u; c.beginPath(); c.moveTo(x, y + r * k * 1.2); c.quadraticCurveTo(x - dx * r * 0.5, y + r * 2.6, bx + hs * bw * 0.48, by - bh); c.stroke();
          c.fillStyle = col; c.beginPath(); c.ellipse(x, y, r * k, r * k * 1.2, dx * 0.16, 0, TAU); c.fill(); c.beginPath(); c.moveTo(x, y + r * k * 1.1); c.lineTo(x - r * 0.22, y + r * k * 1.45); c.lineTo(x + r * 0.22, y + r * k * 1.45); c.fill();
          c.fillStyle = 'rgba(60,50,110,.2)'; c.beginPath(); c.ellipse(x - r * k * 0.3, y + r * k * 0.2, r * k * 0.68, r * k * 0.96, 0.3, 1.2, 4.2); c.fill(); c.fillStyle = 'rgba(255,255,255,.6)'; c.beginPath(); c.ellipse(x + r * k * 0.36, y - r * k * 0.5, r * k * 0.18, r * k * 0.32, 0.5, 0, TAU); c.fill();
        }
        bunting(c, -W * 0.03, H * 0.05, W * 1.03, H * 0.01, H * 0.13, 17, H * 0.055);
        if (tone === 'win') { p = SP.hoist; fx.noClub = 1; back = (s, lw) => { s.translate((p.G[0] + p.HT[0]) / 2 - 28.8, p.G[1] - 45); s.scale(0.9, 0.9); trophy(s, lw / 0.9); }; }
        else if (tone === 'lose') { p = SP.oops; fx.wry = 1; }
        else { p = norm(SP.pump); p.smile = 0.45; fx.effort = 0.55; }
      } else if (round) {
        scenePin(c, W * (0.5 - hs * 0.27), gb + bd * 0.86, H * 0.84, P, kx, ky, wv);
        p = norm(tone === 'over' ? SP.hold : SP.wave); if (tone === 'par') p.smile = 0.45; if (tone === 'over') p.turn = hs > 0 ? 0 : 0.5;
        // 등에 멘 가방: 왼 어깨 위로 솟은 입구와 클럽(덮개 씌운 우드 하나, 아이언 둘), 반대쪽 허리 아래로 내려온 밑동. 가슴을 가로지르는 끈은 골퍼 위에
        const T = add(p.SL, [17, -27]), Bm = add(p.HR, [-9, 13]), d = [(T[0] - Bm[0]) / 102, (T[1] - Bm[1]) / 102], n = [-d[1], d[0]];
        back = (s, lw) => {
          for (const [o, l, r, col] of [[-5.5, 12, 2.5, '#eef1f7'], [5.5, 8, 2.5, '#d5dae6'], [0, 19, 5.4, LIME]]) { const a = add(T, n, o), b = add(a, d, l); tube(s, [a, b], [0.9, 0.9], '#9aa3bd', lw); tube(s, [b, add(b, [r * 0.8, -r * 0.3])], [r, r * 0.86], col, lw); }
          tube(s, [T, Bm], [10, 9.5], look.bot[0], lw); tube(s, [add(T, n, 4.5), add(Bm, n, 4.5)], [5, 4.6], look.bot[1], 0); tube(s, [add(T, d, -7), add(T, d, -12)], [10, 10], LIME, 0, 0); tube(s, [add(T, d, 1), add(T, d, -2.2)], [10.9, 10.9], look.white[0], lw, 0);
        };
        front = s => { const a = add(p.SL, [-2.5, -6]), b = add(p.HR, [-3.5, -13]); s.strokeStyle = INK2; s.lineWidth = 3.6; s.lineCap = 'butt'; s.beginPath(); s.moveTo(a[0], a[1]); if (tone === 'over') { s.lineTo(p.HT[0] + 3.4, p.HT[1] - 4.6); s.moveTo(p.HT[0] - 3.6, p.HT[1] + 4.4); } s.lineTo(b[0], b[1]); s.stroke(); };
      } else {
        scenePin(c, W * (0.5 - hs * (cam === 2 ? 0.25 : 0.3)), gb + bd * (cam === 2 ? 0.62 : 0.46), H * (cam === 2 ? 0.6 : 0.72), P, kx, ky, wv, cam === 2);
        p = norm(tone === 'great' ? (cam === 1 ? SP.pump : SP.leap) : tone === 'over' ? SP.sad : SP.nod); if (tone === 'par' && hs < 0) p.turn = 0.3;
        if (p.AL[1] < -15) { fx.hem = -3; fx.pony = [[-9, -4], [-18, -1], [-24, 8]].map(v => add(ponyAnchor(p, headTilt(p)), v)); } // 뛰어오르면 포니테일과 옷자락이 따라 뜬다
      }
      const hx = gx + p.H[0] * sc, hy = fy + p.H[1] * sc, k = sc / 0.6;
      if (big) { const rg = c.createRadialGradient(gx, fy - 110 * sc, 0, gx, fy - 110 * sc, H * 0.62); rg.addColorStop(0, 'rgba(255,255,230,.42)'); rg.addColorStop(1, 'rgba(255,255,230,0)'); c.fillStyle = rg; c.fillRect(0, 0, W, H); streaks(gx, fy - 100 * sc, H * 0.75); }
      sceneGolfer(c, p, gx, fy, sc, g, fx, res, cvs, shc, kx, ky, back, front);
      if (big) { stars([[hx - 52 * sc, hy - 20 * sc, 7 * k], [hx + 58 * sc, hy - 34 * sc, 5.4 * k, '#f1ffae'], [hx - 70 * sc, hy + 44 * sc, 4 * k, '#f1ffae'], [hx + 66 * sc, hy + 30 * sc, 3.4 * k], [hx + 18 * sc, hy - 70 * sc, 3 * k]]); flecks(round || comp ? 46 : 14, round ? ['#ffd9e2', '#fff3f6', '#ffb7c8', '#fff0b8'] : ['#cdf24a', '#ff8a78', '#8fd0ff', '#ffd59a', '#ffffff'], 0.02, round || comp ? 0.9 : 0.5); }
      else if (tone === 'first') stars([[hx - 46 * sc, hy - 26 * sc, 4.6 * k], [hx + 50 * sc, hy - 8 * sc, 3.4 * k, '#f1ffae']]);
      else if (tone === 'over' && !round) droop(c, hx, hy, sc);
    }
    // 마감: 가장자리를 차갑게 어둡게(종이 결은 화가 함수들이 이미 얹었다). 홀 소개는 왼쪽 아래(글자 자리)를 더 어둡고 차분하게
    const vg = c.createRadialGradient(W * 0.55, H * 0.42, H * 0.5, W * 0.5, H * 0.5, W * 0.76); vg.addColorStop(0, 'rgba(22,28,70,0)'); vg.addColorStop(1, 'rgba(22,28,70,.2)'); c.fillStyle = vg; c.fillRect(0, 0, W, H);
    if (intro) {
      const dg = c.createRadialGradient(0, 0, 0, 0, 0, 1); dg.addColorStop(0, 'rgba(10,16,40,.84)'); dg.addColorStop(0.55, 'rgba(10,16,40,.6)'); dg.addColorStop(1, 'rgba(10,16,40,0)');
      c.save(); c.translate(0, H); c.scale(W * 0.78, H * 0.7); c.fillStyle = dg; c.fillRect(0, -1, 1, 1); c.restore();
      const lg = c.createLinearGradient(0, H * 0.62, 0, H); lg.addColorStop(0, 'rgba(10,16,40,0)'); lg.addColorStop(1, 'rgba(10,16,40,.3)'); c.fillStyle = lg; c.fillRect(0, 0, W, H);
    }
  }
  function paintScene(cv, spec) {
    let oc = null; const cvs = [], o = spec || {};
    try {
      if (!cv || !cv.getContext) return false;
      const r = cv.getBoundingClientRect(), W = r.width, H = r.height; if (!(W >= 2) || !(H >= 2)) return false;
      const dpr = capRatio(W, H, clamp(window.devicePixelRatio || 1, 1, 3)), bw = Math.round(W * dpr), bh = Math.round(H * dpr), has = (a, v) => a.indexOf(v) >= 0;
      const kind = has(['round', 'comp', 'intro'], o.kind) ? o.kind : 'holeout', comp = kind === 'comp' || !!o.comp, g = o.gender === 'f' ? 'f' : 'm';
      const tone = kind === 'intro' ? '' : kind === 'comp' ? (has(['win', 'lose', 'first'], o.tone) ? o.tone : 'even') : has(['great', 'over'], o.tone) ? o.tone : 'par';
      const hi = holeIx(o.hole) < 0 && kind === 'round' ? 17 : holeIx(o.hole), mi = o.mood === '' ? -1 : holeIx(o.mood); // 18홀을 마친 장면은 마지막 홀의 풍경에 노을빛(mood를 주면 그 분위기)
      const mn = typeof o.mood === 'string' && MOODS.hasOwnProperty(o.mood) ? o.mood : mi >= 0 ? HOLE_MOOD[mi] : kind === 'round' ? 'dusk' : HOLE_MOOD[hi] || 'noon';
      // 홀 소개의 앞 풍경을 정하는 홀 정보(spec.h — golf.js의 홀: par · len · dx · bk · wt). 없거나 이상하면 예전 구도(파 4, 오른쪽으로 굽음, 왼쪽 앞 벙커 하나)
      const hh = kind === 'intro' && o.h && typeof o.h === 'object' ? o.h : null, hl = hh && +hh.len > 0 ? +hh.len : 0, hdx = hh ? +hh.dx || 0 : 0, arr = a => (Array.isArray(a) ? a.filter(v => Array.isArray(v) && v.every(Number.isFinite)) : []);
      const hd = { raw: !!hl, par: hl && hh.par >= 3 && hh.par <= 5 ? Math.round(hh.par) : 4, lr: hdx > 0 ? 1 : hdx < 0 ? -1 : hl && hi % 2 ? -1 : 1, bk: undefined, fb: [], pond: 0 };
      if (hl) {
        const bk = arr(hh.bk), wt = arr(hh.wt).filter(v => v.length >= 4), nearG = bk.filter(b => b[1] > hl - 45), w = wt[0];
        hd.bk = [...new Set(nearG.map(b => (Math.abs(b[0] - hdx) < 4 ? 0 : b[0] < hdx ? -1 : 1)))].slice(0, 3);
        hd.fb = bk.filter(b => b[1] <= hl - 45).slice(0, 2).map((b, k) => [0.5 + k * 0.2, b[0] < hdx * b[1] / hl ? -1 : 1]);
        if (w) { const mx = (w[0] + w[1]) / 2 - hdx * ((w[2] + w[3]) / 2) / hl; hd.pond = hd.par === 3 || (w[0] < 0 && w[1] > 0 && Math.abs(mx) < 12) ? 2 : mx < 0 ? -1 : 1; } // 2 = 가로지르는 물, ±1 = 옆의 물
      }
      const key = [sceneName(), lookKey(), kind, tone, g, hi, comp ? 1 : 0, mn, bw, bh, hd.raw ? [hd.par, hd.lr, hd.bk.join(''), hd.fb.join(''), hd.pond].join('.') : ''].join('|'), i = sceneKeep.findIndex(m => m.key === key); let e = i < 0 ? null : sceneKeep.splice(i, 1)[0];
      if (!e) {
        oc = document.createElement('canvas'); oc.width = bw; oc.height = bh; const s = oc.getContext('2d'); if (!s) throw new Error('canvas');
        s.scale(bw / W, bh / H); scenePaint(s, W, H, kind, tone, g, hi, comp, mn, dpr, cvs, hd); e = { key, cv: oc }; oc = null;
      }
      sceneKeep.unshift(e); while (sceneKeep.length > 2) { const old = sceneKeep.pop(); old.cv.width = old.cv.height = 0; }
      setBitmap(cv, bw, bh, r);
      const c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.drawImage(e.cv, 0, 0);
      return true;
    } catch (err) { dbg(err); if (oc) oc.width = oc.height = 0; return false; }
    finally { for (const t of cvs) t.width = t.height = 0; } // 그리는 동안만 쓴 작은 캔버스(큰 나무·골퍼)는 바로 돌려준다
  }

  /* ================================================================
     작은 아이콘(paintIcon): 24~64px, 투명 바탕. 64칸 안에 그려 크기에 맞춰 줄인다. 갈색 선 + 바탕색 + 그늘 한 톤(빛은 오른쪽 위)
     클럽(driver · iron · wedge · putter)은 머리를 크게, 샤프트가 오른쪽 위로 뻗게 비스듬히. level 0~4 맨 쇠·나무, 5~9 라임 띠, 10 금테와 반짝임
     그 밖: coin 코인 · ball 공 · flag 깃발 · trophy 우승컵
     ================================================================ */
  const GOLD = '#ffd24a', STEEL = ['#eef1f7', '#a9b2cb'];
  function clubIcon(c, kind, lv, lw) {
    const acc = lv >= 10 ? GOLD : lv >= 5 ? LIME : null, wood = kind === 'driver', P = new Path2D(), ln = (x0, y0, x1, y1, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
    c.save(); c.translate(wood ? 37 : 36.5, wood ? 28.5 : 27.5); c.rotate(0.62);
    // 샤프트 → 띠(레벨 5부터) → 머리. 이 안에서는 샤프트가 곧게 선 좌표라 빛이 바로 위에서 온다
    ln(10, -22, 10, 4, 3.6 + lw * 2, INK); ln(10, -22, 10, 4, 3.6, wood ? '#7682ab' : STEEL[0]); ln(8.9, -21.5, 8.9, 4, 1.2, wood ? '#4d5779' : STEEL[1]); // 샤프트는 칸 안에서 둥글게 끝난다
    c.lineCap = 'butt'; if (acc) { ln(10, -17.5, 10, -10.5, 5.2 + lw * 2, INK); ln(10, -17.5, 10, -10.5, 5.2, acc); }
    c.lineCap = 'round'; c.strokeStyle = INK; c.lineWidth = lw;
    const trim = () => { if (lv >= 10) { c.strokeStyle = GOLD; c.lineWidth = lw + 3.4; c.stroke(P); c.strokeStyle = INK; c.lineWidth = lw; } }; // 금테: 선 안쪽을 따라
    if (wood) {
      P.moveTo(13, 1); P.bezierCurveTo(16, 14, 9, 28, -6, 28); P.bezierCurveTo(-20, 28, -27, 18, -25, 8); P.bezierCurveTo(-23, -1, -9, -4, 3, -2); P.quadraticCurveTo(10, -1.5, 13, 1); P.closePath();
      celp(c, P, '#cf8f55', '#9a5c33', 0, -4.5, () => {
        c.strokeStyle = 'rgba(122,70,38,.5)'; c.lineWidth = 1.1; c.beginPath(); c.ellipse(-6, 13, 12, 7.5, 0, 0.3, 2.9); c.ellipse(-6, 13, 6.5, 3.6, 0, 0.2, 3); c.stroke(); // 나뭇결
        c.fillStyle = '#f6cf9f'; c.beginPath(); c.ellipse(-5, 3.4, 10, 2.3, -0.06, 0, TAU); c.fill();
        if (acc) { c.fillStyle = acc; c.fillRect(-30, 15.5, 50, 4.6); c.fillStyle = 'rgba(74,45,34,.22)'; c.fillRect(-30, 19, 50, 1.1); }
        c.fillStyle = '#e4e8f2'; c.fillRect(8.6, 1, 6, 22); c.fillStyle = 'rgba(74,45,34,.3)'; c.fillRect(8, 1, 0.9, 24); // 페이스의 쇠판
        trim(); c.strokeStyle = INK; c.lineWidth = lw;
      });
    } else if (kind === 'putter') {
      c.lineJoin = 'miter'; for (const [w, col] of [[3.6 + lw * 2, INK], [3.6, STEEL[0]]]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(10, 2); c.lineTo(10, 6.5); c.lineTo(3, 6.5); c.lineTo(3, 12); c.stroke(); } // 꺾인 목
      c.lineJoin = 'round'; c.strokeStyle = INK; c.lineWidth = lw; P.roundRect(-26, 11, 42, 17, 4.8);
      celp(c, P, STEEL[0], STEEL[1], 0, -4.6, () => { c.fillStyle = '#8791ad'; c.beginPath(); c.roundRect(-21, 12.4, 32, 5.2, 2.2); c.fill(); c.fillStyle = acc || '#ffffff'; c.fillRect(-6.8, 11, 3.4, 10.5); if (acc) { c.fillStyle = acc; c.fillRect(-26, 23.4, 42, 2); } trim(); });
    } else {
      const wd = kind === 'wedge';
      if (wd) { c.translate(10, 0); c.rotate(0.3); c.scale(0.92, 0.92); c.translate(-10, 0); } // 웨지는 페이스를 더 눕힌다(아이언과 한눈에 갈리게). 넓고 둥근 밑바닥에는 모래 빛 띠, 앞날에서는 모래알이 튄다
      if (wd) { P.moveTo(6, -6); P.lineTo(14, -6); P.lineTo(15.5, 11); P.quadraticCurveTo(16.5, 25, 6, 27); P.lineTo(-14, 30); P.quadraticCurveTo(-30, 31, -29, 15); P.lineTo(-26.5, -3); P.quadraticCurveTo(-24.5, -11, -17, -7.5); P.lineTo(6, 5); P.closePath(); }
      else { P.moveTo(6.5, -6); P.lineTo(13.5, -6); P.lineTo(14.5, 9); P.quadraticCurveTo(15, 18.5, 7, 19.5); P.lineTo(-17, 22); P.quadraticCurveTo(-26.5, 22.5, -26, 15); P.lineTo(-24, 2); P.quadraticCurveTo(-23, -4, -17.5, -2); P.lineTo(6.5, 6); P.closePath(); } // 아이언: 곧게 선 얇은 날
      celp(c, P, STEEL[0], STEEL[1], 0, wd ? -6 : -4, () => {
        c.strokeStyle = '#8791ad'; c.lineWidth = 1.15; c.beginPath(); for (let i = 0, n = wd ? 5 : 4; i < n; i++) { const y = (wd ? 3 : 7.5) + i * 4; c.moveTo(wd ? -23 : -21, y + 1.6); c.lineTo(3.5, y); } c.stroke(); // 페이스의 홈
        if (wd) { c.fillStyle = '#e8c98e'; c.beginPath(); c.moveTo(-32, 23.5); c.quadraticCurveTo(-6, 22, 18, 17.5); c.lineTo(18, 36); c.lineTo(-32, 36); c.fill(); c.strokeStyle = 'rgba(74,45,34,.28)'; c.lineWidth = 1; c.beginPath(); c.moveTo(-32, 23.5); c.quadraticCurveTo(-6, 22, 18, 17.5); c.stroke(); } // 밑바닥의 모래 빛 띠
        if (acc) { c.fillStyle = acc; c.fillRect(4, -4.2, 12, 3.6); c.beginPath(); c.arc(8.6, wd ? 14 : 14, 2.5, 0, TAU); c.fill(); }
        c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.moveTo(-22, wd ? -5 : 0); c.lineTo(-12, wd ? -1 : 3); c.lineTo(-13, wd ? 2 : 5.4); c.lineTo(-23, wd ? -1 : 3); c.fill();
        trim();
      });
    }
    c.restore();
    if (kind === 'wedge') { c.fillStyle = '#f1d9a6'; c.strokeStyle = INK; c.lineWidth = lw * 0.7; for (const [x, y, r] of [[8.5, 50.5, 3], [16.5, 57.5, 2.4], [5.5, 59, 2]]) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.stroke(); } } // 튀는 모래알 셋
    if (lv >= 10) { c.fillStyle = '#fffbe0'; c.strokeStyle = INK; c.lineWidth = lw * 0.6; c.beginPath(); star(c, 14.5, 15.5, 9); c.fill(); c.stroke(); c.fillStyle = '#ffffff'; c.beginPath(); star(c, 50, 53, 4.6); c.fill(); c.stroke(); }
  }
  const ICONS = {
    trophy: (c, lv, lw) => trophy(c, lw),
    coin: c => {
      const P = new Path2D(), Q = new Path2D(); Q.arc(30.6, 35.4, 23, 0, TAU); c.fillStyle = '#b6701c'; c.fill(Q); c.stroke(Q); P.arc(33, 32, 23, 0, TAU); // 두께 → 앞면
      celp(c, P, GOLD, '#e8a422', 3.2, -3.2, () => {
        c.strokeStyle = '#e09a22'; c.lineWidth = 2.2; c.beginPath(); c.arc(33, 32, 16.6, 0, TAU); c.stroke();
        c.fillStyle = '#c98a1c'; c.beginPath(); star(c, 32.2, 33, 11.5); c.fill(); c.fillStyle = '#fff3a8'; c.beginPath(); star(c, 33, 32, 11.5); c.fill();
        c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 2.4; c.beginPath(); c.arc(33, 32, 20, -1.25, -0.4); c.stroke();
      });
    },
    ball: c => {
      const P = new Path2D(); P.arc(32, 32, 23, 0, TAU);
      celp(c, P, '#ffffff', '#cdd4ea', 5.5, -5.5, () => {
        c.fillStyle = 'rgba(112,124,170,.5)'; c.beginPath(); for (const [x, y] of [[23, 22], [32, 19], [41, 23], [18, 31], [27, 29.5], [36.5, 30], [45.5, 33], [22, 40], [31.5, 39.5], [41, 42], [28, 48.5], [37.5, 50]]) { c.moveTo(x + 2, y); c.arc(x, y, 2, 0, TAU); } c.fill();
        c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(41, 17.5, 5.5, 3.2, 0.6, 0, TAU); c.fill();
      });
    },
    flag: (c, lv, lw) => {
      const P = new Path2D(); P.ellipse(33, 54, 25, 6.8, 0, 0, TAU);
      celp(c, P, '#a4dc68', '#5a9c49', 4, -2.4, () => { c.fillStyle = '#14241c'; c.beginPath(); c.ellipse(24, 53.4, 5.4, 2, 0, 0, TAU); c.fill(); });
      c.lineCap = 'butt'; for (const [w, col] of [[3 + lw * 2, INK], [3, '#fdfaf0']]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(24, 53.4); c.lineTo(24, col === INK ? 8 : 9); c.stroke(); }
      c.lineCap = 'round'; drawFlag(c, 25.5, 10.5, 30, 19, 1, 0.9, lw);
      c.fillStyle = '#ffd98a'; c.lineWidth = lw * 0.8; c.beginPath(); c.arc(24, 8, 3, 0, TAU); c.fill(); c.stroke();
    }
  };
  for (const k of ['driver', 'iron', 'wedge', 'putter']) ICONS[k] = (c, lv, lw) => clubIcon(c, k, lv, lw);
  function paintIcon(cv, name, opt) {
    try {
      const fn = ICONS.hasOwnProperty(name) && ICONS[name]; if (!fn || !cv || !cv.getContext) return false;
      const r = cv.getBoundingClientRect(), W = r.width, H = r.height; if (!(W >= 2) || !(H >= 2)) return false;
      const dpr = capRatio(W, H, clamp(window.devicePixelRatio || 1, 1, 3)), bw = Math.round(W * dpr), bh = Math.round(H * dpr), S = Math.min(W, H), k = S / 64, lw = clamp(1.3 / k, 2, 4.4); // 선은 화면에서 1.3px쯤(큰 아이콘은 조금 더 굵게)
      setBitmap(cv, bw, bh, r);
      const c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, bw, bh); c.setTransform(bw / W * k, 0, 0, bh / H * k, (W - S) / 2 * bw / W, (H - S) / 2 * bh / H);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.lineJoin = c.lineCap = 'round'; c.strokeStyle = INK; c.lineWidth = lw;
      fn(c, clamp(Math.round(+(opt && opt.level) || 0), 0, 10), lw); return true;
    } catch (err) { dbg(err); return false; }
  }

  // 투어를 닫을 때(golf.js의 close) 부른다: 보관해 둔 그림을 모두 돌려준다 — 지도 4장 · 결과 장면 2장 · 스테이지 배경 층(아이폰 3배 화면에서 합쳐 20MB 안팎).
  // 운동 화면(카메라 · 자세 인식)이 메모리를 넉넉히 쓰게. 다시 열면 그때 새로 그린다. 살아 있는 스테이지가 쓰고 있는 층은 건드리지 않는다
  function release() {
    for (const k of [mapKeep, sceneKeep]) { for (const e of k) e.cv.width = e.cv.height = 0; k.length = 0; }
    if (sceneCache && sceneCache.refs <= 0) { freeScene(sceneCache); sceneCache = null; }
  }

  return { get dev() { return dev; }, set dev(v) { dev = v && typeof v === 'object' ? v : null; }, capRatio, release, Sfx, createStage, paintAvatar, paintThumb, paintCover, paintMap, paintScene, paintIcon, buildFlight, buildStrip, posesFor, backPose, drawGolfer, poseAt, downKeys, moodOf: h => HOLE_MOOD[holeIx(h)] || 'noon', pinSide: h => (heroSide(holeIx(h)) > 0 ? 'l' : 'r') };
})();

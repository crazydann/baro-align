// 바로 투어: 운동이 실력이 되는 골프 게임 (기획서 docs/GAME.md)
// - 공: 루틴 시간 1분 = 1개, 모든 샷 1타 = 1개
// - 능력치(비거리·정확도·안정감): 주간 체크·운동량·자세 점수로 계산, 천천히 변함
// - 위쪽은 화면 없이 돌아가는 계산(테스트 가능), 아래 UI는 브라우저에서만
window.Golf = (() => {
  const SC = window.SC;
  const DAY = 864e5;
  const days = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / DAY);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ================= 공 ================= */
  const entryKey = e => e.t ? 't' + e.t : 'd' + e.date + ':' + e.min + ':' + (e.holes || []).length;
  // 한 번의 운동으로 받는 공: 루틴 시간 그대로, 중간 종료면 끝낸 운동 비율만큼
  function ballsFor(e) {
    if (!e || !e.min) return 0;
    if (!e.partial) return e.min;
    const total = SC.STEPS[e.min] || (e.holes || []).length || 1;
    return Math.floor(e.min * Math.min(1, (e.holes || []).length / total));
  }
  // 아직 공을 안 준 운동을 찾아 지급. 처음 열 때는 최근 14일 기록만 소급하고 그 전 기록은 지급한 것으로 처리
  function grant(g, history, today, demo) {
    if (demo) return 0;
    const paid = new Set(g.paid || []);
    let got = 0;
    for (const e of history) {
      const k = entryKey(e);
      if (paid.has(k)) continue;
      paid.add(k);
      if (!g.started && days(e.date, today) > 13) continue; // 2주보다 오래된 기록은 소급하지 않음
      const b = ballsFor(e); got += b;
    }
    g.started = true;
    g.paid = [...paid].slice(-400);
    if (got) { g.balls += got; g.log = (g.log || []).concat([{ date: today, got }]).slice(-60); }
    return got;
  }

  /* ================= 능력치 ================= */
  const CHECK = { dist: 'core', acc: 'rot', stab: 'wall' };
  const LEVEL = { 1: 90, 2: 65, 3: 35 };
  // 오늘 기준 목표 능력치 (0~100)
  function target(history, checks, today) {
    const c = checks.filter(x => days(x.date, today) <= 35).slice(-1)[0] || {};
    const ck = k => c[CHECK[k]] ? LEVEL[c[CHECK[k]]] : 50;
    const G = { pelvis: 0, mobility: 0, strength: 0 };
    for (const e of history) if (days(e.date, today) <= 27 && days(e.date, today) >= 0) { const s = SC.goalSec(e); for (const k in G) G[k] += s[k]; }
    const vol = g => clamp(G[g] / 60 / 120 * 100, 0, 100); // 최근 28일 그 목적 120분 = 100점
    const forms = history.flatMap(e => (e.holes || []).map(h => h.form)).filter(f => f != null).slice(-10);
    const form = forms.length ? forms.reduce((a, b) => a + b, 0) / forms.length : 50;
    return {
      dist: Math.round(0.5 * ck('dist') + 0.5 * vol('strength')),
      acc: Math.round(0.5 * ck('acc') + 0.5 * vol('mobility')),
      stab: Math.round(0.4 * ck('stab') + 0.3 * form + 0.3 * vol('pelvis'))
    };
  }
  // 화면 능력치: 목표를 향해 하루 최대 3점씩, 최소 30
  function stepStats(cur, tgt, today) {
    if (!cur) return { dist: Math.max(30, tgt.dist), acc: Math.max(30, tgt.acc), stab: Math.max(30, tgt.stab), day: today };
    const n = Math.max(0, days(cur.day, today));
    if (!n) return cur;
    const o = { day: today };
    for (const k of ['dist', 'acc', 'stab']) o[k] = Math.max(30, cur[k] + clamp(tgt[k] - cur[k], -3 * n, 3 * n));
    return o;
  }

  /* ================= 코스: 해안 링크스 18홀 (파 72) ================= */
  // 좌표(m): x = 좌우(0이 티 기준 중앙선), y = 티에서 핀 방향. dx = 핀의 좌우 위치(도그렉)
  // w 페어웨이 폭, f0 페어웨이 시작, bk 벙커 [x, y, r], wt 물 [x0, x1, y0, y1], wind 최대 바람(m/s)
  const H = (par, len, o = {}) => Object.assign({ par, len, dx: 0, w: par === 3 ? 0 : 34, f0: par === 3 ? 0 : 150, bk: [], wt: [], gr: 13, wind: 4 }, o);
  const LINKS = {
    id: 'links', name: '해안 링크스', holes: [
      H(4, 360, { bk: [[14, 250, 9], [-12, 345, 6]] }),
      H(4, 385, { dx: 18, bk: [[-14, 240, 10]], wt: [[24, 60, 200, 260]] }),
      H(3, 155, { bk: [[-11, 150, 6], [11, 160, 5]], wt: [[-30, 30, 40, 100]] }),
      H(5, 500, { dx: -20, bk: [[10, 270, 10], [-28, 420, 8]] }),
      H(4, 345, { w: 30, bk: [[-12, 235, 9], [12, 335, 6]] }),
      H(4, 400, { dx: 15, wt: [[-60, -20, 180, 300]], bk: [[20, 380, 6]] }),
      H(3, 175, { bk: [[12, 168, 7]], wind: 6 }),
      H(5, 520, { bk: [[-12, 260, 10], [14, 300, 9], [-10, 500, 6]] }),
      H(4, 370, { bk: [[0, 290, 8]] }),
      H(4, 380, { dx: -15, bk: [[15, 245, 10]], wt: [[-70, -26, 120, 220]] }),
      H(4, 410, { w: 32, bk: [[-14, 260, 9], [13, 395, 6]], wind: 5 }),
      H(3, 140, { bk: [[-10, 132, 6], [10, 140, 6], [0, 152, 5]] }),
      H(5, 490, { dx: 22, bk: [[-15, 250, 10]], wt: [[-20, 30, 380, 410]] }),
      H(4, 355, { bk: [[12, 230, 8], [-12, 345, 6]] }),
      H(4, 395, { dx: -12, wt: [[18, 70, 150, 320]], wind: 6 }),
      H(3, 190, { bk: [[-12, 182, 7], [12, 186, 6]], wind: 6 }),
      H(5, 510, { bk: [[0, 280, 9], [-14, 490, 7]], wt: [[-60, -22, 300, 420]] }),
      H(4, 420, { dx: 10, w: 32, bk: [[-14, 255, 10], [14, 270, 9], [0, 438, 6]], wind: 5 })
    ]
  };
  // 해안 쪽(-1 왼쪽, 1 오른쪽, 0 없음)과 그린 경사(1m 굴러갈 때 옆으로 밀리는 m) — 홀마다 고정
  LINKS.holes.forEach((h, i) => {
    h.sea = [-1, 0, 1, 0, -1, 1][i % 6];
    const a = (i * 137 % 360) * Math.PI / 180, m = 0.012 + (i * 53 % 5) * 0.007;
    h.slope = { x: Math.sin(a) * m, y: Math.cos(a) * m, m };
  });
  const COURSES = { links: LINKS };
  const parOf = c => c.holes.reduce((s, h) => s + h.par, 0);

  // 위치의 지형
  const cx = (h, y) => h.dx * clamp(y / h.len, 0, 1);
  const fwHalf = (h, y) => h.w / 2 + 2.5 * Math.sin(y / 23 + h.len); // 자연스럽게 굽은 페어웨이 가장자리
  function lie(h, x, y) {
    if (h.wt.some(([x0, x1, y0, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)) return 'water';
    const dp = Math.hypot(x - h.dx, y - h.len);
    if (dp <= h.gr) return 'green';
    if (h.bk.some(([bx, by, r]) => Math.hypot(x - bx, y - by) <= r)) return 'bunker';
    const off = Math.abs(x - cx(h, y));
    if (y < -15 || y > h.len + 35 || off > Math.max(h.w / 2, 20) + 32) return 'ob';
    if (h.w && off <= fwHalf(h, y) && y >= h.f0 && y <= h.len - h.gr) return 'fairway';
    if (y <= 8 && Math.abs(x) <= 6) return 'tee';
    return 'rough';
  }

  /* ================= 클럽·샷 ================= */
  const NAMES = { driver: '드라이버', iron: '아이언', approach: '어프로치', putter: '퍼터' };
  // 칠 수 있는 클럽 목록: 그린 위 퍼터, 티(파4·5) 드라이버, 4~9번 아이언, 110m 이내 어프로치
  function clubs(ball, h, stats) {
    const d = Math.hypot(h.dx - ball.x, h.len - ball.y), L = ball.lie;
    if (L === 'green') return [{ id: 'putter', max: Math.max(8, Math.min(32, d * 2)), sweet: 0.10 + stats.stab * 0.0015 }];
    const list = [];
    if (L === 'tee' && h.par >= 4) list.push({ id: 'driver', max: 150 + stats.dist * 1.2, sweet: 0.06 + stats.acc * 0.0010 });
    const top = 125 + stats.dist * 0.65; // 4번 아이언 (비거리 40 → 151m, 75 → 174m), 9번은 105m
    for (let n = 4; n <= 9; n++) list.push({ id: 'iron', num: n, max: Math.round(top - (n - 4) * (top - 105) / 5), sweet: 0.08 + stats.acc * 0.0012 + (n - 4) * 0.004 });
    if (d < 110) list.push({ id: 'approach', max: 70, sweet: 0.10 + stats.acc * 0.0012 });
    for (const c of list) { if (L === 'rough') c.max *= 0.85; if (L === 'bunker') { c.max *= 0.65; c.sweet = Math.max(0.04, c.sweet - 0.03); } }
    return list;
  }
  // 기본 클럽: 그린 퍼터, 70m 미만 어프로치, 티샷 드라이버, 그 외엔 닿는 가장 짧은 아이언 (없으면 4번)
  function club(ball, h, stats) {
    const list = clubs(ball, h, stats), d = Math.hypot(h.dx - ball.x, h.len - ball.y);
    if (list.length === 1) return list[0];
    if (d < 70) return list.find(c => c.id === 'approach');
    const dr = list.find(c => c.id === 'driver'); if (dr) return dr;
    const irons = list.filter(c => c.id === 'iron');
    return irons.slice().reverse().find(c => c.max >= d * 1.03) || irons[0];
  }
  const clubLabel = c => c.id === 'iron' ? `${c.num}번 아이언` : NAMES[c.id];
  const clubShort = c => c.id === 'iron' ? `${c.num}I` : { driver: '드라이버', approach: '어프로치', putter: '퍼터' }[c.id];

  // 샷 결과: power 0~1(탭 1), impact 0~1(탭 2, 0.5가 정중앙; null이면 놓침), aim 조준(도), wind {x,y}
  function shoot({ ball, h, c, power, impact, aim = 0, wind = { x: 0, y: 0 }, stats, rnd = Math.random }) {
    const half = c.sweet / 2, e = impact == null ? 0.5 : impact - 0.5;
    const miss = Math.abs(e) <= half ? 0 : clamp((Math.abs(e) - half) / (0.5 - half), 0, 1);
    const sgn = e < 0 ? -1 : 1, steady = 1.15 - stats.stab / 100; // 안정감이 낮을수록 빗맞을 때 크게 휨
    const P = c.id === 'putter', loose = 1.3 - stats.acc / 100; // 정확도가 낮을수록 같은 스윙도 흩어짐
    let D = c.max * power * (1 - 0.28 * miss) * (1 + (rnd() - 0.5) * (P ? 0.16 * (1.3 - stats.stab / 100) : 0.16 * loose));
    let ang = aim + sgn * miss * (P ? 8 : 20) * steady + (rnd() - 0.5) * (P ? 3 : 9) * steady;
    const dx = h.dx - ball.x, dy = h.len - ball.y, base = Math.atan2(dx, dy), a = base + ang * Math.PI / 180;
    let x = ball.x + Math.sin(a) * D, y = ball.y + Math.cos(a) * D;
    if (c.id !== 'putter') { const k = D / 100 * 2.6 * (1 - stats.stab / 200); x += wind.x * k; y += wind.y * k; }
    else if (h.slope) { x += h.slope.x * D; y += h.slope.y * D; } // 그린 경사만큼 휨
    const to = { x, y, lie: lie(h, x, y) };
    if (c.id === 'putter') { // 홀컵 근처면 들어감 (정타면 더 넉넉하게)
      const left = Math.hypot(h.dx - x, h.len - y), passed = Math.hypot(dx, dy);
      if (left <= (miss ? 0.1 : 0.18) && D <= passed + 1.2) return { to: { x: h.dx, y: h.len, lie: 'hole' }, D, miss, holed: true };
      if (to.lie !== 'green' && to.lie !== 'water' && to.lie !== 'ob') to.lie = 'rough';
    }
    return { to, D, miss, holed: false };
  }
  // 바람: 홀·날짜마다 다르게 (같은 날 같은 홀은 같은 바람)
  function windFor(h, i, seed) {
    let s = 0; for (const ch of seed + ':' + i) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
    const sp = Math.round((s % 1000) / 1000 * h.wind), dir = (s >>> 10) % 8;
    const v = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]][dir], n = Math.hypot(...v);
    return { x: v[0] / n * sp, y: v[1] / n * sp, sp, dir };
  }
  const idealPower = (c, ball, h, t) => clamp(Math.hypot((t ? t.x : h.dx) - ball.x, (t ? t.y : h.len) - ball.y) / c.max, 0.05, 1);
  // 퍼팅 때 경사를 이기려면 몇 도 조준해야 하는지 (오른쪽 +)
  function breakAim(ball, h) {
    if (!h.slope) return 0;
    const dx = h.dx - ball.x, dy = h.len - ball.y, d = Math.hypot(dx, dy) || 1, px = dy / d, py = -dx / d; // 진행 방향의 오른쪽
    const side = (h.slope.x * px + h.slope.y * py) * d; // 오른쪽으로 밀리는 거리
    return -Math.atan2(side, d) * 180 / Math.PI;
  }

  // 새 라운드
  function newRound(course, today) { return { course, hole: 0, strokes: [], cur: 0, ball: { x: 0, y: 0, lie: 'tee' }, seed: today, stats: { miss: 0, lat: 0, putts3: 0, short: 0 }, putts: 0, last: null }; }

  /* ================= 캐디 조언 ================= */
  const TIPS = {
    acc: { t: '공이 좌우로 많이 휘었어요. 회전이 부족하면 스윙이 흔들려요.', ex: ['openBook', 'tRot', 'hip9090'] },
    dist: { t: '비거리가 아쉬웠어요. 하체 힘이 붙으면 더 멀리 가요.', ex: ['sldl', 'splitSquat', 'wallSit'] },
    stab: { t: '퍼팅이 흔들렸어요. 골반이 안정되면 짧은 거리가 편해져요.', ex: ['deadbug', 'birdDog', 'sideAbd'] },
    good: { t: '끝까지 흔들림이 없었어요. 정렬이 좋아진 덕분이에요.', ex: [] }
  };
  function caddie(rs, stats) {
    const issues = [['acc', rs.lat], ['dist', rs.short], ['stab', rs.putts3 * 2]].sort((a, b) => b[1] - a[1]);
    if (issues[0][1] <= 1) { const low = ['dist', 'acc', 'stab'].sort((a, b) => stats[a] - stats[b])[0]; return stats[low] < 60 ? TIPS[low] : TIPS.good; }
    return TIPS[issues[0][0]];
  }

  const api = { ballsFor, grant, entryKey, target, stepStats, COURSES, LINKS, parOf, lie, club, clubs, clubLabel, shoot, windFor, idealPower, breakAim, newRound, caddie, NAMES, fwHalf, cx };
  if (typeof document === 'undefined') return api;

  /* ================================================================
     화면 (브라우저)
     ================================================================ */
  let host = null, G = null, ui = null, raf = 0;
  const $ = s => document.querySelector(s);
  const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 앱 상태(S.golf)를 준비하고 공 지급·능력치 갱신
  function sync() {
    const S = host.state();
    if (!S.golf) S.golf = { balls: 0, paid: [], started: false, stats: null, week: null, round: null, rounds: [], holesTotal: 0, log: [] };
    G = S.golf;
    if (G.test === undefined) G.test = true; // 시험 기간: 공 무제한 (투어 홈에서 끌 수 있음)
    const t = todayStr(), got = grant(G, S.history, t, S.demo);
    G.stats = stepStats(G.stats, target(S.history, S.checks, t), t);
    const mon = (() => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.toISOString().slice(0, 10); })();
    if (!G.week || G.week.mon !== mon) G.week = { mon, dist: G.stats.dist, acc: G.stats.acc, stab: G.stats.stab };
    host.save();
    return got;
  }
  function award() { return host ? sync() : 0; } // 운동 결과 화면: 이번에 받은 공
  function summary() { if (!host) return null; sync(); return { balls: G.test ? '∞' : G.balls, round: G.round, best: best(), holes: G.holesTotal }; }
  const best = () => { const r = (G.rounds || []).filter(x => x.holes === 18); return r.length ? Math.min(...r.map(x => x.total)) : null; };
  const hasBall = () => G.test || G.balls > 0;
  const useBall = () => { if (!G.test) G.balls = Math.max(0, G.balls - 1); };
  const ballsTxt = () => G.test ? '∞' : G.balls;

  /* ---------- 소리 (작게) ---------- */
  let ac = null;
  function snd(kind) {
    if (!host.sound()) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
      const t = ac.currentTime, g = ac.createGain(); g.connect(ac.destination);
      if (kind === 'swing') { // 바람 가르는 소리: 짧은 잡음
        const n = ac.createBuffer(1, ac.sampleRate * 0.22, ac.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / d.length);
        const s = ac.createBufferSource(), f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(600, t); f.frequency.linearRampToValueAtTime(2400, t + 0.2);
        s.buffer = n; s.connect(f); f.connect(g); g.gain.value = 0.08; s.start(t);
      } else {
        const o = ac.createOscillator(); o.connect(g);
        const [f0, f1, dur, vol] = { hit: [1700, 700, 0.07, 0.12], putt: [900, 600, 0.06, 0.08], cup: [520, 390, 0.25, 0.1], land: [180, 120, 0.08, 0.06] }[kind];
        o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
        g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.05); o.start(t); o.stop(t + dur + 0.06);
      }
    } catch (e) {}
  }
  const buzz = ms => { if (host.sound()) try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };

  function open() {
    sync();
    let el = $('#golf');
    if (!el) { el = document.createElement('section'); el.id = 'golf'; el.className = 'golf'; document.body.appendChild(el); el.addEventListener('click', onClick); }
    el.hidden = false; document.body.style.overflow = 'hidden';
    home();
  }
  function close() { cancelAnimationFrame(raf); ui = null; const el = $('#golf'); if (el) { el.hidden = true; el.innerHTML = ''; } document.body.style.overflow = ''; host.refresh(); }

  /* ---------- 골퍼 캐릭터 (정면에서 본 오른손잡이, 목표는 화면 오른쪽) ---------- */
  // 관절: H 머리, N 어깨 중앙, P 골반, EL/ER 팔꿈치, W 손, KL/FL 왼(앞)다리, KR/FR 오른(뒤)다리, C 클럽 헤드
  const K = {
    addr: { H: [70, 30], N: [70, 45], P: [70, 72], EL: [78, 62], ER: [63, 62], W: [72, 82], KL: [80, 90], FL: [84, 108], KR: [60, 90], FR: [56, 108], C: [90, 106] },
    top: { H: [67, 31], N: [68, 45], P: [69, 72], EL: [61, 48], ER: [53, 56], W: [49, 35], KL: [77, 91], FL: [84, 108], KR: [60, 90], FR: [56, 108], C: [86, 22] },
    imp: { H: [68, 31], N: [70, 45], P: [74, 72], EL: [81, 63], ER: [68, 64], W: [77, 82], KL: [82, 90], FL: [84, 108], KR: [64, 92], FR: [57, 108], C: [91, 106] },
    fin: { H: [80, 30], N: [78, 45], P: [77, 72], EL: [91, 47], ER: [84, 45], W: [91, 33], KL: [84, 90], FL: [84, 108], KR: [71, 95], FR: [66, 105], C: [58, 28] },
    cheer: { H: [70, 30], N: [70, 45], P: [70, 72], EL: [82, 36], ER: [58, 36], W: [72, 18], KL: [78, 90], FL: [82, 108], KR: [62, 90], FR: [58, 108], C: [96, 6] }
  };
  const PUTT = s => { const o = JSON.parse(JSON.stringify(K.addr)); o.W[0] += 3 * s; o.EL[0] += 3 * s; o.ER[0] += 3 * s; o.C[0] += 10 * s; o.C[1] -= 2 * Math.abs(s); return o; };
  const mix = (a, b, t) => { const o = {}; for (const k in a) o[k] = [a[k][0] + (b[k][0] - a[k][0]) * t, a[k][1] + (b[k][1] - a[k][1]) * t]; return o; };
  const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const q = p => p[0].toFixed(1) + ' ' + p[1].toFixed(1);
  // 골퍼를 도형으로: 다리(바지)·몸통(셔츠)·소매·팔·장갑·모자·클럽
  function golferPaths(f) {
    const dx = f.P[0] - f.N[0], dy = f.P[1] - f.N[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, px = uy, py = -ux; // px,py: 앞(목표) 쪽 어깨 방향
    const sh = (s, k) => [f.N[0] + px * s + ux * k, f.N[1] + py * s + uy * k], hp = s => [f.P[0] + px * s, f.P[1] + py * s];
    const SL = sh(7, 1.5), SR = sh(-7, 1.5), mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const lead = (SL[0] - f.EL[0]) ** 2 + (SL[1] - f.EL[1]) ** 2 <= (SR[0] - f.EL[0]) ** 2 + (SR[1] - f.EL[1]) ** 2 ? [SL, SR] : [SR, SL];
    return {
      legs: `M${q(hp(3))}L${q(f.KL)}L${q(f.FL)}M${q(hp(-3))}L${q(f.KR)}L${q(f.FR)}`,
      torso: `M${q(sh(8, 0))}L${q(sh(-8, 0))}L${q(hp(-6))}L${q(hp(6))}Z`,
      belt: `M${q(hp(-6.2))}L${q(hp(6.2))}`,
      sleeve: `M${q(lead[0])}L${q(mid(lead[0], f.EL, 0.45))}M${q(lead[1])}L${q(mid(lead[1], f.ER, 0.45))}`,
      arms: `M${q(mid(lead[0], f.EL, 0.4))}L${q(f.EL)}L${q(f.W)}M${q(mid(lead[1], f.ER, 0.4))}L${q(f.ER)}L${q(f.W)}`,
      club: `M${q(f.W)}L${q(f.C)}`,
      ang: Math.atan2(f.C[1] - f.W[1], f.C[0] - f.W[0]) * 180 / Math.PI
    };
  }
  function drawGolfer(f) {
    const svg = $('#gGolfer'); if (!svg) return;
    const d = golferPaths(f), set = (s, v) => { const el = svg.querySelector(s); if (el) el.setAttribute('d', v); };
    set('.lg', d.legs); set('.tor', d.torso); set('.belt', d.belt); set('.slv', d.sleeve); set('.am', d.arms); set('.cl', d.club);
    const tf = (s, x, y, r = 0) => { const el = svg.querySelector(s); if (el) el.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${r.toFixed(0)})`); };
    tf('.hd', f.H[0], f.H[1]); tf('.gl', f.W[0], f.W[1]); tf('.ch', f.C[0], f.C[1], d.ang); tf('.shL', f.FL[0] + 2, f.FL[1]); tf('.shR', f.FR[0] - 2, f.FR[1]);
  }
  // 클럽 헤드 모양
  const HEAD = { driver: '<ellipse rx="3.6" ry="2.2" fill="#2b313c"/><ellipse rx="2.2" ry="1" cx="-.6" cy="-.6" fill="#55606f"/>', iron: '<rect x="-1" y="-2.6" width="2.6" height="5.2" rx="0.8" fill="#c9ced6"/>', approach: '<rect x="-1" y="-2.4" width="2.6" height="5" rx="0.8" fill="#c9ced6"/>', putter: '<rect x="-0.8" y="-3" width="1.8" height="6" rx="0.6" fill="#8b929c"/>' };
  // 스테이지: 낮 하늘·해·구름·바다·원근 페어웨이 + 지형별 발밑
  function stageSVG(lieK, putter, wide = true, pose = null, kind = null) {
    const f = pose || (putter ? PUTT(0) : K.addr), d = golferPaths(f), k = kind || (putter ? 'putter' : 'iron');
    const G0 = { tee: ['#8fc26a', '#7fb35d'], fairway: ['#86b863', '#76a656'], rough: ['#4f7d45', '#43703c'], bunker: ['#eadbab', '#dcc994'], green: ['#a6d57f', '#93c76f'] }[lieK] || ['#86b863', '#76a656'];
    const vb = wide ? '-90 0 340 120' : '20 14 104 104';
    let tufts = '';
    if (lieK === 'rough') for (let i = 0; i < 26; i++) { const x = -88 + i * 13 + (i * 7 % 5), y = 109 + (i * 5 % 9); tufts += `<path d="M${x} ${y}l1.2 -4 l1 4 l1.4 -3 l.6 3" stroke="#355f31" stroke-width=".9" fill="none"/>`; }
    if (lieK === 'bunker') for (let i = 0; i < 40; i++) tufts += `<circle cx="${-88 + (i * 37) % 336}" cy="${108 + (i * 13) % 11}" r=".5" fill="#c8b37e"/>`;
    return `<svg id="gGolfer" viewBox="${vb}" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <defs><linearGradient id="gsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f86bd"/><stop offset=".7" stop-color="#a7cfe8"/><stop offset="1" stop-color="#d9ecf2"/></linearGradient>
        <radialGradient id="gsun" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff8d8"/><stop offset=".35" stop-color="#fff1b3" stop-opacity=".9"/><stop offset="1" stop-color="#fff1b3" stop-opacity="0"/></radialGradient>
        <linearGradient id="gfg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${G0[0]}"/><stop offset="1" stop-color="${G0[1]}"/></linearGradient>
        <linearGradient id="gshirt" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d8f764"/><stop offset="1" stop-color="#b5d935"/></linearGradient>
        <radialGradient id="gball" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#cfd5dd"/></radialGradient></defs>
      <rect x="-90" width="340" height="120" fill="url(#gsky)"/>
      <circle cx="205" cy="34" r="26" fill="url(#gsun)"/><circle cx="205" cy="34" r="7" fill="#fffbe8"/>
      <g class="clouds"><ellipse cx="-40" cy="22" rx="18" ry="5" fill="#ffffffcc"/><ellipse cx="-30" cy="19" rx="10" ry="5" fill="#ffffffcc"/><ellipse cx="140" cy="14" rx="22" ry="5" fill="#ffffffb0"/><ellipse cx="152" cy="11" rx="11" ry="5" fill="#ffffffb0"/><ellipse cx="40" cy="30" rx="14" ry="3.5" fill="#ffffff90"/></g>
      <rect x="-90" y="74" width="340" height="8" fill="#5e9fc6"/><path d="M-90 78 h340" stroke="#ffffff70" stroke-width=".6" stroke-dasharray="6 9"/>
      <path d="M-90 82 Q-50 72 -10 80 T80 79 T170 78 T250 80 V120 H-90Z" fill="#5d9050"/>
      <path d="M40 120 L68 82 L82 82 L120 120Z" fill="#7fb35d"/><path d="M52 120 L71 82 L79 82 L106 120Z" fill="#8cc06a" opacity=".55"/>
      <circle cx="76" cy="81" r="2.2" fill="#a6d57f"/><line x1="76" y1="81" x2="76" y2="73" stroke="#fff" stroke-width=".5"/><path d="M76 73 l3 1 l-3 1z" fill="#ff6b57"/>
      <path d="M-90 100 Q0 94 80 99 T250 98 V120 H-90Z" fill="url(#gfg)"/>${tufts}
      <ellipse cx="72" cy="108.5" rx="24" ry="2.6" fill="#0003"/>
      <path class="lg" d="${d.legs}" stroke="#2a3346" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <g class="shL" transform="translate(${f.FL[0] + 2} ${f.FL[1]})"><ellipse rx="5" ry="2.1" fill="#f4f5f7"/><ellipse rx="5" ry=".8" cy="1.2" fill="#1d222b"/></g>
      <g class="shR" transform="translate(${f.FR[0] - 2} ${f.FR[1]})"><ellipse rx="5" ry="2.1" fill="#f4f5f7"/><ellipse rx="5" ry=".8" cy="1.2" fill="#1d222b"/></g>
      <path class="tor" d="${d.torso}" fill="url(#gshirt)" stroke="url(#gshirt)" stroke-width="3" stroke-linejoin="round"/>
      <path class="belt" d="${d.belt}" stroke="#1d222b" stroke-width="2" stroke-linecap="round"/>
      <path class="slv" d="${d.sleeve}" stroke="#c6ea4a" stroke-width="5.4" stroke-linecap="round" fill="none"/>
      <path class="am" d="${d.arms}" stroke="#eec3a0" stroke-width="3.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <path class="cl" d="${d.club}" stroke="#aeb5bf" stroke-width="1.3" fill="none" stroke-linecap="round"/>
      <g class="ch" transform="translate(${f.C[0]} ${f.C[1]}) rotate(${d.ang.toFixed(0)})">${HEAD[k]}</g>
      <g class="gl" transform="translate(${q(f.W)})"><circle r="2.6" fill="#ffffff"/></g>
      <g class="hd" transform="translate(${q(f.H)})"><rect x="-2" y="4" width="4" height="4" fill="#e2b48f"/><circle r="6.3" fill="#eec3a0"/>
        <path d="M-6.4 -0.8 A6.4 6.6 0 0 1 6.4 -0.8Z" fill="#1d222b"/><ellipse cy="-0.6" rx="8.4" ry="1.7" fill="#2a3346"/><path d="M-3.6 1.6 h2.6 M1 1.6 h2.6" stroke="#1d222b" stroke-width="1.3" stroke-linecap="round"/></g>
      <circle id="gTee" cx="${putter ? 90 : 92}" cy="${lieK === 'tee' ? 105.2 : 106.3}" r="2" fill="url(#gball)"/>${lieK === 'tee' ? '<rect x="91.4" y="106.5" width="1.2" height="2.5" fill="#e8d9b0"/>' : ''}
    </svg>`;
  }

  /* ---------- 투어 홈 ---------- */
  const STAT = [['dist', '비거리'], ['acc', '정확도'], ['stab', '안정감']];
  function home() {
    cancelAnimationFrame(raf); ui = null;
    const r = G.round, c = LINKS, b = best(), wk = G.week || {};
    const recent = (G.rounds || []).slice(-5), avg = recent.length ? (recent.reduce((s, x) => s + x.total / x.holes, 0) / recent.length).toFixed(2) : null;
    $('#golf').innerHTML = `<div class="gin">
      <div class="gbar"><button class="gx" data-g="close">나가기</button><b>바로 투어</b><span class="gballs">공 <b>${ballsTxt()}</b></span></div>
      <section class="gcard me"><div class="gme"><div class="gav">${stageSVG('fairway', false, false)}</div><div><small>내 골퍼</small>
        ${STAT.map(([k, n]) => { const d = G.stats[k] - (wk[k] ?? G.stats[k]); return `<div class="gstat"><span>${n}</span><i><em style="width:${G.stats[k]}%"></em></i><b>${G.stats[k]}</b><small class="${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d > 0 ? '▲' + d : d < 0 ? '▼' + -d : ''}</small></div>`; }).join('')}</div></div>
        <p class="gnote">실제 운동과 주간 체크로만 올라가요</p></section>
      <section class="gcard course"><div class="gcover">${coverSVG()}</div><small>코스</small><h2>${c.name} 18홀</h2><p>파 ${parOf(c)} · ${c.holes.reduce((s, h) => s + h.len, 0).toLocaleString()}m</p>
        ${r ? `<button class="gbtn" data-g="resume">이어하기 · ${r.hole + 1}번 홀</button><button class="gbtn ghost" data-g="new">새 라운드</button>` : `<button class="gbtn" data-g="new">라운드 시작</button>`}
        ${!hasBall() ? `<p class="gnote warn">공이 없어요. 운동하면 1분에 1개씩 받아요.</p>` : ''}</section>
      <div class="gnums"><div><b>${b ?? '–'}</b><span>18홀 베스트</span></div><div><b>${G.holesTotal}</b><span>누적 홀</span></div><div><b>${avg ?? '–'}</b><span>홀당 평균 타수</span></div></div>
      ${(G.rounds || []).length ? `<section class="gcard"><small>최근 라운드</small>${G.rounds.slice(-5).reverse().map(x => `<div class="grow"><span>${x.date.slice(5).replace('-', '/')} · ${x.holes}홀</span><b>${x.total}타 <small>${fmtPar(x.total - x.par)}</small></b></div>`).join('')}</section>` : ''}
      <div class="gtest"><span>테스트 모드<small>공 무제한 · 시험이 끝나면 꺼 주세요</small></span><button class="sw" role="switch" data-g="test" aria-checked="${!!G.test}" aria-label="테스트 모드"></button></div>
    </div>`;
  }
  const fmtPar = d => d === 0 ? 'E' : (d > 0 ? '+' : '') + d;
  // 코스 표지: 바다·모래 언덕·깃발
  const coverSVG = () => `<svg viewBox="0 0 320 110" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="gcv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd59a"/><stop offset="1" stop-color="#ff9e7a"/></linearGradient></defs>
    <rect width="320" height="110" fill="url(#gcv)"/><circle cx="250" cy="52" r="18" fill="#fff3c8"/><rect y="62" width="320" height="18" fill="#4f93be"/><path d="M0 74 Q60 62 130 72 T320 70 V110 H0Z" fill="#7fae5c"/><path d="M0 92 Q90 78 190 90 T320 86 V110 H0Z" fill="#4d7a46"/>
    <ellipse cx="150" cy="80" rx="26" ry="5" fill="#9fd07a"/><line x1="156" y1="80" x2="156" y2="56" stroke="#fff" stroke-width="1.5"/><path d="M156 56 l14 4 l-14 4z" fill="#ff6b57"/><ellipse cx="96" cy="88" rx="16" ry="3.5" fill="#e7d7a4"/></svg>`;

  /* ---------- 홀 화면 ---------- */
  const hole = () => LINKS.holes[G.round.hole];
  const keyOf = c => c.id === 'iron' ? 'i' + c.num : c.id;
  function curClub(R, h) { const list = clubs(R.ball, h, G.stats); return { list, c: list.find(c => keyOf(c) === R.clubSel) || club(R.ball, h, G.stats) }; }
  function play() {
    const R = G.round, h = hole(), wind = windFor(h, R.hole, R.seed), { list, c } = curClub(R, h);
    const dist = Math.hypot(h.dx - R.ball.x, h.len - R.ball.y), putt = c.id === 'putter';
    const tot = R.strokes.reduce((s, x) => s + x, 0), parSoFar = LINKS.holes.slice(0, R.strokes.length).reduce((s, x) => s + x.par, 0);
    const intro = R.cur === 0 && R.intro !== R.hole, toast = R.toast; R.intro = R.hole; R.toast = null;
    const tapin = dist <= 1 && R.ball.lie === 'green';
    if (putt) R.target = null; // 퍼팅은 목표 지점 없이 방향(경사)만
    const tg = R.target, tgd = tg ? Math.hypot(tg.x - R.ball.x, tg.y - R.ball.y) : null;
    const step = putt ? (c.max > 16 ? 4 : 2) : c.max > 150 ? 50 : 25, ticks = []; for (let m = step; m < c.max; m += step) ticks.push(m);
    const brk = putt && h.slope ? breakAim(R.ball, h) : 0, wdeg = (Math.atan2(wind.x, wind.y) * 180 / Math.PI).toFixed(0);
    $('#golf').innerHTML = `<div class="gin play-g">
      <div class="gbar"><button class="gx" data-g="home">투어</button><b>${R.hole + 1}번 홀 · 파 ${h.par}</b><span class="gballs">공 <b>${ballsTxt()}</b></span></div>
      <div class="gsub"><span>${R.strokes.length ? `합계 ${tot}타 (${fmtPar(tot - parSoFar)})` : '첫 홀'}${R.mull ? ` · 멀리건 ${R.mull}` : ''}</span><span>${h.len}m · 이번 홀 ${R.cur}타</span></div>
      <div class="gmap" id="gMap">${mapSVG(h, R, wind, putt)}
        ${wind.sp && !putt ? `<div class="gwind" style="--r:${wdeg}deg;--s:${(2.6 - wind.sp * 0.25).toFixed(2)}s" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>` : ''}
        ${tapin ? '' : `<button class="gaimb l" data-g="aimL" aria-label="왼쪽으로 조준">◀</button><button class="gaimb r" data-g="aimR" aria-label="오른쪽으로 조준">▶</button>`}
        <span class="gaimt" id="gAim">${tapin ? '' : tg ? `목표 ${Math.round(tgd)}m` : putt ? (Math.abs(brk) >= 0.5 ? `경사 · ${brk > 0 ? '오른쪽' : '왼쪽'}을 보고 치세요` : '거의 평평해요') : aimTxt(R.aim) || '지도를 탭해 목표 지점'}</span>
        ${intro ? `<div class="gintro"><small>${LINKS.name}</small><b>${R.hole + 1}번 홀</b><span>파 ${h.par} · ${h.len}m${wind.sp ? ` · 바람 ${wind.sp}m/s` : ''}</span></div>` : ''}
        ${toast ? `<div class="gtoast ${toast.k || ''}">${toast.t}</div>` : ''}</div>
      <div class="gstage">${stageSVG(R.ball.lie, putt, true, null, c.id)}
        <div class="gst l"><small>${tg ? '목표까지' : '남은 거리'}</small><b>${tg ? Math.round(tgd) : dist < 30 ? dist.toFixed(1) : Math.round(dist)}m</b><span>${LIE[R.ball.lie] || ''}${tg ? ` · 핀 ${Math.round(dist)}m` : ''}</span></div>
        <div class="gst r"><small>${clubLabel(c)}</small><b>최대 ${Math.round(c.max)}m</b><span>${putt || !wind.sp ? '바람 없음' : `바람 <i class="warr" style="transform:rotate(${wdeg}deg)">↑</i> ${wind.sp}m/s`}</span></div></div>
      ${list.length > 1 && !tapin ? `<div class="gclubs" role="radiogroup" aria-label="클럽">${list.map(x => `<button role="radio" aria-checked="${x === c}" class="${x === c ? 'on' : ''}" data-g="club" data-k="${keyOf(x)}"><b>${clubShort(x)}</b><small>${Math.round(x.max)}m</small></button>`).join('')}</div>` : ''}
      ${tapin ? '' : `<div class="gauge"><div class="gpow"><i id="gPow"></i>${ticks.map(m => `<u style="left:${(m / c.max * 100).toFixed(1)}%"><span>${m}</span></u>`).join('')}<s id="gIdeal" style="left:${(idealPower(c, R.ball, h, tg) * 100).toFixed(1)}%"></s><small>힘</small></div>
        <div class="gimp"><em style="left:${(50 - c.sweet * 50).toFixed(1)}%;width:${(c.sweet * 100).toFixed(1)}%"></em><i id="gImp"></i><small>임팩트</small></div></div>`}
      <div class="gmsgrow"><p class="gmsg" id="gMsg">${R.last || '흰 눈금에서 탭 → 가운데에서 한 번 더 탭'}</p>${R.prev && hasBall() ? `<button class="gmull" data-g="mull">멀리건</button>` : ''}</div>
      ${tapin ? `<button class="gswing" data-g="tapin">탭인 (1타)</button>` : `<button class="gswing" id="gSwing" data-g="swing" ${hasBall() ? '' : 'disabled'}>${hasBall() ? '스윙' : '공이 없어요'}</button>`}
      ${hasBall() ? '' : '<p class="gnote warn">운동하면 1분에 공 1개. 이 자리에서 이어서 칠 수 있어요.</p>'}
    </div>`;
    ui = { phase: 'ready', c, h, wind, t0: 0, p: 0, q: null, pose: putt ? PUTT(0) : K.addr };
    const svg = $('#gMap svg'); if (svg && !tapin) svg.addEventListener('click', mapTap);
  }
  const aimTxt = a => a ? `조준 ${a > 0 ? '오른쪽' : '왼쪽'} ${Math.abs(a)}°` : '';
  const LIE = { tee: '티', fairway: '페어웨이', rough: '러프', bunker: '벙커', green: '그린', water: '물', ob: 'OB' };
  // 지도를 탭하면 그 지점을 목표로: 조준 방향과 '딱 맞는 힘' 눈금이 바뀜 (퍼팅은 방향만)
  function mapTap(e) {
    if (!ui || ui.phase !== 'ready') return;
    const svg = e.currentTarget, pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const m = pt.matrixTransform(svg.getScreenCTM().inverse()), R = G.round, h = ui.h, b = R.ball;
    const t = { x: m.x, y: -m.y }, d = Math.hypot(t.x - b.x, t.y - b.y); if (d < 1) return;
    const pin = Math.atan2(h.dx - b.x, h.len - b.y), dir = Math.atan2(t.x - b.x, t.y - b.y);
    let a = (dir - pin) * 180 / Math.PI; a = ((a + 540) % 360) - 180;
    R.aim = Math.round(clamp(a, -40, 40) * 10) / 10; R.target = ui.c.id === 'putter' ? null : t; host.save(); play();
  }
  // 위에서 본 홀 지도 (볼~핀 구간에 맞춰 확대)
  let view = null;
  function mapSVG(h, R, wind = { x: 0, y: 0, sp: 0 }, putt = false) {
    const b = R.ball, onGreen = b.lie === 'green';
    const y0 = onGreen ? h.len - 22 : Math.max(-12, Math.min(b.y - 25, h.len - 120)), y1 = onGreen ? h.len + 16 : h.len + 28;
    const span = y1 - y0, wv = Math.max(60, span * 0.42), xc = onGreen ? h.dx : (b.x + h.dx) / 2;
    const vb = `${(xc - wv / 2).toFixed(1)} ${(-y1).toFixed(1)} ${wv.toFixed(1)} ${span.toFixed(1)}`;
    const ty = y => (-y).toFixed(1), sw = Math.max(0.6, span / 220);
    view = { sw, span };
    const band = (ya, yb, half) => { const ys = []; for (let y = ya; y < yb; y += 20) ys.push(y); ys.push(yb); return ys.map(y => [cx(h, y) - half, y]).concat(ys.slice().reverse().map(y => [cx(h, y) + half, y])); };
    const poly = pts => pts.map(([x, y]) => x.toFixed(1) + ',' + ty(y)).join(' ');
    const curvy = (ya, yb, ex = 0) => { const ys = []; for (let y = ya; y < yb; y += 8) ys.push(y); ys.push(yb); return ys.map(y => [cx(h, y) - fwHalf(h, y) - ex, y]).concat(ys.slice().reverse().map(y => [cx(h, y) + fwHalf(h, y) + ex, y])); };
    // 페어웨이: 바깥 '퍼스트 컷' 띠 + 줄무늬
    const fw = h.w ? `<polygon class="cut" points="${poly(curvy(h.f0 - 3, h.len - h.gr + 2, 3))}"/><polygon fill="url(#gfw)" points="${poly(curvy(h.f0, h.len - h.gr))}"/>` : '';
    // 벙커: 불규칙한 모양 + 턱(위쪽 그림자)
    const blob = (x, y, r, k) => { const n = 9, pts = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, rr = r * (0.82 + 0.28 * Math.abs(Math.sin(k * 1.7 + i * 2.3))); pts.push([x + Math.cos(a) * rr * 1.12, y + Math.sin(a) * rr * 0.9]); }
      let d = ''; pts.forEach((p, i) => { const n1 = pts[(i + 1) % n], m = [(p[0] + n1[0]) / 2, (p[1] + n1[1]) / 2]; d += (i ? ' Q' : 'M' + (((pts[n - 1][0] + p[0]) / 2).toFixed(1)) + ' ' + ty((pts[n - 1][1] + p[1]) / 2) + ' Q') + p[0].toFixed(1) + ' ' + ty(p[1]) + ' ' + m[0].toFixed(1) + ' ' + ty(m[1]); }); return d + 'Z'; };
    const half = Math.max(h.w / 2, 20) + 32;
    // 나무: OB 바깥에 결정적으로 흩뿌림
    let trees = '', s = (R.hole + 1) * 9301;
    const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let y = -10; y < h.len + 40; y += 16) for (const side of [-1, 1]) { if (side === h.sea) continue; const x = cx(h, y) + side * (half + 6 + rnd() * 14), r = 4 + rnd() * 3, yy = y + rnd() * 8; trees += `<ellipse cx="${(x + r * 0.45).toFixed(1)}" cy="${ty(yy - r * 0.45)}" rx="${(r * 1.05).toFixed(1)}" ry="${(r * 0.8).toFixed(1)}" class="tsh"/><circle cx="${x.toFixed(1)}" cy="${ty(yy)}" r="${r.toFixed(1)}" fill="url(#gtree)"/>`; }
    const sea = h.sea ? (() => { const e = half + 8, pts = (o, w) => { const L = [], Rr = []; for (let y = -60; y <= h.len + 90; y += 20) { const x = cx(h, y) + h.sea * (e + o + 3 * Math.sin(y / 31)); L.push([x, y]); Rr.push([x + h.sea * w, y]); } return L.concat(Rr.reverse()); };
      return `<polygon class="beach" points="${poly(pts(0, 14))}"/><polygon fill="url(#gsea)" points="${poly(pts(12, 400))}"/><polygon fill="url(#gwave)" opacity=".5" points="${poly(pts(12, 400))}"/><polyline class="foam" points="${poly(pts(12, 0).slice(0, pts(12, 0).length / 2))}"/>`; })() : '';
    // 그린까지 거리 표시(100·150·200m)
    const marks = [100, 150, 200].filter(m => h.len - m > 10 && (h.len - m) > b.y + 20 && h.w).map(m => { const y = h.len - m; return `<circle cx="${(cx(h, y) + h.w / 2 - 3).toFixed(1)}" cy="${ty(y)}" r="${(sw * 1.6).toFixed(2)}" class="mk"/><text x="${(cx(h, y) + h.w / 2 - 6).toFixed(1)}" y="${ty(y - sw)}" font-size="${(sw * 5).toFixed(1)}" class="mkt" text-anchor="end">${m}</text>`; }).join('');
    const fs = onGreen ? 0.3 : 1;
    const trail = R.trail ? `<path class="trail" d="M${R.trail[0].toFixed(1)} ${ty(R.trail[1])} L${b.x.toFixed(1)} ${ty(b.y)}" stroke-width="${sw * 1.3}"/>` : '';
    return `<svg viewBox="${vb}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${R.hole + 1}번 홀 지도">
      <defs><pattern id="gfw" width="200" height="16" patternUnits="userSpaceOnUse"><rect width="200" height="8" fill="#86b863"/><rect y="8" width="200" height="8" fill="#78a957"/></pattern>
        <pattern id="grf" width="9" height="9" patternUnits="userSpaceOnUse"><rect width="9" height="9" fill="#4f7d45"/><circle cx="2" cy="3" r=".9" fill="#5a8a4e"/><circle cx="6.5" cy="7" r=".8" fill="#44713c"/><circle cx="7" cy="1.5" r=".6" fill="#5a8a4e"/></pattern>
        <pattern id="ggm" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill="#ffffff10"/></pattern>
        <pattern id="gwave" width="14" height="6" patternUnits="userSpaceOnUse"><path d="M0 3 q3.5 -2 7 0 t7 0" stroke="#ffffff55" stroke-width=".5" fill="none"/></pattern>
        <radialGradient id="gtree" cx=".35" cy=".35" r=".75"><stop offset="0" stop-color="#4b7d4c"/><stop offset=".7" stop-color="#2a4f31"/><stop offset="1" stop-color="#1f3d26"/></radialGradient>
        <radialGradient id="gsand" cx=".4" cy=".4" r=".7"><stop offset="0" stop-color="#f6ead0"/><stop offset="1" stop-color="#dcc994"/></radialGradient>
        <radialGradient id="gbl" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#c9d0d9"/></radialGradient>
        <radialGradient id="ggr"><stop offset="0.75" stop-color="#a6d57f"/><stop offset="1" stop-color="#8cc06a"/></radialGradient>
        <linearGradient id="gwt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5aa3cf"/><stop offset="1" stop-color="#3f7fab"/></linearGradient>
        <linearGradient id="gsea" x1="${h.sea < 0 ? 1 : 0}" y1="0" x2="${h.sea < 0 ? 0 : 1}" y2="0"><stop offset="0" stop-color="#6fb7d6"/><stop offset=".25" stop-color="#3d86b4"/><stop offset="1" stop-color="#245c86"/></linearGradient></defs>
      <rect class="ob" x="${(xc - wv).toFixed(1)}" y="${(-y1 - 50).toFixed(1)}" width="${(wv * 2).toFixed(1)}" height="${(span + 100).toFixed(1)}"/>
      ${sea}${trees}<polygon fill="url(#grf)" points="${poly(band(-15, h.len + 35, half))}"/>${fw}
      ${h.wt.map(([x0, x1, a, z]) => `<rect class="wrim" x="${x0 - 1}" y="${ty(z + 1)}" width="${x1 - x0 + 2}" height="${z - a + 2}" rx="9"/><rect fill="url(#gwt)" x="${x0}" y="${ty(z)}" width="${x1 - x0}" height="${z - a}" rx="8"/><rect fill="url(#gwave)" x="${x0}" y="${ty(z)}" width="${x1 - x0}" height="${z - a}" rx="8"/>`).join('')}
      ${h.bk.map(([x, y, r], i) => `<path class="blip" d="${blob(x, y + r * 0.12, r * 1.06, i + R.hole)}"/><path fill="url(#gsand)" d="${blob(x, y, r, i + R.hole)}"/>`).join('')}
      <circle class="fr" cx="${h.dx}" cy="${ty(h.len)}" r="${h.gr + 2.5}"/><circle fill="url(#ggr)" cx="${h.dx}" cy="${ty(h.len)}" r="${h.gr}"/><circle fill="url(#ggm)" cx="${h.dx}" cy="${ty(h.len)}" r="${h.gr}"/>
      <rect class="teebox" x="-5" y="${ty(6)}" width="10" height="8" rx="2"/><circle class="tm" cx="-3.5" cy="${ty(3)}" r="0.9"/><circle class="tm" cx="3.5" cy="${ty(3)}" r="0.9"/>
      ${putt && h.slope && h.slope.m > 0.008 ? slopeMarks(h) : ''}${marks}${trail}
      ${R.target ? `<g class="tgt" transform="translate(${R.target.x.toFixed(1)} ${ty(R.target.y)})"><circle r="${(sw * 4).toFixed(2)}" stroke-width="${(sw * 0.7).toFixed(2)}"/><path d="M${-sw * 6} 0h${sw * 3}M${sw * 3} 0h${sw * 3}M0 ${-sw * 6}v${sw * 3}M0 ${sw * 3}v${sw * 3}" stroke-width="${(sw * 0.7).toFixed(2)}"/></g>` : ''}
      ${(() => { const d = Math.hypot(h.dx - b.x, h.len - b.y), a = Math.atan2(h.dx - b.x, h.len - b.y) + (R.aim || 0) * Math.PI / 180, L = R.target ? Math.hypot(R.target.x - b.x, R.target.y - b.y) : d; return `<line class="aimline" id="gAimLine" x1="${b.x.toFixed(1)}" y1="${ty(b.y)}" x2="${(b.x + Math.sin(a) * L).toFixed(1)}" y2="${ty(b.y + Math.cos(a) * L)}" stroke-width="${sw}"/>`; })()}
      <circle class="land" id="gLand" cx="${b.x.toFixed(1)}" cy="${ty(b.y)}" r="${(onGreen ? 0.6 : sw * 5).toFixed(2)}" stroke-width="${(sw * 0.8).toFixed(2)}" opacity="0"/>
      <g class="pin"><circle cx="${h.dx}" cy="${ty(h.len)}" r="${(onGreen ? 0.25 : 1)}" class="cup"/><line x1="${h.dx}" y1="${ty(h.len)}" x2="${h.dx}" y2="${ty(h.len + 12 * fs)}" stroke-width="${sw * 0.9}"/><path class="flag" d="M${h.dx} ${ty(h.len + 12 * fs)} l${(wind.x < 0 ? -7 : 7) * fs} ${2.2 * fs} l${(wind.x < 0 ? 7 : -7) * fs} ${2.2 * fs}z"/></g>
      <ellipse class="shadow" id="gShadow" cx="${b.x.toFixed(1)}" cy="${ty(b.y)}" rx="${Math.max(0.3, sw * 2)}" ry="${Math.max(0.2, sw * 1.2)}"/>
      <circle class="ball" id="gBall" fill="url(#gbl)" cx="${b.x.toFixed(1)}" cy="${ty(b.y)}" r="${Math.max(0.35, sw * 2.2)}"/>
    </svg>`;
  }

  // 그린 경사: 낮은 쪽을 향한 화살표 무늬
  function slopeMarks(h) {
    const a = Math.atan2(h.slope.x, h.slope.y) * 180 / Math.PI; let o = '';
    for (const [ox, oy] of [[-6, -6], [0, -6], [6, -6], [-6, 0], [6, 0], [-6, 6], [0, 6], [6, 6]]) if (Math.hypot(ox, oy) < h.gr - 2) o += `<path class="slp" transform="translate(${(h.dx + ox).toFixed(1)} ${(-(h.len + oy)).toFixed(1)}) rotate(${(a + 180).toFixed(0)})" d="M-1 -0.6 L0 0.6 L1 -0.6"/>`;
    return o;
  }
  // 게이지: 힘은 0→100→0 왕복(1.5초, 백스윙도 함께), 임팩트 바는 한 번 지나감
  const impDur = () => ui.c.id === 'driver' ? 800 : ui.c.id === 'putter' ? 1000 : 950; // 한쪽 끝→다른 쪽 끝 시간
  const impPos = ts => { const u = ((ts - ui.t0) / impDur()) % 2; return u <= 1 ? u : 2 - u; };
  function landing(p) { // 지금 힘이면 떨어질 곳 (바람·빗맞음 제외)
    const R = G.round, h = ui.h, b = R.ball, a = Math.atan2(h.dx - b.x, h.len - b.y) + (R.aim || 0) * Math.PI / 180, D = ui.c.max * p;
    return { x: b.x + Math.sin(a) * D, y: b.y + Math.cos(a) * D };
  }
  function loop(ts) {
    if (!ui) return;
    if (ui.phase === 'power') {
      const u = ((ts - ui.t0) / 1500) % 2; ui.p = u <= 1 ? u : 2 - u;
      const el = $('#gPow'); if (el) el.style.width = (ui.p * 100).toFixed(1) + '%';
      const L = landing(ui.p), ring = $('#gLand'); if (ring) { ring.setAttribute('cx', L.x.toFixed(1)); ring.setAttribute('cy', (-L.y).toFixed(1)); ring.setAttribute('opacity', '1'); }
      drawGolfer(ui.c.id === 'putter' ? PUTT(-ui.p) : mix(K.addr, K.top, ease(ui.p)));
    } else if (ui.phase === 'impact') { // 힘 게이지처럼 왼쪽↔오른쪽 왕복, 탭할 때까지 계속
      const el = $('#gImp'); if (el) el.style.left = (impPos(ts) * 100).toFixed(1) + '%';
    }
    raf = requestAnimationFrame(loop);
  }
  function tapSwing() {
    if (!ui || !hasBall()) return;
    if (ui.phase === 'ready') { ui.phase = 'power'; ui.t0 = performance.now(); $('#gSwing').textContent = '힘 정하기'; raf = requestAnimationFrame(loop); }
    else if (ui.phase === 'power') { ui.phase = 'impact'; ui.t0 = performance.now(); ui.pose = ui.c.id === 'putter' ? PUTT(-ui.p) : mix(K.addr, K.top, ease(ui.p)); $('#gSwing').textContent = '임팩트!'; }
    else if (ui.phase === 'impact') { const el = $('#gImp'); ui.q = impPos(performance.now()); if (el) el.style.left = (ui.q * 100) + '%'; fire(); }
  }
  // 다운스윙 → 임팩트 → 피니시 (임팩트 순간에 콜백)
  function swingAnim(onImpact, done) {
    const putter = ui.c.id === 'putter', from = ui.pose, impK = putter ? PUTT(0) : K.imp, finK = putter ? PUTT(0.9) : K.fin;
    if (still()) { drawGolfer(finK); onImpact(); return done(); }
    const t0 = performance.now(), d1 = putter ? 220 : 160, d2 = putter ? 260 : 380; let hit = false;
    const st = ts => {
      const t = ts - t0;
      if (t < d1) drawGolfer(mix(from, impK, ease(t / d1)));
      else { if (!hit) { hit = true; onImpact(); } drawGolfer(mix(impK, finK, ease(Math.min(1, (t - d1) / d2)))); }
      if (t < d1 + d2) requestAnimationFrame(st); else done();
    };
    if (!putter) snd('swing');
    requestAnimationFrame(st);
  }
  // 샷 처리: 공 1개 쓰고, 결과 위치·벌타·홀아웃
  function fire() {
    cancelAnimationFrame(raf);
    const R = G.round, h = ui.h, from = { ...R.ball }, c = ui.c;
    ui.phase = 'flight';
    R.prev = { ball: from, cur: R.cur, putts: R.putts, stats: { ...R.stats }, trail: R.trail, aim: R.aim, target: R.target, clubSel: R.clubSel }; // 멀리건용
    const ring = $('#gLand'); if (ring) ring.setAttribute('opacity', '0');
    const res = shoot({ ball: R.ball, h, c, power: Math.max(0.03, ui.p), impact: ui.q, aim: R.aim || 0, wind: ui.wind, stats: G.stats });
    useBall(); R.cur++;
    if (c.id !== 'putter' && res.miss > 0.5) R.stats.lat++;
    if (c.id === 'driver' && res.D < 180) R.stats.short++;
    if (c.id === 'putter') R.putts++;
    let msg, toast = null;
    const pen = res.to.lie === 'water' || res.to.lie === 'ob';
    if (res.holed) msg = '들어갔어요!';
    else if (pen) { useBall(); R.cur++; msg = (res.to.lie === 'water' ? '물에 빠졌어요' : 'OB') + ' · 벌타 1타'; toast = { t: res.to.lie === 'water' ? '풍덩!' : 'OB', k: 'bad' }; }
    else {
      const left = Math.hypot(h.dx - res.to.x, h.len - res.to.y);
      msg = `${Math.round(res.D)}m · ${res.miss === 0 ? '정타 · ' : ''}${LIE[res.to.lie]} · 남은 ${left < 30 ? left.toFixed(1) : Math.round(left)}m`;
      if (res.to.lie === 'green' && from.lie !== 'green') toast = { t: left < 3 ? '버디 찬스!' : '나이스 온!', k: 'good' };
      else if (res.to.lie === 'bunker') toast = { t: '벙커', k: 'bad' };
      else if (res.miss === 0 && c.id !== 'putter') toast = { t: '정타!', k: 'good' };
    }
    swingAnim(() => { snd(c.id === 'putter' ? 'putt' : 'hit'); buzz(18); const t = $('#gTee'); if (t) t.style.opacity = '0'; },
      () => flight(from, res.holed ? { x: h.dx, y: h.len } : res.to, c, () => {
        if (res.holed) { snd('cup'); return holeOut(); }
        if (pen) R.ball = from.lie === 'tee' ? { x: 0, y: 0, lie: 'tee' } : from; else R.ball = res.to;
        R.trail = [from.x, from.y]; R.last = msg; R.toast = toast; R.target = null; R.aim = 0; R.clubSel = null; host.save(); play();
      }));
  }
  // 공 비행: 포물선으로 날아가 떨어진 뒤 지형에 따라 굴러감 (퍼팅은 처음부터 굴러감)
  const CARRY = { green: 0.84, fairway: 0.86, tee: 0.88, rough: 0.95, bunker: 1, water: 1, ob: 1, hole: 0.9 };
  function flight(a, b, c, done) {
    const ball = $('#gBall'), sh = $('#gShadow'); if (!ball || still()) return done();
    const D = Math.hypot(b.x - a.x, b.y - a.y), putt = c.id === 'putter', lieK = lie(ui.h, b.x, b.y);
    const cf = putt ? 0 : CARRY[lieK] || 0.9, m = { x: a.x + (b.x - a.x) * cf, y: a.y + (b.y - a.y) * cf };
    const fly = putt ? 0 : Math.min(1800, 650 + D * cf * 4.5), roll = putt ? 450 + D * 55 : (1 - cf) * D > 2 ? 420 : 0;
    const apex = putt ? 0 : { driver: 0.16, iron: 0.2, approach: 0.3 }[c.id] * D * cf;
    const r0 = +ball.getAttribute('r'), t0 = performance.now();
    const put = (x, y, z) => { sh.setAttribute('cx', x.toFixed(2)); sh.setAttribute('cy', (-y).toFixed(2)); ball.setAttribute('cx', x.toFixed(2)); ball.setAttribute('cy', (-y - z * 0.45).toFixed(2)); ball.setAttribute('r', (r0 * (1 + z / Math.max(20, D * 0.25))).toFixed(2)); };
    let landed = false;
    const st = ts => {
      const t = ts - t0;
      if (t < fly) { const u = t / fly; put(a.x + (m.x - a.x) * u, a.y + (m.y - a.y) * u, apex * 4 * u * (1 - u)); }
      else { if (!landed && !putt) { landed = true; snd('land'); } const u = roll ? Math.min(1, (t - fly) / roll) : 1, e = 1 - Math.pow(1 - u, 2.4); put(m.x + (b.x - m.x) * e, m.y + (b.y - m.y) * e, 0); }
      if (t < fly + roll) requestAnimationFrame(st); else setTimeout(done, putt ? 120 : 220);
    };
    requestAnimationFrame(st);
  }
  // 멀리건: 방금 샷을 없던 일로 (타수는 되돌리고, 공은 이미 썼으므로 그대로)
  function mulligan() {
    const R = G.round, p = R.prev; if (!p || !hasBall()) return;
    Object.assign(R, { ball: p.ball, cur: p.cur, putts: p.putts, stats: p.stats, trail: p.trail, aim: p.aim, target: p.target, clubSel: p.clubSel, prev: null });
    R.mull = (R.mull || 0) + 1; R.last = '멀리건 · 같은 자리에서 다시 쳐요'; host.save(); play();
  }
  function tapIn() { if (!hasBall()) return; useBall(); G.round.cur++; G.round.putts++; G.round.last = '탭인'; snd('cup'); holeOut(); }

  // 홀 아웃 → 결과
  const NAMEOF = d => ({ '-3': '앨버트로스', '-2': '이글', '-1': '버디', 0: '파', 1: '보기', 2: '더블 보기', 3: '트리플 보기' }[d] || (d < -3 ? '홀인원' : `+${d}`));
  function holeOut() {
    const R = G.round, h = hole(), n = R.cur, d = n - h.par;
    if (R.putts >= 3) R.stats.putts3++;
    R.strokes.push(n); G.holesTotal++;
    const done = R.strokes.length >= LINKS.holes.length;
    const tot = R.strokes.reduce((s, x) => s + x, 0), par = LINKS.holes.slice(0, R.strokes.length).reduce((s, x) => s + x.par, 0);
    const k = n === 1 || d <= -1 ? 'great' : d === 0 ? 'par' : 'over';
    G.round.prev = null;
    const confetti = k === 'great' && !still() ? `<div class="gconf" aria-hidden="true">${Array.from({ length: 28 }, (_, i) => `<i style="left:${(i * 37) % 100}%;animation-delay:${(i % 7) * 0.08}s;background:${['#cdf24a', '#ff8a78', '#8fd0ff', '#ffd59a'][i % 4]}"></i>`).join('')}</div>` : '';
    $('#golf').innerHTML = `${confetti}<div class="gin center gholeres ${k}"><div class="gav big">${stageSVG('green', false, false, k === 'over' ? K.addr : k === 'par' ? K.fin : K.cheer)}</div><small class="gk">${R.hole + 1}번 홀 · 파 ${h.par}</small><h1 class="gres">${n === 1 ? '홀인원' : NAMEOF(d)}</h1><p class="gdim">${n}타 · 합계 ${tot}타 (${fmtPar(tot - par)})</p>
      <div class="gmini">${LINKS.holes.map((x, i) => { const s = R.strokes[i]; return `<i class="${s == null ? '' : s < x.par ? 'bd' : s > x.par ? 'bg' : 'pr'}${i === R.hole ? ' now' : ''}">${s ?? ''}</i>`; }).join('')}</div>
      <div class="gcol"><button class="gbtn" data-g="${done ? 'finish' : 'next'}">${done ? '라운드 결과' : `${R.hole + 2}번 홀로`}</button><button class="gbtn ghost" data-g="home">투어 홈</button></div>
      <p class="gnote">남은 공 ${ballsTxt()}</p></div>`;
    host.save();
  }
  function nextHole() { const R = G.round; R.hole++; R.cur = 0; R.putts = 0; R.ball = { x: 0, y: 0, lie: 'tee' }; R.aim = 0; R.trail = null; R.last = null; R.prev = null; R.target = null; R.clubSel = null; host.save(); play(); }
  function finish() {
    const R = G.round, total = R.strokes.reduce((s, x) => s + x, 0), par = parOf(LINKS), tip = caddie(R.stats, G.stats);
    G.rounds = (G.rounds || []).concat([{ date: todayStr(), course: 'links', holes: R.strokes.length, total, par, strokes: R.strokes, mull: R.mull || 0 }]).slice(-50);
    G.round = null; host.save();
    const cell = (a, b) => LINKS.holes.slice(a, b).map((h, i) => { const s = R.strokes[a + i], d = s - h.par; return `<td class="${d < 0 ? 'bd' : d > 0 ? 'bg' : ''}">${s}</td>`; }).join('');
    $('#golf').innerHTML = `<div class="gin"><div class="gbar"><button class="gx" data-g="home">투어</button><b>라운드 결과</b><span class="gballs">공 <b>${ballsTxt()}</b></span></div>
      <div class="center"><h1 class="gres">${total}타</h1><p class="gdim">${LINKS.name} 18홀 · 파 ${par} (${fmtPar(total - par)})${best() === total ? ' · 베스트!' : ''}${R.mull ? ` · 멀리건 ${R.mull}번` : ''}</p></div>
      <div class="gsc"><table><tr><th>홀</th>${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<th>${n}</th>`).join('')}</tr><tr><th>파</th>${LINKS.holes.slice(0, 9).map(h => `<td>${h.par}</td>`).join('')}</tr><tr><th>타</th>${cell(0, 9)}</tr></table>
        <table><tr><th>홀</th>${[10, 11, 12, 13, 14, 15, 16, 17, 18].map(n => `<th>${n}</th>`).join('')}</tr><tr><th>파</th>${LINKS.holes.slice(9).map(h => `<td>${h.par}</td>`).join('')}</tr><tr><th>타</th>${cell(9, 18)}</tr></table></div>
      <section class="gcard caddie"><small>캐디</small><p>${tip.t}</p>${tip.ex.length ? `<div class="gex">${tip.ex.map(id => `<span>${SC.EX[id].name}</span>`).join('')}</div><button class="gbtn" data-g="workout">운동하러 가기</button>` : ''}</section>
      <button class="gbtn ghost" data-g="home">투어 홈</button></div>`;
  }

  function onClick(e) {
    const t = e.target.closest('[data-g]'); if (!t) return;
    const a = t.dataset.g;
    if (a === 'close') return close();
    if (a === 'home') return home();
    if (a === 'test') { G.test = !G.test; host.save(); return home(); }
    if (a === 'workout') { close(); return host.toWorkout(); }
    if (a === 'new') { if (G.round && !confirm('진행 중인 라운드를 그만두고 새로 시작할까요?')) return; G.round = newRound('links', todayStr()); host.save(); return play(); }
    if (a === 'resume') return play();
    if (a === 'next') return nextHole();
    if (a === 'finish') return finish();
    if (a === 'tapin') return tapIn();
    if (a === 'swing') return tapSwing();
    if (a === 'mull') return mulligan();
    if (a === 'club' && ui && ui.phase === 'ready') { G.round.clubSel = t.dataset.k; host.save(); return play(); }
    if ((a === 'aimL' || a === 'aimR') && ui && ui.phase === 'ready') {
      const R = G.round; R.aim = clamp(Math.round(((R.aim || 0) + (a === 'aimL' ? -1 : 1) * (ui.c.id === 'putter' ? 0.5 : 2)) * 10) / 10, -40, 40);
      $('#gAim').textContent = aimTxt(R.aim);
      const h = ui.h, b = R.ball, d = R.target ? Math.hypot(R.target.x - b.x, R.target.y - b.y) : Math.hypot(h.dx - b.x, h.len - b.y), base = Math.atan2(h.dx - b.x, h.len - b.y) + R.aim * Math.PI / 180, ln = $('#gAimLine');
      if (ln) { ln.setAttribute('x2', (b.x + Math.sin(base) * d).toFixed(1)); ln.setAttribute('y2', (-(b.y + Math.cos(base) * d)).toFixed(1)); }
    }
  }
  // 스페이스 키로도 스윙 (PC에서 시험용)
  document.addEventListener('keydown', e => { const el = $('#golf'); if (el && !el.hidden && e.key === ' ' && ui) { e.preventDefault(); tapSwing(); } });

  function attach(h) { host = h; }
  return Object.assign(api, { attach, open, close, award, summary, sync });
})();

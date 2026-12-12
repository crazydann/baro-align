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
  const COURSES = { links: LINKS };
  const parOf = c => c.holes.reduce((s, h) => s + h.par, 0);

  // 위치의 지형
  const cx = (h, y) => h.dx * clamp(y / h.len, 0, 1);
  function lie(h, x, y) {
    if (h.wt.some(([x0, x1, y0, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)) return 'water';
    const dp = Math.hypot(x - h.dx, y - h.len);
    if (dp <= h.gr) return 'green';
    if (h.bk.some(([bx, by, r]) => Math.hypot(x - bx, y - by) <= r)) return 'bunker';
    const off = Math.abs(x - cx(h, y));
    if (y < -15 || y > h.len + 35 || off > Math.max(h.w / 2, 20) + 32) return 'ob';
    if (h.w && off <= h.w / 2 && y >= h.f0 && y <= h.len - h.gr) return 'fairway';
    if (y <= 8 && Math.abs(x) <= 6) return 'tee';
    return 'rough';
  }

  /* ================= 클럽·샷 ================= */
  const NAMES = { driver: '드라이버', iron: '아이언', approach: '어프로치', putter: '퍼터' };
  // 클럽 고르기: 그린 위 퍼터, 70m 미만 어프로치, 파4·5 티샷 드라이버, 나머지 아이언(거리에 맞춘 번호)
  function club(ball, h, stats) {
    const d = Math.hypot(h.dx - ball.x, h.len - ball.y), L = ball.lie;
    if (L === 'green') return { id: 'putter', max: Math.max(8, Math.min(32, d * 2)), sweet: 0.10 + stats.stab * 0.0015 };
    let c;
    if (d < 70) c = { id: 'approach', max: 70, sweet: 0.10 + stats.acc * 0.0012 };
    else if (L === 'tee' && h.par >= 4) c = { id: 'driver', max: 150 + stats.dist * 1.2, sweet: 0.06 + stats.acc * 0.0010 };
    else {
      const top = 125 + stats.dist * 0.65; // 가장 긴 아이언 (비거리 40 → 151m, 75 → 174m)
      const max = clamp(Math.ceil(d * 1.08 / 10) * 10, 110, top);
      c = { id: 'iron', max, sweet: 0.08 + stats.acc * 0.0012, num: clamp(Math.round(9 - (max - 110) / 14), 3, 9) };
    }
    if (L === 'rough') c.max *= 0.85;
    if (L === 'bunker') { c.max *= 0.65; c.sweet = Math.max(0.04, c.sweet - 0.03); }
    return c;
  }
  const clubLabel = c => c.id === 'iron' ? `${c.num}번 아이언` : NAMES[c.id];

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
  const idealPower = (c, ball, h) => clamp(Math.hypot(h.dx - ball.x, h.len - ball.y) / c.max, 0.05, 1);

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

  const api = { ballsFor, grant, entryKey, target, stepStats, COURSES, LINKS, parOf, lie, club, clubLabel, shoot, windFor, idealPower, newRound, caddie, NAMES };
  if (typeof document === 'undefined') return api;

  /* ================================================================
     화면 (브라우저)
     ================================================================ */
  let host = null, G = null, ui = null, raf = 0;
  const $ = s => document.querySelector(s);
  const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  // 앱 상태(S.golf)를 준비하고 공 지급·능력치 갱신
  function sync() {
    const S = host.state();
    if (!S.golf) S.golf = { balls: 0, paid: [], started: false, stats: null, week: null, round: null, rounds: [], holesTotal: 0, log: [] };
    G = S.golf;
    const t = todayStr(), got = grant(G, S.history, t, S.demo);
    G.stats = stepStats(G.stats, target(S.history, S.checks, t), t);
    const mon = (() => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.toISOString().slice(0, 10); })();
    if (!G.week || G.week.mon !== mon) G.week = { mon, dist: G.stats.dist, acc: G.stats.acc, stab: G.stats.stab };
    host.save();
    return got;
  }
  // 운동 결과 화면용: 이번 운동으로 받은 공 (지급까지 처리)
  function award() { return host ? sync() : 0; } // 운동 결과 화면: 이번에 받은 공
  function summary() { if (!host) return null; sync(); return { balls: G.balls, round: G.round, best: best(), holes: G.holesTotal }; }
  const best = () => { const r = (G.rounds || []).filter(x => x.holes === 18); return r.length ? Math.min(...r.map(x => x.total)) : null; };

  function open() {
    sync();
    let el = $('#golf');
    if (!el) { el = document.createElement('section'); el.id = 'golf'; el.className = 'golf'; document.body.appendChild(el); el.addEventListener('click', onClick); }
    el.hidden = false; document.body.style.overflow = 'hidden';
    home();
  }
  function close() { cancelAnimationFrame(raf); ui = null; const el = $('#golf'); if (el) { el.hidden = true; el.innerHTML = ''; } document.body.style.overflow = ''; host.refresh(); }

  /* ---------- 투어 홈 ---------- */
  const STAT = [['dist', '비거리'], ['acc', '정확도'], ['stab', '안정감']];
  function home() {
    cancelAnimationFrame(raf); ui = null;
    const r = G.round, c = LINKS, b = best(), wk = G.week || {};
    const recent = (G.rounds || []).slice(-5), avg = recent.length ? (recent.reduce((s, x) => s + x.total / x.holes, 0) / recent.length).toFixed(2) : null;
    $('#golf').innerHTML = `<div class="gin">
      <div class="gbar"><button class="gx" data-g="close">나가기</button><b>바로 투어</b><span class="gballs">공 <b>${G.balls}</b></span></div>
      <section class="gcard me"><small>내 골퍼</small>
        ${STAT.map(([k, n]) => { const d = G.stats[k] - (wk[k] ?? G.stats[k]); return `<div class="gstat"><span>${n}</span><i><em style="width:${G.stats[k]}%"></em></i><b>${G.stats[k]}</b><small class="${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d > 0 ? '▲' + d : d < 0 ? '▼' + -d : ''}</small></div>`; }).join('')}
        <p class="gnote">실제 운동과 주간 체크로만 올라가요</p></section>
      <section class="gcard course"><small>코스</small><h2>${c.name} 18홀</h2><p>파 ${parOf(c)} · ${c.holes.reduce((s, h) => s + h.len, 0).toLocaleString()}m</p>
        ${r ? `<button class="gbtn" data-g="resume">이어하기 · ${r.hole + 1}번 홀</button><button class="gbtn ghost" data-g="new">새 라운드</button>` : `<button class="gbtn" data-g="new">라운드 시작</button>`}
        ${G.balls < 4 ? `<p class="gnote warn">공이 부족해요. 운동하면 1분에 1개씩 받아요.</p>` : ''}</section>
      <div class="gnums"><div><b>${b ?? '–'}</b><span>18홀 베스트</span></div><div><b>${G.holesTotal}</b><span>누적 홀</span></div><div><b>${avg ?? '–'}</b><span>홀당 평균 타수</span></div></div>
      ${(G.rounds || []).length ? `<section class="gcard"><small>최근 라운드</small>${G.rounds.slice(-5).reverse().map(x => `<div class="grow"><span>${x.date.slice(5).replace('-', '/')} · ${x.holes}홀</span><b>${x.total}타 <small>${fmtPar(x.total - x.par)}</small></b></div>`).join('')}</section>` : ''}
    </div>`;
  }
  const fmtPar = d => d === 0 ? 'E' : (d > 0 ? '+' : '') + d;

  /* ---------- 홀 화면 ---------- */
  const hole = () => LINKS.holes[G.round.hole];
  function play() {
    const R = G.round, h = hole(), wind = windFor(h, R.hole, R.seed), c = club(R.ball, h, G.stats);
    const dist = Math.hypot(h.dx - R.ball.x, h.len - R.ball.y);
    const tot = R.strokes.reduce((s, x) => s + x, 0), parSoFar = LINKS.holes.slice(0, R.strokes.length).reduce((s, x) => s + x.par, 0);
    $('#golf').innerHTML = `<div class="gin play-g">
      <div class="gbar"><button class="gx" data-g="home">투어</button><b>${R.hole + 1}번 홀 · 파 ${h.par} · ${h.len}m</b><span class="gballs">공 <b id="gBalls">${G.balls}</b></span></div>
      <div class="gsub"><span>${R.strokes.length ? `${tot}타 (${fmtPar(tot - parSoFar)})` : '첫 홀'}</span><span>이번 홀 ${R.cur}타</span></div>
      <div class="gmap" id="gMap">${mapSVG(h, R)}</div>
      <div class="ginfo"><div><small>남은 거리</small><b>${dist < 30 ? dist.toFixed(1) : Math.round(dist)}m</b></div><div><small>클럽</small><b>${clubLabel(c)}</b></div>
        <div><small>바람</small><b>${c.id === 'putter' || !wind.sp ? '–' : `<span class="warr" style="transform:rotate(${wind.dir * 45}deg)">↑</span> ${wind.sp}m/s`}</b></div><div><small>위치</small><b>${LIE[R.ball.lie] || ''}</b></div></div>
      <div class="gaim"><button data-g="aimL" aria-label="왼쪽으로 조준">◀</button><span id="gAim">조준 ${R.aim ? (R.aim > 0 ? '오른쪽 ' : '왼쪽 ') + Math.abs(R.aim) + '°' : '가운데'}</span><button data-g="aimR" aria-label="오른쪽으로 조준">▶</button></div>
      <div class="gauge"><div class="gpow"><i id="gPow"></i><s style="left:${(idealPower(c, R.ball, h) * 100).toFixed(1)}%"></s><small>힘</small></div>
        <div class="gimp"><em style="left:${(50 - c.sweet * 50).toFixed(1)}%;width:${(c.sweet * 100).toFixed(1)}%"></em><i id="gImp"></i><small>임팩트</small></div></div>
      <p class="gmsg" id="gMsg">${R.last || '탭해서 힘을 정하고, 한 번 더 탭해서 가운데를 맞혀요'}</p>
      ${dist <= 1 && R.ball.lie === 'green' ? `<button class="gswing" data-g="tapin">탭인 (1타)</button>` : `<button class="gswing" id="gSwing" data-g="swing" ${G.balls < 1 ? 'disabled' : ''}>${G.balls < 1 ? '공이 없어요' : '스윙'}</button>`}
      ${G.balls < 1 ? '<p class="gnote warn">운동하면 1분에 공 1개. 이 자리에서 이어서 칠 수 있어요.</p>' : ''}
    </div>`;
    ui = { phase: 'ready', c, h, wind, t0: 0, p: 0, q: null };
  }
  const LIE = { tee: '티', fairway: '페어웨이', rough: '러프', bunker: '벙커', green: '그린', water: '물', ob: 'OB' };

  // 위에서 본 홀 지도 (볼~핀 구간에 맞춰 확대)
  function mapSVG(h, R) {
    const b = R.ball, onGreen = b.lie === 'green';
    const y0 = onGreen ? h.len - 22 : Math.max(-12, Math.min(b.y - 25, h.len - 120)), y1 = onGreen ? h.len + 16 : h.len + 28;
    const span = y1 - y0, wv = Math.max(60, span * 0.42), xc = onGreen ? h.dx : (b.x + h.dx) / 2;
    const vb = `${(xc - wv / 2).toFixed(1)} ${(-y1).toFixed(1)} ${wv.toFixed(1)} ${span.toFixed(1)}`;
    const ty = y => (-y).toFixed(1);
    // 페어웨이 다각형
    let fw = '';
    // 양 끝을 정확히 포함한 띠 모양 (좌변 아래→위, 우변 위→아래)
    const band = (ya, yb, half) => { const ys = []; for (let y = ya; y < yb; y += 20) ys.push(y); ys.push(yb); return ys.map(y => [cx(h, y) - half, y]).concat(ys.slice().reverse().map(y => [cx(h, y) + half, y])); };
    if (h.w) fw = `<polygon class="fw" points="${band(h.f0, h.len - h.gr, h.w / 2).map(([x, y]) => x.toFixed(1) + ',' + ty(y)).join(' ')}"/>`;
    const rough = band(-15, h.len + 35, Math.max(h.w / 2, 20) + 32);
    const sw = Math.max(0.6, span / 220);
    const trail = R.trail ? `<line class="trail" x1="${R.trail[0].toFixed(1)}" y1="${ty(R.trail[1])}" x2="${b.x.toFixed(1)}" y2="${ty(b.y)}" stroke-width="${sw * 1.4}"/>` : '';
    return `<svg viewBox="${vb}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${R.hole + 1}번 홀 지도">
      <rect class="ob" x="${(xc - wv).toFixed(1)}" y="${(-y1 - 50).toFixed(1)}" width="${(wv * 2).toFixed(1)}" height="${(span + 100).toFixed(1)}"/>
      <polygon class="rough" points="${rough.map(([x, y]) => x.toFixed(1) + ',' + ty(y)).join(' ')}"/>${fw}
      ${h.wt.map(([x0, x1, a, z]) => `<rect class="wt" x="${x0}" y="${ty(z)}" width="${x1 - x0}" height="${z - a}" rx="6"/>`).join('')}
      ${h.bk.map(([x, y, r]) => `<circle class="bk" cx="${x}" cy="${ty(y)}" r="${r}"/>`).join('')}
      <circle class="gr" cx="${h.dx}" cy="${ty(h.len)}" r="${h.gr}"/>
      <rect class="teebox" x="-5" y="${ty(6)}" width="10" height="8" rx="2"/>
      ${trail}
      <line class="aimline" id="gAimLine" x1="${b.x.toFixed(1)}" y1="${ty(b.y)}" x2="${h.dx}" y2="${ty(h.len)}" stroke-width="${sw}"/>
      <g class="pin"><line x1="${h.dx}" y1="${ty(h.len)}" x2="${h.dx}" y2="${ty(h.len + (onGreen ? 4 : 12))}" stroke-width="${sw * 0.9}"/><path d="M${h.dx} ${ty(h.len + (onGreen ? 4 : 12))} l${onGreen ? 2.4 : 7} ${onGreen ? 0.8 : 2.2} l-${onGreen ? 2.4 : 7} ${onGreen ? 0.8 : 2.2}z"/><circle cx="${h.dx}" cy="${ty(h.len)}" r="${onGreen ? 0.25 : 1}" class="cup"/></g>
      <circle class="ball" id="gBall" cx="${b.x.toFixed(1)}" cy="${ty(b.y)}" r="${Math.max(0.35, sw * 2.2)}"/>
    </svg>`;
  }

  // 게이지: 힘은 0→100→0 왕복(1.5초), 임팩트 바는 한 번 지나감(0.9초)
  function loop(ts) {
    if (!ui) return;
    if (ui.phase === 'power') {
      const u = ((ts - ui.t0) / 1500) % 2; ui.p = u <= 1 ? u : 2 - u;
      const el = $('#gPow'); if (el) el.style.width = (ui.p * 100).toFixed(1) + '%';
    } else if (ui.phase === 'impact') {
      const u = (ts - ui.t0) / (ui.c.id === 'driver' ? 800 : 950);
      const el = $('#gImp'); if (el) el.style.left = (Math.min(1, u) * 100).toFixed(1) + '%';
      if (u >= 1.05) { ui.q = null; fire(); return; }
    }
    raf = requestAnimationFrame(loop);
  }
  function tapSwing() {
    if (!ui || G.balls < 1) return;
    if (ui.phase === 'ready') { ui.phase = 'power'; ui.t0 = performance.now(); $('#gSwing').textContent = '힘 정하기'; raf = requestAnimationFrame(loop); }
    else if (ui.phase === 'power') { ui.phase = 'impact'; ui.t0 = performance.now(); $('#gSwing').textContent = '임팩트!'; }
    else if (ui.phase === 'impact') { const el = $('#gImp'); ui.q = Math.min(1, (performance.now() - ui.t0) / (ui.c.id === 'driver' ? 800 : 950)); if (el) el.style.left = (ui.q * 100) + '%'; fire(); }
  }
  // 샷 처리: 공 1개 쓰고, 결과 위치·벌타·홀아웃
  function fire() {
    cancelAnimationFrame(raf);
    const R = G.round, h = ui.h, from = { ...R.ball };
    ui.phase = 'flight';
    const res = shoot({ ball: R.ball, h, c: ui.c, power: Math.max(0.03, ui.p), impact: ui.q, aim: R.aim || 0, wind: ui.wind, stats: G.stats });
    G.balls--; R.cur++;
    if (ui.c.id !== 'putter' && res.miss > 0.5) R.stats.lat++;
    if (ui.c.id === 'driver' && res.D < 180) R.stats.short++;
    if (ui.c.id === 'putter') R.putts++;
    let msg;
    if (res.holed) msg = '들어갔어요!';
    else if (res.to.lie === 'water' || res.to.lie === 'ob') { // 벌타 1타(공 1개): 친 자리에서 다시
      G.balls = Math.max(0, G.balls - 1); R.cur++;
      R.ball = from.lie === 'tee' ? { x: 0, y: 0, lie: 'tee' } : from; msg = (res.to.lie === 'water' ? '물에 빠졌어요' : 'OB') + ' · 벌타 1타';
    } else {
      R.ball = res.to;
      const left = Math.hypot(h.dx - R.ball.x, h.len - R.ball.y);
      msg = `${Math.round(res.D)}m · ${res.miss === 0 ? '정타! ' : ''}${LIE[R.ball.lie]} · 남은 ${left < 30 ? left.toFixed(1) : Math.round(left)}m`;
    }
    R.trail = [from.x, from.y]; R.last = msg;
    animateBall(from, res.holed ? { x: h.dx, y: h.len } : res.to, () => {
      if (res.holed) return holeOut();
      host.save(); play();
    });
  }
  function animateBall(a, b, done) {
    const el = $('#gBall'), t0 = performance.now(), dur = 700;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
    const step = ts => { const u = Math.min(1, (ts - t0) / dur), e = 1 - Math.pow(1 - u, 3); el.setAttribute('cx', (a.x + (b.x - a.x) * e).toFixed(2)); el.setAttribute('cy', (-(a.y + (b.y - a.y) * e)).toFixed(2)); if (u < 1) requestAnimationFrame(step); else done(); };
    requestAnimationFrame(step);
  }
  function tapIn() { if (G.balls < 1) return; G.balls--; G.round.cur++; G.round.putts++; G.round.last = '탭인'; holeOut(); }

  // 홀 아웃 → 결과
  const NAMEOF = d => ({ '-3': '앨버트로스', '-2': '이글', '-1': '버디', 0: '파', 1: '보기', 2: '더블 보기', 3: '트리플 보기' }[d] || (d < -3 ? '홀인원' : `+${d}`));
  function holeOut() {
    const R = G.round, h = hole(), n = R.cur;
    if (R.putts >= 3) R.stats.putts3++;
    R.strokes.push(n); G.holesTotal++;
    const done = R.strokes.length >= LINKS.holes.length;
    const tot = R.strokes.reduce((s, x) => s + x, 0), par = LINKS.holes.slice(0, R.strokes.length).reduce((s, x) => s + x.par, 0);
    $('#golf').innerHTML = `<div class="gin center"><small class="gk">${R.hole + 1}번 홀 · 파 ${h.par}</small><h1 class="gres">${n === 1 ? '홀인원' : NAMEOF(n - h.par)}</h1><p class="gdim">${n}타 · 합계 ${tot}타 (${fmtPar(tot - par)})</p>
      <div class="gcol"><button class="gbtn" data-g="${done ? 'finish' : 'next'}">${done ? '라운드 결과' : `${R.hole + 2}번 홀로`}</button><button class="gbtn ghost" data-g="home">투어 홈</button></div>
      <p class="gnote">남은 공 ${G.balls}개</p></div>`;
    host.save();
  }
  function nextHole() { const R = G.round; R.hole++; R.cur = 0; R.putts = 0; R.ball = { x: 0, y: 0, lie: 'tee' }; R.aim = 0; R.trail = null; R.last = null; host.save(); play(); }
  function finish() {
    const R = G.round, total = R.strokes.reduce((s, x) => s + x, 0), par = parOf(LINKS), tip = caddie(R.stats, G.stats);
    G.rounds = (G.rounds || []).concat([{ date: todayStr(), course: 'links', holes: R.strokes.length, total, par, strokes: R.strokes }]).slice(-50);
    G.round = null; host.save();
    const cell = (a, b) => LINKS.holes.slice(a, b).map((h, i) => { const s = R.strokes[a + i], d = s - h.par; return `<td class="${d < 0 ? 'bd' : d > 0 ? 'bg' : ''}">${s}</td>`; }).join('');
    $('#golf').innerHTML = `<div class="gin"><div class="gbar"><button class="gx" data-g="home">투어</button><b>라운드 결과</b><span class="gballs">공 <b>${G.balls}</b></span></div>
      <div class="center"><h1 class="gres">${total}타</h1><p class="gdim">${LINKS.name} 18홀 · 파 ${par} (${fmtPar(total - par)})${best() === total ? ' · 베스트!' : ''}</p></div>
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
    if (a === 'workout') { close(); return host.toWorkout(); }
    if (a === 'new') { if (G.round && !confirm('진행 중인 라운드를 그만두고 새로 시작할까요?')) return; G.round = newRound('links', todayStr()); host.save(); return play(); }
    if (a === 'resume') return play();
    if (a === 'next') return nextHole();
    if (a === 'finish') return finish();
    if (a === 'tapin') return tapIn();
    if (a === 'swing') return tapSwing();
    if ((a === 'aimL' || a === 'aimR') && ui && ui.phase === 'ready') {
      const R = G.round; R.aim = clamp((R.aim || 0) + (a === 'aimL' ? -2 : 2), -20, 20);
      $('#gAim').textContent = '조준 ' + (R.aim ? (R.aim > 0 ? '오른쪽 ' : '왼쪽 ') + Math.abs(R.aim) + '°' : '가운데');
      const h = ui.h, b = R.ball, d = Math.hypot(h.dx - b.x, h.len - b.y), base = Math.atan2(h.dx - b.x, h.len - b.y) + R.aim * Math.PI / 180, ln = $('#gAimLine');
      if (ln) { ln.setAttribute('x2', (b.x + Math.sin(base) * d).toFixed(1)); ln.setAttribute('y2', (-(b.y + Math.cos(base) * d)).toFixed(1)); }
    }
  }
  // 스페이스 키로도 스윙 (PC에서 시험용)
  document.addEventListener('keydown', e => { const el = $('#golf'); if (el && !el.hidden && e.key === ' ' && ui) { e.preventDefault(); tapSwing(); } });

  function attach(h) { host = h; }
  return Object.assign(api, { attach, open, close, award, summary, sync });
})();

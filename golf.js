// 바로 투어: 운동이 실력이 되는 골프 게임 (기획서 docs/GAME.md, v6 설계 docs/V6.md)
// - 공: 루틴 시간 1분 = 1개, 모든 샷 1타 = 1개
// - 능력치(비거리·정확도·안정감): 운동이 경험치로 쌓여 오른다. 처음엔 120타, 매일 1시간 × 6개월이면 프로
// - 캐릭터(남/여)에 따라 티와 클럽 거리가 다르고, 카메라로 인정된 운동은 코인이 되어 클럽을 올린다
// - 주말 대회: 토·일에만 열리는 주 1회 공식 18홀(공 차감·멀리건 없음). 타수와 주간 운동 점수를 지난주의 나와 겨룬다
// - 위쪽은 화면 없이 돌아가는 계산(테스트 가능), 아래 UI는 브라우저에서만
window.Golf = (() => {
  const SC = window.SC;
  const DAY = 864e5;
  const days = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / DAY);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mix = (r, t) => r[0] + (r[1] - r[0]) * t; // [능력치 0일 때, 100일 때] 사이 값
  const KEYS = ['dist', 'acc', 'stab'];

  /* ================= 공 ================= */
  const entryKey = e => e.t ? 't' + e.t : 'd' + e.date + ':' + e.min + ':' + (e.holes || []).length;
  // 한 번의 운동으로 받는 공: 루틴 시간 × 끝낸 운동 비율. 건너뛰거나 '못 끝냄'인 운동은 세지 않고, 중간 종료는 계획한 운동 수가 기준
  // 실제로 쓴 시간(dur)이 루틴 시간의 80%에 못 미치면 쓴 시간만큼만 (전부 넘기기만 한 운동으로 공·능력치를 받지 못하게)
  const didStep = h => !!h && !h.skip && !(h.d >= 2);
  function ballsFor(e) {
    if (!e || typeof e.min !== 'number' || !(e.min > 0) || !Number.isFinite(e.min)) return 0; // 분이 숫자가 아닌 기록(손으로 고친 저장본)은 0
    const min = Math.min(e.min, 60), hs = Array.isArray(e.holes) ? e.holes : [], total = e.partial ? SC.STEPS[e.min] || hs.length || 1 : hs.length; // 가장 긴 루틴이 60분
    let b = total ? min * Math.min(1, hs.filter(didStep).length / total) : min; // 운동 목록이 없는 옛 기록은 시간 그대로
    if (e.dur > 0) b = Math.min(b, e.dur / 60 * 1.25);
    return Math.floor(b + 1e-9);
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
    g.paid = [...paid].slice(-Math.max(400, history.length + 50)); // 기록이 400번을 넘어도 옛 운동을 다시 지급하지 않게
    if (got) g.balls += got;
    return got;
  }

  /* ================= 성장: 운동 → 경험치 → 능력치 (V6 3.1) ================= */
  // 하체·코어 → 비거리, 유연성 → 정확도, 골반 정렬 → 안정감. 주간 체크는 작은 보너스
  const GOAL = { dist: 'strength', acc: 'mobility', stab: 'pelvis' }, CHECK = { dist: 'core', acc: 'rot', stab: 'wall' };
  const LVMUL = { easy: 0.85, normal: 1, hard: 1.15 }; // 옛 기록(난이도 없음)은 이지로 본다
  const FULLXP = 10800; // 매일 1시간 × 180일 = 세 능력치 모두 100
  const zero = () => ({ dist: 0, acc: 0, stab: 0 });
  // 한 번의 운동 점수: 1분 = 1점 × 난이도 배율 (중간 종료는 공과 같은 비율)
  const xpFor = e => ballsFor(e) * (LVMUL[e.lv] || LVMUL.easy);
  // 그 운동의 목적 비중대로 세 능력치에 나눈다. 비중을 알 수 없으면 추천 목표 비중(tgt)대로
  function xpSplit(e, tgt = SC.TARGET) {
    const p = xpFor(e), s = SC.goalSec(e), sum = o => o.pelvis + o.mobility + o.strength, w = sum(s) > 0 ? s : tgt, tot = sum(w) || 1, o = {};
    for (const k of KEYS) o[k] = p * w[GOAL[k]] / tot;
    return o;
  }
  // 능력치별 만점 = 10,800 × 그 목적의 추천 목표 비중
  const fullOf = (k, tgt = SC.TARGET) => FULLXP * tgt[GOAL[k]];
  // 만점을 넘긴 점수는 아직 덜 찬 능력치로 넘긴다(남은 자리 비율대로). 추천 루틴의 실제 구성이 목표 비중과 달라도
  // 버려지는 점수가 없어서, 합계 10,800점(매일 1시간 × 180일)이면 세 능력치가 함께 100이 된다
  function spill(xp, tgt = SC.TARGET) {
    let over = 0, room = 0;
    for (const k of KEYS) { const f = fullOf(k, tgt); if (xp[k] > f) { over += xp[k] - f; xp[k] = f; } else room += f - xp[k]; }
    if (over > 0 && room > 0) { const r = Math.min(1, over / room); for (const k of KEYS) xp[k] += (fullOf(k, tgt) - xp[k]) * r; }
    return xp;
  }
  // 주간 체크 보너스: 최근 35일 안의 마지막 체크가 좋음 +4, 보통 +2 (비거리 ← 코어, 정확도 ← 회전, 안정감 ← 벽 체크)
  function bonusOf(checks = [], today) {
    const c = today ? (checks || []).filter(x => { const n = days(x.date, today); return n >= 0 && n <= 35; }).slice(-1)[0] || {} : {}, o = {};
    for (const k of KEYS) o[k] = { 1: 4, 2: 2 }[c[CHECK[k]]] || 0;
    return o;
  }
  // 능력치 0~100: 수준 = (누적 / 만점)^0.65 (처음엔 빨리, 갈수록 천천히) + 주간 체크 보너스
  function statsOf(xp, tgt = SC.TARGET, checks = [], today) {
    const b = bonusOf(checks, today), o = {};
    for (const k of KEYS) o[k] = Math.min(100, Math.round(100 * Math.min(1, ((xp && xp[k]) || 0) / fullOf(k, tgt)) ** 0.65) + b[k]);
    return o;
  }
  const levelOf = s => Math.round((s.dist + s.acc + s.stab) / 3);
  // 프로까지 진행도 0~1: 만점까지 채운 점수 비율 (1점이 안 남았으면 다 찬 것으로)
  const progress = (xp, tgt = SC.TARGET) => { const p = KEYS.reduce((s, k) => s + Math.min(((xp && xp[k]) || 0), fullOf(k, tgt)), 0) / FULLXP; return p > 1 - 1 / FULLXP ? 1 : p; };
  // 매일 1시간씩 하면 세 능력치가 모두 100이 되기까지 남은 날. mul = 그 사람이 고른 난이도의 성장 배율(LVMUL: 이지 0.85 · 보통 1 · 하드 1.15) — 1시간에 60 × mul점
  const daysToPro = (xp, tgt = SC.TARGET, mul = 1) => Math.ceil(Math.round(FULLXP * (1 - progress(xp, tgt))) / (60 * (mul > 0 ? mul : 1)));

  /* ================= 코인·클럽 업그레이드 (V6 3.4) ================= */
  // 코인: 카메라로 인정된 만큼 (그 운동의 공 수 × 인정 비율)
  const coinsFor = e => e && e.cam ? Math.round(ballsFor(e) * clamp(+e.vr || 0, 0, 1)) : 0;
  const GEAR = [{ k: 'driver', name: '드라이버' }, { k: 'iron', name: '아이언' }, { k: 'wedge', name: '웨지' }, { k: 'putter', name: '퍼터' }];
  const MAXLV = 10, costOf = lv => lv >= MAXLV ? null : 30 * (lv + 1); // 다음 레벨 값 (모두 1,650)
  const gearLv = (clubs, k) => clamp((clubs && clubs[k]) | 0, 0, MAXLV);
  function upgrade(g, k) {
    const lv = gearLv(g.clubs, k), cost = costOf(lv);
    if (!GEAR.some(x => x.k === k) || cost == null || (g.coins || 0) < cost) return false;
    g.coins -= cost; g.clubs = Object.assign({}, g.clubs, { [k]: lv + 1 });
    return true;
  }
  // 가장 싼 다음 레벨까지 모자란 코인. 지금 올릴 수 있는 클럽이 있거나 모두 최고 레벨이면 0 (클럽 카드의 '코인 N개 더 모으면')
  const coinGap = g => { const cs = GEAR.map(x => costOf(gearLv(g && g.clubs, x.k))).filter(c => c != null); return cs.length ? Math.max(0, Math.min(...cs) - Math.max(0, +(g && g.coins) || 0)) : 0; };

  // 클럽 효과를 짧은 말로 (업그레이드 화면용): 무엇이 · 얼마나. 정타 구간·홀인 여유도 함께 조금 넓어진다
  const fx1 = v => String(Math.round(v * 10) / 10);
  const GFX = { driver: ['거리', lv => `+${fx1(K.up.driver.max * lv)}m`], iron: ['좌우 흩어짐', lv => `−${fx1(K.up.iron.ang * lv * 100)}%`], wedge: ['어프로치 오차', lv => `−${fx1(K.up.wedge.derr * lv * 100)}%`], putter: ['퍼팅 오차', lv => `−${fx1(K.up.putter.derr * lv * 100)}%`] };
  const gearFx = (k, lv) => GFX[k] ? `${GFX[k][0]} ${GFX[k][1](lv)}` : '';
  // 지금 → 다음 레벨 (0레벨은 '기본', 10레벨은 지금 효과만)
  const gearStep = (k, lv) => !GFX[k] ? '' : !lv ? `기본 → ${gearFx(k, 1)}` : lv >= MAXLV ? gearFx(k, lv) : `${gearFx(k, lv)} → ${GFX[k][1](lv + 1)}`;

  // 아직 지급 안 한 운동을 지급: 공(위 규칙 그대로)·코인·경험치. 돌려주는 값은 이번에 받은 것
  // 처음 v6으로 열 때(g.xp 없음)는 이미 공을 받은 옛 기록까지 전체 기록으로 경험치를 다시 계산한다. 예시 기록은 세지 않는다
  function pay(g, { history = [], checks = [], demo = false, target: tgt = SC.TARGET } = {}, today) {
    const out = { balls: 0, coins: 0, xp: zero(), ups: [] };
    if (demo) return out;
    const first = !g.xp, paid = new Set(g.paid || []), fresh = history.filter(e => !paid.has(entryKey(e)));
    if (first) { g.xp = zero(); for (const e of history) if (paid.has(entryKey(e))) { const x = xpSplit(e, tgt); for (const k of KEYS) g.xp[k] += x[k]; spill(g.xp, tgt); } }
    // 만점 기준(추천 비중)이 바뀌면(출생 연도 입력, 40·60세가 되는 해) 채운 비율을 그대로 옮긴다: 운동을 안 했는데 능력치가 내려가는 일이 없게
    else if (g.tg && KEYS.some(k => g.tg[GOAL[k]] > 0 && g.tg[GOAL[k]] !== tgt[GOAL[k]])) for (const k of KEYS) if (g.tg[GOAL[k]] > 0) g.xp[k] *= tgt[GOAL[k]] / g.tg[GOAL[k]];
    g.tg = { pelvis: tgt.pelvis, mobility: tgt.mobility, strength: tgt.strength };
    spill(g.xp, tgt);
    const before = statsOf(g.xp, tgt, checks, today);
    for (const e of fresh) {
      const x = xpSplit(e, tgt); for (const k of KEYS) { g.xp[k] += x[k]; out.xp[k] += x[k]; }
      spill(g.xp, tgt);
      if (g.started || days(e.date, today) <= 13) out.coins += coinsFor(e); // 코인도 공처럼 2주까지만 소급
    }
    for (const k of KEYS) { g.xp[k] = Math.round(g.xp[k] * 100) / 100; out.xp[k] = Math.round(out.xp[k] * 10) / 10; }
    g.coins = (g.coins || 0) + out.coins;
    out.balls = grant(g, history, today, false);
    const after = statsOf(g.xp, tgt, checks, today);
    out.ups = KEYS.filter(k => after[k] > before[k]).map(k => ({ k, from: before[k], to: after[k] }));
    return out;
  }

  /* ================= 주(週)·주간 기록 (V6 3.5) ================= */
  const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const weekOf = date => { const d = new Date(date + 'T12:00:00'); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return ymd(d); }; // 그 주 월요일
  const isWeekend = date => { const n = new Date(date + 'T12:00:00').getDay(); return n === 0 || n === 6; };
  // 주 번호 = 그 주 월요일을 숫자로(20261207). 주간 기록은 나중에 주고받을 수 있게 숫자로만 남긴다
  const weekId = date => +weekOf(date).split('-').join('');
  const weekDate = id => { const s = String(id); return s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6); };
  const WEEKS = 26;
  // 그 주(월~일)의 운동: xp 운동 점수(성장 점수 합), min 운동 분, days 운동한 날 수, vmin 카메라 인정 분
  function weekStats(history, week) {
    const end = SC.shift(week, 6), ds = new Set(); let xp = 0, min = 0, v = 0;
    for (const e of history || []) if (e && e.date >= week && e.date <= end) { const b = ballsFor(e); xp += xpFor(e); min += b; v += e.cam ? b * clamp(+e.vr || 0, 0, 1) : 0; if (b > 0) ds.add(e.date); } // 전부 건너뛴 날은 운동한 날로 세지 않는다
    return { xp: Math.round(xp * 10) / 10, min, days: ds.size, vmin: Math.round(v) };
  }
  const weekRec = (g, id) => (g && g.weeks || []).find(w => w.week === id) || null;
  // 그 주 대회: 'done' 18홀을 끝냄 · 'dnf' 치다 말았음(미완료) · 'none' 안 침
  const weekState = w => !w ? 'none' : w.holes >= 18 ? 'done' : w.score > 0 ? 'dnf' : 'none';
  const weekSlot = (g, id) => { let w = weekRec(g, id); if (!w) { w = { week: id, xp: 0, min: 0, days: 0, vmin: 0, score: 0, par: 0, holes: 0 }; g.weeks = (g.weeks || []).concat([w]).sort((a, b) => a.week - b.week).slice(-WEEKS); } return w; };

  /* ================= 코스: 해안 링크스 18홀 (파 72) ================= */
  // 좌표(m): x = 좌우(0이 티 기준 중앙선), y = 티에서 핀 방향. dx = 핀의 좌우 위치(도그렉)
  // w 페어웨이 폭, f0 페어웨이 시작, bk 벙커 [x, y, r], wt 물 [x0, x1, y0, y1], wind 최대 바람(m/s)
  const H = (par, len, o = {}) => Object.assign({ par, len, dx: 0, w: par === 3 ? 0 : 34, f0: par === 3 ? 0 : 150, bk: [], wt: [], gr: 13, wind: 4 }, o);
  const LINKS = {
    id: 'links', name: '해안 링크스', label: '해안', tip: '옆바람이 불면 바람이 불어오는 쪽을 겨눠요.', holes: [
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
  // 산악은 능선을 따라 굽는 페어웨이(bend = 중간 지점의 좌우 굴곡, m), 야간은 넓은 착지점 사이의 호수를 공략한다.
  const MOUNTAIN = {
    id: 'mountain', name: '백두 산악', label: '산악', tip: '굽은 페어웨이 한가운데를 찍어 조준해요.', holes: [
      H(4, 350, { dx: 20, bend: -17, w: 30, bk: [[8, 220, 7], [5, 339, 6]] }),
      H(3, 145, { dx: -9, bk: [[4, 133, 6], [-22, 151, 5]], wind: 5 }),
      H(5, 515, { dx: -18, bend: 19, w: 32, bk: [[-5, 255, 9], [10, 425, 8]], wt: [[-53, -18, 310, 383]] }),
      H(4, 370, { dx: 12, bend: 10, w: 28, bk: [[25, 200, 8], [0, 259, 8], [12, 352, 6]] }),
      H(4, 405, { dx: -22, bend: 15, w: 30, wt: [[-49, -10, 210, 268]], bk: [[20, 255, 7]], wind: 5 }),
      H(3, 165, { dx: 8, bk: [[-8, 162, 6], [17, 151, 5]], wind: 6 }),
      H(4, 335, { dx: -16, bend: -13, w: 28, bk: [[-7, 207, 9], [-35, 231, 7]] }),
      H(5, 485, { dx: 21, bend: -20, w: 32, bk: [[-25, 210, 7], [6, 270, 9], [0, 395, 7]], wind: 6 }),
      H(4, 390, { dx: 14, bend: 14, w: 29, bk: [[10, 220, 7], [27, 377, 7]], wt: [[-33, 2, 274, 336]] }),
      H(5, 505, { dx: -23, bend: 17, w: 31, bk: [[-10, 235, 9], [11, 364, 9], [-25, 485, 7]] }),
      H(4, 320, { dx: -12, bend: 11, w: 26, bk: [[-9, 232, 8], [9, 248, 8]], wind: 3 }),
      H(3, 180, { dx: 12, wt: [[-29, 33, 87, 110]], bk: [[-4, 174, 6]], wind: 5 }),
      H(4, 355, { dx: 19, bend: -19, w: 28, bk: [[-22, 224, 9], [2, 205, 6], [32, 345, 7]] }),
      H(4, 385, { dx: -17, bend: -11, w: 30, bk: [[-34, 230, 9], [-2, 373, 7]], wind: 6 }),
      H(5, 535, { dx: 22, bend: -18, w: 30, bk: [[6, 260, 8], [-10, 382, 8]], wt: [[22, 54, 355, 445]] }),
      H(3, 130, { dx: -10, bk: [[-25, 125, 7], [2, 117, 6], [-10, 146, 5]], wind: 6 }),
      H(4, 375, { dx: -16, bend: 16, w: 28, bk: [[22, 225, 8], [-10, 241, 8]] }),
      H(4, 410, { dx: 21, bend: -21, w: 30, wt: [[16, 42, 190, 253]], bk: [[-26, 229, 8], [7, 400, 6]], wind: 5 })
    ]
  };
  const NIGHT = {
    id: 'night', name: '달빛 호수', label: '야간', tip: '물이 가까우면 호수 앞에서 끊어 가요.', holes: [
      H(3, 135, { dx: 6, wt: [[-31, 33, 62, 88]], bk: [[21, 132, 5]], wind: 2 }),
      H(4, 355, { dx: -14, w: 40, wt: [[10, 49, 189, 275]], bk: [[-22, 226, 8]], wind: 2 }),
      H(4, 405, { dx: 17, w: 38, wt: [[-43, -9, 223, 330]], bk: [[33, 397, 6]], wind: 3 }),
      H(5, 490, { dx: 10, w: 40, wt: [[-35, 45, 350, 374]], bk: [[-13, 234, 9]], wind: 2 }),
      H(3, 170, { dx: -10, wt: [[5, 45, 120, 190]], bk: [[-23, 159, 6]], wind: 3 }),
      H(4, 335, { dx: 15, w: 38, wt: [[-32, 0, 195, 237], [27, 54, 241, 302]], wind: 2 }),
      H(5, 505, { dx: -17, w: 40, wt: [[-48, -27, 170, 275], [6, 48, 322, 405]], bk: [[-9, 489, 6]], wind: 3 }),
      H(4, 380, { dx: -8, w: 38, wt: [[-40, 30, 270, 292]], bk: [[8, 353, 9]], wind: 2 }),
      H(4, 365, { dx: 13, w: 40, wt: [[24, 53, 170, 313]], bk: [[-12, 217, 9], [0, 352, 6]], wind: 3 }),
      H(4, 390, { dx: -15, w: 38, wt: [[1, 41, 235, 320]], bk: [[-30, 255, 8]], wind: 2 }),
      H(5, 525, { dx: 18, w: 40, wt: [[-34, 3, 322, 436]], bk: [[-8, 252, 8], [32, 512, 7]], wind: 3 }),
      H(4, 325, { dx: -9, w: 38, wt: [[-35, 30, 202, 227]], bk: [[6, 317, 7]], wind: 2 }),
      H(3, 150, { dx: 9, wt: [[-24, 44, 81, 104], [-37, -7, 104, 166]], bk: [[24, 147, 5]], wind: 3 }),
      H(4, 345, { dx: 17, w: 42, wt: [[-45, -2, 179, 251]], bk: [[29, 221, 9], [4, 331, 7]], wind: 2 }),
      H(4, 415, { dx: -19, w: 40, wt: [[-48, -27, 225, 371]], bk: [[3, 227, 7], [-5, 403, 7]], wind: 3 }),
      H(3, 185, { dx: -13, wt: [[4, 34, 122, 196]], bk: [[-30, 180, 7]], wind: 3 }),
      H(5, 495, { dx: 15, w: 38, wt: [[22, 54, 200, 284], [-27, 47, 365, 392]], bk: [[-8, 273, 7]], wind: 2 }),
      H(4, 400, { dx: -12, w: 42, wt: [[-45, -21, 170, 270], [1, 42, 300, 362]], bk: [[9, 233, 7], [-26, 389, 7]], wind: 3 })
    ]
  };
  const COURSES = { links: LINKS, mountain: MOUNTAIN, night: NIGHT };
  const validCourse = id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(COURSES, id);
  const courseOf = id => validCourse(id) ? COURSES[id] : LINKS;
  const cx = (h, y) => {
    const t = clamp(y / h.len, 0, 1);
    return h.dx * t + (h.bend && t > 0 && t < 1 ? h.bend * Math.sin(Math.PI * t) : 0);
  };
  const fwHalf = (h, y) => h.w / 2 + 2.5 * Math.sin(y / 23 + h.len); // 자연스럽게 굽은 페어웨이 가장자리
  // 해안 쪽(-1 왼쪽, 1 오른쪽, 0 없음)과 그린 경사(1m 굴러갈 때 옆으로 밀리는 m) — 홀마다 고정
  // 여자 티(V6 3.3): 홀마다 앞 티 — 길이 약 88%(5m 단위). 핀·벙커·물은 그대로 두고 출발점만 중앙선을 따라 앞으로
  const TEE_F = 0.88;
  for (const course of Object.values(COURSES)) {
    course.holes.forEach((h, i) => {
      h.sea = course === LINKS ? [-1, 0, 1, 0, -1, 1][i % 6] : 0;
      const j = i + (course === MOUNTAIN ? 18 : course === NIGHT ? 36 : 0);
      const a = (j * 137 % 360) * Math.PI / 180, m = 0.012 + (j * 53 % 5) * 0.007;
      h.slope = { x: Math.sin(a) * m, y: Math.cos(a) * m, m };
      h.tee = { x: 0, y: 0 }; h.tlen = h.len;
    });
    course.holesF = course.holes.map(h => {
      const tlen = Math.round(h.len * TEE_F / 5) * 5, y = h.len - tlen;
      return Object.assign({}, h, { tee: { x: Math.round(cx(h, y)), y }, tlen, fwd: true });
    });
  }
  const parOf = c => c.holes.reduce((s, h) => s + h.par, 0);
  const holesOf = (c, gender) => gender === 'f' ? c.holesF : c.holes; // 성별에 맞는 티의 홀 목록
  const lenOf = (c, gender) => holesOf(c, gender).reduce((s, h) => s + h.tlen, 0);
  const teeBall = h => ({ x: h.tee ? h.tee.x : 0, y: h.tee ? h.tee.y : 0, lie: 'tee' });

  // 위치의 지형
  function lie(h, x, y) {
    if (h.wt.some(([x0, x1, y0, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)) return 'water';
    const dp = Math.hypot(x - h.dx, y - h.len);
    if (dp <= h.gr) return 'green';
    if (h.bk.some(([bx, by, r]) => Math.hypot(x - bx, y - by) <= r)) return 'bunker';
    const off = Math.abs(x - cx(h, y));
    if (y < -15 || y > h.len + 35 || off > Math.max(h.w / 2, 20) + 32) return 'ob';
    if (h.w && off <= fwHalf(h, y) && y >= h.f0 && y <= h.len - h.gr) return 'fairway';
    if (h.fwd ? y >= h.tee.y - 4 && y <= h.tee.y + 8 && Math.abs(x - h.tee.x) <= 6 : y <= 8 && Math.abs(x) <= 6) return 'tee';
    return 'rough';
  }

  // 지도(위에서 본 그림)의 보기 영역: 공~핀 구간에 맞춰 확대. 지도 좌표는 가로 = x m, 세로 = −y m
  // vb = SVG viewBox 글자, x·y·w·h = 그 글자와 똑같은 수(GolfArt.paintMap의 view로 넘긴다 — 한 자리로 반올림한 값까지 같아야 그림과 표시가 어긋나지 않는다)
  // far(지금 자리에서 가장 멀리 가는 클럽의 거리, m)를 주면 이번 샷이 닿는 구간만 본다: 공 뒤 25m ~ 공 앞 far × 1.1 + 40m(바람에 밀려도 그 안에 떨어진다).
  // 긴 홀을 통째로 넣으면 작은 화면에서 페어웨이가 10px도 안 돼 벙커·물이 안 읽힌다. 그 구간이 그린 30m 앞에도 못 미치면 핀은 위쪽 밖이고(cut) 화면이 '핀 ↑' 표지를 단다.
  // 닿으면(그리고 far를 안 주면) 예전처럼 그린 뒤까지 다 보인다
  function mapView(h, b, far) {
    const onGreen = b.lie === 'green', top = b.y + far * 1.1 + 40, cut = !onGreen && far > 0 && top < h.len - 30;
    const y0 = onGreen ? h.len - 22 : Math.max(-12, Math.min(b.y - 25, h.len - 120)), y1 = onGreen ? h.len + 16 : cut ? top : h.len + 28;
    const span = y1 - y0, wv = Math.max(60, span * 0.42), xc = onGreen ? h.dx : (b.x + cx(h, y1)) / 2; // 가로 가운데: 공과 위 끝의 중앙선(핀이 보이면 핀) 사이
    const vb = `${(xc - wv / 2).toFixed(1)} ${(-y1).toFixed(1)} ${wv.toFixed(1)} ${span.toFixed(1)}`, [x, y, w, hh] = vb.split(' ').map(Number);
    return { vb, x, y, w, h: hh, y1, span, wv, xc, onGreen, cut };
  }
  const halfOf = h => Math.max(h.w / 2, 20) + 32; // 러프 바깥 경계(중앙선에서 OB까지) — lie()의 OB 판정과 같은 값

  /* ================= 선수·클럽·샷 (V6 3.2) ================= */
  // 선수 = { stats: { dist, acc, stab }, gender: 'm' | 'f', clubs: { driver, iron, wedge, putter } (레벨 0~10) }
  // 능력치만 넘겨도 된다(남자, 기본 클럽)
  const asPl = p => p && p.stats ? p : { stats: p || zero(), gender: 'm', clubs: {} };
  // 클럽 최대 거리(정타·풀스윙, m) [비거리 0, 100]. 5~8번은 4번과 9번 사이
  const REACH = { m: { driver: [170, 275], i4: [130, 200], i9: [85, 140], wedge: [60, 105] }, f: { driver: [125, 235], i4: [95, 170], i9: [62, 118], wedge: [45, 90] } };
  const reach = (k, P) => mix((REACH[P.gender] || REACH.m)[k], clamp(P.stats.dist, 0, 100) / 100);
  // 화면 표시용: 그 선수의 클럽 최대 거리 (k = driver | i4 | i9 | wedge, 드라이버는 업그레이드 포함)
  const maxOf = (k, pl) => { const P = asPl(pl); return reach(k, P) + (k === 'driver' ? K.up.driver.max * gearLv(P.clubs, 'driver') : 0); };
  // 실력 눈금: tests/golf.test.js의 가상 플레이어로 18홀 평균이 120 · 106 · 93 · 81 · 69타가 되게 맞춘 값 [능력치 0, 100]
  const K = {
    pow: 1.45,             // 능력치 → 실력(0~1) 곡선: 실력 = (능력치 / 100)^1.45. 비거리만 직선
    sweet: { driver: [0.05, 0.22], iron: [0.06, 0.24], approach: [0.09, 0.27], putter: [0.10, 0.30] }, // 정타 구간 폭(임팩트 바 비율) — 정확도(퍼터는 안정감)
    missPow: 0.6,          // 정타 구간을 조금만 벗어나도 티가 나게
    loss: 0.30, cap: 1.05, // 완전히 빗맞으면 줄어드는 거리 · 거리 오차가 있어도 최대 거리의 105%까지
    curve: [26, 13],       // 완전히 빗맞으면 휘는 각(도) — 안정감
    ang: [9, 3.6],         // 좌우 흩어짐 표준편차(도, 드라이버) — 정확도
    angK: { driver: 1, iron: 0.8, approach: 0.6 },
    derr: [0.12, 0.037],   // 거리 오차 표준편차(비율) — 안정감
    flub: 0.18, flubPow: 1.6, // 실수 샷(뒤땅·토핑) 확률: 빗맞았을 때만, 능력치 0에서 18%(벙커는 1.5배). 정타면 안 나온다
    wind: 2.6,             // 100m 날아갈 때 바람 1m/s에 밀리는 거리(m), 안정감 100이면 절반
    ploss: 0.2, pcurve: [5, 2.5], pang: [2.4, 1.35], pderr: [0.15, 0.045], // 퍼팅: 빗맞음 · 방향 흩어짐(도) · 거리 오차 — 안정감
    cup: [0.07, 0.085], under: [0.25, 0.38], over: [0.8, 1.4],             // 홀인 여유(m): 옆 · 조금 짧아도 · 조금 세도
    apK: 1.4,              // 어프로치 게이지 = 남은 거리 × 1.4 (20m ~ 웨지 풀스윙)
    par3: 1,               // 파3 티: 4번 아이언으로 그린 앞(핀 − 그린 반지름)에 못 닿으면 드라이버도 꺼낼 수 있다
    layup: [10, 0.12],     // 끊어 갈 때 떨어질 자리 앞뒤로 물·OB가 없어야 하는 여유: 10m와 친 거리의 12% 중 큰 쪽
    f: { flub: 0.25, ang: 0.25, derr: 0.25, fade: 3 }, // 여자: 거리가 짧은 대신 실력이 낮을 때 실수 샷·흩어짐이 덜하다 (같은 능력치 = 같은 타수가 되게 맞춘 보정, 능력치가 오르면 사라짐)
    up: { driver: { max: 1.2, sweet: 0.001 }, iron: { sweet: 0.0015, ang: 0.015 }, wedge: { derr: 0.03, sweet: 0.0025, ang: 0.015 }, putter: { cup: 0.0012, derr: 0.02 } } // 클럽 1레벨당 효과
  };
  const sk = v => (clamp(v, 0, 100) / 100) ** K.pow; // 능력치 → 실력 0~1
  const NAMES = { driver: '드라이버', iron: '아이언', approach: '어프로치', putter: '퍼터' };
  const LIEK = { rough: 0.85, bunker: 0.65 }; // 러프·벙커에서는 덜 나간다
  // 칠 수 있는 클럽 목록: 그린 위 퍼터, 티(파4·5, 파3은 4번 아이언이 못 닿을 때만) 드라이버, 4~9번 아이언, 웨지 거리의 1.57배 안이면 어프로치
  function clubs(ball, h, pl) {
    const P = asPl(pl), s = P.stats, a = sk(s.acc), d = Math.hypot(h.dx - ball.x, h.len - ball.y), L = ball.lie, lv = k => gearLv(P.clubs, k);
    if (L === 'green') return [{ id: 'putter', max: Math.max(8, Math.min(32, d * 2)), sweet: mix(K.sweet.putter, sk(s.stab)) }];
    const list = [], f = LIEK[L] || 1;
    const i4 = reach('i4', P), i9 = reach('i9', P);
    if (L === 'tee' && (h.par >= 4 || i4 < d - h.gr * K.par3)) list.push({ id: 'driver', max: reach('driver', P) + K.up.driver.max * lv('driver'), sweet: mix(K.sweet.driver, a) + K.up.driver.sweet * lv('driver') });
    for (let n = 4; n <= 9; n++) list.push({ id: 'iron', num: n, max: Math.round(i4 - (n - 4) * (i4 - i9) / 5), sweet: mix(K.sweet.iron, a) + (n - 4) * 0.006 + K.up.iron.sweet * lv('iron') });
    const W = reach('wedge', P);
    if (d < W * 1.57) list.push({ id: 'approach', max: W, sweet: mix(K.sweet.approach, a) + K.up.wedge.sweet * lv('wedge') });
    for (const c of list) { c.max *= f; if (L === 'bunker') c.sweet = Math.max(0.04, c.sweet - 0.03); }
    // 어프로치는 남은 거리에 맞춰 게이지를 줄인다(짧은 칩샷도 힘 조절이 되게). full = 풀스윙 거리
    const ap = list[list.length - 1]; if (ap && ap.id === 'approach') { ap.full = ap.max; ap.max = clamp(d * K.apK, Math.min(20, ap.full), ap.full); }
    return list;
  }
  // 기본 클럽: 그린 퍼터, 웨지 거리 안이면 어프로치, 티샷 드라이버, 그 외엔 닿는 가장 짧은 아이언 (없으면 4번)
  function club(ball, h, pl) {
    const list = clubs(ball, h, pl), d = Math.hypot(h.dx - ball.x, h.len - ball.y);
    if (list.length === 1) return list[0];
    const ap = list.find(c => c.id === 'approach'); if (ap && d < ap.full) return ap;
    const dr = list.find(c => c.id === 'driver'); if (dr) return dr;
    const irons = list.filter(c => c.id === 'iron');
    return irons.slice().reverse().find(c => c.max >= d * 1.03) || irons[0];
  }
  const clubLabel = c => c.id === 'iron' ? `${c.num}번 아이언` : NAMES[c.id];
  const clubShort = c => c.id === 'iron' ? `${c.num}I` : { driver: '드라이버', approach: '어프로치', putter: '퍼터' }[c.id];

  // 샷 결과: power 0~1(탭 1), impact 0~1(탭 2, 0.5가 정중앙; null이면 놓침), aim 조준(도), wind {x,y}, pl 선수(또는 stats 능력치)
  // 돌려주는 값: to 멈춘 곳, D 친 거리, miss 빗맞음 0~1, holed, flub 실수 샷('fat' 뒤땅 | 'top' 토핑 | null)
  function shoot({ ball, h, c, power, impact, aim = 0, wind = { x: 0, y: 0 }, stats, pl, rnd = Math.random }) {
    const P = asPl(pl || stats), s = P.stats, a = sk(s.acc), st = sk(s.stab), F = P.gender === 'f' ? K.f : {};
    const half = c.sweet / 2, e = impact == null ? 0.5 : impact - 0.5;
    const miss = Math.abs(e) <= half ? 0 : clamp((Math.abs(e) - half) / (0.5 - half), 0, 1), mm = miss ** K.missPow, sgn = e < 0 ? -1 : 1;
    const g = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.732; // 표준편차 1인 종 모양 난수 (rnd가 늘 0.5면 0)
    const dx = h.dx - ball.x, dy = h.len - ball.y, base = Math.atan2(dx, dy), passed = Math.hypot(dx, dy), rad = Math.PI / 180;
    if (c.id === 'putter') {
      const lv = gearLv(P.clubs, 'putter');
      const D = c.max * power * (1 - K.ploss * mm) * (1 + g() * mix(K.pderr, st) * (1 - K.up.putter.derr * lv));
      const an = base + (aim + sgn * mm * mix(K.pcurve, st) + g() * mix(K.pang, st)) * rad;
      const sl = h.slope || { x: 0, y: 0 }, x = ball.x + Math.sin(an) * D + sl.x * D, y = ball.y + Math.cos(an) * D + sl.y * D; // 그린 경사만큼 휨
      // 홀인: 굴러가는 길이 홀컵 여유 안을 지나고, 너무 짧거나 세지 않을 때
      const tx = x - ball.x, ty = y - ball.y, L = Math.hypot(tx, ty) || 1e-6, under = mix(K.under, st), over = mix(K.over, st), cup = (mix(K.cup, st) + K.up.putter.cup * lv) * (miss ? 0.8 : 1);
      const t = clamp((dx * tx + dy * ty) / (L * L), 0, (L + under) / L), near = Math.hypot(ball.x + tx * t - h.dx, ball.y + ty * t - h.len);
      if (near <= cup && L <= passed + over) return { to: { x: h.dx, y: h.len, lie: 'hole' }, D, miss, holed: true, flub: null };
      const to = { x, y, lie: lie(h, x, y) };
      if (to.lie !== 'green' && to.lie !== 'water' && to.lie !== 'ob') to.lie = 'rough';
      return { to, D, miss, holed: false, flub: null };
    }
    // 실수 샷: 정확도·안정감이 낮을수록, 빗맞았을 때 가끔(정타면 없음). 벙커에서는 더 자주
    const fz = (1 - (a + st) / 2) ** (F.fade || 1), fk = k => 1 - (F[k] || 0) * fz; // 여자 보정: 실력이 낮을수록 크게
    const pf = miss ? K.flub * (1 - (a + st) / 2) ** K.flubPow * (ball.lie === 'bunker' ? 1.5 : 1) * fk('flub') : 0;
    const flub = rnd() < pf ? (rnd() < 0.5 ? 'fat' : 'top') : null;
    const lieA = ball.lie === 'rough' ? 1.15 : ball.lie === 'bunker' ? 1.3 : 1;
    let D = c.max * power * (1 - K.loss * mm) * (1 + g() * mix(K.derr, st) * fk('derr') * (c.id === 'approach' ? 1 - K.up.wedge.derr * gearLv(P.clubs, 'wedge') : 1));
    let ang = aim + sgn * mm * mix(K.curve, st) + g() * mix(K.ang, a) * K.angK[c.id] * lieA * (c.id === 'iron' ? 1 - K.up.iron.ang * gearLv(P.clubs, 'iron') : c.id === 'approach' ? 1 - K.up.wedge.ang * gearLv(P.clubs, 'wedge') : 1) * fk('ang');
    D = Math.min(D, c.max * K.cap); // 잘 맞아도 '최대 거리'를 크게 넘지는 않게
    if (flub) { D *= flub === 'fat' ? 0.25 + 0.25 * rnd() : 0.4 + 0.3 * rnd(); ang *= 0.6; } // 뒤땅: 푹 떠서 조금, 토핑: 낮게 굴러 절반쯤
    const an = base + ang * rad, k = D / 100 * K.wind * (1 - st / 2) * (flub ? 0.3 : 1);
    const x = ball.x + Math.sin(an) * D + wind.x * k, y = ball.y + Math.cos(an) * D + wind.y * k;
    return { to: { x, y, lie: lie(h, x, y) }, D, miss, holed: false, flub };
  }
  // 바람: 홀·날짜마다 다르게 (같은 날 같은 홀은 같은 바람)
  function windFor(h, i, seed) {
    let s = 0; for (const ch of seed + ':' + i) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
    s ^= s >>> 15; s = Math.imul(s, 2246822507); s ^= s >>> 13; s = Math.imul(s, 3266489909); s = (s ^ s >>> 16) >>> 0; // 한 번 더 섞는다: 씨앗 끝자리(홀 번호)만 달라도 세기·방향이 홀마다 따로 나오게
    const sp = Math.round((s % 1000) / 1000 * h.wind), dir = (s >>> 10) % 8;
    const v = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]][dir], n = Math.hypot(...v);
    return { x: v[0] / n * sp, y: v[1] / n * sp, sp, dir };
  }
  // 딱 맞는 힘(흰 눈금): 목표(없으면 핀)까지. 핀에 못 닿는데 끝까지 치면 물·OB나 그 바로 앞뒤에 떨어질 자리라면, 그 앞에 끊어 가는 힘
  function idealPower(c, ball, h, t) {
    const dx = (t ? t.x : h.dx) - ball.x, dy = (t ? t.y : h.len) - ball.y, d = Math.hypot(dx, dy), p = clamp(d / c.max, 0.05, 1);
    if (t || c.id === 'putter' || d <= c.max) return p;
    const wet = D => { const k = lie(h, ball.x + dx / d * D, ball.y + dy / d * D); return k === 'water' || k === 'ob'; };
    const gap = D => Math.max(K.layup[0], D * K.layup[1]), safe = D => !wet(D) && !wet(D + gap(D)) && !wet(D - gap(D));
    for (let D = c.max; D >= Math.max(25, c.max * 0.4); D -= 4) if (safe(D)) return D / c.max;
    return p; // 끊어 갈 자리가 없으면 끝까지
  }
  // 퍼팅 때 경사를 이기려면 몇 도 조준해야 하는지 (오른쪽 +)
  function breakAim(ball, h) {
    if (!h.slope) return 0;
    const dx = h.dx - ball.x, dy = h.len - ball.y, d = Math.hypot(dx, dy) || 1, px = dy / d, py = -dx / d; // 진행 방향의 오른쪽
    const side = (h.slope.x * px + h.slope.y * py) * d; // 오른쪽으로 밀리는 거리
    return -Math.atan2(side, d) * 180 / Math.PI;
  }
  // 예상 타수: 세 능력치가 같으면 0·25·50·75·100 → 120·106·93·81·69타 (위 눈금)
  // 능력치마다 줄여 주는 타수가 다르다(남자는 정확도·안정감, 여자는 비거리가 크게 듣는다): 5×5×5 조합 시뮬레이션에 맞춘 값 [0, 25, 50, 75, 100]
  const SCALE = [120, 106, 93, 81, 69];
  const GAIN = { m: { dist: [0, 5.2, 8.6, 10.8, 12.4], acc: [0, 4, 9.9, 15.5, 19.9], stab: [0, 2.6, 7.1, 12.2, 17.2] }, f: { dist: [0, 9.8, 15.6, 19.8, 22.8], acc: [0, 2.6, 6.5, 10.5, 14], stab: [0, 1.9, 5.2, 9.3, 13.6] } };
  for (const g in GAIN) for (let j = 1; j < 5; j++) { const t = KEYS.reduce((a, k) => a + GAIN[g][k][j], 0); for (const k of KEYS) GAIN[g][k][j] *= (SCALE[0] - SCALE[j]) / t; } // 세 능력치가 같을 때는 눈금 그대로
  // 클럽 하나를 10레벨까지 올렸을 때 줄어드는 타수: 능력치 0 · 50 · 100 (시뮬레이션). 모두 10레벨이면 능력치 50에서 남 3.8타 · 여 3.7타
  const GEARGAIN = { m: { driver: [1, 0.6, 1], iron: [1.7, 0.9, 0.3], wedge: [1.2, 1.1, 0.3], putter: [1.4, 1.2, 0.7] }, f: { driver: [2.3, 1, 1.1], iron: [1.4, 0.7, 0.4], wedge: [0.7, 0.9, 0.3], putter: [1.4, 1.1, 0.7] } };
  const lerp = (a, t) => { const i = Math.max(0, Math.min(a.length - 2, Math.floor(t))); return a[i] + (a[i + 1] - a[i]) * (t - i); };
  const asStats = v => typeof v === 'number' ? { dist: v, acc: v, stab: v } : v || zero(); // 수준(숫자)만 넘겨도 된다
  const gkey = gender => gender === 'f' ? 'f' : 'm';
  // 클럽으로 줄어드는 타수(소수)
  function gearGain(v, clubs, gender) { const s = asStats(v), u = clamp(levelOf(s), 0, 100) / 50, T = GEARGAIN[gkey(gender)]; return GEAR.reduce((t, x) => t + lerp(T[x.k], u) * gearLv(clubs, x.k) / MAXLV, 0); }
  // 예상 타수(소수 · 정수): v = 능력치 { dist, acc, stab } 또는 수준(숫자)
  function expOf(v, clubs, gender) { const s = asStats(v), T = GAIN[gkey(gender)]; return SCALE[0] - KEYS.reduce((t, k) => t + lerp(T[k], clamp(s[k], 0, 100) / 25), 0) - gearGain(s, clubs, gender); }
  const expStrokes = (v, clubs, gender) => Math.round(expOf(v, clubs, gender));

  // 새 라운드 (g = 성별: 티가 정해지므로 라운드에 남긴다)
  function newRound(course, today, gender) {
    const g = gender === 'f' ? 'f' : 'm', c = courseOf(course);
    return { course: c.id, g, hole: 0, strokes: [], cur: 0, ball: teeBall(holesOf(c, g)[0]), seed: today, stats: { miss: 0, lat: 0, putts3: 0, short: 0 }, putts: 0, last: null };
  }

  // v6 눈금으로 친 라운드(티 기록 g가 있다)만 베스트·평균에 넣는다. v5 때의 타수는 그때 능력치(최소 30)로 낸 것이라 지금 눈금과 견줄 수 없다 — 목록에는 '예전 눈금'으로 남긴다
  const scaled = rounds => (rounds || []).filter(x => x && x.g && x.holes > 0);
  const bestOf = rounds => { const r = scaled(rounds).filter(x => x.holes === 18); return r.length ? Math.min(...r.map(x => x.total)) : null; }; // 18홀 베스트
  const avgOf = (rounds, n = 5) => { const r = scaled(rounds).slice(-n); return r.length ? r.reduce((t, x) => t + x.total / x.holes, 0) / r.length : null; }; // 최근 n라운드의 홀당 평균 타수

  // 이어서 칠 곳: 그 홀을 이미 넣었으면(홀 결과 화면에서 나감) 다음 홀, 18홀을 다 넣었으면 결과 보기 (done)
  // 투어 홈의 '이어하기 · N번 홀'과 앱 기록 탭의 투어 카드가 같은 값을 쓴다
  function resumeOf(r) {
    if (!r || !Array.isArray(r.strokes) || !Number.isInteger(r.hole)) return null;
    const n = courseOf(r.course).holes.length, holed = r.strokes.length > r.hole;
    return { hole: Math.min(n, r.hole + (holed ? 2 : 1)), done: holed && r.strokes.length >= n };
  }

  /* ================= 주말 대회 (V6 3.5) ================= */
  // 토·일에만 열리는 주 1회 공식 18홀: 공 차감·멀리건 없음, 바람은 그 주 고정(씨앗 = 그 주 월요일), 능력치·클럽은 시작할 때 값으로 고정
  // g.comp = { week: 주 번호, done, round } — 일반 라운드(g.round)와 따로 둔다. 끝난 결과는 g.weeks[]의 score · par · holes
  function compState(g, today) {
    const id = weekId(today), c = g && g.comp && g.comp.week === id ? g.comp : null;
    // 라운드가 없어도 그 주 기록이 있으면 끝난 것: 미완료로 닫힌 주(기기 시계를 되돌린 경우)도 다시 열지 않는다
    return { open: isWeekend(today), state: c ? (c.done ? 'done' : 'playing') : weekState(weekRec(g, id)) === 'none' ? 'none' : 'done' };
  }
  function compStart(g, today, { stats, clubs, gender } = {}) {
    const st = compState(g, today); if (!st.open || st.state !== 'none') return null; // 주말에만, 한 주에 한 번
    const s = stats || zero(), R = Object.assign(newRound('links', weekOf(today), gender), { comp: true, pl: { stats: { dist: s.dist, acc: s.acc, stab: s.stab }, clubs: Object.assign({}, clubs) } });
    g.comp = { week: weekId(today), done: false, round: R };
    return R;
  }
  // 대회 라운드를 주간 기록에 적는다. 미완료면 끝낸 홀 수와 그때까지 친 타수
  function compRecord(w, R) {
    const n = Math.min(18, R ? R.strokes.length : 0);
    w.holes = n; w.par = LINKS.holes.slice(0, n).reduce((s, h) => s + h.par, 0);
    w.score = R ? R.strokes.slice(0, n).reduce((s, x) => s + x, 0) + (n < 18 && n === R.hole ? R.cur || 0 : 0) : 0;
    return w;
  }
  // 18홀을 다 쳤으면 공식 기록으로: 주간 기록 + 최근 라운드(대회 표시)
  function compFinish(g, today) {
    const c = g.comp, R = c && c.round; if (!c || c.done || !R || R.strokes.length < 18) return null;
    const w = compRecord(weekSlot(g, c.week), R); c.done = true;
    g.rounds = (g.rounds || []).concat([{ date: today, course: R.course, g: R.g, holes: 18, total: w.score, par: w.par, strokes: R.strokes.slice(0, 18), mull: 0, comp: 1, wk: c.week }]).slice(-50); // wk = 어느 주 대회인지 (지난 결과 다시 보기)
    return w;
  }
  // 주간 기록 갱신: 운동 숫자는 기록에서 다시 세고(줄어들지는 않게), 지난 주말에 끝내지 못한 대회는 미완료로 닫는다
  // hold = 지금 그 대회 라운드를 치는 중(화면이 열려 있음)이면 닫지 않는다
  function rollWeeks(g, history, today, demo, hold) {
    const cur = weekId(today), first = weekId(SC.shift(weekOf(today), -7 * (WEEKS - 1)));
    if (!Array.isArray(g.weeks)) g.weeks = [];
    if (g.comp && !g.comp.done && !(g.comp.round && Array.isArray(g.comp.round.strokes))) g.comp = null; // 라운드가 없는 대회 상태는 비움
    if (g.comp && g.comp.week !== cur && !hold) { // 18홀을 다 치고 결과만 안 봤으면 완료, 아니면 미완료
      const c = g.comp, R = c.round; if (typeof c.week === 'number' && !c.done && R) R.strokes.length >= 18 ? compFinish(g, SC.shift(weekDate(c.week), 6)) : compRecord(weekSlot(g, c.week), R);
      g.comp = null;
    }
    const by = new Map([[cur, []]]);
    if (!demo) for (const e of history || []) { if (!e || !e.date) continue; const id = weekId(e.date); if (id < first || id > cur) continue; by.has(id) ? by.get(id).push(e) : by.set(id, [e]); }
    for (const [id, es] of by) { const s = weekStats(es, weekDate(id)), w = weekSlot(g, id); for (const k of ['xp', 'min', 'days', 'vmin']) w[k] = Math.max(w[k] || 0, s[k]); }
    g.weeks = g.weeks.filter(w => w && w.week >= first).sort((a, b) => a.week - b.week).slice(-WEEKS); // 오늘보다 앞선 날짜의 기록(시계가 되돌아간 경우)도 지우지 않는다
    return g.weeks;
  }
  // 지난주의 나와 비교: 타수(적을수록 좋음)와 주간 운동 점수(많을수록 좋음) 둘 다. 차이는 없으면 null
  // live = 그 주가 아직 안 끝남(today를 넘겼을 때): 운동 점수는 일요일 밤까지 더 쌓을 수 있으니 뒤져 있어도 아직 진 것이 아니다
  // avg = 그 전 대회 가운데 끝까지 친 최근 4번의 평균 타수(없으면 null), nAvg = 그 대회 수, dAvg = 이번 타수 − 그 평균: 한 라운드의 운(±4~5타)에 덜 흔들리는 비교용
  function compVs(g, id, today) {
    const cur = weekRec(g, id), last = weekRec(g, weekId(SC.shift(weekDate(id), -7))), done = w => weekState(w) === 'done', pts = w => Math.round(w ? w.xp : 0);
    const prev = (g && g.weeks || []).filter(w => w && w.week < id && done(w)).slice(-4), avg = prev.length ? prev.reduce((s, w) => s + w.score, 0) / prev.length : null;
    return { cur, last, dScore: done(cur) && done(last) ? cur.score - last.score : null, dXp: cur ? pts(cur) - pts(last) : null, live: !!today && weekId(today) <= id,
      avg, nAvg: prev.length, dAvg: done(cur) && avg != null ? Math.round((cur.score - avg) * 10) / 10 : null };
  }
  // 승부 판정(v = compVs의 결과): s 타수 · x 운동 점수 → 1 승 / 0 무 / -1 패 / null 겨룰 기록 없음
  // 타수는 지난주보다 적으면 승. 운동 점수는 '지난주만큼 했으면' 승: 매주 같은 만큼 꾸준히 하는 사람이 늘 '같음'으로 비기지 않게 (0점은 승이 아니다)
  // wait = 운동 점수 승부는 아직: 그 주가 안 끝났고(일요일 밤까지 더 쌓을 수 있음) 아직 지난주에 못 미쳤다. win · lose = 이긴 · 진 종목 수(0~2)
  function compVerdict(v) {
    const pts = w => Math.round(w ? w.xp : 0), had = !!v && !!v.last && (v.last.xp > 0 || weekState(v.last) !== 'none');
    const s = !v || v.dScore == null ? null : v.dScore < 0 ? 1 : v.dScore > 0 ? -1 : 0;
    const a = v ? pts(v.cur) : 0, b = v ? pts(v.last) : 0, x = !had || !v.cur ? null : a > 0 && a >= b ? 1 : a < b ? -1 : 0;
    const wait = !!v && !!v.live && x != null && x < 1;
    return { had, s, x, wait, win: (s === 1) + (!wait && x === 1), lose: (s === -1) + (!wait && x === -1) };
  }
  // 대회 결과 화면의 말(v = compVs, vd = compVerdict(v), pn = 견주는 상대의 이름 '지난주' · '그 전 주'). 모두 같은 판정(vd)에서 나온다 — 그림의 기분(compTone(vd.had, vd.win, vd.lose))과 어긋나지 않게
  // say 한 줄 판정 · more 덧붙이는 말('' 없음) · xs 운동 점수 칸의 차이 글자 · xw 운동 점수를 이겼는가(칸 색)
  // 운동 점수를 지난주와 똑같이 채웠으면(pace) 이긴 것이고, 그렇게 적는다('같음'이 아니라 '지난주만큼'). 타수를 졌어도 최근 대회 평균(2번 이상)보다 잘 쳤으면 그것도 알려 준다
  function compSay(v, vd, pn = '지난주') {
    const dx = vd.had ? v.dXp : null, pace = vd.x === 1 && dx === 0;
    let say, more = '';
    if (!vd.had) say = v.live ? '첫 기록이에요. 다음 주에 이 기록과 겨뤄요' : '첫 기록이에요';
    else if (vd.wait) {
      say = vd.s == null ? `운동 점수로 ${pn}의 나와 겨뤄요` : vd.s > 0 ? `타수는 ${pn}의 나를 이겼어요` : vd.s < 0 ? `타수는 ${pn}의 내가 이겼어요` : `타수는 ${pn}의 나와 비겼어요`;
      more = dx < 0 ? `운동 점수는 일요일 밤까지 · ${-dx}점 더 하면 이겨요` : '운동 점수는 일요일 밤까지 · 운동하면 이겨요';
    } else {
      say = vd.win && !vd.lose ? (pace && vd.s !== 1 ? `${pn}만큼 운동해서 이겼어요` : `${pn}의 나를 이겼어요`)
        : vd.win && vd.lose ? `1승 1패 · ${vd.s === 1 ? '타수는 이기고 운동은 졌어요' : pace ? `운동은 ${pn}만큼, 타수는 졌어요` : '운동은 이기고 타수는 졌어요'}`
        : vd.lose ? `이번엔 ${pn}의 내가 이겼어요` : `${pn}의 나와 비겼어요`;
      if (vd.s === -1 && v.nAvg >= 2 && v.dAvg < 0) more = `그래도 최근 ${v.nAvg}번 평균보다 ${fx1(-v.dAvg)}타 적게 쳤어요`;
    }
    const xs = dx == null ? '' : vd.wait ? `${dx < 0 ? `${-dx}점 남음` : '아직 0점'} · 일요일 밤까지` : pace ? `${pn}만큼` : dx === 0 ? '같음' : `${dx > 0 ? '▲' : '▼'} ${Math.abs(dx)}점`;
    return { say, more, xs, xw: !vd.wait && vd.x === 1 };
  }
  // 순위표: rows = [{ name, score(타수, 없으면 null), xp(운동 점수) }] → rs 타수 순위 · rx 운동 점수 순위
  // 지금은 '이번 주의 나'와 '지난주의 나' 두 줄. 친구 기능이 생기면 친구의 주간 기록을 같은 모양으로 넣으면 된다
  function board(rows) {
    const rank = (k, dir) => r => r[k] == null ? null : 1 + rows.filter(x => x[k] != null && dir * (x[k] - r[k]) < 0).length;
    const rs = rank('score', 1), rx = rank('xp', -1);
    return rows.map(r => Object.assign({}, r, { rs: rs(r), rx: rx(r) }));
  }

  /* ================= 5타 도전 ================= */
  // 매 타 새 자리에서 같은 코스와 스윙을 쓴다. 종목별로 친 값만 저장해 18홀·주말 대회의 공 위치나 타수를 건드리지 않는다.
  const FIVE = {
    near: { name: '니어핀', goal: '핀까지 평균 거리', ex: 'openBook', tip: '등을 부드럽게 회전하며 방향을 잡아 봐요.' },
    putt: { name: '퍼팅', goal: '홀에 넣은 횟수', ex: 'birdDog', tip: '골반을 고정하고 균형을 연습해 봐요.' },
    drive: { name: '장타', goal: '최장 거리 · OB 제외', ex: 'wallSit', tip: '하체에 힘을 길러 더 멀리 보내 봐요.' }
  };
  const fiveKeys = Object.keys(FIVE);
  function fiveRound(k, n, gender) {
    const R = newRound('links', '', gender);
    // 퍼팅은 거리와 그린 경사를 함께 바꾼다. 니어핀은 1번 홀에서 두 캐릭터 모두 닿을 거리로.
    R.hole = R.intro = k === 'putt' ? n : 0;
    const h = holesOf(LINKS, R.g)[R.hole];
    if (k !== 'drive') {
      const y = h.len - (k === 'putt' ? 2 + n : 30 + 15 * n);
      R.ball = { x: h.dx, y, lie: lie(h, h.dx, y) };
    }
    return R;
  }
  const tenth = m => Math.round(10 * m) / 10;
  function fiveScore(k, shots) {
    if (k === 'drive') return Math.max(...shots);
    const sum = shots.reduce((s, a) => s + a, 0);
    return k === 'putt' ? sum : tenth(sum / shots.length);
  }
  function recordFive(g, k, h, res) {
    if (!fiveKeys.includes(k) || !(g.test || g.balls > 0)) return null;
    const all = g.five || (g.five = {}), card = all[k] || (all[k] = { shots: [] });
    if (!g.test) g.balls--;
    const out = res.to.lie === 'ob' || res.to.lie === 'water';
    const value = k === 'putt' ? Number(res.holed) : k === 'drive' ? (out ? 0 : tenth(res.D)) : tenth(Math.hypot(res.to.x - h.dx, res.to.y - h.len));
    card.shots.push(value);
    if (card.shots.length < 5) return { value, done: false };
    const shots = card.shots, score = fiveScore(k, shots), prev = card.best;
    const better = prev == null || (k === 'near' ? score < prev : score > prev);
    if (better) card.best = score;
    card.shots = [];
    return { value, done: true, shots, score, prev, better };
  }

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

  /* 옷장. 기본과 첫 색상은 무료. 마지막 색상의 소유권은 구매 목록이나 실제 달성 기록에서 읽는다.
   * 옷과 장비의 색상은 샷·능력치 계산에 쓰이는 clubs/통계와 별개다. */
  const WARDROBE = {
    shirt: { name: '상의', colors: ['레드', '민트'], price: 15 },
    pants: { name: '하의', colors: ['네이비', '오키드'], goal: '5타 도전 한 번 완료', earned: g => fiveKeys.some(k => g.five?.[k]?.best != null) },
    cap: { name: '모자', colors: ['코발트', '선셋'], price: 25 },
    shoes: { name: '신발', colors: ['하늘', '귤빛'], price: 20 },
    skin: { name: '피부', colors: ['중간 톤', '깊은 톤'] },
    hair: { name: '머리', colors: ['브라운', '실버'] },
    ball: { name: '공', colors: ['레몬', '코랄'], goal: '누적 1홀 완료', earned: g => g.holesTotal >= 1 },
    club: { name: '클럽', colors: ['아쿠아', '골드'], goal: '누적 18홀 완료', earned: g => g.holesTotal >= 18 }
  };
  const parts = Object.keys(WARDROBE);
  function owned(g, k, v) {
    if (!parts.includes(k) || ![0, 1, 2].includes(v)) return false;
    const x = WARDROBE[k];
    if (v !== 2) return true;
    return x.earned ? x.earned(g) : !x.price || (Array.isArray(g.closet) && g.closet.includes(k));
  }
  // 구매 확정이 없으면 미리 보기만으로 코인을 차감하거나 잠긴 색을 착용할 수 없다.
  function wear(g, k, v, purchase = false) {
    if (!parts.includes(k) || ![0, 1, 2].includes(v)) return false;
    if (!owned(g, k, v)) {
      const cost = WARDROBE[k].price;
      if (!purchase || !cost || !Number.isFinite(g.coins) || g.coins < cost) return false;
      g.coins -= cost; g.closet = (g.closet || []).concat(k);
    }
    g.look = { ...g.look, [k]: v };
    return true;
  }

  /* ================= 저장 상태 점검 (앱이 저장본·백업을 읽을 때) ================= */
  // 손으로 고친 저장본이나 엉뚱한 파일이 들어와도 투어 화면이 멈추거나 글자가 태그로 읽히지 않게:
  // 숫자 칸은 유한한 숫자만, 글자는 꺾쇠·따옴표를 빼고, 모양이 틀린 라운드·주간 기록은 버린다. 모르는 칸(나중에 생길 칸)은 안전한 값으로만 남긴다
  const finNum = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
  const isRec = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const okDay = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d);
  const safeTxt = t => String(t).replace(/[<>&"'`]/g, '').slice(0, 120);
  function scrubVal(v, depth = 0) {
    if (typeof v === 'string') return safeTxt(v);
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    if (typeof v === 'boolean') return v;
    if (v == null || depth > 6) return null;
    if (Array.isArray(v)) return v.slice(0, 500).map(x => scrubVal(x, depth + 1));
    const o = {}; for (const k of Object.keys(v).slice(0, 80)) if (/^[A-Za-z0-9_]{1,24}$/.test(k)) o[k] = scrubVal(v[k], depth + 1);
    return o;
  }
  const LIES = ['tee', 'fairway', 'rough', 'bunker', 'green', 'water', 'ob', 'hole'];
  const okBall = b => isRec(b) && Number.isFinite(b.x) && Number.isFinite(b.y) && LIES.includes(b.lie);
  const okTri = (o, hi) => isRec(o) && KEYS.every(k => typeof o[k] === 'number' && Number.isFinite(o[k]) && o[k] >= 0 && o[k] <= hi);
  // 치던 라운드: 코스·홀 번호·타수·공 위치가 맞아야 이어 칠 수 있다. 아니면 버린다(null)
  function cleanRound(R) {
    if (!isRec(R) || !validCourse(R.course)) return null;
    const n = COURSES[R.course].holes.length;
    if (!Number.isInteger(R.hole) || R.hole < 0 || R.hole >= n || !Array.isArray(R.strokes) || !okBall(R.ball)) return null;
    if (R.strokes.some(x => !Number.isInteger(x) || x < 1 || x > 300) || R.strokes.length < R.hole || R.strokes.length > R.hole + 1) return null; // 끝낸 홀 수 = 지금 홀(치는 중) 또는 +1(넣고 결과 화면)
    const o = scrubVal(R);
    if ('g' in R) o.g = R.g === 'f' ? 'f' : 'm';
    o.cur = Math.round(finNum(R.cur, 0, 300, 0)); o.putts = Math.round(finNum(R.putts, 0, 300, 0));
    o.seed = typeof R.seed === 'string' ? safeTxt(R.seed) : '';
    o.stats = { miss: 0, lat: 0, putts3: 0, short: 0 }; if (isRec(R.stats)) for (const k in o.stats) o.stats[k] = Math.round(finNum(R.stats[k], 0, 9999, 0));
    o.last = typeof R.last === 'string' ? safeTxt(R.last) : null;
    if ('pend' in R) { const p = R.pend; if (isRec(p) && p.holed === true) o.pend = { holed: true }; else if (isRec(p) && okBall(p.ball)) o.pend = { ball: scrubVal(p.ball), last: typeof p.last === 'string' ? safeTxt(p.last) : '' }; else delete o.pend; }
    if ('pl' in R) { if (isRec(R.pl) && okTri(R.pl.stats, 100)) o.pl = { stats: scrubVal(R.pl.stats), clubs: cleanClubs(R.pl.clubs) }; else delete o.pl; }
    if ('target' in R && !(isRec(R.target) && Number.isFinite(R.target.x) && Number.isFinite(R.target.y))) o.target = null;
    if ('prev' in R && !(isRec(R.prev) && okBall(R.prev.ball))) o.prev = null; // 멀리건으로 돌아갈 자리
    if ('aim' in R) o.aim = finNum(R.aim, -40, 40, 0);
    if ('mull' in R) o.mull = Math.round(finNum(R.mull, 0, 999, 0));
    if ('toast' in R && !(isRec(R.toast) && typeof R.toast.t === 'string')) o.toast = null;
    return o;
  }
  const cleanClubs = c => { const o = {}; if (isRec(c)) for (const x of GEAR) if (c[x.k] != null) o[x.k] = gearLv(c, x.k); return o; };
  function cleanGolf(g) {
    if (!isRec(g)) return null;
    const o = scrubVal(g), int = (v, hi) => Math.floor(finNum(v, 0, hi, 0)), list = v => (Array.isArray(v) ? v : []);
    o.balls = int(g.balls, 1e6); o.coins = int(g.coins, 1e6); o.holesTotal = int(g.holesTotal, 1e7);
    o.paid = list(g.paid).filter(k => typeof k === 'string' && /^[td][\w:.-]{1,60}$/.test(k));
    o.started = !!g.started;
    if ('xp' in g) { if (isRec(g.xp)) { o.xp = zero(); for (const k of KEYS) o.xp[k] = finNum(g.xp[k], 0, FULLXP, 0); } else delete o.xp; } // 없으면 전체 기록으로 다시 계산된다 (pay)
    if ('tg' in g && !(isRec(g.tg) && Object.values(GOAL).every(k => typeof g.tg[k] === 'number' && g.tg[k] > 0 && g.tg[k] <= 1))) delete o.tg;
    if ('stats' in g && !okTri(g.stats, 100)) o.stats = null;
    if ('week' in g && !(isRec(g.week) && okDay(g.week.mon) && okTri(g.week, 100))) o.week = null;
    o.clubs = cleanClubs(g.clubs);
    if (!SC.CADDIE.includes(g.caddie)) delete o.caddie;
    if ('five' in g) {
      o.five = {};
      for (const k of fiveKeys) {
        const card = g.five && g.five[k]; if (!isRec(card)) continue;
        const valid = (x, max) => Number.isFinite(x) && x >= 0 && (k === 'putt' ? Number.isInteger(x) && x <= max : x <= 500);
        const shots = list(card.shots);
        const r = o.five[k] = { shots: shots.length < 5 && shots.every(x => valid(x, 1)) ? shots.slice() : [] };
        if (valid(card.best, 5)) r.best = card.best;
      }
    }
    o.weeks = list(g.weeks).filter(w => isRec(w) && Number.isInteger(w.week) && w.week > 19000000 && w.week < 99999999)
      .map(w => ({ week: w.week, xp: finNum(w.xp, 0, 1e5, 0), min: int(w.min, 1e5), days: int(w.days, 7), vmin: int(w.vmin, 1e5), score: int(w.score, 999), par: int(w.par, 99), holes: int(w.holes, 18) }));
    o.rounds = list(g.rounds).filter(x => isRec(x) && okDay(x.date) && Number.isInteger(x.holes) && x.holes >= 1 && x.holes <= 18 && Number.isFinite(x.total) && Number.isFinite(x.par)).map(x => {
      const r = scrubVal(x); r.total = int(x.total, 999); r.par = int(x.par, 99); r.mull = int(x.mull, 999);
      if ('g' in x) r.g = x.g === 'f' ? 'f' : 'm';
      if ('strokes' in x) r.strokes = list(x.strokes).filter(n => Number.isInteger(n) && n >= 1 && n <= 300).slice(0, 18);
      if ('wk' in x) r.wk = int(x.wk, 99999999);
      return r;
    }).slice(-50);
    o.round = cleanRound(g.round);
    if (!validCourse(g.course)) delete o.course;
    if ('comp' in g) { const c = g.comp, R = isRec(c) ? cleanRound(c.round) : null; o.comp = isRec(c) && Number.isInteger(c.week) && (c.done || R) ? { week: c.week, done: !!c.done, round: R } : null; }
    if ('seen' in g) o.seen = int(g.seen, 99999999);
    if ('test' in g) o.test = !!g.test;
    if ('sfx' in g) o.sfx = !!g.sfx;
    if ('closet' in g) o.closet = parts.filter(k => WARDROBE[k].price && list(g.closet).includes(k));
    if ('look' in g) {
      o.look = {};
      if (isRec(g.look)) for (const k of parts) if (owned(o, k, g.look[k])) o.look[k] = g.look[k];
    }
    if ('log' in g) o.log = []; // 예전 버전이 쓰기만 하던 지급 내역: 이제 쓰지 않으므로 비운다
    return o;
  }

  // 투어를 처음부터: 공·코인·클럽·능력치·라운드·주간 기록을 비운다. 지난 운동은 이미 지급한 것으로 표시해 다시 쌓이지 않는다(120타에서 다시 시작)
  // keep = 지우기 전 상태: 효과음·테스트 모드 스위치만 이어 간다
  function blank(history, keep) {
    const g = { balls: 0, paid: (history || []).map(entryKey), started: true, stats: null, week: null, round: null, rounds: [], holesTotal: 0, v: 6, xp: zero(), coins: 0, clubs: {}, weeks: [], comp: null };
    for (const k of ['test', 'sfx']) if (keep && typeof keep[k] === 'boolean') g[k] = keep[k];
    return g;
  }

  /* ================= 스윙 버튼 누름 (화면 없이 시험할 수 있게 여기에) ================= */
  // 스윙은 손가락이 닿는 순간(pointerdown)에 친다. click은 손가락을 뗄 때 오므로 누르고 있던 시간만큼 늦고(게이지가 그동안 13~24% 더 간다), 엄지가 조금만 미끄러지면 아예 오지 않는다.
  // 그 탭이 끝나며 따라오는 click은 버린다(같은 탭이 두 번 쳐지지 않게): 누르고 있는 동안과 뗀 뒤 ms 안의 첫 click. 앞선 누름 없이 오는 click(키보드 Enter · 화면 읽기 프로그램)은 그대로 친다.
  // down() 닿음 — 부른 쪽이 바로 친다 · up(now) 뗌이나 취소 · click(now) → 쳐야 하면 true
  function tapGate(ms = 500) {
    let held = false, until = 0;
    return { down() { held = true; until = Infinity; }, up(now) { if (held) { held = false; until = now + ms; } },
      pending(now) { return now < until; },
      click(now) { if (now < until) { if (!held) until = 0; return false; } return true; } };
  }
  // GRACE = 치는 화면에 들어오거나 샷이 끝난 뒤 스윙 버튼이 다음 스윙을 받기까지, 홀 결과가 뜬 뒤 버튼을 받기까지('빨리 보기' · 앞 화면의 버튼을 누르던 손가락)
  // DLG_MS = 확인 창이 뜬 뒤 버튼을 받기까지(창을 연 버튼을 두 번 누른 손가락) · NAV_MS = 화면이 바뀐 뒤 게임을 나가는 버튼을 받기까지('투어'를 두 번 누른 손가락), ms
  const GRACE = 400, DLG_MS = 400, NAV_MS = 400;
  // 연달아 누르는 손의 박자(화면 없이 시험할 수 있게 여기에). 날아가는 동안 '빨리 보기'를 누르던 손가락은 화면이 바뀐 뒤에도 같은 박자로 한두 번 더 누른다 — 그 탭이 다음 스윙을 시작하거나, 그 자리에 뜬 홀 결과의 버튼을 누르지 않게.
  // 고정된 0.4초로는 1초에 세 번보다 느린 손(0.35~0.65초 간격)을 못 막는다. 그래서 기다리는 시간을 그 손의 빠르기에 맞춘다:
  // 같은 자리(SPOT px 안)를 RHYTHM(0.7초) 안에 다시 눌렀으면 연달아 누르는 중이고, 그 간격의 두 배(0.35~1초) 동안 더 누르지 않아야 멈춘 것으로 본다.
  // 간격을 모르는 첫 탭은 lone만큼 기다린다: 화면이 바뀌기 전의 탭('빨리 보기' · 탭인)은 RHYTHM(다음 박자가 바뀐 화면에 떨어질 수 있다), 바뀐 뒤에 받지 않은 탭은 0.35초.
  // 다른 자리를 누른 탭(홀 결과를 보고 '다음 홀'로 손을 옮김)은 이 손의 박자가 아니다 — 막지 않는다. 자리를 모르는 탭(키보드)은 같은 자리로 본다
  // tap(now, x, y, lone) 받지 않은 탭 · 방금 받은 탭인을 적는다 → 이 손이 멈췄다고 볼 때 · busy(now, x, y) 그 자리의 탭을 아직 받으면 안 되는가 · till 멈췄다고 볼 때
  const RHYTHM = 700, SPOT = 30;
  function tapBeat() {
    let at = -1e9, gap = Infinity, px = null, py = null, till = 0;
    const near = (x, y) => x == null || y == null || px == null || Math.hypot(x - px, y - py) <= SPOT;
    return {
      tap(now, x, y, lone = 350) { gap = near(x, y) ? Math.max(0, now - at) : Infinity; at = now; px = x == null || y == null ? null : x; py = y; till = now + (gap <= RHYTHM ? clamp(2 * gap, 350, 1000) : lone); return till; },
      busy(now, x, y) { return now < till && near(x, y); },
      get till() { return till; }
    };
  }

  /* ================= 결과 화면의 기분·스코어 칸 (V6 6.2 paintScene의 tone, 화면 색) ================= */
  // 스코어 칸의 종류(색·모양은 golf.css): 이글 이상 'bd eg' · 버디 'bd' · 파 'pr' · 보기 'bg' · 더블 이상 'bg db'. 아직 안 친 홀은 ''
  const scoreKind = (s, par) => s == null ? '' : s <= par - 2 ? 'bd eg' : s < par ? 'bd' : s === par ? 'pr' : s === par + 1 ? 'bg' : 'bg db';
  // 홀 결과: 홀인원·버디 이상 'great' · 파 'par' · 그 밖 'over'
  const holeTone = (n, par) => n === 1 || n < par ? 'great' : n === par ? 'par' : 'over';
  // 라운드 결과: 파 이하이거나 베스트(top)면 'great', 보기 플레이(+18)까지나 지금 실력의 예상 타수(exp) 안이면 'par', 그보다 많으면 'over'
  // (120타에서 시작하는 사람도 제 실력만큼 치면 그림이 처지지 않게)
  const roundTone = (total, par, top, exp) => total <= par || top ? 'great' : total <= par + 18 || total <= exp ? 'par' : 'over';
  // 대회 결과: 견줄 기록이 없으면 'first', 이긴 것만 있으면 'win', 진 것만 있으면 'lose', 그 밖(비김 · 1승 1패 · 아직 겨루는 중)은 'even'
  const compTone = (had, win, lose) => !had ? 'first' : win && !lose ? 'win' : lose && !win ? 'lose' : 'even';

  const api = { resumeOf, compVerdict, compSay, coinGap, bestOf, avgOf, tapGate, tapBeat, GRACE, DLG_MS, NAV_MS, RHYTHM, GOAL, clean: cleanGolf, cleanRound, blank, ballsFor, grant, entryKey, xpFor, xpSplit, spill, bonusOf, statsOf, levelOf, progress, daysToPro, expStrokes, expOf, gearGain, coinsFor, GEAR, MAXLV, costOf, gearLv, gearFx, gearStep, upgrade, pay,
    weekOf, isWeekend, weekId, weekDate, weekStats, weekRec, weekState, WEEKS, compState, compStart, compRecord, compFinish, rollWeeks, compVs, board, FIVE, fiveRound, recordFive,
    COURSES, LINKS, parOf, holesOf, lenOf, teeBall, lie, club, clubs, clubLabel, maxOf, shoot, windFor, idealPower, breakAim, newRound, caddie, NAMES, REACH, K, SCALE, FULLXP, LVMUL, fwHalf, cx, mapView, halfOf, scoreKind, holeTone, roundTone, compTone };
  Object.assign(api, { WARDROBE, owned, wear });
  if (typeof document === 'undefined') return api;

  /* ================================================================
     화면 (브라우저)
     ================================================================ */
  let host = null, G = null, ui = null, raf = 0, cmp = false, dlg = null, dlgFrom = null, dlgAt = -1e9; // cmp = 지금 치는 라운드가 주말 대회, dlg = 열린 확인 창의 '예' 동작, dlgFrom = 그 창을 연 버튼, dlgAt = 그 창이 뜬 때
  // 화면 전환(V6 6.3): 다른 화면에서 들어올 때만 들어오는 움직임(.gscr, golf.css)을 붙인다. 같은 화면을 다시 그릴 때(지도 탭·클럽 바꾸기·샷 뒤·업그레이드)는 붙이지 않는다
  // 화면이 바뀐 직후의 탭은 앞 화면의 버튼을 누르던 손가락일 수 있다(탭인·'빨리 보기'를 연달아 누르다 그 자리에 뜬 홀 결과의 '투어 홈'을 누르는 일). 유예는 화면을 다 그린 때(arrived)부터 센다 — 그리는 데 걸린 시간만큼 줄지 않게.
  // ① 홀 결과는 치던 중에 저절로 뜬다(hard): 뜬 뒤 0.4초(GRACE)는 화면을 옮기는 버튼(NAV)을 받지 않는다. 그 뒤에도 치던 자리를 같은 박자로 계속 누르는 손은 멈출 때까지 받지 않는다(beat — 다른 자리를 누른 탭은 바로 받는다).
  // ② 그 밖의 화면 바뀜(soft): 0.4초(NAV_MS) 동안 게임을 나가는 버튼(NAV 2: 나가기 · 운동하러 가기 · 새 라운드)만 받지 않는다 — '투어'를 두 번 눌러 게임이 닫히는 일이 없게(그 자리에 '나가기'가 뜬다). 더 기다리게 하지는 않는다: 한 번 더 누르면 나간다.
  //    치는 화면에 들어온 직후에는 스윙 · 탭인도 0.4초 뒤부터 받는다(play) — '라운드 시작' · '이어하기'를 두 번 누른 손가락이 그 자리의 스윙 버튼을 눌러 조준 · 클럽이 잠기지 않게. 조준 · 클럽 · 지도는 늘 바로 받는다
  let scr = '', quiet = 0, soft = true, moved = false;
  const into = k => { const a = scr !== k; scr = k; if (a) moved = true; return a ? ' gscr' : ''; };
  const arrived = hard => { if (!moved) return; moved = false; quiet = performance.now() + (hard ? GRACE : NAV_MS); soft = !hard; }; // 화면을 다 그린 뒤에 부른다
  const beat = tapBeat(); // 스윙 버튼 자리를 누르는 손의 박자
  // 손가락이 닿은 때 = 이벤트의 timeStamp(화면이 바빠 30~80ms 늦게 처리돼도 닿은 순간의 게이지 위치로 친다). 시계가 다른 브라우저(옛 사파리의 timeStamp)도 있으므로 지금 시각보다 0~0.25초 앞일 때만 믿고, 아니면 지금 시각
  const stamp = (e, max = 250) => { const now = performance.now(), ts = e && e.timeStamp; return ts > 0 && now - ts >= 0 && now - ts < max ? ts : now; };
  // 유예(받을 때가 됐는가)를 견줄 때의 '누른 때': 화면을 그리느라 처리가 0.4초 넘게 밀린 탭도 닿은 때로 견준다(밀린 사이에 유예가 끝난 것으로 보이지 않게) — 3초 앞까지 믿는다
  const when = e => stamp(e, 3000);
  const NAV = { close: 2, workout: 2, new: 2, home: 1, pick: 1, gender: 1, cstart: 1, cresume: 1, cresult: 1, cpast: 1, resume: 1, next: 1, finish: 1, five: 1, caddie: 1, closet: 1 };
  const $ = s => document.querySelector(s);
  const todayStr = () => ymd(new Date());
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 앱 상태(S.golf)를 준비하고 공·코인·경험치 지급, 능력치·주간 기록 갱신. 돌려주는 값 = 이번에 받은 것
  const tgtOf = S => SC.targetFor(S.profile && S.profile.birth, new Date().getFullYear()).t; // 나이에 맞춘 추천 목표 비중
  const picked = () => { const p = host.state().profile; return !!p && (p.gender === 'm' || p.gender === 'f'); }; // 캐릭터를 골랐는지
  const gender = () => { const p = host.state().profile; return p && p.gender === 'f' ? 'f' : 'm'; }; // 캐릭터·티 (아직 안 골랐으면 남)
  function sync() {
    const S = host.state();
    if (!S.golf) S.golf = { balls: 0, paid: [], started: false, stats: null, week: null, round: null, rounds: [], holesTotal: 0 };
    G = S.golf;
    if (G.test === undefined) G.test = true; // 시험 기간: 공 무제한 (투어 홈에서 끌 수 있음)
    if (G.sfx === undefined) G.sfx = host.sound() !== false; // 효과음 (처음엔 앱의 비프음 설정을 따름)
    // v5 능력치(최근 4주 기준, 최소 30)는 버리고 v6 눈금으로 다시 잰다. 쓰던 사람에게는 투어 홈에서 한 번 알려 준다 — 예전 숫자를 적어 두었다가 새 숫자와 나란히 보여 준다
    if (G.v !== 6) { if (G.stats) G.note = okTri(G.stats, 100) ? { dist: Math.round(G.stats.dist), acc: Math.round(G.stats.acc), stab: Math.round(G.stats.stab) } : 1; G.v = 6; G.week = null; }
    if (!G.clubs) G.clubs = {}; if (!(G.coins >= 0)) G.coins = 0;
    const t = todayStr(), tgt = tgtOf(S), got = pay(G, { history: S.history, checks: S.checks, demo: S.demo, target: tgt }, t);
    G.stats = statsOf(G.xp, tgt, S.demo ? [] : S.checks, t); // 예시 기록 중에는 0에서 시작
    // 이번 주에 오른 만큼(▲)의 기준: 운동으로 쌓은 값만 (주간 체크 보너스는 빼고 — 보너스가 사라져도 '내려간' 것으로 보이지 않게)
    const mon = weekOf(t), base = statsOf(G.xp, tgt);
    if (!G.week || G.week.mon !== mon || !G.week.b) G.week = { mon, dist: base.dist, acc: base.acc, stab: base.stab, b: 1 };
    rollWeeks(G, S.history, t, S.demo, cmp); // 주간 운동 숫자, 지난 주말에 못 끝낸 대회는 미완료로
    host.save();
    return got;
  }
  const reward = () => host ? sync() : { balls: 0, coins: 0, xp: zero(), ups: [] }; // 운동 결과 화면: 이번에 받은 공·코인·경험치·오른 능력치
  const award = () => reward().balls; // 예전 이름 (공만)
  function summary() {
    if (!host) return null; sync();
    const level = levelOf(G.stats);
    return { balls: G.test ? '∞' : G.balls, round: G.round, best: best(), holes: G.holesTotal, coins: G.coins, level, exp: expNow(), comp: compState(G, todayStr()) };
  }
  // 화면에 보이는 '예상 타수'는 모두 이 값이다(기록 탭의 투어 카드 · 투어 홈 · 대회 시작 창): 지금 능력치 세 개 · 클럽 · 캐릭터 그대로. 대회도 이 값으로 시작한다(compBegin)
  const expNow = () => expStrokes(G.stats, G.clubs, gender());
  // 18홀 베스트: v6 눈금으로 친 라운드만 (bestOf)
  const best = () => bestOf(G.rounds);
  let drill = null; // 5타 도전의 현재 샷. 진행 중인 종목은 G.five에 매 타 결과만 남긴다
  const RD = () => drill ? drill.round : cmp && G.comp ? G.comp.round : G.round;
  const hasBall = () => cmp || G.test || G.balls > 0; // 대회는 공 제한 없음
  const useBall = () => { if (!cmp && !G.test) G.balls = Math.max(0, G.balls - 1); };
  const ballsTxt = () => G.test ? '∞' : G.balls;

  /* ---------- 그림·소리는 golf-art.js (GolfArt) ---------- */
  const art = () => window.GolfArt || null;
  const sfx = (k, ...v) => { try { const A = art(); if (A) A.Sfx[k](...v); } catch (e) {} };
  const buzz = ms => { if (G.sfx !== false) try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };
  // 소리는 다 내면 스스로 꺼진다(golf-art의 Sfx가 오디오를 놓는다: 파도를 끈 1.5초 뒤 · 화면이 가려질 때 — 다른 앱의 음악이 원래 볼륨으로 돌아가게).
  // 치는 화면에서 다시 누르면 오디오를 깨우고 파도 소리를 되살린다(화면이 가려졌다 돌아온 뒤). 이미 나고 있으면 아무 일도 없다. 화면을 옮기는 버튼에서는 켜지 않는다(바로 꺼질 소리).
  // 손가락이 닿을 때(onDown)와 click(onClick) 양쪽에서 부른다: 아이폰은 닿는 순간에는 오디오를 켜 주지 않고 손가락을 뗀 뒤의 click에서만 켜 준다 — 스윙 탭의 click은 치지는 않아도 여기까지는 온다
  const wake = e => { if (!ui || !G || G.sfx === false) return; const t = e && e.target && e.target.closest ? e.target.closest('[data-g]') : null; if (t && NAV[t.dataset.g]) return; sfx('unlock'); sfx('ambient', true); };
  let stage = null; // 지금 홀의 장면(캔버스)
  const killStage = () => { if (stage) { stage.destroy(); stage = null; } };

  function open(page) {
    sync();
    let el = $('#golf');
    if (!el) { el = document.createElement('section'); el.id = 'golf'; el.className = 'golf'; document.body.appendChild(el); el.addEventListener('click', onClick); el.addEventListener('pointerdown', onDown); el.addEventListener('focusin', onFocus); }
    el.hidden = false; document.body.style.overflow = 'hidden';
    sfx('set', G.sfx !== false);
    if (page === 'closet') closet();
    else picked() ? home() : pick(); // 처음엔 캐릭터부터
  }
  const settle = () => { if (ui && ui.leave) ui.leave(); }; // 날아가던 샷이 있으면 결과만 기록
  // 화면을 바꾸기 전에: 날아가던 샷 정리, 게이지·장면·확인 창 닫기
  function leave() { settle(); cancelAnimationFrame(raf); cancelAnimationFrame(armR); clearTimeout(waitT); after = false; ui = null; cmp = false; drill = null; dlg = null; dlgFrom = null; killStage(); mapOff(); sfx('ambient', false); }
  function close() {
    leave(); SC.scene = null; scr = ''; const el = $('#golf'); if (el) { el.hidden = true; el.innerHTML = ''; } document.body.style.overflow = '';
    try { const A = art(); if (A && A.release) A.release(); } catch (e) {} // 보관해 둔 지도·장면 그림(수십 MB)을 돌려준다: 운동 화면(카메라)이 메모리를 쓰게
    // 오디오는 leave()가 파도 소리를 끈 1.5초 뒤(잦아든 뒤)에 Sfx가 스스로 놓는다 — 투어를 나간 뒤까지 켜 두지 않는다
    host.refresh();
  }

  // 그림 캔버스(작은 그림·표지·결과 장면·홀 소개)는 그릴 때의 CSS 크기에 맞춘 한 장이다. 화면 크기·방향이 바뀌어 상자 크기가 달라지면 그 크기로 다시 그린다(늘어난 채로 두지 않게).
  // 크기는 변형(등장 움직임)과 상관없는 배치 크기(clientWidth)로 견준다. 화면에서 빠진 캔버스는 스스로 지켜보기를 그만둔다
  const pics = new WeakMap(), szOf = cv => cv.clientWidth + 'x' + cv.clientHeight;
  const picRO = typeof ResizeObserver === 'function' ? new ResizeObserver(es => es.forEach(e => {
    const cv = e.target, o = pics.get(cv); if (!o || !cv.isConnected) return picRO.unobserve(cv);
    const k = szOf(cv); if (k === o.k || !cv.clientWidth || !cv.clientHeight) return;
    o.k = k; try { o.f(); } catch (err) {}
  })) : null;
  const keep = (cv, f) => { if (picRO && cv) { pics.set(cv, { f, k: szOf(cv) }); picRO.observe(cv); } };
  // 작은 그림(캐릭터 고르기·투어 홈): <canvas data-pose data-lie data-kind data-gn>
  function thumbs() { const A = art(); if (A) document.querySelectorAll('#golf canvas[data-pose]').forEach(cv => { const f = () => A.paintThumb(cv, cv.dataset.pose, cv.dataset.lie || 'fairway', cv.dataset.kind || 'iron', cv.dataset.gn || gender()); try { f(); keep(cv, f); } catch (e) {} }); }
  // 표지 그림: golf-art에 paintCover가 있으면 그 그림, 없거나 실패하면 예전 SVG 표지
  const moodNow = () => { const h = new Date().getHours(); return h < 5 ? 'dusk' : h < 10 ? 'morning' : h < 16 ? 'noon' : h < 19 ? 'gold' : 'dusk'; };
  const coverHTML = () => { const A = art(); return A && typeof A.paintCover === 'function' ? '<canvas data-cover aria-hidden="true"></canvas>' : coverSVG(); };
  function covers() { const A = art(); document.querySelectorAll('#golf canvas[data-cover]').forEach(cv => { const f = () => A.paintCover(cv, { gender: gender(), mood: moodNow(), comp: false }); try { f(); keep(cv, f); } catch (e) { cv.outerHTML = coverSVG(); } }); }
  // 작은 아이콘(V6 6.2 GolfArt.paintIcon): 클럽 · 코인 · 공 · 트로피. 그림 모듈에 없으면 자리를 만들지 않는다(예전 모습 그대로)
  const hasIcon = () => { const A = art(); return !!A && typeof A.paintIcon === 'function'; };
  const IC = (name, lv) => hasIcon() ? `<canvas class="gic" data-ic="${name}"${lv == null ? '' : ` data-lv="${lv}"`} aria-hidden="true"></canvas>` : '';
  // 화면에 넣은 뒤(CSS 크기가 정해진 뒤) 그린다. 그리다 실패하면 예전 모습으로: 코인은 CSS 동전, 공은 글자, 나머지는 아이콘 없이
  function icons() {
    const A = art();
    document.querySelectorAll('#golf canvas[data-ic]:not([data-ok])').forEach(cv => {
      const k = cv.dataset.ic, p = cv.parentElement;
      try { if (A.paintIcon(cv, k, cv.dataset.lv == null ? {} : { level: +cv.dataset.lv }) === false) throw 0; cv.dataset.ok = 1; } // 못 그리면 false를 돌려준다(예외와 같이 다룬다)
      catch (e) {
        const sr = p.querySelector('.gsr'); if (sr) sr.className = '';
        if (k === 'coin') cv.outerHTML = '<i aria-hidden="true"></i>'; else if (p.classList.contains('gib')) { p.parentElement.classList.remove('ic'); p.remove(); } else cv.remove();
      }
    });
  }
  const BALL = () => IC('ball') ? IC('ball') + '<span class="gsr">공 </span>' : '공 '; // 공 수 앞머리: 아이콘(읽어 주는 글자는 숨김) 또는 글자
  // 결과 화면 위쪽(.ghero)의 넓은 그림(V6 6.2 GolfArt.paintScene). 없거나 예외·false(못 그림)면 지금 있는 그림으로(alt: 홀 결과는 paintThumb, 라운드·대회는 paintCover),
  // 그것도 안 되면 그림 띠를 빼고 글자만(.nopic). 깃대가 왼쪽에 서는 홀은 이름표(.gk)를 오른쪽 위로 옮긴다(.pr) — 깃발을 가리지 않게
  const SCN = (more = '') => `<div class="gscn"><canvas aria-hidden="true"></canvas>${more}</div>`;
  function scene(spec, alt) {
    const box = $('#golf .gscn'), A = art(); if (!box) return;
    let k = '';
    if (A) {
      const cv = box.querySelector('canvas');
      box.classList.add('tall'); // 장면 그림은 큰 화면의 홀 결과에서 더 높은 상자를 쓴다(golf.css). 캔버스 크기를 재기 전에 붙인다
      try { if (typeof A.paintScene === 'function' && A.paintScene(cv, spec) !== false) k = 'scene'; } catch (e) {}
      if (!k) { box.classList.remove('tall'); try { alt(A, cv); k = 'alt'; } catch (e) {} }
      if (k) keep(cv, () => (k === 'scene' ? A.paintScene(cv, spec) : alt(A, cv)));
      if (k === 'scene') try { if (A.pinSide(spec.hole) === 'l') box.parentElement.classList.add('pr'); } catch (e) {}
    }
    if (k) box.classList.add(k, 'on'); // .on = 그린 뒤에 움직임 시작(그림 크기를 잴 때 변형이 끼지 않게)
    else { box.parentElement.classList.add('nopic'); box.remove(); }
  }
  // 축하(버디 이상 · 베스트 · 대회 승리): 색종이 34장(모양 셋, 저마다 다른 속도·흔들림)과 제목 뒤 빛살(.ghd의 첫 아이 — 그림보다 뒤에 깔려 그림 아래에서만 보인다). 움직임 줄이기에서는 색종이가 없다
  const CONF = [['#cdf24a', '#ff8a78', '#8fd0ff', '#ffd59a', '#fff8ea'], ['#ffd166', '#fff3c4', '#cdf24a', '#ff8a78', '#ffe9a8']];
  const confetti = gold => still() ? '' : `<div class="gconf" aria-hidden="true">${Array.from({ length: 34 }, (_, i) => `<i class="k${i % 3}" style="left:${(i * 37 + 11) % 100}%;--d:${(i * 53 % 9 * 0.07).toFixed(2)}s;--t:${(2.1 + i * 29 % 10 * 0.12).toFixed(2)}s;--x:${(i * 47 % 13 - 6) * 9}px;--r:${(i % 2 ? 1 : -1) * (360 + i * 61 % 400)}deg;background:${CONF[gold ? 1 : 0][i % 5]}"></i>`).join('')}</div>`;
  const BURST = '<i class="gburst" aria-hidden="true"></i>';

  // 확인 창(코인 쓰기·대회 시작): '예'를 누르면 fn. no가 null이면 알림 창(버튼 하나)
  // 닫으면 창을 연 버튼으로 포커스를 돌려준다(그 버튼이 투어 화면에 없으면 — 들어오자마자 뜬 알림 — 화면의 첫 버튼으로: 초점이 창 뒤의 앱에 남지 않게). 열려 있는 동안 Tab은 창 안에서만 돈다(아래 keydown)
  // 창이 열려 있는 동안 초점이 창 뒤의 화면으로 가면 창의 '확인'으로 되돌린다(open에서 #golf에 붙인다): 투어를 연 쪽이 첫 버튼에 초점을 주어도, 읽지 않은 알림 뒤에서 Enter가 '나가기'를 누르지 않게
  const onFocus = e => { const d = dlg ? $('#golf .gdlg') : null, y = d && !d.contains(e.target) ? d.querySelector('[data-g="dyes"]') : null; if (y) try { y.focus({ preventScroll: true }); } catch (x) {} };
  const closeDlg = () => {
    const d = $('#golf .gdlg'), from = dlgFrom; dlg = null; dlgFrom = null; if (!d) return;
    d.remove(); const g = $('#golf'), f = from && from.isConnected && g.contains(from) ? from : g.querySelector('button');
    if (f) try { f.focus({ preventScroll: true }); } catch (e) {}
  };
  // ic(· lv) = 창 위쪽의 아이콘(GolfArt.paintIcon이 있을 때만): 올릴 클럽, 대회 트로피
  // 뜬 뒤 0.4초(DLG_MS)는 '예'도 '취소'도 받지 않는다(onClick): 창을 연 버튼을 두 번 누른 손가락이 그 자리에 뜬 '예'를 눌러 읽기도 전에 대회가 시작되거나 코인이 쓰이지 않게
  function ask({ t, b = '', n = '', yes = '확인', no = '취소', gold = false, ic = '', lv }, fn) {
    closeDlg(); dlg = fn || (() => {}); dlgAt = performance.now(); dlgFrom = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    $('#golf').insertAdjacentHTML('beforeend', `<div class="gdlg" data-g="dno" role="dialog" aria-modal="true" aria-label="${t}"><div class="gdl${gold ? ' gold' : ''}">${ic && hasIcon() ? `<span class="gib">${IC(ic, lv)}</span>` : ''}<h3>${t}</h3>${b ? `<p>${b}</p>` : ''}${n ? `<small>${n}</small>` : ''}<div class="gdb${no == null ? ' one' : ''}">${no == null ? '' : `<button class="gbtn ghost" data-g="dno">${no}</button>`}<button class="gbtn" data-g="dyes">${yes}</button></div></div></div>`);
    icons(); $('#golf .gdl').classList.add('on'); // 아이콘을 그린 뒤에 올라오는 움직임(.on) 시작
    const y = $('#golf .gdlg [data-g="dyes"]'); if (y) try { y.focus({ preventScroll: true }); } catch (e) {}
  }

  /* ---------- 캐릭터 고르기 (V6 3.3): 처음 들어올 때, 투어 홈의 '바꾸기' ---------- */
  function pick() {
    leave();
    SC.scene = selectedCourse().id;
    const had = picked(), cur = had ? gender() : null, r = G.round || (G.comp && !G.comp.done && G.comp.round), drv = g => Math.round(maxOf('driver', { stats: G.stats, gender: g, clubs: G.clubs })); // r = 치던 라운드(일반 · 대회): 제 캐릭터와 티로 끝까지 간다
    const card = (g, name, tee) => `<button class="gpc${cur === g ? ' on' : ''}" data-g="gender" data-v="${g}" aria-pressed="${cur === g}"><span class="gav"><canvas data-pose="fin" data-kind="driver" data-lie="tee" data-gn="${g}" aria-hidden="true"></canvas></span><b>${name}</b><span>${tee} · ${lenOf(selectedCourse(), g).toLocaleString()}m</span><small>드라이버 ${drv(g)}m</small></button>`;
    $('#golf').innerHTML = `<div class="gin gpick${into('pick')}"><div class="gbar"><button class="gx" data-g="${had ? 'home' : 'close'}">${had ? '투어' : '나가기'}</button><b>바로 투어</b><span class="gsp"></span></div>
      <div class="center"><h1 class="gpt">누구로 칠까요?</h1><p class="gdim">캐릭터에 따라 티와 클럽 거리가 달라요</p></div>
      <div class="gpk">${card('m', '남', '기본 티')}${card('f', '여', '앞 티')}</div>
      <p class="gnote center">${r ? '치던 라운드는 그대로, 다음 라운드부터 바뀌어요' : '투어 홈에서 언제든 바꿀 수 있어요'}</p>
      <div class="gpkv" aria-hidden="true">${coverHTML()}</div></div>`;
    $('#golf').scrollTop = 0; thumbs(); covers(); arrived();
  }
  function setGender(g) { const S = host.state(); S.profile = Object.assign({ birth: null }, S.profile, { gender: g === 'f' ? 'f' : 'm' }); host.save(); home(); }

  /* ---------- 옷장 ---------- */
  const partArt = {
    shirt: '<path d="M17 6 8 10 3 22l9 3 1-3-1 19h24l-1-19 1 3 9-3-5-12-9-4q-7 6-14 0Z"/><path fill="#fff" d="m17 6 7 3 7-3-2 9-5-3-5 3z"/><path d="M24 12v6M28 20h5M12 36h24" fill="none"/>',
    pants: '<path d="M12 5h24l4 36-13 1-3-23-3 23-13-1Z"/><path d="M12 11h24m-24 7 6-5m18 5-6-5M8 36h14m4 0h14" fill="none"/><rect x="21" y="5" width="6" height="6" rx="1" fill="#fff"/>',
    skirt: '<path d="M13 8h22l8 29q-18 6-38 0Z"/><path d="M12 14h24M19 14l-4 25m14-25 4 25M6 32q18 6 36 0" fill="none"/><rect x="21" y="8" width="6" height="6" rx="1" fill="#fff"/>',
    cap: '<path d="M6 28q-1-18 14-19 16-1 17 17l8 6q-5 6-19-1-12 4-20-3Z"/><path d="M7 28q16-5 30-2M17 25q-1-12 6-16" fill="none"/><path d="m27 15 3 4-3 4-3-4Z" fill="#fff"/>',
    shoes: '<path d="M6 16q7 6 15-3l11 11 10 3q4 1 2 8H5q-2-10 1-19Z"/><path d="M5 31h39l-1 6H6Z" fill="#fff"/><path d="m23 17-4 4m8 0-4 4m8-1-4 4M6 21l5 3v6" fill="none"/>',
    skin: '<path d="M10 22Q6 6 24 6t14 16q8-1 3 7l-3 1q-3 11-14 11T10 30q-8-1-5-8Z"/><path d="M17 21v3m14-3v3M20 30q4 4 8 0" fill="none"/>',
    hair: '<path d="M8 37Q4 24 8 14q6-13 25-8l-2 3q15 5 8 29l-7-7-4-12q-4 7-14 9l3-7Z"/><path d="M12 17q4-8 14-8" fill="none" stroke="#fff" opacity=".55"/>',
    ball: '<circle cx="24" cy="24" r="18"/><path d="M12 20q3-8 10-8" fill="none" stroke="#fff" stroke-width="4" opacity=".8"/><path d="M28 23h1m5 5h1m-14 1h1m5 5h1m-12-1h1" stroke-width="3" opacity=".45"/>',
    club: '<path fill="#d4e5e9" d="m17 34 17-29 3 2-16 29Z"/><path d="M7 28q7-5 17 4l-3 8q-20 4-14-12Zm23-15 5-10 4 2-5 11Z"/><path d="m10 31 9 3m-9 1 7 2" fill="none"/>'
  };
  function itemArt(k, v) {
    const f = gender() === 'f';
    const base = { shirt: f ? '#ffffff' : '#cdf24a', cap: f ? '#ffffff' : '#37477f', pants: '#3d4d80', shoes: '#ffffff',
      hair: f ? '#93552f' : '#51352a', skin: f ? '#ffe6d1' : '#ffe1c6', ball: '#ffffff', club: '#839aaa' };
    const color = SC.lookPalette(k, v) || base[k];
    return `<svg viewBox="0 0 48 48" fill="${color}" stroke="#132d36" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${partArt[f && k === 'pants' ? 'skirt' : k]}</svg>`;
  }
  const worn = k => G.look?.[k] || 0;
  const collectionCount = () => parts.reduce((n, k) => n + 2 + Number(owned(G, k, 2)), 0);
  const closetCard = () => `<button class="glocker" data-g="closet">
    <span class="gportrait"><canvas data-avatar="bust" aria-hidden="true"></canvas></span>
    <span><b>내 캐릭터 꾸미기</b><small>옷장 · ${collectionCount()} / ${parts.length * 3} 수집</small></span>
    <span class="gkit">${['shirt', 'cap', 'ball'].map(k => itemArt(k, worn(k))).join('')}</span><i aria-hidden="true">›</i></button>`;
  // 작은 초상화와 전신 미리 보기. 그리는 동안에만 임시 조합을 적용하고 저장 상태는 건드리지 않는다.
  function avatar(preview) {
    const cv = $('#golf canvas[data-avatar]'), A = art(); if (!cv || !A) return;
    const draw = () => {
      try {
        if (preview) SC.previewLook = preview;
        if (!A.paintAvatar || !A.paintAvatar(cv, gender(), cv.dataset.avatar === 'bust')) A.paintThumb(cv, 'addr', 'fairway', 'iron', gender());
      } finally { if (preview) SC.previewLook = null; }
    };
    try { draw(); keep(cv, draw); } catch (e) { cv.hidden = true; }
  }
  function closet(k = 'shirt', v = worn(k), focus = '', message = '') {
    if (!parts.includes(k) || ![0, 1, 2].includes(v)) return;
    leave();
    const x = WARDROBE[k], count = collectionCount(), active = v === worn(k), mine = owned(G, k, v);
    const cost = mine ? 0 : x.price, short = cost && G.coins < cost;
    const name = i => i ? x.colors[i - 1] : '기본';
    const hint = !mine && x.goal ? x.goal + ' 시 획득' : short ? `코인 ${cost - G.coins}개 더 필요해요 · 카메라 운동으로 모아요`
      : k === 'club' || k === 'ball' ? '장비 색을 바꿔도 성능은 그대로예요' : '운동과 투어에서 함께 써요';
    const el = $('#golf'), top = focus ? el.scrollTop : 0;
    el.innerHTML = `<div class="gin gcloset${into('closet')}">
      <div class="gbar"><button class="gx" data-g="home">‹ 투어</button><b>내 옷장</b>${COIN(G.coins)}</div>
      <div class="gfitting">
        <canvas data-avatar="full" aria-label="캐릭터 미리 보기"></canvas>
        <div><small>${active ? '사용 중' : '미리 보기'}</small><h2>${name(v)} ${x.name}</h2>
        <span>수집 <b>${count}</b> / ${parts.length * 3}</span><meter value="${count}" max="${parts.length * 3}" aria-label="수집한 색상"></meter>
        <button class="gchip" data-g="pick">${gender() === 'f' ? '여' : '남'} · 캐릭터 변경</button></div>
      </div>
      <div class="gparts" role="group" aria-label="꾸밀 곳">${parts.map(id => `<button data-g="part" data-k="${id}" aria-pressed="${id === k}">${itemArt(id, worn(id))}${WARDROBE[id].name}</button>`).join('')}</div>
      <div class="glooks" role="group" aria-label="${x.name} 색상">${[0, 1, 2].map(i => `<button data-g="swatch" data-k="${k}" data-v="${i}" aria-pressed="${i === v}">${itemArt(k, i)}<b>${name(i)}</b>
        <small>${worn(k) === i ? '사용 중' : owned(G, k, i) ? i === 2 && (x.price || x.goal) ? '보유' : '무료' : x.price ? '코인 ' + x.price + '개' : '도전 보상'}</small></button>`).join('')}</div>
      <p class="glookhelp" role="status">${message || hint}</p>
      <button class="gbtn" data-g="wear" data-k="${k}" data-v="${v}" ${active || short || (!mine && !cost) ? 'disabled' : ''}>${active ? '사용 중' : mine ? '적용하기' : cost ? `코인 ${cost}개로 구매하기` : '아직 잠겨 있어요'}</button>
    </div>`;
    el.scrollTop = top; avatar({ ...G.look, [k]: v }); icons(); arrived();
    const target = focus ? el.querySelector(focus) : el.querySelector('button');
    if (target) target.focus({ preventScroll: true });
  }
  function applyLook(k, v) {
    if (!parts.includes(k) || ![0, 1, 2].includes(v)) return;
    const x = WARDROBE[k], mine = owned(G, k, v);
    const apply = () => {
      const before = { coins: G.coins, closet: G.closet, look: G.look };
      if (!wear(G, k, v, !mine)) return;
      const saved = host.save();
      if (saved) {
        void host.usage.record('baro_tour_outfit_changed');
        sfx('chime', 'par');
      }
      else Object.assign(G, before); // 저장 실패 시 첫 구매 차감도 취소한다.
      closet(k, v, `[data-g="swatch"][data-v="${v}"]`, saved ? '적용했어요' : '저장하지 못했어요. 기기의 저장 공간을 확인해 주세요.');
    };
    if (mine) return apply();
    if (x.price && G.coins >= x.price) ask({ t: `${x.colors[1]} ${x.name} 구매`, b: `코인 ${x.price}개를 쓰고 바로 적용해요`,
      n: `구매 후 코인 ${G.coins - x.price}개 · 산 색상은 다시 골라도 무료예요`, yes: '구매하기', ic: 'coin' }, apply);
  }

  /* ---------- 투어 홈 ---------- */
  // 코스를 둘러봐도 치던 라운드는 건드리지 않는다. 시작을 확인할 때에만 새 라운드로 바꾼다.
  const selectedCourse = () => courseOf(G.course || (G.round && G.round.course));
  function courseCard(r, rs, dim) {
    const c = selectedCourse(), g = gender(), playing = r && courseOf(r.course);
    const pb = bestOf((G.rounds || []).filter(x => courseOf(x.course) === c));
    return `<section class="gcard course" data-course="${c.id}">
      <div class="gcover">${coverHTML()}
        <div class="gcaption" aria-live="polite">
          <small>${pb == null ? '18 HOLES' : '18홀 · 최고 ' + pb + '타'}</small>
          <h2>${c.name}</h2>
          <p>파 ${parOf(c)} · ${g === 'f' ? '앞 티 ' : ''}${lenOf(c, g).toLocaleString()}m</p>
        </div>
      </div>
      <div class="gcourses" role="group" aria-label="새 라운드 코스">
        ${Object.values(COURSES).map(x => `<button data-g="course" data-k="${x.id}" aria-label="${x.name}" aria-pressed="${x === c}">${x.label}</button>`).join('')}
      </div>
      <p class="gcourse-note">${c.tip}</p>
      ${dim ? '<p class="gnote warn">공이 없어요 · 운동하면 1분에 1개씩 받아요</p><button class="gbtn" data-g="workout">운동하러 가기</button>' : ''}
      ${r ? `<button class="gbtn${dim ? ' ghost' : ''}" data-g="resume">${playing !== c ? playing.label + ' · ' : ''}${rs.done ? '라운드 결과 보기' : `이어하기 · ${rs.hole}번 홀`}</button>
        ${rg(r) !== g && !rs.done ? `<p class="gnote">치던 라운드는 ${teeName(rg(r))}로 이어 쳐요</p>` : ''}
        <button class="gbtn ghost" data-g="new">${c.label} · 새 라운드</button>` : `<button class="gbtn${dim ? ' ghost' : ''}" data-g="new">라운드 시작</button>`}
    </section>`;
  }
  const STAT = [['dist', '비거리'], ['acc', '정확도'], ['stab', '안정감']];
  const fmtPar = d => d === 0 ? 'E' : (d > 0 ? '+' : '') + d;
  const COIN = n => `<span class="gcoin" role="img" aria-label="코인 ${n}개">${IC('coin') || '<i aria-hidden="true"></i>'}<b aria-hidden="true">${n}</b></span>`; // 코인 그림이 없으면 CSS 동전
  const wkLabel = id => { const s = String(id); return `${+s.slice(4, 6)}/${+s.slice(6)} 주`; };
  const pts = w => Math.round(w ? w.xp : 0); // 주간 운동 점수(화면에는 정수)
  const delta = (d, unit, goodUp) => d == null ? '' : `<em class="${d === 0 ? '' : (d > 0) === goodUp ? 'up' : 'down'}">${d === 0 ? '같음' : (d > 0 ? '▲' : '▼') + ' ' + Math.abs(d) + unit}</em>`;
  const teeName = g => g === 'f' ? '여 · 앞 티' : '남 · 기본 티';
  // 첫 화면은 코스와 시작 버튼. 능력치·수집·대회 기록은 아래로 이어진다.
  function home(keep) {
    leave();
    sync(); // 날짜가 바뀌었을 수 있다 (주간 기준, 주말 대회 마감)
    SC.scene = selectedCourse().id;
    const S = host.state(), t = todayStr(), r = G.round, b = best(), wk = G.week || {}, g = gender(), tgt = tgtOf(S), P = { stats: G.stats, gender: g, clubs: G.clubs };
    const av = avgOf(G.rounds), avg = av == null ? null : av.toFixed(2); // 베스트와 같은 라운드(v6 눈금)로만 센다
    const rs = r ? resumeOf(r) || { hole: r.hole + 1, done: false } : null, dim = !hasBall() && !(rs && rs.done); // dim = 공이 없어 칠 수 없다: '운동하러 가기'가 먼저
    const lv = SC.LEVELS[S.level] ? S.level : 'normal'; // 고른 난이도: '매일 1시간이면 약 N일'은 그 난이도의 성장 배율로 센다
    // 능력치 막대 = 운동으로 쌓은 값 + 주간 체크 보너스(다른 색). ▲는 이번 주에 운동으로 오른 만큼
    const base = statsOf(G.xp, tgt), bon = KEYS.some(k => G.stats[k] > base[k]), lapsed = !bon && !S.demo && (S.checks || []).length > 0;
    // '프로까지 온 길' 막대와 %는 양 끝 글자(120타 … 69타)대로 예상 타수 기준(몸 능력치만): 처음 몇 주의 성장이 바로 보인다.
    // 그 아래 '약 N일'은 다른 것(쌓을 점수)을 센다: 지금 고른 난이도로 매일 1시간씩 할 때 남은 날 — 그래서 난이도 이름을 함께 적는다
    const pro = clamp((SCALE[0] - expOf(G.stats, {}, g)) / (SCALE[0] - SCALE[4]), 0, 1), left = daysToPro(G.xp, tgt, LVMUL[lv]), i7 = maxOf('i4', P) - 3 * (maxOf('i4', P) - maxOf('i9', P)) / 5;
    const el = $('#golf'), top = keep ? el.scrollTop : 0;
    el.innerHTML = `<div class="gin ghome${into('home')}">
      <div class="gbar"><button class="gx" aria-label="나가기" data-g="close">‹</button><b>바로 투어</b><span class="gtop">${COIN(G.coins)}<span class="gballs">${BALL()}<b>${ballsTxt()}</b></span></span></div>
      ${courseCard(r, rs, dim)}
      ${closetCard()}
      ${compBar(t)}
      ${fiveCard()}
      <section class="gcard me"><div class="gme"><div class="gav"><canvas data-pose="addr" aria-hidden="true"></canvas></div><div><div class="gch"><small>내 골퍼 · ${g === 'f' ? '여' : '남'}</small><button class="gchip" data-g="pick">바꾸기</button></div>
        ${STAT.map(([k, n]) => { const d = base[k] - (wk[k] ?? base[k]), bo = G.stats[k] - base[k]; return `<div class="gstat"><span>${n}<small class="${GOAL[k]}">${SC.GOALS[GOAL[k]]}</small></span><i><em style="width:${base[k]}%"></em>${bo > 0 ? `<u style="width:${bo}%"></u>` : ''}</i><b>${G.stats[k]}</b><small class="${d > 0 ? 'up' : ''}">${d > 0 ? '▲' + d : ''}</small></div>`; }).join('')}</div></div>
        ${bon ? `<p class="gbon"><u></u>주간 체크 보너스</p>` : lapsed ? `<p class="gbon">주간 체크를 하면 능력치 +4까지</p>` : ''}
        <div class="gme3"><div><b>${expNow()}타</b><span>예상 타수</span></div><div><b>${Math.round(maxOf('driver', P))}m</b><span>드라이버</span></div><div><b>${Math.round(i7)}m</b><span>7번 아이언</span></div></div>
        <div class="gpro"><div><span>프로까지 온 길</span><b>${Math.floor(pro * 100 + 1e-6)}%</b></div><i><em style="width:${(pro * 100).toFixed(1)}%"></em></i><p><span>120타</span><span>${left > 0 && pro < 1 ? `${SC.LEVELS[lv].name} · 매일 1시간이면 약 ${left}일` : '프로 수준이에요'}</span><span>69타</span></p></div></section>
      ${compCard(S, t)}
      ${shopCard()}
      <div class="gnums"><div><b>${b ?? '–'}</b><span>18홀 베스트</span></div><div><b>${G.holesTotal}</b><span>누적 홀</span></div><div><b>${avg ?? '–'}</b><span>홀당 평균 타수</span></div></div>
      ${(G.rounds || []).length ? `<section class="gcard"><small>최근 라운드</small>${G.rounds.slice(-5).reverse().map(x => `<div class="grow"><span>${x.date.slice(5).replace('-', '/')} · ${courseOf(x.course).name}${x.comp ? ' <i class="gtag gold">대회</i>' : ''}${x.g ? '' : ' <i class="gtag">예전 눈금</i>'}</span><b>${x.total}타 <small>${fmtPar(x.total - x.par)}</small></b></div>`).join('')}</section>` : ''}
      <div class="gtest"><span>효과음<small>스윙·임팩트·착지·파도 소리</small></span><button class="sw" role="switch" data-g="sfx" aria-checked="${G.sfx !== false}" aria-label="효과음"></button></div>
      <div class="gtest"><span>테스트 모드<small>공 무제한 · 시험이 끝나면 꺼 주세요</small></span><button class="sw" role="switch" data-g="test" aria-checked="${!!G.test}" aria-label="테스트 모드"></button></div>
    </div>`;
    el.scrollTop = top; thumbs(); covers(); icons(); avatar(); arrived();
    // v5에서 올라온 사람: 능력치 숫자가 크게 달라진 까닭을 한 번만 — 예전 숫자와 새 숫자, 그대로 남는 것(공 · 라운드 기록)과 다시 세는 것(베스트)
    if (G.note) {
      const o = G.note, old = okTri(o, 100) ? `예전 ${o.dist} · ${o.acc} · ${o.stab} → 지금 ${G.stats.dist} · ${G.stats.acc} · ${G.stats.stab}<br>` : '';
      delete G.note; host.save();
      ask({ t: '능력치 눈금이 바뀌었어요', b: `${old}120타에서 다시 시작해<br>운동한 만큼 자라요`, n: '공과 라운드 기록은 그대로예요<br>18홀 베스트는 새 눈금으로 다시 세요', yes: '확인', no: null });
    }
  }
  const sunday = t => new Date(t + 'T12:00:00').getDay() === 0;
  const compSum = R => R.strokes.reduce((s, x) => s + x, 0) + (holeDone(R) ? 0 : R.cur || 0);
  const whereAt = R => holeDone(R) ? `${R.strokes.length}홀까지` : `${R.hole + 1}번 홀 치는 중`; // 치던 라운드가 어디까지 갔는지 — 대회 알림 줄 · 대회 카드 · '새 라운드' 확인 창이 같은 말을 쓴다(타수는 compSum: 치던 홀의 타수까지)
  // 주말 대회 알림 줄: 주말엔 시작 · 이어하기 · 결과. 주가 바뀐 뒤엔 지난주 최종 결과(운동 점수까지 확정)를 한 번 볼 때까지
  function compBar(t) {
    const st = compState(G, t), id = weekId(t), w = weekRec(G, id), R = G.comp && G.comp.week === id ? G.comp.round : null, till = sunday(t) ? '오늘까지' : '일요일까지';
    const row = (tag, sub, btn) => `<section class="gcbar${st.open ? ' open' : ''}"><div><b>${IC('trophy')}주말 대회</b><i class="gtag gold">${tag}</i><span>${sub}</span></div>${btn}</section>`; // .open = 토·일(깃발 줄 장식)
    if (st.open && st.state === 'none') return row(till, '18홀 한 번 · 공 제한 없음', `<button class="gbtn gold" data-g="cstart">대회 시작</button>`);
    if (st.open && st.state === 'playing' && R) { const fin = R.strokes.length >= LINKS.holes.length; return row(till, fin ? `${compSum(R)}타 · 18홀을 다 쳤어요` : `${compSum(R)}타 · ${whereAt(R)}${rg(R) !== gender() ? ` · ${rg(R) === 'f' ? '앞 티' : '기본 티'}` : ''}`, `<button class="gbtn gold" data-g="cresume">${fin ? '결과 보기' : '이어하기'}</button>`); }
    if (st.open && weekState(w) === 'done') return row('이번 주 완료', `${w.score}타 · 운동 ${pts(w)}점`, `<button class="gbtn ghost" data-g="cresult">결과 보기</button>`);
    const lid = weekId(SC.shift(weekOf(t), -7)), lw = weekRec(G, lid);
    if (weekState(lw) === 'done' && !(G.seen >= lid)) return row('지난주 최종', `${lw.score}타 · 운동 ${pts(lw)}점`, `<button class="gbtn gold" data-g="cpast" data-w="${lid}">결과 보기</button>`);
    return '';
  }
  // 주말 대회 카드 (V6 3.5): 이번 주 운동 점수 · 대회 타수 · 운동한 날 · 지난 기록(끝낸 주는 누르면 그 주 결과)
  function compCard(S, t) {
    const st = compState(G, t), id = weekId(t), v = compVs(G, id, t), vd = compVerdict(v), w = v.cur, last = v.last, ls = weekState(last), ws = weekState(w), R = G.comp && G.comp.week === id ? G.comp.round : null;
    const mon = weekOf(t), did = new Set(S.demo ? [] : (S.history || []).filter(e => e.date >= mon && ballsFor(e) > 0).map(e => e.date)), DN = ['월', '화', '수', '목', '금', '토', '일'], on = DN.filter((n, i) => did.has(SC.shift(mon, i)));
    const dots = DN.map((n, i) => { const d = SC.shift(mon, i); return `<i class="${did.has(d) ? 'on' : ''}${d === t ? ' now' : ''}${i > 4 ? ' we' : ''}">${n}</i>`; }).join('');
    const lastTxt = ls === 'done' ? `지난주 ${last.score}타` : ls === 'dnf' ? '지난주 미완료' : '';
    const tag = !st.open ? '토·일에 열려요' : st.state === 'done' ? '이번 주 완료' : ''; // 주말의 마감 안내는 위쪽 알림 줄에
    const score = ws === 'done' ? `<div><b>${w.score}타</b><span>대회 타수 · ${fmtPar(w.score - w.par)}</span>${delta(v.dScore, '타', false) || (lastTxt ? `<em>${lastTxt}</em>` : '')}</div>`
      : ws === 'dnf' ? `<div><b>미완료</b><span>이번 주 대회 · ${w.holes}홀</span></div>`
      : st.state === 'playing' && R ? `<div><b>${compSum(R)}타</b><span>${whereAt(R)}</span>${lastTxt ? `<em>${lastTxt}</em>` : ''}</div>`
      : `<div><b>${ls === 'done' ? last.score + '타' : ls === 'dnf' ? '미완료' : '–'}</b><span>지난주 대회</span></div>`;
    const past = (G.weeks || []).filter(x => x.week < id && (weekState(x) !== 'none' || x.xp > 0)).slice(-4).reverse();
    const prow = x => { const s = weekState(x), cells = `<span>${wkLabel(x.week)}</span><b class="${s}">${s === 'done' ? `${x.score}타` : s === 'dnf' ? '미완료' : '–'}</b><b>${pts(x)}점</b>`; return s === 'done' ? `<button class="r" data-g="cpast" data-w="${x.week}" aria-label="${wkLabel(x.week)} 대회 결과 · ${x.score}타 · 운동 ${pts(x)}점">${cells}</button>` : `<div class="r">${cells}</div>`; };
    return `<section class="gcard gcomp${st.open ? ' open' : ''}"><div class="gch"><small>주말 대회</small>${tag ? `<span class="gtag${st.open ? ' gold' : ''}">${tag}</span>` : ''}</div>
      <div class="gcw"><div><b>${pts(w)}점</b><span>이번 주 운동 점수</span>${pts(last) > 0 ? (v.dXp > 0 ? delta(v.dXp, '점', true) : vd.x === 1 ? `<em class="up">지난주만큼</em>` : `<em>지난주 ${pts(last)}점</em>`) : ''}</div>${score}</div>
      <div class="gdays" role="img" aria-label="이번 주 운동 ${on.length}일${on.length ? ' · ' + on.join(' ') : ''}">${dots}</div>
      <p class="gnote">${st.open ? '타수와 운동 점수로 지난주의 나와 겨뤄요' : '운동으로 쌓은 능력치로 18홀 한 번 · 공 제한 없음'}</p>
      ${past.length ? `<div class="gwk"><div class="h"><span>지난 기록</span><span>타수</span><span>운동 점수</span></div>${past.map(prow).join('')}</div>` : ''}</section>`;
  }
  // 클럽 (V6 3.4): 레벨 · 효과 · 값. 코인이 모자라면 누를 수 없다 — 올릴 수 있는 것이 하나도 없으면 몇 개 더 모으면 되는지와 모으는 길(운동하러 가기)을 알려 준다
  function shopCard() {
    const gain = gearGain(G.stats, G.clubs, gender()), need = coinGap(G);
    return `<section class="gcard gshop"><div class="gch"><small>클럽${gain >= 0.05 ? ` · 예상 타수 −${gain.toFixed(1)}타` : ''}</small>${COIN(G.coins)}</div>
      ${GEAR.map(x => { const lv = gearLv(G.clubs, x.k), cost = costOf(lv), short = cost != null && G.coins < cost;
        return `<div class="ggear${hasIcon() ? ' ic' : ''}" data-k="${x.k}" tabindex="-1">${hasIcon() ? `<span class="gib">${IC(x.k, lv)}</span>` : ''}<div><div class="ggn"><b>${x.name}</b><span>Lv ${lv}</span><span class="gpip" aria-hidden="true">${Array.from({ length: MAXLV }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</span></div>
          <p>${gearStep(x.k, lv)}</p></div>
          ${cost == null ? `<span class="gmax">최고</span>` : `<button class="gup" data-g="up" data-k="${x.k}" ${short ? 'disabled' : ''} aria-label="${x.name} ${lv + 1}레벨로 올리기 · 코인 ${cost}개${short ? ' · 코인 부족' : ''}">${IC('coin') || '<i aria-hidden="true"></i>'}${cost}</button>`}</div>`; }).join('')}
      ${need > 0 ? `<p class="gnote">코인 ${need}개 더 모으면 올릴 수 있어요 · 카메라로 운동하면 1분에 최대 1개</p><button class="gbtn ghost sm" data-g="workout">운동하러 가기</button>` : `<p class="gnote">카메라로 인정된 운동이 코인이 돼요</p>`}</section>`;
  }
  function askUp(k) {
    const x = GEAR.find(x => x.k === k), lv = gearLv(G.clubs, k), cost = costOf(lv); if (!x || cost == null || G.coins < cost) return;
    const g = gender(), d = gearGain(G.stats, Object.assign({}, G.clubs, { [k]: lv + 1 }), g) - gearGain(G.stats, G.clubs, g); // 이 한 단계로 줄어드는 타수
    ask({ t: `${x.name} Lv ${lv} → ${lv + 1}`, b: `<b>${gearStep(k, lv)}</b><br>예상 타수 약 −${d.toFixed(2).replace(/0$/, '')}타`, n: `코인 ${cost}개를 써요 · 남는 코인 ${G.coins - cost}개`, yes: '올리기', ic: k, lv: lv + 1 }, () => {
      if (!upgrade(G, k)) return home(true);
      if (host.save()) void host.usage.record('baro_tour_club_upgraded');
      sfx('chime', 'par'); home(true);
      // 화면을 새로 그렸으니 포커스를 같은 줄로 돌려준다 (다음 값 버튼, 못 누르면 그 줄)
      const row = $(`#golf .ggear[data-k="${k}"]`), btn = row && row.querySelector('.gup:not(:disabled)'); if (row) { row.classList.add('new'); try { (btn || row).focus({ preventScroll: true }); } catch (e) {} }
    });
  }
  // 코스 표지: 바다·모래 언덕·깃발
  const coverSVG = () => `<svg viewBox="0 0 320 110" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="gcv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd59a"/><stop offset="1" stop-color="#ff9e7a"/></linearGradient></defs>
    <rect width="320" height="110" fill="url(#gcv)"/><circle cx="250" cy="52" r="18" fill="#fff3c8"/><rect y="62" width="320" height="18" fill="#4f93be"/><path d="M0 74 Q60 62 130 72 T320 70 V110 H0Z" fill="#7fae5c"/><path d="M0 92 Q90 78 190 90 T320 86 V110 H0Z" fill="#4d7a46"/>
    <ellipse cx="150" cy="80" rx="26" ry="5" fill="#9fd07a"/><line x1="156" y1="80" x2="156" y2="56" stroke="#fff" stroke-width="1.5"/><path d="M156 56 l14 4 l-14 4z" fill="#ff6b57"/><ellipse cx="96" cy="88" rx="16" ry="3.5" fill="#e7d7a4"/></svg>`;

  /* ---------- 5타 도전 ---------- */
  const fiveOf = k => G.five && G.five[k] || { shots: [] };
  const fiveLabel = (k, v) => v == null ? '–' : k === 'putt' ? v + '/5' : v.toFixed(1) + 'm';
  const shotLabel = (k, v) => k === 'putt' ? (v ? '성공' : '실패') : k === 'drive' && !v ? 'OB' : fiveLabel(k, v);
  function fiveCard() {
    return `<section class="gcard gfive"><div class="gch"><h2>5타 도전</h2><small>${IC('trophy')}개인 최고 기록</small></div>
      <p>${G.test ? '공 무제한' : '한 타에 공 1개'} · 한 타씩 자동 저장</p>
      ${fiveKeys.map(k => {
        const x = FIVE[k], a = fiveOf(k);
        return `<button data-g="five" data-k="${k}"><i aria-hidden="true">${IC({ near: 'wedge', putt: 'putter', drive: 'driver' }[k])}</i><span>${x.name}<small>${x.goal}</small></span><span>${fiveLabel(k, a.best)}<small>${a.shots.length ? (a.shots.length + 1) + '타째 이어하기' : '시작'} ›</small></span></button>`;
      }).join('')}
      ${G.caddie ? `<button class="gbtn ghost sm" data-g="caddie" data-k="${G.caddie}" aria-pressed="true">${SC.EX[G.caddie].name} 담기 취소</button>` : ''}
    </section>`;
  }
  // 플레이 화면을 다시 그리거나 다음 샷으로 넘어갈 때는 새로운 회차를 만들지 않는다.
  function playOpened(resumed) {
    if (resumed) void host.usage.record('baro_tour_play_resumed');
    else void host.usage.record('baro_tour_play_started');
  }
  function playFinished() { void host.usage.record('baro_tour_play_finished'); }
  function shotTaken() { void host.usage.record('baro_tour_shot_taken'); }
  function fiveStart(k, nextShot = false) {
    if (!fiveKeys.includes(k)) return;
    const shots = fiveOf(k).shots, n = shots.length, round = fiveRound(k, n, gender());
    if (n) round.last = `${n}타째 · ${shotLabel(k, shots[n - 1])}`;
    drill = { k, n, round };
    play();
    if (!nextShot) playOpened(n > 0);
  }
  function fiveResult(k, r) {
    leave();
    const x = FIVE[k], tone = r.better ? 'great' : 'par';
    $('#golf').innerHTML = `<div class="gin gfin gfive-result ${tone}${into('five')}">
      <div class="gbar"><button class="gx" data-g="home">투어</button><b>${x.name} · 5타 도전</b><span class="gballs">${BALL()}<b>${ballsTxt()}</b></span></div>
      <div class="ghero">${SCN()}<div class="ghd center">
        <div class="gttl"><h1 class="gres">${fiveLabel(k, r.score)}</h1></div>
        <p class="gdim">${x.goal} · ${r.better ? `<b class="gbest">${r.prev == null ? '첫 기록' : '개인 최고 기록!'}</b>` : '개인 최고 ' + fiveLabel(k, r.prev)}</p>
      </div></div>
      <div class="gshots">${r.shots.map((v, i) => `<div><small>${i + 1}타</small>${shotLabel(k, v)}</div>`).join('')}</div>
      ${tipHTML({ t: x.tip, ex: [x.ex] })}
      <button class="gbtn ghost" data-g="five" data-k="${k}">다시 도전</button>
      <button class="gx" data-g="home">투어 홈</button>
    </div>`;
    $('#golf').scrollTop = 0;
    scene({ kind: 'round', tone, hole: 0, gender: gender(), comp: false }, (A, cv) => A.paintCover(cv, { gender: gender(), mood: 'dusk', comp: false }));
    icons(); arrived(true); sfx('chime', tone);
  }

  /* ---------- 홀 화면 ---------- */
  const rg = R => R && R.g === 'f' ? 'f' : 'm'; // 라운드의 티·캐릭터 (v5에서 치던 라운드는 남자 티)
  // 치는 선수: 지금 능력치·클럽. R.pl이 있으면 그 값으로 고정(시작 시점 능력치로 치는 대회용)
  const me = R => R && R.pl ? { stats: R.pl.stats, clubs: R.pl.clubs || {}, gender: rg(R) } : { stats: G.stats, clubs: G.clubs || {}, gender: R ? rg(R) : gender() };
  const hole = () => { const R = RD(); return holesOf(courseOf(R.course), rg(R))[R.hole]; };
  const keyOf = c => c.id === 'iron' ? 'i' + c.num : c.id;
  function curClub(R, h) { const P = me(R), list = clubs(R.ball, h, P), d = keyOf(club(R.ball, h, P)); return { list, c: list.find(c => keyOf(c) === R.clubSel) || list.find(c => keyOf(c) === d) || list[0] }; }
  const SPK = on => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3.5 9.2h3.8L12.5 5v14l-5.2-4.2H3.5z" fill="currentColor"/>${on ? '<path d="M15.6 9a4.4 4.4 0 0 1 0 6M18.2 6.4a8.2 8.2 0 0 1 0 11.2" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>' : '<path d="M16 9.5l5 5M21 9.5l-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'}</svg>`;
  // 핀 위치를 샷 방향 기준으로: s = 앞으로 거리, lat = 옆 거리
  const pinRel = (h, b, u) => { const dx = h.dx - b.x, dy = h.len - b.y; return { s: dx * u.x + dy * u.y, lat: dx * u.y - dy * u.x }; };
  // 샷이 끝나 다시 그린 화면(after)에서는 스윙 버튼이 0.4초(GRACE) 뒤부터 다음 스윙(탭인)을 받는다: '빨리 보기'와 '스윙'이 같은 버튼이라, 날아가는 동안 누르던 손가락이 다음 스윙을 시작해 조준·클럽이 잠기는 일이 없게.
  // 날아가는 동안 누르던 손은 그 박자가 멈출 때까지 더 기다리고(beat), 기다리는 동안 또 누르면 그만큼 더 기다린다. 기다리는 동안(.wait) 버튼은 날아갈 때의 모습('빨리 보기') 그대로 있다가, 받을 수 있게 되면 '스윙'(탭인)으로 바뀐다 — 버튼의 글자가 늘 지금 누르면 일어날 일이다.
  // 다른 화면에서 막 들어왔을 때도 0.4초는 받지 않는다(들어오는 버튼을 두 번 누른 손가락): 그동안 버튼은 제 글자('스윙' · '탭인')를 단 채 흐린 모습(.wait.in)이다.
  // 조준 · 클럽 · 지도 탭 · 멀리건은 기다리지 않는다(그것들로 화면을 다시 그려도 남은 기다림은 이어진다)
  const FAST = '빨리 보기 ▸▸';
  let after = false, waitT = 0;
  function waitOff() {
    clearTimeout(waitT); const el = $('#golf .play-g.wait'); if (!el) return;
    el.classList.remove('wait', 'in');
    const b = el.querySelector('.gswing'), t = b && b.querySelector('b'); if (!b || !ui) return;
    if (b.dataset.g === 'wait') { b.dataset.g = ui.btn[0]; b.innerHTML = ui.btn[1]; } else if (t && ui.phase === 'ready') t.textContent = '스윙'; // 탭인 · 운동하러 가기는 제 버튼으로, 스윙은 글자만
  }
  const waitOn = ms => { clearTimeout(waitT); waitT = setTimeout(waitOff, ms); };
  // 기다림은 다 그린 화면이 처음 나온 뒤(첫 프레임, 그 프레임으로 미뤄 둔 지도 그리기까지 끝난 뒤)부터 센다 — 그리느라 화면이 멈춘 동안 기다림이 끝나 버려, 밀려 있던 탭이 곧바로 받아들여지는 일이 없게. 그때까지 readyAt은 Infinity
  // keep = 이어받은 기다림(다시 그리기 전의 readyAt), 없으면 그때부터 GRACE. 방금까지 누르던 손(beat: 날아가는 동안의 '빨리 보기' · 기다리는 동안의 탭)이면 그 박자가 멈출 때까지
  let armR = 0;
  const arm = keep => {
    const u = ui; cancelAnimationFrame(armR);
    armR = requestAnimationFrame(() => setTimeout(() => { if (ui !== u) return; const now = performance.now(); u.readyAt = Math.max(keep || now + GRACE, beat.till); waitOn(u.readyAt - now); }, 0));
  };
  // e = 누른 이벤트(누른 때와 자리, 키보드는 없음). 아직 받을 때가 아니거나 버튼이 아직 기다리는 모습이면(타이머가 조금 늦을 수 있다) 받지 않고, 그 손의 박자만큼 더 기다린다
  const tooSoon = e => {
    const at = when(e); if (!ui || (at >= ui.readyAt && !$('#golf .play-g.wait'))) return false;
    const till = beat.tap(at, e && e.clientX, e && e.clientY); if (ui.readyAt < Infinity) { ui.readyAt = Math.max(ui.readyAt, till); waitOn(ui.readyAt - performance.now()); } // 아직 세기 전이면(arm) 셀 때 이 탭의 박자까지 본다
    return true;
  };
  function play() {
    killStage(); clearTimeout(introT); clearTimeout(preT); clearTimeout(waitT); cancelAnimationFrame(armR); mapWait();
    // 스윙 버튼을 기다리게 할까: 샷 직후(fast — '빨리 보기' 모습) · 다른 화면에서 막 들어옴(enter) · 기다리는 중에 다시 그림(held — 남은 만큼)
    const enter = into('play'), held = ui && ui.readyAt > performance.now() ? ui : null, fast = after || !!(held && held.fast), grace = fast || !!enter || !!held; after = false;
    const R = RD(), h = hole(), wind = drill ? { x: 0, y: 0, sp: 0 } : windFor(h, R.hole, R.seed), { list, c } = curClub(R, h);
    const course = courseOf(R.course); SC.scene = course.id;
    const dist = Math.hypot(h.dx - R.ball.x, h.len - R.ball.y), putt = c.id === 'putter';
    const tot = R.strokes.reduce((s, x) => s + x, 0), parSoFar = course.holes.slice(0, R.strokes.length).reduce((s, x) => s + x.par, 0);
    const intro = R.cur === 0 && R.intro !== R.hole, toast = R.toast; R.intro = R.hole; R.toast = null;
    const tapin = dist <= 1 && R.ball.lie === 'green', far = putt ? 0 : Math.max(...list.map(x => x.max)); // far = 지금 자리에서 가장 멀리 가는 클럽(지도가 그 구간만 보여 준다)
    if (putt) R.target = null; // 퍼팅은 목표 지점 없이 방향(경사)만
    const tg = R.target, tgd = tg ? Math.hypot(tg.x - R.ball.x, tg.y - R.ball.y) : null;
    const step = putt ? (c.max > 16 ? 4 : 2) : c.max > 150 ? 50 : c.max > 60 ? 25 : c.max > 25 ? 10 : 5, ticks = []; for (let m = step; m < c.max; m += step) ticks.push(m);
    const brk = putt && h.slope ? breakAim(R.ball, h) : 0, wdeg = (Math.atan2(wind.x, wind.y) * 180 / Math.PI).toFixed(0);
    const windTo = ['앞', '오른쪽 앞', '오른쪽', '오른쪽 뒤', '뒤', '왼쪽 뒤', '왼쪽', '왼쪽 앞'][(Math.round(+wdeg / 45) + 8) % 8];
    // 딱 맞는 힘: 끝까지 쳐도 모자라면(full) 눈금이 게이지 끝에 붙고, 물 앞에 끊어 가는 자리면(lay) 그보다 앞에 온다
    const ideal = idealPower(c, R.ball, h, tg), full = !putt && ideal >= 0.995, lay = !putt && !tg && dist > c.max && !full;
    const ctag = R.comp ? (compOver() ? '대회 마감' : sunday(todayStr()) ? '오늘 자정까지' : '주말 대회') : ''; // 일요일에는 마감을 알려 준다
    // 맨 아래 큰 버튼: 스윙(btn 없음) · 공이 없으면 '운동하러 가기' · 홀 바로 옆이면 탭인. [동작, 글자] — 샷 직후에는 잠깐 '빨리 보기' 모습으로 있다가 제 버튼이 된다(waitOff)
    const btn = !hasBall() ? ['workout', '<b>운동하러 가기</b>'] : tapin ? ['tapin', '탭인 (1타)'] : null;
    const lab = m => m / c.max > 0.97 ? '' : `<span style="left:${(m / c.max * 100).toFixed(1)}%">${m}</span>`; // 눈금 숫자는 막대 아래 줄에 따로(딱 맞는 자리 표시·이름표와 겹치지 않게). 끝에 붙은 것은 뺀다
    const title = drill ? `${FIVE[drill.k].name} · ${drill.n + 1}/5` : `${R.hole + 1}번 홀 · 파 ${h.par}`;
    const sub = drill ? `<span>${FIVE[drill.k].goal}</span><span>최고 ${fiveLabel(drill.k, fiveOf(drill.k).best)}</span>`
      : `<span>${R.strokes.length ? `합계 ${tot}타 (${fmtPar(tot - parSoFar)})` : '첫 홀'}${R.mull ? ` · 멀리건 ${R.mull}` : ''}</span><span>${h.fwd ? '앞 티 · ' : ''}${h.tlen}m · 이번 홀 ${R.cur}타</span>`;
    $('#golf').innerHTML = `<div class="gin play-g${R.comp ? ' comp' : ''}${putt ? ' putt' : ''}${hasBall() ? '' : ' noball'}${grace ? (fast ? ' wait' : ' wait in') : ''}${enter}" data-ph="ready">
      <div class="gbar"><button class="gx" data-g="home">투어</button><b>${title}</b><span class="gballs${R.comp ? ' gold' : ''}"><button class="gsnd" data-g="sfx" aria-label="효과음 ${G.sfx !== false ? '끄기' : '켜기'}">${SPK(G.sfx !== false)}</button>${R.comp ? `<b>${ctag}</b>` : `${BALL()}<b>${ballsTxt()}</b>`}</span></div>
      <div class="gsub">${sub}</div>
      <div class="gmap" id="gMap"><canvas id="gMapBg" aria-hidden="true"></canvas>
        ${wind.sp && !putt ? `<div class="gwind" style="--r:${wdeg}deg;--s:${(2.6 - wind.sp * 0.25).toFixed(2)}s" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>` : ''}
        ${tapin ? '' : `<button class="gaimb l" data-g="aimL" aria-label="왼쪽으로 조준">◀</button><button class="gaimb r" data-g="aimR" aria-label="오른쪽으로 조준">▶</button>`}
        <span class="gaimt" id="gAim">${tapin ? '' : tg ? `목표 ${Math.round(tgd)}m` : putt ? (Math.abs(brk) >= 0.5 ? `경사 · ${brk > 0 ? '오른쪽' : '왼쪽'}을 보고 치세요` : '거의 평평해요') : aimTxt(R.aim) || (lay ? '물 앞에 끊어 가는 힘이에요' : '지도를 탭해 목표 지점')}</span>
        ${toast ? `<div class="gtoast ${toast.k || ''}"><b>${toast.t}</b></div>` : ''}<span class="gpinc" id="gPinC" aria-hidden="true" hidden></span>
        ${intro ? `<div class="gintro${R.comp ? ' gold' : ''}" id="gIntro" data-g="intro" aria-hidden="true"><div class="gif"><canvas></canvas><div class="git"><small>${R.comp ? '주말 대회' : course.name}</small><b>${R.hole + 1}<i>번 홀</i></b><span>파 ${h.par} · ${h.fwd ? '앞 티 ' : ''}${h.tlen}m${wind.sp ? ` · 바람 ${wind.sp}m/s` : ''}</span></div></div></div>` : ''}</div>
      <div class="gstage" data-g="stage"><canvas id="gStage" aria-hidden="true"></canvas>
        <div class="gst l"><small>${tg ? '목표까지' : '남은 거리'}</small><b>${tg ? Math.round(tgd) : dist < 30 ? dist.toFixed(1) : Math.round(dist)}m</b><span>${LIE[R.ball.lie] || ''}${tg ? ` · 핀 ${Math.round(dist)}m` : ''}</span></div>
        <div class="gst r"><small>${clubLabel(c)}</small><b>최대 ${Math.round(c.max)}m</b><span>${putt || !wind.sp ? '바람 없음' : `바람 <i class="warr" role="img" aria-label="${windTo} 방향" style="transform:rotate(${wdeg}deg)"></i> ${wind.sp}m/s`}</span></div></div>
      ${list.length > 1 && !tapin ? `<div class="gclubs" role="radiogroup" aria-label="클럽">${list.map(x => `<button role="radio" aria-checked="${x === c}" class="${x === c ? 'on' : ''}" data-g="club" data-k="${keyOf(x)}"><b>${clubShort(x)}</b><small>${Math.round(x.max)}m</small></button>`).join('')}</div>` : ''}
      ${tapin ? '' : `<div class="gauge"><div class="gpow"><div class="gtr"><i id="gPow"></i>${ticks.map(m => `<u style="left:${(m / c.max * 100).toFixed(1)}%"></u>`).join('')}</div><div class="gtk" aria-hidden="true">${ticks.map(lab).join('')}</div><s id="gIdeal" data-p="${ideal.toFixed(3)}" style="left:${Math.min(ideal * 100, 98.6).toFixed(1)}%"></s><small>힘</small></div>
        <div class="gimp"><div class="gtr"><em style="left:${(50 - c.sweet * 50).toFixed(1)}%;width:${(c.sweet * 100).toFixed(1)}%"></em></div><i id="gImp"></i><small>임팩트</small></div></div>`}
      <div class="gmsgrow"><p class="gmsg${hasBall() ? '' : ' warn'}" id="gMsg">${!hasBall() ? (R.last && R.cur ? `${R.last.replace(/ · 남은 [\d.]+m$/, '')} · 공이 없어요` : '공이 없어요 · 운동하면 1분에 1개 · 이 자리에서 이어 쳐요') : tapin ? '홀 바로 옆이에요' : R.last || (full ? '끝까지 채워서 탭 → 가운데에서 한 번 더 탭' : '흰 눈금에서 탭 → 가운데에서 한 번 더 탭')}</p>${R.prev && !R.comp && hasBall() ? `<button class="gmull" data-g="mull">멀리건</button>` : ''}</div>
      ${btn ? `<button class="gswing" data-g="${grace ? 'wait' : btn[0]}">${fast ? FAST : btn[1]}</button>` : `<button class="gswing" id="gSwing" data-g="swing"><b>${fast ? FAST : '스윙'}</b><span class="gsteps" aria-hidden="true"><i></i><i></i><i></i></span></button>`}
    </div>`;
    ui = { phase: 'ready', c, h, wind, t0: 0, p: 0, q: null, ideal: Math.min(ideal, 0.986), near: false, readyAt: grace ? Infinity : 0, fast: grace && fast, btn }; // readyAt은 다 그린 뒤에 정한다(arm)
    const on = $('.gclubs .on'); if (on) on.parentElement.scrollLeft = on.offsetLeft - (on.parentElement.clientWidth - on.offsetWidth) / 2; // 고른 클럽이 보이게
    // 새 홀: 소개 카드(그림)가 지도를 다 덮고 있는 동안에는 지도를 첫 프레임 뒤에 그린다 — 가려진 그림 한 장(40ms쯤)만큼 새 홀 화면이 빨리 뜬다.
    // 그 전에 화면이 다시 그려지거나 바뀌면 그만둔다(mapWait)
    if (intro && introOn(R)) { let t = 0; const r = requestAnimationFrame(() => { t = setTimeout(() => { mapT = null; drawMap(h, R, wind, putt, tapin, far); }, 0); }); mapT = () => { cancelAnimationFrame(r); clearTimeout(t); }; }
    else drawMap(h, R, wind, putt, tapin, far);
    icons();
    // 옆에서 본 장면: 조준 방향으로 지형 띠를 깔고 골퍼·공·핀을 그림
    const A = art();
    if (A) try {
      const b = R.ball, a = Math.atan2(h.dx - b.x, h.len - b.y) + (R.aim || 0) * Math.PI / 180, u = { x: Math.sin(a), y: Math.cos(a) };
      const far = putt ? dist + 8 : Math.max(c.max * 1.3, dist + 40);
      stage = A.createStage($('#gStage'), { kind: c.id, lie: b.lie, strip: A.buildStrip((x, y) => lie(h, x, y), b, u, -40, far), pin: pinRel(h, b, u), wind, still: still(), gender: rg(R), hole: R.hole, comp: !!R.comp });
    } catch (e) { stage = null; }
    sfx('ambient', true);
    arrived();
    if (grace) arm(held && held.readyAt < Infinity ? held.readyAt : 0);
  }
  const aimTxt = a => a ? `조준 ${a > 0 ? '오른쪽' : '왼쪽'} ${Math.abs(a)}°` : '';
  const LIE = { tee: '티', fairway: '페어웨이', rough: '러프', bunker: '벙커', green: '그린', water: '물', ob: 'OB' };
  const FLUB = { fat: '뒤땅', top: '토핑' };
  // 지도를 탭하면 그 지점을 목표로: 조준 방향과 '딱 맞는 힘' 눈금이 바뀜 (퍼팅은 방향만)
  function mapTap(e) {
    if (!ui || ui.phase !== 'ready' || performance.now() - introAt < 400) return; // 소개 카드를 탭해 걷은 바로 뒤의 탭은 카드를 누르던 손가락이다
    const svg = e.currentTarget, pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const m = pt.matrixTransform(svg.getScreenCTM().inverse()), R = RD(), h = ui.h, b = R.ball;
    const t = { x: m.x, y: -m.y }, d = Math.hypot(t.x - b.x, t.y - b.y); if (d < 1) return;
    const pin = Math.atan2(h.dx - b.x, h.len - b.y), dir = Math.atan2(t.x - b.x, t.y - b.y);
    let a = (dir - pin) * 180 / Math.PI; a = ((a + 540) % 360) - 180;
    R.aim = Math.round(clamp(a, -40, 40) * 10) / 10; R.target = ui.c.id === 'putter' ? null : t; host.save();
    if (e.isTrusted) void host.usage.record('baro_tour_map_aimed');
    play();
  }
  // 위에서 본 홀 지도 (볼~핀 구간에 맞춰 확대)
  let view = null, mapSpec = null, mapSize = '';
  // px > 0 이면 '그림 지도': 지형은 캔버스(GolfArt.paintMap)가 그리고 SVG에는 공·핀·조준선 같은 표시만 남긴다. px = 화면 1px이 몇 m인지
  function mapSVG(h, R, wind = { x: 0, y: 0, sp: 0 }, putt = false, px = 0, clear = 20, top = 0, far = 0) {
    const b = R.ball, T = h.tee || { x: 0, y: 0 }, { vb, y1, span, wv, xc, onGreen, cut } = mapView(h, b, far);
    const ty = y => (-y).toFixed(1), sw = px > 0 ? Math.max(span / 220, 1.25 * px) : Math.max(0.6, span / 220);
    view = { sw, span };
    if (px > 0) return mapMarks(h, R, wind, putt, px, vb, onGreen, clear, top, cut ? y1 - 32 * px : 1e9);
    const band = (ya, yb, half) => { const ys = []; for (let y = ya; y < yb; y += 20) ys.push(y); ys.push(yb); return ys.map(y => [cx(h, y) - half, y]).concat(ys.slice().reverse().map(y => [cx(h, y) + half, y])); };
    const poly = pts => pts.map(([x, y]) => x.toFixed(1) + ',' + ty(y)).join(' ');
    const curvy = (ya, yb, ex = 0) => { const ys = []; for (let y = ya; y < yb; y += 8) ys.push(y); ys.push(yb); return ys.map(y => [cx(h, y) - fwHalf(h, y) - ex, y]).concat(ys.slice().reverse().map(y => [cx(h, y) + fwHalf(h, y) + ex, y])); };
    // 페어웨이: 바깥 '퍼스트 컷' 띠 + 줄무늬
    const fw = h.w ? `<polygon class="cut" points="${poly(curvy(h.f0 - 3, h.len - h.gr + 2, 3))}"/><polygon fill="url(#gfw)" points="${poly(curvy(h.f0, h.len - h.gr))}"/>` : '';
    // 벙커: 불규칙한 모양 + 턱(위쪽 그림자)
    const blob = (x, y, r, k) => { const n = 9, pts = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, rr = r * (0.82 + 0.28 * Math.abs(Math.sin(k * 1.7 + i * 2.3))); pts.push([x + Math.cos(a) * rr * 1.12, y + Math.sin(a) * rr * 0.9]); }
      let d = ''; pts.forEach((p, i) => { const n1 = pts[(i + 1) % n], m = [(p[0] + n1[0]) / 2, (p[1] + n1[1]) / 2]; d += (i ? ' Q' : 'M' + (((pts[n - 1][0] + p[0]) / 2).toFixed(1)) + ' ' + ty((pts[n - 1][1] + p[1]) / 2) + ' Q') + p[0].toFixed(1) + ' ' + ty(p[1]) + ' ' + m[0].toFixed(1) + ' ' + ty(m[1]); }); return d + 'Z'; };
    const half = halfOf(h);
    // 나무: OB 바깥에 결정적으로 흩뿌림
    let trees = '', s = (R.hole + 1) * 9301;
    const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let y = -10; y < h.len + 40; y += 16) for (const side of [-1, 1]) { if (side === h.sea) continue; const x = cx(h, y) + side * (half + 6 + rnd() * 14), r = 4 + rnd() * 3, yy = y + rnd() * 8; trees += `<ellipse cx="${(x + r * 0.45).toFixed(1)}" cy="${ty(yy - r * 0.45)}" rx="${(r * 1.05).toFixed(1)}" ry="${(r * 0.8).toFixed(1)}" class="tsh"/><circle cx="${x.toFixed(1)}" cy="${ty(yy)}" r="${r.toFixed(1)}" fill="url(#gtree)"/>`; }
    const sea = h.sea ? (() => { const e = half + 8, pts = (o, w) => { const L = [], Rr = []; for (let y = -60; y <= h.len + 90; y += 20) { const x = cx(h, y) + h.sea * (e + o + 3 * Math.sin(y / 31)); L.push([x, y]); Rr.push([x + h.sea * w, y]); } return L.concat(Rr.reverse()); };
      return `<polygon class="beach" points="${poly(pts(0, 14))}"/><polygon fill="url(#gsea)" points="${poly(pts(12, 400))}"/><polygon fill="url(#gwave)" opacity=".5" points="${poly(pts(12, 400))}"/><polyline class="foam" points="${poly(pts(12, 0).slice(0, pts(12, 0).length / 2))}"/>`; })() : '';
    // 그린까지 거리 표시(100·150·200m)
    const marks = [100, 150, 200].filter(m => h.len - m > 10 && (h.len - m) > b.y + 20 && h.w).map(m => { const y = h.len - m; return `<circle cx="${(cx(h, y) + h.w / 2 - 3).toFixed(1)}" cy="${ty(y)}" r="${(sw * 1.6).toFixed(2)}" class="mk"/><text x="${(cx(h, y) + h.w / 2 - 6).toFixed(1)}" y="${ty(y - sw)}" font-size="${(sw * 5).toFixed(1)}" class="mkt" text-anchor="end">${m}</text>`; }).join('');
    const fs = onGreen ? 0.3 : 1;
    const tp = R.trail ? (typeof R.trail[0] === 'number' ? [R.trail, [b.x, b.y]] : R.trail) : null; // 예전 기록은 [x, y] 한 점
    const trail = tp && tp.length > 1 ? `<path class="trail" d="M${tp.map(p => p[0].toFixed(1) + ' ' + ty(p[1])).join(' L')}" stroke-width="${sw * 1.3}"/>` : '';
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
      <rect class="teebox" x="${T.x - 5}" y="${ty(T.y + 6)}" width="10" height="8" rx="2"/><circle class="tm${h.fwd ? ' f' : ''}" cx="${T.x - 3.5}" cy="${ty(T.y + 3)}" r="0.9"/><circle class="tm${h.fwd ? ' f' : ''}" cx="${T.x + 3.5}" cy="${ty(T.y + 3)}" r="0.9"/>
      ${putt && h.slope && h.slope.m > 0.008 ? slopeMarks(h) : ''}${marks}${trail}
      ${R.target ? `<g class="tgt" transform="translate(${R.target.x.toFixed(1)} ${ty(R.target.y)})"><circle r="${(sw * 4).toFixed(2)}" stroke-width="${(sw * 0.7).toFixed(2)}"/><path d="M${-sw * 6} 0h${sw * 3}M${sw * 3} 0h${sw * 3}M0 ${-sw * 6}v${sw * 3}M0 ${sw * 3}v${sw * 3}" stroke-width="${(sw * 0.7).toFixed(2)}"/></g>` : ''}
      ${(() => { const d = Math.hypot(h.dx - b.x, h.len - b.y), a = Math.atan2(h.dx - b.x, h.len - b.y) + (R.aim || 0) * Math.PI / 180, L = R.target ? Math.hypot(R.target.x - b.x, R.target.y - b.y) : d; return `<line class="aimline" id="gAimLine" x1="${b.x.toFixed(1)}" y1="${ty(b.y)}" x2="${(b.x + Math.sin(a) * L).toFixed(1)}" y2="${ty(b.y + Math.cos(a) * L)}" stroke-width="${sw}"/>`; })()}
      <circle class="land" id="gLand" cx="${b.x.toFixed(1)}" cy="${ty(b.y)}" r="${(onGreen ? 0.6 : sw * 5).toFixed(2)}" stroke-width="${(sw * 0.8).toFixed(2)}" opacity="0"/>
      <g class="pin"><circle cx="${h.dx}" cy="${ty(h.len)}" r="${(onGreen ? 0.25 : 1)}" class="cup"/><line x1="${h.dx}" y1="${ty(h.len)}" x2="${h.dx}" y2="${ty(h.len + 12 * fs)}" stroke-width="${sw * 0.9}"/><path class="flag" d="M${h.dx} ${ty(h.len + 12 * fs)} l${(wind.x < 0 ? -7 : 7) * fs} ${2.2 * fs} l${(wind.x < 0 ? 7 : -7) * fs} ${2.2 * fs}z"/></g>
      <path class="traceg" id="gTraceG" d="" stroke-width="${(sw * 4.5).toFixed(2)}"/><path class="trace" id="gTrace" d="" stroke-width="${(sw * 1.5).toFixed(2)}"/><g id="gFx"></g>
      <ellipse class="shadow" id="gShadow" cx="${b.x.toFixed(1)}" cy="${ty(b.y)}" rx="${Math.max(0.3, sw * 2)}" ry="${Math.max(0.2, sw * 1.2)}"/>
      <circle class="ball" id="gBall" fill="url(#gbl)" cx="${b.x.toFixed(1)}" cy="${ty(b.y)}" r="${Math.max(0.35, sw * 2.2)}"/>
    </svg>`;
  }

  // 그림 지도 위의 표시(V6 6.2 '그리지 않는 것'): 그린 경사 · 거리 표시 · 지나온 길 · 목표 · 조준선 · 착지 예상 · 핀 · 공 궤적 · 공.
  // 손그림 바탕 위에서도 또렷하게: 짙은 갈색 테두리(같은 모양을 굵게 한 번 더, .sh) + 흰색·연두, 공과 깃발은 조금 크게. 크기는 화면 px 기준(u = 1px) — 작은 화면에서도 같은 크기
  function mapMarks(h, R, wind, putt, u, vb, onGreen, clear, top, ymax = 1e9) { // clear = 공 앞 몇 m까지 거리 표시를 비울지(안내 글자 자리), top = 핀 위로 상자 끝까지 남은 거리(m), ymax = 이보다 위쪽의 거리 표시는 뺀다('핀 ↑' 표지 자리)
    const b = R.ball, ty = y => (-y).toFixed(1), n = v => +(v * u).toFixed(2), fs = onGreen ? 0.3 : 1;
    const d = Math.hypot(h.dx - b.x, h.len - b.y), a = Math.atan2(h.dx - b.x, h.len - b.y) + (R.aim || 0) * Math.PI / 180, L = R.target ? Math.hypot(R.target.x - b.x, R.target.y - b.y) : d;
    // 거리 숫자(점 오른쪽 26px쯤)를 가리는 것이 있으면 그 숫자는 뺀다: 목표 표시(십자 16px)가 위에 놓이거나, 조준선이 숫자를 가로지를 때
    const tg = R.target, under = (x, y) => { if (tg && tg.x - x > -11 * u && tg.x - x < 36 * u && Math.abs(tg.y - y) < 14 * u) return true; const px = x + 14 * u - b.x, py = y - b.y, t = clamp(px * Math.sin(a) + py * Math.cos(a), 0, L); return Math.hypot(px - Math.sin(a) * t, py - Math.cos(a) * t) < 13 * u; };
    const marks = [100, 150, 200].filter(m => h.len - m > 10 && (h.len - m) > b.y + clear && h.len - m < ymax && h.w && !under(cx(h, h.len - m) + h.w / 2 - 3, h.len - m)).map(m => { const y = h.len - m, x = cx(h, y) + h.w / 2 - 3; return `<circle cx="${x.toFixed(1)}" cy="${ty(y)}" r="${n(2.1)}" stroke-width="${n(0.9)}" class="mk"/><text x="${(x + 4.5 * u).toFixed(1)}" y="${(-y + 3 * u).toFixed(1)}" font-size="${n(8.5)}" stroke-width="${n(2.4)}" class="mkt">${m}</text>`; }).join(''); // 숫자는 점 오른쪽(러프 쪽)에 — 가운데 조준선을 가리지 않게
    const tp = R.trail ? (typeof R.trail[0] === 'number' ? [R.trail, [b.x, b.y]] : R.trail) : null; // 예전 기록은 [x, y] 한 점
    const td = tp && tp.length > 1 ? `d="M${tp.map(p => p[0].toFixed(1) + ' ' + ty(p[1])).join(' L')}"` : '', trail = td ? `<path class="trail sh" ${td} stroke-width="${n(3)}"/><path class="trail" ${td} stroke-width="${n(1.4)}"/>` : '';
    const tgt = R.target ? `<g class="tgt" transform="translate(${R.target.x.toFixed(1)} ${ty(R.target.y)})">${[[' sh', 3], ['', 1.4]].map(([k, w]) => `<circle class="${k}" r="${n(5)}" stroke-width="${n(w)}"/><path class="${k}" d="M${n(-8)} 0h${n(4)}M${n(4)} 0h${n(4)}M0 ${n(-8)}v${n(4)}M0 ${n(4)}v${n(4)}" stroke-width="${n(w)}"/>`).join('')}</g>` : '';
    const lnAt = `x1="${b.x.toFixed(1)}" y1="${ty(b.y)}" x2="${(b.x + Math.sin(a) * L).toFixed(1)}" y2="${ty(b.y + Math.cos(a) * L)}"`;
    const thin = u > 1.6; // 1px이 1.6m를 넘는 작은 배율(긴 구간 · 작은 화면): 조준선을 가늘게 — 20px 남짓한 페어웨이를 덮지 않게
    const aim = `<line class="aimline sh" ${lnAt} stroke-width="${n(thin ? 2.5 : 3.4)}"/><line class="aimline" id="gAimLine" ${lnAt} stroke-width="${n(thin ? 1.2 : 1.6)}" style="stroke-dasharray:${n(thin ? 4 : 5)} ${n(thin ? 3.5 : 4)}"/>`; // 점선 간격은 golf.css의 예전 규칙(3 3)보다 앞서야 해서 style로
    const rl = onGreen ? Math.max(0.6, 4 * u) : 6.5 * u, land = `cx="${b.x.toFixed(1)}" cy="${ty(b.y)}" r="${rl.toFixed(2)}" opacity="0"`;
    // 핀: 컵, 왼쪽 아래로 떨어지는 그림자(빛은 오른쪽 위), 테두리 있는 깃대, 조금 큰 깃발.
    // 깃대는 상자 위 끝을 넘지 않게(작은 화면의 홀 전체 보기에서는 핀 위로 11px쯤만 남는다): 그만큼 짧아지면 깃발은 깃대에 견줘 크게 그려 알아보게 한다
    const pl = Math.max(4 * u, Math.min(Math.max(12 * fs, 17 * u), top > 0 ? top - 2.5 * u : 1e9)), fw = Math.max(pl * 0.6, Math.min(8.5 * u, pl * 0.95)) * (wind.x < 0 ? -1 : 1), fh = Math.abs(fw) * 0.37, px = h.dx, py = -h.len, cup = Math.max(onGreen ? 0.25 : 0, 2 * u);
    const pin = `<g class="pin"><circle cx="${px}" cy="${py}" r="${cup.toFixed(2)}" class="cup"/><line class="psh" x1="${px}" y1="${py}" x2="${(px - pl * 0.55).toFixed(2)}" y2="${(py + pl * 0.3).toFixed(2)}" stroke-width="${n(2)}"/>
      <line class="sh" x1="${px}" y1="${py}" x2="${px}" y2="${(py - pl).toFixed(2)}" stroke-width="${n(3)}"/><line x1="${px}" y1="${py}" x2="${px}" y2="${(py - pl).toFixed(2)}" stroke-width="${n(1.4)}"/>
      <path class="flag" d="M${px} ${(py - pl).toFixed(2)} l${fw.toFixed(2)} ${fh.toFixed(2)} l${(-fw).toFixed(2)} ${fh.toFixed(2)}z" stroke-width="${n(0.9)}"/></g>`;
    const rb = (onGreen ? 4.2 : 3.6) * u;
    return `<svg viewBox="${vb}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${R.hole + 1}번 홀 지도">
      <defs><radialGradient id="gbl" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#d6dbe2"/></radialGradient></defs>
      <rect x="-3000" y="-3000" width="6000" height="6000" fill="none" pointer-events="all"/>
      ${putt && h.slope && h.slope.m > 0.008 ? slopeMarks(h, u) : ''}${marks}${trail}${tgt}${aim}
      <circle class="land sh" ${land} stroke-width="${n(3.2)}"/><circle class="land" id="gLand" ${land} stroke-width="${n(1.5)}"/>
      ${pin}
      <path class="traceg" id="gTraceG" d="" stroke-width="${n(4)}"/><path class="trace" id="gTrace" d="" stroke-width="${n(1.8)}"/><g id="gFx"></g>
      <ellipse class="shadow" id="gShadow" cx="${b.x.toFixed(1)}" cy="${ty(b.y)}" rx="${(rb * 1.15).toFixed(2)}" ry="${(rb * 0.75).toFixed(2)}" transform="translate(${n(-1.4)} ${n(1.8)})"/>
      <circle class="ball" id="gBall" cx="${b.x.toFixed(1)}" cy="${ty(b.y)}" r="${rb.toFixed(2)}" style="fill:url(#gbl);stroke-width:${n(1.1)}"/>
    </svg>`;
  }
  // 지도 그리기: 바탕은 캔버스(#gMapBg)에 GolfArt.paintMap, 그 위에 SVG 표시. paintMap이 없거나 null·예외면 예전처럼 SVG가 지형까지 그린다
  function drawMap(h, R, wind, putt, tapin, far) {
    const box = $('#gMap'), cv = $('#gMapBg'); if (!box || !cv) return;
    mapArgs = [h, R, wind, putt, tapin, far]; const old = box.querySelector('svg'); if (old) old.remove(); // 크기가 바뀌어 다시 그릴 때(reMap)는 앞의 표시를 걷고
    const V = mapView(h, R.ball, far), r = box.getBoundingClientRect(), sc = Math.min(r.width / V.w, r.height / V.h);
    mapSpec = { hole: R.hole, h, cx: y => cx(h, y), fwHalf: y => fwHalf(h, y), half: halfOf(h), view: { x: V.x, y: V.y, w: V.w, h: V.h }, gender: rg(R), comp: !!R.comp };
    const ok = paintBg() && sc > 0;
    box.classList.toggle('art', ok);
    // 안내 글자(#gAim)가 공을 가리지 않게: 공이 아래 끝에 붙어 있으면(bp = 상자 아래에서 공까지 px) 글자를 공 위로 올리고, 그 자리의 거리 표시는 비운다
    const lab = $('#gAim'), bp = (V.y + V.h + R.ball.y) * sc + (r.height - V.h * sc) / 2, up = ok && bp < 32;
    if (ok && lab) lab.style.bottom = (up ? Math.round(bp + 12) : 8) + 'px';
    cv.insertAdjacentHTML('afterend', mapSVG(h, R, wind, putt, ok ? 1 / sc : 0, up ? 36 / sc : 20, ok ? V.y1 - h.len + (r.height - V.h * sc) / 2 / sc : 0, far));
    // 핀이 위쪽 밖에 있으면(V.cut) 핀 방향이 위 끝과 만나는 자리에 '핀 312m' 표지를 단다(위로 가면 핀이 있다)
    const chip = $('#gPinC'); if (chip) { chip.hidden = !(V.cut && sc > 0); if (!chip.hidden) { const b = R.ball, x = b.x + (h.dx - b.x) * (V.y1 - b.y) / (h.len - b.y); chip.textContent = `핀 ${Math.round(Math.hypot(h.dx - b.x, h.len - b.y))}m`; chip.style.left = clamp((x - V.x) * sc + (r.width - V.w * sc) / 2, 44, r.width - 44).toFixed(0) + 'px'; } }
    const svg = $('#gMap svg'); if (svg && !tapin) svg.addEventListener('click', mapTap);
    mapSize = Math.round(r.width) + 'x' + Math.round(r.height);
    if (ok && R.ball.lie === 'tee' && !R.cur) preBox = { w: r.width, h: r.height }; // 티에서의 지도 상자 크기: 다음 홀을 미리 그릴 때 쓴다(prewarm)
    if (mapRO) { mapRO.disconnect(); mapRO.observe(box); }
  }
  // 바탕 그림. 돌려준 변환(m → px)이 SVG의 xMidYMid meet와 1px 넘게 어긋나면 쓰지 않는다 — 공은 페어웨이 위로 보이는데 판정은 러프인 일이 없게
  function paintBg() {
    const cv = $('#gMapBg'), A = art(); let ok = false;
    if (cv && mapSpec && A && typeof A.paintMap === 'function') try {
      cv.hidden = false;
      const r = cv.getBoundingClientRect(), v = mapSpec.view, sc = Math.min(r.width / v.w, r.height / v.h), m = A.paintMap(cv, mapSpec);
      ok = !!m && sc > 0 && Math.abs(m.scale / sc - 1) < 0.01 && Math.abs(m.ox - (r.width - v.w * sc) / 2) < 1.5 && Math.abs(m.oy - (r.height - v.h * sc) / 2) < 1.5;
    } catch (e) { ok = false; }
    if (cv) cv.hidden = !ok;
    return ok;
  }
  // 화면 크기·방향이 바뀌면 바탕을 새 크기로 다시 그린다. 크기가 세 프레임 동안 그대로일 때 한 번만(스테이지와 같은 규칙) — 돌리는 동안 단계마다 큰 그림을 새로 그리지 않게.
  // 칠 준비 중이면 표시(SVG)도 새로 만든다: 공·깃발·글자는 화면 px 기준 크기라 배율이 바뀌면 다시 재야 한다. 치는 중이면 바탕만(표시는 다음 화면부터)
  let mapArgs = null, mapRz = 0;
  function reMap() {
    cancelAnimationFrame(mapRz); let n = 0, last = '';
    const tick = () => {
      const box = $('#gMap'); if (!box || !ui || !mapSpec || !box.classList.contains('art')) return;
      const r = box.getBoundingClientRect(), k = Math.round(r.width) + 'x' + Math.round(r.height); if (!(r.width > 0 && r.height > 0)) return;
      if (k !== last) { last = k; n = 0; }
      if (++n < 3) { mapRz = requestAnimationFrame(tick); return; }
      if (k === mapSize) return;
      mapSize = k;
      if (ui.phase === 'ready' && mapArgs) drawMap(...mapArgs); // 그림이 안 되면 drawMap이 예전 지도(SVG 지형)로 그린다
      else if (!paintBg()) box.classList.remove('art');
    };
    mapRz = requestAnimationFrame(tick);
  }
  const mapRO = typeof ResizeObserver === 'function' ? new ResizeObserver(reMap) : null;
  if (!mapRO) addEventListener('resize', reMap);
  let mapT = null; // 미뤄 둔 지도 그리기(새 홀의 소개 카드 뒤)를 그만두는 함수
  const mapWait = () => { if (mapT) { mapT(); mapT = null; } };
  const mapOff = () => { if (mapRO) mapRO.disconnect(); cancelAnimationFrame(mapRz); mapWait(); mapSpec = null; mapArgs = null; clearTimeout(introT); clearTimeout(preT); };

  /* ---------- 홀 소개 카드 (V6 6.3) ---------- */
  // 새 홀에 들어오면 지도 자리를 덮는 짧은 제목 그림. 1.5초쯤 뒤 걷히며 지도가 드러나고, 탭하거나 스윙을 시작하면 바로 걷힌다(스윙 입력을 막지 않는다).
  // 그림: paintScene('intro') → 없거나 예외·false면 paintCover(그 홀의 분위기) → 그것도 안 되면 글자만.
  // 장면 그림(.scene)은 카드 전체를 채우고 표지 그림(.cov)은 16:10 띠라서, 캔버스 크기를 정하는 클래스를 먼저 붙이고 그린다
  let introT = 0, introAt = -1e9; // introAt = 카드를 탭해서 걷은 때
  // 다음 홀 미리 그리기: 홀 결과를 보고 있는 동안(0.7초 뒤부터) 다음 홀의 소개 그림과 티 지도를 같은 크기의 숨은 캔버스에 한 번 그려 둔다 — 그림 모듈이 보관해 두었다가
  // '다음 홀'을 누르면 붙이기만 하므로(1~3ms) 큰 그림 두 장(아이폰 3배 화면에서 100ms쯤)이 새 홀의 첫 프레임을 붙잡지 않는다. 크기가 달라졌으면 그때 새로 그릴 뿐이다
  let preT = 0, preBox = null;
  function prewarm(R) {
    clearTimeout(preT); const A = art(), n = R.hole + 1, hs = holesOf(courseOf(R.course), rg(R)); if (!A || !preBox || n >= hs.length || typeof A.paintScene !== 'function') return;
    const h = hs[n], tee = teeBall(h), step = k => {
      const root = $('#golf .gholeres'); if (!root) return;
      const cv = document.createElement('canvas'); cv.className = 'gpre'; cv.setAttribute('aria-hidden', 'true'); cv.style.width = preBox.w + 'px'; cv.style.height = preBox.h + 'px'; root.appendChild(cv);
      try {
        if (!k) A.paintScene(cv, { kind: 'intro', hole: n, gender: rg(R), comp: !!R.comp, h });
        else if (typeof A.paintMap === 'function') { const V = mapView(h, tee, Math.max(...clubs(tee, h, me(R)).map(x => x.max))); A.paintMap(cv, { hole: n, h, cx: y => cx(h, y), fwHalf: y => fwHalf(h, y), half: halfOf(h), view: { x: V.x, y: V.y, w: V.w, h: V.h }, gender: rg(R), comp: !!R.comp }); }
      } catch (e) {}
      cv.width = cv.height = 0; cv.remove(); // 보관은 그림 모듈이 한다
      if (!k) preT = setTimeout(() => step(1), 200);
    };
    preT = setTimeout(() => step(0), 700);
  }
  function introOn(R) {
    const el = $('#gIntro'), cv = el && el.querySelector('canvas'), A = art(), o = { hole: R.hole, gender: rg(R), comp: !!R.comp, h: hole() }; if (!el) return false; // h = 그 홀의 정보(파·길이·굽은 쪽·벙커·물): 소개 그림의 앞 풍경이 홀마다 달라진다
    let k = '';
    if (A && cv) {
      const sc = () => A.paintScene(cv, Object.assign({ kind: 'intro' }, o)), cov = () => A.paintCover(cv, { gender: o.gender, mood: o.hole, comp: o.comp });
      el.classList.add('scene');
      try { if (typeof A.paintScene === 'function' && sc() !== false) k = 'scene'; } catch (e) {}
      if (!k) { el.classList.remove('scene'); try { if (typeof A.paintCover === 'function') { cov(); k = 'cov'; } } catch (e) {} }
      if (k) keep(cv, k === 'scene' ? sc : cov);
    }
    if (k) el.classList.add(k); else if (cv) cv.remove();
    el.classList.add('on'); // 그린 뒤에 움직임 시작(그림 크기를 잴 때 변형이 끼지 않게)
    introT = setTimeout(introOff, still() ? 1200 : 1500);
    return !!k; // 그림이 지도를 다 덮었는가(글자만 있는 카드는 비쳐 보인다)
  }
  function introOff(fast) {
    const el = $('#gIntro'); if (!el || (el.classList.contains('out') && fast !== true)) return;
    clearTimeout(introT); if (fast === true) introAt = performance.now(); // 탭해서 걷었다: 바로 뒤의 지도 탭은 받지 않는다(mapTap)
    if (still()) return el.remove(); // 움직임 줄이기: 사라지는 동작 없이
    el.classList.add('out'); if (fast === true) el.classList.add('fast'); // 걷히는 동안에도 카드가 탭을 받는다(지도로 새지 않게). 다 걷히면 화면에서 뺀다
    introT = setTimeout(() => { const e = $('#gIntro'); if (e) e.remove(); }, fast === true ? 170 : 460);
  }

  // 그린 경사: 낮은 쪽을 향한 화살표 무늬
  function slopeMarks(h, u = 0) {
    const a = Math.atan2(h.slope.x, h.slope.y) * 180 / Math.PI; let o = '';
    for (const [ox, oy] of [[-6, -6], [0, -6], [6, -6], [-6, 0], [6, 0], [-6, 6], [0, 6], [6, 6]]) if (Math.hypot(ox, oy) < h.gr - 2) { const at = `transform="translate(${(h.dx + ox).toFixed(1)} ${(-(h.len + oy)).toFixed(1)}) rotate(${(a + 180).toFixed(0)})" d="M-1 -0.6 L0 0.6 L1 -0.6"`; o += u ? `<path class="slp sh" ${at} style="stroke-width:${(4.2 * u).toFixed(2)}"/><path class="slp" ${at} style="stroke-width:${(2 * u).toFixed(2)}"/>` : `<path class="slp" ${at}/>`; }
    return o;
  }
  // 게이지: 힘은 0→100→0 왕복(1.5초, 백스윙도 함께), 임팩트 바는 한 번 지나감
  const impDur = () => ui.c.id === 'driver' ? 800 : ui.c.id === 'putter' ? 1000 : 950; // 한쪽 끝→다른 쪽 끝 시간
  const impPos = ts => { const u = (Math.max(0, ts - ui.t0) / impDur()) % 2; return u <= 1 ? u : 2 - u; };
  const powPos = ts => { const u = (Math.max(0, ts - ui.t0) / 1500) % 2; return u <= 1 ? u : 2 - u; };
  function landing(p) { // 지금 힘이면 떨어질 곳 (바람·빗맞음 제외)
    const R = RD(), h = ui.h, b = R.ball, a = Math.atan2(h.dx - b.x, h.len - b.y) + (R.aim || 0) * Math.PI / 180, D = ui.c.max * p;
    return { x: b.x + Math.sin(a) * D, y: b.y + Math.cos(a) * D };
  }
  // 착지 예상 표시: 그림 지도에서는 테두리용 원이 하나 더 있다(.land 전부를 함께 옮긴다). p가 없으면 숨김
  function landAt(p) { document.querySelectorAll('#gMap .land').forEach(el => { if (p) { el.setAttribute('cx', p.x.toFixed(1)); el.setAttribute('cy', (-p.y).toFixed(1)); } el.setAttribute('opacity', p ? '1' : '0'); }); }
  function loop(ts) {
    if (!ui) return;
    if (ui.phase === 'power') {
      showPow(powPos(ts));
      if (stage) stage.setPhase('back', ui.p);
    } else if (ui.phase === 'impact') { // 힘 게이지처럼 왼쪽↔오른쪽 왕복, 탭할 때까지 계속
      const el = $('#gImp'); if (el) el.style.left = (impPos(ts) * 100).toFixed(1) + '%';
    }
    raf = requestAnimationFrame(loop);
  }
  // 힘 게이지를 p(0~1)로: 채운 길이 · 색 띠 · 딱 맞는 자리의 빛 · 지도의 착지 예상
  function showPow(p) {
    ui.p = p;
    const el = $('#gPow'); if (el) { el.style.width = (p * 100).toFixed(1) + '%'; el.style.setProperty('--p', Math.max(0.02, p).toFixed(3)); } // --p: 채운 만큼만 색 띠가 보이게(막대 전체에 고정된 파랑 → 연두 → 주황)
    const near = Math.abs(p - ui.ideal) < 0.03; if (near !== ui.near) { ui.near = near; const g = $('.gpow'); if (g) g.classList.toggle('hit', near); } // 딱 맞는 자리를 지날 때 눈금이 빛난다(그때 멈추면 켜진 채로 남음)
    landAt(landing(p));
  }
  // 스윙 단계(스윙 → 힘 정하기 → 임팩트! → 빨리 보기): 버튼 글자와 화면의 data-ph를 바꾼다. 게이지·버튼 모양은 golf.css가 data-ph를 보고 정한다
  function setStep(ph, txt) { const el = $('#golf .play-g'), b = $('#gSwing b'); if (el) el.dataset.ph = ph; if (b) b.textContent = txt; }
  // at = 누른 때(ms, performance.now()와 같은 시계). 힘과 임팩트는 그 순간의 게이지 위치로 정한다 — 화면이 한두 프레임 늦게 처리해도 닿은 순간 그대로. e = 그 이벤트(누른 자리, 키보드는 없음)
  function tapSwing(at, e) {
    if (!ui || !$('#gSwing')) return; // 스윙 버튼이 없는 화면(탭인·홀 결과)에서는 스페이스 키도 아무 일 없다
    const now = performance.now(); if (!(at <= now)) at = now;
    if (ui.phase === 'flight') { beat.tap(at, e && e.clientX, e && e.clientY, RHYTHM); if (stage) stage.fast(); return; } // 날아가는 중 탭: 빨리 보기 (이 손의 박자를 적어 둔다 — 샷이 끝난 뒤 멈출 때까지 기다리게)
    if (!hasBall()) return;
    if (ui.phase === 'ready') { if (tooSoon(e)) return; waitOff(); introOff(true); sfx('unlock'); sfx('tick'); ui.phase = 'power'; ui.t0 = now; setStep('power', '힘 정하기'); raf = requestAnimationFrame(loop); }
    else if (ui.phase === 'power') { showPow(powPos(at)); sfx('tick'); ui.phase = 'impact'; ui.t0 = now; if (stage) stage.setPhase('hold', ui.p); setStep('impact', '임팩트!'); }
    else if (ui.phase === 'impact') { const el = $('#gImp'); ui.q = impPos(at); if (el) el.style.left = (ui.q * 100) + '%'; fire(); }
  }
  // 스윙 버튼은 손가락이 닿는 순간(pointerdown)에 친다(tapGate). 그 탭의 click은 onClick이 버리고, 키보드 · 화면 읽기 프로그램의 click은 그대로 친다
  const gate = tapGate();
  function onDown(e) {
    if (e.isPrimary === false || (e.pointerType === 'mouse' && e.button !== 0)) return; // 첫 손가락 · 왼쪽 버튼만
    wake(e);
    const t = e.target.closest ? e.target.closest('[data-g="swing"]') : null; if (!t) return;
    const at = stamp(e);
    gate.down();
    host.usage.pointerActivation?.(e, t);
    tapSwing(at, e);
  }
  for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => gate.up(performance.now()), true);
  // 떨어지는 곳(캐리): 남은 거리 일부는 굴러감. 물·벙커·OB에 떨어졌다가 굴러 나오지는 않게
  const CARRY = { green: 0.84, fairway: 0.86, tee: 0.88, rough: 0.95, bunker: 1, water: 1, ob: 1 };
  function carryPoint(a, b, L, low) {
    const end = L(b.x, b.y), haz = { water: 1, bunker: 1, ob: 1 };
    const pt = f => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }), wet = f => { const k = L(pt(f).x, pt(f).y); return haz[k] && k !== end; };
    let cf = CARRY[end] || 0.9;
    if (low && ![0.35, 0.5, 0.65, 0.8, 0.9].some(wet)) cf = 0.35; // 토핑: 낮게 떠서 대부분 굴러감 (물·벙커를 굴러서 건너지는 않게)
    return wet(cf) ? { x: b.x, y: b.y } : pt(cf);
  }
  // 18홀(일반·대회)만 벌타·멀리건·홀아웃을 센다.
  function roundShot(R, h, from, c, power, res, pen) {
    R.prev = R.comp ? null : { ball: from, cur: R.cur, putts: R.putts, stats: { ...R.stats }, trail: R.trail, aim: R.aim, target: R.target, clubSel: R.clubSel }; // 멀리건용 (대회는 멀리건 없음)
    useBall(); R.cur++;
    if (c.id !== 'putter' && res.miss > 0.5) R.stats.lat++;
    if (c.id === 'driver' && !res.flub && res.D < c.max * 0.85) R.stats.short++; // 힘이 덜 실린 티샷
    if (res.flub) R.stats.flub = (R.stats.flub || 0) + 1;
    if (c.id === 'putter') R.putts++;
    let msg, toast = null;
    if (res.holed) msg = '들어갔어요!';
    else if (pen) { useBall(); R.cur++; msg = (res.to.lie === 'water' ? '물에 빠졌어요' : 'OB') + ' · 벌타 1타'; toast = { t: res.to.lie === 'water' ? '풍덩!' : 'OB', k: 'bad' }; }
    else {
      const left = Math.hypot(h.dx - res.to.x, h.len - res.to.y), reg = R.cur <= h.par - 2; // reg = 제 타수에 올림(다음 퍼트가 버디)
      msg = `${res.flub ? FLUB[res.flub] + ' · ' : ''}${Math.round(res.D)}m · ${res.miss === 0 ? '정타 · ' : ''}${LIE[res.to.lie]} · 남은 ${left < 30 ? left.toFixed(1) : Math.round(left)}m`;
      // 실수 샷이면 그 이름이 먼저. '버디 찬스'는 정말 버디 퍼트가 남았을 때만
      if (res.flub) toast = { t: FLUB[res.flub], k: 'bad' };
      else if (res.to.lie === 'green' && from.lie !== 'green') toast = left < 3 ? { t: reg ? '버디 찬스!' : R.cur === h.par - 1 ? '파 찬스!' : '붙였어요!', k: 'good' } : { t: reg ? '나이스 온!' : '온 그린', k: reg ? 'good' : '' };
      else if (res.to.lie === 'bunker') toast = { t: '벙커', k: 'bad' };
      else if (c.id !== 'putter' && res.miss === 0) { // 정타인데 짧거나 휘었으면 까닭을 한 라운드에 한 번씩만 알려 준다 (낮은 능력치의 흔들림)
        const told = R.told || (R.told = {}), st = me(R).stats, to = Math.atan2(res.to.x - from.x, res.to.y - from.y) - Math.atan2(h.dx - from.x, h.len - from.y) - (R.aim || 0) * Math.PI / 180, off = Math.abs(Math.atan2(Math.sin(to), Math.cos(to))) * 180 / Math.PI;
        if (!told.d && st.stab < 60 && res.D < c.max * power * 0.9) { told.d = 1; toast = { t: '안정감이 낮으면 거리가 흔들려요', k: '' }; }
        else if (!told.a && st.acc < 60 && off > 8 && res.D > 40) { told.a = 1; toast = { t: '정확도가 낮으면 방향이 흔들려요', k: '' }; }
      }
    }
    R.pend = res.holed ? { holed: true } : { ball: pen ? from : res.to, last: msg };
    return { msg, toast };
  }
  // 친 순간 결과를 적어 둔다. 공이 날아가는 중에 앱이 꺼져도 그 샷은 친 것 (새로고침으로 공·타수를 되돌릴 수 없게)
  function fire() {
    const R = RD(); if (!ui || holeDone(R) || !hasBall()) return;
    cancelAnimationFrame(raf);
    const h = ui.h, from = { ...R.ball }, c = ui.c, power = Math.max(0.03, ui.p);
    ui.phase = 'flight';
    landAt(null);
    const res = shoot({ ball: R.ball, h, c, power, impact: ui.q, aim: R.aim || 0, wind: ui.wind, pl: me(R) });
    const pen = res.to.lie === 'water' || res.to.lie === 'ob';
    const k = drill && drill.k, result = k ? recordFive(G, k, h, res) : roundShot(R, h, from, c, power, res, pen);
    host.save();
    shotTaken();
    if (k && result.done) playFinished();
    const end = res.holed ? { x: h.dx, y: h.len } : res.to, ground = [[from.x, from.y]];
    let over = false;
    const done = silent => {
      if (over) return; over = true; clearTimeout(guard); if (ui) ui.leave = null;
      if (k) {
        if (silent) return;
        if (result.done) return fiveResult(k, result);
        after = true; return fiveStart(k, true);
      }
      const { msg, toast } = result;
      delete R.pend;
      if (res.holed) return silent ? commitHole(R) : holeOut();
      R.ball = pen ? from : res.to; // 벌타: 친 자리(티샷이면 그 티)에서 다시
      ground.push([end.x, end.y]);
      R.trail = ground.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
      R.last = msg; R.toast = silent ? null : toast; R.target = null; R.aim = 0; R.clubSel = null; host.save();
      if (!silent) { after = true; play(); }
    };
    ui.leave = () => done(true);
    const A = art(); let guard = 0;
    if (!A || !stage) return done(false);
    const L = (x, y) => lie(h, x, y), D = Math.hypot(end.x - from.x, end.y - from.y);
    const aimA = Math.atan2(h.dx - from.x, h.len - from.y) + (R.aim || 0) * Math.PI / 180, aimDir = { x: Math.sin(aimA), y: Math.cos(aimA) };
    const m = c.id === 'putter' ? from : carryPoint(from, end, L, res.flub === 'top');
    const fl = A.buildFlight({ a: from, m, b: end, kind: c.id, holed: res.holed, aimDir, lieAt: L });
    const pin = pinRel(h, from, fl.u), strip = A.buildStrip(L, from, fl.u, -40, Math.max(fl.sF, pin.s) + 45);
    // 지도: 공·그림자·궤적을 장면과 같은 시간표로
    const mb = $('#gBall'), ms = $('#gShadow'), tr = $('#gTrace'), trg = $('#gTraceG'), fx = $('#gFx'), r0 = mb ? +mb.getAttribute('r') : 1, Dz = Math.max(20, D * 0.25), air = [];
    const meters = $('.gst.l b'), heading = $('.gst.l small'), lieText = $('.gst.l span');
    let lastMeters = '', lastPhase = '';
    const onFrame = (st, ft) => {
      // 핀까지의 실제 평면 거리. 표시값이 바뀔 때에만 글자를 교체한다.
      const left = Math.hypot(h.dx - st.x, h.len - st.y), current = (left < 30 ? left.toFixed(1) : Math.round(left)) + 'm';
      if (meters && current !== lastMeters) {
        if (!lastMeters && heading) heading.textContent = '핀까지';
        meters.textContent = lastMeters = current;
      }
      const phase = ft >= fl.T ? 'end' : st.phase;
      if (lieText && lastPhase !== phase) {
        lastPhase = phase;
        lieText.textContent = phase === 'fly' ? '비행 중' : phase === 'bounce' ? '바운드' : phase === 'roll' ? '구르는 중' : res.holed ? '홀인' : LIE[L(st.x, st.y)] || '';
      }
      const yy = st.y + st.z * 0.45;
      if (ms) { ms.setAttribute('cx', st.x.toFixed(2)); ms.setAttribute('cy', (-st.y).toFixed(2)); }
      if (mb) { mb.setAttribute('cx', st.x.toFixed(2)); mb.setAttribute('cy', (-yy).toFixed(2)); mb.setAttribute('r', (r0 * (1 + st.z / Dz)).toFixed(2)); }
      const g = ground[ground.length - 1]; if (Math.hypot(st.x - g[0], st.y - g[1]) > Math.max(0.4, D / 24)) ground.push([st.x, st.y]);
      if (tr) { air.push(st.x.toFixed(1) + ' ' + (-yy).toFixed(1)); const d = 'M' + air.join(' L'); tr.setAttribute('d', d); if (trg) trg.setAttribute('d', d); }
    };
    const onEvent = (ev, st) => {
      if ((ev.type === 'land' || ev.type === 'bounce') && fx && view) fx.insertAdjacentHTML('beforeend', `<circle class="rip ${ev.surf === 'water' ? 'w' : ev.surf === 'bunker' ? 's' : ''}" cx="${st.x.toFixed(1)}" cy="${(-st.y).toFixed(1)}" r="${(view.sw * (ev.type === 'land' ? 3.2 : 2)).toFixed(2)}" stroke-width="${(view.sw * 0.6).toFixed(2)}"/>`);
      if (ev.type === 'land') buzz(12);
      if (ev.type === 'cup') buzz([20, 40, 30]);
    };
    const carry = Math.hypot(m.x - from.x, m.y - from.y);
    const label = c.id !== 'putter' && !pen ? { text: `${Math.round(D)}m`, sub: carry < D - 1 ? `캐리 ${Math.round(carry)}m` : '' } : null;
    setStep('flight', FAST);
    guard = setTimeout(() => done(false), fl.T + 6000); // 화면이 멈춰도 게임은 이어지게
    stage.swing({ p: power, q: 1 - res.miss, miss: res.miss, flub: res.flub, kind: c.id, fl, strip, pin, label, onImpact: () => buzz(18), onFrame, onEvent, onDone: () => done(false) });
  }
  // 멀리건: 방금 샷을 없던 일로 (타수는 되돌리고, 공은 이미 썼으므로 그대로)
  function mulligan() {
    const R = RD(), p = R.prev; if (!p || R.comp || !hasBall()) return;
    Object.assign(R, { ball: p.ball, cur: p.cur, putts: p.putts, stats: p.stats, trail: p.trail, aim: p.aim, target: p.target, clubSel: p.clubSel, prev: null });
    R.mull = (R.mull || 0) + 1; R.last = '멀리건 · 같은 자리에서 다시 쳐요'; host.save(); play();
  }
  // 탭인도 그 자리를 누른 탭으로 적어 둔다(beat): 바로 그 자리에 뜨는 홀 결과의 버튼이 같은 손가락의 다음 탭을 받지 않게
  function tapIn(e) { const R = RD(); if (!hasBall() || holeDone(R) || tooSoon(e)) return; beat.tap(when(e), e && e.clientX, e && e.clientY, RHYTHM); useBall(); R.cur++; R.putts++; R.last = '탭인'; shotTaken(); sfx('cup'); holeOut(); }

  // 홀 아웃 → 결과
  const NAMEOF = d => ({ '-3': '앨버트로스', '-2': '이글', '-1': '버디', 0: '파', 1: '보기', 2: '더블 보기', 3: '트리플 보기' }[d] || (d < -3 ? '홀인원' : `+${d}`));
  // 홀 아웃 기록 (화면과 별개: 공이 굴러가는 중에 나가도 기록은 남음)
  function commitHole(R = RD()) { if (R.putts >= 3) R.stats.putts3++; R.strokes.push(R.cur); G.holesTotal++; R.prev = null; host.save(); }
  // 날아가던 중에 꺼진 샷이 있으면 그 결과부터 반영 (일반 라운드는 멀리건용 R.prev를 그대로 둔다)
  function settlePend(R) { const p = R.pend; if (!p) return; delete R.pend; if (p.holed) return commitHole(R); Object.assign(R, { ball: p.ball, last: p.last, trail: null, target: null, aim: 0, clubSel: null }); host.save(); }
  // 홀은 끝났는데 아직 다음 홀로 안 넘어간 상태 (결과 화면에서 나갔을 때)
  const holeDone = r => r.strokes.length > r.hole;
  // 대회 마감(일요일 자정)이 지났는지: 치던 홀은 끝낼 수 있지만 다음 홀은 없다
  const compOver = () => !!(G.comp && !G.comp.done && G.comp.week !== weekId(todayStr()));
  const overAsk = R => ask({ t: '대회가 끝났어요', b: `일요일 자정이 지났어요<br>${R.strokes.length}홀 · ${compSum(R)}타 · 미완료로 남아요`, yes: '확인', no: null, gold: true });
  function holeOut() {
    killStage(); mapOff(); commitHole(); cancelAnimationFrame(raf); ui = null; // 결과 화면에서는 스윙 입력이 없다
    const R = RD(), h = hole(), n = R.cur, d = n - h.par;
    const course = courseOf(R.course), done = R.strokes.length >= course.holes.length, over = !!R.comp && !done && compOver();
    const tot = R.strokes.reduce((s, x) => s + x, 0), par = course.holes.slice(0, R.strokes.length).reduce((s, x) => s + x.par, 0);
    const k = holeTone(n, h.par);
    // 위에서부터: 넓은 그림(그 홀의 그린, 기분은 k) → 리본 위의 결과 이름 → 이번 홀 타수·합계 → 18홀 작은 스코어 줄 → 다음 홀. 버디 이상은 색종이·빛살
    $('#golf').innerHTML = `${k === 'great' ? confetti(!!R.comp) : ''}<div class="gin center gholeres ${k}${R.comp ? ' comp' : ''}${into('hole')}">
      <div class="ghero">${SCN(k === 'great' ? '<i class="gshine" aria-hidden="true"></i>' : '')}
        <div class="ghd">${k === 'great' ? BURST : ''}<small class="gk${R.comp ? ' gold' : ''}">${R.comp ? '주말 대회 · ' : ''}${R.hole + 1}번 홀 · 파 ${h.par}</small>
          <div class="gttl"><h1 class="gres">${n === 1 ? '홀인원' : NAMEOF(d)}</h1></div>
          <p class="gdim"><b>${n}타</b> · 합계 ${tot}타 (${fmtPar(tot - par)})</p></div></div>
      ${miniHTML(R.strokes, R.hole, course)}
      <div class="gcol">${over ? '' : `<button class="gbtn${R.comp ? ' gold' : ''}" data-g="${done ? 'finish' : 'next'}">${done ? (R.comp ? '대회 결과' : '라운드 결과') : `${R.hole + 2}번 홀로`}</button>`}<button class="gbtn ghost" data-g="home">투어 홈</button></div>
      <p class="gnote${over ? ' warn' : ''}">${over ? `일요일 자정이 지나 대회가 끝났어요 · ${R.strokes.length}홀까지 미완료로 남아요` : R.comp ? (sunday(todayStr()) ? '주말 대회 · 오늘 자정까지' : '주말 대회 · 공 제한 없음') : `남은 공 ${ballsTxt()}`}</p></div>`;
    $('#golf').scrollTop = 0;
    scene({ kind: 'holeout', tone: k, hole: R.hole, gender: rg(R), comp: !!R.comp }, (A, cv) => A.paintThumb(cv, k === 'over' ? 'sad' : k === 'par' ? 'fin' : 'cheer', 'green', k === 'par' ? 'iron' : 'putter', rg(R)));
    sfx('chime', k); if (k === 'great') sfx('applause', 2.6); else if (k === 'par') sfx('applause', 1.3);
    if (!done && !over) prewarm(R);
    host.save();
    arrived(true); // 홀 결과는 치던 중에 저절로 뜬다: 스윙·탭인 자리를 누르던 탭이 '다음 홀'·'투어 홈'에 떨어지지 않게 0.4초, 같은 자리를 계속 누르는 손은 멈출 때까지(onClick)
  }
  function nextHole() {
    const R = RD(); if (R.comp && compOver()) { home(); return overAsk(R); } // 주말이 지났으면 다음 홀은 없다: 투어 홈에서 미완료로 닫히고, 왜 그런지 알려 준다
    R.hole++; R.cur = 0; R.putts = 0; R.ball = teeBall(hole()); R.aim = 0; R.trail = null; R.last = null; R.prev = null; R.target = null; R.clubSel = null; host.save(); play();
  }
  // 18홀 작은 스코어 줄(홀 결과): 9홀씩 두 줄, 칸마다 홀 · 파 · 타수. 버디는 동그라미, 보기는 네모(스코어카드 표기). now = 방금 끝낸 홀
  const miniHTML = (st, now, course) => { const row = a => `<div class="r"><u><span>홀</span><em>파</em><b>타</b></u>${course.holes.slice(a, a + 9).map((x, j) => { const i = a + j, v = st[i]; return `<i class="${scoreKind(v, x.par)}${i === now ? ' now' : ''}"><span>${i + 1}</span><em>${x.par}</em><b>${v ?? ''}</b></i>`; }).join('')}</div>`; return `<div class="gmini" role="img" aria-label="18홀 스코어 · ${st.length}번 홀까지">${row(0)}${row(9)}</div>`; };
  // 스코어카드(라운드·대회 결과): 9홀씩 두 표 + 전반·후반 합계. 타수 칸은 작은 스코어 줄과 같은 색·모양
  const scoreHTML = (st, course = LINKS) => {
    const tb = (a, nm) => { const hs = course.holes.slice(a, a + 9), ss = st.slice(a, a + 9).filter(v => v != null);
      return `<table><tr><th>홀</th>${hs.map((_, i) => `<th>${a + i + 1}</th>`).join('')}<th class="sum">${nm}</th></tr><tr><th>파</th>${hs.map(h => `<td>${h.par}</td>`).join('')}<td class="sum">${hs.reduce((t, h) => t + h.par, 0)}</td></tr><tr><th>타</th>${hs.map((h, i) => { const v = st[a + i]; return `<td class="${scoreKind(v, h.par)}"><b>${v ?? ''}</b></td>`; }).join('')}<td class="sum">${ss.length ? ss.reduce((t, v) => t + v, 0) : ''}</td></tr></table>`; };
    return `<div class="gsc">${tb(0, '전반')}${tb(9, '후반')}<p class="gleg" aria-hidden="true"><i class="bd"></i>버디 이상<i class="bg"></i>보기<i class="bg db"></i>더블 이상</p></div>`;
  };
  const caddieText = id => G.caddie === id ? `${SC.EX[id].name} 담기 취소`
    : G.caddie ? `${SC.EX[G.caddie].name} 대신 ${SC.EX[id].name} 담기` : `다음 루틴에 ${SC.EX[id].name} 담기`;
  function tipHTML(tip) {
    const id = tip.ex.find(x => SC.CADDIE.includes(x));
    return `<section class="gcard caddie"><small>캐디</small><p>${tip.t}</p>
      ${tip.ex.length > 1 ? `<div class="gex">${tip.ex.map(x => `<span>${SC.EX[x].name}</span>`).join('')}</div>` : ''}
      ${id ? `<button class="gbtn" data-g="caddie" data-k="${id}" aria-pressed="${G.caddie === id}">${caddieText(id)}</button>` : ''}
      ${tip.ex.length ? '<button class="gcaddie-go" data-g="workout">운동하러 가기 ›</button>' : ''}
    </section>`;
  }
  function finish() {
    if (cmp) {
      const result = compFinish(G, todayStr()); host.save();
      if (result) playFinished();
      return compResult(true);
    }
    const R = G.round, total = R.strokes.reduce((s, x) => s + x, 0), course = courseOf(R.course), par = parOf(course), P = me(R), tip = caddie(R.stats, P.stats);
    SC.scene = course.id;
    G.rounds = (G.rounds || []).concat([{ date: todayStr(), course: course.id, g: rg(R), holes: R.strokes.length, total, par, strokes: R.strokes, mull: R.mull || 0 }]).slice(-50);
    G.round = null; host.save(); playFinished(); killStage(); sfx('ambient', false); sfx('chime', total - par <= 0 ? 'great' : 'par');
    const d = total - par, top = best() === total, tone = roundTone(total, par, top, expStrokes(P.stats, P.clubs, P.gender)); // 그림·리본의 기분
    $('#golf').innerHTML = `${tone === 'great' ? confetti() : ''}<div class="gin gfin ${tone}${into('round')}"><div class="gbar"><button class="gx" data-g="home">투어</button><b>라운드 결과</b><span class="gballs">${BALL()}<b>${ballsTxt()}</b></span></div>
      <div class="ghero">${SCN()}
        <div class="ghd center">${tone === 'great' ? BURST : ''}<div class="gttl"><h1 class="gres">${total}타</h1></div><p class="gdim">${course.name} 18홀 · 파 ${par} (${fmtPar(d)})${top ? ' · <b class="gbest">베스트!</b>' : ''}${R.mull ? ` · 멀리건 ${R.mull}번` : ''}</p></div></div>
      ${scoreHTML(R.strokes, course)}${tipHTML(tip)}
      <button class="gbtn ghost" data-g="home">투어 홈</button></div>`;
    $('#golf').scrollTop = 0;
    scene({ kind: 'round', tone, hole: 17, gender: rg(R), comp: false }, (A, cv) => A.paintCover(cv, { gender: rg(R), mood: 'dusk', comp: false }));
    icons(); arrived();
  }

  /* ---------- 주말 대회 (V6 3.5) ---------- */
  function compBegin() {
    const R = compStart(G, todayStr(), { stats: G.stats, clubs: G.clubs, gender: gender() }); if (!R) return home(true);
    cmp = true; host.save(); play(); playOpened(false);
  }
  function compResume() {
    const was = G.comp && !G.comp.done ? G.comp.round : null;
    sync(); const c = G.comp; if (!c || c.done || !c.round) { home(true); if (was && !G.comp) overAsk(was); return; } // 투어 홈을 열어 둔 채 주말이 지났으면 미완료로 닫혔다고 알려 준다
    cmp = true; resumePlay(c.round);
  }
  function resumePlay(r) {
    settlePend(r);
    if (holeDone(r) && r.strokes.length >= courseOf(r.course).holes.length) return finish();
    if (holeDone(r)) nextHole(); else play();
    if (ui) playOpened(true);
  }
  // 대회 결과: 타수와 주간 운동 점수를 '지난주의 나'와 나란히. 순위표의 줄은 나중에 친구 기록이 들어갈 자리
  // wid를 주면 그 주의 결과(지난 기록 다시 보기). 주가 끝나기 전에는 운동 점수가 뒤져 있어도 진 것으로 치지 않는다(일요일 밤에 확정)
  function compResult(fresh, wid) {
    leave();
    SC.scene = LINKS.id;
    const t = todayStr(), id = wid || (G.comp && G.comp.done ? G.comp.week : weekId(t)), v = compVs(G, id, t), w = v.cur, last = v.last, ls = weekState(last);
    if (weekState(w) !== 'done') return home();
    if (!v.live && !(G.seen >= id)) { G.seen = id; host.save(); } // 최종 결과를 봤다 (투어 홈의 알림 줄을 내림)
    const R = G.comp && G.comp.week === id ? G.comp.round : null, old = R ? null : (G.rounds || []).slice().reverse().find(x => x.comp && (x.wk === id || (!x.wk && weekId(x.date) === id)));
    // 판정은 compVerdict 하나로: 타수는 지난주보다 적으면 승, 운동 점수는 지난주만큼 했으면 승(꾸준히 하는 사람이 늘 '같음'으로 비기지 않게). wait = 운동 점수 승부는 아직(일요일 밤까지)
    const vd = compVerdict(v), had = vd.had, wait = vd.wait, win = vd.win, lose = vd.lose, ds = v.dScore;
    const pn = v.live ? '지난주' : '그 전 주', cn = v.live ? '이번 주' : id === weekId(SC.shift(weekOf(t), -7)) ? '지난주' : '그 주';
    const W = compSay(v, vd, pn), say = W.say, more = W.more; // 한 줄 판정 · 덧붙이는 말 · 운동 점수 칸의 글자 — 그림의 기분(tone)과 같은 판정에서 나온다
    const rows = board([{ name: `${cn}의 나`, me: 1, score: w.score, xp: pts(w) }].concat(had ? [{ name: `${pn}의 나`, score: ls === 'done' ? last.score : null, xp: pts(last), dnf: ls === 'dnf' }] : []));
    const rk = n => n && rows.length > 1 ? `<i class="${n === 1 ? 'r1' : ''}">${n}위</i>` : ''; // 겨룰 상대가 있을 때만 순위
    const tone = compTone(had, win, lose), gn = R ? rg(R) : old && old.g ? rg(old) : gender(); // 그림의 기분은 위의 말(say)과 같은 판정
    $('#golf').innerHTML = `${fresh && tone === 'win' ? confetti(true) : ''}<div class="gin gcres ${tone}${into('comp')}"><div class="gbar"><button class="gx" data-g="home">투어</button><b>주말 대회 결과</b><span class="gballs gold"><b>${wkLabel(id)}</b></span></div>
      <div class="ghero">${SCN()}
        <div class="ghd center">${tone === 'win' ? BURST : ''}<small class="gk gold">주말 대회${v.live ? '' : ' · 최종'}</small><div class="gttl"><h1 class="gres">${w.score}타</h1></div><p class="gdim">${LINKS.name} 18홀 · 파 ${w.par} (${fmtPar(w.score - w.par)})</p><p class="gsay${win && !lose ? ' win' : ''}">${say}</p>${more ? `<p class="gmore">${more}</p>` : ''}</div></div>
      <div class="gvs"><div class="${vd.s === 1 ? 'w' : ''}"><small>타수</small><b>${w.score}타</b><span>${ls === 'done' ? `${pn} ${last.score}타` : ls === 'dnf' ? `${pn} 미완료` : `${pn} 기록 없음`}</span>${delta(ds, '타', false)}</div>
        <div class="${W.xw ? 'w' : ''}"><small>주간 운동 점수</small><b>${pts(w)}점</b><span>${had ? `${pn} ${pts(last)}점` : `${pn} 기록 없음`}</span>${W.xs ? `<em class="${wait || !vd.x ? '' : vd.x > 0 ? 'up' : 'down'}">${W.xs}</em>` : ''}</div>
        ${v.nAvg >= 2 && v.dAvg != null ? `<div class="gavg${v.dAvg < 0 ? ' w' : ''}"><small>최근 ${v.nAvg}번 대회 평균</small><b>${fx1(v.avg)}타</b><em class="${v.dAvg < 0 ? 'up' : v.dAvg > 0 ? 'down' : ''}">${v.dAvg ? `이번엔 ${fx1(Math.abs(v.dAvg))}타 ${v.dAvg < 0 ? '적게' : '많이'}` : '이번과 같음'}</em></div>` : ''}</div>
      <section class="gcard"><small>순위</small><div class="grank"><div class="h"><span></span><span>타수</span><span>운동 점수</span></div>
        ${rows.map(r => `<div class="${r.me ? 'me' : ''}"><span>${r.name}</span><b>${rk(r.rs)}${r.score != null ? r.score + '타' : r.dnf ? '미완료' : '–'}</b><b>${wait ? '' : rk(r.rx)}${r.xp}점</b></div>`).join('')}</div>
        <p class="gnote">${cn} 운동 ${w.days}일 · ${w.min}분${w.vmin ? ` · 카메라 인정 ${w.vmin}분` : ''}</p></section>
      ${R ? scoreHTML(R.strokes) + tipHTML(caddie(R.stats, me(R).stats)) : old && old.strokes ? scoreHTML(old.strokes) : ''}
      <button class="gbtn ghost" data-g="home">투어 홈</button></div>`;
    $('#golf').scrollTop = 0;
    scene({ kind: 'comp', tone, hole: 17, gender: gn, comp: true }, (A, cv) => A.paintCover(cv, { gender: gn, mood: 'gold', comp: true }));
    arrived();
    if (fresh) { sfx('chime', win && !lose ? 'great' : 'par'); sfx('applause', win && !lose ? 2.6 : 1.3); }
  }

  function onClick(e) {
    const t = e.target.closest('[data-g]');
    wake(e);
    if (!gate.click(performance.now()) || !t) return; // 스윙 버튼을 누른 그 탭의 click은 버린다(닿을 때 이미 쳤다 — onDown). 그 사이 화면이 다시 그려져 다른 버튼에 떨어져도 마찬가지
    const a = t.dataset.g;
    if (a === 'dno' || a === 'dyes') {
      if (a === 'dno' && t.classList.contains('gdlg') && e.target !== t) return; // 창 안쪽의 빈 자리
      if (when(e) - dlgAt < DLG_MS) return; // 창이 막 떴다: 창을 연 버튼을 두 번 누른 손가락일 수 있다
      if (a === 'dno') return closeDlg(); // 창 바깥이나 '취소'
      const fn = dlg; closeDlg(); return fn && fn();
    }
    if (NAV[a]) { // 화면이 막 바뀌었다: 앞 화면을 누르던 손가락일 수 있다
      const now = when(e), x = e.clientX, y = e.clientY;
      if (soft) { if (NAV[a] > 1 && now < quiet) return; } // 그 밖의 화면: 게임을 나가는 버튼만 0.4초. 더 기다리게 하지는 않는다
      else if (now < quiet || beat.busy(now, x, y)) { beat.tap(now, x, y); return; } // 홀 결과: 모든 이동 버튼을 0.4초, 그리고 치던 자리를 같은 박자로 계속 누르는 동안. 받지 않은 탭은 박자에 적는다(멈출 때까지 받지 않게)
    }
    if (a === 'close') return close();
    if (a === 'home') return home();
    if (a === 'pick') return pick();
    if (a === 'closet') return closet();
    if (a === 'part') return closet(t.dataset.k, worn(t.dataset.k), `[data-g="part"][data-k="${t.dataset.k}"]`);
    if (a === 'swatch') return closet(t.dataset.k, +t.dataset.v, `[data-g="swatch"][data-v="${+t.dataset.v}"]`);
    if (a === 'wear') return applyLook(t.dataset.k, +t.dataset.v);
    if (a === 'gender') return setGender(t.dataset.v);
    if (a === 'course' && validCourse(t.dataset.k)) {
      if (selectedCourse().id === t.dataset.k) return;
      G.course = t.dataset.k; host.save(); home(); // 코스 이름과 바뀐 표지가 버튼 위에 보이게
      $('#golf .gcourses [aria-pressed="true"]').focus({ preventScroll: true });
      return;
    }
    if (a === 'five') return fiveStart(t.dataset.k);
    if (a === 'caddie' && SC.CADDIE.includes(t.dataset.k)) {
      const id = t.dataset.k;
      if (G.caddie === id) delete G.caddie; else G.caddie = id;
      host.save(); host.caddieChanged();
      if (t.closest('.ghome')) return home(true);
      t.setAttribute('aria-pressed', G.caddie === id);
      t.textContent = caddieText(id);
      return;
    }
    if (a === 'up') return askUp(t.dataset.k);
    if (a === 'cstart') return ask({ t: '주말 대회', b: '18홀 · 한 주에 한 번<br>공 제한 없음 · 멀리건 없음', n: `지금 능력치로 끝까지 쳐요 · 예상 ${expNow()}타`, yes: '시작', no: '다음에', gold: true, ic: 'trophy' }, compBegin);
    if (a === 'cresume') return compResume();
    if (a === 'cresult') return compResult(false);
    if (a === 'cpast') return compResult(false, +t.dataset.w);
    if (a === 'test') { G.test = !G.test; host.save(); return home(true); }
    if (a === 'sfx') { // 효과음 켜기/끄기 (투어 홈 스위치, 홀 화면 스피커 버튼)
      G.sfx = G.sfx === false; host.save(); host.settingChanged('tour_sound', G.sfx); sfx('set', G.sfx);
      if (G.sfx) { sfx('unlock'); sfx('tick'); if (ui) sfx('ambient', true); }
      if (t.classList.contains('sw')) t.setAttribute('aria-checked', G.sfx); else { t.innerHTML = SPK(G.sfx); t.setAttribute('aria-label', '효과음 ' + (G.sfx ? '끄기' : '켜기')); }
      return;
    }
    if (a === 'intro') return introOff(true); // 홀 소개 카드: 탭하면 바로 걷힘
    if (a === 'stage') { if (ui && ui.phase === 'flight' && stage) stage.fast(); return; }
    if (a === 'workout') { close(); return host.toWorkout(); }
    if (a === 'new') { // 치던 라운드가 있으면 투어의 확인 창으로 묻는다(뜬 직후의 탭을 받지 않는 창). 어디까지 쳤는지는 대회 알림 줄과 같은 말로, 아직 한 타도 안 쳤으면 그 줄은 뺀다
      const go = () => { cmp = false; G.round = newRound(selectedCourse().id, todayStr(), gender()); host.save(); play(); playOpened(false); }, r = G.round, rs = r && resumeOf(r), n = r ? compSum(r) : 0;
      return r ? ask({ t: `${selectedCourse().name}에서 새로 시작할까요?`, b: `치던 ${courseOf(r.course).name} 라운드는 사라져요${rs && rs.done ? '<br>18홀 · 결과를 아직 안 봤어요' : n ? `<br>${n}타 · ${whereAt(r)}` : ''}`, yes: '새로 시작' }, go) : go();
    }
    if (a === 'resume') { cmp = false; return G.round ? resumePlay(G.round) : home(); }
    if (a === 'next') return nextHole();
    if (a === 'finish') return finish();
    if (a === 'tapin') return tapIn(e);
    if (a === 'wait') return void tooSoon(e); // 샷 직후 · 막 들어온 화면의 탭인 자리: 아직 받지 않는다(누르면 조금 더 기다림)
    if (a === 'swing') return tapSwing(); // 키보드 Enter · 화면 읽기 프로그램 (손가락 탭은 닿을 때 이미 쳤고, 그 click은 위에서 버렸다)
    if (a === 'mull') { if (ui && ui.phase === 'flight') return; return mulligan(); }
    if (a === 'club' && ui && ui.phase === 'ready') { RD().clubSel = t.dataset.k; host.save(); return play(); }
    if ((a === 'aimL' || a === 'aimR') && ui && ui.phase === 'ready') {
      const R = RD(); R.aim = clamp(Math.round(((R.aim || 0) + (a === 'aimL' ? -1 : 1) * (ui.c.id === 'putter' ? 0.5 : 2)) * 10) / 10, -40, 40);
      $('#gAim').textContent = aimTxt(R.aim);
      const h = ui.h, b = R.ball, d = R.target ? Math.hypot(R.target.x - b.x, R.target.y - b.y) : Math.hypot(h.dx - b.x, h.len - b.y), base = Math.atan2(h.dx - b.x, h.len - b.y) + R.aim * Math.PI / 180;
      document.querySelectorAll('#gMap .aimline').forEach(ln => { ln.setAttribute('x2', (b.x + Math.sin(base) * d).toFixed(1)); ln.setAttribute('y2', (-(b.y + Math.cos(base) * d)).toFixed(1)); }); // 그림 지도에서는 테두리용 선이 하나 더 있다
    }
  }
  // 스페이스 키로도 스윙 (PC에서 시험용). 확인 창이 열려 있으면 Esc로 닫고, Tab은 창 안의 버튼끼리만 돈다
  document.addEventListener('keydown', e => {
    const el = $('#golf'); if (!el || el.hidden) return;
    if (dlg) {
      if (e.key === 'Escape') return closeDlg();
      if (e.key === 'Tab') { const f = [...document.querySelectorAll('#golf .gdlg button')]; if (!f.length) return; e.preventDefault(); f[(f.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
      if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(); // 누른 채로 두어 되풀이되는 키는 창의 버튼을 누르지 않는다(창을 연 Enter가 그대로 '예'가 되지 않게)
      return; // 창 뒤의 스윙은 막는다 (창 안 버튼의 Enter·Space는 그대로 눌림)
    }
    if (e.key === ' ' && ui && !$('#consent-center[open]')) {
      e.preventDefault();
      if (!e.repeat && $('#gSwing')) {
        host.usage.keyboardActivation?.(e, $('#gSwing'));
        tapSwing();
      }
    }
  });

  function attach(h) { host = h; }
  return Object.assign(api, { attach, open, close, award, reward, summary, sync,
    swingClickPending: () => gate.pending(performance.now()) });
})();

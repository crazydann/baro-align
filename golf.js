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
    if (!e || !e.min) return 0;
    const hs = e.holes || [], total = e.partial ? SC.STEPS[e.min] || hs.length || 1 : hs.length;
    let b = total ? e.min * Math.min(1, hs.filter(didStep).length / total) : e.min; // 운동 목록이 없는 옛 기록은 시간 그대로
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
    if (got) { g.balls += got; g.log = (g.log || []).concat([{ date: today, got }]).slice(-60); }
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
  // 매일 1시간(보통 난이도 60점)씩 하면 세 능력치가 모두 100이 되기까지 남은 날
  const daysToPro = (xp, tgt = SC.TARGET) => Math.ceil(Math.round(FULLXP * (1 - progress(xp, tgt))) / 60);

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
  const cx = (h, y) => h.dx * clamp(y / h.len, 0, 1);
  const fwHalf = (h, y) => h.w / 2 + 2.5 * Math.sin(y / 23 + h.len); // 자연스럽게 굽은 페어웨이 가장자리
  // 해안 쪽(-1 왼쪽, 1 오른쪽, 0 없음)과 그린 경사(1m 굴러갈 때 옆으로 밀리는 m) — 홀마다 고정
  LINKS.holes.forEach((h, i) => {
    h.sea = [-1, 0, 1, 0, -1, 1][i % 6];
    const a = (i * 137 % 360) * Math.PI / 180, m = 0.012 + (i * 53 % 5) * 0.007;
    h.slope = { x: Math.sin(a) * m, y: Math.cos(a) * m, m };
    h.tee = { x: 0, y: 0 }; h.tlen = h.len; // 남자 티 = 원래 자리
  });
  // 여자 티(V6 3.3): 홀마다 앞 티 — 길이 약 88%(5m 단위). 핀·벙커·물은 그대로 두고 출발점만 중앙선을 따라 앞으로
  const TEE_F = 0.88;
  LINKS.holesF = LINKS.holes.map(h => { const tlen = Math.round(h.len * TEE_F / 5) * 5, y = h.len - tlen; return Object.assign({}, h, { tee: { x: Math.round(cx(h, y)), y }, tlen, fwd: true }); });
  const COURSES = { links: LINKS };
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
  // 클럽 하나를 10레벨까지 올렸을 때 줄어드는 타수: 능력치 0 · 50 · 100 (시뮬레이션). 모두 10레벨이면 능력치 50에서 약 3.6타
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
  function newRound(course, today, gender) { const g = gender === 'f' ? 'f' : 'm'; return { course, g, hole: 0, strokes: [], cur: 0, ball: teeBall(holesOf(COURSES[course] || LINKS, g)[0]), seed: today, stats: { miss: 0, lat: 0, putts3: 0, short: 0 }, putts: 0, last: null }; }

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
  function compVs(g, id, today) {
    const cur = weekRec(g, id), last = weekRec(g, weekId(SC.shift(weekDate(id), -7))), done = w => weekState(w) === 'done', pts = w => Math.round(w ? w.xp : 0);
    return { cur, last, dScore: done(cur) && done(last) ? cur.score - last.score : null, dXp: cur ? pts(cur) - pts(last) : null, live: !!today && weekId(today) <= id };
  }
  // 순위표: rows = [{ name, score(타수, 없으면 null), xp(운동 점수) }] → rs 타수 순위 · rx 운동 점수 순위
  // 지금은 '이번 주의 나'와 '지난주의 나' 두 줄. 친구 기능이 생기면 친구의 주간 기록을 같은 모양으로 넣으면 된다
  function board(rows) {
    const rank = (k, dir) => r => r[k] == null ? null : 1 + rows.filter(x => x[k] != null && dir * (x[k] - r[k]) < 0).length;
    const rs = rank('score', 1), rx = rank('xp', -1);
    return rows.map(r => Object.assign({}, r, { rs: rs(r), rx: rx(r) }));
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

  const api = { ballsFor, grant, entryKey, xpFor, xpSplit, spill, bonusOf, statsOf, levelOf, progress, daysToPro, expStrokes, expOf, gearGain, coinsFor, GEAR, MAXLV, costOf, gearLv, gearFx, gearStep, upgrade, pay,
    weekOf, isWeekend, weekId, weekDate, weekStats, weekRec, weekState, WEEKS, compState, compStart, compRecord, compFinish, rollWeeks, compVs, board,
    COURSES, LINKS, parOf, holesOf, lenOf, teeBall, lie, club, clubs, clubLabel, maxOf, shoot, windFor, idealPower, breakAim, newRound, caddie, NAMES, REACH, K, SCALE, FULLXP, LVMUL, fwHalf, cx };
  if (typeof document === 'undefined') return api;

  /* ================================================================
     화면 (브라우저)
     ================================================================ */
  let host = null, G = null, ui = null, raf = 0, cmp = false, dlg = null, dlgFrom = null; // cmp = 지금 치는 라운드가 주말 대회, dlg = 열린 확인 창의 '예' 동작, dlgFrom = 그 창을 연 버튼
  const $ = s => document.querySelector(s);
  const todayStr = () => ymd(new Date());
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 앱 상태(S.golf)를 준비하고 공·코인·경험치 지급, 능력치·주간 기록 갱신. 돌려주는 값 = 이번에 받은 것
  const tgtOf = S => SC.targetFor(S.profile && S.profile.birth, new Date().getFullYear()).t; // 나이에 맞춘 추천 목표 비중
  const picked = () => { const p = host.state().profile; return !!p && (p.gender === 'm' || p.gender === 'f'); }; // 캐릭터를 골랐는지
  const gender = () => { const p = host.state().profile; return p && p.gender === 'f' ? 'f' : 'm'; }; // 캐릭터·티 (아직 안 골랐으면 남)
  function sync() {
    const S = host.state();
    if (!S.golf) S.golf = { balls: 0, paid: [], started: false, stats: null, week: null, round: null, rounds: [], holesTotal: 0, log: [] };
    G = S.golf;
    if (G.test === undefined) G.test = true; // 시험 기간: 공 무제한 (투어 홈에서 끌 수 있음)
    if (G.sfx === undefined) G.sfx = host.sound() !== false; // 효과음 (처음엔 앱의 비프음 설정을 따름)
    if (G.v !== 6) { if (G.stats) G.note = 1; G.v = 6; G.week = null; } // v5 능력치(최근 4주 기준, 최소 30)는 버리고 v6 눈금으로 다시 잰다. 쓰던 사람에게는 투어 홈에서 한 번 알려 준다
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
    return { balls: G.test ? '∞' : G.balls, round: G.round, best: best(), holes: G.holesTotal, coins: G.coins, level, exp: expStrokes(G.stats, G.clubs, gender()), comp: compState(G, todayStr()) };
  }
  // 18홀 베스트: v6 눈금으로 친 라운드만 (v5 라운드에는 티 기록 g가 없다 — 그때 실력으로 낸 타수는 지금 눈금과 견줄 수 없음)
  const best = () => { const r = (G.rounds || []).filter(x => x.holes === 18 && x.g); return r.length ? Math.min(...r.map(x => x.total)) : null; };
  const RD = () => cmp && G.comp ? G.comp.round : G.round; // 지금 치는 라운드 (대회는 따로 저장)
  const hasBall = () => cmp || G.test || G.balls > 0; // 대회는 공 제한 없음
  const useBall = () => { if (!cmp && !G.test) G.balls = Math.max(0, G.balls - 1); };
  const ballsTxt = () => G.test ? '∞' : G.balls;

  /* ---------- 그림·소리는 golf-art.js (GolfArt) ---------- */
  const art = () => window.GolfArt || null;
  const sfx = (k, ...v) => { try { const A = art(); if (A) A.Sfx[k](...v); } catch (e) {} };
  const buzz = ms => { if (G.sfx !== false) try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };
  let stage = null; // 지금 홀의 장면(캔버스)
  const killStage = () => { if (stage) { stage.destroy(); stage = null; } };

  function open() {
    sync();
    let el = $('#golf');
    if (!el) { el = document.createElement('section'); el.id = 'golf'; el.className = 'golf'; document.body.appendChild(el); el.addEventListener('click', onClick); }
    el.hidden = false; document.body.style.overflow = 'hidden';
    sfx('set', G.sfx !== false);
    picked() ? home() : pick(); // 처음엔 캐릭터부터
  }
  const settle = () => { if (ui && ui.leave) ui.leave(); }; // 날아가던 샷이 있으면 결과만 기록
  // 화면을 바꾸기 전에: 날아가던 샷 정리, 게이지·장면·확인 창 닫기
  function leave() { settle(); cancelAnimationFrame(raf); ui = null; cmp = false; dlg = null; dlgFrom = null; killStage(); sfx('ambient', false); }
  function close() { leave(); const el = $('#golf'); if (el) { el.hidden = true; el.innerHTML = ''; } document.body.style.overflow = ''; host.refresh(); }

  // 작은 그림(캐릭터 고르기·투어 홈·홀 결과): <canvas data-pose data-lie data-kind data-gn>
  function thumbs() { const A = art(); if (A) document.querySelectorAll('#golf canvas[data-pose]').forEach(cv => { try { A.paintThumb(cv, cv.dataset.pose, cv.dataset.lie || 'fairway', cv.dataset.kind || 'iron', cv.dataset.gn || gender()); } catch (e) {} }); }
  // 표지 그림: golf-art에 paintCover가 있으면 그 그림, 없거나 실패하면 예전 SVG 표지
  const moodNow = () => { const h = new Date().getHours(); return h < 5 ? 'dusk' : h < 10 ? 'morning' : h < 16 ? 'noon' : h < 19 ? 'gold' : 'dusk'; };
  const coverHTML = () => { const A = art(); return A && typeof A.paintCover === 'function' ? '<canvas data-cover aria-hidden="true"></canvas>' : coverSVG(); };
  function covers() { const A = art(); document.querySelectorAll('#golf canvas[data-cover]').forEach(cv => { try { A.paintCover(cv, { gender: gender(), mood: moodNow(), comp: false }); } catch (e) { cv.outerHTML = coverSVG(); } }); }

  // 확인 창(코인 쓰기·대회 시작): '예'를 누르면 fn. no가 null이면 알림 창(버튼 하나)
  // 닫으면 창을 연 버튼으로 포커스를 돌려준다. 열려 있는 동안 Tab은 창 안에서만 돈다(아래 keydown)
  const closeDlg = () => { const d = $('#golf .gdlg'), f = dlgFrom; if (d) d.remove(); dlg = null; dlgFrom = null; if (f && f.isConnected) try { f.focus({ preventScroll: true }); } catch (e) {} };
  function ask({ t, b = '', n = '', yes = '확인', no = '취소', gold = false }, fn) {
    closeDlg(); dlg = fn || (() => {}); dlgFrom = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    $('#golf').insertAdjacentHTML('beforeend', `<div class="gdlg" data-g="dno" role="dialog" aria-modal="true" aria-label="${t}"><div class="gdl${gold ? ' gold' : ''}"><h3>${t}</h3>${b ? `<p>${b}</p>` : ''}${n ? `<small>${n}</small>` : ''}<div class="gdb${no == null ? ' one' : ''}">${no == null ? '' : `<button class="gbtn ghost" data-g="dno">${no}</button>`}<button class="gbtn" data-g="dyes">${yes}</button></div></div></div>`);
    const y = $('#golf .gdlg [data-g="dyes"]'); if (y) try { y.focus({ preventScroll: true }); } catch (e) {}
  }

  /* ---------- 캐릭터 고르기 (V6 3.3): 처음 들어올 때, 투어 홈의 '바꾸기' ---------- */
  function pick() {
    leave();
    const had = picked(), cur = had ? gender() : null, r = G.round, drv = g => Math.round(maxOf('driver', { stats: G.stats, gender: g, clubs: G.clubs }));
    const card = (g, name, tee) => `<button class="gpc${cur === g ? ' on' : ''}" data-g="gender" data-v="${g}" aria-pressed="${cur === g}"><span class="gav"><canvas data-pose="fin" data-kind="driver" data-lie="tee" data-gn="${g}" aria-hidden="true"></canvas></span><b>${name}</b><span>${tee} · ${lenOf(LINKS, g).toLocaleString()}m</span><small>드라이버 ${drv(g)}m</small></button>`;
    $('#golf').innerHTML = `<div class="gin gpick"><div class="gbar"><button class="gx" data-g="${had ? 'home' : 'close'}">${had ? '투어' : '나가기'}</button><b>바로 투어</b><span class="gsp"></span></div>
      <div class="center"><h1 class="gpt">누구로 칠까요?</h1><p class="gdim">캐릭터에 따라 티와 클럽 거리가 달라요</p></div>
      <div class="gpk">${card('m', '남', '기본 티')}${card('f', '여', '앞 티')}</div>
      <p class="gnote center">${had && r ? '치던 라운드는 그대로, 다음 라운드부터 바뀌어요' : '투어 홈에서 언제든 바꿀 수 있어요'}</p></div>`;
    $('#golf').scrollTop = 0; thumbs();
  }
  function setGender(g) { const S = host.state(); S.profile = Object.assign({ birth: null }, S.profile, { gender: g === 'f' ? 'f' : 'm' }); host.save(); home(); }

  /* ---------- 투어 홈 ---------- */
  const STAT = [['dist', '비거리'], ['acc', '정확도'], ['stab', '안정감']];
  const fmtPar = d => d === 0 ? 'E' : (d > 0 ? '+' : '') + d;
  const COIN = n => `<span class="gcoin" role="img" aria-label="코인 ${n}개"><i aria-hidden="true"></i><b aria-hidden="true">${n}</b></span>`;
  const wkLabel = id => { const s = String(id); return `${+s.slice(4, 6)}/${+s.slice(6)} 주`; };
  const pts = w => Math.round(w ? w.xp : 0); // 주간 운동 점수(화면에는 정수)
  const delta = (d, unit, goodUp) => d == null ? '' : `<em class="${d === 0 ? '' : (d > 0) === goodUp ? 'up' : 'down'}">${d === 0 ? '같음' : (d > 0 ? '▲' : '▼') + ' ' + Math.abs(d) + unit}</em>`;
  // 순서: 내 골퍼 → (주말 대회 알림 줄) → 코스(라운드 시작·이어하기) → 주말 대회 기록 → 클럽. 칠 수 있는 버튼이 늘 첫 화면에 오게
  function home(keep) {
    leave();
    sync(); // 날짜가 바뀌었을 수 있다 (주간 기준, 주말 대회 마감)
    const S = host.state(), t = todayStr(), r = G.round, c = LINKS, b = best(), wk = G.week || {}, g = gender(), tgt = tgtOf(S), P = { stats: G.stats, gender: g, clubs: G.clubs };
    const recent = (G.rounds || []).slice(-5), avg = recent.length ? (recent.reduce((s, x) => s + x.total / x.holes, 0) / recent.length).toFixed(2) : null;
    // 능력치 막대 = 운동으로 쌓은 값 + 주간 체크 보너스(다른 색). ▲는 이번 주에 운동으로 오른 만큼
    const base = statsOf(G.xp, tgt), bon = KEYS.some(k => G.stats[k] > base[k]), lapsed = !bon && !S.demo && (S.checks || []).length > 0;
    // '프로까지' 막대는 양 끝 글자(120타 … 69타)대로 예상 타수 기준(몸 능력치만): 처음 몇 주의 성장이 바로 보인다. 남은 날은 쌓은 점수 기준
    const pro = clamp((SCALE[0] - expOf(G.stats, {}, g)) / (SCALE[0] - SCALE[4]), 0, 1), left = daysToPro(G.xp, tgt), i7 = maxOf('i4', P) - 3 * (maxOf('i4', P) - maxOf('i9', P)) / 5;
    const el = $('#golf'), top = keep ? el.scrollTop : 0;
    el.innerHTML = `<div class="gin ghome">
      <div class="gbar"><button class="gx" data-g="close">나가기</button><b>바로 투어</b><span class="gtop">${COIN(G.coins)}<span class="gballs">공 <b>${ballsTxt()}</b></span></span></div>
      <section class="gcard me"><div class="gme"><div class="gav"><canvas data-pose="addr" aria-hidden="true"></canvas></div><div><div class="gch"><small>내 골퍼 · ${g === 'f' ? '여' : '남'}</small><button class="gchip" data-g="pick">바꾸기</button></div>
        ${STAT.map(([k, n]) => { const d = base[k] - (wk[k] ?? base[k]), bo = G.stats[k] - base[k]; return `<div class="gstat"><span>${n}</span><i><em style="width:${base[k]}%"></em>${bo > 0 ? `<u style="width:${bo}%"></u>` : ''}</i><b>${G.stats[k]}</b><small class="${d > 0 ? 'up' : ''}">${d > 0 ? '▲' + d : ''}</small></div>`; }).join('')}</div></div>
        ${bon ? `<p class="gbon"><u></u>주간 체크 보너스</p>` : lapsed ? `<p class="gbon">주간 체크를 하면 능력치 +4까지</p>` : ''}
        <div class="gme3"><div><b>${expStrokes(G.stats, G.clubs, g)}타</b><span>예상 타수</span></div><div><b>${Math.round(maxOf('driver', P))}m</b><span>드라이버</span></div><div><b>${Math.round(i7)}m</b><span>7번 아이언</span></div></div>
        <div class="gpro"><div><span>프로까지</span><b>${Math.floor(pro * 100 + 1e-6)}%</b></div><i><em style="width:${(pro * 100).toFixed(1)}%"></em></i><p><span>120타</span><span>${left > 0 && pro < 1 ? `매일 1시간이면 약 ${left}일` : '프로 수준이에요'}</span><span>69타</span></p></div></section>
      ${compBar(t)}
      <section class="gcard course"><div class="gcover">${coverHTML()}</div><small>코스</small><h2>${c.name} 18홀</h2><p>파 ${parOf(c)} · ${g === 'f' ? '앞 티 ' : ''}${lenOf(c, g).toLocaleString()}m</p>
        ${r ? `<button class="gbtn" data-g="resume">${holeDone(r) && r.strokes.length >= LINKS.holes.length ? '라운드 결과 보기' : `이어하기 · ${r.hole + (holeDone(r) ? 2 : 1)}번 홀`}</button><button class="gbtn ghost" data-g="new">새 라운드</button>` : `<button class="gbtn" data-g="new">라운드 시작</button>`}
        ${!hasBall() ? `<p class="gnote warn">공이 없어요. 운동하면 1분에 1개씩 받아요.</p>` : ''}</section>
      ${compCard(S, t)}
      ${shopCard()}
      <div class="gnums"><div><b>${b ?? '–'}</b><span>18홀 베스트</span></div><div><b>${G.holesTotal}</b><span>누적 홀</span></div><div><b>${avg ?? '–'}</b><span>홀당 평균 타수</span></div></div>
      ${(G.rounds || []).length ? `<section class="gcard"><small>최근 라운드</small>${G.rounds.slice(-5).reverse().map(x => `<div class="grow"><span>${x.date.slice(5).replace('-', '/')} · ${x.holes}홀${x.comp ? ' <i class="gtag gold">대회</i>' : ''}</span><b>${x.total}타 <small>${fmtPar(x.total - x.par)}</small></b></div>`).join('')}</section>` : ''}
      <div class="gtest"><span>효과음<small>스윙·임팩트·착지·파도 소리</small></span><button class="sw" role="switch" data-g="sfx" aria-checked="${G.sfx !== false}" aria-label="효과음"></button></div>
      <div class="gtest"><span>테스트 모드<small>공 무제한 · 시험이 끝나면 꺼 주세요</small></span><button class="sw" role="switch" data-g="test" aria-checked="${!!G.test}" aria-label="테스트 모드"></button></div>
    </div>`;
    el.scrollTop = top; thumbs(); covers();
    // v5에서 올라온 사람: 능력치 숫자가 크게 달라진 까닭을 한 번만
    if (G.note) { delete G.note; host.save(); ask({ t: '능력치를 새로 쟀어요', b: '120타에서 시작해<br>운동한 만큼 자라요', yes: '확인', no: null }); }
  }
  const sunday = t => new Date(t + 'T12:00:00').getDay() === 0;
  const compSum = R => R.strokes.reduce((s, x) => s + x, 0) + (holeDone(R) ? 0 : R.cur || 0);
  // 주말 대회 알림 줄: 주말엔 시작 · 이어하기 · 결과. 주가 바뀐 뒤엔 지난주 최종 결과(운동 점수까지 확정)를 한 번 볼 때까지
  function compBar(t) {
    const st = compState(G, t), id = weekId(t), w = weekRec(G, id), R = G.comp && G.comp.week === id ? G.comp.round : null, till = sunday(t) ? '오늘까지' : '일요일까지';
    const row = (tag, sub, btn) => `<section class="gcbar"><div><b>주말 대회</b><i class="gtag gold">${tag}</i><span>${sub}</span></div>${btn}</section>`;
    if (st.open && st.state === 'none') return row(till, '18홀 한 번 · 공 제한 없음', `<button class="gbtn gold" data-g="cstart">대회 시작</button>`);
    if (st.open && st.state === 'playing' && R) { const fin = R.strokes.length >= LINKS.holes.length; return row(till, fin ? `${compSum(R)}타 · 18홀을 다 쳤어요` : `${compSum(R)}타 · ${holeDone(R) ? `${R.strokes.length}홀까지` : `${R.hole + 1}번 홀 치는 중`}`, `<button class="gbtn gold" data-g="cresume">${fin ? '결과 보기' : '이어하기'}</button>`); }
    if (st.open && weekState(w) === 'done') return row('이번 주 완료', `${w.score}타 · 운동 ${pts(w)}점`, `<button class="gbtn ghost" data-g="cresult">결과 보기</button>`);
    const lid = weekId(SC.shift(weekOf(t), -7)), lw = weekRec(G, lid);
    if (weekState(lw) === 'done' && !(G.seen >= lid)) return row('지난주 최종', `${lw.score}타 · 운동 ${pts(lw)}점`, `<button class="gbtn gold" data-g="cpast" data-w="${lid}">결과 보기</button>`);
    return '';
  }
  // 주말 대회 카드 (V6 3.5): 이번 주 운동 점수 · 대회 타수 · 운동한 날 · 지난 기록(끝낸 주는 누르면 그 주 결과)
  function compCard(S, t) {
    const st = compState(G, t), id = weekId(t), v = compVs(G, id, t), w = v.cur, last = v.last, ls = weekState(last), ws = weekState(w), R = G.comp && G.comp.week === id ? G.comp.round : null;
    const mon = weekOf(t), did = new Set(S.demo ? [] : (S.history || []).filter(e => e.date >= mon && ballsFor(e) > 0).map(e => e.date)), DN = ['월', '화', '수', '목', '금', '토', '일'], on = DN.filter((n, i) => did.has(SC.shift(mon, i)));
    const dots = DN.map((n, i) => { const d = SC.shift(mon, i); return `<i class="${did.has(d) ? 'on' : ''}${d === t ? ' now' : ''}${i > 4 ? ' we' : ''}">${n}</i>`; }).join('');
    const lastTxt = ls === 'done' ? `지난주 ${last.score}타` : ls === 'dnf' ? '지난주 미완료' : '';
    const tag = !st.open ? '토·일에 열려요' : st.state === 'done' ? '이번 주 완료' : ''; // 주말의 마감 안내는 위쪽 알림 줄에
    const score = ws === 'done' ? `<div><b>${w.score}타</b><span>대회 타수 · ${fmtPar(w.score - w.par)}</span>${delta(v.dScore, '타', false) || (lastTxt ? `<em>${lastTxt}</em>` : '')}</div>`
      : ws === 'dnf' ? `<div><b>미완료</b><span>이번 주 대회 · ${w.holes}홀</span></div>`
      : st.state === 'playing' && R ? `<div><b>${compSum(R)}타</b><span>${holeDone(R) ? `${R.strokes.length}홀까지` : `${R.hole + 1}번 홀 치는 중`}</span>${lastTxt ? `<em>${lastTxt}</em>` : ''}</div>`
      : `<div><b>${ls === 'done' ? last.score + '타' : ls === 'dnf' ? '미완료' : '–'}</b><span>지난주 대회</span></div>`;
    const past = (G.weeks || []).filter(x => x.week < id && (weekState(x) !== 'none' || x.xp > 0)).slice(-4).reverse();
    const prow = x => { const s = weekState(x), cells = `<span>${wkLabel(x.week)}</span><b class="${s}">${s === 'done' ? `${x.score}타` : s === 'dnf' ? '미완료' : '–'}</b><b>${pts(x)}점</b>`; return s === 'done' ? `<button class="r" data-g="cpast" data-w="${x.week}" aria-label="${wkLabel(x.week)} 대회 결과 · ${x.score}타 · 운동 ${pts(x)}점">${cells}</button>` : `<div class="r">${cells}</div>`; };
    return `<section class="gcard gcomp${st.open ? ' open' : ''}"><div class="gch"><small>주말 대회</small>${tag ? `<span class="gtag${st.open ? ' gold' : ''}">${tag}</span>` : ''}</div>
      <div class="gcw"><div><b>${pts(w)}점</b><span>이번 주 운동 점수</span>${pts(last) > 0 ? (v.dXp > 0 ? delta(v.dXp, '점', true) : `<em>지난주 ${pts(last)}점</em>`) : ''}</div>${score}</div>
      <div class="gdays" role="img" aria-label="이번 주 운동 ${on.length}일${on.length ? ' · ' + on.join(' ') : ''}">${dots}</div>
      <p class="gnote">${st.open ? '타수와 운동 점수로 지난주의 나와 겨뤄요' : '그동안 운동한 능력치로 18홀 한 번 · 공 제한 없음'}</p>
      ${past.length ? `<div class="gwk"><div class="h"><span>지난 기록</span><span>타수</span><span>운동 점수</span></div>${past.map(prow).join('')}</div>` : ''}</section>`;
  }
  // 클럽 (V6 3.4): 레벨 · 효과 · 값. 코인이 모자라면 누를 수 없다
  function shopCard() {
    const gain = gearGain(G.stats, G.clubs, gender());
    return `<section class="gcard gshop"><div class="gch"><small>클럽${gain >= 0.05 ? ` · 예상 타수 −${gain.toFixed(1)}타` : ''}</small>${COIN(G.coins)}</div>
      ${GEAR.map(x => { const lv = gearLv(G.clubs, x.k), cost = costOf(lv), short = cost != null && G.coins < cost;
        return `<div class="ggear" data-k="${x.k}" tabindex="-1"><div><div class="ggn"><b>${x.name}</b><span>Lv ${lv}</span><span class="gpip" aria-hidden="true">${Array.from({ length: MAXLV }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</span></div>
          <p>${gearStep(x.k, lv)}</p></div>
          ${cost == null ? `<span class="gmax">최고</span>` : `<button class="gup" data-g="up" data-k="${x.k}" ${short ? 'disabled' : ''} aria-label="${x.name} ${lv + 1}레벨로 올리기 · 코인 ${cost}개${short ? ' · 코인 부족' : ''}"><i aria-hidden="true"></i>${cost}</button>`}</div>`; }).join('')}
      <p class="gnote">카메라로 인정된 운동이 코인이 돼요</p></section>`;
  }
  function askUp(k) {
    const x = GEAR.find(x => x.k === k), lv = gearLv(G.clubs, k), cost = costOf(lv); if (!x || cost == null || G.coins < cost) return;
    const g = gender(), d = gearGain(G.stats, Object.assign({}, G.clubs, { [k]: lv + 1 }), g) - gearGain(G.stats, G.clubs, g); // 이 한 단계로 줄어드는 타수
    ask({ t: `${x.name} Lv ${lv} → ${lv + 1}`, b: `<b>${gearStep(k, lv)}</b><br>예상 타수 약 −${d.toFixed(2).replace(/0$/, '')}타`, n: `코인 ${cost}개를 써요 · 남는 코인 ${G.coins - cost}개`, yes: '올리기' }, () => {
      if (!upgrade(G, k)) return home(true);
      host.save(); sfx('chime', 'par'); home(true);
      // 화면을 새로 그렸으니 포커스를 같은 줄로 돌려준다 (다음 값 버튼, 못 누르면 그 줄)
      const row = $(`#golf .ggear[data-k="${k}"]`), btn = row && row.querySelector('.gup:not(:disabled)'); if (row) { row.classList.add('new'); try { (btn || row).focus({ preventScroll: true }); } catch (e) {} }
    });
  }
  // 코스 표지: 바다·모래 언덕·깃발
  const coverSVG = () => `<svg viewBox="0 0 320 110" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="gcv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd59a"/><stop offset="1" stop-color="#ff9e7a"/></linearGradient></defs>
    <rect width="320" height="110" fill="url(#gcv)"/><circle cx="250" cy="52" r="18" fill="#fff3c8"/><rect y="62" width="320" height="18" fill="#4f93be"/><path d="M0 74 Q60 62 130 72 T320 70 V110 H0Z" fill="#7fae5c"/><path d="M0 92 Q90 78 190 90 T320 86 V110 H0Z" fill="#4d7a46"/>
    <ellipse cx="150" cy="80" rx="26" ry="5" fill="#9fd07a"/><line x1="156" y1="80" x2="156" y2="56" stroke="#fff" stroke-width="1.5"/><path d="M156 56 l14 4 l-14 4z" fill="#ff6b57"/><ellipse cx="96" cy="88" rx="16" ry="3.5" fill="#e7d7a4"/></svg>`;

  /* ---------- 홀 화면 ---------- */
  const rg = R => R && R.g === 'f' ? 'f' : 'm'; // 라운드의 티·캐릭터 (v5에서 치던 라운드는 남자 티)
  // 치는 선수: 지금 능력치·클럽. R.pl이 있으면 그 값으로 고정(시작 시점 능력치로 치는 대회용)
  const me = R => R && R.pl ? { stats: R.pl.stats, clubs: R.pl.clubs || {}, gender: rg(R) } : { stats: G.stats, clubs: G.clubs || {}, gender: R ? rg(R) : gender() };
  const hole = () => { const R = RD(); return holesOf(LINKS, rg(R))[R.hole]; };
  const keyOf = c => c.id === 'iron' ? 'i' + c.num : c.id;
  function curClub(R, h) { const P = me(R), list = clubs(R.ball, h, P), d = keyOf(club(R.ball, h, P)); return { list, c: list.find(c => keyOf(c) === R.clubSel) || list.find(c => keyOf(c) === d) || list[0] }; }
  const SPK = on => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3.5 9.2h3.8L12.5 5v14l-5.2-4.2H3.5z" fill="currentColor"/>${on ? '<path d="M15.6 9a4.4 4.4 0 0 1 0 6M18.2 6.4a8.2 8.2 0 0 1 0 11.2" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>' : '<path d="M16 9.5l5 5M21 9.5l-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'}</svg>`;
  // 핀 위치를 샷 방향 기준으로: s = 앞으로 거리, lat = 옆 거리
  const pinRel = (h, b, u) => { const dx = h.dx - b.x, dy = h.len - b.y; return { s: dx * u.x + dy * u.y, lat: dx * u.y - dy * u.x }; };
  function play() {
    killStage();
    const R = RD(), h = hole(), wind = windFor(h, R.hole, R.seed), { list, c } = curClub(R, h);
    const dist = Math.hypot(h.dx - R.ball.x, h.len - R.ball.y), putt = c.id === 'putter';
    const tot = R.strokes.reduce((s, x) => s + x, 0), parSoFar = LINKS.holes.slice(0, R.strokes.length).reduce((s, x) => s + x.par, 0);
    const intro = R.cur === 0 && R.intro !== R.hole, toast = R.toast; R.intro = R.hole; R.toast = null;
    const tapin = dist <= 1 && R.ball.lie === 'green';
    if (putt) R.target = null; // 퍼팅은 목표 지점 없이 방향(경사)만
    const tg = R.target, tgd = tg ? Math.hypot(tg.x - R.ball.x, tg.y - R.ball.y) : null;
    const step = putt ? (c.max > 16 ? 4 : 2) : c.max > 150 ? 50 : c.max > 60 ? 25 : c.max > 25 ? 10 : 5, ticks = []; for (let m = step; m < c.max; m += step) ticks.push(m);
    const brk = putt && h.slope ? breakAim(R.ball, h) : 0, wdeg = (Math.atan2(wind.x, wind.y) * 180 / Math.PI).toFixed(0);
    // 딱 맞는 힘: 끝까지 쳐도 모자라면(full) 눈금이 게이지 끝에 붙고, 물 앞에 끊어 가는 자리면(lay) 그보다 앞에 온다
    const ideal = idealPower(c, R.ball, h, tg), full = !putt && ideal >= 0.995, lay = !putt && !tg && dist > c.max && !full;
    const ctag = R.comp ? (compOver() ? '대회 마감' : sunday(todayStr()) ? '오늘 자정까지' : '주말 대회') : ''; // 일요일에는 마감을 알려 준다
    $('#golf').innerHTML = `<div class="gin play-g${R.comp ? ' comp' : ''}">
      <div class="gbar"><button class="gx" data-g="home">투어</button><b>${R.hole + 1}번 홀 · 파 ${h.par}</b><span class="gballs${R.comp ? ' gold' : ''}"><button class="gsnd" data-g="sfx" aria-label="효과음 ${G.sfx !== false ? '끄기' : '켜기'}">${SPK(G.sfx !== false)}</button>${R.comp ? `<b>${ctag}</b>` : `공 <b>${ballsTxt()}</b>`}</span></div>
      <div class="gsub"><span>${R.strokes.length ? `합계 ${tot}타 (${fmtPar(tot - parSoFar)})` : '첫 홀'}${R.mull ? ` · 멀리건 ${R.mull}` : ''}</span><span>${h.fwd ? '앞 티 · ' : ''}${h.tlen}m · 이번 홀 ${R.cur}타</span></div>
      <div class="gmap" id="gMap">${mapSVG(h, R, wind, putt)}
        ${wind.sp && !putt ? `<div class="gwind" style="--r:${wdeg}deg;--s:${(2.6 - wind.sp * 0.25).toFixed(2)}s" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>` : ''}
        ${tapin ? '' : `<button class="gaimb l" data-g="aimL" aria-label="왼쪽으로 조준">◀</button><button class="gaimb r" data-g="aimR" aria-label="오른쪽으로 조준">▶</button>`}
        <span class="gaimt" id="gAim">${tapin ? '' : tg ? `목표 ${Math.round(tgd)}m` : putt ? (Math.abs(brk) >= 0.5 ? `경사 · ${brk > 0 ? '오른쪽' : '왼쪽'}을 보고 치세요` : '거의 평평해요') : aimTxt(R.aim) || (lay ? '물 앞에 끊어 가는 힘이에요' : '지도를 탭해 목표 지점')}</span>
        ${intro ? `<div class="gintro${R.comp ? ' gold' : ''}"><small>${R.comp ? '주말 대회' : LINKS.name}</small><b>${R.hole + 1}번 홀</b><span>파 ${h.par} · ${h.fwd ? '앞 티 ' : ''}${h.tlen}m${wind.sp ? ` · 바람 ${wind.sp}m/s` : ''}</span></div>` : ''}
        ${toast ? `<div class="gtoast ${toast.k || ''}">${toast.t}</div>` : ''}</div>
      <div class="gstage" data-g="stage"><canvas id="gStage" aria-hidden="true"></canvas>
        <div class="gst l"><small>${tg ? '목표까지' : '남은 거리'}</small><b>${tg ? Math.round(tgd) : dist < 30 ? dist.toFixed(1) : Math.round(dist)}m</b><span>${LIE[R.ball.lie] || ''}${tg ? ` · 핀 ${Math.round(dist)}m` : ''}</span></div>
        <div class="gst r"><small>${clubLabel(c)}</small><b>최대 ${Math.round(c.max)}m</b><span>${putt || !wind.sp ? '바람 없음' : `바람 <i class="warr" style="transform:rotate(${wdeg}deg)">↑</i> ${wind.sp}m/s`}</span></div></div>
      ${list.length > 1 && !tapin ? `<div class="gclubs" role="radiogroup" aria-label="클럽">${list.map(x => `<button role="radio" aria-checked="${x === c}" class="${x === c ? 'on' : ''}" data-g="club" data-k="${keyOf(x)}"><b>${clubShort(x)}</b><small>${Math.round(x.max)}m</small></button>`).join('')}</div>` : ''}
      ${tapin ? '' : `<div class="gauge"><div class="gpow"><i id="gPow"></i>${ticks.map(m => `<u style="left:${(m / c.max * 100).toFixed(1)}%">${m / c.max < 0.86 ? `<span>${m}</span>` : ''}</u>`).join('')}<s id="gIdeal" data-p="${ideal.toFixed(3)}" style="left:${Math.min(ideal * 100, 98.6).toFixed(1)}%"></s><small>힘</small></div>
        <div class="gimp"><em style="left:${(50 - c.sweet * 50).toFixed(1)}%;width:${(c.sweet * 100).toFixed(1)}%"></em><i id="gImp"></i><small>임팩트</small></div></div>`}
      <div class="gmsgrow"><p class="gmsg" id="gMsg">${tapin ? '홀 바로 옆이에요' : R.last || (full ? '끝까지 채워서 탭 → 가운데에서 한 번 더 탭' : '흰 눈금에서 탭 → 가운데에서 한 번 더 탭')}</p>${R.prev && !R.comp && hasBall() ? `<button class="gmull" data-g="mull">멀리건</button>` : ''}</div>
      ${tapin ? `<button class="gswing" data-g="tapin">탭인 (1타)</button>` : `<button class="gswing" id="gSwing" data-g="swing" ${hasBall() ? '' : 'disabled'}>${hasBall() ? '스윙' : '공이 없어요'}</button>`}
      ${hasBall() ? '' : '<p class="gnote warn">운동하면 1분에 공 1개. 이 자리에서 이어서 칠 수 있어요.</p>'}
    </div>`;
    ui = { phase: 'ready', c, h, wind, t0: 0, p: 0, q: null };
    const on = $('.gclubs .on'); if (on) on.parentElement.scrollLeft = on.offsetLeft - (on.parentElement.clientWidth - on.offsetWidth) / 2; // 고른 클럽이 보이게
    const svg = $('#gMap svg'); if (svg && !tapin) svg.addEventListener('click', mapTap);
    // 옆에서 본 장면: 조준 방향으로 지형 띠를 깔고 골퍼·공·핀을 그림
    const A = art();
    if (A) try {
      const b = R.ball, a = Math.atan2(h.dx - b.x, h.len - b.y) + (R.aim || 0) * Math.PI / 180, u = { x: Math.sin(a), y: Math.cos(a) };
      const far = putt ? dist + 8 : Math.max(c.max * 1.3, dist + 40);
      stage = A.createStage($('#gStage'), { kind: c.id, lie: b.lie, strip: A.buildStrip((x, y) => lie(h, x, y), b, u, -40, far), pin: pinRel(h, b, u), wind, still: still(), gender: rg(R), hole: R.hole, comp: !!R.comp });
    } catch (e) { stage = null; }
    sfx('ambient', true);
  }
  const aimTxt = a => a ? `조준 ${a > 0 ? '오른쪽' : '왼쪽'} ${Math.abs(a)}°` : '';
  const LIE = { tee: '티', fairway: '페어웨이', rough: '러프', bunker: '벙커', green: '그린', water: '물', ob: 'OB' };
  const FLUB = { fat: '뒤땅', top: '토핑' };
  // 지도를 탭하면 그 지점을 목표로: 조준 방향과 '딱 맞는 힘' 눈금이 바뀜 (퍼팅은 방향만)
  function mapTap(e) {
    if (!ui || ui.phase !== 'ready') return;
    const svg = e.currentTarget, pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const m = pt.matrixTransform(svg.getScreenCTM().inverse()), R = RD(), h = ui.h, b = R.ball;
    const t = { x: m.x, y: -m.y }, d = Math.hypot(t.x - b.x, t.y - b.y); if (d < 1) return;
    const pin = Math.atan2(h.dx - b.x, h.len - b.y), dir = Math.atan2(t.x - b.x, t.y - b.y);
    let a = (dir - pin) * 180 / Math.PI; a = ((a + 540) % 360) - 180;
    R.aim = Math.round(clamp(a, -40, 40) * 10) / 10; R.target = ui.c.id === 'putter' ? null : t; host.save(); play();
  }
  // 위에서 본 홀 지도 (볼~핀 구간에 맞춰 확대)
  let view = null;
  function mapSVG(h, R, wind = { x: 0, y: 0, sp: 0 }, putt = false) {
    const b = R.ball, onGreen = b.lie === 'green', T = h.tee || { x: 0, y: 0 };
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
    const R = RD(), h = ui.h, b = R.ball, a = Math.atan2(h.dx - b.x, h.len - b.y) + (R.aim || 0) * Math.PI / 180, D = ui.c.max * p;
    return { x: b.x + Math.sin(a) * D, y: b.y + Math.cos(a) * D };
  }
  function loop(ts) {
    if (!ui) return;
    if (ui.phase === 'power') {
      const u = ((ts - ui.t0) / 1500) % 2; ui.p = u <= 1 ? u : 2 - u;
      const el = $('#gPow'); if (el) el.style.width = (ui.p * 100).toFixed(1) + '%';
      const L = landing(ui.p), ring = $('#gLand'); if (ring) { ring.setAttribute('cx', L.x.toFixed(1)); ring.setAttribute('cy', (-L.y).toFixed(1)); ring.setAttribute('opacity', '1'); }
      if (stage) stage.setPhase('back', ui.p);
    } else if (ui.phase === 'impact') { // 힘 게이지처럼 왼쪽↔오른쪽 왕복, 탭할 때까지 계속
      const el = $('#gImp'); if (el) el.style.left = (impPos(ts) * 100).toFixed(1) + '%';
    }
    raf = requestAnimationFrame(loop);
  }
  function tapSwing() {
    if (!ui || !$('#gSwing')) return; // 스윙 버튼이 없는 화면(탭인·홀 결과)에서는 스페이스 키도 아무 일 없다
    if (ui.phase === 'flight') { if (stage) stage.fast(); return; } // 날아가는 중 탭: 빨리 보기
    if (!hasBall()) return;
    if (ui.phase === 'ready') { sfx('unlock'); sfx('tick'); ui.phase = 'power'; ui.t0 = performance.now(); $('#gSwing').textContent = '힘 정하기'; raf = requestAnimationFrame(loop); }
    else if (ui.phase === 'power') { sfx('tick'); ui.phase = 'impact'; ui.t0 = performance.now(); if (stage) stage.setPhase('hold', ui.p); $('#gSwing').textContent = '임팩트!'; }
    else if (ui.phase === 'impact') { const el = $('#gImp'); ui.q = impPos(performance.now()); if (el) el.style.left = (ui.q * 100) + '%'; fire(); }
  }
  // 떨어지는 곳(캐리): 남은 거리 일부는 굴러감. 물·벙커·OB에 떨어졌다가 굴러 나오지는 않게
  const CARRY = { green: 0.84, fairway: 0.86, tee: 0.88, rough: 0.95, bunker: 1, water: 1, ob: 1 };
  function carryPoint(a, b, L, low) {
    const end = L(b.x, b.y), haz = { water: 1, bunker: 1, ob: 1 };
    const pt = f => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }), wet = f => { const k = L(pt(f).x, pt(f).y); return haz[k] && k !== end; };
    let cf = CARRY[end] || 0.9;
    if (low && ![0.35, 0.5, 0.65, 0.8, 0.9].some(wet)) cf = 0.35; // 토핑: 낮게 떠서 대부분 굴러감 (물·벙커를 굴러서 건너지는 않게)
    return wet(cf) ? { x: b.x, y: b.y } : pt(cf);
  }
  // 샷 처리: 공 1개 쓰고, 결과 위치·벌타·홀아웃. 장면에서 스윙 → 임팩트 → 비행 → 튀김·굴러감
  function fire() {
    const R = RD(); if (!ui || holeDone(R)) return; // 끝난 홀에는 더 칠 수 없다
    cancelAnimationFrame(raf);
    const h = ui.h, from = { ...R.ball }, c = ui.c, power = Math.max(0.03, ui.p);
    ui.phase = 'flight';
    R.prev = R.comp ? null : { ball: from, cur: R.cur, putts: R.putts, stats: { ...R.stats }, trail: R.trail, aim: R.aim, target: R.target, clubSel: R.clubSel }; // 멀리건용 (대회는 멀리건 없음)
    const ring = $('#gLand'); if (ring) ring.setAttribute('opacity', '0');
    const res = shoot({ ball: R.ball, h, c, power, impact: ui.q, aim: R.aim || 0, wind: ui.wind, pl: me(R) });
    useBall(); R.cur++;
    if (c.id !== 'putter' && res.miss > 0.5) R.stats.lat++;
    if (c.id === 'driver' && !res.flub && res.D < c.max * 0.85) R.stats.short++; // 힘이 덜 실린 티샷
    if (res.flub) R.stats.flub = (R.stats.flub || 0) + 1;
    if (c.id === 'putter') R.putts++;
    let msg, toast = null;
    const pen = res.to.lie === 'water' || res.to.lie === 'ob';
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
    const end = res.holed ? { x: h.dx, y: h.len } : res.to, ground = [[from.x, from.y]];
    // 친 순간 결과를 적어 둔다. 공이 날아가는 중에 앱이 꺼져도 그 샷은 친 것 (새로고침으로 공·타수를 되돌릴 수 없게. 일반 라운드는 멀리건으로만)
    R.pend = res.holed ? { holed: true } : { ball: pen ? from : res.to, last: msg }; host.save();
    let over = false;
    const done = silent => {
      if (over) return; over = true; clearTimeout(guard); if (ui) ui.leave = null;
      delete R.pend;
      if (res.holed) return silent ? commitHole(R) : holeOut();
      R.ball = pen ? from : res.to; // 벌타: 친 자리(티샷이면 그 티)에서 다시
      ground.push([end.x, end.y]);
      R.trail = ground.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
      R.last = msg; R.toast = silent ? null : toast; R.target = null; R.aim = 0; R.clubSel = null; host.save();
      if (!silent) play();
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
    const onFrame = st => {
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
    const sw = $('#gSwing'); if (sw) sw.textContent = '빨리 보기 ▸▸';
    guard = setTimeout(() => done(false), fl.T + 6000); // 화면이 멈춰도 게임은 이어지게
    stage.swing({ p: power, q: 1 - res.miss, miss: res.miss, flub: res.flub, kind: c.id, fl, strip, pin, label, onImpact: () => buzz(18), onFrame, onEvent, onDone: () => done(false) });
  }
  // 멀리건: 방금 샷을 없던 일로 (타수는 되돌리고, 공은 이미 썼으므로 그대로)
  function mulligan() {
    const R = RD(), p = R.prev; if (!p || R.comp || !hasBall()) return;
    Object.assign(R, { ball: p.ball, cur: p.cur, putts: p.putts, stats: p.stats, trail: p.trail, aim: p.aim, target: p.target, clubSel: p.clubSel, prev: null });
    R.mull = (R.mull || 0) + 1; R.last = '멀리건 · 같은 자리에서 다시 쳐요'; host.save(); play();
  }
  function tapIn() { const R = RD(); if (!hasBall() || holeDone(R)) return; useBall(); R.cur++; R.putts++; R.last = '탭인'; sfx('cup'); holeOut(); }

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
    killStage(); commitHole(); cancelAnimationFrame(raf); ui = null; // 결과 화면에서는 스윙 입력이 없다
    const R = RD(), h = hole(), n = R.cur, d = n - h.par;
    const done = R.strokes.length >= LINKS.holes.length, over = !!R.comp && !done && compOver();
    const tot = R.strokes.reduce((s, x) => s + x, 0), par = LINKS.holes.slice(0, R.strokes.length).reduce((s, x) => s + x.par, 0);
    const k = n === 1 || d <= -1 ? 'great' : d === 0 ? 'par' : 'over';
    const confetti = k === 'great' && !still() ? `<div class="gconf" aria-hidden="true">${Array.from({ length: 28 }, (_, i) => `<i style="left:${(i * 37) % 100}%;animation-delay:${(i % 7) * 0.08}s;background:${['#cdf24a', '#ff8a78', '#8fd0ff', '#ffd59a'][i % 4]}"></i>`).join('')}</div>` : '';
    $('#golf').innerHTML = `${confetti}<div class="gin center gholeres ${k}"><div class="gav big"><canvas data-gn="${rg(R)}" data-pose="${k === 'over' ? 'sad' : k === 'par' ? 'fin' : 'cheer'}" data-lie="green" data-kind="${k === 'par' ? 'iron' : 'putter'}" aria-hidden="true"></canvas></div><small class="gk${R.comp ? ' gold' : ''}">${R.comp ? '주말 대회 · ' : ''}${R.hole + 1}번 홀 · 파 ${h.par}</small><h1 class="gres">${n === 1 ? '홀인원' : NAMEOF(d)}</h1><p class="gdim">${n}타 · 합계 ${tot}타 (${fmtPar(tot - par)})</p>
      <div class="gmini">${LINKS.holes.map((x, i) => { const s = R.strokes[i]; return `<i class="${s == null ? '' : s < x.par ? 'bd' : s > x.par ? 'bg' : 'pr'}${i === R.hole ? ' now' : ''}">${s ?? ''}</i>`; }).join('')}</div>
      <div class="gcol">${over ? '' : `<button class="gbtn${R.comp ? ' gold' : ''}" data-g="${done ? 'finish' : 'next'}">${done ? (R.comp ? '대회 결과' : '라운드 결과') : `${R.hole + 2}번 홀로`}</button>`}<button class="gbtn ghost" data-g="home">투어 홈</button></div>
      <p class="gnote${over ? ' warn' : ''}">${over ? `일요일 자정이 지나 대회가 끝났어요 · ${R.strokes.length}홀까지 미완료로 남아요` : R.comp ? (sunday(todayStr()) ? '주말 대회 · 오늘 자정까지' : '주말 대회 · 공 제한 없음') : `남은 공 ${ballsTxt()}`}</p></div>`;
    thumbs();
    sfx('chime', k); if (k === 'great') sfx('applause', 2.6); else if (k === 'par') sfx('applause', 1.3);
    host.save();
  }
  function nextHole() {
    const R = RD(); if (R.comp && compOver()) { home(); return overAsk(R); } // 주말이 지났으면 다음 홀은 없다: 투어 홈에서 미완료로 닫히고, 왜 그런지 알려 준다
    R.hole++; R.cur = 0; R.putts = 0; R.ball = teeBall(hole()); R.aim = 0; R.trail = null; R.last = null; R.prev = null; R.target = null; R.clubSel = null; host.save(); play();
  }
  const scoreHTML = st => { const cell = (a, b) => LINKS.holes.slice(a, b).map((h, i) => { const s = st[a + i], d = s - h.par; return `<td class="${d < 0 ? 'bd' : d > 0 ? 'bg' : ''}">${s ?? ''}</td>`; }).join(''), tb = (a, b) => `<table><tr><th>홀</th>${LINKS.holes.slice(a, b).map((_, i) => `<th>${a + i + 1}</th>`).join('')}</tr><tr><th>파</th>${LINKS.holes.slice(a, b).map(h => `<td>${h.par}</td>`).join('')}</tr><tr><th>타</th>${cell(a, b)}</tr></table>`; return `<div class="gsc">${tb(0, 9)}${tb(9, 18)}</div>`; };
  const tipHTML = tip => `<section class="gcard caddie"><small>캐디</small><p>${tip.t}</p>${tip.ex.length ? `<div class="gex">${tip.ex.map(id => `<span>${SC.EX[id].name}</span>`).join('')}</div><button class="gbtn" data-g="workout">운동하러 가기</button>` : ''}</section>`;
  function finish() {
    if (cmp) { compFinish(G, todayStr()); host.save(); return compResult(true); } // 대회는 주간 기록으로
    const R = G.round, total = R.strokes.reduce((s, x) => s + x, 0), par = parOf(LINKS), tip = caddie(R.stats, me(R).stats);
    G.rounds = (G.rounds || []).concat([{ date: todayStr(), course: 'links', g: rg(R), holes: R.strokes.length, total, par, strokes: R.strokes, mull: R.mull || 0 }]).slice(-50);
    G.round = null; host.save(); killStage(); sfx('ambient', false); sfx('chime', total - par <= 0 ? 'great' : 'par');
    $('#golf').innerHTML = `<div class="gin"><div class="gbar"><button class="gx" data-g="home">투어</button><b>라운드 결과</b><span class="gballs">공 <b>${ballsTxt()}</b></span></div>
      <div class="center"><h1 class="gres">${total}타</h1><p class="gdim">${LINKS.name} 18홀 · 파 ${par} (${fmtPar(total - par)})${best() === total ? ' · 베스트!' : ''}${R.mull ? ` · 멀리건 ${R.mull}번` : ''}</p></div>
      ${scoreHTML(R.strokes)}${tipHTML(tip)}
      <button class="gbtn ghost" data-g="home">투어 홈</button></div>`;
  }

  /* ---------- 주말 대회 (V6 3.5) ---------- */
  function compBegin() {
    const R = compStart(G, todayStr(), { stats: G.stats, clubs: G.clubs, gender: gender() }); if (!R) return home(true);
    cmp = true; host.save(); play();
  }
  function compResume() {
    const was = G.comp && !G.comp.done ? G.comp.round : null;
    sync(); const c = G.comp; if (!c || c.done || !c.round) { home(true); if (was && !G.comp) overAsk(was); return; } // 투어 홈을 열어 둔 채 주말이 지났으면 미완료로 닫혔다고 알려 준다
    cmp = true; const R = c.round; settlePend(R);
    if (holeDone(R)) return R.strokes.length >= LINKS.holes.length ? finish() : nextHole();
    play();
  }
  // 대회 결과: 타수와 주간 운동 점수를 '지난주의 나'와 나란히. 순위표의 줄은 나중에 친구 기록이 들어갈 자리
  // wid를 주면 그 주의 결과(지난 기록 다시 보기). 주가 끝나기 전에는 운동 점수가 뒤져 있어도 진 것으로 치지 않는다(일요일 밤에 확정)
  function compResult(fresh, wid) {
    leave();
    const t = todayStr(), id = wid || (G.comp && G.comp.done ? G.comp.week : weekId(t)), v = compVs(G, id, t), w = v.cur, last = v.last, ls = weekState(last);
    if (weekState(w) !== 'done') return home();
    if (!v.live && !(G.seen >= id)) { G.seen = id; host.save(); } // 최종 결과를 봤다 (투어 홈의 알림 줄을 내림)
    const R = G.comp && G.comp.week === id ? G.comp.round : null, old = R ? null : (G.rounds || []).slice().reverse().find(x => x.comp && (x.wk === id || (!x.wk && weekId(x.date) === id)));
    const had = !!last && (last.xp > 0 || ls !== 'none'), ds = v.dScore, dx = had ? v.dXp : null, wait = v.live && dx != null && dx <= 0; // wait = 운동 점수 승부는 아직
    const pn = v.live ? '지난주' : '그 전 주', cn = v.live ? '이번 주' : id === weekId(SC.shift(weekOf(t), -7)) ? '지난주' : '그 주';
    const rows = board([{ name: `${cn}의 나`, me: 1, score: w.score, xp: pts(w) }].concat(had ? [{ name: `${pn}의 나`, score: ls === 'done' ? last.score : null, xp: pts(last), dnf: ls === 'dnf' }] : []));
    const win = (ds != null && ds < 0) + (!wait && dx != null && dx > 0), lose = (ds != null && ds > 0) + (!wait && dx != null && dx < 0);
    const say = !had ? (v.live ? '첫 기록이에요. 다음 주에 이 기록과 겨뤄요' : '첫 기록이에요')
      : wait ? (ds == null ? `운동 점수로 ${pn}의 나와 겨뤄요` : ds < 0 ? `타수는 ${pn}의 나를 이겼어요` : ds > 0 ? `타수는 ${pn}의 내가 이겼어요` : `타수는 ${pn}의 나와 비겼어요`)
      : win && !lose ? `${pn}의 나를 이겼어요` : win && lose ? `1승 1패 · ${ds < 0 ? '타수는 이기고 운동은 졌어요' : '운동은 이기고 타수는 졌어요'}` : lose ? `이번엔 ${pn}의 내가 이겼어요` : `${pn}의 나와 비겼어요`;
    const more = wait ? (dx < 0 ? `운동 점수는 일요일 밤까지 · ${-dx}점 더 하면 지난주만큼` : '운동 점수는 일요일 밤까지 · 지금은 지난주와 같아요') : '';
    const rk = n => n && rows.length > 1 ? `<i class="${n === 1 ? 'r1' : ''}">${n}위</i>` : ''; // 겨룰 상대가 있을 때만 순위
    $('#golf').innerHTML = `<div class="gin gcres"><div class="gbar"><button class="gx" data-g="home">투어</button><b>주말 대회 결과</b><span class="gballs gold"><b>${wkLabel(id)}</b></span></div>
      <div class="center"><small class="gk gold">주말 대회${v.live ? '' : ' · 최종'}</small><h1 class="gres">${w.score}타</h1><p class="gdim">${LINKS.name} 18홀 · 파 ${w.par} (${fmtPar(w.score - w.par)})</p><p class="gsay${win && !lose ? ' win' : ''}">${say}</p>${more ? `<p class="gmore">${more}</p>` : ''}</div>
      <div class="gvs"><div><small>타수</small><b>${w.score}타</b><span>${ls === 'done' ? `${pn} ${last.score}타` : ls === 'dnf' ? `${pn} 미완료` : `${pn} 기록 없음`}</span>${delta(ds, '타', false)}</div>
        <div><small>주간 운동 점수</small><b>${pts(w)}점</b><span>${had ? `${pn} ${pts(last)}점` : `${pn} 기록 없음`}</span>${wait ? `<em>${dx < 0 ? `${-dx}점 남음` : '같음'} · 일요일 밤까지</em>` : delta(dx, '점', true)}</div></div>
      <section class="gcard"><small>순위</small><div class="grank"><div class="h"><span></span><span>타수</span><span>운동 점수</span></div>
        ${rows.map(r => `<div class="${r.me ? 'me' : ''}"><span>${r.name}</span><b>${rk(r.rs)}${r.score != null ? r.score + '타' : r.dnf ? '미완료' : '–'}</b><b>${wait ? '' : rk(r.rx)}${r.xp}점</b></div>`).join('')}</div>
        <p class="gnote">${cn} 운동 ${w.days}일 · ${w.min}분${w.vmin ? ` · 카메라 인정 ${w.vmin}분` : ''}</p></section>
      ${R ? scoreHTML(R.strokes) + tipHTML(caddie(R.stats, me(R).stats)) : old && old.strokes ? scoreHTML(old.strokes) : ''}
      <button class="gbtn ghost" data-g="home">투어 홈</button></div>`;
    $('#golf').scrollTop = 0;
    if (fresh) { sfx('chime', win && !lose ? 'great' : 'par'); sfx('applause', win && !lose ? 2.6 : 1.3); }
  }

  function onClick(e) {
    const t = e.target.closest('[data-g]'); if (!t) return;
    const a = t.dataset.g;
    if (a === 'dno') { if (t.classList.contains('gdlg') && e.target !== t) return; return closeDlg(); } // 창 바깥이나 '취소'
    if (a === 'dyes') { const fn = dlg; closeDlg(); return fn && fn(); }
    if (a === 'close') return close();
    if (a === 'home') return home();
    if (a === 'pick') return pick();
    if (a === 'gender') return setGender(t.dataset.v);
    if (a === 'up') return askUp(t.dataset.k);
    if (a === 'cstart') return ask({ t: '주말 대회', b: '18홀 · 한 주에 한 번<br>공 제한 없음 · 멀리건 없음', n: `지금 능력치로 끝까지 쳐요 · 예상 ${expStrokes(levelOf(G.stats), G.clubs)}타`, yes: '시작', no: '다음에', gold: true }, compBegin);
    if (a === 'cresume') return compResume();
    if (a === 'cresult') return compResult(false);
    if (a === 'cpast') return compResult(false, +t.dataset.w);
    if (a === 'test') { G.test = !G.test; host.save(); return home(true); }
    if (a === 'sfx') { // 효과음 켜기/끄기 (투어 홈 스위치, 홀 화면 스피커 버튼)
      G.sfx = G.sfx === false; host.save(); sfx('set', G.sfx);
      if (G.sfx) { sfx('unlock'); sfx('tick'); if (ui) sfx('ambient', true); }
      if (t.classList.contains('sw')) t.setAttribute('aria-checked', G.sfx); else { t.innerHTML = SPK(G.sfx); t.setAttribute('aria-label', '효과음 ' + (G.sfx ? '끄기' : '켜기')); }
      return;
    }
    if (a === 'stage') { if (ui && ui.phase === 'flight' && stage) stage.fast(); return; }
    if (a === 'workout') { close(); return host.toWorkout(); }
    if (a === 'new') { if (G.round && !confirm('진행 중인 라운드를 그만두고 새로 시작할까요?')) return; cmp = false; G.round = newRound('links', todayStr(), gender()); host.save(); return play(); }
    if (a === 'resume') { cmp = false; const r = G.round; if (!r) return home(); settlePend(r); if (holeDone(r)) return r.strokes.length >= LINKS.holes.length ? finish() : nextHole(); return play(); }
    if (a === 'next') return nextHole();
    if (a === 'finish') return finish();
    if (a === 'tapin') return tapIn();
    if (a === 'swing') return tapSwing();
    if (a === 'mull') { if (ui && ui.phase === 'flight') return; return mulligan(); }
    if (a === 'club' && ui && ui.phase === 'ready') { RD().clubSel = t.dataset.k; host.save(); return play(); }
    if ((a === 'aimL' || a === 'aimR') && ui && ui.phase === 'ready') {
      const R = RD(); R.aim = clamp(Math.round(((R.aim || 0) + (a === 'aimL' ? -1 : 1) * (ui.c.id === 'putter' ? 0.5 : 2)) * 10) / 10, -40, 40);
      $('#gAim').textContent = aimTxt(R.aim);
      const h = ui.h, b = R.ball, d = R.target ? Math.hypot(R.target.x - b.x, R.target.y - b.y) : Math.hypot(h.dx - b.x, h.len - b.y), base = Math.atan2(h.dx - b.x, h.len - b.y) + R.aim * Math.PI / 180, ln = $('#gAimLine');
      if (ln) { ln.setAttribute('x2', (b.x + Math.sin(base) * d).toFixed(1)); ln.setAttribute('y2', (-(b.y + Math.cos(base) * d)).toFixed(1)); }
    }
  }
  // 스페이스 키로도 스윙 (PC에서 시험용). 확인 창이 열려 있으면 Esc로 닫고, Tab은 창 안의 버튼끼리만 돈다
  document.addEventListener('keydown', e => {
    const el = $('#golf'); if (!el || el.hidden) return;
    if (dlg) {
      if (e.key === 'Escape') return closeDlg();
      if (e.key === 'Tab') { const f = [...document.querySelectorAll('#golf .gdlg button')]; if (!f.length) return; e.preventDefault(); f[(f.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
      return; // 창 뒤의 스윙은 막는다 (창 안 버튼의 Enter·Space는 그대로 눌림)
    }
    if (e.key === ' ' && ui) { e.preventDefault(); tapSwing(); }
  });

  function attach(h) { host = h; }
  return Object.assign(api, { attach, open, close, award, reward, summary, sync });
})();

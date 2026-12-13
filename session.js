// 바로 추천 엔진: 운동 시간만 고르면 이력·주간 체크·체감 난이도·자세 점수를 보고 루틴을 짠다.
// 루틴의 각 스텝 = { id, sets, sec(세트당 한쪽 유지 시간) }
// 난이도(level: easy·normal·hard)는 운동 선택은 바꾸지 않고 시간 배분만 바꾼다:
//   세트 사이 휴식(LEVELS[lv].rest)과 유지 시간 배율(exAt(id, lv).hold). 템포·변형·문구는 data.js의 exAt(id, lv).
//   전체 시간은 어느 난이도든 고른 시간 ±3%. level을 주지 않으면 'easy' = 난이도가 생기기 전과 같은 결과.
(() => {
  const SC = window.SC;
  const { EX, GOALS, POS, STEPS, LEVELS, lvKey, exAt } = SC;
  const T = { PREP: 5, SWITCH: 5, RATE: 8 }; // 준비 · 좌우 전환 · 체감 고르기(초). 세트 사이 휴식은 난이도별(LEVELS[lv].rest)
  // 운동 목적의 기본 비중: 전방경사 교정이 1순위
  const TARGET = { pelvis: 0.4, mobility: 0.35, strength: 0.25 };
  // 나이에 맞춘 추천 비중. 30대 이후 근육량이 10년마다 줄고(근감소) 회전 가동성도 떨어지므로
  // 40대부터 하체·코어를, 60대부터 유연성·근력을 더 높인다. 골반 정렬은 계속 핵심 목적으로 둔다.
  const TARGETS = [
    { min: 0, t: TARGET, why: '전방경사 교정이 1순위인 기본 비중이에요.' },
    { min: 40, t: { pelvis: 0.35, mobility: 0.35, strength: 0.3 }, why: '40대부터는 근육량이 해마다 줄어 하체·코어 비중을 높였어요. 회전 가동성도 함께 지켜요.' },
    { min: 60, t: { pelvis: 0.3, mobility: 0.35, strength: 0.35 }, why: '60대부터는 근력과 균형이 낙상·스윙 속도에 가장 중요해 하체·코어를 더 높였어요.' }
  ];
  function targetFor(birth, year) {
    const age = birth && year ? year - birth : null;
    const b = age == null || age < 0 ? TARGETS[0] : TARGETS.filter(x => age >= x.min).slice(-1)[0];
    return { age, t: b.t, why: b.why };
  }
  const EVB = { A: 0.3, B: 0.15, C: 0 }; // 근거가 강한 운동을 조금 더 자주
  const DAY = 864e5;

  function rng(seed) {
    let h = 2166136261;
    for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  }
  const days = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / DAY);
  const shift = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };

  /* ---------- 시간 계산 ---------- */
  const restOf = lv => LEVELS[lvKey(lv)].rest; // 세트 사이 휴식: 이지 15 · 보통 10 · 하드 8초
  function stepCost(h, lv) {
    const ex = EX[h.id], f = ex.sides ? 2 : 1;
    return T.PREP + T.RATE + h.sets * (h.sec * f + (ex.sides ? T.SWITCH : 0)) + (h.sets - 1) * restOf(lv);
  }
  const workSec = h => h.sets * h.sec * (EX[h.id].sides ? 2 : 1);
  // 유지 시간 = 기본 시간 × 체감 배율 (힘들면 짧게, 쉬우면 길게) × 난이도 배율 (보통 1.15, 하드 1.3, 운동별로 다를 수 있음)
  const holdSec = (id, lv, prog = 1) => Math.max(15, Math.min(75, Math.round(EX[id].sec * prog * exAt(id, lv).hold / 5) * 5));
  // 세트 수로 시간 예산을 채운다
  function fit(id, budget, prog = 1, lv) {
    const ex = EX[id], f = ex.sides ? 2 : 1, sw = ex.sides ? T.SWITCH : 0, rest = restOf(lv);
    const sec = holdSec(id, lv, prog);
    const free = budget - T.PREP - T.RATE;
    const sets = Math.max(1, Math.min(5, Math.round((free + rest) / (sec * f + sw + rest))));
    return { id, sets, sec };
  }
  const totalOf = (steps, lv) => steps.reduce((s, h) => s + stepCost(h, lv), 0);
  // 운동 밀도 = 실제로 움직이는 시간 ÷ 전체 시간 (나머지는 준비·좌우 전환·세트 사이 휴식·체감 고르기)
  const density = (steps, lv) => steps.reduce((s, h) => s + workSec(h), 0) / totalOf(steps, lv);
  // 전체 시간이 목표에 가까워지도록 세트를 하나씩 더하거나 뺀다 (세트가 적은 운동부터)
  function balance(steps, target, lv) {
    const rest = restOf(lv);
    const setCost = h => { const ex = EX[h.id]; return h.sec * (ex.sides ? 2 : 1) + (ex.sides ? T.SWITCH : 0) + rest; };
    for (let k = 0; k < 80; k++) {
      const diff = target - totalOf(steps, lv);
      let best = null, bestErr = Math.abs(diff);
      steps.forEach((h, i) => {
        const c = setCost(h);
        if (h.sets < 5) { const e = Math.abs(diff - c) + h.sets * 2; if (e < bestErr) { best = [i, 1]; bestErr = e; } }
        if (h.sets > 1) { const e = Math.abs(diff + c) + (5 - h.sets) * 2; if (e < bestErr) { best = [i, -1]; bestErr = e; } }
      });
      if (!best) break;
      steps[best[0]].sets += best[1];
    }
    return tune(steps, target, lv);
  }
  // 남는 차이는 유지 시간을 5초씩 조정해 ±3% 안으로 메운다
  function tune(steps, target, lv) {
    const total = () => totalOf(steps, lv);
    // 먼저 배율 목표 ±10초 안에서
    const want = steps.map(h => h.sec);
    for (let k = 0; k < 40; k++) {
      const diff = target - total();
      if (Math.abs(diff) <= target * 0.03) break;
      let best = -1, bestErr = Math.abs(diff);
      steps.forEach((h, i) => {
        const s2 = h.sec + Math.sign(diff) * 5;
        if (s2 < 15 || s2 > 75 || Math.abs(s2 - want[i]) > 10) return;
        const d = h.sets * (EX[h.id].sides ? 2 : 1) * 5, e = Math.abs(Math.abs(diff) - d);
        if (e < bestErr) { best = i; bestErr = e; }
      });
      if (best < 0) break;
      steps[best].sec += Math.sign(diff) * 5;
    }
    // 그래도 ±3%를 벗어나면(체감 배율·난이도 배율이 커서 한 세트가 예산보다 길 때) 배율 범위를 넘어 5초씩 더 조정한다.
    // 줄일 때는 가장 긴 운동부터, 늘릴 때는 가장 짧은 운동부터 고르게. 위 단계에서 이미 맞으면 아무것도 하지 않는다.
    // 5초 조정으로도 안 되면(모두 75초에 닿았는데 모자랄 때 등) 세트를 하나 더하거나 빼고 다시 5초씩 맞춘다.
    for (let k = 0, jump = 0; k < 200; k++) {
      const diff = target - total(), dir = Math.sign(diff);
      if (Math.abs(diff) <= target * 0.03) break;
      let best = -1;
      steps.forEach((h, i) => {
        const s2 = h.sec + dir * 5, d = h.sets * (EX[h.id].sides ? 2 : 1) * 5;
        if (s2 < 15 || s2 > 75 || d >= 2 * Math.abs(diff)) return; // 오차가 줄어드는 조정만
        if (best < 0 || (h.sec - steps[best].sec) * dir < 0) best = i;
      });
      if (best >= 0) { steps[best].sec += dir * 5; continue; }
      if (jump++ >= 6) break;
      const c = steps.map((h, i) => [i, h.sets]).filter(x => (dir > 0 ? x[1] < 5 : x[1] > 1)).sort((a, b) => (a[1] - b[1]) * dir)[0];
      if (!c) break;
      steps[c[0]].sets += dir;
    }
    return steps;
  }
  // 난이도가 높을수록 밀도가 낮아지지 않게 한다. 짧은 루틴에서 세트 수가 어긋나 아래 난이도보다 밀도가 낮게 나오면
  // 한 운동의 세트를 하나 줄이고 그만큼 세트를 길게(휴식 하나가 사라짐) 바꿔 본 뒤, ±3%를 지키면서 밀도가 가장 높은 쪽을 고른다.
  // 그래도 아래 난이도보다 낮으면(모두 1세트라 줄일 휴식이 없고, 5초 조정으로는 ±3%를 넘는 짧은 루틴) 아래 난이도의 배분(below)을 그대로 쓴다:
  // 휴식만 짧아지므로 밀도가 같거나 높다. 그 결과가 ±3% 안이고 지금 것보다 밀도가 높을 때만.
  function densify(steps, target, lv, floor, below) {
    steps = densify0(steps, target, lv, floor);
    if (below && density(steps, lv) < floor - 1e-9) {
      const c = tune(below.map(x => ({ ...x })), target, lv);
      if (Math.abs(target - totalOf(c, lv)) <= target * 0.03 && density(c, lv) > density(steps, lv) + 1e-9) steps = densify0(c, target, lv, floor);
    }
    return steps;
  }
  function densify0(steps, target, lv, floor) {
    for (let k = 0; k < 6 && density(steps, lv) <= floor + 1e-9; k++) {
      let best = null, bd = density(steps, lv);
      steps.forEach((h, i) => {
        if (h.sets < 2) return;
        const c = steps.map(x => ({ ...x }));
        c[i].sec = Math.min(75, Math.ceil(h.sets * h.sec / (h.sets - 1) / 5) * 5); c[i].sets = h.sets - 1;
        tune(c, target, lv);
        const d = density(c, lv);
        if (Math.abs(target - totalOf(c, lv)) <= target * 0.03 && d > bd + 1e-9) { best = c; bd = d; }
      });
      // 합칠 세트가 없으면(모두 1세트 = 줄일 휴식이 없음) 허용 범위 안에서 5초 더 움직인다
      if (!best) steps.forEach((h, i) => {
        if (h.sec + 5 > 75) return;
        const c = steps.map(x => ({ ...x })); c[i].sec += 5;
        const d = density(c, lv);
        if (totalOf(c, lv) <= target * 1.03 && d > bd + 1e-9) { best = c; bd = d; }
      });
      if (!best) break;
      steps = best;
    }
    return steps;
  }

  /* ---------- 이력 요약 ---------- */
  // 한 번의 운동이 각 목적에 쓴 시간(초): 유지 시간 × 목적 기여 비율
  function goalSec(entry) {
    const G = { pelvis: 0, mobility: 0, strength: 0 };
    for (const h of entry.holes || []) {
      const ex = EX[h.id]; if (!ex || h.d >= 2) continue;
      const work = h.sec * h.sets * (ex.sides ? 2 : 1), tot = Object.values(ex.goals).reduce((a, b) => a + b, 0);
      for (const g in ex.goals) G[g] += work * ex.goals[g] / tot;
    }
    return G;
  }
  // 주간 체크 → 목적별 점수 (0~100)
  const CHECK = { wall: 'pelvis', rot: 'mobility', core: 'strength' };
  const LEVEL = { 1: 90, 2: 65, 3: 35 };
  function checkScores(c) {
    const o = {};
    if (!c) return o;
    for (const k in CHECK) if (c[k]) o[CHECK[k]] = LEVEL[c[k]];
    return o;
  }
  function alignIndex(c) {
    const v = Object.values(checkScores(c));
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  }

  /* ---------- 시간 배분 ---------- */
  // 운동마다 같은 시간을 주면 루틴이 유연성 쪽으로 쏠린다: 준비·마무리 동작이 유연성 위주이고, 골반 정렬이 주목적인 운동은 4가지뿐이라서.
  // 그래서 루틴의 목적별 시간 비중이 '목표 비중 × 오늘의 필요도'에 가까워지도록 운동별 시간 가중치를 정한다.
  // 가중치는 0.75~1.35배 안에서만 움직인다(한 운동이 지나치게 길거나 짧아지지 않게). 전체 시간은 뒤의 balance·tune이 그대로 ±3%로 맞춘다.
  const W_LO = 0.75, W_HI = 1.35;
  function weigh(ids, target, need) {
    const gs = Object.keys(GOALS), n = ids.length;
    const frac = ids.map(id => { const g = EX[id].goals, t = Object.values(g).reduce((a, b) => a + b, 0) || 1; return gs.map(k => (g[k] || 0) / t); });
    const mean = gs.reduce((s, k) => s + need[k], 0) / gs.length || 1;
    let want = gs.map(k => target[k] * Math.max(0.2, need[k] / mean));
    const ws = want.reduce((a, b) => a + b, 0) || 1; want = want.map(v => v / ws);
    let w = ids.map(() => 1);
    for (let it = 0; it < 40; it++) { // 모자란 목적에 기여하는 운동은 조금씩 늘리고 넘치는 쪽은 줄이기를 되풀이
      const tot = w.reduce((a, b) => a + b, 0), cur = gs.map((_, j) => w.reduce((s, x, i) => s + x * frac[i][j], 0) / tot);
      w = w.map((x, i) => Math.max(W_LO, Math.min(W_HI, x * Math.sqrt(gs.reduce((s, _, j) => s + frac[i][j] * want[j] / Math.max(0.02, cur[j]), 0)))));
      const t2 = w.reduce((a, b) => a + b, 0); w = w.map(x => x * n / t2);
    }
    return w;
  }

  /* ---------- 추천 ---------- */
  function recommend({ history = [], checks = [], prog = {}, minutes = 30, today, seed = '', target = TARGET, level }) {
    const lv = lvKey(level), n = STEPS[minutes] || 9, r = rng(today + '|' + minutes + '|' + seed);
    const reasons = [];
    const goals = Object.keys(GOALS);

    // 1) 목적별 필요도
    const last = {}, week = { pelvis: 0, mobility: 0, strength: 0 };
    for (const e of history) {
      const G = goalSec(e);
      for (const g of goals) {
        if (G[g] >= 60) last[g] = !last[g] || e.date > last[g] ? e.date : last[g];
        if (days(e.date, today) <= 6) week[g] += G[g];
      }
    }
    const wTot = week.pelvis + week.mobility + week.strength;
    const check = checks.filter(c => days(c.date, today) <= 28).slice(-1)[0];
    const score = checkScores(check);
    const need = {}, why = {};
    for (const g of goals) {
      const gap = last[g] ? days(last[g], today) : null;
      const share = wTot ? week[g] / wTot : null;
      need[g] = 1
        + (score[g] != null ? (100 - score[g]) / 100 : 0.3)
        + (gap == null ? (history.length ? 1.5 : 0) : Math.min(1.5, gap / 3))
        + (share != null ? 2 * (target[g] - share) : 0);
      why[g] = { gap, share, score: score[g] };
    }
    const order = goals.slice().sort((a, b) => need[b] - need[a]);

    // 2) 준비·마무리·본운동 칸 수
    const nw = n <= 3 ? 1 : n <= 9 ? 2 : 3, nc = n <= 3 ? 0 : n <= 9 ? 1 : 2, nm = n - nw - nc;
    const alloc = {}; let left = nm;
    const tot = goals.reduce((s, g) => s + Math.max(0.2, need[g]), 0);
    const raw = goals.map(g => [g, nm * Math.max(0.2, need[g]) / tot]);
    for (const [g, v] of raw) { alloc[g] = Math.floor(v); left -= alloc[g]; }
    for (const [g] of raw.sort((a, b) => (b[1] % 1) - (a[1] % 1))) { if (left <= 0) break; alloc[g]++; left--; }
    if (nm >= 3) for (const g of goals) if (!alloc[g]) { const top = order.find(x => alloc[x] > 1); if (top) { alloc[top]--; alloc[g] = 1; } }

    // 3) 운동별 점수: 목적 기여 + 오래 안 한 것 + 자세 연습 필요 − 지난번과 중복
    const lastDone = {}, lastForm = {}, lastRate = {};
    for (const e of history) for (const h of e.holes || []) {
      lastDone[h.id] = e.date;
      if (h.form != null) lastForm[h.id] = h.form;
      lastRate[h.id] = h.d;
    }
    const prev = history.length ? new Set(history[history.length - 1].holes.map(h => h.id)) : new Set();
    const used = [], ids = Object.keys(EX).filter(id => !EX[id].retired); // 교체된 운동은 기록에만 남김
    const pick = (cands, k, g) => {
      const out = [];
      for (let i = 0; i < k; i++) {
        const fresh = cands.filter(id => !out.includes(id) && !used.includes(id));
        const sc = fresh.map(id => {
          const ex = EX[id], seen = lastDone[id] ? days(lastDone[id], today) : 14;
          const gw = g ? (ex.goals[g] || 0) * (1 + (ex.goals[g] || 0) / Object.values(ex.goals).reduce((x, y) => x + y, 0)) : 1; // 그 목적 비중이 큰 운동 우선
          return [id, gw + Math.min(1, seen / 7) + (lastForm[id] != null && lastForm[id] < 70 ? 0.6 : 0) + (ex.ev ? EVB[ex.ev.lv] : 0) - (prev.has(id) ? 0.8 : 0) - (used.includes(id) ? 2.5 : 0) + r() * 0.01]; // 무작위로 섞지 않고 점수가 가장 높은 운동을 고름 (동점만 가름)
        }).sort((a, b) => b[1] - a[1]);
        if (!sc.length) { // 후보를 다 쓰면 같은 목적의 다른 운동, 그래도 없으면 반복
          const more = ids.filter(id => (g ? EX[id].goals[g] : 1) && !used.includes(id));
          const id = more.length ? more[Math.floor(r() * more.length)] : cands[Math.floor(r() * cands.length)];
          out.push(id); used.push(id); continue;
        }
        out.push(sc[0][0]); used.push(sc[0][0]);
      }
      return out;
    };
    const warm = pick(ids.filter(id => (EX[id].role || []).includes('warm')), nw, order[0]);
    const cool = pick(ids.filter(id => (EX[id].role || []).includes('cool')), nc, null);
    let main = [];
    for (const g of order) main = main.concat(pick(ids.filter(id => (EX[id].goals[g] || 0) >= 2 && !warm.includes(id) && !cool.includes(id)), alloc[g] || 0, g));
    // 자세 전환이 적게: 누워서 → 옆으로 → 엎드려 → 네발 → 무릎 → 앉아서 → 서서
    main.sort((a, b) => POS.indexOf(EX[a].pos) - POS.indexOf(EX[b].pos));
    for (let i = 1; i < main.length; i++) if (main[i] === main[i - 1]) { const j = main.findIndex((x, k) => k > i && x !== main[i]); if (j > 0) [main[i], main[j]] = [main[j], main[i]]; }

    // 4) 시간 맞추기 + 체감 난이도 반영
    const ordered = warm.concat(main, cool);
    const budget = minutes * 60 / ordered.length, wts = weigh(ordered, target, need);
    // 이지 → 보통 → 하드 순으로 짜면서 아래 난이도의 밀도를 넘도록 맞춘다 (이지는 난이도가 생기기 전과 같은 계산)
    let steps = null, floor = -1;
    for (const l of SC.LEVEL_KEYS) {
      const below = steps;
      steps = balance(ordered.map((id, i) => fit(id, budget * wts[i], prog[id] || 1, l)), minutes * 60, l);
      if (floor >= 0) steps = densify(steps, minutes * 60, l, floor, below);
      if (l === lv) break;
      floor = density(steps, l);
    }
    const est = totalOf(steps, lv);
    // 제목('○○ 중심')은 이 루틴에서 실제로 시간이 가장 많이 가는 목적 (기록 탭의 '○○ 중심'과 같은 기준).
    // 오늘 가장 보강이 필요한 목적(top)과 다를 수 있다: 그 까닭은 아래 '이유'가 말해 준다
    const spent = goalSec({ holes: steps }), focus = goals.slice().sort((a, b) => spent[b] - spent[a])[0];

    // 5) 이유
    const G = GOALS;
    if (!history.length) reasons.push('첫 운동이라 골반 정렬·유연성·하체·코어를 고르게 섞었어요.');
    else {
      const top = order[0], w = why[top];
      if (w.score != null && w.score < 70) reasons.push(`지난 주간 체크에서 ${G[top]} 점수가 ${w.score}점이라 비중을 높였어요.`);
      if (w.gap == null) reasons.push(`최근 ${G[top]} 운동량이 거의 없어요.`);
      else if (w.gap >= 2) reasons.push(`${G[top]} 운동을 ${w.gap}일째 안 했어요.`);
      if (w.share != null && w.share < target[top] - 0.08) reasons.push(`이번 주 ${G[top]} 비중이 ${Math.round(w.share * 100)}%로 목표(${Math.round(target[top] * 100)}%)보다 낮아요.`);
      if (!reasons.length) reasons.push(`목표 비중에 맞춰 ${G[focus]} 위주로 짰어요.`);
    }
    const adj = ordered.filter(id => prog[id] && Math.abs(prog[id] - 1) >= 0.08).slice(0, 2);
    for (const id of adj) reasons.push(`${exAt(id, lv).name}: 지난 체감이 '${prog[id] > 1 ? '쉬움' : '힘듦'}'이라 시간을 ${prog[id] > 1 ? '늘렸' : '줄였'}어요.`);
    const practice = ordered.filter(id => lastForm[id] != null && lastForm[id] < 70)[0];
    if (practice) reasons.push(`${exAt(practice, lv).name} 자세 점수가 ${lastForm[practice]}점이라 다시 연습해요.`);
    if (main.length > 2) reasons.push('자세 바꾸는 횟수가 적도록 누워서 → 서서 순서로 배치했어요.');
    if (lv !== 'easy') reasons.push(`${LEVELS[lv].name}: ${lv === 'hard' ? '템포를 더 늦추고 변형 동작을 넣었어요' : '템포를 늦추고 멈춤을 넣었어요'}. 세트 사이 휴식은 ${LEVELS[lv].rest}초.`);

    const mix = { pelvis: 0, mobility: 0, strength: 0 };
    for (const id of ordered) mix[EX[id].goal]++;
    // level 난이도 / rest 세트 사이 휴식(초) / work 실제로 움직이는 시간(초) — work ÷ est = 운동 밀도
    // focus 시간이 가장 많이 가는 목적(제목) / top 오늘 가장 보강이 필요한 목적
    return { min: minutes, level: lv, rest: restOf(lv), steps, est, work: steps.reduce((s, h) => s + workSec(h), 0), reasons, mix, focus, top: order[0], need };
  }

  // 체감 난이도 → 다음 번 유지 시간 배율
  function nextProg(p = 1, d, skip) {
    if (skip) return p;
    const m = { '-1': 1.1, '0': 1, '1': 0.9, '2': 0.8 }[d] ?? 1;
    return Math.round(Math.max(0.6, Math.min(1.6, p * m)) * 100) / 100;
  }

  /* ---------- 기록(저장 상태)의 모양: 만들기 · 옛 버전 옮기기 · 점검 ----------
   * 화면 없이 돌아가는 부분이라 여기에 둔다(tests/state.test.js). app.js는 읽고 쓰고 그리기만 한다.
   * 저장 상태 S = { v: 3, demo, voice, sound, cam, notified, min, level, plan, prog, history[], checks[], profile, golf?, draft? } */
  const { MINUTES, REGIONS } = SC;
  const LEGACY = { // v1 기록(코스 이름만 남아 있음)을 운동 목록으로
    pelvis: ['ppt', 'hipFlexor', 'bridge', 'deadbug', 'clamshell', 'birdDog', 'plank', 'catCow', 'child'],
    core: ['catCow', 'ppt', 'deadbug', 'birdDog', 'sidePlank', 'pallof', 'plank', 'bridge', 'child'],
    golf: ['catCow', 'openBook', 'hip9090', 'wgs', 'hinge', 'hipFlexor', 'address', 'wrist', 'child'],
    warmup: ['catCow', 'wgs', 'hinge', 'openBook', 'address', 'wrist'],
    quick: ['hipFlexor', 'deadbug', 'address']
  };
  function fresh() {
    return { v: 3, demo: false, voice: false, sound: true, cam: false, notified: '', min: 30, level: 'normal',
      plan: { days: [1, 3, 5], time: '07:30', min: 30, lead: 10, notify: false },
      prog: {}, history: [], checks: [], profile: { birth: null, gender: null } };
  }
  function loadOf(holes) {
    const L = {};
    for (const h of holes) {
      if (h.d >= 2) continue;
      const ex = EX[h.id]; if (!ex) continue;
      const work = h.sec * h.sets * (ex.sides ? 2 : 1);
      for (const r in ex.mus) L[r] = Math.round((L[r] || 0) + work * ex.mus[r] / 3);
    }
    return L;
  }
  // 그 운동의 계획된 운동 시간(초): 세트 × 시간 × (좌우면 2)
  const planSec = h => h.sec * h.sets * (EX[h.id] && EX[h.id].sides ? 2 : 1);
  // 카메라 인정 비율: 끝낸 운동들의 인정 시간 합 / 계획 시간 합 (0~1, 소수 둘째 자리)
  function camRate(holes) {
    let v = 0, p = 0;
    for (const h of holes) if (h.d < 2) { p += planSec(h); v += Math.min(planSec(h), h.v || 0); }
    return p ? Math.round(v / p * 100) / 100 : 0;
  }
  // 한 번의 운동 기록. lv 난이도(없는 옛 기록은 이지) / cam 카메라 모드로 시작했는가 / vr 카메라 인정 비율(카메라 모드가 아니면 0)
  // dur 실제로 운동이 흘러간 시간(초, 일시정지·화면 꺼짐 제외) / t 끝낸 시각(지급 중복을 막는 열쇠) / date 시작한 날
  function makeEntry(date, rec, res, dur, t, cam) {
    const holes = rec.steps.map((h, i) => ({ id: h.id, sets: h.sets, sec: h.sec, ...res[i] }));
    return { date, t: t || 0, min: rec.min, lv: lvKey(rec.level), cam: !!cam, vr: cam ? camRate(holes) : 0, dur: Math.round(dur), holes, load: loadOf(holes) };
  }
  // v1·v2 저장본 → v3
  function migrate(s) {
    if (s.v === 3) return s;
    const n = fresh();
    Object.assign(n, { voice: !!s.voice, sound: s.sound !== false, cam: !!s.cam, demo: !!s.demo });
    if (s.plan) Object.assign(n.plan, { days: s.plan.days, time: s.plan.time, min: s.plan.min, lead: s.plan.lead, notify: s.plan.notify });
    n.checks = (s.posture || []).map(p => ({ date: p.date, wall: p.v }));
    n.history = (s.history || []).map(h => {
      if (h.holes) return { date: h.date, t: h.t || 0, min: h.min, dur: h.dur || 0, holes: h.holes.map(x => ({ id: x.id, sets: x.sets, sec: x.sec, d: x.d, form: x.form ?? null, reps: x.reps ?? null })), load: h.load || {} };
      const ids = LEGACY[h.c] || LEGACY.pelvis; // v1
      const holes = ids.map((id, i) => ({ id, sets: 1, sec: EX[id].sec, d: h.s[i] ?? 0, form: null, reps: null }));
      return { date: h.date, t: 0, min: h.c === 'quick' ? 5 : 10, dur: 0, holes, load: loadOf(holes) };
    });
    for (const e of n.history) for (const h of e.holes) n.prog[h.id] = nextProg(n.prog[h.id], h.d);
    return n;
  }
  /* 점검: 저장본·백업 파일을 그대로 믿지 않는다. 숫자는 숫자, 날짜는 날짜 모양일 때만 받고 모양이 틀린 기록은 뺀다.
   * (손으로 고친 파일이나 다른 앱의 JSON이 들어와도 화면이 멈추지 않고, 글자가 태그로 읽히지 않게) */
  const DATE_RE = /^\d{4}-\d\d-\d\d$/, ID_RE = /^[A-Za-z][A-Za-z0-9]{0,23}$/;
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const isNum = (x, lo, hi) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
  const okDate = d => typeof d === 'string' && DATE_RE.test(d) && !Number.isNaN(Date.parse(d + 'T12:00:00'));
  const okGender = p => (p && (p.gender === 'm' || p.gender === 'f') ? p.gender : null); // 바로 투어 캐릭터·티 (남 m / 여 f)
  const okBirth = p => (p && Number.isInteger(p.birth) && p.birth >= 1930 && p.birth <= 2015 ? { birth: p.birth, gender: okGender(p) } : null); // 출생 연도 1930~2015
  const okLevel = l => (LEVELS[l] ? l : 'normal'); // 설정의 난이도: 없거나 모르는 값은 보통(기본)
  // 운동 하나의 결과: d 체감(-1 쉬움 · 0 적당 · 1 힘듦 · 2 못 끝냄) / form 자세 점수 / reps 반복 수 / v 카메라 인정 초 / skip 건너뜀
  function okRes(r) {
    if (!isObj(r)) return null;
    const o = { d: [-1, 0, 1, 2].includes(r.d) ? r.d : 0, form: isNum(r.form, 0, 100) ? r.form : null, reps: isNum(r.reps, 0, 9999) ? r.reps : null };
    if (r.v != null) o.v = isNum(r.v, 0, 36000) ? r.v : 0;
    if (r.skip) o.skip = true;
    return o;
  }
  function okHole(h) {
    if (!isObj(h) || typeof h.id !== 'string' || !ID_RE.test(h.id) || !isNum(h.sets, 1, 20) || !isNum(h.sec, 1, 900)) return null;
    return { id: h.id, sets: Math.round(h.sets), sec: Math.round(h.sec), ...okRes(h) };
  }
  function okEntry(e) {
    if (!isObj(e) || !okDate(e.date) || !isNum(e.min, 1, 60) || !Array.isArray(e.holes)) return null;
    const holes = e.holes.map(okHole);
    if (!holes.length || holes.some(h => !h)) return null;
    const o = { date: e.date, t: isNum(e.t, 0, 1e14) ? e.t : 0, min: e.min };
    if (LEVELS[e.lv]) o.lv = e.lv;
    if (e.cam != null) { o.cam = !!e.cam; o.vr = o.cam && isNum(e.vr, 0, 1) ? e.vr : 0; }
    o.dur = isNum(e.dur, 0, 86400) ? e.dur : 0; o.holes = holes;
    o.load = {};
    if (isObj(e.load)) { for (const r in e.load) if (REGIONS[r] && isNum(e.load[r], 0, 1e6)) o.load[r] = e.load[r]; } else o.load = loadOf(holes);
    if (e.partial) o.partial = true;
    return o;
  }
  function okCheck(c) {
    if (!isObj(c) || !okDate(c.date)) return null;
    const o = {}; let n = 0;
    for (const k in c) { if (k === 'date') o.date = c.date; else if (CHECK[k] && [1, 2, 3].includes(c[k])) { o[k] = c[k]; n++; } }
    return n ? o : null;
  }
  function okPlan(p) {
    const f = fresh().plan; if (!isObj(p)) return f;
    return { days: Array.isArray(p.days) ? [...new Set(p.days.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : f.days,
      time: typeof p.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(p.time) ? p.time : f.time,
      min: MINUTES.includes(p.min) ? p.min : f.min, lead: isNum(p.lead, 1, 180) ? Math.round(p.lead) : f.lead, notify: !!p.notify };
  }
  // 끊긴 운동의 임시 기록(S.draft): 운동 하나를 끝낼 때마다 적어 두었다가, 앱이 닫혀 버렸으면 다음에 열 때 '중간 종료' 기록으로 되살린다
  function okDraft(d) {
    if (!isObj(d) || !okDate(d.date) || !isNum(d.t0, 1, 1e14) || !isObj(d.r) || !MINUTES.includes(d.r.min) || !Array.isArray(d.r.steps) || !Array.isArray(d.res)) return null;
    const steps = d.r.steps.map(h => { const x = okHole(h); return x && EX[x.id] ? { id: x.id, sets: x.sets, sec: x.sec } : null; }), res = d.res.map(okRes);
    if (!steps.length || steps.some(x => !x) || !res.length || res.length > steps.length || res.some(x => !x)) return null;
    return { t0: d.t0, date: d.date, cam: !!d.cam, dur: isNum(d.dur, 0, 86400) ? Math.round(d.dur) : 0, r: { min: d.r.min, level: lvKey(d.r.level), steps }, res };
  }
  // 임시 기록 → 끝낸 운동까지의 '중간 종료' 기록. 날짜는 시작한 날, t는 시작 시각(같은 운동이 두 번 되살아나도 한 번만 지급되게)
  function draftEntry(d) {
    const n = d.res.length, e = makeEntry(d.date, { min: d.r.min, level: d.r.level, steps: d.r.steps.slice(0, n) }, d.res, d.dur, d.t0, d.cam);
    e.partial = true;
    return e;
  }
  // 저장본·백업 → 깨끗한 상태. 바로 기록이 아니거나 쓸 수 있는 운동 기록이 하나도 안 남으면 null.
  // cleanGolf = 바로 투어 상태 점검(Golf.clean). 돌려주는 값 { state, dropped: 모양이 틀려서 뺀 운동·체크 기록 수 }
  function readState(d, cleanGolf) {
    try {
      if (!isObj(d) || !(d.v >= 1 && d.v <= 3) || !Array.isArray(d.history)) return null;
      const m = migrate(d), s = fresh();
      const history = m.history.map(okEntry).filter(Boolean), raw = Array.isArray(m.checks) ? m.checks : [], checks = raw.map(okCheck).filter(Boolean);
      if (m.history.length && !history.length) return null;
      Object.assign(s, { demo: !!m.demo, voice: !!m.voice, sound: m.sound !== false, cam: !!m.cam, notified: typeof m.notified === 'string' && /^[\w:-]{0,40}$/.test(m.notified) ? m.notified : '',
        min: MINUTES.includes(m.min) ? m.min : s.min, level: okLevel(m.level), plan: okPlan(m.plan), history, checks, profile: okBirth(m.profile) || { birth: null, gender: okGender(m.profile) } });
      if (isObj(m.prog)) for (const id in m.prog) if (ID_RE.test(id) && isNum(m.prog[id], 0.1, 10)) s.prog[id] = Math.max(0.6, Math.min(1.6, m.prog[id]));
      const g = m.golf != null && cleanGolf ? cleanGolf(m.golf) : null; if (g) s.golf = g;
      const dr = okDraft(m.draft); if (dr) s.draft = dr;
      return { state: s, dropped: m.history.length - history.length + raw.length - checks.length };
    } catch (e) { return null; }
  }

  Object.assign(SC, { T, TARGET, TARGETS, targetFor, recommend, stepCost, fit, holdSec, restOf, goalSec, checkScores, alignIndex, nextProg, shift,
    fresh, loadOf, planSec, camRate, makeEntry, migrate, readState, draftEntry, okBirth, okGender, okLevel });
})();

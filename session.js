// 바로 추천 엔진: 운동 시간만 고르면 이력·주간 체크·체감 난이도·자세 점수를 보고 루틴을 짠다.
// 루틴의 각 스텝 = { id, sets, sec(세트당 한쪽 유지 시간), rest?(세트 사이 휴식: 그 난이도의 값과 다를 때만 적는다 — 단순 구성) }
// 화면 없이 셈할 수 있는 것은 이 파일에 함께 있다(app.js는 부르기만 한다): 쉬워지면 알리기 · 새 동작 규칙 · 화면의 문구 · 카메라 모드의 진행(gate) ·
//   소리로 세는 시간표 · 목소리 고르기 · 저장 상태의 모양(만들기 · 옛 버전 옮기기 · 점검) · 백업 알림 · 내 모습 확대
// 난이도(level: easy·normal·hard)는 운동 선택은 바꾸지 않고 시간 배분만 바꾼다:
//   세트 사이 휴식(LEVELS[lv].rest)과 유지 시간 배율(exAt(id, lv).hold). 템포·변형·문구는 data.js의 exAt(id, lv).
//   전체 시간은 어느 난이도든 고른 시간 ±3%. level을 주지 않으면 'easy' = 난이도가 생기기 전과 같은 결과.
(() => {
  const SC = window.SC;
  const { EX, GOALS, POS, STEPS, LEVELS, lvKey, exAt } = SC;
  // 준비 · 새 동작의 준비(그림과 설명을 보고 따라 할 시간: 한 번 해 본 동작 PREP_NEW, 한 번도 안 해 본 동작 PREP_FIRST) · 좌우 전환 · 체감 고르기(초).
  // 세트 사이 휴식은 난이도별(LEVELS[lv].rest)
  const T = { PREP: 5, PREP_NEW: 15, PREP_FIRST: 30, SWITCH: 5, RATE: 8 };
  // 운동 목적의 기본 비중: 전방경사 교정이 1순위
  const TARGET = { pelvis: 0.4, mobility: 0.35, strength: 0.25 };
  // 나이에 맞춘 추천 비중. 30대 이후 근육량이 10년마다 줄고(근감소) 회전 가동성도 떨어지므로
  // 40대부터 하체·코어를, 60대부터 유연성·근력을 더 높인다. 골반 정렬은 계속 핵심 목적으로 둔다.
  const TARGETS = [
    { min: 0, t: TARGET },
    { min: 40, t: { pelvis: 0.35, mobility: 0.35, strength: 0.3 } },
    { min: 60, t: { pelvis: 0.3, mobility: 0.35, strength: 0.35 } }
  ];
  function targetFor(birth, year) {
    const age = birth && year ? year - birth : null;
    const b = age == null || age < 0 ? TARGETS[0] : TARGETS.filter(x => age >= x.min).slice(-1)[0];
    return { age, t: b.t };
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
  // 운동 하나에 드는 시간(초). fresh = 새 동작(준비가 길다: 2 한 번도 안 해 본 동작 · 1(또는 true) 한 번 해 본 동작 · 0 아는 동작).
  // 추천 엔진은 언제나 fresh 없이 센다: 고른 시간 ±3%의 약속은 익히기 덤을 뺀 루틴에 대한 것이다
  // 세트 사이 휴식은 그 난이도의 값. 운동에 rest가 적혀 있으면 그 값(단순 구성의 버티기, 힘들다고 한 동작이 많을 때: 아래 '단순 모드')
  const prepSec = fresh => (fresh === 2 ? T.PREP_FIRST : fresh ? T.PREP_NEW : T.PREP);
  const restIn = (h, lv) => h.rest || restOf(lv);
  function stepCost(h, lv, fresh) {
    const ex = EX[h.id], f = ex.sides ? 2 : 1;
    return prepSec(fresh) + T.RATE + h.sets * (h.sec * f + (ex.sides ? T.SWITCH : 0)) + (h.sets - 1) * restIn(h, lv);
  }
  const workSec = h => h.sets * h.sec * (EX[h.id].sides ? 2 : 1);
  // 한 세트(한쪽)의 상한(초). 정적 스트레칭(템포 없이 가만히 늘리는 동작: 굴곡근 스트레치 · 손목 스트레치 · 차일드 포즈)은 60초까지다(v7.2):
  //   50대 이상의 권장이 한 번에 30~60초(ACSM, docs/PLAN.md). 전에는 다른 동작과 같은 75초까지여서 '쉬움'이 쌓이면(체감 배율 ×1.6) 65~75초가 됐다.
  //   체감 배율 · 난이도 배율 · 시간을 맞추는 5초 조정(tune · densify) · 단순 구성의 긴 세트(longest) 어디서도 이 값을 넘지 않는다. 그 밖의 동작은 75초 그대로
  //   (SEC_MAX.stretch를 75로 되돌리면 일반 구성은 v6.1과 똑같은 결과다: tests/session.test.js가 그렇게 확인한다. 앱은 이 값을 바꾸지 않는다.
  //    엔진은 단순 구성에서 '상한이 없었다면 어디서 멈췄을까'를 짜 볼 때만 잠깐 풀었다가 곧바로 되돌린다: simple 안의 lifted)
  const SEC_MAX = { stretch: 60, other: 75 };
  const isStretch = (id, lv) => !exAt(id, lv).tp && EX[id].goal !== 'strength';
  const maxSec = (id, lv) => (isStretch(id, lv) ? SEC_MAX.stretch : SEC_MAX.other);
  // 유지 시간 = 기본 시간 × 체감 배율 (힘들면 짧게, 쉬우면 길게) × 난이도 배율 (보통 1.15, 하드 1.3, 운동별로 다를 수 있음)
  const holdSec = (id, lv, prog = 1) => Math.max(15, Math.min(maxSec(id, lv), Math.round(EX[id].sec * prog * exAt(id, lv).hold / 5) * 5));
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
  // 남는 차이는 유지 시간을 5초씩 조정해 ±3% 안으로 메운다.
  // cap 한 운동의 세트 상한(일반 5, 단순은 6부터) / 한 세트는 75초까지(정적 스트레칭은 60초: maxSec), 단순 모드는 운동마다 더 낮은 상한(한 세트 h.hi, 세트 수 h.cap)을 둘 수 있다
  function tune(steps, target, lv, cap = 5) {
    const total = () => totalOf(steps, lv);
    // 먼저 배율 목표 ±10초 안에서
    const want = steps.map(h => h.sec);
    for (let k = 0; k < 40; k++) {
      const diff = target - total();
      if (Math.abs(diff) <= target * 0.03) break;
      let best = -1, bestErr = Math.abs(diff);
      steps.forEach((h, i) => {
        const s2 = h.sec + Math.sign(diff) * 5;
        if (s2 < 15 || s2 > (h.hi || maxSec(h.id, lv)) || Math.abs(s2 - want[i]) > 10) return;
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
        if (s2 < 15 || s2 > (h.hi || maxSec(h.id, lv)) || d >= 2 * Math.abs(diff)) return; // 오차가 줄어드는 조정만
        if (best < 0 || (h.sec - steps[best].sec) * dir < 0) best = i;
      });
      if (best >= 0) { steps[best].sec += dir * 5; continue; }
      if (jump++ >= 6) break;
      const c = steps.map((h, i) => [i, h.sets]).filter(x => (dir > 0 ? x[1] < (steps[x[0]].cap || cap) : x[1] > 1)).sort((a, b) => (a[1] - b[1]) * dir)[0];
      if (!c) break;
      steps[c[0]].sets += dir;
    }
    return steps;
  }
  // 난이도가 높을수록 밀도가 낮아지지 않게 한다. 짧은 루틴에서 세트 수가 어긋나 아래 난이도보다 밀도가 낮게 나오면
  // 한 운동의 세트를 하나 줄이고 그만큼 세트를 길게(휴식 하나가 사라짐) 바꿔 본 뒤, ±3%를 지키면서 밀도가 가장 높은 쪽을 고른다.
  // 그래도 아래 난이도보다 낮으면(모두 1세트라 줄일 휴식이 없고, 5초 조정으로는 ±3%를 넘는 짧은 루틴) 아래 난이도의 배분(below)을 그대로 쓴다:
  // 휴식만 짧아지므로 밀도가 같거나 높다. 그 결과가 ±3% 안이고 지금 것보다 밀도가 높을 때만.
  function densify(steps, target, lv, floor, below, cap = 5) {
    steps = densify0(steps, target, lv, floor, cap);
    if (below && density(steps, lv) < floor - 1e-9) {
      const c = tune(below.map(x => ({ ...x })), target, lv, cap);
      if (Math.abs(target - totalOf(c, lv)) <= target * 0.03 && density(c, lv) > density(steps, lv) + 1e-9) steps = densify0(c, target, lv, floor, cap);
    }
    return steps;
  }
  function densify0(steps, target, lv, floor, cap) {
    for (let k = 0; k < 6 && density(steps, lv) <= floor + 1e-9; k++) {
      let best = null, bd = density(steps, lv);
      steps.forEach((h, i) => {
        if (h.sets < 2) return;
        const c = steps.map(x => ({ ...x }));
        c[i].sec = Math.min(h.hi || maxSec(h.id, lv), Math.ceil(h.sets * h.sec / (h.sets - 1) / 5) * 5); c[i].sets = h.sets - 1;
        tune(c, target, lv, cap);
        const d = density(c, lv);
        if (Math.abs(target - totalOf(c, lv)) <= target * 0.03 && d > bd + 1e-9) { best = c; bd = d; }
      });
      // 합칠 세트가 없으면(모두 1세트 = 줄일 휴식이 없음) 허용 범위 안에서 5초 더 움직인다
      if (!best) steps.forEach((h, i) => {
        if (h.sec + 5 > (h.hi || maxSec(h.id, lv))) return;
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
      const ex = EX[h.id]; if (!ex || !ex.goals || h.d >= 2) continue; // 도감에 없는 id는 건너뛴다 ('constructor'처럼 물려받는 이름도)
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
  // 맞추고 싶은 목적별 시간 비중 = 목표 비중 × 필요도(평균 대비), 합이 1이 되게
  function wantOf(target, need) {
    const gs = Object.keys(GOALS), mean = gs.reduce((s, k) => s + need[k], 0) / gs.length || 1;
    const want = gs.map(k => target[k] * Math.max(0.2, need[k] / mean)), ws = want.reduce((a, b) => a + b, 0) || 1;
    return want.map(v => v / ws);
  }
  // 운동의 목적별 기여 비율 [골반 정렬, 유연성, 하체·코어] (합 1)
  const fracOf = id => { const g = EX[id].goals, t = Object.values(g).reduce((a, b) => a + b, 0) || 1; return Object.keys(GOALS).map(k => (g[k] || 0) / t); };
  function weigh(ids, target, need) {
    const gs = Object.keys(GOALS), n = ids.length;
    const frac = ids.map(fracOf), want = wantOf(target, need);
    let w = ids.map(() => 1);
    for (let it = 0; it < 40; it++) { // 모자란 목적에 기여하는 운동은 조금씩 늘리고 넘치는 쪽은 줄이기를 되풀이
      const tot = w.reduce((a, b) => a + b, 0), cur = gs.map((_, j) => w.reduce((s, x, i) => s + x * frac[i][j], 0) / tot);
      w = w.map((x, i) => Math.max(W_LO, Math.min(W_HI, x * Math.sqrt(gs.reduce((s, _, j) => s + frac[i][j] * want[j] / Math.max(0.02, cur[j]), 0)))));
      const t2 = w.reduce((a, b) => a + b, 0); w = w.map(x => x * n / t2);
    }
    return w;
  }

  // 목적 하나의 필요도: 주간 체크 점수가 낮을수록 + 마지막으로 한 지 오래될수록(3일에 +1, 최대 1.5) + 이번 주 비중이 목표에 못 미칠수록
  //   score 주간 체크 점수(없으면 중간값) / gap 마지막으로 한 지 며칠(null = 한 적 없음) / share 최근 7일 비중(null = 기록 없음) / any 운동 기록이 있는가
  const needOf = (score, gap, share, tgt, any) => 1
    + (score != null ? (100 - score) / 100 : 0.3)
    + (gap == null ? (any ? 1.5 : 0) : Math.min(1.5, gap / 3))
    + (share != null ? 2 * (tgt - share) : 0);
  // 시간 맞추기: 이지 → 보통 → 하드 순으로 짜면서 아래 난이도의 밀도를 넘도록 맞춘다 (이지는 난이도가 생기기 전과 같은 계산).
  // 돌려주는 값 { easy, normal, hard } (lv까지만). wts 운동별 시간 가중치(난이도마다 다르면 함수) / cap 한 운동의 세트 상한
  // fitOne 한 운동의 세트·시간을 정하는 방법 / mend 전체 시간을 맞추는 방법 (일반: 세트를 더하고 빼는 balance, 단순: 5초씩만 고치는 tune)
  function spread(ordered, wts, prog, minutes, lv, cap, fitOne = fit, mend = balance) {
    const budget = minutes * 60 / ordered.length, out = {};
    let steps = null, floor = -1;
    for (const l of SC.LEVEL_KEYS) {
      const below = steps, wl = typeof wts === 'function' ? wts(l) : wts;
      steps = mend(ordered.map((id, i) => fitOne(id, budget * wl[i], prog[id] || 1, l, cap)), minutes * 60, l, cap);
      if (floor >= 0) steps = densify(steps, minutes * 60, l, floor, below, cap);
      out[l] = steps;
      if (l === lv) break;
      floor = density(steps, l);
    }
    return out;
  }

  // 바로 투어에서 담은 동작은 이번 한 번만. 보상과 중간 종료가 루틴 길이로 구성을 구분하므로
  // 칸 수는 유지하고 정렬·시간 배분 전에 교체한다. 단순 구성의 주간 묶음 자체는 바꾸지 않는다.
  function withCaddie(ids, caddie, simpleMode) {
    if (!caddie || ids.includes(caddie)) return ids;
    // 단순에서는 가능하면 5·10·30분부터 꼭 넣는 동작을 남긴다. 5분은 두 칸이라 굴곡근 스트레치와 캐디 동작으로.
    const keep = simpleMode ? SIMPLE_KEEP.filter(([n]) => n <= ids.length).map(([, choices]) => ids.find(id => choices.includes(id))) : [];
    const free = ids.filter(id => !keep.includes(id)).reverse();
    const out = free.find(id => EX[id].goal === EX[caddie].goal) || free[0];
    return ids.map(id => id === out ? caddie : id);
  }

  /* ---------- 추천 ----------
   * mode 동작 구성: 'simple' 단순(기본 동작 몇 가지를 한 주 동안 반복, 아래 '단순 모드') / 그 밖의 값·없음은 일반 = 단순 모드가 생기기 전과 같은 결과.
   * (설정의 기본값은 단순이다: 앱은 언제나 S.mode를 넘긴다. 여기서 mode 없이 부르면 일반인 것은 옛 호출·시험이 그대로 돌게 하려는 것)
   * born 출생 연도 정보(단순 모드만 쓴다): 저장 상태의 profile({ birth, ch }) 또는 출생 연도 숫자. 주면 target 대신 '그 주 월요일의 나이'로 목표 비중을 정한다(bornAt)
   *   → 해가 바뀌어 나이대가 넘어가는 주에도, 주중에 출생 연도를 고쳐도 월~일 같은 루틴. 없으면 target 그대로 */
  function recommend({ history = [], checks = [], prog = {}, minutes = 30, today, seed = '', target = TARGET, level, mode, born, caddie }) {
    if (!SC.CADDIE.includes(caddie) || !SC.canRecommend(caddie)) caddie = null;
    if (mode === 'simple') return simple({ history, checks, prog, minutes, today, caddie, tgAt: born == null ? () => target : w => targetFor(bornAt(born, w), +w.slice(0, 4)).t, lv: lvKey(level) });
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
      need[g] = needOf(score[g], gap, share, target[g], history.length);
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
    const lastDone = {}, lastForm = {};
    for (const e of history) for (const h of e.holes || []) {
      lastDone[h.id] = e.date;
      if (h.form != null) lastForm[h.id] = h.form;
    }
    const prev = history.length ? new Set(history[history.length - 1].holes.map(h => h.id)) : new Set();
    const used = [], ids = Object.keys(EX).filter(id => !EX[id].retired);
    const pick = (cands, k, g) => {
      const out = [];
      for (let i = 0; i < k; i++) {
        const fresh = cands.filter(id => !used.includes(id)); // 고른 것은 모두 used에 들어 있다
        // 동점용 난수를 뽑은 뒤 준비물로 거른다. 밴드가 없던 기존 루틴까지 순서가 달라지지 않게.
        const sc = fresh.map(id => {
          const ex = EX[id], seen = lastDone[id] ? days(lastDone[id], today) : 14;
          const gw = g ? (ex.goals[g] || 0) * (1 + (ex.goals[g] || 0) / Object.values(ex.goals).reduce((x, y) => x + y, 0)) : 1; // 그 목적 비중이 큰 운동 우선
          return [id, gw + Math.min(1, seen / 7) + (lastForm[id] != null && lastForm[id] < 70 ? 0.6 : 0) + (ex.ev ? EVB[ex.ev.lv] : 0) - (prev.has(id) ? 0.8 : 0) + r() * 0.01]; // 무작위로 섞지 않고 점수가 가장 높은 운동을 고름 (동점만 가름)
        }).filter(([id]) => SC.canRecommend(id)).sort((a, b) => b[1] - a[1]);
        if (!sc.length) { // 후보를 다 쓰면 같은 목적의 다른 운동, 그래도 없으면 반복
          const more = ids.filter(id => SC.canRecommend(id) && (g ? EX[id].goals[g] : 1) && !used.includes(id));
          const pool = more.length ? more : cands.filter(SC.canRecommend);
          const id = pool[Math.floor(r() * pool.length)];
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
    if (caddie && !used.includes(caddie)) main = withCaddie(main, caddie, false);
    // 자세 전환이 적게: 누워서 → 옆으로 → 엎드려 → 네발 → 무릎 → 앉아서 → 서서
    main.sort((a, b) => POS.indexOf(EX[a].pos) - POS.indexOf(EX[b].pos));
    for (let i = 1; i < main.length; i++) if (main[i] === main[i - 1]) { const j = main.findIndex((x, k) => k > i && x !== main[i]); if (j > 0) [main[i], main[j]] = [main[j], main[i]]; }

    // 4) 시간 맞추기 + 체감 난이도 반영
    const ordered = warm.concat(main, cool);
    const steps = spread(ordered, weigh(ordered, target, need), prog, minutes, lv)[lv];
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
    return { min: minutes, level: lv, mode: 'full', rest: restOf(lv), steps, est, work: steps.reduce((s, h) => s + workSec(h), 0), reasons, mix, focus, top: order[0], need };
  }

  /* ---------- 단순 모드 ----------
   * 기본 동작 10가지(SC.SIMPLE)를 한 줄로 세워 둔다. 앞에서부터 2 · 3 · 5가지가 5 · 10 · 30분의 묶음이고 60분은 10가지를 모두 한다
   * (짧은 루틴의 동작은 긴 루틴에도 모두 들어 있다 → 5 · 10 · 30분을 바꿔 가며 해도 한 주에 익힐 동작은 5가지).
   * 이 줄은 운동한 주가 끝날 때마다 한 번, 그 주 일요일까지의 기록만 보고 고친다. 이번 주에 한 운동은 보지 않는다 → 월요일부터 일요일까지 같은 동작.
   *   나이에 맞춘 목표 비중도 '그 주 월요일의 나이'로 센다(tgAt): 지난 주들은 그때의 비중으로 고쳐 두고, 이번 주의 시간 배분은 이번 주 월요일의 비중으로 한다.
   *   그래서 해가 바뀌어 나이대가 넘어가는 주에도, 주중에 출생 연도를 고쳐도(고친 값은 정해 둔 월요일부터 쓴다: bornAt) 그 주의 동작·세트·시간은 그대로다.
   * 고치는 방법은 '자리 두 개 맞바꾸기'를 많아야 두 번, 그 가운데 앞의 세 자리(5·10분 묶음)를 건드리는 것은 한 번뿐
   *   → 주가 바뀔 때 5·10분은 한 가지, 30분은 두 가지까지만 바뀐다.
   * 빠지지 않는 뼈대(SC.SIMPLE_KEEP): 굴곡근 스트레치는 5분부터, 둔근 동작은 10분부터, 골반을 마는 드릴은 30분부터 늘 들어 있다.
   *   (뼈대가 없던 때에는 '같은 시간씩 했을 때의 비중'만 보고 고르다 보니 둘째 주부터 5·10분에서 굴곡근 스트레치와 브릿지가 빠지고 돌아오지 않았다)
   * 천천히 바꾼다: 운동을 쉰 주에는 바꾸지 않고(익히지 못한 동작을 새 동작으로 밀어내지 않는다), 바뀐 바로 다음 주에도 바꾸지 않는다(새 동작은 적어도 2주),
   *   조금 나아지는 정도로는 바꾸지 않는다(SWAP_MIN).
   * 무엇을 바꿀지는 일반 모드와 같은 필요에서 나온다: 목적별 필요도(주간 체크 점수 · 마지막으로 한 지 며칠 · 비중이 목표에 못 미친 만큼)로 정한
   *   '맞추고 싶은 시간 비중'(wantOf), 자세 점수가 낮아 다시 연습할 동작, 근거 등급, 오래 쉰 동작(같은 묶음으로 4주를 했으면 한 가지는 새로).
   * 목적 비중은 가짓수가 아니라 시간으로 맞춘다: 지난주의 필요도로 운동별 시간 가중치(weigh)를 정하고, 줄어든 가짓수만큼 세트를 늘린다.
   *   그래서 같은 주에는 세트·시간도 같다(체감을 고르거나 난이도·출생 연도를 바꾸지 않는 한).
   *   5분은 뼈대 두 가지(굴곡근 스트레치 + 둔근 동작)라 골반 정렬 쪽으로 기운다(약 50 · 20 · 30): 비중보다 교정의 기본 짝을 지키는 쪽을 골랐다.
   */
  const { SIMPLE, SIMPLE_N, SIMPLE_KEEP, SIMPLE_SETS } = SC;
  // 그 주(월요일 w)에 쓰던 출생 연도. b = 출생 연도 숫자 또는 profile { birth, ch }.
  //   ch = 출생 연도를 고친 자취 [{ until 이 월요일 전까지는, birth 이 값이었다 }] (오래된 것부터). 고친 값은 until부터 쓴다 (앱의 setBirth가 적는다)
  const bornAt = (b, w) => { if (!b || typeof b !== 'object') return b; const c = (Array.isArray(b.ch) ? b.ch : []).find(x => x && w < x.until); return c ? c.birth : b.birth; };
  // 출생 연도를 고친다(profile을 새로 만들어 돌려준다). today 오늘 / busy 이번 주에 이미 운동을 했는가:
  //   했으면 다음 주 월요일부터, 아직이면 이번 주 월요일부터 새 값을 쓴다. 어느 쪽이든 지난 주들은 그때의 값으로 남는다 → 단순 구성의 묶음이 한꺼번에 바뀌지 않는다
  //   같은 주에 여러 번 고치면 자취는 하나만 남는다(그 주 월요일에 쓰던 값). 자취는 6개까지
  function setBirth(profile, birth, today, busy) {
    const p = { ...profile, birth }, w0 = monOf(today), ch = (Array.isArray(profile.ch) ? profile.ch : []).slice(-6), last = ch[ch.length - 1];
    if (birth === (profile.birth ?? null)) return p;
    if (!last || last.until < w0) ch.push({ until: busy ? shift(w0, 7) : w0, birth: profile.birth ?? null });
    p.ch = ch.slice(-6);
    return p;
  }
  const GS = Object.keys(GOALS), CUT = Object.values(SIMPLE_N); // CUT = [2, 3, 5, 10]: 줄의 앞에서부터 그 수만큼이 5 · 10 · 30 · 60분의 묶음
  const FRAC = Object.fromEntries(SIMPLE.map(id => [id, fracOf(id)]));
  const monOf = d => shift(d, -((new Date(d + 'T12:00:00').getDay() + 6) % 7)); // 그 날이 든 주의 월요일
  const cutOf = min => (min <= 5 ? 0 : min <= 10 ? 1 : min > 30 ? 3 : 2);      // 그 길이의 루틴이 쓰는 묶음 (모르는 값은 30분)
  const roleOf = (id, r) => (EX[id].role || []).includes(r);
  const SWAP_MIN = 0.03;                 // 줄의 점수가 이만큼은 좋아져야 맞바꾼다
  const WEEKS = 4, REST = 3, STALE = 4;  // 동작을 바꿀지는 최근 4주의 비중으로 / 같은 줄로 3주를 지내면 / 4주 넘게 쉰 동작 하나를 들일 수 있다
  const PLUS = { ev: 0.3, form: 0.4, stale: 0.08 }; // 묶음에 넣어 두면 좋은 동작의 덤: 근거 등급(× EVB) · 자세 점수 70 미만(다시 연습) · 오래 쉰 동작
  // 묶음의 모양: 뼈대(SIMPLE_KEEP)가 들어 있고, 5분은 힘쓰는 동작 하나 + 풀거나 정렬하는 동작 하나, 10분은 세 목적이 하나씩, 30분부터는 준비·마무리로 쓸 동작이 따로 하나씩
  function shaped(L) {
    if (SIMPLE_KEEP.some(([n, ids]) => !L.slice(0, n).some(id => ids.includes(id)))) return false;
    if (L.slice(0, CUT[0]).filter(id => EX[id].goal === 'strength').length !== 1) return false;
    if (new Set(L.slice(0, CUT[1]).map(id => EX[id].goal)).size < GS.length) return false;
    const c = L.slice(0, CUT[2]), w = c.filter(id => roleOf(id, 'warm')), k = c.filter(id => roleOf(id, 'cool'));
    return w.length > 0 && k.length > 0 && new Set(w.concat(k)).size > 1;
  }
  // 줄의 점수(낮을수록 좋다): 묶음마다 '같은 시간씩 했을 때의 목적 비중'이 want에서 벗어난 만큼 − 넣어 두면 좋은 동작의 덤. 자주 하는 길이의 묶음일수록 무겁게(use)
  function cost(L, c) {
    let J = 0;
    CUT.forEach((n, q) => {
      let d = 0, b = 0, v = 0;
      GS.forEach((g, j) => { let s = 0; for (let i = 0; i < n; i++) s += FRAC[L[i]][j]; d += Math.abs(s / n - c.want[j]); });
      for (let i = 0; i < n; i++) { b += c.plus[L[i]]; v = Math.max(v, c.vary[L[i]] || 0); } // 오래 쉰 동작의 덤은 묶음에 하나만 (한 번에 한 가지만 새로)
      J += c.use[q] * (d - b / n - v);
    });
    return J;
  }
  function evolve(L, c) {
    let cur = cost(L, c), top = false;
    for (let k = 0; k < 2; k++) {
      let best = null;
      for (let i = 0; i < CUT[2]; i++) for (let j = i + 1; j < L.length; j++) {
        if ((top && i < CUT[1]) || CUT.every(n => (i < n) === (j < n))) continue; // 같은 묶음 안의 자리바꿈은 아무것도 바꾸지 않는다
        const M = L.slice(); M[i] = L[j]; M[j] = L[i];
        if (!shaped(M)) continue;
        const v = cost(M, c);
        if (v < cur - SWAP_MIN && (!best || v < best.v)) best = { M, v, i };
      }
      if (!best) break;
      L = best.M; cur = best.v; top = top || best.i < CUT[1];
    }
    return L;
  }
  // 이번 주의 줄과 필요도. 돌려주는 값 { L 이번 주의 줄, prev 지난주의 줄(지난주에 운동을 안 했으면 L과 같다), need · why 지난 일요일 기준 필요도,
  //   first 첫 주인가, did(id) 그 동작을 지난주에 했는가 }
  // tgAt(w) = 그 주(월요일 w)의 목표 비중. 지난 주는 그 주의 비중으로 고치고, 시간 배분에 쓸 필요도(need · why)는 이번 주의 비중으로 잰다
  function weekPlan(history, checks, tgAt, today) {
    const w0 = monOf(today), lastW = shift(w0, -7), target = tgAt(w0);
    const past = history.filter(e => e && e.date < w0).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const last = {}, form = {}, done = {}, zero = () => ({ pelvis: 0, mobility: 0, strength: 0 });
    // 그 주(월요일 w)의 일요일에 서서 본 필요도. G 그 주에 목적별로 쓴 시간(초) / tg 견줄 목표 비중
    const look = (w, G, any, tg) => {
      const sun = shift(w, 6), tot = GS.reduce((s, g) => s + G[g], 0), score = checkScores(checks.filter(c => c.date <= sun && days(c.date, sun) <= 28).slice(-1)[0]);
      const need = {}, why = {};
      for (const g of GS) {
        const gap = last[g] ? days(last[g], sun) : null, share = tot ? G[g] / tot : null;
        need[g] = needOf(score[g], gap, share, tg[g], any);
        why[g] = { gap, share, score: score[g] };
      }
      return { w, need, why };
    };
    let L = SIMPLE.slice(), prev = L, at = null, quiet = 0, moved = false; // quiet 줄이 그대로 지나간 주의 수 / moved 지난번에 줄이 바뀌었는가
    const wks = []; // 운동한 주들: [월요일, 목적별 시간]
    for (let i = 0; i < past.length;) {
      const w = monOf(past[i].date), end = shift(w, 7), G = zero(), use = CUT.map(() => 0), i0 = i;
      for (; i < past.length && (i === i0 || past[i].date < end); i++) {
        const e = past[i], g = goalSec(e);
        for (const k of GS) { G[k] += g[k]; if (g[k] >= 60) last[k] = e.date; }
        use[cutOf(e.min)]++;
        for (const h of e.holes || []) { if (h.form != null) form[h.id] = h.form; if (!(h.d >= 2)) done[h.id] = w; }
      }
      at = look(w, G, true, target); wks.push([w, G]);
      // 동작을 바꿀지는 최근 4주의 비중으로 본다(지난주 한 주만 보면 주마다 이리저리 바뀐다). 시간 가중치는 지난주 것(at)을 그대로 쓴다
      const G4 = zero(); for (const [x, g] of wks.slice(-WEEKS)) if (days(x, w) < WEEKS * 7) for (const k of GS) G4[k] += g[k];
      const plus = {}, w1 = monOf(past[0].date), idle = id => days(done[id] || w1, w);
      for (const id of SIMPLE) plus[id] = PLUS.ev * EVB[EX[id].ev.lv] + (form[id] != null && form[id] < 70 ? PLUS.form : 0);
      // 같은 줄로 REST주를 지냈으면 오래 쉰 동작(STALE주 넘게 안 한 것)이 하나 들어오는 쪽에 덤을 준다: 필요가 없어도 가끔 한 가지는 새로.
      // 더 오래 쉰 동작일수록 덤이 크다(두 배까지): 같은 두 동작만 번갈아 드나들지 않고 기본 동작을 고루 돌게
      const vary = {};
      if (quiet >= REST) for (const id of SIMPLE) if (idle(id) >= STALE * 7) vary[id] = PLUS.stale * Math.min(2, idle(id) / (STALE * 7));
      prev = L;
      // 줄이 바뀐 바로 다음 주에는 바꾸지 않는다: 새로 들어온 동작을 적어도 2주는 하게
      if (!moved) L = evolve(L, { want: wantOf(tgAt(w), look(w, G4, true, tgAt(w)).need), use: use.map(u => (0.1 + u / (i - i0)) / (1 + 0.1 * CUT.length)), plus, vary });
      moved = L !== prev; quiet = moved ? 0 : quiet + 1;
    }
    const now = at && at.w === lastW ? at : look(lastW, zero(), past.length > 0, target);
    return { L, prev: at && at.w === lastW ? prev : L, need: now.need, why: now.why, target, first: !past.length, did: id => done[id] === lastW };
  }
  // 순서: 준비 동작 하나(가장 낮은 자세의 것. 없으면 가장 낮은 자세의 유연성 동작으로 풀고 시작) → 그와 같은 자세의 동작들 → 나머지를 누워서 → … → 서서 → 마무리 동작.
  // 같은 자세끼리 붙어 있어 자세를 바꾸는 횟수가 가장 적다. 같은 자세 안에서는 준비 동작 · 유연성 동작이 먼저
  // 마무리 전용 동작이 없으면 준비·마무리 겸용 동작(벽 호흡)을 끝에 둔다
  function arrange(ids) {
    const rank = id => POS.indexOf(EX[id].pos) * 4 + (roleOf(id, 'warm') ? 0 : EX[id].goal === 'mobility' ? 1 : 2), byPos = (a, b) => rank(a) - rank(b);
    let cool = ids.filter(id => roleOf(id, 'cool') && !roleOf(id, 'warm'));
    if (!cool.length) cool = ids.filter(id => roleOf(id, 'cool') && ids.some(x => x !== id && roleOf(x, 'warm'))).slice(0, 1);
    const main = ids.filter(id => !cool.includes(id)).sort(byPos), w = main.find(id => roleOf(id, 'warm')) || main.find(id => EX[id].goal === 'mobility');
    const same = w ? main.filter(id => id !== w && EX[id].pos === EX[w].pos) : [];
    return (w ? [w] : []).concat(same, main.filter(id => id !== w && !same.includes(id)), cool.sort(byPos));
  }
  /* 가짓수가 적어 한 동작에 긴 시간이 간다(30분 5가지 · 60분 10가지면 한 동작에 6분). 그 시간을 이렇게 채운다 (LONG의 순서):
   *  ① 세트는 동작별 상한까지(setCap: 스트레칭 3 · 버티기와 몸 푸는 드릴 4 · 좌우 동작 4 · 하드의 변형 동작 4 · 그 밖에는 6),
   *     한 세트는 그 난이도의 기본 시간(holdSec: 체감 배율 포함)에서 길어져도 반복 동작은 1.5배, 버티기·스트레칭은 +10초까지
   *     (버티기는 시간이 곧 강도다. '힘듦'으로 줄인 시간이 다시 늘어나지 않게 기본 시간에 묶는다)
   *     힘으로 버티는 동작(벽 앉기)은 세트 사이에 버티는 시간의 절반 이상을 쉰다(restFor)
   *     상한에 걸려 제 몫을 못 채우는 동작의 시간은 여유가 있는 동작들이 제 몫에 비례해 나눠 갖는다(simple 안의 share). 그것이 이 구성의 뜻이다:
   *     스트레칭·버티기·드릴은 권장량에서 멈추고, 남는 시간은 반복 동작이 채운다
   *  ② 그렇게 해도 고른 시간을 못 채우면(묶음에 상한이 낮은 동작이 많거나 체감 배율이 낮을 때) 반복 동작의 한 세트를 75초까지: 세트를 더 늘리기 전에 한 세트의 시간부터
   *  ③ 그래도 못 채우면 세트 상한을 하나, 둘 올린다  ④ 마지막으로(체감 배율이 모두 바닥일 때) 버티기도 75초까지
   *  세 난이도는 같은 단계를 쓴다(밀도 순서). 다만 ③ ④까지 간 것이 정적 스트레칭의 60초 상한 때문이면(상한이 없었다면 ① ②에서 멈췄을 묶음), ① ②에서 이미 시간이 맞은 아래 난이도는 그 결과를 둔다
   *  (v7.2: simple 안의 within. 조건은 거기에 적었다 — 60초 상한이 닿지 않거나, 닿아도 ③ ④까지 간 까닭이 아닌 묶음은 함께 넘어간 결과 그대로다: v7.4) */
  const LONG = [[6, 2], [6, 1], [7, 1], [8, 1], [8, 0]]; // [세트 상한(6 = 동작별 상한 그대로, 7 · 8 = 하나 · 둘 더), 한 세트 상한을 얼마나 지키는가(2 모두 · 1 버티기만 · 0 안 지킴)]
  const longest = (id, lv, prog, bound) => { const b = holdSec(id, lv, prog), rep = !!exAt(id, lv).tp; return Math.min(maxSec(id, lv), bound > 1 && rep ? Math.round(b * 1.5 / 5) * 5 : bound && !rep ? b + 10 : 75); };
  const setCap = (id, lv, cap) => Math.min(SIMPLE_SETS[id] || 6, EX[id].sides || exAt(id, lv).variant ? 4 : 6) + cap - 6;
  const isHold = (id, lv) => !exAt(id, lv).tp && EX[id].goal === 'strength'; // 힘으로 버티는 동작
  // 세트 사이 휴식: 그 난이도의 휴식 + 덤(ease: 힘들다고 한 동작이 많을 때). 힘으로 버티는 동작은 한 세트 상한(hi)의 절반 이상
  const restFor = (id, lv, hi, ease) => Math.max(restOf(lv) + ease, isHold(id, lv) ? Math.ceil(hi / 10) * 5 : 0);
  // 한 동작의 세트·시간: 세트 수(1~상한)마다 그 예산을 채우는 유지 시간을 구해, 예산에 잘 맞으면서 기본 시간에서 덜 벗어나는 짝을 고른다.
  // hi = 그 동작의 한 세트 상한, cap = 세트 상한(tune·densify가 지킨다), rest = 세트 사이 휴식(그 난이도의 값과 다를 때만 적는다)
  const fitLong = (bound, ease) => (id, budget, prog = 1, lv, cap) => {
    const ex = EX[id], f = ex.sides ? 2 : 1, sw = ex.sides ? T.SWITCH : 0, base = holdSec(id, lv, prog), hi = longest(id, lv, prog, bound);
    const rest = restFor(id, lv, hi, ease), top = setCap(id, lv, cap), own = rest === restOf(lv) ? {} : { rest };
    let best = null, bv = Infinity;
    for (let sets = 1; sets <= top; sets++) {
      const h = { id, sets, sec: Math.max(15, Math.min(hi, Math.round(((budget - T.PREP - T.RATE + rest) / sets - rest - sw) / f / 5) * 5)), hi, cap: top, ...own };
      const v = Math.abs(stepCost(h, lv) - budget) + (h.sec < base ? 6 : 3) * Math.abs(h.sec - base); // 기본 시간보다 짧은 세트를 여러 번 하는 쪽을 더 꺼린다
      if (v < bv) { best = h; bv = v; }
    }
    return best;
  };
  // 힘들다고 한 동작이 많으면(이 묶음의 체감 배율 평균이 0.85 이하) 몫을 서로 옮겨 봐야 줄어들지 않는다 → 세트 사이를 5~20초 더 쉬게 해 움직이는 시간을 줄인다
  const EASE_AT = 0.85;
  const easeOf = mean => (mean > EASE_AT + 1e-9 ? 0 : Math.max(5, Math.min(20, Math.round((1 - mean) * 10) * 5)));
  function simple({ history, checks, prog, minutes, today, tgAt, lv, caddie }) {
    const n = SIMPLE_N[minutes] || SIMPLE_N[30], wk = weekPlan(history, checks, tgAt, today), need = wk.need, target = wk.target;
    const base = wk.L.filter(SC.canRecommend).slice(0, n);
    const ordered = arrange(withCaddie(base, caddie, true)), goal = minutes * 60;
    // 세 난이도를 한꺼번에 짠다: 세트 상한이 난이도마다 달라져 밀도 순서(이지 < 보통 < 하드)가 어긋나는 일이 없게. pg = 체감 배율, ease = 세트 사이에 더 쉬는 시간
    const plan = (pg, ease) => {
      // 시간 가중치 = 목적 비중을 맞추는 가중치(weigh) × 체감 배율. 일반 모드는 체감 배율로 한 세트의 길이를 바꾸고 세트 수로 메우지만,
      // 여기서는 세트가 상한에 닿아 있어 그 동작의 몫 자체를 줄이고 늘려야 '힘듦 → 다음엔 −10%'가 지켜진다 (남는 시간은 다른 동작이 나눠 갖는다)
      // 한 동작의 몫은 평균의 0.5~1.6배 안에서만 (가중치 0.75~1.35 × 체감 배율 0.6~1.6을 그대로 곱하면 한 동작이 시간을 다 가져간다)
      // 몸을 푸는 준비 동작(주목적이 골반 정렬이 아닌 캣카우·오픈북)은 평균 몫을 넘지 않는다: 두 목적에 걸쳐 있어 가중치가 커지면 10분의 절반을 캣카우가 가져갔다
      // 5분의 두 가지는 같은 몫으로 한다(두 가지로는 어떻게 나눠도 목표 비중에 닿지 않는다: 한쪽으로 몰지 않는다)
      const calm = ordered.map(id => roleOf(id, 'warm') && EX[id].goal !== 'pelvis');
      let wts = (n > CUT[0] ? weigh(ordered, target, need) : ordered.map(() => 1)).map((x, i) => Math.max(0.5, Math.min(1.6, x * (pg[ordered[i]] || 1))));
      const wsum = wts.reduce((a, b) => a + b, 0); wts = wts.map(x => x * n / wsum);
      const extra = wts.reduce((s, x, i) => s + (calm[i] ? Math.max(0, x - 1) : 0), 0), others = wts.reduce((s, x, i) => s + (calm[i] ? 0 : x), 0);
      if (extra > 0 && others > 0) wts = wts.map((x, i) => (calm[i] ? Math.min(1, x) : x * (1 + extra / others)));
      // 그 상한(세트 상한 × 한 세트 상한)에서 동작이 쓸 수 있는 가장 긴 시간을 넘는 몫은 여유가 있는 동작에 나눠 준다. 모두 상한에 닿아 받을 동작이 없으면 null
      const share = (l, cap, bound, e) => {
        const room = ordered.map(id => { const hi = longest(id, l, pg[id] || 1, bound); return stepCost({ id, sets: setCap(id, l, cap), sec: hi, rest: restFor(id, l, hi, e) }, l) * n / goal; });
        let w = wts.slice();
        for (let k = 0; k < n; k++) {
          const over = w.reduce((s, x, i) => s + Math.max(0, x - room[i]), 0), free = w.reduce((s, x, i) => s + (x < room[i] ? x : 0), 0);
          if (over < 1e-9) break;
          if (!free) return null;
          w = w.map((x, i) => (x < room[i] ? x * (1 + over / free) : room[i]));
        }
        return w;
      };
      // 힘들다고 한 동작이 많을 때(ease > 0)는 한 세트를 늘리기 전에 쉬는 시간부터 더 늘려 본다(20초 더까지): 줄인 한 세트가 다시 길어지지 않게
      const tries = (ease ? [0, 5, 10, 15, 20].map(x => [6, 2, ease + x]) : [[6, 2, 0]]).concat(LONG.slice(1).map(([cap, bound]) => [cap, bound, ease]));
      // 세 난이도는 같은 단계로 함께 넘어간다(밀도 순서 때문에). 다만 정적 스트레칭의 60초 상한(v7.2) 뒤로 하드가 제 상한 안에서 시간을 못 채우는 일이 늘었고,
      //   그때마다 스트레칭이 60초를 넘지 않던 이지 · 보통까지 스트레칭 4세트 · 드릴 5세트가 됐다 → 그럴 때 아래 난이도는 세트 상한 안의 결과를 둔다 (v7.2 검토)
      //   within = 난이도별로, 세트 상한 안에서(① ②, 쉬는 시간은 마지막 단계와 같은 값) 시간이 맞은 첫 결과. 높은 난이도가 몫을 나눌 수 없어 그 단계를 건너뛸 때도 아래 난이도는 짜 본다
      //   아래 난이도부터 이어진 데까지만 바꾼다. 쓰는 것은 다음이 모두 맞을 때뿐이고, 아니면 전처럼 함께 넘어간 결과 그대로다 (v7.2 재검토):
      //   ⓐ ③ ④까지 간 것이 60초 상한 때문일 때: 상한이 닿을 수 있는 묶음이고(bites: 스트레칭만의 상한이 없으면 — 시험이 75초로 되돌렸을 때 — 늘 아니다),
      //      상한을 푼 채로 같은 단계를 밟으면 세트 상한 안에서 멈춘다(lifted). 상한이 없어도 ③ ④까지 가는 묶음은 상한과 무관하다 — v7.0에서도 그랬던 것이라 그대로 둔다
      //      (v7.2 재검토 전에는 닿지 않는 묶음도 바꿔서, 이지가 하드보다 긴 70~75초 세트를 받았다. v7.4 전에는 '닿을 수 있는가'만 봐서, 상한이 아무것도 바꾸지 않은 묶음
      //       — 굴곡근 스트레치 ×0.9처럼 하드의 기본 시간 + 10초가 65초인 것 — 의 이지 · 보통이 v7.0의 5세트 · 45초 대신 4세트 · 75초를 받았다)
      //   ⓑ 힘들다고 한 동작(체감 배율 1 미만)의 한 세트가 함께 넘어간 결과보다 길어지지 않을 때(②는 반복 동작을 배율과 상관없이 75초까지 늘린다:
      //      '못 끝냄'으로 줄인 브릿지가 6세트 · 30초에서 6세트 · 65초가 됐다)
      //   ⓒ 그렇게 섞어도 밀도 순서(이지 < 보통 < 하드)가 지켜질 때
      const LK = SC.LEVEL_KEYS, fits = (x, l) => Math.abs(goal - totalOf(x, l)) <= goal * 0.03;
      // 단계를 차례로 밟는다. 돌려주는 값 { all 세 난이도의 결과, used 그 단계의 쉬는 시간 덤, cap 멈춘 단계의 세트 상한, within 난이도별 '세트 상한 안'의 결과(위) }
      const climb = () => {
        const within = {}; let all = null, used = ease, stop = 6;
        tries.some(([cap, bound, e], q) => {
          const F = {}; for (const l of LK) F[l] = share(l, cap, bound, e);
          const gap = q < tries.length - 1 ? LK.findIndex(l => !F[l]) : -1, top = gap < 0 ? LK.length : gap; // 몫을 나눌 수 있는 난이도까지 (마지막 단계는 모두)
          if (!top || (top < LK.length && (cap > 6 || e !== ease))) return false;
          const got = spread(ordered, l => F[l] || wts, pg, minutes, LK[top - 1], cap, fitLong(bound, e), tune);
          if (cap === 6 && e === ease) for (const l of LK.slice(0, top)) if (!within[l] && fits(got[l], l)) within[l] = got[l];
          if (top < LK.length) return false;
          all = got; used = e; stop = cap;
          return LK.every(l => fits(all[l], l));
        });
        return { all, used, cap: stop, within };
      };
      const first = climb(), within = first.within, used = first.used, capUsed = first.cap; let all = first.all;
      // ⓐ의 앞 절반(값싼 확인): 어느 난이도에서든 스트레칭의 한 세트가 상한이 없다면 60초를 넘을 수 있는가
      const bites = SEC_MAX.stretch < SEC_MAX.other && ordered.some(id => LK.some(l => isStretch(id, l) && Math.round(EX[id].sec * (pg[id] || 1) * exAt(id, l).hold / 5) * 5 + 10 > SEC_MAX.stretch));
      // ⓐ의 뒤 절반: 60초 상한을 푼 채로 같은 단계를 한 번 더 밟아 본다(세트 상한을 넘긴 묶음에서만 — 드물다). 값은 곧바로 되돌린다
      const lifted = () => { const keep = SEC_MAX.stretch; SEC_MAX.stretch = SEC_MAX.other; try { return climb().cap; } finally { SEC_MAX.stretch = keep; } };
      if (capUsed > 6 && bites && lifted() === 6) {
        const mix = { ...all }, softer = l => within[l] && !within[l].some((h, i) => (pg[h.id] || 1) < 1 && h.sec > all[l][i].sec); let k = 0;
        while (k < LK.length && softer(LK[k])) { mix[LK[k]] = within[LK[k]]; k++; }
        if (k && LK.every((l, i) => !i || density(mix[l], l) > density(mix[LK[i - 1]], LK[i - 1]) + 1e-9)) all = mix;
      }
      // 마무리: ±3% 안이라도 5초 조정 몇 번으로 고른 시간에 더 가까이 (60분 루틴이 61분으로 적히지 않게). 난이도별 밀도 순서가 흐트러지면 하지 않는다
      const near = l => {
        const c = all[l].map(x => ({ ...x }));
        for (let k = 0; k < 6; k++) {
          const diff = goal - totalOf(c, l), dir = Math.sign(diff); let best = -1, be = Math.abs(diff);
          c.forEach((h, i) => { const s2 = h.sec + dir * 5, e = Math.abs(Math.abs(diff) - h.sets * (EX[h.id].sides ? 2 : 1) * 5); if (s2 >= 15 && s2 <= h.hi && e < be) { best = i; be = e; } });
          if (best < 0) break;
          c[best].sec += dir * 5;
        }
        return c;
      };
      const fine = {}; for (const l of SC.LEVEL_KEYS) fine[l] = near(l);
      if (SC.LEVEL_KEYS.every((l, i) => !i || density(fine[l], l) > density(fine[SC.LEVEL_KEYS[i - 1]], SC.LEVEL_KEYS[i - 1]) + 1e-9)) all = fine;
      // (v7.2) 정적 스트레칭의 60초 상한 뒤로 생긴 드문 경우: 세트가 모두 상한에 닿은 묶음에서(체감 배율이 모두 ×1.6) 높은 난이도가 시간을 맞추려고
      // 쉬는 시간이 긴 버티기(벽 앉기)에 한 세트를 더하면 아래 난이도보다 밀도가 낮아진다. 그때만 그 난이도를 고친다: 아래 난이도의 배분을 가져와(휴식만 짧아진다)
      // 반복 동작 하나에 한 세트를 더한 것들 가운데(그 동작의 세트 상한 + 1까지) ±3% 안에서 밀도가 가장 높은 것. 아래 난이도보다 낮지 않을 때만 쓴다.
      // 밀도가 같으면 몸을 푸는 드릴(세트 상한을 따로 둔 동작: SIMPLE_SETS)보다 힘쓰는 반복 동작에 더한다.
      // 순서가 맞는 결과는 건드리지 않는다 → 상한이 생기기 전의 결과는 그대로다(시험으로 확인)
      SC.LEVEL_KEYS.forEach((l, i) => {
        const below = i && all[SC.LEVEL_KEYS[i - 1]], floor = i ? density(below, SC.LEVEL_KEYS[i - 1]) : 0;
        if (!i || density(all[l], l) >= floor - 1e-9) return;
        let best = null, bd = floor - 1e-9, bp = -1;
        below.forEach((h, k) => {
          if (!exAt(h.id, l).tp || h.sets + 1 > (h.cap || 6) + 1) return;
          const c = below.map(x => ({ ...x })); c[k].sets++;
          const d = density(c, l), p = SIMPLE_SETS[h.id] ? 0 : 1;
          if (Math.abs(goal - totalOf(c, l)) <= goal * 0.03 && (d > bd + 1e-9 || (d >= bd - 1e-9 && p > bp))) { best = c; bd = d; bp = p; }
        });
        if (best) all[l] = best;
      });
      return { steps: all[lv], ease: used };
    };
    const made = plan(prog, easeOf(ordered.reduce((s, id) => s + (prog[id] || 1), 0) / n)), got = made.steps, ease = made.ease;
    const steps = got.map(h => ({ id: h.id, sets: h.sets, sec: h.sec, ...(h.rest ? { rest: h.rest } : {}) })), est = totalOf(steps, lv), order = GS.slice().sort((a, b) => need[b] - need[a]);
    const spent = goalSec({ holes: steps }), focus = GS.slice().sort((a, b) => spent[b] - spent[a])[0];

    const G = GOALS, top = order[0], w = wk.why[top], name = id => exAt(id, lv).name;
    const swap = caddie && !base.includes(caddie);
    const reasons = [swap ? `단순 구성: 이번 한 번은 기본 동작 하나를 캐디가 추천한 ${name(caddie)} 동작으로 바꿨어요.` : `단순 구성: ${lv === 'hard' ? '' : '쉬운 '}기본 동작 ${n}가지를 이번 주 내내 반복해요. 기록 탭 설정에서 '일반'으로 바꿀 수 있어요.`];
    if (n === CUT[0] && !swap) reasons.push('5분은 엉덩이 힘 + 굴곡근 스트레치, 전방경사 교정의 기본 짝이에요. 두 가지뿐이라 유연성 비중은 목표보다 낮아요.');
    if (wk.first) reasons.push('첫 주는 기본 묶음으로 시작해요. 익숙해지면 기록을 보고 한두 가지씩만 바꿔요.');
    else {
      const was = wk.prev.slice(0, n), inn = base.filter(id => !was.includes(id)), out = was.filter(id => !base.includes(id));
      if (inn.length && out.every(wk.did)) reasons.push(`이번 주에 바뀐 동작: ${inn.map(name).join(' · ')} (${out.map(name).join(' · ')} 대신).`); // 지난주에 실제로 한 동작이 바뀌었을 때만
      const k = reasons.length;
      if (w.score != null && w.score < 70) reasons.push(`지난 주간 체크에서 ${G[top]} 점수가 ${w.score}점이라 비중을 높였어요.`);
      if (w.gap == null) reasons.push(`최근 ${G[top]} 운동량이 거의 없어요.`);
      if (n > CUT[0] && w.share != null && w.share < target[top] - 0.08) reasons.push(`지난주 ${G[top]} 비중이 ${Math.round(w.share * 100)}%로 목표(${Math.round(target[top] * 100)}%)보다 낮았어요.`);
      if (reasons.length === k && n > CUT[0]) reasons.push(`목표 비중에 맞춰 ${G[focus]} 위주로 짰어요.`);
    }
    // 체감 배율: 힘들다고 한 동작이 많으면 쉬는 시간을 늘렸다고 알린다. 동작마다의 '줄였어요 · 늘렸어요'는 실제로 그 동작의 움직이는 시간이
    // 체감을 고르지 않았을 때(배율 1)보다 줄거나 늘었을 때만 적는다 (몫을 서로 나누다 보면 배율이 낮아도 시간이 그대로일 수 있다)
    if (ease) reasons.push(`힘들었던 동작이 많아 세트 사이에 ${ease}초씩 더 쉬어요. 그래도 힘들면 난이도를 낮추거나 시간을 줄여 보세요.`);
    const adj = ordered.filter(id => prog[id] && Math.abs(prog[id] - 1) >= 0.08);
    if (adj.length) {
      const flat = plan({}, 0).steps, was = id => workSec(flat.find(h => h.id === id)), now = id => workSec(got.find(h => h.id === id));
      for (const id of adj.filter(id => (prog[id] > 1 ? now(id) > was(id) : now(id) < was(id))).slice(0, 2)) reasons.push(`${name(id)}: 지난 체감이 '${prog[id] > 1 ? '쉬움' : '힘듦'}'이라 시간을 ${prog[id] > 1 ? '늘렸' : '줄였'}어요.`);
    }
    const lastForm = {};
    for (const e of history) for (const h of e.holes || []) if (h.form != null) lastForm[h.id] = h.form;
    const practice = ordered.filter(id => lastForm[id] != null && lastForm[id] < 70)[0];
    if (practice) reasons.push(`${name(practice)} 자세 점수가 ${lastForm[practice]}점이라 다시 연습해요.`);
    if (n > 2) reasons.push('자세를 덜 바꾸도록 같은 자세끼리 묶었어요.');
    const slow = steps.find(h => h.rest && isHold(h.id, lv));
    if (slow) reasons.push(`${name(slow.id)}${josa(name(slow.id), '은', '는')} 버티는 시간의 절반 넘게 쉬어야 다음 세트도 제대로 버텨요: 세트 사이 ${slow.rest}초.`);
    if (lv !== 'easy') reasons.push(`${LEVELS[lv].name}: ${lv === 'hard' ? '템포를 더 늦추고 변형 동작을 넣었어요' : '템포를 늦추고 멈춤을 넣었어요'}. 세트 사이 휴식은 ${LEVELS[lv].rest + ease}초.`);

    const mix = { pelvis: 0, mobility: 0, strength: 0 };
    for (const id of ordered) mix[EX[id].goal]++;
    return { min: minutes, level: lv, mode: 'simple', rest: restOf(lv) + ease, steps, est, work: steps.reduce((s, h) => s + workSec(h), 0), reasons, mix, focus, top, need };
  }

  // 체감 난이도 → 다음 번 유지 시간 배율
  function nextProg(p = 1, d, skip) {
    if (skip) return p;
    const m = { '-1': 1.1, '0': 1, '1': 0.9, '2': 0.8 }[d] ?? 1;
    return Math.round(Math.max(0.6, Math.min(1.6, p * m)) * 100) / 100;
  }

  // 결과 화면을 연 동안만 미응답 번호를 기억한다. '못 끝냄'은 완료 여부를 바꾸므로 여기서는 받지 않는다.
  // 같은 동작이 두 번 나오거나 답을 고쳐도 이 운동 직전의 배율부터 순서대로 한 번만 적용한다.
  function lateRate(result, prog, index, d) {
    const { e, before, unanswered } = result, h = e.holes[index];
    if (!h || !unanswered.includes(index) || h.skip || h.d >= 2 || ![-1, 0, 1].includes(d)) return false;
    h.d = d;
    delete h.pending;
    let p = before[h.id] || 1;
    for (const step of e.holes) if (step.id === h.id) p = nextProg(p, step.d, step.skip);
    prog[h.id] = p;
    return true;
  }

  /* ---------- 쉬워지면 한 번 알리기 (v7.2) ----------
   * 고르는 것은 시간과 난이도뿐이라, 고른 난이도가 쉬워졌을 때는 앱이 알려 줘야 한다. '쉬움'은 한 세트를 길게 하지만 체감 배율이 상한(×1.6)에 닿으면
   * 더는 달라지는 것이 없다(매일 10분이면 다섯 번 만에 닿고, 그 뒤로는 석 달째에도 같은 운동이다).
   * 권할 때(levelUp) — 지금 난이도 · 지금 동작 구성으로 이어 온 기록이
   *   ① 2주가 됐고(그 첫 운동이 13일 전이거나 더 전)  ② 마지막 운동과 그 앞 14일 사이에 운동한 날이 4일 이상이고(마지막 운동이 14일 전보다 오래됐으면 권하지 않는다)
   *   ③ 그동안 한 동작이 모두 쉬움 · 적당이고(힘듦 · 못 끝냄 · 건너뜀 · 중간 종료가 하나라도 있으면 그다음 운동부터 다시 센다)
   *   ④ 그 사이(②의 날들)에 한 동작의 절반 이상이 체감 배율의 상한에 닿아 있을 때.
   *   ②를 오늘이 아니라 마지막 운동에서부터 세는 까닭(v7.4): 오늘부터 세면 운동하지 않은 날이 지날수록 날수가 줄어, 답하지 않은 알림이 쉬는 날 아침에 저절로 사라졌다가
   *     다음 운동 뒤에 다시 떴다(v7.2 재검토 때 하루 더 앞까지 보게 한 것은 주 2회의 운동하는 날 아침만 고쳤다). 이제 ② ④는 운동한 날에만 달라진다:
   *     한 번 뜬 알림은 답하거나(올리기 · 그대로) 다음 운동을 하거나 15일을 쉴 때까지 그대로다. 쉬는 날에 새로 뜨는 것은 ①의 2주가 차는 날과 '그대로' 뒤 4주가 지난 날뿐이다
   *     (전에는 창이 줄면서 상한에 못 닿은 동작이 빠져 쉬는 날에 떴다가 다음 운동 뒤에 사라지기도 했다).
   *     운동을 마친 바로 뒤에는 여전히 사라질 수 있다: 새 창에 운동한 날이 4일이 안 되거나(띄엄띄엄 한 주), 창에 새로 들어온 동작이 아직 상한에 닿지 않았을 때.
   *     그것까지 없애려면 '처음 권한 날'을 저장해야 한다(저장 상태가 바뀌는 일이라 하지 않았다)
   * 둘째 길(v7.4, upTime) — 체감을 누르지 않아도 4주에 한 번은 묻는다. 체감 창은 8초 뒤에 '적당'으로 닫히므로 폰에서 떨어져 따라 하는 사람은 배율이 늘 1이고,
   *   ④에 닿을 일이 없어 12주째에도 첫 주와 같은 운동인데 한 번도 묻지 않았다. 첫째 길(①~④)이 권하지 않을 때만 보고, 난이도(이지 → 보통 → 하드)만 권한다:
   *   일반 구성은 이 길로 권하지 않는다(단순 구성은 적은 동작을 되풀이하려고 고른 것이다).
   *   뒤에서부터 지금 난이도 · 구성으로 한 운동을, 힘듦 · 못 끝냄을 '고른' 동작(건너뜀이 아닌 d > 0)이 있는 운동 앞까지 거슬러 가고, 그 가운데 끝까지 하고 건너뜀이 없는 운동만 센다
   *   (건너뛰거나 중간에 끝낸 운동은 세지 않을 뿐, 다시 세게 하지는 않는다. ③보다 느슨한 대신 2주가 아니라 4주가 걸린다).
   *   ⑤ 센 운동의 첫날이 27일 전이거나 더 전이고(4주째)  ⑥ 거슬러 간 운동의 마지막 날(세지 않는 운동이어도)이 14일 전보다 오래되지 않았고
   *   ⑦ 그 마지막 날과 그 앞 27일(28일) 사이에 센 운동의 날이 8일 이상일 때(주 2회꼴. 주 1회는 권하지 않는다).
   *   ⑥ ⑦도 ②처럼 마지막 운동에서부터 센다: 운동하지 않은 날이 지나도 달라지지 않는다(쉬는 날에 새로 뜨는 것은 ⑤의 4주가 차는 날과 '그대로' 뒤 4주가 지난 날뿐).
   *     '마지막으로 센 운동'에서부터 세지 않는 까닭: 요즘 운동이 모두 건너뜀 · 중간 종료면 그 날짜가 멈춰 있어서, 어제 운동한 사람의 알림이 운동하지 않은 아침에 사라졌다
   *     (센 운동이 15일 전이 되는 날. 흉내 2,400명에서 19번). 이제는 창이 운동할 때마다 옮겨 가고, 센 날이 8일 아래로 내려가면 그 운동을 마친 뒤에 사라진다
   *   돌려주는 값에 why: 'time'이 붙고 알림의 글이 다르다(upText: 쉬워졌다고 말하지 않는다). '그대로' 뒤의 4주는 첫째 길과 같고, 이 길은 올려도 4주 동안 다시 묻지 않는다(takeUp이 그날을 적는다). 어느 길이든 묻기만 하고, 저절로 올리지 않는다
   * 권하는 것: 이지 → 보통 → 하드, 하드인데 단순 구성이면 일반 구성(첫째 길만). 하드 · 일반이면 더 권할 것이 없다.
   * 올리면(takeUp) 난이도(또는 구성)를 바꾸고 쉬움으로 늘어난 시간(체감 배율 1 초과)을 모두 처음으로 돌린다 → 새 난이도에서 다시 2주를 채워야 다음 단계를 권한다.
   *   그 사이에 하지 않은 동작도 돌린다(v7.4: 전에는 ②의 날들에 한 동작만 돌려서, 그보다 앞서 늘려 둔 동작이 다시 나오면 늘어난 시간 + 더 센 난이도였다.
   *   알림의 글 '쉬움으로 늘어난 시간은 처음으로 돌려요'가 그 동작에는 맞지 않았다)
   *   힘듦으로 줄여 둔 동작(1 미만)은 그대로 둔다(v7.2 재검토: 전에는 함께 돌려서, 줄여 둔 동작이 한 번에 기본 길이 + 더 센 변형이 됐다. 알림의 글도 '쉬움으로 늘어난 시간'만 말한다)
   * 그대로 두면(keepUp: S.up = 그날) 4주 동안 다시 묻지 않는다. 예시 기록에는 권하지 않는다.
   * 기록에는 동작 구성이 적혀 있지 않아 가짓수로 가린다(entryMode): 일반 3 · 6 · 9 · 18가지 / 단순 2 · 3 · 5 · 10가지. 일반의 중간 종료(partial)는 끝낸 것까지만 담겨 있다 */
  const PROG_TOP = 1.6; // 체감 배율의 상한 (nextProg가 자르는 값. 시험이 짝을 확인한다)
  const UP = { span: 14, days: 4, wait: 28, tspan: 28, tdays: 8 }; // 2주 · 운동한 날 4일 · '그대로' 뒤 4주 · (둘째 길) 4주 · 운동한 날 8일
  const NEXT_LV = { easy: 'normal', normal: 'hard' };
  const entryMode = e => (e.partial || e.holes.length === STEPS[e.min] ? 'full' : 'simple');
  const entryEasy = e => !e.partial && !e.cut && e.holes.length > 0 && e.holes.every(h => !(h.d > 0) && !h.skip);
  const entryHard = e => e.holes.some(h => h.d > 0 && !h.skip); // 힘듦 · 못 끝냄을 '고른' 동작이 있는 운동 (건너뜀 · 중간 종료가 채운 d: 2는 고른 것이 아니다)
  // 돌려주는 값: null(권할 것 없음) 또는 { kind: 'level' | 'mode', to: 올릴 난이도('normal' · 'hard') 또는 'full', ids: 그 사이에 한 동작들(④에서 견준 것), why: 둘째 길이면 'time', reset: 둘째 길인데 늘어난 시간이 있으면 true }
  function levelUp(s, today) {
    if (!s || s.demo || !Array.isArray(s.history)) return null;
    const lv = okLevel(s.level), md = okMode(s.mode), to = NEXT_LV[lv] || (md === 'simple' ? 'full' : null);
    if (!to) return null;
    if (okDate(s.up) && s.up <= today && days(s.up, today) < UP.wait) return null;
    return upEasy(s, today, lv, md, to) || (NEXT_LV[lv] ? upTime(s, today, lv, md, to) : null); // 둘째 길은 난이도만: 하드 · 단순에서 일반 구성은 권하지 않는다
  }
  // 첫째 길(①~④): 쉬워졌을 때
  function upEasy(s, today, lv, md, to) {
    const run = []; // 뒤에서부터: 지금 난이도 · 구성으로 한, 쉬움 · 적당뿐인 운동이 이어진 데까지
    for (let i = s.history.length - 1; i >= 0; i--) {
      const e = s.history[i];
      if (lvKey(e.lv) !== lv || entryMode(e) !== md || !entryEasy(e)) break;
      run.push(e);
    }
    if (!run.length || days(run[run.length - 1].date, today) < UP.span - 1) return null;
    const last = run[0].date; // 마지막 운동(run은 새것부터). 창은 여기서 끝난다: 운동하지 않은 날이 지나도 ② ④는 달라지지 않는다
    if (days(last, today) > UP.span) return null;
    const win = run.filter(e => days(e.date, last) <= UP.span);
    if (new Set(win.map(e => e.date)).size < UP.days) return null;
    const ids = [...new Set(win.flatMap(e => e.holes.map(h => h.id)))].filter(known), prog = s.prog || {};
    if (!ids.length || ids.filter(id => (prog[id] || 1) >= PROG_TOP).length * 2 < ids.length) return null;
    return { kind: NEXT_LV[lv] ? 'level' : 'mode', to, ids };
  }
  // 둘째 길(⑤~⑦): 4주째 같은 난이도일 때. 체감을 한 번도 누르지 않아도(모두 적당) 닿는다
  function upTime(s, today, lv, md, to) {
    const run = []; let last = ''; // 뒤에서부터: 지금 난이도 · 구성으로 한 운동을 힘듦 · 못 끝냄을 고른 운동 앞까지. run에는 그 가운데 끝까지 하고 건너뜀이 없는 것만 담는다
    for (let i = s.history.length - 1; i >= 0; i--) {
      const e = s.history[i];
      if (lvKey(e.lv) !== lv || entryMode(e) !== md || entryHard(e)) break;
      if (!last) last = e.date; // 마지막 운동(세지 않는 운동이어도). 첫째 길처럼 창은 여기서 끝난다: 운동하지 않은 날이 지나도 ⑥ ⑦은 달라지지 않는다
      if (entryEasy(e)) run.push(e);
    }
    if (!run.length || days(run[run.length - 1].date, today) < UP.tspan - 1) return null;
    if (days(last, today) > UP.span) return null;
    const win = run.filter(e => days(e.date, last) < UP.tspan);
    if (new Set(win.map(e => e.date)).size < UP.tdays) return null;
    const ids = [...new Set(win.flatMap(e => e.holes.map(h => h.id)))].filter(known);
    if (!ids.length) return null;
    const o = { kind: 'level', to, ids, why: 'time' };
    if (Object.values(s.prog || {}).some(v => v > 1)) o.reset = true; // 올리면 처음으로 돌아갈 '늘어난 시간'이 있다 (takeUp이 돌리는 것과 같은 조건): 알림의 글이 그것을 말한다
    return o;
  }
  // 올리기: 난이도(또는 동작 구성)를 바꾸고 쉬움으로 늘어난 체감 배율(1 초과)을 모두 처음으로(그 사이에 하지 않은 동작도). 그대로: 그날을 적어 둔다. 둘 다 상태를 고쳐서 돌려준다
  //   둘째 길(why: 'time')로 올리면 그날을 적어 둔다(today): 답한 것이므로 4주 동안 다시 묻지 않는다. 적지 않으면 새 난이도로 한 번도 운동하지 않고 홈에서 도로 내렸을 때
  //   기록이 그대로라 같은 물음이 곧바로 다시 떴다. 첫째 길은 적지 않는다(늘어난 시간을 처음으로 돌리므로 ④에 다시 닿기까지 2주가 걸린다)
  function takeUp(s, o, today) {
    if (o.kind === 'level') s.level = okLevel(o.to); else s.mode = okMode(o.to);
    for (const id in s.prog) if (s.prog[id] > 1) delete s.prog[id];
    s.up = o.why === 'time' && okDate(today) ? today : '';
    return s;
  }
  const keepUp = (s, today) => { s.up = today; return s; };
  // 설정에서 동작 구성을 직접 고를 때, 그것을 '그대로'로 적을 것인가(앱이 keepUp을 부른다): 하드에서 일반 → 단순으로 돌아올 때만. '일반 구성으로 넓혀 볼까요?'를 4주 동안 묻지 않게.
  //   이지 · 보통에서는 적지 않는다(v7.2 검토): 그 표시(S.up) 하나가 난이도 알림까지 막아서, 일반을 눌러 보고 돌아오기만 해도 답한 적 없는 '보통으로 올려 볼까요?'가 4주 동안 사라졌다
  const backToSimple = (s, mode) => okMode(s.mode) === 'full' && okMode(mode) === 'simple' && okLevel(s.level) === 'hard';
  // 알림의 글: head 굵은 한 줄 · ask 묻는 말 · more 올리면 함께 달라지는 것 · yes · no 버튼. mode = 지금 동작 구성
  //   둘째 길(why: 'time')은 쉬워졌다고 말하지 않는다(체감을 고른 적이 없을 수 있다): 지난 기간만 말하고, 되돌릴 길을 적는다.
  //   쉬움으로 늘어난 시간이 있는 사람(o.reset)에게는 첫째 길처럼 그 시간이 처음으로 돌아간다고 적는다(올리면 실제로 달라지는 것을 말한다)
  function upText(o, mode) {
    const time = o.why === 'time', head = time ? '4주째 같은 난이도예요' : okMode(mode) === 'simple' ? '기본 동작이 쉬워졌어요' : '지금 동작이 쉬워졌어요';
    const more = time && !o.reset ? '힘들면 홈에서 다시 내릴 수 있어요' : '쉬움으로 늘어난 시간은 처음으로 돌려요', no = '그대로';
    if (o.kind === 'mode') return { head, ask: `${SC.MODES.full.name} 구성으로 넓혀 볼까요?`, more, yes: '넓히기', no };
    const n = LEVELS[o.to].name;
    return { head, ask: `${n}${josa(n, '으로', '로')} 올려 볼까요?`, more, yes: '올리기', no };
  }
  Object.assign(SC, { PROG_TOP, UP, levelUp, takeUp, keepUp, upText, entryMode });
  Object.assign(SC, { backToSimple });

  /* ---------- 새 동작 (자세 익히기) ----------
   * 그 동작을 끝까지 한 적이 NEW_N번(2번) 미만이면 '새 동작'이다. 루틴에 표시하고, 시작 전에 미리 익힐 수 있고, 운동 중에는 준비 시간이 길다:
   *   한 번도 끝낸 적이 없으면(처음) T.PREP_FIRST 30초 — 설명 두 줄을 듣고(읽는 데만 10~15초) 눕거나 벽·쿠션을 찾을 시간. 한 번 끝냈으면 T.PREP_NEW 15초.
   * 세는 것: 기록에 남은 운동 가운데 끝낸 것(체감 쉬움 · 적당 · 힘듦). '못 끝냄' · 건너뜀 · 중간에 끝나 하지 못한 운동은 세지 않는다.
   * 변형 동작(하드의 '한 발 브릿지'처럼 이름과 자세가 달라지는 것)은 따로 센다: 기본 동작을 여러 번 했어도 그 변형이 처음이면 새 동작이고, 거꾸로도 같다.
   *   이지와 보통은 같은 동작(템포만 다르다)이라 함께 센다. 난이도가 없는 옛 기록은 이지.
   * 도감에 없는 id와 교체된 운동(retired)은 새 동작이 아니다: 추천에 나오지 않으니 익힐 일이 없다. 기록에 남은 그런 id도 세지 않고 지나간다.
   * 달라진 점: 이미 아는 동작인데 그 난이도에서 하는 법이 달라지고(exAt.cue: '5초 누른 뒤 더 깊이', '허벅지 수평까지') 그 난이도로 끝낸 적이 2번 미만이면
   *   새 동작은 아니지만 달라진 점을 알려 준다(표시 · 음성). 준비 시간은 그대로다. 이름과 자세가 바뀌는 변형은 위의 새 동작으로 센다 */
  const NEW_N = 2;
  const known = id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(EX, id); // 'constructor'처럼 물려받는 이름은 운동이 아니다
  const moveKey = (id, lv) => (exAt(id, lv).variant ? id + '@' + lvKey(lv) : id); // 같은 동작으로 세는 단위: 변형이면 그 난이도의 것만
  const done = h => !!h && known(h.id) && !(h.d >= 2) && !h.skip;
  // 동작별로 끝낸 횟수 { 동작 열쇠: 횟수 }
  function doneCount(history) {
    const n = {};
    for (const e of history || []) for (const h of (e && e.holes) || []) {
      if (!done(h)) continue;
      const k = moveKey(h.id, e.lv); n[k] = (n[k] || 0) + 1;
    }
    return n;
  }
  // 그 난이도로 끝낸 횟수 { 'id#난이도': 횟수 }
  function doneAt(history) {
    const n = {};
    for (const e of history || []) for (const h of (e && e.holes) || []) if (done(h)) { const k = h.id + '#' + lvKey(e.lv); n[k] = (n[k] || 0) + 1; }
    return n;
  }
  // 새 동작의 단계: 2 한 번도 끝낸 적 없음(처음) · 1 한 번 끝냄(아직 낯섦) · 0 아는 동작. n = 미리 세어 둔 횟수(doneCount)가 있으면 넘긴다
  const freshOf = (history, id, lv, n) => (!known(id) || EX[id].retired ? 0 : Math.max(0, NEW_N - ((n || doneCount(history))[moveKey(id, lv)] || 0)));
  // 그 난이도에서 이 동작이 새 동작인가
  const isNew = (history, id, lv, n) => freshOf(history, id, lv, n) > 0;
  // 아는 동작인데 이 난이도에서 하는 법이 달라졌고 아직 익숙하지 않은가 (위 '달라진 점'). n · a = 미리 세어 둔 횟수(doneCount · doneAt)
  function isChanged(history, id, lv, n, a) {
    if (!known(id) || EX[id].retired) return false;
    const x = exAt(id, lv);
    return !!x.cue && !x.variant && !freshOf(history, id, lv, n) && ((a || doneAt(history))[id + '#' + x.lv] || 0) < NEW_N;
  }
  // 익히기 덤까지 넣은 계획 시간(초).
  //   est 루틴 시간: 고른 시간 ±3%의 약속은 이 값에 대한 것이다 (recommend의 est와 같다)
  //   extra 새 동작의 긴 준비로 더 걸리는 시간: 새 동작인 운동마다 처음이면 T.PREP_FIRST − T.PREP초, 한 번 해 봤으면 T.PREP_NEW − T.PREP초 / total = est + extra
  //   fresh 새 동작 id들 / kinds { id: 2 처음 · 1 한 번 해 봄 } / first 처음 하는 동작 수 / changed 달라진 점이 있는 동작 id들
  function planned(history, steps, lv) {
    const n = doneCount(history), a = doneAt(history), ids = [...new Set((steps || []).map(h => h.id))], kinds = {};
    for (const id of ids) { const k = freshOf(history, id, lv, n); if (k) kinds[id] = k; }
    const fresh = ids.filter(id => kinds[id]), est = totalOf(steps, lv), total = steps.reduce((s, h) => s + stepCost(h, lv, kinds[h.id] || 0), 0);
    return { est, extra: total - est, total, fresh, kinds, first: fresh.filter(id => kinds[id] === 2).length, changed: ids.filter(id => isChanged(history, id, lv, n, a)) };
  }
  // 초 → '40초' · '3분' · '1분 30초' (더 걸리는 시간을 알릴 때)
  const durText = s => (s < 60 ? s + '초' : Math.floor(s / 60) + '분' + (s % 60 ? ' ' + (s % 60) + '초' : ''));

  /* ---------- 화면의 문구 (v7.2 화면 간결화. 글자만 만든다: 어디에 보여 줄지는 app.js) ----------
   * 배율(×) · 퍼센트 같은 엔진의 숫자를 화면에 그대로 내지 않고 말로 적는다 */
  // 루틴 한 줄의 분량: 한 가지 단위로만 적는다 (전에는 '6세트 × 75초'와 '좌우 번갈아 10회' 두 줄이 서로 다른 단위였다)
  //   횟수로 하는 동작(템포가 있는 동작) '6세트 · 한 세트 10회' · 좌우로 하면 '좌우 4번 · 한쪽 8회'
  //   시간으로 하는 동작 '4세트 · 50초씩' · 좌우로 하는 스트레칭·버티기 '좌우 3번 · 65초씩'
  //   횟수는 그 세트 시간에 템포대로 끝까지 마칠 수 있는 수(SC.repsIn). 세트 사이 휴식이 그 난이도의 값과 다른 동작(h.rest)은 그 초를 덧붙인다
  //   (v7.2 검토) 좌우로 하는 동작은 횟수로 하든 시간으로 하든 '좌우 N번'으로 센다: 한 목록에 '좌우 2세트'와 '좌우 2번'이 섞여 나오지 않게.
  //   본문(qtyMain)과 휴식(qtyRest)을 따로도 준다: 루틴 시트는 휴식을 다음 줄에 적는다('4세트 · 65초씩 ·' 뒤에서 줄이 갈려 가운뎃점이 매달리지 않게)
  function qtyMain(h, lv) {
    const side = !!EX[h.id].sides, n = SC.repsIn(h.id, lv, h.sec), many = h.sets > 1;
    return n ? (many ? (side ? `좌우 ${h.sets}번 · 한쪽 ${n}회` : `${h.sets}세트 · 한 세트 ${n}회`) : side ? `좌우 ${n}회씩` : `${n}회`)
      : side ? (many ? `좌우 ${h.sets}번 · ${h.sec}초씩` : `좌우 ${h.sec}초씩`) : many ? `${h.sets}세트 · ${h.sec}초씩` : `${h.sec}초`;
  }
  const qtyRest = h => (h.rest && h.sets > 1 ? `휴식 ${h.rest}초` : '');
  const qtyText = (h, lv) => [qtyMain(h, lv), qtyRest(h)].filter(Boolean).join(' · ');
  // 조사 고르기: 앞말의 마지막 한글에 받침이 있으면 a(을 · 과), 없으면 b(를 · 와). 괄호나 영문으로 끝나는 이름은 그 앞의 마지막 한글을 본다
  const josa = (w, a, b) => { const m = String(w).match(/[가-힣](?=[^가-힣]*$)/); return m && (m[0].charCodeAt(0) - 0xAC00) % 28 === 0 ? b : a; };
  // 결과 화면의 한 문장: 방금 고른 체감으로 다음 시간이 달라진 동작. changes = [[동작 이름, 전 배율, 새 배율]] → '다음엔 브릿지 한 세트를 조금 길게 해요'
  //   동작 이름은 두 가지까지만 적는다: 한쪽(길게 또는 짧게)뿐이면 두 가지, 양쪽이 다 있으면 한 가지씩. 나머지는 '등 N가지는'. 달라진 것이 없으면 ''
  //   짧아진 동작이 모두 '못 끝냄'만큼(15% 넘게) 줄었으면 '더 짧게' (체감 버튼의 글과 같은 말)
  //   '한 세트를'이라고 짚는다(v7.2 검토): 체감은 한 세트의 길이를 바꾸고, 그만큼 세트 수가 줄어 전체는 그대로일 수 있다. 루틴 시트의 '한 세트 9회'와 같은 말이다.
  //   무엇을 넘길지는 seenChanges가 고른다: 다음에 열릴 루틴에서 그 동작의 한 세트가 실제로 달라질 때만 적는다
  function adjustText(changes) {
    const ch = (changes || []).filter(c => c && c[1] > 0 && c[2] > 0 && c[2] !== c[1]), up = ch.filter(c => c[2] > c[1]), dn = ch.filter(c => c[2] < c[1]);
    const max = up.length && dn.length ? 1 : 2;
    const part = (list, word) => {
      if (!list.length) return '';
      const names = list.slice(0, max).map(c => c[0]), last = names[names.length - 1];
      const head = names.length === 2 ? names[0] + josa(names[0], '과', '와') + ' ' + last : last;
      return (list.length > names.length ? `${head} 등 ${list.length}가지는` : head) + ' 한 세트를 ' + word;
    };
    const parts = [part(up, '조금 길게'), part(dn, dn.every(c => c[2] / c[1] <= 0.86) ? '더 짧게' : '조금 짧게')].filter(Boolean);
    return parts.length ? `다음엔 ${parts.join(', ')} 해요` : '';
  }
  // 방금 고른 체감으로 '다음 루틴에서 실제로 달라지는' 동작만 고른다 (v7.2 검토: 배율이 바뀌었다고 모두 적었더니, 다음 날 루틴이 그대로인 동작에도
  //   '조금 길게 해요'라고 했다. 정적 스트레칭은 60초 상한에 닿아 있고, 단순 구성은 몫을 나누다 보면 그대로일 때가 많다)
  //   done 방금 한 루틴(recommend의 결과: steps · level) / nexts 다음에 열릴 루틴들(nextRoutines) / before · after 체감 배율(운동 전 · 후)
  //   방금 한 루틴의 한 세트 분량 — 루틴 시트에 적는 값: 횟수로 하는 동작은 회(SC.repsIn), 그 밖에는 초 — 과 다음 루틴의 것을 견줘,
  //   다음 루틴마다 그 동작이 들어 있고 이 배율이 움직인 쪽으로 달라진 것만 남긴다. 휴식만 달라진 동작 · 세트 수만 달라진 동작 · 다음 루틴에 없는 동작은 적지 않는다
  //   (v7.2 재검토: 전에는 방금 한 루틴을 같은 날 · 같은 기록으로 다시 짜서 견줬다. 일반 구성은 날마다 동작이 바뀌어 적힌 동작의 70%가 다음 날 루틴에 없었고,
  //    단순 구성은 월요일에 묶음과 시간 가중치를 다시 정해 주의 마지막 운동 뒤에는 열에 하나꼴로 어긋났다)
  //   돌려주는 값 [[동작 id, 전 배율, 새 배율]] (루틴 순서대로, 같은 동작은 한 번만)
  function seenChanges(done, nexts, before, after) {
    const p0 = before || {}, p1 = after || {}, out = [], unit = (h, lv) => SC.repsIn(h.id, lv, h.sec) || h.sec;
    if (!done || !Array.isArray(nexts) || !nexts.length) return out;
    for (const x of done.steps) {
      const p = p0[x.id] || 1, q = p1[x.id] || 1;
      if (p === q || out.some(c => c[0] === x.id)) continue;
      if (nexts.every(b => { const y = b.steps.find(h => h.id === x.id); return !!y && Math.sign(unit(y, b.level) - unit(x, done.level)) === Math.sign(q - p); })) out.push([x.id, p, q]);
    }
    return out;
  }
  // 다음에 열릴 루틴들: 방금 한 운동을 기록에 넣은 상태(s: 기록 · 체감 배율 · 난이도 · 구성)로, 같은 시간을 골랐을 때 오늘부터 이레 뒤까지 날마다 추천되는 것.
  //   다음에 여는 때가 운동을 마친 직후일지(홈의 '자세히') 내일일지 사흘 뒤일지는 알 수 없다(월 · 수 · 금에 하는 사람의 금요일 운동 다음은 월요일이다)
  //   → 그 가운데 언제 열어도 맞는 말만 적는다. 일반 구성은 쉰 날수에 따라 동작이 달라져 날마다 짠다. 단순 구성은 한 주 동안 같은 루틴이고
  //   월요일에 묶음과 시간 가중치를 다시 정하므로 주마다 한 번만 짠다(이번 주의 것과 다음 주 월요일의 것). date = 방금 한 운동의 날짜
  const NEXT_DAYS = 7;
  function nextRoutines(s, minutes, date) {
    const all = Array.from({ length: NEXT_DAYS + 1 }, (_, i) => shift(date, i)), simple = s.mode === 'simple'; // recommend와 같은 기준: 'simple'이 아니면 일반
    return all.filter((d, i) => !simple || !i || monOf(d) !== monOf(all[i - 1])).map(d => recommend(recInput(s, minutes, d)));
  }
  // 난이도 설명 줄의 바로 투어 성장: 배율 숫자(golf.js의 LVMUL: 이지 0.85 · 보통 1 · 하드 1.15) 대신 말로. 보통(1배)은 적지 않는다
  const growText = mul => (mul < 1 ? '투어 성장은 조금 천천히' : mul > 1 ? '투어 성장은 조금 빨리' : '');
  Object.assign(SC, { qtyText, josa, adjustText, growText });
  // 홈 그림 줄에만 쓰는 이름(v7.2 검토): 칸(96px)의 두 줄에 안 들어가는 이름은 data.js에 짧은 이름(short)을 적어 둔다 — 다른 화면의 이름은 그대로다.
  //   변형 동작은 제 short만 쓴다(기본 동작의 것을 물려받지 않는다: 이름이 다른 동작이다)
  const stripName = (id, lv) => { const x = exAt(id, lv), s = x.variant && x.short === EX[id].short ? '' : x.short; return s || x.name; };
  Object.assign(SC, { qtyMain, qtyRest, seenChanges, nextRoutines, stripName });
  Object.assign(SC, { SEC_MAX, isStretch, maxSec });

  /* 단계별 보기의 자료와 문구 (화면 없이 시험할 수 있게 여기에 둔다. 그리기와 누르기는 app.js) */
  // 그림 쪽 자료(PoseArt.guide의 결과 g, 없으면 null)를 점검해 단계와 흔한 실수로. n = 그 운동의 설명 줄 수
  //   steps [{ t 멈출 위치(0 시작 자세 ~ 1 끝 자세), cue 짝이 되는 설명 줄, i 그림 쪽 번호(번호 점·실수 그림을 청할 때 쓴다) }] 3개까지
  //   bad [{ i, text 흔한 실수, fix 고치는 법 }] 2개까지 / own 그림 쪽이 준 단계인가
  // 그림 쪽 단계가 없으면(그림 파일 없음 · 빈 목록 · 모양이 틀림) 설명 줄로 만든다: 시작(t 0) · 동작(t 0.5) · 끝(t 1).
  //   lvCue = 그 난이도에서 덧붙는 요령이 마지막 줄에 있는가: 있으면 끝 단계는 그 줄을 가리킨다(그 난이도에서 달라진 점이 단계로 보이게)
  function guideSteps(n, g, lvCue) {
    const list = k => (g && Array.isArray(g[k]) ? g[k].map((v, i) => (v && typeof v === 'object' ? { ...v, i } : null)).filter(Boolean) : []);
    let steps = list('steps').filter(x => typeof x.t === 'number' && x.t >= 0 && x.t <= 1 && Number.isInteger(x.cue) && x.cue >= 0 && x.cue < n).slice(0, 3).map(x => ({ t: x.t, cue: x.cue, i: x.i }));
    const own = steps.length > 0;
    if (!own) steps = [0, 0.5, 1].slice(0, Math.max(0, Math.min(3, n))).map((t, i) => ({ t, cue: i === 2 && lvCue && n > 3 ? n - 1 : i, i }));
    const bad = list('bad').filter(x => typeof x.text === 'string' && x.text && typeof x.fix === 'string').slice(0, 2).map(x => ({ i: x.i, text: x.text, fix: x.fix }));
    return { steps, bad, own };
  }
  // 단계 칩의 이름: 첫 단계가 시작 자세(t 0)이고 그다음부터 끝 자세(t 1)까지 뒤로 돌아가지 않고 갈 때만 시작 · 동작 · 끝.
  //   (0 → 0.5 → 1처럼 가운데서 멈추는 것도, 0 → 1 → 1처럼 '동작'을 그 동작이 끝난 자세로 보여 주는 것도 된다)
  // 그렇지 않으면(버티기처럼 모두 끝 자세에서 보는 단계 · 숙였다 일어서는 순서 · 시작 자세가 두 단계) 이름 없이 번호만 보여 준다(''):
  //   '시작'을 눌렀는데 숙인 자세가 나오거나 '끝'이 돌아오는 중이거나 '동작'이 시작 자세 그대로인 일이 없게
  const LO = 0.05, HI = 0.95;
  const inOrder = steps => steps.length > 0 && steps[0].t <= LO && (steps.length < 2 || steps[steps.length - 1].t >= HI) && steps.every((x, i) => !i || (x.t > LO && x.t >= steps[i - 1].t));
  const stepName = (steps, i) => (!inOrder(steps) ? '' : !i ? '시작' : i === steps.length - 1 ? '끝' : '동작');
  // 그림이 움직이는 동안 밝힐 단계: 구간 sg(0 시작 자세 · 1 가는 중 · 2 끝에서 멈춤 · 3 돌아오는 중) → 단계 번호, 없으면 −1. steps = 단계들([{ t }])
  //   시작 자세에서는 t 0인 첫 단계, 끝에서 멈춘 동안은 t 1인 마지막 단계.
  //   가는 중에는 끝 자세 단계보다 앞에 적힌 사이(0 < t < 1) 단계, 돌아오는 중에는 끝 자세 단계보다 뒤에 적힌 사이 단계(없으면 앞의 사이 단계를 다시).
  //   사이 단계가 없고 끝 자세 단계가 여럿이면(버티기 · 0 → 1 → 1) 가는 중에 그 첫 단계를 밝힌다
  function stepAt(sg, steps) {
    if (!Array.isArray(steps) || !steps.length) return -1;
    const lo = x => x.t <= LO, hi = x => x.t >= HI, idx = steps.map((_, i) => i), mids = idx.filter(i => !lo(steps[i]) && !hi(steps[i])), his = idx.filter(i => hi(steps[i]));
    const top = his.length ? his[his.length - 1] : steps.length, last = a => (a.length ? a[a.length - 1] : -1);
    if (sg === 0) return steps.findIndex(lo);
    if (sg === 2) return last(his);
    if (sg === 1) { const m = mids.filter(i => i < top); return m.length ? m[0] : his.length > 1 ? his[0] : -1; }
    return sg === 3 ? last(mids.filter(i => i > top).length ? mids.filter(i => i > top) : mids) : -1;
  }
  /* 안내 그림의 박자 (그리기는 app.js의 animate · cycle). 박자 = [시작 → 끝, 끝에서 멈춤, 끝 → 시작, 시작에서 숨 고르기](초)
   * 반복 운동은 그 난이도의 템포(exAt.tp) 그대로다. 템포가 없는 운동(버티기 · 스트레칭)은 둘로 나뉜다:
   *   가만히 버티는 동작(figStays) — 기본 박자(TP0)로 시작 → 끝 자세를 보여 준다. 운동 중에는 세트가 시작될 때 한 번만 가서 끝 자세에 머문다:
   *     '45초 유지'라고 적어 놓고 그림이 4.4초마다 자세를 풀었다 잡으면, 그림을 따라 하는 사람은 버티지 않고 오르내린다.
   *     준비 시간 · 세트 사이 · 운동 안내 · 단계별 보기에서는 어떻게 그 자세에 들어가는지 지금처럼 되풀이해 보여 준다
   *   움직이며 버티는 변형(HOLD_MOVE) — 버티는 동안 팔다리를 움직이는 동작이라 운동 중에도 되풀이한다. 그 박자를 여기에 적는다: 설명 글의 초와 그림이 같게
   *     ('한 손씩 3초 떼기'면 그림도 손을 3초 떼고 있는다 · '천천히 돌리기'면 3초에 돌린다). 횟수를 세지 않고 템포 표시도 없다:
   *     시간으로 하는 운동 그대로이고, 추천(시간 배분)과 카메라 인정은 이 값을 보지 않는다 */
  const HOLD_MOVE = { 'bear@hard': [1, 3, 1, 0.5], 'singleLeg@hard': [3, 1, 2, 0.5] };
  const figTp = (id, lv) => exAt(id, lv).tp || HOLD_MOVE[moveKey(id, lv)] || SC.TP0;
  const figStays = (id, lv) => !exAt(id, lv).tp && !HOLD_MOVE[moveKey(id, lv)];
  // 가만히 버티는 동작의 운동 중: 세트가 시작되고 ms가 지났을 때 그림이 끝 자세에 닿아 머무는 중인가 (시작 자세에서 d × 0.75초 숨을 고르고 a초에 간 뒤부터)
  const holdAt = (ms, tp) => ms >= (tp[3] * 0.75 + tp[0]) * 1000;
  // 운동 중 그림의 시계(at, ms)를 남은 시간에서 셈한 지난 시간(base, ms: 1초 단위)에 맞춘다. 1.5초 넘게 어긋났을 때만 base + 0.5초로 옮긴다.
  // 버튼으로 시작하거나 이어 가면 다음 1초 눈금까지 at이 base보다 1초까지 늦는데, 이를 어긋난 것으로 보면 그림이 한 프레임에 1초를 건너뛴다
  // (버티기는 자세에 들어가는 한 번뿐인 움직임이 잘리고, 반복 운동은 첫 반복의 1초를 잃는다)
  const figSync = (at, base) => (at < base - 1500 || at > base + 1500 ? base + 500 : at);
  // 운동을 소개하는 음성. 해 본 동작: 이름 · (보통·하드) 그 난이도의 반복·템포.
  // 새 동작(fresh): 반복·템포 대신 설명의 앞 두 줄(시작 자세 · 움직임)을 읽어 준다 → 긴 준비 시간에 그림을 보며 들을 수 있는 길이
  // 달라진 점(changed): 아는 동작인데 이 난이도에서 하는 법이 달라졌으면 반복·템포 대신 그 요령 한 줄
  // cam 카메라 모드인가: 어느 쪽을 보고 설지('옆모습으로 준비하세요')는 카메라가 있을 때만 뜻이 있다.
  //   설명 줄의 카메라 이야기('카메라에 등을 보이고 서기' · '… 뻗기 (카메라 쪽 다리)')도 카메라 없이 하는 운동에서는 읽지 않는다: 괄호 속이면 괄호만, 줄 전체가 그 이야기면 그 줄을 건너뛰고 다음 줄을 읽는다
  const camFree = cues => cues.map(c => c.replace(/\s*\([^)]*카메라[^)]*\)/g, '')).map(c => c.replace(/^[^,]*카메라[^,]*,\s*/, '').replace(/,[^,]*카메라[^,]*$/, '')).filter(c => c && !/카메라/.test(c));
  function introText(id, lv, sec, fresh, cam, changed) {
    const x = exAt(id, lv), head = `${x.name}. `, view = cam ? `${SC.VIEWS[x.view]}으로 준비하세요. ` : '';
    if (fresh) return `${head}새 동작이에요. ${view}${(cam ? x.cues : camFree(x.cues)).slice(0, 2).join('. ')}.`;
    if (changed && x.cue) return `${head}${view}${LEVELS[x.lv].name}에서 달라진 점. ${x.cue}.`;
    return (head + view + (x.lv === 'easy' ? '' : SC.repText(id, lv, sec).replace(/ · /g, ', ') + '.')).trim();
  }
  // 끊긴 운동 소개를 다시 읽을 때의 짧은 꼴: 준비 중에 일시정지 · 단계별 보기 · 음성 끄기로 소개가 끊겼으면, 이어 갈 때 무슨 운동인지는 다시 말해 준다('두 번째, 글루트 브릿지').
  // 그러지 않으면 이름도 못 들은 운동의 '삼, 이, 일, 시작'을 듣게 된다. n = 몇 번째 운동(1부터)
  const introShort = (n, id, lv) => `${n}번째, ${exAt(id, lv).name}`;
  // 새 동작을 익히는 시간인가: 준비 가운데 보통 준비 시간(T.PREP)보다 많이 남은 앞부분. 이 동안은 카메라 모드에서도 큰 그림을 보여 주고 인식을 기다리지 않는다
  const isLearning = (phase, left) => phase === 'prep' && left > T.PREP;
  // 카메라 모드에서 몸이 인식되기를 기다리는 중인가: 준비·반대쪽 준비 단계이고, 카메라가 켜져 있고(gate) 멈추지 않았고(stalled), 아직 인식되지 않았고(ready), 익히는 시간이 아닐 때
  const isWaiting = ({ gate, stalled, phase, ready, left }) => !!gate && !stalled && (phase === 'prep' || phase === 'switch') && !ready && !isLearning(phase, left);

  /* ---------- 카메라 모드: 바른 동작일 때만 진행 (v7.1) ----------
   * 카메라로 시작한 운동에서 카메라가 켜져 영상이 들어오는 동안에는, 세트가 시간이 아니라 '카메라가 인정한 것'으로만 앞으로 간다.
   * 판정과 셈은 모두 여기서 한다(화면 없이 시험: tests/session.test.js · tests/coach.test.js). app.js는 그 결과를 그대로 적용한다.
   *   time 버티기와 그 밖의 시간 운동(Coach.REPS가 아닌 모든 운동): 인정되는 동안(fb.good)에만 세트 시계가 가고, 남은 시간은 그 시계에서 나온다(세트 시간 − 시계의 초).
   *        인정되지 않는 동안은 세트 시계(그림 · 템포 칩)도 남은 시간도 서 있다가, 다시 인정되면 섰던 자리에서 이어 간다
   *   reps 반복 운동(Coach.REPS): 인정된 반복이 목표(SC.repsIn: 화면 글의 '6회')에 닿으면 세트가 끝난다. 시간이 다 돼도 끝나지 않고, 세트 시계(그림 · 템포 칩)는 메트로놈처럼 계속 돈다
   * 카메라가 꺼졌거나(권한 없음 · 시작 실패 · 끔 · 준비 중) 영상 파일 연습이거나 영상이 5초 넘게 끊겼으면 카메라가 이끌지 않는다(kind null): v7.0처럼 시간대로 간다 → 죽은 카메라에 갇히지 않는다.
   * 사람이 바르게 하지 않는 동안에는 앱이 스스로 넘어가지 않는다(요청 그대로). 빠져나갈 길은 '완료' · '건너뛰기' · 카메라 끄기이고, 오래 서 있으면 그렇게 알려 준다(stallCue) */
  const GATE = { STALE: 1500, DEAD: 5000, FIRST: { time: 3, reps: 2 }, EVERY: 8, OUT: 30 };
  // 카메라가 이 세트를 이끄는가 → 'time' | 'reps' | null
  //   o = { cam 카메라로 시작한 운동인가, state 카메라 상태, file 영상 파일 연습인가, age 마지막 판정(영상 한 장) 뒤로 지난 시간(ms. 아직 한 장도 없으면 Infinity), phase, rep 반복 운동인가, target 목표 반복 수 }
  const gateKind = o => (!!o && !!o.cam && o.state === 'on' && !o.file && o.phase === 'work' && !(o.age > GATE.DEAD) ? (o.rep && o.target > 0 ? 'reps' : 'time') : null);
  // 지금(이 프레임)이 세트를 앞으로 보내는가, 아니라면 왜인가. o = gateKind의 것 + { fb 추적기가 준 마지막 결과, reps 이 세트에서 인정된 반복 수 }
  //   → { kind, go 앞으로 가는가, done (reps) 목표를 채웠는가, undo (time) 세트의 첫머리를 무르는가, rest (time) 자투리에서 쉬는 중인가, why 서 있는 까닭, msg 그때 보여 주고 말할 한 줄(코치가 준 문구 그대로) }
  //   go — time: 지금 인정되는 중(fb.good. 잠깐 풀리거나 가려진 1초는 추적기가 이어 준다) / reps: 그 운동을 하고 있는 중(방향이 맞고, '하고 있지 않다'(good false)가 아님)
  //   undo — 움직임을 보는 시간 운동(오픈북 · 와이퍼 · 네발 회전 · 캣카우)의 세트 첫머리(fb.lead: 첫 움직임이 아직 안 보였다)도 인정되는 동안은 간다: 그림 · 템포 칩 · 세는 말이 '시작'과 함께 출발한다
  //          (첫 움직임이 보일 때까지 세워 두면 '시작'을 듣고 움직인 사람보다 그림과 세는 말이 1.5~2.5초 늦게 출발해 세트 내내 어긋난다).
  //          그 첫머리가 다 가도록 움직임이 없었으면(인정이 풀렸는데 아직 lead) 거기까지 간 것을 무른다: 화면이 세트 시계 · 남은 시간 · 인정된 초를 세트의 처음으로 되돌린다 → 가만히 있는 사람은 1초도 얻지 못한다
  //   why — 'cam' 영상이 잠깐 끊김(1.5초 넘게 새 영상이 없음. 5초를 넘으면 kind가 null이 되어 시간대로 간다) · 'none' 몸이 안 보임 · 'view' 방향이 다름 · 'form' 자세 오류 · 'idle' 동작을 하지 않음 · 'pose' 그 자세가 아님
  //   tail (o.tail) — 움직임을 보는 시간 세트에서 부르는 마지막 반복이 끝난 뒤의 자투리(세트 시계가 cueFin을 지났다): 소리가 "여기까지"라고 했으니 더 움직이라고 하지 않는다.
  //          자세는 그대로인데 움직임만 없는 것(fb.idle 'move' · 방향이 맞고 자세 오류가 없음)은 가는 것으로 본다 → 남은 몇 초가 '동작을 시작해요'에 서지 않는다.
  //          자세가 풀리거나 화면 밖으로 나가면 지금처럼 선다. 거기까지의 시간은 모두 움직여서 인정된 것이다(세트 시계는 인정된 프레임에만 간다)
  function gate(o) {
    const kind = gateKind(o), fb = o && o.fb;
    if (!kind) return { kind: null, go: true, done: false, undo: false, rest: false, why: '', msg: '' };
    const done = kind === 'reps' && o.reps >= o.target;
    if (!fb || fb.wait || fb.note || o.age > GATE.STALE) return { kind, go: false, done, undo: false, rest: false, why: 'cam', msg: '' };
    const rest = kind === 'time' && !!o.tail && !!fb.ok && fb.idle === 'move' && !(fb.errs && fb.errs.length);
    const go = kind === 'time' ? fb.good === true || rest : !!fb.ok && fb.good !== false;
    const why = go ? '' : !fb.ok ? (fb.view === 'none' ? 'none' : 'view') : fb.errs && fb.errs.length ? 'form' : fb.idle ? 'idle' : 'pose';
    return { kind, go, done, undo: kind === 'time' && !go && !!fb.lead, rest, why, msg: go ? '' : fb.msg || '' }; // rest: 자투리에서 쉬는 중이라 가는 것(화면도 '동작을 시작해요'라고 하지 않는다)
  }
  // 세트 시계(ms): 안내 그림 · 템포 칩이 (소리로 세기도) 모두 이 시계 하나를 따른다. at 지금 값, dt 지난 프레임 뒤로 흐른 시간, hold 이 프레임이 세트를 앞으로 보내지 않는가(!gate().go), base 남은 시간에서 셈한 지난 시간(ms)
  //   카메라가 이끌지 않을 때(kind null): 남은 시간(1초 눈금)을 따라간다(figSync) — v7.0 그대로
  //   time: 인정되는 프레임에만 간다. 남은 시간이 이 시계에서 나오므로(creditDue) 남은 시간에 맞추지 않는다. 서 있다가 다시 인정되면 섰던 자리에서 이어 간다
  //   reps: 남은 시간과 상관없이 제 속도로 계속 간다(메트로놈). 일시정지 · 단계별 보기 동안에는 어느 쪽이든 부르지 않는다(서 있다)
  const setClock = (at, dt, kind, hold, base) => (kind === 'reps' ? at + dt : kind === 'time' ? (hold ? at : at + dt) : figSync(at + dt, base));
  // time 세트: 세트 시계가 채운 초 가운데 아직 남은 시간에서 빼지 않은 초의 수 (보통 0 아니면 1). 시계가 1초의 경계를 넘는 프레임에 남은 시간이 1초 준다:
  //   남은 시간 · 끝 3초 소리 · 세트의 끝이 모두 세트 시계와 같은 순간에 온다 (카메라 없는 운동에서 1초 눈금과 그림의 시계가 나란한 것과 같게)
  const creditDue = (at, total, left) => Math.max(0, Math.min(left, Math.floor(at / 1000 + 1e-6) - (total - left)));
  // 세트가 서 있을 때 무엇을 알릴까 → 'tell' 지금 할 일을 낮은 소리와 함께 말하고 크게 보여 준다 · 'out' 빠져나갈 길을 알린다 · null
  //   stall 이어서 서 있은 초 / dry 마지막으로 인정된 뒤(세트가 시작된 뒤) 아무것도 인정되지 않은 초
  //   처음 알리는 때: 버티기는 세트 첫머리에 자세로 들어가는 시간이 있어 3초째, 반복 운동은 추적기가 이미 한 템포를 기다린 뒤라 2초째. 그 뒤로는 8초마다(잔소리가 되지 않게)
  //   30초 동안 아무것도 인정되지 않으면, 그리고 그 뒤 30초마다: '잘 안 되면 완료를 누르거나 카메라를 꺼 주세요'
  //   영상이 잠깐 끊긴 것(why 'cam')과, 몸이 화면 밖이고 자동 일시정지가 곧 맡을 상황(why 'none' · auto)에는 알리지 않는다
  //   빠져나갈 길을 알리기 바로 앞 1초에는 할 일을 알리지 않는다: 그 말이 한두 마디 만에 빠져나갈 길에 끊긴다 (그보다 앞에 시작한 말은 화면이 끝나기를 잠깐 기다려 준다)
  function stallCue({ kind, stall, dry, why, auto }) {
    if (!kind || why === 'cam' || (why === 'none' && auto)) return null;
    if (dry > 0 && dry % GATE.OUT === 0) return 'out';
    const f = GATE.FIRST[kind];
    return stall >= f && (stall - f) % GATE.EVERY === 0 && dry % GATE.OUT !== GATE.OUT - 1 ? 'tell' : null;
  }
  // 카메라가 이끄는 세트의 1초 눈금: 서 있는지를 세고 알릴 것을 정한다. s 지금 상태, g 이 눈금의 판정(gate의 결과)
  //   s = { left 남은 시간(초), dry, stall, told 서 있다고 이미 알렸는가 }
  //   o = { credited 지난 1초 사이에 인정된 것(time: 1초 · reps: 반복)이 있었는가, auto 몸이 화면 밖이면 자동 일시정지가 맡는가 }
  //   → { left, dry, stall, told, cue 'tell' | 'out' | null, chirp 알린 뒤 다시 움직여서 높은 소리를 낼까, end (reps) 목표를 채워 세트가 끝났는가 }
  //   time: 남은 시간은 여기서 건드리지 않는다(세트 시계가 줄인다: creditDue). 세트의 끝도 시계가 정한다
  //   reps: left는 메트로놈의 시간으로만 흐르고(0에서 멈춘다. 카메라가 꺼지면 거기서부터 시간대로) 세트는 목표를 채워야 끝난다
  function gateStep(s, g, o = {}) {
    const reps = g.kind === 'reps', end = reps && !!g.done;
    // 서 있은 초는 눈금에 걸린 영상이 가는 장면이면 0으로 돌아간다. 인정이 1초 눈금에 맞춰 깜박이는 화면(3초에 한 장씩)에서는 그래서 3초째의 알림이 오지 않을 수 있다(재확인에서 드러남. 화면의 한 줄은 뜬다).
    //   '통째로 인정된 1초가 있어야 돌아간다'로 바꿔 보았으나 되돌렸다: 그 무늬는 고쳐지지만 4초 · 8초 무늬는 오히려 조용해지고(알릴 눈금이 가는 장면과 겹치면 8초를 건너뛴다),
    //   대체로 인정되는 사람이 알림을 듣는 일이 늘었다(인정이 5초마다 0.3~1초 끊기는 사람: 세트 10분에 0.6 → 2.5번). 폰에서 실제 끊김을 본 뒤에 다시 다룬다
    const dry = o.credited ? 0 : s.dry + 1, stall = g.go ? 0 : s.stall + 1;
    const cue = end ? null : stallCue({ kind: g.kind, stall, dry, why: g.why, auto: o.auto });
    return { left: reps ? Math.max(0, s.left - 1) : s.left, dry, stall, told: !g.go && (!!s.told || cue === 'tell'), cue, chirp: g.go && !!s.told, end };
  }
  // 세트 하나에서 인정된 시간(초): 기록의 인정 시간(holes[i].v)과 인정 비율(vr)의 바탕.
  //   time: 인정된 초(cs) / reps: 세트 시간 × 인정된 반복 ÷ 목표 (목표를 채운 세트는 걸린 시간과 상관없이 세트 시간 전부). 세트 시간을 넘지 않는다 → 비율은 1을 넘지 않는다
  const setCredit = ({ rep, sec, cs, reps, target }) => Math.max(0, Math.min(sec, rep && target > 0 ? sec * Math.min(1, (reps || 0) / target) : cs || 0));
  // 마지막 세트의 '곧 끝나요': 화면의 '곧 시작 · 미리 준비하세요' 카드는 시간 세트는 남은 10초에, 카메라가 이끄는 반복 세트는 두 번 남았을 때(목표가 2회 이하면 한 번 남았을 때) 켠다.
  // 말은 카메라가 이끄는 반복 세트에서만 짧게 한다('두 번 남았어요'): 그 밖의 세트는 세는 말이 이미 알려 준다('마지막, 올리기' · '십 초' · '오, 사, 삼, 이, 일').
  // 다음 운동은 세트가 끝난 뒤 '수고했어요'에 붙여 알린다(nextSay) — 예전의 '10초 남았어요. 다음은 …'은 4~7초짜리라 마지막 반복의 세는 말과 '마지막'을 덮었다
  const repHintAt = target => Math.max(1, Math.min(2, target - 1));
  const hintHead = k => (k >= 1 ? `${k === 1 ? '한' : '두'} 번 남았어요` : '');
  // 운동 하나를 마쳤을 때의 말. name 다음 운동의 이름(없으면 마지막 운동이었다), view 카메라 모드일 때만: 다음 운동에서 어느 쪽을 보일지('옆모습')
  const nextSay = (name, view) => `수고했어요. ${name ? `다음은 ${name}${view ? `, ${view}이에요` : ''}` : '마지막 운동이었어요'}. 힘들었으면 화면에서 골라 주세요`;

  /* 카메라가 같은 실수를 여러 번 봤을 때의 짧은 안내. 운동별로 가능한 오류만 받는다.
   * 기록에는 영상이나 안내 문구 대신 운동 하나에서 가장 자주 반복한 오류의 코드와 횟수만 둔다. */
  const upright = { upright: '상체를 세워요' }, straight = { round: '등을 곧게 펴요' };
  const FIXES = {
    hipFlexor: upright, splitSquat: upright, hip9090: upright,
    bridge: { arch: '갈비뼈를 내려요' }, plank: { sag: '골반을 말아요', pike: '엉덩이를 조금 낮춰요' },
    bear: { flat: '등을 평평하게 유지해요', hover: '무릎을 살짝 띄워요' }, sidePlank: { hipUp: '골반을 더 들어요' },
    birdDog: { legHigh: '다리는 골반 높이까지만', armHigh: '팔은 어깨 높이까지만' },
    hinge: { squat: '엉덩이를 뒤로 빼요', ...straight }, sldl: straight,
    address: { sway: '골반을 가운데 둬요', head: '머리를 고정해요' },
    pallof: { level: '어깨를 수평으로 맞춰요', rotate: '몸통은 정면을 봐요' },
    singleLeg: { drop: '골반을 수평으로 맞춰요', lean: '상체를 세워요' },
    wgs: { backKnee: '뒷무릎을 펴요' }, wallSit: { sitLower: '무릎을 조금 더 굽혀요' }, wrist: { elbow: '팔꿈치를 펴요' }
  };
  const faultCodes = id => known(id) ? Object.keys(FIXES[id] || {}) : [];
  const validFault = (id, f) => f && Number.isInteger(f.n) && f.n >= 2 && f.n <= 9999 && faultCodes(id).includes(f.code);
  // 운동 중인 실제 카메라 프레임만 넣는다. 0.6초 이상 이어진 오류를 한 번으로 센 뒤,
  // 바르게 돌아온 것도 같은 시간 확인하거나 다음 세트/반대쪽이 돼야 다시 센다.
  function faultWatch(id) {
    const rows = faultCodes(id).map(code => ({ code, n: 0, on: false, from: null }));
    let last = null;
    return {
      nextSet() { for (const r of rows) { r.on = false; r.from = null; } },
      feed(fb, now) {
        const valid = fb && fb.ok && fb.sig >= 2 && !fb.idle && fb.faults;
        for (const r of rows) {
          if (now - last > 1000) r.from = null;
          if (!valid || valid.includes(r.code) === r.on) { r.from = null; continue; }
          if (r.from == null) r.from = now;
          if (now - r.from < 600) continue;
          r.on = !r.on; r.from = null;
          if (r.on) r.n++;
        }
        last = now;
      },
      result() {
        const top = rows.reduce((best, r) => (!best || r.n > best.n) ? r : best, null);
        return top && top.n >= 2 ? { code: top.code, n: top.n } : null;
      }
    };
  }
  // 같은 동작(변형이면 같은 변형)을 끝낸 마지막 한 번만 본다. 교정 없이 끝내면 그 전 실수는 다시 읽지 않는다.
  function postureCue(history, id, lv) {
    const key = moveKey(id, lv);
    for (let i = history.length - 1; i >= 0; i--) {
      const e = history[i], h = e.holes.find(h => h.id === id && done(h));
      if (h && moveKey(id, e.lv) === key) return e.cam && validFault(id, h.fault) ? FIXES[id][h.fault.code] : '';
    }
    return '';
  }
  Object.assign(SC, { faultWatch, postureCue });

  /* ---------- 소리로 세기 (v7.1 · 거꾸로 세기는 v7.3) ----------
   * 화면을 보지 않고도 따라 할 수 있게, 세트 동안 말할 것을 시간표로 만든다. 시간표는 세트 시계(ms) 위에 놓인다: 안내 그림 · 템포 칩과 같은 시계(app.js의 P.at → cycle)라
   * 소리 · 칩 · 그림이 어긋나지 않고, 시계가 서면(일시정지 · 단계별 보기 · 카메라가 인정하지 않는 동안) 세기도 서 있다가 그 자리에서 이어진다. 말하기(우선순위 · 버리기)는 app.js의 Voice.
   * 템포가 있는 운동(이지는 그림의 박자 그대로): 구간이 바뀔 때 그 이름(템포 칩과 같은 이름: 올리기 · 멈춤 · 내리기)과 그 구간이 몇 초인지를 한마디로 말하고, 1초마다 남은 초를 거꾸로 센다
   *   → 3초 구간은 "내리기 삼 · 이 · 일", 2초 구간은 "올리기 이 · 일", 1초 남짓한 구간은 이름만("올리기").
   *   v7.1은 이름 뒤에 '둘, 셋'으로 올려 세었다: 구간이 끝나야 몇 초짜리인지 알 수 있었다(써 본 사람의 말) → v7.3부터 몇 초인지를 먼저 말하고 줄여 센다.
   *   수는 준비의 '삼, 이, 일' · 버티기의 '오, 사, 삼, 이, 일'과 같은 말(일 · 이 · 삼)이다 → 세트에서 듣는 수는 모두 '남은 초'이고, 하나 · 둘은 몇 번째인지(두 번째 · 한 번)에만 쓴다.
   *   이름과 수 사이는 CUE.JOIN 하나로 잇는다('올리기 이'). 구간 이름이 거의 다 '기'로 끝나 '올리기 이'가 붙어 들리면 이것만 쉼표로 바꾼다(수와 그 뒤의 말은 그대로)
   *   몇 초로 세는가(cueN): 그 구간에 놓이는 말의 수 — 이름이 하나, 그 뒤 1초마다 하나씩. 0.6초보다 짧은 구간은 말하지 않고(NAME), 세는 말은 그 뒤로 구간이 0.4초 넘게 남을 때만(KEEP)
   *     → 2.3초 구간은 '이 · 일', 1.5초 구간도 '이 · 일'(마지막 '일' 뒤로 0.5초). 템포 칩도 같은 수를 같은 순간에 보여 준다(chipCount)
   *     세트의 끝이 자르는 구간은 세트에 남는 시간을 그 구간의 길이로 본다(90/90 전환의 마지막 멈춤: 0.5초 남았으면 "멈춤"만, 1.75초 남았으면 "멈춤 이 · 일")
   *   말하는 수는 언제나 그 순간의 남은 초다(cueLeft). 이름을 늦게 말하게 되면(여는 말이 길다 · 멈췄다 이어 간다 · 안내에 가렸다) 그 수가 들릴 때의 남은 초를 말하고(cueNow),
   *     이미 들려준 수는 되풀이하지 않는다(app.js cueFrame) → '내려가기 이' 뒤에 '이'가 또 오거나, 1초밖에 안 남았는데 '삼'을 듣는 일이 없다
   *     시간표의 이름도 앞말이나 안내 뒤에서 0.7초까지 기다렸다 말하게 된다 → 글자는 실제로 말하게 된 때에 정한다(cueSay: 0.7초 늦게 나오는 "내리기 삼"은 "내리기 이"가 된다)
   *   세트의 어디인지: 반복을 시작하는 말에 차례를 붙인다 — "두 번째, 올리기 이" … "마지막, 올리기 이". 첫 반복은 세트를 여는 "시작"이 대신한다("시작, 올리기 이").
   *     차례를 '둘, 올리기'로 부르면 수가 두 가지 뜻으로 들린다 → 차례는 '번째'로 부른다
   *     차례는 그것을 말하는 시간만큼 앞에서(0.8~1.2초) 말하기 시작한다: 구간 이름('올리기')이 구간이 바뀌는 때에 들리게(수는 이름에 이어서). 그 자리와 겹치는 세는 말은 하지 않는다
   *     부르는 반복은 목표 횟수(SC.repsIn: 화면 글의 'N회')까지이고 "마지막"은 그 N번째에 붙는다. 세트 시간이 남아 그림이 한 번 더 가기 시작해도 그 반복은 부르지 않는다:
   *     끝까지 마칠 수 없는 반복이고(마칠 수 있으면 목표가 N+1이다), 화면이 'N회'라고 하는데 소리가 하나 더 세면 어긋난다 → '마지막'을 마친 뒤 남는 몇 초는 조용히 쉰다.
   *     그 마지막 반복이 끝나는 순간(cueFin)에 "여기까지"라고 알려 준다(세트가 2초 넘게 남았을 때: TAIL). 듣기만 하는 사람이 한 번 더 가야 하는지 몰라 머뭇거리지 않게 —
   *     그 뒤의 남은 몇 초는 그림도 그 자리에 머물고(app.js) 템포 칩도 구간을 부르지 않는다. 세트의 길이 · 끝 3초 소리 · 인정은 그대로다
   *   카메라가 이끄는 반복 세트(metro): 차례를 붙이지 않는다(세지도 않은 것을 부르지 않는다). 인정된 순간에 인정된 횟수를 부르고("한 번": repWord), 시간표는 목표를 채울 때까지 메트로놈으로 이어진다
   * 버티기(템포가 없는 운동. 움직이며 버티는 변형 둘도): 시작할 때 "삼십 초 버티기", 남은 시간이 10초 단위일 때 "이십 초" · "십 초", 마지막 5초는 "오, 사, 삼, 이, 일". 10초 이하의 짧은 버티기는 마지막 5초만
   * 세트 앞뒤: 준비 · 반대쪽 준비 · 휴식의 마지막 3초는 "삼, 이, 일"(cueTick), 세트는 "시작"으로 연다(시간표의 첫 말, open. 운동 소개가 아직 읽히는 중이면 끝나기를 기다렸다가: cueOpenAt)
   * 말은 모두 한글로 적는다(숫자로 적으면 읽는 법이 기기마다 다르다) */
  const CUE = { NAME: 600, KEEP: 400, MERGE: 700, LATE: 300, NLATE: 700, MARK: 4, RATE: 1.1, INTRO: 10, RATEW: 4, ALONE: 1000, TAIL: 2000, FIN: '여기까지', JOIN: ' ' };
  const N1 = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉'], N10 = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'];
  const C1 = ['', '한', '두', '세', '네'], S1 = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
  const in99 = n => Number.isInteger(n) && n >= 1 && n <= 99;
  const cntKo = n => (!in99(n) ? '' : n === 20 ? '스무' : N10[Math.floor(n / 10)] + (C1[n % 10] || N1[n % 10])); // '번' 앞의 꼴: 한 · 두 · 세 · 네 · 다섯 · … · 열한 · 스무
  const sinoKo = n => (in99(n) ? (n >= 20 ? S1[Math.floor(n / 10)] : '') + (n >= 10 ? '십' : '') + S1[n % 10] : ''); // 초(남은 초를 세는 말도): 일 · 이 · 삼 · 오 · 십 · 십오 · 삼십 · 사십오
  const ordKo = n => (in99(n) ? (n === 1 ? '첫' : cntKo(n)) + ' 번째' : ''); // 차례: 두 번째 · 세 번째
  const repWord = n => (in99(n) ? cntKo(n) + ' 번' : ''); // 카메라가 인정한 횟수: 한 번 · 두 번
  // 안내로 말할 글을 한글로 옮긴다: 숫자 · 영문 · 기호는 기기의 목소리마다 읽는 법이 달라서('90/90' · '2~3m' · '(월싯)' · '·') 말하기 전에 모두 한글로 적는다. 화면의 글은 그대로 둔다.
  //   괄호와 가운뎃점은 쉼표로(짧게 쉰다), 수는 단위에 맞춰: 번 · 번째 · 시간 · 가지 · 개는 '두 번 · 두 번째 · 한 시간', 그 밖(초 · 분 · 회 · 도 · 점 · 세트 …)은 '삼십 초 · 육 회 · 구십 도'
  //   괄호 바로 뒤에 받침을 타는 조사(을 · 를 · 이 · 가 · 은 · 는 · 과 · 와 · 로 · 으로)가 붙어 있으면 괄호 속은 읽지 않는다: 쉼표로 풀면 조사가 괄호 속 낱말에 붙어 어긋난다('클럽(또는 막대)을' → '클럽, 또는 막대을')
  const sinoAny = n => (n === 0 ? '영' : n > 999 ? String(n) : (n >= 100 ? (n >= 200 ? S1[Math.floor(n / 100)] : '') + '백' : '') + sinoKo(n % 100));
  function spoken(text) {
    return String(text == null ? '' : text)
      .replace(/90\/90/g, '구십 구십')
      .replace(/(\d)~(\d)\s*m(?![A-Za-z])/g, (m, a, b) => `${sinoAny(+a)}${sinoAny(+b)} 미터`)
      .replace(/\s*\([^)]*\)(?=(?:을|를|이|가|은|는|과|와|으로|로)(?![가-힣]))/g, '').replace(/\s*\(([^)]*)\)/g, ', $1').replace(/\s*·\s*/g, ', ')
      .replace(/(\d+)\s*번째/g, (m, n) => ordKo(+n) || m)
      .replace(/(\d+)\s*(번|시간|가지|개)/g, (m, n, u) => (cntKo(+n) ? `${cntKo(+n)} ${u}` : m))
      .replace(/(\d+)\s*cm/g, (m, n) => `${sinoAny(+n)} 센티미터`).replace(/(\d+)\s*m(?![A-Za-z])/g, (m, n) => `${sinoAny(+n)} 미터`)
      .replace(/(\d+)\s*([가-힣])/g, (m, n, u) => `${sinoAny(+n)} ${u}`)
      .replace(/\d+/g, n => sinoAny(+n))
      .replace(/RDL/g, '알디엘').replace(/Y/g, '와이').replace(/[A-Za-z]+/g, '')
      .replace(/[~\/→+%\-]/g, ' ').replace(/\s+/g, ' ').replace(/ ([,.!?])/g, '$1').replace(/,+(?=[.!?])/g, '').trim();
  }
  // 그 말을 하는 데 걸리는 시간의 어림(ms): 글자(음절)마다 0.19초 + 쉼표 · 마침표마다 0.18초. 말이 끝났다는 신호가 오지 않는 기기에서 '아직 말하는 중'을 이것으로 가늠한다(app.js Voice)
  const sayMs = (text, rate = 1) => Math.round((150 + 190 * (String(text).match(/[가-힣0-9]/g) || []).length + 180 * (String(text).match(/[,.·!?]/g) || []).length) / (rate > 0 ? rate : 1));
  // 그 세트의 시간표를 만들 재료. metro = 카메라가 이끄는 반복 세트인가
  //   템포가 있으면 { tp, mv 구간 이름, per, sec, n 목표 횟수, metro }, 없으면(버티기) { tp: null, sec }
  function cueOf(id, lv, sec, metro) {
    const x = exAt(id, lv);
    return x && x.tp && x.mv ? { tp: x.tp, mv: x.mv, per: x.per === 2 ? 2 : 1, sec, n: SC.repsIn(id, lv, sec) || 1, metro: !!metro } : { tp: null, sec };
  }
  // 세트 시계가 from을 지나 to에 닿는 사이(from < at ≤ to, ms)에 말할 것들 (시각 순서)
  //   → [{ at, text, open 세트를 여는 말(안내처럼 꼭 말한다), of 그 말이 속한 구간이 시작되는 시각(to 끝나는 시각), name 그 구간 이름, n 그 구간을 몇 초로 세는가(cueN),
  //        num 이름과 함께 말하는 수(이름만 말하면 1), count 세는 말이 말하는 수(둘 다 그 순간의 남은 초), go 반복을 시작하는 말, r 몇 번째 반복, lead 차례를 말하는 시간, rest 시작 자세의 '멈춤' }]
  function cueWords(o, from, to) {
    if (!o || !(to > from) || !(o.sec > 0)) return [];
    const out = o.tp ? tempoCue(o, from, to) : holdCue(o);
    return out.filter(w => w.at > from && w.at <= to);
  }
  function holdCue(o) {
    const sec = Math.round(o.sec), long = sec > 10 && sec <= 99, out = [{ at: 0, text: long ? `시작, ${sinoKo(sec)} 초 버티기` : '시작', open: true }];
    if (long) for (let r = Math.floor((sec - 1) / 10) * 10; r >= 10; r -= 10) if (sec - r >= CUE.MARK) out.push({ at: (sec - r) * 1000, text: sinoKo(r) + ' 초' }); // 시작하는 말이 끝나기 전의 것은 건너뛴다
    for (let j = Math.min(5, sec - 1); j >= 1; j--) out.push({ at: (sec - j) * 1000, text: S1[j] });
    return out;
  }
  // 구간의 길이(ms) → 그 구간을 몇 초로 세는가: 그 구간에 놓이는 말의 수(이름 하나 + 그 뒤 1초마다 하나씩, 뒤로 구간이 KEEP보다 적게 남는 초는 빼고). 3초 → 3, 2.3초 → 2, 1.5초 → 2, 1.3초 → 1(이름만)
  const cueN = dur => { let n = 1; while (dur - n * 1000 >= CUE.KEEP) n++; return n; };
  // 구간 이름과 남은 초를 한마디로: '내리기 삼'. 1초 남짓이면 이름만
  const cueName = (name, k) => (k >= 2 ? name + CUE.JOIN + sinoKo(k) : name);
  // 구간(의 말 ph: { of, n })에서 세트 시계 at에 남은 초: n에서 시작해 1초가 지날 때마다 하나씩 줄어 1까지. 그 순간 템포 칩이 보여 주는 수와 같다(chipCount)
  const cueLeft = (ph, at) => Math.max(1, (ph.n || 1) - Math.max(0, Math.floor((at - ph.of) / 1000 + 1e-6)));
  // 그 구간의 이름을 세트 시계 at에 말하기 시작하면 함께 말할 수: 이름(과 이음말)을 다 말하고 수가 들릴 때의 남은 초.
  // 제때(구간이 시작될 때) 말하는 이름은 n 그대로다(이름은 길어야 0.83초). 늦게 말하는 이름은 그만큼 줄어든 수를 말한다 → 들리는 수가 그때의 남은 초보다 크지 않다
  const cueNow = (ph, at, pre = '') => cueLeft(ph, at + sayMs(pre + ph.name + CUE.JOIN, CUE.RATE));
  function tempoCue(o, from, to) {
    const [a, b, c, d] = o.tp.map(v => v * 1000), T = a + b + c + d, L = d * 0.75, per = o.per === 2 ? 2 : 1, end = o.metro ? Infinity : o.sec * 1000;
    // 부를 마지막 반복: 목표 횟수(화면 글의 'N회'). 세트 시간이 남아 그림이 한 번 더 가기 시작해도 그 반복은 부르지 않는다(위 설명)
    const m = o.metro ? Infinity : Math.max(1, o.n || 1);
    const out = [{ at: 0, text: '시작', open: true }];
    let prev = out[0];
    const put = w => { out.push(w); prev = w; };
    const k1 = Math.floor(Math.max(0, Math.min(to, end)) / T) + 1;
    // 차례를 붙인 말의 시각은 앞의 말에 달려 있어 처음부터 만든다(어느 구간을 물어도 같은 시각이 나오게). 메트로놈은 끝이 없으니 물은 곳 둘레만
    for (let k = o.metro ? Math.max(0, Math.floor(Math.max(0, from) / T) - 1) : 0; k <= k1; k++) {
      const s = k * T + L;
      // 구간 [시작, 길이, 이름, 몇 번째 반복, 반복을 시작하는 구간인가, 이름을 말할 만큼 긴가]. 시작 자세에서 쉬는 구간은 템포 칩과 같게 1초부터 '멈춤'(그보다 짧으면 칩도 다음 '가기'를 미리 보여 준다)
      const ph = [[s, a, o.mv[0], k * per + 1, true, true], [s + a, b, '멈춤', k * per + 1, false, b >= CUE.NAME], [s + a + b, c, o.mv[1], k * per + per, per === 2, c >= CUE.NAME], [s + a + b + c, d, '멈춤', k * per + per, false, d >= 1000]];
      for (let i = 0; i < 4; i++) {
        const [at, dur, name, r, go, long] = ph[i];
        if (r > m) continue; // 부르지 않는 반복(세트 끝의 자투리)
        // 이 구간의 말: 이름과 몇 초인지를 한마디로("내리기 삼"), 그 뒤 1초마다 남은 초("이" · "일"). said = 이름과 함께 말한 수(그 수와 그보다 큰 수는 다시 세지 않는다. 이름만 말했어도 '일'은 센다)
        // 세트의 끝이 자르는 구간(좌우로 넘기는 동작의 마지막 '멈춤')은 세트에 남는 만큼만 센다: 2초 멈춤이 0.5초 만에 끝나는데 "멈춤 이"라고 하지 않는다(v7.1처럼 "멈춤"만). 템포 칩도 같다(app.js updTempo)
        const n = cueN(Math.min(dur, end - at)), till = at + dur;
        let said = n;
        if (go && r === 1) { // 첫 반복: 세트를 여는 말이 대신한다. 금방(0.7초 안에) 시작하면 한마디로
          // 여는 말은 '시작, '을 먼저 말하느라 수가 늦게(1.0~1.3초 뒤) 들린다: 수는 그때의 남은 초로 말한다(cueNow). 구간이 이미 1초 넘게 갔을 때만 하나 줄고(쉬는 시간 없이 시작하는 긴 이름:
          // '시작, 내려가기 이 · 일'), 그렇게 미리 말한 수는 아래에서 다시 세지 않는다 → 여는 말 바로 뒤의 수가 여는 말에 밀려 버려지는 일이 없다
          if (at < CUE.MERGE) { said = cueNow({ name, n, of: at }, 0, '시작, '); Object.assign(out[0], { text: '시작, ' + cueName(name, said), go: true, r, name, n, of: at, to: till, num: said }); }
          else put({ at, text: cueName(name, n), go: true, r, name, n, of: at, to: till, num: n });
        } else if (go && !o.metro) { // 차례를 붙인다. 차례를 말하는 시간(lead)만큼 앞에서 시작해 구간 이름이 구간이 바뀌는 때에 들리게 한다(수는 이름에 이어서).
          // 그 자리와 0.1초 넘게 겹치는 세는 말과 시작 자세의 '멈춤'은 하지 않는다(차례와 이름이 밀리거나 버려지지 않게). 앞의 구간 이름이 아직 끝나지 않았으면 끝난 뒤에.
          // 빼는 순서는 수부터다: 세는 말 → 그래도 겹치면 앞 구간 이름에 붙인 수('올라오기 이' → '올라오기': 이름은 남는다) → 시작 자세의 '멈춤'. 수를 붙여 말이 길어졌다고 다음 이름이 박자에서 더 밀리지 않는다
          const label = r === m ? '마지막' : ordKo(r), lead = sayMs(label + ',', CUE.RATE), free = () => prev.at + sayMs(prev.text, CUE.RATE) + 60;
          while (free() > at - lead + 100) { // 0.1초까지는 차례를 그만큼 늦춘다
            if (prev.count) { out.pop(); prev = out[out.length - 1]; }
            else if (!prev.open && prev.num > 1) { prev.text = prev.text.slice(0, prev.text.length - cueName(prev.name, prev.num).length) + prev.name; prev.num = 1; }
            else if (prev.rest) { out.pop(); prev = out[out.length - 1]; }
            else break;
          }
          put({ at: Math.min(at, Math.max(at - lead, free())), text: label + ', ' + cueName(name, n), go: true, r, lead, name, n, of: at, to: till, num: n });
        } else if (go || long) put({ at, text: cueName(name, n), r, name, n, of: at, to: till, num: n, ...(go ? { go: true } : {}), ...(i === 3 ? { rest: true } : {}) });
        for (let j = 1; (go || long) && j < n; j++) if (n - j < Math.max(2, said)) put({ at: at + j * 1000, text: sinoKo(n - j), count: n - j, name, n, of: at, to: till });
      }
    }
    // 부르는 마지막 반복이 끝나는 자리(cueFin)부터는 구간을 부르지 않는다(그 반복 뒤 시작 자세의 '멈춤'도). 세트가 2초 넘게 남았으면 그 자리에서 "여기까지"
    const fin = cueFin(o);
    const all = fin < end ? out.filter(w => w.open || w.at < fin) : out;
    if (end - fin >= CUE.TAIL) all.push({ at: fin, text: CUE.FIN, fin: true });
    return all.filter(w => w.open || w.at <= end - CUE.KEEP); // 세트가 끝나기 직전의 말은 하지 않는다
  }
  // 부르는 마지막 반복(목표 횟수 N번째)이 끝나는 때(세트 시계, ms). 그 뒤의 세트 시간은 남는 자투리다: 소리는 "여기까지", 그림은 그 자리에 머문다.
  //   한 바퀴에 한 번 세는 동작은 돌아오기가 끝나는 때(시작 자세). 한 바퀴에 두 번 세는 동작(좌우로 넘기기)은 넘긴 뒤의 멈춤까지가 한 번이다.
  //   템포가 없는 세트(버티기)와 카메라가 이끄는 반복 세트(목표를 채우면 바로 끝난다)에는 없다 → Infinity
  function cueFin(o) {
    if (!o || !o.tp || o.metro) return Infinity;
    const [a, b, c, d] = o.tp.map(v => v * 1000), T = a + b + c + d, L = d * 0.75, m = Math.max(1, o.n || 1);
    return o.per === 2 ? Math.floor((m - 1) / 2) * T + L + a + b + (m % 2 ? 0 : c + d) : (m - 1) * T + L + a + b + c;
  }
  // 세트 시계 at에 말하고 있을(차례를 붙인 말은 곧 시작할) 구간의 말 { of, to, name, n } — 없으면 null.
  // 세는 말을 그 자리부터 다시 시작할 때 쓴다(app.js의 gateUndo): 그 구간의 이름을 아직 들려주지 않은 것으로 두면 다시 움직일 때 이름부터 들린다(cueCatch · cueText)
  const cuePh = (o, at) => (o && o.tp ? cueWords(o, -1, Math.max(0, at)).filter(w => w.of != null && !w.count).pop() || null : null);
  // 세트를 여는 말을 실제로 말하게 된 때(세트 시계 at)의 말 → { text, of 이름을 들려준 구간(없으면 null), to, name, n, num 이름과 함께 말한 수 }
  //   여는 말은 읽고 있는 운동 소개를 끊지 않고 그것이 끝나기를 기다렸다 말한다(app.js) → 세트가 시작되고 조금 지나서 말하게 될 수 있다:
  //   제때(0.3초 안)면 시간표의 첫 말의 구간 그대로('시작, 올리기 이'). 늦었으면 '시작' 뒤에 지금 구간의 이름을 붙이고(그 구간이 0.8초 넘게 남았을 때), 아니면 '시작'만 하고 다음 구간 이름을 기다린다.
  //   이름에 붙이는 수는 어느 쪽이든 그 수가 들릴 때의 남은 초다(cueNow. 1초 남짓이면 이름만): '바로 시작'으로 소개를 끊고 0.25초 늦게 나오는 여는 말은 2초 구간에서 '시작, 올리기'라고 하고
  //   곧이어 제 자리의 '일'이 온다(수가 들릴 때는 1초 남짓 남았다). 버티기는 3초까지는 그대로('시작, 삼십 초 버티기'), 더 늦으면 '시작'만
  function cueOpenAt(o, at) {
    const w0 = cueWords(o, -1, 0)[0], ph = (w, num) => ({ of: w.of, to: w.to, name: w.name, n: w.n, num });
    if (!w0) return { text: '', of: null };
    if (!o.tp) return { text: at <= 3000 ? w0.text : '시작', of: null };
    const cur = at > CUE.LATE ? [w0, ...cueWords(o, 0, at + 2000)].filter(w => w.of != null && !w.count && w.of <= at).pop() : w0.of == null ? null : w0;
    if (!(cur && (cur.to - at >= 800 || !(at > CUE.LATE)))) return { text: '시작', of: null };
    const num = cueNow(cur, Math.max(0, at), '시작, ');
    return { text: '시작, ' + cueName(cur.name, num), ...ph(cur, num) };
  }
  // 그 말을 지금 어떻게 말할까. heard = 이름을 들려준 마지막 구간(그 구간이 시작되는 시각 of. 없으면 null)
  //   세는 말인데 그 구간의 이름을 아직 들려주지 못했으면(안내가 말하는 중이라 버려졌다 · 멈췄다가 이어 간다) 수만 말하지 않고 구간 이름과 함께 말한다(1초 남았으면 이름만):
  //   "두 번 남았어요 … 일, 멈춤 이"가 아니라 "두 번 남았어요 … 올리기, 멈춤 이" — 듣기만 하는 사람이 지금 어느 구간인지 놓치지 않게
  const cueText = (w, heard) => (w && w.count && w.name && heard !== w.of ? cueName(w.name, w.count) : w ? w.text : '');
  // 따라잡기: 지금 구간(ph = 그 구간의 말: { of, to, name, n })의 이름을 아직 들려주지 못했으면, 말할 수 있게 되자마자(안내가 끝남 · 멈췄다가 이어 감) 들려줄 말 → 이름과 그때의 남은 초('내리기 이'. 1초 남짓이면 이름만) 또는 ''
  //   at 세트 시계, next 다음 구간 이름을 말할 시각(없으면 null). 구간이 아직 시작되지 않았거나, 다음 이름까지 1초가 안 남았거나, 그 구간이 0.8초도 안 남았으면(이미 끝난 구간의 이름을 말하게 된다) 그냥 기다린다
  const cueCatch = (ph, heard, at, next) => (ph && ph.name && ph.of != null && heard !== ph.of && at >= ph.of && (next == null || next - at >= 1000) && (ph.to == null || ph.to - at >= 800) ? cueName(ph.name, cueNow(ph, at)) : '');
  // 시간표의 말 w를 실제로 말하게 된 때(세트 시계 at)의 글자와 그 말이 들려주는 수 → { text, num }. 말하지 않을 것이면 text가 ''. heard = 이름을 들려준 마지막 구간, next = 다음 구간 이름을 말할 시각(없으면 null)
  //   구간 이름은 앞말이나 안내 뒤에서 0.7초(NLATE)까지 기다렸다 말한다(app.js Voice.count). 시간표의 글자 그대로 말하면 늦게 나온 "내리기 삼"의 '삼'이 2초 남았을 때 들린다(검토)
  //   → 이름에 붙이는 수는 말하게 된 그때 정한다: 시간표의 수(num)와 그 수가 들릴 때의 남은 초(cueNow) 가운데 작은 것. 제때 말하면 시간표의 글자 그대로다(이름은 길어야 0.83초: 수는 첫 1초 안에 들린다). 이름은 늦어도 버리지 않는다
  //   수만 말할 자리의 말(count): 그 구간의 이름을 들려준 뒤면 수만. 못 들려줬으면 이름과 함께(cueText) — 그 수도 그때의 남은 초이고, 수가 기다려 주는 시간(LATE)을 넘겨 말하게 됐으면 따라잡기와 같은 규칙이다
  //     (cueCatch: 그 구간이 0.8초도 안 남았거나 다음 이름이 1초 안이면 말하지 않는다 — 끝나 가는 구간의 이름이 뒤늦게 나와 다음 이름을 밀어내지 않게)
  function cueSay(w, heard, at, next) {
    if (!w) return { text: '', num: 0 };
    if (w.of == null || !w.name || (w.count && heard === w.of)) return { text: w.text, num: w.count || 0 };
    if (w.count) { const text = at - w.at > CUE.LATE ? cueCatch(w, heard, at, next) : cueName(w.name, cueNow(w, at)); return { text, num: text ? cueNow(w, at) : 0 }; }
    const pre = w.text.slice(0, w.text.indexOf(w.name)), num = Math.min(w.num || 1, cueNow(w, at, pre));
    return { text: pre + cueName(w.name, num), num };
  }
  // 템포 칩의 수: 구간에서 el초 지났고 구간의 길이가 len초일 때 보여 줄 수 = 남은 초. 목소리가 말하는 수와 같다(cueN · cueLeft): 구간이 시작될 때 그 구간의 초에서 출발해 1초가 지날 때마다 하나씩 줄되,
  // 목소리가 세지 않는 자리(그 뒤로 구간이 KEEP보다 적게 남는 초)는 처음부터 세지 않는다 → 3초 구간은 3 · 2 · 1, 2.3초 구간은 2 · 1, 1초 남짓한 구간은 1. 세트의 끝이 자르는 구간은 len에 세트에 남는 시간을 준다(app.js updTempo)
  const chipCount = (el, len) => { const n = Math.max(0, Math.floor(len - CUE.KEEP / 1000 + 1e-6)) + 1; return n - Math.max(0, Math.min(Math.floor(el + 1e-6), n - 1)); };
  // 준비 · 반대쪽 준비 · 휴식의 마지막 3초: 남은 시간이 left초가 된 눈금에 말할 것 → '삼' · '이' · '일' · ''
  const cueTick = (phase, left) => ((phase === 'prep' || phase === 'switch' || phase === 'rest') && left >= 1 && left <= 3 ? S1[left] : '');
  // 운동 소개가 아직 읽히는 중이면 준비의 마지막 3초를 시작하지 않고 기다린다: 소개가 끝난 뒤에 '삼, 이, 일, 시작'이 온다.
  // (아는 동작의 준비는 5초인데 소개는 4~9초가 걸린다 → 세는 말이 소개에 묻혀 버려지고, '시작'이 세트가 시작되고 1~4초 뒤에야 들렸다)
  //   left 남은 시간(4초에서 기다린다: 다음 눈금이 '삼'), guiding 안내를 말하는 중인가, held 이미 기다린 초. INTRO초까지만 기다린다(말이 끝났다는 신호가 안 오는 기기에서도 준비가 끝없이 늘어나지 않게)
  const introWait = ({ phase, left, guiding, held }) => phase === 'prep' && left === 4 && !!guiding && !((held || 0) >= CUE.INTRO);
  // 운동 하나를 마친 뒤의 말('수고했어요. 다음은 …')이 아직 읽히는 중이면, 체감 고르기 화면의 마지막 1초에서 그 말이 끝나기를 기다렸다가 넘어간다 (다음 운동의 소개가 그 말을 끊지 않게. RATEW초까지만)
  const rateWait = ({ left, guiding, held }) => left === 1 && !!guiding && !((held || 0) >= CUE.RATEW);
  // 카메라가 이끄는 반복 세트에서 인정된 횟수('두 번')를 언제 말할까 → 'now' 지금 따로 · 'fold' 지금, 곧 말할 구간 이름과 한마디로('두 번, 올리기') · 'wait' 조금 뒤에 다시 묻는다
  //   세는 말('이, 일') 사이에 끼우지 않는다: 뜻이 다른 두 가지 수가 번갈아 들리면 헷갈린다("이 · 두 번 · 일"). 다음에 말할 것이 세는 말이면 그 구간의 세기가 끝나기를 기다렸다가,
  //   다음 구간 이름까지 1초(ALONE) 넘게 비어 있으면 따로 말하고, 아니면 이름 앞에 붙인다('한 번, 올리기 이': 그 말을 하는 시간 lead만큼 앞에서 시작해 이름이 구간이 바뀌는 때에 들리게)
  //   next 시간표에서 다음에 말할 것({ at, count }. 없으면 null), at 세트 시계, lead 횟수를 말하는 데 걸리는 시간(ms), last 목표를 채운 마지막 횟수인가(곧 세트가 끝나니 바로 말한다)
  const repCue = ({ next, at, lead, last }) => (last || !next ? 'now' : next.count ? 'wait' : next.at - at > CUE.ALONE + lead ? 'now' : next.at - at <= lead + 50 ? 'fold' : 'wait');
  // 지금 세어도 되는가: 멈춰 있을 때(일시정지 · 단계별 보기 · 이어 가기 전의 3초) · 체감을 고를 때 · 끝난 뒤 · 새 동작을 익히는 시간에는 말하지 않는다
  const cueOn = ({ phase, paused, left }) => !paused && (phase === 'work' || ((phase === 'prep' || phase === 'switch' || phase === 'rest') && !isLearning(phase, left)));

  /* ---------- 목소리 고르기 (v7.3) ----------
   * 브라우저가 내주는 목소리 목록(speechSynthesis.getVoices())에서 무엇으로 말할지 정한다. 화면 없이 돌아가는 부분이라 여기에 둔다(tests/session.test.js). app.js의 Voice는 이 결과대로 말하기만 한다.
   * 왜: v7.1은 목록의 첫 한국어 목소리로 말했다. 아이폰은 웹 앱에 처음부터 들어 있는 목소리만 내주고(설정에서 내려받은 목소리는 목록에 없다), iOS 16~18의 한국어 목록은
   *   옛 방식의 합성음(Eloquence: Eddy · Flo · Grandma · Grandpa · Reed · Rocko · Sandy · Shelley)뿐이거나 그것이 맨 앞이라고 한다 → 그 기기에서는 기계음으로 말하게 된다.
   *   평소의 한국어 목소리(Yuna)는 목록에 없을 수 있고, 목소리를 정하지 않고 언어(ko-KR)만 주면 기기가 그 목소리로 말한다고 한다.
   *   (웹의 보고를 읽고 정한 규칙이다. 실제 아이폰에서 목록이 어떤지, 어떻게 들리는지는 확인하지 못했다)
   * 규칙:
   *   한국어 = lang이 ko · ko-KR · ko_KR …. 기계음(robot) = Eloquence(voiceURI에 eloquence가 있거나 괄호 앞의 이름이 위의 여덟 가지) · 장난 목소리(Zarvox 등)
   *   자동(고른 것이 없거나 고른 것이 목록에서 사라졌다): 기계음이 아닌 한국어 목소리 가운데 기기 안의 것 먼저(인터넷이 필요한 것은 뒤) → 음질(프리미엄 > 고품질 > 보통 > compact) → 목록 순서.
   *     그런 목소리가 하나도 없으면 null = 목소리를 정하지 않는다(언어만 ko-KR): 기기의 기본 한국어 목소리가 말한다
   *     그럴 때 must(언어만 준 말에 기기가 응답하지 않았다 · 오류로 답했다: app.js Voice의 안전장치)이면 목록의 첫 한국어 목소리를 준다(기계음이어도: 기계음이 침묵보다 낫다)
   *   고른 목소리(want = 저장된 S.vox)가 목록에 있으면 그대로 쓴다. 기계음이어도 그렇다(직접 고른 것이다)
   *   열쇠(key) = voiceURI, 없으면 이름|언어. 같은 열쇠가 두 번 나오면(사파리) 처음 것만 남긴다. 저장되는 글자라 길이(VOX.MAX)와 글자를 다듬는다(태그로 읽힐 글자는 뺀다)
   * voicePick이 돌려주는 값 { voice 말할 목소리(목록에 있던 그 객체) 또는 null, key 고른 것이 쓰이면 그 열쇠 · 자동이면 '', forced must 때문에 목록의 첫 목소리를 쓰는가,
   *   list 설정 화면에 보여 줄 한국어 목소리 [{ key, label, robot }]: 기계음이 아닌 것 먼저 } */
  // WAIT 언어만 주고 한 말에 아무 신호가 없으면 '기본 목소리가 응답하지 않는다'고 보는 시간(ms) / FIRST 그 화면에서 언어만 주고 처음 말을 건 뒤 이 시간(ms)이 지나기 전에는 그렇게 보지 않는다(첫 말은 목소리를 불러오느라 늦게 시작할 수 있다)
  // FAIL 언어만 주고 한 말에 이 오류가 오면 바로 그렇게 본다(합성을 못 한다는 오류. 그 밖의 오류는 잇달아 두 번) / SAMPLE 설정의 '들어 보기'가 하는 말
  const VOX = { MAX: 200, WAIT: 2000, FIRST: 4000, FAIL: ['synthesis-failed', 'synthesis-unavailable', 'language-unavailable', 'voice-unavailable'], SAMPLE: '올리기 삼, 이, 일. 여기까지',
    ROBOT: ['eddy', 'flo', 'grandma', 'grandpa', 'reed', 'rocko', 'sandy', 'shelley'],
    NOVEL: ['albert', 'bad news', 'bahh', 'bells', 'boing', 'bubbles', 'cellos', 'deranged', 'fred', 'good news', 'hysterical', 'jester', 'junior', 'kathy', 'organ', 'princess', 'ralph', 'superstar', 'trinoids', 'whisper', 'wobble', 'zarvox'] };
  const txt = x => (typeof x === 'string' ? x : '');
  const voxClean = s => txt(s).replace(/[\u0000-\u001f\u007f<>&"'`]/g, '').slice(0, VOX.MAX);
  const okVox = s => (typeof s === 'string' && s === voxClean(s) ? s : ''); // 저장된 선택: 모양이 틀리면 자동('')
  const voiceKo = v => !!v && /^ko([-_]|$)/i.test(txt(v.lang));
  const voiceBase = v => txt(v.name).split(/[(（[]/)[0].trim(); // 괄호 앞의 이름: 'Eddy (한국어(대한민국))' → 'Eddy'
  const voiceKey = v => voxClean(txt(v.voiceURI) || txt(v.name) + '|' + txt(v.lang));
  const voiceRobot = v => /eloquence/i.test(txt(v.voiceURI)) || VOX.ROBOT.includes(voiceBase(v).toLowerCase()) || VOX.NOVEL.includes(voiceBase(v).toLowerCase());
  const voiceTier = v => { const s = txt(v.name) + ' ' + txt(v.voiceURI); return /premium|프리미엄/i.test(s) ? 3 : /enhanced|고품질/i.test(s) ? 2 : /compact/i.test(s) ? 0 : 1; };
  // 목록의 한국어 목소리(목록 순서 그대로, 같은 것은 한 번만). label = 괄호 앞의 이름 + 음질 + 인터넷이 필요한 것은 '온라인'. 같은 이름이 또 나오면 번호를 붙인다
  function voiceList(voices) {
    const out = [], seen = new Set(), names = new Map();
    let all = []; try { all = Array.from(voices || []); } catch (e) {}
    for (const v of all) {
      if (!voiceKo(v)) continue;
      const key = voiceKey(v); if (!key || seen.has(key)) continue;
      seen.add(key);
      const tier = voiceTier(v), local = v.localService !== false;
      let label = (voiceBase(v) || txt(v.name).trim() || '한국어 목소리').slice(0, 40) + (tier === 3 ? ' · 프리미엄' : tier === 2 ? ' · 고품질' : '') + (local ? '' : ' · 온라인');
      const n = (names.get(label) || 0) + 1; names.set(label, n); if (n > 1) label += ' ' + n;
      out.push({ key, label, robot: voiceRobot(v), local, tier, v });
    }
    return out;
  }
  function voicePick(voices, want, must) {
    const all = voiceList(voices), good = all.filter(x => !x.robot), mine = (want && all.find(x => x.key === want)) || null;
    const best = good.slice().sort((a, b) => b.local - a.local || b.tier - a.tier)[0] || null; // 같으면 목록 순서(정렬은 순서를 지킨다)
    const forced = !mine && !best && !!must && all.length > 0, use = mine || best || (forced ? all[0] : null);
    return { voice: use ? use.v : null, key: mine ? mine.key : '', forced, list: good.concat(all.filter(x => x.robot)).map(x => ({ key: x.key, label: x.label, robot: x.robot })) };
  }
  Object.assign(SC, { VOX, voicePick, voiceKey, voiceRobot, okVox });

  /* ---------- 기록(저장 상태)의 모양: 만들기 · 옛 버전 옮기기 · 점검 ----------
   * 화면 없이 돌아가는 부분이라 여기에 둔다(tests/state.test.js). app.js는 읽고 쓰고 그리기만 한다.
   * 저장 상태 S = { v: 3, demo, voice, von, vox, sound, cam, notified, min, level, mode, plan, weekGoals?, bk, up, prog, history[], checks[], profile, golf?, draft?, tip? }
   *   mode 동작 구성('simple' 단순 · 'full' 일반) / tip 한 번 보여 주고 닫는 알림('mode' = 쓰던 사람의 동작 구성이 단순으로 바뀌었다)
   *   bk 마지막으로 백업을 내보내거나 불러온 때(ms) / up 난이도를 올리자는 알림에 '그대로'를 고른 날 (v7.2, 아래 '백업 알림'과 위 '쉬워지면 한 번 알리기')
   *   voice 음성 안내(소리로 세기 포함: v7.1부터 기본으로 켠다) / von 1 = 음성 안내를 기본으로 켜 준 저장본이다.
   *     von이 없는 저장본 · 백업(v7.0까지)은 읽을 때 한 번 켜 주고 von을 적는다. 그 뒤로는 저장된 값 그대로다 → 켜 준 뒤에 끈 것은 꺼진 채로 남는다
   *   vox 고른 목소리의 열쇠(v7.3. '' = 자동: 위 '목소리 고르기'). 없던 저장본은 ''. 이 칸을 모르는 옛 버전이 저장하면 사라진다(다시 자동이 된다: von과 같다) */
  const { MINUTES, REGIONS } = SC;
  const LEGACY = { // v1 기록(코스 이름만 남아 있음)을 운동 목록으로
    pelvis: ['ppt', 'hipFlexor', 'bridge', 'deadbug', 'clamshell', 'birdDog', 'plank', 'catCow', 'child'],
    core: ['catCow', 'ppt', 'deadbug', 'birdDog', 'sidePlank', 'pallof', 'plank', 'bridge', 'child'],
    golf: ['catCow', 'openBook', 'hip9090', 'wgs', 'hinge', 'hipFlexor', 'address', 'wrist', 'child'],
    warmup: ['catCow', 'wgs', 'hinge', 'openBook', 'address', 'wrist'],
    quick: ['hipFlexor', 'deadbug', 'address']
  };
  // 이어 가는 설정: 예시 기록에서 내 기록으로 넘어갈 때, 운동 기록을 지울 때, 저장된 예시 기록을 오늘 기준으로 다시 만들 때 모두 이 목록이다 (+ 바로 투어)
  const PREFS = ['plan', 'min', 'level', 'mode', 'voice', 'vox', 'sound', 'cam', 'profile'];
  const prefsOf = s => { const o = {}; for (const k of PREFS) o[k] = s[k]; if (s.favorites) o.favorites = s.favorites.slice(); if (s.golf) o.golf = s.golf; return o; };
  // 추천 엔진에 넘길 것. 예시 기록(demo)은 내가 한 운동이 아니다: 빈 기록으로 짠다. 시작하면 예시가 지워지므로, 그래야 미리 본 루틴(과 미리 익힌 새 동작)이
  // 내 첫 기록의 루틴과 같고, 단순 구성에서 다음 날에도 같은 주의 같은 동작이 이어진다
  function recInput(s, minutes, today) {
    const mine = s.demo ? { history: [], checks: [], prog: {} } : s;
    return { history: mine.history, checks: mine.checks, prog: mine.prog, minutes, today, target: targetFor(s.profile.birth, +today.slice(0, 4)).t, level: s.level, mode: s.mode, born: s.profile, caddie: s.golf && s.golf.caddie };
  }
  // 두 탭이 같은 설정을 달리 갖고 있을 때: 이 탭에서 마지막으로 맞춘 뒤(base) 바꾼 값이면 이 탭 것(mine), 아니면 그쪽 것(theirs). 값이 없는 것(지운 알림)도 값이다
  const pick3 = (base, mine, theirs) => (mine !== base ? mine : theirs);
  // 백업을 불러올 때의 동작 구성과 알림. m 점검을 마친 백업 상태 / d 백업 원본 / prev 지금 상태
  //   동작 구성이 없는 옛 백업은 지금 고른 구성 그대로. '단순으로 바뀌었어요' 알림은 쓰던 기기에서는 다시 띄우지 않는다(처음 쓰는 기기라면 알린다).
  //   어느 경우든 결과가 단순이 아니면 알림은 남기지 않는다 (일반으로 짠 루틴 위에 '동작 가짓수를 줄였어요'가 뜨지 않게)
  //   음성 안내: 켜 준 적이 없는 옛 백업(von 없음)에는 v7.1에서 고른 값이 없다 → 이 기기에서 지금 고른 값 그대로(껐으면 꺼진 채, 처음 쓰는 기기면 켜짐)
  //   고른 목소리(v7.3): 그 칸이 없는 옛 백업이면 이 기기에서 지금 고른 것 그대로. 있으면 백업의 값(그 기기에 없는 목소리면 자동으로 말한다: voicePick).
  //     칸은 있는데 모양이 틀린 값(글자가 아니다 · 너무 길다 · 쓸 수 없는 글자: 손댄 파일)도 없는 것으로 본다(검토: 숫자면 이 기기의 선택이 남고 너무 긴 글자면 자동으로 바뀌어, 같은 '틀린 값'이 달리 다뤄졌다)
  function importMode(m, d, prev) {
    if (!isMode(d && d.mode)) { m.mode = okMode(prev.mode); if (!prev.demo) delete m.tip; }
    if (m.mode !== 'simple') delete m.tip;
    if (!(d && d.von === 1)) m.voice = !!prev.voice;
    if (!(d && typeof d.vox === 'string' && okVox(d.vox) === d.vox)) m.vox = okVox(prev.vox);
    return m;
  }
  function fresh() {
    return { v: 3, demo: false, voice: true, von: 1, vox: '', sound: true, cam: false, notified: '', min: 30, level: 'normal', mode: 'simple',
      plan: { days: [1, 3, 5], time: '07:30', min: 30, lead: 10, notify: false },
      bk: 0, up: '', // v7.2: bk 마지막으로 백업을 내보낸(또는 불러온) 때(ms, 0 = 한 번도 없음) / up 난이도를 올리자는 알림에 '그대로'를 고른 날('' = 없음)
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
  // dur는 1 이상으로 적는다: 0은 옛 기록의 '모름'이라 공의 상한(golf.js ballsFor)이 걸리지 않는다 — 1초 눈금이 한 번도 돌기 전에 '완료'만 눌러 끝낸 운동이 0초로 적혀 공을 다 받았다(검토)
  function makeEntry(date, rec, res, dur, t, cam) {
    const holes = rec.steps.map((h, i) => ({ id: h.id, sets: h.sets, sec: h.sec, ...res[i] }));
    return { date, t: t || 0, min: rec.min, lv: lvKey(rec.level), cam: !!cam, vr: cam ? camRate(holes) : 0, dur: Math.max(1, Math.round(dur) || 0), holes, load: loadOf(holes) };
  }
  // 중간에 끝난 운동의 기록(나가기 · 끊긴 운동 되살리기). res = 끝낸 운동까지의 결과.
  // 일반 모드: 끝낸 운동까지만 담고 partial로 표시한다. 바로 투어는 그런 기록의 '계획한 운동 수'를 일반 모드의 가짓수(STEPS)로 센다(golf.js ballsFor).
  // 가짓수가 그와 다른 루틴(단순 모드): 계획한 운동을 모두 담고 못 한 운동은 '건너뜀'으로 적는다 → 끝낸 비율(공·성장 점수)이 그대로 맞는다. cut = 중간 종료 표시
  function cutEntry(date, rec, res, dur, t, cam) {
    if (rec.steps.length === STEPS[rec.min]) return Object.assign(makeEntry(date, { ...rec, steps: rec.steps.slice(0, res.length) }, res, dur, t, cam), { partial: true });
    const skip = { d: 2, form: null, reps: null, ...(cam ? { v: 0 } : {}), skip: true };
    return Object.assign(makeEntry(date, rec, rec.steps.map((h, i) => res[i] || skip), dur, t, cam), { cut: true });
  }
  // v1·v2 저장본 → v3 (v7.2의 bk · up은 옛 저장본에 없다: fresh()의 0 · '' 그대로)
  function migrate(s) {
    if (s.v === 3) return s;
    const n = fresh();
    Object.assign(n, { sound: s.sound !== false, cam: !!s.cam, demo: !!s.demo }); // 음성 안내는 켠다(fresh): 켜 준 적이 없는 저장본이다 (아래 readState)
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
  const isBirth = y => Number.isInteger(y) && y >= 1930 && y <= 2015; // 출생 연도 1930~2015
  const okBirth = p => (p && isBirth(p.birth) ? { birth: p.birth, gender: okGender(p) } : null);
  // 프로필: 출생 연도 · 캐릭터 + 출생 연도를 고친 자취(ch: 있을 때만. 모양이 맞는 것만 6개까지, 오래된 것부터)
  function okProfile(p) {
    const o = okBirth(p) || { birth: null, gender: okGender(p) };
    const ch = isObj(p) && Array.isArray(p.ch) ? p.ch.filter(x => isObj(x) && okDate(x.until) && (x.birth === null || isBirth(x.birth))).map(x => ({ until: x.until, birth: x.birth })).sort((a, b) => (a.until < b.until ? -1 : a.until > b.until ? 1 : 0)).slice(-6) : [];
    if (ch.length) o.ch = ch;
    return o;
  }
  const isLevel = l => SC.LEVEL_KEYS.includes(l); // 'constructor'처럼 물려받는 이름이 난이도로 읽히지 않게 (LEVELS[l]로 보면 통과한다)
  const okLevel = l => (isLevel(l) ? l : 'normal'); // 설정의 난이도: 없거나 모르는 값은 보통(기본)
  const isMode = m => m === 'simple' || m === 'full';
  const okMode = m => (isMode(m) ? m : 'simple'); // 설정의 동작 구성: 없거나 모르는 값은 단순(기본)
  // 운동 하나의 결과: d 체감(-1 쉬움 · 0 적당 · 1 힘듦 · 2 못 끝냄) / form 자세 점수 / reps 반복 수 / v 카메라 인정 초 / skip 건너뜀
  function okRes(r, id) {
    if (!isObj(r)) return null;
    const o = { d: [-1, 0, 1, 2].includes(r.d) ? r.d : 0, form: isNum(r.form, 0, 100) ? r.form : null, reps: isNum(r.reps, 0, 9999) ? r.reps : null };
    if (r.v != null) o.v = isNum(r.v, 0, 36000) ? r.v : 0;
    if (r.skip) o.skip = true;
    if (r.pending === true && r.d === 0 && !o.skip) o.pending = true;
    if (!o.skip && o.d < 2 && validFault(id, r.fault)) o.fault = { code: r.fault.code, n: r.fault.n };
    return o;
  }
  function okHole(h) {
    if (!isObj(h) || typeof h.id !== 'string' || !ID_RE.test(h.id) || !isNum(h.sets, 1, 20) || !isNum(h.sec, 1, 900)) return null;
    return { id: h.id, sets: Math.round(h.sets), sec: Math.round(h.sec), ...okRes(h, h.id) };
  }
  function okEntry(e) {
    if (!isObj(e) || !okDate(e.date) || !isNum(e.min, 1, 60) || !Array.isArray(e.holes)) return null;
    const holes = e.holes.map(okHole);
    if (!holes.length || holes.some(h => !h)) return null;
    const o = { date: e.date, t: isNum(e.t, 0, 1e14) ? e.t : 0, min: e.min };
    if (isNum(e.started, 1, 1e14)) o.started = e.started;
    if (isLevel(e.lv)) o.lv = e.lv;
    if (e.cam != null) { o.cam = !!e.cam; o.vr = o.cam && isNum(e.vr, 0, 1) ? e.vr : 0; }
    o.dur = isNum(e.dur, 0, 86400) ? e.dur : 0; o.holes = holes;
    o.load = {};
    if (isObj(e.load)) { for (const r in e.load) if (REGIONS[r] && isNum(e.load[r], 0, 1e6)) o.load[r] = e.load[r]; } else o.load = loadOf(holes);
    if (e.partial) o.partial = true;
    if (e.cut) o.cut = true;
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
  // 주간 목표는 일정에 정한 요일 수다. 저장본에는 목표가 바뀐 주의 월요일과 목표 일수만 둔다.
  // 같은 주 안에서는 마지막 선택이 유효하며, 변경이 없으면 다음 주에도 그 목표를 쓴다.
  const weekGoal = plan => plan.days.length || 3;
  function okWeekGoals(changes) {
    const known = new Map();
    for (const row of changes) {
      if (!isObj(row) || !okDate(row.from) || row.from !== monOf(row.from) ||
          !Number.isInteger(row.goal) || row.goal < 1 || row.goal > 7) continue;
      known.set(row.from, row.goal);
    }
    return [...known.keys()].sort().slice(-9).map(from => ({ from, goal: known.get(from) }));
  }
  function rememberWeekGoal(s, today) {
    if (s.demo) return;
    const from = monOf(today), goal = weekGoal(s.plan);
    // 이번 주와 직전 8주의 목표를 복원하는 데 필요한 변경은 최대 9개다.
    const changes = (s.weekGoals || []).filter(row => row.from < from);
    if (changes[changes.length - 1]?.goal !== goal) changes.push({ from, goal });
    s.weekGoals = changes.slice(-9);
  }
  function weeklyRecap(s, today, did) {
    if (s.demo) return null;
    const current = monOf(today), first = shift(current, -56), active = new Set();
    for (const e of s.history) {
      if (!e.demo && e.date >= first && e.date < current && did(e)) active.add(e.date);
    }
    const weeks = [];
    const changes = s.weekGoals || [];
    let known = 0, met = 0, returns = 0, goal = null, next = 0;
    for (let i = 0; i < 8; i++) {
      const from = shift(first, 7 * i), to = shift(from, 6);
      while (next < changes.length && changes[next].from <= from) goal = changes[next++].goal;
      const days = Array.from({ length: 7 }, (_, k) => active.has(shift(from, k)));
      const count = days.filter(Boolean).length;
      const hit = goal === null ? null : count >= goal;
      const back = hit === true && weeks[i - 1]?.hit === false;
      if (goal !== null) known++;
      if (hit) met++;
      if (back) returns++;
      weeks.push({ from, to, goal, days, count, hit, back });
    }
    return { weeks, known, met, returns };
  }
  Object.assign(SC, { weekGoal, rememberWeekGoal, weeklyRecap });
  // 임시 기록의 v는 전체 저장본의 판과 별개다. v1부터는 계획(동작별 휴식 포함)이 있어 다음 동작의 준비부터 이어갈 수 있다.
  // 진행 중이던 세트, 카메라 스트림, 음성 대기열은 저장하지 않는다. 시간은 완료한 동작까지의 시계만 쓴다.
  function workoutDraft(p, date, res) {
    const steps = p.r.steps.map(({ id, sets, sec, rest }) => ({ id, sets, sec, ...(rest ? { rest } : {}) }));
    return { v: 1, t0: p.t0, date, cam: p.camMode, camOn: p.camMode && p.camState === 'on' && !p.camFile,
      dur: p.act, learned: p.learned, r: { min: p.r.min, level: p.lv, mode: p.r.mode, steps }, res };
  }
  function okDraft(d) {
    if (!isObj(d) || !okDate(d.date) || !isNum(d.t0, 1, 1e14) || !isObj(d.r) || !MINUTES.includes(d.r.min) || !Array.isArray(d.r.steps) || !Array.isArray(d.res)) return null;
    const steps = d.r.steps.map(h => {
      const x = okHole(h);
      if (!x || !Object.prototype.hasOwnProperty.call(EX, x.id)) return null;
      return { id: x.id, sets: x.sets, sec: x.sec, ...(isNum(h.rest, 1, 900) ? { rest: Math.round(h.rest) } : {}) };
    }), res = d.res.map((r, i) => okRes(r, steps[i]?.id));
    if (!steps.length || steps.some(x => !x) || !res.length || res.length > steps.length || res.some(x => !x)) return null;
    if (d.v === 1 && isMode(d.r.mode) && isLevel(d.r.level) && isNum(d.dur, 0, 86400)) {
      return { v: 1, t0: d.t0, date: d.date, cam: d.cam === true, camOn: d.cam === true && d.camOn === true, dur: d.dur,
        learned: isNum(d.learned, 0, d.dur) ? d.learned : 0, r: { min: d.r.min, level: d.r.level, mode: d.r.mode, steps }, res };
    }
    return { t0: d.t0, date: d.date, cam: !!d.cam, dur: isNum(d.dur, 0, 86400) ? Math.round(d.dur) : 0, r: { min: d.r.min, level: lvKey(d.r.level), steps }, res };
  }
  // 옛 계획이거나 밴드가 필요한 동작이 남으면 끝낸 부분만 기록한다. 마지막 체감 입력을 기다리다가 꺼졌으면 모두 끝낸 기록이다.
  const canResume = d => !!d && d.v === 1 && d.res.length < d.r.steps.length && d.r.steps.slice(d.res.length).every(h => SC.canRecommend(h.id));
  const draftEntry = d => (d.v === 1 && d.res.length === d.r.steps.length ? makeEntry : cutEntry)(d.date, d.r, d.res, d.dur, d.t0, d.cam);
  // 끝낸 때(t)는 보상 · 백업에 쓰므로 보존한다. 정상 종료했거나 임시 기록에서 이미 복구한 운동은 시작 시각으로도 알아본다.
  const recorded = (history, t0) => history.some(h => h.started === t0 || h.t === t0);
  // 저장본·백업 → 깨끗한 상태. 바로 기록이 아니거나 쓸 수 있는 운동 기록이 하나도 안 남으면 null.
  // cleanGolf = 바로 투어 상태 점검(Golf.clean). 돌려주는 값 { state, dropped: 모양이 틀려서 뺀 운동·체크 기록 수 }
  function readState(d, cleanGolf) {
    try {
      if (!isObj(d) || !(d.v >= 1 && d.v <= 3) || !Array.isArray(d.history)) return null;
      const m = migrate(d), s = fresh();
      const history = m.history.map(okEntry).filter(Boolean), raw = Array.isArray(m.checks) ? m.checks : [], checks = raw.map(okCheck).filter(Boolean);
      if (m.history.length && !history.length) return null;
      // 음성 안내: 켜 준 적이 없는 저장본(von 없음)은 여기서 한 번 켠다. 켜 준 뒤로는 고른 값 그대로
      Object.assign(s, { demo: !!m.demo, voice: d.von === 1 ? !!m.voice : true, vox: okVox(m.vox), sound: m.sound !== false, cam: !!m.cam, notified: typeof m.notified === 'string' && /^[\w:-]{0,40}$/.test(m.notified) ? m.notified : '',
        min: MINUTES.includes(m.min) ? m.min : s.min, level: okLevel(m.level), mode: okMode(d.mode), plan: okPlan(m.plan), history, checks, profile: okProfile(m.profile) });
      if (Array.isArray(m.favorites)) s.favorites = [...new Set(m.favorites.filter(id => known(id) && !EX[id].retired))];
      if (!s.demo && Array.isArray(m.weekGoals)) s.weekGoals = okWeekGoals(m.weekGoals);
      if (isObj(m.prog)) for (const id in m.prog) if (ID_RE.test(id) && isNum(m.prog[id], 0.1, 10)) s.prog[id] = Math.max(0.6, Math.min(1.6, m.prog[id]));
      s.bk = isNum(m.bk, 1, 1e14) ? Math.round(m.bk) : 0; s.up = okDate(m.up) ? m.up : ''; // v7.2: 백업한 때 · '그대로'를 고른 날 (모양이 틀리면 없는 것으로)
      const g = m.golf != null && cleanGolf ? cleanGolf(m.golf) : null; if (g) s.golf = g;
      const dr = okDraft(m.draft); if (dr && !recorded(history, dr.t0)) s.draft = dr;
      // 동작 구성이 없던 저장본(v7 이전)에 내 운동 기록이 있으면: 단순으로 바뀌었다고 홈에서 한 번 알린다. 확인하기 전에 저장된 알림은 그대로 둔다
      if ((!isMode(d.mode) || d.tip === 'mode') && history.length && !s.demo) s.tip = 'mode';
      return { state: s, dropped: m.history.length - history.length + raw.length - checks.length };
    } catch (e) { return null; }
  }

  /* 월간 운동 리포트. 시작일 기준으로 오늘까지와 지난달 같은 날짜까지(짧은 달은 말일까지)를 견준다.
   * 운동한 날의 기준은 기록 탭에서 넘긴다. 예전 기록의 dur 0은 시간을 모르므로 계획 시간으로 채우지 않는다.
   * 카메라를 중간에 끈 뒤 시간대로 끝내도 cam은 켜진 채로 v 0이 남는다. 자세 점수도 인정 시간도 없으면 미측정이다. */
  const measuredCamera = h => done(h) && isNum(h.v, 0, 36000) && (h.v > 0 || isNum(h.form, 0, 100));
  function monthlyReport(s, today, did = e => e.holes.some(done)) {
    if (s.demo) return null;
    const first = today.slice(0, 8) + '01', last = shift(first, -1);
    const prevEnd = last.slice(0, 8) + (today.slice(8) < last.slice(8) ? today.slice(8) : last.slice(8));
    const mean = values => values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
    function period(to) {
      const from = to.slice(0, 8) + '01';
      const within = e => !e.demo && e.date >= from && e.date <= to;
      const dates = new Set(), camera = [], moves = new Map(), completed = [];
      let seconds = 0;
      for (const e of s.history) {
        if (!within(e) || !did(e)) continue;
        dates.add(e.date);
        if (e.dur > 0) seconds += e.dur;
        for (const h of e.holes) {
          if (!done(h)) continue;
          completed.push(h);
          const scored = isNum(h.form, 0, 100);
          if (e.cam && measuredCamera(h)) camera.push(h);
          if (!scored || EX[h.id].retired) continue;
          const key = moveKey(h.id, e.lv);
          if (!moves.has(key)) moves.set(key, { id: h.id, lv: lvKey(e.lv), scores: [] });
          moves.get(key).scores.push(h.form);
        }
      }
      const indices = s.checks.filter(within).map(alignIndex).filter(Number.isFinite);
      const metrics = { from, to, days: dates.size, minutes: seconds ? Math.round(seconds / 60) : null,
        alignment: mean(indices), camera: camera.length ? Math.round(camRate(camera) * 100) : null };
      return { metrics, moves, completed };
    }
    const now = period(today), prev = period(prevEnd), improved = [];
    let lowest = null, comparable = 0;
    for (const [key, { id, lv, scores }] of now.moves) {
      const score = mean(scores);
      // 과거의 팔로프 기록은 비교에 남기되 다음 집중 동작으로 권하지 않는다.
      if (SC.canRecommend(id) && (!lowest || score < lowest.score)) lowest = { id, lv, score };
      if (!prev.moves.has(key)) continue;
      comparable++;
      const gain = score - mean(prev.moves.get(key).scores);
      if (gain > 0) improved.push({ id, lv, gain });
    }
    improved.sort((a, b) => b.gain - a.gain);
    // 자세 점수의 초록 구간(85점)에 아직 못 미친 동작의 주된 부위. 없으면 단련한 부위 중 시간이 가장 짧은 곳.
    const weak = lowest && lowest.score < 85 ? lowest : null;
    const weights = weak ? EX[weak.id].mus : loadOf(now.completed);
    const region = Object.keys(weights).sort((a, b) => weak ? weights[b] - weights[a] : weights[a] - weights[b])[0];
    return { current: now.metrics, previous: prev.metrics, comparable, improved: improved.slice(0, 2),
      focus: region ? { region, move: weak } : null };
  }
  // 날짜별 운동과 근육 지도를 같은 운동 기준으로 묶는다. 달력은 실제 시간, 부위는 기존 loadOf의 기여도별 환산 시간이다.
  function trainingLog(history, from, to, did) {
    const dates = {}, load = {}, byRegion = {};
    for (const e of history) {
      if (e.date < from || e.date > to || !did(e)) continue;
      const day = dates[e.date] || (dates[e.date] = { entries: [], seconds: 0 });
      day.entries.push(e);
      if (e.dur > 0) day.seconds += e.dur;
      for (const h of e.holes) {
        if (!done(h)) continue;
        const key = moveKey(h.id, e.lv);
        for (const [r, sec] of Object.entries(loadOf([h]))) {
          if (!sec) continue;
          load[r] = (load[r] || 0) + sec;
          const moves = byRegion[r] || (byRegion[r] = {});
          const m = moves[key] || (moves[key] = { id: h.id, lv: lvKey(e.lv), count: 0, seconds: 0 });
          m.count++;
          m.seconds += sec;
        }
      }
    }
    return { dates, load, byRegion };
  }
  Object.assign(SC, { monthlyReport, trainingLog, measuredCamera });

  /* ---------- 백업 알림 (v7.2) ----------
   * 기록은 이 기기에만 있다. 마지막으로 백업을 내보낸 때(S.bk)를 적어 두고, 오래됐으면 결과 화면에 조용한 한 줄로 알린다(어디에 보여 줄지는 app.js):
   *   내보낸 지 30일이 지났거나, 그 뒤로 운동을 20번 했거나, 한 번도 내보내지 않았는데 운동이 20번이 됐을 때. 예시 기록에는 알리지 않는다.
   *   백업을 불러온 날도 '그날의 백업이 있는 것'으로 친다(app.js importBackup이 S.bk를 그날로 적는다).
   * 그 뒤의 운동은 끝낸 시각(e.t)으로 센다: 내보낸 날 그 전에 한 운동은 백업에 들어 있고, 그 뒤에 한 운동은 들어 있지 않다 */
  const BK = { days: 30, works: 20 };
  const dayOf = ms => { const x = new Date(ms); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  // 백업한 때로 믿을 수 있는 값(ms). 없거나 모양이 틀리면 0. 앞날로 적혀 있어도 0(v7.2 검토): 기기 시계가 틀린 채 내보냈거나 손으로 고친 저장본이면
  //   '백업한 지 N일'이 영영 차지 않아 알림이 뜨지 않았다 → 없는 것으로 치고 다시 내보내게 한다(내보내면 그때의 시각으로 고쳐진다)
  const bkAt = (s, now) => (s && isNum(s.bk, 1, 1e14) && s.bk <= now ? s.bk : 0);
  // 돌려주는 값: null(알릴 것 없음) · { never: true, works 운동 횟수 }(한 번도 안 함) · { days 마지막 백업 뒤 며칠, works 그 뒤의 운동 횟수 }
  //   now 지금(ms) / did(e) 운동한 것으로 치는 기록인가 (앱은 바로 투어와 같은 기준을 넘긴다. 안 주면 끝낸 동작이 하나라도 있는 기록)
  function backupDue(s, now, did = e => e.holes.some(h => h.d < 2)) {
    if (!s || s.demo || !Array.isArray(s.history)) return null;
    const list = s.history.filter(did), bk = bkAt(s, now);
    if (!bk) return list.length >= BK.works ? { never: true, works: list.length } : null;
    const d = days(dayOf(bk), dayOf(now)), works = list.filter(e => (e.t || 0) > bk).length;
    return d >= BK.days || (works >= BK.works && d >= 1) ? { days: d, works } : null;
  }
  // 한 번도 적힌 적이 없을 때는 묻는 말로(v7.2 재검토): v7.0까지는 내보낸 때를 적지 않았으므로 '백업한 적이 없어요'라고는 앱이 알 수 없다
  const backupText = b => (!b ? '' : b.never ? '기록을 백업해 둘까요?' : `백업한 지 ${b.days}일`);
  // 두 탭이 저마다 적어 둔 값 합치기: 백업한 때와 '그대로'를 고른 날은 어느 탭에서 했든 나중 것이 맞다. now(ms)를 주면 그보다 앞날인 값은 버린다(틀린 시계로 적힌 값이 이기지 않게)
  const laterMarks = (mine, theirs, now = 1e14) => ({ bk: Math.max(bkAt(mine, now), bkAt(theirs, now)), up: [mine.up, theirs.up].filter(d => okDate(d) && (now >= 1e14 || d <= dayOf(now))).sort().pop() || '' });
  Object.assign(SC, { BK, backupDue, backupText, laterMarks });
  Object.assign(SC, { bkAt });

  /* 카메라 모드의 내 모습 확대 (v7.1): 폰을 2~3m 앞 바닥에 세우면 몸은 영상의 작은 띠일 뿐이다 → 몸이 칸을 채우게 잘라서 키운다.
   * 판정과는 상관없다(보여 주는 것만 바꾼다). 좌표는 모두 영상 기준 0~1(상자) 또는 영상 px(창).
   *   zoomTrack  보이는 관절의 상자를 차분히 따라가는 '둘레'(e): 커질 때는 바로(관절이 잘리지 않게), 줄 때는 천천히.
   *              최근 hold ms 동안 닿았던 곳은 그대로 품는다 → 반복할 때마다 화면이 숨쉬지 않는다(hold는 한 번 반복하는 시간보다 길게 준다).
   *              관절이 떨려도 둘레는 그 자리(DEAD 안쪽의 차이는 좇지 않는다). 몸이 LOST ms 넘게 안 보이면 둘레를 버린다 → 영상 전체
   *   zoomWin    그 둘레에 여백(긴 변의 M)을 두른 것이 칸(aw×ah)에 가득 차게 하는, 영상에서 보여 줄 창. 둘레를 자르는 일은 없다
   *   zoomCss    그 창을 칸에 맞추는 transform 하나 (영상과 뼈대 캔버스에 같은 값 · 거울 포함) */
  const ZOOM = { M: 0.12, MAX: 4, LOST: 1000, HOLD: 6000, EASE: 1200, DEAD: 0.03, TICK: 100, STEP: 500 };
  const c01 = v => Math.max(0, Math.min(1, v));
  // z = 지금까지의 상태(없으면 null) · box = 이 프레임의 상자 [x0, y0, x1, y1] 또는 null(몸이 안 보임) · now(ms) · hold(ms) 닿았던 곳을 품고 있는 시간
  // 돌려주는 값: 새 상태 { e 둘레 또는 null, seen 마지막으로 보인 때, at 마지막으로 셈한 때, hist [[칸 번호, x0, y0, x1, y1], …] 최근에 닿았던 곳(STEP ms 칸마다) }
  function zoomTrack(z, box, now, hold = ZOOM.HOLD) {
    const ok = Array.isArray(box) && box.length === 4 && box.every(v => typeof v === 'number' && Number.isFinite(v)) && box[2] >= box[0] && box[3] >= box[1];
    if (!ok) return z && z.e && now - z.seen < ZOOM.LOST ? { ...z, at: now } : { e: null, seen: 0, at: now, hist: [] };
    const b = box.map(c01), key = Math.floor(now / ZOOM.STEP), keep = Math.max(1, Math.ceil(hold / ZOOM.STEP));
    const hist = (z && z.e ? z.hist : []).filter(h => h[0] > key - keep && h[0] <= key).map(h => h.slice());
    const top = hist[hist.length - 1];
    if (top && top[0] === key) { top[1] = Math.min(top[1], b[0]); top[2] = Math.min(top[2], b[1]); top[3] = Math.max(top[3], b[2]); top[4] = Math.max(top[4], b[3]); }
    else hist.push([key, ...b]);
    if (!z || !z.e) return { e: b, seen: now, at: now, hist };
    // 최근에 닿았던 곳(t): 둘레가 이보다 DEAD 넘게 크면 그 차이를 EASE ms의 빠르기로 줄여 간다
    const t = [1, 2, 3, 4].map(i => (i < 3 ? Math.min : Math.max)(...hist.map(h => h[i])));
    // (남은 차이가 작아지면 1초에 영상의 2%씩 마저 줄이고 선다: 끝없이 조금씩 움직이지 않게)
    const dt = Math.max(0, Math.min(1000, now - z.at)), f = 1 - Math.exp(-dt / ZOOM.EASE);
    const e = z.e.map((v, i) => {
      const s = i < 2 ? 1 : -1, grow = (b[i] - v) * s < 0, d = (t[i] - v) * s - ZOOM.DEAD; // d > 0: 둘레가 닿았던 곳보다 DEAD 넘게 바깥에 있다
      return grow ? b[i] : d > 0 ? v + s * Math.min(d, Math.max(d * f, 0.02 * dt / 1000)) : v;
    });
    return { e, seen: now, at: now, hist };
  }
  // e = 둘레(없으면 영상 전체) · 영상 vw×vh px · 칸 aw×ah px. 돌려주는 값: { k 전체가 보일 때에 견준 배율(1 ~ MAX), x, y, w, h 보여 줄 창(영상 px) }
  // 창은 칸과 같은 비율이다. 영상보다 넓거나 높으면 그쪽은 가운데에 두고(검은 띠), 아니면 영상 밖을 비추지 않게 안쪽으로 당긴다
  function zoomWin(e, vw, vh, aw, ah) {
    const s0 = Math.min(aw / vw, ah / vh);
    let s = s0, cx = vw / 2, cy = vh / 2;
    if (e) {
      const m = ZOOM.M * Math.max((e[2] - e[0]) * vw, (e[3] - e[1]) * vh);
      const x0 = Math.max(0, e[0] * vw - m), y0 = Math.max(0, e[1] * vh - m), x1 = Math.min(vw, e[2] * vw + m), y1 = Math.min(vh, e[3] * vh + m);
      s = Math.max(s0, Math.min(s0 * ZOOM.MAX, aw / Math.max(1e-6, x1 - x0), ah / Math.max(1e-6, y1 - y0)));
      cx = (x0 + x1) / 2; cy = (y0 + y1) / 2;
    }
    const w = aw / s, h = ah / s, pos = (c, win, full) => (win >= full ? (full - win) / 2 : Math.max(0, Math.min(full - win, c - win / 2)));
    return { k: s / s0, x: pos(cx, w, vw), y: pos(cy, h, vh), w, h };
  }
  // 영상과 캔버스는 칸을 가득 채운 상자 안에 전체가 보이게(contain) 놓여 있다. 그 상자의 왼쪽 위를 원점으로 한 transform:
  // 화면의 점 = (tx, ty) + (±k, k) × 상자 안의 점. mirror면 좌우를 뒤집는다(셀카). 돌려주는 값: { k, tx, ty, css }
  function zoomCss(win, vw, vh, aw, ah, mirror) {
    const s0 = Math.min(aw / vw, ah / vh), ox = (aw - vw * s0) / 2, oy = (ah - vh * s0) / 2, k = win.k;
    const tx = mirror ? k * (ox + (win.x + win.w) * s0) : -k * (ox + win.x * s0), ty = -k * (oy + win.y * s0), r = v => Math.round(v * 100) / 100;
    return { k, tx, ty, css: `translate(${r(tx)}px,${r(ty)}px) scale(${r(mirror ? -k : k)},${r(k)})` };
  }
  // 닿았던 곳을 품고 있는 시간(ms): 운동 중에는 한 번 반복하는 시간(tp의 합 초)의 1.25배(적어도 HOLD), 그 밖(자리를 잡는 동안)에는 짧게 — 누우면 곧 누운 몸에 맞춘다
  const zoomHold = (work, cycle) => (work ? Math.max(ZOOM.HOLD, Math.round((cycle || 0) * 1250)) : 2000);
  Object.assign(SC, { ZOOM, zoomTrack, zoomWin, zoomCss, zoomHold });

  Object.assign(SC, { T, TARGET, targetFor, recommend, stepCost, prepSec, fit, holdSec, restOf, goalSec, checkScores, alignIndex, nextProg, lateRate, shift,
    NEW_N, moveKey, doneCount, doneAt, freshOf, isNew, isChanged, planned, durText, guideSteps, stepName, stepAt, figTp, figStays, holdAt, figSync, introText, isLearning, isWaiting,
    GATE, gateKind, gate, stallCue, gateStep, setCredit, setClock, creditDue, repHintAt, hintHead, nextSay,
    CUE, cntKo, sinoKo, ordKo, repWord, spoken, sayMs, cueOf, cueWords, cueFin, cuePh, cueOpenAt, cueText, cueCatch, cueSay, cueN, cueName, cueLeft, cueNow, cueTick, cueOn, chipCount, introWait, rateWait, repCue, introShort,
    PREFS, prefsOf, recInput, pick3, importMode, restIn,
    fresh, planSec, camRate, makeEntry, cutEntry, migrate, readState, workoutDraft, canResume, draftEntry, recorded, bornAt, setBirth, okGender, okLevel, okMode });
})();

{
const SC = window.SC, Coach = window.Coach;
const { EX, GOALS, MINUTES, VIEWS, REGIONS, T, LEVELS, MODES } = SC;
const { fresh, planSec, makeEntry, okGender, okLevel, okMode } = SC; // 기록의 모양(만들기·옮기기·점검)은 session.js
const $ = s => document.querySelector(s);
let KEY = 'baro.v1';
const OLD_KEY = 'swingcore.v1'; // 옛 키는 읽기만 (한 번 옮기고 나면 새 키 사용)
let LOST_KEY = 'baro.lost'; // 읽을 수 없던 저장본의 원본 (덮어쓰기 전에 따로 남겨 둔다)
// 설정 맨 아래 맺음말에 판 이름과 서비스 워커 묶음 번호(sw.js의 baro-vNN)를 함께 적는다.
// 둘 다 배포할 때 손으로 올린다. sw가 sw.js의 NN과 다르면 tests/platform.test.js가 실패한다(--fix는 지문만 맞추고 이 줄은 건드리지 않는다)
const VER = { name: 'v8.41', sw: 69 };
const RATE = [
  { d: -1, name: '쉬움', label: '다음엔 조금 길게' },
  { d: 0, name: '적당', label: '그대로' },
  { d: 1, name: '힘듦', label: '다음엔 조금 짧게' },
  { d: 2, name: '못 끝냄', label: '다음엔 더 짧게' }
];
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
const DAYS_ICS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const GKEYS = ['pelvis', 'mobility', 'strength'];
const LIB = Object.keys(SC.EX).filter(id => !SC.EX[id].retired); // 교체된 운동은 도감에서 숨김

/* ---------- 날짜 ---------- */
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dayOff = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const today = () => ymd(new Date());
const ago = n => ymd(dayOff(-n));
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const mmss = s => Math.floor(s / 60) + ':' + pad(Math.round(s % 60));
const md = s => s.slice(5).replace('-', '/');
const minLabel = m => m === 60 ? '1시간' : m + '분';

/* ---------- 상태 ---------- */
function demo() {
  const s = fresh(); s.demo = true;
  const days = [-12, -10, -9, -7, -5, -4, -3, -2, -1], mins = [30, 10, 30, 10, 30, 30, 10, 30, 30];
  const lvs = ['easy', 'easy', 'normal', 'easy', 'normal', 'normal', 'hard', 'normal', 'hard']; // 이지로 시작해 차츰 올린 예시
  days.forEach((off, k) => {
    const d = ymd(dayOff(off));
    const rec = SC.recommend({ history: s.history, checks: s.checks, prog: s.prog, minutes: mins[k], today: d, level: lvs[k] });
    const cam = k >= 3; // 뒤쪽 예시는 카메라 모드로 한 것처럼 (인정 시간 v)
    const res = rec.steps.map((h, i) => ({
      d: (i * 7 - off) % 5 === 0 ? -1 : (i * 3 - off) % 4 === 0 ? 1 : 0,
      form: Math.min(98, 58 + ((i * 13 - off * 7) % 17 + 17) % 17 + (12 + off) * 2),
      reps: Coach.REPS.includes(h.id) ? 6 + (i % 4) * h.sets : null,
      ...(cam ? { v: Math.round(planSec(h) * Math.min(1, 0.52 + k * 0.04 + (i * 5 + k) % 5 * 0.04)) } : {})
    }));
    res.forEach((r, i) => { s.prog[rec.steps[i].id] = SC.nextProg(s.prog[rec.steps[i].id], r.d); });
    s.history.push(makeEntry(d, rec, res, rec.est, 0, cam));
  });
  s.checks = [
    { date: ago(27), wall: 3, rot: 3, core: 2 }, { date: ago(20), wall: 3, rot: 2, core: 2 },
    { date: ago(13), wall: 2, rot: 2, core: 2 }, { date: ago(6), wall: 2, rot: 2, core: 1 }
  ];
  return s;
}
// 저장 문자열 → 상태. 바로 기록이 아니면 null. 저장된 예시 기록은 오늘 기준으로 다시 만든다(설정과 투어만 이어 감): 며칠 지나도 '이번 주 예시'가 낡지 않게
function parse(raw) {
  let r = null;
  try { r = SC.readState(JSON.parse(raw), Golf.clean); } catch (e) {}
  if (r && r.state.demo) r.state = Object.assign(demo(), SC.prefsOf(r.state));
  // 옛 기록은 이번 주부터만 목표를 안다. 읽기만 한 저장본에는 쓰지 않고 다음 저장 때 반영한다.
  if (r) SC.rememberWeekGoal(r.state, today());
  return r;
}
// lastRaw 마지막으로 읽거나 쓴 저장 문자열 / synced 그때의 운동·체크 기록 열쇠(h · c)와 동작 구성·알림(p): 다른 탭이 그 사이 저장했는지, 이 탭에서 새로 생기거나 바뀐 것이 무엇인지 가려낸다
// lost 저장본을 읽지 못했다(원본은 LOST_KEY에) / newer 더 새 버전이 쓴 저장본이라 이 버전은 덮어쓰지 않는다 / saveBad 마지막 저장이 실패했다 / dry 저장 없이 그려 보기만
let lastRaw = null, synced = { favorites: new Set(), h: new Set(), c: new Set(), p: {} }, lost = false, newer = false, saveBad = false, dry = false;
// 위쪽 알림 줄(renderTop)에 띄울 것: notice 한 번 보고 닫는 알림 / lostSeen '읽지 못했어요'를 확인함
let notice = '', lostSeen = false;
let myT0 = 0; // 이 탭에서 가장 최근에 시작한 운동의 시작 시각 (임시 기록이 누구 것인지 가리는 데 쓴다)
const stash = raw => { try { localStorage.setItem(LOST_KEY, raw); } catch (e) {} };
const hasLost = () => { try { return localStorage.getItem(LOST_KEY) != null; } catch (e) { return false; } };
function load() {
  try {
    if (KEY === 'baro.v1' && !localStorage.getItem(KEY) && localStorage.getItem(OLD_KEY)) { localStorage.setItem(KEY, localStorage.getItem(OLD_KEY)); localStorage.removeItem(OLD_KEY); }
  } catch (e) {}
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) {}
  lastRaw = raw;
  if (raw == null) return demo();
  const r = parse(raw);
  if (r) { // 모양이 틀려 뺀 기록이 있으면 원본을 남겨 두고 알린다
    if (r.dropped) { stash(raw); notice = `읽을 수 없는 기록 ${r.dropped}개는 빼고 열었어요 · 원본은 설정의 기록 관리에서 내보낼 수 있어요`; }
    return r.state;
  }
  // 읽을 수 없는 저장본: 예시 기록으로 덮어쓰기 전에 원본을 따로 남긴다. 더 새 버전이 쓴 것이면 아예 덮어쓰지 않는다
  stash(raw);
  let v = 0; try { v = +JSON.parse(raw).v; } catch (e) {}
  if (v > 3) newer = true; else lost = true;
  return demo();
}
let S = load();
// 투어에서 옷을 입어 볼 때만 임시 팔레트를 쓴다. 백업 복원이나 다른 탭의 저장 뒤에도 최신 설정을 읽는다.
Object.defineProperty(SC, 'look', { get: () => SC.previewLook || S.golf?.look || {} });
const entryKey = e => Golf.entryKey(e);
const markSynced = () => { synced = { days: S.plan.days.join(), favorites: new Set(S.favorites), h: new Set(S.history.map(entryKey)), c: new Set(S.checks.map(c => JSON.stringify(c))), p: { mode: S.mode, tip: S.tip, voice: S.voice, vox: S.vox } }; };
markSynced();
// 기록을 날짜·시각 순서 자리에 끼워 넣는다 (다른 탭의 기록과 합치거나 끊긴 운동을 되살릴 때)
function addEntry(list, e) {
  const i = list.findIndex(h => h.date > e.date || (h.date === e.date && (h.t || 0) > (e.t || 0)));
  if (i < 0) list.push(e); else list.splice(i, 0, e);
}
const tourOpen = () => { const g = $('#golf'); return !!g && !g.hidden; };
// 다른 탭(창)이 그 사이 저장했다: 그쪽 기록을 바탕으로, 이 탭에서 새로 생긴 운동·체크 기록만 얹는다. 설정은 방금 만진 이 탭 것.
// 동작 구성 · 한 번 보는 알림 · 음성 안내 · 고른 목소리만은 이 탭에서 마지막으로 맞춘 뒤 바꿨을 때만 이 탭 것(SC.pick3): 운동 중이던 탭이 그 사이 다른 탭에서 고른 '일반'이나 닫은 알림을 되돌리지 않게,
// 그리고 음성 안내를 한 번 켜 주기만 한 탭(v7.1)이 다른 탭에서 끈 것을 되켜지 않게
// 투어는 그쪽 것(이 탭에서 투어를 열어 두었으면 이 탭 것): 어느 쪽이든 아직 지급 안 된 운동은 다음에 한 번만 지급된다
function mergeExt(raw) {
  const r = parse(raw); if (!r || r.state.demo) return; // 읽을 수 없거나 그쪽이 아직 예시 기록이면 이 탭 것으로
  const E = r.state;
  if (S.demo) { S = E; recCache = null; return; }
  const has = new Set(E.history.map(entryKey));
  // 잠금이 없는 기기에서 두 창이 같은 임시 기록을 이어 했을 때도 먼저 기록한 한 번만 남긴다.
  const settled = P && P.phase !== 'done' && SC.recorded(E.history, P.t0);
  for (const e of S.history) if (!synced.h.has(entryKey(e)) && !has.has(entryKey(e)) && !(settled && e.started === myT0)) addEntry(E.history, e);
  const mine = S.checks.filter(c => !synced.c.has(JSON.stringify(c)));
  if (mine.length) E.checks = E.checks.filter(c => !mine.some(m => m.date === c.date)).concat(mine).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const golf = tourOpen() || !E.golf ? S.golf : E.golf;
  // 끊긴 운동의 임시 기록: 이 탭이 운동 중이면 이 탭 것, 아니면 그쪽 것을 그대로 둔다(그쪽 탭이 운동 중일 수 있다). 이 탭이 방금 지운 제 것이 되살아나지는 않게
  const draft = S.draft && S.draft.t0 === myT0 ? S.draft : E.draft && E.draft.t0 !== myT0 ? E.draft : null;
  const marks = SC.laterMarks(S, E, Date.now()); // 백업한 때와 난이도 알림에 '그대로'를 고른 날: 어느 탭에서 했든 나중 것 (앞날로 적힌 값은 버린다)
  const tip = SC.pick3(synced.p.tip, S.tip, E.tip), prefs = SC.prefsOf(S);
  // 운동 중 다른 탭에서 바꾼 요일과 그 주의 마지막 목표를 되돌리지 않는다.
  if (synced.days === S.plan.days.join()) prefs.plan = { ...prefs.plan, days: E.plan.days };
  // 다른 창에서 별표를 단 동작은 이 창에서 별표를 바꾸지 않은 한 그대로 둔다.
  if (S.favorites || E.favorites) prefs.favorites = LIB.filter(id => SC.pick3(synced.favorites.has(id), !!S.favorites?.includes(id), !!E.favorites?.includes(id)));
  delete prefs.golf; prefs.mode = SC.pick3(synced.p.mode, S.mode, E.mode); prefs.voice = SC.pick3(synced.p.voice, S.voice, E.voice); prefs.vox = SC.pick3(synced.p.vox, S.vox, E.vox);
  S = Object.assign(E, prefs, { notified: S.notified, prog: settled ? E.prog : S.prog }, golf ? { golf } : {});
  if (draft && !SC.recorded(S.history, draft.t0)) S.draft = draft; else delete S.draft;
  if (tip) S.tip = tip; else delete S.tip;
  Object.assign(S, marks);
  recCache = null;
}
// 저장. 돌려주는 값: 저장됐으면 true. 바뀐 것이 없으면 쓰지 않는다(화면을 보기만 해도 다시 쓰는 일이 없게)
function save(expectedRaw, status) {
  if (dry || newer) {
    if (status) status.category = newer ? 'newer_version' : 'storage_error';
    return false;
  }
  try {
    const restoring = expectedRaw !== undefined;
    const cur = restoring ? expectedRaw : localStorage.getItem(KEY);
    if (!restoring && cur != null && cur !== lastRaw) mergeExt(cur);
    SC.rememberWeekGoal(S, today());
    const raw = JSON.stringify(S);
    // 파일 복원은 선택 당시의 저장본만 대체한다. 직렬화 중에 바뀐 기록과도 합치지 않는다.
    if (restoring && localStorage.getItem(KEY) !== expectedRaw) return false;
    if (raw !== cur) localStorage.setItem(KEY, raw);
    lastRaw = raw; markSynced();
    if (saveBad) { saveBad = false; renderTop(); }
  } catch (e) {
    // Never pass an exception, key, value, or stack to analytics.
    if (status) status.category = e?.name === 'QuotaExceededError' ? 'quota_exceeded'
      : e?.name === 'SecurityError' || e?.name === 'NotAllowedError' ? 'storage_blocked' : 'storage_error';
    if (!saveBad) { saveBad = true; renderTop(); }
    return false;
  }
  // A reward or late rating can be the first successful write of the full
  // entry. Only the same in-memory result can settle this outstanding save.
  if (P?.result?.pendingCompletion && S.history.includes(P.result.e)) {
    P.result.pendingCompletion = false;
    P.result.saved = true;
    saveOutcome(true, P.result.e);
  }
  return true;
}
// 예시 기록에서 내 기록으로: 설정·캐릭터·투어는 이어 간다 (운동 시작, '예시 기록 끄기', 첫 주간 체크가 모두 같은 목록)
const keepPrefs = () => SC.prefsOf(S);
function realStart() { if (S.demo) S = Object.assign(fresh(), keepPrefs()); }
let recCache = null;
// 목표 비중: 출생 연도로 나이에 맞춘 추천 비중 (모르면 기본 비중)
const target = () => SC.targetFor(S.profile.birth, new Date().getFullYear());
// 추천: 무엇을 넘기는지는 session.js(SC.recInput: 예시 기록이면 빈 기록으로, 동작 구성 · 난이도 · 나이에 맞춘 비중)
function rec(min) {
  const m = min || S.min;
  const k = [m, S.level, S.mode, S.demo, S.history.length, S.checks.length, today(), JSON.stringify(S.prog), JSON.stringify(S.profile), S.golf && S.golf.caddie].join('|');
  if (!min && recCache && recCache.k === k) return recCache.r;
  const r = SC.recommend(SC.recInput(S, m, today()));
  if (!min) recCache = { k, r };
  return r;
}

/* ---------- 파생 값 ---------- */
const sum = a => a.reduce((x, y) => x + y, 0);
const formOf = e => { const f = e.holes.map(h => h.form).filter(x => x != null); return f.length ? Math.round(sum(f) / f.length) : null; };
const lastCheck = () => S.checks.slice(-1)[0] || null;
const checkDue = () => { const c = lastCheck(); return !c || c.date < ago(6); };
// '운동한 것'의 기준은 바로 투어와 같다: 공을 1개라도 받는 운동. 전부 건너뛰었거나 몇 초 만에 넘기기만 한 기록은
// 연속 일수·주간 목표·운동한 날·총 운동 횟수에 세지 않는다 (앱과 투어의 '이번 주 운동 N일'이 어긋나지 않게)
const didWork = e => Golf.ballsFor(e) > 0;
const workDays = () => new Set(S.history.filter(didWork).map(h => h.date));
function streak() {
  const set = workDays();
  let n = 0, off = set.has(today()) ? 0 : -1;
  while (set.has(ymd(dayOff(off)))) { n++; off--; }
  return n;
}
// '이번 주' = 이번 주 월요일부터 오늘까지 (주간 목표 링·요일 점과 같은 기준)
const monday = () => ago((new Date().getDay() + 6) % 7);
const weekRounds = () => new Set(S.history.filter(h => h.date >= monday() && didWork(h)).map(h => h.date)).size; // 운동한 날 수
const weekMin = () => Math.round(sum(S.history.filter(h => h.date >= monday() && didWork(h)).map(h => h.dur || h.min * 60)) / 60); // 실제로 운동이 흘러간 시간(일시정지 제외)
function regionLoad(from, to) {
  const L = {};
  for (const h of S.history) if (h.date >= from && h.date <= to) for (const r in h.load) L[r] = (L[r] || 0) + h.load[r];
  return L;
}
function goalLoad(from, to) {
  const G = { pelvis: 0, mobility: 0, strength: 0 };
  for (const h of S.history) if (h.date >= from && h.date <= to) { const g = SC.goalSec(h); for (const k in G) G[k] += g[k]; }
  return G;
}

/* ---------- 포즈 그림 ---------- */
const pt = p => p[0].toFixed(1) + ' ' + p[1].toFixed(1);
function frame(ex, t) {
  const o = {};
  for (const k in ex.A) { const a = ex.A[k], b = ex.B[k] || a; o[k] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
  return o;
}
function paths(f) {
  let spine = 'M' + pt(f.H) + ' L' + pt(f.N);
  if (f.M) { const c = [2 * f.M[0] - (f.N[0] + f.P[0]) / 2, 2 * f.M[1] - (f.N[1] + f.P[1]) / 2]; spine += ' Q' + pt(c) + ' ' + pt(f.P); }
  else spine += ' L' + pt(f.P);
  return {
    far: 'M' + pt(f.N) + ' L' + pt(f.E2) + ' L' + pt(f.W2) + ' M' + pt(f.P) + ' L' + pt(f.K2) + ' L' + pt(f.F2),
    near: 'M' + pt(f.N) + ' L' + pt(f.E1) + ' L' + pt(f.W1) + ' M' + pt(f.P) + ' L' + pt(f.K1) + ' L' + pt(f.F1),
    spine, club: f.C ? 'M' + pt(f.W1) + ' L' + pt(f.C) : ''
  };
}
// 가장 많이 움직이는 관절 (화살표로 움직임 방향을 보여줌)
function moveJoint(ex) {
  let best = null, bd = 8;
  for (const k in ex.B) { if (!ex.A[k]) continue; const d = Math.hypot(ex.B[k][0] - ex.A[k][0], ex.B[k][1] - ex.A[k][1]); if (d > bd) { bd = d; best = k; } }
  return best;
}
function arrowPath(a, b) { // 살짝 휜 화살표, 끝을 관절 앞에서 멈춤
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
  const s = [a[0] + ux * 8, a[1] + uy * 8], e = [b[0] - ux * 10, b[1] - uy * 10], c = [(s[0] + e[0]) / 2 - uy * L * 0.25, (s[1] + e[1]) / 2 + ux * L * 0.25];
  return `M${pt(s)} Q${pt(c)} ${pt(e)}`;
}
// 큰 막대 그림이 위쪽 빈 곳을 얼마나 잘라 내는지 (그 운동이 움직이는 범위의 맨 위에서 22만큼 위까지 보인다)
const topY = ex => Math.max(0, Math.min(...[ex.A, ex.B].flatMap(f => Object.values(f).map(q => q[1]))) - 22);
// lv: 난이도. 변형 동작이면 그 자세로 그리고, 큰 그림(live)은 그 난이도의 템포로 움직인다 (없으면 이지 = 기본 동작)
// live: 큰 그림이 놓이는 자리 ('play' 운동 화면 · 'lrn' 익히기 화면). 작은 그림은 false
// bare: 큰 그림을 단계 표시·문구 없이 svg만 (캐릭터 그림을 그리지 못해 그 자리만 막대 그림으로 바꿀 때)
function poseSVG(id, live, lv, bare) {
  const ex = SC.exAt(id, lv), f = frame(ex, live ? 0 : 1), d = paths(f);
  let extra = '';
  if (live) { // 목표 자세(점선 윤곽) + 움직임 화살표
    const g = frame(ex, 1), gd = paths(g), mj = moveJoint(ex);
    extra = `<g class="ghost"><path d="${gd.far}"/><path d="${gd.spine}"/><path d="${gd.near}"/><circle r="9" cx="${g.H[0]}" cy="${g.H[1]}"/></g>`
      + (mj ? `<defs><marker id="ah-${id}" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" class="ahd"/></marker></defs><path class="arrow" d="${arrowPath(ex.A[mj], ex.B[mj])}" marker-end="url(#ah-${id})"/>` : '');
  }
  // 큰 그림은 동작 범위에 맞춰 위쪽 빈 공간을 잘라냄 (누운 동작이 작게 보이지 않게)
  let vb = '0 0 200 130';
  if (live) { const y0 = topY(ex); vb = `0 ${y0} 200 ${130 - y0}`; }
  const svg = `<svg class="pose${live ? ' live' : ''}" data-ex="${id}" data-lv="${ex.lv}" viewBox="${vb}" role="img" aria-label="${ex.name} 동작">
    <rect class="mat" x="14" y="120" width="172" height="5" rx="2"/>${extra}
    <path class="far" d="${d.far}"/><path class="spine" d="${d.spine}"/><path class="near" d="${d.near}"/>
    <path class="club" d="${d.club}"/><circle class="head" r="9" cx="${f.H[0]}" cy="${f.H[1]}"/></svg>`;
  if (!live || bare) return svg;
  return pwrap(svg, ex, live, 200 / (130 - topY(ex)));
}
// 큰 그림의 틀. 막대 그림과 캐릭터 그림이 같은 틀을 쓴다. ar = 그림 상자의 가로÷세로(--ar: 운동 화면은 이 값으로 상자 높이를 정한다)
//   운동 화면('play'): 그림 + 단계(또는 템포) 표시 + 지금 할 것 한 줄. 그림은 누르면 단계별 보기가 열리는 버튼이다.
//     그림 위에는 아무것도 얹지 않는다: '단계별 보기' 표시는 그림 밖(바로 아래 줄의 오른쪽)에 두고, 그것도 누르면 열린다
//   익히기 화면('lrn'): 그림 + 템포 표시(보통·하드의 반복 운동만) + 지금 보는 단계의 설명 한 줄(.lnow: 작은 화면에서도 그림과 설명이 함께 보이게.
//     아래 목록의 같은 줄을 한 번 더 보여 주는 것이라 화면 읽기 프로그램에는 숨긴다). 단계와 설명 목록은 그림 아래에 따로 있다(lrnView)
const pwrap = (fig, ex, at, ar) => (at === 'lrn' ? `<div class="pwrap" style="--ar:${(+ar).toFixed(3)}"><div class="study-stage">${fig}</div>${ex.lv !== 'easy' && ex.tp ? pcap(ex) : ''}<p class="lnow" aria-hidden="true"></p></div>`
  : `<div class="pwrap" style="--ar:${(+ar).toFixed(3)}"><button class="figb" id="figBtn" aria-label="${ex.name} 동작 · 단계별로 보기 (운동은 멈춰요)">${fig}</button><div class="pmeta">${pcap(ex)}<button class="figh" id="figBtn2" tabindex="-1" aria-hidden="true">단계별 보기<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></div><p class="pcue">${ex.cues[0]}</p></div>`);
// 그림 아래 표시: 이지와 버티기 운동은 ① 시작 자세 ② 동작. 가만히 버티는 동작(SC.figStays)은 ② 유지: 운동 중에는 그림이 끝 자세에 머물고 이 칸이 켜져 있다
// 보통·하드의 반복 운동은 템포를 '올리기 2초 · 멈춤 2초 · 내리기 4초'로 보여 주고 지금 구간을 밝힌다 (1초 미만 구간은 생략)
// 그림이 절반 속도로 움직이는 동안(천천히 · 새 동작의 준비)에는 초를 감추고 '천천히'라고 적는다(.half): 4초에 움직이는 그림 옆에 '2초'가 떠 있지 않게.
//   (익히기 화면에서는 '천천히'를 적지 않는다: 바로 아래의 '천천히' 스위치가 말해 준다 — style.css. 운동 화면의 새 동작 준비에서는 이 글이 절반 속도라는 유일한 표시다)
//   그때도 칸의 폭은 그대로다(초까지 적은 글 <i>와 이름만 적은 글 <u>를 한 자리에 겹쳐 두고 하나만 보인다 · '천천히'는 '1/6' 자리(.rs)에 겹친다):
//   새 동작의 준비에서 운동으로 넘어갈 때 줄이 바뀌어 화면이 밀리지 않게
function pcap(ex) {
  if (ex.lv === 'easy' || !ex.tp) return `<div class="pcap"><span class="on">① 시작 자세</span><span>② ${SC.figStays(ex.id, ex.lv) ? '유지' : '동작'}</span></div>`;
  const [a, b, c, d] = ex.tp, same = ex.per === 2 && a === c && b === d; // 좌우로 번갈아 넘기는 동작은 한쪽만 표시 (data-seg = 이 칸이 켜지는 구간들)
  const seg = (same ? [['13', ex.mv[0], a], ['20', '멈춤', b]] : [['1', ex.mv[0], a], ['2', '멈춤', b], ['3', ex.mv[1], c], ['0', '멈춤', d]]).filter(x => x[2] >= 1);
  return `<div class="pcap tp"><i class="rs"><b class="rn" hidden></b><em class="hs">천천히</em></i>${seg.map(([k, n, v]) => `<span data-seg="${k}"><i>${n} <b>${v}초</b></i><u aria-hidden="true">${n}</u></span>`).join('')}</div>`;
}
// 위에서 본 배치도: 매트·사람·폰 위치 (어디에 폰을 둘지)
const FLOOR = ['lie', 'side', 'prone', 'quad'];
function camGuide(id) {
  const ex = EX[id], v = ex.view, floor = FLOOR.includes(ex.pos);
  const ph = { side: [60, 62], front: [112, 32], back: [8, 32] }[v];
  const body = floor ? '<rect class="cg-p" x="34" y="27" width="52" height="11" rx="5.5"/><circle class="cg-p" cx="88" cy="32.5" r="6"/>'
    : '<ellipse class="cg-p" cx="60" cy="32" rx="6" ry="13"/><circle class="cg-h" cx="62" cy="32" r="6"/><path class="cg-h" d="M68 29l5 3-5 3z"/>';
  return `<svg class="cg" viewBox="0 0 120 70" aria-hidden="true"><rect class="cg-mat" x="22" y="18" width="76" height="29" rx="3"/>${body}
    <line class="cg-l" x1="${ph[0]}" y1="${ph[1]}" x2="60" y2="32"/><rect class="cg-ph" x="${ph[0] - 5}" y="${ph[1] - 7}" width="10" height="14" rx="2"/><circle class="cg-lens" cx="${ph[0]}" cy="${ph[1] - 3}" r="1.6"/></svg>`;
}
const camText = id => { const ex = EX[id]; return `폰은 몸 ${{ side: '옆', front: '앞', back: '뒤' }[ex.view]} 2~3m · ${FLOOR.includes(ex.pos) ? '바닥 높이' : '허리 높이'}`; };
const still = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- 캐릭터 그림 ----------
 * 그림 파일(pose-art.js = window.PoseArt)이 있으면 막대 그림 자리에 캔버스를 두고 바로 투어의 캐릭터로 자세를 그린다.
 * 그림 파일이 없거나, 그 운동의 자세가 들어 있지 않거나(has), 그리지 못하면(paint가 false를 주거나 오류) 그 자리는 지금의 막대 그림(poseSVG)이다.
 * 작은 그림(목록·다음 운동): 화면에 보이거나 곧 보일 때 그린다. 테마·성별·크기가 바뀌면 다시 그린다.
 * 큰 그림(운동 안내·운동 중): animate()가 템포에 맞춰 그린다.
 * 그림 쪽과의 약속(pose-art.js '밖에서 쓰는 것'):
 *   · 캔버스는 그림 쪽만 그린다. 앱은 지우거나 덧그리지 않고, 화면에서 빠진 캔버스의 크기를 0으로 줄여 메모리를 돌려줄 뿐이다.
 *   · '같은 장이면 다시 그리지 않기'는 그림 쪽에 맡긴다(같은 캔버스에 같은 인자면 그리지 않고 true). 앱이 따로 기억해 두고 건너뛰지 않는다:
 *     그림 쪽은 캔버스가 새로 잡힌 것(비워짐)을 알아채고 다시 그리지만, 앱이 먼저 건너뛰면 빈 캔버스가 그대로 남는다.
 *   · 큰 그림은 화소 비율 2까지만 쓴다(그림 쪽이 정한다). 안쪽 크기(canvas.width·height)는 앱이 넣지 않는다.
 *   · 앱으로 돌아왔을 때(화면이 꺼졌다 켜짐 · 다른 앱에 다녀옴)는 그림 쪽 기억을 비우고 보이는 그림을 다시 그린다: 그 사이 브라우저가 캔버스를 비웠어도 빈 칸으로 남지 않게. */
const dk = matchMedia('(prefers-color-scheme: dark)');
const artBad = new Set(); // 한 번 그리지 못한 운동(난이도별): 앱을 다시 열 때까지 막대 그림으로 둔다 (캔버스가 떴다가 바뀌는 일을 되풀이하지 않게)
const artKey = (id, lv) => id + '|' + SC.lvKey(lv);
// 캐릭터 그림을 쓰는가. 보이는 그림만 그리는 데 IntersectionObserver를 쓰므로, 그것이 없는 옛 브라우저는 그림 파일이 있어도 막대 그림 그대로
const artOn = () => !!window.PoseArt && typeof window.PoseArt.paint === 'function' && 'IntersectionObserver' in window;
// 이 운동(그 난이도의 변형)을 캐릭터로 그릴 수 있는가
function artHas(id, lv) {
  try { return artOn() && !artBad.has(artKey(id, lv)) && !!window.PoseArt.has(id, SC.lvKey(lv)); } catch (e) { return false; }
}
// 큰 그림 상자의 가로÷세로: 그림 쪽이 권하는 값. 이상한 값이면 작은 그림과 같은 200/130
function figAr(id, lv) { let a = 0; try { a = +window.PoseArt.aspect(id, SC.lvKey(lv), 'live'); } catch (e) {} return a >= 1 && a <= 3 ? a : 200 / 130; }
// 막대 그림이 나오던 모든 자리에서 이것을 부른다: 캐릭터 그림을 그릴 수 있으면 캔버스(같은 role·aria-label), 아니면 막대 그림
// --ar 그림 상자 비율(틀 .pwrap에도 적는다: 운동 화면은 이 값으로 그림 상자 높이를 정한다) / --sr 같은 운동의 막대 그림 비율 (카메라가 켜진 작은 화면의 작은 그림 높이를 정하는 데 쓴다)
// width·height 속성은 상자 비율을 알려 주는 값일 뿐이다(aspect-ratio를 모르는 옛 사파리용). 실제 내부 크기는 그릴 때 그림 쪽이 보이는 크기에 맞춘다
function poseFig(id, live, lv) {
  if (!artHas(id, lv)) return poseSVG(id, live, lv);
  const ex = SC.exAt(id, lv), ar = live ? figAr(id, lv) : 200 / 130;
  const cv = `<canvas class="pose pfig${live ? ' live' : ''}" data-ex="${id}" data-lv="${ex.lv}" width="200" height="${Math.round(200 / ar)}" role="img" aria-label="${ex.name} 동작"${live ? ` style="--ar:${ar};--sr:${(200 / (130 - topY(ex))).toFixed(3)}"` : ''}></canvas>`;
  return live ? pwrap(cv, ex, live, ar) : cv;
}
const figGender = () => (S.profile.gender === 'f' ? 'f' : 'm'); // 설정의 성별, 고르지 않았으면 남
// 그림 둘레가 어두운가: 운동 화면은 기기 테마와 상관없이 늘 어둡다(곧 시작할 '다음 운동' 칸만 밝은 라임색). 그 밖에는 기기 테마를 따른다
const figDark = cv => (cv.closest('.nextup.soon') ? false : cv.closest('.play') ? true : dk.matches);
const figs = new Set(); // 화면에 올린 캔버스 그림
// 그리지 못한 캔버스는 그 자리에서 막대 그림으로 바꾼다
// (흔한 실수 그림은 막대 그림으로 대신할 수 없다: 그림만 빼고 글은 남긴다)
function figFail(cv) {
  const id = cv.dataset.ex, lv = cv.dataset.lv;
  figs.delete(cv);
  if (cv._io) cv._io.unobserve(cv);
  if (cv.dataset.bad != null) cv.remove();
  else { artBad.add(artKey(id, lv)); cv.outerHTML = poseSVG(id, cv.classList.contains('live'), lv, true); }
  cv.width = cv.height = 0;
}
// 작은 그림 한 장 (끝 자세). 같은 테마·성별·크기로 이미 그렸으면 그림 쪽이 그대로 둔다
// data-bad가 붙은 캔버스는 그 운동의 흔한 실수 자세(guide().bad의 그 번호)를 그린다 (그 번호의 실수가 없으면 그림 쪽이 false를 준다 → 그림만 빼고 글은 남긴다)
function figPaint(cv) {
  if (!cv.isConnected || !cv.clientWidth || !cv.clientHeight) return; // 화면에 자리가 없는 캔버스는 그리지 않는다 (figWatch가 자리가 생긴 것만 넘긴다)
  const bad = cv.dataset.bad == null ? null : +cv.dataset.bad;
  let ok = false;
  try { ok = !!window.PoseArt.paint(cv, { id: cv.dataset.ex, lv: cv.dataset.lv, gender: figGender(), kind: 'thumb', dark: figDark(cv), bad }, 1); } catch (e) {}
  if (!ok) figFail(cv);
}
// 큰 그림 한 장: t 위치(0 시작 자세 ~ 1 끝 자세), k 몇 번째 반복인지(0부터), side 좌우 운동의 두 번째 쪽이면 1
// step 단계별 보기에서 고른 단계(그림 쪽 단계 번호: 몸의 그 부위에 번호 점을 찍는다). 고르지 않았으면 null. 번호 점이 화살표·빛에 묻히지 않게 그 장에는 표시(marks)를 끈다
// one 줄어든 움직임에서 보여 주는 멈춘 그림 한 장인가: 그림 쪽이 화살표를 진하게 두고 반대쪽 끝 자세를 윤곽으로 겹쳐, 한 장으로도 어디서 어디로 움직이는지 보인다
// 멈춰 있는 구간처럼 같은 장을 되풀이해 청해도 된다(그림 쪽이 그리지 않고 넘긴다). t는 1/1000까지만: 눈에 보이지 않는 차이로 다시 그리지 않게
function figLive(cv, t, k, side, step = null, one = false, ms = 0) {
  if (!cv.clientWidth || !cv.clientHeight) return; // 자리가 없는 동안(닫히는 시트 등)에는 청하지 않는다: 그림 쪽이 false를 주어 막대 그림으로 바뀌는 일이 없게
  let ok = false;
  // 비교 그림도 같은 시계와 같은 좌우·변형을 쓴다. 두 번째 그림 때문에 시계를 두 번 돌리지 않는다.
  const peer = cv.nextElementSibling, compare = !!peer && peer.classList.contains('compare-pose');
  const id = cv.dataset.ex, lv = cv.dataset.lv, gender = figGender(), dark = figDark(cv), muscles = highlightMuscles;
  const pos = Math.round(t * 1000) / 1000;
  try {
    ok = !!window.PoseArt.paint(cv, { id, lv, gender, kind: 'live', marks: step == null, dark, side, step, still: one, muscles, ms }, pos, k);
    if (ok && compare && !window.PoseArt.paint(peer, { id, lv, gender, kind: 'live', marks: false, dark, side, step, bad: +peer.dataset.bad, compare, ms }, pos, k)) {
      compareMode(cv.closest('.lrn'), false);
    }
  } catch (e) { if (compare) compareMode(cv.closest('.lrn'), false); }
  if (!ok) figFail(cv);
}
// 작은 그림을 언제 그릴지: 지금 화면에 보이는 것은 바로(한 박자 비어 보이지 않게), 곧 보일 것(가장자리에서 240px 안)은 다음 프레임부터 한 장씩, 나머지는 보이려 할 때.
// 지켜보는 눈(IntersectionObserver)은 그림이 든 스크롤 상자마다 하나: 시트, 운동 화면, 홈의 옆으로 넘기는 줄, 그 밖에는 화면
const figIOs = new WeakMap(), NEAR = 240;
function figWatch(cv) {
  const r = cv.getBoundingClientRect(), within = m => r.width && r.bottom > -m && r.top < innerHeight + m && r.right > -m && r.left < innerWidth + m;
  if (within(0)) return figPaint(cv);
  if (within(NEAR)) return figSoon(cv);
  const root = cv.closest('.sheet,.play,.strip');
  let io = figIOs.get(root || document);
  if (!io) figIOs.set(root || document, io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting && e.target.clientWidth) { io.unobserve(e.target); figSoon(e.target); } }, { root, rootMargin: NEAR + 'px' }));
  cv._io = io; io.observe(cv);
}
// 스크롤하다 곧 보일 작은 그림은 한 프레임에 한 장씩 그린다: 한 줄(두세 장)이 한꺼번에 들어와도 느린 기기에서 스크롤이 덜컥거리지 않게.
// 다만 기다리는 사이 이미 화면 안에 들어온 것은 그 프레임에 모두 그린다: 세게 넘겨도 빈 칸이 눈에 보이지 않게 (한 장씩은 아직 화면 밖에 있는 것만)
const figQ = []; let figQOn = false;
function figSoon(cv) { figQ.push(cv); if (!figQOn) { figQOn = true; requestAnimationFrame(figDrain); } }
function figDrain() {
  let one = false; // 화면 밖의 것을 이번 프레임에 한 장 그렸는가
  for (let i = 0; i < figQ.length;) {
    const cv = figQ[i], r = cv.getBoundingClientRect(), seen = r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    if (!seen && one) { i++; continue; }
    figQ.splice(i, 1); figPaint(cv); if (!seen) one = true;
  }
  if (figQ.length) requestAnimationFrame(figDrain); else figQOn = false;
}
// 화면을 그린 뒤에 부른다: 새로 들어온 캔버스를 맡고, 화면에서 빠진 캔버스는 메모리를 돌려준다(크기 0). 큰 그림이 빠졌으면 그림 쪽 캐시도 비운다
function figScan() {
  if (!figs.size && !artOn()) return;
  let gone = false;
  for (const cv of figs) if (!cv.isConnected) { figs.delete(cv); gone = gone || cv.classList.contains('live'); if (cv._io) cv._io.unobserve(cv); cv.width = cv.height = 0; }
  for (const cv of document.querySelectorAll('canvas.pfig:not([data-on])')) { cv.dataset.on = 1; figs.add(cv); if (!cv.classList.contains('live')) figWatch(cv); }
  if (gone) figFree();
}
// 그림 쪽 캐시 비우기: 큰 그림이 화면에 없고 운동 중도 아닐 때만 (운동 안내를 닫았을 때, 운동 화면에서 나왔을 때, 도감을 접었을 때)
function figFree() { if (!artOn() || P || document.querySelector('canvas.pfig.live')) return; try { window.PoseArt.free(); } catch (e) {} }
// 테마·성별·화면 크기가 바뀌었다: 작은 그림은 보이는 것부터 다시, 큰 그림은 다음 프레임에 다시 (바뀐 것이 없는 그림은 그림 쪽이 그대로 둔다)
// again: 앱으로 돌아왔다 → 그림 쪽 기억을 비워 모든 그림을 새로 그리게 한다 (뒤에 가 있는 동안 브라우저가 캔버스를 비웠을 수 있다. 비워진 것을 그림 쪽이 늘 알아채지는 못한다)
function heroPaint() {
  const cv = $('#heroAvatar');
  if (cv && window.GolfArt?.paintAvatar) try { cv.hidden = false; cv.hidden = !window.GolfArt.paintAvatar(cv, figGender(), true); } catch (e) { cv.hidden = true; }
}
function figRefresh(again) {
  heroPaint();
  if (!figs.size) return;
  if (again === true) try { window.PoseArt.free(); } catch (e) {}
  for (const cv of figs) if (cv.isConnected && !cv.classList.contains('live')) figWatch(cv);
  animKick();
}
let figT = 0;
const figLater = () => { clearTimeout(figT); figT = setTimeout(figRefresh, 150); }; // 창 크기를 끄는 동안 되풀이해 그리지 않게
addEventListener('resize', figLater); addEventListener('orientationchange', figLater);
try { dk.addEventListener('change', () => figRefresh()); } catch (e) { try { dk.addListener(() => figRefresh()); } catch (x) {} } // 옛 사파리는 addListener
// 안내 그림은 그 운동·난이도의 박자 tp = [A→B, B에서 멈춤, B→A, A에서 숨 고르기](초)로 움직인다 (SC.figTp: 반복 운동은 그 난이도의 템포).
// 제 템포가 없는 동작(버티기와 이지의 대부분)은 4.4초 주기(SC.TP0): 시작 자세 멈춤 → 동작 → 끝에서 멈춤 → 돌아오기. 이지에도 제 템포로 움직이는 동작이 다섯 있다(90/90 벽 호흡 · 슬로우 리버스 크런치 등)
// 가만히 버티는 동작(SC.figStays)은 운동 중에 되풀이하지 않는다: 세트가 시작될 때 시작 → 끝으로 한 번 가고 끝 자세에 머문다 (session.js '안내 그림의 박자')
// 돌려주는 값 [위치 0~1, 구간(0 시작 자세 / 1 가는 중 / 2 끝에서 멈춤 / 3 돌아오는 중)]
const ease = x => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, x)))) / 2;
function cycle(ms, tp) {
  const [a, b, c, d] = tp, lead = d * 0.75, u = (ms / 1000) % (a + b + c + d);
  if (u < lead) return [0, 0];
  if (u < lead + a) return [ease((u - lead) / a), 1];
  if (u < lead + a + b) return [1, 2];
  if (u < lead + a + b + c) return [1 - ease((u - lead - a - b) / c), 3];
  return [0, 0];
}
// 이 루프는 움직일 것이 있을 때만 돈다: 운동 중이거나 화면에 큰 안내 그림(.pose.live: 막대 그림 svg 또는 캐릭터 그림 canvas)이 있을 때.
// 홈·기록·투어처럼 움직일 것이 없으면 멈춰 있다가, 시트를 열거나 운동을 시작하면 animKick()으로 다시 돈다 (가만히 둔 화면에서 초당 60번 깨어나지 않게)
let lastTs = 0, lastDt = 0, animOn = false, animRaf = 0; // lastDt 지난 프레임 뒤로 흐른 시간(ms)
function animKick() { if (!animOn) { animOn = true; lastTs = performance.now(); animRaf = requestAnimationFrame(animate); } } // 쉬던 시간이 첫 장의 dt로 들어가지 않게 시계를 지금으로
// 이 루프가 1.5초 넘게 돌지 않았으면(브라우저가 화면 갱신을 미룸 · 그리다 오류) 다시 건다. 카메라가 이끄는 시간 세트는 남은 시간이 이 루프의 세트 시계에서 나오므로, 루프가 멈춘 채로 세트가 서 있지 않게 (1초 눈금에서 부른다)
function animWake() { if (performance.now() - lastTs > 1500) { cancelAnimationFrame(animRaf); animOn = true; animRaf = requestAnimationFrame(animate); } }
function animate(ts) {
  // 운동 중에는 세트가 시작될 때 처음부터 움직이고 일시정지하면 함께 멈춘다 (속도를 따라 하도록). 그 밖에는 계속 되풀이
  const dt = lastDt = Math.max(0, Math.min(1000, ts - lastTs)); lastTs = ts;
  if (P && P.phase === 'work' && !P.paused) {
    // 남은 시간(1초마다 줄어든다)과 1.5초 넘게 어긋나면(화면이 꺼졌다 켜짐, 화면 밖 시간 돌려줌) 다시 맞춘다 (SC.figSync).
    // '바로 시작'을 누르거나 멈췄다 이어 가면 그림의 시계가 남은 시간보다 1초까지 늦다: 그만큼은 그대로 둔다 (그림이 한 프레임에 1초를 건너뛰지 않게)
    // 카메라가 이끄는 세트(v7.1 · SC.setClock): 버티기·시간 운동은 인정되는 프레임에만 이 시계가 가고(P.hold면 선다) 남은 시간이 이 시계에서 나온다(creditSec).
    // 반복 운동은 남은 시간과 상관없이 메트로놈으로 계속 간다. 카메라가 없으면(P.gk null) 지금까지와 같다
    if (P.camMode) gateFrame();
    P.at = SC.setClock(P.at || 0, dt, P.gk, P.hold, (P.total - P.left) * 1000);
    if (P.gk === 'time') for (let k = SC.creditDue(P.at, P.total, P.left); k > 0 && P.phase === 'work'; k--) creditSec();
    cueFrame(); // 소리로 세기: 이 프레임에 세트 시계가 지나간 말 (그림 · 템포 칩과 같은 시계)
    // 가만히 버티는 동작의 '자세로 들어가는 장면'만 따로 잰다(카메라 모드): 아직 인정되지 않아 세트 시계가 0에 서 있어도 그림은 끝 자세로 들어가 머문다 (무슨 자세를 잡을지 보이게)
    if (P.camMode) P.in = Math.min(6e4, (P.in || 0) + dt);
  }
  // 새 동작의 준비 시간: 그림이 시작 자세부터 절반 속도로 움직인다 (일시정지하면 함께 멈춘다)
  if (P && P.phase === 'prep' && !P.paused && isFresh()) P.pat = (P.pat || 0) + dt / 2;
  updTempo();
  const live = document.querySelectorAll('.pose.live');
  for (const el of live) {
    if (el.closest('[hidden]')) continue;
    const art = el.tagName === 'CANVAS', w = el.closest('.pwrap'), play = w.parentElement.id === 'pPose';
    const L = play ? null : w.closest('.lrn'); // 익히기 화면(운동 안내 · 새 동작 미리 익히기 · 운동 중 단계별 보기)의 그림인가
    const trial = w.closest('.trial-stage') && movementTrial;
    const side = trial ? trial.side : play && P ? P.side : L && L.dataset.side ? 1 : 0; // 좌우 운동의 두 번째 쪽: 캐릭터 그림은 좌우를 뒤집어 보여 준다
    const ex = SC.exAt(el.dataset.ex, el.dataset.lv), tp = SC.figTp(ex.id, ex.lv), per = tp.reduce((x, y) => x + y, 0) * 1000;
    // 익히기 화면에서 단계를 골랐다: 그 자세에서 멈추고(캐릭터 그림은 번호 점까지) 템포 표시는 끈다. 멈춘 그림이라 줄어든 움직임에서도 그대로 보여 준다
    if (L && L.dataset.step) {
      const i = +L.dataset.step, ft = +L.dataset.t;
      if (w.dataset.sg !== 'f' + i) { w.dataset.sg = 'f' + i; w.querySelectorAll('.pcap [data-seg]').forEach(x => x.classList.remove('on')); w.querySelectorAll('.pcap').forEach(x => x.classList.remove('half')); lrnMark(L, -1); }
      if (art) figLive(el, ft, 0, side, L.dataset.dot ? +L.dataset.dot : null);
      else if (el.dataset.ft !== L.dataset.t) { el.dataset.ft = L.dataset.t; figSvg(el, ex, ft); }
      continue;
    }
    const work = !!P && P.phase === 'work' && play, prep = play && !!P && P.phase === 'prep' && isFresh();
    /* 줄어든 움직임(기기 설정): 저절로 움직이는 그림은 끝 자세 한 장(quiet). 다만
     *  - 익히기 화면에서 '한 번 움직여 보기'를 직접 눌렀으면 한 바퀴만 보여 주고 시작 자세에서 멈춘다(once)
     *  - 새 동작의 준비 시간에는 시작 자세와 끝 자세를 2초씩 번갈아 보여 준다(flip: 사이를 잇지 않는다) → 끝 자세만 보고 시작 자세를 모르는 일이 없게
     * 캐릭터 그림의 그 한 장(quiet)은 '멈춘 그림 한 장'으로 청한다(figLive의 one): 끝 자세 + 진한 화살표 + 시작 자세 윤곽 */
    const once = still.matches && !!L && !!L.dataset.once, flip = still.matches && prep, quiet = still.matches && !once && !flip;
    // 그림의 시계: 운동 중에는 이번 세트에서 움직인 시간. 익히기 화면은 제 시계('천천히'면 절반 속도, '움직여 보기'를 누르면 처음부터).
    // 새 동작의 준비 시간에는 그 준비의 시계(P.pat: 절반 속도, 시작 자세부터). 그 밖에는 화면의 시계 그대로
    const slow = L ? !!L.dataset.slow : prep; // 절반 속도로 움직이는 중인가
    // 운동 중의 반복 운동: 부르는 마지막 반복이 끝난 뒤의 자투리(P.cue.fin 뒤)에는 그림이 그 자리(시작 자세)에 머문다 — 소리가 "여기까지"라고 했는데 그림이 한 번 더 가기 시작하지 않게
    const ms = trial ? trial.elapsed - trial.side * trial.half + (trial.paused ? 0 : Math.max(0, ts - trial.since))
      : work ? (P.camMode && SC.figStays(ex.id, ex.lv) ? Math.max(P.at, P.in || 0) : Math.min(P.at, P.cue ? P.cue.fin : Infinity)) : L ? (quiet ? 0 : (L._ms = (L._ms || 0) + (L.dataset.frozen ? 0 : dt * (slow ? 0.5 : 1)))) : prep ? P.pat || 0 : ts;
    if (once && ms >= per) { lrnSet(L, L.querySelector('.lsteps [data-t]')); continue; } // 한 바퀴를 다 보여 줬다: 첫 단계(시작 자세)에서 멈춘다
    // 가만히 버티는 동작의 운동 중(stay): 시작 → 끝으로 한 번만 가고(held = 끝 자세에 닿았다) 그 자세에 머문다
    const stay = (work || trial) && SC.figStays(ex.id, ex.lv), held = stay && SC.holdAt(ms, tp);
    const [t, sg] = flip ? (Math.floor(ms / 1000) % 2 ? [1, 2] : [0, 0]) : quiet || held ? [1, 2] : cycle(ms, tp);
    // 표시(템포 칸 · 설명 한 줄)가 따르는 구간 cs: 그림과 같다. 다만 줄어든 움직임으로 그림이 멈춰 있는 운동 중의 반복 운동은
    // 남은 시간 옆 템포 칩(updTempo)과 같은 시계를 따른다: 칩은 '돌아오기'인데 이 줄은 '멈춤'에 서 있지 않게.
    // 이지는 템포 칩이 없다(updTempo): 따라갈 것이 없으니 멈춘 그림(끝 자세)과 같은 '② 동작'에 그대로 둔다
    const cs = quiet && work && ex.tp && ex.lv !== 'easy' ? cycle(ms, tp)[1] : sg, ph = cs === 1 || cs === 2 ? 1 : 0;
    const key = cs + (work ? 'w' : '') + (slow ? 'h' : '') + (quiet ? 'q' : '');
    if (w.dataset.sg !== key) { // 단계 표시와 안내 문구를 동작에 맞춰 바꿈
      w.dataset.sg = key;
      const cap = w.querySelector('.pcap'), cue = w.querySelector('.pcue');
      if (!cap) {} // 익히기 화면의 이지·버티기 운동: 단계 칩이 그 자리를 대신한다
      else if (!cap.classList.contains('tp')) cap.querySelectorAll('span:not(.hint)').forEach((x, i) => x.classList.toggle('on', i === ph));
      else if (cap.querySelector(`[data-seg*="${cs}"]`)) cap.querySelectorAll('[data-seg]').forEach(x => x.classList.toggle('on', x.dataset.seg.includes(cs))); // 짧은 구간은 앞 표시를 그대로 둠
      if (cap) cap.classList.toggle('half', slow && !quiet);
      // 운동 중에는 그 난이도의 요령 한 줄을 계속 보여 준다 (이지는 지금처럼 동작에 맞춰 바뀜. 버티는 동안에는 버틸 때 지킬 것 = 설명의 셋째 줄)
      if (cue) cue.textContent = work && ex.cue ? ex.cue : stay && cs === 2 ? ex.cues[2] || ex.cues[1] : ex.cues[ph] || ex.cues[0];
      if (trial) setTxt(w.querySelector('.lnow'), ex.cues[cs === 3 ? 2 : ph] || ex.cues[0]);
      if (L) lrnMark(L, quiet ? -1 : sg); // 익히기 화면: 지금 구간에 맞는 단계와 설명 줄을 밝힌다
    }
    const rn = w.querySelector('.rn');
    if (rn) { // 템포대로 했을 때 지금 몇 번째인지 (줄어든 움직임에서도 템포 칩과 함께 센다). 카메라가 이끄는 반복 세트는 시계가 아니라 인정된 횟수 다음 번(큰 숫자 · 부르는 수와 어긋나지 않게)
      const n = work && ex.tp ? SC.repsIn(ex.id, ex.lv, cur().sec) : 0;
      const txt = n ? Math.min(n, (P.gk === 'reps' ? P.cr : Math.floor(P.at / per * ex.per)) + 1) + '/' + n : '';
      if (rn.textContent !== txt) { rn.textContent = txt; rn.hidden = !txt; }
    }
    // 캐릭터 그림: 같은 위치 t로 한 장. k = 안내 그림이 몇 바퀴째인지 (번갈아 하는 동작은 그림 쪽이 홀수 바퀴에 반대쪽을 보여 준다)
    // 같은 장이면 다시 그리지 않는다(figLive가 가려낸다 · 막대 그림은 data-ft)
    if (art) { figLive(el, t, quiet || flip || stay ? 0 : Math.floor(ms / per), side, null, quiet, still.matches ? 0 : ms); continue; }
    const ft = t.toFixed(3);
    if (el.dataset.ft !== ft) { el.dataset.ft = ft; figSvg(el, ex, t); }
  }
  if (live.length || (P && P.phase !== 'done')) animRaf = requestAnimationFrame(animate); else animOn = false;
}
// 막대 그림을 t 위치의 자세로 (0 시작 자세 ~ 1 끝 자세)
function figSvg(el, ex, t) {
  const f = frame(ex, t), d = paths(f);
  el.querySelector('.far').setAttribute('d', d.far);
  el.querySelector('.near').setAttribute('d', d.near);
  el.querySelector('.spine').setAttribute('d', d.spine);
  el.querySelector('.club').setAttribute('d', d.club);
  const h = el.querySelector('.head'); h.setAttribute('cx', f.H[0]); h.setAttribute('cy', f.H[1]);
}
// 템포 표시(보통·하드의 반복 운동, 운동 중): 지금 구간 이름과 그 구간의 남은 초를 크게 (2~3m 떨어져서도 속도를 따라 하게).
// 수는 목소리와 같게 거꾸로 센다(3 · 2 · 1: '내리기 삼 · 이 · 일'을 들을 때 칩도 내리기 3 · 2 · 1. v7.1은 목소리와 함께 올려 세었다). 세트의 남은 시간은 원이 보여 준다.
// 부르는 마지막 반복이 끝난 뒤의 자투리에는 구간 대신 "여기까지"만 보여 준다(수 없이): 목소리 · 그림과 같게
// 그림을 가리지 않게 그림 밖에 둔다: 카메라가 켜져 있으면 카메라 위(#pTempo), 아니면 남은 시간 옆(#pTempo2). 둘 다 채워 두고 어느 쪽을 보일지는 style.css가 정한다
function updTempo() {
  const el = $('#pTempo'), el2 = $('#pTempo2'); if (!el || !el2) return;
  const ex = P && P.phase === 'work' ? curX() : null, on = !!ex && !!ex.tp && P.lv !== 'easy';
  if (el.hidden === on) el.hidden = el2.hidden = !on;
  if (!on) return;
  if (P.cue && P.at >= P.cue.fin) { if (el.dataset.h !== 'fin') { el.dataset.h = 'fin'; el.innerHTML = el2.innerHTML = `<b>${SC.CUE.FIN}</b>`; } return; }
  const [a, b, c, d] = ex.tp, T = a + b + c + d, lead = d * 0.75, u = (P.at / 1000) % T, e1 = lead + a, e2 = e1 + b, e3 = e2 + c;
  // [구간 이름, 그 구간에서 지난 초, 구간의 길이]. 시작 자세에서 쉬는 구간이 1초보다 짧으면 곧 시작할 '가기'를 미리 보여 준다(수는 그 구간의 초: 목소리가 미리 말하는 '두 번째, 올리기 이'와 같다)
  const rest = el => (d >= 1 ? ['멈춤', el, d] : [ex.mv[0], 0, a]);
  const sg = u < lead ? rest(u + d - lead) : u < e1 ? [ex.mv[0], u - lead, a] : u < e2 ? ['멈춤', u - e1, b] : u < e3 ? [ex.mv[1], u - e2, c] : rest(u - e3);
  // 세트의 끝이 자르는 구간(좌우로 넘기는 동작의 마지막 '멈춤')은 세트에 남는 만큼만 센다: 목소리와 같다(session.js tempoCue). 카메라가 이끄는 반복 세트(메트로놈)의 시간표에는 끝이 없다(횟수로 끝난다): 자르지 않는다.
  // 카메라가 이끌다 꺼지거나 끊겨 시간으로 끝나게 된 세트도 그 시간표 그대로라 칩도 목소리도 세트의 끝을 모른다(검토: 그런 세트는 끝나기 0.1~0.7초 전에 '멈춤 이' · '멈춤 삼'이 나왔다)
  const cut = P.cue && P.cue.o && !P.cue.o.metro ? P.cue.o.sec - (P.at / 1000 - sg[1]) : Infinity;
  const n = SC.chipCount(sg[1], Math.min(sg[2], cut)), h = sg[0] + n;
  if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = el2.innerHTML = `<b>${sg[0]}</b><i>${n}</i>`; }
}

/* ---------- 수평계 (골반 기울기) ---------- */
// mini = 홈의 수평계 한 줄에 넣는 작은 것: 아래 글자(앞으로 · 중립 · 뒤로) 없이 통만 그린다
function level(c, mini) {
  const off = !c || !c.wall ? 0 : { 1: 0, 2: -0.42, 3: -0.78 }[c.wall];
  const x = 170 + off * 92, dim = !c || !c.wall;
  const ticks = [-1, -0.5, 0, 0.5, 1].map(t => `<line x1="${170 + t * 92}" y1="${t === 0 ? 20 : 25}" x2="${170 + t * 92}" y2="${t === 0 ? 62 : 57}" class="tk${t === 0 ? ' c' : ''}"/>`).join('');
  return `<svg class="level${mini ? ' mini' : ''}" viewBox="${mini ? '0 6 340 70' : '0 0 340 96'}" role="img" aria-label="골반 기울기 수평계: ${dim ? '아직 체크 전' : ['', '중립에 가까움', '앞으로 조금 기울어짐', '앞으로 많이 기울어짐'][c.wall]}">
    <defs><linearGradient id="vl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9f78a"/><stop offset="1" stop-color="#b9d52a"/></linearGradient>
    <linearGradient id="fr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="fr1"/><stop offset="1" class="fr2"/></linearGradient></defs>
    <rect x="2" y="8" width="336" height="66" rx="12" fill="url(#fr)"/>
    <rect x="2" y="8" width="20" height="66" rx="8" class="cap"/><rect x="318" y="8" width="20" height="66" rx="8" class="cap"/>
    <rect x="60" y="22" width="220" height="38" rx="19" fill="url(#vl)" stroke="#8aa31a" stroke-width="1.5"/>
    ${ticks}
    <g opacity="${dim ? 0.35 : 1}"><ellipse cx="${x}" cy="41" rx="24" ry="12" fill="#fbfff0" stroke="#9cb522" stroke-width="1.2"/><ellipse cx="${x - 7}" cy="36" rx="9" ry="3.4" fill="#fff"/></g>
    ${mini ? '' : '<text x="64" y="90" class="lb">앞으로 (전방경사)</text><text x="170" y="90" text-anchor="middle" class="lb">중립</text><text x="276" y="90" text-anchor="end" class="lb">뒤로</text>'}</svg>`;
}

/* ---------- 몸 지도 ---------- */
// 가운데 축에서 오른쪽으로 그린 뒤 좌우를 맞춘다. 앞·뒤에 공통인 팔과 다리도 같은 좌표를 쓴다.
const BODY_SIDE = 'M0 29H7L8 37Q11 41 27 45Q38 46 40 58L44 91Q50 99 51 111L56 136Q63 144 62 153L60 163L54 159L51 145L48 148L49 138L37 110L34 96L25 72L20 95L22 111Q31 137 27 167L21 195Q21 199 22 208Q24 221 17 241L15 261L21 271Q23 276 10 275L6 272L7 259L5 233Q2 218 6 201L4 188L2 162L0 143Z';
const BODY_ARM = {
  shoulder: 'M25 45Q40 44 40 65L38 70Q35 63 27 61L21 51Z',
  forearm: 'M35 98L43 94Q51 99 51 115L55 134L50 136L39 112Z'
};
const SHAPES = {
  front: {
    ...BODY_ARM,
    abs: 'M1 74L10 70L11 82L1 84Z M1 85L11 83L10 95L1 96Z M1 97L10 96L9 107L1 107Z M1 108H9L4 126L1 128Z',
    oblique: 'M12 74L24 68Q21 79 19 95L21 111L10 106L12 92Z',
    hipflex: 'M22 112Q26 122 26 133L16 141L6 128L10 109Z',
    quad: 'M3 140L15 143L23 136Q24 171 15 188L9 184L6 160Z M25 132Q32 151 21 187L17 190Q25 158 25 132Z'
  },
  back: {
    ...BODY_ARM,
    tspine: 'M1 39L8 39L25 46L22 58L26 68L19 88L12 96L3 76Z',
    glute: 'M1 122Q9 110 22 115Q28 124 27 139Q17 149 3 141L1 134Z',
    ham: 'M4 144L17 147L11 187L6 175Z M19 146L27 141Q29 162 19 191L13 186Z'
  }
};
function bodyMap(load, selected) {
  const max = Math.max(1, ...Object.values(load));
  const mirror = path => `<path d="${path}"/><path transform="scale(-1 1)" d="${path}"/>`;
  const figure = (side, x) => {
    const front = side === 'front';
    const contours = 'M8 37L0 47M28 63L34 94L43 91M15 191Q21 195 15 204L9 202L7 194ZM13 210Q16 226 10 251' +
      (front ? 'M1 50Q13 44 24 51L27 63Q22 70 1 71ZM2 131L10 142M9 214Q2 226 11 243' : 'M1 39L2 112M4 84L12 106L18 96M9 212Q5 235 16 233');
    return `<g transform="translate(${x} 0)">
      <g class="sil"><path d="M-11 16Q-13 2 0 2Q13 2 11 16L9 25Q2 36 -5 30Q-11 26 -11 16Z"/>${mirror(BODY_SIDE)}</g>
      <g class="contour">${mirror(contours)}</g>
      ${Object.entries(SHAPES[side]).map(([r, path]) => {
        const intensity = load[r] ? (0.36 + 0.64 * load[r] / max).toFixed(2) : 0;
        return `<g class="rg${r === selected ? ' lit' : ''}" ${selected ? `data-body-region="${r}"` : ''} fill-opacity="${intensity}"><title>${REGIONS[r]}</title>${mirror(path)}</g>`;
      }).join('')}
      <text y="295" text-anchor="middle">${front ? '앞' : '뒤'}</text></g>`;
  };
  return `<svg class="body anatomy" viewBox="0 0 280 300" role="img" aria-label="단련 부위 지도">${figure('front', 68)}${figure('back', 212)}</svg>`;
}
const topRegions = (L, n = 3) => Object.entries(L).sort((a, b) => b[1] - a[1]).slice(0, n).map(([r]) => REGIONS[r]);

/* ---------- 소리 / 음성 ----------
 * 애플뮤직·스포티파이 등 다른 앱 음악을 끊지 않고 그 위에 안내음을 낸다.
 * Safari(iOS 16.4+)의 Audio Session API: 'transient' = 안내음 동안 음악을 잠깐 줄였다가 되돌림.
 * 지원하지 않는 브라우저는 기본 동작(대부분 함께 재생)을 따른다. */
function mixWithMusic() { try { if (navigator.audioSession) navigator.audioSession.type = 'transient'; } catch (e) {} }
mixWithMusic();
let ac = null;
// 운동이 끝나면 오디오를 놓아서 다른 앱 음악이 원래 볼륨으로 돌아가게
function releaseAudio() { const old = ac; ac = null; try { old?.close()?.catch(() => {}); } catch (e) {} Voice.stop(); }
// 전화·시리·화면 잠금·앱 전환 뒤에는 오디오가 멈춰 있다(iOS는 'interrupted', 그 밖에는 'suspended'). 소리를 내기 전, 운동 화면을 누를 때, 앱으로 돌아올 때 다시 켠다
function wakeAudio() { try { if (ac && ac.state !== 'running' && ac.state !== 'closed') { const p = ac.resume(); if (p && p.catch) p.catch(() => {}); } } catch (e) {} }
// 비프음을 꺼도 코치 음성은 독립적으로 재생한다. 누른 자리에서 오디오를 열어 둔다.
function openAudio() {
  if (!ac || ac.state === 'closed') { mixWithMusic(); ac = new (window.AudioContext || window.webkitAudioContext)(); }
  wakeAudio();
  return ac;
}
function beep(freq = 880, dur = 0.12) {
  if (!S.sound) return;
  try {
    openAudio();
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = freq; g.gain.value = 0.12;
    o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
    if (!P) { clearTimeout(audioOff); audioOff = setTimeout(releaseAudio, 3000); } // 운동 밖에서 낸 소리(설정의 비프음 스위치): 다 난 뒤 오디오를 놓아 다른 앱 음악이 제 볼륨으로 돌아가게
  } catch (e) {}
}
function buzz(p) { if (S.sound) try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} } // 진동 지원 기기만 (iPhone 사파리는 미지원)
/* 말하기: 안내와 세기, 우선순위가 둘이다 (v7.1 소리로 세기. 무엇을 언제 말할지는 session.js의 시간표)
 *   안내(say): 운동 소개 · '휴식. 다음 2세트' · 카메라 안내 · 세트를 여는 '시작'. 꼭 말한다. 새 안내는 말하던 안내를 끊고(지금까지처럼), 말하던 세는 말은 끝나기를 기다린다(1초 안쪽).
 *     다만 세트를 여는 '시작'은 읽고 있는 운동 소개를 끊지 않는다: 끝나기를 기다렸다가 말한다(grace. 세기 때문에 소개가 잘리지 않게)
 *   세기(count): 구간 이름('올리기 이') · 남은 초('이, 일') · '삼, 이, 일' · 인정된 횟수. 안내가 말하는 중이거나 기다리는 중이면 버린다(쌓아 두지 않는다 · 안내를 끊지 않는다).
 *     앞의 세는 말이 아직 안 끝났으면 0.3초(SC.CUE.LATE)까지만 기다렸다 말하고, 그보다 늦으면 버린다 → 세는 말이 밀려서 박자와 어긋나는 일이 없다
 *     구간 이름('올리기 이' · '두 번째, 올리기 이')은 0.7초(SC.CUE.NLATE)까지 기다린다: 이름이 빠지면 무엇을 할지 모른다(수는 빠져도 박자만 비지만). 기다리던 말이 끝내 버려졌는지 말했는지는 부른 쪽에 알려 준다(fate):
 *     기다리게만 해 놓고 '들려줬다'고 적어 두면, 버려진 이름을 다시 말할 기회(SC.cueCatch · SC.cueText)가 사라진다
 *     세는 말도 글자 대신 함수로 줄 수 있다(안내처럼): 실제로 말하게 된 때에 글자를 정한다 → 기다렸다 나오는 이름이 그때의 남은 초를 말한다(SC.cueSay. 검토: 0.7초 늦게 나온 "내리기 삼"의 '삼'이 2초 남았을 때 들렸다)
 * 아이폰 사파리에 맞춘 것:
 *   - 그 화면의 첫 말은 누르는 동작 안에서 바로 해야 그 뒤 타이머에서 하는 말도 소리가 난다 → 비어 있을 때의 say는 미루지 않고 그 자리에서 speak (운동 시작 · 음성 버튼)
 *   - cancel() 바로 뒤의 speak()는 소리가 안 나거나 끝났다는 신호가 안 온다 → cancel은 안내가 안내를 끊을 때와 멈출 때(일시정지 · 나가기 · 화면이 가려짐)만 쓰고, 그 뒤 0.25초는 말하지 않는다
 *   - 끝났다는 신호(end · error)가 안 올 수 있다 → '말하는 중'은 직접 세고, 말의 길이 어림(SC.sayMs)만큼 지나면 끝난 것으로 본다 (speechSynthesis.speaking은 믿지 않는다)
 *     다만 그 신호가 한 번이라도 온 기기에서는 신호를 믿는다: 목소리가 어림보다 느린데 어림만 믿고 다음 말을 보내면, 버리기로 한 세는 말이 기기의 줄에 쌓여 밀려 나온다.
 *     그때의 타이머는 신호를 놓쳤을 때만 쓰는 넉넉한 안전장치다(안내는 어림의 3배 + 2초, 세는 속도로 말하는 짧은 말은 어림의 1.7배 + 0.3초: 1초 남짓한 말 하나에 4~5초씩 막히지 않게)
 *   - 시작 신호(start)는 오는데 끝 신호는 안 오는 기기가 있을 수 있다 → 시작 신호를 받고 넉넉히 기다렸는데도 끝 신호가 안 오면(noEnd) 그 뒤로는 신호가 없는 기기처럼 어림으로 센다.
 *     시작 신호로 더 기다려 주는 것은 보통 속도의 안내(운동 소개)뿐이다: 세트를 여는 '시작, 올리기 이'까지 기다리면 세트마다 첫 3초의 세는 말이 사라진다
 *   - 속도는 세는 말 1.1 · 안내 1 (아이폰은 2가 이미 가장 빠른 속도다). 언어는 늘 ko-KR
 * 목소리 (v7.3. 무엇으로 말할지는 session.js의 SC.voicePick):
 *   - 고른 목소리(S.vox)가 목록에 있으면 그것으로, 자동이면 목록에서 기계음이 아닌 한국어 목소리로. 그런 목소리가 없으면 목소리를 정하지 않고 언어만 준다 → 기기의 기본 한국어 목소리가 말한다
 *     (v7.1은 목록의 첫 한국어 목소리로 말했다: 아이폰의 목록은 기계음(Eloquence)뿐이거나 그것이 맨 앞이라고 한다)
 *   - 목록은 처음에 비어 있다가 나중에 올 수 있다(voiceschanged) → 목록이 바뀌었을 때, 저장된 선택이 달라졌을 때, 지난번에 목록이 비어 있었을 때 다시 고른다
 *   - 안전장치: 목소리를 정하지 않으면 소리가 나지 않는 사파리가 있었다고 한다 → 언어만 주고 한 말에 2초(SC.VOX.WAIT) 동안 시작 · 끝 · 오류 신호가 하나도 없으면(화면이 보이고, 끊지 않았고, 말하기가 멈춰 있지 않을 때)
 *     이 화면을 다시 열 때까지 '기본 목소리가 응답하지 않는다'고 적어 두고(bare = -1) 목록의 첫 한국어 목소리로 말한다(기계음이어도: 침묵보다 낫다). 그때 읽던 안내(운동 소개 · 들어 보기)는 그 목소리로 다시 읽는다.
 *     시작 신호나 (끊기지 않은) 끝 신호가 한 번이라도 오면 '된다'(bare = 1): 그 뒤로는 지켜보지 않는다 → 끝 신호를 주지 않는 기기 · 말이 기기의 줄에 서 있는 동안에 잘못 넘어가지 않는다.
 *     그 화면에서 언어만 주고 처음 말을 건 뒤 4초(SC.VOX.FIRST)가 지나기 전에는 결론을 내지 않는다: 첫 말은 목소리를 불러오느라 늦게 시작할 수 있다
 *       (검토: 멀쩡한 기기도 첫 말이 2.1초 뒤에 시작하면 그 화면 내내 기계음으로 넘어갔다. 실제 아이폰의 첫 말이 얼마나 늦는지는 재 보지 못했다)
 *     오류 신호로 답하는 기기(검토: 넘어가지 않아 운동 내내 조용했다. v7.1은 거기서 목록의 목소리로 말했다): 앱이 끊지 않은 말에, 언어만으로 말이 된 적이 아직 없을 때 온 오류가
 *       합성을 못 한다는 것(SC.VOX.FAIL)이면 바로, 그 밖의 것이면 잇달아 두 번째에 같은 길로 넘어간다(한 번의 끊김으로는 넘어가지 않는다). 누르지 않고 한 말이라 막힌 것(not-allowed)은 세지 않는다
 *     넘어간 뒤 설정의 '들어 보기'를 누르면 기본 목소리를 한 번 더 해 본다(그 화면에서 한 번): 신호가 오면 기본 목소리로 되돌아온다 — 잘못 넘어간 기기가 돌아올 길
 *     가려낼 수 없는 기기: 신호를 전혀 주지 않으면서 말은 하는 기기, 시작 신호 없이 끝 신호만 주는 기기(그 화면의 첫 말이 4초보다 길 때) → 4초 뒤 목록의 첫 목소리로 넘어간다(v7.1과 같은 목소리가 된다).
 *     거꾸로 소리는 내지 않으면서 시작 · 끝 신호는 주는 기기가 있다면 넘어가지 못한다(설정에서 목소리를 직접 고르면 된다)
 * 음성 안내가 꺼져 있거나 말하기 기능이 없으면 아무 일도 하지 않는다 (오류도 기록도 없다). 설정의 '들어 보기'(sample)만은 꺼져 있어도 말한다 */
const Voice = (() => {
  // cur 지금 말하는 것 { u, guide 안내인가, t 끝난 것으로 볼 타이머 } / wait 기다리는 안내(하나뿐: 새것이 앞의 것을 대신한다) / pend 잠깐 기다리는 세는 말(하나뿐)
  // quiet cancel 뒤 말하지 않는 시간의 끝 / used 이 화면에서 한 번이라도 말했는가 / ends 끝났다는 신호(end)가 한 번이라도 왔는가
  // noEnd 시작 신호는 왔는데 넉넉히 기다려도 끝 신호가 오지 않았다(시작 신호만 주는 기기): 끝 신호가 한 번이라도 오면 다시 false
  // sel 지금 고른 목소리 { want 그때의 저장된 선택, voice 정할 목소리(null = 정하지 않고 언어만), key · forced · list(SC.voicePick 그대로), n 그때 목록의 길이 } / stale 목록이 바뀌었다
  // bare 언어만 주고 한 말이 되는가: 0 아직 모름 · 1 된다(신호가 왔다) · -1 안 된다(아무 신호가 없었다 · 오류로 답했다) / probe 그것을 지켜보는 중 { me 지켜보기 시작한 말, t 타이머 }
  // first 이 화면에서 언어만 주고 처음 말을 건 때(-1 = 아직 없음) / errs 언어만 주고 한 말에 온 오류의 수(된다고 알기 전까지) / redo 넘어간 뒤 '들어 보기'로 기본 목소리를 다시 해 보았는가(한 번만)
  // gen cancel을 부를 때마다 하나씩 는다(끊긴 말에 뒤늦게 오는 신호를 가려낸다) / last 마지막으로 기기에 넘긴 말 / busy 목소리를 정해 한 마지막 말(끝 신호가 오거나 끊으면 비운다) / onList 목록이나 고른 결과가 바뀌면 부를 것(설정 화면)
  let cur = null, wait = null, pend = null, quiet = 0, used = false, cut = false, drainT = 0, graceT = 0, ends = false, noEnd = false;
  let sel = null, stale = true, bare = 0, probe = null, gen = 0, last = null, busy = null, onList = null, first = -1, errs = 0, redo = false;
  const keep = new Set(); // 말이 끝날 때까지 붙들어 둔다 (먼저 치워지면 끝났다는 신호가 안 오는 브라우저가 있다)
  const syn = () => { try { return window.speechSynthesis || null; } catch (e) { return null; } };
  const has = () => !!syn() && typeof window.SpeechSynthesisUtterance === 'function';
  let bank = null;
  const coach = () => bank && (!S.vox || !has()) ? bank.status() : '';
  const can = () => !!S.voice && (has() || !!coach());
  const now = () => performance.now();
  // 무엇으로 말할지 고른다(SC.voicePick). 다시 고르는 때: 목록이 바뀜(voiceschanged) · 저장된 선택이 달라짐 · 지난번에 목록이 비어 있었음
  function pick() {
    let all = []; try { all = Array.from(syn().getVoices() || []); } catch (e) {}
    const want = S.vox || '';
    sel = Object.assign(SC.voicePick(all, want, bare < 0), { want, n: all.length }); stale = false;
    return sel;
  }
  const chosen = () => (!sel || stale || sel.want !== (S.vox || '') || !sel.n ? pick() : sel);
  // --- 안전장치: 언어만 주고 한 말이 정말 나오는가 (위 '목소리') ---
  function unwatch() { if (probe) { clearTimeout(probe.t); probe = null; } }
  // 지켜보는 시간: 보통 2초(WAIT). 이 화면에서 언어만 주고 처음 말을 건 뒤 4초(FIRST)가 되기 전에는 결론을 내지 않는다(첫 말은 늦게 시작할 수 있다)
  const span = () => Math.max(SC.VOX.WAIT, first + SC.VOX.FIRST - now());
  function watch(me) { if (bare || probe) return; if (first < 0) first = now(); probe = { me, t: setTimeout(silent, span()) }; }
  const tell = () => { if (onList) try { onList(); } catch (e) {} };
  // 화면이 가려졌거나 말하기가 멈춰 있는가: 그때는 결론을 내지 않는다
  const away = () => { try { return (typeof document !== 'undefined' && !!document.hidden) || !!syn().paused; } catch (e) { return false; } };
  // 언어만 주고 한 말에 신호가 왔다. real = 실제로 시작했거나 끊기지 않고 끝났다 → 언어만으로 말이 된다 ('들어 보기'로 다시 해 본 것이 됐으면 설정 화면의 설명도 고친다)
  function sign(me, real) { if (!me.bare || bare) return; if (real) { bare = 1; if (redo) tell(); } if (real || me.gen === gen) unwatch(); }
  // 언어만 주고 한 말에 오류 신호가 왔다. 앱이 끊은 말(gen이 다르다)의 것이 아니고, 언어만으로 말이 된 적이 아직 없을 때만 본다:
  //   합성을 못 한다는 오류(SC.VOX.FAIL)면 바로, 그 밖의 오류(끊김 등)는 잇달아 두 번째에 '기본 목소리가 응답하지 않는다'로 본다(2초 동안 신호가 없을 때와 같은 길). 그 전에는 다음 말에서 다시 본다
  //   누르는 동작 없이 한 말이라 막힌 것(not-allowed)은 목소리와 상관없다: 세지 않는다
  function failed(me, code) {
    if (!me.bare || bare || me.gen !== gen) return;
    unwatch();
    if (code === 'not-allowed' || away()) return;
    if (SC.VOX.FAIL.includes(code) || ++errs >= 2) fall(me);
  }
  // 2초(그 화면의 첫 말은 4초) 동안 아무 신호가 없었다
  function silent() {
    const p = probe; probe = null;
    if (!p || bare) return;
    if (away()) return;
    // 목소리를 정해 한 앞의 말이 기기에서 아직 말하는 중일 수 있으면(끝 신호가 오지 않았다) 이 말은 기기의 줄에 서 있는 것이다: 더 기다린다. 끝 신호를 주지 않는 기기일 수 있으니 그 말의 넉넉한 길이(어림의 3배 + 2초)까지만
    // (목소리를 고른 것에서 자동으로 바꾼 바로 뒤, 목록이 바뀐 바로 뒤에만 있는 일이다)
    if (busy && now() - busy.at < SC.sayMs(busy.text, busy.rate) * 3 + 2000) { probe = { me: p.me, t: setTimeout(silent, span()) }; return; }
    fall(p.me);
  }
  // 기본 목소리가 응답하지 않는 기기로 본다(신호가 없었다 · 오류로 답했다): 이 화면을 다시 열 때까지 목록의 첫 한국어 목소리로 말한다. me = 그렇게 본 말
  function fall(me) {
    bare = -1;
    if (!pick().voice) return; // 대신 쓸 한국어 목소리가 목록에 없다: 바꿀 것이 없다(목록이 나중에 오면 그때 그 목소리로)
    // 읽던 안내를 그 목소리로 다시 읽는다: 지금 말하는 중인 안내, 또는 방금 끝난 것으로 본 안내(그 뒤에 다른 말을 하지 않았을 때). 세는 말 · 세트를 여는 말은 때가 지났다: 다음 말부터 그 목소리로
    const c = cur, line = c ? (c.again ? c : null) : last === me && me.again ? me : null;
    hush();
    if (line && !wait) wait = { text: line.text, rate: line.rate, again: true };
    drain();
    tell();
  }
  function clearCurrent() {
    if (!cur) return;
    clearTimeout(cur.t);
    if (cur.clip) cur.clip.stop();
    else keep.delete(cur.u);
    cur = null;
  }
  function done(me) {
    if (cur !== me) return;
    clearCurrent();
    drain();
    // 미리 듣기나 결과 안내가 끝나면 다른 앱의 음악 볼륨이 바로 돌아오게 한다.
    if (me.clip && !cur && !wait && !pend && (!P || P.phase === 'done')) {
      clearTimeout(audioOff);
      audioOff = setTimeout(releaseAudio, 300);
    }
  }
  // again = 안전장치가 목소리를 바꿀 때 다시 읽을 말인가: 보통 속도의 안내와 '들어 보기'
  function utter(text, guide, rate, again) {
    // 기존 안내·박자 대기열을 공유한다. 디코딩 도중 멈춘 말은 재생하거나 다시 읽지 않는다.
    if (coach() === 'loading' && guide && !ac) {
      // 아직 내려받는 중이어도 운동 시작 탭에서 오디오를 열어 둔다. 비프음을 꺼 둔 iOS도 다음 말부터 재생할 수 있다.
      try { if (P) openAudio(); } catch (e) {}
    }
    if (coach() === 'ready') {
      try {
        const me = { guide, long: guide && rate === 1 };
        me.clip = bank.play(openAudio(), text, () => done(me), () => {
          if (cur !== me) return;
          cur = null;
          if (!device(text, guide, rate, again)) drain();
        });
        if (me.clip) {
          cur = me;
          if (!P || P.phase === 'done') { clearTimeout(audioOff); audioOff = setTimeout(releaseAudio, 9000); }
          return true;
        }
      } catch (e) {} // 오디오를 열 수 없으면 기기 목소리로
    }
    return device(text, guide, rate, again);
  }
  function device(text, guide, rate, again) {
    if (!has()) return false;
    let me = null;
    try {
      const v = chosen().voice;
      const u = new SpeechSynthesisUtterance(text); u.lang = 'ko-KR'; if (v) u.voice = v; u.rate = rate; // 언어는 늘 ko-KR, 목소리는 고른 것이 있을 때만
      const long = guide && rate === 1; // 보통 속도의 안내(운동 소개 · 카메라 안내 …). 세는 속도로 말하는 여는 말('시작, 올리기 이')은 안내처럼 꼭 말하되 길이는 세는 말처럼 다룬다
      me = cur = { u, guide, long, t: 0, text, rate, again: long || !!again, bare: !v, gen, at: 0 };
      const over = () => { if (busy === me) busy = null; if (!me.bare && probe && me.gen === gen) { clearTimeout(probe.t); probe.t = setTimeout(silent, span()); } }; // 목소리를 정해 한 말이 끝났다: 그 뒤에 줄 서 있던 말(언어만)의 2초는 여기서부터 센다
      u.onend = () => { sign(me, me.gen === gen); over(); ends = true; noEnd = false; done(me); }; u.onerror = e => { failed(me, e && e.error); over(); done(me); };
      // 말하기 시작했다는 신호가 온 안내: 끝 신호도 올 기기일 가능성이 높다 → 아직 끝 신호를 한 번도 못 받았어도(그 화면의 첫 말 = 운동 소개) 이 말만큼은 넉넉히 기다린다(어림의 2배 + 1.5초).
      // 보통 속도의 안내만 그렇게 한다(세는 속도로 말하는 여는 말은 아니다). 그렇게 기다렸는데도 끝 신호가 없었으면 시작 신호만 주는 기기다(noEnd): 다음 말부터는 더 기다려 주지 않는다
      u.onstart = () => { sign(me, true); if (!ends && !noEnd && long && cur === me) { clearTimeout(me.t); me.t = setTimeout(() => { if (cur === me && !ends) noEnd = true; done(me); }, SC.sayMs(text, rate) * 2 + 1500); } };
      keep.add(u);
      // 끝났다는 신호가 안 와도: 세는 말은 어림한 길이만큼, 안내는 넉넉히(어림의 1.3배 + 0.7초) 지나면 끝난 것으로 본다. 신호가 오는 기기에서는 신호를 기다린다(안전장치: 안내는 어림의 3배 + 2초, 세는 속도의 말은 어림의 1.7배 + 0.3초)
      const est = SC.sayMs(text, rate);
      me.t = setTimeout(() => done(me), long ? (ends ? est * 3 + 2000 : est * 1.3 + 700) : ends ? est * 1.7 + 300 : est + 150); // 세는 속도로 말하는 여는 말('시작, 올리기 이')은 세는 말처럼 잰다: 바로 뒤의 '일'이 버려지지 않게
      if (cut) { cut = false; try { syn().resume(); } catch (e) {} }
      syn().speak(u); used = true; last = me;
      if (!v) watch(me); else { busy = me; me.at = now(); }
      return true;
    } catch (e) { if (me) done(me); return false; }
  }
  // 말은 글자이거나, 실제로 말하게 된 때에 글자를 돌려주는 함수(빈 글자면 말하지 않는다)
  const word = t => (typeof t === 'function' ? t() : t);
  // 말할 차례가 됐으면 말한다: 기다리던 안내가 먼저, 없으면 잠깐 기다리던 세는 말(늦지 않았을 때만)
  function drain() {
    clearTimeout(drainT);
    if (cur) return;
    const gap = quiet - now();
    if (gap > 0) { drainT = setTimeout(drain, gap + 10); return; }
    if (wait) { const w = wait, t = word(w.text); wait = null; if (t) return void utter(t, true, w.rate, w.again); } // 말은 함수로 줄 수도 있다: 실제로 말하게 된 때에 정한다
    if (pend) { const p = pend; pend = null; const t = now() - p.due <= p.tol ? word(p.text) : '', ok = !!t && utter(t, false, SC.CUE.RATE); if (p.fate) p.fate(ok); }
  }
  // 기다리던 세는 말을 버린다 (새 세는 말이 그 자리를 차지함 · 안내가 옴 · 멈춤): 버려졌다고 알려 준다
  function unpend() { const p = pend; pend = null; if (p && p.fate) p.fate(false); }
  // 말하던 것을 끊는다. 그 뒤 0.25초는 말하지 않는다
  function hush() {
    clearCurrent();
    unwatch(); busy = null; // 끊은 말로는 '소리가 안 난다'고 결론짓지 않는다
    if (!used) return;
    gen++; // cancel 안에서 바로 오는 신호도 끊긴 말의 것으로 가려낸다
    try { syn().cancel(); } catch (e) {}
    quiet = now() + 250; cut = true;
  }
  return {
    // 안내. rate를 주지 않으면 보통 속도. grace(ms)를 주면 말하던 안내가 그 안에 끝나기를 기다렸다가, 안 끝나면 그때 끊는다 (곧 끝날 안내를 마지막 글자에서 자르지 않게)
    // text는 글자이거나, 실제로 말하게 된 때에 글자를 돌려주는 함수(빈 글자면 말하지 않는다)
    say(text, rate = 1, grace = 0) {
      if (!can() || !text) return;
      unpend(); clearTimeout(graceT);
      const me = cur;
      if (me && me.guide) { if (grace > 0) graceT = setTimeout(() => { if (cur === me) { hush(); drain(); } }, grace); else hush(); }
      wait = { text, rate }; drain();
    },
    // 세는 말. late = 말할 때에서 이미 지난 시간(ms), tol = 이만큼까지는 늦어도 말한다. 돌려주는 값: 말했거나 곧 말하려고 기다리면 true, 버렸으면 false
    // 안내가 말하는 중이면 버린다. 조금 늦어도 되는 말(tol을 넉넉히 준 것: 인식된 순간의 '삼' · 구간 이름 · 인정된 횟수)만 그 안내가 곧 끝나는지 기다려 본다.
    // 세트를 여는 말('시작, 올리기 이')이 말하는 중일 때는 세는 말 뒤에서처럼 0.3초까지 기다린다: 여는 말이 조금 늦게 나온 세트('바로 시작'으로 소개를 끊은 뒤 0.25초)에서 첫 '일'이 버려지지 않게
    // fate(ok) = 그 말이 끝내 어떻게 됐는지 한 번 알려 준다(true를 돌려준 말만): 실제로 말했으면 true, 기다리다 버려졌으면 false. 기다리게 된 것만으로는 '들려줬다'가 아니다
    // text는 글자이거나, 실제로 말하게 된 때(바로 · 앞말이나 안내 뒤에서 기다린 뒤)에 글자를 돌려주는 함수: 빈 글자를 돌려주면 말하지 않는다(버려진 것이다)
    count(text, late = 0, tol = SC.CUE.LATE, fate = null) {
      if (!can() || !text || late > tol || wait || (cur && cur.long && tol <= SC.CUE.LATE)) return false;
      if (!cur && now() >= quiet) { const t = word(text), ok = !!t && utter(t, false, SC.CUE.RATE); if (ok && fate) fate(true); return ok; }
      unpend(); pend = { text, due: now() - late, tol, fate }; drain();
      return true;
    },
    // 멈춘다: 일시정지 · 단계별 보기 · 음성 안내를 끔 · 운동이 끝남 · 화면이 가려짐
    stop() { wait = null; unpend(); clearTimeout(drainT); clearTimeout(graceT); hush(); },
    // 지금 아무 말도 하지 않고 기다리는 말도 없는가
    idle: () => !cur && !wait && !pend && now() >= quiet,
    // 안내를 말하는 중이거나 말하려고 기다리는 중인가 (운동 소개가 끝난 뒤에 '삼, 이, 일'을 시작하려고 본다)
    guiding: () => !!wait || (!!cur && cur.guide),
    // 끝 신호를 기다리던 안내를 놓아준다: 준비가 그 안내를 기다릴 만큼 기다렸는데도(SC.CUE.INTRO초) 끝 신호가 한 번도 온 적이 없다 → 끝 신호를 주지 않는 기기로 보고(noEnd) 지금부터 세게 한다.
    // (그 화면의 첫 안내 = 첫 운동의 소개에서만 일어난다. 놓아주지 않으면 첫 운동은 '삼, 이, 일' 없이 시작하고 '시작'도 늦는다.) 끝 신호가 온 적이 있는 기기에서는 아무것도 하지 않는다: 정말 아직 말하는 중이다
    free() { if (cur && !cur.clip && cur.long && !ends) { noEnd = true; done(cur); } },
    // 설정의 '들어 보기': 음성 안내가 꺼져 있어도, 누른 그 자리에서 지금 고른 목소리로 말한다(말하던 것은 끊는다). 말하기 기능이 없으면 false
    // 자동인데 기본 목소리가 응답하지 않아 목록의 첫 목소리로 넘어가 있으면: 이 화면에서 처음 누를 때 한 번, 기본 목소리(언어만)로 다시 해 본다. 신호가 오면 그 뒤로 기본 목소리로 말하고(첫 말이 늦게 시작해 잘못 넘어간 기기가 돌아온다),
    // 이번에도 2초 동안 신호가 없으면 목록의 목소리로 다시 들려준다(그 뒤로는 누를 때마다 바로 그 목소리로)
    sample(text) {
      if ((!has() && !coach()) || !text) return false;
      unpend(); clearTimeout(graceT); hush();
      if (bare < 0 && !redo && chosen().forced) { redo = true; bare = 0; stale = true; }
      wait = { text, rate: SC.CUE.RATE, again: true }; drain(); return true;
    },
    // 설정 화면에 보여 줄 것: has 말하기 기능이 있는가, list 한국어 목소리 [{ key, label, robot }], key 지금 쓰이는 선택('' = 자동),
    // forced 자동인데 기기의 기본 목소리가 응답하지 않아 목록의 첫 목소리로 말하는 중인가
    coach,
    voices() {
      if (!has() && !bank) return { has: false, list: [], key: '', forced: false };
      const s = pick();
      return { has: true, list: s.list, key: s.key || (bank && S.vox && has() ? 'baro:device' : ''), forced: s.forced, trainer: !!bank, device: has() };
    },
    // fn = 목록이 바뀌었거나(voiceschanged) 안전장치가 목소리를 바꿨을 때 부를 것
    init(fn) {
      onList = fn || null;
      if (window.BaroVoice) bank = window.BaroVoice.create(tell);
      try {
        const s = syn();
        if (!s) return;
        pick();
        if (s.addEventListener) s.addEventListener('voiceschanged', () => { stale = true; tell(); });
      } catch (e) {}
    }
  };
})();
Voice.init(() => voxFill());
const say = text => Voice.say(SC.spoken(text)); // 안내의 숫자 · 영문 · 기호는 한글로 옮겨 말한다 (화면의 글은 그대로)
/* 설정의 '목소리' 줄 (v7.3). 무엇으로 말할지와 목록은 Voice.voices()(= session.js의 SC.voicePick). 말하기 기능이 없는 브라우저에서는 줄을 그리지 않는다.
 * 고르면 바로 저장한다. S.vox가 비어 있으면 바로 코치 우선, baro:device는 기기 자동 선택, 나머지는 사용자가 고른 기기 목소리다. '들어 보기'는 음성 안내가 꺼져 있어도 누른 그 자리에서 말한다 */
let voxH = ''; // 지금 그려 둔 선택 칸의 안쪽 (목록이 그대로면 다시 그리지 않는다)
let voxLate = false; // 고르는 중이라 새 목록을 넣지 못했다: 초점이 떠나면 채운다 (아래 voxFill · 초점이 떠날 때)
function voxHelp(forced) {
  const state = Voice.coach && Voice.coach();
  if (state === 'ready') return '오프라인에서도 바로 코치가 안내해요. 음성이 없는 문구는 기기가 읽어요.';
  if (state === 'loading') return '바로 코치 음성을 준비 중이에요. 잠시 기기 목소리로 안내해요.';
  if (state === 'failed') return '바로 코치를 불러오지 못해 기기 목소리로 안내해요';
  return forced ? '기본 목소리가 응답하지 않아 목록의 첫 목소리로 말해요' : '자동은 기기의 기본 한국어 목소리예요 · 아이폰은 웹 앱에 목소리를 몇 가지만 내줘요';
}
function voxOpts(v) {
  const trainer = v.trainer ? '<option value="">바로 코치 · AI 음성</option>' : '';
  const auto = v.trainer ? 'baro:device' : '';
  const device = v.device === false ? '' : `<option value="${auto}"${auto && auto === v.key ? ' selected' : ''}>자동 · 기기 기본 목소리</option>`;
  return trainer + device + v.list.map(x => `<option value="${esc(x.key)}"${x.key === v.key ? ' selected' : ''}>${esc(x.label)}${x.robot ? ' · 기계음' : ''}</option>`).join('');
}
function voxRow() {
  const v = Voice.voices(); if (!v.has) return '';
  voxH = voxOpts(v); voxLate = false;
  return `<div class="set vox"><label for="voxSel">목소리</label><button class="btn ghost" id="voxTry" aria-label="목소리 들어 보기">들어 보기</button><span class="selw"><select id="voxSel" aria-describedby="voxD">${voxH}</select></span><small class="st" id="voxD" aria-live="polite">${voxHelp(v.forced)}</small></div>`;
}
// 목록이 나중에 왔거나(voiceschanged) 기본 목소리가 응답하지 않아 목록의 것으로 넘어갔다(또는 '들어 보기'로 다시 해 보아 되돌아왔다): 설정이 떠 있으면 그 줄만 고친다. 고르는 중(선택 칸에 초점)이면 목록은 건드리지 않는다
// (목소리를 골랐을 때는 설명 줄만 고친다: 아래 고르는 자리)
// 고르는 중에 온 목록은 초점이 떠난 뒤에 넣는다(v7.4, voxLate): 전에는 탭을 다시 열 때까지 옛 목록이 남았다. 설명 줄은 저절로 바뀌므로 화면 읽기 프로그램에 알린다(aria-live)
function voxFill() {
  const el = $('#voxSel'); if (!el) return;
  const v = Voice.voices(), h = voxOpts(v);
  voxLate = h !== voxH && document.activeElement === el;
  if (h !== voxH && !voxLate) el.innerHTML = voxH = h;
  setTxt($('#voxD'), voxHelp(v.forced));
}

/* ---------- 다음 운동 일정 / 알림 ---------- */
function nextAt(plan, from) {
  if (!plan.days.length) return null;
  const [h, m] = plan.time.split(':').map(Number);
  for (let d = 0; d <= 7; d++) {
    const x = new Date(from); x.setDate(x.getDate() + d); x.setHours(h, m, 0, 0);
    if (plan.days.includes(x.getDay()) && x > from) return x;
  }
  return null;
}
function untilText(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return '지금';
  if (m < 60) return m + '분 후';
  const h = Math.floor(m / 60);
  if (h < 24) return h + '시간 ' + (m % 60) + '분 후';
  return Math.floor(h / 24) + '일 ' + (h % 24) + '시간 후';
}
function dayLabel(d) {
  const diff = Math.round((new Date(ymd(d) + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 864e5);
  return (diff === 0 ? '오늘' : diff === 1 ? '내일' : DAYS[d.getDay()] + '요일') + ' ' + hm(d);
}
function reminder() {
  const now = new Date(), n = nextAt(S.plan, new Date(now - 30 * 60000));
  if (!n) return null;
  const diff = n - now;
  if (S.history.some(h => h.date === ymd(n) && h.t >= n - 3 * 3600e3)) return null;
  if (diff <= 0) return { n, state: 'now' };
  if (diff <= S.plan.lead * 60000) return { n, state: 'soon' };
  return null;
}
async function notify(title, body) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
    if (reg) reg.showNotification(title, { body, icon: 'icons/icon-192.png', tag: 'baro-plan' });
    else new Notification(title, { body, icon: 'icons/icon-192.png' });
  } catch (e) {}
}
let lastRem = '';
function checkReminder() {
  const r = reminder(), key = r ? r.state + ymd(r.n) + hm(r.n) : '';
  if (r && S.plan.notify && S.notified !== key) {
    S.notified = key; save();
    const x = rec(S.plan.min);
    notify(r.state === 'now' ? '운동 시간이에요' : `${untilText(r.n - new Date())} 운동`, `${minLabel(S.plan.min)} · ${GOALS[x.focus]} 중심으로 추천해 뒀어요`);
  }
  if (key !== lastRem) { lastRem = key; if (!P && (location.hash || '#home') === '#home') route(); }
}
function ics() {
  const p = S.plan, n = nextAt(p, new Date());
  if (!n) return null;
  const st = n.getFullYear() + pad(n.getMonth() + 1) + pad(n.getDate()) + 'T' + pad(n.getHours()) + pad(n.getMinutes()) + '00';
  const now = new Date(), stamp = now.getUTCFullYear() + pad(now.getUTCMonth() + 1) + pad(now.getUTCDate()) + 'T' + pad(now.getUTCHours()) + pad(now.getUTCMinutes()) + '00Z';
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Baro//KO', 'BEGIN:VEVENT', 'UID:baro-weekly-plan@baro', 'DTSTAMP:' + stamp,
    'DTSTART:' + st, 'DURATION:PT' + p.min + 'M', 'RRULE:FREQ=WEEKLY;BYDAY=' + p.days.map(d => DAYS_ICS[d]).join(','),
    'SUMMARY:바로 · 정렬 운동 ' + minLabel(p.min), 'DESCRIPTION:앱을 열면 지난 기록을 보고 오늘 루틴을 추천해요',
    'BEGIN:VALARM', 'TRIGGER:-PT' + p.lead + 'M', 'ACTION:DISPLAY', 'DESCRIPTION:곧 운동 시간이에요', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
// iCalendar 규칙: 한 줄은 75바이트까지, 넘으면 공백으로 시작하는 다음 줄로
function fold(line) {
  const enc = new TextEncoder(), out = [];
  let cur = '', n = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; }
    cur += ch; n += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}
async function saveFile(name, text, type) {
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return true;
  } catch (e) { return false; }
}
// 파일을 기기 밖으로 보낸다(v7.2). 공유 시트를 쓸 수 있으면 그쪽으로(파일 앱에 저장 · AirDrop · 나에게 메일), 아니면 지금까지의 내려받기 링크로. 둘 다 하지는 않는다.
//   홈 화면에 설치한 앱에서는 내려받기 링크가 잘 듣지 않는 기기가 있어 공유 시트가 먼저다. 공유할 수 있는 파일인지는 브라우저가 정한다(canShare)
//   돌려주는 값: 'shared' 공유 시트로 보냄 · 'saved' 내려받기 링크 · 'cancel' 공유 시트를 그냥 닫음(오류가 아니다: 아무것도 하지 않는다) · 'fail' 어느 쪽도 안 됨
//   공유 시트가 닫힘 말고 다른 까닭으로 안 열리면(권한 · 형식) 아무것도 보내지 않은 것이므로 내려받기 링크로 넘어간다
//   공유 시트가 떠 있는 동안 한 번 더 눌리면 아무것도 하지 않는다('cancel'): 둘째 공유는 브라우저가 거절하는데(InvalidStateError), 그것을 내려받기 링크로 넘기면
//   공유와 내려받기가 함께 나가고 시트를 그냥 닫아도 백업한 것으로 적힌다 (v7.2 검토)
//   다만 1분(SEND_HOLD)이 지나면 다시 받는다(v7.2 재검토): 공유가 끝났다는 답이 영영 오지 않으면(시트를 닫아도 답하지 않는 기기) 앱을 다시 열 때까지 내보내기가 죽어 있었다.
//   sending = 내보내기를 시작한 때(ms, 0 = 하고 있지 않음). 나중에 시작한 내보내기가 있으면 먼저 것이 끝나도 그 표시를 지우지 않는다
const SEND_HOLD = 60000;
let sending = 0;
const backupPrivacy = '백업 파일에는 운동 기록과 설정이 암호화 없이 담겨요. 나만 볼 수 있는 곳에 보관해 주세요.';
// 계정 전환이나 다른 탭의 저장으로 상태가 교체된 뒤에는 이전 파일 작업을 이어 가지 않는다.
function backupOwner() {
  const state = S, uid = signedInUid;
  return () => state === S && uid === signedInUid && (!localOwner || localOwner === uid);
}
async function sendFile(name, text, type, current = () => true) {
  const t0 = Date.now();
  if (!current() || (sending && t0 - sending < SEND_HOLD)) return 'cancel';
  sending = t0;
  try {
    let file = null;
    try { file = new File([text], name, { type }); if (!(navigator.canShare && navigator.share && navigator.canShare({ files: [file] }))) file = null; } catch (e) { file = null; }
    if (file) {
      try { await navigator.share({ files: [file] }); return 'shared'; }
      catch (e) { if (e && e.name === 'AbortError') return 'cancel'; }
      if (!current()) return 'cancel';
    }
    return (await saveFile(name, text, type)) ? 'saved' : 'fail';
  } finally { if (sending === t0) sending = 0; }
}
// 기록 백업 내보내기 (설정의 '내보내기'와 결과 화면의 한 줄이 함께 쓴다). 내보냈으면 그때를 적어 둔다(S.bk): 백업 파일에도 같은 값이 들어간다.
//   공유 시트를 그냥 닫았으면 적지 않는다. 돌려주는 값은 sendFile과 같고, 예시 기록이면 'none'
//   적어 둔 때는 뒤로 가지 않는다(v7.4): 답이 없던 먼저 공유가 나중에 한 내보내기보다 늦게 끝나면 먼저 누른 때로 되돌아갔다. 파일에 적는 값은 저마다 누른 때 그대로
async function exportBackup() {
  if (S.demo) return 'none';
  if (sending && Date.now() - sending < SEND_HOLD) return 'cancel'; // 진행 중에 다시 누른 탭은 취소로 집계하지 않는다.
  const current = backupOwner();
  const now = Date.now(), how = await sendFile(`baro-backup-${today()}.json`, JSON.stringify({ app: 'baro', exported: new Date(now).toISOString(), data: { ...S, bk: now } }), 'application/json', current);
  if (!current()) return 'cancel';
  if (how === 'shared' || how === 'saved') { S.bk = Math.max(SC.bkAt(S, Date.now()), now); save(); }
  backupResult(how);
  return how;
}
function backupResult(how) {
  if (how === 'cancel') void usage.record('backup_cancelled');
  else if (how === 'fail') void usage.record('backup_failed');
  else void usage.record('backup_finished');
}
const SENT = { shared: '내보냈어요', saved: '내보냈어요', fail: '이 화면에선 저장할 수 없어요', none: '아직 내 기록이 없어요' }; // 버튼에 적는 결과 ('cancel'은 그대로 둔다)

/* ---------- 온/오프라인 ---------- */
let offlineReady = 'checking';
const offlineText = () => ({ ready: '준비 완료 · 인터넷 없이 카메라 코치까지 가능', partial: '앱은 준비됨 · 자세 인식 모델 받는 중', pending: '처음 열 때 저장 중', checking: '확인 중', unsupported: '이 화면에선 지원 안 됨 (설치한 앱에서 가능)' }[offlineReady]);
async function checkOffline() {
  try {
    if (!('serviceWorker' in navigator) || !window.caches) { offlineReady = 'unsupported'; return; }
    const hit = await caches.match('models/pose_landmarker_lite.task'), shell = await caches.match('app.js');
    offlineReady = hit && shell ? 'ready' : shell ? 'partial' : 'pending';
  } catch (e) { offlineReady = 'unsupported'; }
}
// 자세 인식 파일(약 15MB)이 저장돼 있지 않으면 서비스 워커에 받아 두라고 알린다 (설치가 끊겼거나 저장 공간이 비워진 뒤에도 스스로 채워지게)
async function fillOffline() {
  await checkOffline();
  if (offlineReady === 'partial') try { const reg = await navigator.serviceWorker.getRegistration(); if (reg && reg.active) reg.active.postMessage('ai'); } catch (e) {}
  // 설정을 쓰는 도중 모델이 준비되어도 입력 값과 초점은 유지한다.
  setTxt($('#offlineState'), offlineText());
}
/* 위쪽 알림 줄(#warn): 한 번에 하나만, 급한 것부터.
 * newer 더 새 버전의 저장본 / saveBad 저장 실패 / lost 저장본을 읽지 못함 / notice 한 번 보고 닫는 알림 */
function renderTop() {
  $('#demo').hidden = !S.demo;
  const w = $('#warn'); if (!w) return;
  const m = newer ? ['더 새 버전에서 쓴 기록이에요 · 앱을 완전히 닫았다가 다시 열어 주세요', '']
    : saveBad ? ['저장하지 못했어요 · 설정에서 백업을 내보내 주세요', '']
    : lost && !lostSeen ? ['저장된 기록을 읽지 못했어요 · 원본은 설정의 기록 관리에서 내보낼 수 있어요', '<button id="warnOk">확인</button>']
    : notice ? [notice, '<button id="warnOk">확인</button>'] : null;
  const html = m ? `<span>${m[0]}</span>${m[1]}` : '';
  if (w.dataset.h !== html) { w.dataset.h = html; w.innerHTML = html; }
  w.hidden = !m; w.classList.toggle('bad', newer || saveBad);
}
// 화면 읽기 프로그램에 한 줄 알리기 (다시 그려도 사라지지 않는 자리 #live)
// 시트가 열려 있으면 시트 쪽 자리(sheetLive)에 알린다: 운동 화면 위에 연 단계별 보기에서는 밑의 앱(#live가 든 .app)이 통째로 꺼져 있어(inert) 읽히지 않는다
const sheetLive = document.createElement('p');
sheetLive.className = 'sr'; sheetLive.setAttribute('aria-live', 'polite'); $('#sheet').appendChild(sheetLive);
const announce = t => { const el = $('#sheet').hidden ? $('#live') : sheetLive; if (el) { el.textContent = ''; setTimeout(() => { el.textContent = t; }, 60); } };

/* ---------- 공통 조각 ---------- */
// 3칸 선택(role=radio): 탭으로는 고른 칸 하나에만 서고, 화살표로 옮기면 바로 선택된다 (keydown 참고)
const rad = on => `role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" class="${on ? 'on' : ''}"`;
const timeSeg = (cur, attr = 'min') => `<div class="seg" role="radiogroup" aria-label="운동 시간">${MINUTES.map(m => `<button ${rad(m === cur)} data-${attr}="${m}">${minLabel(m)}</button>`).join('')}</div>`;
/* 새 동작: 끝까지 한 적이 2번 미만인 동작(그 난이도의 변형 기준, 세는 법은 session.js의 '새 동작'). 예시 기록은 내가 한 운동이 아니므로 세지 않는다 */
const myHist = () => (S.demo ? [] : S.history);
// 이 루틴의 계획 시간: est 루틴 시간 · extra 새 동작의 긴 준비로 더 걸리는 시간(초) · fresh 새 동작 id들 · first 그 가운데 처음 하는 동작 수 · changed 달라진 점이 있는 동작
const planOf = r => SC.planned(myHist(), r.steps, r.level);
const newTag = on => (on ? '<i class="nt">새 동작</i>' : '');
// 아는 동작인데 이 난이도에서 하는 법이 달라졌다(session.js의 '달라진 점'): 새 동작보다 옅은 표시
const chTag = on => (on ? '<i class="nt ch">달라진 점</i>' : '');
// '새 동작 미리 익히기'로 가는 한 줄 버튼 (홈 카드 · 루틴 시트 공통, from = 어디서 열었는가): 새 동작이 있을 때만 나온다. '시작'만 누르는 사람도 익히기를 지나치지 않게.
// 새 동작은 준비가 길어 루틴이 그만큼 더 걸린다: 그 시간도 이 줄에 적는다 (고른 시간 ±3%의 약속은 익히기 덤을 뺀 루틴 시간에 대한 것)
// 무엇이 길어지는지 적는다(v7.2 재검토: '2분 5초쯤 더 걸려요'만 적으니 미리 익히기가 그만큼 걸리는 것으로 읽혔다). 390px에서 한 줄에 들어가는 길이로
const learnBtn = (pl, from) => (!pl.extra ? '' : `<button class="xtra" data-learn="0" data-from="${from}"><b>새 동작 ${pl.fresh.length}개 미리 익히기</b><span>운동이 ${SC.durText(pl.extra)}쯤 길어져요</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>`);
// 쓰던 사람이 v7을 처음 열었을 때 홈에 한 번 보이는 알림(S.tip): 동작 구성이 단순으로 바뀌었고 어디서 되돌리는지.
// 여기서 바로 되돌릴 수도 있다(설정에서는 운동과 프로필을 펼쳐야 보인다). '확인'을 누르거나, 되돌리거나, 설정에서 직접 고르면 사라진다
const tipNote = () => (S.tip === 'mode' && !S.demo ? `<div class="tipn" role="status"><p><b>동작 가짓수를 줄였어요</b>쉬운 기본 동작 몇 가지를 반복해요. 나중에 바꾸려면 설정에서 '운동과 프로필'을 열어 동작 구성을 골라요.</p><div class="tipb"><button class="btn ghost" id="tipFull">일반으로 되돌리기</button><button class="btn ghost" id="tipOk">확인</button></div></div>` : '');
// 홈의 한 번 보는 알림이 놓이는 자리(v7.2): 시간 칸과 루틴 카드 사이. 한 번에 하나만 보여 주고, 알림마다 제 버튼으로 닫는다
// 쉬워졌을 때 다음 단계를 권하는 알림(v7.2, 규칙과 글은 session.js의 '쉬워지면 한 번 알리기'): 올리기(난이도 또는 동작 구성을 바꾸고 그 동작들의 시간 조절을 처음으로) · 그대로(4주 동안 다시 묻지 않는다)
const upNote = () => { const o = SC.levelUp(S, today()); if (!o) return ''; const t = SC.upText(o, S.mode); return `<div class="tipn" role="status"><p><b>${t.head}</b>${t.ask} ${t.more}.</p><div class="tipb"><button class="btn ghost" id="upYes">${t.yes}</button><button class="btn ghost" id="upNo">${t.no}</button></div></div>`; };
const homeNote = () => tipNote() || upNote();
// 난이도 3칸 선택: 홈·루틴 시트·운동 안내 어디서 바꿔도 같은 설정(S.level)이 바뀐다
const lvSeg = (extra = '') => `<div class="seg lv" role="radiogroup" aria-label="난이도">${SC.LEVEL_KEYS.map(l => `<button ${rad(l === S.level)} data-lv="${l}"${extra}>${LEVELS[l].name}</button>`).join('')}</div>`;
// 난이도 설명 한 줄: 무엇이 달라지는지 + 바로 투어 성장이 빠른지 느린지(SC.growText: golf.js의 LVMUL 숫자를 말로. 보통은 적지 않는다)
// 난이도가 생기기 전(v5까지)의 기록이 있는 사람에게는 이지가 예전 그 강도임을 알려 준다 (기본이 보통으로 바뀌어 전보다 세게 느껴지므로)
// 휴식은 그 난이도의 기본값이 아니라 지금 추천된 루틴의 값을 적는다: 단순 구성은 버티기 뒤에 더 쉬고, 힘들었던 동작이 많으면 모든 동작에서 더 쉰다
// (줄에는 '휴식 10초'인데 루틴의 모든 줄이 '휴식 20초'인 일이 없게). 세트가 둘 이상인 운동들의 값이 모두 같으면 '휴식 20초', 다르면 '휴식 20~25초'
const restText = r => { const v = r.steps.filter(h => h.sets > 1).map(h => SC.restIn(h, r.level)), a = Math.min(...v), b = Math.max(...v); return !v.length ? '' : a === b ? `휴식 ${a}초` : `휴식 ${a}~${b}초`; };
const lvDesc = lv => { const r = rec(), rt = SC.lvKey(r.level) === lv ? restText(r) : ''; return [rt ? LEVELS[lv].desc.replace(/휴식 \d+초/, rt) : LEVELS[lv].desc, SC.growText(Golf.LVMUL[lv]), lv === 'easy' && S.history.some(h => !h.lv) ? '예전과 같은 강도' : ''].filter(Boolean).join(' · '); };
const lvPick = () => `${lvSeg()}<p class="lvd">${lvDesc(S.level)}</p>`;
const lvTag = lv => `<i class="lvb ${SC.lvKey(lv)}">${LEVELS[SC.lvKey(lv)].name}</i>`;
const xName = (id, lv) => SC.exAt(id, lv).name; // 그 난이도에서의 이름 (변형 동작이면 변형 이름)
const gTag = id => `<span class="gt ${EX[id].goal}">${GOALS[EX[id].goal]}</span>`;
// 어느 쪽을 카메라에 보일지(옆모습 · 정면 …)는 카메라로 할 때만 쓸모가 있다: 카메라 코치를 켰을 때만 붙인다(운동 중에는 그 운동을 카메라로 시작했는가 = P.camMode를 넘긴다)
const vTag = (id, on = S.cam) => (on ? `<span class="vt">${VIEWS[EX[id].view]}</span>` : '');
const mixBar = r => { // 목적별 실제 운동 시간 비율 (막대 안에 글자를 넣지 않고 아래에 범례)
  const G = SC.goalSec({ holes: r.steps.map(h => ({ ...h, d: 0 })) }), t = sum(Object.values(G)) || 1;
  const pc = GKEYS.map(g => [g, Math.round(G[g] / t * 100)]).filter(x => x[1] > 0);
  return `<div class="mix" role="img" aria-label="목적 비율 ${pc.map(([g, v]) => GOALS[g] + ' ' + v + '%').join(', ')}">${pc.map(([g, v]) => `<i class="${g}" style="flex:${v}"></i>`).join('')}</div>
    <div class="mixl">${pc.map(([g, v]) => `<span><i class="${g}"></i>${GOALS[g]} <b>${v}%</b></span>`).join('')}</div>`;
};

// 카메라 모드 스위치 (홈 카드·루틴 시트 공통, S.cam): 시작할 때 정하고 운동 중에는 켤 수 없다.
// 켜면 무엇이 달라지는지(바른 자세만 인정 → 인정된 만큼 바로 투어 코인)와 되돌릴 수 없다는 점을 한 줄로
// 홈은 접힌 상태에서도 점검할 수 있도록 요약 줄 옆에, 루틴 시트는 스위치 옆에 둔다.
const checkBtn = id => S.cam ? `<button class="check-link" id="${id}Check" data-cam-check="${id}" aria-label="카메라 10초 점검">10초 점검</button>` : '';
const camSwitch = id => `<div class="camset"><span>카메라 코치<small id="${id}D">${S.cam ? '바른 자세만 인정 · 인정된 만큼 코인' : '켜면 코인도 받아요 · 시작한 뒤엔 못 켜요'}</small></span>${id === 'camSheet' ? checkBtn(id) : ''}<button class="sw" role="switch" id="${id}" aria-checked="${S.cam}" aria-label="카메라 코치" aria-describedby="${id}D"></button></div>`;
// 시작 버튼: 카메라 모드로 시작하는지 버튼에서도 보이게 (시작한 뒤에는 바꿀 수 없으므로)
const startBtn = (r = rec()) => `<button class="btn big" data-start>${minLabel(r.min)} ${S.cam ? '카메라로 시작' : '운동 시작'} · ${r.steps.length}개 동작</button>`;

/* ---------- 홈 ---------- */
// 주간 목표: 일정에 정한 요일 수(없으면 3회)를 목표로 링을 채움 + 이번 주 요일별 점
const weekGoal = () => SC.weekGoal(S.plan);
// 연속 일수는 이틀부터 보여 준다(v7.4). 그 아래(0일 · 1일)면 그 자리에 이번 주 목표를 적는다: 위의 링과 같은 수(이번 주에 운동한 날 / 목표).
//   쉬는 날을 둔 일정(월 · 수 · 금)으로 하는 사람은 운동하는 날 아침마다 '0일 연속'을 봤다. 날마다 하는 사람에게는 하루를 거른 다음 날에만 달라진다.
//   돌려주는 값 [큰 글자, 연속인가]: 홈의 주간 카드 · 기록 탭의 첫 숫자 · 결과의 셋째 칸이 같은 값을 쓴다
const streakOr = () => { const n = streak(); return n >= 2 ? [`${n}일`, true] : [`${weekRounds()}/${weekGoal()}일`, false]; };
function weekCard() {
  const n = weekRounds(), g = weekGoal(), C = 2 * Math.PI * 34, pct = Math.min(1, n / g);
  const done = workDays(), mon = (new Date().getDay() + 6) % 7, [sv, row] = streakOr();
  const dots = ['월', '화', '수', '목', '금', '토', '일'].map((d, i) => { const k = ymd(dayOff(i - mon)), on = done.has(k); return `<span class="${on ? 'on' : ''}${i === mon ? ' now' : ''}"><i></i>${d}<em class="sr">${on ? ' 운동함' : ''}</em></span>`; }).join('');
  return `<section class="card week"><div class="wring"><svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="34" class="bg"/><circle cx="40" cy="40" r="34" class="fg" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - pct)).toFixed(1)}"/></svg><b>${n}<small>/${g}</small></b></div>
    <div class="wtxt"><small>이번 주 목표</small><b>${n >= g ? '달성했어요' : `${g - n}일 남았어요`}</b><span>${row ? `${sv} 연속 · ` : ''}${weekMin()}분</span></div>
    <div class="wdots">${dots}</div>
    ${nextCard()}</section>`;
}
function nextCard() {
  const n = nextAt(S.plan, new Date()), r = reminder();
  if (!n) return '<button class="week-plan" data-plan>운동 일정</button>';
  if (r) return `<section class="next hot"><div><small>${r.state === 'now' ? '지금 운동 시간이에요' : untilText(r.n - new Date()) + ' 시작'}</small><h3>${minLabel(S.plan.min)} 루틴이 준비됐어요</h3><p>${dayLabel(r.n)}</p></div><div class="acts"><button class="btn" data-planstart>바로 시작</button></div></section>`;
  return `<button class="week-plan" data-plan>다음 운동<span>${dayLabel(n)} · ${minLabel(S.plan.min)}</span></button>`;
}
// 홈에서 정렬 지수와 수평계를 같은 카드에 보여 준다. 캐릭터 그림 없이도 체크할 수 있다.
// 줄 전체가 누르는 자리다: 주간 체크할 때가 됐으면(한 번도 안 했을 때 포함) 체크를 열고, 아니면 기록 탭으로 간다.
// 세 가지 점수(골반 정렬 · 유연성 · 하체·코어)와 '다음 체크' 날짜는 기록 탭의 정렬 지수 카드에서 본다
// 처음 체크와 지수가 같으면 '처음과 같아요'(v7.4): 오른 것처럼 보이는 초록색 '+0'이 아니다. 오르거나 내린 날의 글과 색은 그대로
function levelRow() {
  const c = lastCheck(), first = S.checks[0], idx = SC.alignIndex(c), d0 = first && first !== c ? SC.alignIndex(first) : null, due = checkDue();
  const chg = idx == null || d0 == null ? '' : idx === d0 ? '<i class="same">처음과 같아요</i>' : `<i class="${idx > d0 ? 'up' : 'down'}">처음보다 ${idx > d0 ? '+' : ''}${idx - d0}</i>`;
  const body = `<svg class="vista" viewBox="0 0 264 112" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      <defs><linearGradient id="dawn"><stop stop-color="#14191c"/><stop offset="1" stop-color="#778f66"/></linearGradient></defs>
      <path fill="url(#dawn)" d="M0 0h264v112H0z"/><circle cx="196" cy="74" r="63" fill="#dcfa68"/>
      <path fill="#93ad6a" d="M72 76l46-25 13 5 35-22 34 25 21-6 22-23 21 15v67H72z"/>
      <path fill="#48674e" d="M54 100l57-21 20-13 9-2 19-12 25 13 35 10 45-24v61H54z"/>
      <path fill="#233c34" d="M77 112l75-31 5-12 4 10 4-15 4 16 23 14 38-13 6-20 4 16 6-23 7 20 5-13 6 19v32z"/>
      <path stroke="white" opacity=".65" stroke-width="1.3" fill="none" d="M97 31q5-1 8 3 0-5 6-6M114 23q4 0 6 2 1-4 4-4"/>
    </svg><canvas id="heroAvatar" width="200" height="200" aria-hidden="true"></canvas>
    <span class="lvn"><small>정렬 지수</small><span><b${idx == null ? ' class="none"' : ''}>${idx ?? '–'}</b>${chg}</span></span>
    <span class="lvg">${level(c, true)}${due ? `<em>${c ? '주간 체크하기' : '주간 체크 · 1분'}</em>` : ''}</span>
    <svg class="go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>`;
  return due ? `<button class="hero lvrow" data-check>${body}</button>` : `<a class="hero lvrow" href="#stats">${body}<span class="sr">기록 보기</span></a>`;
}
// 새 루틴의 설정이나 날짜가 달라져도 중단 전에 고른 순서와 난이도 그대로다.
function interruptedCard(d) {
  if (!SC.canResume(d)) return '';
  const i = d.res.length, r = d.r;
  return `<section class="next" data-interrupted>
    <div><small>${md(d.date)} · ${minLabel(r.min)} ${LEVELS[r.level].name} · ${mmss(Math.round(d.dur))} 진행</small>
      <h3>이어서 할까요?</h3><p>${i + 1}/${r.steps.length} · ${xName(r.steps[i].id, r.level)}부터${d.camOn ? ' · 카메라 켜짐' : ''}</p></div>
    <div class="acts"><button class="btn" data-continue-workout="${d.t0}">이어서 하기</button>
      <button class="btn ghost" data-end-workout="${d.t0}">여기까지 기록</button></div></section>`;
}
function gearNote(r) {
  return `<span class="gear-note">준비물 · ${SC.gearFor(r.steps).join(' · ') || '없음'}</span>`;
}
function caddieNote(r) {
  const id = S.golf && S.golf.caddie;
  if (!id || !r.steps.some(h => h.id === id)) return '';
  return `<div class="caddie-note"><span>캐디 추천 · ${xName(id, r.level)}</span><button data-uncaddie aria-label="캐디 추천 취소">담기 취소</button></div>`;
}
function homeView() {
  const r = rec(), pl = planOf(r), wk = regionLoad(ago(6), today());
  const now = new Date();
  return `
  <div class="home-shell"><div class="home-plan"><div class="hello"><small>${now.getMonth() + 1}월 ${now.getDate()}일 ${DAYS[now.getDay()]}요일</small><h1>${now.getHours() < 11 ? '좋은 아침이에요' : now.getHours() < 18 ? '오늘도 바르게' : '오늘 하루 정리해요'}</h1></div>
  ${interruptedCard(S.draft)}
  ${levelRow()}
  <section class="today">
    <h2>오늘의 운동</h2>
    <button id="trialQuick" aria-haspopup="dialog"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9"/><path d="M8 6v8l6-4z"/></svg>맨몸 30초 체험</button>
    ${timeSeg(S.min)}
    ${homeNote()}
    <div class="rec${pl.extra ? ' lrn' : ''}">
      <div class="rh">
        <h3>${GOALS[r.focus]} 중심 <small>${r.steps.length}가지 동작</small></h3>
        <button data-routine aria-label="오늘 루틴 전체 순서와 예상 시간">전체 순서</button>
        ${gearNote(r)}
      </div>
      ${caddieNote(r)}
      <div class="strip">${r.steps.map((h, i) => `<div><button id="preview${i}" data-ex="${h.id}">${poseFig(h.id, false, r.level)}<span>${i + 1}. ${SC.stripName(h.id, r.level)}</span></button></div>`).join('')}</div>
      ${learnBtn(pl, 'home')}
      <div class="workout-prefs">
        <details id="workoutOptions" class="fold2" ${stFold('options')}>
          <summary><span>난이도 ${LEVELS[S.level].name} · 카메라 ${S.cam ? '켬' : '끔'}</span></summary>
          ${lvPick()}
          ${camSwitch('camQuick')}
        </details>
        ${checkBtn('camQuick')}
      </div>
      <div class="go2">${startBtn()}</div>
    </div>
  </section>
  </div><aside class="home-records">
  ${weekCard()}
  ${Object.keys(wk).length ? `<section class="card"><h2>최근 7일 단련 부위</h2>
  <div class="bm">${bodyMap(wk)}<div><p class="lead"><b>${topRegions(wk).join(' · ')}</b></p><a class="more" href="#stats">기록 자세히</a></div></div></section>` : ''}
  <p class="note">통증이 있으면 바로 멈추세요. 의료 조언이 아니에요.</p></aside></div>`;
}
function goalWeek() {
  const G = goalLoad(ago(6), today()), t = sum(Object.values(G)), tg = target();
  if (!t) return '';
  return `<div class="gw">${GKEYS.map(g => `<div><span>${GOALS[g]}</span><i><em class="${g}" style="width:${G[g] / t * 100}%"></em><s style="left:${tg.t[g] * 100}%"></s></i><b>${Math.round(G[g] / t * 100)}%</b></div>`).join('')}</div>`;
}

/* ---------- 루틴 ---------- */
// 오늘 루틴 전체 순서 (홈의 '자세히'에서 아래로부터 올라오는 시트). v7.2: 목록이 먼저다 — 무엇을 · 어떤 순서로 · 얼마나.
//   제목 한 줄 → (새 동작이 있을 때만) 미리 익히기 한 줄 → 목록 → 아래에 접힌 두 줄(난이도 · 카메라 코치 / 이렇게 짠 이유) → 붙어 있는 시작 버튼
//   한 줄에는 분량 한 가지만(SC.qtyMain). 세트 사이 휴식이 그 난이도의 값과 다른 동작은 그 초를 다음 줄에(SC.qtyRest). '새 동작' 표시는 일부만 새 동작일 때 붙인다: 모두 새 동작이면 위의 한 줄이 이미 말한다
// 접힌 줄을 펼쳤는지는 시트를 새로 열 때(restore 아님) 잊는다. 시트 안에서 난이도 · 카메라를 바꾸거나 운동 안내에서 돌아올 때는 펼친 그대로 다시 그린다
let shOpen = {};
const nbsp = t => t.split(' · ').map(x => x.replace(/ /g, '\u00a0')).join(' · '); // 줄이 바뀔 때는 가운뎃점에서만 ('휴식 / 35초'로 갈리지 않게)
function routineSheet(restore, from) {
  const r = rec(), lv = r.level, pl = planOf(r), nw = pl.fresh, some = nw.length > 0 && nw.length < new Set(r.steps.map(h => h.id)).size;
  if (!restore) shOpen = {};
  const fold = (k, title, body) => `<details class="whyd shd" data-sh="${k}"${shOpen[k] ? ' open' : ''}><summary>${title}</summary>${body}</details>`;
  openSheet(`<button class="close" data-close aria-label="닫기">닫기</button>
  <h2 class="rtitle">오늘 루틴 · ${minLabel(r.min)} · ${r.steps.length}가지 · ${MODES[okMode(r.mode)].name}</h2>
  <p class="routine-estimate">준비와 휴식 포함 <b>약 ${SC.durText(pl.total)}</b></p>
  ${gearNote(r)}${caddieNote(r)}
  ${learnBtn(pl, 'routine')}
  <ol class="steplist">${r.steps.map((h, i) => { const tags = newTag(some && nw.includes(h.id)) + chTag(pl.changed.includes(h.id)); return `<li><button class="sitem" data-ex="${h.id}" data-back="routine"><span class="no">${i + 1}</span>${poseFig(h.id, false, lv)}<div><b>${xName(h.id, lv)}</b><span>${nbsp(SC.qtyMain(h, lv))}</span>${SC.qtyRest(h) ? `<span>${nbsp(SC.qtyRest(h))}</span>` : ''}${tags ? `<span>${tags}</span>` : ''}</div><span class="info" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></span></button></li>`; }).join('')}</ol>
  ${fold('opt', '난이도 · 카메라 코치', `${lvPick()}${camSwitch('camSheet')}`)}
  ${fold('why', '이렇게 짠 이유', `${mixBar(r)}<ul class="why">${r.reasons.map(x => `<li>${x}</li>`).join('')}</ul>`)}
  <div class="go2 stick">${startBtn()}</div>`, restore ? routineTop : 0);
  // 운동 안내에서 키보드로 돌아왔으면 초점을 떠났던 그 줄에 둔다(전에는 맨 위의 '닫기'로 갔다: 목록이 내려가 있으면 보이지 않는 자리이고, 다음 탭 키에 목록이 맨 위로 튀었다)
  const row = from ? $('#sheetBody').querySelector(`.sitem[data-ex="${from}"]`) : null; if (row) try { row.focus({ preventScroll: true }); } catch (e) {}
}
/* ---------- 자세 익히기 ----------
 * 단계별 보기(lrnView): 큰 그림 아래 단계 ①②③. 단계를 누르면 그 자세에서 멈추고 그 설명 줄이 밝아진다. '움직여 보기'(또는 같은 단계를 한 번 더)를 누르면 다시 움직인다.
 * '천천히'를 켜면 절반 속도. 그림 쪽이 흔한 실수를 주면 '이러면 안 돼요'에 그 자세와 고치는 법을 보여 준다.
 * 세 곳이 같은 화면을 쓴다: 운동 안내(도감·루틴에서 여는 시트) · 새 동작 미리 익히기(루틴의 새 동작만 차례로) · 운동 중 그림을 눌렀을 때.
 * 그림 파일이 없어도 된다: 단계는 설명 줄로 만들고(시작 · 동작 · 끝) 막대 그림이 그 자세에서 멈춘다. 흔한 실수는 그림 쪽 자료라 그때는 나오지 않는다. */
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// 익히기 자료: 그림 쪽이 주는 단계와 흔한 실수(PoseArt.guide). 점검하고 모자란 것을 채우는 일은 session.js(SC.guideSteps): 그림 쪽 단계가 없으면 설명 줄로 만든다
// 돌려주는 값 { steps [{ t, cue, i }], bad [{ i, text, fix }], own 그림 쪽이 준 단계인가(번호 점을 찍을 수 있다) }
function guideOf(id, lv) {
  let g = null;
  try { if (artHas(id, lv) && typeof window.PoseArt.guide === 'function') g = window.PoseArt.guide(id, SC.lvKey(lv)); } catch (e) {}
  const x = SC.exAt(id, lv), o = SC.guideSteps(x.cues.length, g, !!x.cue);
  return { steps: o.steps, own: o.own, bad: o.bad.map(x => ({ i: x.i, text: esc(x.text), fix: esc(x.fix) })) };
}
let lrnSlow = false; // '천천히': 화면을 넘겨도 고른 그대로 (저장하지는 않는다). 새 동작을 익히러 들어올 때는 켜 둔다
let highlightMuscles = false; // 익히기·운동 화면에 함께 적용하고 앱을 닫을 때 초기화
function compareMode(L, on, which = 0) {
  const stage = L.querySelector('.study-stage'), row = L.querySelector('.comparison');
  const old = stage.querySelector('.compare-pose');
  if (old) { old.width = old.height = 0; old.remove(); }
  const b = guideOf(L.dataset.ex, L.dataset.lv).bad[which];
  on = !!(on && b && stage.querySelector('canvas.live'));
  L.querySelector('[data-compare]').setAttribute('aria-pressed', on);
  for (const button of L.querySelectorAll('[data-example]')) button.setAttribute('aria-pressed', on && +button.dataset.example === which);
  L.classList.toggle('comparing', on);
  row.hidden = !on;
  if (!on) return;
  stage.insertAdjacentHTML('beforeend', `<canvas class="compare-pose" data-bad="${b.i}" role="img" aria-label="흔한 실수 · ${b.text}"></canvas>`);
  row.querySelector('p').innerHTML = `<b>${b.text}</b> · ${b.fix}`;
  animKick();
}
// side: 운동 중 좌우 운동의 두 번째 쪽에서 열었으면 1 (캐릭터 그림을 그쪽으로 뒤집어 보여 준다)
// 줄어든 움직임(기기 설정)에서는 그림이 저절로 움직이지 않는다: 첫 단계(시작 자세)를 골라 둔 채로 열고, '한 번 움직여 보기'를 누르면 한 바퀴만 보여 준다
function lrnView(id, lv, side) {
  const ex = SC.exAt(id, lv), g = guideOf(id, lv), calm = still.matches && g.steps.length > 0, s0 = g.steps[0];
  const chip = (x, i) => { const nm = SC.stepName(g.steps, i); return `<button ${rad(calm && !i)} data-lstep="${i}" data-t="${x.t}" data-cue="${x.cue}"${g.own ? ` data-dot="${x.i}"` : ''}${nm ? '' : ` aria-label="${i + 1}단계"`}><i>${i + 1}</i>${nm}</button>`; };
  return `<div class="lrn" data-ex="${id}" data-lv="${ex.lv}"${lrnSlow ? ' data-slow="1"' : ''}${side ? ' data-side="1"' : ''}${calm ? ` data-step="0" data-t="${s0.t}"${g.own ? ` data-dot="${s0.i}"` : ''}` : ''}>
    <div class="pv">
      <div class="compare-labels"><b>바른 자세</b><b>흔한 실수</b></div>
      ${poseFig(id, 'lrn', lv)}
      ${g.bad.length ? `<div class="comparison" hidden>
        ${g.bad.length > 1 ? g.bad.map((b, i) => `<button data-example="${i}" aria-pressed="false">실수 ${i + 1}</button>`).join('') : ''}
        <p role="status"></p></div>` : ''}
    </div>
    <div class="seg lsteps" style="--n:${g.steps.length}" role="radiogroup" aria-label="단계별 보기">${g.steps.map(chip).join('')}<button ${rad(!calm)} data-lstep="go">${still.matches ? '한 번 움직여 보기' : '움직여 보기'}</button></div>
    <button class="lslow" role="switch" data-lslow aria-checked="${lrnSlow}" aria-label="천천히 보기 (절반 속도)"><small>${still.matches ? '단계를 눌러 자세를 봐요' : '단계를 누르면 그 자세에서 멈춰요'}</small><span>천천히</span><i class="sw" aria-hidden="true"></i></button>
    <div class="learn-tools">
      <button data-freeze>${calm ? '재생' : '정지'}</button>
      ${g.bad.length ? '<button data-compare aria-pressed="false">자세 비교</button>' : ''}
      ${artHas(id, lv) ? `<button data-muscles aria-pressed="${highlightMuscles}">근육 강조</button>` : ''}
    </div>
    <p class="muscle-label"${highlightMuscles ? '' : ' hidden'}>자극 부위 · ${topRegions(ex.mus).join(' · ')}</p>
    <ol class="lcues">${ex.cues.map(x => (x === ex.cue ? `<li class="lvc"><span>${lvTag(ex.lv)}${x}</span></li>` : `<li>${x}</li>`)).join('')}</ol>
    ${g.bad.length ? `<div class="lbad"><h3>이러면 안 돼요</h3>${g.bad.map(b => `<div class="lbi"><canvas class="pose pfig" data-ex="${id}" data-lv="${ex.lv}" data-bad="${b.i}" width="200" height="130" role="img" aria-label="잘못된 자세: ${b.text}"></canvas><p><b>${b.text}</b><span>${b.fix}</span></p></div>`).join('')}</div>` : ''}
  </div>`;
}
// 지금 보여 주는 단계의 설명 줄을 밝히고(목록의 그 줄 + 그림 바로 아래 한 줄), 움직이는 동안에는 그 단계의 칩에도 표시한다.
// sg = 움직이는 그림의 구간(0 시작 자세 · 1 가는 중 · 2 끝에서 멈춤 · 3 돌아오는 중, −1 표시 없음). 단계를 골라 멈췄으면 그 단계가 먼저다
// 어느 구간에 어느 단계를 밝힐지는 session.js(SC.stepAt): 단계의 위치(t)로 정한다
function lrnMark(L, sg) {
  const chips = [...L.querySelectorAll('.lsteps [data-t]')], fz = L.dataset.step;
  const i = fz ? +fz : SC.stepAt(sg, chips.map(b => ({ t: +b.dataset.t })));
  chips.forEach((b, k) => b.classList.toggle('now', !fz && k === i));
  const cue = chips[i] ? +chips[i].dataset.cue : -1;
  L.querySelectorAll('.lcues li').forEach((li, k) => li.classList.toggle('on', k === cue));
  // 그림 아래 한 줄: 밝힐 단계가 없는 구간(돌아오는 중 등)에는 앞의 글을 그대로 둔다(깜박이지 않게)
  const now = L.querySelector('.lnow'), txt = cue >= 0 ? SC.exAt(L.dataset.ex, L.dataset.lv).cues[cue] : '';
  if (now && txt && now.textContent !== txt) now.textContent = txt;
}
// 단계(b = 그 칩, 없으면 '움직여 보기')를 고른 상태로 바꾼다: 고른 칸 표시와 그림이 멈출 자리
function lrnSet(L, b) {
  const on = b || L.querySelector('[data-lstep="go"]');
  delete L.dataset.frozen;
  L.querySelector('[data-freeze]').textContent = b ? '재생' : '정지';
  delete L.dataset.once;
  if (!b) { delete L.dataset.step; delete L.dataset.t; delete L.dataset.dot; L._ms = 0; if (still.matches) L.dataset.once = 1; } // 줄어든 움직임: 직접 누른 것이니 한 바퀴만 보여 준다
  else { L.dataset.step = b.dataset.lstep; L.dataset.t = b.dataset.t; if (b.dataset.dot != null) L.dataset.dot = b.dataset.dot; else delete L.dataset.dot; }
  for (const x of L.querySelectorAll('[data-lstep]')) { x.classList.toggle('on', x === on); x.setAttribute('aria-checked', x === on); x.tabIndex = x === on ? 0 : -1; }
  for (const el of L.querySelectorAll('.pose.live')) delete el.dataset.ft;
  const w = L.querySelector('.pwrap'); if (w) delete w.dataset.sg;
  lrnMark(L, -1);
  return on;
}
// 단계 칩을 눌렀다: 그 단계에서 멈춘다. '움직여 보기'나 이미 고른 단계를 다시 누르면 처음부터 움직인다
function lrnPick(b) {
  const L = b.closest('.lrn'); if (!L) return;
  const go = b.dataset.lstep === 'go' || b.getAttribute('aria-checked') === 'true', on = lrnSet(L, go ? null : b);
  const li = go ? null : L.querySelectorAll('.lcues li')[+b.dataset.cue];
  announce(go ? '움직여 보기' : `${+b.dataset.lstep + 1}단계 · ${li ? li.textContent : ''}`);
  if (document.activeElement === b && on !== b) on.focus({ preventScroll: true });
  animKick();
}
// 새 동작 미리 익히기: 오늘 루틴의 새 동작만 차례로 넘겨 본다. 마지막 동작에서는 '다음' 자리에 시작 버튼이 온다
// 루틴 시트에서 열었으면 위에 '루틴'으로 돌아가는 버튼이 있고, 홈에서 바로 열었으면(learnFrom 'home') 닫으면 홈이다
let learnFrom = 'routine';
function learnSheet(i) {
  const r = rec(), lv = r.level, ids = planOf(r).fresh, home = learnFrom === 'home';
  if (!ids.length) return home ? closeSheet() : routineSheet(true);
  i = Math.max(0, Math.min(ids.length - 1, i | 0));
  const id = ids[i], e = SC.exAt(id, lv), h = r.steps.find(x => x.id === id), last = i === ids.length - 1;
  openSheet(`${home ? '' : '<button class="back" data-routine aria-label="루틴으로"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>루틴</button>'}<button class="close" data-close aria-label="닫기">닫기</button>
    <p class="lpos"><b>새 동작 미리 익히기</b><span aria-label="${ids.length}개 가운데 ${i + 1}번째">${i + 1} / ${ids.length}</span></p>
    <h2 class="lname">${e.name}</h2><p class="ltags">${gTag(id)}${vTag(id)}<span class="lrp">${SC.repText(id, lv, h.sec)}</span></p>
    ${lrnView(id, lv)}
    <div class="go2 stick learn-actions">${trialButton(h.sec, i)}${i ? `<button class="btn ghost" data-learn="${i - 1}">이전</button>` : ''}${last ? startBtn() : `<button class="btn big" data-learn="${i + 1}">다음</button>`}</div>`);
  announce(`새 동작 ${ids.length}개 가운데 ${i + 1}번째 · ${e.name}`);
}

// 운동 탭. 검색어와 필터는 이 창에서만 유지한다. 즐겨찾기는 기록과 함께 백업하지만 추천에는 쓰지 않는다.
let libraryQuery = '', exerciseGoal = 'all', savedOnly = false;
const bookmark = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12q1 0 1 1v17l-7-5-7 5V4q0-1 1-1z"/></svg>';
function exerciseMatches() {
  const compact = str => str.toLowerCase().replace(/\s/g, '');
  const term = compact(libraryQuery);
  return LIB.filter(id => {
    const e = EX[id];
    if ((exerciseGoal !== 'all' && e.goal !== exerciseGoal) || (savedOnly && !S.favorites?.includes(id))) return false;
    return !term || [e.name, xName(id, S.level), GOALS[e.goal], ...Object.keys(e.mus).map(k => REGIONS[k]), ...SC.gearFor([{ id }])].some(s => compact(s).includes(term));
  });
}
function exerciseTiles(ids) {
  if (!ids.length) return `<p class="empty-library">${savedOnly && !S.favorites?.length ? '동작 카드의 책갈피를 눌러 자주 보는 운동을 모아 두세요.' : '일치하는 동작이 없어요. 검색어나 필터를 바꿔 보세요.'}</p>`;
  return ids.map(id => {
    const e = EX[id], label = xName(id, S.level), gear = SC.gearFor([{ id }]);
    return `<article class="exercise-tile">
      <button data-ex="${id}" id="exercise-${id}"><span class="exercise-pose">${poseFig(id, false, S.level)}</span>
        <b>${label}</b><span>${topRegions(e.mus, 2).join(' · ')}</span><small>${gear.join(' · ') || '준비물 없음'}</small></button>
      <button class="bookmark" data-favorite="${id}" aria-label="${label} 즐겨찾기" aria-pressed="${!!S.favorites?.includes(id)}">${bookmark}</button>
    </article>`;
  }).join('');
}
function exercisesView() {
  const r = rec(), ids = exerciseMatches();
  return `<div class="library-title"><h1>운동 도감</h1><span id="matchCount" role="status">${ids.length}가지 동작</span></div>
    <button class="quick-plan" data-routine><span>오늘 루틴<b>${GOALS[r.focus]} 중심 · ${minLabel(r.min)}</b></span>
      ${poseFig(r.steps[0].id, false, r.level)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
    <div class="exercise-find"><label><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/></svg>
      <input type="search" id="exerciseQuery" maxlength="60" aria-label="동작, 부위, 준비물 검색" placeholder="동작, 부위, 준비물 검색"></label>
      <button id="savedOnly" aria-pressed="${savedOnly}">${bookmark}즐겨찾기</button></div>
    <div class="exercise-filter" role="radiogroup" aria-label="운동 목적">${['all', ...GKEYS].map(k => `<button ${rad(k === exerciseGoal)} data-goal="${k}">${GOALS[k] || '전체'}</button>`).join('')}</div>
    <div class="exercise-grid" id="exerciseTiles">${exerciseTiles(ids)}</div>`;
}
function refreshExercises(typing = false) {
  const ids = exerciseMatches();
  $('#matchCount').textContent = ids.length + '가지 동작';
  const grid = $('#exerciseTiles');
  // A committed filter replaces the result set. Keep the marker off the
  // DOM attributes and never attach a query, selected filter or exercise.
  grid.searchPending = typing;
  if (!typing) grid.resultsPage = {};
  grid.innerHTML = exerciseTiles(ids);
  figScan();
}
function finishExerciseSearch() {
  const grid = $('#exerciseTiles');
  if (grid?.searchPending) { grid.searchPending = false; grid.resultsPage = {}; }
}
document.addEventListener('input', e => {
  if (e.target.id === 'exerciseQuery') { libraryQuery = e.target.value; refreshExercises(true); }
});

// 운동 도감 (기록 탭 맨 아래): 접힌 한 줄로 있다가 누르면 그 자리에서 펼쳐진다(details/summary: 키보드·화면 읽기 프로그램이 펼침 상태를 안다).
// 기록 탭을 다시 열면 접혀 있다(libOpen은 route가 탭을 바꿀 때 끈다). 같은 탭 안에서 다시 그릴 때(운동 안내를 닫음, 목적 칩)는 펼친 그대로
let libF = 'all', libOpen = false;
// 펼친 안쪽: 목적 칩 + 그림 타일. 접혀 있는 동안에는 만들지 않는다 → 그림도 펼칠 때 처음 그린다
// 단순 구성이면 기본 동작(SC.SIMPLE, 그 순서대로)을 앞에 두고 '기본' 표시를 붙인다
function libBody() {
  const simple = S.mode === 'simple', basic = id => simple && SC.SIMPLE.includes(id);
  const ids = (simple ? [...SC.SIMPLE.filter(id => LIB.includes(id)), ...LIB.filter(id => !SC.SIMPLE.includes(id))] : LIB).filter(id => libF === 'all' || EX[id].goal === libF);
  return `<div class="chips" role="radiogroup" aria-label="목적">${[['all', '전체'], ...GKEYS.map(g => [g, GOALS[g]])].map(([k, v]) => `<button ${rad(libF === k)} data-libf="${k}">${v}</button>`).join('')}</div>
  ${simple ? `<p class="libn"><span class="bt">기본</span>단순 구성에서 하는 동작이에요</p>` : ''}
  <div class="lib">${ids.map(id => `<button data-ex="${id}">${poseFig(id)}${basic(id) ? '<span class="bt">기본</span>' : ''}<b>${EX[id].name}</b><span>${gTag(id)}${EX[id].ev ? `<span class="evs ${EX[id].ev.lv}">근거 ${EX[id].ev.lv}</span>` : ''}</span></button>`).join('')}</div>`;
}
function libSection() {
  return `<details class="card libd" id="libD"${libOpen ? ' open' : ''}><summary><h2>운동 도감 · ${LIB.length}가지</h2></summary><div id="libBody">${libOpen ? libBody() : ''}</div></details>`;
}
// 펼친 안쪽을 지금 상태로 다시 채운다 (펼침·접음, 목적 칩, 동작 구성이 바뀜)
function libFill() {
  const b = $('#libBody'); if (!b) return;
  b.resultsPage = {};
  b.innerHTML = libOpen ? libBody() : ''; figScan();
}
// 운동 안내: 지금 난이도 기준. 위의 3칸으로 난이도를 바꾸면 그 난이도에서 달라지는 것(변형·템포·요령)을 바로 볼 수 있다
function exSheet(id, back) {
  const lv = S.level, e = SC.exAt(id, lv), step = back || $('#view').dataset.r === 'home' ? rec().steps.find(h => h.id === id) : null;
  const sec = step ? step.sec : SC.holdSec(id, lv, S.prog[id] || 1); // 루틴에서 열었으면 그 루틴의 시간, 아니면 내 체감 배율 기준
  // 순서: 그림 → 단계 → 설명 → (흔한 실수) → 나머지(반복·폰 위치·왜 하는지·근거). 폰 위치와 '옆모습' 표시는 카메라 코치를 켰을 때만
  openSheet(`${back ? `<button class="back" data-routine="${id}" aria-label="루틴으로"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>루틴</button>` : ''}<button class="close" data-close aria-label="닫기">닫기</button>
    ${gTag(id)}${vTag(id)}${newTag(!!step && SC.isNew(myHist(), id, lv))}${chTag(!!step && SC.isChanged(myHist(), id, lv))}<h2 style="margin:8px 0 0">${e.name}</h2>${e.variant ? `<p class="vof">${e.base} · ${LEVELS[lv].name} 변형</p>` : ''}
    ${lvSeg(` data-ex="${id}"${back ? ' data-back="routine"' : ''}`)}
    ${lrnView(id, lv)}
    <p class="reps"><b>${SC.repText(id, lv, sec)}</b></p>
    ${S.cam ? `<div class="cgrow">${camGuide(id)}<p>${camText(id)}</p></div>` : ''}
    <p class="note" style="margin-top:4px">${e.why}</p>
    ${e.ev ? `<p class="ev"><span class="evl ${e.ev.lv}">근거 ${e.ev.lv} · ${SC.EV_LV[e.ev.lv]}</span> ${e.ev.t}</p>` : ''}
    <div class="go2 stick">${trialButton(sec)}</div>
`);
}

/* 체험은 정규 운동(P)과 분리한다. 카메라·음성·일정·임시 저장·투어 보상을 시작하지 않는다. */
let movementTrial = null;
function trialButton(sec, page = '') {
  const duration = Math.min(30, sec);
  return `<button class="btn big" id="trialStart" data-seconds="${duration}" data-page="${page}">이 동작 ${duration}초 해보기</button>`;
}
function trialBackButton(home) {
  return `<button class="close" id="trialReturn">${home ? '홈으로' : '설명으로'}</button>`;
}
function beginTrial(button) {
  if (P || movementTrial || document.hidden) return;
  const home = button.id === 'trialQuick', sheet = $('#sheetBody');
  const guide = sheet.querySelector('.lrn');
  if (!home && (!sheet.contains(button) || !guide)) return;
  const id = home ? 'hinge' : guide.dataset.ex;
  const lv = home ? 'easy' : guide.dataset.lv, ex = SC.exAt(id, lv);
  const seconds = home ? 30 : +button.dataset.seconds;
  const top = sheet.scrollTop, page = button.dataset.page, back = !!sheet.querySelector('.back');
  const restore = () => {
    if (home) return closeSheet();
    if (page !== '') learnSheet(+page);
    else exSheet(id, back);
    sheet.scrollTop = top;
    $('#trialStart')?.focus({ preventScroll: true });
  };
  const gear = SC.gearFor([{ id }]).join(' · ');
  openSheet(`<section class="motion-trial" role="dialog" aria-modal="true" aria-labelledby="trialName">
    ${trialBackButton(home)}
    <p class="trial-kicker">한 동작 체험 · ${seconds}초</p>
    <h2 id="trialName">${ex.name}</h2>
    <p class="trial-info">${gear ? '준비물 · ' + gear : '준비물 없음'} · 카메라 없이 따라 해요</p>
    <div class="pv trial-stage">${poseFig(id, 'lrn', lv)}</div>
    <p class="sr">${ex.cues.join('. ')}</p>
    <div class="trial-clock"><strong id="trialStatus" role="status"></strong><span role="timer"><b id="trialLeft">${seconds}</b>초 남음</span></div>
    <progress id="trialProgress" max="${seconds}" value="0" aria-label="체험 진행"></progress>
    <p class="trial-info">통증이 느껴지면 바로 멈추세요.</p>
    <div class="go2 stick"><button class="btn big" id="trialPause">일시정지</button></div>
  </section>`);
  const trial = movementTrial = { home, id, restore, total: seconds * 1000, half: seconds * 500, elapsed: 0,
    side: 0, paused: false, done: false, since: performance.now(), lastPress: -Infinity };
  trial.timer = setInterval(() => tickTrial(trial), 100);
  tickTrial(trial);
  $('#trialPause').focus({ preventScroll: true });
  announce(`${ex.name} · ${seconds}초 체험을 시작해요. ${ex.cues[0]}`);
  void usage.record('trial_started');
}
// Keep the time selected on Home and the weekly plan intact.
function quickTrialPlan() {
  const short = rec(10), full = rec(30);
  return `<div class="trial-plan trial-choices">
    <div class="go2"><button id="trialStart10" class="btn big" data-start aria-describedby="trialGear10">10분 본 운동 바로 시작</button></div>
    <div id="trialGear10">${gearNote(short)}</div>
    <button id="trialStart30" class="btn ghost" data-start aria-describedby="trialGear30">30분 운동 시작</button>
    <div id="trialGear30">${gearNote(full)}</div>
    ${trialBackButton(true)}
  </div>`;
}
function tickTrial(t) {
  if (t !== movementTrial || t.paused || t.done || document.hidden) return;
  const now = performance.now();
  t.elapsed = Math.min(t.total, t.elapsed + now - t.since);
  t.since = now;
  if (t.elapsed >= t.total) {
    t.done = true;
    clearInterval(t.timer);
    const r = rec();
    const interrupted = interruptedCard(S.draft);
    const quick = t.home && !interrupted;
    const next = interrupted || (quick ? quickTrialPlan() : `<div class="trial-plan">
        <button data-routine>오늘 루틴 전체 순서 <span>약 ${SC.durText(planOf(r).total)} ›</span></button>
        ${gearNote(r)}
      </div><div class="go2 stick">${startBtn()}</div>`);
    $('#sheetBody').innerHTML = `<section class="motion-trial" role="dialog" aria-modal="true" aria-labelledby="trialName">
      ${quick ? '' : trialBackButton(t.home)}
      <p class="trial-kicker">한 동작 체험 완료</p>
      <h2 id="trialName" tabindex="-1">${S.draft ? '하던 운동을 이어갈까요?' : '오늘의 루틴을 시작할까요?'}</h2>
      <p class="trial-info">체험은 운동 기록에 포함되지 않아요.${quick && S.cam ? ' 카메라 코치가 켜져 있어요.' : ''}</p>
      ${next}</section>`;
    $('#sheetBody').scrollTop = 0;
    $('#trialName').focus({ preventScroll: true });
    figScan();
    announce('체험을 마쳤어요');
    void usage.record('trial_completed');
    return;
  }
  const both = EX[t.id].sides;
  t.side = both && t.elapsed >= t.half ? 1 : 0;
  const switching = both && !t.side && t.half - t.elapsed <= 3000;
  setTxt($('#trialStatus'), !both ? '함께 따라 해요' : t.side ? '왼쪽' : switching ? '곧 왼쪽으로 바꿔요' : '오른쪽');
  setTxt($('#trialLeft'), String(Math.ceil((t.total - t.elapsed) / 1000)));
  $('#trialProgress').value = t.elapsed / 1000;
}
function pauseTrial(paused) {
  const t = movementTrial;
  if (!t || t.done || t.paused === paused) return;
  t.paused = paused;
  $('#trialPause').textContent = paused ? '계속하기' : '일시정지';
  if (paused) setTxt($('#trialStatus'), '잠시 멈췄어요');
  else { t.since = performance.now(); tickTrial(t); }
}
function clearTrial() {
  const t = movementTrial;
  if (!t) return;
  movementTrial = null;
  clearInterval(t.timer);
  if (!t.done) void usage.record('trial_cancelled');
}
function returnFromTrial() {
  const t = movementTrial;
  if (!t) return;
  clearTrial();
  t.restore();
}

/* ---------- 기록 ---------- */
const CHECKQ = [
  { k: 'wall', goal: 'pelvis', q: '벽 테스트', how: '뒤꿈치·엉덩이·등·뒤통수를 벽에 붙이고 서서 허리 뒤 공간에 손을 넣어 보세요.', opts: ['손가락 1~2개', '손바닥 한 장', '주먹이 들어감'] },
  { k: 'rot', goal: 'mobility', q: '앉아서 몸통 회전', how: '의자에 앉아 무릎을 모으고 팔짱. 골반은 고정하고 상체만 돌려 덜 도는 쪽 어깨선 각도를 보세요.', opts: ['60° 이상 (옆을 거의 봄)', '45~60°', '45° 미만'] },
  { k: 'core', goal: 'strength', q: '골반 말고 플랭크', how: '팔꿈치 플랭크에서 골반을 살짝 말고, 허리가 꺾이기 전까지 버틴 시간이에요.', opts: ['60초 이상', '30~60초', '30초 미만'] }
];
// 기록 탭의 '바로 투어' 입구
function tourCard() {
  let t = null;
  try { t = Golf.summary(); } catch (e) {} // 투어 쪽 오류가 기록 탭을 막지 않게
  if (!t) return '';
  // 예상 타수·코인·주말 대회 상태 (투어가 주는 값: Golf.summary)
  const c = t.comp && typeof t.comp === 'object' ? t.comp : null;
  const comp = !c ? '' : c.state === 'playing' ? '주말 대회 진행 중' : c.state === 'done' ? '주말 대회 완료' : c.open ? '주말 대회 열림' : '';
  const more = [Number.isFinite(t.exp) ? `예상 ${t.exp}타` : '', Number.isFinite(t.coins) ? `코인 ${t.coins}개` : ''].filter(Boolean).join(' · ');
  const rs = Golf.resumeOf(t.round); // 투어 홈의 '이어하기 · N번 홀'과 같은 값 (넣고 나온 홀은 다음 홀, 18홀을 다 쳤으면 결과 보기)
  return `<button class="card tour" data-golf><span><small>바로 투어${comp ? `<i class="cmp${c.state === 'done' ? ' done' : ''}">${comp}</i>` : ''}</small><b>${rs ? (rs.done ? '라운드 결과 보기' : `${rs.hole}번 홀 이어하기`) : '골프 라운드'}</b><em>공 ${t.balls}개${t.best ? ` · 베스트 ${t.best}타` : ''}${t.holes ? ` · 누적 ${t.holes}홀` : ''}</em>${more ? `<em>${more}</em>` : ''}</span><i aria-hidden="true">⛳</i></button>`;
}
function recapDetail(week, prior) {
  const { from, to, count, days, goal, hit, back } = week;
  const summary = goal == null ? '목표 정보 없음' : hit ? '목표 달성' : `목표 ${goal}일`;
  const labels = [...'월화수목금토일'];
  const note = back && !prior.count ? `한 주 쉬고 ${labels[days.indexOf(true)]}요일에 돌아와 목표를 채웠어요.`
    : back ? '지난주에 놓친 목표를 다시 채웠어요.'
    : goal && !count ? '이 주에는 인정된 운동 기록이 없어요.' : '';
  return `<small>${md(from)} – ${md(to)}</small>
    <h3>${count}일 운동 · ${summary}</h3>
    <div class="recap-days">${labels.map((label, i) => `<span aria-label="${label}요일 ${days[i] ? '운동함' : '기록 없음'}" role="img">${label}<b${days[i] ? ' class="active"' : ''}>${days[i] ? '✓' : '·'}</b></span>`).join('')}</div>
    ${note ? `<p>${note}</p>` : ''}`;
}
function weeklyCard() {
  const recap = SC.weeklyRecap(S, today(), didWork);
  if (!recap) return ''; // 예시 운동으로 목표 달성이나 복귀를 보여 주지 않는다.
  const { weeks, met, known, returns } = recap;
  const selected = weeks.findIndex(w => w.from === stOpen.selectedWeek);
  const i = selected < 0 ? weeks.length - 1 : selected;
  const intro = !known ? '다음 월요일부터 이번 주 목표 달성을 확인할 수 있어요.'
    : returns ? `목표를 놓친 뒤 바로 다음 주에 다시 채운 적이 ${returns}번 있어요.`
    : met === known ? '목표를 확인할 수 있는 모든 주에 달성했어요.'
    : '일정을 바꿔도 그 주의 마지막 목표로 계산해요.';
  const buttons = weeks.map((w, j) => {
    const label = w.goal == null ? '목표 정보 없음' : `목표 ${w.goal}일${w.hit ? ' 달성' : ''}`;
    return `<button data-recap-week="${w.from}" aria-pressed="${i === j}" aria-controls="recapDetail" class="${w.hit ? 'met' : w.goal ? '' : 'unknown'}"
      aria-label="${md(w.from)}부터 ${md(w.to)}까지 · ${w.count}일 운동 · ${label}">
      <span>${md(w.from)}</span><b>${w.goal ? w.count + ' / ' + w.goal : '–'}</b></button>`;
  }).join('');
  return `<details class="card libd std amp-private" id="weeklyRecap" ${stFold('recap')}>
    <summary id="weeklyToggle"><h2>지난 8주 목표</h2>${known ? `<b>${met}/${known}주 달성</b>` : ''}</summary>
    <div class="stb">
      <div id="recapIntro">${known ? `<strong>${known}주 중 ${met}주 달성</strong>` : ''}<p>${intro}</p></div>
      ${known || weeks.some(w => w.count) ? `<p class="recap-label">운동일 / 목표일 · 주를 눌러 보세요</p>
        <div class="recap-grid" role="group" aria-label="지난 8주 중 확인할 주">${buttons}</div>
        <div id="recapDetail" aria-live="polite" aria-atomic="true">${recapDetail(weeks[i], weeks[i-1])}</div>` : ''}
      <p class="recap-hint">월요일부터 일요일까지 운동한 날을 하루 한 번 세요. ${known < 8 ? '목표를 모르는 주(–)는 집계에서 빼요.' : '진행 중인 이번 주는 제외해요.'}</p>
    </div>
  </details>`;
}
function monthlyCard() {
  const report = SC.monthlyReport(S, today(), didWork);
  const start = '<section class="card" id="monthlyReport"><h2>월간 운동 리포트</h2>';
  if (!report) return start + '<p class="note">내 기록으로 시작하면 지난달과 비교할 수 있어요. 예시 기록은 제외해요.</p></section>';
  const { current, previous, improved, comparable, focus } = report;
  const empty = p => !p.days && p.alignment == null;
  if (empty(current) && empty(previous)) return start + '<p class="note">운동이나 주간 체크를 기록하면 이번 달 변화가 여기에 보여요.</p></section>';
  const period = p => `${Number(p.to.slice(5, 7))}월 ${p.from === p.to ? '1' : '1~' + Number(p.to.slice(8))}일`;
  const row = (key, name, unit) => {
    const a = current[key], b = previous[key], change = a == null || b == null ? null : a - b;
    const value = n => n == null ? '–' : n + unit;
    const diff = change == null ? '–' : !change ? '같음' : (change > 0 ? '+' : '') + change + (key === 'camera' ? '%p' : unit);
    return `<div data-metric="${key}"><dt>${name}</dt><dd><b>${value(a)}</b>
      <small>지난달 ${value(b)}${change == null ? '' : `<span${change > 0 ? ' class="rise"' : ''}>${diff}</span>`}</small></dd></div>`;
  };
  const gain = improved.length ? improved.map(m => `${xName(m.id, m.lv)} <b>+${m.gain}점</b>`).join(' · ')
    : comparable ? '지난달보다 평균 자세 점수가 오른 동작은 아직 없어요.' : '두 달 모두 자세 점수가 있는 동작이 필요해요.';
  const move = focus && focus.move;
  return `${start}
    <p class="note">${period(current)} · ${period(previous)}과 비교</p>
    <dl aria-label="전월 동일 기간 비교">
      ${row('days', '운동 일수', '일')}${row('minutes', '운동 시간', '분')}${row('alignment', '정렬 지수', '점')}${row('camera', '카메라 인정률', '%')}
    </dl>
    <h3>개선된 동작</h3><p>${gain}</p>
    <h3>다음 집중 부위</h3><p>${focus ? `<b>${REGIONS[focus.region]}</b> · ${move ? `${xName(move.id, move.lv)}의 평균 자세 점수가 ${move.score}점이에요.` : '이번 달 단련한 부위 중 운동 시간이 가장 짧아요.'}` : '이번 달 운동을 마치면 알려 드려요.'}</p>
    <details class="how" ${stFold('month')}><summary>어떻게 비교하나요?</summary>
      <p>두 달 모두 1일부터 같은 날짜까지 비교해요. 지난달이 더 짧으면 말일까지 봐요. 하루에 여러 번 운동해도 하루로 세고, 시간은 실제로 기록된 만큼 더해요.</p>
      <p>정렬 지수는 주간 체크 평균이에요. 카메라 인정률은 측정한 동작 중 끝낸 동작의 인정 시간을 계획 시간으로 나눈 값이에요. 측정값이 없으면 –로 표시해요.</p>
      <p>평균 자세 점수가 가장 많이 오른 동작을 두 개까지 보여 드려요. 점수가 가장 낮은 동작이 85점 미만이면 그 동작에서 주로 쓰는 부위에 집중해 보세요.</p>
    </details>
  </section>`;
}
// 기록 탭: 성장 그래프 · 세 가지 점수 · 바로 투어 · 숫자 셋 · 월간 운동 리포트 · 근육 지도 · 최근 운동 · 운동 달력.
//   그 아래 접힌 한 줄 '자세한 기록'에 목적별 비중 · 단련 부위(0분인 부위는 뺀다) · 자세 점수 추세 · 동작별 기록.
//   도감은 맨 끝에 접힌 채로 둔다. 설정은 별도 화면이다.
// 접힌 줄을 펼쳤는지(stOpen)는 탭을 새로 열 때 잊는다(route). 같은 탭 안에서 다시 그릴 때(시트를 닫음 · 출생 연도)는 펼친 그대로
let stOpen = {};
const stFold = (k, force) => `data-st="${k}"${stOpen[k] || force ? ' open' : ''}`;
// 설정의 '기록 백업' 줄 아래 작은 글: 마지막으로 내보내거나 불러온 날 (없으면 적지 않는다)
const bkLine = () => { const bk = S.demo ? 0 : SC.bkAt(S, Date.now()); return bk ? `마지막 백업 ${md(ymd(new Date(bk)))}` : ''; };
// 성장 그래프는 같은 종류의 최근 측정값만 잇는다. 기록 사이의 간격은 경과일이 아니라 측정 순서다.
const TREND = { alignment: '정렬 지수', form: '자세 점수', minutes: '운동 시간', camera: '인정률' };
function growthPlot(key) {
  const series = key === 'alignment' ? S.checks : S.history;
  const points = [], end = today();
  for (let i = series.length - 1; i >= 0 && points.length < 8; i--) {
    const e = series[i];
    if (e.date > end || (key !== 'alignment' && !didWork(e))) continue;
    let value;
    if (key === 'alignment') value = SC.alignIndex(e);
    else if (key === 'form') value = formOf(e);
    else if (key === 'minutes') value = e.dur > 0 ? Math.round(e.dur / 60) : null;
    else if (e.cam) {
      const measured = e.holes.filter(SC.measuredCamera);
      if (measured.length) value = Math.round(SC.camRate(measured) * 100);
    }
    if (Number.isFinite(value)) points.unshift({ date: md(e.date), value });
  }
  const unit = key === 'minutes' ? '분' : key === 'camera' ? '%' : '점';
  const n = points.length;
  if (!n) return `<p class="growth-empty">${key === 'alignment' ? '첫 주간 체크로 정렬 지수를 남겨 보세요.' : key === 'minutes' ? '첫 운동을 마치면 시간이 표시돼요.' : '카메라 코치로 운동하면 측정값이 쌓여요.'}</p>`;
  const last = points[n - 1], delta = last.value - points[0].value;
  const change = delta ? (delta > 0 ? '+' : '') + delta + (unit === '%' ? '%p' : unit) : '같음';
  const max = key === 'minutes' ? Math.ceil(Math.max(10, ...points.map(p => p.value)) / 10) * 10 : 100;
  const xy = points.map(({ value }, i) => [n === 1 ? 155 : Math.round(32 + i * 241 / (n - 1)), 97 - Math.round(86 * value / max)]);
  const path = xy.map(p => p.join(' ')).join(' L');
  return `<div class="growth-value"><strong>${last.value}<small>${unit}</small></strong>
      <span>${n === 1 ? '첫 측정' : `최근 ${n}회 · ${change}`}</span></div>
    <svg class="growth-line" viewBox="0 0 290 124" role="img" aria-label="${TREND[key]} · ${points.map(p => p.date + ' ' + p.value + unit).join(', ')}">
      <defs><linearGradient id="growthFill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--vial)" stop-opacity=".32"/><stop offset="1" stop-color="var(--vial)" stop-opacity="0"/></linearGradient></defs>
      ${[0, 1, 2].map(i => `<g transform="translate(0 ${11 + 43 * i})"><path d="M32 0H276" stroke="#ffffff32" stroke-dasharray="3 4"/><text y="4">${max - max / 2 * i}</text></g>`).join('')}
      ${n > 1 ? `<path d="M${path}V97H32Z" fill="url(#growthFill)"/><path d="M${path}" stroke="var(--vial)" stroke-linejoin="round" stroke-width="2.5" fill="none"/>` : ''}
      ${xy.map(([x, y], i) => `<g><circle cx="${x}" cy="${y}" r="${i === n - 1 ? 5 : 3.25}" stroke="var(--vial)" stroke-width="2" fill="${i === n - 1 ? 'var(--vial)' : '#151713'}"/>
        ${i === 0 || i === n - 1 || (i % 2 === 0 && i < n - 2) ? `<text x="${x}" y="118" text-anchor="middle">${points[i].date}</text>` : ''}</g>`).join('')}
    </svg>`;
}
function dayDetail(date, day) {
  const check = S.checks.filter(c => c.date === date).pop();
  const checkLine = check ? `<p>주간 체크 · 정렬 지수 ${SC.alignIndex(check)}점</p>` : '';
  const summary = day ? `${day.entries.length}회 · ${day.seconds ? Math.round(day.seconds / 60) + '분' : '시간 미측정'}` : '운동 기록 없음';
  return `<h3>${md(date)}<span>${summary}</span></h3>${checkLine}${!day ? '' : day.entries.map(e => {
    const form = formOf(e), items = e.holes.filter(h => !h.skip && h.d < 2 && Object.prototype.hasOwnProperty.call(EX, h.id));
    return `<div class="day-session"><b>${LEVELS[SC.lvKey(e.lv)].name} · ${e.dur ? mmss(e.dur) : '시간 미측정'}${e.partial || e.cut ? ' · 중간 종료' : ''}</b>
      <span>${form == null ? '자세 미측정' : '평균 자세 ' + form + '점'}</span></div>
      ${items.map(h => `<p class="day-motion"><span>${xName(h.id, e.lv)}</span><span>${h.form == null ? '–' : h.form + '점'}</span></p>`).join('')}`;
  }).join('')}`;
}
function heatCalendar() {
  const start = ago(27), end = today(), { dates } = SC.trainingLog(S.history, start, end, didWork);
  const active = Object.keys(dates).sort(), selected = stOpen.date >= start && stOpen.date <= end ? stOpen.date : active[active.length - 1] || end;
  const offset = (dayOff(-27).getDay() + 6) % 7;
  const buttons = Array.from({ length: 28 }, (_, i) => {
    const date = SC.shift(start, i), day = dates[date], seconds = day && day.seconds;
    const minutes = Math.round((seconds || 0) / 60);
    const heat = !day ? 0 : !seconds ? 'unknown' : minutes >= 30 ? 3 : minutes >= 10 ? 2 : 1;
    const label = !day ? '운동 없음' : seconds ? minutes + '분' : '시간 미측정';
    return `<button data-log-date="${date}" data-heat="${heat}" aria-controls="dayDetail" aria-pressed="${selected === date}" aria-label="${md(date)} · ${label}"${i === 0 ? ` style="grid-column:${offset + 1}"` : ''}${date === end ? ' aria-current="date"' : ''}>${Number(date.slice(8))}</button>`;
  }).join('');
  return `<div class="heat-period"><b>${active.length}일 운동</b>${md(start)} – ${md(end)}</div>
    <div class="heat-grid">${['월', '화', '수', '목', '금', '토', '일'].map(d => `<span>${d}</span>`).join('')}${buttons}</div>
    <div class="heat-scale">${['휴식', '10분 미만', '10분+', '30분+'].map((v, i) => `<span><i data-heat="${i}"></i>${v}</span>`).join('')}${active.some(date => !dates[date].seconds) ? '<span><i data-heat="unknown"></i>미측정</span>' : ''}</div>
    <div id="dayDetail" aria-live="polite">${dayDetail(selected, dates[selected])}</div>`;
}
function musclePanel() {
  const end = today(), month = stOpen.period === 'month', start = month ? end.slice(0, 8) + '01' : monday();
  const { load, byRegion } = SC.trainingLog(S.history, start, end, didWork);
  const active = stOpen.region || Object.keys(load).sort((a, b) => load[b] - load[a])[0] || 'abs';
  const moves = Object.values(byRegion[active] || {}).sort((a, b) => b.seconds - a.seconds);
  const duration = seconds => seconds < 60 ? seconds + '초' : Math.round(seconds / 60) + '분';
  return `<div class="muscle-head"><h2>근육 지도</h2>
    <div role="group" aria-label="단련 기간"><button data-period="week" aria-pressed="${!month}">이번 주</button><button data-period="month" aria-pressed="${month}">이번 달</button></div></div>
    <p class="muscle-hint">${md(start)} – ${md(end)} · 부위를 눌러 보세요.</p>
    ${bodyMap(load, active)}
    <div class="muscle-keys">${Object.keys(REGIONS).map(r => `<button data-muscle="${r}" aria-pressed="${r === active}" aria-controls="muscleDetail">${REGIONS[r]}<small>${load[r] ? duration(load[r]) : '–'}</small></button>`).join('')}</div>
    <div id="muscleDetail" aria-live="polite"><h3>${REGIONS[active]}<span>${duration(load[active] || 0)}</span></h3>
      ${moves.map(m => `<p class="day-motion"><span>${xName(m.id, m.lv)} · ${m.count}회</span><span>${duration(m.seconds)}</span></p>`).join('') || '<p>이 기간에 단련한 기록이 없어요.</p>'}
    </div><p class="muscle-hint">끝낸 동작의 계획 시간에 부위별 사용 비중을 적용한 값이에요.</p>`;
}
// 패널 안에서만 갱신한다. 날짜나 부위를 바꿔도 다른 카드의 펼침 상태와 스크롤 위치는 그대로다.
document.addEventListener('click', e => {
  const el = e.target.closest?.('[data-recap-week],[data-log-date],[data-trend],[data-period],[data-muscle],[data-body-region]');
  if (!el) return;
  const d = el.dataset;
  if (d.recapWeek) {
    const weeks = SC.weeklyRecap(S, today(), didWork)?.weeks;
    const i = weeks?.findIndex(w => w.from === d.recapWeek) ?? -1;
    if (i < 0) { route(); return; }
    stOpen.selectedWeek = d.recapWeek;
    for (const b of document.querySelectorAll('[data-recap-week]')) b.setAttribute('aria-pressed', b === el);
    $('#recapDetail').innerHTML = recapDetail(weeks[i], weeks[i - 1]);
  } else if (d.logDate) {
    stOpen.date = d.logDate;
    for (const b of document.querySelectorAll('[data-log-date]')) b.setAttribute('aria-pressed', b === el);
    const { dates } = SC.trainingLog(S.history, d.logDate, d.logDate, didWork);
    $('#dayDetail').innerHTML = dayDetail(d.logDate, dates[d.logDate]);
  } else if (d.trend) {
    stOpen.trend = d.trend;
    for (const b of document.querySelectorAll('[data-trend]')) b.setAttribute('aria-pressed', b === el);
    $('#growthGraph h2').textContent = TREND[d.trend] + ' 추세';
    $('#growthPlot').innerHTML = growthPlot(d.trend);
  } else {
    const focus = document.activeElement === el;
    if (d.period) stOpen.period = d.period;
    else stOpen.region = d.muscle || d.bodyRegion;
    $('#muscleMap').innerHTML = musclePanel();
    if (focus) $(d.period ? `[data-period="${d.period}"]` : `[data-muscle="${stOpen.region}"]`).focus({ preventScroll: true });
    announce($('#muscleDetail h3').textContent);
  }
});
function statsView() {
  const wk = regionLoad(ago(6), today()), prev = regionLoad(ago(13), ago(7));
  const maxR = Math.max(1, ...Object.values(wk), ...Object.values(prev));
  const recent = S.history.slice(-10);
  const per = {};
  for (const h of S.history) for (const x of h.holes) {
    if (x.d >= 2 || !EX[x.id]) continue;
    const r = per[x.id] || (per[x.id] = { n: 0, reps: 0, best: null, sec: 0 });
    r.n++; r.reps += x.reps || 0; r.sec += planSec(x);
    if (x.form != null) r.best = Math.max(r.best || 0, x.form);
  }
  const perRows = Object.entries(per).sort((a, b) => b[1].n - a[1].n).slice(0, 10);
  const trend = stOpen.trend || (S.checks.length || !S.history.length ? 'alignment' : 'minutes');
  // 가장 최근 체크의 세 가지 점수와 처음 체크보다 달라진 만큼, 다음 체크 날짜 (v7.2: 홈의 큰 카드에 있던 것. 홈에는 수평계 한 줄만 남았다)
  const c = lastCheck(), sc = SC.checkScores(c), first = S.checks[0], idx = SC.alignIndex(c), d0 = first && first !== c ? SC.alignIndex(first) : null;
  // 수평계의 뜻: 홈의 한 줄에는 방향 글자가 없어서 여기에 한 번 적는다 — 방울이 어디에 있고(벽 테스트 결과) 어느 쪽이 무슨 뜻인지
  const tilt = c && c.wall ? `<p class="tilt">${level(c, true)}<span><b>${['', '골반이 중립에 가까워요', '골반이 앞으로 조금 기울었어요', '골반이 앞으로 많이 기울었어요'][c.wall]}</b>가운데가 중립 · 왼쪽은 전방경사</span></p>` : '';
  const round = h => { const f = formOf(h), g = SC.goalSec(h), top = GKEYS.slice().sort((a, b) => g[b] - g[a])[0]; return `<div><div><b>${md(h.date)} · ${minLabel(h.min)} · ${GOALS[top]} 중심</b><span>${LEVELS[SC.lvKey(h.lv)].name} · ${topRegions(h.load).join(' · ') || '–'}</span></div><div class="sc2"><b>${h.holes.filter(x => x.d < 2).length}/${h.holes.length}</b><span>${!h.holes.some(x => x.d < 2) ? '건너뜀' : h.partial || h.cut ? '중간 종료' : h.cam ? '카메라 인정 ' + Math.round((h.vr || 0) * 100) + '%' : f != null ? '자세 ' + f + '점' : '완료'}</span></div></div>`; };
  const [sv, row] = streakOr(); // 첫 숫자: 연속 일수(이틀부터) 또는 이번 주 목표
  const rounds = recent.slice().reverse(), used = Object.keys(REGIONS).filter(r => Math.round((wk[r] || 0) / 60) || Math.round((prev[r] || 0) / 60)); // 두 주 모두 0분인 부위는 줄을 만들지 않는다
  return `<h1 class="growth-title">성장 기록<small>${md(today())} 기준</small></h1>
  <section class="card" id="growthGraph">
    ${trend === 'alignment' ? '<h2>정렬 지수 추세</h2>' : `<h2>${TREND[trend]} 추세</h2>`}
    <div id="growthPlot" aria-live="polite">${growthPlot(trend)}</div>
    <div role="group" aria-label="그래프 항목">${Object.entries(TREND).map(([k, label]) => `<button data-trend="${k}" aria-pressed="${trend === k}" aria-controls="growthPlot">${label}</button>`).join('')}</div>
  </section>
  <section class="card check-growth">
  ${c ? `<h3 class="sub3">최근 체크 ${md(c.date)}${d0 != null ? `<small>처음(${md(first.date)})${idx === d0 ? '과 같아요' : `보다 ${idx > d0 ? '+' : ''}${idx - d0}`}</small>` : ''}</h3>
  <div class="gw sco">${GKEYS.map(g => `<div><span>${GOALS[g]}</span><i><em class="${g}" style="width:${sc[g] || 0}%"></em></i><b>${sc[g] ?? '–'}</b></div>`).join('')}</div>${tilt}` : '<p class="note">주간 체크를 하면 정렬 지수가 쌓여요.</p>'}
  <div class="ckrow"><button class="btn ghost" data-check>주간 체크하기</button>${c ? `<span>${checkDue() ? '이번 주 체크가 아직이에요' : `다음 체크 ${md(SC.shift(c.date, 7))}`}</span>` : ''}</div>
  <details class="how"><summary>정렬 지수는 어떻게 계산하나요?</summary><p>주간 체크 세 가지(벽 테스트 = 골반 정렬, 앉아서 회전 = 유연성, 골반 말고 플랭크 = 하체·코어)를 각각 좋음 90 · 보통 65 · 부족 35점으로 바꿔 평균 낸 값이에요. 자가 체크라 대략적인 추세로 봐 주세요. 세 가지를 모두 골랐을 때 하나가 한 단계 오르면 지수가 8~10쯤 올라요. 단계 안에서 좋아진 것은 지수에 안 보여요.</p></details>
  </section>
  ${tourCard()}
  <div class="nums">
    <div><b>${sv}</b><span>${row ? '연속 운동' : '이번 주 목표'}</span></div>
    <div><b>${S.history.filter(didWork).length}회</b><span>총 운동</span></div>
    <div><b>${weekMin()}분</b><span>이번 주</span></div>
  </div>
  ${weeklyCard()}
  ${monthlyCard()}
  <section class="card" id="muscleMap">${musclePanel()}</section>
  <section class="card"><h2>최근 운동</h2>
  <div class="rounds">${rounds.slice(0, 3).map(round).join('') || '<p class="note">아직 운동 기록이 없어요.</p>'}</div>
  ${rounds.length > 3 ? `<details class="fold2" ${stFold('more')}><summary><span class="c">더 보기</span><span class="o">접기</span></summary><div class="rounds">${rounds.slice(3).map(round).join('')}</div></details>` : ''}
  </section>
  <section class="card" id="trainingCalendar"><h2>최근 4주</h2>
  ${heatCalendar()}
  </section>
  <details class="card libd std" ${stFold('det')}><summary><h2>자세한 기록</h2></summary><div class="stb">
  <section><h3>목적별 비중 · 이번 주</h3>
  ${goalWeek() || '<p class="note">이번 주 기록이 없어요.</p>'}
  </section>
  <section><h3>단련 부위 · 이번 주 vs 지난주</h3>
  ${used.length ? `<div class="bars rg">${used.map(r => `<div><span>${REGIONS[r]}</span><span class="pair"><i style="width:${(wk[r] || 0) / maxR * 100}%"></i><i class="prev" style="width:${(prev[r] || 0) / maxR * 100}%"></i></span><em>${Math.round((wk[r] || 0) / 60)}분</em></div>`).join('')}
    <div class="legend"><span><i style="background:var(--hot)"></i>이번 주</span><span><i style="background:var(--line)"></i>지난주</span></div></div>` : '<p class="note">최근 2주 기록이 없어요.</p>'}
  </section>
  <section><h3>자세 점수 추세</h3>
  ${recent.some(h => formOf(h) != null) ? `<div class="fbars">${recent.map(h => { const f = formOf(h); return `<div><i style="height:${f || 2}%" class="${f == null ? 'none' : f >= 85 ? 'g' : f >= 60 ? 'm' : 'b'}"></i><b>${f ?? '–'}</b><small>${md(h.date).replace(/^0/, '')}</small></div>`; }).join('')}</div>` : '<p class="note">카메라 코치를 켜고 운동하면 자세 점수가 쌓여요.</p>'}
  </section>
  <section><h3>동작별 기록</h3>
  ${perRows.length ? `<div class="scroll"><table class="extbl"><thead><tr><th>동작</th><th>횟수</th><th>시간</th><th>최고<br>자세</th></tr></thead>
  <tbody>${perRows.map(([id, r]) => `<tr><td>${EX[id].name}</td><td>${r.n}회</td><td>${Math.round(r.sec / 60)}분</td><td>${r.best ?? '–'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="note">아직 운동 기록이 없어요.</p>'}
  </section>
  </div></details>
  ${libSection()}`;
}

const resumeTrial = window.ResumeTrial?.create({ profile: () => signedInUid, today, shift: SC.shift });
function resumeTrialSetting() {
  if (!resumeTrial) return '';
  const counts = resumeTrial.summary();
  const rows = counts?.map((r, i) => `<small class="st"><b>${i ? '안심 문구 추가' : '기존 안내'} · ${r.days}일</b><br>완료 ${r.done} · 미완료 ${r.miss} · 부분 저장 ${r.partial} · 미확인 ${r.unknown}</small>`).join('');
  return `<div class="set amp-private"><span>이어하기 안내 비교
    <small class="st" id="trialHelp">하루 첫 이어하기 때 안내를 무작위로 골라 다음 동작을 10분 안에 마쳤는지 이 기기에서만 비교해요.</small>
    ${counts ? `<small class="st">최근 12주 · 나만의 참고용</small>${rows}<small class="st">끄면 비교 기록이 지워져요.</small>` : ''}
  </span><button class="sw" role="switch" id="swResumeTrial" aria-checked="${!!counts}" aria-label="이어하기 안내 비교" aria-describedby="trialHelp"></button></div>`;
}
// 계정과 일정은 시트를 바로 연다. 기기 설정은 바꾸려는 묶음만 펼친다.
function settingsView() {
  return `<section id="settingsPanel" tabindex="-1" aria-labelledby="settingsTitle">
  <h1 id="settingsTitle">설정</h1>
  <div class="card">
  <div class="set"><span>바로 계정<small class="st" id="accountDetail">${localOwner ? '회원용 기기 기록 · 직접 저장할 때만 전송' : '비회원 기록은 이 기기에 보관해요'}</small></span><button id="accountOpen" class="btn ghost">${Account.label()}</button></div>
  </div>
  <div class="card preferences">
  <button class="plan-link" data-plan>
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/></svg>
    운동 일정과 알림
  </button>
  <details class="fold2" ${stFold('prefs')}><summary><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.5" r="4"/><path d="M4 21a8 7 0 0 1 16 0"/></svg>운동과 프로필</summary>
  <div class="set"><span>동작 구성<small class="st" id="modeD">${MODES[S.mode].desc}</small></span><div class="seg gen" role="radiogroup" aria-label="동작 구성" aria-describedby="modeD">${Object.keys(MODES).map(k => `<button ${rad(S.mode === k)} data-mode="${k}">${MODES[k].name}</button>`).join('')}</div></div>
  <div class="set"><span>출생 연도<small class="st">선택 · ${S.mode === 'simple' && (S.profile.ch || []).some(c => c.until > today()) ? '다음 주 월요일부터 반영해요 · 이번 주 루틴은 그대로' : '나이에 맞춘 목표 비중'}</small></span><input type="number" id="birthYear" inputmode="numeric" min="1930" max="2015" placeholder="예: 1976" value="${S.profile.birth || ''}" aria-label="출생 연도"></div>
  <div class="set"><span>성별<small class="st">선택 · ${artOn() ? '운동 안내·바로 투어 캐릭터와 티' : '바로 투어 캐릭터와 티'}</small></span><div class="seg gen" role="radiogroup" aria-label="성별">${[['m', '남'], ['f', '여']].map(([k, n], i) => `<button role="radio" aria-checked="${S.profile.gender === k}" tabindex="${S.profile.gender ? (S.profile.gender === k ? 0 : -1) : i ? -1 : 0}" class="${S.profile.gender === k ? 'on' : ''}" data-gender="${k}">${n}</button>`).join('')}</div></div>
  <div class="set"><span>카메라 코치<small class="st" id="swCamD">바른 자세만큼 코인 · 시작한 뒤엔 못 켜요</small></span><button class="sw" role="switch" id="swCam" aria-checked="${S.cam}" aria-label="카메라 코치" aria-describedby="swCamD"></button></div>
  ${resumeTrialSetting()}
  </details>
  <details class="fold2" ${stFold('sound')}><summary><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6m3-9q6 6 0 12"/></svg>소리와 음성</summary>
  <div class="set"><span>비프음</span><button class="sw" role="switch" id="swSound" aria-checked="${S.sound}" aria-label="비프음"></button></div>
  <div class="set"><span>음성 안내<small class="st" id="swVoiceD">순서와 박자를 말로 세어 줘요 · 소리가 안 나면 무음 스위치를 확인해요</small></span><button class="sw" role="switch" id="swVoice" aria-checked="${S.voice}" aria-label="음성 안내" aria-describedby="swVoiceD"></button></div>
  ${voxRow()}
  </details>
  <details class="fold2 mng" ${stFold('mng', hasLost() || saveBad)}><summary><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8v12h16V8M3 4h18v4H3zM10 12h4"/></svg>기록 관리와 백업</summary>
  <div class="set"><span>오프라인 사용<small class="st" id="offlineState">${offlineText()}</small></span></div>
  <p class="note">${backupPrivacy}</p>
  <div class="set"><span>기록 백업<small class="st" id="bkD">${bkLine()}</small></span><span class="acts"><button class="btn ghost" id="backupOut">내보내기</button><label class="btn ghost" for="backupIn">불러오기<input type="file" id="backupIn" accept=".json,application/json" hidden></label></span></div>
  ${hasLost() ? `<div class="set"><span>읽지 못한 기록<small class="st">이 버전에서 열 수 없던 저장본이 남아 있어요</small></span><span class="acts"><button class="btn ghost" id="lostOut">내보내기</button><button class="btn ghost" id="lostDel">지우기</button></span></div>` : ''}
  <div class="set"><span>동작별 시간 조절 되돌리기<small class="st">쉬움·힘듦으로 바뀐 시간을 처음으로 돌려요</small></span><button class="btn ghost" id="resetProg">되돌리기</button></div>
  <div class="set"><span>운동 기록 지우기<small class="st">이 기기의 운동·주간 체크 기록 · 바로 투어와 계정 기록은 그대로</small></span><button class="btn ghost" id="wipe">지우기</button></div>
  <div class="set"><span>바로 투어 처음부터<small class="st">옷장·코인·클럽·능력치·라운드 기록</small></span><button class="btn ghost" id="tourReset">초기화</button></div>
  </details>
  </div>
  <div class="account-legal amp-private">${window.ConsentCenter.links()}</div>
  ${window.ConsentCenter.totalsSetting?.(usage) || ''}
  <p class="note">영상은 전송하지 않아요. 운동 기록은 동의한 경우에만 계정에 저장해요.<br>바로 ${VER.name} (${VER.sw})</p>
  </section>`;
}
let draftCheck = null;
function checkSheet() {
  draftCheck = draftCheck || {};
  openSheet(`<button class="close" data-close aria-label="닫기">닫기</button>
    <h2 style="margin:0 0 4px">주간 체크</h2>
    ${CHECKQ.map((q, i) => `<fieldset class="q"><legend><span class="gt ${q.goal}">${GOALS[q.goal]}</span> ${i + 1}. ${q.q}</legend><p>${q.how}</p>
      <div class="opts">${q.opts.map((o, j) => `<button class="opt${draftCheck[q.k] === j + 1 ? ' on' : ''}" data-ck="${q.k}" data-cv="${j + 1}" aria-pressed="${draftCheck[q.k] === j + 1}">${o}</button>`).join('')}</div></fieldset>`).join('')}
    <div class="go"><button class="btn big" id="saveCheck">저장</button></div>`);
}
function planSheet() {
  const p = S.plan;
  openSheet(`<button class="close" data-close aria-label="닫기">닫기</button>
    <h2 style="margin:0 0 6px">다음 운동 정해 두기</h2>
    <h3 class="lbl">요일</h3><div class="days">${DAYS.map((d, i) => `<button class="day${p.days.includes(i) ? ' on' : ''}" data-day="${i}" aria-pressed="${p.days.includes(i)}">${d}</button>`).join('')}</div>
    <h3 class="lbl">시간</h3><input type="time" id="planTime" value="${p.time}">
    <h3 class="lbl">운동 길이</h3>${timeSeg(p.min, 'pmin')}
    <h3 class="lbl">미리 알림</h3><div class="seg">${[5, 10, 30].map(m => `<button class="${m === p.lead ? 'on' : ''}" data-plead="${m}">${m}분 전</button>`).join('')}</div>
    <div class="set"><span>알림 받기 <small class="st" id="permTxt">${permText()}</small></span><button class="sw" role="switch" id="swNotify" aria-checked="${p.notify && canNotify()}" aria-label="알림 받기" aria-describedby="permTxt"></button></div>
    <p class="note">앱이 꺼져 있어도 받으려면 캘린더에 추가하세요.</p>
    <div class="go"><button class="btn ghost" id="icsBtn">캘린더에 추가</button><button class="btn big" data-close>저장</button></div>`);
}
// 알림을 실제로 보낼 수 있는가: 알림 기능이 있고 허용돼 있을 때만. '알림 받기' 스위치는 그때만 켜진다(v7.4) — 전에는 차단돼 있어도 켜진 것으로 보였다(보낼 수 없는데도).
// 저장된 값이 켜짐이어도 허용돼 있지 않으면 꺼진 것으로 그리고, 까닭은 옆의 글(permText)에 남긴다. 허용돼 있을 때의 글에는 한계를 적는다: 앱이 열려 있을 때만 알린다
const canNotify = () => 'Notification' in window && Notification.permission === 'granted';
function permText() {
  if (!('Notification' in window)) return '이 환경은 알림 미지원';
  return { granted: '허용됨 · 앱이 열려 있을 때만 알려요', denied: '차단됨 · 브라우저 설정에서 허용', default: '처음 켤 때 허용을 물어봐요' }[Notification.permission] || '';
}

/* ---------- 시트 ---------- */
let routineTop = 0;
// 시트를 연 버튼을 다시 찾는 법 (닫으면 화면을 다시 그리므로 요소가 아니라 찾는 법을 기억한다): id, 또는 그 버튼의 data-*
let sheetFrom = '';
function openerKey(el) {
  if (!el || !$('#view').contains(el)) return '';
  if (el.id) return '#' + el.id;
  const d = el.dataset, k = ['ex', 'learn'].find(x => d[x] != null), f = ['routine', 'check', 'plan'].find(x => x in d);
  return k ? `[data-${k}="${d[k]}"]` : f ? `[data-${f}]` : '';
}
// 시트가 열려 있는 동안에는 밑의 앱을 누를 수도 초점을 줄 수도 없게 하고(syncInert), 키보드 초점을 시트로 옮긴다: 탭 키가 밑의 화면을 돌지 않고, 화살표로 단계 칩을 고를 수 있게.
// (운동 화면 위에 여는 단계별 보기는 playLearn이 따로 한다.) 시트 안에서 다시 그릴 때는 초점이 시트 밖으로 떨어졌을 때만 닫기 버튼으로 옮긴다
function openSheet(html, top = 0) {
  interruptCheck();
  clearTrial();
  const b = $('#sheetBody'), sh = $('#sheet');
  if (sh.hidden) sheetFrom = openerKey(document.activeElement);
  b.innerHTML = html; sh.hidden = false; b.scrollTop = top; figScan(); animKick();
  if (P) return;
  syncInert();
  const c = b.querySelector('.close'); if (c && !sh.contains(document.activeElement)) try { c.focus({ preventScroll: true }); } catch (e) {}
}
// 운동 화면 위에 열었던 단계별 보기를 닫으면 운동으로 돌아간다 (운동 화면을 다시 쓸 수 있게 한다).
//   그림을 눌러 멈춘 것이면(P.viewHold) 3초를 세고 이어 간다: 다시 자세를 잡을 시간. 그 사이 '계속'을 누르면 바로 이어진다
//   그 전에 직접 일시정지해 둔 운동이면 멈춘 채로 두고, '계속' 버튼이 화면에 보이게 한다(작은 화면에서는 버튼 줄이 아래에 가려져 있을 수 있다)
function closeSheet() {
  if (movementTrial) return returnFromTrial();
  interruptCheck();
  if ($('#accountPanel')) Account.clear();
  $('#sheet').hidden = true; $('#sheetBody').innerHTML = '';
  if (!P) { // 화면을 다시 그리고(밑의 앱도 다시 켜진다), 초점을 시트를 연 버튼으로 돌려준다
    const k = sheetFrom; sheetFrom = ''; route();
    const el = k ? $('#view').querySelector(k) : null; if (el) try { el.focus({ preventScroll: true }); } catch (e) {}
    return;
  }
  $('#play').inert = false; figScan();
  const hold = P.viewHold && P.paused && !P.autoPaused && P.phase !== 'rate' && P.phase !== 'done'; P.viewHold = false;
  if (hold) { P.resume = RESUME; beep(770, 0.08); say('이어서 할게요'); updPlay(); }
  const b = $('#pause'); if (b && P.paused) try { b.focus({ preventScroll: hold }); if (!hold) b.scrollIntoView({ block: 'nearest' }); } catch (e) {}
}
const RESUME = 3; // 단계별 보기를 닫고 운동이 이어지기까지(초)

/* ---------- 라우팅 ---------- */
const ROUTES = Object.assign(Object.create(null), { home: homeView, exercises: exercisesView, stats: statsView, settings: settingsView }); // 물려받는 이름(#toString, #__proto__)이 화면 이름으로 읽히지 않게
// 화면을 그리지 못했을 때(뜻밖의 기록 모양·코드 오류)의 마지막 화면: 기록을 내보내고, 다른 백업을 불러오거나, 처음부터 시작할 수 있다
const rescueView = () => `<h1 style="margin-top:14px">화면을 그리지 못했어요</h1>
  <section class="card"><p class="note">기록은 이 기기에 그대로 있어요. 먼저 백업을 내보내 두고, 다시 열어도 같으면 백업을 불러오거나 처음부터 시작해 주세요.</p>
  <p class="note">${backupPrivacy}</p>
  <div class="set"><span>기록 백업</span><span class="acts"><button class="btn ghost" id="backupOut">내보내기</button><label class="btn ghost" for="backupIn">불러오기<input type="file" id="backupIn" accept=".json,application/json" hidden></label></span></div>
  <div class="set"><span>처음부터 시작<small class="st">이 기기의 기록과 설정을 모두 지워요</small></span><button class="btn ghost" id="wipeAll">지우기</button></div></section>`;
function route() {
  switchProfile();
  const r = ROUTES[location.hash.slice(1)] ? location.hash.slice(1) : 'home';
  const v = $('#view');
  if (v.dataset.r === 'settings' && r !== 'settings' && !P && !Voice.idle()) releaseAudio();
  if (v.dataset.r !== r) libOpen = false; // 탭을 새로 열면 도감은 접힌 채로
  if (v.dataset.r !== r) stOpen = {};     // 홈·기록·설정은 새로 열면 접힌 채로
  let html;
  try { html = ROUTES[r](); } catch (e) { try { console.error(e); } catch (x) {} html = rescueView(); }
  v.innerHTML = html;
  if (v.dataset.r !== r) { // 탭을 바꿀 때만 부드럽게 올라오며 나타남 (같은 화면을 다시 그릴 땐 그대로)
    reportSeen = recoverySeen = false;
    v.dataset.r = r; v.classList.add('enter'); clearTimeout(v._t); v._t = setTimeout(() => v.classList.remove('enter'), 700);
    if (window.scrollY) window.scrollTo(0, 0);
    const inSettings = r === 'settings';
    $('#settingsLink').setAttribute('aria-label', inSettings ? '설정 닫기' : '설정으로 이동');
    if (inSettings) $('#settingsPanel')?.focus({ preventScroll: true });
  }
  for (const a of document.querySelectorAll('#tabs a')) {
    a.classList.toggle('on', a.dataset.r === r);
    if (a.dataset.r === r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if ($('#exerciseQuery')) $('#exerciseQuery').value = libraryQuery;
  renderTop(); syncInert(); figScan(); heroPaint();
  if (r === 'home' && !v.closest('[inert]') && v.querySelector('[data-start]')) Account.homeShown();
  // 같은 탭을 다시 그려도 화면에 실제 들어온 첫 카드만 집계한다. 기록 내용은 읽지 않는다.
  if (views) {
    views.disconnect();
    const card = r === 'stats' ? $('#growthGraph') : $('#view [data-interrupted]');
    if (card) views.observe(card);
  }
  watchRecap();
}
// 열기 조작과 실제 열람을 구분한다. 접힌 제목과 하단 탭에 가린 영역은 노출에서 제외한다.
const recapObserver = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
  for (const { target, intersectionRatio } of entries) {
    if (intersectionRatio < 0.5 || !target.isConnected || document.hidden || stOpen.recapSeen ||
        !target.closest('details[open]') || target.closest('[inert]') || $('#consent-center[open]')) continue;
    stOpen.recapSeen = true;
    void usage.record('weekly_recap_viewed');
    recapObserver.disconnect();
  }
}, { threshold: 0.5, rootMargin: '0px 0px -90px' }) : null;
function watchRecap() {
  if (!recapObserver) return;
  recapObserver.disconnect();
  const intro = $('#weeklyRecap[open] #recapIntro');
  if (intro && !stOpen.recapSeen) recapObserver.observe(intro);
}
let reportSeen = false, recoverySeen = false;
function recoveryViewed() {
  if (recoverySeen) return;
  recoverySeen = true;
  void usage.record('workout_recovery_viewed');
}
const views = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting || !target.isConnected || document.hidden || target.closest('[inert]')) continue;
    if (target.id === 'growthGraph' && !reportSeen) {
      reportSeen = true;
      void usage.record('progress_report_viewed');
    } else if (target.hasAttribute('data-interrupted')) recoveryViewed();
  }
}) : null;
// 운동 화면 · 투어 · 시트가 화면을 덮는 동안에는 밑의 앱을 누를 수도 초점을 줄 수도 없게 한다 (키보드로 밑의 '시작'이 다시 눌리던 문제 · 시트 밑의 화면을 탭 키가 돌던 문제)
function syncInert() { const a = $('.app'); if (a) a.inert = !$('#play').hidden || tourOpen() || !$('#sheet').hidden; }
// 투어 열기: 오류가 나도 닫을 수 없는 빈 화면이 남지 않게 하고, 화면 읽기·키보드 초점을 투어로 옮긴다
let tourFrom = null;
function openTour() {
  tourFrom = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  let ok = true;
  try { Golf.open(); } catch (e) { ok = false; try { console.error(e); } catch (x) {} }
  const g = $('#golf');
  if (!ok || !g || g.hidden) { // 열다가 오류: 투어를 닫고(그리던 것 정리) 빈 화면이 남지 않게 한다
    try { Golf.close(); } catch (e) {}
    if (g) { g.hidden = true; g.innerHTML = ''; } document.body.style.overflow = ''; syncInert(); notice = '바로 투어를 열지 못했어요'; renderTop(); return;
  }
  g.setAttribute('role', 'dialog'); g.setAttribute('aria-label', '바로 투어');
  syncInert();
  void usage.record('baro_tour_entered');
  const f = g.querySelector('button'); if (f) try { f.focus({ preventScroll: true }); } catch (e) {}
}
// 투어가 닫혔다(Golf의 refresh): 밑의 앱을 다시 쓸 수 있게 하고 초점을 투어 카드로 돌려준다. 그 사이 다른 탭이 저장한 것이 있으면 받아들인다
function tourClosed() {
  syncInert();
  if (extPending) pullExt();
  figRefresh(true);
  const back = tourFrom; tourFrom = null;
  setTimeout(() => { const el = (back && back.isConnected ? back : $('.card.tour')); if (el && !P && !tourOpen()) try { el.focus({ preventScroll: true }); } catch (e) {} }, 0);
}

/* ---------- 플레이 ---------- */
let P = null, timer = 0;
let tickAt = 0; // 마지막 1초 눈금(또는 눈금을 새로 시작한 때)의 시각
const cur = () => P.r.steps[P.i];
const isLastWork = () => { const h = cur(); return P.set === h.sets && (!EX[h.id].sides || P.side === 1); };
const nextStep = () => P.r.steps[P.i + 1] || null;
// 지금 운동을 이 루틴의 난이도로 본 것 (변형 이름·자세·요령·템포)
const curX = () => SC.exAt(cur().id, P.lv);
// 운동 소개 음성: 보통·하드는 변형 이름과 그 난이도의 반복·템포를 함께 읽어 준다
// (새 동작은 반복·템포 대신 설명의 앞 두 줄을 읽어 준다: 문구는 session.js의 SC.introText)
// 카메라 모드일 때만 어느 쪽을 보고 설지 읽어 주고, 아는 동작인데 이 난이도에서 하는 법이 달라졌으면 그 요령을 읽어 준다
function introSay() {
  const { id, sec } = cur();
  const text = SC.introText(id, P.lv, sec, isFresh(), P.camMode, P.changed.has(id));
  // 이전의 교정 한 가지는 운동 소개에 한 번만 붙인다. 세트·좌우 전환이나 멈췄다 이어가는 소개에서는 반복하지 않는다.
  if (!S.voice || P.r.steps.slice(0, P.i).some(h => h.id === id)) return text;
  const cue = SC.postureCue(S.history, id, P.lv);
  return cue && !text.includes(cue) ? text + ' ' + cue + '.' : text;
}
// 지금 운동이 새 동작인가 (운동을 시작할 때의 기록 기준: 같은 운동 안에서는 바뀌지 않는다). P.fresh = { id: 2 처음 하는 동작 · 1 한 번 해 본 동작 }
const isFresh = () => !!P && !!P.fresh && !!P.fresh[cur().id];
// 이 운동의 준비 시간(초): 새 동작은 길게 (처음이면 30초, 한 번 해 봤으면 15초)
const prepNow = () => SC.prepSec(P.fresh[cur().id] || 0);
// 새 동작의 긴 준비 가운데 앞부분(보통 준비 시간이 남을 때까지): 그림과 설명을 보는 시간.
// 카메라 모드에서도 이 동안은 카메라 없이 하는 것처럼 큰 그림을 보여 주고 인식을 기다리지 않는다. 그 뒤(남은 T.PREP초)부터는 지금처럼 몸이 인식돼야 시작한다
const learning = () => !!P && SC.isLearning(P.phase, P.left);
// 운동 중인 탭이 잡고 있는 잠금(Web Locks): 탭이 닫히거나 죽으면 저절로 풀린다.
// 확인과 획득을 한 번에 한다. 두 탭에서 동시에 이어 하거나 진행 중인 운동을 다른 탭이 중간 종료하지 않도록 한다.
let lockFree = null;
function holdPlay() {
  return new Promise(resolve => {
    try {
      if (!navigator.locks) return resolve(true);
      navigator.locks.request('baro-play', { ifAvailable: true }, lock => {
        if (!lock) return resolve(false);
        return new Promise(release => { lockFree = release; resolve(true); });
      }).catch(() => resolve(true));
    } catch (e) { resolve(true); } // 잠금을 쓸 수 없는 환경에서도 운동은 가능하다
  });
}
function dropPlay() { if (lockFree) { lockFree(); lockFree = null; } }
let audioOff = 0; // 운동이 끝난 뒤 오디오를 놓는 타이머 (바로 다음 운동을 시작하면 취소)
function startSession(r, draft) {
  if (P) return; // 이미 운동 중 (운동 화면 밑의 '시작'이 키보드로 다시 눌려도 새로 시작하지 않는다)
  const entry_point = movementTrial?.done ? 'trial_result' : undefined;
  clearTrial();
  const trial = draft && !S.demo && draft.res.some(x => !x.skip && x.d < 2) && !document.hidden && !$('#consent-center[open]') ? resumeTrial?.prepare() : null;
  realStart();
  clearTimeout(audioOff);
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  // lv 난이도 / rest 세트 사이 휴식(초) / at 이번 세트에서 움직인 시간(ms, 안내 그림 템포의 기준)
  // camMode 카메라 모드: 시작할 때 정한다. 카메라 없이 시작한 운동은 중간에 켤 수 없다 (카메라로 시작했으면 껐다 다시 켤 수 있음)
  // carry 이번 운동에서 카메라를 끄기 전까지 쌓인 인정 시간·반복 / seg 이번 세트가 시작될 때의 값 (화면에는 세트별로 보여 줌)
  // act 운동이 실제로 흘러간 시간(초): 타이머가 간 1초마다 +1. 일시정지·화면 꺼짐·카메라 인식 대기는 세지 않는다 → 기록의 '운동 시간'(dur)
  // fresh 이 루틴의 새 동작(시작할 때의 내 기록 기준) / changed 달라진 점이 있는 동작 / learned 새 동작의 긴 준비로 실제로 더 쓴 시간(초): 결과 화면에 적는다
  // viewHold 그림을 눌러 단계별 보기를 열면서 멈췄는가 / resume 단계별 보기를 닫고 이어 가기까지 남은 초
  // 카메라가 이끄는 세트(v7.1, 판정과 셈은 session.js): gk 지금 세트를 카메라가 이끄는가('time' · 'reps' · null) / hold (time) 지금 인정되지 않아 세트 시계가 서 있는가 (held: 반 초 넘게 서 있어 화면에도 그렇게 보여 주는가) / cs 이 세트에서 인정된 초 / cr 이 세트에서 인정된 반복
  //   credSeen 지난 1초 눈금까지 인정된 것(시간 세트는 초, 반복 세트는 횟수) / dry 아무것도 인정되지 않은 초 / stall 이어서 서 있은 초 / told 서 있다고 알렸는가 / vdone 이 운동의 끝난 세트들에서 인정된 시간(초) / vseen 운동 시간에 이미 넣은 추적기 인정 시간
  //   tk 타이머가 간 1초의 수(서 있던 1초도 센다: 화면이 꺼져 타이머가 멈춰 있었는지 볼 때 쓴다) / in 버티는 동작의 그림이 자세로 들어가는 장면의 시계(ms) / fbAt 마지막 판정이 온 시각
  // iw 이 운동의 준비에서 운동 소개가 끝나기를 기다린 초 (SC.introWait)
  //   u0 움직임을 보는 운동에서 첫 움직임을 기다리는 시간이 열린 자리 { at 세트 시계, left 남은 시간, cs 인정된 초 }: 움직임 없이 지나가면 여기까지만 무른다(gateUndo) / ld 그 시간이 아직 열려 있는가
  const pl = SC.planned(S.history, r.steps, r.level);
  P = { r, lv: SC.lvKey(r.level), rest: SC.restOf(r.level), at: 0, act: 0, i: 0, set: 1, side: 0, phase: 'prep', left: T.PREP, total: T.PREP, paused: false, res: [], quit: false, t0: Date.now(), cam: null, camState: 'off', camFile: false, fb: null, lastSay: 0, lastErr: '', hinted: false,
    camMode: !!S.cam, carry: { vt: 0, reps: 0, rej: 0 }, seg: { vt: 0, reps: 0 }, lastReps: 0, lastRej: 0, rejAt: 0, rejMsg: '', fresh: pl.kinds, changed: new Set(pl.changed), learned: 0, viewHold: false, resume: 0,
    gk: null, hold: false, holdAt: 0, held: false, cs: 0, cr: 0, credSeen: 0, dry: 0, stall: 0, told: false, vdone: 0, vseen: 0, tk: 0, in: 0, fbAt: 0, iw: 0, u0: { at: 0, left: 0, cs: 0 }, ld: false };
  if (draft) Object.assign(P, { i: draft.res.length, res: draft.res.slice(), act: draft.dur, learned: draft.learned,
    t0: draft.t0, date: draft.date, camMode: draft.cam, trial });
  P.left = P.total = prepNow(); P.pat = 0;
  myT0 = P.t0;
  $('#sheet').hidden = true; $('#sheetBody').innerHTML = '';
  document.body.style.overflow = 'hidden';
  $('#play').hidden = false; syncInert();
  buildPlay(); animKick();
  if (trial) {
    const line = $(trial.arm === 'B' ? '#resumeNote' : '#pName');
    const box = line.getBoundingClientRect();
    if (box.height && box.top >= 0 && box.bottom <= innerHeight) trial.shown();
  }
  beep(660);
  if (draft) say(`이어서 할게요. ${P.i + 1}번째, ${introSay()}`);
  else say(`${minLabel(r.min)} ${P.lv === 'easy' ? '' : LEVELS[P.lv].name + ' '}루틴 시작. 첫 번째, ${introSay()}`);
  P.introCut = !S.voice;
  if (P.camMode && (!draft || draft.camOn)) camStart();
  wake(true);
  retick();
  // 임시 기록과 이어진 운동인지만 기기에서 대조한다. 시작 시각은 전송하지 않는다.
  if (draft) void usage.record('workout_resumed', { workoutKey: P.t0 });
  else void usage.record('workout_started', { workoutKey: P.t0, entry_point, planned_minutes: r.min });
}
// 1초 눈금을 지금부터 다시 센다 (운동을 시작할 때, 그리고 카메라가 시작 자세를 알아본 순간: 그때부터 '삼, 이, 일'이 꼭 1초씩 간다)
function retick() { clearInterval(timer); timer = setInterval(tick, 1000); tickAt = performance.now(); }
// '바로 시작' · '완료'를 눌러 1초 눈금을 새로 시작하기 앞서, 지난 눈금 뒤로 흐른 1초 미만의 시간을 운동 시간에 더한다.
// (누를 때마다 눈금을 새로 시작하므로, 1초보다 빨리 이어 누르면 눈금이 한 번도 오지 않아 운동 시간이 0:00으로 적혔다: 0초 기록은 시간에 맞춘 상한 없이 공 · 능력치를 다 받는다. 천천히 눌러도 누를 때마다 1초 미만이 빠졌다)
// 멈춰 있거나, 카메라가 몸을 기다리는 중이거나, 카메라가 이끄는 세트(인정된 시간만 운동 시간이다)에서는 더하지 않는다
function tickPart() { if (P && tickAt && !P.paused && !waiting() && !(P.phase === 'work' && P.gk)) P.act += Math.max(0, Math.min(1, (performance.now() - tickAt) / 1000)); }
// 멈췄다가 이어 간다(일시정지 · 단계별 보기 · 화면 밖): 1초 눈금을 세트 시계에 맞춘다 — 다음 눈금이 세트 시계가 지금의 1초를 다 채우는 때에 오게.
// 그러지 않으면 이어 간 뒤의 첫 1초 동안 세트 시계가 남은 시간보다 1.5초 넘게 앞서 나갔다가 뒤로 되돌려져(SC.figSync), 그림이 한 구간을 두 번 가고 세는 말도 되풀이된다.
// 카메라가 이끄는 세트는 남은 시간이 세트 시계에서 나오므로 맞출 것이 없다
function resync() {
  if (P && !P.paused) tickAt = performance.now(); // 이어 간 때부터 잰다: 멈춰 있던 동안의 눈금 뒤 시간이 tickPart로 운동 시간에 들지 않게 (멈추기 직전의 1초 미만은 버려진다: 모자라는 쪽으로만 어긋난다)
  if (!P || P.phase !== 'work' || P.paused || P.gk) return;
  clearInterval(timer); timer = setTimeout(() => { tick(); retick(); }, Math.max(0, Math.min(1000, (P.total - P.left + 1) * 1000 - P.at)));
}
// 카메라 모드: 준비·반대쪽 준비 단계는 몸이 인식될 때까지 기다렸다가 3초 카운트다운 후 시작
// (카메라가 꺼져 있거나 켜지지 않으면 지금처럼 시간대로 시작)
// 인식 상태 타이머 초기화: 단계가 바뀌거나, 일시정지를 직접 바꾸거나, 카메라를 켜고 끌 때
function resetSeen() { if (!P) return; P.lostAt = 0; P.okSince = 0; P.seenInWork = false; P.badSince = 0; P.lostSince = 0; }
// 자동 일시정지를 풀고(단계가 넘어가면 더 기다릴 이유가 없음) 인식 타이머를 초기화
function clearAuto() { if (!P) return; if (P.autoPaused || P.resume) { P.paused = false; P.autoPaused = false; P.resume = 0; } resetSeen(); P.waitSec = 0; P.recount = false; P.hint = null; unstall(); scrollBack(); }
const camGate = () => !!P && (P.camState === 'on' || P.camState === 'loading');
// 카메라가 켜져 있는데 5초 넘게 영상이 들어오지 않으면(멈춘 카메라) 기다리지 않고 시간대로 진행한다: 카메라 때문에 운동이 막히지 않게
const camStalled = () => P.camState === 'on' && !!P.frameAt && Date.now() - P.frameAt > 5000;
const waiting = () => SC.isWaiting({ gate: camGate(), stalled: camGate() && camStalled(), phase: P.phase, ready: P.ready, left: P.left }); // 익히는 시간에는 기다리지 않는다
// 몸은 보이는데 시작 자세가 아닐 때는 그렇게 알려 준다
const needPose = () => !!P && !!P.fb && !!P.seen && !!P.fb.ok && P.fb.start === false;
// 자세는 이미 잡혔고 운동 소개가 끝나기를 기다리는 중(recSignal)이면 그렇게 말해 준다: 인식됐는데도 '자리 잡으면 시작'이라고 하면 무엇을 더 해야 하는지 모른다
// 반대쪽 준비에서는 기다린 1초가 한 번이라도 지난 뒤에만(v7.4): '반대쪽'이라는 말(0.7초, 아직 P.waitSec 0) 동안에는 '반대쪽 자세를 잡으면 시작'이 맞고,
// 그 뒤 기다림 안내(10초째의 재촉 등)를 읽는 도중에 자세가 잡히면 그 말이 끝날 때까지는 '안내가 끝나면 시작'이 맞다(전에는 이미 자세를 잡았는데도 '반대쪽 자세를 잡으면 시작'이 몇 초 남아 있었다)
const introHeld = () => !!P && (P.phase === 'prep' || (P.phase === 'switch' && (P.waitSec || 0) > 0)) && !!P.okSince && Voice.guiding();
const waitText = () => introHeld() ? '안내가 끝나면 시작' : P.phase === 'switch' ? '반대쪽 자세를 잡으면 시작' : needPose() ? '시작 자세를 잡으면 시작' : '자리 잡으면 시작';
const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; }; // 같은 글자를 다시 넣지 않는다 (읽어 주는 영역이 되풀이해 읽지 않게)
const sideName = () => (P.side === 0 ? '오른쪽' : '왼쪽');
// 운동 중 인정이 멈춤: 버티기 자세가 풀렸거나, 반복 운동인데 그 운동을 하고 있지 않음 (자세 오류가 있으면 그쪽 안내가 먼저).
// 부르는 마지막 반복이 끝난 뒤의 자투리에서 쉬는 것(resting)은 멈춘 것이 아니다: "여기까지"라고 해 놓고 '동작을 시작해요'라고 보여 주거나 말하지 않는다
const isLost = fb => P.phase === 'work' && !P.paused && !!fb.ok && fb.good === false && !fb.errs.length && !resting(fb);
/* 카메라 모드: 바른 동작일 때만 진행 (v7.1). 판정(SC.gate)과 셈(SC.setClock · SC.creditDue · SC.gateStep)은 session.js에 있고, 여기서는 그 결과를 적용하기만 한다.
 *   프레임마다(animate → gateFrame): 이 프레임이 세트를 앞으로 보내는가 → 세트 시계(P.at)가 가거나 선다. 시간 세트는 시계가 1초를 채울 때마다 남은 시간이 준다(creditSec)
 *   1초마다(tick → gatedTick): 서 있는 시간을 세어 알리고(낮은 소리 · 할 일 · 빠져나갈 길), 반복 세트가 목표를 채웠으면 끝낸다 */
const isRep = () => Coach.REPS.includes(cur().id);
const repGoal = () => (isRep() ? SC.repsIn(cur().id, P.lv, cur().sec) || 0 : 0); // 이 세트의 목표 반복 수 (화면 글의 '6회'와 같은 값)
// age = 마지막 판정(영상 한 장) 뒤로 지난 시간. 카메라를 켠 뒤 아직 한 장도 오지 않았으면 이끌지 않는다(Infinity): 켜지기만 하고 영상이 안 오는 카메라에 세트가 서지 않게
// tail = 부르는 마지막 반복이 끝난 뒤의 자투리인가(세트 시계가 SC.cueFin을 지났다): 그 몇 초는 움직임이 없어도 자세만 맞으면 간다 ("여기까지"라고 말해 놓고 '동작을 시작해요'라고 하지 않게)
const gateIn = () => ({ cam: P.camMode, state: P.camState, file: P.camFile, age: P.fbAt ? Date.now() - P.fbAt : Infinity, phase: P.phase, rep: isRep(), target: repGoal(), tail: P.phase === 'work' && !!P.cue && P.at >= P.cue.fin });
const gateNow = () => SC.gate({ ...gateIn(), reps: P.cr, fb: P.fb });
const resting = fb => !!P && P.phase === 'work' && !!SC.gate({ ...gateIn(), reps: P.cr, fb }).rest; // 자투리에서 자세만 잡고 쉬는 중인가 (SC.gate의 rest)
// 카메라가 이끄는지가 바뀌었으면(카메라를 켬 · 끔 · 멈춤 · 영상이 끊김) 화면을 바로 맞춘다 (끄자마자 남은 시간으로 돌아오게)
function gateSync(k = SC.gateKind(gateIn())) { if (!P || P.phase === 'done' || P.phase === 'rate' || k === P.gk) return; P.gk = k; if (!k) unstall(); setTxt($('#pPhase'), phaseTxt()); updTimer(); }
// 운동 중의 한 프레임: 이 프레임이 세트를 앞으로 보내는가(SC.gate) → P.gk · P.hold. 시간 세트는 P.hold인 동안 세트 시계가 선다
// 화면에 '서 있다'고 보여 주는 것(P.held)은 반 초 넘게 서 있을 때만: 세트의 첫 프레임이나 한두 장의 깜빡임에 화면이 번쩍이지 않게
function gateFrame() {
  const g = gateNow(), hold = g.kind === 'time' && !g.go, now = Date.now();
  gateSync(g.kind);
  // 첫 움직임을 기다리는 시간(fb.lead)이 새로 열렸다: 그 자리를 적어 둔다(P.u0). 세트의 시작만이 아니라 일시정지 · 단계별 보기 · 화면 밖 · 카메라를 껐다 켠 뒤에도 추적기가 다시 연다.
  // P.ld = 아직 움직임을 보지 못한 그 시간이 열려 있는가. 움직임이 보여 인정되면(lead 없이 간다) 닫히고, 카메라가 이끌지 않는 동안에도 닫혀 있다 → 다음에 열릴 때 그 자리를 새로 적는다.
  // 움직임을 보지 못한 채 멈췄다 이어 가면 열린 채로 둔다(자리를 새로 적지 않는다): 멈췄다 이어 가기를 되풀이해도 움직임 없이 간 시간은 남지 않는다
  const ld = g.kind === 'time' && !!P.fb && !!P.fb.lead;
  if (ld && !P.ld) P.u0 = { at: P.at, left: P.left, cs: P.cs };
  if (g.kind !== 'time' || (g.go && !ld)) P.ld = false; else if (ld) P.ld = true;
  if (g.undo && (P.at > P.u0.at || P.cs > P.u0.cs)) gateUndo();
  if (hold !== P.hold) { P.hold = hold; P.holdAt = now; }
  const held = hold && now - P.holdAt >= 500;
  if (held !== P.held) { P.held = held; setTxt($('#pPhase'), phaseTxt()); updBig(); }
}
// 움직임을 보는 운동에서 첫 움직임을 기다리는 시간이 움직임 없이 지나갔다(SC.gate의 undo): 그 시간이 열린 자리(P.u0)까지만 세트 시계 · 남은 시간 · 인정된 초 · 운동 시간을 되돌린다.
// 세트를 시작하고 움직이지 않았으면 세트의 처음으로, 하다가 멈췄다 이어 간 뒤(일시정지 · 단계별 보기 · 화면 밖 · 카메라를 껐다 켬) 움직이지 않았으면 이어 간 자리로 — 그 앞에 움직여서 인정된 것은 그대로 남는다.
// 세는 말도 그 자리부터 다시: 다시 움직이면 그 구간의 이름부터 들려준다
function gateUndo() {
  const u = P.u0, back = P.cs - u.cs;
  P.act -= back; P.dry += back; P.left = u.left; P.at = u.at; P.cs = P.credSeen = u.cs; // dry: 무른 초도 '아무것도 인정되지 않은' 시간이다
  if (P.cue) Object.assign(P.cue, { q: [], upto: u.at, at: u.at, heard: null, rep: 0, ph: SC.cuePh(P.cue.o, u.at) });
  updTimer();
}
// 시간 세트에서 세트 시계가 1초를 채웠다: 인정된 1초. 남은 시간이 줄고 운동 시간에 든다 (끝 3초 소리 · 다음 운동 카드 · 세트의 끝도 인정된 시간으로)
function creditSec() {
  P.left--; P.cs++; P.act++;
  if (P.left <= 0) return advance();
  if (P.left <= 3) beep(P.left === 1 ? 990 : 770, 0.08);
  if (isLastWork() && P.left === 10 && !P.hinted) hintNext();
  cueSec(); // 소리로 세기: 버티기의 남은 시간
  updTimer();
}
// 이 세트에서 지금까지 인정된 반복 수: 카메라가 이끄는 세트는 그 세트에서 인정된 것(P.cr), 아니면 추적기가 센 것 (음성으로 부르는 숫자도 이 값)
const repsNow = () => (P.gk === 'reps' ? P.cr : Math.max(0, camTot().reps - P.seg.reps));
// 이 세트에서 지금까지 인정된 시간(초) · 이 운동에서 인정된 시간(끝난 세트들 + 지금 세트, 계획 시간을 넘지 않는다)
const setCred = () => (P.phase === 'work' ? SC.setCredit({ rep: isRep(), sec: cur().sec, cs: P.cs, reps: P.cr, target: repGoal() }) : 0);
const credNow = () => Math.min(planSec(cur()), P.vdone + setCred());
// 세트가 서 있지 않다: 서 있던 표시를 거둔다 (다시 움직임 · 일시정지 · 단계가 바뀜 · 카메라가 꺼짐)
function unstall() { if (!P) return; const was = P.stall > 0; P.stall = 0; P.told = false; P.hold = P.held = false; if (was && $('#next') && !waiting()) $('#next').classList.remove('hl'); }
// 카메라가 이끄는 세트가 서 있다고 화면에 보여 줄 때인가 (버티기는 서자마자, 반복은 알림을 낼 만큼 이어졌을 때)
const isStuck = () => !!P && P.phase === 'work' && !P.paused && !!P.gk && (P.held || P.stall >= SC.GATE.FIRST[P.gk]);
// 지금 단계 한 줄 (남은 시간 옆). 카메라가 이끄는 세트가 서 있으면 왜 시간이 안 가는지 알려 준다
const phaseTxt = () => (P.resume ? `${P.resume}초 뒤 이어서` : P.autoPaused ? '화면 밖 · 잠시 멈춤' : P.paused ? '일시정지' : waiting() ? waitText()
  : P.phase === 'work' && P.gk === 'time' && P.held ? '바른 자세면 이어져요' : P.phase === 'work' && P.gk === 'reps' && P.stall >= SC.GATE.FIRST.reps ? '바른 동작만 세어요'
  : { prep: isFresh() ? (still.matches ? '새 동작 · 그림 보고 준비' : '새 동작 · 천천히 보고 준비') : '준비', switch: '반대쪽 준비', rest: '세트 사이 휴식', work: '운동 중' }[P.phase]);
// 빠져나갈 길을 말하면서 '완료'가 보이게 화면을 내렸으면(가로 화면: P.outScroll) 맨 위로 되돌린다: 세트가 다시 갈 때와 단계가 바뀔 때.
// 되돌리지 않으면 카메라 화면 · 큰 숫자 · 안내 줄이 남은 운동 내내 화면 밖에 있다. 직접 멈춘 동안(일시정지)에는 되돌리지 않는다: 버튼을 누르려는 참이다
function scrollBack() { if (!P || !P.outScroll) return; P.outScroll = false; try { $('#play').scrollTop = 0; } catch (e) {} }
// 카메라가 이끄는 세트의 1초 눈금 (g = 지금의 판정): 서 있는 시간을 세어 알리고, 반복 세트가 목표를 채웠으면 끝낸다. 셈은 SC.gateStep
function gatedTick(g) {
  const was = P.stall > 0, mark = g.kind === 'time' ? P.cs : P.cr;
  P.tk++;
  animWake();
  if (g.kind === 'reps') { const v = camTot().vt; if (v > P.vseen) { P.act += v - P.vseen; P.vseen = v; } } // 반복 세트의 운동 시간 = 인정된 반복에 든 시간 (서 있거나 인정되지 않은 반복의 시간은 들지 않는다)
  const n = SC.gateStep({ left: P.left, dry: P.dry, stall: P.stall, told: P.told }, g, { credited: mark > P.credSeen, auto: !!P.seenInWork });
  P.credSeen = mark;
  Object.assign(P, { left: n.left, dry: n.dry, stall: n.stall, told: n.told });
  if (n.end) return advance();
  if (n.chirp) beep(990, 0.12); // 알린 뒤 다시 움직인다
  // 반복 세트의 마지막 안내는 남은 횟수로. 방금 인정된 횟수('네 번')가 아직 말할 차례를 기다리는 중이면 그 뒤로 미룬다: 안내가 먼저 나가면 그 횟수와 다음 구간 이름을 밀어낸다
  if (g.kind === 'reps' && isLastWork() && !P.hinted && !(P.cue && P.cue.rep)) { const k = repGoal() - P.cr; if (k <= SC.repHintAt(repGoal())) hintNext(k); }
  if (n.cue === 'tell') { // 서 있다: 낮은 소리 + 지금 할 일 한 줄 (방금 말한 것이면 소리만)
    beep(294, 0.18);
    if (g.msg && Date.now() - P.lastSay > 4500) { P.lastSay = Date.now(); say(g.msg); }
  } else if (n.cue === 'out') { // 오래 서 있다: 빠져나갈 길
    P.lastSay = Date.now(); Voice.say(SC.spoken('잘 안 되면 화면의 완료를 누르거나 카메라를 꺼 주세요'), 1, 1500); // 막 하던 안내(할 일)가 곧 끝나면 그 뒤에 말한다
    P.hint = { msg: "'완료'를 누르거나 카메라를 꺼요", until: Date.now() + 6000 }; // 폭 375px에서도 한 줄
    $('#next').classList.add('hl');
    try { const b = $('#next'), r = b.getBoundingClientRect(); if (r.top < 0 || r.bottom + 28 > innerHeight) { b.scrollIntoView({ block: 'center' }); P.outScroll = true; } } catch (e) {} // 가로 화면에서는 버튼 줄이 첫 화면 아래에 있다: 방금 말한 '완료'가 글자까지 보이게 (이미 보이면 그대로)
  }
  if (was && !P.stall) scrollBack(); // 세트가 다시 간다: 버튼 줄을 보여 주려고 내려 둔 화면을 되돌린다
  if (was && !P.stall && !waiting()) $('#next').classList.remove('hl');
  setTxt($('#pPhase'), phaseTxt()); updTimer(); renderFb();
}
function tick() {
  if (!P || P.phase === 'done') return;
  tickAt = performance.now();
  // 카메라가 켜져 있는데 2초 넘게 새 영상이 없으면 초록 테두리·'인식 중'을 내린다 (멈춘 화면을 보고 인정되는 줄 알지 않게). 영상이 다시 오면 저절로 돌아온다
  if (P.camState === 'on' && P.frameAt && Date.now() - P.frameAt > 2000 && $('#pSig') && !$('#pSig').hidden) { $('#play').classList.remove('rec-good', 'rec-warn', 'rec-bad', 'rec-none'); $('#pSig').hidden = true; P.sigHtml = ''; if (P.fb && !P.fb.note) { P.fb = null; renderFb(); } }
  // 카메라는 켜져 있다는데 영상(판정)이 5초 넘게 오지 않는다(분석이 죽음: 상태는 그대로 'on'): 멈춘 카메라로 다룬다 — 알림 · '인정 멈춤' · 말 · 다시 연결(camDown).
  // 그러지 않으면 화면은 '카메라 끄기' · '인정 N초'인 채로 조용히 시간대로만 간다. 화면이 가려졌다 돌아온 직후 5초는 영상이 돌아오기를 기다려 준다(shownAt)
  if (P.camState === 'on' && !P.camFile && camStalled() && !P.paused && P.phase !== 'rate' && !document.hidden && Date.now() - shownAt > 5000) { P.camState = 'stalled'; camDown('stalled', 'on'); }
  if (P.resume) { // 단계별 보기를 닫았다: 3 · 2 · 1을 세고 이어 간다
    if (--P.resume > 0) { beep(770, 0.08); setTxt($('#pPhase'), `${P.resume}초 뒤 이어서`); return; }
    P.paused = false; beep(990, 0.12); updPlay(); resync();
    introRedo(); // 준비 중에 끊긴 운동 소개: 무슨 운동인지 다시 말하고 '삼, 이, 일'로 (SC.introWait가 기다려 준다)
    return;
  }
  if (P.paused) return;
  if (P.phase === 'rate') { // 멀리 있어도 되게: 8초 뒤 자동으로 넘어가고 결과에서 체감을 고를 수 있다
    if (P.rateHold) return;
    P.tk++; P.act++;
    if (SC.rateWait({ left: P.rateLeft, guiding: Voice.guiding(), held: P.rw })) { P.rw++; return; } // '수고했어요. 다음은 …'을 다 읽은 뒤에 넘어간다
    P.rateLeft--;
    const el = $('#rAuto'); if (el) el.firstChild.textContent = `${P.rateLeft}초 뒤 자동으로 넘어가요 `;
    if (P.rateLeft <= 0) rate(0, false, true);
    return;
  }
  if (waiting()) {
    const full = P.phase === 'switch' ? T.SWITCH : T.PREP;
    if (P.left !== full || P.total !== full) P.left = P.total = full; // 원도 가득 찬 데서 (익히는 시간이 끝나고 넘어왔을 때 15초 기준의 1/3로 남지 않게)
    // 자세는 이미 잡혔고 안내(운동 소개)가 끝나기를 기다리는 중이면 재촉하지 않는다 (recSignal이 안내 뒤에 '삼, 이, 일'을 시작한다)
    if (!(P.okSince && Voice.guiding())) { P.waitSec = (P.waitSec || 0) + 1; if (P.waitSec === 10 || P.waitSec % 20 === 0) waitNudge(); } // 10초, 20초, 그 뒤로는 20초마다
    setTxt($('#pPhase'), waitText()); updTimer(); return;
  }
  // 카메라가 이끄는 세트: 이 1초가 세트를 앞으로 보내는지는 SC.gate가 정한다. 카메라가 없거나 죽었으면(kind null) 지금까지처럼 시간대로
  const g = gateNow();
  P.gk = g.kind;
  if (g.kind) return gatedTick(g);
  if (P.stall || P.hold) { unstall(); setTxt($('#pPhase'), phaseTxt()); }
  // 운동 소개가 아직 읽히는 중이면 준비의 마지막 3초를 시작하지 않고 기다린다(SC.introWait): 소개가 끝난 뒤에 '삼, 이, 일, 시작'. 기다린 1초도 흘러간 시간이다
  if (SC.introWait({ phase: P.phase, left: P.left, guiding: Voice.guiding(), held: P.iw })) { P.iw++; P.tk++; P.act++; return; }
  if (P.phase === 'prep' && P.left === 4 && P.iw >= SC.CUE.INTRO) Voice.free(); // 기다릴 만큼 기다렸다: 끝 신호를 주지 않는 기기라면 여기서부터 '삼, 이, 일'이 들리게
  const lrn = learning();
  P.tk++; P.act++; P.left--;
  if (lrn) P.learned++;
  if (lrn && P.total > SC.prepSec(1) && P.left === SC.prepSec(1) && $('#next')) $('#next').classList.add('hl'); // 처음 하는 동작: 설명을 읽을 만큼 지났으면 '바로 시작'을 밝혀 둔다
  if (P.left > 0 && P.left <= 3) beep(P.left === 1 ? 990 : 770, 0.08);
  if (P.phase === 'work' && isLastWork() && P.left === 10 && !P.hinted) hintNext();
  // 소리로 세기: 버티기의 남은 시간 · 준비와 휴식의 마지막 '삼, 이, 일'
  if (P.left > 0) { if (P.phase === 'work') cueSec(); else if (cueOk()) Voice.count(SC.cueTick(P.phase, P.left)); }
  if (P.left <= 0) advance();
  else if (lrn && !learning() && camGate()) { P.total = P.left; updPlay(); } // 익히는 시간이 끝났다: 카메라 화면으로 바꾸고 여기서부터는 인식을 기다린다 (원은 남은 준비 시간을 가득으로)
  else updTimer();
}
// 기다림이 길어지면 알려 준다 (누워 있거나 멀리 있어 화면을 못 봐도 알 수 있게): 낮은 소리 두 번 + (음성) 지금 고칠 것 한 줄.
// 20초부터는 '바로 시작'을 밝히고, 카메라 위 큰 칸도 '바로 시작' 버튼으로 바뀐다 (updBig). 몸이 아예 안 보일 때만 '인식이 안 되면' 안내를 몇 초 띄운다
function waitNudge() {
  const fb = P.fb, on = P.camState === 'on', late = P.waitSec >= 20, pose = needPose(), view = on && !!fb && !!P.seen && !fb.ok;
  if (on) { beep(392, 0.1); setTimeout(() => beep(392, 0.1), 170); }
  if (late) $('#next').classList.add('hl');
  if (pose || view) say((pose ? fb.fix || fb.msg : fb.msg) + (late ? '. 바로 시작을 눌러도 돼요' : ''));
  else if (late) { say('인식이 잘 안 되면 바로 시작을 누르거나 카메라를 꺼 주세요'); P.hint = { msg: "인식이 잘 안 되면 '바로 시작'을 눌러요", until: Date.now() + 6000 }; }
  else if (on && fb && fb.msg && !fb.wait) say(fb.msg);
  renderFb();
}
/* 소리로 세기 (v7.1 · 거꾸로 세기는 v7.3). 무엇을 언제 말할지는 session.js의 시간표(SC.cueWords: 세트 시계 위에 놓인다), 여기서는 시계가 지나간 말을 Voice에 넘기기만 한다.
 *   템포가 있는 세트: 프레임마다(animate → cueFrame) 세트 시계(P.at)가 지나간 말. 그림 · 템포 칩과 같은 시계라, 시계가 서면(일시정지 · 단계별 보기 · 인정되지 않는 동안) 세기도 서 있다가 그 자리에서 이어진다
 *   버티기: 남은 시간이 1초 줄 때마다(tick · creditSec → cueSec). 화면의 남은 시간 · 끝 3초 소리와 같은 눈금
 *   세트를 여는 말('시작, 올리기 이' · '시작, 삼십 초 버티기')은 안내처럼 꼭 말한다(cueOpen). 준비 · 휴식의 '삼, 이, 일'은 1초 눈금에서(tick)
 *   P.cue = { o 시간표의 재료(SC.cueOf), fin 부르는 마지막 반복이 끝나는 때(SC.cueFin: 그 뒤는 자투리), q 곧 말할 것들, upto 어디까지 받아 두었나(ms), at 지난 프레임의 세트 시계, skip 이미 말한 것(인정된 횟수와 한마디로 묶은 구간 이름)의 시각,
 *             rep 아직 말하지 않은 인정된 횟수, repQ 그 횟수가 Voice에서 차례를 기다리는 중인가,
 *             ph 지금 구간(의 말), heard 이름을 들려준 마지막 구간: 안내에 가려 이름을 못 들려준 구간은 말할 수 있게 되자마자(SC.cueCatch), 늦어도 다음 세는 말 자리에(SC.cueText) 이름을 그때의 남은 초와 함께 말한다,
 *             num 그 이름과 함께 들려준 수(이름만 말했으면 1). 말하는 수는 언제나 그 순간의 남은 초이고, 한 구간에서 듣는 수는 줄어들기만 한다: 이름을 늦게 말해 이미 들려준 수(와 그보다 큰 수)는 다시 세지 않는다(이름만 말한 뒤의 '일'은 센다),
 *             sn 인정된 횟수와 한마디로 묶은 구간 이름에 붙인 수(skip의 것), still 세트 시계가 이어서 서 있은 시간(ms) }
 *   구간 이름의 글자는 Voice가 실제로 말하게 된 때에 정한다(SC.cueSay): 이름은 앞말이나 안내 뒤에서 0.7초까지 기다렸다 나올 수 있고, 그때 시간표의 글자 그대로면 이미 지나간 수를 말하게 된다 */
const cueOk = () => SC.cueOn({ phase: P.phase, paused: P.paused, left: P.left });
// 세트가 시작됐다: 여는 말('시작, 올리기')을 안내처럼 꼭 말한다. 운동 소개가 아직 읽히는 중이면 끊지 않고 끝나기를 기다렸다가(grace: 4초까지. 아는 동작의 소개는 길어도 준비 5초를 2~3초 넘긴다) 말하고,
// 무엇을 말할지는 실제로 말하게 된 때의 세트 시계로 정한다(SC.cueOpenAt: 늦었으면 '시작' 뒤에 그때의 구간 이름과 남은 초).
// '바로 시작'을 눌러 연 세트는 기다리지 않는다(grace 0): 읽던 소개를 끊고 바로 '시작'. 소개를 그만 듣고 시작하겠다고 누른 것이다 — 기다리면 소개가 세트의 첫 4초를 덮어 첫 반복의 세는 말이 사라진다
function cueOpen(grace = 4000) {
  const o = SC.cueOf(cur().id, P.lv, cur().sec, P.gk === 'reps');
  const c = P.cue = { o, fin: SC.cueFin(o), q: [], upto: 0, at: 0, skip: -1, sn: 0, rep: 0, repQ: false, ph: null, heard: null, num: 0, still: 0 };
  Voice.say(() => {
    if (!P || P.cue !== c || P.phase !== 'work' || P.paused) return '';
    const w = SC.cueOpenAt(c.o, P.at);
    if (w.of != null) { c.heard = w.of; c.num = w.num; if (!c.ph || c.ph.of < w.of) c.ph = w; }
    return w.text;
  }, SC.CUE.RATE, grace);
}
function cueFrame() {
  const c = P.cue; if (!c || !c.o.tp || P.phase !== 'work') return;
  // 한 번 카메라가 이끈 반복 세트는 카메라가 꺼지거나 끊겨도 그 세트가 끝날 때까지 차례 없는 메트로놈 시간표 그대로 둔다:
  // 인정된 횟수('두 번')를 부르다가 시계의 차례('네 번째')로 바뀌면 두 가지 수가 뒤섞여 들린다
  const metro = c.o.metro || P.gk === 'reps', at = P.at;
  // 카메라가 이끌기 시작했거나(차례를 떼어 낸다) 시계가 건너뛰었으면(남은 시간에 다시 맞춤) 지금부터 다시 받는다. 건너뛴 사이의 말은 하지 않는다
  if (metro !== c.o.metro || at < c.at || at - c.at > 1100) { if (metro !== c.o.metro) { c.o = SC.cueOf(cur().id, P.lv, cur().sec, metro); c.fin = SC.cueFin(c.o); } c.q = []; c.upto = at; }
  // 시계가 1초 넘게 서 있다가(카메라가 인정하지 않던 동안. 일시정지 · 단계별 보기 · 화면 밖은 멈출 때 heard를 비운다) 다시 가면 구간 이름부터 다시 들려준다
  if (at === c.at) { c.still += lastDt; return; }
  if (c.still > 1000) c.heard = null;
  c.still = 0; c.at = at;
  if (at + 3000 > c.upto) { c.q.push(...SC.cueWords(c.o, c.upto, c.upto + 10000)); c.upto += 10000; }
  while (c.q.length && c.q[0].at <= at) {
    const w = c.q.shift();
    if (w.of != null) c.ph = w; // 지금(차례를 붙인 말은 곧 시작할) 구간
    if (w.at === c.skip) { c.heard = w.of; c.num = c.sn; continue; }
    // 이름과 함께 이미 들려준 수(와 그보다 큰 수)는 다시 세지 않는다: 늦게 말한 이름은 그때의 남은 초를 말했다('내려가기 이' 뒤에 '이'가 또 오지 않게).
    // 수 없이 이름만 말했으면(1초 남짓 남았을 때 들릴 이름) '일'만은 제 자리에서 센다: '시작, 올리기 · 일'
    if (w.count && c.heard === w.of && w.count >= Math.max(2, c.num)) continue;
    // 구간 이름(수만 말할 자리인데 이름을 아직 못 들려줘 이름과 함께 말하게 된 것도)과 "여기까지"는 0.7초까지 늦어도 말한다(수는 0.3초)
    const name = w.of != null && (!w.count || c.heard !== w.of);
    if (!name) { Voice.count(w.text, at - w.at, w.fin ? SC.CUE.NLATE : SC.CUE.LATE); continue; }
    // 이름의 글자는 실제로 말하게 된 때의 세트 시계로 정한다(SC.cueSay): 안내나 앞말 뒤에서 기다렸다 나오면 붙이는 수가 그때의 남은 초로 줄고("내리기 삼" → 0.7초 뒤에는 "내리기 이"),
    // 수만 말할 자리의 이름은 그 구간이 끝나 가면 말하지 않는다. 이름을 '들려줬다'고 적는 것은 실제로 말했을 때만(fate), 그때 말한 수와 함께:
    // 앞말 뒤에서 기다리다 버려진 이름은 못 들려준 것이다 → 말할 수 있게 되자마자(cueCatch), 늦어도 다음 세는 말 자리에 다시 말한다
    let num = 0;
    Voice.count(() => {
      if (!P || P.cue !== c || P.phase !== 'work' || P.paused) return '';
      const nx = c.q.find(q => q.of != null && !q.count), s = SC.cueSay(w, c.heard, P.at, nx ? nx.at : null);
      num = s.num; return s.text;
    }, at - w.at, SC.CUE.NLATE, ok => { if (ok) { c.heard = w.of; c.num = num; } });
  }
  // 따라잡기: 안내에 가려 지금 구간의 이름을 못 들려줬으면, 말할 수 있게 되자마자 들려준다 — 이름과 그 수가 들릴 때의 남은 초 (SC.cueCatch · SC.cueNow)
  const nx = c.q.find(w => w.of != null && !w.count), late = SC.cueCatch(c.ph, c.heard, at, nx ? nx.at : null);
  if (late && Voice.idle() && Voice.count(late)) { c.heard = c.ph.of; c.num = SC.cueNow(c.ph, at); }
  cueRepSay();
}
function cueSec() {
  const c = P.cue; if (!c || c.o.tp || P.phase !== 'work') return;
  const el = (P.total - P.left) * 1000;
  for (const w of SC.cueWords(c.o, el - 1000, el)) Voice.count(w.text);
}
// 카메라가 이끄는 반복 세트에서 반복이 인정됐다: 인정된 횟수를 부른다('한 번'). 언제 말할지는 SC.repCue — 세는 말('이, 일') 사이에는 끼우지 않는다:
// 그 구간의 세기가 끝나기를 기다렸다가, 다음 구간 이름까지 비어 있으면 따로, 아니면 그 이름 앞에 붙여 한마디로('한 번, 올리기 이'). 목표를 채운 마지막 횟수는 바로 말한다(곧 세트가 끝난다)
// 메트로놈의 말과 달리 조금 늦어도(0.7초) 말한다: 세는 말 하나가 끝나기를 기다렸다가. c.rep = 아직 말하지 않은 인정된 횟수(새로 인정되면 그 수로 바뀐다)
// 그 횟수는 실제로 말했을 때에야 '말했다'가 된다(fate): 안내에 밀려 버려졌으면 c.rep에 남아 다음 기회(다음 구간 이름 앞)에 다시 말한다 — 인정된 횟수와 그 뒤의 구간 이름이 함께 사라지지 않게
function cueRep(n) { if (P.cue) { P.cue.rep = n; cueRepSay(); } }
function cueRepSay() {
  const c = P.cue, n = c && c.rep; if (!n || c.repQ) return; // repQ: 앞서 보낸 횟수가 아직 Voice에서 기다리는 중이다(곧 말하거나 버려진다)
  const word = SC.repWord(n), nx = c.o.tp ? c.q[0] || null : null;
  const how = SC.repCue({ next: nx, at: P.at, lead: SC.sayMs(word + ',', SC.CUE.RATE), last: n >= repGoal() });
  if (how === 'wait') return;
  const fold = how === 'fold';
  if (fold) { c.skip = nx.at; c.sn = nx.num; } // 한마디로 묶은 구간 이름은 시간표에서 따로 말하지 않는다 (버려지면 아래에서 되돌린다)
  c.repQ = true;
  // 묶은 이름에 붙이는 수도 실제로 말하게 된 때에 정한다(SC.cueSay: 세는 말 뒤에서 기다렸다 나오면 그때의 남은 초). 그 수를 적어 둔다(c.sn): 시간표가 그 이름의 자리를 지날 때 '들려준 수'가 된다
  const text = !fold ? word : () => { const s = SC.cueSay({ ...nx, text: word + ', ' + SC.cueName(nx.name, nx.num) }, null, P && P.cue === c ? P.at : nx.at); c.sn = s.num; return s.text; };
  const took = Voice.count(text, 0, SC.CUE.NLATE, ok => {
    c.repQ = false;
    if (ok) { if (c.rep === n) c.rep = 0; if (fold && c.heard === nx.of) c.num = c.sn; }
    else if (fold && c.skip === nx.at) { c.skip = -1; if (c.heard === nx.of) c.heard = null; } // 묶은 말이 버려졌다: 그 구간 이름도 못 들려준 것이다
  });
  if (!took) { c.repQ = false; if (fold) c.skip = -1; }
  if (n >= repGoal()) { c.q = []; c.upto = Infinity; } // 목표를 채웠다: 세트가 곧(1초 안에) 끝난다. 메트로놈의 말은 여기까지 ('이, 네 번' 뒤에 '일'이 붙지 않게)
}
// 마지막 세트가 곧 끝난다: 화면의 다음 운동 카드를 '곧 시작 · 미리 준비하세요'로 바꾼다. k = 남은 반복 수(카메라가 이끄는 반복 세트)
// 말은 카메라가 이끄는 반복 세트에서만 짧게('두 번 남았어요'). 그 밖의 세트는 세는 말이 알려 주고('마지막, 올리기' · '십 초' · '오, 사, 삼, 이, 일'), 다음 운동은 세트가 끝난 뒤 '수고했어요'에 붙여 말한다(advance):
// 여기서 길게 말하면 마지막 반복의 세는 말을 덮는다
function hintNext(k) {
  P.hinted = true;
  if (k) say(SC.hintHead(k));
  updNext();
}
// btn = '바로 시작' · '완료'를 눌러서 넘어가는가 (세트를 여는 말이 읽던 소개를 기다리지 않는다: cueOpen)
function advance(btn) {
  const h = cur(), ex = EX[h.id];
  clearAuto();
  // 세트가 끝났다(시간이 다 됨 · 목표를 채움 · '완료'): 그 세트에서 인정된 시간을 이 운동의 인정 시간에 더한다
  if (P.phase === 'work') { P.vdone += setCred(); P.cs = P.cr = P.credSeen = 0; }
  if (P.phase === 'prep' || P.phase === 'switch' || P.phase === 'rest') {
    if (P.phase === 'prep') P.faults = P.camMode ? SC.faultWatch(h.id) : null;
    else if (P.faults) P.faults.nextSet();
    P.phase = 'work'; P.left = P.total = h.sec; P.at = 0; P.in = 0; P.seg = { vt: camTot().vt, reps: camTot().reps }; P.cs = P.cr = P.credSeen = 0; P.dry = 0; P.u0 = { at: 0, left: h.sec, cs: 0 }; P.ld = false;
    const g = gateNow(); P.gk = g.kind; P.hold = g.kind === 'time' && !g.go; P.holdAt = Date.now(); P.held = false; // 카메라가 이끄는 시간 세트: 인정이 시작될 때까지 세트 시계는 0에 서 있다
    beep(1040, 0.2); buzz([60, 40, 60]);
    // 작은 화면에서는 '바로 시작'을 누르려고 아래로 내리기도 한다. 세트가 열리면 내 모습을 다시 보여 준다.
    if (P.camMode && !P.paused) $('#play').scrollTop = 0;
    cueOpen(btn ? 0 : 4000);
  }
  else if (P.phase === 'work' && ex.sides && P.side === 0) { P.phase = 'switch'; P.side = 1; P.left = P.total = T.SWITCH; P.ready = false; P.okSince = 0; say('반대쪽'); beep(520, 0.2); }
  else if (P.phase === 'work' && P.set < h.sets) { P.phase = 'rest'; P.set++; P.side = 0; P.left = P.total = h.rest || P.rest; say(`휴식. 다음은 ${SC.ordKo(P.set)} 세트`); beep(520, 0.2); }
  else {
    P.phase = 'rate'; P.rateLeft = T.RATE; P.rw = 0; P.rateHold = false; P.paused = false; P.autoPaused = false; P.cres = camRes();
    P.trial?.endStep();
    saveDraft(); // 체감을 고르기 전에도 이미 끝낸 동작이다. 이때 끊기면 미응답으로 둔다.
    beep(880, 0.25); const n = nextStep(); say(SC.nextSay(n ? xName(n.id, P.lv) : '', n && P.camMode ? VIEWS[EX[n.id].view] : ''));
  }
  updPlay();
}
// 이번 운동의 카메라 결과: 지금 추적기 + 카메라를 껐다 켜기 전에 쌓인 것 (인정 시간은 계획 시간을 넘지 않게).
// 인정 시간(v7.1): 세트마다 SC.setCredit으로 셈한 것의 합. 시간 세트는 인정된 초, 반복 세트는 세트 시간 × 인정된 반복 ÷ 목표
// 영상 파일 분석(카메라를 못 쓸 때의 대안)은 자세 연습용: 자세 점수·반복은 보여 주되 인정 시간은 쌓지 않는다 → 코인이 되지 않는다
const liveVt = v => (P.camFile ? 0 : v || 0);
function camRes() {
  const r = P.cam ? P.cam.result() : { form: null, reps: null, vt: 0 }, c = P.carry;
  return { form: r.form, reps: r.reps == null && !c.reps ? null : (r.reps || 0) + c.reps,
    fault: P.faults && P.faults.result(), vt: Math.min(planSec(cur()), P.vdone) }; // 인정 시간은 세트마다 셈해 둔 것(advance)
}
// 화면 표시용 누적값 (매 프레임 들어오는 값 기준)
const camTot = () => { const f = P.fb || {}, c = P.carry; return { vt: liveVt(f.vt) + c.vt, reps: (f.reps || 0) + c.reps, rej: (f.rej || 0) + c.rej }; };
// 추적기에 지금 운동을 알려 준다: 그 난이도의 템포(너무 빠른 반복을 가려내는 기준)와 함께
function camSet(active) { const x = curX(); P.cam.setExercise(cur().id, EX[cur().id].view, active, { tp: x.tp, per: x.per, key: SC.moveKey(cur().id, P.lv) }); }
function rateResult(d, skip, auto) {
  const r = P.cres || camRes();
  // v 인정 시간(초): 카메라 모드로 시작한 운동에만 남긴다. 건너뛴 운동도 그때까지 카메라가 인정한 시간 · 반복은 남긴다(keep. 체감에서 '못 끝냄'을 고른 운동은 지금처럼 0).
  // 인정 비율(SC.camRate)과 공 · 코인(golf.js)의 셈은 건너뛴 운동을 지금처럼 뺀다
  const keep = !!skip && P.camMode;
  return { d, form: d >= 2 ? null : r.form, reps: d >= 2 && !keep ? null : r.reps, ...(P.camMode ? { v: d >= 2 && !keep ? 0 : Math.round(r.vt || 0) } : {}),
    ...(skip ? { skip: true } : {}), ...(auto ? { pending: true } : {}), ...(d < 2 && r.fault ? { fault: r.fault } : {}) };
}
function rate(d, skip, auto) {
  if (!P || P.phase !== 'rate') return;
  P.trial?.feedback(!skip && d < 2);
  P.trial = null;
  P.res.push(rateResult(d, skip, auto));
  if (!skip) {
    if (auto) void usage.record('workout_feedback_advanced');
    else void usage.record('workout_feedback_resolved');
  }
  P.cres = null; clearAuto();
  if (P.i + 1 >= P.r.steps.length) return finish();
  saveDraft();
  P.i++; P.phase = 'prep'; P.set = 1; P.side = 0; P.left = P.total = prepNow(); P.pat = 0; P.hinted = false; P.fb = null; P.ready = false; P.okSince = 0;
  P.carry = { vt: 0, reps: 0, rej: 0 }; P.seg = { vt: 0, reps: 0 }; P.lastReps = 0; P.lastRej = 0; P.rejAt = 0; P.camRetry = 0;
  P.vdone = 0; P.vseen = 0; P.cs = P.cr = P.credSeen = 0; P.dry = 0; P.gk = null; P.iw = 0;
  if (P.cam) camSet(false);
  say(`${P.i + 1}번째, ${introSay()}`);
  P.introCut = !S.voice;
  updPlay();
}
// 체감 입력 전과 후에 같은 임시 기록을 덮어쓴다. 처음에는 미응답으로 두고 답을 고르면 그 값으로 바꾼다.
const workoutDate = () => P.date || ymd(new Date(P.t0));
const completedResults = () => P.cres ? P.res.concat(rateResult(0, false, true)) : P.res.slice();
function saveDraft() {
  if (SC.recorded(S.history, P.t0)) return;
  S.draft = SC.workoutDraft(P, workoutDate(), completedResults());
  save();
}
// 시작·이어하기·여기까지 기록은 잠금을 얻은 다음 가장 최근 저장본을 확인한다.
async function takeWorkout(silent = false) {
  if (P) return false;
  if (!await holdPlay()) {
    if (!P && !silent) {
      if (!$('#sheet').hidden) closeSheet();
      notice = '다른 창에서 운동 중이에요 · 그 창에서 이어 주세요'; renderTop();
    }
    return false;
  }
  if (P) return false;
  pullExt();
  return true;
}
// 앱을 열 때는 이어갈 수 없는 경우만 자동으로 기록한다. 나머지는 홈에서 선택할 때까지 그대로 둔다.
async function recoverDraft(action) {
  if (P || !S.draft || (!action && SC.canResume(S.draft))) return;
  if (!await takeWorkout(!action)) return;
  if (!S.draft || (!action && SC.canResume(S.draft)) ||
      (action && +(action.continueWorkout || action.endWorkout) !== S.draft.t0)) {
    dropPlay(); route(); return;
  }
  if (action && action.continueWorkout && SC.canResume(S.draft)) {
    startSession(S.draft.r, S.draft);
    recoveryResolved();
    return;
  }
  const e = SC.draftEntry(S.draft), n = S.draft.res.length;
  myT0 = S.draft.t0;
  delete S.draft;
  const freshEntry = !SC.recorded(S.history, myT0);
  if (freshEntry) {
    e.holes.forEach(h => { S.prog[h.id] = SC.nextProg(S.prog[h.id], h.d, h.skip); });
    addEntry(S.history, e);
    notice = `지난 운동을 ${n}번째 동작까지 기록했어요`;
  }
  // 앱 재실행 시 자동 처리되는 예전 임시 저장본은 사용자 선택으로 간주하지 않는다.
  const chosen = action && freshEntry;
  const saved = chosen ? saveWorkout(e) : save();
  recCache = null; dropPlay();
  if (chosen && saved) recoveryResolved();
  if (action && !$('#sheet').hidden) closeSheet();
  else if (!P && !tourOpen()) route();
}
function recoveryResolved() { void usage.record('workout_recovery_resolved'); }
function saveWorkout(entry) {
  const status = {};
  const saved = save(undefined, status);
  return saveOutcome(saved, entry, status.category);
}
function saveOutcome(saved, entry, error_category = 'storage_error') {
  // 직접 복구한 임시 기록은 t에 시작 시각을 보존한다. 원본은 전송하지 않는다.
  const workoutKey = entry.started || entry.t, finished = !entry.partial && !entry.cut;
  if (!saved) void usage.record('workout_save_failed', { workoutKey, finished, error_category });
  else if (!finished) void usage.record('workout_partial_saved', { workoutKey });
  else void usage.record('workout_completed', { workoutKey });
  return saved;
}
function progChanges(e, before) {
  const changes = [];
  for (const id of new Set(e.holes.map(h => h.id))) if ((before[id] || 1) !== S.prog[id]) changes.push([id, before[id] || 1, S.prog[id]]);
  return changes;
}
function alreadyFinished() {
  if (!lockFree) pullExt(); // Web Locks를 지원하지 않으면 마지막 순간에 다른 창의 기록을 확인
  if (!SC.recorded(S.history, P.t0)) return false;
  notice = '다른 창에서 이미 기록한 운동이에요';
  return true;
}
function finish() {
  if (alreadyFinished()) return exitPlay();
  wake(false); camStop(); clearTimeout(audioOff); audioOff = setTimeout(releaseAudio, 4000);
  // 날짜는 시작한 날(자정을 넘겨 끝나도 연속 일수와 그 주의 운동 점수가 어긋나지 않게), 운동 시간은 실제로 흘러간 시간(일시정지 제외), t는 끝낸 시각
  const e = makeEntry(workoutDate(), P.r, P.res, P.act, Date.now(), P.camMode);
  e.started = P.t0;
  const before = { ...S.prog };
  e.holes.forEach(h => { S.prog[h.id] = SC.nextProg(S.prog[h.id], h.d, h.skip); });
  const changes = progChanges(e, before);
  delete S.draft;
  addEntry(S.history, e); const saved = saveWorkout(e); dropPlay();
  if (saved) askPersist();
  const unanswered = e.holes.flatMap((h, i) => h.pending ? [i] : []);
  P.phase = 'done'; P.result = { e, f: formOf(e), before, changes, unanswered, saved, pendingCompletion: !saved, learned: P.learned, fresh: Object.keys(P.fresh).length };
  Object.assign(P.result, golfReward());
  clearInterval(timer); beep(660); setTimeout(() => beep(990, 0.3), 160);
  say(`운동 끝. 수고했어요${P.result.f != null ? '. 자세 점수 ' + P.result.f + '점' : ''}`);
  renderResult();
  if (!document.hidden && !$('#play').hidden && $('#play .res')) void usage.record('workout_result_viewed');
}
// 바로 투어 보상: 공·코인·오른 능력치
const STAT_NAME = { dist: '비거리', acc: '정확도', stab: '안정감' };
const STAT_FROM = { dist: 'strength', acc: 'mobility', stab: 'pelvis' }; // 어느 목적의 운동이 그 능력치가 되는가 (golf.js의 GOAL과 같은 짝)
function golfReward() {
  let w = null;
  try { w = Golf.reward(); } catch (e) {}
  w = w && typeof w === 'object' ? w : {};
  return { balls: +w.balls || 0, coins: +w.coins || 0, ups: (Array.isArray(w.ups) ? w.ups : []).filter(u => u && STAT_NAME[u.k] && u.to > u.from) };
}
// 중간에 나가도 끝낸 운동까지는 기록한다
function savePartial() {
  if (!P || P.phase === 'done' || (!P.res.length && !P.cres) || alreadyFinished()) return;
  const e = SC.cutEntry(workoutDate(), P.r, completedResults(), P.act, Date.now(), P.camMode);
  e.started = P.t0;
  e.holes.forEach(h => { S.prog[h.id] = SC.nextProg(S.prog[h.id], h.d, h.skip); });
  delete S.draft;
  addEntry(S.history, e);
  const saved = saveWorkout(e);
  P.trial?.partial(saved);
}
// 직접 저장하기 전까지 기록은 기기에만 있으므로, 첫 운동을 저장한 뒤 브라우저에 '저장 공간을 함부로 비우지 말아 달라'고 한 번 청한다 (지원하는 브라우저만, 거절돼도 그대로 동작)
function askPersist() {
  try {
    if (!navigator.storage || !navigator.storage.persist || localStorage.getItem('baro.persist')) return;
    localStorage.setItem('baro.persist', '1'); // 한 번만 청한다
    navigator.storage.persist().catch(() => {});
  } catch (e) {}
}
// 운동하는 동안 화면이 꺼지지 않게
async function wake(on) {
  try {
    if (on && P && !P.wl && navigator.wakeLock) { P.wl = await navigator.wakeLock.request('screen'); P.wl.addEventListener('release', () => { if (P) P.wl = null; }); }
    if (!on && P && P.wl) { await P.wl.release(); P.wl = null; }
  } catch (e) {}
}
function exitPlay() {
  wake(false); clearTimeout(audioOff); releaseAudio(); camStop(); clearInterval(timer); clearTimeout(camNoteT); dropPlay(); P = null;
  if (S.draft && S.draft.t0 === myT0) { delete S.draft; save(); } // 나갈 때는 임시 기록을 남기지 않는다 (끝낸 운동은 savePartial이 이미 기록)
  $('#play').hidden = true; $('#play').inert = false; $('#play').innerHTML = ''; document.body.style.overflow = '';
  if (extPending) pullExt();
  route();
}

// 준비 중에 읽던 운동 소개가 끊긴다(일시정지 · 단계별 보기 · 음성 끄기): 적어 두었다가(P.introCut) 이어 갈 때 무슨 운동인지 짧게 다시 말한다(introRedo).
// 그러지 않으면 이름도 못 들은 운동의 '삼, 이, 일, 시작'을 듣는다. introMark는 말을 멈추기 바로 앞에서 부른다. 음성을 끈 채 시작한 운동도 소개를 못 들은 것이다(startSession · rate)
function introMark() { if (P && P.phase === 'prep' && Voice.guiding()) P.introCut = true; }
// pre = 그 앞에 붙여 한마디로 말할 것('음성 안내를 켰어요'). '삼, 이, 일'이 이미 시작됐으면 그 앞(남은 4초)으로 되돌린다: 다시 말하는 소개가 끝난 뒤에 세고 시작한다(SC.introWait) — 소개가 세트의 첫머리를 덮지 않게
function introRedo(pre = '') {
  const t = P && P.introCut && P.phase === 'prep' && S.voice ? SC.introShort(P.i + 1, cur().id, P.lv) : '';
  if (t) { P.introCut = false; if (P.left < 4) { P.left = 4; updTimer(); } }
  if (pre || t) say(pre && t ? pre + '. ' + t : pre || t);
}
// 일시정지 · 계속 (버튼 · 스페이스). 멈추면 하던 말도 멈춘다: 멈춰 있는 동안에는 아무것도 말하지 않고, 이어 가면 세트 시계가 섰던 자리에서 세기도 이어진다
function togglePause() {
  P.paused = !P.paused; P.autoPaused = false; P.resume = 0; resetSeen(); unstall();
  if (P.paused) { introMark(); Voice.stop(); if (P.cue) P.cue.heard = null; }
  else { resync(); introRedo(); }
  updPlay();
  void usage.record('workout_pause_changed');
}
// 운동 중에 그림을 눌렀다: 일시정지 버튼을 누른 것처럼 멈추고, 단계별 보기를 운동 화면 위에 연다.
// 닫으면 3초를 세고 운동이 이어진다(closeSheet). 누르기 전에 이미 직접 멈춰 둔 운동이면 닫아도 멈춘 채다. 카메라는 그대로 켜 둔다(멈춘 동안에는 인정이 쌓이지 않는다)
function playLearn() {
  if (!P || P.phase === 'rate' || P.phase === 'done' || !$('#sheet').hidden) return;
  P.viewHold = !P.paused || P.autoPaused || !!P.resume; P.resume = 0;
  if (!P.paused || P.autoPaused) { P.paused = true; P.autoPaused = false; resetSeen(); }
  introMark(); Voice.stop(); if (P.cue) P.cue.heard = null; // 단계별 보기 동안에는 말하지 않는다. 이어 갈 때는 구간 이름부터 다시 들려준다
  updPlay();
  const h = cur(), ex = curX();
  if (isFresh()) lrnSlow = true; // 새 동작은 천천히 보여 준다
  openSheet(`<button class="close" data-close aria-label="닫기">닫기</button>
    <p class="lpos"><b>단계별 보기</b><span>운동은 멈춰 있어요</span></p>
    <h2 class="lname">${ex.name}</h2><p class="ltags">${gTag(h.id)}${vTag(h.id, P.camMode)}${ex.sides ? `<span class="vt">${sideName()}</span>` : ''}</p>
    ${lrnView(h.id, P.lv, P.side)}
    <div class="go2 stick"><button class="btn big" data-close>${P.viewHold ? '이어서 하기' : '운동으로 돌아가기'}</button></div>`);
  $('#play').inert = true; // 보는 동안 밑의 운동 화면은 누를 수도 초점을 줄 수도 없게
  guideViewed();
  const b = $('#sheetBody .close'); if (b) try { b.focus({ preventScroll: true }); } catch (e) {}
}

const RING = 2 * Math.PI * 48;
// 운동 화면의 뼈대. 첫 화면(.fold)에 이름 · 그림(또는 카메라) · 남은 시간 · 버튼이 모두 들어온다: 그림 상자가 남는 높이만큼 줄어들어 버튼 줄이 화면 밖으로 밀리지 않는다(style.css).
// 그림 위에는 아무것도 얹지 않는다: 템포 칩과 폰 위치 안내는 남은 시간 옆(.phase)에, 좌우 표시는 이름 줄에, '단계별 보기'는 그림 아래 줄에 둔다.
// 폰 위치 안내(#pView)는 카메라로 시작한 운동에서만 보인다(v7.4): 카메라 없이 시작한 운동은 중간에 켤 수 없으니 폰을 어디 둘지 알릴 일이 없다
// 카메라가 켜져 있으면 내 모습(#camBox)이 늘 화면에 있고, 그 위에는 아무것도 얹지 않는다(v7.1): 인식 표시 · 템포 칩은 내 모습 위 한 줄(.cst)에, 안내 줄은 그 아래 칸(.fbz)에,
// 작은 그림과 카메라 버튼은 그 아래 줄에, 큰 숫자(#pBig)는 남은 시간 줄에서 원의 자리에 둔다. 새 동작을 익히는 동안에는 큰 그림 아래에 내 모습이 함께 보인다(style.css의 .stage.lrn).
// 내 모습은 몸에 맞춰 잘라 키운다(camZoom)
// 카메라 모드의 첫 화면은 .fold.cm: 카메라 버튼 줄이 한 줄 더 있어, 첫 화면에 가둘 수 있는 화면 높이가 그만큼 높다(style.css)
function buildPlay() {
  $('#play').innerHTML = `<div class="in">
    <div class="pbar"><button class="x" id="quit">나가기</button><div class="workout-order"><span id="pSoon"></span><div class="prog" id="pProg"></div></div><span id="pCount"></span><button class="vbtn" id="voiceBtn"></button></div>
    <div id="pMain">
      <div class="fold${P.camMode ? ' cm' : ''}">
      <div class="phead"><small id="pSub"></small><h1 id="pName"></h1>
        ${P.trial?.arm === 'B' ? '<small class="amp-private" id="resumeNote">이미 끝낸 동작은 그대로예요</small>' : ''}</div>
      <div class="stage${P.camMode ? '' : ' nocam'}" id="pStage">
        <div class="camz">
          <div class="cam" id="camBox" role="img" aria-label="내 모습" hidden><video id="cv" playsinline muted></video><canvas id="cc" aria-hidden="true"></canvas></div>
          <div class="cst"><div class="sig" id="pSig" hidden></div><div class="tempo" id="pTempo" aria-hidden="true" hidden></div></div>
          <div class="fbz"><div class="fb" id="pFb" role="status" aria-live="polite" hidden></div></div>
          ${P.camMode ? '<div class="camrow"><button class="cbtn" id="camBtn"></button><label class="cbtn" id="camFileLbl" hidden>영상 파일로 연습 (인정 안 됨)<input type="file" id="camFile" accept="video/*" hidden></label></div>' : ''}
        </div>
        <div id="pPose"></div>
      </div>
      <div class="timer" id="pTimer"><div class="ring" id="ring"><svg viewBox="0 0 112 112"><circle class="bgc" cx="56" cy="56" r="48"/><circle class="fg" cx="56" cy="56" r="48" stroke-dasharray="${RING.toFixed(1)}" stroke-dashoffset="0"/></svg><b id="pLeft"></b></div><div class="bignum" id="pBig" hidden></div>
        <div class="phase"><span class="chipv" id="pView"></span><div class="tempo" id="pTempo2" aria-hidden="true" hidden></div><b id="pPhase" aria-live="polite"></b><span id="pReps"></span>
          <div class="rest-guide" hidden><span id="restBreath"></span><button id="restMore" aria-label="휴식 10초 추가">+10초</button></div>
        </div></div>
      <div class="ctrl"><button id="skip" aria-label="건너뛰기"><svg viewBox="0 0 24 24"><path d="M5 5l9 7-9 7zM16 5h3v14h-3z"/></svg><span class="lb">건너뛰기</span></button><button class="main" id="pause"></button><button id="next"></button></div>
      </div>
      <div class="nextup" id="pNext"></div>
      <ol class="cues" id="pCues"></ol>
      <p class="pwhy" id="pWhy" hidden></p>
    </div>
    <div id="pRate" class="rate" hidden></div>
  </div>`;
  camWatch();
  updPlay();
}
// 음성 안내(소리로 세기 포함) 켜고 끄기: 운동 화면 맨 윗줄에 늘 있다. 카메라 없이 하는 운동에서도 한 번 눌러 끄고 켠다
const VOICE_ICON = on => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z"/>${on ? '<path class="w" d="M15.2 9a4.2 4.2 0 0 1 0 6M17.8 6.6a7.6 7.6 0 0 1 0 10.8"/>' : '<path class="w" d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>'}</svg>`;
function updVoice() {
  const b = $('#voiceBtn'); if (!b) return;
  if (b.dataset.on === String(S.voice)) return;
  b.dataset.on = S.voice; b.innerHTML = VOICE_ICON(S.voice) + (S.voice ? '음성 켬' : '음성 끔');
  b.setAttribute('aria-pressed', S.voice); b.classList.toggle('off', !S.voice); // 이름은 보이는 글자('음성 켬' · '음성 끔') 그대로: 따로 붙인 이름이 보이는 글자와 다르면 음성 명령으로 누를 수 없다
}
function updPlay() {
  if (!P || P.phase === 'done') return;
  if (!P.trial || P.phase !== 'prep') $('#resumeNote')?.remove();
  const h = cur(), ex = curX(), rt = P.phase === 'rate', n = P.r.steps.length;
  updVoice();
  $('#pProg').innerHTML = P.r.steps.map((_, i) => `<i class="${i < P.res.length ? 'd' : i === P.i ? 'c' : ''}"></i>`).join('');
  $('#pCount').textContent = `${P.i + 1}/${n}`;
  $('#pMain').hidden = rt; $('#pRate').hidden = !rt;
  if (rt) return renderRate();
  $('#pSub').innerHTML = `${lvTag(P.lv)}${GOALS[ex.goal]}${h.sets > 1 ? ` · ${P.set}/${h.sets}세트` : ''}${ex.sides ? `<span class="side" id="pSide">${sideName()}</span>` : ''}${newTag(isFresh())}${chTag(P.changed.has(h.id))}`;
  $('#pName').textContent = ex.name;
  if ($('#pPose').dataset.id !== h.id) { $('#pPose').innerHTML = poseFig(h.id, 'play', P.lv); figScan(); $('#pPose').dataset.id = h.id; const pw = $('#pPose .pwrap'); $('#pStage').style.setProperty('--ar', (pw && pw.style.getPropertyValue('--ar')) || '1.54'); $('#pCues').innerHTML = ex.cues.map(c => `<li${c === ex.cue ? ' class="lvc"' : ''}>${c}</li>`).join(''); $('#pWhy').textContent = ex.why; }
  $('#pView').hidden = !P.camMode;
  if (P.camMode) $('#pView').innerHTML = `${camGuide(h.id)}<span><b>${VIEWS[ex.view]}</b><small>${camText(h.id)}</small></span>`;
  setTxt($('#pPhase'), phaseTxt());
  const onBreak = P.phase === 'rest';
  $('#pTimer').classList.toggle('resting', onBreak);
  $('.rest-guide').hidden = onBreak === false;
  $('#pReps').hidden = onBreak;
  $('#ring').classList.toggle('prep', P.phase !== 'work');
  $('#pStage').classList.toggle('inwork', P.phase === 'work' || P.phase === 'rest'); // 폰 배치 안내는 준비 때만
  // 원형 버튼: 아이콘 + 아래 글자
  $('#pause').innerHTML = (P.paused ? '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>') + `<span class="lb">${P.paused ? '계속' : '일시정지'}</span>`;
  $('#pause').setAttribute('aria-label', P.paused ? '계속' : '일시정지');
  $('#next').innerHTML = (P.phase === 'work' ? '<svg viewBox="0 0 24 24"><path d="M9 16.2l-3.5-3.5L4 14.2l5 5 11-11-1.5-1.5z"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M4 5l8 7-8 7zM12 5l8 7-8 7z"/></svg>') + `<span class="lb">${P.phase === 'work' ? '완료' : '바로 시작'}</span>`;
  $('#next').setAttribute('aria-label', P.phase === 'work' ? '완료' : '바로 시작');
  if (!waiting()) $('#next').classList.remove('hl');
  if (P.cam) P.cam.setActive(P.phase === 'work' && !P.paused);
  updTimer(); updNext(); renderCam(); renderFb();
}
// 휴식 연장으로 들숨·날숨의 순서가 바뀌지 않도록 흘러간 시간으로 센다.
function restBreath(elapsed) {
  const at = elapsed % 7;
  return at < 3 ? '들이쉬기 ' + (3 - at) : '내쉬기 ' + (7 - at);
}
function extendRest() {
  if (!P || P.phase !== 'rest') return;
  P.left += 10; P.total += 10;
  void usage.record('workout_rest_extended');
  updTimer(); announce(`휴식 10초 추가 · ${P.left}초 남았어요`);
}
// 남은 시간 원. 카메라가 이끄는 반복 세트는 시간이 아니라 인정된 횟수/목표를 보여 주고(큰 숫자와 같은 값), 원은 남은 횟수만큼 남는다
function updTimer() {
  if (!P || !$('#ring')) return;
  if (P.phase === 'rest') setTxt($('#restBreath'), P.paused ? '숨 고르기' : P.left <= 3 ? '곧 시작' : restBreath(P.total - P.left));
  const n = P.phase === 'work' && P.gk === 'reps' ? repGoal() : 0, r = Math.min(n, P.cr);
  setTxt($('#pLeft'), n ? `${r}/${n}` : String(P.left));
  $('#ring').classList.toggle('rp', !!n);
  $('#ring').classList.toggle('long', !n && P.left >= 100);
  updBig();
  $('#ring .fg').style.strokeDashoffset = (RING * (1 - (n ? (n - r) / n : P.left / P.total))).toFixed(1);
}
// '다음 운동' 칸(운동 중)과 체감 화면의 다음 칸(v7.4): 분량은 루틴 시트와 같은 말로 적는다(SC.qtyMain: '5세트 · 한 세트 6회' · '좌우 3번 · 60초씩').
// 어느 쪽을 카메라에 보일지(옆모습 …)는 카메라로 시작한 운동에서만 앞에 붙인다
function updNext() {
  const el = $('#pNext'); if (!el || !P) return;
  const n = nextStep(), h = cur(), soon = P.hinted || P.phase === 'rest';
  el.classList.toggle('soon', soon);
  const preview = $('#pSoon');
  preview.textContent = n ? '다음 동작 · ' + SC.stripName(n.id, P.lv) : '마지막 동작';
  if (P.phase === 'rest') { el.innerHTML = `${poseFig(h.id, false, P.lv)}<div><small>다음 세트 ${P.set}/${h.sets}</small><b>${xName(h.id, P.lv)}</b><span>${SC.repText(h.id, P.lv, h.sec)}</span></div>`; figScan(); return; }
  el.innerHTML = n ? `${poseFig(n.id, false, P.lv)}<div><small>${soon ? '곧 시작 · 미리 준비하세요' : '다음 운동'}${P.fresh[n.id] ? ' · 새 동작' : ''}</small><b>${xName(n.id, P.lv)}</b><span>${P.camMode ? VIEWS[EX[n.id].view] + ' · ' : ''}${nbsp(SC.qtyMain(n, P.lv))}</span></div>` : `<div><small>마지막 운동</small><b>끝나면 오늘 결과가 나와요</b></div>`;
  figScan();
}
// 체감 버튼의 둘째 줄은 RATE의 글 그대로. 다만 이미 상한(한쪽 60초: SC.SEC_MAX.stretch)에 닿은 정적 스트레칭은 '쉬움'을 눌러도 더 길어지지 않으므로 '다음엔 조금 길게' 대신 그렇게 적는다(v7.4).
// 누른 것이 하는 일은 그대로다(쉬움으로 적히고 체감 배율은 오른다)
function renderRate() {
  const h = cur(), ex = curX(), r = P.cres || { form: null, reps: null }, n = nextStep();
  const top = SC.isStretch(h.id, P.lv) && h.sec >= SC.maxSec(h.id, P.lv);
  $('#pRate').innerHTML = `<h2>얼마나 힘들었나요?</h2><p>${ex.name}</p>
    ${r.form != null || r.reps || P.camMode ? `<div class="tiles">${P.camMode ? `<div><b>${Math.round(r.vt || 0)}<small>/${planSec(h)}초</small></b>카메라 인정</div>` : ''}<div><b>${r.form ?? '–'}${r.form != null ? '점' : ''}</b>자세 점수</div>${Coach.REPS.includes(h.id) ? `<div><b>${r.reps ?? 0}회</b>${P.camMode ? '인정된 반복' : '반복 (자동)'}</div>` : ''}</div>` : ''}
    <div class="rgrid">${RATE.map(x => `<button data-rate="${x.d}"${x.d === 0 ? ' class="def"' : ''}><b>${x.name}</b><span>${x.d === -1 && top ? `스트레칭은 ${SC.SEC_MAX.stretch}초까지` : x.label}</span></button>`).join('')}</div>
    <p class="rauto" id="rAuto">${P.rateHold ? '직접 골라 주세요 ' : `${P.rateLeft}초 뒤 자동으로 넘어가요 `}${P.rateHold ? '' : '<button class="lnk" id="rateHold">멈추기</button>'}</p>
    ${n ? `<div class="nextup soon" style="margin-top:16px">${poseFig(n.id, false, P.lv)}<div><small>다음 · ${P.i + 2}번째${P.fresh[n.id] ? ' · 새 동작' : ''}</small><b>${xName(n.id, P.lv)}</b><span>${P.camMode ? VIEWS[EX[n.id].view] + '으로 준비 · ' : ''}${nbsp(SC.qtyMain(n, P.lv))}</span></div></div>` : ''}`;
  figScan();
}

/* 카메라 코치 */
// 운동 전 10초 점검. 운동(P)과 추적기를 시작하지 않는다. 모델 준비가 끝나 첫 판정이 온 뒤부터 센다.
let stopCheck = null;
function cameraCheck(from) {
  if (P || document.hidden) return;
  if (from === 'camSheet' && $('#camSheetCheck')) routineTop = $('#sheetBody').scrollTop;
  const id = rec().steps[0].id, sheet = from === 'camSheet';
  openSheet(`<button class="close" data-close>닫기</button>
    <h2 class="check-title">카메라 10초 점검</h2>
    <div class="cgrow">${camGuide(id)}<p>첫 동작 · ${xName(id, S.level)}<br>${camText(id)}</p></div>
    <div class="cam mirror check-box" role="img" aria-label="내 모습과 인식된 관절"><video id="checkVideo" playsinline muted></video><canvas id="checkBones"></canvas></div>
    <div class="check-msg"><b id="checkClock">준비 중</b><span id="checkHint" role="status">카메라와 자세 인식을 준비하고 있어요</span></div>
    <p class="note">영상은 저장하지 않아요. 운동 시간과 기록에는 포함되지 않아요.</p>
    <div class="go2"><button class="btn ghost" id="checkAgain" data-cam-check="${from}" hidden>다시 점검</button><button class="btn" data-check-back="${from}">${sheet ? '루틴으로' : '홈으로'}</button></div>`);
  const video = $('#checkVideo'), canvas = $('#checkBones'), clock = $('#checkClock'), msg = $('#checkHint');
  const again = $('#checkAgain');
  const unavailable = '자세 인식을 시작하지 못했어요. 카메라 없이도 운동할 수 있어요';
  const stalled = '영상이 멈췄어요. 다시 점검해 주세요';
  let camera, deadline = 0, lastFrame = 0, hint = '', steadyAt = 0;
  function end(reason, interrupted = false) {
    if (stopCheck !== end) return;
    stopCheck = null;
    clearInterval(timer);
    if (camera) camera.stop();
    canvas.width = 0;
    video.parentElement.hidden = true;
    clock.textContent = '점검 종료';
    setTxt(msg, reason || (hint ? '구도를 조정해 보세요. ' + Coach.HINT[hint] : '전신이 잘 보여요. 이대로 준비해 주세요'));
    again.hidden = false;
    if (interrupted) void usage.record('camera_check_interrupted');
    else if (reason) void usage.record('camera_check_failed');
    else void usage.record('camera_check_completed');
  }
  const limit = performance.now() + 30000; // 권한을 기다리거나 첫 판정이 오지 않을 때도 무한히 켜 두지 않는다
  // 타이머보다 늦게 도착한 프레임의 콜백이 먼저 실행될 수 있다.
  // 마지막 수신 시각을 갱신하기 전에 두 경로에 같은 종료 기준을 적용한다.
  function finished(now) {
    if (stopCheck !== end) return true;
    if (!deadline && now >= limit) end(unavailable);
    else if (deadline && now - lastFrame > 3000) end(stalled);
    else if (deadline && now >= deadline) end();
    return stopCheck !== end;
  }
  function tick() {
    const now = performance.now();
    if (finished(now) || !deadline) return;
    setTxt(clock, Math.ceil((deadline - now) / 1000) + '초');
  }
  stopCheck = end;
  const timer = setInterval(tick, 200);
  camera = Coach.open({
    video, canvas, preview: true,
    onState: st => {
      if (st === 'denied') end('설정에서 카메라를 허용해 주세요. 카메라 없이도 운동할 수 있어요');
      if (st === 'error' || st === 'stalled') end(st === 'error' ? unavailable : stalled);
    },
    onFrame: fb => {
      const now = performance.now();
      if (finished(now)) return;
      lastFrame = now;
      // 한 장만 우연히 잡힌 경우에는 전신이 보인다고 알리지 않는다.
      if (fb.hint) steadyAt = 0;
      else if (!steadyAt) steadyAt = lastFrame;
      hint = fb.hint || (lastFrame - steadyAt < 400 ? 'body' : '');
      setTxt(msg, Coach.HINT[hint] || '전신이 잘 보여요');
      if (!deadline) {
        deadline = lastFrame + 10000;
        void usage.record('camera_check_started');
        tick();
      }
    }
  });
}
function interruptCheck() { if (stopCheck) stopCheck('점검을 멈추고 카메라를 껐어요', true); }
window.addEventListener('pagehide', interruptCheck);
window.addEventListener('hashchange', interruptCheck);
document.addEventListener('visibilitychange', () => { if (document.hidden) interruptCheck(); });

// 카메라 상태(P.camState): off 꺼짐 / loading 준비 중 / on 인식 중 / denied 권한 없음 / error 시작 실패 / stalled 켜졌는데 영상이 멈춤
// 인정은 'on'일 때만 쌓인다. 그 밖에는 인정만 멈추고 운동은 그대로 간다
let camNoteT = 0, shownAt = 0; // shownAt 화면이 가려졌다 다시 보인 때 (그 직후에는 영상이 아직 돌아오지 않았을 수 있다)
// 몇 초만 띄우는 알림: 내 모습과 그림은 가리지 않고 카메라 버튼 줄 위에 얹는다(카메라 없이 시작한 운동에서는 그림 아래 글 줄 위: style.css). 계속 띄워 두면 그 줄을 가린다
function camNote(msg, ms = 6000) {
  if (!P) return;
  const fb = P.fb = { msg, errs: ['x'], ok: false, note: true };
  clearTimeout(camNoteT); camNoteT = setTimeout(() => { if (P && P.fb === fb) { P.fb = null; renderFb(); } }, ms);
  renderFb();
}
// 연습 영상, 준비·휴식·일시정지, 아직 버티는 자세에 들어가는 첫머리는 제외한다.
function watchFaults(fb) {
  if (!P.faults || P.phase !== 'work') return;
  const entering = P.gk === 'time' && P.cs === 0 && P.stall < SC.GATE.FIRST.time;
  P.faults.feed(P.camFile || P.paused || entering ? null : fb, performance.now());
}
function camStart(file) {
  if (!P || !P.camMode) return; // 카메라 없이 시작한 운동은 중간에 켤 수 없다
  camStop();
  P.camFile = !!file;
  let me = null; // 꺼진 카메라의 늦은 콜백은 무시
  me = P.cam = Coach.open({
    video: $('#cv'), canvas: $('#cc'), file,
    onState: st => { if (!P || P.cam !== me) return; const was = P.camState; P.camState = st; P.frameAt = Date.now(); if (st === 'on') { if (was === 'stalled') { P.fb = null; resetSeen(); } updPlay(); } else camDown(st, was); },
    onFrame: (fb, v) => { if (!P || P.cam !== me) return; P.fb = fb; P.frameAt = P.fbAt = Date.now(); watchFaults(fb); camZoom(fb, v); renderFb(); }
  });
  resetSeen(); P.ready = false; P.waitSec = 0; P.fbAt = 0; zoomOff();
  camSet(P.phase === 'work' && !P.paused);
  P.camState = 'loading'; renderCam();
}
// 카메라가 안 되거나(denied · error) 멈췄다(stalled): 한 번 알리고 인정만 멈춘다. 멈춘 카메라는 스스로 한 번 다시 연결해 본다
function camDown(st, was) {
  renderCam();
  // 말로도 알린다 (2~3m 떨어져 보지 않고 따라 하는 중일 수 있다: 모르면 결과 화면에서야 인정이 0인 것을 본다). 켜지 못한 것은 읽고 있는 운동 소개가 끝난 뒤에 말한다(끊지 않는다)
  const cant = () => Voice.say(SC.spoken('카메라를 쓸 수 없어요. 시간대로 할게요'), 1, 15000);
  if (st === 'denied') { camNote('카메라를 쓸 수 없어요 · 설정에서 카메라를 허용해 주세요'); cant(); }
  else if (st === 'error') { camNote('자세 인식을 시작하지 못했어요 · 운동은 그대로 이어져요'); if (was === 'on') say('카메라가 꺼졌어요. 시간대로 이어 가요'); else cant(); }
  else if (st === 'stalled') {
    beep(294, 0.18);
    const again = !P.camFile && (P.camRetry || 0) < 2 && !document.hidden; // 운동 하나에 두 번까지
    camNote(again ? '카메라가 멈췄어요 · 다시 연결하는 중' : "카메라가 멈췄어요 · '카메라 다시 켜기'를 눌러 주세요");
    if (!(P.camRetry || 0)) say('카메라가 멈췄어요. 시간대로 이어 가요'); // 말은 운동 하나에 한 번: 다시 연결해도 영상이 안 오면 몇 초마다 또 멈춘 것으로 보는데, 그때마다 세는 말을 덮지 않게 (소리와 알림은 그때마다)
    if (again) { P.camRetry = (P.camRetry || 0) + 1; const me = P.cam; setTimeout(() => { if (P && P.cam === me && P.camState === 'stalled') camStart(); }, 800); }
  }
}
function camStop() {
  if (P && P.cam) {
    if (P.phase !== 'done') { const r = P.cam.result(), c = P.carry; P.carry = { vt: c.vt + liveVt(r.vt), reps: c.reps + (r.reps || 0), rej: c.rej + (r.rej || 0) }; } // 껐다 켜도 이번 운동의 인정 시간·반복은 이어 간다
    P.cam.stop(); P.cam = null; P.camState = 'off'; P.fb = null; P.ready = false; resetSeen(); zoomOff();
  }
  $('#play').classList.remove('rec-good', 'rec-warn', 'rec-bad', 'rec-none');
}
/* 내 모습 확대(v7.1): 카메라는 프레임마다 보이는 관절의 상자를 준다(Coach.open의 onFrame 둘째 값). 그 상자를 차분히 따라가며(SC.zoomTrack) 몸이 칸을 채우게
 * 영상과 뼈대 캔버스에 같은 transform 하나를 준다(SC.zoomWin · zoomCss). 0.1초에 한 번만 고치고, 칸의 크기는 바뀔 때만 잰다(camWatch) → 프레임마다 배치를 다시 셈하지 않는다.
 * 몸이 안 보이면(인식 표시가 '몸이 안 보여요'일 때와 같은 기준) 1초 뒤 영상 전체로 돌아간다: 어디로 들어와야 하는지 보이게. 판정과 진행에는 쓰지 않는다 */
let camSize = null, camPw = 0, camRO = null; // 내 모습 칸의 크기 · 운동 화면의 폭(테두리 안쪽)
function camWatch() {
  camSize = null; if (camRO) camRO.disconnect(); camRO = null;
  if (!window.ResizeObserver) return; // 없으면 renderCam이 그때그때 잰다
  camRO = new ResizeObserver(es => { const r = es[es.length - 1].contentRect; camSize = [r.width, r.height]; camPw = Math.min(innerWidth, 600) - 40; zoomApply(true); });
  camRO.observe($('#camBox'));
}
function camZoom(fb, v) {
  const now = performance.now();
  if (!v || (P.zAt && now - P.zAt < SC.ZOOM.TICK && now >= P.zAt)) return;
  const x = curX(), body = fb.view === 'none' || fb.sig === 0 ? null : v.box;
  P.zAt = now; P.zv = [v.w, v.h];
  P.z = SC.zoomTrack(P.z, body, now, SC.zoomHold(P.phase === 'work' && !P.paused, x.tp ? x.tp.reduce((a, b) => a + b, 0) : 0));
  zoomApply();
}
// snap = 칸의 크기가 바뀌어 다시 맞추는 것: 그때와 처음 맞출 때는 미끄러지지 않고 바로 (style.css의 .cam.snap)
function zoomApply(snap) {
  const box = $('#camBox'); if (!box || !P) return;
  const sz = camSize, vv = P.zv, els = [$('#cv'), $('#cc')];
  if (!sz || !vv || !(sz[0] > 0 && sz[1] > 0 && vv[0] > 0 && vv[1] > 0)) { if (P.zCss) { P.zCss = ''; for (const e of els) e.style.transform = e.style.transformOrigin = ''; if (P.cam && P.cam.setZoom) P.cam.setZoom(1); } return; }
  const c = SC.zoomCss(SC.zoomWin(P.z && P.z.e, vv[0], vv[1], sz[0], sz[1]), vv[0], vv[1], sz[0], sz[1], !P.camFile);
  if (P.zCss === c.css) return;
  box.classList.toggle('snap', !!snap || !P.zCss); P.zCss = c.css;
  for (const e of els) { e.style.transformOrigin = '0 0'; e.style.transform = c.css; }
  // 뼈대의 선 굵기: 지금까지의 카메라 화면(운동 화면 폭의 4:3 칸에 영상 전체)에 그리던 굵기 그대로 보이게, 그때보다 몇 배로 커 보이는지를 알려 준다
  const pw = camPw > 0 ? camPw : sz[0];
  if (P.cam && P.cam.setZoom) P.cam.setZoom(c.k * Math.min(sz[0] / vv[0], sz[1] / vv[1]) / Math.min(pw / vv[0], pw * 0.75 / vv[1]));
}
function zoomOff() { if (!P) return; P.z = null; P.zv = null; P.zAt = 0; zoomApply(); }
function renderCam() {
  if (!P || !$('#camBox')) return;
  gateSync();
  // 카메라가 켜져 있으면 내 모습은 늘 화면에 있다(v7.1). 새 동작을 익히는 동안(lrn)에는 큰 그림 아래에 함께, 그 밖(show)에는 내 모습이 크게 · 그림은 작은 칸으로
  const st = P.camState, on = st === 'on' || st === 'loading', lrn = on && learning(), show = on && !lrn;
  $('#camBox').hidden = !on;
  $('#camBox').classList.toggle('mirror', !P.camFile);
  $('#pPose').classList.toggle('inset', show);
  $('#pStage').classList.toggle('camon', on);
  $('#pStage').classList.toggle('lrn', lrn);
  $('#pStage').parentElement.classList.toggle('oncam', show); // 화면 둘레의 인식 표시 테두리가 뜨는 동안
  $('#pStage').parentElement.classList.toggle('lcam', lrn);
  if (!camRO) { const b = $('#camBox'); camSize = on ? [b.clientWidth, b.clientHeight] : null; camPw = Math.min(innerWidth, 600) - 40; zoomApply(true); }
  if (!P.camMode) return renderFb(); // 카메라 없이 시작: 카메라 버튼 자체가 없다
  $('#camBtn').textContent = on ? '카메라 끄기' : '카메라 다시 켜기';
  if (!on) { $('#play').classList.remove('rec-good', 'rec-warn', 'rec-bad', 'rec-none'); $('#pSig').hidden = true; bigShow(false); P.seen = false; if (P.autoPaused) { P.paused = false; P.autoPaused = false; } if (P.fb && !P.fb.note) P.fb = null; }
  $('#camFileLbl').hidden = !(st === 'denied' || st === 'error'); // 카메라가 안 될 때만 영상 파일 대안 (연습용: 인정되지 않는다)
  if (st === 'loading') P.fb = { msg: '자세 인식 준비 중 (처음 한 번은 몇 초 걸려요)' + (S.voice ? '' : ' · 멀리서 할 땐 음성 안내를 켜면 반복 수를 불러 줘요'), errs: [], ok: true, wait: true };
  renderFb();
}
function renderFb() {
  const el = $('#pFb'); if (!el || !P) return;
  const fb = P.fb, id = cur().id, reps = SC.repText(id, P.lv, cur().sec); // 그 난이도의 반복·템포 안내
  // 타이머 아래 한 줄: 카메라 모드면 이번 운동의 인정 시간을 맨 앞에 (카메라가 꺼져 있으면 '인정 멈춤')
  // (영상 파일 분석은 연습용이라 '인정 안 됨', 카메라가 안 되거나 멈췄으면 '인정 멈춤 · 코인만 안 쌓여요')
  const live = (P.camState === 'on' || P.camState === 'loading') && !P.camFile;
  const vt = P.camMode ? `<em class="vsec${P.camState === 'on' && !P.camFile ? '' : ' off'}">${live ? `인정 ${Math.floor(credNow())}초` : P.camFile && P.camState !== 'off' ? '영상 연습 · 인정 안 됨' : P.camState === 'off' ? '인정 멈춤' : '인정 멈춤 · 코인만 안 쌓여요'}</em>` : '';
  // 카메라가 켜져 있을 때(타이머가 옆으로 놓임)만 인정·점수를 윗줄로 나눈다. 꺼져 있으면 예전처럼 한 줄로 이어 버튼 줄이 밀리지 않게
  const line = a => { const top = [vt, ...a].filter(Boolean).join(' · '), h = top ? top + (vt && camGate() ? '<br>' : ' · ') + reps : reps; if (P.repsHtml !== h) { P.repsHtml = h; $('#pReps').innerHTML = h; } };
  if (!fb || (learning() && !fb.note)) { el.hidden = true; if (fb) recSignal(fb, id); return line([]); } // 새 동작을 익히는 동안에는 카메라 안내를 띄우지 않는다 (인식 표시도 내린다)
  el.hidden = false;
  // 인정 안 된 반복: 이유를 2.5초 동안 보여 준다
  const rej = P.phase === 'work' && P.rejAt && Date.now() - P.rejAt < 2500;
  // 준비 단계에서 시작 자세가 아니면 그걸 먼저 알려 준다 / 운동 중 인정이 멈추면(자세가 풀림·동작을 안 함) 무엇을 할지 알려 준다
  const gate = P.phase === 'prep' || P.phase === 'switch', pose = gate && fb.ok && fb.start === false, lost = isLost(fb);
  // 기다림이 길어질 때의 안내(P.hint)는 몇 초 동안 그대로 둔다 (매 프레임 들어오는 문구에 덮이지 않게)
  // 카메라가 이끄는 세트가 서 있는 동안(stuck)에는 지금 할 일(코치의 문구)을 크게 보여 준다. 오래 서 있을 때의 '완료를 누르거나 카메라를 꺼요'도 몇 초 그대로 둔다
  const stuck = isStuck();
  const hint = P.hint && Date.now() < P.hint.until && (waiting() || stuck) ? P.hint.msg : '';
  // 반대쪽 준비: 카메라는 좌우를 가리지 못해 앞쪽 자세 그대로도 맞아 보이므로, '좋아요' 대신 바꾸라고 알려 준다
  const sw = P.phase === 'switch' && !fb.wait && fb.ok && !pose && !fb.errs.length;
  // 대기 중 '무엇을 고칠지'와 운동 중 '인정 안 된 이유'는 2~3m 떨어져서도 읽히게 크게 (big)
  el.className = 'fb ' + (fb.wait ? 'wait' : rej ? 'bad rej big' : hint || sw || !fb.ok || pose || lost || (fb.hint && !fb.errs.length) ? 'view' : fb.errs.length ? 'bad' : 'good') + (stuck && !rej && !fb.wait ? ' big stk' : !hint && pose && !P.ready ? ' big' : '');
  setTxt(el, hint || (rej ? '인정 안 됨 · ' + P.rejMsg : pose ? fb.fix || fb.msg : sw ? `반대쪽으로 바꿔요 · ${sideName()}` : resting(fb) ? `${SC.CUE.FIN} · 잠깐 쉬어요` : fb.msg));
  if (fb.note) { $('#pSig').hidden = true; updBig(); return line([]); } // 카메라 알림(권한 없음·멈춤): 알림만 띄우고 인식 표시는 끈다
  recSignal(fb, id);
  line([fb.score != null ? `자세 ${fb.score}점` : '', !P.camMode && Coach.REPS.includes(id) && fb.reps != null ? `${fb.reps}회` : '']);
  const key = fb.ok ? (fb.errs[0] || (lost ? 'lost:' + (fb.idle || '') : '') || fb.hint || '') : 'view:' + fb.view;
  // 카메라가 이끄는 버티기 세트의 첫머리(아직 1초도 인정되지 않았고 3초가 안 됨)에는 말하지 않는다: 자세로 들어가는 중일 수 있다. 3초째에도 서 있으면 그때의 알림(gatedTick)이 말한다
  const entering = P.gk === 'time' && P.cs === 0 && P.stall < SC.GATE.FIRST.time;
  // 카메라가 이끄는 세트에서 '동작을 시작해요'(움직임이 안 보임)는 뜨는 순간에는 말하지 않는다: 바르게 움직이는 사람도 관절이 일렁이는 화면에서는 인정이 1~2초 끊겼다 이어질 수 있고,
  // 방향이나 자세를 막 고친 사람은 이제 움직이려는 참이다. 2~3초째에도 서 있으면 그때의 알림(gatedTick)이 낮은 소리와 함께 말한다. 화면의 한 줄은 바로 뜬다
  const brief = !!P.gk && lost && fb.idle === 'move';
  if (P.phase === 'work' && key && key !== P.lastErr && !entering && !brief && !hushed() && Date.now() - P.lastSay > 4500) { P.lastSay = Date.now(); say(fb.msg); }
  P.lastErr = key;
}

// 직접 멈춰 둔 동안(일시정지 · 단계별 보기)이거나 체감을 고르는 화면인가: 이 동안에는 카메라 안내도 말하지 않는다(소리와 화면의 글은 그대로). 화면 밖이라 저절로 멈춘 동안은 돌아오라는 안내를 계속 말한다
const hushed = () => !!P && (P.phase === 'rate' || (P.paused && !P.autoPaused));
// 멀리서도 보이는 인식 표시: 화면 테두리 색 + 신호 막대 + 큰 숫자, 그리고 소리
const SIG_TXT = { none: '몸이 안 보여요', warn: '위치 조정', bad: '자세 교정', good: '인식 중' };
const HINT_TXT = { body: '전신이 보이게', far: '더 가까이', near: '조금 뒤로' };
const IDLE_TXT = { pose: '자세 잡기', move: '동작 시작', deep: '끝까지', back: '돌아오기' }; // 반복 운동인데 그 운동을 하고 있지 않을 때 (Coach의 idle)
function recSignal(fb, id) {
  const on = P.camState === 'on' && !fb.wait && !learning(), pl = $('#play'); // 새 동작을 익히는 동안에는 인식을 보지 않는다(소리·음성도 없다): 설명을 듣는 시간
  pl.classList.remove('rec-good', 'rec-warn', 'rec-bad', 'rec-none');
  $('#pSig').hidden = !on;
  if (!on) return updBig();
  const sig = fb.sig ?? (fb.view === 'none' ? 0 : 2);
  const gate = P.phase === 'prep' || P.phase === 'switch';
  const pose = gate && fb.ok && fb.start === false; // 방향은 맞는데 시작 자세가 아님
  const lost = isLost(fb);                          // 인정이 멈춤: 초록 테두리·'인식 중' 대신 무엇을 할지 보여 준다
  const gk = SC.gateKind(gateIn()); // 카메라가 이 세트를 이끄는가 (이 프레임 기준)
  const st = sig === 0 || fb.view === 'none' ? 'none' : !fb.ok || pose || lost || fb.hint ? 'warn' : fb.errs.length ? 'bad' : 'good';
  pl.classList.add('rec-' + st);
  const txt = st === 'warn' ? (!fb.ok ? `${VIEWS[EX[id].view]}으로 돌아서기` : pose ? '시작 자세 잡기' : lost ? IDLE_TXT[fb.idle] || '자세 잡기' : HINT_TXT[fb.hint]) : SIG_TXT[st];
  const html = `<i class="bars">${[1, 2, 3].map(k => `<em class="${sig >= k ? 'f' : ''}"></em>`).join('')}</i>${txt}`;
  if (P.sigHtml !== st + html) { P.sigHtml = st + html; $('#pSig').className = 'sig ' + st; $('#pSig').innerHTML = html; } // 매 프레임 다시 그리지 않음
  // 소리: 인식됨(높은 두 번) / 화면 밖(낮게 한 번, 1.5초 넘게 안 보일 때) / 반복 1회마다 짧게
  const seen = sig >= 2 && fb.view !== 'none', now = Date.now();
  if (seen) {
    P.lostAt = 0;
    if (!P.seen) { P.seen = true; beep(1320, 0.07); setTimeout(() => beep(1760, 0.07), 120); if (!hushed() && !Voice.guiding() && (!P.saidSeen || now - P.saidSeen > 15000)) { P.saidSeen = now; say('인식됐어요'); } } // 안내(운동 소개)를 말하는 중이면 소리만: 소개를 끊지 않는다
  } else {
    P.lostAt = P.lostAt || now;
    if (P.seen && now - P.lostAt > 1500) { P.seen = false; beep(330, 0.25); if (!hushed() && !(P.phase !== 'work' && Voice.guiding())) say('몸이 화면 밖이에요'); } // 준비 · 휴식 중에 안내(운동 소개)를 읽고 있으면 소리만: 자리를 옮기는 사이 소개가 끊기지 않게
  }
  // 인식 시작: 맞는 방향으로 1초 넘게 보이면 3초 카운트다운 후 시작.
  // 준비·반대쪽 준비 단계에서는 그 운동의 시작 자세까지 맞아야 한다 (판정할 수 없는 운동은 start = null 이라 방향만 봄)
  const good = seen && fb.ok && !(gate && fb.start === false);
  if (good) P.okSince = P.okSince || now; else P.okSince = 0;
  if (gate && !P.paused) {
    // 안내(운동 소개 · 고칠 것)를 말하는 중이면 그 말이 끝난 뒤에 시작한다: '삼, 이, 일'이 안내에 묻히지 않게 (SC.CUE.INTRO초까지만 기다린다)
    if (!P.ready && P.okSince && now - P.okSince >= 1000 && !(Voice.guiding() && now - P.okSince < 1000 + SC.CUE.INTRO * 1000)) {
      // 반대쪽 준비는 앞쪽 자세 그대로 인식되므로 자세를 바꿀 시간까지 5초(1 + 4)를 지킨다. 한 번 풀렸다 다시 잡힌 뒤에는 3초
      const n = P.phase === 'switch' && !P.recount ? 4 : 3;
      // 여기서부터 '삼, 이, 일, 시작'. 1초 눈금을 지금으로 맞춰 꼭 1초씩 가게 한다. 3초 남은 지금이 '삼'이다(4초면 다음 눈금이 '삼').
      // 세는 말이라 안내를 끊지 않는다: '인식됐어요'가 막 끝나려는 참이면 0.6초까지 기다렸다 말하고, 운동 소개가 읽히는 중이면 말하지 않는다
      if (Voice.guiding()) Voice.free(); // 안내를 기다릴 만큼 기다리고 시작하는 것이면: 끝 신호를 주지 않는 기기에서도 '삼, 이, 일'이 들리게
      P.ready = true; P.badSince = 0; P.left = Math.min(P.left, n); P.total = n; beep(990, 0.12); retick(); if (P.left === 3) Voice.count(SC.cueTick(P.phase, 3), 0, 600); updPlay();
    } else if (P.ready) {
      // 카운트다운 중에 몸이 사라지거나 시작 자세·방향이 0.7초 넘게 풀리면 다시 대기 (자세가 틀린 채로 시작하지 않는다). 마지막 1초에는 그대로 시작
      const bad = seen && (!fb.ok || fb.start === false);
      P.badSince = bad ? P.badSince || now : 0;
      if (!P.seen || (bad && now - P.badSince >= 700 && P.left > 1)) {
        P.ready = false; P.recount = true; P.okSince = 0; P.badSince = 0; P.left = P.total = P.phase === 'switch' ? T.SWITCH : T.PREP;
        if (P.seen) { beep(330, 0.15); P.lastSay = now; say(fb.fix || fb.msg); }
        updPlay();
      }
    } else { // 시작 자세가 아니면 무엇을 할지 말해 준다. 운동 소개를 읽는 중이면 끊지 않고 그 뒤에 (끝낸 운동의 자세 그대로 다음 운동의 준비가 시작되면, 소개가 첫마디에 끊겼다)
      setTxt($('#pPhase'), waitText());
      if (!Voice.guiding()) { if (pose && !P.posed && now - P.lastSay > 6000) { P.lastSay = now; say(fb.fix || fb.msg); } P.posed = pose; }
    }
  }
  // 운동 중 5초 넘게 안 보이면 자동 일시정지, 다시 1초 보이면 이어서
  if (P.phase === 'work') {
    if (seen && !P.paused) P.seenInWork = true; // 한 번도 인식되지 않은 채 '바로 시작'했다면 자동 일시정지하지 않음
    if (!P.paused && P.seenInWork && !seen && P.lostAt && now - P.lostAt > 5000) {
      P.paused = true; P.autoPaused = true;
      if (!gk) P.left = Math.min(P.total, P.left + Math.round((now - P.lostAt) / 1000)); // 화면 밖에 있던 시간은 돌려줌 (카메라가 이끄는 세트는 그동안 시간이 가지 않았으니 돌려줄 것이 없다)
      unstall(); if (P.cue) P.cue.heard = null; say('화면 밖이라 잠시 멈췄어요'); updPlay(); // 이어 갈 때는 구간 이름부터 다시 들려준다
    }
    else if (P.autoPaused && P.okSince && now - P.okSince >= 1000) { P.paused = false; P.autoPaused = false; beep(990, 0.12); P.lastSay = now; say('이어서 할게요'); updPlay(); resync(); } // lastSay: 같은 프레임의 '좋아요! 그대로'가 이 말을 밀어내지 않게
  }
  // 인정이 멈춘 채로 있으면 낮은 소리로 한 번 알려 준다 (누워 있어 화면이 안 보여도 알 수 있게).
  // 버티기는 세트 첫머리에 자세를 잡는 시간이 있으므로 3초, 반복 운동은 추적기가 이미 기다렸다 알려 준 것이므로 1초 뒤에
  // 카메라가 이끄는 세트에서는 이 소리를 1초 눈금의 '서 있다' 알림(gatedTick)이 맡는다
  if (!lost || gk) P.lostSince = 0;
  else if (!P.lostSince) P.lostSince = now;
  else if (P.lostSince > 0 && now - P.lostSince >= (fb.idle ? 1000 : 3000)) { P.lostSince = -1; if (now - (P.lostBeep || 0) > 6000) { P.lostBeep = now; beep(294, 0.18); } }
  // 반복: 인정되면 짧고 높은 소리 + (음성) 이번 세트 몇 번째인지, 인정 안 되면 낮은 소리 + 이유 한 줄
  const tot = camTot();
  if (P.phase === 'work' && Coach.REPS.includes(id) && tot.reps > P.lastReps) {
    if (gk === 'reps') { P.gk = gk; P.cr += tot.reps - P.lastReps; updTimer(); } // 카메라가 이끄는 세트에서 인정된 반복: 목표에 닿으면 다음 1초 눈금에 세트가 끝난다(gatedTick)
    beep(1046, 0.06); if (gk === 'reps') cueRep(P.cr); // 부르는 수는 카메라가 인정한 횟수 그대로 (카메라가 이끌지 않으면 시간표가 차례를 부른다)
  }
  if (P.phase === 'work' && tot.rej > P.lastRej) {
    beep(196, 0.22); buzz(80); P.rejAt = now; P.rejMsg = fb.why || '';
    if (now - P.lastSay > 2500) { P.lastSay = now; say(P.rejMsg.split(' · ')[0]); }
    const b = $('#pBig'); if (b) { b.classList.remove('rej'); void b.offsetWidth; b.classList.add('rej'); clearTimeout(P.rejT); P.rejT = setTimeout(() => b.classList.remove('rej'), 700); }
  }
  P.lastReps = tot.reps; P.lastRej = tot.rej;
  updBig();
}
// 카메라가 켜져 있는 동안의 큰 숫자(반복 수 또는 남은 초): 2~3m 떨어져서도 읽히게. 내 모습을 가리지 않게 남은 시간 줄에 둔다(원의 자리)
// 큰 숫자가 떠 있는 동안에는 같은 값을 보여 주는 원을 접는다(.timer.bigon): 숫자를 내리면 원이 돌아온다
function bigShow(on) { const el = $('#pBig'), t = $('#pTimer'); if (el.hidden === on) el.hidden = !on; if (t.classList.contains('bigon') !== on) t.classList.toggle('bigon', on); }
function updBig() {
  const el = $('#pBig'); if (!el || !P) return;
  const on = P.camState === 'on' && P.phase !== 'rate' && !learning();
  bigShow(on); if (!on) return;
  // 운동 중에는 '인정된 것'을 크게: 반복 운동은 이번 세트의 인정된 반복 수(보통·하드는 목표와 함께), 그 밖에는 자세가 맞은 시간(초)
  const id = cur().id, fb = P.fb, work = P.phase === 'work' && fb && !fb.wait, tot = camTot();
  const sw = P.phase === 'switch' ? `<em>반대쪽 · ${sideName()}</em>` : ''; // 반대쪽 준비는 어느 쪽인지 숫자 위에 (아래 작은 글씨 자리 대신)
  let html, cls = '';
  // 대기: 20초가 넘으면 이 칸이 '바로 시작' 버튼이 된다 (아래 버튼 줄까지 가지 않아도 되게)
  if (waiting()) html = sw + ((P.waitSec || 0) >= 20 ? '<button class="bgo" id="bigGo">바로 시작</button>' : `<b class="wait">대기</b>${sw ? '' : introHeld() ? '<small>곧 시작</small>' : needPose() ? '' : '<small>인식되면 시작</small>'}`); // 반대쪽 준비에는 아래 작은 글을 두지 않는다(위에 '반대쪽 · 왼쪽'이 있다): 둘 다 넣으면 칸이 높아져 내 모습이 줄어든다
  // 큰 숫자 = 인정된 것, 단위(회·초)는 숫자 옆에, 아래 줄에 '인정 · 남은 N초' (멀리서 두 숫자를 헷갈리지 않게 20px). 영상 파일 연습은 인정이 없으므로 남은 시간만
  else if (work && P.camFile) html = `<b>${P.left}<u>초</u></b><small>영상 연습 · 인정 안 됨</small>`;
  // 카메라가 이끄는 세트(v7.1): 반복은 인정된 횟수/목표와 남은 횟수(시간은 세트를 끝내지 않는다), 시간 운동은 인정된 초와 남은 초(둘을 더하면 세트 시간)
  else if (work && P.gk === 'reps') { const n = repGoal(), r = Math.min(n, P.cr); html = `<b>${r}<i>/${n}</i><u>회</u></b><small>인정 · 남은 ${n - r}회</small>`; cls = fb.good === false || !fb.ok ? 'no' : ''; }
  else if (work && Coach.REPS.includes(id)) { const n = P.lv === 'easy' ? 0 : SC.repsIn(id, P.lv, cur().sec); html = `<b>${Math.max(0, tot.reps - P.seg.reps)}${n ? `<i>/${n}</i>` : ''}<u>회</u></b><small>인정 · 남은 ${P.left}초</small>`; cls = fb.good === false ? 'no' : ''; }
  else if (work) { html = `<b>${P.cs}<u>초</u></b><small>인정 · 남은 ${P.left}초</small>`; cls = fb.good || resting(fb) ? 'ok' : 'no'; }
  else html = `${sw}<b>${P.left}</b>${sw ? '' : `<small>${P.phase === 'work' ? '초' : '초 후 시작'}</small>`}`;
  if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; }
  if (el.dataset.c !== cls) { el.dataset.c = cls; el.classList.toggle('ok', cls === 'ok'); el.classList.toggle('no', cls === 'no'); }
}

/* 결과 */
// 홈으로 버튼 바로 위에서 백업 시기와 파일 보관 방법을 안내한다.
//   백업한 지 30일이 지났거나 그 뒤로 운동을 20번 했을 때(한 번도 안 했으면 운동 20번째부터): '백업한 지 N일 · 내보내기'. 줄 전체가 버튼이고 누르면 바로 내보낸다(SC.backupDue · exportBackup)
const resultNote = () => { const b = SC.backupDue(S, Date.now(), didWork); return b ? `<button class="bkn" id="bkNow">${SC.backupText(b)} · <u>내보내기</u><br><small>${backupPrivacy}</small></button>` : ''; };
// 결과의 한 문장에 적을 동작(v7.2 검토): 배율이 바뀐 동작 가운데 다음에 열릴 루틴에서 한 세트가 실제로 달라지는 것만(SC.seenChanges). 한 번만 셈해 둔다(P.result.seen)
//   견주는 것은 방금 한 루틴(P.r)과, 이 운동을 기록에 넣은 지금 상태로 같은 시간을 골랐을 때 오늘부터 이레 뒤까지 추천될 루틴들(SC.nextRoutines)이다.
//   난이도와 동작 구성은 운동을 시작할 때의 것으로 견준다
function seenAdj() {
  const R = P.result;
  if (R.seen) return R.seen;
  R.seen = [];
  if (R.changes.length) try {
    const before = { ...S.prog }; for (const [id, a] of R.changes) before[id] = a;
    R.seen = SC.seenChanges(P.r, SC.nextRoutines({ ...S, demo: false, level: P.lv, mode: P.r.mode }, P.r.min, R.e.date), before, S.prog);
  } catch (err) {}
  return R.seen;
}
function lateRateCard({ e, unanswered }) {
  if (!unanswered.length) return '';
  return `<details class="resd late-rate"><summary>체감 난이도 남기기 · 선택</summary>
    <p class="dim">자동으로 넘어간 동작이에요. 고르면 바로 저장돼요. 비워 두면 적당으로 봐요.</p>
    ${unanswered.map(i => {
      const h = e.holes[i], label = `${i + 1}. ${xName(h.id, e.lv)}`;
      return `<div class="late-row" role="group" aria-label="${label}"><b>${label}</b>
        ${RATE.filter(x => x.d < 2).map(x => `<button data-late="${i}" data-value="${x.d}" aria-pressed="${!h.pending && h.d === x.d}">${x.name}</button>`).join('')}</div>`;
    }).join('')}
    <p class="dim" role="status" id="lateStatus"></p></details>`;
}
function rateAfter(t) {
  if (!P || P.phase !== 'done') return;
  const r = P.result, status = $('#lateStatus');
  // 다른 탭에서 더 최근 운동을 끝냈거나 기록을 교체했다면 이 화면의 예전 배율로 덮지 않는다.
  pullExt();
  const e = S.history[S.history.length - 1];
  if (!e || e.t !== r.e.t || e !== r.e && (JSON.stringify(e.holes) !== JSON.stringify(r.e.holes) ||
      JSON.stringify(progChanges(e, r.before)) !== JSON.stringify(r.changes))) {
    status.textContent = '다른 화면에서 기록이 바뀌어 체감을 저장하지 않았어요.';
    return;
  }
  r.e = e;
  const i = +t.dataset.late;
  if (!SC.lateRate(r, S.prog, i, +t.dataset.value)) return;
  r.changes = progChanges(e, r.before);
  r.seen = recCache = null;
  r.saved = save();
  if (r.saved) {
    $('#play .savebad')?.remove();
    void usage.record('workout_feedback_updated');
  }
  for (const b of t.parentElement.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === t));
  status.textContent = r.saved ? `${xName(e.holes[i].id, e.lv)} · ${t.textContent} 저장했어요` : '저장 공간을 확인해 주세요. 체감을 저장하지 못했어요.';
  const adj = SC.adjustText(seenAdj().map(([id, a, b]) => [xName(id, e.lv), a, b]));
  $('#play .adj').textContent = adj.replace(/한 세트를/g, '한\u00a0세트를');
}
// 기록·보상 계산이 끝난 뒤 화면에 보이는 숫자만 움직인다. 읽어 주는 값은 처음부터 최종 값이다.
function resultCount(n, clock = false) {
  const label = clock ? mmss(n) : String(n);
  return `<span class="sr">${label}</span><span aria-hidden="true" data-tally="${n}"${clock ? ' data-clock' : ''}>${label}</span>`;
}
function celebrateResult(view) {
  const cv = view.querySelector('.result-avatar');
  try { cv.hidden = !window.GolfArt.paintAvatar(cv, figGender(), true); } catch (e) { cv.hidden = true; }
  if (still.matches) return;
  const numbers = [...view.querySelectorAll('[data-tally]')], start = performance.now();
  function display(ts) {
    if (!view.isConnected) return;
    const p = still.matches ? 1 : Math.min(1, Math.max(0, ts - start) / 650);
    for (const el of numbers) {
      const n = Math.round(+el.dataset.tally * (1 - (1 - p) ** 3));
      setTxt(el, 'clock' in el.dataset ? mmss(n) : String(n));
    }
    if (p < 1) requestAnimationFrame(display);
  }
  display(start);
}
// v7.2: 첫 화면에 운동 시간 · 완료 · 연속(카메라 모드면 카메라 인정) · 바로 투어 두 줄 · 홈으로가 다 들어온다. 나머지는 그 아래 접힌 '오늘 운동 자세히'에.
//   셋째 칸은 연속이 이틀부터일 때만 '5일 / 연속'이고, 그 아래면 '1/3일 / 이번 주'(v7.4, streakOr)
//   투어 카드 두 줄: 받은 것 / 어느 목적의 운동이 어느 능력치가 됐는지(v6.1의 약속) + 라운드 하러 가기. 운동 점수와 난이도 배율은 투어 안에서 본다
//   체감으로 다음 루틴의 한 세트가 달라지는 동작은 배율 대신 한 문장으로(SC.adjustText, 무엇을 적을지는 위의 seenAdj). 다음 운동 일정은 홈에 있어 여기서는 뺐다. 주간 체크는 할 때가 됐을 때만
function renderResult() {
  const { e, f, balls, coins, ups } = P.result;
  const done = e.holes.filter(h => h.d < 2).length, reps = sum(e.holes.map(h => h.reps || 0));
  const got = [balls ? `공 ${resultCount(balls)}개` : '', coins ? `코인 ${resultCount(coins)}개` : ''].filter(Boolean).join(' · ');
  const G = SC.goalSec(e), gt = sum(Object.values(G)) || 1, lv = SC.lvKey(e.lv);
  // 둘째 줄: 오른 능력치마다 '목적 → 능력치 +N'. 오른 것이 없거나 하나면 뒤에 '라운드 하러 가기'(오른 것이 없으면 그 앞에 지금 가진 공: 테스트 모드의 ∞는 적지 않는다)
  const upTxt = ups.map(u => `${GOALS[STAT_FROM[u.k]]} → ${STAT_NAME[u.k]} +${u.to - u.from}`);
  const have = !ups.length && S.golf && !S.golf.test && S.golf.balls > 0 ? `지금 공 ${S.golf.balls}개` : '';
  const tour = [...upTxt, ...(ups.length < 2 ? [have, '라운드 하러 가기'] : [])].filter(Boolean).join(' · ');
  const adj = SC.adjustText(seenAdj().map(([id, a, b]) => [xName(id, e.lv), a, b]));
  const form = [f != null ? `자세 점수 ${f}점` : '', reps ? `${e.cam ? '인정된 반복' : '자동으로 센 반복'} ${reps}회` : ''].filter(Boolean).join(' · ');
  const [sv, row] = streakOr();
  $('#play').innerHTML = `<div class="in res">
    <div class="result-hero">
      <div><h1>오늘 운동 끝</h1><p class="dim">${minLabel(e.min)} 루틴 · ${LEVELS[lv].name} · ${e.date.replace(/-/g, '.')}</p></div>
      <div class="result-seal" aria-hidden="true"><canvas class="result-avatar" width="192" height="192"></canvas><i>✓</i></div>
    </div>
    ${P.result.saved === false ? '<p class="savebad" role="alert">이 운동을 저장하지 못했어요 · 저장 공간을 확인하고, 설정에서 백업을 내보내 주세요</p>' : ''}
    <div class="tiles${e.cam ? ' t4' : ''}"><div><b>${resultCount(e.dur, true)}</b>운동 시간</div><div><b>${resultCount(done)}/${e.holes.length}</b>완료</div><div><b>${sv}</b>${row ? '연속' : '이번 주'}</div>${e.cam ? `<div class="vr"><b>${resultCount(Math.round(e.vr * 100))}%</b>카메라 인정</div>` : ''}</div>
    ${got || ups.length ? `<button class="golfcta" data-golf><span><b><span class="sr">바로 투어 · </span>${got ? got + ' 받음' : '능력치가 올랐어요'}</b><em>${tour}</em></span><i aria-hidden="true">⛳</i></button>` : ''}
    <p class="dim adj">${adj.replace(/한 세트를/g, '한&nbsp;세트를')}</p>
    ${checkDue() ? `<div class="nextplan"><div><small>정렬 지수</small><b>이번 주 체크가 아직이에요</b></div><button class="btn" data-check>1분 체크</button></div>` : ''}
    ${resultNote()}
    <div class="ctrl" style="grid-template-columns:1fr"><button class="main" id="home">홈으로</button></div>
    ${lateRateCard(P.result)}
    ${postureCard(e)}
    <details class="resd"><summary>오늘 운동 자세히</summary>
      <div class="gw dark">${GKEYS.map(g => `<div><span>${GOALS[g]}</span><i><em class="${g}" style="width:${G[g] / gt * 100}%"></em></i><b>${mmss(G[g])}</b></div>`).join('')}</div>
      <div class="bm dark">${bodyMap(e.load)}<div><p class="lead">${topRegions(e.load, 4).join(' · ') || '–'}</p>${form ? `<p class="dim">${form}</p>` : ''}</div></div>
      ${P.result.learned > 0 ? `<p class="dim lrnr">새 동작 ${P.result.fresh}개를 익히느라 준비가 ${SC.durText(P.result.learned)} 길었어요 · 운동 시간에 들어 있어요</p>` : ''}
    </details></div>`;
  $('#play').scrollTop = 0;
  celebrateResult($('#play .res'));
}

function postureCard(e) {
  const rows = e.holes.filter(h => h.fault);
  return rows.length ? `<section class="posture"><h2>카메라에 여러 번 잡힌 자세</h2>
    ${rows.map(h => `<p><b>${xName(h.id, e.lv)} · ${h.fault.n}번</b><br>${Coach.E[h.fault.code]}</p>`).join('')}</section>` : '';
}

/* ---------- 이벤트 ---------- */
// 다시 그린 뒤에도 키보드 초점이 그 자리에 남게: 누른 버튼이 초점을 갖고 있었으면 같은 버튼(같은 id 또는 data-*)을 다시 찾아 초점을 준다
// (버튼만 찾는다: 루틴 시트에서는 목록의 그림(canvas[data-lv])이 난이도 칸보다 앞에 있다)
// 시트 안에서는 누른 버튼이 화면의 같은 높이에 남게 스크롤도 맞춘다: 난이도를 바꾸면 위의 목록이 길어지거나 짧아져('새 동작 미리 익히기' 줄 · '달라진 점' 표시)
// 방금 누른 칸과 바뀐 설명 줄이 화면 밖으로 밀려났다(v7.2 검토). 터치로 누르면 초점이 버튼에 없을 수 있으므로 초점과 따로 한다
function keepFocus(t, redraw) {
  const had = document.activeElement === t, at = ['lv', 'min', 'libf'].map(k => (t.dataset[k] != null ? `[data-${k}="${t.dataset[k]}"]` : '')).join(''), key = t.id ? '#' + t.id : at ? 'button' + at : '';
  const sb = $('#sheetBody'), y = sb.contains(t) ? t.getBoundingClientRect().top : null;
  redraw();
  if (!key) return;
  const inSheet = !$('#sheet').hidden, el = (inSheet ? sb : $('#view')).querySelector(key);
  if (!el) return;
  if (inSheet && y != null) sb.scrollTop += el.getBoundingClientRect().top - y;
  if (had) el.focus({ preventScroll: true });
}
// 다시 그리지 않는 3칸 선택(성별, 일정의 운동 길이): 고른 칸만 켜고 탭 순서도 그 칸으로
function pickRadio(t) { for (const b of t.parentElement.children) { const on = b === t; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; } }
// 한 번 더 묻고 지우는 버튼(운동 기록 지우기 · 바로 투어 처음부터 · 처음부터 시작 · 읽지 못한 기록 지우기): 두 번 톡톡 두드린 것으로는 지워지지 않게 한다(v7.4).
//   첫 누름은 글만 바꾸고(ask) 그때를 data-sure에 적는다. 그때부터 1초가 지나서 누른 것만 받아들이고(true), 그 전의 누름은 아무 일도 하지 않는다(글도 그대로).
//   5초 동안 받아들인 누름이 없으면 처음 글로 돌아가고, 그 뒤의 누름은 다시 첫 누름이다. 기기에서 지운 기록은 백업이 없으면 되돌릴 수 없다
const SURE = { MIN: 1000, MAX: 5000 };
function sure(t, ask) {
  const now = Date.now(), at = +t.dataset.sure || 0;
  if (at && now - at < SURE.MAX) return now - at >= SURE.MIN;
  if (!at) t.dataset.was = t.textContent;
  const k = t.dataset.sure = String(now); t.textContent = ask;
  setTimeout(() => { if (t.dataset.sure === k) { delete t.dataset.sure; t.textContent = t.dataset.was; } }, SURE.MAX);
  return false;
}
// 성공한 조작의 종류만 보낸다. 설정값, 선택한 동작, 검색어, 체감과 기록은 넘기지 않는다.
function routineChanged(before, after) {
  if (before !== after) void usage.record('routine_selection_changed');
}
// Only the approved option type is shared. Voice names and camera access never leave this device.
function settingChanged(setting, value) {
  const option = setting === 'voice_source' ? 'changed' : value ? 'on' : 'off';
  void usage.record('setting_changed', { setting_id: setting, option_id: option });
}
function suggestionResolved() { void usage.record('routine_suggestion_resolved'); }
function discoveryUsed() { void usage.record('library_discovery_used'); }
function guideViewed() {
  if (!document.hidden && !$('#sheet').hidden && $('#sheetBody .lrn')) void usage.record('demo_guide_viewed');
}
function guideUsed() { void usage.record('demo_control_used'); }
function navigated() { void usage.record('workout_navigation_applied'); }
function caddieChanged() { void usage.record('baro_tour_caddie_changed'); }
function saveSchedule() {
  const outcome = save() ? 'succeeded' : 'failed';
  void usage.record('schedule_change_finished', { outcome });
}
// 다시 그리면서 사라지거나 다른 창에 가려진 버튼의 뒤늦은 클릭은 실행하지 않는다.
const activeControl = t => t?.isConnected && !t.matches(':disabled') && !t.closest('[hidden],[inert],[aria-disabled="true"]');
document.addEventListener('click', async e => {
  const t = e.target.closest?.('button,a'); if (!activeControl(t)) return;
  const d = t.dataset;
  if (P) wakeAudio(); // 전화·잠금 뒤 멈춘 안내음은 화면을 누를 때 다시 켜진다
  if (t.id === 'trialQuick' || t.id === 'trialStart') { beginTrial(t); return; }
  if (t.id === 'trialPause' && movementTrial && !movementTrial.done) {
    const now = performance.now();
    // Ignore only repeated presses. Page hiding must always pause immediately.
    if (now - movementTrial.lastPress < 300) return;
    movementTrial.lastPress = now;
    pauseTrial(!movementTrial.paused);
    void usage.record('trial_pause_changed');
    return;
  }
  if (t.id === 'trialReturn') { returnFromTrial(); return; }
  if (t.id === 'accountOpen') { Account.open(); return; }
  if (t.id === 'settingsLink') {
    if (location.hash !== '#settings') {
      location.hash = '#settings';
      history.replaceState({ fromBaro: true }, '');
    } else if (history.state?.fromBaro) history.back();
    else location.replace('#home'); // 설정 주소로 바로 들어왔을 때는 앱 밖으로 나가지 않는다.
    return;
  }
  if (d.min) {
    const before = S.min;
    S.min = +d.min; save(); routineChanged(before, S.min);
    keepFocus(t, route);
    // 해시가 바뀌고 hashchange가 오기 전에는 이미 다른 탭을 그렸을 수 있다.
    const start = $('#view [data-start]');
    if (start) announce(start.textContent);
    return;
  }
  if (d.lv) { // 난이도 바꾸기: 홈은 다시 그리고, 시트 안에서는 보던 시트(운동 안내 또는 루틴, 보던 위치 그대로)를 다시 그림
    const before = S.level;
    S.level = okLevel(d.lv); save(); routineChanged(before, S.level);
    announce(`${LEVELS[S.level].name} · ${lvDesc(S.level)}`);
    keepFocus(t, () => { if ($('#sheet').hidden) redrawWorkoutOptions(); else if (d.ex) exSheet(d.ex, d.back); else { routineTop = $('#sheetBody').scrollTop; routineSheet(true); } });
    return;
  }
  if (d.gender) { S.profile.gender = okGender({ gender: d.gender }); save(); pickRadio(t); figRefresh(); return; } // 안내 캐릭터도 바로 바뀐다 (펼쳐 둔 도감)
  if (d.mode) { // 동작 구성 바꾸기: 추천을 새로 짠다(홈으로 가면 바로 그 구성). 직접 골랐으니 '단순으로 바뀌었어요' 알림도 거둔다
    if (SC.backToSimple(S, d.mode)) SC.keepUp(S, today()); // 하드에서 일반 → 단순으로 직접 돌아왔다: '일반 구성으로 넓혀 볼까요?'는 4주 동안 묻지 않는다 (v7.2. 이지 · 보통의 난이도 알림은 막지 않는다)
    const before = S.mode;
    S.mode = okMode(d.mode); delete S.tip; save(); recCache = null; pickRadio(t);
    routineChanged(before, S.mode);
    const el = $('#modeD'); if (el) el.textContent = MODES[S.mode].desc;
    if (libOpen) libFill(); // 펼쳐 둔 도감의 순서와 '기본' 표시
    announce(`${MODES[S.mode].name} · ${MODES[S.mode].desc}`); return;
  }
  // 작은 화면에서 조작 버튼을 누르느라 그림이 위로 밀렸다면 현재 자세도 함께 보이게 한다.
  if (d.lstep || 'muscles' in d || 'freeze' in d || 'lslow' in d || 'example' in d) {
    const pv = t.closest('.lrn')?.querySelector('.pv');
    if (pv) pv.scrollIntoView({ block: 'nearest' });
  }
  if (d.lstep) { lrnPick(t); guideUsed(); return; }
  if ('freeze' in d) {
    const L = t.closest('.lrn');
    if (L.dataset.step) lrnSet(L, null);
    else if (L.dataset.frozen) { delete L.dataset.frozen; t.textContent = '정지'; }
    else { L.dataset.frozen = '1'; t.textContent = '재생'; }
    animKick(); guideUsed(); return;
  }
  if ('compare' in d || 'example' in d) {
    const L = t.closest('.lrn');
    compareMode(L, 'example' in d || !L.classList.contains('comparing'), +d.example || 0);
    // 비교를 켜면 그림 아래에 실수 설명이 생긴다. 작은 화면에서도 두 그림과 조작 버튼을 함께 볼 수 있게 한다.
    if ('compare' in d) L.querySelector('.pv').scrollIntoView({ block: 'start' });
    guideUsed();
    return;
  }
  if ('muscles' in d) {
    highlightMuscles = !highlightMuscles;
    t.setAttribute('aria-pressed', highlightMuscles);
    t.closest('.lrn').querySelector('.muscle-label').hidden = !highlightMuscles;
    animKick(); guideUsed(); return;
  }
  if ('lslow' in d) { // 천천히: 절반 속도. 다음에 여는 익히기 화면에도 그대로 (줄 어디를 눌러도 바뀐다)
    lrnSlow = !lrnSlow; t.setAttribute('aria-checked', lrnSlow);
    const L = t.closest('.lrn'); if (L) { if (lrnSlow) L.dataset.slow = 1; else delete L.dataset.slow; }
    guideUsed();
    return;
  }
  if (d.learn) { // 새 동작 미리 익히기: 홈이나 루틴에서 들어올 때는 어디서 왔는지(루틴이면 보던 위치도) 기억하고 천천히 보여 준다. 넘길 때 키보드 초점은 다음(마지막에서는 시작) 버튼에
    if (d.from) { learnFrom = d.from; if (d.from === 'routine') routineTop = $('#sheetBody').scrollTop; lrnSlow = true; }
    const had = document.activeElement === t;
    learnSheet(+d.learn); guideViewed();
    if (had) { const b = $('#sheetBody .go2 .btn.big:not(#trialStart)'); if (b) b.focus({ preventScroll: true }); }
    return;
  }
  if ('uncaddie' in d && S.golf) {
    delete S.golf.caddie; save(); caddieChanged();
    if ($('#sheet').hidden) route();
    else { routineTop = 0; routineSheet(true); }
    announce('캐디 추천을 취소했어요. 원래 루틴으로 돌아왔어요.'); return;
  }
  if (d.continueWorkout || d.endWorkout) { await recoverDraft(d); return; }
  if ('start' in d || 'planstart' in d) {
    if (!await takeWorkout()) return;
    // 잠금을 기다리는 사이 루틴 창을 닫았다면 다른 창이 운동을 시작할 수 있게 돌려준다.
    if (document.hidden || !activeControl(t)) { dropPlay(); return; }
    if (S.draft) { // 새 루틴이 아직 선택하지 않은 임시 기록을 덮지 않도록 한다
      dropPlay();
      if (SC.canResume(S.draft)) {
        openSheet(`<button class="close" data-close aria-label="닫기">닫기</button>
        <h2>중단한 운동이 있어요</h2>${interruptedCard(S.draft)}
        <p class="note">새로 시작하려면 먼저 지난 운동을 여기까지 기록해 주세요.</p>`);
        recoveryViewed();
      } else await recoverDraft();
      return;
    }
    if ('planstart' in d) S.min = S.plan.min;
    const minutes = t.id === 'trialStart10' ? 10 : t.id === 'trialStart30' ? 30 : undefined;
    const r = rec(minutes); // 미리 본 루틴 그대로. 미리 보기·이어하기에는 캐디 예약을 쓰지 않는다.
    if (S.golf && S.golf.caddie && r.steps.some(h => h.id === S.golf.caddie)) { delete S.golf.caddie; save(); }
    startSession(r); return;
  }
  if (d.ex) { if (d.back) routineTop = $('#sheetBody').scrollTop; exSheet(d.ex, d.back); guideViewed(); return; }
  if (d.camCheck) { cameraCheck(d.camCheck); return; }
  if (d.checkBack === 'camQuick') { closeSheet(); return; }
  if (d.checkBack === 'camSheet') { routineSheet(true); $('#camSheetCheck')?.focus({ preventScroll: true }); return; }
  if ('routine' in d) {
    routineSheet(t.classList.contains('back'), document.activeElement === t ? d.routine : '');
    if (!document.hidden && $('#sheetBody .rtitle')) void usage.record('routine_previewed');
    return;
  }
  if (d.goal) {
    if (exerciseGoal !== d.goal) { exerciseGoal = d.goal; pickRadio(t); refreshExercises(); }
    discoveryUsed(); return;
  }
  if (t.id === 'savedOnly') { savedOnly = !savedOnly; t.setAttribute('aria-pressed', savedOnly); refreshExercises(); discoveryUsed(); return; }
  if (d.favorite && LIB.includes(d.favorite)) {
    const ids = new Set(S.favorites), on = !ids.has(d.favorite);
    if (on) ids.add(d.favorite); else ids.delete(d.favorite);
    S.favorites = [...ids]; save();
    void usage.record('library_favorite_changed');
    if (savedOnly) {
      const index = [...document.querySelectorAll('[data-favorite]')].indexOf(t);
      refreshExercises();
      const left = document.querySelectorAll('[data-favorite]');
      (left[index] || left[index - 1] || $('#savedOnly')).focus({ preventScroll: true });
    } else t.setAttribute('aria-pressed', on);
    announce(EX[d.favorite].name + (on ? ' 즐겨찾기에 추가했어요' : ' 즐겨찾기에서 뺐어요'));
    return;
  }
  if (d.libf) {
    if (libF !== d.libf) { libF = d.libf; keepFocus(t, libFill); }
    discoveryUsed(); return;
  }
  if ('golf' in d) { if (P) exitPlay(); openTour(); return; }
  if ('check' in d) { if (P && P.phase === 'done') exitPlay(); checkSheet(); return; }
  if ('plan' in d) { if (P && P.phase === 'done') exitPlay(); planSheet(); return; }
  if (d.ck) {
    draftCheck[d.ck] = +d.cv;
    for (const b of t.parentElement.children) { b.classList.toggle('on', b === t); b.setAttribute('aria-pressed', b === t); }
    return;
  }
  if (d.day) {
    const i = +d.day, p = S.plan;
    p.days = p.days.includes(i) ? p.days.filter(x => x !== i) : [...p.days, i].sort();
    t.classList.toggle('on'); t.setAttribute('aria-pressed', p.days.includes(i)); saveSchedule(); return;
  }
  if (d.pmin || d.plead) {
    if (d.pmin) S.plan.min = +d.pmin; if (d.plead) S.plan.lead = +d.plead;
    if (t.hasAttribute('aria-checked')) pickRadio(t); else for (const b of t.parentElement.children) b.classList.toggle('on', b === t);
    S.notified = ''; saveSchedule(); return;
  }
  if ('close' in d) { closeSheet(); return; }
  if (d.rate !== undefined) { rate(+d.rate); return; }
  if (d.late !== undefined) { rateAfter(t); return; }
  switch (t.id) {
    case 'demoClear': realStart(); save(); recCache = null; route(); break; // 운동을 시작할 때와 같은 목록을 이어 간다 (카메라·소리 설정, 투어)
    case 'warnOk': if (lost && !lostSeen) lostSeen = true; else notice = ''; renderTop(); break; // 보이는 줄만 닫는다: '읽지 못했어요'가 떠 있는 동안 백업을 불러왔으면 그것을 닫은 다음에 '백업을 불러왔어요'가 보인다 (전에는 함께 지워졌다)
    case 'tipOk': delete S.tip; save(); route(); break;
    case 'tipFull': S.mode = 'full'; delete S.tip; save(); recCache = null; announce(`${MODES.full.name} · ${MODES.full.desc}`); route(); break; // 알림에서 바로 예전 구성으로
    case 'upYes': { // 쉬워졌어요 → 올리기: 난이도(또는 동작 구성)를 바꾸고 그 동작들의 시간 조절을 처음으로. 초점은 바뀐 난이도 칸으로
      const o = SC.levelUp(S, today()); if (!o) { route(); break; }
      SC.takeUp(S, o, today()); save(); recCache = null; suggestionResolved();
      announce(o.kind === 'level' ? `${LEVELS[S.level].name} · ${lvDesc(S.level)}` : `${MODES[S.mode].name} · ${MODES[S.mode].desc}`); route();
      const b = $('#view .seg.lv .on'); if (b) try { b.focus({ preventScroll: true }); } catch (e) {}
      break;
    }
    case 'upNo': SC.keepUp(S, today()); save(); suggestionResolved(); route(); { const b = $('#view [data-start]'); if (b) try { b.focus({ preventScroll: true }); } catch (e) {} } break; // 그대로: 4주 동안 다시 묻지 않는다
    case 'saveCheck': {
      if (!draftCheck || !Object.keys(draftCheck).length) {
        t.textContent = '하나 이상 골라 주세요';
        void usage.record('weekly_check_incomplete');
        break;
      }
      realStart();
      S.checks = S.checks.filter(c => c.date !== today());
      S.checks.push({ date: today(), ...draftCheck }); draftCheck = null;
      const outcome = save() ? 'succeeded' : 'failed';
      void usage.record('weekly_check_finished', { outcome });
      closeSheet(); break;
    }
    case 'quit':
      if (P.quit) { void usage.record('workout_exit_selected', { workoutKey: P.t0 }); savePartial(); exitPlay(); }
      else { P.quit = true; t.textContent = '정말 나갈까요?'; t.blur(); setTimeout(() => { if (P && P.quit) { P.quit = false; const q = $('#quit'); if (q) q.textContent = '나가기'; } }, 3000); } // 초점을 놓는다: 이어서 스페이스(일시정지)를 눌러도 나가기가 확정되지 않게
      break;
    case 'pause': togglePause(); break;
    case 'restMore': extendRest(); break;
    case 'figBtn': case 'figBtn2': playLearn(); break;
    case 'skip': if (P.phase === 'work') P.vdone += setCred(); P.phase = 'rate'; P.cres = null; navigated(); rate(2, true); break; // 하던 세트에서 인정된 것까지 더해 둔다 (rate가 건너뛴 운동의 기록에 남긴다)
    case 'next': case 'bigGo': tickPart(); P.left = 0; advance(true); navigated(); retick(); break; // 누른 때부터 1초씩: 세트의 첫 1초가 짧아지지 않고, 세트 시계와 남은 시간이 나란히 간다
    case 'home': exitPlay(); location.hash = '#home'; break;
    case 'rateHold': P.rateHold = true; renderRate(); break;
    case 'camQuick': S.cam = !S.cam; save(); settingChanged('camera', S.cam); keepFocus(t, redrawWorkoutOptions); break;
    case 'camSheet': S.cam = !S.cam; save(); settingChanged('camera', S.cam); keepFocus(t, () => { routineTop = $('#sheetBody').scrollTop; routineSheet(true); }); break;
    case 'voiceBtn': { // 켤 때의 이 말이 (누르는 동작 안에서) 말하기를 열어 준다. 준비 중에 소개를 못 들었으면(끄면서 끊김 · 끈 채 시작) 무슨 운동인지도 함께
      if (S.voice) introMark();
      S.voice = !S.voice; save(); settingChanged('voice', S.voice); updVoice(); renderCam();
      if (S.voice) introRedo('음성 안내를 켰어요'); else Voice.stop();
      break;
    }
    case 'camBtn': { // 카메라가 이끌던 세트는 끈 때부터 시간대로 간다: 말로도 알린다
      if (!P || !P.camMode) break;
      const led = !!P.gk;
      if (P.camState === 'on' || P.camState === 'loading') {
        camStop(); renderCam();
        if (S.draft && S.draft.t0 === P.t0 && S.draft.camOn) { S.draft.camOn = false; save(); }
        if (led) say('카메라를 껐어요. 시간대로 이어 가요');
      } else camStart();
      break;
    }
    case 'icsBtn': {
      const txt = ics();
      if (!txt) { t.textContent = '요일을 먼저 골라 주세요'; break; }
      const ok = await saveFile('baro-plan.ics', txt, 'text/calendar');
      if (ok) void usage.record('calendar_export_finished');
      else void usage.record('calendar_export_failed');
      t.textContent = ok ? '캘린더 파일을 저장했어요' : '이 화면에선 저장할 수 없어요';
      break;
    }
    case 'swNotify': { // 켜려 할 때: 아직 묻지 않았으면 허용을 묻고, 그래도 보낼 수 없으면(차단됨 · 알림 기능 없음) 꺼진 채로 둔다
      const want = !(S.plan.notify && canNotify());
      if (want && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch (e) {} }
      S.plan.notify = want && canNotify(); S.notified = '';
      const outcome = save() && S.plan.notify === want ? 'succeeded' : 'failed';
      void usage.record('reminder_change_finished', { outcome });
      t.setAttribute('aria-checked', S.plan.notify);
      const pt = $('#permTxt'); if (pt) pt.textContent = permText();
      if (want && !S.plan.notify) announce(permText()); // 켜려 했는데 꺼진 채다: 화면 읽기 프로그램에는 달라진 것이 없어 조용하므로 까닭(옆의 글)을 읽어 준다
      break;
    }
    case 'swCam': S.cam = !S.cam; save(); settingChanged('camera', S.cam); t.setAttribute('aria-checked', S.cam); break;
    case 'swResumeTrial': {
      const enable = t.getAttribute('aria-checked') !== 'true';
      if (!enable && resumeTrial.summary()?.some(r => r.days) && !confirm('안내 비교를 끄고 이 기기의 비교 기록만 지울까요?')) break;
      if (resumeTrial.enable(enable)) keepFocus(t, route);
      else {
        const warning = '비교 설정을 저장하지 못했어요. 기기 저장 공간을 확인해 주세요.';
        $('#trialHelp').textContent = warning;
        announce(warning);
      }
      break;
    }
    case 'swSound': S.sound = !S.sound; save(); settingChanged('sound', S.sound); t.setAttribute('aria-checked', S.sound); if (S.sound) beep(); break;
    case 'swVoice': S.voice = !S.voice; save(); settingChanged('voice', S.voice); t.setAttribute('aria-checked', S.voice); if (S.voice) say('음성 안내를 켰어요'); else Voice.stop(); break;
    case 'voxTry':
      if (!P) { clearTimeout(audioOff); releaseAudio(); }
      Voice.sample(SC.VOX.SAMPLE);
      void usage.record('voice_preview_requested');
      break;
    case 'backupOut': case 'bkNow': { // 설정의 '내보내기' · 결과 화면의 백업 한 줄(bkNow: 내보내고 나면 그 줄은 결과만 알리고 더 눌리지 않는다)
      const how = await exportBackup();
      if (!SENT[how]) break; // 공유 시트를 그냥 닫음: 그대로
      if (t.id === 'bkNow') { const done = how === 'shared' || how === 'saved'; t.disabled = done; t.textContent = done ? '백업을 내보냈어요' : SENT[how]; }
      else { t.textContent = SENT[how]; const el = $('#bkD'); if (el) el.textContent = bkLine(); }
      break;
    }
    case 'resetProg': S.prog = {}; save(); t.textContent = '되돌렸어요'; break;
    // 운동 기록 지우기: 운동·주간 체크 기록과 시간 배율만. 설정과 바로 투어(쌓은 능력치·코인·클럽)는 그대로 둔다 (V6 3.1 '기록이 지워져도 유지')
    case 'wipe':
      if (sure(t, '한 번 더 누르면 삭제')) { S = Object.assign(fresh(), keepPrefs()); if (save()) resumeTrial?.enable(false); recCache = null; route(); }
      break;
    // 바로 투어 처음부터: 코인·클럽·능력치·라운드·주간 기록을 지운다. 지난 운동은 이미 받은 것으로 두어 다시 쌓이지 않는다(120타에서 다시 시작)
    case 'tourReset':
      if (sure(t, '한 번 더 누르면 초기화')) { S.golf = Golf.blank(S.history, S.golf); save(); route(); }
      break;
    // 화면을 그리지 못했을 때의 '처음부터 시작': 설정까지 모두 지운다
    case 'wipeAll':
      if (sure(t, '한 번 더 누르면 삭제')) { S = fresh(); if (save()) resumeTrial?.enable(false); recCache = null; route(); }
      break;
    case 'lostOut': {
      let raw = null; try { raw = localStorage.getItem(LOST_KEY); } catch (e) {}
      const how = raw == null ? 'fail' : await sendFile(`baro-unreadable-${today()}.json`, raw, 'application/json', backupOwner());
      if (SENT[how]) t.textContent = SENT[how];
      break;
    }
    case 'lostDel':
      if (sure(t, '한 번 더')) { try { localStorage.removeItem(LOST_KEY); } catch (e) {} lost = false; route(); }
      break;
  }
});
// 목소리 선택 칸에서 초점이 떠났다: 고르는 중에 목록이 왔었으면(voxLate) 이제 채운다. 초점이 옮겨 간 뒤에 하도록 한 박자 미룬다
document.addEventListener('focusout', e => {
  if (e.target?.id === 'voxSel' && voxLate) setTimeout(voxFill, 0);
  // Returning to the original string can blur without change. Don't
  // replace the tile under the user's finger between pointerdown and click.
  if (e.target?.id === 'exerciseQuery') finishExerciseSearch();
});
document.addEventListener('change', e => {
  if (e.target.id === 'exerciseQuery') {
    finishExerciseSearch();
    discoveryUsed(); // 글자마다 보내지 않고 입력 확정 시 한 번
  }
  if (e.target.id === 'planTime' && /^\d\d:\d\d$/.test(e.target.value)) { S.plan.time = e.target.value; S.notified = ''; saveSchedule(); }
  // 출생 연도: 이번 주에 이미 운동을 했으면 단순 구성에는 다음 주 월요일부터 쓴다(그 주의 루틴이 주중에 바뀌지 않게: SC.setBirth). 일반 구성과 기록 탭의 목표선은 바로 바뀐다
  if (e.target.id === 'birthYear') { const y = +e.target.value; S.profile = SC.setBirth(S.profile, y >= 1930 && y <= 2015 ? y : null, today(), !S.demo && S.history.some(h => h.date >= monday())); save(); recCache = null; route(); }
  // 목소리: 다음 말부터 그 목소리로 (Voice가 저장된 선택이 달라진 것을 보고 다시 고른다). 설명 줄도 그 자리에서 고친다:
  // 그 줄은 자동일 때 무엇이 말하는지를 적는데, 고를 때 고치지 않으면 탭을 다시 열 때까지 옛 글이 남는다
  // (검토: 목록의 첫 목소리로 넘어가 있을 때 Flo를 골라도 '목록의 첫 목소리로 말해요'가 그대로였고, 탭을 다시 연 뒤 자동으로 되돌리면 Eddy가 말하는데 '자동은 기기의 기본 한국어 목소리예요'라고 했다)
  // 고치는 것은 그 줄뿐이다(voxFill을 부르지 않는다): 선택 칸은 이미 고른 것을 보여 주고 있고, 칸이 제 '바뀜'을 알리는 중에 그 칸의 목록을 갈아 끼우지 않는다 — 아이폰에서는 고르는 판이 아직 떠 있을 수 있는데, 거기서 어떻게 되는지 볼 수 없었다
  if (e.target.id === 'voxSel') {
    if (Voice.voices().trainer) Voice.stop();
    const previous = S.vox;
    S.vox = SC.okVox(e.target.value); save();
    if (S.vox !== previous) settingChanged('voice_source');
    setTxt($('#voxD'), voxHelp(Voice.voices().forced));
  }
  if (e.target.id === 'camFile' && e.target.files[0] && P && P.camMode) camStart(e.target.files[0]);
  if (e.target.id === 'backupIn' && e.target.files[0]) importBackup(e.target.files[0], e.target);
});
// 백업 불러오기: 먼저 파일을 점검해 깨끗한 상태로 만들고(SC.readState), 덮어쓰기 전에 한 번 묻고, 홈·기록·설정 화면이 그려지는지 확인한 뒤에야 바꾸고 저장한다.
// 어디서든 실패하면 지금 기록은 그대로 남는다
// 끝나면 위쪽 알림 줄에 무엇이 들어왔는지 한 번 알린다(v7.4: 운동 · 주간 체크 기록의 수. '확인'으로 닫는다) — 전에는 버튼 옆의 '마지막 백업 12/14'만 바뀌어 들어왔는지 알기 어려웠다.
// 읽을 수 없어 뺀 기록이 있으면 전처럼 그것을 알린다
async function importBackup(file, input) {
  const lab = input.parentElement, tell = t => { if (lab.isConnected) lab.firstChild.textContent = t + ' '; };
  const prev = S, current = backupOwner(), stamp = lastRaw;
  const unchanged = () => {
    if (!current() || !lab.isConnected || P || tourOpen() || dry || newer || saveBad || stamp !== lastRaw) return false;
    try {
      return localStorage.getItem(KEY) === stamp &&
        (!signedInUid || localOwner || localStorage.getItem(accountKey(signedInUid)) == null);
    } catch { return false; }
  };
  input.disabled = true;
  try {
    const text = await file.text();
    if (!unchanged()) return tell('다시 선택');
    const j = JSON.parse(text), d = j && j.app === 'baro' ? j.data : j;
    const r = SC.readState(d, Golf.clean);
    if (!r) throw new Error('형식');
    const m = r.state;
    if (!prev.demo && prev.history.length && !confirm(`지금 기록(${prev.history.length}회)을 백업 기록(${m.history.length}회)으로 바꿀까요?${r.dropped ? `\n(읽을 수 없는 기록 ${r.dropped}개는 빠져요)` : ''}`)) return backupResult('cancel');
    if (!m.profile.gender) m.profile.gender = prev.profile.gender; // 백업에 캐릭터가 없으면 지금 것
    SC.importMode(m, d, prev); // 동작 구성이 없는 옛 백업: 지금 고른 구성 그대로. 알림은 결과가 단순일 때만(처음 쓰는 기기라면 단순으로 바뀌었다고 알린다)
    m.demo = false; delete m.draft;
    m.bk = Date.now(); // 불러온 파일이 곧 오늘의 백업이다 (결과 화면의 '백업한 지 N일'은 오늘부터 센다)
    S = m; recCache = null; dry = true; // 저장하지 않고 먼저 그려 본다
    try { homeView(); statsView(); settingsView(); }
    finally { S = prev; dry = false; recCache = null; }
    // 확인 창을 읽는 동안에도 다른 탭이 저장할 수 있다. 저장에 실패하면 미리 본 기록도 남기지 않는다.
    if (!unchanged()) return tell('다시 선택');
    S = m;
    if (!save(stamp)) {
      S = prev; renderTop(); tell('다시 선택');
      return backupResult('fail');
    }
    route();
    backupResult('saved');
    notice = r.dropped ? `백업에서 읽을 수 없는 기록 ${r.dropped}개는 빼고 불러왔어요` : `백업을 불러왔어요 · 운동 ${m.history.length}회 · 주간 체크 ${m.checks.length}회`; renderTop();
  } catch (e) {
    if (!current()) return;
    tell('바로 백업 파일이 아니에요'); backupResult('fail');
  } finally { input.value = ''; input.disabled = false; }
}
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') { draftCheck = null; closeSheet(); } });
// 도감을 펼치거나 접었다 (toggle은 위로 올라오지 않는 이벤트라 내려가는 길에서 받는다). 펼치면 안쪽을 만들어 그림을 그리고, 접으면 비우고 그림 캐시를 놓는다
document.addEventListener('toggle', e => {
  const d = e.target, b = $('#libBody'); if (d.id !== 'libD' || !b) return;
  libOpen = d.open;
  if (libOpen === !!b.firstChild) return; // 펼친 채로 다시 그려진 것이면 그대로
  libFill();
  if (!libOpen) figFree();
}, true);
// 루틴 시트의 접힌 줄(난이도 · 카메라 코치 / 이렇게 짠 이유)을 펼쳤는지 기억해 둔다: 시트 안에서 다시 그려도 펼친 그대로 (routineSheet)
// 방금 펼친 줄이면(펼친 채로 다시 그려진 것이 아니면) 안쪽이 다 보이게 올린다: 시트 아래에 붙어 있는 시작 버튼에 가리지 않게(style.css의 .sheet scroll-padding-bottom)
document.addEventListener('toggle', e => {
  const d = e.target; if (!d || !d.dataset || !d.dataset.sh) return;
  const now = d.open && !shOpen[d.dataset.sh];
  shOpen[d.dataset.sh] = d.open;
  if (now) try { d.scrollIntoView({ block: 'nearest' }); } catch (err) {}
}, true);
// 난이도·카메라 설명이 여러 줄이 되면 펼칠 때 확보한 공간을 넘어간다.
// 새 화면에서 시작 버튼이 하단 탭과 겹치는 만큼만 올리고, 옵션이 화면 위로 사라지지 않게 한다.
function redrawWorkoutOptions() {
  route();
  const options = $('#workoutOptions[open]'), start = $('#view [data-start]');
  if (!options || !start) return;
  const delta = Math.ceil(start.getBoundingClientRect().bottom + 12 - $('#tabs').getBoundingClientRect().top);
  if (delta > 0 && options.getBoundingClientRect().top >= delta) window.scrollBy(0, delta);
}
// 같은 화면을 다시 그릴 때는 펼친 채로 둔다. 직접 펼쳤을 때만 아래 탭에 가린 선택지를 올린다.
document.addEventListener('toggle', e => {
  const d = e.target, key = d.dataset?.st;
  if (!key) return;
  const opened = d.open && !stOpen[key];
  stOpen[key] = d.open;
  if (key === 'recap') {
    if (opened) $('#recapIntro')?.scrollIntoView({ block: 'nearest' });
    watchRecap();
  }
  if (opened && (key === 'options' || d.closest('.preferences')) && !(key === 'mng' && (hasLost() || saveBad))) {
    const area = key === 'options' ? d.closest('.workout-prefs') : d;
    const space = $('#tabs').getBoundingClientRect().top;
    if (area.offsetHeight + 16 < space) area.scrollIntoView({ block: 'nearest' });
  }
}, true);
document.addEventListener('keydown', e => {
  if ($('#consent-center[open]')) return;
  if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet();
  // 3칸 선택은 화살표로 옮기고, 옮기면 바로 선택된다 (라디오 버튼과 같은 조작)
  const r = e.target.closest && e.target.closest('[role=radio]');
  if (r && /^Arrow(Left|Right|Up|Down)$/.test(e.key)) {
    const all = [...r.closest('[role=radiogroup]').querySelectorAll('[role=radio]')], n = all[(all.indexOf(r) + (/Right|Down/.test(e.key) ? 1 : all.length - 1)) % all.length];
    e.preventDefault();
    n.focus();
    usage.keyboardActivation?.(e, n);
    n.click();
  }
  // 스페이스 = 일시정지. 운동 화면의 버튼에 초점이 있으면 그 버튼이 눌리는 것이 먼저다(그대로 둔다)
  // 단계별 보기가 운동 화면을 덮고 있는 동안에는 받지 않는다 (보는 사이에 밑에서 운동이 다시 흐르지 않게)
  if (P && e.key === ' ' && P.phase !== 'rate' && P.phase !== 'done' && $('#sheet').hidden && !(e.target.closest && e.target.closest('button,a,input,label'))) {
    e.preventDefault();
    usage.keyboardActivation?.(e, $('#pause'));
    togglePause();
  }
});
window.addEventListener('hashchange', () => { if (!P) route(); });
window.addEventListener('pagehide', () => { Voice.stop(); pauseTrial(true); });
// 앱으로 돌아왔을 때: 알림 확인, 화면 켜짐 유지 다시 요청, 멈춘 안내음 다시 켜기, 새 버전 확인.
// 운동 중에 화면이 5초 넘게 꺼져 있었으면 그동안 타이머가 멈춰 있었다고 알려 준다 (카메라가 멈췄으면 coach.js가 'stalled'로 알려 와 다시 연결한다)
let hiddenAt = 0, hiddenAct = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseTrial(true);
  if (document.hidden) { hiddenAt = Date.now(); hiddenAct = P ? P.tk : 0; Voice.stop(); return; } // 가려지면 하던 말을 멈춘다 (돌아왔을 때 밀린 말이 쏟아지지 않게)
  shownAt = Date.now();
  watchRecap();
  if (hiddenAt && Date.now() - hiddenAt > 3000) figRefresh(true); // 뒤에 가 있던 동안 비워졌을지 모르는 캐릭터 그림을 다시 그린다
  checkReminder();
  if (!P) recoverDraft(); // 다른 탭에서 하던 운동이 그 탭과 함께 사라졌으면 여기서 되살린다
  if (P && P.phase !== 'done') {
    wake(true); wakeAudio();
    // 꺼져 있던 시간 가운데 타이머가 실제로 서 있던 시간이 5초를 넘으면 알린다 (뒤에서도 타이머가 도는 브라우저에서는 알릴 것이 없다)
    const stood = hiddenAt ? (Date.now() - hiddenAt) / 1000 - (P.tk - hiddenAct) : 0; // P.tk: 타이머가 간 1초 (카메라가 이끄는 세트가 서 있던 1초도 타이머는 간 것이다)
    if (stood > 5 && !P.paused && P.phase !== 'rate') { beep(660, 0.1); say('이어서 할게요'); if (P.camState !== 'on') camNote('화면이 꺼진 동안은 멈춰 있었어요 · 이어서 해요', 4000); }
  }
  hiddenAt = 0;
});
// 다른 탭(창)이 기록을 저장했다. 이 탭이 쉬고 있으면 바로 그 기록으로 바꾸고, 운동 중이거나 투어를 보는 중이면 미뤄 둔다:
// 그 사이의 저장은 save()가 그쪽 기록과 합치고, 운동·투어가 끝나면 받아들인다
let extPending = false;
function pullExt() {
  extPending = false;
  let raw = null; try { raw = localStorage.getItem(KEY); } catch (e) {}
  if (raw == null || raw === lastRaw) return;
  const r = parse(raw); if (!r || (r.state.demo && !S.demo)) return;
  S = r.state; lastRaw = raw; markSynced(); recCache = null;
}
window.addEventListener('storage', e => {
  if (e.key !== KEY || e.newValue == null || e.newValue === lastRaw) return;
  if ((P && P.phase !== 'done') || (tourOpen() && !document.hidden)) { extPending = true; return; }
  if (tourOpen()) try { Golf.close(); } catch (err) {} // 뒤에 떠 있는 탭의 투어는 닫는다 (옛 상태로 이어 치지 않게)
  pullExt();
  // 그쪽 저장을 받아 다시 그릴 때는 저장하지 않는다(v7.2 재검토): 기록 탭은 그리면서 투어를 맞추고 저장하는데(tourCard → Golf.summary), 두 탭의 저장 글자가 조금이라도 다르면
  // (옛 버전 탭은 새 항목 bk · up을 모른다) 서로의 저장에 답해 끝없이 다시 쓰고 다시 그렸다. 받은 것은 이미 저장돼 있고, 이 탭에서 달라진 것은 다음에 무언가 누를 때 저장된다
  if (!P) { dry = true; try { route(); } finally { dry = false; } }
});

/* ---------- 시작 ---------- */
if ('serviceWorker' in navigator) {
  window.AppUpdates.watch({
    version: VER.sw, probe: 'baro:check-assets', reply: 'baro:assets',
    idle: () => $('#view').dataset.r === 'home' && !P && !stopCheck && !tourOpen() &&
      $('#sheet').hidden && !saveBad && !extPending && !Account.updating() && !notice && (!lost || lostSeen),
  });
  navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'ai-ready') fillOffline(); }); // 자세 인식 파일을 다 받았다
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(() => navigator.serviceWorker.ready).then(() => fillOffline()).catch(() => { offlineReady = 'unsupported'; });
} else offlineReady = 'unsupported';
checkOffline();
// 비회원 원본은 baro.v1에 유지한다. 연결을 확인한 기기에서만 해당 회원의 별도 저장본을 연다.
// Firebase가 UID를 확인하기 전에 마지막 사용자의 기록을 읽지 않는다.
let localOwner = null, signedInUid = null;
const accountKey = uid => uid ? 'baro.v1.account.' + uid : 'baro.v1';
function switchProfile() {
  if (P || tourOpen() || (!$('#sheet').hidden && !$('#accountPanel'))) return;
  let owner = null;
  try { if (signedInUid && localStorage.getItem(accountKey(signedInUid)) != null) owner = signedInUid; } catch {}
  if (owner === localOwner) return;
  localOwner = owner;
  KEY = accountKey(owner);
  LOST_KEY = owner ? 'baro.lost.account.' + owner : 'baro.lost';
  lost = newer = saveBad = lostSeen = extPending = false;
  notice = ''; myT0 = 0; recCache = null; draftCheck = null;
  S = load(); markSynced();
}
function localSnapshot(uid) {
  if (!uid || uid !== signedInUid || (localOwner && uid !== localOwner)) throw { code: 'records/identity' };
  if (P || tourOpen() || S.draft) throw { code: 'records/busy' };
  if (lost || newer || saveBad || dry) throw { code: 'records/local' };
  if (localStorage.getItem(KEY) !== lastRaw || (!localOwner && localStorage.getItem(accountKey(uid)) != null)) throw { code: 'records/conflict' };
  return { state: S, stamp: lastRaw };
}
const Account = BaroAccount.create({
  open: openSheet,
  linked: () => !!localOwner && localOwner === signedInUid,
  select(uid) {
    const changed = signedInUid !== uid;
    signedInUid = uid;
    const before = localOwner;
    switchProfile();
    if (before !== localOwner) { route(); void recoverDraft(); }
    else if (changed && !P && $('#settingsPanel')) route();
  },
  snapshot: localSnapshot,
  apply(uid, history, stamp) {
    if (localSnapshot(uid).stamp !== stamp) throw { code: 'records/conflict' };
    const next = S.demo ? Object.assign(fresh(), keepPrefs()) : { ...S };
    if (history) {
      const mine = new Set(next.history.map(entryKey));
      const imported = history.filter(e => !mine.has(entryKey(e)));
      // 가져온 과거 운동은 이 기기에서 공과 코인을 다시 지급하지 않는다.
      const g = next.golf || Golf.blank([], null);
      next.golf = { ...g, paid: [...new Set([...(g.paid || []), ...imported.map(entryKey)])] };
      next.history = history;
    }
    SC.rememberWeekGoal(next, today());
    const raw = JSON.stringify(next);
    try { localStorage.setItem(accountKey(uid), raw); } catch { throw { code: 'records/local' }; }
    switchProfile();
    S = next; lastRaw = raw; recCache = null; markSynced();
    route();
  }
});
const usage = Account.usage;
// 바로 투어(골프 게임)와 상태 공유
Golf.attach({
  state: () => S, save: () => save(), sound: () => S.sound, usage, caddieChanged, settingChanged,
  refresh: () => { tourClosed(); if (!P) route(); },
  toWorkout: () => {
    if (location.hash !== '#home') location.hash = '#home'; else route();
    window.scrollTo(0, 0);
    void usage.record('baro_tour_workout_selected');
  }
});
route();
Account.start();
setInterval(checkReminder, 30000);
checkReminder();
recoverDraft();
}

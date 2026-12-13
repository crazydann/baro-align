{
const SC = window.SC, Coach = window.Coach;
const { EX, GOALS, MINUTES, VIEWS, REGIONS, T, LEVELS, MODES } = SC;
const { fresh, planSec, makeEntry, okGender, okLevel, okMode } = SC; // 기록의 모양(만들기·옮기기·점검)은 session.js
const $ = s => document.querySelector(s);
const KEY = 'baro.v1', OLD_KEY = 'swingcore.v1'; // 옛 키는 읽기만 (한 번 옮기고 나면 새 키 사용)
const LOST_KEY = 'baro.lost'; // 읽을 수 없던 저장본의 원본 (덮어쓰기 전에 따로 남겨 둔다)
const RATE = [
  { d: -1, name: '쉬움', label: '다음엔 +10%' },
  { d: 0, name: '적당', label: '그대로' },
  { d: 1, name: '힘듦', label: '다음엔 −10%' },
  { d: 2, name: '못 끝냄', label: '다음엔 −20%' }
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
  return r;
}
// lastRaw 마지막으로 읽거나 쓴 저장 문자열 / synced 그때의 운동·체크 기록 열쇠(h · c)와 동작 구성·알림(p): 다른 탭이 그 사이 저장했는지, 이 탭에서 새로 생기거나 바뀐 것이 무엇인지 가려낸다
// lost 저장본을 읽지 못했다(원본은 LOST_KEY에) / newer 더 새 버전이 쓴 저장본이라 이 버전은 덮어쓰지 않는다 / saveBad 마지막 저장이 실패했다 / dry 저장 없이 그려 보기만
let lastRaw = null, synced = { h: new Set(), c: new Set(), p: {} }, lost = false, newer = false, saveBad = false, dry = false;
// 위쪽 알림 줄(renderTop)에 띄울 것: update 새 버전 준비됨 / notice 한 번 보고 닫는 알림 / lostSeen '읽지 못했어요'를 확인함
let update = false, notice = '', lostSeen = false;
let myT0 = 0; // 이 탭에서 가장 최근에 시작한 운동의 시작 시각 (임시 기록이 누구 것인지 가리는 데 쓴다)
const stash = raw => { try { localStorage.setItem(LOST_KEY, raw); } catch (e) {} };
const hasLost = () => { try { return localStorage.getItem(LOST_KEY) != null; } catch (e) { return false; } };
function load() {
  try {
    if (!localStorage.getItem(KEY) && localStorage.getItem(OLD_KEY)) { localStorage.setItem(KEY, localStorage.getItem(OLD_KEY)); localStorage.removeItem(OLD_KEY); }
  } catch (e) {}
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) {}
  lastRaw = raw;
  if (raw == null) return demo();
  const r = parse(raw);
  if (r) { // 모양이 틀려 뺀 기록이 있으면 원본을 남겨 두고 알린다
    if (r.dropped) { stash(raw); notice = `읽을 수 없는 기록 ${r.dropped}개는 빼고 열었어요 · 원본은 기록 탭 설정에서 내보낼 수 있어요`; }
    return r.state;
  }
  // 읽을 수 없는 저장본: 예시 기록으로 덮어쓰기 전에 원본을 따로 남긴다. 더 새 버전이 쓴 것이면 아예 덮어쓰지 않는다
  stash(raw);
  let v = 0; try { v = +JSON.parse(raw).v; } catch (e) {}
  if (v > 3) newer = true; else lost = true;
  return demo();
}
let S = load();
const entryKey = e => Golf.entryKey(e);
const markSynced = () => { synced = { h: new Set(S.history.map(entryKey)), c: new Set(S.checks.map(c => JSON.stringify(c))), p: { mode: S.mode, tip: S.tip, voice: S.voice } }; };
markSynced();
// 기록을 날짜·시각 순서 자리에 끼워 넣는다 (다른 탭의 기록과 합치거나 끊긴 운동을 되살릴 때)
function addEntry(list, e) {
  const i = list.findIndex(h => h.date > e.date || (h.date === e.date && (h.t || 0) > (e.t || 0)));
  if (i < 0) list.push(e); else list.splice(i, 0, e);
}
const tourOpen = () => { const g = $('#golf'); return !!g && !g.hidden; };
// 다른 탭(창)이 그 사이 저장했다: 그쪽 기록을 바탕으로, 이 탭에서 새로 생긴 운동·체크 기록만 얹는다. 설정은 방금 만진 이 탭 것.
// 동작 구성 · 한 번 보는 알림 · 음성 안내만은 이 탭에서 마지막으로 맞춘 뒤 바꿨을 때만 이 탭 것(SC.pick3): 운동 중이던 탭이 그 사이 다른 탭에서 고른 '일반'이나 닫은 알림을 되돌리지 않게,
// 그리고 음성 안내를 한 번 켜 주기만 한 탭(v7.1)이 다른 탭에서 끈 것을 되켜지 않게
// 투어는 그쪽 것(이 탭에서 투어를 열어 두었으면 이 탭 것): 어느 쪽이든 아직 지급 안 된 운동은 다음에 한 번만 지급된다
function mergeExt(raw) {
  const r = parse(raw); if (!r || r.state.demo) return; // 읽을 수 없거나 그쪽이 아직 예시 기록이면 이 탭 것으로
  const E = r.state;
  if (S.demo) { S = E; recCache = null; return; }
  const has = new Set(E.history.map(entryKey));
  for (const e of S.history) if (!synced.h.has(entryKey(e)) && !has.has(entryKey(e))) addEntry(E.history, e);
  const mine = S.checks.filter(c => !synced.c.has(JSON.stringify(c)));
  if (mine.length) E.checks = E.checks.filter(c => !mine.some(m => m.date === c.date)).concat(mine).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const golf = tourOpen() || !E.golf ? S.golf : E.golf;
  // 끊긴 운동의 임시 기록: 이 탭이 운동 중이면 이 탭 것, 아니면 그쪽 것을 그대로 둔다(그쪽 탭이 운동 중일 수 있다). 이 탭이 방금 지운 제 것이 되살아나지는 않게
  const draft = S.draft && S.draft.t0 === myT0 ? S.draft : E.draft && E.draft.t0 !== myT0 ? E.draft : null;
  const tip = SC.pick3(synced.p.tip, S.tip, E.tip), prefs = SC.prefsOf(S);
  delete prefs.golf; prefs.mode = SC.pick3(synced.p.mode, S.mode, E.mode); prefs.voice = SC.pick3(synced.p.voice, S.voice, E.voice);
  S = Object.assign(E, prefs, { notified: S.notified, prog: S.prog }, golf ? { golf } : {});
  if (draft) S.draft = draft; else delete S.draft;
  if (tip) S.tip = tip; else delete S.tip;
  recCache = null;
}
// 저장. 돌려주는 값: 저장됐으면 true. 바뀐 것이 없으면 쓰지 않는다(화면을 보기만 해도 다시 쓰는 일이 없게)
function save() {
  if (dry || newer) return false;
  try {
    const cur = localStorage.getItem(KEY);
    if (cur != null && cur !== lastRaw) mergeExt(cur);
    const raw = JSON.stringify(S);
    if (raw !== cur) localStorage.setItem(KEY, raw);
    lastRaw = raw; markSynced();
    if (saveBad) { saveBad = false; renderTop(); }
    return true;
  } catch (e) { if (!saveBad) { saveBad = true; renderTop(); } return false; }
}
// 예시 기록에서 내 기록으로: 설정·캐릭터·투어는 이어 간다 (운동 시작, '내 기록으로 시작', 첫 주간 체크가 모두 같은 목록)
const keepPrefs = () => SC.prefsOf(S);
function realStart() { if (S.demo) S = Object.assign(fresh(), keepPrefs()); }
// 바로 투어(골프 게임)와 상태 공유
Golf.attach({ state: () => S, save: () => save(), sound: () => S.sound, refresh: () => { tourClosed(); if (!P) route(); }, toWorkout: () => { if (location.hash !== '#home') location.hash = '#home'; else route(); window.scrollTo(0, 0); } });
let recCache = null;
// 목표 비중: 출생 연도로 나이에 맞춘 추천 비중 (모르면 기본 비중)
const target = () => SC.targetFor(S.profile.birth, new Date().getFullYear());
// 추천: 무엇을 넘기는지는 session.js(SC.recInput: 예시 기록이면 빈 기록으로, 동작 구성 · 난이도 · 나이에 맞춘 비중)
function rec(min) {
  const m = min || S.min;
  const k = [m, S.level, S.mode, S.demo, S.history.length, S.checks.length, today(), JSON.stringify(S.prog), JSON.stringify(S.profile)].join('|');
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
const pwrap = (fig, ex, at, ar) => (at === 'lrn' ? `<div class="pwrap" style="--ar:${(+ar).toFixed(3)}">${fig}${ex.lv !== 'easy' && ex.tp ? pcap(ex) : ''}<p class="lnow" aria-hidden="true"></p></div>`
  : `<div class="pwrap" style="--ar:${(+ar).toFixed(3)}"><button class="figb" id="figBtn" aria-label="${ex.name} 동작 · 단계별로 보기 (운동은 멈춰요)">${fig}</button><div class="pmeta">${pcap(ex)}<button class="figh" id="figBtn2" tabindex="-1" aria-hidden="true">단계별 보기<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></div><p class="pcue">${ex.cues[0]}</p></div>`);
// 그림 아래 표시: 이지와 버티기 운동은 ① 시작 자세 ② 동작. 가만히 버티는 동작(SC.figStays)은 ② 유지: 운동 중에는 그림이 끝 자세에 머물고 이 칸이 켜져 있다
// 보통·하드의 반복 운동은 템포를 '올리기 2초 · 멈춤 2초 · 내리기 4초'로 보여 주고 지금 구간을 밝힌다 (1초 미만 구간은 생략)
// 그림이 절반 속도로 움직이는 동안(천천히 · 새 동작의 준비)에는 초를 감추고 '천천히'라고 적는다(.half): 4초에 움직이는 그림 옆에 '2초'가 떠 있지 않게.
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
function figLive(cv, t, k, side, step = null, one = false) {
  if (!cv.clientWidth || !cv.clientHeight) return; // 자리가 없는 동안(닫히는 시트 등)에는 청하지 않는다: 그림 쪽이 false를 주어 막대 그림으로 바뀌는 일이 없게
  let ok = false;
  try { ok = !!window.PoseArt.paint(cv, { id: cv.dataset.ex, lv: cv.dataset.lv, gender: figGender(), kind: 'live', marks: step == null, dark: figDark(cv), side, step, still: one }, Math.round(t * 1000) / 1000, k); } catch (e) {}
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
function figRefresh(again) {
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
// 템포가 없는 운동(버티기)과 이지는 기존 4.4초 주기(SC.TP0): 시작 자세 멈춤 → 동작 → 끝에서 멈춤 → 돌아오기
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
    const side = play && P ? P.side : L && L.dataset.side ? 1 : 0; // 좌우 운동의 두 번째 쪽: 캐릭터 그림은 좌우를 뒤집어 보여 준다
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
    const ms = work ? (P.camMode && SC.figStays(ex.id, ex.lv) ? Math.max(P.at, P.in || 0) : P.at) : L ? (quiet ? 0 : (L._ms = (L._ms || 0) + dt * (slow ? 0.5 : 1))) : prep ? P.pat || 0 : ts;
    if (once && ms >= per) { lrnSet(L, L.querySelector('.lsteps [data-t]')); continue; } // 한 바퀴를 다 보여 줬다: 첫 단계(시작 자세)에서 멈춘다
    // 가만히 버티는 동작의 운동 중(stay): 시작 → 끝으로 한 번만 가고(held = 끝 자세에 닿았다) 그 자세에 머문다
    const stay = work && SC.figStays(ex.id, ex.lv), held = stay && SC.holdAt(ms, tp);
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
      if (L) lrnMark(L, quiet ? -1 : sg); // 익히기 화면: 지금 구간에 맞는 단계와 설명 줄을 밝힌다
    }
    const rn = w.querySelector('.rn');
    if (rn) { // 템포대로 했을 때 지금 몇 번째인지 (줄어든 움직임에서도 템포 칩과 함께 센다)
      const n = work && ex.tp ? SC.repsIn(ex.id, ex.lv, cur().sec) : 0;
      const txt = n ? Math.min(n, Math.floor(P.at / per * ex.per) + 1) + '/' + n : '';
      if (rn.textContent !== txt) { rn.textContent = txt; rn.hidden = !txt; }
    }
    // 캐릭터 그림: 같은 위치 t로 한 장. k = 안내 그림이 몇 바퀴째인지 (번갈아 하는 동작은 그림 쪽이 홀수 바퀴에 반대쪽을 보여 준다)
    // 같은 장이면 다시 그리지 않는다(figLive가 가려낸다 · 막대 그림은 data-ft)
    if (art) { figLive(el, t, quiet || flip || stay ? 0 : Math.floor(ms / per), side, null, quiet); continue; }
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
// 템포 표시(보통·하드의 반복 운동, 운동 중): 지금 구간 이름과 남은 초를 크게 (2~3m 떨어져서도 속도를 따라 하게).
// 그림을 가리지 않게 그림 밖에 둔다: 카메라가 켜져 있으면 카메라 위(#pTempo), 아니면 남은 시간 옆(#pTempo2). 둘 다 채워 두고 어느 쪽을 보일지는 style.css가 정한다
function updTempo() {
  const el = $('#pTempo'), el2 = $('#pTempo2'); if (!el || !el2) return;
  const ex = P && P.phase === 'work' ? curX() : null, on = !!ex && !!ex.tp && P.lv !== 'easy';
  if (el.hidden === on) el.hidden = el2.hidden = !on;
  if (!on) return;
  const [a, b, c, d] = ex.tp, T = a + b + c + d, lead = d * 0.75, u = (P.at / 1000) % T, e1 = lead + a, e2 = e1 + b, e3 = e2 + c;
  // [구간 이름, 남은 초]. 시작 자세에서 쉬는 구간이 1초보다 짧으면 곧 시작할 '가기'를 미리 보여 준다
  const rest = left => (d >= 1 ? ['멈춤', left] : [ex.mv[0], a]);
  const sg = u < lead ? rest(lead - u) : u < e1 ? [ex.mv[0], e1 - u] : u < e2 ? ['멈춤', e2 - u] : u < e3 ? [ex.mv[1], e3 - u] : rest(T - u + lead);
  const n = Math.max(1, Math.ceil(sg[1] - 1e-6)), h = sg[0] + n;
  if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = el2.innerHTML = `<b>${sg[0]}</b><i>${n}</i>`; }
}

/* ---------- 수평계 (골반 기울기) ---------- */
function level(c) {
  const off = !c || !c.wall ? 0 : { 1: 0, 2: -0.42, 3: -0.78 }[c.wall];
  const x = 170 + off * 92, dim = !c || !c.wall;
  const ticks = [-1, -0.5, 0, 0.5, 1].map(t => `<line x1="${170 + t * 92}" y1="${t === 0 ? 20 : 25}" x2="${170 + t * 92}" y2="${t === 0 ? 62 : 57}" class="tk${t === 0 ? ' c' : ''}"/>`).join('');
  return `<svg class="level" viewBox="0 0 340 96" role="img" aria-label="골반 기울기 수평계: ${dim ? '아직 체크 전' : ['', '중립에 가까움', '앞으로 조금 기울어짐', '앞으로 많이 기울어짐'][c.wall]}">
    <defs><linearGradient id="vl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9f78a"/><stop offset="1" stop-color="#b9d52a"/></linearGradient>
    <linearGradient id="fr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="fr1"/><stop offset="1" class="fr2"/></linearGradient></defs>
    <rect x="2" y="8" width="336" height="66" rx="12" fill="url(#fr)"/>
    <rect x="2" y="8" width="20" height="66" rx="8" class="cap"/><rect x="318" y="8" width="20" height="66" rx="8" class="cap"/>
    <rect x="60" y="22" width="220" height="38" rx="19" fill="url(#vl)" stroke="#8aa31a" stroke-width="1.5"/>
    ${ticks}
    <g opacity="${dim ? 0.35 : 1}"><ellipse cx="${x}" cy="41" rx="24" ry="12" fill="#fbfff0" stroke="#9cb522" stroke-width="1.2"/><ellipse cx="${x - 7}" cy="36" rx="9" ry="3.4" fill="#fff"/></g>
    <text x="64" y="90" class="lb">앞으로 (전방경사)</text><text x="170" y="90" text-anchor="middle" class="lb">중립</text><text x="276" y="90" text-anchor="end" class="lb">뒤로</text></svg>`;
}

/* ---------- 몸 지도 ---------- */
const SHAPES = {
  front: {
    shoulder: '<circle cx="30" cy="44" r="7"/><circle cx="70" cy="44" r="7"/>',
    abs: '<rect x="41" y="54" width="18" height="38" rx="4"/>',
    oblique: '<rect x="33" y="58" width="6" height="32" rx="3"/><rect x="61" y="58" width="6" height="32" rx="3"/>',
    hipflex: '<ellipse cx="42" cy="101" rx="6" ry="5"/><ellipse cx="58" cy="101" rx="6" ry="5"/>',
    quad: '<rect x="35" y="110" width="12" height="44" rx="5"/><rect x="53" y="110" width="12" height="44" rx="5"/>',
    forearm: '<rect x="18" y="80" width="9" height="28" rx="4"/><rect x="73" y="80" width="9" height="28" rx="4"/>'
  },
  back: {
    shoulder: '<circle cx="30" cy="44" r="7"/><circle cx="70" cy="44" r="7"/>',
    tspine: '<rect x="38" y="40" width="24" height="36" rx="5"/>',
    glute: '<ellipse cx="42" cy="100" rx="8" ry="8"/><ellipse cx="58" cy="100" rx="8" ry="8"/>',
    ham: '<rect x="35" y="112" width="12" height="42" rx="5"/><rect x="53" y="112" width="12" height="42" rx="5"/>',
    forearm: '<rect x="18" y="80" width="9" height="28" rx="4"/><rect x="73" y="80" width="9" height="28" rx="4"/>'
  }
};
const SIL = '<circle cx="50" cy="18" r="11"/><rect x="45" y="27" width="10" height="8"/><rect x="29" y="34" width="42" height="72" rx="12"/><rect x="18" y="38" width="10" height="72" rx="5"/><rect x="72" y="38" width="10" height="72" rx="5"/><rect x="34" y="98" width="14" height="100" rx="6"/><rect x="52" y="98" width="14" height="100" rx="6"/>';
function bodyMap(L) {
  const max = Math.max(1, ...Object.values(L));
  const fig = (side, dx) => `<g transform="translate(${dx} 0)"><g class="sil">${SIL}</g>${Object.entries(SHAPES[side]).map(([r, s]) => `<g class="rg" fill-opacity="${L[r] ? (0.25 + 0.75 * L[r] / max).toFixed(2) : 0}"><title>${REGIONS[r]}</title>${s}</g>`).join('')}<text x="50" y="214" text-anchor="middle">${side === 'front' ? '앞' : '뒤'}</text></g>`;
  return `<svg class="body" viewBox="0 0 210 220" role="img" aria-label="단련 부위 지도">${fig('front', 0)}${fig('back', 110)}</svg>`;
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
function releaseAudio() { try { if (ac) { ac.close(); ac = null; } } catch (e) {} Voice.stop(); }
// 전화·시리·화면 잠금·앱 전환 뒤에는 오디오가 멈춰 있다(iOS는 'interrupted', 그 밖에는 'suspended'). 소리를 내기 전, 운동 화면을 누를 때, 앱으로 돌아올 때 다시 켠다
function wakeAudio() { try { if (ac && ac.state !== 'running' && ac.state !== 'closed') { const p = ac.resume(); if (p && p.catch) p.catch(() => {}); } } catch (e) {} }
function beep(freq = 880, dur = 0.12) {
  if (!S.sound) return;
  try {
    if (!ac) { mixWithMusic(); ac = new (window.AudioContext || window.webkitAudioContext)(); }
    wakeAudio();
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
 *   세기(count): 구간 이름 · '둘, 셋' · '삼, 이, 일' · 인정된 횟수. 안내가 말하는 중이거나 기다리는 중이면 버린다(쌓아 두지 않는다 · 안내를 끊지 않는다).
 *     앞의 세는 말이 아직 안 끝났으면 0.3초(SC.CUE.LATE)까지만 기다렸다 말하고, 그보다 늦으면 버린다 → 세는 말이 밀려서 박자와 어긋나는 일이 없다
 * 아이폰 사파리에 맞춘 것:
 *   - 그 화면의 첫 말은 누르는 동작 안에서 바로 해야 그 뒤 타이머에서 하는 말도 소리가 난다 → 비어 있을 때의 say는 미루지 않고 그 자리에서 speak (운동 시작 · 음성 버튼)
 *   - cancel() 바로 뒤의 speak()는 소리가 안 나거나 끝났다는 신호가 안 온다 → cancel은 안내가 안내를 끊을 때와 멈출 때(일시정지 · 나가기 · 화면이 가려짐)만 쓰고, 그 뒤 0.25초는 말하지 않는다
 *   - 끝났다는 신호(end · error)가 안 올 수 있다 → '말하는 중'은 직접 세고, 말의 길이 어림(SC.sayMs)만큼 지나면 끝난 것으로 본다 (speechSynthesis.speaking은 믿지 않는다)
 *   - 속도는 세는 말 1.1 · 안내 1 (아이폰은 2가 이미 가장 빠른 속도다). 언어는 늘 ko-KR, 한국어 목소리가 목록에 있으면 그것으로
 * 음성 안내가 꺼져 있거나 말하기 기능이 없으면 아무 일도 하지 않는다 (오류도 기록도 없다) */
const Voice = (() => {
  // cur 지금 말하는 것 { u, guide 안내인가, t 끝난 것으로 볼 타이머 } / wait 기다리는 안내(하나뿐: 새것이 앞의 것을 대신한다) / pend 잠깐 기다리는 세는 말(하나뿐)
  // quiet cancel 뒤 말하지 않는 시간의 끝 / used 이 화면에서 한 번이라도 말했는가
  let ko = null, cur = null, wait = null, pend = null, quiet = 0, used = false, cut = false, drainT = 0, graceT = 0;
  const keep = new Set(); // 말이 끝날 때까지 붙들어 둔다 (먼저 치워지면 끝났다는 신호가 안 오는 브라우저가 있다)
  const syn = () => { try { return window.speechSynthesis || null; } catch (e) { return null; } };
  const can = () => !!S.voice && !!syn() && typeof window.SpeechSynthesisUtterance === 'function';
  const now = () => performance.now();
  function pick() { try { const v = syn().getVoices().filter(x => /^ko([-_]|$)/i.test(x.lang || '')); ko = v.find(x => x.localService) || v[0] || null; } catch (e) {} }
  function done(me) { if (cur !== me) return; clearTimeout(me.t); keep.delete(me.u); cur = null; drain(); }
  function utter(text, guide, rate) {
    let me = null;
    try {
      if (!ko) pick();
      const u = new SpeechSynthesisUtterance(text); u.lang = 'ko-KR'; if (ko) u.voice = ko; u.rate = rate;
      me = cur = { u, guide, t: 0 };
      u.onend = u.onerror = () => done(me);
      keep.add(u);
      // 끝났다는 신호가 안 와도: 세는 말은 어림한 길이만큼, 안내는 넉넉히(어림의 1.3배 + 0.7초) 지나면 끝난 것으로 본다
      me.t = setTimeout(() => done(me), guide ? SC.sayMs(text, rate) * 1.3 + 700 : SC.sayMs(text, rate) + 150);
      if (cut) { cut = false; try { syn().resume(); } catch (e) {} }
      syn().speak(u); used = true;
      return true;
    } catch (e) { if (me) done(me); return false; }
  }
  // 말할 차례가 됐으면 말한다: 기다리던 안내가 먼저, 없으면 잠깐 기다리던 세는 말(늦지 않았을 때만)
  function drain() {
    clearTimeout(drainT);
    if (cur) return;
    const gap = quiet - now();
    if (gap > 0) { drainT = setTimeout(drain, gap + 10); return; }
    if (wait) { const w = wait, t = typeof w.text === 'function' ? w.text() : w.text; wait = null; if (t) return void utter(t, true, w.rate); } // 말은 함수로 줄 수도 있다: 실제로 말하게 된 때에 정한다
    if (pend) { const p = pend; pend = null; if (now() - p.due <= p.tol) utter(p.text, false, SC.CUE.RATE); }
  }
  // 말하던 것을 끊는다. 그 뒤 0.25초는 말하지 않는다
  function hush() {
    if (cur) { clearTimeout(cur.t); keep.delete(cur.u); cur = null; }
    if (!used) return;
    try { syn().cancel(); } catch (e) {}
    quiet = now() + 250; cut = true;
  }
  return {
    // 안내. rate를 주지 않으면 보통 속도. grace(ms)를 주면 말하던 안내가 그 안에 끝나기를 기다렸다가, 안 끝나면 그때 끊는다 (곧 끝날 안내를 마지막 글자에서 자르지 않게)
    // text는 글자이거나, 실제로 말하게 된 때에 글자를 돌려주는 함수(빈 글자면 말하지 않는다)
    say(text, rate = 1, grace = 0) {
      if (!can() || !text) return;
      pend = null; clearTimeout(graceT);
      const me = cur;
      if (me && me.guide) { if (grace > 0) graceT = setTimeout(() => { if (cur === me) { hush(); drain(); } }, grace); else hush(); }
      wait = { text, rate }; drain();
    },
    // 세는 말. late = 말할 때에서 이미 지난 시간(ms), tol = 이만큼까지는 늦어도 말한다. 돌려주는 값: 말했거나 곧 말하면 true, 버렸으면 false
    // 안내가 말하는 중이면 버린다. 조금 늦어도 되는 말(tol을 넉넉히 준 것: 인식된 순간의 '삼' · 인정된 횟수)만 그 안내가 곧 끝나는지 기다려 본다
    count(text, late = 0, tol = SC.CUE.LATE) {
      if (!can() || !text || late > tol || wait || (cur && cur.guide && tol <= SC.CUE.LATE)) return false;
      if (!cur && now() >= quiet) return utter(text, false, SC.CUE.RATE);
      pend = { text, due: now() - late, tol }; drain();
      return true;
    },
    // 멈춘다: 일시정지 · 단계별 보기 · 음성 안내를 끔 · 운동이 끝남 · 화면이 가려짐
    stop() { wait = pend = null; clearTimeout(drainT); clearTimeout(graceT); hush(); },
    // 지금 아무 말도 하지 않고 기다리는 말도 없는가
    idle: () => !cur && !wait && !pend && now() >= quiet,
    init() { try { const s = syn(); if (!s) return; pick(); if (s.addEventListener) s.addEventListener('voiceschanged', pick); } catch (e) {} }
  };
})();
Voice.init();
const say = text => Voice.say(text);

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

/* ---------- 온/오프라인 ---------- */
let offlineReady = 'checking';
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
  if (!P && !tourOpen() && location.hash === '#stats' && $('#sheet').hidden) route(); // 설정의 '오프라인 사용' 줄을 방금 확인한 값으로
}
/* 위쪽 알림 줄(#warn): 한 번에 하나만, 급한 것부터.
 * newer 더 새 버전의 저장본 / saveBad 저장 실패 / lost 저장본을 읽지 못함 / update 새 버전 준비됨 / notice 한 번 보고 닫는 알림 */
function renderTop() {
  $('#demo').hidden = !S.demo;
  const w = $('#warn'); if (!w) return;
  const m = newer ? ['더 새 버전에서 쓴 기록이에요 · 앱을 완전히 닫았다가 다시 열어 주세요', '']
    : saveBad ? ['저장하지 못했어요 · 기록 탭에서 백업을 내보내 주세요', '']
    : lost && !lostSeen ? ['저장된 기록을 읽지 못했어요 · 원본은 기록 탭 설정에서 내보낼 수 있어요', '<button id="warnOk">확인</button>']
    : update ? ['새 버전이 준비됐어요', '<button id="reloadApp">다시 열기</button>']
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
// rest: 세트 사이 휴식이 그 난이도의 값과 다른 운동(단순 구성의 버티기 · 힘들다고 한 동작이 많을 때)은 그 초도 적는다 (루틴 시트에서만)
const stepInfo = (h, rest) => { const ex = EX[h.id]; return `${h.sets > 1 ? h.sets + '세트 × ' : ''}${h.sec}초${ex.sides ? ' 좌우' : ''}${rest && h.rest && h.sets > 1 ? ` · 휴식 ${h.rest}초` : ''}`; };
/* 새 동작: 끝까지 한 적이 2번 미만인 동작(그 난이도의 변형 기준, 세는 법은 session.js의 '새 동작'). 예시 기록은 내가 한 운동이 아니므로 세지 않는다 */
const myHist = () => (S.demo ? [] : S.history);
// 이 루틴의 계획 시간: est 루틴 시간 · extra 새 동작의 긴 준비로 더 걸리는 시간(초) · fresh 새 동작 id들 · first 그 가운데 처음 하는 동작 수 · changed 달라진 점이 있는 동작
const planOf = r => SC.planned(myHist(), r.steps, r.level);
const newTag = on => (on ? '<i class="nt">새 동작</i>' : '');
// 아는 동작인데 이 난이도에서 하는 법이 달라졌다(session.js의 '달라진 점'): 새 동작보다 옅은 표시
const chTag = on => (on ? '<i class="nt ch">달라진 점</i>' : '');
// 루틴 요약 줄: 시간 · 가짓수와 동작 구성(단순 · 일반). 새 동작이 있으면 준비가 길어져 더 걸리는 시간을 그 아래에 적는다
// (위의 'N분'은 익히기 덤을 뺀 루틴 시간이다: 고른 시간 ±3%의 약속은 그 값에 대한 것)
// 홈의 카드(home)에서는 그 줄이 '새 동작 미리 익히기'로 가는 버튼이다: '시작'만 누르는 사람도 익히기를 지나치지 않게. 루틴 시트에는 따로 칸이 있어 글만 적는다
const recMeta = (r, pl = planOf(r), home) => `<div class="meta"><span>${Math.round(r.est / 60)}분</span><span>${r.steps.length}가지 동작 · ${MODES[okMode(r.mode)].name}</span></div>${!pl.extra ? '' : home
  ? `<button class="xtra" data-learn="0" data-from="home"><b>새 동작 ${pl.fresh.length}개 미리 익히기</b><span>준비가 길어 ${SC.durText(pl.extra)}쯤 더 걸려요</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>`
  : `<p class="xtra">새 동작이 있어 ${SC.durText(pl.extra)}쯤 더 걸려요</p>`}`;
// 쓰던 사람이 v7을 처음 열었을 때 홈에 한 번 보이는 알림(S.tip): 동작 구성이 단순으로 바뀌었고 어디서 되돌리는지.
// 여기서 바로 되돌릴 수도 있다(설정의 그 칸은 기록 탭의 한참 아래에 있다). '확인'을 누르거나, 되돌리거나, 설정에서 직접 고르면 사라진다
const tipNote = () => (S.tip === 'mode' && !S.demo ? `<div class="tipn" role="status"><p><b>동작 가짓수를 줄였어요</b>쉬운 기본 동작 몇 가지를 반복해요. 나중에 바꾸려면 기록 탭 설정의 '동작 구성'에서 골라요.</p><div class="tipb"><button class="btn ghost" id="tipFull">일반으로 되돌리기</button><button class="btn ghost" id="tipOk">확인</button></div></div>` : '');
// 난이도 3칸 선택: 홈·루틴 시트·운동 안내 어디서 바꿔도 같은 설정(S.level)이 바뀐다
const lvSeg = (extra = '') => `<div class="seg lv" role="radiogroup" aria-label="난이도">${SC.LEVEL_KEYS.map(l => `<button ${rad(l === S.level)} data-lv="${l}"${extra}>${LEVELS[l].name}</button>`).join('')}</div>`;
// 난이도 설명 한 줄: 무엇이 달라지는지 + 바로 투어 성장 배율(이지 ×0.85 · 보통 ×1 · 하드 ×1.15, 숫자는 golf.js의 LVMUL)
// 난이도가 생기기 전(v5까지)의 기록이 있는 사람에게는 이지가 예전 그 강도임을 알려 준다 (기본이 보통으로 바뀌어 전보다 세게 느껴지므로)
// 휴식은 그 난이도의 기본값이 아니라 지금 추천된 루틴의 값을 적는다: 단순 구성은 버티기 뒤에 더 쉬고, 힘들었던 동작이 많으면 모든 동작에서 더 쉰다
// (줄에는 '휴식 10초'인데 루틴의 모든 줄이 '휴식 20초'인 일이 없게). 세트가 둘 이상인 운동들의 값이 모두 같으면 '휴식 20초', 다르면 '휴식 20~25초'
const restText = r => { const v = r.steps.filter(h => h.sets > 1).map(h => SC.restIn(h, r.level)), a = Math.min(...v), b = Math.max(...v); return !v.length ? '' : a === b ? `휴식 ${a}초` : `휴식 ${a}~${b}초`; };
const lvDesc = lv => { const r = rec(), rt = SC.lvKey(r.level) === lv ? restText(r) : ''; return `${rt ? LEVELS[lv].desc.replace(/휴식 \d+초/, rt) : LEVELS[lv].desc} · 성장 ×${Golf.LVMUL[lv]}${lv === 'easy' && S.history.some(h => !h.lv) ? ' · 예전과 같은 강도' : ''}`; };
const lvPick = () => `${lvSeg()}<p class="lvd">${lvDesc(S.level)}</p>`;
const lvTag = lv => `<i class="lvb ${SC.lvKey(lv)}">${LEVELS[SC.lvKey(lv)].name}</i>`;
const xName = (id, lv) => SC.exAt(id, lv).name; // 그 난이도에서의 이름 (변형 동작이면 변형 이름)
const gTag = id => `<span class="gt ${EX[id].goal}">${GOALS[EX[id].goal]}</span>`;
const vTag = id => `<span class="vt">${VIEWS[EX[id].view]}</span>`;
const mixBar = r => { // 목적별 실제 운동 시간 비율 (막대 안에 글자를 넣지 않고 아래에 범례)
  const G = SC.goalSec({ holes: r.steps.map(h => ({ ...h, d: 0 })) }), t = sum(Object.values(G)) || 1;
  const pc = GKEYS.map(g => [g, Math.round(G[g] / t * 100)]).filter(x => x[1] > 0);
  return `<div class="mix" role="img" aria-label="목적 비율 ${pc.map(([g, v]) => GOALS[g] + ' ' + v + '%').join(', ')}">${pc.map(([g, v]) => `<i class="${g}" style="flex:${v}"></i>`).join('')}</div>
    <div class="mixl">${pc.map(([g, v]) => `<span><i class="${g}"></i>${GOALS[g]} <b>${v}%</b></span>`).join('')}</div>`;
};

// 카메라 모드 스위치 (홈 카드·루틴 시트 공통, S.cam): 시작할 때 정하고 운동 중에는 켤 수 없다.
// 켜면 무엇이 달라지는지(바른 자세만 인정 → 인정된 만큼 바로 투어 코인)와 되돌릴 수 없다는 점을 한 줄로
const camSwitch = id => `<div class="camset"><span>카메라 코치<small id="${id}D">${S.cam ? '바른 자세만 인정 · 인정된 만큼 코인' : '켜면 코인도 받아요 · 시작한 뒤엔 못 켜요'}</small></span><button class="sw" role="switch" id="${id}" aria-checked="${S.cam}" aria-label="카메라 코치" aria-describedby="${id}D"></button></div>`;
// 시작 버튼: 카메라 모드로 시작하는지 버튼에서도 보이게 (시작한 뒤에는 바꿀 수 없으므로)
const startBtn = () => `<button class="btn big" data-start>${S.cam ? '카메라로 시작' : '시작'}</button>`;

/* ---------- 홈 ---------- */
// 주간 목표: 일정에 정한 요일 수(없으면 3회)를 목표로 링을 채움 + 이번 주 요일별 점
const weekGoal = () => Math.max(1, S.plan.days.length || 3);
function weekCard() {
  const n = weekRounds(), g = weekGoal(), C = 2 * Math.PI * 34, pct = Math.min(1, n / g);
  const done = workDays(), mon = (new Date().getDay() + 6) % 7;
  const dots = ['월', '화', '수', '목', '금', '토', '일'].map((d, i) => { const k = ymd(dayOff(i - mon)), on = done.has(k); return `<span class="${on ? 'on' : ''}${i === mon ? ' now' : ''}"><i></i>${d}<em class="sr">${on ? ' 운동함' : ''}</em></span>`; }).join('');
  return `<section class="card week"><div class="wring"><svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="34" class="bg"/><circle cx="40" cy="40" r="34" class="fg" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - pct)).toFixed(1)}"/></svg><b>${n}<small>/${g}</small></b></div>
    <div class="wtxt"><small>이번 주 목표</small><b>${n >= g ? '달성했어요' : `${g - n}일 남았어요`}</b><span>${streak()}일 연속 · ${weekMin()}분</span></div>
    <div class="wdots">${dots}</div></section>`;
}
function nextCard() {
  const n = nextAt(S.plan, new Date()), r = reminder();
  if (!n) return `<section class="next"><div><small>다음 운동</small><h3>일정 없음</h3></div><div class="acts"><button class="btn" data-plan>일정 정하기</button></div></section>`;
  if (r) return `<section class="next hot"><div><small>${r.state === 'now' ? '지금 운동 시간이에요' : untilText(r.n - new Date()) + ' 시작'}</small><h3>${minLabel(S.plan.min)} 루틴이 준비됐어요</h3><p>${dayLabel(r.n)}</p></div><div class="acts"><button class="btn" data-planstart>바로 시작</button></div></section>`;
  return `<section class="next"><div><small>다음 운동 · ${untilText(n - new Date())}</small><h3>${dayLabel(n)} · ${minLabel(S.plan.min)}</h3><p>${S.plan.days.map(d => DAYS[d]).join('·')} ${S.plan.time}</p></div><div class="acts"><button class="btn ghost" data-plan>변경</button></div></section>`;
}
function homeView() {
  const c = lastCheck(), first = S.checks[0], idx = SC.alignIndex(c), sc = SC.checkScores(c);
  const d0 = first && first !== c ? SC.alignIndex(first) : null;
  const r = rec(), wk = regionLoad(ago(6), today());
  const now = new Date();
  return `
  <div class="hello"><small>${now.getMonth() + 1}월 ${now.getDate()}일 ${DAYS[now.getDay()]}요일</small><h1>${now.getHours() < 11 ? '좋은 아침이에요' : now.getHours() < 18 ? '오늘도 바르게' : '오늘 하루 정리해요'}</h1></div>
  <section class="hero">
    <div class="idx"><div><small>정렬 지수</small><b>${idx ?? '–'}</b>${idx != null && d0 != null ? `<span class="${idx >= d0 ? 'up' : 'down'}">${md(first.date)}보다 ${idx >= d0 ? '+' : ''}${idx - d0}</span>` : ''}</div>
      <div class="gs">${GKEYS.map(g => `<div><span>${GOALS[g]}</span><i><em class="${g}" style="width:${sc[g] || 0}%"></em></i><b>${sc[g] ?? '–'}</b></div>`).join('')}</div></div>
    ${level(c)}
    ${checkDue() ? `<button class="checkcta" data-check>${c ? '주간 체크하기' : '1분 주간 체크로 시작'}</button>` : `<p class="cap">다음 체크 ${md(SC.shift(c.date, 7))}</p>`}
  </section>
  <section class="today">
    <h2>오늘 몇 분 할까요?</h2>
    ${tipNote()}
    ${timeSeg(S.min)}
    ${lvPick()}
    <div class="rec">
      <div class="rh"><small>오늘의 추천 루틴</small><h3>${GOALS[r.focus]} 중심</h3>
        ${recMeta(r, planOf(r), true)}</div>
      ${mixBar(r)}
      <div class="strip">${r.steps.map((h, i) => `<div>${poseFig(h.id, false, r.level)}<span>${i + 1}. ${xName(h.id, r.level)}</span></div>`).join('')}</div>
      <details class="whyd"><summary>이렇게 짠 이유</summary><ul class="why">${r.reasons.map(x => `<li>${x}</li>`).join('')}</ul></details>
      ${camSwitch('camQuick')}
      <div class="go2"><button class="btn ghost" data-routine>자세히</button>${startBtn()}</div>
    </div>
  </section>
  ${nextCard()}
  ${weekCard()}
  <section class="card"><h2>이번 주 단련 부위</h2>
  <div class="bm">${bodyMap(wk)}<div><p class="lead">${Object.keys(wk).length ? '<b>' + topRegions(wk).join(' · ') + '</b>' : '아직 이번 주 기록이 없어요.'}</p><a class="more" href="#stats">기록 자세히</a></div></div></section>
  <p class="note">통증이 있으면 바로 멈추세요. 의료 조언이 아니에요.</p>`;
}
function goalWeek() {
  const G = goalLoad(ago(6), today()), t = sum(Object.values(G)), tg = target();
  if (!t) return '';
  return `<div class="gw">${GKEYS.map(g => `<div><span>${GOALS[g]}</span><i><em class="${g}" style="width:${G[g] / t * 100}%"></em><s style="left:${tg.t[g] * 100}%"></s></i><b>${Math.round(G[g] / t * 100)}%</b></div>`).join('')}</div>`;
}

/* ---------- 루틴 ---------- */
// 오늘 루틴 전체 순서 (홈의 '자세히'에서 아래로부터 올라오는 시트)
function routineSheet(restore) {
  const r = rec(), lv = r.level, pl = planOf(r), nw = pl.fresh;
  openSheet(`<button class="close" data-close aria-label="닫기">닫기</button>
  <div class="rh"><small>오늘의 추천 루틴</small><h3>${GOALS[r.focus]} 중심</h3>
    ${recMeta(r, pl)}</div>
  ${lvPick()}
  ${camSwitch('camSheet')}
  ${mixBar(r)}
  <details class="whyd"><summary>이렇게 짠 이유</summary><ul class="why">${r.reasons.map(x => `<li>${x}</li>`).join('')}</ul></details>
  ${nw.length ? `<div class="lrnc"><p>${pl.first ? '<b>처음 하는 동작이 있어요</b>시작하기 전에 그림으로 한 번 보고 가요.' : '<b>아직 낯선 동작이 있어요</b>시작 전에 그림으로 한 번 더 봐요.'}</p><button class="btn ghost" data-learn="0" data-from="routine">새 동작 ${nw.length}개 미리 익히기</button></div>` : ''}
  <ol class="steplist">${r.steps.map((h, i) => `<li><button class="sitem" data-ex="${h.id}" data-back="routine"><span class="no">${i + 1}</span>${poseFig(h.id, false, lv)}<div><b>${xName(h.id, lv)}</b><span>${stepInfo(h, true)}</span>${lv === 'easy' ? '' : `<span class="rp">${SC.repText(h.id, lv, h.sec)}</span>`}<span>${gTag(h.id)}${newTag(nw.includes(h.id))}${chTag(pl.changed.includes(h.id))}</span></div><span class="info" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></span></button></li>`).join('')}</ol>
  <div class="go2 stick">${startBtn()}</div>`, restore ? routineTop : 0);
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
// side: 운동 중 좌우 운동의 두 번째 쪽에서 열었으면 1 (캐릭터 그림을 그쪽으로 뒤집어 보여 준다)
// 줄어든 움직임(기기 설정)에서는 그림이 저절로 움직이지 않는다: 첫 단계(시작 자세)를 골라 둔 채로 열고, '한 번 움직여 보기'를 누르면 한 바퀴만 보여 준다
function lrnView(id, lv, side) {
  const ex = SC.exAt(id, lv), g = guideOf(id, lv), calm = still.matches && g.steps.length > 0, s0 = g.steps[0];
  const chip = (x, i) => { const nm = SC.stepName(g.steps, i); return `<button ${rad(calm && !i)} data-lstep="${i}" data-t="${x.t}" data-cue="${x.cue}"${g.own ? ` data-dot="${x.i}"` : ''}${nm ? '' : ` aria-label="${i + 1}단계"`}><i>${i + 1}</i>${nm}</button>`; };
  return `<div class="lrn" data-ex="${id}" data-lv="${ex.lv}"${lrnSlow ? ' data-slow="1"' : ''}${side ? ' data-side="1"' : ''}${calm ? ` data-step="0" data-t="${s0.t}"${g.own ? ` data-dot="${s0.i}"` : ''}` : ''}>
    <div class="pv">${poseFig(id, 'lrn', lv)}</div>
    <div class="seg lsteps" style="--n:${g.steps.length}" role="radiogroup" aria-label="단계별 보기">${g.steps.map(chip).join('')}<button ${rad(!calm)} data-lstep="go">${still.matches ? '한 번 움직여 보기' : '움직여 보기'}</button></div>
    <button class="lslow" role="switch" data-lslow aria-checked="${lrnSlow}" aria-label="천천히 보기 (절반 속도)"><small>${still.matches ? '단계를 눌러 자세를 봐요' : '단계를 누르면 그 자세에서 멈춰요'}</small><span>천천히</span><i class="sw" aria-hidden="true"></i></button>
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
    <div class="go2 stick">${i ? `<button class="btn ghost" data-learn="${i - 1}">이전</button>` : ''}${last ? startBtn() : `<button class="btn big" data-learn="${i + 1}">다음</button>`}</div>`);
  announce(`새 동작 ${ids.length}개 가운데 ${i + 1}번째 · ${e.name}`);
}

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
function libFill() { const b = $('#libBody'); if (!b) return; b.innerHTML = libOpen ? libBody() : ''; figScan(); }
// 운동 안내: 지금 난이도 기준. 위의 3칸으로 난이도를 바꾸면 그 난이도에서 달라지는 것(변형·템포·요령)을 바로 볼 수 있다
function exSheet(id, back) {
  const lv = S.level, e = SC.exAt(id, lv), step = back ? rec().steps.find(h => h.id === id) : null;
  const sec = step ? step.sec : SC.holdSec(id, lv, S.prog[id] || 1); // 루틴에서 열었으면 그 루틴의 시간, 아니면 내 체감 배율 기준
  // 순서: 그림 → 단계 → 설명 → (흔한 실수) → 나머지(반복·폰 위치·왜 하는지·근거)
  openSheet(`${back ? '<button class="back" data-routine aria-label="루틴으로"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>루틴</button>' : ''}<button class="close" data-close aria-label="닫기">닫기</button>
    ${gTag(id)}${vTag(id)}${newTag(!!step && SC.isNew(myHist(), id, lv))}${chTag(!!step && SC.isChanged(myHist(), id, lv))}<h2 style="margin:8px 0 0">${e.name}</h2>${e.variant ? `<p class="vof">${e.base} · ${LEVELS[lv].name} 변형</p>` : ''}
    ${lvSeg(` data-ex="${id}"${back ? ' data-back="routine"' : ''}`)}
    ${lrnView(id, lv)}
    <p class="reps"><b>${SC.repText(id, lv, sec)}</b></p>
    <div class="cgrow">${camGuide(id)}<p>${camText(id)}</p></div>
    <p class="note" style="margin-top:4px">${e.why}</p>
    ${e.ev ? `<p class="ev"><span class="evl ${e.ev.lv}">근거 ${e.ev.lv} · ${SC.EV_LV[e.ev.lv]}</span> ${e.ev.t}</p>` : ''}
`);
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
  try { t = Golf.summary(); } catch (e) {} // 투어 쪽 오류가 기록 탭(백업·불러오기·지우기)을 막지 않게
  if (!t) return '';
  // v6: 예상 타수·코인·주말 대회 상태 (골프 쪽이 그 값을 줄 때만)
  const c = t.comp && typeof t.comp === 'object' ? t.comp : null;
  const comp = !c ? '' : c.state === 'playing' ? '주말 대회 진행 중' : c.state === 'done' ? '주말 대회 완료' : c.open ? '주말 대회 열림' : '';
  const more = [Number.isFinite(t.exp) ? `예상 ${t.exp}타` : '', Number.isFinite(t.coins) ? `코인 ${t.coins}개` : ''].filter(Boolean).join(' · ');
  const rs = Golf.resumeOf(t.round); // 투어 홈의 '이어하기 · N번 홀'과 같은 값 (넣고 나온 홀은 다음 홀, 18홀을 다 쳤으면 결과 보기)
  return `<button class="card tour" data-golf><span><small>바로 투어${comp ? `<i class="cmp${c.state === 'done' ? ' done' : ''}">${comp}</i>` : ''}</small><b>${rs ? (rs.done ? '라운드 결과 보기' : `${rs.hole}번 홀 이어하기`) : '골프 라운드'}</b><em>공 ${t.balls}개${t.best ? ` · 베스트 ${t.best}타` : ''}${t.holes ? ` · 누적 ${t.holes}홀` : ''}</em>${more ? `<em>${more}</em>` : ''}</span><i aria-hidden="true">⛳</i></button>`;
}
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
  const byDate = {};
  for (const h of S.history) if (didWork(h)) { const g = SC.goalSec(h); byDate[h.date] = GKEYS.slice().sort((a, b) => g[b] - g[a])[0]; }
  const start = -27 - ((dayOff(-27).getDay() + 6) % 7), cells = [];
  for (let i = start; i <= 0; i++) { const d = dayOff(i), k = ymd(d); cells.push(`<div class="${byDate[k] || ''}${i === 0 ? ' today' : ''}">${d.getDate()}</div>`); }
  const ch = S.checks.slice(-8);
  return `<h1 style="margin-top:14px">기록</h1>
  <section class="card"><h2>정렬 지수 추세</h2>
  ${ch.length ? `<div class="trend">${ch.map(c => { const v = SC.alignIndex(c), s = SC.checkScores(c); return `<div><b>${v}</b><span class="tri">${GKEYS.map(g => `<i class="${g}" style="height:${s[g] || 0}%"></i>`).join('')}</span><small>${md(c.date)}</small></div>`; }).join('')}</div>
  <div class="legend">${GKEYS.map(g => `<span><i class="${g}"></i>${GOALS[g]}</span>`).join('')}</div>` : '<p class="note">주간 체크를 하면 정렬 지수가 쌓여요.</p>'}
  <button class="btn ghost" data-check style="margin-top:12px">주간 체크하기</button>
  <details class="how"><summary>정렬 지수는 어떻게 계산하나요?</summary><p>주간 체크 세 가지(벽 테스트 = 골반 정렬, 앉아서 회전 = 유연성, 골반 말고 플랭크 = 하체·코어)를 각각 좋음 90 · 보통 65 · 부족 35점으로 바꿔 평균 낸 값이에요. 자가 체크라 대략적인 추세로 봐 주세요.</p></details>
  </section>
  ${tourCard()}
  <div class="nums">
    <div><b>${streak()}일</b><span>연속 운동</span></div>
    <div><b>${S.history.filter(didWork).length}회</b><span>총 운동</span></div>
    <div><b>${weekMin()}분</b><span>이번 주</span></div>
  </div>
  <section class="card"><h2>목적별 비중 · 이번 주</h2>
  ${goalWeek() || '<p class="note">이번 주 기록이 없어요.</p>'}
  </section>
  <section class="card"><h2>단련 부위 · 이번 주 vs 지난주</h2>
  <div class="bm bmb">${bodyMap(wk)}<div class="bars rg">${Object.keys(REGIONS).map(r => `<div><span>${REGIONS[r]}</span><span class="pair"><i style="width:${(wk[r] || 0) / maxR * 100}%"></i><i class="prev" style="width:${(prev[r] || 0) / maxR * 100}%"></i></span><em>${Math.round((wk[r] || 0) / 60)}분</em></div>`).join('')}
    <div class="legend"><span><i style="background:var(--hot)"></i>이번 주</span><span><i style="background:var(--line)"></i>지난주</span></div></div></div>
  </section>
  <section class="card"><h2>자세 점수 추세</h2>
  ${recent.some(h => formOf(h) != null) ? `<div class="fbars">${recent.map(h => { const f = formOf(h); return `<div><i style="height:${f || 2}%" class="${f == null ? 'none' : f >= 85 ? 'g' : f >= 60 ? 'm' : 'b'}"></i><b>${f ?? '–'}</b><small>${md(h.date).replace(/^0/, '')}</small></div>`; }).join('')}</div>` : '<p class="note">카메라 코치를 켜고 운동하면 자세 점수가 쌓여요.</p>'}
  </section>
  <section class="card"><h2>최근 운동</h2>
  <div class="rounds">${S.history.slice(-6).reverse().map(h => { const f = formOf(h), g = SC.goalSec(h), top = GKEYS.slice().sort((a, b) => g[b] - g[a])[0]; return `<div><div><b>${md(h.date)} · ${minLabel(h.min)} · ${GOALS[top]} 중심</b><span>${LEVELS[SC.lvKey(h.lv)].name} · ${topRegions(h.load).join(' · ') || '–'}</span></div><div class="sc2"><b>${h.holes.filter(x => x.d < 2).length}/${h.holes.length}</b><span>${!h.holes.some(x => x.d < 2) ? '건너뜀' : h.partial || h.cut ? '중간 종료' : h.cam ? '카메라 인정 ' + Math.round((h.vr || 0) * 100) + '%' : f != null ? '자세 ' + f + '점' : '완료'}</span></div></div>`; }).join('') || '<p class="note">아직 운동 기록이 없어요.</p>'}</div>
  </section>
  <section class="card"><h2>운동별 기록</h2>
  <div class="scroll"><table class="extbl"><thead><tr><th>운동</th><th>횟수</th><th>시간</th><th>최고<br>자세</th><th>시간<br>배율</th></tr></thead>
  <tbody>${perRows.map(([id, r]) => `<tr><td>${EX[id].name}</td><td>${r.n}회</td><td>${Math.round(r.sec / 60)}분</td><td>${r.best ?? '–'}</td><td>×${S.prog[id] || 1}</td></tr>`).join('')}</tbody></table></div>
  </section>
  <section class="card"><h2>최근 4주</h2>
  <div class="cal">${['월', '화', '수', '목', '금', '토', '일'].map(d => `<div class="hd">${d}</div>`).join('')}${cells.join('')}</div>
  <div class="legend">${GKEYS.map(g => `<span><i class="${g}"></i>${GOALS[g]} 중심</span>`).join('')}</div>
  </section>
  <section class="card"><h2>설정</h2>
  <div class="set"><span>동작 구성<small class="st" id="modeD">${MODES[S.mode].desc}</small></span><div class="seg gen" role="radiogroup" aria-label="동작 구성" aria-describedby="modeD">${Object.keys(MODES).map(k => `<button ${rad(S.mode === k)} data-mode="${k}">${MODES[k].name}</button>`).join('')}</div></div>
  <div class="set"><span>출생 연도<small class="st">${S.mode === 'simple' && (S.profile.ch || []).some(c => c.until > today()) ? '다음 주 월요일부터 반영해요 · 이번 주 루틴은 그대로' : '나이에 맞춘 목표 비중'}</small></span><input type="number" id="birthYear" inputmode="numeric" min="1930" max="2015" placeholder="예: 1976" value="${S.profile.birth || ''}" aria-label="출생 연도"></div>
  <div class="set"><span>성별<small class="st">${artOn() ? '운동 안내·바로 투어 캐릭터와 티' : '바로 투어 캐릭터와 티'}</small></span><div class="seg gen" role="radiogroup" aria-label="성별">${[['m', '남'], ['f', '여']].map(([k, n], i) => `<button role="radio" aria-checked="${S.profile.gender === k}" tabindex="${S.profile.gender ? (S.profile.gender === k ? 0 : -1) : i ? -1 : 0}" class="${S.profile.gender === k ? 'on' : ''}" data-gender="${k}">${n}</button>`).join('')}</div></div>
  <div class="set"><span>다음 운동 일정·알림</span><button class="btn ghost" data-plan>설정</button></div>
  <div class="set"><span>카메라 코치<small class="st" id="swCamD">바른 자세만큼 코인 · 시작한 뒤엔 못 켜요</small></span><button class="sw" role="switch" id="swCam" aria-checked="${S.cam}" aria-label="카메라 코치" aria-describedby="swCamD"></button></div>
  <div class="set"><span>비프음</span><button class="sw" role="switch" id="swSound" aria-checked="${S.sound}" aria-label="비프음"></button></div>
  <div class="set"><span>음성 안내</span><button class="sw" role="switch" id="swVoice" aria-checked="${S.voice}" aria-label="음성 안내"></button></div>
  <div class="set"><span>오프라인 사용<small class="st">${{ ready: '준비 완료 · 인터넷 없이 카메라 코치까지 가능', partial: '앱은 준비됨 · 자세 인식 모델 받는 중', pending: '처음 열 때 저장 중', checking: '확인 중', unsupported: '이 화면에선 지원 안 됨 (설치한 앱에서 가능)' }[offlineReady]}</small></span></div>
  <div class="set"><span>기록 백업</span><span class="acts"><button class="btn ghost" id="backupOut">내보내기</button><label class="btn ghost">불러오기<input type="file" id="backupIn" accept=".json,application/json" hidden></label></span></div>
  ${hasLost() ? `<div class="set"><span>읽지 못한 기록<small class="st">이 버전에서 열 수 없던 저장본이 남아 있어요</small></span><span class="acts"><button class="btn ghost" id="lostOut">내보내기</button><button class="btn ghost" id="lostDel">지우기</button></span></div>` : ''}
  <div class="set"><span>운동 시간 배율 초기화</span><button class="btn ghost" id="resetProg">초기화</button></div>
  <div class="set"><span>운동 기록 지우기<small class="st">운동·주간 체크 기록 · 바로 투어는 그대로</small></span><button class="btn ghost" id="wipe">지우기</button></div>
  <div class="set"><span>바로 투어 처음부터<small class="st">코인·클럽·능력치·라운드 기록</small></span><button class="btn ghost" id="tourReset">초기화</button></div>
  </section>
  <p class="note">기록과 영상은 이 기기에만 남아요.</p>
  ${libSection()}`;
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
    <div class="set"><span>알림 받기 <small class="st" id="permTxt">${permText()}</small></span><button class="sw" role="switch" id="swNotify" aria-checked="${p.notify}" aria-label="알림 받기"></button></div>
    <p class="note">앱이 꺼져 있어도 받으려면 캘린더에 추가하세요.</p>
    <div class="go"><button class="btn ghost" id="icsBtn">캘린더에 추가</button><button class="btn big" data-close>저장</button></div>`);
}
function permText() {
  if (!('Notification' in window)) return '이 환경은 알림 미지원';
  return { granted: '허용됨', denied: '차단됨 · 브라우저 설정에서 허용', default: '처음 켤 때 허용을 물어봐요' }[Notification.permission] || '';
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
const ROUTES = Object.assign(Object.create(null), { home: homeView, stats: statsView }); // 물려받는 이름(#toString, #__proto__)이 화면 이름으로 읽히지 않게
// 화면을 그리지 못했을 때(뜻밖의 기록 모양·코드 오류)의 마지막 화면: 기록을 내보내고, 다른 백업을 불러오거나, 처음부터 시작할 수 있다
const rescueView = () => `<h1 style="margin-top:14px">화면을 그리지 못했어요</h1>
  <section class="card"><p class="note">기록은 이 기기에 그대로 있어요. 먼저 백업을 내보내 두고, 다시 열어도 같으면 백업을 불러오거나 처음부터 시작해 주세요.</p>
  <div class="set"><span>기록 백업</span><span class="acts"><button class="btn ghost" id="backupOut">내보내기</button><label class="btn ghost">불러오기<input type="file" id="backupIn" accept=".json,application/json" hidden></label></span></div>
  <div class="set"><span>처음부터 시작<small class="st">이 기기의 기록과 설정을 모두 지워요</small></span><button class="btn ghost" id="wipeAll">지우기</button></div></section>`;
function route() {
  const r = ROUTES[location.hash.slice(1)] ? location.hash.slice(1) : 'home';
  const v = $('#view');
  if (v.dataset.r !== r) libOpen = false; // 탭을 새로 열면 도감은 접힌 채로
  let html;
  try { html = ROUTES[r](); } catch (e) { try { console.error(e); } catch (x) {} html = rescueView(); }
  v.innerHTML = html;
  if (v.dataset.r !== r) { // 탭을 바꿀 때만 부드럽게 올라오며 나타남 (같은 화면을 다시 그릴 땐 그대로)
    v.dataset.r = r; v.classList.add('enter'); clearTimeout(v._t); v._t = setTimeout(() => v.classList.remove('enter'), 700);
    if (window.scrollY) window.scrollTo(0, 0);
  }
  for (const a of document.querySelectorAll('#tabs a')) a.classList.toggle('on', a.dataset.r === r);
  renderTop(); syncInert(); figScan();
}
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
  const f = g.querySelector('button'); if (f) try { f.focus({ preventScroll: true }); } catch (e) {}
}
// 투어가 닫혔다(Golf의 refresh): 밑의 앱을 다시 쓸 수 있게 하고 초점을 투어 카드로 돌려준다. 그 사이 다른 탭이 저장한 것이 있으면 받아들인다
function tourClosed() {
  syncInert();
  if (extPending) pullExt();
  const back = tourFrom; tourFrom = null;
  setTimeout(() => { const el = (back && back.isConnected ? back : $('.card.tour')); if (el && !P && !tourOpen()) try { el.focus({ preventScroll: true }); } catch (e) {} }, 0);
}

/* ---------- 플레이 ---------- */
let P = null, timer = 0;
const cur = () => P.r.steps[P.i];
const isLastWork = () => { const h = cur(); return P.set === h.sets && (!EX[h.id].sides || P.side === 1); };
const nextStep = () => P.r.steps[P.i + 1] || null;
// 지금 운동을 이 루틴의 난이도로 본 것 (변형 이름·자세·요령·템포)
const curX = () => SC.exAt(cur().id, P.lv);
// 운동 소개 음성: 보통·하드는 변형 이름과 그 난이도의 반복·템포를 함께 읽어 준다
// (새 동작은 반복·템포 대신 설명의 앞 두 줄을 읽어 준다: 문구는 session.js의 SC.introText)
// 카메라 모드일 때만 어느 쪽을 보고 설지 읽어 주고, 아는 동작인데 이 난이도에서 하는 법이 달라졌으면 그 요령을 읽어 준다
const introSay = () => SC.introText(cur().id, P.lv, cur().sec, isFresh(), P.camMode, P.changed.has(cur().id));
// 지금 운동이 새 동작인가 (운동을 시작할 때의 기록 기준: 같은 운동 안에서는 바뀌지 않는다). P.fresh = { id: 2 처음 하는 동작 · 1 한 번 해 본 동작 }
const isFresh = () => !!P && !!P.fresh && !!P.fresh[cur().id];
// 이 운동의 준비 시간(초): 새 동작은 길게 (처음이면 30초, 한 번 해 봤으면 15초)
const prepNow = () => SC.prepSec(P.fresh[cur().id] || 0);
// 새 동작의 긴 준비 가운데 앞부분(보통 준비 시간이 남을 때까지): 그림과 설명을 보는 시간.
// 카메라 모드에서도 이 동안은 카메라 없이 하는 것처럼 큰 그림을 보여 주고 인식을 기다리지 않는다. 그 뒤(남은 T.PREP초)부터는 지금처럼 몸이 인식돼야 시작한다
const learning = () => !!P && SC.isLearning(P.phase, P.left);
// 운동 중인 탭이 잡고 있는 잠금(Web Locks): 탭이 닫히거나 죽으면 저절로 풀린다.
// 다른 탭이 이 운동의 임시 기록을 '끊긴 운동'으로 잘못 되살리지 않게 하는 표시
let lockWant = false, lockFree = null;
function holdPlay() {
  lockWant = true;
  try { if (navigator.locks && !lockFree) navigator.locks.request('baro-play', { ifAvailable: true }, l => (l && lockWant ? new Promise(res => { lockFree = res; }) : null)).catch(() => {}); } catch (e) {}
}
function dropPlay() { lockWant = false; if (lockFree) { lockFree(); lockFree = null; } }
async function playHeld() { try { return !!navigator.locks && !!navigator.locks.query && ((await navigator.locks.query()).held || []).some(l => l.name === 'baro-play'); } catch (e) { return false; } }
let audioOff = 0; // 운동이 끝난 뒤 오디오를 놓는 타이머 (바로 다음 운동을 시작하면 취소)
function startSession(r) {
  if (P) return; // 이미 운동 중 (운동 화면 밑의 '시작'이 키보드로 다시 눌려도 새로 시작하지 않는다)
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
  const pl = SC.planned(S.history, r.steps, r.level);
  P = { r, lv: SC.lvKey(r.level), rest: SC.restOf(r.level), at: 0, act: 0, i: 0, set: 1, side: 0, phase: 'prep', left: T.PREP, total: T.PREP, paused: false, res: [], quit: false, t0: Date.now(), cam: null, camState: 'off', camFile: false, fb: null, lastSay: 0, lastErr: '', hinted: false,
    camMode: !!S.cam, carry: { vt: 0, reps: 0, rej: 0 }, seg: { vt: 0, reps: 0 }, lastReps: 0, lastRej: 0, rejAt: 0, rejMsg: '', fresh: pl.kinds, changed: new Set(pl.changed), learned: 0, viewHold: false, resume: 0,
    gk: null, hold: false, holdAt: 0, held: false, cs: 0, cr: 0, credSeen: 0, dry: 0, stall: 0, told: false, vdone: 0, vseen: 0, tk: 0, in: 0, fbAt: 0 };
  P.left = P.total = prepNow(); P.pat = 0;
  myT0 = P.t0; holdPlay();
  $('#sheet').hidden = true; $('#sheetBody').innerHTML = '';
  document.body.style.overflow = 'hidden';
  $('#play').hidden = false; syncInert();
  buildPlay(); animKick();
  beep(660);
  say(`${minLabel(r.min)} ${P.lv === 'easy' ? '' : LEVELS[P.lv].name + ' '}루틴 시작. 첫 번째, ${introSay()}`);
  if (P.camMode) camStart();
  wake(true);
  retick();
}
// 1초 눈금을 지금부터 다시 센다 (운동을 시작할 때, 그리고 카메라가 시작 자세를 알아본 순간: 그때부터 '삼, 이, 일'이 꼭 1초씩 간다)
function retick() { clearInterval(timer); timer = setInterval(tick, 1000); }
// 멈췄다가 이어 간다(일시정지 · 단계별 보기 · 화면 밖): 1초 눈금을 세트 시계에 맞춘다 — 다음 눈금이 세트 시계가 지금의 1초를 다 채우는 때에 오게.
// 그러지 않으면 이어 간 뒤의 첫 1초 동안 세트 시계가 남은 시간보다 1.5초 넘게 앞서 나갔다가 뒤로 되돌려져(SC.figSync), 그림이 한 구간을 두 번 가고 세는 말도 되풀이된다.
// 카메라가 이끄는 세트는 남은 시간이 세트 시계에서 나오므로 맞출 것이 없다
function resync() {
  if (!P || P.phase !== 'work' || P.paused || P.gk) return;
  clearInterval(timer); timer = setTimeout(() => { tick(); retick(); }, Math.max(0, Math.min(1000, (P.total - P.left + 1) * 1000 - P.at)));
}
// 카메라 모드: 준비·반대쪽 준비 단계는 몸이 인식될 때까지 기다렸다가 3초 카운트다운 후 시작
// (카메라가 꺼져 있거나 켜지지 않으면 지금처럼 시간대로 시작)
// 인식 상태 타이머 초기화: 단계가 바뀌거나, 일시정지를 직접 바꾸거나, 카메라를 켜고 끌 때
function resetSeen() { if (!P) return; P.lostAt = 0; P.okSince = 0; P.seenInWork = false; P.badSince = 0; P.lostSince = 0; }
// 자동 일시정지를 풀고(단계가 넘어가면 더 기다릴 이유가 없음) 인식 타이머를 초기화
function clearAuto() { if (!P) return; if (P.autoPaused || P.resume) { P.paused = false; P.autoPaused = false; P.resume = 0; } resetSeen(); P.waitSec = 0; P.recount = false; P.hint = null; unstall(); }
const camGate = () => !!P && (P.camState === 'on' || P.camState === 'loading');
// 카메라가 켜져 있는데 5초 넘게 영상이 들어오지 않으면(멈춘 카메라) 기다리지 않고 시간대로 진행한다: 카메라 때문에 운동이 막히지 않게
const camStalled = () => P.camState === 'on' && !!P.frameAt && Date.now() - P.frameAt > 5000;
const waiting = () => SC.isWaiting({ gate: camGate(), stalled: camGate() && camStalled(), phase: P.phase, ready: P.ready, left: P.left }); // 익히는 시간에는 기다리지 않는다
// 몸은 보이는데 시작 자세가 아닐 때는 그렇게 알려 준다
const needPose = () => !!P && !!P.fb && !!P.seen && !!P.fb.ok && P.fb.start === false;
const waitText = () => P.phase === 'switch' ? '반대쪽 자세를 잡으면 시작' : needPose() ? '시작 자세를 잡으면 시작' : '자리 잡으면 시작';
const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; }; // 같은 글자를 다시 넣지 않는다 (읽어 주는 영역이 되풀이해 읽지 않게)
const sideName = () => (P.side === 0 ? '오른쪽' : '왼쪽');
// 운동 중 인정이 멈춤: 버티기 자세가 풀렸거나, 반복 운동인데 그 운동을 하고 있지 않음 (자세 오류가 있으면 그쪽 안내가 먼저)
const isLost = fb => P.phase === 'work' && !P.paused && !!fb.ok && fb.good === false && !fb.errs.length;
/* 카메라 모드: 바른 동작일 때만 진행 (v7.1). 판정(SC.gate)과 셈(SC.setClock · SC.creditDue · SC.gateStep)은 session.js에 있고, 여기서는 그 결과를 적용하기만 한다.
 *   프레임마다(animate → gateFrame): 이 프레임이 세트를 앞으로 보내는가 → 세트 시계(P.at)가 가거나 선다. 시간 세트는 시계가 1초를 채울 때마다 남은 시간이 준다(creditSec)
 *   1초마다(tick → gatedTick): 서 있는 시간을 세어 알리고(낮은 소리 · 할 일 · 빠져나갈 길), 반복 세트가 목표를 채웠으면 끝낸다 */
const isRep = () => Coach.REPS.includes(cur().id);
const repGoal = () => (isRep() ? SC.repsIn(cur().id, P.lv, cur().sec) || 0 : 0); // 이 세트의 목표 반복 수 (화면 글의 '6회'와 같은 값)
// age = 마지막 판정(영상 한 장) 뒤로 지난 시간. 카메라를 켠 뒤 아직 한 장도 오지 않았으면 이끌지 않는다(Infinity): 켜지기만 하고 영상이 안 오는 카메라에 세트가 서지 않게
const gateIn = () => ({ cam: P.camMode, state: P.camState, file: P.camFile, age: P.fbAt ? Date.now() - P.fbAt : Infinity, phase: P.phase, rep: isRep(), target: repGoal() });
const gateNow = () => SC.gate({ ...gateIn(), reps: P.cr, fb: P.fb });
// 카메라가 이끄는지가 바뀌었으면(카메라를 켬 · 끔 · 멈춤 · 영상이 끊김) 화면을 바로 맞춘다 (끄자마자 남은 시간으로 돌아오게)
function gateSync(k = SC.gateKind(gateIn())) { if (!P || P.phase === 'done' || P.phase === 'rate' || k === P.gk) return; P.gk = k; if (!k) unstall(); setTxt($('#pPhase'), phaseTxt()); updTimer(); }
// 운동 중의 한 프레임: 이 프레임이 세트를 앞으로 보내는가(SC.gate) → P.gk · P.hold. 시간 세트는 P.hold인 동안 세트 시계가 선다
// 화면에 '서 있다'고 보여 주는 것(P.held)은 반 초 넘게 서 있을 때만: 세트의 첫 프레임이나 한두 장의 깜빡임에 화면이 번쩍이지 않게
function gateFrame() {
  const g = gateNow(), hold = g.kind === 'time' && !g.go, now = Date.now();
  gateSync(g.kind);
  if (hold !== P.hold) { P.hold = hold; P.holdAt = now; }
  const held = hold && now - P.holdAt >= 500;
  if (held !== P.held) { P.held = held; setTxt($('#pPhase'), phaseTxt()); updBig(); }
}
// 시간 세트에서 세트 시계가 1초를 채웠다: 인정된 1초. 남은 시간이 줄고 운동 시간에 든다 (끝 3초 소리 · '10초 남았어요' · 세트의 끝도 인정된 시간으로)
function creditSec() {
  P.left--; P.cs++; P.act++;
  if (P.left <= 0) return advance();
  if (P.left <= 3) beep(P.left === 1 ? 990 : 770, 0.08);
  if (isLastWork() && P.left === 10 && !P.hinted) hintNext();
  cueSec(); // 소리로 세기: 버티기의 남은 시간 (안내 다음에: '10초 남았어요'와 겹치는 '십 초'는 버려진다)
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
  : P.phase === 'work' && P.gk === 'time' && P.held ? '바른 자세면 이어져요' : P.phase === 'work' && P.gk === 'reps' && P.stall >= SC.GATE.FIRST.reps ? '바른 동작만 세요'
  : { prep: isFresh() ? (still.matches ? '새 동작 · 그림 보고 준비' : '새 동작 · 천천히 보고 준비') : '준비', switch: '반대쪽 준비', rest: '세트 사이 휴식', work: '운동 중' }[P.phase]);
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
  if (g.kind === 'reps' && isLastWork() && !P.hinted) { const k = repGoal() - P.cr; if (k <= SC.repHintAt(repGoal())) hintNext(k); } // 반복 세트의 마지막 안내는 남은 횟수로
  if (n.cue === 'tell') { // 서 있다: 낮은 소리 + 지금 할 일 한 줄 (방금 말한 것이면 소리만)
    beep(294, 0.18);
    if (g.msg && Date.now() - P.lastSay > 4500) { P.lastSay = Date.now(); say(g.msg); }
  } else if (n.cue === 'out') { // 오래 서 있다: 빠져나갈 길
    P.lastSay = Date.now(); say('잘 안 되면 화면의 완료를 누르거나 카메라를 꺼 주세요');
    P.hint = { msg: "'완료'를 누르거나 카메라를 꺼요", until: Date.now() + 6000 }; // 폭 375px에서도 한 줄
    $('#next').classList.add('hl');
  }
  if (was && !P.stall && !waiting()) $('#next').classList.remove('hl');
  setTxt($('#pPhase'), phaseTxt()); updTimer(); renderFb();
}
function tick() {
  if (!P || P.phase === 'done') return;
  // 카메라가 켜져 있는데 2초 넘게 새 영상이 없으면 초록 테두리·'인식 중'을 내린다 (멈춘 화면을 보고 인정되는 줄 알지 않게). 영상이 다시 오면 저절로 돌아온다
  if (P.camState === 'on' && P.frameAt && Date.now() - P.frameAt > 2000 && $('#pSig') && !$('#pSig').hidden) { $('#play').classList.remove('rec-good', 'rec-warn', 'rec-bad', 'rec-none'); $('#pSig').hidden = true; P.sigHtml = ''; if (P.fb && !P.fb.note) { P.fb = null; renderFb(); } }
  if (P.resume) { // 단계별 보기를 닫았다: 3 · 2 · 1을 세고 이어 간다
    if (--P.resume > 0) { beep(770, 0.08); setTxt($('#pPhase'), `${P.resume}초 뒤 이어서`); return; }
    P.paused = false; beep(990, 0.12); updPlay(); resync(); return;
  }
  if (P.paused) return;
  if (P.phase === 'rate') { // 멀리 있어도 되게: 고르지 않으면 8초 뒤 '적당'으로 기록하고 넘어감
    if (P.rateHold) return;
    P.tk++; P.act++; P.rateLeft--;
    const el = $('#rAuto'); if (el) el.firstChild.textContent = `${P.rateLeft}초 뒤 자동으로 넘어가요 `;
    if (P.rateLeft <= 0) rate(0);
    return;
  }
  if (waiting()) {
    const full = P.phase === 'switch' ? T.SWITCH : T.PREP;
    if (P.left !== full || P.total !== full) P.left = P.total = full; // 원도 가득 찬 데서 (익히는 시간이 끝나고 넘어왔을 때 15초 기준의 1/3로 남지 않게)
    P.waitSec = (P.waitSec || 0) + 1;
    if (P.waitSec === 10 || P.waitSec % 20 === 0) waitNudge(); // 10초, 20초, 그 뒤로는 20초마다
    setTxt($('#pPhase'), waitText()); updTimer(); return;
  }
  // 카메라가 이끄는 세트: 이 1초가 세트를 앞으로 보내는지는 SC.gate가 정한다. 카메라가 없거나 죽었으면(kind null) 지금까지처럼 시간대로
  const g = gateNow();
  P.gk = g.kind;
  if (g.kind) return gatedTick(g);
  if (P.stall || P.hold) { unstall(); setTxt($('#pPhase'), phaseTxt()); }
  const lrn = learning();
  P.tk++; P.act++; P.left--;
  if (lrn) P.learned++;
  if (lrn && P.total > SC.prepSec(1) && P.left === SC.prepSec(1) && $('#next')) $('#next').classList.add('hl'); // 처음 하는 동작: 설명을 읽을 만큼 지났으면 '바로 시작'을 밝혀 둔다
  if (P.left > 0 && P.left <= 3) beep(P.left === 1 ? 990 : 770, 0.08);
  if (P.phase === 'work' && isLastWork() && P.left === 10 && !P.hinted) hintNext();
  // 소리로 세기: 버티기의 남은 시간 · 준비와 휴식의 마지막 '삼, 이, 일' (안내가 먼저다: '10초 남았어요'와 겹치는 '십 초'는 버려진다)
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
/* 소리로 세기 (v7.1). 무엇을 언제 말할지는 session.js의 시간표(SC.cueWords: 세트 시계 위에 놓인다), 여기서는 시계가 지나간 말을 Voice에 넘기기만 한다.
 *   템포가 있는 세트: 프레임마다(animate → cueFrame) 세트 시계(P.at)가 지나간 말. 그림 · 템포 칩과 같은 시계라, 시계가 서면(일시정지 · 단계별 보기 · 인정되지 않는 동안) 세기도 서 있다가 그 자리에서 이어진다
 *   버티기: 남은 시간이 1초 줄 때마다(tick · creditSec → cueSec). 화면의 남은 시간 · 끝 3초 소리와 같은 눈금
 *   세트를 여는 말('시작, 올리기' · '시작, 삼십 초 버티기')은 안내처럼 꼭 말한다(cueOpen). 준비 · 휴식의 '삼, 이, 일'은 1초 눈금에서(tick)
 *   P.cue = { o 시간표의 재료(SC.cueOf), q 곧 말할 것들, upto 어디까지 받아 두었나(ms), at 지난 프레임의 세트 시계, skip 이미 말한 것(인정된 횟수와 한마디로 묶은 구간 이름)의 시각,
 *             ph 지금 구간(의 말), heard 이름을 들려준 마지막 구간: 안내에 가려 이름을 못 들려준 구간은 말할 수 있게 되자마자(SC.cueCatch), 늦어도 다음 세는 말 자리에(SC.cueText) 이름을 말한다,
 *             still 세트 시계가 이어서 서 있은 시간(ms) } */
const cueOk = () => SC.cueOn({ phase: P.phase, paused: P.paused, left: P.left });
// 세트가 시작됐다: 여는 말('시작, 올리기')을 안내처럼 꼭 말한다. 운동 소개가 아직 읽히는 중이면 끊지 않고 끝나기를 기다렸다가(4초까지: 아는 동작의 소개는 길어도 준비 5초를 2~3초 넘긴다) 말하고,
// 무엇을 말할지는 실제로 말하게 된 때의 세트 시계로 정한다(SC.cueOpenAt: 늦었으면 '시작' 뒤에 그때의 구간 이름)
function cueOpen() {
  const c = P.cue = { o: SC.cueOf(cur().id, P.lv, cur().sec, P.gk === 'reps'), q: [], upto: 0, at: 0, skip: -1, ph: null, heard: null, still: 0 };
  Voice.say(() => {
    if (!P || P.cue !== c || P.phase !== 'work' || P.paused) return '';
    const w = SC.cueOpenAt(c.o, P.at);
    if (w.of != null) { c.heard = w.of; if (!c.ph || c.ph.of < w.of) c.ph = w; }
    return w.text;
  }, SC.CUE.RATE, 4000);
}
function cueFrame() {
  const c = P.cue; if (!c || !c.o.tp || P.phase !== 'work') return;
  const metro = P.gk === 'reps', at = P.at;
  // 카메라가 이끄는지가 바뀌었거나(차례를 붙일지가 달라진다) 시계가 건너뛰었으면(남은 시간에 다시 맞춤) 지금부터 다시 받는다. 건너뛴 사이의 말은 하지 않는다
  if (metro !== c.o.metro || at < c.at || at - c.at > 1100) { if (metro !== c.o.metro) c.o = SC.cueOf(cur().id, P.lv, cur().sec, metro); c.q = []; c.upto = at; }
  // 시계가 1초 넘게 서 있다가(카메라가 인정하지 않던 동안. 일시정지 · 단계별 보기 · 화면 밖은 멈출 때 heard를 비운다) 다시 가면 구간 이름부터 다시 들려준다
  if (at === c.at) { c.still += lastDt; return; }
  if (c.still > 1000) c.heard = null;
  c.still = 0; c.at = at;
  if (at + 3000 > c.upto) { c.q.push(...SC.cueWords(c.o, c.upto, c.upto + 10000)); c.upto += 10000; }
  while (c.q.length && c.q[0].at <= at) {
    const w = c.q.shift(), t = SC.cueText(w, c.heard);
    if (w.of != null) c.ph = w; // 지금(차례를 붙인 말은 곧 시작할) 구간
    if (w.at === c.skip) c.heard = w.of;
    else if (Voice.count(t, at - w.at) && w.of != null && (!w.count || t !== w.text)) c.heard = w.of; // 구간 이름을 들려줬다 (수만 센 것은 아니다)
  }
  // 따라잡기: 안내에 가려 지금 구간의 이름을 못 들려줬으면, 말할 수 있게 되자마자 들려준다 (SC.cueCatch)
  const nx = c.q.find(w => w.of != null && !w.count), late = SC.cueCatch(c.ph, c.heard, at, nx ? nx.at : null);
  if (late && Voice.idle() && Voice.count(late)) c.heard = c.ph.of;
}
function cueSec() {
  const c = P.cue; if (!c || c.o.tp || P.phase !== 'work') return;
  const el = (P.total - P.left) * 1000;
  for (const w of SC.cueWords(c.o, el - 1000, el)) Voice.count(w.text);
}
// 카메라가 이끄는 반복 세트에서 반복이 인정됐다: 인정된 횟수를 부른다('한 번'). 곧(0.7초 안에) 다음 반복의 구간 이름을 말할 차례면 한마디로 묶는다('한 번, 올리기')
// 메트로놈의 말과 달리 조금 늦어도(0.7초) 말한다: 세는 말 하나가 끝나기를 기다렸다가
function cueRep(n) {
  const c = P.cue, w = c && c.o.tp && n < repGoal() ? c.q.find(x => x.go && x.at - P.at <= SC.CUE.MERGE) : null;
  if (Voice.count(SC.repWord(n) + (w ? ', ' + w.name : ''), 0, 700) && w) c.skip = w.at;
}
// 마지막 세트가 곧 끝난다: 다음 운동을 미리 알려 준다. k = 남은 반복 수(카메라가 이끄는 반복 세트: '두 번 남았어요'), 주지 않으면 남은 시간('10초 남았어요')
function hintNext(k) {
  P.hinted = true;
  const n = nextStep(), head = SC.hintHead(k);
  say(n ? `${head}. 다음은 ${xName(n.id, P.lv)}, ${VIEWS[EX[n.id].view]}이에요.` : `${head}. 마지막 운동이에요!`);
  updNext();
}
function advance() {
  const h = cur(), ex = EX[h.id];
  clearAuto();
  // 세트가 끝났다(시간이 다 됨 · 목표를 채움 · '완료'): 그 세트에서 인정된 시간을 이 운동의 인정 시간에 더한다
  if (P.phase === 'work') { P.vdone += setCred(); P.cs = P.cr = P.credSeen = 0; }
  if (P.phase === 'prep' || P.phase === 'switch' || P.phase === 'rest') {
    P.phase = 'work'; P.left = P.total = h.sec; P.at = 0; P.in = 0; P.seg = { vt: camTot().vt, reps: camTot().reps }; P.cs = P.cr = P.credSeen = 0; P.dry = 0;
    const g = gateNow(); P.gk = g.kind; P.hold = g.kind === 'time' && !g.go; P.holdAt = Date.now(); P.held = false; // 카메라가 이끄는 시간 세트: 인정이 시작될 때까지 세트 시계는 0에 서 있다
    beep(1040, 0.2); buzz([60, 40, 60]);
    cueOpen();
  }
  else if (P.phase === 'work' && ex.sides && P.side === 0) { P.phase = 'switch'; P.side = 1; P.left = P.total = T.SWITCH; P.ready = false; P.okSince = 0; say('반대쪽'); beep(520, 0.2); }
  else if (P.phase === 'work' && P.set < h.sets) { P.phase = 'rest'; P.set++; P.side = 0; P.left = P.total = h.rest || P.rest; say(`휴식. 다음 ${P.set}세트`); beep(520, 0.2); }
  else { P.phase = 'rate'; P.rateLeft = T.RATE; P.rateHold = false; P.paused = false; P.autoPaused = false; P.cres = camRes(); beep(880, 0.25); say(`수고했어요. 힘들었으면 화면에서 골라 주세요. ${T.RATE}초 뒤 다음으로 넘어가요`); }
  updPlay();
}
// 이번 운동의 카메라 결과: 지금 추적기 + 카메라를 껐다 켜기 전에 쌓인 것 (인정 시간은 계획 시간을 넘지 않게).
// 인정 시간(v7.1): 세트마다 SC.setCredit으로 셈한 것의 합. 시간 세트는 인정된 초, 반복 세트는 세트 시간 × 인정된 반복 ÷ 목표
// 영상 파일 분석(카메라를 못 쓸 때의 대안)은 자세 연습용: 자세 점수·반복은 보여 주되 인정 시간은 쌓지 않는다 → 코인이 되지 않는다
const liveVt = v => (P.camFile ? 0 : v || 0);
function camRes() {
  const r = P.cam ? P.cam.result() : { form: null, reps: null, vt: 0 }, c = P.carry;
  return { form: r.form, reps: r.reps == null && !c.reps ? null : (r.reps || 0) + c.reps, vt: Math.min(planSec(cur()), P.vdone) }; // 인정 시간은 세트마다 셈해 둔 것(advance)
}
// 화면 표시용 누적값 (매 프레임 들어오는 값 기준)
const camTot = () => { const f = P.fb || {}, c = P.carry; return { vt: liveVt(f.vt) + c.vt, reps: (f.reps || 0) + c.reps, rej: (f.rej || 0) + c.rej }; };
// 추적기에 지금 운동을 알려 준다: 그 난이도의 템포(너무 빠른 반복을 가려내는 기준)와 함께
function camSet(active) { const x = curX(); P.cam.setExercise(cur().id, EX[cur().id].view, active, { tp: x.tp, per: x.per }); }
function rate(d, skip) {
  const r = P.cres || camRes();
  // v 인정 시간(초): 카메라 모드로 시작한 운동에만 남긴다
  P.res.push({ d, form: d >= 2 ? null : r.form, reps: d >= 2 ? null : r.reps, ...(P.camMode ? { v: d >= 2 ? 0 : Math.round(r.vt || 0) } : {}), ...(skip ? { skip: true } : {}) });
  P.cres = null; clearAuto();
  if (P.i + 1 >= P.r.steps.length) return finish();
  saveDraft();
  P.i++; P.phase = 'prep'; P.set = 1; P.side = 0; P.left = P.total = prepNow(); P.pat = 0; P.hinted = false; P.fb = null; P.ready = false; P.okSince = 0;
  P.carry = { vt: 0, reps: 0, rej: 0 }; P.seg = { vt: 0, reps: 0 }; P.lastReps = 0; P.lastRej = 0; P.rejAt = 0; P.camRetry = 0;
  P.vdone = 0; P.vseen = 0; P.cs = P.cr = P.credSeen = 0; P.dry = 0; P.gk = null;
  if (P.cam) camSet(false);
  say(`${P.i + 1}번째, ${introSay()}`);
  updPlay();
}
// 끝낸 운동까지를 임시 기록(S.draft)으로 적어 둔다. 앱이 닫히거나 새로고침되거나 뒤에서 종료돼도, 다음에 열 때 '중간 종료' 기록으로 되살아난다 (recoverDraft)
// 정상으로 끝내거나(finish) 나가면(savePartial · exitPlay) 지운다
function saveDraft() {
  S.draft = { t0: P.t0, date: ymd(new Date(P.t0)), cam: P.camMode, dur: Math.round(P.act), r: { min: P.r.min, level: P.lv, steps: P.r.steps.map(h => ({ id: h.id, sets: h.sets, sec: h.sec })) }, res: P.res.slice() };
  save();
}
// 앱을 열 때: 끊긴 운동이 남아 있으면 기록으로 옮긴다. 그 운동이 다른 탭에서 아직 진행 중이면(잠금) 그대로 둔다
async function recoverDraft() {
  if (!S.draft || P || await playHeld() || !S.draft || P) return;
  const e = SC.draftEntry(S.draft), n = S.draft.res.length;
  delete S.draft;
  if (!S.history.some(h => entryKey(h) === entryKey(e))) {
    e.holes.forEach(h => { S.prog[h.id] = SC.nextProg(S.prog[h.id], h.d, h.skip); });
    addEntry(S.history, e);
    notice = `지난 운동이 중간에 끊겨 ${n}가지까지 기록했어요`;
  }
  save(); recCache = null;
  if (!P && !tourOpen()) route();
}
function finish() {
  wake(false); camStop(); clearTimeout(audioOff); audioOff = setTimeout(releaseAudio, 4000);
  // 날짜는 시작한 날(자정을 넘겨 끝나도 연속 일수와 그 주의 운동 점수가 어긋나지 않게), 운동 시간은 실제로 흘러간 시간(일시정지 제외), t는 끝낸 시각
  const e = makeEntry(ymd(new Date(P.t0)), P.r, P.res, P.act, Date.now(), P.camMode);
  const before = { ...S.prog }, changes = [];
  e.holes.forEach(h => { S.prog[h.id] = SC.nextProg(S.prog[h.id], h.d, h.skip); });
  for (const id of new Set(e.holes.map(h => h.id))) if ((before[id] || 1) !== S.prog[id]) changes.push([id, before[id] || 1, S.prog[id]]);
  delete S.draft;
  S.history.push(e); const saved = save(); dropPlay();
  if (saved) askPersist();
  P.phase = 'done'; P.result = { e, f: formOf(e), changes, saved, learned: P.learned, fresh: Object.keys(P.fresh).length, ...golfReward() };
  clearInterval(timer); beep(660); setTimeout(() => beep(990, 0.3), 160);
  say(`운동 끝. 수고했어요${P.result.f != null ? '. 자세 점수 ' + P.result.f + '점' : ''}`);
  renderResult();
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
  if (!P || P.phase === 'done' || !P.res.length) return;
  const e = SC.cutEntry(ymd(new Date(P.t0)), P.r, P.res, P.act, Date.now(), P.camMode); // 못 한 운동은 건너뜀으로 적히므로 시간 배율은 그대로
  e.holes.forEach(h => { S.prog[h.id] = SC.nextProg(S.prog[h.id], h.d, h.skip); });
  delete S.draft;
  S.history.push(e); save();
}
// 기록이 이 기기에만 있으므로, 첫 운동을 저장한 뒤 브라우저에 '저장 공간을 함부로 비우지 말아 달라'고 한 번 청한다 (지원하는 브라우저만, 거절돼도 그대로 동작)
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

// 일시정지 · 계속 (버튼 · 스페이스). 멈추면 하던 말도 멈춘다: 멈춰 있는 동안에는 아무것도 말하지 않고, 이어 가면 세트 시계가 섰던 자리에서 세기도 이어진다
function togglePause() { P.paused = !P.paused; P.autoPaused = false; P.resume = 0; resetSeen(); unstall(); if (P.paused) { Voice.stop(); if (P.cue) P.cue.heard = null; } else resync(); updPlay(); }
// 운동 중에 그림을 눌렀다: 일시정지 버튼을 누른 것처럼 멈추고, 단계별 보기를 운동 화면 위에 연다.
// 닫으면 3초를 세고 운동이 이어진다(closeSheet). 누르기 전에 이미 직접 멈춰 둔 운동이면 닫아도 멈춘 채다. 카메라는 그대로 켜 둔다(멈춘 동안에는 인정이 쌓이지 않는다)
function playLearn() {
  if (!P || P.phase === 'rate' || P.phase === 'done' || !$('#sheet').hidden) return;
  P.viewHold = !P.paused || P.autoPaused || !!P.resume; P.resume = 0;
  if (!P.paused || P.autoPaused) { P.paused = true; P.autoPaused = false; resetSeen(); }
  Voice.stop(); if (P.cue) P.cue.heard = null; // 단계별 보기 동안에는 말하지 않는다. 이어 갈 때는 구간 이름부터 다시 들려준다
  updPlay();
  const h = cur(), ex = curX();
  if (isFresh()) lrnSlow = true; // 새 동작은 천천히 보여 준다
  openSheet(`<button class="close" data-close aria-label="닫기">닫기</button>
    <p class="lpos"><b>단계별 보기</b><span>운동은 멈춰 있어요</span></p>
    <h2 class="lname">${ex.name}</h2><p class="ltags">${gTag(h.id)}${vTag(h.id)}${ex.sides ? `<span class="vt">${sideName()}</span>` : ''}</p>
    ${lrnView(h.id, P.lv, P.side)}
    <div class="go2 stick"><button class="btn big" data-close>${P.viewHold ? '이어서 하기' : '운동으로 돌아가기'}</button></div>`);
  $('#play').inert = true; // 보는 동안 밑의 운동 화면은 누를 수도 초점을 줄 수도 없게
  const b = $('#sheetBody .close'); if (b) try { b.focus({ preventScroll: true }); } catch (e) {}
}

const RING = 2 * Math.PI * 48;
// 운동 화면의 뼈대. 첫 화면(.fold)에 이름 · 그림(또는 카메라) · 남은 시간 · 버튼이 모두 들어온다: 그림 상자가 남는 높이만큼 줄어들어 버튼 줄이 화면 밖으로 밀리지 않는다(style.css).
// 그림 위에는 아무것도 얹지 않는다: 템포 칩과 폰 위치 안내는 남은 시간 옆(.phase)에, 좌우 표시는 이름 줄에, '단계별 보기'는 그림 아래 줄에 둔다.
// 카메라가 켜져 있을 때 카메라 위에 얹는 것(인식 표시 · 큰 숫자 · 템포 칩 · 안내 줄 · 카메라 버튼)은 .camz 안에서 자리를 잡는다.
// 카메라 모드의 첫 화면은 .fold.cm: 카메라 버튼 줄이 한 줄 더 있어, 첫 화면에 가둘 수 있는 화면 높이가 그만큼 높다(style.css)
function buildPlay() {
  $('#play').innerHTML = `<div class="in">
    <div class="pbar"><button class="x" id="quit">나가기</button><div class="prog" id="pProg"></div><span id="pCount"></span><button class="vbtn" id="voiceBtn"></button></div>
    <div id="pMain">
      <div class="fold${P.camMode ? ' cm' : ''}">
      <div class="phead"><small id="pSub"></small><h1 id="pName"></h1></div>
      <div class="stage${P.camMode ? '' : ' nocam'}" id="pStage">
        <div class="camz">
          <div class="cam" id="camBox" hidden><video id="cv" playsinline muted></video><canvas id="cc"></canvas></div>
          <div class="sig" id="pSig" hidden></div><div class="bignum" id="pBig" hidden></div><div class="tempo" id="pTempo" aria-hidden="true" hidden></div>
          <div class="fb" id="pFb" role="status" aria-live="polite" hidden></div>
          ${P.camMode ? '<div class="camrow"><button class="cbtn" id="camBtn"></button><label class="cbtn" id="camFileLbl" hidden>영상 파일로 연습 (인정 안 됨)<input type="file" id="camFile" accept="video/*" hidden></label></div>' : ''}
        </div>
        <div id="pPose"></div>
      </div>
      <div class="timer"><div class="ring" id="ring"><svg viewBox="0 0 112 112"><circle class="bgc" cx="56" cy="56" r="48"/><circle class="fg" cx="56" cy="56" r="48" stroke-dasharray="${RING.toFixed(1)}" stroke-dashoffset="0"/></svg><b id="pLeft"></b></div>
        <div class="phase"><span class="chipv" id="pView"></span><div class="tempo" id="pTempo2" aria-hidden="true" hidden></div><b id="pPhase" aria-live="polite"></b><span id="pReps"></span></div></div>
      <div class="ctrl"><button id="skip" aria-label="건너뛰기"><svg viewBox="0 0 24 24"><path d="M5 5l9 7-9 7zM16 5h3v14h-3z"/></svg><span class="lb">건너뛰기</span></button><button class="main" id="pause"></button><button id="next"></button></div>
      </div>
      <div class="nextup" id="pNext"></div>
      <ol class="cues" id="pCues"></ol>
      <p class="pwhy" id="pWhy" hidden></p>
    </div>
    <div id="pRate" class="rate" hidden></div>
  </div>`;
  updPlay();
}
// 음성 안내(소리로 세기 포함) 켜고 끄기: 운동 화면 맨 윗줄에 늘 있다. 카메라 없이 하는 운동에서도 한 번 눌러 끄고 켠다
const VOICE_ICON = on => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z"/>${on ? '<path class="w" d="M15.2 9a4.2 4.2 0 0 1 0 6M17.8 6.6a7.6 7.6 0 0 1 0 10.8"/>' : '<path class="w" d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>'}</svg>`;
function updVoice() {
  const b = $('#voiceBtn'); if (!b) return;
  if (b.dataset.on === String(S.voice)) return;
  b.dataset.on = S.voice; b.innerHTML = VOICE_ICON(S.voice) + (S.voice ? '음성 켬' : '음성 끔');
  b.setAttribute('aria-pressed', S.voice); b.setAttribute('aria-label', '음성 안내'); b.classList.toggle('off', !S.voice);
}
function updPlay() {
  if (!P || P.phase === 'done') return;
  const h = cur(), ex = curX(), rt = P.phase === 'rate', n = P.r.steps.length;
  updVoice();
  $('#pProg').innerHTML = P.r.steps.map((_, i) => `<i class="${i < P.res.length ? 'd' : i === P.i ? 'c' : ''}"></i>`).join('');
  $('#pCount').textContent = `${P.i + 1}/${n}`;
  $('#pMain').hidden = rt; $('#pRate').hidden = !rt;
  if (rt) return renderRate();
  $('#pSub').innerHTML = `${lvTag(P.lv)}${GOALS[ex.goal]}${h.sets > 1 ? ` · ${P.set}/${h.sets}세트` : ''}${ex.sides ? `<span class="side" id="pSide">${sideName()}</span>` : ''}${newTag(isFresh())}${chTag(P.changed.has(h.id))}`;
  $('#pName').textContent = ex.name;
  if ($('#pPose').dataset.id !== h.id) { $('#pPose').innerHTML = poseFig(h.id, 'play', P.lv); figScan(); $('#pPose').dataset.id = h.id; $('#pCues').innerHTML = ex.cues.map(c => `<li${c === ex.cue ? ' class="lvc"' : ''}>${c}</li>`).join(''); $('#pWhy').textContent = ex.why; }
  $('#pView').innerHTML = `${camGuide(h.id)}<span><b>${VIEWS[ex.view]}</b><small>${camText(h.id)}</small></span>`;
  setTxt($('#pPhase'), phaseTxt());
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
// 남은 시간 원. 카메라가 이끄는 반복 세트는 시간이 아니라 인정된 횟수/목표를 보여 주고(큰 숫자와 같은 값), 원은 남은 횟수만큼 남는다
function updTimer() {
  if (!P || !$('#ring')) return;
  const n = P.phase === 'work' && P.gk === 'reps' ? repGoal() : 0, r = Math.min(n, P.cr);
  setTxt($('#pLeft'), n ? `${r}/${n}` : String(P.left));
  $('#ring').classList.toggle('rp', !!n);
  updBig();
  $('#ring .fg').style.strokeDashoffset = (RING * (1 - (n ? (n - r) / n : P.left / P.total))).toFixed(1);
}
function updNext() {
  const el = $('#pNext'); if (!el || !P) return;
  const n = nextStep(), h = cur(), soon = P.hinted || P.phase === 'rest';
  el.classList.toggle('soon', soon);
  if (P.phase === 'rest') { el.innerHTML = `<div><small>다음 세트 ${P.set}/${h.sets}</small><b>${xName(h.id, P.lv)}</b><span>숨 고르기</span></div>`; figScan(); return; }
  el.innerHTML = n ? `${poseFig(n.id, false, P.lv)}<div><small>${soon ? '곧 시작 · 미리 준비하세요' : '다음 운동'}${P.fresh[n.id] ? ' · 새 동작' : ''}</small><b>${xName(n.id, P.lv)}</b><span>${VIEWS[EX[n.id].view]} · ${stepInfo(n)}</span></div>` : `<div><small>마지막 운동</small><b>끝나면 오늘 결과가 나와요</b></div>`;
  figScan();
}
function renderRate() {
  const h = cur(), ex = curX(), r = P.cres || { form: null, reps: null }, n = nextStep();
  $('#pRate').innerHTML = `<h2>얼마나 힘들었나요?</h2><p>${ex.name}</p>
    ${r.form != null || r.reps || P.camMode ? `<div class="tiles">${P.camMode ? `<div><b>${Math.round(r.vt || 0)}<small>/${planSec(h)}초</small></b>카메라 인정</div>` : ''}<div><b>${r.form ?? '–'}${r.form != null ? '점' : ''}</b>자세 점수</div>${Coach.REPS.includes(h.id) ? `<div><b>${r.reps ?? 0}회</b>${P.camMode ? '인정된 반복' : '반복 (자동)'}</div>` : ''}</div>` : ''}
    <div class="rgrid">${RATE.map(x => `<button data-rate="${x.d}"${x.d === 0 ? ' class="def"' : ''}><b>${x.name}</b><span>${x.label}</span></button>`).join('')}</div>
    <p class="rauto" id="rAuto">${P.rateHold ? '직접 골라 주세요 ' : `${P.rateLeft}초 뒤 자동으로 넘어가요 `}${P.rateHold ? '' : '<button class="lnk" id="rateHold">멈추기</button>'}</p>
    ${n ? `<div class="nextup soon" style="margin-top:16px">${poseFig(n.id, false, P.lv)}<div><small>다음 · ${P.i + 2}번째${P.fresh[n.id] ? ' · 새 동작' : ''}</small><b>${xName(n.id, P.lv)}</b><span>${VIEWS[EX[n.id].view]}으로 준비 · ${stepInfo(n)}</span></div></div>` : ''}`;
  figScan();
}

/* 카메라 코치 */
// 카메라 상태(P.camState): off 꺼짐 / loading 준비 중 / on 인식 중 / denied 권한 없음 / error 시작 실패 / stalled 켜졌는데 영상이 멈춤
// 인정은 'on'일 때만 쌓인다. 그 밖에는 인정만 멈추고 운동은 그대로 간다
let camNoteT = 0;
// 카메라 위(또는 그림 위)에 몇 초만 띄우는 알림. 계속 띄워 두면 템포 칩과 요령 문구를 가린다
function camNote(msg, ms = 6000) {
  if (!P) return;
  const fb = P.fb = { msg, errs: ['x'], ok: false, note: true };
  clearTimeout(camNoteT); camNoteT = setTimeout(() => { if (P && P.fb === fb) { P.fb = null; renderFb(); } }, ms);
  renderFb();
}
function camStart(file) {
  if (!P || !P.camMode) return; // 카메라 없이 시작한 운동은 중간에 켤 수 없다
  camStop();
  P.camFile = !!file;
  let me = null; // 꺼진 카메라의 늦은 콜백은 무시
  me = P.cam = Coach.open({
    video: $('#cv'), canvas: $('#cc'), file,
    onState: st => { if (!P || P.cam !== me) return; const was = P.camState; P.camState = st; P.frameAt = Date.now(); if (st === 'on') { if (was === 'stalled') { P.fb = null; resetSeen(); } updPlay(); } else camDown(st); },
    onFrame: fb => { if (!P || P.cam !== me) return; P.fb = fb; P.frameAt = P.fbAt = Date.now(); renderFb(); }
  });
  resetSeen(); P.ready = false; P.waitSec = 0; P.fbAt = 0;
  camSet(P.phase === 'work' && !P.paused);
  P.camState = 'loading'; renderCam();
}
// 카메라가 안 되거나(denied · error) 멈췄다(stalled): 한 번 알리고 인정만 멈춘다. 멈춘 카메라는 스스로 한 번 다시 연결해 본다
function camDown(st) {
  renderCam();
  if (st === 'denied') camNote('카메라를 쓸 수 없어요 · 브라우저 설정에서 카메라를 허용해 주세요');
  else if (st === 'error') camNote('자세 인식을 시작하지 못했어요 · 운동은 그대로 이어져요');
  else if (st === 'stalled') {
    beep(294, 0.18);
    const again = !P.camFile && (P.camRetry || 0) < 2 && !document.hidden; // 운동 하나에 두 번까지
    camNote(again ? '카메라가 멈췄어요 · 다시 연결하는 중' : "카메라가 멈췄어요 · '카메라 다시 켜기'를 눌러 주세요");
    say('카메라가 멈췄어요');
    if (again) { P.camRetry = (P.camRetry || 0) + 1; const me = P.cam; setTimeout(() => { if (P && P.cam === me && P.camState === 'stalled') camStart(); }, 800); }
  }
}
function camStop() {
  if (P && P.cam) {
    if (P.phase !== 'done') { const r = P.cam.result(), c = P.carry; P.carry = { vt: c.vt + liveVt(r.vt), reps: c.reps + (r.reps || 0), rej: c.rej + (r.rej || 0) }; } // 껐다 켜도 이번 운동의 인정 시간·반복은 이어 간다
    P.cam.stop(); P.cam = null; P.camState = 'off'; P.fb = null; P.ready = false; resetSeen();
  }
  $('#play').classList.remove('rec-good', 'rec-warn', 'rec-bad', 'rec-none');
}
function renderCam() {
  if (!P || !$('#camBox')) return;
  gateSync();
  const st = P.camState, on = st === 'on' || st === 'loading', show = on && !learning(); // 새 동작을 익히는 동안에는 카메라가 켜져 있어도 큰 그림을 보여 준다
  $('#camBox').hidden = !show;
  $('#camBox').classList.toggle('mirror', !P.camFile);
  $('#pPose').classList.toggle('inset', show);
  $('#pStage').classList.toggle('camon', show);
  $('#pStage').parentElement.classList.toggle('oncam', show);
  if (!P.camMode) return renderFb(); // 카메라 없이 시작: 카메라 버튼 자체가 없다
  $('#camBtn').textContent = on ? '카메라 끄기' : '카메라 다시 켜기';
  if (!on) { $('#play').classList.remove('rec-good', 'rec-warn', 'rec-bad', 'rec-none'); $('#pSig').hidden = true; $('#pBig').hidden = true; P.seen = false; if (P.autoPaused) { P.paused = false; P.autoPaused = false; } if (P.fb && !P.fb.note) P.fb = null; }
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
  setTxt(el, hint || (rej ? '인정 안 됨 · ' + P.rejMsg : pose ? fb.fix || fb.msg : sw ? `반대쪽으로 바꿔요 · ${sideName()}` : fb.msg));
  if (fb.note) { $('#pSig').hidden = true; updBig(); return line([]); } // 카메라 알림(권한 없음·멈춤): 알림만 띄우고 인식 표시는 끈다
  recSignal(fb, id);
  line([fb.score != null ? `자세 ${fb.score}점` : '', !P.camMode && Coach.REPS.includes(id) && fb.reps != null ? `${fb.reps}회` : '']);
  const key = fb.ok ? (fb.errs[0] || (lost ? 'lost:' + (fb.idle || '') : '') || fb.hint || '') : 'view:' + fb.view;
  // 카메라가 이끄는 버티기 세트의 첫머리(아직 1초도 인정되지 않았고 3초가 안 됨)에는 말하지 않는다: 자세로 들어가는 중일 수 있다. 3초째에도 서 있으면 그때의 알림(gatedTick)이 말한다
  const entering = P.gk === 'time' && P.cs === 0 && P.stall < SC.GATE.FIRST.time;
  if (P.phase === 'work' && key && key !== P.lastErr && !entering && Date.now() - P.lastSay > 4500) { P.lastSay = Date.now(); say(fb.msg); }
  P.lastErr = key;
}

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
    if (!P.seen) { P.seen = true; beep(1320, 0.07); setTimeout(() => beep(1760, 0.07), 120); if (!P.saidSeen || now - P.saidSeen > 15000) { P.saidSeen = now; say('인식됐어요'); } }
  } else {
    P.lostAt = P.lostAt || now;
    if (P.seen && now - P.lostAt > 1500) { P.seen = false; beep(330, 0.25); say('몸이 화면 밖이에요'); }
  }
  // 인식 시작: 맞는 방향으로 1초 넘게 보이면 3초 카운트다운 후 시작.
  // 준비·반대쪽 준비 단계에서는 그 운동의 시작 자세까지 맞아야 한다 (판정할 수 없는 운동은 start = null 이라 방향만 봄)
  const good = seen && fb.ok && !(gate && fb.start === false);
  if (good) P.okSince = P.okSince || now; else P.okSince = 0;
  if (gate && !P.paused) {
    if (!P.ready && P.okSince && now - P.okSince >= 1000) {
      // 반대쪽 준비는 앞쪽 자세 그대로 인식되므로 자세를 바꿀 시간까지 5초(1 + 4)를 지킨다. 한 번 풀렸다 다시 잡힌 뒤에는 3초
      const n = P.phase === 'switch' && !P.recount ? 4 : 3;
      // 여기서부터 '삼, 이, 일, 시작'. 1초 눈금을 지금으로 맞춰 꼭 1초씩 가게 한다. 3초 남은 지금이 '삼'이다(4초면 다음 눈금이 '삼').
      // 세는 말이라 안내를 끊지 않는다: '인식됐어요'가 막 끝나려는 참이면 0.6초까지 기다렸다 말하고, 운동 소개가 읽히는 중이면 말하지 않는다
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
    } else { setTxt($('#pPhase'), waitText()); if (pose && !P.posed && now - P.lastSay > 6000) { P.lastSay = now; say(fb.fix || fb.msg); } P.posed = pose; }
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
// 카메라를 켜면 타이머가 화면 아래로 밀리므로, 카메라 위에 큰 숫자(반복 수 또는 남은 초)를 띄운다
function updBig() {
  const el = $('#pBig'); if (!el || !P) return;
  const on = P.camState === 'on' && P.phase !== 'rate' && !learning();
  el.hidden = !on; if (!on) return;
  // 운동 중에는 '인정된 것'을 크게: 반복 운동은 이번 세트의 인정된 반복 수(보통·하드는 목표와 함께), 그 밖에는 자세가 맞은 시간(초)
  const id = cur().id, fb = P.fb, work = P.phase === 'work' && fb && !fb.wait, tot = camTot();
  const sw = P.phase === 'switch' ? `<em>반대쪽 · ${sideName()}</em>` : ''; // 반대쪽 준비는 어느 쪽인지 숫자 위에 (아래 작은 글씨 자리 대신)
  let html, cls = '';
  // 대기: 20초가 넘으면 이 칸이 '바로 시작' 버튼이 된다 (아래 버튼 줄까지 가지 않아도 되게)
  if (waiting()) html = sw + ((P.waitSec || 0) >= 20 ? '<button class="bgo" id="bigGo">바로 시작</button>' : `<b class="wait">대기</b>${sw || needPose() ? '' : '<small>인식되면 시작</small>'}`);
  // 큰 숫자 = 인정된 것, 단위(회·초)는 숫자 옆에, 아래 줄에 '인정 · 남은 N초' (멀리서 두 숫자를 헷갈리지 않게 20px). 영상 파일 연습은 인정이 없으므로 남은 시간만
  else if (work && P.camFile) html = `<b>${P.left}<u>초</u></b><small>영상 연습 · 인정 안 됨</small>`;
  // 카메라가 이끄는 세트(v7.1): 반복은 인정된 횟수/목표와 남은 횟수(시간은 세트를 끝내지 않는다), 시간 운동은 인정된 초와 남은 초(둘을 더하면 세트 시간)
  else if (work && P.gk === 'reps') { const n = repGoal(), r = Math.min(n, P.cr); html = `<b>${r}<i>/${n}</i><u>회</u></b><small>인정 · 남은 ${n - r}회</small>`; cls = fb.good === false || !fb.ok ? 'no' : ''; }
  else if (work && Coach.REPS.includes(id)) { const n = P.lv === 'easy' ? 0 : SC.repsIn(id, P.lv, cur().sec); html = `<b>${Math.max(0, tot.reps - P.seg.reps)}${n ? `<i>/${n}</i>` : ''}<u>회</u></b><small>인정 · 남은 ${P.left}초</small>`; cls = fb.good === false ? 'no' : ''; }
  else if (work) { html = `<b>${P.cs}<u>초</u></b><small>인정 · 남은 ${P.left}초</small>`; cls = fb.good ? 'ok' : 'no'; }
  else html = `${sw}<b>${P.left}</b>${sw ? '' : `<small>${P.phase === 'work' ? '초' : '초 후 시작'}</small>`}`;
  if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; }
  if (el.dataset.c !== cls) { el.dataset.c = cls; el.classList.toggle('ok', cls === 'ok'); el.classList.toggle('no', cls === 'no'); }
  el.classList.toggle('stk', isStuck()); // 서 있는 동안에는 숫자만 남기고 아래 줄을 접는다: 크게 띄운 안내 줄(두 줄이 될 수 있다)에 자리를 내준다
}

/* 결과 */
function renderResult() {
  const { e, f, changes, balls, coins, ups } = P.result;
  const done = e.holes.filter(h => h.d < 2).length, reps = sum(e.holes.map(h => h.reps || 0));
  const got = [balls ? `공 ${balls}개` : '', coins ? `코인 ${coins}개` : ''].filter(Boolean).join(' · ');
  const G = SC.goalSec(e), gt = sum(Object.values(G)) || 1;
  // 운동이 투어에서 무엇이 됐는지 한 줄로: 이번 운동 점수(난이도 배율) · 그 주의 합계(주말 대회에서 겨루는 값). 능력치 칸에는 어느 목적의 운동에서 왔는지
  const lv = SC.lvKey(e.lv), pt = Math.round(Golf.xpFor(e) * 10) / 10, wk = Math.round(Golf.weekStats(S.history, Golf.weekOf(e.date)).xp);
  const grow = pt > 0 ? `운동 점수 +${pt}점${Golf.LVMUL[lv] !== 1 ? ` (${LEVELS[lv].name} ×${Golf.LVMUL[lv]})` : ''} · 이번 주 ${wk}점` : '';
  const ballsNow = S.golf ? (S.golf.test ? '∞' : S.golf.balls) : balls; // 투어와 같은 표시 (테스트 모드면 ∞)
  const nx = nextAt(S.plan, new Date());
  $('#play').innerHTML = `<div class="in">
    <h1 style="margin-top:20px">오늘 운동 끝</h1>
    <p class="dim">${minLabel(e.min)} 루틴 · ${LEVELS[lv].name} · ${e.date.replace(/-/g, '.')}</p>
    ${P.result.saved === false ? '<p class="savebad" role="alert">이 운동을 저장하지 못했어요 · 저장 공간을 확인하고, 기록 탭에서 백업을 내보내 주세요</p>' : ''}
    <div class="tiles"><div><b>${mmss(e.dur)}</b>운동 시간</div><div><b>${done}/${e.holes.length}</b>완료</div>${e.cam ? `<div class="vr"><b>${Math.round(e.vr * 100)}%</b>카메라 인정</div>` : ''}${f != null ? `<div><b>${f}점</b>자세 점수</div>` : ''}${reps ? `<div><b>${reps}회</b>${e.cam ? '인정된 반복' : '자동 카운트'}</div>` : ''}<div><b>${streak()}일</b>연속</div></div>
    ${P.result.learned > 0 ? `<p class="dim lrnr">새 동작 ${P.result.fresh}개를 익히느라 준비가 ${SC.durText(P.result.learned)} 길었어요 · 운동 시간에 들어 있어요</p>` : ''}
    ${got || ups.length ? `<button class="golfcta" data-golf><span><small>바로 투어</small><b>${got ? got + ' 받음' : '능력치가 올랐어요'}</b>${ups.length ? `<span class="ups">${ups.map(u => `<i>${STAT_NAME[u.k]} ${u.from}<s>→</s>${u.to}<u>${GOALS[STAT_FROM[u.k]]}</u></i>`).join('')}</span>` : ''}${grow ? `<em class="grow">${grow}</em>` : ''}<em>지금 공 ${ballsNow}개 · 라운드 하러 가기</em></span><i aria-hidden="true">⛳</i></button>` : ''}
    <h2>목적별로 쓴 시간</h2>
    <div class="gw dark">${GKEYS.map(g => `<div><span>${GOALS[g]}</span><i><em class="${g}" style="width:${G[g] / gt * 100}%"></em></i><b>${mmss(G[g])}</b></div>`).join('')}</div>
    <h2>오늘 단련한 부위</h2>
    <div class="bm dark">${bodyMap(e.load)}<div><p class="lead">${topRegions(e.load, 4).join(' · ')}</p>${Object.entries(e.load).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<p class="rl"><span>${REGIONS[k]}</span><b>${mmss(v)}</b></p>`).join('')}</div></div>
    ${changes.length ? `<h2>다음 추천에 반영돼요</h2><ul class="why dark">${changes.slice(0, 5).map(([id, a, b]) => `<li>${xName(id, e.lv)}: 시간 ×${a} → ×${b} (${b > a ? '늘림' : '줄임'})</li>`).join('')}</ul>` : ''}
    ${checkDue() ? `<div class="nextplan"><div><small>정렬 지수</small><b>이번 주 체크가 아직이에요</b></div><button class="btn" data-check>1분 체크</button></div>` : ''}
    <div class="nextplan"><div><small>다음 운동</small><b>${nx ? dayLabel(nx) + ' · ' + minLabel(S.plan.min) : '아직 안 정했어요'}</b></div><button class="btn" data-plan>${nx ? '바꾸기' : '정하기'}</button></div>
    <div class="ctrl" style="grid-template-columns:1fr"><button class="main" id="home">홈으로</button></div></div>`;
}

/* ---------- 이벤트 ---------- */
// 다시 그린 뒤에도 키보드 초점이 그 자리에 남게: 누른 버튼이 초점을 갖고 있었으면 같은 버튼(같은 id 또는 data-*)을 다시 찾아 초점을 준다
function keepFocus(t, redraw) {
  const had = document.activeElement === t, key = t.id ? '#' + t.id : ['lv', 'min', 'libf'].map(k => (t.dataset[k] != null ? `[data-${k}="${t.dataset[k]}"]` : '')).join('');
  redraw();
  if (!had || !key) return;
  const el = ($('#sheet').hidden ? $('#view') : $('#sheetBody')).querySelector(key);
  if (el) el.focus({ preventScroll: true });
}
// 다시 그리지 않는 3칸 선택(성별, 일정의 운동 길이): 고른 칸만 켜고 탭 순서도 그 칸으로
function pickRadio(t) { for (const b of t.parentElement.children) { const on = b === t; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; } }
document.addEventListener('click', async e => {
  const t = e.target.closest('button,a'); if (!t) return;
  const d = t.dataset;
  if (P) wakeAudio(); // 전화·잠금 뒤 멈춘 안내음은 화면을 누를 때 다시 켜진다
  if (d.min) { S.min = +d.min; save(); keepFocus(t, route); return; }
  if (d.lv) { // 난이도 바꾸기: 홈은 다시 그리고, 시트 안에서는 보던 시트(운동 안내 또는 루틴, 보던 위치 그대로)를 다시 그림
    S.level = okLevel(d.lv); save(); announce(`${LEVELS[S.level].name} · ${lvDesc(S.level)}`);
    keepFocus(t, () => { if ($('#sheet').hidden) route(); else if (d.ex) exSheet(d.ex, d.back); else { routineTop = $('#sheetBody').scrollTop; routineSheet(true); } });
    return;
  }
  if (d.gender) { S.profile.gender = okGender({ gender: d.gender }); save(); pickRadio(t); figRefresh(); return; } // 안내 캐릭터도 바로 바뀐다 (펼쳐 둔 도감)
  if (d.mode) { // 동작 구성 바꾸기: 추천을 새로 짠다(홈으로 가면 바로 그 구성). 직접 골랐으니 '단순으로 바뀌었어요' 알림도 거둔다
    S.mode = okMode(d.mode); delete S.tip; save(); recCache = null; pickRadio(t);
    const el = $('#modeD'); if (el) el.textContent = MODES[S.mode].desc;
    if (libOpen) libFill(); // 펼쳐 둔 도감의 순서와 '기본' 표시
    announce(`${MODES[S.mode].name} · ${MODES[S.mode].desc}`); return;
  }
  if (d.lstep) { lrnPick(t); return; }
  if ('lslow' in d) { // 천천히: 절반 속도. 다음에 여는 익히기 화면에도 그대로 (줄 어디를 눌러도 바뀐다)
    lrnSlow = !lrnSlow; t.setAttribute('aria-checked', lrnSlow);
    const L = t.closest('.lrn'); if (L) { if (lrnSlow) L.dataset.slow = 1; else delete L.dataset.slow; }
    return;
  }
  if (d.learn) { // 새 동작 미리 익히기: 홈이나 루틴에서 들어올 때는 어디서 왔는지(루틴이면 보던 위치도) 기억하고 천천히 보여 준다. 넘길 때 키보드 초점은 다음(마지막에서는 시작) 버튼에
    if (d.from) { learnFrom = d.from; if (d.from === 'routine') routineTop = $('#sheetBody').scrollTop; lrnSlow = true; }
    const had = document.activeElement === t;
    learnSheet(+d.learn);
    if (had) { const b = $('#sheetBody .go2 .btn.big'); if (b) b.focus({ preventScroll: true }); }
    return;
  }
  if ('start' in d) { const r = rec(); realStart(); startSession(r); return; } // 미리 본 루틴 그대로
  if ('planstart' in d) { S.min = S.plan.min; const r = rec(); realStart(); startSession(r); return; }
  if (d.ex) { if (d.back) routineTop = $('#sheetBody').scrollTop; exSheet(d.ex, d.back); return; }
  if ('routine' in d) { routineSheet(t.classList.contains('back')); return; }
  if (d.libf) { libF = d.libf; keepFocus(t, libFill); return; }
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
    t.classList.toggle('on'); t.setAttribute('aria-pressed', p.days.includes(i)); save(); return;
  }
  if (d.pmin || d.plead) {
    if (d.pmin) S.plan.min = +d.pmin; if (d.plead) S.plan.lead = +d.plead;
    if (t.hasAttribute('aria-checked')) pickRadio(t); else for (const b of t.parentElement.children) b.classList.toggle('on', b === t);
    S.notified = ''; save(); return;
  }
  if ('close' in d) { closeSheet(); return; }
  if (d.rate !== undefined) { rate(+d.rate); return; }
  switch (t.id) {
    case 'demoClear': realStart(); save(); recCache = null; route(); break; // 운동을 시작할 때와 같은 목록을 이어 간다 (카메라·소리 설정, 투어)
    case 'warnOk': if (lost) lostSeen = true; notice = ''; renderTop(); break;
    case 'tipOk': delete S.tip; save(); route(); break;
    case 'tipFull': S.mode = 'full'; delete S.tip; save(); recCache = null; announce(`${MODES.full.name} · ${MODES.full.desc}`); route(); break; // 알림에서 바로 예전 구성으로
    case 'reloadApp': location.reload(); break;
    case 'saveCheck': {
      if (!draftCheck || !Object.keys(draftCheck).length) { t.textContent = '하나 이상 골라 주세요'; break; }
      realStart();
      S.checks = S.checks.filter(c => c.date !== today());
      S.checks.push({ date: today(), ...draftCheck }); draftCheck = null; save(); closeSheet(); break;
    }
    case 'quit':
      if (P.quit) { savePartial(); exitPlay(); }
      else { P.quit = true; t.textContent = '정말 나갈까요?'; t.blur(); setTimeout(() => { if (P && P.quit) { P.quit = false; const q = $('#quit'); if (q) q.textContent = '나가기'; } }, 3000); } // 초점을 놓는다: 이어서 스페이스(일시정지)를 눌러도 나가기가 확정되지 않게
      break;
    case 'pause': togglePause(); break;
    case 'figBtn': case 'figBtn2': playLearn(); break;
    case 'skip': P.phase = 'rate'; P.cres = null; rate(2, true); break;
    case 'next': case 'bigGo': P.left = 0; advance(); retick(); break; // 누른 때부터 1초씩: 세트의 첫 1초가 짧아지지 않고, 세트 시계와 남은 시간이 나란히 간다
    case 'home': exitPlay(); location.hash = '#home'; break;
    case 'rateHold': P.rateHold = true; renderRate(); break;
    case 'camQuick': S.cam = !S.cam; save(); keepFocus(t, route); break;
    case 'camSheet': S.cam = !S.cam; save(); keepFocus(t, () => { routineTop = $('#sheetBody').scrollTop; routineSheet(true); }); break;
    case 'voiceBtn': S.voice = !S.voice; save(); updVoice(); renderCam(); if (S.voice) say('음성 안내를 켰어요'); else Voice.stop(); break; // 켤 때의 이 말이 (누르는 동작 안에서) 말하기를 열어 준다
    case 'camBtn': if (!P || !P.camMode) break; if (P.camState === 'on' || P.camState === 'loading') { camStop(); renderCam(); } else camStart(); break;
    case 'icsBtn': {
      const txt = ics();
      if (!txt) { t.textContent = '요일을 먼저 골라 주세요'; break; }
      const ok = await saveFile('baro-plan.ics', txt, 'text/calendar');
      t.textContent = ok ? '캘린더 파일을 저장했어요' : '이 화면에선 저장할 수 없어요';
      break;
    }
    case 'swNotify': {
      if (!S.plan.notify && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch (e) {} }
      S.plan.notify = !S.plan.notify; S.notified = ''; save();
      t.setAttribute('aria-checked', S.plan.notify);
      const pt = $('#permTxt'); if (pt) pt.textContent = permText();
      break;
    }
    case 'swCam': S.cam = !S.cam; save(); t.setAttribute('aria-checked', S.cam); break;
    case 'swSound': S.sound = !S.sound; save(); t.setAttribute('aria-checked', S.sound); if (S.sound) beep(); break;
    case 'swVoice': S.voice = !S.voice; save(); t.setAttribute('aria-checked', S.voice); if (S.voice) say('음성 안내를 켰어요'); else Voice.stop(); break;
    case 'backupOut': {
      if (S.demo) { t.textContent = '아직 내 기록이 없어요'; break; }
      const ok = await saveFile(`baro-backup-${today()}.json`, JSON.stringify({ app: 'baro', exported: new Date().toISOString(), data: S }), 'application/json');
      t.textContent = ok ? '저장했어요' : '이 화면에선 저장할 수 없어요';
      break;
    }
    case 'resetProg': S.prog = {}; save(); t.textContent = '초기화했어요'; break;
    // 운동 기록 지우기: 운동·주간 체크 기록과 시간 배율만. 설정과 바로 투어(쌓은 능력치·코인·클럽)는 그대로 둔다 (V6 3.1 '기록이 지워져도 유지')
    case 'wipe':
      if (t.dataset.sure) { S = Object.assign(fresh(), keepPrefs()); save(); recCache = null; route(); }
      else { t.dataset.sure = '1'; t.textContent = '한 번 더 누르면 삭제'; }
      break;
    // 바로 투어 처음부터: 코인·클럽·능력치·라운드·주간 기록을 지운다. 지난 운동은 이미 받은 것으로 두어 다시 쌓이지 않는다(120타에서 다시 시작)
    case 'tourReset':
      if (t.dataset.sure) { S.golf = Golf.blank(S.history, S.golf); save(); route(); }
      else { t.dataset.sure = '1'; t.textContent = '한 번 더 누르면 초기화'; }
      break;
    // 화면을 그리지 못했을 때의 '처음부터 시작': 설정까지 모두 지운다
    case 'wipeAll':
      if (t.dataset.sure) { S = fresh(); save(); recCache = null; route(); }
      else { t.dataset.sure = '1'; t.textContent = '한 번 더 누르면 삭제'; }
      break;
    case 'lostOut': {
      let raw = null; try { raw = localStorage.getItem(LOST_KEY); } catch (e) {}
      const ok = raw != null && await saveFile(`baro-unreadable-${today()}.json`, raw, 'application/json');
      t.textContent = ok ? '저장했어요' : '이 화면에선 저장할 수 없어요';
      break;
    }
    case 'lostDel':
      if (t.dataset.sure) { try { localStorage.removeItem(LOST_KEY); } catch (e) {} lost = false; route(); }
      else { t.dataset.sure = '1'; t.textContent = '한 번 더'; }
      break;
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'planTime' && /^\d\d:\d\d$/.test(e.target.value)) { S.plan.time = e.target.value; S.notified = ''; save(); }
  // 출생 연도: 이번 주에 이미 운동을 했으면 단순 구성에는 다음 주 월요일부터 쓴다(그 주의 루틴이 주중에 바뀌지 않게: SC.setBirth). 일반 구성과 기록 탭의 목표선은 바로 바뀐다
  if (e.target.id === 'birthYear') { const y = +e.target.value; S.profile = SC.setBirth(S.profile, y >= 1930 && y <= 2015 ? y : null, today(), !S.demo && S.history.some(h => h.date >= monday())); save(); recCache = null; route(); }
  if (e.target.id === 'camFile' && e.target.files[0] && P && P.camMode) camStart(e.target.files[0]);
  if (e.target.id === 'backupIn' && e.target.files[0]) importBackup(e.target.files[0], e.target);
});
// 백업 불러오기: 먼저 파일을 점검해 깨끗한 상태로 만들고(SC.readState), 덮어쓰기 전에 한 번 묻고, 두 화면이 그려지는지 확인한 뒤에야 바꾸고 저장한다.
// 어디서든 실패하면 지금 기록은 그대로 남는다
async function importBackup(file, input) {
  const lab = input.parentElement, tell = t => { if (lab.isConnected) lab.firstChild.textContent = t + ' '; };
  const prev = S;
  try {
    const j = JSON.parse(await file.text()), d = j && j.app === 'baro' ? j.data : j;
    const r = SC.readState(d, Golf.clean);
    if (!r) throw new Error('형식');
    const m = r.state;
    if (!prev.demo && prev.history.length && !confirm(`지금 기록(${prev.history.length}회)을 백업 기록(${m.history.length}회)으로 바꿀까요?${r.dropped ? `\n(읽을 수 없는 기록 ${r.dropped}개는 빠져요)` : ''}`)) return;
    if (!m.profile.gender) m.profile.gender = prev.profile.gender; // 백업에 캐릭터가 없으면 지금 것
    SC.importMode(m, d, prev); // 동작 구성이 없는 옛 백업: 지금 고른 구성 그대로. 알림은 결과가 단순일 때만(처음 쓰는 기기라면 단순으로 바뀌었다고 알린다)
    m.demo = false; delete m.draft;
    S = m; recCache = null; dry = true; // 저장하지 않고 먼저 그려 본다
    try { homeView(); statsView(); } finally { dry = false; }
    save(); route();
    if (r.dropped) { notice = `백업에서 읽을 수 없는 기록 ${r.dropped}개는 빼고 불러왔어요`; renderTop(); }
  } catch (e) { S = prev; recCache = null; tell('바로 백업 파일이 아니에요'); }
  finally { input.value = ''; }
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
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet();
  // 3칸 선택은 화살표로 옮기고, 옮기면 바로 선택된다 (라디오 버튼과 같은 조작)
  const r = e.target.closest && e.target.closest('[role=radio]');
  if (r && /^Arrow(Left|Right|Up|Down)$/.test(e.key)) {
    const all = [...r.closest('[role=radiogroup]').querySelectorAll('[role=radio]')], n = all[(all.indexOf(r) + (/Right|Down/.test(e.key) ? 1 : all.length - 1)) % all.length];
    e.preventDefault(); n.focus(); n.click();
  }
  // 스페이스 = 일시정지. 운동 화면의 버튼에 초점이 있으면 그 버튼이 눌리는 것이 먼저다(그대로 둔다)
  // 단계별 보기가 운동 화면을 덮고 있는 동안에는 받지 않는다 (보는 사이에 밑에서 운동이 다시 흐르지 않게)
  if (P && e.key === ' ' && P.phase !== 'rate' && P.phase !== 'done' && $('#sheet').hidden && !(e.target.closest && e.target.closest('button,a,input,label'))) { e.preventDefault(); togglePause(); }
});
window.addEventListener('hashchange', () => { if (!P) route(); });
window.addEventListener('pagehide', () => Voice.stop());
// 앱으로 돌아왔을 때: 알림 확인, 화면 켜짐 유지 다시 요청, 멈춘 안내음 다시 켜기, 새 버전 확인.
// 운동 중에 화면이 5초 넘게 꺼져 있었으면 그동안 타이머가 멈춰 있었다고 알려 준다 (카메라가 멈췄으면 coach.js가 'stalled'로 알려 와 다시 연결한다)
let hiddenAt = 0, hiddenAct = 0, updAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); hiddenAct = P ? P.tk : 0; Voice.stop(); return; } // 가려지면 하던 말을 멈춘다 (돌아왔을 때 밀린 말이 쏟아지지 않게)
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
  if (Date.now() - updAt > 3600e3) { updAt = Date.now(); try { navigator.serviceWorker && navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => {}); } catch (e) {} } // 떠 있던 앱을 다시 볼 때 새 버전 확인 (한 시간에 한 번)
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
  if (!P) route();
});

/* ---------- 시작 ---------- */
if ('serviceWorker' in navigator) {
  // 새 버전의 서비스 워커가 넘겨받으면(controllerchange) 이 화면은 아직 옛 파일이다. 쉬고 있으면 바로 다시 열고, 무언가 하는 중이면 '새 버전' 줄만 띄운다
  const had = !!navigator.serviceWorker.controller; // 처음 설치(넘겨받을 옛 버전이 없음)에는 다시 열 필요가 없다
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had || reloaded) return;
    const busy = !!P || tourOpen() || !$('#sheet').hidden || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
    if (busy || document.hidden) { update = true; renderTop(); } else { reloaded = true; location.reload(); }
  });
  navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'ai-ready') fillOffline(); }); // 자세 인식 파일을 다 받았다
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => fillOffline()).catch(() => { offlineReady = 'unsupported'; });
} else offlineReady = 'unsupported';
checkOffline();
route();
setInterval(checkReminder, 30000);
checkReminder();
recoverDraft();
}

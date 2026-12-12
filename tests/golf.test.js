// 바로 투어 테스트: node tests/golf.test.js
global.window = {};
const D = require('path').join(__dirname, '..');
require(D + '/data.js'); require(D + '/session.js'); require(D + '/golf.js');
const Gf = window.Golf, SC = window.SC;
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) fail++; };
const today = '2026-12-12';
const IDS = ['ppt', 'bridge', 'openBook', 'plank', 'wgs', 'hipFlexor', 'deadbug', 'catCow', 'child'];
const entry = (date, min, n, extra = {}) => ({ date, t: Date.parse(date + 'T08:00:00') + n, min, holes: Array.from({ length: n }, (_, i) => ({ id: IDS[i % 9], sets: 2, sec: 40, d: 0, form: null })), ...extra });
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const sum3 = o => o.dist + o.acc + o.stab;
const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// 1) 공: 루틴 시간 그대로, 중간 종료는 비율, 지난 기록은 2주만, 중복 지급 없음
ok(Gf.ballsFor(entry(today, 30, 9)) === 30, '30분 루틴 = 공 30개');
ok(Gf.ballsFor(entry(today, 30, 6, { partial: true })) === 20, '30분 중 6/9 끝냄 = 20개');
ok(Gf.ballsFor(entry(today, 60, 18)) === 60, '1시간 = 60개');
{
  // 건너뛰거나 '못 끝냄'인 운동은 세지 않는다. 전부 건너뛰면 공도 성장 점수도 주간 운동 점수도 0
  const skipAll = entry(today, 60, 18, { dur: 6, lv: 'normal', cam: true, vr: 1 }); skipAll.holes.forEach(h => Object.assign(h, { d: 2, skip: true }));
  const some = entry(today, 30, 9, { lv: 'normal' }); some.holes[0].d = 2; some.holes[1].d = 2; some.holes[1].skip = true; some.holes[2].d = 1;
  ok(Gf.ballsFor(skipAll) === 0 && Gf.xpFor(skipAll) === 0 && Gf.coinsFor(skipAll) === 0 && Gf.weekStats([skipAll], Gf.weekOf(today)).xp === 0 && Gf.weekStats([skipAll], Gf.weekOf(today)).min === 0 && Gf.weekStats([skipAll], Gf.weekOf(today)).days === 0, '18개를 모두 건너뛴 1시간 루틴 = 공 0 · 성장 점수 0 · 코인 0 · 주간 운동 점수 0 · 운동한 날 0');
  ok(Gf.ballsFor(some) === 23 && near(Gf.xpFor(some), 23), `9개 중 2개를 건너뛰거나 못 끝냄 = 30 × 7/9 → ${Gf.ballsFor(some)}개 ('힘듦'은 끝낸 것)`);
  const sp = entry(today, 30, 6, { partial: true }); sp.holes[5].d = 2; ok(Gf.ballsFor(sp) === 16, '중간 종료 + 건너뜀: 30 × 5/9 → 16개');
  ok(Gf.ballsFor(entry(today, 30, 9, { dur: 300 })) === 6 && Gf.ballsFor(entry(today, 30, 9, { dur: 1500 })) === 30 && Gf.ballsFor(entry(today, 30, 9, { dur: 0 })) === 30, '넘기기만 해서 5분 만에 끝낸 30분 루틴은 쓴 시간만큼(6개), 25분이면 그대로, 시간 기록이 없는 옛 기록도 그대로');
  const gs = { balls: 0, paid: [], started: false }, rs = Gf.pay(gs, { history: [skipAll] }, today);
  ok(rs.balls === 0 && rs.coins === 0 && sum3(gs.xp) === 0 && !rs.ups.length && sum3(Gf.statsOf(gs.xp)) === 0, '전부 건너뛴 운동으로는 능력치가 오르지 않음');
}
{
  const g = { balls: 0, paid: [], started: false };
  const h = [entry('2026-11-20', 30, 9), entry('2026-12-01', 30, 9), entry('2026-12-10', 10, 6), entry('2026-12-12', 30, 9)];
  const got = Gf.grant(g, h, today, false);
  ok(got === 70 && g.balls === 70, '처음: 최근 2주만 소급 (30+10+30) = ' + got);
  ok(Gf.grant(g, h, today, false) === 0, '같은 기록은 다시 안 줌');
  h.push(entry('2026-12-12', 60, 18)); ok(Gf.grant(g, h, today, false) === 60 && g.balls === 130, '새 운동 60분 → +60');
  const g2 = { balls: 0, paid: [], started: false }; ok(Gf.grant(g2, h, today, true) === 0 && !g2.started, '예시 기록 중에는 지급 안 함');
  // 기록이 400번을 넘어도 옛 운동을 다시 주지 않음
  const many = Array.from({ length: 450 }, (_, i) => entry(SC.shift(today, i - 449), 10, 6, { t: 1e12 + i })), g3 = { balls: 0, paid: [], started: false };
  Gf.grant(g3, many, today, false); ok(Gf.grant(g3, many, today, false) === 0, '기록 450번: 두 번째에는 0개');
}

// 2) 성장: 운동 → 경험치 → 능력치 (V6 3.1)
{
  ok(near(Gf.xpFor(entry(today, 30, 9)), 25.5) && Gf.xpFor(entry(today, 30, 9, { lv: 'normal' })) === 30 && near(Gf.xpFor(entry(today, 30, 9, { lv: 'hard' })), 34.5), '1분 = 1점 × 난이도 배율 (옛 기록·이지 0.85, 보통 1, 하드 1.15)');
  ok(Gf.xpFor(entry(today, 30, 6, { partial: true, lv: 'normal' })) === 20, '중간 종료는 공과 같은 비율');
  const e = entry(today, 60, 9, { lv: 'normal' }), x = Gf.xpSplit(e), gs = SC.goalSec(e), tot = gs.pelvis + gs.mobility + gs.strength;
  ok(near(sum3(x), 60) && near(x.dist, 60 * gs.strength / tot) && near(x.acc, 60 * gs.mobility / tot) && near(x.stab, 60 * gs.pelvis / tot), `목적 비중대로 나눔: 하체·코어→비거리 ${x.dist.toFixed(1)}, 유연성→정확도 ${x.acc.toFixed(1)}, 골반→안정감 ${x.stab.toFixed(1)}`);
  const u = Gf.xpSplit({ date: today, min: 60, lv: 'normal', holes: [] }, SC.TARGET);
  ok(near(u.dist, 15) && near(u.acc, 21) && near(u.stab, 24), '비중을 알 수 없으면 추천 목표 비중대로 (0.25 · 0.35 · 0.4)');
  const T = SC.TARGET, full = { dist: 10800 * T.strength, acc: 10800 * T.mobility, stab: 10800 * T.pelvis };
  const z = Gf.statsOf({ dist: 0, acc: 0, stab: 0 }), f = Gf.statsOf(full), half = Gf.statsOf({ dist: full.dist / 2, acc: full.acc / 2, stab: full.stab / 2 });
  ok(sum3(z) === 0 && f.dist === 100 && f.acc === 100 && f.stab === 100, '경험치 0 = 0, 매일 1시간 × 180일(추천 비중) = 모두 100');
  ok(half.dist === 64 && half.acc === 64 && half.stab === 64, '절반이면 64 (수준 = 비율^0.65: 처음엔 빨리, 갈수록 천천히)');
  const mo = Gf.statsOf({ dist: 900 * T.strength, acc: 900 * T.mobility, stab: 900 * T.pelvis }); ok(mo.dist === 20, '하루 30분 × 30일 → 약 20');
  const T40 = SC.targetFor(1976, 2026).t, f40 = Gf.statsOf({ dist: 10800 * T40.strength, acc: 10800 * T40.mobility, stab: 10800 * T40.pelvis }, T40);
  ok(f40.dist === 100 && f40.acc === 100 && f40.stab === 100 && Gf.statsOf(full, T40).dist < 100, '만점 기준은 나이에 맞춘 추천 비중을 따름');
  const ck = [{ date: '2026-12-10', wall: 1, rot: 2, core: 3 }], b = Gf.statsOf({ dist: 0, acc: 0, stab: 0 }, T, ck, today);
  ok(b.stab === 4 && b.acc === 2 && b.dist === 0, '주간 체크 보너스: 좋음 +4, 보통 +2, 나쁨 0');
  ok(sum3(Gf.statsOf({ dist: 0, acc: 0, stab: 0 }, T, [{ date: '2026-11-01', wall: 1, rot: 1, core: 1 }], today)) === 0, '35일이 지난 체크는 보너스 없음');
  ok(Gf.statsOf(full, T, [{ date: today, wall: 1, rot: 1, core: 1 }], today).dist === 100, '최대 100');
  ok(Gf.levelOf({ dist: 10, acc: 20, stab: 31 }) === 20 && near(Gf.progress(full), 1) && near(Gf.progress({ dist: full.dist, acc: 0, stab: 0 }), 0.25), '수준 = 세 능력치 평균, 프로까지 진행도');
  ok(Gf.daysToPro({ dist: 0, acc: 0, stab: 0 }) === 180 && Gf.daysToPro(full) === 0 && Gf.daysToPro({ dist: full.dist / 2, acc: full.acc / 2, stab: full.stab / 2 }) === 90 && Gf.daysToPro({ dist: full.dist, acc: full.acc, stab: full.stab - 0.4 }) === 0, '남은 날 = 남은 점수 ÷ 60 (매일 1시간): 0점 180일, 절반 90일');
  // 만점을 넘긴 점수는 덜 찬 능력치로 넘어간다 → 합계 10,800점이면 구성이 어떻든 모두 100
  const sp = Gf.spill({ dist: full.dist + 810, acc: 0, stab: 0 });
  ok(near(sp.dist, full.dist) && near(sp.acc, 810 * 3780 / 8100) && near(sp.stab, 810 * 4320 / 8100) && near(sum3(sp), full.dist + 810), `넘친 810점은 남은 자리 비율대로: 정확도 +${sp.acc.toFixed(0)}, 안정감 +${sp.stab.toFixed(0)}`);
  const lop = Gf.statsOf(Gf.spill({ dist: 6000, acc: 4800, stab: 0 })), keep = Gf.spill({ dist: 100, acc: 200, stab: 300 });
  ok(lop.dist === 100 && lop.acc === 100 && lop.stab === 100 && keep.dist === 100 && keep.acc === 200 && keep.stab === 300 && sum3(Gf.spill({ dist: 9000, acc: 9000, stab: 9000 })) === 10800, '한쪽으로 치우친 10,800점도 모두 100, 안 넘치면 그대로, 다 차면 더 쌓이지 않음');
}
// 요구 5: 앱이 추천한 루틴(SC.recommend)을 보통 난이도로 매일 1시간 × 180일 → 세 능력치 모두 100 (예상 69타)
for (const birth of [null, 1976]) {
  const tgt = SC.targetFor(birth, 2026).t, history = [], g = { balls: 0, paid: [], started: false }; let d = '2026-06-01', half = null, low = 100;
  for (let i = 0; i < 180; i++) {
    const rec = SC.recommend({ history, checks: [], prog: {}, minutes: 60, today: d, target: tgt });
    history.push({ date: d, t: 1e12 + i, min: 60, lv: 'normal', holes: rec.steps.map(h => ({ id: h.id, sets: h.sets, sec: h.sec, d: 0 })) });
    Gf.pay(g, { history, target: tgt }, d); d = SC.shift(d, 1);
    const s = Gf.statsOf(g.xp, tgt); if (i === 89) half = { s, left: Gf.daysToPro(g.xp, tgt), p: Gf.progress(g.xp, tgt) }; if (i === 178) low = Math.min(s.dist, s.acc, s.stab);
  }
  const s = Gf.statsOf(g.xp, tgt);
  ok(s.dist === 100 && s.acc === 100 && s.stab === 100 && Gf.progress(g.xp, tgt) === 1 && Gf.daysToPro(g.xp, tgt) === 0 && Gf.expStrokes(s) === 69 && Gf.expStrokes(s, {}, 'f') === 69, `추천 루틴 매일 1시간 × 180일(${birth || '나이 모름'}) → ${s.dist}/${s.acc}/${s.stab}, 예상 69타`);
  ok(near(half.p, 0.5, 0.001) && half.left === 90 && Gf.levelOf(half.s) >= 60 && low >= 97, `90일째 절반(${half.s.dist}/${half.s.acc}/${half.s.stab}, 남은 ${half.left}일), 179일째 가장 낮은 능력치 ${low}`);
}
{
  // 만점 기준(추천 비중)이 바뀌어도 운동 없이 능력치가 내려가지 않는다: 채운 비율을 그대로 옮김 (출생 연도 입력, 40·60세가 되는 해)
  const T = SC.TARGET, T40 = SC.targetFor(1976, 2026).t, T60 = SC.targetFor(1960, 2026).t, g = { balls: 0, paid: [], started: true, xp: { dist: 1350, acc: 1890, stab: 2160 } };
  Gf.pay(g, { history: [], target: T }, today); const a = Gf.statsOf(g.xp, T);
  Gf.pay(g, { history: [], target: T40 }, today); const b = Gf.statsOf(g.xp, T40);
  Gf.pay(g, { history: [], target: T60 }, today); const c = Gf.statsOf(g.xp, T60);
  Gf.pay(g, { history: [], target: T }, today); const e = Gf.statsOf(g.xp, T);
  ok([a, b, c, e].every(x => x.dist === 64 && x.acc === 64 && x.stab === 64) && near(g.xp.dist, 1350, 0.05) && near(g.xp.stab, 2160, 0.05) && g.tg.pelvis === T.pelvis, '추천 비중이 바뀌어도(기본 → 40대 → 60대 → 기본) 능력치는 64/64/64 그대로');
}
// 지급(pay): 공·코인·경험치를 한 번에, 처음 v6으로 열 때는 전체 기록으로 다시 계산
{
  const h = [entry('2026-09-01', 30, 9), entry('2026-11-20', 30, 9), entry('2026-12-10', 10, 6), entry('2026-12-12', 30, 9, { lv: 'hard', cam: true, vr: 0.82 })];
  const g = { balls: 0, paid: [], started: false }, r = Gf.pay(g, { history: h }, today);
  ok(r.balls === 40 && r.coins === 25 && near(sum3(g.xp), 25.5 + 25.5 + 8.5 + 34.5, 0.02), `처음: 공은 2주만(40), 코인 = round(30 × 0.82) = ${r.coins}, 경험치는 전체 기록 ${sum3(g.xp).toFixed(1)}`);
  ok(near(sum3(r.xp), sum3(g.xp), 0.2) && r.ups.length === 3 && r.ups.every(u => u.from === 0 && u.to > 0), '이번에 받은 경험치와 오른 능력치(ups)를 돌려줌');
  const again = Gf.pay(g, { history: h }, today); ok(again.balls === 0 && again.coins === 0 && sum3(again.xp) === 0 && !again.ups.length, '같은 기록은 다시 안 줌');
  const before = { ...g.xp }; Gf.pay(g, { history: [] }, today);
  ok(g.xp.dist === before.dist && g.xp.stab === before.stab, '기록이 지워져도 누적은 줄지 않음');
  // v5에서 쓰던 상태: 공은 이미 받았고 경험치만 없음 → 전체 기록으로 다시 계산, 공은 다시 안 줌
  const v5 = { balls: 7, started: true, paid: h.slice(0, 3).map(Gf.entryKey), stats: { dist: 30, acc: 30, stab: 30, day: today } }, m = Gf.pay(v5, { history: h }, today);
  ok(m.balls === 30 && v5.balls === 37 && near(sum3(v5.xp), 94, 0.02) && near(sum3(m.xp), 34.5, 0.2), `v5 → v6: 누적은 전체 기록(${sum3(v5.xp).toFixed(1)}), 이번 보상은 새 운동만 (공 ${m.balls}, 경험치 ${sum3(m.xp).toFixed(1)})`);
  const d = { balls: 0, paid: [], started: false }, dr = Gf.pay(d, { history: h, demo: true }, today);
  ok(dr.balls === 0 && dr.coins === 0 && !d.xp && !d.started, '예시 기록으로는 아무것도 쌓이지 않음');
  ok(Gf.coinsFor(entry(today, 30, 9, { cam: true, vr: 0.5 })) === 15 && Gf.coinsFor(entry(today, 30, 9, { vr: 0.9 })) === 0 && Gf.coinsFor(entry(today, 30, 9, { cam: true })) === 0 && Gf.coinsFor(entry(today, 30, 6, { partial: true, cam: true, vr: 1 })) === 20, '코인 = round(공 × 카메라 인정 비율), 카메라 모드만');
}

// 3) 코스·지형, 여자 티
const L = Gf.LINKS;
ok(L.holes.length === 18 && Gf.parOf(L) === 72 && Gf.lenOf(L, 'm') === 6500, '해안 링크스 18홀 파 72 · 6,500m');
{ const h = L.holes[0]; ok(Gf.lie(h, 0, 0) === 'tee' && Gf.lie(h, 0, 200) === 'fairway' && Gf.lie(h, 0, h.len) === 'green' && Gf.lie(h, 14, 250) === 'bunker' && Gf.lie(h, 40, 200) === 'rough' && Gf.lie(h, 120, 200) === 'ob', '지형 판정'); }
{ const h = L.holes[1]; ok(Gf.lie(h, 40, 230) === 'water', '물 판정'); }
{
  const F = Gf.holesOf(L, 'f'), M = Gf.holesOf(L, 'm');
  ok(M === L.holes && M.every(h => h.tee.x === 0 && h.tee.y === 0 && h.tlen === h.len && Gf.teeBall(h).y === 0), '남자 티는 그대로 (0, 0)');
  ok(F.length === 18 && F.every((h, i) => h.tlen % 5 === 0 && h.tlen / M[i].len > 0.86 && h.tlen / M[i].len < 0.9 && h.len === M[i].len && h.par === M[i].par && h.tee.y === h.len - h.tlen), '여자 티: 홀마다 약 88%, 5m 단위, 핀 위치는 같음');
  ok(Gf.lenOf(L, 'f') === 5720, '여자 티 합계 5,720m (88%)');
  ok(F.every(h => { const b = Gf.teeBall(h); return b.lie === 'tee' && Gf.lie(h, b.x, b.y) === 'tee' && Gf.lie(h, 0, 0) !== 'tee' && near(Math.hypot(h.dx - b.x, h.len - b.y), h.tlen, 1.5); }), '여자 티: 출발 위치가 티 지형이고 핀까지 거리 = 표시 길이');
  const r = Gf.newRound('links', today, 'f'); ok(r.g === 'f' && r.ball.y === F[0].tee.y && Gf.newRound('links', today).g === 'm' && Gf.newRound('links', today).ball.y === 0, '새 라운드는 성별의 티에서 시작');
}

// 4) 클럽: 거리표(V6 3.2), 자동 선택
const pl = (v, gender = 'm', clubs = {}) => ({ stats: { dist: v, acc: v, stab: v }, gender, clubs });
const st = { dist: 50, acc: 50, stab: 50 };
{
  const tee = { x: 0, y: 0, lie: 'tee' }, h = L.holes[0], row = (v, g) => { const l = Gf.clubs(tee, h, pl(v, g)), i = l.filter(c => c.id === 'iron'); return [l[0].max, i[0].max, i[5].max, Gf.maxOf('wedge', pl(v, g))].map(Math.round).join(' '); };
  ok(row(0, 'm') === '170 130 85 60' && row(100, 'm') === '275 200 140 105', '남자 거리표: 드라이버·4번·9번·웨지 0 → 100');
  ok(row(0, 'f') === '125 95 62 45' && row(100, 'f') === '235 170 118 90', '여자 거리표');
  ok(row(50, 'm') === '223 165 113 83' && row(50, 'f') === '180 133 90 68', '사이 값은 직선 보간');
  const list = Gf.clubs(tee, h, st), i = list.filter(c => c.id === 'iron');
  ok(list[0].id === 'driver' && i.length === 6 && i.every((c, k) => !k || c.max < i[k - 1].max) && near(i[2].max, 165 - 2 * (165 - 112.5) / 5, 0.6), '티샷 클럽 목록: 드라이버 + 4~9번 아이언 (5~8번은 4번과 9번 사이), 능력치만 넘겨도 됨');
  ok(Gf.club(tee, h, st).id === 'driver', '파4 티샷 = 드라이버');
  ok(Gf.club(tee, L.holes[2], st).id === 'iron', '파3 티샷 = 아이언');
  // 파3이라도 4번 아이언으로 그린 앞에 못 닿으면 드라이버를 꺼낼 수 있다 (물을 넘겨야 하는 3번 홀의 짧은 선수)
  const F = Gf.holesOf(L, 'f'), ids = (b, hh, p) => Gf.clubs(b, hh, p).map(c => c.id);
  ok(Gf.club(tee, L.holes[2], pl(0)).id === 'driver' && Gf.club(Gf.teeBall(F[2]), F[2], pl(0, 'f')).id === 'driver' && !ids(tee, L.holes[2], pl(50)).includes('driver') && !ids(tee, L.holes[11], pl(0)).includes('driver') && ids(Gf.teeBall(F[11]), F[11], pl(0, 'f')).includes('driver'), '파3: 4번 아이언이 그린에 못 닿을 때만 드라이버 (남 0의 3번 홀 · 여 0의 3·12번 홀), 닿으면 아이언');
  { const hf = F[2], b = Gf.teeBall(hf), c = Gf.club(b, hf, pl(0, 'f')), land = b.y + c.max * Gf.idealPower(c, b, hf); ok(land > hf.wt[0][3] + 30, `여 능력치 0 · 3번 홀 앞 티: 드라이버 ${c.max}m로 물(${hf.wt[0][2]}~${hf.wt[0][3]}m)을 ${Math.round(land - hf.wt[0][3])}m 넘겨 떨어짐`); }
  ok(Gf.club({ x: 0, y: 352, lie: 'green' }, h, st).id === 'putter', '그린 = 퍼터');
  const at = (d, p, lie = 'fairway') => ({ ball: { x: 0, y: h.len - d, lie }, p });
  const pick = ({ ball, p }) => Gf.club(ball, h, p), has = ({ ball, p }) => Gf.clubs(ball, h, p).some(c => c.id === 'approach');
  ok(pick(at(55, pl(0))).id === 'approach' && pick(at(65, pl(0))).id === 'iron' && pick(at(100, pl(100))).id === 'approach' && pick(at(40, pl(0, 'f'))).id === 'approach' && pick(at(50, pl(0, 'f'))).id === 'iron', '어프로치 기본 선택은 웨지 거리 안 (남 0: 60m, 남 100: 105m, 여 0: 45m)');
  ok(has(at(90, pl(0))) && !has(at(96, pl(0))) && has(at(160, pl(100))) && !has(at(166, pl(100))), '어프로치를 고를 수 있는 거리도 웨지에 비례 (× 1.57)');
  const chip = pick(at(15, pl(50))), pitch = pick(at(40, pl(50))), fullw = pick(at(80, pl(50)));
  ok(chip.max === 21 && near(pitch.max, 56) && near(fullw.max, 82.5) && fullw.full === fullw.max, `어프로치 게이지는 남은 거리 × 1.4 (15m → ${chip.max}m, 40m → ${pitch.max}m, 최대 웨지 풀스윙)`);
  const lo = Gf.club(tee, h, pl(30)), hi = Gf.club(tee, h, pl(90));
  ok(hi.max > lo.max && hi.sweet > lo.sweet, `능력치가 높으면 더 멀리·정타 구간 넓게 (${Math.round(lo.max)}→${Math.round(hi.max)}m)`);
  const rough = Gf.clubs({ x: 30, y: 100, lie: 'rough' }, h, st).find(c => c.id === 'iron'), fw = Gf.clubs({ x: 0, y: 200, lie: 'fairway' }, h, st).find(c => c.id === 'iron');
  ok(near(rough.max, fw.max * 0.85), '러프에서는 15% 덜 나감');
}

// 끊어 가기: 핀에 못 닿는데 끝까지 치면 물(또는 그 바로 앞뒤)에 떨어지는 자리면, '딱 맞는 힘'이 물 앞으로 온다 (13번 홀 그린 앞 물 380~410m)
{
  const h = L.holes[12], wt = h.wt[0], land = (b, p) => { const c = Gf.club(b, h, p), pw = Gf.idealPower(c, b, h), d = Math.hypot(h.dx - b.x, h.len - b.y), D = c.max * pw; return { c, pw, x: b.x + (h.dx - b.x) / d * D, y: b.y + (h.len - b.y) / d * D }; };
  const a = land({ x: 4, y: 258, lie: 'fairway' }, pl(80, 'f')), b = land({ x: 10, y: 270, lie: 'fairway' }, pl(0)), c = land({ x: 5, y: 150, lie: 'fairway' }, pl(0)), d = land({ x: 15, y: 372, lie: 'fairway' }, pl(0));
  ok(a.pw < 1 && a.y < wt[2] - 10 && b.pw < 1 && b.y < wt[2] - 10 && Gf.lie(h, a.x, a.y) !== 'water', `물에 떨어질 자리면 그 앞에 끊어 감 (힘 ${a.pw.toFixed(2)} → ${Math.round(a.y)}m, 힘 ${b.pw.toFixed(2)} → ${Math.round(b.y)}m, 물 ${wt[2]}m부터)`);
  ok(c.pw === 1 && d.pw < 1 && near(d.y, h.len, 0.01) && near(d.x, h.dx, 0.01), '물이 멀면 끝까지, 물을 넘겨 핀에 닿는 자리에서는 핀까지 그대로');
  const e = land({ x: 0, y: 374, lie: 'rough' }, pl(0, 'f')); ok(e.pw === 1 && e.y > wt[3], `핀에 못 닿아도 물을 넉넉히 넘기면 끝까지 (${Math.round(e.c.max)}m → ${Math.round(e.y)}m)`);
  const t = { x: 22, y: 395 }, far = { x: 4, y: 258, lie: 'fairway' }, cf = Gf.club(far, h, pl(80, 'f')); ok(near(Gf.idealPower(cf, far, h, t), Math.hypot(18, 137) / cf.max, 1e-9), '목표 지점을 직접 고르면 그 거리 그대로');
  // 정확한데 거리가 짧은 선수가 같은 물에 계속 빠지지 않음 (비거리 0·10·20이 차례로 나아짐)
  const hole13 = p => { let t = 0; for (let k = 1; k <= 150; k++) { const rnd = rng(k * 7919 + 13), gs = () => (rnd() + rnd() + rnd() - 1.5) * 0.82, hh = Gf.holesOf(L, p.gender)[12]; let ball = Gf.teeBall(hh), n = 0;
    while (n < 40) { const dd = Math.hypot(hh.dx - ball.x, hh.len - ball.y); if (ball.lie === 'green' && dd <= 1) { n++; break; } const cc = Gf.club(ball, hh, p), r = Gf.shoot({ ball, h: hh, c: cc, power: Math.min(1, Math.max(0.03, Gf.idealPower(cc, ball, hh) + gs() * 0.12)), impact: 0.5 + gs() * 0.2, aim: cc.id === 'putter' ? Gf.breakAim(ball, hh) + gs() * 1.5 : 0, wind: Gf.windFor(hh, 12, 'sim' + k), pl: p, rnd }); n++; if (r.holed) break; if (r.to.lie === 'water' || r.to.lie === 'ob') n++; else ball = r.to; } t += n; } return t / 150; };
  const tr = [0, 10, 20].map(v => hole13({ stats: { dist: v, acc: 100, stab: 100 }, gender: 'f', clubs: {} }));
  ok(tr.every(x => x < 8) && tr[1] < tr[0] + 0.4 && tr[2] < tr[1] + 0.4, `13번 홀, 여 · 정확도·안정감 100: 비거리 0 · 10 · 20 → ${tr.map(x => x.toFixed(1)).join(' · ')}타`);
}

// 5) 샷: 정타는 그대로, 빗맞으면 짧고 휨, 실수 샷(뒤땅·토핑)은 이름을 알려 줌, 정확한 퍼팅은 들어감
{ const h = L.holes[0], ball = { x: 0, y: 0, lie: 'tee' }, c = Gf.club(ball, h, st), r0 = () => 0.5;
  const good = Gf.shoot({ ball, h, c, power: 1, impact: 0.5, stats: st, rnd: r0 }), bad = Gf.shoot({ ball, h, c, power: 1, impact: 0.95, stats: st, rnd: r0 });
  ok(good.miss === 0 && Math.abs(good.D - c.max) < 1 && Math.abs(good.to.x) < 1 && good.flub === null, `정타 ${Math.round(good.D)}m 똑바로`);
  ok(bad.miss > 0.8 && bad.D < good.D * 0.8 && bad.to.x > 15, `빗맞음 ${Math.round(bad.D)}m, 오른쪽 ${Math.round(bad.to.x)}m`);
  const same = Gf.shoot({ ball, h, c, power: 1, impact: 0.5, pl: pl(50), rnd: r0 }); ok(same.D === good.D, '선수(pl)로 넘겨도 같은 결과');
  const seq = a => { let i = 0; return () => a[i++] ?? 0.5; }, p0 = pl(0), c0 = Gf.club(ball, h, p0);
  const top = Gf.shoot({ ball, h, c: c0, power: 1, impact: 0.6, pl: p0, rnd: seq([0.01]) }), fat = Gf.shoot({ ball, h, c: c0, power: 1, impact: 0.6, pl: p0, rnd: seq([0.01, 0.01]) });
  ok(top.flub === 'top' && top.D < c0.max * 0.55 && top.D > c0.max * 0.4 && fat.flub === 'fat' && fat.D < c0.max * 0.375 && fat.D > c0.max * 0.25, `실수 샷: 토핑 ${Math.round(top.D)}m, 뒤땅 ${Math.round(fat.D)}m (드라이버 ${c0.max}m)`);
  ok(Gf.shoot({ ball, h, c: c0, power: 1, impact: 0.5, pl: p0, rnd: seq([0]) }).flub === null && Gf.shoot({ ball, h, c: c0, power: 1, impact: 0.6, pl: p0, rnd: seq([0.19]) }).flub === null, '정타면 실수 샷이 안 나오고, 빗맞아도 18%까지');
  ok(Gf.shoot({ ball, h, c: Gf.club(ball, h, pl(100)), power: 1, impact: 0.9, pl: pl(100), rnd: seq([0]) }).flub === null, '능력치 100은 실수 샷 없음');
  const putt = { x: 0, y: h.len - 5, lie: 'green' }, pc = Gf.club(putt, h, st);
  const p = Gf.shoot({ ball: putt, h, c: pc, power: 5 / pc.max, impact: 0.5, aim: Gf.breakAim(putt, h), stats: st, rnd: r0 }); ok(p.holed && p.to.lie === 'hole', '5m 정확한 퍼팅은 들어감');
  const hard = Gf.shoot({ ball: putt, h, c: pc, power: 8 / pc.max, impact: 0.5, aim: Gf.breakAim(putt, h), stats: st, rnd: r0 }), soft = Gf.shoot({ ball: putt, h, c: pc, power: 4 / pc.max, impact: 0.5, aim: Gf.breakAim(putt, h), stats: st, rnd: r0 });
  ok(!hard.holed && !soft.holed && hard.to.y > h.len && soft.to.y < h.len, '너무 세거나 짧은 퍼팅은 안 들어감');
  const edge = (v, dd) => Gf.shoot({ ball: putt, h, c: pc, power: (5 + dd) / pc.max, impact: 0.5, aim: Gf.breakAim(putt, h), pl: pl(v), rnd: r0 }).holed;
  ok(edge(0, -0.2) && !edge(0, -0.45) && edge(100, -0.45) && edge(0, 0.5) && !edge(0, 1.2) && edge(100, 1.2) && !edge(100, 1.6), '홀인 여유(조금 짧아도·조금 세도)는 안정감이 높을수록 넉넉함'); }

// 6) 실력 눈금: 가상 플레이어(사람 수준의 타이밍 오차: 힘 0.12, 임팩트 0.2, 퍼팅은 경사 보고 조준 ±1.5°)로 18홀 평균 타수
// 오차 = gauss() × 크기이고 gauss()의 표준편차는 0.41이다. 그래서 실제 표준편차는 힘 게이지의 약 0.05(약 74ms), 임팩트 바의 약 0.08(드라이버 약 66ms), 퍼팅 조준 약 0.6°.
// 눈금(120 → 69타)과 화면의 '예상 타수'는 이 정도로 탭하는 사람 기준이다: 오차가 1.5배면 약 +10타, 2배면 약 +20타
function sim(p, seed, cnt) {
  const rnd = rng(seed * 7919 + 13), gauss = () => (rnd() + rnd() + rnd() - 1.5) * 0.82;
  let total = 0;
  Gf.holesOf(L, p.gender).forEach((h, i) => {
    let ball = Gf.teeBall(h), n = 0;
    while (n < 15) {
      const d = Math.hypot(h.dx - ball.x, h.len - ball.y);
      if (ball.lie === 'green' && d <= 1) { n++; break; }
      const c = Gf.club(ball, h, p), ideal = Gf.idealPower(c, ball, h);
      const r = Gf.shoot({ ball, h, c, power: Math.min(1, Math.max(0.03, ideal + gauss() * 0.12)), impact: 0.5 + gauss() * 0.2, aim: c.id === 'putter' ? Gf.breakAim(ball, h) + gauss() * 1.5 : 0, wind: Gf.windFor(h, i, 'sim' + seed), pl: p, rnd });
      n++;
      if (cnt && c.id !== 'putter') { cnt.full++; if (r.flub) cnt.flub++; }
      if (r.holed) break;
      if (r.to.lie === 'water' || r.to.lie === 'ob') n++; else ball = r.to;
    }
    total += n;
  });
  return total;
}
const N = 400, avg = (p, cnt) => { let t = 0; for (let k = 1; k <= N; k++) t += sim(p, k, cnt); return t / N; };
const LV = [0, 25, 50, 75, 100], TOL = [3, 4, 4, 4, 2];
for (const g of ['m', 'f']) {
  const cnt = LV.map(() => ({ full: 0, flub: 0 })), a = LV.map((v, j) => avg(pl(v, g), cnt[j])), fl = cnt.map(c => c.flub / c.full);
  console.log(`     ${g === 'm' ? '남' : '여'} 18홀 평균: ` + LV.map((v, j) => `${v} → ${a[j].toFixed(1)}타`).join(', ') + ` · 실수 샷 ${fl.map(x => (x * 100).toFixed(1) + '%').join(' ')}`);
  LV.forEach((v, j) => ok(Math.abs(a[j] - Gf.SCALE[j]) <= TOL[j], `${g === 'm' ? '남' : '여'} 능력치 ${v}: ${a[j].toFixed(1)}타 (목표 ${Gf.SCALE[j]} ±${TOL[j]})`));
  ok(a.every((x, j) => !j || x < a[j - 1] - 8), '능력치가 높을수록 타수가 줄어듦 (25마다 8타 넘게)');
  ok(LV.every((v, j) => Math.abs(Gf.expStrokes(v, {}, g) - a[j]) <= 3), '예상 타수(expStrokes)가 시뮬레이션과 ±3타 안');
  // 능력치가 고르지 않아도 맞는다: 능력치마다 듣는 정도가 다르다 (남자는 정확도·안정감, 여자는 비거리)
  const mixes = [[100, 0, 25], [0, 100, 50], [75, 0, 0], [25, 75, 100]].map(([dist, acc, stab]) => { const s = { dist, acc, stab }, sim1 = avg({ stats: s, gender: g, clubs: {} }), e = Gf.expStrokes(s, {}, g); return { t: `${dist}/${acc}/${stab} ${sim1.toFixed(1)}타(예상 ${e})`, d: Math.abs(e - sim1) }; });
  ok(mixes.every(x => x.d <= 4), `${g === 'm' ? '남' : '여'} 고르지 않은 능력치도 예상 타수 ±4타 안: ` + mixes.map(x => x.t).join(', '));
  ok(fl[0] <= 0.18 && fl[0] >= 0.08 && fl[4] <= 0.005 && fl.every((x, j) => !j || x <= fl[j - 1]), `실수 샷: 능력치 0에서 18% 이하(${(fl[0] * 100).toFixed(1)}%), 100에서 거의 0`);
  // 능력치 하나만 올려도 타수가 줄어듦
  for (const k of ['dist', 'acc', 'stab']) { const one = v => avg({ stats: { ...st, [k]: v }, gender: g, clubs: {} }), lo = one(0), hi = one(100); ok(lo > hi + 6, `${g === 'm' ? '남' : '여'} ${k}만 0 → 100: ${lo.toFixed(1)} → ${hi.toFixed(1)}타`); }
  // 클럽 업그레이드(V6 3.4): 모두 10레벨이어도 능력치 50에서 2~5타
  const all = { driver: 10, iron: 10, wedge: 10, putter: 10 }, gear = a[2] - avg(pl(50, g, all));
  ok(gear >= 2 && gear <= 5, `${g === 'm' ? '남' : '여'} 클럽 모두 10레벨: 능력치 50에서 ${gear.toFixed(1)}타 줄어듦 (2~5타)`);
  ok(Math.abs(Gf.expStrokes(50, all) - (a[2] - gear)) <= 3, '예상 타수에 클럽 효과 반영');
}
ok(Gf.expStrokes(0) === 120 && Gf.expStrokes(25) === 106 && Gf.expStrokes(50) === 93 && Gf.expStrokes(75) === 81 && Gf.expStrokes(100) === 69 && Gf.expStrokes(10) === 114, '예상 타수: 120 · 106 · 93 · 81 · 69');
ok(['m', 'f'].every(g => LV.every((v, j) => Gf.expStrokes({ dist: v, acc: v, stab: v }, {}, g) === Gf.SCALE[j])) && Gf.expStrokes({ dist: 100, acc: 0, stab: 0 }, {}, 'f') < Gf.expStrokes({ dist: 100, acc: 0, stab: 0 }, {}, 'm') && Gf.expStrokes({ dist: 0, acc: 100, stab: 0 }, {}, 'm') < Gf.expStrokes({ dist: 0, acc: 100, stab: 0 }, {}, 'f'), '세 능력치가 같으면 남·여 모두 눈금 그대로, 비거리만 높으면 여자가 · 정확도만 높으면 남자가 더 줄어듦');
{
  // 바람: 홀마다 따로 나온다 (끝자리만 다른 씨앗이 같은 바람을 내지 않게). 주말 대회는 이 바람이 그 주 내내 고정이라 주마다 난이도가 크게 달라지면 안 된다
  const wk = Array.from({ length: 26 }, (_, i) => SC.shift('2026-06-01', 7 * i)), winds = s => L.holes.map((h, i) => Gf.windFor(h, i, s));
  const kinds = wk.map(s => new Set(winds(s).map(w => w.sp + ':' + w.dir)).size), same10 = wk.filter(s => new Set(winds(s).slice(0, 10).map(w => w.dir)).size === 1).length, mean = wk.map(s => winds(s).reduce((a, w) => a + w.sp, 0) / 18);
  ok(Math.min(...kinds) >= 8 && same10 === 0 && Math.max(...mean) - Math.min(...mean) < 2.2, `26주: 한 라운드의 바람 종류 ${Math.min(...kinds)}~${Math.max(...kinds)}가지, 1~10번 홀이 한 방향인 주 ${same10}번, 주 평균 풍속 ${Math.min(...mean).toFixed(1)}~${Math.max(...mean).toFixed(1)}m/s`);
  ok(JSON.stringify(winds('2026-12-07')) === JSON.stringify(winds('2026-12-07')) && winds('2026-12-07').every((w, i) => w.sp <= L.holes[i].wind && near(Math.hypot(w.x, w.y), w.sp)), '같은 씨앗·같은 홀은 같은 바람, 세기는 그 홀의 최대 바람 안');
}

// 7) 코인·클럽 업그레이드
{
  let total = 0; for (let lv = 0; lv < 10; lv++) total += Gf.costOf(lv);
  ok(Gf.costOf(0) === 30 && Gf.costOf(9) === 300 && Gf.costOf(10) === null && total === 1650, '다음 레벨 값 = 30 × 레벨 (모두 1,650)');
  const g = { coins: 100, clubs: {} };
  ok(Gf.upgrade(g, 'driver') && g.coins === 70 && g.clubs.driver === 1 && Gf.upgrade(g, 'driver') && g.coins === 10 && g.clubs.driver === 2 && !Gf.upgrade(g, 'driver') && g.coins === 10, '코인으로 올리고, 모자라면 못 올림');
  ok(!Gf.upgrade({ coins: 9999, clubs: { putter: 10 } }, 'putter') && !Gf.upgrade({ coins: 9999 }, 'spoon') && Gf.GEAR.map(x => x.k).join() === 'driver,iron,wedge,putter', '10레벨이 끝, 클럽은 4종');
  const tee = { x: 0, y: 0, lie: 'tee' }, h = L.holes[0], a = Gf.club(tee, h, pl(50)), b = Gf.club(tee, h, pl(50, 'm', { driver: 10 }));
  ok(near(b.max - a.max, 12) && b.sweet > a.sweet && near(Gf.maxOf('driver', pl(50, 'm', { driver: 10 })), b.max), '드라이버 10레벨: +12m, 정타 구간 조금');
  const ia = Gf.clubs(tee, h, pl(50)).find(c => c.id === 'iron'), ib = Gf.clubs(tee, h, pl(50, 'm', { iron: 10 })).find(c => c.id === 'iron');
  ok(ib.max === ia.max && ib.sweet > ia.sweet, '아이언: 거리는 그대로, 정타 구간');
  // 웨지: 어프로치의 거리 오차 · 정타 구간 · 좌우 흩어짐 (다른 클럽만큼 듣게)
  const ap = (clubs, rnd) => { const b = { x: 0, y: h.len - 50, lie: 'fairway' }, p = pl(50, 'm', clubs), c = Gf.club(b, h, p); return { c, r: Gf.shoot({ ball: b, h, c, power: 50 / c.max, impact: 0.5, pl: p, rnd }) }; };
  const seq = a => { let i = 0; return () => a[i++] ?? 0.5; }, hi = [0.9, 0.9, 0.9, 0.9], w0 = ap({}, seq([0.5].concat(hi, hi))), w10 = ap({ wedge: 10 }, seq([0.5].concat(hi, hi)));
  ok(w10.c.sweet > w0.c.sweet && Math.abs(w10.r.D - 50) < Math.abs(w0.r.D - 50) * 0.75 && Math.abs(w10.r.to.x) < Math.abs(w0.r.to.x) * 0.9, `웨지 10레벨: 어프로치 정타 구간 ${w0.c.sweet.toFixed(3)} → ${w10.c.sweet.toFixed(3)}, 같은 흔들림에서 거리 오차 ${Math.abs(w0.r.D - 50).toFixed(1)} → ${Math.abs(w10.r.D - 50).toFixed(1)}m, 좌우 ${Math.abs(w0.r.to.x).toFixed(1)} → ${Math.abs(w10.r.to.x).toFixed(1)}m`);
  // 효과 문구: 무엇이 좋아지는지 클럽마다 다르게, 소수 한 자리까지
  ok(Gf.gearFx('driver', 1) === '거리 +1.2m' && Gf.gearFx('driver', 10) === '거리 +12m' && Gf.gearFx('iron', 3) === '좌우 흩어짐 −4.5%' && Gf.gearFx('wedge', 1) === '어프로치 오차 −3%' && Gf.gearFx('putter', 1) === '퍼팅 오차 −2%' && Gf.gearFx('wedge', 1) !== Gf.gearFx('putter', 1), '효과 문구: ' + Gf.GEAR.map(x => Gf.gearFx(x.k, 1)).join(' / '));
  ok(Gf.gearStep('driver', 0) === '기본 → 거리 +1.2m' && Gf.gearStep('driver', 1) === '거리 +1.2m → +2.4m' && Gf.gearStep('putter', 10) === '퍼팅 오차 −20%', '지금 → 다음 레벨');
  const all = { driver: 10, iron: 10, wedge: 10, putter: 10 }, gg = (v, g) => Gf.gearGain(v, all, g);
  ok(Gf.gearGain(50, {}, 'm') === 0 && gg(50, 'm') >= 2 && gg(50, 'm') <= 5 && gg(50, 'f') >= 2 && gg(50, 'f') <= 5 && gg(0, 'm') > gg(50, 'm') && gg(50, 'm') > gg(100, 'm') && near(Gf.gearGain(50, { putter: 1 }, 'm'), 0.12) && near(Gf.expOf(50, all, 'm'), 93 - gg(50, 'm')), `클럽으로 줄어드는 타수(소수): 모두 10레벨이면 능력치 0 · 50 · 100에서 ${[0, 50, 100].map(v => gg(v, 'm').toFixed(1)).join(' · ')}타`);
}

// 8) 주(週)·주간 기록 (V6 3.5)
ok(Gf.weekOf('2026-12-12') === '2026-12-07' && Gf.weekOf('2026-12-07') === '2026-12-07' && Gf.weekOf('2026-12-13') === '2026-12-07' && Gf.weekOf('2026-12-14') === '2026-12-14', '주는 월요일 시작');
ok(Gf.weekId('2026-12-12') === 20261207 && Gf.weekId('2026-12-13') === 20261207 && Gf.weekId('2026-12-14') === 20261214 && Gf.weekId('2027-01-02') === 20261228 && Gf.weekDate(20261207) === '2026-12-07', '주 번호 = 그 주 월요일을 숫자로 (해가 바뀌어도)');
ok(Gf.isWeekend('2026-12-12') && Gf.isWeekend('2026-12-13') && !Gf.isWeekend('2026-12-11') && !Gf.isWeekend('2026-12-14'), '대회는 토·일');
const WKEYS = 'week,xp,min,days,vmin,score,par,holes', numsOnly = w => Object.keys(w).join() === WKEYS && Object.values(w).every(v => typeof v === 'number' && Number.isFinite(v));
{
  // 그 주(월~일) 운동만: 점수 = 분 × 난이도 배율, 카메라 인정 분 = 분 × 인정 비율
  const h = [entry('2026-12-06', 30, 9, { lv: 'normal' }), entry('2026-12-07', 30, 9, { lv: 'hard', cam: true, vr: 0.8 }), entry('2026-12-07', 10, 6), entry('2026-12-09', 60, 18, { lv: 'normal', cam: true, vr: 0.5 }), entry('2026-12-13', 30, 6, { partial: true, lv: 'normal' }), entry('2026-12-14', 30, 9)];
  const s = Gf.weekStats(h, '2026-12-07');
  ok(near(s.xp, 34.5 + 8.5 + 60 + 20, 0.05) && s.min === 120 && s.days === 3 && s.vmin === 54, `주간 운동: 점수 ${s.xp}, ${s.min}분, ${s.days}일, 카메라 인정 ${s.vmin}분`);
  const g = {}; Gf.rollWeeks(g, h, '2026-12-13');
  ok(g.weeks.length === 2 && g.weeks[0].week === 20261130 && g.weeks[0].xp === 30 && g.weeks[1].week === 20261207 && near(g.weeks[1].xp, 123, 0.05) && g.weeks.every(numsOnly), '주간 기록: 주마다 한 줄, 숫자만 { ' + WKEYS + ' }, 아직 오지 않은 주는 없음');
  ok(JSON.stringify(JSON.parse(JSON.stringify(g.weeks))) === JSON.stringify(g.weeks) && Gf.weekState(g.weeks[1]) === 'none', '그대로 저장·복원되고, 대회를 안 친 주는 타수 0');
  Gf.rollWeeks(g, [], '2026-12-13'); ok(near(g.weeks[1].xp, 123, 0.05) && g.weeks[1].days === 3, '기록이 지워져도 주간 숫자는 줄지 않음');
  h.push(entry('2026-12-13', 30, 9, { lv: 'normal' })); Gf.rollWeeks(g, h, '2026-12-13'); ok(near(g.weeks[1].xp, 153, 0.05) && g.weeks[1].min === 150, '운동을 더 하면 이번 주 숫자가 늘어남');
  const d = {}; Gf.rollWeeks(d, h, '2026-12-13', true); ok(d.weeks.length === 1 && d.weeks[0].week === 20261207 && d.weeks[0].xp === 0, '예시 기록은 세지 않음');
  const many = Array.from({ length: 40 }, (_, i) => entry(SC.shift('2026-12-12', -7 * i), 30, 9, { lv: 'normal' })), m = {}; Gf.rollWeeks(m, many, '2026-12-12');
  ok(m.weeks.length === 26 && Gf.WEEKS === 26 && m.weeks[25].week === 20261207 && m.weeks[0].week === 20260615 && m.weeks.every((w, i) => numsOnly(w) && (!i || w.week > m.weeks[i - 1].week)), '최근 26주만, 오래된 주부터 차례로');
}
// 주말 대회: 토·일에만, 한 주에 한 번, 시작할 때 능력치로 고정, 일요일이 지나면 미완료
{
  const c = (g, d) => { const s = Gf.compState(g, d); return s.open + ':' + s.state; };
  const P = { stats: { dist: 40, acc: 50, stab: 60 }, clubs: { driver: 3 }, gender: 'f' }, g = { rounds: [] };
  ok(c({}, '2026-12-11') === 'false:none' && c({}, '2026-12-12') === 'true:none' && Gf.compStart(g, '2026-12-11', P) === null && !g.comp, '평일에는 열리지 않음 (시작 못 함)');
  const R = Gf.compStart(g, '2026-12-12', P), F = Gf.holesOf(L, 'f');
  ok(R && R.comp === true && g.comp.round === R && g.comp.week === 20261207 && g.comp.done === false && c(g, '2026-12-12') === 'true:playing' && c(g, '2026-12-13') === 'true:playing', '토요일에 시작 → 일요일까지 진행 중(이어하기)');
  ok(R.seed === '2026-12-07' && Gf.compStart({}, '2026-12-13', {}).seed === R.seed && JSON.stringify(Gf.windFor(F[6], 6, R.seed)) === JSON.stringify(Gf.windFor(F[6], 6, Gf.weekOf('2026-12-13'))), '바람은 그 주 고정 (씨앗 = 그 주 월요일)');
  ok(R.g === 'f' && R.ball.y === F[0].tee.y && R.hole === 0 && !R.strokes.length, '성별의 티에서 18홀 새 라운드');
  P.stats.dist = 99; P.clubs.driver = 9;
  ok(R.pl.stats.dist === 40 && R.pl.stats.stab === 60 && R.pl.clubs.driver === 3, '능력치·클럽은 시작할 때 값으로 고정 (나중에 올라도 그대로)');
  ok(Gf.compStart(g, '2026-12-12', P) === null && Gf.compStart(g, '2026-12-13', P) === null && g.comp.round === R, '진행 중이면 새로 시작 못 함');
  ok(Gf.compFinish(g, '2026-12-12') === null && !g.comp.done, '18홀을 다 치기 전에는 끝낼 수 없음');
  R.strokes = [5, 6, 4, 6, 5, 5, 3, 6, 5, 5, 6, 4, 7, 5, 5, 4, 6, 5]; R.hole = 17; R.cur = 5;
  const w = Gf.compFinish(g, '2026-12-13');
  ok(w && w.week === 20261207 && w.score === 92 && w.par === 72 && w.holes === 18 && numsOnly(w) && Gf.weekRec(g, 20261207) === w && Gf.weekState(w) === 'done', `대회 기록: ${w.score}타 · 파 ${w.par} · ${w.holes}홀`);
  ok(g.comp.done === true && c(g, '2026-12-13') === 'true:done' && g.rounds.length === 1 && g.rounds[0].comp === 1 && g.rounds[0].total === 92 && g.rounds[0].holes === 18 && g.rounds[0].mull === 0 && g.rounds[0].wk === 20261207, '끝난 대회는 최근 라운드에도 남음 (대회 표시, 멀리건 0, 어느 주 대회인지)');
  ok(Gf.compFinish(g, '2026-12-13') === null && g.rounds.length === 1 && Gf.compStart(g, '2026-12-13', P) === null, '한 주에 한 번: 끝낸 뒤 다시 시작·기록 못 함');
  Gf.rollWeeks(g, [], '2026-12-14');
  ok(!g.comp && c(g, '2026-12-14') === 'false:none' && Gf.weekRec(g, 20261207).score === 92 && g.rounds.length === 1, '다음 주가 되면 대회 라운드는 비우고 기록은 남음');
  ok(Gf.compStart(g, '2026-12-19', P) && g.comp.week === 20261214 && g.comp.round.seed === '2026-12-14', '다음 주말에 새 대회');
  delete g.comp; g.weeks.find(x => x.week === 20261214).holes = 18;
  ok(c(g, '2026-12-20') === 'true:done' && Gf.compStart(g, '2026-12-20', P) === null, '라운드가 없어도 그 주 기록이 완료면 다시 못 침');
}
{
  // 미완료: 일요일이 지나면 끝낸 홀 수와 그때까지 타수만 남음
  const g = { rounds: [] }, R = Gf.compStart(g, '2026-12-12', {}); R.strokes = [5, 6, 4]; R.hole = 3; R.cur = 2;
  Gf.rollWeeks(g, [], '2026-12-13'); ok(g.comp && g.comp.round === R && Gf.compState(g, '2026-12-13').state === 'playing', '일요일에는 아직 이어서 칠 수 있음');
  Gf.rollWeeks(g, [], '2026-12-14'); const w = Gf.weekRec(g, 20261207);
  ok(!g.comp && w.holes === 3 && w.score === 17 && w.par === 11 && Gf.weekState(w) === 'dnf' && numsOnly(w) && !g.rounds.length, `일요일이 지나면 미완료: ${w.holes}홀 · ${w.score}타 (치던 홀 2타 포함)`);
  const a = { rounds: [] }, Ra = Gf.compStart(a, '2026-12-12', {}); Ra.strokes = [5, 6, 4]; Ra.hole = 2; Ra.cur = 4; // 3번 홀을 끝내고 결과 화면에서 나감
  Gf.rollWeeks(a, [], '2026-12-15'); ok(Gf.weekRec(a, 20261207).score === 15 && Gf.weekRec(a, 20261207).holes === 3, '끝낸 홀의 타수를 두 번 세지 않음');
  const z = {}; Gf.compStart(z, '2026-12-13', {}); Gf.rollWeeks(z, [], '2026-12-14'); ok(!z.comp && Gf.weekState(Gf.weekRec(z, 20261207)) === 'none', '한 타도 안 쳤으면 안 친 것');
  const f = { rounds: [] }, Rf = Gf.compStart(f, '2026-12-13', {}); Rf.strokes = Array(18).fill(5); Rf.hole = 17; Rf.cur = 5;
  Gf.rollWeeks(f, [], '2026-12-16'); ok(!f.comp && Gf.weekState(Gf.weekRec(f, 20261207)) === 'done' && Gf.weekRec(f, 20261207).score === 90 && f.rounds.length === 1 && f.rounds[0].date === '2026-12-13', '18홀을 다 치고 결과만 안 본 대회는 완료로');
  // 기기 시계가 되돌아가도: 미완료로 닫힌 주의 대회를 다시 열 수 없고, 오늘보다 앞선 주의 기록도 지워지지 않는다
  Gf.rollWeeks(g, [], '2026-12-13');
  ok(Gf.compState(g, '2026-12-13').state === 'done' && Gf.compStart(g, '2026-12-13', {}) === null && !g.comp && Gf.weekRec(g, 20261207).score === 17, '미완료로 닫힌 주는 날짜가 되돌아가도 다시 칠 수 없음');
  const fut = { weeks: [{ week: 20261207, xp: 50, min: 50, days: 2, vmin: 0, score: 0, par: 0, holes: 0 }, { week: 20261214, xp: 30, min: 30, days: 1, vmin: 0, score: 95, par: 72, holes: 18 }] }; Gf.rollWeeks(fut, [], '2026-12-10');
  ok(fut.weeks.length === 2 && fut.weeks[1].week === 20261214 && fut.weeks[1].score === 95, '오늘보다 앞선 날짜의 주간 기록도 그대로 남음');
  const old = { comp: { week: '2026-12-07', done: false, round: { strokes: [4], hole: 1, cur: 0 } } }; Gf.rollWeeks(old, [], '2026-12-12');
  ok(!old.comp && old.weeks.length === 1 && old.weeks[0].score === 0, '모르는 모양의 대회 상태는 조용히 비움');
}
{
  // 지난주의 나와 비교: 타수(적을수록 좋음)·주간 운동 점수(많을수록 좋음) 둘 다
  const wk = (week, xp, score, holes = 18) => ({ week, xp, min: 0, days: 0, vmin: 0, score, par: holes === 18 ? 72 : 0, holes });
  const g = { weeks: [wk(20261123, 90, 110), wk(20261130, 150.4, 101), wk(20261207, 207.4, 98)] }, v = Gf.compVs(g, 20261207);
  ok(v.cur.week === 20261207 && v.last.week === 20261130 && v.dScore === -3 && v.dXp === 57, `타수 ${v.dScore}타, 운동 점수 +${v.dXp}점`);
  g.weeks[1] = wk(20261130, 300, 40, 7); const d = Gf.compVs(g, 20261207); ok(d.dScore === null && d.dXp === -93, '지난주가 미완료면 타수는 비교하지 않고 운동 점수만');
  const first = Gf.compVs({ weeks: [wk(20261207, 50, 120)] }, 20261207); ok(first.last === null && first.dScore === null && first.dXp === 50, '지난주 기록이 없을 때');
  // 주가 끝나기 전(live)에는 운동 점수가 아직 늘 수 있다: 화면은 뒤져 있어도 진 것으로 치지 않는다
  ok(Gf.compVs(g, 20261207, '2026-12-12').live === true && Gf.compVs(g, 20261207, '2026-12-13').live === true && Gf.compVs(g, 20261207, '2026-12-14').live === false && Gf.compVs(g, 20261207).live === false && Gf.compVs(g, 20261130, '2026-12-12').live === false, '그 주가 진행 중인지(live): 일요일까지 true, 월요일부터 최종');
  // 순위표: 타수는 적은 순, 운동 점수는 많은 순 (지금은 두 줄, 나중에 친구 기록을 같은 모양으로)
  const b = Gf.board([{ name: '이번 주의 나', score: 98, xp: 207 }, { name: '지난주의 나', score: 101, xp: 250 }, { name: '친구', score: null, xp: 250 }, { name: '친구 2', score: 98, xp: 10 }]);
  ok(b.map(r => r.rs).join() === '1,3,,1' && b.map(r => r.rx).join() === '3,1,1,4' && b[0].name === '이번 주의 나', '순위표: 타수 순위 ' + b.map(r => r.rs ?? '–').join(' ') + ', 운동 점수 순위 ' + b.map(r => r.rx).join(' '));
}

// 9) 그린 경사
{ const h2 = L.holes[1], b = { x: h2.dx, y: h2.len - 6, lie: 'green' }, pc = Gf.club(b, h2, st), r0 = () => 0.5;
  const straight = Gf.shoot({ ball: b, h: h2, c: pc, power: 6 / pc.max, impact: 0.5, stats: st, rnd: r0 });
  const aimed = Gf.shoot({ ball: b, h: h2, c: pc, power: 6 / pc.max, impact: 0.5, aim: Gf.breakAim(b, h2), stats: st, rnd: r0 });
  const miss = p => Math.hypot(p.to.x - h2.dx, p.to.y - h2.len);
  ok(aimed.holed || miss(aimed) < miss(straight), `경사를 보고 조준하면 더 가까이 (똑바로 ${straight.holed ? '홀인' : miss(straight).toFixed(2) + 'm'} → 조준 ${aimed.holed ? '홀인' : miss(aimed).toFixed(2) + 'm'})`); }
process.exit(fail ? 1 : 0);

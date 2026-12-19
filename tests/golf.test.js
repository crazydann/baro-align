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
  {
    // 실제로 한 운동의 기록(SC.makeEntry · cutEntry · draftEntry)은 운동 시간을 1초 이상으로 적는다: 0은 위의 '시간 기록이 없는 옛 기록'으로 읽혀 상한이 걸리지 않는다
    // (검토: v7.1에서 '바로 시작 · 완료'를 누를 때마다 1초 눈금을 다시 맞추게 되자, 1초보다 빨리 눌러 끝낸 10분 루틴이 0:00으로 적히고 공 10개 · 능력치 · 주간 10분을 다 받았다)
    const r10 = SC.recommend({ history: [], minutes: 10, today, level: 'normal' }), done = r10.steps.map(() => ({ d: 0, form: null, reps: null }));
    const zero = SC.makeEntry(today, r10, done, 0, 1234, false), camZero = SC.makeEntry(today, r10, done.map(x => ({ ...x, v: 0 })), 0, 1235, true), half = SC.makeEntry(today, r10, done, 0.4, 1236, false);
    const cut = SC.cutEntry(today, r10, done.slice(0, 3), 0, 1237, false), dr = SC.draftEntry({ t0: 1238, date: today, cam: false, dur: 0, r: { min: r10.min, level: 'normal', steps: r10.steps.map(h => ({ id: h.id, sets: h.sets, sec: h.sec })) }, res: done.slice(0, 2) });
    const wk = Gf.weekStats([zero], Gf.weekOf(today)), g0 = { balls: 0, paid: [], started: false }, paid = Gf.pay(g0, { history: [zero] }, today);
    ok(zero.dur === 1 && half.dur === 1 && camZero.dur === 1 && cut.dur === 1 && dr.dur === 1 && SC.makeEntry(today, r10, done, 594.6, 1, false).dur === 595, `운동 시간이 0초로 잰 기록도 1초로 적는다(끝까지 · 중간 종료 · 끊긴 운동 되살리기 모두). 594.6초는 그대로 595초`);
    ok(Gf.ballsFor(zero) === 0 && Gf.xpFor(zero) === 0 && Gf.coinsFor(camZero) === 0 && Gf.ballsFor(cut) === 0 && Gf.ballsFor(dr) === 0 && wk.min === 0 && wk.xp === 0 && wk.days === 0 && paid.balls === 0 && sum3(g0.xp) === 0,
      '누르기만 해서 1초도 흐르지 않은 10분 루틴 = 공 0 · 성장 점수 0 · 코인 0 · 주간 운동 0분 · 운동한 날 0 (검토: 0:00인데 공 10개 · 능력치 +3 · 주간 10분)');
    ok(Gf.ballsFor(SC.makeEntry(today, r10, done, 594, 2, false)) === 10 && Gf.ballsFor(SC.makeEntry(today, r10, done, 300, 3, false)) === 6, '제대로 한 10분 루틴(594초)은 10개, 5분 만에 넘긴 것은 쓴 시간만큼 6개 — 전과 같다');
  }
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
// 산악·야간은 티부터 그린, 복구와 다음 홀까지 고른 코스를 끝까지 쓴다.
{
  const { mountain, night } = Gf.COURSES;
  ok(mountain.holes.filter(h => h.bend).length === 14 && mountain.holes.every(h => !h.sea) &&
    mountain.holes.filter(h => h.bend).every(h => near(Gf.cx(h, h.len / 2), h.dx / 2 + h.bend) && h.w < 34), '산악의 긴 홀은 중간에서 굽고 해안보다 좁음');
  ok(night.holes.every(h => h.wt.length && !h.sea && h.wind <= 3 && (!h.w || h.w > 34)) &&
    Gf.lie(night.holes[0], 0, 75) === 'water', '야간은 잔잔한 바람과 넓은 페어웨이, 첫 홀부터 물을 넘겨야 함');
  const clearHole = (h, p) => {
    let b = Gf.teeBall(h);
    for (let n = 0; n < 14; n++) {
      if (b.lie === 'green' && Math.hypot(h.dx - b.x, h.len - b.y) <= 1) return true;
      const c = Gf.club(b, h, p), power = Gf.idealPower(c, b, h);
      const r = Gf.shoot({ ball: b, h, c, power, impact: 0.5, aim: c.id === 'putter' ? Gf.breakAim(b, h) : 0, pl: p, rnd: () => 0.5 });
      if (r.holed) return true;
      if (r.to.lie === 'water' || r.to.lie === 'ob') return false;
      b = r.to;
    }
    return false;
  };
  for (const course of [mountain, night]) {
    const c = course.id;
    ok(course.holes.length === 18 && Gf.parOf(course) === 72 && course.holes.map(h => h.par).join() !== L.holes.map(h => h.par).join(), course.name + ' 18홀 파 72 · 해안과 다른 홀 순서');
    for (const g of ['m', 'f']) {
      const hs = Gf.holesOf(course, g), r = Gf.newRound(c, today, g), saved = Gf.clean({ course: 'links', round: r });
      ok(hs.every(h => Gf.lie(h, h.tee.x, h.tee.y) === 'tee' && Gf.lie(h, h.dx, h.len) === 'green' && near(Math.hypot(h.dx - h.tee.x, h.len - h.tee.y), h.tlen, 1.5)), course.name + ' ' + g + ' 티와 핀 거리, 지형 일치');
      ok(saved.course === 'links' && saved.round.course === c && r.ball.y === hs[0].tee.y && r.ball.x === hs[0].tee.x, course.name + ' ' + g + ' 다른 코스를 골라도 기존 라운드와 티 유지');
      ok(hs.every(h => [0, 25, 50, 75, 100].every(v => clearHole(h, pl(v, g)))), course.name + ' ' + g + ' 기본 조준과 권장 거리로 무풍 정타 시 모든 홀 완주');
    }
  }
  const g = Gf.blank([]); g.course = 'night'; g.round = Gf.newRound('mountain', today, 'f');
  const weekend = Gf.compStart(g, today);
  ok(weekend.course === 'links' && Gf.fiveRound('near', 0, 'm').course === 'links' && g.round.course === 'mountain' && g.course === 'night', '주말 대회와 5타는 해안 고정, 일반 라운드와 다음 선택을 유지');
  ok(!Gf.clean({ course: 'constructor' }).course && !Gf.cleanRound({ ...g.round, course: '__proto__' }) && Gf.newRound('unknown', today).course === 'links', '잘못된 코스 이름으로 저장본을 열어도 안전하게 처리');
}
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

/* ---------- v6.1 전체 점검 반영 ---------- */
{
  // 이어서 칠 홀: 투어 홈의 '이어하기 · N번 홀'과 앱 기록 탭 카드가 같은 값을 쓴다 (넣고 나온 홀은 다음 홀, 18홀을 다 쳤으면 결과 보기)
  const R = (hole, n) => ({ course: 'links', hole, strokes: Array(n).fill(4) });
  ok(Gf.resumeOf(R(0, 0)).hole === 1 && Gf.resumeOf(R(0, 1)).hole === 2 && Gf.resumeOf(R(4, 5)).hole === 6 && Gf.resumeOf(R(4, 4)).hole === 5, '이어할 홀: 치는 중이면 그 홀, 넣고 나왔으면 다음 홀');
  ok(Gf.resumeOf(R(17, 18)).done === true && Gf.resumeOf(R(17, 17)).done === false && Gf.resumeOf(R(17, 17)).hole === 18 && Gf.resumeOf(null) === null && Gf.resumeOf({}) === null, '18홀을 다 넣었으면 결과 보기, 라운드가 없으면 null');
}
{
  // 주말 대회 승부 (compVerdict): 운동 점수는 지난주만큼 했으면 승 — 매주 같은 만큼 꾸준히 하는 사람이 늘 '같음'으로 비기지 않게
  const wk = (week, xp, score) => ({ week, xp, min: Math.round(xp), days: 4, vmin: 0, score, par: score ? 72 : 0, holes: score ? 18 : 0 });
  const vd = (a, b, today) => Gf.compVerdict(Gf.compVs({ weeks: [b, a].filter(Boolean) }, 20261207, today));
  const steady = vd(wk(20261207, 120, 96), wk(20261130, 120, 95));
  ok(steady.x === 1 && steady.s === -1 && steady.win === 1 && steady.lose === 1, '운동 120점 → 120점(같은 만큼 꾸준히): 운동 점수는 승, 타수(95 → 96)는 패 = 1승 1패 (예전 판정: 같음 · 패)');
  ok(vd(wk(20261207, 0, 96), wk(20261130, 0, 96)).x === 0 && vd(wk(20261207, 0, 96), wk(20261130, 0, 96)).win === 0, '운동을 안 한 사람(0점 → 0점)은 운동 점수 승이 아님');
  ok(vd(wk(20261207, 130, 90), wk(20261130, 120, 95)).win === 2 && vd(wk(20261207, 100, 99), wk(20261130, 120, 95)).lose === 2 && vd(wk(20261207, 100, 95), wk(20261130, 120, 95)).s === 0, '둘 다 이김 · 둘 다 짐 · 타수 같음');
  const live = vd(wk(20261207, 100, 90), wk(20261130, 120, 95), '2026-12-12'), fin = vd(wk(20261207, 100, 90), wk(20261130, 120, 95), '2026-12-14');
  ok(live.wait === true && live.win === 1 && live.lose === 0 && fin.wait === false && fin.lose === 1, '그 주가 안 끝났으면 뒤진 운동 점수는 아직 패가 아님(일요일 밤까지), 월요일부터 확정');
  ok(vd(wk(20261207, 120, 90), wk(20261130, 120, 95), '2026-12-12').wait === false && vd(wk(20261207, 120, 90), wk(20261130, 120, 95), '2026-12-12').win === 2, '주중이라도 이미 지난주만큼 했으면 운동 점수 승');
  const first = vd(wk(20261207, 50, 120), null);
  ok(first.had === false && first.s === null && first.x === null && first.win === 0 && first.lose === 0, '지난주 기록이 없으면 승부 없음');
  // 타수는 한 라운드의 운이 4~5타라, 최근 4번 평균과의 차이도 함께 준다 (화면이 쓰면 덜 흔들리는 비교)
  const g = { weeks: [wk(20261109, 80, 104), wk(20261116, 90, 0), wk(20261123, 90, 100), wk(20261130, 100, 98), wk(20261207, 110, 96)] }, v = Gf.compVs(g, 20261207);
  ok(Math.abs(v.avg - (104 + 100 + 98) / 3) < 1e-9 && v.dAvg === -4.7 && v.dScore === -2, `최근 대회 평균(안 친 주는 빼고): ${v.avg.toFixed(1)}타, 이번 96타는 평균보다 ${v.dAvg}타`);
  ok(Gf.compVs({ weeks: [wk(20261207, 50, 120)] }, 20261207).avg === null && Gf.compVs({ weeks: [wk(20261207, 50, 120)] }, 20261207).dAvg === null, '앞선 대회가 없으면 평균 없음');
  // 시뮬레이션: 매주 같은 양을 하는 사람이 운동 점수에서 이기는 비율 (실제 주간 기록 계산으로 30주)
  const hist = [], gg = { balls: 0, paid: [], started: false, weeks: [] }; let day = '2026-05-04', won = 0, n = 0;
  for (let w = 0; w < 30; w++, day = SC.shift(day, 7)) {
    for (const d of [0, 2, 4, 5]) { const dt = SC.shift(day, d), r = SC.recommend({ history: hist, minutes: 30, today: dt, level: 'normal' }); hist.push({ date: dt, t: Date.parse(dt + 'T08:00:00'), min: 30, lv: 'normal', dur: 1800, holes: r.steps.map(h => ({ ...h, d: 0 })) }); }
    Gf.rollWeeks(gg, hist, SC.shift(day, 6), false);
    if (w) { const x = Gf.compVerdict(Gf.compVs(gg, Gf.weekId(day))).x; n++; if (x === 1) won++; }
  }
  ok(won === n && n === 29, `30분 보통 주 4회를 30주: 운동 점수 승 ${won}/${n}주 (예전 판정으로는 0/${n}주, 늘 '같음')`);
}
{
  // 투어 처음부터: 0에서 다시, 지난 운동은 다시 쌓이지 않음
  const h = [entry(SC.shift(today, -3), 30, 9, { lv: 'hard', cam: true, vr: 0.9 }), entry(today, 60, 18, { lv: 'normal' })], g0 = { balls: 0, paid: [], started: false, test: false, sfx: false };
  Gf.pay(g0, { history: h }, today);
  const b = Gf.blank(h, g0), r = Gf.pay(b, { history: h }, today);
  ok(g0.balls === 90 && g0.coins === 27 && sum3(g0.xp) > 0 && b.balls === 0 && b.coins === 0 && sum3(b.xp) === 0 && r.balls === 0 && r.coins === 0 && !r.ups.length && Gf.expStrokes(Gf.statsOf(b.xp), b.clubs) === 120 && b.test === false && b.sfx === false, '투어 초기화: 공·코인·능력치 0(120타), 지난 운동은 다시 지급되지 않고 스위치는 그대로');
  const next = entry(SC.shift(today, 1), 30, 9, { lv: 'normal' }); h.push(next);
  ok(Gf.pay(b, { history: h }, SC.shift(today, 1)).balls === 30 && near(sum3(b.xp), 30, 0.05), '초기화한 뒤의 운동은 다시 쌓임');
}
// 10) 지도 그림 계약(V6 6.2): paintMap에 넘기는 보기 영역·OB 경계가 게임 판정과 같은 값인지
{
  let vbOk = true, inOk = true, wOk = true, halfOk = true, n = 0;
  for (const g of ['m', 'f']) Gf.holesOf(L, g).forEach(h => {
    const balls = [Gf.teeBall(h), { x: Gf.cx(h, h.len * 0.5) + 9, y: h.len * 0.5, lie: 'fairway' }, { x: h.dx - 30, y: h.len - 60, lie: 'rough' }, { x: h.dx + 4, y: h.len - 5, lie: 'green' }];
    for (const b of balls) {
      const v = Gf.mapView(h, b), q = v.vb.split(' ').map(Number); n++;
      if (!(q.length === 4 && q[0] === v.x && q[1] === v.y && q[2] === v.w && q[3] === v.h && /^(-?\d+\.\d ){3}\d+\.\d$/.test(v.vb))) vbOk = false; // view = viewBox 글자의 수 그대로
      if (!(v.w >= 60 && v.h > 30)) wOk = false;
      const inside = (x, y) => x >= v.x && x <= v.x + v.w && -y >= v.y && -y <= v.y + v.h;
      if (!(inside(b.x, b.y) && inside(h.dx, h.len))) inOk = false; // 공과 핀이 늘 보인다
    }
    // halfOf = lie()가 OB로 보는 좌우 경계 (물은 OB보다 먼저 판정)
    const half = Gf.halfOf(h);
    for (let y = -10; y <= h.len + 30; y += 7) for (const sd of [-1, 1]) { const c = Gf.cx(h, y); if (Gf.lie(h, c + sd * (half - 0.05), y) === 'ob' || !['ob', 'water'].includes(Gf.lie(h, c + sd * (half + 0.05), y))) halfOk = false; }
  });
  ok(vbOk && wOk, `지도 보기 영역: view의 수 = viewBox 글자의 수 (${n}가지, 폭 60m 이상)`);
  ok(inOk, '지도 보기 영역: 공과 핀이 늘 안에 있음 (남·여 티, 티·페어웨이·러프·그린)');
  ok(halfOk, 'halfOf(h) = lie()의 OB 경계 (모든 홀, 양쪽)');
  const g1 = Gf.mapView(L.holes[0], { x: 3, y: 355, lie: 'green' }), t1 = Gf.mapView(L.holes[0], Gf.teeBall(L.holes[0]));
  ok(g1.onGreen && g1.h === 38 && g1.vb === '-30.0 -376.0 60.0 38.0' && !t1.onGreen && t1.vb === '-84.0 -388.0 168.0 400.0', `1번 홀 보기 영역: 티 "${t1.vb}", 그린 "${g1.vb}"`);
  // 치는 화면은 가장 멀리 가는 클럽 거리(far)를 넘겨 '이번 샷이 닿는 구간'만 본다: 공과 떨어질 자리(far, 바람에 밀려도 +10%·40m)는 늘 안에 있고,
  // 그 구간이 그린 30m 앞에 못 미치면 핀은 위쪽 밖(cut — 화면이 '핀 ↑' 표지를 단다), 닿으면 far 없이 본 것과 같은 그림(핀까지 다 보임)
  let winOk = true, cutOk = true, sameOk = true, cuts = 0, m = 0;
  for (const g of ['m', 'f']) Gf.holesOf(L, g).forEach(h => {
    for (const b of [Gf.teeBall(h), { x: Gf.cx(h, h.len * 0.45) - 8, y: h.len * 0.45, lie: 'rough' }]) for (const far of [60, 125, 170, 235, 290]) {
      const v = Gf.mapView(h, b, far), q = v.vb.split(' ').map(Number), d = Math.hypot(h.dx - b.x, h.len - b.y), ux = (h.dx - b.x) / d, uy = (h.len - b.y) / d; m++;
      const inside = (x, y) => x >= v.x && x <= v.x + v.w && -y >= v.y && -y <= v.y + v.h, pin = inside(h.dx, h.len);
      if (!(q[0] === v.x && q[1] === v.y && q[2] === v.w && q[3] === v.h && v.w >= 60 && inside(b.x, b.y))) winOk = false;
      for (const k of [1, 1.05]) { const s = Math.min(far * k, d); if (!inside(b.x + ux * s, b.y + uy * s)) winOk = false; } // 끝까지 친 공이 떨어질 자리
      if (v.cut) { cuts++; if (pin || !(h.len - (b.y + far * 1.1 + 40) > 30) || !(v.h < Gf.mapView(h, b).h)) cutOk = false; }
      else if (!pin || v.vb !== Gf.mapView(h, b).vb) sameOk = false;
    }
    if (Gf.mapView(h, { x: h.dx, y: h.len - 3, lie: 'green' }, 8).cut || Gf.mapView(h, { x: h.dx, y: h.len - 3, lie: 'green' }, 8).vb !== Gf.mapView(h, { x: h.dx, y: h.len - 3, lie: 'green' }).vb) sameOk = false; // 그린 위는 늘 그린 보기
  });
  ok(winOk, `구간 보기: 공과 끝까지 친 공이 떨어질 자리가 늘 안에 있음 (${m}가지)`);
  ok(cutOk && cuts > 40, `구간 보기: 그린에 못 미치는 구간이면 핀은 위쪽 밖 · 홀 전체보다 좁은 구간 (${cuts}가지)`);
  ok(sameOk, '구간 보기: 그린까지 닿는 거리면 홀 전체 보기와 같음 · 그린 위는 늘 그린 보기');
  const c1 = Gf.mapView(L.holes[0], Gf.teeBall(L.holes[0]), 170), c8 = Gf.mapView(L.holes[7], Gf.teeBall(L.holes[7]), 170);
  ok(c1.cut && c1.vb === '-50.2 -227.0 100.4 239.0' && c8.cut && c8.vb === c1.vb && !Gf.mapView(L.holes[0], Gf.teeBall(L.holes[0]), 290).cut, `1번 홀 티, 드라이버 170m: "${c1.vb}" (홀 전체 400m 대신 239m 구간)`);
}

// 11) 결과 화면의 기분(GolfArt.paintScene의 tone)과 스코어 칸 — 화면 색·그림만 고르는 값, 타수·기록은 건드리지 않는다
{
  const K = Gf.scoreKind, H = Gf.holeTone, R = Gf.roundTone, C = Gf.compTone;
  ok(K(undefined, 4) === '' && K(null, 3) === '' && K(1, 3) === 'bd eg' && K(2, 5) === 'bd eg' && K(3, 5) === 'bd eg' && K(3, 4) === 'bd' && K(4, 4) === 'pr' && K(5, 4) === 'bg' && K(6, 4) === 'bg db' && K(9, 3) === 'bg db', '스코어 칸: 안 친 홀 · 이글 이상 · 버디 · 파 · 보기 · 더블 이상');
  ok(L.holes.every(h => [1, 2, 3, 4, 5, 6, 7, 8].every(n => { const k = K(n, h.par), t = H(n, h.par); return (t === 'great') === (k.startsWith('bd')) && (t === 'par') === (k === 'pr') && (t === 'over') === (k.startsWith('bg')); })), '홀 결과의 기분 = 스코어 칸의 색(연두 · 중립 · 산호색), 모든 홀 1~8타');
  ok(H(1, 3) === 'great' && H(1, 5) === 'great' && H(2, 3) === 'great' && H(3, 3) === 'par' && H(4, 3) === 'over' && H(4, 5) === 'great' && H(5, 5) === 'par' && H(8, 5) === 'over', '홀 결과: 홀인원·버디 이상 great, 파 par, 보기부터 over');
  ok(R(72, 72, false, 95) === 'great' && R(68, 72, false, 70) === 'great' && R(118, 72, true, 120) === 'great' && R(73, 72, false, 70) === 'par' && R(90, 72, false, 80) === 'par' && R(91, 72, false, 80) === 'over'
    && R(110, 72, false, 112) === 'par' && R(113, 72, false, 112) === 'over' && R(120, 72, false, 120) === 'par', '라운드 결과: 파 이하·베스트 great, +18까지나 예상 타수 안이면 par, 넘으면 over');
  ok(C(false, 0, 0) === 'first' && C(false, 1, 1) === 'first' && C(true, 2, 0) === 'win' && C(true, 1, 0) === 'win' && C(true, 0, 1) === 'lose' && C(true, 0, 2) === 'lose' && C(true, 1, 1) === 'even' && C(true, 0, 0) === 'even', '대회 결과: 첫 기록 first, 이김 win, 짐 lose, 비김·1승 1패 even');
}
// 12) 그림 모듈과의 약속(V6 6.2 — 그림과 화면을 합친 뒤): golf.js는 paintMap이 null, paintScene·paintIcon이 false를 돌려주면(예외도 같다) 예전 화면으로 돌아간다.
//     그래서 그림 모듈은 그릴 수 없을 때(캔버스 없음 · 크기 0 · 모르는 이름) 예외 없이 그 값을 돌려줘야 한다. pinSide는 결과 장면에서 깃대가 서는 쪽(이름표를 반대쪽에 놓는다)
{
  require(D + '/golf-art.js');
  const A = window.GolfArt, h = L.holes[0], V = Gf.mapView(h, Gf.teeBall(h));
  const spec = { hole: 0, h, cx: y => Gf.cx(h, y), fwHalf: y => Gf.fwHalf(h, y), half: Gf.halfOf(h), view: { x: V.x, y: V.y, w: V.w, h: V.h }, gender: 'm', comp: false };
  const zero = { getContext: () => null, getBoundingClientRect: () => ({ width: 0, height: 0 }) }; // 화면에 붙지 않은(크기 0) 캔버스
  let threw = false, r = [];
  try { r = [A.paintMap(null, spec), A.paintMap({}, spec), A.paintMap(zero, spec), A.paintMap(zero, null), A.paintScene(null, { kind: 'holeout' }), A.paintScene(zero, { kind: 'intro', hole: 3 }), A.paintScene(zero), A.paintIcon(null, 'coin'), A.paintIcon(zero, 'coin', { level: 3 }), A.paintIcon(zero, 'approach')]; } catch (e) { threw = true; }
  ok(['paintMap', 'paintScene', 'paintIcon', 'pinSide', 'release', 'paintCover', 'paintThumb', 'createStage', 'moodOf'].every(k => typeof A[k] === 'function'), '그림 모듈: 화면이 부르는 함수가 모두 있음');
  let rel = true; try { A.release(); A.release(); } catch (e) { rel = false; }
  ok(rel, '그림 모듈: release(보관한 그림 돌려주기)는 그린 것이 없어도 · 두 번 불러도 예외 없음');
  ok(!threw && r.slice(0, 4).every(v => v === null) && r.slice(4).every(v => v === false), '그릴 수 없으면 예외 없이 paintMap은 null, paintScene·paintIcon은 false (화면은 이 값을 보고 예전 그림으로 돌아간다)');
  const sides = L.holes.map((_, i) => A.pinSide(i));
  ok(sides.every(v => v === 'l' || v === 'r') && sides.includes('l') && sides.includes('r') && sides[0] === 'r' && sides[5] === 'l' && A.pinSide(18) === sides[0] && A.pinSide(-1) === sides[17] && A.pinSide() === 'r' && A.pinSide('x') === 'r',
    `결과 장면의 깃대 쪽: 홀마다 'l' 또는 'r' (${sides.join('')}), 18홀을 넘으면 돌아오고 모르는 값은 'r'`);
}
// 13) v6.1 전체 점검에서 화면 쪽으로 넘어온 것들의 계산 부분
{
  // 프로까지 남은 날: 고른 난이도의 성장 배율로 센다 (이지로 매일 1시간이면 212일, 하드 157일 — 예전에는 늘 보통 기준 180일)
  const z = { dist: 0, acc: 0, stab: 0 }, full = { dist: Gf.FULLXP * SC.TARGET.strength, acc: Gf.FULLXP * SC.TARGET.mobility, stab: Gf.FULLXP * SC.TARGET.pelvis }, half = { dist: full.dist / 2, acc: full.acc / 2, stab: full.stab / 2 };
  const d = (xp, lv) => Gf.daysToPro(xp, SC.TARGET, Gf.LVMUL[lv]);
  ok(d(z, 'easy') === 212 && d(z, 'normal') === 180 && d(z, 'hard') === 157 && d(half, 'easy') === 106 && d(half, 'hard') === 79 && d(full, 'easy') === 0, `프로까지 남은 날은 난이도 배율로: 처음 이지 ${d(z, 'easy')} · 보통 ${d(z, 'normal')} · 하드 ${d(z, 'hard')}일, 절반에서 이지 ${d(half, 'easy')} · 하드 ${d(half, 'hard')}일`);
  ok(Gf.daysToPro(z, SC.TARGET) === 180 && Gf.daysToPro(z, SC.TARGET, 0) === 180 && Gf.daysToPro(z, SC.TARGET, NaN) === 180 && Gf.daysToPro(z, SC.TARGET, undefined) === 180, '배율이 없거나 틀리면 보통(1배)으로');
  { // 실제로 그 난이도로 매일 1시간씩 하면 그날 프로가 된다 (화면의 '약 N일'과 같은 날)
    let okDay = true;
    for (const lv of ['easy', 'normal', 'hard']) { const g = { balls: 0, paid: [], started: true }, hist = []; let day = 0, at = '2026-01-01', left0 = 0;
      while (day < 400) { hist.push(entry(at, 60, 18, { lv })); Gf.pay(g, { history: hist.slice(-1) }, at); day++; if (day === 1) left0 = Gf.daysToPro(g.xp, SC.TARGET, Gf.LVMUL[lv]) + 1; if (Gf.progress(g.xp) === 1) break; at = SC.shift(at, 1); }
      if (day !== d(z, lv) || left0 !== day) okDay = false; }
    ok(okDay, '난이도별로 매일 1시간씩 쌓으면 화면에 적힌 날에 세 능력치가 100이 됨 (이지 212 · 보통 180 · 하드 157일)');
  }
  // 클럽을 올리기까지 모자란 코인
  ok(Gf.coinGap({ coins: 24, clubs: {} }) === 6 && Gf.coinGap({ coins: 30, clubs: {} }) === 0 && Gf.coinGap({ coins: 0, clubs: { driver: 1, iron: 1, wedge: 1, putter: 2 } }) === 60 && Gf.coinGap({ coins: 59, clubs: { driver: 1, iron: 1, wedge: 1, putter: 2 } }) === 1
    && Gf.coinGap({ coins: 0, clubs: { driver: 10, iron: 10, wedge: 10, putter: 10 } }) === 0 && Gf.coinGap({ coins: 100, clubs: { driver: 10, iron: 10, wedge: 10, putter: 9 } }) === 200 && Gf.coinGap(null) === 30 && Gf.coinGap({ coins: 'x' }) === 30, '모자란 코인: 가장 싼 다음 레벨까지 (살 수 있거나 모두 최고 레벨이면 0)');
  // 베스트와 홀당 평균은 같은 라운드(v6 눈금 — 티 기록 g가 있는 것)로만 센다. v5 라운드는 둘 다에서 빠진다
  const v5 = [{ date: '2026-11-20', holes: 18, total: 95, par: 72 }, { date: '2026-12-01', holes: 18, total: 92, par: 72 }], r6 = (total, holes = 18, g = 'm') => ({ date: '2026-12-10', g, holes, total, par: holes * 4 });
  ok(Gf.bestOf(v5) === null && Gf.avgOf(v5) === null && Gf.bestOf([]) === null && Gf.avgOf(undefined) === null, 'v5 라운드만 있으면 베스트도 홀당 평균도 없음 (예전에는 평균만 5.19로 나왔다)');
  ok(Gf.bestOf(v5.concat([r6(118), r6(109, 18, 'f')])) === 109 && near(Gf.avgOf(v5.concat([r6(118), r6(108)])), (118 + 108) / 36) && Gf.bestOf([r6(40, 9)]) === null && near(Gf.avgOf([r6(45, 9), r6(108)]), (5 + 6) / 2), 'v6 라운드가 생기면 그 라운드만으로 베스트(18홀) · 홀당 평균');
  ok(near(Gf.avgOf([90, 108, 108, 108, 108, 108].map(t => r6(t))), 6), '홀당 평균은 최근 5라운드');
}
{
  // 대회 결과의 말(compSay)은 판정(compVerdict) · 그림의 기분(compTone)과 같은 뜻
  const wk = (week, xp, score, holes = 18) => ({ week, xp, min: Math.round(xp), days: 3, vmin: 0, score, par: holes === 18 ? 72 : 0, holes });
  const see = (weeks, today, pn) => { const v = Gf.compVs({ weeks }, 20261207, today), vd = Gf.compVerdict(v); return Object.assign({ v, vd, tone: Gf.compTone(vd.had, vd.win, vd.lose) }, Gf.compSay(v, vd, pn)); };
  const steady = see([wk(20261130, 120, 101), wk(20261207, 120, 104)]);
  ok(steady.xs === '지난주만큼' && steady.xw && steady.tone === 'even' && steady.say === '1승 1패 · 운동은 지난주만큼, 타수는 졌어요', `매주 같은 만큼 한 사람: 운동 점수 칸 "${steady.xs}"(승), "${steady.say}"`);
  const steadyOnly = see([wk(20261130, 120, 0, 0), wk(20261207, 120, 104)]);
  ok(steadyOnly.tone === 'win' && steadyOnly.say === '지난주만큼 운동해서 이겼어요' && steadyOnly.xw, `타수를 견줄 기록이 없고 운동을 지난주만큼 했으면: "${steadyOnly.say}"`);
  const both = see([wk(20261130, 120, 101), wk(20261207, 120, 98)], undefined, '그 전 주');
  ok(both.tone === 'win' && both.say === '그 전 주의 나를 이겼어요' && both.xs === '그 전 주만큼', `타수도 이기고 운동도 채움: "${both.say}" · "${both.xs}"`);
  const more = see([wk(20261130, 100, 101), wk(20261207, 130, 98)]), less = see([wk(20261130, 120, 101), wk(20261207, 90, 104)]);
  ok(more.xs === '▲ 30점' && more.xw && more.tone === 'win' && less.xs === '▼ 30점' && !less.xw && less.tone === 'lose' && less.say === '이번엔 지난주의 내가 이겼어요', '운동 점수가 다르면 차이를 그대로: ▲ 30점(승) · ▼ 30점(패)');
  const wait = see([wk(20261130, 120, 101), wk(20261207, 80, 98)], '2026-12-12'), wait0 = see([wk(20261130, 0, 101), wk(20261207, 0, 98)], '2026-12-13');
  ok(wait.vd.wait && wait.xs === '40점 남음 · 일요일 밤까지' && !wait.xw && wait.say === '타수는 지난주의 나를 이겼어요' && wait.more === '운동 점수는 일요일 밤까지 · 40점 더 하면 이겨요' && wait0.xs === '아직 0점 · 일요일 밤까지' && /운동하면 이겨요/.test(wait0.more), `주말 중(아직 겨루는 중): "${wait.xs}" · "${wait.more}"`);
  const first = see([wk(20261207, 60, 110)], '2026-12-12');
  ok(first.tone === 'first' && /^첫 기록이에요/.test(first.say) && first.xs === '' && !first.xw && first.more === '', '첫 기록: 견줄 말이 없음');
  // 타수는 졌어도 최근 대회 평균(2번 이상)보다 잘 쳤으면 알려 준다 — 한 라운드의 운(±4~5타)으로 갈리는 지난주 비교를 보완
  const avg = see([wk(20261109, 100, 108), wk(20261116, 110, 106), wk(20261123, 120, 105), wk(20261130, 120, 101), wk(20261207, 120, 104)]);
  ok(avg.v.nAvg === 4 && avg.v.avg === 105 && avg.v.dAvg === -1 && avg.more === '그래도 최근 4번 평균보다 1타 적게 쳤어요', `평균과의 비교: 최근 ${avg.v.nAvg}번 평균 ${avg.v.avg}타 → "${avg.more}"`);
  ok(see([wk(20261130, 120, 101), wk(20261207, 120, 100.5 + 3.5)]).more === '' && Gf.compVs({ weeks: [wk(20261207, 50, 120)] }, 20261207).nAvg === 0 && see([wk(20261123, 120, 99), wk(20261130, 120, 101), wk(20261207, 120, 104)]).more === '', '앞선 대회가 한 번뿐이거나(지난주와 같은 수) 평균보다 못 쳤으면 덧붙이지 않음');
  // 모든 경우에서 말과 기분이 어긋나지 않는다
  let agree = true, n = 0;
  for (const a of [0, 60, 120, 130]) for (const b of [0, 60, 120]) for (const cs of [98, 101, 104]) for (const ls of [[101, 18], [40, 7], [0, 0]]) for (const today of [undefined, '2026-12-12']) {
    const r = see([wk(20261130, b, ls[0], ls[1]), wk(20261207, a, cs)], today); n++;
    const won = /이겼어요$/.test(r.say) && !/내가 이겼어요$/.test(r.say), lost = /내가 이겼어요$/.test(r.say);
    if ((r.tone === 'win') !== won || (r.tone === 'lose') !== lost || (r.tone === 'first') !== /^첫 기록/.test(r.say) || (r.tone === 'even' && !/1승 1패|비겼어요|겨뤄요/.test(r.say))) agree = false;
    if (r.xw !== (!r.vd.wait && r.vd.x === 1) || (r.vd.wait && !/일요일 밤까지/.test(r.xs)) || (r.vd.had && !r.vd.wait && r.vd.x === 1 && r.v.dXp === 0 && r.xs !== '지난주만큼')) agree = false;
  }
  ok(agree, `대회 결과: 한 줄 판정 · 운동 점수 칸 · 그림의 기분이 같은 판정을 말함 (${n}가지)`);
}
{
  // 스윙 버튼 누름(tapGate): 손가락이 닿을 때 한 번 치고, 그 탭의 click은 버린다. 키보드 · 화면 읽기 프로그램의 click은 그대로
  const g = Gf.tapGate(500);
  ok(g.click(0) === true && g.click(10) === true, '앞선 누름이 없는 click(키보드 Enter · 화면 읽기)은 친다');
  g.down(); g.up(1000);
  ok(g.pending(1005) && g.pending(1005), '분석용 중복 확인은 다음 click을 소비하지 않음');
  ok(g.click(1005) === false && !g.pending(1006) && g.click(1300) === true, '탭: 닿을 때 치고(부른 쪽) 따라온 click은 한 번만 버림 — 그 뒤의 click은 친다');
  g.down(); ok(g.click(2000) === false && g.click(5000) === false, '누르고 있는 동안에는 click을 치지 않음 (오래 눌러도 뗄 때 한 번 더 쳐지지 않게)'); g.up(5000); ok(g.click(5004) === false && g.click(5600) === true, '오래 누르다 뗀 탭의 click도 버림');
  g.down(); g.up(7000); ok(g.click(7600) === true, '미끄러져 click이 오지 않은 탭: 0.5초 뒤에는 키보드가 다시 먹음');
  g.up(9000); ok(g.click(9001) === true, '누름 없이 온 뗌(다른 곳을 누르다 뗌)은 아무것도 버리지 않음');
  ok(Gf.GRACE >= 300 && Gf.GRACE <= 600 && Gf.DLG_MS >= 300 && Gf.DLG_MS <= 600 && Gf.NAV_MS >= 300 && Gf.NAV_MS <= 600, `샷 뒤 유예 ${Gf.GRACE}ms · 확인 창 유예 ${Gf.DLG_MS}ms · 나가는 버튼 유예 ${Gf.NAV_MS}ms`);
}
{
  // 연달아 누르는 손의 박자(tapBeat): 화면이 바뀐 뒤에도 같은 자리를 같은 박자로 누르는 손은 멈출 때까지 받지 않는다 — 1초에 세 번보다 느린 손(0.35~0.65초 간격)도
  const X = 195, Y = 786, R = Gf.RHYTHM;
  { const b = Gf.tapBeat(); ok(b.till === 0 && !b.busy(0, X, Y) && b.tap(1000, X, Y, R) === 1000 + R && b.busy(1436, X, Y) && !b.busy(1000 + R, X, Y), `간격을 모르는 탭(탭인 · 한 번 누른 '빨리 보기'): 그 자리는 ${R}ms 동안 받지 않음`);
    ok(!b.busy(1436, X, Y - 62) && !b.busy(1436, X + 40, Y) && b.busy(1436, X + 10, Y - 12), '다른 자리(30px 밖 — 결과를 보고 다음 홀 버튼으로 옮긴 손)는 막지 않음'); }
  { const b = Gf.tapBeat(); b.tap(0, X, Y); ok(b.till === 350 && !b.busy(350, X, Y), '화면이 바뀐 뒤 한 번 누른 탭(받지 않음): 0.35초만 더'); }
  { const b = Gf.tapBeat(); b.tap(0, X, Y, R); const a = [150, 300, 450, 630].map(c => { const q = Gf.tapBeat(); q.tap(0, X, Y, R); return q.tap(c, X, Y) - c; });
    ok(a.join() === '350,600,900,1000', `같은 자리를 다시 누르면 그 간격의 두 배(0.35~1초)를 더 기다림: 간격 150 · 300 · 450 · 630ms → ${a.join(' · ')}ms`);
    const q = Gf.tapBeat(); q.tap(0, X, Y, R); ok(q.tap(900, X, Y) === 1250 && Gf.tapBeat().tap(5000, X, Y) === 5350, `${R}ms보다 뜸한 탭은 박자가 아님(0.35초만)`);
    const far = Gf.tapBeat(); far.tap(0, X, Y, R); ok(far.tap(300, X, Y - 62) === 650, '자리를 옮긴 탭은 새 박자로 센다'); }
  { // 탭인(받음) 뒤 홀 결과: 0.4초(GRACE) + 같은 자리의 박자. 같은 자리를 일정한 간격으로 계속 누르면 하나도 받지 않고, 멈춘 뒤 1초가 지나면 받는다. 다른 자리는 0.4초 뒤 바로
    let all = true, after = true, other = true; const out = [];
    for (let c = 120; c <= 660; c += 30) { const b = Gf.tapBeat(); b.tap(0, X, Y, R); let got = 0, last = 0;
      for (let k = 1; k <= 12; k++) { const t = k * c; last = t; if (t < Gf.GRACE || b.busy(t, X, Y)) b.tap(t, X, Y); else got++; }
      if (got) { all = false; out.push(c); }
      if (b.busy(last + 1000, X, Y) || !b.busy(last + Math.min(c, 349), X, Y)) after = false;
      const o = Gf.tapBeat(); o.tap(0, X, Y, R); if (o.busy(Gf.GRACE, X, Y - 62)) other = false; }
    ok(all, `탭인 뒤 같은 자리를 120~660ms 간격으로 계속 눌러도 홀 결과의 버튼이 눌리지 않음${out.length ? ' — 뚫린 간격 ' + out.join(',') : ''}`);
    ok(after && other, '손이 멈추고 1초가 지나면 그 자리도 받고, 다른 자리의 버튼은 0.4초 뒤 바로 받음'); }
  { // 날아가는 동안 '빨리 보기'를 누르던 손: 샷이 끝난 뒤(다시 그린 때 = 마지막 탭 + d) 스윙 버튼이 받는 때 = max(다시 그린 때 + GRACE, 박자가 멈출 때)
    let all = true; const out = [];
    for (let c = 150; c <= 660; c += 30) for (const d of [10, 100, 250]) for (const n of [1, 2, 4]) { // n = 날아가는 동안 누른 횟수, d = 마지막 탭에서 다시 그릴 때까지
      const b = Gf.tapBeat(); for (let k = 0; k < n; k++) b.tap(k * c, X, Y, R);
      const t0 = (n - 1) * c; let ready = Math.max(t0 + d + Gf.GRACE, b.till), got = 0;
      for (let k = 1; k <= 8; k++) { const t = t0 + k * c; if (t < ready) ready = Math.max(ready, b.tap(t, X, Y)); else got++; }
      if (got) { all = false; out.push(`${c}/${d}/${n}`); } }
    ok(all, `'빨리 보기'를 150~660ms 간격으로 누르던 손이 샷이 끝난 뒤에도 계속 눌러도 다음 스윙이 시작되지 않음${out.length ? ' — 뚫림 ' + out.slice(0, 6).join(' ') : ''}`);
    const calm = Gf.tapBeat(); calm.tap(0, X, Y, R); ok(Math.max(900 + Gf.GRACE, calm.till) === 900 + Gf.GRACE, '날아가는 동안 한 번 누르고 0.7초 넘게 지나 끝난 샷은 평소대로 0.4초'); }
  { const b = Gf.tapBeat(); b.tap(0, undefined, undefined, R); ok(b.busy(300, X, Y) && b.busy(300) && b.tap(300) === 900, '자리를 모르는 탭(키보드)은 같은 자리로 본다'); }
}
{
  // 화면·그림 파일의 약속(소스에서 확인): 예상 타수는 한 함수로만, 확인은 투어의 창으로만, 시험용 스위치는 window에 두지 않음, 쓰지 않는 CSS 없음, 터치 동작
  const fs = require('fs'), src = fs.readFileSync(D + '/golf.js', 'utf8'), ui = src.slice(src.indexOf('화면 (브라우저)')), css = fs.readFileSync(D + '/golf.css', 'utf8'), artSrc = fs.readFileSync(D + '/golf-art.js', 'utf8');
  // 화면에서 expStrokes를 직접 부르는 곳은 expNow의 정의와 라운드 결과의 기분(그 라운드의 선수)뿐이다 — 그 밖의 '예상 타수'는 모두 expNow(). 부르는 횟수는 세지 않는다(화면이 늘어도 깨지지 않게)
  const expDef = 'const expNow = () => expStrokes(G.stats, G.clubs, gender())', expRound = 'expStrokes(P.stats, P.clubs, P.gender)';
  ok(!/expStrokes\(levelOf\(/.test(src) && ui.includes(expDef) && ui.includes(expRound) && !/expStrokes\(/.test(ui.split(expDef).join('').split(expRound).join(''))
    && /exp: expNow\(\)/.test(ui) && /\$\{expNow\(\)\}타<\/b><span>예상 타수/.test(ui) && /예상 \$\{expNow\(\)\}타/.test(ui), "화면의 '예상 타수'는 expNow() 하나 (기록 탭 카드 · 투어 홈 · 대회 시작 창) — 라운드 결과의 기분만 그 라운드의 선수로 따로 잰다");
  ok(!/[^.\w]confirm\(/.test(ui) && !/[^.\w]alert\(/.test(ui), '투어는 브라우저의 confirm · alert를 쓰지 않음 (뜬 직후의 탭을 받지 않는 투어의 확인 창으로)');
  // 아래는 고친 것이 화면에 이어져 있는지(소스의 그 줄)를 본다. 함수만 남고 부르는 곳이 빠져도 위의 계산 시험은 통과하기 때문이다. fn(이름) = 그 함수의 몸통
  const fn = name => { const m = ui.match(new RegExp('\\n  (?:function ' + name + '\\(|const ' + name + ' = )[\\s\\S]*?(?=\\n  (?:function |const |let |// |/\\* |for \\(|document\\.|return ))')); return m ? m[0] : ''; };
  const fTap = fn('tapSwing'), fDown = fn('onDown'), fClick = fn('onClick'), fAsk = fn('ask'), fPlay = fn('play'), fRes = fn('compResult'), fOut = fn('holeOut'), fIn = fn('tapIn'), fSoon = fn('tooSoon');
  ok(fTap && fDown && fClick && fAsk && fPlay && fRes && fOut && fIn && fSoon, '화면 함수의 몸통을 소스에서 찾음 (tapSwing · onDown · onClick · ask · play · compResult · holeOut · tapIn · tooSoon)');
  ok(/addEventListener\('pointerdown', onDown\)/.test(ui)
    && /const at = stamp\(e\);\s*gate\.down\(\);\s*host\.usage\.pointerActivation\?\.\(e, t\);\s*tapSwing\(at, e\)/.test(fDown)
    && /if \(!gate\.click\(performance\.now\(\)\) \|\| !t\) return;/.test(fClick), '스윙 버튼은 계측 전에 저장한 pointerdown 시각으로 치고 그 탭의 click은 버림');
  ok(/showPow\(powPos\(at\)\)/.test(fTap) && /ui\.q = impPos\(at\)/.test(fTap) && !/impPos\(performance\.now\(\)\)|powPos\(performance\.now\(\)\)|powPos\(now\)|impPos\(now\)/.test(fTap), '힘과 임팩트는 손가락이 닿은 때(at)의 게이지 위치로 정함');
  ok(/dlgAt = performance\.now\(\)/.test(fAsk) && /if \(when\(e\) - dlgAt < DLG_MS\) return;/.test(fClick), '확인 창: 뜬 때를 적고(ask), 뜬 직후의 탭은 받지 않음');
  ok(/if \(ui\.phase === 'ready'\) \{ if \(tooSoon\(e\)\) return;/.test(fTap) && /tooSoon\(e\)\) return;/.test(fIn) && /if \(a === 'wait'\) return void tooSoon\(e\)/.test(fClick)
    && /at >= ui\.readyAt && !\$\('#golf \.play-g\.wait'\)/.test(fSoon) && /beat\.tap\(at, /.test(fSoon), '스윙 · 탭인은 받을 때가 되기 전(버튼이 기다리는 모습인 동안)의 탭을 받지 않고, 그 탭을 박자에 적음');
  ok(/const enter = into\('play'\)/.test(fPlay) && /grace = fast \|\| !!enter \|\| !!held/.test(fPlay) && /if \(grace\) arm\(/.test(fPlay) && /readyAt: grace \? Infinity : 0/.test(fPlay) && /data-g="\$\{grace \? 'wait' : btn\[0\]\}"/.test(fPlay)
    && /u\.readyAt = Math\.max\(keep \|\| now \+ GRACE, beat\.till\)/.test(ui), "치는 화면: 샷 직후 · 다른 화면에서 막 들어온 때에는 스윙 · 탭인이 기다림(다 그린 첫 프레임부터 GRACE, 누르던 손이면 박자가 멈출 때까지)");
  ok(/if \(ui\.phase === 'flight'\) \{ beat\.tap\(at, [^;]*RHYTHM\);/.test(fTap) && /beat\.tap\(when\(e\), [^;]*RHYTHM\); useBall\(\)/.test(fIn), "'빨리 보기' · 탭인을 누른 탭을 박자에 적음 (화면이 바뀐 뒤 같은 손가락의 다음 탭을 가려내게)");
  ok(/const into = k => \{ const a = scr !== k; scr = k; if \(a\) moved = true;/.test(ui) && /quiet = performance\.now\(\) \+ \(hard \? GRACE : NAV_MS\); soft = !hard;/.test(ui) && /arrived\(true\);/.test(fOut)
    && ['pick', 'home', 'play', 'finish', 'compResult'].every(k => /arrived\(\);/.test(fn(k))), '화면이 바뀌면 다 그린 뒤부터 유예를 셈 (홀 결과는 모든 이동 버튼, 그 밖에는 나가는 버튼)');
  ok(/if \(soft\) \{ if \(NAV\[a\] > 1 && now < quiet\) return; \}/.test(fClick) && /else if \(now < quiet \|\| beat\.busy\(now, x, y\)\) \{ beat\.tap\(now, x, y\); return; \}/.test(fClick) && /const now = when\(e\), x = e\.clientX, y = e\.clientY;/.test(fClick)
    && /const NAV = \{ close: 2, workout: 2, new: 2, /.test(ui), "이동 버튼: 화면이 바뀐 직후에는 나가는 버튼(나가기 · 운동하러 가기 · 새 라운드)을 받지 않고('투어' 두 번에 게임이 닫히지 않게), 홀 결과에서는 치던 자리를 계속 누르는 손이 멈출 때까지 받지 않음");
  ok(/const vd = compVerdict\(v\), had = vd\.had, wait = vd\.wait, win = vd\.win, lose = vd\.lose/.test(fRes) && /compSay\(v, vd, pn\)/.test(fRes) && /compTone\(had, win, lose\)/.test(fRes) && !/v\.dXp [<>]/.test(fRes), '대회 결과 화면의 승패는 compVerdict · compSay에서만 나옴 (화면에서 따로 계산하지 않음)');
  ok(/addEventListener\('focusin', onFocus\)/.test(ui) && /const onFocus = e => \{ const d = dlg \? \$\('#golf \.gdlg'\) : null/.test(ui), '확인 창이 열려 있는 동안 초점이 창 뒤로 가면 창의 버튼으로 되돌림');
  ok(/`<br>\$\{n\}타 · \$\{whereAt\(r\)\}` : ''/.test(fClick) && (ui.match(/whereAt\(R\)/g) || []).length >= 2 && !/홀까지 \$\{/.test(ui), "'새 라운드' 확인 창은 대회 알림 줄과 같은 말(N타 · N홀까지 / N번 홀 치는 중), 아직 안 쳤으면 그 줄 없음");
  ok(/R\.last && R\.cur \? `\$\{R\.last\.replace\([^)]*\)\} · 공이 없어요`/.test(fPlay), '마지막 공으로 친 샷의 결과를 먼저 보여 줌 (… · 공이 없어요)');
  ok(!/window\.__/.test(artSrc) && !/window\.__/.test(src) && !/console\.log/.test(artSrc) && !/console\.log/.test(ui), '시험용 스위치를 window에 두지 않음 (GolfArt.dev 하나)');
  ok(!/\.ginfo\b/.test(css) && !/\.gaim[ {,]/.test(css) && !/ginfo|"gaim"/.test(src) && !/\.gswing:disabled/.test(css) && !/t\.disabled/.test(fDown), '쓰지 않는 CSS(.ginfo · .gaim · .gswing:disabled) 없음');
  ok(!/(^|[},\n])\.grow[ {.:]/.test(css) && /\.golf \.grow\{/.test(css), "투어의 '최근 라운드' 줄(.grow) 규칙은 투어 안(.golf)에만 — 앱의 운동 결과 카드에도 같은 이름이 있다");
  ok(/@media \(max-height:760px\)\{\.play-g \.gstage\{height:156px\}\.play-g \.gswing\{min-height:62px\}\}/.test(css) && /@media \(max-height:700px\)\{\.play-g \.gstage\{height:150px\}/.test(css), '치는 화면: 낮은 화면(701~760px · 700px 이하)의 단계별 높이');
  ok(/\.play-g\.wait:not\(\.in\) \.gswing\{/.test(css) && /\.play-g\.wait\.in \.gswing\{opacity:/.test(css) && /el\.classList\.remove\('wait', 'in'\)/.test(ui), '기다리는 스윙 버튼의 모습: 샷 직후에는 날아갈 때의 모습, 막 들어온 화면에서는 흐리게');
  const golfRule = (css.match(/\.golf\{position:fixed[^}]*\}/) || [''])[0], snd = (css.match(/\.gsnd\{[^}]*\}/) || [''])[0];
  ok(/touch-action:manipulation/.test(golfRule) && /overscroll-behavior:contain/.test(golfRule) && /user-select:none/.test(golfRule) && /-webkit-user-select:none/.test(golfRule) && /-webkit-touch-callout:none/.test(golfRule), '투어 화면: 두 번 탭 확대 · 글자 선택 · 길게 누른 메뉴 · 밑 화면 스크롤을 막음');
  ok(/width:44px;height:44px/.test(snd), '효과음 버튼의 누르는 자리 44px');
  ok(/cv\.width = bw; cv\.height = bh;/.test(artSrc) && /Math\.abs\(q\.width - r\.width\) > 1 \|\| Math\.abs\(q\.height - r\.height\) > 1\)\) \{ cv\.style\.width = r\.width \+ 'px'; cv\.style\.height = r\.height \+ 'px'; \}/.test(artSrc), '그림: 비트맵 크기를 바꾸자 배치 크기가 따라 변하면(스타일시트를 못 받은 캔버스) 바꾸기 전 크기로 못 박음');
  ok(Object.keys(Gf.GOAL).every(k => SC.GOALS[Gf.GOAL[k]]) && /SC\.GOALS\[GOAL\[k\]\]/.test(ui), '능력치 줄에 그 능력치를 키우는 운동 목적을 적음 (비거리 ← 하체·코어 · 정확도 ← 유연성 · 안정감 ← 골반 정렬)');
}
{
  // 그림 모듈: 캔버스 크기 한도, 오디오 놓기, 시험용 스위치
  const A = window.GolfArt;
  const cap = (w, h, d) => { const k = A.capRatio(w, h, d); return [Math.round(w * k), Math.round(h * k)]; };
  ok(A.capRatio(390, 250, 3) === 3 && A.capRatio(600, 440, 3) === 3 && A.capRatio(350, 203, 2) === 2, '평소 크기의 캔버스는 화면 배율 그대로 (가장 큰 지도 600×440 @3배 = 240만 점)');
  const big = cap(2700, 1350, 3), huge = cap(24300, 12150, 3), wide = cap(9000, 20, 3);
  ok(big[0] * big[1] <= 4e6 + 4000 && huge[0] <= 4096 && huge[1] <= 4096 && huge[0] * huge[1] <= 4e6 + 4000 && wide[0] <= 4096 && A.capRatio(0, 0, 3) === 3, `캔버스가 아무리 커도 비트맵은 한 변 4096 · 400만 점 안: 2700×1350 → ${big.join('×')}, 24300×12150 → ${huge.join('×')}`);
  let rel = true; try { A.Sfx.release(); A.Sfx.ambient(false); A.Sfx.release(); A.Sfx.set(false); A.Sfx.set(true); } catch (e) { rel = false; }
  ok(typeof A.Sfx.release === 'function' && rel, '소리: release(오디오 놓기)는 낸 소리가 없어도 · 두 번 불러도 예외 없음');
  { // 오디오의 한살이를 가짜 오디오 · 가짜 타이머로 돌려 본다: 소리를 다 내면 놓고(닫고), 화면이 가려지면 바로 놓고, 가려져 있는 동안에는 새로 만들지 않는다
    const vm = require('vm'), made = [], timers = [], docL = {}; let hidden = false;
    class AC { constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 100; this.destination = {}; this.closed = false; made.push(this); } resume() { return Promise.resolve(); } close() { this.closed = true; this.state = 'closed'; return Promise.resolve(); } }
    const node = () => new Proxy(function () {}, { get: (t, k) => k === 'then' ? undefined : node(), set: () => true, apply: () => node() }); // 오디오 노드: 무엇을 부르든 받아 준다
    for (const k of ['createDynamicsCompressor', 'createGain', 'createBufferSource', 'createBiquadFilter', 'createOscillator']) AC.prototype[k] = () => node();
    AC.prototype.createBuffer = (c, n) => ({ getChannelData: () => new Float32Array(n) });
    const win = { AudioContext: AC }, run = ms => { for (const t of timers) if (t.f && t.ms <= ms) { const f = t.f; t.f = null; f(); } }; // run(ms) = 그 시간 안에 울릴 타이머를 울린다
    vm.runInContext(require('fs').readFileSync(D + '/golf-art.js', 'utf8'), vm.createContext({ window: win, document: { get hidden() { return hidden; }, addEventListener: (k, f) => { (docL[k] = docL[k] || []).push(f); } },
      setTimeout: (f, ms) => timers.push({ f, ms }), clearTimeout: id => { if (timers[id - 1]) timers[id - 1].f = null; }, setInterval: () => 1, clearInterval: () => {}, console, Math, Date, Promise, Float32Array }));
    const S = win.GolfArt.Sfx, live = () => made.filter(c => !c.closed).length;
    S.tick(); const one = made.length === 1 && live() === 1; S.release(); ok(one && live() === 0, '소리: 처음 낼 때 오디오를 만들고, release는 그것을 닫음');
    S.ambient(true); const amb = made.length === 2 && live() === 1; run(1e9); const kept = live() === 1; S.ambient(false); const fading = live() === 1; run(1499); const still = live() === 1; run(1500);
    ok(amb && kept && fading && still && live() === 0, '소리: 파도가 나는 동안에는 두고, 파도를 끄면 잦아드는 1.5초 뒤에 놓음');
    S.tick(); const beep = made.length === 3 && live() === 1; run(1500); const mid = live() === 1; run(6000); ok(beep && mid && live() === 0, '소리: 한 번 나는 소리는 다 난 뒤(5초 뒤)에 놓음');
    S.ambient(true); const on = live() === 1; hidden = true; (docL.visibilitychange || []).forEach(f => f()); const shut = live() === 0, n = made.length;
    S.ambient(true); S.tick(); S.unlock(); S.chime('par'); S.cup(); ok(on && shut && made.length === n && live() === 0, '소리: 화면이 가려지면 바로 놓고, 가려져 있는 동안에는(날아가던 샷이 그사이 끝나도) 오디오를 새로 만들지 않음');
    hidden = false; (docL.visibilitychange || []).forEach(f => f()); const back = made.length === n; S.unlock(); S.ambient(true); ok(back && made.length === n + 1 && live() === 1, '소리: 돌아온 뒤 화면을 누르면(unlock · 파도) 다시 켜짐');
    S.set(false); const off = made.length; S.tick(); S.ambient(true); run(1e9); ok(made.length === off && live() === 0, '소리: 효과음을 끄면 파도가 멎고 오디오를 놓으며, 꺼져 있는 동안에는 만들지 않음');
  }
  A.dev = { log: true }; const on = A.dev && A.dev.log === true; A.dev = 1; const off1 = A.dev === null; A.dev = { perf: {} }; A.dev = null;
  ok(on && off1 && A.dev === null, '시험용 스위치 GolfArt.dev: 객체를 넣으면 켜지고, 그 밖의 값·null이면 꺼짐(기본 null)');
}
// 옷장: 기존 캐릭터·코인·클럽과 라운드를 그대로 사용한다.
{
  const base = Gf.blank([], { test: true });
  base.coins = 40; base.balls = 24; base.clubs.iron = 2;
  base.round = Gf.newRound('links', today, 'f');
  const g = Gf.clean(JSON.parse(JSON.stringify(base)));
  const original = () => JSON.stringify([g.clubs, g.round, g.balls, g.xp, g.paid, g.test]);
  const before = original(), ids = Object.keys(Gf.WARDROBE);
  ok(!g.look && !g.closet && ids.length === 8 && ids.every(k => SC.lookPalette(k, 0) === null && [1, 2].every(v => /^#[0-9A-F]{6}$/.test(SC.lookPalette(k, v)))), '옛 저장본의 기본색 유지 · 모든 꾸미기 항목에 두 색씩 추가');
  ok(ids.every(k => Gf.wear(g, k, 1) && g.look[k] === 1 && Gf.wear(g, k, 0)) && Gf.wear(g, 'skin', 2) && Gf.wear(g, 'hair', 2) && g.coins === 40, '무료 색은 모든 항목에 있음 · 피부와 머리는 전부 무료');
  ok(!Gf.wear(g, 'shirt', 2) && g.coins === 40 && Gf.wear(g, 'shirt', 2, true) && g.coins === 25 && Gf.wear(g, 'shirt', 1) && Gf.wear(g, 'shirt', 2, true) && g.coins === 25, '구매 확정 때만 차감 · 다시 입을 때는 무료');
  ok(Gf.wear(g, 'cap', 2, true) && !Gf.wear(g, 'shoes', 2, true) && g.coins === 0 && g.look.shoes === 0, '코인이 모자라면 구매와 적용 모두 안 됨');
  g.coins = 80;
  ok(['ball', 'club', 'pants'].every(k => !Gf.wear(g, k, 2, true)), '달성 보상을 코인으로 건너뛸 수 없음');
  g.holesTotal = 1; g.five = { putt: { shots: [], best: 0 } };
  ok(Gf.wear(g, 'ball', 2) && Gf.wear(g, 'pants', 2) && !Gf.wear(g, 'club', 2), '첫 홀과 5타 도전 완료로 공과 하의 획득 (퍼팅 0개도 완료)');
  g.holesTotal = 18;
  ok(Gf.wear(g, 'club', 2) && g.coins === 80 && original() === before, '18홀 누적으로 클럽 색 획득 · 클럽 성능, 공, 경험치, 지급 및 라운드 보존');
  const saved = Gf.clean(JSON.parse(JSON.stringify(g)));
  ok(ids.every(k => saved.look[k] === g.look[k]) && saved.closet.join() === 'shirt,cap' && Gf.wear(saved, 'cap', 2) && saved.coins === 80, '백업에서 모든 색과 구매 목록 복원');
  const odd = Gf.clean({ closet: ['cap', 'cap', 'club', 'extra'], look: { shirt: 2, cap: 2, shoes: -1, ball: 3, skin: '1', other: 1 } });
  ok(odd.closet.join() === 'cap' && JSON.stringify(odd.look) === '{"cap":2}' && !Gf.wear(odd, 'constructor', 2, true) && !Gf.wear(odd, 'ball', 3), '중복 구매, 알 수 없는 항목과 잘못된 색상은 버림');
}
// 5타 도전: 기존 캐릭터와 샷을 그대로 쓰고, 18홀과 대회에는 영향을 주지 않는다.
{
  const h = Gf.LINKS.holes[0], g = Gf.blank([], { test: false });
  g.round = Gf.newRound('links', today, 'f'); g.balls = 5;
  Gf.compStart(g, today, { stats: { dist: 0, acc: 0, stab: 0 }, gender: 'm' });
  const before = JSON.stringify([g.round, g.comp, g.weeks, g.holesTotal]);
  const shot = (k, n, lie = 'fairway') => Gf.recordFive(g, k, h, { D: n, to: { x: n, y: h.len, lie }, holed: !!n });
  const round = (k, values) => values.map(n => shot(k, n)).at(-1);
  for (const k of ['near', 'putt', 'drive']) {
    const aims = [];
    for (const gender of ['m', 'f']) for (let i = 0; i < 5; i++) {
      const r = Gf.fiveRound(k, i, gender), hole = Gf.holesOf(Gf.LINKS, gender)[r.hole];
      const pl = { stats: { dist: 0, acc: 0, stab: 0 }, gender }, c = Gf.club(r.ball, hole, pl);
      const res = Gf.shoot({ ball: r.ball, h: hole, c, pl, power: Gf.idealPower(c, r.ball, hole), impact: 0.5, rnd: () => 0.5 });
      aims.push(r.g === gender && (k === 'putt' ? c.id === 'putter' : k === 'drive' ? c.id === 'driver' : near(res.to.y, hole.len) && near(res.to.x, hole.dx)));
    }
    ok(aims.every(Boolean), Gf.FIVE[k].name + ' 다섯 자리에서 남녀 모두 기본 클럽으로 도전 가능');
  }
  ok([1, 2, 3, 4].every(n => !shot('near', n).done) && g.five.near.best == null && g.balls === 1, '네 타까지는 최고 기록을 남기지 않음 · 공 4개 사용');
  ok(shot('near', 5).score === 3 && g.five.near.best === 3 && !g.five.near.shots.length && g.balls === 0, '니어핀은 다섯 타의 평균 거리, 다 친 뒤에는 처음부터');
  ok(!shot('drive', 280) && !g.five.drive && g.balls === 0, '일반 모드에서 공이 떨어지면 새 기록을 쓸 수 없음');
  g.test = true;
  ok(!round('near', [8, 7, 6, 5, 4]).better && g.five.near.best === 3 && round('near', [1, 2, 1, 2, 1]).better && g.five.near.best === 1.4, '니어핀은 평균이 줄어야 개인 최고 기록');
  shot('drive', 280, 'ob');
  ok(round('drive', [130, 142, 150, 137]).score === 150 && !round('drive', [91, 90, 140, 100, 110]).better && g.five.drive.best === 150, '장타는 OB를 뺀 가장 긴 거리');
  ok(round('putt', [0, 1, 0, 0, 1]).score === 2 && !round('putt', [0, 0, 0, 0, 1]).better && round('putt', [1, 1, 1, 0, 1]).better && g.five.putt.best === 4, '퍼팅은 홀인한 횟수, 성공이 많아야 최고 기록');
  ok(g.balls === 0 && g.test && g.comp && before === JSON.stringify([g.round, g.comp, g.weeks, g.holesTotal]), '테스트 모드로 공이 없어도 5타 도전 · 치던 일반 라운드와 주말 대회는 그대로');
  shot('putt', 1); g.caddie = 'birdDog';
  const restored = Gf.clean(JSON.parse(JSON.stringify(g)));
  ok(restored.caddie === 'birdDog' && require('node:util').isDeepStrictEqual(restored.five, g.five) && restored.five.putt.shots[0] === 1, '저장본에서 3종목 최고 기록, 진행 중인 퍼팅과 담아 둔 동작을 복구');
  const bad = Gf.clean({ caddie: 'pallof', five: { putt: { shots: [1, 2], best: 6 }, drive: { best: -2, shots: [0, 0, 0, 0, 0] }, near: { best: '0' }, other: {} } });
  ok(!bad.caddie && !bad.five.other && Object.values(bad.five).every(c => !c.shots.length && c.best == null), '정해진 운동과 종목만 담고 잘못된 최고 기록·타수는 버림');
  ok(Object.values(Gf.FIVE).every(x => SC.CADDIE.includes(x.ex)) && new Set(Object.values(Gf.FIVE).map(x => x.ex)).size === 3, '캐디가 니어핀·퍼팅·장타에 서로 다른 동작을 추천');
}
process.exit(fail ? 1 : 0);

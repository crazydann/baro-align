// 바로 투어 테스트: node tests/golf.test.js
global.window = {};
const D = require('path').join(__dirname, '..');
require(D + '/data.js'); require(D + '/session.js'); require(D + '/golf.js');
const Gf = window.Golf, SC = window.SC;
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) fail++; };
const today = '2026-12-12';
const entry = (date, min, n, extra = {}) => ({ date, t: Date.parse(date + 'T08:00:00') + n, min, holes: Array.from({ length: n }, (_, i) => ({ id: ['ppt', 'bridge', 'openBook', 'plank', 'wgs', 'hipFlexor', 'deadbug', 'catCow', 'child'][i % 9], sets: 2, sec: 40, d: 0, form: null })), ...extra });

// 1) 공: 루틴 시간 그대로, 중간 종료는 비율, 지난 기록은 2주만, 중복 지급 없음
ok(Gf.ballsFor(entry(today, 30, 9)) === 30, '30분 루틴 = 공 30개');
ok(Gf.ballsFor(entry(today, 30, 6, { partial: true })) === 20, '30분 중 6/9 끝냄 = 20개');
ok(Gf.ballsFor(entry(today, 60, 18)) === 60, '1시간 = 60개');
{
  const g = { balls: 0, paid: [], started: false };
  const h = [entry('2026-11-20', 30, 9), entry('2026-12-01', 30, 9), entry('2026-12-10', 10, 6), entry('2026-12-12', 30, 9)];
  const got = Gf.grant(g, h, today, false);
  ok(got === 70 && g.balls === 70, '처음: 최근 2주만 소급 (30+10+30) = ' + got);
  ok(Gf.grant(g, h, today, false) === 0, '같은 기록은 다시 안 줌');
  h.push(entry('2026-12-12', 60, 18)); ok(Gf.grant(g, h, today, false) === 60 && g.balls === 130, '새 운동 60분 → +60');
  const g2 = { balls: 0, paid: [], started: false }; ok(Gf.grant(g2, h, today, true) === 0 && !g2.started, '예시 기록 중에는 지급 안 함');
}

// 2) 능력치: 체크·운동량으로 계산, 천천히 변함, 최소 30
{
  const strong = { date: '2026-12-10', wall: 1, rot: 1, core: 1 }, weak = { date: '2026-12-10', wall: 3, rot: 3, core: 3 };
  const h = [entry('2026-12-05', 30, 9), entry('2026-12-08', 30, 9), entry('2026-12-11', 30, 9)];
  const a = Gf.target(h, [strong], today), b = Gf.target(h, [weak], today);
  ok(a.dist > b.dist && a.acc > b.acc && a.stab > b.stab, `체크가 좋으면 능력치가 높음 ${JSON.stringify(a)} > ${JSON.stringify(b)}`);
  const none = Gf.target([], [], today); ok(none.dist === 25 && none.acc === 25, '기록 없음 = 체크 50 × 0.5 → ' + JSON.stringify(none));
  let s = Gf.stepStats(null, none, today); ok(s.dist === 30, '처음 최소 30');
  s = Gf.stepStats({ dist: 40, acc: 40, stab: 40, day: '2026-12-10' }, { dist: 90, acc: 20, stab: 41 }, today);
  ok(s.dist === 46 && s.acc === 34 && s.stab === 41, '이틀 지나면 최대 ±6 (하루 3점씩) ' + JSON.stringify(s));
}

// 3) 코스·지형
const L = Gf.LINKS;
ok(L.holes.length === 18 && Gf.parOf(L) === 72, '해안 링크스 18홀 파 72');
{ const h = L.holes[0]; ok(Gf.lie(h, 0, 0) === 'tee' && Gf.lie(h, 0, 200) === 'fairway' && Gf.lie(h, 0, h.len) === 'green' && Gf.lie(h, 14, 250) === 'bunker' && Gf.lie(h, 40, 200) === 'rough' && Gf.lie(h, 120, 200) === 'ob', '지형 판정'); }
{ const h = L.holes[1]; ok(Gf.lie(h, 40, 230) === 'water', '물 판정'); }

// 4) 클럽 자동 선택
const st = { dist: 50, acc: 50, stab: 50 };
{ const h = L.holes[0];
  ok(Gf.club({ x: 0, y: 0, lie: 'tee' }, h, st).id === 'driver', '파4 티샷 = 드라이버');
  ok(Gf.club({ x: 0, y: 0, lie: 'tee' }, L.holes[2], st).id === 'iron', '파3 티샷 = 아이언');
  ok(Gf.club({ x: 0, y: 300, lie: 'fairway' }, h, st).id === 'approach', '60m = 어프로치');
  ok(Gf.club({ x: 0, y: 352, lie: 'green' }, h, st).id === 'putter', '그린 = 퍼터');
  const lo = Gf.club({ x: 0, y: 0, lie: 'tee' }, h, { dist: 30, acc: 30, stab: 30 }), hi = Gf.club({ x: 0, y: 0, lie: 'tee' }, h, { dist: 90, acc: 90, stab: 90 });
  ok(hi.max > lo.max && hi.sweet > lo.sweet, `능력치가 높으면 더 멀리·정타 구간 넓게 (${Math.round(lo.max)}→${Math.round(hi.max)}m)`); }

// 5) 샷: 정타는 그대로, 빗맞으면 짧고 휨, 정확한 퍼팅은 들어감
{ const h = L.holes[0], ball = { x: 0, y: 0, lie: 'tee' }, c = Gf.club(ball, h, st), r0 = () => 0.5;
  const good = Gf.shoot({ ball, h, c, power: 1, impact: 0.5, stats: st, rnd: r0 }), bad = Gf.shoot({ ball, h, c, power: 1, impact: 0.95, stats: st, rnd: r0 });
  ok(good.miss === 0 && Math.abs(good.D - c.max) < 1 && Math.abs(good.to.x) < 1, `정타 ${Math.round(good.D)}m 똑바로`);
  ok(bad.miss > 0.8 && bad.D < good.D && bad.to.x > 15, `빗맞음 ${Math.round(bad.D)}m, 오른쪽 ${Math.round(bad.to.x)}m`);
  const putt = { x: 0, y: h.len - 5, lie: 'green' }, pc = Gf.club(putt, h, st);
  const p = Gf.shoot({ ball: putt, h, c: pc, power: 5 / pc.max, impact: 0.5, stats: st, rnd: r0 }); ok(p.holed, '5m 정확한 퍼팅은 들어감'); }

// 6) 밸런스: 가상 플레이어(사람처럼 조금씩 틀림)로 18홀 타수
function sim(stats, skill, seed) {
  let s = seed; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) * 0.82;
  let total = 0;
  L.holes.forEach((h, i) => {
    let ball = { x: 0, y: 0, lie: 'tee' }, n = 0;
    while (n < 15) {
      const d = Math.hypot(h.dx - ball.x, h.len - ball.y);
      if (ball.lie === 'green' && d <= 1) { n++; break; }
      const c = Gf.club(ball, h, stats), ideal = Gf.idealPower(c, ball, h);
      const r = Gf.shoot({ ball, h, c, power: Math.min(1, Math.max(0.03, ideal + gauss() * 0.12 * skill)), impact: 0.5 + gauss() * 0.2 * skill, aim: c.id === 'putter' ? Gf.breakAim(ball, h) + gauss() * 1.5 : 0, wind: Gf.windFor(h, i, 'sim' + seed), stats, rnd });
      n++;
      if (r.holed) break;
      if (r.to.lie === 'water' || r.to.lie === 'ob') n++; else ball = r.to;
    }
    total += n;
  });
  return total;
}
const avg = (stats, skill) => { let t = 0; for (let k = 1; k <= 40; k++) t += sim(stats, skill, k); return t / 40; };
const low = avg({ dist: 40, acc: 40, stab: 40 }, 1), high = avg({ dist: 75, acc: 75, stab: 75 }, 1);
console.log(`     18홀 평균: 능력치 40 → ${low.toFixed(1)}타, 75 → ${high.toFixed(1)}타`);
ok(low > high + 5, '능력치가 높을수록 타수가 줄어듦 (5타 이상)');
ok(low >= 82 && low <= 100, '능력치 40: 약 85~95타 (보기 플레이 안팎)');
ok(high >= 72 && high <= 88, '능력치 75: 약 75~85타');
// 7) 클럽 목록·경사
{ const h = L.holes[0], list = Gf.clubs({ x: 0, y: 0, lie: 'tee' }, h, st);
  ok(list[0].id === 'driver' && list.filter(c => c.id === 'iron').length === 6, '티샷 클럽 목록: 드라이버 + 4~9번 아이언');
  const i = list.filter(c => c.id === 'iron'); ok(i[0].max > i[5].max && i[5].max === 105, '4번이 9번보다 멀리, 9번 105m');
  const h2 = L.holes[1], b = { x: h2.dx, y: h2.len - 6, lie: 'green' }, pc = Gf.club(b, h2, st), r0 = () => 0.5;
  const straight = Gf.shoot({ ball: b, h: h2, c: pc, power: 6 / pc.max, impact: 0.5, stats: st, rnd: r0 });
  const aimed = Gf.shoot({ ball: b, h: h2, c: pc, power: 6 / pc.max, impact: 0.5, aim: Gf.breakAim(b, h2), stats: st, rnd: r0 });
  const miss = p => Math.hypot(p.to.x - h2.dx, p.to.y - h2.len);
  ok(aimed.holed || miss(aimed) < miss(straight), `경사를 보고 조준하면 더 가까이 (똑바로 ${miss(straight).toFixed(2)}m → 조준 ${aimed.holed ? '홀인' : miss(aimed).toFixed(2) + 'm'})`); }
process.exit(fail ? 1 : 0);

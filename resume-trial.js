// 기기 안에서만 비교한다. 운동 저장본, 백업, 계정 동기화와 분석 전송에는 넣지 않는다.
'use strict';
(function (root) {
  const outcomes = ['done', 'miss', 'partial', 'unknown'];
  const arms = ['A', 'B'];
  const limit = 10 * 60 * 1000;

  function create({ profile, today, shift, storage = () => localStorage, now = Date.now, random = Math.random }) {
    const key = () => 'baro.resume-trial.v1.' + (profile() ? 'member.' + profile() : 'guest');
    // 키 없음 = 꺼짐. 활성화했어도 관찰한 날만 저장하며 동작명, 점수, 시각 등은 저장하지 않는다.
    function read() {
      try {
        const rows = JSON.parse(storage().getItem(key()));
        if (!Array.isArray(rows) || rows.length > 84) return null;
        const first = shift(today(), -83), seen = new Set();
        for (const row of rows) {
          if (!row || !/^\d{4}-\d{2}-\d{2}$/.test(row.day) || seen.has(row.day) ||
              !arms.includes(row.arm) || !outcomes.includes(row.result)) return null;
          seen.add(row.day);
        }
        return rows.filter(r => r.day >= first && r.day <= today());
      } catch { return null; }
    }
    function write(rows) {
      try {
        if (rows === null) storage().removeItem(key());
        else storage().setItem(key(), JSON.stringify(rows));
        return true;
      } catch { return false; }
    }
    function enable(on) {
      return write(on ? read() || [] : null);
    }
    function summary() {
      const rows = read();
      if (!rows) return null;
      return arms.map(arm => {
        const counts = { days: 0, done: 0, miss: 0, partial: 0, unknown: 0 };
        for (const row of rows) if (row.arm === arm) {
          counts.days++;
          counts[row.result]++;
        }
        return counts;
      });
    }
    function prepare() {
      const rows = read();
      if (!rows) return null;
      const owner = key(), day = today();
      const arm = rows.find(r => r.day === day)?.arm || (random() < 0.5 ? 'A' : 'B');
      let start, ended;
      // 첫 노출에서만 한 건을 기록한다. 앱이 닫히면 결과를 미확인으로 남긴다.
      function shown() {
        if (owner !== key() || day !== today()) return;
        const current = read();
        if (!current || current.some(r => r.day === day)) return;
        if (write([...current, { day, arm, result: 'unknown' }])) start = now();
      }
      function settle(result) {
        if (start == null || owner !== key()) return;
        start = null;
        const current = read();
        const row = current?.find(r => r.day === day && r.arm === arm && r.result === 'unknown');
        if (!row) return;
        row.result = result;
        write(current);
      }
      // 체감 화면에서 보내는 시간은 빼고 마지막 세트가 실제로 끝난 시점으로 판정한다.
      function feedback(completed) {
        if (completed && (ended == null || ended < start)) return;
        settle(completed && ended - start <= limit ? 'done' : 'miss');
      }
      return {
        arm, shown,
        endStep() { ended = now(); },
        feedback,
        partial(saved) {
          if (!saved) return;
          if (ended == null) settle('partial');
          else feedback(true); // 체감 화면에서 나가도 방금 끝낸 동작이 임시 기록에 남는다.
        },
      };
    }
    return { enable, summary, prepare };
  }
  if (root) root.ResumeTrial = { create };
  if (typeof module !== 'undefined') module.exports = { create };
})(typeof window === 'undefined' ? null : window);

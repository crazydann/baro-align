// 회원이 직접 저장하거나 가져오기 전에 운동 기록만 비교한다. 이 모듈은 저장소와 통신하지 않는다.
'use strict';
(function () {
  const ROWS = 20000, BYTES = 800000;
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const object = o => !!o && typeof o === 'object' && !Array.isArray(o);
  const fail = (code = 'records/invalid') => { throw Object.assign(new Error(code), { code }); };
  const limit = (n, max) => { if (n > max) fail('records/too-large'); };
  const size = s => {
    limit(s.length, BYTES);
    limit(new TextEncoder().encode(s).byteLength, BYTES);
  };

  function readRemote(remote) {
    if (remote === null) return [];
    if (!object(remote) || Object.keys(remote).some(k => !['version', 'revision', 'count', 'payload', 'updatedAt'].includes(k)) ||
        remote.version !== 1 || !Number.isSafeInteger(remote.revision) || remote.revision < 1 ||
        !Number.isSafeInteger(remote.count) || remote.count < 0 || typeof remote.payload !== 'string') fail();
    limit(remote.count, ROWS);
    size(remote.payload);
    let rows;
    try { rows = JSON.parse(remote.payload); } catch (e) { fail(); }
    if (!Array.isArray(rows)) fail();
    limit(rows.length, ROWS);
    if (rows.length !== remote.count) fail();
    return rows;
  }

  // 앱에서 읽은 값 중 명시한 필드만 새 객체에 담는다. 입력한 필드가 검증 과정에서
  // 다른 값으로 바뀌거나 사라지면 확인 없이 손상된 기록을 덮어쓰지 않는다.
  const ENTRY = ['date', 't', 'min', 'started', 'lv', 'cam', 'vr', 'dur', 'partial', 'cut'];
  const STEP = ['id', 'sets', 'sec', 'd', 'form', 'reps', 'v', 'skip', 'pending'];
  const FLAGS = ['skip', 'pending', 'partial', 'cut'];
  function pick(src, clean, fields, remote, nested = []) {
    if (!object(src) || !object(clean)) fail();
    if (remote && Object.keys(src).some(k => !fields.includes(k) && !nested.includes(k))) fail();
    const result = {};
    for (const k of fields) {
      if (own(src, k) && src[k] !== clean[k] && !(FLAGS.includes(k) && src[k] === false && !own(clean, k))) fail();
      if (own(clean, k)) result[k] = clean[k];
    }
    return result;
  }

  function project(SC, rows, remote) {
    if (!Array.isArray(rows)) fail();
    limit(rows.length, ROWS);
    if (!remote) rows = rows.filter(row => !row?.demo);
    const checked = SC.readState({ v: 3, history: rows });
    if (!checked || checked.dropped || checked.state.history.length !== rows.length) fail();
    const regions = Object.keys(SC.REGIONS).sort();
    return checked.state.history.map((entry, i) => {
      const raw = rows[i];
      const out = pick(raw, entry, ENTRY, remote, ['holes', 'load']);
      // Date.parse는 2월 30일도 다음 달로 넘겨 읽을 수 있다.
      if (new Date(out.date + 'T00:00:00Z').toISOString().slice(0, 10) !== out.date) fail();
      out.holes = entry.holes.map((hole, j) => {
        const original = raw.holes[j];
        const h = pick(original, hole, STEP, remote, ['fault']);
        // 밴드 동작·은퇴한 동작도 과거 기록은 유지한다. 임의의 문자열은 운동 ID로 보낼 수 없다.
        if (!own(SC.EX, h.id)) fail();
        if (original.fault != null) h.fault = pick(original.fault, hole.fault, ['code', 'n'], remote);
        return h;
      });
      out.load = pick(raw.load === undefined ? {} : raw.load, entry.load, regions, remote);
      return out;
    });
  }

  // 투어 보상과 같은 식별자(Golf.entryKey). 예전 운동은 끝낸 시각이 없다.
  const key = e => e.t ? 't' + e.t : 'd' + e.date + ':' + e.min + ':' + e.holes.length;
  const order = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 :
    a.t - b.t || a.min - b.min || a.holes.length - b.holes.length;

  function compare(SC, state, remote) {
    if (!object(state)) fail();
    const local = project(SC, state.demo ? [] : state.history, false);
    const cloud = project(SC, readRemote(remote), true);

    // SC.recorded는 시작 시각으로도 같은 운동을 찾는다. 임시 기록에서 되살린 운동은
    // 시작 시각만 t에 남으므로 끝낸 시각과 시작 시각을 묶은 뒤 두 목록을 비교한다.
    const aliases = new Map();
    function find(id) {
      while (aliases.has(id)) {
        const parent = aliases.get(id);
        if (aliases.has(parent)) aliases.set(id, aliases.get(parent));
        id = parent;
      }
      return id;
    }
    for (const e of local.concat(cloud)) if (e.started) {
      const end = find(key(e)), start = find('t' + e.started);
      if (end !== start) aliases.set(end, start);
    }
    const work = new Map();
    function index(rows, side) {
      let length = 2; // 배열의 대괄호. 중복을 합치기 전에도 한도를 넘는 목록은 중단한다.
      for (const e of rows) {
        const id = find(key(e)), json = JSON.stringify(e);
        length += json.length + (length === 2 ? 0 : 1);
        limit(length, BYTES);
        const found = work.get(id) || { entry: e, json };
        if (found.json !== json) found.conflict = true;
        found[side] = true;
        work.set(id, found);
      }
    }
    index(local, 'local');
    index(cloud, 'cloud');
    limit(work.size, ROWS);
    const result = { localCount: 0, remoteCount: 0, localOnly: 0, remoteOnly: 0,
      conflicts: 0, mergedCount: work.size, payload: null, history: null };
    for (const item of work.values()) {
      if (item.local) result.localCount++;
      if (item.cloud) result.remoteCount++;
      if (item.conflict) result.conflicts++;
      else if (!item.cloud) result.localOnly++;
      else if (!item.local) result.remoteOnly++;
    }
    // 값이 다른 기록은 어느 쪽도 선택하지 않는다. 저장과 가져오기에 쓸 결과 자체를 내주지 않는다.
    if (!result.conflicts) {
      result.history = Array.from(work.values(), x => x.entry).sort(order);
      result.payload = JSON.stringify(result.history);
      size(result.payload);
    }
    return result;
  }

  const api = { compare };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.BaroRecords = api;
})();

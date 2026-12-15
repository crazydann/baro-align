// 바로얼라인의 선택적 이용 통계. 공개 수집 키와 리전을 설정하기 전에는 동의도 조회하지 않는다.
'use strict';
(function (root) {
  const endpoints = {
    US: 'https://api2.amplitude.com/2/httpapi',
    EU: 'https://api.eu.amplitude.com/2/httpapi'
  };
  const validUid = uid => typeof uid === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(uid);

  // 골퍼 메이커와 같은 UTF-8 바이트로 계산한다. 로그인이나 회원 확인에는 쓰지 않는다.
  async function userId(uid, webCrypto = globalThis.crypto) {
    if (!validUid(uid)) throw Error('identity');
    const input = new TextEncoder().encode('portfolio:v1:golfer-maker-mvp:' + uid);
    const hash = await webCrypto.subtle.digest('SHA-256', input);
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
  }

  function create(config, currentMember, env = root) {
    const { projectKey = '', region = '' } = config || {};
    const configured = typeof projectKey === 'string' && /^[a-zA-Z0-9_-]+$/.test(projectKey) && !projectKey.startsWith('AIza') &&
      (region === 'US' || region === 'EU') && env?.location?.origin === 'https://crazydann.github.io' &&
      (env.location.pathname === '/baro-align/' || env.location.pathname === '/baro-align/index.html');
    // 운동 기록, 백업, 계정 동기화와 분리한다. 같은 출처의 다른 앱에 동의했더라도 별도로 선택한다.
    const key = uid => 'baro.usage.v1.' + uid;
    // 프로젝트 혹은 데이터 리전이 바뀌면 이전 동의를 이어받지 않는다.
    const consent = configured ? 'yes:' + region + ':' + projectKey : null;
    const blocked = new Set(), sending = new Set();
    let opened = null, generation = 0;

    function account() {
      if (!configured) return null;
      try {
        const uid = currentMember();
        return validUid(uid) ? uid : null;
      } catch { return null; }
    }
    function permitted(uid) {
      try { return !!uid && !blocked.has(uid) && env.localStorage.getItem(key(uid)) === consent; }
      catch { return false; }
    }
    function cancel() {
      generation++;
      for (const request of sending) request.abort();
      sending.clear();
    }
    function reset() {
      opened = null;
      cancel();
    }
    function setConsent(allow) {
      const uid = account();
      if (!uid || typeof allow !== 'boolean') return false;
      if (!allow) {
        // 브라우저가 저장소 지우기를 거부해도 이 페이지에서는 즉시 중단한다.
        blocked.add(uid);
        cancel();
      }
      try {
        if (allow) env.localStorage.setItem(key(uid), consent);
        else env.localStorage.removeItem(key(uid));
        if ((env.localStorage.getItem(key(uid)) === consent) !== allow) return false;
        blocked.delete(uid);
        return true;
      } catch { return false; }
    }

    // 회원과 동의를 해시 계산 전후로 확인한다. 실패한 이벤트는 저장하거나 재시도하지 않는다.
    async function record(name) {
      const opening = name === 'service_opened';
      if (!opening && name !== 'workout_completed') return false;
      const uid = account();
      if (!permitted(uid) || (opening && opened === uid)) return false;
      const revision = generation, time = Date.now();
      let request;
      try {
        if (!env.navigator.onLine) return false;
        if (opening) opened = uid;
        const webCrypto = env.crypto || globalThis.crypto;
        const id = await userId(uid, webCrypto);
        if (revision !== generation || account() !== uid || !permitted(uid) || !env.navigator.onLine) return false;
        const standalone = env.navigator.standalone || env.matchMedia?.('(display-mode: standalone)').matches;
        const event = {
          user_id: id, event_type: name, time, insert_id: webCrypto.randomUUID(),
          event_properties: { service: 'baro-align', schema_version: 1, display_mode: standalone ? 'standalone' : 'browser' }
        };
        request = new AbortController();
        sending.add(request);
        const response = await env.fetch(endpoints[region], {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
          signal: request.signal, body: JSON.stringify({ api_key: projectKey, events: [event] })
        });
        return response.ok === true && !request.signal.aborted;
      } catch { return false; }
      finally { sending.delete(request); }
    }
    return { configured, isEnabled: () => permitted(account()), setConsent, record, reset };
  }
  const api = { create, userId };
  if (root) root.BaroPortfolio = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window === 'undefined' ? null : window);

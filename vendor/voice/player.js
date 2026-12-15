// 바로 코치 · 한국어 안내. 각 구간이 독립된 MP3라 운동 전체를 PCM으로 펼칠 필요가 없다.
'use strict';
(function (root) {
  // 긴 표현부터 찾는다. 일부라도 빠지면 안내 전체를 기기가 읽도록 한다.
  function split(index, text) {
    const line = text.trim().replace(/\.$/, '');
    const has = s => Object.prototype.hasOwnProperty.call(index, s);
    if (has(line)) return [line];
    const keys = [];
    for (const sentence of line.split('. ')) {
      const parts = sentence.split(', ');
      for (let i = 0; i < parts.length;) {
        let j = parts.length;
        while (j > i && !has(parts.slice(i, j).join(', '))) j--;
        if (j === i) return [];
        keys.push(parts.slice(i, j).join(', '));
        i = j;
      }
    }
    return keys;
  }

  function create(notify, host = root) {
    let index, data, status = 'loading';
    async function load() {
      try {
        // 첫 설치 중에는 서비스 워커가 이 파일들을 저장한다. 같은 음성을 두 번 받지 않게 기다린다.
        const sw = host.navigator.serviceWorker;
        if (sw && !sw.controller) await Promise.race([sw.ready, new Promise(resolve => setTimeout(resolve, 1800))]);
        const read = async path => {
          const r = await host.fetch('vendor/voice/ko.' + path);
          if (!r.ok) throw Error('voice ' + r.status);
          return path === 'json' ? r.json() : r.arrayBuffer();
        };
        [index, data] = await Promise.all([read('json'), read('bin')]);
        let end = 0;
        for (const [start, size, ms] of Object.values(index)) {
          if (![start, size, ms].every(Number.isSafeInteger) || start < 0 || size <= 0 || ms <= 0 || start + size > data.byteLength) throw Error('voice index');
          end = Math.max(end, start + size); // 같은 말은 같은 구간을 쓴다
        }
        if (!end || end !== data.byteLength) throw Error('voice size');
        status = 'ready';
      } catch (e) { status = 'failed'; }
      notify();
    }

    // 재생 시각과 순서는 app.js의 Voice가 정한다. 여기서는 한 문구에 필요한 구간만 함께 풀어 예약한다.
    function play(ctx, text, finish, fallback) {
      if (status !== 'ready') return null;
      const keys = split(index, text);
      if (!keys.length) return null;
      const nodes = [];
      let stopped = false, timer;
      function stop() {
        if (stopped) return;
        stopped = true;
        clearTimeout(timer);
        for (const n of nodes) {
          n.onended = null;
          try { n.stop(); n.disconnect(); } catch (e) {}
        }
      }
      function done() { if (!stopped) { stop(); finish(); } }
      function fail() { if (!stopped) { stop(); fallback(); } }
      const ms = keys.reduce((n, k) => n + index[k][2], 0);
      timer = setTimeout(fail, ms < 1500 ? 200 : 1000);
      Promise.all(keys.map(async key => {
        const [start, size] = index[key];
        return ctx.decodeAudioData(data.slice(start, start + size));
      })).then(buffers => {
        if (stopped) return; // 푸는 동안 멈추거나 다른 안내로 넘어갔다
        if (ctx.state !== 'running') return fail();
        const zero = ctx.currentTime;
        let t = zero;
        for (const b of buffers) {
          const n = ctx.createBufferSource();
          nodes.push(n);
          n.buffer = b;
          n.connect(ctx.destination);
          n.start(t);
          t += b.duration + 0.035;
        }
        clearTimeout(timer);
        nodes[nodes.length - 1].onended = done;
        timer = setTimeout(done, (t - zero) * 1000 + 300);
      }).catch(fail);
      return { stop };
    }
    load();
    return { play, status: () => status };
  }

  if (typeof module !== 'undefined') module.exports = { split, create };
  else if (root.AudioContext || root.webkitAudioContext) root.BaroVoice = { create };
})(typeof window === 'undefined' ? null : window);

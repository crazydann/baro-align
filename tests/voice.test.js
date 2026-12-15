// 한국어 오프라인 음성 검사 — node tests/voice.test.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const bank = require('../vendor/voice/player.js');
const index = require('../vendor/voice/ko.json');
const audio = fs.readFileSync(require.resolve('../vendor/voice/ko.bin'));
global.window = {};
require('../data.js'); require('../session.js'); require('../coach.js');
const { SC, Coach } = window;

// 여러 문구가 같은 녹음을 가리킬 수 있다. 나머지는 파일 전체를 빈틈없이 채워야 한다.
const clips = new Map();
for (const [text, data] of Object.entries(index)) {
  assert(text.trim() === text && text && Array.isArray(data) && data.length === 3, text);
  const [start, length, ms] = data;
  assert(data.every(Number.isSafeInteger) && start >= 0 && length >= 4 && start + length <= audio.length && ms > 0, text);
  if (clips.has(start)) assert.deepEqual(data, clips.get(start), text);
  clips.set(start, data);
}
let end = 0;
for (const [start, length] of [...clips.values()].sort((a, b) => a[0] - b[0])) {
  assert.equal(start, end, '녹음 사이에 빈 공간 또는 겹침 · ' + start);
  end += length;
  let i = start;
  if (audio.toString('ascii', i, i + 3) === 'ID3') {
    i += 10 + audio.subarray(i + 6, i + 10).reduce((n, b) => n * 128 + b, 0);
  }
  assert(i + 4 <= end && audio[i] === 0xff && (audio[i + 1] & 0xe6) === 0xe2, 'MP3 시작 · ' + start);
}
assert(end > 0);
assert.equal(end, audio.length);
console.log('ok   한국어 음성 항목 %d개 · MP3 %d개 · %d바이트', Object.keys(index).length, clips.size, end);

// 문구 전체를 우선하고, 나눌 때도 쉼표를 포함한 긴 표현을 보존한다.
const sample = Object.fromEntries(['시작', '올리기 이', '시작, 올리기 이', '일', '이', '이. 일'].map(s => [s, [0, 10, 500]]));
assert.deepEqual(bank.split(sample, '이. 일'), ['이. 일']);
assert.deepEqual(bank.split(sample, '시작, 올리기 이, 일. 이.'), ['시작, 올리기 이', '일', '이']);
for (const text of ['일. 없는 문장', '없는 문장, 일', '일, 모르는 말, 이']) assert.deepEqual(bank.split(sample, text), []);
console.log('ok   긴 표현 우선 · 일부라도 없으면 전체를 기기 음성으로 넘김');

const words = new Set(), seen = new Set();
const cue = text => { if (text) words.add(text); };
const say = text => cue(SC.spoken(text));
const { RATE, LATE, NLATE } = SC.CUE;
function tempo(id, lv, sec, metro) {
  const o = SC.cueOf(id, lv, sec, metro);
  // 여는 말이 운동 소개 뒤에 늦게 나오는 경우도 포함한다.
  if (sec === SC.maxSec(id, lv)) for (let t = 0; t <= 4000; t += 50) cue(SC.cueOpenAt(o, t).text);
  for (const w of SC.cueWords(o, -1, sec * 1000)) {
    cue(w.text);
    if (!w.name) continue;
    // 같은 구간이 다른 반복에서 다시 나와도 남은 초와 말하는 시각이 같으면 한 번만 본다.
    const key = [w.text, w.name, w.n, w.num, w.at - w.of, w.to - w.of, metro && o.n].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    for (let t = w.of; t < w.to; t += 250) cue(SC.cueCatch(w, null, t, null));
    if (w.open) continue;
    for (const lag of [0, LATE, LATE + 1, NLATE]) cue(SC.cueSay(w, null, w.at + lag, null).text);
    if (!metro || w.count) continue;
    for (let n = 1; n < o.n; n++) {
      const word = SC.repWord(n), lead = SC.sayMs(word + ',', RATE);
      const merged = { ...w, text: word + ', ' + SC.cueName(w.name, w.num) };
      for (let lag = -lead - 50; lag < NLATE; lag += 200) cue(SC.cueSay(merged, null, w.at + lag).text);
      cue(SC.cueSay(merged, null, w.at + NLATE).text);
    }
  }
}

for (const id of Object.keys(SC.EX)) for (const lv of SC.LEVEL_KEYS) {
  const x = SC.exAt(id, lv);
  for (let i = 1; i <= Math.max(...Object.values(SC.STEPS)); i++) say(SC.introShort(i, id, lv));
  for (const code of Object.keys(Coach.E)) {
    const history = [{ cam: true, lv, holes: [{ id, d: 0, fault: { code, n: 2 } }] }];
    const fix = SC.postureCue(history, id, lv);
    if (fix) say(SC.introText(id, lv, 30, false, true) + ' ' + fix + '.');
  }
  for (const cam of [false, true]) {
    say(SC.nextSay(x.name, cam ? SC.VIEWS[x.view] : ''));
    say(SC.introText(id, lv, 30, true, cam));
    say(SC.introText(id, lv, 30, false, cam, true));
    for (let sec = 15; sec <= SC.maxSec(id, lv); sec += 5) {
      say(SC.introText(id, lv, sec, false, cam));
      if (!cam || Coach.REPS.includes(id)) tempo(id, lv, sec, cam);
      if (cam && Coach.REPS.includes(id)) {
        const reps = SC.repsIn(id, lv, sec);
        for (let n = 1; n <= reps; n++) cue(SC.repWord(n));
      }
    }
  }
}
// 두 주에 걸쳐 실제 추천의 루틴 시작, 다음 동작과 이어하기 문구를 조합한다.
for (const mode of ['simple', 'full']) for (const level of SC.LEVEL_KEYS) for (const minutes of SC.MINUTES) {
  const history = [];
  for (const today of ['2026-06-07', '2026-06-08']) {
    const { steps } = SC.recommend({ mode, level, minutes, today, history });
    const plan = SC.planned(history, steps, level);
    const start = (minutes === 60 ? '1시간' : minutes + '분') + (level === 'easy' ? '' : ' ' + SC.LEVELS[level].name);
    steps.forEach(({ id, sec }, i) => {
      const intro = SC.introText(id, level, sec, plan.kinds[id], !!history.length, plan.changed.includes(id));
      const step = (i + 1) + '번째, ' + intro;
      say(i ? step : start + ' 루틴 시작. ' + step);
      if (i) say('이어서 할게요. ' + step);
    });
    history.push({ date: today, lv: level, holes: steps.map(h => ({ ...h, d: 0 })) });
  }
}

cue(SC.VOX.SAMPLE);
for (const phase of ['prep', 'switch', 'rest']) for (let i = 3; i; i--) cue(SC.cueTick(phase, i));
for (let n = 2; n <= 9; n++) say('휴식. 다음은 ' + SC.ordKo(n) + ' 세트');
for (let k = 1; k <= SC.repHintAt(10); k++) say(SC.hintHead(k));
say(SC.nextSay(''));
say('운동 끝. 수고했어요');
for (let f = 0; f <= 100; f++) say('운동 끝. 수고했어요. 자세 점수 ' + f + '점');
for (const m of fs.readFileSync(require.resolve('../app.js'), 'utf8').matchAll(/\bsay\((?:SC\.spoken\()?'([^'\n]+)'/g)) say(m[1]);
for (const text of [Coach.START_MSG, '좋아요! 그대로', ...Object.values(Coach.IDLE_MSG), ...Object.values(Coach.HINT)]) say(text);
for (const text of [...Object.values(Coach.E), Coach.WHY_FAST]) say(text.split(' · ')[0]);
for (const text of Object.values(Coach.E)) say(text);
for (const text of [Coach.BASE_MSG, ...Object.values(Coach.VIEW_MSG), ...Object.values(Coach.POSE).map(p => p.msg)]) {
  say(text); say(text + '. 바로 시작을 눌러도 돼요');
}
for (const pose of Object.values(Coach.POSE)) say(pose.fix);

const plain = s => s.replace(/[.,](?= |$)/g, '');
const missing = [...words].filter(text => {
  const keys = bank.split(index, text);
  return !keys.length || keys.some(k => !index[k]) || plain(keys.join(' ')) !== plain(text);
});
assert.equal(missing.length, 0, '녹음을 찾을 수 없거나 일부만 재생되는 문구\n' + missing.slice(0, 15).join('\n'));
console.log('ok   운동 소개 · 카운트 · 세트 전환 · 자세 교정 · 점수 등 %d개 문구', words.size);

// 실제 음원은 브라우저에서도 재생한다. 여기서는 디코딩이 늦게 끝나거나 실패하는 경계를 재현한다.
async function playback() {
  const host = { navigator: {}, fetch: async () => ({
    ok: true, json: async () => index, arrayBuffer: async () => audio.buffer.slice(audio.byteOffset, audio.byteOffset + audio.length)
  }) };
  let player;
  await new Promise(resolve => { player = bank.create(resolve, host); });
  assert.equal(player.status(), 'ready');
  const nodes = [], tick = () => new Promise(resolve => setImmediate(resolve));
  let completed = 0, fallback = 0;
  const ctx = {
    state: 'running', currentTime: 1,
    decodeAudioData: async () => ({ duration: 0.4 }),
    createBufferSource() {
      const n = { connect() {}, disconnect() {}, start(t) { this.at = t; }, stop() { this.stopped = true; } };
      nodes.push(n);
      return n;
    }
  };
  const play = text => player.play(ctx, text, () => completed++, () => fallback++);
  assert.equal(play('삼. 없는 문구'), null);
  play('삼. 이. 일');
  await tick();
  assert.equal(nodes.length, 3);
  assert(nodes.every((n,i) => !i || n.at >= nodes[i-1].at + 0.4));
  const end = nodes[2].onended;
  end(); end();
  assert.equal(completed, 1);
  assert(nodes.every(n => n.stopped));
  console.log('ok   한국어 음성 순서 · 앞말이 끝난 뒤 다음 말 · 한 번만 완료');

  const before = nodes.length;
  let release;
  ctx.decodeAudioData = () => new Promise(resolve => { release = resolve; });
  const later = play('이');
  later.stop();
  release({ duration: 0.4 });
  await tick();
  assert.equal(nodes.length, before);
  assert.equal(fallback, 0);
  assert.equal(completed, 1);
  ctx.decodeAudioData = async () => { throw Error('MP3'); };
  play('삼. 이. 일');
  await tick();
  assert.equal(fallback, 1);
  assert.equal(nodes.length, before);
  assert.equal(completed, 1);
  console.log('ok   푸는 중 멈추면 늦은 재생 없음 · 해독 실패 시 안내 전체를 한 번만 기기에 맡김');
}
playback().catch(error => { console.error(error); process.exitCode = 1; });

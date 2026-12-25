import { cleanInteraction, pageFor, urlPlugin } from './heatmaps.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanPacket, configResponse, heldPolicy, privacyConfig, sameAsHeld, textHidden } from './privacy.js'

const sentinel = 'UnapprovedValue948'
const href = 'https://example.invalid/#' + sentinel
const attrs = {
  href, style: 'background:url(' + href + ')', id: sentinel, class: 'button ' + sentinel,
  'data-id': sentinel, 'aria-label': sentinel, title: sentinel, value: sentinel,
}
const node = { id: 1, type: 2, tagName: 'a', attributes: attrs,
  childNodes: [{ type: 3, id: 2, textContent: `운동 시작 ${href}` }] }
const layout = { selectors: new Set(['.button']), css: new Map() }
const packet = (version, events) => JSON.stringify({
  version, events: events.map(([type, data]) => JSON.stringify({ type, timestamp: 1000, data })),
})

for (const version of [1, 2]) {
  test('layout, mutations, pointer events and protected streams v' + version, () => {
    const output = cleanPacket(packet(version, [
      [4, { href, width: 390, height: 844 }], [2, { node }],
      [3, { source: 0, adds: [{ node }], texts: [{ id: 2, value: `멈추기 ${sentinel}@example.test 010-1234-5678 token=${sentinel}` }], attributes: [{ id: 1, attributes: attrs }] }],
      [3, { source: 2, type: 2, id: 1, x: 2, y: 3 }],
      [3, { source: 5, text: sentinel }], [3, { source: 9, args: [sentinel] }],
      [5, { tag: 'debug', payload: sentinel }], [6, { plugin: 'url', payload: { href } }],
    ]), layout)
    assert.ok(!output.includes(sentinel) && !output.includes('example.invalid'))
    const events = JSON.parse(output).events.map(raw => JSON.parse(raw))
    assert.deepEqual(events.map(e => e.type), [4, 2, 3, 3])
    assert.equal(events[0].data.href, 'about:blank')
    assert.deepEqual(events[1].data.node.attributes, { class: 'button' })
    assert.deepEqual(events[2].data.attributes[0].attributes, { class: 'button' })
    assert.equal(events[1].data.node.childNodes[0].textContent, '운동 시작 ***')
    assert.ok(events[2].data.texts[0].value.startsWith('멈추기 '))
    assert.doesNotMatch(events[2].data.texts[0].value, /1234|5678|example/)
    assert.equal(events[3].data.x, 2)
  })
}

test('remote kill, sampling, duration and blocking survive without expanding permissions', () => {
  const sampling = { capture_enabled: false, sample_rate: 0, min_session_duration_ms: 5000 }
  const config = configResponse({ configs: { sessionReplay: {
    sr_privacy_config: {
      blockSelector: ['.more'], defaultMaskLevel: 'light', unmaskSelector: ['*'],
      maskSelector: ['[data-private]', '.more', '.extra'], maskAttributes: ['data-local'],
    },
    sr_sampling_config: sampling, sr_logging_config: { network: { enabled: true } },
    sr_interaction_config: { enabled: true }, sr_semantic_config: { enabled: true },
  } } }).configs.sessionReplay
  assert.deepEqual(config.sr_sampling_config, sampling)
  assert.deepEqual(config.sr_privacy_config, {
    defaultMaskLevel: 'light', blockSelector: ['.more'], maskSelector: ['.extra'], maskAttributes: ['data-local'],
  })
  for (const field of ['sr_logging_config', 'sr_interaction_config', 'sr_semantic_config']) {
    assert.ok(!(field in config))
  }
  for (const selector of ['.amp-private:not(#consent-center)', '[data-private]', '#accountPanel', '#baroForm', '#play:not(.play)', '#play > .res', '#play .fold > :not(.ctrl)', '.lvrow', '#view[data-r=stats]', '.home-records', '.check-msg', 'video', 'canvas',
    '.cam', '.cgrow', '#live', '#warn', '[data-gender]', '.q .opts', '.check-growth', '.bm', '.why', '.gcw', '.gdays', '.gwk', '.gvs', '.grank',
    '[data-g="gender"]', '[data-g="pick"]']) {
    assert.ok(privacyConfig.blockSelector.includes(selector), selector)
  }
  // The third notice records the participation dialog itself, which shows fixed copy only.
  assert.ok(!privacyConfig.blockSelector.some(selector => selector.includes('#consent-center') && !selector.includes(':not(')))
  // A project setting can still mask it, and every other private area.
  assert.deepEqual(configResponse({ configs: { sessionReplay: { sr_privacy_config: { maskSelector: ['.amp-private'] } } } })
    .configs.sessionReplay.sr_privacy_config.maskSelector, ['.amp-private'])
  // Since 8.28 a replay shows today's routine, the schedule and the tour's own game.
  for (const selector of ['.amp-private', '.strip', '.rec > .rh > :not(button[data-routine])', '.caddie-note', '[data-interrupted]', '.xtra',
    '.steplist', '.rtitle', '.lrp', '.reps', '.quick-plan b', '.week-plan span', '.next.hot', '.days', '[data-plead]', '.tipn',
    '.gcbar > div', '[data-g="resume"] + .gnote', '.gnums', '.grow', '.gsc', '.gfive button > span:last-child', '.caddie', '[data-g="caddie"]']) {
    assert.ok(!privacyConfig.blockSelector.includes(selector) && !privacyConfig.maskSelector.includes(selector), selector)
  }
  assert.equal(configResponse({}), null)
})

test('unknown packet and plugins fail closed', () => {
  assert.throws(() => cleanPacket(packet(99, []), layout))
  assert.equal(cleanPacket(packet(1, [[6, { data: sentinel }]]), layout), null)
})

test('public screens are readable with explicit private inputs and stricter remote settings', () => {
  assert.equal(privacyConfig.defaultMaskLevel, 'light')
  assert.ok(!privacyConfig.unmaskSelector && !privacyConfig.maskAttributes)
  for (const item of ['*', 'form', 'input', '#settingsPanel', '#sheet', '[role=status]', 'svg']) {
    assert.ok(!privacyConfig.blockSelector.includes(item) && !privacyConfig.maskSelector.includes(item))
  }
  for (const item of ['input[type="password"]', 'input[type="email"]', 'input[type="tel"]',
    'input[autocomplete^="cc-"]', 'input[autocomplete~="one-time-code" i]', 'input[name*="token" i]',
    'input[id*="code" i]', '#birthYear', '#exerciseQuery', '#planTime', 'textarea', '[contenteditable]']) {
    assert.ok(privacyConfig.maskSelector.includes(item))
  }
  for (const value of [undefined, 'unsupported', 'light', 'medium', 'conservative']) {
    const config = configResponse({ configs: { sessionReplay: {
      sr_privacy_config: { defaultMaskLevel: value, blockSelector: '.hidden' },
    } } }).configs.sessionReplay
    assert.equal(config.sr_privacy_config.defaultMaskLevel, ['medium', 'conservative'].includes(value) ? value : 'light')
    assert.deepEqual(config.sr_privacy_config.blockSelector, ['.hidden'])
  }
})

test('keep slider and toggle changes across batches without text or values on private fields', () => {
  const layout = { selectors: new Set(), css: new Map() }
  const field = (id, type, value) => ({ type: 2, id, tagName: 'input', attributes: { type, value } })
  const snapshot = cleanPacket(packet(2, [[2, { node: {
    id: 1, type: 2, tagName: 'div', childNodes: [
      field(2, 'range', '37'), field(3, 'checkbox', sentinel), field(4, 'radio', sentinel),
      field(5, 'text', sentinel), field(6, 'number', '1989'), field(7, 'email', sentinel),
    ],
  } }]]), layout)
  assert.ok(!snapshot.includes(sentinel) && !snapshot.includes('1989'))
  const change = (id, text) => [3, { source: 5, id, text, isChecked: true, extra: sentinel }]
  const mutations = cleanPacket(packet(2, [
    change(2, '-1.25'), change(3, sentinel), change(4, sentinel), change(5, sentinel),
    change(6, '1989'), change(7, sentinel), change(2, sentinel), change(2, '4242424242424242'),
    [3, { source: 0, removes: [{ id: 4 }], adds: [], texts: [], attributes: [
      { id: 2, attributes: { value: '42' } }, { id: 3, attributes: { type: 'password' } },
    ] }],
    change(3, '123456'), change(4, '44'),
  ]), layout)
  assert.ok(!mutations.includes(sentinel))
  const values = JSON.parse(mutations).events.map(raw => JSON.parse(raw).data)
  assert.deepEqual(values.slice(0, 3).map(x => [x.id, x.text, x.isChecked]), [
    [2, '-1.25', true], [3, '', true], [4, '', true],
  ])
  assert.equal(values[3].attributes[0].attributes.value, '42')
  assert.equal(values.length, 4)
  cleanPacket(packet(2, [[2, { node }]]), layout)
  assert.equal(cleanPacket(packet(2, [change(2, '37')]), layout), null)
})

test('heatmap collection requires an explicit remote grant and keeps timestamp precision', () => {
  const enabled = flag => configResponse({ configs: { sessionReplay: {
    sr_interaction_config: { enabled: flag, batch: true, ugcFilterRules: [sentinel], trackEveryNms: 1 },
    sr_logging_config: { enabled: true }, sr_semantic_config: { enabled: true },
  } } }).configs.sessionReplay
  for (const flag of [false, 'true', 1, undefined]) assert.equal(enabled(flag).sr_interaction_config, undefined)
  assert.deepEqual(enabled(true).sr_interaction_config, { enabled: true, batch: false })
  assert.equal(enabled(true).sr_logging_config, undefined)
  assert.equal(enabled(true).sr_semantic_config, undefined)
})

test('replay markers contain only fixed reporting URLs and safe display dimensions', () => {
  const home = 'https://crazydann.github.io/baro-align/'
  assert.equal(pageFor('home'), home)
  for (const view of 'exercises tour closet round routine exercise_demo workout_controls trial trial_result'.split(' ')) {
    assert.equal(pageFor(view), home + view)
    assert.equal(pageFor(view + '?id=' + sentinel), 'about:blank')
  }
  for (const id of [null, '#home', 'account', 'creator', 'workout', 'stats', 'settings', '__proto__', sentinel])
    assert.equal(pageFor(id), 'about:blank')
  const marker = url => [6, { plugin: urlPlugin, payload: { type: 'url-change-event', href: url,
    title: sentinel, viewportWidth: 390, viewportHeight: 844, id: sentinel } }]
  const raw = packet(1, [[4, { href: home, width: 390, height: 844, title: sentinel }],
    marker(home), marker(home + '?code=' + sentinel), marker(href), marker(home + '#home'),
    [6, { plugin: 'amplitude/other', payload: { href: home } }]])
  const clean = cleanPacket(raw, { heatmaps: true })
  assert.ok(!clean.includes(sentinel) && !clean.includes('example.invalid'))
  const values = JSON.parse(clean).events.map(e => JSON.parse(e).data)
  assert.deepEqual(values[0], { href: home, width: 390, height: 844 })
  assert.deepEqual(values.slice(1).map(e => e.payload.href), [home, 'about:blank', 'about:blank', 'about:blank'])
  assert.equal(JSON.parse(cleanPacket(raw, {})).events.length, 1)
})

test('click and scroll packets reject unreviewed fields, arbitrary selectors and private pages', () => {
  const surface = { selectors: new Set(['.button', '#start']) }
  const base = { type: 'click', pageUrl: pageFor('home'), viewportWidth: 390, viewportHeight: 844,
    timestamp: 1700000000123, count: 1, x: 34, y: 321, selector: '#start > .button:nth-child(2) svg' }
  const send = (fields, scroll) => cleanInteraction(JSON.stringify({ version: 1, events: [
    { ...base, ...fields, title: sentinel, extra: href },
  ] }), surface, scroll)
  assert.deepEqual(JSON.parse(send({})).events, [base])
  for (const selector of ['#' + sentinel, '.' + sentinel, '[href="' + href + '"]', 'a:hover', 'input', 'button#id', 'button:nth-child(4242424242424242)']) {
    assert.equal(JSON.parse(send({ selector })).events[0].selector, undefined)
  }
  for (const fields of [{ pageUrl: href }, { pageUrl: 'about:blank' }, { pageUrl: base.pageUrl + '#x' },
    { type: 'network' }, { count: 2 }, { x: -1 }, { y: sentinel }, { viewportHeight: null }, { timestamp: href }])
    assert.equal(send(fields), null)
  const swipe = { type: 'scroll', maxScrollX: 0, maxScrollY: 100, maxScrollWidth: 390, maxScrollHeight: 944 }
  assert.equal(send(swipe), null)
  assert.equal(send({}, true), null)
  assert.equal(send({ ...swipe, maxScrollY: sentinel }, true), null)
  const scroll = JSON.parse(send(swipe, true)).events[0]
  assert.equal(scroll.maxScrollY, 100)
  assert.ok(!('selector' in scroll || 'x' in scroll || 'title' in scroll || 'extra' in scroll))
  assert.equal(cleanInteraction(JSON.stringify({ version: 99, events: [base] }), surface), null)
})

test('a held notice recording is kept only under the policy it recorded with', () => {
  // The project's current settings: full capture, heatmaps, local masking.
  const project = { configs: { sessionReplay: {
    sr_interaction_config: { batch: false, enabled: true },
    sr_privacy_config: { maskAttributes: [], maskSelector: [], blockSelector: [], unmaskSelector: [],
      defaultMaskLevel: 'light', urlMaskLevels: [] },
    sr_sampling_config: { sample_rate: 1, capture_enabled: true },
  } } }
  // What the recorder receives: undefined settings do not survive the JSON response.
  assert.deepEqual(JSON.parse(JSON.stringify(configResponse(heldPolicy()))), heldPolicy())
  assert.ok(sameAsHeld(configResponse(project)) && sameAsHeld(heldPolicy()))
  const change = (key, value) => {
    const copy = structuredClone(project)
    Object.assign(copy.configs.sessionReplay[key], value)
    return sameAsHeld(configResponse(copy))
  }
  for (const [key, value] of [
    ['sr_sampling_config', { capture_enabled: false }], ['sr_sampling_config', { sample_rate: 0.5 }],
    ['sr_sampling_config', { min_session_duration_ms: 5000 }], ['sr_sampling_config', { capture_enabled_mobile: true }],
    ['sr_interaction_config', { enabled: false }], ['sr_privacy_config', { defaultMaskLevel: 'medium' }],
    ['sr_privacy_config', { blockSelector: ['.remote-block'] }], ['sr_privacy_config', { maskSelector: ['.remote-mask'] }],
    ['sr_privacy_config', { maskAttributes: ['title'] }],
  ]) assert.equal(change(key, value), false, JSON.stringify(value))
  const targeted = structuredClone(project)
  targeted.configs.sessionReplay.sr_targeting_config = { key: 'sr_targeting_config', variants: {} }
  assert.equal(sameAsHeld(configResponse(targeted)), false)
  for (const value of [null, undefined, {}, { configs: {} }]) assert.equal(sameAsHeld(value && configResponse(value)), false)
  // Local masking still applies to a held recording.
  assert.equal(heldPolicy().configs.sessionReplay.sr_privacy_config.defaultMaskLevel, privacyConfig.defaultMaskLevel)
})

test('Element Text is read only where a replay under the project settings shows text', () => {
  const settings = sr_privacy_config => configResponse({ configs: { sessionReplay: { sr_privacy_config } } })
    .configs.sessionReplay.sr_privacy_config
  // closest() matches the listed selectors and, like a browser, throws on one it cannot read.
  const element = (...applies) => ({
    closest(selectors) {
      const list = selectors.split(',')
      if (list.some(selector => selector.includes('[['))) throw new SyntaxError('unreadable selector')
      return list.some(selector => applies.includes(selector)) ? {} : null
    },
  })
  const plain = element()
  for (const project of [undefined, settings({}), settings({ defaultMaskLevel: 'light' }), settings({ defaultMaskLevel: 'medium' })])
    assert.equal(textHidden(plain, project), false)
  assert.equal(textHidden(plain, settings({ defaultMaskLevel: 'conservative' })), true)
  for (const local of ['[data-amp-block]', '.amp-mask', 'input', 'textarea', '[contenteditable]', '[data-private]',
    'input[type="password"]'])
    assert.equal(textHidden(element(local), settings({})), true, local)
  assert.equal(textHidden(element('.remote-mask'), undefined), false)
  assert.equal(textHidden(element('.remote-mask'), settings({ maskSelector: ['.remote-mask'] })), true)
  assert.equal(textHidden(element('.remote-block'), settings({ blockSelector: '.remote-block' })), true)
  assert.equal(textHidden(element('.public'), settings({ maskSelector: ['.remote-mask'], blockSelector: ['.remote-block'] })), false)
  // An unreadable project selector hides the text rather than reveal it.
  assert.equal(textHidden(plain, settings({ maskSelector: ['a[[b'] })), true)
  assert.equal(textHidden(null, settings({})), true)
})

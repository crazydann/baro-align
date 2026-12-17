import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanPacket, configResponse, privacyConfig } from './privacy.js'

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
      maskSelector: ['.amp-private', '.more', '.extra'], maskAttributes: ['data-local'],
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
  for (const selector of ['.amp-private', '[data-private]', '#accountPanel', '#baroForm', '#play:not(.play)', '#play > .res', '#play .fold > :not(.ctrl)', '.lvrow', '[data-interrupted]', '.xtra', '#view[data-r=stats]', '.home-records', '.check-msg', 'video', 'canvas']) {
    assert.ok(privacyConfig.blockSelector.includes(selector))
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

import { safeUrl, urlPlugin } from './heatmaps.js'

// Readable controls on public screens. Free-form input, credentials and
// personal records stay private independently of the project masking level.
export const privacyConfig = {
  defaultMaskLevel: 'light',
  maskSelector: [
    'input[type="password"]', 'input[type="hidden"]', 'input[type="email"]', 'input[type="tel"]',
    'input[autocomplete^="cc-"]', 'input[autocomplete*="cc-" i]',
    'input[autocomplete~="one-time-code" i]', 'input[autocomplete~="current-password" i]',
    'input[autocomplete~="new-password" i]', 'input[autocomplete~="username" i]',
    'input[autocomplete~="email" i]', 'input[autocomplete~="tel" i]',
    'input[name*="code" i]', 'input[id*="code" i]', 'input[name*="token" i]', 'input[id*="token" i]',
    'input[name*="otp" i]', 'input[id*="otp" i]', 'input[name*="password" i]', 'input[id*="password" i]',
    'input[type="time"]', 'input[type="file"]', 'textarea', '[contenteditable]',
    '#birthYear', '#planTime', '#exerciseQuery',
  ],
  blockSelector: [
    // The participation notice holds only fixed copy and the choices on it.
    '.amp-private:not(#consent-center)', '[data-private]', '#accountPanel', '#baroForm', '#accountDetail', '#accountOpen',
    'iframe', 'canvas', 'video', 'audio', 'object', 'embed', 'script', 'style', 'head title',
    // Only the known workout toolbar and playback buttons are public.
    // New panels, camera, timer, cues, ratings and all results stay blocked.
    '#play:not(.play)', '#play > :not(.in)', '#play > .res',
    '#play > .in > :not(.pbar, #pMain)', '#play .pbar > :not(#quit, #voiceBtn)',
    '#play #pMain > :not(.fold)', '#play .fold > :not(.ctrl)',
    '#play .ctrl > :not(#pause, #skip, #next)',
    '.cam', '.cgrow', '.check-msg', '#live', '#warn', '#voxSel', '#voxD', '#bkD',
    // Body checks and their scores, growth and workout records, and the
    // routine reasons that quote them stay blocked. Today's routine, the
    // schedule and the tour's own game state are readable since 8.28.
    '[data-gender]', '[data-pmin]', '.q .opts',
    '#view[data-r=stats]', '#view > .growth-title ~ *', '.home-records', '.check-growth',
    '.bm', '.lvrow', '.why',
    '.gcard.me', '.gcw', '.gdays', '.gwk', '.gvs', '.grank', '.gcres .gnote',
    '[data-g="gender"]', '[data-g="pick"]',
  ],
}

// Collect only the public same-origin CSS loaded by each app. Keep selectors
// useful in the replay without sending arbitrary class names or DOM IDs.
export function layouts() {
  const css = new Map(), selectors = new Set()
  const root = new URL('./', location.href).href
  for (const sheet of document.styleSheets) {
    if (!sheet.href?.startsWith(root) ||
        !/^(?:style|golf|vendor\/account\/account|assets\/[a-z-]+)\.css$/.test(sheet.href.slice(root.length))) continue
    try {
      const rules = [...sheet.cssRules].map(r => r.cssText).join('\n')
        .replace(/url\([^)]*\)/gi, 'none')
      for (const match of rules.matchAll(/[.#][a-zA-Z_][\w-]*/g)) selectors.add(match[0])
      css.set(sheet.href, rules)
    } catch { /* Inaccessible stylesheets are omitted. */ }
  }
  return { css, selectors }
}

function attributes(attrs, layout, tag, control) {
  const safe = {}
  if (tag === 'link' && layout.css.has(attrs.href)) return { _cssText: layout.css.get(attrs.href) }
  if (typeof attrs.class === 'string') {
    safe.class = attrs.class.split(/\s+/).filter(c => layout.selectors.has('.' + c)).join(' ')
  } else if (attrs.class === null) safe.class = null
  if (layout.selectors.has('#' + attrs.id)) safe.id = attrs.id
  for (const key of ['hidden', 'open', 'disabled', 'inert', 'checked', 'selected']) {
    if (Object.hasOwn(attrs, key)) safe[key] = attrs[key] === null ? null : ''
  }
  for (const key of ['aria-checked', 'aria-busy', 'aria-expanded', 'aria-selected', 'aria-pressed']) {
    if (['true', 'false', 'mixed', null].includes(attrs[key])) safe[key] = attrs[key]
  }
  if (['date', 'step', 'page', null].includes(attrs['aria-current'])) safe['aria-current'] = attrs['aria-current']
  // rrweb needs the mode as well as [open] to restore the top layer.
  if (['modal', 'non-modal'].includes(attrs.rr_open_mode)) safe.rr_open_mode = attrs.rr_open_mode
  for (const key of ['rr_width', 'rr_height']) {
    if (/^\d+(?:\.\d+)?px$/.test(attrs[key])) safe[key] = attrs[key]
  }
  if (control) {
    if (tag === 'input') safe.type = control
    if (control === 'range') {
      for (const key of ['value', 'min', 'max', 'step']) {
        if (numeric(attrs[key])) safe[key] = attrs[key]
      }
    }
  }
  return safe
}

const numeric = value => typeof value === 'string' && /^-?\d{1,6}(?:\.\d{1,5})?$/.test(value)
// rrweb has already applied the mask and block selectors. Also redact
// addresses, contact details and long opaque values in otherwise public text.
const privateText = /(?:Bearer\s+|https?:\/\/|www\.|[?#][\w-]+=|\b(?:token|code|otp|uid|id|password)\s*[:=]\s*)\S+|[^\s@]+@[^\s@]+|(?:\+?\d[-. ()]*){9,}|[A-Za-z0-9_-]{24,}/gi
const publicText = text => typeof text === 'string' ? text.replace(privateText, '***') : ''

function node(n, layout) {
  if (n.attributes) {
    const type = n.attributes.type
    layout.controls.delete(n.id)
    if (n.tagName === 'input' && Number.isInteger(n.id) && !n.attributes.autocomplete &&
        ['range', 'checkbox', 'radio'].includes(type)) {
      layout.controls.set(n.id, type)
    }
    n.attributes = attributes(n.attributes, layout, n.tagName, layout.controls.get(n.id))
  }
  if ('textContent' in n) n.textContent = n.type === 3 ? publicText(n.textContent) : ''
  for (const child of n.childNodes || []) node(child, layout)
}

// Format pinned to the rrweb event types in the lockfile. Keep only numeric
// slider values and on/off state across batches. Never retain raw input.
export function cleanPacket(body, layout, packet) {
  const { version, events } = JSON.parse(body)
  if (![1, 2].includes(version)) throw Error('replay protocol')
  const cleaned = []
  const controls = layout.controls ??= new Map()
  for (const raw of events) {
    const { type, timestamp, data } = JSON.parse(raw)
    if (type === 4) {
      const { width, height } = data
      if (!Number.isFinite(width) || !Number.isFinite(height)) continue
      cleaned.push(JSON.stringify({ type, timestamp, data: { width, height, href: layout.heatmaps ? safeUrl(data.href) : 'about:blank' } }))
      continue
    } else if (type === 6 && layout.heatmaps && data.plugin === urlPlugin && data.payload?.type === 'url-change-event') {
      const { href, viewportWidth, viewportHeight } = data.payload
      if (!Number.isFinite(viewportWidth) || !Number.isFinite(viewportHeight)) continue
      const payload = { type: 'url-change-event', href: safeUrl(href), title: '', viewportWidth, viewportHeight }
      cleaned.push(JSON.stringify({ type, timestamp, data: { plugin: urlPlugin, payload } }))
      continue
    } else if (type === 2) {
      controls.clear()
      node(data.node, layout)
      if (packet) packet.snapshot = true
    } else if (type === 3 && data.source === 0) {
      for (const remove of data.removes || []) controls.delete(remove.id)
      for (const add of data.adds) node(add.node, layout)
      for (const attr of data.attributes) {
        if (['type', 'name', 'autocomplete'].some(key => key in attr.attributes)) controls.delete(attr.id)
        attr.attributes = attributes(attr.attributes, layout, undefined, controls.get(attr.id))
      }
      for (const text of data.texts) text.value = publicText(text.value)
    } else if (type === 3 && data.source === 5) {
      const control = controls.get(data.id)
      if (!control || (control === 'range' && !numeric(data.text))) continue
      const input = { source: 5, id: data.id, text: control === 'range' ? data.text : '', isChecked: !!data.isChecked }
      cleaned.push(JSON.stringify({ type, timestamp, data: input }))
      continue
    } else if (type !== 0 && type !== 1 &&
               !(type === 3 && [1, 2, 3, 4, 6, 12].includes(data.source))) continue
    cleaned.push(JSON.stringify({ type, timestamp, data }))
  }
  return cleaned.length ? JSON.stringify({ version, events: cleaned }) : null
}

// Retain stricter project controls. The SDK merges local and remote selectors
// by exact key, so a remote mask must never replace a local block.
export function configResponse(response) {
  const config = response?.configs?.sessionReplay
  if (!config || typeof config !== 'object') return null
  const { sr_sampling_config, sr_targeting_config, sr_privacy_config: remote } = config
  const strings = value => [value].flat().filter(v => typeof v === 'string' && v)
  const defaultMaskLevel = ['medium', 'conservative'].includes(remote?.defaultMaskLevel)
    ? remote.defaultMaskLevel : privacyConfig.defaultMaskLevel
  const blockSelector = strings(remote?.blockSelector)
  const blocked = new Set([...privacyConfig.blockSelector, ...blockSelector])
  return { configs: { sessionReplay: {
    sr_sampling_config, sr_targeting_config,
    // Hourly batching merges identical coordinates across different SPA screens.
    ...(config.sr_interaction_config?.enabled === true && sr_sampling_config?.capture_enabled !== false
      ? { sr_interaction_config: { enabled: true, batch: false } } : {}),
    sr_privacy_config: {
      defaultMaskLevel, blockSelector,
      maskSelector: strings(remote?.maskSelector).filter(selector => !blocked.has(selector)),
      maskAttributes: strings(remote?.maskAttributes),
    },
  } } }
}

// The block and mask rules the recorder applies to text, the project's own
// (as configResponse() keeps them) included. The analytics sender reads a
// tapped control's copy only where a replay would show it. A conservative
// project masks all text, and a selector the browser cannot read hides it too.
const hiddenText = ['.amp-block', '[data-amp-block]', '.amp-mask', '[data-amp-mask]',
  'input', 'textarea', 'select', '[contenteditable]',
  ...privacyConfig.blockSelector, ...privacyConfig.maskSelector].join(',')
export function textHidden(el, project) {
  try {
    if (typeof el?.closest !== 'function' || project?.defaultMaskLevel === 'conservative' ||
        el.closest(hiddenText)) return true
    const extra = [...project?.blockSelector || [], ...project?.maskSelector || []]
    return extra.length > 0 && !!el.closest(extra.join(','))
  } catch { return true }
}

// A held notice recording makes no request before participation, not even
// for the project's replay policy. It records under this local policy, the
// one configResponse() returns for the project's current settings.
export function heldPolicy() {
  return { configs: { sessionReplay: {
    sr_sampling_config: { capture_enabled: true, sample_rate: 1 },
    sr_interaction_config: { enabled: true, batch: false },
    sr_privacy_config: { defaultMaskLevel: privacyConfig.defaultMaskLevel, blockSelector: [], maskSelector: [], maskAttributes: [] },
  } } }
}
// Any other sampling, targeting, heatmap or masking setting would have
// recorded differently, so the held packets are dropped and a new recording starts.
export function sameAsHeld(safe) {
  const config = safe?.configs?.sessionReplay
  const sampling = config?.sr_sampling_config
  const privacy = config?.sr_privacy_config
  return !!sampling && Object.keys(sampling).every(key => ['capture_enabled', 'sample_rate', 'min_session_duration_ms'].includes(key)) &&
    sampling.capture_enabled !== false && (sampling.sample_rate ?? 1) === 1 && !(sampling.min_session_duration_ms ?? 0) &&
    !Object.keys(config.sr_targeting_config || {}).length && config.sr_interaction_config?.enabled === true &&
    privacy?.defaultMaskLevel === privacyConfig.defaultMaskLevel &&
    !privacy.blockSelector.length && !privacy.maskSelector.length && !privacy.maskAttributes.length
}

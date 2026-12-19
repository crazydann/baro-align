'use strict'

// Count a logical control once per placement and screen visit. Repeated
// exercise tiles, feedback choices and schedule rows deliberately share IDs.
const BaroViews = (() => {
  const sections = new Map([
    ['.home-plan .today > h2', 'today'],
    ['.home-plan .strip', 'routine_preview'],
    ['.home-plan .workout-prefs', 'workout_options'],
    ['.home-records .week', 'weekly_overview'],
    ['#view .library-title', 'exercise_library'],
    ['#view .exercise-filter', 'library_filters'],
  ])
  const controls = 'button,a,summary,input,select,[role=button]'
  const candidates = [controls, ...sections.keys()].join(',')
  const blocked = '.amp-private,form,[data-private],[inert],[hidden],#accountPanel,#consent-center,#participation-recovery'
  const placements = {
    surface: ['home_primary', 'home_other', 'navigation', 'dialog', 'screen'],
    control_state: ['enabled', 'disabled'],
  }
  function describe(el, product) {
    if (!el || el.closest(blocked)) return
    const action_id = product.action(el)
    if (!product.actions.has(action_id)) return
    const surface = el.matches('#view[data-r=home] [data-start]') ? 'home_primary' :
      el.closest('#sheet,.gdlg') ? 'dialog' : el.closest('nav') ? 'navigation' :
      el.closest('#view[data-r=home]') ? 'home_other' : 'screen'
    return { action_id, surface,
      control_state: el.matches(':disabled,[aria-disabled=true]') ? 'disabled' : 'enabled' }
  }

  function observe(env, product, allowed, report, content) {
    const doc = env.document
    if (!env.IntersectionObserver || !doc?.elementFromPoint) return
    const tracked = new Map()
    const seen = new Set()
    let scope, view
    // The app keeps background pages mounted while a sheet, workout or tour
    // is open. Only look within the topmost interactive surface.
    const currentScope = () => doc.querySelector('dialog[open]') ||
      doc.querySelector('#sheet:not([hidden])') || doc.querySelector('#play:not([hidden])') ||
      doc.querySelector('#golf:not([hidden]) .gdlg') || doc.querySelector('#golf:not([hidden])') || doc
    function active() {
      return !doc.hidden && allowed() && product.screen(doc) === view && currentScope() === scope
    }
    function expose(info) {
      const key = JSON.stringify(info)
      if (seen.has(key)) return
      seen.add(key)
      if (info.section_id) content(info)
      else report(info)
    }
    function visible(el, rect) {
      const css = env.getComputedStyle(el)
      // A tab's cards enter with staggered opacity. IntersectionObserver
      // does not notify when a transparent card becomes opaque in place.
      const card = el.closest('#view.enter > *,#sheet,#play')
      if (card && env.getComputedStyle(card).opacity === '0') {
        const transition = card.getAnimations?.().find(a => a.playState === 'running')
        if (transition) transition.finished.then(recheck, recheck)
        return false
      }
      if (css.visibility !== 'visible' || css.opacity === '0') return false
      const hit = doc.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
      return !!hit && (el.contains(hit) || (el.disabled && hit.contains(el)))
      function recheck() {
        if (!tracked.has(el) || !el.isConnected || !active()) return
        observer.unobserve(el)
        observer.observe(el)
      }
    }
    const observer = new env.IntersectionObserver(entries => {
      if (!active()) return
      for (const e of entries) {
        const el = e.target
        if (!tracked.has(el) || !el.isConnected || !e.isIntersecting || e.intersectionRatio < .5 ||
            !e.intersectionRect.width || !e.intersectionRect.height || !visible(el, e.intersectionRect)) continue
        if (el.matches(controls)) {
          const info = describe(el, product)
          if (info) expose(info)
        } else if (!el.closest(blocked)) {
          for (const [selector, section_id] of sections) if (el.matches(selector)) expose({ section_id })
        }
      }
    }, { threshold: [.5] })
    function stop() {
      observer.disconnect()
      tracked.clear()
      seen.clear()
      view = scope = null
    }
    function sync(id) {
      const root = currentScope()
      if (id !== view || root !== scope) stop()
      if (id === 'account' || (root !== doc && root.matches(blocked))) return
      view = id
      scope = root
      for (const el of tracked.keys()) {
        if (el.isConnected && root.contains(el) && !el.closest(blocked)) continue
        tracked.delete(el)
        observer.unobserve(el)
      }
      for (const el of root.querySelectorAll(candidates)) {
        const state = el.matches(':disabled,[aria-disabled=true]')
        if (tracked.get(el) === state || el.closest(blocked)) continue
        if (tracked.has(el)) observer.unobserve(el)
        tracked.set(el, state)
        observer.observe(el)
      }
    }
    function tap(el, info, id) {
      if (doc.hidden || !allowed() || !el.isConnected) return
      if (view !== id || currentScope() !== scope) sync(id)
      if (active() && scope.contains(el)) expose(info)
    }
    return { sync, tap, stop }
  }
  return { observe, describe, placements, sections: [...sections.values()] }
})()
if (typeof module !== 'undefined') module.exports = BaroViews

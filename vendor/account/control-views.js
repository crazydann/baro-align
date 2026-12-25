'use strict'

// Only public interface regions. Never inspect the contents of account forms,
// exercise records, camera frames, profile fields or the participation dialog.
const BaroViews = (() => {
  const sections = new Map([
    ['.home-plan .today > h2', 'today'],
    ['.home-plan .strip', 'routine_preview'],
    ['.home-plan .workout-prefs', 'workout_options'],
    ['.home-records .week', 'weekly_overview'],
    ['#view .library-title', 'exercise_library'],
    ['#view .exercise-filter', 'library_filters'],
    ['#warn', 'app_notice'],
    ['.home-plan .rh', 'routine_summary'],
    ['.home-plan .tipn', 'routine_tip'],
    ['.home-plan .strip > div', 'preview_tile'],
    ['[data-interrupted]', 'resume_prompt'],
    ['#exerciseTiles .exercise-tile', 'library_tile'],
    ['#exerciseTiles .empty-library', 'library_empty'],
    ['#sheetBody .rtitle', 'routine_details'],
    ['#sheetBody .steplist > li', 'routine_step'],
    ['#sheetBody .why', 'routine_reasons'],
    ['#sheetBody .lrn .pv', 'exercise_demo'],
    ['#sheetBody .learn-tools', 'demo_options'],
    ['#sheetBody .lcues', 'demo_instructions'],
    ['#sheetBody .trial-stage', 'trial_demo'],
    ['#sheetBody .trial-clock', 'trial_timer'],
    ['#sheetBody .trial-plan', 'trial_plan'],
    ['#sheetBody .check-title', 'camera_check'],
    ['#sheetBody .days', 'schedule'],
    ['#sheetBody fieldset:first-of-type legend', 'weekly_check'],
    ['#growthGraph > h2', 'progress_chart'],
    ['#monthlyReport > h2', 'monthly_report'],
    ['#muscleMap .muscle-head', 'progress_map'],
    ['#trainingCalendar > h2', 'training_calendar'],
    ['#settingsTitle', 'settings_header'],
    ['.preferences [data-st="prefs"] > summary', 'profile_options'],
    ['.preferences [data-st="sound"] > summary', 'audio_options'],
    ['.preferences [data-st="mng"] > summary', 'backup_options'],
    ['#play .phead', 'workout_header'],
    ['#play #pTimer', 'workout_timer'],
    ['#play #pCues', 'workout_instructions'],
    ['#play .rest-guide', 'rest_guide'],
    ['#play #pRate h2', 'workout_feedback'],
    ['#play .result-hero', 'workout_summary'],
    ['#play .resd > summary', 'result_details'],
    ['#golf .gdlg .gdl', 'tour_dialog'],
    ['#golf .gpk', 'golfer_selection'],
    ['#golf .gfitting', 'outfit_preview'],
    ['#golf .glooks', 'outfit_choices'],
    ['#golf .gme', 'tour_profile'],
    ['#golf .gcover', 'tour_course'],
    ['#golf .gcomp .gch', 'tour_competition'],
    ['#golf .gfive .gch', 'tour_challenge'],
    ['#golf .gshop .ggear', 'club_offer'],
    ['#golf #gIntro', 'hole_intro'],
    ['#golf #gMap', 'course_map'],
    ['#golf .gstage', 'swing_preview'],
    ['#golf .gauge', 'swing_gauge'],
    ['#golf .gtoast', 'shot_notice'],
    ['#golf .gholeres .ghd', 'hole_result'],
    ['#golf .gfin .ghd', 'tour_result'],
    ['#golf .gcres .ghd', 'competition_result'],
    ['#golf .gsc', 'scorecard'],
    ['#golf .caddie', 'caddie'],
  ])
  // These two controls are a label over a hidden file input and an
  // interactive drawing. Use the displayed target, never the file or value.
  const extra = 'label[for="backupIn"],#muscleMap [data-body-region]'
  const controls = 'button,a,summary,input,select,[role=button],.gstage[data-g],#gIntro[data-g],' + extra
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
      control_state: el.matches(':disabled,[aria-disabled=true]') || el.control?.disabled ? 'disabled' : 'enabled' }
  }

  function target(event) {
    return event.type === 'click' && !event.target?.closest?.('input') && event.target?.closest?.(extra)
  }
  // A swing is accepted on pointerdown. Ignore its companion click even
  // if a new result view has replaced the button. Keyboard clicks have no
  // preceding pointer event, and do not use the physical click counter.
  function ignoreClick(event) {
    return event.type === 'click' && event.detail > 0 && event.target?.closest?.('#golf') &&
      typeof Golf !== 'undefined' && Golf.swingClickPending?.()
  }
  // The same sheet can page through multiple demos. Each new heading node
  // denotes a page turn. Its identity is local and no contents are inspected.
  function panel(doc) {
    const sheet = doc.querySelector('#sheet:not([hidden])')
    if (sheet && !sheet.querySelector('#accountPanel')) {
      return sheet.querySelector('.lpos') ||
        ['.rtitle', '.lrn', '.check-title', '.days', '#saveCheck'].find(s => sheet.querySelector(s))
    }
    const overlay = doc.querySelector('#play:not([hidden]),#golf:not([hidden])')
    if (overlay) return ['.result-hero', '#pRate:not([hidden])', '.gdlg', '.gpick', '.ghome',
      '.gcloset', '.play-g', '.gholeres', '.gfin', '.gcres'].find(s => overlay.querySelector(s))
  }

  function observe(env, product, allowed, report, content) {
    const doc = env.document
    if (!env.IntersectionObserver || !doc?.elementFromPoint) return
    const tracked = new Map()
    const seen = new Set()
    const resultsSeen = new Set()
    let scope, view, page, results
    // The app keeps background pages mounted while a sheet, workout or tour
    // is open. Only look within the topmost interactive surface.
    const currentScope = () => doc.querySelector('dialog[open]') ||
      doc.querySelector('#sheet:not([hidden])') || doc.querySelector('#play:not([hidden])') ||
      doc.querySelector('#golf:not([hidden]) .gdlg') || doc.querySelector('#golf:not([hidden])') || doc
    function active() {
      return !doc.hidden && allowed() && product.screen(doc) === view && currentScope() === scope &&
        panel(doc) === page
    }
    function expose(el, info) {
      const item = tracked.get(el)
      if (!item) return
      const bucket = item.row ? resultsSeen : seen
      const key = JSON.stringify(info) + '/' + (info.section_id ? item.card : item.control)
      if (bucket.has(key)) return
      bucket.add(key)
      if (info.section_id) content(info)
      else report(info)
    }
    function visible(el, rect) {
      // A tab's cards enter with staggered opacity. IntersectionObserver
      // does not notify when a transparent ancestor becomes opaque in place.
      if (!el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true })) {
        for (let node = el; node; node = node.parentElement) {
          const css = env.getComputedStyle(node)
          if (css.visibility !== 'visible') return false
          if (css.opacity === '0') {
            const transition = node.getAnimations?.().find(a => a.playState === 'running')
            if (transition?.animationName === 'gtoast') env.requestAnimationFrame(recheck)
            else if (transition) transition.finished.then(recheck, recheck)
            return false
          }
        }
      }
      const hit = doc.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
      // Each SVG group consists of two mirrored shapes. Their shared
      // bounding box has its midpoint in the gap between the paths.
      if (el.matches('#muscleMap [data-body-region]')) return hit?.closest('svg') === el.ownerSVGElement
      // The transient shot notice lets taps through to the map beneath it.
      if (el.matches('.gtoast')) return !!hit?.closest('#gMap') && !hit.closest('#gIntro')
      if (el.id === 'gMap' && hit?.closest('#gIntro')) return false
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
        if (!tracked.has(el) || !el.isConnected || !scope.contains(el) || el.closest(blocked) ||
            !e.isIntersecting || e.intersectionRatio < .5 ||
            !e.intersectionRect.width || !e.intersectionRect.height || !visible(el, e.intersectionRect)) continue
        if (el.matches(controls)) {
          const info = describe(el, product)
          if (info) expose(el, info)
        }
        for (const [selector, section_id] of sections) if (el.matches(selector)) expose(el, { section_id })
      }
    }, { threshold: [.5] })
    function stop() {
      observer.disconnect()
      tracked.clear()
      seen.clear()
      resultsSeen.clear()
      view = scope = page = results = null
    }
    function sync(id, refresh = false) {
      const root = currentScope()
      const next = panel(doc)
      if (id !== view || root !== scope || page !== next) stop()
      if (id === 'account' || id.startsWith('email_') || (root !== doc && root.matches(blocked))) return
      view = id
      scope = root
      page = next
      const grid = root.querySelector('#exerciseTiles,#libBody')
      if (grid && !grid.searchPending && results !== grid.resultsPage) {
        results = grid.resultsPage
        resultsSeen.clear()
      }
      for (const el of tracked.keys()) {
        if (el.isConnected && root.contains(el) && !el.closest(blocked)) continue
        tracked.delete(el)
        observer.unobserve(el)
      }
      // Count positions independently for each approved action, including
      // repeated buttons outside standard lists. Disabled siblings retain
      // their position. The position never leaves the observer.
      const counts = new Map()
      function slot(key) {
        const index = counts.get(key) || 0
        counts.set(key, index + 1)
        return index
      }
      for (const el of root.querySelectorAll(candidates)) {
        if (el.closest(blocked)) continue
        const row = !!grid?.contains(el)
        if (row && grid.searchPending) continue
        const info = el.matches(controls) && describe(el, product)
        const control = info ? slot(info.surface + '/' + info.action_id) : 0
        const card = el.matches('.exercise-tile,.strip > div,.steplist > li,.ggear') ?
          slot(el.parentElement) : 0
        const state = [info?.control_state, el.dataset.g, control, card,
          el.id === 'gMap' && !!el.querySelector('#gIntro')].join('/')
        if (!refresh && tracked.get(el)?.state === state) continue
        if (tracked.has(el)) observer.unobserve(el)
        tracked.set(el, { state, row, control, card })
        observer.observe(el)
      }
    }
    function tap(el, info, id) {
      if (doc.hidden || !allowed() || !el.isConnected) return
      if (view !== id || currentScope() !== scope || panel(doc) !== page || !tracked.has(el)) sync(id)
      if (active() && scope.contains(el)) expose(el, info)
    }
    return { sync, tap, stop }
  }
  return { observe, describe, target, ignoreClick, panel, placements, sections: [...sections.values()] }
})()
if (typeof module !== 'undefined') module.exports = BaroViews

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
  const controls = 'button,a,summary,input,select,[role=button],.gstage[data-g],#gIntro[data-g]'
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

  // Positions disambiguate controls and cards within these public lists only.
  // Never include a position, item identifier or label in the event.
  function slot(el) {
    let item = el.closest('.exercise-tile,.strip > div,.steplist > li,.ggear,.glooks > button,.gclubs > button,.gparts > button,.gcourses > button,.gpk > button,.seg > button,.exercise-filter > button,.days > button,.rgrid > button')
    let index = 0
    while (item?.previousElementSibling) { item = item.previousElementSibling; index++ }
    return index
  }

  function observe(env, product, allowed, report, content) {
    const doc = env.document
    if (!env.IntersectionObserver || !doc?.elementFromPoint) return
    const tracked = new Map()
    const seen = new Set()
    let scope, view, panel
    // The app keeps background pages mounted while a sheet, workout or tour
    // is open. Only look within the topmost interactive surface.
    const currentScope = () => doc.querySelector('dialog[open]') ||
      doc.querySelector('#sheet:not([hidden])') || doc.querySelector('#play:not([hidden])') ||
      doc.querySelector('#golf:not([hidden]) .gdlg') || doc.querySelector('#golf:not([hidden])') || doc
    // An exercise can replace a routine inside the same persistent sheet.
    // Use a fixed kind, not node identity, so incidental redraws are ignored.
    function currentPanel(root) {
      if (root === doc) return
      return ['.rtitle', '.lrn', '.check-title', '.days', '#saveCheck', '.result-hero', '#pRate:not([hidden])',
        '.gpick', '.ghome', '.gcloset', '.play-g', '.gholeres', '.gfin', '.gcres'].find(s => root.querySelector(s))
    }
    function active() {
      return !doc.hidden && allowed() && product.screen(doc) === view && currentScope() === scope &&
        currentPanel(scope) === panel
    }
    function expose(el, info) {
      const key = JSON.stringify(info) + slot(el)
      if (seen.has(key)) return
      seen.add(key)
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
      view = scope = panel = null
    }
    function sync(id, refresh = false) {
      const root = currentScope()
      const next = currentPanel(root)
      if (id !== view || root !== scope || panel !== next) stop()
      if (id === 'account' || id.startsWith('email_') || (root !== doc && root.matches(blocked))) return
      view = id
      scope = root
      panel = next
      for (const el of tracked.keys()) {
        if (el.isConnected && root.contains(el) && !el.closest(blocked)) continue
        tracked.delete(el)
        observer.unobserve(el)
      }
      for (const el of root.querySelectorAll(candidates)) {
        if (el.closest(blocked)) continue
        const state = [el.matches(':disabled,[aria-disabled=true]'), el.dataset.g,
          el.id === 'gMap' && !!el.querySelector('#gIntro'), slot(el)].join('/')
        if (!refresh && tracked.get(el) === state) continue
        if (tracked.has(el)) observer.unobserve(el)
        tracked.set(el, state)
        observer.observe(el)
      }
    }
    function tap(el, info, id) {
      if (doc.hidden || !allowed() || !el.isConnected) return
      if (view !== id || currentScope() !== scope || currentPanel(scope) !== panel) sync(id)
      if (active() && scope.contains(el)) expose(el, info)
    }
    return { sync, tap, stop }
  }
  return { observe, describe, placements, sections: [...sections.values()] }
})()
if (typeof module !== 'undefined') module.exports = BaroViews

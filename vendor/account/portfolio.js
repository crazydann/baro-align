// 승인한 화면과 조작 ID만 허용한다. 입력값과 운동 데이터에는 접근하지 않는다.
'use strict';
(function (root) {
  const client = typeof module === 'undefined' ? root.ProductUsage : require('../amplitude/client.js')
  // During a service worker upgrade an older shell can lack the optional helper.
  const views = typeof module !== 'undefined' ? require('./control-views.js') :
    typeof BaroViews !== 'undefined' ? BaroViews : null
  const replayStates = ['ready', 'starting', 'restricted', 'unavailable', 'off']
  const product = {
    version: '8.42',
    // New choices must never roll back existing counters on older rules.
    separateCounterIds: new Set(['id:trialStart10', 'id:trialStart30']),
    autoPrompt: false,
    views,
    service: 'baro-align', path: '/baro-align/',
    // Official Browser SDK autocapture and reviewed feature flag keys.
    autocapture: true,
    flags: new Set(['pilot-autocapture-stop']),
    marketingEvent: 'pilot_first_login_home_viewed',
    eventOptions: {
      client_error_observed: { error_group: ['storage_access', 'missing_value', 'type', 'reference', 'network', 'abort', 'syntax', 'other'], error_source: ['script', 'rejection'] },
      workout_started: { workout_session_id: 'attempt_digest', entry_point: ['trial_result'], planned_minutes: [5, 10, 30, 60] },
      workout_resumed: { workout_session_id: 'attempt_digest' },
      workout_completed: { workout_session_id: 'attempt_digest' },
      workout_result_viewed: { workout_session_id: 'attempt_digest' },
      workout_exit_selected: { workout_session_id: 'attempt_digest' },
      workout_partial_saved: { workout_session_id: 'attempt_digest' },
      workout_save_failed: { workout_session_id: 'attempt_digest', error_category: ['quota_exceeded', 'storage_blocked', 'newer_version', 'storage_error'] },
      screen_viewed: { workout_session_id: 'attempt_digest' },
      session_resumed: { workout_session_id: 'attempt_digest' },
      screen_exited: { workout_session_id: 'attempt_digest', exit_reason: ['completed', 'user_aborted', 'backgrounded'] },
      scroll_depth_reached: { depth_pct: [25, 50, 75, 100] },
      performance_measured: { metric_id: ['first_screen'], duration_band: ['under_1s', '1_to_3s', '3_to_10s', '10s_plus'] },
      replay_snapshot_sent: { duration_band: ['under_1s', '1_to_3s', '3_to_10s', '10s_plus'] },
      service_opened: { entry_context: ['pilot_start'] },
      auth_started: { intent: ['google', 'email_login', 'email_signup'] },
      auth_finished: { outcome: ['cancelled', 'failed', 'succeeded'] },
      survey_response_delivery: { outcome: ['failed', 'succeeded'] },
      password_reset_requested: { outcome: ['failed', 'succeeded'] },
      weekly_check_finished: { outcome: ['failed', 'succeeded'] },
      schedule_change_finished: { outcome: ['failed', 'succeeded'] },
      reminder_change_finished: { outcome: ['failed', 'succeeded'] },
      setting_changed: {
        setting_id: ['sound', 'voice', 'camera', 'voice_source', 'tour_sound'],
        option_id: ['on', 'off', 'changed']
      },
      control_viewed: views?.placements,
      control_activated: { ...views?.placements, autocapture_state: ['loading', 'ready', 'off'] },
      ui_clicked: {
        click_target: ['button', 'link', 'summary', 'input', 'select', 'label', 'canvas', 'media', 'background', 'other', 'disabled'],
        click_method: ['mouse', 'touch', 'pen', 'keyboard', 'other', 'auxiliary'],
        autocapture_state: ['loading', 'ready', 'off'],
      },
      content_viewed: { section_id: views?.sections || [] },
      session_backgrounded: { replay_state: replayStates, workout_session_id: 'attempt_digest', exit_reason: ['completed', 'user_aborted', 'backgrounded'] },
      page_exited: { replay_state: replayStates, page_state: ['cached', 'unloaded', 'hidden'], workout_session_id: 'attempt_digest', exit_reason: ['completed', 'user_aborted', 'backgrounded'] },
      replay_unavailable: { replay_state: ['restricted', 'unavailable'] },
    },
    events: new Set(`service_opened replay_started session_started
      control_viewed ui_clicked content_viewed scroll_depth_reached performance_measured replay_snapshot_sent survey_response_delivery session_backgrounded page_exited replay_unavailable
      weekly_recap_viewed camera_check_started camera_check_completed camera_check_interrupted camera_check_failed session_resumed screen_viewed control_activated
      setting_changed auth_screen_viewed auth_finished password_reset_requested logout_requested
      signup_completed membership_activated baro_tour_map_aimed records_comparison_finished records_comparison_failed
      restore_started restore_failed records_removal_started records_removal_finished records_removal_failed
      standalone_opened auth_started pilot_first_login_home_viewed cloud_save_failed cloud_save_started cloud_save_finished restore_finished
      trial_started trial_completed trial_cancelled trial_pause_changed
      workout_started workout_completed workout_exit_selected backup_finished routine_previewed
      routine_selection_changed routine_suggestion_resolved library_discovery_used library_favorite_changed
      demo_guide_viewed demo_control_used voice_preview_requested workout_pause_changed workout_rest_extended
      workout_navigation_applied workout_recovery_viewed workout_recovery_resolved workout_partial_saved
      workout_result_viewed workout_feedback_resolved progress_report_viewed reminder_change_finished
      weekly_check_finished weekly_check_incomplete schedule_change_finished
      calendar_export_finished baro_tour_entered baro_tour_play_started baro_tour_play_finished
      baro_tour_outfit_changed baro_tour_caddie_changed baro_tour_workout_selected workout_resumed
      workout_feedback_advanced workout_feedback_updated workout_save_failed backup_cancelled backup_failed
      calendar_export_failed baro_tour_play_resumed baro_tour_shot_taken baro_tour_club_upgraded screen_exited
      client_error_observed`.split(/\s+/)),
    actions: new Set(`data:cam-check data:check data:check-back data:ck data:close data:compare data:continue-workout data:day
      data:end-workout data:ex data:example data:favorite data:freeze data:gender data:goal data:golf data:late
      data:learn data:libf data:log-date data:lslow data:lstep data:lv data:min data:mode data:muscle data:muscles
      data:period data:plan data:planstart data:plead data:pmin data:rate data:routine data:start data:trend
      data:uncaddie id:backupIn id:backupOut id:bigGo id:bkNow id:camBtn id:camQuick id:camSheet id:checkAgain
      id:demoClear id:figBtn id:figBtn2 id:gSwing id:home id:icsBtn id:lostDel id:lostOut id:next id:pause id:quit
      id:rateHold id:resetProg id:restMore id:saveCheck id:savedOnly id:settingsLink id:skip id:swCam
      id:swNotify id:swSound id:swVoice id:tipFull id:tipOk id:tourReset id:upNo id:upYes id:voiceBtn id:voxSel
      id:voxTry id:warnOk id:wipe id:wipeAll route:exercises route:home route:stats route:tour section:det
      id:trialQuick id:trialStart id:trialPause id:trialReturn id:trialStart10 id:trialStart30
      id:accountOpen id:exerciseQuery id:planTime id:birthYear section:routine_options section:routine_reason section:library
      section:alignment_help section:feedback section:workout_details
      section:mng section:month section:more section:options section:prefs section:sound tour:aimL tour:aimR
      tour:caddie tour:close tour:closet tour:club tour:course tour:cpast tour:cresult tour:cresume tour:cstart
      tour:dno tour:dyes tour:five tour:gender tour:home tour:intro tour:mull tour:new tour:part tour:pick
      tour:next tour:finish tour:tapin tour:wait tour:resume tour:sfx tour:stage tour:swatch tour:swing tour:test tour:up tour:wear tour:workout`.split(/\s+/)),
    screens: new Set(['home','exercises','stats','settings','account','email_login','email_signup','email_recovery',
      'sheet','tour','workout','round','closet','trial','trial_result']),
    // Keep the original aggregate keys. Only the detailed stream separates the
    // result panel from the player, and a sheet always takes precedence.
    detailedScreens: new Set(['workout_result']),
    detailedScreen(doc) {
      const id = product.screen(doc)
      return id === 'workout' && doc.querySelector('#play > .res') ? 'workout_result' : id
    },
    safePage: location => !location.hash || ['#home','#settings','#exercises','#stats'].includes(location.hash),
    screen(doc) {
      if (doc.querySelector('#sheet:not([hidden])')) {
        if (doc.querySelector('#sheetBody .motion-trial')) return doc.getElementById('trialPause') ? 'trial' : 'trial_result'
        if (!doc.getElementById('accountPanel')) return 'sheet'
        // Only the fixed screen name. The whole form stays outside control
        // observation and Replay, including its labels, fields and errors.
        if (doc.getElementById('baroCreate')) return 'email_signup'
        if (doc.getElementById('baroSendReset')) return 'email_recovery'
        if (doc.getElementById('baroLogin')) return 'email_login'
        return 'account'
      }
      if (doc.querySelector('#play:not([hidden])')) return 'workout'
      const tour = doc.querySelector('#golf:not([hidden])')
      // Tap-ins and empty ball bags replace #gSwing without leaving the course.
      if (tour) return tour.querySelector('.play-g') ? 'round' : tour.querySelector('.gcloset') ? 'closet' : 'tour'
      return doc.getElementById('view')?.dataset.r || 'home'
    },
    // Never label a generic sheet, camera check, result or account form as a public view.
    heatmapScreen(doc) {
      const id = product.screen(doc)
      if (id === 'sheet') {
        if (doc.querySelector('#sheetBody .lrn')) return 'exercise_demo'
        if (doc.querySelector('#sheetBody .rtitle')) return 'routine'
        return null
      }
      // Rating hides the controls but keeps them mounted for the next set.
      if (id === 'workout') return doc.querySelector('#play.play #pMain:not([hidden]) #pause') ? 'workout_controls' : null
      // The tour event also covers results and avatar selection. Neither is
      // the tour lobby. Only expose the known public layout to its heatmap.
      if (id === 'tour') return doc.querySelector('#golf .ghome') ? 'tour' : null
      return id
    },
    action(el) {
      if (el.closest('#accountPanel')) return
      if (el.dataset.r) return 'route:' + el.dataset.r
      if (el.matches('a[href="#stats"]')) return 'route:stats'
      if (el.matches('label[for="backupIn"]')) return 'id:backupIn'
      if (el.matches('#muscleMap [data-body-region]')) return 'data:muscle'
      if (el.dataset.g) return 'tour:' + el.dataset.g
      if (el.id && product.actions.has('id:' + el.id)) return 'id:' + el.id
      if (el.matches('summary')) {
        if (el.closest('[data-sh=opt]')) return 'section:routine_options'
        if (el.closest('[data-sh=why]')) return 'section:routine_reason'
        if (el.closest('#libD')) return 'section:library'
        if (el.closest('.check-growth .how')) return 'section:alignment_help'
        if (el.closest('.late-rate')) return 'section:feedback'
        if (el.closest('.resd')) return 'section:workout_details'
        return 'section:' + el.closest('[data-st]')?.dataset.st
      }
      // Attribute name only. Neither the exercise nor its rating is sent.
      return el.getAttributeNames().filter(n => n.startsWith('data-'))
        .map(n => 'data:' + n.slice(5)).find(k => product.actions.has(k))
    },
  }
  function create(config, currentMember, env = root, guestReady, verifiedEmail) {
    return client.create(product, config, currentMember, env, guestReady, verifiedEmail)
  }
  const api = { create, userId: client.userId }
  if (root) root.BaroPortfolio = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window === 'undefined' ? null : window)

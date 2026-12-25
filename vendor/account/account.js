// Firebase 로그인, 바로 서비스 가입, 운동 기록 연결, 이용 통계 동의는 서로 다른 선택이다.
'use strict';
window.BaroAccount = (() => {
  const $ = s => document.querySelector(s);
  const fail = code => { throw Object.assign(new Error(code), { code }); };
  const messages = {
    'auth/email-already-in-use': '가입된 주소라면 로그인하거나 비밀번호를 재설정해 주세요.',
    'auth/weak-password': '비밀번호를 6자 이상으로 정해 주세요.',
    'auth/password-does-not-meet-requirements': '더 긴 비밀번호에 문자와 숫자를 섞어 주세요.',
    'auth/invalid-email': '이메일 주소를 확인해 주세요.',
    'auth/too-many-requests': '요청이 많아요. 잠시 후 다시 시도해 주세요.',
    'auth/popup-blocked': '팝업을 허용하고 다시 시도하거나 이메일로 로그인해 주세요.',
    'auth/popup-closed-by-user': 'Google 로그인을 취소했어요.',
    'auth/cancelled-popup-request': 'Google 로그인을 중단했어요.',
    'auth/web-storage-unsupported': '이 창에서 Google 인증을 완료할 수 없어요. Safari나 Chrome에서 바로를 열어 주세요.',
    'auth/account-exists-with-different-credential': '이 주소로 전에 사용한 방법으로 로그인해 주세요.',
    'auth/operation-not-allowed': '이 로그인 방법을 아직 사용할 수 없어요.',
    'auth/unauthorized-domain': '이 주소에서는 Google 로그인을 사용할 수 없어요.',
    'auth/network-request-failed': '인터넷 연결을 확인하고 다시 시도해 주세요.',
    'permission-denied': '회원 기록 접근이 허용되지 않았어요. 인증과 서비스 연결을 확인해 주세요.',
    'records/config': '바로 계정 연결을 준비 중이에요. 운동은 그대로 이용할 수 있어요.',
    'records/offline': '인터넷에 연결하면 계정을 이용할 수 있어요. 운동은 지금도 가능해요.',
    'records/identity': '로그인 계정이 바뀌었어요. 계정을 다시 확인해 주세요.',
    'records/conflict': '비교한 뒤 기록이 바뀌었어요. 다시 비교해 주세요.',
    'records/invalid': '확인할 수 없는 기록이 있어요. 원본은 유지했어요.',
    'records/too-large': '한 번에 연결할 수 있는 용량을 넘었어요. 설정에서 파일로 백업해 주세요.',
    'records/busy': '진행 중인 운동을 먼저 마치거나 중간 종료해 주세요.',
    'records/local': '기기의 저장 공간과 기록 백업을 확인해 주세요.'
  };
  const explain = e => messages[e?.code] || (
    ['auth/user-not-found','auth/invalid-credential','auth/wrong-password','auth/invalid-login-credentials'].includes(e?.code)
      ? '이메일과 비밀번호를 확인해 주세요.' : '계정에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.');
  const button = (id, label, type = 'ghost') =>
    '<button type="button" id="baro' + id + '" class="btn ' + type + '">' + label + '</button>';
  const note = text => '<p class="account-note">' + text + '</p>';
  const HINT = 'baro.auth.present';

  function create(host) {
    const config = window.BaroConfig;
    const configured = !!(config?.firebase?.appId && config.firebase.apiKey);
    let api, loading, user = null, member = null, screen = 'login', status = '', email = '';
    let busy = false, epoch = 0, comparison = null, panel = null, google = null;
    let firstLoginAt = null, activation = null, authView = null;
    const appleHome = navigator.standalone === true ||
      (matchMedia('(display-mode: standalone)').matches && /iPhone|iPad|iPod|Macintosh.*Mobile/i.test(navigator.userAgent));
    const active = () => !!panel?.isConnected;
    const account = () => user?.verified && api?.current()?.uid === user.uid ? user.uid : null;
    function verifiedEmail(uid) {
      return member && uid && user?.uid === uid ? api?.verifiedEmail(uid) : null;
    }
    const usage = BaroPortfolio.create(config.amplitude, () => member ? account() : null, window,
      () => !user && !localStorage.getItem(HINT), verifiedEmail);
    usage.bindConsentCloud(() => api);
    const consent = window.ConsentCenter;
    const legal = () => '<div class="account-legal">' + consent.links() +
      note('가입 후에는 회원으로 시범 서비스 참여를 확인해 주세요. 운동 기록 연결은 별도로 선택해요.') + '</div>';
    const label = () => user ? (member ? '바로 회원' : user.verified ? '공통 계정' : '인증 확인') : '계정 연결';
    function summary() {
      const el = $('#accountOpen');
      if (el) el.textContent = label();
      const info = $('#accountDetail');
      if (info) info.textContent = host.linked() ? '회원용 기기 기록 · 직접 저장할 때만 전송' : '비회원 기록은 이 기기에 보관해요';
    }

    function guest() {
      const signup = screen === 'signup', reset = screen === 'reset';
      const mode = reset ? '비밀번호 재설정' : signup ? '이메일 가입' : '이메일 로그인';
      return (reset ? note('가입에 사용한 이메일로 재설정 링크를 요청하세요.') :
        signup ? note('새 공통 계정을 만들고 이메일을 인증하세요. 골퍼 메이커에 이미 가입했다면 로그인해 주세요.') + legal() :
          note('골퍼 메이커와 같은 계정으로 로그인하세요. 로그인만으로 운동 기록을 보내지 않아요.') +
          legal() + button('Google', 'Google로 계속하기') + '<div class="account-divider">또는</div>') +
        '<form id="baroForm"><label>이메일<input id="baroEmail" type="email" autocomplete="email" inputmode="email" autocapitalize="none" required maxlength="254" placeholder="name@example.com"></label>' +
        (reset ? '' : '<label>비밀번호<input id="baroPassword" type="password" required autocomplete="' +
          (signup ? 'new-password" minlength="6" placeholder="6자 이상' : 'current-password') + '"></label>') +
        '<button type="submit" class="btn big" id="baro' + (reset ? 'SendReset' : signup ? 'Create' : 'Login') + '">' +
          (reset ? '재설정 메일 받기' : mode) + '</button></form>' +
        (reset || signup ? button('Back', '로그인으로 돌아가기', 'account-link') :
          '<div class="account-actions">' + button('Signup', '회원가입', 'account-link') +
          button('Forgot', '비밀번호 찾기', 'account-link') + '</div>') +
        '<button type="button" class="btn ghost" data-close>비회원으로 계속하기</button>';
    }

    // iPhone 홈 화면에서는 인증용 프레임을 기다리는 동안 첫 탭의 새 창 열기 권한이 사라질 수 있다.
    // 준비가 끝난 뒤 직접 누른 버튼으로 열고, 창 닫힘 신호가 오지 않아도 다시 시도할 수 있게 한다.
    function googleView() {
      const { phase } = google;
      if (phase === 'commit') return note('선택한 Google 계정을 확인하고 있어요.');
      let content = '';
      if (phase === 'ready') content = button('OpenGoogle', 'Google 계정 선택 창 열기', 'big');
      if (phase === 'retry') {
        content = button('ReopenGoogle', 'Google 창 다시 열기', 'big') +
          note(appleHome ? '계속 안 열리면 Safari에서 바로를 열어 주세요. Safari와 홈 화면 앱의 로그인과 기기 기록은 따로 보관될 수 있어요.' :
            '창이 보이지 않으면 브라우저에서 바로의 팝업을 허용해 주세요.');
      }
      return content + button('CancelGoogle', '로그인 취소') +
        '<button type="button" class="btn account-link" data-close>비회원으로 계속하기</button>';
    }
    function stopGoogle(cancelled = false) {
      if (cancelled && google?.launched && google.phase !== 'commit' && !user) authFinished('cancelled');
      if (!google) return;
      clearTimeout(google.timer);
      google.controller.abort();
      google = null;
    }
    function authStarted(intent) { void usage.record('auth_started', { intent }); }
    function authFinished(outcome) { void usage.record('auth_finished', { outcome }); }
    function resetFinished(outcome) { void usage.record('password_reset_requested', { outcome }); }

    // The Firebase observer and the interactive login promise can settle in
    // either order. Only a verified member session can complete sign-in. Never
    // forward guest IDs, guest attempts or the provider to that session.
    function loginResolved(uid) {
      if (!uid || (user && user.uid !== uid) || !usage.localParticipation(uid)) return;
      activation = { uid, started: Date.now(), created: false };
      memberReady();
    }
    function memberReady() {
      if (!activation || !member || !account()) return;
      const { uid, created, started } = activation;
      const elapsed = Date.now() - started;
      if (uid !== account() || elapsed < 0 || elapsed >= 1800000) {
        activation = null;
        return;
      }
      if (!usage.isEnabled()) {
        if (!created || !usage.choice()?.companionOnly) activation = null;
        return;
      }
      if (!usage.deliveryReady() || document.hidden) return;
      activation = null;
      if (created) {
        void usage.record('signup_completed');
        void usage.record('membership_activated');
      } else authFinished('succeeded');
    }
    function googleAction(action) {
      if (google?.phase === 'commit') return;
      if (action === 'CancelGoogle') {
        stopGoogle(true); status = 'Google 로그인을 취소했어요.'; draw(); return;
      }
      if (user || !api || !navigator.onLine) return;
      stopGoogle(true);
      const step = google = { controller: new AbortController(), phase: 'prepare' };
      function failed(e) {
        if (google !== step) return;
        if (step.launched && !user) authFinished(
          ['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e.code) ? 'cancelled' : 'failed');
        stopGoogle(); status = explain(e); draw();
      }
      function launch() {
        if (google !== step) return;
        clearTimeout(step.timer);
        step.phase = 'waiting';
        status = 'Google 창에서 계정을 선택해 주세요.';
        step.timer = setTimeout(() => {
          if (google !== step) return;
          step.phase = 'retry';
          status = 'Google 창이 안 보이면 다시 열 수 있어요. 이미 선택했다면 잠시 기다려 주세요.';
          draw();
        }, 4000);
        step.launched = true;
        authStarted('google');
        api.google(step.controller.signal, () => {
          clearTimeout(step.timer); step.phase = 'commit'; status = ''; draw();
        }).then(uid => {
          loginResolved(uid);
          if (google === step) { stopGoogle(); status = ''; draw(); }
        }, failed);
        draw();
      }
      if (action !== 'Google') { launch(); return; }
      status = 'Google 로그인 창을 준비하고 있어요.';
      step.timer = setTimeout(() => failed({ code: 'auth/network-request-failed' }), 10000);
      api.prepareGoogle().then(() => {
        if (google !== step) return;
        clearTimeout(step.timer);
        if (!appleHome && navigator.userActivation?.isActive !== false) { launch(); return; }
        step.phase = 'ready';
        status = '준비됐어요. 아래 버튼을 눌러 Google 창을 열어 주세요.';
        draw();
      }, failed);
      draw();
    }

    function compareView() {
      const c = comparison.diff;
      const size = n => '<b>' + n + '<small>회</small></b>';
      if (screen === 'remove') return note('계정에 저장한 운동 ' + c.remoteCount +
        '회를 삭제할까요? 이 기기의 운동과 골퍼 메이커 기록은 유지돼요. 삭제한 서버 기록은 되돌릴 수 없어요.') +
        button('ConfirmRemove','계정의 운동 기록 삭제','big') + button('Cancel','취소');
      if (screen === 'restore') return note('계정에만 있는 ' + c.remoteOnly + '회를 가져와 총 ' + c.mergedCount +
        '회를 이 기기의 회원 기록으로 보관해요. 기존 설정과 비회원 기록은 그대로 유지돼요. 가져온 기록에 보상을 다시 지급하지 않아요.') +
        button('ConfirmRestore','이 기기에 가져오기','big') + button('Cancel','취소');

      let actions = '<div class="account-counts"><div>이 기기' + size(c.localCount) +
        '</div><div>계정' + size(c.remoteCount) + '</div><div>합친 뒤' +
        (c.conflicts ? '<b>–</b>' : size(c.mergedCount)) + '</div></div>';
      if (c.conflicts) {
        actions += note('내용이 다른 같은 운동이 ' + c.conflicts + '회 있어요. 양쪽 원본을 보존하려고 연결을 멈췄어요. 기기 기록을 파일로 백업해 주세요.');
      } else {
        actions += note('이 기기에만 ' + c.localOnly + '회 · 계정에만 ' + c.remoteOnly + '회. 예시 기록은 제외했어요.');
        if (c.localOnly) actions += '<div class="account-box">' + note('운동 일시·동작·시간·횟수·체감 난이도·자세 점수와 교정 기록을 이 계정에 저장해요. 영상과 기기 설정은 보내지 않아요. 계정에서 삭제할 때까지 보관해요.') +
          '<label class="account-consent"><input type="checkbox" id="baroConsent">내 운동 기록을 이 계정에 저장하는 데 동의해요.</label></div>' +
          button('Upload', '계정에 ' + c.mergedCount + '회 저장', 'big');
        if (c.remoteOnly) actions += button('Restore', '계정 기록 가져오기');
        if (!c.localOnly && !c.remoteOnly) actions += note(c.mergedCount ? '양쪽 기록이 같아요.' : '운동을 마치면 이곳에서 기록을 연결할 수 있어요.');
      }
      return actions + button('Back','계정으로 돌아가기','account-link') +
        (c.remoteCount ? button('Remove','계정 기록 삭제','account-link') : '');
    }
    function signedIn() {
      let html = '<p id="accountEmail"></p>';
      if (!user.verified) {
        html += note('메일의 인증 링크를 연 뒤 여기로 돌아와 확인해 주세요. 인증 전에는 기록을 연결할 수 없어요.') +
          button('Refresh','이메일 인증 확인','big') + button('Resend','인증 메일 다시 받기');
      } else if (member === null) {
        html += button('Refresh','가입 상태 다시 확인');
      } else if (!member) {
        html += note('바로 회원으로 가입하면 공통 계정의 ID와 가입 시각을 저장해요. 운동 기록은 따로 동의할 때만 연결돼요.') +
          legal() + button('Join','바로 회원으로 가입','big');
      } else if (comparison) {
        html += compareView();
      } else {
        html += note(host.linked() ? '이 기기의 회원 기록을 사용 중이에요. 새 운동은 직접 저장할 때만 계정에 반영돼요.' :
          '비회원 기록을 사용 중이에요. 저장하거나 가져오면 이 기기에 회원용 기록을 따로 만들고, 비회원 원본은 남겨 둬요.') +
          button('Compare', '운동 기록 비교하기', 'big');
      }
      return html + note('로그아웃해도 회원용 기록은 이 기기에 남아요. 비회원 기록은 이 기기를 함께 쓰는 사람도 볼 수 있어요.') +
        button('Logout','로그아웃','account-link');
    }

    function privacyChoices() {
      if (!usage.available() || comparison || google || screen !== 'login') return '';
      return '<section class="account-box account-privacy" aria-label="분석 설정">' +
        '<b>시범 서비스</b><p class="account-note" role="status" id="baroUsageStatus"></p>' +
        '<div class="account-actions">' + button('Usage', '시범 서비스 참여 설정') + button('Decline', '참여하지 않기') + '</div>' +
        '<p id="baroExperimentReload" class="account-note" role="status" hidden>이 탭을 새로고침하면 화면 실험이 다시 적용돼요.</p>' +
        (user ? consent.links() : '') + '</section>';
    }

    function decline(button) {
      if (!consent.decline(usage)) {
        button.closest('.account-privacy').querySelector('[role="status"]').textContent =
          '선택을 저장하지 못했어요. 이 기기의 저장 공간과 계정을 확인해 주세요.';
      }
    }

    function syncPrivacyChoices() {
      const pending = consent.pending(usage);
      const settings = $('#baroUsage');
      if (!settings) return;
      const decline = $('#baroDecline');
      settings.disabled = decline.disabled = busy || !usage.available();
      decline.hidden = !pending;
      $('#baroUsageStatus').textContent = pending ? (usage.isGuest() ? '기본 기능은 가입 없이 바로 쓸 수 있어요. 상세 분석 참여는 선택이에요.' : '모든 항목에 동의하면 테스트에 참여할 수 있어요.') :
        usage.isEnabled() ? '테스트에 참여해 이용 통계를 공유하고 있어요.' : '테스트 참여를 중단했어요.';
      $('#baroExperimentReload').hidden = !usage.experimentNeedsReload?.();
    }

    function draw() {
      summary();
      if (!active()) { syncPrivacyChoices(); return; }
      const offline = navigator.onLine === false;
      const title = user ? (comparison ? '운동 기록 연결' : user.verified ? '바로 계정' : '이메일 인증') :
        screen === 'signup' ? '회원가입' : screen === 'reset' ? '비밀번호 찾기' : '바로 계정';
      const body = !configured ? note('계정 연결을 준비하고 있어요. 지금처럼 로그인 없이 운동하고, 이 기기에서 기록을 관리할 수 있어요.') +
        '<button class="btn big" data-close>운동으로 돌아가기</button>' :
        !api ? note(loading ? '계정을 확인하고 있어요.' : '지금은 계정을 확인할 수 없어요.') +
          (loading ? '' : button('Retry','다시 시도')) : user ? signedIn() : google ? googleView() : guest();
      panel.innerHTML = '<h2 id="accountTitle" tabindex="-1">' + title + '</h2>' +
        '<p id="accountNotice" role="status" aria-live="polite"></p>' + body + privacyChoices();
      if (user && $('#accountEmail')) $('#accountEmail').textContent = user.email;
      if ($('#baroEmail')) $('#baroEmail').value = email;
      $('#accountNotice').textContent = busy ? '처리 중이에요…' : offline && configured ? messages['records/offline'] : status;
      panel.querySelectorAll('input,button').forEach(el => {
        el.disabled = busy || (offline && !el.matches('[data-close],#baroLogout,#baroBack')) || el.id === 'baroUpload';
      });
      syncPrivacyChoices(); // 오프라인에서도 동의를 철회할 수 있다.
      const nextView = !user && !google && api && screen === 'login' ? panel : null;
      if (nextView && authView !== nextView && !document.hidden && !$('#consent-center[open]')) {
        void usage.record('auth_screen_viewed');
      }
      authView = nextView;
      const sheet = $('#sheetBody');
      if (sheet) sheet.scrollTop = 0;
    }
    async function checkMember(id) {
      const uid = account();
      if (!uid || !navigator.onLine) return;
      try {
        const joined = await api.enrolled(uid);
        if (id !== epoch || account() !== uid) return;
        member = joined;
        if (joined) {
          usage.activate();
          memberReady();
        } else activation = null;
      } catch (e) { if (id === epoch) status = explain(e); }
      if (id === epoch) draw();
    }

    function observe(next, restoring) {
      firstLoginAt = null;
      if (next) stopGoogle();
      if (!next?.verified || activation?.uid !== next.uid) activation = null;
      const changed = user?.uid !== next?.uid;
      if (changed) {
        usage.clearGuest({ restoredMember: restoring && next?.verified ? next.uid : undefined });
        email = '';
      }
      const id = ++epoch;
      user = next; member = null; comparison = null; screen = 'login'; status = '';
      try {
        if (user) localStorage.setItem(HINT,'1');
        else localStorage.removeItem(HINT);
      } catch {}
      host.select(user?.uid || null);
      draw();
      if (user?.verified) void checkMember(id);
      else if (!user) usage.activate();
    }

    async function load(restoring = false) {
      if (!configured || loading || api) return;
      loading = true;
      draw();
      try {
        const sdk = await import('./firebase.js');
        api = sdk.connect(config.firebase, next => observe(next, restoring && epoch === 0), config.emulator === true);
        await api.ready;
      } catch (e) { status = explain(e); }
      finally { loading = false; draw(); }
    }

    function currentComparison() {
      const c = comparison;
      if (!c || !member || !active() || account() !== c.uid || c.epoch !== epoch) fail('records/identity');
      if (host.snapshot(c.uid).stamp !== c.stamp) fail('records/conflict');
      return c;
    }
    async function compare() {
      const uid = account(), id = epoch;
      if (!member || !uid) fail('records/identity');
      const remote = await api.read(uid);
      if (id !== epoch || !active() || uid !== account()) return;
      const { state, stamp } = host.snapshot(uid);
      const diff = BaroRecords.compare(window.SC, state, remote);
      comparison = { uid, stamp, epoch: id, diff, revision: remote?.revision || 0, updated: remote?.updatedAt };
      screen = 'compare';
      void usage.record('records_comparison_finished');
    }
    async function doAction(action, password, checked) {
      switch (action) {
        case 'Retry': await load(); return;
        case 'Signup': screen = 'signup'; return;
        case 'Forgot': screen = 'reset'; return;
        case 'Back': comparison = null; screen = 'login'; return;
        case 'Login':
          authStarted('email_login');
          loginResolved(await api.login(email,password));
          return;
        case 'Create': authStarted('email_signup'); await api.signup(email,password); status = '인증 메일을 보냈어요.'; return;
        case 'SendReset': await api.resetPassword(email); resetFinished('succeeded'); screen = 'login'; status = '가입한 주소라면 재설정 메일이 도착해요.'; return;
        case 'Resend': await api.resend(); status = '인증 메일을 다시 보냈어요.'; return;
        case 'Refresh': {
          const next = await api.refresh();
          if (!next?.verified) status = '메일의 인증 링크를 먼저 열어 주세요.';
          return;
        }
        case 'Logout':
          void usage.record('logout_requested');
          await Promise.resolve(); // Dispatch while eligible, never wait for a network response.
          await api.logout();
          return;
        case 'Join': {
          const uid = account(), id = epoch;
          if (!uid || member !== false) fail('records/identity');
          const created = await api.join(uid);
          if (id !== epoch || uid !== account()) return;
          member = true;
          if (created) {
            const started = Date.now();
            if (active()) firstLoginAt = started;
            // Count the current activation only. Enrollment can precede a
            // member's own decision, so never emit membership_created here.
            activation = { uid, started, created: true };
          }
          usage.activate();
          if (usage.deliveryReady()) memberReady();
          status = '가입했어요. 아직 운동 기록은 전송하지 않았어요.';
          return;
        }
        case 'Compare': return compare();
        case 'Cancel': screen = 'compare'; return;
        case 'Remove': case 'Restore': currentComparison(); screen = action.toLowerCase(); return;
        case 'ConfirmRemove': {
          const c = currentComparison();
          if (screen !== 'remove') return;
          void usage.record('records_removal_started');
          await api.remove(c.uid,c.revision,c.updated);
          if (c.epoch !== epoch) return;
          void usage.record('records_removal_finished');
          comparison = null; status = '계정에서 삭제했어요. 기기 기록은 그대로예요.'; return;
        }
        case 'Upload': case 'ConfirmRestore': {
          const c = currentComparison(), d = c.diff;
          if (d.conflicts || !d.history) fail('records/conflict');
          if (action === 'Upload') {
            if (!checked || !d.localOnly || screen !== 'compare') return;
            void usage.record('cloud_save_started');
            try { await api.write(c.uid,c.revision,d.payload,d.mergedCount,c.updated); }
            catch (error) {
              if (c.epoch === epoch) void usage.record('cloud_save_failed');
              throw error;
            }
            if (c.epoch !== epoch) return;
            void usage.record('cloud_save_finished');
            // 이미 서버에 저장한 경우에도 다른 탭에서 바뀐 기기 기록을 덮지 않는다.
            try {
              currentComparison();
              host.apply(c.uid, null, c.stamp);
              status = '운동 기록을 계정에 저장했어요. 새 기록은 다시 비교한 뒤 저장해 주세요.';
            } catch { status = '계정에는 저장했어요. 기기 기록은 그대로예요. 다시 비교해 주세요.'; }
          } else {
            if (screen !== 'restore' || !d.remoteOnly) return;
            void usage.record('restore_started');
            const latest = await api.read(c.uid);
            currentComparison();
            if (latest?.revision !== c.revision || latest?.payload == null || latest.updatedAt !== c.updated) fail('records/conflict');
            host.apply(c.uid, d.history, c.stamp);
            void usage.record('restore_finished');
            status = '계정 기록을 가져왔어요. 이 기기에 있던 기록도 유지했어요.';
          }
          comparison = null; return;
        }
      }
    }

    function run(action) {
      if (busy || !active()) return;
      const pass = $('#baroPassword')?.value;
      const checked = $('#baroConsent')?.checked;
      if ($('#baroEmail')) email = $('#baroEmail').value.trim();
      if (['Google','OpenGoogle','ReopenGoogle','CancelGoogle'].includes(action)) {
        googleAction(action); return;
      }
      busy = true; status = '';
      const id = epoch;
      const result = doAction(action, pass, checked);
      draw();
      result.catch(e => {
        if (id === epoch) {
          if (!user && (action === 'Login' || action === 'Create')) authFinished('failed');
          if (!user && action === 'SendReset') resetFinished('failed');
          if (action === 'Compare') void usage.record('records_comparison_failed');
          if (action === 'ConfirmRestore') void usage.record('restore_failed');
          if (action === 'ConfirmRemove') void usage.record('records_removal_failed');
        }
        if (e.code === 'records/conflict') comparison = null;
        status = explain(e);
      }).finally(() => { busy = false; draw(); });
    }

    function open() {
      comparison = null; screen = 'login'; status = ''; email = '';
      host.open('<button class="close" data-close aria-label="닫기">닫기</button>' +
        '<section id="accountPanel" class="amp-private" role="region" aria-labelledby="accountTitle"></section>');
      panel = $('#accountPanel');
      panel.addEventListener('click', e => {
        const el = e.target.closest('button[id]');
        if (el?.id === 'baroUsage') return consent.open(usage);
        if (el?.id === 'baroDecline') return decline(el);
        if (el && el.type !== 'submit') run(el.id.slice(4));
      });
      panel.addEventListener('submit', e => {
        e.preventDefault();
        if ($('#baroForm').reportValidity()) run(e.submitter?.id.slice(4) || (screen === 'signup' ? 'Create' : screen === 'reset' ? 'SendReset' : 'Login'));
      });
      panel.addEventListener('change', e => {
        if (e.target.id === 'baroConsent') $('#baroUpload').disabled = !e.target.checked;
      });
      draw();
      if (configured && !api) void load();
      else if (account() && member === null) void checkMember(epoch);
    }

    // Only the page that created this Baro membership can use the first home.
    // Consume it even without consent. Never replay it after a later opt-in.
    function homeShown() {
      if (firstLoginAt === null) return;
      const elapsed = Date.now() - firstLoginAt;
      firstLoginAt = null;
      if (elapsed < 0 || elapsed >= 1800000 || !member || !account()) return;
      const home = $('#view .home-shell');
      usage.onMemberGuideView('home', () => {
        if (home?.isConnected) void usage.record('pilot_first_login_home_viewed');
      });
    }
    function start() {
      window.addEventListener('pagehide', () => { firstLoginAt = activation = null; });
      document.addEventListener('visibilitychange', () => {
        if (activation && !document.hidden && usage.deliveryReady()) memberReady();
      });
      window.addEventListener('offline', () => { firstLoginAt = activation = null; stopGoogle(); comparison = null; draw(); });
      window.addEventListener('online', () => {
        draw();
        if (user && !busy) runRefresh();
      });
      async function runRefresh() {
        try { await api.refresh(); } catch (e) { status = explain(e); draw(); }
      }
      window.addEventListener('consentchange', () => {
        syncPrivacyChoices();
        memberReady();
      });
      window.addEventListener('storage', e => {
        if (e.key === HINT && e.newValue && !api) void load();
        syncPrivacyChoices();
      });
      try { if (localStorage.getItem(HINT)) void load(true); else usage.activate(); } catch {}
    }
    return { open, start, label, summary, usage, homeShown, updating: () => !!(busy || google || loading), clear() { stopGoogle(true); authView = null; panel = null; comparison = null; email = ''; },
      completed() { void usage.record('workout_completed'); } };
  }
  return { create };
})();

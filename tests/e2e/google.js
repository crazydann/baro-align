// 운영용 Firebase SDK의 팝업 경로를 검사한다. 모든 요청은 로컬 파일이나 모의 응답으로 처리한다.
// SMOKE_CHROME=/usr/bin/chromium node tests/e2e/google.js 또는 BARO_WEBKIT=1 node tests/e2e/google.js
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, webkit } = require('playwright-core');

const site = 'https://crazydann.github.io/baro-align/';
const auth = 'https://golfer-maker-mvp.firebaseapp.com';
const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1';
const android = 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';

// 첫 스크립트의 콜백을 보류해 사용자가 닫거나 취소한 뒤 도착하는 응답도 확인한다.
function loader(callback) {
  return `
    window.releaseGoogle = () => {
      window.gapi = { load: (name, options) => options.callback(), iframes: {
        CROSS_ORIGIN_IFRAMES_FILTER: () => true,
        getContext: () => ({ open: (options, ready) => {
          const frame = document.createElement('iframe');
          frame.src = options.url;
          document.body.appendChild(frame);
          return ready({ restyle: async () => {}, ping: async callback => callback(),
            register: () => { window.frameReady = true; }, send: () => {} });
        } })
      } };
      window[${JSON.stringify(callback)}]();
    };`;
}

async function run(browser, scenario) {
  const standalone = scenario === 'standalone';
  const context = await browser.newContext({ serviceWorkers: 'block', isMobile: true, hasTouch: true,
    viewport: { width: 320, height: 568 }, userAgent: standalone ? iphone : android });
  context.setDefaultTimeout(12000);
  try {
    const errors = [];
    let loads = 0;
    await context.route('**/*', route => {
      const req = route.request(), url = new URL(req.url());
      if (req.method() === 'GET') {
        if (url.href.startsWith(site)) {
          const file = url.pathname.slice('/baro-align/'.length) || 'index.html';
          return route.fulfill({ path: path.join(__dirname, '../..', file) });
        }
        if (url.origin === 'https://apis.google.com' && url.pathname === '/js/api.js') {
          loads++;
          return route.fulfill({ contentType: 'text/javascript', body: loader(url.searchParams.get('onload')) });
        }
        if (url.origin === auth && ['/__/auth/iframe', '/__/auth/handler'].includes(url.pathname)) {
          if (url.searchParams.get('appName') !== 'baro-align-google') errors.push('잘못된 인증 앱');
          return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
        }
        if (url.origin === 'https://identitytoolkit.googleapis.com' && url.pathname === '/v1/projects') {
          return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: { authorizedDomains: ['crazydann.github.io'] } });
        }
      }
      errors.push('허용되지 않은 요청 ' + req.method() + ' ' + url.origin + url.pathname);
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.name));
    await page.clock.install();
    await page.addInitScript(({ standalone, auth }) => {
      if (standalone) Object.defineProperty(navigator, 'standalone', { get: () => true });
      window.attempts = [];
      function capture(url, method) {
        const target = new URL(url);
        const google = target.origin === auth && target.pathname === '/__/auth/handler' &&
          target.searchParams.get('providerId') === 'google.com' && target.searchParams.get('appName') === 'baro-align-google';
        window.attempts.push(google ? method : 'unexpected');
      }
      // iOS 홈 화면의 SDK는 window.open 대신 새 창 링크를 클릭한다.
      const dispatch = HTMLAnchorElement.prototype.dispatchEvent;
      HTMLAnchorElement.prototype.dispatchEvent = function (event) {
        if (event.type === 'click' && this.href.startsWith(auth)) capture(this.href, 'link');
        return dispatch.call(this, event);
      };
      window.open = url => { capture(url, 'blocked'); return null; };
    }, { standalone, auth });

    const enabled = id => page.locator('#baro' + id + ':enabled').waitFor();
    const click = id => page.locator('#baro' + id).click();
    const attempts = () => page.evaluate(() => window.attempts);
    const pending = async () => {
      await enabled('CancelGoogle');
      const notice = await page.innerText('#accountNotice');
      assert.ok(notice && !notice.includes('처리 중'), 'Google 로그인 전용 안내가 필요합니다.');
    };

    await page.goto(site);
    // The Google sign-in flow must also work for visitors who decline analytics.
    await page.locator('#consent-center[open] [data-consent="decline"]').click();
    await page.locator('#consent-center').waitFor({ state: 'hidden' });
    await page.click('#settingsLink');
    await page.click('#accountOpen');
    await enabled('Google');
    assert.equal(loads, 0, '비회원 화면에서 Google 스크립트를 미리 요청함');
    await click('Google');
    await page.waitForFunction(() => typeof window.releaseGoogle === 'function');
    await pending();
    assert.deepEqual(await attempts(), []);
    if (scenario === 'cancel') await click('CancelGoogle');
    if (scenario === 'close') await page.click('#sheetBody > .close');
    if (scenario === 'offline') await context.setOffline(true);
    if (scenario === 'timeout') await page.clock.fastForward(11000);
    if (scenario === 'close') await page.click('#accountOpen');
    if (scenario === 'offline') {
      await page.waitForFunction(() => !navigator.onLine);
      await context.setOffline(false);
    }
    const interrupted = !standalone && scenario !== 'blocked';
    if (interrupted) await enabled('Login');
    await page.evaluate(() => window.releaseGoogle());
    if (standalone) {
      await enabled('OpenGoogle');
      assert.deepEqual(await attempts(), []);
      await click('OpenGoogle');
      await page.waitForFunction(() => window.attempts.length);
      assert.deepEqual(await attempts(), ['link']);
      await page.bringToFront();
      await pending();
      await page.clock.fastForward(4500);
      await enabled('ReopenGoogle');
      await click('CancelGoogle');
    } else if (scenario === 'blocked') {
      await page.waitForFunction(() => window.attempts.length || document.querySelector('#baroOpenGoogle'));
      if (await page.locator('#baroOpenGoogle').count()) await click('OpenGoogle');
      await page.waitForFunction(() => window.attempts.length);
      assert.deepEqual(await attempts(), ['blocked']);
      await page.waitForFunction(() => document.querySelector('#accountNotice')?.textContent.includes('팝업'));
    } else {
      await page.waitForTimeout(250);
      assert.deepEqual(await attempts(), [], '준비가 늦게 끝난 뒤 팝업이 열렸습니다.');
    }
    await enabled('Google');
    await enabled('Login');
    assert.equal(await page.evaluate(() => localStorage.getItem('baro.auth.present')), null);
    assert.deepEqual(errors, []);
    console.log('ok   Google 로그인 · ' + scenario);
  } finally { await context.close(); }
}

(async () => {
  const executablePath = process.env.SMOKE_CHROME || process.env.CHROME_BIN;
  const browser = process.env.BARO_WEBKIT === '1' ? await webkit.launch() :
    await chromium.launch({ ...(executablePath ? { executablePath } : { channel: 'chrome' }),
      args: ['--host-resolver-rules=MAP * ~NOTFOUND'] });
  try {
    for (const scenario of ['standalone', 'blocked', 'cancel', 'close', 'offline', 'timeout']) {
      try { await run(browser, scenario); }
      catch (e) {
        if (process.env.GITHUB_ACTIONS) console.error('::error::' + scenario + ' · ' +
          e.message.split('\n')[0].slice(0, 180) + ' ' + e.stack.match(/google\.js:\d+/)?.[0]);
        throw e;
      }
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

// Serve two successive releases at one local PWA scope. This uses the real installed
// worker, not a reload from the test itself. Never contact an analytics project.
'use strict';
const assert = require('node:assert/strict');
const { mockExperiment } = require('./pilot');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { chromium } = require('playwright-core');
const root = path.resolve(__dirname, '../..');
const worker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const current = Number(worker.match(/baro-v(\d+)-[\da-f]{8}'/)[1]);
let build = current, blockAsset = false;
const server = http.createServer((req, res) => {
  const name = new URL(req.url, 'http://127.0.0.1').pathname.slice(1);
  const file = path.resolve(root, name || 'index.html');
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404).end(); return;
  }
  const mime = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript',
    '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
  if (blockAsset && name === 'data.js') { res.writeHead(503).end(); return; }
  let body = fs.readFileSync(file);
  if (name === 'sw.js') body = worker.replace('baro-v' + current + '-', 'baro-v' + build + '-');
  if (name === 'app.js') body = 'window.bundleNumber=' + build + ';\n' +
    body.toString().replace('sw: ' + current + ' };', 'sw: ' + build + ' };');
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(body);
});

(async () => {
  const executablePath = process.env.SMOKE_CHROME || process.env.CHROME_BIN;
  const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const origin = 'http://127.0.0.1:' + server.address().port;
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await mockExperiment(page);
    await page.addInitScript(() => {
      sessionStorage.opens = String(Number(sessionStorage.opens || 0) + 1);
      // Advance only the release poll, without changing workout or browser timers.
      const interval = window.setInterval.bind(window);
      window.setInterval = (callback, ms, ...args) => {
        if (ms === 300000) window.nextReleasePoll = callback;
        return interval(callback, ms, ...args);
      };
    });
    await page.goto(origin);
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
    await page.locator('#demoClear').click();
    await page.locator('#view [data-min="5"]').click();
    await page.locator('#view [data-start]').click();
    await page.locator('#play #quit').waitFor();
    build++;
    // Home-screen resume / network return must check for a new deployment.
    await page.evaluate(() => dispatchEvent(new Event('online')));
    await page.waitForFunction(async n => (await caches.keys()).some(k => k.startsWith('baro-v' + n + '-')) &&
      !(await caches.keys()).some(k => k.startsWith('baro-v' + (n - 1) + '-')), build);
    await page.waitForTimeout(6500);
    assert.equal(await page.evaluate(() => window.bundleNumber), current);
    assert(await page.locator('#play #quit').isVisible());
    await page.context().setOffline(true);
    await page.locator('#quit').click();
    await page.locator('#quit').click();
    await page.locator('#view [data-start]').waitFor();
    const before = await page.evaluate(() => localStorage.getItem('baro.v1'));
    assert(before);
    await page.waitForTimeout(6500);
    assert.equal(await page.evaluate(() => sessionStorage.opens), '1');
    await page.context().setOffline(false);
    await page.waitForFunction(n => window.bundleNumber === n, build);
    await page.locator('#view [data-start]').waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('baro.v1')), before);
    await page.waitForTimeout(6500);
    assert.equal(await page.evaluate(() => sessionStorage.opens), '2');
    // A deployment while the app stays on Home, without visibility or network events.
    build++;
    blockAsset = true;
    await page.evaluate(() => window.nextReleasePoll());
    await page.waitForFunction(async () => !(await navigator.serviceWorker.getRegistration()).installing);
    await page.waitForTimeout(6500);
    assert.equal(await page.evaluate(() => sessionStorage.opens), '2');
    blockAsset = false;
    await page.evaluate(() => dispatchEvent(new Event('online')));
    await page.waitForFunction(n => window.bundleNumber === n, build);
    assert.equal(await page.evaluate(() => sessionStorage.opens), '3');
    assert.equal(await page.evaluate(() => localStorage.getItem('baro.v1')), before);
    build++;
    await page.evaluate(() => window.nextReleasePoll());
    await page.waitForFunction(n => window.bundleNumber === n, build);
    assert.equal(await page.evaluate(() => sessionStorage.opens), '4');
    assert.equal(await page.evaluate(() => localStorage.getItem('baro.v1')), before);
    console.log('ok   파일 다운로드 실패 시 이전 버전 유지 · 재연결 재시도 · 화면 전환 없이 5분 주기 자동 갱신');
    assert.deepEqual(errors, []);
    console.log('ok   운동 중 새 버전 설치 · 오프라인 대기 · 연결 후 홈 자동 적용 한 번 · 저장본 보존');
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

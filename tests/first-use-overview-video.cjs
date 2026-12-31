'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4179/';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(base)) throw new Error('Local-only test.');
const tailwind = zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'fixtures', 'tailwind-playcdn-3.4.17.js.gz'))).toString('utf8');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https:\/\/cdn\.tailwindcss\.com(?:\/.*)?$/, route => route.fulfill({ status: 200, contentType: 'application/javascript', body: tailwind }));
  try {
    await page.goto(base + 'tests/README.md', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });

    const welcome = page.getByTestId('first-use-overview');
    await welcome.waitFor({ state: 'visible', timeout: 15000 });
    const video = page.getByTestId('first-use-overview-video');
    assert.equal(await video.locator('source').getAttribute('src'), './assets/bill-splitter-operation-overview-v11.mp4?v=20261231-1');
    assert.equal(await video.getAttribute('autoplay'), null, 'the first-use clip waits for the user to tap play');
    assert.equal(await video.getAttribute('preload'), 'none');
    assert.equal(await video.evaluate(node => node.paused), true);
    assert.equal(await page.getByTestId('video-lessons-directory').isVisible(), false, 'the first-use page presents only the overview clip');
    assert.equal(await page.getByTestId('interactive-guide-directory').isVisible(), false);
    assert.match(await welcome.innerText(), /第一次使用|分帳流程/);

    await video.evaluate(node => node.dispatchEvent(new Event('ended')));
    await welcome.waitFor({ state: 'detached', timeout: 5000 });
    await page.getByTestId('copy-prompt-open-google-ai').waitFor({ state: 'visible' });
    assert.equal(await page.evaluate(() => localStorage.getItem('billSplitterFirstVisitVideoHubSeenV1')), '1');

    await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
    await page.getByTestId('copy-prompt-open-google-ai').waitFor({ state: 'visible' });
    assert.equal(await page.getByTestId('first-use-overview').count(), 0, 'the first-use prompt does not return after completion');

    await page.getByTestId('header-action-menu-toggle').click();
    await page.getByTestId('start-tutorial').click();
    await page.getByTestId('tutorial-hub').waitFor({ state: 'visible' });
    assert.equal(await page.getByTestId('operation-video-card').locator('video source').getAttribute('src'), './assets/bill-splitter-operation-overview-v11.mp4?v=20261231-1');
    const asset = await page.request.get(new URL('./assets/bill-splitter-operation-overview-v11.mp4', base).toString());
    assert.equal(asset.status(), 200, 'the replacement clip is served from production assets');
    assert.deepEqual(errors, [], 'first-use video flow caused no browser exceptions');
    console.log('PASS: first-use shows only the overview, video end returns to the app, and tutorial #2 uses the new clip.');
  } finally {
    await context.close();
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });

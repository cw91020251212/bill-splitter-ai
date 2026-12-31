// Run after starting the local static server documented in tests/README.md.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4178/';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(base)) throw new Error('Local-only test.');
const out = process.env.TEST_OUTPUT_DIR || '/tmp/bill-tutorial-qa';
const results = [];
const stages = ['upload', 'manual', 'verify', 'items', 'fee', 'share', 'replies', 'payer', 'currency', 'payment', 'tax-method', 'calculate', 'report', 'report-web', 'report-fallback', 'report-share', 'detail'];
const steps = [1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4];
const selectors = [
  '[data-testid="receipt-source-actions"]', '[data-testid="start-manual"]', '[data-testid="verify-item"]',
  '[data-tutorial-target="item-fields"]', '[data-tutorial-target="fee"]', '[data-tutorial-target="open-claim-share"]',
  '[data-testid="claim-replies"]',
  '[data-tutorial-target="calculation-settings"]', '[data-tutorial-target="currency"]', '[data-testid="payment-methods"]',
  '[data-tutorial-target="tax-method"]', '[data-testid="calculate-split"]', '[data-testid="friend-web-preferred-badge"]',
  '[data-testid="friend-web-intro"]', '[data-testid="report-fallback-toggle"]',
  '[data-testid="summary-report-actions"]', '[data-testid="detail-report-actions"]'
];
const waitStage = (page, stage) => page.waitForFunction(stage => {
  const tutorial = document.querySelector('[data-testid="interactive-tutorial"]');
  return tutorial?.dataset.stage === stage && tutorial.dataset.ready === 'true';
}, stage);
const demo = page => page.locator('[data-tutorial-demo]');
const target = (page, i) => demo(page).locator(selectors[i]);
async function waitForTutorialButton(page) {
  await page.waitForFunction(() => {
    const main = document.querySelector('[data-live-app] main');
    return Boolean(main) && !main.querySelector('[role="status"].fixed');
  });
  const firstVisitHub = page.getByTestId('tutorial-hub');
  if (await firstVisitHub.isVisible()) {
    const firstUseOverview = page.getByTestId('first-use-overview');
    if (await firstUseOverview.isVisible()) await firstUseOverview.getByTestId('first-use-overview-back').click();
    else await page.getByTestId('skip-tutorials').click();
    await firstVisitHub.waitFor({ state: 'detached' });
  }
  const menuToggle = page.getByTestId('header-action-menu-toggle');
  await menuToggle.waitFor({ state: 'visible' });
  await menuToggle.focus();
  if ((await menuToggle.getAttribute('aria-expanded')) !== 'true') {
    await menuToggle.click();
    await page.waitForFunction(() => document.querySelector('[data-testid="header-action-menu-toggle"]')?.getAttribute('aria-expanded') === 'true');
  }
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-testid="start-tutorial"]');
    if (!button || button.disabled || !button.getClientRects().length) return false;
    const style = getComputedStyle(button);
    return style.display !== 'none' && style.visibility === 'visible';
  }, null, { timeout: 30000 });
}
async function advance(page, i) {
  if (i === 5) { await target(page, 5).click(); await waitStage(page, 'replies'); }
  else if (i === 11) { await target(page, 11).click(); await waitStage(page, 'report'); }
  else if (i === 14) { await target(page, 14).click(); await waitStage(page, 'report-share'); }
  else {
    if (i === 7) await target(page, 7).locator('input').first().fill('阿明');
    await page.getByTestId('tutorial-next').click();
    if (i < stages.length - 1) await waitStage(page, stages[i + 1]);
  }
}
async function assertTargetGating(page, i, label) {
  const outside = await page.evaluate(selector => {
    const card = document.querySelector('[data-testid="tutorial-card"]');
    const target = document.querySelector('[data-tutorial-demo] ' + selector);
    const visible = e => !!(e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none');
    return [...document.querySelectorAll('button,a[href],input,select,textarea,[tabindex]')]
      .filter(e => visible(e) && !e.disabled && e.tabIndex >= 0 && !card?.contains(e) && !target?.contains(e))
      .map(e => e.dataset.testid || e.tagName.toLowerCase());
  }, selectors[i]);
  assert.deepEqual(outside, [], label + ': other controls remain keyboard-accessible');
}
async function walkTutorial(page, label) {
  if (await page.getByTestId('tutorial-hub').count()) await page.getByTestId('skip-tutorials').click();
  await page.getByTestId('start-tutorial').click();
  await page.getByTestId('start-interactive-tutorial').click(); await waitStage(page, 'upload');
  for (let i = 0; i < stages.length; i++) {
    await waitStage(page, stages[i]);
    await target(page, i).waitFor({ state: 'visible' });
    assert.equal(await demo(page).locator('main').getAttribute('data-current-step'), String(steps[i]), label + '-' + stages[i] + ': App step');
    assert.equal(await page.getByTestId('tutorial-card').getAttribute('aria-modal'), 'false', label + ': tutorial must be non-modal');
    assert.equal(await demo(page).evaluate(e => e.inert), false, label + ': demo must not be inert');
    assert(await page.getByTestId('tutorial-card').evaluate(e => e.getBoundingClientRect().width <= 340), label + ': tutorial card too wide');
    if (stages[i] === 'report-web' || stages[i] === 'report-fallback') assert.equal(await target(page, 14).getAttribute('aria-expanded'), 'false', label + ': text backups must be collapsed initially');
    const jumpButtons = await page.getByTestId('tutorial-card').locator('button').evaluateAll(bs => bs.filter(b => /(?:step\s*[1-4]|第\s*[一二三四1-4]\s*步)/i.test(b.textContent + ' ' + b.getAttribute('aria-label'))).map(b => b.textContent.trim()));
    assert.deepEqual(jumpButtons, [], label + ': duplicate four-step jump controls');
    await assertTargetGating(page, i, label + '-' + stages[i]);
    if ([0, 6, 10].includes(i)) {
      for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab']) {
        await page.keyboard.press(key);
        assert(await page.evaluate(selector => {
          const active = document.activeElement;
          return document.querySelector('[data-testid="tutorial-card"]')?.contains(active) || document.querySelector('[data-tutorial-demo] ' + selector)?.contains(active);
        }, selectors[i]), label + '-' + stages[i] + ': keyboard focus escaped target/card');
      }
    }
    await advance(page, i);
  }
  await page.getByTestId('interactive-tutorial').waitFor({ state: 'detached' });
}
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const page = await context.newPage(); const errors = [], requests = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (/openrouter\.ai|ntfy\.sh/.test(r.url())) requests.push(r.url().replace(/\?.*/, '')); });
    await page.goto(base, { waitUntil: 'networkidle' }); await waitForTutorialButton(page);
    const before = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])));
    await walkTutorial(page, 'empty-bill');
    assert.deepEqual(await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)]))), before, 'tutorial changed localStorage');
    assert.equal(await page.locator('[data-live-app] main').getAttribute('data-current-step'), '1');
    assert.deepEqual(requests, [], 'tutorial made a business network request'); assert.deepEqual(errors, [], 'browser exceptions');
    results.push({ label: 'empty-bill-17-stop-gating-nonmodal', passed: true }); console.log('PASS empty-bill-17-stop-gating-nonmodal');
    await context.close();

    // Tutorial scripts and OpenRouter screenshots must survive runtime-cache removal.
    const offlineContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const offline = await offlineContext.newPage(); const offlineErrors = [];
    offline.on('pageerror', e => offlineErrors.push(e.message));
    await offline.goto(base, { waitUntil: 'networkidle' }); await waitForTutorialButton(offline);
    await offline.evaluate(async () => { await navigator.serviceWorker.register('./sw.js'); await navigator.serviceWorker.ready; });
    await offline.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await offline.reload({ waitUntil: 'networkidle' }); await waitForTutorialButton(offline); await offline.waitForTimeout(300);
    const precache = await offline.evaluate(async () => {
      const names = await caches.keys(); const shell = await caches.open(names.find(n => n.startsWith('bill-splitter-shell-')));
      const js = await shell.match('./tutorial.js'); const css = await shell.match('./tutorial.css');
      const oldGuide = await shell.match('./openrouter-key-guide.html');
      return { js: js?.status, css: css?.status, oldGuide: oldGuide?.status ?? null };
    });
    assert.deepEqual(precache, { js: 200, css: 200, oldGuide: null });
    await offlineContext.setOffline(true);
    await offline.reload({ waitUntil: 'domcontentloaded' }); await waitForTutorialButton(offline);
    await walkTutorial(offline, 'offline');
    await waitForTutorialButton(offline);
    await offline.getByTestId('start-tutorial').click();
    await offline.getByTestId('tutorial-hub').waitFor({ state: 'visible' });
    assert.equal(await offline.getByTestId('tutorial-openrouter-video').getAttribute('preload'), 'none');
    assert.equal(await offline.getByTestId('tutorial-operation-video').getAttribute('preload'), 'none');
    await offline.getByTestId('skip-tutorials').click();
    assert.deepEqual(offlineErrors, [], 'offline browser exceptions');
    results.push({ label: 'registered-SW-offline-video-hub-is-optional', passed: true }); console.log('PASS registered-SW-offline-video-hub-is-optional');
    await offlineContext.close();
    fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'safety-results.json'), JSON.stringify({ passed: true, cases: results }, null, 2) + '\n');
  } finally { await browser.close(); }
})().catch(e => { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'safety-results.json'), JSON.stringify({ passed: false, cases: results, error: e.stack }, null, 2) + '\n'); console.error(e); process.exit(1); });

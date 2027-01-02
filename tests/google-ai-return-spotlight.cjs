'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4178/';
const screenshotDir = process.env.GUIDE_SCREENSHOT_DIR || '';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(base)) throw new Error('Local server only');

async function capture(page, filename) {
  if (!screenshotDir) return;
  fs.mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({ path: path.join(screenshotDir, filename), fullPage: false });
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  try {
    await context.route('https://gemini.google.com/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Gemini test</title>' }));
    await page.goto(new URL('tests/README.md', base).toString(), { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      localStorage.clear(); sessionStorage.clear();
      localStorage.setItem('billSplitterFirstVisitVideoHubSeenV1', '1');
      localStorage.setItem('billSplitterLanguage', 'zh-HK');
      localStorage.setItem('billSplitterHistory', '[]');
    });
    await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
    await page.getByTestId('copy-prompt-open-google-ai').click();
    const popupPromise = page.waitForEvent('popup');
    await page.getByTestId('google-ai-guide-continue').click();
    const popup = await popupPromise;
    await popup.waitForLoadState('domcontentloaded');
    await page.bringToFront();
    // Headless Chromium does not always emit a native focus transition when
    // bringing the opener forward, so simulate the event Android returns with.
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));

    const backdrop = page.getByTestId('external-ai-action-backdrop');
    await backdrop.waitFor({ state: 'visible', timeout: 5000 });
    const pasteField = page.getByTestId('receipt-text-draft');
    await page.waitForFunction(() => document.activeElement === document.querySelector('[data-testid="receipt-text-draft"]'), null, { timeout: 3000 });
    assert.equal(await pasteField.evaluate(node => document.activeElement === node), true, 'the answer field receives focus on return');
    assert.match(await pasteField.getAttribute('class'), /external-ai-action-target/, 'the paste field is above the dim layer');
    assert.equal(await page.getByTestId('submit-receipt-text').evaluate(node => node.classList.contains('external-ai-action-target')), false, 'the submit button is not highlighted before an answer is pasted');
    assert.equal(await backdrop.evaluate(node => getComputedStyle(node).backgroundColor), 'rgba(15, 23, 42, 0.46)', 'the rest of the screen is gently dimmed');
    assert.equal(await pasteField.evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(255, 255, 255)', 'the paste field remains bright');
    assert.equal(await pasteField.evaluate(node => getComputedStyle(node).borderTopWidth), '3px', 'the paste field has a clear outline');
    await capture(page, '02-step1-returned-paste.png');

    await pasteField.fill('{"items":[],"adjustments":[],"taxTotal":0,"taxNote":"","currency":"HKD","date":null,"receiptTotal":0}');
    assert.equal(await page.getByTestId('submit-receipt-text').evaluate(node => node.classList.contains('external-ai-action-target')), true, 'after pasting, the next action becomes highlighted');
    await capture(page, '03-step1-returned-process.png');
    console.log('PASS: returning from Gemini focuses and highlights only the paste field; pasted text then highlights Process.');
    await popup.close();
  } finally { await context.close(); await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });

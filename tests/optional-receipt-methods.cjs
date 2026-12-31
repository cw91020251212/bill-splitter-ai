'use strict';

const assert = require('node:assert/strict');
const { URL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:4178/');
if (!['127.0.0.1', 'localhost'].includes(base.hostname)) {
  throw new Error('This test only runs against a local server.');
}

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await page.goto(new URL('tests/README.md', base).toString(), { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
      localStorage.setItem('billSplitterFirstVisitVideoHubSeenV1', '1');
      localStorage.setItem('billSplitterLanguage', 'zh-HK');
      localStorage.setItem('billSplitterHistory', '[]');
      localStorage.setItem('billSplitterUiDisclosureV1.receipt-ai-import-r133', 'closed');
    });
    await page.goto(base.toString(), { waitUntil: 'networkidle', timeout: 60000 });
    await page.getByTestId('copy-prompt-open-google-ai').waitFor({ state: 'visible', timeout: 60000 });

    assert.equal((await page.getByTestId('step-one-methods-intro').innerText()).trim(), '以下3種方法處理單據：', 'the original three-method introduction is restored');
    assert.equal(await page.getByTestId('step-one-method-count').innerText(), '3', 'the original highlighted method count is restored');
    const photoToggle = page.getByTestId('toggle-photo-method');
    const manualToggle = page.getByTestId('toggle-manual-method');
    assert.equal(await photoToggle.getAttribute('aria-expanded'), 'false', 'photo/API method starts collapsed');
    assert.equal(await manualToggle.getAttribute('aria-expanded'), 'false', 'manual method starts collapsed');
    assert.equal(await page.getByTestId('receipt-ocr-file-input').isVisible().catch(() => false), false, 'photo scanner is hidden by default');
    assert.equal(await page.getByTestId('open-free-key-settings').isVisible().catch(() => false), false, 'API Key settings are hidden by default');
    assert.equal(await page.getByTestId('start-manual').isVisible().catch(() => false), false, 'manual-entry action is hidden by default');
    assert.equal(await page.getByTestId('copy-prompt-open-google-ai').isVisible(), true, 'Gemini remains the visible main path');
    const geminiToggle = page.getByTestId('toggle-receipt-text-import');
    assert.equal(await geminiToggle.getAttribute('aria-expanded'), 'true', 'the sole default path uses the full available area');
    assert.equal(await page.getByTestId('receipt-text-import-content').isVisible(), true, 'Gemini return/import controls are shown by default');
    assert.equal(await page.getByTestId('receipt-text-draft').isVisible(), true, 'the paste field is immediately available');
    assert.equal(await page.getByTestId('google-ai-guide').count(), 0, 'the guide remains closed until the green Gemini button is tapped');
    assert.match(await page.getByTestId('optional-methods').innerText(), /其他方法（可選）/);
    assert.equal(await page.getByTestId('method-badge-photo').innerText(), '2', 'photo entry uses a circled 2');
    assert.equal(await page.getByTestId('method-badge-manual').innerText(), '3', 'manual entry uses a circled 3');

    await page.getByTestId('method-badge-photo').click();
    assert.equal(await photoToggle.getAttribute('aria-expanded'), 'true', 'tapping the circled 2 opens only photo/API');
    assert.equal(await page.getByTestId('receipt-camera').isVisible(), true, 'photo actions appear when method 2 opens');
    assert.equal(await page.getByTestId('open-free-key-settings').isVisible(), true, 'API Key card is inside method 2');
    assert.equal(await manualToggle.getAttribute('aria-expanded'), 'false', 'opening method 2 does not open method 3');
    assert.equal(await page.getByTestId('start-manual').isVisible().catch(() => false), false, 'manual action stays hidden while method 3 is closed');
    await manualToggle.click();
    assert.equal(await photoToggle.getAttribute('aria-expanded'), 'true', 'opening method 3 does not close method 2');
    assert.equal(await page.getByTestId('start-manual').isVisible(), true, 'both methods can be open together');
    await manualToggle.click();
    await photoToggle.click();
    assert.equal(await photoToggle.getAttribute('aria-expanded'), 'false', 'method 2 can be collapsed again');
    assert.equal(await page.getByTestId('receipt-camera').isVisible().catch(() => false), false, 'photo actions hide after method 2 closes');

    await page.getByTestId('method-badge-manual').click();
    assert.equal(await manualToggle.getAttribute('aria-expanded'), 'true', 'tapping the circled 3 opens method 3');
    assert.equal(await page.getByTestId('start-manual').isVisible(), true, 'manual-entry action appears when method 3 opens');
    assert.equal(await photoToggle.getAttribute('aria-expanded'), 'false', 'opening method 3 does not open method 2');
    await manualToggle.click();
    assert.equal(await manualToggle.getAttribute('aria-expanded'), 'false', 'method 3 can be collapsed again');
    assert.equal(await page.getByTestId('start-manual').isVisible().catch(() => false), false, 'manual action hides after method 3 closes');

    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await photoToggle.click();
      await manualToggle.click();
      const overflow = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
      assert(overflow.document <= width && overflow.body <= width, `expanded optional methods fit ${width}px: ${JSON.stringify(overflow)}`);
      await manualToggle.click();
      await photoToggle.click();
    }
    console.log('PASS: Gemini is primary; method 2 and 3 start closed, open independently from the numbered entries, and close again.');
    await page.close();
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });

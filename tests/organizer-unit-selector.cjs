'use strict';
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || '/tmp/cue-bill-splitter-playwright/node_modules/playwright');
const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:4192/');
const isLocal = ['127.0.0.1', 'localhost'].includes(base.hostname) && base.protocol === 'http:';
const isOriginalPagesSite = base.href === 'https://cw91020251212.github.io/bill-splitter-ai/';
if (!isLocal && !isOriginalPagesSite) throw new Error('This test only allows the local app or the original GitHub Pages site.');
const cdns = [
  'https://cdn.tailwindcss.com',
  'https://unpkg.com/react@18/umd/react.production.min.js',
  'https://unpkg.com/react-dom@18/umd/react-dom.production.min.js',
  'https://unpkg.com/@babel/standalone/babel.min.js'
];
const runtimes = new Map(cdns.map(url => {
  const parsed = new URL(url);
  return [`${parsed.origin}${parsed.pathname}`, execFileSync('curl', ['--fail', '--location', '--silent', '--show-error', '--max-time', '90', url], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 })];
}));
const expectedUnits = ['份', '杯', '碗', '件', '碟', '瓶', '罐', '包', '串'];
const apiOrigin = 'https://bill-splitter-share.cw9102025.workers.dev';
const sessionId = 'Q'.repeat(22);
const writeToken = 'W'.repeat(43);
const apiRequests = [];
const receipt = {
  items: [{ name: 'QA 單位選單', nameEn: 'QA unit menu', original: 'QA', price: 12, qty: 1, totalQty: 4, unit: '盒', total: 48 }],
  adjustments: [], taxTotal: 0, taxNote: '', currency: 'HKD', date: null, receiptTotal: 48
};

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE || '/usr/bin/chromium', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await context.addInitScript(() => localStorage.setItem('billSplitterFirstVisitVideoHubSeenV1', '1'));
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const runtimeKey = `${url.origin}${url.pathname}`;
      if (runtimes.has(runtimeKey)) return route.fulfill({ status: 200, contentType: 'text/javascript', body: runtimes.get(runtimeKey) });
      if (url.origin === apiOrigin && url.pathname.startsWith('/api/shares')) {
        apiRequests.push({ method: request.method(), path: url.pathname });
        if (request.method() === 'POST' && url.pathname === '/api/shares/sessions') {
          const now = new Date();
          return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: sessionId, writeToken, createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + 86400000).toISOString(), claimSecurity: 'password' }) });
        }
        if (request.method() === 'POST' && url.pathname.endsWith('/claims/setup')) {
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ enabled: true, claimSecurity: 'password', members: [], cursor: 0 }) });
        }
        const isSession = /^\/api\/shares\/[A-Za-z0-9_-]{22}$/.test(url.pathname);
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: isSession ? 'pending' : 'ready', resultRevision: 0, expiresAt: new Date(Date.now() + 86400000).toISOString(), serverNow: new Date().toISOString(), updates: [], claims: [], members: [], enabled: true, claimSecurity: 'password', cursor: 0 }) });
      }
      if (url.origin === base.origin) return route.continue();
      return route.abort();
    });

    await page.goto(new URL('tests/README.md', base).href, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
      localStorage.setItem('billSplitterFirstVisitVideoHubSeenV1', '1');
      localStorage.setItem('billSplitterLanguage', 'zh-HK');
      localStorage.setItem('billSplitterHistory', '[]');
    });
    await page.goto(base.href, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('toggle-receipt-text-import').waitFor({ state: 'visible' });
    const importToggle = page.getByTestId('toggle-receipt-text-import');
    if (await importToggle.getAttribute('aria-expanded') !== 'true') await importToggle.click();
    await page.getByTestId('receipt-text-draft').fill(JSON.stringify(receipt));
    await page.getByTestId('submit-receipt-text').click();
    await page.waitForFunction(() => document.querySelector('[data-live-app] main')?.dataset.currentStep === '2');
    assert.equal(await page.getByTestId('verify-item').count(), 1, 'synthetic AI result reaches the organizer review list');
    await page.getByTestId('edit-item').first().click();

    const unitSelect = page.locator('select[id$="-unit"]');
    assert.equal(await unitSelect.count(), 1, 'the expanded AI-result editor uses a select for the unit');
    const selector = unitSelect.first();
    assert.equal(await selector.evaluate(element => element.tagName), 'SELECT');
    const choices = await selector.locator('option').evaluateAll(options => options.map(option => ({ value: option.value, text: option.textContent.trim() })));
    assert.equal(choices[0].value, '', 'the existing unit can remain empty');
    for (const unit of expectedUnits) assert(choices.some(option => option.text === unit), `the organizer menu includes the complete friend-page unit ${unit}`);
    assert(choices.some(option => option.value === '盒' && option.text.includes('盒')), 'an existing AI custom unit remains selectable until the organizer changes it');

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth);
      const layout = await selector.evaluate(element => ({ width: Math.round(element.getBoundingClientRect().width), right: Math.round(element.getBoundingClientRect().right), viewport: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
      assert(layout.width >= 200 && layout.right <= width && layout.scrollWidth <= width, `${width}px organizer editor has a usable unit selector without horizontal overflow (${JSON.stringify(layout)})`);
    }

    await selector.selectOption('串');
    await page.waitForFunction(() => {
      const draft = JSON.parse(localStorage.getItem('billSplitterActiveDraftV1') || 'null');
      const item = draft?.data?.items?.[0];
      return item && String(item.unit) === '串' && Number(item.totalQty) === 4;
    });
    const storedItem = await page.evaluate(() => JSON.parse(localStorage.getItem('billSplitterActiveDraftV1')).data.items[0]);
    assert.deepEqual({ price: Number(storedItem.price), qty: Number(storedItem.qty), total: Number(storedItem.total) }, { price: 12, qty: 1, total: 48 }, 'unit selection does not change pricing or split inputs');
    await page.getByTestId('go-to-payer').click();
    await page.waitForFunction(() => document.querySelector('[data-live-app] main')?.dataset.currentStep === '3');
    await page.locator('.step-nav button[data-step="2"]').click();
    await page.waitForFunction(() => document.querySelector('[data-live-app] main')?.dataset.currentStep === '2');
    const returnedUnitSelect = page.locator('select[id$="-unit"]');
    if (!(await returnedUnitSelect.count())) await page.getByTestId('edit-item').first().click();
    assert.equal(await returnedUnitSelect.inputValue(), '串', 'the selected unit survives leaving and returning to item review');
    assert.equal(await page.locator('[data-testid="item-qty"]').first().inputValue(), '4', 'the AI total quantity remains unchanged');

    await page.getByTestId('claim-activity-name').fill('QA 單位選單連結');
    await page.getByTestId('copy-friend-claim-link').click();
    await page.waitForFunction(() => Boolean(document.querySelector('[data-testid="claim-link-actions"]')?.dataset.claimLink));
    const link = await page.getByTestId('claim-link-actions').getAttribute('data-claim-link');
    const encodedData = new URLSearchParams(new URL(link).hash.slice(1)).get('data');
    assert(encodedData, 'the generated friend link contains item data');
    const linkedItems = JSON.parse(Buffer.from(encodedData, 'base64url').toString('utf8'));
    assert.equal(linkedItems[0].unit, '串', 'the generated friend link carries the selected unit');
    assert.equal(linkedItems[0].totalQty, 4, 'the generated friend link carries the original total quantity');
    assert.equal(apiRequests.filter(request => request.method === 'POST' && request.path === '/api/shares/sessions').length, 1, 'share session creation is intercepted locally');
    await page.goto(link, { waitUntil: 'domcontentloaded' });
    await page.locator('#claim-content').waitFor({ state: 'visible' });
    const friendUnits = await page.locator('.item-card .unit-select option').evaluateAll(options => options.map(option => option.textContent.trim()).filter(Boolean));
    assert.deepEqual(friendUnits, expectedUnits, 'friends retain the same complete unit menu after receiving the generated link');
    assert.deepEqual(pageErrors, [], `no browser errors: ${pageErrors.join('; ')}`);
    console.log('PASS organizer unit menu: nine shared units, existing custom value preserved, mobile layout, saved quantity/unit, generated link payload');
    await context.close();
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });

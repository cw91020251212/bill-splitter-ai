// Run against a local static server only. Covers default-on contextual guidance,
// its four-step bill flow, and the persisted Settings toggle on a phone viewport.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4220/';
const CHROMIUM_EXECUTABLE = process.env.CHROMIUM_EXECUTABLE || '/usr/bin/chromium';
const GUIDE_KEY = 'billSplitterUiDisclosureV1.interactive-guide-r1';

async function makePage(browser) {
  const context = await browser.newContext({ viewport: { width: 320, height: 700 } });
  await context.addInitScript(() => {
    localStorage.setItem('billSplitterFirstVisitVideoHubSeenV1', '1');
    localStorage.setItem('billSplitterLanguage', 'zh-HK');
  });
  const page = await context.newPage();
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-current-step="1"]').waitFor({ timeout: 20000 });
  return { context, page };
}

async function openSettings(page) {
  await page.getByTestId('header-action-menu-toggle').click();
  await page.getByTestId('header-settings-button').click();
  await page.getByTestId('interactive-guide-toggle').waitFor({ state: 'visible' });
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
  try {
    const flow = await makePage(browser);
    const { page } = flow;
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));

    const guide = page.getByTestId('interactive-guide');
    assert.equal(await guide.count(), 1, 'workflow guidance should be on by default without a saved preference');
    assert.equal(await page.getByTestId('status-compact-region').count(), 1, 'the existing status region must remain available when guidance is enabled');
    assert.equal(await guide.getAttribute('data-step'), '1');
    assert.match(await guide.innerText(), /讀取單據|上載單據|手動輸入/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'the guide must fit a 320px phone');
    const action = page.getByTestId('interactive-guide-action');
    const actionBox = await action.boundingBox();
    assert.ok(actionBox && actionBox.height >= 44, 'the guide action must be touch-sized');

    await action.click();
    await page.locator('[data-current-step="2"]').waitFor();
    assert.equal(await guide.getAttribute('data-step'), '2', 'guidance should follow the live second step');
    await page.getByTestId('item-name').first().fill('合成奶茶');
    await page.getByTestId('item-price').first().fill('30');
    await page.getByTestId('enable-manual-claim-entry').click();
    await page.getByTestId('claim-replies').fill('姓名：阿明\n01 = 1');
    await page.getByTestId('go-to-payer').click();
    await page.locator('[data-current-step="3"]').waitFor();
    assert.equal(await guide.getAttribute('data-step'), '3', 'guidance should follow the live third step');
    await page.locator('#payer-name').fill('主辦人');
    await page.getByTestId('calculate-split').click();
    await page.locator('[data-testid="results-step"]').waitFor();
    assert.equal(await guide.getAttribute('data-step'), '4', 'guidance should follow the live results step');
    assert.deepEqual(errors, [], 'the guided bill flow should not raise browser errors');
    await flow.context.close();

    const settings = await makePage(browser);
    const settingsPage = settings.page;
    await openSettings(settingsPage);
    const toggle = settingsPage.getByTestId('interactive-guide-toggle');
    assert.equal(await toggle.isChecked(), true, 'Settings should show guidance enabled by default');
    await toggle.uncheck();
    assert.equal(await settingsPage.evaluate(key => localStorage.getItem(key), GUIDE_KEY), 'closed');
    await settingsPage.getByRole('button', { name: '返回系統' }).click();
    await settingsPage.reload({ waitUntil: 'domcontentloaded' });
    await settingsPage.locator('[data-current-step="1"]').waitFor();
    assert.equal(await settingsPage.getByTestId('interactive-guide').count(), 0, 'disabled guidance should stay hidden after reload');

    await openSettings(settingsPage);
    await settingsPage.getByTestId('interactive-guide-toggle').check();
    assert.equal(await settingsPage.evaluate(key => localStorage.getItem(key), GUIDE_KEY), 'open');
    await settingsPage.getByRole('button', { name: '返回系統' }).click();
    await settingsPage.reload({ waitUntil: 'domcontentloaded' });
    await settingsPage.locator('[data-current-step="1"]').waitFor();
    assert.equal(await settingsPage.getByTestId('interactive-guide').count(), 1, 're-enabled guidance should stay on after reload');
    await settings.context.close();
  } finally {
    await browser.close();
  }
  console.log('interactive-guide: default-on, all four workflow steps, 320px phone layout, and persisted off/on Settings choice passed');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

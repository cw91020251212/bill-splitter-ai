// Run against a local static server only. Verifies the spotlight follows real user actions
// through the bill workflow, remains usable at phone widths, and respects the saved Settings toggle.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4220/';
const CHROMIUM_EXECUTABLE = process.env.CHROMIUM_EXECUTABLE || '/usr/bin/chromium';
const GUIDE_KEY = 'billSplitterUiDisclosureV1.interactive-guide-r1';
const SCREENSHOT_DIR = process.env.GUIDE_SCREENSHOT_DIR || '';
const IMPORT_SCREENSHOT_DIR = process.env.IMPORT_SCREENSHOT_DIR || SCREENSHOT_DIR;

async function makePage(browser, viewport = { width: 320, height: 700 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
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

async function expectTarget(page, stage, target) {
  const guide = page.getByTestId('interactive-guide');
  await page.waitForFunction(({ stage, target }) => {
    const node = document.querySelector('[data-testid="interactive-guide"]');
    return node?.getAttribute('data-stage') === stage && node?.getAttribute('data-target') === target
      && document.querySelector('[data-testid="interactive-guide-spotlight"]')?.getAttribute('data-target') === target;
  }, { stage, target }, { timeout: 5000 });
  await page.waitForFunction(() => {
    const guide = document.querySelector('[data-testid="interactive-guide"]');
    const focus = document.querySelector('[data-testid="interactive-guide-spotlight"]');
    const control = guide?.getAttribute('data-selector') && document.querySelector(guide.getAttribute('data-selector'));
    if (!focus || !control) return false;
    const frameRect = focus.getBoundingClientRect();
    const controlRect = control.getBoundingClientRect();
    return Math.abs(frameRect.top - (controlRect.top - 5)) < 2
      && Math.abs(frameRect.left - (controlRect.left - 5)) < 2
      && Math.abs(frameRect.width - (controlRect.width + 10)) < 2
      && Math.abs(frameRect.height - (controlRect.height + 10)) < 2;
  }, null, { timeout: 5000 });
  assert.equal(await guide.getAttribute('data-target'), target, `the ${stage} prompt must spotlight its live target`);
}

async function capture(page, filename, directory = SCREENSHOT_DIR) {
  if (!directory) return;
  fs.mkdirSync(directory, { recursive: true });
  await page.screenshot({ path: path.join(directory, filename), fullPage: false });
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
  try {
    const flow = await makePage(browser, { width: 390, height: 844 });
    const { page } = flow;
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));

    const guide = page.getByTestId('interactive-guide');
    assert.equal(await guide.count(), 1, 'the visual guide should be on by default');
    assert.equal(await page.getByTestId('interactive-guide-progress').count(), 0, 'the spotlight does not duplicate the app’s native four-step navigation');
    assert.equal(await page.locator('.step-nav').count(), 1, 'the native four-step navigation remains the only step bar');
    assert.equal(await page.getByTestId('status-compact-region').count(), 1, 'the existing status region must remain available');
    assert.doesNotMatch(await page.getByTestId('status-compact-region').innerText(), /請上傳單據照片|或手動建立項目/, 'the active Gemini guide hides the unrelated legacy receipt prompt');
    await page.getByTestId('status-bar-toggle').focus();
    await page.getByTestId('status-bar-toggle').press('Enter');
    const firstNotices = page.getByTestId('status-detail-dialog');
    await firstNotices.waitFor({ state: 'visible' });
    assert.doesNotMatch(await firstNotices.innerText(), /請上傳單據照片|或手動建立項目/, 'opening notices must not restore conflicting receipt instructions');
    await page.getByTestId('close-status-details').click();
    await expectTarget(page, 'gemini-start', 'copy-prompt-open-google-ai');
    assert.equal(await guide.getAttribute('data-step'), '1');
    assert.equal(await page.getByTestId('interactive-guide-copy').innerText(), '先按「開始用 Gemini 讀收據」；完成後返回貼上回答。');
    const focus = page.getByTestId('interactive-guide-spotlight');
    const focusBox = await focus.boundingBox();
    assert.ok(focusBox && focusBox.width >= 200 && focusBox.height >= 40, 'the Gemini start button should be enclosed by a visible focus frame');
    assert.match(await focus.evaluate(node => getComputedStyle(node).boxShadow), /rgba\(18, 28, 37, 0\.58\) 0px 0px 0px \d+px/, 'the focus frame should darken the surrounding page');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'the guide must fit a 390px phone');
    await capture(page, '01-step1-empty-gemini-start.png');

    const prefilled = await makePage(browser, { width: 390, height: 844 });
    const prefilledDraft = {
      schema: 1,
      assetRevision: 0,
      hasAssets: false,
      data: { step: 1, items: [], receiptTextDraft: '{"items":[{"name":"奶茶","price":18}]}', showReceiptTextImport: true }
    };
    await prefilled.page.addInitScript(value => localStorage.setItem('billSplitterActiveDraftV1', JSON.stringify(value)), prefilledDraft);
    await prefilled.page.reload({ waitUntil: 'domcontentloaded' });
    await prefilled.page.waitForFunction(() => document.querySelector('[data-testid="receipt-text-draft"]')?.value.includes('奶茶'));
    await expectTarget(prefilled.page, 'receipt-submit', 'submit-receipt-text');
    assert.equal(await prefilled.page.getByTestId('receipt-text-draft').inputValue(), '{"items":[{"name":"奶茶","price":18}]}', 'a saved answer must be preserved without asking the user to paste it again');
    assert.equal(await prefilled.page.getByTestId('interactive-guide-copy').innerText(), '已有回答，直接按「整理這段文字」，毋須再輸入。');
    assert.doesNotMatch(await prefilled.page.getByTestId('status-compact-region').innerText(), /請上傳單據照片|或手動建立項目/, 'the saved-answer state hides unrelated legacy receipt advice');
    await capture(prefilled.page, '01b-step1-prefilled-process.png', IMPORT_SCREENSHOT_DIR);
    await prefilled.page.getByTestId('submit-receipt-text').click();
    await prefilled.page.locator('[data-current-step="2"]').waitFor({ timeout: 30000 });
    await prefilled.page.getByTestId('verify-item').first().waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await prefilled.page.getByTestId('verify-item').count(), 1, 'processing the saved answer creates one review item');
    assert.match(await prefilled.page.getByTestId('verify-item').first().innerText(), /奶茶/);
    assert.match(await prefilled.page.getByTestId('verify-item').first().innerText(), /18(?:\.00)?/);
    assert.equal(await prefilled.page.getByTestId('ai-import-bill-photo-reminder').isVisible(), true, 'a bill photo may be offered after AI import');
    assert.match(await prefilled.page.getByTestId('ai-import-bill-photo-reminder').innerText(), /圖片為選填/);
    assert.match(await prefilled.page.getByTestId('ai-import-bill-photo-reminder').innerText(), /毋須附圖.*計算/);
    assert.match(await prefilled.page.getByTestId('attach-receipt-image').innerText(), /選填.*加入帳單圖/);
    assert.equal(await prefilled.page.locator('[data-testid="items-step"] [data-testid="receipt-attachment-status"]').count(), 0, 'the imported bill has no photo attached');
    await prefilled.page.getByTestId('edit-item').first().click();
    assert.equal(await prefilled.page.getByTestId('item-name').first().inputValue(), '奶茶', 'the item editor preserves the name from the answer');
    assert.equal(await prefilled.page.getByTestId('item-price').first().inputValue(), '18', 'the item editor preserves the price from the answer');
    await expectTarget(prefilled.page, 'recognized-item-ready', 'item-name');
    const savedNameBox = await prefilled.page.getByTestId('item-name').first().boundingBox();
    const savedPriceBox = await prefilled.page.getByTestId('item-price').first().boundingBox();
    assert.ok(savedNameBox && savedPriceBox && savedNameBox.y >= 0 && savedPriceBox.y >= 0 && savedPriceBox.y + savedPriceBox.height <= 844, 'the step-2 screenshot must show the preserved name and price together');
    assert.equal(await prefilled.page.getByTestId('interactive-guide-copy').innerText(), '項目名稱和單價已保留；毋須重輸。');
    assert.doesNotMatch(await prefilled.page.getByTestId('interactive-guide-copy').innerText(), /按|點|tap|press|下一步|開始認帳/i, 'the saved-data confirmation does not instruct an unhighlighted app action');
    assert.doesNotMatch(await prefilled.page.getByTestId('interactive-guide-copy').innerText(), /單位|unit/i, 'the first-use guide does not teach optional units');
    await capture(prefilled.page, '01c-step2-item-editor-milk-tea-18.png', IMPORT_SCREENSHOT_DIR);
    await prefilled.page.getByTestId('interactive-guide-next').click();
    await expectTarget(prefilled.page, 'recognized-item-continue', 'go-to-payer');
    assert.equal((await prefilled.page.getByTestId('go-to-payer').innerText()).trim(), '下一步', 'the highlighted action text must match the actual button');
    assert.equal(await prefilled.page.getByTestId('interactive-guide-copy').innerText(), '按「下一步」繼續。');
    assert.doesNotMatch(await prefilled.page.getByTestId('status-compact-region').innerText(), /尚未收到朋友的認帳|先分享連結/, 'the continuing guide does not imply link sharing is mandatory');
    await capture(prefilled.page, '01d-step2-next-button.png', IMPORT_SCREENSHOT_DIR);
    await prefilled.page.getByTestId('status-bar-toggle').focus();
    await prefilled.page.getByTestId('status-bar-toggle').press('Enter');
    await prefilled.page.getByTestId('status-detail-dialog').waitFor({ state: 'visible' });
    assert.doesNotMatch(await prefilled.page.getByTestId('status-detail-dialog').innerText(), /先分享連結|Share the link first/, 'opening notices must not make sharing a mandatory step');
    await prefilled.page.getByTestId('close-status-details').click();
    await prefilled.page.getByTestId('go-to-payer').click();
    await prefilled.page.locator('[data-current-step="3"]').waitFor();
    await prefilled.page.locator('#payer-name').fill('主辦人');
    await expectTarget(prefilled.page, 'calculation-fix', 'interactive-guide-action');
    assert.match(await prefilled.page.getByTestId('status-compact-region').innerText(), /未有有效認領/, 'a genuine missing-claim error remains visible at calculation');
    assert.equal(await prefilled.page.getByTestId('interactive-guide-action').isVisible(), true, 'the guide can direct users back to fix missing claims');
    await prefilled.context.close();

    // Choose the real manual-entry alternative; no simulated app actions or network calls.
    await page.getByTestId('toggle-manual-method').click();
    await expectTarget(page, 'manual-start', 'start-manual');
    assert.equal(await page.getByTestId('interactive-guide-copy').innerText(), '按「手動輸入項目」開始。');
    await page.getByTestId('start-manual').click();
    await page.locator('[data-current-step="2"]').waitFor();
    await expectTarget(page, 'item-name-needed', 'item-name');
    assert.equal(await page.getByTestId('interactive-guide-copy').innerText(), '補上第 01 項名稱。');
    assert.doesNotMatch(await page.getByTestId('interactive-guide-copy').innerText(), /單位|unit/i);
    await capture(page, '02-step2-missing-name.png');

    await page.getByTestId('item-name').first().fill('合成奶茶');
    await expectTarget(page, 'item-price-needed', 'item-price');
    assert.equal(await page.getByTestId('interactive-guide-copy').innerText(), '補上第 01 項單價；名稱已保留。');
    await page.getByTestId('item-price').first().fill('30');
    await expectTarget(page, 'manual-claims-start', 'enable-manual-claim-entry');
    assert.equal(await page.getByTestId('interactive-guide-copy').innerText(), '直接手動輸入認帳；毋須先分享連結。');
    await page.getByTestId('enable-manual-claim-entry').click();
    await expectTarget(page, 'manual-claims-input', 'claim-replies');
    assert.equal(await page.getByTestId('interactive-guide-copy').innerText(), '輸入朋友姓名和認領項目；毋須先分享連結，再按「下一步」。');
    await capture(page, '03-step2-claims-input.png');

    await page.getByTestId('claim-replies').fill('姓名：阿明\n01 = 1');
    await expectTarget(page, 'step2-next', 'go-to-payer');
    assert.equal(await page.getByTestId('interactive-guide-copy').innerText(), '核對項目後按「下一步」。');
    await page.getByTestId('go-to-payer').click();
    await page.locator('[data-current-step="3"]').waitFor();
    await expectTarget(page, 'payer', 'payer-name');
    assert.equal(await page.getByTestId('interactive-guide-copy').innerText(), '輸入先替大家付款的人。');
    await capture(page, '04-step3-payer.png');

    await page.locator('#payer-name').fill('主辦人');
    await expectTarget(page, 'calculate', 'calculate-split');
    assert.equal(await page.getByTestId('interactive-guide-copy').innerText(), '按「計算」看分帳結果。');
    await capture(page, '05-step3-calculate.png');
    await page.getByTestId('calculate-split').click();
    await page.locator('[data-testid="results-step"]').waitFor();
    await expectTarget(page, 'results', 'settlement-summary');
    assert.equal(await page.getByTestId('interactive-guide-copy').innerText(), '查看總額和每人應付金額。');
    assert.equal(await page.getByTestId('interactive-guide').getAttribute('data-step'), '4');
    assert.doesNotMatch(await page.getByTestId('status-compact-region').innerText(), /分享／儲存|Share \/ save/, 'the first-use guide does not promote optional sharing or saving after calculation');
    await capture(page, '06-step4-results.png');

    await page.setViewportSize({ width: 320, height: 700 });
    await page.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'the complete workflow guide must not overflow a 320px phone');
    assert.deepEqual(errors, [], 'the guided bill flow should not raise browser errors');
    await flow.context.close();

    const multiple = await makePage(browser, { width: 390, height: 844 });
    await multiple.page.getByTestId('toggle-manual-method').click();
    await multiple.page.getByTestId('start-manual').click();
    await multiple.page.getByTestId('item-name').nth(0).fill('合成奶茶');
    await multiple.page.getByTestId('item-price').nth(0).fill('30');
    await multiple.page.getByTestId('add-item').click();
    await expectTarget(multiple.page, 'item-name-needed', 'item-name');
    const secondName = multiple.page.getByTestId('item-name').nth(1);
    assert.equal(await multiple.page.getByTestId('interactive-guide').getAttribute('data-selector'), `#${await secondName.getAttribute('id')}`, 'the first missing item name, not the completed first row, receives the spotlight');
    assert.match(await multiple.page.getByTestId('interactive-guide-copy').innerText(), /第\s*02\s*項|item\s*#?2/i, 'the prompt identifies which required item is blank');
    await secondName.fill('合成薯條');
    await expectTarget(multiple.page, 'item-price-needed', 'item-price');
    const secondPrice = multiple.page.getByTestId('item-price').nth(1);
    assert.equal(await multiple.page.getByTestId('interactive-guide').getAttribute('data-selector'), `#${await secondPrice.getAttribute('id')}`, 'after entering the name, the guide moves to that same item’s missing price');
    await secondPrice.fill('20');
    await multiple.page.getByTestId('go-to-payer').click();
    await multiple.page.locator('[data-current-step="3"]').waitFor();
    await multiple.page.locator('#payer-name').fill('主辦人');
    await multiple.page.getByTestId('calculate-split').click();
    await multiple.page.locator('[data-current-step="2"]').waitFor();
    await multiple.page.getByTestId('step-error').waitFor();
    await expectTarget(multiple.page, 'missing-claims', 'enable-manual-claim-entry');
    assert.match(await multiple.page.getByTestId('step-error').innerText(), /未收到可用認帳/);
    assert.match(await multiple.page.getByTestId('interactive-guide-copy').innerText(), /毋須先分享連結|without sharing/i, 'a missing-claims recovery prompt offers manual entry without requiring a link');
    await multiple.page.getByTestId('enable-manual-claim-entry').click();
    await expectTarget(multiple.page, 'manual-claims-input', 'claim-replies');
    assert.match(await multiple.page.getByTestId('interactive-guide-copy').innerText(), /毋須.*連結|不必.*連結|no link/i, 'manual replies remain a complete alternative to sharing');
    await multiple.context.close();

    const settings = await makePage(browser);
    const settingsPage = settings.page;
    await openSettings(settingsPage);
    const toggle = settingsPage.getByTestId('interactive-guide-toggle');
    assert.equal(await toggle.isChecked(), true, 'Settings should show guidance enabled by default');
    await toggle.uncheck();
    assert.equal(await settingsPage.evaluate(key => localStorage.getItem(key), GUIDE_KEY), 'closed');
    assert.equal(await settingsPage.getByTestId('interactive-guide').count(), 0, 'turning off guidance must remove the dim overlay and focus frame');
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
    await expectTarget(settingsPage, 'gemini-start', 'copy-prompt-open-google-ai');
    await settings.context.close();
  } finally {
    await browser.close();
  }
  console.log('interactive-guide: live-control spotlight, dimmed phone screen, real four-step workflow, 320px fit, and persisted Settings toggle passed');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

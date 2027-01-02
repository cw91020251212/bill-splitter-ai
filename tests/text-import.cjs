'use strict';
// Run the local app server first. OpenRouter is intercepted in-browser; no real key
// or receipt data leaves the test environment.
// PLAYWRIGHT_MODULE=/path/to/playwright CHROMIUM_EXECUTABLE=/usr/bin/chromium \
// BASE_URL=http://127.0.0.1:4178/ node tests/text-import.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:4178/');
if (!['127.0.0.1', 'localhost'].includes(base.hostname)) throw new Error('This test only runs against a local server.');
const syntheticReceipt = fs.readFileSync(path.join(__dirname, 'fixtures', 'card-redaction-synthetic.png'));

const DOTS = 'dots-studio/dots-3-note-preview:free';
const jsonPastePayload = {
  items: [
    { name: '魚蛋', nameEn: 'Fish balls', original: '魚蛋', ja: '', price: 25, qty: 2, totalQty: 2, unit: '碗', total: 50 },
    { name: '奶茶', nameEn: 'Milk tea', original: '奶茶', ja: '', price: 18, qty: 1, totalQty: 1, unit: '杯', total: 18 },
    { name: '免費甜品', nameEn: 'Free dessert', original: '贈品', ja: '', price: 7.5, qty: 2, totalQty: 2, unit: '份', total: 0 }
  ],
  adjustments: [], taxTotal: 0, taxNote: '', currency: 'HKD', date: null, receiptTotal: 68
};
const filePayload = {
  items: [{ name: '冰咖啡', nameEn: 'Iced coffee', original: '冰咖啡', ja: '', price: 32, qty: 1, totalQty: 1, unit: '杯', total: 32 }],
  adjustments: [], taxTotal: 0, taxNote: '', currency: 'HKD', date: null, receiptTotal: 32
};
const ambiguousJsonPayload = {
  items: [
    { name: '羊肉餃8S55', price: 55, qty: 1, total: 55, totalQty: null, unit: '' },
    { name: '牛肉餃8S55', price: 55, qty: 8, totalQty: null, unit: '' },
    { name: '牛肉餃8S55（列總額）', price: 55, qty: 8, total: 55, totalQty: null, unit: '' },
    { name: '八件明確總額', price: 55, qty: 8, total: 440, totalQty: null, unit: '' },
    { name: '用途不確定商品', qty: 1, amountUncertain: true, totalQty: null, unit: '' },
    { name: '原始單價含 S', price: 'S12.50', qty: 1, total: 12.5, totalQty: null, unit: '' },
    { name: '原始行總額含 S', price: 12.5, qty: 1, total: 'S12.50', totalQty: null, unit: '' }
  ],
  adjustments: [], taxTotal: 0, taxNote: '', currency: 'HKD', date: null, receiptTotal: null
};
const textModelPayload = {
  items: [{ name: '芒果糯米飯', nameEn: 'Mango sticky rice', original: 'ข้าวเหนียวมะม่วง', ja: '', price: 65, qty: 1, totalQty: 1, unit: '份', total: 65 }],
  adjustments: [], taxTotal: 0, taxNote: '', currency: 'THB', date: null, receiptTotal: 65
};

const initStorage = async (page, config) => {
  await page.route(/^https:\/\/cdn\.tailwindcss\.com(?:\/.*)?$/, route => route.fulfill({ status: 200, contentType: 'application/javascript', body: 'window.tailwind = window.tailwind || {};' }));
  await page.goto(new URL('tests/README.md', base).toString(), { waitUntil: 'domcontentloaded' });
  await page.evaluate(value => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem('billSplitterFirstVisitVideoHubSeenV1', '1');
    localStorage.setItem('billSplitterLanguage', 'zh-HK');
    localStorage.setItem('billSplitterHistory', '[]');
    if (value) localStorage.setItem('billSplitterApiConfig', JSON.stringify(value));
  }, config);
  await page.goto(base.toString(), { waitUntil: 'domcontentloaded' });
  await page.getByTestId('toggle-receipt-text-import').waitFor({ state: 'visible', timeout: 60000 });
  const photoToggle = page.getByTestId('toggle-photo-method');
  if (await photoToggle.getAttribute('aria-expanded') !== 'true') await photoToggle.click();
  await page.getByTestId('receipt-camera').waitFor({ state: 'visible', timeout: 60000 });
};

const ensureAIImportOpen = async page => {
  const toggle = page.getByTestId('toggle-receipt-text-import');
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  await page.getByTestId('receipt-text-draft').waitFor({ state: 'visible' });
};

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const failures = [];
  let noKeyRequests = 0;
  let modelRequests = 0;
  let capturedText = '';
  let capturedImageCount = -1;
  let capturedModel = '';
  try {
    const noKeyContext = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const noKeyPage = await noKeyContext.newPage();
    noKeyPage.on('pageerror', error => failures.push(error.message));
    await noKeyPage.addInitScript(() => {
      window.__openedUrls = [];
      window.__copyTrace = [];
      window.__copiedPrompt = '';
      window.__clipboardText = '';
      window.open = (...args) => {
        window.__copyTrace.push({ type: 'open', url: String(args[0] || '') });
        window.__openedUrls.push(args);
        return null;
      };
      document.execCommand = command => {
        if (command !== 'copy') return false;
        const active = document.activeElement;
        const value = active && typeof active.value === 'string' ? active.value : '';
        window.__copyTrace.push({ type: 'exec', value, failed: window.__failExecCopy === true });
        if (value) window.__copiedPrompt = value;
        return window.__failExecCopy !== true;
      };
      try {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: {
            writeText(text) {
              const copied = String(text || '');
              window.__copyTrace.push({ type: 'clipboard', text: copied, failed: window.__failClipboard === true });
              if (window.__failClipboard === true) return Promise.reject(new Error('clipboard denied'));
              window.__clipboardText = copied;
              return Promise.resolve();
            }
          }
        });
      } catch (error) {}
    });
    await noKeyPage.route('https://openrouter.ai/api/v1/chat/completions', async route => {
      noKeyRequests += 1;
      await route.abort();
    });
    await initStorage(noKeyPage, null);

    const keyToggle = noKeyPage.getByTestId('toggle-key-guidance');
    if (await keyToggle.getAttribute('aria-expanded') !== 'true') await keyToggle.click();
    assert.equal(await noKeyPage.getByTestId('scan-model-select').inputValue(), 'local/paddleocr-js', 'fresh installs use local PaddleOCR + Dots by default');
    const importToggle = noKeyPage.getByTestId('toggle-receipt-text-import');
    assert.equal(await importToggle.getAttribute('aria-expanded'), 'true', 'the text-import panel uses its current open default');
    assert.equal(await noKeyPage.getByTestId('receipt-text-import-toggle-icon').getAttribute('data-direction'), 'up', 'an expanded import panel uses the up chevron');
    assert.equal(await noKeyPage.getByTestId('copy-prompt-open-google-ai').isVisible(), true, 'the Google AI action remains visible while other-AI controls are open');
    await importToggle.click();
    assert.equal(await importToggle.getAttribute('aria-expanded'), 'false', 'the other-AI panel can be collapsed');
    assert.equal(await noKeyPage.getByTestId('receipt-text-import-toggle-icon').getAttribute('data-direction'), 'down', 'a collapsed import panel uses the down chevron');
    assert.equal(await noKeyPage.getByTestId('copy-prompt-open-google-ai').isVisible(), true, 'the Google AI action remains available while other-AI controls are collapsed');
    assert.equal(await noKeyPage.getByTestId('copy-receipt-json-prompt').count(), 0, 'secondary prompt actions stay inside the collapsed other-AI section');
    await ensureAIImportOpen(noKeyPage);
    assert.equal(await noKeyPage.getByTestId('copy-receipt-json-prompt').isVisible(), true, 'opening other-AI translation reveals the prompt-copy action');
    assert.equal(await noKeyPage.getByTestId('receipt-text-import-toggle-icon').getAttribute('data-direction'), 'up', 'an expanded import panel uses the shared up chevron');
    assert.equal(await noKeyPage.getByTestId('receipt-text-import-title').getAttribute('aria-label'), '用 Gemini 讀收據', 'the main text-import label presents Gemini as the lead option');
    const importHelp = await noKeyPage.getByTestId('receipt-text-import').innerText();
    assert.match(importHelp, /已從 Gemini 返回？請在此貼上完整回答。/);
    assert.match(importHelp, /複製收據辨認提示詞/);
    assert.equal(await noKeyPage.getByTestId('external-ai-provider-examples').innerText(), 'Google', 'the card identifies Google as its current lead provider');
    const googleAIButton = noKeyPage.getByTestId('copy-prompt-open-google-ai');
    assert.equal(await googleAIButton.isVisible(), true, 'the combined copy-and-open action is available');
    assert.equal(await noKeyPage.locator('meta[name="bill-app-release"]').getAttribute('content'), 'v195-three-methods-20261231');
    assert.equal((await noKeyPage.getByTestId('app-version-label').innerText()).trim(), 'R170');
    const buttonPaint = async locator => locator.evaluate(button => {
      const style = getComputedStyle(button);
      const icon = button.querySelector('svg');
      return {
        className: button.className,
        disabled: button.disabled,
        backgroundColor: style.backgroundColor,
        backgroundImage: style.backgroundImage,
        color: style.color,
        textShadow: style.textShadow,
        boxShadow: style.boxShadow,
        iconColor: icon ? getComputedStyle(icon).color : ''
      };
    });
    const googlePaint = await buttonPaint(googleAIButton);
    const cameraPaint = await buttonPaint(noKeyPage.getByTestId('receipt-camera'));
    const menuPaint = await buttonPaint(noKeyPage.getByTestId('header-action-menu-toggle'));
    const uploadPaint = await buttonPaint(noKeyPage.getByTestId('receipt-upload'));
    assert.equal(googlePaint.disabled, false, 'the Google AI button is enabled on a fresh visit');
    assert.match(googlePaint.className, /\bhost-primary\b/, 'the Google AI button opts into the green host-primary fill');
    assert.match(googlePaint.className, /\bgreen-action\b/);
    assert.equal(googlePaint.backgroundColor, 'rgb(15, 107, 66)', 'the default enabled fill is the current dark brand green');
    assert.match(googlePaint.backgroundImage, /linear-gradient/);
    assert.equal(googlePaint.color, 'rgb(255, 255, 255)', 'the Google AI button keeps white for the lead line');
    assert.match(googlePaint.textShadow, /0px 1px 2px/, 'the Google AI label keeps a subtle text shadow');
    assert.equal(googlePaint.iconColor, 'rgb(255, 229, 102)', 'the Google AI paper-plane icon is yellow');
    assert.equal((await googleAIButton.innerText()).trim(), '開始用 Gemini 讀收據', 'the lead action clearly names Gemini');
    assert.equal(await googleAIButton.evaluate(button => getComputedStyle(button).fontWeight), '700', 'the Gemini action label is bold');
    assert.equal(cameraPaint.color, 'rgb(255, 255, 255)', '直接影相 uses a white label on the green action');
    assert.equal(cameraPaint.iconColor, 'rgb(255, 229, 102)', '直接影相 uses a yellow camera icon');
    assert.equal(await noKeyPage.getByTestId('receipt-camera').evaluate(button => getComputedStyle(button).fontWeight), '700', '直接影相 label is bold');
    assert.equal(googlePaint.backgroundColor, cameraPaint.backgroundColor, 'the Google AI button uses the same green as the Step 1 photo action');
    assert.match(googlePaint.boxShadow, /0px 5px 10px/, 'the Gemini lead action retains its visible button shadow');
    assert.equal(menuPaint.color, 'rgb(255, 255, 255)', 'the header menu toggle uses white text on its dark green fill');
    assert.notEqual(menuPaint.backgroundColor, 'rgb(255, 255, 255)');
    assert.notEqual(uploadPaint.color, 'rgb(255, 255, 255)', 'the light photo-picker button keeps dark text');
    assert.notEqual(uploadPaint.backgroundColor, googlePaint.backgroundColor);
    const copyPromptButton = noKeyPage.getByTestId('copy-receipt-json-prompt');
    assert.equal(await copyPromptButton.isVisible(), true, 'the regular copy action remains visible below the combined action');
    const outlinePaint = await buttonPaint(copyPromptButton);
    assert.doesNotMatch(outlinePaint.className, /\bhost-primary\b/);
    assert.doesNotMatch(outlinePaint.className, /\bgreen-action\b/);
    assert.notEqual(outlinePaint.color, 'rgb(255, 255, 255)', 'the outline prompt button keeps dark text');
    assert.notEqual(outlinePaint.backgroundColor, googlePaint.backgroundColor, 'the outline prompt button stays a secondary control');
    assert.equal(outlinePaint.backgroundImage, 'none');
    const submitDisabled = await buttonPaint(noKeyPage.getByTestId('submit-receipt-text'));
    assert.equal(submitDisabled.disabled, true, '整理這段文字 is disabled until the text box has content');
    assert.equal(submitDisabled.backgroundColor, 'rgb(228, 231, 228)', '整理這段文字 is gray while the text box is empty');
    const manualToggle = noKeyPage.getByTestId('toggle-manual-method');
    if (await manualToggle.getAttribute('aria-expanded') !== 'true') await manualToggle.click();
    await noKeyPage.getByTestId('start-manual').waitFor({ state: 'visible' });
    const fileLabel = await noKeyPage.getByTestId('choose-receipt-text-file').evaluate(button => {
      const aside = button.querySelector('.btn-aside');
      return {
        weight: getComputedStyle(button).fontWeight,
        asideWeight: aside ? getComputedStyle(aside).fontWeight : '',
        manual: getComputedStyle(document.querySelector('[data-testid="start-manual"]')).fontWeight
      };
    });
    assert.equal(fileLabel.weight, '700', '上載文字檔 is bold');
    assert.equal(fileLabel.asideWeight, '400', 'the file-size hint stays regular');
    assert.equal(fileLabel.manual, '700', '手動輸入項目 is bold');
    await noKeyPage.getByTestId('receipt-text-draft').fill('x');
    await noKeyPage.waitForFunction(() => {
      const button = document.querySelector('[data-testid="submit-receipt-text"]');
      return Boolean(button) && button.disabled === false && getComputedStyle(button).backgroundColor === 'rgb(15, 107, 66)';
    });
    const submitPaint = await buttonPaint(noKeyPage.getByTestId('submit-receipt-text'));
    assert.equal(submitPaint.disabled, false);
    assert.match(submitPaint.className, /\bhost-primary\b/);
    assert.match(submitPaint.className, /\bgreen-action\b/);
    assert.equal(submitPaint.backgroundColor, 'rgb(15, 107, 66)', 'the enabled text-import action uses the current host green fill');
    assert.equal(submitPaint.color, 'rgb(255, 255, 255)', 'the enabled text-import action uses white text');
    assert.match(submitPaint.textShadow, /rgba\(0, 0, 0, 0\.35\)/, 'the enabled text-import action keeps the white-label text shadow');
    assert.equal(await noKeyPage.getByTestId('submit-receipt-text').evaluate(button => getComputedStyle(button).fontWeight), '700', 'the enabled submit label is bold');
    await noKeyPage.getByTestId('receipt-text-draft').fill('');
    const initialGoogleBox = await googleAIButton.boundingBox();
    const initialCopyBox = await copyPromptButton.boundingBox();
    assert.ok(initialGoogleBox.y < initialCopyBox.y, 'the green Google AI button is above the white copy button');
    await noKeyPage.setViewportSize({ width: 320, height: 640 });
    await copyPromptButton.scrollIntoViewIfNeeded();
    const narrowGoogleBox = await googleAIButton.boundingBox();
    const narrowCopyBox = await copyPromptButton.boundingBox();
    assert.equal(await googleAIButton.isVisible(), true, 'the Google AI button stays visible on a narrow viewport');
    assert.equal(await copyPromptButton.isVisible(), true, 'the white copy button stays visible on a narrow viewport');
    assert.ok(narrowGoogleBox.x >= 0 && narrowGoogleBox.x + narrowGoogleBox.width <= 320, 'the Google AI button fits within a narrow viewport');
    assert.ok(narrowCopyBox.x >= 0 && narrowCopyBox.x + narrowCopyBox.width <= 320, 'the white copy button fits within a narrow viewport');
    assert.ok(narrowGoogleBox.y < narrowCopyBox.y, 'the green Google AI button remains above the white button on a narrow viewport');
    assert.ok(narrowGoogleBox.y >= 0 && narrowGoogleBox.y + narrowGoogleBox.height <= 640, 'the green Google AI button remains fully visible when the white button is brought into view');
    assert.ok(narrowCopyBox.y >= 0 && narrowCopyBox.y + narrowCopyBox.height <= 640, 'the white button remains fully visible in the narrow viewport');
    const traceFrom = async () => noKeyPage.evaluate(() => window.__copyTrace.length);
    const assertCopiedBeforeOpen = async (start, label, copied = true) => {
      assert.equal(await noKeyPage.getByTestId('google-ai-guide').isVisible(), true, `${label}: shows the usage guide first`);
      const visibleInputPrompt = await noKeyPage.getByTestId('receipt-text-draft').inputValue();
      assert.equal(visibleInputPrompt, '', `${label}: the reply field stays empty until the user returns from Gemini`);
      const guideText = await noKeyPage.getByTestId('google-ai-guide').innerText();
      const english = await noKeyPage.evaluate(() => localStorage.getItem('billSplitterLanguage') === 'en');
      assert.match(guideText, english ? (copied ? /Prompt copied/ : /The prompt was not copied/) : (copied ? /提示詞已複製/ : /提示詞未能複製/), `${label}: the guide reports the copy result before confirmation`);
      let manualPromptText = '';
      if (!copied) {
        const manualPrompt = noKeyPage.getByTestId('google-ai-manual-prompt');
        assert.equal(await manualPrompt.isVisible(), true, 'a read-only prompt is available for manual copying');
        assert.equal(await manualPrompt.evaluate(textarea => textarea.readOnly), true);
        manualPromptText = await manualPrompt.inputValue();
        assert.match(manualPromptText, /"receiptTotal"/);
        assert.ok(manualPromptText.length > 400, 'the fallback contains the full receipt prompt');
      }
      const copiedEvents = await noKeyPage.evaluate(from => window.__copyTrace.slice(from), start);
      assert.ok(copiedEvents.some(event => event.type === 'clipboard'), `${label}: copies the prompt before showing the guide`);
      assert.ok(copiedEvents.some(event => event.type === 'clipboard' && event.text.length > 400 && event.text.includes('"receiptTotal"')), `${label}: the clipboard contains the full receipt prompt`);
      assert.equal(copiedEvents.some(event => event.type === 'open'), false, `${label}: does not open Gemini before confirmation`);
      await noKeyPage.getByTestId('google-ai-guide-continue').click();
      const events = await noKeyPage.evaluate(from => window.__copyTrace.slice(from), start);
      const openAt = events.findIndex(event => event.type === 'open');
      assert.ok(openAt > 0, `${label}: opens Gemini after Next`);
      assert.equal(events[openAt].url, 'https://gemini.google.com/app');
      assert.ok(events.slice(0, openAt).some(event => event.type === 'clipboard'), `${label}: clipboard write starts before the new tab`);
      return { events, guideText, manualPromptText };
    };
    const clearToasts = () => noKeyPage.evaluate(() => document.querySelectorAll('[data-testid="app-toast"]').forEach(node => node.remove()));
    let traceStart = await traceFrom();
    await googleAIButton.click();
    const { events: successEvents } = await assertCopiedBeforeOpen(traceStart, 'fresh visit');
    const attemptedPrompt = successEvents.find(event => event.type === 'clipboard').text;
    assert.ok(attemptedPrompt.length > 400, 'the copied prompt is the full receipt JSON import prompt');
    assert.match(attemptedPrompt, /一個 Markdown JSON 程式碼區塊/);
    assert.match(attemptedPrompt, /"receiptTotal"/);
    assert.equal(await noKeyPage.evaluate(() => window.__clipboardText), attemptedPrompt);
    assert.equal(await noKeyPage.evaluate(() => window.__copiedPrompt), attemptedPrompt);
    assert.equal(await noKeyPage.evaluate(() => window.__openedUrls[0]?.[0]), 'https://gemini.google.com/app', 'the combined action opens Google Gemini in a new tab');
    assert.match(await noKeyPage.evaluate(() => window.__copiedPrompt || ''), /一個 Markdown JSON 程式碼區塊/, 'the same action copies the receipt prompt');
    assert.equal(await noKeyPage.getByTestId('google-ai-guide').count(), 0, 'confirming closes the guide before Gemini opens');
    assert.equal(noKeyRequests, 0, 'copying the prompt does not upload the receipt or call OpenRouter');

    await clearToasts();
    await noKeyPage.evaluate(() => { window.__failClipboard = true; window.__failExecCopy = true; });
    traceStart = await traceFrom();
    await googleAIButton.click();
    const failedCopy = await assertCopiedBeforeOpen(traceStart, 'both copy methods refused', false);
    assert.match(failedCopy.guideText, /長按下方文字，選取全部並複製/);
    assert.match(failedCopy.manualPromptText, /"receiptTotal"/);
    assert.equal(await noKeyPage.evaluate(() => window.__openedUrls.at(-1)?.[0]), 'https://gemini.google.com/app', 'a failed copy still opens Google AI');

    await clearToasts();
    await noKeyPage.evaluate(() => { window.__failClipboard = true; window.__failExecCopy = false; window.__copiedPrompt = ''; });
    traceStart = await traceFrom();
    await googleAIButton.click();
    await assertCopiedBeforeOpen(traceStart, 'clipboard API refused');
    assert.match(await noKeyPage.evaluate(() => window.__copiedPrompt), /一個 Markdown JSON 程式碼區塊/, 'execCommand still copies the prompt when the Clipboard API fails');

    await clearToasts();
    await noKeyPage.evaluate(() => { window.__failClipboard = false; window.__failExecCopy = true; window.__clipboardText = ''; window.__copiedPrompt = ''; });
    traceStart = await traceFrom();
    await googleAIButton.click();
    await assertCopiedBeforeOpen(traceStart, 'execCommand refused');
    assert.match(await noKeyPage.evaluate(() => window.__clipboardText), /一個 Markdown JSON 程式碼區塊/, 'the Clipboard API still copies the prompt when execCommand fails');
    await noKeyPage.evaluate(() => { window.__failClipboard = false; window.__failExecCopy = false; });
    await clearToasts();
    assert.doesNotMatch(await noKeyPage.getByTestId('receipt-text-import').innerText(), /手動附上帳單圖片|必須.*帳單圖片/, 'the Gemini import path does not require a separate in-app photo upload');
    assert.match(await noKeyPage.getByTestId('optional-methods').innerText(), /其他方法（可選）/, 'photo recognition and manual entry are presented as optional alternatives');
    await noKeyPage.getByTestId('start-manual').click();
    await noKeyPage.getByTestId('item-name').first().fill('測試項目');
    const removeItem = noKeyPage.getByTestId('remove-item').first();
    assert.match(await removeItem.getAttribute('aria-label'), /刪除項目：測試項目/);
    await removeItem.click({ force: true });
    const removeDialog = noKeyPage.getByTestId('remove-item-dialog');
    await removeDialog.waitFor({ state: 'visible' });
    assert.match(await removeDialog.innerText(), /測試項目/);
    assert.equal(await noKeyPage.getByTestId('keep-remove-item').evaluate(button => button === document.activeElement), true, 'the safe Keep action receives initial focus');
    await noKeyPage.mouse.click(2, 2);
    assert.equal(await removeDialog.evaluate(dialog => dialog.open), true, 'clicking outside the native confirmation does not dismiss it');
    assert.equal(await noKeyPage.getByTestId('remove-item').count(), 1, 'a background click never deletes the item');
    await noKeyPage.keyboard.press('Escape');
    await removeDialog.waitFor({ state: 'hidden' });
    assert.equal(await noKeyPage.getByTestId('remove-item').count(), 1, 'Escape cancels deletion');
    await removeItem.click({ force: true });
    await removeDialog.waitFor({ state: 'visible' });
    await noKeyPage.getByTestId('keep-remove-item').click();
    await removeDialog.waitFor({ state: 'hidden' });
    assert.equal(await noKeyPage.getByTestId('remove-item').count(), 1, 'Keep leaves the item unchanged');
    await removeItem.click({ force: true });
    await removeDialog.waitFor({ state: 'visible' });
    await noKeyPage.getByTestId('confirm-remove-item').click();
    await noKeyPage.getByTestId('manual-empty-state').waitFor({ state: 'visible' });
    assert.equal(await noKeyPage.getByTestId('manual-empty-state').getByTestId('choice-divider').count(), 1, 'photo scan and manual entry are separated by “or”');
    await noKeyPage.locator('.step-nav button').first().click();
    await ensureAIImportOpen(noKeyPage);
    assert.equal(await noKeyPage.getByTestId('receipt-text-import-toggle-icon').getAttribute('data-direction'), 'up', 'an expanded import panel uses the up chevron');
    const zhImportHelp = await noKeyPage.getByTestId('receipt-text-import').innerText();
    assert.match(zhImportHelp, /已從 Gemini 返回？請在此貼上完整回答。/);
    await noKeyPage.getByTestId('copy-receipt-json-prompt').click();
    const copiedPrompt = await noKeyPage.evaluate(() => window.__copiedPrompt || '');
    assert.match(copiedPrompt, /附上的收據圖片/);
    assert.match(copiedPrompt, /"items"/);
    assert.match(copiedPrompt, /"receiptTotal"/);
    assert.match(copiedPrompt, /一個 Markdown JSON 程式碼區塊/);
    assert.match(copiedPrompt, /下一步：複製下方 JSON，返回分帳管家貼上。/);
    assert.match(copiedPrompt, /```json/);
    assert.match(copiedPrompt, /不要建立或要求下載附件/);
    assert.match(copiedPrompt, /amountUncertain.{0,8}true/);
    assert.match(copiedPrompt, /amountText/);
    assert.match(copiedPrompt, /"amountUncertain":false/);
    assert.match(copiedPrompt, /S12\.50/);
    assert.match(copiedPrompt, /如果今次訊息沒有附上收據圖片/);
    assert.match(copiedPrompt, /未見收據圖片。請而家喺呢度補上收據圖片，再送出一次。/);
    assert.match(copiedPrompt, /不要輸出 JSON/);
    assert.match(copiedPrompt, /不要照抄下方示例/);

    await noKeyPage.evaluate(() => localStorage.setItem('billSplitterLanguage', 'en'));
    await noKeyPage.reload();
    await noKeyPage.getByTestId('toggle-receipt-text-import').waitFor({ state: 'visible', timeout: 30000 });
    await ensureAIImportOpen(noKeyPage);
    const enImportHelp = await noKeyPage.getByTestId('receipt-text-import').innerText();
    assert.match(enImportHelp, /Back from Gemini\? Paste the complete answer here/);
    assert.match(enImportHelp, /Import receipt details organized by Gemini without an API key/);
    await noKeyPage.getByTestId('copy-receipt-json-prompt').click();
    const copiedEnglishPrompt = await noKeyPage.evaluate(() => window.__copiedPrompt || '');
    assert.match(copiedEnglishPrompt, /Read the receipt image/);
    assert.match(copiedEnglishPrompt, /receiptTotal/);
    assert.match(copiedEnglishPrompt, /exactly one Markdown JSON code block/);
    assert.match(copiedEnglishPrompt, /Next: Copy the JSON below and paste it into Bill Splitter/);
    assert.match(copiedEnglishPrompt, /```json/);
    assert.match(copiedEnglishPrompt, /Do not create or request a downloadable attachment/);
    assert.match(copiedEnglishPrompt, /amountUncertain.{0,8}true/);
    assert.match(copiedEnglishPrompt, /amountText/);
    assert.match(copiedEnglishPrompt, /"amountUncertain":false/);
    assert.match(copiedEnglishPrompt, /S12\.50/);
    assert.match(copiedEnglishPrompt, /If this message has no receipt image attached/);
    assert.match(copiedEnglishPrompt, /No receipt image attached\. Attach the receipt photo here, then send again\./);
    assert.match(copiedEnglishPrompt, /do not output JSON/);
    assert.match(copiedEnglishPrompt, /do not copy the example/);
    traceStart = await traceFrom();
    await noKeyPage.getByTestId('copy-prompt-open-google-ai').click();
    const englishEvents = await assertCopiedBeforeOpen(traceStart, 'English mode');
    assert.equal(await noKeyPage.evaluate(() => window.__openedUrls.at(-1)?.[0]), 'https://gemini.google.com/app', 'the combined action also opens Google Gemini in English mode');
    assert.match(englishEvents.events.find(event => event.type === 'clipboard').text, /exactly one Markdown JSON code block/);
    assert.match(await noKeyPage.evaluate(() => window.__copiedPrompt || ''), /exactly one Markdown JSON code block/);
    assert.match(englishEvents.guideText, /Prompt copied/);
    await clearToasts();
    await noKeyPage.evaluate(() => { window.__failClipboard = true; window.__failExecCopy = true; });
    traceStart = await traceFrom();
    await noKeyPage.getByTestId('copy-prompt-open-google-ai').click();
    const englishCopyFailure = await assertCopiedBeforeOpen(traceStart, 'English copy failure', false);
    assert.match(englishCopyFailure.guideText, /The prompt was not copied/);
    assert.doesNotMatch(englishCopyFailure.guideText, /Prompt copied/);
    await noKeyPage.evaluate(() => { window.__failClipboard = false; window.__failExecCopy = false; });
    await clearToasts();

    await noKeyPage.evaluate(() => localStorage.setItem('billSplitterLanguage', 'zh-HK'));
    await noKeyPage.reload();
    await noKeyPage.getByTestId('toggle-receipt-text-import').waitFor({ state: 'visible', timeout: 30000 });
    await ensureAIImportOpen(noKeyPage);

    await noKeyPage.getByTestId('receipt-text-draft').fill(JSON.stringify(jsonPastePayload));
    await noKeyPage.getByTestId('submit-receipt-text').click();
    await noKeyPage.waitForFunction(() => document.querySelector('[data-live-app] main')?.dataset.currentStep === '2', null, { timeout: 30000 });
    assert.equal(await noKeyPage.getByTestId('verify-item').count(), 3, 'pasted JSON items appear in the normal review step');
    assert.match(await noKeyPage.getByTestId('verify-summary').innerText(), /^3項/);
    const pastedRows = await noKeyPage.getByTestId('verify-item').allInnerTexts();
    assert.match(pastedRows.join('\n'), /魚蛋/);
    assert.match(pastedRows.join('\n'), /奶茶/);
    assert.match(pastedRows.join('\n'), /免費甜品/);
    assert.match(pastedRows.find(row => row.includes('免費甜品')) || '', /0\.00/, 'explicit JSON total=0 stays zero instead of price × quantity');
    assert.equal(await noKeyPage.locator('[data-testid="items-step"] [data-testid="last-recognition-model"]').count(), 0, 'the review step hides redundant source/model details');
    assert.equal(noKeyRequests, 0, 'valid JSON is imported locally without an API key or network request');
    const missingBillReminder = noKeyPage.getByTestId('ai-import-bill-photo-reminder');
    await missingBillReminder.waitFor({ state: 'visible' });
    assert.match(await missingBillReminder.innerText(), /帳單圖片為選填/);
    assert.match(await missingBillReminder.innerText(), /毋須附圖.*計算/);
    assert.match(await noKeyPage.getByTestId('attach-receipt-image').innerText(), /選填.*加入帳單圖/);
    const reminderButtonStyle = await noKeyPage.getByTestId('attach-receipt-image').evaluate(button => ({ background: getComputedStyle(button).backgroundColor, color: getComputedStyle(button).color, shadow: getComputedStyle(button).textShadow, height: Math.round(button.getBoundingClientRect().height) }));
    assert.notEqual(reminderButtonStyle.background, 'rgb(15, 107, 66)', 'the optional photo action does not use the urgent lead-action fill');
    assert.notEqual(reminderButtonStyle.color, 'rgb(255, 255, 255)', 'the optional photo action uses secondary-action text styling');
    assert.equal(reminderButtonStyle.height, 44, 'the original-bill reminder keeps the compact 44px height');
    await noKeyPage.getByTestId('header-action-menu-toggle').click();
    await noKeyPage.getByTestId('header-language-toggle').click();
    await noKeyPage.waitForFunction(() => document.querySelector('[data-testid="ai-import-bill-photo-reminder"]')?.textContent.includes('The bill photo is optional.'));
    assert.match(await missingBillReminder.innerText(), /calculate without a photo/i);
    assert.match(await noKeyPage.getByTestId('attach-receipt-image').innerText(), /Optional: add bill photo/);
    await noKeyPage.getByTestId('header-language-toggle').click();
    await noKeyPage.waitForFunction(() => document.querySelector('[data-testid="ai-import-bill-photo-reminder"]')?.textContent.includes('帳單圖片為選填'));

    await noKeyPage.evaluate(base64 => {
      const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
      window.__receiptPickerCalls = [];
      Object.defineProperty(window, 'showOpenFilePicker', {
        configurable: true,
        value: async options => {
          window.__receiptPickerCalls.push(options);
          const file = new File([bytes], 'synthetic-receipt.png', { type: 'image/png' });
          return [{ getFile: async () => file }];
        }
      });
    }, syntheticReceipt.toString('base64'));
    const attachReceiptButton = noKeyPage.getByTestId('attach-receipt-image');
    await attachReceiptButton.scrollIntoViewIfNeeded();
    await noKeyPage.waitForFunction(() => {
      const button = document.querySelector('[data-testid="attach-receipt-image"]');
      const rect = button?.getBoundingClientRect();
      if (!rect || rect.top < 0 || rect.bottom > innerHeight) return false;
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      if (hit !== button && !button.contains(hit)) return false;
      const signature = `${Math.round(scrollY)}:${Math.round(rect.top)}:${Math.round(rect.left)}`;
      if (window.__attachStableSignature === signature) window.__attachStableFrames = (window.__attachStableFrames || 0) + 1;
      else { window.__attachStableSignature = signature; window.__attachStableFrames = 0; }
      return window.__attachStableFrames >= 8;
    }, null, { timeout: 10000 });
    // The CSS-stubbed E2E page's automatic scroll can move the hit target between mouse-down and mouse-up.
    // The visible hitbox is verified above; click the real DOM button to exercise its React handler reliably.
    await attachReceiptButton.evaluate(button => button.click());
    try {
      await noKeyPage.waitForFunction(() => window.__receiptPickerCalls?.length === 1, null, { timeout: 5000 });
    } catch (error) {
      const state = await noKeyPage.evaluate(() => {
        const button = document.querySelector('[data-testid="attach-receipt-image"]');
        const rect = button?.getBoundingClientRect();
        const center = rect ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } : null;
        const hit = center ? document.elementFromPoint(center.x, center.y) : null;
        return { buttonVisible: Boolean(button && rect && rect.top >= 0 && rect.bottom <= innerHeight), centerHit: hit ? { tag: hit.tagName, testId: hit.getAttribute('data-testid') } : null, calls: window.__receiptPickerCalls?.length, api: typeof window.showOpenFilePicker, disabled: button?.disabled, reminder: document.querySelector('[data-testid="ai-import-bill-photo-reminder"]')?.textContent };
      });
      assert.fail(`the optional attachment action did not open the file picker: ${JSON.stringify(state)}`);
    }
    const attachmentPickerOptions = await noKeyPage.evaluate(() => window.__receiptPickerCalls[0]);
    assert.equal(attachmentPickerOptions.startIn, 'downloads', 'the external-import photo picker opens Downloads first');
    assert.equal(attachmentPickerOptions.multiple, true);
    assert.deepEqual(attachmentPickerOptions.types[0].accept, {
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png'],
      'image/webp': ['.webp']
    });
    await noKeyPage.getByTestId('receipt-attachment-only-hint').waitFor({ state: 'visible' });
    assert.match(await noKeyPage.getByTestId('receipt-attachment-only-hint').innerText(), /不做 OCR|no OCR or AI/);
    assert.match(await noKeyPage.getByTestId('attach-receipt-image').innerText(), /選填.*加入帳單圖/);
    await noKeyPage.getByTestId('redaction-next-or-finish').click();
    await noKeyPage.waitForFunction(() => /已加1張/.test(document.querySelector('[data-testid="receipt-attachment-status"]')?.textContent || ''), null, { timeout: 15000 });
    assert.equal(await noKeyPage.getByTestId('ai-import-bill-photo-reminder').count(), 0, 'the reminder disappears after the original bill photo is attached');
    assert.equal(await noKeyPage.getByTestId('verify-item').count(), 3, 'attaching a photo preserves the imported JSON items');
    assert.equal(noKeyRequests, 0, 'photo attachment does not send the image to OpenRouter');
    await noKeyPage.waitForFunction(async () => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('billSplitterLocalData', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const count = await new Promise((resolve, reject) => {
          const request = db.transaction('receipts', 'readonly').objectStore('receipts').get('active-bill-draft-assets-v1');
          request.onsuccess = () => resolve(request.result?.images?.length || 0);
          request.onerror = () => reject(request.error);
        });
        return count === 1;
      } finally { db.close(); }
    }, null, { timeout: 15000 });
    await noKeyPage.reload();
    await noKeyPage.waitForFunction(() => document.querySelector('[data-live-app] main')?.dataset.currentStep === '2', null, { timeout: 30000 });
    assert.match(await noKeyPage.getByTestId('receipt-attachment-status').innerText(), /已加1張/, 'the attached photo remains with the imported bill after reload');
    assert.equal(await noKeyPage.getByTestId('ai-import-bill-photo-reminder').count(), 0, 'the restored photo also keeps the reminder hidden');
    assert.equal(await noKeyPage.getByTestId('draft-status').count(), 0, 'a successfully restored receipt has no missing-asset notice');
    assert.equal(noKeyRequests, 0, 'restoring the attached photo also makes no API request');

    await noKeyPage.getByTestId('header-action-menu-toggle').click();
    await noKeyPage.getByTestId('header-language-toggle').click();
    await noKeyPage.reload();
    await noKeyPage.waitForFunction(() => document.querySelector('[data-live-app] main')?.dataset.currentStep === '2', null, { timeout: 30000 });
    assert.equal(await noKeyPage.getByTestId('draft-status').count(), 0, 'the successfully restored English receipt has no missing-asset notice');
    assert.equal(await noKeyPage.getByTestId('ai-import-bill-photo-reminder').count(), 0, 'the hidden reminder stays hidden after the English reload');
    assert.match(await noKeyPage.getByTestId('attach-receipt-image').innerText(), /Add photo/);
    await noKeyPage.getByTestId('receipt-attachment-input').setInputFiles({
      name: 'synthetic-receipt-second.png', mimeType: 'image/png', buffer: syntheticReceipt
    });
    await noKeyPage.getByTestId('receipt-attachment-only-hint').waitFor({ state: 'visible' });
    assert.match(await noKeyPage.getByTestId('receipt-attachment-only-hint').innerText(), /no OCR or AI/);
    await noKeyPage.getByTestId('redaction-next-or-finish').click();
    await noKeyPage.waitForFunction(() => /2 added/.test(document.querySelector('[data-testid="receipt-attachment-status"]')?.textContent || ''), null, { timeout: 15000 });
    assert.equal(await noKeyPage.getByTestId('source-receipt-card').locator('img').count(), 2, 'each added photo appears once in the original full-size gallery');
    assert.equal(await noKeyPage.getByTestId('added-receipt-images').count(), 0, 'no duplicate small-photo gallery is rendered');
    assert.match(await noKeyPage.getByTestId('remove-receipt-image-0').getAttribute('aria-label'), /Delete receipt photo 1/);
    await noKeyPage.getByTestId('remove-receipt-image-0').click();
    await noKeyPage.waitForFunction(() => /1 added/.test(document.querySelector('[data-testid="receipt-attachment-status"]')?.textContent || ''));
    assert.equal(await noKeyPage.getByTestId('source-receipt-card').locator('img').count(), 1, 'deleting a photo preserves the other attachment');
    await noKeyPage.reload();
    await noKeyPage.waitForFunction(() => document.querySelector('[data-live-app] main')?.dataset.currentStep === '2', null, { timeout: 30000 });
    assert.match(await noKeyPage.getByTestId('receipt-attachment-status').innerText(), /1 added/, 'photo deletion is saved in the draft');
    assert.equal(noKeyRequests, 0, 'the English attachment-only flow also makes no API request');
    await noKeyPage.evaluate(() => {
      delete window.showOpenFilePicker;
      const input = document.querySelector('[data-testid="receipt-attachment-input"]');
      window.__fallbackPickerCalls = 0;
      input.click = () => { window.__fallbackPickerCalls += 1; };
    });
    await noKeyPage.getByTestId('attach-receipt-image').click();
    await noKeyPage.waitForFunction(() => window.__fallbackPickerCalls === 1);
    assert.equal(await noKeyPage.getByTestId('receipt-attachment-input').getAttribute('accept'), null, 'the fallback input can browse Downloads instead of forcing an image-only media picker');
    await noKeyPage.evaluate(() => localStorage.setItem('billSplitterLanguage', 'zh-HK'));
    await noKeyPage.reload();
    await noKeyPage.waitForFunction(() => document.querySelector('[data-live-app] main')?.dataset.currentStep === '2', null, { timeout: 30000 });

    await noKeyPage.locator('.step-nav button').first().click();
    await ensureAIImportOpen(noKeyPage);
    const fencedJson = `\`\`\`json\n${JSON.stringify(filePayload)}\n\`\`\``;
    await noKeyPage.getByTestId('receipt-text-file').setInputFiles({
      name: 'translated-receipt.txt', mimeType: 'text/plain', buffer: Buffer.from(fencedJson, 'utf8')
    });
    await noKeyPage.waitForFunction(() => document.querySelector('[data-live-app] main')?.dataset.currentStep === '2', null, { timeout: 30000 });
    assert.equal(await noKeyPage.getByTestId('verify-item').count(), 1, 'a text file containing fenced JSON also imports locally');
    assert.match(await noKeyPage.getByTestId('verify-item').first().innerText(), /冰咖啡/);
    assert.equal(await noKeyPage.getByTestId('ai-import-bill-photo-reminder').isVisible(), true, 'imported JSON without a photo offers an optional attachment');
    assert.equal(noKeyRequests, 0, 'text-file JSON also makes no network request');

    await noKeyPage.locator('.step-nav button').first().click();
    await ensureAIImportOpen(noKeyPage);
    await noKeyPage.getByTestId('receipt-text-draft').fill(JSON.stringify(ambiguousJsonPayload));
    await noKeyPage.getByTestId('submit-receipt-text').click();
    await noKeyPage.waitForFunction(() => document.querySelector('[data-live-app] main')?.dataset.currentStep === '2', null, { timeout: 30000 });
    assert.equal(await noKeyPage.getByTestId('verify-item').count(), 7, 'synthetic ambiguous-amount JSON reaches the normal review step');
    assert.equal(await noKeyPage.getByTestId('item-amount-review').count(), 5, 'missing total, explicit mismatch, AI uncertainty, and raw S-containing amount fields are all blocked for review');
    const amountRows = await noKeyPage.getByTestId('verify-item').allInnerTexts();
    assert.match(amountRows[1], /(?:單價 .*55\.00 × 計價數量 8|Unit price .*55\.00 × priced quantity 8)/);
    assert.match(amountRows[1], /(?:單據總量未知|Bill quantity unknown)/);
    assert.match(amountRows[1], /(?:暫算 .*440\.00|provisional .*440\.00)/);
    assert.match(amountRows[2], /(?:行總額 .*55\.00.*不符|Line total .*55\.00 differs .*440\.00)/);
    assert.equal(await noKeyPage.getByTestId('verify-item').nth(3).getByTestId('item-amount-review').count(), 0, 'a clearly supplied 55 × 8 = 440 total remains accepted');
    assert.match(amountRows[4], /(?:金額待核對|Amount to verify)/, 'an AI-marked row with no readable amount is not presented as $0');
    assert.match(amountRows[5], /(?:金額待核對|Amount to verify)/, 'an S-prefixed raw unit price is not normalized into a verified amount');
    assert.match(amountRows[5], /(?:S 可能是 \$ 被誤認|S.*may be a misread \$)/);
    assert.match(amountRows[6], /(?:金額待核對|Amount to verify)/, 'an S-prefixed raw line total is not normalized into a verified amount');
    await noKeyPage.getByTestId('go-to-payer').click();
    assert.equal(await noKeyPage.locator('[data-live-app] main').getAttribute('data-current-step'), '2', 'unresolved amounts cannot pass to payer or settlement');
    assert.match(await noKeyPage.getByTestId('step-error').innerText(), /(?:行總額未核對|line total .*has not been checked)/i);
    await noKeyPage.getByTestId('edit-item').nth(1).click();
    assert.match(await noKeyPage.getByTestId('item-pricing-quantity').innerText(), /(?:計價數量 8|priced quantity 8)/);
    assert.equal(await noKeyPage.getByTestId('item-amount-review-editor').count(), 1, 'the expanded editor repeats the review warning');
    const verifiedTotals = noKeyPage.getByTestId('item-line-total');
    assert.equal(await verifiedTotals.count(), 5, 'each flagged row offers a direct line-total field');
    const reviewedTotals = ['55', '55', '12', '12.5', '12.5'];
    for (let index = reviewedTotals.length - 1; index >= 0; index -= 1) {
      await verifiedTotals.nth(index).fill(reviewedTotals[index]);
    }
    await noKeyPage.waitForFunction(() => document.querySelectorAll('[data-testid="item-amount-review"]').length === 0, null, { timeout: 10000 });
    assert.equal(await noKeyPage.getByTestId('item-amount-review').count(), 0, 'entering reviewed row totals clears the warning');
    await noKeyPage.getByTestId('go-to-payer').click();
    await noKeyPage.waitForFunction(() => document.querySelector('[data-live-app] main')?.dataset.currentStep === '3', null, { timeout: 15000 });
    await noKeyPage.waitForFunction(() => {
      const draft = JSON.parse(localStorage.getItem('billSplitterActiveDraftV1') || 'null');
      const items = draft?.data?.items;
      return Array.isArray(items) && items.length === 7
        && Number(items[1].total) === 55 && items[1].needsAmountReview === false
        && Number(items[2].total) === 55 && Number(items[3].total) === 440
        && Number(items[4].total) === 12
        && Number(items[5].total) === 12.5 && items[5].needsAmountReview === false
        && Number(items[6].total) === 12.5 && items[6].needsAmountReview === false;
    }, null, { timeout: 15000 });
    assert.equal(noKeyRequests, 0, 'the amount-review flow is entirely local for JSON imports');

    await noKeyPage.locator('.step-nav button').first().click();
    await ensureAIImportOpen(noKeyPage);
    await noKeyPage.getByTestId('receipt-text-draft').fill('拉麵 1 碗 100 元；消費税 8 元；應付 108 元');
    await noKeyPage.getByTestId('submit-receipt-text').click();
    await noKeyPage.getByTestId('receipt-text-import-error').waitFor({ state: 'visible' });
    assert.match(await noKeyPage.getByTestId('receipt-text-import-error').innerText(), /OpenRouter.*JSON|JSON.*OpenRouter/);
    assert.equal(noKeyRequests, 0, 'non-JSON text without a key is not sent anywhere');
    await noKeyPage.waitForFunction(text => JSON.parse(localStorage.getItem('billSplitterActiveDraftV1') || 'null')?.data?.receiptTextDraft === text,
      '拉麵 1 碗 100 元；消費税 8 元；應付 108 元', { timeout: 15000 });
    await noKeyPage.reload();
    await noKeyPage.waitForFunction(() => document.querySelector('[data-live-app] main')?.dataset.currentStep === '1', null, { timeout: 30000 });
    assert.equal(await noKeyPage.getByTestId('receipt-text-draft').inputValue(), '拉麵 1 碗 100 元；消費税 8 元；應付 108 元', 'unsent text is restored locally after reload');
    assert.equal(await noKeyPage.getByTestId('toggle-receipt-text-import').getAttribute('aria-expanded'), 'true', 'the text-import panel remains expanded after reload');
    assert.equal(noKeyRequests, 0, 'restoring unsent text does not call an API');
    await noKeyContext.close();

    const modelContext = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const modelPage = await modelContext.newPage();
    modelPage.on('pageerror', error => failures.push(error.message));
    await modelPage.route('https://openrouter.ai/api/v1/chat/completions', async route => {
      modelRequests += 1;
      const body = route.request().postDataJSON();
      capturedModel = body.model;
      const userMessage = body.messages?.find(message => message.role === 'user');
      const content = userMessage?.content;
      const parts = Array.isArray(content) ? content : [{ type: 'text', text: String(content || '') }];
      capturedText = parts.filter(part => part.type === 'text').map(part => part.text).join('\n');
      capturedImageCount = parts.filter(part => part.type === 'image_url').length;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ choices: [{ message: { content: JSON.stringify(textModelPayload) } }] })
      });
    });
    await initStorage(modelPage, {
      engine: 'openrouter', ocrEngine: 'openrouter',
      keys: { openrouter: 'local-test-key' }, model: DOTS,
      allowPaidModels: false, ocrModelPreferenceVersion: 5
    });
    await ensureAIImportOpen(modelPage);
    await modelPage.getByTestId('receipt-text-draft').fill(JSON.stringify({ items: [{ name: '負稅測試', price: 10, qty: 1, total: 10 }], taxTotal: -2, currency: 'HKD' }));
    await modelPage.getByTestId('submit-receipt-text').click();
    await modelPage.getByTestId('receipt-text-import-error').waitFor({ state: 'visible' });
    assert.equal(modelRequests, 0, 'semantically invalid JSON is rejected locally and never sent to OpenRouter');
    await modelPage.getByTestId('receipt-text-draft').fill(JSON.stringify({ items: [{ name: '負數量', price: 10, qty: -1, total: 10 }], currency: 'HKD' }));
    await modelPage.getByTestId('submit-receipt-text').click();
    await modelPage.getByTestId('receipt-text-import-error').waitFor({ state: 'visible' });
    assert.equal(modelRequests, 0, 'negative item quantities are rejected locally before any model request');
    const pastedText = '芒果糯米飯 1 份 65 泰銖\n收據總額 65 泰銖';
    await modelPage.getByTestId('receipt-text-draft').fill(pastedText);
    await modelPage.getByTestId('submit-receipt-text').click();
    await modelPage.waitForFunction(() => document.querySelector('[data-live-app] main')?.dataset.currentStep === '2', null, { timeout: 30000 });
    assert.equal(modelRequests, 1, 'plain translated text is structured by the selected free model');
    assert.equal(capturedModel, DOTS);
    assert.match(capturedText, /芒果糯米飯 1 份 65 泰銖/);
    assert.equal(capturedImageCount, 0, 'text-only requests contain no image payload');
    assert.match(capturedText, /amountUncertain/);
    assert.match(capturedText, /amountText/);
    assert.match(capturedText, /S12\.50/);
    assert.match(await modelPage.getByTestId('verify-item').first().innerText(), /芒果糯米飯/);
    assert.match(await modelPage.getByTestId('verify-summary').innerText(), /^1項/);
    assert.equal(await modelPage.getByTestId('ai-import-bill-photo-reminder').isVisible(), true, 'AI-structured text without a photo also offers an optional attachment');
    assert.match(await modelPage.getByTestId('ai-import-bill-photo-reminder').innerText(), /帳單圖片為選填/);
    assert.match(await modelPage.getByTestId('attach-receipt-image').innerText(), /選填.*加入帳單圖/);
    assert.equal(await modelPage.locator('[data-testid="items-step"] [data-testid="last-recognition-model"]').count(), 0);
    assert.deepEqual(failures, [], failures.join('\n'));
    await modelContext.close();

    const liveContext = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await liveContext.grantPermissions(['clipboard-read', 'clipboard-write']);
    await liveContext.route('https://gemini.google.com/**', route => route.abort());
    const livePage = await liveContext.newPage();
    livePage.on('pageerror', error => failures.push(`live clipboard: ${error.message}`));
    await initStorage(livePage, null);
    await ensureAIImportOpen(livePage);
    const liveButton = livePage.getByTestId('copy-prompt-open-google-ai');
    await liveButton.scrollIntoViewIfNeeded();
    const livePaint = await liveButton.evaluate(button => getComputedStyle(button).backgroundColor);
    assert.equal(livePaint, 'rgb(15, 107, 66)', 'a fresh host page paints the Google AI button current brand green before the first tap');
    if (process.env.SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.SCREENSHOT_DIR, { recursive: true });
      await livePage.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, 'google-ai-button-green.png') });
    }
    const popupPromise = livePage.waitForEvent('popup', { timeout: 8000 });
    await liveButton.click();
    await livePage.getByTestId('google-ai-guide').waitFor({ state: 'visible' });
    await livePage.waitForFunction(() => /提示詞已複製/.test(document.querySelector('[data-testid="google-ai-guide"]')?.textContent || ''));
    await livePage.getByTestId('google-ai-guide-continue').click();
    const popup = await popupPromise;
    await livePage.waitForFunction(async () => {
      try { return (await navigator.clipboard.readText()).includes('一個 Markdown JSON 程式碼區塊'); }
      catch (error) { return false; }
    }, null, { timeout: 5000 });
    const liveCopied = await livePage.evaluate(() => navigator.clipboard.readText());
    assert.ok(liveCopied.length > 400, 'the real clipboard holds the full prompt');
    assert.match(liveCopied, /"receiptTotal"/);
    if (process.env.SCREENSHOT_DIR) await livePage.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, 'google-ai-copy-confirmed.png') });
    await popup.close();
    assert.deepEqual(failures, [], failures.join('\n'));
    await liveContext.close();

    console.log('PASS: copied photo-reading JSON prompt; pasted/.txt JSON import, invalid JSON isolation, private unsent-text restore, negative item rejection; missing-bill reminder bilingual; attachment remains local.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });

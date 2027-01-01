// Run after starting the localhost static server documented in tests/README.md.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4220/';
const CHROMIUM_EXECUTABLE = process.env.CHROMIUM_EXECUTABLE || '/usr/bin/chromium';

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addInitScript(() => {
      localStorage.setItem('billSplitterFirstVisitVideoHubSeenV1', '1');
      localStorage.setItem('billSplitterLanguage', 'zh-HK');
      window.__tutorialWriteCalls = [];
      window.__watchTutorialWrites = false;
      if (window.IDBObjectStore) {
        for (const method of ['add', 'put', 'delete', 'clear']) {
          const original = IDBObjectStore.prototype[method];
          IDBObjectStore.prototype[method] = function (...args) {
            if (window.__watchTutorialWrites) window.__tutorialWriteCalls.push(method);
            return original.apply(this, args);
          };
        }
      }
    });

    const page = await context.newPage();
    const pageErrors = [];
    const externalWrites = [];
    let watchRequests = false;
    let fileChoosers = 0;
    page.on('pageerror', error => pageErrors.push(error.message));
    page.on('filechooser', () => { fileChoosers += 1; });
    page.on('request', request => {
      if (watchRequests && request.method() !== 'GET') externalWrites.push(`${request.method()} ${request.url()}`);
    });

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-current-step="1"]').waitFor({ timeout: 20000 });
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    const before = await page.evaluate(() => ({
      localStorage: JSON.stringify(Object.fromEntries(Array.from({ length: localStorage.length }, (_, index) => {
        const key = localStorage.key(index);
        return [key, localStorage.getItem(key)];
      }))),
      mainStep: document.querySelector('main')?.getAttribute('data-current-step'),
      inputValues: Array.from(document.querySelectorAll('main input, main textarea, main select')).map(element => element.value)
    }));
    await page.evaluate(() => { window.__watchTutorialWrites = true; });
    watchRequests = true;

    await page.locator('[data-testid="header-action-menu-toggle"]').click();
    await page.locator('[data-testid="start-tutorial"]').click();
    await page.locator('[data-testid="start-interactive-tutorial"]').click();
    const dialog = page.locator('[data-testid="tutorial-dialog"]');
    await dialog.waitFor();
    assert.equal(await page.locator('[data-tutorial-demo]').count(), 0, 'the screenshot guide must not mount a practice bill');
    for (let index = 0; index < 4; index += 1) {
      assert.equal(await dialog.getAttribute('data-step'), String(index + 1));
      const images = page.locator('[data-testid="tutorial-screen"]');
      for (let imageIndex = 0; imageIndex < await images.count(); imageIndex += 1) await images.nth(imageIndex).evaluate(image => image.decode());
      if (index < 3) await page.locator('[data-testid="tutorial-next"]').click();
    }
    await page.locator('[data-testid="tutorial-close"]').click();
    await dialog.waitFor({ state: 'detached' });
    await page.locator('[data-current-step="1"]').waitFor();

    const after = await page.evaluate(() => ({
      localStorage: JSON.stringify(Object.fromEntries(Array.from({ length: localStorage.length }, (_, index) => {
        const key = localStorage.key(index);
        return [key, localStorage.getItem(key)];
      }))),
      mainStep: document.querySelector('main')?.getAttribute('data-current-step'),
      inputValues: Array.from(document.querySelectorAll('main input, main textarea, main select')).map(element => element.value),
      idbWrites: window.__tutorialWriteCalls
    }));
    assert.equal(after.localStorage, before.localStorage, 'opening and closing the guide must leave local storage unchanged');
    assert.deepEqual(after.inputValues, before.inputValues, 'the guide must leave the live app fields unchanged');
    assert.deepEqual(after.idbWrites, [], 'the guide must not write IndexedDB data');
    assert.deepEqual(externalWrites, [], 'the guide must not send network writes');
    assert.equal(fileChoosers, 0, 'the guide must not open a file picker');
    assert.deepEqual(pageErrors, [], 'the guide must not raise browser errors');
    assert.equal(after.mainStep, before.mainStep, 'closing should return to the unchanged live app');
    await context.close();
  } finally {
    await browser.close();
  }
  console.log('tutorial-safety: screenshots only, with no bill/storage/API/file side effects and the live app restored');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

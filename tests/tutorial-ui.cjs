// Run a local static server first. Requires Playwright; the app has no build step.
// PLAYWRIGHT_MODULE=/path/to/playwright CHROMIUM_EXECUTABLE=/usr/bin/chromium BASE_URL=http://127.0.0.1:4220/ node tests/tutorial-ui.cjs
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4220/';
const CHROMIUM_EXECUTABLE = process.env.CHROMIUM_EXECUTABLE || '/usr/bin/chromium';
const titles = {
  zh: ['讀單據', '核對項目與認帳', '設定及計算', '查看及分享結果'],
  en: ['Read the receipt', 'Check items and claims', 'Set up and calculate', 'Review and share results']
};
const screens = [['receipt'], ['items', 'claims'], ['split', 'payments'], ['results', 'report-options']];
const copyChecks = {
  zh: [['Gemini', 'API Key', '5 張'], ['留空', '稅', '認帳'], ['墊支人', '收款方式', '平均'], ['同一條連結', '收據', '詳細版']],
  en: [['Gemini', 'API key', '5'], ['blank', 'tax', 'claims'], ['payer', 'payment', 'equally'], ['same link', 'receipts', 'detailed']]
};

async function setLanguage(context, language) {
  await context.addInitScript(value => {
    localStorage.setItem('billSplitterFirstVisitVideoHubSeenV1', '1');
    localStorage.setItem('billSplitterLanguage', value);
  }, language === 'en' ? 'en' : 'zh-HK');
}

async function openGuide(page, language) {
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-current-step="1"]').waitFor({ timeout: 20000 });
  await page.locator('[data-testid="header-action-menu-toggle"]').click();
  await page.locator('[data-testid="start-tutorial"]').click();
  await page.locator('[data-testid="tutorial-hub"]').waitFor();
  assert.equal(await page.locator('[data-testid="manga-guide-card"]').count(), 0, 'the obsolete illustrated guide must be removed');
  const currentVideo = './assets/bill-splitter-operation-cantonese-v11.mp4?v=20270101-1';
  assert.equal(await page.locator('[data-testid="tutorial-operation-video"] source').getAttribute('src'), currentVideo, 'keep the current Cantonese video in the tutorial hub');
  assert.equal(await page.locator('[data-testid="start-interactive-tutorial"]').count(), 1);
  await page.locator('[data-testid="start-interactive-tutorial"]').click();
  const dialog = page.locator('[data-testid="tutorial-dialog"]');
  await dialog.waitFor();
  assert.equal(await dialog.getAttribute('aria-modal'), 'true');
  assert.equal(await page.locator('[data-tutorial-demo]').count(), 0, 'the guide must show real screenshots, not a re-created demo app');
  assert.equal((await page.locator('[data-testid="tutorial-stage-title"]').innerText()).trim(), titles[language][0]);
}

async function checkStep(page, language, index) {
  const dialog = page.locator('[data-testid="tutorial-dialog"]');
  assert.equal((await page.locator('[data-testid="tutorial-stage-title"]').innerText()).trim(), titles[language][index]);
  assert.equal(await dialog.getAttribute('data-step'), String(index + 1));
  const copy = (await page.locator('[data-testid="tutorial-stage-copy"]').innerText()).toLowerCase();
  for (const phrase of copyChecks[language][index]) assert.ok(copy.includes(phrase.toLowerCase()), `step ${index + 1} should explain ${phrase}`);
  const images = page.locator('[data-testid="tutorial-screen"]');
  const suffix = language === 'en' ? 'en' : 'zh';
  assert.equal(await images.count(), screens[index].length, 'each step should show the relevant current-UI screenshot(s)');
  for (let i = 0; i < screens[index].length; i += 1) {
    const image = images.nth(i);
    await image.evaluate(element => element.decode());
    const info = await image.evaluate(element => ({ src: element.getAttribute('src'), width: element.naturalWidth, height: element.naturalHeight, alt: element.alt }));
    assert.ok(info.src.includes(`${screens[index][i]}-${suffix}.jpg`), `step ${index + 1} should use the ${screens[index][i]} current-app image`);
    assert.equal(info.width, 390, 'screenshots must retain their captured phone width');
    assert.equal(info.height, 844, 'screenshots must retain their captured phone height');
    assert.ok(info.alt.length > 10, 'each screenshot needs descriptive alternative text');
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'the guide must not overflow horizontally');
  const rect = await dialog.boundingBox();
  assert.ok(rect && rect.width <= page.viewportSize().width, 'the guide dialog must fit the viewport width');
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
  try {
    // Keep the first-use tutorial video and tutorial-center item 2 on the same current Cantonese clip.
    const firstUseContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await firstUseContext.addInitScript(() => localStorage.setItem('billSplitterLanguage', 'zh-HK'));
    const firstUsePage = await firstUseContext.newPage();
    await firstUsePage.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await firstUsePage.locator('[data-testid="first-use-overview-video"]').waitFor({ timeout: 20000 });
    assert.equal(await firstUsePage.locator('[data-testid="first-use-overview-video"] source').getAttribute('src'), './assets/bill-splitter-operation-cantonese-v11.mp4?v=20270101-1');
    await firstUsePage.locator('[data-testid="first-use-overview-back"]').click();
    await firstUseContext.close();

    for (const viewport of [{ width: 320, height: 700 }, { width: 1280, height: 800 }]) {
      const context = await browser.newContext({ viewport });
      await setLanguage(context, 'zh');
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));
      await openGuide(page, 'zh');
      const next = page.locator('[data-testid="tutorial-next"]');
      const previous = page.locator('[data-testid="tutorial-previous"]');
      for (let index = 0; index < titles.zh.length; index += 1) {
        await checkStep(page, 'zh', index);
        assert.equal(await previous.count(), index === 0 ? 0 : 1);
        if (index === 1) {
          await previous.click();
          await checkStep(page, 'zh', 0);
          await next.click();
        }
        if (index < titles.zh.length - 1) await next.click();
      }
      assert.match((await next.innerText()).trim(), /完成教學|Finish/);
      await next.click();
      await page.locator('[data-testid="tutorial-dialog"]').waitFor({ state: 'detached' });
      await page.locator('[data-current-step="1"]').waitFor();
      assert.deepEqual(pageErrors, [], 'the guide should close without browser errors');
      await context.close();
    }

    const englishContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await setLanguage(englishContext, 'en');
    const englishPage = await englishContext.newPage();
    const englishErrors = [];
    englishPage.on('pageerror', error => englishErrors.push(error.message));
    await openGuide(englishPage, 'en');
    for (let index = 0; index < titles.en.length; index += 1) {
      await checkStep(englishPage, 'en', index);
      if (index < titles.en.length - 1) await englishPage.locator('[data-testid="tutorial-next"]').click();
    }
    assert.deepEqual(englishErrors, [], 'the English guide should render without browser errors');
    await englishContext.close();
  } finally {
    await browser.close();
  }
  console.log('tutorial-ui: four bilingual current-UI steps, genuine screenshots, preserved Cantonese video, and phone/desktop layout passed');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

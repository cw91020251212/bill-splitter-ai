'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || '/tmp/ui-qa/node_modules/playwright');
const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:4178/');
if (!['127.0.0.1', 'localhost'].includes(base.hostname) && process.env.PUBLIC_STATIC_QA !== '1') {
  throw new Error('Public pages require PUBLIC_STATIC_QA=1.');
}
const items = [
  { id: '01', name: '有確認資料', totalQty: 6, unit: '杯' },
  { id: '02', name: '未確認資料', totalQty: null, unit: '' },
  { id: '03', name: '自訂單位', totalQty: 3, unit: '盒' },
  { id: '04', name: '未有總數', totalQty: null, unit: '杯' },
  { id: '05', name: '未有單位', totalQty: 6, unit: '' }
];
const url = new URL('claim.html', base);
url.searchParams.set('lang', 'zh-HK');
url.hash = `data=${Buffer.from(JSON.stringify(items)).toString('base64url')}`;
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE || '/usr/bin/chromium', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.route('**/*', route => {
      const requestUrl = new URL(route.request().url());
      if (requestUrl.origin !== base.origin || route.request().method() !== 'GET') return route.abort();
      return route.continue();
    });
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.locator('#claim-content').waitFor({ state: 'visible' });
    const cards = page.locator('.item-card');
    const known = cards.nth(0).locator('.unit-select');
    const unknown = cards.nth(1).locator('.unit-select');
    const custom = cards.nth(2).locator('.unit-select');
    for (let i = 0; i < await cards.count(); i++) {
      assert.equal(await cards.nth(i).locator('[data-claim-mode="none"]').getAttribute('aria-pressed'), 'true', `new item ${i} starts as not ordered`);
      assert.equal(await cards.nth(i).locator('[data-claim-mode="none"]').innerText(), '未叫');
    }
    await cards.nth(0).locator('[data-claim-mode="personal"]').click();
    await cards.nth(1).locator('[data-claim-mode="personal"]').click();
    await cards.nth(2).locator('[data-claim-mode="personal"]').click();
    await cards.nth(1).locator('.qty-input').fill('5');
    assert.equal(await unknown.isDisabled(), true, 'unknown receipt total and unit must not present a nonfunctional selector');
    assert.match(await cards.nth(1).locator('.claim-mode-hint').innerText(), /單據.*總數.*單位.*發起人/);
    assert.equal(await cards.nth(3).locator('.unit-select').isDisabled(), true, 'unit alone cannot establish an actual quantity');
    assert.equal(await cards.nth(4).locator('.unit-select').isDisabled(), true, 'quantity alone cannot establish a unit');
    assert.equal(await known.isEnabled(), true, 'confirmed unit is selectable');
    assert.notEqual(await known.evaluate(el => getComputedStyle(el).color), 'rgba(0, 0, 0, 0)', 'unselected unit prompt is visible');
    await page.setViewportSize({ width: 320, height: 844 });
    async function promptFits() {
      return known.evaluate(el => {
        const style = getComputedStyle(el);
        const canvas = document.createElement('canvas').getContext('2d');
        canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        return canvas.measureText(el.options[0].label).width <= el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      });
    }
    assert.equal(await promptFits(), true, 'Chinese unit prompt fits a 320px mobile screen');
    assert.equal(await known.locator('option[value="cup"]').isEnabled(), true);
    assert.equal(await known.locator('option[value="bowl"]').isDisabled(), true, 'mismatched units stay disabled');
    await known.selectOption('cup');
    assert.equal(await known.inputValue(), 'cup');
    await custom.selectOption('receipt');
    assert.equal(await custom.inputValue(), 'receipt', 'custom receipt unit remains selectable');
    await cards.nth(1).locator('[data-claim-mode="shared"]').click();
    assert.equal(await unknown.isDisabled(), true);
    await cards.nth(1).locator('.qty-input').fill('5');
    await page.locator('#person-name').fill('測試');
    assert.match(await page.locator('#reply-preview').inputValue(), /未確認資料.*5/);
    await page.locator('#language-toggle').click();
    assert.equal(await known.inputValue(), 'cup', 'language switch preserves unit selection');
    assert.equal(await custom.inputValue(), 'receipt');
    assert.equal(await unknown.isDisabled(), true);
    assert.equal(await promptFits(), true, 'English unit prompt fits a 320px mobile screen');
    await cards.nth(1).locator('[data-claim-mode="personal"]').click();
    assert.match(await cards.nth(1).locator('.claim-mode-hint').innerText(), /receipt total or unit is missing.*organizer/i);
    console.log('PASS: known and custom units selectable; unavailable data explained; shared mode and language change work');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

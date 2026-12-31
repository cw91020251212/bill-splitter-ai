'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4178/';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(base)) throw new Error('Local server only');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  try {
    await page.addInitScript(() => { window.Tesseract = { createWorker: async () => ({ setParameters: async () => {}, recognize: async () => ({data:{lines:[]}}), terminate: async () => {} }) }; });
    let received;
    const requestArrived = new Promise(resolve => { received = resolve; });
    await page.route('https://openrouter.ai/api/v1/chat/completions', async route => {
      received();
      await gate;
      const result = {items:[{name:'測試項目', nameEn:'Test item', original:'Test',price:100,qty:1,total:100}], adjustments:[],taxTotal:0,taxNote:'',currency:'HKD',date:null,receiptTotal:100};
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({choices:[{message:{content:JSON.stringify(result)}}]})});
    });
    await page.goto(new URL('tests/README.md', base).toString(), {waitUntil:'domcontentloaded'});
    await page.evaluate(() => {
      localStorage.clear(); sessionStorage.clear();
      localStorage.setItem('billSplitterFirstVisitVideoHubSeenV1','1');
      localStorage.setItem('billSplitterLanguage','zh-HK');
      localStorage.setItem('billSplitterHistory','[]');
      localStorage.setItem('billSplitterApiConfig', JSON.stringify({engine:'openrouter',ocrEngine:'openrouter',keys:{openrouter:'local-test-key'},model:'dots-studio/dots-3-note-preview:free',allowPaidModels:false,ocrModelPreferenceVersion:5}));
    });
    await page.goto(base, {waitUntil:'networkidle', timeout:60000});
    await page.getByTestId('toggle-photo-method').click();
    await page.getByTestId('receipt-ocr-file-input').setInputFiles(path.join(__dirname, 'fixtures', 'receipt-preview.png'));
    await page.getByTestId('redaction-next-or-finish').click();
    await Promise.race([requestArrived, new Promise((_,reject)=>setTimeout(()=>reject(new Error('Mock scan request did not start')),30000))]);
    assert.equal(await page.getByTestId('ocr-progress').isVisible(),true,'scan progress appears');
    await page.getByTestId('toggle-photo-method').click();
    assert.equal(await page.getByTestId('toggle-photo-method').getAttribute('aria-expanded'),'false');
    assert.equal(await page.getByTestId('ocr-progress').isVisible(),true,'progress stays visible while the method is collapsed');
    assert.equal(await page.getByTestId('open-free-key-settings').isVisible().catch(()=>false),false,'key settings hide when collapsed');
    release();
    await page.waitForFunction(() => document.querySelector('[data-live-app] main')?.dataset.currentStep === '2',null,{timeout:30000});
    await page.getByText('測試項目',{exact:false}).first().waitFor({state:'visible'});
    console.log('PASS: collapsing method 2 keeps progress visible and the intercepted scan completes.');
  } finally { release?.(); await context.close(); await browser.close(); }
})().catch(e=>{console.error(e);process.exit(1)});

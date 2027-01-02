const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const release = 'v195-three-methods-20261231';
const cacheVersion = 'v204-workflow-spotlight-20270102';

function linearize(channel) {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}
function contrastWithWhite(hex) {
  return contrast(hex, '#ffffff');
}
function contrast(foreground, background) {
  const luminance = hex => {
    const channels = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
    return 0.2126 * linearize(channels[0]) + 0.7152 * linearize(channels[1]) + 0.0722 * linearize(channels[2]);
  };
  const lighter = Math.max(luminance(foreground), luminance(background));
  const darker = Math.min(luminance(foreground), luminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}
function ruleBlock(css, selector) {
  const start = css.indexOf(selector);
  assert.ok(start >= 0, selector);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  return css.slice(start, close + 1);
}
function fillColors(block) {
  const background = [...block.matchAll(/background(?:-image|-color)?:[^;]+;/g)].map(match => match[0]).join(' ');
  return [...background.matchAll(/#([0-9a-fA-F]{6})/g)].map(match => `#${match[1].toLowerCase()}`);
}

test('Google AI button keeps a green host-primary default without repainting every primary button', () => {
  const html = read('index.html');
  const css = read('theme.css');
  const line = marker => html.split('\n').find(row => row.includes(marker));
  const buttonLine = marker => html.split('\n').find(row => row.includes(marker) && row.includes('<Button'));
  const google = buttonLine('data-testid="copy-prompt-open-google-ai"');
  const outline = buttonLine('data-testid="copy-receipt-json-prompt"');
  const submit = buttonLine('data-testid="submit-receipt-text"');
  const camera = buttonLine('data-testid="receipt-camera"');
  const report = buttonLine('data-testid="calculate-split"');
  const menu = line('className="header-action-menu-trigger');
  assert.match(google, /variant="primary"/);
  assert.match(google, /\bhost-primary\b/);
  assert.match(outline, /variant="outline"/);
  assert.doesNotMatch(outline, /\bhost-primary\b/);
  assert.doesNotMatch(outline, /\btext-white\b/);
  assert.match(submit, /\bhost-primary\b/);
  assert.match(camera, /\bhost-primary\b/);
  assert.match(report, /\bhost-primary\b/);
  assert.match(menu, /\bgreen-action-dark\b/);
  const host = ruleBlock(css, '#root button.host-primary.green-action:not(.green-action-dark):not(:disabled) {');
  const hostSvg = ruleBlock(css, '#root button.host-primary.green-action:not(.green-action-dark):not(:disabled) svg');
  const light = ruleBlock(css, '#root main button.green-action:not(.host-primary):not(:disabled) {');
  assert.match(host, /color:\s*#fff\s*!important/);
  assert.match(host, /text-shadow:\s*0 1px 2px rgba\(0,\s*0,\s*0,\s*\.42\)\s*!important/);
  assert.doesNotMatch(host, /color:\s*#000/);
  assert.match(host, /background-color:\s*#0f6b42\s*!important/i);
  assert.doesNotMatch(css, /background-color:\s*#2f9d68\s*!important/);
  assert.match(hostSvg, /color:\s*#fff\s*!important/);
  assert.match(light, /background-image:\s*var\(--brand-action-gradient\)\s*!important/);
  assert.match(light, /background-color:\s*#0f6b42\s*!important/i);
  assert.match(light, /(?:^|\n)\s*color:\s*#fff\s*!important/);
  for (const [label, block] of [['host-primary', host], ['host-primary hover', ruleBlock(css, '#root button.host-primary.green-action:not(.green-action-dark):not(:disabled):hover')], ['host-primary active', ruleBlock(css, '#root button.host-primary.green-action:not(.green-action-dark):not(:disabled):active')]]) {
    const fills = fillColors(block);
    assert.ok(fills.length >= 1, `${label} declares a fill`);
    for (const fill of fills) {
      const ratio = contrastWithWhite(fill);
      assert.ok(ratio >= 4.5, `${label} ${fill} vs white is ${ratio.toFixed(2)}, need >= 4.5`);
    }
  }
  assert.ok(contrastWithWhite('#2c3330') >= 4.5, 'dark text on the white secondary action still clears AA');
});

test('Google AI copies the receipt prompt before opening Gemini and does not claim a failed copy', () => {
  const html = read('index.html');
  const start = html.indexOf('const copyPromptAndOpenGoogleAI = () => {');
  const end = html.indexOf('const renderTextImportReceiptAttachmentCard', start);
  const fn = html.slice(start, end);
  const openAt = html.indexOf("window.open('https://gemini.google.com/app'");
  assert.ok(start > 0 && end > start && openAt > 0, 'Gemini is opened by a separate tutorial continue action');
  assert.match(html.slice(html.indexOf('const continueToGoogleAI ='), html.indexOf('const renderTextImportReceiptAttachmentCard')), /window\.open\('https:\/\/gemini\.google\.com\/app'/);
  assert.ok(fn.indexOf('startClipboardWrite(prompt)') >= 0 && fn.indexOf('copyTextForGoogleAI(prompt)') > fn.indexOf('startClipboardWrite(prompt)'), 'prompt copy is initiated before showing the guide');
  assert.match(fn, /setShowGoogleAiGuide\(true\)/);
  assert.match(html, /data-testid=\"google-ai-guide-continue\"/);
  assert.match(fn, /setGoogleAiClipboardPending\(true\)/);
  assert.match(html, /value=\{receiptTextDraft\}/);
  assert.match(html, /disabled=\{tutorialDemo \|\| isAnalyzing \|\| \(!String\(receiptTextDraft \|\| ''\)\.trim\(\) && !googleAiClipboardPending\)\}/);
  assert.match(html, /if \(!text\)/);
  assert.equal(fn.slice(0, fn.indexOf('const continueToGoogleAI')).includes('window.open('), false, 'the first action does not leave the page');
  assert.equal(fn.includes('copyToClipboard('), false, 'the combined action does not use the toast-on-attempt helper');
  assert.match(html, /提示詞未能複製/);
  assert.match(html, /The prompt was not copied/);
  const submit = html.slice(html.indexOf('const submitReceiptTextImport ='), html.indexOf('const handleReceiptTextFileUpload =', html.indexOf('const submitReceiptTextImport =')));
  assert.match(submit, /navigator\.clipboard\?\.readText/);
  assert.match(submit, /handleFileUpload/);
  assert.match(html, /navigator\.clipboard\.writeText\(value\)/);
  assert.match(html, /document\.execCommand\('copy'\) === true/);
  assert.match(html, /textarea\.setSelectionRange\(0, text\.length\)/);
  const prompt = html.slice(html.indexOf('const RECEIPT_JSON_IMPORT_PROMPT_ZH'), html.indexOf('const RECEIPT_JSON_IMPORT_PROMPT_EN'));
  assert.match(prompt, /一個 Markdown JSON 程式碼區塊/);
  assert.match(prompt, /"receiptTotal"/);
  assert.ok(prompt.length > 400);
});

test('Gemini guide starts hidden and only the large Gemini action opens it', () => {
  const html = read('index.html');
  const card = html.slice(html.indexOf('<Card data-testid="receipt-text-import"'), html.indexOf('</Card>', html.indexOf('<Card data-testid="receipt-text-import"')));
  const button = card.split('\n').find(line => line.includes('data-testid="copy-prompt-open-google-ai"'));
  const actionStart = html.indexOf('const copyPromptAndOpenGoogleAI = () => {');
  const actionEnd = html.indexOf('const continueToGoogleAI =', actionStart);
  const action = html.slice(actionStart, actionEnd);

  assert.match(html, /const \[showGoogleAiGuide, setShowGoogleAiGuide\] = useState\(false\)/);
  assert.match(button, /onClick=\{copyPromptAndOpenGoogleAI\}/);
  assert.match(action, /setShowGoogleAiGuide\(true\)/);
  assert.equal((html.match(/setShowGoogleAiGuide\(true\)/g) || []).length, 1, 'only the Gemini primary action should open the guide');
  assert.doesNotMatch(card, /data-testid="external-ai-steps"/);
  assert.doesNotMatch(card, /gemini-operation-guide\.webp/);
});

test('Gemini guide modal shows three separate large images before their small step captions', () => {
  const html = read('index.html');
  const guideStart = html.lastIndexOf('{showGoogleAiGuide &&');
  const guideEnd = html.indexOf('{/* Header */}', guideStart);
  const guide = html.slice(guideStart, guideEnd);
  const importStart = html.indexOf('htmlFor="receipt-text-draft"');
  const importEnd = html.indexOf('data-testid="choose-receipt-text-file"', importStart);
  const importArea = html.slice(importStart, importEnd);
  const imageIds = [1, 2, 3].map(step => `data-testid="google-ai-guide-image-${step}"`);
  const captionIds = [1, 2, 3].map(step => `data-testid="google-ai-guide-step-${step}"`);
  const expectedSources = [
    './assets/gemini-step1-clean.webp',
    './assets/gemini-step2-clean.webp',
    './assets/gemini-step3-clean.webp'
  ];
  const imagePositions = imageIds.map(id => guide.indexOf(id));
  const captionPositions = captionIds.map(id => guide.indexOf(id));

  assert.match(guide, /role="dialog" aria-modal="true"/);
  assert.match(guide, /^\{showGoogleAiGuide &&/);
  assert.ok(imagePositions.every(position => position >= 0), 'all three screenshots should be inside the modal');
  assert.ok(captionPositions.every(position => position >= 0), 'each screenshot should have a matching step caption');
  assert.deepEqual([...imagePositions].sort((a, b) => a - b), imagePositions, 'screenshots should appear in step order');
  for (let i = 0; i < 3; i++) {
    assert.ok(imagePositions[i] < captionPositions[i], `step ${i + 1} image must precede its caption`);
    const imageLine = guide.split('\n').find(line => line.includes(imageIds[i]));
    assert.match(imageLine, new RegExp(`src="\\.\\/${expectedSources[i].replace('./', '')}"`));
    assert.match(imageLine, /w-full/);
  }
  assert.match(guide, /google-ai-guide-step-1"[^>]*>[\s\S]*?1[\s\S]*?貼上提示詞/);
  assert.match(guide, /google-ai-guide-step-2"[^>]*>[\s\S]*?2[\s\S]*?加入收據相片/);
  assert.match(guide, /google-ai-guide-step-3"[^>]*>[\s\S]*?3[\s\S]*?複製 Gemini 的完整回答/);
  const step1 = guide.slice(captionPositions[0], guide.indexOf('</figcaption>', captionPositions[0]));
  const step2 = guide.slice(captionPositions[1], guide.indexOf('</figcaption>', captionPositions[1]));
  assert.match(step1, /先不要送出/);
  assert.match(step2, /選取收據相片，再送出/);
  assert.match(guide, /google-ai-guide-continue/);
  assert.match(guide, /google-ai-guide-cancel/);
  assert.doesNotMatch(guide, /gemini-operation-guide\.webp/);
  assert.match(importArea, /已從 Gemini 返回？請在此貼上完整回答/);
  assert.match(importArea, /貼上 JSON、收據文字或 AI 結果/);
  assert.match(importArea, /貼上後，按「整理這段文字」/);
  assert.doesNotMatch(importArea, /第 2 步加入收據相片|add the receipt photo in Step 2/);
});

test('Gemini guide images use natural size and the old composite is not rendered', () => {
  const html = read('index.html');
  for (const step of [1, 2, 3]) {
    const imageLine = html.split('\n').find(line => line.includes(`data-testid="google-ai-guide-image-${step}"`));
    assert.ok(imageLine, `step ${step} image is present`);
    assert.match(imageLine, /h-auto/);
    assert.match(imageLine, /alt=/);
  }
  assert.doesNotMatch(html, /gemini-operation-guide\.webp/);
});

test('failed clipboard copy offers the complete prompt for manual copying', () => {
  const html = read('index.html');
  const guide = html.slice(html.indexOf('data-testid="google-ai-guide"'), html.indexOf('{/* Header */}'));
  assert.match(guide, /googleAiCopyStatus === 'failed'/);
  assert.match(guide, /data-testid="google-ai-manual-prompt"/);
  assert.match(guide, /長按下方文字，選取全部並複製/);
  assert.match(guide, /RECEIPT_JSON_IMPORT_PROMPT_EN : RECEIPT_JSON_IMPORT_PROMPT_ZH/);
});

test('Gemini receipt heading uses clear copy and compact size with mobile wrapping', () => {
  const index = read('index.html');
  const css = read('theme.css');
  const title = index.split('\n').find(row => row.includes('data-testid="receipt-text-import-title"'));
  assert.match(title, /用 Gemini 讀收據/);
  assert.match(title, /text-base/);
  assert.doesNotMatch(title, /text-sm|text-lg/);
  assert.match(css, /\[data-testid="receipt-text-import-title-row"\][\s\S]*?flex-wrap:\s*wrap/);
  assert.match(css, /\.step1-compact-heading\s*\{\s*font-size:\s*calc\(16px \* var\(--app-font-scale, 1\)\)/);
});

test('PWA icon launches navigate an existing app window to the main app start URL', () => {
  const index = read('index.html');
  const claim = read('claim.html');
  const manifest = JSON.parse(read('manifest.webmanifest'));
  const manifestLink = new RegExp(`rel="manifest" href="\\./manifest\\.webmanifest\\?v=${release}"`);
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.launch_handler?.client_mode, 'navigate-existing');
  assert.match(index, manifestLink);
  assert.match(claim, manifestLink);
});

test('R186 cache epoch and R170 app version are consistent across the app pages', () => {
  const index = read('index.html');
  const sw = read('sw.js');
  const pwa = read('pwa.js');
  assert.match(index, new RegExp(`theme\\.css\\?v=${release}`));
  assert.match(index, new RegExp(`ui-refresh\\.css\\?v=${release}`));
  assert.match(index, new RegExp(`pwa\\.js\\?v=${release}`));
  for (const script of ['sync-diagnostics', 'card-redaction', 'card-share-review']) {
    assert.match(index, new RegExp(`${script}\\.js\\?v=${release}`));
  }
  assert.match(index, new RegExp(`name="bill-app-release" content="${release}"`));
  assert.match(index, />R170</);
  assert.doesNotMatch(index, /v142-dark-green-white-label-20261114/);
  assert.doesNotMatch(index, />R148</);
  assert.doesNotMatch(index, />R147</);
  assert.doesNotMatch(index, />R146</);
  assert.doesNotMatch(index, />R142</);
  assert.match(sw, new RegExp(`const CACHE_VERSION = '${cacheVersion}'`));
  assert.match(pwa, new RegExp(`var RELEASE_VERSION = '${release}'`));
  assert.match(pwa, /version: 'R170'/);
  assert.match(index, /data-testid="external-ai-action-backdrop"/);
  assert.match(index, /setShowExternalAiActionOverlay\(true\)/);
  for (const name of ['claim.html', 'detailed-view.html']) {
    const text = read(name);
    assert.equal(text.includes('theme.css'), false, `${name} must not load host theme.css`);
    assert.equal(text.includes('pwa.js'), false, `${name} must not load host pwa.js`);
    assert.match(text, new RegExp(`ui-refresh\\.css\\?v=${release}`), `${name} must use the current R170 stylesheet cache token`);
    assert.equal(text.includes('copy-prompt-open-google-ai'), false, name);
    assert.equal(text.includes('host-primary'), false, name);
    assert.equal(text.includes('copyPromptAndOpenGoogleAI'), false, name);
    assert.equal(text.includes('icons.refresh'), false, name);
    assert.equal(text.includes('#ffe566'), false, name);
  }
});

test('R146 white action labels, yellow icons, Gemini copy, and bold labels stay on the host', () => {
  const index = read('index.html');
  const css = read('theme.css');
  const publish = index.split('\n').find(row => row.includes('<Button data-testid="publish-same-link-result"'));
  const updateIcon = index.split('\n').find(row => row.includes('更新結果'));
  const whatsapp = index.split('\n').find(row => row.includes('<Button data-testid="friend-whatsapp-share"'));
  const copy = index.split('\n').find(row => row.includes('<Button data-testid="copy-friend-share-link"'));
  const geminiButton = index.split('\n').find(row => row.includes('data-testid="copy-prompt-open-google-ai"'));
  assert.match(updateIcon, /icons\.refresh/);
  assert.doesNotMatch(updateIcon, /icons\.share/);
  assert.match(whatsapp, /icons\.share/);
  assert.doesNotMatch(whatsapp, /icons\.refresh/);
  assert.match(copy, /icons\.copy/);
  assert.match(index, /refresh: '<path d="M3 12a9 9 0 0 1 9-9/);
  const actionLabel = ruleBlock(css, '#root button.host-primary.green-action:not(:disabled):not([data-testid="copy-prompt-open-google-ai"]) {');
  assert.match(actionLabel, /color:\s*#fff\s*!important/);
  assert.match(actionLabel, /text-shadow:\s*0 1px 1px rgba\(0,\s*0,\s*0,\s*\.35\)\s*!important/);
  const whiteOnLightest = contrast('#ffffff', '#29835f');
  const whiteOnMid = contrast('#ffffff', '#1d7349');
  assert.ok(whiteOnLightest >= 4.5, `white vs #29835f is ${whiteOnLightest.toFixed(2)}, need >= 4.5`);
  assert.ok(whiteOnMid >= 4.5, `white vs #1d7349 is ${whiteOnMid.toFixed(2)}, need >= 4.5`);
  assert.ok(contrast('#ffffff', '#29835f') >= 4.5, 'white descriptions still clear 4.5:1 on the lightest fill');
  for (const [letter, hex, fill] of [['blue', '#4285F4', '#29835f'], ['red', '#EA4335', '#29835f'], ['wordmark yellow', '#FBBC05', '#29835f'], ['green', '#34A853', '#29835f']]) {
    assert.match(css, new RegExp(hex, 'i'), `${letter} keeps official ${hex}`);
  }
  assert.match(css, /\.gw-blue[\s\S]*#4285F4/);
  assert.match(css, /\.gw-red[\s\S]*#EA4335/);
  assert.match(css, /\.gw-yellow[\s\S]*#FBBC05/);
  assert.match(css, /\.gw-green[\s\S]*#34A853/);
  assert.match(css, /text-shadow:[\s\S]*rgba\(255,\s*248,\s*220/);
  assert.match(geminiButton, /開始用 Gemini 讀收據/);
  assert.doesNotMatch(geminiButton, /className="gw/);
  assert.match(css, /#root button \{ font-weight: 700; \}/);
  assert.match(css, /#root \.step-nav button \{ font-weight: 600; \}/);
  assert.match(css, /#root button \.btn-aside \{ font-weight: 400; \}/);
  assert.match(index, /className="btn-aside"/);
  assert.match(css, /background-color:\s*#e7ebe8\s*!important/);
  assert.match(css, /border-color:\s*#d2d8d4\s*!important/);
  assert.match(css, /color:\s*#9aa39d\s*!important/);
  assert.match(index, /text-size-face-sm/);
  assert.match(index, /text-size-face-md/);
  assert.match(index, /text-size-face-lg/);
  assert.match(index, /min-height:\s*52px/);
  assert.equal(publish.includes('host-primary') || updateIcon.includes('icons.refresh'), true);
  const shareClaim = index.split('\n').find(row => row.includes('<Button data-testid="open-claim-share-button"'));
  const copyClaim = index.split('\n').find(row => row.includes('<Button data-testid="copy-friend-claim-link"'));
  assert.match(shareClaim, /\bhost-primary\b/);
  assert.doesNotMatch(copyClaim, /\bhost-primary\b/);
  assert.match(index, /bi\('分享', 'Share'\)/);
  const shareLabel = ruleBlock(css, '#root button.host-primary.green-action[data-testid="open-claim-share-button"]:not(:disabled):not([data-testid="copy-prompt-open-google-ai"])');
  const shareIcon = ruleBlock(css, '#root button.host-primary.green-action[data-testid="open-claim-share-button"]:not(:disabled) svg');
  assert.match(shareLabel, /color:\s*#fff\s*!important/);
  assert.match(shareLabel, /text-shadow:\s*0 1px 1px rgba\(0,\s*0,\s*0,\s*\.35\)\s*!important/);
  assert.match(shareIcon, /color:\s*#ffe566\s*!important/);
  assert.doesNotMatch(shareLabel, /#ffe566/);
});


test('screenshot-circled card outlines are continuous reference-gray hairlines', () => {
  const css = read('theme.css');
  assert.match(css, /#root \.api-settings-card,[\s\S]*?border: 1px solid #74798e !important/);
  assert.match(css, /#root \.api-settings-card button\[data-testid="open-free-key-settings"\][\s\S]*?border: 1px solid #74798e !important/);
  assert.match(css, /#root \.choice-divider::before,[\s\S]*?background: #74798e !important/);
  assert.match(css, /#root \[data-testid="receipt-text-import"\]\.step1-option[\s\S]*?border: 1px solid #74798e !important/);
});

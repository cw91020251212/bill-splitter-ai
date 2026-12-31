'use strict';
// The Gemini-only upload reminder must stay outside the core receipt prompt.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const receipt = require('../receipt-adjustments.js');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function prompt(name) {
  const marker = `const ${name} = \``;
  const start = html.indexOf(marker);
  assert.notEqual(start, -1, `${name} exists`);
  const from = start + marker.length;
  const end = html.indexOf('`;', from);
  assert.notEqual(end, -1, `${name} template ends`);
  return html.slice(from, end);
}

function promptText(name) {
  return new Function(`return \`${prompt(name)}\`;`)();
}

const coreZh = promptText('RECEIPT_JSON_IMPORT_PROMPT_ZH');
const coreEn = promptText('RECEIPT_JSON_IMPORT_PROMPT_EN');
const geminiFormatZh = promptText('GEMINI_RECEIPT_OUTPUT_FORMAT_ZH');
const geminiFormatEn = promptText('GEMINI_RECEIPT_OUTPUT_FORMAT_EN');
assert.match(coreZh, /只回覆一個 Markdown JSON 程式碼區塊/);
assert.match(coreEn, /reply with exactly one Markdown JSON code block/);
assert.doesNotMatch(coreZh, /複製下方 JSON，返回分帳管家貼上/);
assert.doesNotMatch(coreEn, /Copy the JSON below and paste it into Bill Splitter/);
assert.match(geminiFormatZh, /下一步：複製下方 JSON，返回分帳管家貼上。/);
assert.match(geminiFormatZh, /貼上後，按「整理這段文字」匯入。/);
assert.match(geminiFormatZh, /區塊內只放完整 JSON 物件/);
assert.match(geminiFormatEn, /Next: Copy the JSON below and paste it into Bill Splitter\./);
assert.match(geminiFormatEn, /Then tap ‘Process this text’ to import it\./);
assert.match(geminiFormatEn, /Put only the complete JSON object inside the code block/i);
assert.match(geminiFormatZh, /3\. 結束[\s\S]*?後，另起一行逐字輸出/, 'the Chinese next-step line is explicitly required after the closing code fence');
assert.ok(geminiFormatZh.includes('若回覆以 JSON 或程式碼圍欄結尾，即屬未完成'), 'the Chinese prompt rejects a reply that ends immediately after JSON');
assert.ok(geminiFormatEn.includes('After the closing code fence, on a new separate line, write exactly:'), 'the English next-step line is explicitly required after the closing code fence');
assert.ok(geminiFormatEn.includes('The reply is incomplete if it ends at the JSON object or the closing code fence.'), 'the English prompt rejects a reply that ends immediately after JSON');
const reminderMatch = html.match(/const GEMINI_USER_UPLOAD_REMINDER = `([\s\S]*?)`;/);
assert.ok(reminderMatch, 'the bilingual user reminder exists separately from the core prompts');
const reminder = reminderMatch[1];
const builderMatch = html.match(/const buildGeminiUserPrompt = \(prompt, isEnglish\) => `([\s\S]*?)`;/);
assert.ok(builderMatch, 'Gemini prompt builder replaces the output format and appends a separate reminder');
const buildGeminiUserPrompt = new Function('prompt', 'isEnglish', 'GEMINI_RECEIPT_OUTPUT_FORMAT_ZH', 'GEMINI_RECEIPT_OUTPUT_FORMAT_EN', 'GEMINI_USER_UPLOAD_REMINDER', `return \`${builderMatch[1]}\`;`);

assert.match(reminder, /按「＋」上傳單據/);
assert.match(reminder, /Tap “\+” to upload the receipt/);
assert.match(reminder, /^\[Reminder for you\] Tap “\+” to upload the receipt\.\n\n\n\n【給用家的小提醒】按「＋」上傳單據。$/, 'English reminder comes first, followed by three blank lines and the Chinese reminder at the end');
assert.equal(buildGeminiUserPrompt(coreZh, false, geminiFormatZh, geminiFormatEn, reminder), `${coreZh.replace(/^輸出方式：有收據圖片時[^\n]*/m, geminiFormatZh)}\n\n\n\n${reminder}`, 'Chinese Gemini prompt adds output guidance outside the unchanged general prompt');
assert.equal(buildGeminiUserPrompt(coreEn, true, geminiFormatZh, geminiFormatEn, reminder), `${coreEn.replace(/^Output format:[^\n]*/m, geminiFormatEn)}\n\n\n\n${reminder}`, 'English Gemini prompt adds output guidance outside the unchanged general prompt');
assert.ok(html.includes("const prompt = buildGeminiUserPrompt(uiLang === 'en' ? RECEIPT_JSON_IMPORT_PROMPT_EN : RECEIPT_JSON_IMPORT_PROMPT_ZH, uiLang === 'en');"), 'only the Gemini flow builds the prompt with the reminder');
assert.ok(html.includes("value={buildGeminiUserPrompt(uiLang === 'en' ? RECEIPT_JSON_IMPORT_PROMPT_EN : RECEIPT_JSON_IMPORT_PROMPT_ZH, uiLang === 'en')}") , 'manual copy fallback includes the same reminder');
assert.match(html, /const copyReceiptJsonImportPrompt = \(\) => copyToClipboard\(\s*buildGeminiUserPrompt\(uiLang === 'en' \? RECEIPT_JSON_IMPORT_PROMPT_EN : RECEIPT_JSON_IMPORT_PROMPT_ZH, uiLang === 'en'\)/, 'the copy-only button in the Gemini section copies the same complete prompt');
const json = JSON.stringify({ items: [{ name: '測試項目', total: 12 }], currency: 'HKD' });
const wrappedReply = `Next: Copy the JSON below.\n\n\`\`\`json\n${json}\n\`\`\`\n\nThen tap Process this text.`;
assert.deepEqual(receipt.extractPayload(wrappedReply).items, [{ name: '測試項目', total: 12 }], 'import still extracts JSON when Gemini adds the requested guidance around the code block');
console.log('Gemini upload reminder checks passed');

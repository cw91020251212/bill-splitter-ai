'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = __dirname;
const source = fs.readFileSync(path.join(root, 'story.js'), 'utf8');
const boxes = JSON.parse(fs.readFileSync(path.join(root, 'shots', 'boxes.json'), 'utf8'));
const sandbox = {
  window: {},
  document: { getElementById: () => ({ addEventListener() {}, hidden: false }), addEventListener() {} },
  location: { hash: '' },
  history: { replaceState() {} },
  fetch: () => Promise.resolve({ json: async () => ({}) }),
  addEventListener() {}
};
sandbox.window = sandbox;
vm.runInNewContext(source, sandbox);
const panels = sandbox.window.JapanTripStory.panels;
assert.equal(panels.length, 59);
assert.equal(panels[0].n, 1);
assert.equal(panels[58].n, 59);
const ops = panels.map(panel => panel.op).filter(Boolean);
assert.deepEqual(Array.from(ops), Array.from({ length: 44 }, (_, i) => i + 1));
assert.match(sandbox.window.JapanTripStory.taxNote, /本例按個人餐點小計比例分攤稅額/);
assert.equal(2200 + 2090 + 1760 + 2090, 8140);
assert.equal(2090 + 1760 + 2090, 5940);
assert.equal(7400 + 740, 8140);

const text = panels.map(panel => [panel.title, panel.voice, panel.line, panel.note || ''].join('\n')).join('\n') + '\n' + source;
for (const label of ['用 Gemini 讀收據', '開始用 Gemini 讀收據', '複製收據辨認提示詞', '整理這段文字', '分享認帳', '複製連結', '重新接收', '交返發起人', '日元 (JPY)', '按消費比例分攤', '後製示意／非原工具通知畫面', '核對單據']) {
  assert.match(text, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
}
assert.equal(panels[52].voice.includes(sandbox.window.JapanTripStory.taxNote), true);
assert.doesNotMatch(text, /提交認帳/);
assert.doesNotMatch(text, /日圓 \(JPY\)/);
assert.doesNotMatch(source, /人数/);
assert.doesNotMatch(text, /一人獨食寫「按單位」/);
assert.match(text, /請選共享/);
assert.match(source, /ring-target/);
assert.doesNotMatch(source, /left:8%;top:18%/);
assert.ok(boxes['share-entry'].y > 16, 'share ring must sit on 分享認帳');
assert.ok(boxes['copy-link'].y > boxes['share-entry'].y + 5, 'copy-link ring must sit on 複製連結');
assert.ok(boxes.pasted.y > 24 && boxes.pasted.h > 12, 'paste ring must sit on the reply field');
assert.ok(boxes['gemini-card'].h > 6 && boxes['gemini-card'].y + boxes['gemini-card'].h < boxes['gemini-start'].y, 'gemini card ring must stop above the start button');
assert.ok(boxes['refresh-claims'].y > 50, 'refresh ring must sit on 重新接收');

for (const panel of panels) {
  const circled = Boolean(panel.op);
  if (panel.view.kind === 'shot') assert.equal(Boolean(panel.view.circle), circled, 'panel ' + panel.n);
  if (circled && panel.view.kind === 'shot') assert.equal(typeof panel.view.circle, 'string');
  if (!circled) assert.equal(panel.view.circle || null, null, 'panel ' + panel.n + ' must not circle');
}

for (const panel of panels) {
  if (panel.view.kind !== 'shot') continue;
  const file = path.join(root, 'shots', panel.view.file + '.jpg');
  assert.equal(fs.existsSync(file), true, file);
  if (panel.view.circle) assert.ok(boxes[panel.view.circle], panel.view.circle);
}
console.log('japan-trip check ok', panels.length);

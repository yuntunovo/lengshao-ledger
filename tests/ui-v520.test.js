const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const UI = require('../assets/v5.2.0/lib/ui.js');

test('设置搜索支持大小写、空白与中英文混合匹配', () => {
  assert.equal(UI.settingMatches('DeepSeek 账房 设置', 'deepseek'), true);
  assert.equal(UI.settingMatches('云端 自动备份', '自动 备份'), true);
  assert.equal(UI.settingMatches('双人 / 闺蜜共享账本', '共享'), true);
  assert.equal(UI.settingMatches('月度预算', '主题'), false);
  assert.equal(UI.settingMatches('任意内容', ''), true);
});

test('离线资源清单包含新的界面层', () => {
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.match(sw, /BASE\+'ui\.css'/);
  assert.match(sw, /BASE\+'lib\/ui\.js'/);
  assert.match(sw, /CACHE='ledger-v5\.2\.0'/);
});

test('界面层声明窄屏断点、动态视口和减少动态效果', () => {
  const css = fs.readFileSync(path.join(root, 'assets/v5.2.0/ui.css'), 'utf8');
  assert.match(css, /@media \(max-width: 359px\)/);
  assert.match(css, /100dvh/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /env\(safe-area-inset-bottom/);
});

test('首页按顺序加载设计层和交互协调层', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.indexOf('assets/v5.2.0/style.css') < html.indexOf('assets/v5.2.0/ui.css'));
  assert.ok(html.indexOf('assets/v5.2.0/lib/ui.js') < html.indexOf('assets/v5.2.0/app.js'));
});

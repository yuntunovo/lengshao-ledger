/* v5.15.0 液态玻璃光学层：令牌、分段滑块与降级规则必须同时存在。
   版本目录从 assets/ 唯一目录推导，升版不用改测试。 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const dirs = fs.readdirSync(path.join(root, 'assets')).filter((d) => /^v\d/.test(d));
assert.equal(dirs.length, 1, 'assets 下应只有当前版本目录');
const ver = dirs[0];

test('光学令牌集中，颜色类亮暗各一套', () => {
  const css = read(`assets/${ver}/style.css`);
  for (const token of ['--gls-press:', '--gls-dur:', '--gls-lens-hi:']) {
    assert.ok(css.includes(token), `缺少令牌 ${token}`);
  }
  for (const token of ['--gls-rim:', '--gls-edge-shade:', '--gls-sheen:', '--gls-lens-bg:']) {
    assert.ok(css.split(token).length >= 3, `颜色令牌 ${token} 应同时有亮色与深色两份`);
  }
  assert.match(css, /\.tab-lens\{/);
  assert.match(css, /prefers-reduced-motion[^}]*\.tab-lens/);
});

test('滑块由 app.js 定位，且渲染后会重新同步', () => {
  const js = read(`assets/${ver}/app.js`);
  assert.match(js, /function syncTabLens\(/);
  assert.ok(js.split('syncTabLens();').length >= 2, '渲染后应调用 syncTabLens');
  assert.match(js, /translate3d\('\+on\.offsetLeft/);
});

test('页面带有滑块节点，版本一致', () => {
  const html = read('index.html');
  assert.ok(html.includes('class="tab-lens"'));
  assert.ok(html.includes(`data-ver="${ver}"`));
  assert.ok(read('sw.js').includes(`ledger-${ver}`));
});

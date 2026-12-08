/* v5.13.0：大类口语别名 + 借贷人名/备注 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const VDIR = fs.readdirSync(path.join(ROOT, 'assets')).filter(d => /^v\d/.test(d)).sort().pop();
const catalog = require(path.join(ROOT, 'assets', VDIR, 'lib', 'catalog.js'));
const parser = require(path.join(ROOT, 'assets', VDIR, 'lib', 'parse.js'));

const pad = n => (n < 10 ? '0' : '') + n;
const today = new Date(2026, 11, 8);
const P = parser.create({
  catalog,
  pad,
  round2: n => Math.round(n * 100) / 100,
  ymd: d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()),
  getMonth: () => '2026-12',
  getToday: () => today,
  getDefaultCh: t => (t === 'inc' ? 'wechat' : 'bank'),
});

test('大类先说也能落到对应分类，且大类词不进备注', () => {
  const cases = [
    ['餐饮 火锅 120', 'meal', ''],
    ['餐饮 老王面馆 20', 'meal', '老王'],
    ['餐饮 100', 'takeout', ''],
    ['交通 30', 'bus', ''],
    ['购物 200', 'express', ''],
    ['居家 卫生纸 30', 'utility', '卫生纸'],
    ['娱乐 40', 'game', ''],
    ['医疗 20', 'drug', ''],
    ['教育 报名费 300', 'exam', ''],
  ];
  cases.forEach(([txt, cat, note]) => {
    const p = P.parse(txt);
    assert.ok(p, txt);
    assert.equal(p.cat, cat, txt);
    assert.equal(p.note, note, txt);
  });
});

test('大类词不会把已有子类带跑', () => {
  assert.equal(P.parse('吃饭 火锅 120').cat, 'meal');
  assert.equal(P.parse('交通 打车 30').cat, 'taxi');
  assert.equal(P.parse('医疗 感冒药 20').cat, 'drug');
});

test('借贷人名不再错位，备注不再出现半截人名或「元」', () => {
  const borrow = P.parse('胡可欣借我11元');
  assert.equal(borrow.person, '胡可欣');
  assert.equal(borrow.note, '胡可欣借我');
  assert.equal(borrow.type, 'inc');

  const repay = P.parse('胡可欣还我11元');
  assert.equal(repay.person, '胡可欣');
  assert.equal(repay.note, '胡可欣还我');
  assert.equal(repay.cat, 'repay');

  const lend = P.parse('我借胡可欣11元');
  assert.equal(lend.person, '胡可欣');
  assert.equal(lend.dir, 'lend');
  assert.equal(lend.note, '借给胡可欣');

  ['借给胡可欣11元', '还胡可欣11元', '张三欠我100', '我欠张三50'].forEach(txt => {
    const p = P.parse(txt);
    assert.ok(p.person, txt);
    assert.ok(!/元/.test(p.person), txt);
  });
});

test('地方银行与储蓄卡别名都归银行卡', () => {
  ['农商银行', '农村信用社', '储蓄卡', '借记卡', '尾号(2503)'].forEach(w => {
    assert.equal(P.parse('购物 200 银行卡测试 ' + w).ch, 'bank', w);
  });
});

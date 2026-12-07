const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
// 资源目录跟随 assets/ 下唯一版本目录，升版不再改测试
const ADIR = path.join(__dirname, '..', 'assets');
const VDIR = path.join(ADIR, fs.readdirSync(ADIR).filter(d => d.startsWith('v')).sort().pop());
const LIB = (n) => path.join(VDIR, 'lib', n);
const catalog = require(LIB('catalog.js'));
const parserFactory = require(LIB('parse.js'));

function pad(n) { return (n < 10 ? '0' : '') + n; }
function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

const parser = parserFactory.create({
  catalog,
  pad,
  round2: n => Math.round(n * 100) / 100,
  ymd,
  getMonth: () => '2026-12',
  getToday: () => new Date(2026, 11, 5),
  getDefaultCh: type => (type === 'inc' ? 'wechat' : 'bank')
});
const parse = text => parser.parse(text);

test('银行卡里有 500 元是余额校准，不是支出', () => {
  const p = parse('银行卡里有500元');
  assert.equal(p.type, 'adjust');
  assert.equal(p.adjustMode, 'set');
  assert.equal(p.amount, 500);
  assert.equal(p.ch, 'bank');
});

test('微信零钱有 / 支付宝余额 / 银行卡里 500 都是余额校准', () => {
  for (const text of ['微信零钱有200', '支付宝余额100', '银行卡里500元', '现金余额50']) {
    assert.equal(parse(text).type, 'adjust', text);
    assert.equal(parse(text).adjustMode, 'set', text);
  }
});

test('银行卡没有 500 不当作余额校准', () => {
  assert.equal(parse('银行卡没有500').type, 'exp');
});

test('还信用卡、信用卡还款归信用账单，年费仍归手续费', () => {
  assert.equal(parse('还信用卡500').cat, 'csrepay');
  assert.equal(parse('信用卡还款500').cat, 'csrepay');
  assert.equal(parse('信用卡年费200').cat, 'fee');
});

test('常见收支方向不被余额短语影响', () => {
  assert.equal(parse('工资到账5000 银行卡').type, 'inc');
  assert.equal(parse('微信收款20').type, 'inc');
  assert.equal(parse('房租3000银行卡').type, 'exp');
  assert.equal(parse('满100减20 买衣服').amount, 80);
});

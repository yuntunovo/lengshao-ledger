const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ADIR = path.join(__dirname, '..', 'assets');
const VDIR = path.join(ADIR, fs.readdirSync(ADIR).filter(d => d.startsWith('v')).sort().pop());
const LIB = (n) => path.join(VDIR, 'lib', n);
const catalog = require(LIB('catalog.js'));
const parserFactory = require(LIB('parse.js'));
const pad = n => (n < 10 ? '0' : '') + n;
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parser = parserFactory.create({
  catalog,
  pad,
  round2: n => Math.round(n * 100) / 100,
  ymd,
  getMonth: () => '2026-12',
  getToday: () => new Date(2026, 11, 8),
  getDefaultCh: type => (type === 'inc' ? 'wechat' : 'bank')
});
const parse = t => parser.parse(t);
const apply = (t, m) => parser.applyEntryMode(parse(t), m);

test('新增收入词能识别成收入', () => {
  ['报销到账 300', '基金赎回 1200 银行卡', '二手卖出 800', '利息 5 微信'].forEach(t => {
    const p = parse(t);
    assert.ok(p, t + ' 应能解析');
    assert.equal(p.type, 'inc', t + ' 应为收入');
  });
});

test('新增支出词能识别成支出', () => {
  ['押金 200 微信', '学费 3000 银行卡', '物业费 180', '手续费 6'].forEach(t => {
    const p = parse(t);
    assert.ok(p, t + ' 应能解析');
    assert.equal(p.type, 'exp', t + ' 应为支出');
  });
});

test('自动模式不改变解析结果', () => {
  const p = parse('奶茶 15 微信');
  const q = parser.applyEntryMode(p, 'auto');
  assert.equal(q.type, 'exp');
  assert.equal(q.amount, 15);
});

test('收入模式把普通支出改写成收入并换分类', () => {
  const p = apply('奶茶 15 微信', 'inc');
  assert.equal(p.type, 'inc');
  assert.equal(p.cat, 'otherin');
  assert.equal(p.amount, 15);
});

test('支出模式把普通收入改写成支出', () => {
  const p = apply('工资到账 8000 银行卡', 'exp');
  assert.equal(p.type, 'exp');
  assert.equal(p.cat, 'other');
  assert.equal(p.amount, 8000);
});

test('强制方向不影响转账、余额校准与借贷', () => {
  assert.equal(apply('微信转银行卡 200', 'inc').type, 'transfer');
  assert.equal(apply('微信还有 320', 'inc').type, 'adjust');
  const lend = apply('借给张三 200', 'inc');
  assert.equal(lend.dir, 'lend');
  assert.equal(lend.type, 'exp');
  const borrow = apply('借张三 200', 'exp');
  assert.equal(borrow.dir, 'borrow');
  assert.equal(borrow.type, 'inc');
});

test('收入模式下原本已是收入的记录保持原分类', () => {
  const p = apply('工资 8000 银行卡', 'inc');
  assert.equal(p.type, 'inc');
  assert.equal(p.cat, 'salary');
});

test('强制方向翻转且未手写账户时，自动切换为新方向的默认账户', () => {
  const pInc = apply('奶茶 15', 'inc');
  assert.equal(pInc.type, 'inc');
  assert.equal(pInc.ch, 'wechat');
  const pExp = apply('工资 500', 'exp');
  assert.equal(pExp.type, 'exp');
  assert.equal(pExp.ch, 'bank');
  const pKeep = apply('奶茶 15 支付宝', 'inc');
  assert.equal(pKeep.ch, 'alipay');
});

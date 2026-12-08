const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ADIR = path.join(__dirname, '..', 'assets');
const VDIR = path.join(ADIR, fs.readdirSync(ADIR).filter(d => d.startsWith('v')).sort().pop());
const LIB = (n) => path.join(VDIR, 'lib', n);

const catalog = require(LIB('catalog.js'));
const parserFactory = require(LIB('parse.js'));
const calcFactory = require(LIB('calc.js'));
const backup = require(LIB('backup.js'));

const round2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const pad = n => (n < 10 ? '0' : '') + n;
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const CALC = calcFactory.create({ round2, objKeys: o => Object.keys(o || {}), daysIn: () => 31 });
const PARSER = parserFactory.create({
  catalog, pad, round2, ymd,
  getMonth: () => '2026-12',
  getToday: () => new Date(2026, 11, 8),
  getDefaultCh: t => (t === 'inc' ? 'bank' : 'wechat')
});

test('提现手续费：无免费额度时按 0.1%，微信最低 0.01、支付宝最低 0.10', () => {
  const wxSmall = CALC.calcWithdrawFee('wechat', 'bank', 5, 0);
  assert.equal(wxSmall.applies, true);
  assert.equal(wxSmall.fee, 0.01);

  const wxNormal = CALC.calcWithdrawFee('wechat', 'bank', 500, 0);
  assert.equal(wxNormal.fee, 0.5);

  const aliSmall = CALC.calcWithdrawFee('alipay', 'bank', 50, 0);
  assert.equal(aliSmall.applies, true);
  assert.equal(aliSmall.fee, 0.1);

  const aliNormal = CALC.calcWithdrawFee('alipay', 'bank', 1000, 0);
  assert.equal(aliNormal.fee, 1);
});

test('提现手续费：优先扣免费额度，部分超出按超出部分计费，非提现到银行卡不计费', () => {
  const fullFree = CALC.calcWithdrawFee('wechat', 'bank', 400, 1000);
  assert.equal(fullFree.fee, 0);
  assert.equal(fullFree.freeUsed, 400);
  assert.equal(fullFree.remainQuota, 600);

  const partial = CALC.calcWithdrawFee('alipay', 'bank', 500, 300);
  assert.equal(partial.freeUsed, 300);
  assert.equal(partial.chargeable, 200);
  assert.equal(partial.fee, 0.2);
  assert.equal(partial.remainQuota, 0);

  const nonBank = CALC.calcWithdrawFee('wechat', 'alipay', 500, 0);
  assert.equal(nonBank.applies, false);
  assert.equal(nonBank.fee, 0);

  const bankOut = CALC.calcWithdrawFee('bank', 'wechat', 500, 0);
  assert.equal(bankOut.applies, false);
  assert.equal(bankOut.fee, 0);
});

test('自然语言解析免费提现额度，且不被强制收支模式改写', () => {
  const s1 = PARSER.parse('微信免费提现余额 1000元');
  assert.equal(s1.type, 'quota');
  assert.equal(s1.ch, 'wechat');
  assert.equal(s1.amount, 1000);
  assert.equal(s1.quotaMode, 'set');

  const s2 = PARSER.parse('支付宝免手续费提现额度加 500');
  assert.equal(s2.type, 'quota');
  assert.equal(s2.ch, 'alipay');
  assert.equal(s2.amount, 500);
  assert.equal(s2.quotaMode, 'add');

  const s3 = PARSER.parse('微信免费提现额度减 200');
  assert.equal(s3.type, 'quota');
  assert.equal(s3.quotaMode, 'sub');
  assert.equal(s3.amount, 200);

  const s4 = PARSER.parse('支付宝免费提现额度清零');
  assert.equal(s4.type, 'quota');
  assert.equal(s4.ch, 'alipay');
  assert.equal(s4.amount, 0);

  assert.equal(PARSER.applyEntryMode(s1, 'exp').type, 'quota');
  assert.equal(PARSER.applyEntryMode(s1, 'inc').type, 'quota');
});

test('退款累计与现代备份水合保留 withdrawQuota 和 refundOf', () => {
  const items = [
    { id: 'e1', type: 'exp', amount: 100, ch: 'wechat' },
    { id: 'r1', type: 'inc', amount: 40, ch: 'wechat', cat: 'refund', refundOf: 'e1' },
    { id: 'r2', type: 'inc', amount: 60, ch: 'wechat', cat: 'refund', refundOf: 'e1' },
    { id: 'r3', type: 'inc', amount: 20, ch: 'wechat', cat: 'refund', refundOf: 'e2' }
  ];
  assert.equal(CALC.refundedSumOf(items, 'e1'), 100);
  assert.equal(CALC.refundedSumOf(items, 'e2'), 20);
  assert.equal(CALC.refundedSumOf(items, 'e3'), 0);

  const hyd = backup.hydrate({ items: [] }, {
    data: { items, withdrawQuota: { wechat: 800, alipay: 1500 } }
  });
  assert.deepEqual(hyd.withdrawQuota, { wechat: 800, alipay: 1500 });
  assert.equal(hyd.items[1].refundOf, 'e1');
});

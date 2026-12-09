const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ADIR = path.join(__dirname, '..', 'assets');
const VDIR = path.join(ADIR, fs.readdirSync(ADIR).filter(d => d.startsWith('v')).sort().pop());
const LIB = n => path.join(VDIR, 'lib', n);

const calcFactory = require(LIB('calc.js'));
const backup = require(LIB('backup.js'));

const round2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const daysIn = ym => new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate();
const CALC = calcFactory.create({ round2, objKeys: o => Object.keys(o || {}), daysIn });

test('发薪日 25 号：12/26 已进入下一账期，列表按账期而不是自然月', () => {
  assert.equal(CALC.currentPeriodYm(new Date(2026, 11, 26), 25), '2027-01');
  assert.equal(CALC.currentPeriodYm(new Date(2026, 11, 9), 25), '2026-12');
  const r = CALC.periodRange('2027-01', 25);
  assert.equal(r.start, '2026-12-25');
  assert.equal(r.end, '2027-01-24');

  const items = [
    { id: 'a', type: 'exp', amount: 10, date: '2026-12-26' },
    { id: 'b', type: 'exp', amount: 20, date: '2026-12-20' },
    { id: 'c', type: 'exp', amount: 30, date: '2027-01-24' }
  ];
  const got = CALC.monthItems(items, '2027-01', 25).map(x => x.id).sort();
  assert.deepEqual(got, ['a', 'c']);
});

test('发薪日账期里账单日晚于发薪日时，按账期开头的自然月落位', () => {
  const state = {
    payday: 25,
    base: { wechat: 0, alipay: 0, bank: 0, cash: 0 },
    items: [],
    dons: {},
    bbz: {},
    bills: [{ id: 'b1', text: '房租', label: '房租', amount: 800, cat: 'rent', ch: 'bank', cycle: 'm', day: 26, enabled: true }]
  };
  /* 2026-12-28 在 2027-01 账期内（12/25–1/24），账单日 26 号应落在 2026-12-26，已经过期，不再提示为待付 */
  const f = CALC.forecastMonth(state, '2027-01', { now: new Date(2026, 11, 28), opening: 1000, closing: 1000 });
  assert.equal(f.pendingBills.length, 0);

  /* 2026-12-25 当天，账单日 26 号是明天，应进入待付并排在账期第 2 天 */
  const f2 = CALC.forecastMonth(state, '2027-01', { now: new Date(2026, 11, 25), opening: 1000, closing: 1000 });
  assert.equal(f2.pendingBills.length, 1);
  assert.equal(f2.pendingBills[0].day, 2);
});

test('周账单在账期预测里也会提示，不再被忽略', () => {
  const state = {
    payday: 1,
    base: { wechat: 0, alipay: 0, bank: 0, cash: 0 },
    items: [],
    dons: {},
    bbz: {},
    bills: [{ id: 'w1', text: '健身房', label: '健身房', amount: 100, cat: 'other', ch: 'bank', cycle: 'w', day: 3, enabled: true }]
  };
  /* 2026-12-01 是周二；day=3 表示周三，应提示当天或之后的第一次 */
  const f = CALC.forecastMonth(state, '2026-12', { now: new Date(2026, 11, 1), opening: 1000, closing: 1000 });
  assert.equal(f.pendingBills.length, 1);
  assert.equal(f.pendingBills[0].day, 2);
});

test('备份水合拒绝非法日期与重复 id，避免坏数据整包进账本', () => {
  const base = { base: {}, mustSave: 0, budget: 0, items: [] };
  const envelope = { data: { items: [{ id: 'x1', amount: 10, date: '2026-02-31', type: 'exp' }] } };
  assert.throws(() => backup.hydrate(base, envelope), /无法识别/);

  const dup = { data: { items: [
    { id: 'same', amount: 1, date: '2026-12-01', type: 'exp' },
    { id: 'same', amount: 2, date: '2026-12-02', type: 'exp' }
  ] } };
  assert.throws(() => backup.hydrate(base, dup), /无法识别/);

  const neg = { data: { items: [{ id: 'n1', amount: -5, date: '2026-12-01', type: 'exp' }] } };
  assert.throws(() => backup.hydrate(base, neg), /无法识别/);

  const ok = { data: { items: [{ id: 'ok1', amount: 9.9, date: '2026-02-28', type: 'exp' }], donFrom: '2026-12-01' } };
  const out = backup.hydrate(base, ok);
  assert.equal(out.items.length, 1);
  assert.equal(out.donFrom, '2026-12-01');
});

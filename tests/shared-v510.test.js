const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../assets/v5.1.0/lib/shared.js');

const members = {
  me: { id: 'me', nick: '小冷', updatedAt: 1 },
  you: { id: 'you', nick: '小暖', updatedAt: 1 }
};
const data = items => ({ v: 2, items, members });
const exp = over => Object.assign({
  id: 'x' + Math.random(),
  kind: 'exp',
  note: '火锅',
  amount: 100,
  payerId: 'me',
  split: 'aa',
  date: '2026-12-05',
  updatedAt: 1,
  deleted: false
}, over);

test('AA 我付款：对方应给我 50', () => {
  const st = S.computeSettlement([exp()], 'me', data([]));
  assert.equal(st.net, 50);
  assert.equal(st.total, 100);
});

test('我全额不产生欠款，对方全额产生 100 欠款，自定义 30% 产生 70', () => {
  assert.equal(S.computeSettlement([exp({ split: 'me' })], 'me', data([])).net, 0);
  assert.equal(S.computeSettlement([exp({ split: 'other' })], 'me', data([])).net, 100);
  assert.equal(S.computeSettlement([exp({ split: 'custom', myShare: 30 })], 'me', data([])).net, 70);
});

test('对方付款 AA：我应付 50', () => {
  const st = S.computeSettlement([exp({ payerId: 'you' })], 'me', data([]));
  assert.equal(st.net, -50);
  assert.equal(st.otherPaid, 100);
});

test('结算记录能冲抵净额', () => {
  const items = [exp(), S.settleItem({ amount: 50, payerId: 'you' }, 'me', '小冷')];
  const st = S.computeSettlement(items, 'me', data([]));
  assert.equal(st.net, 0);
  assert.equal(st.settled, 50);
});

test('合并按 updatedAt 选新版本，删除墓碑不会被旧数据复活', () => {
  const merged = S.mergeData(
    data([exp({ id: 'a', note: '新', updatedAt: 20 })]),
    data([exp({ id: 'a', note: '旧', updatedAt: 10 })]),
    { mid: 'me', nick: '小冷' }
  );
  assert.equal(merged.items.find(x => x.id === 'a').note, '新');

  const deleted = S.markDeleted(exp({ id: 'b' }));
  const merged2 = S.mergeData(
    data([deleted]),
    data([exp({ id: 'b', updatedAt: 1 })]),
    { mid: 'me', nick: '小冷' }
  );
  assert.equal(merged2.items.find(x => x.id === 'b').deleted, true);
});

test('CSV 含表头与金额，导出不会丢掉结算类型', () => {
  const csv = S.toCSV([exp(), S.settleItem({ amount: 50, payerId: 'you' }, 'me', '小冷')], 'me', data([]));
  assert.match(csv, /日期,类型,项目/);
  assert.match(csv, /共同消费/);
  assert.match(csv, /结算/);
});

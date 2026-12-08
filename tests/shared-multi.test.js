const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ADIR = path.join(__dirname, '..', 'assets');
const VDIR = path.join(ADIR, fs.readdirSync(ADIR).filter(d => d.startsWith('v')).sort().pop());
const LIB = (n) => path.join(VDIR, 'lib', n);
const S = require(LIB('shared.js'));

const M2 = { me: { id: 'me', nick: '小冷', updatedAt: 1 }, you: { id: 'you', nick: '小暖', updatedAt: 1 } };
const M3 = Object.assign({}, M2, { c: { id: 'c', nick: '阿青', updatedAt: 1 } });
const data = (items, members) => ({ v: 2, items, members });
const mk = (members, over) => S.expenseItem(Object.assign({
  note: '团建', amount: 300, payerId: 'me', split: 'aa', cat: '娱乐', date: '2026-12-07'
}, over), 'me', '小冷', members);

test('两人 AA 仍与旧算法一致', () => {
  const it = mk(M2, { amount: 100 });
  assert.deepEqual(it.shares, { me: 50, you: 50 });
  const st = S.computeSettlement([it], 'me', data([it], M2));
  assert.equal(st.net, 50);
  assert.equal(st.multi, false);
  assert.deepEqual(st.transfers, [{ from: 'you', to: 'me', amount: 50 }]);
});

test('三人 AA：每人 100，两笔转账平账', () => {
  const it = mk(M3, { amount: 300 });
  assert.equal(it.shares.me + it.shares.you + it.shares.c, 300);
  const st = S.computeSettlement([it], 'me', data([it], M3));
  assert.equal(st.multi, true);
  assert.equal(st.balances.me, 200);
  assert.equal(st.balances.you, -100);
  const sum = st.transfers.reduce((a, t) => a + t.amount, 0);
  assert.equal(sum, 200);
  assert.ok(st.transfers.every(t => t.to === 'me'));
});

test('尾差落在付款人，份额合计严格等于总额', () => {
  const it = mk(M3, { amount: 100 });
  const sum = Object.keys(it.shares).reduce((a, k) => a + it.shares[k], 0);
  assert.equal(Math.round(sum * 100) / 100, 100);
  assert.equal(it.shares.me, 33.34);
  assert.equal(it.shares.you, 33.33);
  assert.equal(it.shares.c, 33.33);
});

test('我全付：其他成员份额为 0', () => {
  const it = mk(M3, { amount: 90, split: 'me' });
  assert.deepEqual(it.shares, { me: 90, you: 0, c: 0 });
  const st = S.computeSettlement([it], 'me', data([it], M3));
  assert.deepEqual(st.transfers, []);
});

test('按比例分摊按「其余成员均分剩余」', () => {
  const it = mk(M3, { amount: 120, split: 'custom', myShare: 50 });
  assert.equal(it.shares.me, 60);
  assert.equal(it.shares.you, 30);
  assert.equal(it.shares.c, 30);
});

test('结算记录带收款人后欠款减少', () => {
  const it = mk(M3, { amount: 300 });
  const set = S.settleItem({ note: '结算', amount: 100, payerId: 'you', payeeId: 'me', date: '2026-12-07' }, 'you', '小暖');
  const st = S.computeSettlement([it, set], 'me', data([it, set], M3));
  assert.equal(st.balances.me, 100);
  assert.equal(st.balances.you, 0);
  assert.equal(st.transfers.length, 1);
  assert.equal(st.transfers[0].from, 'c');
  assert.equal(st.transfers[0].amount, 100);
});

test('旧记录（无 shares）在多人房间仍按两人各半，另一半由其他成员均分', () => {
  const legacy = { id: 'old1', kind: 'exp', note: '旧账', amount: 100, payerId: 'me', split: 'aa', date: '2026-12-01', updatedAt: 1, deleted: false };
  const st = S.computeSettlement([legacy], 'me', data([legacy], M3));
  assert.equal(st.balances.me, 50);
  assert.equal(st.balances.you, -25);
  assert.equal(st.balances.c, -25);
});

test('无收款人的旧结算在三人房间里不计入并计数', () => {
  const it = mk(M3, { amount: 300 });
  const legacySet = { id: 'oldset', kind: 'settle', note: '结算', amount: 50, payerId: 'you', split: 'settle', date: '2026-12-01', updatedAt: 1, deleted: false };
  const st = S.computeSettlement([it, legacySet], 'me', data([it, legacySet], M3));
  assert.equal(st.legacySettles, 1);
  assert.equal(st.settled, 0);
});

test('CSV 两人表头不变，三人按成员逐列', () => {
  const it2 = mk(M2, { amount: 100 });
  const csv2 = S.toCSV([it2], 'me', data([it2], M2)).split('\r\n')[0];
  assert.ok(csv2.indexOf('我承担') > 0 && csv2.indexOf('对方承担') > 0);
  const it3 = mk(M3, { amount: 300 });
  const csv3 = S.toCSV([it3], 'me', data([it3], M3)).split('\r\n')[0];
  assert.ok(csv3.indexOf('小冷') > 0 && csv3.indexOf('阿青') > 0);
  assert.equal(csv3.indexOf('对方承担'), -1);
});

test('最少转账永远是 n-1 笔以内，且正负抵消', () => {
  const a = mk(M3, { amount: 300 });
  const b = S.expenseItem({ note: '打车', amount: 60, payerId: 'c', split: 'aa', cat: '交通', date: '2026-12-07' }, 'me', '小冷', M3);
  const st = S.computeSettlement([a, b], 'me', data([a, b], M3));
  assert.ok(st.transfers.length <= 2);
  const total = st.transfers.reduce((x, t) => x + t.amount, 0);
  const pos = Object.keys(st.balances).filter(k => st.balances[k] > 0).reduce((x, k) => x + st.balances[k], 0);
  assert.equal(Math.round(total * 100) / 100, Math.round(pos * 100) / 100);
});

test('三人房间导出 CSV 时结算行与表头列数完全对齐', () => {
  const it3 = mk(M3, { amount: 300 });
  const set3 = S.settleItem({ note: '结算', amount: 100, payerId: 'you', payeeId: 'me', date: '2026-12-07' }, 'you', '小暖');
  const lines = S.toCSV([it3, set3], 'me', data([it3, set3], M3)).replace(/^\ufeff/, '').split('\r\n');
  assert.equal(lines.length, 3);
  const headCols = lines[0].split(',');
  const expCols = lines[1].split(',');
  const setCols = lines[2].split(',');
  assert.equal(expCols.length, headCols.length);
  assert.equal(setCols.length, headCols.length);
  assert.equal(setCols[setCols.length - 1], '结算');
});

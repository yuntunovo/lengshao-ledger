const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
// 资源目录跟随 assets/ 下唯一版本目录，升版不再改测试
const ADIR = path.join(__dirname, '..', 'assets');
const VDIR = path.join(ADIR, fs.readdirSync(ADIR).filter(d => d.startsWith('v')).sort().pop());
const LIB = (n) => path.join(VDIR, 'lib', n);
const S = require(LIB('shared.js'));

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

/* ---------- 结算方向：两个方向都必须把欠款归零 ---------- */

test('我欠钱时我付结算，净额归零', () => {
  const items = [exp({ payerId: 'you' }), S.settleItem({ amount: 50, payerId: 'me' }, 'me', '小冷')];
  const st = S.computeSettlement(items, 'me', data([]));
  assert.equal(st.myOwed, 50);
  assert.equal(st.net, 0, '我还给对方 50，应该两清');
});

test('对方欠钱时对方付结算，净额归零', () => {
  const items = [exp(), S.settleItem({ amount: 50, payerId: 'you' }, 'me', '小冷')];
  assert.equal(S.computeSettlement(items, 'me', data([])).net, 0, '对方转给我 50，应该两清');
});

test('净额为正时我仍付钱结算，会让对方欠得更多而不是凭空抹平', () => {
  const items = [exp(), S.settleItem({ amount: 50, payerId: 'me' }, 'me', '小冷')];
  assert.equal(S.computeSettlement(items, 'me', data([])).net, 100);
});

/* ---------- 分类 ---------- */

test('分类缺省归「其他」，非法值也被归到「其他」，结算不带分类', () => {
  const d = S.normalizeData({ items: [exp({ cat: undefined }), exp({ cat: '乱填' }), S.settleItem({ amount: 10, payerId: 'me' }, 'me', '小冷')] }, { mid: 'me', nick: '小冷' });
  assert.equal(d.items[0].cat, '其他');
  assert.equal(d.items[1].cat, '其他');
  assert.equal(d.items[2].cat, '');
  assert.equal(S.normalizeData({ items: [exp({ cat: '餐饮' })] }, { mid: 'me', nick: '小冷' }).items[0].cat, '餐饮');
});

test('共享分类映射到个人账本的子分类 id', () => {
  assert.equal(S.personalCat('餐饮'), 'meal');
  assert.equal(S.personalCat('住宿'), 'hotel');
  assert.equal(S.personalCat('不存在'), 'other');
});

/* ---------- 筛选 ---------- */

test('筛选按 全部/本月/我付/对方付 与分类叠加', () => {
  const items = [
    exp({ id: 'a', payerId: 'me', cat: '餐饮', date: '2026-12-05' }),
    exp({ id: 'b', payerId: 'you', cat: '交通', date: '2026-11-20' }),
    S.settleItem({ amount: 10, payerId: 'me', date: '2026-12-05' }, 'me', '小冷')
  ];
  const norm = S.normalizeData({ items }, { mid: 'me', nick: '小冷' });
  const ids = opt => S.visibleItems(norm.items, Object.assign({ mid: 'me' }, opt)).map(x => x.id);

  assert.equal(ids({ scope: 'all' }).length, 3);
  assert.deepEqual(ids({ scope: 'month', month: '2026-12' }).sort(), ['a', norm.items[2].id].sort());
  assert.deepEqual(ids({ scope: 'me' }), ['a', norm.items[2].id]);
  assert.deepEqual(ids({ scope: 'other' }), ['b']);
  assert.deepEqual(ids({ scope: 'all', cat: '餐饮' }), ['a']);
  assert.deepEqual(ids({ scope: 'month', month: '2026-11', cat: '餐饮' }), []);
});

test('筛选跳过墓碑记录', () => {
  const dead = S.markDeleted(exp({ id: 'gone' }));
  const norm = S.normalizeData({ items: [dead] }, { mid: 'me', nick: '小冷' });
  assert.equal(S.visibleItems(norm.items, { mid: 'me', scope: 'all' }).length, 0);
});

/* ---------- 入私账 ---------- */

test('入私账取我的分摊，并按分类映射', () => {
  const it = S.expenseItem({ note: '火锅', amount: 100, payerId: 'me', split: 'aa', cat: '餐饮', date: '2026-12-05' }, 'me', '小冷');
  const p = S.toPersonalItem(it);
  assert.equal(p.amount, 50);
  assert.equal(p.cat, 'meal');
  assert.equal(p.date, '2026-12-05');
  assert.match(p.note, /合账分摊/);
  assert.deepEqual(p.tags, ['合账']);
});

test('对方全额承担时我没有分摊，入私账返回 null', () => {
  const it = S.expenseItem({ note: '代付', amount: 100, payerId: 'me', split: 'other', cat: '购物', date: '2026-12-05' }, 'me', '小冷');
  assert.equal(S.toPersonalItem(it), null);
});

test('结算记录不能入私账', () => {
  const st = S.settleItem({ amount: 50, payerId: 'you' }, 'me', '小冷');
  assert.equal(S.toPersonalItem(st), null);
});

test('CSV 末列补上分类，结算行写「结算」', () => {
  const items = [
    S.expenseItem({ note: '火锅', amount: 100, payerId: 'me', split: 'aa', cat: '餐饮', date: '2026-12-05' }, 'me', '小冷'),
    S.settleItem({ amount: 50, payerId: 'you' }, 'me', '小冷')
  ];
  const csv = S.toCSV(items, 'me', S.normalizeData({ items, members }, { mid: 'me', nick: '小冷' }));
  const lines = csv.replace(/^\ufeff/, '').split('\r\n');
  assert.match(lines[0], /备注,分类$/);
  assert.match(lines[1], /,餐饮$/);
  assert.match(lines[2], /,结算$/);
});

test('共享 CSV 会中和备注里的表格公式前缀', () => {
  const malicious = exp({ id: 'formula', note: '=1+1', cat: '其他' });
  const items = [S.normalizeData({ items: [malicious], members }, { mid: 'me', nick: '小冷' }).items[0]];
  const csv = S.toCSV(items, 'me', S.normalizeData({ items, members }, { mid: 'me', nick: '小冷' }));
  assert.match(csv, /,'=1\+1,/);
  assert.doesNotMatch(csv, /,=1\+1,/);
});

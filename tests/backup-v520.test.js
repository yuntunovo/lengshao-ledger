const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
// 资源目录跟随 assets/ 下唯一版本目录，升版不再改测试
const ADIR = path.join(__dirname, '..', 'assets');
const VDIR = path.join(ADIR, fs.readdirSync(ADIR).filter(d => d.startsWith('v')).sort().pop());
const LIB = (n) => path.join(VDIR, 'lib', n);
const Backup = require(LIB('backup.js'));

test('现代 JSON 恢复保留自定义账户、合账来源与完整标签', () => {
  const legacy = {
    v3: true,
    prefs: { g: '800,1,local' },
    items: [{ id: ' regenerated', type: 'exp', amount: 12, ch: 'bank', date: '2026-12-01' }],
    base: { wechat: 0, alipay: 0, bank: 10, cash: 0 }
  };
  const originalItems = [{
    id: 'u-custom-1', type: 'exp', amount: 12, ch: 'credit-card', date: '2026-12-01',
    note: '火锅', tags: ['合账'], shId: 'sh-shared-1', t: 123
  }];
  const envelope = {
    format: 'lengshao-ledger-json',
    data: {
      items: originalItems,
      base: { wechat: 1, alipay: 2, bank: 3, cash: 4 },
      budget: 1200,
      budgetWarn: false,
      budgetScope: 'global',
      bbzManual: [{ id: 'bm1', amount: 6 }],
      templates: [{ text: '午饭 20', label: '午饭' }]
    }
  };

  const restored = Backup.hydrate(legacy, envelope);
  assert.equal(restored.items, originalItems);
  assert.equal(restored.items[0].ch, 'credit-card');
  assert.equal(restored.items[0].shId, 'sh-shared-1');
  assert.deepEqual(restored.items[0].tags, ['合账']);
  assert.equal(restored.budget, 1200);
  assert.equal(restored.budgetWarn, false);
  assert.equal(restored.budgetScope, 'global');
  assert.deepEqual(restored.bbzManual, [{ id: 'bm1', amount: 6 }]);
  assert.deepEqual(restored.tpls, [{ text: '午饭 20', label: '午饭' }]);
  assert.equal(legacy.items[0].ch, 'bank', '不得修改旧解码结果');
});

test('没有现代 data 字段时完整保留旧备份解码结果', () => {
  const legacy = { v3: true, items: [], base: { bank: 5 } };
  assert.deepEqual(Backup.hydrate(legacy, {}), legacy);
});

test('损坏的现代账目不覆盖现有账本，直接报错', () => {
  assert.throws(() => Backup.hydrate({ items: [] }, {
    data: { items: [{ id: 'bad', type: 'unknown', amount: 10 }] }
  }), /已停止恢复/);
});

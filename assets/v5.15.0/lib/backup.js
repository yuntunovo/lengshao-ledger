/*
 * 现代 JSON 备份水合：在旧 PL5 解码结果上恢复完整字段。
 * 旧备份码继续负责兼容与偏好设置；JSON.data 中的原始账目优先，
 * 避免自定义账户、标签、合账来源 id 等字段被旧格式降级。
 */
var LedgerBackup = (function () {
  'use strict';

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function copy(target, key, value) {
    target[key] = value;
  }

  function validDateStr(s) {
    var t = String(s || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return false;
    var y = +t.slice(0, 4), m = +t.slice(5, 7), d = +t.slice(8, 10);
    var dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }

  function copyArray(out, data, sourceKey, targetKey) {
    if (Array.isArray(data[sourceKey])) copy(out, targetKey || sourceKey, data[sourceKey]);
  }

  function copyObject(out, data, sourceKey, targetKey) {
    if (isObject(data[sourceKey])) copy(out, targetKey || sourceKey, data[sourceKey]);
  }

  function copyNumber(out, data, key) {
    var value = Number(data[key]);
    if (data[key] !== null && data[key] !== '' && isFinite(value)) out[key] = value;
  }

  function hydrate(decoded, envelope) {
    if (!isObject(decoded)) throw new Error('备份基础内容无效');
    var out = {};
    Object.keys(decoded).forEach(function (key) { out[key] = decoded[key]; });
    if (!isObject(envelope) || !isObject(envelope.data)) return out;
    var data = envelope.data;

    /* data.items 是现代 JSON 备份的权威副本；PL5 里的 items 仅作旧格式兜底。 */
    if (Array.isArray(data.items)) {
      var seenId = {};
      var valid = data.items.every(function (item) {
        if (!isObject(item) || typeof item.amount !== 'number' || !isFinite(item.amount) || item.amount < 0) return false;
        if (item.type && ['exp', 'inc', 'adjust', 'transfer'].indexOf(item.type) < 0) return false;
        if (item.date && !validDateStr(item.date)) return false;
        var id = String(item.id || '');
        if (id && seenId[id]) return false;
        if (id) seenId[id] = 1;
        return true;
      });
      if (!valid) throw new Error('备份中包含无法识别的账目，已停止恢复，原账本未改动');
      out.items = data.items;
    }

    copyNumber(out, data, 'mustSave');
    copyNumber(out, data, 'budget');
    copyNumber(out, data, 'payday');
    if (typeof data.donFrom === 'string') out.donFrom = data.donFrom;
    if (typeof data.bbzFrom === 'string') out.bbzFrom = data.bbzFrom;
    if (typeof data.budgetWarn === 'boolean') out.budgetWarn = data.budgetWarn;
    if (data.budgetScope === 'global' || data.budgetScope === 'local') out.budgetScope = data.budgetScope;

    if (isObject(data.base)) {
      var base = {};
      Object.keys(data.base).forEach(function (key) {
        var value = Number(data.base[key]);
        if (isFinite(value)) base[key] = value;
      });
      out.base = base;
    }

    ['bills', 'wishes', 'jars', 'assets', 'bbzOut', 'bbzManual', 'customChannels', 'customRules'].forEach(function (key) {
      copyArray(out, data, key);
    });
    copyArray(out, data, 'templates', 'tpls');
    ['capsules', 'dons', 'bbz', 'itemTags', 'withdrawQuota'].forEach(function (key) {
      copyObject(out, data, key);
    });
    return out;
  }

  return { hydrate: hydrate };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = LedgerBackup;

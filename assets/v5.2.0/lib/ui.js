/*
 * 私房账本 v5.2.0 · 界面交互协调层
 * 不持有账目数据，不替代现有业务事件；只负责设置搜索、导航状态、
 * 动态视口、弹窗滚动锁与焦点管理。浏览器脚本保持 ES5 风格。
 */
var LedgerUI = (function () {
  'use strict';

  var ICONS = {
    general: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2V4Z"/><path d="M8 8h7M8 12h7M8 16h4"/></svg>',
    ai: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 5h16v12H9l-5 4v-4H4V5Z"/><path d="M8 9h8M8 13h5"/></svg>',
    data: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/></svg>',
    name: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 5h14v14H5z"/><path d="M8 15l4-8 4 8M9.3 12h5.4"/></svg>',
    theme: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 1.4-2.1-.7-1.3.1-2.9 1.7-2.9H17a4 4 0 0 0 4-4c0-5-4-9-9-9Z"/><circle cx="8" cy="9" r=".8"/><circle cx="12" cy="7" r=".8"/></svg>',
    wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h14a2 2 0 0 1 2 2v10H4a2 2 0 0 1-2-2V6a3 3 0 0 1 3-3h11"/><path d="M15 11h5v4h-5a2 2 0 0 1 0-4Z"/></svg>',
    shortcut: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M13 2 5 13h6l-1 9 9-12h-6V2Z"/></svg>',
    install: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M12 7v8M9 12l3 3 3-3"/></svg>',
    about: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/></svg>',
    budget: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 19V9M10 19V4M16 19v-7M22 19H2"/></svg>',
    payday: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 10h18M8 15h3"/></svg>',
    bills: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6"/></svg>',
    save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 21c5-3 8-6.6 8-11a4 4 0 0 0-7-2.6L12 9l-1-1.6A4 4 0 0 0 4 10c0 4.4 3 8 8 11Z"/></svg>',
    rules: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h10M18 6h2M4 12h3M11 12h9M4 18h8M16 18h4"/><circle cx="16" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="14" cy="18" r="2"/></svg>',
    cloud: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 20 11a3.5 3.5 0 0 1-.5 7H7Z"/><path d="m9 14 2 2 4-4"/></svg>',
    shared: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="8" cy="9" r="3"/><circle cx="17" cy="8" r="2.5"/><path d="M2 20v-2a5 5 0 0 1 10 0v2M13 20v-1.5a4.5 4.5 0 0 1 9 0V20"/></svg>',
    backup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7a8 8 0 1 1-1 7"/><path d="M4 3v5h5M12 8v5l3 2"/></svg>'
  };

  var SECTION_ICONS = {
    nameSec: 'name', themeSec: 'theme', chSec: 'wallet', shortcutSec: 'shortcut',
    installCfgSec: 'install', verSec: 'about', budgetSec: 'budget', paydaySec: 'payday',
    billSec: 'bills', saveAidSec: 'save', aiMainSec: 'ai', ruleSec: 'rules',
    cloudSec: 'cloud', sharedSec: 'shared', bkSec: 'backup'
  };

  var SECTION_COLORS = {
    themeSec: '#9A6D91', chSec: '#547A9A', shortcutSec: '#B1843E',
    verSec: '#7B818C', budgetSec: '#B06D57', paydaySec: '#637F9B',
    billSec: '#9B704F', saveAidSec: '#5D8B73', aiMainSec: '#756AA0',
    cloudSec: '#557F9C', sharedSec: '#A26078', bkSec: '#6C7F68'
  };

  function normalizeSearch(value) {
    return String(value == null ? '' : value).toLowerCase().replace(/\s+/g, '').trim();
  }

  function settingMatches(text, query) {
    var q = normalizeSearch(query);
    return !q || normalizeSearch(text).indexOf(q) >= 0;
  }

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function svgIcon(name) {
    return ICONS[name] || ICONS.about;
  }

  function makeElement(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    return el;
  }

  function initViewport() {
    var pending = false;
    function update() {
      pending = false;
      var vv = window.visualViewport;
      var height = vv && vv.height ? vv.height : window.innerHeight;
      document.documentElement.style.setProperty('--ui-viewport-height', Math.round(height) + 'px');
      document.documentElement.classList.toggle('ui-coarse', !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches));
    }
    function requestUpdate() {
      if (pending) return;
      pending = true;
      window.requestAnimationFrame(update);
    }
    update();
    window.addEventListener('resize', requestUpdate, { passive: true });
    window.addEventListener('orientationchange', requestUpdate, { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', requestUpdate, { passive: true });
      window.visualViewport.addEventListener('scroll', requestUpdate, { passive: true });
    }
  }

  function initSettings() {
    var cfg = document.getElementById('aiCfg');
    var head = cfg && cfg.querySelector('.cfg-head-wrap');
    var tabs = document.getElementById('cfgTabs');
    if (!cfg || !head || !tabs || document.getElementById('settingsSearch')) return;

    var sections = Array.prototype.slice.call(cfg.querySelectorAll('.csec[data-cgroup]'));
    var openState = {};
    var searching = false;

    var search = makeElement('label', 'ui-settings-search');
    search.setAttribute('for', 'settingsSearch');
    search.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></svg>';
    var input = makeElement('input');
    input.id = 'settingsSearch';
    input.type = 'search';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = '搜索设置';
    input.setAttribute('aria-label', '搜索设置');
    var clear = makeElement('button', 'ui-settings-clear', '×');
    clear.type = 'button';
    clear.hidden = true;
    clear.setAttribute('aria-label', '清空设置搜索');
    search.appendChild(input);
    search.appendChild(clear);
    head.insertBefore(search, tabs);

    var status = makeElement('p', 'ui-search-status');
    status.id = 'settingsSearchStatus';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.hidden = true;
    head.insertBefore(status, tabs);
    input.setAttribute('aria-describedby', status.id);

    var empty = makeElement('div', 'ui-settings-empty');
    empty.hidden = true;
    empty.innerHTML = '<b>没有找到相关设置</b><span>试试“预算”“主题”“备份”或“共享”。</span>';
    cfg.appendChild(empty);

    Array.prototype.forEach.call(tabs.querySelectorAll('.cfgtab'), function (tab) {
      var name = tab.getAttribute('data-ctab');
      var icon = makeElement('span', 'ui-cfgtab-icon');
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = svgIcon(name);
      tab.insertBefore(icon, tab.firstChild);
      tab.setAttribute('aria-label', tab.textContent.trim());
    });

    sections.forEach(function (sec) {
      var button = sec.querySelector(':scope > .cfg-cap-head');
      var body = sec.querySelector(':scope > .cfg-cap-body');
      var key = SECTION_ICONS[sec.id];
      if (button && key && !button.querySelector('.ui-setting-icon')) {
        var icon = makeElement('span', 'ui-setting-icon');
        icon.setAttribute('aria-hidden', 'true');
        icon.innerHTML = svgIcon(key);
        if (SECTION_COLORS[sec.id]) icon.style.setProperty('--ui-icon-color', SECTION_COLORS[sec.id]);
        button.insertBefore(icon, button.firstChild);
      }
      if (button && body) {
        var bodyId = sec.id + 'Body';
        var headId = sec.id + 'Head';
        body.id = bodyId;
        button.id = headId;
        button.setAttribute('aria-controls', bodyId);
        body.setAttribute('role', 'region');
        body.setAttribute('aria-labelledby', headId);
      }
    });

    function activeGroup() {
      var active = tabs.querySelector('.cfgtab.on');
      return active ? active.getAttribute('data-ctab') : 'general';
    }

    function setExpanded(sec, open) {
      if (!sec.classList.contains('cfg-cap')) return;
      sec.classList.toggle('cap-open', open);
      var button = sec.querySelector(':scope > .cfg-cap-head');
      if (button) button.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    function available(sec) {
      return sec.id !== 'installCfgSec' || !!sec.getAttribute('data-install-avail');
    }

    function clearSearch(options) {
      options = options || {};
      var group = activeGroup();
      searching = false;
      cfg.classList.remove('ui-searching');
      if (!options.keepInput) input.value = '';
      clear.hidden = !input.value;
      status.hidden = true;
      empty.hidden = true;
      sections.forEach(function (sec) {
        sec.hidden = !available(sec) || sec.getAttribute('data-cgroup') !== group;
        if (Object.prototype.hasOwnProperty.call(openState, sec.id)) setExpanded(sec, openState[sec.id]);
      });
    }

    function runSearch() {
      var query = input.value;
      var q = normalizeSearch(query);
      clear.hidden = !query;
      if (!q) {
        clearSearch({ keepInput: true });
        return;
      }
      if (!searching) {
        sections.forEach(function (sec) { openState[sec.id] = sec.classList.contains('cap-open'); });
      }
      searching = true;
      cfg.classList.add('ui-searching');
      var matches = 0;
      sections.forEach(function (sec) {
        var hit = available(sec) && settingMatches(sec.textContent, q);
        sec.hidden = !hit;
        if (hit) {
          matches++;
          setExpanded(sec, true);
        }
      });
      status.textContent = matches ? ('找到 ' + matches + ' 项相关设置，已为你展开') : '没有相关设置';
      status.hidden = false;
      empty.hidden = matches !== 0;
    }

    input.addEventListener('input', runSearch);
    input.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && input.value) {
        event.preventDefault();
        event.stopPropagation();
        clearSearch();
      }
    });
    clear.addEventListener('click', function () {
      clearSearch();
      input.focus();
    });
    tabs.addEventListener('click', function () {
      if (searching || input.value) clearSearch();
    }, true);
  }

  function initOverlays() {
    var body = document.body;
    var locked = false;
    var scrollY = 0;
    var savedStyle = null;
    var previousModals = [];
    var modals = Array.prototype.slice.call(document.querySelectorAll('.wipe-modal'));
    var drawer = document.getElementById('aiDrawer');
    var observed = modals.slice();
    if (drawer) observed.push(drawer);

    modals.forEach(function (modal, index) {
      if (!modal.getAttribute('role')) modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      if (!modal.hasAttribute('tabindex')) modal.setAttribute('tabindex', '-1');
      if (!modal.id) modal.id = 'uiModal' + index;
    });

    function activeModals() {
      return modals.filter(function (modal) { return modal.classList.contains('on'); });
    }

    function overlayOpen() {
      return activeModals().length > 0 || !!(drawer && drawer.classList.contains('on'));
    }

    function lock() {
      if (locked) return;
      locked = true;
      scrollY = window.scrollY || window.pageYOffset || 0;
      savedStyle = {
        position: body.style.position,
        top: body.style.top,
        right: body.style.right,
        left: body.style.left,
        width: body.style.width
      };
      body.style.position = 'fixed';
      body.style.top = (-scrollY) + 'px';
      body.style.right = '0';
      body.style.left = '0';
      body.style.width = '100%';
      body.classList.add('ui-locked');
    }

    function unlock() {
      if (!locked) return;
      locked = false;
      body.style.position = savedStyle.position;
      body.style.top = savedStyle.top;
      body.style.right = savedStyle.right;
      body.style.left = savedStyle.left;
      body.style.width = savedStyle.width;
      body.classList.remove('ui-locked');
      window.scrollTo(0, scrollY);
    }

    function focusable(container) {
      var nodes = container.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])');
      return Array.prototype.filter.call(nodes, function (node) {
        return !node.hidden && node.getClientRects().length > 0 && node.getAttribute('aria-hidden') !== 'true';
      });
    }

    function syncFocus(current) {
      current.forEach(function (modal) {
        if (previousModals.indexOf(modal) >= 0) return;
        modal._uiReturnFocus = document.activeElement;
        window.setTimeout(function () {
          if (!modal.classList.contains('on') || modal.contains(document.activeElement)) return;
          var nodes = focusable(modal);
          (nodes[0] || modal).focus({ preventScroll: true });
        }, 40);
      });
      if (!current.length && previousModals.length) {
        var last = previousModals[previousModals.length - 1];
        var target = last && last._uiReturnFocus;
        if (target && target.isConnected && typeof target.focus === 'function') {
          window.setTimeout(function () { target.focus({ preventScroll: true }); }, 0);
        }
      }
      previousModals = current;
    }

    function sync() {
      var current = activeModals();
      var open = overlayOpen();
      body.classList.toggle('modal-open', current.length > 0);
      body.classList.toggle('ui-overlay-open', open);
      if (open) lock(); else unlock();
      syncFocus(current);
    }

    /* Esc 只取消最上层弹窗，避免设置页在弹窗背后被一起关闭。 */
    var ESC_CLOSE = {
      restoreModal: 'bkNo',
      wipeModal: 'wipeNo',
      scanModal: 'scanCancel',
      bbzModal: 'bbzCancel',
      editModal: 'editClose',
      legalModal: 'legalClose',
      posterModal: 'posterClose'
    };
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      var current = activeModals();
      var top = current[current.length - 1];
      if (!top) return;
      var buttonId = ESC_CLOSE[top.id];
      if (!buttonId) return;
      var button = document.getElementById(buttonId);
      if (!button || button.disabled) return;
      event.preventDefault();
      event.stopPropagation();
      button.click();
    }, true);

    if (window.MutationObserver) {
      var observer = new MutationObserver(sync);
      observed.forEach(function (el) { observer.observe(el, { attributes: true, attributeFilter: ['class', 'aria-hidden'] }); });
      observer.observe(body, { attributes: true, attributeFilter: ['class'] });
    }

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Tab') return;
      var current = activeModals();
      var top = current[current.length - 1];
      if (!top) return;
      var nodes = focusable(top);
      if (!nodes.length) {
        event.preventDefault();
        top.focus();
        return;
      }
      var first = nodes[0];
      var last = nodes[nodes.length - 1];
      if (event.shiftKey && (document.activeElement === first || !top.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !top.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    });
    sync();
  }

  function initNavigation() {
    function paint() {
      var view = document.body.getAttribute('data-view') || 'book';
      Array.prototype.forEach.call(document.querySelectorAll('#appDock .dock-btn'), function (button) {
        var buttonView = button.id === 'dockCfgBtn' ? 'settings' : button.getAttribute('data-dock');
        var active = buttonView === view;
        button.classList.toggle('on', active);
        button.setAttribute('aria-selected', active ? 'true' : 'false');
        if (active) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      });
    }
    if (window.MutationObserver) {
      var observer = new MutationObserver(paint);
      observer.observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
    }
    paint();
  }

  function init() {
    if (document.documentElement.getAttribute('data-ui-v520')) return;
    document.documentElement.setAttribute('data-ui-v520', '1');
    initViewport();
    initSettings();
    initOverlays();
    initNavigation();
    document.documentElement.classList.toggle('ui-reduced-motion', reducedMotion());
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else window.setTimeout(init, 0);
  }

  return {
    init: init,
    normalizeSearch: normalizeSearch,
    settingMatches: settingMatches,
    reducedMotion: reducedMotion
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = LedgerUI;

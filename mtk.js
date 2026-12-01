/**
 * mtk.js — عدّة «مناسباتك» المشتركة لميزات ما بعد الحجز.
 *
 * ما يغيّر أي نمط أو خط أو حركة: يستخدم عناصر التطبيق نفسها (.section-card,
 * .field, .primary, .mini-btn, .pill, .empty) وألوانه الأصلية.
 * كل ما يضيفه جديد: شاشات تُلحق بـ<main>، وصف أدوات في الرئيسية، وأزرار داخل
 * صفحة الصالة ولوحة الصالة.
 */
window.MTK = (function () {
  'use strict';

  var DEFAULT_BASE = 'https://eyheen-ursak-backend.onrender.com';
  function base() {
    return String((window.eyhApi && window.eyhApi.base) || window.EYHEEN_API_BASE || DEFAULT_BASE).replace(/\/+$/, '');
  }
  function token() { try { return localStorage.getItem('eyh_token') || ''; } catch (e) { return ''; } }
  function user() {
    if (window.eyhApi && typeof window.eyhApi.user === 'function') {
      var u = window.eyhApi.user();
      if (u && u.phone) return u;
    }
    try { return JSON.parse(localStorage.getItem('eyh_user') || 'null'); } catch (e) { return null; }
  }
  function signedIn() { return Boolean(token() && user()); }
  function role() { var u = user(); return u ? u.role : ''; }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) { return Number(n || 0).toLocaleString('en-US'); }
  function toast(msg) {
    if (typeof window.showToast === 'function') window.showToast(msg);
    else console.log('[مناسباتك]', msg);
  }
  function sheet(title, html) {
    if (typeof window.openModal === 'function') window.openModal(title, html);
  }
  function closeSheet() { if (typeof window.closeModal === 'function') window.closeModal(); }
  function go(id) { if (typeof window.go === 'function') window.go(id); }
  function login() {
    closeSheet();
    if (typeof window.openLogin === 'function') window.openLogin();
    else toast('سجّل دخولك أول');
  }

  /** نداء الخادم: يرجّع JSON أو يرمي خطأً عربياً جاهزاً للعرض. */
  function call(path, opts) {
    var o = opts || {};
    var headers = { Accept: 'application/json' };
    if (token()) headers.authorization = 'Bearer ' + token();
    var init = { method: o.method || 'GET', headers: headers, cache: 'no-store' };
    if (o.body !== undefined) {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(o.body);
    }
    return fetch(base() + path, init).then(function (res) {
      return res.text().then(function (text) {
        var data = {};
        try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { error: 'رد غير متوقع من الخادم' }; }
        if (!res.ok) {
          var err = new Error(data.error || 'صار خطأ، جرّب من جديد');
          err.status = res.status;
          err.data = data;
          throw err;
        }
        return data;
      });
    });
  }

  var WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  /** «الخميس ٤ ديسمبر ٢٠٢٦» بأرقام لاتينية (أوضح على الجوال). */
  function dateAr(iso) {
    if (!iso) return '';
    var p = String(iso).slice(0, 10).split('-');
    if (p.length !== 3) return String(iso);
    var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
    if (isNaN(d.getTime())) return String(iso);
    return WEEKDAYS[d.getUTCDay()] + ' ' + Number(p[2]) + ' ' + MONTHS[Number(p[1]) - 1] + ' ' + p[0];
  }
  function dateArShort(iso) {
    if (!iso) return '';
    var p = String(iso).slice(0, 10).split('-');
    if (p.length !== 3) return String(iso);
    return Number(p[2]) + ' ' + MONTHS[Number(p[1]) - 1];
  }
  var SLOTS = { morning: 'صباحي', evening: 'مسائي', full: 'يوم كامل' };
  function slotAr(s) { return SLOTS[String(s || 'full')] || 'يوم كامل'; }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function plusDays(n) {
    var d = new Date();
    d.setDate(d.getDate() + n);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /** يستدعي fn بعد كل رسم لصفحة الصالة (بلا لمس رسم التطبيق نفسه). */
  function wrapDetail(fn) {
    if (typeof window.openDetail !== 'function') return;
    if (window.openDetail.__mtkWrapped) {
      var list = window.openDetail.__mtkHooks || (window.openDetail.__mtkHooks = []);
      list.push(fn);
      return;
    }
    var prev = window.openDetail;
    var hooks = [fn];
    var wrapped = function () {
      var out = prev.apply(this, arguments);
      var hall = null;
      try { hall = window.selectedHall || null; } catch (e) { hall = null; }
      for (var i = 0; i < hooks.length; i += 1) {
        try { hooks[i](hall, document.getElementById('detailContent')); } catch (e) { /* ما نكسر الصفحة */ }
      }
      return out;
    };
    wrapped.__mtkWrapped = true;
    wrapped.__mtkHooks = hooks;
    window.openDetail = wrapped;
  }

  /** شاشة جديدة داخل <main> بنفس شكل بقية الشاشات. */
  function screen(id, title, sub) {
    var el = document.getElementById(id);
    if (!el) {
      el = document.createElement('section');
      el.id = id;
      el.className = 'screen';
      (document.querySelector('main.wrap') || document.body).appendChild(el);
    }
    el.innerHTML = '<button class="pill" onclick="go(\'home\')" style="margin-bottom:10px">← الرئيسية</button>' +
      (title ? '<h1 class="page-title">' + esc(title) + '</h1>' : '') +
      (sub ? '<p class="page-sub">' + esc(sub) + '</p>' : '') +
      '<div id="' + id + 'Body"></div>';
    return document.getElementById(id + 'Body');
  }

  /* ─────────────── صف أدوات المناسبة في الرئيسية ─────────────── */

  var TOOLS = [];
  function addTool(tool) {
    if (!tool || !tool.id) return;
    for (var i = 0; i < TOOLS.length; i += 1) if (TOOLS[i].id === tool.id) return;
    TOOLS.push(tool);
    paintHomeTools();
  }

  function paintHomeTools() {
    var home = document.getElementById('home');
    if (!home || !TOOLS.length) return;
    var box = document.getElementById('mtkTools');
    if (!box) {
      box = document.createElement('div');
      box.id = 'mtkTools';
      box.className = 'section-card';
      box.style.cssText = 'margin-top:13px';
      var anchor = home.querySelector('.section-card') || home.firstElementChild;
      if (anchor && anchor.parentNode === home) home.insertBefore(box, anchor);
      else home.appendChild(box);
    }
    box.innerHTML = '<h3 style="margin:0 0 10px;font-size:14px">أدوات مناسبتك</h3>' +
      '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px">' +
      TOOLS.map(function (t) {
        return '<button type="button" onclick="' + t.action + '" style="border:1px solid var(--line);background:#fff;border-radius:14px;padding:10px 4px;display:flex;flex-direction:column;align-items:center;gap:5px;color:var(--ink)">' +
          '<span style="font-size:19px;line-height:1">' + t.icon + '</span>' +
          '<span style="font-size:10.5px;font-weight:700;color:var(--peach-deep);text-align:center;line-height:1.3">' + esc(t.label) + '</span>' +
          '</button>';
      }).join('') + '</div>';
  }

  function watchHome() {
    var home = document.getElementById('home');
    if (!home) return;
    if (typeof MutationObserver === 'function') {
      var obs = new MutationObserver(function () {
        if (!document.getElementById('mtkTools')) paintHomeTools();
      });
      obs.observe(home, { childList: true });
    }
  }

  /* ─────────────── ملحقات لوحة صاحب الصالة ─────────────── */

  /** يضيف كرتاً أعلى شاشة لوحة الصالة (أو يعيد رسمه لو موجود). */
  function ownerCard(id, html, place) {
    var owner = document.getElementById('owner');
    if (!owner) return null;
    var existing = document.getElementById(id);
    if (existing) { existing.innerHTML = html; return existing; }
    var card = document.createElement('div');
    card.id = id;
    card.className = 'section-card';
    if (place === 'bottom') owner.appendChild(card);
    else {
      var first = owner.firstElementChild;
      if (first && first.nextElementSibling) owner.insertBefore(card, first.nextElementSibling);
      else owner.appendChild(card);
    }
    card.innerHTML = html;
    return card;
  }

  function watchOwner(cb) {
    var owner = document.getElementById('owner');
    if (!owner) return;
    if (typeof MutationObserver === 'function') {
      var obs = new MutationObserver(function () { try { cb(); } catch (e) { /* تجاهل */ } });
      obs.observe(owner, { childList: true, subtree: false });
    }
  }

  /* ─────────────── نموذج موحّد بسيط ─────────────── */

  function field(label, inner) {
    return '<div class="field"><label>' + esc(label) + '</label>' + inner + '</div>';
  }
  function input(id, attrs) {
    return '<input id="' + id + '" ' + (attrs || '') + '>';
  }
  function select(id, options, value) {
    return '<select id="' + id + '">' + options.map(function (o) {
      return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(value) ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
    }).join('') + '</select>';
  }
  function val(id) {
    var el = document.getElementById(id);
    return el ? String(el.value || '').trim() : '';
  }
  function intVal(id) {
    var v = val(id).replace(/[^\d]/g, '');
    return v ? Number(v) : null;
  }
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.disabled = true; btn.textContent = label || 'جاري...'; }
    else { btn.disabled = false; btn.textContent = btn.dataset.label || btn.textContent; }
  }

  function bind(id, event, handler) {
    var el = document.getElementById(id);
    if (el) el.addEventListener(event, handler);
    return el;
  }

  /* ─────────────── خطّافات التنقل ─────────────── */

  var GO_HOOKS = {};
  function onGo(id, cb) {
    if (!GO_HOOKS[id]) GO_HOOKS[id] = [];
    GO_HOOKS[id].push(cb);
    installGoHook();
  }
  function installGoHook() {
    if (typeof window.go !== 'function' || window.go.__mtkGoHooked) return;
    var prev = window.go;
    var wrapped = function (id) {
      var out = prev.apply(this, arguments);
      var list = GO_HOOKS[id] || [];
      for (var i = 0; i < list.length; i += 1) {
        try { list[i](); } catch (e) { /* ما نعطّل التنقل */ }
      }
      return out;
    };
    wrapped.__mtkGoHooked = true;
    window.go = wrapped;
  }

  return {
    base: base, token: token, user: user, signedIn: signedIn, role: role,
    esc: esc, money: money, toast: toast, sheet: sheet, closeSheet: closeSheet, go: go, login: login,
    call: call, dateAr: dateAr, dateArShort: dateArShort, slotAr: slotAr,
    todayISO: todayISO, plusDays: plusDays,
    wrapDetail: wrapDetail, screen: screen,
    addTool: addTool, paintHomeTools: paintHomeTools, watchHome: watchHome,
    ownerCard: ownerCard, watchOwner: watchOwner,
    onGo: onGo, installGoHook: installGoHook,
    field: field, input: input, select: select, val: val, intVal: intVal, busy: busy, bind: bind,
  };
})();

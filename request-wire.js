/* ==========================================================================
   request-wire.js — ربط نموذج «اطلب هذه الخدمة» بالخادم
   --------------------------------------------------------------------------
   قبل هذا الملف كان الطلب ينحفظ على الجهاز فقط، فلا يوصل لمقدم الخدمة ولا
   يظهر في «طلباتي» إلا عند نفس الجهاز. الآن:

   • النموذج يضيف حقل «الفترة» (صباحي/مسائي/يوم كامل) ويعبّي الاسم والرقم
     من الحساب الداخل.
   • الإرسال يروح POST /api/providers/:id/requests، والرد يرجع رقم الطلب
     وحالة العربون فنعرض شاشة تأكيد «وصل طلبك» فيها رقم مرجعي.
   • بعد النجاح نحدّث «طلباتي» فوراً (ux.js: eyhRequestsRefresh).
   • بلا دخول: نفتح ورقة الدخول ونكمل الإرسال تلقائياً بعد الدخول.
   • بلا خادم (وضع تجريبي): نرجع للسلوك المحلي القديم كما هو.
   ========================================================================== */
(function () {
  'use strict';

  var BASE = String(window.EYHEEN_API_BASE || 'https://eyheen-ursak-backend.onrender.com').replace(/\/+$/, '');
  var TOKEN_KEY = 'eyh_token';
  var PHONE_RE = /^\d{7,15}$/;

  var DEP_TEXT = {
    none: 'بلا عربون',
    due: 'العربون مطلوب',
    sent: 'العربون مرسل',
    paid: 'العربون مستلم',
    refunded: 'العربون مرتجع'
  };
  var STATUS_TEXT = {
    requested: 'قيد المراجعة',
    confirmed: 'مؤكد',
    rejected: 'مرفوض',
    cancelled: 'ملغى'
  };
  var SLOT_TEXT = { morning: 'صباحي', evening: 'مسائي', full: 'يوم كامل' };

  /* الأدوات القديمة نحتفظ بها قبل أي استبدال (وضع بلا خادم). */
  var legacySubmit = window.submitServiceOrder;
  var legacyOpenDetail = window.openServiceDetail;

  var pending = null;      // طلب محفوظ بينما العميل يسجّل دخوله
  var sending = false;

  /* ─────────────────────────── أدوات صغيرة ─────────────────────────── */

  function token() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) { return Number(n || 0).toLocaleString('en-US'); }
  function pad(n, w) { n = String(n || 0); while (n.length < w) n = '0' + n; return n; }
  function refOf(id) { return 'RQ-' + pad(id, 5); }
  function toast(msg) { if (typeof window.showToast === 'function') window.showToast(msg); }
  function sheet(title, html) { if (typeof window.openModal === 'function') window.openModal(title, html); }
  function closeSheet() { if (typeof window.closeModal === 'function') window.closeModal(); }
  function go(screen) { if (typeof window.go === 'function') window.go(screen); }
  function val(id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; }

  function online() {
    if (window.eyhApi && typeof window.eyhApi.online === 'function') return window.eyhApi.online();
    return true;
  }
  function me() {
    if (window.eyhApi && typeof window.eyhApi.user === 'function') return window.eyhApi.user();
    try { return JSON.parse(localStorage.getItem('eyh_user') || 'null'); } catch (e) { return null; }
  }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2);
  }

  /* ─────────────────────── تحسين نموذج الخدمة ─────────────────────── */

  function enhanceForm() {
    var dateEl = document.getElementById('svcDate');
    if (!dateEl) return;

    /* حقل الفترة (صباحي / مسائي / يوم كامل) */
    if (!document.getElementById('svcSlot')) {
      var wrap = document.createElement('div');
      wrap.className = 'field';
      wrap.innerHTML = '<label>الفترة</label>' +
        '<select id="svcSlot">' +
          '<option value="morning">صباحي</option>' +
          '<option value="evening">مسائي</option>' +
          '<option value="full" selected>يوم كامل</option>' +
        '</select>';
      var host = dateEl.closest('.field');
      if (host && host.parentNode) host.parentNode.insertBefore(wrap, host.nextSibling);
      else dateEl.parentNode.appendChild(wrap);
    }

    /* ما فيه حجز في الماضي */
    if (dateEl && !dateEl.min) dateEl.min = todayISO();

    /* نعبّي بيانات الحساب الداخل إن كانت فاضية */
    var u = me();
    var nameEl = document.getElementById('svcName');
    var phoneEl = document.getElementById('svcPhone');
    if (u) {
      if (nameEl && !nameEl.value) nameEl.value = u.name || '';
      if (phoneEl && !phoneEl.value) phoneEl.value = u.phone || '';
    }

    /* سطر توضيحي تحت الزر */
    var btn = document.querySelector('#serviceDetailContent button[onclick^="submitServiceOrder"]');
    if (btn && !document.getElementById('svcWireHint')) {
      var hint = document.createElement('p');
      hint.id = 'svcWireHint';
      hint.className = 'muted';
      hint.style.cssText = 'font-size:10.5px;line-height:1.8;margin-top:8px';
      hint.textContent = u
        ? 'الطلب يروح باسم حسابك ' + (u.name || '') + ' — يظهر في «طلباتي» ورقمه يصلك هنا.'
        : 'لازم تدخل بحسابك عشان طلبك يوصل لمقدم الخدمة ويظهر في «طلباتي».';
      btn.parentNode.insertBefore(hint, btn.nextSibling);
    }

    var note = document.getElementById('svcWireNote');
    if (!note) {
      var p = document.createElement('p');
      p.id = 'svcWireNote';
      p.className = 'muted';
      p.style.cssText = 'font-size:10px;line-height:1.8;margin-top:4px';
      p.textContent = 'الطلب مبدئي: مقدم الخدمة يؤكده ويتواصل معك، والعربون يظهر في التفاصيل.';
      var target = document.getElementById('svcWireHint') || btn;
      if (target && target.parentNode) target.parentNode.insertBefore(p, target.nextSibling);
    }
  }

  window.openServiceDetail = function (id) {
    var out = typeof legacyOpenDetail === 'function' ? legacyOpenDetail.apply(this, arguments) : undefined;
    try { enhanceForm(); } catch (e) { /* ما نكسر الشاشة لو الشكل تغيّر */ }
    return out;
  };

  /* ─────────────────────────── الإرسال ─────────────────────────── */

  /* دليل الخدمات في الواجهة بيانات محلية، وأرقامه ليست أرقام الخادم —
     فنربط بمعرّف الخادم عبر اسم المزوّد الظاهر في صفحة التفاصيل. */
  var realCache = { list: null, at: 0, loading: null };

  function loadRealProviders() {
    if (realCache.list && (Date.now() - realCache.at) < 120000) return Promise.resolve(realCache.list);
    if (realCache.loading) return realCache.loading;
    realCache.loading = fetch(BASE + '/api/providers', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : { providers: [] }; })
      .then(function (d) { realCache.list = d.providers || []; realCache.at = Date.now(); realCache.loading = null; return realCache.list; })
      .catch(function () { realCache.loading = null; return realCache.list || []; });
    return realCache.loading;
  }

  function detailName() {
    var h1 = document.querySelector('#serviceDetailContent .detail-info h1');
    return h1 ? String(h1.textContent || '').trim() : '';
  }

  function resolveProvider(id) {
    return loadRealProviders().then(function (list) {
      var nm = detailName();
      var hit = null;
      if (nm) {
        for (var i = 0; i < list.length && !hit; i += 1) {
          if (String(list[i].title || '').trim() === nm) hit = list[i];
        }
      }
      if (!hit) {
        for (var j = 0; j < list.length && !hit; j += 1) {
          if (Number(list[j].id) === Number(id)) hit = list[j];
        }
      }
      return hit;
    });
  }

  function collect(id) {

    var name = val('svcName');
    var phone = val('svcPhone').replace(/[\s-]/g, '');
    var date = val('svcDate');
    var slotEl = document.getElementById('svcSlot');
    var slot = slotEl && SLOT_TEXT[slotEl.value] ? slotEl.value : 'full';
    var qtyEl = document.getElementById('svcQty');
    var guests = qtyEl ? Number(qtyEl.value || 0) : 0;
    var notes = val('svcNotes');

    if (!name || !phone || !date) { toast('أدخل الاسم ورقم الهاتف وتاريخ المناسبة'); return null; }
    if (!PHONE_RE.test(phone)) { toast('تحقق من رقم الهاتف'); return null; }
    if (date < todayISO()) { toast('التاريخ فات — اختر يوم قادم'); return null; }

    var u = me();
    var extra = '';
    if (u && (String(u.name || '').trim() !== name || String(u.phone || '').replace(/[\s-]/g, '') !== phone)) {
      extra = ' — للتواصل: ' + name + ' · ' + phone;
    }

    return {
      localId: Number(id),
      providerName: detailName() || 'مقدم خدمة',
      name: name,
      phone: phone,
      date: date,
      slot: slot,
      guests: guests > 0 ? guests : null,
      note: (notes + extra).trim().slice(0, 500) || null
    };
  }

  function post(payload) {
    sending = true;
    return fetch(BASE + '/api/providers/' + payload.providerId + '/requests', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: 'Bearer ' + token()
      },
      body: JSON.stringify({
        date: payload.date,
        slot: payload.slot,
        guests: payload.guests,
        note: payload.note
      })
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = {};
        try { data = text ? JSON.parse(text) : {}; } catch (e) { data = {}; }
        if (!res.ok) {
          var err = new Error(data.error || 'ما قدرنا نرسل الطلب، جرّب من جديد');
          err.status = res.status;
          throw err;
        }
        return data;
      });
    }).then(function (data) {
      sending = false;
      return data;
    }, function (err) {
      sending = false;
      throw err;
    });
  }

  function confirmSheet(req, payload) {
    var depState = req.deposit_state || 'none';
    var depAmount = Number(req.deposit_amount || 0);
    var depLine = DEP_TEXT[depState] || DEP_TEXT.none;
    if (depAmount > 0) depLine += ' · ' + money(depAmount) + ' ريال';
    var ref = refOf(req.id);
    var statusLine = STATUS_TEXT[req.status] || 'قيد المراجعة';

    var rows =
      row('رقم الطلب', '<b style="letter-spacing:.5px">' + esc(ref) + '</b>') +
      row('مقدم الخدمة', esc(req.service_title || payload.providerName)) +
      row('التاريخ', esc(req.date || payload.date)) +
      row('الفترة', esc(SLOT_TEXT[req.slot] || SLOT_TEXT.full)) +
      (req.guests ? row('الضيوف', esc(String(req.guests))) : '') +
      row('السعر التقديري', money(req.price || payload.price) + ' ريال') +
      row('حالة الطلب', '<span class="status">' + esc(statusLine) + '</span>') +
      row('العربون', '<span class="eyh-req-dep' + (depState === 'due' ? ' due' : depState === 'paid' ? ' ok' : '') + '">' + esc(depLine) + '</span>');

    sheet('وصل طلبك ✓',
      '<div style="text-align:center;padding:2px 0 8px">' +
        '<div class="eyh-done-ico" aria-hidden="true">✓</div>' +
        '<h3 style="margin:8px 0 2px;font-size:16px">إرسلنا طلبك إلى ' + esc(req.service_title || payload.providerName) + '</h3>' +
        '<p class="muted" style="font-size:11.5px;margin:0">احتفظ برقم الطلب <b>' + esc(ref) + '</b> للمتابعة</p>' +
      '</div>' +
      '<div class="eyh-rows">' + rows + '</div>' +
      '<p class="notice" style="margin-top:10px;font-size:11px;line-height:1.9">الطلب الآن بانتظار موافقة مقدم الخدمة، وتقدر تتابعه من «طلباتي» في أي وقت.</p>' +
      '<button class="primary full" style="margin-top:10px" onclick="window.eyhReqGoRequests()">شوفه في طلباتي</button>' +
      (req.wa_link ? '<button class="pill" style="width:100%;margin-top:8px" onclick="window.open(\'' + esc(req.wa_link) + '\', \'_blank\', \'noopener\')">تواصل مع مقدم الخدمة واتساب</button>' : '')
    );
  }

  function row(label, valueHtml) {
    return '<div class="eyh-row"><span class="eyh-note">' + esc(label) + '</span><span>' + valueHtml + '</span></div>';
  }

  function afterCreated(data, payload) {
    var req = (data && data.request) || {};
    try {
      var u = me();
      var name = val('svcName') || (u && u.name) || payload.name;
      var phone = val('svcPhone') || (u && u.phone) || payload.phone;
      if (name && phone) localStorage.setItem('eyh_profile', JSON.stringify({ name: name, phone: phone }));
    } catch (e) { /* التخزين المحلي اختياري */ }

    confirmSheet(req, payload);

    /* «طلباتي» يتحدّث فوراً من الخادم */
    try {
      if (typeof window.eyhRequestsRefresh === 'function') window.eyhRequestsRefresh();
    } catch (e) { /* تجاهل */ }
  }

  function askLogin(payload) {
    pending = payload;
    toast('سجّل دخولك عشان طلبك يوصل ويظهر في طلباتي');
    if (typeof window.openLogin === 'function') {
      window.openLogin();
      var p = document.getElementById('authPhone');
      var n = document.getElementById('authName');
      if (p && !p.value) p.value = payload.phone;
      if (n && !n.value) n.value = payload.name;
    }
  }

  function resumePending() {
    if (!pending) return;
    var payload = pending;
    pending = null;
    send(payload);
  }

  function send(payload) {
    post(payload).then(function (data) {
      afterCreated(data, payload);
    }).catch(function (err) {
      if (err && err.status === 401) {
        pending = payload;
        toast('جلستك انتهت — دخّل مرة ثانية ونكمل الإرسال');
        if (typeof window.openLogin === 'function') window.openLogin();
        return;
      }
      if (err && (err.offline || err.message === 'Failed to fetch')) {
        toast('النت ما وصلنا للخادم — الطلب ما انرسل، جرّب بعد شوي');
        return;
      }
      toast(err && err.message ? err.message : 'ما قدرنا نرسل الطلب، جرّب من جديد');
    });
  }

  window.submitServiceOrder = function (id) {
    if (sending) { toast('لحظة، الطلب قاعد ينرسل…'); return; }

    var payload = collect(id);
    if (!payload) return;

    /* وضع تجريبي: بلا خادم نرجع للسلوك المحلي القديم كما هو. */
    if (!online()) {
      if (typeof legacySubmit === 'function') return legacySubmit.call(this, id);
      return;
    }

    resolveProvider(id).then(function (prov) {
      if (!prov) {
        toast('هذا المزود ما هو مربوط بالنظام بعد — جرّب مقدّم خدمة ثاني');
        return;
      }
      payload.providerId = Number(prov.id);
      payload.providerName = prov.title || payload.providerName;
      payload.price = Number(prov.price || 0);
      payload.depositAmount = Number(prov.deposit_amount || 0);
      if (!token()) { askLogin(payload); return; }
      send(payload);
    });
  };

  /* بعد أي دخول ناجح نكمّل الطلب المعلّق إن وُجد. */
  var baseAuth = window.eyhAuth;
  if (typeof baseAuth === 'function') {
    window.eyhAuth = function (mode) {
      var before = token();
      var out = baseAuth.apply(this, arguments);
      var tries = 0;
      var iv = setInterval(function () {
        tries += 1;
        if (token() && token() !== before) {
          clearInterval(iv);
          resumePending();
        } else if (tries > 240) {
          clearInterval(iv);
        }
      }, 250);
      return out;
    };
  }

  /* أنماط صغيرة خاصة بشاشة التأكيد — مستقلة عن أي طبقة أنماط ثانية. */
  (function injectStyle() {
    if (document.getElementById('eyh-reqw-2026-12-01')) return;
    var st = document.createElement('style');
    st.id = 'eyh-reqw-2026-12-01';
    st.textContent = [
      '#modalBody .eyh-rows{display:grid;gap:0;margin-top:6px}',
      '#modalBody .eyh-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid rgba(120,90,90,.12);font-size:12.5px}',
      '#modalBody .eyh-row:last-child{border-bottom:0}',
      '#modalBody .eyh-row .eyh-note{color:var(--muted,#8a7a7a);font-size:11.5px;flex:0 0 auto}',
      '#modalBody .eyh-row > span:last-child{text-align:left;direction:rtl}',
      '.eyh-done-ico{width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto;color:#fff;font-size:23px;font-weight:700;background:linear-gradient(135deg,#2f8f5b,#44b47a);box-shadow:0 8px 20px rgba(47,143,91,.28)}',
      '#svcSlot{width:100%}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  })();

  window.eyhReqGoRequests = function () {
    closeSheet();
    if (typeof window.eyhRequestsRefresh === 'function') {
      try { window.eyhRequestsRefresh(); } catch (e) { /* تجاهل */ }
    }
    go('bookings');
  };
})();

/**
 * quotes.js — «اطلب عرض سعر»
 *
 * العميل: يطلب من أي عدد من الصالات (بلا حد) لتاريخ/فترة واحدة، يقارن العروض،
 * ويحوّل عرضاً إلى حجز. صاحب الصالة: يرد بسعر أو يعتذر — ويشوف عروض صالاته فقط.
 */
(function () {
  'use strict';
  var M = window.MTK;
  if (!M) return;

  var hallCache = null;
  function loadHalls() {
    if (hallCache) return Promise.resolve(hallCache);
    return M.call('/api/halls?limit=300').then(function (d) {
      hallCache = (d.halls || []).map(function (h) {
        return { id: h.id, name: h.name, area: h.area, city: h.city, price: h.price_from };
      });
      return hallCache;
    }).catch(function () { return []; });
  }

  /* ─────────────────────── نموذج الطلب ─────────────────────── */

  function openQuoteRequest(hallId, hallName) {
    if (!M.signedIn()) { M.login(); return; }
    if (!hallId && !hallName) {
      // فتح من صف الأدوات: نختار الصالات من القائمة.
    }
    M.sheet('اطلب عرض سعر', '<p class="muted" style="font-size:11.5px;margin-top:0">اختر الصالات اللي تبي منها سعراً لهذا التاريخ. صاحب كل صالة يرد بسعر أو يعتذر، والعروض تنتهي بعد 48 ساعة.</p>' +
      M.field('ابحث عن صالة', M.input('mtkQSearch', 'placeholder="اسم الصالة أو المنطقة" oninput="window.mtkQuoteSearch()"')) +
      '<div id="mtkQHalls" style="max-height:190px;overflow:auto;border:1px solid var(--line);border-radius:14px;padding:6px;margin:6px 0 12px;background:#fff">جاري التحميل…</div>' +
      '<div class="form-grid">' +
      M.field('تاريخ المناسبة', M.input('mtkQDate', 'type="date" min="' + M.todayISO() + '" value="' + M.plusDays(14) + '"')) +
      M.field('الفترة', M.select('mtkQSlot', [['full', 'يوم كامل'], ['morning', 'صباحي'], ['evening', 'مسائي']], 'full')) +
      M.field('عدد الحضور', M.input('mtkQGuests', 'type="number" inputmode="numeric" placeholder="مثلاً 300"')) +
      M.field('ميزانيتك (اختياري)', M.input('mtkQBudget', 'type="number" inputmode="numeric" placeholder="بالريال"')) +
      '</div>' +
      M.field('ملاحظات للصالة (اختياري)', '<textarea id="mtkQNote" rows="2" placeholder="مثلاً: عرس، نبغي كوشة وخدمات ضيافة"></textarea>') +
      '<div id="mtkQCount" class="muted" style="font-size:11px;margin:8px 0">اختر صالة واحدة على الأقل</div>' +
      '<button class="primary full" id="mtkQSend" onclick="window.mtkSendQuote()">إرسال الطلب للصالات</button>');

    window.mtkQuoteSearch = function () {
      var q = (M.val('mtkQSearch') || '').toLowerCase();
      paintHallList(q);
    };

    loadHalls().then(function (list) {
      if (!list.length) {
        document.getElementById('mtkQHalls').innerHTML = '<p class="muted" style="font-size:11.5px;padding:8px">ما قدرنا نجيب قائمة الصالات. جرّب بعد شوي.</p>';
        return;
      }
      // الصالة المفتوحة تكون مختارة تلقائياً.
      var pre = {};
      if (hallId) pre[hallId] = true;
      paintHallList('', pre);
    });

    function paintHallList(q, pre) {
      var host = document.getElementById('mtkQHalls');
      if (!host) return;
      var chosen = {};
      Array.prototype.forEach.call(host.querySelectorAll('input:checked'), function (b) { chosen[b.value] = true; });
      if (pre) for (var k in pre) chosen[k] = true;
      var list = (hallCache || []).filter(function (h) {
        if (!q) return true;
        return (String(h.name) + ' ' + String(h.area || '') + ' ' + String(h.city || '')).toLowerCase().indexOf(q) !== -1;
      });
      if (!list.length) { host.innerHTML = '<p class="muted" style="font-size:11.5px;padding:8px">ما فيه صالة بهذا الاسم.</p>'; return; }
      host.innerHTML = list.slice(0, 60).map(function (h) {
        return '<label style="display:flex;align-items:center;gap:8px;padding:7px 6px;border-bottom:1px solid #f3e6e1;font-size:12px">' +
          '<input type="checkbox" class="mtkQHall" value="' + h.id + '"' + (chosen[h.id] ? ' checked' : '') + ' onchange="window.mtkQuoteCount()" style="width:17px;height:17px;accent-color:#c85d70">' +
          '<span style="flex:1"><b style="font-weight:700">' + M.esc(h.name) + '</b><br><span class="muted" style="font-size:10.5px">' + M.esc((h.area || '') + ' · ' + (h.city || '')) + '</span></span>' +
          '<span class="muted" style="font-size:10.5px">من ' + M.money(h.price) + '</span>' +
          '</label>';
      }).join('');
      window.mtkQuoteCount();
    }

    window.mtkQuoteCount = function () {
      var n = document.querySelectorAll('.mtkQHall:checked').length;
      var el = document.getElementById('mtkQCount');
      if (el) el.textContent = n ? ('اخترت ' + n + ' صالة — كلهم بيوصلهم الطلب') : 'اختر صالة واحدة على الأقل';
    };

    window.mtkSendQuote = function () {
      var ids = Array.prototype.map.call(document.querySelectorAll('.mtkQHall:checked'), function (b) { return Number(b.value); });
      var btn = document.getElementById('mtkQSend');
      if (!ids.length) { M.toast('اختر صالة واحدة على الأقل'); return; }
      var body = {
        hall_ids: ids,
        date: M.val('mtkQDate'),
        slot: M.val('mtkQSlot') || 'full',
        guests: M.intVal('mtkQGuests'),
        budget: M.intVal('mtkQBudget'),
        note: M.val('mtkQNote'),
      };
      if (!body.date) { M.toast('اختر تاريخ المناسبة'); return; }
      M.busy(btn, true, 'جاري الإرسال…');
      M.call('/api/quotes/requests', { method: 'POST', body: body }).then(function (d) {
        M.closeSheet();
        M.toast('وصل طلبك لـ ' + (d.request ? d.request.halls_count : ids.length) + ' صالة — الرد بعد 48 ساعة كحد أقصى');
        renderMyQuotes(true);
        M.go('quotes');
      }).catch(function (e) { M.busy(btn, false); M.toast(e.message); });
    };
  }

  /* ─────────────────────── شاشة عروض العميل ─────────────────────── */

  var STATUS_AR = {
    pending: 'بانتظار الرد', offered: 'عرض سعر', declined: 'اعتذرت', converted: 'محوّل إلى حجز', expired: 'انتهى',
  };
  var REQ_AR = { open: 'مفتوح', booked: 'تم الحجز', closed: 'مغلق', expired: 'انتهى الوقت' };

  function quoteCard(r) {
    var offers = (r.quotes || []).filter(function (q) { return q.status === 'offered' || q.status === 'converted'; });
    var pending = (r.quotes || []).filter(function (q) { return q.status === 'pending'; }).length;
    return '<div class="booking-row" style="flex-direction:column;align-items:stretch">' +
      '<div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">' +
      '<div><b style="font-size:13px">' + M.esc(r.occasion) + ' · ' + M.esc(M.dateAr(r.date)) + '</b>' +
      '<div class="muted" style="font-size:11px;margin-top:3px">' + M.esc(M.slotAr(r.slot)) + (r.guests ? ' · ' + r.guests + ' ضيف' : '') + (r.budget ? ' · ميزانية ' + M.money(r.budget) : '') + '</div></div>' +
      '<span class="pill">' + M.esc(REQ_AR[r.status] || r.status) + '</span></div>' +
      '<div class="muted" style="font-size:10.5px;margin-top:6px">' + (r.status === 'open' ? 'باقي ' + r.hours_left + ' ساعة' : '') + ' · ' + (r.quotes || []).length + ' صالة</div>' +
      ((r.quotes || []).length ? '<div style="margin-top:9px;display:flex;flex-direction:column;gap:7px">' + (r.quotes || []).map(function (q) {
        return '<div style="border:1px solid ' + (q.status === 'offered' ? '#cfe6d8' : '#f0e2dd') + ';background:' + (q.status === 'offered' ? '#f4faf6' : '#fff') + ';border-radius:12px;padding:9px">' +
          '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center">' +
          '<b style="font-size:12px">' + M.esc(q.hall_name) + '</b>' +
          (q.price !== null && q.price !== undefined
            ? '<b style="color:var(--green);font-size:13px">' + M.money(q.price) + ' ريال</b>'
            : '<span class="muted" style="font-size:11px">' + M.esc(STATUS_AR[q.status] || q.status) + '</span>') +
          '</div>' +
          (q.message ? '<div class="muted" style="font-size:11px;margin-top:5px">' + M.esc(q.message) + '</div>' : '') +
          (q.status === 'offered'
            ? '<button class="primary" style="margin-top:8px;width:100%;font-size:12px" onclick="window.mtkConvert(' + q.id + ')">حوّل هذا العرض إلى حجز</button>'
            : (q.status === 'converted' ? '<div style="margin-top:6px;font-size:11px;color:var(--green)">✓ تحوّل إلى حجز رقم ' + q.booking_id + '</div>' : '')) +
          '</div>';
      }).join('') + '</div>' : '') +
      (pending ? '<div class="muted" style="font-size:10.5px;margin-top:7px">' + pending + ' صالة ما ردّت بعد</div>' : '') +
      '</div>';
  }

  function renderMyQuotes(silent) {
    var body = document.getElementById('quotesBody');
    if (!body) return;
    if (!M.signedIn()) {
      body.innerHTML = '<div class="empty">سجّل دخولك عشان تطلب عرض سعر وتقارن العروض.</div>' +
        '<button class="primary full" style="margin-top:10px" onclick="window.openLogin()">تسجيل الدخول</button>';
      return;
    }
    if (!silent) body.innerHTML = '<div class="empty">جاري التحميل…</div>';
    M.call('/api/quotes/mine').then(function (d) {
      var list = d.requests || [];
      body.innerHTML = '<button class="primary full" style="margin-bottom:12px" onclick="window.mtkNewQuote()">＋ اطلب عرض سعر جديد</button>' +
        (list.length ? list.map(quoteCard).join('') : '<div class="empty">ما طلبت عرض سعر بعد.<br>اطلب من كذا صالة مرة واحدة، وقارن الأسعار في مكان واحد.</div>');
    }).catch(function (e) {
      body.innerHTML = '<div class="empty">' + M.esc(e.message) + '</div>';
    });
  }

  window.mtkNewQuote = function () { openQuoteRequest(null, null); };

  window.mtkConvert = function (quoteId) {
    if (!window.confirm('تحوّل هذا العرض إلى حجز؟ بيتسجل حجز بتاريخ المناسبة، وباقي تثبيت الموعد يعتمد على العربون.')) return;
    M.call('/api/quotes/' + quoteId + '/convert', { method: 'POST' }).then(function (d) {
      M.toast(d.message || 'تم التحويل إلى حجز');
      renderMyQuotes();
    }).catch(function (e) { M.toast(e.message); });
  };

  /* ─────────────────────── لوحة صاحب الصالة ─────────────────────── */

  function offerModal(q) {
    M.sheet('عرض سعر — ' + q.hall_name,
      '<p class="muted" style="font-size:11.5px;margin-top:0">' + M.esc(q.occasion) + ' · ' + M.esc(M.dateAr(q.date)) + ' · ' + M.esc(M.slotAr(q.slot)) +
      (q.guests ? ' · ' + q.guests + ' ضيف' : '') + (q.budget ? ' · ميزانية العميل ' + M.money(q.budget) : '') + '</p>' +
      (q.note ? '<div class="section-card" style="margin:0 0 10px;font-size:11.5px">' + M.esc(q.note) + '</div>' : '') +
      M.field('سعرك (بالريال)', M.input('mtkOfferPrice', 'type="number" inputmode="numeric" placeholder="مثلاً 350000"')) +
      M.field('رسالة للعميل (اختياري)', '<textarea id="mtkOfferMsg" rows="2" placeholder="مثلاً: السعر يشمل الكوشة والضيافة"></textarea>') +
      '<button class="primary full" id="mtkOfferSend" onclick="window.mtkSendOffer(' + q.id + ')">أرسل العرض</button>' +
      '<button class="mini-btn" style="width:100%;margin-top:8px;padding:10px" onclick="window.mtkDeclineQuote(' + q.id + ')">أعتذر عن الطلب</button>');

    window.mtkSendOffer = function (id) {
      var price = M.intVal('mtkOfferPrice');
      var btn = document.getElementById('mtkOfferSend');
      if (!price) { M.toast('اكتب السعر أول'); return; }
      M.busy(btn, true, 'جاري الإرسال…');
      M.call('/api/quotes/' + id + '/offer', { method: 'POST', body: { price: price, message: M.val('mtkOfferMsg') } })
        .then(function () { M.closeSheet(); M.toast('تم إرسال عرضك'); renderOwnerQuotes(); })
        .catch(function (e) { M.busy(btn, false); M.toast(e.message); });
    };
    window.mtkDeclineQuote = function (id) {
      M.call('/api/quotes/' + id + '/decline', { method: 'POST', body: {} })
        .then(function () { M.closeSheet(); M.toast('تم الاعتذار'); renderOwnerQuotes(); })
        .catch(function (e) { M.toast(e.message); });
    };
  }

  function renderOwnerQuotes() {
    if (!document.getElementById('owner')) return;
    var html = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
      '<h3 style="margin:0;font-size:15px">عروض أسعار بانتظارك</h3><span class="pill">48 ساعة</span></div>' +
      '<div id="mtkOwnerQuotesList"><div class="muted" style="font-size:11.5px">جاري التحميل…</div></div>';
    var card = M.ownerCard('mtkOwnerQuotes', html);
    if (!card) return;
    M.call('/api/owner/quotes?status=open').then(function (d) {
      var host = document.getElementById('mtkOwnerQuotesList');
      if (!host) return;
      var list = (d.quotes || []).filter(function (q) { return q.status === 'pending' || q.status === 'offered'; });
      if (!list.length) {
        host.innerHTML = '<div class="muted" style="font-size:11.5px">ما فيه طلبات عروض جديدة الحين.</div>';
        return;
      }
      host.innerHTML = list.map(function (q) {
        return '<div style="border:1px solid var(--line);border-radius:12px;padding:10px;margin-bottom:8px">' +
          '<div style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:12.5px">' + M.esc(q.occasion) + ' · ' + M.esc(M.dateArShort(q.date)) + '</b>' +
          '<span class="muted" style="font-size:10.5px">باقي ' + q.hours_left + ' ساعة</span></div>' +
          '<div class="muted" style="font-size:11px;margin-top:3px">' + M.esc(M.slotAr(q.slot)) + (q.guests ? ' · ' + q.guests + ' ضيف' : '') + ' · ' + M.esc(q.customer_name) + '</div>' +
          (q.status === 'offered' ? '<div style="font-size:11.5px;color:var(--green);margin-top:5px">عرضك: ' + M.money(q.price) + ' ريال (بانتظار رد العميل)</div>' : '') +
          (q.status === 'pending' ? '<button class="primary" style="margin-top:8px;width:100%;font-size:12px" onclick="window.mtkOfferModal(' + q.id + ')">رد بسعر</button>' : '') +
          '</div>';
      }).join('');
      window.__mtkOwnerQuotes = list;
    }).catch(function () { /* بلا إزعاج لو الخادم ما رد */ });
  }

  window.mtkOfferModal = function (id) {
    var list = window.__mtkOwnerQuotes || [];
    var q = null;
    for (var i = 0; i < list.length; i += 1) if (Number(list[i].id) === Number(id)) q = list[i];
    if (q) offerModal(q);
  };

  /* ─────────────────────── التركيب ─────────────────────── */

  M.addTool({ id: 'quotes', label: 'اطلب عرض سعر', icon: '💬', action: 'window.mtkNewQuote()' });

  M.wrapDetail(function (hall) {
    var box = document.getElementById('detailContent');
    if (!hall || !box || box.querySelector('#mtkDetailActions')) return;
    var row = document.createElement('div');
    row.id = 'mtkDetailActions';
    row.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px';
    row.innerHTML = '<button class="pill" style="padding:12px 8px;background:#fff;border:1px solid var(--line);border-radius:14px;font-weight:700;color:var(--peach-deep)" onclick="window.mtkQuoteFromDetail()">اطلب عرض سعر</button>' +
      '<button class="pill" style="padding:12px 8px;background:#fff;border:1px solid var(--line);border-radius:14px;font-weight:700;color:var(--peach-deep)" onclick="window.mtkVisitFromDetail()">طلب معاينة</button>';
    var anchor = box.querySelector('.sticky-book');
    if (anchor) box.insertBefore(row, anchor);
    else box.appendChild(row);
    window.mtkQuoteFromDetail = function () { openQuoteRequest(hall.id, hall.name); };
  });

  document.addEventListener('DOMContentLoaded', function () {
    M.installGoHook();
    M.screen('quotes', 'عروض الأسعار', 'اطلب من كذا صالة مرة واحدة، وقارن العروض، وحوّل اللي يعجبك إلى حجز');
    M.onGo('quotes', function () { renderMyQuotes(); });
    M.watchHome();
    M.paintHomeTools();
    // لوحة الصالة: كرت العروض يتحدث كل ما انفتحت اللوحة أو تغيّر تبويبها.
    if (document.getElementById('owner')) {
      M.watchOwner(function () { renderOwnerQuotes(); });
      var iv = setInterval(function () {
        var owner = document.getElementById('owner');
        if (!owner) { clearInterval(iv); return; }
        if (owner.classList.contains('active') && !document.getElementById('mtkOwnerQuotes') && M.signedIn() && (M.role() === 'owner' || M.role() === 'admin')) {
          renderOwnerQuotes();
        }
      }, 1500);
    }
  });

  window.MTKQuotes = { renderMine: renderMyQuotes, open: openQuoteRequest, renderOwner: renderOwnerQuotes };
})();

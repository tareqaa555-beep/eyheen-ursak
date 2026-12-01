/**
 * visits.js — «طلب معاينة»
 *
 * العميل يطلب زيارة الصالة قبل الحجز، وصاحب الصالة يقبل أو يقترح وقتاً ثانياً
 * أو يعتذر. التذكير قبل الزيارة يوصل من وظيفة الخادم اليومية.
 */
(function () {
  'use strict';
  var M = window.MTK;
  if (!M) return;

  var TIMES = [['صباحاً (٩–١١)', 'صباحاً'], ['بعد العصر (٣–٦)', 'بعد العصر'], ['مساءً (٧–٩)', 'مساءً']];

  function openVisitRequest(hallId, hallName) {
    if (!M.signedIn()) { M.login(); return; }
    if (!hallId) { M.toast('افتح الصالة أول ثم اطلب المعاينة'); return; }
    M.sheet('طلب معاينة — ' + (hallName || 'الصالة'),
      '<p class="muted" style="font-size:11.5px;margin-top:0">تشوف المكان بعينك قبل ما تحجز. الصالة ترد بالقبول أو تقترح وقتاً ثانياً.</p>' +
      '<div class="form-grid">' +
      M.field('يوم المعاينة', M.input('mtkVDate', 'type="date" min="' + M.todayISO() + '" value="' + M.plusDays(3) + '"')) +
      M.field('الوقت المناسب', M.select('mtkVTime', TIMES, 'بعد العصر')) +
      '</div>' +
      M.field('ملاحظات (اختياري)', '<textarea id="mtkVNote" rows="2" placeholder="مثلاً: نبغي نشوف الكوشة والصالة النسائية"></textarea>') +
      '<button class="primary full" id="mtkVSend" onclick="window.mtkSendVisit(' + Number(hallId) + ')">أرسل طلب المعاينة</button>');

    window.mtkSendVisit = function (id) {
      var btn = document.getElementById('mtkVSend');
      var body = { hall_id: id, date: M.val('mtkVDate'), time_text: M.val('mtkVTime'), note: M.val('mtkVNote') };
      if (!body.date) { M.toast('اختر يوم المعاينة'); return; }
      M.busy(btn, true, 'جاري الإرسال…');
      M.call('/api/visits', { method: 'POST', body: body }).then(function () {
        M.closeSheet();
        M.toast('وصل طلب المعاينة للصالة');
        renderMyVisits();
        M.go('visits');
      }).catch(function (e) { M.busy(btn, false); M.toast(e.message); });
    };
  }

  var STATUS = {
    requested: ['بانتظار الرد', '#8a6a3a'],
    accepted: ['مؤكدة', '#267452'],
    rescheduled: ['اقترحوا وقتاً ثانياً', '#b98535'],
    declined: ['غير متاحة', '#963c58'],
    done: ['تمت الزيارة', '#267452'],
    cancelled: ['ملغاة', '#806b70'],
  };

  function visitRow(v) {
    var st = STATUS[v.status] || [v.status, '#806b70'];
    return '<div class="booking-row" style="flex-direction:column;align-items:stretch">' +
      '<div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">' +
      '<div><b style="font-size:12.5px">' + M.esc(v.hall_name) + '</b>' +
      '<div class="muted" style="font-size:11px;margin-top:3px">' + M.esc(M.dateAr(v.date)) + (v.time_text ? ' · ' + M.esc(v.time_text) : '') + '</div></div>' +
      '<span class="pill" style="color:' + st[1] + ';border-color:' + st[1] + '33">' + M.esc(st[0]) + '</span></div>' +
      (v.status === 'rescheduled' && v.proposed_date
        ? '<div style="margin-top:8px;font-size:11.5px;background:#fff8ec;border:1px solid #f0e0c2;border-radius:12px;padding:9px">' +
          'الصالة تقترح: <b>' + M.esc(M.dateAr(v.proposed_date)) + '</b>' + (v.proposed_time ? ' · ' + M.esc(v.proposed_time) : '') +
          (v.owner_reply ? '<div class="muted" style="margin-top:4px">' + M.esc(v.owner_reply) + '</div>' : '') +
          '<button class="primary" style="margin-top:8px;width:100%;font-size:12px" onclick="window.mtkConfirmVisit(' + v.id + ')">أوافق على هذا الوقت</button>' +
          '</div>'
        : '') +
      (v.owner_reply && v.status !== 'rescheduled' ? '<div class="muted" style="font-size:11px;margin-top:6px">' + M.esc(v.owner_reply) + '</div>' : '') +
      '</div>';
  }

  function renderMyVisits() {
    var body = document.getElementById('visitsBody');
    if (!body) return;
    if (!M.signedIn()) {
      body.innerHTML = '<div class="empty">سجّل دخولك عشان تطلب معاينة صالة.</div>' +
        '<button class="primary full" style="margin-top:10px" onclick="window.openLogin()">تسجيل الدخول</button>';
      return;
    }
    body.innerHTML = '<div class="empty">جاري التحميل…</div>';
    M.call('/api/visits/mine').then(function (d) {
      var list = d.visits || [];
      body.innerHTML = list.length
        ? list.map(visitRow).join('')
        : '<div class="empty">ما عندك طلبات معاينة.<br>افتح أي صالة من الاستكشاف واضغط «طلب معاينة».</div>';
    }).catch(function (e) { body.innerHTML = '<div class="empty">' + M.esc(e.message) + '</div>'; });
  }

  window.mtkConfirmVisit = function (id) {
    M.call('/api/visits/' + id, { method: 'PATCH', body: { action: 'confirm' } })
      .then(function () { M.toast('تم تثبيت الموعد'); renderMyVisits(); })
      .catch(function (e) { M.toast(e.message); });
  };

  /* ─────────────────────── لوحة صاحب الصالة ─────────────────────── */

  function actionModal(v) {
    M.sheet('معاينة — ' + v.hall_name,
      '<p class="muted" style="font-size:11.5px;margin-top:0">' + M.esc(v.customer_name || 'عميل') +
      (v.customer_phone ? ' · ' + M.esc(v.customer_phone) : '') + '<br>' +
      M.esc(M.dateAr(v.date)) + (v.time_text ? ' · ' + M.esc(v.time_text) : '') + '</p>' +
      (v.note ? '<div class="section-card" style="margin:0 0 10px;font-size:11.5px">' + M.esc(v.note) + '</div>' : '') +
      '<button class="primary full" onclick="window.mtkVisitAct(' + v.id + ',\'accept\')">أقبل الموعد</button>' +
      '<div class="form-grid" style="margin-top:10px">' +
      M.field('أو اقترح يوماً ثانياً', M.input('mtkVAlt', 'type="date" min="' + M.todayISO() + '"')) +
      M.field('الوقت', M.select('mtkVAltTime', TIMES, 'بعد العصر')) +
      '</div>' +
      '<button class="mini-btn" style="width:100%;padding:10px" onclick="window.mtkVisitAct(' + v.id + ',\'reschedule\')">أرسل الوقت البديل</button>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px">' +
      '<button class="mini-btn" style="padding:10px" onclick="window.mtkVisitAct(' + v.id + ',\'done\')">تمت الزيارة</button>' +
      '<button class="mini-btn" style="padding:10px;background:#fbe9ec" onclick="window.mtkVisitAct(' + v.id + ',\'decline\')">أعتذر</button>' +
      '</div>');

    window.mtkVisitAct = function (id, action) {
      var body = { action: action };
      if (action === 'reschedule') {
        body.proposed_date = M.val('mtkVAlt');
        body.proposed_time = M.val('mtkVAltTime');
        if (!body.proposed_date) { M.toast('اختر اليوم البديل'); return; }
      }
      M.call('/api/visits/' + id, { method: 'PATCH', body: body })
        .then(function () { M.closeSheet(); M.toast('تم'); renderOwnerVisits(); })
        .catch(function (e) { M.toast(e.message); });
    };
  }

  function renderOwnerVisits() {
    if (!document.getElementById('owner')) return;
    var html = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
      '<h3 style="margin:0;font-size:15px">معاينات قادمة</h3><span class="pill">قبول · وقت ثاني · اعتذار</span></div>' +
      '<div id="mtkOwnerVisitsList"><div class="muted" style="font-size:11.5px">جاري التحميل…</div></div>';
    if (!M.ownerCard('mtkOwnerVisits', html)) return;
    M.call('/api/owner/visits?from=' + M.todayISO() + '&to=' + M.plusDays(30)).then(function (d) {
      var host = document.getElementById('mtkOwnerVisitsList');
      if (!host) return;
      var list = (d.visits || []).filter(function (v) { return v.status === 'requested' || v.status === 'accepted' || v.status === 'rescheduled'; });
      window.__mtkOwnerVisits = list;
      if (!list.length) { host.innerHTML = '<div class="muted" style="font-size:11.5px">ما فيه معاينات مطلوبة خلال 30 يوم.</div>'; return; }
      host.innerHTML = list.slice(0, 8).map(function (v) {
        return '<div style="border:1px solid var(--line);border-radius:12px;padding:10px;margin-bottom:8px">' +
          '<div style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:12.5px">' + M.esc(M.dateArShort(v.date)) + (v.time_text ? ' · ' + M.esc(v.time_text) : '') + '</b>' +
          '<span class="muted" style="font-size:10.5px">' + M.esc((STATUS[v.status] || [v.status])[0]) + '</span></div>' +
          '<div class="muted" style="font-size:11px;margin-top:3px">' + M.esc(v.customer_name || 'عميل') + ' · ' + M.esc(v.hall_name) + '</div>' +
          '<button class="primary" style="margin-top:8px;width:100%;font-size:12px" onclick="window.mtkVisitModal(' + v.id + ')">' +
          (v.status === 'requested' ? 'رد على الطلب' : 'تعديل الموعد') + '</button></div>';
      }).join('');
      window.mtkVisitModal = function (id) {
        for (var i = 0; i < list.length; i += 1) if (Number(list[i].id) === Number(id)) actionModal(list[i]);
      };
    }).catch(function () { /* تجاهل */ });
  }

  M.addTool({ id: 'visits', label: 'طلب معاينة', icon: '🔑', action: 'window.mtkVisitPickHall()' });

  window.mtkVisitPickHall = function () {
    M.toast('افتح الصالة من الاستكشاف واضغط «طلب معاينة»');
    M.go('explore');
  };

  M.wrapDetail(function (hall) {
    if (!hall) return;
    window.mtkVisitFromDetail = function () { openVisitRequest(hall.id, hall.name); };
  });

  document.addEventListener('DOMContentLoaded', function () {
    M.screen('visits', 'معايناتي', 'طلبات معاينة الصالات وحالتها');
    M.onGo('visits', function () { renderMyVisits(); });
    M.onGo('owner', function () { renderOwnerVisits(); });
    if (document.getElementById('owner')) {
      M.watchOwner(function () { renderOwnerVisits(); });
    }
  });

  window.MTKVisits = { renderMine: renderMyVisits, renderOwner: renderOwnerVisits, open: openVisitRequest };
})();

/**
 * guests.js — «دعوة الضيوف»
 *
 * تلصق الأرقام، ولكل ضيف رابط دعوة خاص (/r/<token>) يفتح هو فقط:
 * يؤكد أو يعتذر ويحدد عدد الأشخاص. اللوحة تعرض مؤكد/معتذر/لم يرد وعدد الحضور المؤكد.
 * زر واتساب لكل ضيف برسالة جاهزة — ما نرسل آلياً من رقم أحد.
 */
(function () {
  'use strict';
  var M = window.MTK;
  if (!M) return;

  var data = null;
  var WA = {
    pending: ['background:#fff5e8;color:#8a5a16', 'لم يرد'],
    confirmed: ['background:#eef7f1;color:#225f45', 'مؤكد'],
    declined: ['background:#fdeeee;color:#b23b3b', 'اعتذر'],
  };

  function paint(body) {
    if (!M.signedIn()) {
      body.innerHTML = '<div class="empty">سجّل دخولك عشان تضيف ضيوف مناسبتك وترسل لهم دعواتهم.</div>' +
        '<button class="primary full" style="margin-top:10px" onclick="window.openLogin()">تسجيل الدخول</button>';
      return;
    }
    var c = (data && data.counts) || { total: 0, confirmed: 0, declined: 0, pending: 0, confirmed_headcount: 0 };
    var list = (data && data.guests) || [];

    body.innerHTML =
      '<div class="section-card" style="margin-bottom:12px">' +
      '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;text-align:center">' +
      '<div><div class="muted" style="font-size:10px">الكل</div><b style="font-size:16px">' + c.total + '</b></div>' +
      '<div><div class="muted" style="font-size:10px">مؤكد</div><b style="font-size:16px;color:#225f45">' + c.confirmed + '</b></div>' +
      '<div><div class="muted" style="font-size:10px">اعتذر</div><b style="font-size:16px;color:#b23b3b">' + c.declined + '</b></div>' +
      '<div><div class="muted" style="font-size:10px">لم يرد</div><b style="font-size:16px;color:#a06a12">' + c.pending + '</b></div>' +
      '</div>' +
      '<div style="margin-top:10px;background:#eef7f1;border:1px solid #cfe6d8;border-radius:14px;padding:10px;text-align:center">' +
      '<b style="font-size:19px;color:#225f45">' + c.confirmed_headcount + '</b>' +
      '<div class="muted" style="font-size:10.5px">حضور مؤكد (مع المرافقين)</div></div>' +
      '<button class="primary full" style="margin-top:10px" onclick="window.mtkGuestAdd()">＋ أضف ضيوف بلصق الأرقام</button>' +
      '</div>' +
      (list.length ? '<div class="section-card"><b style="font-size:13px">ضيوفك</b>' +
        '<div class="muted" style="font-size:10.5px;margin:4px 0 10px">كل ضيف عنده رابطه الخاص — ما يشوف غيره ولا يشوف ردود الباقين.</div>' +
        list.map(function (g) {
          var st = WA[g.status] || WA.pending;
          return '<div style="border:1px solid var(--line);border-radius:14px;padding:10px;margin-bottom:8px">' +
            '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center">' +
            '<div style="flex:1"><b style="font-size:12.5px">' + M.esc(g.name) + '</b>' +
            '<div class="muted" style="font-size:10.5px">' + M.esc(g.phone) + (g.status === 'confirmed' && g.headcount ? ' · ' + g.headcount + ' أشخاص' : '') + '</div></div>' +
            '<span class="pill" style="font-size:10px;' + st[0] + '">' + st[1] + '</span></div>' +
            '<div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap">' +
            (g.wa_link ? '<a class="mini-btn" style="flex:1;padding:8px;font-size:11px;text-align:center;text-decoration:none" href="' + M.esc(g.wa_link) + '" target="_blank" rel="noopener">واتساب</a>' : '') +
            '<button class="mini-btn" style="flex:1;padding:8px;font-size:11px" onclick="window.mtkGuestCopy(' + g.id + ')">انسخ رابطه</button>' +
            '<button class="mini-btn" style="flex:0 0 auto;padding:8px 10px;font-size:11px" onclick="window.mtkGuestMark(' + g.id + ',\'confirmed\')">حضر</button>' +
            '<button class="mini-btn" style="flex:0 0 auto;padding:8px 10px;font-size:11px" onclick="window.mtkGuestMark(' + g.id + ',\'declined\')">اعتذر</button>' +
            '<button class="mini-btn" style="flex:0 0 auto;padding:8px 10px;font-size:11px" onclick="window.mtkGuestDel(' + g.id + ')">حذف</button>' +
            '</div></div>';
        }).join('') + '</div>'
        : '<div class="empty">ما أضفت ضيوف بعد.<br>الصق أرقامهم مرة واحدة، وكل واحد يوصله رابطه الخاص على واتساب.</div>');
  }

  function render() {
    var body = document.getElementById('guestsBody');
    if (!body) return;
    if (!M.signedIn()) { paint(body); return; }
    body.innerHTML = '<div class="empty">جاري التحميل…</div>';
    M.call('/api/guests').then(function (d) {
      data = d;
      paint(body);
    }).catch(function (e) {
      body.innerHTML = '<div class="empty">' + M.esc(e.message) + '</div>';
    });
  }

  window.mtkGuestAdd = function () {
    M.sheet('أضف ضيوفك',
      '<p class="muted" style="font-size:11.5px;margin-top:0">كل سطر ضيف واحد: الاسم والرقم. مثال:<br>أحمد علي 777123456<br>777999888 سارة<br>ويمكن لصق أرقام فقط بدون أسماء.</p>' +
      '<textarea id="mtkGuestText" rows="6" placeholder="أحمد علي 777123456&#10;777999888 سارة" style="width:100%;border:1px solid var(--line);border-radius:14px;padding:11px;font-family:inherit;font-size:13px"></textarea>' +
      '<div id="mtkGuestCount" class="muted" style="font-size:11px;margin:8px 0">الحد ٣٠٠ ضيف في المرة</div>' +
      '<button class="primary full" id="mtkGuestSave" onclick="window.mtkGuestSave()">أضف وأجهّز الروابط</button>');
    window.mtkGuestSave = function () {
      var text = (document.getElementById('mtkGuestText') || {}).value || '';
      var btn = document.getElementById('mtkGuestSave');
      if (!text.trim()) { M.toast('الصق أرقام الضيوف'); return; }
      M.busy(btn, true, 'جاري الإضافة…');
      M.call('/api/guests', { method: 'POST', body: { text: text } }).then(function (d) {
        M.closeSheet();
        M.toast(d.message || 'انضافوا');
        render();
      }).catch(function (e) { M.busy(btn, false); M.toast(e.message); });
    };
  };

  function findGuest(id) {
    var list = (data && data.guests) || [];
    for (var i = 0; i < list.length; i += 1) if (Number(list[i].id) === Number(id)) return list[i];
    return null;
  }

  window.mtkGuestCopy = function (id) {
    var g = findGuest(id);
    if (!g) return;
    var text = g.rsvp_url;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { M.toast('اننسخ رابط ' + g.name); }, function () { M.toast(text); });
        return;
      }
    } catch (e) { /* البديل */ }
    var t = document.createElement('textarea');
    t.value = text; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); M.toast('اننسخ الرابط'); } catch (e) { M.toast(text.slice(0, 40)); }
    t.remove();
  };

  window.mtkGuestMark = function (id, status) {
    M.call('/api/guests/' + id, { method: 'PATCH', body: { status: status, headcount: status === 'confirmed' ? 1 : 0 } })
      .then(function () { M.toast('تم التسجيل'); render(); })
      .catch(function (e) { M.toast(e.message); });
  };

  window.mtkGuestDel = function (id) {
    if (!window.confirm('تحذف هذا الضيف من الدعوة؟')) return;
    M.call('/api/guests/' + id, { method: 'DELETE' })
      .then(function () { M.toast('انحذف'); render(); })
      .catch(function (e) { M.toast(e.message); });
  };

  window.MTKGuests = { render: render };

  M.addTool({ id: 'guests', label: 'دعوة الضيوف', icon: '💌', action: 'window.MTK.go(\'guests\')' });

  document.addEventListener('DOMContentLoaded', function () {
    M.screen('guests', 'دعوة الضيوف', 'لكل ضيف رابط خاص يؤكد منه حضوره — وتشوف مؤكد/معتذر/لم يرد في لوحة واحدة');
    M.onGo('guests', function () { render(); });
  });
})();

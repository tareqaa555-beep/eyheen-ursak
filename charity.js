/**
 * charity.js — «مناسبات الخير»
 *
 * العميل: يطلب مساعدة لمناسبته بموافقة زيارة ميدانية، ويتابع حالته.
 * الإدارة: طابور تحقق — تعيين محقّق، قبول/رفض بملاحظات، وقيد تبرّع يدوي في السجل.
 * الصالات والمزوّدون: يعرضون مساعدة بجزء أو كل المبلغ، والإدارة تقبل العرض.
 * النشر العام مجهول الهوية تماماً: مدينة ونوع مناسبة ونسبة تغطية — بلا اسم أو رقم أو صورة.
 */
(function () {
  'use strict';
  var M = window.MTK;
  if (!M) return;

  var tab = 'cases';
  var cases = [];
  var mine = [];
  var adminData = null;
  var STATUS_AR = {
    submitted: 'وصل الطلب', verifying: 'قيد التحقق', approved: 'منشور', rejected: 'مرفوض',
    covered: 'تمت التغطية', closed: 'مغلق',
  };
  var STATUS_STYLE = {
    submitted: 'background:#fff5e8;color:#8a5a16',
    verifying: 'background:#eef3fb;color:#2f5d9b',
    approved: 'background:#eef7f1;color:#225f45',
    rejected: 'background:#fdeeee;color:#b23b3b',
    covered: 'background:#eef7f1;color:#225f45',
    closed: 'background:#f4eeee;color:#8b7b77',
  };

  function pctBar(p) {
    return '<div style="height:9px;background:#f4e7e2;border-radius:999px;overflow:hidden;margin:8px 0 5px">' +
      '<i style="display:block;height:100%;width:' + Math.max(2, p) + '%;background:linear-gradient(90deg,#2f7d5b,#63b98c)"></i></div>';
  }

  function caseCard(c, canOffer) {
    return '<div style="border:1px solid var(--line);border-radius:16px;padding:12px;margin-bottom:10px;background:#fff">' +
      '<div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">' +
      '<div style="flex:1"><b style="font-size:13px">' + M.esc(c.title) + '</b>' +
      '<div class="muted" style="font-size:11px;margin-top:3px">' + M.esc(c.occasion) + ' · ' + M.esc(c.city) +
      (c.event_date ? ' · ' + M.esc(M.dateAr(c.event_date)) : '') + (c.guests ? ' · ' + c.guests + ' ضيف' : '') + '</div></div>' +
      '<span class="pill" style="font-size:10px">' + (c.covered ? 'اكتملت' : c.percent + '%') + '</span></div>' +
      pctBar(c.percent) +
      '<div class="muted" style="font-size:10.5px">تغطّى ' + c.percent + '%' + (c.covered ? ' — تمت التغطية بالكامل' : ' — باقي ' + c.remaining_percent + '%') +
      ' · ' + c.donors + ' متبرع · ' + c.halls_offered + ' عرض مساعدة</div>' +
      '<div style="display:flex;gap:6px;margin-top:10px">' +
      '<button class="primary" style="flex:1;font-size:11.5px;padding:9px" onclick="window.mtkChDonate(\'' + M.esc(c.ref) + '\')">تبرّع للحالة</button>' +
      (canOffer ? '<button class="mini-btn" style="flex:1;font-size:11.5px;padding:9px" onclick="window.mtkChOffer(\'' + M.esc(c.ref) + '\',\'' + M.esc(c.title) + '\')">اعرض مساعدة</button>' : '') +
      '</div></div>';
  }

  function paint(body) {
    var signedIn = M.signedIn();
    var role = M.role();
    var canOffer = signedIn && (role === 'owner' || role === 'provider' || role === 'admin');
    var tabs = '<div style="display:flex;gap:6px;margin-bottom:12px">' +
      [['cases', 'حالات الخير'], ['apply', 'طلب مساعدة'], ['mine', 'طلباتي']].map(function (t) {
        return '<button class="pill" style="flex:1;padding:9px;font-size:11.5px;' + (tab === t[0] ? 'background:#c85d70;color:#fff' : 'background:#fff;border:1px solid var(--line)') + '" onclick="window.mtkChTab(\'' + t[0] + '\')">' + t[1] + '</button>';
      }).join('') + '</div>';

    var html = tabs;

    if (tab === 'cases') {
      html += '<div class="section-card"><div class="muted" style="font-size:11px">حالات تحقّقت منها الإدارة، وتُنشر بلا اسم ولا رقم — تشوف فقط نسبة التغطية.</div></div>';
      html += cases.length
        ? cases.map(function (c) { return caseCard(c, canOffer); }).join('')
        : '<div class="empty">ما فيه حالات منشورة حالياً.<br>كل حالة تُنشر بعد زيارة تحقق وموافقة.</div>';
    } else if (tab === 'apply') {
      html += signedIn
        ? '<div class="section-card">' +
          '<b style="font-size:13px">طلب مساعدة لمناسبتك</b>' +
          '<div class="muted" style="font-size:11px;margin-top:5px">نتحقق بزيارة ميدانية قبل النشر. بياناتك (الاسم والرقم) تبقى للإدارة فقط، والنشر العام مجهول تماماً.</div>' +
          M.field('عنوان قصير للمناسبة', M.input('mtkChTitle', 'placeholder="مثلاً: عرس يتيم — صنعاء"')) +
          M.field('التفاصيل (للمحقّق)', '<textarea id="mtkChStory" rows="4" placeholder="احكِ لنا وضعك: نوع المناسبة، عدد الضيوف، وما تحتاجه بالضبط"></textarea>') +
          '<div class="form-grid">' +
          M.field('نوع المناسبة', M.select('mtkChOcc', [['عرس', 'عرس'], ['خطوبة', 'خطوبة'], ['تخرج', 'تخرج'], ['عيد ميلاد', 'عيد ميلاد'], ['مؤتمر', 'مؤتمر'], ['معرض', 'معرض']], 'عرس')) +
          M.field('المبلغ المطلوب (ريال)', M.input('mtkChTarget', 'type="number" inputmode="numeric" placeholder="مثلاً 500000"')) +
          M.field('المدينة', M.input('mtkChCity', 'placeholder="صنعاء" value="صنعاء"')) +
          M.field('المنطقة', M.input('mtkChArea', 'placeholder="اختياري"')) +
          M.field('تاريخ المناسبة', M.input('mtkChDate', 'type="date" min="' + M.todayISO() + '"')) +
          M.field('عدد الضيوف', M.input('mtkChGuests', 'type="number" inputmode="numeric" placeholder="اختياري"')) +
          '</div>' +
          '<label style="display:flex;gap:9px;align-items:flex-start;font-size:11.5px;font-weight:700;margin:12px 0;background:#fff8f4;border:1px dashed #f0dcd4;border-radius:14px;padding:11px">' +
          '<input type="checkbox" id="mtkChConsent" style="width:18px;height:18px;accent-color:#c85d70;margin-top:2px">' +
          '<span>أوافق على زيارة ميدانية للتحقق من الحالة، وعلى نشرها مجهولة الهوية (بلا اسمي أو رقمي أو صورتي).</span></label>' +
          '<button class="primary full" id="mtkChSend" onclick="window.mtkChApply()">أرسل الطلب للتحقق</button>' +
          '</div>'
        : '<div class="empty">سجّل دخولك عشان ترسل طلب مساعدة.</div><button class="primary full" onclick="window.openLogin()">تسجيل الدخول</button>';
    } else {
      if (!signedIn) {
        html += '<div class="empty">سجّل دخولك عشان تتابع طلباتك.</div>';
      } else if (!mine.length) {
        html += '<div class="empty">ما أرسلت طلب مساعدة بعد.</div>';
      } else {
        html += mine.map(function (c) {
          return '<div class="section-card" style="margin-bottom:9px">' +
            '<div style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:12.5px">' + M.esc(c.title) + '</b>' +
            '<span class="pill" style="font-size:10px;' + (STATUS_STYLE[c.status] || '') + '">' + M.esc(STATUS_AR[c.status] || c.status) + '</span></div>' +
            '<div class="muted" style="font-size:10.5px;margin-top:4px">رقم الحالة ' + M.esc(c.ref) + ' · ' + M.esc(c.city) + (c.event_date ? ' · ' + M.esc(M.dateAr(c.event_date)) : '') + '</div>' +
            '<div class="muted" style="font-size:10.5px;margin-top:4px">مطلوب ' + M.money(c.target_amount) + ' ريال · تغطّى ' + c.percent + '%</div>' +
            (c.verify_notes ? '<div style="font-size:10.5px;margin-top:6px;color:#8a5a16">ملاحظة التحقق: ' + M.esc(c.verify_notes) + '</div>' : '') +
            '</div>';
        }).join('');
      }
    }

    body.innerHTML = html;
  }

  function render() {
    var body = document.getElementById('charityBody');
    if (!body) return;
    body.innerHTML = '<div class="empty">جاري التحميل…</div>';
    var casesReq = M.call('/api/charity/cases').catch(function () { return { cases: [] }; });
    var mineReq = M.signedIn() ? M.call('/api/charity/mine').catch(function () { return { cases: [] }; }) : Promise.resolve({ cases: [] });
    Promise.all([casesReq, mineReq]).then(function (out) {
      cases = out[0].cases || [];
      mine = out[1].cases || [];
      paint(body);
    }).catch(function (e) {
      body.innerHTML = '<div class="empty">' + M.esc(e.message) + '</div>';
    });
  }

  window.mtkChTab = function (t) { tab = t || 'cases'; render(); };

  /* ───────────── التبرّع اليدوي ───────────── */

  window.mtkChDonate = function (ref) {
    M.call('/api/charity/cases/' + encodeURIComponent(ref) + '/donate').then(function (d) {
      M.sheet('تبرّع للحالة ' + ref,
        '<p class="muted" style="font-size:11.5px;margin-top:0">التبرّع يدوي — تحوّل المبلغ على جيب أو ONE Cash، وتوصل صورتك على واتساب المنصة، ويُسجَّل المبلغ بعد التحقق.</p>' +
        '<div class="section-card" style="margin:0 0 10px"><b style="font-size:12.5px">جيب</b><div style="direction:ltr;font-size:14px;font-weight:700;letter-spacing:1px">' + M.esc(d.jaib) + '</div>' +
        '<button class="mini-btn" style="width:100%;margin-top:7px;padding:9px" onclick="window.mtkChCopy(\'' + M.esc(d.jaib) + '\')">انسخ رقم جيب</button></div>' +
        '<div class="section-card" style="margin:0 0 10px"><b style="font-size:12.5px">ONE Cash</b><div style="direction:ltr;font-size:14px;font-weight:700;letter-spacing:1px">' + M.esc(d.onecash) + '</div>' +
        '<button class="mini-btn" style="width:100%;margin-top:7px;padding:9px" onclick="window.mtkChCopy(\'' + M.esc(d.onecash) + '\')">انسخ رقم ONE Cash</button></div>' +
        '<ol style="font-size:11.5px;color:#6b5d58;padding-inline-start:18px;margin:0 0 10px">' +
        d.steps.map(function (s) { return '<li>' + M.esc(s) + '</li>'; }).join('') + '</ol>' +
        '<a class="primary full" style="display:block;text-align:center;text-decoration:none;padding:12px" href="' + M.esc(d.whatsapp_link) + '" target="_blank" rel="noopener">أرسل صورة التحويل على واتساب</a>' +
        '<p class="muted" style="font-size:10.5px;margin-top:10px">نشر الحالة يبيّن نسبة التغطية فقط — ما ينشر اسم أحد ولا رقمه ولا صورته.</p>');
    }).catch(function (e) { M.toast(e.message); });
  };

  window.mtkChCopy = function (text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(String(text)).then(function () { M.toast('اننسخ'); }, function () { M.toast(String(text)); });
        return;
      }
    } catch (e) { /* البديل */ }
    var t = document.createElement('textarea');
    t.value = String(text); document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); M.toast('اننسخ'); } catch (e) { M.toast(String(text)); }
    t.remove();
  };

  /* ───────────── عرض مساعدة من صالة/مزوّد ───────────── */

  window.mtkChOffer = function (ref, title) {
    var c = null;
    for (var i = 0; i < cases.length; i += 1) if (cases[i].ref === ref) c = cases[i];
    M.sheet('اعرض مساعدة — ' + (title || ''),
      '<p class="muted" style="font-size:11.5px;margin-top:0">عرضك يوصل للإدارة، ويُحتسب في التغطية بعد قبوله. اسمك ما ينشر مع الحالة.</p>' +
      M.field('نوع المساهمة', M.select('mtkChScope', [['part', 'جزء من التكلفة'], ['full', 'كل التكلفة']], 'part')) +
      M.field('قيمة مساهمتك (ريال)', M.input('mtkChAmount', 'type="number" inputmode="numeric" placeholder="مثلاً 100000"')) +
      M.field('رسالة (اختياري)', M.input('mtkChNote', 'placeholder="مثلاً: القاعة والفترة المسائية"')) +
      '<button class="primary full" id="mtkChOfferSave" onclick="window.mtkChOfferSave(\'' + M.esc(ref) + '\')">أرسل العرض</button>');
    window.mtkChOfferSave = function (r) {
      var scope = M.val('mtkChScope');
      var amount = M.intVal('mtkChAmount');
      var btn = document.getElementById('mtkChOfferSave');
      if (scope === 'part' && !amount) { M.toast('اكتب قيمة مساهمتك'); return; }
      M.busy(btn, true, 'جاري الإرسال…');
      M.call('/api/owner/charity/cases/' + encodeURIComponent(r) + '/offers', {
        method: 'POST', body: { scope: scope, amount: amount || 0, message: M.val('mtkChNote') },
      }).then(function (d) {
        M.closeSheet(); M.toast(d.message || 'وصل عرضك'); render();
      }).catch(function (e) { M.busy(btn, false); M.toast(e.message); });
    };
  };

  /* ───────────── طلب مساعدة ───────────── */

  window.mtkChApply = function () {
    var btn = document.getElementById('mtkChSend');
    var consent = document.getElementById('mtkChConsent');
    if (!consent || !consent.checked) { M.toast('لازم توافق على الزيارة الميدانية'); return; }
    var body = {
      title: M.val('mtkChTitle'),
      story: M.val('mtkChStory'),
      occasion: M.val('mtkChOcc'),
      target_amount: M.intVal('mtkChTarget'),
      city: M.val('mtkChCity'),
      area: M.val('mtkChArea'),
      event_date: M.val('mtkChDate') || null,
      guests: M.intVal('mtkChGuests'),
      consent_visit: true,
    };
    if (!body.title) { M.toast('اكتب عنواناً قصيراً'); return; }
    if (!body.target_amount) { M.toast('اكتب المبلغ المطلوب'); return; }
    M.busy(btn, true, 'جاري الإرسال…');
    M.call('/api/charity/cases', { method: 'POST', body: body }).then(function (d) {
      M.busy(btn, false);
      M.toast(d.message || 'وصل طلبك');
      tab = 'mine';
      render();
    }).catch(function (e) { M.busy(btn, false); M.toast(e.message); });
  };

  /* ───────────── طابور الإدارة ───────────── */

  function adminCase(c) {
    return '<div style="border:1px solid var(--line);border-radius:16px;padding:12px;margin-bottom:10px;background:#fff">' +
      '<div style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:12.5px">' + M.esc(c.title) + ' — ' + M.esc(c.ref) + '</b>' +
      '<span class="pill" style="font-size:10px;' + (STATUS_STYLE[c.status] || '') + '">' + M.esc(STATUS_AR[c.status] || c.status) + '</span></div>' +
      '<div class="muted" style="font-size:10.5px;margin-top:4px">' + M.esc(c.applicant_name) + ' · ' + M.esc(c.applicant_phone) +
      ' · ' + M.esc(c.city) + (c.area ? '/' + M.esc(c.area) : '') + (c.event_date ? ' · ' + M.esc(c.event_date) : '') + '</div>' +
      '<div style="font-size:11px;margin-top:6px;color:#4a4140">' + M.esc(c.story) + '</div>' +
      '<div class="muted" style="font-size:10.5px;margin-top:6px">مطلوب ' + M.money(c.target_amount) + ' · تبرعات ' + M.money(c.donated) +
      ' · عروض مقبولة ' + M.money(c.offered) + ' · ' + c.percent + '%' +
      (c.consent_visit ? ' · ✓ موافق على الزيارة' : ' · ✗ بلا موافقة زيارة') + '</div>' +
      (c.verify_notes ? '<div style="font-size:10.5px;margin-top:5px;color:#8a5a16">ملاحظات: ' + M.esc(c.verify_notes) + '</div>' : '') +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:9px">' +
      '<input id="mtkChVerifier' + c.id + '" placeholder="رقم المحقّق" style="padding:9px;border:1px solid var(--line);border-radius:12px;font-size:11px">' +
      '<button class="mini-btn" style="padding:9px;font-size:11px" onclick="window.mtkChAssign(' + c.id + ')">عيّن محقّقاً</button>' +
      '<input id="mtkChAmount' + c.id + '" type="number" inputmode="numeric" placeholder="مبلغ تبرّع" style="padding:9px;border:1px solid var(--line);border-radius:12px;font-size:11px">' +
      '<button class="mini-btn" style="padding:9px;font-size:11px" onclick="window.mtkChDonation(' + c.id + ')">سجّل تبرّعاً</button>' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px">' +
      '<button class="primary" style="font-size:11px;padding:9px" onclick="window.mtkChDecide(' + c.id + ',\'approve\')">انشر مجهولاً</button>' +
      '<button class="mini-btn" style="font-size:11px;padding:9px" onclick="window.mtkChDecide(' + c.id + ',\'reject\')">ارفض</button>' +
      '</div></div>';
  }

  function renderAdmin() {
    var body = document.getElementById('charityAdminBody');
    if (!body) return;
    if (!M.signedIn() || M.role() !== 'admin') {
      body.innerHTML = '<div class="empty">هذه الشاشة للإدارة فقط.</div>';
      return;
    }
    body.innerHTML = '<div class="empty">جاري تحميل طابور التحقق…</div>';
    M.call('/api/admin/charity/cases?status=all').then(function (d) {
      adminData = d;
      var list = (d.cases || []).filter(function (c) { return c.status !== 'rejected' && c.status !== 'closed'; });
      body.innerHTML = '<div class="muted" style="font-size:11px;margin-bottom:10px">' +
        'الطابور: ' + list.filter(function (c) { return c.status === 'submitted' || c.status === 'verifying'; }).length +
        ' قيد التحقق · ' + list.filter(function (c) { return c.status === 'approved'; }).length + ' منشور · ' +
        list.filter(function (c) { return c.status === 'covered'; }).length + ' مكتمل</div>' +
        (list.length ? list.map(adminCase).join('') : '<div class="empty">الطابور فاضي.</div>');
    }).catch(function (e) {
      body.innerHTML = '<div class="empty">' + M.esc(e.message) + '</div>';
    });
  }

  window.mtkChAssign = function (id) {
    var phone = (document.getElementById('mtkChVerifier' + id) || {}).value || '';
    if (!phone.trim()) { M.toast('اكتب رقم المحقّق'); return; }
    M.call('/api/admin/charity/cases/' + id, { method: 'PATCH', body: { action: 'assign', verifier_phone: phone } })
      .then(function (d) { M.toast(d.message || 'تم التعيين'); renderAdmin(); })
      .catch(function (e) { M.toast(e.message); });
  };

  window.mtkChDonation = function (id) {
    var amount = (document.getElementById('mtkChAmount' + id) || {}).value || '';
    if (!amount) { M.toast('اكتب مبلغ التبرّع'); return; }
    M.call('/api/admin/charity/cases/' + id + '/donations', { method: 'POST', body: { amount: Number(amount), method: 'jaib', reference: 'wx' } })
      .then(function (d) { M.toast(d.message || 'انقيد التبرع'); renderAdmin(); })
      .catch(function (e) { M.toast(e.message); });
  };

  window.mtkChDecide = function (id, action) {
    var notes = window.prompt(action === 'approve' ? 'اكتب عنواناً عاماً للحالة (بلا اسم أو رقم)، أو اتركه فارغاً:' : 'اكتب سبب الرفض:') ;
    if (notes === null) return;
    var body = action === 'approve' ? { action: 'approve', public_title: notes } : { action: 'reject', notes: notes };
    if (action === 'reject' && !notes.trim()) { M.toast('سبب الرفض مطلوب'); return; }
    M.call('/api/admin/charity/cases/' + id, { method: 'PATCH', body: body })
      .then(function (d) { M.toast(d.message || 'تم'); renderAdmin(); render(); })
      .catch(function (e) { M.toast(e.message); });
  };

  /* كرت الطابور داخل لوحة الإدارة، وكرت العروض داخل لوحة الصالة. */
  function hookAdmin() {
    if (typeof window.adminTab !== 'function' || window.adminTab.__mtkCharityHooked) return;
    var prev = window.adminTab;
    var wrapped = function (t) {
      var out = prev.apply(this, arguments);
      if (t === 'venues' && M.signedIn() && M.role() === 'admin') {
        var panel = document.getElementById('adminPanel');
        if (panel && !document.getElementById('mtkCharityAdminCard')) {
          var card = document.createElement('div');
          card.id = 'mtkCharityAdminCard';
          card.className = 'section-card';
          card.style.cssText = 'margin:0 0 12px';
          card.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
            '<div><b style="font-size:13px">مناسبات الخير</b><div class="muted" style="font-size:10.5px">طابور تحقق + سجل التبرعات</div></div>' +
            '<button class="primary" style="font-size:11.5px;padding:9px 14px" onclick="window.MTK.go(\'charityAdmin\')">افتح الطابور</button></div>';
          panel.insertBefore(card, panel.firstChild);
        }
      }
      return out;
    };
    wrapped.__mtkCharityHooked = true;
    window.adminTab = wrapped;
  }

  function hookOwner() {
    if (typeof window.openOwner !== 'function' || window.openOwner.__mtkCharityHooked) {
      // اللوحة تُرسم بطرق مختلفة؛ نعتمد على MTK.ownerCard عند فتحها.
    }
  }

  function paintOwnerCard() {
    var owner = document.getElementById('owner');
    if (!owner || !owner.classList || !owner.classList.contains('active')) return;
    if (!M.signedIn() || !['owner', 'provider'].includes(M.role())) return;
    if (document.getElementById('mtkCharityOwnerCard')) return;
    var card = M.ownerCard('mtkCharityOwnerCard',
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
      '<h3 style="margin:0;font-size:15px">مناسبات الخير</h3><span class="pill">تطوعي</span></div>' +
      '<div id="mtkCharityOwnerList" class="muted" style="font-size:11.5px;margin-top:8px">جاري التحميل…</div>', 'bottom');
    if (!card) return;
    M.call('/api/owner/charity/cases').then(function (d) {
      var host = document.getElementById('mtkCharityOwnerList');
      if (!host) return;
      var list = (d.cases || []).filter(function (c) { return !c.covered; });
      if (!list.length) { host.innerHTML = 'ما فيه حالات تحتاج مساعدة حالياً — ننبهك أول ما تجي.'; return; }
      host.innerHTML = list.slice(0, 4).map(function (c) {
        return '<div style="border:1px solid var(--line);border-radius:12px;padding:9px;margin-bottom:7px">' +
          '<div style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:12px">' + M.esc(c.title) + '</b>' +
          '<span class="muted" style="font-size:10.5px">' + c.percent + '%</span></div>' +
          pctBar(c.percent) +
          '<button class="mini-btn" style="width:100%;padding:8px;font-size:11px;margin-top:4px" onclick="window.mtkChOffer(\'' + M.esc(c.ref) + '\',\'' + M.esc(c.title) + '\')">اعرض مساعدة (جزء أو كل)</button>' +
          '</div>';
      }).join('');
    }).catch(function () { var host = document.getElementById('mtkCharityOwnerList'); if (host) host.textContent = 'ما قدرنا نجيب الحالات.'; });
  }

  window.MTKCharity = { render: render, renderAdmin: renderAdmin };

  M.addTool({ id: 'charity', label: 'مناسبات الخير', icon: '🤝', action: 'window.MTK.go(\'charity\')' });

  document.addEventListener('DOMContentLoaded', function () {
    M.screen('charity', 'مناسبات الخير', 'حالات متحقق منها تُنشر بلا اسم ولا رقم — وتبرّعك يدوي يوصل لأهلها');
    M.screen('charityAdmin', 'طابور مناسبات الخير', 'تحقق من الطلبات، عيّن محقّقاً، وسجّل التبرعات');
    M.onGo('charity', function () { render(); });
    M.onGo('charityAdmin', function () { renderAdmin(); });
    setInterval(hookAdmin, 2500);
    setInterval(paintOwnerCard, 2500);
    hookAdmin();
  });
})();

/**
 * notebook.js — «دفتر مناسبتك»
 *
 * ميزانية، مصروف، متبقي، وقائمة تحقق لكل قسم. بنود الحجوزات وعروض الأسعار
 * المرتبطة تنزل في الدفتر تلقائياً من الخادم، والعميل يضيف الباقي بيده.
 * شاشة خاصة بكل عميل: ما يشوف دفتر غيره أحد.
 */
(function () {
  'use strict';
  var M = window.MTK;
  if (!M) return;

  var CATS = ['القاعة', 'الكوشة والإضاءة', 'الضيافة', 'التصوير', 'الصوت والفنون', 'الدعوات والهدايا', 'أخرى'];
  var STATE_AR = { planned: 'مخطّط', reserved: 'محجوز', done: 'خلص', cancelled: 'ملغي' };
  var STATE_STYLE = {
    planned: 'background:#fff5e8;color:#8a5a16',
    reserved: 'background:#eef3fb;color:#2f5d9b',
    done: 'background:#eef7f1;color:#225f45',
    cancelled: 'background:#f4eeee;color:#8b7b77',
  };
  var data = null;

  function signedOut(body) {
    body.innerHTML = '<div class="empty">سجّل دخولك عشان يفتح دفترك — ميزانيتك وبنودك ومصروفك في مكان واحد.</div>' +
      '<button class="primary full" style="margin-top:10px" onclick="window.openLogin()">تسجيل الدخول</button>';
  }

  function money(n) { return M.money(n) + ' ريال'; }

  function totalsHtml(nb) {
    var t = nb.totals || {};
    var pct = t.estimated ? Math.min(100, Math.round((t.paid / t.estimated) * 100)) : 0;
    var over = t.over_budget;
    return '<div class="section-card" style="margin-bottom:12px">' +
      '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;text-align:center">' +
      '<div><div class="muted" style="font-size:10.5px">الميزانية</div><b style="font-size:14px">' + (t.budget_set ? M.money(nb.budget) : '—') + '</b></div>' +
      '<div><div class="muted" style="font-size:10.5px">المصروف</div><b style="font-size:14px;color:var(--green)">' + M.money(t.paid) + '</b></div>' +
      '<div><div class="muted" style="font-size:10.5px">' + (over ? 'زيادة' : 'المتبقي') + '</div><b style="font-size:14px;color:' + (over ? '#b23b3b' : 'var(--peach-deep)') + '">' +
      M.money(Math.abs(t.remaining)) + '</b></div>' +
      '</div>' +
      '<div style="height:8px;background:#f4e7e2;border-radius:999px;overflow:hidden;margin:10px 0 8px">' +
      '<i style="display:block;height:100%;width:' + pct + '%;background:linear-gradient(90deg,#c85d70,#e79aa8)"></i></div>' +
      '<div class="muted" style="font-size:11px">' + M.esc(nb.completion.line) +
      (t.estimated ? ' · المقدّر كله ' + money(t.estimated) : '') + '</div>' +
      (over ? '<div style="margin-top:8px;font-size:11.5px;color:#b23b3b">تجاوزت ميزانيتك بـ' + money(Math.abs(t.remaining)) + ' — راجع البنود أو زد الميزانية.</div>' : '') +
      '<button class="mini-btn" style="width:100%;margin-top:10px;padding:10px" onclick="window.mtkNbBudget()">' +
      (t.budget_set ? 'تعديل الميزانية' : 'حدّد ميزانيتك') + '</button>' +
      '</div>';
  }

  function itemRow(it) {
    var paid = Number(it.amount_paid || 0);
    var est = Number(it.amount_est || 0);
    return '<div style="border:1px solid var(--line);border-radius:14px;padding:10px;margin-bottom:8px;background:#fff">' +
      '<div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">' +
      '<div style="flex:1"><b style="font-size:12.5px">' + M.esc(it.label) + '</b>' +
      '<div class="muted" style="font-size:10.5px;margin-top:3px">' +
      (it.source === 'booking' ? 'من حجزك · ' : it.source === 'quote' ? 'عرض سعر · ' : '') +
      (est ? 'مقدّر ' + M.money(est) : 'بلا تقدير') +
      (paid ? ' · مدفوع ' + M.money(paid) : '') + '</div>' +
      (it.note ? '<div class="muted" style="font-size:10.5px;margin-top:3px">' + M.esc(it.note) + '</div>' : '') +
      '</div>' +
      '<span class="pill" style="font-size:10px;' + (STATE_STYLE[it.state] || '') + '">' + M.esc(STATE_AR[it.state] || it.state) + '</span>' +
      '</div>' +
      '<div style="display:flex;gap:6px;margin-top:8px">' +
      '<button class="mini-btn" style="flex:1;padding:8px;font-size:11px" onclick="window.mtkNbPay(' + it.id + ',' + est + ')">سجّل دفعة</button>' +
      (it.state !== 'done' ? '<button class="mini-btn" style="flex:1;padding:8px;font-size:11px" onclick="window.mtkNbState(' + it.id + ',\'done\')">تم</button>' : '') +
      (it.source === 'manual' ? '<button class="mini-btn" style="flex:1;padding:8px;font-size:11px" onclick="window.mtkNbDel(' + it.id + ')">حذف</button>' : '') +
      '</div></div>';
  }

  function render(silent) {
    var body = document.getElementById('notebookBody');
    if (!body) return;
    if (!M.signedIn()) { signedOut(body); return; }
    if (!silent) body.innerHTML = '<div class="empty">جاري تحميل دفترك…</div>';
    M.call('/api/notebook').then(function (d) {
      data = d.notebook;
      var nb = d.notebook;
      var cats = nb.categories || [];
      var html = totalsHtml(nb);
      html += '<div style="display:flex;justify-content:space-between;align-items:center;margin:4px 0 8px">' +
        '<b style="font-size:13px">قائمة التحقق</b>' +
        '<button class="pill" style="font-size:11px" onclick="window.mtkNbEdit()">' + M.esc(nb.title) + ' ✎</button></div>';

      cats.forEach(function (c) {
        var items = (nb.items || []).filter(function (i) { return i.category === c.category && i.state !== 'cancelled'; });
        var donePct = c.total ? Math.round((c.done / c.total) * 100) : 0;
        html += '<div class="section-card" style="margin-bottom:10px">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
          '<b style="font-size:12.5px">' + M.esc(c.category) + '</b>' +
          '<span class="muted" style="font-size:10.5px">' + c.done + '/' + c.total + (c.paid ? ' · ' + M.money(c.paid) : '') + '</span></div>' +
          '<div style="height:5px;background:#f4e7e2;border-radius:999px;overflow:hidden;margin:6px 0 9px">' +
          '<i style="display:block;height:100%;width:' + donePct + '%;background:#63b98c"></i></div>' +
          (items.length ? items.map(itemRow).join('') : '<div class="muted" style="font-size:11px;margin-bottom:8px">ما فيه بنود في هذا القسم بعد.</div>') +
          '<button class="mini-btn" style="width:100%;padding:9px;font-size:11.5px" onclick="window.mtkNbAdd(\'' + M.esc(c.category) + '\')">＋ أضف بند</button>' +
          '</div>';
      });

      html += '<div class="section-card"><b style="font-size:12.5px">أدوات مناسبتك</b>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:9px">' +
        '<button class="mini-btn" style="padding:10px;font-size:11.5px" onclick="window.MTK.go(\'guests\')">دعوة الضيوف</button>' +
        '<button class="mini-btn" style="padding:10px;font-size:11.5px" onclick="window.MTK.go(\'card\')">بطاقة مناسبتي</button>' +
        '<button class="mini-btn" style="padding:10px;font-size:11.5px" onclick="window.MTK.go(\'announce\')">إعلان مناسبتك</button>' +
        '<button class="mini-btn" style="padding:10px;font-size:11.5px" onclick="window.MTK.go(\'charity\')">مناسبات الخير</button>' +
        '</div></div>';

      body.innerHTML = html;
    }).catch(function (e) {
      body.innerHTML = '<div class="empty">' + M.esc(e.message) + '</div>';
    });
  }

  function setNotebook(nb) { data = nb; }

  window.mtkNbBudget = function () {
    var cur = data ? data.budget : 0;
    M.sheet('ميزانية مناسبتك', M.field('كم خصصت للمناسبة؟ (ريال)', M.input('mtkNbBudget', 'type="number" inputmode="numeric" placeholder="مثلاً 2000000" value="' + (cur || '') + '"')) +
      '<p class="muted" style="font-size:11px;margin:2px 0 10px">المتبقي = الميزانية ناقص المدفوع فعلاً في بنودك.</p>' +
      '<button class="primary full" id="mtkNbBudgetSave" onclick="window.mtkNbSaveBudget()">احفظ الميزانية</button>');
    window.mtkNbSaveBudget = function () {
      var v = M.intVal('mtkNbBudget');
      var btn = document.getElementById('mtkNbBudgetSave');
      if (v === null) { M.toast('اكتب المبلغ'); return; }
      M.busy(btn, true, 'جاري الحفظ…');
      M.call('/api/notebook', { method: 'PATCH', body: { budget: v } }).then(function (d) {
        M.closeSheet(); setNotebook(d.notebook); render(true); M.toast(d.message || 'انحفظت الميزانية');
      }).catch(function (e) { M.busy(btn, false); M.toast(e.message); });
    };
  };

  window.mtkNbEdit = function () {
    if (!data) return;
    M.sheet('بيانات مناسبتك',
      M.field('اسم المناسبة', M.input('mtkNbTitle', 'value="' + M.esc(data.title) + '" placeholder="مثلاً: عرس أحمد"')) +
      M.field('نوع المناسبة', M.select('mtkNbOcc', [['عرس', 'عرس'], ['خطوبة', 'خطوبة'], ['تخرج', 'تخرج'], ['عيد ميلاد', 'عيد ميلاد'], ['مؤتمر', 'مؤتمر'], ['معرض', 'معرض']], data.occasion)) +
      M.field('تاريخ المناسبة', M.input('mtkNbDate', 'type="date" value="' + (data.event_date || '') + '"')) +
      M.field('الفترة', M.select('mtkNbSlot', [['full', 'يوم كامل'], ['morning', 'صباحي'], ['evening', 'مسائي']], data.slot)) +
      M.field('المكان (اختياري)', M.input('mtkNbVenue', 'value="' + M.esc(data.venue_name || '') + '" placeholder="اسم الصالة أو المكان"')) +
      '<button class="primary full" id="mtkNbEditSave" onclick="window.mtkNbSaveEdit()">احفظ</button>');
    window.mtkNbSaveEdit = function () {
      var btn = document.getElementById('mtkNbEditSave');
      var body = {
        title: M.val('mtkNbTitle'), occasion: M.val('mtkNbOcc'),
        event_date: M.val('mtkNbDate') || null, slot: M.val('mtkNbSlot'), venue_name: M.val('mtkNbVenue'),
      };
      M.busy(btn, true, 'جاري الحفظ…');
      M.call('/api/notebook', { method: 'PATCH', body: body }).then(function (d) {
        M.closeSheet(); setNotebook(d.notebook); render(true); M.toast('تم حفظ بيانات المناسبة');
      }).catch(function (e) { M.busy(btn, false); M.toast(e.message); });
    };
  };

  window.mtkNbAdd = function (category) {
    var cat = category || 'أخرى';
    M.sheet('بند جديد — ' + cat,
      M.field('اسم البند', M.input('mtkNbLabel', 'placeholder="مثلاً: كوشة ورد"')) +
      M.field('المبلغ المقدّر (ريال)', M.input('mtkNbEst', 'type="number" inputmode="numeric" placeholder="اختياري"')) +
      M.field('مدفوع منه الآن (ريال)', M.input('mtkNbPaid', 'type="number" inputmode="numeric" placeholder="اختياري"')) +
      M.field('ملاحظة', M.input('mtkNbNote', 'placeholder="اختياري"')) +
      '<button class="primary full" id="mtkNbAddSave" onclick="window.mtkNbSaveItem(\'' + M.esc(cat) + '\')">أضف للدفتر</button>');
    window.mtkNbSaveItem = function (catName) {
      var label = M.val('mtkNbLabel');
      var btn = document.getElementById('mtkNbAddSave');
      if (!label) { M.toast('اكتب اسم البند'); return; }
      M.busy(btn, true, 'جاري الإضافة…');
      M.call('/api/notebook/items', {
        method: 'POST',
        body: { category: catName, label: label, amount_est: M.intVal('mtkNbEst') || 0, amount_paid: M.intVal('mtkNbPaid') || 0, note: M.val('mtkNbNote') },
      }).then(function (d) {
        M.closeSheet(); setNotebook(d.notebook); render(true); M.toast('انضاف البند');
      }).catch(function (e) { M.busy(btn, false); M.toast(e.message); });
    };
  };

  window.mtkNbPay = function (id, est) {
    M.sheet('تسجيل دفعة',
      '<p class="muted" style="font-size:11.5px;margin-top:0">' + (est ? 'المقدّر لهذا البند ' + M.money(est) + ' ريال.' : 'اكتب المبلغ اللي دفعته.') + '</p>' +
      M.field('المبلغ المدفوع (ريال)', M.input('mtkNbPay', 'type="number" inputmode="numeric" placeholder="مثلاً 50000"')) +
      '<button class="primary full" id="mtkNbPaySave" onclick="window.mtkNbSavePay(' + id + ')">سجّل الدفعة</button>');
    window.mtkNbSavePay = function (itemId) {
      var v = M.intVal('mtkNbPay');
      var btn = document.getElementById('mtkNbPaySave');
      if (!v) { M.toast('اكتب المبلغ'); return; }
      M.busy(btn, true, 'جاري التسجيل…');
      M.call('/api/notebook/items/' + itemId + '/pay', { method: 'POST', body: { amount: v } }).then(function (d) {
        M.closeSheet(); setNotebook(d.notebook); render(true); M.toast(d.message || 'انحسبت الدفعة');
      }).catch(function (e) { M.busy(btn, false); M.toast(e.message); });
    };
  };

  window.mtkNbState = function (id, state) {
    M.call('/api/notebook/items/' + id, { method: 'PATCH', body: { state: state } }).then(function (d) {
      setNotebook(d.notebook); render(true); M.toast('تم تحديث البند');
    }).catch(function (e) { M.toast(e.message); });
  };

  window.mtkNbDel = function (id) {
    if (!window.confirm('تحذف هذا البند من دفترك؟')) return;
    M.call('/api/notebook/items/' + id, { method: 'DELETE' }).then(function (d) {
      setNotebook(d.notebook); render(true); M.toast('انحذف البند');
    }).catch(function (e) { M.toast(e.message); });
  };

  window.MTKNotebook = { render: render };

  M.addTool({ id: 'notebook', label: 'دفتر مناسبتك', icon: '📒', action: 'window.MTK.go(\'notebook\')' });

  document.addEventListener('DOMContentLoaded', function () {
    M.screen('notebook', 'دفتر مناسبتك', 'ميزانيتك ومصروفك ومتبقيك، وقائمة تحقق لكل قسم — تتحدث من حجوزاتك تلقائياً');
    M.onGo('notebook', function () { render(); });
  });
})();

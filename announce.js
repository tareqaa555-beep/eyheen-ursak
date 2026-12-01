/**
 * announce.js — «إعلان مناسبتك»
 *
 * إعلان اختياري: العميل يكتب العنوان والتفاصيل، والتطبيق يولّد كرت حالة
 * 1080×1920 بالخطوط العربية المحزّمة (Amiri + Tajawal) مع العدّاد التنازلي،
 * وينشره على /e/<slug> مع «إعلانات هذا الأسبوع» (بارك + مشاهدات).
 * الإعلان ينتهي تلقائياً بعد يوم المناسبة، وصاحبه يقدر يخفيه أو يحذفه.
 */
(function () {
  'use strict';
  var M = window.MTK;
  if (!M) return;

  var week = [];
  var mine = [];
  var preview = null; // { dataUrl, headline, days }

  function daysLeft(iso) {
    if (!iso) return null;
    var t = new Date(); t.setHours(0, 0, 0, 0);
    var d = new Date(iso + 'T00:00:00');
    return Math.round((d - t) / 86400000);
  }

  function countdownText(days) {
    if (days === null) return '';
    if (days > 1) return 'باقي ' + days + ' يوم';
    if (days === 1) return 'بكرة';
    if (days === 0) return 'اليوم';
    return 'انتهت';
  }

  /* ───────────── كرت الحالة 1080×1920 ───────────── */

  function drawStatusCard(a) {
    var W = 1080, H = 1920;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var x = c.getContext('2d');

    var g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#fdf2ee');
    g.addColorStop(0.45, '#f9e3e2');
    g.addColorStop(1, '#f3cfd2');
    x.fillStyle = g; x.fillRect(0, 0, W, H);

    // إطار داخلي ناعم
    x.strokeStyle = 'rgba(200,93,112,.35)'; x.lineWidth = 4;
    x.strokeRect(48, 48, W - 96, H - 96);
    x.strokeStyle = 'rgba(200,93,112,.18)'; x.lineWidth = 2;
    x.strokeRect(70, 70, W - 140, H - 140);

    x.direction = 'rtl'; x.textAlign = 'center';

    x.fillStyle = '#c85d70'; x.font = '700 54px Amiri, serif';
    x.fillText('مناسباتك', W / 2, 190);
    x.fillStyle = '#a8455a'; x.font = '400 28px Tajawal, sans-serif';
    x.fillText('كل مناسبتك في مكان واحد', W / 2, 238);

    x.fillStyle = '#2f2a2a'; x.font = '700 78px Amiri, serif';
    wrapText(x, a.headline, W / 2, 400, W - 220, 96);

    // العدّاد
    var days = daysLeft(a.event_date);
    x.fillStyle = '#c85d70'; x.font = '700 150px Amiri, serif';
    if (days !== null && days > 0) x.fillText(String(days), W / 2, 790);
    x.fillStyle = '#7c6f6b'; x.font = '700 40px Tajawal, sans-serif';
    x.fillText(countdownText(days), W / 2, 850);

    // التاريخ والمكان
    x.fillStyle = '#2f2a2a'; x.font = '700 44px Tajawal, sans-serif';
    x.fillText(M.dateAr(a.event_date), W / 2, 960);
    if (a.venue_text) {
      x.fillStyle = '#6b5d58'; x.font = '400 34px Tajawal, sans-serif';
      wrapText(x, a.venue_text + (a.city ? ' · ' + a.city : ''), W / 2, 1020, W - 240, 44, '400 34px Tajawal, sans-serif');
    }

    if (a.message) {
      x.fillStyle = 'rgba(255,255,255,.72)';
      roundRect(x, 120, 1150, W - 240, 300, 28); x.fill();
      x.fillStyle = '#4a4140'; x.font = '400 34px Tajawal, sans-serif';
      wrapText(x, a.message, W / 2, 1230, W - 330, 50, '400 34px Tajawal, sans-serif', 4);
    }

    x.fillStyle = '#a8455a'; x.font = '700 32px Tajawal, sans-serif';
    x.fillText(a.occasion, W / 2, H - 210);
    x.fillStyle = '#8a7a75'; x.font = '400 26px Tajawal, sans-serif';
    x.fillText('تابع مناسبتك على مناسباتك', W / 2, H - 150);
    x.fillStyle = '#c85d70'; x.font = '700 26px Tajawal, sans-serif';
    x.fillText('eyheen-ursak-site.onrender.com', W / 2, H - 105);
    return c;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrapText(ctx, text, cx, y, maxWidth, lineHeight, font, maxLines) {
    if (font) ctx.font = font;
    var words = String(text || '').split(/\s+/).filter(Boolean);
    var line = '';
    var lines = [];
    for (var i = 0; i < words.length; i += 1) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line); line = words[i];
        if (maxLines && lines.length >= maxLines) break;
      } else line = test;
    }
    if (line && (!maxLines || lines.length < maxLines)) lines.push(line);
    lines.forEach(function (l, idx) { ctx.fillText(l, cx, y + idx * lineHeight); });
    return lines.length;
  }

  /* ───────────── الرسم ───────────── */

  function barakRow(a, signedIn) {
    var days = a.days_left === null || a.days_left === undefined ? daysLeft(a.event_date) : a.days_left;
    return '<div style="border:1px solid var(--line);border-radius:16px;padding:11px;margin-bottom:9px;background:#fff">' +
      '<div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">' +
      '<div style="flex:1"><b style="font-size:12.5px">' + M.esc(a.headline) + '</b>' +
      '<div class="muted" style="font-size:10.5px;margin-top:3px">' + M.esc(a.occasion) + ' · ' + M.esc(M.dateAr(a.event_date)) +
      (a.venue_text ? ' · ' + M.esc(a.venue_text) : '') + '</div>' +
      (a.message ? '<div class="muted" style="font-size:10.5px;margin-top:3px">' + M.esc(a.message) + '</div>' : '') + '</div>' +
      '<span class="pill" style="font-size:10px;background:#fff5e8;color:#8a5a16">' + M.esc(countdownText(days)) + '</span></div>' +
      '<div style="display:flex;gap:6px;margin-top:9px;align-items:center">' +
      '<button class="mini-btn" style="flex:1;padding:8px;font-size:11px" onclick="' + (signedIn ? 'window.mtkAnnBarak(' + a.id + ')' : 'window.openLogin()') + '">🤍 بارك (' + (a.baraks || 0) + ')</button>' +
      '<a class="mini-btn" style="flex:1;padding:8px;font-size:11px;text-align:center;text-decoration:none" href="' + M.esc(a.url) + '" target="_blank" rel="noopener">افتح (' + (a.views || 0) + ' مشاهدة)</a>' +
      '</div></div>';
  }

  function mineRow(a) {
    var badge = a.status === 'published' ? ['background:#eef7f1;color:#225f45', 'منشور'] :
      a.status === 'expired' ? ['background:#f4eeee;color:#8b7b77', 'انتهى'] : ['background:#fdeeee;color:#b23b3b', 'مخفي'];
    return '<div style="border:1px solid var(--line);border-radius:16px;padding:11px;margin-bottom:9px;background:#fff">' +
      '<div style="display:flex;justify-content:space-between;gap:8px">' +
      '<b style="font-size:12.5px">' + M.esc(a.headline) + '</b>' +
      '<span class="pill" style="font-size:10px;' + badge[0] + '">' + badge[1] + '</span></div>' +
      '<div class="muted" style="font-size:10.5px;margin-top:3px">' + M.esc(M.dateAr(a.event_date)) + ' · بارك ' + (a.baraks || 0) + ' · ' + (a.views || 0) + ' مشاهدة</div>' +
      '<div style="display:flex;gap:6px;margin-top:9px;flex-wrap:wrap">' +
      '<button class="mini-btn" style="flex:1;padding:8px;font-size:11px" onclick="window.mtkAnnCopy(' + a.id + ')">انسخ الرابط</button>' +
      (a.status === 'published' ? '<button class="mini-btn" style="flex:1;padding:8px;font-size:11px" onclick="window.mtkAnnStatus(' + a.id + ',\'hidden\')">اخفِه</button>' : '') +
      (a.status === 'hidden' ? '<button class="mini-btn" style="flex:1;padding:8px;font-size:11px" onclick="window.mtkAnnStatus(' + a.id + ',\'published\')">انشره</button>' : '') +
      '<button class="mini-btn" style="flex:0 0 auto;padding:8px 10px;font-size:11px" onclick="window.mtkAnnDel(' + a.id + ')">حذف</button>' +
      '</div></div>';
  }

  function paint(body) {
    var signedIn = M.signedIn();
    var html =
      (signedIn ? '<div class="section-card" style="margin-bottom:12px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center">' +
        '<b style="font-size:13px">انشر إعلانك</b><span class="pill" style="font-size:10px">اختياري</span></div>' +
        '<div class="muted" style="font-size:11px;margin-top:5px">كرت حالة 1080×1920 بخطوط عربية جاهز للواتساب، مع عدّاد تنازلي لين يوم مناسبتك. ما ينشر إلا لما تضغط بنفسك.</div>' +
        '<button class="primary full" style="margin-top:10px" onclick="window.mtkAnnCompose()">＋ إعلان جديد</button>' +
        '</div>' +
        (mine.length ? '<div class="section-card" style="margin-bottom:12px"><b style="font-size:13px">إعلاناتي</b>' +
          '<div style="margin-top:9px">' + mine.map(mineRow).join('') + '</div></div>' : '')
        : '') +
      '<div class="section-card"><div style="display:flex;justify-content:space-between;align-items:center">' +
      '<b style="font-size:13px">إعلانات هذا الأسبوع</b><span class="muted" style="font-size:10.5px">' + week.length + '</span></div>' +
      '<div class="muted" style="font-size:10.5px;margin:4px 0 10px">إعلانات اختار أصحابها نشرها — بارك لأي واحدة تناسبك.</div>' +
      (week.length ? week.map(function (a) { return barakRow(a, signedIn); }).join('')
        : '<div class="empty">ما فيه إعلانات منشورة هذا الأسبوع بعد.</div>') +
      '</div>';

    body.innerHTML = html;
  }

  function render() {
    var body = document.getElementById('announceBody');
    if (!body) return;
    body.innerHTML = '<div class="empty">جاري التحميل…</div>';
    var weekReq = M.call('/api/announcements');
    var mineReq = M.signedIn() ? M.call('/api/announcements/mine').catch(function () { return { announcements: [] }; }) : Promise.resolve({ announcements: [] });
    Promise.all([weekReq, mineReq]).then(function (out) {
      week = out[0].announcements || [];
      mine = out[1].announcements || [];
      paint(body);
    }).catch(function (e) {
      body.innerHTML = '<div class="empty">' + M.esc(e.message) + '</div>';
    });
  }

  /* ───────────── إنشاء الإعلان + كرت الحالة ───────────── */

  window.mtkAnnCompose = function () {
    preview = null;
    M.sheet('إعلان مناسبتك',
      '<p class="muted" style="font-size:11.5px;margin-top:0">الإعلان اختياري تماماً — ينشر باسم مناسبتك فقط، بلا رقم هاتف ولا ميزانية.</p>' +
      M.field('عنوان الإعلان', M.input('mtkAnnHead', 'placeholder="مثلاً: عرس أحمد وسارة"')) +
      M.field('رسالة قصيرة (اختياري)', '<textarea id="mtkAnnMsg" rows="2" placeholder="مثلاً: تشرفنا بحضوركم — قاعة الياقوت"></textarea>') +
      '<div class="form-grid">' +
      M.field('نوع المناسبة', M.select('mtkAnnOcc', [['عرس', 'عرس'], ['خطوبة', 'خطوبة'], ['تخرج', 'تخرج'], ['عيد ميلاد', 'عيد ميلاد'], ['مؤتمر', 'مؤتمر'], ['معرض', 'معرض']], 'عرس')) +
      M.field('تاريخ المناسبة', M.input('mtkAnnDate', 'type="date" min="' + M.todayISO() + '" value="' + M.plusDays(10) + '"')) +
      M.field('المكان', M.input('mtkAnnVenue', 'placeholder="اسم القاعة"')) +
      M.field('المدينة', M.input('mtkAnnCity', 'placeholder="صنعاء" value="صنعاء"')) +
      '</div>' +
      '<button class="mini-btn" style="width:100%;margin-bottom:8px;padding:11px" id="mtkAnnMake" onclick="window.mtkAnnMakeCard()">🎨 جهّز كرت الحالة</button>' +
      '<div id="mtkAnnPreview"></div>' +
      '<button class="primary full" id="mtkAnnPublish" onclick="window.mtkAnnPublish()" disabled style="opacity:.5">انشر الإعلان</button>');

    ['mtkAnnHead', 'mtkAnnMsg', 'mtkAnnDate', 'mtkAnnVenue', 'mtkAnnCity', 'mtkAnnOcc'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('input', function () {
        preview = null;
        var btn = document.getElementById('mtkAnnPublish');
        if (btn) { btn.disabled = true; btn.style.opacity = '.5'; }
        var box = document.getElementById('mtkAnnPreview');
        if (box) box.innerHTML = '<div class="muted" style="font-size:10.5px;margin:6px 0">اضغط «جهّز كرت الحالة» بعد التعديل.</div>';
      });
    });
  };

  function formData() {
    return {
      headline: M.val('mtkAnnHead'),
      message: M.val('mtkAnnMsg'),
      occasion: M.val('mtkAnnOcc') || 'عرس',
      event_date: M.val('mtkAnnDate'),
      venue_text: M.val('mtkAnnVenue'),
      city: M.val('mtkAnnCity'),
    };
  }

  window.mtkAnnMakeCard = function () {
    var a = formData();
    var box = document.getElementById('mtkAnnPreview');
    if (!a.headline) { M.toast('اكتب عنوان الإعلان أول'); return; }
    if (!a.event_date) { M.toast('اختر تاريخ المناسبة'); return; }
    if (!box) return;
    box.innerHTML = '<div class="muted" style="font-size:10.5px;margin:6px 0">جاري تجهيز الكرت…</div>';

    var fontsReady = (document.fonts && document.fonts.load)
      ? Promise.all([
        document.fonts.load('700 78px Amiri'),
        document.fonts.load('400 34px Tajawal'),
        document.fonts.load('700 44px Tajawal'),
      ]).catch(function () {})
      : Promise.resolve();

    fontsReady.then(function () {
      var canvas = drawStatusCard(a);
      var url = canvas.toDataURL('image/jpeg', 0.86);
      preview = { dataUrl: url, headline: a.headline };
      box.innerHTML = '<div class="muted" style="font-size:10.5px;margin:6px 0">كرت الحالة 1080×1920 — جاهز للنشر</div>' +
        '<canvas id="mtkAnnCanvas" style="width:100%;border-radius:16px;border:1px solid var(--line)"></canvas>' +
        '<a class="mini-btn" id="mtkAnnDl" style="display:block;margin-top:8px;padding:10px;text-align:center;text-decoration:none" download="status-card.jpg">حمّل الكرت</a>';
      var prev = document.getElementById('mtkAnnCanvas');
      prev.width = canvas.width; prev.height = canvas.height;
      prev.getContext('2d').drawImage(canvas, 0, 0);
      document.getElementById('mtkAnnDl').href = url;
      var btn = document.getElementById('mtkAnnPublish');
      if (btn) { btn.disabled = false; btn.style.opacity = '1'; }
    });
  };

  window.mtkAnnPublish = function () {
    if (!preview) { M.toast('جهّز كرت الحالة أول'); return; }
    var a = formData();
    var btn = document.getElementById('mtkAnnPublish');
    M.busy(btn, true, 'جاري النشر…');
    M.call('/api/announcements', { method: 'POST', body: { headline: a.headline, message: a.message, occasion: a.occasion, event_date: a.event_date, venue_text: a.venue_text, city: a.city, image: preview.dataUrl } })
      .then(function (d) {
        M.closeSheet();
        M.toast(d.message || 'اننشر إعلانك');
        render();
      })
      .catch(function (e) { M.busy(btn, false); M.toast(e.message); });
  };

  /* ───────────── إجراءات ───────────── */

  function findOne(id) {
    var all = (week || []).concat(mine || []);
    for (var i = 0; i < all.length; i += 1) if (Number(all[i].id) === Number(id)) return all[i];
    return null;
  }

  window.mtkAnnBarak = function (id) {
    M.call('/api/announcements/' + id + '/barak', { method: 'POST' }).then(function (d) {
      M.toast(d.message || 'بارك الله فيك');
      render();
    }).catch(function (e) { M.toast(e.message); });
  };

  window.mtkAnnCopy = function (id) {
    var a = findOne(id);
    if (!a) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(a.url).then(function () { M.toast('اننسخ رابط الإعلان'); }, function () { M.toast(a.url); });
        return;
      }
    } catch (e) { /* البديل */ }
    var t = document.createElement('textarea');
    t.value = a.url; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); M.toast('اننسخ الرابط'); } catch (e) { M.toast(a.url); }
    t.remove();
  };

  window.mtkAnnStatus = function (id, status) {
    M.call('/api/announcements/' + id, { method: 'PATCH', body: { status: status } })
      .then(function (d) { M.toast(d.message || 'تم'); render(); })
      .catch(function (e) { M.toast(e.message); });
  };

  window.mtkAnnDel = function (id) {
    if (!window.confirm('تحذف الإعلان نهائياً؟')) return;
    M.call('/api/announcements/' + id, { method: 'DELETE' })
      .then(function () { M.toast('انحذف الإعلان'); render(); })
      .catch(function (e) { M.toast(e.message); });
  };

  window.MTKAnnounce = { render: render, card: drawStatusCard };

  M.addTool({ id: 'announce', label: 'إعلان مناسبتك', icon: '📣', action: 'window.MTK.go(\'announce\')' });

  document.addEventListener('DOMContentLoaded', function () {
    M.screen('announce', 'إعلان مناسبتك', 'كرت حالة عربي لمناسبتك + إعلانات الأسبوع — كله باختيارك');
    M.onGo('announce', function () { render(); });
  });
})();

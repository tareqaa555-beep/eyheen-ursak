/**
 * invite-studio.js — «استوديو الدعوة» داخل شاشة دعوة الضيوف:
 *
 *   ١) منتقي ستة قوالب (عرس، خطوبة، تخرج، عيد ميلاد، مؤتمر، معرض) بصور مصغّرة
 *      بحجم الجوال — والقالب المختار هو اللي يطلع في صفحة الضيف والكرت والطباعة.
 *   ٢) معاينة حيّة داخل إطار جوال 390×800: نفس مستند الضيف بالحرف (guestDoc على
 *      الخادم)، تتحدّث وأنت تكتب في حقول «بيانات الدعوة» — وزر «شوف كذا يشوفها
 *      الضيف» يفتح رابط معاينة موقّع في تبويب جديد.
 *   ٣) تذكيرات جاهزة (قبل المناسبة بيوم لمن لم يرد، وتذكير ثانٍ يوم المناسبة لو
 *      فيها تذاكر): كل تذكير مرة واحدة لكل ضيف، وأزرار واتساب/SMS من رقم المالك.
 *   ٤) تغذية ردود فورية مع عدّاد: من أكّد، من اعتذر، ومن غيّر رده (تحديث كل ٢٠ ثانية).
 *   ٥) تصدير: PDF بمقاس A5 أو A6، أو كرت 1080×1920 — من نفس القالب وبالخطوط
 *      العربية المحزّمة (INVITE_TPL.poster) — تنزيل أو مشاركة.
 *
 * لا نلمس guests.js: البطاقة تُلحق أعلى #guestsBody وتبقى موجودة بعد كل رسم،
 * وكل شيء عبر مسارات /api/invite/* وحدها.
 */
(function () {
  'use strict';
  var M = window.MTK;
  if (!M) return;

  var S = {
    studio: null,
    template: 'auto',
    view: null,
    lastHtml: '',
    seq: 0,
    timer: null,
    poll: null,
    open: true, // قسم المعاينة مفتوح
  };

  var IDS = ['mtkInvName', 'mtkInvDate', 'mtkInvTime', 'mtkInvPlace', 'mtkInvWelcome'];
  var PHONE_W = 390;
  var PHONE_H = 800;

  function el(id) { return document.getElementById(id); }
  function esc(v) { return M.esc(v); }

  /* ─────────────────── المسودة: ما كتبه الآن أو المحفوظ ─────────────────── */

  /** يقرأ حقول «بيانات الدعوة» من الشاشة لو موجودة، وإلا المحفوظ من الخادم. */
  function draft() {
    var saved = (S.studio && S.studio.invitation) || {};
    function v(id, fallback) {
      var e = el(id);
      return e ? String(e.value || '').trim() : String(fallback || '');
    }
    return {
      template: S.template,
      occasion_name: v('mtkInvName', saved.occasion_name) || saved.occasion_name || 'مناسبتي',
      when_text: v('mtkInvDate', saved.date_text),
      time_text: v('mtkInvTime', saved.time_text),
      place: v('mtkInvPlace', saved.place),
      welcome: v('mtkInvWelcome', saved.welcome),
    };
  }

  /* ─────────────────── المعاينة الحيّة ─────────────────── */

  function schedulePreview() {
    if (S.timer) clearTimeout(S.timer);
    S.timer = setTimeout(refreshPreview, 260);
  }

  function refreshPreview() {
    if (!M.signedIn() || !S.studio) return;
    var frame = el('mtkInvFrame');
    if (!frame) return;
    var seq = (S.seq += 1);
    var body = draft();
    M.call('/api/invite/preview', { method: 'POST', body: body })
      .then(function (d) {
        if (seq !== S.seq) return; // رد قديم — تجاهل
        if (d.html && d.html !== S.lastHtml) {
          S.lastHtml = d.html;
          frame.srcdoc = d.html;
        }
        S.view = d.view || body;
        paintBadge(d);
      })
      .catch(function () { /* المعاينة ما تكسر الشاشة */ });
  }

  function paintBadge(d) {
    var pill = el('mtkInvTplPill');
    if (pill && d && d.template_label) pill.textContent = 'القالب: ' + d.template_label;
  }

  /* ─────────────────── المصغّرات ─────────────────── */

  function thumbHtml(tpl) {
    var T = window.INVITE_TPL;
    if (!T) return '';
    var v = draft();
    v.template = tpl.key;
    v.guest_name = '';
    var inner = T.html(v, { unit: 1.7 });
    return '<button type="button" class="ist-thumb' + (isActive(tpl.key) ? ' on' : '') + '" data-tpl="' + esc(tpl.key) + '" onclick="window.mtkInvPick(\'' + esc(tpl.key) + '\')">' +
      '<span class="ist-thumb-art"><span class="ist-thumb-in">' + inner + '</span></span>' +
      '<span class="ist-thumb-label">' + esc(tpl.label) + '</span></button>';
  }

  function isActive(key) {
    if (S.template === 'auto') return S.studio && S.studio.applied && S.studio.applied.key === key;
    return S.template === key;
  }

  /* ─────────────────── التغذية والتذكيرات ─────────────────── */

  function feedHtml(feed) {
    if (!feed) return '';
    var items = (feed.items || []).slice(0, 4);
    var unread = Number(feed.unread || 0);
    var badge = unread
      ? '<span class="ist-badge" id="mtkInvUnread">' + unread + ' جديد</span>'
      : '<span class="ist-badge off" id="mtkInvUnread">وصلوك الردود</span>';
    var rows = items.length ? items.map(function (it) {
      var tone = it.status === 'confirmed' ? 'ok' : it.status === 'declined' ? 'no' : 'wait';
      return '<div class="ist-feed-row"><span class="ist-dot ' + tone + '"></span><span>' + esc(it.text) + '</span>' +
        (it.at ? '<span class="ist-when">' + esc(shortTime(it.at)) + '</span>' : '') + '</div>';
    }).join('') : '<div class="ist-muted">ما وصل رد بعد — أول ما يأكد أحد توصلك هنا في الحال.</div>';
    return '<div class="ist-feed">' +
      '<div class="ist-row-between"><b style="font-size:12.5px">ردود الضيوف</b>' + badge + '</div>' +
      rows +
      (unread ? '<button class="mini-btn ist-seen" onclick="window.mtkInvSeen()">تم الاطلاع</button>' : '') +
      '</div>';
  }

  function shortTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var now = new Date();
    var mins = Math.round((now - d) / 60000);
    if (mins < 1) return 'الآن';
    if (mins < 60) return 'قبل ' + mins + ' د';
    if (mins < 1440) return 'قبل ' + Math.round(mins / 60) + ' س';
    return d.getDate() + '/' + (d.getMonth() + 1);
  }

  function remindersHtml(rem) {
    if (!rem) return '';
    var items = rem.items || [];
    var head = '<div class="ist-row-between"><b style="font-size:12.5px">تذكيرات جاهزة</b>' +
      (rem.waiting ? '<span class="ist-badge">' + rem.waiting + ' للإرسال</span>' : '<span class="ist-badge off">ما فيه تذكير اليوم</span>') +
      '</div>';
    var why = rem.days_left === 1
      ? 'المناسبة بكرة — التذكير يطلع للي ما ردوا.'
      : rem.days_left === 0
        ? 'المناسبة اليوم — تذكير التذاكر للضيوف المؤكدين.'
        : rem.days_left > 1 ? 'التذكير يطلع تلقائياً قبل المناسبة بيوم.' : 'المناسبة انتهت.';
    if (!items.length) {
      return '<div class="ist-feed">' + head + '<div class="ist-muted">' + esc(why) + '</div></div>';
    }
    var rows = items.map(function (r) {
      return '<div class="ist-rem"><div style="flex:1"><b style="font-size:12px">' + esc(r.name) + '</b>' +
        '<div class="ist-muted">' + esc(r.kind_label) + '</div></div>' +
        (r.wa_link ? '<a class="mini-btn" href="' + esc(r.wa_link) + '" target="_blank" rel="noopener" onclick="window.mtkInvSent(' + r.id + ')">واتساب</a>' : '') +
        (r.sms_href ? '<a class="mini-btn" href="' + esc(r.sms_href) + '">SMS</a>' : '') +
        '</div>';
    }).join('');
    return '<div class="ist-feed">' + head + '<div class="ist-muted" style="margin-bottom:6px">' + esc(why) + ' الرسائل تطلع من رقمك أنت.</div>' + rows +
      '<div class="ist-muted" style="margin-top:6px">كل ضيف يستلم التذكير مرة واحدة — ما يتكرر لو فتحت الشاشة عشر مرات.</div></div>';
  }

  /* ─────────────────── بناء البطاقة ─────────────────── */

  function panelHtml() {
    var st = S.studio;
    if (!st) return '';
    var tpls = (st.templates || []).map(thumbHtml).join('');
    var applied = st.applied || {};
    return '<div class="section-card" id="mtkInvStudio" style="margin-bottom:12px">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
        '<b style="font-size:13.5px">تصميم الدعوة</b>' +
        '<span class="pill" id="mtkInvTplPill" style="font-size:10px">القالب: ' + esc(applied.label || '') + '</span>' +
      '</div>' +
      '<div class="ist-muted" style="margin:4px 0 10px">ستة قوالب جاهزة — نفس القالب يطلع في صفحة الضيف، في الكرت، وفي ملف الطباعة. كل النصوص حيّة، ما فيه نص محروق في الصورة.</div>' +
      feedHtml(st.feed) +
      '<div class="ist-scroll" id="mtkInvThumbs">' + tpls + '</div>' +
      '<div class="ist-row-between" style="margin:10px 0 4px">' +
        '<b style="font-size:12.5px">معاينة كما يشوفها الضيف</b>' +
        '<button class="mini-btn" style="padding:6px 9px;font-size:10.5px" onclick="window.mtkInvTogglePreview()" id="mtkInvToggle">إخفاء</button>' +
      '</div>' +
      '<div id="mtkInvPhoneWrap" class="ist-phone-wrap">' +
        '<div class="ist-phone" id="mtkInvPhone">' +
          '<div class="ist-notch"></div>' +
          '<iframe id="mtkInvFrame" title="معاينة الدعوة" sandbox="allow-same-origin" scrolling="yes"></iframe>' +
        '</div>' +
      '</div>' +
      '<div class="ist-muted" style="text-align:center;margin:6px 0 10px">هذه الصفحة نفسها اللي يفتحها الضيف من رابطه — اسحب داخل الإطار لتشوف أزرار التأكيد.</div>' +
      '<button class="primary full" style="padding:11px;font-size:12.5px" onclick="window.mtkInvOpenReal()">👁 شوف كذا يشوفها الضيف</button>' +
      '<div class="ist-exports">' +
        '<button class="mini-btn" onclick="window.mtkInvPdf(\'a5\')">⤓ PDF A5</button>' +
        '<button class="mini-btn" onclick="window.mtkInvPdf(\'a6\')">⤓ PDF A6</button>' +
        '<button class="mini-btn" onclick="window.mtkInvCard()">🖼 كرت 1080×1920</button>' +
        '<button class="mini-btn" onclick="window.mtkInvPrint()">🖨 نسخة فارغة للطباعة</button>' +
      '</div>' +
      remindersHtml(st.reminders) +
      '<div class="ist-row-between" style="margin-top:10px">' +
        '<span class="ist-muted">تذكير الضيوف تلقائياً</span>' +
        '<button class="mini-btn" id="mtkInvRemBtn" onclick="window.mtkInvRemToggle()">' +
          (st.design && st.design.reminders_enabled ? 'مشغّل ✓' : 'مطفأ') + '</button>' +
      '</div>' +
      '</div>';
  }

  /* ─────────────────── الرسم والإلحاق ─────────────────── */

  function cssOnce() {
    if (el('mtkInvStudioCss')) return;
    var css = document.createElement('style');
    css.id = 'mtkInvStudioCss';
    css.textContent = [
      '#mtkInvStudio .ist-muted{font-size:10.5px;color:#8d7f7a;line-height:1.65}',
      '.ist-row-between{display:flex;justify-content:space-between;align-items:center;gap:8px}',
      '.ist-badge{font-size:10px;font-weight:700;background:#fdeeee;color:#b23b3b;border-radius:999px;padding:2px 9px}',
      '.ist-badge.off{background:#f4f1ef;color:#8d7f7a}',
      '.ist-feed{border:1px solid var(--line);border-radius:14px;padding:9px 10px;margin:8px 0;background:#fffdfa}',
      '.ist-feed-row{display:flex;align-items:center;gap:6px;font-size:11.5px;padding:3px 0;line-height:1.5}',
      '.ist-feed-row .ist-when{margin-inline-start:auto;font-size:9.5px;color:#a99a95;white-space:nowrap}',
      '.ist-dot{width:7px;height:7px;border-radius:50%;flex:0 0 auto}',
      '.ist-dot.ok{background:#2f7d5b}.ist-dot.no{background:#b23b3b}.ist-dot.wait{background:#a06a12}',
      '.ist-seen{margin-top:6px;width:100%;padding:6px;font-size:10.5px}',
      '.ist-rem{display:flex;align-items:center;gap:5px;border-top:1px dashed var(--line);padding:7px 0}',
      '.ist-rem .mini-btn{padding:6px 8px;font-size:10px}',
      '.ist-scroll{display:flex;gap:8px;overflow-x:auto;padding:2px 2px 8px;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch}',
      '.ist-thumb{flex:0 0 auto;border:2px solid transparent;border-radius:14px;padding:3px;background:#fff;scroll-snap-align:start;box-shadow:0 2px 8px rgba(60,30,30,.08)}',
      '.ist-thumb.on{border-color:#c85d70;box-shadow:0 4px 14px rgba(200,93,112,.28)}',
      '.ist-thumb-art{display:block;width:74px;height:132px;overflow:hidden;border-radius:10px;position:relative}',
      '.ist-thumb-in{position:absolute;top:0;right:0;width:148px;height:264px;transform:scale(.5);transform-origin:top right}',
      '.ist-thumb-in .inv{width:148px;height:264px}',
      '.ist-thumb-label{display:block;font-size:9.5px;font-weight:700;color:#6b5d58;text-align:center;margin-top:3px}',
      '.ist-phone-wrap{display:flex;justify-content:center;margin:2px 0 0}',
      '.ist-phone{position:relative;background:#1c1215;border-radius:26px;padding:8px 6px 10px;box-shadow:0 12px 26px rgba(60,25,30,.22)}',
      '.ist-phone iframe{border:0;width:390px;height:800px;border-radius:14px;background:#20171a;transform-origin:top left}',
      '.ist-notch{width:44px;height:4px;border-radius:999px;background:#4a3a3f;margin:0 auto 6px}',
      '.ist-exports{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:8px 0 4px}',
      '.ist-exports .mini-btn{padding:9px;font-size:11px}',
      '.ist-sheet{position:fixed;inset:0;background:rgba(20,12,15,.86);z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px}',
      '.ist-sheet img{max-width:100%;max-height:74vh;border-radius:14px;box-shadow:0 20px 50px rgba(0,0,0,.5)}',
      '.ist-sheet .row{display:flex;gap:8px;margin-top:12px;width:100%;max-width:390px}',
      '.ist-sheet .row a,.ist-sheet .row button{flex:1;padding:12px;border-radius:14px;border:0;font-family:inherit;font-weight:700;font-size:13px;background:#fff;color:#3a2b2b;text-align:center;text-decoration:none}',
      '.ist-sheet .row button.x{flex:0 0 auto;background:#3a2b2b;color:#fff;padding:12px 16px}',
    ].join('\n');
    document.head.appendChild(css);
  }

  /** يضبط مقياس إطار الجوال ليلائم عرض الشاشة. */
  function fitPhone() {
    var wrap = el('mtkInvPhoneWrap');
    var phone = el('mtkInvPhone');
    var frame = el('mtkInvFrame');
    if (!wrap || !phone || !frame) return;
    var avail = wrap.clientWidth || 330;
    var s = Math.min(1, (avail - 14) / PHONE_W);
    frame.style.transform = 'scale(' + s + ')';
    frame.style.width = PHONE_W + 'px';
    frame.style.height = PHONE_H + 'px';
    phone.style.width = Math.round(PHONE_W * s + 12) + 'px';
    phone.style.height = Math.round(PHONE_H * s + 24) + 'px';
    frame.style.position = 'absolute';
    frame.style.top = '18px';
    frame.style.left = '6px';
    wrap.style.height = Math.round(PHONE_H * s + 34) + 'px';
  }

  function paint() {
    var body = el('guestsBody');
    if (!body || !M.signedIn()) return;
    var cur = el('mtkInvStudio');
    if (!S.studio) return;
    if (!cur) {
      var wrap = document.createElement('div');
      wrap.innerHTML = panelHtml();
      var node = wrap.firstElementChild;
      var dataCard = el('mtkInvCard') || el('mtkArtCard');
      if (dataCard && dataCard.parentNode === body) body.insertBefore(node, dataCard.nextSibling);
      else body.insertBefore(node, body.firstChild);
      fitPhone();
      refreshPreview();
      return;
    }
    // موجودة: حدّث الأجزاء المتغيرة فقط (بدون إعادة رسم الإطار).
    var thumbs = el('mtkInvThumbs');
    if (thumbs) thumbs.innerHTML = (S.studio.templates || []).map(thumbHtml).join('');
    var feedBox = cur.querySelector('.ist-feed');
    if (feedBox && S.studio.feed) feedBox.outerHTML = feedHtml(S.studio.feed);
    var pill = el('mtkInvTplPill');
    if (pill && S.studio.applied) pill.textContent = 'القالب: ' + S.studio.applied.label;
    var remBtn = el('mtkInvRemBtn');
    if (remBtn && S.studio.design) remBtn.textContent = S.studio.design.reminders_enabled ? 'مشغّل ✓' : 'مطفأ';
    fitPhone();
  }

  /* ─────────────────── تحميل الحالة ─────────────────── */

  function load() {
    if (!M.signedIn()) return Promise.resolve(null);
    return M.call('/api/invite/studio')
      .then(function (d) {
        S.studio = d;
        S.template = (d.design && d.design.template) || 'auto';
        paint();
        return d;
      })
      .catch(function () { return null; });
  }

  function reload() {
    return M.call('/api/invite/studio').then(function (d) {
      S.studio = d;
      S.template = (d.design && d.design.template) || 'auto';
      paint();
      return d;
    }).catch(function () { return null; });
  }

  /* ─────────────────── الأفعال ─────────────────── */

  window.mtkInvPick = function (key) {
    if (!key) return;
    S.template = key;
    var thumbs = el('mtkInvThumbs');
    if (thumbs) thumbs.innerHTML = (S.studio && S.studio.templates || []).map(thumbHtml).join('');
    refreshPreview();
    M.call('/api/invite/design', { method: 'PATCH', body: { template: key } })
      .then(function (d) {
        if (S.studio) {
          S.studio.design = d.design;
          S.studio.applied = d.applied;
        }
        paint();
        M.toast(d.message || 'القالب تغيّر');
      })
      .catch(function (e) { M.toast(e.message); });
  };

  window.mtkInvTogglePreview = function () {
    var wrap = el('mtkInvPhoneWrap');
    var btn = el('mtkInvToggle');
    if (!wrap) return;
    S.open = !S.open;
    wrap.style.display = S.open ? 'flex' : 'none';
    if (btn) btn.textContent = S.open ? 'إخفاء' : 'إظهار';
    if (S.open) fitPhone();
  };

  window.mtkInvOpenReal = function () {
    var url = (S.studio && S.studio.preview_url) || null;
    if (!url) { M.toast('المعاينة ما جهزت بعد'); return; }
    window.open(url, '_blank', 'noopener');
  };

  window.mtkInvSeen = function () {
    M.call('/api/invite/feed/seen', { method: 'POST', body: {} })
      .then(function (d) {
        if (S.studio) S.studio.feed = d.feed;
        paint();
      })
      .catch(function (e) { M.toast(e.message); });
  };

  window.mtkInvSent = function (id) {
    M.call('/api/invite/reminders/' + id + '/sent', { method: 'POST', body: {} })
      .then(function () { setTimeout(reload, 1200); })
      .catch(function () { /* ما نكسر الشاشة */ });
  };

  window.mtkInvRemToggle = function () {
    var on = !(S.studio && S.studio.design && S.studio.design.reminders_enabled);
    M.call('/api/invite/design', { method: 'PATCH', body: { reminders_enabled: on } })
      .then(function (d) {
        if (S.studio) S.studio.design = d.design;
        paint();
        M.toast(on ? 'التذكيرات صارت تشتغل' : 'وقفنا التذكيرات لهذي المناسبة');
      })
      .catch(function (e) { M.toast(e.message); });
  };

  window.mtkInvPrint = function () {
    var base = S.studio && S.studio.print_url;
    if (!base) { M.toast('أضف ضيفاً واحداً على الأقل — ملف الطباعة يبني على رابط دعوة'); return; }
    window.open(base + '?blank=1', '_blank', 'noopener');
  };

  /* ─────────────────── التصدير: PDF والكرت ─────────────────── */

  function fontsReady() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all([
      document.fonts.load('700 120px Amiri'),
      document.fonts.load('400 40px Tajawal'),
      document.fonts.load('700 40px Tajawal'),
    ]).then(function () { return document.fonts.ready; }).catch(function () { return null; });
  }

  function currentView() {
    var v = S.view || draft();
    if (!v.guest_name) {
      v.guest_name = (S.studio && S.studio.invitation && S.studio.invitation.guest_name) || 'ضيفنا العزيز';
    }
    return v;
  }

  function shareOrSave(blob, name, title) {
    var file;
    try { file = new File([blob], name, { type: blob.type }); } catch (e) { file = null; }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      return navigator.share({ files: [file], title: title }).then(function () { return true; }, function () { return save(); });
    }
    return Promise.resolve(save());
    function save() {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      return true;
    }
  }

  window.mtkInvPdf = function (size) {
    var T = window.INVITE_TPL;
    var key = size === 'a6' ? 'a6' : 'a5';
    if (!T) { M.toast('ملف القوالب ما حمّل — حدّث الصفحة'); return; }
    var px = key === 'a6' ? [1240, 1748] : [1748, 2481];
    var pt = key === 'a6' ? [298, 420] : [420, 595];
    M.toast('نجهّز PDF ' + key.toUpperCase() + '…');
    fontsReady().then(function () {
      try {
        var c = document.createElement('canvas');
        c.width = px[0]; c.height = px[1];
        T.poster(c, currentView(), { guest: true });
        var b64 = c.toDataURL('image/jpeg', 0.92).split(',')[1];
        var blob = T.pdfFromJpeg(b64, c.width, c.height, pt[0], pt[1]);
        return shareOrSave(blob, 'invitation-' + key + '.pdf', 'دعوة').then(function () { M.toast('جاهز — PDF ' + key.toUpperCase()); });
      } catch (e) {
        M.toast('ما قدرنا نجهّز الملف');
        return null;
      }
    });
  };

  window.mtkInvCard = function () {
    var T = window.INVITE_TPL;
    if (!T) { M.toast('ملف القوالب ما حمّل — حدّث الصفحة'); return; }
    fontsReady().then(function () {
      var c = document.createElement('canvas');
      c.width = 1080; c.height = 1920;
      T.poster(c, currentView(), { guest: false });
      var url = c.toDataURL('image/jpeg', 0.92);
      showSheet(url, 'كرت الدعوة 1080×1920');
    });
  };

  function showSheet(url, title) {
    var old = el('mtkInvSheet');
    if (old) old.remove();
    var sheet = document.createElement('div');
    sheet.id = 'mtkInvSheet';
    sheet.className = 'ist-sheet';
    sheet.innerHTML = '<img src="' + url + '" alt="' + esc(title) + '">' +
      '<div class="row"><a href="' + url + '" download="invitation-card.jpg">⤓ نزّل الكرت</a>' +
      '<button class="x" onclick="document.getElementById(\'mtkInvSheet\').remove()">إغلاق</button></div>';
    document.body.appendChild(sheet);
  }

  /* ─────────────────── الربط بالشاشة ─────────────────── */

  function schedule() {
    if (S.timer2) return;
    S.timer2 = setTimeout(function () {
      S.timer2 = null;
      var body = el('guestsBody');
      if (!body || !M.signedIn()) return;
      if (body.textContent && body.textContent.trim().length < 40) return; // تحميل أو رسالة دخول
      if (!S.studio) { load(); return; }
      if (!el('mtkInvStudio')) paint();
      else fitPhone();
    }, 120);
  }

  function bindDraftInputs() {
    IDS.forEach(function (id) {
      var e = el(id);
      if (!e || e.__istBound) return;
      e.__istBound = true;
      e.addEventListener('input', schedulePreview);
    });
  }

  function startPolling() {
    if (S.poll) return;
    S.poll = setInterval(function () {
      if (document.hidden || !el('mtkInvStudio') || !M.signedIn()) return;
      M.call('/api/invite/feed').then(function (d) {
        if (!S.studio || !d.feed) return;
        var before = (S.studio.feed && S.studio.feed.unread) || 0;
        S.studio.feed = d.feed;
        paint();
        if (d.feed.unread > before) M.toast('وصل رد جديد من ضيف');
      }).catch(function () { /* تجاهل */ });
    }, 20000);
  }

  function boot() {
    cssOnce();
    if (typeof MutationObserver === 'function') {
      new MutationObserver(function () {
        bindDraftInputs();
        schedule();
      }).observe(document.body, { childList: true, subtree: true });
    }
    M.onGo('guests', function () { bindDraftInputs(); schedule(); });
    schedule();
    startPolling();
  }

  window.MTKInvStudio = {
    reload: reload,
    load: load,
    _draft: draft,
    _state: function () { return S; },
    _fit: fitPhone,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

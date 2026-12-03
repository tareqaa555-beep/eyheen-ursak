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
      palette: (S.studio && S.studio.design && S.studio.design.palette) || 'original',
      verse: (S.studio && S.studio.design && S.studio.design.verse) || 'auto',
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

  /* ─────────────────── اللون والآية والصورة ─────────────────── */

  function paletteHtml(st) {
    var T = window.INVITE_TPL;
    if (!T || !T.PALETTES) return '';
    var cur = (st.design && st.design.palette) || 'original';
    var chips = T.PALETTES.map(function (p) {
      var sw = p.bg ? 'background:linear-gradient(135deg,' + p.bg[0] + ',' + p.bg[1] + ',' + p.bg[2] + ');border:1px solid ' + p.gold
        : 'background:#fff;border:1px dashed #c9bcb6';
      return '<button type="button" class="ist-pal' + (cur === p.key ? ' on' : '') + '" style="' + sw + '" title="' + esc(p.label) + '" onclick="window.mtkInvPalette(\'' + esc(p.key) + '\')">' +
        '<span>' + esc(p.label) + '</span></button>';
    }).join('');
    return '<div class="ist-muted" style="margin:10px 0 4px">لون الدعوة — تختاره أنت، مو من القاعة</div>' +
      '<div class="ist-pals" id="mtkInvPals">' + chips + '</div>';
  }

  function verseHtml(st) {
    var T = window.INVITE_TPL;
    if (!T) return '';
    var cur = (st.design && st.design.verse) || 'auto';
    var isWed = ['wedding', 'engagement'].indexOf((st.applied && st.applied.key) || '') !== -1;
    var opts = [['auto', isWed ? 'آية كاملة (افتراضي)' : 'بلا آية (افتراضي)'], ['full', 'الآية كاملة'], ['short', 'النسخة القصيرة'], ['none', 'بدون آية']];
    var chips = opts.map(function (o) {
      return '<button type="button" class="ist-vopt' + (cur === o[0] ? ' on' : '') + '" onclick="window.mtkInvVerse(\'' + o[0] + '\')">' + o[1] + '</button>';
    }).join('');
    return '<div class="ist-muted" style="margin:12px 0 4px">آية سورة الروم ٢١ — نصّها ما يتغيّر ولا ينقص حرف</div>' +
      '<div class="ist-verses" id="mtkInvVerses">' + chips + '</div>';
  }

  function photoHtml(st) {
    var has = st.design && st.design.has_photo;
    return '<div class="ist-muted" style="margin:12px 0 4px">صورة الدعوة — اختيارية، والقوالب ترسم زخرفتها بدونها</div>' +
      '<div class="ist-photo-row">' +
        '<button class="mini-btn" onclick="window.mtkInvPhotoPick()">' + (has ? '🖼 بدّل الصورة' : '🖼 أضف صورة') + '</button>' +
        (has ? '<button class="mini-btn" onclick="window.mtkInvPhotoClear()">✕ شيلها</button>' : '') +
      '</div>' +
      '<input type="file" id="mtkInvPhotoFile" accept="image/*" style="display:none" onchange="window.mtkInvPhotoChosen(this)">';
  }

  window.mtkInvPalette = function (key) {
    M.call('/api/invite/design', { method: 'PATCH', body: { palette: key } })
      .then(function (d) {
        S.studio = Object.assign({}, S.studio, { design: d.design, applied: d.applied });
        var box = el('mtkInvPals');
        if (box) box.outerHTML = paletteHtml(S.studio);
        window.mtkInvPick(S.template === 'auto' ? (d.applied && d.applied.key) : S.template);
        refreshPreview();
      })
      .catch(function (e) { M.toast(e.message); });
  };

  window.mtkInvVerse = function (v) {
    M.call('/api/invite/design', { method: 'PATCH', body: { verse: v } })
      .then(function (d) {
        S.studio = Object.assign({}, S.studio, { design: d.design, applied: d.applied });
        var box = el('mtkInvVerses');
        if (box) box.outerHTML = verseHtml(S.studio);
        refreshPreview();
      })
      .catch(function (e) { M.toast(e.message); });
  };

  window.mtkInvPhotoPick = function () {
    var f = el('mtkInvPhotoFile');
    if (f) f.click();
  };

  window.mtkInvPhotoClear = function () {
    M.call('/api/invite/photo', { method: 'DELETE', body: {} })
      .then(function () { reload(); M.toast('انشالت الصورة'); })
      .catch(function (e) { M.toast(e.message); });
  };

  /** قصّ على الجهاز: سحب + تكبير، ثم إعادة ترميز (بيانات الموقع تزول). */
  window.mtkInvPhotoChosen = function (input) {
    var file = input && input.files && input.files[0];
    if (!file) return;
    input.value = '';
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () { openCropper(img); };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  function openCropper(img) {
    var size = 288;
    var state = { zoom: 1, ox: 0, oy: 0, drag: false, px: 0, py: 0 };
    var overlay = document.createElement('div');
    overlay.id = 'mtkInvCrop';
    overlay.innerHTML =
      '<div class="ic-box">' +
        '<b style="font-size:13px">قصّ الصورة داخل الكادر</b>' +
        '<div class="ist-muted" style="margin:3px 0 8px">اسحب الصورة بإصبعك، وكبّر بالشريط — الصورة تُقصّ تلقائياً على شكل القالب.</div>' +
        '<canvas id="icCanvas" width="' + size + '" height="' + size + '"></canvas>' +
        '<input type="range" id="icZoom" min="1" max="4" step="0.02" value="1" style="width:100%;margin-top:8px">' +
        '<div class="ist-row-between" style="margin-top:10px">' +
          '<button class="mini-btn" id="icCancel">إلغاء</button>' +
          '<button class="primary" id="icSave" style="padding:9px 16px;font-size:12px">احفظ الصورة</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(overlay);
    var cv = el('icCanvas');
    var ctx = cv.getContext('2d');
    var base = Math.max(size / img.width, size / img.height);

    function draw() {
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); ctx.clip();
      var s = base * state.zoom;
      var w = img.width * s;
      var h = img.height * s;
      ctx.drawImage(img, (size - w) / 2 + state.ox, (size - h) / 2 + state.oy, w, h);
      ctx.restore();
      ctx.strokeStyle = '#c85d70'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2); ctx.stroke();
    }
    draw();

    el('icZoom').oninput = function () { state.zoom = Number(this.value) || 1; draw(); };
    cv.addEventListener('pointerdown', function (e) { state.drag = true; state.px = e.clientX; state.py = e.clientY; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', function (e) {
      if (!state.drag) return;
      state.ox += e.clientX - state.px; state.oy += e.clientY - state.py;
      state.px = e.clientX; state.py = e.clientY;
      draw();
    });
    cv.addEventListener('pointerup', function () { state.drag = false; });
    el('icCancel').onclick = function () { overlay.remove(); };
    el('icSave').onclick = function () {
      var out = document.createElement('canvas');
      out.width = 800; out.height = 800;
      var o = out.getContext('2d');
      var k = 800 / size;
      o.fillStyle = '#fff'; o.fillRect(0, 0, 800, 800);
      var s = base * state.zoom * k;
      var w = img.width * s;
      var h = img.height * s;
      o.drawImage(img, (800 - w) / 2 + state.ox * k, (800 - h) / 2 + state.oy * k, w, h);
      var data = out.toDataURL('image/jpeg', 0.86);
      el('icSave').disabled = true;
      el('icSave').textContent = 'جاري الرفع…';
      M.call('/api/invite/photo', { method: 'POST', body: { data: data } })
        .then(function (d) {
          overlay.remove();
          S.studio = Object.assign({}, S.studio, { design: d.design });
          reload();
          M.toast('انحفظت الصورة — تطلع في الدعوة والكرت والطباعة');
        })
        .catch(function (e) {
          el('icSave').disabled = false;
          el('icSave').textContent = 'احفظ الصورة';
          M.toast(e.message);
        });
    };
  }

  /* ─────────────────── أنماط إضافية: اللون والآية والصورة ─────────────────── */

  function cssExtra() {
    if (el('mtkInvStudioCss2')) return;
    var css = document.createElement('style');
    css.id = 'mtkInvStudioCss2';
    css.textContent = [
      '#mtkInvStudio .ist-pals{display:flex;gap:6px;overflow-x:auto;padding:2px 0 6px}',
      '#mtkInvStudio .ist-pal{flex:0 0 auto;width:64px;height:44px;border-radius:9px;display:flex;align-items:flex-end;justify-content:center;padding:3px}',
      '#mtkInvStudio .ist-pal span{font-size:8.5px;line-height:1.1;background:rgba(255,255,255,.9);color:#3a2b30;border-radius:4px;padding:1px 3px;text-align:center}',
      '#mtkInvStudio .ist-pal.on{outline:2px solid #c85d70;outline-offset:1px}',
      '#mtkInvStudio .ist-verses{display:flex;flex-wrap:wrap;gap:6px}',
      '#mtkInvStudio .ist-vopt{font-size:10.5px;border:1px solid #e2d8d3;background:#fff;border-radius:999px;padding:5px 10px;color:#5a4a44}',
      '#mtkInvStudio .ist-vopt.on{background:#c85d70;border-color:#c85d70;color:#fff;font-weight:700}',
      '#mtkInvStudio .ist-photo-row{display:flex;gap:6px;flex-wrap:wrap}',
      '#mtkInvStudio .ist-wish{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;padding:8px 0;border-bottom:1px solid #f0e7e2}',
      '#mtkInvStudio .ist-wish div{display:flex;flex-direction:column;gap:2px}',
      '#mtkInvStudio .ist-wish b{font-size:11px;color:#a8536a}',
      '#mtkInvStudio .ist-wish span{font-size:11.5px;color:#4a3a36;line-height:1.5}',
      '#mtkInvStudio .ist-wish.off{opacity:.42}',
      '#mtkInvStudio .ist-check{margin-top:6px;max-height:200px;overflow-y:auto}',
      '#mtkInvStudio .ist-check-row{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;background:#fff;border:1px solid #efe6e1;border-radius:9px;padding:8px 10px;margin-bottom:5px;font-family:inherit;font-size:11.5px;color:#4a3a36;text-align:right}',
      '#mtkInvStudio .ist-check-row.on{background:#eef7f0;border-color:#cfe6d5}',
      '#mtkInvStudio .ist-check-row b{font-size:10.5px;color:#8d7f7a;font-weight:700}',
      '#mtkInvShops{position:fixed;inset:0;z-index:9999;background:rgba(24,16,18,.62);display:flex;align-items:center;justify-content:center;padding:16px;font-family:Tajawal,sans-serif;direction:rtl}',
      '#mtkInvCrop{position:fixed;inset:0;z-index:9999;background:rgba(24,16,18,.62);display:flex;align-items:center;justify-content:center;padding:16px}',
      '#mtkInvCrop .ic-box{background:#fff;border-radius:16px;padding:14px;max-width:340px;width:100%;text-align:center;font-family:Tajawal,sans-serif;direction:rtl}',
      '#mtkInvCrop canvas{width:100%;max-width:288px;height:auto;border-radius:12px;touch-action:none;cursor:grab;background:#f4efec}',
    ].join('');
    document.head.appendChild(css);
  }

  /* ─────────────────── حضور بالاسم + المطابع ─────────────────── */

  function checkinHtml() {
    var c = S.checkin || { total: 0, attended: 0, items: [] };
    return '<div class="ist-muted" style="margin:14px 0 4px">حضور بالاسم — من ' + c.total + ' ضيف، حضر ' + c.attended + '</div>' +
      '<input id="mtkInvCheckQ" placeholder="اكتب اسم الضيف…" oninput="window.mtkInvCheckSearch(this.value)"' +
      ' style="width:100%;padding:9px 11px;border:1px solid #e6dad3;border-radius:9px;font-family:inherit;font-size:11.5px">' +
      '<div id="mtkInvCheckList" class="ist-check">' + checkinListHtml() + '</div>' +
      '<button class="mini-btn" style="margin-top:8px" onclick="window.mtkInvPrintShops()">🖨 اطلب طباعة — مطابع شريكة</button>';
  }

  function checkinListHtml() {
    var c = S.checkin || { items: [] };
    if (!(c.items || []).length) return '<div class="ist-muted" style="padding:6px 0">لا نتائج — جرّب جزء من الاسم.</div>';
    return c.items.slice(0, 12).map(function (g) {
      return '<button class="ist-check-row' + (g.attended ? ' on' : '') + '" onclick="window.mtkInvCheckToggle(' + g.id + ',' + (g.attended ? 'false' : 'true') + ')">' +
        '<span>' + esc(g.name) + '</span><b>' + (g.attended ? 'حضر ✓' : 'لم يحضر') + '</b></button>';
    }).join('');
  }

  var checkTimer = null;
  window.mtkInvCheckSearch = function (q) {
    if (checkTimer) clearTimeout(checkTimer);
    checkTimer = setTimeout(function () {
      M.call('/api/invite/checkin?q=' + encodeURIComponent(String(q || '')))
        .then(function (d) {
          S.checkin = d;
          var box = el('mtkInvCheckList');
          if (box) box.innerHTML = checkinListHtml();
        })
        .catch(function () { /* ما نكسر الشاشة */ });
    }, 220);
  };

  window.mtkInvCheckToggle = function (id, attended) {
    M.call('/api/invite/checkin/' + id, { method: 'POST', body: { attended: attended } })
      .then(function () {
        var q = el('mtkInvCheckQ');
        return M.call('/api/invite/checkin?q=' + encodeURIComponent(q ? q.value : ''));
      })
      .then(function (d) {
        S.checkin = d;
        var box = el('mtkInvCheckList');
        if (box) box.innerHTML = checkinListHtml();
        M.toast(attended ? 'سجّلنا الحضور' : 'ألغينا الحضور');
      })
      .catch(function (e) { M.toast(e.message); });
  };

  window.mtkInvPrintShops = function () {
    M.call('/api/invite/print-shops')
      .then(function (d) {
        var rows = (d.shops || []).map(function (s) {
          return '<div class="ist-check-row"><span>' + esc(s.name) + (s.area ? '<br><small style="font-size:10px;color:#8d7f7a">' + esc(s.area) + '</small>' : '') + '</span>' +
            (s.phone ? '<a href="tel:+967' + esc(String(s.phone).replace(/^0/, '')) + '" style="color:#a8536a;font-weight:700;text-decoration:none">' + esc(s.phone) + '</a>' : '<b>—</b>') + '</div>';
        }).join('') || '<div class="ist-muted" style="padding:6px 0">ما فيه مطبعة شريكة بعد — نضيفها بموافقتها، وما ننشر رقم قبل إذنها.</div>';
        var box = document.createElement('div');
        box.id = 'mtkInvShops';
        box.innerHTML = '<div class="ic-box" style="max-width:360px;text-align:right">' +
          '<b style="font-size:13px">اطبع دعوتك</b>' +
          '<div class="ist-muted" style="margin:6px 0 8px">' + esc(d.spec) + '</div>' + rows +
          '<div class="ist-muted" style="margin-top:8px">' + esc(d.share_note) + '</div>' +
          '<button class="mini-btn" style="margin-top:10px" onclick="document.getElementById(\'mtkInvShops\').remove()">إغلاق</button></div>';
        document.body.appendChild(box);
      })
      .catch(function (e) { M.toast(e.message); });
  };

  /* ─────────────────── صورة الآية (خط الثلث) ─────────────────── */

  function verseImgHtml(st) {
    var d = (st && st.design) || {};
    if (d.has_verse_image) {
      return '<div class="ist-muted" style="margin:14px 0 4px">صورة الآية — أعلى الكرت فوق الأسماء</div>' +
        '<div class="ist-row-between">' +
          '<img src="' + esc(d.verse_image_url) + '" alt="آية" style="max-width:120px;max-height:52px;background:#f3ece7;border-radius:8px;padding:4px">' +
          '<button class="mini-btn" onclick="window.mtkInvVerseDel()">✕ إزالة</button>' +
        '</div>' +
        '<div class="ist-muted" style="margin-top:6px">بدونها ترجع الآية المكتوبة بخط Amiri Quran.</div>';
    }
    return '<div class="ist-muted" style="margin:14px 0 4px">صورة الآية (اختياري) — مخطوطة بخط الثلث من خطّاط</div>' +
      '<div class="ist-muted" style="font-size:10.5px;line-height:1.6;margin-bottom:6px">صوّر المخطوطة على ورق أبيض، بإضاءة مستوية، من فوق مباشرة.</div>' +
      '<div class="ist-photo-row">' +
        '<label class="mini-btn" style="cursor:pointer">📷 اختر الصورة' +
          '<input type="file" accept="image/*" style="display:none" onchange="window.mtkInvVersePick(this)"></label>' +
        '<select id="mtkInvVerseMode" style="font-family:inherit;font-size:11px;padding:6px;border-radius:8px;border:1px solid #e6dad3">' +
          '<option value="black">خلفية سوداء</option><option value="white">خلفية بيضاء</option></select>' +
      '</div>';
  }

  window.mtkInvVerseDel = function () {
    M.call('/api/invite/verse-image', { method: 'DELETE', body: {} })
      .then(function () { reload(); M.toast('انشالت الصورة — رجعت الآية المكتوبة'); })
      .catch(function (e) { M.toast(e.message); });
  };

  window.mtkInvVersePick = function (input) {
    var f = input && input.files && input.files[0];
    if (!f) return;
    var mode = (el('mtkInvVerseMode') || {}).value || 'black';
    var fr = new FileReader();
    fr.onload = function () {
      var im = new Image();
      im.onload = function () { processVerse(im, mode); };
      im.onerror = function () { M.toast('ما قدرنا نقرأ الصورة'); };
      im.src = String(fr.result);
    };
    fr.readAsDataURL(f);
  };

  function processVerse(im, mode) {
    var W = im.naturalWidth, H = im.naturalHeight;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var x = c.getContext('2d');
    x.drawImage(im, 0, 0);
    var data = x.getImageData(0, 0, W, H);
    var d = data.data;
    var minx = W, maxx = 0, miny = H, maxy = 0;
    for (var i = 0; i < d.length; i += 4) {
      var L = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      var a;
      if (mode === 'white') {
        a = (235 - L) / 235;
        if (a < 0) a = 0; if (a > 1) a = 1;
      } else {
        a = L / 255;
        if (a < 0.16) a = 0;
        var f = 255 / Math.max(L, 1);
        d[i] = Math.min(255, d[i] * f | 0);
        d[i + 1] = Math.min(255, d[i + 1] * f | 0);
        d[i + 2] = Math.min(255, d[i + 2] * f | 0);
      }
      a = Math.round(a * 16) / 16;
      d[i + 3] = Math.round(a * 255);
      if (a > 0.05) {
        var px = (i / 4) % W, py = Math.floor((i / 4) / W);
        if (px < minx) minx = px; if (px > maxx) maxx = px;
        if (py < miny) miny = py; if (py > maxy) maxy = py;
      }
    }
    x.putImageData(data, 0, 0);
    if (maxx <= minx || maxy <= miny) { M.toast('الصورة فاضية — جرّب صورة أوضح'); return; }
    var pad = Math.round(Math.max(maxx - minx, maxy - miny) * 0.01);
    var cx0 = Math.max(0, minx - pad), cy0 = Math.max(0, miny - pad);
    var cw = Math.min(W - cx0, maxx - minx + pad * 2), ch = Math.min(H - cy0, maxy - miny + pad * 2);
    var out = document.createElement('canvas');
    out.width = cw; out.height = ch;
    out.getContext('2d').drawImage(c, cx0, cy0, cw, ch, 0, 0, cw, ch);
    shipVerse(out, 0);
  }

  function shipVerse(canvas, tryN) {
    var url = canvas.toDataURL('image/png');
    if (url.length > 520000 && tryN < 4) {
      var s = 0.85;
      var c2 = document.createElement('canvas');
      c2.width = Math.round(canvas.width * s);
      c2.height = Math.round(canvas.height * s);
      var ctx2 = c2.getContext('2d');
      ctx2.imageSmoothingQuality = 'high';
      ctx2.drawImage(canvas, 0, 0, c2.width, c2.height);
      shipVerse(c2, tryN + 1);
      return;
    }
    M.call('/api/invite/verse-image', { method: 'POST', body: { data: url, width: canvas.width, height: canvas.height } })
      .then(function (r) {
        reload();
        M.toast('انحفظت صورة الآية (' + Math.round(url.length * 0.75 / 1024) + ' كيلوبايت)');
      })
      .catch(function (e) { M.toast(e.message); });
  }

  /* ─────────────────── صفحة الشكر ─────────────────── */

  window.mtkInvThanksPhoto = function (input) {
    var f = input && input.files && input.files[0];
    if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      var im = new Image();
      im.onload = function () {
        var sc = Math.min(1, 1200 / im.naturalWidth);
        var c = document.createElement('canvas');
        c.width = Math.round(im.naturalWidth * sc);
        c.height = Math.round(im.naturalHeight * sc);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        M.call('/api/invite/thanks-photo', { method: 'POST', body: { data: c.toDataURL('image/jpeg', 0.9) } })
          .then(function () { reload(); M.toast('صورة الشكر انحفظت'); })
          .catch(function (e) { M.toast(e.message); });
      };
      im.onerror = function () { M.toast('ما قدرنا نقرأ الصورة'); };
      im.src = String(fr.result);
    };
    fr.readAsDataURL(f);
  };

  window.mtkInvThanksPhotoDel = function () {
    M.call('/api/invite/thanks-photo', { method: 'DELETE', body: {} })
      .then(function () { reload(); M.toast('انشالت صورة الشكر'); })
      .catch(function (e) { M.toast(e.message); });
  };

  function thanksHtml(st) {
    var d = (st && st.design) || {};
    var on = d.thanks_enabled !== false;
    return '<div class="ist-muted" style="margin:14px 0 4px">بعد يوم المناسبة — نفس رابط الضيف يتحوّل لصفحة شكر</div>' +
      '<div class="ist-row-between">' +
        '<span style="font-size:11.5px">صفحة الشكر</span>' +
        '<button class="mini-btn" onclick="window.mtkInvThanksToggle()">' + (on ? 'مشغّلة ✓' : 'مطفأة') + '</button>' +
      '</div>' +
      (on ? '<input id="mtkInvThanksText" maxlength="160" value="' + esc(d.thanks_text || '') + '" placeholder="سطر الشكر اللي يظهر للضيوف"' +
        ' style="width:100%;margin-top:6px;padding:9px 11px;border:1px solid #e6dad3;border-radius:9px;font-family:inherit;font-size:11.5px"' +
        ' onchange="window.mtkInvThanksSave(this.value)">' +
        '<div class="ist-muted" style="margin-top:4px">انفتحت ' + Number(d.thanks_views || 0) + ' مرة بعد المناسبة</div>' +
        '<div class="ist-photo-row" style="margin-top:8px;align-items:center;gap:8px">' +
          (d.has_thanks_photo
            ? '<img src="' + esc(d.thanks_photo_url) + '" alt="صورة الشكر" style="max-width:84px;max-height:84px;border-radius:9px">'
            : '<span class="ist-muted" style="font-size:10.5px">بدون صورة — تظهر صورة شكر افتراضية أنيقة</span>') +
          '<label class="mini-btn" style="cursor:pointer">📷 صورة الشكر' +
            '<input type="file" accept="image/*" style="display:none" onchange="window.mtkInvThanksPhoto(this)"></label>' +
          (d.has_thanks_photo ? '<button class="mini-btn" onclick="window.mtkInvThanksPhotoDel()">✕</button>' : '') +
        '</div>' : '');
  }

  window.mtkInvThanksToggle = function () {
    var on = !(S.studio && S.studio.design && S.studio.design.thanks_enabled !== false);
    M.call('/api/invite/design', { method: 'PATCH', body: { thanks_enabled: on } })
      .then(function (d) { if (S.studio) S.studio.design = d.design; paint(); M.toast(on ? 'صفحة الشكر تشتغل بعد المناسبة' : 'وقّفنا صفحة الشكر'); })
      .catch(function (e) { M.toast(e.message); });
  };

  window.mtkInvThanksSave = function (val) {
    M.call('/api/invite/design', { method: 'PATCH', body: { thanks_text: String(val || '') } })
      .then(function (d) { if (S.studio) S.studio.design = d.design; M.toast('انحفظ سطر الشكر'); })
      .catch(function (e) { M.toast(e.message); });
  };

  /* ─────────────────── الرسالة الصوتية ─────────────────── */

  function voiceHtml(st) {
    var d = (st && st.design) || {};
    if (d.has_voice) {
      return '<div class="ist-muted" style="margin:14px 0 4px">رسالتك الصوتية — الضيف يسمعها بضغطة تشغيل</div>' +
        '<div class="ist-row-between" id="mtkInvVoice">' +
          '<audio controls preload="none" src="' + esc(d.voice_url) + '" style="height:32px;flex:1"></audio>' +
          '<button class="mini-btn" onclick="window.mtkInvVoiceDel()">✕</button>' +
        '</div>' +
        '<button class="mini-btn" style="margin-top:6px" onclick="window.mtkInvVoiceRec()">🎙 سجّل من جديد</button>';
    }
    return '<div class="ist-muted" style="margin:14px 0 4px">رسالة صوتية اختيارية (٣٠ ثانية) — يقول فيها صاحب المناسبة كلمة للضيوف</div>' +
      '<div id="mtkInvVoice">' +
        '<button class="mini-btn" onclick="window.mtkInvVoiceRec()">🎙 سجّل رسالة صوتية</button>' +
        '<span class="ist-muted" id="mtkInvVoiceState" style="margin-inline-start:8px"></span>' +
      '</div>';
  }

  window.mtkInvVoiceDel = function () {
    M.call('/api/invite/voice', { method: 'DELETE', body: {} })
      .then(function () { reload(); M.toast('انشال التسجيل'); })
      .catch(function (e) { M.toast(e.message); });
  };

  var voiceRec = null;
  var voiceChunks = [];
  var voiceStart = 0;
  var voiceTimer = null;

  window.mtkInvVoiceRec = function () {
    if (voiceRec && voiceRec.state === 'recording') { stopVoice(); return; }
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      M.toast('متصفحك ما يدعم التسجيل — افتح الاستوديو من كروم');
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var type = '';
      ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].forEach(function (t) {
        if (!type && window.MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) type = t;
      });
      voiceChunks = [];
      voiceRec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 24000 } : undefined);
      voiceStart = Date.now();
      voiceRec.ondataavailable = function (e) { if (e.data && e.data.size) voiceChunks.push(e.data); };
      voiceRec.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        var secs = Math.min(30, Math.round((Date.now() - voiceStart) / 1000));
        var blob = new Blob(voiceChunks, { type: (voiceRec && voiceRec.mimeType) || 'audio/webm' });
        uploadVoice(blob, secs);
      };
      voiceRec.start();
      setVoiceState('● جاري التسجيل… اضغط «إيقاف» عند الانتهاء');
      voiceTimer = setTimeout(stopVoice, 30000);
    }).catch(function () {
      M.toast('ما قدرنا نفتح المايك — اسمح للمتصفح بالميكروفون');
    });
  };

  function stopVoice() {
    if (voiceTimer) { clearTimeout(voiceTimer); voiceTimer = null; }
    if (voiceRec && voiceRec.state === 'recording') {
      setVoiceState('جاري الحفظ…');
      voiceRec.stop();
    }
  }

  function setVoiceState(txt) {
    var s = el('mtkInvVoiceState');
    if (s) s.textContent = txt;
  }

  function uploadVoice(blob, secs) {
    var reader = new FileReader();
    reader.onload = function () {
      M.call('/api/invite/voice', { method: 'POST', body: { data: String(reader.result), secs: secs } })
        .then(function (d) {
          S.studio = Object.assign({}, S.studio, { design: d.design });
          reload();
          M.toast('انحفظ التسجيل (' + secs + ' ثانية، ' + Math.round(blob.size / 1024) + ' كيلوبايت)');
        })
        .catch(function (e) { M.toast(e.message); });
    };
    reader.readAsDataURL(blob);
  }

  /* ─────────────────── دفتر التهاني ─────────────────── */

  function wishesHtml(st) {
    var w = S.wishes || { total: 0, shown: 0, items: [] };
    var items = (w.items || []).slice(0, 6);
    var rows = items.map(function (it) {
      return '<div class="ist-wish' + (it.hidden ? ' off' : '') + '">' +
        '<div><b>' + esc(it.name) + '</b><span>' + esc(it.text) + '</span></div>' +
        '<button class="mini-btn" onclick="window.mtkInvWishHide(' + it.id + ')">' +
        (it.hidden ? 'أظهر' : 'إخفاء') + '</button></div>';
    }).join('');
    return '<div class="ist-muted" style="margin:14px 0 4px">دفتر التهاني — ما يظهر لأحد غيرك</div>' +
      '<div class="ist-wishes" id="mtkInvWishes">' +
        (items.length ? rows : '<div class="ist-muted">ما وصلت تهنئات بعد — الضيف يبارك من صفحته.</div>') +
      '</div>' +
      (w.total ? '<div class="ist-row-between" style="margin-top:8px"><span class="ist-muted">' + w.total + ' تهنئة · ' + w.shown + ' ظاهرة</span>' +
        '<button class="mini-btn" onclick="window.mtkInvWishesPdf()">⤓ تذكار PDF</button></div>' : '');
  }

  window.mtkInvWishHide = function (id) {
    M.call('/api/invite/wishes/' + id + '/hide', { method: 'POST', body: {} })
      .then(function (d) { M.toast(d.hidden ? 'انخفت — ما تظهر' : 'رجعت تظهر'); return reload(); })
      .catch(function (e) { M.toast(e.message); });
  };

  function loadWishes() {
    return M.call('/api/invite/wishes')
      .then(function (d) { S.wishes = d; return d; })
      .catch(function () { return null; });
  }

  /** تذكار بعد المناسبة: صفحة A4 فيها التهاني الظاهرة. */
  window.mtkInvWishesPdf = function () {
    var T = window.INVITE_TPL;
    if (!T) { M.toast('ملف القوالب ما حمّل — حدّث الصفحة'); return; }
    var items = ((S.wishes && S.wishes.items) || []).filter(function (x) { return !x.hidden; });
    if (!items.length) { M.toast('ما فيه تهنئات ظاهرة'); return; }
    fontsReady().then(function () {
      var W = 1240, H = 1754;
      var c = document.createElement('canvas'); c.width = W; c.height = H;
      var x = c.getContext('2d');
      x.fillStyle = '#fdf7f3'; x.fillRect(0, 0, W, H);
      x.direction = 'rtl'; x.textAlign = 'center';
      x.fillStyle = '#3d0f18';
      x.font = '700 64px Amiri, serif';
      x.fillText('دفتر التهاني', W / 2, 150);
      var title = (S.studio && S.studio.invitation && S.studio.invitation.occasion_name) || '';
      if (title) { x.font = '400 34px Tajawal, sans-serif'; x.fillStyle = '#7a5b5f'; x.fillText(title, W / 2, 210); }
      x.strokeStyle = '#c8a06a'; x.lineWidth = 3;
      x.beginPath(); x.moveTo(W / 2 - 140, 240); x.lineTo(W / 2 + 140, 240); x.stroke();
      var y = 330;
      var perPage = Math.floor((H - 400) / 150);
      items.slice(0, perPage).forEach(function (it) {
        x.fillStyle = '#2f2626';
        var lines = [];
        var words = String(it.text).split(/\s+/); var line = '';
        x.font = '400 34px Tajawal, sans-serif';
        words.forEach(function (wd) {
          var t = line ? line + ' ' + wd : wd;
          if (x.measureText(t).width > W - 260 && line) { lines.push(line); line = wd; } else line = t;
        });
        if (line) lines.push(line);
        lines.slice(0, 2).forEach(function (l, i) { x.fillText('«' + l + '»', W / 2, y + i * 44); });
        x.font = '700 28px Tajawal, sans-serif'; x.fillStyle = '#a8536a';
        x.fillText('— ' + it.name, W / 2, y + lines.slice(0, 2).length * 44 + 6);
        y += 150;
      });
      x.font = '700 26px Amiri, serif'; x.fillStyle = '#b9a08a';
      x.fillText('مناسباتك', W / 2, H - 70);
      var b64 = c.toDataURL('image/jpeg', 0.92).split(',')[1];
      var blob = T.pdfFromJpeg(b64, W, H, 595, 842);
      shareOrSave(blob, 'wishes.pdf', 'دفتر التهاني').then(function () { M.toast('جاهز — تذكار PDF'); });
    });
  };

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
      paletteHtml(st) +
      verseHtml(st) +
      verseImgHtml(st) +
      photoHtml(st) +
      voiceHtml(st) +
      thanksHtml(st) +
      wishesHtml(st) +
      checkinHtml() +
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
    return Promise.all([M.call('/api/invite/studio'), loadWishes(), loadCheckin()])
      .then(function (r) {
        var d = r[0];
        S.studio = d;
        S.template = (d.design && d.design.template) || 'auto';
        paint();
        return d;
      })
      .catch(function () { return null; });
  }

  function loadCheckin() {
    return M.call('/api/invite/checkin?q=').then(function (d) { S.checkin = d; return d; }).catch(function () { return null; });
  }

  function reload() {
    return Promise.all([M.call('/api/invite/studio'), loadWishes(), loadCheckin()]).then(function (r) {
      var d = r[0];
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

  /** يحمّل صورة الدعوة (لو موجودة) قبل الرسم — يعيد null لو ما فيه. */
  function withPhoto(cb) {
    var url = S.studio && S.studio.design && S.studio.design.photo_url;
    var artUrl = S.studio && S.studio.design && S.studio.design.verse_image_url;
    function loadArt(img) {
      if (!artUrl) { cb(img, null); return; }
      var a = new Image();
      a.crossOrigin = 'anonymous';
      a.onload = function () { cb(img, a); };
      a.onerror = function () { cb(img, null); };
      a.src = artUrl;
    }
    if (!url) { loadArt(null); return; }
    var img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function () { loadArt(img); };
    img.onerror = function () { loadArt(null); };
    img.src = url;
  }

  window.mtkInvPdf = function (size) {
    var T = window.INVITE_TPL;
    var key = size === 'a6' ? 'a6' : 'a5';
    if (!T) { M.toast('ملف القوالب ما حمّل — حدّث الصفحة'); return; }
    var px = key === 'a6' ? [1240, 1748] : [1748, 2481];
    var pt = key === 'a6' ? [298, 420] : [420, 595];
    M.toast('نجهّز PDF ' + key.toUpperCase() + '…');
    fontsReady().then(function () {
      withPhoto(function (img, art) {
        try {
          var c = document.createElement('canvas');
          c.width = px[0]; c.height = px[1];
          T.poster(c, currentView(), { guest: true, photo: img, verseImg: art });
          var b64 = c.toDataURL('image/jpeg', 0.92).split(',')[1];
          var blob = T.pdfFromJpeg(b64, c.width, c.height, pt[0], pt[1]);
          return shareOrSave(blob, 'invitation-' + key + '.pdf', 'دعوة').then(function () { M.toast('جاهز — PDF ' + key.toUpperCase()); });
        } catch (e) {
          M.toast('ما قدرنا نجهّز الملف');
          return null;
        }
      });
    });
  };

  window.mtkInvCard = function () {
    var T = window.INVITE_TPL;
    if (!T) { M.toast('ملف القوالب ما حمّل — حدّث الصفحة'); return; }
    fontsReady().then(function () {
      withPhoto(function (img, art) {
        var c = document.createElement('canvas');
        c.width = 1080; c.height = 1920;
        T.poster(c, currentView(), { guest: false, photo: img, verseImg: art });
        var url = c.toDataURL('image/jpeg', 0.92);
        showSheet(url, 'كرت الدعوة 1080×1920');
      });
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
    cssExtra();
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

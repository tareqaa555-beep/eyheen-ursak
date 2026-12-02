/**
 * invite.js — بطاقة «بيانات الدعوة» داخل شاشة دعوة الضيوف.
 *
 * صاحب المناسبة يحفظ بيانات الدعوة مرة واحدة: اسم المناسبة أو الجهة، التاريخ، الوقت،
 * المكان، وسطر ترحيبي حر. تُحفظ على الخادم سجلاً واحداً لكل مناسبة (PUT /api/invitation)،
 * وتُعبّى أول مرة من الحجز/الصالة المرتبطة إن وجدت.
 *
 * بعد ذلك كل دعوة ترسلها تطلع من نفس القيم: نص واتساب أو رسالة أو نسخ، وصفحة رابط
 * الضيف (/r/<token>) — والمعاينة هنا تبني النص بنفس ترتيب الخادم بالحرف.
 *
 * ⚠️ ما نرسل شي من عندنا: نبني النص فقط، والإرسال يفتح واتساب أو تطبيق الرسائل في جهاز
 * صاحب المناسبة. رابط wa.me فقط، والمستخدم هو من يضغط.
 */
(function () {
  'use strict';
  var M = window.MTK;
  if (!M) return;

  var KEYS = ['occasion_name', 'date_text', 'time_text', 'place', 'welcome'];
  var IDS = {
    occasion_name: 'mtkInvName',
    date_text: 'mtkInvDate',
    time_text: 'mtkInvTime',
    place: 'mtkInvPlace',
    welcome: 'mtkInvWelcome',
  };
  var LABELS = {
    occasion_name: 'اسم المناسبة أو الجهة',
    date_text: 'التاريخ',
    time_text: 'الوقت',
    place: 'المكان',
    welcome: 'سطر ترحيبي حر',
  };

  var state = {
    settings: null,  // المحفوظ على الخادم (أو الافتراضي إن لم يُحفظ)
    defaults: null,  // الافتراضي من الحجز/الصالة
    saved: false,
    sample: null,    // أول ضيف: اسمه ورابطه للمعاينة الحيّة
    loaded: false,
    saving: false,
  };

  function el(id) { return document.getElementById(id); }

  function readAll() {
    var out = {};
    KEYS.forEach(function (k) {
      var e = el(IDS[k]);
      out[k] = e ? String(e.value || '').trim() : '';
    });
    return out;
  }

  /** نفس نص الخادم بالحرف: تحية، اسم المناسبة، التاريخ والوقت، المكان، سطر المالك، الرابط. */
  function buildText(name, url, v) {
    var s = v || {};
    var out = ['السلام عليكم ' + (String(name || '').trim() || 'ضيفنا العزيز') + '، تشرفنا بدعوتك'];
    var when = [s.date_text, s.time_text]
      .map(function (x) { return String(x || '').trim(); })
      .filter(Boolean).join(' · ');
    var head = s.occasion_name ? (when ? '«' + s.occasion_name + '» — ' + when : '«' + s.occasion_name + '»') : when;
    if (head) out.push(head);
    if (s.place) out.push('المكان: ' + s.place);
    if (s.welcome) out.push(String(s.welcome).trim());
    out.push('رابطك الخاص لتأكيد الحضور: ' + url);
    return out.join('\n');
  }

  function sampleGuest() {
    var g = state.sample;
    if (g && g.rsvp_url) return { name: g.name || 'ضيفك', url: g.rsvp_url };
    return { name: 'ضيفك', url: M.base() + '/r/هذا-رابط-ضيفك' };
  }

  function paintPreview() {
    var box = el('mtkInvPreview');
    if (!box) return;
    var s = sampleGuest();
    box.textContent = buildText(s.name, s.url, readAll());
  }

  function isDirty() {
    var cur = readAll();
    var s = state.settings || {};
    for (var i = 0; i < KEYS.length; i += 1) {
      if (String(cur[KEYS[i]] || '') !== String(s[KEYS[i]] || '')) return true;
    }
    return false;
  }

  function paintState() {
    var pill = el('mtkInvState');
    if (!pill) return;
    var dirty = isDirty();
    var base = 'border-radius:30px;padding:3px 10px;font-size:10px;font-weight:700;border:1px solid var(--line);';
    if (dirty) {
      pill.textContent = 'ما انحفظت';
      pill.style.cssText = base + 'background:#fff5e8;border-color:#f2ddbd;color:#8a5a16';
    } else if (state.saved) {
      pill.textContent = 'محفوظة ✓';
      pill.style.cssText = base + 'background:#eef7f1;border-color:#cfe6d8;color:#225f45';
    } else {
      pill.textContent = 'من الحجز';
      pill.style.cssText = base + 'background:#f7f3f1;color:#7c6f6b';
    }
  }

  /** يبني البطاقة. تُلحق أعلى شاشة دعوة الضيوف (فوق قائمة الضيوف وأزرار الإرسال). */
  function card() {
    if (!M.signedIn()) return '';
    var s = state.settings || state.defaults || {};
    var html = '<div class="section-card" id="mtkInvCard" style="margin-bottom:12px">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
        '<b style="font-size:13.5px">بيانات الدعوة</b>' +
        '<span id="mtkInvState"></span>' +
      '</div>' +
      '<div class="muted" style="font-size:10.5px;margin:5px 0 10px">تُحفظ مع مناسبتك مرة واحدة، وكل دعوة ترسلها بعدها — نص واتساب أو رسالة أو رابط الضيف — تطلع منها.</div>' +
      '<div class="field"><label>' + M.esc(LABELS.occasion_name) + '</label>' +
        '<input id="' + IDS.occasion_name + '" value="' + M.esc(s.occasion_name || '') + '" placeholder="مثال: عرس أحمد علي" oninput="window.mtkInvInput()" onblur="window.mtkInvBlur()"></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
        '<div class="field"><label>' + M.esc(LABELS.date_text) + '</label>' +
          '<input id="' + IDS.date_text + '" value="' + M.esc(s.date_text || '') + '" placeholder="10 ديسمبر 2026" oninput="window.mtkInvInput()" onblur="window.mtkInvBlur()"></div>' +
        '<div class="field"><label>' + M.esc(LABELS.time_text) + '</label>' +
          '<input id="' + IDS.time_text + '" value="' + M.esc(s.time_text || '') + '" placeholder="مسائي · 8 مساءً" oninput="window.mtkInvInput()" onblur="window.mtkInvBlur()"></div>' +
      '</div>' +
      '<div class="field"><label>' + M.esc(LABELS.place) + '</label>' +
        '<input id="' + IDS.place + '" value="' + M.esc(s.place || '') + '" placeholder="اسم القاعة والحي" oninput="window.mtkInvInput()" onblur="window.mtkInvBlur()"></div>' +
      '<div class="field"><label>' + M.esc(LABELS.welcome) + '</label>' +
        '<textarea id="' + IDS.welcome + '" rows="2" placeholder="سطر منك يوصله الضيف، مثال: يسعدنا حضوركم وتشريفكم" oninput="window.mtkInvInput()" onblur="window.mtkInvBlur()">' + M.esc(s.welcome || '') + '</textarea></div>' +
      '<div style="margin-top:10px;border:1px dashed var(--line);border-radius:14px;padding:10px;background:#fffdfa">' +
        '<div class="muted" style="font-size:10.5px;margin-bottom:6px">هذا اللي يوصله الضيف بالضبط (معاينة حيّة):</div>' +
        '<div id="mtkInvPreview" style="font-size:11.5px;line-height:1.8;white-space:pre-wrap;word-break:break-word"></div>' +
      '</div>' +
      '<div style="display:flex;gap:6px;margin-top:9px">' +
        '<button class="primary" id="mtkInvSave" style="flex:1;padding:10px;font-size:12px" onclick="window.mtkInvSave()">حفظ بيانات الدعوة</button>' +
        '<button class="mini-btn" style="flex:0 0 auto;padding:10px;font-size:11px" onclick="window.mtkInvDefaults()">من الحجز</button>' +
      '</div>' +
      '</div>';
    setTimeout(function () { paintPreview(); paintState(); }, 0);
    return html;
  }

  /** يجيب المحفوظ + الافتراضي. يُستدعى قبل رسم الشاشة. */
  function load() {
    if (!M.signedIn()) return Promise.resolve(null);
    return M.call('/api/invitation').then(function (d) {
      state.settings = d.invitation || null;
      state.defaults = d.defaults || null;
      state.saved = Boolean(d.saved);
      state.loaded = true;
      return d;
    }).catch(function () {
      state.loaded = false;
      return null;
    });
  }

  function save(silent) {
    if (!M.signedIn() || state.saving) return Promise.resolve(false);
    var body = readAll();
    if (!body.occasion_name) {
      if (!silent) M.toast('اكتب اسم المناسبة أو الجهة');
      return Promise.resolve(false);
    }
    state.saving = true;
    var btn = el('mtkInvSave');
    if (!silent && btn) M.busy(btn, true, 'جاري الحفظ…');
    return M.call('/api/invitation', { method: 'PATCH', body: body }).then(function (d) {
      state.settings = d.invitation || body;
      state.defaults = d.defaults || state.defaults;
      state.saved = true;
      state.saving = false;
      if (!silent && btn) M.busy(btn, false);
      paintState();
      try {
        if (window.mtkGuestsSyncLinks) window.mtkGuestsSyncLinks();
        else if (window.MTKGuests && window.MTKGuests.syncLinks) window.MTKGuests.syncLinks();
      } catch (e) { /* ما نكسر الشاشة */ }
      if (!silent) M.toast(d.message || 'انحفظت بيانات الدعوة');
      return true;
    }).catch(function (e) {
      state.saving = false;
      if (!silent && btn) M.busy(btn, false);
      if (!silent) M.toast(e.message);
      return false;
    });
  }

  /** ضيف للمعاينة: أول ضيف في القائمة (اسمه ورابطه الحقيقي). */
  function setSample(list) {
    state.sample = (list && list[0]) || null;
    if (el('mtkInvPreview')) paintPreview();
  }

  window.MTKInvite = {
    card: card,
    load: load,
    save: function () { return save(false); },
    setSample: setSample,
    /** النص المرسل لضيف: من المحفوظ على الخادم؛ ولو ما حُمّل بعد نرجع لنص الخادم نفسه. */
    message: function (name, url) { return buildText(name, url, state.settings || {}); },
    get saved() { return state.saved; },
    get settings() { return state.settings; },
    _build: buildText,
  };

  window.mtkInvInput = function () { paintPreview(); paintState(); };
  window.mtkInvBlur = function () { if (isDirty() && readAll().occasion_name) save(true); };
  window.mtkInvSave = function () { return save(false); };
  window.mtkInvDefaults = function () {
    var d = state.defaults;
    if (!d) { M.toast('ما فيه بيانات حجز نعبّي منها'); return; }
    KEYS.forEach(function (k) {
      var e = el(IDS[k]);
      if (e) e.value = d[k] || '';
    });
    paintPreview();
    paintState();
    M.toast('عبّينا من الحجز — احفظ لو تبيها تتغير');
  };
})();

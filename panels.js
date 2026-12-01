/* ==========================================================================
   panels.js — الدفعة 1c لواجهة «ايحين عرسك؟»
   --------------------------------------------------------------------------
   ثلاث لوحات مفصولة تماماً + طلبات الانضمام داخل التطبيق:

   • لوحة المنصة (admin): صالات، مقدمو خدمات، عملاء وحسابات، حجوزات،
     طلبات انضمام، باقات، رسائل دعم، ومقاييس. النشر/الإخفاء/الحذف/الأدوار/
     إنشاء الحسابات كلها هنا فقط.
   • لوحة صاحب الصالة (owner): في api.js كما هي.
   • لوحة مقدم الخدمة (provider): ملفه، أسعاره، رسوم الحجز، تقويم التوفر،
     طلباته مع آلة حالة العربون، واتساب، تقييمات مع ردّ، وإحصاءات.

   يعتمد على نفس جلسة api.js: eyh_token / eyh_user في localStorage.
   ========================================================================== */
(function () {
  'use strict';

  var BASE = String(window.EYHEEN_API_BASE || 'https://eyheen-ursak-backend.onrender.com').replace(/\/+$/, '');

  /* ─────────────────────────── أدوات ─────────────────────────── */

  function read(key) { try { return localStorage.getItem(key) || ''; } catch (e) { return ''; } }
  function token() { return read('eyh_token'); }
  function me() {
    try { return JSON.parse(read('eyh_user') || 'null') || null; } catch (e) { return null; }
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) { return Number(n || 0).toLocaleString('en-US'); }
  function toast(msg) {
    if (typeof window.showToast === 'function') window.showToast(msg);
    else alert(msg);
  }
  function sheet(title, html) {
    if (typeof window.openModal === 'function') return window.openModal(title, html);
    var m = document.getElementById('modal');
    if (m) {
      m.classList.add('open');
      var t = document.getElementById('modalTitle');
      var b = document.getElementById('modalBody');
      if (t) t.textContent = title;
      if (b) b.innerHTML = html;
    }
  }
  function closeSheet() {
    if (typeof window.closeModal === 'function') window.closeModal();
  }
  function val(id) {
    var el = document.getElementById(id);
    return el ? String(el.value || '').trim() : '';
  }
  function go(id) { if (typeof window.go === 'function') window.go(id); }
  function reload() { if (typeof window.refresh === 'function') return window.refresh().catch(function () {}); }

  function api(path, opts) {
    opts = opts || {};
    var headers = { 'content-type': 'application/json' };
    if (token()) headers.authorization = 'Bearer ' + token();
    return fetch(BASE + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var err = new Error((data && data.error) || 'صار خطأ، جرّب بعد شوي');
          err.status = res.status;
          throw err;
        }
        return data;
      });
    }).catch(function (err) {
      if (err instanceof TypeError) {
        var e2 = new Error('ما وصلنا للخادم — تأكد من النت وحاول ثاني');
        e2.offline = true;
        throw e2;
      }
      throw err;
    });
  }

  function fail(err) {
    if (err && err.status === 401) { toast('سجّل دخولك أول'); return; }
    if (err && err.status === 403) { toast('ما عندك صلاحية لهذا الإجراء'); return; }
    toast((err && err.message) || 'صار خطأ');
  }

  var STATUS_AR = {
    pending: 'قيد المراجعة', info: 'مطلوب معلومات', approved: 'مقبول', rejected: 'مرفوض',
    requested: 'قيد المراجعة', confirmed: 'مؤكد', cancelled: 'ملغى',
    published: 'منشور', hidden: 'مخفي', draft: 'مسودة',
    new: 'جديد', read: 'مقروء', replied: 'تم الرد',
  };
  var DEP_AR = { none: 'بدون', due: 'مستحق', sent: 'أرسله العميل', paid: 'مستلم', refunded: 'مرجّع' };
  var SLOT_AR = { morning: 'صباحي', evening: 'مسائي', full: 'يوم كامل' };

  /* أنماط بسيطة تكمّل تصميم التطبيق (لا تغيّره). */
  function stylesOnce() {
    if (document.getElementById('eyhPanelStyles')) return;
    var css = document.createElement('style');
    css.id = 'eyhPanelStyles';
    css.textContent = [
      '.eyh-tabs{display:flex;gap:6px;overflow-x:auto;padding:4px 2px 10px;-webkit-overflow-scrolling:touch}',
      '.eyh-tab{white-space:nowrap;border:1px solid #e6e2da;background:#fff;color:#5b5348;border-radius:999px;padding:8px 14px;font-size:12px;font-family:inherit}',
      '.eyh-tab.on{background:#8a6d3b;border-color:#8a6d3b;color:#fff}',
      '.eyh-card{background:#fff;border:1px solid #eee7dc;border-radius:16px;padding:14px;margin-bottom:10px}',
      '.eyh-card h4{margin:0 0 6px;font-size:14px}',
      '.eyh-row{display:flex;justify-content:space-between;gap:8px;align-items:center;font-size:12px;padding:6px 0;border-bottom:1px dashed #f0e9dd}',
      '.eyh-row:last-child{border-bottom:0}',
      '.eyh-badge{font-size:11px;padding:2px 8px;border-radius:999px;background:#f4efe6;color:#7a6a4f}',
      '.eyh-badge.ok{background:#e6f3ea;color:#2f8f5b}.eyh-badge.warn{background:#fdf1dc;color:#a3761a}.eyh-badge.bad{background:#fbe7e7;color:#b23b3b}',
      '.eyh-btn{border:1px solid #d9d0c1;background:#fff;border-radius:10px;padding:7px 10px;font-size:11px;font-family:inherit;color:#4a4235}',
      '.eyh-btn.p{background:#8a6d3b;border-color:#8a6d3b;color:#fff}',
      '.eyh-btn.g{background:#2f8f5b;border-color:#2f8f5b;color:#fff}',
      '.eyh-btn.r{background:#b23b3b;border-color:#b23b3b;color:#fff}',
      '.eyh-btn.wa{background:#25d366;border-color:#25d366;color:#fff}',
      '.eyh-gallery{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:8px}',
      '.eyh-gallery figure{position:relative;margin:0;aspect-ratio:1/1;border-radius:10px;overflow:hidden;background:#f3eee5}',
      '.eyh-gallery img{width:100%;height:100%;object-fit:cover;display:block}',
      '.eyh-gallery .x{position:absolute;top:2px;left:2px;background:rgba(0,0,0,.55);color:#fff;border:0;border-radius:8px;font-size:11px;padding:2px 6px}',
      '.eyh-gallery .c{position:absolute;bottom:2px;right:2px;background:rgba(0,0,0,.55);color:#fff;border:0;border-radius:8px;font-size:10px;padding:2px 6px}',
      '.eyh-cov{outline:2px solid #8a6d3b;outline-offset:-2px}',
      '.eyh-cal{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;font-size:10px;text-align:center}',
      '.eyh-cal .d{border:1px solid #eee7dc;border-radius:8px;padding:4px 2px;background:#fff}',
      '.eyh-cal .d b{display:block;font-size:11px}',
      '.eyh-cal .s{margin-top:2px;border-radius:5px;padding:1px 0;background:#e6f3ea;color:#2f8f5b}',
      '.eyh-cal .s.h{background:#fdf1dc;color:#a3761a}.eyh-cal .s.b{background:#fbe7e7;color:#b23b3b}',
      '.eyh-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:8px}',
      '.eyh-metrics .m{background:#fff;border:1px solid #eee7dc;border-radius:14px;padding:10px;text-align:center}',
      '.eyh-metrics .m span{display:block;font-size:10px;color:#8b8175}.eyh-metrics .m b{font-size:16px;color:#4a4235}',
      '.eyh-grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
      '.eyh-note{font-size:11px;color:#8b8175;line-height:1.8}',
      '.eyh-cta{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 4px}',
      '.eyh-cta button{flex:1 1 45%;border:1px solid #8a6d3b;background:#fff;color:#8a6d3b;border-radius:14px;padding:12px 10px;font-size:12px;font-family:inherit}',
      '.eyh-cta button.solid{background:#8a6d3b;color:#fff}',
      '.eyh-bar{height:8px;border-radius:6px;background:#f1ece3;overflow:hidden;margin-top:4px}',
      '.eyh-bar i{display:block;height:100%;background:#8a6d3b}',
    ].join('');
    document.head.appendChild(css);
  }

  /* ─────────────────────────── طلبات الانضمام ─────────────────────────── */

  var CITY_OPTIONS = ['صنعاء', 'عدن', 'تعز', 'إب', 'الحديدة', 'حضرموت', 'مأرب', 'حجة', 'ذمار', 'أخرى'];
  var HALL_TYPES = ['أعراس', 'مناسبات', 'قاعات صغيرة', 'مزارع/حدائق'];
  var PROVIDER_CATS = ['تصوير', 'ضيافة', 'كوشة', 'فرقة', 'تنسيق زهور', 'تجميل', 'تأجير سيارات', 'أخرى'];
  var AREAS = ['الحصبة', 'حدة', 'الستين', 'شميلة', 'الزبيري', 'بيت بوس', 'الصافية', 'شملان', 'الحسينية', 'جولة القصر', 'أخرى'];

  function opts(list) {
    return list.map(function (v) { return '<option>' + esc(v) + '</option>'; }).join('');
  }

  /** يصغّر صورة الجوال قبل الرفع حتى ترسل أسرع وتبقى تحت 400KB. */
  function fileToDataUrl(file, cb) {
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var max = 1400;
        var w = img.width;
        var h = img.height;
        if (w > max || h > max) {
          var r = Math.min(max / w, max / h);
          w = Math.round(w * r);
          h = Math.round(h * r);
        }
        var canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        var q = 0.82;
        var out = canvas.toDataURL('image/jpeg', q);
        while (out.length * 0.75 > 380 * 1024 && q > 0.4) {
          q -= 0.12;
          out = canvas.toDataURL('image/jpeg', q);
        }
        cb(out);
      };
      img.onerror = function () { cb(null); };
      img.src = reader.result;
    };
    reader.onerror = function () { cb(null); };
    reader.readAsDataURL(file);
  }

  window.eyhApply = function (kind) {
    stylesOnce();
    kind = kind === 'provider' ? 'provider' : 'hall';
    var isHall = kind === 'hall';
    var title = isHall ? 'سجّل صالتك في ايحين عرسك؟' : 'سجّل كمزوّد خدمة';
    var html = '' +
      '<p class="eyh-note">عبّي البيانات وبنراجعها. بعد القبول بنرسل لك اسم مستخدم وكلمة مرور للوحة ' +
      (isHall ? 'صاحب الصالة' : 'مقدم الخدمة') + '.</p>' +
      '<div class="field"><label>' + (isHall ? 'اسم الصالة' : 'اسم النشاط/الخدمة') + '</label><input id="eyhAppName" placeholder="' + (isHall ? 'مثلاً: قاعة الياقوت' : 'مثلاً: استوديو ليلة العمر') + '"></div>' +
      '<div class="field" style="margin-top:8px"><label>رقم الواتساب</label><input id="eyhAppPhone" inputmode="tel" placeholder="7xxxxxxxx"></div>' +
      '<div class="eyh-grid2" style="margin-top:8px">' +
      '<div class="field"><label>المدينة</label><select id="eyhAppCity">' + opts(CITY_OPTIONS) + '</select></div>' +
      '<div class="field"><label>المنطقة</label><select id="eyhAppArea">' + opts(AREAS) + '</select></div></div>' +
      '<div class="field" style="margin-top:8px"><label>' + (isHall ? 'نوع القاعة' : 'نوع الخدمة') + '</label><select id="eyhAppCat">' +
      opts(isHall ? HALL_TYPES : PROVIDER_CATS) + '</select></div>' +
      '<div class="field" style="margin-top:8px"><label>وصف قصير</label><textarea id="eyhAppDesc" rows="3" placeholder="اكتب عن المكان أو الخدمة والسعر التقريبي"></textarea></div>' +
      '<div class="field" style="margin-top:8px"><label>صورة (اختياري)</label><input id="eyhAppPhoto" type="file" accept="image/*"></div>' +
      '<button class="primary full" style="margin-top:12px" onclick="window.eyhSubmitApplication(\'' + kind + '\')">إرسال الطلب</button>' +
      '<div style="margin-top:10px;text-align:center"><button class="eyh-btn" onclick="window.eyhTrackApp()">عندي طلب قديم — تابع حالته</button></div>';
    sheet(title, html);
  };

  window.eyhSubmitApplication = function (kind) {
    var name = val('eyhAppName');
    var phone = val('eyhAppPhone').replace(/[^\d]/g, '');
    if (!name) return toast('اكتب الاسم');
    if (!/^\d{7,15}$/.test(phone)) return toast('رقم الهاتف غير صحيح');
    var btn = document.querySelector('#modalBody button.primary');
    if (btn) { btn.disabled = true; btn.textContent = 'جارِ الإرسال…'; }
    var file = document.getElementById('eyhAppPhoto') && document.getElementById('eyhAppPhoto').files[0];
    var send = function (dataUrl) {
      var body = {
        kind: kind, name: name, phone: phone,
        city: val('eyhAppCity'), area: val('eyhAppArea'),
        category: val('eyhAppCat'), description: val('eyhAppDesc'),
      };
      if (dataUrl) body.photo = dataUrl;
      api('/api/applications', { method: 'POST', body: body }).then(function (data) {
        var app = data.application;
        var again = data.existing ? '<p class="eyh-note">عندك طلب مفتوح بنفس الرقم.</p>' : '';
        sheet('تم استلام طلبك', '' +
          '<div class="eyh-card" style="text-align:center">' +
          '<div class="eyh-note">رقم المتابعة</div>' +
          '<h3 style="margin:6px 0;letter-spacing:2px">' + esc(app.ref) + '</h3>' +
          '<span class="eyh-badge warn">قيد المراجعة</span></div>' + again +
          '<p class="eyh-note">احفظ الرقم: تقدر تتابع حالة الطلب من زر «متابعة طلب» بنفس رقم الواتساب.</p>' +
          '<button class="primary full" style="margin-top:10px" onclick="window.eyhTrackApp(\'' + esc(phone) + '\')">متابعة الطلب</button>' +
          '<button class="eyh-btn" style="margin-top:8px;width:100%" onclick="window.eyhCloseModal&&window.eyhCloseModal()">تم</button>');
      }).catch(function (err) {
        if (btn) { btn.disabled = false; btn.textContent = 'إرسال الطلب'; }
        if (err.offline) toast('النت مقطوع — جرّب بعد شوي');
        else fail(err);
      });
    };
    if (file) fileToDataUrl(file, send);
    else send(null);
  };

  window.eyhTrackApp = function (phonePrefill) {
    stylesOnce();
    sheet('متابعة طلب الانضمام', '' +
      '<p class="eyh-note">أدخل رقم الواتساب الذي قدّمت به الطلب.</p>' +
      '<div class="field"><label>رقم الهاتف</label><input id="eyhTrackPhone" inputmode="tel" value="' + esc(phonePrefill || '') + '" placeholder="7xxxxxxxx"></div>' +
      '<button class="primary full" style="margin-top:10px" onclick="window.eyhTrackLookup()">اعرض حالة الطلب</button>' +
      '<div id="eyhTrackResult" style="margin-top:12px"></div>');
  };

  window.eyhTrackLookup = function () {
    var phone = val('eyhTrackPhone').replace(/[^\d]/g, '');
    if (!/^\d{7,15}$/.test(phone)) return toast('رقم غير صحيح');
    var box = document.getElementById('eyhTrackResult');
    box.innerHTML = '<div class="eyh-note">جارِ البحث…</div>';
    api('/api/applications/status?phone=' + encodeURIComponent(phone)).then(function (data) {
      if (!data.count) {
        box.innerHTML = '<div class="eyh-card"><p class="eyh-note">ما فيه طلب بهذا الرقم. تقدر تقدّم طلب جديد.</p>' +
          '<div class="eyh-cta"><button onclick="window.eyhApply(\'hall\')">سجّل صالتك</button>' +
          '<button onclick="window.eyhApply(\'provider\')">سجّل كمزوّد</button></div></div>';
        return;
      }
      box.innerHTML = data.applications.map(function (a) {
        var cls = a.status === 'approved' ? 'ok' : a.status === 'rejected' ? 'bad' : 'warn';
        return '<div class="eyh-card"><div class="eyh-row"><b>' + esc(a.name) + '</b>' +
          '<span class="eyh-badge ' + cls + '">' + esc(a.status_text) + '</span></div>' +
          '<div class="eyh-row"><span class="eyh-note">رقم المتابعة</span><b>' + esc(a.ref) + '</b></div>' +
          '<div class="eyh-row"><span class="eyh-note">النوع</span><span>' + (a.kind === 'hall' ? 'صالة' : 'مزوّد خدمة') + '</span></div>' +
          (a.admin_note ? '<div class="eyh-card" style="background:#fdf7ec;margin-top:8px"><div class="eyh-note">ملاحظة الإدارة</div><div style="font-size:12px">' + esc(a.admin_note) + '</div></div>' : '') +
          '</div>';
      }).join('');
    }).catch(function (err) { box.innerHTML = ''; fail(err); });
  };

  /* ─────────────────────────── لوحة مقدم الخدمة ─────────────────────────── */

  var provTab = 'overview';

  window.openProviderLogin = function () {
    stylesOnce();
    sheet('دخول لوحة مقدم الخدمة', '' +
      '<p class="eyh-note">الحساب يُنشأ بعد قبول طلب الانضمام من إدارة المنصة.</p>' +
      '<div class="field"><label>رقم الهاتف</label><input id="eyhProvPhone" inputmode="tel" placeholder="7xxxxxxxx"></div>' +
      '<div class="field" style="margin-top:8px"><label>كلمة المرور</label><input id="eyhProvPin" type="password" placeholder="••••••"></div>' +
      '<button class="primary full" style="margin-top:12px" onclick="window.eyhProviderLogin()">دخول</button>' +
      '<div style="margin-top:10px;text-align:center"><button class="eyh-btn" onclick="window.eyhApply(\'provider\')">ما عندي حساب — سجّل كمزوّد</button></div>');
  };

  window.eyhProviderLogin = function () {
    var phone = val('eyhProvPhone').replace(/[^\d]/g, '');
    var pin = val('eyhProvPin');
    if (!/^\d{7,15}$/.test(phone) || !pin) return toast('أدخل الرقم وكلمة المرور');
    api('/api/auth/login', { method: 'POST', body: { phone: phone, pin: pin } }).then(function (data) {
      if (data.user.role !== 'provider' && data.user.role !== 'admin') throw new Error('هذا الحساب ليس حساب مقدم خدمة');
      try {
        localStorage.setItem('eyh_token', data.token);
        localStorage.setItem('eyh_user', JSON.stringify(data.user));
      } catch (e) { /* تجاهل */ }
      closeSheet();
      window.eyhRenderProvider('overview');
      go('provider');
    }).catch(fail);
  };

  function providerShell(active) {
    var el = document.getElementById('provider');
    if (!el || el.getAttribute('data-eyh') === '1') return document.getElementById('eyhProviderPanel');
    el.innerHTML = '<div class="admin-header"><div><b>لوحة مقدم الخدمة</b><small id="eyhProvSub">إدارة خدمتك وطلباتك</small></div>' +
      '<button class="pill" onclick="go(\'profile\')">رجوع</button></div>' +
      '<div id="eyhProviderPanel"></div>';
    el.setAttribute('data-eyh', '1');
    return document.getElementById('eyhProviderPanel');
  }

  function tabsHtml(tabs, active) {
    return '<div class="eyh-tabs">' + tabs.map(function (t) {
      return '<button class="eyh-tab' + (t[0] === active ? ' on' : '') + '" onclick="window.eyhProviderTab(\'' + t[0] + '\')">' + t[1] + '</button>';
    }).join('') + '</div>';
  }

  window.eyhProviderTab = function (key) {
    provTab = key;
    window.eyhRenderProvider(key);
  };

  window.eyhRenderProvider = function (key) {
    stylesOnce();
    var panel = providerShell(key);
    if (!panel) return;
    if (!token() || !me()) {
      panel.innerHTML = '<div class="eyh-card">سجّل دخولك كمقدم خدمة.<div style="margin-top:8px"><button class="eyh-btn p" onclick="window.openProviderLogin()">دخول</button></div></div>';
      return;
    }
    if (me().role !== 'provider' && me().role !== 'admin') {
      panel.innerHTML = '<div class="eyh-card">هذه اللوحة لمقدمي الخدمات فقط.</div>';
      return;
    }
    var tabs = [['overview', 'نظرة عامة'], ['profile', 'بياناتي وصوري'], ['prices', 'قائمة الأسعار'],
      ['calendar', 'التقويم'], ['requests', 'الطلبات'], ['ratings', 'التقييمات']];
    panel.innerHTML = tabsHtml(tabs, key) + '<div id="eyhProvBody"><div class="eyh-note">جارِ التحميل…</div></div>';

    var body = document.getElementById('eyhProvBody');
    api('/api/provider/me').then(function (data) {
      var p = data.provider;
      var sub = document.getElementById('eyhProvSub');
      if (sub) sub.textContent = (p.title || '') + ' · ' + (STATUS_AR[p.status] || p.status);
      if (key === 'overview') return provOverview(body, p);
      if (key === 'profile') return provProfile(body, p);
      if (key === 'prices') return provPrices(body);
      if (key === 'calendar') return provCalendar(body);
      if (key === 'requests') return provRequests(body);
      if (key === 'ratings') return provRatings(body);
      return null;
    }).catch(function (err) {
      if (err.status === 404) {
        body.innerHTML = '<div class="eyh-card">ما فيه خدمة مرتبطة بحسابك. تواصل مع إدارة المنصة.</div>';
        return;
      }
      body.innerHTML = '';
      fail(err);
    });
  };

  function provOverview(body, p) {
    api('/api/provider/metrics').then(function (m) {
      var cls = p.status === 'published' ? 'ok' : p.status === 'pending' ? 'warn' : 'bad';
      body.innerHTML = '' +
        '<div class="eyh-card"><div class="eyh-row"><b>' + esc(p.title) + '</b><span class="eyh-badge ' + cls + '">' + esc(STATUS_AR[p.status]) + '</span></div>' +
        '<div class="eyh-row"><span class="eyh-note">التصنيف</span><span>' + esc(p.category || '—') + '</span></div>' +
        '<div class="eyh-row"><span class="eyh-note">المكان</span><span>' + esc((p.city || '') + ' · ' + (p.area || '')) + '</span></div>' +
        '<div class="eyh-row"><span class="eyh-note">رسوم الحجز</span><b>' + money(p.deposit_amount) + ' ريال</b></div>' +
        (p.status === 'pending' ? '<div class="eyh-note" style="margin-top:6px">خدمتك ما زالت قيد مراجعة الإدارة — ما تظهر للعملاء حتى تُقبل.</div>' : '') +
        '</div>' +
        '<div class="eyh-metrics">' +
        '<div class="m"><span>مشاهدات</span><b>' + money(m.views) + '</b></div>' +
        '<div class="m"><span>آخر 30 يوم</span><b>' + money(m.views_30d) + '</b></div>' +
        '<div class="m"><span>طلبات</span><b>' + money(m.requests) + '</b></div>' +
        '<div class="m"><span>مؤكدة</span><b>' + money(m.confirmed) + '</b></div>' +
        '<div class="m"><span>نسبة القبول</span><b>' + m.ratio + '%</b></div>' +
        '<div class="m"><span>التقييم</span><b>' + (m.rating || '—') + '</b></div>' +
        '</div>' +
        '<div class="eyh-card" style="margin-top:10px"><div class="eyh-row"><span class="eyh-note">قيمة الطلبات المؤكدة</span><b>' + money(m.confirmed_value) + ' ريال</b></div>' +
        '<div class="eyh-row"><span class="eyh-note">عدد التقييمات</span><b>' + money(m.ratings_count) + '</b></div></div>';
    }).catch(fail);
  }

  function provProfile(body, p) {
    body.innerHTML = '' +
      '<div class="eyh-card"><h4>بيانات الخدمة</h4>' +
      '<div class="field"><label>اسم الخدمة</label><input id="eyhPvTitle" value="' + esc(p.title) + '"></div>' +
      '<div class="field" style="margin-top:8px"><label>التصنيف</label><select id="eyhPvCat">' +
      PROVIDER_CATS.map(function (c) { return '<option' + (c === p.category ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
      '</select></div>' +
      '<div class="eyh-grid2" style="margin-top:8px"><div class="field"><label>المدينة</label><input id="eyhPvCity" value="' + esc(p.city || '') + '"></div>' +
      '<div class="field"><label>المنطقة</label><input id="eyhPvArea" value="' + esc(p.area || '') + '"></div></div>' +
      '<div class="eyh-grid2" style="margin-top:8px"><div class="field"><label>السعر (ريال)</label><input id="eyhPvPrice" inputmode="numeric" value="' + (p.price || 0) + '"></div>' +
      '<div class="field"><label>رسوم الحجز (ريال)</label><input id="eyhPvDep" inputmode="numeric" value="' + (p.deposit_amount || 0) + '"></div></div>' +
      '<div class="field" style="margin-top:8px"><label>رقم الواتساب</label><input id="eyhPvPhone" inputmode="tel" value="' + esc(p.phone || '') + '"></div>' +
      '<div class="field" style="margin-top:8px"><label>الوصف</label><textarea id="eyhPvDesc" rows="3">' + esc(p.description || '') + '</textarea></div>' +
      '<button class="primary full" style="margin-top:10px" onclick="window.eyhProvSaveProfile()">حفظ التعديلات</button></div>' +
      '<div class="eyh-card"><h4>الصور (' + p.photo_count + ' من 12)</h4>' +
      '<div class="eyh-note">ارفع صوراً من جوالك — تُصغَّر تلقائياً وتُخزَّن على الخادم.</div>' +
      '<input type="file" accept="image/*" style="margin-top:8px" onchange="window.eyhProvUpload(this)">' +
      galleryHtml(p.photos, 'provider', p.id) + '</div>';
  }

  function galleryHtml(photos, kind, id) {
    if (!photos || !photos.length) return '<div class="eyh-note" style="margin-top:8px">ما فيه صور بعد.</div>';
    return '<div class="eyh-gallery">' + photos.map(function (ph, i) {
      return '<figure' + (ph.is_cover ? ' class="eyh-cov"' : '') + '><img src="' + esc(ph.url) + '" alt="صورة">' +
        '<button class="x" onclick="window.eyhDelPhoto(\'' + kind + '\',' + id + ',' + ph.id + ')">✕</button>' +
        (ph.is_cover ? '' : '<button class="c" onclick="window.eyhCoverPhoto(\'' + kind + '\',' + id + ',' + ph.id + ')">غلاف</button>') +
        '</figure>';
    }).join('') + '</div>';
  }

  window.eyhProvSaveProfile = function () {
    api('/api/provider/me', {
      method: 'PATCH',
      body: {
        title: val('eyhPvTitle'), category: val('eyhPvCat'), city: val('eyhPvCity'), area: val('eyhPvArea'),
        price: Number(val('eyhPvPrice') || 0), deposit_amount: Number(val('eyhPvDep') || 0),
        phone: val('eyhPvPhone'), description: val('eyhPvDesc'),
      },
    }).then(function () { toast('تم حفظ البيانات'); window.eyhRenderProvider('profile'); }).catch(fail);
  };

  window.eyhProvUpload = function (input) {
    var file = input && input.files && input.files[0];
    if (!file) return;
    toast('جارِ ضغط الصورة ورفعها…');
    fileToDataUrl(file, function (dataUrl) {
      if (!dataUrl) return toast('ما قدرنا نقرأ الصورة');
      api('/api/providers/' + me().service_id + '/photos', { method: 'POST', body: { data_url: dataUrl } })
        .catch(function (err) { if (err.status === 404) return uploadFallback(dataUrl); throw err; })
        .then(function () { toast('انرفعت الصورة'); window.eyhRenderProvider('profile'); })
        .catch(fail);
    });
  };

  // لو ما عندنا service_id في جلسة قديمة، نجيبه من /api/provider/me
  function uploadFallback(dataUrl) {
    return api('/api/provider/me').then(function (d) {
      return api('/api/providers/' + d.provider.id + '/photos', { method: 'POST', body: { data_url: dataUrl } });
    });
  }

  window.eyhDelPhoto = function (kind, id, pid) {
    if (!id) return toast('ما عرفنا رقم المورد — أعد تحميل اللوحة');
    api('/api/' + (kind === 'hall' ? 'halls' : 'providers') + '/' + id + '/photos/' + pid, { method: 'DELETE' })
      .then(function () { toast('انحذفت'); renderCurrentPhotos(kind); }).catch(fail);
  };

  window.eyhCoverPhoto = function (kind, id, pid) {
    if (!id) return toast('ما عرفنا رقم المورد — أعد تحميل اللوحة');
    api('/api/' + (kind === 'hall' ? 'halls' : 'providers') + '/' + id + '/photos/' + pid + '/cover', { method: 'PATCH' })
      .then(function () { toast('صارت الغلاف'); renderCurrentPhotos(kind); }).catch(fail);
  };

  function renderCurrentPhotos(kind) {
    if (kind === 'provider') window.eyhRenderProvider('profile');
    else if (typeof window.eyhRenderOwnerExtras === 'function') window.eyhRenderOwnerExtras();
  }

  function provPrices(body) {
    api('/api/provider/prices').then(function (data) {
      body.innerHTML = '<div class="eyh-card"><h4>بنود الأسعار</h4>' +
        (data.count ? data.prices.map(function (p) {
          return '<div class="eyh-row"><span>' + esc(p.title) + '</span><b>' + money(p.price) + ' ريال</b>' +
            '<button class="eyh-btn r" onclick="window.eyhDelPrice(' + p.id + ')">حذف</button></div>';
        }).join('') : '<div class="eyh-note">ما فيه بنود بعد — أضف أول بند.</div>') +
        '</div>' +
        '<div class="eyh-card"><h4>إضافة بند</h4>' +
        '<div class="field"><label>اسم البند</label><input id="eyhPrTitle" placeholder="مثلاً: باقة تصوير كاملة"></div>' +
        '<div class="eyh-grid2" style="margin-top:8px"><div class="field"><label>السعر</label><input id="eyhPrPrice" inputmode="numeric" placeholder="50000"></div>' +
        '<div class="field"><label>الوحدة</label><input id="eyhPrUnit" placeholder="للباقة/لليوم"></div></div>' +
        '<button class="primary full" style="margin-top:10px" onclick="window.eyhAddPrice()">أضف البند</button></div>';
    }).catch(fail);
  }

  window.eyhAddPrice = function () {
    var title = val('eyhPrTitle');
    if (!title) return toast('اكتب اسم البند');
    api('/api/provider/prices', { method: 'POST', body: { title: title, price: Number(val('eyhPrPrice') || 0), unit: val('eyhPrUnit') } })
      .then(function () { toast('انضاف'); window.eyhRenderProvider('prices'); }).catch(fail);
  };

  window.eyhDelPrice = function (id) {
    api('/api/provider/prices/' + id, { method: 'DELETE' })
      .then(function () { toast('انحذف'); window.eyhRenderProvider('prices'); }).catch(fail);
  };

  function provCalendar(body) {
    var from = new Date();
    var to = new Date(Date.now() + 1000 * 60 * 60 * 24 * 27);
    var iso = function (d) { return d.toISOString().slice(0, 10); };
    api('/api/provider/dates?from=' + iso(from) + '&to=' + iso(to)).then(function (data) {
      var byDate = {};
      data.dates.forEach(function (d) { (byDate[d.date] = byDate[d.date] || {})[d.slot] = d.state; });
      var days = Object.keys(byDate).sort();
      body.innerHTML = '<div class="eyh-card"><div class="eyh-row"><b>التوفر — 4 أسابيع</b>' +
        '<span class="eyh-badge ok">' + money(data.free_count) + ' فترة متاحة</span></div>' +
        '<div class="eyh-note">اضغط على الفترة لتبديل حالتها: متاح ← محجوز ← قيد المراجعة.</div>' +
        '<div class="eyh-cal" style="margin-top:8px">' + days.map(function (d) {
          return '<div class="d"><b>' + d.slice(8) + '</b>' + ['morning', 'evening'].map(function (s) {
            var st = byDate[d][s] || 'available';
            var cls = st === 'booked' ? 'b' : st === 'hold' ? 'h' : '';
            return '<div class="s ' + cls + '" onclick="window.eyhProvToggleDate(\'' + d + '\',\'' + s + '\',\'' + st + '\')">' +
              (s === 'morning' ? 'ص' : 'م') + '</div>';
          }).join('') + '</div>';
        }).join('') + '</div></div>';
    }).catch(fail);
  }

  window.eyhProvToggleDate = function (date, slot, state) {
    var next = state === 'available' ? 'hold' : state === 'hold' ? 'booked' : 'available';
    api('/api/provider/dates', { method: 'POST', body: { dates: [date], slot: slot, state: next } })
      .then(function () { window.eyhRenderProvider('calendar'); }).catch(fail);
  };

  function provRequests(body) {
    api('/api/provider/requests').then(function (data) {
      if (!data.count) {
        body.innerHTML = '<div class="eyh-card"><div class="eyh-note">ما فيه طلبات بعد. لما يأتيك طلب بيظهر هنا فوراً.</div></div>';
        return;
      }
      body.innerHTML = data.requests.map(function (r) {
        var stCls = r.status === 'confirmed' ? 'ok' : r.status === 'requested' ? 'warn' : 'bad';
        var dep = r.deposit_amount > 0 ? '<span class="eyh-badge ' + (r.deposit_state === 'paid' ? 'ok' : 'warn') + '">العربون: ' + esc(DEP_AR[r.deposit_state] || r.deposit_state) + ' · ' + money(r.deposit_amount) + '</span>' : '';
        return '<div class="eyh-card"><div class="eyh-row"><b>' + esc(r.customer_name) + '</b>' +
          '<span class="eyh-badge ' + stCls + '">' + esc(STATUS_AR[r.status]) + '</span></div>' +
          '<div class="eyh-row"><span class="eyh-note">التاريخ</span><b>' + esc(r.date) + ' · ' + esc(SLOT_AR[r.slot] || r.slot) + '</b></div>' +
          '<div class="eyh-row"><span class="eyh-note">الضيوف</span><span>' + (r.guests || '—') + '</span></div>' +
          (r.note ? '<div class="eyh-row"><span class="eyh-note">ملاحظة</span><span>' + esc(r.note) + '</span></div>' : '') +
          '<div class="eyh-row"><span class="eyh-note">الهاتف</span><span>' + esc(r.customer_phone) + '</span></div>' +
          '<div class="eyh-row">' + dep + '</div>' +
          '<div class="eyh-cta">' +
          (r.status === 'requested' ? '<button class="solid" onclick="window.eyhProvReq(' + r.id + ',\'confirm\')">قبول</button>' +
            '<button onclick="window.eyhProvReq(' + r.id + ',\'reject\')">رفض</button>' : '') +
          (r.deposit_state === 'sent' ? '<button class="solid" onclick="window.eyhProvDeposit(' + r.id + ',\'paid\')">استلمت العربون</button>' : '') +
          (r.deposit_state === 'paid' ? '<button onclick="window.eyhProvDeposit(' + r.id + ',\'refunded\')">رجّعت العربون</button>' : '') +
          (r.wa_link ? '<a class="eyh-btn wa" style="text-decoration:none;text-align:center" href="' + esc(r.wa_link) + '" target="_blank" rel="noopener">راسل واتساب</a>' : '') +
          '</div></div>';
      }).join('');
    }).catch(fail);
  }

  window.eyhProvReq = function (id, action) {
    var body = { action: action };
    if (action === 'reject') {
      var reason = prompt('سبب الاعتذار (يظهر للعميل):', 'التاريخ غير متاح');
      if (reason === null) return;
      body.reason = reason;
    }
    api('/api/provider/requests/' + id, { method: 'PATCH', body: body })
      .then(function () { toast(action === 'confirm' ? 'تم قبول الطلب' : 'تم الاعتذار'); window.eyhRenderProvider('requests'); })
      .catch(fail);
  };

  window.eyhProvDeposit = function (id, state) {
    api('/api/provider/requests/' + id, { method: 'PATCH', body: { action: 'deposit', deposit_state: state } })
      .then(function () { toast(state === 'paid' ? 'سجلنا استلام العربون' : 'تم إرجاع العربون'); window.eyhRenderProvider('requests'); })
      .catch(fail);
  };

  function provRatings(body) {
    api('/api/provider/ratings').then(function (data) {
      if (!data.count) {
        body.innerHTML = '<div class="eyh-card"><div class="eyh-note">ما فيه تقييمات بعد.</div></div>';
        return;
      }
      body.innerHTML = data.ratings.map(function (r) {
        return '<div class="eyh-card"><div class="eyh-row"><b>★ ' + r.stars + ' — ' + esc(r.user_name || 'عميل') + '</b>' +
          '<span class="eyh-note">' + esc(String(r.created_at).slice(0, 10)) + '</span></div>' +
          (r.comment ? '<div style="font-size:12px;margin:6px 0">' + esc(r.comment) + '</div>' : '') +
          (r.reply
            ? '<div class="eyh-card" style="background:#f7f3ec"><div class="eyh-note">ردّك</div><div style="font-size:12px">' + esc(r.reply) + '</div></div>'
            : '<div class="field"><input id="eyhRep' + r.id + '" placeholder="اكتب ردّك على التقييم"></div>' +
              '<button class="eyh-btn p" style="margin-top:6px" onclick="window.eyhReplyRating(' + r.id + ')">أرسل الردّ</button>') +
          '</div>';
      }).join('');
    }).catch(fail);
  }

  window.eyhReplyRating = function (id) {
    var text = val('eyhRep' + id);
    if (!text) return toast('اكتب الردّ');
    api('/api/provider/ratings/' + id + '/reply', { method: 'POST', body: { reply: text } })
      .then(function () { toast('انحفظ الردّ'); window.eyhRenderProvider('ratings'); }).catch(fail);
  };

  /* ─────────────── صور الصالة من لوحة المالك (نفس محرّك الصور) ─────────────── */

  var ownerPhotoHall = null;

  window.eyhOwnerPhotos = function (hallId) {
    stylesOnce();
    var box = document.getElementById('eyhOwnerPhotos');
    if (!box) return;
    box.innerHTML = '<div class="eyh-note">جارِ التحميل…</div>';
    api('/api/halls?mine=1').then(function (d) {
      if (!d.halls || !d.halls.length) {
        box.innerHTML = '<div class="eyh-note">ما عندك صالة مرتبطة بحسابك بعد.</div>';
        return;
      }
      var hall = d.halls.filter(function (h) { return !hallId || h.id === hallId; })[0] || d.halls[0];
      ownerPhotoHall = hall.id;
      var picker = d.halls.length > 1
        ? '<div class="field"><label>الصالة</label><select onchange="window.eyhOwnerPhotos(Number(this.value))">' +
          d.halls.map(function (h) { return '<option value="' + h.id + '"' + (h.id === hall.id ? ' selected' : '') + '>' + esc(h.name) + '</option>'; }).join('') +
          '</select></div>'
        : '';
      api('/api/halls/' + hall.id + '/photos').then(function (pd) {
        box.innerHTML = picker +
          '<div class="eyh-note">' + esc(hall.name) + ' — ' + pd.count + ' من ' + pd.max + ' صورة.</div>' +
          '<input type="file" accept="image/*" style="margin-top:8px" onchange="window.eyhOwnerUpload(this)">' +
          galleryHtml(pd.photos, 'hall', hall.id);
      }).catch(fail);
    }).catch(fail);
  };

  window.eyhOwnerUpload = function (input) {
    var file = input && input.files && input.files[0];
    if (!file || !ownerPhotoHall) return;
    toast('جارِ ضغط الصورة ورفعها…');
    fileToDataUrl(file, function (dataUrl) {
      if (!dataUrl) return toast('ما قدرنا نقرأ الصورة');
      api('/api/halls/' + ownerPhotoHall + '/photos', { method: 'POST', body: { data_url: dataUrl } })
        .then(function () { toast('انرفعت الصورة'); window.eyhOwnerPhotos(ownerPhotoHall); })
        .catch(fail);
    });
  };

  window.eyhRenderOwnerExtras = function () { window.eyhOwnerPhotos(ownerPhotoHall); };

  /* ─────────────────────────── لوحة المنصة ─────────────────────────── */

  var ADMIN_TABS = [
    ['overview', 'المقاييس'], ['applications', 'طلبات الانضمام'], ['halls', 'الصالات'],
    ['providers', 'مقدمو الخدمات'], ['accounts', 'العملاء والحسابات'], ['bookings', 'الحجوزات'],
    ['packages', 'الباقات'], ['support', 'الدعم'],
  ];
  var adminTabKey = 'overview';

  window.renderAdmin = function () {
    stylesOnce();
    if (!token() || !me() || me().role !== 'admin') {
      if (typeof window.openAdminLogin === 'function') window.openAdminLogin();
      return;
    }
    var tabsRow = document.querySelector('#admin .admin-tabs');
    if (tabsRow && tabsRow.getAttribute('data-eyh') !== '1') {
      tabsRow.innerHTML = ADMIN_TABS.map(function (t) {
        return '<button class="admin-tab" data-key="' + t[0] + '" onclick="window.eyhAdminTab(\'' + t[0] + '\')">' + t[1] + '</button>';
      }).join('');
      tabsRow.setAttribute('data-eyh', '1');
    }
    window.eyhAdminTab(adminTabKey);
  };

  window.eyhAdminTab = function (key) {
    adminTabKey = key;
    var tabsRow = document.querySelector('#admin .admin-tabs');
    if (tabsRow) Array.prototype.forEach.call(tabsRow.children, function (b) {
      b.classList.toggle('active', b.getAttribute('data-key') === key);
    });
    var panel = document.getElementById('adminPanel');
    if (!panel) return;
    panel.innerHTML = '<div class="eyh-note">جارِ التحميل…</div>';
    var renderers = {
      overview: adminOverview, applications: adminApplications, halls: adminHalls, providers: adminProviders,
      accounts: adminAccounts, bookings: adminBookings, packages: adminPackages, support: adminSupport,
    };
    (renderers[key] || adminOverview)(panel);
  };

  window.adminTab = window.eyhAdminTab;

  function adminOverview(panel) {
    api('/api/admin/overview').then(function (d) {
      var m = d.metrics;
      var box = document.getElementById('adminMetrics');
      if (box) {
        box.innerHTML = '' +
          '<div class="metric"><span>الصالات المنشورة</span><b>' + m.halls_published + '/' + m.halls_total + '</b></div>' +
          '<div class="metric"><span>مقدمو الخدمات</span><b>' + m.providers_published + '/' + m.providers_total + '</b></div>' +
          '<div class="metric"><span>طلبات انضمام مفتوحة</span><b>' + m.applications_open + '</b></div>' +
          '<div class="metric"><span>حجوزات قيد المراجعة</span><b>' + m.bookings_requested + '</b></div>';
      }
      panel.innerHTML = '' +
        '<div class="eyh-metrics" style="margin-bottom:10px">' +
        '<div class="m"><span>عملاء</span><b>' + m.customers + '</b></div>' +
        '<div class="m"><span>أصحاب صالات</span><b>' + m.owners + '</b></div>' +
        '<div class="m"><span>مقدمو خدمة (حسابات)</span><b>' + m.provider_users + '</b></div>' +
        '<div class="m"><span>مشرفون</span><b>' + m.admins + '</b></div>' +
        '<div class="m"><span>حجوزات مؤكدة</span><b>' + m.bookings_confirmed + '</b></div>' +
        '<div class="m"><span>طلبات خدمات</span><b>' + m.service_requests_total + '</b></div>' +
        '<div class="m"><span>باقات فعّالة</span><b>' + m.packages_active + '</b></div>' +
        '<div class="m"><span>رسائل دعم جديدة</span><b>' + m.support_new + '</b></div>' +
        '</div>' +
        '<div class="eyh-card"><div class="eyh-row"><span class="eyh-note">قيمة الحجوزات المؤكدة</span><b>' + money(m.bookings_value) + ' ريال</b></div>' +
        '<div class="eyh-row"><span class="eyh-note">قيمة طلبات الخدمات المؤكدة</span><b>' + money(m.services_value) + ' ريال</b></div>' +
        '<div class="eyh-row"><span class="eyh-note">نشاط آخر 14 يوم</span><b>' + (d.activity || []).reduce(function (a, x) { return a + x.n; }, 0) + ' حركة</b></div>' +
        '<div class="eyh-note">' + esc(d.generated_at.slice(0, 16).replace('T', ' ')) + '</div></div>';
    }).catch(fail);
  }

  function adminApplications(panel) {
    api('/api/admin/applications').then(function (d) {
      if (!d.count) { panel.innerHTML = '<div class="eyh-card"><div class="eyh-note">ما فيه طلبات انضمام بعد.</div></div>'; return; }
      panel.innerHTML = d.applications.map(function (a) {
        var cls = a.status === 'approved' ? 'ok' : a.status === 'rejected' ? 'bad' : 'warn';
        return '<div class="eyh-card"><div class="eyh-row"><b>' + esc(a.name) + '</b><span class="eyh-badge ' + cls + '">' + esc(STATUS_AR[a.status]) + '</span></div>' +
          '<div class="eyh-row"><span class="eyh-note">النوع</span><span>' + (a.kind === 'hall' ? 'صالة' : 'مزوّد خدمة') + ' · ' + esc(a.category || '—') + '</span></div>' +
          '<div class="eyh-row"><span class="eyh-note">المتابعة</span><b>' + esc(a.ref) + '</b></div>' +
          '<div class="eyh-row"><span class="eyh-note">الهاتف</span><span>' + esc(a.phone) + '</span></div>' +
          '<div class="eyh-row"><span class="eyh-note">المكان</span><span>' + esc((a.city || '') + ' · ' + (a.area || '')) + '</span></div>' +
          (a.description ? '<div class="eyh-note" style="margin:4px 0">' + esc(a.description) + '</div>' : '') +
          (a.photo_url ? '<img src="' + esc(a.photo_url) + '" style="width:100%;border-radius:12px;margin:6px 0" alt="صورة الطلب">' : '') +
          (a.admin_note ? '<div class="eyh-note" style="margin:4px 0">ملاحظتك: ' + esc(a.admin_note) + '</div>' : '') +
          '<div class="eyh-cta">' +
          (a.status === 'approved' ? '<span class="eyh-badge ok">مقبول — الحساب: ' + esc(a.created_user_name || '—') + '</span>'
            : '<button class="solid" onclick="window.eyhAppDecide(' + a.id + ',\'approve\')">قبول</button>' +
              '<button onclick="window.eyhAppDecide(' + a.id + ',\'reject\')">رفض</button>' +
              '<button onclick="window.eyhAppDecide(' + a.id + ',\'info\')">طلب معلومات</button>') +
          '</div></div>';
      }).join('');
    }).catch(fail);
  }

  window.eyhAppDecide = function (id, action) {
    var body = { action: action };
    var ask = action === 'reject' ? 'سبب الرفض (يظهر للمتقدم):'
      : action === 'info' ? 'المعلومات المطلوبة من المتقدم:' : '';
    if (ask) {
      var note = prompt(ask, action === 'info' ? 'نحتاج صوراً إضافية ورقم السجل التجاري' : '');
      if (note === null) return;
      body.reason = note;
      body.note = note;
    }
    api('/api/admin/applications/' + id, { method: 'PATCH', body: body }).then(function (d) {
      if (action !== 'approve') { toast('تم التحديث'); adminApplications(document.getElementById('adminPanel')); return; }
      if (!d.password) {
        toast('تم القبول وربط الطلب بالحساب الموجود');
        adminApplications(document.getElementById('adminPanel'));
        return;
      }
      sheet('تم قبول الطلب', '' +
        '<div class="eyh-card"><div class="eyh-note">بيانات الدخول — تظهر مرة واحدة فقط</div>' +
        '<div class="eyh-row"><span>اسم المستخدم</span><b>' + esc(d.username) + '</b></div>' +
        '<div class="eyh-row"><span>كلمة المرور</span><b style="letter-spacing:1px">' + esc(d.password) + '</b></div>' +
        '<div class="eyh-note" style="margin-top:6px">' + (d.hall_id ? 'أُنشئت صالة باسمه ومنشورة.' : 'أُنشئ ملف مقدم خدمة منشور.') + '</div></div>' +
        (d.wa_link ? '<a class="primary full" style="display:block;text-align:center;text-decoration:none;padding:12px;border-radius:14px;background:#25d366;color:#fff;margin-top:8px" href="' + esc(d.wa_link) + '" target="_blank" rel="noopener">أرسل البيانات واتساب</a>' : '') +
        '<button class="eyh-btn" style="width:100%;margin-top:8px" onclick="window.eyhReloadAdmin()">تم</button>');
    }).catch(fail);
  };

  window.eyhReloadAdmin = function () {
    if (typeof window.closeModal === 'function') window.closeModal();
    window.eyhAdminTab('applications');
    reload();
  };

  function adminHalls(panel) {
    api('/api/admin/halls').then(function (d) {
      panel.innerHTML = d.halls.map(function (h) {
        return '<div class="eyh-card"><div class="eyh-row"><b>' + esc(h.name) + '</b>' +
          '<span class="eyh-badge ' + (h.status === 'published' ? 'ok' : 'warn') + '">' + esc(STATUS_AR[h.status]) + '</span></div>' +
          '<div class="eyh-row"><span class="eyh-note">المالك</span><span>' + esc(h.owner_name || '—') + ' · ' + esc(h.owner_phone || '') + '</span></div>' +
          '<div class="eyh-row"><span class="eyh-note">المكان</span><span>' + esc(h.city + ' · ' + h.area) + '</span></div>' +
          '<div class="eyh-row"><span class="eyh-note">حجوزات / صور / باقات</span><span>' + h.bookings + ' / ' + h.photo_count + ' / ' + h.packages + '</span></div>' +
          '<div class="eyh-row"><span class="eyh-note">مشاهدات</span><span>' + money(h.views) + '</span></div>' +
          '<div class="eyh-cta">' +
          '<button class="solid" onclick="window.eyhHallStatus(' + h.id + ',\'' + (h.status === 'published' ? 'draft' : 'published') + '\')">' +
          (h.status === 'published' ? 'إخفاء (مسودة)' : 'نشر') + '</button>' +
          '<button onclick="window.eyhHallVisible(' + h.id + ',' + (h.visible ? 'false' : 'true') + ')">' + (h.visible ? 'إخفاء من الاستكشاف' : 'إظهار') + '</button>' +
          '<button onclick="window.eyhDelHall(' + h.id + ',\'' + esc(h.name).replace(/'/g, '') + '\')">حذف</button></div></div>';
      }).join('');
    }).catch(fail);
  }

  window.eyhHallStatus = function (id, status) {
    api('/api/admin/halls/' + id, { method: 'PATCH', body: { status: status } })
      .then(function () { toast('تم التحديث'); adminHalls(document.getElementById('adminPanel')); }).catch(fail);
  };
  window.eyhHallVisible = function (id, visible) {
    api('/api/admin/halls/' + id, { method: 'PATCH', body: { visible: visible } })
      .then(function () { toast('تم التحديث'); adminHalls(document.getElementById('adminPanel')); }).catch(fail);
  };
  window.eyhDelHall = function (id, name) {
    if (!confirm('حذف الصالة «' + name + '» وكل حجوزاتها؟')) return;
    api('/api/admin/halls/' + id, { method: 'DELETE' })
      .then(function () { toast('انحذفت'); adminHalls(document.getElementById('adminPanel')); }).catch(fail);
  };

  function adminProviders(panel) {
    api('/api/admin/providers').then(function (d) {
      panel.innerHTML = '<div class="eyh-card"><div class="eyh-row"><span class="eyh-note">مقدمو الخدمات (يظهرون للعملاء بعد القبول فقط)</span><b>' + d.count + '</b></div></div>' +
        d.providers.map(function (p) {
          var cls = p.status === 'published' ? 'ok' : p.status === 'pending' ? 'warn' : 'bad';
          return '<div class="eyh-card"><div class="eyh-row"><b>' + esc(p.title) + '</b>' +
            '<span class="eyh-badge ' + cls + '">' + esc(STATUS_AR[p.status]) + '</span></div>' +
            '<div class="eyh-row"><span class="eyh-note">التصنيف/المكان</span><span>' + esc(p.category) + ' · ' + esc((p.city || '') + ' ' + (p.area || '')) + '</span></div>' +
            '<div class="eyh-row"><span class="eyh-note">الحساب</span><span>' + esc(p.owner_name || '—') + '</span></div>' +
            '<div class="eyh-row"><span class="eyh-note">رسوم الحجز</span><b>' + money(p.deposit_amount) + '</b></div>' +
            '<div class="eyh-cta">' +
            (p.status === 'published'
              ? '<button onclick="window.eyhProvStatus(' + p.id + ',\'hidden\')">إخفاء</button>'
              : '<button class="solid" onclick="window.eyhProvStatus(' + p.id + ',\'published\')">قبول ونشر</button>') +
            '<button onclick="window.eyhDelProvider(' + p.id + ')">حذف</button></div></div>';
        }).join('');
    }).catch(fail);
  }

  window.eyhProvStatus = function (id, status) {
    api('/api/admin/providers/' + id, { method: 'PATCH', body: { status: status } })
      .then(function () { toast('تم التحديث'); adminProviders(document.getElementById('adminPanel')); }).catch(fail);
  };
  window.eyhDelProvider = function (id) {
    if (!confirm('حذف مقدم الخدمة؟')) return;
    api('/api/admin/providers/' + id, { method: 'DELETE' })
      .then(function () { toast('انحذف'); adminProviders(document.getElementById('adminPanel')); }).catch(fail);
  };

  function adminAccounts(panel) {
    api('/api/admin/accounts').then(function (d) {
      panel.innerHTML = '<div class="eyh-card"><h4>إنشاء حساب جديد</h4>' +
        '<div class="field"><label>الاسم</label><input id="eyhAccName" placeholder="اسم الشخص"></div>' +
        '<div class="eyh-grid2" style="margin-top:8px"><div class="field"><label>الهاتف</label><input id="eyhAccPhone" inputmode="tel" placeholder="7xxxxxxxx"></div>' +
        '<div class="field"><label>الدور</label><select id="eyhAccRole"><option value="customer">عميل</option><option value="owner">صاحب صالة</option><option value="provider">مقدم خدمة</option><option value="admin">مشرف منصة</option></select></div></div>' +
        '<div class="eyh-note" style="margin-top:6px">كلمة المرور تُولَّد تلقائياً وتظهر مرة واحدة مع زر إرسالها واتساب.</div>' +
        '<button class="primary full" style="margin-top:8px" onclick="window.eyhCreateAccount()">إنشاء الحساب</button></div>' +
        '<div class="eyh-card"><div class="eyh-row"><b>الحسابات (' + d.count + ')</b></div>' +
        d.accounts.map(function (a) {
          return '<div class="eyh-row"><span>' + esc(a.name) + '<br><span class="eyh-note">' + esc(a.phone) + '</span></span>' +
            '<select class="eyh-btn" onchange="window.eyhSetRole(' + a.id + ',this.value)">' +
            ['customer', 'owner', 'provider', 'admin'].map(function (r) {
              return '<option value="' + r + '"' + (a.role === r ? ' selected' : '') + '>' + ({ customer: 'عميل', owner: 'صاحب صالة', provider: 'مقدم خدمة', admin: 'مشرف' })[r] + '</option>';
            }).join('') + '</select></div>';
        }).join('') + '</div>';
    }).catch(fail);
  }

  window.eyhCreateAccount = function () {
    var name = val('eyhAccName');
    var phone = val('eyhAccPhone').replace(/[^\d]/g, '');
    if (!name || !/^\d{7,15}$/.test(phone)) return toast('اكتب الاسم والهاتف');
    api('/api/admin/accounts', { method: 'POST', body: { name: name, phone: phone, role: val('eyhAccRole') } }).then(function (d) {
      sheet('تم إنشاء الحساب', '<div class="eyh-card"><div class="eyh-note">بيانات الدخول — تُعرض مرة واحدة</div>' +
        '<div class="eyh-row"><span>اسم المستخدم</span><b>' + esc(d.username) + '</b></div>' +
        '<div class="eyh-row"><span>كلمة المرور</span><b>' + esc(d.password) + '</b></div></div>' +
        (d.wa_link ? '<a style="display:block;text-align:center;padding:12px;border-radius:14px;background:#25d366;color:#fff;text-decoration:none;margin-top:8px" href="' + esc(d.wa_link) + '" target="_blank" rel="noopener">أرسل البيانات واتساب</a>' : '') +
        '<button class="eyh-btn" style="width:100%;margin-top:8px" onclick="window.eyhReloadAccounts()">تم</button>');
    }).catch(fail);
  };
  window.eyhReloadAccounts = function () {
    if (typeof window.closeModal === 'function') window.closeModal();
    adminAccounts(document.getElementById('adminPanel'));
  };

  window.eyhSetRole = function (id, role) {
    api('/api/admin/accounts/' + id, { method: 'PATCH', body: { role: role } })
      .then(function () { toast('تغيّر الدور'); }).catch(function (err) { fail(err); adminAccounts(document.getElementById('adminPanel')); });
  };

  function adminBookings(panel) {
    api('/api/admin/bookings').then(function (d) {
      panel.innerHTML = d.count ? d.bookings.map(function (b) {
        return '<div class="eyh-card"><div class="eyh-row"><b>' + esc(b.hall_name) + '</b>' +
          '<span class="eyh-badge ' + (b.status === 'confirmed' ? 'ok' : b.status === 'requested' ? 'warn' : 'bad') + '">' + esc(STATUS_AR[b.status]) + '</span></div>' +
          '<div class="eyh-row"><span class="eyh-note">العميل</span><span>' + esc(b.customer_name) + ' · ' + esc(b.customer_phone) + '</span></div>' +
          '<div class="eyh-row"><span class="eyh-note">التاريخ</span><b>' + esc(b.date) + ' · ' + esc(SLOT_AR[b.slot] || '') + '</b></div>' +
          '<div class="eyh-row"><span class="eyh-note">السعر/العربون</span><span>' + money(b.price) + ' · ' + esc(DEP_AR[b.deposit_state] || '') + '</span></div>' +
          '</div>';
      }).join('') : '<div class="eyh-card"><div class="eyh-note">ما فيه حجوزات.</div></div>';
    }).catch(fail);
  }

  function adminPackages(panel) {
    api('/api/admin/packages').then(function (d) {
      panel.innerHTML = d.count ? d.packages.map(function (p) {
        return '<div class="eyh-card"><div class="eyh-row"><b>' + esc(p.name) + '</b><span class="eyh-badge ' + (p.active ? 'ok' : 'bad') + '">' + (p.active ? 'فعّالة' : 'موقوفة') + '</span></div>' +
          '<div class="eyh-row"><span class="eyh-note">الصالة</span><span>' + esc(p.hall_name) + '</span></div>' +
          '<div class="eyh-row"><span class="eyh-note">الإجمالي / العربون</span><b>' + money(p.total_price) + ' / ' + money(p.deposit_amount) + '</b></div></div>';
      }).join('') : '<div class="eyh-card"><div class="eyh-note">ما فيه باقات.</div></div>';
    }).catch(fail);
  }

  function adminSupport(panel) {
    api('/api/admin/support').then(function (d) {
      panel.innerHTML = d.count ? d.messages.map(function (m) {
        return '<div class="eyh-card"><div class="eyh-row"><b>' + esc(m.name || m.phone || 'زائر') + '</b>' +
          '<span class="eyh-badge ' + (m.status === 'new' ? 'warn' : 'ok') + '">' + esc(STATUS_AR[m.status] || m.status) + '</span></div>' +
          '<div style="font-size:12px;margin:6px 0">' + esc(m.message) + '</div>' +
          (m.reply ? '<div class="eyh-note">ردّك: ' + esc(m.reply) + '</div>' : '') +
          '<div class="field"><input id="eyhSup' + m.id + '" placeholder="اكتب ردّك"></div>' +
          '<button class="eyh-btn p" style="margin-top:6px" onclick="window.eyhReplySupport(' + m.id + ')">إرسال الردّ</button></div>';
      }).join('') : '<div class="eyh-card"><div class="eyh-note">ما فيه رسائل دعم.</div></div>';
    }).catch(fail);
  }

  window.eyhReplySupport = function (id) {
    var text = val('eyhSup' + id);
    if (!text) return toast('اكتب الردّ');
    api('/api/admin/support/' + id, { method: 'PATCH', body: { reply: text, status: 'replied' } })
      .then(function () { toast('انحفظ الردّ'); adminSupport(document.getElementById('adminPanel')); }).catch(fail);
  };

  /* ─────────────────────────── التهيئة ─────────────────────────── */

  function boot() {
    stylesOnce();
    var p = me();
    if (p && p.role === 'provider' && document.getElementById('eyhProviderPanel')) {
      window.eyhRenderProvider(provTab);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.eyhPanelBoot = boot;
})();

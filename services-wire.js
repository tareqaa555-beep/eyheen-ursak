/* ==========================================================================
   services-wire.js — «خدمات مناسبتك» تقرأ من الخادم
   --------------------------------------------------------------------------
   قبل هذا الملف كانت الأقسام وقائمة المزوّدين وصفحة المزوّد تعرض قائمة محلية
   ثابتة (101–112)، فالمزوّدون الحقيقيون اللي يسجّلون من التطبيق ما يظهرون.
   الآن:

   • الشرائح والقائمة تجي من GET /api/providers (المنشور فقط) مع القسم
     والمدينة والمنطقة والتقييم والسعر والصور.
   • الشكل والترتيب كما هما: نفس البطاقة ونفس الشرائح الست وبنفس ترتيبها، وأي
     قسم جديد عند الخادم ينضاف شريحة بعدها — والترتيب نفسه اللي يرجعه الخادم.
   • صفحة المزوّد من GET /api/providers/:id مع قائمة الأسعار والمعرض
     والتقييمات، ونموذج الطلب يرسل المعرّف الحقيقي للمزوّد.
   • التقييم يروح POST /api/providers/:id/ratings.
   • قسم بلا مزوّدين: حالة فراغ أنيقة مع «سجّل كمزوّد».
   • لو الخادم ما وصل: نرجع للقائمة المحلية القديمة (وضع تجريبي) كما هي.
   ========================================================================== */
(function () {
  'use strict';

  var BASE = String(window.EYHEEN_API_BASE || 'https://eyheen-ursak-backend.onrender.com').replace(/\/+$/, '');
  var TOKEN_KEY = 'eyh_token';
  var FALLBACK_IMG = 'assets/img/photo-1511795409834-ef04bbd61622.webp';
  var LIST_TTL = 120000;      // دقيقتان قبل ما نعيد جلب القائمة
  var DETAIL_TTL = 45000;     // 45 ثانية لصفحة المزوّد

  /* الشرائح الأصلية بنفس ترتيبها وأيقوناتها — لا تتغيّر. */
  var CATS = [
    ['وجبات وضيافة', 'food'],
    ['مصورون', 'camera'],
    ['فنانون ومنشدون', 'mic'],
    ['مياه ومشروبات', 'water'],
    ['تأجير سيارات', 'car'],
    ['دي جي وصوتيات', 'dj']
  ];

  var CAT_COPY = {
    'وجبات وضيافة': 'من العشاء والبوفيه للحلويات.. خلّ ضيافة ضيوفك علينا.',
    'مصورون': 'وثّق أجمل لحظات فرحتك بصور وفيديو تبقى ذكرى.',
    'فنانون ومنشدون': 'اختار فقرات تفرّح ضيوفك وتناسب جو مناسبتك.',
    'مياه ومشروبات': 'وفّر الماء والمشروبات لضيوفك مع خدمة التوريد.',
    'تأجير سيارات': 'سيارات تناسب يومك ومشاوير العروس والضيوف.',
    'دي جي وصوتيات': 'صوت وإضاءة ودي جي يضبط أجواء فرحتكم من أولها لآخرها.',
    'كوشة': 'كوشة وتنسيق أعراس يخلّي ليلة فرحكم صورة تبقى في الذاكرة.',
    'تنسيق زهور': 'زهور وترتيبات طبيعية تناسب جو مناسبتك.',
    'تجميل': 'تجميل وعناية للعروس والضيوف يوم المناسبة.',
    'أخرى': 'خدمات متنوعة تكمل ترتيبات مناسبتك.'
  };

  /* أنواع الخدمة على الخادم مقابل شرائح الواجهة — تغيير الاسم فقط، القسم كما هو. */
  var CAT_MAP = {
    'تصوير': 'مصورون',
    'ضيافة': 'وجبات وضيافة',
    'فرقة': 'فنانون ومنشدون',
    'مياه ومشروبات': 'مياه ومشروبات',
    'تأجير سيارات': 'تأجير سيارات',
    'وجبات وضيافة': 'وجبات وضيافة',
    'مصورون': 'مصورون',
    'فنانون ومنشدون': 'فنانون ومنشدون',
    'دي جي وصوتيات': 'دي جي وصوتيات'
  };

  var EXTRA_ICON = { 'كوشة': 'arch', 'تنسيق زهور': 'flower', 'تجميل': 'sparkle', 'أخرى': 'dots' };

  /* الطبقات السابقة — نحتفظ بها للوضع التجريبي (بلا خادم). */
  var legacyRenderDirectory = window.renderServiceDirectory;
  var legacyOpenDetail = window.openServiceDetail;

  var state = {
    mode: 'pending',   // pending | api | demo
    list: [],
    cats: CATS.slice(),
    at: 0,
    loading: null,
    retried: 0,
    details: {}        // id → { provider, ratings, at }
  };

  /* ─────────────────────────── أدوات صغيرة ─────────────────────────── */

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(n) { return Number(n || 0).toLocaleString('en-US'); }
  function val(id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; }
  function token() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }
  function toast(msg) { if (typeof window.showToast === 'function') window.showToast(msg); }
  function go(screen) { if (typeof window.go === 'function') window.go(screen); }
  function money(n) { return num(n); }

  function iconSvg(key) {
    var paths = {
      food: '<path d="M4 3v7m3-7v7M5.5 3v18M18 3c-2 2-3 5-3 8h3v10M18 3v8"/>',
      camera: '<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="14" r="4"/>',
      mic: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M6 11v2a6 6 0 0 0 12 0v-2M12 19v3m-4 0h8"/>',
      water: '<path d="M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13z"/>',
      car: '<path d="m4 11 2-5h12l2 5 2 2v6h-2v-2H4v2H2v-6z"/><circle cx="6" cy="15" r="1.5"/><circle cx="18" cy="15" r="1.5"/>',
      dj: '<path d="M4 8h16v11H4zM8 8V5h8v3"/><circle cx="9" cy="13" r="2.5"/><circle cx="16" cy="13" r="2.5"/><path d="M9 13h.01M16 13h.01M2 4l2 2m16-2 2 2"/>',
      arch: '<path d="M4 21V10a8 8 0 0 1 16 0v11"/><path d="M8 21V11a4 4 0 0 1 8 0v10"/><path d="M2 21h20"/>',
      flower: '<circle cx="12" cy="9" r="2.4"/><path d="M12 6.6C11 4.2 8.6 3.6 7.4 4.8c-1.2 1.2-.4 3.6 2 4.6"/><path d="M14.6 9.4c2.4-1 3.8.8 3 2.2-.7 1.3-3.1 1.6-4.6-.2"/><path d="M11 12.4c-1.6 1.7-3.9 1.5-4.4-.2-.5-1.6 1.3-2.9 3.4-2.6"/><path d="M12 14v7"/>',
      sparkle: '<path d="M12 3l1.9 4.9L19 9.8l-5.1 1.9L12 17l-1.9-5.3L5 9.8l5.1-1.9z"/><path d="M18 16l.9 2.1L21 19l-2.1.9L18 22l-.9-2.1L15 19l2.1-.9z"/>',
      dots: '<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>'
    };
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
      (paths[key] || paths.food) + '</svg>';
  }

  /* ───────────────────── شرائح الأقسام: نفس الشكل والترتيب ───────────────── */

  function catUi(containerId) {
    var el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = state.cats.map(function (c) {
      var name = c[0];
      var shown = (typeof window.eyhCatLabel === 'function' ? window.eyhCatLabel(name) : name);
      return '<article class="service-cat" role="button" tabindex="0" data-open-category="' + esc(name) + '">' +
        '<button class="service-cat-icon" type="button" aria-label="تصفح ' + esc(name) + '" data-open-category="' + esc(name) + '">' + iconSvg(c[1]) + '</button>' +
        '<h3 data-open-category="' + esc(name) + '">' + esc(shown) + '</h3>' +
        '<p>' + (CAT_COPY[name] || 'اختار الخدمة المناسبة لمناسبتك.') + '</p>' +
        '<button type="button" class="service-book-btn" data-service-category="' + esc(name) + '">تصفح الآن <span aria-hidden="true">←</span></button>' +
        '</article>';
    }).join('');
    el.querySelectorAll('[data-open-category],[data-service-category]').forEach(function (node) {
      var act = function () { if (typeof window.filterServiceCategory === 'function') window.filterServiceCategory(node.dataset.openCategory || node.dataset.serviceCategory); };
      node.addEventListener('click', act);
      if (node.tagName === 'ARTICLE') {
        node.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
      }
    });
  }

  /* ─────────────────────────── قراءة الخادم ─────────────────────────── */

  function displayCat(raw) {
    var name = String(raw || '').trim();
    if (!name) return 'أخرى';
    return CAT_MAP[name] || name;
  }

  function normalize(p) {
    var cat = displayCat(p.category);
    var photos = (p.photos || []).map(function (x) { return x && x.url; }).filter(Boolean);
    var desc = String(p.description || '').trim();
    return {
      id: Number(p.id),
      name: String(p.title || 'مقدم خدمة'),
      category: cat,
      rawCategory: String(p.category || ''),
      city: String(p.city || '').trim(),
      area: String(p.area || '').trim(),
      rating: Number(p.rating || 0),
      price: Number(p.price || 0),
      unit: String(p.unit || '').trim(),
      deposit: Number(p.deposit_amount || 0),
      desc: desc || CAT_COPY[cat] || 'مقدم خدمة في صنعاء — افتح التفاصيل للأسعار والتواصل.',
      image: p.image_url || photos[0] || FALLBACK_IMG,
      photos: photos,
      prices: (p.prices || []).map(function (r) {
        return { id: Number(r.id), title: String(r.title || ''), price: Number(r.price || 0), unit: String(r.unit || '').trim() };
      }),
      phone: String(p.phone || ''),
      status: p.status || 'published'
    };
  }

  function catsFor(list) {
    var seen = {};
    var out = CATS.slice();
    CATS.forEach(function (c) { seen[c[0]] = true; });
    list.forEach(function (p) {
      if (seen[p.category]) return;
      seen[p.category] = true;
      out.push([p.category, EXTRA_ICON[p.category] || 'dots']);
    });
    return out;
  }

  function syncFilterOptions() {
    var sel = document.getElementById('serviceFilter');
    if (!sel) return;
    var current = sel.value;
    sel.innerHTML = '<option value="">كل الخدمات</option>' +
      state.cats.map(function (c) { return '<option>' + esc(c[0]) + '</option>'; }).join('');
    if (current && state.cats.some(function (c) { return c[0] === current; })) sel.value = current;
    else sel.value = '';
  }

  function repaint() {
    if (state.mode !== 'api') return;
    catUi('serviceCategories');
    catUi('homeServiceCats');
    syncFilterOptions();
    var home = document.getElementById('homeServiceProviders');
    if (home) home.innerHTML = state.list.slice(0, 4).map(apiCard).join('');
    renderDirectory();
  }

  function load(force) {
    if (!force && state.mode === 'api' && (Date.now() - state.at) < LIST_TTL) return Promise.resolve(state.list);
    if (state.loading) return state.loading;
    state.loading = fetch(BASE + '/api/providers', { cache: 'no-store', headers: { Accept: 'application/json' } })
      .then(function (res) {
        if (!res.ok) throw new Error('http ' + res.status);
        return res.json();
      })
      .then(function (data) {
        var raw = (data && data.providers) || [];
        state.list = raw
          .filter(function (p) { return !p.status || p.status === 'published'; })
          .map(normalize);
        state.cats = catsFor(state.list);
        state.mode = 'api';
        state.at = Date.now();
        state.loading = null;
        repaint();
        return state.list;
      })
      .catch(function () {
        state.loading = null;
        if (state.mode !== 'api') {
          /* وضع تجريبي: القائمة المحلية القديمة تبقى كما هي. */
          state.mode = 'demo';
          var listEl = document.getElementById('serviceProviderList');
          if (listEl && typeof legacyRenderDirectory === 'function') legacyRenderDirectory();
          var note = document.getElementById('serviceProviderList');
          if (note && !note.querySelector('.service-card') && !note.querySelector('.empty')) {
            note.innerHTML = '<div class="empty" style="grid-column:1/-1">لا توجد خدمات معروضة حالياً.</div>';
          }
          if (state.retried < 3) {
            state.retried += 1;
            setTimeout(function () { if (state.mode !== 'api') load(true); }, 20000);
          }
        }
        return state.list;
      });
    return state.loading;
  }

  /* ─────────────────────────── البطاقة (نفس الشكل) ─────────────────────────── */

  function metaLine(x) {
    var parts = [];
    var place = [x.city, x.area].filter(Boolean).join(' – ');
    if (place) parts.push('⌖ ' + esc(place));
    if (x.rating > 0) parts.push('★ ' + x.rating.toFixed(1));
    if (!parts.length) parts.push('⌖ صنعاء');
    return parts.join(' · ');
  }

  function priceText(x) {
    if (x.price > 0) return num(x.price) + ' ريال' + (x.unit ? ' <small>' + esc(x.unit) + '</small>' : '');
    return 'السعر حسب الطلب';
  }

  function apiCard(x) {
    return '<article class="service-card">' +
      '<div class="service-photo clickable-media" role="button" tabindex="0" aria-label="تفاصيل ' + esc(x.name) + '" style="background-image:url(\'' + esc(x.image) + '\');background-size:cover;background-position:center" onclick="openServiceDetail(' + x.id + ')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();openServiceDetail(' + x.id + ')}"></div>' +
      '<div class="service-body">' +
        '<span class="service-badge">' + esc(x.category) + '</span>' +
        '<h3 class="clickable-title" role="button" tabindex="0" onclick="openServiceDetail(' + x.id + ')" onkeydown="if(event.key===\'Enter\'){openServiceDetail(' + x.id + ')}">' + esc(x.name) + '</h3>' +
        '<p>' + metaLine(x) + '</p>' +
        '<p>' + esc(x.desc) + '</p>' +
        '<div class="service-actions">' +
          '<span class="service-price">' + priceText(x) + '</span>' +
          '<button class="mini-btn service-provider-book" type="button" onclick="openServiceDetail(' + x.id + ')">احجز الآن</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  /* ─────────────────────── دليل الخدمات: نفس التصميم ─────────────────────── */

  function providerCountIn(cat) {
    return state.list.filter(function (x) { return x.category === cat; }).length;
  }

  function joinProviderBtn(extraStyle) {
    var click = typeof window.eyhApply === 'function'
      ? 'window.eyhApply(\'provider\')'
      : 'window.openProviderJoin()';
    return '<button class="primary" style="margin-top:13px' + (extraStyle || '') + '" onclick="' + click + '">✦ سجّل كمزوّد</button>';
  }

  function emptyState(cat, searching) {
    if (!searching && cat && providerCountIn(cat) === 0) {
      return '<div class="empty" style="grid-column:1/-1">' +
        '<div class="big">✦</div>' +
        '<b style="display:block;font-size:14px;color:var(--coral2);margin-bottom:6px">قسم «' + esc(cat) + '» لسه فاضي</b>' +
        '<p style="font-size:11.5px;line-height:1.9;margin:0">ما فيه مزوّد مسجّل في هذا القسم بعد. إذا عندك نشاط في ' + esc(cat) + '، سجّله ويظهر لكل العرسان.</p>' +
        joinProviderBtn() +
      '</div>';
    }
    if (!searching && !cat && !state.list.length) {
      return '<div class="empty" style="grid-column:1/-1">' +
        '<div class="big">✦</div>' +
        '<b style="display:block;font-size:14px;color:var(--coral2);margin-bottom:6px">ما فيه مقدّمو خدمات بعد</b>' +
        '<p style="font-size:11.5px;line-height:1.9;margin:0">سجّل نشاطك كمزوّد خدمة، وسيظهر هنا لكل العرسان في اليمن.</p>' +
        joinProviderBtn() +
      '</div>';
    }
    if (cat && providerCountIn(cat) > 0) {
      return '<div class="empty" style="grid-column:1/-1">' +
        '<div class="big">⌕</div>' +
        '<b style="display:block;font-size:13px;margin-bottom:6px">ما فيه نتائج في «' + esc(cat) + '» بهذي التفاصيل</b>' +
        '<p style="font-size:11.5px;line-height:1.9;margin:0">جرّب كلمة بحث ثانية أو منطقة ثانية، أو امسح البحث لعرض كل المزوّدين.</p>' +
        '<button class="mini-btn" style="margin-top:12px" onclick="window.eyhClearServiceFilters()">مسح البحث والمنطقة</button>' +
      '</div>';
    }
    return '<div class="empty" style="grid-column:1/-1">لا توجد نتائج مطابقة حالياً.</div>';
  }

  function renderDirectory() {
    if (state.mode !== 'api') {
      return typeof legacyRenderDirectory === 'function' ? legacyRenderDirectory.apply(this, arguments) : undefined;
    }
    var q = val('serviceSearch');
    var cat = val('serviceFilter');
    var area = val('serviceAreaFilter');
    var arr = state.list.filter(function (x) {
      if (cat && x.category !== cat) return false;
      if (area && x.area !== area) return false;
      if (q) {
        var hay = [x.name, x.category, x.rawCategory, x.desc, x.area, x.city].join(' ');
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    var el = document.getElementById('serviceProviderList');
    if (el) {
      el.innerHTML = arr.length
        ? arr.map(apiCard).join('')
        : emptyState(cat, Boolean(q || area));
    }
    var c = document.getElementById('serviceCount');
    if (c) c.textContent = arr.length + ' مقدم خدمة';
  }

  /* هذه الدالة هي اللي تناديها الأزرار والشرائح و`go('services')`. */
  window.renderServiceDirectory = renderDirectory;

  window.eyhClearServiceFilters = function () {
    var s = document.getElementById('serviceSearch'); if (s) s.value = '';
    var a = document.getElementById('serviceAreaFilter'); if (a) a.value = '';
    renderDirectory();
  };

  /* ─────────────────────────── صفحة المزوّد ─────────────────────────── */

  function providerById(id) {
    var n = Number(id);
    if (!n) return null;
    if (state.details[n] && state.details[n].provider) return state.details[n].provider;
    for (var i = 0; i < state.list.length; i += 1) if (state.list[i].id === n) return state.list[i];
    return null;
  }
  /* يستعمله request-wire.js: المعرّف الحقيقي بدل مطابقة الأسماء. */
  window.eyhProviderById = function (id) {
    var p = providerById(id);
    if (!p) return null;
    return { id: p.id, title: p.name, price: p.price, deposit_amount: p.deposit, category: p.category };
  };

  function backBtn() {
    return '<button class="pill" onclick="go(\'services\')">← رجوع للخدمات</button>';
  }

  function detailMeta(p) {
    var parts = [];
    var place = [p.city, p.area].filter(Boolean).join(' – ');
    if (place) parts.push('⌖ ' + esc(place));
    if (p.rating > 0) parts.push('★ ' + p.rating.toFixed(1) + (p.ratingCount ? ' (' + num(p.ratingCount) + ')' : ''));
    return parts.join(' · ');
  }

  function featuresHtml(p) {
    var items = ['<div class="feature"><b>✓</b>' + esc(p.rawCategory || p.category) + '</div>'];
    var place = [p.city, p.area].filter(Boolean).join(' – ');
    if (place) items.push('<div class="feature"><b>✓</b>' + esc(place) + '</div>');
    if (p.deposit > 0) items.push('<div class="feature"><b>✓</b>عربون ' + num(p.deposit) + ' ريال</div>');
    if (p.prices.length) items.push('<div class="feature"><b>✓</b>' + num(p.prices.length) + ' باقات أسعار</div>');
    items.push('<div class="feature"><b>✓</b>' + (p.photos.length ? num(p.photos.length) + ' صورة' : 'التواصل المباشر عبر الطلب') + '</div>');
    return items.join('');
  }

  function priceLine(p) {
    if (p.price > 0) return num(p.price) + ' ريال ' + esc(p.unit || '');
    if (p.prices.length) return 'تبدأ من ' + num(p.prices[0].price) + ' ريال';
    return 'السعر حسب الطلب';
  }

  function pricesBlock(p) {
    if (!p.prices.length) return '';
    return '<div class="section-card"><h3>قائمة الأسعار</h3>' +
      p.prices.map(function (r) {
        return '<div class="package"><div><strong>' + esc(r.title) + '</strong></div>' +
          '<span>' + num(r.price) + ' ريال' + (r.unit ? ' <small class="muted" style="font-size:9px">' + esc(r.unit) + '</small>' : '') + '</span></div>';
      }).join('') +
    '</div>';
  }

  function formBlock(p) {
    return '<div class="form-grid">' +
        '<div class="field"><label>اسمك</label><input id="svcName"></div>' +
        '<div class="field"><label>رقم الهاتف</label><input id="svcPhone"></div>' +
        '<div class="field"><label>تاريخ المناسبة</label><input id="svcDate" type="date"></div>' +
        '<div class="field"><label>الكمية / عدد الضيوف</label><input id="svcQty" type="number" min="1"></div>' +
        '<div class="field full"><label>تفاصيل الطلب</label><textarea id="svcNotes" rows="3"></textarea></div>' +
      '</div>' +
      '<button class="primary full" onclick="submitServiceOrder(' + p.id + ')">إرسال طلب الخدمة</button>' +
      '<p class="muted" style="font-size:10px">الطلب مبدئي ويتطلب تأكيد مقدم الخدمة.</p>';
  }

  function ratingsBlock(p, ratings) {
    var list = ratings || [];
    var rows = list.map(function (r) {
      var stars = Number(r.stars || 0);
      return '<div class="package" style="display:block">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
          '<strong>' + esc(r.user_name || 'عميل') + '</strong>' +
          '<span>★ ' + stars + '</span>' +
        '</div>' +
        (r.comment ? '<div class="muted" style="font-size:11px;line-height:1.8;margin-top:5px">' + esc(r.comment) + '</div>' : '') +
        (r.reply ? '<div class="notice" style="margin-top:8px;font-size:10.5px">رد المزوّد: ' + esc(r.reply) + '</div>' : '') +
      '</div>';
    }).join('');
    return '<div class="section-card"><h3>تقييمات العملاء</h3>' +
      (rows || '<p class="muted" style="font-size:11.5px;margin:0 0 4px">ما فيه تقييمات بعد — كن أول من يقيّم هذا المزوّد.</p>') +
      '<div class="form-grid" style="margin-top:12px">' +
        '<div class="field full"><label>تقييمك</label>' +
          '<div class="eyh-stars" id="svcStarsRow" role="group" aria-label="تقييم المزوّد">' +
            [1, 2, 3, 4, 5].map(function (n) {
              return '<button type="button" class="eyh-star on" data-star="' + n + '" aria-label="' + n + ' نجوم">★</button>';
            }).join('') +
          '</div>' +
          '<input type="hidden" id="svcRateStars" value="5">' +
        '</div>' +
        '<div class="field full"><label>تعليق (اختياري)</label><textarea id="svcRateText" rows="2"></textarea></div>' +
      '</div>' +
      '<button class="primary full" onclick="window.eyhSubmitProviderRating(' + p.id + ')">أرسل التقييم</button>' +
    '</div>';
  }

  function detailMarkup(p, ratings) {
    var imgs = p.photos.length ? p.photos : [p.image];
    var head = (typeof window.makeGallery === 'function' && imgs.length)
      ? window.makeGallery(imgs, 'service-' + p.id)
      : '<div class="service-detail-photo" style="background-image:url(\'' + esc(p.image) + '\')"></div>';
    return backBtn() +
      head +
      '<div class="detail-info">' +
        '<span class="service-badge">' + esc(p.category) + '</span>' +
        '<h1>' + esc(p.name) + '</h1>' +
        '<p class="muted">' + detailMeta(p) + '</p>' +
        (p.desc ? '<p style="font-size:13px;line-height:1.9">' + esc(p.desc) + '</p>' : '') +
        '<h3>تفاصيل الخدمة</h3>' +
        '<div class="feature-list">' + featuresHtml(p) + '</div>' +
        '<p class="service-price" style="margin-top:15px">' + priceLine(p) + '</p>' +
      '</div>' +
      pricesBlock(p) +
      '<div class="service-detail-card"><h3>اطلب هذه الخدمة</h3>' + formBlock(p) + '</div>' +
      ratingsBlock(p, ratings);
  }

  function bindStars() {
    var row = document.getElementById('svcStarsRow');
    var hidden = document.getElementById('svcRateStars');
    if (!row || !hidden) return;
    row.querySelectorAll('[data-star]').forEach(function (b) {
      b.addEventListener('click', function () {
        var n = Number(b.dataset.star);
        hidden.value = String(n);
        row.querySelectorAll('[data-star]').forEach(function (o) {
          o.classList.toggle('on', Number(o.dataset.star) <= n);
        });
      });
    });
    row.querySelectorAll('[data-star]').forEach(function (o) {
      o.classList.toggle('on', Number(o.dataset.star) <= Number(hidden.value || 5));
    });
  }

  function bindGallerySwipe() {
    var g = document.querySelector('#serviceDetailContent .media-gallery');
    if (!g || g.dataset.swipe === '1' || typeof window.galleryMove !== 'function') return;
    g.dataset.swipe = '1';
    var x0 = 0;
    g.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    g.addEventListener('touchend', function (e) {
      var d = e.changedTouches[0].clientX - x0;
      if (Math.abs(d) > 40) window.galleryMove(g.id, d > 0 ? 1 : -1);
    }, { passive: true });
  }

  function paintDetail(p, ratings) {
    var box = document.getElementById('serviceDetailContent');
    if (!box) return;
    if (p.ratingCount === undefined) {
      p.ratingCount = (ratings || []).length;
    }
    box.innerHTML = detailMarkup(p, ratings);
    go('serviceDetail');
    bindStars();
    bindGallerySwipe();
    try { if (typeof window.eyhSvcForm === 'function') window.eyhSvcForm(); } catch (e) { /* الشكل تغيّر؟ ما نكسر */ }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function fetchDetail(id, force) {
    var n = Number(id);
    var cached = state.details[n];
    if (!force && cached && (Date.now() - cached.at) < DETAIL_TTL) {
      return Promise.resolve(cached);
    }
    return fetch(BASE + '/api/providers/' + n, { cache: 'no-store', headers: { Accept: 'application/json' } })
      .then(function (r) {
        if (r.status === 404) { var e = new Error('missing'); e.code = 404; throw e; }
        if (!r.ok) throw new Error('http ' + r.status);
        return r.json();
      })
      .then(function (d) {
        if (!d || !d.provider) throw new Error('empty');
        var hit = { provider: normalize(d.provider), ratings: d.ratings || [], at: Date.now() };
        state.details[n] = hit;
        var i = state.list.findIndex(function (x) { return x.id === n; });
        if (i !== -1) state.list[i] = hit.provider;
        return hit;
      });
  }

  window.eyhServiceDetail = function (id, force) {
    if (state.mode !== 'api') {
      return typeof legacyOpenDetail === 'function' ? legacyOpenDetail.apply(this, arguments) : undefined;
    }
    var n = Number(id);
    if (!n) return;
    var box = document.getElementById('serviceDetailContent');
    if (!box) return;
    var cached = state.details[n];
    if (cached && !force && (Date.now() - cached.at) < DETAIL_TTL) {
      paintDetail(cached.provider, cached.ratings);
      return;
    }
    box.innerHTML = backBtn() + '<div class="empty" style="margin-top:12px"><div class="big">✦</div>جاري تحميل بيانات مقدم الخدمة…</div>';
    go('serviceDetail');
    fetchDetail(n, force)
      .then(function (hit) { paintDetail(hit.provider, hit.ratings); })
      .catch(function (err) {
        box.innerHTML = backBtn() + '<div class="empty" style="margin-top:12px"><div class="big">⚠</div>' +
          (err && err.code === 404 ? 'هذا المزوّد ما هو متاح حالياً.' : 'ما قدرنا نجيب تفاصيل مقدم الخدمة الآن.') +
          '<br><button class="mini-btn" style="margin-top:12px" onclick="window.eyhServiceDetail(' + n + ',true)">جرّب مرة ثانية</button></div>';
      });
  };

  window.openServiceDetail = function (id) { return window.eyhServiceDetail(id, false); };

  /* ─────────────────────────── التقييم ─────────────────────────── */

  window.eyhSubmitProviderRating = function (id) {
    var n = Number(id);
    var stars = Number(val('svcRateStars')) || 5;
    var comment = val('svcRateText');
    if (!token()) {
      toast('سجّل دخولك عشان يوصل تقييمك باسمك');
      if (typeof window.openLogin === 'function') window.openLogin();
      return;
    }
    fetch(BASE + '/api/providers/' + n + '/ratings', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: 'Bearer ' + token()
      },
      body: JSON.stringify({ stars: stars, comment: comment })
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = {};
        try { data = text ? JSON.parse(text) : {}; } catch (e) { data = {}; }
        if (!res.ok) {
          var err = new Error(data.error || 'ما قدرنا نرسل التقييم، جرّب من جديد');
          err.status = res.status;
          throw err;
        }
        return data;
      });
    }).then(function () {
      delete state.details[n];
      return fetchDetail(n, true);
    }).then(function (hit) {
      paintDetail(hit.provider, hit.ratings);
      toast('شكراً لك، وصل تقييمك');
      load(true);
    }).catch(function (err) {
      if (err && err.status === 401) {
        toast('جلستك انتهت — دخّل مرة ثانية');
        if (typeof window.openLogin === 'function') window.openLogin();
        return;
      }
      toast(err && err.message ? err.message : 'ما قدرنا نرسل التقييم، جرّب من جديد');
    });
  };

  /* ─────────────────────────── الإقلاع ─────────────────────────── */

  window.eyhServices = {
    reload: function () { return load(true); },
    mode: function () { return state.mode; },
    list: function () { return state.list.slice(); },
    providerById: function (id) { return providerById(id); }
  };

  /* أول ما نحاول النافذة: نخلي الواجهة كما هي (محلي) لين يوصل الرد — بلا شاشة
     انتظار، فالقائمة المحلية تبقى ظاهرة لو الخادم نايم. */
  load(false);

  /* نفس رسمة الأقسام بعد أي رجوع لشاشة الخدمات. */
  var baseGo = window.go;
  if (typeof baseGo === 'function') {
    window.go = function (id) {
      var out = baseGo.apply(this, arguments);
      if (String(id) === 'services' && state.mode === 'api') {
        catUi('serviceCategories');
        syncFilterOptions();
        renderDirectory();
      }
      return out;
    };
  }

  /* أنماط صغيرة للحقول الجديدة فقط — لا تلمس أي طبقة أنماط موجودة. */
  (function injectStyle() {
    if (document.getElementById('eyh-svcwire-2026-12-01')) return;
    var st = document.createElement('style');
    st.id = 'eyh-svcwire-2026-12-01';
    st.textContent = [
      '.eyh-stars{display:flex;gap:7px;direction:ltr;justify-content:flex-end}',
      '.eyh-star{width:40px;height:40px;border:1px solid #ead9d4;border-radius:12px;background:#fdf6f3;color:#d9c3bd;font-size:19px;line-height:1;display:grid;place-items:center;transition:transform .15s,background .15s,color .15s}',
      '.eyh-star:active{transform:scale(.94)}',
      '.eyh-star.on{background:#fff3da;border-color:#efd9a8;color:#c8932a}',
      '#serviceDetailContent .media-gallery{margin:12px 0}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  })();
})();

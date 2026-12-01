/* «مناسباتك» — سياق المناسبة: اختيار من الرئيسية، متطلبات حسب النوع، وشريط «مناسبتك القادمة».
   يبقى كل شي اختياري: من يختار «شوف كل شي» يشوف التطبيق كامل بلا أي تصفية. */
(function () {
  'use strict';

  var KEY = 'eyh_occasion';
  var TYPES = ['عرس', 'خطوبة', 'تخرج', 'عيد ميلاد', 'مؤتمر', 'معرض'];
  var POSSESSIVE = {
    'عرس': 'عرسك', 'خطوبة': 'خطوبتك', 'تخرج': 'تخرجك',
    'عيد ميلاد': 'عيد ميلادك', 'مؤتمر': 'مؤتمرك', 'معرض': 'معرضك'
  };
  /* الحقول التي تهم كل نوع مناسبة فقط — لا نكثر على العميل. */
  var FIELDS = {
    'عرس': ['كوشة', 'صالة نساء', 'عرسان'],
    'خطوبة': ['كوشة', 'تصوير', 'ضيافة'],
    'تخرج': ['مسرح', 'شاشة', 'تصوير'],
    'عيد ميلاد': ['كيك', 'ديكور', 'تصوير'],
    'مؤتمر': ['شاشة', 'صوت', 'جلسات', 'بوفيه'],
    'معرض': ['أجنحة', 'كهرباء', 'أمن']
  };
  /* أسماء الأقسام بلسان المناسبة — نفس الأقسام ونفس البيانات. */
  var CAT_LABEL = {
    'كوشة': 'الكوش والإضاءة',
    'مصورون': 'التصوير والتوثيق',
    'تصوير': 'التصوير والتوثيق',
    'وجبات وضيافة': 'الضيافة',
    'ضيافة': 'الضيافة'
  };
  /* ترتيب أقسام الخدمات حسب المناسبة (الاسم الأصلي يبقى للبيانات). */
  var CAT_ORDER = {
    'عرس': ['كوشة', 'مصورون', 'وجبات وضيافة'],
    'خطوبة': ['كوشة', 'مصورون', 'وجبات وضيافة'],
    'تخرج': ['مصورون', 'فنانون ومنشدون', 'وجبات وضيافة'],
    'عيد ميلاد': ['وجبات وضيافة', 'مصورون', 'دي جي وصوتيات'],
    'مؤتمر': ['دي جي وصوتيات', 'وجبات وضيافة', 'مياه ومشروبات'],
    'معرض': ['دي جي وصوتيات', 'مياه ومشروبات', 'مصورون']
  };

  function read() {
    try { var v = localStorage.getItem(KEY); return TYPES.indexOf(v) >= 0 ? v : ''; } catch (e) { return ''; }
  }
  var current = read();

  function fields(occ) { return (FIELDS[occ] || FIELDS['عرس']).slice(); }
  function label(name) { return CAT_LABEL[name] || name; }
  function possessive(occ) { return POSSESSIVE[occ] || 'مناسبتك'; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ─────────────── سياق المناسبة ─────────────── */

  function announce(occ) {
    if (typeof window.showToast === 'function') {
      window.showToast(occ ? 'ضبطنا «' + occ + '» — الصالات والخدمات صارت على مناسبتك' : 'تشوف كل المناسبات');
    }
  }

  function set(occ) {
    current = TYPES.indexOf(occ) >= 0 ? occ : '';
    try { if (current) localStorage.setItem(KEY, current); else localStorage.removeItem(KEY); } catch (e) {}
    paintBar();
    reorderHome();
    reorderCats();
    /* «شوف كل شي» يرجّع ترتيب الصالات والقاعات كأول ما فتح التطبيق. */
    if (!current && typeof window.renderHome === 'function') window.renderHome();
    if (typeof window.eyhSetOccFilter === 'function') window.eyhSetOccFilter(current);
    announce(current);
  }

  /* ─────────────── شريط «مناسبتك ايش؟» ─────────────── */

  function barMarkup() {
    return '<section class="eyh-occ-hero" id="eyhOccasionBar" aria-label="مناسبتك ايش؟">' +
      '<div class="eyh-occ-hero-head"><h2>مناسبتك ايش؟</h2>' +
      '<button type="button" class="eyh-occ-skip" data-occ-all="1">شوف كل شي</button></div>' +
      '<div class="eyh-occ-big">' + TYPES.map(function (t) {
        return '<button type="button" class="eyh-occ-btn' + (current === t ? ' on' : '') + '" data-occ="' + esc(t) + '">' +
          '<span>' + esc(t) + '</span></button>';
      }).join('') + '</div></section>';
  }

  function paintBar() {
    var host = document.getElementById('eyhOccasionBar');
    var home = document.getElementById('home');
    if (!home) return;
    if (!host) {
      var wrap = home.querySelector('.wrap') || home;
      host = document.createElement('div');
      host.innerHTML = barMarkup();
      host = host.firstChild;
      wrap.insertBefore(host, wrap.firstChild);
      host.addEventListener('click', function (e) {
        var b = e.target.closest('[data-occ],[data-occ-all]');
        if (!b) return;
        if (b.hasAttribute('data-occ-all')) set('');
        else set(b.dataset.occ);
      });
      return;
    }
    Array.prototype.forEach.call(host.querySelectorAll('.eyh-occ-btn'), function (b) {
      b.classList.toggle('on', b.dataset.occ === current);
    });
  }

  /* ─────────────── إعادة ترتيب الصالات والأقسام ─────────────── */

  function reorderHome() {
    if (!current || typeof halls === 'undefined' || typeof card !== 'function') return;
    var sorted = halls.slice().sort(function (a, b) {
      var ra = (a.occasion || 'عرس') === current ? 0 : 1;
      var rb = (b.occasion || 'عرس') === current ? 0 : 1;
      return ra - rb;
    });
    var before = document.getElementById('homeVenuesBefore');
    var after = document.getElementById('homeVenuesAfter');
    if (before && after) {
      before.innerHTML = sorted.slice(0, 2).map(card).join('');
      after.innerHTML = sorted.slice(2, 5).map(card).join('');
    }
  }

  var BASE_ORDER = ['وجبات وضيافة', 'مصورون', 'فنانون ومنشدون', 'مياه ومشروبات', 'تأجير سيارات', 'دي جي وصوتيات', 'كوشة', 'تنسيق زهور', 'تجميل', 'أخرى'];

  function reorderCats() {
    var order = current ? (CAT_ORDER[current] || []) : BASE_ORDER;
    ['homeServiceCats', 'serviceCategories'].forEach(function (id) {
      var host = document.getElementById(id);
      if (!host) return;
      var nodes = Array.prototype.slice.call(host.children);
      nodes.sort(function (a, b) {
        var ka = order.indexOf(a.dataset.openCategory || '');
        var kb = order.indexOf(b.dataset.openCategory || '');
        return (ka < 0 ? 99 : ka) - (kb < 0 ? 99 : kb);
      });
      nodes.forEach(function (n) { host.appendChild(n); });
    });
  }

  /* ─────────────── متطلبات المناسبة في نموذج الحجز ─────────────── */

  function reqMarkup(occ) {
    return '<div class="eyh-req-box" id="eyhReqBox">' +
      '<div class="eyh-req-title">متطلبات «' + esc(occ) + '»</div>' +
      '<div class="eyh-req-chips">' + fields(occ).map(function (f) {
        return '<label class="eyh-req-chip"><input type="checkbox" value="' + esc(f) + '"><span>' + esc(f) + '</span></label>';
      }).join('') + '</div>' +
      '<p class="eyh-req-hint">علّم اللي تحتاجه — يوصل لصاحب المكان مع الحجز.</p></div>';
  }

  function mountReqBox() {
    var box = document.getElementById('eyhReqBox');
    var sel = document.getElementById('bookType');
    if (!sel) return;
    var occ = sel.value || 'عرس';
    if (!box) {
      var form = sel.closest('.form-card') || document.getElementById('bookingForm');
      if (!form) return;
      var holder = document.createElement('div');
      holder.innerHTML = reqMarkup(occ);
      box = holder.firstChild;
      var anchor = sel.closest('.field');
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(box, anchor.nextSibling);
      else form.appendChild(box);
    } else if (box.dataset.occ !== occ) {
      box.outerHTML = reqMarkup(occ);
      box = document.getElementById('eyhReqBox');
    }
    if (box) box.dataset.occ = occ;
  }

  function selectedRequirements() {
    var box = document.getElementById('eyhReqBox');
    if (!box) return [];
    return Array.prototype.filter.call(box.querySelectorAll('input[type=checkbox]'), function (i) { return i.checked; })
      .map(function (i) { return i.value; });
  }

  /* ─────────────── بطاقة المتطلبات في صفحة القاعة ─────────────── */

  function paintHallReqs() {
    var info = document.querySelector('#detailContent .detail-info');
    if (!info) return;
    var old = info.querySelector('.eyh-hall-req');
    if (old) old.remove();
    var hall = (typeof selectedHall !== 'undefined' && selectedHall) ? selectedHall : null;
    var occ = current || (hall && hall.occasion) || 'عرس';
    var box = document.createElement('div');
    box.className = 'eyh-hall-req';
    box.innerHTML = '<div class="eyh-req-title">متطلبات «' + esc(occ) + '» لهذي القاعة</div>' +
      '<div class="eyh-req-chips">' + fields(occ).map(function (f) {
        return '<span class="eyh-req-chip static">' + esc(f) + '</span>';
      }).join('') + '</div>' +
      '<p class="eyh-req-hint">نختارها معك في نموذج الحجز.</p>';
    var stats = info.querySelector('.stats');
    if (stats) info.insertBefore(box, stats);
    else info.appendChild(box);
  }

  /* ─────────────── «مناسبتك القادمة» ─────────────── */

  function daysUntil(dateStr) {
    var t = Date.parse(String(dateStr) + 'T00:00:00Z');
    if (isNaN(t)) return null;
    var today = new Date();
    var start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    return Math.round((t - start) / 86400000);
  }

  /* المصدر: حجوزات التطبيق إن كانت محمّلة، وإلا نجلبها بالتوكن من الخادم. */
  var remote = { at: 0, list: [], loading: null };
  function authToken() {
    try { return localStorage.getItem('eyh_token') || ''; } catch (e) { return ''; }
  }
  function loadMine() {
    if (remote.loading) return remote.loading;
    var tok = authToken();
    if (!tok) return Promise.resolve([]);
    var base = String(window.EYHEEN_API_BASE || 'https://eyheen-ursak-backend.onrender.com').replace(/\/+$/, '');
    remote.loading = fetch(base + '/api/bookings/mine', { headers: { Authorization: 'Bearer ' + tok }, cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : { bookings: [] }; })
      .then(function (d) {
        remote.list = (d.bookings || []).map(function (b) {
          return {
            id: b.id, kind: 'hall', venueId: b.hall_id, venue: b.hall_name, area: b.hall_area,
            date: b.date, status: b.status, occasion: b.occasion || 'عرس',
            requirements: Array.isArray(b.requirements) ? b.requirements : []
          };
        });
        remote.at = Date.now(); remote.loading = null; return remote.list;
      })
      .catch(function () { remote.loading = null; return remote.list; });
    return remote.loading;
  }

  function knownBookings() {
    var local = (typeof bookings !== 'undefined' && Array.isArray(bookings)) ? bookings : [];
    var now = Date.now();
    if (authToken() && (!remote.at || now - remote.at > 60000)) loadMine().then(function () { paintUpcoming(); });
    return local.length ? local : remote.list;
  }

  function upcoming() {
    var list = knownBookings();
    if (!authToken() && !list.length) return null;
    if (!list.length) return null;
    var best = null;
    list.forEach(function (b) {
      if (b.status !== 'مؤكد') return;
      if (b.kind && b.kind !== 'hall') return;
      var d = daysUntil(b.date);
      if (d === null || d < 0) return;
      if (!best || d < best.days) best = { booking: b, days: d };
    });
    return best;
  }

  function paintUpcoming() {
    var home = document.getElementById('home');
    if (!home) return;
    var strip = document.getElementById('eyhUpcoming');
    var up = upcoming();
    if (!up) { if (strip) strip.remove(); return; }
    var b = up.booking;
    var occ = b.occasion || 'عرس';
    var have = (b.requirements || []).map(function (x) { return String(x).trim(); });
    /* «عدد العرسان: 300» يعتبر بند «عرسان» مغطّى، فلا يظهر كناقص. */
    var open = fields(occ).filter(function (f) {
      return !have.some(function (h) { return h === f || h.indexOf(f) >= 0 || f.indexOf(h.split(':')[0]) === 0; });
    });
    var when = up.days === 0 ? 'اليوم' : 'بعد ' + up.days + ' يوم';
    if (!strip) {
      strip = document.createElement('section');
      strip.id = 'eyhUpcoming';
      strip.className = 'eyh-upcoming';
      var wrap = home.querySelector('.wrap') || home;
      var bar = document.getElementById('eyhOccasionBar');
      if (bar && bar.nextSibling) wrap.insertBefore(strip, bar.nextSibling);
      else wrap.insertBefore(strip, wrap.firstChild);
      strip.addEventListener('click', function (e) {
        var t = e.target.closest('[data-up-hall]');
        if (!t) return;
        if (typeof window.openDetail === 'function') window.openDetail(Number(t.dataset.upHall));
      });
    }
    strip.innerHTML = '<div class="eyh-up-top"><span class="eyh-up-kicker">مناسبتك القادمة</span>' +
      '<button type="button" class="eyh-up-go" data-up-hall="' + esc(b.venueId || b.hallId || '') + '">تفاصيل الحجز ←</button></div>' +
      '<div class="eyh-up-title">' + esc(possessive(occ)) + ' ' + esc(when) + '</div>' +
      '<p class="eyh-up-meta">' + esc(b.venue || b.name || '') + ' · ' + esc(b.date) + '</p>' +
      (open.length
        ? '<div class="eyh-up-open"><span>ناقص:</span>' + open.map(function (f) {
            return '<b class="eyh-up-chip">' + esc(f) + '</b>';
          }).join('') + '</div>'
        : '<div class="eyh-up-open done">كل المتطلبات جاهزة ✓</div>');
  }

  /* ─────────────── التشغيل ─────────────── */

  function tick() {
    paintBar();
    paintUpcoming();
    mountReqBox();
    var form = document.getElementById('bookingForm');
    if (form && form.classList.contains('active')) prefillBookType();
  }

  /* من اختار مناسبة في الرئيسية يبدأ نموذج الحجز على نفس المناسبة. */
  function prefillBookType() {
    var sel = document.getElementById('bookType');
    var form = document.getElementById('bookingForm');
    if (!sel || !form) return;
    if (current && sel.value !== current) {
      sel.value = current;
      try { sel.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) { /* لا شي */ }
    }
    mountReqBox();
  }

  function boot() {
    paintBar();
    if (current) {
      reorderHome();
      reorderCats();
      if (typeof window.eyhSetOccFilter === 'function') window.eyhSetOccFilter(current);
    }
    paintUpcoming();
    // نموذج الحجز: نبني الحقول عند فتحه ونبدّلها مع نوع المناسبة.
    document.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'bookType') mountReqBox();
    });
    document.addEventListener('click', function (e) {
      if (e.target.closest('[onclick*="startBooking"]')) setTimeout(prefillBookType, 60);
    }, true);
    var detail = document.getElementById('detailContent');
    if (detail) {
      var raf = null;
      new MutationObserver(function () {
        if (raf) cancelAnimationFrame(raf);
        raf = requestAnimationFrame(paintHallReqs);
      }).observe(detail, { childList: true, subtree: false });
    }
    setInterval(tick, 4000);
  }

  window.eyhOccasion = function () { return current; };
  window.eyhSetOccasion = set;
  window.eyhCatLabel = label;
  window.eyhReqFields = fields;
  window.eyhBookingRequirements = selectedRequirements;
  window.eyhUpcomingBooking = upcoming;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

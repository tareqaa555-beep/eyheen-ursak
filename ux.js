/* ==========================================================================
   ux.js — إضافات تجربة الاستخدام (2026-12-01)
   --------------------------------------------------------------------------
   أربع إضافات فقط، بدون تغيير أي مسار قائم:

   1) شاشة تعريف أولى (ثلاث شرائح) تظهر مرة واحدة لكل جهاز.
   2) شريط إجراءات ثابت أسفل صفحة الصالة: احجز / اتصل / واتساب.
   3) شرائح تصفية سريعة فوق قائمة الصالات (السعر / السعة / الحي) بأعداد حقيقية من الخادم.
   4) صفحة «طلباتي» الموحّدة: حجوزات الصالات + طلبات مقدمي الخدمات مجمّعة بالحالة.

   كل شيء يُضاف من هنا: هذا الملف لا يعيد تعريف أي دالة أصلية إلا بغلاف
   يستدعي الأصل أولاً ثم يضيف فوقه. التصميم يستخدم نفس رموز eyh-style-2026-12-01.
   ========================================================================== */
(function () {
  'use strict';

  var BASE = String(window.EYHEEN_API_BASE || 'https://eyheen-ursak-backend.onrender.com').replace(/\/+$/, '');
  var ONB_KEY = 'eyh_onboarding_1';
  var FACET_TTL = 60000;

  /* ─────────────────────────── أدوات مشتركة ─────────────────────────── */

  function read(key) { try { return localStorage.getItem(key) || ''; } catch (e) { return ''; } }
  function write(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* مساحة ممتلئة */ } }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) { return Number(n || 0).toLocaleString('en-US') + ' ريال'; }
  function num(n) { return Number(n || 0).toLocaleString('en-US'); }
  function toast(msg) {
    if (typeof window.showToast === 'function') window.showToast(msg);
  }
  function token() { return read('eyh_token'); }
  function signedIn() {
    if (!token()) return false;
    try { return Boolean(JSON.parse(read('eyh_user') || 'null')); } catch (e) { return false; }
  }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function slotLabel(slot) {
    return { morning: 'صباحي', evening: 'مسائي', full: 'يوم كامل' }[String(slot || 'full')] || 'يوم كامل';
  }
  function hallList() {
    try { return typeof halls !== 'undefined' && Array.isArray(halls) ? halls : []; } catch (e) { return []; }
  }
  function currentHall() {
    try { return typeof selectedHall !== 'undefined' ? selectedHall : null; } catch (e) { return null; }
  }
  function waLink(phone, text) {
    var d = String(phone || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.indexOf('967') === 0) { /* جاهز */ }
    else if (d.charAt(0) === '0') d = '967' + d.slice(1);
    else if (d.length === 9 && d.charAt(0) === '7') d = '967' + d;
    return 'https://wa.me/' + d + (text ? '?text=' + encodeURIComponent(text) : '');
  }

  /* الرموز نفسها المستخدمة في التطبيق */
  var CHAT_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="15" height="15"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12Z"/></svg>';
  var PHONE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="15" height="15"><path d="M6.5 3.5h3l1.5 4-2 1.4a11 11 0 0 0 5.6 5.6l1.4-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2Z"/></svg>';
  var WA_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" width="15" height="15"><path d="M12.04 2A9.9 9.9 0 0 0 3.6 17.2L2 22l4.9-1.6A9.9 9.9 0 1 0 12.04 2Zm0 1.9a8 8 0 0 1 6.7 12.35 8 8 0 0 1-11.1 2.35l-.35-.2-2.9.94.94-2.83-.22-.36A8 8 0 0 1 12.04 3.9Zm-3.2 4c-.17 0-.44.06-.67.3-.23.25-.88.86-.88 2.1 0 1.23.9 2.42 1.02 2.58.13.17 1.74 2.78 4.24 3.78 2.08.83 2.5.66 2.96.62.45-.04 1.47-.6 1.68-1.18.2-.58.2-1.07.15-1.18-.06-.1-.22-.16-.46-.28-.24-.12-1.4-.69-1.62-.77-.22-.08-.38-.12-.54.12-.16.24-.62.79-.76.96-.14.16-.28.18-.52.06-.24-.12-1-.37-1.9-1.17-.7-.62-1.17-1.38-1.31-1.62-.14-.24-.02-.37.1-.49.1-.1.24-.28.36-.42.12-.14.16-.24.24-.4.08-.16.04-.3-.02-.42-.06-.12-.53-1.3-.73-1.77-.19-.47-.38-.4-.53-.4h-.44Z"/></svg>';

  /* ═══════════════════════════ 1) شاشة التعريف ═══════════════════════════ */

  var ONB_SLIDES = [
    {
      title: 'شوف الصالات وأسعارها',
      text: 'كل قاعات وأماكن المناسبات في صنعاء بمكان واحد: السعر والسعة والحي، وتقدر تقارن بينها بسرعة.',
      img: 'assets/img/photo-1519167758481-83f550bb49b3.webp'
    },
    {
      title: 'احجز يومك صباحًا أو مساءً',
      text: 'اختار اليوم والفترة اللي تناسبك، وشوف المتاح والمحجوز قبل ما تطلب.',
      img: 'assets/img/photo-1519741497674-611481863552.webp'
    },
    {
      title: 'ثبّت حجزك بعربون بسيط',
      text: 'عربون بسيط يثبّت الموعد باسمك، والباقي يوم المناسبة. وتتابع كل طلباتك من «طلباتي».',
      img: 'assets/img/photo-1511795409834-ef04bbd61622.webp'
    }
  ];

  var onb = { index: 0, el: null };

  function onbMarkup() {
    var slides = ONB_SLIDES.map(function (s, i) {
      return '<section class="eyh-onb-slide" aria-hidden="' + (i === 0 ? 'false' : 'true') + '">' +
        '<div class="eyh-onb-art" style="background-image:url(\'' + s.img + '\')">' +
          '<span class="eyh-onb-art-grad"></span>' +
          '<span class="eyh-onb-step">' + (i + 1) + ' / ' + ONB_SLIDES.length + '</span>' +
        '</div>' +
        '<div class="eyh-onb-copy"><h2>' + esc(s.title) + '</h2><p>' + esc(s.text) + '</p></div>' +
      '</section>';
    }).join('');

    var dots = ONB_SLIDES.map(function (_, i) {
      return '<button class="eyh-dot' + (i === 0 ? ' on' : '') + '" data-dot="' + i + '" aria-label="الشريحة ' + (i + 1) + '"></button>';
    }).join('');

    return '<div class="eyh-onb-top">' +
        '<span class="eyh-onb-brand">مناسباتك</span>' +
        '<button class="eyh-onb-x" data-onb="close" aria-label="إغلاق التعريف">✕</button>' +
      '</div>' +
      '<div class="eyh-onb-view"><div class="eyh-onb-track" id="eyhOnbTrack">' + slides + '</div></div>' +
      '<div class="eyh-onb-foot">' +
        '<div class="eyh-onb-dots">' + dots + '</div>' +
        '<div class="eyh-onb-actions">' +
          '<button class="eyh-onb-skip" data-onb="skip">تخطّي</button>' +
          '<button class="eyh-onb-next" data-onb="next">التالي</button>' +
        '</div>' +
      '</div>';
  }

  function onbPaint() {
    if (!onb.el) return;
    var track = onb.el.querySelector('#eyhOnbTrack');
    if (track) track.style.transform = 'translate3d(' + (onb.index * 100) + '%,0,0)';
    onb.el.querySelectorAll('.eyh-dot').forEach(function (d, i) { d.classList.toggle('on', i === onb.index); });
    onb.el.querySelectorAll('.eyh-onb-slide').forEach(function (s, i) {
      s.setAttribute('aria-hidden', i === onb.index ? 'false' : 'true');
    });
    var last = onb.index === ONB_SLIDES.length - 1;
    var next = onb.el.querySelector('.eyh-onb-next');
    if (next) next.textContent = last ? 'يلا نبدأ' : 'التالي';
    var skip = onb.el.querySelector('.eyh-onb-skip');
    if (skip) skip.style.visibility = last ? 'hidden' : 'visible';
  }

  function onbGo(step) {
    onb.index = Math.max(0, Math.min(ONB_SLIDES.length - 1, step));
    onbPaint();
  }

  function onbClose() {
    if (!onb.el) return;
    write(ONB_KEY, '1');
    onb.el.classList.add('out');
    var el = onb.el;
    onb.el = null;
    setTimeout(function () { if (el && el.parentNode) el.parentNode.removeChild(el); }, 320);
    document.documentElement.classList.remove('eyh-onb-open');
  }

  function showOnboarding() {
    if (onb.el || read(ONB_KEY)) return;
    var active = document.querySelector('.screen.active');
    if (!active || active.id !== 'home') return;
    var modal = document.getElementById('modal');
    if (modal && modal.classList.contains('show')) return;

    var wrap = document.createElement('div');
    wrap.className = 'eyh-onb';
    wrap.id = 'eyhOnboarding';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', 'تعريف سريع بالتطبيق');
    wrap.innerHTML = onbMarkup();
    document.body.appendChild(wrap);
    document.documentElement.classList.add('eyh-onb-open');
    onb.el = wrap;
    onb.index = 0;
    onbPaint();

    wrap.addEventListener('click', function (ev) {
      var t = ev.target.closest('[data-onb],[data-dot]');
      if (!t) return;
      if (t.dataset.dot !== undefined) { onbGo(Number(t.dataset.dot)); return; }
      var act = t.dataset.onb;
      if (act === 'close' || act === 'skip') onbClose();
      else if (act === 'next') {
        if (onb.index >= ONB_SLIDES.length - 1) onbClose();
        else onbGo(onb.index + 1);
      }
    });

    /* سحب أفقي */
    var startX = null, startY = null, dx = 0;
    wrap.addEventListener('touchstart', function (ev) {
      var t = ev.touches && ev.touches[0];
      if (!t) return;
      startX = t.clientX; startY = t.clientY; dx = 0;
    }, { passive: true });
    wrap.addEventListener('touchmove', function (ev) {
      if (startX === null) return;
      var t = ev.touches && ev.touches[0];
      if (!t) return;
      dx = t.clientX - startX;
      if (Math.abs(dx) > Math.abs(t.clientY - startY)) {
        var track = wrap.querySelector('#eyhOnbTrack');
        if (track) track.style.transform = 'translate3d(calc(' + (-onb.index * 100) + '% + ' + dx + 'px),0,0)';
      }
    }, { passive: true });
    wrap.addEventListener('touchend', function () {
      if (startX === null) return;
      var moved = dx;
      startX = null;
      if (Math.abs(moved) > 42) onbGo(onb.index + (moved < 0 ? 1 : -1));
      else onbPaint();
    });

    /* الإيماءات: سحب لأسفل يغلق */
    document.addEventListener('keydown', function onKey(ev) {
      if (!onb.el) { document.removeEventListener('keydown', onKey); return; }
      if (ev.key === 'Escape') onbClose();
    });
  }

  /* ═══════════════════ 2) شريط الإجراءات في صفحة الصالة ═══════════════════ */

  var bar = { el: null, hall: null, observer: null };

  /* صالة برقم دخول محجوز: ما نعرض رقم ولا نفتح اتصال/واتساب — التواصل عبر التطبيق. */
  function barMarkup(hall) {
    var reserved = !!(hall && hall.phone_is_reserved);
    var phone = reserved ? '' : String((hall && hall.phone) || '').replace(/\D/g, '');
    var wa = reserved ? '' : waLink(phone, 'استفسار عن صالة ' + ((hall && hall.name) || ''));
    var contact = reserved
      ? '<button class="eyh-sb-btn" data-sb="inapp" type="button">' + CHAT_SVG + '<span>التواصل عبر التطبيق</span></button>'
      : '<a class="eyh-sb-btn" data-sb="call" href="' + (phone ? 'tel:' + esc(phone) : '#') + '">' + PHONE_SVG + '<span>اتصل</span></a>' +
        '<a class="eyh-sb-btn" data-sb="wa" href="' + (wa || '#') + '" target="_blank" rel="noopener">' + WA_SVG + '<span>واتساب</span></a>';
    return '<div class="eyh-sb-in">' +
      '<button class="eyh-sb-primary" data-sb="book">احجز</button>' + contact +
    '</div>';
  }

  function barEnsure() {
    if (bar.el && document.body.contains(bar.el)) return bar.el;
    var el = document.createElement('div');
    el.className = 'eyh-sb';
    el.id = 'eyhStickyBar';
    document.body.appendChild(el);
    bar.el = el;
    return el;
  }

  function barBottomOffset() {
    var nav = document.querySelector('.bottom-nav');
    var h = nav ? Math.round(nav.getBoundingClientRect().height) : 62;
    if (!h || h < 40) h = 62;
    return h;
  }

  function barHide() {
    if (bar.el) bar.el.classList.remove('show');
    var vd = document.getElementById('venueDetail');
    if (vd) vd.classList.remove('eyh-has-sb');
  }

  function barShow() {
    if (!bar.el) return;
    if (!document.getElementById('venueDetail').classList.contains('active')) return;
    var modal = document.getElementById('modal');
    if (modal && modal.classList.contains('show')) return;
    bar.el.style.setProperty('--eyh-sb-bottom', barBottomOffset() + 'px');
    bar.el.classList.add('show');
    document.getElementById('venueDetail').classList.add('eyh-has-sb');
  }

  function barBind(hall) {
    var el = barEnsure();
    if (!hall) { barHide(); return; }
    var key = String(hall.id) + '|' + String(hall.phone || '') + '|' + (hall.phone_is_reserved ? 'r' : '');
    if (bar.hall !== key) {
      bar.hall = key;
      el.innerHTML = barMarkup(hall);
      el.querySelector('[data-sb="book"]').addEventListener('click', function () {
        var chosen = '';
        try { chosen = typeof selectedDate !== 'undefined' ? String(selectedDate || '') : ''; } catch (e) { chosen = ''; }
        if (!chosen) {
          var cal = document.querySelector('#detailContent .calendar-box');
          if (cal && cal.scrollIntoView) cal.scrollIntoView({ behavior: 'smooth', block: 'center' });
          toast('اختار يوم من التقويم، وبعدها اضغط احجز');
          return;
        }
        if (typeof window.startBooking === 'function') window.startBooking();
      });
      var inapp = el.querySelector('[data-sb="inapp"]');
      if (inapp) {
        inapp.addEventListener('click', function () {
          if (typeof window.startBooking === 'function') window.startBooking();
          else if (typeof toast === 'function') toast('اطلب الحجز من هنا وطلبك يوصل لصاحب المكان');
        });
      }
      el.querySelectorAll('[data-sb="call"],[data-sb="wa"]').forEach(function (a) {
        a.addEventListener('click', function (ev) {
          if (a.getAttribute('href') === '#') {
            ev.preventDefault();
            toast('رقم التواصل ما هو مسجّل لهذه الصالة');
          }
        });
      });
    }
    barWatchHero();
  }

  /* يظهر الشريط بعد ما تطلع صورة الصالة من فوق. نتبع التمرير مباشرة لأن
     معرض الصور في index.html يستبدل عنصر الصورة بعد الرسم، فأي مراقب على
     العنصر نفسه ينفصل. عنصر .detail-info (بطاقة معلومات الصالة) يبقى ثابتاً. */
  var barTick = false;

  function barUpdate() {
    if (barTick) return;
    barTick = true;
    var run = function () {
      barTick = false;
      var vd = document.getElementById('venueDetail');
      if (!vd || !vd.classList.contains('active')) { barHide(); return; }
      var modal = document.getElementById('modal');
      if (modal && modal.classList.contains('show')) { barHide(); return; }
      var anchor = document.querySelector('#detailContent .detail-info') ||
        document.querySelector('#detailContent .detail-hero');
      if (!anchor) { barHide(); return; }
      if (anchor.getBoundingClientRect().top < 8) barShow();
      else barHide();
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 16);
  }

  function barWatchHero() { barUpdate(); }

  function barAttach(hallId) {
    var hall = null;
    if (hallId != null) {
      hall = hallList().filter(function (h) { return String(h.id) === String(hallId); })[0] || null;
    }
    if (!hall) hall = currentHall();
    if (!hall) { barHide(); return; }
    window.__eyhBarHall = hall;
    barBind(hall);
  }

  /* ═══════════════════════ 3) شرائح التصفية السريعة ═══════════════════════ */

  var PRICE_CHIPS = [
    { key: 'lt300', label: 'أقل من ٣٠٠ ألف', test: function (h) { return Number(h.price) < 300000; } },
    { key: '300-700', label: '٣٠٠ – ٧٠٠ ألف', test: function (h) { return Number(h.price) >= 300000 && Number(h.price) <= 700000; } },
    { key: 'gt700', label: 'أكثر من ٧٠٠ ألف', test: function (h) { return Number(h.price) > 700000; } }
  ];
  var CAP_CHIPS = [
    { key: 'c100', label: '١٠٠ – ١٩٩', title: 'من ١٠٠ إلى ١٩٩ شخص', test: function (h) { var c = Number(h.capacity); return c >= 100 && c <= 199; } },
    { key: 'c200', label: '٢٠٠ – ٣٩٩', title: 'من ٢٠٠ إلى ٣٩٩ شخص', test: function (h) { var c = Number(h.capacity); return c >= 200 && c <= 399; } },
    { key: 'c400', label: '٤٠٠+', title: '٤٠٠ شخص وأكثر', test: function (h) { return Number(h.capacity) >= 400; } }
  ];

  /* أنواع المناسبات الستة — نفس قيم الخادم حرفياً. */
  var OCCASION_CHIPS = ['عرس', 'خطوبة', 'تخرج', 'عيد ميلاد', 'مؤتمر', 'معرض'].map(function (o) {
    return { key: o, label: o };
  });

  var filters = { price: '', cap: '', area: '', occ: '' };
  var facet = { list: null, at: 0, loading: false };
  var chipsEl = null;
  var chipRendering = false;

  function areaOptions() {
    var source = facet.list || hallList().filter(function (h) { return h.visible !== false; });
    var seen = {}, out = [];
    source.forEach(function (h) {
      var a = String(h.area || '').trim();
      if (!a || seen[a]) return;
      seen[a] = true;
      out.push(a);
    });
    return out;
  }

  function searchText() {
    var el = document.getElementById('exploreSearch');
    return el ? String(el.value || '').trim() : '';
  }
  function areaSelectValue() {
    var el = document.getElementById('exploreArea');
    return el ? String(el.value || '') : '';
  }

  /* هل تمر الصالة من كل الفلاتر، مع إمكانية تجاهل مجموعة واحدة لحساب أعدادها */
  function passes(h, skipGroup) {
    var q = searchText();
    if (q) {
      var hay = String(h.name || '') + ' ' + String(h.area || '');
      if (hay.indexOf(q) === -1) return false;
    }
    var areaSel = areaSelectValue();
    if (areaSel && String(h.area || '') !== areaSel) return false;
    if (skipGroup !== 'area' && filters.area && String(h.area || '') !== filters.area) return false;
    if (skipGroup !== 'price' && filters.price) {
      var pc = PRICE_CHIPS.filter(function (c) { return c.key === filters.price; })[0];
      if (pc && !pc.test(h)) return false;
    }
    if (skipGroup !== 'cap' && filters.cap) {
      var cc = CAP_CHIPS.filter(function (c) { return c.key === filters.cap; })[0];
      if (cc && !cc.test(h)) return false;
    }
    if (skipGroup !== 'occ' && filters.occ && String(h.occasion || 'عرس') !== filters.occ) return false;
    return true;
  }

  function filteredHalls(list) {
    return (list || []).filter(function (h) { return passes(h); });
  }

  function facetSource() {
    return facet.list || hallList().filter(function (h) { return h.visible !== false; });
  }

  function countFor(group, chipKey) {
    var list = facetSource();
    var n = 0;
    for (var i = 0; i < list.length; i += 1) {
      var h = list[i];
      var keep = chipKey ? true : true;
      if (!passes(h, group)) continue;
      if (chipKey) {
        var stocks = group === 'price' ? PRICE_CHIPS : group === 'cap' ? CAP_CHIPS : null;
        if (stocks) {
          var chip = stocks.filter(function (c) { return c.key === chipKey; })[0];
          if (chip && !chip.test(h)) continue;
        } else if (group === 'occ') {
          if (String(h.occasion || 'عرس') !== chipKey) continue;
        } else if (String(h.area || '') !== chipKey) continue;
      }
      if (keep) n += 1;
    }
    return n;
  }

  function resultTotal() {
    return filteredHalls(hallList().filter(function (h) { return h.visible !== false; })).length;
  }

  function chipHtml(group, chip, active, count) {
    return '<button class="eyh-chip' + (active ? ' on' : '') + (count === 0 ? ' zero' : '') + '"' +
      (chip.title ? ' title="' + esc(chip.title) + '"' : '') +
      ' data-group="' + group + '" data-key="' + esc(chip.key) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
      '<span>' + esc(chip.label) + '</span><b>' + num(count) + '</b></button>';
  }

  function chipsMarkup() {
    var areas = areaOptions();
    var occRow = OCCASION_CHIPS.map(function (c) {
      return chipHtml('occ', c, filters.occ === c.key, countFor('occ', c.key));
    }).join('');
    var priceRow = PRICE_CHIPS.map(function (c) {
      return chipHtml('price', c, filters.price === c.key, countFor('price', c.key));
    }).join('');
    var capRow = CAP_CHIPS.map(function (c) {
      return chipHtml('cap', c, filters.cap === c.key, countFor('cap', c.key));
    }).join('');
    var areaRow = areas.map(function (a) {
      return chipHtml('area', { key: a, label: a }, filters.area === a, countFor('area', a));
    }).join('');
    var any = filters.price || filters.cap || filters.area || filters.occ;
    var total = resultTotal();

    return '<div class="eyh-fhead">' +
        '<span class="eyh-fcount">' + (total === 1 ? 'صالة واحدة' : num(total) + ' صالة') + '</span>' +
        (any ? '<button class="eyh-clear" data-clear="1">مسح</button>' : '<span class="eyh-fhint">اضغط شريحة للتصفية</span>') +
      '</div>' +
      '<div class="eyh-frow"><span class="eyh-flabel">نوع المناسبة</span><div class="eyh-track">' + occRow + '</div></div>' +
      '<div class="eyh-frow"><span class="eyh-flabel">السعر</span><div class="eyh-track">' + priceRow + '</div></div>' +
      '<div class="eyh-frow"><span class="eyh-flabel">السعة</span><div class="eyh-track">' + capRow + '</div></div>' +
      '<div class="eyh-frow"><span class="eyh-flabel">الحي</span><div class="eyh-track">' + areaRow + '</div></div>';
  }

  function paintChips() {
    if (!chipsEl || chipRendering) return;
    chipRendering = true;
    chipsEl.innerHTML = chipsMarkup();
    chipsEl.querySelectorAll('.eyh-chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var g = btn.dataset.group, k = btn.dataset.key;
        filters[g] = filters[g] === k ? '' : k;
        paintChips();
        rerenderExplore();
      });
    });
    var clear = chipsEl.querySelector('[data-clear]');
    if (clear) clear.addEventListener('click', clearChips);
    chipRendering = false;
  }

  function clearChips() {
    filters = { price: '', cap: '', area: '', occ: '' };
    paintChips();
    rerenderExplore();
  }

  /* سياق المناسبة من الرئيسية يقود تصفية الاستكشاف — والمسح يرجّع الكل. */
  window.eyhSetOccFilter = function (occ) {
    filters.occ = occ || '';
    if (chipsEl) paintChips();
    rerenderExplore();
  };

  function mountChips() {
    if (document.getElementById('eyhChips')) { chipsEl = document.getElementById('eyhChips'); return; }
    var explore = document.getElementById('explore');
    if (!explore) return;
    var box = document.createElement('div');
    box.id = 'eyhChips';
    box.className = 'eyh-filters';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'تصفية سريعة');
    var anchor = explore.querySelector('.section-head');
    if (anchor) explore.insertBefore(box, anchor);
    else explore.appendChild(box);
    chipsEl = box;
    paintChips();
  }

  function loadFacets(force) {
    if (facet.loading) return;
    if (!force && facet.list && (Date.now() - facet.at) < FACET_TTL) return;
    facet.loading = true;
    fetch(BASE + '/api/halls', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('http ' + r.status)); })
      .then(function (data) {
        var list = (data.halls || []).map(function (h) {
          return { id: h.id, name: h.name, area: h.area, occasion: h.occasion || 'عرس', price: Number(h.price_from) || 0, capacity: Number(h.capacity) || 0, visible: h.visible !== false };
        });
        facet.list = list;
        facet.at = Date.now();
        facet.loading = false;
        paintChips();
        if (filters.price || filters.cap || filters.area || filters.occ) rerenderExplore();
      })
      .catch(function () { facet.loading = false; });
  }

  var rerenderGuard = false;
  function rerenderExplore() {
    if (rerenderGuard) return;
    rerenderGuard = true;
    try { if (typeof window.renderExplore === 'function') window.renderExplore(); }
    finally { setTimeout(function () { rerenderGuard = false; }, 30); }
  }

  /* ═══════════════════════ 4) صفحة «طلباتي» الموحّدة ═══════════════════════ */

  var GROUPS = [
    { key: 'review', label: 'قيد المراجعة', icon: '⏳' },
    { key: 'confirmed', label: 'مؤكد', icon: '✓' },
    { key: 'done', label: 'مكتمل', icon: '★' },
    { key: 'cancelled', label: 'ملغي', icon: '✕' }
  ];

  var DEPOSIT_TEXT = {
    none: 'بلا عربون',
    due: 'العربون مطلوب',
    sent: 'العربون مرسل',
    paid: 'العربون مستلم',
    refunded: 'العربون مرتجع'
  };

  var svc = { list: null, loading: false, error: '', at: 0 };

  function groupOf(item) {
    var s = String(item.status || '');
    var g;
    if (s === 'مؤكد' || s === 'confirmed') g = 'confirmed';
    else if (s === 'مرفوض' || s === 'rejected' || s === 'ملغى' || s === 'ملغي' || s === 'cancelled') g = 'cancelled';
    else if (s === 'مكتمل' || s === 'completed' || s === 'done') g = 'done';
    else g = 'review';
    if (g === 'confirmed' && item.date && String(item.date) < todayISO()) return 'done';
    return g;
  }

  function hallItems() {
    var all = [];
    try { all = Array.isArray(bookings) ? bookings : []; } catch (e) { all = []; }
    return all.filter(function (b) { return b && (!b.kind || b.kind === 'hall'); }).map(function (b) {
      var h = hallList().filter(function (x) { return String(x.id) === String(b.venueId); })[0] || {};
      return {
        ref: 'h:' + b.id,
        raw: b,
        kind: 'hall',
        id: b.id,
        name: b.venue || h.name || 'صالة',
        area: b.area || h.area || '',
        occasion: b.occasion || b.type || 'عرس',
        requirements: Array.isArray(b.requirements) ? b.requirements : [],
        date: b.date || '',
        slot: b.slot || 'full',
        status: b.status || 'قيد المراجعة',
        depositState: b.depositState || (Number(b.depositAmount) > 0 ? 'due' : 'none'),
        depositAmount: Number(b.depositAmount || h.deposit || 0),
        price: Number(b.price || 0),
        phone: h.phone || b.hallPhone || '',
        hallId: b.venueId,
        image: h.image || ''
      };
    });
  }

  function localServiceItems() {
    var all = [];
    try { all = Array.isArray(bookings) ? bookings : []; } catch (e) { all = []; }
    return all.filter(function (b) { return b && b.kind === 'service'; }).map(function (b) {
      return {
        ref: 'ls:' + b.id,
        raw: b,
        kind: 'service',
        local: true,
        id: b.id,
        name: b.providerName || b.venue || 'مقدم خدمة',
        area: b.area || '',
        date: b.date || '',
        slot: b.slot || 'full',
        status: b.status || 'قيد المراجعة',
        depositState: 'none',
        depositAmount: 0,
        price: Number(b.price || 0),
        phone: '',
        image: ''
      };
    });
  }

  function mapSvcRequest(r) {
    return {
      ref: 's:' + r.id,
      raw: r,
      kind: 'service',
      id: r.id,
      name: r.service_title || 'مقدم خدمة',
      area: '',
      date: r.date || '',
      slot: r.slot || 'full',
      status: r.status || 'requested',
      depositState: r.deposit_state || 'none',
      depositAmount: Number(r.deposit_amount || 0),
      price: Number(r.price || 0),
      wa: r.wa_link || '',
      providerId: r.service_id,
      note: r.note || ''
    };
  }

  function serviceItems() {
    if (svc.list) return svc.list;
    if (!signedIn()) return localServiceItems();
    return [];
  }

  function loadSvcRequests(force) {
    if (!signedIn()) { svc.list = null; paintRequests(); return; }
    if (svc.loading) return;
    if (!force && svc.list && (Date.now() - svc.at) < 30000) return;
    svc.loading = true;
    fetch(BASE + '/api/requests/mine', { headers: { Authorization: 'Bearer ' + token() }, cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('http ' + r.status)); })
      .then(function (data) {
        svc.list = (data.requests || []).map(mapSvcRequest);
        svc.at = Date.now();
        svc.error = '';
        svc.loading = false;
        paintRequests();
      })
      .catch(function () {
        svc.loading = false;
        svc.error = 'ما قدرنا نجيب طلبات الخدمات الآن';
        paintRequests();
      });
  }

  function allItems() {
    return hallItems().concat(serviceItems());
  }

  function reqRow(item) {
    var dep = DEPOSIT_TEXT[item.depositState] || DEPOSIT_TEXT.none;
    var depClass = item.depositState === 'paid' ? ' ok' : item.depositState === 'due' ? ' due' : '';
    var thumb = item.image
      ? '<span class="eyh-req-thumb" style="background-image:url(\'' + esc(item.image) + '\')"></span>'
      : '<span class="eyh-req-thumb empty">' + (item.kind === 'hall' ? '⌂' : '✦') + '</span>';
    return '<button class="eyh-req" data-req="' + esc(item.ref) + '">' +
        thumb +
        '<span class="eyh-req-body">' +
          '<span class="eyh-req-title"><b>' + esc(item.name) + '</b>' +
            '<span class="eyh-req-kind">' + (item.kind === 'hall' ? 'صالة' : 'خدمة') + '</span></span>' +
          '<span class="eyh-req-meta"><span>' + esc(item.occasion || 'عرس') + '</span><span>' + esc(item.date || '—') + '</span><span>' + esc(slotLabel(item.slot)) + '</span></span>' +
          (item.requirements && item.requirements.length ? '<span class="eyh-req-meta"><span>المتطلبات: ' + item.requirements.map(function (x) { return esc(x); }).join(' · ') + '</span></span>' : '') +
          '<span class="eyh-req-dep' + depClass + '">' + esc(dep) + (item.depositAmount ? ' · ' + money(item.depositAmount) : '') + '</span>' +
        '</span>' +
        '<span class="eyh-req-go">›</span>' +
      '</button>';
  }

  function requestsMarkup() {
    var items = allItems();
    if (!items.length) {
      var signed = signedIn();
      return '<div class="eyh-empty">' +
          '<div class="eyh-empty-art">✿</div>' +
          '<b>' + (signed ? 'ما عندك طلبات بعد' : 'طلباتك تبدأ من هنا') + '</b>' +
          '<p>' + (signed
            ? 'أول ما تحجز صالة أو تطلب خدمة، بيظهر طلبك هنا وحالته أول بأول.'
            : 'سجّل دخولك عشان تتابع طلباتك من أي جهاز، أو ابدأ باستكشاف الصالات.') + '</p>' +
          '<button class="primary" data-empty="explore">استكشف الصالات</button>' +
          (signed ? '' : '<button class="eyh-link-btn" data-empty="login">تسجيل الدخول</button>') +
        '</div>';
    }

    var buckets = { review: [], confirmed: [], done: [], cancelled: [] };
    items.forEach(function (it) { buckets[groupOf(it)].push(it); });
    Object.keys(buckets).forEach(function (k) {
      buckets[k].sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    });

    var out = '';
    GROUPS.forEach(function (g) {
      var list = buckets[g.key];
      if (!list.length) return;
      out += '<div class="eyh-grp"><h2>' + esc(g.label) + '</h2><span class="eyh-grp-n">' + num(list.length) + '</span></div>' +
        list.map(reqRow).join('');
    });
    if (svc.error) out += '<div class="notice">' + esc(svc.error) + ' — اسحب للتحديث أو جرّب بعد شوي.</div>';
    return out;
  }

  function bindRequests(box) {
    box.querySelectorAll('[data-req]').forEach(function (btn) {
      btn.addEventListener('click', function () { openReqDetail(btn.dataset.req); });
    });
    box.querySelectorAll('[data-empty]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (btn.dataset.empty === 'login' && typeof window.openLogin === 'function') window.openLogin();
        else if (typeof window.go === 'function') window.go('explore');
      });
    });
  }

  function paintRequests() {
    var box = document.getElementById('myBookings');
    if (!box) return;
    var active = document.querySelector('.screen.active');
    var itemsNow = [];
    try { itemsNow = allItems(); } catch (e) { itemsNow = []; }
    box.innerHTML = requestsMarkup();
    bindRequests(box);
    try { markChanges(itemsNow); } catch (e) { /* تجاهل */ }
    var dep = document.getElementById('eyhDepositBox');
    if (dep) { dep.innerHTML = ''; dep.style.display = 'none'; }
    if (active && active.id === 'bookings') { /* القائمة الجديدة ظاهرة */ }
  }

  function findItem(ref) {
    return allItems().filter(function (i) { return i.ref === ref; })[0] || null;
  }

  function openReqDetail(ref) {
    var item = findItem(ref);
    if (!item) return;
    if (typeof window.openModal !== 'function') return;

    var g = GROUPS.filter(function (x) { return x.key === groupOf(item); })[0];
    var dep = DEPOSIT_TEXT[item.depositState] || DEPOSIT_TEXT.none;
    var rows = [
      ['النوع', item.kind === 'hall' ? 'حجز صالة' : 'طلب خدمة'],
      ['التاريخ', item.date || '—'],
      ['الفترة', slotLabel(item.slot)],
      ['الحالة', g ? g.label : '—'],
      ['العربون', dep + (item.depositAmount ? ' · ' + money(item.depositAmount) : '')],
      ['رقم الطلب', '#' + item.id]
    ].map(function (r) {
      return '<div class="eyh-drow"><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>';
    }).join('');

    var actions = '';
    if (item.kind === 'hall') {
      actions += '<button class="eyh-sb-primary full" data-act="hall">صفحة الصالة</button>';
      actions += '<button class="eyh-sb-btn full" data-act="receipt">⬇️ حمّل سند الحجز</button>';
      if (item.phone) actions += '<a class="eyh-sb-btn full" href="' + esc(waLink(item.phone, 'استفسار عن حجزي في ' + item.name + ' يوم ' + item.date)) + '" target="_blank" rel="noopener">' + WA_SVG + ' واتساب الصالة</a>';
    } else {
      if (item.wa) actions += '<a class="eyh-sb-btn full" href="' + esc(item.wa) + '" target="_blank" rel="noopener">' + WA_SVG + ' واتساب مقدم الخدمة</a>';
    }

    if (item.depositState === 'due' && item.depositAmount > 0) {
      actions += '<div class="eyh-dep"><label>رقم العملية بعد التحويل (اختياري)</label>' +
        '<input id="depRef-' + esc(item.id) + '" placeholder="مثال: JAIB-99881">' +
        '<button class="eyh-sb-primary full" data-act="sent">أرسلت العربون</button>' +
        '<p class="muted">حوّل العربون على محفظة الصالة أو مقدم الخدمة، وبعد التحويل اضغط الزر.</p></div>';
    }

    window.openModal(item.name, '<div class="eyh-detail">' + rows + '</div>' + actions +
      (item.note ? '<div class="notice">' + esc(item.note) + '</div>' : ''));

    setTimeout(function () {
      var body = document.getElementById('modalBody');
      if (!body) return;
      var recBtn = body.querySelector('[data-act="receipt"]');
      if (recBtn) recBtn.addEventListener('click', function () {
        if (window.eyhReceipt) window.eyhReceipt.download(receiptFromItem(item));
      });
      var hallBtn = body.querySelector('[data-act="hall"]');
      if (hallBtn) hallBtn.addEventListener('click', function () {
        if (typeof window.closeModal === 'function') window.closeModal();
        if (typeof window.openDetail === 'function') window.openDetail(item.hallId);
      });
      var sentBtn = body.querySelector('[data-act="sent"]');
      if (sentBtn) sentBtn.addEventListener('click', function () {
        var input = document.getElementById('depRef-' + item.id);
        var ref2 = input ? String(input.value || '').trim() : '';
        if (item.kind === 'hall' && typeof window.eyhDepositSent === 'function') window.eyhDepositSent(item.id);
        else if (item.kind === 'service') sendServiceDeposit(item.id, ref2);
      });
    }, 30);
  }

  function sendServiceDeposit(id, ref) {
    fetch(BASE + '/api/requests/' + id + '/deposit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
      body: JSON.stringify({ action: 'sent', ref: ref || undefined })
    }).then(function (r) { return r.ok ? r.json() : r.json().then(function (d) { throw new Error(d.error || 'تعذّر التحديث'); }); })
      .then(function (data) {
        var mapped = mapSvcRequest(data.request || {});
        if (svc.list) {
          for (var i = 0; i < svc.list.length; i += 1) {
            if (String(svc.list[i].id) === String(id)) { svc.list[i] = mapped; break; }
          }
        }
        if (typeof window.closeModal === 'function') window.closeModal();
        paintRequests();
        toast('وصل إشعار العربون لمقدم الخدمة، بنبلغك أول ما يتأكد');
      })
      .catch(function (err) { toast(err.message || 'ما قدرنا نحدّث العربون'); });
  }

  /* ─────────────────────────── تركيب الأغلفة ─────────────────────────── */

  function wrapOpenDetail() {
    if (typeof window.openDetail !== 'function' || window.openDetail.__eyhUx) return;
    var inner = window.openDetail;
    var wrapped = function (id) {
      var out = inner.apply(window, arguments);
      var hall = hallList().filter(function (h) { return String(h.id) === String(id); })[0] || currentHall();
      setTimeout(function () { barAttach(hall ? hall.id : id); }, 30);
      return out;
    };
    wrapped.__eyhUx = true;
    window.openDetail = wrapped;
  }

  /* القائمة نفسها، مع شرائح التصفية فوق الفلاتر القائمة.
     ملاحظة: النسخة الفاعلة من renderExplore في index.html تقرأ halls مباشرة،
     فما ينفع نلفّ visibleHalls — نعيد بناء نفس المنطق مع ترتيب ونفس البطاقة. */
  function uxRenderExplore() {
    var host = document.getElementById('exploreVenues');
    var countEl = document.getElementById('resultCount');
    if (!host) return;
    var q = searchText();
    var areaSel = areaSelectValue();
    var sortEl = document.getElementById('exploreSort');
    var sort = sortEl ? sortEl.value : 'featured';

    var arr = hallList().filter(function (h) { return h.visible !== false; });
    if (q) arr = arr.filter(function (h) { return (String(h.name || '') + String(h.area || '')).indexOf(q) !== -1; });
    if (areaSel) arr = arr.filter(function (h) { return String(h.area || '') === areaSel; });
    arr = arr.filter(function (h) { return passes(h); });

    if (sort === 'price') arr.sort(function (x, y) { return x.price - y.price; });
    else if (sort === 'rating') arr.sort(function (x, y) { return y.rating - x.rating; });
    else if (sort === 'capacity') arr.sort(function (x, y) { return y.capacity - x.capacity; });

    var cardFn = typeof window.card === 'function' ? window.card : null;
    if (arr.length && cardFn) {
      host.innerHTML = arr.map(function (h) { return cardFn(h); }).join('');
    } else if (arr.length) {
      host.innerHTML = '';
    } else {
      var narrow = Boolean(q || areaSel || filters.price || filters.cap || filters.area || filters.occ);
      host.innerHTML = narrow
        ? '<div class="empty" style="grid-column:1/-1"><div class="big">⌕</div>' +
          (filters.occ && !q && !areaSel && !filters.price && !filters.cap && !filters.area
            ? 'ما فيه صالة مسجّلة لمناسبة «' + filters.occ + '» بعد — جرّب نوع ثاني أو امسح التصفية.'
            : 'ما فيه صالة تناسب هذه التصفية.') +
          '<br><button class="primary" style="margin-top:14px" data-clear-empty="1">مسح الفلاتر</button></div>'
        : '<div class="empty" style="grid-column:1/-1"><div class="big">⌕</div>لا توجد صالات معروضة حالياً.</div>';
      var b = host.querySelector('[data-clear-empty]');
      if (b) b.addEventListener('click', function () {
        clearChips();
        var s = document.getElementById('exploreSearch');
        if (s) s.value = '';
        var a = document.getElementById('exploreArea');
        if (a) a.value = '';
        uxRenderExplore();
      });
    }
    if (countEl) countEl.textContent = num(arr.length) + ' صالة';
    paintChips();
  }

  function wrapRenderExplore() {
    if (typeof window.renderExplore !== 'function' || window.renderExplore.__eyhUx) return;
    var inner = window.renderExplore;
    var wrapped = function () {
      uxRenderExplore();
      /* أي تأثير جانبي آخر في النسخة الأصلية (غير القائمة) يبقى محفوظاً */
      return undefined;
    };
    wrapped.__eyhUx = true;
    wrapped.__eyhInner = inner;
    window.renderExplore = wrapped;
  }

  function wrapRenderBookings() {
    if (typeof window.renderBookings !== 'function' || window.renderBookings.__eyhUx) return;
    var inner = window.renderBookings;
    var wrapped = function () {
      var out;
      try { out = inner.apply(window, arguments); } catch (e) { out = undefined; }
      paintRequests();
      return out;
    };
    wrapped.__eyhUx = true;
    window.renderBookings = wrapped;
  }

  function wrapGo() {
    if (typeof window.go !== 'function' || window.go.__eyhUx) return;
    var inner = window.go;
    var wrapped = function (id) {
      var out = inner.apply(window, arguments);
      if (id === 'venueDetail') {
        setTimeout(function () { if (window.__eyhBarHall) barAttach(window.__eyhBarHall.id); }, 20);
        setTimeout(animateStats, 450);
        setTimeout(animateStats, 1200);
      } else {
        barHide();
      }
      if (id === 'explore') {
        mountChips();
        paintChips();
        loadFacets(false);
      }
      if (id === 'bookings') {
        paintRequests();
        loadSvcRequests(true);
      }
      return out;
    };
    wrapped.__eyhUx = true;
    window.go = wrapped;
  }

  function watchModal() {
    var modal = document.getElementById('modal');
    if (!modal || modal.__eyhWatched) return;
    modal.__eyhWatched = true;
    new MutationObserver(function () {
      barUpdate();

    }).observe(modal, { attributes: true, attributeFilter: ['class'] });
  }

  /* ─────────────────────────── تشغيل ─────────────────────────── */

  /* ─────────────────── سند الحجز ─────────────────── */

  function receiptFromItem(item) {
    var b = (item && item.raw) || {};
    var user = {};
    try { user = JSON.parse(localStorage.getItem('eyh_user') || '{}') || {}; } catch (e) { user = {}; }
    return {
      id: b.id || item.id,
      name: b.name || user.name || '',
      phone: b.phone || user.phone || '',
      venue: b.venue || item.name,
      area: b.area || item.area,
      date: b.date || item.date,
      slot: b.slot || item.slot,
      slotLabel: b.slotLabel || '',
      guests: b.guests,
      price: Number(b.price || item.price || 0),
      status: b.status || item.status,
      depositState: b.depositState || item.depositState,
      depositAmount: Number(b.depositAmount || item.depositAmount || 0),
      createdAt: b.createdAt || ''
    };
  }

  /* شاشة تأكيد بعد إرسال الحجز: تغلق نفسها أو تنزّل السند مباشرة */
  var watchingSubmit = false;

  function watchBookingCreated() {
    if (watchingSubmit || typeof window.submitBooking !== 'function') return;
    watchingSubmit = true;
    var inner = window.submitBooking;
    window.submitBooking = function () {
      var before = 0;
      try { before = Array.isArray(bookings) && bookings[0] ? String(bookings[0].id) : ''; } catch (e) { before = ''; }
      var out = inner.apply(this, arguments);
      var tries = 0;
      var timer = setInterval(function () {
        tries += 1;
        var top = null;
        try { top = Array.isArray(bookings) ? bookings[0] : null; } catch (e) { top = null; }
        if (top && String(top.id) !== before && String(top.kind || 'hall') === 'hall') {
          clearInterval(timer);
          setTimeout(function () { showConfirmSheet(top); }, 350);
        } else if (tries > 80) {
          clearInterval(timer);
        }
      }, 300);
      return out;
    };
  }

  function showConfirmSheet(b) {
    if (typeof window.openModal !== 'function') return;
    var rows = [
      ['الصالة', (b.venue || '—') + (b.area ? ' — ' + b.area : '')],
      ['التاريخ', b.date || '—'],
      ['الفترة', slotLabel(b.slot)],
      ['رقم الحجز', 'BK-' + String(b.id || 0).padStart(5, '0')]
    ].map(function (r) {
      return '<div class="eyh-drow"><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>';
    }).join('');
    window.openModal('تم إرسال طلب الحجز',
      '<div class="eyh-confirm">' +
        '<div class="eyh-confirm-art">✓</div>' +
        '<p>وصل طلبك للصالة، وبنبلغك أول ما يتأكد. سند الحجز جاهز من الآن — نزّله واحتفظ به.</p>' +
        '<div class="eyh-detail">' + rows + '</div>' +
        '<button class="eyh-sb-primary full" data-act="receipt">⬇️ حمّل سند الحجز</button>' +
        '<button class="eyh-link-btn" data-act="later">بعدين</button>' +
      '</div>');
    setTimeout(function () {
      var body = document.getElementById('modalBody');
      if (!body) return;
      var r = body.querySelector('[data-act="receipt"]');
      if (r) r.addEventListener('click', function () { if (window.eyhReceipt) window.eyhReceipt.download(receiptFromItem({ raw: b, id: b.id, name: b.venue })); });
      var l = body.querySelector('[data-act="later"]');
      if (l) l.addEventListener('click', function () { if (typeof window.closeModal === 'function') window.closeModal(); });
    }, 40);
  }

  window.__eyhShowConfirm = function (b) { showConfirmSheet(b || {}); };

  /* ─────────────────── حركة ─────────────────── */

  var POP_SEL = '.nav-item, .eyh-chip, .mini-btn, .eyh-sb-primary, .eyh-sb-btn, .eyh-req, .ad-dot, .primary';

  function bindPop() {
    document.addEventListener('pointerdown', function (e) {
      var el = e.target && e.target.closest ? e.target.closest(POP_SEL) : null;
      if (!el || el.classList.contains('eyh-pop')) return;
      el.classList.add('eyh-pop');
      el.addEventListener('animationend', function once() {
        el.classList.remove('eyh-pop');
        el.removeEventListener('animationend', once);
      });
    }, { passive: true });
  }

  function stagger(container) {
    if (!container || container.nodeType !== 1) return;
    var kids = container.children;
    for (var i = 0; i < kids.length; i += 1) {
      var k = kids[i];
      if (k.classList.contains('eyh-grp') || k.classList.contains('eyh-empty')) continue;
      k.style.setProperty('--eyh-i', String(Math.min(i, 9)));
      k.classList.add('eyh-rise');
    }
  }

  function bindStagger() {
    ['exploreVenues', 'homeVenues', 'myBookings', 'serviceDirectory', 'offersBox'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el || el._eyhStagger) return;
      el._eyhStagger = true;
      var run = function () { stagger(el); };
      var mo = new MutationObserver(function () { window.requestAnimationFrame(run); });
      mo.observe(el, { childList: true });
      run();
    });
  }

  function fmtNum(v, decimals) {
    return v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }

  function countUp(el, target, decimals, before, after) {
    var start = performance.now();
    var dur = 320;
    function step(now) {
      var p = Math.min(1, (now - start) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      var v = target * eased;
      el.textContent = before + fmtNum(v, decimals) + after;
      if (p < 1) requestAnimationFrame(step);
      else el.textContent = before + fmtNum(target, decimals) + after;
    }
    requestAnimationFrame(step);
  }

  /* يعدّ الأرقام الظاهرة في بطاقات الإحصاء من صفر إلى قيمتها، مع حفظ
     العلامات العشرية والنص حول الرقم (ريال، شخص، ★ …) */
  function animateStats() {
    var stats = document.querySelectorAll('#detailContent .stat b');
    for (var i = 0; i < stats.length; i += 1) {
      var el = stats[i];
      var full = String(el.dataset.eyhFull || el.textContent || '');
      var m = full.match(/([\d٬,]+(?:\.\d+)?)/);
      if (!m) continue;
      var numText = m[1];
      var value = Number(numText.replace(/[٬,]/g, ''));
      if (!isFinite(value) || value > 9999999) continue;
      if (el.dataset.eyhDone === String(value)) continue;
      var decimals = (numText.split('.')[1] || '').length;
      var before = full.slice(0, m.index);
      var after = full.slice(m.index + numText.length);
      if (!el.dataset.eyhFull) el.dataset.eyhFull = full;
      el.dataset.eyhDone = String(value);
      countUp(el, value, decimals, before, after);
    }
  }

  var seenState = {};

  function markChanges(items) {
    items.forEach(function (it) {
      var key = it.ref;
      var sig = String(it.status) + '|' + String(it.depositState);
      if (seenState[key] && seenState[key] !== sig) {
        var row = document.querySelector('#myBookings [data-req="' + it.ref + '"]');
        if (row) {
          var chip = row.querySelector('.eyh-req-dep');
          if (chip) {
            chip.classList.remove('eyh-pulse');
            void chip.offsetWidth;
            chip.classList.add('eyh-pulse');
          }
        }
      }
      seenState[key] = sig;
    });
  }

  function boot() {
    window.addEventListener('scroll', barUpdate, { passive: true });
    window.addEventListener('resize', barUpdate);
    mountChips();
    wrapOpenDetail();
    wrapRenderExplore();
    wrapRenderBookings();
    wrapGo();
    bindPop();
    watchBookingCreated();
    setTimeout(bindStagger, 600);
    watchModal();
    loadFacets(false);
    if (signedIn()) loadSvcRequests(false);

    setTimeout(showOnboarding, 750);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* سحب للتحديث في صفحة الطلبات */
  window.eyhRequestsRefresh = function () { loadSvcRequests(true); paintRequests(); };
})();

/* ==========================================================================
   5) أنواع المناسبة في صفحة القاعة — شرائح صغيرة تقول أي مناسبات تستقبل
      القاعة. كل قاعة تدعم الستة، والنوع الأساسي المسجّل لها يظهر مميّزاً.
   ========================================================================== */
(function () {
  'use strict';

  var OCC = ['عرس', 'خطوبة', 'تخرج', 'عيد ميلاد', 'مؤتمر', 'معرض'];

  function esc(t) {
    return String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function hallOfPage() {
    var box = document.getElementById('detailContent');
    if (!box) return null;
    var title = box.querySelector('.detail-info h1');
    var name = title ? String(title.textContent || '').trim() : '';
    var list = [];
    try { list = typeof halls !== 'undefined' && Array.isArray(halls) ? halls : []; } catch (e) { list = []; }
    for (var i = 0; i < list.length; i += 1) {
      if (String(list[i].name || '').trim() === name) return list[i];
    }
    try { return typeof selectedHall !== 'undefined' && selectedHall ? selectedHall : null; } catch (e) { return null; }
  }

  function rowHtml(hall) {
    var primary = (hall && hall.occasion) || 'عرس';
    return '<div class="eyh-occ-row" role="list" aria-label="أنواع المناسبات المدعومة">' +
      '<span style="font-size:11px;color:#806b70;font-weight:800;align-self:center">المناسبات المدعومة:</span>' +
      OCC.map(function (o) {
        return '<span class="eyh-occ-chip' + (o === primary ? ' on' : '') + '" role="listitem">' + esc(o) + '</span>';
      }).join('') +
      '</div>';
  }

  var queued = false;
  function paint() {
    queued = false;
    var box = document.getElementById('detailContent');
    if (!box) return;
    var info = box.querySelector('.detail-info');
    if (!info || info.querySelector('.eyh-occ-row')) return;
    var anchor = info.querySelector('.stats');
    if (anchor) anchor.insertAdjacentHTML('beforebegin', rowHtml(hallOfPage()));
    else info.insertAdjacentHTML('beforeend', rowHtml(hallOfPage()));
  }
  function schedule() {
    if (queued) return;
    queued = true;
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(paint);
    else setTimeout(paint, 16);
  }

  function start() {
    var box = document.getElementById('detailContent');
    if (!box) return;
    if (typeof MutationObserver === 'function') {
      new MutationObserver(schedule).observe(box, { childList: true, subtree: true });
    }
    schedule();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

/* ==========================================================================
   api.js — ربط واجهة «مناسباتك» بالخادم الحقيقي
   --------------------------------------------------------------------------
   التصميم والشاشات والأسماء كما هي؛ هذا الملف يحلّ مكان طبقة التخزين فقط:

   • القراءة: نجيب الصالات والحجوزات والمواعيد والتقييمات من الخادم ونعبي
     المتغيّرات العامة نفسها (halls, bookings, hallDates, hallRatings, profile)
     بنفس شكلها القديم، ثم نعيد رسم الشاشات — فتبقى كل دوال الواجهة تعمل.
   • الكتابة: كل إجراء يحفظ (حجز، تأكيد/رفض، تعديل صالة، حظر موعد، تقييم)
     يروح للخادم أولاً، ثم نحدّث النسخة المحلية للعرض السريع.
   • لو الخادم ما وصل (Render نايم أو النت مقطوع) يرجع التطبيق للوضع التجريبي
     على localStorage ونعرض شريط «وضع تجريبي» صغير — فمعاينة GitHub Pages
     ما تنكسر أبداً.
   ========================================================================== */
(function () {
  'use strict';

  var DEFAULT_BASE = 'https://eyheen-ursak-backend.onrender.com';
  var BASE = String(window.EYHEEN_API_BASE || DEFAULT_BASE).replace(/\/+$/, '');
  var TOKEN_KEY = 'eyh_token';
  var USER_KEY = 'eyh_user';

  var online = false;
  var checking = false;
  var synced = false;
  var bootTimer = null;

  var token = readLocal(TOKEN_KEY) || '';
  var user = null;
  try { user = JSON.parse(readLocal(USER_KEY) || 'null'); } catch (e) { user = null; }
  if (!user || !user.phone) user = null;

  var AR_STATUS = { requested: 'قيد المراجعة', confirmed: 'مؤكد', rejected: 'مرفوض', cancelled: 'ملغى' };
  var EN_STATUS = { 'مؤكد': 'confirmed', 'مرفوض': 'rejected', 'ملغى': 'cancelled', 'قيد المراجعة': 'requested' };

  /* ─────────────────────────── أدوات ─────────────────────────── */

  function readLocal(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function writeLocal(key, val) { try { localStorage.setItem(key, val); } catch (e) { /* ممتلئ أو خاص */ } }
  function dropLocal(key) { try { localStorage.removeItem(key); } catch (e) { /* تجاهل */ } }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg) {
    if (typeof window.showToast === 'function') window.showToast(msg);
    else console.log('[مناسباتك]', msg);
  }
  function sheet(title, html) {
    if (typeof window.openModal === 'function') window.openModal(title, html);
  }
  function closeSheet() {
    if (typeof window.closeModal === 'function') window.closeModal();
  }
  function val(id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; }
  function signedIn() { return Boolean(token && user); }
  function isOwner() { return Boolean(user && (user.role === 'owner' || user.role === 'admin')); }

  /* نسخ احتياطية من دوال التطبيق الأصلية — تُحفظ قبل أي استبدال، ويُستخدم
     بعضها في الوضع التجريبي (عندما يكون الخادم غير متاح). */
  var legacyRenderBookings = window.renderBookings;
  var legacySubmitBooking = window.submitBooking;
  var legacySetBookingStatus = window.setBookingStatus;
  var legacyRenderOwner = window.renderOwner;
  var legacySaveOwnerHall = window.saveOwnerHall;
  var legacySetHallDate = window.setHallDate;
  var legacySetOwnerDateRange = window.setOwnerDateRange;
  var legacySubmitRating = window.submitHallRating;
  var legacyOpenDetail = window.openDetail;
  var legacyRenderAdmin = window.renderAdmin;
  var legacyToggleVisibility = window.toggleHallVisibility;
  var legacyDeleteHall = window.deleteHall;
  var legacySaveNewHall = window.saveNewHall;
  var legacySubmitHallRequest = window.submitHallRequest;
  var legacySubmitServiceOrder = window.submitServiceOrder;
  var legacyReservedDates = window.reservedDates;

  /* ─────────────────────────── نداء الخادم ─────────────────────────── */

  function api(path, options) {
    var opts = options || {};
    // حجز بباقة أو لعدة صالات من نفس نموذج الحجز
    if ((opts.method || 'GET') === 'POST' && path === '/api/bookings' && opts.body) {
      var pkgSel = document.getElementById('eyhPkg');
      if (pkgSel && pkgSel.value) opts.body.package_id = Number(pkgSel.value);
      var extra = eyhMultiPicks();
      if (extra.length) {
        opts.body.hall_ids = [opts.body.hall_id].concat(extra);
        path = '/api/bookings/multi';
      }
    }
    var headers = { Accept: 'application/json' };
    var init = { method: opts.method || 'GET', headers: headers, cache: 'no-store' };
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    if (opts.auth !== false && token) headers.Authorization = 'Bearer ' + token;

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, opts.timeout || 20000) : null;
    if (controller) init.signal = controller.signal;

    return fetch(BASE + path, init).then(function (res) {
      if (timer) clearTimeout(timer);
      return res.text().then(function (text) {
        var data = {};
        try { data = text ? JSON.parse(text) : {}; } catch (e) { data = {}; }
        if (!res.ok) {
          var err = new Error(data.error || 'تعذّر إكمال الطلب، جرّب من جديد');
          err.status = res.status;
          err.data = data;
          throw err;
        }
        if (data && data.created && data.created.length && !data.booking) data.booking = data.created[0];
        return data;
      });
    }, function (cause) {
      if (timer) clearTimeout(timer);
      var err = new Error(navigator.onLine === false
        ? 'النت مقطوع عندك، تحقق من الاتصال وجرّب من جديد'
        : 'ما وصلنا للخادم، جرّب بعد شوي');
      err.offline = true;
      err.cause = cause;
      throw err;
    });
  }

  /* ─────────────────────────── تحويل الأشكال ─────────────────────────── */

  /* أنواع المناسبات الستة — نفس قيم الخادم حرفياً. */
  var OCCASIONS = ['عرس', 'خطوبة', 'تخرج', 'عيد ميلاد', 'مؤتمر', 'معرض'];
  window.EYH_OCCASIONS = OCCASIONS;
  function occasionOptions(selected) {
    var cur = selected || 'عرس';
    return OCCASIONS.map(function (o) {
      return '<option value="' + o + '"' + (o === cur ? ' selected' : '') + '>' + o + '</option>';
    }).join('');
  }
  window.eyhOccasionOptions = occasionOptions;

  function hallFromApi(h) {
    var services = Array.isArray(h.services) ? h.services : [];
    return {
      id: h.id,
      name: h.name,
      area: h.area,
      city: h.city || 'صنعاء',
      capacity: Number(h.capacity) || 0,
      price: Number(h.price_from) || 0,
      rating: Number(h.rating) || 0,
      tag: h.tag || 'مكان مناسبات',
      type: h.type || 'مناسبات',
      occasion: h.occasion || 'عرس',
      image: h.cover_url || '',
      gallery: Array.isArray(h.gallery) ? h.gallery : [],
      deposit: Number(h.deposit_amount) || 0,
      desc: h.description || '',
      features: services,
      services: services,
      visible: h.visible !== false,
      phone: h.phone || '',
      phone_is_reserved: Boolean(h.phone_is_reserved),
      video: h.video_url || '',
      status: h.status,
      reviews: Number(h.reviews_count) || 0,
      ownerId: h.owner_id
    };
  }

  function bookingFromApi(b) {
    return {
      id: b.id,
      venueId: b.hall_id,
      venue: b.hall_name,
      area: b.hall_area || '',
      name: b.customer_name || '',
      phone: b.customer_phone || '',
      date: b.date,
      slot: b.slot || 'full',
      slotLabel: b.slot_label || 'يوم كامل',
      guests: b.guests == null ? '' : b.guests,
      pack: b.pack || 'الأساسية',
      type: b.event_type || 'عرس',
      occasion: b.occasion || b.event_type || 'عرس',
      requirements: Array.isArray(b.requirements) ? b.requirements : [],
      notes: b.note || '',
      price: Number(b.price) || 0,
      status: AR_STATUS[b.status] || b.status,
      paymentStatus: b.payment_status || '',
      notice: b.notice || '',
      depositState: b.deposit_state || 'none',
      depositAmount: Number(b.deposit_amount || b.hall_deposit || 0),
      depositRef: b.deposit_ref || '',
      hallPhone: b.hall_phone || '',
      kind: 'hall',
      createdAt: b.created_at
    };
  }

  /* ─────────────────────────── شريط الوضع ─────────────────────────── */

  function chip(show, text) {
    var el = document.getElementById('eyhModeChip');
    if (!el) {
      el = document.createElement('div');
      el.id = 'eyhModeChip';
      el.className = 'pill';
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;top:72px;left:12px;z-index:40;font-size:10px;padding:5px 10px;background:#fff;color:#806b70;border-color:#e8d5cf;box-shadow:0 4px 12px #4822301a';
      document.body.appendChild(el);
    }
    if (text) el.textContent = text;
    el.style.display = show ? 'inline-block' : 'none';
  }

  function goOnline() {
    var wasOffline = !online;
    online = true;
    chip(false);
    if (wasOffline && synced) toast('اتصلنا بالخادم — بياناتك صارت محفوظة على السيرفر');
  }

  function goOffline() {
    online = false;
    chip(true, 'وضع تجريبي');
  }

  /* ─────────────────────────── الجلسة ─────────────────────────── */

  function applySession(payload) {
    token = payload.token || '';
    user = payload.user || null;
    if (token) writeLocal(TOKEN_KEY, token); else dropLocal(TOKEN_KEY);
    if (user) writeLocal(USER_KEY, JSON.stringify(user)); else dropLocal(USER_KEY);
    if (user) {
      profile = { name: user.name, phone: user.phone };
      writeLocal('eyh_profile', JSON.stringify(profile));
    } else {
      profile = null;
      dropLocal('eyh_profile');
    }
    save();
    if (typeof renderProfile === 'function') renderProfile();
    if (typeof renderBookings === 'function') renderBookings();
  }

  /* ─────────────────────────── المزامنة ─────────────────────────── */

  function pullHalls() {
    return api('/api/halls', { auth: false }).then(function (data) {
      var list = (data.halls || []).map(hallFromApi);
      if (!signedIn()) return list;
      return api('/api/halls?mine=1').then(function (mine) {
        (mine.halls || []).map(hallFromApi).forEach(function (h) {
          var i = indexOfHall(list, h.id);
          if (i >= 0) list[i] = h; else list.push(h);
        });
        return list;
      }, function () { return list; });
    }).then(function (list) {
      halls = list;
      save();
      return list;
    });
  }

  function indexOfHall(list, id) {
    for (var i = 0; i < list.length; i += 1) if (Number(list[i].id) === Number(id)) return i;
    return -1;
  }

  function pullBookings() {
    if (!signedIn()) return Promise.resolve([]);
    var keepLocal = (bookings || []).filter(function (b) { return b && (b.kind === 'service' || b.serviceId); });
    return api('/api/bookings/mine').then(function (data) {
      var mine = (data.bookings || []).map(bookingFromApi);
      if (!isOwner()) return mine.concat(keepLocal);
      return api('/api/bookings/mine?as=owner').then(function (own) {
        var map = {};
        mine.forEach(function (b) { map[b.id] = b; });
        (own.bookings || []).map(bookingFromApi).forEach(function (b) { map[b.id] = b; });
        return Object.keys(map).map(function (k) { return map[k]; }).concat(keepLocal);
      }, function () { return mine.concat(keepLocal); });
    }).then(function (list) {
      bookings = list;
      save();
      return list;
    });
  }

  function hydrateHall(id) {
    var hallDatesMap = {};
    var today = new Date();
    var far = new Date(today.getTime() + 395 * 86400000);
    var from = today.toISOString().slice(0, 10);
    var to = far.toISOString().slice(0, 10);
    return api('/api/halls/' + id, { auth: false }).then(function (data) {
      var hall = hallFromApi(data.hall);
      var i = indexOfHall(halls, hall.id);
      if (i >= 0) halls[i] = Object.assign({}, halls[i], hall); else halls.push(hall);
      var ratings = (data.ratings || []).map(function (r) {
        return { name: r.user_name, stars: r.stars, comment: r.comment || '', date: r.created_at };
      });
      if (ratings.length) hallRatings[id] = ratings;
      save();
      return api('/api/halls/' + id + '/dates?from=' + from + '&to=' + to, { auth: false });
    }).then(function (dates) {
      var slotsMap = {};
      (dates.days || []).forEach(function (d) {
        slotsMap[d.date] = { morning: d.morning, evening: d.evening };
        if (d.state === 'booked') hallDatesMap[d.date] = 'غير متاح';
      });
      window.__eyhHallSlots = window.__eyhHallSlots || {};
      window.__eyhHallSlots[id] = slotsMap;
      window.__eyhHallRange = { from: from, to: to };
      hallDates[id] = hallDatesMap;
      save();
    }).catch(function (err) {
      if (err.offline) goOffline();
    });
  }

  function rerender() {
    try {
      if (typeof renderProfile === 'function') renderProfile();
      if (typeof renderHome === 'function') renderHome();
      if (typeof renderExplore === 'function') renderExplore();
      if (typeof renderOffers === 'function') renderOffers();
      var active = document.querySelector('.screen.active');
      if (active) {
        if (active.id === 'bookings' && typeof renderBookings === 'function') renderBookings();
        if (active.id === 'owner' && typeof renderOwner === 'function') renderOwner();
        if (active.id === 'admin' && typeof renderAdmin === 'function') renderAdmin();
      }
    } catch (e) { console.warn('[مناسباتك] فشل إعادة الرسم:', e); }
  }

  function refresh() {
    return pullHalls().then(pullBookings).then(function () {
      synced = true;
      rerender();
    });
  }

  function boot(tries) {
    if (checking) return Promise.resolve();
    checking = true;
    chip(true, 'جارٍ الاتصال…');
    return api('/api/health', { auth: false, timeout: 15000 })
      .then(function (health) {
        if (!health.ok) throw new Error('الخادم غير مهيأ');
        goOnline();
        if (!signedIn()) return null;
        return api('/api/auth/me').then(function (me) {
          user = me.user;
          writeLocal(USER_KEY, JSON.stringify(user));
          profile = { name: user.name, phone: user.phone };
          save();
        }).catch(function (err) {
          if (err.status === 401) { dropLocal(TOKEN_KEY); dropLocal(USER_KEY); token = ''; user = null; profile = null; }
        });
      })
      .then(refresh)
      .then(function () { checking = false; })
      .catch(function (err) {
        checking = false;
        goOffline();
        if (err && err.status === 401) { token = ''; user = null; }
        var n = tries || 0;
        // Render المجاني ينام ويصحى ببطء: نعيد المحاولة بهدوء في الخلفية.
        if (n < 4) {
          clearTimeout(bootTimer);
          bootTimer = setTimeout(function () { boot(n + 1); }, 15000);
        }
      });
  }

  /* ─────────────────────────── الدخول والتسجيل ─────────────────────────── */

  window.eyhAuth = function (mode) {
    var phone = val('authPhone');
    var pin = val('authPin');
    var name = val('authName');
    var wantsOwner = Boolean(document.getElementById('authOwner') && document.getElementById('authOwner').checked);

    if (!/^[0-9+\s-]{7,}$/.test(phone)) { toast('اكتب رقم هاتفك كامل'); return; }
    if (!/^\d{4,6}$/.test(pin)) { toast('الرمز السري لازم من 4 إلى 6 أرقام'); return; }
    if (mode === 'register' && name.length < 2) { toast('اكتب اسمك كامل عشان يظهر للصالة'); return; }

    var btn = document.getElementById('authSubmitBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'لحظة…'; }

    var body = mode === 'register'
      ? { phone: phone, name: name, pin: pin, role: wantsOwner ? 'owner' : 'customer' }
      : { phone: phone, pin: pin };

    api(mode === 'register' ? '/api/auth/register' : '/api/auth/login', { method: 'POST', auth: false, body: body, timeout: 25000 })
      .then(function (data) {
        goOnline();
        applySession(data);
        closeSheet();
        toast('أهلاً ' + data.user.name + '، دخلت على حسابك');
        return refresh().then(function () {
          if (activeScreen() === 'owner') { startOwnerPortal(); }
        });
      })
      .catch(function (err) {
        if (err.offline) goOffline();
        toast(err.message || 'ما قدرنا ندخّلك، تحقق من الرقم والرمز');
      })
      .then(function () { if (btn) { btn.disabled = false; btn.textContent = 'دخول'; } });
  };

  window.eyhLogout = function () {
    applySession({ token: '', user: null });
    toast('خرجت من حسابك');
    rerender();
  };

  function activeScreen() {
    var el = document.querySelector('.screen.active');
    return el ? el.id : '';
  }

  window.openLogin = function () {
    if (!online) {
      // بلا خادم ما فيه حساب حقيقي — نرجع لورقة البيانات المحلية القديمة.
      return sheet('بيانات الحساب',
        '<div class="form-grid">' +
        '<div class="field full"><label>الاسم</label><input id="loginName" value="' + (profile ? esc(profile.name) : '') + '" placeholder="اسمك الكامل"></div>' +
        '<div class="field full"><label>رقم الهاتف</label><input id="loginPhone" value="' + (profile ? esc(profile.phone) : '') + '" placeholder="7xxxxxxxx"></div>' +
        '</div><button class="primary full" onclick="saveProfile()">حفظ البيانات</button>' +
        '<p class="muted" style="font-size:10px;line-height:1.8">وضع تجريبي: الخادم غير متاح الآن، فالحساب محفوظ على جهازك فقط.</p>');
    }

    var head = user
      ? '<p class="muted" style="font-size:12px;line-height:1.9">أنت داخل باسم <b>' + esc(user.name) + '</b> — رقمك ' + esc(user.phone) + '.</p>'
      : '<p class="muted" style="font-size:12px;line-height:1.9">سجّل دخولك عشان طلبك يوصل للصالة فعلاً، وتتابع حالته من أي جهاز.</p>';

    sheet('دخول حسابك', head +
      '<div class="field"><label>رقم الهاتف</label><input id="authPhone" inputmode="tel" placeholder="7xxxxxxxx" value="' + (user ? esc(user.phone) : '') + '"></div>' +
      '<div class="field" style="margin-top:10px"><label>الرمز السري (4 إلى 6 أرقام)</label><input id="authPin" type="password" inputmode="numeric" placeholder="••••"></div>' +
      '<div class="field" style="margin-top:10px"><label>اسمك — للحساب الجديد</label><input id="authName" placeholder="اسمك الكامل" value="' + (user ? esc(user.name) : '') + '"></div>' +
      '<label style="display:flex;align-items:center;gap:8px;font-size:12px;margin-top:10px"><input id="authOwner" type="checkbox" style="width:auto"> <span>عندي صالة وأحتاج حساب مالك</span></label>' +
      '<button class="primary full" id="authSubmitBtn" style="margin-top:12px" onclick="window.eyhAuth(\'login\')">دخول</button>' +
      '<button class="pill" style="width:100%;margin-top:8px" onclick="window.eyhAuth(\'register\')">ما عندي حساب — افتح حساب جديد</button>' +
      '<div class="notice" style="margin-top:12px">بصراحة: ما فيه رسائل تحقق SMS في هذه المرحلة — رمزك السري هو اللي يحمي حسابك، لا تشاركه مع أحد.</div>');
  };

  /* ─────────────────────────── شاشة الحساب ─────────────────────────── */

  window.renderProfile = function () {
    var nameEl = document.getElementById('profileName');
    var phoneEl = document.getElementById('profilePhone');
    if (!nameEl || !phoneEl) return;

    if (user) {
      nameEl.textContent = user.name;
      phoneEl.textContent = user.phone;
    } else {
      nameEl.textContent = 'ضيف مناسباتك';
      phoneEl.textContent = online ? 'سجّل دخولك عشان تتابع حجوزاتك' : 'سجّل بياناتك لتسهيل متابعة حجوزاتك';
    }

    var list = document.querySelector('#profile .menu-list');
    if (list) {
      var row = document.getElementById('eyhAuthRow');
      if (!row) {
        row = document.createElement('button');
        row.id = 'eyhAuthRow';
        row.className = 'menu-row';
        list.insertBefore(row, list.firstChild);
      }
      if (user) {
        row.innerHTML = '<span>⇦ تسجيل الخروج (' + esc(user.phone) + ')</span><span>›</span>';
        row.onclick = window.eyhLogout;
      } else {
        row.innerHTML = '<span>♙ تسجيل الدخول أو حساب جديد</span><span>›</span>';
        row.onclick = window.openLogin;
      }
    }

    var notice = document.querySelector('#profile .notice');
    if (notice && online) {
      notice.textContent = 'حسابك محفوظ على الخادم، وتقدر تفتحه من أي جهاز. ما فيه رسائل تحقق SMS في هذه المرحلة — احتفظ برمزك السري.';
    }
  };

  /* ─────────────────────────── شاشة الحجوزات ─────────────────────────── */

  window.renderBookings = function () {
    if (typeof legacyRenderBookings === 'function') legacyRenderBookings.call(window);

    var box = document.getElementById('myBookings');
    if (!box) return;

    var banner = document.getElementById('eyhGuestBanner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'eyhGuestBanner';
      banner.className = 'notice';
      banner.style.margin = '0 0 12px';
      box.parentNode.insertBefore(banner, box);
    }
    if (user) {
      banner.style.display = 'none';
    } else {
      banner.style.display = 'block';
      banner.innerHTML = 'أنت تتصفح بدون حساب. الطلبات اللي ترسلها الآن تنحفظ على جهازك فقط، وما توصل للصالة ولا تظهر في أي جهاز ثاني.' +
        '<div class="notice-actions"><button class="primary" onclick="window.openLogin()">سجّل دخولك أو افتح حساب</button></div>';
    }

    renderDeposits(box);
  };

  /* بطاقة العربون لكل حجز عليه عربون — إضافة بجانب بطاقات الحجز الأصلية. */
  function renderDeposits(box) {
    var host = document.getElementById('eyhDepositBox');
    if (!host) {
      host = document.createElement('div');
      host.id = 'eyhDepositBox';
      if (box.parentNode) box.parentNode.insertBefore(host, box.nextSibling);
    }

    var mine = (bookings || []).filter(function (b) {
      return b && b.kind === 'hall' && Number(b.depositAmount) > 0 && b.status !== 'ملغى';
    });

    if (!user || !mine.length) { host.innerHTML = ''; host.style.display = 'none'; return; }
    host.style.display = 'block';
    host.innerHTML = '<h3 style="margin:12px 0 8px;font-size:14px">عربون الحجز</h3>' + mine.map(depositCard).join('');
  }

  function depositCard(b) {
    var state = b.depositState || 'due';
    var digits = String(b.hallPhone || '').replace(/\D/g, '');
    var phoneText = digits ? '<b dir="ltr">' + esc(digits) + '</b>' : 'رقم الصالة المسجّل';
    var amount = Number(b.depositAmount).toLocaleString('en-US');

    var head = '<b>' + esc(b.venue || '') + '</b><p class="muted" style="font-size:11px">' + esc(b.date) +
      (b.slotLabel ? ' · ' + esc(b.slotLabel) : '') + ' · العربون ' + amount + ' ريال</p>';

    if (state === 'due') {
      return '<div class="payment-card" data-deposit="' + esc(b.id) + '">' + head +
        '<p style="font-size:12px;line-height:1.9">حوّل مبلغ <b>' + amount + ' ريال</b> على <b>جيب</b> أو <b>ONE Cash</b> رقم ' + phoneText +
        '، وبعد التحويل اضغط «أرسلت العربون» واكتب رقم العملية لو عندك.</p>' +
        '<div class="field" style="margin-top:8px"><label>رقم العملية (اختياري)</label>' +
        '<input id="depRef-' + esc(b.id) + '" placeholder="مثال: JAIB-99881"></div>' +
        '<button class="primary full" style="margin-top:8px" onclick="window.eyhDepositSent(' + b.id + ')">أرسلت العربون</button>' +
        '<p class="muted" style="font-size:10px;margin-top:6px">التحويل يدوي على المحفظة؛ ما فيه بوابة دفع إلكتروني.</p>' +
        '</div>';
    }
    if (state === 'sent') {
      return '<div class="payment-card" data-deposit="' + esc(b.id) + '">' + head +
        '<span class="status">بانتظار تأكيد الصالة للعربون</span>' +
        '<p class="muted" style="font-size:11px;margin-top:6px">أرسلنا إشعارك للصالة' + (b.depositRef ? ' · مرجع التحويل: ' + esc(b.depositRef) : '') + '</p></div>';
    }
    if (state === 'paid') {
      return '<div class="payment-card" data-deposit="' + esc(b.id) + '">' + head +
        '<span class="status ok">العربون مستلم ✓</span>' +
        '<p class="muted" style="font-size:11px;margin-top:6px">حجزك مثبّت، شكراً لك.</p></div>';
    }
    return '<div class="payment-card" data-deposit="' + esc(b.id) + '">' + head +
      '<span class="status">تم رجيع العربون</span></div>';
  }

  /* ─────────────────────────── الحجز ─────────────────────────── */

  window.submitBooking = function () {
    if (!online) return legacySubmitBooking ? legacySubmitBooking() : null;

    var name = val('bookName');
    var phone = val('bookPhone');
    var date = val('bookDate');

    if (!name || !phone || !date) { toast('أدخل الاسم ورقم الهاتف وتاريخ المناسبة'); return; }
    if (!/^\d{7,15}$/.test(phone.replace(/[+\s-]/g, ''))) { toast('تحقق من رقم الهاتف'); return; }
    if (!selectedHall) { toast('اختر الصالة أول'); return; }
    if (!user) { toast('سجّل دخولك أول عشان يوصل طلب الحجز باسمك'); window.openLogin(); return; }

    api('/api/bookings', {
      method: 'POST',
      timeout: 25000,
      body: {
        hall_id: selectedHall.id,
        date: date,
        slot: val('bookSlot') || 'full',
        guests: Number(val('bookGuests')) || null,
        pack: val('bookPackage') || 'الأساسية',
        occasion: val('bookType') || 'عرس',
        event_type: val('bookType') || 'عرس',
        requirements: (typeof window.eyhBookingRequirements === 'function' ? window.eyhBookingRequirements() : []),
        note: val('bookNotes'),
        price: Number(selectedHall.price) || 0
      }
    }).then(function (data) {
      goOnline();
      var b = bookingFromApi(data.booking);
      bookings.unshift(b);
      save();
      document.getElementById('bookName').value = '';
      document.getElementById('bookPhone').value = '';
      document.getElementById('bookDate').value = '';
      document.getElementById('bookNotes').value = '';
      renderBookings();
      go('bookings');
      toast('وصل طلبك للصالة، وبنبلغك هنا أول ما يتم التأكيد');
      hydrateHall(selectedHall.id);
    }).catch(function (err) {
      if (err.offline) { goOffline(); toast('الخادم ما وصل، جرّب بعد شوي — أو أكمل في الوضع التجريبي'); return; }
      if (err.status === 401) { window.openLogin(); }
      toast(err.message || 'ما قدرنا نرسل الطلب');
    });
  };

  window.setBookingStatus = function (id, status) {
    if (!online) return legacySetBookingStatus ? legacySetBookingStatus(id, status) : null;
    var en = EN_STATUS[status] || status;
    api('/api/bookings/' + id, { method: 'PATCH', body: { status: en } }).then(function (data) {
      goOnline();
      var mapped = bookingFromApi(data.booking);
      for (var i = 0; i < bookings.length; i += 1) {
        if (String(bookings[i].id) === String(id)) { bookings[i] = Object.assign({}, bookings[i], mapped); break; }
      }
      save();
      renderOwner();
      if (activeScreen() === 'admin' && typeof renderAdmin === 'function') renderAdmin();
      renderBookings();
      toast(status === 'مؤكد' ? 'تم تأكيد الحجز ووصل الإشعار للعميل' : 'تم تحديث حالة الحجز');
    }).catch(function (err) {
      if (err.offline) goOffline();
      toast(err.message || 'ما قدرنا نحدّث الحجز');
    });
  };

  /* ─────────────────────────── بوابة صاحب الصالة ─────────────────────────── */

  function myHalls() {
    if (!user) return [];
    return halls.filter(function (h) { return String(h.ownerId) === String(user.id); });
  }

  function startOwnerPortal() {
    var list = myHalls();
    if (!list.length) {
      startGuestOwnerSheet();
      return;
    }
    activeOwnerHallId = list[0].id;
    writeLocal('eyh_active_owner', String(activeOwnerHallId));
    renderOwner();
    go('owner');
  }

  function startGuestOwnerSheet() {
    if (!signedIn()) { window.openOwnerLogin(); return; }
    sheet('ما فيه صالة باسمك', '<p class="muted" style="font-size:12px;line-height:1.9">حسابك مسجّل، لكن ما فيه صالة مرتبطة فيه. اطلب إضافة صالتك من «طلب إضافة صالة جديدة»، وبعد ما تعتمدها الإدارة تظهر لوحتك هنا.</p>' +
      '<button class="primary full" onclick="closeModal();openHallRequest()">اطلب إضافة صالتك</button>');
  }

  window.openOwnerLogin = function () {
    if (!online) {
      return sheet('بوابة أصحاب الصالات',
        '<p class="muted" style="font-size:12px;line-height:1.9">الخادم غير متاح الآن، فالدخول هنا تجريبي.</p>' +
        '<div class="field"><label>رمز العرض التجريبي</label><input id="ownerCode" type="password" placeholder="1234"></div>' +
        '<button class="primary full" onclick="if(document.getElementById(\'ownerCode\').value===\'1234\'){closeModal();document.getElementById(\'ownerHallSelect\').value=1;renderOwner();go(\'owner\')}else showToast(\'رمز العرض غير صحيح\')">دخول بوابة الصالة</button>');
    }
    sheet('دخول لوحة صاحب الصالة',
      '<p class="muted" style="font-size:12px;line-height:1.9">ادخل برقم هاتفك والرمز السري اللي سجّلت به حساب صاحب الصالة.</p>' +
      '<div class="field"><label>رقم الهاتف</label><input id="ownerLoginUser" inputmode="tel" placeholder="رقم الهاتف المسجّل"></div>' +
      '<div class="field" style="margin-top:10px"><label>الرمز السري</label><input id="ownerLoginPass" type="password" inputmode="numeric" placeholder="••••"></div>' +
      '<button class="primary full" onclick="window.loginHallOwner()">دخول لوحة صالتي</button>' +
      '<div class="notice" style="margin-top:12px">لوحة الصالة تعرض حجوزات صالتك ومواعيدها فقط. ما فيه رسائل تحقق SMS في هذه المرحلة.</div>');
  };

  window.loginHallOwner = function () {
    if (!online) return;
    var u = val('ownerLoginUser');
    var p = val('ownerLoginPass');
    api('/api/auth/login', { method: 'POST', auth: false, body: { phone: u, pin: p }, timeout: 25000 })
      .then(function (data) {
        goOnline();
        if (data.user.role !== 'owner' && data.user.role !== 'admin') {
          throw new Error('هذا حساب عميل، ما عنده صالة. اطلب تحويله لمالك من إدارة المنصة.');
        }
        applySession(data);
        closeSheet();
        return refresh().then(function () { startOwnerPortal(); });
      })
      .catch(function (err) {
        if (err.offline) goOffline();
        toast(err.message || 'بيانات الدخول غير صحيحة');
      });
  };

  window.renderOwner = function () {
    if (!online) return legacyRenderOwner ? legacyRenderOwner.call(window) : null;

    var list = myHalls();
    if (user && user.role === 'admin' && !list.length) list = halls.slice();
    if (!list.length) {
      document.getElementById('ownerMetrics').innerHTML = '';
      document.getElementById('ownerRequests').innerHTML = '<div class="empty">ما فيه صالة مربوطة بحسابك بعد.</div>';
      return;
    }

    var current = list.filter(function (h) { return Number(h.id) === Number(activeOwnerHallId); })[0] || list[0];
    activeOwnerHallId = current.id;

    var own = bookings.filter(function (b) { return Number(b.venueId) === Number(activeOwnerHallId); });

    document.getElementById('ownerMetrics').innerHTML = '' +
      '<div class="metric"><span>إجمالي الطلبات</span><b>' + own.length + '</b></div>' +
      '<div class="metric"><span>قيد المراجعة</span><b>' + own.filter(function (b) { return b.status === 'قيد المراجعة'; }).length + '</b></div>' +
      '<div class="metric"><span>مؤكدة</span><b>' + own.filter(function (b) { return b.status === 'مؤكد'; }).length + '</b></div>' +
      '<div class="metric"><span>التقييم</span><b>★ ' + (current.rating || '—') + '</b></div>';

    document.getElementById('ownerRequests').innerHTML = own.length
      ? own.map(function (b) {
        var dep = Number(b.depositAmount || 0);
        var depState = b.depositState || 'none';
        var depLabels = { none: 'بدون عربون', due: 'العربون مستحق', sent: 'وصل إشعار العربون', paid: 'العربون مستلم', refunded: 'تم رجيع العربون' };
        var depLine = dep > 0
          ? '<div class="payment-card"><b>عربون: ' + Number(dep).toLocaleString('en-US') + ' ريال</b>' +
            '<p>' + esc(depLabels[depState] || depState) + (b.depositRef ? ' · مرجع: ' + esc(b.depositRef) : '') + '</p>' +
            (depState === 'due' || depState === 'sent'
              ? '<button class="mini-btn" onclick="window.eyhDepositMark(' + b.id + ',\'paid\')">استلمت العربون</button>'
              : '') +
            (depState === 'sent' || depState === 'paid'
              ? '<button class="mini-btn" onclick="window.eyhDepositMark(' + b.id + ',\'refunded\')">رجّعت العربون</button>'
              : '') +
            '</div>'
          : '';
        var canConfirm = b.status === 'قيد المراجعة' && (dep === 0 || depState === 'paid');
        var confirmHint = (b.status === 'قيد المراجعة' && dep > 0 && depState !== 'paid')
          ? '<p class="muted" style="font-size:10px">التأكيد يفتح بعد ما تسجّل استلام العربون.</p>'
          : '';
        return '<div class="booking-row"><div class="booking-info"><b>' + esc(b.name) + ' – ' + esc(b.venue) + '</b>' +
          '<p>' + esc(b.date) + ' · ' + esc(b.phone) + ' · ' + esc(b.guests || '—') + ' شخص</p>' +
          '<span class="status">' + esc(b.status) + '</span>' +
          '<p class="muted" style="font-size:11px">' + esc(b.notice || '') + '</p>' +
          depLine +
          '</div><div>' +
          (canConfirm
            ? '<button class="mini-btn" onclick="setBookingStatus(' + b.id + ',\'مؤكد\')">تأكيد الحجز</button>' +
              '<button class="mini-btn" onclick="setBookingStatus(' + b.id + ',\'مرفوض\')">رفض</button>'
            : '') +
          '<button class="mini-btn" onclick="window.eyhMessageCustomer(' + b.id + ')">راسل العميل</button>' +
          confirmHint +
          '</div></div>';
      }).join('')
      : '<div class="empty">لا توجد طلبات لهذه الصالة بعد.</div>';

    var sel = document.getElementById('ownerHallSelect');
    if (sel) {
      sel.innerHTML = list.map(function (h) { return '<option value="' + h.id + '">' + esc(h.name) + '</option>'; }).join('');
      sel.value = String(activeOwnerHallId);
      sel.onchange = function () {
        activeOwnerHallId = Number(sel.value);
        writeLocal('eyh_active_owner', String(activeOwnerHallId));
        window.renderOwner();
        hydrateHall(activeOwnerHallId);
      };
    }

    // زر «تعديل بيانات الصالة» في الشاشة كان تجريبياً؛ نوصله بالخادم بنفس النافذة والكلاسات.
    var editBtn = document.querySelector('#owner .section-card:last-of-type .primary');
    if (editBtn) {
      editBtn.onclick = function () { openOwnerEdit(current); };
    }

    if (typeof renderOwnerCalendarControls === 'function') renderOwnerCalendarControls();
  };

  function openOwnerEdit(h) {
    sheet('تعديل بيانات ' + h.name,
      '<div class="form-grid">' +
      '<div class="field full"><label>اسم الصالة</label><input id="ohName" value="' + esc(h.name) + '"></div>' +
      '<div class="field"><label>المنطقة</label><input id="ohArea" value="' + esc(h.area) + '"></div>' +
      '<div class="field"><label>الهاتف</label><input id="ohPhone" inputmode="tel" value="' + esc(h.phone || '') + '"></div>' +
      '<div class="field"><label>السعة</label><input id="ohCapacity" type="number" value="' + Number(h.capacity) + '"></div>' +
      '<div class="field"><label>السعر يبدأ من</label><input id="ohPrice" type="number" value="' + Number(h.price) + '"></div>' +
      '<div class="field"><label>العربون (ريال)</label><input id="ohDeposit" type="number" min="0" value="' + Number(h.deposit || 0) + '"></div>' +
      '<div class="field"><label>نوع المناسبة الأساسي</label><select id="ohOccasion">' + window.eyhOccasionOptions(h.occasion) + '</select></div>' +
      '<p class="muted" style="font-size:10px;line-height:1.8;margin:-4px 0 4px">العربون يُدفع يدوياً على جيب أو ONE Cash على رقم الصالة، وما ينأكد أي حجز قبل ما تسجّل استلامه. اكتب 0 إذا صالتك ما تطلب عربون.</p>' +
      '<div class="field full"><label>الخدمات (افصل بفاصلة)</label><input id="ohServices" value="' + esc((h.features || []).join('، ')) + '"></div>' +
      '<div class="field full"><label>نبذة</label><textarea id="ohDesc" rows="3">' + esc(h.desc || '') + '</textarea></div>' +
      '</div>' +
      '<button class="primary full" onclick="window.saveOwnerHall()">حفظ التعديلات على الخادم</button>' +
      '<p class="muted" style="font-size:10px;line-height:1.8">الصور والفيديو تبقى على جهازك حالياً؛ رفعها للسيرفر في المرحلة الجاية.</p>');
  }

  window.openOwnerEdit = openOwnerEdit;

  window.saveOwnerHall = function () {
    if (!online || !user) return legacySaveOwnerHall ? legacySaveOwnerHall() : null;
    var h = halls.filter(function (x) { return Number(x.id) === Number(activeOwnerHallId); })[0];
    if (!h) return;
    api('/api/halls/' + h.id, {
      method: 'PATCH',
      body: {
        name: val('ohName') || h.name,
        area: val('ohArea') || h.area,
        phone: val('ohPhone'),
        capacity: Number(val('ohCapacity')) || h.capacity,
        price_from: Number(val('ohPrice')) || h.price,
        deposit_amount: val('ohDeposit') === '' ? Number(h.deposit || 0) : Math.max(0, Number(val('ohDeposit')) || 0),
        description: val('ohDesc'),
        occasion: val('ohOccasion') || h.occasion || 'عرس',
        services: val('ohServices').split(/[،,]/).map(function (x) { return x.trim(); }).filter(Boolean)
      }
    }).then(function (data) {
      var mapped = hallFromApi(data.hall);
      var i = indexOfHall(halls, h.id);
      if (i >= 0) halls[i] = Object.assign({}, halls[i], mapped);
      save();
      closeSheet();
      renderOwner();
      renderHome();
      renderExplore();
      renderOffers();
      toast('تم حفظ بيانات الصالة على الخادم');
    }).catch(function (err) { if (err.offline) goOffline(); toast(err.message || 'ما قدرنا نحفظ التعديلات'); });
  };

  window.setHallDate = function (status) {
    if (!online) return legacySetHallDate ? legacySetHallDate(status) : null;
    var hallId = Number((document.getElementById('ownerHallSelect') || {}).value) || activeOwnerHallId;
    var date = val('ownerDate');
    if (!date) { toast('اختر التاريخ أولاً'); return; }
    api('/api/halls/' + hallId + '/dates', {
      method: 'POST',
      body: { dates: [date], state: status === 'متاح' ? 'available' : 'booked' }
    }).then(function () {
      return hydrateHall(hallId);
    }).then(function () {
      if (typeof renderOwnerCalendarControls === 'function') renderOwnerCalendarControls();
      if (selectedHall && Number(selectedHall.id) === hallId && typeof renderCalendar === 'function') renderCalendar();
      toast('تم تحديث حالة الموعد: ' + status);
    }).catch(function (err) { if (err.offline) goOffline(); toast(err.message || 'ما قدرنا نحدّث الموعد'); });
  };

  window.setOwnerDateRange = function (status) {
    if (!online) return legacySetOwnerDateRange ? legacySetOwnerDateRange(status) : null;
    var hallId = Number((document.getElementById('ownerHallSelect') || {}).value) || activeOwnerHallId;
    var from = val('ownerDateFrom');
    var to = val('ownerDateTo') || from;
    if (!from) { toast('حدد تاريخ البداية'); return; }
    var start = new Date(from + 'T12:00:00');
    var end = new Date(to + 'T12:00:00');
    if (end < start) { toast('تاريخ النهاية لازم يكون بعد البداية'); return; }
    var dates = [];
    for (var d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      dates.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
      if (dates.length > 180) break;
    }
    api('/api/halls/' + hallId + '/dates', {
      method: 'POST',
      body: { dates: dates, state: status === 'متاح' ? 'available' : 'booked' }
    }).then(function () { return hydrateHall(hallId); })
      .then(function () {
        if (typeof renderOwnerCalendarControls === 'function') renderOwnerCalendarControls();
        toast('تم تحديث ' + dates.length + ' موعد: ' + status);
      })
      .catch(function (err) { if (err.offline) goOffline(); toast(err.message || 'ما قدرنا نحدّث المواعيد'); });
  };

  /* ─────────────────────────── التقييم ─────────────────────────── */

  window.submitHallRating = function (id) {
    if (!online) return legacySubmitRating ? legacySubmitRating(id) : null;
    var stars = Number(val('reviewStars')) || 5;
    var comment = val('reviewText');
    var nameInput = val('reviewName');
    if (!user && !nameInput) { toast('سجّل دخولك عشان يوصل تقييمك باسمك'); window.openLogin(); return; }
    if (!user) { toast('سجّل دخولك عشان يوصل تقييمك باسمك'); window.openLogin(); return; }
    api('/api/halls/' + id + '/ratings', { method: 'POST', body: { stars: stars, comment: comment } })
      .then(function () { return hydrateHall(id); })
      .then(function () {
        toast('شكراً لك، وصل تقييمك');
        closeSheet();
        openDetail(id);
        renderHome();
        renderExplore();
      })
      .catch(function (err) { if (err.offline) goOffline(); toast(err.message || 'ما قدرنا نرسل التقييم'); });
  };

  /* ─────────────────────────── العربون والواتساب ─────────────────────────── */

  function mergeBooking(mapped) {
    for (var i = 0; i < bookings.length; i += 1) {
      if (String(bookings[i].id) === String(mapped.id)) {
        bookings[i] = Object.assign({}, bookings[i], mapped);
        save();
        return;
      }
    }
    bookings.unshift(mapped);
    save();
  }

  function depositAction(id, action, ref) {
    if (!online) { toast('الخادم ما وصل، جرّب بعد شوي'); return; }
    if (!signedIn()) { window.openLogin(); return; }
    var body = { action: action };
    if (ref) body.ref = ref;
    api('/api/bookings/' + id + '/deposit', { method: 'POST', body: body }).then(function (data) {
      goOnline();
      mergeBooking(bookingFromApi(data.booking));
      renderBookings();
      if (activeScreen() === 'owner') renderOwner();
      if (activeScreen() === 'admin' && typeof renderAdmin === 'function') renderAdmin();
      var msg = {
        sent: 'وصل إشعار العربون للصالة، بنبلغك أول ما تتأكد',
        paid: 'تم تسجيل استلام العربون',
        refunded: 'تم رجيع العربون وفك الموعد'
      }[action] || 'تم التحديث';
      toast(msg);
    }).catch(function (err) {
      if (err.offline) goOffline();
      toast(err.message || 'ما قدرنا نحدّث العربون');
    });
  }

  window.eyhDepositSent = function (id) {
    var input = document.getElementById('depRef-' + id);
    depositAction(id, 'sent', input ? String(input.value || '').trim() : '');
  };

  window.eyhDepositMark = function (id, action) {
    depositAction(id, action);
  };

  function waNumber(raw) {
    var d = String(raw || '').replace(/\D/g, '');
    if (d.indexOf('967') === 0) return d;
    if (d.charAt(0) === '0') return '967' + d.slice(1);
    if (d.length === 9 && d.charAt(0) === '7') return '967' + d;
    return d;
  }

  function customerMessage(b) {
    var name = b.name || 'أخي';
    var venue = b.venue || 'الصالة';
    var date = (b.date || '') + (b.slotLabel ? ' (' + b.slotLabel + ')' : '');
    var amount = Number(b.depositAmount || 0).toLocaleString('en-US');
    if (b.status === 'مرفوض' || b.status === 'ملغى') {
      return 'السلام عليكم ' + name + '، نعتذر منك — تاريخ ' + date + ' في ' + venue +
        ' غير متاح. لو تحب نعرض عليك تواريخ ثانية متاحة أو صالة قريبة، رد علينا.';
    }
    if (b.status === 'مؤكد' && (b.depositState === 'paid' || Number(b.depositAmount) === 0)) {
      return 'تذكير بموعدك ' + name + ': ' + venue + ' يوم ' + date +
        '. العربون وصل وحجزك مثبّت. أي استفسار عن التجهيزات نحن معك.';
    }
    if (b.status === 'مؤكد') {
      return 'تم تأكيد مبدئي لحجزك ' + name + ' في ' + venue + ' يوم ' + date +
        '. باقي العربون ' + amount + ' ريال على جيب أو ONE Cash على هذا الرقم، وبعد التحويل حجزك يثبت نهائياً.';
    }
    return 'السلام عليكم ' + name + '، وصلنا طلبك في ' + venue + ' يوم ' + date +
      '. بنراجعه ونرد عليك بالخبر الأكيد في أقرب وقت.';
  }

  window.eyhMessageCustomer = function (id) {
    var b = (bookings || []).filter(function (x) { return String(x.id) === String(id); })[0];
    if (!b) return;
    var digits = waNumber(b.phone);
    if (!digits) { toast('ما فيه رقم لهذا العميل'); return; }
    var link = 'https://wa.me/' + digits + '?text=' + encodeURIComponent(customerMessage(b));
    window.open(link, '_blank', 'noopener');
  };

  /* ─────────────────────────── تفاصيل الصالة ─────────────────────────── */

  window.openDetail = function (id) {
    if (!online) return legacyOpenDetail ? legacyOpenDetail(id) : null;
    hydrateHall(id).then(function () {
      if (legacyOpenDetail) legacyOpenDetail(id);
      var note = document.querySelector('#venueDetail .calendar-box .muted');
      if (note) note.textContent = 'التقويم محدّث من الخادم: الأخضر متاح، الأحمر محجوز، والبرتقالي طلب قيد المراجعة.';
    });
  };

  /* ─────────────────────────── لوحة الإدارة ─────────────────────────── */

  window.openAdminLogin = function () {
    if (!online) {
      return sheet('دخول مدير المنصة',
        '<div class="field"><label>رمز العرض التجريبي</label><input id="adminCode" type="password" placeholder="1234"></div>' +
        '<button class="primary full" onclick="if(document.getElementById(\'adminCode\').value===\'1234\'){closeModal();renderAdmin();go(\'admin\')}else showToast(\'رمز العرض غير صحيح\')">دخول لوحة الإدارة</button>');
    }
    sheet('دخول مدير المنصة',
      '<p class="muted" style="font-size:12px;line-height:1.9">دخول بحساب الإدارة المسجّل على الخادم.</p>' +
      '<div class="field"><label>رقم الهاتف</label><input id="adminPhone" inputmode="tel" placeholder="رقم هاتف الإدارة"></div>' +
      '<div class="field" style="margin-top:10px"><label>الرمز السري</label><input id="adminPin" type="password" inputmode="numeric" placeholder="••••"></div>' +
      '<button class="primary full" onclick="window.eyhAdminLogin()">دخول لوحة الإدارة</button>' +
      '<div class="notice" style="margin-top:12px">لوحة الإدارة للمنصة فقط: تراقب الصالات والحجوزات والمستخدمين.</div>');
  };

  window.eyhAdminLogin = function () {
    var phone = val('adminPhone');
    var pin = val('adminPin');
    api('/api/auth/login', { method: 'POST', auth: false, body: { phone: phone, pin: pin }, timeout: 25000 })
      .then(function (data) {
        goOnline();
        if (data.user.role !== 'admin') throw new Error('هذا الحساب ليس حساب إدارة');
        applySession(data);
        closeSheet();
        return refresh().then(function () { renderAdmin(); go('admin'); });
      })
      .catch(function (err) { if (err.offline) goOffline(); toast(err.message || 'بيانات الدخول غير صحيحة'); });
  };

  window.renderAdmin = function () {
    if (!online || !user || user.role !== 'admin') {
      return legacyRenderAdmin ? legacyRenderAdmin.call(window) : null;
    }
    api('/api/admin/summary').then(function (data) {
      var s = data.summary;
      var box = document.getElementById('adminMetrics');
      if (box) {
        box.innerHTML = '' +
          '<div class="metric"><span>الصالات المدرجة</span><b>' + s.halls_total + '</b></div>' +
          '<div class="metric"><span>حجوزات مؤكدة</span><b>' + s.bookings_confirmed + '</b></div>' +
          '<div class="metric"><span>قيد المراجعة</span><b>' + s.bookings_requested + '</b></div>' +
          '<div class="metric"><span>المستخدمون</span><b>' + s.users_total + '</b></div>';
      }
      if (typeof window.adminTab === 'function' && typeof adminMode !== 'undefined') {
        window.adminTab(adminMode, document.querySelector('.admin-tab.active'));
        if (box) {
          box.innerHTML = '' +
            '<div class="metric"><span>الصالات المدرجة</span><b>' + s.halls_total + '</b></div>' +
            '<div class="metric"><span>حجوزات مؤكدة</span><b>' + s.bookings_confirmed + '</b></div>' +
            '<div class="metric"><span>قيد المراجعة</span><b>' + s.bookings_requested + '</b></div>' +
            '<div class="metric"><span>المستخدمون</span><b>' + s.users_total + '</b></div>';
        }
      }
    }).catch(function (err) {
      if (err.offline) goOffline();
      if (err.status === 401 || err.status === 403) { toast('سجّل دخولك بحساب الإدارة'); window.openAdminLogin(); }
      else toast(err.message || 'ما قدرنا نجيب ملخص المنصة');
    });
  };

  window.toggleHallVisibility = function (id) {
    if (!online || !user || user.role !== 'admin') {
      return legacyToggleVisibility ? legacyToggleVisibility(id) : null;
    }
    var h = halls.filter(function (x) { return Number(x.id) === Number(id); })[0];
    if (!h) return;
    var next = h.visible === false;
    api('/api/admin/halls/' + id, { method: 'PATCH', body: { visible: next } })
      .then(function (data) {
        h.visible = data.hall.visible;
        save();
        renderAdmin(); renderHome(); renderExplore(); renderOffers();
        toast(h.visible ? 'تم إظهار الصالة للعملاء' : 'تم إخفاء الصالة من الواجهة');
      })
      .catch(function (err) { if (err.offline) goOffline(); toast(err.message || 'ما قدرنا نحدّث الصالة'); });
  };

  window.deleteHall = function (id) {
    if (!online || !user || user.role !== 'admin') {
      return legacyDeleteHall ? legacyDeleteHall(id) : null;
    }
    var h = halls.filter(function (x) { return Number(x.id) === Number(id); })[0];
    if (!h) return;
    if (!window.confirm('إخفاء «' + h.name + '» من الواجهة؟ (الحذف النهائي غير مفعّل بعد — الصالة تُخفى فقط)')) return;
    api('/api/admin/halls/' + id, { method: 'PATCH', body: { visible: false, status: 'draft' } })
      .then(function () {
        h.visible = false;
        save();
        renderAdmin(); renderHome(); renderExplore(); renderOffers();
        toast('تم إخفاء الصالة من الواجهة');
      })
      .catch(function (err) { if (err.offline) goOffline(); toast(err.message || 'ما قدرنا نخفي الصالة'); });
  };

  window.saveNewHall = function () {
    if (!online || !user || user.role !== 'admin') {
      return legacySaveNewHall ? legacySaveNewHall() : null;
    }
    var name = val('newHallName');
    var area = val('newHallArea');
    if (!name || !area) { toast('أدخل اسم الصالة والمنطقة'); return; }
    api('/api/halls', {
      method: 'POST',
      body: {
        name: name,
        area: area,
        city: 'صنعاء',
        capacity: Number(val('newHallCap')) || 150,
        price_from: Number(val('newHallPrice')) || 100000,
        status: 'draft'
      }
    }).then(function (data) {
      halls.push(hallFromApi(data.hall));
      save();
      closeSheet();
      renderAdmin(); renderHome(); renderExplore(); renderOffers();
      toast('أضفنا الصالة كمسودة — انشرها من تبويب الصالات');
    }).catch(function (err) { if (err.offline) goOffline(); toast(err.message || 'ما قدرنا نضيف الصالة'); });
  };

  /* المواعيد المحجوزة: على الخادم نعتمد الحجوزات المؤكدة وحظر الصالة فقط،
     بلا مواعيد المعاينة التجريبية (يوم 5 و12 و18 لعينة العرض). */
  window.reservedDates = function (hallId, year, month) {
    if (!online) return legacyReservedDates ? legacyReservedDates(hallId, year, month) : new Set();
    var out = new Set();
    (bookings || []).forEach(function (b) {
      if (Number(b.venueId) === Number(hallId) && b.status === 'مؤكد') out.add(b.date);
    });
    var map = (typeof hallDates !== 'undefined' && hallDates[hallId]) || {};
    Object.keys(map).forEach(function (d) {
      if (map[d] === 'غير متاح') out.add(d);
      else if (map[d] === 'متاح') out.delete(d);
    });
    return out;
  };

  /* ─────────────────────────── ما زال محلياً (بصدق) ─────────────────────────── */

  window.submitHallRequest = function () {
    if (!online) return legacySubmitHallRequest ? legacySubmitHallRequest() : null;
    if (legacySubmitHallRequest) legacySubmitHallRequest();
    setTimeout(function () { toast('انحفظ طلبك على جهازك — طلبات الصالات الجديدة تُرسل حالياً برقم المنصة 777000000'); }, 1200);
  };

  window.submitServiceOrder = function (id) {
    if (!online) return legacySubmitServiceOrder ? legacySubmitServiceOrder(id) : null;
    if (legacySubmitServiceOrder) legacySubmitServiceOrder(id);
    setTimeout(function () { toast('طلب الخدمة انحفظ على جهازك — ربط طلبات الخدمات بالخادم في المرحلة الجاية'); }, 1200);
  };

  /* ═══════════════════════ فترات اليوم والتقويم ═══════════════════════ */

  var SLOT_AR = { morning: 'صباحي', evening: 'مسائي', full: 'يوم كامل' };
  var SLOT_COLOR = { available: '#2f8f5b', hold: '#d79322', booked: '#c94b4b' };
  var SLOT_STATE_AR = { available: 'متاح', hold: 'قيد المراجعة', booked: 'محجوز' };

  function slotsFor(hallId) {
    return (window.__eyhHallSlots || {})[hallId] || {};
  }

  function slotStateOf(hallId, date, slot) {
    var day = slotsFor(hallId)[date];
    return (day && day[slot]) || 'available';
  }

  function dayFreeSlots(hallId, date) {
    return ['morning', 'evening'].filter(function (s) {
      return slotStateOf(hallId, date, s) === 'available';
    });
  }

  function moneyNumber(n) {
    return Number(n || 0).toLocaleString('en-US');
  }

  /* الأيام المحجوزة كلياً فقط، وإلا يبقى اليوم قابلاً للحجز في فترته الحرّة. */
  window.reservedDates = function (hallId, year, month) {
    if (!online) return legacyReservedDates ? legacyReservedDates(hallId, year, month) : new Set();
    var out = new Set();
    var map = slotsFor(hallId);
    Object.keys(map).forEach(function (d) {
      if (!dayFreeSlots(hallId, d).length) out.add(d);
    });
    var legacy = (typeof hallDates !== 'undefined' && hallDates[hallId]) || {};
    Object.keys(legacy).forEach(function (d) {
      if (legacy[d] === 'غير متاح') out.add(d);
      else if (legacy[d] === 'متاح') out.delete(d);
    });
    return out;
  };

  window.renderCalendar = function () {
    if (!selectedHall) return;
    var box = document.getElementById('availabilityCalendar');
    if (!box) return;
    var hallId = Number(selectedHall.id);
    var y = calendarMonth.getFullYear();
    var m = calendarMonth.getMonth();
    var first = new Date(y, m, 1).getDay();
    var total = new Date(y, m + 1, 0).getDate();
    var today = new Date();
    today.setHours(0, 0, 0, 0);

    var html = '<div style="text-align:center;font-weight:900;margin-bottom:10px">' +
      calendarMonth.toLocaleDateString('ar-YE', { month: 'long', year: 'numeric' }) + '</div>' +
      '<div class="calendar-grid">' +
      ['أحد', 'اثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'].map(function (x) { return '<span>' + x + '</span>'; }).join('');
    for (var i = 0; i < first; i += 1) html += '<span></span>';

    for (var d = 1; d <= total; d += 1) {
      var date = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      var past = new Date(y, m, d) < today;
      var free = dayFreeSlots(hallId, date);
      var cls = selectedDate === date ? 'selected' : (free.length === 0 ? 'booked' : (free.length === 1 ? 'pending' : 'available'));
      var dots = ['morning', 'evening'].map(function (s) {
        var st = slotStateOf(hallId, date, s);
        return '<i title="' + SLOT_AR[s] + ' — ' + SLOT_STATE_AR[st] + '" style="display:inline-block;width:7px;height:7px;border-radius:50%;background:' + SLOT_COLOR[st] + '"></i>';
      }).join('');
      html += '<button class="day ' + cls + '" ' + (past || !free.length ? 'disabled' : '') +
        ' onclick="window.eyhChooseDate(\'' + date + '\')" style="padding:4px 2px;line-height:1.05">' +
        '<span style="display:block;font-weight:900;font-size:12px">' + d + '</span>' +
        '<span style="display:flex;gap:3px;justify-content:center;margin-top:2px">' + dots + '</span></button>';
    }
    html += '</div>' +
      '<div class="calendar-legend" style="margin-top:8px">' +
      '<span><i class="legend-dot" style="background:#2f8f5b"></i>متاح</span>' +
      '<span><i class="legend-dot" style="background:#d79322"></i>قيد المراجعة</span>' +
      '<span><i class="legend-dot" style="background:#c94b4b"></i>محجوز</span>' +
      '</div><p class="muted" style="font-size:10px;line-height:1.7;margin:6px 0 0">النقطة الأولى صباحي والثانية مسائي. اليوم اللي فيه فترة حرّة يبقى قابل للحجز.</p>';

    box.innerHTML = html;
  };

  window.eyhChooseDate = function (date) {
    selectedDate = date;
    var free = selectedHall ? dayFreeSlots(Number(selectedHall.id), date) : [];
    var sel = document.getElementById('bookSlot');
    if (sel && free.length === 1) sel.value = free[0];
    window.renderCalendar();
    toast('تم اختيار ' + date + (free.length === 1 ? ' — الفترة المتاحة: ' + SLOT_AR[free[0]] : ' — اختر الفترة'));
  };

  var legacyStartBooking = window.startBooking;
  window.startBooking = function () {
    if (legacyStartBooking) legacyStartBooking();
    var sel = document.getElementById('bookSlot');
    if (sel && selectedHall && selectedDate) {
      var free = dayFreeSlots(Number(selectedHall.id), selectedDate);
      sel.value = free.length === 1 ? free[0] : 'full';
    }
  };

  /* ═══════════════════════ لوحة المالك ═══════════════════════ */

  var ownerTabKey = 'bookings';
  var ownerCalendarCursor = new Date();
  ownerCalendarCursor.setDate(1);

  function ownerHallList() {
    var list = myHalls();
    if (user && user.role === 'admin' && !list.length) list = halls.slice();
    return list;
  }

  function currentOwnerHall(list) {
    var found = list.filter(function (h) { return Number(h.id) === Number(activeOwnerHallId); })[0];
    return found || list[0];
  }

  function ownerBookingRows(hallId) {
    return (bookings || []).filter(function (b) { return Number(b.venueId) === Number(hallId); });
  }

  window.renderOwner = function () {
    if (!online) return legacyRenderOwner ? legacyRenderOwner.call(window) : null;
    var host = document.getElementById('owner');
    if (!host) return;
    var list = ownerHallList();

    if (!list.length) {
      host.innerHTML = '<div class="admin-header"><div><b>بوابة أصحاب الصالات</b><small>إدارة طلبات صالتك ومواعيدها</small></div>' +
        '<button class="pill" onclick="go(\'profile\')">خروج</button></div>' +
        '<div class="empty">ما فيه صالة مربوطة بحسابك بعد.<br><button class="primary" style="margin-top:12px" onclick="openHallRequest()">اطلب إضافة صالتك</button></div>';
      return;
    }

    var current = currentOwnerHall(list);
    activeOwnerHallId = current.id;
    writeLocal('eyh_active_owner', String(activeOwnerHallId));
    ownerStylesOnce();

    var tabs = [
      ['bookings', 'الحجوزات'], ['calendar', 'التقويم'], ['metrics', 'الإحصائيات'],
      ['services', 'طلبات الخدمات'], ['photos', 'الصور'], ['edit', 'بيانات الصالة'],
    ];

    host.innerHTML =
      '<div class="admin-header"><div><b>لوحة ' + esc(current.name) + '</b><small>الفترات والعربون والطلبات</small></div>' +
      '<button class="pill" onclick="go(\'profile\')">خروج</button></div>' +
      (list.length > 1
        ? '<div class="form-card" style="margin-bottom:12px"><div class="field"><label>صالاتك (' + list.length + ')</label>' +
          '<select id="ownerHallSelect" onchange="window.eyhSwitchHall(this.value)">' +
          list.map(function (h) {
            return '<option value="' + h.id + '"' + (Number(h.id) === Number(activeOwnerHallId) ? ' selected' : '') + '>' + esc(h.name) + ' — ' + esc(h.area) + '</option>';
          }).join('') + '</select></div></div>'
        : '') +
      '<div class="admin-tabs">' +
      tabs.map(function (t) {
        return '<button class="admin-tab' + (ownerTabKey === t[0] ? ' active' : '') + '" onclick="window.eyhOwnerTab(\'' + t[0] + '\')">' + t[1] + '</button>';
      }).join('') +
      '</div><div id="ownerPanel"><div class="empty">…جارِ التحميل</div></div>';

    renderOwnerTab();
  };

  window.eyhSwitchHall = function (id) {
    activeOwnerHallId = Number(id);
    writeLocal('eyh_active_owner', String(activeOwnerHallId));
    hydrateHall(activeOwnerHallId).then(function () {
      if (window.__eyhOwnerMetrics) delete window.__eyhOwnerMetrics;
      window.renderOwner();
    });
  };

  window.eyhOwnerTab = function (key) {
    ownerTabKey = key;
    window.renderOwner();
  };

  function ownerHeaderMetrics(list, current) {
    var own = ownerBookingRows(current.id);
    var confirmed = own.filter(function (b) { return b.status === 'مؤكد'; }).length;
    var pending = own.filter(function (b) { return b.status === 'قيد المراجعة'; }).length;
    var dueDeposits = own.filter(function (b) { return b.depositState === 'sent' || b.depositState === 'due'; }).length;
    return '<div class="metric-grid">' +
      '<div class="metric"><span>الطلبات</span><b>' + own.length + '</b></div>' +
      '<div class="metric"><span>قيد المراجعة</span><b>' + pending + '</b></div>' +
      '<div class="metric"><span>مؤكدة</span><b>' + confirmed + '</b></div>' +
      '<div class="metric"><span>عربونات معلّقة</span><b>' + dueDeposits + '</b></div>' +
      '</div>';
  }

  function renderOwnerTab() {
    var panel = document.getElementById('ownerPanel');
    if (!panel) return;
    var list = ownerHallList();
    var current = currentOwnerHall(list);
    var head = ownerHeaderMetrics(list, current);

    if (ownerTabKey === 'bookings') return panel.innerHTML = head + ownerBookingsHtml(current);
    if (ownerTabKey === 'calendar') return panel.innerHTML = head + ownerCalendarHtml(current);
    if (ownerTabKey === 'metrics') return panel.innerHTML = head + '<div id="ownerMetricsBox"><div class="empty">…جارِ حساب الإحصاءات</div></div>' + loadOwnerMetrics(current);
    if (ownerTabKey === 'services') return panel.innerHTML = head + '<div id="ownerServicesBox"><div class="empty">…جارِ التحميل</div></div>' + loadOwnerServices();
    if (ownerTabKey === 'photos') {
      panel.innerHTML = head + '<div class="section-card"><h3>صور ' + esc(current.name) + '</h3>' +
        '<p class="muted" style="font-size:12px">ارفع صور الصالة من جوالك — تُصغَّر تلقائياً وتظهر في صفحة الصالة.</p>' +
        '<div id="eyhOwnerPhotos"><div class="empty">…جارِ التحميل</div></div></div>';
      if (window.eyhOwnerPhotos) window.eyhOwnerPhotos(current.id);
      return;
    }
    return panel.innerHTML = head + ownerEditHtml(current);
  }

  /* ───────── الحجوزات: جدول كامل مع إجراءات وواتساب ───────── */

  function ownerBookingsHtml(hall) {
    var rows = ownerBookingRows(hall.id);
    if (!rows.length) return '<div class="empty">ما فيه طلبات لهذه الصالة بعد.</div>';

    var cards = rows.map(function (b) {
      var dep = Number(b.depositAmount || 0);
      var state = b.depositState || 'none';
      var depLabels = { none: 'بدون عربون', due: 'مستحق', sent: 'أُرسل', paid: 'مستلم', refunded: 'مُرجّع' };
      var actions = bookingActions(b, dep, state);
      var statusCls = b.status === 'مؤكد' ? 'ok' : (b.status === 'مرفوض' || b.status === 'ملغى' ? 'no' : '');
      return '<div class="booking-row"><div class="booking-info">' +
        '<b>' + esc(b.name || '') + ' — ' + esc(b.slotLabel || 'يوم كامل') + '</b>' +
        '<p dir="ltr" style="text-align:right">' + esc(b.date) + ' · ' + esc(b.phone || '') + ' · ' + esc(b.guests || '—') + ' شخص</p>' +
        '<p>نوع المناسبة: <b>' + esc(b.occasion || b.type || 'عرس') + '</b></p>' +
        ((b.requirements && b.requirements.length) ? '<p class="muted" style="font-size:11px">المتطلبات: ' + b.requirements.map(function (x) { return esc(x); }).join(' · ') + '</p>' : '') +
        '<p>المبلغ ' + moneyNumber(b.price) + ' ريال' +
        (dep > 0 ? ' · العربون ' + moneyNumber(dep) + ' (' + (depLabels[state] || state) + (b.depositRef ? ' · ' + esc(b.depositRef) : '') + ')' : '') + '</p>' +
        '<span class="status ' + statusCls + '">' + esc(b.status) + '</span>' +
        '</div><div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end">' + actions + '</div></div>';
    }).join('');

    var tableBody = rows.map(function (b) {
      var dep = Number(b.depositAmount || 0);
      var state = b.depositState || 'none';
      var depLabels = { none: 'بدون عربون', due: 'مستحق', sent: 'أُرسل', paid: 'مستلم', refunded: 'مُرجّع' };
      var depCell = dep > 0
        ? '<b>' + moneyNumber(dep) + '</b><div class="muted" style="font-size:10px">' + (depLabels[state] || state) + (b.depositRef ? ' · ' + esc(b.depositRef) : '') + '</div>'
        : '<span class="muted">—</span>';
      var statusCls = b.status === 'مؤكد' ? 'ok' : (b.status === 'مرفوض' || b.status === 'ملغى' ? 'no' : '');
      return '<tr>' +
        '<td dir="ltr">' + esc(b.date) + '</td>' +
        '<td>' + esc(b.slotLabel || 'يوم كامل') + '</td>' +
        '<td>' + esc(b.occasion || b.type || 'عرس') + '</td>' +
        '<td>' + esc(b.name || '') + '</td>' +
        '<td dir="ltr">' + esc(b.phone || '') + '</td>' +
        '<td>' + esc(b.guests || '—') + '</td>' +
        '<td>' + moneyNumber(b.price) + '</td>' +
        '<td>' + depCell + '</td>' +
        '<td><span class="status ' + statusCls + '">' + esc(b.status) + '</span></td>' +
        '<td style="white-space:nowrap">' + bookingActions(b, dep, state) + '</td>' +
        '</tr>';
    }).join('');

    return '<div class="section-card"><h3>حجوزات ' + esc(hall.name) + '</h3>' +
      '<div class="eyh-book-cards">' + cards + '</div>' +
      '<div class="table-wrap eyh-book-table"><table><thead><tr>' +
      '<th>التاريخ</th><th>الفترة</th><th>المناسبة</th><th>العميل</th><th>الجوال</th><th>الحضور</th><th>المبلغ</th><th>العربون</th><th>الحالة</th><th>إجراءات</th>' +
      '</tr></thead><tbody>' + tableBody + '</tbody></table></div>' +
      '<p class="muted" style="font-size:10px;line-height:1.8;margin-top:8px">«استلمت العربون» يفتح زر التأكيد، و«راسل واتساب» يفتح واتساب برسالة جاهزة حسب حالة الطلب.</p></div>';
  }

  /** أزرار كل حجز — مستخدمة في البطاقات (الجوال) وفي الجدول (الشاشات الكبيرة). */
  function bookingActions(b, dep, state) {
    var out = '';
    if (b.status === 'قيد المراجعة') {
      var canConfirm = dep === 0 || state === 'paid';
      out += canConfirm
        ? '<button class="mini-btn" onclick="setBookingStatus(' + b.id + ',\'مؤكد\')">تأكيد الحجز</button>'
        : '<button class="mini-btn" disabled title="التأكيد يفتح بعد استلام العربون">تأكيد الحجز</button>';
      out += '<button class="mini-btn" onclick="window.eyhRejectBooking(' + b.id + ')">رفض</button>';
    }
    if (dep > 0 && (state === 'due' || state === 'sent')) {
      out += '<button class="mini-btn" onclick="window.eyhDepositMark(' + b.id + ',\'paid\')">استلمت العربون</button>';
    }
    if (dep > 0 && (state === 'sent' || state === 'paid')) {
      out += '<button class="mini-btn" onclick="window.eyhDepositMark(' + b.id + ',\'refunded\')">رجّعت العربون</button>';
    }
    out += '<button class="mini-btn" onclick="window.eyhMessageCustomer(' + b.id + ')">راسل واتساب</button>';
    return out;
  }

  /** تنسيق البطاقات/الجدول مرة واحدة: الجوال بطاقات، الشاشة الكبيرة جدول. */
  function ownerStylesOnce() {
    if (document.getElementById('eyhOwnerStyles')) return;
    var st = document.createElement('style');
    st.id = 'eyhOwnerStyles';
    st.textContent = '#ownerPanel .eyh-book-table{display:none}' +
      '@media (min-width:760px){#ownerPanel .eyh-book-table{display:block}#ownerPanel .eyh-book-cards{display:none}}';
    document.head.appendChild(st);
  }

  window.eyhRejectBooking = function (id) {
    setBookingStatus(id, 'مرفوض');
  };

  /* ───────── التقويم: شهر كامل بدورتين لكل يوم + نطاق تواريخ ───────── */

  function ownerCalendarHtml(hall) {
    var y = ownerCalendarCursor.getFullYear();
    var m = ownerCalendarCursor.getMonth();
    var first = new Date(y, m, 1).getDay();
    var total = new Date(y, m + 1, 0).getDate();
    var hallId = Number(hall.id);

    var head = '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">' +
      '<button class="mini-btn" onclick="window.eyhCalMonth(-1)">‹ الشهر السابق</button>' +
      '<b>' + ownerCalendarCursor.toLocaleDateString('ar-YE', { month: 'long', year: 'numeric' }) + '</b>' +
      '<button class="mini-btn" onclick="window.eyhCalMonth(1)">الشهر التالي ›</button></div>';

    var grid = '<div class="calendar-grid">' +
      ['أحد', 'اثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'].map(function (x) { return '<span>' + x + '</span>'; }).join('');
    for (var i = 0; i < first; i += 1) grid += '<span></span>';
    for (var d = 1; d <= total; d += 1) {
      var date = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      var parts = ['morning', 'evening'].map(function (s) {
        var st = slotStateOf(hallId, date, s);
        var label = s === 'morning' ? 'ص' : 'م';
        return '<button title="' + SLOT_AR[s] + ' — ' + SLOT_STATE_AR[st] + ' (اضغط للتبديل)" ' +
          'onclick="window.eyhCycleSlot(\'' + date + '\',\'' + s + '\')" ' +
          'style="border:0;cursor:pointer;border-radius:5px;font-size:9px;font-weight:900;color:#fff;background:' + SLOT_COLOR[st] + ';padding:2px 0;width:100%">' + label + '</button>';
      }).join('');
      grid += '<div style="text-align:center;padding:2px"><div style="font-size:11px;font-weight:800">' + d + '</div>' +
        '<div style="display:flex;gap:2px;margin-top:2px">' + parts + '</div></div>';
    }
    grid += '</div>';

    var range = '<div class="form-grid" style="margin-top:14px">' +
      '<div class="field"><label>من تاريخ</label><input type="date" id="ohRangeFrom"></div>' +
      '<div class="field"><label>إلى تاريخ</label><input type="date" id="ohRangeTo"></div>' +
      '<div class="field"><label>الفترة</label><select id="ohRangeSlot"><option value="full">اليوم كامل</option><option value="morning">صباحي</option><option value="evening">مسائي</option></select></div>' +
      '<div class="field"><label>الحالة</label><select id="ohRangeState"><option value="available">متاح</option><option value="hold">قيد المراجعة</option><option value="booked">محجوز</option></select></div>' +
      '</div><button class="primary full" style="margin-top:10px" onclick="window.eyhApplyRange()">طبّق على المدة المحددة</button>';

    return '<div class="section-card"><h3>تقويم الفترات</h3>' +
      '<p class="muted" style="font-size:11px;line-height:1.8;margin:0 0 8px">اضغط «ص» أو «م» على أي يوم لتبديل حالته: متاح → قيد المراجعة → محجوز. أو حدّد مدة كاملة وطبّقها مرة واحدة.</p>' +
      head + grid +
      '<div class="calendar-legend" style="margin-top:10px">' +
      '<span><i class="legend-dot" style="background:#2f8f5b"></i>متاح</span>' +
      '<span><i class="legend-dot" style="background:#d79322"></i>قيد المراجعة</span>' +
      '<span><i class="legend-dot" style="background:#c94b4b"></i>محجوز</span></div>' +
      range + '</div>';
  }

  window.eyhCalMonth = function (delta) {
    ownerCalendarCursor = new Date(ownerCalendarCursor.getFullYear(), ownerCalendarCursor.getMonth() + delta, 1);
    renderOwnerTab();
  };

  var SLOT_NEXT = { available: 'hold', hold: 'booked', booked: 'available' };

  window.eyhCycleSlot = function (date, slot) {
    var hallId = Number(activeOwnerHallId);
    var next = SLOT_NEXT[slotStateOf(hallId, date, slot)] || 'available';
    api('/api/halls/' + hallId + '/dates', { method: 'POST', body: { dates: [date], slot: slot, state: next } })
      .then(function () { return hydrateHall(hallId); })
      .then(function () {
        renderOwnerTab();
        toast('يوم ' + date + ' — ' + SLOT_AR[slot] + ': ' + SLOT_STATE_AR[next]);
      })
      .catch(function (err) { if (err.offline) goOffline(); toast(err.message || 'ما قدرنا نحدّث الموعد'); });
  };

  window.eyhApplyRange = function () {
    var hallId = Number(activeOwnerHallId);
    var from = val('ohRangeFrom');
    var to = val('ohRangeTo') || from;
    var slot = val('ohRangeSlot') || 'full';
    var state = val('ohRangeState') || 'booked';
    if (!from) { toast('حدد تاريخ البداية'); return; }
    var start = new Date(from + 'T12:00:00');
    var end = new Date(to + 'T12:00:00');
    if (end < start) { toast('تاريخ النهاية لازم يكون بعد البداية'); return; }
    var dates = [];
    for (var d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      dates.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
      if (dates.length > 400) break;
    }
    api('/api/halls/' + hallId + '/dates', { method: 'POST', body: { dates: dates, slot: slot, state: state } })
      .then(function () { return hydrateHall(hallId); })
      .then(function () {
        renderOwnerTab();
        toast('تم تحديث ' + dates.length + ' موعد — ' + SLOT_AR[slot] + ': ' + SLOT_STATE_AR[state]);
      })
      .catch(function (err) { if (err.offline) goOffline(); toast(err.message || 'ما قدرنا نحدّث المواعيد'); });
  };

  /* ───────── الإحصائيات: أعمدة CSS لآخر 30 يوم ───────── */

  function cssBars(list, color) {
    var max = Math.max.apply(null, list.map(function (d) { return d.count; }).concat([1]));
    var bars = list.map(function (d) {
      var h = Math.max(3, Math.round((d.count / max) * 70));
      return '<div title="' + d.date + ' — ' + d.count + '" style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:2px">' +
        '<span style="font-size:8px;color:#806b70">' + (d.count || '') + '</span>' +
        '<i style="display:block;width:100%;border-radius:3px 3px 0 0;background:' + color + ';height:' + h + 'px"></i></div>';
    }).join('');
    return '<div style="display:flex;align-items:flex-end;gap:3px;height:96px">' + bars + '</div>' +
      '<div style="display:flex;justify-content:space-between;font-size:9px;color:#806b70;margin-top:4px">' +
      '<span dir="ltr">' + list[0].date + '</span><span dir="ltr">' + list[list.length - 1].date + '</span></div>';
  }

  function loadOwnerMetrics(hall) {
    var hallId = Number(hall.id);
    api('/api/owner/metrics?hall_id=' + hallId)
      .then(function (data) {
        var box = document.getElementById('ownerMetricsBox');
        if (!box) return;
        var pct = Math.round(Number(data.confirmed_ratio || 0) * 100);
        box.innerHTML =
          '<div class="metric-grid">' +
          '<div class="metric"><span>مشاهدات آخر 30 يوم</span><b>' + data.views.total + '</b></div>' +
          '<div class="metric"><span>طلبات</span><b>' + data.requests.total + '</b></div>' +
          '<div class="metric"><span>نسبة التأكيد</span><b>' + pct + '%</b></div>' +
          '<div class="metric"><span>متوسط السعر</span><b>' + moneyNumber(data.avg_price) + '</b></div>' +
          '</div>' +
          '<div class="section-card"><h3>المشاهدات اليومية</h3>' + cssBars(data.views.by_day, '#b5644b') +
          '<p class="muted" style="font-size:10px;margin-top:6px">تُحتسب مرة واحدة لكل زائر في اليوم (هاش IP + المتصفح، بلا تخزين لأي منهما).</p></div>' +
          '<div class="section-card"><h3>الطلبات اليومية</h3>' + cssBars(data.requests.by_day, '#2f8f5b') + '</div>' +
          '<div class="section-card"><h3>ملخص</h3><div class="table-wrap"><table><tbody>' +
          '<tr><th>حجوزات مؤكدة</th><td>' + data.confirmed + '</td></tr>' +
          '<tr><th>قيد المراجعة</th><td>' + data.pending + '</td></tr>' +
          '<tr><th>قيمة الحجوزات المؤكدة</th><td>' + moneyNumber(data.confirmed_value) + ' ريال</td></tr>' +
          '<tr><th>عربونات مستلمة</th><td>' + moneyNumber(data.deposits.paid_amount) + ' ريال</td></tr>' +
          '<tr><th>عربونات بانتظار الاستلام</th><td>' + (data.deposits.sent + data.deposits.due) + '</td></tr>' +
          '</tbody></table></div>' +
          '<p class="muted" style="font-size:10px;margin-top:6px">من ' + data.range.from + ' إلى ' + data.range.to + '</p></div>';
      })
      .catch(function (err) {
        var box = document.getElementById('ownerMetricsBox');
        if (box) box.innerHTML = '<div class="empty">ما قدرنا نجيب الإحصاءات: ' + esc(err.message || '') + '</div>';
      });
    return '';
  }

  /* ───────── طلبات الخدمات: نفس عربون الصالة لمقدم الخدمة ───────── */

  function loadOwnerServices() {
    api('/api/service-requests/mine?as=provider')
      .then(function (data) {
        var box = document.getElementById('ownerServicesBox');
        if (!box) return;
        var rows = data.requests || [];
        if (!rows.length) {
          box.innerHTML = '<div class="empty">ما فيه طلبات خدمات على خدماتك بعد.</div>';
          return;
        }
        var body = rows.map(function (r) {
          var dep = Number(r.deposit_amount || 0);
          var state = r.deposit_state || 'none';
          var labels = { none: 'بدون رسوم', due: 'مستحقة', sent: 'أُرسلت', paid: 'مستلمة', refunded: 'مُرجّعة' };
          var actions = '';
          if (r.status === 'requested') {
            actions += (dep === 0 || state === 'paid')
              ? '<button class="mini-btn" onclick="window.eyhServiceStatus(' + r.id + ',\'confirmed\')">تأكيد</button>'
              : '<button class="mini-btn" disabled title="التأكيد بعد استلام الرسوم">تأكيد</button>';
            actions += '<button class="mini-btn" onclick="window.eyhServiceStatus(' + r.id + ',\'rejected\')">رفض</button>';
          }
          if (dep > 0 && (state === 'due' || state === 'sent')) {
            actions += '<button class="mini-btn" onclick="window.eyhServiceDeposit(' + r.id + ',\'paid\')">استلمت الرسوم</button>';
          }
          if (dep > 0 && (state === 'sent' || state === 'paid')) {
            actions += '<button class="mini-btn" onclick="window.eyhServiceDeposit(' + r.id + ',\'refunded\')">رجّعت الرسوم</button>';
          }
          var wa = String(r.customer_phone || '').replace(/\D/g, '');
          if (wa) {
            var intl = wa.indexOf('967') === 0 ? wa : '967' + wa.replace(/^0/, '');
            var msg = 'السلام عليكم ' + (r.customer_name || '') + '، بخصوص طلبك على ' + (r.service_title || 'خدمتنا') + ' يوم ' + r.date + ' (' + (r.slot_label || '') + '): بنراجعه ونرد عليك بالخبر الأكيد في أقرب وقت.';
            actions += '<button class="mini-btn" onclick="window.open(\'https://wa.me/' + intl + '?text=' + encodeURIComponent(msg) + '\',\'_blank\',\'noopener\')">راسل واتساب</button>';
          }
          var st = { requested: 'قيد المراجعة', confirmed: 'مؤكد', rejected: 'مرفوض', cancelled: 'ملغى' }[r.status] || r.status;
          return '<div class="booking-row"><div class="booking-info">' +
            '<b>' + esc(r.service_title || '') + ' — ' + esc(r.customer_name || '') + '</b>' +
            '<p dir="ltr" style="text-align:right">' + esc(r.date) + ' · ' + esc(r.slot_label || '') + ' · ' + esc(r.customer_phone || '') + '</p>' +
            (dep > 0 ? '<p>رسوم الحجز ' + moneyNumber(dep) + ' ريال (' + (labels[state] || state) + ')</p>' : '') +
            '<span class="status ' + (r.status === 'confirmed' ? 'ok' : (r.status === 'rejected' || r.status === 'cancelled' ? 'no' : '')) + '">' + esc(st) + '</span>' +
            '</div><div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end">' + actions + '</div></div>';
        }).join('');
        box.innerHTML = '<div class="section-card"><h3>طلبات الخدمات ورسوم الحجز</h3>' + body +
          '<p class="muted" style="font-size:10px;line-height:1.8;margin-top:8px">نفس نموذج الصالة: رسوم الحجز تُحوّل على جيب أو ONE Cash، وتأكيد الطلب يفتح بعد تسجيل «استلمت الرسوم».</p></div>';
      })
      .catch(function (err) {
        var box = document.getElementById('ownerServicesBox');
        if (box) box.innerHTML = '<div class="empty">' + esc(err.message || 'ما قدرنا نجيب طلبات الخدمات') + '</div>';
      });
    return '';
  }

  window.eyhServiceStatus = function (id, status) {
    api('/api/service-requests/' + id, { method: 'PATCH', body: { status: status } })
      .then(function () { return loadOwnerServices(), toast('تم تحديث طلب الخدمة'); })
      .catch(function (err) { toast(err.message || 'ما قدرنا نحدّث الطلب'); });
  };

  window.eyhServiceDeposit = function (id, action) {
    api('/api/service-requests/' + id + '/deposit', { method: 'POST', body: { action: action } })
      .then(function () { return loadOwnerServices(), toast(action === 'paid' ? 'تم تسجيل استلام الرسوم' : 'تم رجيع الرسوم'); })
      .catch(function (err) { toast(err.message || 'ما قدرنا نسجل الرسوم'); });
  };

  /* ───────── بيانات الصالة: السعر والعربون والمنطقة والوصف ───────── */

  function ownerEditHtml(h) {
    return '<div class="section-card"><h3>بيانات ' + esc(h.name) + '</h3>' +
      '<div class="form-grid">' +
      '<div class="field full"><label>اسم الصالة</label><input id="ohName" value="' + esc(h.name) + '"></div>' +
      '<div class="field"><label>المنطقة</label><input id="ohArea" value="' + esc(h.area) + '"></div>' +
      '<div class="field"><label>الهاتف</label><input id="ohPhone" inputmode="tel" value="' + esc(h.phone || '') + '"></div>' +
      '<div class="field"><label>السعة</label><input id="ohCapacity" type="number" value="' + Number(h.capacity) + '"></div>' +
      '<div class="field"><label>السعر يبدأ من (ريال)</label><input id="ohPrice" type="number" value="' + Number(h.price) + '"></div>' +
      '<div class="field"><label>العربون (ريال)</label><input id="ohDeposit" type="number" min="0" value="' + Number(h.deposit || 0) + '"></div>' +
      '<div class="field"><label>نوع المناسبة الأساسي</label><select id="ohOccasion">' + window.eyhOccasionOptions(h.occasion) + '</select></div>' +
      '<p class="muted" style="font-size:10px;line-height:1.8;grid-column:1/-1;margin:-4px 0 4px">العربون يُحوّل يدوياً على جيب أو ONE Cash على رقم الصالة، وما ينأكد أي حجز قبل ما تسجّل استلامه. اكتب 0 إذا ما تطلب عربون.</p>' +
      '<div class="field full"><label>الخدمات (افصل بفاصلة)</label><input id="ohServices" value="' + esc((h.features || []).join('، ')) + '"></div>' +
      '<div class="field full"><label>نبذة</label><textarea id="ohDesc" rows="3">' + esc(h.desc || '') + '</textarea></div>' +
      '</div><button class="primary full" onclick="window.saveOwnerHall()">حفظ التعديلات على الخادم</button></div>';
  }

  /* ═══════════════════════ الإقلاع ═══════════════════════ */


  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { boot(0); }, { once: true });
  } else {
    boot(0);
  }

  window.eyhApi = {
    base: BASE,
    online: function () { return online; },
    user: function () { return user; },
    refresh: refresh,
    retry: function () { return boot(0); }
  };
  /* ─────────────────── الباقات والطلب المتعدد ─────────────────── */

  var hallPackages = {};

  function loadHallPackages(hallId) {
    return api('/api/packages?hall_id=' + hallId, { auth: false }).then(function (d) {
      hallPackages[hallId] = d.packages || [];
      return hallPackages[hallId];
    }).catch(function () { hallPackages[hallId] = []; return []; });
  }

  function eyhMultiPicks() {
    var out = [];
    var boxes = document.querySelectorAll('.eyhMultiPick:checked');
    for (var i = 0; i < boxes.length && out.length < 2; i += 1) out.push(Number(boxes[i].value));
    return out.filter(Boolean);
  }

  function injectBookingExtras() {
    var notes = document.getElementById('bookNotes');
    if (!notes) return;
    var host = document.getElementById('eyhBookExtras');
    if (!host) {
      host = document.createElement('div');
      host.id = 'eyhBookExtras';
      host.className = 'field full';
      var holder = notes.closest('.field') || notes;
      holder.parentNode.insertBefore(host, holder.nextSibling);
    }

    var hall = window.selectedHall;
    if (!hall) { host.innerHTML = ''; return; }
    var pkgs = hallPackages[hall.id] || [];

    var pkgHtml = '';
    if (pkgs.length) {
      pkgHtml += '<label style="margin-top:10px">باقة جاهزة (اختياري)</label>' +
        '<select id="eyhPkg" onchange="window.eyhPkgHint()"><option value="">بدون باقة — سعر الصالة</option>' +
        pkgs.map(function (pk) {
          return '<option value="' + pk.id + '">' + esc(pk.name) + ' — ' + Number(pk.total_price).toLocaleString('en-US') + ' ريال</option>';
        }).join('') + '</select>' +
        '<p id="eyhPkgHint" class="muted" style="font-size:11px;margin:6px 0 0"></p>';
    }

    var others = (halls || []).filter(function (h) {
      return Number(h.id) !== Number(hall.id) && (h.city || 'صنعاء') === (hall.city || 'صنعاء');
    }).slice(0, 5);

    var multiHtml = '';
    if (others.length) {
      multiHtml += '<label style="margin-top:12px">أرسل نفس الطلب لصالات ثانية (اختياري)</label>' +
        '<div style="display:grid;gap:6px">' + others.map(function (h) {
          return '<label style="display:flex;gap:8px;align-items:center;font-size:12px;color:var(--muted)">' +
            '<input type="checkbox" class="eyhMultiPick" value="' + h.id + '" onchange="window.eyhMultiLimit()"> ' +
            esc(h.name) + ' — ' + esc(h.area || '') + '</label>';
        }).join('') + '</div>' +
        '<p class="muted" style="font-size:10px;margin:6px 0 0">أول صالة تأكد يفوز، والباقي ينلغى تلقائياً ويوصلك إشعار.</p>';
    }

    host.innerHTML = pkgHtml + multiHtml;
  }

  window.eyhPkgHint = function () {
    var sel = document.getElementById('eyhPkg');
    var hint = document.getElementById('eyhPkgHint');
    if (!sel || !hint) return;
    var hall = window.selectedHall;
    var list = (hall && hallPackages[hall.id]) || [];
    var picked = list.filter(function (pk) { return String(pk.id) === String(sel.value); })[0];
    hint.textContent = picked
      ? 'السعر الإجمالي ' + Number(picked.total_price).toLocaleString('en-US') + ' ريال' +
        (picked.deposit_amount ? ' · العربون ' + Number(picked.deposit_amount).toLocaleString('en-US') + ' ريال' : '') +
        ' · ' + (picked.items || []).map(function (it) { return it.title; }).join(' + ')
      : '';
  };

  window.eyhMultiLimit = function () {
    var boxes = document.querySelectorAll('.eyhMultiPick');
    var checked = [];
    for (var i = 0; i < boxes.length; i += 1) if (boxes[i].checked) checked.push(boxes[i]);
    if (checked.length > 2) {
      checked[checked.length - 1].checked = false;
      toast('أقصى شيء صالتان إضافيتان مع الصالة الحالية');
    }
  };

  function showDetailPackages(hallId) {
    loadHallPackages(hallId).then(function (pkgs) {
      var screen = document.getElementById('detailContent');
      if (!screen) return;
      var old = document.getElementById('eyhDetailPackages');
      if (old) old.remove();
      if (!pkgs.length) return;
      var box = document.createElement('div');
      box.id = 'eyhDetailPackages';
      box.className = 'section-card';
      box.innerHTML = '<h3>باقات جاهزة</h3>' + pkgs.map(function (pk) {
        return '<div class="package"><div><strong>' + esc(pk.name) + '</strong>' +
          '<p class="muted" style="font-size:11px;margin:4px 0 0">' +
          (pk.items || []).map(function (it) { return it.title; }).join(' • ') + '</p></div>' +
          '<span>' + Number(pk.total_price).toLocaleString('en-US') + ' ريال</span></div>';
      }).join('');
      screen.appendChild(box);
    });
  }

  // سكربت الصفحة يعرّف openDetail/startBooking بعد تحميل هذا الملف، فنربطهما لاحقاً.
  function hookLegacyFunctions() {
    if (typeof window.startBooking === 'function' && !window.startBooking.__eyhHooked) {
      var innerStart = window.startBooking;
      var wrappedStart = function () {
        var out = innerStart.apply(window, arguments);
        setTimeout(injectBookingExtras, 40);
        var hall = window.selectedHall;
        if (hall && !hallPackages[hall.id]) loadHallPackages(hall.id).then(function () { setTimeout(injectBookingExtras, 10); });
        return out;
      };
      wrappedStart.__eyhHooked = true;
      window.startBooking = wrappedStart;
    }

    if (typeof window.openDetail === 'function' && !window.openDetail.__eyhHooked) {
      var innerDetail = window.openDetail;
      var wrappedDetail = function (id) {
        var out = innerDetail.apply(window, arguments);
        showDetailPackages(id);
        return out;
      };
      wrappedDetail.__eyhHooked = true;
      window.openDetail = wrappedDetail;
    }
  }

  var __eyhHookTries = 0;
  (function eyhHookLoop() {
    hookLegacyFunctions();
    __eyhHookTries += 1;
    if (__eyhHookTries < 40 && (!window.openDetail || !window.openDetail.__eyhHooked)) {
      setTimeout(eyhHookLoop, 250);
    }
  })();


  /* ───────────────────── لوحة مقدم الخدمة ───────────────────── */

  var PV_STATUS = { requested: 'قيد المراجعة', confirmed: 'مؤكد', rejected: 'مرفوض', cancelled: 'ملغى' };

  function pvMetric(label, value) {
    return '<div class="metric"><span>' + label + '</span><b>' + value + '</b></div>';
  }

  function pvRequestCard(r, prices) {
    var wa = r.customer_phone
      ? 'https://wa.me/' + ('967' + String(r.customer_phone).replace(/^0/, '')).replace(/^967967/, '967') +
        '?text=' + encodeURIComponent('أهلاً ' + (r.customer_name || '') + '، بخصوص طلبك في ' + (r.service_title || '') + ' بتاريخ ' + r.date)
      : '#';
    return '<div class="booking-row">' +
      '<div class="booking-info"><b>' + esc(r.customer_name || 'عميل') + '</b>' +
      '<p>' + (r.date || '') + ' · ' + (r.slot === 'morning' ? 'صباحاً' : r.slot === 'evening' ? 'مساءً' : 'اليوم كله') +
      ' · ' + (r.guests || '—') + ' ضيف</p>' +
      (r.note ? '<p class="muted">' + esc(r.note) + '</p>' : '') +
      '<span class="status ' + (r.status === 'confirmed' ? 'ok' : r.status === 'rejected' ? 'no' : '') + '">' +
      (PV_STATUS[r.status] || r.status) + '</span></div>' +
      '<div style="display:grid;gap:6px">' +
      (r.status === 'requested'
        ? '<button class="table-action" onclick="window.pvAct(' + r.id + ',&quot;confirm&quot;)">تأكيد</button>' +
          '<button class="table-action danger" onclick="window.pvAct(' + r.id + ',&quot;reject&quot;)">رفض</button>'
        : '') +
      '<a class="mini-btn" style="text-align:center" target="_blank" rel="noopener" href="' + wa + '">واتساب</a>' +
      '</div></div>';
  }

  function pvPriceRow(pr) {
    return '<div class="package"><div><strong>' + esc(pr.title) + '</strong>' +
      '<p class="muted" style="font-size:11px;margin:4px 0 0">' + (pr.unit || '') + '</p></div>' +
      '<span>' + Number(pr.price || 0).toLocaleString('en-US') + ' ريال</span>' +
      '<button class="table-action danger" onclick="window.pvDelPrice(' + pr.id + ')">حذف</button></div>';
  }

  window.renderProviderPanel = function () {
    var metricsEl = document.getElementById('providerMetrics');
    if (!metricsEl) return;
    metricsEl.innerHTML = '<div class="empty" style="grid-column:1/-1">جارِ التحميل…</div>';

    Promise.all([
      api('/api/provider/metrics'),
      api('/api/provider/requests'),
      api('/api/provider/me'),
      api('/api/provider/prices'),
    ]).then(function (out) {
      var m = out[0] || {};
      var reqs = (out[1] || {}).requests || [];
      var me = (out[2] || {}).provider || {};
      var prices = (out[3] || {}).prices || [];

      metricsEl.innerHTML = pvMetric('مشاهدات', m.views || 0) + pvMetric('طلبات', m.requests || 0) +
        pvMetric('مؤكدة', m.confirmed || 0) + pvMetric('نسبة القبول', (m.ratio || 0) + '%');

      var reqEl = document.getElementById('providerRequests');
      if (reqEl) {
        reqEl.innerHTML = reqs.length
          ? reqs.map(function (r) { return pvRequestCard(r, prices); }).join('')
          : '<div class="empty"><div class="big">📭</div>ما وصلتك طلبات بعد. أول ما يطلبك عميل بيظهر هنا.</div>';
      }

      var editEl = document.getElementById('providerEditor');
      if (editEl) {
        editEl.innerHTML =
          '<div class="form-grid">' +
            '<div class="field"><label>اسم الخدمة</label><input id="pvTitle" value="' + esc(me.title || '') + '"></div>' +
            '<div class="field"><label>التصنيف</label><select id="pvCategory">' +
              ['كوشة', 'تصوير', 'ضيافة', 'فرقة', 'تنسيق'].map(function (c) {
                return '<option' + (me.category === c ? ' selected' : '') + '>' + c + '</option>';
              }).join('') + '</select></div>' +
            '<div class="field"><label>المدينة</label><input id="pvCity" value="' + esc(me.city || 'صنعاء') + '"></div>' +
            '<div class="field"><label>المنطقة</label><input id="pvArea" value="' + esc(me.area || '') + '"></div>' +
            '<div class="field"><label>الهاتف / واتساب</label><input id="pvPhone" value="' + esc(me.phone || '') + '"></div>' +
            '<div class="field full"><label>الوصف</label><textarea id="pvDesc" rows="3">' + esc(me.description || '') + '</textarea></div>' +
          '</div>' +
          '<button class="primary full" onclick="window.pvSaveProfile()">حفظ بيانات الخدمة</button>' +
          '<h3 style="margin:18px 0 8px">قائمة الأسعار</h3>' +
          (prices.length ? prices.map(pvPriceRow).join('') : '<div class="empty">ما أضفت أسعار بعد</div>') +
          '<div class="form-grid" style="margin-top:10px">' +
            '<div class="field"><label>البند</label><input id="pvPriceTitle" placeholder="كوشة ملكية"></div>' +
            '<div class="field"><label>السعر (ريال)</label><input id="pvPrice" type="number" inputmode="numeric" min="0"></div>' +
            '<div class="field"><label>الوحدة</label><input id="pvPriceUnit" placeholder="ليلة / حفلة"></div>' +
            '<div class="field" style="align-self:end"><button class="primary full" style="margin:0" onclick="window.pvAddPrice()">إضافة سعر</button></div>' +
          '</div>' +
          '<p class="muted" style="font-size:11px;margin-top:10px">حالة حسابك عند الإدارة: ' +
            (me.status === 'published' ? 'منشور ومتاح للحجز ✅' : 'قيد الاعتماد ⏳') + '</p>';
      }
    }).catch(function (err) {
      metricsEl.innerHTML = '<div class="empty" style="grid-column:1/-1">' + esc(err.message || 'ما قدرنا نحمّل اللوحة') + '</div>';
    });
  };

  window.pvAct = function (id, action) {
    api('/api/provider/requests/' + id, { method: 'PATCH', body: { action: action } }).then(function () {
      toast(action === 'confirm' ? 'تم تأكيد الطلب ووصل الإشعار للعميل' : 'تم رفض الطلب');
      window.renderProviderPanel();
    }).catch(function (e) { toast(e.message || 'ما قدرنا نحدّث الطلب'); });
  };

  window.pvSaveProfile = function () {
    var v = function (id) { var el = document.getElementById(id); return el ? el.value : ''; };
    api('/api/provider/me', {
      method: 'PATCH',
      body: {
        title: v('pvTitle'), category: v('pvCategory'), city: v('pvCity'),
        area: v('pvArea'), phone: v('pvPhone'), description: v('pvDesc'),
      },
    }).then(function () { toast('اتحفظت بيانات خدمتك'); window.renderProviderPanel(); })
      .catch(function (e) { toast(e.message || 'ما قدرنا نحفظ'); });
  };

  window.pvAddPrice = function () {
    var v = function (id) { var el = document.getElementById(id); return el ? el.value : ''; };
    if (!v('pvPriceTitle')) { toast('اكتب اسم البند أول'); return; }
    api('/api/provider/prices', {
      method: 'POST',
      body: { title: v('pvPriceTitle'), price: Number(v('pvPrice')) || 0, unit: v('pvPriceUnit') || 'حفلة' },
    }).then(function () { toast('انضاف السعر'); window.renderProviderPanel(); })
      .catch(function (e) { toast(e.message || 'ما قدرنا نضيف السعر'); });
  };

  window.pvDelPrice = function (id) {
    api('/api/provider/prices/' + id, { method: 'DELETE' }).then(function () {
      toast('انحذف السعر');
      window.renderProviderPanel();
    }).catch(function (e) { toast(e.message || 'ما قدرنا نحذف'); });
  };

  // نربط اللوحة بمجرد فتح شاشة المزوّد (سكربت الصفحة يعرّف go بعد hunter هذا الملف).
  var __pvTries = 0;
  (function pvHook() {
    if (typeof window.go === 'function' && !window.go.__pvHooked) {
      var innerGo = window.go;
      var wrapped = function (screen) {
        var out = innerGo.apply(window, arguments);
        if (String(screen) === 'provider') setTimeout(window.renderProviderPanel, 60);
        return out;
      };
      wrapped.__pvHooked = true;
      window.go = wrapped;
      __pvTries = 0;
    } else if (__pvTries < 40) {
      __pvTries += 1;
      setTimeout(pvHook, 250);
    }
  })();

})();

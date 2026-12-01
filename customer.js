/**
 * customer.js — طبقة فصل العميل عن لوحات الشركاء (2026-12-01)
 *
 * ١) «حسابي» للعميل فقط: طلباتي، المفضلة، بياناتي.
 * ٢) لوحات (admin/owner/provider) ما تُفتح إلا بجلسة دورها مطابق،
 *    والتحقق من الخادم (/api/auth/me) مو من الذاكرة المحلية.
 * ٣) مدخل الشركاء الوحيد هو /portal، ويظهر كسطر خفيف في ورقة تسجيل الدخول.
 * ٤) المفضلة محفوظة على الجهاز (eyh_favs) — بلا خادم ولا حساب.
 *
 * يُحمَّل بعد كل الملفات الأخرى (api.js, panels.js, ux.js, ...) فلا يستبدل
 * أي نمط أو حركة قائمة؛ يضيف فقط سلوك الشاشات الجديدة.
 */
(function () {
  'use strict';

  var BASE = String(window.EYHEEN_API_BASE || 'https://eyheen-ursak-backend.onrender.com').replace(/\/+$/, '');
  var TOKEN_KEY = 'eyh_token';
  var USER_KEY = 'eyh_user';
  var FAV_KEY = 'eyh_favs';
  var PORTAL = './portal/';
  var PANELS = { admin: 'admin', owner: 'owner', provider: 'provider' };

  /* وضع البوابة: الصفحة تُفتح داخل إطار /portal (?embed=role) فتعرض اللوحة وحدها.
     في التطبيق العادي لا يُرسم أي لوحة أبداً — مدخل الشركاء الوحيد هو /portal. */
  var EMBED = (function () {
    var m = /[?&]embed=([^&#]*)/.exec(location.search || '');
    var role = m ? decodeURIComponent(m[1]) : '';
    return PANELS[role] ? role : '';
  })();

  function postToPortal(type) {
    try {
      if (window.parent && window.parent !== window) window.parent.postMessage({ type: type }, location.origin);
    } catch (e) { /* تجاهل */ }
  }

  function read(key, fallback) { try { var v = localStorage.getItem(key); return v === null ? fallback : v; } catch (e) { return fallback; } }
  function write(key, val) { try { localStorage.setItem(key, val); } catch (e) { /* ممتلئ أو خاص */ } }
  function drop(key) { try { localStorage.removeItem(key); } catch (e) { /* تجاهل */ } }
  function token() { return read(TOKEN_KEY, '') || ''; }
  function cachedUser() {
    try { var u = JSON.parse(read(USER_KEY, 'null')); return u && u.phone ? u : null; } catch (e) { return null; }
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) { return Number(n || 0).toLocaleString('en-US'); }
  function toast(msg) { if (typeof window.showToast === 'function') window.showToast(msg); else console.log('[مناسباتك]', msg); }
  function sheet(title, html) { if (typeof window.openModal === 'function') window.openModal(title, html); }
  function closeSheet() { if (typeof window.closeModal === 'function') window.closeModal(); }
  function go(id) { if (typeof window.go === 'function') window.go(id); }
  function rawGo(id) { return legacyGo.call(window, id); }

  var legacyGo = window.go || function () {};

  /* ───────────────────────── التحقق من الجلسة ───────────────────────── */

  var sessionCache = { at: 0, user: null, token: '' };

  /** يتحقق من الدور من الخادم (ويحدّث الذاكرة المحلية). بلا رمز → null. */
  function myRole() {
    var t = token();
    if (!t) return Promise.resolve(null);
    if (sessionCache.token === t && Date.now() - sessionCache.at < 60000) return Promise.resolve(sessionCache.user);
    return fetch(BASE + '/api/auth/me', { headers: { Authorization: 'Bearer ' + t }, cache: 'no-store' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        var user = data && data.user ? data.user : null;
        if (user) { write(USER_KEY, JSON.stringify(user)); } else { drop(TOKEN_KEY); drop(USER_KEY); }
        sessionCache = { at: Date.now(), user: user, token: user ? t : '' };
        return user;
      })
      .catch(function () { return null; });
  }

  /* ───────────────────────── حارس اللوحات ───────────────────────── */

  function partnerSheet(panel) {
    var titles = { admin: 'لوحة إدارة المنصة', owner: 'بوابة أصحاب الصالات', provider: 'لوحة مقدم الخدمة' };
    var title = titles[panel] || 'دخول الشركاء';
    sheet('دخول الشركاء',
      '<p class="muted" style="font-size:12px;line-height:1.9">' + esc(title) + ' صارت في صفحة دخول مستقلة للشركاء.</p>' +
      '<a class="primary full" style="display:block;text-align:center;text-decoration:none;margin-top:12px" href="' + PORTAL + '">فتح صفحة دخول الشركاء</a>' +
      '<p class="muted" style="font-size:10px;line-height:1.8;margin-top:10px">حساب العميل ما يفتح لوحات الشركاء — لو عندك حساب صالة أو مزوّد، ادخل من الصفحة نفسها.</p>');
  }
  window.eyhPartnerSheet = partnerSheet;

  function openPanel(panel) {
    myRole().then(function (user) {
      var allowed = Boolean(user) && (user.role === panel || (panel !== 'admin' && user.role === 'admin'));
      if (!allowed) {
        if (EMBED) { postToPortal('eyh:portal-denied'); return; }
        toast('هذه اللوحة لحسابات الشركاء فقط');
        partnerSheet(panel);
        return;
      }
      if (panel === 'owner' && typeof window.renderOwner === 'function') { rawGo('owner'); window.renderOwner(); return; }
      if (panel === 'provider' && typeof window.eyhRenderProvider === 'function') { rawGo('provider'); window.eyhRenderProvider('overview'); return; }
      if (panel === 'admin' && typeof window.renderAdmin === 'function') { rawGo('admin'); window.renderAdmin(); return; }
      rawGo(panel);
    });
  }

  /* go() المحصّن: لوحات الشركاء تمر بالحارس، وبقية الشاشات زي ما هي. */
  window.go = function (id) {
    if (PANELS[id]) {
      // التطبيق العادي ما يرسم أي لوحة: البوابة /portal هي المدخل الوحيد.
      if (EMBED) return openPanel(id);
      partnerSheet(id);
      return;
    }
    if (EMBED) {
      // داخل البوابة ما فيه شاشات عميل: «خروج/رجوع» في اللوحة ترجّع للبوابة.
      if (id === 'profile' || id === 'home') postToPortal('eyh:portal-logout');
      return;
    }
    var out = legacyGo.apply(this, arguments);
    if (id === 'favorites') renderFavorites();
    if (id === 'account') renderAccount();
    if (id === 'venueDetail') decorateDetail();
    if (id === 'profile') refreshProfileIdentity();
    return out;
  };

  /* أزرار اللوحات القديمة (دخول برمز تجريبي) ما عاد لها وجود: كلها توصل لصفحة الشركاء. */
  window.openAdminLogin = function () { partnerSheet('admin'); };
  window.openOwnerLogin = function () { partnerSheet('owner'); };
  window.openProviderLogin = function () { partnerSheet('provider'); };

  /* ورقة تسجيل الدخول: سطر خفيف واحد لدخول الشركاء — لا شيء غيره في واجهة العميل. */
  var legacyLogin = window.openLogin;
  window.openLogin = function () {
    var out = legacyLogin ? legacyLogin.apply(window, arguments) : undefined;
    var body = document.getElementById('modalBody');
    if (body && !body.querySelector('.eyh-partner-line')) {
      var line = document.createElement('p');
      line.className = 'eyh-partner-line muted';
      line.style.cssText = 'font-size:11px;text-align:center;margin:14px 0 0;line-height:1.9';
      line.innerHTML = 'صاحب صالة أو مزوّد خدمة؟ <a href="' + PORTAL + '" style="color:var(--coral2);font-weight:800;text-decoration:underline">دخول الشركاء</a>';
      body.appendChild(line);
    }
    return out;
  };

  /* ───────────────────────── المفضلة ───────────────────────── */

  function favs() {
    try {
      var list = JSON.parse(read(FAV_KEY, '[]'));
      return Array.isArray(list) ? list.map(Number).filter(Boolean) : [];
    } catch (e) { return []; }
  }
  function saveFavs(list) { write(FAV_KEY, JSON.stringify(list.filter(function (v, i, a) { return a.indexOf(v) === i; }))); }
  function isFav(id) { return favs().indexOf(Number(id)) !== -1; }

  window.eyhToggleFav = function (id) {
    id = Number(id);
    if (!id) return;
    var list = favs();
    var at = list.indexOf(id);
    if (at === -1) { list.push(id); toast('انحفظت في المفضلة'); }
    else { list.splice(at, 1); toast('انشالت من المفضلة'); }
    saveFavs(list);
    decorateDetail();
    if (document.getElementById('favorites') && document.getElementById('favorites').classList.contains('active')) renderFavorites();
  };
  window.eyhIsFav = isFav;

  function hallList() {
    if (typeof window.halls !== 'undefined' && Array.isArray(window.halls) && window.halls.length) return Promise.resolve(window.halls);
    return fetch(BASE + '/api/halls', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : { halls: [] }; })
      .then(function (d) {
        return (d.halls || []).map(function (h) {
          return {
            id: h.id, name: h.name, area: h.area, capacity: h.capacity,
            price: Number(h.price_from || h.price || 0), rating: Number(h.rating || 0),
            tag: h.tag || 'صالة مناسبات', image: h.cover_url || h.image || '',
          };
        });
      })
      .catch(function () { return []; });
  }

  function favCard(h) {
    var id = Number(h.id);
    return '<article class="venue-card"><div class="venue-photo" style="background-image:url(\'' + esc(h.image || '') + '\')">' +
      '<span class="tag">' + esc(h.tag || 'صالة مناسبات') + '</span></div><div class="venue-body">' +
      '<div class="venue-title"><h3>' + esc(h.name) + '</h3><span class="rating">★ ' + esc(h.rating || 0) + '</span></div>' +
      '<div class="venue-meta"><span>⌖ ' + esc(h.area || '') + '</span><span>♧ ' + esc(h.capacity || 0) + ' شخص</span></div>' +
      '<div class="price">' + money(h.price) + ' <small>يبدأ من</small></div>' +
      '<div class="venue-foot"><button class="mini-btn" onclick="openDetail(' + id + ')">التفاصيل</button>' +
      '<button class="mini-btn" onclick="window.eyhToggleFav(' + id + ')">إزالة</button></div></div></article>';
  }

  function renderFavorites() {
    var box = document.getElementById('favList');
    if (!box) return;
    var ids = favs();
    if (!ids.length) {
      box.innerHTML = '<div class="empty" style="grid-column:1/-1"><div class="big">♡</div>ما فيه صالات في المفضلة بعد.<br>' +
        '<button class="primary" style="margin-top:14px" onclick="go(\'explore\')">استكشف الصالات</button></div>';
      return;
    }
    box.innerHTML = '<div class="empty" style="grid-column:1/-1;padding:18px">…نحمّل مفضلتك</div>';
    hallList().then(function (all) {
      var found = ids.map(function (id) {
        return all.filter(function (h) { return Number(h.id) === id; })[0];
      }).filter(Boolean);
      var missing = ids.length - found.length;
      box.innerHTML = found.length
        ? found.map(favCard).join('') + (missing > 0 ? '<p class="muted" style="grid-column:1/-1;font-size:11px;text-align:center">' + missing + ' صالة انشالت من المنصة.</p>' : '')
        : '<div class="empty" style="grid-column:1/-1"><div class="big">♡</div>الصالات المحفوظة ما صارت متاحة.<br>' +
          '<button class="primary" style="margin-top:14px" onclick="go(\'explore\')">استكشف بدائل</button></div>';
    });
  }

  /* زر المفضلة في شاشة تفاصيل الصالة (يُضاف مرة واحدة بعد الرسم). */
  function decorateDetail() {
    var host = document.querySelector('#venueDetail .detail-info');
    if (!host || host.querySelector('.eyh-fav-btn')) return;
    var btn = host.querySelector('h1');
    if (!btn) return;
    var id = null;
    try {
      var name = btn.textContent.trim();
      var all = Array.isArray(window.halls) ? window.halls : [];
      var hit = all.filter(function (h) { return String(h.name).trim() === name; })[0];
      if (hit) id = Number(hit.id);
    } catch (e) { id = null; }
    if (!id) return;
    var b = document.createElement('button');
    b.className = 'eyh-fav-btn mini-btn';
    b.style.cssText = 'margin-top:12px;width:100%;padding:11px';
    b.textContent = isFav(id) ? '♥ محفوظة في المفضلة' : '♡ احفظ في المفضلة';
    b.onclick = function () { window.eyhToggleFav(id); };
    host.appendChild(b);
  }

  /* ───────────────────────── بياناتي ───────────────────────── */

  function roleLabel(role) {
    return { customer: 'عميل', owner: 'صاحب صالة', provider: 'مقدّم خدمة', admin: 'إدارة المنصة' }[role] || 'عميل';
  }

  function renderAccount() {
    var box = document.getElementById('accountBody');
    if (!box) return;
    var user = cachedUser();
    if (!user) {
      box.innerHTML = '<div class="empty"><div class="big">♙</div>سجّل دخولك عشان تشوف بياناتك.<br>' +
        '<button class="primary" style="margin-top:14px" onclick="window.openLogin()">تسجيل الدخول</button></div>';
      return;
    }
    var since = user.created_at ? String(user.created_at).slice(0, 10) : '—';
    box.innerHTML =
      '<div class="section-card"><h3>معلومات الحساب</h3>' +
      '<div class="menu-row" style="border-bottom:1px solid var(--line);padding:12px 0"><span>الاسم</span><b id="acctName">' + esc(user.name) + '</b></div>' +
      '<div class="menu-row" style="border-bottom:1px solid var(--line);padding:12px 0"><span>رقم الجوال</span><b dir="ltr">' + esc(user.phone) + '</b></div>' +
      '<div class="menu-row" style="border-bottom:1px solid var(--line);padding:12px 0"><span>نوع الحساب</span><b>' + esc(roleLabel(user.role)) + '</b></div>' +
      '<div class="menu-row" style="padding:12px 0"><span>عضو من</span><b dir="ltr">' + esc(since) + '</b></div></div>' +
      '<div class="form-card" style="margin-top:13px"><div class="field"><label>تعديل الاسم</label>' +
      '<input id="acctNameInput" value="' + esc(user.name) + '" placeholder="اسمك الكامل"></div>' +
      '<button class="primary full" onclick="window.eyhSaveName()">حفظ الاسم</button></div>' +
      '<button class="pill" style="width:100%;margin-top:12px" onclick="window.eyhLogout()">تسجيل الخروج</button>' +
      '<div class="notice">رقم الجوال ما يتغيّر من هنا — تواصل مع إدارة المنصة لو احتجت تغييره. رمزك السري ما يظهر أبداً في الشاشة.</div>';
  }

  window.eyhSaveName = function () {
    var input = document.getElementById('acctNameInput');
    var name = input ? String(input.value || '').trim() : '';
    if (name.length < 2) { toast('اكتب اسمك كامل'); return; }
    fetch(BASE + '/api/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
      body: JSON.stringify({ name: name }),
    }).then(function (res) {
      return res.json().then(function (data) { return { ok: res.ok, data: data }; });
    }).then(function (out) {
      if (!out.ok) throw new Error((out.data && out.data.error) || 'ما قدرنا نحفظ الاسم');
      write(USER_KEY, JSON.stringify(out.data.user));
      if (typeof window.profile !== 'undefined' && window.profile) window.profile.name = out.data.user.name;
      renderAccount();
      if (typeof window.renderProfile === 'function') window.renderProfile();
      toast('اتحفظ اسمك');
    }).catch(function (err) {
      toast(err.message || 'ما قدرنا نحفظ الاسم');
    });
  };

  /* بعد تسجيل الدخول والخروج: نحدّث هوية شاشة «حسابي» والجلسة المخزّنة. */
  function refreshProfileIdentity() {
    myRole().then(function () { if (typeof window.renderProfile === 'function') window.renderProfile(); });
  }

  var legacyLogout = window.eyhLogout;
  window.eyhLogout = function () {
    sessionCache = { at: 0, user: null, token: '' };
    var out = legacyLogout ? legacyLogout.apply(window, arguments) : null;
    drop(TOKEN_KEY); drop(USER_KEY);
    if (typeof window.renderProfile === 'function') window.renderProfile();
    go('home');
    return out;
  };

  /* ───────────────────────── روابط الدخول من خارج التطبيق ───────────────────────── */

  function query(name) {
    try {
      var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(location.search || '');
      return m ? decodeURIComponent(m[1]) : '';
    } catch (e) { return ''; }
  }

  function cleanQuery() {
    try {
      if (window.history && history.replaceState && location.search) {
        history.replaceState(null, '', location.pathname + location.hash);
      }
    } catch (e) { /* تجاهل */ }
  }

  function boot() {
    if (EMBED) {
      // إطار البوابة: اللوحة فقط، والتحقق من الدور من الخادم قبل الرسم.
      openPanel(EMBED);
      return;
    }
    var panel = query('panel');
    if (panel) {
      // روابط قديمة (?panel=…): اللوحات ما تُفتح داخل التطبيق — نحوّل للبوابة.
      location.replace(PORTAL);
      return;
    }
    var join = query('join');
    if (join) {
      cleanQuery();
      if (join === 'hall' && typeof window.openHallRequest === 'function') return window.openHallRequest();
      if (join === 'provider' && typeof window.eyhApply === 'function') return window.eyhApply('provider');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 0); });
  else setTimeout(boot, 0);

  window.eyhCustomerLayer = {
    favs: favs,
    renderFavorites: renderFavorites,
    renderAccount: renderAccount,
    openPanel: openPanel,
    portalUrl: PORTAL,
  };
})();

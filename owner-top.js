/* «مناسباتك» — أعلى لوحة صاحب الصالة:
   ١) حجوزات اليوم  ٢) ملخص الأسبوع جاهز للإرسال  ٣) رابط صالتي + QR.
   باقي اللوحة (الحجوزات/التقويم/الإحصاءات/الخدمات/الصور/البيانات) ينطوي تحتها. */
(function () {
  'use strict';

  var SLOTS = { morning: 'صباحي', evening: 'مسائي', full: 'يوم كامل' };
  var DEPOSITS = { none: 'بدون عربون', due: 'عربون مستحق', sent: 'عربون مُرسل', paid: 'عربون مستلم', refunded: 'عربون مُرجّع' };
  var mounted = false;

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function base() { return (window.eyhApi && window.eyhApi.base) || ''; }
  function token() { try { return localStorage.getItem('eyh_token') || ''; } catch (e) { return ''; } }
  function say(msg) {
    if (typeof window.showToast === 'function') window.showToast(msg);
    else if (typeof toast === 'function') toast(msg);
    else alert(msg);
  }
  function call(path) {
    return fetch(base() + path, { headers: { authorization: 'Bearer ' + token(), Accept: 'application/json' } })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) { var e = new Error(j.error || 'ما قدرنا نجيب البيانات'); e.status = r.status; throw e; }
          return j;
        });
      });
  }
  function money(n) { return Number(n || 0).toLocaleString('en-US'); }
  function yemenToday() { return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10); }
  function waLink(phone, text) {
    var d = String(phone || '').replace(/\D/g, '');
    if (!d) return '';
    var intl = d.indexOf('967') === 0 ? d : '967' + d.replace(/^0/, '');
    return 'https://wa.me/' + intl + (text ? '?text=' + encodeURIComponent(text) : '');
  }
  function currentHallId() {
    var sel = document.getElementById('ownerHallSelect');
    if (sel && sel.value) return Number(sel.value);
    try {
      var stored = Number(localStorage.getItem('eyh_active_owner'));
      if (stored) return stored;
    } catch (e) { /* تجاهل */ }
    var halls = window.halls || [];
    return halls.length ? Number(halls[0].id) : 0;
  }
  function hallOf(id) {
    return (window.halls || []).filter(function (h) { return Number(h.id) === Number(id); })[0] || null;
  }

  /* ─────────────── ١) حجوزات اليوم ─────────────── */
  function todayCard(hallId, data) {
    var today = yemenToday();
    var rows = (data.bookings || []).filter(function (b) {
      return Number(b.hall_id) === Number(hallId) && String(b.date).slice(0, 10) === today && b.status !== 'cancelled';
    });
    var body;
    if (!rows.length) {
      var upcoming = (data.bookings || [])
        .filter(function (b) { return Number(b.hall_id) === Number(hallId) && String(b.date).slice(0, 10) > today && b.status !== 'cancelled'; })
        .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); })[0];
      body = '<div class="eyh-today-empty">ما فيه حجوزات اليوم' +
        (upcoming ? ' — أقرب حجز ' + esc(String(upcoming.date).slice(0, 10)) + ' لـ ' + esc(upcoming.customer_name || '') : '') + '</div>';
    } else {
      body = rows.map(function (b) {
        var phone = String(b.customer_phone || '');
        var wa = waLink(phone, 'السلام عليكم ' + (b.customer_name || '') + '، بخصوص حجزك اليوم في صالتنا');
        var dep = Number(b.deposit_amount || 0);
        return '<div class="eyh-today-row">' +
          '<div class="eyh-today-main">' +
            '<b>' + esc(b.customer_name || 'عميل') + '</b>' +
            '<span class="eyh-today-meta">' + esc(SLOTS[b.slot] || 'يوم كامل') + ' · ' + esc(b.occasion || b.event_type || 'عرس') +
            (!b.status || b.status === 'requested' ? ' · <b>بانتظار التأكيد</b>' : '') + '</span>' +
            '<span class="eyh-today-dep">' + (dep > 0 ? esc(DEPOSITS[b.deposit_state] || 'عربون') + ' — ' + money(dep) + ' ريال' : 'بدون عربون') + '</span>' +
          '</div>' +
          '<div class="eyh-today-acts">' +
            (phone ? '<a class="eyh-today-btn" href="tel:' + esc(phone) + '">اتصال</a>' : '') +
            (wa ? '<a class="eyh-today-btn wa" href="' + esc(wa) + '" target="_blank" rel="noopener">واتساب</a>' : '') +
          '</div></div>';
      }).join('');
    }
    return '<section class="section-card eyh-owner-card" id="eyhTodayCard">' +
      '<div class="eyh-owner-card-head"><h3>حجوزات اليوم</h3><span class="eyh-owner-count">' + rows.length + '</span></div>' +
      body + '</section>';
  }

  /* ─────────────── ٢) ملخص الأسبوع ─────────────── */
  function weeklyCard(hallId, ownerPhone) {
    return '<section class="section-card eyh-owner-card" id="eyhWeeklyCard">' +
      '<div class="eyh-owner-card-head"><h3>ملخص الأسبوع</h3></div>' +
      '<div id="eyhWeeklyBody"><p class="muted" style="font-size:12px">…جارِ تجهيز الملخص</p></div></section>';
  }

  function paintWeekly(hallId, ownerPhone) {
    var box = document.getElementById('eyhWeeklyBody');
    if (!box) return;
    call('/api/owner/weekly?hall_id=' + hallId).then(function (res) {
      var s = res.summary || {};
      var text = s.text || '';
      var wa = waLink(ownerPhone, text);
      box.innerHTML =
        '<pre class="eyh-weekly-text">' + esc(text) + '</pre>' +
        '<div class="eyh-weekly-acts">' +
          (ownerPhone
            ? '<a class="primary eyh-weekly-send" href="' + esc(wa) + '" target="_blank" rel="noopener">أرسل على واتساب</a>'
            : '<p class="eyh-weekly-note">ما عندك رقم مسجّل في حسابك — أضف رقمك في «بيانات الحساب» ويرجع زر الإرسال.</p>') +
          '<button type="button" class="mini-btn" id="eyhWeeklyCopy">نسخ النص</button>' +
        '</div>' +
        '<p class="eyh-weekly-note">يوصل نفس النص تلقائياً كل صباح أحد لما نوصّل واتساب بزنس — الحين تقدر ترسله بضغطة.</p>';
      var copy = document.getElementById('eyhWeeklyCopy');
      if (copy) copy.addEventListener('click', function () { copyText(text); });
    }).catch(function (err) {
      box.innerHTML = '<p class="eyh-weekly-note">' + esc(err.message || 'ما قدرنا نجيب ملخص الأسبوع') + '</p>';
    });
  }

  /* ─────────────── ٣) رابط صالتي + QR ─────────────── */
  function hallUrl(id) {
    var origin = location.origin && /^https?:/.test(location.origin) ? location.origin : base();
    return origin.replace(/\/+$/, '') + '/?hall=' + id;
  }

  function drawQr(canvas, text) {
    if (!canvas || !window.EyhQR) return false;
    try {
      var qr = window.EyhQR.encode(text);
      var quiet = 2;
      var cells = qr.size + quiet * 2;
      var px = Math.max(4, Math.floor(320 / cells));
      var size = cells * px;
      canvas.width = size;
      canvas.height = size;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fffdfa';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#2a1b20';
      for (var r = 0; r < qr.size; r += 1) {
        for (var c = 0; c < qr.size; c += 1) {
          if (qr.matrix[r][c]) ctx.fillRect((c + quiet) * px, (r + quiet) * px, px, px);
        }
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function linkCard(hall) {
    var url = hallUrl(hall.id);
    return '<section class="section-card eyh-owner-card" id="eyhLinkCard">' +
      '<div class="eyh-owner-card-head"><h3>رابط صالتي</h3></div>' +
      '<div class="eyh-link-box">' +
        '<canvas id="eyhHallQr" class="eyh-qr" width="120" height="120"></canvas>' +
        '<div class="eyh-link-side">' +
          '<code class="eyh-link-url" dir="ltr">' + esc(url) + '</code>' +
          '<p class="eyh-weekly-note">صوّر المرمز وعلّقه على مدخل الصالة — يفتح صفحتك مباشرة.</p>' +
        '</div>' +
      '</div>' +
      '<div class="eyh-weekly-acts">' +
        '<button type="button" class="primary" id="eyhLinkShare">شارك</button>' +
        '<button type="button" class="mini-btn" id="eyhLinkCopy">نسخ الرابط</button>' +
      '</div></section>';
  }

  function copyText(text) {
    var done = function () { say('اننسخ'); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { say(text); });
        return;
      }
    } catch (e) { /* البديل */ }
    var t = document.createElement('textarea');
    t.value = text;
    document.body.appendChild(t);
    t.select();
    try { document.execCommand('copy'); done(); } catch (e) { say(text); }
    t.remove();
  }

  function wireCards(hall, owner) {
    var canvas = document.getElementById('eyhHallQr');
    var url = hallUrl(hall.id);
    if (canvas) drawQr(canvas, url);
    var copy = document.getElementById('eyhLinkCopy');
    if (copy) copy.addEventListener('click', function () { copyText(url); });
    var share = document.getElementById('eyhLinkShare');
    if (share) share.addEventListener('click', function () {
      var payload = { title: 'صالة ' + (hall.name || ''), text: 'شوف صالتي على مناسباتك: ' + (hall.name || ''), url: url };
      if (navigator.share) {
        navigator.share(payload).catch(function () { /* المستخدم أغلق المشاركة */ });
      } else {
        copyText(url);
      }
    });
    paintWeekly(hall.id, owner && owner.phone ? owner.phone : '');
  }

  /* ─────────────── التركيب داخل اللوحة ─────────────── */
  function mount() {
    if (mounted) return;
    var panel = document.getElementById('ownerPanel');
    if (!panel) return;
    if (panel.querySelector('.eyh-owner-top')) return;
    var owner = window.eyhApi && typeof window.eyhApi.user === 'function' ? window.eyhApi.user() : null;
    if (!owner) return;
    var hallId = currentHallId();
    var hall = hallOf(hallId) || { id: hallId, name: '' };
    if (!hallId) return;

    mounted = true;
    var observer = panel.__eyhObs;
    if (observer) observer.disconnect();

    var top = document.createElement('div');
    top.className = 'eyh-owner-top';
    top.innerHTML = todayCard(hallId, { bookings: [] }).replace(
      /<div class="eyh-today-empty">[^<]*<\/div>/,
      '<div class="eyh-today-empty">…جارِ جلب حجوزات اليوم</div>'
    ) + weeklyCard(hallId, owner.phone) + linkCard(hall);

    var rest = document.createElement('details');
    rest.className = 'eyh-owner-rest';
    rest.innerHTML = '<summary>باقي اللوحة — الحجوزات، التقويم، الإحصاءات</summary>';
    var inner = document.createElement('div');
    inner.className = 'eyh-owner-rest-inner';
    while (panel.firstChild) inner.appendChild(panel.firstChild);
    rest.appendChild(inner);

    panel.appendChild(top);
    panel.appendChild(rest);

    wireCards(hall, owner);

    call('/api/bookings/mine?as=owner').then(function (data) {
      var card = document.getElementById('eyhTodayCard');
      if (!card) return;
      var fresh = todayCard(hallId, data);
      card.outerHTML = fresh;
    }).catch(function () {
      var empty = document.querySelector('#eyhTodayCard .eyh-today-empty');
      if (empty) empty.textContent = 'ما قدرنا نجيب حجوزات اليوم — اسحب للتحديث';
    });

    mounted = false;
    observe(panel);
  }

  function observe(panel) {
    if (!window.MutationObserver) return;
    if (panel.__eyhObs) panel.__eyhObs.disconnect();
    var timer = null;
    var obs = new MutationObserver(function () {
      if (panel.querySelector('.eyh-owner-top')) return;
      clearTimeout(timer);
      timer = setTimeout(function () { mount(); }, 250);
    });
    panel.__eyhObs = obs;
    obs.observe(panel, { childList: true });
  }

  function boot() {
    var panel = document.getElementById('ownerPanel');
    if (panel) observe(panel);
    var host = document.getElementById('owner');
    if (host && window.MutationObserver) {
      var t = null;
      var o = new MutationObserver(function () {
        clearTimeout(t);
        t = setTimeout(function () {
          var p = document.getElementById('ownerPanel');
          if (p) { observe(p); mount(); }
        }, 300);
      });
      o.observe(host, { childList: true, subtree: false });
    }
    mount();
  }

  /* رابط مباشر: ?hall=123 يفتح صفحة الصالة (يستخدمه QR) */
  function deepLink() {
    var m = /[?&]hall=(\d+)/.exec(location.search || '');
    if (!m) return;
    var id = Number(m[1]);
    var tries = 0;
    var tick = setInterval(function () {
      tries += 1;
      var list = window.halls || [];
      var found = list.some(function (h) { return Number(h.id) === id; });
      if (typeof window.openDetail === 'function' && found) {
        clearInterval(tick);
        window.openDetail(id);
      } else if (tries === 8 && window.eyhApi && window.eyhApi.refresh) {
        window.eyhApi.refresh(); /* نضمن تحميل الصالات ثم نفتح */
      } else if (tries > 120) {
        clearInterval(tick);
      }
    }, 500);
  }

  window.eyhOwnerTop = { refresh: mount, hallUrl: hallUrl, drawQr: drawQr };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { boot(); deepLink(); });
  } else {
    boot();
    deepLink();
  }
})();

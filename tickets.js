/**
 * tickets.js — «تذاكر الدخول» (QR)
 *
 * متاحة لكل المناسبات؛ مفعّلة افتراضياً للمؤتمر والمعرض والتخرج، واختيارية للعرس والخطوبة وعيد الميلاد.
 *  · لكل ضيف تذكرة على /t/<token> فيها QR موقَّع من الخادم (مو رقم هاتفه).
 *  · «ماسح التذاكر»: كاميرا الجوال (BarcodeDetector أو jsQR)، أو صورة تذكرة،
 *    أو لصق الرمز يدوياً. المسح يتحقق من الخادم ويسجّل «حضر» بوقته.
 *  · المسح الثاني لنفس التذكرة مرفوض برسالة واضحة، وشبكة مقطوعة ما تسجّل شي.
 *  · لوحة الباب: عدد المدعوين والحضور، آخر العمليات، وإحصاء لكل ساعة.
 *  · نفس الماسح يفتحه صاحب الصالة من لوحة الشريك لمناسبات صالته.
 */
(function () {
  'use strict';
  var M = window.MTK;
  if (!M) return;

  var CACHE_KEY = 'mtk_tickets_dash_v1';
  var data = null;
  var busy = false;

  var RESULT = {
    ok: { bg: '#eef7f1', bd: '#cfe6d8', fg: '#225f45', icon: '✓' },
    repeat: { bg: '#fff5e8', bd: '#f2ddbd', fg: '#8a5a16', icon: '↻' },
    foreign: { bg: '#fdeeee', bd: '#f2c9c9', fg: '#a33b3b', icon: '✕' },
    forbidden: { bg: '#fdeeee', bd: '#f2c9c9', fg: '#a33b3b', icon: '✕' },
    expired: { bg: '#f4eeee', bd: '#e4d7d4', fg: '#8b5c56', icon: '⌛' },
    invalid: { bg: '#f4eeee', bd: '#e4d7d4', fg: '#8b5c57', icon: '?' },
    disabled: { bg: '#fff5e8', bd: '#f2ddbd', fg: '#8a5a16', icon: '⏸' },
    offline: { bg: '#fdeeee', bd: '#f2c9c9', fg: '#a33b3b', icon: '⚡' },
  };

  function statusChip(t) {
    if (t.attended) return '<span class="pill" style="font-size:10px;background:#eef7f1;color:#225f45">حضر ' + M.esc(t.attended_time || '') + '</span>';
    if (t.status === 'confirmed') return '<span class="pill" style="font-size:10px;background:#eef3fb;color:#2f5d9b">مؤكد</span>';
    if (t.status === 'declined') return '<span class="pill" style="font-size:10px;background:#f4eeee;color:#8b7b77">اعتذر</span>';
    return '<span class="pill" style="font-size:10px;background:#fff5e8;color:#8a5a16">لم يرد</span>';
  }

  function hourLabel(h) {
    var suffix = h < 12 ? 'ص' : 'م';
    var hh = h % 12 || 12;
    return hh + ' ' + suffix;
  }

  function copyText(text, msg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { M.toast(msg); }, function () { M.toast(text); });
        return;
      }
    } catch (e) { /* البديل */ }
    var t = document.createElement('textarea');
    t.value = text;
    document.body.appendChild(t);
    t.select();
    try { document.execCommand('copy'); M.toast(msg); } catch (e) { M.toast(text.slice(0, 40)); }
    t.remove();
  }

  function attendedText() {
    if (!data) return '';
    var nb = data.notebook || {};
    var rows = (data.tickets || []).filter(function (t) { return t.attended; });
    var lines = [
      'قائمة حضور «' + (nb.title || '') + '»',
      (nb.slot_text ? nb.slot_text + ' · ' : '') + (nb.event_date || ''),
      'المدعوون: ' + (data.counts ? data.counts.invited : 0) + ' · الحضور: ' + rows.length,
      '------------------',
    ];
    rows.forEach(function (t, i) {
      lines.push((i + 1) + '. ' + t.name + ' · ' + (t.attended_time || ''));
    });
    if (!rows.length) lines.push('ما سجّلنا حضور أحد بعد.');
    return lines.join('\n');
  }

  /* ───────────────────────── الشاشة الرئيسية ───────────────────────── */

  function paint(body) {
    if (!M.signedIn()) {
      body.innerHTML = '<div class="empty">سجّل دخولك عشان تفتح تذاكر مناسبتك — لكل ضيف رمز دخول، وعند الباب تمسحه بثانية.</div>' +
        '<button class="primary full" style="margin-top:10px" onclick="window.openLogin()">تسجيل الدخول</button>';
      return;
    }
    if (!data) { body.innerHTML = '<div class="empty">جاري التحميل…</div>'; return; }

    var nb = data.notebook || {};
    var c = data.counts || { invited: 0, attended: 0, remaining: 0, confirmed: 0, attended_people: 0 };
    var on = Boolean(nb.tickets_enabled);

    var head = '<div class="section-card" style="margin-bottom:12px">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px">' +
      '<div style="flex:1"><b style="font-size:14px">' + M.esc(nb.title || 'مناسبتي') + '</b>' +
      '<div class="muted" style="font-size:11px">' + M.esc(nb.occasion || '') + (nb.event_date ? ' · ' + M.esc(M.dateAr(nb.event_date)) : ' · ما فيه تاريخ بعد') + (nb.slot_text ? ' · ' + M.esc(nb.slot_text) : '') + '</div>' +
      (nb.venue ? '<div class="muted" style="font-size:10.5px">' + M.esc(nb.venue) + '</div>' : '') +
      '</div>' +
      '<button id="tkToggle" class="mini-btn" style="flex:0 0 auto;padding:9px 12px;font-size:11px;' + (on ? 'background:#eef7f1;border-color:#cfe6d8;color:#225f45' : '') + '" onclick="window.MTKTickets.toggle()">' +
      (on ? '✓ التذاكر مفعّلة' : 'فعّل التذاكر إذا الدخول بدعوة') + '</button>' +
      '</div>' +
      (on
        ? '<div class="muted" style="font-size:10.5px;margin-top:8px">تنتهي التذاكر بعد ' + M.esc(nb.expires_on ? M.dateAr(nb.expires_on) : '') + ' — مرة واحدة لكل تذكرة.</div>'
        : '<div class="muted" style="font-size:10.5px;margin-top:8px">فعّل التذاكر إذا الدخول بدعوة — لكل ضيف يطلع رمز QR على رابط تذكرته.</div>') +
      '</div>';

    if (!on) {
      body.innerHTML = head +
        '<div class="section-card" style="text-align:center">' +
        '<div style="font-size:30px;line-height:1">🎟️</div>' +
        '<b style="display:block;margin-top:6px;font-size:13px">تذاكر دخول بـ QR</b>' +
        '<div class="muted" style="font-size:11.5px;margin:6px 0 10px">مناسبة عليها تحقق عند الباب؟ كل ضيف ياخذ تذكرة برمزه، وتمسحها عند الدخول من جوالك — والمسح الثاني مرفوض.</div>' +
        '<button class="primary full" onclick="window.MTKTickets.toggle()">فعّل تذاكر الدخول</button>' +
        '<div class="muted" style="font-size:10px;margin-top:8px">' + c.invited + ' ضيف في قائمتك — تطلع تذكرتهم فوراً.</div>' +
        '</div>';
      return;
    }

    var stats = '<div class="section-card" style="margin-bottom:12px">' +
      '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;text-align:center">' +
      '<div><div class="muted" style="font-size:10px">المدعوون</div><b style="font-size:17px">' + c.invited + '</b></div>' +
      '<div><div class="muted" style="font-size:10px">الحضور</div><b style="font-size:17px;color:#225f45">' + c.attended + '</b></div>' +
      '<div><div class="muted" style="font-size:10px">الباقي</div><b style="font-size:17px;color:#a06a12">' + c.remaining + '</b></div>' +
      '</div>' +
      '<div style="height:8px;background:#f4e7e2;border-radius:999px;overflow:hidden;margin:10px 0 4px">' +
      '<i style="display:block;height:100%;width:' + (c.invited ? Math.round((c.attended / c.invited) * 100) : 0) + '%;background:linear-gradient(90deg,#2f7d5b,#63b98c)"></i></div>' +
      '<div class="muted" style="font-size:10px;text-align:center">' + (c.attended_people || 0) + ' شخص دخلوا (مع المرافقين)</div>' +
      '<button class="primary full" style="margin-top:10px" onclick="window.MTKTickets.openScanner()">📷 افتح ماسح التذاكر</button>' +
      '<div style="display:flex;gap:6px;margin-top:8px">' +
      '<button class="mini-btn" style="flex:1;padding:9px;font-size:11px" onclick="window.MTKTickets.copyList()">نسخ قائمة الحضور</button>' +
      '<button class="mini-btn" style="flex:1;padding:9px;font-size:11px" onclick="window.MTKTickets.reload()">تحديث</button>' +
      '</div>' +
      '</div>';

    var hourly = (data.hourly || []);
    var maxN = hourly.reduce(function (m, h) { return Math.max(m, h.count); }, 0);
    var hourlyHtml = hourly.length
      ? '<div class="section-card" style="margin-bottom:12px"><b style="font-size:12.5px">الحضور بالساعة</b>' +
        '<div style="display:flex;align-items:flex-end;gap:6px;height:74px;margin-top:10px">' +
        hourly.map(function (h) {
          var hh = Math.max(6, Math.round((h.count / (maxN || 1)) * 66));
          return '<div style="flex:1;text-align:center">' +
            '<b style="font-size:10px;color:#a8455a">' + h.count + '</b>' +
            '<div style="height:' + hh + 'px;background:linear-gradient(180deg,#c85d70,#8a324f);border-radius:6px;margin:2px 0"></div>' +
            '<span class="muted" style="font-size:9px">' + hourLabel(h.hour) + '</span></div>';
        }).join('') + '</div></div>'
      : '';

    var recent = (data.recent || []).slice(0, 8);
    var recentHtml = '<div class="section-card" style="margin-bottom:12px"><b style="font-size:12.5px">آخر عمليات المسح</b>' +
      (recent.length
        ? '<div style="margin-top:8px">' + recent.map(function (r) {
          var st = RESULT[r.result] || RESULT.invalid;
          var label = r.result === 'ok' ? 'دخل' : r.result === 'repeat' ? 'مكرر' : r.result === 'foreign' ? 'مناسبة ثانية' : r.result === 'forbidden' ? 'بلا صلاحية' : r.result === 'expired' ? 'منتهية' : r.result === 'disabled' ? 'موقوفة' : 'غير صالحة';
          return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--line)">' +
            '<div style="flex:1;min-width:0"><b style="font-size:11.5px">' + M.esc(r.guest_name || '—') + '</b>' +
            '<div class="muted" style="font-size:9.5px">' + M.esc(r.time || '') + '</div></div>' +
            '<span class="pill" style="font-size:9.5px;background:' + st.bg + ';color:' + st.fg + '">' + label + '</span></div>';
        }).join('') + '</div>'
        : '<div class="muted" style="font-size:11px;margin-top:6px">ما مسحت أي تذكرة بعد.</div>') +
      '</div>';

    var list = (data.tickets || []);
    var listHtml = '<div class="section-card"><b style="font-size:12.5px">تذاكر الضيوف</b>' +
      '<div class="muted" style="font-size:10px;margin:4px 0 8px">اضغط «تذكرة» لتفتح صفحتها وترسلها للضيف — تعمل بدون تسجيل دخول.</div>' +
      (list.length ? list.map(function (t) {
        return '<div style="border:1px solid var(--line);border-radius:14px;padding:9px 10px;margin-bottom:8px">' +
          '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center">' +
          '<div style="flex:1;min-width:0"><b style="font-size:12px">' + M.esc(t.name) + '</b>' +
          '<div class="muted" style="font-size:10px">' + (t.headcount > 1 ? t.headcount + ' أشخاص' : 'شخص واحد') + '</div></div>' +
          statusChip(t) + '</div>' +
          '<div style="display:flex;gap:6px;margin-top:7px">' +
          (t.url ? '<a class="mini-btn" style="flex:1;padding:8px;font-size:11px;text-align:center;text-decoration:none" href="' + M.esc(t.url) + '" target="_blank" rel="noopener">تذكرة</a>' : '') +
          (t.url ? '<button class="mini-btn" style="flex:1;padding:8px;font-size:11px" onclick="window.MTKTickets.copyTicket(' + t.id + ')">نسخ الرابط</button>' : '') +
          '</div></div>';
      }).join('') : '<div class="empty">ما فيه ضيوف بعد — أضفهم من «دعوة الضيوف» وتطلع تذكرتهم هنا.</div>') +
      '</div>';

    body.innerHTML = head + stats + hourlyHtml + recentHtml + listHtml;
  }

  function render() {
    var body = document.getElementById('ticketsBody');
    if (!body) return;
    if (!M.signedIn()) { paint(body); return; }
    if (data) paint(body); else body.innerHTML = '<div class="empty">جاري التحميل…</div>';
    M.call('/api/tickets').then(function (d) {
      data = d;
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(d)); } catch (e) { /* ممتلئ */ }
      paint(body);
    }).catch(function (e) {
      var cached = null;
      try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch (x) { cached = null; }
      if (cached && cached.notebook) {
        data = cached;
        paint(body);
        M.toast('الشبكة مقطوعة — القائمة آخر نسخة محفوظة، والمسح ما يسجّل بلا اتصال');
      } else {
        body.innerHTML = '<div class="empty">' + M.esc(e.message || 'ما وصلنا للخادم') + '</div>';
      }
    });
  }

  window.MTKTickets = {
    render: render,
    reload: render,
    copyList: function () { copyText(attendedText(), 'اننسخت قائمة الحضور'); },
    copyTicket: function (id) {
      var t = ((data && data.tickets) || []).filter(function (x) { return Number(x.id) === Number(id); })[0];
      if (t && t.url) copyText(t.url, 'اننسخ رابط تذكرة ' + t.name);
    },
    toggle: function () {
      if (busy) return;
      var on = Boolean(data && data.notebook && data.notebook.tickets_enabled);
      var btn = document.getElementById('tkToggle');
      busy = true;
      if (btn) { btn.disabled = true; btn.textContent = '…'; }
      M.call('/api/tickets/settings', { method: 'PATCH', body: { enabled: !on } })
        .then(function (d) {
          data = d;
          M.toast(d.message || (on ? 'تم الإيقاف' : 'تم التفعيل'));
          render();
        })
        .catch(function (e) { M.toast(e.message); })
        .then(function () { busy = false; if (btn) btn.disabled = false; render(); });
    },
    openScanner: function (notebookId, title) { openScanner(notebookId || (data && data.notebook && data.notebook.id), title || (data && data.notebook && data.notebook.title)); },
    onScanned: function () { render(); },
  };

  /* ───────────────────────── الماسح ───────────────────────── */

  var scanner = null;

  function scannerHtml(title) {
    return '<div id="tkScanWrap" style="position:fixed;inset:0;z-index:9999;background:#14100f;color:#fff;display:flex;flex-direction:column;font-family:inherit">' +
      '<div style="display:flex;align-items:center;gap:10px;padding:12px 14px;background:#1d1715">' +
      '<button id="tkScanClose" style="background:#2a2220;border:0;color:#fff;border-radius:12px;padding:8px 12px;font:inherit;font-size:12px">إغلاق</button>' +
      '<div style="flex:1;text-align:center"><b style="font-size:13px">ماسح التذاكر</b><div id="tkScanTitle" style="font-size:10px;color:#c9b6ad"></div></div>' +
      '<div style="width:52px"></div>' +
      '</div>' +
      '<div style="flex:1;position:relative;overflow:hidden;background:#000">' +
      '<video id="tkScanVideo" playsinline muted style="width:100%;height:100%;object-fit:cover"></video>' +
      '<div id="tkScanFrame" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none">' +
      '<div style="width:66%;aspect-ratio:1/1;border:2px solid rgba(255,255,255,.75);border-radius:22px;box-shadow:0 0 0 9999px rgba(0,0,0,.35)"></div>' +
      '</div>' +
      '<div id="tkScanHint" style="position:absolute;bottom:10px;left:0;right:0;text-align:center;font-size:11px;color:#e6d9d3;text-shadow:0 1px 4px #000">وجّه الكاميرا على رمز التذكرة</div>' +
      '</div>' +
      '<div id="tkScanResult" style="padding:12px 14px 6px;min-height:64px"></div>' +
      '<div style="padding:0 14px 10px">' +
      '<div style="display:flex;gap:6px">' +
      '<button id="tkScanImage" style="flex:1;background:#2a2220;border:0;color:#fff;border-radius:12px;padding:11px;font:inherit;font-size:11.5px">صورة QR من الجهاز</button>' +
      '<button id="tkScanManual" style="flex:1;background:#2a2220;border:0;color:#fff;border-radius:12px;padding:11px;font:inherit;font-size:11.5px">إدخال الرمز يدوياً</button>' +
      '</div>' +
      '<div id="tkScanManualBox" style="display:none;margin-top:8px">' +
      '<input id="tkScanCode" placeholder="MTK1.xxxxx.xxxxx" dir="ltr" style="width:100%;border-radius:12px;border:1px solid #3a2f2c;background:#211a18;color:#fff;padding:11px;font-size:11px;font-family:ui-monospace,monospace">' +
      '<button id="tkScanGo" style="width:100%;margin-top:6px;background:#c85d70;border:0;color:#fff;border-radius:12px;padding:11px;font:inherit;font-size:12px;font-weight:700">تحقق من التذكرة</button>' +
      '</div>' +
      '<input id="tkScanFile" type="file" accept="image/*" style="display:none">' +
      '<div style="text-align:center;font-size:9.5px;color:#8c7b75;padding:9px 0 6px;line-height:1.6">ما يطلع من جوالك غير رمز التذكرة نفسه — بلا أسماء ولا أرقام.</div>' +
      '</div>' +
      '</div>';
  }

  function openScanner(notebookId, title) {
    if (!M.signedIn()) { M.login(); return; }
    closeScanner();
    var wrap = document.createElement('div');
    wrap.innerHTML = scannerHtml(title);
    document.body.appendChild(wrap.firstChild);
    scanner = {
      notebookId: notebookId || null,
      stream: null,
      raf: null,
      detector: null,
      lastToken: '',
      lastAt: 0,
      stopped: false,
      busy: false,
    };
    var t = document.getElementById('tkScanTitle');
    if (t) t.textContent = title || '';
    document.getElementById('tkScanClose').addEventListener('click', closeScanner);
    document.getElementById('tkScanImage').addEventListener('click', function () {
      var f = document.getElementById('tkScanFile');
      if (f) f.click();
    });
    document.getElementById('tkScanFile').addEventListener('change', onFilePicked);
    document.getElementById('tkScanManual').addEventListener('click', function () {
      var box = document.getElementById('tkScanManualBox');
      if (box) box.style.display = box.style.display === 'none' ? 'block' : 'none';
      var inp = document.getElementById('tkScanCode');
      if (inp) inp.focus();
    });
    document.getElementById('tkScanGo').addEventListener('click', function () {
      var inp = document.getElementById('tkScanCode');
      submitToken(inp ? inp.value : '');
    });
    startCamera();
  }

  function closeScanner() {
    if (scanner) {
      scanner.stopped = true;
      if (scanner.raf) cancelAnimationFrame(scanner.raf);
      try { if (scanner.stream) scanner.stream.getTracks().forEach(function (tr) { tr.stop(); }); } catch (e) { /* تجاهل */ }
    }
    var wrap = document.getElementById('tkScanWrap');
    if (wrap) wrap.remove();
    scanner = null;
    if (window.MTKTickets && window.MTKTickets.onScanned) window.MTKTickets.onScanned();
  }

  function setResult(kind, title, sub) {
    var box = document.getElementById('tkScanResult');
    if (!box) return;
    var st = RESULT[kind] || RESULT.invalid;
    box.innerHTML = '<div style="background:' + st.bg + ';border:1px solid ' + st.bd + ';color:' + st.fg + ';border-radius:14px;padding:11px 12px">' +
      '<b style="font-size:12.5px">' + st.icon + ' ' + M.esc(title) + '</b>' +
      (sub ? '<div style="font-size:10.5px;margin-top:3px;line-height:1.6">' + M.esc(sub) + '</div>' : '') +
      '</div>';
    if (kind === 'ok' && navigator.vibrate) { try { navigator.vibrate(60); } catch (e) { /* تجاهل */ } }
  }

  function startCamera() {
    var video = document.getElementById('tkScanVideo');
    var hint = document.getElementById('tkScanHint');
    if (!video || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (hint) hint.textContent = 'الكاميرا ما تفتح في هذا المتصفح — استخدم صورة QR أو الصق الرمز';
      return;
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then(function (stream) {
        if (!scanner || scanner.stopped) {
          stream.getTracks().forEach(function (tr) { tr.stop(); });
          return;
        }
        scanner.stream = stream;
        video.srcObject = stream;
        video.play().catch(function () { /* تجاهل */ });
        if (hint) hint.textContent = 'وجّه الكاميرا على رمز التذكرة';
        loop();
      })
      .catch(function (err) {
        if (hint) hint.textContent = (err && err.name === 'NotAllowedError')
          ? 'إذن الكاميرا مرفوض — اسمح به من المتصفح، أو استخدم صورة QR'
          : 'ما قدرنا نفتح الكاميرا — استخدم صورة QR أو الصق الرمز';
      });
  }

  function loop() {
    if (!scanner || scanner.stopped) return;
    var video = document.getElementById('tkScanVideo');
    if (!video || !video.videoWidth) { scanner.raf = requestAnimationFrame(function () { setTimeout(loop, 200); }); return; }

    var w = video.videoWidth;
    var h = video.videoHeight;
    var canvas = scanner.canvas || (scanner.canvas = document.createElement('canvas'));
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(video, 0, 0, w, h);

    var finish = function (text) {
      if (text) submitToken(text);
      setTimeout(loop, 260);
    };

    if (window.BarcodeDetector) {
      if (!scanner.detector) {
        try { scanner.detector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { scanner.detector = null; }
      }
      if (scanner.detector) {
        scanner.detector.detect(canvas)
          .then(function (codes) { finish(codes && codes.length ? codes[0].rawValue : ''); })
          .catch(function () { finish(jsqrDecode(canvas)); });
        return;
      }
    }
    finish(jsqrDecode(canvas));
  }

  function jsqrDecode(canvas) {
    if (!window.jsQR) return '';
    try {
      var ctx = canvas.getContext('2d', { willReadFrequently: true });
      var img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      var out = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
      return out && out.data ? out.data : '';
    } catch (e) { return ''; }
  }

  function onFilePicked(ev) {
    var file = ev && ev.target && ev.target.files && ev.target.files[0];
    if (!file) return;
    var img = new Image();
    var url = URL.createObjectURL(file);
    img.onload = function () {
      var canvas = document.createElement('canvas');
      var max = 1200;
      var scale = Math.min(1, max / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      var text = jsqrDecode(canvas);
      URL.revokeObjectURL(url);
      if (!text) { setResult('invalid', 'ما لقينا رمز QR في الصورة', 'جرّب صورة أوضح، أو الصق الرمز يدوياً'); return; }
      submitToken(text);
    };
    img.onerror = function () { URL.revokeObjectURL(url); setResult('invalid', 'ما قدرنا نفتح الصورة', ''); };
    img.src = url;
  }

  /** إرسال الرمز للخادم: التحقق والحضور في مكان واحد، والرد يحدد الرسالة. */
  function submitToken(raw) {
    var token = String(raw || '').trim();
    if (!token) return;
    if (!scanner || scanner.busy) return;
    var now = Date.now();
    if (token === scanner.lastToken && now - scanner.lastAt < 3500) return;
    scanner.lastToken = token;
    scanner.lastAt = now;
    scanner.busy = true;
    var body = { token: token };
    if (scanner.notebookId) body.notebook_id = scanner.notebookId;

    M.call('/api/tickets/scan', { method: 'POST', body: body })
      .then(function (r) {
        var sub = r.counts ? ('الحضور: ' + r.counts.attended + ' من ' + r.counts.invited) : '';
        setResult('ok', r.message || 'تم تسجيل الحضور', (r.attended_time ? r.attended_time + ' · ' : '') + sub);
      })
      .catch(function (e) {
        var code = (e.data && (e.data.code || e.data.result)) || 'invalid';
        if (e.status === 0 || !navigator.onLine) {
          setResult('offline', 'الشبكة مقطوعة — ما سجّلنا الحضور', 'جرّب مرة ثانية بعد ما يرجع الاتصال');
          return;
        }
        var sub = '';
        if (code === 'repeat' && e.data && e.data.attended_time) sub = 'سُجل حضوره ' + e.data.attended_time;
        if (code === 'forbidden') sub = 'الحساب هذا ما يدير هذه المناسبة';
        if (code === 'foreign') sub = 'التذكرة تخص مناسبة ثانية';
        if (code === 'expired') sub = 'انتهت مدة التذكرة (بعد يوم من المناسبة)';
        setResult(code, e.message || 'التذكرة غير صالحة', sub);
      })
      .then(function () { scanner.busy = false; });
  }

  /* ───────────────────────── لوحة صاحب الصالة ───────────────────────── */

  function ownerCard() {
    if (!M.signedIn() || M.role() !== 'owner') return;
    M.call('/api/tickets/occasions').then(function (d) {
      var list = (d && d.occasions) || [];
      if (!list.length) return;
      var html = '<b style="font-size:13px">🎟️ ماسح تذاكر المناسبات</b>' +
        '<div class="muted" style="font-size:10.5px;margin:4px 0 8px">مناسبات صالتك اللي عليها تذاكر دخول — امسح تذكرة الضيف عند الباب.</div>' +
        list.slice(0, 6).map(function (o) {
          return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;border:1px solid var(--line);border-radius:14px;padding:9px 10px;margin-bottom:7px">' +
            '<div style="flex:1;min-width:0"><b style="font-size:11.5px">' + M.esc(o.title) + '</b>' +
            '<div class="muted" style="font-size:9.5px">' + M.esc(o.event_date ? M.dateAr(o.event_date) : '') + ' · ' + o.attended + '/' + o.invited + ' حاضر</div></div>' +
            '<button class="mini-btn" style="flex:0 0 auto;padding:8px 10px;font-size:10.5px" onclick="window.MTKTickets.openScanner(' + o.id + ',\'' + M.esc(o.title).replace(/'/g, '') + '\')">امسح</button></div>';
        }).join('');
      var card = M.ownerCard('mtkTicketsCard', html, 'bottom');
      if (card) card.style.marginTop = '12px';
    }).catch(function () { /* صاحب صالة بلا مناسبات: لا شيء */ });
  }

  M.addTool({ id: 'tickets', label: 'تذاكر الدخول', icon: '🎟️', action: 'window.MTK.go(\'tickets\')' });

  document.addEventListener('DOMContentLoaded', function () {
    M.screen('tickets', 'تذاكر الدخول', 'رموز QR للضيوف، ومسح عند الباب — مناسبة عليها تحقق دخول');
    M.onGo('tickets', function () { render(); });
    M.onGo('owner', function () { setTimeout(ownerCard, 600); });
    if (M.role() === 'owner') M.watchOwner(function () { ownerCard(); });
  });

  window.MTKTickets.ownerCard = ownerCard;
})();

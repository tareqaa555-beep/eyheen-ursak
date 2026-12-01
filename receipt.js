/* ==========================================================================
   receipt.js — سند حجز قابل للتحميل كصورة JPG
   A5 طولية على canvas بدقة مضاعفة 1240×1754، بخطوط التطبيق المحزومة
   (Tajawal + Amiri)، ورمز QR يُرسم بمُرمِّزنا المحلي qr.js.
   ========================================================================== */
(function (root) {
  'use strict';

  var SITE = 'https://eyheen-ursak-site.onrender.com';
  var W = 1240, H = 1754, LW = W / 2, LH = H / 2;   /* إحداثيات منطقية 620×877 */

  var DEP = {
    none: 'بلا عربون', due: 'العربون مطلوب', sent: 'العربون مرسل',
    paid: 'العربون مستلم', refunded: 'العربون مرتجع'
  };
  var SLOT = { morning: 'صباحي', evening: 'مسائي', full: 'يوم كامل' };

  var C = {
    cream: '#fbf5f1', ink: '#3f2a30', muted: '#7a6067', hair: '#ead8d1',
    rose: '#a74661', rose2: '#81344f', gold: '#c9a15a', white: '#ffffff'
  };

  /* ─────────────────────────── الخطوط ─────────────────────────── */

  var fontsPromise = null;

  function addFace(family, file, weight, range) {
    try {
      var desc = { weight: String(weight), style: 'normal' };
      if (range) desc.unicodeRange = range;
      var face = new FontFace(family, 'url("assets/fonts/' + file + '")', desc);
      return face.load().then(function (f) { document.fonts.add(f); return f; }).catch(function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }

  function loadFonts() {
    if (fontsPromise) return fontsPromise;
    fontsPromise = Promise.all([
      addFace('EyhBody', 'tajawal-arabic-400.woff2', 400),
      addFace('EyhBody', 'tajawal-arabic-700.woff2', 700),
      addFace('EyhLatin', 'tajawal-latin-400.woff2', 400, 'U+0000-00FF'),
      addFace('EyhLatin', 'tajawal-latin-700.woff2', 700, 'U+0000-00FF'),
      addFace('EyhHead', 'amiri-arabic-700.woff2', 700),
      addFace('EyhHeadLatin', 'amiri-latin-700.woff2', 700, 'U+0000-00FF')
    ]).then(function () {
      return document.fonts && document.fonts.ready ? document.fonts.ready : null;
    }).then(function () { return true; }).catch(function () { return true; });
    return fontsPromise;
  }

  var F_BODY = '"EyhLatin","EyhBody",Tahoma,sans-serif';
  var F_BOLD = '"EyhLatin","EyhBody",Tahoma,sans-serif';
  var F_HEAD = '"EyhHeadLatin","EyhHead",serif';

  /* ─────────────────────────── أدوات ─────────────────────────── */

  function money(n) { return Number(n || 0).toLocaleString('en-US') + ' ريال'; }
  function pad(n, len) { var s = String(n); while (s.length < len) s = '0' + s; return s; }
  function refOf(b) { return 'BK-' + pad(b.id || 0, 5); }
  function slotOf(b) { return b.slotLabel || SLOT[b.slot] || SLOT.full; }
  function today() {
    var d = new Date();
    return pad(d.getDate(), 2) + '/' + pad(d.getMonth() + 1, 2) + '/' + d.getFullYear();
  }
  function depositText(b) {
    var st = DEP[b.depositState] || DEP.none;
    return b.depositAmount ? money(b.depositAmount) + ' · ' + st : st;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function loadImage(src) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }

  /* ─────────────────────────── الرسم ─────────────────────────── */

  function drawQr(ctx, text, x, y, size) {
    var qr = root.EyhQR.encode(text);
    var quiet = 2;
    var cells = qr.size + quiet * 2;
    var unit = size / cells;
    ctx.fillStyle = C.white;
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#2a1b20';
    for (var r = 0; r < qr.size; r += 1) {
      for (var c = 0; c < qr.size; c += 1) {
        if (!qr.matrix[r][c]) continue;
        ctx.fillRect(x + (c + quiet) * unit, y + (r + quiet) * unit, Math.ceil(unit), Math.ceil(unit));
      }
    }
  }

  function render(b) {
    var booking = b || {};
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.direction = 'rtl';
    ctx.textBaseline = 'alphabetic';

    /* خلفية كريمية + إطار رقيق */
    var bg = ctx.createLinearGradient(0, 0, 0, LH);
    bg.addColorStop(0, '#fdf8f4');
    bg.addColorStop(1, C.cream);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, LW, LH);
    ctx.strokeStyle = C.hair;
    ctx.lineWidth = 1;
    roundRect(ctx, 14, 14, LW - 28, LH - 28, 22);
    ctx.stroke();

    /* شريط علوي */
    var band = ctx.createLinearGradient(0, 0, LW, 180);
    band.addColorStop(0, '#cf7180');
    band.addColorStop(0.55, C.rose);
    band.addColorStop(1, C.rose2);
    ctx.fillStyle = band;
    roundRect(ctx, 14, 14, LW - 28, 154, 22);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.10)';
    for (var i = 0; i < 7; i += 1) {
      ctx.beginPath();
      ctx.arc(60 + i * 86, 168, 46, 0, Math.PI * 2);
      ctx.fill();
    }

    /* الشعار + الاسم */
    var logo = render.logo || null;
    var lx = LW - 60 - 74, ly = 30;
    if (logo) {
      ctx.save();
      roundRect(ctx, lx, ly, 74, 74, 18);
      ctx.clip();
      ctx.drawImage(logo, lx, ly, 74, 74);
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = 1.4;
      roundRect(ctx, lx, ly, 74, 74, 18);
      ctx.stroke();
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = C.white;
    ctx.font = '700 33px ' + F_HEAD;
    ctx.fillText('مناسباتك', lx - 18, 66);
    ctx.font = '400 14px ' + F_BODY;
    ctx.fillStyle = 'rgba(255,255,255,.82)';
    ctx.fillText('قاعات ومناسبات — صنعاء', lx - 18, 92);
    ctx.fillText(SITE.replace('https://', ''), lx - 18, 113);

    /* شارة العنوان على يسار الشريط */
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,.16)';
    roundRect(ctx, 42, 46, 150, 56, 16);
    ctx.fill();
    ctx.fillStyle = C.white;
    ctx.font = '700 26px ' + F_HEAD;
    ctx.fillText('سند حجز', 56, 84);
    ctx.font = '400 12px ' + F_BODY;
    ctx.fillStyle = 'rgba(255,255,255,.78)';
    ctx.fillText('BOOKING RECEIPT', 57, 106);

    /* بطاقة التفاصيل */
    var cardX = 40, cardY = 196, cardW = LW - 80, cardH = 442;
    ctx.save();
    ctx.shadowColor = 'rgba(58,26,38,.10)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = C.white;
    roundRect(ctx, cardX, cardY, cardW, cardH, 18);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = C.hair;
    ctx.lineWidth = 1;
    roundRect(ctx, cardX, cardY, cardW, cardH, 18);
    ctx.stroke();

    /* رقم الحجز داخل البطاقة */
    var ref = refOf(booking);
    ctx.textAlign = 'right';
    ctx.fillStyle = C.muted;
    ctx.font = '400 14px ' + F_BODY;
    ctx.fillText('رقم الحجز', cardX + cardW - 26, cardY + 38);
    ctx.textAlign = 'left';
    ctx.fillStyle = C.rose;
    ctx.font = '700 20px ' + F_BODY;
    ctx.fillText(ref, cardX + 26, cardY + 40);

    var rows = [
      ['العميل', booking.name || '—'],
      ['الجوال', booking.phone || '—'],
      ['نوع المناسبة', booking.occasion || booking.type || 'عرس'],
      ['المتطلبات', (booking.requirements && booking.requirements.length ? booking.requirements.join(' · ') : '—')],
      ['الصالة', (booking.venue || '—') + (booking.area ? ' — ' + booking.area : '')],
      ['التاريخ', booking.date || '—'],
      ['الفترة', slotOf(booking)],
      ['عدد الضيوف', booking.guests ? Number(booking.guests).toLocaleString('en-US') + ' ضيف' : '—'],
      ['السعر', money(booking.price)],
      ['العربون', depositText(booking)],
      ['حالة الحجز', booking.status || 'قيد المراجعة']
    ];

    var top = cardY + 62;
    var rowH = rows.length > 10 ? 33 : 37;
    for (var r = 0; r < rows.length; r += 1) {
      var y = top + r * rowH;
      ctx.strokeStyle = 'rgba(122,50,71,.09)';
      ctx.beginPath();
      ctx.moveTo(cardX + 24, y + 20);
      ctx.lineTo(cardX + cardW - 24, y + 20);
      ctx.stroke();

      ctx.textAlign = 'right';
      ctx.fillStyle = C.muted;
      ctx.font = '400 14px ' + F_BODY;
      ctx.fillText(rows[r][0], cardX + cardW - 26, y + 12);

      ctx.textAlign = 'left';
      ctx.fillStyle = r === (rows.length - 2) ? C.rose : C.ink;
      ctx.font = '700 17px ' + F_BODY;
      var value = String(rows[r][1]);
      while (ctx.measureText(value).width > cardW - 200 && value.length > 4) {
        value = value.slice(0, -2) + '…';
      }
      ctx.fillText(value, cardX + 26, y + 12);
    }

    /* صندوق الرمز */
    var qy = cardY + cardH + 26;
    var qSize = 150;
    ctx.save();
    ctx.shadowColor = 'rgba(58,26,38,.08)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = C.white;
    roundRect(ctx, cardX, qy, cardW, qSize + 32, 18);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = C.hair;
    roundRect(ctx, cardX, qy, cardW, qSize + 32, 18);
    ctx.stroke();

    drawQr(ctx, SITE + '/?ref=' + encodeURIComponent(ref), cardX + 18, qy + 16, qSize);

    ctx.textAlign = 'right';
    ctx.fillStyle = C.ink;
    ctx.font = '700 18px ' + F_HEAD;
    ctx.fillText('امسح الرمز للتحقق', cardX + cardW - 24, qy + 62);
    ctx.font = '400 13px ' + F_BODY;
    ctx.fillStyle = C.muted;
    ctx.fillText('يفتح الرمز رابط الحجز مع رقم السند', cardX + cardW - 24, qy + 88);
    ctx.fillStyle = C.rose;
    ctx.font = '700 14px ' + F_BODY;
    ctx.fillText(SITE.replace('https://', ''), cardX + cardW - 24, qy + 116);
    ctx.fillStyle = C.muted;
    ctx.font = '400 12px ' + F_BODY;
    ctx.fillText('رقم السند في الرابط: ' + ref, cardX + cardW - 24, qy + 140);

    /* تذييل */
    var fy = LH - 74;
    ctx.strokeStyle = C.hair;
    ctx.beginPath();
    ctx.moveTo(40, fy);
    ctx.lineTo(LW - 40, fy);
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = C.muted;
    ctx.font = '400 12px ' + F_BODY;
    ctx.fillText('صدر في ' + today(), LW - 40, fy + 28);
    ctx.textAlign = 'left';
    ctx.fillText(SITE.replace('https://', ''), 40, fy + 28);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#a9909a';
    ctx.fillText('هذا السند يثبت أولوية موعدك بعد تأكيد العربون — احتفظ به', LW / 2, fy + 54);

    return canvas;
  }

  function prepare(b) {
    return loadFonts().then(function () {
      if (render.logo) return true;
      return loadImage('assets/icon-192.png').then(function (img) {
        render.logo = img;
        return true;
      });
    }).then(function () { return render(b); });
  }

  function download(b) {
    var booking = b || {};
    return prepare(booking).then(function (canvas) {
      var name = 'sanad-hajz-' + refOf(booking) + '.jpg';
      var a = document.createElement('a');
      a.rel = 'noopener';
      if (canvas.toBlob) {
        canvas.toBlob(function (blob) {
          if (!blob) return;
          var url = URL.createObjectURL(blob);
          a.href = url;
          a.download = name;
          document.body.appendChild(a);
          a.click();
          setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
        }, 'image/jpeg', 0.92);
      } else {
        a.href = canvas.toDataURL('image/jpeg', 0.92);
        a.download = name;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { a.remove(); }, 1500);
      }
      if (typeof window.showToast === 'function') window.showToast('نزل سند الحجز في صور جهازك');
      return { name: name, url: url };
    }).catch(function () {
      if (typeof window.showToast === 'function') window.showToast('ما قدرنا نجهّز السند، جرّب مرة ثانية');
      return null;
    });
  }

  root.eyhReceipt = {
    render: function (b) { return prepare(b); },
    download: download,
    dataUrl: function (b) {
      return prepare(b).then(function (c) { return c.toDataURL('image/jpeg', 0.92); });
    }
  };
})(window);

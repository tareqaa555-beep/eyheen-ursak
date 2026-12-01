/**
 * calculator.js — «حاسبة مناسبتك»
 *
 * بلا تسجيل دخول: عدد الضيوف والميزانية والمنطقة، مقابل «أسعار تبدأ من» المنشورة
 * فعلاً من الصالات والمزوّدين. الخادم يحفظ المدخلات مجهولة تماماً (بلا حساب أو رقم).
 * النتيجة تقدير للبداية لا عرض سعر، والتنبيه ظاهر مع الأرقام.
 */
(function () {
  'use strict';
  var M = window.MTK;
  if (!M) return;

  var prices = null;
  var last = null;

  function ensurePrices() {
    if (prices) return Promise.resolve(prices);
    return M.call('/api/calculator/prices').then(function (d) {
      prices = d.prices;
      return prices;
    });
  }

  function areaOptions() {
    if (!prices || !prices.halls.by_area) return [];
    return prices.halls.by_area.map(function (a) { return [a.area, a.area + ' (' + a.count + ')']; });
  }

  function paintForm(body) {
    var areas = areaOptions();
    body.innerHTML =
      '<div class="section-card">' +
      '<div class="muted" style="font-size:11.5px;margin-bottom:10px">احسب تكلفة مناسبتك من أسعارنا المنشورة «تبدأ من» — بلا تسجيل ولا بيانات شخصية.</div>' +
      M.field('عدد الحضور', M.input('mtkCalcGuests', 'type="number" inputmode="numeric" placeholder="مثلاً 300" value="300"')) +
      M.field('ميزانيتك (اختياري)', M.input('mtkCalcBudget', 'type="number" inputmode="numeric" placeholder="بالريال"')) +
      M.field('المنطقة', '<select id="mtkCalcArea"><option value="">كل المناطق</option>' +
        areas.map(function (a) { return '<option value="' + M.esc(a[0]) + '">' + M.esc(a[1]) + '</option>'; }).join('') + '</select>') +
      M.field('نوع المناسبة', M.select('mtkCalcOcc', [['عرس', 'عرس'], ['خطوبة', 'خطوبة'], ['تخرج', 'تخرج'], ['عيد ميلاد', 'عيد ميلاد'], ['مؤتمر', 'مؤتمر'], ['معرض', 'معرض']], 'عرس')) +
      '<button class="primary full" id="mtkCalcGo" onclick="window.mtkCalcRun()">احسب التكلفة</button>' +
      '<p class="muted" style="font-size:10.5px;margin:10px 0 0">الأسعار كلها «تبدأ من» — يحسبها أصحاب الصالات حسب اليوم والخدمات، وتتغير بالتفاوض.</p>' +
      '</div><div id="mtkCalcResult"></div>';
  }

  function money(n) { return M.money(n) + ' ريال'; }

  function paintResult(d) {
    last = d;
    var host = document.getElementById('mtkCalcResult');
    if (!host) return;
    var v = d.verdict;
    var color = v ? (v.state === 'green' ? '#2f7d5b' : v.state === 'amber' ? '#a06a12' : '#b23b3b') : '#7c6f6b';
    var bg = v ? (v.state === 'green' ? '#eef7f1' : v.state === 'amber' ? '#fff5e8' : '#fdeeee') : '#fff8f4';

    host.innerHTML =
      '<div class="section-card">' +
      '<div style="text-align:center;margin-bottom:10px">' +
      '<div class="muted" style="font-size:11px">تقدير ' + M.esc(d.occasion) + ' لـ' + d.guests + ' ضيف</div>' +
      '<div style="font-size:22px;font-weight:700;color:var(--peach-deep);margin-top:4px">' + money(d.total.min) + '</div>' +
      '<div class="muted" style="font-size:11.5px">وقد توصل ' + money(d.total.max) + '</div></div>' +
      (v ? '<div style="background:' + bg + ';color:' + color + ';border-radius:14px;padding:10px;font-size:11.5px;font-weight:700">' + M.esc(v.text) + '</div>' : '') +
      '<div style="margin-top:12px">' +
      d.lines.map(function (l) {
        return '<div style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid #f5e9e4">' +
          '<div style="flex:1"><b style="font-size:12px">' + M.esc(l.label) + '</b>' +
          '<div class="muted" style="font-size:10.5px;margin-top:2px">' + M.esc(l.note) + '</div></div>' +
          '<div style="font-size:11.5px;color:var(--peach-deep);white-space:nowrap">' + M.money(l.min) + (l.max > l.min ? '–' + M.money(l.max) : '') + '</div>' +
          '</div>';
      }).join('') + '</div>' +
      '<div style="margin-top:10px;background:#fff8f4;border:1px dashed #f0dcd4;border-radius:14px;padding:10px;font-size:10.5px;color:#8a7a75">⚠️ ' + M.esc(d.caveat) + '</div>' +
      '<button class="primary full" style="margin-top:12px" onclick="window.mtkCalcShare()">شارك النتيجة</button>' +
      '<button class="mini-btn" style="width:100%;margin-top:8px;padding:10px" onclick="window.mtkCalcAgain()">عدّل الأرقام</button>' +
      '</div>' +
      '<div id="mtkCalcShareBox"></div>';
  }

  function render() {
    var body = document.getElementById('calculatorBody');
    if (!body) return;
    body.innerHTML = '<div class="empty">جاري تحميل أسعارنا…</div>';
    ensurePrices().then(function () {
      paintForm(body);
    }).catch(function (e) {
      body.innerHTML = '<div class="empty">' + M.esc(e.message) + '</div>';
    });
  }

  window.mtkCalcRun = function () {
    var btn = document.getElementById('mtkCalcGo');
    var body = { guests: M.intVal('mtkCalcGuests'), budget: M.intVal('mtkCalcBudget'), area: M.val('mtkCalcArea'), occasion: M.val('mtkCalcOcc') };
    if (!body.guests || body.guests < 10) { M.toast('اكتب عدد حضور ١٠ على الأقل'); return; }
    M.busy(btn, true, 'جاري الحساب…');
    M.call('/api/calculator', { method: 'POST', body: body }).then(function (d) {
      M.busy(btn, false);
      paintResult(d);
      var host = document.getElementById('mtkCalcResult');
      if (host && host.scrollIntoView) host.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(function (e) { M.busy(btn, false); M.toast(e.message); });
  };

  window.mtkCalcAgain = function () {
    var host = document.getElementById('mtkCalcResult');
    if (host) host.innerHTML = '';
  };

  /* كرت مشاركة: صورة PNG بالخط العربي المحمّل في التطبيق + نص جاهز لواتساب. */
  function drawCard(d) {
    var W = 1080, Hh = 1350;
    var c = document.createElement('canvas');
    c.width = W; c.height = Hh;
    var x = c.getContext('2d');
    x.fillStyle = '#fdf6f2'; x.fillRect(0, 0, W, Hh);
    x.fillStyle = '#ffffff'; x.fillRect(60, 60, W - 120, Hh - 120);
    x.strokeStyle = '#f0e2dd'; x.lineWidth = 3; x.strokeRect(60, 60, W - 120, Hh - 120);

    x.direction = 'rtl'; x.textAlign = 'center';
    x.fillStyle = '#c85d70'; x.font = '700 64px Amiri, serif';
    x.fillText('مناسباتك', W / 2, 190);
    x.fillStyle = '#9b8d88'; x.font = '400 34px Tajawal, sans-serif';
    x.fillText('كل مناسبتك في مكان واحد', W / 2, 245);

    x.fillStyle = '#2f2a2a'; x.font = '700 46px Tajawal, sans-serif';
    x.fillText('تقدير ' + d.occasion + ' لـ' + d.guests + ' ضيف', W / 2, 360);

    x.fillStyle = '#c85d70'; x.font = '700 76px Amiri, serif';
    x.fillText(M.money(d.total.min) + ' ريال', W / 2, 480);
    x.fillStyle = '#7c6f6b'; x.font = '400 34px Tajawal, sans-serif';
    x.fillText('وقد توصل ' + M.money(d.total.max) + ' ريال', W / 2, 540);

    var y = 640;
    d.lines.slice(0, 4).forEach(function (l) {
      x.fillStyle = '#f8efe9'; x.fillRect(140, y - 42, W - 280, 78);
      x.fillStyle = '#2f2a2a'; x.textAlign = 'right'; x.font = '700 32px Tajawal, sans-serif';
      x.fillText(l.label, W - 170, y + 6);
      x.textAlign = 'left'; x.fillStyle = '#a8455a';
      x.fillText(M.money(l.min) + (l.max > l.min ? ' – ' + M.money(l.max) : ''), 170, y + 6);
      x.textAlign = 'center';
      y += 100;
    });

    x.fillStyle = '#9b8d88'; x.font = '400 26px Tajawal, sans-serif';
    x.fillText('الأسعار «تبدأ من» من الصالات والمزوّدين المنشورين — تقدير لا عرض ملزم', W / 2, Hh - 160);
    x.fillStyle = '#c85d70'; x.font = '700 30px Tajawal, sans-serif';
    x.fillText('eyheen-ursak-site.onrender.com', W / 2, Hh - 100);
    return c;
  }

  window.mtkCalcShare = function () {
    if (!last) return;
    var box = document.getElementById('mtkCalcShareBox');
    if (!box) return;
    box.innerHTML = '<div class="section-card" style="text-align:center"><div class="muted" style="font-size:11px;margin-bottom:8px">كرت المشاركة</div>' +
      '<canvas id="mtkCalcCanvas" style="width:100%;border-radius:16px;border:1px solid var(--line)"></canvas>' +
      '<a id="mtkCalcDownload" class="primary full" style="display:block;margin-top:10px;text-decoration:none;padding:12px" download="monasatk-calc.png">حمّل الكرت</a>' +
      '<a id="mtkCalcWa" class="mini-btn" style="display:block;margin-top:8px;padding:11px;text-decoration:none" target="_blank" rel="noopener">أرسله على واتساب</a>' +
      '<button class="mini-btn" style="width:100%;margin-top:8px;padding:11px" onclick="window.mtkCalcCopy()">انسخ النص</button></div>';

    var fontsReady = (document.fonts && document.fonts.load)
      ? Promise.all([document.fonts.load('700 64px Amiri'), document.fonts.load('400 34px Tajawal'), document.fonts.load('700 46px Tajawal')]).catch(function () {})
      : Promise.resolve();

    fontsReady.then(function () {
      var canvas = drawCard(last);
      var preview = document.getElementById('mtkCalcCanvas');
      if (preview) {
        preview.width = canvas.width; preview.height = canvas.height;
        preview.getContext('2d').drawImage(canvas, 0, 0);
      }
      var url = canvas.toDataURL('image/png');
      var dl = document.getElementById('mtkCalcDownload');
      if (dl) dl.href = url;
      var wa = document.getElementById('mtkCalcWa');
      if (wa) wa.href = 'https://wa.me/?text=' + encodeURIComponent(last.share_text);
      window.__mtkCalcShareText = last.share_text;
    });
  };

  window.mtkCalcCopy = function () {
    var text = (last && last.share_text) || '';
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { M.toast('اننسخ النص'); }, function () { M.toast(text); });
        return;
      }
    } catch (e) { /* البديل تحت */ }
    var t = document.createElement('textarea');
    t.value = text; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); M.toast('اننسخ النص'); } catch (e) { M.toast('انسخ يدوي: ' + text.slice(0, 40)); }
    t.remove();
  };

  window.MTKCalc = { render: render };

  M.addTool({ id: 'calculator', label: 'حاسبة مناسبتك', icon: '🧮', action: 'window.MTK.go(\'calculator\')' });

  document.addEventListener('DOMContentLoaded', function () {
    M.screen('calculator', 'حاسبة مناسبتك', 'قدّر تكلفة مناسبتك من أسعارنا المنشورة «تبدأ من» — بلا تسجيل دخول');
    M.onGo('calculator', function () { render(); });
  });
})();

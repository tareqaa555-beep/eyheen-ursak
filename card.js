/**
 * card.js — «بطاقة مناسبتي»
 *
 * صفحة عامة /c/<slug> بتقويم وخريطة وog tags للتشارك في واتساب،
 * وبلا رقم هاتف أو ميزانية أو سعر في أي جزء من الصفحة.
 * العميل يقرر يفتحها أو يوقفها في أي وقت.
 */
(function () {
  'use strict';
  var M = window.MTK;
  if (!M) return;

  var card = null;
  var nb = null;

  function paint(body) {
    if (!M.signedIn()) {
      body.innerHTML = '<div class="empty">سجّل دخولك عشان تصنع بطاقة مناسبتك وتشاركها.</div>' +
        '<button class="primary full" style="margin-top:10px" onclick="window.openLogin()">تسجيل الدخول</button>';
      return;
    }
    if (!card) { body.innerHTML = '<div class="empty">جاري التحميل…</div>'; return; }

    body.innerHTML =
      '<div class="section-card">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
      '<b style="font-size:13px">البطاقة ' + (card.enabled ? 'منشورة' : 'موقوفة') + '</b>' +
      '<span class="pill" style="font-size:10px;' + (card.enabled ? 'background:#eef7f1;color:#225f45' : 'background:#f4eeee;color:#8b7b77') + '">' +
      (card.enabled ? 'تشوفها الناس' : 'مخفية') + '</span></div>' +
      '<div class="muted" style="font-size:11px;margin-top:6px">بطاقة أنيقة لتشارك تفاصيل مناسبتك: التاريخ والمكان، مع أزرار «أضف للتقويم» و«افتح الخريطة». ما فيها أرقام ولا مبالغ.</div>' +
      '</div>' +

      (card.enabled && card.url
        ? '<div class="section-card" style="margin-top:10px"><b style="font-size:12.5px">رابط بطاقتك</b>' +
          '<div style="direction:ltr;font-size:10.5px;color:#7c6f6b;word-break:break-all;margin:6px 0 9px">' + M.esc(card.url) + '</div>' +
          '<div style="display:flex;gap:8px">' +
          '<button class="primary" style="flex:1" onclick="window.mtkCardCopy()">انسخ الرابط</button>' +
          '<a class="mini-btn" style="flex:1;text-align:center;text-decoration:none;padding:11px" href="' + M.esc(card.url) + '" target="_blank" rel="noopener">افتحها</a>' +
          '</div>' +
          '<a class="mini-btn" style="display:block;margin-top:8px;padding:11px;text-align:center;text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/?text=' +
          encodeURIComponent('بطاقة مناسبتنا: ' + (nb ? nb.title : '') + '\n' + card.url) + '">شاركها على واتساب</a>' +
          '</div>'
        : '') +

      '<div class="section-card" style="margin-top:10px"><b style="font-size:12.5px">تفاصيل البطاقة</b>' +
      '<div class="muted" style="font-size:11px;margin-top:4px">هذي التفاصيل تظهر لمن يفتح الرابط.</div>' +
      M.field('اسم المناسبة', '<input id="mtkCardTitle" value="' + M.esc(nb ? nb.title : '') + '">') +
      M.field('الوقت (اختياري)', M.input('mtkCardTime', 'placeholder="مثلاً: بعد العصر — ٤ العصر" value="' + M.esc(card.time_text || '') + '"')) +
      M.field('رسالة قصيرة (اختياري)', '<textarea id="mtkCardMsg" rows="2" placeholder="مثلاً: تشرفنا بحضوركم">' + M.esc(card.message || '') + '</textarea>') +
      '<label style="display:flex;align-items:center;gap:9px;font-size:12px;font-weight:700;margin:12px 0">' +
      '<input type="checkbox" id="mtkCardPlace" style="width:18px;height:18px;accent-color:#c85d70"' + (card.show_place ? ' checked' : '') + '> أظهر المكان في البطاقة</label>' +
      '<button class="primary full" id="mtkCardSave" onclick="window.mtkCardSave()">' + (card.enabled ? 'احفظ التفاصيل' : 'انشر البطاقة') + '</button>' +
      (card.enabled ? '<button class="mini-btn" style="width:100%;margin-top:8px;padding:11px" onclick="window.mtkCardToggle(false)">أوقف البطاقة</button>' : '') +
      (card.enabled ? '' : '<p class="muted" style="font-size:10.5px;margin:8px 0 0">البطاقة اختيارية — ما تنشر إلا لما تضغط «انشر البطاقة».</p>') +
      '</div>' +

      '<div class="section-card" style="margin-top:10px">' +
      '<b style="font-size:12.5px">معاينة البطاقة</b>' +
      '<div style="margin-top:9px;border:1px solid var(--line);border-radius:18px;padding:16px;text-align:center;background:linear-gradient(180deg,#fff,#fff8f4)">' +
      '<div style="font-family:Amiri,serif;font-size:12px;color:#c85d70">مناسباتك</div>' +
      '<div style="font-family:Amiri,serif;font-size:19px;font-weight:700;margin:6px 0 2px">' + M.esc(nb ? nb.title : '') + '</div>' +
      '<div class="pill" style="font-size:10.5px">' + M.esc(nb ? nb.occasion : '') + '</div>' +
      '<div style="font-size:12.5px;font-weight:700;margin-top:9px">' + M.esc(nb && nb.event_date ? M.dateAr(nb.event_date) : 'التاريخ يُعلن قريباً') + '</div>' +
      '<div class="muted" style="font-size:11px">' + M.esc(card.time_text || '') + '</div>' +
      (card.show_place ? '<div class="muted" style="font-size:11px">' + M.esc(card.place || '') + '</div>' : '') +
      (card.message ? '<div style="font-size:11px;margin-top:8px;color:#4a4140">' + M.esc(card.message) + '</div>' : '') +
      '<div style="display:flex;gap:6px;margin-top:11px">' +
      '<span class="mini-btn" style="flex:1;font-size:10.5px;padding:8px">📅 أضف للتقويم</span>' +
      '<span class="mini-btn" style="flex:1;font-size:10.5px;padding:8px">📍 الخريطة</span>' +
      '</div></div></div>';
  }

  function render() {
    var body = document.getElementById('cardBody');
    if (!body) return;
    if (!M.signedIn()) { paint(body); return; }
    body.innerHTML = '<div class="empty">جاري التحميل…</div>';
    var cardReq = M.call('/api/card');
    var nbReq = M.call('/api/notebook').catch(function () { return null; });
    Promise.all([cardReq, nbReq]).then(function (out) {
      card = out[0].card;
      nb = out[0].notebook || (out[1] && out[1].notebook) || null;
      paint(body);
    }).catch(function (e) {
      body.innerHTML = '<div class="empty">' + M.esc(e.message) + '</div>';
    });
  }

  window.mtkCardSave = function () {
    var btn = document.getElementById('mtkCardSave');
    var title = M.val('mtkCardTitle');
    var payload = { time_text: M.val('mtkCardTime'), message: M.val('mtkCardMsg'), show_place: Boolean(document.getElementById('mtkCardPlace').checked) };
    M.busy(btn, true, 'جاري الحفظ…');
    var first = null;
    if (title && nb && title !== nb.title) {
      first = M.call('/api/notebook', { method: 'PATCH', body: { title: title } });
    } else {
      first = Promise.resolve();
    }
    first.then(function () {
      return card && card.enabled
        ? M.call('/api/card', { method: 'PATCH', body: payload })
        : M.call('/api/card', { method: 'POST', body: payload });
    }).then(function (d) {
      M.busy(btn, false);
      card = d.card;
      render();
      M.toast(d.message || 'انحفظت البطاقة');
    }).catch(function (e) { M.busy(btn, false); M.toast(e.message); });
  };

  window.mtkCardToggle = function (on) {
    M.call('/api/card', { method: 'PATCH', body: { enabled: Boolean(on) } }).then(function (d) {
      card = d.card; render(); M.toast(on ? 'البطاقة رجعت تنشر' : 'البطاقة موقوفة — ما تنفتح لأحد');
    }).catch(function (e) { M.toast(e.message); });
  };

  window.mtkCardCopy = function () {
    if (!card || !card.url) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(card.url).then(function () { M.toast('اننسخ رابط البطاقة'); }, function () { M.toast(card.url); });
        return;
      }
    } catch (e) { /* البديل */ }
    var t = document.createElement('textarea');
    t.value = card.url; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); M.toast('اننسخ الرابط'); } catch (e) { M.toast(card.url); }
    t.remove();
  };

  window.MTKCard = { render: render };

  M.addTool({ id: 'card', label: 'بطاقة مناسبتي', icon: '💐', action: 'window.MTK.go(\'card\')' });

  document.addEventListener('DOMContentLoaded', function () {
    M.screen('card', 'بطاقة مناسبتي', 'رابط أنيق للمناسبة مع تقويم وخريطة — بلا أرقام ولا مبالغ');
    M.onGo('card', function () { render(); });
  });
})();

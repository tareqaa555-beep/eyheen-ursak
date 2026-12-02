/**
 * inv-artwork.js — «ارفع دعوتك» داخل شاشة «دعوة الضيوف»
 *
 * لماذا ملف مستقل: شاشة الضيوف (guests.js) لكل الفريق، وما نبي نلمس منطقها.
 * هذا الملف يراقب جسم الشاشة (#guestsBody) ويضيف بطاقة واحدة فوقها:
 *   · رفع صورة الدعوة (JPG/PNG/WEBP حتى ٤ ميجابايت) أو استبدالها أو حذفها.
 *   · معاينة مصغّرة من نفس مسار الصور /api/photos/<id> — يعني اللي يشوفه هو اللي يراه الضيف.
 *   · اختيار إظهارها في صفحة الإعلان /e/<slug> (افتراضياً مطفأ).
 *
 * كل التغيير من الخادم: GET/POST/PATCH/DELETE /api/invitation/artwork، وصاحب المناسبة فقط.
 * ولا نعرض البطاقة لغير المسجّل، ولا لو الشاشة كانت رسالة دخول.
 */
(function () {
  'use strict';

  var M = window.MTK;
  if (!M) return;

  var MAX_BYTES = 4 * 1024 * 1024;
  var state = null; // { artwork: {...}|null, show_in_announcement: bool }
  var busy = false;
  var lastLoad = 0;

  function kb(n) { return Math.round(Number(n || 0) / 1024); }

  function cssOnce() {
    if (document.getElementById('mtkArtCss')) return;
    var st = document.createElement('style');
    st.id = 'mtkArtCss';
    st.textContent =
      '#mtkArtCard{margin-bottom:12px}' +
      '#mtkArtCard .art-prev{position:relative;border:1px solid var(--line);border-radius:14px;overflow:hidden;background:#fff8f4;margin:8px 0}' +
      '#mtkArtCard .art-prev img{display:block;width:100%;height:auto}' +
      '#mtkArtCard .art-row{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}' +
      '#mtkArtCard .art-row button{flex:1 1 40%;padding:9px;font-size:11.5px}' +
      '#mtkArtCard .art-hint{font-size:10.5px;color:var(--muted,#9b8d88);margin-top:6px;line-height:1.6}' +
      '#mtkArtCard label.art-toggle{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:11.5px;font-weight:700}' +
      '#mtkArtCard label.art-toggle input{width:18px;height:18px}';
    document.head.appendChild(st);
  }

  function html() {
    var has = state && state.artwork;
    var prev = has
      ? '<div class="art-prev"><img src="' + M.esc(has.url) + '" alt="معاينة دعوتك"></div>'
      : '';
    return '' +
      '<div class="section-card" id="mtkArtCard">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
      '<b style="font-size:13px">ارفع دعوتك</b>' +
      '<span class="pill" style="font-size:10px;' + (has ? 'background:#eef7f1;color:#225f45' : 'background:#fff5e8;color:#8a5a16') + '">' +
      (has ? 'مرفوعة' : 'ما فيه رفع') + '</span></div>' +
      '<div class="muted" style="font-size:11px;margin:4px 0 0;line-height:1.65">' +
      'عندك دعوة مطبوعة أو تصميم جاهز؟ ارفعه هنا ويظهر فوق رابط كل ضيف بدل الكرت المولَّد — ' +
      'نحفظ تصميمك كما هو: بلا قصّ ولا تمديد ولا شعار فوقه.' +
      '</div>' +
      prev +
      '<div class="art-row">' +
      '<button class="primary" id="mtkArtPick">' + (has ? 'استبدل الصورة' : 'ارفع صورة الدعوة') + '</button>' +
      (has ? '<button class="mini-btn" id="mtkArtDel">احذفها</button>' : '') +
      '</div>' +
      (has ?
        '<label class="art-toggle"><input type="checkbox" id="mtkArtAnnounce"' + (state.show_in_announcement ? ' checked' : '') + '>' +
        'أظهرها في صفحة الإعلان العامة</label>'
        : '') +
      '<div class="art-hint">' +
      (has ? 'المقاس ' + kb(has.bytes) + ' كيلوبايت · ' : '') +
      'JPG أو PNG حتى ٤ ميجابايت. لو دعوتك PDF صدّر صفحتها صورة وارفعها.' +
      '</div>' +
      '<input type="file" id="mtkArtFile" accept="image/jpeg,image/png,image/webp,image/*" style="display:none">' +
      '</div>';
  }

  function paint(body) {
    cssOnce();
    var old = document.getElementById('mtkArtCard');
    if (old) old.remove();
    var holder = document.createElement('div');
    holder.innerHTML = html();
    var card = holder.firstChild;
    body.insertBefore(card, body.firstChild);
    wire(card);
  }

  function wire(card) {
    var pick = document.getElementById('mtkArtPick');
    var file = document.getElementById('mtkArtFile');
    var del = document.getElementById('mtkArtDel');
    var ann = document.getElementById('mtkArtAnnounce');

    if (pick && file) {
      pick.addEventListener('click', function () { file.click(); });
      file.addEventListener('change', function () {
        var f = file.files && file.files[0];
        if (f) upload(f);
      });
    }
    if (del) {
      del.addEventListener('click', function () {
        if (!window.confirm('نحذف دعوتك المرفوعة؟ الصفحات ترجع للكرت المولَّد.')) return;
        if (busy) return;
        busy = true;
        M.call('/api/invitation/artwork', { method: 'DELETE' })
          .then(function (d) { state = { artwork: null, show_in_announcement: false }; M.toast(d.message || 'انحذفت'); refresh(); })
          .catch(function (e) { M.toast(e.message); })
          .then(function () { busy = false; });
      });
    }
    if (ann) {
      ann.addEventListener('change', function () {
        var on = ann.checked;
        M.call('/api/invitation/artwork', { method: 'PATCH', body: { show_in_announcement: on } })
          .then(function (d) {
            if (state) state.show_in_announcement = Boolean(d.show_in_announcement);
            M.toast(on ? 'تظهر في صفحة الإعلان' : 'أخفيناها من صفحة الإعلان');
          })
          .catch(function (e) { ann.checked = !on; M.toast(e.message); });
      });
    }
  }

  /* ─────────────── قراءة الملف وتصغيره على الجهاز ─────────────── */

  function readAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result || '')); };
      r.onerror = function () { reject(new Error('ما قدرنا نقرأ الملف من جهازك')); };
      r.readAsDataURL(file);
    });
  }

  function loadImage(dataUrl) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('الصيغة ما تنفتح على جوالك — صدّرها JPG وجرّب')); };
      img.src = dataUrl;
    });
  }

  /** يصغّر الصورة على الجهاز حتى تقبل: أطول ضلع ٢٤٠٠ ثم جودات متدرجة. */
  function shrink(img, edge, quality) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    var scale = Math.min(1, edge / Math.max(w, h));
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * scale));
    c.height = Math.max(1, Math.round(h * scale));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', quality);
  }

  function dataUrlBytes(dataUrl) {
    var i = String(dataUrl).indexOf(',');
    if (i < 0) return 0;
    var b64 = String(dataUrl).slice(i + 1);
    return Math.floor((b64.length * 3) / 4) - (b64.slice(-2) === '==' ? 2 : b64.slice(-1) === '=' ? 1 : 0);
  }

  async function prepare(file) {
    var type = String(file.type || '');
    if (/pdf/i.test(type) || /\.pdf$/i.test(file.name || '')) {
      throw new Error('ملف PDF ما ينقبل — صدّر صفحة الدعوة صورة JPG أو PNG وارفعها');
    }
    var dataUrl = await readAsDataUrl(file);
    var bytes = dataUrlBytes(dataUrl);
    if (bytes <= MAX_BYTES) return dataUrl;

    // أكبر من الحد: نصغّرها هنا بدل ما نرميها في وجه المستخدم.
    var img = await loadImage(dataUrl);
    var tries = [[2400, 0.9], [2000, 0.85], [1600, 0.8], [1200, 0.75]];
    for (var i = 0; i < tries.length; i += 1) {
      var out = shrink(img, tries[i][0], tries[i][1]);
      if (dataUrlBytes(out) <= MAX_BYTES) return out;
    }
    throw new Error('الصورة كبيرة حتى بعد التصغير — جرّب صورة أوضح بس أصغر من ٤ ميجابايت');
  }

  async function upload(file) {
    if (busy) return;
    var pick = document.getElementById('mtkArtPick');
    var label = pick ? pick.textContent : '';
    busy = true;
    if (pick) { pick.disabled = true; pick.textContent = 'جاري الرفع…'; }
    try {
      var dataUrl = await prepare(file);
      var d = await M.call('/api/invitation/artwork', { method: 'POST', body: { data_url: dataUrl } });
      state = { artwork: d.artwork, show_in_announcement: Boolean(d.show_in_announcement) };
      M.toast(d.message || 'انرفعت دعوتك');
      refresh();
    } catch (e) {
      M.toast(e.message || 'ما قدرنا نرفع الصورة');
      if (pick) { pick.disabled = false; pick.textContent = label; }
    } finally {
      busy = false;
    }
  }

  /* ─────────────── المراقبة: البطاقة تبقى فوق شاشة الضيوف ─────────────── */

  function body() { return document.getElementById('guestsBody'); }

  function refresh() {
    var b = body();
    if (!b || !M.signedIn()) return;
    paint(b);
  }

  function load() {
    lastLoad = Date.now();
    return M.call('/api/invitation/artwork')
      .then(function (d) {
        state = { artwork: d.artwork || null, show_in_announcement: Boolean(d.show_in_announcement) };
        refresh();
      })
      .catch(function () {
        // بلا جلسة أو بلا مناسبة فعّالة — البطاقة تظهر برسالة الخادم عند المحاولة، وما نكرر النداء.
        if (!state) state = { artwork: null, show_in_announcement: false };
        refresh();
      });
  }

  var pending = null;
  function schedule() {
    if (pending) return;
    pending = setTimeout(function () {
      pending = null;
      var b = body();
      if (!b || !M.signedIn()) return;
      var has = document.getElementById('mtkArtCard');
      var empty = b.textContent && b.textContent.trim().length < 40;
      if (empty && !b.querySelector('.section-card')) return; // رسالة دخول/تحميل
      if (has) return;
      if (!state || Date.now() - lastLoad > 5000) { load(); return; }
      paint(b);
    }, 90);
  }

  function boot() {
    cssOnce();
    if (typeof MutationObserver !== 'function') return;
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
    schedule();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.MTKArtwork = { reload: load, _prepare: prepare };
})();

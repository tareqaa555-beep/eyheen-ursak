/* «مناسباتك» — الإدارة تضيف صالة أو مزوّد خدمة من جوالها.
   الحقول كلها عربية، والتحقق قبل الإرسال، ورسائل الخادم تُعرض كما هي لأنها عربية ودّية. */
(function () {
  'use strict';

  var OCCASIONS = ['عرس', 'خطوبة', 'تخرج', 'عيد ميلاد', 'مؤتمر', 'معرض'];
  var CATEGORIES = ['كوشة', 'مصورون', 'وجبات وضيافة', 'فنانون ومنشدون', 'مياه ومشروبات',
    'تأجير سيارات', 'دي جي وصوتيات', 'تنسيق زهور', 'تجميل', 'أخرى'];
  var AREAS = ['حدة', 'الستين', 'الحصبة', 'شميلة', 'الزبيري', 'الجراف', 'التحرير', 'شعوب',
    'بيت بوس', 'الصافية', 'معين', 'السبعين', 'الثورة', 'الوحدة'];

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function base() { return (window.eyhApi && window.eyhApi.base) || ''; }
  function token() { try { return localStorage.getItem('eyh_token') || ''; } catch (e) { return ''; } }
  function isAdmin() {
    var u = window.eyhApi && typeof window.eyhApi.user === 'function' ? window.eyhApi.user() : null;
    return !!(u && u.role === 'admin' && token());
  }
  function say(msg) {
    if (typeof window.showToast === 'function') window.showToast(msg);
    else alert(msg);
  }

  function call(path, opts) {
    var o = opts || {};
    var headers = { Accept: 'application/json' };
    if (token()) headers.authorization = 'Bearer ' + token();
    var init = { method: o.method || 'GET', headers: headers };
    if (o.body !== undefined) { headers['content-type'] = 'application/json'; init.body = JSON.stringify(o.body); }
    return fetch(base() + path, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) {
          var err = new Error(j.error || 'صار خطأ غير متوقع، جرّب من جديد');
          err.status = r.status;
          throw err;
        }
        return j;
      });
    });
  }

  function uploadPhoto(kind, id, file) {
    var fd = new FormData();
    fd.append('photo', file);
    return fetch(base() + '/api/' + kind + '/' + id + '/photos', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token(), Accept: 'application/json' },
      body: fd,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error || 'ما رفعنا الصورة، جرّب صورة أصغر');
        return j;
      });
    });
  }

  /* ── التحقق قبل الإرسال ── */
  function yemenPhone(v) {
    var d = String(v || '').replace(/[^\d]/g, '');
    /* رقم دخول محجوز (77709xxxxx، عشرة أرقام) يبقى كما هو — ما يظهر للعملاء. */
    if (/^77709\d{5}$/.test(d)) return d;
    if (d.indexOf('00967') === 0) d = d.slice(5);
    else if (d.indexOf('967') === 0 && d.length > 9) d = d.slice(3);
    if (d.charAt(0) === '0') d = d.slice(1);
    return /^7\d{8}$/.test(d) ? d : '';
  }
  function num(v) { var n = Number(String(v || '').replace(/[^\d]/g, '')); return isFinite(n) ? n : 0; }

  function accountBlock(roleLabel, prefill) {
    return '<div class="eyhadm-acct">' +
      '<label class="eyhadm-check"><input type="checkbox" id="eyhAcctOn"' + (prefill ? '' : '') + '> ' +
      'أنشئ حساب ' + roleLabel + ' الحين (اختياري)</label>' +
      '<div class="eyhadm-acct-body" id="eyhAcctBody" hidden>' +
      '<div class="field"><label>جوال ' + roleLabel + '</label><input id="eyhAcctPhone" inputmode="tel" placeholder="7xxxxxxxx" value="' + esc(prefill || '') + '"></div>' +
      '<div class="field"><label>رمز الدخول (6 أرقام)</label><div class="eyhadm-pin"><input id="eyhAcctPin" inputmode="numeric" maxlength="6" placeholder="000000">' +
      '<button type="button" class="mini-btn" id="eyhAcctGen">توليد</button></div></div>' +
      '<p class="eyhadm-hint">يظهر الرمز مرة واحدة بعد الحفظ — انسخه وأرسله لصاحب المكان.</p>' +
      '</div></div>';
  }

  function photoBlock() {
    return '<div class="eyhadm-photos">' +
      '<label class="eyhadm-lbl">الصور (أول صورة تكون الغلاف)</label>' +
      '<div class="eyhadm-photo-btns">' +
      '<label class="mini-btn">📷 من الكاميرا<input type="file" id="eyhPhotosCam" accept="image/*" capture="environment" hidden></label>' +
      '<label class="mini-btn">🖼 من المعرض<input type="file" id="eyhPhotos" accept="image/*" multiple hidden></label>' +
      '</div><div class="eyhadm-thumbs" id="eyhThumbs"></div>' +
      '<p class="eyhadm-hint">حتى 12 صورة، وكل صورة أقل من 12 ميجابايت.</p></div>';
  }

  var picked = [];
  function paintThumbs() {
    var box = document.getElementById('eyhThumbs');
    if (!box) return;
    box.innerHTML = picked.map(function (f, i) {
      return '<span class="eyhadm-thumb">' + (i === 0 ? '<b>غلاف</b> ' : '') + esc(f.name.slice(0, 14)) +
        ' <button type="button" data-drop="' + i + '">✕</button></span>';
    }).join('');
  }

  function wirePhotos() {
    picked = [];
    var add = function (files) {
      Array.prototype.forEach.call(files || [], function (f) {
        if (picked.length < 12 && /^image\//.test(f.type)) picked.push(f);
      });
      paintThumbs();
    };
    var cam = document.getElementById('eyhPhotosCam');
    var gal = document.getElementById('eyhPhotos');
    if (cam) cam.addEventListener('change', function () { add(cam.files); cam.value = ''; });
    if (gal) gal.addEventListener('change', function () { add(gal.files); gal.value = ''; });
    var box = document.getElementById('eyhThumbs');
    if (box) box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-drop]');
      if (!b) return;
      picked.splice(Number(b.getAttribute('data-drop')), 1);
      paintThumbs();
    });
  }

  function wireAccount(prefill) {
    var on = document.getElementById('eyhAcctOn');
    var body = document.getElementById('eyhAcctBody');
    var phone = document.getElementById('eyhAcctPhone');
    var gen = document.getElementById('eyhAcctGen');
    if (!on || !body) return;
    on.addEventListener('change', function () {
      body.hidden = !on.checked;
      if (on.checked && phone && !phone.value && prefill) phone.value = prefill;
    });
    if (gen) gen.addEventListener('click', function () {
      var pin = String(Math.floor(100000 + Math.random() * 900000));
      document.getElementById('eyhAcctPin').value = pin;
    });
  }

  function accountPayload(prefill) {
    var on = document.getElementById('eyhAcctOn');
    if (!on || !on.checked) return null;
    var phone = yemenPhone(document.getElementById('eyhAcctPhone').value || prefill);
    if (!phone) throw new Error('رقم جوال الحساب لازم يمني: 9 أرقام تبدأ بـ7 (مثال 777123456)');
    var pin = String(document.getElementById('eyhAcctPin').value || '').trim();
    if (!/^\d{6}$/.test(pin)) throw new Error('رمز الدخول لازم 6 أرقام بالضبط');
    return { phone: phone, pin: pin };
  }

  function uploadAll(kind, id) {
    if (!picked.length) return Promise.resolve(0);
    var done = 0;
    return picked.reduce(function (chain, file) {
      return chain.then(function () {
        return uploadPhoto(kind, id, file).then(function () { done += 1; });
      });
    }, Promise.resolve()).then(function () { return done; });
  }

  function successCard(title, lines) {
    if (typeof window.openModal === 'function') {
      window.openModal(title,
        '<div class="eyhadm-done">' + lines.map(function (l) {
          return '<p>' + l + '</p>';
        }).join('') + '</div><button class="primary full" onclick="closeModal()">تم</button>');
    }
  }

  function copyLine(text) {
    return '<div class="eyhadm-copy"><code>' + esc(text) + '</code>' +
      '<button type="button" class="mini-btn" onclick="window.eyhAdminAdd.copy(\'' + esc(text) + '\')">نسخ</button></div>';
  }

  /* ── إضافة صالة ── */
  function openHall() {
    picked = [];
    var areas = AREAS.concat((window.halls || []).map(function (h) { return h.area; }))
      .filter(function (v, i, a) { return v && a.indexOf(v) === i; });
    var html = '<div class="form-grid eyhadm-form">' +
      '<div class="field full"><label>اسم الصالة *</label><input id="eyhHallName" placeholder="مثلاً قاعة الياقوت"></div>' +
      '<div class="field"><label>المنطقة *</label><input id="eyhHallArea" list="eyhAreaList" placeholder="الحصبة"><datalist id="eyhAreaList">' +
      areas.map(function (a) { return '<option value="' + esc(a) + '"></option>'; }).join('') + '</datalist></div>' +
      '<div class="field"><label>جوال الصالة *</label><input id="eyhHallPhone" inputmode="tel" placeholder="7xxxxxxxx"></div>' +
      '<div class="field"><label>السعة (شخص)</label><input id="eyhHallCap" type="number" inputmode="numeric" placeholder="300"></div>' +
      '<div class="field"><label>السعر يبدأ من (ريال)</label><input id="eyhHallPrice" type="number" inputmode="numeric" placeholder="150000"></div>' +
      '<div class="field"><label>العربون (ريال)</label><input id="eyhHallDeposit" type="number" inputmode="numeric" placeholder="0"></div>' +
      '<div class="field"><label>المناسبة</label><select id="eyhHallOcc">' + OCCASIONS.map(function (o) {
        return '<option value="' + esc(o) + '"' + (o === 'عرس' ? ' selected' : '') + '>' + esc(o) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field full"><label>نبذة قصيرة</label><textarea id="eyhHallDesc" rows="2" placeholder="قاعة للعرس فيها كوشة وصالة نساء..."></textarea></div>' +
      photoBlock() + accountBlock('المالك', '') +
      '</div><button class="primary full" id="eyhHallSave">حفظ الصالة وإضافة الصور</button>';
    window.openModal('إضافة صالة جديدة', html);
    wirePhotos();
    wireAccount('');
    var ph = document.getElementById('eyhHallPhone');
    if (ph) ph.addEventListener('blur', function () {
      var p = yemenPhone(ph.value);
      var acctPhone = document.getElementById('eyhAcctPhone');
      if (p && acctPhone && !acctPhone.value) acctPhone.value = p;
    });
    document.getElementById('eyhHallSave').addEventListener('click', saveHall);
  }

  function saveHall() {
    var btn = document.getElementById('eyhHallSave');
    var name = (document.getElementById('eyhHallName').value || '').trim();
    var area = (document.getElementById('eyhHallArea').value || '').trim();
    var phoneRaw = document.getElementById('eyhHallPhone').value;
    if (name.length < 2) return say('اكتب اسم الصالة');
    if (!area) return say('اكتب منطقة الصالة');
    var phone = yemenPhone(phoneRaw);
    if (!phone) return say('جوال الصالة لازم يمني: 9 أرقام تبدأ بـ7 (مثال 777123456)');
    var account;
    try { account = accountPayload(phone); } catch (e) { return say(e.message); }
    var body = {
      name: name, area: area, phone: phone, city: 'صنعاء',
      capacity: num(document.getElementById('eyhHallCap').value) || 150,
      price_from: num(document.getElementById('eyhHallPrice').value) || 100000,
      deposit_amount: num(document.getElementById('eyhHallDeposit').value) || 0,
      occasion: document.getElementById('eyhHallOcc').value,
      description: (document.getElementById('eyhHallDesc').value || '').trim(),
      status: 'published',
    };
    if (account) body.account = account;
    btn.disabled = true;
    btn.textContent = 'جاري الحفظ…';
    call('/api/admin/halls', { method: 'POST', body: body }).then(function (res) {
      var hall = res.hall || {};
      return uploadAll('halls', hall.id).then(function (n) {
        var lines = ['<b>' + esc(hall.name) + '</b> انضافت للمنصة ونشرت مباشرة.'];
        if (n) lines.push('الصور: ' + n + ' صورة (أول صورة غلاف).');
        if (res.account) {
          lines.push('حساب المالك: ' + copyLine(res.account.phone + ' / ' + (account ? account.pin : '••••••')));
          lines.push('<small>احفظ الرمز الآن — ما نعرضه مرة ثانية.</small>');
        }
        if (window.eyhApi && window.eyhApi.refresh) window.eyhApi.refresh();
        if (window.eyhToast) window.eyhToast('انضافت الصالة: ' + hall.name);
        successCard('تمت إضافة الصالة ✓', lines);
        var panel = document.getElementById('adminPanel');
        if (panel) renderAdminTab('venues', panel);
      });
    }).catch(function (err) {
      say(err.message || 'ما قدرنا نحفظ الصالة');
    }).then(function () {
      btn.disabled = false;
      btn.textContent = 'حفظ الصالة وإضافة الصور';
    });
  }

  /* ── إضافة مزوّد خدمة ── */
  function openProvider() {
    picked = [];
    var html = '<div class="form-grid eyhadm-form">' +
      '<div class="field full"><label>اسم المزوّد *</label><input id="eyhProvName" placeholder="مثلاً استوديو الأمل"></div>' +
      '<div class="field"><label>القسم *</label><select id="eyhProvCat">' + CATEGORIES.map(function (c) {
        return '<option value="' + esc(c) + '">' + esc(c) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label>المنطقة *</label><input id="eyhProvArea" list="eyhAreaList2" placeholder="حدة"><datalist id="eyhAreaList2">' +
      AREAS.map(function (a) { return '<option value="' + esc(a) + '"></option>'; }).join('') + '</datalist></div>' +
      '<div class="field"><label>الجوال *</label><input id="eyhProvPhone" inputmode="tel" placeholder="7xxxxxxxx"></div>' +
      '<div class="field full"><label>نبذة قصيرة</label><textarea id="eyhProvDesc" rows="2"></textarea></div>' +
      '<div class="field full"><label class="eyhadm-lbl">الأسعار (1 إلى 3)</label>' +
      [0, 1, 2].map(function (i) {
        return '<div class="eyhadm-price"><input id="eyhPriceLabel' + i + '" placeholder="' + (i === 0 ? 'باقة أساسية' : 'سعر إضافي') + '"' + (i > 0 ? '' : '') + '>' +
          '<input id="eyhPriceAmt' + i + '" type="number" inputmode="numeric" placeholder="ريال"></div>';
      }).join('') + '</div>' +
      photoBlock() + accountBlock('المزوّد', '') +
      '</div><button class="primary full" id="eyhProvSave">حفظ المزوّد وإضافة الصور</button>';
    window.openModal('إضافة مزوّد خدمة', html);
    wirePhotos();
    wireAccount('');
    document.getElementById('eyhProvSave').addEventListener('click', saveProvider);
  }

  function saveProvider() {
    var btn = document.getElementById('eyhProvSave');
    var name = (document.getElementById('eyhProvName').value || '').trim();
    var category = document.getElementById('eyhProvCat').value;
    var area = (document.getElementById('eyhProvArea').value || '').trim();
    var phone = yemenPhone(document.getElementById('eyhProvPhone').value);
    if (name.length < 2) return say('اكتب اسم المزوّد');
    if (!area) return say('اكتب منطقة المزوّد');
    if (!phone) return say('جوال المزوّد لازم يمني: 9 أرقام تبدأ بـ7 (مثال 777123456)');
    var prices = [];
    for (var i = 0; i < 3; i += 1) {
      var amt = num(document.getElementById('eyhPriceAmt' + i).value);
      var lbl = (document.getElementById('eyhPriceLabel' + i).value || '').trim() || (i === 0 ? 'السعر الأساسي' : 'سعر ' + (i + 1));
      if (amt > 0) prices.push({ label: lbl, amount: amt });
    }
    if (!prices.length) return say('حدد سعر واحد على الأقل');
    var account;
    try { account = accountPayload(phone); } catch (e) { return say(e.message); }
    var body = {
      name: name, category: category, area: area, phone: phone, city: 'صنعاء',
      description: (document.getElementById('eyhProvDesc').value || '').trim(),
      prices: prices,
    };
    if (account) body.account = account;
    btn.disabled = true;
    btn.textContent = 'جاري الحفظ…';
    call('/api/admin/providers', { method: 'POST', body: body }).then(function (res) {
      var prov = res.provider || {};
      return uploadAll('providers', prov.id).then(function (n) {
        var lines = ['<b>' + esc(prov.name) + '</b> انضاف تحت قسم «' + esc(prov.category) + '» بسعر ' +
          Number((prov.prices && prov.prices[0] || {}).amount || prov.price || 0).toLocaleString('en-US') + ' ريال.'];
        if (n) lines.push('الصور: ' + n + ' صورة (أول صورة غلاف).');
        if (res.account) {
          lines.push('حساب المزوّد: ' + copyLine(res.account.phone + ' / ' + (account ? account.pin : '••••••')));
          lines.push('<small>احفظ الرمز الآن — ما نعرضه مرة ثانية.</small>');
        }
        if (window.eyhServices && window.eyhServices.reload) window.eyhServices.reload();
        say('انضاف المزوّد: ' + prov.name);
        successCard('تمت إضافة المزوّد ✓', lines);
        var panel = document.getElementById('adminPanel');
        if (panel) renderAdminTab('services', panel);
      });
    }).catch(function (err) {
      say(err.message || 'ما قدرنا نحفظ المزوّد');
    }).then(function () {
      btn.disabled = false;
      btn.textContent = 'حفظ المزوّد وإضافة الصور';
    });
  }

  /* ── قوائم الإدارة: إخفاء/إظهار ── */
  function renderAdminTab(tab, panel) {
    if (!isAdmin()) return;
    if (tab === 'venues') return renderHalls(panel);
    if (tab === 'services') return renderProviders(panel);
  }

  /* تعديل بيانات الصالة من الإدارة — أهمها الرقم: أي رقم حقيقي يمسح علامة «محجوز». */
  function editHallPhone(id, list, panel) {
    var h = (list || []).filter(function (x) { return Number(x.id) === id; })[0] || {};
    var html = '<div class="form-grid eyhadm-form">' +
      '<div class="field full"><label>اسم الصالة *</label><input id="eyhEditName" value="' + esc(h.name || '') + '"></div>' +
      '<div class="field"><label>المنطقة</label><input id="eyhEditArea" value="' + esc(h.area || '') + '"></div>' +
      '<div class="field"><label>جوال الصالة (يظهر للعملاء)</label><input id="eyhEditPhone" inputmode="tel" value="' + esc(h.phone || '') + '" placeholder="7xxxxxxxx"></div>' +
      '<div class="field"><label>السعة</label><input id="eyhEditCap" type="number" inputmode="numeric" value="' + (h.capacity || '') + '"></div>' +
      '<div class="field"><label>السعر يبدأ من</label><input id="eyhEditPrice" type="number" inputmode="numeric" value="' + (h.price_from || '') + '"></div>' +
      '<div class="field"><label>العربون</label><input id="eyhEditDep" type="number" inputmode="numeric" value="' + (h.deposit_amount || 0) + '"></div>' +
      '<p class="eyhadm-hint full">' + (h.phone_is_reserved
        ? 'هذا رقم دخول محجوز (ما يطلع للعملاء ولا يفتح اتصال/واتساب). حط رقم الصالة الحقيقي وبتنشال العلامة تلقائياً.'
        : 'لو حطيت رقم في نطاق 77709xxxxx بيرجع محجوز تلقائياً — استخدم رقم الصالة الحقيقي.') + '</p>' +
      '</div><button class="primary full" id="eyhEditSave">حفظ التعديل</button>';
    window.openModal('تعديل بيانات الصالة', html);
    document.getElementById('eyhEditSave').addEventListener('click', function () {
      var btn = document.getElementById('eyhEditSave');
      var body = {
        name: (document.getElementById('eyhEditName').value || '').trim(),
        area: (document.getElementById('eyhEditArea').value || '').trim(),
        capacity: num(document.getElementById('eyhEditCap').value),
        price_from: num(document.getElementById('eyhEditPrice').value),
        deposit_amount: num(document.getElementById('eyhEditDep').value),
      };
      var phoneRaw = (document.getElementById('eyhEditPhone').value || '').trim();
      if (phoneRaw) {
        var ph = yemenPhone(phoneRaw);
        if (!ph) return say('رقم جوال الصالة لازم يمني: 9 أرقام تبدأ بـ7 (مثال 777123456)');
        body.phone = ph;
      }
      btn.disabled = true;
      btn.textContent = 'جاري الحفظ…';
      call('/api/admin/halls/' + id, { method: 'PATCH', body: body }).then(function (res) {
        var hall = res.hall || {};
        say(hall.phone_is_reserved ? 'انحفظ — الرقم لسه محجوز وما يظهر للعملاء' : 'انحفظ الرقم وصار ظاهر للعملاء');
        if (typeof window.closeModal === 'function') window.closeModal();
        if (window.eyhApi && window.eyhApi.refresh) window.eyhApi.refresh();
        renderHalls(panel);
      }).catch(function (err) {
        say(err.message || 'ما قدرنا نحفظ التعديل');
        btn.disabled = false;
        btn.textContent = 'حفظ التعديل';
      });
    });
  }

  function renderHalls(panel) {
    call('/api/admin/halls').then(function (res) {
      var list = res.halls || [];
      panel.innerHTML = '<div class="eyhadm-actions"><button class="primary" onclick="window.eyhAdminAdd.hall()">＋ إضافة صالة</button></div>' +
        (list.length ? '<div class="eyhadm-list">' + list.map(function (h) {
          return '<div class="eyhadm-row' + (h.visible ? '' : ' off') + '">' +
            '<div class="eyhadm-row-main"><b>' + esc(h.name) + '</b>' +
            '<small>' + esc(h.area) + ' · ' + esc(h.occasion) + ' · ' + h.capacity + ' شخص · ' + Number(h.price_from).toLocaleString('en-US') + ' ريال' +
            (h.phone ? ' · ' + esc(h.phone) : '') + (h.owner_phone ? ' · مالك: ' + esc(h.owner_phone) : '') +
            (h.phone_is_reserved ? ' · <b class="eyhadm-badge">رقم محجوز — مخفي عن العملاء</b>' : '') + '</small></div>' +
            '<div class="eyhadm-row-actions">' +
            '<button class="mini-btn" data-edit="' + h.id + '">تعديل الرقم</button>' +
            '<button class="mini-btn" data-hall="' + h.id + '" data-visible="' + (h.visible ? '1' : '0') + '">' +
            (h.visible ? 'إخفاء' : 'إظهار') + '</button></div></div>';
        }).join('') + '</div>' : '<div class="empty">ما فيه صالات بعد — اضغط «إضافة صالة».</div>');
      panel.querySelectorAll('[data-edit]').forEach(function (b) {
        b.addEventListener('click', function () { editHallPhone(Number(b.getAttribute('data-edit')), list, panel); });
      });
      panel.querySelectorAll('[data-hall]').forEach(function (b) {
        b.addEventListener('click', function () {
          var id = Number(b.getAttribute('data-hall'));
          var next = b.getAttribute('data-visible') === '1' ? false : true;
          b.disabled = true;
          call('/api/admin/halls/' + id, { method: 'PATCH', body: { visible: next } }).then(function () {
            say(next ? 'الصالة رجعت تظهر للعملاء' : 'الصالة انخفت من التطبيق');
            if (window.eyhApi && window.eyhApi.refresh) window.eyhApi.refresh();
            renderHalls(panel);
          }).catch(function (err) {
            say(err.message || 'ما قدرنا نحدّث الصالة');
            b.disabled = false;
          });
        });
      });
    }).catch(function (err) {
      panel.innerHTML = '<div class="empty">' + esc(err.message || 'ما قدرنا نجيب الصالات') + '</div>';
    });
  }

  function renderProviders(panel) {
    call('/api/admin/providers').then(function (res) {
      var list = res.providers || [];
      panel.innerHTML = '<div class="eyhadm-actions"><button class="primary" onclick="window.eyhAdminAdd.provider()">＋ إضافة مزوّد خدمة</button></div>' +
        (list.length ? '<div class="eyhadm-list">' + list.map(function (p) {
          var price = Number((p.prices && p.prices[0] || {}).amount || p.price || 0);
          return '<div class="eyhadm-row' + (p.status === 'published' ? '' : ' off') + '">' +
            '<div class="eyhadm-row-main"><b>' + esc(p.name) + '</b>' +
            '<small>' + esc(p.category) + ' · ' + esc(p.area || p.city) + ' · ' + price.toLocaleString('en-US') + ' ريال' +
            (p.phone ? ' · ' + esc(p.phone) : '') + '</small></div>' +
            '<button class="mini-btn" data-prov="' + p.id + '" data-status="' + esc(p.status) + '">' +
            (p.status === 'published' ? 'إخفاء' : 'إظهار') + '</button></div>';
        }).join('') + '</div>' : '<div class="empty">ما فيه مزوّدين بعد — اضغط «إضافة مزوّد خدمة».</div>');
      panel.querySelectorAll('[data-prov]').forEach(function (b) {
        b.addEventListener('click', function () {
          var id = Number(b.getAttribute('data-prov'));
          var next = b.getAttribute('data-status') === 'published' ? 'hidden' : 'published';
          b.disabled = true;
          call('/api/admin/providers/' + id, { method: 'PATCH', body: { status: next } }).then(function () {
            say(next === 'hidden' ? 'المزوّد انخفى من التطبيق' : 'المزوّد رجع يظهر للعملاء');
            if (window.eyhServices && window.eyhServices.reload) window.eyhServices.reload();
            renderProviders(panel);
          }).catch(function (err) {
            say(err.message || 'ما قدرنا نحدّث المزوّد');
            b.disabled = false;
          });
        });
      });
    }).catch(function (err) {
      panel.innerHTML = '<div class="empty">' + esc(err.message || 'ما قدرنا نجيب المزوّدين') + '</div>';
    });
  }

  /* نضيف أزرارنا أعلى تبويبي الصالات والمزوّدين بعد أي رسم للوحة. */
  function hook() {
    var current = window.adminTab;
    if (typeof current !== 'function' || current.__eyhAdminAdd) return;
    var wrapped = function (t, el) {
      var out = current.apply(this, arguments);
      if (t === 'venues' || t === 'services') {
        var panel = document.getElementById('adminPanel');
        if (panel && isAdmin()) renderAdminTab(t, panel);
      }
      return out;
    };
    wrapped.__eyhAdminAdd = true;
    window.adminTab = wrapped;
  }

  function copy(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { say('اننسخ'); }, function () { say(text); });
        return;
      }
    } catch (e) { /* نكمل البديل */ }
    var t = document.createElement('textarea');
    t.value = text;
    document.body.appendChild(t);
    t.select();
    try { document.execCommand('copy'); say('اننسخ'); } catch (e) { say(text); }
    t.remove();
  }

  window.eyhAdminAdd = { hall: openHall, provider: openProvider, copy: copy, refresh: renderAdminTab };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook);
  else hook();
  setInterval(hook, 3000);
})();

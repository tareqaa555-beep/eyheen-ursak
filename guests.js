/**
 * guests.js — «دعوة الضيوف»
 *
 * ثلاث طرق لإدخال الضيوف:
 *  ١) استيراد من جهات الاتصال (Contact Picker — كروم على أندرويد فقط، بطلب إذن بعد الضغط)
 *  ٢) رفع ملف .vcf يُقرأ على الجهاز نفسه — الملف ما يطلع من الجوال
 *  ٣) لصق الأرقام (البديل في كل المتصفحات)
 * الثلاث كلها تمر على شاشة مراجعة: توحيد الأرقام اليمنية، حذف المكرر، وتأشير اللي تبيه.
 * ما يطلع من الجهاز إلا الأرقام المؤكدة، ولكل ضيف رابط دعوة خاص (/r/<token>).
 */
(function () {
  'use strict';
  var M = window.MTK;
  if (!M) return;

  var data = null;
  var review = null; // { source: 'contacts'|'file'|'paste', rows: [...], skipped: 0 }
  var WA = {
    pending: ['background:#fff5e8;color:#8a5a16', 'لم يرد'],
    confirmed: ['background:#eef7f1;color:#225f45', 'مؤكد'],
    declined: ['background:#fdeeee;color:#b23b3b', 'اعتذر'],
  };

  /* ───────────────────────── توحيد الأرقام ───────────────────────── */

  /** يرجّع 7xxxxxxxx (تسعة أرقام) لليمني المحمول، أو '' لما يكون مو رقماً يمنياً. */
  function normPhone(raw) {
    var s = String(raw == null ? '' : raw).trim().replace(/^tel:/i, '');
    s = s.replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 1632); });
    s = s.replace(/[^\d+]/g, '');
    if (s.charAt(0) === '+') s = s.slice(1);
    if (s.indexOf('00') === 0) s = s.slice(2);
    if (s.indexOf('967') === 0) s = s.slice(3);
    s = s.replace(/^0+/, '');
    return /^7\d{8}$/.test(s) ? s : '';
  }

  /** «777 123 456» → «777123456» للعرض. */
  function prettyPhone(p) {
    return /^\d{9}$/.test(p) ? p.slice(0, 3) + ' ' + p.slice(3, 6) + ' ' + p.slice(6) : p;
  }

  function cleanName(raw) {
    var s = String(raw == null ? '' : raw).replace(/\\n/gi, ' ').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
    return s.replace(/\s+/g, ' ').trim().slice(0, 60);
  }

  /* ───────────────────────── قراءة ملف .vcf على الجهاز ───────────────────────── */

  /** فكّ ترميز QUOTED-PRINTABLE (بعض تصديرات الأندرويد القديمة) مع UTF-8. */
  function decodeQP(str) {
    var out = [];
    for (var i = 0; i < str.length; i += 1) {
      var ch = str.charAt(i);
      if (ch === '=' && /^[0-9A-Fa-f]{2}$/.test(str.substr(i + 1, 2))) {
        out.push(parseInt(str.substr(i + 1, 2), 16));
        i += 2;
      } else {
        out.push(ch.charCodeAt(0) & 0xff);
      }
    }
    try {
      return new TextDecoder('utf-8').decode(new Uint8Array(out));
    } catch (e) {
      return str;
    }
  }

  function parseVcf(text) {
    var raw = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    var lines = [];
    raw.forEach(function (line) {
      if (/^[ \t]/.test(line) && lines.length) lines[lines.length - 1] += line.slice(1);
      else lines.push(line);
    });

    var out = [];
    var cur = null;
    function flush() {
      if (cur && cur.tels.length) {
        cur.tels.forEach(function (tel) {
          out.push({ name: cur.name, phone: tel });
        });
      }
      cur = null;
    }

    lines.forEach(function (line) {
      var up = line.toUpperCase();
      if (up.indexOf('BEGIN:VCARD') === 0) { flush(); cur = { name: '', tels: [] }; return; }
      if (up.indexOf('END:VCARD') === 0) { flush(); return; }
      if (!cur) return;

      var colon = line.indexOf(':');
      if (colon < 0) return;
      var head = up.slice(0, colon);
      var value = line.slice(colon + 1);
      if (/ENCODING=QUOTED-PRINTABLE/.test(head)) value = decodeQP(value);

      if (/^FN[;:]/.test(head) || head === 'FN') {
        if (!cur.name) cur.name = cleanName(value);
      } else if (/^N[;:]/.test(head) || head === 'N') {
        if (!cur.name) {
          var parts = value.split(';');
          cur.name = cleanName([parts[1], parts[0]].filter(Boolean).join(' '));
        }
      } else if (head.indexOf('TEL') === 0) {
        cur.tels.push(value);
      }
    });
    flush();
    return out;
  }

  /* ───────────────────────── قراءة نص ملصوق ───────────────────────── */

  function parseTextList(text) {
    var out = [];
    function numTok(t) { return /^[+\d\u0660-\u0669][\d\u0660-\u0669\-()]*$/.test(t); }
    String(text || '').split('\n').forEach(function (line) {
      var tokens = line.trim().split(/[\s,،\t]+/).filter(Boolean);
      if (!tokens.length) return;
      var phone = '';
      var used = [];
      for (var i = 0; i < tokens.length && !phone; i += 1) {
        for (var n = Math.min(4, tokens.length - i); n >= 1; n -= 1) {
          var run = tokens.slice(i, i + n);
          if (!run.every(numTok)) continue;
          var p = normPhone(run.join(''));
          if (p) {
            phone = p;
            used = tokens.slice(0, i).concat(tokens.slice(i + n));
            break;
          }
        }
      }
      if (phone) out.push({ name: used.join(' '), phone: phone });
    });
    return out;
  }

  /* ───────────────────────── شاشة المراجعة ───────────────────────── */

  function rowsFromItems(items) {
    var existing = {};
    ((data && data.guests) || []).forEach(function (g) { existing[String(g.phone)] = true; });
    var seen = {};
    var rows = [];
    var skipped = 0;
    (items || []).forEach(function (it) {
      var p = normPhone(it && it.phone);
      if (!p) { skipped += 1; return; }
      if (seen[p]) return;
      seen[p] = true;
      rows.push({ name: cleanName(it.name) || 'ضيف', phone: p, exists: !!existing[p], on: !existing[p] });
    });
    return { rows: rows, skipped: skipped };
  }

  function reviewCounts() {
    var rows = (review && review.rows) || [];
    var picked = rows.filter(function (r) { return r.on; }).length;
    var dup = rows.filter(function (r) { return r.exists; }).length;
    return { total: rows.length, picked: picked, dup: dup };
  }

  function paintReview() {
    var box = document.getElementById('mtkGvRows');
    var btn = document.getElementById('mtkGvSave');
    var info = document.getElementById('mtkGvInfo');
    if (!box) return;
    var c = reviewCounts();
    if (info) {
      info.innerHTML = '<b>' + c.picked + '</b> من ' + c.total + ' محدَّد' +
        (c.dup ? ' · <span style="color:#a06a12">' + c.dup + ' موجود عندك مسبقاً</span>' : '') +
        (review && review.skipped ? ' · تجاهلنا ' + review.skipped + ' رقماً مو يمني موبايل' : '');
    }
    box.innerHTML = (review.rows.length ? review.rows.map(function (r, i) {
      return '<label style="display:flex;gap:9px;align-items:center;border:1px solid var(--line);border-radius:12px;padding:9px;margin-bottom:7px;' +
        (r.exists ? 'opacity:.62;' : '') + '">' +
        '<input type="checkbox" data-i="' + i + '" ' + (r.on ? 'checked' : '') + (r.exists ? ' disabled' : '') +
        ' onchange="window.mtkGvToggle(' + i + ',this.checked)" style="width:18px;height:18px;flex:0 0 auto">' +
        '<span style="flex:1"><b style="font-size:12.5px;display:block">' + M.esc(r.name) + '</b>' +
        '<span class="muted" style="font-size:10.5px;direction:ltr;display:inline-block">' + prettyPhone(r.phone) + '</span></span>' +
        (r.exists ? '<span class="pill" style="font-size:9.5px;background:#f2f2f2;color:#777">موجود</span>' : '') +
        '</label>';
    }).join('') : '<div class="empty">ما لقينا أرقام يمنية في هذا المصدر.</div>');
    if (btn) {
      btn.disabled = !c.picked;
      btn.textContent = c.picked ? 'أضف ' + c.picked + ' ضيفاً وأجهّز الروابط' : 'ما فيه أرقام محدَّدة';
    }
  }

  function openReview(items, source, label) {
    var out = rowsFromItems(items);
    if (!out.rows.length) {
      M.toast('ما لقينا أرقام يمنية موبايل — جرّب طريقة أخرى');
      return;
    }
    review = { rows: out.rows, skipped: out.skipped, source: source };
    M.sheet('راجع الضيوف قبل الإضافة',
      '<p class="muted" style="font-size:11.5px;margin-top:0">' + M.esc(label) + '. ما ينضاف إلا اللي تؤشّره — ' +
      'ولا رقم يطلع من جوالك قبل ما تضغط الزر.</p>' +
      '<div id="mtkGvInfo" style="font-size:11.5px;margin:6px 0 10px"></div>' +
      '<div style="display:flex;gap:6px;margin-bottom:8px">' +
      '<button class="mini-btn" style="flex:1;padding:7px;font-size:11px" onclick="window.mtkGvAll(true)">حدّد الكل</button>' +
      '<button class="mini-btn" style="flex:1;padding:7px;font-size:11px" onclick="window.mtkGvAll(false)">ألغِ الكل</button>' +
      '</div>' +
      '<div id="mtkGvRows" style="max-height:46vh;overflow:auto;padding-left:2px"></div>' +
      '<button class="primary full" id="mtkGvSave" style="margin-top:6px" onclick="window.mtkGvSave()">أضف</button>');
    paintReview();
  }

  window.mtkGvToggle = function (i, on) {
    if (!review || !review.rows[i] || review.rows[i].exists) return;
    review.rows[i].on = !!on;
    paintReview();
  };

  window.mtkGvAll = function (on) {
    if (!review) return;
    review.rows.forEach(function (r) { r.on = !!on && !r.exists; });
    paintReview();
  };

  window.mtkGvSave = function () {
    if (!review) return;
    var picked = review.rows.filter(function (r) { return r.on; });
    if (!picked.length) { M.toast('حدّد ضيفاً واحداً على الأقل'); return; }
    var btn = document.getElementById('mtkGvSave');
    M.busy(btn, true, 'جاري الإضافة…');
    M.call('/api/guests', {
      method: 'POST',
      body: { guests: picked.map(function (r) { return { name: r.name, phone: r.phone }; }) },
    }).then(function (d) {
      M.closeSheet();
      review = null;
      M.toast(d.message || 'انضافوا');
      render();
    }).catch(function (e) { M.busy(btn, false); M.toast(e.message); });
  };

  /* ───────────────────────── الطرق الثلاث ───────────────────────── */

  function pickerSupported() {
    return !!(navigator.contacts && typeof navigator.contacts.select === 'function');
  }

  /** ١) Contact Picker — الإذن يُطلب هنا فقط، بعد ضغط الزر. */
  window.mtkGuestFromContacts = function () {
    if (!pickerSupported()) { M.toast('جهات الاتصال تحتاج كروم على أندرويد'); return; }
    navigator.contacts.select(['name', 'tel'], { multiple: true }).then(function (list) {
      var items = [];
      (list || []).forEach(function (c) {
        var name = (c.name && c.name[0]) || '';
        (c.tel || []).forEach(function (tel) { items.push({ name: name, phone: tel }); });
      });
      if (!items.length) { M.toast('ما اخترت أحداً'); return; }
      openReview(items, 'contacts', 'اخترت ' + list.length + ' من جهات اتصالك');
    }).catch(function (e) {
      if (e && (e.name === 'AbortError' || e.name === 'InvalidStateError')) return;
      M.toast('ما قدرنا نفتح جهات الاتصال — استخدم ملف .vcf أو الصق الأرقام');
    });
  };

  /** يقرأ ملف .vcf محلياً (FileReader) ثم يفتح المراجعة — بلا أي رفع للسيرفر. */
  function readVcfFile(file, button) {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { M.toast('الملف كبير — ٨ ميجا كحد أقصى'); return; }
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var items = parseVcf(String(reader.result || ''));
        openReview(items, 'file', 'قرأنا الملف على جوالك (' + items.length + ' رقم)');
      } catch (e) {
        M.toast('ما قدرنا نقرأ الملف — تأكد إنه ملف جهات اتصال .vcf');
      }
    };
    reader.onerror = function () { M.toast('ما قدرنا نفتح الملف'); };
    reader.readAsText(file, 'UTF-8');
  }

  /** ٢) ملف .vcf — يقرأ على الجهاز، ما ينرفع للسيرفر. */
  window.mtkGuestFromFile = function () {
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.vcf,text/vcard,text/x-vcard,text/directory';
    inp.style.display = 'none';
    inp.addEventListener('change', function () {
      readVcfFile(inp.files && inp.files[0]);
      inp.remove();
    });
    document.body.appendChild(inp);
    inp.click();
  };

  /** ٣) لصق الأرقام — نفس الشاشة لكن بمراجعة وتوحيد أرقام. */
  window.mtkGuestAdd = function () {
    M.sheet('الصق أرقام الضيوف',
      '<p class="muted" style="font-size:11.5px;margin-top:0">كل سطر ضيف واحد: الاسم والرقم. مثال:<br>أحمد علي 777123456<br>777999888 سارة<br>ويمكن لصق أرقام فقط بدون أسماء.</p>' +
      '<textarea id="mtkGuestText" rows="6" placeholder="أحمد علي 777123456&#10;777999888 سارة" style="width:100%;border:1px solid var(--line);border-radius:14px;padding:11px;font-family:inherit;font-size:13px"></textarea>' +
      '<div class="muted" style="font-size:11px;margin:8px 0">نوحّد الأرقام اليمنية ونحذف المكرر تلقائياً — الحد ٣٠٠ في المرة</div>' +
      '<button class="primary full" id="mtkGuestSave" onclick="window.mtkGuestSave()">أضف وأجهّز الروابط</button>');
    window.mtkGuestSave = function () {
      var text = (document.getElementById('mtkGuestText') || {}).value || '';
      if (!text.trim()) { M.toast('الصق أرقام الضيوف'); return; }
      var items = parseTextList(text).slice(0, 300);
      if (!items.length) { M.toast('ما لقينا أرقاماً في النص'); return; }
      openReview(items, 'paste', 'من النص اللي لصقته');
    };
  };

  /* ───────────────────────── الشاشة ───────────────────────── */

  function importButtons() {
    var html = '';
    if (pickerSupported()) {
      html += '<button class="primary full" style="margin-top:10px" onclick="window.mtkGuestFromContacts()">📱 استورد من جهات الاتصال</button>';
    }
    html += '<button class="mini-btn full" style="margin-top:7px;padding:10px;font-size:12px" onclick="window.mtkGuestFromFile()">📄 ارفع ملف جهات الاتصال (.vcf)</button>';
    html += '<button class="mini-btn full" style="margin-top:7px;padding:10px;font-size:12px" onclick="window.mtkGuestAdd()">⌨️ الصق الأرقام</button>';
    return html;
  }

  function paint(body) {
    if (!M.signedIn()) {
      body.innerHTML = '<div class="empty">سجّل دخولك عشان تضيف ضيوف مناسبتك وترسل لهم دعواتهم.</div>' +
        '<button class="primary full" style="margin-top:10px" onclick="window.openLogin()">تسجيل الدخول</button>';
      return;
    }
    var c = (data && data.counts) || { total: 0, confirmed: 0, declined: 0, pending: 0, confirmed_headcount: 0 };
    var list = (data && data.guests) || [];

    body.innerHTML =
      ((window.MTKInvite && window.MTKInvite.card) ? window.MTKInvite.card() : '') +
      '<div class="section-card" style="margin-bottom:12px">' +
      '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;text-align:center">' +
      '<div><div class="muted" style="font-size:10px">الكل</div><b style="font-size:16px">' + c.total + '</b></div>' +
      '<div><div class="muted" style="font-size:10px">مؤكد</div><b style="font-size:16px;color:#225f45">' + c.confirmed + '</b></div>' +
      '<div><div class="muted" style="font-size:10px">اعتذر</div><b style="font-size:16px;color:#b23b3b">' + c.declined + '</b></div>' +
      '<div><div class="muted" style="font-size:10px">لم يرد</div><b style="font-size:16px;color:#a06a12">' + c.pending + '</b></div>' +
      '</div>' +
      '<div style="margin-top:10px;background:#eef7f1;border:1px solid #cfe6d8;border-radius:14px;padding:10px;text-align:center">' +
      '<b style="font-size:19px;color:#225f45">' + c.confirmed_headcount + '</b>' +
      '<div class="muted" style="font-size:10.5px">حضور مؤكد (مع المرافقين)</div></div>' +
      importButtons() +
      '<div class="muted" style="font-size:10px;margin-top:8px;text-align:center">من جهات الاتصال أو ملف أو لصق — تراجع الأسماء والأرقام قبل ما ينضاف أي شي.</div>' +
      '</div>' +
      (list.length ? '<div class="section-card"><b style="font-size:13px">ضيوفك</b>' +
        '<div class="muted" style="font-size:10.5px;margin:4px 0 10px">كل ضيف عنده رابطه الخاص — ما يشوف غيره ولا يشوف ردود الباقين. واتساب أو SMS تطلع من رقمك أنت، والمشغّل يحاسبك على رسائلك — إحنا ما نرسل شي.</div>' +
        list.map(function (g) {
          var st = WA[g.status] || WA.pending;
          return '<div style="border:1px solid var(--line);border-radius:14px;padding:10px;margin-bottom:8px">' +
            '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center">' +
            '<div style="flex:1"><b style="font-size:12.5px">' + M.esc(g.name) + '</b>' +
            '<div class="muted" style="font-size:10.5px;direction:ltr;text-align:right">' + M.esc(prettyPhone(g.phone)) + (g.status === 'confirmed' && g.headcount ? ' · ' + g.headcount + ' أشخاص' : '') + '</div></div>' +
            '<span class="pill" style="font-size:10px;' + st[0] + '">' + st[1] + '</span></div>' +
            '<div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap">' +
            (g.wa_link ? '<a class="mini-btn" id="mtkWa' + g.id + '" data-gid="' + g.id + '" style="flex:1;padding:8px;font-size:11px;text-align:center;text-decoration:none;background:#eef7f1;border-color:#cfe6d8;color:#225f45" href="' + M.esc(waHref(g)) + '" target="_blank" rel="noopener">واتساب</a>' : '') +
            (smsNumber(g.phone) ? '<a class="mini-btn" id="mtkSms' + g.id + '" style="flex:1;padding:8px;font-size:11px;text-align:center;text-decoration:none" href="' + M.esc(smsHref(g)) + '" onclick="return window.mtkGuestSms(' + g.id + ')">رسالة SMS</a>' : '') +
            '<button class="mini-btn" style="flex:1;padding:8px;font-size:11px" onclick="window.mtkGuestCopyText(' + g.id + ')">نسخ النص</button>' +
            '<button class="mini-btn" style="flex:0 0 auto;padding:8px 10px;font-size:11px" onclick="window.mtkGuestMark(' + g.id + ',\'confirmed\')">حضر</button>' +
            '<button class="mini-btn" style="flex:0 0 auto;padding:8px 10px;font-size:11px" onclick="window.mtkGuestMark(' + g.id + ',\'declined\')">اعتذر</button>' +
            '<button class="mini-btn" style="flex:0 0 auto;padding:8px 10px;font-size:11px" onclick="window.mtkGuestDel(' + g.id + ')">حذف</button>' +
            '</div>' +
            ((g.wa_link || smsNumber(g.phone)) ? '<div class="muted" style="font-size:9.5px;margin-top:6px;text-align:center">الرسائل تُرسل من رقمك ورصيدك</div>' : '') +
            '</div>';
        }).join('') + '</div>'
        : '<div class="empty">ما أضفت ضيوف بعد.<br>استورد من جهات الاتصال، أو ارفع ملفها، أو الصق أرقامهم — وكل واحد يوصله رابطه الخاص.</div>');
  }

  function render() {
    var body = document.getElementById('guestsBody');
    if (!body) return;
    if (!M.signedIn()) { paint(body); return; }
    body.innerHTML = '<div class="empty">جاري التحميل…</div>';
    var invReady = (window.MTKInvite && window.MTKInvite.load) ? window.MTKInvite.load() : Promise.resolve(null);
    invReady.then(function () {
      return M.call('/api/guests');
    }).then(function (d) {
      data = d;
      if (window.MTKInvite && window.MTKInvite.setSample) window.MTKInvite.setSample((d && d.guests) || []);
      paint(body);
    }).catch(function (e) {
      body.innerHTML = '<div class="empty">' + M.esc(e.message) + '</div>';
    });
  }

  function findGuest(id) {
    var list = (data && data.guests) || [];
    for (var i = 0; i < list.length; i += 1) if (Number(list[i].id) === Number(id)) return list[i];
    return null;
  }

  /** نص الدعوة لضيف واحد — من بيانات الدعوة المحفوظة، ثم نص الخادم، ثم بناء محلي. */
  function inviteText(g) {
    if (window.MTKInvite && window.MTKInvite.message) {
      var t = window.MTKInvite.message(g.name, g.rsvp_url);
      if (t) return t;
    }
    if (g.message) return g.message;
    return 'السلام عليكم ' + g.name + '، تشرفنا بدعوتك. أكّد حضورك من رابطك الخاص: ' + g.rsvp_url;
  }

  /** رابط واتساب مبني من نفس نص الدعوة الحالي (بيانات الدعوة المحفوظة). */
  function waHref(g) {
    var digits = String(g.phone || '').replace(/[^\d]/g, '');
    if (digits.indexOf('00') === 0) digits = digits.slice(2);
    if (digits.indexOf('967') === 0 && digits.length > 9) digits = digits.slice(3);
    digits = digits.replace(/^0+/, '');
    if (!/^7\d{8}$/.test(digits)) return '';
    return 'https://wa.me/967' + digits + '?text=' + encodeURIComponent(inviteText(g));
  }

  /** بعد تعديل بيانات الدعوة: نحدّث روابط واتساب وSMS لكل ضيف بدون إعادة رسم الشاشة. */
  function syncLinks() {
    var list = (data && data.guests) || [];
    for (var i = 0; i < list.length; i += 1) {
      var g = list[i];
      var wa = document.getElementById('mtkWa' + g.id);
      if (wa) wa.href = waHref(g);
      var sm = document.getElementById('mtkSms' + g.id);
      if (sm) sm.href = smsHref(g);
    }
  }

  /** رقم الرسائل لأداة sms: — أرقام فقط بلا + ولا مسافات ولا شرطات (9677xxxxxxxx). */
  function smsNumber(raw) {
    var s = String(raw == null ? '' : raw).replace(/[\u0660-\u0669]/g, function (d) {
      return String(d.charCodeAt(0) - 1632);
    }).replace(/[^\d]/g, '');
    if (s.indexOf('00') === 0) s = s.slice(2);
    if (s.indexOf('967') === 0) s = s.slice(3);
    s = s.replace(/^0+/, '');
    return /^7\d{8}$/.test(s) ? '967' + s : '';
  }

  /** رابط تطبيق الرسائل في الجوال — الإرسال من رقمه وبحسبته، لا خوادم عندنا. */
  function smsHref(g) {
    var num = smsNumber(g.phone);
    return num ? 'sms:' + num + '?body=' + encodeURIComponent(inviteText(g)) : '';
  }

  function copyText(text, okMsg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { M.toast(okMsg); }, function () { M.toast(text); });
        return;
      }
    } catch (e) { /* البديل */ }
    var t = document.createElement('textarea');
    t.value = text; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); M.toast(okMsg); } catch (e) { M.toast(text.slice(0, 40)); }
    t.remove();
  }

  window.mtkGuestCopyText = function (id) {
    var g = findGuest(id);
    if (!g) return;
    copyText(inviteText(g), 'اننسخ نص دعوة ' + g.name);
  };

  /** نسخ صامت قبل فتح تطبيق الرسائل — بعض المتصفحات تتجاهل body= في روابط sms:. */
  function copyForSms(text) {
    var done = false;
    try {
      var t = document.createElement('textarea');
      t.value = text;
      t.setAttribute('readonly', '');
      t.style.position = 'fixed';
      t.style.top = '-1000px';
      t.style.opacity = '0';
      document.body.appendChild(t);
      t.select();
      try { t.setSelectionRange(0, text.length); } catch (e) { /* بعض المتصفحات */ }
      done = document.execCommand('copy');
      t.remove();
    } catch (e) { done = false; }
    if (!done && navigator.clipboard && navigator.clipboard.writeText) {
      try { navigator.clipboard.writeText(text); done = true; } catch (e) { done = false; }
    }
    M.toast(done ? 'النص منسوخ، الصقه في الرسالة' : 'ما قدرنا ننسخ تلقائياً — اضغط «نسخ النص» بعده');
  }

  /** الضغط على «رسالة SMS»: ينسخ النص أولاً ثم يفتح تطبيق الرسائل (الرابط يكمّل بنفسه). */
  window.mtkGuestSms = function (id) {
    var g = findGuest(id);
    if (g) copyForSms(inviteText(g));
    return true;
  };

  window.mtkGuestCopy = function (id) {
    var g = findGuest(id);
    if (!g) return;
    var text = g.rsvp_url;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { M.toast('اننسخ رابط ' + g.name); }, function () { M.toast(text); });
        return;
      }
    } catch (e) { /* البديل */ }
    var t = document.createElement('textarea');
    t.value = text; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); M.toast('اننسخ الرابط'); } catch (e) { M.toast(text.slice(0, 40)); }
    t.remove();
  };

  window.mtkGuestMark = function (id, status) {
    M.call('/api/guests/' + id, { method: 'PATCH', body: { status: status, headcount: status === 'confirmed' ? 1 : 0 } })
      .then(function () { M.toast('تم التسجيل'); render(); })
      .catch(function (e) { M.toast(e.message); });
  };

  window.mtkGuestDel = function (id) {
    if (!window.confirm('تحذف هذا الضيف من الدعوة؟')) return;
    M.call('/api/guests/' + id, { method: 'DELETE' })
      .then(function () { M.toast('انحذف'); render(); })
      .catch(function (e) { M.toast(e.message); });
  };

  window.MTKGuests = {
    render: render,
    syncLinks: syncLinks,
    _norm: normPhone,
    _vcf: parseVcf,
    _text: parseTextList,
    _sms: smsHref,
    _smsNum: smsNumber,
    _review: openReview,
    _readFile: readVcfFile,
  };

  M.addTool({ id: 'guests', label: 'دعوة الضيوف', icon: '💌', action: 'window.MTK.go(\'guests\')' });

  document.addEventListener('DOMContentLoaded', function () {
    M.screen('guests', 'دعوة الضيوف', 'استورد من جهات اتصالك أو ارفع ملفها أو الصق الأرقام — ولكل ضيف رابط يؤكد منه حضوره');
    M.onGo('guests', function () { render(); });
  });
})();

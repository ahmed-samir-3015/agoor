/* أجور المصنع — التطبيق */
(function () {
  'use strict';

  var C = window.Calc;
  var DEMO = /(\?|&)demo=1/.test(location.search);
  var KEY = DEMO ? 'agoor_demo_v1' : 'agoor_v1';

  var TILE_ROLES = [
    { id: 'bresta', name: 'بريستا' },
    { id: 'makana', name: 'مكنة' },
    { id: 'ardiya', name: 'أرضية' },
    { id: 'gali', name: 'مقشطة جالي' },
    { id: 'taneem', name: 'مقشطة تنعيم' }
  ];
  var ROLE_NAME = {};
  TILE_ROLES.forEach(function (r) { ROLE_NAME[r.id] = r.name; });
  var SECTION_NAME = { tile: 'مصنع البلاط', interlock: 'مصنع الانترلوك', truck: 'العربية' };

  /* ---------- التخزين ---------- */
  function defaultSettings() {
    return {
      factoryName: 'مصنع الأميرة',
      tileRates: { bresta: 0, makana: 0, ardiya: 0, gali: 0, taneem: 0 },
      crews: [
        { id: 'c1', name: 'طقم محمد شعبان', rate: 17 },
        { id: 'c2', name: 'طقم عبده مناور', rate: 15 }
      ],
      truck: { driver: 300, worker: 250, trip: 250 }
    };
  }
  function emptyDB() {
    return { v: 1, settings: defaultSettings(), workers: [], days: {}, advances: [], overrides: {} };
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var db = JSON.parse(raw);
        if (!db.settings) db.settings = defaultSettings();
        db.days = db.days || {}; db.advances = db.advances || []; db.overrides = db.overrides || {}; db.frozen = db.frozen || {};
        return db;
      }
    } catch (e) { console.warn(e); }
    return DEMO ? demoDB() : emptyDB();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(DB)); }
    catch (e) { alert('مش قادر أحفظ البيانات على الجهاز. جرّب تفضّي مساحة.'); }
  }

  var DB = load();
  var S = { tab: 'day', date: C.todayStr(), editing: null, advanceWorker: null };
  if (C.parseYmd(S.date).getDay() === 5) S.date = C.addDays(S.date, -1);  /* الجمعة راحة */
  var hashTab = (location.hash || '').replace('#', '');
  if (['day', 'settle', 'workers', 'settings'].indexOf(hashTab) !== -1) S.tab = hashTab;

  function uid(p) { return (p || 'w') + Math.random().toString(36).slice(2, 8); }
  function day(dateStr) {
    if (!DB.days[dateStr]) DB.days[dateStr] = { present: [], tileMetres: {}, crewMetres: {}, trips: [] };
    var d = DB.days[dateStr];
    d.present = d.present || []; d.tileMetres = d.tileMetres || {}; d.crewMetres = d.crewMetres || {}; d.trips = d.trips || [];
    return d;
  }
  function isPresent(dateStr, id) { return !!(DB.days[dateStr] && DB.days[dateStr].present.indexOf(id) !== -1); }
  function togglePresent(dateStr, id) {
    var d = day(dateStr);
    var i = d.present.indexOf(id);
    if (i === -1) d.present.push(id); else d.present.splice(i, 1);
    save();
  }
  function activeWorkers(section) {
    return DB.workers.filter(function (w) { return w.active !== false && (!section || w.section === section); });
  }
  function workerById(id) { return DB.workers.filter(function (w) { return w.id === id; })[0]; }

  /* ---------- أدوات عرض ---------- */
  function fmt(n) {
    n = Number(n) || 0;
    var neg = n < 0;
    var a = Math.abs(Math.round(n * 100) / 100);
    var s = Number.isInteger(a) ? String(a) : a.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    var p = s.split('.');
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + p.join('.');
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function num(v) { return (v === null || v === undefined || v === '') ? '' : v; }
  function money(n) { return fmt(n) + ' ج'; }

  /* ---------- الهيكل ---------- */
  var main = document.getElementById('main');

  function render() {
    document.getElementById('app').classList.toggle('is-demo', DEMO);
    var tabs = [['day', 'اليوم', 'M4 4h16v16H4z'], ['settle', 'الحساب', 'M4 6h16M4 12h16M4 18h10'], ['workers', 'العمال', 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 20c0-3.3 3.6-5 8-5s8 1.7 8 5'], ['settings', 'الإعدادات', 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z']];

    document.querySelectorAll('.tab').forEach(function (b) {
      b.classList.toggle('on', b.dataset.tab === S.tab);
    });

    if (S.tab === 'day') renderDay();
    else if (S.tab === 'settle') renderSettle();
    else if (S.tab === 'workers') renderWorkers();
    else renderSettings();
  }

  /* ---------- تبويب اليوم ---------- */
  function renderDay() {
    var ws = C.weekStartOf(S.date);
    var days = C.workDays(ws);
    var d = DB.days[S.date] || { present: [], tileMetres: {}, crewMetres: {} };
    var tile = activeWorkers('tile');
    var inter = activeWorkers('interlock');
    var truck = activeWorkers('truck');

    var html = '';
    html += '<div class="weeknav">' +
      '<button class="navbtn" data-act="week" data-d="-7">‹</button>' +
      '<div class="weektitle">أسبوع <b>' + esc(C.weekLabel(ws)) + '</b></div>' +
      '<button class="navbtn" data-act="week" data-d="7">›</button></div>';

    html += '<div class="daystrip">';
    days.forEach(function (dt) {
      var on = dt === S.date;
      html += '<button class="daychip' + (on ? ' on' : '') + '" data-act="pick" data-date="' + dt + '">' +
        '<span class="dn">' + C.dayName(dt) + '</span><span class="dd">' + C.parseYmd(dt).getDate() + '</span></button>';
    });
    html += '</div>';

    if (!DB.workers.length) {
      html += '<section class="card onboard"><h2>ابدأ من هنا</h2><ol>' +
        '<li>حدّد سعر المتر لكل دور في الإعدادات: بريستا، مكنة، أرضية، مقشطة جالي وتنعيم.</li>' +
        '<li>ضيف العمال وأفراد الأطقم والسواق من تبويب العمال.</li>' +
        '<li>كل يوم: علّم الحضور، اكتب الأمتار، وسجّل المصاريف.</li>' +
        '<li>يوم الخميس: افتح تبويب الحساب واطبع ورقة الأسبوع.</li>' +
        '</ol><div class="obbtns"><button class="btn primary" data-act="tab" data-tab="settings">الإعدادات</button>' +
        '<button class="btn" data-act="tab" data-tab="workers">العمال</button></div></section>';
    }

    /* مصنع البلاط */
    var tileToday = 0;
    tile.forEach(function (w) {
      if (!isPresent(S.date, w.id)) return;
      tileToday += C.metresFor(d, w) * C.rateFor(w, DB.settings);
    });
    html += '<section class="card"><header class="cardhead"><h2>مصنع البلاط</h2><span class="hint">' + (tileToday ? money(tileToday) : 'بالأمتار') + '</span></header>';
    if (!tile.length) {
      html += '<p class="empty">مفيش عمال في البلاط. ضيفهم من تبويب <b>العمال</b>.</p>';
    } else {
      html += '<div class="allmetres"><label>أمتار اليوم</label>' +
        '<input type="number" inputmode="decimal" id="tileAll" placeholder="0">' +
        '<button class="btn small" data-act="apply-metres">طبّق على الكل</button></div>';
      tile.forEach(function (w) {
        var on = isPresent(S.date, w.id);
        var rate = C.rateFor(w, DB.settings);
        var m = (d.tileMetres || {})[w.id];
        var served = w.servesId ? workerById(w.servesId) : null;
        var effM = C.metresFor(d, w);
        html += '<div class="prow' + (on ? ' on' : '') + '">' +
          '<button class="who" data-act="present" data-id="' + w.id + '">' +
          '<span class="nm">' + esc(w.name) + '</span>' +
          '<span class="tag">' + esc(ROLE_NAME[w.role] || '') + (served ? ' · يخدم ' + esc(served.name) : '') + '</span>' +
          '</button>' +
          (on ? (w.servesId
              ? '<span class="inherited">' + fmt(effM) + ' م</span>'
              : '<input class="mini" type="number" inputmode="decimal" data-act="tile-metres" data-id="' + w.id + '" value="' + num(m) + '" placeholder="أمتار">') +
            '<span class="amt">' + fmt(effM * rate) + ' ج</span>' : '<span class="amt off">' + fmt(rate) + ' ج/م</span>') +
          '</div>';
      });
      html += '<p class="note">فرد الأرضية بياخد أمتار الصانع اللي بيخدمه لوحده.</p>';
    }
    html += '</section>';

    /* الانترلوك */
    var interToday = 0;
    DB.settings.crews.forEach(function (c) { interToday += (Number((d.crewMetres || {})[c.id]) || 0) * Number(c.rate || 0); });
    inter.forEach(function (w) {
      if (w.payType === 'daily' && isPresent(S.date, w.id)) interToday += C.rateFor(w, DB.settings);
    });
    html += '<section class="card"><header class="cardhead"><h2>مصنع الانترلوك</h2><span class="hint">' + (interToday ? money(interToday) : 'أمتار الأطقم') + '</span></header>';
    if (!inter.length && !DB.settings.crews.length) {
      html += '<p class="empty">ضيف الأطقم من الإعدادات والعمال من تبويب العمال.</p>';
    } else {
      DB.settings.crews.forEach(function (c) {
        var m = (d.crewMetres || {})[c.id];
        var members = inter.filter(function (w) { return w.crewId === c.id; });
        html += '<div class="crewbox">' +
          '<div class="crewtop"><span class="nm">' + esc(c.name) + '</span><span class="tag">' + fmt(c.rate) + ' ج/م</span></div>' +
          '<div class="crewrow"><label>الأمتار</label>' +
          '<input type="number" inputmode="decimal" data-act="crew-metres" data-crew="' + c.id + '" value="' + num(m) + '" placeholder="0">' +
          '<span class="amt">' + fmt((Number(m) || 0) * Number(c.rate || 0)) + ' ج</span></div>' +
          '<div class="chips">';
        members.forEach(function (w) {
          var on = isPresent(S.date, w.id);
          html += '<button class="chip' + (on ? ' on' : '') + '" data-act="present" data-id="' + w.id + '">' + esc(w.name) +
            (w.payType === 'daily' ? ' <small>يومية</small>' : '') + '</button>';
        });
        if (!members.length) html += '<span class="muted">مفيش أفراد في الطقم ده</span>';
        html += '</div></div>';
      });
      var loose = inter.filter(function (w) { return !w.crewId; });
      if (loose.length) {
        html += '<div class="crewbox"><div class="crewtop"><span class="nm">من غير طقم</span></div><div class="chips">';
        loose.forEach(function (w) {
          var on = isPresent(S.date, w.id);
          html += '<button class="chip' + (on ? ' on' : '') + '" data-act="present" data-id="' + w.id + '">' + esc(w.name) + '</button>';
        });
        html += '</div></div>';
      }
    }
    html += '</section>';

    /* العربية */
    var truckToday = 0;
    var trips = d.trips || [];
    truck.forEach(function (w) {
      if ((w.payType || 'daily') === 'trip') {
        trips.forEach(function (tr) {
          var ids = tr.workerIds || [];
          if (ids.indexOf(w.id) !== -1 && ids.length) truckToday += Number(tr.amount || 0) / ids.length;
        });
      } else if (isPresent(S.date, w.id)) {
        truckToday += C.rateFor(w, DB.settings);
      }
    });
    html += '<section class="card"><header class="cardhead"><h2>العربية</h2><span class="hint">' + (truckToday ? money(truckToday) : 'نقلات ويومية') + '</span></header>';
    if (!truck.length) {
      html += '<p class="empty">ضيف السواق والعمال من تبويب العمال.</p>';
    } else {
      var drivers = truck.filter(function (w) { return (w.payType || 'daily') !== 'trip'; });
      var trippers = truck.filter(function (w) { return (w.payType || 'daily') === 'trip'; });
      drivers.forEach(function (w) {
        var on = isPresent(S.date, w.id);
        html += '<div class="prow' + (on ? ' on' : '') + '">' +
          '<button class="who" data-act="present" data-id="' + w.id + '">' +
          '<span class="nm">' + esc(w.name) + '</span>' +
          '<span class="tag">' + (w.role === 'driver' ? 'سواق' : 'عامل') + ' · ' + fmt(C.rateFor(w, DB.settings)) + ' ج</span></button>' +
          (on ? '<span class="amt">' + fmt(C.rateFor(w, DB.settings)) + ' ج</span>' : '<span class="amt off">مرتاح</span>') +
          '</div>';
      });
      if (trippers.length) {
        html += '<div class="tripswrap"><div class="triphead">النقلات</div>';
        if (!trips.length) html += '<p class="empty">مفيش نقلات النهاردة.</p>';
        trips.forEach(function (tr, idx) {
          var ids = tr.workerIds || [];
          var per = ids.length ? Number(tr.amount || 0) / ids.length : 0;
          html += '<div class="trip"><div class="triprow">' +
            '<span class="tn">نقلة ' + (idx + 1) + '</span>' +
            '<input class="mini" type="number" inputmode="decimal" data-act="trip-amount" data-id="' + tr.id + '" value="' + (tr.amount === 0 ? '' : tr.amount) + '" placeholder="' + fmt(DB.settings.truck.trip) + '">' +
            '<span class="amt">' + fmt(per) + ' ج للفرد</span>' +
            '<button class="del" data-act="del-trip" data-id="' + tr.id + '">حذف</button></div>' +
            '<div class="chips">';
          trippers.forEach(function (w) {
            var inIt = ids.indexOf(w.id) !== -1;
            html += '<button class="chip' + (inIt ? ' on' : '') + '" data-act="trip-man" data-id="' + tr.id + '" data-w="' + w.id + '">' + esc(w.name) + '</button>';
          });
          html += '</div></div>';
        });
        html += '<button class="btn" data-act="add-trip">＋ نقلة</button></div>';
      }
    }
    html += '</section>';

    /* المصاريف */
    var todays = DB.advances.filter(function (a) { return a.date === S.date; });
    var advSum = todays.reduce(function (s, a) { return s + Number(a.amount || 0); }, 0);
    html += '<section class="card"><header class="cardhead"><h2>مصاريف اليوم</h2><span class="hint">' + fmt(advSum) + ' ج</span></header>';
    if (todays.length) {
      todays.forEach(function (a) {
        var w = workerById(a.workerId);
        html += '<div class="advrow"><span>' + esc(w ? w.name : '—') + '</span><b>' + fmt(a.amount) + ' ج</b>' +
          '<button class="del" data-act="del-advance" data-id="' + a.id + '">حذف</button></div>';
      });
    } else {
      html += '<p class="empty">مفيش مصاريف النهاردة.</p>';
    }
    html += '<button class="btn wide" data-act="add-advance">＋ مصاريف لعامل</button></section>';

    html += '<div class="spacer"></div>';
    main.innerHTML = html;
  }

  /* ---------- تبويب الحساب ---------- */
  function renderSettle() {
    var ws = C.weekStartOf(S.date);
    freezePastWeek(ws);
    var w = C.computeWeek(DB, ws);
    var rows = w.list.filter(function (r) {
      return r.gross !== 0 || r.advances !== 0 || (r.active !== false && r.days > 0);
    });

    var html = '';
    html += '<div class="weeknav">' +
      '<button class="navbtn" data-act="week" data-d="-7">‹</button>' +
      '<div class="weektitle">حساب أسبوع <b>' + esc(C.weekLabel(ws)) + '</b></div>' +
      '<button class="navbtn" data-act="week" data-d="7">›</button></div>';

    html += '<div class="totals">' +
      '<div class="tbox"><span>إجمالي الأجور</span><b>' + money(w.totals.gross) + '</b></div>' +
      '<div class="tbox"><span>المصاريف</span><b>' + money(w.totals.advances) + '</b></div>' +
      '<div class="tbox net"><span>الصافي المستحق</span><b>' + money(w.totals.net) + '</b></div>' +
      '</div>';

    /* البلاط */
    var tileRows = rows.filter(function (r) { return r.section === 'tile'; });
    if (tileRows.length) {
      html += '<section class="card"><header class="cardhead"><h2>مصنع البلاط</h2><span class="hint">' + money(w.totals.tile) + '</span></header>';
      html += '<table class="tbl"><thead><tr><th>الاسم</th><th>الأمتار</th><th>السعر</th><th>الإجمالي</th><th>مصاريف</th><th>الصافي</th></tr></thead><tbody>';
      tileRows.forEach(function (r) {
        html += '<tr><td class="nmcell">' + esc(r.name) + '<small>' + esc(ROLE_NAME[r.role] || '') + '</small></td>' +
          '<td>' + fmt(r.metres) + '</td><td>' + fmt(r.rate) + '</td><td>' + fmt(r.gross) + '</td>' +
          '<td class="adv">' + (r.advances ? fmt(r.advances) : '—') + '</td><td class="netcell">' + fmt(r.net) + '</td></tr>';
      });
      html += '</tbody></table></section>';
    }

    /* الانترلوك */
    html += '<section class="card"><header class="cardhead"><h2>مصنع الانترلوك</h2><span class="hint">' + money(w.totals.interlock) + '</span></header>';
    Object.keys(w.crews).forEach(function (cid) {
      var c = w.crews[cid];
      var hasData = c.metres > 0 || c.members.length;
      if (!hasData) return;
      html += '<div class="crewbox"><div class="crewtop"><span class="nm">' + esc(c.name) + '</span>' +
        '<span class="tag">' + fmt(c.metres) + ' م × ' + fmt(c.rate) + ' = <b>' + fmt(c.total) + ' ج</b></span></div>';
      if (c.members.length) {
        var diff = C.R(c.total - c.assigned);
        html += '<div class="sharehint">إجمالي الطقم <b>' + fmt(c.total) + ' ج</b> · مجموع الأنصبة <b>' + fmt(c.assigned) + ' ج</b>' +
          (Math.abs(diff) > 0.5
            ? ' · <b class="warn">' + (diff > 0 ? 'ناقص ' : 'زيادة ') + fmt(Math.abs(diff)) + ' ج</b>'
            : ' · <b class="ok">مطابق</b>') + '</div>';
        html += '<table class="tbl tight"><thead><tr><th>الاسم</th><th>النصيب</th><th>الأيام</th><th>مصاريف</th><th>الصافي</th></tr></thead><tbody>';
        c.members.forEach(function (m) {
          var r = w.rows[m.id];
          html += '<tr' + (m.present ? '' : ' class="absent"') + '>' +
            '<td class="nmcell"><button class="linkbtn" data-act="edit" data-id="' + m.id + '">' + esc(m.name) + '</button>' +
            '<small>' + (m.hasShare ? (m.shareType === 'amount' ? 'مبلغ ثابت' : fmt(m.shareValue) + '%') : '<b class="warn">حدّد نصيبه</b>') + (r.carriedIn ? ' · مرحّل ' + fmt(r.carriedIn) : '') + '</small></td>' +
            '<td class="netcell">' + (m.hasShare ? fmt(m.share) : '<span class="warn">— مفيش نصيب</span>') + '</td>' +
            '<td>' + m.days + '</td>' +
            '<td class="adv">' + (r.advances ? fmt(r.advances) : '—') + '</td><td class="netcell">' + fmt(r.net) + (r.carriedOut ? '<small class="carryout">مرحّل ' + fmt(r.carriedOut) + '</small>' : '') + '</td></tr>';
        });
        html += '</tbody></table>';
        var dailies = rows.filter(function (r) { return r.section === 'interlock' && r.crewId === cid && r.payType === 'daily'; });
        if (dailies.length) {
          html += '<div class="dailybox">';
          dailies.forEach(function (r) {
            html += '<div class="advrow"><span>' + esc(r.name) + ' <small>يومية</small></span><span>' + r.days + ' يوم</span><b>' + fmt(r.gross) + ' ج</b></div>';
          });
          html += '</div>';
        }
      }
      html += '</div>';
    });
    html += '</section>';

    /* العربية */
    var truckRows = rows.filter(function (r) { return r.section === 'truck'; });
    if (truckRows.length) {
      html += '<section class="card"><header class="cardhead"><h2>العربية</h2><span class="hint">' + money(w.totals.truck) + '</span></header>';
      html += '<table class="tbl"><thead><tr><th>الاسم</th><th>الحساب</th><th>الأيام</th><th>الإجمالي</th><th>مصاريف</th><th>الصافي</th></tr></thead><tbody>';
      truckRows.forEach(function (r) {
        var isTrip = (r.payType || 'daily') === 'trip';
        html += '<tr><td class="nmcell">' + esc(r.name) + '<small>' + (r.role === 'driver' ? 'سواق' : 'عامل') + '</small></td>' +
          '<td>' + (isTrip ? r.trips + ' نقلة' : fmt(r.rate) + ' /يوم') + '</td>' +
          '<td>' + r.days + '</td><td>' + fmt(r.gross) + '</td>' +
          '<td class="adv">' + (r.advances ? fmt(r.advances) : '—') + '</td><td class="netcell">' + fmt(r.net) + (r.carriedOut ? '<small class="carryout">مرحّل ' + fmt(r.carriedOut) + '</small>' : '') + '</td></tr>';
      });
      html += '</tbody></table></section>';
    }

    /* الإجمالي العام */
    html += '<section class="card grand">' +
      '<div class="gline"><span>البلاط</span><b>' + money(w.totals.tile) + '</b></div>' +
      '<div class="gline"><span>الانترلوك</span><b>' + money(w.totals.interlock) + '</b></div>' +
      '<div class="gline"><span>العربية</span><b>' + money(w.totals.truck) + '</b></div>' +
      '<div class="gline total"><span>إجمالي الأسبوع</span><b>' + money(w.totals.gross) + '</b></div>' +
      '<div class="gline"><span>المصاريف المخصومة</span><b>' + money(w.totals.advances) + '</b></div>' +
      (w.totals.carriedIn ? '<div class="gline"><span>مرحّل من أسابيع سابقة</span><b>' + money(w.totals.carriedIn) + '</b></div>' : '') +
      (w.totals.carriedOut ? '<div class="gline"><span>مرحّل للأسبوع الجاي</span><b>' + money(w.totals.carriedOut) + '</b></div>' : '') +
      '<div class="gline total net"><span>الصافي المستحق</span><b>' + money(w.totals.net) + '</b></div>' +
      '</section>';

    html += '<div class="actions"><button class="btn wide" data-act="advance-next">＋ سلفة تخصم من الأسبوع الجاي</button>' +
      '<button class="btn primary wide" data-act="print">طباعة / PDF</button></div>';
    html += '<div class="spacer"></div>';
    main.innerHTML = html;
  }

  /* ---------- تبويب العمال ---------- */
  function renderWorkers() {
    var html = '';
    ['tile', 'interlock', 'truck'].forEach(function (sec) {
      var list = DB.workers.filter(function (w) { return w.section === sec; });
      var act = list.filter(function (w) { return w.active !== false; });
      var off = list.filter(function (w) { return w.active === false; });
      html += '<section class="card"><header class="cardhead"><h2>' + SECTION_NAME[sec] + '</h2><span class="hint">' + act.length + ' عامل</span></header>';
      if (!list.length) html += '<p class="empty">مفيش حد هنا لسه.</p>';
      act.forEach(function (w) {
        html += '<button class="wrow" data-act="edit" data-id="' + w.id + '">' +
          '<span class="nm">' + esc(w.name) + '</span>' +
          '<span class="tag">' + workerSub(w) + '</span><span class="chev">›</span></button>';
      });
      if (off.length) {
        html += '<div class="offhead">موقوفين</div>';
        off.forEach(function (w) {
          html += '<button class="wrow off" data-act="edit" data-id="' + w.id + '">' +
            '<span class="nm">' + esc(w.name) + '</span><span class="tag">' + workerSub(w) + '</span><span class="chev">›</span></button>';
        });
      }
      html += '</section>';
    });
    html += '<button class="btn primary wide" data-act="new">＋ عامل جديد</button><div class="spacer"></div>';
    main.innerHTML = html;
  }

  function workerSub(w) {
    var rate = C.rateFor(w, DB.settings);
    if (w.section === 'tile') {
      var served = w.servesId ? workerById(w.servesId) : null;
      return esc(ROLE_NAME[w.role] || '') + ' · ' + fmt(rate) + ' ج/م' + (served ? ' · يخدم ' + esc(served.name) : '');
    }
    if (w.section === 'interlock') {
      var crew = DB.settings.crews.filter(function (c) { return c.id === w.crewId; })[0];
      var crewName = esc(crew ? crew.name : 'من غير طقم');
      if (w.payType === 'daily') return 'يومية ' + fmt(rate) + ' ج';
      var shareTxt = (w.shareType === 'amount') ? fmt(w.shareValue) + ' ج في الأسبوع' : fmt(w.shareValue || 0) + '%';
      return 'نصيب ' + shareTxt + ' · ' + crewName;
    }
    if (w.role === 'driver') return 'سواق · ' + fmt(rate) + ' ج/يوم';
    return 'عامل · بالنقلة (' + fmt(DB.settings.truck.trip) + ' ج)';
  }

  /* ---------- الإعدادات ---------- */
  function renderSettings() {
    var s = DB.settings;
    var html = '';
    html += '<section class="card"><header class="cardhead"><h2>سعر المتر في البلاط</h2></header>';
    TILE_ROLES.forEach(function (r) {
      html += '<div class="setrow"><label>' + r.name + '</label>' +
        '<input type="number" inputmode="decimal" data-act="tile-rate" data-role="' + r.id + '" value="' + num(s.tileRates[r.id]) + '"><span class="unit">ج/م</span></div>';
    });
    html += '</section>';

    html += '<section class="card"><header class="cardhead"><h2>أطقم الانترلوك</h2><span class="hint">سعر المتر لكل طقم</span></header>';
    s.crews.forEach(function (c) {
      html += '<div class="setrow"><input class="cname" data-act="crew-name" data-id="' + c.id + '" value="' + esc(c.name) + '">' +
        '<input type="number" inputmode="decimal" data-act="crew-rate" data-id="' + c.id + '" value="' + num(c.rate) + '"><span class="unit">ج/م</span>' +
        '<button class="del" data-act="crew-del" data-id="' + c.id + '">حذف</button></div>';
    });
    html += '<button class="btn wide" data-act="crew-add">＋ طقم جديد</button></section>';

    html += '<section class="card"><header class="cardhead"><h2>العربية</h2></header>' +
      '<div class="setrow"><label>السواق</label><input type="number" inputmode="decimal" data-act="truck-rate" data-role="driver" value="' + num(s.truck.driver) + '"><span class="unit">ج/يوم</span></div>' +
      '<div class="setrow"><label>النقلة للعامل</label><input type="number" inputmode="decimal" data-act="truck-rate" data-role="trip" value="' + num(s.truck.trip) + '"><span class="unit">ج</span></div>' +
      '<p class="note">سعر النقلة الافتراضي، وتقدر تغيّره لكل نقلة لوحدها من شاشة اليوم.</p></section>';

    html += '<section class="card"><header class="cardhead"><h2>البيانات</h2></header>' +
      '<p class="note">البيانات متخزنة على الموبايل نفسه. خد نسخة احتياطية كل فترة.</p>' +
      '<button class="btn wide" data-act="export">تصدير نسخة احتياطية</button>' +
      '<button class="btn wide" data-act="import">استيراد نسخة</button>' +
      '<button class="btn wide danger" data-act="clear">مسح كل البيانات</button>' +
      '</section>';

    html += '<section class="card about"><h2>أجور المصنع</h2>' +
      '<p>سجل أجور ' + esc(s.factoryName) + ' — أسبوع السبت للخميس، والتحصيل كل خميس.</p>' +
      '<p class="muted">التطبيق بيشتغل من غير نت. ضيفه للشاشة الرئيسية من قائمة المتصفح.</p>' +
      '<p class="muted">الإصدار 1.0</p></section>';
    html += '<div class="spacer"></div>';
    main.innerHTML = html;
  }

  /* ---------- النوافذ ---------- */
  var modal = document.getElementById('modal');
  var modalCard = document.getElementById('modalCard');
  function openModal(html) { modalCard.innerHTML = html; modal.classList.remove('hidden'); }
  function closeModal() { modal.classList.add('hidden'); modalCard.innerHTML = ''; }

  function openWorkerForm(id) {
    var w = id ? workerById(id) : { name: '', section: 'tile', role: 'bresta', payType: 'metre', rate: '', crewId: (DB.settings.crews[0] || {}).id, servesId: '', active: true };
    if (!w) return;
    S.editing = id || null;
    var sec = w.section;
    var html = '<div class="sheet"><h2>' + (id ? 'تعديل عامل' : 'عامل جديد') + '</h2>' +
      '<label class="fl">الاسم<input id="f-name" value="' + esc(w.name) + '" placeholder="اسم العامل"></label>' +
      '<label class="fl">القسم<select id="f-section">' +
      ['tile', 'interlock', 'truck'].map(function (s) { return '<option value="' + s + '"' + (s === sec ? ' selected' : '') + '>' + SECTION_NAME[s] + '</option>'; }).join('') +
      '</select></label>';

    html += '<div id="sec-tile" class="secbox' + (sec === 'tile' ? '' : ' hidden') + '">' +
      '<label class="fl">الدور<select id="f-role">' + TILE_ROLES.map(function (r) { return '<option value="' + r.id + '"' + (r.id === w.role ? ' selected' : '') + '>' + r.name + '</option>'; }).join('') + '</select></label>' +
      '<label class="fl">سعر المتر (فاضي = سعر القسم)<input id="f-rate" type="number" inputmode="decimal" value="' + num(w.rate) + '" placeholder="' + fmt((DB.settings.tileRates[w.role] || 0)) + '"></label>' +
      '<label class="fl">بيخدم صانع مين؟ (لفرد الأرضية)<select id="f-serves"><option value="">—</option>' +
      DB.workers.filter(function (x) { return x.section === 'tile' && x.id !== id; }).map(function (x) { return '<option value="' + x.id + '"' + (x.id === w.servesId ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') +
      '</select></label></div>';

    html += '<div id="sec-interlock" class="secbox' + (sec === 'interlock' ? '' : ' hidden') + '">' +
      '<label class="fl">الطقم<select id="f-crew">' + DB.settings.crews.map(function (c) { return '<option value="' + c.id + '"' + (c.id === w.crewId ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fl">طريقة الحساب<select id="f-pay"><option value="share"' + (w.payType !== 'daily' ? ' selected' : '') + '>نصيب من الطقم</option><option value="daily"' + (w.payType === 'daily' ? ' selected' : '') + '>يومية</option></select></label>' +
      '<label class="fl">نصيبه من الطقم<select id="f-sharetype"><option value="pct"' + (w.shareType !== 'amount' ? ' selected' : '') + '>نسبة من إجمالي الطقم %</option><option value="amount"' + (w.shareType === 'amount' ? ' selected' : '') + '>مبلغ ثابت في الأسبوع</option></select></label>' +
      '<label class="fl">قيمة النصيب<input id="f-shareval" type="number" inputmode="decimal" value="' + num(w.shareValue) + '" placeholder="25"></label>' +
      '<label class="fl">اليومية (لو بياخد يومية)<input id="f-drate" type="number" inputmode="decimal" value="' + num(w.payType === 'daily' ? w.rate : '') + '" placeholder="0"></label></div>';

    html += '<div id="sec-truck" class="secbox' + (sec === 'truck' ? '' : ' hidden') + '">' +
      '<label class="fl">الوظيفة<select id="f-trole"><option value="driver"' + (w.role === 'driver' ? ' selected' : '') + '>سواق (يومية)</option><option value="worker"' + (w.role === 'worker' ? ' selected' : '') + '>عامل (بالنقلة)</option></select></label>' +
      '<label class="fl">اليومية للسواق (فاضي = ' + fmt(DB.settings.truck.driver) + ')<input id="f-trate" type="number" inputmode="decimal" value="' + num(w.rate) + '"></label>' +
      '<p class="note">العامل بياخد نصيبه من كل نقلة بالتساوي مع اللي كانوا معاه فيها.</p></div>';

    html += '<div class="sheet-actions">' +
      (id ? '<button class="btn danger" data-act="worker-off">' + (w.active === false ? 'رجّعه شغال' : 'إيقاف') + '</button>' : '') +
      '<button class="btn" data-act="close">إلغاء</button>' +
      '<button class="btn primary" data-act="save-worker">حفظ</button></div></div>';
    openModal(html);
  }

  function saveWorker() {
    var sec = document.getElementById('f-section').value;
    var name = (document.getElementById('f-name').value || '').trim();
    if (!name) { alert('اكتب اسم العامل'); return; }
    var w = S.editing ? workerById(S.editing) : { id: uid('w'), active: true };
    w.name = name; w.section = sec;
    if (sec === 'tile') {
      w.role = document.getElementById('f-role').value;
      w.rate = document.getElementById('f-rate').value;
      w.servesId = document.getElementById('f-serves').value || '';
      w.payType = 'metre'; w.crewId = null;
    } else if (sec === 'interlock') {
      w.crewId = document.getElementById('f-crew').value;
      w.payType = document.getElementById('f-pay').value;
      w.shareType = document.getElementById('f-sharetype').value;
      w.shareValue = document.getElementById('f-shareval').value;
      w.rate = w.payType === 'daily' ? document.getElementById('f-drate').value : '';
      w.role = null; w.servesId = '';
    } else {
      w.role = document.getElementById('f-trole').value;
      w.rate = document.getElementById('f-trate').value;
      w.payType = w.role === 'worker' ? 'trip' : 'daily';
      w.crewId = null; w.servesId = '';
    }
    if (!S.editing) DB.workers.push(w);
    save(); closeModal(); render();
  }

  function openAdvanceForm(nextWeek) {
    var list = activeWorkers().slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
    var html = '<div class="sheet"><h2>مصاريف</h2>' +
      '<label class="fl">العامل<select id="a-worker">' +
      list.map(function (w) { return '<option value="' + w.id + '">' + esc(w.name) + ' — ' + SECTION_NAME[w.section] + '</option>'; }).join('') +
      '</select></label>' +
      '<label class="fl">المبلغ<input id="a-amount" type="number" inputmode="decimal" placeholder="200"></label>' +
      '<div class="quick">' + [100, 200, 300, 500, 600].map(function (v) { return '<button class="chip" data-act="quick" data-v="' + v + '">' + v + '</button>'; }).join('') + '</div>' +
      '<label class="fl check"><input type="checkbox" id="a-nextweek"' + (nextWeek ? ' checked' : '') + '> تخصم من الأسبوع الجاي (سلفة يوم التحصيل)</label>' +
      '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button><button class="btn primary" data-act="save-advance">حفظ</button></div></div>';
    openModal(html);
    setTimeout(function () { var el = document.getElementById('a-amount'); if (el) el.focus(); }, 60);
  }

  /* ---------- الطباعة ---------- */
  function freezePastWeek(ws) {
    var cur = C.weekStartOf(C.todayStr());
    if (ws >= cur) return;
    if (DB.frozen && DB.frozen[ws]) return;
    var w = C.computeWeek(DB, ws);
    var snap = {};
    Object.keys(w.crews).forEach(function (cid) {
      w.crews[cid].members.forEach(function (m) { snap[m.id] = m.share; });
    });
    DB.frozen = DB.frozen || {};
    DB.frozen[ws] = snap;
    save();
  }

  function buildSheet() {
    var ws = C.weekStartOf(S.date);
    freezePastWeek(ws);
    var w = C.computeWeek(DB, ws);
    var rows = w.list.filter(function (r) { return r.gross !== 0 || r.advances !== 0 || (r.active !== false && r.days > 0); });
    var h = '<div class="sheetpage">' +
      '<div class="ph"><div class="phtitle">' + esc(DB.settings.factoryName) + ' — أجور الأسبوع</div>' +
      '<div class="phsub">من ' + C.dayName(ws) + ' ' + C.shortDate(ws) + ' إلى ' + C.dayName(w.weekEnd) + ' ' + C.shortDate(w.weekEnd) + ' ' + C.parseYmd(w.weekEnd).getFullYear() + '</div></div>';

    function table(title, cols, body, total) {
      var t = '<div class="psec"><div class="psech">' + title + '</div><table class="ptbl"><thead><tr>' +
        cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' + body;
      if (total) t += '<tr class="ptot">' + total + '</tr>';
      return t + '</tbody></table></div>';
    }

    var tileRows = rows.filter(function (r) { return r.section === 'tile'; });
    if (tileRows.length) {
      var b = tileRows.map(function (r) {
        return '<tr><td class="pname">' + esc(r.name) + '</td><td>' + esc(ROLE_NAME[r.role] || '') + '</td><td>' + fmt(r.metres) + '</td><td>' + fmt(r.rate) + '</td><td>' + fmt(r.gross) + '</td><td>' + (r.advances ? fmt(r.advances) : '') + (r.carriedIn ? ' (+' + fmt(r.carriedIn) + ' مرحّل)' : '') + '</td><td class="pb">' + fmt(r.net) + '</td></tr>';
      }).join('');
      var tm = tileRows.reduce(function (s, r) { return s + r.metres; }, 0);
      var ta = tileRows.reduce(function (s, r) { return s + r.advances; }, 0);
      h += table('مصنع البلاط', ['الاسم', 'الدور', 'الأمتار', 'سعر المتر', 'الإجمالي', 'مصاريف', 'الصافي'], b,
        '<td>الإجمالي</td><td></td><td>' + fmt(tm) + '</td><td></td><td>' + fmt(w.totals.tile) + '</td><td>' + (ta ? fmt(ta) : '') + '</td><td class="pb">' + fmt(tileRows.reduce(function (s, r) { return s + r.net; }, 0)) + '</td>');
    }

    var interRows = rows.filter(function (r) { return r.section === 'interlock'; });
    if (interRows.length) {
      var b2 = '';
      Object.keys(w.crews).forEach(function (cid) {
        var c = w.crews[cid];
        if (!c.metres && !c.members.length) return;
        b2 += '<tr class="pcrew"><td colspan="7">' + esc(c.name) + ' — ' + fmt(c.metres) + ' متر × ' + fmt(c.rate) + ' = ' + fmt(c.total) + ' ج · مجموع الأنصبة ' + fmt(c.assigned) + ' ج' + (Math.abs(C.R(c.total - c.assigned)) > 0.5 ? ' (فرق ' + fmt(C.R(c.total - c.assigned)) + ')' : '') + '</td></tr>';
        c.members.forEach(function (m) {
          var r = w.rows[m.id];
          b2 += '<tr><td class="pname">' + esc(m.name) + '</td><td>' + (m.hasShare ? (m.shareType === 'amount' ? 'نصيب ثابت' : 'نصيب ' + fmt(m.shareValue) + '%') : 'بدون نصيب') + '</td><td>' + m.days + ' يوم</td><td></td><td>' + fmt(m.share) + '</td><td>' + (r.advances ? fmt(r.advances) : '') + '</td><td class="pb">' + fmt(r.net) + '</td></tr>';
        });
        interRows.filter(function (r) { return r.crewId === cid && r.payType === 'daily'; }).forEach(function (r) {
          b2 += '<tr><td class="pname">' + esc(r.name) + '</td><td>يومية</td><td>' + r.days + ' يوم</td><td>' + fmt(r.rate) + '</td><td>' + fmt(r.gross) + '</td><td>' + (r.advances ? fmt(r.advances) : '') + '</td><td class="pb">' + fmt(r.net) + '</td></tr>';
        });
      });
      var ia = interRows.reduce(function (s, r) { return s + r.advances; }, 0);
      h += table('مصنع الانترلوك', ['الاسم', 'الحساب', 'الأيام', 'السعر', 'الإجمالي', 'مصاريف', 'الصافي'], b2,
        '<td>الإجمالي</td><td></td><td></td><td></td><td>' + fmt(w.totals.interlock) + '</td><td>' + (ia ? fmt(ia) : '') + '</td><td class="pb">' + fmt(interRows.reduce(function (s, r) { return s + r.net; }, 0)) + '</td>');
    }

    var truckRows = rows.filter(function (r) { return r.section === 'truck'; });
    if (truckRows.length) {
      var b3 = truckRows.map(function (r) {
        var isTrip = (r.payType || 'daily') === 'trip';
        return '<tr><td class="pname">' + esc(r.name) + '</td><td>' + (r.role === 'driver' ? 'سواق' : 'عامل') + '</td><td>' + r.days + '</td><td>' + (isTrip ? r.trips + ' نقلة' : fmt(r.rate)) + '</td><td>' + fmt(r.gross) + '</td><td>' + (r.advances ? fmt(r.advances) : '') + '</td><td class="pb">' + fmt(r.net) + '</td></tr>';
      }).join('');
      var tra = truckRows.reduce(function (s, r) { return s + r.advances; }, 0);
      h += table('العربية', ['الاسم', 'الوظيفة', 'الأيام', 'اليومية / النقلات', 'الإجمالي', 'مصاريف', 'الصافي'], b3,
        '<td>الإجمالي</td><td></td><td></td><td></td><td>' + fmt(w.totals.truck) + '</td><td>' + (tra ? fmt(tra) : '') + '</td><td class="pb">' + fmt(truckRows.reduce(function (s, r) { return s + r.net; }, 0)) + '</td>');
    }

    h += '<div class="psum">' +
      '<div><span>إجمالي الأجور</span><b>' + money(w.totals.gross) + '</b></div>' +
      '<div><span>المصاريف</span><b>' + money(w.totals.advances) + '</b></div>' +
      (w.totals.carriedIn ? '<div><span>مرحّل من قبل</span><b>' + money(w.totals.carriedIn) + '</b></div>' : '') +
      '<div class="pnet"><span>الصافي المستحق</span><b>' + money(w.totals.net) + '</b></div>' +
      '</div>';
    h += '<div class="psign"><span>توقيع المسؤول: ......................</span><span>التاريخ: ......................</span></div>';
    h += '</div>';

    return h;
  }

  function printSheet() {
    var root = document.getElementById('printRoot');
    root.innerHTML = buildSheet();
    window.print();
  }

  /* معاينة الورقة على الشاشة (?print=1) */
  function previewSheet() {
    var root = document.getElementById('printRoot');
    root.innerHTML = buildSheet();
    document.body.classList.add('preview');
  }

  /* ---------- الأحداث ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) {
      if (e.target === modal) closeModal();
      return;
    }
    var act = t.dataset.act;
    var dateStr = S.date;

    switch (act) {
      case 'tab': S.tab = t.dataset.tab; render(); break;
      case 'pick': S.date = t.dataset.date; render(); break;
      case 'week': S.date = C.addDays(S.date, Number(t.dataset.d)); render(); break;
      case 'present': togglePresent(dateStr, t.dataset.id); render(); break;
      case 'apply-metres': {
        var v = document.getElementById('tileAll').value;
        var d = day(dateStr);
        activeWorkers('tile').forEach(function (w) { if (isPresent(dateStr, w.id) && !w.servesId) d.tileMetres[w.id] = v; });
        save(); render(); break;
      }
      case 'add-trip': {
        var dd = day(dateStr);
        dd.trips = dd.trips || [];
        dd.trips.push({ id: uid('t'), amount: Number(DB.settings.truck.trip || 0), workerIds: [] });
        save(); render(); break;
      }
      case 'del-trip': {
        var d2 = day(dateStr);
        d2.trips = (d2.trips || []).filter(function (t) { return t.id !== t.dataset.id; });
        save(); render(); break;
      }
      case 'trip-man': {
        var d3 = day(dateStr);
        (d3.trips || []).forEach(function (t) {
          if (t.id !== t.dataset.id) return;
          t.workerIds = t.workerIds || [];
          var i2 = t.workerIds.indexOf(t.dataset.w);
          if (i2 === -1) t.workerIds.push(t.dataset.w); else t.workerIds.splice(i2, 1);
        });
        save(); render(); break;
      }
      case 'add-advance': openAdvanceForm(false); break;
      case 'advance-next': openAdvanceForm(true); break;
      case 'quick': { var el = document.getElementById('a-amount'); if (el) el.value = t.dataset.v; break; }
      case 'save-advance': {
        var wid = document.getElementById('a-worker').value;
        var amt = Number(document.getElementById('a-amount').value);
        if (!wid || !amt) { alert('اختار العامل واكتب المبلغ'); return; }
        var nw = document.getElementById('a-nextweek');
        var rec = { id: uid('a'), workerId: wid, date: dateStr, amount: amt };
        if (nw && nw.checked) rec.week = C.addDays(C.weekStartOf(dateStr), 7);
        DB.advances.push(rec);
        save(); closeModal(); render(); break;
      }
      case 'del-advance': {
        DB.advances = DB.advances.filter(function (a) { return a.id !== t.dataset.id; });
        save(); render(); break;
      }
      case 'new': openWorkerForm(null); break;
      case 'edit': openWorkerForm(t.dataset.id); break;
      case 'close': closeModal(); break;
      case 'save-worker': saveWorker(); break;
      case 'worker-off': {
        var w = workerById(S.editing);
        if (w) { w.active = w.active === false; save(); }
        closeModal(); render(); break;
      }
      case 'crew-add': {
        DB.settings.crews.push({ id: uid('c'), name: 'طقم جديد', rate: 0 });
        save(); render(); break;
      }
      case 'crew-del': {
        if (!confirm('تحذف الطقم؟ العمال هيفضلوا من غير طقم.')) return;
        DB.settings.crews = DB.settings.crews.filter(function (c) { return c.id !== t.dataset.id; });
        DB.workers.forEach(function (w) { if (w.crewId === t.dataset.id) w.crewId = null; });
        save(); render(); break;
      }
      case 'export': {
        var data = JSON.stringify(DB, null, 2);
        var blob = new Blob([data], { type: 'application/json' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'agoor-backup-' + C.todayStr() + '.json';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
        break;
      }
      case 'import': {
        var inp = document.createElement('input');
        inp.type = 'file'; inp.accept = 'application/json,.json';
        inp.onchange = function () {
          var f = inp.files[0]; if (!f) return;
          var fr = new FileReader();
          fr.onload = function () {
            try {
              var obj = JSON.parse(fr.result);
              if (!obj.workers || !obj.settings) throw new Error('bad');
              if (!confirm('هيتم استبدال البيانات الحالية بالنسخة دي. تمام؟')) return;
              DB = obj; DB.days = DB.days || {}; DB.advances = DB.advances || []; DB.overrides = DB.overrides || {};
              save(); render(); alert('تم استيراد النسخة.');
            } catch (err) { alert('الملف مش صالح.'); }
          };
          fr.readAsText(f);
        };
        inp.click();
        break;
      }
      case 'clear': {
        if (!confirm('هيتم مسح كل العمال والبيانات. متأكد؟')) return;
        if (!confirm('آخر تأكيد: مفيش رجوع بعد المسح غير بنسخة احتياطية.')) return;
        DB = emptyDB(); save(); render(); break;
      }
      case 'print': printSheet(); break;
    }
  });

  /* أول ما الرقم يتغيّر نحفظه فورًا (من غير إعادة رسم عشان الكيبورد ما يقفلش) */
  document.addEventListener('input', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) return;
    var act = t.dataset.act;
    var d = day(S.date);
    if (act === 'tile-metres') {
      d.tileMetres[t.dataset.id] = t.value;
      save();
      var w = workerById(t.dataset.id);
      var amt = t.parentElement.querySelector('.amt');
      if (amt && w) amt.textContent = fmt((Number(t.value) || 0) * C.rateFor(w, DB.settings)) + ' ج';
    } else if (act === 'crew-metres') {
      d.crewMetres[t.dataset.crew] = t.value;
      save();
      var crew = DB.settings.crews.filter(function (c) { return c.id === t.dataset.crew; })[0];
      var amt2 = t.parentElement.querySelector('.amt');
      if (amt2 && crew) amt2.textContent = fmt((Number(t.value) || 0) * Number(crew.rate || 0)) + ' ج';
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) return;
    var act = t.dataset.act;
    var d = day(S.date);
    if (act === 'tile-metres') { d.tileMetres[t.dataset.id] = t.value; save(); render(); }
    else if (act === 'crew-metres') { d.crewMetres[t.dataset.crew] = t.value; save(); render(); }
    else if (act === 'share') {
      var ws = C.weekStartOf(S.date);
      DB.overrides[ws] = DB.overrides[ws] || {};
      DB.overrides[ws].shares = DB.overrides[ws].shares || {};
      var val = t.value.trim();
      if (val === '') delete DB.overrides[ws].shares[t.dataset.id];
      else DB.overrides[ws].shares[t.dataset.id] = Number(val);
      save(); render();
    }
    else if (act === 'tile-rate') { DB.settings.tileRates[t.dataset.role] = t.value; save(); }
    else if (act === 'crew-rate') { var c = DB.settings.crews.filter(function (x) { return x.id === t.dataset.id; })[0]; if (c) { c.rate = t.value; save(); } }
    else if (act === 'crew-name') { var c2 = DB.settings.crews.filter(function (x) { return x.id === t.dataset.id; })[0]; if (c2) { c2.name = t.value; save(); } }
    else if (act === 'truck-rate') { DB.settings.truck[t.dataset.role] = t.value; save(); }
    else if (act === 'trip-amount') {
      var d4 = day(S.date);
      (d4.trips || []).forEach(function (t) { if (t.id === t.dataset.id) t.amount = Number(t.value || 0); });
      save(); render();
    }
  });

  /* تغيير القسم في نموذج العامل يبدّل الحقول */
  document.addEventListener('change', function (e) {
    if (e.target.id === 'f-section') {
      var sec = e.target.value;
      ['tile', 'interlock', 'truck'].forEach(function (s) {
        var box = document.getElementById('sec-' + s);
        if (box) box.classList.toggle('hidden', s !== sec);
      });
    }
  });

  document.querySelectorAll('.tab').forEach(function (b) {
    b.addEventListener('click', function () { S.tab = b.dataset.tab; render(); });
  });

  /* ---------- بيانات تجريبية ---------- */
  function demoDB() {
    var ws = C.weekStartOf(C.todayStr());
    var days = C.workDays(ws);
    var db = emptyDB();
    db.settings.tileRates = { bresta: 3, makana: 2.5, ardiya: 2, gali: 3.5, taneem: 3 };
    var W = function (name, section, role, payType, rate, crewId, servesId) {
      var w = { id: uid('w'), name: name, section: section, role: role, payType: payType, rate: rate, crewId: crewId || null, servesId: servesId || '', active: true };
      db.workers.push(w); return w;
    };
    var sabry = W('صابر محمد', 'tile', 'bresta', 'metre', '', null);
    W('رجب عبدالله', 'tile', 'makana', 'metre', '', null);
    W('حسن علي', 'tile', 'ardiya', 'metre', '', null, sabry.id);
    W('مصطفى كمال', 'tile', 'ardiya', 'metre', '', null, sabry.id);
    W('سيد إبراهيم', 'tile', 'gali', 'metre', '', null);
    W('عمرو سالم', 'tile', 'taneem', 'metre', '', null);

    W('محمد شعبان', 'interlock', null, 'share', '', 'c1');
    W('عيد رمضان', 'interlock', null, 'share', '', 'c1');
    W('كريم فتحي', 'interlock', null, 'share', '', 'c1');
    W('سيد عبدالعال', 'interlock', null, 'share', '', 'c1');
    var ramy = W('رامي ناصر', 'interlock', null, 'daily', 250, 'c1');

    W('عبده مناور', 'interlock', null, 'share', '', 'c2');
    W('طارق سليم', 'interlock', null, 'share', '', 'c2');
    W('إبراهيم فؤاد', 'interlock', null, 'share', '', 'c2');
    W('حسام الدين', 'interlock', null, 'share', '', 'c2');
    var waleed = W('وليد سمير', 'interlock', null, 'daily', 220, 'c2');

    var drv = W('درويش عبداللطيف', 'truck', 'driver', 'daily', '', null);
    var wrk = W('عاطف سعد', 'truck', 'worker', 'trip', '', null);
    var wrk2 = W('سامح رشاد', 'truck', 'worker', 'trip', '', null);

    var pcts = { c1: [30, 25, 25, 20], c2: [30, 25, 25, 20] };
    var seenCrew = { c1: 0, c2: 0 };
    db.workers.forEach(function (w) {
      if (w.section === 'interlock' && (w.payType || 'share') === 'share') {
        w.shareType = 'pct';
        w.shareValue = pcts[w.crewId][seenCrew[w.crewId]++] || 0;
      }
    });

    var tileMetres = [980, 1120, 1040, 1260, 880, 1150];
    var c1m = [320, 340, 310, 360, 300, 330];
    var c2m = [260, 250, 270, 240, 255, 265];

    days.forEach(function (dt, i) {
      var d = { present: [], tileMetres: {}, crewMetres: {} };
      db.workers.filter(function (w) { return w.section === 'tile'; }).forEach(function (w) {
        if (i === 5 && w.name === 'عمرو سالم') return;
        d.present.push(w.id);
        if (!w.servesId) d.tileMetres[w.id] = tileMetres[i];
      });
      db.workers.filter(function (w) { return w.section === 'interlock'; }).forEach(function (w) {
        if (i === 5 && (w.name === 'طارق سليم')) return;
        d.present.push(w.id);
      });
      d.crewMetres['c1'] = c1m[i];
      d.crewMetres['c2'] = c2m[i];
      d.present.push(drv.id);
      d.trips = [];
      if (i !== 4) d.trips.push({ id: uid('t'), amount: 250, workerIds: [wrk.id] });
      if (i % 2 === 0) d.trips.push({ id: uid('t'), amount: 250, workerIds: [wrk.id, wrk2.id] });
      db.days[dt] = d;
    });

    var byName = {};
    db.workers.forEach(function (w) { byName[w.name] = w; });
    db.advances.push({ id: uid('a'), workerId: byName['حسن علي'].id, date: days[1], amount: 200 });
    db.advances.push({ id: uid('a'), workerId: byName['مصطفى كمال'].id, date: days[2], amount: 300 });
    db.advances.push({ id: uid('a'), workerId: byName['كريم فتحي'].id, date: days[0], amount: 200 });
    db.advances.push({ id: uid('a'), workerId: byName['عيد رمضان'].id, date: days[3], amount: 300 });
    db.advances.push({ id: uid('a'), workerId: byName['رامي ناصر'].id, date: days[2], amount: 200 });
    db.advances.push({ id: uid('a'), workerId: byName['درويش عبداللطيف'].id, date: days[3], amount: 300 });
    db.advances.push({ id: uid('a'), workerId: byName['عاطف سعد'].id, date: days[4], amount: 200 });
    db.advances.push({ id: uid('a'), workerId: byName['سيد إبراهيم'].id, date: days[5], amount: 250 });
    db.advances.push({ id: uid('a'), workerId: byName['عبده مناور'].id, date: days[5], amount: 600, week: C.addDays(ws, 7) });
    return db;
  }

  /* ---------- التشغيل ---------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { });
    });
  }
  render();
  if (/[?&]print=1/.test(location.search)) previewSheet();
  window.__AG = { DB: DB, C: C };
})();

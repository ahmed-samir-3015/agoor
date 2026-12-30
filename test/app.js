/* أجور المصنع — التطبيق (النسخة ٢) */
(function () {
  'use strict';

  var C = window.Calc;
  var DEMO = /(\?|&)demo=1/.test(location.search);
  var KEY = DEMO ? (window.AGOOR_DEMOKEY || 'agoor_demo_v2') : (window.AGOOR_KEY || 'agoor_v2');
  var OLDKEY = DEMO ? (window.AGOOR_DEMOOLDKEY || 'agoor_demo_v1') : (window.AGOOR_OLDKEY || 'agoor_v1');

  var TILE_ROLES = [
    { id: 'bresta', name: 'بريستا' },
    { id: 'makana', name: 'مكنة' },
    { id: 'ardiya', name: 'أرضية' },
    { id: 'gali', name: 'مقشطة جالي' },
    { id: 'taneem', name: 'مقشطة تنعيم' }
  ];
  var ROLE_NAME = {};
  TILE_ROLES.forEach(function (r) { ROLE_NAME[r.id] = r.name; });
  /* أنواع العمال في البلاط — المقشطة نوع واحد بمرحلتين على سطر اليوم */
  var WORKER_ROLES = [
    { id: 'bresta', name: 'صانع بريستا' },
    { id: 'makana', name: 'صانع مكنة' },
    { id: 'ardiya', name: 'أرضية' },
    { id: 'mokashta', name: 'مقشطة (جلي وتنعيم)' }
  ];
  var WORKER_ROLE_NAME = {};
  WORKER_ROLES.forEach(function (r) { WORKER_ROLE_NAME[r.id] = r.name; });
  function workerRoleName(role) {
    if (role === 'gali' || role === 'taneem') return WORKER_ROLE_NAME.mokashta;   /* بيانات قديمة */
    return WORKER_ROLE_NAME[role] || 'بلاط';
  }
  var PLACE = { tile: 'مصنع البلاط', interlock: 'مصنع الانترلوك', truck: 'العربية', monthly: 'شهري', daily: 'يومية حر' };

  /* ---------- الإعدادات والبيانات ---------- */
  function defaultSettings() {
    return {
      factoryName: 'مصنع الأميرة',
      tagline: 'بلاط الأول وانترلوك الحديث',
      phone1: '01005675704',
      phone2: '01113132151',
      tileRates: { bresta: 0, makana: 0, ardiya: 0, gali: 0, taneem: 0 },
      crews: [
        { id: 'c1', name: 'طقم محمد شعبان', rate: 17, ownerId: null,
          products: [{ id: 'p1', name: 'إنترلوك', rate: 17 }, { id: 'p2', name: 'بندورة', rate: 10 }] },
        { id: 'c2', name: 'طقم عبده مناور', rate: 15, ownerId: null,
          products: [{ id: 'p1', name: 'إنترلوك', rate: 15 }, { id: 'p2', name: 'بندورة', rate: 10 }] }
      ],
      truck: { driver: 300, worker: 250, trip: 250 },
      takhleeRate: 300,
      extraNames: ['رص بلاطات', 'خصم تالف', 'بدل سفر']
    };
  }
  function emptyDB() {
    return { v: SCHEMA, settings: defaultSettings(), workers: [], days: {}, advances: [], extras: [],
             oneoffs: [], overrides: {}, frozen: {}, rateHistory: {}, chargeWeek: {}, factoryItems: [], payments: [], payouts: [],
             loans: [], loanDeductions: [] };
  }
  function normalize(db) {
    db.settings = db.settings || defaultSettings();
    var d = defaultSettings();
    Object.keys(d).forEach(function (k) { if (db.settings[k] === undefined) db.settings[k] = d[k]; });
    db.workers = db.workers || []; db.days = db.days || {}; db.advances = db.advances || [];
    db.extras = db.extras || []; db.oneoffs = db.oneoffs || []; db.overrides = db.overrides || {};
    db.frozen = db.frozen || {}; db.rateHistory = db.rateHistory || {}; db.chargeWeek = db.chargeWeek || {};
    db.factoryItems = db.factoryItems || [];
    db.payments = db.payments || [];
    db.payouts = db.payouts || [];
    db.loans = db.loans || [];
    db.loanDeductions = db.loanDeductions || [];
    (db.workers || []).forEach(function (w) { if (w.servesIds === undefined) w.servesIds = w.servesId ? [w.servesId] : []; });
    (db.settings.crews || []).forEach(function (c) {
      if (c.ownerId === undefined) c.ownerId = null;
      if (!c.products || !c.products.length) {
        c.products = [{ id: 'p1', name: 'إنترلوك', rate: Number(c.rate || 0) },
                      { id: 'p2', name: 'بندورة', rate: 10 }];
      }
    });
    /* بيانات قديمة: أمتار الطقم كانت رقم واحد — بنحولها لأول منتج عشان تبان في الشاشة */
    Object.keys(db.days || {}).forEach(function (dt) {
      var cm = db.days[dt] && db.days[dt].crewMetres;
      if (!cm) return;
      Object.keys(cm).forEach(function (cid) {
        var v = cm[cid];
        if (v === null || v === undefined || typeof v === 'object') return;
        var cr = (db.settings.crews || []).filter(function (c) { return c.id === cid; })[0];
        var pid = (cr && cr.products && cr.products[0] && cr.products[0].id) || 'p1';
        cm[cid] = {}; cm[cid][pid] = Number(v || 0);
      });
    });
    return db;
  }
  /* تحويل بيانات النسخة القديمة: كل عامل كان في قسم واحد وكل يوم فيه حضور وأمتار */
  function migrate(old) {
    var db = emptyDB();
    db.settings = Object.assign(defaultSettings(), old.settings || {});
    if (!db.settings.tagline) db.settings.tagline = 'بلاط الأول وانترلوك الحديث';
    db.workers = (old.workers || []).map(function (w) {
      return {
        id: w.id, name: w.name, active: w.active !== false,
        defPlace: w.section || 'tile',
        defRole: w.section === 'tile' ? (w.role || 'gali') : (w.section === 'truck' ? (w.role || 'driver') : null),
        payType: w.payType || (w.section === 'truck' ? 'daily' : 'metre'),
        rate: w.rate === undefined ? '' : w.rate, rateFrom: '2000-01-01',
        crewId: w.crewId || null, shareType: w.shareType || 'pct', shareValue: w.shareValue === undefined ? '' : w.shareValue,
        servesId: w.servesId || ''
      };
    });
    var byId = {};
    db.workers.forEach(function (w) { byId[w.id] = w; });
    Object.keys(old.days || {}).forEach(function (dt) {
      var od = old.days[dt] || {};
      var nd = { entries: {}, crewMetres: od.crewMetres || {}, trips: od.trips || [] };
      (od.present || []).forEach(function (wid) {
        var w = byId[wid]; if (!w) return;
        if (w.defPlace === 'tile') {
          nd.entries[wid] = { place: 'tile', role: w.defRole || 'gali', metres: (od.tileMetres || {})[wid] === undefined ? '' : od.tileMetres[wid] };
        } else if (w.defPlace === 'interlock') {
          nd.entries[wid] = { place: 'interlock', crewId: w.crewId || null };
        } else {
          if (w.payType === 'trip') return;
          nd.entries[wid] = { place: 'truck' };
        }
      });
      db.days[dt] = nd;
    });
    db.advances = old.advances || [];
    db.overrides = old.overrides || {};
    db.frozen = old.frozen || {};
    return db;
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        var from = Number(parsed.v || 1);
        if (from > SCHEMA) { MIGRATE_FAIL = 'newer'; return parsed; }   /* بيانات من نسخة أحدث: مش بنكتب فوقها */
        if (from < SCHEMA) {
          var bak = 'agoor_backup_v' + from + '_' + Date.now();
          try { localStorage.setItem(bak, raw); } catch (e) { }        /* نسخة من الشكل القديم قبل أي ترحيل */
          var migrated = normalize(migrateDb(parsed, from));
          localStorage.setItem(KEY, JSON.stringify(migrated));
          LAST_BACKUP = bak;
          return migrated;
        }
        return normalize(parsed);
      }
      var old = localStorage.getItem(OLDKEY);
      if (old) {
        try { localStorage.setItem('agoor_backup_v1_' + Date.now(), old); } catch (e) { }
        var m = migrate(JSON.parse(old));
        m.v = SCHEMA;
        localStorage.setItem(KEY, JSON.stringify(m));
        return m;
      }
    } catch (e) { console.warn(e); }
    return DEMO ? demoDB() : emptyDB();
  }
  /* أي عامل ليه حركة في اليوم (نقلة/أمتار/يومية/طقم/تخليع/شهري) بيتعلّم حاضر لوحده */
  function markPresentFromLines() {
    var d = DB.days && DB.days[S.date];
    if (!d) return;
    var has = {};
    (d.tileWork || []).forEach(function (rec) { (rec.workers || []).forEach(function (id) { if (Number(rec.metres) > 0) has[id] = 1; }); });
    Object.keys(d.entries || {}).forEach(function (id) { has[id] = 1; });
    (d.trips || []).forEach(function (tr) {
      (tr.workerIds || []).forEach(function (id) { has[id] = 1; });
      if (!(tr.workerIds || []).length && tr.driverId) has[tr.driverId] = 1;
    });
    Object.keys(d.monDays || {}).forEach(function (id) { has[id] = 1; });
    (DB.oneoffs || []).forEach(function (o) { if (o.date === S.date && o.workerId) has[o.workerId] = 1; });
    d.attendance = d.attendance || {};
    Object.keys(has).forEach(function (id) {
      if (workerById(id) && d.attendance[id] !== 'present') d.attendance[id] = 'present';
    });
  }

  function save() {
    if (MIGRATE_FAIL) { alert('البيانات اللي على الجهاز معمولة بنسخة أحدث من التطبيق. مش هكتب فوقها. نزّل نسخة احتياطية وحدّث التطبيق.'); return; }
    try { localStorage.setItem(KEY, JSON.stringify(DB)); }
    catch (e) { alert('مش قادر أحفظ البيانات على الجهاز. جرّب تفضّي مساحة.'); }
    /* النسخة التجريبية ما بتلمسش السحابة أبدًا */
    if (!DEMO && window.Cloud && window.Cloud.state.user) window.Cloud.localChanged(function () { return DB; });
  }

  var SCHEMA = 8;
  var MIGRATE_FAIL = null;
  /* ترحيل من نسخة لنسخة: بنزوّد الحقول الجديدة وبنسيب كل حاجة المستخدم كتبها زي ما هي */
  var MIGRATIONS = {
    3: function (db) {
      (db.workers || []).forEach(function (w) {
        if (w.defPlace === 'interlock' && (w.payType === 'metre' || !w.payType)) w.payType = 'share';
        if (w.chargeTo === undefined) w.chargeTo = '';
      });
      (db.settings && db.settings.crews || []).forEach(function (c) { if (c.ownerId === undefined) c.ownerId = null; });
      (db.oneoffs || []).forEach(function (o) { if (o.crewId === undefined) o.crewId = null; });
      db.factoryItems = db.factoryItems || [];
      db.chargeWeek = db.chargeWeek || {};
      db.v = 3;
      return db;
    },
    4: function (db) {
      /* كل طقم بقى ليه منتجات بسعر متر لكل واحد، والأمتار القديمة تروح لأول منتج */
      (db.settings && db.settings.crews || []).forEach(function (c) {
        if (!c.products || !c.products.length) {
          c.products = [{ id: 'p1', name: 'إنترلوك', rate: Number(c.rate || 0) },
                        { id: 'p2', name: 'بندورة', rate: 10 }];
        }
      });
      Object.keys(db.days || {}).forEach(function (dt) {
        var cm = db.days[dt] && db.days[dt].crewMetres;
        if (!cm) return;
        Object.keys(cm).forEach(function (cid) {
          var v = cm[cid];
          if (v === null || v === undefined || typeof v !== 'object') {
            cm[cid] = { p1: Number(v || 0) };
          }
        });
      });
      db.v = 4;
      return db;
    },
    5: function (db) {
      /* شغل البلاط بقى سطور: دور + أمتار + اللي اشتغلوا عليه (بدل خانة لكل عامل) */
      C.migrateTileWork(db);
      db.v = 5;
      return db;
    },
    6: function (db) {
      /* المقشطة بقت نوع واحد: جلي وتنعيم بيتحددوا على سطر اليوم.
         العمال اللي كانوا «جالي» أو «تنعيم» بيتحولوا لـ«مقشطة» — ومراحلهم القديمة محفوظة في سطور الأيام. */
      (db.workers || []).forEach(function (w) {
        if (w.defPlace === 'tile' && (w.defRole === 'gali' || w.defRole === 'taneem')) w.defRole = 'mokashta';
      });
      Object.keys(db.days || {}).forEach(function (dt) {
        var d = db.days[dt] || {};
        (d.tileWork || []).forEach(function (rec) {
          if (rec.role === 'mokashta') rec.role = 'gali';
        });
        Object.keys(d.entries || {}).forEach(function (wid) {
          var e = d.entries[wid];
          if (e && e.place === 'tile' && e.role === 'mokashta') e.role = 'gali';
        });
      });
      db.v = 6;
      return db;
    },
    7: function (db) {
      /* فرد الأرضية بقى يخدم أكتر من صانع، وبقى فيه راتب شهري (غفير / مدير عمال) ودفعاته */
      (db.workers || []).forEach(function (w) {
        if (w.servesIds === undefined) w.servesIds = w.servesId ? [w.servesId] : [];
        if (w.payType === 'monthly' && w.salary === undefined) w.salary = w.rate || '';
      });
      db.payments = db.payments || [];
      db.v = 7;
      return db;
    },
    8: function (db) {
      /* السلفة بقت رصيد قائم: سلفة بتتسجل بمبلغها وتاريخها، والخصم بيتكتب بإيدك
         في كشف حساب العامل. مفيش أقساط ومفيش خصم تلقائي. */
      db.loans = db.loans || [];
      db.loanDeductions = db.loanDeductions || [];
      db.v = 8;
      return db;
    }
  };
  function migrateDb(raw, from) {
    var db = raw;
    for (var v = from + 1; v <= SCHEMA; v++) {
      if (MIGRATIONS[v]) db = MIGRATIONS[v](db) || db;
    }
    db.v = SCHEMA;
    return db;
  }

  var DB = load();
  var S = { tab: 'day', date: C.todayStr(), entry: null, editing: null, pricesWeek: null,
            flash: null, setSub: null, q: null, dirty: false, month: null, monthWid: null,
            stmtWid: null, stmtOpen: {}, payMode: null };
  var LAST_BACKUP = null;
  /* الجمعة: تقدر تفتحها وتسجّل فيها، وشغلها بيتحسب في الأسبوع اللي بعدها */
  var hashTab = (location.hash || '').replace('#', '');
  if (hashTab === 'prices') { S.tab = 'settings'; S.setSub = 'prices'; }
  else if (['day', 'settle', 'workers', 'settings'].indexOf(hashTab) !== -1) S.tab = hashTab;
  /* الريفريش بيرجّعه لنفس الشاشة ونفس الأسبوع اللي كان فيهم */
  var UIKEY = KEY + '_ui';
  (function () {
    if (hashTab) return;
    try {
      var ui = JSON.parse(localStorage.getItem(UIKEY) || 'null');
      if (!ui) return;
      if (['day', 'settle', 'workers', 'settings'].indexOf(ui.tab) !== -1) S.tab = ui.tab;
      /* مفيش استرجاع لتاريخ اليوم — التطبيق يفتح على النهاردة دايمًا (كان بيفتح على ٢٦ ديسمبر) */
      if (ui.setSub && ui.tab === 'settings') S.setSub = ui.setSub;
    } catch (e) { }
  })();
  function saveUI() {
    try { localStorage.setItem(UIKEY, JSON.stringify({ tab: S.tab, date: S.date, setSub: S.setSub || null })); } catch (e) { }
  }

  function uid(p) { return (p || 'w') + Math.random().toString(36).slice(2, 8); }
  function workerById(id) { return DB.workers.filter(function (w) { return w.id === id; })[0]; }
  function activeWorkers() { return DB.workers.filter(function (w) { return w.active !== false; }); }
  /* آخر طقم اشتغل معاه العامل — عشان اليوم العادي ما يحتاجش اختيار */
  function lastCrewOf(wid) {
    var keys = Object.keys(DB.days || {}).sort().reverse();
    for (var i = 0; i < keys.length; i++) {
      var e = (DB.days[keys[i]] || {}).entries || {};
      var en = e[wid];
      if (en && en.place === 'interlock' && en.crewId) return en.crewId;
    }
    return null;
  }

  function dayData(dateStr, create) {
    if (!DB.days[dateStr] && !create) return null;
    if (!DB.days[dateStr]) DB.days[dateStr] = { tileWork: [], entries: {}, crewMetres: {}, trips: [] };
    var d = DB.days[dateStr];
    d.entries = d.entries || {}; d.crewMetres = d.crewMetres || {}; d.trips = d.trips || []; d.tileWork = d.tileWork || [];
    return d;
  }
  function crewById(id) { return (DB.settings.crews || []).filter(function (c) { return c.id === id; })[0]; }
  /* طريقة حساب يوم العربية بتتسجل مع اليوم نفسه؛ لو اليوم قديم ومفيهوش تسجيل بنرجع لنوع العامل */
  function truckPayMode(e, w) {
    if (e && (e.pay === 'trip' || e.pay === 'daily')) return e.pay;
    return (w && w.payType === 'trip') ? 'trip' : 'daily';
  }
  /* لما يتغيّر نوع عامل العربية، أيامه القديمة اللي متسجلش نوعها بتاخد النوع القديم */
  function stampTruckDays(wid, mode) {
    Object.keys(DB.days || {}).forEach(function (dt) {
      var e = DB.days[dt] && DB.days[dt].entries && DB.days[dt].entries[wid];
      if (e && e.place === 'truck' && !e.pay) e.pay = mode === 'trip' ? 'trip' : 'daily';
    });
  }
  /* اختيار تحميل اليومية: طقم أو المصنع — لكل أسبوع */
  function chargeSelect(wid, fallback) {
    var ws = weekOfDate();
    var ov = (DB.chargeWeek[ws] || {});
    var w = workerById(wid);
    var cur = ov[wid] !== undefined ? ov[wid] : (fallback || (w && w.chargeTo ? w.chargeTo : 'factory'));
    var opts = '<option value="factory"' + (cur === 'factory' ? ' selected' : '') + '>على المصنع</option>';
    (DB.settings.crews || []).forEach(function (c) {
      opts += '<option value="' + c.id + '"' + (cur === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    });
    return '<select class="chargeselect" data-act="charge-week" data-id="' + wid + '">' + opts + '</select>';
  }

  /* ---------- الأسعار بتاريخ سريان ---------- */
  function currentRate(key) {
    var s = DB.settings;
    if (key.indexOf('tile.') === 0) return Number(s.tileRates[key.slice(5)] || 0);
    if (key.indexOf('crew.') === 0) { var c = crewById(key.slice(5)); return c ? Number(c.rate || 0) : 0; }
    if (key.indexOf('product.') === 0) {
      var pp = key.split('.'); var cc0 = crewById(pp[1]);
      var pr0 = cc0 && (cc0.products || []).filter(function (x) { return x.id === pp[2]; })[0];
      return pr0 ? Number(pr0.rate || 0) : 0;
    }
    if (key === 'truck.driver') return Number(s.truck.driver || 0);
    if (key === 'truck.worker') return Number(s.truck.worker || 0);
    if (key === 'truck.trip') return Number(s.truck.trip || 0);
    return 0;
  }
  function applyCurrent(key, value) {
    var s = DB.settings;
    if (key.indexOf('tile.') === 0) s.tileRates[key.slice(5)] = Number(value);
    else if (key.indexOf('crew.') === 0) { var c = crewById(key.slice(5)); if (c) c.rate = Number(value); }
    else if (key.indexOf('product.') === 0) {
      var pp2 = key.split('.'); var cc1 = crewById(pp2[1]);
      var pr1 = cc1 && (cc1.products || []).filter(function (x) { return x.id === pp2[2]; })[0];
      if (pr1) pr1.rate = Number(value);
    }
    else if (key === 'truck.driver') s.truck.driver = Number(value);
    else if (key === 'truck.worker') s.truck.worker = Number(value);
    else if (key === 'truck.trip') s.truck.trip = Number(value);
  }
  /* تغيير سعر: بيتسجل بتاريخ الأسبوع اللي اتغيّر فيه، فالأسابيع القديمة تفضل بسعرها */
  function setRate(key, value, weekStart) {
    var h = DB.rateHistory[key];
    if (!h || !h.length) { DB.rateHistory[key] = [{ from: '2000-01-01', value: currentRate(key) }]; h = DB.rateHistory[key]; }
    var found = null;
    h.forEach(function (e) { if (String(e.from) === String(weekStart)) found = e; });
    if (found) found.value = Number(value);
    else { h.push({ from: weekStart, value: Number(value) }); h.sort(function (a, b) { return String(a.from) < String(b.from) ? -1 : 1; }); }
    applyCurrent(key, value);
    save();
  }
  function rateSince(key) {
    var h = DB.rateHistory[key];
    if (!h || h.length < 2) return null;
    var last = h[h.length - 1];
    return last.from === '2000-01-01' ? null : last.from;
  }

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
  function weekOfDate() { return C.weekStartOf(S.date); }

  var main = document.getElementById('main');

  function render() {
    document.getElementById('app').classList.toggle('is-demo', DEMO);
    var bs = document.getElementById('brandsub');
    if (bs) bs.textContent = DB.settings.factoryName || '';
    document.querySelectorAll('.tab').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === S.tab); });
    if (S.tab === 'day') renderDay();
    else if (S.tab === 'settle') renderSettle();
    else if (S.tab === 'workers') renderWorkers();
    else renderSettings();
    saveUI();
  }
  function weekNav(title) {
    return '<div class="weeknav">' +
      '<button class="navbtn" data-act="week" data-d="-7">‹</button>' +
      '<div class="weektitle">' + title + '</div>' +
      '<button class="navbtn" data-act="week" data-d="7">›</button></div>';
  }

  /* ---------- شاشة اليوم ---------- */
  function renderDay() {
    var ws = C.weekStartOf(S.date);
    var days = C.workDays(ws);
    var d = DB.days[S.date] || { tileWork: [], entries: {}, crewMetres: {}, trips: [] };
    var rates = C.defaultRates(DB, ws);
    var html = weekNav('أسبوع <b>' + esc(C.weekLabel(ws)) + '</b>');
    if (S.flash) { html += '<div class="flash">' + esc(S.flash) + '</div>'; S.flash = null; }

    html += '<div class="daystrip">';
    days.forEach(function (dt) {
      var on = dt === S.date;
      var dd = DB.days[dt];
      var has = dd && (Object.keys(dd.entries || {}).length || Object.keys(dd.crewMetres || {}).length || (dd.trips || []).length || (dd.tileWork || []).length);
      html += '<button class="daychip' + (on ? ' on' : '') + (has ? ' has' : '') + '" data-act="pick" data-date="' + dt + '">' +
        '<span class="dn">' + C.dayName(dt) + '</span><span class="dd">' + C.parseYmd(dt).getDate() + '</span></button>';
    });
    var friD = C.addDays(ws, 6);
    html += '<button class="daychip extra' + (friD === S.date ? ' on' : '') + (C.dayHasData(DB.days[friD]) ? ' has' : '') + '" data-act="pick" data-date="' + friD + '">' +
      '<span class="dn">' + C.dayName(friD) + '</span><span class="dd">' + C.parseYmd(friD).getDate() + '</span><span class="dx">للأسبوع الجاي</span></button>';
    html += '</div>';

    /* خانة البحث أول حاجة في اليوم: اكتب الاسم يروح لمربع العامل */
    html += '<div class="searchrow daysrch"><input id="q-day" data-act="daysearch" autocomplete="off" placeholder="دوّر على اسم العامل وروح لمربعه"><div class="sresult" id="q-day-list" hidden></div></div>';

    if (!DB.workers.length) {
      html += '<section class="card onboard"><h2>أول خطوة</h2>' +
        '<p class="oneline">ضيف عمالك مرة واحدة (اسم، قسم، فلوس)، وبعدها كل يوم سجّل مين اشتغل وعمل كام.</p>' +
        '<button class="btn primary wide" data-act="new">＋ ضيف أول عامل</button></section>';
      main.innerHTML = html + '<div class="spacer"></div>';
      return;
    }

    var ids = Object.keys(d.entries || {});
    var tw = d.tileWork || [];
    var trips = d.trips || [];
    var tileTotal = 0;
    tw.forEach(function (rec) { tileTotal += tileRecordInfo(rec, rates, ws).total; });
    /* الأرضية اللي بيخدم صنايعة: أرقامهم بتتحسب لوحدها في الحساب — وهنا بنعرضها كمان */
    var wkFloor = C.computeWeek(DB, ws).lines.tile.filter(function (l) { return l.auto && l.date === S.date; });
    var floorTotal = 0;
    wkFloor.forEach(function (l) { floorTotal += Number(l.amount || 0); });
    var todayTotal = C.R(tileTotal + floorTotal);
    ids.forEach(function (wid) {
      var e = d.entries[wid], w = workerById(wid);
      if (!w || !e) return;
      if (e.place === 'interlock' && w.payType === 'daily') todayTotal += C.crewWage(DB, w, ws);
      else if (e.place === 'truck' && truckPayMode(e, w) !== 'trip') todayTotal += C.rateFor(w, rates, 'driver', ws);
      else if (e.place === 'daily') todayTotal += Number(e.rate || 0) || C.freeDayRateOf(DB, w, ws);
      (e.more || []).forEach(function (m) {
        if (!m || !m.place) return;
        if (m.place === 'interlock' && w.payType === 'daily') todayTotal += (m.rate === undefined || m.rate === null || m.rate === '') ? C.crewWage(DB, w, ws) : Number(m.rate);
        else if (m.place === 'truck') todayTotal += C.rateFor(w, rates, 'driver', ws);
        else if (m.place === 'daily') todayTotal += (m.rate === undefined || m.rate === null || m.rate === '') ? C.freeDayRateOf(DB, w, ws) : Number(m.rate);
      });
    });
    trips.forEach(function (tr) { todayTotal += Number(tr.amount || 0) * Math.max(1, Number(tr.count || 1)); });
    /* أمتار الأطقم + عمال اليوم الواحد + يوميات الشهري: جزء من رقم اليوم زي ما بيظهروا في السجل */
    (DB.settings.crews || []).forEach(function (c0) {
      var cm0 = (d.crewMetres || {})[c0.id] || {};
      var pr0 = (c0.products && c0.products.length) ? c0.products : [{ id: 'p1', rate: Number(c0.rate || 0) }];
      pr0.forEach(function (pr) {
        var m0 = Number(cm0[pr.id]) || 0;
        var rt0 = ((rates.crews || {})[c0.id] || {})[pr.id];
        if (rt0 === undefined) rt0 = Number(pr.rate || 0);
        todayTotal += m0 * Number(rt0);
      });
    });
    DB.oneoffs.filter(function (o) { return o.date === S.date; }).forEach(function (o) { todayTotal += Number(o.amount || 0); });
    Object.keys(d.monDays || {}).forEach(function (mw) { todayTotal += Number((d.monDays[mw] || {}).amount || 0); });

    var nLines = tw.length + ids.length;
    var dayAdv = (DB.advances || []).filter(function (a) { return a.date === S.date; });
    var dayAdvSum = dayAdv.reduce(function (s, a) { return s + (Number(a.amount) || 0); }, 0);
    var doneIds = {};
    tw.forEach(function (rec) { (rec.workers || []).forEach(function (id) { doneIds[id] = 1; }); });
    ids.forEach(function (id) { doneIds[id] = 1; });

    /* ١) الرقم الكبير — أهم حاجة في الشاشة */
    html += '<section class="hero">' +
      '<div class="hlbl">' + esc(C.dayName(S.date) + ' ' + C.shortDate(S.date)) + '</div>' +
      '<div class="hnum">' + money(todayTotal) + '</div>' +
      '<div class="hsub">' + (nLines ? (Object.keys(doneIds).length + ' عامل · ' + nLines + ' سطر شغل') : 'لسه مفيش شغل متسجل النهاردة') + '</div>' +
      (dayAdvSum ? '<div class="hexp"><span>مصاريف النهاردة</span><b>' + money(dayAdvSum) + '</b></div>' : '') +
      '<div class="hbtns">' +
      '<button class="btn primary big" data-act="add-advance">＋ مصاريف</button>' +
      '</div>' +
      '<div class="hquick">' +
      '<button data-act="add-trip">＋ نقلة</button>' +
      '<button data-act="add-daily">＋ يومية حر</button>' +
      '</div></section>';

    /* ٢) العمال النهاردة — الحضور بداية التسجيل: حضر ← اشتغل فين ← سجّل */
    var actW = activeWorkers().slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
    /* قاعدة واحدة للحضور: أي حركة في اليوم = حاضر (C.presentOf) */
    var attMap = C.presentOf(d);
    var cAtt = d.crewAtt || {};
    var nP = 0, nA = 0;
    actW.forEach(function (x) { if (attMap[x.id] === 'present') nP++; else if (attMap[x.id] === 'absent') nA++; });
    var wkA = C.computeWeek(DB, ws);
    S.att = S.att || {};
    function recIdOf(wid) {
      var rid = null;
      (d.tileWork || []).forEach(function (rec) { if ((rec.workers || []).indexOf(wid) !== -1 && !rid) rid = rec.id; });
      return rid;
    }
    function todayLinesOf(wid) {
      return wkA.lines.tile.filter(function (l) { return l.date === S.date && l.workerId === wid; });
    }
    function recBitsOf(wid) {
      var bits = [];
      todayLinesOf(wid).forEach(function (l) {
        if (l.auto && l.sources && l.sources.length) {
          bits.push((ROLE_NAME[l.role] || l.role) + ' · من ' + l.sources.map(function (s0) { return esc(s0.name) + ' ' + fmt(s0.metres) + 'م'; }).join(' + ') + ' × ' + fmt(l.rate) + ' = ' + fmt(l.amount) + ' ج');
        } else {
          bits.push((ROLE_NAME[l.role] || l.role) + ' · ' + fmt(l.metres) + ' م × ' + fmt(l.rate) + ' = ' + fmt(l.amount) + ' ج');
        }
      });
      var e = d.entries && d.entries[wid];
      if (e) {
        var wE = workerById(wid);
        var tagE = PLACE[e.place] || '';
        if (e.place === 'interlock') {
          var ccE = crewById(e.crewId || wE.crewId);
          tagE = e.takhlee ? 'تخليع' : (ccE ? ccE.name : 'انترلوك');
        }
        if (e.place === 'truck') tagE += truckPayMode(e, wE) === 'trip' ? ' · نقلة' : ' · يومية';
        var amtE = 0;
        if (e.place === 'interlock') {
          if (e.takhlee) amtE = Number(e.rate || 0);
          else if (wE.payType === 'daily') amtE = (e.rate === undefined || e.rate === null || e.rate === '') ? C.crewWage(DB, wE, ws) : Number(e.rate);
        } else if (e.place === 'truck') amtE = truckPayMode(e, wE) === 'trip' ? 0 : C.rateFor(wE, rates, 'driver', ws);
        else if (e.place === 'daily') { amtE = Number(e.rate || 0) || C.freeDayRateOf(DB, wE, ws); if (e.note) tagE += ' · ' + e.note; }
        bits.push(tagE + (amtE ? ' · ' + fmt(amtE) + ' ج' : ''));
      }
      return bits;
    }
    function placesOf(w) {
      var base = (w.defPlace || 'tile');
      if (base === 'truck') return [['truck', 'عربية'], ['daily', 'يومية']];
      if (base === 'interlock' || base === 'monthly') return [['interlock', 'إنترلوك'], ['daily', 'يومية']];
      return [['tile', 'بلاط'], ['interlock', 'إنترلوك'], ['truck', 'عربية'], ['daily', 'يومية']];
    }
    function dayLinesFor(wid, simple) {
      var w0 = workerById(wid);
      if (!w0) return [];
      var out = [];
      todayLinesOf(wid).forEach(function (l) {
        var lbl;
        if (l.auto && l.sources && l.sources.length) {
          lbl = (ROLE_NAME[l.role] || l.role) + ' · من ' + l.sources.map(function (s0) { return s0.name; }).join(' + ') + ' · ' + fmt(l.metres) + 'م × ' + fmt(l.rate);
        } else {
          lbl = (ROLE_NAME[l.role] || l.role) + ' · ' + fmt(l.metres) + 'م × ' + fmt(l.rate);
        }
        out.push({ label: lbl, amount: Number(l.amount || 0), edit: l.recId ? { act: 'edit-tilework', id: l.recId, w: wid } : null });
      });
      (wkA.lines.truck || []).forEach(function (l) {
        if (l.date !== S.date || l.workerId !== wid) return;
        if (l.kind === 'trip') out.push({ label: 'نقلة عربية' + (Number(l.men) > 1 ? ' (÷ ' + l.men + ')' : ''), amount: Number(l.amount || 0), edit: l.tripId ? { act: 'edit-trip', id: l.tripId } : null });
        else out.push({ label: 'عربية · يومية', amount: Number(l.amount || 0), inline: { kind: 'truckday', w: wid } });
      });
      (wkA.lines.daily || []).forEach(function (l) {
        if (l.date !== S.date || l.workerId !== wid) return;
        var eD = (d.entries || {})[wid] || {};
        out.push({ label: 'يومية حر' + (eD.note ? ' · ' + eD.note : ''), amount: Number(l.amount || 0), inline: { kind: 'daily', w: wid } });
      });
      var e0 = (d.entries || {})[wid];
      if (e0 && e0.more && e0.more.length) {
        e0.more.forEach(function (m0) {
          if (!m0 || !m0.place) return;
          var ccM = m0.crewId ? crewById(m0.crewId) : null;
          if (m0.place === 'interlock') {
            if (m0.takhlee) out.push({ label: (simple ? 'تخليع' : ('تخليع' + (ccM ? ' · ' + ccM.name : ''))), amount: Number(m0.rate || 0) });
            else if ((w0.payType || '') === 'daily') out.push({ label: (simple ? 'يومية' : ('يومية إنترلوك' + (ccM ? ' · ' + ccM.name : ''))), amount: (m0.rate === undefined || m0.rate === null || m0.rate === '') ? C.crewWage(DB, w0, ws) : Number(m0.rate) });
            else out.push({ label: 'مع ' + (ccM ? ccM.name : 'طقم'), amount: 0 });
          } else if (m0.place === 'truck') {
            var tk0 = (m0.rate === undefined || m0.rate === null || m0.rate === '') ? C.rateFor(w0, rates, 'driver', ws) : Number(m0.rate);
            out.push({ label: 'عربية · يومية', amount: tk0 });
          } else if (m0.place === 'daily') {
            var fAmt = (m0.rate === undefined || m0.rate === null || m0.rate === '') ? C.freeDayRateOf(DB, w0, ws) : Number(m0.rate);
            out.push({ label: 'يومية حر' + (m0.note ? ' · ' + m0.note : ''), amount: fAmt });
          }
        });
      }
      if (e0 && e0.place === 'interlock') {
        var cc0 = crewById(e0.crewId || w0.crewId);
        if (e0.takhlee) {
          var rk0 = (e0.rate === null || e0.rate === undefined || e0.rate === '') ? Number(w0.rate || 0) : Number(e0.rate);
          out.push({ label: (simple ? 'تخليع' : ('تخليع' + (cc0 ? ' · ' + cc0.name : ''))), amount: rk0, edit: { act: 'edit-takhlee', w: wid } });
        } else if ((w0.payType || '') === 'daily') {
          var dw0 = (e0.rate === null || e0.rate === undefined || e0.rate === '') ? C.crewWage(DB, w0, ws) : Number(e0.rate);
          out.push({ label: (simple ? 'يومية' : ('يومية إنترلوك' + (cc0 ? ' · ' + cc0.name : ''))), amount: dw0, edit: { act: 'edit-entry', id: wid } });
        } else if (e0.crewId && cc0 && (w0.defPlace || 'tile') !== 'interlock') {
          out.push({ label: 'مع ' + cc0.name, amount: 0 });
        }
      }
      var md0 = (d.monDays || {})[wid];
      if (md0) out.push({ label: 'يومية شهري', amount: Number(md0.amount || 0) });
      return out;
    }
    function dayExpensesFor(wid) {
      var s0 = 0;
      (DB.advances || []).forEach(function (a0) { if (a0.date === S.date && a0.workerId === wid) s0 += Number(a0.amount || 0); });
      return C.R(s0);
    }
    /* عضو طقم: تحديد لوحده إنه اشتغل مع الطقم النهاردة (حتى لو عنده بلاط/نقلة/يومية) */
    function crewManChip(x, simple) {
      if (!simple) return '';
      var cid0 = x.crewId;
      if (!cid0) return '';
      if (!(DB.settings.crews || []).some(function (c) { return c.id === cid0; })) return '';
      var e1 = (d.entries || {})[x.id];
      var on = (e1 ? [e1].concat(e1.more || []) : []).some(function (en) {
        return en && en.place === 'interlock' && (en.crewId || null) === (cid0 || null) && !en.takhlee;
      });
      return '<button class="chip cm' + (on ? ' on' : '') + '" data-act="crew-man" data-w="' + x.id + '" data-c="' + cid0 + '">' +
        (on ? 'شيله من الطقم' : 'اشتغل مع الطقم') + '</button>';
    }
    function attRow2(x, simple, shareN) {
      var stt = attMap[x.id] || '';
      var st = S.att[x.id] || null;
      var h = '<div class="attrow2"><div class="arow"><button class="anm anmbtn" data-act="quick-w" data-w="' + x.id + '">' + esc(x.name) + '</button>' +
        '<button class="chip att' + (stt === 'present' ? ' on' : '') + '" data-act="att" data-w="' + x.id + '" data-v="present">حضر</button>' +
        '<button class="chip att' + (stt === 'absent' ? ' on' : '') + '" data-act="att" data-w="' + x.id + '" data-v="absent">غاب</button>' +
        crewManChip(x, simple) + '</div>';
      var eNow = (d.entries || {})[x.id];
      var dl = dayLinesFor(x.id, simple);
      var dExp = dayExpensesFor(x.id);
      if (shareN && (x.payType || '') === 'owner') {
        /* المسؤول شير في طقمه: كارته فيها نصيبه هو بس — إجمالي الطقم ويومياته في سطر الطقم فوق */
        dl.push({ label: 'نصيبه من الطقم', amount: Number(shareN), edit: { act: 'edit-share', w: x.id } });
        if (dExp) dl.push({ label: 'مصاريف خدها', amount: -dExp, edit: { act: 'edit-advance', w: x.id } });
        dl.push({ label: 'الباقي ليه', amount: C.R(Number(shareN) - dExp), info: true });
      } else if (shareN) dl.push({ label: 'نصيب الطقم النهاردة', amount: Number(shareN), edit: { act: 'edit-share', w: x.id } });
      var dTot = 0;
      dl.forEach(function (l0) { if (!l0.info) dTot += Number(l0.amount || 0); });
      if (dExp && !(shareN && (x.payType || '') === 'owner')) dl.push({ label: 'مصاريف', amount: -dExp, neg: true, edit: { act: 'edit-advance', w: x.id } });
      if (dl.length) {
        /* كل سطور العامل النهاردة تحت اسمه، وبعدهم الإجمالي، ولو عليه سلفة الصافي */
        h += '<div class="wlines">';
        dl.forEach(function (l0) {
          var edBtn = '';
          if (l0.edit) {
            edBtn = '<button class="chip edit ln" data-act="' + l0.edit.act + '"' +
              (l0.edit.id ? ' data-id="' + l0.edit.id + '"' : '') +
              (l0.edit.w ? ' data-w="' + l0.edit.w + '"' : '') + '>تعديل</button>';
          }
          if (l0.inline) {
            h += '<div class="wline"><span class="wl">' + esc(l0.label) + '</span>' +
              '<span class="wr"><input class="linput" type="number" inputmode="decimal" data-act="line-amount" data-kind="' + l0.inline.kind + '" data-w="' + l0.inline.w + '" value="' + num(l0.amount) + '"><span class="lc">ج</span></span></div>';
          } else {
            h += '<div class="wline"><span class="wl">' + esc(l0.label) + '</span>' +
              '<span class="wr">' + (Number(l0.amount) ? '<b class="wa">' + fmt(l0.amount) + ' ج</b>' : '<span class="wa zero">—</span>') + edBtn + '</span></div>';
          }
        });
        var ownerRow = (x.payType || '') === 'owner' && !!shareN;
        if ((dl.length > 1 || dExp || shareN) && !ownerRow) h += '<div class="wtot"><span>الإجمالي</span><b>' + fmt(dTot) + ' ج</b></div>';
        if (dExp && !ownerRow) {
          h += '<div class="wnet"><span>الصافي</span><b>' + fmt(C.R(dTot - dExp)) + ' ج</b></div>';
        }
        h += '</div>';
        if (!simple || (eNow && eNow.takhlee)) {
          var eid0 = recIdOf(x.id);
          var eact = (eNow && eNow.takhlee) ? ('edit-takhlee" data-w="' + x.id)
            : (eid0 ? ('edit-tilework" data-id="' + eid0) : ('edit-entry" data-id="' + x.id));
          h += '<div class="arec"><button class="chip edit" data-act="' + eact + '">تعديل</button></div>';
        }
      } else if (stt === 'absent') {
        h += '<div class="agab">غايب</div>';
      } else if (stt === 'present' && simple) {
        /* عضو طقم: الحضور بس. تغيير نوع يومه من دوسة على اسمه */
        var ptag = '';
        if (x.payType === 'daily') ptag = 'يومية ' + fmt(C.crewWage(DB, x, ws));
        else if (x.payType === 'covered') ptag = 'بيتقاضى من المسؤول';
        else if (x.payType === 'owner') ptag = 'مسؤول الطقم';
        if (ptag) h += '<div class="arec"><span class="arectxt">' + esc(ptag) + '</span></div>';
      } else if (stt === 'present') {
        var pl = (st && st.place) || '';
        h += '<div class="aform"><div class="aplace"><span class="aplbl">اشتغل فين؟</span>' +
          placesOf(x).map(function (pp) {
            return '<button class="chip' + (pl === pp[0] ? ' on' : '') + '" data-act="att-place" data-w="' + x.id + '" data-v="' + pp[0] + '">' + pp[1] + '</button>';
          }).join('') + '</div>';
        if (pl === 'tile') {
          var stage0 = (st && st.stage) || C.payRole(x.defRole || 'gali');
          var partners = actW.filter(function (y) { return y.id !== x.id; });
          h += '<div class="aformline">' +
            ['gali', 'taneem', 'ardiya', 'bresta', 'makana'].map(function (r) {
              return '<button class="chip' + (stage0 === r ? ' on' : '') + '" data-act="att-stage" data-w="' + x.id + '" data-v="' + r + '">' + (ROLE_NAME[r] || r) + '</button>';
            }).join('') +
            '<input class="ainp" id="am-' + x.id + '" type="number" inputmode="decimal" placeholder="أمتار">' +
            '<span class="amul">متر × ' + fmt(C.rateFor(x, rates, C.payRole(stage0), ws)) + '</span>' +
            '</div><div class="aformline">' +
            '<select class="asel" id="ap-' + x.id + '"><option value="">لوحده</option>' +
            partners.map(function (y) { return '<option value="' + y.id + '">مع ' + esc(y.name) + '</option>'; }).join('') + '</select>' +
            '<button class="btn primary asave" data-act="att-save" data-w="' + x.id + '">سجّل</button></div>';
        } else if (pl) {
          h += '<div class="aformline"><button class="btn primary asave" data-act="att-open" data-w="' + x.id + '" data-v="' + pl + '">سجّل</button></div>';
        }
        h += '</div>';
      }
      return h + '</div>';
    }
    function attGrp(title) { return '<div class="attgrp">' + esc(title) + '</div>'; }
    html += '<section class="card attcard bigcard"><header class="cardhead"><h2>العمال النهاردة</h2><span class="hint">' + (nP + ' حضر · ' + nA + ' غاب') + '</span></header>' +
      '<p class="note">مسار واحد: علّم حضر ← اختار اشتغل فين ← سجّل. اللي اتسجل سطره بيقفل.</p>';
    var tileWA = actW.filter(function (x) { return (x.defPlace || 'tile') === 'tile'; });
    if (tileWA.length) {
      html += attGrp('مصنع البلاط');
      WORKER_ROLES.forEach(function (r) {
        var grp = tileWA.filter(function (x) { return workerRoleName(x.defRole) === r.name; });
        if (!grp.length) return;
        html += '<div class="attsub">' + esc(r.name) + ' <span class="cnt">' + grp.length + '</span></div>';
        grp.forEach(function (x) { html += attRow2(x); });
        html += '<div class="addotherrow"><button class="chip" data-act="new-tileline" data-role="' +
          (r.id === 'mokashta' ? 'gali' : r.id) + '">＋ سطر ' + (r.id === 'mokashta' ? 'مقشطة' : 'بلاط') + '</button></div>';
      });
      html += '<div class="addotherrow"><button class="chip" data-act="add-other">＋ ضيف من قسم تاني</button></div>';
    }
    var interWA = actW.filter(function (x) { return x.defPlace === 'interlock'; });
    if (interWA.length) {
      html += attGrp('مصنع الانترلوك');
      var dcsAll = dayCrewSplit() || {};
      S.crewBreak = dcsAll;
      (DB.settings.crews || []).forEach(function (c) {
        var cShare = (dcsAll[c.id] || {}).byId || {};
        var mem = crewMenToday(c.id);
        /* عضو الطقم اللي اشتغل النهاردة في حاجة تانية (بلاط/عربية/يومية) لازم يبان هنا كمان
           عشان يحدد «اشتغل مع الطقم» وياخد نصيبه، من غير ما يتسجل لوحده */
        activeWorkers().forEach(function (x0) {
          if ((x0.crewId || null) !== c.id) return;
          if ((x0.defPlace || 'tile') !== 'interlock') return;
          if (mem.some(function (y0) { return y0.id === x0.id; })) return;
          /* عنده سطر إنترلوك خلاص (على طقمه أو طقم تاني) — بيتعرض هناك */
          var e00 = (d.entries || {})[x0.id];
          var all00 = e00 ? [e00].concat(e00.more || []) : [];
          if (all00.some(function (en) { return en && en.place === 'interlock'; })) return;
          mem = mem.concat([x0]);
        });
        var cst = cAtt[c.id] || '';
        var cmC = (d.crewMetres || {})[c.id] || {};
        var prodC = Object.keys(cmC).some(function (k) { return Number(cmC[k]) > 0; });
        var khC = mem.filter(function (x) { var e0 = (d.entries || {})[x.id]; return e0 && e0.takhlee; }).length;
        var outsC = (DB.oneoffs || []).filter(function (o) { return o.date === S.date && o.crewId === c.id; });
        var cmShow = (d.crewMetres || {})[c.id] || {};
        var prodNames = (c.products && c.products.length) ? c.products : [{ id: 'p1', name: 'إنترلوك' }];
        var mTxt = prodNames.map(function (pr) { return pr.name + ' ' + fmt(Number(cmShow[pr.id] || 0)) + ' م'; }).join(' · ');
        html += '<div class="attcrew"><span class="cnm">' + esc(c.name) + '</span><span class="cmline">' + esc(mTxt) + '</span></div>';
        /* أرقام الطقم الكلية هنا — مش على كارت أي عضو */
        var cbd = (dcsAll[c.id] || {});
        if (cbd.total) {
          html += '<div class="crewsum">إجمالي الطقم ' + fmt(cbd.total) + ' ج' +
            (cbd.dailyWages ? ' · يوميات −' + fmt(cbd.dailyWages) : '') +
            (cbd.outsideWages ? ' · ناس من بره −' + fmt(cbd.outsideWages) : '') +
            ' · الباقي ' + fmt(cbd.remainder) + ' ج</div>';
        }
        mem.forEach(function (x) {
          /* اللي قسمه مش الإنترلوك بيظهر تحت اسمه في قسمه هو — مش هنا كمان */
          if ((x.defPlace || 'tile') !== 'interlock') return;
          html += attRow2(x, true, cShare[x.id]);
        });
        html += '<div class="crewday">' +
            (prodC ? '<span class="cdtag ok">تصنيع النهاردة</span>'
                   : (khC ? '<span class="cdtag kh">تخليع بس · ' + khC + '</span>'
                          : '<span class="cdtag">مفيش شغل مسجّل</span>')) +
            '<button class="chip cm" data-act="edit-crewmetres" data-crew="' + c.id + '">＋ أمتار الطقم</button>' +
            '<button class="chip" data-act="crew-khalaa" data-c="' + c.id + '">يوم تخليع بس</button>' +
            '<button class="chip" data-act="add-other" data-c="' + c.id + '">＋ ضيف من قسم تاني</button>' +
            '<button class="chip" data-act="crew-all-absent" data-c="' + c.id + '">الطقم كله غاب</button>' +
          '</div>' +
          '<button class="btn primary wide crew-save" data-act="crew-save" data-c="' + c.id + '">سجّل الطقم</button>' +
          '<div class="crewfoot">' +
            '<button class="linkbtn" data-act="crew-outside" data-c="' + c.id + '">＋ عامل من بره (مرة واحدة)</button>' +
            outsC.map(function (o) {
              return '<span class="outchip">' + esc(o.name) + ' ' + fmt(o.amount) + ' ج' +
                '<button class="del" data-act="del-outside" data-id="' + o.id + '">حذف</button></span>';
            }).join('') +
          '</div>';
      });
      var looseA = interWA.filter(function (x) {
        var e0 = (d.entries || {})[x.id];
        if (e0 && e0.place === 'interlock' && e0.crewId) return false;
        /* أي عامل إنترلوك من غير طقم لازم يظهر — أيّاً كان المكان اللي اشتغل فيه النهاردة */
        return !(DB.settings.crews || []).some(function (c) { return c.id === x.crewId; });
      });
      if (looseA.length) {
        html += '<div class="attsub">مش متحدد لهم طقم <span class="cnt">' + looseA.length + '</span></div>' +
          '<p class="note">حدّد طقمهم من «العمال»، أو دوس على اسم العامل وسجّل يومه لوحده.</p>';
        looseA.forEach(function (x) { html += attRow2(x, true); });
      }
      html += '<div class="addotherrow"><button class="chip" data-act="add-line" data-place="interlock">＋ سطر إنترلوك</button></div>';
    }
    var truckWA = actW.filter(function (x) { return x.defPlace === 'truck'; });
    html += attGrp('العربية');
    truckWA.forEach(function (x) { html += attRow2(x); });
    html += '<div class="addotherrow">' +
      '<button class="chip" data-act="add-line" data-place="truck">＋ سطر عربية</button>' +
      '<button class="chip" data-act="add-line" data-place="daily">＋ سطر يومية</button>' +
      '<button class="chip" data-act="add-other">＋ ضيف من قسم تاني</button></div>';
    var monWA = actW.filter(function (x) { return x.payType === 'monthly' || x.defPlace === 'monthly'; });
    if (monWA.length) { html += attGrp('رواتب شهرية'); monWA.forEach(function (x) { html += attRow2(x); }); }
    html += '</section>';

    /* ٣) مصاريف النهاردة — مصاريف العامل (اللي خدها في إيده) */
    html += '<section class="card expcard bigcard"><header class="cardhead"><h2>مصاريف النهاردة</h2><span class="hint">' + (dayAdv.length ? money(dayAdvSum) : 'مفيش') + '</span></header>';
    if (dayAdv.length) {
      var SECL = { tile: 'بلاط', interlock: 'إنترلوك', truck: 'عربية', monthly: 'شهري' };
      var bySec = {};
      dayAdv.forEach(function (a) {
        var aw0 = workerById(a.workerId);
        var sc = a.sec || (aw0 && aw0.defPlace) || 'tile';
        bySec[sc] = (bySec[sc] || 0) + Number(a.amount || 0);
      });
      html += '<div class="secbrk">' + ['tile', 'interlock', 'truck'].filter(function (k) { return bySec[k]; }).map(function (k) {
        return '<span class="sb"><i>' + SECL[k] + '</i><b>' + money(bySec[k]) + '</b></span>';
      }).join('') + '</div>';
      html += '<div class="explist">' + dayAdv.map(function (a) {
        var aw = workerById(a.workerId);
        var sc = a.sec || (aw && aw.defPlace) || 'tile';
        return '<div class="exprow"><span class="en">' + esc(aw ? aw.name : '—') + '</span><span class="etag">' + SECL[sc] + '</span><b class="ea">' + money(a.amount) + '</b>' +
          '<button class="del" data-act="del-advance" data-id="' + a.id + '">حذف</button></div>';
      }).join('') + '</div>';
    } else {
      html += '<p class="empty">مفيش مصاريف مسجلة النهاردة. دوس «＋ مصاريف» فوق.</p>';
    }
    html += '</section>';

    /* ٣) الشغل المسجّل النهاردة — مفتوح، وكل قسم تحت عنوانه */
    html += '<details class="fold" open><summary><span class="ft">الشغل المسجّل النهاردة</span><span class="fv">' + (nLines ? money(todayTotal) : 'فاضي') + '</span></summary><div class="fbody">';
    if (!nLines && !trips.length) html += '<p class="empty">مفيش حاجة متسجلة. دوس على اسم العامل تحت وسجّل شغله.</p>';
    var logRows = [];
    var floorDone = {};
    function floorRow(l, gt) {
      var fromTxt = (l.sources || []).map(function (s0) { return esc(s0.name) + ' ' + fmt(s0.metres) + ' م'; }).join(' + ');
      return { place: gt.place, key: gt.key, title: gt.title, html:
        '<div class="prow on floorrow">' +
        '<span class="who"><span class="nm">' + esc(l.name) + '</span>' +
        '<span class="tag">أرضية · من ' + fromTxt + ' × ' + fmt(l.rate) + '</span></span>' +
        '<span class="amt">' + (l.amount ? fmt(l.amount) + ' ج' : '') + '</span>' +
        '<span class="autoflag">تلقائي</span></div>' };
    }
    tw.forEach(function (rec) {
      var info = tileRecordInfo(rec, rates, ws);
      var gt = groupOf({ defPlace: 'tile' });
      logRows.push({ place: gt.place, key: gt.key, title: gt.title, html:
        '<div class="prow on">' +
        '<button class="who" data-act="edit-tilework" data-id="' + rec.id + '"><span class="nm">' + info.who + '</span>' +
        '<span class="tag">' + esc((ROLE_NAME[rec.role] || '') + (info.sub ? ' · ' + info.sub : '')) + '</span></button>' +
        '<input class="mini" type="number" inputmode="decimal" data-act="tilework-metres" data-id="' + rec.id + '" value="' + num(rec.metres) + '" placeholder="0">' +
        '<span class="amt">' + (info.total ? fmt(info.total) + ' ج' : '') + '</span>' +
        '<button class="del" data-act="del-tilework" data-id="' + rec.id + '">حذف</button></div>' });
      /* فرد الأرضية تحت الصانع اللي بيخدمه */
      wkFloor.forEach(function (l) {
        if (floorDone[l.workerId]) return;
        var srcIds = (l.sources || []).map(function (s0) { return s0.id; });
        var hit = (rec.workers || []).some(function (id) { return srcIds.indexOf(id) !== -1; });
        if (!hit) return;
        floorDone[l.workerId] = 1;
        logRows.push(floorRow(l, gt));
      });
    });
    /* أرضية محضرة من غير سطر للصانع نفسه */
    wkFloor.forEach(function (l) {
      if (floorDone[l.workerId]) return;
      floorDone[l.workerId] = 1;
      logRows.push(floorRow(l, groupOf({ defPlace: 'tile' })));
    });
    ids.forEach(function (wid) {
      var e = d.entries[wid], w = workerById(wid);
      if (!w || !e) return;
      var tag = PLACE[e.place] || '';
      if (e.place === 'interlock') { var cc = crewById(e.crewId || w.crewId); tag = cc ? cc.name : 'انترلوك'; }
      if (e.place === 'truck') tag += truckPayMode(e, w) === 'trip' ? ' · نقلة' : ' · يومية';
      var amount = 0, extra = '';
      if (e.place === 'interlock') {
        if (e.takhlee) { extra = 'تخليع'; amount = Number(e.rate || 0); }
        else if (w.payType === 'daily') {
          amount = (e.rate === undefined || e.rate === null || e.rate === '') ? C.crewWage(DB, w, ws) : Number(e.rate);
        }
        else if (w.payType === 'covered') extra = 'بيتقاضى من المسؤول';
        else if (w.payType === 'owner') extra = 'مسؤول الطقم';
        else extra = 'على شير الطقم';
      }
      else if (e.place === 'truck') { var tpm = truckPayMode(e, w); amount = tpm === 'trip' ? 0 : C.rateFor(w, rates, 'driver', ws); if (tpm === 'trip') extra = 'بالنقلات'; }
      else if (e.place === 'daily') { amount = Number(e.rate || 0) || C.freeDayRateOf(DB, w, ws); if (e.note) tag += ' · ' + e.note; }
      var gw = groupOf({ defPlace: e.place || w.defPlace, payType: w.payType, crewId: e.crewId || w.crewId });
      logRows.push({ place: gw.place, key: gw.key, title: gw.title, html:
        '<div class="prow on">' +
        '<button class="who" data-act="edit-entry" data-id="' + wid + '"><span class="nm">' + esc(w.name) + '</span><span class="tag">' + esc(tag) + '</span></button>' +
        (extra ? '<span class="inherited">' + esc(extra) + '</span>' : '') +
        '<span class="amt">' + (amount ? fmt(amount) + ' ج' : '') + '</span>' +
        '<button class="del" data-act="del-entry" data-id="' + wid + '">حذف</button></div>' });
    });
    /* نقلات النهاردة كسطور */
    trips.forEach(function (tr, ti) {
      var men0 = tr.workerIds || [];
      var drv0 = tr.driverId ? workerById(tr.driverId) : null;
      var tagT = men0.length ? (men0.length === 1 ? 'نزّلها ' + ((workerById(men0[0]) || {}).name || '') : men0.length + ' نزّلوها') : (drv0 ? 'السواق نزّل' : 'من غير سواق');
      logRows.push({ place: 'truck', key: 'trips', title: 'نقلات العربية', html:
        '<div class="prow on">' +
        '<button class="who" data-act="edit-trip" data-id="' + tr.id + '"><span class="nm">' + (Number(tr.count || 1) > 1 ? (Number(tr.count) + ' نقلات') : ('نقلة ' + (ti + 1))) + '</span><span class="tag">' + esc(tagT) + '</span></button>' +
        '<span class="amt">' + ((Number(tr.amount || 0) * Math.max(1, Number(tr.count || 1))) ? fmt(Number(tr.amount || 0) * Math.max(1, Number(tr.count || 1))) + ' ج' : '') + '</span>' +
        '<button class="del" data-act="del-trip" data-id="' + tr.id + '">حذف</button></div>' });
    });
    /* عمال اليوم الواحد */
    DB.oneoffs.filter(function (o) { return o.date === S.date; }).forEach(function (o) {
      logRows.push({ place: 'oneoff', key: 'oneoff', title: 'عمال اليوم الواحد', html:
        '<div class="prow on"><span class="who"><span class="nm">' + esc(o.name) + '</span><span class="tag">يوم واحد</span></span>' +
        '<span class="amt">' + fmt(o.amount) + ' ج</span>' +
        '<button class="del" data-act="del-oneoff" data-id="' + o.id + '">حذف</button></div>' });
    });
    /* يوميات الشهري */
    var mdLog = d.monDays || {};
    Object.keys(mdLog).forEach(function (mwid) {
      var wm0 = workerById(mwid); if (!wm0) return;
      logRows.push({ place: 'monthly', key: 'monthly', title: 'رواتب شهرية', html:
        '<div class="prow on"><button class="who" data-act="edit-entry" data-id="' + mwid + '"><span class="nm">' + esc(wm0.name) + '</span><span class="tag">شهري · يومية</span></button>' +
        '<span class="amt">' + fmt(Number((mdLog[mwid] || {}).amount || 0)) + ' ج</span></div>' });
    });
    /* أمتار الأطقم */
    (DB.settings.crews || []).forEach(function (c0) {
      var cm0 = (d.crewMetres || {})[c0.id] || {};
      var pr0 = (c0.products && c0.products.length) ? c0.products : [{ id: 'p1', name: 'إنترلوك', rate: Number(c0.rate || 0) }];
      var mTot0 = 0, aTot0 = 0;
      pr0.forEach(function (pr) {
        var m0 = Number(cm0[pr.id]) || 0;
        var rt0 = ((rates.crews || {})[c0.id] || {})[pr.id];
        if (rt0 === undefined) rt0 = Number(pr.rate || 0);
        mTot0 += m0; aTot0 += m0 * Number(rt0);
      });
      if (!mTot0) return;
      logRows.push({ place: 'interlock', key: 'crewmetres', title: 'أمتار الأطقم', html:
        '<div class="prow on"><button class="who" data-act="edit-crewmetres" data-crew="' + c0.id + '"><span class="nm">' + esc(c0.name) + '</span><span class="tag">أمتار الطقم</span></button>' +
        '<span class="inherited">' + fmt(mTot0) + ' م</span>' +
        '<span class="amt">' + fmt(aTot0) + ' ج</span></div>' });
    });

    logRows.sort(function (x, y) {
      var px = PLACE_ORDER[x.place] === undefined ? 9 : PLACE_ORDER[x.place];
      var py = PLACE_ORDER[y.place] === undefined ? 9 : PLACE_ORDER[y.place];
      if (px !== py) return px - py;
      return crewOrder(x.key) - crewOrder(y.key);
    });
    var lastLogPlace = null, lastLogKey = null;
    logRows.forEach(function (row) {
      if (row.place !== lastLogPlace) {
        html += '<div class="wgroup">' + esc(placeTitle(row.place)) + '</div>';
        lastLogPlace = row.place; lastLogKey = row.key;
      } else if (row.key !== lastLogKey) {
        html += '<div class="wsub">' + esc(row.title) + '</div>';
        lastLogKey = row.key;
      }
      html += row.html;
    });
    html += '</div></details>';

    html += '<div class="spacer"></div>';
    main.innerHTML = html;
  }

  /* ---------- شغل البلاط في اليوم ---------- */
  /* معلومات سطر شغل بلاط: مين اشتغل، الأمتار لكل واحد، والإجمالي */
  function tileRecordInfo(rec, rates, ws) {
    var ids = (rec.workers || []).filter(function (id) { return !!workerById(id); });
    var m = (rec.metres === null || rec.metres === undefined || rec.metres === '') ? 0 : Number(rec.metres);
    if (!isFinite(m)) m = 0;
    var byIdMap = {};
    ids.forEach(function (id) { byIdMap[id] = workerById(id); });
    /* نفس قاعدة الحساب: اللي المستخدم اختاره بنفسه مش فرد أرضية تلقائي */
    var helpers = rec.manual ? [] : C.tileHelpers(ids, byIdMap);
    var onWageD = ids.filter(function (id) {
      var wg1 = (rec.wages || {})[id];
      return wg1 && Number(wg1.amount) > 0 && wg1.on && wg1.on !== 'metres';
    });
    var sharers = ids.filter(function (id) { return helpers.indexOf(id) === -1 && onWageD.indexOf(id) === -1; });
    var shares = (rec.split === 'full') ? null : C.splitEven(m, sharers.length);
    var each = (rec.split === 'full') ? m : (shares.length ? shares[0] : m);
    var total = 0;
    var parts = ids.map(function (id) {
      var w = workerById(id);
      var isHelper = helpers.indexOf(id) !== -1;
      var mm = isHelper ? m : (onWageD.indexOf(id) !== -1 ? 0 : (shares ? shares[sharers.indexOf(id)] : m));
      var ownStage = (rec.stages && rec.stages[id]) ? rec.stages[id] : null;
      var role = isHelper ? (w.defRole || 'ardiya') : (ownStage || rec.role || w.defRole || 'gali');
      var amt = C.R(mm * C.rateFor(w, rates, role, ws));
      total += amt;
      return { name: w.name, helper: isHelper, metres: mm, amount: amt };
    });
    var names = parts.map(function (p) { return esc(p.name) + (p.helper ? ' (أرضية)' : ''); });
    var sub = '';
    if (ids.length > 1) {
      /* نصيب كل واحد من الأمتار والفلوس — بشكل صريح */
      var metresBit = (rec.split === 'full') ? ('كل واحد ' + fmt(m) + ' م') : (fmt(C.R(each)) + ' م لكل واحد');
      var sameMoney = parts.every(function (p) { return Math.abs(p.amount - parts[0].amount) < 0.005; });
      var moneyBit = sameMoney ? (fmt(parts[0].amount) + ' ج لكل واحد')
        : parts.map(function (p) { return esc(p.name) + ' ' + fmt(p.amount) + ' ج'; }).join(' · ');
      sub = metresBit + ' · ' + moneyBit;
    }
    return { ids: ids, total: C.R(total), who: names.length ? names.join(' + ') : 'مفيش حد', sub: sub };
  }


  /* ---------- تجميع العمال تحت قسمهم — نفس الشكل في كل الشاشات ---------- */
  function placeOf(w) {
    if (!w) return 'tile';
    if (w.payType === 'monthly' || w.defPlace === 'monthly') return 'monthly';
    return w.defPlace || 'tile';
  }
  function placeTitle(pl) { return PLACE[pl] || 'باقي العمال'; }
  function crewOrder(key) {
    var id = String(key || '').replace('crew:', '');
    var arr = DB.settings.crews || [];
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return i;
    return 90;
  }
  /* مجموعة العامل: البلاط كله / كل طقم انترلوك لوحده / العربية / الشهري */
  function groupOf(w) {
    var pl = placeOf(w);
    if (pl === 'interlock') {
      var c = crewById(w.crewId);
      return { key: 'crew:' + (c ? c.id : 'none'), place: pl, title: c ? c.name : 'انترلوك من غير طقم' };
    }
    return { key: 'place:' + pl, place: pl, title: placeTitle(pl) };
  }
  var PLACE_ORDER = { tile: 0, interlock: 1, truck: 2, monthly: 3 };
  function groupWorkers(list) {
    var map = {}, out = [];
    (list || []).forEach(function (w) {
      var g = groupOf(w);
      if (!map[g.key]) { map[g.key] = { key: g.key, place: g.place, title: g.title, workers: [] }; out.push(map[g.key]); }
      map[g.key].workers.push(w);
    });
    out.sort(function (a, b) {
      var pa = PLACE_ORDER[a.place] === undefined ? 9 : PLACE_ORDER[a.place];
      var pb = PLACE_ORDER[b.place] === undefined ? 9 : PLACE_ORDER[b.place];
      if (pa !== pb) return pa - pb;
      return crewOrder(a.key) - crewOrder(b.key);
    });
    return out;
  }
  /* قايمة اختيار مقسّمة بأسماء الأقسام والأطقم */
  function optgroups(list, sel, byRole, prefPlace) {
    var groups;
    if (byRole) {
      groups = [];
      TILE_ROLES.forEach(function (r) {
        var g = list.filter(function (x) { return workerRoleName(x.defRole) === r.name; });
        if (g.length) groups.push({ key: 'role:' + r.id, place: 'tile', title: r.name, workers: g });
      });
      var used = {};
      groups.forEach(function (g) { g.workers.forEach(function (w) { used[w.id] = 1; }); });
      var rest = list.filter(function (w) { return !used[w.id]; });
      if (rest.length) groups = groups.concat(groupWorkers(rest));
    } else groups = groupWorkers(list);
    /* مجموعات القسم الحالي الأول، وبعدها مجموعة العامل المختار — عشان مايدورش عليه تحت */
    var rank = function (g) {
      if (prefPlace && g.place === prefPlace) return 0;
      if (sel && g.workers.some(function (x) { return x.id === sel; })) return 1;
      return 2;
    };
    groups = groups.map(function (g, i) { return { g: g, i: i, r: rank(g) }; })
      .sort(function (a, b) { return (a.r - b.r) || (a.i - b.i); })
      .map(function (x) { return x.g; });
    return groups.map(function (g) {
      return '<optgroup label="' + esc(g.title) + '">' + g.workers.map(function (w) {
        return '<option value="' + w.id + '"' + (w.id === sel ? ' selected' : '') + '>' + esc(w.name) + '</option>';
      }).join('') + '</optgroup>';
    }).join('');
  }
  /* سطور مجموعة تحت عنوان القسم (والطقم للانترلوك) */
  function groupedRows(list, rowFn, opts) {
    opts = opts || {};
    var out = '', lastPlace = null, groups = groupWorkers(list), cnt = {};
    groups.forEach(function (g) { cnt[g.place] = (cnt[g.place] || 0) + g.workers.length; });
    groups.forEach(function (g) {
      if (g.place !== lastPlace) {
        out += '<div class="' + (opts.cls || 'wgroup') + '">' + esc(placeTitle(g.place)) + ' <span class="cnt">' + cnt[g.place] + '</span></div>';
        lastPlace = g.place;
      }
      if (g.place === 'interlock') out += '<div class="wsub">' + esc(g.title) + ' <span class="cnt">' + g.workers.length + '</span></div>';
      g.workers.forEach(function (w) { out += rowFn(w, g); });
    });
    return out;
  }

  /* كل العمال في قايمة الاختيار — بتوع القسم الأول وبعدهم الباقي */
  /* مين في الطقم النهاردة: سطر اليوم بيسبق طقم العامل نفسه */
  function crewMenToday(cid) {
    var dd = DB.days[S.date] || {};
    var ents = dd.entries || {};
    return activeWorkers().filter(function (x) {
      var e = ents[x.id];
      if (e) {
        if (e.place === 'interlock' && e.crewId) return e.crewId === cid;
        var m = (e.more || []).filter(function (z) { return z && z.place === 'interlock'; })[0];
        if (m) return (m.crewId || x.crewId) === cid;
        if (e.place && e.place !== 'interlock') return false;
      }
      if ((x.defPlace || 'tile') !== 'interlock') return false;
      return x.crewId === cid;
    }).sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
  }

  function workersFor(place, keepIds) {
    /* كل العمال بيظهروا في القايمة — بتوع القسم الأول وبعدهم الباقي.
       القسم نفسه بيفضل زي ما هو، والاختيار حر. */
    keepIds = keepIds || [];
    var all = activeWorkers().slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
    var inSec = all.filter(function (w) { return (w.defPlace || 'tile') === place || keepIds.indexOf(w.id) !== -1; });
    var rest = all.filter(function (w) { return inSec.indexOf(w) === -1; });
    return inSec.concat(rest);
  }

  /* إجمالي أمتار الطقم — بيتحدّث لحظي مع أي رقم */
  function crewSumNow(rootEl, cid) {
    if (!rootEl) return 0;
    var rates2 = C.defaultRates(DB, weekOfDate());
    var c2 = crewById(cid) || {};
    var prods2 = (c2.products && c2.products.length) ? c2.products : [{ id: 'p1', rate: Number(c2.rate || 0) }];
    function rateOf(ccid, pid) {
      var rt = ((rates2.crews || {})[ccid] || {})[pid];
      if (rt === undefined || rt === null || rt === '') {
        var pr = prods2.filter(function (x) { return x.id === pid; })[0];
        rt = pr ? Number(pr.rate || 0) : 0;
      }
      return Number(rt) || 0;
    }
    var sum = 0;
    Array.prototype.forEach.call(rootEl.querySelectorAll('[data-act="crew-metres"]'), function (inp) {
      var rt = rateOf(inp.dataset.crew, inp.dataset.prod);
      sum += (Number(inp.value) || 0) * rt;
      var amtEl = inp.parentElement.querySelector('.amt');
      if (amtEl) amtEl.textContent = fmt((Number(inp.value) || 0) * rt) + ' ج';
    });
    var el = rootEl.querySelector('.crewsum b');
    if (el) el.textContent = fmt(C.R(sum)) + ' ج';
    return C.R(sum);
  }

  function openCrewSheet(crewId) {
    var d = dayData(S.date, true);
    var rates = C.defaultRates(DB, weekOfDate());
    var crews = DB.settings.crews || [];
    if (!crews.length) { alert('ضيف الأطقم من الإعدادات.'); return; }
    var cur = crewId || (S.crewId && crewById(S.crewId) ? S.crewId : crews[0].id);
    S.crewId = cur;
    var c = crewById(cur) || crews[0];
    var cm = (d.crewMetres || {})[c.id] || {};
    var prods = (c.products && c.products.length) ? c.products : [{ id: 'p1', name: 'إنترلوك', rate: Number(c.rate || 0) }];
    var html = '<div class="sheet entry"><h2>أمتار الطقم</h2>' +
      '<div class="fl"><span class="lbl">الطقم</span><div class="chips">' +
      crews.map(function (x) { return '<button class="chip' + (x.id === c.id ? ' on' : '') + '" data-act="crew-pick" data-v="' + x.id + '">' + esc(x.name) + '</button>'; }).join('') +
      '</div></div>';
    var tot = 0;
    prods.forEach(function (pr) {
      var m = cm[pr.id];
      var rt = ((rates.crews || {})[c.id] || {})[pr.id];
      if (rt === undefined) rt = Number(pr.rate || 0);
      tot += (Number(m) || 0) * Number(rt);
      html += '<div class="crewrow"><label>' + esc(pr.name) + ' <small>' + fmt(rt) + ' ج/م</small></label>' +
        '<input type="number" inputmode="decimal" data-act="crew-metres" data-crew="' + c.id + '" data-prod="' + pr.id + '" value="' + num(m) + '" placeholder="0">' +
        '<span class="amt">' + fmt((Number(m) || 0) * Number(rt)) + ' ج</span></div>';
    });
    html += '<div class="crewsum">إجمالي الطقم <b>' + fmt(tot) + ' ج</b></div>' +
      '<div class="sheet-actions"><button class="btn" data-act="close">تمام</button></div></div>';
    openModal(html);
  }

  function openTripSheet(tripId) {
    var d = dayData(S.date, true);
    var tr = (d.trips || []).filter(function (x) { return x.id === tripId; })[0];
    if (!tr) return;
    var men = tr.workerIds || [];
    var rates = C.defaultRates(DB, weekOfDate());
    var drvList = activeWorkers().filter(function (x) { return x.defPlace === 'truck' && x.payType !== 'trip'; });
    var html = '<div class="sheet entry"><h2>نقلة العربية</h2>' +
      '<label class="fl">المبلغ (للنقلة الواحدة)<input id="tp-amount" type="number" inputmode="decimal" data-act="trip-amount" data-id="' + tr.id + '" value="' + num(tr.amount) + '" placeholder="' + fmt(rates.truck.trip) + '"></label>' +
      '<label class="fl">عدد النقلات<input id="tp-count" type="number" inputmode="numeric" data-act="tp-count" data-id="' + tr.id + '" value="' + num(tr.count || 1) + '" placeholder="1"></label>' +
      '<div class="s1line">إجمالي السطر: <b>' + fmt(Number(tr.amount || 0) * Math.max(1, Number(tr.count || 1))) + ' ج</b></div>' +
      (drvList.length ? '<div class="fl"><span class="lbl">السواق</span><div class="chips">' +
        drvList.map(function (w) { return '<button class="chip' + (tr.driverId === w.id ? ' on' : '') + '" data-act="tp-driver" data-id="' + tr.id + '" data-w="' + w.id + '">' + esc(w.name) + '</button>'; }).join('') +
        '</div></div>' : '') +
      '<div class="fl"><span class="lbl">مين نزّل النقلة؟</span><div class="chips">' +
      activeWorkers().slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); }).map(function (w) {
        return '<button class="chip' + (men.indexOf(w.id) !== -1 ? ' on' : '') + '" data-act="tp-man" data-id="' + tr.id + '" data-w="' + w.id + '">' + esc(w.name) + '</button>';
      }).join('') + '</div></div>' +
      '<p class="note">فلوس النقلة بتتقسم على اللي نزّلوا. لو مفيش حد متحدد، السواق هو اللي نزّل وبياخدها. السواق نفسه بياخد يوميته.</p>' +
      '<div class="sheet-actions"><button class="btn danger" data-act="del-trip" data-id="' + tr.id + '">حذف</button>' +
      '<button class="btn primary" data-act="trip-done" data-id="' + tr.id + '">تمام</button></div></div>';
    openModal(html);
  }

  function openTileSheet(recId, workerId, roleDef, forceOwner) {
    var d = dayData(S.date, true);
    var rec = recId ? (d.tileWork || []).filter(function (r) { return r.id === recId; })[0] : null;
    var keepTile = (rec && rec.workers) || [];
    if (workerId) { var wk0 = workerById(workerId); if (wk0 && (wk0.defPlace || 'tile') === 'tile') keepTile = keepTile.concat([workerId]); }
    var list = workersFor('tile', keepTile);
    if (!list.length) { alert('ضيف العمال الأول من شاشة العمال.'); return; }
    var curId = recId || null;
    var st = S.tw;
    var useDraft = !!(st && st.recId === curId);
    /* سطر مسجّل: الشاشة بتتبنى زي ما اتسجل — صاحب السطر هو اللي بيفتح مهما كان اللي دوس «تعديل» */
    var recOwner = (rec && (rec.workers || [])[0]) || null;
    var wid = (!forceOwner && recOwner) ? recOwner : (workerId || (useDraft && st.workerId) || recOwner || list[0].id);
    var w = workerById(wid);
    if (!w) { wid = list[0].id; w = workerById(wid); }
    /* «＋ سطر» جديد بنفس المرحلة لنفس العامل = تعديل السطر الموجود، مش تكرار */
    if (!rec && roleDef) {
      var dupR = (d.tileWork || []).filter(function (r0) {
        return r0.role === roleDef && (r0.workers || []).length === 1 && r0.workers[0] === wid;
      })[0];
      if (dupR) { rec = dupR; curId = dupR.id; }
    }
    var role = useDraft ? st.role : ((rec && rec.role) || roleDef || C.payRole(w.defRole) || 'gali');
    if (role === 'mokashta') role = 'gali';
    var metres = useDraft ? st.metres : (rec ? rec.metres : '');
    var partners = (useDraft ? (st.partners || []) : (rec ? (rec.workers || []).slice(1) : [])) || [];
    /* المقشطة: كل واحد على السطر بياخد الأمتار كاملة بمرحلته (جلي/تنعيم) */
    /* «كل واحد ياخد الأمتار كاملة» مالهاش معنى على سطر عامل واحد —
       أول ما يبقى عليه أكتر من واحد بيرجع للتقسيم بالتساوي */
    var split0 = (useDraft ? st.split : (rec && rec.split)) || 'half';
    var split = (!useDraft && rec && (rec.workers || []).length <= 1) ? 'half' : split0;
    partners = partners.filter(function (id) { return id !== wid && workerById(id); });
    var stages0 = useDraft ? (st.stages || {}) : ((rec && rec.stages) || {});
    var wages0 = (useDraft ? (st.wages || {}) : ((rec && rec.wages) || {}));
    var amounts0 = (useDraft ? (st.amounts || {}) : ((rec && rec.amounts) || {}));
    var wageOn0 = (st && st.wageOn) ? st.wageOn : ((wages0[wid] && wages0[wid].on) ? wages0[wid].on : 'metres');
    S.tw = { recId: recId || null, workerId: wid, role: role, metres: metres, partners: partners, split: split, stages: stages0,
             wages: wages0, amounts: amounts0, wageOn: wageOn0,
             splitTouched: useDraft ? !!st.splitTouched : false,
             touched: useDraft ? !!st.touched : false,
             roleTouched: useDraft ? !!st.roleTouched : !!rec };
    var rates = C.defaultRates(DB, weekOfDate());
    var others = list.filter(function (x) { return x.id !== wid; });
    var servesTxt = C.servesOf(w).map(function (sid) { return (workerById(sid) || {}).name; }).filter(Boolean).join(' و ');
    var more = !!(st && st.recId === curId && st.more);
    S.tw.more = more;
    var html = '<div class="sheet entry"><h2>' + (rec ? 'تعديل شغل البلاط' : 'شغل البلاط') + '</h2>' +
      '<div class="fl"><span class="lbl">أمتار مين؟</span><div class="chips">' +
      '<button class="chip on" data-act="metres-worker">عامل — أمتاره لوحده</button>' +
      ((DB.settings.crews || []).length ? '<button class="chip" data-act="metres-crew">طقم — أمتار الطقم كله</button>' : '') +
      '</div></div>' +
      '<label class="fl">العامل<select id="tw-worker">' + optgroups(list, wid, true, 'tile') + '</select></label>' +
      '<div class="fl"><span class="lbl">القسم</span><div class="chips">' +
      ['tile', 'interlock', 'truck', 'daily'].map(function (p) {
        return '<button class="chip' + (p === 'tile' ? ' on' : '') + '" data-act="entry-place" data-v="' + p + '">' + PLACE[p] + '</button>';
      }).join('') + '</div></div>' +
      '<div class="fl"><span class="lbl">الدور (وسعر المتر)</span><div class="chips">' +
      TILE_ROLES.map(function (r) { return '<button class="chip' + (r.id === role ? ' on' : '') + '" data-act="tw-role" data-v="' + r.id + '">' + r.name + ' <small>' + fmt(rates.tile[r.id] || 0) + '</small></button>'; }).join('') +
      '</div></div>' +
      bigNum('tw-metres', 'الأمتار', metres, 'م', 'سعر المتر: ' + fmt(rates.tile[role] || 0) + ' ج' + (servesTxt ? ' · ' + esc(w.name) + ' بياخد أمتار ' + esc(servesTxt) : '')) +
      ((role === 'gali' || role === 'taneem') ? (function () {
        var onNow = S.tw.wageOn || 'metres';
        var amtNow = (S.tw.wages && S.tw.wages[wid] && S.tw.wages[wid].amount) ? S.tw.wages[wid].amount : '';
        return '<div class="fl"><span class="lbl">' + esc(w.name) + ' بيتحاسب إزاي النهاردة؟</span><div class="chips">' +
          [['metres', 'بأمتاره'], ['fixed', 'يومية رقم ثابت'], ['partner', 'يومية تتخصم من اللي معاه'], ['factory', 'يومية على المصنع']].map(function (o) {
            return '<button class="chip' + (o[0] === onNow ? ' on' : '') + '" data-act="tw-wageon" data-v="' + o[0] + '">' + o[1] + '</button>';
          }).join('') + '</div></div>' +
          (onNow !== 'metres' ? bigNum('tw-wage', 'اليومية', amtNow, 'ج', 'اليومية دي بدل الأمتار. «تتخصم من اللي معاه» بتنزّل من فلوس اللي شغالين معاه على نفس السطر.') : '');
      })() : '') +
      bigNum('tw-money', 'المبلغ النهائي (لو عايز تغيّره بإيدك)', ((S.tw.amounts || {})[wid] !== undefined ? (S.tw.amounts || {})[wid] : ''), 'ج', 'سيبها فاضية وخلّيها على الحساب التلقائي. أي رقم تكتبه هنا هو اللي بيتحسب.') +
      '<button class="btn primary big-save" data-act="save-tilework">حفظ</button>' +
      '<div class="fl"><span class="lbl">مين معاه على نفس الأمتار؟ (تقدر تختار أكتر من واحد)</span>' + pickSearchHtml() + '<div class="chips">' +
      others.map(function (x) {
        return '<button class="chip' + (partners.indexOf(x.id) !== -1 ? ' on' : '') + '" data-act="tw-partner" data-v="' + x.id + '">' + esc(x.name) + '</button>';
      }).join('') + '</div></div>' +
            (partners.length ? '<div class="fl"><span class="lbl">حساب اللي معاه</span>' +
        partners.map(function (pid) {
          var pw = workerById(pid); if (!pw) return '';
          var wg0 = (S.tw.wages || {})[pid] || null;
          var on0 = (wg0 && wg0.on) ? wg0.on : 'metres';
          var amt0 = (wg0 && wg0.amount !== undefined && wg0.amount !== '') ? wg0.amount : '';
          return '<div class="pwrow"><div class="pwname">' + esc(pw.name) + '</div>' +
            '<div class="chips">' +
            [['metres', 'بأمتاره'], ['fixed', 'يومية رقم ثابت'], ['partner', 'يومية تتخصم من اللي معاه'], ['factory', 'يومية على المصنع']].map(function (o) {
              return '<button class="chip' + (o[0] === on0 ? ' on' : '') + '" data-act="tw-pwageon" data-w="' + pid + '" data-v="' + o[0] + '">' + o[1] + '</button>';
            }).join('') + '</div>' +
            (on0 !== 'metres' ? bigNum('tw-pwage-' + pid, 'يوميته', amt0, 'ج', 'اليومية دي بدل أمتاره.') : '') +
            '</div>';
        }).join('') + '</div>' : '') +
'<button class="morebtn" data-act="tw-more">' + (more ? 'إخفاء التفاصيل ▲' : 'تفاصيل إضافية ▾') + '</button>' +
      '<div class="edetails' + (more ? '' : ' hidden') + '">' +
      '<p class="note">أي فرد أرضية بيخدم الصانع اللي في السطر بيتحسب معاه بأمتار السطر، وبيتضاف لوحده.</p>' +
      (partners.length ? '<div class="fl"><span class="lbl">مرحلة كل واحد (جلي/تنعيم)</span><div class="chips">' +
        [wid].concat(partners).map(function (pid) {
          var pw = workerById(pid); if (!pw) return '';
          var cur2 = (S.tw.stages && S.tw.stages[pid]) || role;
          return '<span class="stgwrp"><span class="stgname">' + esc(pw.name) + '</span>' +
            '<button class="chip' + (cur2 === 'gali' ? ' on' : '') + '" data-act="tw-stage" data-w="' + pid + '" data-v="gali">جلي</button>' +
            '<button class="chip' + (cur2 === 'taneem' ? ' on' : '') + '" data-act="tw-stage" data-w="' + pid + '" data-v="taneem">تنعيم</button></span>';
        }).join('') + '</div></div>' : '') +
      (partners.length ? '<div class="fl"><span class="lbl">الأمتار بينهم إزاي؟</span><div class="chips">' +
        '<button class="chip' + (split !== 'full' ? ' on' : '') + '" data-act="tw-split" data-v="half">تتقسم بالتساوي</button>' +
        '<button class="chip' + (split === 'full' ? ' on' : '') + '" data-act="tw-split" data-v="full">كل واحد ياخد الأمتار كاملة</button>' +
        '</div></div>' : '') +
      '</div>' +
      '<div class="sheet-actions">' +
      (rec ? '<button class="btn danger" data-act="del-tilework" data-id="' + rec.id + '">حذف</button>' : '') +
      '<button class="btn" data-act="close">إلغاء</button></div></div>';
    openModal(html);
    setTimeout(function () { var el = document.getElementById('tw-metres'); if (el && !el.value) el.focus(); }, 80);
  }

  /* دوسة تانية على أي زرار متعلم بتشيله — بترجع للقيمة الافتراضية */
  function tog(cur, v, dflt) {
    if (cur === v) return (dflt === undefined ? '' : dflt);
    return v;
  }

  function readTileForm() {
    var st = S.tw || {};
    var sel = document.getElementById('tw-worker');
    var mEl = document.getElementById('tw-metres');
    if (sel) st.workerId = sel.value;
    if (mEl) st.metres = mEl.value;
    /* يوميات اللي معاه */
    (st.partners || []).forEach(function (pid) {
      var el = document.getElementById('tw-pwage-' + pid);
      if (!el) return;
      st.wages = st.wages || {};
      var cur = st.wages[pid] || {};
      cur.amount = el.value;
      if (!cur.on) cur.on = 'metres';
      st.wages[pid] = cur;
    });
    S.tw = st;
    return st;
  }

  function saveTileWork() {
    var st = readTileForm(); if (!st) return;
    var d = dayData(S.date, true);
    var workers = [st.workerId].concat((st.partners || []));
    workers = workers.filter(function (id, i) { return workerById(id) && workers.indexOf(id) === i; });
    if (!workers.length) { alert('اختار العامل'); return; }
    /* فرد الأرضية اللي بيخدم أي صانع في السطر بيتضاف لوحده — إلا لو المستخدم شاله بنفسه */
    if (!st.touched) {
      var makers = workers.filter(function (id) { var x = workerById(id); return x && (x.defRole || '') !== 'ardiya'; });
      activeWorkers().forEach(function (x) {
        if (workers.indexOf(x.id) !== -1) return;
        var sv = C.servesOf(x);
        if (sv.some(function (sid) { return makers.indexOf(sid) !== -1; })) workers.push(x.id);
      });
    }
    /* اليومية والتعديل اليدوي للمبلغ */
    var wgEl = document.getElementById('tw-wage');
    var mnEl = document.getElementById('tw-money');
    var wages = {};
    var wOn = st.wageOn || 'metres';
    if ((st.role === 'gali' || st.role === 'taneem') && wOn !== 'metres' && wgEl && Number(wgEl.value) > 0) {
      wages[st.workerId] = { amount: Number(wgEl.value), on: wOn };
    }
    /* يوميات اللي معاه: بأمتاره / رقم ثابت / تتخصم من اللي معاه / على المصنع */
    (st.partners || []).forEach(function (pid) {
      var rec0 = (st.wages || {})[pid] || null;
      var on0 = (rec0 && rec0.on) || 'metres';
      if (on0 === 'metres') return;
      var el0 = document.getElementById('tw-pwage-' + pid);
      var amt0 = el0 ? Number(el0.value) : Number(rec0 && rec0.amount);
      if (!isFinite(amt0) || amt0 <= 0) return;
      wages[pid] = { amount: amt0, on: on0 };
    });
    var amounts = {};
    if (mnEl && String(mnEl.value).trim() !== '' && isFinite(Number(mnEl.value))) {
      amounts[st.workerId] = Number(mnEl.value);
    }
    var splitSave = st.split;
    if (workers.length > 1 && splitSave === 'full' && !st.splitTouched) splitSave = 'half';
    if (st.recId) {
      var rec = (d.tileWork || []).filter(function (r) { return r.id === st.recId; })[0];
      if (rec) {
        rec.role = st.role; rec.metres = st.metres; rec.workers = workers; rec.split = splitSave; rec.stages = st.stages || {};
        rec.manual = !!st.touched;
        if (Object.keys(wages).length) rec.wages = wages; else delete rec.wages;
        if (Object.keys(amounts).length) rec.amounts = amounts; else delete rec.amounts;
      }
    } else {
      var recNew = { id: uid('tw'), role: st.role, metres: st.metres, workers: workers, split: splitSave, stages: st.stages || {}, manual: !!st.touched };
      if (Object.keys(wages).length) recNew.wages = wages;
      if (Object.keys(amounts).length) recNew.amounts = amounts;
      d.tileWork.push(recNew);
    }
    /* أي حد على السطر بيتعلّم حاضر تلقائي — اللي «معاه» كمان */
    d.attendance = d.attendance || {};
    workers.forEach(function (id2) { d.attendance[id2] = 'present'; });
    save(); S.tw = null; closeModal(); render();
  }

  /* ---------- تسجيل عامل في اليوم ---------- */
  /* القسم الافتراضي لسطر جديد: آخر قسم اتسجل فيه شغل، وإلا أكتر قسم فيه عمال */
  function defaultPlace() {
    var best = null, bestDate = '';
    Object.keys(DB.days || {}).forEach(function (dt) {
      var dd = DB.days[dt];
      if (!dd) return;
      Object.keys(dd.entries || {}).forEach(function (wid) {
        var e = dd.entries[wid];
        if (e && e.place && dt >= bestDate) { bestDate = dt; best = e.place; }
      });
      if ((dd.tileWork || []).length && dt >= bestDate) { bestDate = dt; best = 'tile'; }
    });
    if (best) return best;
    var cnt = { tile: 0, interlock: 0, truck: 0 };
    activeWorkers().forEach(function (w) { var k = w.defPlace || 'tile'; if (cnt[k] === undefined) return; cnt[k] = (cnt[k] || 0) + 1; });
    var bp = 'interlock', bn = -1;
    Object.keys(cnt).forEach(function (k) { if (cnt[k] > bn) { bn = cnt[k]; bp = k; } });
    return bp;
  }

  /* قيم الخطوة الأولى بتتحفظ قبل أي إعادة رسم */
  function readEntryNum() {
    if (!S.entry) return;
    var dw = document.getElementById('e-daywage');
    var tr = document.getElementById('e-trate');
    var sel = document.getElementById('e-worker');
    if (dw) S.entry.dayWage = dw.value;
    if (tr) S.entry.rate = tr.value;
    if (sel) S.entry.workerId = sel.value;
  }

  function openEntry(workerId, addMore, placeHint) {
    var d = dayData(S.date, true);
    var existing = (workerId && !addMore) ? d.entries[workerId] : null;
    var wid0 = workerId || null;
    var w0 = wid0 ? workerById(wid0) : null;
    var st0 = (S.entry && S.entry.workerId === wid0) ? S.entry : null;
    var more = !!(st0 && st0.more);
    var firstW = activeWorkers().slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); })[0];
    var place0 = st0 ? st0.place : (existing ? existing.place
      : (placeHint || (w0 ? (w0.defPlace || 'tile') : defaultPlace())));
    var keep0 = [];
    if (wid0 && w0 && ((w0.defPlace || 'tile') === place0 || (existing && existing.place === place0))) keep0 = [wid0];
    var list = workersFor(place0, keep0);
    if (!list.length) { alert('ضيف العمال الأول من شاشة العمال.'); return; }
    var wid = wid0 || list[0].id;
    var w = workerById(wid);
    var st = (S.entry && S.entry.workerId === wid) ? S.entry : null;
    var place = st ? st.place : (existing ? existing.place : (w.defPlace || 'tile'));
    var role = st ? st.role : ((existing && existing.role) || w.defRole || 'gali');
    /* '' معناها «بدون طقم» باختيار المستخدم — مش معناها اختار الطقم الافتراضي */
    var noCrew = !!(st && st.crewId === '');
    var crewId = noCrew ? '' : ((st && st.crewId) || (existing && existing.crewId) || w.crewId
      || lastCrewOf(wid) || ((DB.settings.crews[0] || {}).id));
    if (place === 'tile') { S.tw = null; openTileSheet(null, wid); return; }
    var rates = C.defaultRates(DB, weekOfDate());
    var takhlee = !!((S.entry && S.entry.takhlee) || (existing && existing.takhlee));
    var tRate = (S.entry && S.entry.rate !== undefined && S.entry.rate !== '') ? S.entry.rate
      : ((existing && existing.takhlee && existing.rate !== undefined && existing.rate !== '') ? existing.rate : (DB.settings.takhleeRate || 300));
    var payMode = (st && (st.pay === 'trip' || st.pay === 'daily')) ? st.pay : truckPayMode(existing, w);
    /* يومية اليوم: اللي اتسجلت مع اليوم، وإلا اليومية الأساسية للعامل */
    var dayWage = (st && st.dayWage !== undefined && st.dayWage !== '') ? st.dayWage
      : ((existing && existing.rate !== undefined && existing.rate !== '' && !existing.takhlee) ? existing.rate : C.crewWage(DB, w, weekOfDate()));
    if (place === 'daily' && (!dayWage || Number(dayWage) <= 0)) dayWage = C.freeDayRateOf(DB, w, weekOfDate());
    S.entry = { workerId: wid, place: place, role: role, crewId: crewId, takhlee: takhlee, rate: tRate, pay: payMode, dayWage: dayWage,
                addMore: !!((st && st.addMore) || addMore) };
    S.entry.more = more;
    /* تحميل يومية الإنترلوك: طقم معيّن ولا المصنع — بيتسجل للأسبوع كله */
    var chargeCur = 'factory', chargeDefault = 'factory';
    if (place === 'interlock') {
      var covNow = (DB.chargeWeek[weekOfDate()] || {})[wid];
      chargeDefault = (covNow !== undefined && covNow !== null && covNow !== '') ? covNow
        : (w.chargeTo || crewId || w.crewId || 'factory');
      if (!chargeDefault) chargeDefault = 'factory';
      var dayCharge = (st && st.charge !== undefined && st.charge !== null) ? st.charge
        : ((existing && existing.charge) ? existing.charge : '');
      chargeCur = (dayCharge !== undefined && dayCharge !== null && dayCharge !== '') ? dayCharge : chargeDefault;
      S.entry.charge = (chargeCur === chargeDefault) ? '' : chargeCur;
    }

    var html = '<div class="sheet entry"><h2>' + (existing ? 'تعديل يومية العامل' : 'يومية عامل') + '</h2>' +
      (place ? '' : '<p class="note">اختار القسم الأول — بلاط / إنترلوك / عربية / يومية.</p>') +
      '<label class="fl">العامل<select id="e-worker">' + optgroups(list, wid, true, place) + '</select></label>';

    /* القسم ظاهر فوق: بيفضل زي ما هو، ويغيّره بلمسة */
    html += '<div class="fl"><span class="lbl">القسم</span><div class="chips">' +
      ['tile', 'interlock', 'truck'].map(function (p) {
        return '<button class="chip' + (p === place ? ' on' : '') + '" data-act="entry-place" data-v="' + p + '">' + PLACE[p] + '</button>';
      }).join('') + '</div></div>' +
      '<p class="note">القايمة فيها كل العمال (' + list.length + ') — بتوع ' + esc(PLACE[place] || 'القسم') + ' الأول.</p>';

    /* الخطوة ١: الرقم اللي بيتكتب كل يوم — وبس */
    if (place === 'interlock') {
      if (takhlee) {
        html += bigNum('e-trate', 'يومية التخليع النهاردة', tRate, 'ج', 'التخليع بيتخصم من إجمالي الطقم زي اليوميات، ومفيش أمتار النهاردة.');
      } else if (w.payType === 'daily') {
        html += bigNum('e-daywage', 'يومية النهاردة', dayWage, 'ج', 'اليومية الأساسية ' + fmt(C.crewWage(DB, w, weekOfDate())) + ' ج. اللي تكتبه هنا بيتحسب لليوم ده بس.');
      } else if (w.payType === 'covered') {
        html += '<p class="s1line">' + esc(w.name) + ' بيتقاضى من مسؤول الطقم — مفيش رقم تكتبه هنا.</p>';
      } else if (w.payType === 'owner') {
        html += '<p class="s1line">' + esc(w.name) + ' مسؤول الطقم — بياخد الباقي يوم الحساب.</p>';
      } else {
        html += '<p class="s1line">' + esc(w.name) + ' على شير الطقم — الباقي بيتقسم يوم الحساب، مفيش رقم تكتبه.</p>';
      }
      /* أمتار الطقم النهاردة — بتتسجل من هنا كمان، وبتتوزع على الطقم زي شاشة الأمتار */
      var cmE = (dayData(S.date) || {}).crewMetres || {};
      var crE = crewById(crewId) || (DB.settings.crews || [])[0];
      if (crE) {
        var cmCur = cmE[crE.id] || {};
        var prodsE = (crE.products && crE.products.length) ? crE.products : [{ id: 'p1', name: 'إنترلوك', rate: Number(crE.rate || 0) }];
        html += '<div class="fl"><span class="lbl">أمتار ' + esc(crE.name) + ' النهاردة</span></div>';
        prodsE.forEach(function (pr) {
          var rtE = ((rates.crews || {})[crE.id] || {})[pr.id];
          if (rtE === undefined) rtE = Number(pr.rate || 0);
          html += '<div class="crewrow"><label>' + esc(pr.name) + ' <small>' + fmt(rtE) + ' ج/م</small></label>' +
            '<input type="number" inputmode="decimal" data-act="crew-metres" data-crew="' + crE.id + '" data-prod="' + pr.id + '" value="' + num(cmCur[pr.id]) + '" placeholder="0">' +
            '<span class="amt">' + fmt((Number(cmCur[pr.id]) || 0) * Number(rtE)) + ' ج</span></div>';
        });
      }
    } else if (place === 'monthly' || w.payType === 'monthly') {
      var mdNow = ((dayData(S.date) || {}).monDays || {})[w.id];
      html += bigNum('e-monday', 'يومية النهاردة', mdNow ? mdNow.amount : '', 'ج', 'الشهري بياخد راتبه من الحساب، والرقم ده يومية زيادة لو اشتغل يوم.');
    } else if (place === 'daily') {
      html += bigNum('e-daywage', 'يومية حر النهاردة', dayWage, 'ج', 'مبلغ اليومية بس — من غير أمتار ومن غير تقسيمة طقم. الافتراضي ' + fmt(C.freeDayRateOf(DB, w, weekOfDate())) + ' ج، وتقدر تكتب أي مبلغ.');
    } else if (place === 'truck') {
      if (payMode === 'trip') html += '<p class="s1line">' + esc(w.name) + ' بالنقلة — بيتحسب من «＋ نقلة» فوق.</p>';
      else html += '<p class="s1line">' + esc(w.name) + ' سواق — يوميته النهاردة <b>' + fmt(C.rateFor(w, rates, 'driver', weekOfDate())) + ' ج</b>.<br>السعر ده من الإعدادات › الأسعار.</p>';
    }

    html += '<button class="btn primary big-save" data-act="save-entry">حفظ</button>' +
      '<button class="morebtn" data-act="entry-more">' + (more ? 'إخفاء التفاصيل ▲' : 'تفاصيل: الطقم والتحميل والحالة ▾') + '</button>' +
      '<div class="edetails' + (more ? '' : ' hidden') + '">';

    if (place === 'interlock') {
      html += '<div class="fl"><span class="lbl">الطقم</span><div class="chips">' +
        (DB.settings.crews || []).map(function (c) {
          return '<button class="chip' + (c.id === crewId ? ' on' : '') + '" data-act="entry-crew" data-v="' + c.id + '">' + esc(c.name) + '</button>';
        }).join('') + '</div></div>' +
        '<div class="fl"><span class="lbl">اليوم ده كان إيه؟</span><div class="chips">' +
        '<button class="chip' + (takhlee ? '' : ' on') + '" data-act="entry-takhlee" data-v="0">شغل عادي</button>' +
        '<button class="chip' + (takhlee ? ' on' : '') + '" data-act="entry-takhlee" data-v="1">تخليع</button>' +
        '</div></div>' +
        ((w.payType === 'daily' || takhlee)
          ? '<div class="fl"><span class="lbl">يوميته بتتحمّل على (اليوم ده)</span><div class="chips">' +
            (DB.settings.crews || []).map(function (c) {
              return '<button class="chip' + (chargeCur === c.id ? ' on' : '') + '" data-act="entry-charge" data-v="' + c.id + '">' + esc(c.name) + '</button>';
            }).join('') +
            '<button class="chip' + (chargeCur === 'factory' ? ' on' : '') + '" data-act="entry-charge" data-v="factory">على المصنع</button>' +
            '</div></div>' +
            '<p class="note">اليومية بتتخصم من إجمالي الطقم اللي تختاره، والباقي بيروح لمسؤول الطقم. التغيير هنا لليوم ده بس — الافتراضي ' +
            esc((crewById(chargeDefault) || {}).name || 'على المصنع') + '.</p>'
          : '');
    } else if (place === 'truck') {
      html += '<div class="fl"><span class="lbl">الحساب</span><div class="chips">' +
        '<button class="chip' + (payMode !== 'trip' ? ' on' : '') + '" data-act="entry-truck" data-v="daily">سواق — يومية ' + fmt(rates.truck.driver) + ' ج</button>' +
        '<button class="chip' + (payMode === 'trip' ? ' on' : '') + '" data-act="entry-truck" data-v="trip">عامل — بالنقلة</button>' +
        '</div></div><p class="note">العامل بالنقلة مش محتاج تسجيل هنا، بيتحسب من «نقلات العربية» تحت. الاختيار ده لليوم ده بس، ونوع العامل في «العمال» ما بيتغيرش.</p>';
    }

    html += '</div>' +
      '<div class="sheet-actions">' +
      (existing ? '<button class="btn danger" data-act="del-entry" data-id="' + wid + '">حذف</button>' : '') +
      '<button class="btn" data-act="close">إلغاء</button></div></div>';
    openModal(html);
    setTimeout(function () { var el = document.getElementById('e-daywage') || document.getElementById('e-trate'); if (el && !el.value) el.focus(); }, 80);
  }

  function saveEntry() {
    var st = S.entry; if (!st) return;
    if (!st.place) { alert('اختار القسم الأول (بلاط / إنترلوك / عربية / يومية).'); return; }
    var d = dayData(S.date, true);
    var sel = document.getElementById('e-worker');
    var wid = sel ? sel.value : st.workerId;
    var w = workerById(wid);
    if (!w) return;
    if (st.place === 'monthly' || w.payType === 'monthly') {
      var mdEl = document.getElementById('e-monday');
      var mdV = mdEl ? String(mdEl.value).trim() : '';
      d.monDays = d.monDays || {};
      if (mdV === '' || Number(mdV) <= 0) delete d.monDays[wid];
      else d.monDays[wid] = { amount: Number(mdV) };
      save(); S.entry = null; closeModal(); render(); return;
    }
    /* سطر زيادة لنفس العامل في نفس اليوم — بيتضاف جنب سطوره، مش بدلهم */
    if (st.addMore) {
      var ln = { place: st.place };
      if (st.place === 'truck') ln.pay = (st.pay === 'trip') ? 'trip' : 'daily';
      if (st.place === 'daily') {
        var fd3 = document.getElementById('e-daywage');
        var fv3 = fd3 ? Number(fd3.value || 0) : Number(st.dayWage || 0);
        ln.rate = isFinite(fv3) && fv3 > 0 ? fv3 : C.freeDayRateOf(DB, w, weekOfDate());
      }
      if (st.place === 'interlock') {
        ln.crewId = (st.crewId === '') ? null : (st.crewId || w.crewId || null);
        if (st.takhlee) {
          var tr3 = document.getElementById('e-trate');
          ln.takhlee = true;
          ln.rate = tr3 ? Number(tr3.value || 0) : Number(st.rate || 0);
        } else if (w.payType === 'daily') {
          var dw3 = document.getElementById('e-daywage');
          var dv3 = dw3 ? Number(dw3.value || 0) : Number(st.dayWage || 0);
          ln.rate = isFinite(dv3) && dv3 > 0 ? dv3 : C.crewWage(DB, w, weekOfDate());
        }
      }
      /* سطر زيادة = سطر جديد تحت اسمه، مش دمج مع اللي فوقه */
      var dd4 = dayData(S.date, true);
      dd4.attendance = dd4.attendance || {};
      dd4.attendance[wid] = 'present';
      dd4.entries = dd4.entries || {};
      var ee4 = dd4.entries[wid];
      if (!ee4 || !ee4.place) dd4.entries[wid] = ln;
      else { ee4.more = ee4.more || []; ee4.more.push(ln); }
      save(); S.entry = null; closeModal(); render(); return;
    }
    d.entries[wid] = { place: st.place };
    if (st.place === 'truck') d.entries[wid].pay = (st.pay === 'trip') ? 'trip' : 'daily';
    if (st.place === 'daily') {
      var fdEl = document.getElementById('e-daywage');
      var fdVal = fdEl ? Number(fdEl.value || 0) : Number(st.dayWage || 0);
      d.entries[wid].rate = isFinite(fdVal) && fdVal > 0 ? fdVal : C.freeDayRateOf(DB, w, weekOfDate());
    }
    if (st.place === 'interlock') {
      d.entries[wid].crewId = (st.crewId === '') ? null : (st.crewId || w.crewId || null);
      if (st.charge !== undefined && st.charge !== null && st.charge !== '') d.entries[wid].charge = st.charge;
      else delete d.entries[wid].charge;
      if (!st.takhlee && w.payType === 'daily') {
        var dwEl = document.getElementById('e-daywage');
        var dwVal = dwEl ? Number(dwEl.value || 0) : Number(st.dayWage || 0);
        d.entries[wid].rate = isFinite(dwVal) && dwVal > 0 ? dwVal : C.crewWage(DB, w, weekOfDate());
      }
      if (st.takhlee) {
        var tr = document.getElementById('e-trate');
        d.entries[wid].takhlee = true;
        d.entries[wid].rate = tr ? Number(tr.value || 0) : Number(st.rate || 0);
      }
    }
    save(); S.entry = null; closeModal(); render();
  }

  /* نسخ شغل اليوم اللي قبله */
  // Report-only balances; computeWeek and all saved entries stay unchanged.
  function reportTotals(week) {
    var t = week.totals;
    t.workerGross = week.list.reduce(function (sum, r) { return C.R(sum + r.gross); }, 0);
    t.workerNet = t.net;
    t.workerPayable = week.list.reduce(function (sum, r) { return C.R(sum + Math.max(0, r.net)); }, 0);
    t.monDays = C.R((week.totals && week.totals.monDays) || 0);
    t.wagesGross = C.R(t.workerGross + t.oneoffs + t.monDays);
    t.wagesPayable = C.R(t.workerPayable + t.oneoffs + t.monDays);
    t.weekGross = C.R(t.wagesGross + t.factoryItems);
    t.weekNet = C.R(t.weekGross - t.advances - (t.loanDeduct || 0) - t.carriedIn);
  }

  var payrollReportStyle = document.createElement('style');
  payrollReportStyle.textContent = [
    '.totals .tbox:nth-child(3){grid-column:1/-1}',
    '.grand .gline{gap:12px}',
    '.grand .gline b{white-space:nowrap}',
    '.tbl tr.total td{font-weight:800;background:#f7f2fc}',
    '.psum.psum-audit{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px 10px;break-inside:avoid}',
    '.psum-audit b{white-space:nowrap}',
    '.psum-audit .pnet{background:#f7f2fc}'
  ].join('');
  document.head.appendChild(payrollReportStyle);

  /* ---------- شاشة الحساب ---------- */
  /* يحوّل كروت الشاشة لسطور مطوية: العنوان + الرقم، والتفاصيل تفتح بالدوس */
  /* تفكيك كروت الصفحة لأجزاء: عنوان + رقم في الهينت + جسم + اللي بعد الكارت */
  function splitCards(html) {
    var parts = html.split('<section class="card');
    var head = parts.shift();
    var chunks = parts.map(function (p) {
      var i = p.indexOf('</section>');
      var body = p.slice(0, i);
      var rest = p.slice(i + '</section>'.length);
      var tm = body.match(/<h2>([\s\S]*?)<\/h2>/);
      var hm = body.match(/<span class="hint">([\s\S]*?)<\/span>/);
      var title = tm ? tm[1] : 'تفاصيل الحساب';
      var hint = hm ? hm[1] : '';
      body = body.replace(/^[^>]*><header class="cardhead">[\s\S]*?<\/header>/, '');
      return { title: title, hint: hint, body: body, rest: rest };
    });
    return { head: head, chunks: chunks };
  }

  /* ترتيب أحمد ٣٠ ديسمبر: طيّة واحدة «تفاصيل الأسبوع» مقفولة جواها سطور مضغوطة،
     وبعدها حصيلة الأسبوع والرواتب الشهرية مقفولين. مفيش ١٤ كارت مفتوح تحت بعض. */
  function weekFolds(html) {
    var sp = splitCards(html);
    var order = ['سلف', 'شغل الجمعة', 'مصنع البلاط', 'مصنع الانترلوك', 'مصاريف على المصنع',
                 'العربية', 'بنود إضافية', 'بنود المصنع', 'عمال اليوم الواحد', 'يوميات الشهري'];
    var detail = [], summary = [], salaries = [];
    sp.chunks.forEach(function (c) {
      if (c.title === 'حصيلة الأسبوع') summary.push(c);
      else if (c.title === 'الرواتب الشهرية') salaries.push(c);
      else detail.push(c);
    });
    detail.sort(function (a, b) {
      var ia = order.indexOf(a.title), ib = order.indexOf(b.title);
      if (ia === -1) ia = 99; if (ib === -1) ib = 99;
      return ia - ib;
    });
    function shell(cls, title, hint, body, open) {
      return '<details class="' + cls + '"' + (open ? ' open' : '') + '><summary><span class="ft">' + title + '</span>' +
        (hint ? '<span class="fv">' + hint + '</span>' : '') + '<span class="fchev">‹</span></summary>' +
        '<div class="fbody">' + body + '</div></details>';
    }
    var rows = detail.map(function (c) {
      return shell('subfold', c.title, c.hint, c.body, false) + c.rest;
    }).join('');
    return sp.head +
      shell('fold', 'تفاصيل الأسبوع', detail.length + ' أقسام', rows, false) +
      summary.map(function (c) { return shell('fold', c.title, c.hint, c.body, false) + c.rest; }).join('') +
      salaries.map(function (c) { return shell('fold', c.title, c.hint, c.body, false) + c.rest; }).join('');
  }

  function foldCards(html, openTitles, order) {
    var sp = splitCards(html);
    var head = sp.head, chunks = sp.chunks;
    if (order && order.length) {
      chunks.sort(function (a, b) {
        var ia = order.indexOf(a.title), ib = order.indexOf(b.title);
        if (ia === -1) ia = 99; if (ib === -1) ib = 99;
        return ia - ib;
      });
    }
    var out = head;
    chunks.forEach(function (c) {
      var open = (openTitles || []).indexOf(c.title) !== -1;
      out += '<details class="fold"' + (open ? ' open' : '') + '><summary><span class="ft">' + c.title + '</span>' +
        (c.hint ? '<span class="fv">' + c.hint + '</span>' : '') + '<span class="fchev">‹</span></summary>' +
        '<div class="fbody">' + c.body + '</div></details>' + c.rest;
    });
    return out;
  }

  /* ---------- الحضور: علامة تسجيل بس — مش بتأثر على أي حساب ---------- */
  function attFor(w) {
    var map = {};
    (w.days || []).forEach(function (dt) {
      var dd = DB.days[dt];
      var at = dd && dd.attendance;
      if (!at) return;
      Object.keys(at).forEach(function (wid) {
        var v = at[wid];
        if (v !== 'present' && v !== 'absent') return;
        if (!map[wid]) map[wid] = { p: 0, a: 0 };
        if (v === 'present') map[wid].p++; else map[wid].a++;
      });
    });
    return map;
  }
  function attPlain(a) {
    if (!a || (!a.p && !a.a)) return '';
    return fmt(a.p) + (a.a ? ' \u00b7 \u063a\u0627\u0628 ' + fmt(a.a) : '');
  }
  function attCell(a) { var t = attPlain(a); return t || '\u2014'; }
  /* اللي حضورهم متسجل ومفيش لهم أي شغل في الأسبوع (وبالتالي مش في الجدول) */
  function attNoWork(w, att, rows) {
    var inTable = {};
    (rows || []).forEach(function (r) { inTable[r.id] = true; });
    var names = [];
    Object.keys(att).forEach(function (wid) {
      if (inTable[wid] || !att[wid].p) return;
      var wk = workerById(wid);
      if (!wk || wk.active === false) return;
      if (C.isMonthly(wk)) return;
      names.push(wk.name);
    });
    return names;
  }

  function renderSettle() {
    var ws = C.weekStartOf(S.date);
    freezePastWeek(ws);
    var w = C.computeWeek(DB, ws);
    reportTotals(w);
    /* الأطقم والسلف: مداخل من الحساب — كل الأرقام من نفس حساب الأسبوع */
    var crewIdsS = Object.keys(w.crews).filter(function (cid) {
      var cc = w.crews[cid];
      return cc.metres || cc.members.length || cc.dailyLines.length || cc.outsideLines.length;
    });
    var led = C.loanLedger(DB);
    /* سطر واحد بس جوه «تفاصيل الأسبوع»: سلف العمال. كشف الأطقم شاله خلاص (طلبه ٣٠ ديسمبر) */
    var quickCard = '';
    if (led.rows.length) {
      quickCard = '<section class="card menuband"><header class="cardhead"><h2>سلف</h2>' +
        '<span class="hint">' + money(led.remaining) + '</span></header>' +
        '<button class="mrow" data-act="loans"><span class="nm">سلف العمال</span>' +
        '<span class="mg">' + fmt(led.workers) + ' عامل</span>' +
        '<span class="ml">متبقي ' + money(led.remaining) + '</span></button></section>';
    }

    var topHtml = weekNav('حساب أسبوع <b>' + esc(C.weekLabel(ws)) + '</b>');

    var paidSum = w.totals.paid || 0;
    var leftSum = C.R(w.totals.wagesPayable - paidSum);
    var pct = w.totals.wagesPayable > 0 ? Math.max(0, Math.min(100, Math.round(paidSum / w.totals.wagesPayable * 100))) : 0;
    topHtml += '<section class="hero payhero">' +
      '<div class="hlbl">مستحق العمال الأسبوع ده</div>' +
      '<div class="hnum">' + money(w.totals.wagesPayable) + '</div>' +
      '<div class="hrow"><span>اتدفع <b>' + money(paidSum) + '</b></span><span>الباقي <b>' + money(leftSum) + '</b></span></div>' +
      '<div class="pbar"><i style="width:' + pct + '%"></i></div></section>';

    /* كارتات صغيرة: اتنين بس زي الموكاب */
    var owedCount = w.list.filter(function (r) { return C.R(r.net - (r.paid || 0)) > 0.5; }).length;
    var allWorkersN = activeWorkers().length;
    topHtml += '<div class="numgrid">' +
      '<div class="nbox"><span>مصاريف</span><b>' + money(w.totals.advances) + '</b></div>' +
      '<div class="nbox"><span>عمال لهم فلوس</span><b>' + fmt(owedCount) + ' من ' + fmt(allWorkersN) + '</b></div></div>';

    /* حساب العمال: صف لكل عامل — الضغط على الاسم بيفتح كشفه */
    var payRows = w.list.filter(function (r) { return r.net !== 0 || r.paid || r.carriedIn !== 0; });
    var workerCard = '<section class="card"><header class="cardhead"><h2>حساب العمال</h2><span class="hint">دوس على الاسم يفتح كشفه</span></header>';
    if (!payRows.length) workerCard += '<p class="empty">مفيش شغل مسجّل الأسبوع ده.</p>';
    var payWorkers = payRows.map(function (r) { return workerById(r.id); }).filter(Boolean);
    var payRowOf = {};
    payRows.forEach(function (r) {
      var rem = C.R(r.net - (r.paid || 0));
      var chip = rem > 0.5 ? '<span class="paydiff under">باقي ' + fmt(rem) + '</span>'
        : (r.settled ? '<span class="paydiff ok">خلص</span>' : '<span class="paydiff none">ما اتدفعش</span>');
      payRowOf[r.id] = '<button class="payrow" data-act="wstmt" data-id="' + r.id + '">' +
        '<span class="pnm">' + esc(r.name) + '</span>' +
        '<span class="pmg">' + money(r.net) + (r.settled ? ' · اتدفع ' + fmt(r.paid) + ' ج' : '') + '</span>' +
        chip + '</button>';
    });
    workerCard += groupedRows(payWorkers, function (ww) { return payRowOf[ww.id] || ''; });
    workerCard += '</section>';
    topHtml += workerCard;
    var html = '';

    /* الطباعة بس: تسجيل الدفع من كشف كل عامل نفسه (طلبه ٣٠ ديسمبر: مدخل تاني للحساب ملوش لازمة) */
    html += '<div class="hbtns"><button class="btn primary big" data-act="print">طباعة / PDF</button></div>';

    html += quickCard;   /* كشف حساب الأطقم — تحت حساب العمال */

    /* حصيلة الأسبوع: للعرض والمتابعة بس — مش مبلغ صرف */
    var sm = C.weekSummary(DB, ws);
    var roleBits = TILE_ROLES.filter(function (r) { return sm.tileByRole[r.id]; })
      .map(function (r) { return r.name + ' ' + fmt(sm.tileByRole[r.id]) + ' م'; }).join(' · ');
    var prodBits = [];
    Object.keys(sm.interlockByProduct).forEach(function (k) {
      var pp = k.split('|');
      var cc = crewById(pp[0]);
      var pr = cc && (cc.products || []).filter(function (x) { return x.id === pp[1]; })[0];
      prodBits.push((cc ? cc.name : 'طقم') + (pr ? ' — ' + pr.name : '') + ' ' + fmt(sm.interlockByProduct[k]) + ' م');
    });
    var expBits = ['مصاريف ' + money(sm.advances)];
    if (sm.oneoffs) expBits.push('عمال يوم ' + money(sm.oneoffs));
    if (sm.factoryExpense) expBits.push('بنود مصنع ' + money(sm.factoryExpense));
    html += '<section class="card summarycard"><header class="cardhead"><h2>حصيلة الأسبوع</h2><span class="hint">للعرض فقط</span></header>' +
      '<p class="note">أرقام للمتابعة بس — مش مبلغ صرف، ومش داخلة في أي حساب أجور ولا خصم.</p>' +
      '<div class="advrow"><span>أمتار البلاط' + (roleBits ? ' <small>' + esc(roleBits) + '</small>' : '') + '</span><b>' + fmt(sm.tileMetres) + ' م</b></div>' +
      '<div class="advrow"><span>أمتار الإنترلوك' + (prodBits.length ? ' <small>' + esc(prodBits.join(' · ')) + '</small>' : '') + '</span><b>' + fmt(sm.interlockMetres) + ' م</b></div>' +
      '<div class="advrow"><span>نقلات العربية</span><b>' + fmt(sm.trips) + ' نقلة · ' + money(sm.tripAmount) + '</b></div>' +
      '<div class="advrow sumtotal"><span>إجمالي الأمتار (بلاط + إنترلوك)</span><b>' + fmt(sm.totalMetres) + ' م</b></div>' +
      '<div class="advrow"><span>مصاريف مسجلة في الأسبوع</span><b>' + money(sm.expenses) + '</b></div>' +
      (sm.crewDailyWages ? '<div class="advrow"><span>يوميات عمال الأطقم بالأرقام الفعلية <small>جوّه إجمالي الإنترلوك — مش مصروف زيادة</small></span><b>' + money(sm.crewDailyWages) + '</b></div>' : '') +
      '<p class="note">' + esc(expBits.join(' · ')) + '.</p></section>';

    /* شغل الجمعة اللي قبل الأسبوع ده — بيتحسب هنا وبيتصرف مع خميس الأسبوع */
    var friD = C.addDays(ws, -1);
    var friDay = DB.days[friD];
    if (C.dayHasData(friDay)) {
      var friM = 0, friTile = 0, friInterM = 0, friTruck = 0, friDaily = 0;
      w.lines.tile.forEach(function (l) { if (l.date === friD) { friM = C.R(friM + l.metres); friTile = C.R(friTile + l.amount); } });
      w.lines.truck.forEach(function (l) { if (l.date === friD) friTruck = C.R(friTruck + l.amount); });
      var friRates = C.defaultRates(DB, ws);
      Object.keys(friDay.crewMetres || {}).forEach(function (cid) {
        var v = friDay.crewMetres[cid];
        var pr2 = (friRates.crews || {})[cid] || {};
        if (v && typeof v === 'object') Object.keys(v).forEach(function (pid) { friInterM = C.R(friInterM + Number(v[pid] || 0)); });
      });
      Object.keys(friDay.entries || {}).forEach(function (wid) {
        var e = friDay.entries[wid], ww = workerById(wid);
        if (!e || !ww || e.place !== 'interlock') return;
        if (e.takhlee) friDaily = C.R(friDaily + (Number(e.rate) || Number(DB.settings.takhleeRate || 300)));
        else if (ww.payType === 'daily') friDaily = C.R(friDaily + (Number(e.rate) || C.crewWage(DB, ww, ws)));
      });
      html += '<section class="card fridaycard"><header class="cardhead"><h2>شغل الجمعة</h2><span class="hint">داخل الأسبوع ده</span></header>' +
        '<p class="note">شغل الجمعة بيتحسب في الأسبوع اللي بعدها، وبيتصرف مع خميسه. الأرقام دي جوّه إجماليات الأسبوع ده.</p>' +
        '<div class="advrow"><span>أمتار البلاط <small>' + C.shortDate(friD) + '</small></span><b>' + fmt(friM) + ' م · ' + money(friTile) + '</b></div>' +
        '<div class="advrow"><span>أمتار الإنترلوك <small>جوّه إجمالي الأطقم</small></span><b>' + fmt(friInterM) + ' م</b></div>' +
        (friDaily ? '<div class="advrow"><span>يوميات وتخليع مسجّل الجمعة</span><b>' + money(friDaily) + '</b></div>' : '') +
        '<div class="advrow"><span>العربية</span><b>' + money(friTruck) + '</b></div></section>';
    }

    /* الرواتب الشهرية */
    var monRows = C.salarySummary(DB, C.monthOf(S.date));
    if (monRows.length) {
      html += '<section class="card"><header class="cardhead"><h2>الرواتب الشهرية</h2><span class="hint">' + esc(C.monthLabel(C.monthOf(S.date))) + '</span></header>';
      monRows.forEach(function (m) {
        html += '<button class="mrow" data-act="msheet" data-id="' + m.id + '">' +
          '<span class="nm">' + esc(m.name) + '</span>' +
          '<span class="mg">مدفوع ' + fmt(m.paid) + ' من ' + fmt(m.amount) + (m.carriedIn ? ' · مرحّل ' + fmt(m.carriedIn) : '') + '</span>' +
          '<span class="ml">' + (m.left > 0.5 ? 'الباقي ' + fmt(m.left) + ' ج' : (m.left < -0.5 ? 'خد زيادة ' + fmt(-m.left) + ' ج' : 'خلص الشهر ✓')) + '</span></button>';
      });
      html += '<p class="note">الغفير ومدير العمال: راتب شهري ودفعات — بره حساب الأسبوع خالص.</p></section>';
    }

    /* يوميات الشهري: الغفير ومدير العمال لو اشتغلوا يوم */
    if (w.monDays && w.monDays.length) {
      html += '<section class="card"><header class="cardhead"><h2>يوميات الشهري</h2><span class="hint">' + money(w.totals.monDays) + '</span></header>';
      w.monDays.forEach(function (m) {
        html += '<div class="advrow"><span>' + esc(m.name) + ' <small>' + C.dayName(m.date) + ' ' + C.shortDate(m.date) + '</small></span><b>' + money(m.amount) + '</b></div>';
      });
      html += '<p class="note">يوميات اشتغلوها في الأسبوع — داخلة في حساب الأسبوع والطباعة. الراتب الشهري ودفعاته بره الحساب ده خالص.</p></section>';
    }

    /* البلاط */
    var tileRows = w.list.filter(function (r) { return r.tileAmt !== 0; });
    if (tileRows.length) {
      html += '<section class="card"><header class="cardhead"><h2>مصنع البلاط</h2><span class="hint">' + money(w.totals.tile) + '</span></header>';
      html += '<table class="tbl"><thead><tr><th>الاسم</th><th>الأمتار</th><th>الإجمالي</th></tr></thead><tbody>';
      tileRows.forEach(function (r) {
        var mine = w.lines.tile.filter(function (l) { return l.workerId === r.id; });
        var parts = {};
        mine.forEach(function (l) { parts[l.role] = (parts[l.role] || 0) + l.metres; });
        var detail = Object.keys(parts).map(function (k) { return ROLE_NAME[k] + ' ' + fmt(parts[k]) + ' م'; }).join(' · ');
        html += '<tr><td class="nmcell"><button class="linkbtn" data-act="edit" data-id="' + r.id + '">' + esc(r.name) + '</button><small>' + esc(detail) + '</small></td>' +
          '<td>' + fmt(r.tileMetres) + '</td><td class="netcell">' + fmt(r.tileAmt) + '</td></tr>';
      });
      html += '</tbody></table></section>';
    }

    /* الانترلوك */
    var crewIds = Object.keys(w.crews).filter(function (cid) { return w.crews[cid].metres || w.crews[cid].members.length || w.crews[cid].extras; });
    var dailyInter = w.list.filter(function (r) { return r.interDaily !== 0; });
    if (crewIds.length || dailyInter.length) {
      html += '<section class="card"><header class="cardhead"><h2>مصنع الانترلوك</h2><span class="hint">' + money(w.totals.interlock) + '</span></header>';
      crewIds.forEach(function (cid) {
        var c = w.crews[cid];
        var diff = C.R(c.remainder - c.assigned);
        html += '<div class="crewbox"><div class="crewtop"><span class="nm">' + esc(c.name) + '</span>' +
          '<span class="tag">' + fmt(c.metres) + ' م · ' + fmt(c.total) + ' ج</span></div>';
        html += '<div class="crewcalc">' +
          (c.products || []).map(function (pr) {
            return '<div class="cline"><span>' + esc(pr.name) + ' ' + fmt(pr.metres) + ' م × ' + fmt(pr.rate) + '</span><b>' + fmt(pr.amount) + ' ج</b></div>';
          }).join('') +
          '<div class="cline"><span>إجمالي الطقم</span><b>' + fmt(c.total) + ' ج</b></div>' +
          (c.dailyWages ? '<div class="cline"><span>− يوميات ' + c.dailyLines.length + ' عضو</span><b>' + fmt(c.dailyWages) + ' ج</b></div>' : '') +
          (c.outsideWages ? '<div class="cline"><span>− عمال من بره الطقم</span><b>' + fmt(c.outsideWages) + ' ج</b></div>' : '') +
          '<div class="cline tot"><span>= الباقي</span><b>' + fmt(c.remainder) + ' ج</b></div>' +
          (c.split === 'owner' ? '<div class="cline owner"><span>بياخده ' + esc(c.ownerName || 'مسؤول الطقم') + '</span><b>' + fmt(c.ownerTake) + ' ج</b></div>' : '') +
          (c.split === 'none' ? '<div class="cline"><span class="warn">مفيش مسؤول ولا حد على شير — حدّدهم من بيانات العمال</span><b></b></div>' : '') +
          (Math.abs(diff) > 0.5 ? '<div class="cline"><span class="warn">فرق مش موزّع</span><b>' + fmt(diff) + ' ج</b></div>' : '') +
          '</div>';
        if (c.dailyLines.length) {
          html += '<table class="tbl tight"><thead><tr><th>على يومية</th><th>الأيام</th><th>اليومية</th><th>الإجمالي</th></tr></thead><tbody>';
          c.dailyLines.forEach(function (m) {
            html += '<tr><td class="nmcell"><button class="linkbtn" data-act="edit" data-id="' + m.id + '">' + esc(m.name) + '</button>' +
              (m.kind === 'takhlee' ? '<small class="takhleebadge">تخليع</small>' : '') +
              '<small>' + chargeSelect(m.id, m.charge) + '</small></td>' +
              '<td>' + m.days + '</td><td>' + (m.mixed ? '<small>متفاوت</small>' + fmt(m.rate) : fmt(m.rate)) + '</td><td class="netcell">' + fmt(m.amount) + '</td></tr>';
          });
          html += '</tbody></table>';
        }
        if (c.shareLines.length) {
          html += '<table class="tbl tight"><thead><tr><th>على شير</th><th>نصيبه</th><th>الأيام</th><th>الصافي</th></tr></thead><tbody>';
          c.shareLines.forEach(function (m) {
            var r = w.rows[m.id];
            html += '<tr' + (m.present ? '' : ' class="absent"') + '><td class="nmcell"><button class="linkbtn" data-act="edit" data-id="' + m.id + '">' + esc(m.name) + '</button>' +
              '<small>' + (m.hasShare ? (m.shareType === 'amount' ? 'مبلغ ثابت' : fmt(m.shareValue) + '٪') : (c.split === 'equal' ? 'بالتساوي' : 'بدون شير')) + '</small></td>' +
              '<td class="netcell">' + (m.present ? fmt(m.share) : '—') + '</td><td>' + m.days + '</td>' +
              '<td class="netcell">' + fmt(r ? r.net : 0) +
                (r && r.interDaily ? '<small class="xshare">يوميات ' + fmt(r.interDaily) + '</small>' : '') +
                (r && r.crewExtras ? '<small class="xshare">بند ' + fmt(r.crewExtras) + '</small>' : '') +
                (r && r.carriedOut ? '<small class="carryout">مرحّل ' + fmt(r.carriedOut) + '</small>' : '') + '</td></tr>';
          });
          html += '</tbody></table>';
        }
        if (c.coveredLines.length) {
          html += '<div class="advrow"><span>بيتقاضوا من المسؤول <small>' + c.coveredLines.map(function (m) { return esc(m.name); }).join(' · ') + '</small></span></div>';
        }
        c.outsideLines.forEach(function (x) {
          html += '<div class="advrow"><span>' + esc(x.name) + ' <small>من بره · ' + C.dayName(x.date) + ' ' + C.shortDate(x.date) + '</small></span><b>' + fmt(x.amount) + ' ج</b></div>';
        });
        c.extraLines.forEach(function (x) {
          html += '<div class="extraline"><span>' + esc(x.label) +
            (x.shares && x.shares.length ? '<small class="xdist">' + x.shares.map(function (sh) { return esc(sh.name) + ' ' + fmt(sh.amount); }).join(' · ') + '</small>' : '') +
            '</span><b>' + (Number(x.amount) < 0 ? '− ' : '+ ') + fmt(Math.abs(Number(x.amount))) + ' ج</b></div>';
        });
        html += '<button class="btn small" data-act="add-extra" data-target="crew" data-id="' + cid + '">＋ بند إضافي على الطقم</button>';
        html += '</div>';
      });
      html += '</section>';
    }

    /* يوميات محمّلة على المصنع */
    if (w.factoryDailyLines && w.factoryDailyLines.length) {
      html += '<section class="card"><header class="cardhead"><h2>مصاريف على المصنع</h2><span class="hint">' + money(w.totals.factoryDaily) + '</span></header>';
      w.factoryDailyLines.forEach(function (m) {
        html += '<div class="advrow"><span>' + esc(m.name) + ' <small>' + m.days + ' يوم × ' + fmt(m.rate) + '</small>' + chargeSelect(m.id, 'factory') + '</span><b>' + fmt(m.amount) + ' ج</b></div>';
      });
      html += '<p class="note">اليوميات دي مش بتتخصم من أي طقم — محمّلة على المصنع.</p></section>';
    }

    /* العربية */
    var truckRows = w.list.filter(function (r) { return r.truckAmt !== 0; });
    if (truckRows.length) {
      html += '<section class="card"><header class="cardhead"><h2>العربية</h2><span class="hint">' + money(w.totals.truck) + '</span></header>';
      html += '<table class="tbl"><thead><tr><th>الاسم</th><th>الحساب</th><th>الإجمالي</th></tr></thead><tbody>';
      truckRows.forEach(function (r) {
        html += '<tr><td class="nmcell"><button class="linkbtn" data-act="edit" data-id="' + r.id + '">' + esc(r.name) + '</button></td>' +
          '<td>' + (r.trips ? r.trips + ' نقلة' : '') + (r.trips && r.truckDays ? ' · ' : '') + (r.truckDays ? r.truckDays + ' يومية' : '') + '</td>' +
          '<td class="netcell">' + fmt(r.truckAmt) + '</td></tr>';
      });
      html += '</tbody></table></section>';
    }

    /* بنود إضافية */
    html += '<section class="card"><header class="cardhead"><h2>بنود إضافية</h2><span class="hint">' + money(w.totals.workerExtras + w.totals.crewExtras) + '</span></header>';
    if (!w.extras.length) html += '<p class="empty">مفيش بنود الأسبوع ده. زي «رص بلاطات» أو «خصم تالف».</p>';
    w.extras.forEach(function (x) {
      var who = x.target === 'crew' ? ((crewById(x.crewId) || {}).name || 'طقم') : ((workerById(x.workerId) || {}).name || '—');
      html += '<div class="advrow"><span>' + esc(x.label) + ' <small>' + esc(who) + '</small></span><b>' + (Number(x.amount) < 0 ? '− ' : '+ ') + fmt(Math.abs(Number(x.amount))) + ' ج</b>' +
        '<button class="del" data-act="del-extra" data-id="' + x.id + '">حذف</button></div>';
    });
    html += '<button class="btn wide" data-act="add-extra" data-target="worker">＋ بند إضافي لعامل أو طقم</button></section>';

    /* عمال اليوم */
    html += '<section class="card"><header class="cardhead"><h2>بنود المصنع</h2><span class="hint">' + money(w.totals.factoryItems) + '</span></header>';
    if (!w.factoryItems.length) html += '<p class="empty">مفيش بنود على المصنع الأسبوع ده.</p>';
    w.factoryItems.forEach(function (x) {
      html += '<div class="advrow"><span>' + esc(x.label) + ' <small>على المصنع</small></span>' +
        '<b>' + (Number(x.amount) < 0 ? '− ' : '') + fmt(Math.abs(Number(x.amount))) + ' ج</b>' +
        '<button class="del" data-act="del-fitem" data-id="' + x.id + '">حذف</button></div>';
    });
    html += '<button class="btn wide" data-act="add-fitem">＋ بند على المصنع</button>' +
      '<p class="note">دي حاجة المصنع بيدفعها أو بياخدها لوحده — مش على عامل ولا على طقم (زي تكسير العلب).</p></section>';

    html += '<section class="card"><header class="cardhead"><h2>عمال اليوم الواحد</h2><span class="hint">' + money(w.totals.oneoffs) + '</span></header>';
    if (!w.oneoffs.length) html += '<p class="empty">مفيش عمال يوم الأسبوع ده.</p>';
    w.oneoffs.forEach(function (o) {
      html += '<div class="advrow"><span>' + esc(o.name) + ' <small>' + C.dayName(o.date) + ' ' + C.shortDate(o.date) + '</small></span><b>' + fmt(o.amount) + ' ج</b>' +
        '<button class="del" data-act="del-oneoff" data-id="' + o.id + '">حذف</button></div>';
    });
    html += '<button class="btn wide" data-act="add-oneoff">＋ عامل يوم</button></section>';


    /* مكان واحد للمصاريف: كارت «سجّل مصاريف» في شاشة اليوم، والخانة جوّاه. */
    var tail = '<div class="spacer"></div>';
    main.innerHTML = topHtml + weekFolds(html) + tail;
  }

  function freezePastWeek(ws) {
    var cur = C.weekStartOf(C.todayStr());
    if (ws >= cur) return;
    if (DB.frozen && DB.frozen[ws]) return;
    var w = C.computeWeek(DB, ws);
    var snap = {};
    Object.keys(w.crews).forEach(function (cid) { w.crews[cid].members.forEach(function (m) { snap[m.id] = m.share; }); });
    DB.frozen = DB.frozen || {};
    DB.frozen[ws] = snap;
    save();
  }

  /* ---------- شاشة العمال ---------- */
  function renderWorkers() {
    var html = '';
    if (S.flash) { html += '<div class="flash">' + esc(S.flash) + '</div>'; S.flash = null; }
    html += '<div class="searchrow"><input id="wsearch" placeholder="دوّر على اسم" data-act="wsearch" autocomplete="off"><div class="sresult" id="w-list" hidden></div></div>';
    var act = DB.workers.filter(function (w) { return w.active !== false; });
    var off = DB.workers.filter(function (w) { return w.active === false; });
    html += '<section class="card"><header class="cardhead"><h2>العمال</h2><span class="hint">' + act.length + ' عامل</span></header>';
    if (!DB.workers.length) html += '<p class="empty">مفيش عمال لسه. ابدأ بـ«＋ عامل جديد».</p>';
    act.sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
    function wrowHtml(w) {
      return '<div class="wrowwrap"><button class="wrow" data-act="wstmt" data-id="' + w.id + '" data-name="' + esc(w.name) + '">' +
        '<span class="nm">' + esc(w.name) + '</span><span class="tag">' + workerSub(w) + '</span><span class="chev">›</span></button>' +
        '<button class="editbtn" data-act="edit" data-id="' + w.id + '" title="تعديل بيانات العامل">✎</button></div>';
    }
    /* الأقسام: كل قسم بمجموعته، والانترلوك كل طقم تحت عنوانه */
    html += groupedRows(act, wrowHtml);
    if (off.length) {
      html += '<div class="offhead">موقوفين</div>';
      off.forEach(function (w) {
        html += '<div class="wrowwrap"><button class="wrow off" data-act="wstmt" data-id="' + w.id + '" data-name="' + esc(w.name) + '"><span class="nm">' + esc(w.name) + '</span><span class="tag">' + workerSub(w) + '</span><span class="chev">›</span></button>' +
          '<button class="editbtn" data-act="edit" data-id="' + w.id + '" title="تعديل بيانات العامل">✎</button></div>';
      });
    }
    html += '</section><button class="btn primary wide" data-act="new">＋ عامل جديد</button><div class="spacer"></div>';
    main.innerHTML = html;
  }

  function workerSub(w) {
    var rates = C.defaultRates(DB, weekOfDate());
    var bits = [];
    if (w.payType === 'monthly') {
      return esc('شهري · ' + fmt(C.salaryAt(DB, w, C.monthOf(S.date))) + ' ج في الشهر');
    }
    if (w.defPlace === 'tile') bits.push(workerRoleName(w.defRole));
    else if (w.defPlace === 'interlock') {
      var c = crewById(w.crewId);
      bits.push(c ? c.name : 'انترلوك');
      if (w.payType === 'daily') bits.push('يومية ' + fmt(C.crewWage(DB, w, weekOfDate())) + ' ج');
      else if (w.payType === 'covered') bits.push('بيتقاضى من مسؤول الطقم');
      else if (w.payType === 'owner') bits.push('مسؤول الطقم — بياخد الباقي');
      else bits.push(w.shareValue === '' || w.shareValue === undefined ? 'شير من الباقي' : (w.shareType === 'amount' ? 'شير ' + fmt(w.shareValue) + ' ج' : 'شير ' + fmt(w.shareValue) + '٪'));
    } else bits.push(w.payType === 'trip' ? 'عامل · بالنقلة' : 'سواق · ' + fmt(C.rateFor(w, rates, 'driver', weekOfDate())) + ' ج/يوم');
    if (w.rate !== '' && w.rate !== undefined && w.rate !== null) bits.push('سعره ' + fmt(w.rate));
    var servesN = C.servesOf(w).map(function (sid) { return (workerById(sid) || {}).name; }).filter(Boolean);
    if (servesN.length) bits.push('يخدم ' + servesN.join(' و '));
    return esc(bits.join(' · '));
  }

  /* ---------- كشف عامل واحد ---------- */
  /* ترتيب الشاشة: الباقي عليه أول حاجة ← الدفع ← خصم السلفة ← كارت السلفة ← تفاصيل الأيام مطوية.
     كل رقم هنا جاي من computeWeek ومن loanBook — مفيش رقم محسوب في الشاشة لوحدها. */
  function stmtPaidOf(r) { return r.settled ? r.paid : 0; }
  function stmtRemainOf(r) { return C.R(r.net - stmtPaidOf(r)); }

  /* بيقرا اللي مكتوب في شاشة تعديل اليوم من غير ما يعيد رسمها */
  function readDayEdit() {
    if (!S.dayEdit) return;
    var mv = document.getElementById('de-metres'), rv = document.getElementById('de-rate'), av = document.getElementById('de-amount');
    if (mv) S.dayEdit.metres = mv.value;
    if (rv) S.dayEdit.rate = rv.value;
    if (av) S.dayEdit.amount = av.value;
  }

  /* ---------- تعديل يوم واحد لأي عامل، أي قسم ----------
     سعر المتر + الأمتار، أو يومية، أو مبلغ نهائي — اللي يختاره بيحكم اليوم ده بس */
  function openDayEdit(wid, dt) {
    var w = workerById(wid);
    if (!w || !dt) return;
    var ws = C.weekStartOf(dt);
    var week = C.computeWeek(DB, ws);
    var r = week.rows[wid];
    var cur = (DB.days[dt] && DB.days[dt].payOver && DB.days[dt].payOver[wid]) || null;
    var shown = (r && r.overDays && r.overDays[dt]) || null;
    var baseAmt = shown ? shown.base : 0;
    var st = S.dayEdit && S.dayEdit.wid === wid && S.dayEdit.dt === dt ? S.dayEdit : null;
    var mode = st ? st.mode : (cur ? cur.mode : 'metres');
    var metres = st ? st.metres : (cur && cur.metres !== undefined ? cur.metres : '');
    var rate = st ? st.rate : (cur && cur.rate !== undefined ? cur.rate : (shown && shown.rate ? shown.rate : ''));
    var amount = st ? st.amount : (cur && cur.amount !== undefined ? cur.amount : (baseAmt || ''));
    S.dayEdit = { wid: wid, dt: dt, mode: mode, metres: metres, rate: rate, amount: amount };

    function chip(v, label) {
      return '<button class="chip' + (mode === v ? ' on' : '') + '" data-act="de-mode" data-v="' + v + '">' + label + '</button>';
    }
    var fields = '';
    if (mode === 'metres') {
      fields = '<div class="de2">' +
        '<label class="fl">عدد الأمتار<input id="de-metres" type="number" inputmode="decimal" value="' + esc(String(metres)) + '" placeholder="0"></label>' +
        '<label class="fl">سعر المتر<input id="de-rate" type="number" inputmode="decimal" value="' + esc(String(rate)) + '" placeholder="0"></label>' +
        '</div>' +
        '<p class="note">الحساب: الأمتار × سعر المتر = مبلغ اليوم.</p>';
    } else if (mode === 'daily') {
      fields = '<label class="fl">اليومية اللي هياخدها النهاردة<input id="de-amount" type="number" inputmode="decimal" value="' + esc(String(amount)) + '" placeholder="0"></label>' +
        '<p class="note">يومية مقطوعة لليوم ده — بدل شغله العادي في اليوم ده.</p>';
    } else {
      fields = '<label class="fl">المبلغ النهائي اللي هياخده النهاردة<input id="de-amount" type="number" inputmode="decimal" value="' + esc(String(amount)) + '" placeholder="0"></label>' +
        '<p class="note">اكتب المبلغ اللي في إيدك — هو اللي بيتحسب في اليوم ده.</p>';
    }
    var html = '<div class="sheet de-sheet"><h2>تعديل يوم ' + esc(w.name) + '</h2>' +
      '<p class="note">' + C.dayName(dt) + ' ' + C.shortDate(dt) + ' · أسبوع ' + esc(C.weekLabel(ws)) + ' · التعديل بيحكم اليوم ده بس، وباقي الأسبوع زي ما هو.</p>' +
      '<div class="chips">' + chip('metres', 'بأمتاره') + chip('daily', 'يومية') + chip('final', 'مبلغ نهائي') + '</div>' +
      fields +
      (baseAmt ? '<div class="debase">حساب اليوم من الشغل المسجّل: <b>' + money(baseAmt) + '</b></div>' : '') +
      (shown ? '<div class="debase done">اليوم ده متعدّل بإيدك — هياخد <b>' + money(shown.amount) + '</b></div>' : '') +
      '<div class="actions"><button class="btn primary wide" data-act="de-save">حفظ التعديل</button></div>' +
      (shown ? '<div class="actions"><button class="btn wide" data-act="de-clear">امسح التعديل ورجّع الحساب العادي</button></div>' : '') +
      '<div class="actions"><button class="btn wide" data-act="de-cancel">إلغاء</button></div>' +
      '</div>';
    openModal(html);
    setTimeout(function () { var el = document.getElementById(mode === 'metres' ? 'de-metres' : 'de-amount'); if (el) el.focus(); }, 80);
  }

  function openWorkerStatement(wid) {
    var w = workerById(wid);
    if (!w) return;
    if (C.isMonthly(w)) { openMonthlySheet(wid); return; }
    var ws = C.weekStartOf(S.date);
    var week = C.computeWeek(DB, ws);
    var r = week.rows[wid];
    if (!r) return;
    if (S.stmtWid !== wid) { S.stmtOpen = {}; S.payMode = null; }
    S.stmtWid = wid;

    var loan = C.loanBook(DB, wid);
    var weekLoan = r.loanDeduct || 0;
    var paid = stmtPaidOf(r);
    var remain = stmtRemainOf(r);
    var att = {};
    week.days.forEach(function (dt) { var dd = DB.days[dt]; att[dt] = (dd && dd.attendance && dd.attendance[wid]) || ''; });

    /* ---------- الجدول: سطر لكل يوم وسطر لكل مصاريف، والمجموع هو مجموع السطور ---------- */
    var rowsHtml = '';
    var sum = 0;
    var crewShareShown = false;
    var preDays = 0, absDays = 0;

    function cell(dt, what, amt, edit, cls) {
      sum = C.R(sum + amt);
      return '<tr' + (cls ? ' class="' + cls + '"' : '') + '>' +
        '<td class="d">' + (dt ? C.dayName(dt) + ' <small>' + C.shortDate(dt) + '</small>' : '') + '</td>' +
        '<td class="w">' + esc(what) + '</td>' +
        '<td class="a">' + (amt < 0 ? '− ' + money(-amt) : money(amt)) + '</td>' +
        '<td class="e">' + (edit || '') + '</td></tr>';
    }

    week.days.forEach(function (dt) {
      if (att[dt] === 'present') preDays++; else if (att[dt] === 'absent') absDays++;
      var parts = [], amt = 0;
      week.lines.tile.filter(function (l) { return l.date === dt && l.workerId === wid; }).forEach(function (l) {
        if (!Number(l.metres) && !Number(l.amount)) return;   /* سطر صفر متر بصفر فلوس مش بيتعرض */
        parts.push((ROLE_NAME[l.role] || l.role) + ' ' + fmt(l.metres) + ' م × ' + fmt(l.rate));
        amt = C.R(amt + Number(l.amount || 0));
      });
      week.lines.truck.filter(function (l) { return l.date === dt && l.workerId === wid; }).forEach(function (l) {
        parts.push(l.kind === 'trip' ? ('نقلة عربية' + (l.men > 1 ? ' · ' + l.men + ' رجالة' : '')) : 'يومية عربية');
        amt = C.R(amt + Number(l.amount || 0));
      });
      var dd = DB.days[dt] || {};
      var e0 = dd.entries && dd.entries[wid];
      var allE = e0 ? [e0].concat(e0.more || []) : [];
      allE.forEach(function (en) {
        if (!en) return;
        if (en.place === 'daily') {
          var fdr = (en.rate === null || en.rate === undefined || en.rate === '') ? C.freeDayRateOf(DB, w, ws) : Number(en.rate);
          if (!isFinite(fdr) || fdr <= 0) fdr = C.freeDayRateOf(DB, w, ws);
          parts.push('يومية حر' + (en.note ? ' · ' + en.note : ''));
          amt = C.R(amt + fdr);
        } else if (en.place === 'truck') {
          if ((en.pay || ((w.payType || 'daily') === 'trip' ? 'trip' : 'daily')) === 'trip') return;
          var tdr = (en.rate === null || en.rate === undefined || en.rate === '') ? C.rateFor(w, C.defaultRates(DB, ws), 'driver', ws) : Number(en.rate);
          parts.push('يومية عربية');
          amt = C.R(amt + tdr);
        } else if (en.place === 'interlock') {
          var cid = en.crewId || w.crewId || null;
          var cn = (crewById(cid) || {}).name || 'طقم';
          if (en.takhlee) {
            var tk = Number(en.rate || 0) || Number(DB.settings.takhleeRate || 300);
            parts.push(cn + ' · تخليع');
            amt = C.R(amt + tk);
          } else if ((w.payType || '') === 'daily') {
            var dw = Number(en.rate || 0) || C.crewWage(DB, w, ws);
            parts.push(cn + ' · يومية');
            amt = C.R(amt + dw);
          } else {
            var cl = week.lines.crews.filter(function (c) { return c.id === cid; })[0];
            var myLine = cl && cl.members.filter(function (m) { return m.id === wid; })[0];
            parts.push(cn + ' · شير الطقم');
            /* شير الطقم بيتحسب مرة واحدة في الأسبوع، فبينزل في أول يوم ليه في الطقم */
            if (myLine && !crewShareShown) { amt = C.R(amt + Number(myLine.share || 0)); crewShareShown = true; }
          }
        }
      });
      var editBtn = '<button class="editbtn" data-act="stmt-edit" data-d="' + dt + '">تعديل</button>';
      /* اليوم اللي اتعدّل بإيده: الرقم اللي كتبه هو اللي بيظهر */
      var ov = (r.overDays || {})[dt];
      if (ov) {
        amt = ov.amount;
        var what = ov.mode === 'metres'
          ? ('تعديل يدوي · ' + fmt(ov.metres) + ' م × ' + fmt(ov.rate))
          : (ov.mode === 'daily' ? 'تعديل يدوي · يومية' : 'تعديل يدوي · مبلغ نهائي');
        parts = [what];
      }
      if (amt) rowsHtml += cell(dt, parts.join(' · ') + (ov ? ' · معدّل' : ''), amt, editBtn);
      /* مصاريف اليوم: سطر لوحده بالسالب عشان المجموع يفضل مطابق */
      var dayAdv = 0;
      (DB.advances || []).forEach(function (a) {
        if (a.workerId === wid && a.date === dt) dayAdv = C.R(dayAdv + Number(a.amount || 0));
      });
      if (dayAdv) rowsHtml += cell(dt, 'مصاريف', -dayAdv, editBtn, 'neg');
    });

    /* بنود المصنع على العامل: اسم + مبلغ، وبتظهر في الجدول فورًا */
    (DB.extras || []).forEach(function (x) {
      if (x.target !== 'worker' || x.workerId !== wid || x.week !== ws) return;
      rowsHtml += cell('', 'بند · ' + (x.label || 'بند'), Number(x.amount || 0),
        '<button class="editbtn" data-act="stmt-x-del" data-id="' + x.id + '">حذف</button>');
    });
    if (r.crewExtras) rowsHtml += cell('', 'بنود إضافية من الطقم', Number(r.crewExtras), '');
    if (weekLoan) rowsHtml += cell('', 'خصم من السلفة', -Number(weekLoan),
      '<button class="editbtn" data-act="st-toggle" data-v="loan">تعديل</button>');
    if (r.carriedIn) rowsHtml += cell('', r.carriedIn > 0 ? 'مرحّل عليه من الأسبوع اللي فات' : 'مرحّل له من الأسبوع اللي فات', -Number(r.carriedIn), '');

    /* صف إضافة بند من المصنع */
    rowsHtml += '<tr class="xadd"><td colspan="4"><div class="xline">' +
      '<input id="st-xname" placeholder="بند من المصنع" autocomplete="off">' +
      '<input id="st-xamt" type="number" inputmode="decimal" placeholder="المبلغ">' +
      '<button class="btn small" data-act="stmt-x-add">＋ إضافة</button></div></td></tr>';

    /* لو فيه فرق مش مفسّر (مش المفروض يحصل) بيظهر سطر بالفرق — مفيش رقم بيخالف الجدول */
    var gap = C.R(Number(r.net) - sum);
    if (Math.abs(gap) > 0.5) rowsHtml += cell('', 'فرق في الحساب', gap, '');
    var totalShown = Math.abs(gap) > 0.5 ? Number(r.net) : sum;

    var tableHtml = '<table class="sttbl"><thead><tr><th>اليوم</th><th>الشغل</th><th>المبلغ</th><th></th></tr></thead><tbody>' +
      (rowsHtml || '<tr><td colspan="4" class="empty">مفيش شغل مسجّل الأسبوع ده.</td></tr>') +
      '<tr class="sttotal"><td colspan="2">الإجمالي</td><td>' + money(totalShown) + '</td><td></td></tr>' +
      '</tbody></table>';

    var sumBoxes = '<div class="stsum">' +
      '<div class="sbox"><span>المستحق</span><b>' + money(r.net) + '</b></div>' +
      '<div class="sbox"><span>اتدفع</span><b>' + money(paid) + '</b></div>' +
      '<div class="sbox' + (remain > 0.5 ? ' due' : '') + '"><span>الباقي</span><b>' + money(remain) + '</b></div></div>';

    /* ---------- كارت الدفع ---------- */
    var payRows = (DB.payouts || []).filter(function (p) {
      return p.workerId === wid && (p.week || C.weekStartOf(p.date)) === ws;
    });
    var paidList = payRows.map(function (p) {
      return '<div class="advrow"><span>دفعة <small>' + C.dayName(p.date) + ' ' + C.shortDate(p.date) + (p.closes ? ' · اتسوّى' : '') + '</small></span>' +
        '<b>' + money(p.amount) + '</b><button class="del" data-act="del-payout" data-id="' + p.id + '">حذف</button></div>';
    }).join('');

    var payCard;
    if (r.settled && remain <= 0.5) {
      payCard = '<div class="card paycard"><div class="paydone">✓ اتدفع ' + money(paid) +
        (remain < -0.5 ? ' · خد زيادة ' + money(-remain) + ' (بتترحّل للأسبوع الجاي)' : ' · الحساب مطابق') + '</div>' +
        paidList + '</div>';
    } else {
      payCard = '<div class="card paycard">' +
        '<label class="mklbl" for="st-pay">دفعت له كام؟</label>' +
        '<input id="st-pay" data-act="st-pay-live" type="number" inputmode="decimal" value="' + (remain > 0 ? remain : '') + '" placeholder="0">' +
        '<div class="paydiff" id="st-diff"></div>' +
        '<div class="paysplit" id="st-split" hidden>' +
          '<button class="chip" data-act="st-mode" data-v="carry">الفرق يترحّل للأسبوع الجاي</button>' +
          '<button class="chip" data-act="st-mode" data-v="close">يتسوّى النهاردة</button>' +
        '</div>' +
        '<div class="paybtn"><button class="btn primary wide" data-act="st-pay">سجّل الدفع</button></div>' +
        (paidList ? '<div class="stblock">' + paidList + '</div>' : '') +
        '<p class="note">لو دفعت الباقي بالظبط الحساب يخلص. لو أقل أو أكتر بتختار: الفرق يترحّل أو يتسوّى النهاردة.</p></div>';
    }

    /* ---------- خصم المصاريف: بتكتبه بإيدك ---------- */
    var loanFold = '';
    if (loan.remaining > 0 || weekLoan) {
      var weekDed = C.loanDeductInWeek(DB, wid, ws);
      var openLoan = !!(S.stmtOpen && S.stmtOpen.loan);
      loanFold = '<button class="more" data-act="st-toggle" data-v="loan"><span>− خصم من السلفة' +
        (weekLoan ? ' (' + money(weekLoan) + ')' : '') + '</span><span class="chev">' + (openLoan ? '⌄' : '›') + '</span></button>';
      if (openLoan) {
        loanFold += '<div class="card"><label class="mklbl" for="st-loan">خصم من السلفة — تكتبه بإيدك، ولو سيبته فاضي مفيش خصم الأسبوع ده</label>' +
          '<div class="loanin"><input id="st-loan" type="number" inputmode="decimal" value="' + (weekDed.total || '') + '" placeholder="0">' +
          '<button class="btn ghost" data-act="st-deduct">اخصم</button></div>' +
          '<p class="note">الخصم بينزل من حساب الأسبوع ومن رصيد السلفة مرة واحدة. الرصيد الحالي ' + money(loan.remaining) +
          (weekDed.total ? ' — والخصم المسجّل الأسبوع ده ' + money(weekDed.total) + ' (لو كتبت غيره بيتعدّل، مش بيتحسب مرتين).' : '.') + '</p></div>';
      }
    }

    /* ---------- كارت المصاريف (رصيد قائم) ---------- */
    var loanCard = '<div class="card"><div class="loanbox">' +
      (loan.total > 0
        ? '<div class="loanrow"><b>عليه سلفة</b><b>الرصيد ' + money(loan.remaining) + '</b></div>' +
          '<div class="loansub">أصلها ' + money(loan.total) + ' · اتخصم منها ' + money(loan.deducted) + '</div>'
        : '<div class="loanrow"><b>مفيش سلفة</b></div>' +
          '<div class="loansub">رصيد قائم — مفيش أقساط ومفيش خصم لوحده، والخصم بتكتبه بإيدك وقت ما تحب.</div>') +
      '<div class="loanactions"><button class="btn small" data-act="loan-new" data-id="' + wid + '">＋ سلفة جديدة</button>' +
      '<button class="btn small" data-act="loans">سجل السلف</button></div></div></div>';

    var attLine = (preDays || absDays)
      ? '<p class="note">' + fmt(preDays) + ' حضر · ' + fmt(absDays) + ' غاب</p>' : '';

    var html = '<div class="sheet stsheet"><h2>كشف ' + esc(w.name) + '</h2>' +
      '<p class="note">أسبوع ' + esc(C.weekLabel(ws)) + ' · ' + esc(workerSub(w)) + '</p>' +
      sumBoxes + tableHtml + attLine +
      payCard + loanFold + loanCard +
      '<div class="actions"><button class="btn" data-act="edit" data-id="' + wid + '">تعديل بيانات العامل</button>' +
      '<button class="btn wide" data-act="close">قفل</button></div></div>';
    openModal(html);
    stmtPayLive();
  }

  /* الفرق بين اللي كتبته والصافي — بيتحدّث وانت بتكتب، من غير ما الصفحة تنط */
  function stmtPayLive() {
    var el = document.getElementById('st-pay');
    var out = document.getElementById('st-diff');
    var split = document.getElementById('st-split');
    if (!el || !out || !S.stmtWid) return;
    var ws = C.weekStartOf(S.date);
    var r = C.computeWeek(DB, ws).rows[S.stmtWid];
    if (!r) return;
    var remain = stmtRemainOf(r);
    var v = Number(el.value || 0);
    if (!v) { out.textContent = ''; out.className = 'paydiff'; if (split) split.hidden = true; return; }
    var diff = C.R(remain - v);
    if (Math.abs(diff) < 0.5) {
      out.textContent = 'تمام — ده الباقي بالظبط، الحساب هيخلص';
      out.className = 'paydiff ok';
      if (split) split.hidden = true;
      return;
    }
    out.textContent = diff > 0
      ? 'دفعت ' + fmt(v) + ' من ' + fmt(remain) + ' — الباقي عليه ' + fmt(diff) + ' ج'
      : 'دفعت ' + fmt(v) + ' — زيادة ' + fmt(-diff) + ' ج';
    out.className = 'paydiff' + (diff > 0 ? ' under' : ' over');
    if (split) split.hidden = false;
    Array.prototype.forEach.call(split.querySelectorAll('.chip'), function (b) {
      b.classList.toggle('on', b.dataset.v === S.payMode);
    });
  }

  /* ---------- سجل السلف: تاريخ بس ---------- */
  function openLoanHistory() {
    var led = C.loanLedger(DB);
    var html = '<div class="sheet stsheet"><h2>سلف العمال</h2>' +
      '<p class="note">سجل تاريخي — بيتسجل لوحده مع كل خصم. مفيش أقساط ومفيش خصم تلقائي.</p>' +
      '<div class="hero loantop"><div class="hlbl">متبقي على العمال</div><div class="hnum">' + money(led.remaining) + '</div>' +
      '<div class="hsub">' + fmt(led.workers) + ' عامل · مصاريف ' + money(led.total) + ' · اتخصم ' + money(led.deducted) + '</div></div>';
    if (!led.rows.length) html += '<p class="empty">مفيش سلف مسجّلة.</p>';
    led.rows.forEach(function (row) {
      html += '<div class="led"><div class="ledhead"><span class="nm">' + esc(row.name) + '</span>' +
        '<span class="ledrem' + (row.remaining > 0 ? ' due' : '') + '">' + (row.remaining > 0 ? 'متبقي ' + money(row.remaining) : 'خلص ✓') + '</span></div>';
      row.entries.forEach(function (e) {
        html += '<div class="li"><span class="dt">' + C.shortDate(e.date) + '</span>' +
          '<span class="lb">' + (e.kind === 'loan' ? 'سلفة' : 'خصم من حسابه') + '</span>' +
          '<span class="amt' + (e.kind === 'deduct' ? ' ded' : '') + '">' + (e.kind === 'deduct' ? '− ' : '') + fmt(e.amount) + '</span>' +
          '<button class="del" data-act="' + (e.kind === 'loan' ? 'del-loan' : 'del-loand') + '" data-id="' + e.id + '">حذف</button></div>';
      });
      html += '<div class="li bal"><span class="lb">الرصيد</span><span class="amt">' + fmt(row.remaining) + '</span></div></div>';
    });
    html += '<div class="actions"><button class="btn primary wide" data-act="loan-new">＋ سلفة جديدة</button>' +
      '<button class="btn wide" data-act="close">قفل</button></div></div>';
    openModal(html);
  }

  /* ---------- مصاريف جديدة ---------- */
  function openLoanForm(wid) {
    var opts = activeWorkers().slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); })
      .map(function (x) { return '<option value="' + x.id + '"' + (x.id === wid ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('');
    var html = '<div class="sheet"><h2>مصاريف جديدة</h2>' +
      '<p class="note">رصيد قائم على العامل — مفيش أقساط ومفيش خصم لوحده. وقت ما تحب تخصم، بتكتب المبلغ في كشف حسابه.</p>' +
      '<label class="fl">العامل<select id="loan-w">' + opts + '</select></label>' +
      '<label class="fl">المبلغ<input id="loan-amount" type="number" inputmode="decimal" placeholder="0"></label>' +
      '<label class="fl">التاريخ<input id="loan-date" type="date" value="' + formDate() + '"></label>' +
      '<label class="fl">ملاحظة (اختياري)<input id="loan-note" placeholder="مثلاً: سلفة شخصية"></label>' +
      '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button>' +
      '<button class="btn primary" data-act="save-loan">حفظ</button></div></div>';
    openModal(html);
    setTimeout(function () { var el = document.getElementById('loan-amount'); if (el) el.focus(); }, 60);
  }

  /* ---------- كشف حساب الطقم (قراءة فقط) ---------- */
  function openCrewStatement(cid) {
    var ws = C.weekStartOf(S.date);
    var week = C.computeWeek(DB, ws);
    var c = week.crews[cid];
    if (!c) { alert('الطقم مش موجود'); return; }
    var prodTxt = (c.products || []).filter(function (p) { return p.metres; })
      .map(function (p) { return p.name + ' ' + fmt(p.metres) + ' متر بـ ' + fmt(p.rate) + ' جنيه'; }).join(' · ');

    var rowsHtml = '';
    var dedTotal = 0;
    var membersLeft = 0;
    c.shareLines.forEach(function (m) {
      var row = week.rows[m.id] || {};
      var adv = row.advances || 0, ld = row.loanDeduct || 0, ex = row.crewExtras || 0;
      var amount = m.present ? C.R(m.share + ex) : 0;
      var left = C.R(amount - adv - ld);
      dedTotal = C.R(dedTotal + adv + ld);
      membersLeft = C.R(membersLeft + left);
      var bits = [];
      if (!m.present) bits.push('غايب');
      else bits.push('نصيبه ' + fmt(m.share) + (ex ? ' + بند ' + fmt(ex) : ''));
      if (adv) bits.push('مصاريف ' + fmt(adv));
      if (ld) bits.push('خصم سلفة ' + fmt(ld));
      rowsHtml += '<div class="cmrow"><div class="cmname">' + esc(m.name) + '</div>' +
        '<div class="cmleft' + (left < 0 ? ' neg' : '') + '">' + (m.present ? money(left) : '—') + '</div>' +
        '<div class="cmsub">' + esc(bits.join(' · ')) + '</div></div>';
    });
    c.dailyLines.forEach(function (m) {
      var row = week.rows[m.id] || {};
      var adv = row.advances || 0, ld = row.loanDeduct || 0;
      var left = C.R(m.amount - adv - ld);
      dedTotal = C.R(dedTotal + adv + ld);
      membersLeft = C.R(membersLeft + left);
      var bits = ['يومية ' + fmt(m.days) + ' يوم'];
      if (adv) bits.push('مصاريف ' + fmt(adv));
      if (ld) bits.push('خصم سلفة ' + fmt(ld));
      rowsHtml += '<div class="cmrow"><div class="cmname">' + esc(m.name) + '</div>' +
        '<div class="cmleft' + (left < 0 ? ' neg' : '') + '">' + money(left) + '</div>' +
        '<div class="cmsub">' + esc(bits.join(' · ')) + '</div></div>';
    });
    c.outsideLines.forEach(function (x) {
      membersLeft = C.R(membersLeft + x.amount);
      rowsHtml += '<div class="cmrow"><div class="cmname">' + esc(x.name) + '</div>' +
        '<div class="cmleft">' + money(x.amount) + '</div>' +
        '<div class="cmsub">من بره الطقم · ' + C.dayName(x.date) + ' ' + C.shortDate(x.date) + '</div></div>';
    });

    var pres = c.shareLines.filter(function (m) { return m.present; });
    var per = '—';
    if (pres.length) {
      var same = pres.every(function (m) { return Math.abs(m.share - pres[0].share) < 0.5; });
      per = same ? money(pres[0].share) : 'متفاوت';
    }
    var crewAll = C.R(c.total + c.dailyWages + c.outsideWages + (c.extras || 0));
    var payLeft = C.R(crewAll - dedTotal);

    var html = '<div class="sheet stsheet crewsheet"><h2>كشف طقم ' + esc(c.name) + '</h2>' +
      '<p class="note">أسبوع ' + esc(C.weekLabel(ws)) + ' · قراءة فقط — أي تعديل في قسم العمال بيبان هنا على طول.</p>' +
      '<div class="hero"><div class="hlbl">شغل الطقم في الأسبوع</div><div class="hnum">' + money(c.total) + '</div>' +
        '<div class="hsub">' + esc(prodTxt || 'مفيش أمتار مسجّلة') + '</div></div>' +
      '<div class="cstrip">' +
        '<div class="csb"><span>يوميات اتدفعت</span><b>' + money(c.dailyWages) + '</b></div>' +
        '<div class="csb"><span>للقسمة</span><b>' + money(c.remainder) + '</b></div>' +
        '<div class="csb"><span>نصيب الفرد</span><b>' + per + '</b></div></div>' +
      '<div class="card"><div class="cardhead"><h2>أعضاء الطقم</h2><span class="hint">' + fmt(c.shareLines.length + c.dailyLines.length) + ' عضو</span></div>' +
        (rowsHtml || '<p class="empty">مفيش أعضاء مسجّلين الأسبوع ده.</p>') + '</div>' +
      '<div class="card ctotals">' +
        '<div class="ctrow"><span>إجمالي الطقم في الأسبوع</span><b>' + money(crewAll) + '</b></div>' +
        '<div class="ctrow"><span>اتاخد سلفة واتخصم منها</span><b class="amber">− ' + money(dedTotal) + '</b></div>' +
        '<div class="ctrow tot"><span>الباقي يتدفع</span><b>' + money(payLeft) + '</b></div>' +
        '<p class="note">إجمالي الطقم = شغل الأمتار + يوميات الأعضاء + اللي من بره. الأرقام دي من نفس حساب الأسبوع — مفيش حاجة محسوبة هنا لوحدها.</p></div>' +
      '<div class="actions"><button class="btn wide" data-act="close">قفل</button></div></div>';
    openModal(html);
  }

  /* ---------- سجل الدفع الأسبوعي ---------- */
  function openPayoutSheet(wid) {
    var ws = C.weekStartOf(S.date);
    var w = C.computeWeek(DB, ws);
    var list = w.list.filter(function (r) { return r.net !== 0 || r.paid || r.carriedIn !== 0; });
    if (!list.length) { alert('مفيش حد ليه حساب الأسبوع ده.'); return; }
    var cur = wid || list[0].id;
    var r = w.rows[cur];
    if (!r) { cur = list[0].id; r = w.rows[cur]; }
    var mine = (DB.payouts || []).filter(function (p) { return p.workerId === cur && p.week === ws; });
    var paidHtml = '';
    mine.forEach(function (p) {
      paidHtml += '<div class="advrow"><span>دفعة <small>' + C.dayName(p.date) + ' ' + C.shortDate(p.date) + '</small></span>' +
        '<b>' + money(p.amount) + '</b><button class="del" data-act="del-payout" data-id="' + p.id + '">حذف</button></div>';
    });
    var remaining = C.R(r.net - r.paid);
    var html = '<div class="sheet"><h2>دفعت — ' + esc(r.name) + '</h2>' +
      '<p class="note">الصافي ' + money(r.net) + (r.paid ? ' · اتدفع ' + money(r.paid) : '') + ' · الباقي ' + money(remaining) + '</p>' +
      (paidHtml ? '<div class="stblock">' + paidHtml + '</div>' : '') +
      '<label class="fl">المبلغ اللي دفعته<input id="po-amount" type="number" inputmode="decimal" value="' + (remaining > 0 ? remaining : '') + '" placeholder="0"></label>' +
      '<div class="quick">' + (remaining > 0 ? '<button class="chip" data-act="po-quick" data-v="' + remaining + '">الباقي كله</button>' : '') +
      '<button class="chip" data-act="po-quick" data-v="' + Math.max(0, Math.round(Number(r.net || 0))) + '">الصافي</button></div>' +
      '<label class="fl">تاريخ الدفع<input id="po-date" type="date" value="' + formDate() + '"></label>' +
      '<p class="note">لو دفعت أكتر أو أقل، الفرق بيتحسب لوحده وبيترحّل للأسبوع الجاي.</p>' +
      '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button>' +
      '<button class="btn primary" data-act="save-payout">حفظ</button></div></div>';
    S.payoutWid = cur;
    openModal(html);
    setTimeout(function () { var el = document.getElementById('po-amount'); if (el) el.focus(); }, 60);
  }

  /* ---------- الراتب الشهري: دفعات وباقي الشهر ---------- */
  function monthShift(month, d) {
    var p = String(month).split('-');
    var y = Number(p[0] || 0), m = Number(p[1] || 1) - 1 + d;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + '-' + (m + 1 < 10 ? '0' : '') + (m + 1);
  }
  function monthlyInfo(wid, month) {
    var w = workerById(wid);
    var amount = C.salaryAt(DB, w, month);
    var pays = (DB.payments || []).filter(function (p) { return p.workerId === wid && p.month === month; })
      .slice().sort(function (a, b) { return String(a.date) < String(b.date) ? -1 : 1; });
    var paid = pays.reduce(function (sum, p) { return C.R(sum + Number(p.amount || 0)); }, 0);
    var carriedIn = C.salaryCarryIn(DB, w, month);
    var loanMonth = C.loanDeductInMonth(DB, wid, month);
    var loanBal = C.loanBook(DB, wid);
    return { w: w, amount: amount, pays: pays, paid: paid, carriedIn: carriedIn,
             loanMonth: loanMonth, loanBal: loanBal,
             left: C.R(amount + carriedIn - paid - loanMonth) };
  }
  function openMonthlySheet(wid) {
    var month = S.month || C.monthOf(S.date);
    S.month = month; S.monthWid = wid;
    var inf = monthlyInfo(wid, month);
    if (!inf.w) return;
    var paysHtml = '';
    if (!inf.pays.length) paysHtml = '<p class="empty">مفيش دفعات الشهر ده لسه.</p>';
    inf.pays.forEach(function (p) {
      paysHtml += '<div class="advrow"><span>دفعة <small>' + C.dayName(p.date) + ' ' + C.shortDate(p.date) + '</small></span>' +
        '<b>' + money(p.amount) + '</b><button class="del" data-act="del-mpay" data-id="' + p.id + '">حذف</button></div>';
    });
    var html = '<div class="sheet msheet"><h2>' + esc(inf.w.name) + '</h2>' +
      '<p class="note">راتب شهري — بره حساب الأسبوع، ومش بيتأثر بأي يومية ولا شير. لو اشتغل يوم، اليومية بتتسجل من «اليوم» وبتتحسب في حساب الأسبوع لوحدها.</p>' +
      '<div class="weeknav"><button class="navbtn" data-act="mmonth" data-d="-1">‹</button>' +
      '<div class="weektitle"><b>' + esc(C.monthLabel(month)) + '</b></div>' +
      '<button class="navbtn" data-act="mmonth" data-d="1">›</button></div>' +
      '<div class="monbox">' +
      '<div class="gline"><span>راتب الشهر</span><b>' + money(inf.amount) + '</b></div>' +
      (inf.carriedIn > 0
        ? '<div class="gline"><span>مرحّل له من شهور فاتت</span><b>+ ' + money(inf.carriedIn) + '</b></div>'
        : (inf.carriedIn < 0 ? '<div class="gline"><span>مرحّل عليه (خد أكتر من راتبه)</span><b>− ' + money(-inf.carriedIn) + '</b></div>' : '')) +
      '<div class="gline"><span>المستحق للشهر</span><b>' + money(C.R(inf.amount + inf.carriedIn)) + '</b></div>' +
      '<div class="gline"><span>المدفوع' + (inf.pays.length ? ' (' + inf.pays.length + ' دفعة)' : '') + '</span><b>' + money(inf.paid) + '</b></div>' +
      (inf.loanMonth ? '<div class="gline"><span>خصم سلفة الشهر</span><b>− ' + money(inf.loanMonth) + '</b></div>' : '') +
      '<div class="gline total"><span>الباقي' + (inf.left >= 0 ? ' له' : ' عليه') + '</span><b>' + money(Math.abs(inf.left)) + '</b></div></div>' +
      '<div class="stblock">' + paysHtml + '</div>' +
      '<button class="btn primary wide" data-act="mpay">＋ سجّل دفعة</button>' +
      /* سلفة الشهري: رصيد قائم لوحده — مش مدموج مع باقي الشهر */
      '<div class="card loanbox" style="margin-top:10px"><div class="loanrow"><b>سلفة</b><b>الرصيد ' + money(inf.loanBal.remaining) + '</b></div>' +
      '<div class="loansub">أصلها ' + money(inf.loanBal.total) + ' · اتخصم منها ' + money(inf.loanBal.deducted) + '</div>' +
      '<div class="loanin"><input id="mlo-amount" type="number" inputmode="decimal" placeholder="خصم من السلفة الشهر ده">' +
      '<button class="btn ghost" data-act="mloan-deduct">اخصم</button></div>' +
      '<div class="loanactions"><button class="btn small" data-act="loan-new" data-id="' + wid + '">＋ سلفة جديدة</button>' +
      '<button class="btn small" data-act="loans">سجل السلف</button></div></div>' +
      '<button class="btn wide" data-act="edit" data-id="' + wid + '">تعديل الراتب</button>' +
      '<div class="sheet-actions"><button class="btn" data-act="close">قفل</button></div></div>';
    openModal(html);
  }
  function openMonthlyPay() {
    var wid = S.monthWid;
    var month = S.month || C.monthOf(S.date);
    var inf = monthlyInfo(wid, month);
    if (!inf.w) return;
    openModal('<div class="sheet"><h2>دفعة — ' + esc(inf.w.name) + '</h2>' +
      '<p class="note">' + esc(C.monthLabel(month)) + ' · الباقي ' + money(inf.left) + '</p>' +
      '<label class="fl">المبلغ<input id="mp-amount" type="number" inputmode="decimal" value="' + (inf.left > 0 ? inf.left : '') + '" placeholder="1000"></label>' +
      '<div class="quick">' + [500, 1000, 1500, 2000].map(function (v) { return '<button class="chip" data-act="mpay-quick" data-v="' + v + '">' + v + '</button>'; }).join('') + '</div>' +
      '<label class="fl">تاريخ الدفعة<input id="mp-date" type="date" value="' + formDate() + '"></label>' +
      '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button>' +
      '<button class="btn primary" data-act="save-mpay">حفظ الدفعة</button></div></div>');
    setTimeout(function () { var el = document.getElementById('mp-amount'); if (el) el.focus(); }, 60);
  }

  /* ---------- إضافة عامل في ثلاث خانات ---------- */
  /* القسم بيحدّد الدور الغالب، والدور بيحدّد سعر المتر */
  function sectionDefaultRole() {
    var cnt = {};
    DB.workers.forEach(function (w) {
      if ((w.defPlace || 'tile') !== 'tile' || w.active === false) return;
      var r = (w.defRole === 'gali' || w.defRole === 'taneem') ? 'mokashta' : w.defRole;
      if (!r) return;
      cnt[r] = (cnt[r] || 0) + 1;
    });
    var best = 'mokashta', n = -1;
    Object.keys(cnt).forEach(function (k) { if (cnt[k] > n) { n = cnt[k]; best = k; } });
    return best;
  }
  function lastInterlockDaily() {
    var v = 300;
    DB.workers.forEach(function (w) {
      if (w.defPlace === 'interlock' && w.payType === 'daily' && Number(w.rate) > 0) v = Number(w.rate);
    });
    return v;
  }
  /* رقم كبير + أزرار زيادة سريعة: الرقم اللي بيتكتب كل يوم */
  function bigNum(id, label, value, unit, note) {
    return '<div class="bignumwrap"><label class="lbl" for="' + id + '">' + esc(label) + '</label>' +
      '<div class="bignumrow"><input id="' + id + '" class="bignum" type="number" inputmode="decimal" value="' + num(value) + '" placeholder="0">' +
      (unit ? '<span class="unit2">' + esc(unit) + '</span>' : '') + '</div>' +
      '<div class="quickadds">' +
      [10, 50, 100].map(function (n) { return '<button class="qbtn" data-act="qadd" data-t="' + id + '" data-v="' + n + '">+' + n + '</button>'; }).join('') +
      '<button class="qbtn" data-act="qadd" data-t="' + id + '" data-v="c">مسح</button></div>' +
      (note ? '<p class="note">' + note + '</p>' : '') + '</div>';
  }
  function openQuickWorker(draft) {
    var q = draft || null;
    var p = (q && q.place) || 'tile';
    var rates = C.defaultRates(DB, weekOfDate());
    var role = (q && q.role) || sectionDefaultRole();
    var pay = (q && q.pay) || (p === 'truck' ? 'daily' : 'share');
    var wage = (q && q.wage !== undefined && q.wage !== '') ? q.wage
      : (p === 'truck' ? rates.truck.driver : lastInterlockDaily());
    var name = (q && q.name) || '';
    S.q = { place: p, role: role, pay: pay, wage: wage, name: name, crewId: (q && q.crewId !== undefined) ? q.crewId : null };
    var moneyBlock = '';
    if (p === 'tile') {
      moneyBlock = '<label class="fl">دوره في البلاط (وسعر المتر)<select id="q-role">' +
        WORKER_ROLES.map(function (r) {
          var ex = r.id === 'mokashta'
            ? (' · جلي ' + fmt(rates.tile.gali) + ' / تنعيم ' + fmt(rates.tile.taneem))
            : (' · ' + fmt(rates.tile[r.id]) + ' ج/م');
          return '<option value="' + r.id + '"' + (r.id === role ? ' selected' : '') + '>' + r.name + ex + '</option>';
        }).join('') + '</select>' +
        '<p class="note">أجرته = الأمتار × سعر المتر، والأمتار بتتسجل كل يوم من شاشة اليوم.</p>';
    } else if (p === 'interlock') {
      moneyBlock = '<div class="fl"><span class="lbl">بياخد فلوسه إزاي؟</span><div class="chips">' +
        '<button class="chip big' + (pay !== 'daily' ? ' on' : '') + '" data-act="q-pay" data-v="share">شير من الباقي</button>' +
        '<button class="chip big' + (pay === 'daily' ? ' on' : '') + '" data-act="q-pay" data-v="daily">يومية</button></div></div>' +
        (pay === 'daily' ? bigNum('q-wage', 'يوميته في اليوم', wage, 'ج', '')
          : '<p class="note">بياخد نصيبه من باقي الطقم يوم الحساب — مش محتاج رقم دلوقتي.</p>') +
        '<p class="note">من غير طقم: بتختار الطقم كل يوم من شاشة اليوم، والتطبيق يفتكر آخر طقم اشتغل فيه.</p>';
    } else if (p === 'monthly') {
      moneyBlock = bigNum('q-wage', 'راتبه في الشهر', wage, 'ج/شهر', 'الغفير ومدير العمال: راتب شهري ودفعات، وبره حساب الأسبوع.');
    } else {
      moneyBlock = '<div class="fl"><span class="lbl">نوعه</span><div class="chips">' +
        '<button class="chip big' + (pay !== 'trip' ? ' on' : '') + '" data-act="q-pay" data-v="daily">سواق بيومية</button>' +
        '<button class="chip big' + (pay === 'trip' ? ' on' : '') + '" data-act="q-pay" data-v="trip">عامل بالنقلة</button></div></div>' +
        (pay === 'trip' ? '<p class="note">أجرته من النقلات اللي بيتسجل فيها — مش محتاج رقم دلوقتي.</p>'
          : bigNum('q-wage', 'يوميته في اليوم', wage, 'ج', 'سعر السواق في الإعدادات ' + fmt(rates.truck.driver) + ' ج.'));
    }
    var html = '<div class="sheet quick"><h2>عامل جديد</h2>' +
      '<label class="fl">الاسم<input id="q-name" value="' + esc(name) + '" placeholder="اسم العامل" autocomplete="off"></label>' +
      '<div class="fl"><span class="lbl">بيشتغل أساسًا فين؟</span><div class="placepick">' +
      ['tile', 'interlock', 'truck', 'monthly'].map(function (x) {
        return '<button class="pk' + (x === p ? ' on' : '') + '" data-act="q-place" data-v="' + x + '">' + (x === 'monthly' ? 'شهري' : PLACE[x]) + '</button>';
      }).join('') + '</div></div>' + moneyBlock +
      (p === 'interlock' ? '<div class="fl"><span class="lbl">الطقم</span><div class="chips">' +
        (DB.settings.crews || []).map(function (c) {
          return '<button class="chip' + (c.id === S.q.crewId ? ' on' : '') + '" data-act="q-crew" data-v="' + c.id + '">' + esc(c.name) + '</button>';
        }).join('') +
        '<button class="chip' + (!S.q.crewId ? ' on' : '') + '" data-act="q-crew" data-v="">بدون طقم</button>' +
        '</div></div>' : '') +
      '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button>' +
      '<button class="btn primary" data-act="save-quick">حفظ العامل</button></div>' +
      '<button class="linkbtn" data-act="new-full">محتاج تفاصيل أكتر (طقم، شير بنسبة، يخدم مين) ›</button></div>';
    openModal(html);
    setTimeout(function () { var el = document.getElementById('q-name'); if (el && !name) el.focus(); }, 80);
  }
  function readQuick() {
    var q = S.q || {};
    var nEl = document.getElementById('q-name');
    var rEl = document.getElementById('q-role');
    var wEl = document.getElementById('q-wage');
    if (nEl) q.name = nEl.value;
    if (rEl) q.role = rEl.value;
    if (wEl) q.wage = wEl.value;
    S.q = q;
    return q;
  }
  function saveQuickWorker() {
    var q = readQuick();
    var name = String(q.name || '').trim();
    if (!name) { alert('اكتب اسم العامل'); return; }
    var p = q.place || 'tile';
    var w = { id: uid('w'), name: name, active: true, defPlace: p, defRole: null, payType: 'metre',
              rate: '', rateFrom: C.todayStr(), crewId: q.crewId || null, shareType: 'pct', shareValue: '',
              servesId: '', chargeTo: '' };
    if (p === 'tile') {
      w.defRole = q.role || sectionDefaultRole();
    } else if (p === 'interlock') {
      w.payType = q.pay === 'daily' ? 'daily' : 'share';
      if (w.payType === 'daily') w.rate = Number(q.wage) > 0 ? Number(q.wage) : lastInterlockDaily();
    } else if (p === 'monthly') {
      w.payType = 'monthly';
      w.salary = Number(q.wage) > 0 ? Number(q.wage) : '';
      w.rate = '';
    } else {
      w.payType = q.pay === 'trip' ? 'trip' : 'daily';
    }
    DB.workers.push(w);
    save();
    S.q = null;
    closeModal();
    S.flash = 'اتضاف «' + name + '» — جاهز يتسجل من شاشة اليوم.';
    render();
  }

  function openWorkerForm(id, draft) {
    var w = draft || (id ? workerById(id) : null) ||
      { name: '', defPlace: 'tile', defRole: 'gali', payType: 'metre', rate: '', crewId: ((DB.settings.crews || [])[0] || {}).id,
        shareType: 'pct', shareValue: '', servesId: '', active: true };
    S.editing = id || null;
    S.isNew = !id;
    var p = w.defPlace || 'tile';
    var pt2 = w.payType === 'daily' || w.payType === 'covered' || w.payType === 'owner' ? w.payType : 'share';
    var rates = C.defaultRates(DB, weekOfDate());
    var crew = crewById(w.crewId);
    var sum = p === 'monthly' ? ('شهري — ' + (Number(w.salary) > 0 ? fmt(w.salary) + ' ج في الشهر' : 'اكتب راتبه'))
      : p === 'tile' ? ('عامل بلاط — ' + workerRoleName(w.defRole || 'mokashta'))
      : p === 'interlock' ? ('عضو ' + (crew ? crew.name : 'طقم') + ' — ' + (pt2 === 'daily' ? 'يومية' : pt2 === 'covered' ? 'بيتقاضى من المسؤول' : pt2 === 'owner' ? 'مسؤول الطقم' : 'شير من الباقي'))
      : ('العربية — ' + (w.payType === 'trip' ? 'عامل بالنقلة' : 'سواق بيومية ' + fmt(rates.truck.driver) + ' ج'));
    var servesCur = w.servesIds || (w.servesId ? [w.servesId] : []);

    var html = '<div class="sheet"><h2>' + (id ? 'تعديل عامل' : 'عامل جديد') + '</h2>' +
      '<label class="fl">الاسم<input id="f-name" value="' + esc(w.name) + '" placeholder="اسم العامل"></label>' +
      '<div class="fl"><span class="lbl">بيشتغل أساسًا فين؟</span><div class="chips">' +
      ['tile', 'interlock', 'truck', 'monthly'].map(function (x) {
        return '<button class="chip' + (x === p ? ' on' : '') + '" data-act="f-place" data-v="' + x + '">' + PLACE[x] + '</button>';
      }).join('') + '</div></div>' +
      '<p class="note">الاختيار ده بيفتح خانات القسم بس، وتقدر تسجّله في أي قسم في أي يوم من شاشة اليوم.</p>' +
      '<p class="sumline">هيتحفظ كـ: <b>' + esc(sum) + '</b></p>';

    /* البلاط */
    html += '<div class="secbox' + (p === 'tile' ? '' : ' hidden') + '">' +
      '<p class="lbl2">مصنع البلاط</p>' +
      '<div class="fl"><span class="lbl">دوره في البلاط</span><div class="chips">' +
      WORKER_ROLES.map(function (r) { var cur = (w.defRole === 'gali' || w.defRole === 'taneem') ? 'mokashta' : w.defRole; return '<button class="chip' + (r.id === cur ? ' on' : '') + '" data-act="f-role" data-v="' + r.id + '">' + r.name + '</button>'; }).join('') +
      '</div></div>' +
      (((w.defRole === 'gali' || w.defRole === 'taneem') ? 'mokashta' : w.defRole) === 'ardiya'
        ? '<div class="fl"><span class="lbl">بيخدم صانع مين؟ (تقدر تختار أكتر من واحد)</span><div class="chips">' +
          DB.workers.filter(function (x) {
            return x.id !== id && (x.defPlace || 'tile') === 'tile' && (x.defRole || '') !== 'ardiya';
          }).map(function (x) {
            return '<button class="chip' + (servesCur.indexOf(x.id) !== -1 ? ' on' : '') + '" data-act="f-serves" data-v="' + x.id + '">' + esc(x.name) + '</button>';
          }).join('') + '</div>' +
          '<p class="note">لو بيخدم صانعين: بيتحسب مع كل واحد بأمتار سطره، وسطره بيتضاف لوحده في شاشة اليوم.</p></div>'
        : '') +
      '<p class="note">أجرته = أمتار اليوم × سعر المتر. أمتار كل يوم بتتسجل من شاشة اليوم.</p></div>';

    /* الانترلوك */
    html += '<div class="secbox' + (p === 'interlock' ? '' : ' hidden') + '">' +
      '<p class="lbl2">مصنع الانترلوك</p>' +
      '<div class="fl"><span class="lbl">الطقم</span><div class="chips">' +
      (DB.settings.crews || []).map(function (c) { return '<button class="chip' + (c.id === w.crewId ? ' on' : '') + '" data-act="f-crew" data-v="' + c.id + '">' + esc(c.name) + '</button>'; }).join('') +
      '<button class="chip' + (!w.crewId ? ' on' : '') + '" data-act="f-crew" data-v="">بدون طقم</button>' +
      '</div></div>' +
      '<div class="fl"><span class="lbl">طريقة حسابه</span><div class="chips">' +
      '<button class="chip' + (pt2 === 'share' ? ' on' : '') + '" data-act="f-pay" data-v="share">شير من الباقي</button>' +
      '<button class="chip' + (pt2 === 'daily' ? ' on' : '') + '" data-act="f-pay" data-v="daily">يومية</button>' +
      '<button class="chip' + (pt2 === 'covered' ? ' on' : '') + '" data-act="f-pay" data-v="covered">بيتقاضى من المسؤول</button>' +
      '<button class="chip' + (pt2 === 'owner' ? ' on' : '') + '" data-act="f-pay" data-v="owner">مسؤول الطقم</button>' +
      '</div></div>' +
      (pt2 === 'daily'
        ? '<label class="fl">يوميته في اليوم<input id="f-daywage" type="number" inputmode="decimal" value="' + num(w.rate) + '" placeholder="350"></label>' +
          '<div class="fl"><span class="lbl">يوميته بتتحمّل على</span><div class="chips">' +
          (DB.settings.crews || []).map(function (c) {
            return '<button class="chip' + (w.chargeTo === c.id ? ' on' : '') + '" data-act="f-charge" data-v="' + c.id + '">' + esc(c.name) + '</button>';
          }).join('') +
          '<button class="chip' + (w.chargeTo === 'factory' ? ' on' : '') + '" data-act="f-charge" data-v="factory">على المصنع</button>' +
          '</div></div>'
        : '') +
      (pt2 === 'share'
        ? '<div class="fl"><span class="lbl">الشير</span><div class="chips">' +
          '<button class="chip' + (w.shareType !== 'amount' ? ' on' : '') + '" data-act="f-sharetype" data-v="pct">نسبة %</button>' +
          '<button class="chip' + (w.shareType === 'amount' ? ' on' : '') + '" data-act="f-sharetype" data-v="amount">مبلغ ثابت</button>' +
          '</div></div>' +
          '<label class="fl">قيمة الشير (فاضي = بالتساوي)<input id="f-shareval" type="number" inputmode="decimal" value="' + num(w.shareValue) + '"></label>'
        : '') +
      '<p class="note">' + (pt2 === 'daily' ? 'بياخد يومية ثابتة على كل يوم اشتغل فيه.'
        : pt2 === 'owner' ? 'مسؤول الطقم بياخد الباقي بعد اليوميات وعمال بره، ويقسمه بنفسه.'
        : pt2 === 'covered' ? 'بيتقاضى من مسؤول الطقم — مش داخل في حساب المصنع.'
        : 'بياخد نصيب من الباقي بعد اليوميات وعمال بره.') + '</p></div>';

    /* العربية */
    html += '<div class="secbox' + (p === 'truck' ? '' : ' hidden') + '">' +
      '<p class="lbl2">العربية</p>' +
      '<div class="fl"><span class="lbl">نوعه</span><div class="chips">' +
      '<button class="chip' + (w.payType !== 'trip' ? ' on' : '') + '" data-act="f-truck" data-v="daily">سواق — يومية ' + fmt(rates.truck.driver) + ' ج</button>' +
      '<button class="chip' + (w.payType === 'trip' ? ' on' : '') + '" data-act="f-truck" data-v="trip">عامل — بالنقلة</button>' +
      '</div></div>' +
      '<p class="note">' + (w.payType === 'trip'
        ? 'العامل بيتحاسب على كل نقلة من «نقلات العربية» في شاشة اليوم، مش بيومية.'
        : 'السواق بياخد يومية ' + fmt(rates.truck.driver) + ' ج على كل يوم اشتغل فيه.') + '</p></div>';

    html += '<div class="secbox' + (p === 'monthly' ? '' : ' hidden') + '">' +
      '<p class="lbl2">راتب شهري</p>' +
      '<label class="fl">الراتب في الشهر<input id="f-salary" type="number" inputmode="decimal" value="' + num(w.salary) + '" placeholder="3000"></label>' +
      '<p class="note">الغفير ومدير العمال بره أجور الأسبوع: راتب شهري ودفعات. الدفعة بتتسجل من «الحساب» ← «الرواتب الشهرية».</p></div>';

    html += '<div class="secbox' + (p === 'interlock' || p === 'monthly' || (p === 'truck' && w.payType === 'trip') ? ' hidden' : '') + '">' +
      '<label class="fl">' + (p === 'truck' ? 'سعره الخاص في اليوم' : 'سعر متره') + ' (اختياري — فاضي = سعر القسم)<input id="f-rate" type="number" inputmode="decimal" value="' + num(w.rate) + '"></label></div>' +
      '<div class="sheet-actions">' +
      (id ? '<button class="btn danger" data-act="worker-off">' + (w.active === false ? 'رجّعه شغال' : 'إيقاف') + '</button>' : '') +
      '<button class="btn" data-act="close">إلغاء</button>' +
      '<button class="btn primary" data-act="save-worker">حفظ</button></div></div>';
    S.form = { defPlace: p, defRole: w.defRole, payType: w.payType, crewId: w.crewId, shareType: w.shareType || 'pct',
               truck: w.payType === 'trip' ? 'trip' : 'daily', servesId: w.servesId || '', servesIds: servesCur,
               shareValue: w.shareValue, rate: w.rate, salary: w.salary, chargeTo: w.chargeTo || '' };
    openModal(html);
  }

  function readForm() {
    var f = S.form || {};
    var g = function (id) { var el = document.getElementById(id); return el ? el.value : undefined; };
    return {
      name: (g('f-name') || '').trim(),
      defPlace: f.defPlace || 'tile',
      defRole: f.defRole || 'gali',
      payType: f.payType || 'metre',
      crewId: f.crewId || null,
      shareType: f.shareType || 'pct',
      shareValue: g('f-shareval') !== undefined ? g('f-shareval') : (f.shareValue || ''),
      servesIds: f.servesIds || (f.servesId ? [f.servesId] : []),
      salary: g('f-salary') !== undefined ? g('f-salary') : (f.salary === undefined ? '' : f.salary),
      rate: (f.defPlace === 'interlock')
        ? (g('f-daywage') !== undefined ? g('f-daywage') : (f.rate || ''))
        : (g('f-rate') !== undefined ? g('f-rate') : (f.rate || '')),
      active: true,
      chargeTo: f.chargeTo || ''
    };
  }

  function reopenForm() {
    var d = readForm();
    var id = S.editing;
    openWorkerForm(id, d);
  }

  function saveWorker() {
    var f = readForm();
    if (!f.name) { alert('اكتب اسم العامل'); return; }
    var w = S.editing ? workerById(S.editing) : { id: uid('w'), active: true, rateFrom: C.todayStr() };
    var prevRate = w.rate;
    w.name = f.name;
    w.defPlace = f.defPlace;
    w.defRole = f.defPlace === 'tile' ? f.defRole : null;
    if (f.defPlace === 'interlock') {
      var pt3 = ['daily', 'covered', 'owner'].indexOf(f.payType) !== -1 ? f.payType : 'share';
      var oldCrew = w.crewId;
      w.crewId = f.crewId; w.payType = pt3;
      w.shareType = f.shareType; w.shareValue = pt3 === 'share' ? f.shareValue : ''; w.servesId = '';
      w.chargeTo = pt3 === 'daily' ? (f.chargeTo || '') : '';
      (DB.settings.crews || []).forEach(function (c) {
        if (pt3 === 'owner' && c.id === w.crewId) c.ownerId = w.id;
        if (pt3 !== 'owner' && c.ownerId === w.id && (c.id === w.crewId || c.id === oldCrew)) c.ownerId = null;
      });
    } else if (f.defPlace === 'truck') {
      var newPay = f.payType === 'trip' ? 'trip' : 'daily';
      /* قبل ما نغيّر نوعه: نثبّت الأيام القديمة اللي اتسجلت بنوعه القديم عشان ما تتغيرش بعد كده */
      if (w.payType && w.payType !== newPay) stampTruckDays(w.id, w.payType);
      w.payType = newPay;
      w.crewId = null; w.shareValue = ''; w.servesId = '';
    } else if (f.defPlace === 'monthly') {
      w.payType = 'monthly'; w.crewId = null; w.shareValue = ''; w.servesIds = []; w.servesId = '';
      w.salary = f.salary;
    } else {
      w.payType = 'metre'; w.crewId = null; w.shareValue = '';
      w.servesIds = (f.defRole === 'ardiya') ? (f.servesIds || []) : [];
      w.servesId = w.servesIds[0] || '';
    }
    if (String(f.rate) !== String(prevRate === undefined ? '' : prevRate)) w.rateFrom = C.todayStr();
    w.rate = f.rate;
    if (!S.editing) DB.workers.push(w);
    save(); S.form = null; closeModal(); render();
  }

  /* ---------- شاشة الأسعار ---------- */
  function rateRow(label, key, unit, extra) {
    var since = rateSince(key);
    var val = currentRate(key);
    return '<div class="setrow"><label>' + label + '</label>' +
      '<input type="number" inputmode="decimal" data-act="rate" data-key="' + key + '" value="' + num(val) + '">' +
      '<span class="unit">' + unit + '</span></div>' +
      (since ? '<div class="since">آخر تغيير من أسبوع ' + esc(C.weekLabel(since)) + '</div>' : '') + (extra || '');
  }

  function pricesHTML() {
    var ws = weekOfDate();
    var rates = C.defaultRates(DB, ws);
    var html = '<section class="card"><header class="cardhead"><h2>أسعار البلاط</h2><span class="hint">ج للمتر</span></header>';
    TILE_ROLES.forEach(function (r) { html += rateRow(r.name, 'tile.' + r.id, 'ج/م'); });
    html += '<p class="note">أي رقم تغيّره بيتطبق من الأسبوع الحالي، والأسابيع اللي قبل كده تفضل بسعرها.</p></section>';

    html += '<section class="card"><header class="cardhead"><h2>الإنترلوك</h2><span class="hint">التخليع</span></header>' +
      '<div class="setrow"><label>يومية التخليع الافتراضية</label><input type="number" inputmode="decimal" data-act="set" data-k="takhleeRate" value="' + num(DB.settings.takhleeRate || 300) + '"><span class="unit">ج/يوم</span></div>' +
      '<div class="setrow"><label>يومية حر الافتراضية</label><input type="number" inputmode="decimal" data-act="set" data-k="freeDayRate" value="' + num(DB.settings.freeDayRate || 300) + '"><span class="unit">ج/يوم</span></div>' +
      '<p class="note">التخليع شغل إنترلوك: بيتخصم من إجمالي الطقم زي اليوميات، ومفيش أمتار في يومه. الرقم ده افتراضي — وتقدر تغيّره لليوم نفسه من شاشة اليوم.</p></section>';

    html += '<section class="card"><header class="cardhead"><h2>العربية</h2></header>' +
      rateRow('يومية السواق', 'truck.driver', 'ج/يوم') +
      rateRow('أجرة النقلة (للعامل)', 'truck.trip', 'ج/نقلة') +
      '<p class="note">السواق بيومية، وعامل العربية بالنقلة. أجرة النقلة دي الافتراضية، وتقدر تغيّرها لكل نقلة لوحدها من شاشة اليوم.</p></section>';

    html += '<section class="card"><header class="cardhead"><h2>حساب الطقم</h2></header>' +
      '<p class="note">إجمالي الطقم (أمتار × سعر المتر) ناقص يوميات اللي على يومية، وناقص عمال اليوم اللي اشتغلوا مع الطقم من بره = الباقي.<br>' +
      'الباقي بيروح لمسؤول الطقم لو مفيش حد على شير، أو بيتقسم على اللي على شير (بالتساوي لو مفيش نسبة مكتوبة).<br>' +
      'نوع حساب كل عضو (يومية / شير / بيتقاضى من المسؤول / مسؤول الطقم) بيتحدد مرة واحدة من شاشة العمال.</p></section>';
    return html;
  }

  function crewsHTML() {
    var html = '<section class="card"><header class="cardhead"><h2>أطقم الانترلوك</h2><span class="hint">سعر المتر لكل طقم</span></header>';
    (DB.settings.crews || []).forEach(function (c) {
      html += '<div class="setrow"><input class="cname" data-act="crew-name" data-id="' + c.id + '" value="' + esc(c.name) + '">' +
        '<button class="del" data-act="crew-del" data-id="' + c.id + '">حذف الطقم</button></div>' +
        (c.products || []).map(function (pr) {
          var pk = 'product.' + c.id + '.' + pr.id;
          return '<div class="prodrow"><input class="pname2" data-act="prod-name" data-crew="' + c.id + '" data-prod="' + pr.id + '" value="' + esc(pr.name) + '">' +
            '<input type="number" inputmode="decimal" data-act="rate" data-key="' + pk + '" value="' + num(currentRate(pk)) + '"><span class="unit">ج/م</span>' +
            '<button class="del" data-act="prod-del" data-crew="' + c.id + '" data-prod="' + pr.id + '">حذف</button></div>' +
            (rateSince(pk) ? '<div class="since">آخر تغيير من أسبوع ' + esc(C.weekLabel(rateSince(pk))) + '</div>' : '');
        }).join('') +
        '<button class="btn small" data-act="prod-add" data-crew="' + c.id + '">＋ منتج جديد للطقم</button>' +
        '<div class="setrow ownerrow"><label>مسؤول الطقم</label><select data-act="crew-owner" data-id="' + c.id + '">' +
        '<option value="">— محدّدش —</option>' +
        DB.workers.filter(function (x) { return (x.crewId === c.id || x.payType === 'owner'); }).map(function (x) {
          return '<option value="' + x.id + '"' + (x.id === c.ownerId ? ' selected' : '') + '>' + esc(x.name) + '</option>';
        }).join('') + '</select></div>';
    });
    html += '<button class="btn wide" data-act="crew-add">＋ طقم جديد</button>' +
      '<p class="note">اسم الطقم وسعر متر كل منتج، والمسؤول اللي بياخد الباقي بعد اليوميات.</p></section>';
    return html;
  }

  /* ---------- الإعدادات ---------- */
  function cloudBackup() {
    try {
      var bk = JSON.parse(localStorage.getItem((window.Cloud && window.Cloud.backupKey) || 'agoor_cloud_backup') || 'null');
      return (bk && bk.data) ? bk : null;
    } catch (e) { return null; }
  }

  function cloudCard() {
    var cl = window.Cloud;
    if (DEMO) {
      return '<section class="card"><header class="cardhead"><h2>السحابة</h2><span class="hint">نسخة تجريبية</span></header>' +
        '<p class="note">دي نسخة تجريبية للتجربة بس: مفيش مزامنة ومفيش أي كتابة على حسابك. البيانات هنا بتتخزن على الجهاز لوحده.</p></section>';
    }
    var html = '<section class="card"><header class="cardhead"><h2>السحابة</h2><span class="hint">' + esc(cl ? cl.statusText() : 'مش متاحة') + '</span></header>';
    if (!cl || !cl.state.configured) {
      html += '<p class="note">السحابة مش متظبطة على النسخة دي، والبيانات محفوظة على الموبايل بس. لو الموبايل باظ، النسخة الاحتياطية هي اللي ترجّعها.</p></section>';
      return html;
    }
    if (!cl.state.user) {
      var savedEmail = (cl.meta && cl.meta().email) || '';
      html += '<p class="note">اكتب الإيميل والكود اللي وصلكم، والبيانات هتتزامن مع السحابة وتبان على أي جهاز تاني بنفس الحساب. الكود مش بيتحفظ على الجهاز — الجهاز بيفضل داخل بعد أول مرة.</p>' +
        '<label class="fl">الإيميل<input id="cl-email" type="email" inputmode="email" dir="ltr" value="' + esc(savedEmail) + '" placeholder="agoor@..."></label>' +
        '<label class="fl">الكود<input id="cl-code" type="password" placeholder="الكود"></label>' +
        '<button class="btn wide primary" data-act="cloud-login">دخول</button></section>';
      return html;
    }
    html += '<p class="note">متصل بالسحابة. أي تعديل بيطلع لوحده أول ما يكون فيه نت.</p>' +
      '<button class="btn wide" data-act="cloud-sync">زامن دلوقتي</button>' +
      (function () {
        var bk = cloudBackup();
        if (!bk) return '';
        return '<button class="btn wide" data-act="cloud-restore">استرجاع نسخة الجهاز قبل آخر سحب</button>' +
          '<p class="note">آخر مرة السحابة كانت أحدث، اتسجلت نسخة من اللي كان على الجهاز (' + esc(new Date(bk.at).toLocaleString('ar-EG')) + '). لو السحب شال شغل لسه مسجّل هنا، الزرار ده يرجّعه.</p>';
      })() +
      '<div class="sep"></div>' +
      '<p class="lbl2">تغيير كود الدخول</p>' +
      '<label class="fl">الكود الحالي<input id="cl-cur" type="password"></label>' +
      '<label class="fl">الكود الجديد (٦ حروف على الأقل)<input id="cl-new" type="password"></label>' +
      '<label class="fl">الكود الجديد تاني<input id="cl-new2" type="password"></label>' +
      '<button class="btn wide primary" data-act="cloud-changepass">غيّر الكود</button>' +
      '<button class="btn wide" data-act="cloud-logout">خروج من السحابة</button></section>';
    return html;
  }

  function setMenuRow(v, title, hint) {
    return '<button class="menurow" data-act="set-sub" data-v="' + v + '">' +
      '<span class="mt">' + esc(title) + '</span><span class="mh">' + esc(hint) + '</span><span class="chev">‹</span></button>';
  }

  function factoryHTML() {
    var s = DB.settings;
    return '<section class="card"><header class="cardhead"><h2>بيانات المصنع</h2></header>' +
      '<label class="fl">اسم المصنع (زي ما يطلع في الطباعة)<input data-act="set" data-k="factoryName" value="' + esc(s.factoryName) + '"></label>' +
      '<label class="fl">السطر تحت الاسم<input data-act="set" data-k="tagline" value="' + esc(s.tagline || '') + '"></label>' +
      '<label class="fl">تليفون ١<input data-act="set" data-k="phone1" value="' + esc(s.phone1 || '') + '" inputmode="tel"></label>' +
      '<label class="fl">تليفون ٢<input data-act="set" data-k="phone2" value="' + esc(s.phone2 || '') + '" inputmode="tel"></label>' +
      '<p class="note">الاسم والتليفونات دي هي اللي بتطلع في ترويسة كشف الطباعة.</p></section>';
  }

  function extrasHTML() {
    var s = DB.settings;
    var html = '<section class="card"><header class="cardhead"><h2>أسماء البنود الإضافية</h2></header>';
    (s.extraNames || []).forEach(function (n, i) {
      html += '<div class="setrow"><input data-act="extra-name" data-i="' + i + '" value="' + esc(n) + '">' +
        '<button class="del" data-act="extra-name-del" data-i="' + i + '">حذف</button></div>';
    });
    html += '<button class="btn wide" data-act="extra-name-add">＋ اسم جديد</button>' +
      '<p class="note">دي أسماء جاهزة تختار منها لما تضيف بند إضافي. وتقدر تكتب اسم جديد وقتها.</p></section>';
    return html;
  }

  function monthlyWorkers() {
    return (DB.workers || []).filter(function (w) {
      return (w.payType === 'monthly' || w.defPlace === 'monthly') && w.active !== false;
    }).sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
  }

  /* الرواتب الشهرية: الاسم والمبلغ من هنا، والدفعات والباقي في «الحساب» */
  function monthlyHTML() {
    var list = monthlyWorkers();
    var month = C.monthOf(S.date);
    var html = '<section class="card"><header class="cardhead"><h2>الرواتب الشهرية</h2><span class="hint">' + list.length + ' شخص</span></header>';
    if (!list.length) html += '<p class="empty">لسه مفيش حد براتب شهري. ضيف الغفير أو مدير العمال من تحت.</p>';
    list.forEach(function (w) {
      var inf = monthlyInfo(w.id, month);
      html += '<div class="monrow2">' +
        '<input class="monname" data-act="mon-name" data-id="' + w.id + '" value="' + esc(w.name) + '" placeholder="الاسم">' +
        '<input class="monamt" type="number" inputmode="decimal" data-act="mon-amount" data-id="' + w.id + '" value="' + num(C.salaryAt(DB, w, month)) + '" placeholder="3000">' +
        '<button class="del" data-act="mon-del" data-id="' + w.id + '">حذف</button></div>' +
        '<p class="note monhint">' + esc(C.monthLabel(month)) + ' · مدفوع ' + fmt(inf.paid) + ' من ' + fmt(inf.amount) + ' · الباقي ' + fmt(inf.left) + ' ج — الدفعات بتتسجّل من «الحساب».</p>';
    });
    html += '<div class="sep"></div><p class="lbl2">＋ ضيف شخص براتب شهري</p>' +
      '<div class="monrow2"><input id="mon-new-name" class="monname" placeholder="الاسم (الغفير، مدير العمال)">' +
      '<input id="mon-new-amount" class="monamt" type="number" inputmode="decimal" placeholder="3000"></div>' +
      '<button class="btn wide primary" data-act="mon-add">ضيف</button>' +
      '<p class="note">المبلغ اللي هنا هو نفسه اللي في «الحساب ← الرواتب الشهرية». تغيير المبلغ بيسري من الأسبوع الحالي، والأسابيع اللي فاتت ما بتتغيّرش.</p></section>';
    return html;
  }

  function backupHTML() {
    return '<section class="card"><header class="cardhead"><h2>النسخ الاحتياطي</h2></header>' +
      '<p class="note">البيانات متخزنة على الموبايل، وخد نسخة احتياطية كل فترة كاحتياطي تاني.</p>' +
      '<button class="btn wide" data-act="export">تصدير نسخة احتياطية</button>' +
      '<button class="btn wide" data-act="import">استيراد نسخة</button>' +
      '<button class="btn wide danger" data-act="clear">مسح كل البيانات</button></section>';
  }

  /* شريط الحفظ: بيوضّح إن فيه تعديل لسه ما اتحفظش، وبيأكد لما يتحفظ */
  function saveBarHTML() {
    var dirty = !!S.dirty;
    return '<div class="savebar ' + (dirty ? 'dirty' : 'saved') + '" id="savebar">' +
      '<span class="sv">' + (dirty ? 'فيه تعديل مش محفوظ' : 'كله محفوظ ✓') + '</span>' +
      '<button class="btn primary" data-act="set-save"' + (dirty ? '' : ' disabled') + '>حفظ</button></div>';
  }
  function setSaveState(mode) {
    var bar = document.getElementById('savebar');
    if (!bar) return;
    bar.className = 'savebar ' + mode;
    var sv = bar.querySelector('.sv');
    if (sv) sv.textContent = (mode === 'dirty') ? 'فيه تعديل مش محفوظ' : 'كله محفوظ ✓';
    var btn = bar.querySelector('[data-act="set-save"]');
    if (btn) btn.disabled = (mode !== 'dirty');
  }
  function markDirty() { if (!S.dirty) { S.dirty = true; setSaveState('dirty'); } }
  function markSaved() { S.dirty = false; setSaveState('saved'); }
  /* حفظ كل اللي في الصفحة الحالية — الزرار بيحفظ حتى لو الخانة ما اتغيّرتش */
  function collectSettings() {
    Array.prototype.forEach.call(main.querySelectorAll('input[data-act],select[data-act]'), function (el) {
      var act = el.dataset.act;
      if (act === 'rate') {
        if (String(el.value).trim() !== '') setRate(el.dataset.key, el.value, C.weekStartOf(C.todayStr()));
      } else if (act === 'set') { DB.settings[el.dataset.k] = el.value; }
      else if (act === 'crew-name') { var c = crewById(el.dataset.id); if (c) c.name = el.value; }
      else if (act === 'prod-name') {
        var pc = crewById(el.dataset.crew);
        var pr = pc && (pc.products || []).filter(function (x) { return x.id === el.dataset.prod; })[0];
        if (pr) pr.name = el.value;
      } else if (act === 'extra-name') { DB.settings.extraNames[Number(el.dataset.i)] = el.value; }
      else if (act === 'crew-owner') { var co = crewById(el.dataset.id); if (co) co.ownerId = el.value || null; }
      else if (act === 'mon-name') { var mwN = workerById(el.dataset.id); if (mwN) mwN.name = el.value; }
      else if (act === 'mon-amount') {
        var mwA = workerById(el.dataset.id);
        var mv = String(el.value).trim();
        if (mwA && mv !== '') { mwA.salary = Number(mv); setRate('salary.' + mwA.id, Number(mv), C.weekStartOf(C.todayStr())); }
      }
    });
    save();
  }

  function renderSettings() {
    var s = DB.settings;
    var sub = S.setSub || null;
    var html = '';
    if (S.flash) { html += '<div class="flash">' + esc(S.flash) + '</div>'; S.flash = null; }
    if (MIGRATE_FAIL) {
      html += '<section class="card warncard"><header class="cardhead"><h2>البيانات أحدث من التطبيق</h2></header>' +
        '<p>البيانات اللي على الجهاز معمولة بنسخة أحدث من التطبيق ده. مش هكتب فوقها ولا هعدّل فيها.<br>' +
        'نزّل نسخة احتياطية وحدّث التطبيق، وبعدها افتحه تاني.</p></section>';
    }
    /* شاشة فرعية: صفحة واحدة لكل حاجة */
    if (sub) {
      var titles = { prices: 'الأسعار', crews: 'الأطقم', monthly: 'الرواتب الشهرية', factory: 'بيانات المصنع', extras: 'أسماء البنود الإضافية', cloud: 'السحابة', backup: 'النسخ الاحتياطي' };
      html += '<div class="sethead"><button class="navbtn" data-act="set-back" title="رجوع">›</button>' +
        '<div class="weektitle"><b>' + esc(titles[sub] || 'الإعدادات') + '</b></div></div>';
      if (sub === 'prices') html += pricesHTML();
      else if (sub === 'crews') html += crewsHTML();
      else if (sub === 'factory') html += factoryHTML();
      else if (sub === 'extras') html += extrasHTML();
      else if (sub === 'monthly') html += monthlyHTML();
      else if (sub === 'cloud') html += cloudCard();
      else html += backupHTML();
      html += saveBarHTML();
      html += '<button class="btn wide" data-act="set-back">‹ رجوع للإعدادات</button><div class="spacer"></div>';
      main.innerHTML = html;
      return;
    }
    if (LAST_BACKUP) {
      html += '<section class="card"><header class="cardhead"><h2>نسخة أمان</h2></header>' +
        '<p class="note">قبل تحديث البيانات للنسخة الجديدة، أخدت نسخة من الشكل القديم وحفظتها على الجهاز.</p></section>';
    }
    var cl = window.Cloud;
    html += '<section class="card menu">' +
      setMenuRow('prices', 'الأسعار', 'البلاط · الإنترلوك والتخليع · العربية') +
      setMenuRow('crews', 'الأطقم', ((DB.settings.crews || []).length) + ' طقم · المنتجات والمسؤول') +
      setMenuRow('monthly', 'الرواتب الشهرية', monthlyWorkers().length + ' شخص · الراتب والدفعات') +
      setMenuRow('factory', 'بيانات المصنع', 'الاسم والتليفون اللي في الطباعة') +
      setMenuRow('extras', 'أسماء البنود الإضافية', ((s.extraNames || []).length) + ' اسم جاهز') +
      setMenuRow('cloud', 'السحابة', cl ? cl.statusText() : 'مش متاحة') +
      setMenuRow('backup', 'النسخ الاحتياطي', 'تصدير · استيراد · مسح') +
      '</section>';
    html += '<section class="card about"><h2>' + esc(s.factoryName) + '</h2>' +
      '<p>' + esc(s.tagline || '') + '</p>' +
      '<p class="muted">أجور الأسبوع من السبت للخميس، والتحصيل كل خميس.</p>' +
      '<p class="muted">التطبيق بيشتغل من غير نت. ضيفه للشاشة الرئيسية من قائمة المتصفح.</p>' +
      '<p class="muted">الإصدار ٢٫١</p></section><div class="spacer"></div>';
    main.innerHTML = html;
  }

  /* ---------- النوافذ ---------- */
  var modal = document.getElementById('modal');
  var modalCard = document.getElementById('modalCard');
  /* تاريخ أي حركة جديدة = النهاردة دايمًا (طلبه ٣٠ ديسمبر: «المفروض ينزل تاريخ اليوم اللي بعمل فيه الحركة») */
  function formDate() { return C.todayStr(); }

  function openModal(html) { modalCard.innerHTML = html; modal.classList.remove('hidden'); }
  function closeModal() {
    modal.classList.add('hidden'); modalCard.innerHTML = '';
    /* تعديل يوم من كشف العامل: بعد ما المحرر يقفل نرجع للكشف زي ما كان */
    var bk = S.stmtBack;
    if (bk) { S.stmtBack = null; S.date = bk.date; openWorkerStatement(bk.wid); }
  }

  function openAdvanceForm(nextWeek) {
    var list = activeWorkers().slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
    if (!list.length) { alert('ضيف العمال الأول.'); return; }
    /* اللي اتسجل في الفتحة دي — بيتعرض تحت عشان يتأكد قبل ما يقفل */
    S.advSession = (S.advSession || []).filter(function (id) {
      return (DB.advances || []).some(function (a) { return a.id === id; });
    });
    var saved = S.advSession.map(function (id) {
      return (DB.advances || []).filter(function (a) { return a.id === id; })[0];
    }).filter(Boolean);
    var savedSum = saved.reduce(function (x, a) { return x + Number(a.amount || 0); }, 0);
    var html = '<div class="sheet"><h2>مصاريف عامل</h2>' +
      '<label class="fl">العامل<select id="a-worker">' + optgroups(list, null, true) + '</select></label>' +
      '<label class="fl">المبلغ<input id="a-amount" type="number" inputmode="decimal" placeholder="200"></label>' +
      '<div class="quick">' + [100, 200, 300, 500, 600].map(function (v) { return '<button class="chip" data-act="quick" data-v="' + v + '">' + v + '</button>'; }).join('') + '</div>' +
      '<label class="fl check"><input type="checkbox" id="a-nextweek"' + (nextWeek ? ' checked' : '') + '> تخصم من الأسبوع الجاي (مصاريف يوم التحصيل)</label>' +
      (saved.length ? '<div class="savedlist"><div class="savedhead">اتسجل في الفتحة دي <b>' + money(savedSum) + '</b></div>' +
        saved.map(function (a) {
          var w = workerById(a.workerId);
          return '<div class="savedrow"><span class="en">' + esc(w ? w.name : '—') + '</span><b>' + money(a.amount) + '</b>' +
            '<button class="del" data-act="del-advance" data-id="' + a.id + '">حذف</button></div>';
        }).join('') + '</div>' : '') +
      '<div class="sheet-actions"><button class="btn primary" data-act="save-advance">حفظ وسجّل كمان</button>' +
      '<button class="btn" data-act="close">تم</button></div></div>';
    openModal(html);
    setTimeout(function () { var el = document.getElementById('a-amount'); if (el) el.focus(); }, 60);
  }

  /* عامل من بره الطقم — بيتخصم من الطقم (زي عبده منور) */
  function openOutsideForm() {
    var crewId = S.outCrew || '';
    var crew = crewById(crewId);
    var def = Number(DB.settings.takhleeRate || 300);
    openModal('<div class="sheet"><h2>عامل من بره</h2>' +
      '<p class="note">' + (crew ? esc(crew.name) : 'الطقم') + ' — المبلغ بيتخصم من حساب الطقم.</p>' +
      '<label class="fl">الاسم<input id="o-name" placeholder="اسم العامل"></label>' +
      '<label class="fl">المبلغ<input id="o-amount" type="number" inputmode="decimal" value="' + def + '"></label>' +
      '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button>' +
      '<button class="btn primary" data-act="save-outside">حفظ</button></div></div>');
    setTimeout(function () { var el = document.getElementById('o-name'); if (el) el.focus(); }, 60);
  }

  function openExtraForm(target, id) {
    var t = target || 'worker';
    var html = '<div class="sheet"><h2>بند إضافي</h2>' +
      '<div class="fl"><span class="lbl">على مين؟</span><div class="chips">' +
      '<button class="chip' + (t === 'worker' ? ' on' : '') + '" data-act="x-target" data-v="worker">عامل</button>' +
      '<button class="chip' + (t === 'crew' ? ' on' : '') + '" data-act="x-target" data-v="crew">طقم</button></div></div>';
    if (t === 'crew') {
      html += '<div class="fl"><span class="lbl">الطقم</span><div class="chips">' +
        (DB.settings.crews || []).map(function (c) { return '<button class="chip' + (c.id === id ? ' on' : '') + '" data-act="x-crew" data-v="' + c.id + '">' + esc(c.name) + '</button>'; }).join('') + '</div></div>';
    } else {
      html += '<label class="fl">العامل<select id="x-worker">' +
        optgroups(activeWorkers().slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); }), id, true) + '</select></label>';
    }
    html += '<div class="fl"><span class="lbl">اسم البند</span><div class="chips">' +
      (DB.settings.extraNames || []).map(function (n) { return '<button class="chip" data-act="x-label" data-v="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') + '</div></div>' +
      '<label class="fl">اسم البند (أو اكتب اسم جديد)<input id="x-label" placeholder="رص بلاطات"></label>' +
      '<label class="fl">المبلغ<input id="x-amount" type="number" inputmode="decimal" placeholder="1000"></label>' +
      '<div class="fl"><span class="lbl">زيادة ولا خصم؟</span><div class="chips">' +
      '<button class="chip on" data-act="x-sign" data-v="1">زيادة (+)</button>' +
      '<button class="chip" data-act="x-sign" data-v="-1">خصم (−)</button></div></div>' +
      '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button><button class="btn primary" data-act="save-extra">حفظ</button></div></div>';
    S.extra = { target: t, crewId: t === 'crew' ? (id || (DB.settings.crews[0] || {}).id) : null, sign: 1 };
    openModal(html);
  }

  function openFitemForm() {
    openModal('<div class="sheet"><h2>بند على المصنع</h2>' +
      '<label class="fl">اسم البند<input id="fi-label" placeholder="تكسير العلب"></label>' +
      '<label class="fl">المبلغ<input id="fi-amount" type="number" inputmode="decimal" placeholder="400"></label>' +
      '<label class="fl">النوع<select id="fi-sign"><option value="-1">مصروف على المصنع (−)</option><option value="1">إيراد للمصنع (+)</option></select></label>' +
      '<p class="note">بيتحسب في إجمالي الأسبوع وبيطلع سطر في الطباعة، ومش بيتحسب على أي عامل ولا طقم.</p>' +
      '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button><button class="btn primary" data-act="save-fitem">حفظ</button></div></div>');
  }

  /* يومية حر: واحد مش تابع لأي قسم ولا طقم — مسجل أو اسم من بره */
  function openFreeDayForm(preW) {
    var cands = activeWorkers().slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
    var defAmt = Number(DB.settings.freeDayRate || 0) || 300;
    var preWk = preW ? workerById(preW) : null;
    if (preWk) defAmt = Number(C.crewWage(DB, preWk, weekOfDate()) || 0) || defAmt;
    S.freeW = preWk ? preW : null;
    openModal('<div class="sheet"><h2>يومية حر</h2>' +
      '<p class="note">لأي عامل في المصنع اشتغل النهاردة شغل مش على سطره — مقشطة، نزل بودرة، نضافة… أو واحد من بره. المبلغ بيتسجل على اليوم في حسابه.</p>' +
      '<label class="fl">عمل إيه النهاردة؟<input id="fd-note" placeholder="مقشطة / نزل بودرة / نضافة…"></label>' +
      '<label class="fl">العامل<div class="chips fdchips">' +
        cands.map(function (x) {
          return '<button class="chip' + (preWk && preWk.id === x.id ? ' on' : '') + '" data-act="fd-pick" data-w="' + x.id + '" data-v="' + C.crewWage(DB, x, weekOfDate()) + '">' + esc(x.name) + '</button>';
        }).join('') + '</div></label>' +
      '<label class="fl">أو اكتب اسم من بره<input id="fd-name" placeholder="اسم اللي اشتغل" value="' + (preWk ? esc(preWk.name) : '') + '"></label>' +
      '<label class="fl">المبلغ<input id="fd-amount" type="number" inputmode="decimal" value="' + defAmt + '"></label>' +
      '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button>' +
      '<button class="btn primary" data-act="save-freeday">سجّل</button></div></div>');
    setTimeout(function () { var el = document.getElementById('fd-note'); if (el) el.focus(); }, 60);
  }

  /* ---------- ضيف من قسم تاني: العامل ← المكان اللي اشتغل فيه ← التفاصيل ---------- */
  /* سطر شغل جديد للعامل في اليوم: لو نفس المكان ونفس الشغل بيتحدّث، غير كده بيتضاف سطر تاني */
  function addPlaceLine(wid, line) {
    var dd = dayData(S.date, true);
    dd.attendance = dd.attendance || {};
    dd.attendance[wid] = 'present';
    dd.entries = dd.entries || {};
    var e = dd.entries[wid];
    function samePlace(x, y) {
      if (!x || !y) return false;
      if (x.place !== y.place) return false;
      if (x.place === 'interlock') return (x.crewId || null) === (y.crewId || null);
      return true;
    }
    if (!e || !e.place) {
      var fresh = { place: line.place };
      if (line.crewId) fresh.crewId = line.crewId;
      if (line.rate !== undefined && line.rate !== null) fresh.rate = line.rate;
      if (line.pay) fresh.pay = line.pay;
      if (line.note) fresh.note = line.note;
      if (line.takhlee) fresh.takhlee = true;
      dd.entries[wid] = fresh;
      return fresh;
    }
    if (samePlace(e, line)) {
      if (line.rate !== undefined && line.rate !== null) e.rate = line.rate;
      if (line.note) e.note = line.note;
      if (line.pay) e.pay = line.pay;
      if (line.takhlee) e.takhlee = true;
      return e;
    }
    e.more = e.more || [];
    var ex = null;
    e.more.forEach(function (m) { if (!ex && samePlace(m, line)) ex = m; });
    if (ex) {
      if (line.rate !== undefined && line.rate !== null) ex.rate = line.rate;
      if (line.note) ex.note = line.note;
      if (line.takhlee) ex.takhlee = true;
      return ex;
    }
    var add = { place: line.place };
    if (line.crewId) add.crewId = line.crewId;
    if (line.rate !== undefined && line.rate !== null) add.rate = line.rate;
    if (line.pay) add.pay = line.pay;
    if (line.note) add.note = line.note;
    if (line.takhlee) add.takhlee = true;
    e.more.push(add);
    return add;
  }

  function otherPlaces() {
    return [['tile', 'بلاط'], ['mokashta', 'مقشطة'], ['interlock', 'إنترلوك'], ['truck', 'عربية'], ['daily', 'يومية حر']];
  }
  function pickSearchHtml() {
    return '<div class="searchrow"><input id="pick-q" data-act="picksearch" placeholder="دوّر على اسم"></div>';
  }
  /* تقسيمة الأطقم ليوم واحد — بنفس كود حساب الأسبوع بالظبط على بيانات اليوم بس */
  function dayCrewSplit() {
    var dd = {};
    dd[S.date] = DB.days[S.date] || {};
    var oneDay = {};
    Object.keys(DB).forEach(function (k) { oneDay[k] = DB[k]; });
    oneDay.days = dd;
    oneDay.oneoffs = (DB.oneoffs || []).filter(function (o) { return o.date === S.date; });
    oneDay.advances = [];
    var ws = C.weekStartOf(S.date);
    var wk;
    try { wk = C.computeWeek(oneDay, ws, { noCarry: true }); } catch (e) { return null; }
    var out = {};
    Object.keys(wk.crews || {}).forEach(function (cid) {
      var c = wk.crews[cid];
      var byId = {};
      (c.shareLines || []).forEach(function (l) { byId[l.id] = Number(l.share || 0); });
      out[cid] = { byId: byId, total: Number(c.total || 0), remainder: Number(c.remainder || 0),
        outsideWages: Number(c.outsideWages || 0), dailyWages: Number(c.dailyWages || 0),
        ownerId: c.ownerId, ownerTake: Number(c.ownerTake || 0), dailyWages: Number(c.dailyWages || 0),
        outsideWages: Number(c.outsideWages || 0), metres: Number(c.metres || 0) };
      /* المسؤول بياخد الباقي: نصيبه لو الكود حسبه، وإلا الباقي بعد نصايب المشاركين */
      if (c.ownerId) {
        var ow0 = workerById(c.ownerId) || {};
        if ((ow0.payType || '') === 'owner') {
          var take0 = Number(c.ownerTake || 0);
          if (!take0) take0 = Number(c.diff || 0);
          if (take0 || !byId[c.ownerId]) byId[c.ownerId] = C.R(take0);
        }
      }
    });
    return out;
  }

  function openAddOtherSheet(crewId) {
    var cands = activeWorkers().slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
    if (!cands.length) { alert('مفيش عمال متسجلين.'); return; }
    var dd = DB.days[S.date] || {};
    var ents = dd.entries || {};
    openModal('<div class="sheet"><h2>ضيف من قسم تاني</h2>' +
      '<p class="note">اختار العامل، وبعدها هتختار هو اشتغل فين النهاردة. مفيش حاجة بتتسجل لوحدها.</p>' +
      pickSearchHtml() +
      '<div class="looselist">' + cands.map(function (x) {
        var own = crewById(x.crewId);
        var lbl = own ? own.name : (PLACE[x.defPlace] || 'من غير قسم');
        var e0 = ents[x.id];
        if (e0 && e0.place) lbl += ' · متسجل النهاردة ' + (PLACE[e0.place] || '');
        return '<button class="pick" data-act="add-other-pick" data-w="' + x.id + '"' + (crewId ? ' data-c="' + crewId + '"' : '') + '>' +
          '<span class="pn">' + esc(x.name) + '</span><span class="pa">' + esc(lbl) + '</span></button>';
      }).join('') + '</div>' +
      '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button></div></div>');
  }
  function openAddOtherPlace(wid, crewId) {
    var x = workerById(wid);
    if (!x) return;
    openModal('<div class="sheet"><h2>' + esc(x.name) + ' اشتغل فين؟</h2>' +
      '<p class="note">اختار المكان اللي اشتغل فيه النهاردة، وبعدها التفاصيل. سطوره بتتجمع تحت اسمه في قسمه.</p>' +
      '<div class="chips places">' + otherPlaces().map(function (o) {
        return '<button class="chip" data-act="add-other-place" data-w="' + wid + '" data-p="' + o[0] + '"' + (crewId ? ' data-c="' + crewId + '"' : '') + '>' + o[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button></div></div>');
  }
  function openAddOtherRole(wid, crewId) {
    var x = workerById(wid);
    if (!x) return;
    var defR = ['bresta', 'makana', 'ardiya', 'gali', 'taneem'].indexOf(x.defRole) !== -1 ? x.defRole : 'gali';
    openModal('<div class="sheet"><h2>' + esc(x.name) + ' في البلاط</h2>' +
      '<p class="note">دوره إيه النهاردة؟ وبعدها تكتب الأمتار.</p>' +
      '<div class="chips">' + ['bresta', 'makana', 'ardiya', 'gali'].map(function (r) {
        return '<button class="chip' + (r === defR ? ' on' : '') + '" data-act="add-other-role" data-w="' + wid + '" data-role="' + r + '"' + (crewId ? ' data-c="' + crewId + '"' : '') + '>' + (ROLE_NAME[r] || r) + '</button>';
      }).join('') + '</div>' +
      '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button></div></div>');
  }
  function addOtherToTile(wid, role, crewId) {
    var w = workerById(wid);
    if (!w) return;
    var dd = dayData(S.date, true);
    dd.attendance = dd.attendance || {};
    dd.attendance[wid] = 'present';
    dd.tileWork = dd.tileWork || [];
    var TILE_OK = ['bresta', 'makana', 'ardiya', 'gali', 'taneem'];
    var roleN = (role === 'mokashta') ? 'gali' : role;
    if (TILE_OK.indexOf(roleN) === -1) roleN = (TILE_OK.indexOf(w.defRole) !== -1 ? w.defRole : 'gali');
    var pr = C.payRole(roleN);
    var same = (dd.tileWork || []).filter(function (r) { return r.role === pr && (r.workers || []).indexOf(wid) !== -1; })[0];
    var recId;
    if (same) { recId = same.id; }
    else {
      var rec = { id: uid('tw'), role: pr, metres: 0, workers: [wid], split: 'half', stages: {}, other: true };
      dd.tileWork.push(rec);
      recId = rec.id;
    }
    save(); closeModal(); render();
    openTileSheet(recId, wid);
  }
  function otherConflict(wid, place, label) {
    var dd = DB.days[S.date] || {};
    var e0 = (dd.entries || {})[wid];
    if (!e0 || !e0.place || e0.place === place) return false;
    var w = workerById(wid) || {};
    S.otherApply = { wid: wid, place: place };
    openModal('<div class="sheet"><h2>' + esc(w.name || '') + '</h2>' +
      '<p class="note">متسجل النهاردة «' + esc(PLACE[e0.place] || e0.place) + '». اليوم الأساسي بيتسجل في مكان واحد — تحب أغيّره لـ«' + esc(label) + '»؟ النقلات وأمتار البلاط بتفضل زي ما هي.</p>' +
      '<div class="sheet-actions"><button class="btn" data-act="close">سيب زي ما هو</button>' +
      '<button class="btn primary" data-act="other-apply">غيّر</button></div></div>');
    return true;
  }
  function applyCrewDay(wid, cid) {
    var w = workerById(wid), cc = crewById(cid);
    if (!w || !cc) return;
    var line = { place: 'interlock', crewId: cid };
    if (w.payType === 'daily') line.rate = C.crewWage(DB, w, weekOfDate());
    addPlaceLine(wid, line);
    S.flash = 'اتسجل ' + w.name + ' على ' + cc.name + ' ✓';
    save(); closeModal(); render();
  }
  function addOtherToTruck(wid) {
    var w = workerById(wid);
    if (!w) return;
    var dd = dayData(S.date, true);
    dd.attendance = dd.attendance || {};
    dd.attendance[wid] = 'present';
    dd.entries = dd.entries || {};
    var e = dd.entries[wid] || {};
    if (!e.place) { e.place = 'truck'; e.pay = 'trip'; }
    dd.entries[wid] = e;
    dd.trips = dd.trips || [];
    var tr = { id: uid('t'), amount: Number((C.defaultRates(DB, weekOfDate()).truck || {}).trip || 0), workerIds: [wid] };
    dd.trips.push(tr);
    save(); closeModal(); render();
    openTripSheet(tr.id);
  }

  function openAdvanceEdit(wid) {
    var w = workerById(wid) || {};
    var list = (DB.advances || []).filter(function (a) { return a.date === S.date && a.workerId === wid; });
    if (!list.length) { alert('مفيش مصاريف على ' + (w.name || 'العامل') + ' النهاردة.'); return; }
    var sum = list.reduce(function (x, a) { return x + Number(a.amount || 0); }, 0);
    openModal('<div class="sheet"><h2>مصاريف ' + esc(w.name || '') + '</h2>' +
      '<p class="note">اللي خده النهاردة: ' + money(sum) + '. عدّل المبلغ أو اشيله خالص.</p>' +
      '<label class="fl">المبلغ<input id="adv-amount" type="number" inputmode="decimal" value="' + num(sum) + '"></label>' +
      '<div class="sheet-actions"><button class="btn danger" data-act="adv-del" data-w="' + wid + '">شيل المصاريف</button>' +
      '<button class="btn" data-act="close">إلغاء</button>' +
      '<button class="btn primary" data-act="adv-save" data-w="' + wid + '">حفظ</button></div></div>');
    setTimeout(function () { var el = document.getElementById('adv-amount'); if (el) { el.focus(); el.select && el.select(); } }, 60);
  }

  function openShareEdit(wid) {
    var w = workerById(wid) || {};
    var crews = (DB.settings.crews || []).filter(function (c) { return c.id === (w.crewId || ''); });
    var wkS = C.weekStartOf(S.date);
    var curO = (DB.overrides || {})[wkS];
    var cur = (curO && curO.shares) ? curO.shares[wid] : undefined;
    if (cur === undefined) cur = (DB.overrides || {})[wid];
    openModal('<div class="sheet"><h2>نصيب ' + esc(w.name || '') + ' في الطقم</h2>' +
      '<p class="note">اكتب نصيبه بالجنيه بالظبط زي ما تحب. لو مسحت الرقم بيرجع لحساب الطقم لوحده.</p>' +
      '<label class="fl">النصيب بالجنيه<input id="sh-amount" type="number" inputmode="decimal" value="' + (cur === undefined || cur === null || cur === '' ? '' : num(cur)) + '" placeholder="فاضي = حساب الطقم"></label>' +
      '<div class="sheet-actions"><button class="btn danger" data-act="sh-clear" data-w="' + wid + '">رجّع لحساب الطقم</button>' +
      '<button class="btn" data-act="close">إلغاء</button>' +
      '<button class="btn primary" data-act="sh-save" data-w="' + wid + '">حفظ</button></div></div>');
    setTimeout(function () { var el = document.getElementById('sh-amount'); if (el) el.focus(); }, 60);
  }

  function openOneoffForm() {
    openModal('<div class="sheet"><h2>عامل يوم واحد</h2>' +
      '<label class="fl">الاسم<input id="o-name" placeholder="اسمه"></label>' +
      '<label class="fl">اليوم<input id="o-date" type="date" value="' + formDate() + '"></label>' +
      '<label class="fl">المبلغ<input id="o-amount" type="number" inputmode="decimal" placeholder="300"></label>' +
      '<label class="fl">اشتغل مع طقم؟ (بيتخصم من إجمالي الطقم)<select id="o-crew"><option value="">— من غير طقم —</option>' +
      (DB.settings.crews || []).map(function (c) { return '<option value="' + c.id + '">' + esc(c.name) + '</option>'; }).join('') + '</select></label>' +
      '<p class="note">بيتحسب في كشف الأسبوع بس، ومش بيتسجل في دليل العمال.</p>' +
      '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button><button class="btn primary" data-act="save-oneoff">حفظ</button></div></div>');
    setTimeout(function () { var el = document.getElementById('o-name'); if (el) el.focus(); }, 60);
  }

  /* ---------- كشف الطباعة ---------- */
  function buildSheet() {
    var ws = C.weekStartOf(S.date);
    freezePastWeek(ws);
    var w = C.computeWeek(DB, ws);
    reportTotals(w);
    var s = DB.settings;
    var rows = w.list.filter(function (r) { return r.gross !== 0 || r.advances !== 0 || r.carriedIn !== 0; });

    var h = '<div class="sheetpage">' +
      '<div class="phead">' +
      '<img class="plogo" src="logo.png" alt="">' +
      '<div class="pinfo"><div class="pname">' + esc(s.factoryName) + '</div>' +
      '<div class="ptag">' + esc(s.tagline || '') + '</div>' +
      '<div class="pphone">' + esc(s.phone1 || '') + ' &nbsp;·&nbsp; ' + esc(s.phone2 || '') + '</div></div>' +
      '<div class="pweek"><b>كشف أجور الأسبوع</b><br>من ' + C.dayName(ws) + ' ' + C.shortDate(ws) + '<br>إلى ' + C.dayName(w.weekEnd) + ' ' + C.shortDate(w.weekEnd) + ' ' + C.parseYmd(w.weekEnd).getFullYear() + '</div>' +
      '</div>';

    function table(title, cols, body, total) {
      var t = '<div class="psec"><div class="psech">' + title + '</div><table class="ptbl"><thead><tr>' +
        cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' + body;
      if (total) t += '<tr class="ptot">' + total + '</tr>';
      return t + '</tbody></table></div>';
    }

    if (w.lines.tile.length) {
      /* سطر واحد لكل عامل — لو اشتغل على أكتر من مرحلة، بيظهر الدورين وكل أمتاره بسعرها */
      var agg = {};
      w.lines.tile.forEach(function (l) {
        var k = l.workerId;
        if (!agg[k]) agg[k] = { name: l.name, roles: [], metres: 0, amount: 0, rate: l.rate, byRole: {} };
        if (agg[k].roles.indexOf(l.role) === -1) agg[k].roles.push(l.role);
        agg[k].metres = C.R(agg[k].metres + l.metres);
        agg[k].amount = C.R(agg[k].amount + l.amount);
        agg[k].rate = l.rate;
        var br = agg[k].byRole[l.role] || (agg[k].byRole[l.role] = { metres: 0, rate: l.rate });
        br.metres = C.R(br.metres + l.metres); br.rate = l.rate;
      });
      var b = Object.keys(agg).map(function (l) {
        var x = agg[l];
        var roleTxt = x.roles.map(function (r) { return ROLE_NAME[r] || r; }).join(' + ');
        var rateTxt = x.roles.length > 1
          ? x.roles.map(function (r) { return fmt(x.byRole[r].rate); }).join(' / ')
          : fmt(x.rate);
        return '<tr><td class="pname">' + esc(x.name) + '</td><td>' + esc(roleTxt) + '</td><td>' + fmt(x.metres) + '</td><td>' + esc(rateTxt) + '</td><td class="pb">' + fmt(x.amount) + '</td></tr>';
      }).join('');
      h += table('مصنع البلاط', ['الاسم', 'الدور', 'الأمتار', 'سعر المتر', 'الإجمالي'], b,
        '<td>الإجمالي</td><td></td><td>' + fmt(w.totals.tile ? w.lines.tile.reduce(function (a, l) { return a + l.metres; }, 0) : 0) + '</td><td></td><td class="pb">' + fmt(w.totals.tile) + '</td>');
    }

    var crewIds = Object.keys(w.crews).filter(function (cid) { return w.crews[cid].metres || w.crews[cid].members.length || w.crews[cid].extras; });
    if (crewIds.length) {
      var b2 = '';
      crewIds.forEach(function (cid) {
        var c = w.crews[cid];
        b2 += '<tr class="pcrew"><td colspan="5">' + esc(c.name) + ' — ' + fmt(c.total) + ' ج</td></tr>';
        (c.products || []).forEach(function (pr) {
          b2 += '<tr class="pprod"><td class="pname">' + esc(pr.name) + '</td><td>' + fmt(pr.metres) + ' متر × ' + fmt(pr.rate) + '</td><td></td><td>' + fmt(pr.rate) + '</td><td class="pb">' + fmt(pr.amount) + '</td></tr>';
        });
        c.dailyLines.forEach(function (m) {
          b2 += '<tr><td class="pname">' + esc(m.name) + '</td><td>' + (m.kind === 'takhlee' ? 'تخليع ' : (m.mixed ? 'يوميات متفاوتة ' : 'يومية ')) + (m.mixed ? m.days + ' يوم' : fmt(m.rate) + ' × ' + m.days + ' يوم') + '</td><td>' + m.days + ' يوم</td><td>' + (m.mixed ? '' : fmt(m.rate)) + '</td><td class="pb">' + fmt(m.amount) + '</td></tr>';
        });
        c.outsideLines.forEach(function (x) {
          b2 += '<tr><td class="pname">' + esc(x.name) + '</td><td>من بره الطقم</td><td>' + C.dayName(x.date) + '</td><td></td><td class="pb">' + fmt(x.amount) + '</td></tr>';
        });
        b2 += '<tr class="pcalc"><td class="pname" colspan="4">= الباقي بعد الخصومات</td><td class="pb">' + fmt(c.remainder) + '</td></tr>';
        if (c.split === 'owner') {
          b2 += '<tr class="powner"><td class="pname">' + esc(c.ownerName) + '</td><td>مسؤول الطقم — بياخد الباقي</td><td></td><td></td><td class="pb">' + fmt(c.ownerTake) + '</td></tr>';
        }
        c.shareLines.forEach(function (m) {
          var rex = w.rows[m.id];
          var mDaily = (c.dailyLines || []).filter(function (l) { return l.id === m.id; })
            .reduce(function (a, l) { return C.R(a + l.amount); }, 0);
          var mExtra = 0;
          (c.extraLines || []).forEach(function (x) {
            (x.shares || []).forEach(function (sh) { if (sh.id === m.id) mExtra = C.R(mExtra + sh.amount); });
          });
          var bits = [];
          if (m.present) bits.push((m.hasShare ? (m.shareType === 'amount' ? 'نصيب ثابت' : 'نصيب ' + fmt(m.shareValue) + '٪') : 'بالتساوي') + ' ' + fmt(m.share));
          if (mDaily) bits.push('يوميات ' + fmt(mDaily));
          if (mExtra) bits.push('بند ' + fmt(mExtra));
          b2 += '<tr><td class="pname">' + esc(m.name) + '</td><td>' + bits.join(' + ') + '</td><td>' + m.days + ' يوم</td><td></td><td class="pb">' +
            (m.present || mDaily || mExtra ? fmt(C.R((m.present ? m.share : 0) + mDaily + mExtra)) : '') + '</td></tr>';
        });
        if (c.coveredLines.length) {
          b2 += '<tr class="pextra"><td class="pname">' + c.coveredLines.map(function (m) { return esc(m.name); }).join(' · ') + '</td><td colspan="4">بيتقاضوا من المسؤول</td></tr>';
        }
        c.extraLines.forEach(function (x) {
          var dist = (x.shares && x.shares.length) ? x.shares.map(function (sh) { return esc(sh.name) + ' ' + fmt(sh.amount); }).join(' · ') : '';
          b2 += '<tr class="pextra"><td class="pname">' + esc(x.label) + '</td><td colspan="3">بند على الطقم' +
            (dist ? ' — ' + dist : '') + '</td><td class="pb">' + (Number(x.amount) < 0 ? '−' : '') + fmt(Math.abs(Number(x.amount))) + '</td></tr>';
        });
      });
      h += table('مصنع الانترلوك', ['الاسم', 'الحساب', 'الأيام', 'السعر', 'الإجمالي'], b2,
        '<td>الإجمالي</td><td></td><td></td><td></td><td class="pb">' + fmt(w.totals.interlock) + '</td>');
    }

    if (w.lines.truck.length) {
      /* كل راجل في سطر واحد: اليوميات والنقلات مع بعض */
      var aggt = {};
      w.lines.truck.forEach(function (l) {
        if (!aggt[l.workerId]) aggt[l.workerId] = { name: l.name, days: 0, trips: 0, amount: 0 };
        aggt[l.workerId].amount = C.R(aggt[l.workerId].amount + l.amount);
        if (l.kind === 'trip') aggt[l.workerId].trips++; else aggt[l.workerId].days++;
      });
      var b3 = Object.keys(aggt).map(function (k) {
        var x = aggt[k];
        var bits = [];
        if (x.days) bits.push(x.days + ' يومية');
        if (x.trips) bits.push(x.trips + ' نقلة');
        return '<tr><td class="pname">' + esc(x.name) + '</td><td>' + bits.join(' + ') + '</td><td class="pb">' + fmt(x.amount) + '</td></tr>';
      }).join('');
      h += table('العربية', ['الاسم', 'الحساب', 'الإجمالي'], b3, '<td>الإجمالي</td><td></td><td class="pb">' + fmt(w.totals.truck) + '</td>');
    }

    var wExtras = w.extras.filter(function (x) { return x.target === 'worker'; });
    if (wExtras.length) {
      var b4 = wExtras.map(function (x) {
        return '<tr><td class="pname">' + esc((workerById(x.workerId) || {}).name || '—') + '</td><td>' + esc(x.label) + '</td><td class="pb">' + (Number(x.amount) < 0 ? '−' : '') + fmt(Math.abs(Number(x.amount))) + '</td></tr>';
      }).join('');
      h += table('بنود إضافية على عمال', ['الاسم', 'البند', 'المبلغ'], b4, '<td>الإجمالي</td><td></td><td class="pb">' + fmt(w.totals.workerExtras) + '</td>');
    }

    if (w.factoryItems && w.factoryItems.length) {
      var bfi = w.factoryItems.map(function (x) {
        return '<tr><td class="pname">' + esc(x.label) + '</td><td>بند على المصنع</td><td class="pb">' + (Number(x.amount) < 0 ? '−' : '') + fmt(Math.abs(Number(x.amount))) + '</td></tr>';
      }).join('');
      h += table('بنود المصنع', ['البند', 'البيان', 'المبلغ'], bfi, '<td>الإجمالي</td><td></td><td class="pb">' + fmt(w.totals.factoryItems) + '</td>');
    }

    if (w.factoryDailyLines && w.factoryDailyLines.length) {
      var bf = w.factoryDailyLines.map(function (m) {
        return '<tr><td class="pname">' + esc(m.name) + '</td><td>يومية محمّلة على المصنع</td><td>' + m.days + ' يوم × ' + fmt(m.rate) + '</td><td class="pb">' + fmt(m.amount) + '</td></tr>';
      }).join('');
      h += table('مصاريف على المصنع', ['الاسم', 'البيان', 'الحساب', 'المبلغ'], bf, '<td>الإجمالي</td><td></td><td></td><td class="pb">' + fmt(w.totals.factoryDaily) + '</td>');
    }

    if (w.oneoffs.length) {
      var b5 = w.oneoffs.map(function (o) {
        return '<tr><td class="pname">' + esc(o.name) + '</td><td>' + C.dayName(o.date) + ' ' + C.shortDate(o.date) + '</td><td class="pb">' + fmt(o.amount) + '</td></tr>';
      }).join('');
      h += table('عمال اليوم الواحد', ['الاسم', 'اليوم', 'المبلغ'], b5, '<td>الإجمالي</td><td></td><td class="pb">' + fmt(w.totals.oneoffs) + '</td>');
    }

    if (w.monDays && w.monDays.length) {
      var bm = w.monDays.map(function (m) {
        return '<tr><td class="pname">' + esc(m.name) + '</td><td>' + C.dayName(m.date) + ' ' + C.shortDate(m.date) + '</td><td class="pb">' + fmt(m.amount) + '</td></tr>';
      }).join('');
      h += table('يوميات الشهري', ['الاسم', 'اليوم', 'المبلغ'], bm, '<td>الإجمالي</td><td></td><td class="pb">' + fmt(w.totals.monDays) + '</td>');
    }

    if (w.payouts && w.payouts.length) {
      var bpay = w.payouts.map(function (p) {
        var diffTxt = Math.abs(p.diff) < 0.5 ? 'مطابق' : (p.diff > 0 ? ('باقي ' + fmt(p.diff)) : ('زيادة ' + fmt(-p.diff)));
        return '<tr><td class="pname">' + esc(p.name) + '</td><td>' + fmt(p.net) + '</td><td>' + fmt(p.paid) + '</td><td class="pb">' + diffTxt + '</td></tr>';
      }).join('');
      h += table('سجل الدفع', ['الاسم', 'الصافي', 'المدفوع', 'الفرق'], bpay,
        '<td>الإجمالي</td><td>' + fmt(w.totals.workerNet) + '</td><td>' + fmt(w.totals.paid) + '</td><td class="pb">' + fmt(C.R(w.totals.workerNet - w.totals.paid)) + '</td>');
    }

    var patt = attFor(w);
    var pnoWork = attNoWork(w, patt, rows);
    if (rows.length) {
      var b6 = rows.map(function (r) {
        return '<tr><td class="pname">' + esc(r.name) + '</td><td>' + attPlain(patt[r.id]) + '</td><td>' + fmt(r.gross) + '</td><td>' + (r.advances ? fmt(r.advances) : '') + '</td><td>' + (r.carriedIn ? fmt(r.carriedIn) : '') + '</td><td class="pb">' + fmt(r.net) + '</td><td>' + (r.carriedOut ? fmt(r.carriedOut) : '') + '</td></tr>';
      }).join('');
      h += table('كشف كل عامل', ['الاسم', 'حضر', 'الإجمالي', 'مصاريف', 'مرحّل عليه', 'الصافي', 'مرحّل للأسبوع الجاي'], b6,
        '<td>الإجمالي</td><td></td><td>' + fmt(w.totals.workerGross) + '</td><td>' + (w.totals.advances ? fmt(w.totals.advances) : '') + '</td><td>' + (w.totals.carriedIn ? fmt(w.totals.carriedIn) : '') + '</td><td class="pb">' + fmt(w.totals.workerNet) + '</td><td>' + (w.totals.carriedOut ? fmt(w.totals.carriedOut) : '') + '</td>');
    }
    if (pnoWork.length) h += '<div class="pattno"><b>حضر ومفيش له شغل:</b> ' + esc(pnoWork.join('\u060c ')) + '</div>';

    h += '<div class="psum psum-audit">' +
      '<div><span>أجور عمال الكشف قبل المصاريف</span><b>' + money(w.totals.workerGross) + '</b></div>' +
      '<div><span>أجور عمال اليوم الواحد</span><b>' + money(w.totals.oneoffs) + '</b></div>' +
      (w.totals.daily ? '<div><span>يوميات حر</span><b>' + money(w.totals.daily) + '</b></div>' : '') +
      (w.totals.monDays ? '<div><span>يوميات الشهري</span><b>' + money(w.totals.monDays) + '</b></div>' : '') +
      '<div><span>بنود على المصنع</span><b>' + money(w.totals.factoryItems) + '</b></div>' +
      '<div><span>إجمالي الأسبوع شامل بنود المصنع</span><b>' + money(w.totals.weekGross) + '</b></div>' +
      '<div><span>مصاريف الأسبوع</span><b>' + money(w.totals.advances) + '</b></div>' +
      (w.totals.carriedIn ? '<div><span>مرحّل من قبل</span><b>' + money(w.totals.carriedIn) + '</b></div>' : '') +
      '<div><span>صافي حساب الأسبوع (مش مبلغ الصرف)</span><b>' + money(w.totals.weekNet) + '</b></div>' +
      (w.totals.carriedOut ? '<div><span>عجز مرحّل للأسبوع الجاي</span><b>' + money(w.totals.carriedOut) + '</b></div>' : '') +
      '<div><span>مستحق لعمال الكشف فقط</span><b>' + money(w.totals.workerPayable) + '</b></div>' +
      '<div class="pnet"><span>مستحق للعمال شامل اليوم الواحد ويوميات الشهري</span><b>' + money(w.totals.wagesPayable) + '</b></div></div>' +
      '<div class="psign"><span>توقيع المسؤول: ......................</span><span>التاريخ: ......................</span></div>' +
      '<div class="pfoot">' + esc(s.factoryName) + ' — ' + esc(s.phone1 || '') + ' · ' + esc(s.phone2 || '') + '</div></div>';
    return h;
  }

  function printSheet() {
    var root = document.getElementById('printRoot');
    root.innerHTML = buildSheet();
    window.print();
  }
  function previewSheet() {
    var root = document.getElementById('printRoot');
    root.innerHTML = buildSheet();
    document.body.classList.add('preview');
  }

  /* ---------- الأحداث ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) { if (e.target === modal) closeModal(); return; }
    var act = t.dataset.act;
    var d = dayData(S.date, true);

    switch (act) {
      case 'tab':
        S.stmtBack = null;
        if (S.dirty && S.tab === 'settings') { collectSettings(); S.dirty = false; }
        S.tab = t.dataset.tab; S.setSub = null; render(); break;
      case 'pick': S.date = t.dataset.date; S.entry = null; render(); break;
      case 'week': S.date = C.addDays(S.date, Number(t.dataset.d)); S.entry = null; render(); break;

      case 'pay-start': {
        var folds = Array.prototype.slice.call(document.querySelectorAll('details.fold'));
        var pf = folds.filter(function (x) {
          var s = x.querySelector('summary');
          return s && s.textContent.indexOf('سجل الدفع') !== -1;
        })[0];
        if (pf) { pf.open = true; pf.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
        break;
      }
      case 'add-entry': S.entry = null; openEntry(null); break;
      case 'add-daily': { openFreeDayForm(); break; }
      case 'fd-pick': {
        S.freeW = t.dataset.w;
        var fw = workerById(S.freeW);
        Array.prototype.forEach.call(document.querySelectorAll('[data-act="fd-pick"]'), function (b) {
          b.classList.toggle('on', b === t);
        });
        var nmEl2 = document.getElementById('fd-name');
        var amEl2 = document.getElementById('fd-amount');
        if (nmEl2) nmEl2.value = fw ? fw.name : '';
        if (amEl2) amEl2.value = Number(t.dataset.v || 0) || Number(DB.settings.freeDayRate || 0) || 300;
        break;
      }
      case 'save-freeday': {
        var amtFD = Number((document.getElementById('fd-amount') || {}).value || 0);
        var nmFD = ((document.getElementById('fd-name') || {}).value || '').trim();
        var noteFD = ((document.getElementById('fd-note') || {}).value || '').trim();
        if (!amtFD || amtFD <= 0) { alert('اكتب المبلغ'); return; }
        if (S.freeW && workerById(S.freeW)) {
          addPlaceLine(S.freeW, { place: 'daily', rate: amtFD, note: noteFD || '' });
          S.freeW = null;
          save(); closeModal(); render(); return;
        }
        if (!nmFD) { alert('اختار عامل من القايمة أو اكتب اسمه'); return; }
        DB.oneoffs.push({ id: uid('o'), name: nmFD, date: S.date, amount: amtFD, crewId: null, note: noteFD || '' });
        save(); closeModal(); render(); return;
      }
      case 'quick-w': {
        var qw = workerById(t.dataset.w);
        if (!qw) break;
        if ((qw.defPlace || 'tile') === 'tile') { S.tw = null; openTileSheet(null, qw.id); }
        else { S.entry = null; openEntry(qw.id); }
        break;
      }
      case 'edit-entry': S.entry = null; openEntry(t.dataset.id); break;
      case 'entry-place': {
        /* دوسة تانية على القسم المتعلم بتشيله — ولازم يختار قبل الحفظ */
        readEntryNum();
        var epv = t.dataset.v;
        if (!S.entry) {
          if (!S.tw) break;
          if (epv === 'tile') break;
          var epw0 = S.tw.workerId || null;
          if (epv === 'daily') {
            var fw1 = workerById(epw0);
            S.tw = null; openFreeDayForm();
            var fn1 = document.getElementById('fd-name');
            if (fn1 && fw1) fn1.value = fw1.name;
            break;
          }
          S.entry = { workerId: epw0, place: epv };
          S.tw = null;
          openEntry(S.entry.workerId);
          break;
        }
        var epCur = S.entry.place || '';
        S.entry.place = (epCur === epv) ? '' : epv;
        openEntry(S.entry.workerId);
        break;
      }
      case 'entry-place-old': {
        /* من سطر البلاط كمان: القسم بيتغيّر من نفس المكان */
        if (document.getElementById('tw-worker')) { S.entry = { workerId: (S.tw && S.tw.workerId) || null, place: t.dataset.v, more: true }; S.tw = null; }
        else { readEntryNum(); S.entry.place = t.dataset.v; }
        if (t.dataset.v === 'tile') { var epw = S.entry ? S.entry.workerId : null; S.entry = null; S.tw = null; openTileSheet(null, epw); break; }
        openEntry(S.entry.workerId); break;
      }
      case 'add-tilework': S.tw = null; openTileSheet(null, null); break;
      case 'edit-tilework': S.tw = null; openTileSheet(t.dataset.id, t.dataset.w || null); break;
      case 'del-tilework': {
        d.tileWork = (d.tileWork || []).filter(function (r) { return r.id !== t.dataset.id; });
        save(); S.tw = null; closeModal(); render(); break;
      }
      case 'tw-role': {
        readTileForm();
        var wRole = workerById(S.tw.workerId) || {};
        S.tw.role = tog(S.tw.role, t.dataset.v, C.payRole(wRole.defRole) || 'gali');
        S.tw.roleTouched = true; openTileSheet(S.tw.recId, S.tw.workerId); break;
      }
      case 'tw-partner': {
        readTileForm();
        var pp = S.tw.partners || [];
        var pi = pp.indexOf(t.dataset.v);
        if (pi === -1) pp.push(t.dataset.v); else pp.splice(pi, 1);
        S.tw.partners = pp;
        S.tw.touched = true;
        openTileSheet(S.tw.recId, S.tw.workerId); break;
      }
      case 'tw-pwageon': {
        readTileForm();
        S.tw.wages = S.tw.wages || {};
        var pwid = t.dataset.w, pv = t.dataset.v || 'metres';
        var pcur = S.tw.wages[pwid] || {};
        S.tw.wages[pwid] = { amount: (pcur.amount === undefined ? '' : pcur.amount), on: tog(pcur.on || 'metres', pv, 'metres') };
        openTileSheet(S.tw.recId, S.tw.workerId); break;
      }
      case 'tw-wageon': {
        readTileForm();
        S.tw.wageOn = tog(S.tw.wageOn || 'metres', t.dataset.v || 'metres', 'metres');
        var wgNow = document.getElementById('tw-wage');
        S.tw.wages = S.tw.wages || {};
        if (S.tw.wageOn !== 'metres' && wgNow && Number(wgNow.value) > 0) S.tw.wages[S.tw.workerId] = { amount: Number(wgNow.value), on: S.tw.wageOn };
        openTileSheet(S.tw.recId, S.tw.workerId); break;
      }
      case 'daysearch': {
        var qd = String(t.value || '').trim();
        var qlist = document.getElementById('q-day-list');
        if (!qd) { if (qlist) { qlist.hidden = true; qlist.innerHTML = ''; } return; }
        var hits = activeWorkers().filter(function (x) { return x.name.indexOf(qd) !== -1; }).slice(0, 6);
        if (qlist) {
          qlist.innerHTML = hits.map(function (x) {
            return '<button class="sritem" data-act="daysearch-pick" data-w="' + x.id + '">' +
              '<span class="srn">' + esc(x.name) + '</span>' +
              '<span class="srp">' + esc(PLACE[x.defPlace || 'tile'] || '') + '</span></button>';
          }).join('');
          qlist.hidden = !hits.length;
        }
        /* النتايج بس تحت الخانة — مفيش نزول تلقائي وانت بتكتب */
        break;
      }
      case 'daysearch-pick': {
        var dpW = t.dataset.w;
        var dpBtn = document.querySelector('[data-act="quick-w"][data-w="' + dpW + '"]');
        var dpRow = dpBtn ? dpBtn.closest('.attrow2') : null;
        if (dpRow) {
          Array.prototype.forEach.call(document.querySelectorAll('.attrow2.hl'), function (e2) { e2.classList.remove('hl'); });
          dpRow.classList.add('hl');
          try { window.scrollBy(0, dpRow.getBoundingClientRect().top - 140); } catch (e4) {}
        }
        var dpList = document.getElementById('q-day-list');
        if (dpList) { dpList.hidden = true; dpList.innerHTML = ''; }
        var dpInp = document.getElementById('q-day');
        if (dpInp) dpInp.value = '';
        break;
      }
      case 'tw-split': { readTileForm(); S.tw.split = tog(S.tw.split, t.dataset.v === 'full' ? 'full' : 'half', 'half'); S.tw.splitTouched = true; openTileSheet(S.tw.recId, S.tw.workerId); break; }
      case 'tw-stage': {
        readTileForm();
        S.tw.stages = S.tw.stages || {};
        var stw = t.dataset.w, stv = t.dataset.v;
        if (S.tw.stages[stw] === stv) delete S.tw.stages[stw]; else S.tw.stages[stw] = stv;
        openTileSheet(S.tw.recId, S.tw.workerId); break;
      }
      case 'save-tilework': saveTileWork(); break;
      case 'add-line': {
        S.entry = null;
        openEntry(t.dataset.w || null, true, t.dataset.place || null);
        break;
      }
      case 'new-tileline': {
        S.tw = null;
        openTileSheet(null, null, t.dataset.role || null);
        break;
      }
      case 'entry-role': {
        readEntryNum();
        var ew0 = workerById(S.entry.workerId) || {};
        S.entry.role = tog(S.entry.role, t.dataset.v, C.payRole(ew0.defRole) || 'gali');
        openEntry(S.entry.workerId); break;
      }
      case 'entry-crew': {
        /* دوسة تانية على الطقم المتعلم بتشيله */
        readEntryNum();
        var ecv = t.dataset.v || '';
        S.entry.crewId = (ecv !== '' && ecv === S.entry.crewId) ? '' : ecv;
        openEntry(S.entry.workerId); break;
      }
      case 'entry-takhlee': {
        readEntryNum();
        var tkv = t.dataset.v === '1';
        S.entry.takhlee = (!!S.entry.takhlee === tkv) ? false : tkv;
        openEntry(S.entry.workerId); break;
      }
      case 'entry-charge': {
        /* لليوم ده بس — الافتراضي الأسبوعي بيفضل زي ما هو */
        readEntryNum();
        S.entry.charge = t.dataset.v || 'factory';
        openEntry(S.entry.workerId); break;
      }
      case 'entry-truck': {
        /* الاختيار لليوم ده بس — مش بيغيّر نوع العامل في دليل العمال */
        readEntryNum();
        S.entry.pay = t.dataset.v === 'trip' ? 'trip' : 'daily';
        openEntry(S.entry.workerId); break;
      }
      case 'save-entry': saveEntry(); break;
      case 'del-entry': {
        if (d.entries[t.dataset.id]) { delete d.entries[t.dataset.id]; save(); }
        S.entry = null; closeModal(); render(); break;
      }

      case 'add-trip': {
        var nt = { id: uid('t'), amount: Number(C.defaultRates(DB, weekOfDate()).truck.trip || 0), workerIds: [] };
        d.trips.push(nt);
        save(); render(); openTripSheet(nt.id); break;
      }
      case 'edit-trip': openTripSheet(t.dataset.id); break;
      case 'edit-crewmetres': openCrewSheet(t.dataset.crew); break;
      case 'crew-pick': S.crewId = t.dataset.v; openCrewSheet(t.dataset.v); break;
      case 'metres-worker': S.tw = null; openTileSheet(null, null); break;
      case 'metres-crew': openCrewSheet(null); break;
      case 'tp-driver': {
        d.trips.forEach(function (tr) { if (tr.id !== t.dataset.id) return; tr.driverId = (tr.driverId === t.dataset.w) ? null : t.dataset.w; });
        save(); render(); openTripSheet(t.dataset.id); break;
      }
      case 'tp-man': {
        d.trips.forEach(function (tr) {
          if (tr.id !== t.dataset.id) return;
          tr.workerIds = tr.workerIds || [];
          var ii = tr.workerIds.indexOf(t.dataset.w);
          if (ii === -1) tr.workerIds.push(t.dataset.w); else tr.workerIds.splice(ii, 1);
        });
        save(); render(); openTripSheet(t.dataset.id); break;
      }
      case 'del-trip': d.trips = d.trips.filter(function (x) { return x.id !== t.dataset.id; }); save(); render(); break;
      case 'trip-driver': {
        d.trips.forEach(function (tr) {
          if (tr.id !== t.dataset.id) return;
          tr.driverId = (tr.driverId === t.dataset.w) ? null : t.dataset.w;
        });
        save(); render(); break;
      }
      case 'trip-man': {
        d.trips.forEach(function (tr) {
          if (tr.id !== t.dataset.id) return;
          tr.workerIds = tr.workerIds || [];
          var i = tr.workerIds.indexOf(t.dataset.w);
          if (i === -1) tr.workerIds.push(t.dataset.w); else tr.workerIds.splice(i, 1);
        });
        save(); render(); break;
      }

      case 'catt': {
        var cw = t.dataset.c, cv = t.dataset.v;
        var cd = dayData(S.date, true);
        cd.crewAtt = cd.crewAtt || {};
        if (cd.crewAtt[cw] === cv) delete cd.crewAtt[cw]; else cd.crewAtt[cw] = cv;
        save(); render(); break;
      }
      case 'att': {
        var aw = t.dataset.w, av = t.dataset.v;
        var ad = dayData(S.date, true);
        ad.attendance = ad.attendance || {};
        if (ad.attendance[aw] === av) delete ad.attendance[aw]; else ad.attendance[aw] = av;
        /* أول ما يعلّمه حضر: المرحلة تتنزل جاهزة من الإعدادات */
        if (ad.attendance[aw] === 'present') {
          S.att = S.att || {};
          if (!S.att[aw] || !S.att[aw].place) {
            var awW = workerById(aw) || {};
            var dp = (awW.defPlace || 'tile');
            S.att[aw] = { place: (dp === 'interlock' || dp === 'monthly') ? 'interlock' : (dp === 'truck' ? 'truck' : 'tile'), stage: C.payRole(awW.defRole || 'gali') };
          }
        }
        save(); render(); break;
      }
      case 'att-place': {
        var pw0 = t.dataset.w, pv0 = t.dataset.v;
        S.att = S.att || {};
        S.att[pw0] = S.att[pw0] || {};
        S.att[pw0].place = pv0;
        render(); break;
      }
      case 'att-stage': {
        var sw0 = t.dataset.w, sv0 = t.dataset.v;
        S.att = S.att || {};
        S.att[sw0] = S.att[sw0] || {};
        S.att[sw0].stage = sv0;
        render(); break;
      }
      case 'att-save': {
        var wS = t.dataset.w;
        var stS = (S.att && S.att[wS]) || {};
        var mEl = document.getElementById('am-' + wS);
        var mS = mEl ? Number(mEl.value || 0) : 0;
        if (!mS) { alert('اكتب الأمتار'); return; }
        var pEl = document.getElementById('ap-' + wS);
        var partnerS = pEl ? pEl.value : '';
        var roleS = C.payRole(stS.stage || (workerById(wS) || {}).defRole || 'gali');
        var workersS = [wS];
        var stagesS = {};
        stagesS[wS] = roleS;
        if (partnerS && partnerS !== wS && workerById(partnerS)) {
          workersS.push(partnerS);
          stagesS[partnerS] = C.payRole((workerById(partnerS) || {}).defRole || 'gali');
          d.attendance = d.attendance || {};
          d.attendance[partnerS] = 'present';
        }
        d.attendance = d.attendance || {};
        d.attendance[wS] = 'present';
        d.tileWork = d.tileWork || [];
        var sameT = d.tileWork.filter(function (r0) {
          if (r0.role !== roleS) return false;
          var ws0 = r0.workers || [];
          if (ws0.length !== workersS.length) return false;
          return workersS.every(function (id2) { return ws0.indexOf(id2) !== -1; });
        })[0];
        if (sameT) sameT.metres = C.R(Number(sameT.metres || 0) + mS);
        else d.tileWork.push({ id: uid('tw'), role: roleS, metres: mS, workers: workersS, split: workersS.length > 1 ? 'half' : 'full', stages: stagesS });
        if (S.att) delete S.att[wS];
        save(); render(); break;
      }
      case 'att-open': {
        var oW = t.dataset.w, oP = t.dataset.v;
        var owW = workerById(oW) || {};
        if (oP === 'tile') { S.tw = null; openTileSheet(null, oW); break; }
        if (oP === 'daily') {
          /* يومية حر: مبلغ اليوم بس — من غير أمتار ومن غير طقم */
          S.entry = { workerId: oW, place: 'daily', dayWage: C.freeDayRateOf(DB, owW, weekOfDate()) };
          openEntry(oW); break;
        }
        S.entry = { workerId: oW, place: oP };
        openEntry(oW); break;
      }
      case 'crew-all-absent': {
        /* الطقم كله غاب: حضور غاب للكل، ومفيش سطور ولا يوميات ولا أمتار النهاردة */
        var ca = t.dataset.c;
        var dca = dayData(S.date, true);
        dca.attendance = dca.attendance || {};
        dca.entries = dca.entries || {};
        crewMenToday(ca).forEach(function (x) {
          dca.attendance[x.id] = 'absent';
          delete dca.entries[x.id];
        });
        if (dca.crewMetres) delete dca.crewMetres[ca];
        save(); render(); break;
      }
      case 'edit-takhlee': {
        var tkW = t.dataset.w;
        var tkD = dayData(S.date, true);
        var tkE = (tkD.entries || {})[tkW] || {};
        var tkNow = Number(tkE.rate || DB.settings.takhleeRate || 300);
        var tkName = (workerById(tkW) || {}).name || '';
        openModal('<div class="sheet"><h2>تخليع ' + esc(tkName) + '</h2>' +
          bigNum('tk-amount', 'مبلغ التخليع النهاردة', tkNow, 'ج', 'التغيير هنا لليوم ده وللعامل ده بس — الافتراضي في الإعدادات ' + fmt(DB.settings.takhleeRate || 300) + ' ج.') +
          '<button class="btn primary big-save" data-act="save-takhlee" data-w="' + tkW + '">حفظ</button>' +
          '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button></div></div>');
        break;
      }
      case 'save-takhlee': {
        var stW = t.dataset.w;
        var stEl = document.getElementById('tk-amount');
        var stV = stEl ? Number(stEl.value || 0) : 0;
        if (!isFinite(stV) || stV <= 0) { alert('اكتب المبلغ'); return; }
        var sdD = dayData(S.date, true);
        sdD.entries = sdD.entries || {};
        var sdE = sdD.entries[stW] || {};
        sdE.place = 'interlock';
        sdE.takhlee = true;
        sdE.rate = stV;
        sdD.entries[stW] = sdE;
        save(); closeModal(); render(); break;
      }
      case 'crew-add-other': {
        /* ضيف من قسم تاني على الطقم النهاردة */
        var coC = t.dataset.c;
        var coCrew = crewById(coC) || {};
        var inCrew = crewMenToday(coC).map(function (x) { return x.id; });
        var candsO = activeWorkers().filter(function (x) {
          if ((x.defPlace || 'tile') !== 'interlock') return false;
          if (inCrew.indexOf(x.id) !== -1) return false;
          var eO = (dayData(S.date) || {}).entries && dayData(S.date).entries[x.id];
          if (eO && eO.place && eO.place !== 'interlock') return false;
          return true;
        });
        if (!candsO.length) { alert('مفيش عمال إنترلوك تانيين تضيفهم.'); break; }
        openModal('<div class="sheet"><h2>ضيف على ' + esc(coCrew.name || 'الطقم') + '</h2>' +
          '<p class="note">هيشتغل مع الطقم النهاردة بس، وحسابه على الطقم ده.</p>' +
          '<div class="looselist">' + candsO.map(function (x) {
            var own = crewById(x.crewId);
            return '<button class="pick" data-act="crew-add-other-do" data-c="' + coC + '" data-w="' + x.id + '">' +
              '<span class="pn">' + esc(x.name) + '</span><span class="pa">' + esc(own ? own.name : 'من غير طقم') + '</span></button>';
          }).join('') + '</div>' +
          '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button></div></div>');
        break;
      }
      case 'crew-add-other-do': {
        var coC2 = t.dataset.c, coW = t.dataset.w;
        var coWW = workerById(coW);
        if (!coWW) break;
        var coD = dayData(S.date, true);
        coD.attendance = coD.attendance || {};
        coD.attendance[coW] = 'present';
        coD.entries = coD.entries || {};
        var coE = coD.entries[coW] || {};
        coE.place = 'interlock';
        coE.crewId = coC2;
        delete coE.takhlee;
        if (coWW.payType === 'daily') coE.rate = C.crewWage(DB, coWW, weekOfDate());
        coD.entries[coW] = coE;
        save(); closeModal(); render(); break;
      }
      case 'trip-done': {
        var tdId = t.dataset.id;
        var tdTr = (d.trips || []).filter(function (x) { return x.id === tdId; })[0];
        if (!tdTr) { closeModal(); break; }
        if (!tdTr.driverId) {
          alert('حدّد السواق الأول — مفيش نقلة من غير سواق.');
          return;
        }
        d.attendance = d.attendance || {};
        d.attendance[tdTr.driverId] = 'present';
        (tdTr.workerIds || []).forEach(function (x2) { d.attendance[x2] = 'present'; });
        save(); closeModal(); render(); break;
      }
      case 'edit-advance': openAdvanceEdit(t.dataset.w); break;
      case 'adv-save': {
        var aw = t.dataset.w;
        var av = Number((document.getElementById('adv-amount') || {}).value || 0);
        var alist = (DB.advances || []).filter(function (a) { return a.date === S.date && a.workerId === aw; });
        if (!av || av <= 0) { alert('اكتب المبلغ'); return; }
        if (alist.length) {
          alist[0].amount = av;
          for (var ai = 1; ai < alist.length; ai++) alist[ai].amount = 0;
          DB.advances = (DB.advances || []).filter(function (a) { return !(a.date === S.date && a.workerId === aw && !Number(a.amount)); });
        } else {
          DB.advances = DB.advances || [];
          DB.advances.push({ id: uid('a'), workerId: aw, date: S.date, amount: av, sec: (workerById(aw) || {}).defPlace || 'tile' });
        }
        save(); closeModal(); render(); break;
      }
      case 'adv-del': {
        var dw2 = t.dataset.w;
        DB.advances = (DB.advances || []).filter(function (a) { return !(a.date === S.date && a.workerId === dw2); });
        save(); closeModal(); render(); break;
      }
      case 'edit-share': openShareEdit(t.dataset.w); break;
      case 'sh-save': {
        var sw = t.dataset.w;
        var sv = (document.getElementById('sh-amount') || {}).value;
        DB.overrides = DB.overrides || {};
        var wkO = C.weekStartOf(S.date);
        DB.overrides[wkO] = DB.overrides[wkO] || {};
        DB.overrides[wkO].shares = DB.overrides[wkO].shares || {};
        if (sv === '' || sv === null || sv === undefined) delete DB.overrides[wkO].shares[sw];
        else DB.overrides[wkO].shares[sw] = Number(sv);
        save(); closeModal(); render(); break;
      }
      case 'sh-clear': {
        var cw2 = t.dataset.w;
        DB.overrides = DB.overrides || {};
        var wkC = C.weekStartOf(S.date);
        if (DB.overrides[wkC] && DB.overrides[wkC].shares) delete DB.overrides[wkC].shares[cw2];
        delete DB.overrides[cw2];
        save(); closeModal(); render(); break;
      }
      case 'add-other': openAddOtherSheet(t.dataset.c || null); break;
      case 'add-other-pick': openAddOtherPlace(t.dataset.w, t.dataset.c || null); break;
      case 'add-other-role': addOtherToTile(t.dataset.w, t.dataset.role, t.dataset.c || null); break;
      case 'add-other-crew': {
        var acW = workerById(t.dataset.w), acC = crewById(t.dataset.c);
        if (!acW || !acC) break;
        applyCrewDay(acW.id, acC.id);
        break;
      }
      case 'add-other-place': {
        var apW = workerById(t.dataset.w);
        if (!apW) break;
        var apP = t.dataset.p;
        if (apP === 'tile') { openAddOtherRole(apW.id, t.dataset.c || null); break; }
        if (apP === 'mokashta') { addOtherToTile(apW.id, 'gali', t.dataset.c || null); break; }
        if (apP === 'truck') { addOtherToTruck(apW.id); break; }
        if (apP === 'daily') { openFreeDayForm(apW.id); break; }
        if (apP === 'interlock') {
          var crewsP = DB.settings.crews || [];
          var pickC = (t.dataset.c && crewById(t.dataset.c)) ? t.dataset.c : null;
          if (!pickC && apW.crewId && crewById(apW.crewId)) pickC = apW.crewId;
          if (!pickC && crewsP.length === 1) pickC = crewsP[0].id;
          if (!pickC) {
            if (!crewsP.length) { alert('مفيش أطقم متسجلة.'); break; }
            openModal('<div class="sheet"><h2>' + esc(apW.name) + ' في أنهي طقم؟</h2>' +
              '<div class="chips">' + crewsP.map(function (c) {
                return '<button class="chip" data-act="add-other-crew" data-w="' + apW.id + '" data-c="' + c.id + '">' + esc(c.name) + '</button>';
              }).join('') + '</div>' +
              '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button></div></div>');
            break;
          }
          applyCrewDay(apW.id, pickC);
          break;
        }
        break;
      }
      case 'other-apply': {
        var oa = S.otherApply || null;
        S.otherApply = null;
        if (!oa) { closeModal(); break; }
        if (oa.place === 'interlock') applyCrewDay(oa.wid, oa.cid);
        else if (oa.place === 'daily') openFreeDayForm(oa.wid);
        else if (oa.place === 'truck') addOtherToTruck(oa.wid);
        break;
      }
      case 'add-other-tile': {
        var candsT = activeWorkers().filter(function (x) { return (x.defPlace || 'tile') !== 'tile'; });
        if (!candsT.length) { alert('مفيش عمال من أقسام تانية.'); break; }
        openModal('<div class="sheet"><h2>ضيف على مصنع البلاط</h2>' +
          '<p class="note">هيشتغل في البلاط النهاردة بس، وبسعر البلاط.</p>' +
          '<div class="looselist">' + candsT.map(function (x) {
            var own = crewById(x.crewId);
            var lbl = own ? own.name : (PLACE[x.defPlace] || '');
            return '<button class="pick" data-act="add-other-tile-role" data-w="' + x.id + '">' +
              '<span class="pn">' + esc(x.name) + '</span><span class="pa">' + esc(lbl) + '</span></button>';
          }).join('') + '</div>' +
          '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button></div></div>');
        break;
      }
      case 'add-other-tile-role': {
        var orW = workerById(t.dataset.w);
        if (!orW) break;
        var orDef = ['bresta', 'makana', 'ardiya', 'gali', 'taneem'].indexOf(orW.defRole) !== -1 ? orW.defRole : 'gali';
        openModal('<div class="sheet"><h2>' + esc(orW.name) + ' في البلاط</h2>' +
          '<p class="note">هيشتغل في البلاط النهاردة بس، وبسعر البلاط. اختار دوره.</p>' +
          '<div class="fl"><span class="lbl">الدور</span><div class="chips">' +
          ['bresta', 'makana', 'ardiya', 'gali'].map(function (r2) {
            return '<button class="chip' + (r2 === orDef ? ' on' : '') + '" data-act="add-other-tile-do" data-w="' + orW.id + '" data-role="' + r2 + '">' + (ROLE_NAME[r2] || r2) + '</button>';
          }).join('') + '</div></div>' +
          '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button></div></div>');
        break;
      }
      case 'add-other-truck': {
        var candsTr = activeWorkers().filter(function (x) { return (x.defPlace || 'tile') !== 'truck'; });
        if (!candsTr.length) { alert('مفيش عمال من أقسام تانية.'); break; }
        openModal('<div class="sheet"><h2>ضيف على العربية</h2>' +
          '<p class="note">هيشتغل على العربية النهاردة بس، وحسابه بالنقلات.</p>' +
          '<div class="looselist">' + candsTr.map(function (x) {
            var own = crewById(x.crewId);
            var lbl = own ? own.name : (PLACE[x.defPlace] || '');
            return '<button class="pick" data-act="add-other-truck-do" data-w="' + x.id + '">' +
              '<span class="pn">' + esc(x.name) + '</span><span class="pa">' + esc(lbl) + '</span></button>';
          }).join('') + '</div>' +
          '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button></div></div>');
        break;
      }
      case 'add-other-truck-do': {
        var atW = workerById(t.dataset.w);
        if (!atW) break;
        var atD = dayData(S.date, true);
        atD.attendance = atD.attendance || {};
        atD.attendance[atW.id] = 'present';
        atD.entries = atD.entries || {};
        var atE = atD.entries[atW.id] || {};
        atE.place = 'truck';
        atE.pay = 'trip';
        atD.entries[atW.id] = atE;
        save(); closeModal(); render(); break;
      }
      case 'add-other-tile-do': {
        var otW = workerById(t.dataset.w);
        if (!otW) break;
        var otD = dayData(S.date, true);
        otD.tileWork = otD.tileWork || [];
        var TILE_ROLES_OK = ['bresta', 'makana', 'ardiya', 'gali', 'taneem'];
        var otRole = (t.dataset.role && TILE_ROLES_OK.indexOf(t.dataset.role) !== -1) ? t.dataset.role
          : (TILE_ROLES_OK.indexOf(otW.defRole) !== -1 ? otW.defRole : 'gali');
        otD.attendance = otD.attendance || {};
        otD.attendance[otW.id] = 'present';
        var otSame = (otD.tileWork || []).filter(function (r1) {
          return r1.role === C.payRole(otRole) && (r1.workers || []).indexOf(otW.id) !== -1;
        })[0];
        if (!otSame) otD.tileWork.push({ id: uid('tw'), role: C.payRole(otRole), metres: 0, workers: [otW.id], split: 'half', stages: {}, other: true });
        save(); closeModal(); render(); break;
      }
      case 'crew-add-loose': {
        var clc = t.dataset.c;
        var cands = activeWorkers().filter(function (x) {
          if (x.payType === 'monthly' || x.defPlace === 'monthly') return false;
          if ((x.defPlace || 'tile') !== 'interlock') return false;
          return !(DB.settings.crews || []).some(function (c3) { return c3.id === x.crewId; });
        });
        if (!cands.length) { alert('مفيش عمال من غير طقم. ضيفهم من شاشة العمال.'); break; }
        openModal('<div class="sheet"><h2>ضيف من غير طقم</h2>' +
          '<p class="note">دول عمال مسجلين ومش متحدد لهم طقم. اللي تدوس عليه بيتضاف للطقم ده، ويوميته بتتخصم من إجمالي الطقم.</p>' +
          '<div class="looselist">' + cands.map(function (x) {
            var wg = (x.payType === 'daily') ? C.crewWage(DB, x, weekOfDate()) : 0;
            return '<button class="pick" data-act="crew-add-loose-do" data-c="' + clc + '" data-w="' + x.id + '">' +
              '<span class="pn">' + esc(x.name) + '</span><span class="pa">' + (wg ? fmt(wg) + ' ج يومية' : 'على شير') + '</span></button>';
          }).join('') + '</div>' +
          '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button></div></div>');
        break;
      }
      case 'crew-add-loose-do': {
        var cl2 = t.dataset.c, lw2 = t.dataset.w;
        var lww = workerById(lw2);
        if (!lww) break;
        S.addLoose = { crewId: cl2, workerId: lw2 };
        var wg2 = C.crewWage(DB, lww, weekOfDate());
        openModal('<div class="sheet"><h2>ضيف ' + esc(lww.name) + '</h2>' +
          '<p class="note">هيتضاف لـ' + esc((crewById(cl2) || {}).name || 'الطقم') + ' النهاردة، ويوميته تتخصم من إجمالي الطقم.</p>' +
          (lww.payType === 'daily'
            ? bigNum('al-amount', 'يوميته النهاردة', wg2, 'ج', 'ده سعره من إعداداته — غيّره لو النهاردة مختلف، والتغيير لليوم ده بس.')
            : '<p class="s1line">' + esc(lww.name) + ' بيتقاضى من المسؤول — مفيش يومية تتكتب.</p>') +
          '<button class="btn primary big-save" data-act="crew-add-loose-save">ضيف للطقم</button>' +
          '<div class="sheet-actions"><button class="btn" data-act="close">إلغاء</button></div></div>');
        break;
      }
      case 'crew-add-loose-save': {
        var al = S.addLoose;
        if (!al) break;
        var lww2 = workerById(al.workerId);
        if (!lww2) break;
        lww2.crewId = al.crewId;
        var dl2 = dayData(S.date, true);
        dl2.attendance = dl2.attendance || {};
        dl2.attendance[al.workerId] = 'present';
        dl2.entries = dl2.entries || {};
        var le2 = dl2.entries[al.workerId] || {};
        le2.place = 'interlock';
        le2.crewId = al.crewId;
        if (lww2.payType === 'daily') {
          var alEl = document.getElementById('al-amount');
          var alV = alEl ? Number(alEl.value || 0) : C.crewWage(DB, lww2, weekOfDate());
          le2.rate = (isFinite(alV) && alV > 0) ? alV : C.crewWage(DB, lww2, weekOfDate());
        }
        dl2.entries[al.workerId] = le2;
        S.addLoose = null;
        save(); closeModal(); render(); break;
      }
      case 'crew-save': {
        /* سجل واحد للطقم: كل اللي حضر يتسجل على الطقم بالشير/اليومية اللي في بياناته */
        var csv = t.dataset.c;
        var dsv = dayData(S.date, true);
        dsv.entries = dsv.entries || {};
        var nsv = 0;
        /* الحاضر: نفس القاعدة الواحدة (C.presentOf) */
        var presMap = C.presentOf(dsv);
        function presentToday(wid) { return presMap[wid] === 'present'; }
        /* اللي اشتغل حاجة تانية النهاردة (بلاط/عربية/نقلة) مش بيتسجل على الطقم لوحده */
        var otherWork = {};
        (dsv.tileWork || []).forEach(function (rec) { if (Number(rec.metres) > 0) (rec.workers || []).forEach(function (id) { otherWork[id] = 1; }); });
        (dsv.trips || []).forEach(function (tr) {
          (tr.workerIds || []).forEach(function (id) { otherWork[id] = 1; });
          if (tr.driverId) otherWork[tr.driverId] = 1;
        });
        crewMenToday(csv).forEach(function (x) {
          if (!presentToday(x.id)) return;
          if (otherWork[x.id]) return;
          var exv = dsv.entries[x.id];
          var allv = exv ? [exv].concat(exv.more || []) : [];
          /* عنده سطر إنترلوك خلاص (على الطقم ده أو غيره) — مش بنلمسه */
          if (allv.some(function (en) { return en && en.place === 'interlock'; })) return;
          /* اشتغل حاجة تانية بس النهاردة (بلاط/عربية/يومية) — يتحدد من سطره «اشتغل مع الطقم» */
          if (allv.length) return;
          dsv.entries[x.id] = { place: 'interlock', crewId: csv };
          if (x.payType === 'daily') dsv.entries[x.id].rate = C.crewWage(DB, x, weekOfDate());
          nsv++;
        });
        var presentN = crewMenToday(csv).filter(function (x) { return presentToday(x.id); }).length;
        var khN = crewMenToday(csv).filter(function (x) {
          var e3 = dsv.entries[x.id];
          return e3 && e3.takhlee;
        }).length;
        var m2 = 0;
        ((dsv.crewMetres || {})[csv] || {});
        Object.keys((dsv.crewMetres || {})[csv] || {}).forEach(function (k3) { m2 += Number(((dsv.crewMetres || {})[csv] || {})[k3] || 0); });
        if (!presentN) { alert('مفيش حد حاضر في الطقم ده — علّم «حضر» الأول.'); break; }
        var sumTxt = presentN + ' حاضر' + (khN ? ' · تخليع ' + khN : '') + (m2 ? ' · ' + fmt(m2) + ' م' : '');
        S.flash = nsv ? ('اتسجل الطقم ✓ ' + sumTxt) : ('اليوم متسجل خلاص ✓ ' + sumTxt + ' — مفيش تغيير جديد');
        save(); render(); break;
      }
      case 'crew-man': {
        /* تشغيل/إلغاء سطر الإنترلوك لعضو الطقم في يومه، من غير ما يمسح باقي سطوره */
        var wcm = t.dataset.w, ccm = t.dataset.c;
        var dcm = dayData(S.date, true);
        dcm.entries = dcm.entries || {};
        var ecm = dcm.entries[wcm];
        var killed = false;
        if (ecm && ecm.place === 'interlock' && (ecm.crewId || null) === (ccm || null)) {
          if (ecm.more && ecm.more.length) {
            var rest = ecm.more.slice(1);
            var promo = ecm.more[0];
            dcm.entries[wcm] = promo;
            if (rest.length) dcm.entries[wcm].more = rest;
          } else {
            delete dcm.entries[wcm];
          }
          killed = true;
        } else if (ecm && ecm.more && ecm.more.length) {
          ecm.more = ecm.more.filter(function (m0) {
            if (!killed && m0 && m0.place === 'interlock' && (m0.crewId || null) === (ccm || null)) { killed = true; return false; }
            return true;
          });
          if (!ecm.more.length) delete ecm.more;
        }
        if (!killed) {
          addPlaceLine(wcm, { place: 'interlock', crewId: ccm });
          var xcm = workerById(wcm);
          var eN2 = dayData(S.date, true).entries[wcm];
          if (xcm && (xcm.payType || '') === 'daily' && eN2) {
            var lastIl = (eN2.place === 'interlock' && (eN2.crewId || null) === (ccm || null)) ? eN2
              : (eN2.more || []).filter(function (m1) { return m1.place === 'interlock' && (m1.crewId || null) === (ccm || null); })[0];
            if (lastIl && (lastIl.rate === undefined || lastIl.rate === null || lastIl.rate === '')) lastIl.rate = C.crewWage(DB, xcm, weekOfDate());
          }
        }
        save(); render(); break;
      }
      case 'crew-khalaa': {
        var ck = t.dataset.c;
        var dk = dayData(S.date, true);
        var rateK = Number(DB.settings.takhleeRate || 300);
        var nK = 0;
        crewMenToday(ck).forEach(function (x) {
          if ((dk.attendance || {})[x.id] !== 'present') return;
          addPlaceLine(x.id, { place: 'interlock', crewId: ck, takhlee: true, rate: rateK });
          nK++;
        });
        if (!nK) { alert('علّم الأول مين جه من الطقم.'); return; }
        save(); render(); break;
      }
      case 'crew-outside': {
        S.outCrew = t.dataset.c;
        openOutsideForm();
        break;
      }
      case 'save-outside': {
        var nmO = (document.getElementById('o-name').value || '').trim();
        var amO = Number(document.getElementById('o-amount').value || 0);
        if (!nmO || !amO) { alert('اكتب الاسم والمبلغ'); return; }
        DB.oneoffs.push({ id: uid('o'), name: nmO, amount: amO, date: S.date, crewId: S.outCrew || null });
        save(); closeModal(); render(); break;
      }
      case 'del-outside': {
        DB.oneoffs = DB.oneoffs.filter(function (o) { return o.id !== t.dataset.id; });
        save(); render(); break;
      }
      case 'add-advance': openAdvanceForm(false); break;
      case 'quick': { var q = document.getElementById('a-amount'); if (q) q.value = t.dataset.v; break; }
      case 'save-advance': {
        var wid = document.getElementById('a-worker').value;
        var amt = Number(document.getElementById('a-amount').value);
        if (!wid || !amt) { alert('اختار العامل واكتب المبلغ'); return; }
        var nw = document.getElementById('a-nextweek');
        var aw0 = workerById(wid);
        var rec = { id: uid('a'), workerId: wid, date: S.date, amount: amt, sec: (aw0 && aw0.defPlace) || 'tile' };
        if (nw && nw.checked) rec.week = C.addDays(C.weekStartOf(S.date), 7);
        DB.advances.push(rec);
        S.advSession = (S.advSession || []).concat([rec.id]);
        var keepNext = !!(nw && nw.checked);
        save(); render();
        setTimeout(function () { openAdvanceForm(keepNext); }, 0);
        break;
      }
      case 'del-advance': {
        DB.advances = DB.advances.filter(function (a) { return a.id !== t.dataset.id; });
        S.advSession = (S.advSession || []).filter(function (id) { return id !== t.dataset.id; });
        save(); render();
        if (!document.getElementById('modal').classList.contains('hidden')) openAdvanceForm(false);
        break;
      }

      case 'cloud-login': {
        var em = (document.getElementById('cl-email').value || '').trim();
        var code = (document.getElementById('cl-code').value || '').trim();
        if (!em || !code) { alert('اكتب الإيميل والكود'); return; }
        window.Cloud.signIn(em, code).then(function () {
          return window.Cloud.syncNow(DB, applyRemote);
        }).then(function (r) {
          alert(r === 'pulled' ? 'اتصلت بالسحابة، وبيانات السحابة أحدث فاتحمّلت.' : 'اتصلت بالسحابة.');
          render();
        }).catch(function (e) { alert(window.Cloud.friendly(e)); });
        break;
      }
      case 'cloud-sync': {
        window.Cloud.syncNow(DB, applyRemote).then(function (r) {
          alert(r === 'pulled' ? 'نزّلت أحدث نسخة من السحابة' : r === 'pushed' || r === 'pushed-first' ? 'طلّعت نسختك للسحابة' : r === 'error' ? 'مش قادر أزامن دلوقتي' : 'كله متزامن');
          render();
        });
        break;
      }
      case 'cloud-changepass': {
        var cur = document.getElementById('cl-cur').value || '';
        var n1 = document.getElementById('cl-new').value || '';
        var n2 = document.getElementById('cl-new2').value || '';
        if (n1.length < 6) { alert('الكود الجديد ٦ حروف على الأقل'); return; }
        if (n1 !== n2) { alert('الكود الجديد مش زي التاني'); return; }
        window.Cloud.changeCode(cur, n1).then(function () {
          alert('الكود اتغيّر. الكود القديم بقى مش شغال.');
          render();
        }).catch(function (e) { alert(e.message || 'مش قادر أغيّر الكود'); });
        break;
      }
      case 'cloud-restore': {
        var bk = cloudBackup();
        if (!bk) { alert('مفيش نسخة محفوظة على الجهاز.'); break; }
        if (!confirm('هترجع النسخة اللي كانت على الجهاز قبل آخر سحب من السحابة (' +
          new Date(bk.at).toLocaleString('ar-EG') + '). اللي على السحابة مش هيتغيّر دلوقتي. تمام؟')) break;
        DB = normalize(bk.data); window.__AG.DB = DB;
        save(); render();
        alert('رجعت نسخة الجهاز. لو عايز ترفعها للسحابة دوس «زامن دلوقتي».');
        break;
      }
      case 'cloud-logout': window.Cloud.signOut().then(function () { render(); }); break;
      case 'add-fitem': openFitemForm(); break;
      case 'save-fitem': {
        var fl = (document.getElementById('fi-label').value || '').trim();
        var fa = Number(document.getElementById('fi-amount').value);
        var fs = document.getElementById('fi-sign');
        if (!fl || !fa) { alert('اكتب اسم البند والمبلغ'); return; }
        DB.factoryItems.push({ id: uid('f'), week: weekOfDate(), label: fl, amount: (fs && fs.value === '-1' ? -fa : fa) });
        save(); closeModal(); render(); break;
      }
      case 'del-fitem': DB.factoryItems = DB.factoryItems.filter(function (x) { return x.id !== t.dataset.id; }); save(); render(); break;
      case 'add-oneoff': openOneoffForm(); break;
      case 'save-oneoff': {
        var nm = (document.getElementById('o-name').value || '').trim();
        var oa = Number(document.getElementById('o-amount').value);
        var od = document.getElementById('o-date').value || S.date;
        if (!nm || !oa) { alert('اكتب الاسم والمبلغ'); return; }
        var oc = document.getElementById('o-crew');
        DB.oneoffs.push({ id: uid('o'), name: nm, date: od, amount: oa, crewId: oc && oc.value ? oc.value : null });
        save(); closeModal(); render(); break;
      }
      case 'del-oneoff': DB.oneoffs = DB.oneoffs.filter(function (o) { return o.id !== t.dataset.id; }); save(); render(); break;

      case 'add-extra': openExtraForm(t.dataset.target || 'worker', t.dataset.id); break;
      case 'x-target': openExtraForm(t.dataset.v, S.extra && S.extra.crewId); break;
      case 'x-crew': S.extra.crewId = t.dataset.v; openExtraForm('crew', t.dataset.v); break;
      case 'x-label': { var li = document.getElementById('x-label'); if (li) li.value = t.dataset.v; break; }
      case 'x-sign': {
        S.extra.sign = Number(t.dataset.v);
        Array.prototype.forEach.call(modalCard.querySelectorAll('[data-act="x-sign"]'), function (b) { b.classList.toggle('on', Number(b.dataset.v) === S.extra.sign); });
        break;
      }
      case 'save-extra': {
        var label = (document.getElementById('x-label').value || '').trim();
        var xa = Number(document.getElementById('x-amount').value);
        if (!label || !xa) { alert('اكتب اسم البند والمبلغ'); return; }
        var rec2 = { id: uid('x'), week: C.weekStartOf(S.date), label: label, amount: xa * (S.extra.sign || 1) };
        if (S.extra.target === 'crew') { rec2.target = 'crew'; rec2.crewId = S.extra.crewId; }
        else { rec2.target = 'worker'; rec2.workerId = document.getElementById('x-worker').value; }
        DB.extras.push(rec2);
        save(); S.extra = null; closeModal(); render(); break;
      }
      case 'del-extra': DB.extras = DB.extras.filter(function (x) { return x.id !== t.dataset.id; }); save(); render(); break;

      case 'new': S.q = null; openQuickWorker(null); break;
      case 'new-full': { var qn = readQuick(); S.q = null; openWorkerForm(null, { name: qn.name || '', defPlace: qn.place || 'tile', defRole: qn.role || sectionDefaultRole(), payType: qn.place === 'truck' ? (qn.pay === 'trip' ? 'trip' : 'daily') : (qn.pay === 'daily' ? 'daily' : 'share'), rate: qn.pay === 'daily' ? qn.wage : '', crewId: (qn.crewId !== undefined ? qn.crewId : ((DB.settings.crews || [])[0] || {}).id), shareType: 'pct', shareValue: '', servesId: '', active: true }); break; }
      case 'q-place': { S.q = readQuick(); S.q.place = t.dataset.v; if (S.q.place === 'truck' && S.q.pay === 'share') S.q.pay = 'daily'; if (S.q.place !== 'truck' && S.q.pay === 'trip') S.q.pay = 'share'; openQuickWorker(S.q); break; }
      case 'q-pay': { S.q = readQuick(); S.q.pay = t.dataset.v; openQuickWorker(S.q); break; }
      case 'q-crew': {
        /* دوسة تانية على الطقم المختار بتشيله — يبقى «بدون طقم» */
        S.q = readQuick();
        var qcv = t.dataset.v || '';
        S.q.crewId = (qcv !== '' && qcv === S.q.crewId) ? null : (qcv || null);
        openQuickWorker(S.q); break;
      }
      case 'save-quick': saveQuickWorker(); break;
      case 'qadd': { var qi = document.getElementById(t.dataset.t); if (qi) { if (t.dataset.v === 'c') qi.value = ''; else qi.value = String((Number(qi.value) || 0) + Number(t.dataset.v)); } break; }
      case 'entry-more': { readEntryNum(); S.entry.more = !S.entry.more; openEntry(S.entry.workerId); break; }
      case 'tw-more': { readTileForm(); S.tw.more = !S.tw.more; openTileSheet(S.tw.recId, S.tw.workerId); break; }
      case 'set-sub': S.setSub = t.dataset.v; S.dirty = false; render(); break;
      case 'set-back':
        if (S.dirty) { collectSettings(); S.dirty = false; }
        S.setSub = null; render(); break;
      case 'set-save':
        collectSettings(); S.dirty = false; S.flash = 'اتحفظت التعديلات ✓'; render(); break;

      case 'mon-add': {
        var mnN = (document.getElementById('mon-new-name').value || '').trim();
        var mnA = Number((document.getElementById('mon-new-amount').value || '').trim());
        if (!mnN) { alert('اكتب اسم الشخص'); return; }
        var mw0 = { id: uid('w'), name: mnN, active: true, defPlace: 'monthly', defRole: null, payType: 'monthly',
          crewId: null, shareType: 'pct', shareValue: '', servesId: '', servesIds: [], chargeTo: '',
          rate: '', rateFrom: C.weekStartOf(C.todayStr()), salary: mnA > 0 ? mnA : '' };
        DB.workers.push(mw0);
        if (mnA > 0) setRate('salary.' + mw0.id, mnA, C.weekStartOf(C.todayStr()));
        save(); S.flash = 'اتضاف ' + mnN + ' ✓'; render(); break;
      }
      case 'mon-del': {
        var mwD = workerById(t.dataset.id);
        if (!mwD) break;
        var hasPays = (DB.payments || []).some(function (p) { return p.workerId === mwD.id; });
        if (!confirm(hasPays ? 'عليه دفعات مسجّلة — هيتشال من الشهري ودفعاته تفضل في السجل. تمام؟' : ('تحذف ' + mwD.name + '؟'))) break;
        if (hasPays) { mwD.active = false; }
        else { DB.workers = DB.workers.filter(function (x) { return x.id !== mwD.id; }); }
        save(); S.flash = 'اتشال من الشهري'; render(); break;
      }
      case 'st-toggle': {
        S.stmtOpen = S.stmtOpen || {};
        S.stmtOpen[t.dataset.v] = !S.stmtOpen[t.dataset.v];
        openWorkerStatement(S.stmtWid);
        break;
      }
      case 'st-mode': {
        S.payMode = t.dataset.v;
        Array.prototype.forEach.call(document.querySelectorAll('#st-split .chip'), function (b) {
          b.classList.toggle('on', b.dataset.v === S.payMode);
        });
        break;
      }
      /* تعديل يوم من كشف العامل: يفتح محرر اليوم نفسه (أمتار/سعر/مبلغ/مصاريف) وبعد الحفظ يرجع للكشف */
      case 'stmt-edit': {
        var widS = S.stmtWid, dtS = t.dataset.d;
        if (!widS || !dtS) break;
        S.dayEdit = null;
        openDayEdit(widS, dtS);
        break;
      }
      case 'de-mode': {
        if (!S.dayEdit) break;
        readDayEdit();
        S.dayEdit.mode = t.dataset.v;
        openDayEdit(S.dayEdit.wid, S.dayEdit.dt);
        break;
      }
      case 'de-save': {
        var de = S.dayEdit;
        if (!de) break;
        var mv = (document.getElementById('de-metres') || {}).value;
        var rv = (document.getElementById('de-rate') || {}).value;
        var av = (document.getElementById('de-amount') || {}).value;
        var rec = { mode: de.mode };
        if (de.mode === 'metres') {
          var mm = Number(mv || 0), rr = Number(rv || 0);
          if (!mm && !rr) { alert('اكتب الأمتار وسعر المتر'); return; }
          rec.metres = mm; rec.rate = rr;
        } else {
          var am = Number(av || 0);
          if (!am) { alert('اكتب المبلغ'); return; }
          rec.amount = am;
        }
        DB.days[de.dt] = DB.days[de.dt] || {};
        DB.days[de.dt].payOver = DB.days[de.dt].payOver || {};
        DB.days[de.dt].payOver[de.wid] = rec;
        save();
        S.dayEdit = null;
        openWorkerStatement(de.wid);
        break;
      }
      case 'de-clear': {
        var dc = S.dayEdit;
        if (!dc) break;
        if (DB.days[dc.dt] && DB.days[dc.dt].payOver) {
          delete DB.days[dc.dt].payOver[dc.wid];
          if (!Object.keys(DB.days[dc.dt].payOver).length) delete DB.days[dc.dt].payOver;
        }
        save();
        S.dayEdit = null;
        openWorkerStatement(dc.wid);
        break;
      }
      case 'de-cancel': {
        var dw = S.dayEdit && S.dayEdit.wid;
        S.dayEdit = null;
        if (dw) openWorkerStatement(dw); else closeModal();
        break;
      }
      /* خصم سلفة من راتب شهري: بيتسجل على الشهر وينزل من رصيد السلفة مرة واحدة */
      case 'mloan-deduct': {
        var mw = S.monthWid, mm2 = S.month || C.monthOf(S.date);
        if (!mw) break;
        var val2 = Number((document.getElementById('mlo-amount') || {}).value || 0);
        if (!val2) { alert('اكتب المبلغ'); return; }
        var bal2 = C.loanBook(DB, mw).remaining;
        if (val2 > bal2 + 0.001) { alert('الخصم أكبر من رصيد السلفة — الرصيد ' + money(bal2)); return; }
        DB.loanDeductions = DB.loanDeductions || [];
        DB.loanDeductions.push({ id: uid('ld'), workerId: mw, month: mm2, date: C.todayStr(), amount: val2 });
        save();
        openMonthlySheet(mw);
        break;
      }
      case 'stmt-x-add': {
        var widX = S.stmtWid;
        if (!widX) break;
        var nmX = ((document.getElementById('st-xname') || {}).value || '').trim();
        var amX = Number((document.getElementById('st-xamt') || {}).value || 0);
        if (!nmX) { alert('اكتب اسم البند'); return; }
        if (!amX) { alert('اكتب مبلغ البند'); return; }
        DB.extras = DB.extras || [];
        DB.extras.push({ id: uid('x'), week: C.weekStartOf(S.date), target: 'worker', workerId: widX, label: nmX, amount: amX });
        save();
        openWorkerStatement(widX);
        break;
      }
      case 'stmt-x-del': {
        var widXd = S.stmtWid;
        DB.extras = (DB.extras || []).filter(function (x) { return x.id !== t.dataset.id; });
        save();
        if (widXd) openWorkerStatement(widXd);
        break;
      }
      case 'st-pay': {
        var widP = S.stmtWid;
        if (!widP) break;
        var wsP = C.weekStartOf(S.date);
        var rP = C.computeWeek(DB, wsP).rows[widP];
        if (!rP) break;
        var amtP = Number((document.getElementById('st-pay') || {}).value || 0);
        if (!amtP || amtP <= 0) { alert('اكتب المبلغ اللي دفعته'); return; }
        var remP = C.R(rP.net - (rP.settled ? rP.paid : 0));
        var diffP = C.R(remP - amtP);
        DB.payouts = DB.payouts || [];
        DB.payouts.push({ id: uid('po'), workerId: widP, week: wsP, date: S.date, amount: amtP,
                          closes: Math.abs(diffP) >= 0.5 && S.payMode === 'close' });
        save();
        S.payMode = null;
        openWorkerStatement(widP);
        break;
      }
      case 'st-deduct': {
        var widD = S.stmtWid;
        if (!widD) break;
        var wsD = C.weekStartOf(S.date);
        var loanD = C.loanBook(DB, widD);
        var prevD = C.loanDeductInWeek(DB, widD, wsD);
        var amtD = Number((document.getElementById('st-loan') || {}).value || 0);
        var roomD = C.R(loanD.remaining + prevD.total);
        if (!isFinite(amtD) || amtD < 0) { alert('المبلغ مش صح'); return; }
        if (amtD > roomD + 0.001) { alert('الخصم أكبر من رصيد السلفة — الرصيد ' + money(roomD)); return; }
        DB.loanDeductions = (DB.loanDeductions || []).filter(function (d) {
          return !(d.workerId === widD && C.weekOfLoanDeduct(d) === wsD);
        });
        if (amtD > 0) {
          var loanFirst = loanD.loans[0];
          DB.loanDeductions.push({ id: uid('ld'), workerId: widD, loanId: loanFirst ? loanFirst.id : '',
                                   week: wsD, date: S.date, amount: amtD });
        }
        save();
        openWorkerStatement(widD);
        break;
      }
      case 'loans': openLoanHistory(); break;
      case 'loan-new': openLoanForm(t.dataset.id || null); break;
      case 'save-loan': {
        var lw = (document.getElementById('loan-w') || {}).value;
        var la = Number((document.getElementById('loan-amount') || {}).value || 0);
        var ldt = (document.getElementById('loan-date') || {}).value || S.date;
        var ln = ((document.getElementById('loan-note') || {}).value || '').trim();
        if (!lw || !workerById(lw)) { alert('اختار العامل'); return; }
        if (!la || la <= 0) { alert('اكتب مبلغ السلفة'); return; }
        DB.loans = DB.loans || [];
        DB.loans.push({ id: uid('ln'), workerId: lw, date: ldt, amount: la, note: ln });
        save();
        if (S.stmtWid === lw) openWorkerStatement(lw); else openLoanHistory();
        break;
      }
      case 'del-loan': {
        if (!confirm('تحذف السلفة وكل خصوماتها؟')) break;
        DB.loans = (DB.loans || []).filter(function (l) { return l.id !== t.dataset.id; });
        DB.loanDeductions = (DB.loanDeductions || []).filter(function (d) { return d.loanId !== t.dataset.id; });
        save(); openLoanHistory(); break;
      }
      case 'del-loand': {
        DB.loanDeductions = (DB.loanDeductions || []).filter(function (d) { return d.id !== t.dataset.id; });
        save(); openLoanHistory(); break;
      }
      case 'crew-stmt': openCrewStatement(t.dataset.id); break;
      case 'pay-sheet': openPayoutSheet(t.dataset.id); break;
      case 'po-quick': { var pq = document.getElementById('po-amount'); if (pq) pq.value = t.dataset.v; break; }
      case 'save-payout': {
        var poA = Number((document.getElementById('po-amount').value || 0));
        var poD = document.getElementById('po-date').value || S.date;
        if (!poA) { alert('اكتب المبلغ اللي دفعته'); return; }
        DB.payouts = DB.payouts || [];
        DB.payouts.push({ id: uid('po'), workerId: S.payoutWid, week: C.weekStartOf(S.date), date: poD, amount: poA });
        save(); S.flash = 'اتسجل الدفع ✓'; closeModal(); render(); break;
      }
      case 'del-payout': {
        DB.payouts = (DB.payouts || []).filter(function (p) { return p.id !== t.dataset.id; });
        save();
        if (S.stmtWid) openWorkerStatement(S.stmtWid); else openPayoutSheet(S.payoutWid);
        break;
      }
      case 'msheet': openMonthlySheet(t.dataset.id); break;
      case 'mmonth': {
        S.month = monthShift(S.month || C.monthOf(S.date), Number(t.dataset.d));
        openMonthlySheet(S.monthWid); break;
      }
      case 'mpay': openMonthlyPay(); break;
      case 'mpay-quick': { var mpq = document.getElementById('mp-amount'); if (mpq) mpq.value = t.dataset.v; break; }
      case 'save-mpay': {
        var mpA = Number((document.getElementById('mp-amount').value || 0));
        var mpD = document.getElementById('mp-date').value || S.date;
        if (!mpA) { alert('اكتب مبلغ الدفعة'); return; }
        DB.payments = DB.payments || [];
        DB.payments.push({ id: uid('pay'), workerId: S.monthWid, month: S.month || C.monthOf(mpD), amount: mpA, date: mpD });
        save();
        S.flash = null;
        openMonthlySheet(S.monthWid);
        break;
      }
      case 'del-mpay': {
        DB.payments = (DB.payments || []).filter(function (p) { return p.id !== t.dataset.id; });
        save(); openMonthlySheet(S.monthWid); break;
      }
      case 'edit': openWorkerForm(t.dataset.id); break;
      case 'wstmt': openWorkerStatement(t.dataset.id); break;
      case 'wsearch-pick': {
        var wl2 = document.getElementById('w-list');
        if (wl2) { wl2.hidden = true; wl2.innerHTML = ''; }
        var wi2 = document.getElementById('wsearch');
        if (wi2) wi2.value = '';
        openWorkerStatement(t.dataset.id);
        break;
      }
      case 'close': S.entry = null; S.form = null; closeModal(); break;
      case 'save-worker': saveWorker(); break;
      case 'worker-off': {
        var ww = workerById(S.editing);
        if (ww) { ww.active = ww.active === false; save(); }
        S.form = null; closeModal(); render(); break;
      }
      case 'f-place': { S.form = readForm(); S.form.defPlace = t.dataset.v; openWorkerForm(S.editing, S.form); break; }
      case 'f-role': { S.form = readForm(); S.form.defRole = tog(S.form.defRole, t.dataset.v, sectionDefaultRole()); openWorkerForm(S.editing, S.form); break; }
      case 'f-crew': {
        /* دوسة تانية على الطقم المختار بتشيله — يبقى «بدون طقم» */
        S.form = readForm();
        var fcv = t.dataset.v || '';
        S.form.crewId = (fcv !== '' && fcv === S.form.crewId) ? null : (fcv || null);
        openWorkerForm(S.editing, S.form); break;
      }
      case 'f-pay': { S.form = readForm(); S.form.payType = t.dataset.v; openWorkerForm(S.editing, S.form); break; }
      case 'f-charge': { S.form = readForm(); S.form.chargeTo = t.dataset.v; openWorkerForm(S.editing, S.form); break; }
      case 'charge-week': {
        /* بيتعالج في حدث التغيير تحت — الضغط لوحده بياخد القيمة القديمة */
        break;
      }
      case 'f-serves': {
        S.form = readForm();
        var sv = (S.form.servesIds || []).slice();
        var si = sv.indexOf(t.dataset.v);
        if (si === -1) sv.push(t.dataset.v); else sv.splice(si, 1);
        S.form.servesIds = sv;
        openWorkerForm(S.editing, S.form); break;
      }
      case 'f-sharetype': { S.form = readForm(); S.form.shareType = t.dataset.v; openWorkerForm(S.editing, S.form); break; }
      case 'f-truck': { S.form = readForm(); S.form.payType = t.dataset.v === 'trip' ? 'trip' : 'daily'; openWorkerForm(S.editing, S.form); break; }

      case 'crew-add': {
        DB.settings.crews.push({ id: uid('c'), name: 'طقم جديد', rate: 0 });
        save(); render(); break;
      }
      case 'crew-del': {
        if (!confirm('تحذف الطقم؟ الأعضاء هيفضلوا من غير طقم.')) return;
        DB.settings.crews = DB.settings.crews.filter(function (c) { return c.id !== t.dataset.id; });
        DB.workers.forEach(function (w) { if (w.crewId === t.dataset.id) w.crewId = null; });
        save(); render(); break;
      }

      case 'extra-name-add': DB.settings.extraNames = (DB.settings.extraNames || []).concat(['بند جديد']); save(); render(); break;
      case 'extra-name-del': DB.settings.extraNames.splice(Number(t.dataset.i), 1); save(); render(); break;

      case 'export': {
        var blob = new Blob([JSON.stringify(DB, null, 2)], { type: 'application/json' });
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
        inp.style.position = 'fixed'; inp.style.left = '-9999px';
        document.body.appendChild(inp);
        inp.onchange = function () {
          var f = inp.files[0]; if (!f) return;
          var fr = new FileReader();
          fr.onload = function () {
            try {
              var obj = JSON.parse(fr.result);
              if (!obj.workers || !obj.settings) throw new Error('bad');
              var nW = (obj.workers || []).length;
              var nD = Object.keys(obj.days || {}).filter(function (k) {
                var d = obj.days[k] || {};
                return (Object.keys(d.entries || {}).length || (d.tileWork || []).length ||
                        (d.trips || []).length || Object.keys(d.crewMetres || {}).length ||
                        Object.keys(d.attendance || {}).length);
              }).length;
              if (!confirm('النسخة اللي في الملف فيها ' + nW + ' عامل و' + nD + ' يوم فيه شغل.\n' +
                'هيتم استبدال البيانات اللي على الجهاز بالنسخة دي، واللي على الجهاز هيتحفظ كنسخة أمان. تمام؟')) return;
              /* نسخة أمان من اللي على الجهاز قبل ما نستبدله */
              try { localStorage.setItem('agoor_backup_pre_import_' + Date.now(), JSON.stringify(DB)); } catch (e) { }
              var fromV = Number(obj.v || 1);
              DB = normalize(fromV <= 1 ? migrate(obj) : migrateDb(obj, fromV));
              window.__AG.DB = DB;
              save(); render(); alert('تم استيراد النسخة. اللي كان على الجهاز اتحفظ كنسخة أمان.');
            } catch (err) { alert('الملف مش صالح.'); }
            if (inp.parentNode) inp.parentNode.removeChild(inp);
          };
          fr.readAsText(f);
        };
        inp.click(); break;
      }
      case 'clear': {
        if (!confirm('هيتم مسح كل العمال والبيانات. متأكد؟')) return;
        if (!confirm('آخر تأكيد: مفيش رجوع بعد المسح غير بنسخة احتياطية.')) return;
        DB = emptyDB(); window.__AG.DB = DB; save(); render();
        /* المسح المتعمّد لازم يوصل للسحابة، عشان ما ترجعش البيانات لوحدها */
        if (window.Cloud && window.Cloud.state.user) window.Cloud.push(DB, Date.now(), { confirmed: true });
        break;
      }
      case 'print': printSheet(); break;
    }
  });

  /* الحقول الرقمية بتتحفظ أول ما تتغيّر */
  document.addEventListener('input', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) return;
    var act = t.dataset.act;
    var d = dayData(S.date, true);
    if (S.tab === 'settings' && S.setSub && ['rate', 'set', 'crew-name', 'prod-name', 'extra-name'].indexOf(act) !== -1) markDirty();
    if (act === 'daysearch') {
      /* خانة البحث في شاشة اليوم: قايمة نتايج تحت الخانة بس — الصفحة مش بتتحرك وانت بتكتب.
         النزول لمربع العامل بيحصل لما تدوس على الاسم من القايمة. */
      var qd = String(t.value || '').trim();
      var qlist = document.getElementById('q-day-list');
      var qhits = qd ? activeWorkers().filter(function (x) { return x.name.indexOf(qd) !== -1; }).slice(0, 6) : [];
      if (qlist) {
        qlist.innerHTML = qhits.map(function (x) {
          return '<button class="sritem" data-act="daysearch-pick" data-w="' + x.id + '">' +
            '<span class="srn">' + esc(x.name) + '</span>' +
            '<span class="srp">' + esc(PLACE[x.defPlace || 'tile'] || '') + '</span></button>';
        }).join('');
        qlist.hidden = !qhits.length;
      }
      return;
    }
    if (act === 'st-pay-live') { stmtPayLive(); return; }
    if (act === 'picksearch') {
      var qv = String(t.value || '').trim();
      var box = t.closest('.sheet') || document;
      Array.prototype.forEach.call(box.querySelectorAll('.looselist .pick, .chips .chip'), function (el) {
        var nmEl = el.querySelector('.pn');
        var txt = nmEl ? nmEl.textContent : (el.textContent || '');
        el.style.display = (!qv || txt.indexOf(qv) !== -1) ? '' : 'none';
      });
      return;
    }
    if (act === 'tilework-metres') {
      var trec = (d.tileWork || []).filter(function (r) { return r.id === t.dataset.id; })[0];
      if (trec) {
        trec.metres = t.value; save();
        var tinfo = tileRecordInfo(trec, C.defaultRates(DB, weekOfDate()), weekOfDate());
        var tamt = t.parentElement.querySelector('.amt');
        if (tamt) tamt.textContent = fmt(tinfo.total) + ' ج';
        var twho = t.parentElement.parentElement.querySelector('.twwho');
        if (twho) twho.innerHTML = tinfo.who + (tinfo.sub ? ' · ' + esc(tinfo.sub) : '');
      }
    } else if (act === 'crew-metres') {
      var ccid = t.dataset.crew, pid = t.dataset.prod;
      if (!d.crewMetres[ccid] || typeof d.crewMetres[ccid] !== 'object') d.crewMetres[ccid] = {};
      d.crewMetres[ccid][pid] = t.value; save();
      var blk = t.closest('.crewblock') || t.closest('.sheet') || t.parentElement;
      crewSumNow(blk, ccid);
    } else if (act === 'wsearch') {
      /* بحث العمال: نتايج تحت الخانة بس — الصفحة والليستة مش بتتحرك وانت بتكتب */
      var q = t.value.trim();
      var wl = document.getElementById('w-list');
      var whits = q ? DB.workers.filter(function (x) { return (x.name || '').indexOf(q) !== -1; }).slice(0, 6) : [];
      if (wl) {
        wl.innerHTML = whits.map(function (x) {
          return '<button class="sritem" data-act="wsearch-pick" data-id="' + x.id + '">' +
            '<span class="srn">' + esc(x.name) + '</span>' +
            '<span class="srp">' + esc(workerSub(x) || '') + '</span></button>';
        }).join('');
        wl.hidden = !whits.length;
      }
    }
  });

  document.addEventListener('change', function (e) {
    /* تغيير العامل في سطر البلاط: الدور يتبع العامل الجديد بدل ما يفضل دور اللي قبله */
    if (e.target && e.target.id === 'tw-worker') {
      readTileForm();
      var twNew = e.target.value;
      var twW = workerById(twNew);
      S.tw.workerId = twNew;
      /* لو المستخدم اختار الدور بنفسه، اختياره بيفضل — غير كده الدور يتبع العامل الجديد */
      if (twW && !S.tw.roleTouched) S.tw.role = C.payRole(twW.defRole) || 'gali';
      S.tw.partners = (S.tw.partners || []).filter(function (id) { return id !== twNew; });
      openTileSheet(S.tw.recId, twNew, null, true);
      return;
    }
    /* اختيار العامل في نافذة تسجيل اليوم: مالوش data-act، فلازم يتعامل قبل الفلتر */
    if (e.target && e.target.id === 'e-worker') {
      /* عامل تاني = يومية وحالة جديدة: منسحبش أرقام اللي قبله */
      if (S.entry) {
        var nextW = e.target.value;
        if (S.entry.workerId !== nextW) S.entry = { place: S.entry.place, more: S.entry.more };
        S.entry.workerId = nextW;
        openEntry(nextW);
      }
      return;
    }
    var t = e.target.closest('[data-act]');
    if (!t) return;
    var act = t.dataset.act;
    var ws = weekOfDate();
    if (act === 'rate') {
      /* خانة السعر لو اتفضّت ما بتصفّرش السعر — بترجع للي كان */
      if (String(t.value).trim() === '') { render(); return; }
      setRate(t.dataset.key, t.value, C.weekStartOf(C.todayStr())); render();
    }
    else if (act === 'mond') {
      var mwM = workerById(t.dataset.id);
      if (!mwM) return;
      var ddM = dayData(S.date, true);
      ddM.monDays = ddM.monDays || {};
      var mvM = String(t.value).trim();
      if (mvM === '' || Number(mvM) <= 0) { delete ddM.monDays[mwM.id]; }
      else { ddM.monDays[mwM.id] = { amount: Number(mvM) }; }
      save(); render();
    }
    else if (act === 'charge-week') {
      var cwid = t.dataset.id;
      var cws = weekOfDate();
      DB.chargeWeek[cws] = DB.chargeWeek[cws] || {};
      DB.chargeWeek[cws][cwid] = t.value || 'factory';
      save(); render();
    }
    else if (act === 'crew-name') { var c = crewById(t.dataset.id); if (c) { c.name = t.value; save(); } }
    else if (act === 'prod-name') {
      var pc = crewById(t.dataset.crew);
      var pr2 = pc && (pc.products || []).filter(function (x) { return x.id === t.dataset.prod; })[0];
      if (pr2) { pr2.name = t.value; save(); }
    }
    else if (act === 'prod-add') {
      var pc2 = crewById(t.dataset.crew);
      if (pc2) {
        pc2.products = pc2.products || [];
        var nid = 'p' + (Date.now().toString(36).slice(-4));
        pc2.products.push({ id: nid, name: 'منتج جديد', rate: 0 });
        save(); render();
      }
    }
    else if (act === 'prod-del') {
      var pc3 = crewById(t.dataset.crew);
      if (pc3) { pc3.products = (pc3.products || []).filter(function (x) { return x.id !== t.dataset.prod; }); save(); render(); }
    }
    else if (act === 'crew-owner') {
      var co = crewById(t.dataset.id);
      if (co) { co.ownerId = t.value || null; save(); render(); }
    }
    else if (act === 'set') { DB.settings[t.dataset.k] = t.value; save(); }
    else if (act === 'extra-name') { DB.settings.extraNames[Number(t.dataset.i)] = t.value; save(); }
    else if (act === 'tp-count') {
      var dC = dayData(S.date, true);
      dC.trips.forEach(function (tr) { if (tr.id === t.dataset.id) tr.count = Math.max(1, Number(t.value || 1)); });
      save(); render();
    }
    else if (act === 'line-amount') {
      var ddL = dayData(S.date, true);
      ddL.entries = ddL.entries || {};
      var wL = t.dataset.w, vL = Number(t.value || 0);
      if (ddL.entries[wL]) {
        if (t.dataset.kind === 'daily') ddL.entries[wL].rate = vL;
        else if (t.dataset.kind === 'truckday') ddL.entries[wL].rate = vL;
        save(); render();
      }
    }
    else if (act === 'trip-amount') {
      var d = dayData(S.date, true);
      d.trips.forEach(function (tr) { if (tr.id === t.dataset.id) tr.amount = Number(t.value || 0); });
      save(); render();
    }
    else if (act === 'entry-metres' || act === 'crew-metres') { render(); }
    if (S.tab === 'settings' && S.setSub &&
        ['rate', 'set', 'crew-name', 'prod-name', 'extra-name', 'crew-owner', 'mon-name', 'mon-amount', 'prod-add', 'prod-del', 'charge-week'].indexOf(act) !== -1) {
      S.dirty = false; setSaveState('saved');
    }
  });

  /* ---------- بيانات تجريبية ---------- */
  function demoDB() {
    var ws = C.weekStartOf(C.todayStr());
    var days = C.workDays(ws);
    var db = emptyDB();
    db.settings.tileRates = { bresta: 25, makana: 20, ardiya: 18, gali: 30, taneem: 15 };
    db.settings.crews = [
      { id: 'c1', name: 'طقم محمد شعبان', rate: 17, ownerId: null,
        products: [{ id: 'p1', name: 'إنترلوك', rate: 17 }, { id: 'p2', name: 'بندورة', rate: 10 }] },
      { id: 'c2', name: 'طقم عبده مناور', rate: 15, ownerId: null,
        products: [{ id: 'p1', name: 'إنترلوك', rate: 15 }, { id: 'p2', name: 'بندورة', rate: 10 }] }];
    var W = function (name, place, role, payType, crewId, shareValue, servesId, rate) {
      var w = { id: uid('w'), name: name, defPlace: place, defRole: role, payType: payType, rate: rate === undefined ? '' : rate, rateFrom: '2000-01-01',
                crewId: crewId || null, shareType: 'pct', shareValue: shareValue === undefined ? '' : shareValue,
                servesId: servesId || '', active: true };
      db.workers.push(w); return w;
    };
    var sabry = W('صابر محمد', 'tile', 'bresta', 'metre');
    var ragab = W('رجب عبدالله', 'tile', 'makana', 'metre');
    var hasan = W('حسن علي', 'tile', 'ardiya', 'metre', null, '', sabry.id);
    var mostafa = W('مصطفى كمال', 'tile', 'ardiya', 'metre', null, '', sabry.id);
    var sid = W('سيد إبراهيم', 'tile', 'gali', 'metre');
    var amr = W('عمرو سالم', 'tile', 'taneem', 'metre');
    var m1 = W('محمد شعبان', 'interlock', null, 'share', 'c1', '');
    var m2 = W('عيد رمضان', 'interlock', null, 'daily', 'c1', '', null, 350);
    var m3 = W('كريم فتحي', 'interlock', null, 'daily', 'c1', '', null, 450);
    var m4 = W('سيد عبدالعال', 'interlock', null, 'daily', 'c1', '', null, 100);
    var m5 = W('عبده مناور', 'interlock', null, 'owner', 'c2', '');
    var m6 = W('طارق سليم', 'interlock', null, 'covered', 'c2', '');
    var m7 = W('إبراهيم فؤاد', 'interlock', null, 'covered', 'c2', '');
    var m8 = W('حسام الدين', 'interlock', null, 'covered', 'c2', '');
    db.settings.crews[0].ownerId = m1.id;
    db.settings.crews[1].ownerId = m5.id;
    var drv = W('درويش عبداللطيف', 'truck', null, 'daily');
    var wrk = W('عاطف سعد', 'truck', null, 'trip');
    var wrk2 = W('سامح رشاد', 'truck', null, 'trip');

    var tm = [120, 95, 140, 110, 130, 80];
    var c1m = [70, 75, 80, 65, 70, 0];
    var c2m = [45, 50, 55, 50, 40, 0];
    days.forEach(function (dt, i) {
      var d = { tileWork: [], entries: {}, crewMetres: {}, trips: [] };
      /* بريستا: صابر وفردَي الأرضية اللي بيخدموه في نفس السطر */
      d.tileWork.push({ id: uid('tw'), role: 'bresta', metres: tm[i], workers: [sabry.id, hasan.id, mostafa.id], split: 'half' });
      if (i !== 3) d.tileWork.push({ id: uid('tw'), role: 'makana', metres: tm[i] - 20, workers: [ragab.id], split: 'half' });
      /* جالي وتنعيم: سيد بيعمل الاتنين في نفس اليوم، والتنعيم ساعات معاه عمرو على نفس الأمتار */
      d.tileWork.push({ id: uid('tw'), role: 'gali', metres: Math.round(tm[i] * 0.8), workers: [sid.id], split: 'half' });
      d.tileWork.push({ id: uid('tw'), role: 'taneem', metres: Math.round(tm[i] * 0.6), workers: (i % 2 === 0) ? [sid.id, amr.id] : [amr.id], split: 'half' });
      if (i === 2) d.entries[sid.id] = { place: 'interlock', crewId: 'c1' };
      if (i === 4) d.entries[sid.id] = { place: 'truck' };
      [m1, m2, m3, m4].forEach(function (w) { if (i < 5) d.entries[w.id] = { place: 'interlock', crewId: 'c1' }; });
      [m5, m6, m7, m8].forEach(function (w) { if (i < 5) d.entries[w.id] = { place: 'interlock', crewId: 'c2' }; });
      if (i === 5) { [m1, m2, m3].forEach(function (w) { d.entries[w.id] = { place: 'interlock', crewId: 'c1', takhlee: true, rate: 300 }; }); }
      d.crewMetres.c1 = { p1: c1m[i], p2: Math.round(c1m[i] * 0.3) };
      d.crewMetres.c2 = { p1: c2m[i], p2: Math.round(c2m[i] * 0.25) };
      if (i < 5) d.entries[drv.id] = { place: 'truck' };
      if (i !== 4) d.trips.push({ id: uid('t'), amount: 250, workerIds: [wrk.id] });
      if (i % 2 === 0 && i < 5) d.trips.push({ id: uid('t'), amount: 250, workerIds: [wrk.id, wrk2.id] });
      db.days[dt] = d;
    });
    db.advances.push({ id: uid('a'), workerId: m3.id, date: days[0], amount: 200 });
    db.advances.push({ id: uid('a'), workerId: m2.id, date: days[3], amount: 300 });
    db.advances.push({ id: uid('a'), workerId: sid.id, date: days[2], amount: 300 });
    db.advances.push({ id: uid('a'), workerId: db.workers[2].id, date: days[1], amount: 200 });
    db.advances.push({ id: uid('a'), workerId: drv.id, date: days[3], amount: 300 });
    db.advances.push({ id: uid('a'), workerId: wrk.id, date: days[4], amount: 200 });
    db.advances.push({ id: uid('a'), workerId: m5.id, date: days[5], amount: 600, week: C.addDays(ws, 7) });
    db.extras.push({ id: uid('x'), week: ws, target: 'crew', crewId: 'c1', label: 'رص بلاطات', amount: 1000 });
    db.extras.push({ id: uid('x'), week: ws, target: 'worker', workerId: sid.id, label: 'بدل سفر', amount: 150 });
    db.factoryItems.push({ id: uid('f'), week: ws, label: 'تكسير العلب', amount: -400 });
    db.oneoffs.push({ id: uid('o'), date: days[1], name: 'محمود عبد الحميد', amount: 300, crewId: 'c2' });
    db.oneoffs.push({ id: uid('o'), date: days[4], name: 'صبي التنضيف', amount: 200, crewId: null });
    db.v = SCHEMA;
    return db;
  }

  function applyRemote(data) {
    if (!data) return;
    try { localStorage.setItem('agoor_before_cloud_pull_' + Date.now(), JSON.stringify(DB)); } catch (e) { }
    DB = normalize(data);
    try { localStorage.setItem(KEY, JSON.stringify(DB)); } catch (e) { }
    window.__AG.DB = DB;
    render();
  }

  /* ---------- التشغيل ---------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('./sw.js').catch(function () { }); });
  }
  render();
  if (!DEMO && window.Cloud && window.Cloud.state.configured) {
    window.Cloud.init().then(function (signed) {
      if (signed) return window.Cloud.syncNow(DB, applyRemote);
    });
    window.Cloud.onChange(function () { if (S.tab === 'settings') render(); });
  }
  if (/[?&]print=1/.test(location.search)) previewSheet();
  window.__AG = { DB: DB, C: C, openTileSheet: openTileSheet, openEntry: openEntry, openWorkerStatement: openWorkerStatement };
})();

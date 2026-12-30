/* حسابات الأجور — النسخة ٢: العامل بيشتغل في أكتر من مكان في الأسبوع */
(function (g) {
  'use strict';

  var R = function (x) { return Math.round((Number(x) + Number.EPSILON) * 100) / 100; };
  /* قسمة مبلغ على عدد: النصيب ثابت، والباقي من التقريب على أول واحد عشان الإجمالي يفضل مظبوط */
  function splitEven(total, n) {
    n = Number(n) || 0;
    if (n <= 0) return [];
    var t = R(total);
    var base = R(t / n);
    var out = [];
    for (var i = 0; i < n; i++) out.push(base);
    out[0] = R(t - R(base * (n - 1)));
    return out;
  }
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) { var p = String(s).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function todayStr() { return ymd(new Date()); }
  function addDays(dateStr, n) { var d = parseYmd(dateStr); d.setDate(d.getDate() + n); return ymd(d); }

  /* السبت بداية الأسبوع، والجمعة راحة */
  function weekStartOf(dateStr) {
    var d = parseYmd(dateStr);
    var back = (d.getDay() + 1) % 7;   /* السبت 0 ... الجمعة 6 */
    d.setDate(d.getDate() - back);
    return ymd(d);
  }
  function workDays(startStr) {
    var out = [], i;
    for (i = 0; i < 6; i++) out.push(addDays(startStr, i));
    return out;
  }
  /* يوم فيه شغل حقيقي (الحضور لوحده مش شغل) */
  function dayHasData(d) {
    if (!d) return false;
    return !!((d.tileWork || []).length || Object.keys(d.entries || {}).length ||
              Object.keys(d.crewMetres || {}).length || (d.trips || []).length);
  }
  /* أيام الأسبوع: السبت للخميس. والجمعة اللي قبل السبت بتتحسب مع الأسبوع ده —
     شغل الجمعة بيتصرف مع خميس الأسبوع اللي بعدها */
  function weekDays(db, startStr) {
    var out = workDays(startStr);
    var prevFri = addDays(startStr, -1);
    if (dayHasData(db && db.days && db.days[prevFri])) out.unshift(prevFri);
    return out;
  }
  /* الأسبوع اللي بيتحسب فيه شغل اليوم: شغل الجمعة بيروح للأسبوع اللي بعدها */
  function workWeekOf(dateStr) {
    var ws = weekStartOf(dateStr);
    return parseYmd(dateStr).getDay() === 5 ? addDays(ws, 7) : ws;
  }
  function dayName(dateStr) { return DAY_NAMES[parseYmd(dateStr).getDay()]; }
  function shortDate(dateStr) {
    var d = parseYmd(dateStr);
    return d.getDate() + ' ' + MONTHS[d.getMonth()];
  }
  function weekLabel(startStr) {
    var end = addDays(startStr, 5);
    return shortDate(startStr) + ' — ' + shortDate(end) + ' ' + parseYmd(end).getFullYear();
  }

  /* ---------- الأسعار: كل سعر ليه تاريخ سريان ---------- */
  var TILE_ROLE_IDS = ['bresta', 'makana', 'ardiya', 'gali', 'taneem'];
  /* نوع العامل في البلاط: المقشطة واحدة — والمرحلة (جلي ولا تنعيم) بتتحدد على سطر اليوم */
  var WORKER_ROLE_IDS = ['bresta', 'makana', 'ardiya', 'mokashta'];
  function payRole(role) { return role === 'mokashta' ? 'gali' : role; }

  /* قيمة سعر في أسبوع معيّن: آخر تعديل ساري قبل الأسبوع ده */
  function rateAt(db, key, weekStart, fallback) {
    var h = (db.rateHistory || {})[key];
    if (!h || !h.length) return fallback;
    var best = null;
    h.forEach(function (e) {
      if (String(e.from) <= String(weekStart) && (!best || String(e.from) > String(best.from))) best = e;
    });
    if (!best) h.forEach(function (e) { if (!best || String(e.from) < String(best.from)) best = e; });
    return best ? Number(best.value) : fallback;
  }

  function defaultRates(db, weekStart) {
    var s = db.settings || {};
    var tile = {};
    TILE_ROLE_IDS.forEach(function (r) {
      tile[r] = rateAt(db, 'tile.' + r, weekStart, Number((s.tileRates || {})[r] || 0));
    });
    var crews = {};
    (s.crews || []).forEach(function (c) {
      var map = {};
      var prods = c.products || [];
      if (!prods.length) prods = [{ id: 'p1', name: 'إنترلوك', rate: Number(c.rate || 0) }];
      prods.forEach(function (pr) {
        map[pr.id] = rateAt(db, 'product.' + c.id + '.' + pr.id, weekStart,
          rateAt(db, 'crew.' + c.id, weekStart, Number(pr.rate || 0)));
      });
      crews[c.id] = map;
    });
    var truck = {
      driver: rateAt(db, 'truck.driver', weekStart, Number(((s.truck || {}).driver) || 0)),
      worker: rateAt(db, 'truck.worker', weekStart, Number(((s.truck || {}).worker) || 0)),
      trip: rateAt(db, 'truck.trip', weekStart, Number(((s.truck || {}).trip) || 0))
    };
    return { tile: tile, crews: crews, truck: truck };
  }

  /* سعر اليوم للعامل: سعره الخاص لو حاطه، وإلا سعر الدور/القسم الساري في الأسبوع */
  function rateFor(w, rates, role, weekStart) {
    var own = (w.rate !== null && w.rate !== undefined && w.rate !== '') ? Number(w.rate) : null;
    /* السعر الخاص بيسري من أسبوع التغيير نفسه، والأسابيع اللي قبله تفضل بسعرها القديم */
    var ownOk = own !== null && (!weekStart || !w.rateFrom || weekStartOf(w.rateFrom) <= String(weekStart));
    var R2 = rates || { tile: {}, crews: {}, truck: {} };
    role = payRole(role);
    if (role && (R2.tile || {})[role] !== undefined) {
      /* المقشطة سعرها الخاص بيسري على مرحلتي الجلي والتنعيم */
      var ownRoles = (w.defRole === 'mokashta') ? ['gali', 'taneem'] : [w.defRole];
      if (ownOk && (ownRoles.indexOf(role) !== -1 || !w.defRole)) return own;
      return Number((R2.tile || {})[role] || 0);
    }
    if (role === 'driver') return ownOk ? own : Number((R2.truck || {}).driver || 0);
    if (role === 'worker') return ownOk ? own : Number((R2.truck || {}).worker || 0);
    return ownOk ? own : 0;
  }

  /* يومية عضو الطقم: سعره الخاص، وإلا السعر المسجّل باسمه، وإلا صفر */
  function crewWage(db, w, weekStart) {
    var own = (w.rate === null || w.rate === undefined || w.rate === '') ? 0 : Number(w.rate);
    return rateAt(db, 'wage.' + w.id, weekStart, own);
  }

  /* يومية حر: مبلغ بيتكتب لكل يوم لوحده — من غير أمتار ومن غير تقسيمة طقم.
     الافتراضي: سعر العامل نفسه لو له سعر، وإلا «يومية حر الافتراضية» من الإعدادات */
  function freeDayRateOf(db, w, weekStart) {
    var s = (db && db.settings) || {};
    var fallback = Number(s.freeDayRate || 0);
    if (!isFinite(fallback) || fallback <= 0) fallback = 300;
    if (!w) return R(fallback);
    var own = 0;
    if ((w.defPlace || '') === 'truck') own = rateFor(w, defaultRates(db, weekStart), 'driver', weekStart);
    else if ((w.payType || '') === 'daily') own = crewWage(db, w, weekStart);
    else own = Number(w.rate || 0);
    if (!isFinite(own) || own <= 0) own = 0;
    return R(own > 0 ? own : fallback);
  }

  /* أرضية ممكن يخدم أكتر من صانع: servesIds مصفوفة، وبنقرأ servesId القديمة كمان */
  function servesOf(w) {
    if (!w) return [];
    if (w.servesIds && w.servesIds.length) return w.servesIds.slice();
    return w.servesId ? [w.servesId] : [];
  }

  /* فرد الأرضية على سطر بلاط: بيخدم أي صانع موجود في السطر، أو دوره أرضية وفيه صانع معاه */
  function tileHelpers(ids, byId) {
    var hasMaker = ids.some(function (id) {
      var w = byId[id];
      return w && (w.defRole || '') !== 'ardiya';
    });
    return ids.filter(function (id) {
      var w = byId[id];
      if (!w) return false;
      if (servesOf(w).some(function (sid) { return ids.indexOf(sid) !== -1; })) return true;
      return hasMaker && w.defRole === 'ardiya';
    });
  }

  /* الأمتار المحسوبة للعامل في يوم: فرد الأرضية بياخد أمتار الصانع اللي بيخدمه */
  function metresOf(entry, w, dayData, allWorkers) {
    if (!entry) return 0;
    var own = (entry.metres === null || entry.metres === undefined || entry.metres === '') ? 0 : Number(entry.metres);
    var serves = servesOf(w);
    if (serves.length && dayData && dayData.entries) {
      for (var si = 0; si < serves.length; si++) {
        var boss = dayData.entries[serves[si]];
        if (boss && boss.place === 'tile') {
          var bm = (boss.metres === null || boss.metres === undefined || boss.metres === '') ? 0 : Number(boss.metres);
          return bm;
        }
      }
    }
    return own;
  }

  /* ترحيل ٥: شغل البلاط بقى سطور (دور + أمتار + الناس) بدل خانة لكل عامل */
  function migrateTileWork(db) {
    var byWid = {};
    (db.workers || []).forEach(function (w) { byWid[w.id] = w; });
    Object.keys(db.days || {}).forEach(function (dt) {
      var d = db.days[dt];
      if (!d) return;
      d.entries = d.entries || {};
      var ids = Object.keys(d.entries).filter(function (id) {
        var e = d.entries[id];
        return e && e.place === 'tile';
      });
      if (!ids.length) { d.tileWork = d.tileWork || []; return; }
      var existing = d.tileWork || [];
      var recOf = {};
      var helpers = [];
      ids.forEach(function (wid) {
        var e = d.entries[wid];
        var w = byWid[wid] || {};
        var bossEntry = w.servesId ? d.entries[w.servesId] : null;
        if (bossEntry && bossEntry.place === 'tile') { helpers.push(wid); return; }
        var m = (e.metres === null || e.metres === undefined || e.metres === '') ? 0 : Number(e.metres);
        var rec = { id: 'tw' + Math.random().toString(36).slice(2, 8),
          role: payRole(e.role || w.defRole || 'gali'), metres: isFinite(m) ? m : 0, workers: [wid], split: 'half' };
        existing.push(rec); recOf[wid] = rec;
      });
      helpers.forEach(function (wid) {
        var w = byWid[wid] || {};
        var boss = recOf[w.servesId];
        if (boss) { boss.workers.push(wid); return; }
        var e = d.entries[wid];
        var m = (e.metres === null || e.metres === undefined || e.metres === '') ? 0 : Number(e.metres);
        existing.push({ id: 'tw' + Math.random().toString(36).slice(2, 8),
          role: e.role || w.defRole || 'gali', metres: isFinite(m) ? m : 0, workers: [wid], split: 'half' });
      });
      d.tileWork = existing;
      ids.forEach(function (wid) { delete d.entries[wid]; });
    });
    return db;
  }

  /* السلفة بترحّل مع الشغل: سلفة يوم الجمعة بتتخصم في الأسبوع اللي بعدها (قراره ٢٤ ديسمبر ٢٠٢٦) */
  function weekOfAdvance(a) { return a.week || workWeekOf(a.date); }

  /* سجل الدفع: المبالغ اللي اتدفعت فعلًا لعامل في أسبوع معيّن */
  function paidInWeek(db, workerId, weekStart) {
    var list = (db.payouts || []).filter(function (p) {
      return p && p.workerId === workerId && (p.week || weekStartOf(p.date)) === weekStart;
    });
    var total = list.reduce(function (s, p) { return R(s + Number(p.amount || 0)); }, 0);
    /* «اتسوّى النهاردة»: الدفعة اللي بتقفل الأسبوع وبتشيل الفرق بدل ما يترحّل */
    var closed = list.filter(function (p) { return !!p.closes; })[0] || null;
    return { any: list.length > 0, total: R(total), list: list, closes: !!closed, closedBy: closed };
  }

  /* ---------- السلفة: رصيد قائم ----------
     مفيش أقساط ومفيش خصم تلقائي. الخصم بيتكتب بإيدك في كشف حساب العامل،
     وبيتسجل مرة واحدة: بينزل من حساب الأسبوع ومن رصيد السلفة مع بعض. */
  function weekOfLoanDeduct(d) { return d.week || workWeekOf(d.date); }

  function loanBook(db, workerId) {
    var loans = (db.loans || []).filter(function (l) { return !workerId || l.workerId === workerId; });
    var deds = (db.loanDeductions || []).filter(function (d) { return !workerId || d.workerId === workerId; });
    var total = loans.reduce(function (s, l) { return R(s + Number(l.amount || 0)); }, 0);
    var deducted = deds.reduce(function (s, d) { return R(s + Number(d.amount || 0)); }, 0);
    return { loans: loans, deductions: deds, total: R(total), deducted: R(deducted), remaining: R(total - deducted) };
  }

  /* الخصم المسجّل في أسبوع معيّن لعامل واحد — سجل واحد لكل أسبوع */
  function loanDeductInWeek(db, workerId, weekStart) {
    var list = (db.loanDeductions || []).filter(function (d) {
      return d.workerId === workerId && weekOfLoanDeduct(d) === weekStart;
    });
    return { any: list.length > 0, total: R(list.reduce(function (s, d) { return R(s + Number(d.amount || 0)); }, 0)), list: list };
  }

  /* دفتر السلف: كل عامل ليه سطر — السلف والخصومات بالتاريخ والرصيد */
  function loanLedger(db) {
    var byW = {};
    var nameOf = {};
    (db.workers || []).forEach(function (w) { nameOf[w.id] = w.name; });
    function row(id) {
      if (!byW[id]) byW[id] = { workerId: id, name: nameOf[id] || '—', entries: [], total: 0, deducted: 0, remaining: 0 };
      return byW[id];
    }
    (db.loans || []).forEach(function (l) {
      var r = row(l.workerId);
      r.entries.push({ kind: 'loan', id: l.id, date: l.date, amount: R(Number(l.amount || 0)), note: l.note || '' });
      r.total = R(r.total + Number(l.amount || 0));
    });
    (db.loanDeductions || []).forEach(function (d) {
      var r = row(d.workerId);
      r.entries.push({ kind: 'deduct', id: d.id, date: d.date, week: weekOfLoanDeduct(d), amount: R(Number(d.amount || 0)), note: d.note || '' });
      r.deducted = R(r.deducted + Number(d.amount || 0));
    });
    var rows = Object.keys(byW).map(function (k) {
      var r = byW[k];
      r.remaining = R(r.total - r.deducted);
      r.entries.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
      return r;
    });
    rows.sort(function (a, b) { return b.remaining - a.remaining; });
    return {
      rows: rows,
      total: R(rows.reduce(function (s, r) { return R(s + r.total); }, 0)),
      deducted: R(rows.reduce(function (s, r) { return R(s + r.deducted); }, 0)),
      remaining: R(rows.reduce(function (s, r) { return R(s + r.remaining); }, 0)),
      workers: rows.filter(function (r) { return r.remaining > 0; }).length
    };
  }

  function earliestWeek(db) {
    var list = [];
    (db.advances || []).forEach(function (a) { list.push(weekOfAdvance(a)); });
    (db.payouts || []).forEach(function (p) { list.push(p.week || weekStartOf(p.date)); });
    Object.keys(db.days || {}).forEach(function (dt) {
      var d = db.days[dt];
      if (!d) return;
      if ((d.tileWork || []).length || Object.keys(d.entries || {}).length ||
          Object.keys(d.crewMetres || {}).length || (d.trips || []).length) list.push(weekStartOf(dt));
    });
    list.sort();
    return list[0] || null;
  }

  /* رصيد مرحّل: أي عجز في أسبوع يترحّل للّي بعده */
  function carryTable(db, weekStart) {
    var out = {};
    var start = earliestWeek(db);
    if (!start || start >= weekStart) return out;
    var w = start, guard = 0;
    while (w < weekStart && guard < 500) {
      var wk = computeWeek(db, w, { noCarry: true });
      (db.workers || []).forEach(function (ww) {
        var r = wk.rows[ww.id];
        if (!r) return;
        var prev = out[ww.id] || 0;
        var due = R(r.gross - r.advances - (r.loanDeduct || 0) - prev);
        var pay = paidInWeek(db, ww.id, w);
        if (pay.any) {
          /* الأسبوع اتقفل بدفعة مسجّلة: الفرق بين الصافي والمدفوع هو اللي بيرحّل
             (موجب = خد أكتر فهيتخصم، سالب = لسه له فهيتزاد).
             ولو الدفعة «اتسوّى النهاردة» مفيش ترحيل خالص. */
          out[ww.id] = pay.closes ? 0 : R(pay.total - due);
        } else {
          /* مفيش دفعة: الباقي (له أو عليه) يترحّل كله للأسبوع اللي بعده — بيدفع الخميس */
          out[ww.id] = R(-due);
        }
      });
      w = addDays(w, 7); guard++;
    }
    return out;
  }

  /* ملخص الأسبوع: أمتار ومصاريف للعرض بس — مش داخل في أي حساب أجور ولا خصم */
  function weekSummary(db, weekStart) {
    var days = weekDays(db, weekStart);
    var out = { tileMetres: 0, tileByRole: {}, interlockMetres: 0, interlockByProduct: {},
                trips: 0, tripAmount: 0, advances: 0, oneoffs: 0, crewDailyWages: 0,
                factoryExpense: 0, factoryIncome: 0, expenses: 0, totalMetres: 0 };
    var byId = {};
    (db.workers || []).forEach(function (w) { byId[w.id] = w; });
    days.forEach(function (dt) {
      var d = db.days && db.days[dt];
      if (!d) return;
      var tw = d.tileWork || [];
      tw.forEach(function (rec) {
        var m = (rec.metres === null || rec.metres === undefined || rec.metres === '') ? 0 : Number(rec.metres);
        if (!isFinite(m)) m = 0;
        out.tileMetres = R(out.tileMetres + m);
        var role = rec.role || 'gali';
        out.tileByRole[role] = R((out.tileByRole[role] || 0) + m);
      });
      /* أيام قديمة لسه مسجلة خانة لكل عامل — بتتحسب بس لو مفيش سطور بلاط */
      if (!tw.length) {
        Object.keys(d.entries || {}).forEach(function (wid) {
          var e = d.entries[wid];
          if (!e || e.place !== 'tile') return;
          var m0 = (e.metres === null || e.metres === undefined || e.metres === '') ? 0 : Number(e.metres);
          if (!isFinite(m0)) m0 = 0;
          out.tileMetres = R(out.tileMetres + m0);
          var role0 = e.role || 'gali';
          out.tileByRole[role0] = R((out.tileByRole[role0] || 0) + m0);
        });
      }
      Object.keys(d.crewMetres || {}).forEach(function (cid) {
        var v = d.crewMetres[cid];
        if (v && typeof v === 'object') {
          Object.keys(v).forEach(function (pid) {
            var mm = Number(v[pid] || 0);
            if (!isFinite(mm)) return;
            out.interlockMetres = R(out.interlockMetres + mm);
            var key = cid + '|' + pid;
            out.interlockByProduct[key] = R((out.interlockByProduct[key] || 0) + mm);
          });
        } else {
          var m1 = Number(v || 0);
          if (!isFinite(m1)) return;
          out.interlockMetres = R(out.interlockMetres + m1);
          out.interlockByProduct[cid + '|'] = R((out.interlockByProduct[cid + '|'] || 0) + m1);
        }
      });
      (d.trips || []).forEach(function (tr) {
        out.trips++;
        out.tripAmount = R(out.tripAmount + Number(tr.amount || 0) * Math.max(1, Number(tr.count || 1)));
      });
      /* يوميات عمال الأطقم بالأرقام الفعلية لكل يوم (داخل إجمالي الإنترلوك) */
      Object.keys(d.entries || {}).forEach(function (wid) {
        var e = d.entries[wid];
        if (!e || e.place !== 'interlock') return;
        var w = byId[wid];
        if (!w) return;
        var amt;
        if (e.takhlee) {
          amt = (e.rate === null || e.rate === undefined || e.rate === '') ? Number(w.rate || 0) : Number(e.rate);
        } else if ((w.payType || '') === 'daily') {
          amt = (e.rate === null || e.rate === undefined || e.rate === '') ? crewWage(db, w, weekStart) : Number(e.rate);
        } else return;
        if (isFinite(amt)) out.crewDailyWages = R(out.crewDailyWages + amt);
      });
    });
    (db.advances || []).forEach(function (a) { if (weekOfAdvance(a) === weekStart) out.advances = R(out.advances + Number(a.amount || 0)); });
    (db.oneoffs || []).forEach(function (o) { if (workWeekOf(o.date) === weekStart) out.oneoffs = R(out.oneoffs + Number(o.amount || 0)); });
    (db.factoryItems || []).forEach(function (x) {
      if (x.week !== weekStart) return;
      var amt = Number(x.amount || 0);
      if (amt < 0) out.factoryExpense = R(out.factoryExpense - amt);
      else out.factoryIncome = R(out.factoryIncome + amt);
    });
    out.expenses = R(out.advances + out.oneoffs + out.factoryExpense);
    out.totalMetres = R(out.tileMetres + out.interlockMetres);
    return out;
  }

  /* ---------- الرواتب الشهرية: مبلغ في الشهر ودفعات ---------- */
  function isMonthly(w) { return !!w && w.payType === 'monthly'; }
  function monthOf(dateStr) { return String(dateStr || '').slice(0, 7); }
  function monthLabel(month) {
    var p = String(month || '').split('-');
    var y = Number(p[0] || 0), m = Number(p[1] || 1);
    return (MONTHS[m - 1] || '') + ' ' + y;
  }
  function salaryAt(db, w, month) {
    if (!w) return 0;
    /* الراتب الشهري مبلغ واحد للشهر: أي تغيير جوّه الشهر بيسري على الشهر كله،
       والشهور اللي فاتت ما بتتغيّرش */
    return rateAt(db, 'salary.' + w.id, String(month) + '-31', Number(w.salary || 0));
  }
  function nextMonth(m) {
    var p = String(m || '').split('-');
    var y = Number(p[0] || 0), mo = Number(p[1] || 1);
    mo++; if (mo > 12) { mo = 1; y++; }
    return y + '-' + (mo < 10 ? '0' : '') + mo;
  }

  /* المرحّل من الشهور اللي فاتت: الباقي له يترحّل له، والزيادة اللي خدها تتخصم من الشهر اللي بعده.
     بيبدأ من شهر بداية العامل (rateFrom) — مفيش ديون على شهور قبل ما يشتغل. */
  function salaryCarryIn(db, w, month) {
    if (!w || !isMonthly(w)) return 0;
    var start = String(w.rateFrom || w.since || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(start)) {
      var firstPay = (db.payments || []).filter(function (p) { return p.workerId === w.id; })
        .map(function (p) { return p.month; }).sort()[0];
      start = firstPay || month;
    }
    if (start >= month) return 0;
    var carry = 0, m = start, guard = 0;
    while (m < month && guard < 600) {
      var amt = R(salaryAt(db, w, m));
      var paid = (db.payments || []).filter(function (p) { return p.workerId === w.id && p.month === m; })
        .reduce(function (s2, p) { return R(s2 + Number(p.amount || 0)); }, 0);
      carry = R(carry + amt - paid - loanDeductInMonth(db, w.id, m));
      m = nextMonth(m); guard++;
    }
    return carry;
  }

  /* خصم السلفة في شهر معيّن (للرواتب الشهرية) */
  function loanDeductInMonth(db, workerId, month) {
    var list = (db.loanDeductions || []).filter(function (d) {
      return d.workerId === workerId && (d.month ? d.month === month : String(d.date || '').slice(0, 7) === month);
    });
    return R(list.reduce(function (s2, d) { return R(s2 + Number(d.amount || 0)); }, 0));
  }

  function salarySummary(db, month) {
    var out = [];
    (db.workers || []).forEach(function (w) {
      if (!isMonthly(w)) return;
      var pays = (db.payments || []).filter(function (p) { return p.workerId === w.id && p.month === month; });
      /* اللي اتشال من الشهري وعليه دفعات الشهر ده يفضل باين — الفلوس اللي اتدفعت ما تختفيش */
      if (w.active === false && !pays.length) return;
      var amount = R(salaryAt(db, w, month));
      var paid = pays.reduce(function (sum, p) { return R(sum + Number(p.amount || 0)); }, 0);
      var carriedIn = salaryCarryIn(db, w, month);
      var loanMonth = loanDeductInMonth(db, w.id, month);
      out.push({ id: w.id, name: w.name, amount: amount, carriedIn: carriedIn, paid: paid,
                 loanMonth: loanMonth, loanBalance: loanBook(db, w.id).remaining,
                 left: R(amount + carriedIn - paid - loanMonth), payments: pays });
    });
    return out;
  }

  /* قاعدة الحضور الواحدة: أي حد عليه أي حركة في اليوم يبقى حاضر
     (أمتار بلاط/مقشطة، نقلة، يومية، تخليع، سطر طقم، شهري، «مع مين»، مصاريف) —
     والتعليم اليدوي (حضر/غاب) هو اللي بيحكم في الآخر */
  function presentOf(d) {
    var out = {};
    if (!d) return out;
    (d.tileWork || []).forEach(function (rec) {
      if (Number(rec.metres) > 0) (rec.workers || []).forEach(function (id) { out[id] = 'present'; });
    });
    Object.keys(d.entries || {}).forEach(function (id) {
      var e = d.entries[id];
      if (!e) return;
      if (e.place) { out[id] = 'present'; return; }
      if (e.more && e.more.length) out[id] = 'present';
    });
    (d.trips || []).forEach(function (tr) {
      (tr.workerIds || []).forEach(function (id) { out[id] = 'present'; });
      if (tr.driverId) out[tr.driverId] = 'present';
    });
    Object.keys(d.monDays || {}).forEach(function (id) { out[id] = 'present'; });
    Object.keys(d.crewMetres || {}).forEach(function (cid) {
      var cm = d.crewMetres[cid] || {};
      var any = Object.keys(cm).some(function (k) { return Number(cm[k]) > 0; });
      if (!any) return;
      Object.keys(d.entries || {}).forEach(function (id) {
        var e = d.entries[id];
        if (e && e.place === 'interlock' && e.crewId === cid) out[id] = 'present';
      });
    });
    var ex = d.attendance || {};
    Object.keys(ex).forEach(function (id) {
      if (ex[id] === 'absent') out[id] = 'absent';
      else if (ex[id] === 'present') out[id] = 'present';
    });
    return out;
  }

  function computeWeek(db, weekStart, opts) {
    var days = weekDays(db, weekStart);
    var carries = (!opts || !opts.noCarry) ? carryTable(db, weekStart) : {};
    var settings = db.settings || {};
    var rates = (opts && opts.rates) || defaultRates(db, weekStart);
    var rows = {};
    var lines = { tile: [], interlock: [], truck: [], crews: [], daily: [] };

    (db.workers || []).forEach(function (w) {
      if (isMonthly(w)) return;   /* الراتب الشهري بيتحسب لوحده — مش داخل أجور الأسبوع */
      rows[w.id] = {
        id: w.id, name: w.name, active: w.active !== false,
        days: 0, tileDays: 0, tileMetres: 0, tileAmt: 0,
        interDays: 0, interCrews: [], interShare: 0, interDaily: 0,
        truckDays: 0, trips: 0, truckAmt: 0,
        dailyDays: 0, dailyAmt: 0,
        extras: 0, crewExtras: 0, gross: 0, advances: 0, loanDeduct: 0, carriedIn: 0, carriedOut: 0, net: 0
      };
    });

    days.forEach(function (dateStr) {
      var d = db.days && db.days[dateStr];
      if (!d) return;

      var byIdDay = {};
      (db.workers || []).forEach(function (w) { byIdDay[w.id] = w; });

      /* شغل البلاط: سطر لكل دور، والأمتار بتتقسم على اللي شغالين عليه */
      (d.tileWork || []).forEach(function (rec) {
        var ids = (rec.workers || []).filter(function (id) { return rows[id]; });
        if (!ids.length) return;
        var m = (rec.metres === null || rec.metres === undefined || rec.metres === '') ? 0 : Number(rec.metres);
        if (!isFinite(m)) m = 0;
        /* فرد الأرضية اللي بيخدم صانع موجود في نفس السطر بياخد أمتار الصانع كاملة */
        /* لو المستخدم هو اللي اختار اللي معاه بنفسه، منعاملهوش كفرد أرضية تلقائي */
        var helpers = rec.manual ? [] : tileHelpers(ids, byIdDay);
        /* اللي على يومية مش بياخد نصيب من الأمتار — الأمتار تفضل لصاحب السطر */
        var onWage = ids.filter(function (id) {
          var wg0 = (rec.wages || {})[id];
          return wg0 && Number(wg0.amount) > 0 && wg0.on && wg0.on !== 'metres';
        });
        var sharers = ids.filter(function (id) { return helpers.indexOf(id) === -1 && onWage.indexOf(id) === -1; });
        var shares = (rec.split === 'full') ? null : splitEven(m, sharers.length);
        var parts = [];
        ids.forEach(function (wid) {
          var w = byIdDay[wid];
          var row = rows[wid];
          if (!w || !row) return;
          var isHelper = helpers.indexOf(wid) !== -1;
          /* لما اتنين أو أكتر يتقاسموا نفس الأمتار، كل واحد بيتحسب بمرحلته هو (جلي/تنعيم).
             لو على السطر واحد بس، مرحلة السطر هي اللي بتحكم زي الأول. */
          var ownStage = (rec.stages && rec.stages[wid]) ? rec.stages[wid] : null;
          var role = isHelper ? (w.defRole || 'ardiya') : (ownStage || rec.role || w.defRole || 'gali');
          role = payRole(role);          /* المقشطة: المرحلة هي اللي بتحدد السعر */
          var rate = rateFor(w, rates, role, weekStart);
          var mm = isHelper ? m : (onWage.indexOf(wid) !== -1 ? 0 : (shares ? shares[sharers.indexOf(wid)] : m));
          var wage = (rec.wages || {})[wid] || null;
          var amt = R(mm * rate);
          /* يومية على السطر بدل الأمتار: رقم ثابت / على اللي شغال معاه / على المصنع */
          if (wage && Number(wage.amount) > 0 && wage.on !== 'metres') amt = R(Number(wage.amount));
          /* تعديل يدوي للمبلغ النهائي للسطر */
          var ovA = (rec.amounts || {})[wid];
          var manual = false;
          if (ovA !== undefined && ovA !== null && ovA !== '') { amt = R(Number(ovA)); manual = true; }
          parts.push({ wid: wid, w: w, row: row, role: role, rate: rate, mm: mm, amount: amt,
                       wage: wage, manual: manual });
        });
        /* اليومية اللي بتتخصم من اللي شغال معاه */
        parts.forEach(function (p0) {
          if (!p0.wage || p0.wage.on !== 'partner') return;
          var others = parts.filter(function (q) { return q.wid !== p0.wid && !(q.wage && Number(q.wage.amount) > 0); });
          if (!others.length) return;
          var tot = others.reduce(function (a, q) { return R(a + q.amount); }, 0);
          var wg = R(Number(p0.wage.amount));
          others.forEach(function (q) {
            var cut = tot > 0 ? R(wg * q.amount / tot) : R(wg / others.length);
            q.amount = R(q.amount - cut);
          });
        });
        parts.forEach(function (p0) {
          p0.row.tileDays++; p0.row.days++;
          p0.row.tileMetres = R(p0.row.tileMetres + p0.mm);
          p0.row.tileAmt = R(p0.row.tileAmt + p0.amount);
          lines.tile.push({ date: dateStr, workerId: p0.wid, name: p0.w.name, role: p0.role, metres: p0.mm, rate: p0.rate,
            amount: p0.amount, recId: rec.id, manual: p0.manual,
            wage: (p0.wage && Number(p0.wage.amount) > 0) ? { amount: R(Number(p0.wage.amount)), on: p0.wage.on } : null });
        });
      });

      /* توافق: أي يوم لسه فيه شغل بلاط بالطريقة القديمة (خانة لكل عامل) بيتحسب زي الأول */
      Object.keys(d.entries || {}).forEach(function (wid) {
        var le = d.entries[wid];
        if (!le || le.place !== 'tile') return;
        var lrow = rows[wid], lw = byIdDay[wid];
        if (!lrow || !lw) return;
        var lrole = payRole(le.role || lw.defRole || 'gali');
        var lm = metresOf(le, lw, d);
        var lrate = rateFor(lw, rates, lrole, weekStart);
        lrow.tileDays++; lrow.days++;
        lrow.tileMetres = R(lrow.tileMetres + lm);
        lrow.tileAmt = R(lrow.tileAmt + lm * lrate);
        lines.tile.push({ date: dateStr, workerId: wid, name: lw.name, role: lrole, metres: lm, rate: lrate, amount: R(lm * lrate), recId: le.recId || null });
      });

      /* فرد الأرضية اللي بيخدم صنايعة: أرقامه بتتكوّن لوحده من أمتار اللي بيخدمهم
         (بس لو محضرش أو اتسجل له سطر بنفسه، مفيش حساب تلقائي) */
      var attDay = presentOf(d);
      (db.workers || []).forEach(function (w) {
        var row = rows[w.id];
        if (!row) return;
        if (attDay[w.id] !== 'present') return;
        var masters = servesOf(w);
        if (!masters.length) return;
        var mine = lines.tile.some(function (l) { return l.date === dateStr && l.workerId === w.id; });
        if (mine) return;
        var total = 0, srcs = [];
        masters.forEach(function (mid) {
          /* الصانع اللي اتعلّم غايب مش بيتحسب عليه حاجة */
          if (attDay[mid] === 'absent') return;
          var mm = 0;
          lines.tile.forEach(function (l) { if (l.date === dateStr && l.workerId === mid) mm = R(mm + l.metres); });
          if (!mm) return;
          var mw = byIdDay[mid];
          srcs.push({ id: mid, name: mw ? mw.name : '', metres: mm });
          total = R(total + mm);
        });
        if (!total) return;
        var roleA = payRole(w.defRole || 'ardiya');
        var rateA = rateFor(w, rates, roleA, weekStart);
        row.tileDays++; row.days++;
        row.tileMetres = R(row.tileMetres + total);
        row.tileAmt = R(row.tileAmt + total * rateA);
        lines.tile.push({ date: dateStr, workerId: w.id, name: w.name, role: roleA, metres: total, rate: rateA,
          amount: R(total * rateA), auto: true, sources: srcs });
      });

      Object.keys(d.entries || {}).forEach(function (wid) {
        var e = d.entries[wid], row = rows[wid];
        if (!row || !e) return;
        var w = byIdDay[wid];
        if (!w) return;
        /* الراجل ممكن يشتغل في أكتر من مكان في نفس اليوم: المكان الأساسي + سطور إضافية */
        var allE = [e].concat(e.more || []);
        allE.forEach(function (en, ei) {
          if (!en || en.place === 'tile') return;
          if (en.place === 'interlock') {
            var cid0 = en.crewId || w.crewId || null;
            row.interDays++; if (!ei) row.days++;
            if (cid0 && row.interCrews.indexOf(cid0) === -1) row.interCrews.push(cid0);
            /* يوميات أعضاء الأطقم بتتحسب مع الطقم بعد ما الأمتار تتجمع */
          } else if (en.place === 'truck') {
            /* طريقة الحساب بتتسجل مع اليوم نفسه، عشان تغيير نوع العامل مايغيّرش أسابيع قديمة */
            var tmode = en.pay || ((w.payType || 'daily') === 'trip' ? 'trip' : 'daily');
            if (tmode === 'trip') return;   /* النقلات بتتحسب من سجل النقلات */
            var tdr0 = en.rate;
            var tdr = (tdr0 === null || tdr0 === undefined || tdr0 === '') ? rateFor(w, rates, 'driver', weekStart) : Number(tdr0);
            if (!isFinite(tdr) || tdr < 0) tdr = rateFor(w, rates, 'driver', weekStart);
            row.truckDays++; if (!ei) row.days++;
            row.truckAmt = R(row.truckAmt + tdr);
            lines.truck.push({ date: dateStr, workerId: wid, name: w.name, kind: 'daily', rate: tdr, days: 1, amount: tdr });
          } else if (en.place === 'daily') {
            /* يومية حر: مبلغ اليوم اللي اتكتب — من غير أمتار ومن غير طقم */
            var fdr = (en.rate === null || en.rate === undefined || en.rate === '') ? freeDayRateOf(db, w, weekStart) : Number(en.rate);
            if (!isFinite(fdr) || fdr <= 0) fdr = freeDayRateOf(db, w, weekStart);
            row.dailyDays++; if (!ei) row.days++;
            row.dailyAmt = R(row.dailyAmt + fdr);
            lines.daily.push({ date: dateStr, workerId: wid, name: w.name, kind: 'free', rate: R(fdr), days: 1, amount: R(fdr), note: en.note || '' });
          }
        });
      });

      (d.trips || []).forEach(function (tr) {
        var ids = (tr.workerIds || []).slice();
        /* السواق لوحده ومفيش عامل نزّل معاه: هو اللي نزّل، فلوس التنزيل له */
        if (!ids.length && tr.driverId && rows[tr.driverId]) ids = [tr.driverId];
        if (!ids.length) return;
        /* يومية السواق بتتحسب مع النقلة نفسها تحت اسمه */
        var drvW = tr.driverId ? byIdDay[tr.driverId] : null;
        if (drvW && rows[tr.driverId]) {
          var dEnt = (d.entries || {})[tr.driverId];
          var hasDailyLine = dEnt && dEnt.place === 'truck' && dEnt.pay !== 'trip';
          if (!hasDailyLine && (drvW.payType || 'daily') !== 'trip') {
            var drate2 = rateFor(drvW, rates, 'driver', weekStart);
            rows[tr.driverId].truckAmt = R(rows[tr.driverId].truckAmt + drate2);
            rows[tr.driverId].truckDays++;
            rows[tr.driverId].days++;
            lines.truck.push({ date: dateStr, workerId: tr.driverId, name: drvW.name, kind: 'daily', rate: drate2, days: 1, amount: drate2, auto: true });
          }
        }
        var tripShares = splitEven(Number(tr.amount || 0) * Math.max(1, Number(tr.count || 1)), ids.length);
        ids.forEach(function (wid, ti) {
          var row = rows[wid];
          if (!row) return;
          var share = tripShares[ti];
          row.trips++; row.days++;
          row.truckAmt = R(row.truckAmt + share);
          var wn = ((db.workers || []).filter(function (x) { return x.id === wid; })[0] || {}).name || '';
          lines.truck.push({ date: dateStr, workerId: wid, name: wn, kind: 'trip', men: ids.length, amount: share, tripId: tr.id });
        });
      });
    });

    /* أطقم الانترلوك: إجمالي الطقم ← يوميات ← عمال من بره ← الباقي للمسؤول أو للشير */
    var crews = {};
    (settings.crews || []).forEach(function (c) {
      var prods = (c.products && c.products.length) ? c.products : [{ id: 'p1', name: 'إنترلوك', rate: Number(c.rate || 0) }];
      var prLines = prods.map(function (pr) {
        return { id: pr.id, name: pr.name, rate: Number(((rates.crews || {})[c.id] || {})[pr.id] || 0), metres: 0, amount: 0 };
      });
      crews[c.id] = { id: c.id, name: c.name, rate: prLines.length ? prLines[0].rate : 0, products: prLines,
        ownerId: c.ownerId || null, ownerName: '', metres: 0, total: 0,
        members: [], shareLines: [], dailyLines: [], coveredLines: [], outsideLines: [],
        dailyWages: 0, outsideWages: 0, remainder: 0, assigned: 0, ownerTake: 0, diff: 0,
        split: 'none', extras: 0, extraLines: [] };
    });
    days.forEach(function (dateStr) {
      var d = db.days && db.days[dateStr];
      if (!d || !d.crewMetres) return;
      Object.keys(d.crewMetres).forEach(function (cid) {
        if (!crews[cid]) return;
        var val = d.crewMetres[cid];
        if (val && typeof val === 'object') {
          Object.keys(val).forEach(function (pid) {
            var line = (crews[cid].products || []).filter(function (x) { return x.id === pid; })[0];
            if (!line) return;
            var mm = Number(val[pid] || 0);
            if (isFinite(mm)) { line.metres = R(line.metres + mm); crews[cid].metres = R(crews[cid].metres + mm); }
          });
        } else {
          /* بيانات قديمة: رقم واحد = أول منتج */
          var first = (crews[cid].products || [])[0];
          var m0 = Number(val || 0);
          if (first && isFinite(m0)) { first.metres = R(first.metres + m0); crews[cid].metres = R(crews[cid].metres + m0); }
        }
      });
    });
    Object.keys(crews).forEach(function (cid) {
      var c = crews[cid];
      c.total = 0;
      (c.products || []).forEach(function (pr) {
        pr.amount = R(pr.metres * pr.rate);
        c.total = R(c.total + pr.amount);
      });
    });

    var ov = (db.overrides && db.overrides[weekStart]) || {};
    var frozen = (db.frozen && db.frozen[weekStart]) || {};
    var ovShare = {};
    Object.keys(db.overrides || {}).forEach(function (k0) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k0)) return;
      var v0 = db.overrides[k0];
      if (v0 !== null && v0 !== undefined && v0 !== '') ovShare[k0] = v0;
    });
    Object.keys(ov.shares || {}).forEach(function (k0) { ovShare[k0] = ov.shares[k0]; });
    var ovCrew = ov.crews || {};
    var byId = {};
    (db.workers || []).forEach(function (w) { byId[w.id] = w; });

    /* أيام حضور كل عضو في طقمه — اليوميات بتتحسب باليوم */
    var crewDays = {};
    days.forEach(function (dateStr) {
      var d = db.days && db.days[dateStr];
      if (!d || !d.entries) return;
      Object.keys(d.entries).forEach(function (wid) {
        var e = d.entries[wid];
        if (!e) return;
        var w = byId[wid];
        if (!w) return;
        /* العامل ممكن يكون سطره الأساسي بلاط/عربية/يومية وليه سطر إنترلوك في نفس اليوم
           — النصيب بيتحسب على سطر الإنترلوك نفسه، أياً كان مكانه */
        [e].concat(e.more || []).forEach(function (en) {
          if (!en || en.place !== 'interlock') return;
          if (en.takhlee) return;              /* يوم التخليع مش يوم إنتاج */
          var cid = en.crewId || w.crewId || null;
          if (!cid || !crews[cid]) return;
          crewDays[cid] = crewDays[cid] || {};
          crewDays[cid][wid] = (crewDays[cid][wid] || 0) + 1;
        });
      });
    });

    /* يوميات وتخليع: بيتحمّلوا على طقم معيّن أو على المصنع — لكل أسبوع */
    var chargeOv = (db.chargeWeek && db.chargeWeek[weekStart]) || {};
    var factoryDaily = 0;
    var factoryDailyLines = [];
    /* يوميات حر محمّلة على المصنع — سطر لكل عامل في الأسبوع */
    var freeAgg = {};
    days.forEach(function (dateStr) {
      var dd = db.days && db.days[dateStr];
      var fe = dd && dd.entries;
      if (!fe) return;
      Object.keys(fe).forEach(function (wid) {
        var e = fe[wid];
        if (!e || e.place !== 'daily') return;
        var fw = (db.workers || []).filter(function (x) { return x.id === wid; })[0];
        if (!fw || isMonthly(fw)) return;
        var amt = (e.rate === null || e.rate === undefined || e.rate === '') ? freeDayRateOf(db, fw, weekStart) : Number(e.rate);
        if (!isFinite(amt) || amt <= 0) amt = freeDayRateOf(db, fw, weekStart);
        if (!freeAgg[wid]) freeAgg[wid] = { id: wid, name: fw.name, days: 0, amount: 0, free: true };
        freeAgg[wid].days++;
        freeAgg[wid].amount = R(freeAgg[wid].amount + amt);
      });
    });
    Object.keys(freeAgg).forEach(function (k) {
      var g = freeAgg[k];
      g.rate = R(g.amount / (g.days || 1));
      factoryDaily = R(factoryDaily + g.amount);
      factoryDailyLines.push(g);
    });
    (db.workers || []).forEach(function (w) {
      if (w.defPlace === 'truck' || w.payType === 'trip') return;
      if (isMonthly(w)) return;
      var wr = crewWage(db, w, weekStart);
      var anyCrew = null;
      var items = [];
      /* اللي المستخدم حدده بنفسه (تحميل الأسبوع) بيسبق طقم اليوم */
      var explicitTarget = chargeOv[w.id] !== undefined ? chargeOv[w.id] : (w.chargeTo || '');
      days.forEach(function (dateStr) {
        var d = db.days && db.days[dateStr];
        var e = d && d.entries && d.entries[w.id];
        if (!e) return;
        var il = [];
        if (e.place === 'interlock') il.push(e);
        (e.more || []).forEach(function (m) { if (m && m.place === 'interlock') il.push(m); });
        if (!il.length) return;
        if (!anyCrew && e.crewId) anyCrew = e.crewId;
        il.forEach(function (en) {
          /* تحميل اليومية: اليوم نفسه لو محدد، وإلا الافتراضي الأسبوعي تحت */
          var dayTarget = (en.charge === undefined || en.charge === null || en.charge === '') ? null : en.charge;
          if (en.takhlee) {
            var r0 = (en.rate === null || en.rate === undefined || en.rate === '') ? Number(w.rate || 0) : Number(en.rate);
            if (!isFinite(r0)) r0 = 0;
            items.push({ kind: 'takhlee', amount: R(r0), target: dayTarget || en.crewId || null });
          } else if ((w.payType || '') === 'daily') {
            /* يومية اليوم: اللي اتسجلت مع اليوم نفسه، وإلا اليومية الأساسية للعامل */
            var dr = (en.rate === null || en.rate === undefined || en.rate === '') ? wr : Number(en.rate);
            if (!isFinite(dr)) dr = wr;
            /* التحميل: اللي اتحدد لليوم، وإلا طقم اليوم نفسه، وبعدها الافتراضي الأسبوعي */
            items.push({ kind: 'daily', amount: R(dr), target: dayTarget || explicitTarget || en.crewId || null });
          }
        });
      });
      if (!items.length) return;
      var weekTarget = chargeOv[w.id] !== undefined ? chargeOv[w.id]
        : (w.chargeTo || anyCrew || w.crewId || 'factory');
      var groups = {};
      items.forEach(function (it) {
        var tg = it.target || weekTarget || 'factory';
        if (tg !== 'factory' && !crews[tg]) tg = 'factory';
        var key = it.kind + '|' + tg;
        if (!groups[key]) groups[key] = { kind: it.kind, target: tg, days: 0, amount: 0, rates: [] };
        groups[key].days++;
        groups[key].amount = R(groups[key].amount + it.amount);
        groups[key].rates.push(it.amount);
      });
      var totDaily = 0, totTakhlee = 0;
      Object.keys(groups).forEach(function (gk) {
        var g = groups[gk];
        var pushTo = (g.target !== 'factory' && crews[g.target]) ? crews[g.target] : null;
        var mixed = g.rates.some(function (x) { return R(x) !== R(g.rates[0]); });
        var line = { id: w.id, name: w.name, kind: g.kind, days: g.days, rate: R(g.amount / g.days), amount: g.amount,
                     charge: pushTo ? g.target : 'factory', mixed: mixed, rates: g.rates };
        if (pushTo) {
          pushTo.dailyWages = R(pushTo.dailyWages + g.amount);
          pushTo.dailyLines.push(line);
          if (g.kind === 'takhlee') pushTo.takhleeDays = (pushTo.takhleeDays || 0) + g.days;
        } else {
          factoryDaily = R(factoryDaily + g.amount);
          factoryDailyLines.push(line);
        }
        if (g.kind === 'takhlee') totTakhlee = R(totTakhlee + g.amount);
        else totDaily = R(totDaily + g.amount);
      });
      var drow = rows[w.id];
      if (drow) drow.interDaily = R(drow.interDaily + totDaily + totTakhlee);
    });

    Object.keys(crews).forEach(function (cid) {
      var c = crews[cid];
      var owner = c.ownerId ? byId[c.ownerId] : (db.workers || []).filter(function (w) {
        return w.payType === 'owner' && ((ovCrew[w.id] || w.crewId) === cid);
      })[0];
      c.ownerId = owner ? owner.id : null;
      c.ownerName = owner ? owner.name : '';

      var members = (db.workers || []).filter(function (w) {
        if (w.defPlace === 'truck' || w.payType === 'trip') return false;
        return (ovCrew[w.id] || w.crewId) === cid;
      });
      var dc = crewDays[cid] || {};

      members.forEach(function (w) {
        var row = rows[w.id];
        var present = !!((dc[w.id] || 0) > 0);   /* لازم يكون عمل إنتاج، التخليع لوحده مش نصيب */
        var type = w.payType || 'share';
        if (type === 'daily') {
          /* اليوميات بتتحسب في مرحلة لوحدها، لأنها بتتحمّل على طقم أو على المصنع */
        } else if (type === 'covered') {
          c.coveredLines.push({ id: w.id, name: w.name, days: dc[w.id] || 0 });
        } else if (type === 'owner' && w.id === c.ownerId) {
          /* المسؤول مشارك في طقمه افتراضيًا: ليه نصيب زي الباقي، ويتشال بالزرار لو حب */
          if (present) {
            c.shareLines.push({ id: w.id, name: w.name, present: true, type: 'owner',
              shareType: 'pct', shareValue: '', hasShare: false, share: 0, custom: false, owner: true,
              days: row ? row.interDays : 0 });
          }
        } else {
          var hasShare = !(w.shareValue === null || w.shareValue === undefined || w.shareValue === '');
          c.shareLines.push({ id: w.id, name: w.name, present: present, type: 'share',
            shareType: w.shareType || 'pct', shareValue: w.shareValue, hasShare: hasShare,
            share: 0, custom: false, days: row ? row.interDays : 0 });
        }
      });

      /* عمال من بره اشتغلوا مع الطقم باليومية — بيتخصموا من إجمالي الطقم */
      (db.oneoffs || []).forEach(function (o) {
        if (o.crewId !== cid || workWeekOf(o.date) !== weekStart) return;
        var amt = Number(o.amount || 0);
        c.outsideWages = R(c.outsideWages + amt);
        c.outsideLines.push({ name: o.name, date: o.date, amount: amt });
      });

      c.remainder = R(c.total - c.dailyWages - c.outsideWages);

      var pres = c.shareLines.filter(function (m) { return m.present; });
      if (pres.length) {
        var typed = pres.filter(function (m) {
          var c1 = ovShare[m.id];
          return m.hasShare || (c1 !== null && c1 !== undefined && c1 !== '');
        });
        var used = 0;
        typed.forEach(function (m) {
          var custom = ovShare[m.id];
          var hasCustom = (custom !== null && custom !== undefined && custom !== '');
          var fz = (frozen[m.id] !== undefined && frozen[m.id] !== null) ? Number(frozen[m.id]) : null;
          var val;
          if (fz !== null) { val = fz; m.custom = true; }
          else if (hasCustom) { val = Number(custom); m.custom = true; }
          else if (m.shareType === 'amount') val = Number(m.shareValue || 0);
          else val = R(c.remainder * Number(m.shareValue || 0) / 100);
          m.share = R(val);
          used = R(used + m.share);
        });
        var rest = pres.filter(function (m) { return typed.indexOf(m) === -1; });
        if (rest.length) {
          var restShares = splitEven(R(c.remainder - used), rest.length);
          rest.forEach(function (m, i) { m.share = restShares[i]; });
        }
        c.assigned = R(pres.reduce(function (s, m) { return R(s + m.share); }, 0));
        c.split = rest.length ? 'equal' : 'typed';
      } else if (c.ownerId) {
        c.ownerTake = c.remainder;
        c.assigned = c.remainder;
        c.split = 'owner';
      } else {
        c.split = 'none';
      }
      c.diff = R(c.remainder - c.assigned);

      c.shareLines.forEach(function (m) {
        var row = rows[m.id];
        if (!row) return;
        row.interShare = R(row.interShare + m.share);
        row.interCrews.push('*' + cid);
        if (m.extra) row.crewExtras = R((row.crewExtras || 0) + m.extra);
      });
      if (c.ownerTake && c.ownerId && rows[c.ownerId]) {
        rows[c.ownerId].interShare = R(rows[c.ownerId].interShare + c.ownerTake);
        rows[c.ownerId].interCrews.push('*' + cid);
      }
      c.members = c.shareLines;
      lines.crews.push(c);
    });

    /* بنود إضافية */
    var crewExtras = 0;
    (db.extras || []).forEach(function (x) {
      if (x.week !== weekStart) return;
      var amt = Number(x.amount || 0);
      if (x.target === 'crew' && crews[x.crewId]) {
        var c = crews[x.crewId];
        c.extras = R(c.extras + amt);
        var line = { label: x.label, amount: amt, shares: [], owner: null };
        var pres = c.shareLines.filter(function (m) { return m.present; });
        if (pres.length) {
          var typed = pres.filter(function (m) {
          var c1 = ovShare[m.id];
          return m.hasShare || (c1 !== null && c1 !== undefined && c1 !== '');
        });
          if (typed.length) {
            var used = 0;
            typed.forEach(function (m) {
              var val = (m.shareType === 'amount') ? Number(m.shareValue || 0) : R(amt * Number(m.shareValue || 0) / 100);
              m.extra = R((m.extra || 0) + val); used = R(used + val);
              line.shares.push({ id: m.id, name: m.name, amount: val });
            });
            var rest = pres.filter(function (m) { return typed.indexOf(m) === -1; });
            if (rest.length) {
              var restEx = splitEven(R(amt - used), rest.length);
              rest.forEach(function (m, i) { m.extra = R((m.extra || 0) + restEx[i]); line.shares.push({ id: m.id, name: m.name, amount: restEx[i] }); });
            }
          } else {
            var exShares = splitEven(amt, pres.length);
            pres.forEach(function (m, i) { m.extra = R((m.extra || 0) + exShares[i]); line.shares.push({ id: m.id, name: m.name, amount: exShares[i] }); });
          }
        } else if (c.ownerId) {
          line.owner = c.ownerName;
          line.shares.push({ id: c.ownerId, name: c.ownerName, amount: amt });
        }
        line.shares.forEach(function (sh) {
          if (rows[sh.id]) rows[sh.id].crewExtras = R((rows[sh.id].crewExtras || 0) + sh.amount);
        });
        c.extraLines.push(line);
        crewExtras = R(crewExtras + amt);
      } else if (x.target === 'worker' && rows[x.workerId]) {
        rows[x.workerId].extras = R(rows[x.workerId].extras + amt);
      }
    });

    (db.advances || []).forEach(function (a) {
      if (weekOfAdvance(a) !== weekStart) return;
      var row = rows[a.workerId];
      if (!row) return;
      row.advances = R(row.advances + Number(a.amount || 0));
    });

    /* خصم السلفة: سجل واحد لكل أسبوع، بينزل من الحساب ومن الرصيد مرة واحدة */
    (db.loanDeductions || []).forEach(function (d) {
      if (weekOfLoanDeduct(d) !== weekStart) return;
      var row = rows[d.workerId];
      if (!row) return;
      row.loanDeduct = R(row.loanDeduct + Number(d.amount || 0));
    });

    var workerExtras = 0;
    var list = Object.keys(rows).map(function (k) {
      var r = rows[k];
      r.interCrews = r.interCrews.filter(function (x) { return x.charAt(0) !== '*'; });
      r.gross = R(r.tileAmt + r.interShare + r.interDaily + r.truckAmt + r.dailyAmt + r.extras + r.crewExtras);
      /* ---------- تجاوز اليوم: تعديل يوم واحد لعامل واحد ----------
         بيتكتب مع اليوم نفسه: سعر المتر + الأمتار، أو يومية، أو مبلغ نهائي.
         المبلغ اللي بيتحسب = اللي اتكتب، وباقي الأسبوع زي ما هو. بيتشال بأي وقت. */
      r.overDays = {};
      var firstInter = null;
      days.forEach(function (ds2) {
        var dd2 = db.days && db.days[ds2];
        var de2 = dd2 && dd2.entries && dd2.entries[r.id];
        if (de2 && !firstInter) {
          var all2 = [de2].concat(de2.more || []);
          if (all2.some(function (x) { return x && x.place === 'interlock'; })) firstInter = ds2;
        }
      });
      days.forEach(function (ds3) {
        var dd3 = db.days && db.days[ds3];
        var o = dd3 && dd3.payOver && dd3.payOver[r.id];
        if (!o || !o.mode) return;
        var base = 0;
        lines.tile.forEach(function (l) { if (l.date === ds3 && l.workerId === r.id) base = R(base + Number(l.amount || 0)); });
        lines.truck.forEach(function (l) { if (l.date === ds3 && l.workerId === r.id) base = R(base + Number(l.amount || 0)); });
        lines.daily.forEach(function (l) { if (l.date === ds3 && l.workerId === r.id) base = R(base + Number(l.amount || 0)); });
        var de3 = dd3.entries && dd3.entries[r.id];
        var all3 = de3 ? [de3].concat(de3.more || []) : [];
        all3.forEach(function (en3) {
          if (!en3 || en3.place !== 'interlock') return;
          if (en3.takhlee) base = R(base + (Number(en3.rate || 0) || Number(db.settings.takhleeRate || 300)));
          else if (((byId[r.id] || {}).payType || '') === 'daily') base = R(base + (Number(en3.rate || 0) || Number((byId[r.id] || {}).rate || 0)));
        });
        /* شير الطقم بيتحسب مرة واحدة في الأسبوع — بيتحسب في أول يوم ليه في الطقم زي ما الكشف بيعرضه */
        if (firstInter === ds3 && !(de3 && (de3.takhlee || ((byId[r.id] || {}).payType || '') === 'daily'))) base = R(base + Number(r.interShare || 0));
        var amt = o.mode === 'metres' ? R(Number(o.metres || 0) * Number(o.rate || 0)) : R(Number(o.amount || 0));
        var delta = R(amt - base);
        r.gross = R(r.gross + delta);
        r.overDays[ds3] = { mode: o.mode, amount: amt, base: base, delta: delta,
                            metres: o.metres, rate: o.rate };
      });
      r.overAdj = R(Object.keys(r.overDays).reduce(function (s3, k3) { return R(s3 + r.overDays[k3].delta); }, 0));
      workerExtras = R(workerExtras + r.extras);
      r.carriedIn = R(carries[r.id] || 0);
      r.net = R(r.gross - r.advances - r.loanDeduct - r.carriedIn);
      r.carriedOut = r.net < 0 ? R(-r.net) : 0;
      r.loanBalance = loanBook(db, r.id).remaining;
      return r;
    });

    /* سجل الدفع: اللي اتدفع فعلًا، والفرق عن الصافي، واللي بيرحّل للأسبوع الجاي */
    var payoutLines = [];
    var paidTotal = 0;
    list.forEach(function (r) {
      var pay = paidInWeek(db, r.id, weekStart);
      r.paid = R(pay.total);
      r.settled = !!pay.any;
      r.settleDiff = R(r.net - r.paid);                 /* موجب = لسه له، سالب = خد أكتر */
      r.closed = !!pay.closes;                          /* الأسبوع اتقفل: الفرق اتشال بدل ما يترحّل */
      r.writeoff = r.closed ? r.settleDiff : 0;
      r.carryNext = r.closed ? 0 : (r.settled ? R(r.paid - r.net) : (r.net < 0 ? R(-r.net) : 0));
      if (r.closed) r.settleDiff = 0;
      r.carriedOut = r.carryNext > 0 ? r.carryNext : 0;
      r.carriedFor = r.carryNext < 0 ? R(-r.carryNext) : 0;
      paidTotal = R(paidTotal + r.paid);
      if (pay.any) payoutLines.push({ workerId: r.id, name: r.name, net: r.net, paid: r.paid, diff: r.settleDiff, carryNext: r.carryNext });
    });

    /* بنود المصنع: مصاريف أو إيرادات على المصنع نفسه، مش على عامل ولا طقم */
    var factoryItems = (db.factoryItems || []).filter(function (x) { return x.week === weekStart; });
    var factoryItemsTotal = factoryItems.reduce(function (sum, x) { return R(sum + Number(x.amount || 0)); }, 0);

    /* عمال اليوم الواحد */
    var oneoffs = (db.oneoffs || []).filter(function (o) { return workWeekOf(o.date) === weekStart; });
    var oneoffsTotal = oneoffs.reduce(function (s, o) { return R(s + Number(o.amount || 0)); }, 0);

    /* يوميات الشهري (الغفير / مدير العمال): أي يوم اشتغلوه بيتحسب هنا لوحده —
       الراتب الشهري ودفعاته بره حساب الأسبوع خالص */
    var monDayLines = [];
    days.forEach(function (dt) {
      var dd = db.days && db.days[dt];
      if (!dd || !dd.monDays) return;
      Object.keys(dd.monDays).forEach(function (wid) {
        var rec = dd.monDays[wid];
        var amt = Number((rec && rec.amount) || 0);
        if (!isFinite(amt) || amt <= 0) return;
        var mw = (db.workers || []).filter(function (w) { return w.id === wid; })[0];
        if (!mw || !isMonthly(mw)) return;
        monDayLines.push({ date: dt, workerId: wid, name: mw.name, amount: R(amt) });
      });
    });
    var monDaysTotal = monDayLines.reduce(function (s, x) { return R(s + x.amount); }, 0);

    var totals = { tile: 0, interlock: 0, truck: 0, daily: 0, workerExtras: workerExtras, crewExtras: crewExtras,
                   oneoffs: R(oneoffsTotal), monDays: R(monDaysTotal), advances: 0, loanDeduct: 0, carriedIn: 0, carriedOut: 0,
                   paid: R(paidTotal), carriedFor: 0, gross: 0, net: 0,
                   crewMetres: 0, crewMoney: 0, factoryDaily: factoryDaily,
                   factoryItems: R(factoryItemsTotal) };
    list.forEach(function (r) {
      if (r.active === false && r.gross === 0 && r.advances === 0 && r.carriedIn === 0) return;
      totals.tile = R(totals.tile + r.tileAmt);
      totals.interlock = R(totals.interlock + r.interShare + r.interDaily + r.crewExtras);
      totals.truck = R(totals.truck + r.truckAmt);
      totals.daily = R(totals.daily + (r.dailyAmt || 0));
      totals.advances = R(totals.advances + r.advances);
      totals.loanDeduct = R(totals.loanDeduct + (r.loanDeduct || 0));
      totals.carriedIn = R(totals.carriedIn + r.carriedIn);
      totals.carriedOut = R(totals.carriedOut + r.carriedOut);
      totals.carriedFor = R(totals.carriedFor + (r.carriedFor || 0));
      totals.net = R(totals.net + r.net);
    });
    Object.keys(crews).forEach(function (cid) {
      totals.crewMetres = R(totals.crewMetres + crews[cid].metres);
      totals.crewMoney = R(totals.crewMoney + crews[cid].total);
    });
    totals.gross = R(totals.tile + totals.interlock + totals.truck + totals.daily + totals.workerExtras + totals.oneoffs + totals.monDays + totals.factoryItems);

    return {
      weekStart: weekStart,
      weekEnd: addDays(weekStart, 5),
      days: days,
      rows: rows,
      list: list,
      lines: lines,
      crews: crews,
      factoryDaily: factoryDaily,
      factoryDailyLines: factoryDailyLines,
      factoryItems: factoryItems,
      extras: (db.extras || []).filter(function (x) { return x.week === weekStart; }),
      oneoffs: oneoffs,
      monDays: monDayLines,
      payouts: payoutLines,
      totals: totals
    };
  }

  var api = {
    R: R, ymd: ymd, parseYmd: parseYmd, todayStr: todayStr, addDays: addDays,
    weekStartOf: weekStartOf, workDays: workDays, dayName: dayName, shortDate: shortDate,
    weekLabel: weekLabel, crewWage: crewWage, freeDayRateOf: freeDayRateOf, rateFor: rateFor, rateAt: rateAt, defaultRates: defaultRates, TILE_ROLE_IDS: TILE_ROLE_IDS, WORKER_ROLE_IDS: WORKER_ROLE_IDS, payRole: payRole, metresOf: metresOf, tileHelpers: tileHelpers, presentOf: presentOf, computeWeek: computeWeek,
    weekOfAdvance: weekOfAdvance, paidInWeek: paidInWeek, carryTable: carryTable, migrateTileWork: migrateTileWork, splitEven: splitEven,
    weekOfLoanDeduct: weekOfLoanDeduct, loanBook: loanBook, loanDeductInWeek: loanDeductInWeek, loanLedger: loanLedger,
    weekSummary: weekSummary, weekDays: weekDays, workWeekOf: workWeekOf, dayHasData: dayHasData, servesOf: servesOf,
    isMonthly: isMonthly, monthOf: monthOf, monthLabel: monthLabel, salaryAt: salaryAt, salarySummary: salarySummary,
    salaryCarryIn: salaryCarryIn, nextMonth: nextMonth, loanDeductInMonth: loanDeductInMonth,
    DAY_NAMES: DAY_NAMES, MONTHS: MONTHS
  };
  g.Calc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* حسابات الأجور — النسخة ٢: العامل بيشتغل في أكتر من مكان في الأسبوع */
(function (g) {
  'use strict';

  var R = function (x) { return Math.round((Number(x) + Number.EPSILON) * 100) / 100; };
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
    (s.crews || []).forEach(function (c) { crews[c.id] = rateAt(db, 'crew.' + c.id, weekStart, Number(c.rate || 0)); });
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
    var ownOk = own !== null && (!weekStart || !w.rateFrom || String(weekStart) >= String(w.rateFrom));
    var R2 = rates || { tile: {}, crews: {}, truck: {} };
    if (role && (R2.tile || {})[role] !== undefined) {
      if (ownOk && (w.defRole === role || !w.defRole)) return own;
      return Number((R2.tile || {})[role] || 0);
    }
    if (role === 'driver') return ownOk ? own : Number((R2.truck || {}).driver || 0);
    if (role === 'worker') return ownOk ? own : Number((R2.truck || {}).worker || 0);
    return ownOk ? own : 0;
  }

  /* الأمتار المحسوبة للعامل في يوم: فرد الأرضية بياخد أمتار الصانع اللي بيخدمه */
  function metresOf(entry, w, dayData, allWorkers) {
    if (!entry) return 0;
    var own = (entry.metres === null || entry.metres === undefined || entry.metres === '') ? 0 : Number(entry.metres);
    if (w && w.servesId && dayData && dayData.entries) {
      var boss = dayData.entries[w.servesId];
      if (boss && boss.place === 'tile') {
        var bm = (boss.metres === null || boss.metres === undefined || boss.metres === '') ? 0 : Number(boss.metres);
        return bm;
      }
      return own;
    }
    return own;
  }

  function weekOfAdvance(a) { return a.week || weekStartOf(a.date); }

  function earliestWeek(db) {
    var list = [];
    (db.advances || []).forEach(function (a) { list.push(weekOfAdvance(a)); });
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
        var due = r.gross - r.advances - prev;
        out[ww.id] = due < 0 ? R(-due) : 0;
      });
      w = addDays(w, 7); guard++;
    }
    return out;
  }

  function computeWeek(db, weekStart, opts) {
    var days = workDays(weekStart);
    var carries = (!opts || !opts.noCarry) ? carryTable(db, weekStart) : {};
    var settings = db.settings || {};
    var rates = (opts && opts.rates) || defaultRates(db, weekStart);
    var rows = {};
    var lines = { tile: [], interlock: [], truck: [] };

    (db.workers || []).forEach(function (w) {
      rows[w.id] = {
        id: w.id, name: w.name, active: w.active !== false,
        days: 0, tileDays: 0, tileMetres: 0, tileAmt: 0,
        interDays: 0, interCrews: [], interShare: 0, interDaily: 0,
        truckDays: 0, trips: 0, truckAmt: 0,
        extras: 0, gross: 0, advances: 0, carriedIn: 0, carriedOut: 0, net: 0
      };
    });

    days.forEach(function (dateStr) {
      var d = db.days && db.days[dateStr];
      if (!d) return;

      Object.keys(d.entries || {}).forEach(function (wid) {
        var e = d.entries[wid], row = rows[wid];
        if (!row || !e) return;
        var w = (db.workers || []).filter(function (x) { return x.id === wid; })[0];
        if (!w) return;
        if (e.place === 'tile') {
          var role = e.role || w.defRole || 'gali';
          var m = metresOf(e, w, d);
          var rate = rateFor(w, rates, role, weekStart);
          row.tileDays++; row.days++;
          row.tileMetres = R(row.tileMetres + m);
          row.tileAmt = R(row.tileAmt + m * rate);
          lines.tile.push({ date: dateStr, workerId: wid, name: w.name, role: role, metres: m, rate: rate, amount: R(m * rate) });
        } else if (e.place === 'interlock') {
          var cid = e.crewId || w.crewId || null;
          row.interDays++; row.days++;
          if (cid && row.interCrews.indexOf(cid) === -1) row.interCrews.push(cid);
          if ((w.payType || 'share') === 'daily') {
            var dr = rateFor(w, rates, 'worker', weekStart);
            row.interDaily = R(row.interDaily + dr);
            lines.interlock.push({ date: dateStr, workerId: wid, name: w.name, kind: 'daily', crewId: cid, rate: dr, amount: dr });
          }
        } else if (e.place === 'truck') {
          if ((w.payType || 'daily') === 'trip') return;   /* النقلات بتتحسب من سجل النقلات */
          var tdr = rateFor(w, rates, 'driver', weekStart);
          row.truckDays++; row.days++;
          row.truckAmt = R(row.truckAmt + tdr);
          lines.truck.push({ date: dateStr, workerId: wid, name: w.name, kind: 'daily', rate: tdr, days: 1, amount: tdr });
        }
      });

      (d.trips || []).forEach(function (tr) {
        var ids = tr.workerIds || [];
        if (!ids.length) return;
        ids.forEach(function (wid) {
          var row = rows[wid];
          if (!row) return;
          var share = R(Number(tr.amount || 0) / ids.length);
          row.trips++; row.days++;
          row.truckAmt = R(row.truckAmt + share);
          var wn = ((db.workers || []).filter(function (x) { return x.id === wid; })[0] || {}).name || '';
          lines.truck.push({ date: dateStr, workerId: wid, name: wn, kind: 'trip', men: ids.length, amount: share });
        });
      });
    });

    /* أطقم الانترلوك: أمتار الطقم × سعر الطقم = الإجمالي، ويتقسم على شير الأعضاء */
    var crews = {};
    (settings.crews || []).forEach(function (c) {
      crews[c.id] = { id: c.id, name: c.name, rate: Number((rates.crews || {})[c.id] || 0), metres: 0, total: 0, members: [], assigned: 0, diff: 0, extras: 0, extraLines: [] };
    });
    days.forEach(function (dateStr) {
      var d = db.days && db.days[dateStr];
      if (!d || !d.crewMetres) return;
      Object.keys(d.crewMetres).forEach(function (cid) {
        if (!crews[cid]) return;
        var m = Number(d.crewMetres[cid] || 0);
        if (isFinite(m)) crews[cid].metres = R(crews[cid].metres + m);
      });
    });
    Object.keys(crews).forEach(function (cid) { crews[cid].total = R(crews[cid].metres * crews[cid].rate); });

    var ov = (db.overrides && db.overrides[weekStart]) || {};
    var frozen = (db.frozen && db.frozen[weekStart]) || {};
    var ovShare = ov.shares || {};
    var ovCrew = ov.crews || {};

    Object.keys(crews).forEach(function (cid) {
      var c = crews[cid];
      var members = (db.workers || []).filter(function (w) {
        if (w.payType === 'daily') return false;      /* اليومية بتتحسب بالأيام */
        var eff = ovCrew[w.id] || w.crewId;
        return eff === cid;
      });
      members.forEach(function (w) {
        var row = rows[w.id];
        var present = row.interCrews.indexOf(cid) !== -1;
        var custom = ovShare[w.id];
        var hasCustom = (custom !== null && custom !== undefined && custom !== '');
        var fz = (frozen[w.id] !== undefined && frozen[w.id] !== null) ? Number(frozen[w.id]) : null;
        var st = w.shareType || 'pct';
        var sv = Number(w.shareValue || 0);
        var hasShare = (w.shareValue !== null && w.shareValue !== undefined && w.shareValue !== '');
        var share = 0;
        if (present) {
          if (fz !== null) share = fz;
          else if (hasCustom) share = Number(custom);
          else if (st === 'amount') share = sv;
          else share = R(c.total * sv / 100);
        }
        row.interShare = R(row.interShare + share);
        row.interCrews.push('*' + cid);
        c.assigned = R(c.assigned + share);
        c.members.push({ id: w.id, name: w.name, present: present, share: share, days: row.interDays,
                         custom: hasCustom, shareType: st, shareValue: sv, hasShare: hasShare });
      });
      c.diff = R(c.total - c.assigned);
    });

    /* بنود إضافية */
    var crewExtras = 0;
    (db.extras || []).forEach(function (x) {
      if (x.week !== weekStart) return;
      var amt = Number(x.amount || 0);
      if (x.target === 'crew' && crews[x.crewId]) {
        crews[x.crewId].extras = R(crews[x.crewId].extras + amt);
        crews[x.crewId].extraLines.push({ label: x.label, amount: amt });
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

    var workerExtras = 0;
    var list = Object.keys(rows).map(function (k) {
      var r = rows[k];
      r.interCrews = r.interCrews.filter(function (x) { return x.charAt(0) !== '*'; });
      r.gross = R(r.tileAmt + r.interShare + r.interDaily + r.truckAmt + r.extras);
      workerExtras = R(workerExtras + r.extras);
      r.carriedIn = R(carries[r.id] || 0);
      r.net = R(r.gross - r.advances - r.carriedIn);
      r.carriedOut = r.net < 0 ? R(-r.net) : 0;
      return r;
    });

    /* عمال اليوم الواحد */
    var oneoffs = (db.oneoffs || []).filter(function (o) { return weekStartOf(o.date) === weekStart; });
    var oneoffsTotal = oneoffs.reduce(function (s, o) { return R(s + Number(o.amount || 0)); }, 0);

    var totals = { tile: 0, interlock: 0, truck: 0, workerExtras: workerExtras, crewExtras: crewExtras,
                   oneoffs: R(oneoffsTotal), advances: 0, carriedIn: 0, carriedOut: 0, gross: 0, net: 0,
                   crewMetres: 0, crewMoney: 0 };
    list.forEach(function (r) {
      if (r.active === false && r.gross === 0 && r.advances === 0 && r.carriedIn === 0) return;
      totals.tile = R(totals.tile + r.tileAmt);
      totals.interlock = R(totals.interlock + r.interShare + r.interDaily);
      totals.truck = R(totals.truck + r.truckAmt);
      totals.advances = R(totals.advances + r.advances);
      totals.carriedIn = R(totals.carriedIn + r.carriedIn);
      totals.carriedOut = R(totals.carriedOut + r.carriedOut);
      totals.net = R(totals.net + r.net);
    });
    Object.keys(crews).forEach(function (cid) {
      totals.crewMetres = R(totals.crewMetres + crews[cid].metres);
      totals.crewMoney = R(totals.crewMoney + crews[cid].total);
    });
    totals.gross = R(totals.tile + totals.interlock + totals.truck + totals.workerExtras + totals.crewExtras + totals.oneoffs);

    return {
      weekStart: weekStart,
      weekEnd: days[5],
      days: days,
      rows: rows,
      list: list,
      lines: lines,
      crews: crews,
      extras: (db.extras || []).filter(function (x) { return x.week === weekStart; }),
      oneoffs: oneoffs,
      totals: totals
    };
  }

  var api = {
    R: R, ymd: ymd, parseYmd: parseYmd, todayStr: todayStr, addDays: addDays,
    weekStartOf: weekStartOf, workDays: workDays, dayName: dayName, shortDate: shortDate,
    weekLabel: weekLabel, rateFor: rateFor, rateAt: rateAt, defaultRates: defaultRates, TILE_ROLE_IDS: TILE_ROLE_IDS, metresOf: metresOf, computeWeek: computeWeek,
    weekOfAdvance: weekOfAdvance, carryTable: carryTable,
    DAY_NAMES: DAY_NAMES, MONTHS: MONTHS
  };
  g.Calc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

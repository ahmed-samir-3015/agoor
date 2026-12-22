/* حسابات الأجور — دوال نقية تعمل في المتصفح وفي الاختبار */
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
    var dow = d.getDay();            // 6 = السبت
    var back = (dow + 1) % 7;        // السبت 0، الأحد 1 ... الجمعة 6
    d.setDate(d.getDate() - back);
    return ymd(d);
  }
  function workDays(startStr) {
    var out = [], i;
    for (i = 0; i < 6; i++) out.push(addDays(startStr, i));   // السبت .. الخميس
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

  function rateFor(w, settings) {
    if (w.rate !== null && w.rate !== undefined && w.rate !== '') return Number(w.rate);
    if (w.section === 'tile') return Number((settings.tileRates || {})[w.role] || 0);
    if (w.section === 'truck') return Number((settings.truck || {})[w.role] || 0);
    return 0;
  }

  /* الأمتار المحسوبة للعامل في يوم معيّن: فرد الأرضية بياخد أمتار الصانع اللي بيخدمه */
  function metresFor(day, w) {
    if (!day) return 0;
    var map = day.tileMetres || {};
    if (w.servesId) {
      if (!day.present || day.present.indexOf(w.servesId) === -1) return 0;
      var m = map[w.servesId];
      if (m !== null && m !== undefined && m !== '') return Number(m);
    }
    var own = map[w.id];
    return (own !== null && own !== undefined && own !== '') ? Number(own) : 0;
  }

  function weekOfAdvance(a) { return a.week || weekStartOf(a.date); }

  function earliestWeek(db) {
    var list = [];
    (db.advances || []).forEach(function (a) { list.push(weekOfAdvance(a)); });
    list.sort();
    return list[0] || null;
  }

  /* رصيد مرحّل: كل أسبوع يتحسب لوحده، وأي عجز في أسبوع يترحّل لللي بعده */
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
    var rows = {};
    var bySection = { tile: [], interlock: [], truck: [] };

    (db.workers || []).forEach(function (w) {
      rows[w.id] = {
        id: w.id, name: w.name, section: w.section, role: w.role, crewId: w.crewId || null,
        payType: w.payType || 'metre', active: w.active !== false,
        rate: rateFor(w, settings), days: 0, metres: 0, gross: 0, share: 0,
        daily: 0, tripPay: 0, trips: 0, advances: 0, carriedIn: 0, carriedOut: 0, net: 0
      };
      if (bySection[w.section]) bySection[w.section].push(w.id);
    });

    var presentIn = function (day, id) { return !!(day && day.present && day.present.indexOf(id) !== -1); };

    days.forEach(function (dateStr) {
      var day = db.days && db.days[dateStr];
      if (!day) return;

      (db.workers || []).forEach(function (w) {
        var row = rows[w.id];
        if (!row) return;
        if (w.section === 'truck' && (w.payType || 'daily') === 'trip') {
          var gotT = 0, tripsT = 0;
          (day.trips || []).forEach(function (tr) {
            var ids = tr.workerIds || [];
            if (ids.indexOf(w.id) === -1 || !ids.length) return;
            gotT += Number(tr.amount || 0) / ids.length;
            tripsT += 1;
          });
          row.tripPay = R((row.tripPay || 0) + gotT);
          row.trips = (row.trips || 0) + tripsT;
          row.gross += gotT;
          if (tripsT) row.days++;
          return;
        }
        if (!presentIn(day, w.id)) return;
        row.days++;

        if (w.section === 'tile') {
          var m = metresFor(day, w);
          row.metres += m;
          row.gross += m * rateFor(w, settings);
        } else if (w.section === 'truck') {
          row.daily += rateFor(w, settings);
          row.gross += rateFor(w, settings);
        } else if (w.section === 'interlock' && (w.payType || 'share') === 'daily') {
          row.daily += rateFor(w, settings);
          row.gross += rateFor(w, settings);
        }
      });
    });

    /* أطقم الانترلوك: الأمتار × سعر الطقم = إجمالي الطقم، وبعدين يتقسم */
    var crews = {};
    (settings.crews || []).forEach(function (c) {
      crews[c.id] = { id: c.id, name: c.name, rate: Number(c.rate || 0), metres: 0, total: 0, members: [], presentCount: 0, equalShare: 0, assigned: 0 };
    });
    days.forEach(function (dateStr) {
      var day = db.days && db.days[dateStr];
      if (!day || !day.crewMetres) return;
      Object.keys(day.crewMetres).forEach(function (cid) {
        if (!crews[cid]) return;
        var m = Number(day.crewMetres[cid] || 0);
        if (isFinite(m)) crews[cid].metres += m;
      });
    });
    Object.keys(crews).forEach(function (cid) {
      var c = crews[cid];
      c.metres = R(c.metres);
      c.total = R(c.metres * c.rate);
    });

    var ov = (db.overrides && db.overrides[weekStart]) || {};
    var frozen = (db.frozen && db.frozen[weekStart]) || {};
    var ovCrew = ov.crews || {};
    var ovShare = ov.shares || {};

    Object.keys(crews).forEach(function (cid) {
      var c = crews[cid];
      var members = (db.workers || []).filter(function (w) {
        if (w.section !== 'interlock' || (w.payType || 'share') !== 'share') return false;
        var eff = ovCrew[w.id] || w.crewId;
        return eff === cid;
      });
      var present = members.filter(function (w) { return rows[w.id].days > 0; });
      var equal = present.length ? R(c.total / present.length) : 0;
      c.equalShare = equal;
      c.presentCount = present.length;
      c.members = members.map(function (w) {
        var row = rows[w.id];
        var custom = ovShare[w.id];
        var hasCustom = (custom !== null && custom !== undefined && custom !== '');
        var fz = (frozen[w.id] !== undefined && frozen[w.id] !== null) ? Number(frozen[w.id]) : null;
        var st = w.shareType || 'pct';
        var sv = Number(w.shareValue || 0);
        var hasShare = (w.shareValue !== null && w.shareValue !== undefined && w.shareValue !== '');
        var share = 0;
        if (present.indexOf(w) !== -1) {
          if (fz !== null) share = fz;
          else if (hasCustom) share = Number(custom);
          else if (st === 'amount') share = sv;
          else share = R(c.total * sv / 100);
        }
        row.share = R(share);
        row.gross = R(row.gross + row.share);
        row.crewId = cid;
        c.assigned = R(c.assigned + row.share);
        return { id: w.id, name: w.name, present: present.indexOf(w) !== -1, share: row.share,
                 custom: hasCustom, days: row.days, shareType: st, shareValue: sv, hasShare: hasShare };
      });
      c.diff = R(c.total - c.assigned);
    });

    (db.advances || []).forEach(function (a) {
      if (weekOfAdvance(a) !== weekStart) return;
      var row = rows[a.workerId];
      if (!row) return;
      row.advances = R(row.advances + Number(a.amount || 0));
    });

    var list = Object.keys(rows).map(function (k) {
      var r = rows[k];
      r.gross = R(r.gross); r.advances = R(r.advances); r.metres = R(r.metres);
      r.carriedIn = R(carries[r.id] || 0);
      r.net = R(r.gross - r.advances - r.carriedIn);
      r.carriedOut = r.net < 0 ? R(-r.net) : 0;
      return r;
    });

    var secTotals = { tile: 0, interlock: 0, truck: 0 };
    var advTotal = 0, grossTotal = 0, carryInTotal = 0, carryOutTotal = 0, netTotal = 0;
    list.forEach(function (r) {
      if (r.active === false && r.gross === 0 && r.advances === 0 && r.carriedIn === 0) return;
      secTotals[r.section] = R(secTotals[r.section] + r.gross);
      grossTotal = R(grossTotal + r.gross);
      advTotal = R(advTotal + r.advances);
      carryInTotal = R(carryInTotal + r.carriedIn);
      carryOutTotal = R(carryOutTotal + r.carriedOut);
      netTotal = R(netTotal + r.net);
    });

    var crewMetresTotal = 0, crewMoneyTotal = 0;
    Object.keys(crews).forEach(function (cid) { crewMetresTotal += crews[cid].metres; crewMoneyTotal += crews[cid].total; });

    return {
      weekStart: weekStart,
      weekEnd: days[5],
      days: days,
      rows: rows,
      list: list,
      bySection: bySection,
      crews: crews,
      totals: {
        tile: R(secTotals.tile),
        interlock: R(secTotals.interlock),
        truck: R(secTotals.truck),
        gross: R(grossTotal),
        advances: R(advTotal),
        carriedIn: R(carryInTotal),
        carriedOut: R(carryOutTotal),
        net: R(netTotal),
        crewMetres: R(crewMetresTotal),
        crewMoney: R(crewMoneyTotal)
      }
    };
  }

  var api = {
    R: R, ymd: ymd, parseYmd: parseYmd, todayStr: todayStr, addDays: addDays,
    weekStartOf: weekStartOf, workDays: workDays, dayName: dayName, shortDate: shortDate,
    weekLabel: weekLabel, rateFor: rateFor, metresFor: metresFor, computeWeek: computeWeek,
    weekOfAdvance: weekOfAdvance, carryTable: carryTable,
    DAY_NAMES: DAY_NAMES, MONTHS: MONTHS
  };
  g.Calc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

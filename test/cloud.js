/* المزامنة السحابية — Firebase (خطة Spark المجانية، من غير أي فلوس)
   البيانات بتتحفظ على الموبايل الأول، والسحابة نسخة تانية.
   لو مفيش نت، الشغل بيكمل عادي وبيطلع للسحابة أول ما النت يرجع. */
(function (g) {
  'use strict';

  var CFG = g.AGOOR_FIREBASE || null;
  var SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
  var DOC = ['factories', 'test'];   /* نسخة التجربة: مستند منفصل تماماً عن factories/main */
  var META_KEY = 'agoor_sync_meta';
  var BACKUP_KEY = 'agoor_cloud_backup';

  var state = {
    configured: !!CFG,
    ready: false,
    user: null,
    status: CFG ? 'off' : 'unconfigured',
    lastSync: null,
    lastError: null,
    pending: false,
    device: null
  };
  var listeners = [];
  var app = null, auth = null, db = null;
  var pushTimer = null;
  var api = null;              /* الواجهة اللي بنصدّرها — الدوال بتستخدمها عشان تتّست */

  function notify() {
    listeners.forEach(function (f) { try { f(state); } catch (e) { } });
  }
  function onChange(f) { listeners.push(f); return function () { listeners = listeners.filter(function (x) { return x !== f; }); }; }

  function meta() {
    try { return JSON.parse(localStorage.getItem(META_KEY) || '{}'); } catch (e) { return {}; }
  }
  function setMeta(patch) {
    var m = meta();
    Object.keys(patch).forEach(function (k) { m[k] = patch[k]; });
    try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch (e) { }
    state.lastSync = m.lastSync || null;
  }
  function deviceId() {
    var m = meta();
    if (!m.device) {
      m.device = 'd' + Math.random().toString(36).slice(2, 10);
      try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch (e) { }
    }
    return m.device;
  }

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = function () { res(); };
      s.onerror = function () { rej(new Error('تعذّر تحميل ' + src)); };
      document.head.appendChild(s);
    });
  }

  function init(force) {
    if (!CFG) { state.status = 'unconfigured'; notify(); return Promise.resolve(false); }
    if (app) return Promise.resolve(!!state.user);
    /* مش بنحمّل مكتبات فايربيز غير لو الجهاز دخل قبل كده أو المستخدم دوس دخول،
       عشان التطبيق يفضل شغال أوفلاين من غير أي اعتماد على النت */
    var m = meta();
    if (!force && !m.everSignedIn) { state.status = 'signedout'; notify(); return Promise.resolve(false); }
    return loadScript(SDK + 'firebase-app-compat.js')
      .then(function () { return loadScript(SDK + 'firebase-auth-compat.js'); })
      .then(function () { return loadScript(SDK + 'firebase-firestore-compat.js'); })
      .then(function () {
        app = g.firebase.initializeApp(CFG);
        auth = g.firebase.auth();
        db = g.firebase.firestore();
        try { db.enablePersistence({ synchronizeTabs: true }); } catch (e) { }
        deviceId();
        return new Promise(function (res) {
          auth.onAuthStateChanged(function (u) {
            state.user = u;
            state.ready = true;
            state.status = u ? 'signed' : 'signedout';
            notify();
            res(!!u);
          });
        });
      })
      .catch(function (e) {
        state.status = 'error';
        state.lastError = String((e && e.message) || e);
        notify();
        return false;
      });
  }

  function signIn(email, code) {
    return init(true).then(function () {
      if (!auth) throw new Error('السحابة مش متظبطة');
      if (!email || !code) throw new Error('اكتب الإيميل والكود');
      return auth.signInWithEmailAndPassword(String(email).trim(), code);
    }).then(function () {
      setMeta({ everSignedIn: true, email: String(email).trim() });
      state.status = 'signed'; state.lastError = null; notify();
      return true;
    }).catch(function (e) {
      state.lastError = friendly(e);
      notify();
      throw e;
    });
  }

  function friendly(e) {
    var c = (e && e.code) || '';
    if (c === 'auth/wrong-password' || c === 'auth/invalid-credential' || c === 'auth/invalid-login-credentials') return 'الكود غلط';
    if (c === 'auth/too-many-requests') return 'محاولات كتير — استنى شوية وجرّب تاني';
    if (c === 'auth/network-request-failed') return 'مفيش نت';
    if (c === 'auth/weak-password') return 'الكود الجديد قصير — ٦ حروف على الأقل';
    if (c === 'auth/requires-recent-login') return 'محتاج تدخل الكود الحالي الأول';
    return String((e && e.message) || e);
  }

  function signOut() {
    if (!auth) return Promise.resolve();
    return auth.signOut().then(function () { state.user = null; state.status = 'signedout'; notify(); });
  }

  /* تغيير كود الدخول من جوه التطبيق */
  function changeCode(currentCode, newCode) {
    return init().then(function () {
      var u = auth && auth.currentUser;
      if (!u) throw new Error('لازم تدخل الأول');
      var cred = g.firebase.auth.EmailAuthProvider.credential(u.email, currentCode);
      return u.reauthenticateWithCredential(cred).then(function () { return u.updatePassword(newCode); });
    }).then(function () { return true; })
      .catch(function (e) { state.lastError = friendly(e); notify(); throw new Error(friendly(e)); });
  }

  /* سحب نسخة السحابة */
  function pull() {
    if (!db || !state.user) return Promise.resolve(null);
    return db.collection(DOC[0]).doc(DOC[1]).get().then(function (snap) {
      if (!snap.exists) return null;
      var d = snap.data() || {};
      return { data: d.data || null, updatedAt: Number(d.updatedAt || 0), device: d.device || '' };
    });
  }

  /* طلوع نسخة للسحابة — بنقارن بالسحابة الأول، ولو الجديدة أقل شغل بنسأل المستخدم */
  function push(payload, stamp, opts) {
    if (!db || !state.user) return Promise.resolve(false);
    opts = opts || {};
    var col = db.collection(DOC[0]);
    return col.doc(DOC[1]).get().then(function (snap) {
      var remote = snap && snap.exists ? (snap.data() || {}) : null;
      var remoteData = remote ? (remote.data || null) : null;
      if (!opts.confirmed && shouldConfirm(payload, remoteData)) {
        var ok = true;
        try {
          ok = g.confirm('النسخة اللي معاك فيها شغل أقل من اللي في السحابة. ' +
            'اللي في السحابة: ' + stats(remoteData).days + ' يوم و' + stats(remoteData).lines + ' سطر. ' +
            'اللي معاك: ' + stats(payload).days + ' يوم و' + stats(payload).lines + ' سطر. ' +
            'ترفعها فعلًا؟ (الرفع هيمسح شغل السحابة)');
        } catch (e) { ok = true; }
        if (!ok) {
          state.pending = true;
          state.lastError = 'الرفع متوقف: النسخة اللي معاك فيها شغل أقل من السحابة.';
          notify();
          return false;
        }
      }
      return backupBeforePush(remoteData, Date.now()).then(function () {
        var body = { data: payload, updatedAt: Number(stamp || Date.now()), device: deviceId(), v: payload && payload.v };
        return col.doc(DOC[1]).set(body);
      });
    }).then(function (r) {
      if (r === false) return false;
      setMeta({ lastSync: Date.now(), lastPush: Number(stamp || Date.now()) });
      state.status = 'signed'; state.pending = false; state.lastError = null;
      notify();
      return true;
    }).catch(function (e) {
      state.pending = true;
      state.lastError = friendly(e);
      notify();
      return false;
    });
  }

  /* كم يوم فيه شغل وكم سطر — عشان نمنع رفع نسخة أقل شغل من اللي في السحابة */
  function stats(d) {
    var out = { days: 0, lines: 0 };
    var dd = (d && d.days) || {};
    Object.keys(dd).forEach(function (k) {
      var day = dd[k] || {};
      var l = Object.keys(day.entries || {}).length + (day.tileWork || []).length +
              (day.trips || []).length + Object.keys(day.crewMetres || {}).length +
              Object.keys(day.monDays || {}).length;
      if (l > 0) { out.days++; out.lines += l; }
    });
    return out;
  }
  /* هل النسخة الجديدة أقل شغل من اللي في السحابة؟ لو أيام أقل أو سطور أقل → محتاجة تأكيد */
  function shouldConfirm(candidate, remoteData) {
    if (!remoteData) return false;
    var a = stats(candidate), b = stats(remoteData);
    return a.days < b.days || a.lines < b.lines;
  }
  function dayKey(d) {
    var t = d || new Date();
    var mm = String(t.getMonth() + 1), dd2 = String(t.getDate());
    if (mm.length < 2) mm = '0' + mm;
    if (dd2.length < 2) dd2 = '0' + dd2;
    return 'backup-' + t.getFullYear() + '-' + mm + '-' + dd2;
  }
  /* نسخة احتياطية يومية قبل أي رفع — آخر ٧ أيام */
  function backupBeforePush(remoteData, stamp) {
    if (!db || !remoteData) return Promise.resolve(false);
    var col = db.collection(DOC[0]);
    return col.doc(dayKey()).set({ data: remoteData, updatedAt: Number(stamp || Date.now()), note: 'نسخة تلقائية قبل الرفع' })
      .then(function () { return col.get(); })
      .then(function (snap) {
        var keys = [];
        snap.forEach(function (doc) { if (doc.id.slice(0, 7) === 'backup-') keys.push(doc.id); });
        keys.sort();
        var old = keys.slice(0, Math.max(0, keys.length - 7));
        return Promise.all(old.map(function (id) { return col.doc(id).delete().catch(function () { return null; }); }));
      })
      .catch(function () { return false; });
  }

  /* بيانات فاضية؟ مفيش عمال ولا يوم فيه شغل ولا أي حركة */
  function isBlank(d) {
    if (!d || typeof d !== 'object') return true;
    if ((d.workers || []).length) return false;
    var days = d.days || {};
    var busy = Object.keys(days).some(function (k) {
      var day = days[k] || {};
      return Object.keys(day.entries || {}).length || (day.tileWork || []).length ||
             (day.trips || []).length || Object.keys(day.crewMetres || {}).length ||
             Object.keys(day.attendance || {}).length;
    });
    if (busy) return false;
    return !((d.advances || []).length || (d.oneoffs || []).length ||
             (d.extras || []).length || (d.factoryItems || []).length);
  }

  /* قرار المزامنة: مين يكسب — دالة صافية عشان تتّست لوحدها */
  function decide(localData, remote, m) {
    m = m || {};
    var remoteData = remote && remote.data;
    var localBlank = isBlank(localData);
    if (!remoteData) return localBlank ? { action: 'same', reason: 'both-empty' } : { action: 'push-first', reason: 'no-cloud-copy' };
    if (isBlank(remoteData)) {
      /* السحابة فاضية: عمرها ما تمسح شغل موجود على الجهاز */
      return localBlank ? { action: 'same', reason: 'both-empty' } : { action: 'push-first', reason: 'cloud-blank' };
    }
    /* السحابة فيها شغل: جهاز فاضي ما بيكتبش فوقها أبدًا */
    if (localBlank) return { action: 'pull', reason: 'local-blank' };
    var remoteAt = Number(remote.updatedAt || 0);
    var lastPull = Number(m.lastPull || 0);
    var lastLocal = Number(m.lastLocal || 0);
    if (lastLocal > remoteAt) return { action: 'push', reason: 'local-newer' };
    if (remoteAt > lastPull) return { action: 'pull', reason: 'cloud-newer' };
    return { action: 'same', reason: 'in-sync' };
  }

  /* اتغيّرت البيانات محليًا: طلّعها للسحابة بعد شوية */
  function localChanged(getData) {
    if (!CFG || !state.user) return;
    /* جهاز فاضي ما يبعتش نسخة فاضية فوق السحابة — لو عايز تمسح كل حاجة، التطبيق بيبعت المسح بنفسه */
    if (isBlank(getData())) { state.pending = false; notify(); return; }
    state.pending = true; notify();
    clearTimeout(pushTimer);
    pushTimer = setTimeout(function () {
      var payload = getData();
      if (isBlank(payload)) { state.pending = false; notify(); return; }
      var stamp = Date.now();
      setMeta({ lastLocal: stamp });
      api.push(payload, stamp);
    }, 1500);
  }

  /* قرار الدمج عند أول فتح: الأحدث يكسب، والقديم بيتحفظ نسخة */
  function syncNow(localData, applyRemote) {
    if (!CFG || !state.user) return Promise.resolve('off');
    clearTimeout(pushTimer);          /* مفيش طلوع معلّق وسط المزامنة */
    state.pending = false;
    var m = meta();
    return api.pull().then(function (remote) {
      var d = decide(localData, remote, m);
      var stamp = Date.now();
      if (d.action === 'pull') {
        /* السحابة كسبت: بنحفظ نسخة الجهاز الأول، والمستخدم يقدر يرجّعها من شاشة السحابة */
        try { localStorage.setItem(BACKUP_KEY, JSON.stringify({ at: stamp, data: localData })); } catch (e) { }
        setMeta({ lastPull: Number(remote.updatedAt || 0), lastSync: stamp, lastBackupAt: stamp });
        applyRemote(remote.data, Number(remote.updatedAt || 0));
        return 'pulled';
      }
      if (d.action === 'push-first' || d.action === 'push') {
        var ts = d.action === 'push' ? Math.max(Number(m.lastLocal || 0), stamp) : stamp;
        setMeta({ lastLocal: ts, lastSync: stamp, lastPull: d.action === 'push-first' ? 0 : Number(remote.updatedAt || 0) });
        return api.push(localData, ts).then(function () { return d.action === 'push-first' ? 'pushed-first' : 'pushed'; });
      }
      setMeta({ lastPull: Number((remote && remote.updatedAt) || 0), lastSync: stamp });
      return 'same';
    }).catch(function (e) {
      state.lastError = friendly(e);
      notify();
      return 'error';
    });
  }

  function statusText() {
    if (!CFG) return 'السحابة مش متظبطة';
    if (state.status === 'error') return 'مشكلة في السحابة: ' + (state.lastError || '');
    if (!state.user) return 'مش متصل بالسحابة';
    if (state.pending) return 'فيه تعديلات لسه ما طلعتش للسحابة';
    if (state.lastSync) return 'آخر مزامنة: ' + new Date(state.lastSync).toLocaleString('ar-EG');
    return 'متصل بالسحابة';
  }

  api = {
    state: state, init: init, signIn: signIn, signOut: signOut, changeCode: changeCode,
    pull: pull, push: push, syncNow: syncNow, localChanged: localChanged,
    isBlank: isBlank, decide: decide, stats: stats, shouldConfirm: shouldConfirm, dayKey: dayKey,
    backupBeforePush: backupBeforePush, _setDb: function (x) { db = x; },
    onChange: onChange, statusText: statusText, meta: meta, setMeta: setMeta,
    backupKey: BACKUP_KEY, friendly: friendly
  };
  g.Cloud = api;
})(typeof window !== 'undefined' ? window : globalThis);

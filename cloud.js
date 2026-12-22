/* المزامنة السحابية — Firebase (خطة Spark المجانية، من غير أي فلوس)
   البيانات بتتحفظ على الموبايل الأول، والسحابة نسخة تانية.
   لو مفيش نت، الشغل بيكمل عادي وبيطلع للسحابة أول ما النت يرجع. */
(function (g) {
  'use strict';

  var CFG = g.AGOOR_FIREBASE || null;
  var SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
  var DOC = ['factories', 'main'];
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

  /* طلوع نسخة للسحابة */
  function push(payload, stamp) {
    if (!db || !state.user) return Promise.resolve(false);
    var body = { data: payload, updatedAt: Number(stamp || Date.now()), device: deviceId(), v: payload && payload.v };
    return db.collection(DOC[0]).doc(DOC[1]).set(body).then(function () {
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

  /* اتغيّرت البيانات محليًا: طلّعها للسحابة بعد شوية */
  function localChanged(getData) {
    if (!CFG || !state.user) return;
    state.pending = true; notify();
    clearTimeout(pushTimer);
    pushTimer = setTimeout(function () {
      var payload = getData();
      var stamp = Date.now();
      setMeta({ lastLocal: stamp });
      push(payload, stamp);
    }, 1500);
  }

  /* قرار الدمج عند أول فتح: الأحدث يكسب، والقديم بيتحفظ نسخة */
  function syncNow(localData, applyRemote) {
    if (!CFG || !state.user) return Promise.resolve('off');
    var m = meta();
    return pull().then(function (remote) {
      if (!remote || !remote.data) {
        var stamp = Date.now();
        setMeta({ lastLocal: stamp, lastPull: 0 });
        return push(localData, stamp).then(function () { return 'pushed-first'; });
      }
      var remoteAt = Number(remote.updatedAt || 0);
      var lastPull = Number(m.lastPull || 0);
      var lastLocal = Number(m.lastLocal || 0);
      var localNewer = lastLocal > remoteAt;
      if (remoteAt > lastPull && !localNewer) {
        /* السحابة أحدث: نستبدل المحلي، وبنحفظ نسخة من اللي كان على الجهاز */
        try { localStorage.setItem(BACKUP_KEY, JSON.stringify({ at: Date.now(), data: localData })); } catch (e) { }
        setMeta({ lastPull: remoteAt, lastSync: Date.now() });
        applyRemote(remote.data, remoteAt);
        return 'pulled';
      }
      if (lastLocal > remoteAt) {
        return push(localData, lastLocal).then(function () { return 'pushed'; });
      }
      setMeta({ lastPull: remoteAt, lastSync: Date.now() });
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

  g.Cloud = {
    state: state, init: init, signIn: signIn, signOut: signOut, changeCode: changeCode,
    pull: pull, push: push, syncNow: syncNow, localChanged: localChanged,
    onChange: onChange, statusText: statusText, meta: meta, setMeta: setMeta,
    backupKey: BACKUP_KEY, friendly: friendly
  };
})(typeof window !== 'undefined' ? window : globalThis);

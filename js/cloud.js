(function () {
  const cfg = () => (window.TB_CLOUD_CONFIG && window.TB_CLOUD_CONFIG.apiKey ? window.TB_CLOUD_CONFIG : null);
  let backend = window.TB_CLOUD_BACKEND || null, loading = null, user = null; const subs = [];
  const enabled = () => !!(backend || cfg());
  const script = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.append(s); });

  async function init() {
    if (!backend) {
      if (!cfg()) throw new Error('Accounts are not configured');
      if (!loading) loading = (async () => {
        const base = 'https://www.gstatic.com/firebasejs/10.12.5/';
        for (const f of ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js']) await script(base + f);
        const fb = window.firebase; fb.initializeApp(cfg()); const auth = fb.auth(), db = fb.firestore();
        const col = uid => db.collection('users').doc(uid).collection('sessions');
        backend = {
          onAuth: cb => auth.onAuthStateChanged(u => cb(u ? { uid: u.uid, email: u.email } : null)),
          signIn: (e, p) => auth.signInWithEmailAndPassword(e, p), signUp: (e, p) => auth.createUserWithEmailAndPassword(e, p),
          getType: async uid => { const d = await db.collection('users').doc(uid).get(); return d.exists ? d.data().type || null : null; },
          setType: (uid, type) => db.collection('users').doc(uid).set({ type }, { merge: true }),
          getType: async uid => { const d = await db.collection('users').doc(uid).get(); return d.exists ? d.data().type || null : null; },
          setType: (uid, type) => db.collection('users').doc(uid).set({ type }, { merge: true }),
          token: () => (auth.currentUser ? auth.currentUser.getIdToken() : null),
          reset: e => auth.sendPasswordResetEmail(e), signOut: () => auth.signOut(),
          add: async (uid, d) => (await col(uid).add(Object.assign({}, d, { at: fb.firestore.FieldValue.serverTimestamp() }))).id,
          setTutor: (uid, id, tutor) => col(uid).doc(id).update({ tutor }),
          list: async uid => (await col(uid).orderBy('at', 'desc').limit(20).get()).docs.map(x => x.data())
        };
      })();
      await loading;
    }
    if (!init.hooked) { init.hooked = true; backend.onAuth(u => { user = u; try { localStorage.setItem('tb_acct', u ? '1' : ''); } catch (e) {} subs.forEach(f => f(u)); }); }
    return backend;
  }

  const clean = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
  function summary(x) {
    return { title: clean(x.title, 120), date: clean(x.date, 10), lang: clean(x.lang, 8), total: +x.total || 0, max: +x.max || 0, missed: (x.missed || []).slice(0, 8).map(q => clean(q, 160)), tutor: String(x.tutor || '').slice(0, 6000) };
  }

  window.TBCloud = {
    enabled, summary, user: () => user, onChange: f => subs.push(f),
    resume: () => { try { if (enabled() && localStorage.getItem('tb_acct')) return init().catch(() => {}); } catch (e) {} return Promise.resolve(); },
    open: () => init(),
    signIn: async (e, p) => { await (await init()).signIn(e, p); },
    signUp: async (e, p) => { await (await init()).signUp(e, p); },
    reset: async e => { await (await init()).reset(e); },
    getType: async () => (user && backend && backend.getType ? backend.getType(user.uid) : null),
    setType: async type => { if (user && backend && backend.setType) await backend.setType(user.uid, type); },
    getType: async () => (user && backend && backend.getType ? backend.getType(user.uid) : null),
    setType: async type => { if (user && backend && backend.setType) await backend.setType(user.uid, type); },
    token: async () => (user && backend && backend.token ? backend.token() : null),
    signOut: async () => { await (await init()).signOut(); },
    save: async x => (user ? backend.add(user.uid, summary(x)) : null),
    saveTutor: async (id, text) => { if (user && id) await backend.setTutor(user.uid, id, String(text || '').slice(0, 6000)); },
    history: async () => (user ? backend.list(user.uid) : [])
  };
})();

/*
 * DeadlineDeck accounts: sign-in, sign-up, and every call to the
 * shared database. app.js talks to Firebase only through window.CBAccount.
 *
 * Demo mode: when firebase-config.js has no apiKey, CBAccount.enabled is false and none
 * of this runs. The site then works exactly as before (no sign-in, notices kept in the
 * visitor's own browser).
 *
 * Testing: on localhost only, add ?emulator=1 to the address to use the Firebase
 * emulators instead of a real project.
 */
(function () {
  'use strict';

  const FIREBASE_VERSION = '10.14.1';
  const cfg = window.CAMPUSBOARD_FIREBASE || {};
  const onLocalhost = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const emulator = onLocalhost && new URLSearchParams(location.search).get('emulator') === '1';
  const enabled = emulator || !!(cfg.apiKey && cfg.projectId);

  const opts = window.CAMPUSBOARD_OPTIONS || {};
  // By default a sign-in lasts only until the tab or browser is closed, so the login
  // page appears every time the app is opened. Set staySignedIn in firebase-config.js to change that.
  const A = { enabled, emulator, staySignedIn: !!opts.staySignedIn };
  window.CBAccount = A;

  let auth = null;
  let db = null;
  let pendingName = null; // the name typed on the sign-up form, used for the new profile

  // ===================================================================
  // Loading the Firebase SDK (only when accounts are switched on)
  // ===================================================================
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Could not load ' + src));
      document.head.appendChild(s);
    });
  }

  A.load = function () {
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-`;
    return ['app', 'auth', 'firestore']
      .map((n) => `${base}${n}-compat.js`)
      .reduce((p, src) => p.then(() => loadScript(src)), Promise.resolve())
      .then(() => {
        const conf = emulator
          ? { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-campusboard', appId: 'demo-app' }
          : cfg;
        firebase.initializeApp(conf);
        auth = firebase.auth();
        db = firebase.firestore();
        if (emulator) {
          auth.useEmulator('http://127.0.0.1:9099', { disableWarnings: true });
          db.useEmulator('127.0.0.1', 8080);
        }
        const P = firebase.auth.Auth.Persistence;
        return auth.setPersistence(A.staySignedIn ? P.LOCAL : P.SESSION);
      });
  };

  // ===================================================================
  // Sign-in calls
  // ===================================================================
  A.onAuth = (cb) => auth.onAuthStateChanged(cb);
  A.signIn = (email, password) => auth.signInWithEmailAndPassword(email, password);
  A.google = () => auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
  A.reset = (email) => auth.sendPasswordResetEmail(email);
  A.signOut = () => auth.signOut();
  A.resendVerification = () => (auth.currentUser ? auth.currentUser.sendEmailVerification() : Promise.reject(new Error('Not signed in')));
  A.checkVerified = async () => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    if (auth.currentUser.emailVerified) {
      try { await auth.currentUser.getIdToken(true); } catch (e) {}
      return true;
    }
    return false;
  };

  A.signUp = async function (name, email, password, phone) {
    pendingName = name;
    const cred = await auth.createUserWithEmailAndPassword(email, password);
    // The optional WhatsApp number from the sign-up form is kept as an unconfirmed draft in this
    // person's own settings. Nothing is ever sent to it until they confirm it with a code.
    if (phone) { try { await db.doc('notifSettings/' + cred.user.uid).set({ phoneDraft: phone, updatedAt: new Date().toISOString() }, { merge: true }); } catch (e) { /* they can add it in Settings */ } }
    try { await cred.user.updateProfile({ displayName: name }); } catch (e) { /* the profile document has the name */ }
    try { await cred.user.sendEmailVerification(); } catch (e) { /* not essential */ }
    return cred.user;
  };

  // The profile document: created on first sign-in, refreshed on later ones.
  A.loadProfile = async function (user) {
    const ref = db.doc('users/' + user.uid);
    const snap = await ref.get();
    const now = new Date().toISOString();
    if (!snap.exists) {
      const fallback = (user.email || 'Student').split('@')[0];
      const profile = {
        name: (pendingName || user.displayName || fallback).slice(0, 80),
        email: user.email || '',
        blocked: false,
        createdAt: now,
        lastLoginAt: now,
      };
      await ref.set(profile);
      pendingName = null;
      return Object.assign({ uid: user.uid }, profile);
    }
    const profile = snap.data();
    if (!profile.blocked) ref.update({ lastLoginAt: now }).catch(() => {});
    return Object.assign({ uid: user.uid }, profile);
  };

  // Asks the server, so the security rules stay the single source of truth: an administrator
  // can list everyone's profiles, nobody else can. Also accepts an account listed in admins.
  A.isAdmin = async function (user) {
    const probe = async () => { try { await db.collection('users').limit(1).get(); return true; } catch (e) { return false; } };
    try { if ((await db.doc('admins/' + user.uid).get()).exists) return true; } catch (e) { /* not listed */ }
    if (await probe()) return true;
    // Just verified your email? The sign-in token can be older than the verification, and the
    // server only trusts what the token says. Refresh it once (only when the token says
    // "unverified"), reconnect so Firestore sends the new one, and ask again.
    try {
      const claims = (await user.getIdTokenResult()).claims;
      if (claims.email_verified !== true) {
        await user.reload();
        if (auth.currentUser && auth.currentUser.emailVerified) {
          await auth.currentUser.getIdToken(true);
          try { await db.disableNetwork(); await db.enableNetwork(); } catch (e) { /* retry anyway */ }
          return await probe();
        }
      }
    } catch (e) { /* stay a normal user */ }
    return false;
  };

  // ===================================================================
  // Shared data
  // ===================================================================
  const docs = (snap) => snap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
  // Only ever asks for this person's own notices. The security rules refuse any other query.
  A.subscribeNotices = (uid, cb, err) => db.collection('notices').where('authorUid', '==', uid).onSnapshot((s) => cb(docs(s)), err);
  A.subscribeState = (uid, cb, err) => db.doc('userState/' + uid).onSnapshot((s) => cb(s.exists ? s.data() : {}), err);
  // Ignores changes this browser has only made locally and the server hasn't confirmed yet.
  A.subscribeProfile = (uid, cb, err) => db.doc('users/' + uid).onSnapshot((s) => {
    if (s.metadata.hasPendingWrites) return;
    cb(s.exists ? s.data() : null);
  }, err);
  A.subscribeUsers = (cb, err) => db.collection('users').onSnapshot((s) => cb(docs(s)), err);
  A.setState = (uid, patch) => db.doc('userState/' + uid).set(patch, { merge: true });
  A.saveNotice = (id, data) => db.collection('notices').doc(id).set(data);
  A.removeNotice = (id) => db.collection('notices').doc(id).delete();
  A.setBlocked = (uid, blocked) => db.doc('users/' + uid).update({ blocked });
  // ---- Reminders (see notifications.js). Everything is scoped to the signed-in person's own ID. ----
  A.subscribeNotifSettings = (uid, cb, err) => db.doc('notifSettings/' + uid).onSnapshot((s) => cb(s.exists ? s.data() : {}), err);
  A.subscribePhone = (uid, cb, err) => db.doc('phones/' + uid).onSnapshot((s) => cb(s.exists ? s.data() : null), err);
  A.subscribeNotifications = (uid, cb, err) => db.collection('notifications').where('uid', '==', uid).onSnapshot((s) => cb(docs(s)), err);
  A.saveNotifSettings = (uid, patch) => db.doc('notifSettings/' + uid).set(Object.assign({}, patch, { updatedAt: new Date().toISOString() }), { merge: true });
  A.setNotifsRead = (ids, read) => {
    const batch = db.batch();
    ids.forEach((id) => batch.update(db.doc('notifications/' + id), { read, readAt: read ? new Date().toISOString() : null }));
    return batch.commit();
  };
  A.deleteNotifs = (ids) => {
    const batch = db.batch();
    ids.forEach((id) => batch.delete(db.doc('notifications/' + id)));
    return batch.commit();
  };
  A.idToken = () => auth.currentUser.getIdToken();
  A.seedNotices = function (list) {
    const batch = db.batch();
    list.forEach((n) => batch.set(db.collection('notices').doc(n.id), n.data));
    return batch.commit();
  };

  // ===================================================================
  // Sign-in screens
  // ===================================================================
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const I = {
    pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    star: '<path d="M12 2.5l2.94 5.96 6.56.95-4.75 4.63 1.12 6.54L12 17.5l-5.87 3.08 1.12-6.54L2.5 9.41l6.56-.95z"/>',
    cal: '<path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5"/><path d="M16 2v4M8 2v4M3 10h5"/><path d="M17.5 17.5 16 16.3V14"/><circle cx="16" cy="16" r="6"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M9.9 4.24A9.1 9.1 0 0 1 12 4c6.5 0 10 8 10 8a13.2 13.2 0 0 1-1.67 2.68M6.61 6.61A13.5 13.5 0 0 0 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.39-1.61M2 2l20 20"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/>',
    alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
    check: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  };
  const icon = (name, size = 18) => `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${I[name]}</svg>`;
  const GOOGLE = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.2 5.4-4.7 7.1l7.6 5.9c4.4-4.1 6.9-10.1 6.9-17.5z"/><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';

  function friendly(e) {
    const code = (e && e.code) || '';
    if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(code)) return 'That email and password don’t match. Check them and try again.';
    if (code === 'auth/email-already-in-use') return 'An account with this email already exists. Try signing in instead.';
    if (code === 'auth/weak-password') return 'Choose a stronger password (at least 8 characters).';
    if (code === 'auth/invalid-email') return 'Enter a valid email address.';
    if (code === 'auth/too-many-requests') return 'Too many attempts. Wait a few minutes, or reset your password.';
    if (code === 'auth/network-request-failed') return 'No connection. Check your internet and try again.';
    if (code === 'auth/user-disabled') return 'This account has been disabled.';
    if (code === 'auth/popup-blocked') return 'Your browser blocked the Google window. Allow pop-ups for this site and try again.';
    if (code === 'auth/account-exists-with-different-credential') return 'This email is already registered another way. Sign in with your password instead.';
    if (code === 'auth/unauthorized-domain') return 'Google sign-in is blocked on this web address. The site owner must add ' + location.hostname + ' under Firebase → Authentication → Settings → Authorized domains.';
    if (code === 'auth/operation-not-allowed') return 'This sign-in method isn’t switched on yet. The site owner needs to enable it in Firebase.';
    return 'Something went wrong. Please try again.';
  }
  const isQuiet = (e) => e && /popup-closed-by-user|cancelled-popup-request/.test(e.code || '');
  A.friendlyError = friendly;

  const LOGO_CAL = '<svg class="logo-cal" viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="9" width="38" height="34" rx="7" fill="#fff8ea" stroke="#292b27" stroke-width="2.6"/><path d="M5 19h38" stroke="#292b27" stroke-width="2.6"/><path d="M15 4v9M33 4v9" stroke="#292b27" stroke-width="2.8" stroke-linecap="round"/><g fill="#e2a032"><rect x="12" y="24" width="6" height="5" rx="1.2"/><rect x="21" y="24" width="6" height="5" rx="1.2"/><rect x="30" y="24" width="6" height="5" rx="1.2"/><rect x="12" y="33" width="6" height="5" rx="1.2"/><rect x="21" y="33" width="6" height="5" rx="1.2"/></g></svg>';

  function brandPanel() {
    return `
      <aside class="auth-brand auth-brand-rich">
        <div class="auth-logo">${LOGO_CAL}<span>DeadlineDeck</span></div>
        <span class="land-eyebrow">All-in-One Student Workspace</span>
        <h1>Stay calm.<br>Never miss a <em>deadline</em>.</h1>
        <p>Your private desk for tasks, deadlines, Pomodoro focus, lo-fi soundscapes, subject notes, habits, and campus notices.</p>
        <div class="auth-preview-pills">
          <span>📋 Kanban &amp; Tasks</span>
          <span>⏱ Focus Timer</span>
          <span>🎧 Lo-Fi Mixer</span>
          <span>🗒️ Notes &amp; Folders</span>
          <span>🔥 Habit Streaks</span>
          <span>🎓 CGPA &amp; Timetable</span>
        </div>
        <div class="auth-mini-desk">
          <div class="amd-row"><span class="amd-dot"></span><strong>DBMS Lab Submission</strong><small>Due Today · 5:00 PM</small></div>
          <div class="amd-row"><span class="amd-dot is-teal"></span><strong>25m Deep Focus + Soft Rain</strong><small>Ready to start</small></div>
        </div>
      </aside>`;
  }

  // The password box with a show / hide button.
  function passwordField(id, label, autocomplete, hint) {
    return `
      <div class="field">
        <div class="label-row"><label for="${id}">${label}</label></div>
        <div class="pw-wrap">
          <input class="input" id="${id}" name="${id}" type="password" autocomplete="${autocomplete}" required ${hint ? `aria-describedby="${id}-hint"` : ''}>
          <button type="button" class="pw-toggle" data-auth="toggle-pw" data-target="${id}" aria-label="Show password" aria-pressed="false">${icon('eye', 18)}</button>
        </div>
        ${hint ? `<p class="field-hint" id="${id}-hint">${hint}</p>` : ''}
      </div>`;
  }

  /*
   * Sign-in / sign-up / reset-password card.
   * There is no administrator login here: admins sign in like everyone else and open the Admin Console from their profile menu.
   */

  // ---- Accounts kept in this browser (used until a Firebase project is connected) ----
  // The password is never stored: only a salted PBKDF2 hash. These accounts exist on this
  // device only, so they can't be used from another browser or phone.
  const LOCAL_KEY = 'deadlinedeck:accounts';
  const enc = new TextEncoder();
  const toHex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  const fromHex = (hex) => new Uint8Array((hex.match(/../g) || []).map((h) => parseInt(h, 16)));
  async function hashPassword(password, saltHex) {
    if (!(window.crypto && crypto.subtle)) throw new Error('This browser can’t keep accounts safely here. Open the site over https.');
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    return toHex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: fromHex(saltHex), iterations: 150000, hash: 'SHA-256' }, key, 256));
  }
  function readLocal() { try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function writeLocal(all) { try { localStorage.setItem(LOCAL_KEY, JSON.stringify(all)); return true; } catch (e) { return false; } }
  A.localAuth = async function (mode, name, email, password) {
    const id = email.trim().toLowerCase();
    const all = readLocal();
    if (mode === 'up') {
      if (all[id]) throw new Error('An account with this email already exists. Sign in instead.');
      const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
      all[id] = { name, email: id, salt, hash: await hashPassword(password, salt) };
      if (!writeLocal(all)) throw new Error('Your browser is blocking storage, so the account can’t be saved.');
      return { name, email: id };
    }
    const rec = all[id];
    if (!rec) throw new Error('No account found for this email on this device. Create an account first.');
    if ((await hashPassword(password, rec.salt)) !== rec.hash) throw new Error('Incorrect password.');
    return { name: rec.name, email: id };
  };

  A.mountLogin = function (root, opts = {}) {
    const demo = !!opts.demo; // demo mode: no real accounts yet, so nothing is checked
    let view = opts.initialView === 'up' || opts.initialView === 'reset' ? opts.initialView : 'in'; // 'in' | 'up' | 'reset'
    let busy = false;

    function copy() {
      if (view === 'up') return { title: 'Create your account', sub: demo ? 'Your account is saved in this browser. Use the same email and password to sign in.' : 'It takes a minute. You’ll get your own private notices.' };
      if (view === 'reset') return { title: 'Reset your password', sub: 'Enter your email and we’ll send you a link to choose a new one.' };
      return { title: 'Welcome back', sub: 'Sign in to see your notices.' };
    }

    function formHTML() {
      if (view === 'reset') {
        return `
          <div class="field">
            <div class="label-row"><label for="a-email">Email</label></div>
            <input class="input" id="a-email" name="email" type="email" autocomplete="email" inputmode="email" required>
          </div>
          <button class="btn primary block" type="submit" data-busy-label="Sending…">Send reset link</button>
          <button type="button" class="link-btn auth-back" data-auth="view" data-view="in">Back to sign in</button>`;
      }
      const up = view === 'up';
      return `
        ${up ? `
        <div class="field">
          <div class="label-row"><label for="a-name">Full name</label></div>
          <input class="input" id="a-name" name="name" type="text" autocomplete="name" maxlength="80" required>
        </div>` : ''}
        <div class="field">
          <div class="label-row"><label for="a-email">Email</label></div>
          <input class="input" id="a-email" name="email" type="email" autocomplete="${up ? 'email' : 'username'}" inputmode="email" required>
        </div>
        ${up && !demo ? `<div class="field">
          <div class="label-row"><label for="a-phone">WhatsApp number <span class="optional">(optional)</span></label></div>
          <input class="input" id="a-phone" name="phone" type="tel" autocomplete="tel" inputmode="tel" placeholder="98765 43210" maxlength="24">
          <p class="field-hint">For deadline reminders on WhatsApp. Just type your mobile number. We’ll ask you to confirm it with a code before sending anything.</p>
        </div>` : ''}
        ${passwordField('a-password', 'Password', up ? 'new-password' : 'current-password', up ? 'At least 8 characters.' : '')}
        ${up ? '<div class="pw-meter" id="pw-meter" aria-hidden="true"><span></span></div>' : ''}
        ${up || demo ? '' : '<div class="auth-row"><span class="spacer"></span><button type="button" class="link-btn" data-auth="view" data-view="reset">Forgot password?</button></div>'}
        <button class="btn primary block mag-btn ripple" type="submit" data-busy-label="${up ? 'Creating account…' : 'Signing in…'}">${up ? 'Create account' : 'Sign in'}</button>`;
    }

    function render() {
      const c = copy();
      root.innerHTML = `
        <div class="auth-shell">
          ${brandPanel()}
          <main class="auth-main">
            <div class="auth-card auth-animate">
              <div class="auth-card-top">
                ${opts.onBack ? '<button type="button" class="link-btn auth-overview-back" data-auth="overview">← Back</button>' : '<span></span>'}
                <div class="theme-pills sm" role="group" aria-label="Screen theme">
                  <button type="button" data-auth="theme" data-t="light" aria-pressed="${document.documentElement.dataset.theme === 'light'}" title="Light">☀️</button>
                  <button type="button" data-auth="theme" data-t="dark" aria-pressed="${document.documentElement.dataset.theme === 'dark'}" title="Dark">🌙</button>
                  <button type="button" data-auth="theme" data-t="black" aria-pressed="${document.documentElement.dataset.theme === 'black'}" title="Black">⚫</button>
                </div>
              </div>
              <div class="auth-tabs" role="tablist" aria-label="Account">
                <button type="button" role="tab" data-auth="view" data-view="in" aria-selected="${view !== 'up'}">Sign in</button>
                <button type="button" role="tab" data-auth="view" data-view="up" aria-selected="${view === 'up'}">Create account</button>
              </div>
              <h2 id="auth-title" class="auth-title">${c.title}</h2>
              <p class="auth-sub">${c.sub}</p>
              <div class="auth-alert" id="auth-alert" role="alert" hidden></div>
              <form id="auth-form" novalidate aria-labelledby="auth-title">${formHTML()}</form>
              ${view === 'reset' ? '' : `
              ${demo ? '' : '<div class="auth-or"><span>or</span></div>'}
              ${demo ? '' : `<button type="button" class="btn secondary block auth-google" data-auth="google">${GOOGLE}<span>Continue with Google</span></button>`}
`}
            </div>
          </main>
        </div>`;
      const first = root.querySelector('#a-name') || root.querySelector('#a-email');
      if (first && !opts.noFocus) first.focus({ preventScroll: true });
    }

    function alertBox(msg, kind) {
      const box = root.querySelector('#auth-alert');
      if (!box) return;
      box.className = 'auth-alert' + (kind === 'ok' ? ' ok' : '');
      box.hidden = !msg;
      box.textContent = msg || '';
    }

    function setBusy(on) {
      busy = on;
      root.querySelectorAll('button, input').forEach((el) => { el.disabled = on; });
      const submit = root.querySelector('#auth-form button[type="submit"]');
      if (submit) {
        if (on) { submit.dataset.label = submit.textContent; submit.textContent = submit.dataset.busyLabel || 'Please wait…'; }
        else if (submit.dataset.label) submit.textContent = submit.dataset.label;
      }
    }

    function toE164(raw) {
      // People type just their mobile number. We add the default country (+91) behind the scenes
      // because WhatsApp needs it; a number that already starts with + or a country code is kept.
      let s = String(raw || '').replace(/[\s().-]/g, '');
      if (!s) return '';
      if (s[0] === '+') return /^\+[1-9]\d{7,14}$/.test(s) ? s : null;
      if (!/^\d+$/.test(s)) return null;
      s = s.replace(/^0+/, '');
      if (s.length === 10) return '+91' + s;
      if (s.length >= 11 && s.length <= 15 && s[0] !== '0') return '+' + s;
      return null;
    }
    // '' when left empty, the cleaned number (country code added for you) when valid, null when it can't be right.
    function phoneValue(f) {
      return toE164(f.elements.phone ? f.elements.phone.value : '');
    }

    async function submit(e) {
      e.preventDefault();
      if (busy) return;
      const f = e.target;
      const val = (n) => (f.elements[n] ? f.elements[n].value.trim() : '');
      const email = val('email');
      const password = f.elements['a-password'] ? f.elements['a-password'].value : '';
      alertBox('');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { alertBox('Enter a valid email address.'); f.elements.email.focus(); return; }
      if (view === 'up') {
        if (val('name').length < 2) { alertBox('Enter your full name.'); f.elements.name.focus(); return; }
        if (password.length < 8) { alertBox('Your password needs at least 8 characters.'); f.elements['a-password'].focus(); return; }
        if (!demo && phoneValue(f) === null) { alertBox('Enter your 10-digit mobile number, or leave it empty.'); f.elements.phone.focus(); return; }
      } else if (view === 'in' && !password) { alertBox('Enter your password.'); f.elements['a-password'].focus(); return; }

      if (demo) {
        if (view === 'reset') { view = 'in'; render(); return; }
        setBusy(true);
        try {
          opts.onDemo(await A.localAuth(view, val('name'), email, password));
        } catch (err) {
          setBusy(false);
          alertBox(err.message || 'Something went wrong. Try again.');
          const pw = root.querySelector('#a-password');
          if (pw) { pw.value = ''; pw.focus(); }
        }
        return;
      }

      setBusy(true);
      try {
        if (view === 'reset') {
          try { await A.reset(email); } catch (err) { if (!/user-not-found/.test(err.code || '')) throw err; }
          setBusy(false);
          alertBox(`If an account exists for ${email}, a reset link is on its way. Check your inbox.`, 'ok');
          return;
        }
        if (view === 'up') await A.signUp(val('name'), email, password, phoneValue(f));
        else await A.signIn(email, password);
        // The page reacts to the signed-in user; nothing more to do here.
      } catch (err) {
        setBusy(false);
        alertBox(friendly(err));
        const pw = root.querySelector('#a-password');
        if (pw && view === 'in') { pw.value = ''; pw.focus(); }
      }
    }

    root.onclick = async function (e) {
      const t = e.target.closest('[data-auth]');
      if (!t || busy) return;
      const act = t.dataset.auth;
      if (act === 'overview' && opts.onBack) { opts.onBack(); }
      else if (act === 'theme' && opts.onTheme) { opts.onTheme(t.dataset.t); render(); }
      else if (act === 'view') { view = t.dataset.view; render(); }
      else if (act === 'toggle-pw') {
        const input = root.querySelector('#' + t.dataset.target);
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        t.setAttribute('aria-pressed', String(show));
        t.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        t.innerHTML = icon(show ? 'eyeOff' : 'eye', 18);
      } else if (act === 'guest') {
        opts.onDemo({ name: 'Guest', email: '' });
      } else if (act === 'google') {
        if (demo) { return; }
        alertBox('');
        setBusy(true);
        try { await A.google(); } catch (err) { setBusy(false); if (!isQuiet(err)) alertBox(friendly(err)); }
      }
    };
    root.oninput = (e) => {
      if (e.target && e.target.id === 'a-password') {
        const meter = root.querySelector('#pw-meter span');
        if (!meter) return;
        const v = e.target.value || '';
        let score = 0;
        if (v.length >= 8) score += 1;
        if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score += 1;
        if (/\d/.test(v)) score += 1;
        if (/[^A-Za-z0-9]/.test(v)) score += 1;
        meter.style.width = (v.length ? Math.max(15, score * 25) : 0) + '%';
        meter.dataset.strength = String(score);
      }
    };
    root.onsubmit = submit;
    render();
  };

  // Email verification screen: blocks unverified email/password accounts until they confirm their email.
  A.mountVerifyEmail = function (root, user, opts = {}) {
    let cooldown = 0;
    let cdTimer = null;
    let pollTimer = null;
    const stopTimers = () => { clearInterval(cdTimer); clearInterval(pollTimer); };

    function render(msg = '', msgKind = '') {
      root.innerHTML = `
        <div class="auth-shell">
          ${brandPanel()}
          <main class="auth-main">
            <div class="auth-card auth-animate">
              <div class="auth-card-top">
                <button type="button" class="link-btn auth-overview-back" data-ve="signout">← Use different email</button>
                <div class="theme-pills sm" role="group" aria-label="Screen theme">
                  <button type="button" data-ve="theme" data-t="light" aria-pressed="${document.documentElement.dataset.theme === 'light'}" title="Light">☀️</button>
                  <button type="button" data-ve="theme" data-t="dark" aria-pressed="${document.documentElement.dataset.theme === 'dark'}" title="Dark">🌙</button>
                  <button type="button" data-ve="theme" data-t="black" aria-pressed="${document.documentElement.dataset.theme === 'black'}" title="Black">⚫</button>
                </div>
              </div>
              <div class="auth-lock info" style="margin-bottom:12px">${icon('check', 26)}</div>
              <h2 class="auth-title">Verify your email</h2>
              <p class="auth-sub">We sent a verification email to <strong>${esc(user.email || '')}</strong>. Open your inbox (or spam folder) and click the link to confirm your email is real.</p>
              <div class="auth-alert${msgKind === 'ok' ? ' ok' : ''}" id="ve-alert" role="alert"${msg ? '' : ' hidden'}>${esc(msg)}</div>
              <div style="display:flex;flex-direction:column;gap:10px;margin-top:16px">
                <button type="button" class="btn primary block mag-btn ripple" data-ve="check">I’ve verified my email → Continue</button>
                <button type="button" class="btn secondary block" data-ve="resend"${cooldown > 0 ? ' disabled' : ''}>${cooldown > 0 ? `Resend email in ${cooldown}s` : 'Resend verification email'}</button>
              </div>
            </div>
          </main>
        </div>`;
    }

    root.onclick = async (e) => {
      const b = e.target.closest('[data-ve]');
      if (!b) return;
      const act = b.dataset.ve;
      if (act === 'theme' && opts.onTheme) { opts.onTheme(b.dataset.t); render(); return; }
      if (act === 'signout') { stopTimers(); if (opts.onSignOut) opts.onSignOut(); return; }
      if (act === 'check') {
        b.disabled = true; b.textContent = 'Checking…';
        try {
          const ok = await A.checkVerified();
          if (ok) { stopTimers(); if (opts.onVerified) opts.onVerified(); }
          else render('Not verified yet — click the verification link in your email first, then try again.');
        } catch (err) { render(friendly(err)); }
      } else if (act === 'resend' && cooldown === 0) {
        try {
          await A.resendVerification();
          cooldown = 30;
          render('Verification email sent! Check your inbox and spam folder.', 'ok');
          clearInterval(cdTimer);
          cdTimer = setInterval(() => {
            cooldown = Math.max(0, cooldown - 1);
            const rb = root.querySelector('[data-ve="resend"]');
            if (rb) { rb.disabled = cooldown > 0; rb.textContent = cooldown > 0 ? `Resend email in ${cooldown}s` : 'Resend verification email'; }
            if (cooldown === 0) clearInterval(cdTimer);
          }, 1000);
        } catch (err) { render(friendly(err)); }
      }
    };
    root.onsubmit = null;
    render();
    // Auto-check every 5s so clicking the link on another tab/phone unlocks automatically.
    pollTimer = setInterval(async () => {
      try {
        if (!root.isConnected || root.hidden) { stopTimers(); return; }
        if (await A.checkVerified()) { stopTimers(); if (opts.onVerified) opts.onVerified(); }
      } catch (e) {}
    }, 5000);
  };

  // A plain message card (loading, blocked, not allowed, offline).
  A.mountMessage = function (root, { tone = 'info', title, text, extra = '', button = null }) {
    root.innerHTML = `
      <div class="auth-shell is-admin">
        <main class="auth-main">
          <div class="auth-card auth-message ${tone}">
            <div class="auth-lock ${tone}">${icon(tone === 'ok' ? 'check' : tone === 'loading' ? 'pin' : 'alert', 26)}</div>
            <h2 class="auth-title">${esc(title)}</h2>
            <p class="auth-sub">${esc(text || '')}</p>
            ${extra}
            ${button ? `<button type="button" class="btn secondary block" data-msg="${esc(button.action)}">${esc(button.label)}</button>` : ''}
          </div>
        </main>
      </div>`;
    root.onclick = (e) => {
      const b = e.target.closest('[data-msg]');
      if (b && button && b.dataset.msg === button.action) button.onClick();
    };
    root.onsubmit = null;
  };

})();

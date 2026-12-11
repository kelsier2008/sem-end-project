/*
 * DeadlineDeck reminders, browser side: the data and network layer. app.js draws the screens.
 *
 *   - Reads this person's own settings, verified phone and notification history from Firestore
 *     (the security rules only allow your own).
 *   - Talks to the server (/api/notify/*) for the things only a server may do: verifying a
 *     WhatsApp number, registering this browser for push, and nothing else. No secret or API key
 *     is ever in this file. Reminders themselves are scheduled and sent by the server.
 */
(function () {
  'use strict';

  const N = {
    uid: null,
    items: [],            // stored notifications, newest first
    settings: {},         // raw notifSettings document
    phone: null,          // { phone, verifiedAt } once verified on the server
    server: null,         // null = unknown yet, false = no server, object = what it supports
    busy: {},             // which buttons are waiting on the network
    onChange: () => {},
    unsubs: [],
    gen: 0,
  };
  window.DDNotify = N;

  const A = () => window.CBAccount;
  const DEFAULT_LEADS = [1440, 60];
  N.LEAD_CHOICES = [[4320, '3 days before'], [1440, '24 hours before'], [180, '3 hours before'], [60, '1 hour before'], [30, '30 minutes before'], [15, '15 minutes before']];
  const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } };
  N.deviceZone = deviceZone;

  // The settings with every default filled in.
  N.view = function () {
    const s = N.settings || {};
    const leads = Array.isArray(s.leadMinutes) && s.leadMinutes.length ? s.leadMinutes : DEFAULT_LEADS;
    return {
      whatsapp: s.whatsapp === true && !!s.whatsappConsentAt,
      push: s.push === true,
      urgent: s.urgent !== false,
      leadMinutes: leads,
      timezone: s.timezone || deviceZone(),
      disabledReason: s.whatsappDisabledReason || '',
      phoneDraft: s.phoneDraft || '',
    };
  };

  N.unreadCount = () => N.items.filter((x) => !x.read).length;

  N.start = function (uid, onChange, onError) {
    N.stop();
    const gen = ++N.gen;
    N.uid = uid;
    N.onChange = onChange || (() => {});
    const ok = (fn) => (v) => { if (gen === N.gen) { fn(v); N.onChange(); } };
    let zoneSynced = false;
    N.unsubs.push(A().subscribeNotifications(uid, ok((list) => {
      N.itemsLoaded = true;
      N.items = list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 100);
    }), onError));
    N.unsubs.push(A().subscribeNotifSettings(uid, ok((s) => {
      N.settings = s || {};
      // Keep the time zone current (people travel); reminders are worded in this zone.
      if (!zoneSynced && s && s.timezone !== deviceZone() && Object.keys(s).length) { zoneSynced = true; N.save({ timezone: deviceZone() }).catch(() => {}); }
    }), onError));
    N.unsubs.push(A().subscribePhone(uid, ok((p) => { N.phone = p; }), onError));
    N.loadServer().then(() => { if (gen === N.gen) { N.onChange(); N.resubscribePush().catch(() => {}); } });
  };

  N.stop = function () {
    N.gen += 1;
    N.unsubs.forEach((u) => { try { u(); } catch (e) { /* already closed */ } });
    Object.assign(N, { uid: null, itemsLoaded: false, items: [], settings: {}, phone: null, server: null, busy: {}, unsubs: [] });
  };

  // What the server can do. Without a server (for example the plain static site) the app
  // falls back to the alerts it works out in the browser.
  N.loadServer = async function () {
    try {
      const r = await fetch('/api/notify/config', { cache: 'no-store' });
      const j = r.ok ? await r.json() : null;
      N.server = j && j.server ? j : false;
    } catch (e) { N.server = false; }
    return N.server;
  };

  async function api(path, body) {
    const token = await A().idToken();
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong.'), { status: r.status });
    return j;
  }

  // ---- Settings ----
  N.save = (patch) => A().saveNotifSettings(N.uid, patch);
  N.setLeads = (minutes) => N.save({ leadMinutes: minutes.slice().sort((a, b) => b - a).slice(0, 4) });

  // ---- Stored notifications ----
  N.markRead = (ids, read = true) => (ids.length ? A().setNotifsRead(ids, read) : Promise.resolve());
  N.remove = (ids) => (ids.length ? A().deleteNotifs(ids) : Promise.resolve());

  // ---- Browser push ----
  N.pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  N.permission = () => ('Notification' in window ? Notification.permission : 'unsupported');

  const keyBytes = (b64) => {
    const pad = '='.repeat((4 - (b64.length % 4)) % 4);
    const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  };

  async function subscribeThisBrowser() {
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription())
      || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(N.server.vapidPublicKey) }));
    await api('/api/notify/push', { action: 'subscribe', subscription: sub.toJSON() });
    return sub;
  }

  // Called from a click, so the permission prompt appears because the person asked for it.
  N.enablePush = async function () {
    if (!N.pushSupported()) throw new Error('This browser doesn’t support notifications.');
    if (!N.server || !N.server.push) throw new Error('Browser notifications aren’t set up on the server yet.');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw Object.assign(new Error('Notifications are blocked for this site. Allow them in your browser’s site settings.'), { denied: true });
    await subscribeThisBrowser();
    await N.save({ push: true });
  };

  N.disablePush = async function () {
    await N.detachDevice();
    await N.save({ push: false });
  };

  // Removes this browser from the signed-in account (used on sign-out, so the next person to use
  // this browser never gets your reminders, and when turning push off).
  N.detachDevice = async function () {
    if (!N.pushSupported()) return;
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      const sub = reg && (await reg.pushManager.getSubscription());
      if (!sub) return;
      await api('/api/notify/push', { action: 'unsubscribe', endpoint: sub.endpoint }).catch(() => {});
      await sub.unsubscribe();
    } catch (e) { /* nothing to detach */ }
  };

  // After sign-in on a browser that already allowed notifications: register it again.
  N.resubscribePush = async function () {
    if (!N.pushSupported() || !N.server || !N.server.push) return;
    if (!N.view().push || Notification.permission !== 'granted') return;
    await subscribeThisBrowser();
  };

  N.testPush = () => api('/api/notify/push', { action: 'test' });

  // ---- WhatsApp ----
  // Google Calendar link (see api/google/link.js).
  N.gcal = (action) => api('/api/google/link', { action });
  N.phoneStart = (phone) => api('/api/notify/phone', { action: 'start', phone });
  N.phoneVerify = (code) => api('/api/notify/phone', { action: 'verify', code });
  N.phoneRemove = () => api('/api/notify/phone', { action: 'remove' });
  // Switching on records when and what they agreed to; switching off withdraws it.
  N.setWhatsapp = (on) => N.save(on
    ? { whatsapp: true, whatsappConsentAt: new Date().toISOString(), whatsappDisabledReason: null }
    : { whatsapp: false, whatsappConsentAt: null });
})();

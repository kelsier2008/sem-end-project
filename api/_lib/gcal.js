'use strict';
// Google Calendar -> notices. The server keeps a read-only link to a person's primary calendar
// and copies upcoming events into that person's own notices, so the normal reminder job covers them.
//
//   * Read-only: only the calendar.readonly scope is requested. Nothing is ever written to Google.
//   * The long-lived refresh token is encrypted and stored in googleLinks/{uid}, which the security
//     rules close to every browser. Only this server (Firebase Admin SDK) can read it.
//   * Imported notices have a fixed ID per (person, event), so syncing again updates them in place
//     and can never create duplicates.
const crypto = require('crypto');

const SCOPES = 'openid email https://www.googleapis.com/auth/calendar.readonly';
const WINDOW_DAYS = 90;        // how far ahead events are imported
const LOOKBACK_MS = 24 * 3600 * 1000; // events that ended up to a day ago stay visible
const MAX_EVENTS = 100;
const MAX_USERS_PER_RUN = 15;
const STALE_MS = 4 * 60 * 1000; // a person is re-synced about every 5 minutes

const cfg = () => ({
  id: process.env.GOOGLE_CLIENT_ID,
  secret: process.env.GOOGLE_CLIENT_SECRET,
  redirect: process.env.GOOGLE_REDIRECT_URI || 'https://deadlinedeck.vercel.app/api/google/callback',
});
const configured = () => !!(cfg().id && cfg().secret);

// ---- Signed "state" so the callback knows which signed-in person started the connection ----
const b64 = (buf) => Buffer.from(buf).toString('base64url');
const mac = (data) => crypto.createHmac('sha256', cfg().secret || 'x').update(data).digest('base64url');
function makeState(uid, now = Date.now()) {
  const body = b64(JSON.stringify({ uid, exp: now + 10 * 60 * 1000, n: crypto.randomBytes(6).toString('hex') }));
  return `${body}.${mac(body)}`;
}
function readState(state, now = Date.now()) {
  const [body, sig] = String(state || '').split('.');
  if (!body || !sig) return null;
  const a = Buffer.from(sig); const b = Buffer.from(mac(body));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const s = JSON.parse(Buffer.from(body, 'base64url').toString()); return s.exp > now && typeof s.uid === 'string' ? s.uid : null; } catch (e) { return null; }
}

// ---- Token encryption (AES-256-GCM, key derived from the client secret) ----
const key = () => crypto.createHash('sha256').update('deadlinedeck-gcal|' + (cfg().secret || '')).digest();
function seal(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), ct].map(b64).join('.');
}
function open(sealed) {
  const [iv, tag, ct] = String(sealed).split('.').map((p) => Buffer.from(p, 'base64url'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
}

// ---- Google OAuth ----
function authUrl(uid) {
  const q = new URLSearchParams({
    client_id: cfg().id, redirect_uri: cfg().redirect, response_type: 'code', scope: SCOPES,
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state: makeState(uid),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function tokenCall(params, fetchFn) {
  const r = await fetchFn('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: cfg().id, client_secret: cfg().secret, ...params }).toString(),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error_description || j.error || `Google error ${r.status}`), { code: j.error, status: r.status });
  return j;
}
const exchangeCode = (code, fetchFn = fetch) => tokenCall({ code, grant_type: 'authorization_code', redirect_uri: cfg().redirect }, fetchFn);
const refreshAccess = (refreshToken, fetchFn = fetch) => tokenCall({ refresh_token: refreshToken, grant_type: 'refresh_token' }, fetchFn);

// The id_token comes straight from Google's token endpoint over TLS; we only read the email from it.
function emailFromIdToken(idToken) {
  try { return JSON.parse(Buffer.from(String(idToken).split('.')[1], 'base64url').toString()).email || ''; } catch (e) { return ''; }
}

// ---- Events -> notices ----
function tzOffsetMs(ts, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ts / 1000) * 1000;
}
// 09:00 on an all-day event's date, in the person's own time zone.
function allDayIso(dateStr, tz = 'UTC') {
  const [y, m, d] = dateStr.split('-').map(Number);
  let guess = Date.UTC(y, m - 1, d, 9, 0, 0);
  try { guess -= tzOffsetMs(guess, tz); } catch (e) { /* unknown zone: use UTC */ }
  return new Date(guess).toISOString();
}

const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const noteId = (uid, eventId) => 'gcal_' + crypto.createHash('sha256').update(`${uid}|${eventId}`).digest('hex').slice(0, 32);

function eventToNotice(ev, uid, tz, nowIso) {
  if (!ev || ev.status === 'cancelled' || !ev.start) return null;
  const me = (ev.attendees || []).find((a) => a.self);
  if (me && me.responseStatus === 'declined') return null;
  const deadline = ev.start.dateTime ? new Date(ev.start.dateTime).toISOString() : ev.start.date ? allDayIso(ev.start.date, tz) : null;
  if (!deadline) return null;
  const title = clip(ev.summary || 'Calendar event', 120).padEnd(3, '.');
  const url = typeof ev.htmlLink === 'string' && /^https:\/\//.test(ev.htmlLink) ? ev.htmlLink.slice(0, 500) : null;
  return {
    id: noteId(uid, ev.id),
    data: {
      title, summary: clip(ev.location, 200), body: String(ev.description || '').replace(/<[^>]*>/g, ' ').trim().slice(0, 5000),
      category: 'Events', priority: 'normal', department: 'Google Calendar', author: 'Google Calendar',
      publishedAt: nowIso, createdAt: nowIso, updatedAt: nowIso, deadline,
      link: url ? { url, label: 'Open in Google Calendar' } : null,
      remindMinutes: null, authorUid: uid,
      gcal: true, gcalEvent: ev.id, gcalEtag: ev.etag || ev.updated || '',
    },
  };
}

async function listEvents(accessToken, nowMs, fetchFn) {
  const q = new URLSearchParams({
    singleEvents: 'true', orderBy: 'startTime', maxResults: String(MAX_EVENTS), showDeleted: 'false',
    timeMin: new Date(nowMs - LOOKBACK_MS).toISOString(), timeMax: new Date(nowMs + WINDOW_DAYS * 86400000).toISOString(),
  });
  const r = await fetchFn(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${q}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((j.error && j.error.message) || `Calendar error ${r.status}`), { status: r.status, fromCalendar: true });
  return j.items || [];
}

// Brings one person's imported notices in line with their calendar.
async function syncUser({ db, uid, now = new Date(), fetchFn = fetch }) {
  const linkRef = db.doc(`googleLinks/${uid}`);
  const snap = await linkRef.get();
  if (!snap.exists || snap.data().status === 'reconnect') return { skipped: true };
  const link = snap.data();
  const nowMs = now.getTime(); const nowIso = now.toISOString();
  let items;
  try {
    const tok = await refreshAccess(open(link.refresh), fetchFn);
    items = await listEvents(tok.access_token, nowMs, fetchFn);
  } catch (e) {
    // Only a revoked or expired grant means the person must connect again. A wrong client secret or an
    // outage is our problem, not theirs, so it is recorded but never switches their link off.
    if (e.code === 'invalid_grant' || (e.fromCalendar && e.status === 401)) await linkRef.set({ status: 'reconnect', error: 'Google access was removed. Connect again.' }, { merge: true });
    else await linkRef.set({ error: clip(e.message, 200) }, { merge: true });
    return { error: e.message };
  }
  const settings = await db.doc(`notifSettings/${uid}`).get();
  const tz = (settings.exists && settings.data().timezone) || 'UTC';

  const wanted = new Map();
  for (const ev of items) { const n = eventToNotice(ev, uid, tz, nowIso); if (n) wanted.set(n.id, n.data); }

  const existing = await db.collection('notices').where('authorUid', '==', uid).where('gcal', '==', true).get();
  const have = new Map(existing.docs.map((d) => [d.id, d.data()]));
  const stats = { created: 0, updated: 0, removed: 0 };
  const batch = db.batch();
  for (const [id, data] of wanted) {
    const old = have.get(id);
    if (!old) { batch.set(db.doc(`notices/${id}`), data); stats.created += 1; }
    else if (old.gcalEtag !== data.gcalEtag || old.deadline !== data.deadline || old.title !== data.title) {
      batch.set(db.doc(`notices/${id}`), { ...data, publishedAt: old.publishedAt || nowIso, createdAt: old.createdAt || nowIso }); stats.updated += 1;
    }
  }
  // An event that was cancelled or deleted disappears; old past ones are left alone as history.
  for (const [id, old] of have) {
    if (!wanted.has(id) && old.deadline && new Date(old.deadline).getTime() > nowMs - LOOKBACK_MS) { batch.delete(db.doc(`notices/${id}`)); stats.removed += 1; }
  }
  await batch.commit();
  await linkRef.set({ lastSyncAt: nowMs, error: null, status: 'ok', count: wanted.size }, { merge: true });
  return stats;
}

// Called by the 5-minute reminder job, before reminders are worked out.
async function syncAll({ db, now = new Date(), fetchFn = fetch }) {
  if (!configured()) return { skipped: 'not-configured' };
  const links = await db.collection('googleLinks').limit(200).get();
  const nowMs = now.getTime();
  const due = links.docs.filter((d) => d.data().status === 'ok' && nowMs - (d.data().lastSyncAt || 0) >= STALE_MS)
    .sort((a, b) => (a.data().lastSyncAt || 0) - (b.data().lastSyncAt || 0)).slice(0, MAX_USERS_PER_RUN);
  const out = { users: due.length, created: 0, updated: 0, removed: 0, errors: 0 };
  for (let i = 0; i < due.length; i += 5) {
    const results = await Promise.all(due.slice(i, i + 5).map((d) => syncUser({ db, uid: d.id, now, fetchFn }).catch(() => ({ error: true }))));
    for (const r of results) { if (r.error) out.errors += 1; else { out.created += r.created || 0; out.updated += r.updated || 0; out.removed += r.removed || 0; } }
  }
  return out;
}

async function saveLink({ db, uid, tokens, now = Date.now() }) {
  const ref = db.doc(`googleLinks/${uid}`);
  const prev = await ref.get();
  const refresh = tokens.refresh_token || (prev.exists && prev.data().refresh && open(prev.data().refresh));
  if (!refresh) throw Object.assign(new Error('Google did not return long-term access. Try connecting again.'), { status: 400, expose: true });
  await ref.set({ refresh: seal(refresh), email: emailFromIdToken(tokens.id_token), status: 'ok', connectedAt: now, lastSyncAt: 0, error: null });
}

async function disconnect({ db, uid, fetchFn = fetch }) {
  const ref = db.doc(`googleLinks/${uid}`);
  const snap = await ref.get();
  if (snap.exists && snap.data().refresh) {
    try { await fetchFn('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: open(snap.data().refresh) }).toString() }); } catch (e) { /* best effort */ }
  }
  const imported = await db.collection('notices').where('authorUid', '==', uid).where('gcal', '==', true).get();
  const batch = db.batch();
  imported.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(ref);
  await batch.commit();
  return { removed: imported.size };
}

module.exports = { configured, authUrl, makeState, readState, exchangeCode, saveLink, syncUser, syncAll, disconnect, eventToNotice, allDayIso, seal, open, noteId };

'use strict';
/*
 * The reminder job. It runs on the server every few minutes (see SETUP-NOTIFICATIONS.md),
 * never in the browser, and it is safe to run twice at the same time:
 *
 *   - Every notification has an ID worked out from (person, notice, kind, deadline, lead).
 *     It is saved with Firestore's create(), which fails if the document already exists, so a
 *     second or overlapping run can never produce a duplicate.
 *   - Delivery (push / WhatsApp) happens only for the run that created the notification.
 *     Retries are claimed with a short lock inside a transaction.
 *
 * Everything is scoped by uid: a notice is only ever turned into a notification for its own
 * author (notice.authorUid), and WhatsApp / push go only to that person's own phone / devices.
 *
 * The job takes its database and senders as arguments so it can be tested without any
 * network access (see tests/reminders.test.js).
 */
const crypto = require('crypto');

const DEFAULTS = { whatsapp: false, push: false, urgent: true, leadMinutes: [1440, 60], timezone: 'UTC' };
const MIN_LEAD = 5;
const MAX_LEAD = 10080; // one week
const MAX_ATTEMPTS = 3;
const CLAIM_MS = 2 * 60 * 1000;
const URGENT_WINDOW_MS = 24 * 60 * 60 * 1000;
const SWEEP_LIMIT = 200;

const validTimezone = (tz) => {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch (e) { return false; }
};

// Turns whatever a person saved into safe, complete settings.
function normalizeSettings(s) {
  s = s || {};
  let lead = Array.isArray(s.leadMinutes) ? s.leadMinutes : DEFAULTS.leadMinutes;
  lead = [...new Set(lead.map(Number).filter((n) => Number.isInteger(n) && n >= MIN_LEAD && n <= MAX_LEAD))]
    .sort((a, b) => b - a).slice(0, 4);
  if (!lead.length) lead = DEFAULTS.leadMinutes.slice();
  return {
    whatsapp: s.whatsapp === true,
    consent: typeof s.whatsappConsentAt === 'string' && s.whatsappConsentAt.length > 0,
    push: s.push === true,
    urgent: s.urgent !== false,
    leadMinutes: lead,
    timezone: validTimezone(s.timezone) ? s.timezone : DEFAULTS.timezone,
  };
}

const notificationId = (uid, noticeId, kind, deadline, lead) =>
  crypto.createHash('sha1').update([uid, noticeId, kind, deadline || '', lead || ''].join('|')).digest('hex');

const formatWhen = (iso, tz) => new Intl.DateTimeFormat('en-GB', {
  timeZone: validTimezone(tz) ? tz : 'UTC', weekday: 'short', day: 'numeric', month: 'short',
  hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short',
}).format(new Date(iso));

function humanize(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'}`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'}`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'}`;
}

const clean = (t, max) => String(t || '').replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, max);

const isAlreadyExists = (e) => e && (e.code === 6 || e.code === 'already-exists' || /ALREADY_EXISTS/.test(String(e.message)));

function buildMessage(kind, notice, tz, nowMs) {
  const title = clean(notice.title, 120);
  if (kind === 'urgent-new') {
    const when = notice.deadline ? ` Due ${formatWhen(notice.deadline, tz)}.` : '';
    return { headline: 'New urgent notice', text: `“${title}” was added as urgent.${when}` };
  }
  const left = new Date(notice.deadline).getTime() - nowMs;
  return {
    headline: 'Deadline coming soon',
    text: `“${title}” is due in ${humanize(left)} (${formatWhen(notice.deadline, tz)}).`,
  };
}

// ---------------------------------------------------------------------------------------
async function loadUser(db, cache, uid) {
  if (cache.has(uid)) return cache.get(uid);
  const [settings, state, user, phone] = await Promise.all([
    db.doc(`notifSettings/${uid}`).get(), db.doc(`userState/${uid}`).get(),
    db.doc(`users/${uid}`).get(), db.doc(`phones/${uid}`).get(),
  ]);
  const u = {
    settings: normalizeSettings(settings.exists ? settings.data() : {}),
    done: (state.exists && state.data().done) || {},
    blocked: !!(user.exists && user.data().blocked === true),
    phone: phone.exists && phone.data().verifiedAt ? phone.data().phone : null,
  };
  cache.set(uid, u);
  return u;
}

// Which channels will be tried for this person right now.
function channelsFor(u) {
  const out = {};
  if (u.settings.push) out.push = { status: 'pending', attempts: 0 };
  if (u.settings.whatsapp && u.settings.consent && u.phone) out.whatsapp = { status: 'pending', attempts: 0 };
  return out;
}

// ---------------------------------------------------------------------------------------
// Delivery of one notification to its pending channels. `doc` is the stored data.
async function deliver({ db, id, data, sender, nowMs, log }) {
  const ref = db.collection('notifications').doc(id);
  const uid = data.uid;
  const delivery = Object.assign({}, data.delivery);
  const tz = data.timezone || 'UTC';
  const due = (c) => c && (c.status === 'pending' || c.status === 'retry') && (!c.nextAttemptAt || c.nextAttemptAt <= nowMs);

  // Reminders stop being useful after the deadline; "urgent" alerts after a day.
  const stale = data.kind === 'urgent-new'
    ? nowMs - new Date(data.createdAt).getTime() > URGENT_WINDOW_MS
    : data.deadline && new Date(data.deadline).getTime() <= nowMs;

  if (due(delivery.push)) {
    if (stale) delivery.push = { status: 'expired', attempts: delivery.push.attempts };
    else {
      const attempts = delivery.push.attempts + 1;
      const devices = await db.collection(`pushSubs/${uid}/devices`).get();
      let sent = 0; let transient = 0;
      for (const d of devices.docs) {
        try {
          await sender.push(d.data().subscription, { title: data.headline, body: data.text, tag: id, url: '/#notifications', id });
          sent += 1;
        } catch (e) {
          if (e && (e.statusCode === 404 || e.statusCode === 410)) { await d.ref.delete(); await db.doc(`pushEndpoints/${d.id}`).delete().catch(() => {}); } // expired subscription
          else { transient += 1; log('push error', e && e.statusCode); }
        }
      }
      if (sent) delivery.push = { status: 'sent', attempts, at: new Date(nowMs).toISOString(), devices: sent };
      else if (!devices.size || !transient) delivery.push = { status: 'no-device', attempts };
      else if (attempts >= MAX_ATTEMPTS) delivery.push = { status: 'failed', attempts };
      else delivery.push = { status: 'retry', attempts, nextAttemptAt: nowMs + attempts * 5 * 60000 };
    }
  }

  if (due(delivery.whatsapp)) {
    if (stale) delivery.whatsapp = { status: 'expired', attempts: delivery.whatsapp.attempts };
    else {
      const attempts = delivery.whatsapp.attempts + 1;
      try {
        const u = await loadUser(db, new Map(), uid);
        if (!(u.settings.whatsapp && u.settings.consent && u.phone)) {
          delivery.whatsapp = { status: 'cancelled', attempts: attempts - 1 }; // opted out in the meantime
        } else {
          const r = await sender.whatsapp({
            to: u.phone, title: clean(data.title, 60),
            when: formatWhen(data.deadline || new Date(nowMs).toISOString(), u.settings.timezone),
          });
          delivery.whatsapp = { status: 'sent', attempts, at: new Date(nowMs).toISOString(), messageId: (r && r.messageId) || null };
        }
      } catch (e) {
        const msg = clean(e && e.message, 200);
        if (e && e.permanent) {
          delivery.whatsapp = { status: 'failed', attempts, error: msg, code: e.code || null };
          // A number that isn't on WhatsApp will never work: switch the feature off and say why.
          if (e.code === 131026) {
            await db.doc(`notifSettings/${uid}`).set({ whatsapp: false, whatsappDisabledReason: 'This number is not reachable on WhatsApp.' }, { merge: true });
          }
        } else if (attempts >= MAX_ATTEMPTS) delivery.whatsapp = { status: 'failed', attempts, error: msg, code: (e && e.code) || null };
        else delivery.whatsapp = { status: 'retry', attempts, error: msg, nextAttemptAt: nowMs + attempts * 5 * 60000 };
      }
    }
  }

  const open = Object.values(delivery).some((c) => c.status === 'pending' || c.status === 'retry');
  await ref.update({ delivery, needsDelivery: open, claimUntil: null });
  return delivery;
}

// ---------------------------------------------------------------------------------------
// High and Urgent notices get the extra "urgent" alerts.
const isUrgent = (n) => n.priority === 'high' || n.priority === 'urgent';
function ownLeads(n) {
  if (!Array.isArray(n.remindMinutes)) return null;
  return n.remindMinutes.filter((m) => Number.isFinite(m) && m >= MIN_LEAD && m <= MAX_LEAD).slice(0, 4);
}

async function runDispatch({ db, now = new Date(), sender, log = () => {} }) {
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const stats = { scanned: 0, created: 0, duplicates: 0, retried: 0 };
  const cache = new Map();
  const candidates = [];

  // 1. Upcoming deadlines inside the longest lead window.
  const horizon = new Date(nowMs + MAX_LEAD * 60000).toISOString();
  const upcoming = await db.collection('notices').where('deadline', '>', nowIso).where('deadline', '<=', horizon).get();
  // 2. Urgent notices added in the last day.
  const since = new Date(nowMs - URGENT_WINDOW_MS).toISOString();
  const recent = await db.collection('notices').where('createdAt', '>=', since).get();

  for (const doc of upcoming.docs) {
    stats.scanned += 1;
    const n = doc.data();
    if (!n.authorUid || !n.deadline) continue;
    const u = await loadUser(db, cache, n.authorUid);
    if (u.blocked || u.done[doc.id]) continue;
    // A notice can carry its own reminder times (null = use the person's settings, [] = none).
    const own = ownLeads(n);
    const leads = own !== null ? own : u.settings.leadMinutes.slice();
    if (own === null && u.settings.urgent && isUrgent(n) && !leads.includes(60)) leads.push(60);
    const dl = new Date(n.deadline).getTime();
    const passed = leads.filter((l) => dl - l * 60000 <= nowMs);
    if (!passed.length) continue;
    // Several leads already passed (a notice added late): send only the closest one.
    candidates.push({ noticeId: doc.id, n, uid: n.authorUid, kind: 'reminder', lead: Math.min(...passed), u });
  }
  for (const doc of recent.docs) {
    const n = doc.data();
    if (!isUrgent(n) || !n.authorUid || ownLeads(n) !== null && !ownLeads(n).length) continue;
    const u = await loadUser(db, cache, n.authorUid);
    if (u.blocked || !u.settings.urgent || u.done[doc.id]) continue;
    candidates.push({ noticeId: doc.id, n, uid: n.authorUid, kind: 'urgent-new', lead: null, u });
  }

  for (const c of candidates) {
    const id = notificationId(c.uid, c.noticeId, c.kind, c.n.deadline, c.lead);
    const msg = buildMessage(c.kind, c.n, c.u.settings.timezone, nowMs);
    const delivery = channelsFor(c.u);
    const data = {
      uid: c.uid, noticeId: c.noticeId, kind: c.kind, leadMinutes: c.lead,
      title: clean(c.n.title, 120), headline: msg.headline, text: msg.text,
      category: c.n.category || null, priority: c.n.priority || 'normal', deadline: c.n.deadline || null,
      timezone: c.u.settings.timezone, createdAt: nowIso, read: false, readAt: null,
      delivery, needsDelivery: Object.keys(delivery).length > 0, claimUntil: nowMs + CLAIM_MS,
    };
    try { await db.collection('notifications').doc(id).create(data); } catch (e) {
      if (isAlreadyExists(e)) { stats.duplicates += 1; continue; }
      throw e;
    }
    stats.created += 1;
    if (data.needsDelivery) await deliver({ db, id, data, sender, nowMs, log });
  }

  // 3. Retry anything that failed or was interrupted, claiming it first so two runs can't both send.
  const pending = await db.collection('notifications').where('needsDelivery', '==', true).limit(SWEEP_LIMIT).get();
  for (const d of pending.docs) {
    const claimed = await db.runTransaction(async (t) => {
      const fresh = await t.get(d.ref);
      const x = fresh.data();
      if (!x || !x.needsDelivery || (x.claimUntil && x.claimUntil > nowMs)) return null;
      t.update(d.ref, { claimUntil: nowMs + CLAIM_MS });
      return x;
    });
    if (!claimed) continue;
    stats.retried += 1;
    await deliver({ db, id: d.id, data: claimed, sender, nowMs, log });
  }
  return stats;
}

module.exports = { runDispatch, normalizeSettings, notificationId, formatWhen, validTimezone, clean, DEFAULTS, MIN_LEAD, MAX_LEAD };

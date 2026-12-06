'use strict';
// Registers or removes this browser's push subscription for the signed-in person.
const crypto = require('crypto');
const { getAdmin, authenticate, json, handler } = require('../_lib/firebase');
const { sendPush, pushConfigured } = require('../_lib/senders');

const MAX_DEVICES = 5;
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const idOf = (endpoint) => crypto.createHash('sha256').update(endpoint).digest('hex');

function checkSubscription(s) {
  if (!s || typeof s.endpoint !== 'string' || s.endpoint.length > 2000 || !/^https:\/\//.test(s.endpoint)) throw bad('Invalid subscription.');
  const k = s.keys || {};
  if (typeof k.p256dh !== 'string' || typeof k.auth !== 'string' || k.p256dh.length > 200 || k.auth.length > 100) throw bad('Invalid subscription.');
  return { endpoint: s.endpoint, keys: { p256dh: k.p256dh, auth: k.auth } };
}

module.exports = handler(['POST'], async (req, res) => {
  const { uid } = await authenticate(req);
  const db = getAdmin().firestore();
  const body = req.body || {};
  const col = db.collection(`pushSubs/${uid}/devices`);

  if (body.action === 'subscribe') {
    if (!pushConfigured()) throw Object.assign(new Error('Browser notifications are not set up on the server yet.'), { status: 503, expose: true });
    const sub = checkSubscription(body.subscription);
    // One browser belongs to one account at a time: if someone else signed in here before, their
    // registration is dropped so they stop receiving reminders on this browser.
    const owner = db.doc(`pushEndpoints/${idOf(sub.endpoint)}`);
    const prev = await owner.get();
    if (prev.exists && prev.data().uid !== uid) await db.doc(`pushSubs/${prev.data().uid}/devices/${idOf(sub.endpoint)}`).delete();
    await owner.set({ uid });
    await col.doc(idOf(sub.endpoint)).set({ subscription: sub, createdAt: new Date().toISOString(), userAgent: String(req.headers['user-agent'] || '').slice(0, 200) });
    const all = await col.orderBy('createdAt', 'desc').get();
    await Promise.all(all.docs.slice(MAX_DEVICES).map((d) => d.ref.delete())); // keep the newest few
    return json(res, 200, { ok: true });
  }
  if (body.action === 'unsubscribe') {
    if (typeof body.endpoint === 'string') {
      await col.doc(idOf(body.endpoint)).delete();
      const o = db.doc(`pushEndpoints/${idOf(body.endpoint)}`);
      const cur = await o.get();
      if (cur.exists && cur.data().uid === uid) await o.delete();
    }
    else { const all = await col.get(); await Promise.all(all.docs.map((d) => d.ref.delete())); }
    return json(res, 200, { ok: true });
  }
  if (body.action === 'test') {
    const all = await col.get();
    if (!all.size) throw bad('No browser is registered yet.');
    let sent = 0;
    for (const d of all.docs) {
      try { await sendPush(d.data().subscription, { title: 'DeadlineDeck', body: 'Browser notifications are on. You’ll get deadline reminders here.', tag: 'test', url: '/#notifications' }); sent += 1; }
      catch (e) { if (e && (e.statusCode === 404 || e.statusCode === 410)) await d.ref.delete(); }
    }
    return json(res, 200, { ok: sent > 0, sent });
  }
  throw bad('Unknown action.');
});

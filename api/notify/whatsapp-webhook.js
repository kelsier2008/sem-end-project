'use strict';
// WhatsApp calls this for delivery receipts and replies. Requests are accepted only when they
// carry Meta's signature (HMAC of the raw body with the app secret).
// Replying STOP switches WhatsApp reminders off for that number.
const crypto = require('crypto');
const { getAdmin, json, handler } = require('../_lib/firebase');

const readRaw = (req) => new Promise((resolve, reject) => {
  const chunks = []; let size = 0;
  req.on('data', (c) => { size += c.length; if (size > 1e6) { reject(Object.assign(new Error('Too large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks)));
  req.on('error', reject);
});

function validSignature(raw, header) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !header) return false;
  const want = 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const a = Buffer.from(want); const b = Buffer.from(String(header));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const STOP = /^\s*(stop|unsubscribe|cancel|opt\s*out)\s*$/i;

const run = handler(['GET', 'POST'], async (req, res) => {
  if (req.method === 'GET') {
    const q = req.query || {};
    if (q['hub.mode'] === 'subscribe' && process.env.WHATSAPP_VERIFY_TOKEN && q['hub.verify_token'] === process.env.WHATSAPP_VERIFY_TOKEN) {
      res.status(200).setHeader('Content-Type', 'text/plain'); return res.send(String(q['hub.challenge'] || ''));
    }
    return json(res, 403, { error: 'Forbidden' });
  }
  const raw = await readRaw(req);
  if (!validSignature(raw, req.headers['x-hub-signature-256'])) return json(res, 401, { error: 'Bad signature' });
  const db = getAdmin().firestore();
  let payload; try { payload = JSON.parse(raw.toString('utf8')); } catch (e) { return json(res, 400, { error: 'Bad JSON' }); }

  for (const entry of payload.entry || []) for (const ch of entry.changes || []) {
    const v = ch.value || {};
    for (const s of v.statuses || []) {
      const q = await db.collection('notifications').where('delivery.whatsapp.messageId', '==', s.id).limit(1).get();
      if (q.empty) continue;
      const patch = { 'delivery.whatsapp.receipt': String(s.status).slice(0, 20) };
      if (s.status === 'failed') {
        patch['delivery.whatsapp.status'] = 'failed';
        patch['delivery.whatsapp.error'] = String((s.errors && s.errors[0] && s.errors[0].title) || 'Delivery failed').slice(0, 200);
      }
      await q.docs[0].ref.update(patch);
    }
    for (const m of v.messages || []) {
      if (m.type !== 'text' || !STOP.test((m.text && m.text.body) || '')) continue;
      const phone = '+' + String(m.from).replace(/\D/g, '');
      const q = await db.collection('phones').where('phone', '==', phone).get();
      for (const d of q.docs) await db.doc(`notifSettings/${d.id}`).set({ whatsapp: false, whatsappConsentAt: null, whatsappDisabledReason: 'You replied STOP on WhatsApp.' }, { merge: true });
    }
  }
  json(res, 200, { ok: true });
});

module.exports = run;
module.exports.config = { api: { bodyParser: false } };

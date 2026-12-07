'use strict';
// WhatsApp opt-in: prove you control the number with a one-time code sent over WhatsApp.
// Only the server writes the verified number (phones/{uid}); the browser can't fake it.
const crypto = require('crypto');
const { getAdmin, authenticate, json, handler } = require('../_lib/firebase');
const { sendCode, waConfigured } = require('../_lib/senders');

const E164 = /^\+[1-9]\d{7,14}$/;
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

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_TRIES = 5;
const MAX_SENDS_PER_HOUR = 3;
const MIN_GAP_MS = 30 * 1000;
const bad = (m, status = 400) => Object.assign(new Error(m), { status, expose: true });
const hash = (uid, phone, code) => crypto.createHash('sha256').update(`${uid}|${phone}|${code}`).digest('hex');
const eq = (a, b) => crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

module.exports = handler(['POST'], async (req, res) => {
  const { uid } = await authenticate(req);
  const db = getAdmin().firestore();
  const body = req.body || {};
  const chal = db.doc(`phoneChallenges/${uid}`);

  if (body.action === 'start') {
    if (!waConfigured() || !process.env.WHATSAPP_TEMPLATE_OTP) throw bad('WhatsApp reminders are not set up on the server yet.', 503);
    const phone = toE164(body.phone);
    if (!phone || !E164.test(phone)) throw bad('Enter your 10-digit mobile number.');
    const snap = await chal.get();
    const now = Date.now();
    const sends = ((snap.exists && snap.data().sends) || []).filter((t) => now - t < 3600 * 1000);
    if (sends.length && now - sends[sends.length - 1] < MIN_GAP_MS) throw bad('Please wait a moment before asking for another code.', 429);
    if (sends.length >= MAX_SENDS_PER_HOUR) throw bad('Too many codes requested. Try again in an hour.', 429);
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await sendCode(phone, code).catch((e) => { throw bad(e.permanent ? 'WhatsApp could not send a code to that number.' : 'WhatsApp is busy. Try again shortly.', 502); });
    await chal.set({ phone, hash: hash(uid, phone, code), expiresAt: now + CODE_TTL_MS, tries: 0, sends: [...sends, now] });
    return json(res, 200, { ok: true });
  }

  if (body.action === 'verify') {
    const snap = await chal.get();
    const c = snap.exists ? snap.data() : null;
    const code = String(body.code || '').trim();
    if (!c || c.expiresAt < Date.now()) throw bad('That code has expired. Ask for a new one.');
    if (c.tries >= MAX_TRIES) throw bad('Too many wrong codes. Ask for a new one.', 429);
    if (!/^\d{6}$/.test(code) || !eq(hash(uid, c.phone, code), c.hash)) {
      await chal.update({ tries: c.tries + 1 });
      throw bad('That code is not right.');
    }
    const now = new Date().toISOString();
    await db.doc(`phones/${uid}`).set({ phone: c.phone, verifiedAt: now });
    await chal.delete();
    return json(res, 200, { ok: true, phone: c.phone });
  }

  if (body.action === 'remove') {
    await db.doc(`phones/${uid}`).delete();
    await chal.delete();
    await db.doc(`notifSettings/${uid}`).set({ whatsapp: false }, { merge: true });
    return json(res, 200, { ok: true });
  }
  throw bad('Unknown action.');
});

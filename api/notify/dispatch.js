'use strict';
// Called every few minutes by the scheduler (GitHub Actions or Vercel Cron). Protected by a
// shared secret; it needs no sign-in because it never acts for a single person.
const crypto = require('crypto');
const { getAdmin, json, handler } = require('../_lib/firebase');
const { runDispatch } = require('../_lib/reminders');
const { sender } = require('../_lib/senders');

const sameSecret = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};

module.exports = handler(['GET', 'POST'], async (req, res) => {
  const secret = process.env.CRON_SECRET;
  const given = String(req.headers.authorization || '').replace(/^Bearer /, '');
  if (!secret || !given || !sameSecret(given, secret)) return json(res, 401, { error: 'Unauthorized' });
  const stats = await runDispatch({ db: getAdmin().firestore(), sender });
  json(res, 200, { ok: true, ...stats });
});

'use strict';
// Server-side Firebase. The service-account key lives ONLY in the FIREBASE_SERVICE_ACCOUNT
// environment variable (raw JSON or base64 of it) and never reaches the browser.
const admin = require('firebase-admin');

let ready = false;
function getAdmin() {
  if (!ready) {
    const opts = { projectId: process.env.FIREBASE_PROJECT_ID || 'deadlinedeck-9d25f' };
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (raw) {
      const json = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
      opts.credential = admin.credential.cert(JSON.parse(json));
    }
    admin.initializeApp(opts);
    ready = true;
  }
  return admin;
}

// Checks the signed-in person's ID token and that their account isn't blocked.
// Returns { uid } or throws an Error with .status.
async function authenticate(req) {
  const h = String(req.headers.authorization || '');
  const m = /^Bearer (.+)$/.exec(h);
  const fail = (status, message) => Object.assign(new Error(message), { status });
  if (!m) throw fail(401, 'Sign in first.');
  const a = getAdmin();
  let decoded;
  try { decoded = await a.auth().verifyIdToken(m[1]); } catch (e) { throw fail(401, 'Your session has expired. Sign in again.'); }
  const u = await a.firestore().doc(`users/${decoded.uid}`).get();
  if (u.exists && u.data().blocked === true) throw fail(403, 'This account is blocked.');
  return { uid: decoded.uid };
}

const json = (res, status, body) => { res.status(status).setHeader('Cache-Control', 'no-store'); res.json(body); };

// Wraps a handler: method check, JSON errors, no stack traces to the browser.
const handler = (methods, fn) => async (req, res) => {
  try {
    if (!methods.includes(req.method)) { res.setHeader('Allow', methods.join(', ')); return json(res, 405, { error: 'Method not allowed' }); }
    await fn(req, res);
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error('notify api error:', e && e.message);
    // Unexpected failures never leak details; errors we raised on purpose (e.expose) are shown as written.
    json(res, status, { error: status >= 500 && !e.expose ? 'Something went wrong on the server.' : e.message });
  }
};

module.exports = { getAdmin, authenticate, json, handler };

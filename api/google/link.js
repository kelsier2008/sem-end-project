'use strict';
// Connect, check, refresh and disconnect a person's Google Calendar. Needs a signed-in person.
const { getAdmin, authenticate, json, handler } = require('../_lib/firebase');
const g = require('../_lib/gcal');

const bad = (m, status = 400) => Object.assign(new Error(m), { status, expose: true });
const MIN_GAP_MS = 30 * 1000;

module.exports = handler(['POST'], async (req, res) => {
  const { uid } = await authenticate(req);
  const db = getAdmin().firestore();
  const action = (req.body || {}).action;

  if (action === 'status') {
    const s = await db.doc(`googleLinks/${uid}`).get();
    const d = s.exists ? s.data() : null;
    return json(res, 200, {
      configured: g.configured(), connected: !!d, email: d ? d.email || '' : '',
      status: d ? d.status : null, lastSyncAt: d ? d.lastSyncAt || 0 : 0, count: d ? d.count || 0 : 0, error: d ? d.error || null : null,
    });
  }
  if (!g.configured()) throw bad('Google Calendar is not set up on the server yet.', 503);

  if (action === 'start') return json(res, 200, { url: g.authUrl(uid) });

  if (action === 'sync') {
    const s = await db.doc(`googleLinks/${uid}`).get();
    if (!s.exists) throw bad('Connect Google Calendar first.');
    if (s.data().status === 'reconnect') throw bad('Google access was removed. Connect again.', 409);
    if (Date.now() - (s.data().lastSyncAt || 0) < MIN_GAP_MS) throw bad('Just synced. Try again in a moment.', 429);
    const r = await g.syncUser({ db, uid });
    if (r.error) throw bad('Could not reach Google Calendar. Try again shortly.', 502);
    return json(res, 200, { ok: true, ...r });
  }

  if (action === 'disconnect') return json(res, 200, { ok: true, ...(await g.disconnect({ db, uid })) });

  throw bad('Unknown action.');
});

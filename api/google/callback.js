'use strict';
// Google sends the person back here after they say yes. The signed `state` says who they are.
const { getAdmin, handler } = require('../_lib/firebase');
const g = require('../_lib/gcal');

const back = (res, result) => { res.statusCode = 302; res.setHeader('Cache-Control', 'no-store'); res.setHeader('Location', `/?gcal=${result}#preferences`); res.end(); };

module.exports = handler(['GET'], async (req, res) => {
  const { code, state, error } = req.query || {};
  if (error) return back(res, 'denied');
  const uid = g.readState(state);
  if (!g.configured() || !code || !uid) return back(res, 'error');
  try {
    const db = getAdmin().firestore();
    await g.saveLink({ db, uid, tokens: await g.exchangeCode(String(code)) });
    await g.syncUser({ db, uid }); // first import straight away; the 5-minute job keeps it fresh
    return back(res, 'connected');
  } catch (e) {
    console.error('google callback error:', e && e.message);
    return back(res, 'error');
  }
});

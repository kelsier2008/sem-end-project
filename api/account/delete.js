'use strict';
// Permanently deletes the signed-in user's account and all of their private Firestore records.
const { getAdmin, authenticate, json, handler } = require('../_lib/firebase');

module.exports = handler(['POST'], async (req, res) => {
  const { uid } = await authenticate(req);
  const admin = getAdmin();
  const db = admin.firestore();

  // Delete all private notices & notifications owned by this user
  const [notices, notifs, pushDevs] = await Promise.all([
    db.collection('notices').where('authorUid', '==', uid).get(),
    db.collection('notifications').where('uid', '==', uid).get(),
    db.collection(`pushSubs/${uid}/devices`).get(),
  ]);

  const refs = [
    ...notices.docs.map((d) => d.ref),
    ...notifs.docs.map((d) => d.ref),
    ...pushDevs.docs.map((d) => d.ref),
    db.doc(`users/${uid}`),
    db.doc(`userState/${uid}`),
    db.doc(`notifSettings/${uid}`),
    db.doc(`phones/${uid}`),
    db.doc(`phoneChallenges/${uid}`),
    db.doc(`googleLinks/${uid}`),
  ];

  // Firestore batches hold up to 500 writes
  for (let i = 0; i < refs.length; i += 450) {
    const batch = db.batch();
    refs.slice(i, i + 450).forEach((r) => batch.delete(r));
    await batch.commit();
  }

  // Delete Firebase Auth account
  await admin.auth().deleteUser(uid);
  json(res, 200, { ok: true });
});

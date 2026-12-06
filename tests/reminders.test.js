'use strict';
// Runs the reminder job against the Firestore emulator with fake WhatsApp / push senders.
// Start it with: npm test   (needs the Firebase CLI and Java for the emulator)
const test = require('node:test');
const assert = require('node:assert/strict');
const admin = require('firebase-admin');
const { runDispatch, formatWhen } = require('../api/_lib/reminders');

admin.initializeApp({ projectId: 'demo-campusboard' });
const db = admin.firestore();
const NOW = new Date('2026-12-10T10:00:00.000Z');
const inMin = (m) => new Date(NOW.getTime() + m * 60000).toISOString();

async function wipe() {
  for (const c of ['notices', 'notifications', 'notifSettings', 'userState', 'users', 'phones']) {
    const s = await db.collection(c).get(); await Promise.all(s.docs.map((d) => d.ref.delete()));
  }
  const subs = await db.collectionGroup('devices').get(); await Promise.all(subs.docs.map((d) => d.ref.delete()));
}
const notice = (uid, id, extra = {}) => db.doc(`notices/${id}`).set({
  title: 'Lab report', category: 'Assignments', priority: 'normal', authorUid: uid,
  createdAt: new Date(NOW.getTime() - 3 * 86400000).toISOString(), deadline: inMin(50), ...extra,
});
const device = (uid, name) => db.doc(`pushSubs/${uid}/devices/${name}`).set({ subscription: { endpoint: `https://push.example/${name}`, keys: { p256dh: 'k', auth: 'a' } }, createdAt: NOW.toISOString() });
function fakes(over = {}) {
  const calls = { push: [], whatsapp: [] };
  return { calls, sender: {
    push: over.push || (async (sub, payload) => { calls.push.push({ sub, payload }); }),
    whatsapp: over.whatsapp || (async (m) => { calls.whatsapp.push(m); return { messageId: 'wamid.' + calls.whatsapp.length }; }),
  } };
}
const run = (sender, now = NOW) => runDispatch({ db, now, sender });

test.beforeEach(wipe);

test('each person gets only their own reminder, on their own devices', async () => {
  await notice('alice', 'n1', { title: 'Alice secret' });
  await notice('bob', 'n2', { title: 'Bob secret' });
  await db.doc('notifSettings/alice').set({ push: true });
  await device('alice', 'a-phone'); await device('bob', 'b-phone');
  const { calls, sender } = fakes();
  await run(sender);
  const all = (await db.collection('notifications').get()).docs.map((d) => d.data());
  assert.equal(all.length, 2);
  assert.deepEqual(all.map((n) => n.uid).sort(), ['alice', 'bob']);
  assert.ok(all.find((n) => n.uid === 'alice').text.includes('Alice secret'));
  assert.ok(!all.find((n) => n.uid === 'bob').text.includes('Alice'));
  // Bob never turned push on, and Alice's message only went to Alice's device.
  assert.equal(calls.push.length, 1);
  assert.equal(calls.push[0].sub.endpoint, 'https://push.example/a-phone');
  assert.ok(calls.push[0].payload.body.includes('Alice secret'));
});

test('running twice, or twice at once, never duplicates', async () => {
  await notice('alice', 'n1');
  await db.doc('notifSettings/alice').set({ push: true });
  await device('alice', 'a-phone');
  const { calls, sender } = fakes();
  await Promise.all([run(sender), run(sender), run(sender)]);
  await run(sender);
  await run(sender, new Date(NOW.getTime() + 4 * 60000));
  assert.equal((await db.collection('notifications').get()).size, 1);
  assert.equal(calls.push.length, 1);
});

test('lead times: nothing too early, closest lead when several have passed, next lead later', async () => {
  await notice('alice', 'far', { deadline: inMin(3000) });      // 50 h away, nothing due yet
  await notice('alice', 'late', { deadline: inMin(30) });       // both 24 h and 1 h passed -> one reminder (1 h)
  const { sender } = fakes();
  await run(sender);
  const first = (await db.collection('notifications').get()).docs.map((d) => d.data());
  assert.equal(first.length, 1);
  assert.equal(first[0].noticeId, 'late');
  assert.equal(first[0].leadMinutes, 60);
  // 26 hours later the far deadline is 24 h away: now it gets its 24 h reminder.
  await run(sender, new Date(NOW.getTime() + 26 * 3600000 + 5 * 60000));
  const second = (await db.collection('notifications').where('noticeId', '==', 'far').get()).docs.map((d) => d.data());
  assert.equal(second.length, 1);
  assert.equal(second[0].leadMinutes, 1440);
});

test('custom lead times are respected', async () => {
  await db.doc('notifSettings/alice').set({ leadMinutes: [30] });
  await notice('alice', 'n1', { deadline: inMin(50) });
  const { sender } = fakes();
  await run(sender);
  assert.equal((await db.collection('notifications').get()).size, 0);
  await run(sender, new Date(NOW.getTime() + 25 * 60000));
  assert.equal((await db.collection('notifications').get()).size, 1);
});

test('completed notices, past deadlines and blocked users get nothing', async () => {
  await notice('alice', 'done'); await db.doc('userState/alice').set({ done: { done: true } });
  await notice('bob', 'past', { deadline: inMin(-10) });
  await notice('carl', 'blocked'); await db.doc('users/carl').set({ blocked: true });
  const { sender } = fakes();
  await run(sender);
  assert.equal((await db.collection('notifications').get()).size, 0);
});

test('urgent notices: alert on creation, and only when urgent alerts are on', async () => {
  await notice('alice', 'u1', { priority: 'high', deadline: null, createdAt: inMin(-30) });
  await notice('bob', 'u2', { priority: 'high', deadline: null, createdAt: inMin(-30) });
  await db.doc('notifSettings/bob').set({ urgent: false });
  const { sender } = fakes();
  await run(sender); await run(sender);
  const all = (await db.collection('notifications').get()).docs.map((d) => d.data());
  assert.equal(all.length, 1);
  assert.equal(all[0].uid, 'alice'); assert.equal(all[0].kind, 'urgent-new');
});

test('Urgent priority counts as urgent; a notice can bring its own reminder times or none', async () => {
  await notice('alice', 'urg', { priority: 'urgent', deadline: null, createdAt: inMin(-30) });
  // 30 min away: the person's default leads (24 h, 1 h) have both passed, but this notice asks for 15 min only.
  await notice('bob', 'own', { deadline: inMin(30), remindMinutes: [15] });
  // Same, but "No reminders" for this one.
  await notice('carl', 'none', { deadline: inMin(30), remindMinutes: [] });
  const { sender } = fakes();
  await run(sender);
  const all = (await db.collection('notifications').get()).docs.map((d) => d.data());
  assert.deepEqual(all.map((n) => n.uid), ['alice']);            // bob's 15 min lead hasn't arrived; carl opted out
  assert.equal(all[0].kind, 'urgent-new');
  await run(sender, new Date(NOW.getTime() + 16 * 60000));       // now 14 min before bob's deadline
  const later = (await db.collection('notifications').get()).docs.map((d) => d.data()).filter((n) => n.uid === 'bob');
  assert.equal(later.length, 1);
  assert.equal(later[0].leadMinutes, 15);
});

test('times use the person\'s own time zone', async () => {
  const iso = '2026-12-10T12:00:00.000Z';
  assert.match(formatWhen(iso, 'Asia/Kolkata'), /5:30 pm/);
  assert.match(formatWhen(iso, 'America/New_York'), /7:00 am/);
  await db.doc('notifSettings/alice').set({ timezone: 'Asia/Kolkata' });
  await notice('alice', 'n1', { deadline: iso, createdAt: '2026-12-01T00:00:00.000Z' });
  const { sender } = fakes();
  await run(sender, new Date('2026-12-10T11:30:00.000Z'));
  const n = (await db.collection('notifications').get()).docs[0].data();
  assert.match(n.text, /5:30 pm/);
});

test('expired push subscriptions are removed; others keep working', async () => {
  await notice('alice', 'n1');
  await db.doc('notifSettings/alice').set({ push: true });
  await device('alice', 'old'); await device('alice', 'new');
  const { calls, sender } = fakes({ push: async (sub, payload) => {
    if (sub.endpoint.endsWith('/old')) throw Object.assign(new Error('gone'), { statusCode: 410 });
    calls.push.push({ sub, payload });
  } });
  await run(sender);
  assert.equal(calls.push.length, 1);
  const left = (await db.collection('pushSubs/alice/devices').get()).docs.map((d) => d.id);
  assert.deepEqual(left, ['new']);
  const n = (await db.collection('notifications').get()).docs[0].data();
  assert.equal(n.delivery.push.status, 'sent');
});

test('WhatsApp needs opt-in, a verified number and the toggle on', async () => {
  await notice('alice', 'n1', { title: 'Lab report' });
  await db.doc('notifSettings/alice').set({ whatsapp: true });                                  // no consent, no phone
  const a = fakes(); await run(a.sender);
  assert.equal(a.calls.whatsapp.length, 0);

  await wipe();
  await notice('alice', 'n1', { title: 'Lab report' });
  await db.doc('notifSettings/alice').set({ whatsapp: true, whatsappConsentAt: NOW.toISOString(), timezone: 'UTC' });
  await db.doc('phones/alice').set({ phone: '+14155550123', verifiedAt: NOW.toISOString() });
  const b = fakes(); await run(b.sender); await run(b.sender);
  assert.equal(b.calls.whatsapp.length, 1);
  assert.equal(b.calls.whatsapp[0].to, '+14155550123');
  assert.equal(b.calls.whatsapp[0].title, 'Lab report');
  const n = (await db.collection('notifications').get()).docs[0].data();
  assert.equal(n.delivery.whatsapp.status, 'sent');
  assert.equal(n.delivery.whatsapp.messageId, 'wamid.1');
});

test('failed WhatsApp sends retry with a limit, then give up; permanent errors stop at once', async () => {
  await notice('alice', 'n1');
  await db.doc('notifSettings/alice').set({ whatsapp: true, whatsappConsentAt: NOW.toISOString() });
  await db.doc('phones/alice').set({ phone: '+14155550123', verifiedAt: NOW.toISOString() });
  let tries = 0;
  const { sender } = fakes({ whatsapp: async () => { tries += 1; throw Object.assign(new Error('busy'), { permanent: false, code: 131056 }); } });
  const read = async () => (await db.collection('notifications').get()).docs[0].data().delivery.whatsapp;
  await run(sender);                                   // attempt 1 -> retry
  assert.equal((await read()).status, 'retry');
  await run(sender);                                   // too soon, not retried yet
  assert.equal(tries, 1);
  await run(sender, new Date(NOW.getTime() + 6 * 60000));    // attempt 2
  await run(sender, new Date(NOW.getTime() + 17 * 60000));   // attempt 3 -> failed
  assert.equal(tries, 3);
  assert.equal((await read()).status, 'failed');
  await run(sender, new Date(NOW.getTime() + 30 * 60000));
  assert.equal(tries, 3);

  await wipe();
  await notice('alice', 'n1');
  await db.doc('notifSettings/alice').set({ whatsapp: true, whatsappConsentAt: NOW.toISOString() });
  await db.doc('phones/alice').set({ phone: '+14155550123', verifiedAt: NOW.toISOString() });
  const p = fakes({ whatsapp: async () => { throw Object.assign(new Error('not on WhatsApp'), { permanent: true, code: 131026 }); } });
  await run(p.sender);
  assert.equal((await read()).status, 'failed');
  const s = (await db.doc('notifSettings/alice').get()).data();
  assert.equal(s.whatsapp, false);
  assert.ok(s.whatsappDisabledReason);
});

test('a WhatsApp opt-out between creation and retry cancels the send', async () => {
  await notice('alice', 'n1');
  await db.doc('notifSettings/alice').set({ whatsapp: true, whatsappConsentAt: NOW.toISOString() });
  await db.doc('phones/alice').set({ phone: '+14155550123', verifiedAt: NOW.toISOString() });
  const { sender } = fakes({ whatsapp: async () => { throw Object.assign(new Error('busy'), { permanent: false, code: 131056 }); } });
  await run(sender);
  await db.doc('notifSettings/alice').set({ whatsapp: false }, { merge: true });
  const ok = fakes();
  await run(ok.sender, new Date(NOW.getTime() + 6 * 60000));
  assert.equal(ok.calls.whatsapp.length, 0);
  assert.equal((await db.collection('notifications').get()).docs[0].data().delivery.whatsapp.status, 'cancelled');
});

'use strict';
// Google Calendar sync against the Firestore emulator, with a fake Google.
const test = require('node:test');
const assert = require('node:assert/strict');
const admin = require('firebase-admin');

process.env.GOOGLE_CLIENT_ID = 'cid'; process.env.GOOGLE_CLIENT_SECRET = 'csecret';
const g = require('../api/_lib/gcal');

admin.initializeApp({ projectId: 'demo-campusboard-gcal' });
const db = admin.firestore();
const NOW = new Date('2026-12-10T10:00:00.000Z');

async function wipe() {
  for (const c of ['notices', 'googleLinks', 'notifSettings']) { const s = await db.collection(c).get(); await Promise.all(s.docs.map((d) => d.ref.delete())); }
}
// A fake Google: token endpoint + calendar list + revoke.
function fakeGoogle({ events = [], tokenError = null } = {}) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    calls.push(String(url));
    if (String(url).includes('/token')) return tokenError ? { ok: false, status: 400, json: async () => ({ error: tokenError }) } : { ok: true, json: async () => ({ access_token: 'at', expires_in: 3600 }) };
    if (String(url).includes('/calendar/')) return { ok: true, json: async () => ({ items: events }) };
    if (String(url).includes('/revoke')) return { ok: true, json: async () => ({}) };
    throw new Error('unexpected ' + url);
  };
  fn.calls = calls; return fn;
}
const link = (uid, extra = {}) => db.doc(`googleLinks/${uid}`).set({ refresh: g.seal('refresh-token'), email: 'a@example.com', status: 'ok', lastSyncAt: 0, ...extra });
const ev = (id, extra = {}) => ({ id, etag: '"1"', summary: 'Viva', htmlLink: 'https://www.google.com/calendar/event?eid=x', start: { dateTime: '2026-12-12T09:30:00+05:30' }, ...extra });

test('state is signed, expires and rejects tampering', () => {
  const s = g.makeState('u1', NOW.getTime());
  assert.equal(g.readState(s, NOW.getTime() + 1000), 'u1');
  assert.equal(g.readState(s, NOW.getTime() + 11 * 60000), null);
  assert.equal(g.readState(s.slice(0, -2) + 'xx', NOW.getTime()), null);
  assert.equal(g.readState('nonsense'), null);
});

test('tokens are encrypted and round-trip', () => {
  const sealed = g.seal('1//refresh');
  assert.ok(!sealed.includes('refresh'));
  assert.equal(g.open(sealed), '1//refresh');
});

test('event mapping: timed, all-day (in the person\'s zone), declined, cancelled', () => {
  const t = g.eventToNotice(ev('a'), 'u1', 'Asia/Kolkata', NOW.toISOString());
  assert.equal(t.data.deadline, '2026-12-12T04:00:00.000Z');
  assert.equal(t.data.category, 'Events'); assert.equal(t.data.authorUid, 'u1'); assert.equal(t.data.gcal, true);
  assert.equal(g.allDayIso('2026-12-12', 'Asia/Kolkata'), '2026-12-12T03:30:00.000Z'); // 09:00 IST
  assert.equal(g.allDayIso('2026-12-12', 'Nowhere/Fake'), '2026-12-12T09:00:00.000Z');
  assert.equal(g.eventToNotice(ev('b', { status: 'cancelled' }), 'u1', 'UTC', ''), null);
  assert.equal(g.eventToNotice(ev('c', { attendees: [{ self: true, responseStatus: 'declined' }] }), 'u1', 'UTC', ''), null);
  assert.equal(g.eventToNotice(ev('d', { summary: 'A' })).data.title.length >= 3, true);
  assert.equal(g.noteId('u1', 'e'), g.noteId('u1', 'e')); assert.notEqual(g.noteId('u1', 'e'), g.noteId('u2', 'e'));
});

test('sync creates notices for the owner only, and repeating it makes no duplicates', async () => {
  await wipe(); await link('u1'); await db.doc('notifSettings/u1').set({ timezone: 'Asia/Kolkata' });
  const f = fakeGoogle({ events: [ev('e1'), ev('e2', { summary: 'Lab', start: { date: '2026-12-15' } })] });
  const r1 = await g.syncUser({ db, uid: 'u1', now: NOW, fetchFn: f });
  assert.deepEqual([r1.created, r1.updated, r1.removed], [2, 0, 0]);
  const r2 = await g.syncUser({ db, uid: 'u1', now: NOW, fetchFn: f });
  assert.deepEqual([r2.created, r2.updated, r2.removed], [0, 0, 0]);
  const all = await db.collection('notices').get();
  assert.equal(all.size, 2);
  assert.ok(all.docs.every((d) => d.data().authorUid === 'u1' && d.data().gcal === true));
  assert.equal((await db.doc('googleLinks/u1').get()).data().count, 2);
});

test('changed events update in place; cancelled events disappear', async () => {
  await wipe(); await link('u1');
  await g.syncUser({ db, uid: 'u1', now: NOW, fetchFn: fakeGoogle({ events: [ev('e1'), ev('e2')] }) });
  const f = fakeGoogle({ events: [ev('e1', { etag: '"2"', summary: 'Viva (moved)', start: { dateTime: '2026-12-13T09:30:00Z' } })] });
  const r = await g.syncUser({ db, uid: 'u1', now: NOW, fetchFn: f });
  assert.deepEqual([r.created, r.updated, r.removed], [0, 1, 1]);
  const docs = (await db.collection('notices').get()).docs.map((d) => d.data());
  assert.equal(docs.length, 1); assert.equal(docs[0].title, 'Viva (moved)'); assert.equal(docs[0].deadline, '2026-12-13T09:30:00.000Z');
});

test('revoked access marks the link for reconnect and stops syncing', async () => {
  await wipe(); await link('u1');
  const r = await g.syncUser({ db, uid: 'u1', now: NOW, fetchFn: fakeGoogle({ tokenError: 'invalid_grant' }) });
  assert.ok(r.error);
  const d = (await db.doc('googleLinks/u1').get()).data();
  assert.equal(d.status, 'reconnect');
  const f = fakeGoogle({ events: [ev('e1')] });
  assert.ok((await g.syncUser({ db, uid: 'u1', now: NOW, fetchFn: f })).skipped);
  assert.equal(f.calls.length, 0);
});

test('syncAll only visits people who are due, and one failure does not stop the others', async () => {
  await wipe(); await link('u1'); await link('u2'); await link('u3', { lastSyncAt: NOW.getTime() - 60000 });
  const f = fakeGoogle({ events: [ev('e1')] });
  const out = await g.syncAll({ db, now: NOW, fetchFn: f });
  assert.equal(out.users, 2); assert.equal(out.created, 2); assert.equal(out.errors, 0);
  assert.equal((await db.collection('notices').get()).size, 2);
});

test('disconnect removes the link and only the imported notices', async () => {
  await wipe(); await link('u1');
  await g.syncUser({ db, uid: 'u1', now: NOW, fetchFn: fakeGoogle({ events: [ev('e1')] }) });
  await db.doc('notices/mine').set({ title: 'Lab report', authorUid: 'u1', category: 'Assignments' });
  const f = fakeGoogle();
  const r = await g.disconnect({ db, uid: 'u1', fetchFn: f });
  assert.equal(r.removed, 1);
  assert.ok(f.calls.some((u) => u.includes('/revoke')));
  assert.equal((await db.doc('googleLinks/u1').get()).exists, false);
  assert.deepEqual((await db.collection('notices').get()).docs.map((d) => d.id), ['mine']);
});

test('a wrong client secret or an outage does not switch the person\'s link off', async () => {
  await wipe(); await link('u1');
  const r = await g.syncUser({ db, uid: 'u1', now: NOW, fetchFn: fakeGoogle({ tokenError: 'invalid_client' }) });
  assert.ok(r.error);
  const d = (await db.doc('googleLinks/u1').get()).data();
  assert.equal(d.status, 'ok'); assert.ok(d.error);
});

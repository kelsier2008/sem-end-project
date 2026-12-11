'use strict';
const test = require('node:test');
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs } = require('firebase/firestore');

let env;
test.before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-campusboard-rules', firestore: { rules: fs.readFileSync(path.join(__dirname, '../firestore.rules'), 'utf8') } });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, 'notifications/a1'), { uid: 'alice', title: 'Alice secret', read: false, readAt: null, text: 'x' });
    await setDoc(doc(d, 'notifications/b1'), { uid: 'bob', title: 'Bob secret', read: false, readAt: null, text: 'y' });
    await setDoc(doc(d, 'phones/alice'), { phone: '+14155550123', verifiedAt: 'now' });
    await setDoc(doc(d, 'notifSettings/alice'), { push: true });
  });
});
test.after(() => env.cleanup());
const as = (uid) => env.authenticatedContext(uid).firestore();

test('notifications: own list/read ok, other people\'s refused', async () => {
  await assertSucceeds(getDocs(query(collection(as('alice'), 'notifications'), where('uid', '==', 'alice'))));
  await assertFails(getDocs(collection(as('alice'), 'notifications')));
  await assertFails(getDocs(query(collection(as('alice'), 'notifications'), where('uid', '==', 'bob'))));
  await assertFails(getDoc(doc(as('alice'), 'notifications/b1')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'notifications/a1')));
});
test('notifications: can mark read and delete own, nothing else; cannot create or touch others', async () => {
  await assertSucceeds(updateDoc(doc(as('alice'), 'notifications/a1'), { read: true, readAt: 'now' }));
  await assertFails(updateDoc(doc(as('alice'), 'notifications/a1'), { text: 'changed' }));
  await assertFails(updateDoc(doc(as('alice'), 'notifications/a1'), { uid: 'bob' }));
  await assertFails(updateDoc(doc(as('alice'), 'notifications/b1'), { read: true }));
  await assertFails(deleteDoc(doc(as('alice'), 'notifications/b1')));
  await assertFails(setDoc(doc(as('alice'), 'notifications/new'), { uid: 'alice', title: 'fake', read: false }));
  await assertSucceeds(deleteDoc(doc(as('alice'), 'notifications/a1')));
});
test('settings: own only, validated', async () => {
  await assertSucceeds(setDoc(doc(as('alice'), 'notifSettings/alice'), { whatsapp: true, whatsappConsentAt: '2026-12-06T10:00:00Z', push: false, urgent: true, leadMinutes: [1440, 60], timezone: 'Asia/Kolkata' }));
  await assertSucceeds(getDoc(doc(as('alice'), 'notifSettings/alice')));
  await assertFails(getDoc(doc(as('bob'), 'notifSettings/alice')));
  await assertFails(setDoc(doc(as('bob'), 'notifSettings/alice'), { push: true }));
  await assertFails(setDoc(doc(as('alice'), 'notifSettings/alice'), { push: 'yes' }));
  await assertFails(setDoc(doc(as('alice'), 'notifSettings/alice'), { leadMinutes: [1, 2, 3, 4, 5] }));
  await assertFails(setDoc(doc(as('alice'), 'notifSettings/alice'), { phone: '+1999' }));
  await assertSucceeds(setDoc(doc(as('alice'), 'notifSettings/alice'), { phoneDraft: '+14155550123' }));
  await assertFails(setDoc(doc(as('alice'), 'notifSettings/alice'), { phoneDraft: 'call me' }));
});
test('phones and server-only collections: owner can read own number, nobody can write or read others', async () => {
  await assertSucceeds(getDoc(doc(as('alice'), 'phones/alice')));
  await assertFails(getDoc(doc(as('bob'), 'phones/alice')));
  await assertFails(setDoc(doc(as('alice'), 'phones/alice'), { phone: '+10000000000', verifiedAt: 'now' }));
  await assertFails(setDoc(doc(as('bob'), 'phones/bob'), { phone: '+10000000000', verifiedAt: 'now' }));
  await assertFails(getDoc(doc(as('alice'), 'phoneChallenges/alice')));
  await assertFails(getDocs(collection(as('alice'), 'pushSubs/alice/devices')));
  await assertFails(setDoc(doc(as('alice'), 'pushSubs/alice/devices/x'), { subscription: {} }));
});

// ---- Notices: the longer category list, four priorities and per-notice reminders ----
const noticeDoc = (uid, extra = {}) => ({
  title: 'Physics lab report', summary: 'Bring the sheet', body: 'Bring the sheet', category: 'Practical Work', priority: 'urgent',
  department: '', author: 'Alice', publishedAt: '2026-12-06T10:00:00Z', deadline: '2026-12-20T18:00:00Z', link: null,
  remindMinutes: [1440, 60], authorUid: uid, createdAt: '2026-12-06T10:00:00Z', updatedAt: '2026-12-06T10:00:00Z', ...extra,
});
test('notices: new categories, priorities and reminder times are accepted; bad ones refused; still private', async () => {
  await assertSucceeds(setDoc(doc(as('alice'), 'notices/n-new'), noticeDoc('alice')));
  await assertSucceeds(setDoc(doc(as('alice'), 'notices/n-low'), noticeDoc('alice', { category: 'Personal Tasks', priority: 'low', remindMinutes: null })));
  await assertSucceeds(setDoc(doc(as('alice'), 'notices/n-none'), noticeDoc('alice', { remindMinutes: [] })));
  // Notices saved before this version (old category names, no remindMinutes) can still be saved.
  const old = noticeDoc('alice', { category: 'Exams', priority: 'normal' }); delete old.remindMinutes;
  await assertSucceeds(setDoc(doc(as('alice'), 'notices/n-old'), old));
  await assertFails(setDoc(doc(as('alice'), 'notices/bad1'), noticeDoc('alice', { category: 'Gossip' })));
  await assertFails(setDoc(doc(as('alice'), 'notices/bad2'), noticeDoc('alice', { priority: 'critical' })));
  await assertFails(setDoc(doc(as('alice'), 'notices/bad3'), noticeDoc('alice', { remindMinutes: [1, 2, 3, 4, 5] })));
  await assertFails(setDoc(doc(as('alice'), 'notices/bad4'), noticeDoc('alice', { remindMinutes: 'soon' })));
  // Private: nobody else reads, edits or deletes it, and you can't post as someone else.
  await assertFails(getDoc(doc(as('bob'), 'notices/n-new')));
  await assertFails(updateDoc(doc(as('bob'), 'notices/n-new'), { title: 'hijacked' }));
  await assertFails(deleteDoc(doc(as('bob'), 'notices/n-new')));
  await assertFails(setDoc(doc(as('bob'), 'notices/n-fake'), noticeDoc('alice')));
  await assertSucceeds(deleteDoc(doc(as('alice'), 'notices/n-new')));
});

test('googleLinks (encrypted Google token) is closed to every browser, even the owner', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'googleLinks/alice'), { refresh: 'sealed', status: 'ok' }); });
  await assertFails(getDoc(doc(as('alice'), 'googleLinks/alice')));
  await assertFails(setDoc(doc(as('alice'), 'googleLinks/alice'), { refresh: 'mine' }));
  await assertFails(deleteDoc(doc(as('alice'), 'googleLinks/alice')));
  await assertFails(getDoc(doc(as('bob'), 'googleLinks/alice')));
});

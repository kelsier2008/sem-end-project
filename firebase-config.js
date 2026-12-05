/*
 * Firebase settings for DeadlineDeck sign-in.
 *
 * While apiKey is empty, DeadlineDeck runs in demo mode: no sign-in, and notices are
 * saved only in the visitor's own browser (this is how the site works today).
 *
 * To turn on real accounts, create a free Firebase project and paste its web-app
 * settings below. See SETUP-ACCOUNTS.md for the step-by-step guide. These values are
 * identifiers, not secrets: the real protection is firestore.rules, which runs on
 * Google's servers.
 */
window.CAMPUSBOARD_FIREBASE = {
  apiKey: 'AIzaSyCUCLjyO1vcHkhEHfd1sWC98Ss5bHCDHFk',
  authDomain: 'deadlinedeck-9d25f.firebaseapp.com',
  projectId: 'deadlinedeck-9d25f',
  appId: '1:103740267275:web:626a6d6c6faa662154a00e',
};

/*
 * Options.
 *   staySignedIn: false (default) = a sign-in ends when the tab or browser is closed, so the
 *   login page appears every time the app is opened. Set true to keep people signed in.
 */
window.CAMPUSBOARD_OPTIONS = {
  staySignedIn: false,
};

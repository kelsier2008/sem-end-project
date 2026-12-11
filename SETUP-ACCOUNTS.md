# Turning on accounts (sign-in, personal dashboards, admin)

Until you do this, DeadlineDeck runs in **demo mode**: no sign-in, and notices are kept
in each visitor's own browser. Nothing here breaks the live site while you set it up.

Everything below is free (Firebase's Spark plan, no card needed). It takes about 15 minutes.

## When the login page appears

- **Every time the app is opened.** A sign-in lasts only as long as the browser tab. Close the tab
  or the browser, open the app again, and the login page is shown first. (Refreshing the same
  tab keeps you signed in, so the admin page can hand you over to the app.)
- **Before Firebase is set up**, the same login page works with accounts kept **in the visitor's own
  browser**: create an account, then sign in with exactly that email and password. A wrong password or
  an unknown email is refused. The password is stored only as a salted hash. These accounts exist on
  that one device, so they can't be used from another browser or phone, and anyone with access to that
  browser can clear them. Each account has its own notices, read marks and stars, and starts empty, so one person's notices and
  deadlines never show for another account. Real, shared accounts need Firebase (below).
- People stay signed in on their computer (`staySignedIn: true` in `firebase-config.js`), so closing the tab or browser and coming back opens the app straight away. Signing out ends it. Set it to `false` to ask for the password again every time the browser is closed.

## What you get

| Page | Who can open it |
| --- | --- |
| `index.html` (the app) | Anyone with an account. Each person sees their own read/starred notices. |
| Admin Console (`#admin`) | Only shown to administrators; the Firestore rules refuse the people list to everyone else. |
| `#admin` panel inside the app | Administrators only. Lists everyone who signed up and lets you block or unblock them. |

**Why "only you" is really only you:** the check happens in `firestore.rules`, which runs on
Google's servers. Editing the website's code in a browser can't get around it. The owner's
email is listed in `firestore.rules`, which is a public file on GitHub. That is safe, because the
email alone gives no access: Google must also have verified it. Extra administrators can be added
by hand in the Firebase console without touching the code.

## 1. Create the Firebase project

1. Go to <https://console.firebase.google.com> and sign in with the Google account you want to own the project.
2. **Create a project** (any name, for example `campusboard`). You can turn Google Analytics off.

## 2. Turn on sign-in

1. **Build → Authentication → Get started**.
2. **Sign-in method** tab: enable **Email/Password**, and enable **Google** (choose a support email).
3. **Settings → Authorized domains**: make sure `kelsier2008.github.io` is listed (add it if not).

## 3. Create the database

1. **Build → Firestore Database → Create database**.
2. Choose **Production mode**, and a location near you (for India, `asia-south1` Mumbai).

## 4. Install the security rules (important)

1. In Firestore, open the **Rules** tab.
2. Delete what is there, paste the entire contents of `firestore.rules` from this repo, and click **Publish**.

## 5. Connect the website

1. **Project settings** (gear icon) → **Your apps** → click the web icon `</>` → give it a name → **Register app**.
2. Copy the four values it shows (`apiKey`, `authDomain`, `projectId`, `appId`) into `firebase-config.js`.
   These are identifiers, not secrets, so it is fine that the file is public.
3. Commit and push. The live site now shows the sign-in page.

## 6. Sign in as the administrator

**The owner is already set up.** `firestore.rules` lists `neev.rambhia20may2008@gmail.com` as the
administrator, so there is nothing to create by hand:

1. Sign in on the normal login page with that Gmail account (Continue with Google).
2. Open the profile menu (top right) and choose **Admin Console** (or use Settings → Open Admin Console).

Why this is safe: the server only accepts the email when **Google has verified it**. If someone
signs up with email and password using your address, it stays unverified (they can't read your
inbox) and they are refused. A look-alike address such as `…@gmail.com.evil.com` doesn't match either.

If you sign up with email and password instead of Google, click the verification link in the
email first, then sign in again.

**To change the owner or add another administrator**

- Change the email in `adminEmails()` inside `firestore.rules` and publish the rules again, or
- add a document to a collection called `admins` in the Firebase console, named after that person's
  account ID (shown in Settings → Account ID).

## 7. Add the sample notices (optional)

In the Admin Console, click **Add sample notices** to fill the empty board with the 13 fictional notices.

## Publishing on Vercel (or Netlify, GitHub Pages)

DeadlineDeck is a plain static site, so any static host works, and the login behaves the same.

1. **Vercel**: *Add New → Project* → import this GitHub repository.
2. Framework preset **Other**. Leave the build command and output directory empty. Deploy.
3. Copy your site's address (for example `deadlinedeck.vercel.app`).
4. In Firebase: **Authentication → Settings → Authorized domains → Add domain**, and add that address.
   Without this step, Google sign-in is blocked on the new domain. Email and password still work.
5. Add each extra address you use (a custom domain, preview addresses) the same way.

Nothing secret goes into Vercel: the values in `firebase-config.js` are public identifiers.

## Testing it yourself without a Firebase project

You can try the whole flow on your computer with Firebase's emulators (needs Node and Java 21):

```bash
npm i -g firebase-tools
firebase emulators:start --only auth,firestore --project demo-campusboard
python3 -m http.server 8000
```

Then open `http://localhost:8000/?emulator=1`. The `?emulator=1` switch only works on `localhost`.

## What is protected, and what is not

- Notices are readable by **any signed-in person**. They are not private.
- Anyone signed in can **post** a notice (they can only edit or delete their own; you can edit or delete any).
- What a person has read or starred is private to them.
- Blocking someone stops them reading or posting. Their account still exists.
- Passwords are handled by Firebase Authentication. They never touch this code or the database.
- New email sign-ups are sent a verification email, but verifying is not required to use the board.

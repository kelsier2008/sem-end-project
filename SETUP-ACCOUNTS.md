# Turning on accounts (sign-in, personal dashboards, admin)

Until you do this, CampusBoard runs in **demo mode**: no sign-in, and notices are kept
in each visitor's own browser. Nothing here breaks the live site while you set it up.

Everything below is free (Firebase's Spark plan, no card needed). It takes about 15 minutes.

## When the login page appears

- **Every time the app is opened.** A sign-in lasts only as long as the browser tab. Close the tab
  or the browser, open the app again, and the login page is shown first. (Refreshing the same
  tab keeps you signed in, so the admin page can hand you over to the app.)
- **Before Firebase is set up**, the same login page is shown as a clearly labelled **demo login**:
  any email and password (or "Continue as guest") lets you in, and nothing is checked. It is only
  there so you can see and test the flow. It is **not** security.
- To keep people signed in between visits instead, set `staySignedIn: true` in `firebase-config.js`.

## What you get

| Page | Who can open it |
| --- | --- |
| `index.html` (the app) | Anyone with an account. Each person sees their own read/starred notices. |
| `admin.html` (admin sign-in) | Anyone can see the page, but **only accounts listed under `admins` get in.** |
| `#admin` panel inside the app | Administrators only. Lists everyone who signed up and lets you block or unblock them. |

**Why "only you" is really only you:** the check happens in `firestore.rules`, which runs on
Google's servers. Editing the website's code in a browser can't get around it. The
administrator list is not in this repo at all: it is one document you create by hand
in the Firebase console, so your email is never published on GitHub.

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

## 6. Make yourself the administrator

1. Open `https://kelsier2008.github.io/sem-end-project/admin.html` and sign in with Google (or create an account on the main page first and use that email and password).
2. You will see **"This account isn't an administrator"** and your **account ID**. Copy the ID.
3. In Firebase: **Firestore → Start collection** → name it exactly `admins` → **Document ID**: paste your account ID → add any one field (for example `role` = `owner`) → **Save**.
4. Sign in again on `admin.html`. You are taken to the Admin panel.

To add or remove an administrator later, add or delete a document in `admins`. There is
deliberately no button for this in the app.

## 7. Add the sample notices (optional)

In the Admin panel, click **Add sample notices** to fill the empty board with the 13 fictional notices.

## Publishing on Vercel (or Netlify, GitHub Pages)

CampusBoard is a plain static site, so any static host works, and the login behaves the same.

1. **Vercel**: *Add New → Project* → import this GitHub repository.
2. Framework preset **Other**. Leave the build command and output directory empty. Deploy.
3. Copy your site's address (for example `campusboard.vercel.app`).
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

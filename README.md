# DeadlineDeck

Stay updated. Never miss a deadline. DeadlineDeck puts every campus announcement and deadline in one place.

**Live app:** https://kelsier2008.github.io/sem-end-project/

## What it does

- Dashboard with today's summary, stat cards, high-priority notices, latest notices and upcoming deadlines
- Notice feed with search, category chips, read/unread, important and high-priority filters, and sorting
- Notice details: mark as read or unread, star as important, open the action link
- Upcoming deadlines grouped into due today, next 7 days and later
- Add, edit and delete your own notices through a validated form
- Light and dark theme, keyboard shortcuts (`/` search, `N` add, `Esc` close), works on phones

Notices are saved in your browser (localStorage key `campusboard:notices`), so they are not shared with other people or devices. Sample notices are fictional.

## Accounts and admin (optional)

DeadlineDeck can run with real sign-in: everyone gets their own Notices page, every person's notices are private to their own account
(enforced by the Firestore security rules, so nobody else can read them), and administrators sign in
the normal way and open the **Admin Console** from the profile menu (or Settings) to see everyone who
signed up and block people. There is no public admin login: the server decides who is an administrator.
Administrators can manage people but cannot read anyone's notices.

It uses Firebase (free plan). The login page is shown first every time the app is opened (a sign-in lasts only until the
tab is closed). Until `firebase-config.js` is filled in, people create an account and sign in with that exact email and
password, but the accounts live in the visitor's own browser only (the password is stored as a salted hash), so they don't work
on another device, and notices stay in each visitor's own browser. Follow **[SETUP-ACCOUNTS.md](SETUP-ACCOUNTS.md)** to switch it on.

The rules that keep other people out of the admin area are in `firestore.rules` and run on
Google's servers, so they can't be bypassed by editing the website in a browser.

## Files

| File | What it does |
| --- | --- |
| `index.html` | Page frame: sidebar, top bar, and the main area the app fills |
| `styles.css` | All styling, light and dark colours, tablet and phone layouts |
| `data.js` | The 13 sample notices, dated relative to today |
| `app.js` | All app logic: saving, pages, popups, the form and its checks |
| `account.js` | Sign-in, sign-up, sign-in, sign-up and all database calls (only active with accounts on) |
| `admin.html` | Redirects to the Admin Console (`#admin`) |
| `firebase-config.js` | Your Firebase settings (empty = demo mode) |
| `firestore.rules` | Server-side security rules |
| `SETUP-ACCOUNTS.md` | Step-by-step guide to turn accounts on |
| `notifications.js` | Browser side of reminders: settings, history, push and WhatsApp opt-in calls |
| `sw.js` | Service worker that shows push reminders when the site is closed |
| `api/` | Small server (Vercel functions) that schedules and sends reminders |
| `SETUP-NOTIFICATIONS.md` | Step-by-step guide to turn WhatsApp, push and server reminders on |

## Run it

No build step. Open `index.html` in a browser, or serve the folder with any static server, e.g. `python3 -m http.server`.

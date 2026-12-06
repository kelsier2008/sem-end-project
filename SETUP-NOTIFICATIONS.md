# Turning on reminders (WhatsApp, browser push, in-app)

Everything on the website works without this. These steps connect the **server** that sends reminders.
Until they are done, Settings → Notifications says the reminder service isn't connected, and the bell
falls back to alerts worked out in the browser while the site is open.

## How it works

```
GitHub Actions (every 5 min) ──► POST /api/notify/dispatch   (Vercel function, protected by CRON_SECRET)
                                       │ reads notices + settings with the Firebase Admin SDK
                                       ├─► notifications/{id}   saved first (create-only, so no duplicates)
                                       ├─► browser push         web-push → the browser's push service
                                       └─► WhatsApp             Cloud API approved template message
```

* **Backend jobs, not browser timers.** Reminders are found and sent by the server job above.
* **No duplicates.** Every notification has an ID built from (person, notice, kind, deadline, lead time) and is
  written with Firestore `create()`, which fails if it exists. Overlapping or repeated runs cannot double-send.
  Retries are claimed with a lock inside a transaction.
* **Privacy.** A notice only ever creates notifications for its own author (`authorUid`). Push goes only to that
  person's registered browsers, WhatsApp only to that person's verified number. Firestore rules let you read only
  your own notifications, and nobody can create them from the browser.
* **Time zones.** Deadlines are stored as exact moments (UTC). Each person's browser time zone is saved with their
  settings, and message times are written in it.
* **Failures.** Temporary WhatsApp or push errors are retried up to 3 times (5, 10 minutes apart). Permanent ones are
  recorded on the notification. A number that isn't on WhatsApp switches WhatsApp reminders off and says why.
  Expired push subscriptions (HTTP 404/410) are deleted automatically.
* **Secrets stay on the server.** They live only in Vercel environment variables. The website receives just the
  public push key and yes/no flags from `/api/notify/config`.

## 1. Publish the new Firestore rules

Firebase console → Firestore Database → Rules → paste the whole of `firestore.rules` → Publish.

## 2. Server settings (Vercel → Project → Settings → Environment Variables)

| Name | What it is |
| --- | --- |
| `FIREBASE_SERVICE_ACCOUNT` | Firebase console → Project settings → Service accounts → Generate new private key. Paste the whole JSON (or its base64). **Keep it secret.** |
| `CRON_SECRET` | Any long random string (`openssl rand -hex 32`). |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Run `npx web-push generate-vapid-keys` once. |
| `VAPID_SUBJECT` | `mailto:you@example.com` |
| `WHATSAPP_TOKEN` | Permanent access token of a Meta System User (WhatsApp Cloud API). |
| `WHATSAPP_PHONE_NUMBER_ID` | From WhatsApp → API Setup in the Meta app. |
| `WHATSAPP_TEMPLATE_REMINDER` | Name of the approved reminder template (below). |
| `WHATSAPP_TEMPLATE_OTP` | Name of the approved verification-code template (below). |
| `WHATSAPP_TEMPLATE_LANG` | Template language code, default `en`. |
| `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | For the webhook (below). The verify token is any string you choose. |

Redeploy after saving. Push works with just the first six; WhatsApp is optional.

## 3. The scheduler

Vercel's free plan only allows daily cron jobs, so a GitHub workflow (`.github/workflows/reminders.yml`) calls the
endpoint every 5 minutes. In the GitHub repo → Settings → Secrets and variables → Actions add:

* `CRON_SECRET` the same value as in Vercel
* `SITE_URL` `https://deadlinedeck.vercel.app`

(On Vercel Pro you can use Vercel Cron instead.) Reminders arrive within about 5 minutes of their due time.

## 4. WhatsApp (official Cloud API)

You need a Meta Business account and a WhatsApp Business phone number. Reminders are sent outside the 24-hour
customer window, so WhatsApp only allows **pre-approved templates**. Create these in WhatsApp Manager → Message templates:

1. **Reminder** (category *Utility*), name e.g. `deadline_reminder`, body exactly:
   `Your deadline is coming soon! Your {{1}} is due on {{2}}. Don't forget to complete it on time!`
   ({{1}} = notice title, {{2}} = date and time in the person's time zone.)
2. **Verification code** (category *Authentication*), name e.g. `deadline_code`, with the *copy code* button.
   ({{1}} = the 6-digit code.)

Webhook (Meta app → WhatsApp → Configuration): callback URL `https://deadlinedeck.vercel.app/api/notify/whatsapp-webhook`,
verify token = `WHATSAPP_VERIFY_TOKEN`, subscribe to **messages**. The webhook only accepts requests signed with
`WHATSAPP_APP_SECRET`. It records delivery failures and handles **STOP** replies (turns reminders off for that number).

**Opt-in:** a person must (1) verify their number with a code sent over WhatsApp, then (2) tick the consent box and
turn reminders on. The time they agreed is stored (`whatsappConsentAt`) and the server refuses to send without it.
They can turn reminders off in Settings or reply STOP at any time.

## 5. Browser push

Nothing else to set up once the VAPID keys are in Vercel. The permission prompt appears only when someone turns on
*Browser notifications* in Settings (or follows the one-time suggestion after adding their first notice with a deadline).
On iPhone/iPad, push works only after the site is added to the Home Screen. When someone signs out, their browser is
removed from their account, so the next person using that browser never receives their reminders.

## Testing

```bash
npm install
npm test        # runs the reminder job and the security rules on the Firebase emulators (needs Java)
```

## Limits to know about

* The job scans notices whose deadline is within the next 7 days each run. That's fine for a class-sized app; for
  thousands of users, move to a per-user index or a queue.
* Vercel's free plan stops a function after about 10 seconds. If many users share a run, the remainder is picked up by
  the next run (unsent notifications are retried automatically).
* Old notification history is kept; add a clean-up job if you want to expire it.

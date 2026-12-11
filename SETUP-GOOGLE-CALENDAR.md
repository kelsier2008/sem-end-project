# Connecting Google Calendar

Once this is set up, each person can open **Settings → Google Calendar → Connect**. Their upcoming events
(next 90 days) then appear as notices in **Events**, are refreshed about every 5 minutes, and get the
person's normal reminders (browser push / WhatsApp, see `SETUP-NOTIFICATIONS.md`).

* **Read-only.** Only the `calendar.readonly` permission is requested. DeadlineDeck never changes a calendar.
* **Private.** Imported notices belong to the person who connected. The Google refresh token is encrypted and
  stored in `googleLinks/{uid}`, which the security rules close to every browser.
* **Disconnect** (Settings) revokes the token at Google and removes the imported notices.
* Events you decline, and cancelled events, are not imported. All-day events are set to 09:00 in the person's
  time zone. Imported notices can be marked complete, but not edited or deleted here.

## One-time setup (about 10 minutes)

1. Open https://console.cloud.google.com and pick the project **deadlinedeck-9d25f** (the same one Firebase uses).
2. **Enable the API:** APIs & Services → Library → search **Google Calendar API** → **Enable**.
3. **Consent screen:** APIs & Services → OAuth consent screen (or "Google Auth Platform").
   * User type **External**. App name `DeadlineDeck`, your email as support and developer contact.
   * Data Access / Scopes → add `https://www.googleapis.com/auth/calendar.readonly`.
   * Audience → keep **Testing** and add every Google account that should be able to connect under **Test users**.
4. **Create the key:** APIs & Services → Credentials → Create credentials → **OAuth client ID** →
   Application type **Web application**, name `DeadlineDeck web`.
   * Authorized redirect URI: `https://deadlinedeck.vercel.app/api/google/callback`
   * Create, then copy the **Client ID** and **Client secret**. Make a *new* client; don't reuse the
     "Web client (auto created by Google Service)" that Firebase sign-in uses.
5. **Vercel** → deadlinedeck → Settings → Environment Variables (Production), add:
   * `GOOGLE_CLIENT_ID`
   * `GOOGLE_CLIENT_SECRET`
6. **Redeploy** (Deployments → ⋯ → Redeploy).
7. Publish the updated `firestore.rules` (Firebase console → Firestore → Rules). This adds an explicit "closed
   to browsers" rule for `googleLinks`; it was already closed by default.

The GitHub reminder job (every 5 minutes) does the syncing, so nothing else is needed.

## Limits to know about

* **Testing mode:** only the test users you list can connect (up to 100), and Google expires their connection
  after **7 days**, so they have to press *Connect again* weekly. Settings shows that prompt automatically.
* **Anyone else / no weekly reconnect:** the app must pass Google's OAuth verification because
  `calendar.readonly` is a sensitive permission. That is a form plus a short demo video and can take days to
  weeks. Switch Audience to **In production** only after it is approved.
* Google shows an "unverified app" warning to test users. They choose Advanced → continue.

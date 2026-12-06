'use strict';
// The only code that talks to WhatsApp and to browser push services. Credentials come from
// environment variables and are never sent to the browser.
const webpush = require('web-push');

const graph = () => `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || 'v21.0'}`;
const waConfigured = () => !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_TEMPLATE_REMINDER);
const pushConfigured = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

// Meta error codes that are worth retrying (rate limits, temporary outages).
const TRANSIENT = new Set([1, 2, 4, 17, 341, 368, 80007, 130429, 131016, 131056, 133016]);

async function postTemplate(to, name, components) {
  if (!process.env.WHATSAPP_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID) {
    throw Object.assign(new Error('WhatsApp is not configured on the server.'), { permanent: true, code: 'not-configured' });
  }
  const res = await fetch(`${graph()}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', to: String(to).replace(/^\+/, ''), type: 'template',
      template: { name, language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'en' }, components },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = body.error && body.error.code;
    const transient = res.status >= 500 || res.status === 429 || TRANSIENT.has(code);
    throw Object.assign(new Error((body.error && body.error.message) || `WhatsApp error ${res.status}`), { permanent: !transient, code });
  }
  return { messageId: body.messages && body.messages[0] && body.messages[0].id };
}

const text = (t) => ({ type: 'text', text: t });

// Template body (submit this to Meta): "Your deadline is coming soon! Your {{1}} is due on {{2}}. Don't forget to complete it on time!"
const sendReminder = ({ to, title, when }) =>
  postTemplate(to, process.env.WHATSAPP_TEMPLATE_REMINDER, [{ type: 'body', parameters: [text(title), text(when)] }]);

// Authentication template: body {{1}} = the code, plus the "copy code" button.
const sendCode = (to, code) =>
  postTemplate(to, process.env.WHATSAPP_TEMPLATE_OTP, [
    { type: 'body', parameters: [text(code)] },
    { type: 'button', sub_type: 'url', index: '0', parameters: [text(code)] },
  ]);

let vapidReady = false;
function sendPush(subscription, payload) {
  if (!pushConfigured()) throw Object.assign(new Error('Push is not configured.'), { statusCode: 0 });
  if (!vapidReady) {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.com', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
    vapidReady = true;
  }
  return webpush.sendNotification(subscription, JSON.stringify(payload), { TTL: 3600, urgency: 'high' });
}

const sender = { push: sendPush, whatsapp: sendReminder };

module.exports = { sender, sendCode, sendPush, waConfigured, pushConfigured };

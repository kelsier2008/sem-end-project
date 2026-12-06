'use strict';
// Tells the website what the server can do. Contains only public information (the VAPID
// public key is meant to be public) and yes/no flags, never a secret.
const { json, handler } = require('../_lib/firebase');
const { waConfigured, pushConfigured } = require('../_lib/senders');

module.exports = handler(['GET'], async (req, res) => {
  json(res, 200, {
    server: true,
    push: pushConfigured(),
    vapidPublicKey: pushConfigured() ? process.env.VAPID_PUBLIC_KEY : null,
    whatsapp: waConfigured() && !!process.env.WHATSAPP_TEMPLATE_OTP,
  });
});

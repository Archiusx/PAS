const crypto = require('crypto'), {cookie, redirectUri} = require('../_session');
module.exports = (req, res) => {
  if (!process.env.GOOGLE_CLIENT_ID) return res.status(500).send('GOOGLE_CLIENT_ID is not set.');
  const state = crypto.randomBytes(16).toString('hex');   // stops forged logins (CSRF)
  const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri(req), response_type: 'code',
    scope: 'https://www.googleapis.com/auth/classroom.courses.readonly', state, prompt: 'select_account'
  });
  res.setHeader('Set-Cookie', cookie('g_state', state, 600));
  res.redirect(302, url);
};

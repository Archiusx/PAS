const {seal, getCookie, cookie, redirectUri} = require('../../_session');
module.exports = async (req, res) => {
  const back = error => res.redirect(302, '/classroom.html' + (error ? '?error=' + encodeURIComponent(error) : ''));
  try {
    const {code, state, error} = req.query;
    if (error) return back(error);
    if (!code || !state || state !== getCookie(req, 'g_state')) return back('Login expired. Try again.');
    const r = await fetch('https://oauth2.googleapis.com/token', {method: 'POST', body: new URLSearchParams({
      code, client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri(req), grant_type: 'authorization_code'
    })});
    const t = await r.json();
    if (!r.ok) return back(t.error_description || t.error);
    const age = t.expires_in - 60;
    res.setHeader('Set-Cookie', [cookie('g_session', seal({token: t.access_token, exp: Date.now() + age*1000}), age), cookie('g_state', '', 0)]);
    back();
  } catch (e) { console.error(e); back('Login failed. Check the Vercel logs.'); }
};

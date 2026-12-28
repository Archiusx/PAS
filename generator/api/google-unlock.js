// Unlock without scanning: needs the host key AND a Google account listed in ALLOWED_EMAILS.
const crypto = require('crypto'), {redis, sha, limited} = require('./_redis');
const API_KEY = 'AIzaSyCjPu3W9L0rSXXf3aVCzmx9fJ9n9HP9K3s';   // public Firebase web key
module.exports = async (req, res) => {
  const fail = (s, error) => res.status(s).json({error});
  try {
    if (req.method !== 'POST') return fail(405, 'POST only');
    if (await limited(req, 'gunlock', 8)) return fail(429, 'Too many tries. Wait a minute.');
    const HOST = process.env.HOST_KEY;
    const allowed = String(process.env.ALLOWED_EMAILS || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
    if (!HOST || !allowed.length) return fail(500, 'Set HOST_KEY and ALLOWED_EMAILS in Vercel.');
    if (sha(req.headers['x-host-key']) !== sha(HOST)) return fail(401, 'Wrong host key.');
    // Google checks the ID token and returns the account it belongs to
    const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + API_KEY,
      {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({idToken: String(req.body?.idToken || '')})});
    const user = r.ok && (await r.json()).users?.[0];
    const google = user && user.providerUserInfo?.find(p => p.providerId === 'google.com');
    const email = String(google?.email || '').toLowerCase();
    if (!user || !user.emailVerified || !email || email !== String(user.email).toLowerCase() || !allowed.includes(email))
      return fail(403, 'This Google account is not allowed.');
    const url = (process.env.DECODER_URL || await redis('GET', 'decoder:url') || '').replace(/\/$/, '');
    if (!url) return fail(500, 'Set DECODER_URL in Vercel.');
    const token = crypto.randomBytes(32).toString('hex');
    await redis('SET', 'sess:' + sha(token), sha(token), 'EX', 2592000);
    res.json({token, url});
  } catch (e) { console.error(e); fail(500, 'Server error.'); }
};

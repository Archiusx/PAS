const crypto = require('crypto');
const key = () => {
  if (!process.env.AUTH_SECRET) throw new Error('AUTH_SECRET is not set.');
  return crypto.createHash('sha256').update(process.env.AUTH_SECRET).digest();
};
exports.seal = data => {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(data)), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url');
};
exports.open = text => {
  try {
    const b = Buffer.from(text, 'base64url'), d = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0,12), {authTagLength:16});
    d.setAuthTag(b.subarray(12,28));
    const data = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]));
    return data.exp > Date.now() ? data : null;
  } catch { return null; }
};
exports.getCookie = (req, name) => (req.headers.cookie || '').split('; ').find(c => c.startsWith(name + '='))?.slice(name.length + 1);
exports.cookie = (name, value, maxAge) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
// must match the redirect URI in Google Cloud exactly
exports.redirectUri = req => `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || req.headers.host}/api/auth/callback/google`;

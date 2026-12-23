// run once: node new-secret.js
const s = [...require('crypto').randomBytes(32)].map(b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[b & 31]).join('');
console.log('TOTP_SECRET=' + s);

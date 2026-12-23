const E = process.env, crypto = require('crypto');
exports.redis = async (...cmd) => {
  const r = await fetch(E.UPSTASH_REDIS_REST_URL || E.KV_REST_API_URL, {method:'POST',
    headers:{authorization:'Bearer ' + (E.UPSTASH_REDIS_REST_TOKEN || E.KV_REST_API_TOKEN)}, body:JSON.stringify(cmd)});
  const j = await r.json(); if (j.error) throw new Error(j.error); return j.result;
};
exports.sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
exports.limited = async (req, name, max) => {
  const k = `rl:${name}:${String(req.headers['x-forwarded-for']).split(',')[0]}`;
  const n = await exports.redis('INCR', k); if (n === 1) await exports.redis('EXPIRE', k, 60);
  return n > max;
};

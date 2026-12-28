// ICube's Groq proxy, limited to unlocked PAS sessions. Needs GROQ_API_KEY.
const {redis, sha, limited} = require('./_redis'), ai = require('./_ai');
module.exports = async (req, res) => {
  try {
    if (!await redis('GET', 'sess:' + sha(req.headers['x-session']))) return res.status(401).json({error:'Locked. Scan a new code.'});
    if (await limited(req, 'ai', 20)) return res.status(429).json({error:'Too many AI requests. Wait a minute.'});
    return await ai(req, res);
  } catch (e) { console.error(e); res.status(500).json({error:'AI request failed.'}); }
};

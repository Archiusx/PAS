const crypto = require('crypto'), {redis, sha, limited} = require('./_redis');
module.exports = async (req,res) => {
  const watch = req.headers['x-watch'];
  if (req.method === 'POST' && watch) {   // the screen showing the code asks: has the phone unlocked yet?
    const v = await redis('GETDEL', 'link:' + sha(watch));
    return res.json(v ? JSON.parse(v) : {});
  }
  const HOST = process.env.HOST_KEY;
  if (req.method !== 'POST' || !HOST) return res.status(400).json({error:'HOST_KEY is not set'});
  if (await limited(req,'host',10)) return res.status(429).json({error:'Wait a minute.'});
  if (sha(req.headers['x-host-key']) !== sha(HOST)) return res.status(401).json({error:'Wrong host key.'});
  const pin = String(crypto.randomInt(10000)).padStart(4,'0'), key = crypto.randomBytes(16).toString('hex'), wait = crypto.randomBytes(32).toString('hex');
  await redis('SET', 'code:' + sha(pin+key), sha(wait), 'EX', 60);
  res.json({pin, key, watch: wait});
};

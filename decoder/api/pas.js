const crypto = require('crypto'), {redis, sha, limited} = require('./_redis');
const E = process.env;
const SB = (E.SUPABASE_URL || 'https://wbwnhcbzuswdgkmukshl.supabase.co').replace(/\/$/,'') + '/storage/v1';
const BUCKET = E.SUPABASE_BUCKET || 'storage_bucket', PART = 9*1024*1024, MAX = 100*1024*1024;
const path = (f,i) => `pas/${f.id}.${i}`;
const ids = f => Array.from({length:f.parts}, (_,i) => path(f,i));
// server-side only: the secret key never reaches the browser, so the bucket stays private with no policies
async function storage(method, route, body) {
  // tolerate the older name, stray spaces or quotes; on failure say what this deployment can see (names only)
  let key = String(Object.entries(E).find(([k,v]) => /^SUPABASE_(SECRET|SERVICE_ROLE)_KEY$/i.test(k.trim()) && v.trim())?.[1] || '').trim().replace(/^["']|["']$/g,'');
  if (!key) key = await redis('GET', 'cfg:supabase') || '';   // pasted in the app
  if (!key || key.startsWith('sb_publishable_')) {
    const seen = Object.keys(E).filter(k => /supabase/i.test(k)).map(k => JSON.stringify(k)).join(', ') || 'none';
    throw Object.assign(new Error((key ? 'The Supabase key is the publishable one; use the sb_secret_ key.' : 'SUPABASE_SECRET_KEY is not set.') +
      ` Deployment: ${E.VERCEL_PROJECT_PRODUCTION_URL || 'unknown'} (${E.VERCEL_ENV || 'unknown'}). Supabase variables seen: ${seen}.`), {shown:true});
  }
  const r = await fetch(SB + route, {method, headers:{apikey:key, authorization:'Bearer '+key, 'content-type':'application/json'}, body: JSON.stringify(body || {})});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error('Supabase: ' + (j.message || j.error || r.status)), {shown:true});
  return j;
}
// Tigris (S3 compatible): presigned URLs (SigV4). Used for new uploads once the TIGRIS_* variables are set.
const useTigris = () => !!(E.TIGRIS_ACCESS_KEY_ID && E.TIGRIS_SECRET_ACCESS_KEY && E.TIGRIS_BUCKET);
function tigris(method, key, expires = 600, now = new Date()) {
  const [id, secret, bucket] = [E.TIGRIS_ACCESS_KEY_ID, E.TIGRIS_SECRET_ACCESS_KEY, E.TIGRIS_BUCKET].map(v => String(v).trim());
  const host = `${bucket}.t3.storage.dev`, date = now.toISOString().replace(/[-:]|\.\d{3}/g,''), scope = `${date.slice(0,8)}/auto/s3/aws4_request`;
  const query = Object.entries({'X-Amz-Algorithm':'AWS4-HMAC-SHA256', 'X-Amz-Credential':`${id}/${scope}`, 'X-Amz-Date':date, 'X-Amz-Expires':expires, 'X-Amz-SignedHeaders':'host'})
    .map(([k,v]) => k + '=' + encodeURIComponent(v)).join('&');
  const hash = x => crypto.createHash('sha256').update(x).digest('hex'), mac = (k,x) => crypto.createHmac('sha256',k).update(x).digest();
  const request = [method, '/' + key, query, 'host:' + host, '', 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const signing = [date.slice(0,8), 'auto', 's3', 'aws4_request'].reduce(mac, 'AWS4' + secret);
  const signature = mac(signing, ['AWS4-HMAC-SHA256', date, scope, hash(request)].join('\n')).toString('hex');
  return `https://${host}/${key}?${query}&X-Amz-Signature=${signature}`;
}
// lets the browser at this origin upload to the bucket (CORS), so nothing has to be set by hand
async function allowOrigin(origin) {
  const [id, secret, bucket] = [E.TIGRIS_ACCESS_KEY_ID, E.TIGRIS_SECRET_ACCESS_KEY, E.TIGRIS_BUCKET].map(v => String(v).trim());
  const host = `${bucket}.t3.storage.dev`, date = new Date().toISOString().replace(/[-:]|\.\d{3}/g,''), scope = `${date.slice(0,8)}/auto/s3/aws4_request`;
  const body = `<CORSConfiguration><CORSRule><AllowedOrigin>${origin}</AllowedOrigin><AllowedMethod>GET</AllowedMethod><AllowedMethod>PUT</AllowedMethod><AllowedMethod>HEAD</AllowedMethod><AllowedHeader>*</AllowedHeader></CORSRule></CORSConfiguration>`;
  const hash = x => crypto.createHash('sha256').update(x).digest('hex'), mac = (k,x) => crypto.createHmac('sha256',k).update(x).digest();
  const md5 = crypto.createHash('md5').update(body).digest('base64'), signed = 'content-md5;host;x-amz-content-sha256;x-amz-date';
  const request = ['PUT', '/', 'cors=', 'content-md5:' + md5, 'host:' + host, 'x-amz-content-sha256:' + hash(body), 'x-amz-date:' + date, '', signed, hash(body)].join('\n');
  const signing = [date.slice(0,8), 'auto', 's3', 'aws4_request'].reduce(mac, 'AWS4' + secret);
  const signature = mac(signing, ['AWS4-HMAC-SHA256', date, scope, hash(request)].join('\n')).toString('hex');
  const r = await fetch(`https://${host}/?cors`, {method: 'PUT', body, headers: {'content-md5': md5, 'x-amz-content-sha256': hash(body), 'x-amz-date': date,
    authorization: `AWS4-HMAC-SHA256 Credential=${id}/${scope}, SignedHeaders=${signed}, Signature=${signature}`}});
  if (!r.ok) throw new Error('Tigris CORS: ' + r.status + ' ' + await r.text());
}
// Files uploaded before the move: copied from Cloudinary to Supabase the first time they are opened.
// Needs the old CLOUDINARY_* variables to stay set until every old file has been opened once.
async function migrate(f) {
  const cu = E.CLOUDINARY_URL && new URL(E.CLOUDINARY_URL);
  const cloud = E.CLOUDINARY_CLOUD_NAME || cu?.hostname, secret = E.CLOUDINARY_API_SECRET || cu?.password;
  for (const x of ids(f)) {
    const there = await storage('POST', `/object/sign/${BUCKET}/${x}`, {expiresIn:60}).catch(() => null);
    if (there) continue;
    const sig = secret && crypto.createHash('sha1').update(x + secret).digest('base64url').slice(0,8);
    const r = sig && await fetch(`https://res.cloudinary.com/${cloud}/raw/authenticated/s--${sig}--/v1/${x}`);
    if (!r?.ok) throw Object.assign(new Error('This old file could not be read from Cloudinary.'), {shown:true});
    const up = await storage('POST', `/object/upload/sign/${BUCKET}/${x}`);
    const put = await fetch(SB + up.url, {method:'PUT', headers:{'content-type':'application/octet-stream'}, body: Buffer.from(await r.arrayBuffer())});
    if (!put.ok) throw Object.assign(new Error('Could not copy the old file to Supabase.'), {shown:true});
  }
  await redis('HSET','files',f.id,JSON.stringify({...f, sb: true}));
}
// Google Authenticator (TOTP, RFC 6238): returns the matching 30 s step, or null
function totpStep(secret32, code, t = Date.now()) {
  const bits = [...secret32.toUpperCase().replace(/[^A-Z2-7]/g,'')]
    .map(c => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5,'0')).join('');
  const key = Buffer.from((bits.match(/.{8}/g) || []).map(x => parseInt(x,2)));
  for (const d of [0,-1,1]) {
    const step = Math.floor(t/30000) + d, msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
    const h = crypto.createHmac('sha1', key).update(msg).digest(), o = h[19] & 15;
    if (String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6,'0') === String(code)) return step;
  }
  return null;
}
const clean = n => String(n || '').replace(/[\\/\x00-\x1f]/g,'_').slice(0,120);
const get = async (hash,id) => JSON.parse(await redis('HGET', hash, String(id)) || 'null');

module.exports = async (req,res) => {
  const fail = (s,error) => res.status(s).json({error});
  try {
    if (req.method !== 'POST') return fail(405,'POST only');
    const b = req.body || {};
    if (b.action === 'setup') {          // one-time Authenticator setup; a new TOTP_SECRET allows it again
      if (await limited(req,'setup',5)) return fail(429,'Too many tries. Wait a minute.');
      if (!E.TOTP_SECRET) return fail(500,'TOTP_SECRET is not set.');
      if (!await redis('SET','setup:'+sha(E.TOTP_SECRET),1,'NX')) return fail(403,'Authenticator setup was already used.');
      return res.json({url:`otpauth://totp/PAS?secret=${E.TOTP_SECRET.replace(/[^A-Za-z2-7]/g,'')}&issuer=PAS`});
    }
    if (b.action === 'unlock') {
      if (await limited(req,'unlock',8)) return fail(429,'Too many tries. Wait a minute.');
      if (!E.TOTP_SECRET) return fail(500,'TOTP_SECRET is not set.');
      if (Number(await redis('GET','totpfail')) >= 20) return fail(429,'Too many wrong codes. Wait 10 minutes.');
      const step = totpStep(E.TOTP_SECRET, b.otp);
      if (step === null) {               // checked first, so a typo doesn't use up the scanned code
        if (await redis('INCR','totpfail') === 1) await redis('EXPIRE','totpfail',600);
        return fail(403,'Wrong authenticator code.');
      }
      const screen = await redis('GETDEL', 'code:' + sha(String(b.pin)+b.key));
      if (!screen) return fail(401,'Code expired or already used.');
      if (!await redis('SET','totp:'+step,1,'EX',120,'NX')) return fail(403,'Authenticator code already used. Wait for the next one.');
      const token = crypto.randomBytes(32).toString('hex');
      const other = crypto.randomBytes(32).toString('hex');   // second session, for the screen that showed the code
      await redis('SET', 'sess:' + sha(token), sha(other), 'EX', 2592000);
      await redis('SET', 'sess:' + sha(other), sha(token), 'EX', 2592000);
      await redis('SET', 'link:' + screen, JSON.stringify({token: other, url: 'https://' + req.headers.host}), 'EX', 60);
      await redis('SET', 'decoder:url', 'https://' + req.headers.host);   // lets the generator find this site
      return res.json({token});
    }
    if (b.action === 'hostlogin') {      // no scanning: host key AND authenticator code
      if (await limited(req,'hostlogin',8)) return fail(429,'Too many tries. Wait a minute.');
      if (!E.TOTP_SECRET || !E.HOST_KEY) return fail(500,'Set HOST_KEY and TOTP_SECRET in Vercel (decoder).');
      if (Number(await redis('GET','totpfail')) >= 20) return fail(429,'Too many wrong codes. Wait 10 minutes.');
      const step = sha(b.host) === sha(E.HOST_KEY) ? totpStep(E.TOTP_SECRET, b.otp) : null;
      if (step === null) {
        if (await redis('INCR','totpfail') === 1) await redis('EXPIRE','totpfail',600);
        return fail(403,'Wrong host key or authenticator code.');
      }
      if (!await redis('SET','totp:'+step,1,'EX',120,'NX')) return fail(403,'Authenticator code already used. Wait for the next one.');
      const token = crypto.randomBytes(32).toString('hex');
      await redis('SET', 'sess:' + sha(token), sha(token), 'EX', 2592000);
      return res.json({token});
    }
    // Passkeys (WebAuthn): only these accounts; a passkey can be added only from an unlocked session
    const EMAILS = ['class11art@gmail.com', 'co.2024.prdeshkar@bitwardha.ac.in'];
    if (b.action === 'pkchallenge') {
      if (await limited(req,'pkchallenge',20)) return fail(429,'Too many tries. Wait a minute.');
      const challenge = crypto.randomBytes(32).toString('base64url');
      await redis('SET','pkc:'+challenge,1,'EX',120);
      return res.json({challenge, ready: (await redis('HVALS','passkeys') || []).length > 0});
    }
    const client = async type => {      // checks the browser's signed statement; the challenge works once
      const raw = Buffer.from(String(b.client), 'base64url'), c = JSON.parse(raw), u = new URL(c.origin);
      const ok = c.type === type && u.host === req.headers.host && (u.protocol === 'https:' || u.hostname === 'localhost') && await redis('GETDEL','pkc:'+c.challenge);
      return ok ? {raw, rp: u.hostname} : null;
    };
    const checkData = (d, rp) => d.length >= 37 && d.subarray(0,32).equals(crypto.createHash('sha256').update(rp).digest()) && (d[32] & 5) === 5;   // user present + verified
    if (b.action === 'pklogin') {
      if (await limited(req,'pklogin',8)) return fail(429,'Too many tries. Wait a minute.');
      const k = await get('passkeys', b.id), c = k && await client('webauthn.get'), data = Buffer.from(String(b.data), 'base64url');
      const good = c && EMAILS.includes(k.email) && checkData(data, c.rp) && crypto.verify('sha256',
        Buffer.concat([data, crypto.createHash('sha256').update(c.raw).digest()]),
        crypto.createPublicKey({key: Buffer.from(k.key,'base64url'), format:'der', type:'spki'}), Buffer.from(String(b.sig),'base64url'));
      if (!good) return fail(403,'Passkey not accepted.');
      const token = crypto.randomBytes(32).toString('hex');
      await redis('SET', 'sess:' + sha(token), sha(token), 'EX', 2592000);
      return res.json({token, email: k.email});
    }
    // Admin key: set from an unlocked session, stored only as a salted scrypt hash
    const stretch = (k, salt) => crypto.scryptSync(String(k), salt, 32).toString('hex');
    if (b.action === 'keylogin') {
      if (await limited(req,'keylogin',5)) return fail(429,'Too many tries. Wait a minute.');
      if (Number(await redis('GET','keyfail')) >= 20) return fail(429,'Too many wrong keys. Wait 10 minutes.');
      const k = await get('admin','key');
      if (!k || stretch(b.key, k.salt) !== k.hash) {
        if (await redis('INCR','keyfail') === 1) await redis('EXPIRE','keyfail',600);
        return fail(403,'Wrong admin key.');
      }
      const token = crypto.randomBytes(32).toString('hex');
      await redis('SET', 'sess:' + sha(token), sha(token), 'EX', 2592000);
      return res.json({token});
    }
    if (b.action === 'codelogin') {      // Authenticator code alone: at most 10 wrong codes a day, or 6 digits could be guessed
      if (await limited(req,'codelogin',5)) return fail(429,'Too many tries. Wait a minute.');
      if (!E.TOTP_SECRET) return fail(500,'Set TOTP_SECRET in Vercel (decoder).');
      if (Number(await redis('GET','codefail')) >= 10) return fail(429,'Too many wrong codes. Locked for up to 24 hours.');
      const step = totpStep(E.TOTP_SECRET, b.otp);
      if (step === null) {
        if (await redis('INCR','codefail') === 1) await redis('EXPIRE','codefail',86400);
        return fail(403,'Wrong code.');
      }
      if (!await redis('SET','totp:'+step,1,'EX',120,'NX')) return fail(403,'Code already used. Wait for the next one.');
      const token = crypto.randomBytes(32).toString('hex');
      await redis('SET', 'sess:' + sha(token), sha(token), 'EX', 2592000);
      return res.json({token});
    }
    const sess = 'sess:' + sha(req.headers['x-session']);
    const pair = await redis('GET', sess);
    if (!pair) return fail(401,'Locked. Scan a new code.');
    if (b.action !== 'lock') for (const k of [sess, 'sess:' + pair]) await redis('EXPIRE', k, 2592000);   // stays open while in use
    if (b.action === 'lock') { await redis('DEL', sess, 'sess:' + pair); return res.json({}); }
    if (b.action === 'pkadd') {
      const email = String(b.email || '').trim().toLowerCase();
      if (!EMAILS.includes(email)) return fail(403,'This account is not allowed.');
      const c = await client('webauthn.create');
      if (!c || !checkData(Buffer.from(String(b.data),'base64url'), c.rp)) return fail(400,'Passkey could not be verified.');
      crypto.createPublicKey({key: Buffer.from(String(b.key),'base64url'), format:'der', type:'spki'});   // throws if invalid
      await redis('HSET','passkeys',String(b.id),JSON.stringify({email, key: b.key}));
      return res.json({});
    }
    if (b.action === 'setadmin') {
      if (String(b.key || '').length < 12) return fail(400,'Admin key needs at least 12 characters.');
      const salt = crypto.randomBytes(16).toString('hex');
      await redis('HSET','admin','key',JSON.stringify({salt, hash: stretch(b.key, salt)}));
      return res.json({});
    }
    if (b.action === 'noteget') return res.json(await require('./_notes').get());
    if (b.action === 'noteset') return res.json(await require('./_notes').set(b.name, b.text));
    if (b.action === 'textlist') return res.json(await require('./_notes').list((await redis('HKEYS','files'))));
    if (b.action === 'textset') {
      if (!String(b.id).startsWith('p_') && !await get('files', b.id)) return fail(404,'File not found.');
      return res.json(await require('./_notes').put(b.id, b.name, b.path, b.text));
    }
    if (b.action === 'textdel' && String(b.id).startsWith('p_')) return res.json(await require('./_notes').del(b.id));
    if (b.action === 'list') {
      const all = await redis('HVALS','files');
      return res.json({files: all.map(JSON.parse).sort((x,y) => y.at - x.at)});
    }
    if (b.action === 'links') return res.json({links: [
      {name: 'DL Unit 1_Part1.pdf', url: 'https://drive.google.com/file/d/1yzNWC6hx1ckeSa0IfSI46ZsFcECZqZ0-/view?usp=drivesdk'}
    ]});
    const dir = String(b.dir || '');      // '' is the top folder
    if (['start','mkdir','move'].includes(b.action) && dir && !(await get('files',dir))?.folder) return fail(400,'Folder not found.');
    if (b.action === 'mkdir') {
      if (!clean(b.name)) return fail(400,'Enter a folder name.');
      const f = {id: crypto.randomBytes(12).toString('hex'), name: clean(b.name), dir, folder: true, size: 0, parts: 0, at: Date.now()};
      await redis('HSET','files',f.id,JSON.stringify(f)); return res.json({});
    }
    if (b.action === 'start') {
      const size = Number(b.size), name = clean(b.name);
      if (!name || !(size > 0 && size <= MAX)) return fail(400,'Files must be between 1 byte and 100 MB.');
      if (!useTigris()) return fail(500,'Set TIGRIS_ACCESS_KEY_ID, TIGRIS_SECRET_ACCESS_KEY and TIGRIS_BUCKET in Vercel.');
      const f = {sb: true, tg: true, id: crypto.randomBytes(12).toString('hex'), name, dir, size, parts: Math.ceil(size/PART), at: Date.now()};
      await redis('HSET','pending',f.id,JSON.stringify(f));
      const origin = req.headers.origin;
      if (/^https:\/\/[a-z0-9.-]+$/i.test(origin || '') && !await redis('GET', 'cors:' + origin))
        await allowOrigin(origin).then(() => redis('SET', 'cors:' + origin, '1', 'EX', 86400)).catch(e => console.error(e.message));
      const uploads = [];
      for (const x of ids(f)) uploads.push(f.tg ? tigris('PUT', x) : SB + (await storage('POST', `/object/upload/sign/${BUCKET}/${x}`)).url);
      return res.json({id: f.id, part: PART, uploads});
    }
    const done = await get('files', b.id), f = done || await get('pending', b.id);
    if (!f) return fail(404,'File not found.');
    if (b.action === 'finish') {
      await redis('HSET','files',f.id,JSON.stringify(f)); await redis('HDEL','pending',f.id);
    } else if (b.action === 'urls' && done) {
      if (f.tg) return res.json({urls: ids(f).map(x => tigris('GET', x))});
      if (!f.sb) await migrate(f);
      const urls = [];
      for (const x of ids(f)) urls.push(SB + (await storage('POST', `/object/sign/${BUCKET}/${x}`, {expiresIn:600})).signedURL);
      return res.json({urls});
    }
    else if (b.action === 'rename' && done && clean(b.name)) {
      await redis('HSET','files',f.id,JSON.stringify({...f, name: clean(b.name)}));
    } else if (b.action === 'move' && done) {
      for (let p = dir; p; p = (await get('files',p))?.dir)
        if (p === f.id) return fail(400,"A folder can't go inside itself.");
      await redis('HSET','files',f.id,JSON.stringify({...f, dir}));
    } else if (b.action === 'delete') {
      if (f.folder && (await redis('HVALS','files')).some(x => JSON.parse(x).dir === f.id)) return fail(409,'Folder is not empty.');
      if (f.tg) for (const x of ids(f)) {
        const r = await fetch(tigris('DELETE', x), {method:'DELETE'});
        if (!r.ok && r.status !== 404) throw Object.assign(new Error('Tigris: ' + r.status), {shown:true});
      }
      else await storage('DELETE', `/object/${BUCKET}`, {prefixes: ids(f)});
      await redis('HDEL','files',f.id); await redis('HDEL','pending',f.id);
    } else return fail(400,'Unknown request.');
    res.json({});
  } catch (e) { console.error(e); fail(500, e.shown ? e.message : 'Server error. Check the environment variables.'); }
};
module.exports.totpStep = totpStep;
module.exports.tigris = tigris;

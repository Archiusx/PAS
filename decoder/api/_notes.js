// Note text lives in Firestore doc pasNotes/main. Needs FIREBASE_SERVICE_ACCOUNT (service account JSON) in Vercel.
const crypto = require('crypto');
let cache;
async function token(sa) {
  if (cache && cache.exp > Date.now()) return cache.t;
  const b = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
  const head = b({alg: 'RS256', typ: 'JWT'}) + '.' + b({iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600});
  const jwt = head + '.' + crypto.sign('RSA-SHA256', Buffer.from(head), sa.private_key).toString('base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {method: 'POST', body: new URLSearchParams({grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt})});
  if (!r.ok) throw new Error('Firebase sign-in failed.');
  cache = {t: (await r.json()).access_token, exp: Date.now() + 3000000};
  return cache.t;
}
async function doc(init = {}, rel = 'pasNotes/main') {
  const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  const url = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/${rel}`;
  const r = await fetch(url, {...init, headers: {authorization: 'Bearer ' + await token(sa), 'content-type': 'application/json'}});
  if (r.status === 404 && !init.method) return {};
  if (!r.ok) throw new Error('Firestore error ' + r.status);
  return r.json();
}
exports.get = async () => { const f = (await doc()).fields || {}; return {name: f.name?.stringValue || '', text: f.text?.stringValue || ''}; };
exports.set = async (name, text) => {
  await doc({method: 'PATCH', body: JSON.stringify({fields: {name: {stringValue: String(name || '').slice(0, 200)}, text: {stringValue: String(text || '').slice(0, 200000)}}})});
  return {};
};

// pasText/{fileId}: text of each file with its folder path
const str = v => ({stringValue: String(v || '')});
exports.put = async (id, name, path, text) => {
  await doc({method: 'PATCH', body: JSON.stringify({fields: {name: str(name), path: str(path), text: str(String(text || '').slice(0, 250000))}})}, 'pasText/' + encodeURIComponent(id));
  return {};
};
// returns {id: path} of synced files and removes docs of deleted files
exports.list = async ids => {
  const live = new Set(ids), seen = {};
  let page = '';
  do {
    const r = await doc({}, 'pasText?pageSize=300&mask.fieldPaths=path' + page);
    for (const d of r.documents || []) {
      const id = d.name.split('/').pop();
      if (live.has(id)) seen[id] = d.fields?.path?.stringValue || '';
      else await doc({method: 'DELETE'}, 'pasText/' + id);
    }
    page = r.nextPageToken ? '&pageToken=' + encodeURIComponent(r.nextPageToken) : '';
  } while (page);
  return {seen};
};

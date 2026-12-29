// Note text lives in Firestore. The server signs in as its own Firebase user; no new env variable needed.
const crypto = require('crypto');
const KEY = 'AIzaSyCjPu3W9L0rSXXf3aVCzmx9fJ9n9HP9K3s', EMAIL = 'pas-server@cyintel-cb4c9.firebaseapp.com';
let cache;
async function token() {
  if (cache && cache.exp > Date.now()) return cache.t;
  const secret = process.env.AUTH_SECRET || process.env.HOST_KEY || process.env.TOTP_SECRET;
  if (!secret) throw new Error('No server secret set.');
  const password = crypto.createHmac('sha256', secret).update('pas-firestore').digest('base64url');
  const call = kind => fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${kind}?key=${KEY}`,
    {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({email: EMAIL, password, returnSecureToken: true})});
  let r = await call('signInWithPassword');
  if (!r.ok) r = await call('signUp');   // first run creates the user
  const j = await r.json();
  if (!r.ok) throw new Error('Firebase sign-in failed: ' + j.error?.message);
  cache = {t: j.idToken, exp: Date.now() + 3000000};
  return cache.t;
}
async function doc(init = {}, rel = 'pasNotes/main') {
  const url = `https://firestore.googleapis.com/v1/projects/cyintel-cb4c9/databases/(default)/documents/${rel}`;
  const r = await fetch(url, {...init, headers: {authorization: 'Bearer ' + await token(), 'content-type': 'application/json'}});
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
      if (id.startsWith('p_')) continue;
      if (live.has(id)) seen[id] = d.fields?.path?.stringValue || '';
      else await doc({method: 'DELETE'}, 'pasText/' + id);
    }
    page = r.nextPageToken ? '&pageToken=' + encodeURIComponent(r.nextPageToken) : '';
  } while (page);
  return {seen};
};
exports.del = async id => { await doc({method: 'DELETE'}, 'pasText/' + encodeURIComponent(id)); return {}; };

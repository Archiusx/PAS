import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

// Firebase web config is meant to be public; access is controlled by Firebase settings and rules.
const auth = getAuth(initializeApp({
  apiKey: 'AIzaSyCjPu3W9L0rSXXf3aVCzmx9fJ9n9HP9K3s',
  authDomain: 'cyintel-cb4c9.firebaseapp.com',
  databaseURL: 'https://cyintel-cb4c9-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'cyintel-cb4c9',
  storageBucket: 'cyintel-cb4c9.firebasestorage.app',
  messagingSenderId: '1067686818980',
  appId: '1:1067686818980:web:fc491062474f1010b12231'
}));

const gs = document.getElementById('gs');
if (gs) {   // code screen: host key + Google opens the files without scanning
  const say = s => document.getElementById('msg').textContent = s;
  gs.disabled = false;
  gs.onclick = async () => {
    const hostKey = document.getElementById('hk').value;
    if (!hostKey) return say('Enter your host key first.');
    gs.disabled = true;
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({prompt: 'select_account'});
      const {user} = await signInWithPopup(auth, provider);
      say('Checking...');
      const r = await fetch('/api/google-unlock', {method: 'POST', headers: {'content-type': 'application/json', 'x-host-key': hostKey}, body: JSON.stringify({idToken: await user.getIdToken()})});
      const j = await r.json().catch(() => ({error: 'Server error.'}));
      await signOut(auth);   // don't leave Google signed in on a shared screen
      if (!r.ok) return say(j.error);
      location.href = j.url + '/#s=' + j.token;
    } catch (e) {
      if (e.code !== 'auth/popup-closed-by-user') say('Sign-in failed: ' + (e.code || e.message));
    } finally { gs.disabled = false; }
  };
} else {
const btn = document.body.appendChild(document.createElement('button'));
btn.style.cssText = 'position:fixed;right:16px;top:12px;z-index:10;padding:8px 18px;border:1px solid #dadce0;border-radius:99px;background:#fff;color:#202124;font:inherit;cursor:pointer';
btn.textContent = 'Sign in with Google';
btn.disabled = true;

onAuthStateChanged(auth, user => {
  btn.disabled = false;
  btn.textContent = user ? `Sign out (${user.displayName || user.email})` : 'Sign in with Google';
});

btn.onclick = async () => {
  try {
    if (auth.currentUser) await signOut(auth);
    else await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (e) {
    if (e.code !== 'auth/popup-closed-by-user') alert('Sign-in failed: ' + (e.code || e.message));
  }
};
}

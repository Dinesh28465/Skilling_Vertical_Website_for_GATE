/* GATE EC Hub: accounts (Google sign-in), saved progress and tester reports, using Firebase.
   Loaded by app.js only when FIREBASE_CONFIG is set in config.js. What each person can read or write
   is enforced by the Firestore security rules in /firebase/firestore.rules, not by this file. */
import { initializeApp } from '../vendor/firebase/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  onAuthStateChanged, signOut, connectAuthEmulator
} from '../vendor/firebase/firebase-auth.js';
import {
  getFirestore, doc, getDoc, setDoc, deleteDoc, collection, query, where, orderBy, limit,
  getDocs, updateDoc, writeBatch, serverTimestamp, connectFirestoreEmulator
} from '../vendor/firebase/firebase-firestore-lite.js';

const cfg = window.FIREBASE_CONFIG;
const app = initializeApp(cfg);
const auth = getAuth(app);
const db = getFirestore(app);

if (location.hostname === 'localhost' && new URLSearchParams(location.search).has('emulator')) {
  connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, 'localhost', 8080);
}

let user = null;
let admin = false;
let ready = false;
const listeners = new Set();

const state = () => ({
  ready,
  user: user && { uid: user.uid, name: user.displayName || '', email: user.email || '', photo: user.photoURL || '' },
  admin
});
const emit = () => listeners.forEach(f => { try { f(state()); } catch (e) { console.error(e); } });

getRedirectResult(auth).catch(() => {});
onAuthStateChanged(auth, async u => {
  user = u;
  admin = false;
  if (u && u.email) {
    try { admin = (await getDoc(doc(db, 'admins', u.email))).exists(); } catch (e) { admin = false; }
  }
  ready = true;
  emit();
});

function friendly(e) {
  const code = (e && e.code) || '';
  if (code.includes('popup-closed') || code.includes('cancelled-popup')) return 'Sign-in was closed before it finished.';
  if (code.includes('unauthorized-domain')) return 'This address is not allowed to sign in yet. Add it under Authentication → Settings → Authorized domains.';
  if (code.includes('network')) return 'No connection to the sign-in service. Check your internet and try again.';
  if (code.includes('permission-denied')) return 'That was refused by the security rules.';
  return 'Something went wrong. Please try again.';
}

window.GateCloud = {
  enabled: true,
  state,
  onChange(f) { listeners.add(f); f(state()); return () => listeners.delete(f); },
  friendly,

  async signIn() {
    const p = new GoogleAuthProvider();
    p.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(auth, p);
    } catch (e) {
      if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) {
        await signInWithRedirect(auth, p);
      } else {
        throw e;
      }
    }
  },
  signOut: () => signOut(auth),

  /* ---- progress ---- */
  async load() {
    if (!user) return null;
    const s = await getDoc(doc(db, 'users', user.uid));
    if (!s.exists()) return null;
    const d = s.data();
    return { done: d.done || {}, plan: d.plan || null, updatedAt: d.updatedAt ? d.updatedAt.toMillis() : 0 };
  },
  async save(done, plan) {
    if (!user) return false;
    await setDoc(doc(db, 'users', user.uid), { done: done || {}, plan: plan || null, updatedAt: serverTimestamp() });
    return true;
  },

  /* ---- reports ---- */
  async report({ category, page, message, device }) {
    if (!user) throw Object.assign(new Error('signed out'), { code: 'signed-out' });
    const ref = doc(collection(db, 'complaints'));
    const send = note => {
      const b = writeBatch(db);
      b.set(doc(db, 'limits', user.uid), { lastReport: serverTimestamp(), ...note });
      b.set(ref, {
        uid: user.uid, name: (user.displayName || '').slice(0, 120), email: user.email,
        category, page: (page || '').slice(0, 300), message, device: (device || '').slice(0, 200),
        status: 'open', reply: '', createdAt: serverTimestamp(), updatedAt: serverTimestamp()
      });
      return b.commit();
    };
    /* the note names the one report it allows. Rules published before 28 Dec 2026 don't know that field, so try
       once without it; the newer rules refuse that. Remove the second try once the new rules are published */
    try { await send({ reportId: ref.id }); } catch (e) { if (!/permission-denied/.test((e && e.code) || '')) throw e; await send({}); }
  },
  async myReports() {
    if (!user) return [];
    const snap = await getDocs(query(collection(db, 'complaints'), where('uid', '==', user.uid), limit(100)));
    return snap.docs.map(row).sort((a, b) => b.createdAt - a.createdAt);
  },
  async allReports() {
    if (!admin) return [];
    const snap = await getDocs(query(collection(db, 'complaints'), orderBy('createdAt', 'desc'), limit(300)));
    return snap.docs.map(row);
  },
  async answer(id, status, reply) {
    await updateDoc(doc(db, 'complaints', id), { status, reply, updatedAt: serverTimestamp() });
  },
  async deleteReport(id) { await deleteDoc(doc(db, 'complaints', id)); },

  /* ---- privacy ---- */
  async exportMine() {
    return { profile: state().user, progress: await this.load(), reports: await this.myReports() };
  },
  async deleteMine() {
    if (!user) return;
    const mine = await this.myReports();
    for (const r of mine) await deleteDoc(doc(db, 'complaints', r.id));
    await deleteDoc(doc(db, 'limits', user.uid)).catch(() => {});
    await deleteDoc(doc(db, 'users', user.uid));
  }
};

function row(d) {
  const x = d.data();
  return {
    id: d.id, uid: x.uid, name: x.name, email: x.email, category: x.category, page: x.page, message: x.message,
    device: x.device, status: x.status, reply: x.reply,
    createdAt: x.createdAt ? x.createdAt.toMillis() : 0, updatedAt: x.updatedAt ? x.updatedAt.toMillis() : 0
  };
}

window.dispatchEvent(new Event('gatecloud'));

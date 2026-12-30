import { firebaseConfig } from './firebase-config.js';
const V = '13.5.1';
export const cloud = !!firebaseConfig;
const KEY = 'tarih-takip';
const readLocal = () => {
  try { const d = JSON.parse(localStorage.getItem(KEY)); return { records: d?.records || {}, settings: d?.settings || {} }; }
  catch { return { records: {}, settings: {} }; }
};
export const localRecords = () => Object.values(readLocal().records);
export const clearLocal = () => localStorage.removeItem(KEY);

function localStore(cb) {
  let d = readLocal();
  const save = () => { localStorage.setItem(KEY, JSON.stringify(d)); cb.records(Object.values(d.records)); };
  cb.user({ local: true });
  cb.settings(d.settings);
  cb.records(Object.values(d.records));
  addEventListener('storage', e => { if (e.key === KEY) { d = readLocal(); cb.settings(d.settings); cb.records(Object.values(d.records)); } });
  return {
    async put(list) { list.forEach(r => d.records[r.id] = r); save(); },
    async remove(ids) { ids.forEach(i => delete d.records[i]); save(); },
    async settings(s) { d.settings = s; save(); cb.settings(s); }
  };
}

async function cloudStore(cb) {
  const u = m => `https://www.gstatic.com/firebasejs/${V}/firebase-${m}.js`;
  const [A, Au, F] = await Promise.all([import(u('app')), import(u('auth')), import(u('firestore'))]);
  const app = A.initializeApp(firebaseConfig), auth = Au.getAuth(app), db = F.getFirestore(app);
  auth.languageCode = 'tr';
  let uid = null, stops = [];
  const recs = () => F.collection(db, 'users', uid, 'records');
  Au.onAuthStateChanged(auth, user => {
    stops.forEach(f => f()); stops = [];
    uid = user?.uid || null;
    cb.user(user && { name: user.displayName || user.email, email: user.email });
    if (!uid) return;
    stops = [
      F.onSnapshot(F.doc(db, 'users', uid), s => cb.settings(s.data()?.settings || {}), cb.error),
      F.onSnapshot(recs(), s => cb.records(s.docs.map(d => ({ ...d.data(), id: d.id }))), cb.error)
    ];
  });
  // Firestore tek seferde en fazla 500 yazmaya izin verir.
  const batched = async (items, fn) => {
    for (let i = 0; i < items.length; i += 400) {
      const b = F.writeBatch(db); items.slice(i, i + 400).forEach(x => fn(b, x)); await b.commit();
    }
  };
  return {
    signIn: () => Au.signInWithPopup(auth, new Au.GoogleAuthProvider()),
    signOut: () => Au.signOut(auth),
    put: list => batched(list, (b, r) => b.set(F.doc(recs(), r.id), r)),
    remove: ids => batched(ids, (b, i) => b.delete(F.doc(recs(), i))),
    settings: s => F.setDoc(F.doc(db, 'users', uid), { settings: s })
  };
}
export const openStore = cb => cloud ? cloudStore(cb) : localStore(cb);

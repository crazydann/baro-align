// Rebuild with npm ci --ignore-scripts && npm run build from tools/firebase-sdk.
// Firestore Lite uses server reads and transactions. No local document cache or queued uploads.
export { initializeApp } from 'firebase/app';
export {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence, updateCurrentUser, browserPopupRedirectResolver,
  onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithCredential,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail, reload, getIdToken, signOut, connectAuthEmulator
} from 'firebase/auth';
export {
  getFirestore, connectFirestoreEmulator, doc, getDoc, serverTimestamp, runTransaction
} from 'firebase/firestore/lite';

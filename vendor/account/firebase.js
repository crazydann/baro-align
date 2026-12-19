// Load only when the user opens the account feature. Auth is shared with
// Golfer Maker. Only analytics choices are shared, workouts stay in Baro.
import {
  initializeApp, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence, updateCurrentUser,
  browserPopupRedirectResolver, onAuthStateChanged, GoogleAuthProvider, signInWithPopup,
  signInWithCredential, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendEmailVerification, sendPasswordResetEmail, reload, getIdToken, signOut,
  connectAuthEmulator, getFirestore, connectFirestoreEmulator,
  doc, getDoc, serverTimestamp, runTransaction
} from './firebase-sdk.js';

const APP = 'baro-align';
const error = code => Object.assign(new Error(code), { code });
const online = () => { if (navigator.onLine === false) throw error('records/offline'); };

// Whitelist public web options. Never accept an arbitrary auth handler, project,
// API host, custom token, or the Golfer Maker web app's ID.
function options(config, emulator) {
  const { projectId, apiKey, appId, authDomain } = config || {};
  if (emulator === true) {
    if (!['localhost', '127.0.0.1'].includes(location.hostname) ||
        projectId !== 'demo-golfer-maker' || apiKey !== 'demo-key') throw error('records/config');
    return { projectId, apiKey, appId: '1:123:web:baro' };
  }
  if (emulator !== false || projectId !== 'golfer-maker-mvp' ||
      authDomain !== 'golfer-maker-mvp.firebaseapp.com' ||
      typeof apiKey !== 'string' || !/^AIza[\w-]{35}$/.test(apiKey) ||
      typeof appId !== 'string' || !/^1:653777966785:web:[0-9a-f]{22}$/.test(appId) ||
      appId === '1:653777966785:web:0c493b67d5697e1055a640') throw error('records/config');
  return { projectId, apiKey, appId, authDomain };
}

let services;
function open(config, emulator) {
  const app = initializeApp(options(config, emulator), APP);
  if (!services) {
    // The popup resolver can preload Google's iframe on mobile. Supply it only
    // on a Google button click, never when checking the current session.
    const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
    auth.languageCode = 'ko';
    const db = getFirestore(app);
    if (emulator) {
      connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      connectFirestoreEmulator(db, '127.0.0.1', 8080);
    }
    services = { auth, db };
  }
  return services;
}

function checkPayload(payload, count) {
  if (!Number.isSafeInteger(count) || count < 1 || count > 20000 || typeof payload !== 'string' ||
      payload.length > 800000 || new TextEncoder().encode(payload).byteLength > 800000 ||
      !payload.startsWith('[{') || !payload.endsWith('}]')) throw error('records/invalid');
  let rows;
  try { rows = JSON.parse(payload); } catch { throw error('records/invalid'); }
  if (!Array.isArray(rows) || rows.length !== count ||
      !rows.every(r => r && typeof r === 'object' && !Array.isArray(r))) throw error('records/invalid');
}

function snapshot(snap) {
  if (!snap.exists()) return null;
  const { version, revision, count, payload, updatedAt } = snap.data();
  if (version !== 1 || !Number.isSafeInteger(revision) || revision < 1 ||
      typeof updatedAt?.toMillis !== 'function') throw error('records/invalid');
  checkPayload(payload, count);
  return { version, revision, count, payload, updatedAt: updatedAt.toMillis() };
}

const consentVersion = '20261219-pilot-v3';
function consentChoice({ golf, baro, link } = {}) {
  if (![golf, baro].every(level => level === 0 || level === 15) ||
      typeof link !== 'boolean' || (link && (golf !== 15 || baro !== 15))) throw error('consent/invalid');
  return { golf, baro, link };
}

function consentDates(choice, since) {
  const { golf, baro } = since ?? {};
  const valid = (level, start) => Number.isSafeInteger(start) && (level ? start > 0 : start === 0);
  if (!valid(choice.golf, golf) || !valid(choice.baro, baro)) throw error('consent/invalid');
  return { golf, baro };
}

function consentSnapshot(snap) {
  if (!snap.exists()) return null;
  const data = snap.data();
  const { version, revision, updatedAt } = data;
  if (!Number.isSafeInteger(revision) || revision < 1 ||
      typeof updatedAt?.toMillis !== 'function') throw error('consent/invalid');
  const time = Math.floor(updatedAt.toMillis());
  // Prior notices did not cover email IDs, or the notice screen, device
  // details, location and visible labels. Keep only the revision and receipt time.
  if (version === '20261216' || version === '20261216-pilot-v1' || version === '20261217-pilot-v2')
    return { golf: 0, baro: 0, link: false, revision, time, legacy: true };
  if (version !== consentVersion) throw error('consent/invalid');
  const choice = consentChoice(data);
  return { ...choice, revision, time, since: consentDates(choice, data.since) };
}

// No Firebase User, credential, token, document reference or raw server error
// is exposed to the page. ready resolves after the initial onUser notification.
export function connect(firebaseConfig, onUser, emulator = false) {
  const { auth, db } = open(firebaseConfig, emulator);
  let session, generation = 0, closed = false;
  const current = () => session && auth.currentUser === session.user ? { ...session.view } : null;
  // A linked Google identity can access the account even when its current
  // email is unverified. Never use a stale or unverified address for Analytics.
  function verifiedEmail(uid) {
    const view = current();
    const user = auth.currentUser;
    return view?.verified && view.uid === uid && user.uid === uid &&
      user.emailVerified === true && user.email === view.email ? user.email : null;
  }
  function ensure(user) {
    if (closed || !user || auth.currentUser !== user) throw error('records/identity');
  }

  // The token's actual sign-in provider matters when a user has linked several
  // identities. Ignore stale async results after a tab switches accounts.
  async function observe(user) {
    if (closed || user !== auth.currentUser) return;
    const ticket = ++generation;
    session = null;
    if (!user || user.isAnonymous) { onUser(null); return; }
    let verified = false;
    try {
      let token = await user.getIdTokenResult();
      if (ticket !== generation || user !== auth.currentUser) return;
      if (token.signInProvider === 'password' && user.emailVerified && !token.claims.email_verified) {
        token = await user.getIdTokenResult(true);
      }
      verified = token.signInProvider === 'google.com' ||
        (token.signInProvider === 'password' && user.emailVerified === true && token.claims.email_verified === true);
    } catch { /* A failed token refresh cannot grant document access. */ }
    if (ticket !== generation || user !== auth.currentUser) return;
    const view = { uid: user.uid, email: user.email || '', verified };
    session = { user, view };
    onUser({ ...view });
  }
  let initialized;
  const ready = new Promise(resolve => { initialized = resolve; });
  const stop = onAuthStateChanged(auth, async user => {
    await observe(user);
    if (user === auth.currentUser) initialized();
  });

  // Firestore Lite never queues writes offline. Each operation captures the
  // calling session and checks it again after reads, on transaction retries,
  // and before returning a result. Rules independently check the token and UID.
  async function access(uid, collection, operation) {
    const owner = session;
    function check() {
      online();
      ensure(owner?.user);
      if (session !== owner || !owner.view.verified || uid !== owner.view.uid ||
          !uid || uid.includes('/')) throw error('records/identity');
    }
    check();
    const ref = collection === 'analyticsConsents'
      ? doc(db, collection, uid) : doc(db, 'services', APP, collection, uid);
    const result = await operation(ref, check);
    check();
    return result;
  }

  // A deleted document can be recreated with the same revision. Require the
  // server timestamp from the preview too, preserving fractional milliseconds.
  function edit(uid, expected, expectedAt, replacement) {
    return access(uid, 'workouts', (ref, check) => runTransaction(db, async tx => {
      check();
      const before = await tx.get(ref);
      check();
      const previous = before.data();
      const revision = previous ? previous.revision : 0;
      if (!Number.isSafeInteger(expected) || expected < 0 || revision !== expected ||
          (previous && (previous.version !== 1 || revision < 1 || !Number.isFinite(expectedAt) ||
            typeof previous.updatedAt?.toMillis !== 'function' || previous.updatedAt.toMillis() !== expectedAt)) ||
          (!previous && (!replacement || expectedAt != null))) throw error('records/conflict');
      if (!replacement) { tx.delete(ref); return; }
      if (!Number.isSafeInteger(revision + 1)) throw error('records/invalid');
      tx.set(ref, { version: 1, revision: revision + 1, count: replacement.count,
        payload: replacement.payload, updatedAt: serverTimestamp() });
      return revision + 1;
    }));
  }

  function signedOut() {
    online();
    if (closed || auth.currentUser) throw error('records/identity');
  }

  // Firebase prepares its iframe before it opens a window on iOS. Keep that
  // preparation and any late popup result out of the persistent app session.
  let popupAuth;
  function googleAuth() {
    if (!popupAuth) {
      const app = initializeApp(options(firebaseConfig, emulator), APP + '-google');
      popupAuth = initializeAuth(app, {
        persistence: inMemoryPersistence,
        ...(!emulator && { popupRedirectResolver: browserPopupRedirectResolver })
      });
      popupAuth.languageCode = 'ko';
      if (emulator) connectAuthEmulator(popupAuth, 'http://127.0.0.1:9099', { disableWarnings: true });
    }
    return popupAuth;
  }

  const actions = {
    async prepareGoogle() {
      signedOut();
      await googleAuth().authStateReady();
      signedOut();
    },
    async google(signal, committing) {
      signedOut();
      const helper = googleAuth(), ticket = generation;
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = emulator
        ? await signInWithCredential(helper, GoogleAuthProvider.credential(JSON.stringify({
          sub: 'baro-emulator', email: 'baro-emulator@example.test', email_verified: true
        })))
        : await signInWithPopup(helper, provider, browserPopupRedirectResolver);
      try {
        signedOut();
        if (signal.aborted || ticket !== generation || helper.currentUser !== result.user)
          throw error('auth/cancelled-popup-request');
        committing();
        // Firebase validates the shared project and clones the user to Baro.
        await updateCurrentUser(auth, result.user);
        return result.user.uid;
      } finally {
        if (helper.currentUser === result.user) void signOut(helper).catch(() => {});
      }
    },
    async login(email, password) {
      signedOut();
      const result = await signInWithEmailAndPassword(auth, email, password);
      ensure(result.user);
      return result.user.uid;
    },
    async signup(email, password) {
      signedOut();
      const { user } = await createUserWithEmailAndPassword(auth, email, password);
      ensure(user);
      await sendEmailVerification(user);
      ensure(user);
    },
    async resend() {
      online();
      const user = auth.currentUser;
      ensure(user);
      if (!user.emailVerified && user.providerData.some(p => p.providerId === 'password')) {
        await sendEmailVerification(user);
        ensure(user);
      }
    },
    async refresh() {
      online();
      const user = auth.currentUser;
      ensure(user);
      await reload(user);
      ensure(user);
      await getIdToken(user, true);
      ensure(user);
      await observe(user);
      return current();
    },
    async resetPassword(email) {
      online();
      try { await sendPasswordResetEmail(auth, email); }
      catch (e) { if (e.code !== 'auth/user-not-found') throw e; }
    },
    async logout() {
      if (closed) throw error('records/identity');
      await signOut(auth);
    },
    enrolled(uid) {
      return access(uid, 'members', async ref => (await getDoc(ref)).exists());
    },
    readConsent() {
      return access(current()?.uid, 'analyticsConsents', async ref => consentSnapshot(await getDoc(ref)));
    },
    saveConsent(expectedRevision, value, since) {
      const uid = current()?.uid;
      const choice = consentChoice(value ?? {});
      const revision = expectedRevision + 1;
      if (!Number.isSafeInteger(revision) || revision < 1) throw error('consent/invalid');
      return access(uid, 'analyticsConsents', async (ref, check) => {
        await runTransaction(db, async tx => {
          check();
          const previous = consentSnapshot(await tx.get(ref));
          check();
          if ((previous?.revision ?? 0) !== expectedRevision) throw error('consent/conflict');
          // A withdrawal may omit dates. Never infer a new grant from a previous notice.
          const dates = consentDates(choice, since ?? {
            golf: choice.golf ? previous?.since?.golf : 0, baro: choice.baro ? previous?.since?.baro : 0,
          });
          const next = { ...choice, since: dates, version: consentVersion, revision, updatedAt: serverTimestamp() };
          tx.set(ref, next);
          tx.set(doc(db, 'analyticsConsents', uid, 'receipts', String(revision)), next);
        });
        check();
        const saved = consentSnapshot(await getDoc(ref));
        if (saved?.revision !== revision || saved.legacy) throw error('consent/conflict');
        return saved;
      });
    },
    join(uid) {
      return access(uid, 'members', (ref, check) => runTransaction(db, async tx => {
        check();
        const before = await tx.get(ref);
        check();
        // Only the committed attempt counts if another device joins first.
        if (before.exists()) return false;
        tx.set(ref, { version: 1, joinedAt: serverTimestamp() });
        return true;
      }));
    },
    read(uid) {
      return access(uid, 'workouts', async (ref, check) => {
        const result = await getDoc(ref);
        check();
        return snapshot(result);
      });
    },
    write(uid, revision, payload, count, updatedAt) {
      checkPayload(payload, count);
      return edit(uid, revision, updatedAt, { payload, count });
    },
    remove(uid, revision, updatedAt) { return edit(uid, revision, updatedAt, null); }
  };

  const api = { ready, current, verifiedEmail, close() { closed = true; generation++; session = null; stop(); } };
  for (const [key, action] of Object.entries(actions)) {
    api[key] = async (...args) => {
      try { return await action(...args); }
      catch (e) { throw error(e?.code || 'records/unavailable'); }
    };
  }
  return api;
}

import {initializeApp, type FirebaseApp} from 'firebase/app'
import {connectAuthEmulator, getAuth, type Auth} from 'firebase/auth'
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore'
import {connectFunctionsEmulator, getFunctions, type Functions} from 'firebase/functions'

export const firebaseConfigured = Boolean(import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_PROJECT_ID)
export const dataMode: 'demo' | 'firebase' = import.meta.env.VITE_DATA_MODE === 'firebase' && firebaseConfigured ? 'firebase' : 'demo'

let app: FirebaseApp | null = null
let auth: Auth | null = null
let db: Firestore | null = null
let functions: Functions | null = null

export function getFirebase() {
  if (!firebaseConfigured) throw new Error('Firebase is not configured')
  if (!app) {
    app = initializeApp({
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
    })
    auth = getAuth(app)
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()}),
    })
    functions = getFunctions(app)
    if (import.meta.env.VITE_FIREBASE_EMULATOR === 'true') {
      connectAuthEmulator(auth, 'http://127.0.0.1:9099', {disableWarnings: true})
      connectFirestoreEmulator(db, '127.0.0.1', 8080)
      connectFunctionsEmulator(functions, '127.0.0.1', 5001)
    }
  }
  return {app, auth: auth!, db: db!, functions: functions!}
}

import { getApps, getApp, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import type { GoogleAuthResult } from './firebase';

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
};

let authInstance: ReturnType<typeof getAuth> | null = null;

function getFirebaseAuth() {
  if (!firebaseConfig.apiKey || !firebaseConfig.authDomain || !firebaseConfig.projectId || !firebaseConfig.appId) {
    throw new Error('Konfigurasi Firebase web belum tersedia.');
  }
  if (!authInstance) {
    const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
    authInstance = getAuth(app);
  }
  return authInstance;
}

export async function signInWithGoogle(): Promise<GoogleAuthResult> {
  try {
    const result = await signInWithPopup(getFirebaseAuth(), new GoogleAuthProvider());
    return { idToken: await result.user.getIdToken() };
  } catch (error: any) {
    if (error?.code === 'auth/popup-closed-by-user' || error?.code === 'auth/cancelled-popup-request') {
      throw new Error('Login Google dibatalkan.');
    }
    if (error?.code === 'auth/popup-blocked') {
      throw new Error('Popup Login Google diblokir browser. Izinkan popup lalu coba lagi.');
    }
    throw new Error(error?.message || 'Login Google belum berhasil. Silakan coba lagi.');
  }
}

export async function signOutGoogle(): Promise<void> {
  if (authInstance) await signOut(authInstance);
}

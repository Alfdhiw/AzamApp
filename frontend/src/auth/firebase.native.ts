import { getAuth, GoogleAuthProvider, signInWithCredential, signOut } from '@react-native-firebase/auth';
import {
  GoogleOneTapSignIn,
  isNoSavedCredentialFoundResponse,
  isSuccessResponse,
} from 'react-native-nitro-google-signin';
import type { GoogleAuthResult } from './firebase';

let configured = false;

function configureGoogle() {
  if (!configured) {
    GoogleOneTapSignIn.configure({ webClientId: 'autoDetect' });
    configured = true;
  }
}

export async function signInWithGoogle(): Promise<GoogleAuthResult> {
  try {
    configureGoogle();
    await GoogleOneTapSignIn.checkPlayServices();
    let result = await GoogleOneTapSignIn.signIn();
    if (isNoSavedCredentialFoundResponse(result)) {
      result = await GoogleOneTapSignIn.presentExplicitSignIn();
    }
    if (!isSuccessResponse(result) || !result.data.idToken) {
      throw new Error('Login Google dibatalkan.');
    }

    const credential = GoogleAuthProvider.credential(result.data.idToken);
    const firebaseUser = await signInWithCredential(getAuth(), credential);
    return { idToken: await firebaseUser.user.getIdToken() };
  } catch (error: any) {
    if (error?.message === 'Login Google dibatalkan.') throw error;
    if (error?.code === 'SIGN_IN_CANCELLED' || error?.code === '12501') {
      throw new Error('Login Google dibatalkan.');
    }
    throw new Error(error?.message || 'Login Google belum berhasil. Silakan coba lagi.');
  }
}

export async function signOutGoogle(): Promise<void> {
  try { await signOut(getAuth()); } catch { /* Firebase may not be configured yet. */ }
  try { await GoogleOneTapSignIn.signOut(); } catch { /* No native Google session is fine. */ }
}

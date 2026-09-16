export type GoogleAuthResult = { idToken: string };

// Metro resolves firebase.web.ts or firebase.native.ts for the actual app.
// This fallback keeps TypeScript and non-platform tooling aware of the API.
export async function signInWithGoogle(): Promise<GoogleAuthResult> {
  throw new Error('Login Google belum tersedia di platform ini.');
}

export async function signOutGoogle(): Promise<void> {}

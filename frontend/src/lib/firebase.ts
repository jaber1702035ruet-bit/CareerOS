import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";
import { getPublicConfig } from "@/lib/config";
import type { AuthSessionState } from "@/types/careeros";

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;

function hasCompleteFirebaseConfig(): boolean {
  const { firebase } = getPublicConfig();
  return Boolean(
    firebase.apiKey &&
      firebase.authDomain &&
      firebase.projectId &&
      firebase.appId
  );
}

export function getFirebaseAuthInstance(): Auth | null {
  if (typeof window === "undefined") {
    return null;
  }
  const config = getPublicConfig();
  if (config.authMode !== "firebase" || !hasCompleteFirebaseConfig()) {
    return null;
  }
  if (!cachedApp) {
    cachedApp =
      getApps().length > 0
        ? getApps()[0]
        : initializeApp({
            apiKey: config.firebase.apiKey,
            authDomain: config.firebase.authDomain,
            projectId: config.firebase.projectId,
            appId: config.firebase.appId,
          });
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
  }
  return cachedAuth;
}

export function isOwnerEmailAllowed(email: string | null | undefined): boolean {
  if (!email) {
    return false;
  }
  const { allowedOwnerEmail } = getPublicConfig();
  return email.trim().toLowerCase() === allowedOwnerEmail.trim().toLowerCase();
}

export async function getActiveIdToken(): Promise<string | null> {
  const config = getPublicConfig();
  if (config.authMode !== "firebase") {
    return null;
  }
  const auth = getFirebaseAuthInstance();
  const user = auth?.currentUser;
  if (!user) {
    return null;
  }
  return user.getIdToken();
}

export async function signInWithOwnerGoogle(): Promise<{
  ok: boolean;
  error?: string;
}> {
  const config = getPublicConfig();
  if (config.authMode !== "firebase") {
    return { ok: true };
  }
  const auth = getFirebaseAuthInstance();
  if (!auth) {
    return {
      ok: false,
      error:
        "Firebase Auth mode is enabled, but NEXT_PUBLIC_FIREBASE_* environment variables are incomplete.",
    };
  }

  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({
      prompt: "select_account",
      login_hint: config.allowedOwnerEmail,
    });
    const credential = await signInWithPopup(auth, provider);
    const signedEmail = credential.user.email;
    if (!isOwnerEmailAllowed(signedEmail)) {
      await signOut(auth);
      return {
        ok: false,
        error: `Access denied for ${signedEmail ?? "unknown account"}. Only ${config.allowedOwnerEmail} is authorized.`,
      };
    }
    return { ok: true };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Google sign-in failed.";
    return { ok: false, error: message };
  }
}

export async function signOutOwner(): Promise<void> {
  const auth = getFirebaseAuthInstance();
  if (auth) {
    await signOut(auth);
  }
}

export function subscribeOwnerAuth(
  onUpdate: (state: AuthSessionState) => void
): () => void {
  const config = getPublicConfig();
  if (config.authMode !== "firebase") {
    onUpdate({
      mode: "local",
      loading: false,
      email: config.allowedOwnerEmail,
      displayName: "Local Workspace",
      authorized: true,
      error: null,
    });
    return () => {};
  }

  const auth = getFirebaseAuthInstance();
  if (!auth) {
    onUpdate({
      mode: "firebase",
      loading: false,
      email: null,
      displayName: null,
      authorized: false,
      error:
        "Firebase configuration missing. Populate NEXT_PUBLIC_FIREBASE_* or switch NEXT_PUBLIC_AUTH_MODE=local.",
    });
    return () => {};
  }

  return onAuthStateChanged(auth, async (user: User | null) => {
    if (!user) {
      onUpdate({
        mode: "firebase",
        loading: false,
        email: null,
        displayName: null,
        authorized: false,
        error: null,
      });
      return;
    }

    const allowed = isOwnerEmailAllowed(user.email);
    if (!allowed) {
      const deniedEmail = user.email ?? "unknown account";
      await signOut(auth);
      onUpdate({
        mode: "firebase",
        loading: false,
        email: null,
        displayName: null,
        authorized: false,
        error: `Unauthorized account (${deniedEmail}). Locked to ${config.allowedOwnerEmail}.`,
      });
      return;
    }

    onUpdate({
      mode: "firebase",
      loading: false,
      email: user.email,
      displayName: user.displayName ?? user.email,
      authorized: true,
      error: null,
    });
  });
}

import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  inMemoryPersistence,
  onAuthStateChanged,
  reauthenticateWithPopup,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signInWithEmailAndPassword,
  signInWithCustomToken,
  updatePassword,
  updateProfile,
  EmailAuthProvider,
  reauthenticateWithCredential,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().find((a) => a.name === '[DEFAULT]') ?? initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const WORKSPACE_DOCS_SCOPES = [
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/documents.readonly',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
] as const;

export const googleWorkspaceProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_DOCS_SCOPES) {
  googleWorkspaceProvider.addScope(scope);
}

const DRIVE_OAUTH_APP_NAME = 'drive-storage-oauth';
let driveAuthPromise: Promise<ReturnType<typeof getAuth>> | null = null;

async function getIsolatedDriveAuth() {
  if (!driveAuthPromise) {
    driveAuthPromise = (async () => {
      const secondaryApp =
        getApps().find((a) => a.name === DRIVE_OAUTH_APP_NAME) ??
        initializeApp(firebaseConfig, DRIVE_OAUTH_APP_NAME);
      const secondaryAuth = getAuth(secondaryApp);
      await setPersistence(secondaryAuth, inMemoryPersistence).catch(() => undefined);
      return secondaryAuth;
    })();
  }
  return driveAuthPromise;
}

// Strict in-memory-only OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedWorkspaceAccessToken: string | null = null;
let workspaceTokenExpiresAtMs = 0;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedWorkspaceAccessToken = null;
    workspaceTokenExpiresAtMs = 0;
  }
});

export function getWorkspaceAccessToken(): string | null {
  if (!cachedWorkspaceAccessToken) return null;
  if (workspaceTokenExpiresAtMs > 0 && Date.now() >= workspaceTokenExpiresAtMs) {
    cachedWorkspaceAccessToken = null;
    workspaceTokenExpiresAtMs = 0;
    return null;
  }
  return cachedWorkspaceAccessToken;
}

export function setWorkspaceAccessToken(token: string | null, expiresInSeconds = 3300): void {
  cachedWorkspaceAccessToken = token;
  workspaceTokenExpiresAtMs = token ? Date.now() + expiresInSeconds * 1000 : 0;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceAccessToken = null;
  workspaceTokenExpiresAtMs = 0;
}

export async function connectGoogleWorkspaceDocs(options?: {
  allowAnyAccount?: boolean;
}): Promise<{
  accessToken: string;
  email: string;
}> {
  const allowAnyAccount = options?.allowAnyAccount !== false;
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_DOCS_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    include_granted_scopes: 'true',
    prompt: 'select_account consent',
  });

  if (allowAnyAccount) {
    const driveAuth = await getIsolatedDriveAuth();
    try {
      const result = await signInWithPopup(driveAuth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error('Token akses Google Drive tidak diterima dari autentikasi Google.');
      }
      setWorkspaceAccessToken(credential.accessToken);
      return {
        accessToken: credential.accessToken,
        email: result.user.email || '',
      };
    } finally {
      await signOut(driveAuth).catch(() => undefined);
    }
  }

  const currentUser = auth.currentUser;
  const hasGoogleProvider =
    Boolean(currentUser) &&
    currentUser!.providerData.some((p) => p.providerId === 'google.com');

  let result;
  if (hasGoogleProvider) {
    result = await reauthenticateWithPopup(currentUser!, provider);
  } else {
    result = await signInWithPopup(auth, provider);
  }

  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Token akses Google Docs tidak diterima dari autentikasi Google.');
  }

  setWorkspaceAccessToken(credential.accessToken);
  return {
    accessToken: credential.accessToken,
    email: result.user.email || currentUser?.email || '',
  };
}

export async function connectAnyGoogleDriveAccount(): Promise<{
  accessToken: string;
  email: string;
}> {
  return connectGoogleWorkspaceDocs({ allowAnyAccount: true });
}

export {
  firebaseConfig,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  signInWithEmailAndPassword,
  signInWithCustomToken,
  updatePassword,
  updateProfile,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signOut,
};

import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const DRIVE_READONLY_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';

export const DRIVE_ASSET_FOLDERS = [
  {
    id: '16ShPaAlgp01i8wgMsLowsQ5ClYd5SysY',
    label: 'Chełmek - 3D - Samochody',
    targetDir: 'public/assets/vehicles/',
  },
  {
    id: '1nf2he1d6XFG4I97jS4OqGh9Y0FK3XJhd',
    label: 'Chełmek - 3D - Roślinność i inne',
    targetDir: 'public/assets/foliage & world-pack/',
  },
] as const;

export interface DriveFileEntry {
  id: string;
  name: string;
  mimeType: string;
  size: string;
  modifiedTime?: string;
}

let firebaseAppInstance: FirebaseApp | null = null;
let firebaseAuthInstance: Auth | null = null;
let isSigningIn = false;
// Store access token strictly in memory — never in localStorage or sessionStorage
let cachedDriveAccessToken: string | null = null;

function ensureFirebaseAuth(): Auth {
  if (!firebaseAppInstance) {
    firebaseAppInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  if (!firebaseAuthInstance) {
    firebaseAuthInstance = getAuth(firebaseAppInstance);
  }
  return firebaseAuthInstance;
}

const googleProvider = new GoogleAuthProvider();
googleProvider.addScope(DRIVE_READONLY_SCOPE);

export function initDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void,
): () => void {
  const auth = ensureFirebaseAuth();
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      if (cachedDriveAccessToken) {
        onAuthSuccess?.(user, cachedDriveAccessToken);
      } else if (!isSigningIn) {
        cachedDriveAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedDriveAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function signInWithGoogleDrive(): Promise<{ user: User; accessToken: string } | null> {
  const auth = ensureFirebaseAuth();
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Nie udało się uzyskać tokenu dostępu Google Drive.');
    }
    cachedDriveAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedDriveAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getCachedDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export async function signOutGoogleDrive(): Promise<void> {
  const auth = ensureFirebaseAuth();
  await signOut(auth);
  cachedDriveAccessToken = null;
}

export async function listDriveFolderFiles(folderId: string, accessToken: string): Promise<DriveFileEntry[]> {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  const fields = encodeURIComponent('files(id,name,mimeType,size,modifiedTime)');
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=50&orderBy=name`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (!res.ok) {
    throw new Error(`Google Drive API HTTP ${res.status}`);
  }
  const data = (await res.json()) as { files?: DriveFileEntry[] };
  return Array.isArray(data.files) ? data.files : [];
}

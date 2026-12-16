import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  AlertTone,
  AmbientSoundKind,
  AppSettings,
  FeatureSettings,
  IslandPositionConfig,
  PositionAnchorX,
  PositionPreset,
} from '../types/ilhinha';

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isOfflineFirestoreError(error: unknown): boolean {
  const code = (error as { code?: string })?.code;
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('failed to get document because the client is offline') ||
    msg.includes('network error') ||
    msg.includes('could not reach cloud firestore backend')
  );
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export async function signInWithGooglePopup(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signInWithGoogleCredentials(
  idToken?: string | null,
  accessToken?: string | null
): Promise<User> {
  if (!idToken && !accessToken) {
    throw new Error('Credencial do Google ausente.');
  }
  const credential = GoogleAuthProvider.credential(idToken ?? null, accessToken ?? null);
  const result = await signInWithCredential(auth, credential);
  return result.user;
}

export async function firebaseSignOut(): Promise<void> {
  await signOut(auth);
}

const VALID_PRESETS: PositionPreset[] = [
  'top-left',
  'top-center',
  'top-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
];
const VALID_ANCHOR_X: PositionAnchorX[] = ['left', 'center', 'right', 'custom'];
const VALID_TONES: AlertTone[] = ['chime', 'bell', 'soft'];
const VALID_AMBIENT: AmbientSoundKind[] = ['none', 'rain', 'brown', 'binaural'];

function sanitizeFeatures(raw: AppSettings['features']): FeatureSettings {
  return {
    media: {
      visible: Boolean(raw.media?.visible ?? true),
      enabled: Boolean(raw.media?.enabled ?? true),
    },
    focus: {
      visible: Boolean(raw.focus?.visible ?? true),
      enabled: Boolean(raw.focus?.enabled ?? true),
    },
    reminders: {
      visible: Boolean(raw.reminders?.visible ?? true),
      enabled: Boolean(raw.reminders?.enabled ?? true),
    },
    clipboard: {
      visible: Boolean(raw.clipboard?.visible ?? true),
      enabled: Boolean(raw.clipboard?.enabled ?? true),
    },
    notes: {
      visible: Boolean(raw.notes?.visible ?? true),
    },
  };
}

function sanitizePosition(raw: IslandPositionConfig): IslandPositionConfig {
  const preset: PositionPreset = VALID_PRESETS.includes(raw?.preset) ? raw.preset : 'top-center';
  const mode: 'preset' | 'manual' = raw?.mode === 'manual' ? 'manual' : 'preset';
  const x = Math.min(10000, Math.max(0, Math.round(Number(raw?.x) || 0)));
  const y = Math.min(10000, Math.max(0, Math.round(Number(raw?.y) || 0)));

  const clean: IslandPositionConfig = {
    mode,
    preset,
    x,
    y,
  };

  if (raw?.anchorX && VALID_ANCHOR_X.includes(raw.anchorX)) {
    clean.anchorX = raw.anchorX;
  }
  if (typeof raw?.anchorPillWidth === 'number' && Number.isFinite(raw.anchorPillWidth)) {
    clean.anchorPillWidth = Math.min(240, Math.max(72, Math.round(raw.anchorPillWidth)));
  }

  return clean;
}

export function sanitizePreferencesFields(settings: AppSettings) {
  return {
    autoExpandOnHover: Boolean(settings.autoExpandOnHover),
    autoMinimizeIdle: Boolean(settings.autoMinimizeIdle),
    hideInFullscreen: Boolean(settings.hideInFullscreen),
    focusDefaultMinutes: Math.min(
      180,
      Math.max(1, Math.round(Number(settings.focusDefaultMinutes) || 25))
    ),
    focusBreakMinutes: Math.min(
      60,
      Math.max(1, Math.round(Number(settings.focusBreakMinutes) || 5))
    ),
    focusAutoCycle: Boolean(settings.focusAutoCycle),
    soundEnabled: Boolean(settings.soundEnabled),
    focusAlertTone: VALID_TONES.includes(settings.focusAlertTone)
      ? settings.focusAlertTone
      : 'chime',
    reminderAlertTone: VALID_TONES.includes(settings.reminderAlertTone)
      ? settings.reminderAlertTone
      : 'bell',
    ambientSound: VALID_AMBIENT.includes(settings.ambientSound)
      ? settings.ambientSound
      : 'none',
    ambientVolume: Math.min(100, Math.max(0, Math.round(Number(settings.ambientVolume) || 0))),
    globalShortcut: String(settings.globalShortcut || '').slice(0, 64),
    launchAtStartup: Boolean(settings.launchAtStartup),
    showPcMonitor: Boolean(settings.showPcMonitor),
    straightAxisLock: Boolean(settings.straightAxisLock),
    features: sanitizeFeatures(settings.features),
    position: sanitizePosition(settings.position),
  };
}

export function serializeSettingsForSync(settings: AppSettings): string {
  return JSON.stringify(sanitizePreferencesFields(settings));
}

function parseRemotePreferences(
  raw: Record<string, unknown>,
  fallback: AppSettings
): AppSettings {
  const rawFeatures = (raw.features as Partial<FeatureSettings> | undefined) ?? {};
  const rawPos = (raw.position as Partial<IslandPositionConfig> | undefined) ?? {};

  const merged: AppSettings = {
    autoExpandOnHover:
      typeof raw.autoExpandOnHover === 'boolean'
        ? raw.autoExpandOnHover
        : fallback.autoExpandOnHover,
    autoMinimizeIdle:
      typeof raw.autoMinimizeIdle === 'boolean'
        ? raw.autoMinimizeIdle
        : fallback.autoMinimizeIdle,
    hideInFullscreen:
      typeof raw.hideInFullscreen === 'boolean'
        ? raw.hideInFullscreen
        : fallback.hideInFullscreen,
    focusDefaultMinutes:
      typeof raw.focusDefaultMinutes === 'number'
        ? raw.focusDefaultMinutes
        : fallback.focusDefaultMinutes,
    focusBreakMinutes:
      typeof raw.focusBreakMinutes === 'number'
        ? raw.focusBreakMinutes
        : fallback.focusBreakMinutes,
    focusAutoCycle:
      typeof raw.focusAutoCycle === 'boolean' ? raw.focusAutoCycle : fallback.focusAutoCycle,
    soundEnabled:
      typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : fallback.soundEnabled,
    focusAlertTone:
      typeof raw.focusAlertTone === 'string' &&
      VALID_TONES.includes(raw.focusAlertTone as AlertTone)
        ? (raw.focusAlertTone as AlertTone)
        : fallback.focusAlertTone,
    reminderAlertTone:
      typeof raw.reminderAlertTone === 'string' &&
      VALID_TONES.includes(raw.reminderAlertTone as AlertTone)
        ? (raw.reminderAlertTone as AlertTone)
        : fallback.reminderAlertTone,
    ambientSound:
      typeof raw.ambientSound === 'string' &&
      VALID_AMBIENT.includes(raw.ambientSound as AmbientSoundKind)
        ? (raw.ambientSound as AmbientSoundKind)
        : fallback.ambientSound,
    ambientVolume:
      typeof raw.ambientVolume === 'number' ? raw.ambientVolume : fallback.ambientVolume,
    globalShortcut:
      typeof raw.globalShortcut === 'string' ? raw.globalShortcut : fallback.globalShortcut,
    launchAtStartup:
      typeof raw.launchAtStartup === 'boolean'
        ? raw.launchAtStartup
        : fallback.launchAtStartup,
    showPcMonitor:
      typeof raw.showPcMonitor === 'boolean' ? raw.showPcMonitor : fallback.showPcMonitor,
    straightAxisLock:
      typeof raw.straightAxisLock === 'boolean'
        ? raw.straightAxisLock
        : fallback.straightAxisLock,
    features: {
      media: {
        visible:
          typeof rawFeatures.media?.visible === 'boolean'
            ? rawFeatures.media.visible
            : fallback.features.media.visible,
        enabled:
          typeof rawFeatures.media?.enabled === 'boolean'
            ? rawFeatures.media.enabled
            : fallback.features.media.enabled,
      },
      focus: {
        visible:
          typeof rawFeatures.focus?.visible === 'boolean'
            ? rawFeatures.focus.visible
            : fallback.features.focus.visible,
        enabled:
          typeof rawFeatures.focus?.enabled === 'boolean'
            ? rawFeatures.focus.enabled
            : fallback.features.focus.enabled,
      },
      reminders: {
        visible:
          typeof rawFeatures.reminders?.visible === 'boolean'
            ? rawFeatures.reminders.visible
            : fallback.features.reminders.visible,
        enabled:
          typeof rawFeatures.reminders?.enabled === 'boolean'
            ? rawFeatures.reminders.enabled
            : fallback.features.reminders.enabled,
      },
      clipboard: {
        visible:
          typeof rawFeatures.clipboard?.visible === 'boolean'
            ? rawFeatures.clipboard.visible
            : fallback.features.clipboard.visible,
        enabled:
          typeof rawFeatures.clipboard?.enabled === 'boolean'
            ? rawFeatures.clipboard.enabled
            : fallback.features.clipboard.enabled,
      },
      notes: {
        visible:
          typeof rawFeatures.notes?.visible === 'boolean'
            ? rawFeatures.notes.visible
            : fallback.features.notes.visible,
      },
    },
    position: {
      mode: rawPos.mode === 'manual' ? 'manual' : 'preset',
      preset:
        typeof rawPos.preset === 'string' && VALID_PRESETS.includes(rawPos.preset as PositionPreset)
          ? (rawPos.preset as PositionPreset)
          : fallback.position.preset,
      x: typeof rawPos.x === 'number' ? rawPos.x : fallback.position.x,
      y: typeof rawPos.y === 'number' ? rawPos.y : fallback.position.y,
      ...(typeof rawPos.anchorX === 'string' &&
      VALID_ANCHOR_X.includes(rawPos.anchorX as PositionAnchorX)
        ? { anchorX: rawPos.anchorX as PositionAnchorX }
        : {}),
      ...(typeof rawPos.anchorPillWidth === 'number'
        ? { anchorPillWidth: rawPos.anchorPillWidth }
        : {}),
    },
  };

  return sanitizePreferencesFields(merged);
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const email = (user.email || '').trim().slice(0, 254);
  if (email.length < 3) {
    throw new Error('A conta Google selecionada não possui um e-mail válido.');
  }

  const displayName = (user.displayName || '').trim().slice(0, 120);
  const photoURL = (user.photoURL || '').trim().slice(0, 1000);

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existingSnap.exists()) {
    const createData: Record<string, unknown> = {
      uid: user.uid,
      email,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (displayName) createData.displayName = displayName;
    if (photoURL) createData.photoURL = photoURL;

    try {
      await setDoc(userRef, createData);
    } catch (error) {
      if (isOfflineFirestoreError(error)) {
        throw error;
      }
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    const updateData: Record<string, unknown> = {
      email,
      updatedAt: serverTimestamp(),
    };
    if (displayName) updateData.displayName = displayName;
    if (photoURL) updateData.photoURL = photoURL;

    try {
      await updateDoc(userRef, updateData);
    } catch (error) {
      if (isOfflineFirestoreError(error)) {
        throw error;
      }
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function syncProfileAndPreferencesOnLogin(
  user: User,
  localSettings: AppSettings
): Promise<{
  appliedRemoteSettings: AppSettings | null;
  syncedAtMs: number;
  offline: boolean;
}> {
  const prefPath = `users/${user.uid}/preferences/app`;
  const prefRef = doc(db, 'users', user.uid, 'preferences', 'app');

  try {
    await ensureUserProfile(user);

    let prefSnap;
    try {
      prefSnap = await getDoc(prefRef);
    } catch (error) {
      if (isOfflineFirestoreError(error)) {
        throw error;
      }
      handleFirestoreError(error, OperationType.GET, prefPath);
    }

    if (prefSnap.exists()) {
      const data = prefSnap.data() as Record<string, unknown>;
      const appliedRemoteSettings = parseRemotePreferences(data, localSettings);
      const updatedAt = data.updatedAt;
      const syncedAtMs =
        updatedAt instanceof Timestamp ? updatedAt.toMillis() : Date.now();
      return { appliedRemoteSettings, syncedAtMs, offline: false };
    }

    const fields = sanitizePreferencesFields(localSettings);
    try {
      await setDoc(prefRef, {
        uid: user.uid,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      if (isOfflineFirestoreError(error)) {
        throw error;
      }
      handleFirestoreError(error, OperationType.CREATE, prefPath);
    }

    return { appliedRemoteSettings: null, syncedAtMs: Date.now(), offline: false };
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      return { appliedRemoteSettings: null, syncedAtMs: Date.now(), offline: true };
    }
    throw error;
  }
}

export async function pushPreferencesToCloud(
  user: User,
  settings: AppSettings
): Promise<{ syncedAtMs: number; offline: boolean }> {
  const prefPath = `users/${user.uid}/preferences/app`;
  const prefRef = doc(db, 'users', user.uid, 'preferences', 'app');
  const fields = sanitizePreferencesFields(settings);

  try {
    let prefSnap;
    try {
      prefSnap = await getDoc(prefRef);
    } catch (error) {
      if (isOfflineFirestoreError(error)) {
        throw error;
      }
      handleFirestoreError(error, OperationType.GET, prefPath);
    }

    if (prefSnap.exists()) {
      try {
        await updateDoc(prefRef, {
          ...fields,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        if (isOfflineFirestoreError(error)) {
          throw error;
        }
        handleFirestoreError(error, OperationType.UPDATE, prefPath);
      }
    } else {
      await ensureUserProfile(user);
      try {
        await setDoc(prefRef, {
          uid: user.uid,
          ...fields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        if (isOfflineFirestoreError(error)) {
          throw error;
        }
        handleFirestoreError(error, OperationType.CREATE, prefPath);
      }
    }

    return { syncedAtMs: Date.now(), offline: false };
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      return { syncedAtMs: Date.now(), offline: true };
    }
    throw error;
  }
}

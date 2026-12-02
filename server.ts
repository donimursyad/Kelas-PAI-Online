import express from 'express';
import type { Request, Response } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import * as webpush from 'web-push';
import type { App as AdminApp } from 'firebase-admin/app';
import type { Auth as AdminAuth } from 'firebase-admin/auth';
import { and, eq, inArray, or, sql } from 'drizzle-orm';
import { loadLocalEnv } from './src/lib/envLoader.ts';
loadLocalEnv();
import {
  db,
  hasReachableSqlSocket,
  isSqlConnectionUnavailableError,
  markSqlConnectionUnavailable,
  schema,
} from './src/db/index.ts';
import {
  buildNeonObjectKey,
  deleteFromNeonStorage,
  downloadFromNeonStorage,
  getNeonStoragePresignedUrl,
  isNeonStorageConfigured,
  NEON_STORAGE_BUCKET,
  uploadToNeonStorage,
} from './src/lib/neonStorage.ts';
import {
  buildClassChatMessagesLiveQuery,
  buildPrivateStudentChatMessagesLiveQuery,
  buildStudentChatRoomsLiveQuery,
  buildStudentNotificationsLiveQuery,
  buildTeacherChatMessagesLiveQuery,
  buildTeacherChatRoomsLiveQuery,
  buildTeacherNotificationsLiveQuery,
  getNeonDatabaseName,
  getNeonRealtimeServer,
  isNeonRealtimeConfigured,
} from './src/server/neonRealtime.ts';
import {
  createSqlDataRouter,
  ensureCbtSchemaInitialized,
  invalidateTeacherSqlCache,
  type SqlRealtimeEmitInput,
} from './src/server/sqlDataRouter.ts';
import firebaseAppletConfig from './firebase-applet-config.json';

const PORT = Number(process.env.PORT || 3000);
const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
const DRIVE_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MiB (kelipatan 256 KiB Drive, di bawah batas 4.5 MB Vercel)
const VAULT_DIR = path.join('/tmp', 'kelas-pai-digital-vault');
const VAULT_FILES_DIR = path.join(VAULT_DIR, 'files');
const VAULT_BACKUPS_DIR = path.join(VAULT_DIR, 'backups');
const VAULT_META_PATH = path.join(VAULT_DIR, 'vault-meta.json');

try {
  fs.mkdirSync(VAULT_FILES_DIR, { recursive: true });
  fs.mkdirSync(VAULT_BACKUPS_DIR, { recursive: true });
} catch (err) {
  console.warn('Folder Vault sementara tidak dapat dibuat:', err);
}

// Firebase config is statically imported from ./firebase-applet-config.json above

function parseServiceAccountEnv(rawEnv?: string): Record<string, unknown> | null {
  let text = String(rawEnv || '').trim();
  if (!text) return null;
  if ((text.startsWith("'") && text.endsWith("'")) || (text.startsWith('"') && text.endsWith('"'))) {
    try {
      const unquoted = JSON.parse(text);
      if (typeof unquoted === 'string') {
        text = unquoted.trim();
      } else if (unquoted && typeof unquoted === 'object') {
        return unquoted as Record<string, unknown>;
      }
    } catch {
      text = text.slice(1, -1).trim();
    }
  }
  const tryParse = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      if (parsed && typeof parsed.private_key === 'string') {
        parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
      }
      return parsed;
    } catch {
      return null;
    }
  };
  return tryParse(text) || tryParse(text.replace(/\r?\n/g, '\\n'));
}

// Lazy Firebase Admin Auth initialization (verifies Firebase ID tokens cleanly without Firestore dependency)
let adminReady = false;
let hasAdminServiceAccount = false;
let adminInitPromise: Promise<void> | null = null;
let adminAppInstance: AdminApp | null = null;
let getAdminAuthFn: ((app?: AdminApp) => AdminAuth) | null = null;

async function ensureAdminInitialized(): Promise<void> {
  if (adminReady) return;
  if (!adminInitPromise) {
    adminInitPromise = (async () => {
      try {
        const serviceAccount = parseServiceAccountEnv(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
        const [appMod, authMod] = await Promise.all([
          import('firebase-admin/app'),
          import('firebase-admin/auth'),
        ]);
        const existingApps = appMod.getApps();
        if (serviceAccount && typeof serviceAccount.client_email === 'string') {
          hasAdminServiceAccount = true;
          adminAppInstance =
            existingApps.length > 0
              ? existingApps[0]
              : appMod.initializeApp({
                  credential: appMod.cert(serviceAccount as Parameters<typeof appMod.cert>[0]),
                  projectId:
                    firebaseAppletConfig.projectId ||
                    (typeof serviceAccount.project_id === 'string'
                      ? serviceAccount.project_id
                      : undefined),
                });
        } else {
          hasAdminServiceAccount = false;
          adminAppInstance =
            existingApps.length > 0
              ? existingApps[0]
              : appMod.initializeApp({
                  projectId: firebaseAppletConfig.projectId,
                });
        }
        getAdminAuthFn = authMod.getAuth as unknown as (app?: AdminApp) => AdminAuth;
        adminReady = true;
      } catch (err) {
        console.warn('Firebase Admin Auth tidak tersedia, beralih ke verifikasi REST:', err);
        adminReady = false;
      }
    })();
  }
  await adminInitPromise;
}

function getAdminAuth(): AdminAuth {
  if (!adminReady || !getAdminAuthFn || !adminAppInstance) {
    throw new Error('Firebase Admin Auth belum aktif.');
  }
  return getAdminAuthFn(adminAppInstance);
}

async function syncStudentUidIntoTaskGroupsAndSubmissions(
  studentId: string,
  uid: string
): Promise<void> {
  if (!studentId || !uid || !hasReachableSqlSocket()) return;
  try {
    const groups = await db
      .select()
      .from(schema.taskGroups)
      .where(sql`${schema.taskGroups.memberStudentIds} @> ${JSON.stringify([studentId])}::jsonb`);
    if (groups.length === 0) return;

    const touchedGroupIds: string[] = [];
    for (const grp of groups) {
      const existingUids = Array.isArray(grp.memberStudentUids) ? grp.memberStudentUids : [];
      if (!existingUids.includes(uid)) {
        await db
          .update(schema.taskGroups)
          .set({
            memberStudentUids: [...existingUids, uid],
            updatedAt: new Date(),
          })
          .where(eq(schema.taskGroups.groupId, grp.groupId));
      }
      touchedGroupIds.push(grp.groupId);
    }

    if (touchedGroupIds.length > 0) {
      const subs = await db
        .select()
        .from(schema.submissions)
        .where(inArray(schema.submissions.groupId, touchedGroupIds));
      for (const sub of subs) {
        const existingShared = Array.isArray(sub.sharedStudentUids) ? sub.sharedStudentUids : [];
        if (!existingShared.includes(uid)) {
          await db
            .update(schema.submissions)
            .set({
              sharedStudentUids: [...existingShared, uid],
              updatedAt: new Date(),
            })
            .where(eq(schema.submissions.submissionId, sub.submissionId));
        }
      }
    }
  } catch (err) {
    console.warn('Sync student UID ke taskGroups/submissions warning:', err);
  }
}

// Persistent Server Vault Metadata (for lockout, idempotency, local file metadata, and runtime Drive refresh token)
interface VaultStudentAuth {
  nis: string;
  nisn: string;
  studentId: string;
  studentUid?: string;
  googleEmail?: string;
  fullName: string;
  classId: string;
  className: string;
  gradeLevel: 'X' | 'XI' | 'XII';
  accessOpened: boolean;
  status: 'AKTIF' | 'PINDAH' | 'LULUS';
  isActivated: boolean;
  passwordSalt?: string;
  passwordHash?: string;
  failedAttempts: number;
  lockedUntilMs: number;
  sessionVersion: number;
}

interface VaultFileEntry {
  fileId: string;
  driveFileId: string;
  storageBackend: 'GOOGLE_DRIVE' | 'NEON_OBJECT_STORAGE' | 'SERVER_VAULT';
  localPath?: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  retentionPolicy: string;
  isPinned: boolean;
  semesterId: string;
  ownerStudentId: string;
  uploadedByUid: string;
  status: 'ACTIVE' | 'TRASHED' | 'PURGED';
  purgeEligibleAfterIso: string;
  createdAtIso: string;
}

interface VaultAnswerKey {
  questionId: string;
  assessmentId: string;
  correctOption: 'A' | 'B' | 'C' | 'D' | 'E';
  explanation?: string;
}

interface VaultClassInfo {
  classId: string;
  className: string;
  gradeLevel: 'X' | 'XI' | 'XII';
  accessOpened: boolean;
}

interface VaultPushSubscription {
  subId: string;
  uid: string;
  role: 'OWNER' | 'GURU' | 'SISWA';
  teacherUid: string;
  studentId?: string;
  classId?: string;
  gradeLevel?: 'X' | 'XI' | 'XII';
  endpoint: string;
  p256dh: string;
  auth: string;
  updatedAtIso: string;
}

interface VaultState {
  driveRefreshToken: string;
  driveSessionAccessToken?: string;
  driveSessionExpiresAtMs?: number;
  driveAccountEmail?: string;
  driveDisconnectedByAdmin?: boolean;
  driveFolders: Record<string, string>;
  idempotencyMap: Record<string, { createdAtMs: number; result: unknown }>;
  studentAuthByNis: Record<string, VaultStudentAuth>;
  classesById?: Record<string, VaultClassInfo>;
  uhKeysByQuestionId: Record<string, VaultAnswerKey>;
  filesById: Record<string, VaultFileEntry>;
  lastBackupIso: string;
  teacherAuthByUid?: Record<string, { uid: string; email: string; status: string }>;
  vapidKeys?: { publicKey: string; privateKey: string };
  pushSubscriptionsById?: Record<string, VaultPushSubscription>;
}

function loadVaultState(): VaultState {
  if (fs.existsSync(VAULT_META_PATH)) {
    try {
      const loaded = JSON.parse(fs.readFileSync(VAULT_META_PATH, 'utf-8')) as Partial<VaultState>;
      return {
        driveRefreshToken: (loaded.driveRefreshToken || process.env.GOOGLE_DRIVE_REFRESH_TOKEN || '').trim(),
        driveSessionAccessToken: (loaded.driveSessionAccessToken || '').trim(),
        driveSessionExpiresAtMs: Number(loaded.driveSessionExpiresAtMs || 0),
        driveAccountEmail: (loaded.driveAccountEmail || '').trim(),
        driveDisconnectedByAdmin: Boolean(loaded.driveDisconnectedByAdmin),
        driveFolders: loaded.driveFolders || {},
        idempotencyMap: loaded.idempotencyMap || {},
        studentAuthByNis: loaded.studentAuthByNis || {},
        classesById: loaded.classesById || {},
        uhKeysByQuestionId: loaded.uhKeysByQuestionId || {},
        filesById: loaded.filesById || {},
        lastBackupIso: loaded.lastBackupIso || '',
        teacherAuthByUid: loaded.teacherAuthByUid || {},
        vapidKeys: loaded.vapidKeys,
        pushSubscriptionsById: loaded.pushSubscriptionsById || {},
      };
    } catch {
      // Fallback below
    }
  }
  return {
    driveRefreshToken: (process.env.GOOGLE_DRIVE_REFRESH_TOKEN || '').trim(),
    driveSessionAccessToken: '',
    driveSessionExpiresAtMs: 0,
    driveAccountEmail: '',
    driveDisconnectedByAdmin: false,
    driveFolders: {},
    idempotencyMap: {},
    studentAuthByNis: {},
    classesById: {},
    uhKeysByQuestionId: {},
    filesById: {},
    lastBackupIso: '',
    teacherAuthByUid: {},
    pushSubscriptionsById: {},
  };
}

function saveVaultState(state: VaultState): void {
  try {
    fs.mkdirSync(VAULT_DIR, { recursive: true });
    fs.writeFileSync(VAULT_META_PATH, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Gagal menyimpan metadata Vault sementara:', err);
  }
}

const vaultState = loadVaultState();

// Password stretching helper (Scrypt - cryptographic standard, never stored in Firestore!)
function hashPasswordScrypt(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPasswordScrypt(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

// Uniform minimum response delay to prevent timing-based NIS account enumeration
async function enforceUniformAuthTiming(startedAtMs: number, targetMs = 260): Promise<void> {
  const elapsed = Date.now() - startedAtMs;
  if (elapsed < targetMs) {
    await new Promise((resolve) => setTimeout(resolve, targetMs - elapsed));
  }
}

// Verify Firebase ID Token (Admin SDK when configured, else Firebase Auth REST accounts:lookup)
async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ uid: string; email: string; emailVerified: boolean } | null> {
  const cleanToken = String(idToken || '').trim();
  if (!cleanToken) return null;

  if (adminReady) {
    try {
      const decoded = await getAdminAuth().verifyIdToken(cleanToken);
      return {
        uid: decoded.uid,
        email: String(decoded.email || '').toLowerCase(),
        emailVerified: Boolean(decoded.email_verified),
      };
    } catch (err) {
      console.warn('Admin verifyIdToken gagal, beralih ke verifikasi REST:', err);
    }
  }

  if (!firebaseAppletConfig.apiKey) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseAppletConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: cleanToken }),
      }
    );
    if (!resp.ok) return null;
    const payload = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const u = payload.users?.[0];
    if (!u?.localId) return null;
    return {
      uid: u.localId,
      email: String(u.email || '').toLowerCase(),
      emailVerified: Boolean(u.emailVerified),
    };
  } catch {
    return null;
  }
}

// Canonical MIME & Magic-byte binary inspection to support real mobile/desktop browsers while blocking disguised executables/HTML
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/webm',
  'video/mp4',
  'video/quicktime',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/gzip',
]);

const EXTENSION_MIME_MAP: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.gz': 'application/gzip',
};

function resolveCanonicalUploadMime(rawMime: string, originalName: string): string {
  const lower = String(rawMime || '')
    .split(';')[0]
    .trim()
    .toLowerCase();

  if (lower === 'image/jpg' || lower === 'image/pjpeg') return 'image/jpeg';
  if (lower === 'image/x-png') return 'image/png';
  if (lower === 'application/x-pdf' || lower === 'application/acrobat') return 'application/pdf';
  if (lower === 'audio/webm') return 'video/webm';
  if (ALLOWED_MIME_TYPES.has(lower)) return lower;

  const ext = path.extname(originalName || '').toLowerCase();
  const byExt = EXTENSION_MIME_MAP[ext];
  if (byExt && (!lower || lower === 'application/octet-stream' || lower === 'binary/octet-stream' || lower === 'application/zip' || lower === 'application/x-zip-compressed')) {
    return byExt;
  }
  return lower;
}

function hasValidMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (buf.length < 4) return false;
  if (mimeType === 'application/pdf') {
    const headStr = buf.subarray(0, Math.min(buf.length, 1024)).toString('ascii');
    return headStr.includes('%PDF');
  }
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimeType === 'video/webm') {
    return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  }
  if (mimeType === 'video/mp4' || mimeType === 'video/quicktime') {
    return buf.length >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  if (mimeType.includes('openxmlformats') || mimeType === 'application/zip') {
    return buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  }
  if (mimeType === 'application/msword' || mimeType === 'application/vnd.ms-powerpoint') {
    const isOle2 = buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
    const isOoxml = buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
    const isRtf = buf.subarray(0, 5).toString('ascii') === '{\\rtf';
    return isOle2 || isOoxml || isRtf;
  }
  if (mimeType === 'application/gzip') {
    return buf[0] === 0x1f && buf[1] === 0x8b;
  }
  return false;
}

// Persistent Owner Drive Secrets backed by Cloud SQL (survives container restarts & multi-instance scaling)
const DRIVE_SECRET_KEY = 'googleDriveOwner';
const DRIVE_SQL_SYNC_TTL_MS = 5000;
let driveSecretsHydrated = false;
let lastDriveSqlSyncMs = 0;
let lastDriveSqlUpdatedMs = 0;
let cachedOwnerAccessToken: { token: string; expiresAtMs: number; refreshTokenUsed: string } | null = null;
const verifiedDriveFolderTimestamps = new Map<string, number>();
const FOLDER_VERIFY_TTL_MS = 5 * 60 * 1000;

function getGoogleDriveOAuthClientConfig(): { clientId: string; clientSecret: string } {
  const clientSecret = (process.env.GOOGLE_DRIVE_CLIENT_SECRET || '').trim();
  const explicitClientId = (process.env.GOOGLE_DRIVE_CLIENT_ID || '').trim();
  const clientId = explicitClientId || (clientSecret ? (firebaseAppletConfig.oAuthClientId || '').trim() : '');
  return { clientId, clientSecret };
}

function getDriveOAuthStateSecretKey(): Buffer {
  const raw =
    process.env.UPLOAD_SESSION_SECRET ||
    process.env.GOOGLE_DRIVE_CLIENT_SECRET ||
    process.env.DATABASE_URL ||
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
    firebaseAppletConfig.apiKey ||
    'kelas-pai-drive-oauth-state-key';
  return crypto.createHash('sha256').update(raw).digest();
}

function signDriveOAuthState(origin: string): string {
  const payloadObj = {
    origin,
    exp: Date.now() + 10 * 60 * 1000,
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const data = Buffer.from(JSON.stringify(payloadObj), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getDriveOAuthStateSecretKey())
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

function verifyDriveOAuthState(stateParam: string | undefined): { origin: string } | null {
  if (!stateParam) return null;
  try {
    const dotIdx = stateParam.indexOf('.');
    if (dotIdx <= 0) return null;
    const data = stateParam.slice(0, dotIdx);
    const sig = stateParam.slice(dotIdx + 1);
    const expectedSig = crypto
      .createHmac('sha256', getDriveOAuthStateSecretKey())
      .update(data)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf-8')) as {
      origin?: string;
      exp?: number;
    };
    if (!parsed.origin || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return { origin: parsed.origin };
  } catch {
    return null;
  }
}

async function persistDriveSecretsToSql(): Promise<void> {
  if (!hasReachableSqlSocket()) {
    return;
  }
  try {
    const now = new Date();
    const payload = {
      driveRefreshToken: vaultState.driveRefreshToken || '',
      driveSessionAccessToken: vaultState.driveSessionAccessToken || '',
      driveSessionExpiresAtMs: vaultState.driveSessionExpiresAtMs || 0,
      driveAccountEmail: vaultState.driveAccountEmail || '',
      driveDisconnectedByAdmin: Boolean(vaultState.driveDisconnectedByAdmin),
      driveFolders: vaultState.driveFolders || {},
      lastBackupIso: vaultState.lastBackupIso || '',
    };
    await db
      .insert(schema.systemSecrets)
      .values({
        secretKey: DRIVE_SECRET_KEY,
        payload,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: schema.systemSecrets.secretKey,
        set: {
          payload,
          updatedAt: now,
        },
      });
    lastDriveSqlSyncMs = Date.now();
    lastDriveSqlUpdatedMs = Math.max(lastDriveSqlUpdatedMs, now.getTime());
  } catch (err) {
    if (isSqlConnectionUnavailableError(err)) {
      markSqlConnectionUnavailable(err);
      return;
    }
    console.warn('Gagal menyimpan secret Google Drive ke SQL:', err instanceof Error ? err.message : String(err));
  }
}

async function hydrateDriveSecretsFromSql(force = false): Promise<void> {
  if (!force && driveSecretsHydrated && Date.now() - lastDriveSqlSyncMs < DRIVE_SQL_SYNC_TTL_MS) {
    return;
  }
  if (!hasReachableSqlSocket()) {
    driveSecretsHydrated = true;
    lastDriveSqlSyncMs = Date.now();
    return;
  }
  try {
    const [row] = await db
      .select()
      .from(schema.systemSecrets)
      .where(eq(schema.systemSecrets.secretKey, DRIVE_SECRET_KEY))
      .limit(1);
    const wasHydrated = driveSecretsHydrated;
    driveSecretsHydrated = true;
    lastDriveSqlSyncMs = Date.now();

    const remote = (row?.payload || null) as Record<string, unknown> | null;
    const remoteUpdatedMs =
      row?.updatedAt instanceof Date
        ? row.updatedAt.getTime()
        : row?.updatedAt
          ? new Date(row.updatedAt).getTime()
          : 0;

    if (remote && (!wasHydrated || remoteUpdatedMs > lastDriveSqlUpdatedMs)) {
      const remoteToken = typeof remote.driveRefreshToken === 'string' ? remote.driveRefreshToken.trim() : '';
      const remoteSessionToken =
        typeof remote.driveSessionAccessToken === 'string' ? remote.driveSessionAccessToken.trim() : '';
      const remoteSessionExp = Number(remote.driveSessionExpiresAtMs || 0);
      const remoteEmail =
        typeof remote.driveAccountEmail === 'string' ? remote.driveAccountEmail.trim() : '';
      const remoteDisconnected = Boolean(remote.driveDisconnectedByAdmin);
      const remoteFolders =
        remote.driveFolders && typeof remote.driveFolders === 'object'
          ? (remote.driveFolders as Record<string, string>)
          : {};
      const remoteBackup = typeof remote.lastBackupIso === 'string' ? remote.lastBackupIso : '';

      let localChanged = false;
      if (vaultState.driveDisconnectedByAdmin !== remoteDisconnected) {
        vaultState.driveDisconnectedByAdmin = remoteDisconnected;
        localChanged = true;
      }
      if (vaultState.driveAccountEmail !== remoteEmail) {
        vaultState.driveAccountEmail = remoteEmail;
        localChanged = true;
      }
      if (vaultState.driveRefreshToken !== remoteToken) {
        vaultState.driveRefreshToken = remoteToken;
        cachedOwnerAccessToken = null;
        localChanged = true;
      }
      if (
        vaultState.driveSessionAccessToken !== remoteSessionToken ||
        vaultState.driveSessionExpiresAtMs !== remoteSessionExp
      ) {
        vaultState.driveSessionAccessToken = remoteSessionToken;
        vaultState.driveSessionExpiresAtMs = remoteSessionExp;
        localChanged = true;
      }
      if (JSON.stringify(vaultState.driveFolders || {}) !== JSON.stringify(remoteFolders)) {
        vaultState.driveFolders = remoteFolders;
        verifiedDriveFolderTimestamps.clear();
        localChanged = true;
      }
      if (remoteBackup && vaultState.lastBackupIso !== remoteBackup) {
        vaultState.lastBackupIso = remoteBackup;
        localChanged = true;
      }
      if (remoteUpdatedMs > 0) {
        lastDriveSqlUpdatedMs = remoteUpdatedMs;
      }
      if (localChanged) {
        saveVaultState(vaultState);
      }
    }

    const envRefresh = (process.env.GOOGLE_DRIVE_REFRESH_TOKEN || '').trim();
    if (
      !row &&
      !vaultState.driveDisconnectedByAdmin &&
      (envRefresh || vaultState.driveRefreshToken || vaultState.driveSessionAccessToken)
    ) {
      if (!vaultState.driveRefreshToken && envRefresh) {
        vaultState.driveRefreshToken = envRefresh;
        saveVaultState(vaultState);
      }
      await persistDriveSecretsToSql();
    }
  } catch (err) {
    driveSecretsHydrated = true;
    lastDriveSqlSyncMs = Date.now();
    if (isSqlConnectionUnavailableError(err)) {
      markSqlConnectionUnavailable(err);
      return;
    }
    console.warn('Gagal memulihkan secret Google Drive dari SQL:', err instanceof Error ? err.message : String(err));
  }
}

function invalidateDriveAuthCaches(): void {
  cachedOwnerAccessToken = null;
  verifiedDriveFolderTimestamps.clear();
}

function getValidSessionDriveToken(): string | null {
  if (vaultState.driveDisconnectedByAdmin) return null;
  const tok = String(vaultState.driveSessionAccessToken || '').trim();
  if (!tok) return null;
  const exp = Number(vaultState.driveSessionExpiresAtMs || 0);
  if (exp > 0 && Date.now() >= exp) {
    vaultState.driveSessionAccessToken = '';
    vaultState.driveSessionExpiresAtMs = 0;
    if (!vaultState.driveRefreshToken) {
      vaultState.driveAccountEmail = '';
    }
    saveVaultState(vaultState);
    void persistDriveSecretsToSql();
    return null;
  }
  return tok;
}

// Google Drive OAuth 2.0 Helper (Flexible Any-Account Owner Drive - Scope: drive.file) with in-memory TTL cache + session fallback
async function getOwnerDriveAccessTokenWithMode(forceRefresh = false): Promise<{
  token: string | null;
  authMode: 'REFRESH_TOKEN' | 'SESSION_TOKEN' | 'NONE';
}> {
  await hydrateDriveSecretsFromSql(forceRefresh);

  if (vaultState.driveDisconnectedByAdmin) {
    return { token: null, authMode: 'NONE' };
  }

  const sessionToken = getValidSessionDriveToken();
  if (forceRefresh && !vaultState.driveRefreshToken && sessionToken) {
    // Only evict a session token if Google Drive explicitly returns 401 Unauthorized (never wipe on transient 404/timeout)
    const verifyRes = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', {
      headers: { Authorization: `Bearer ${sessionToken}` },
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    if (verifyRes && verifyRes.status === 401) {
      vaultState.driveSessionAccessToken = '';
      vaultState.driveSessionExpiresAtMs = 0;
      vaultState.driveAccountEmail = '';
      saveVaultState(vaultState);
      await persistDriveSecretsToSql();
      return { token: null, authMode: 'NONE' };
    }
    if (verifyRes && verifyRes.ok) {
      return { token: sessionToken, authMode: 'SESSION_TOKEN' };
    }
  }

  if (sessionToken && !vaultState.driveRefreshToken) {
    return { token: sessionToken, authMode: 'SESSION_TOKEN' };
  }

  const { clientId, clientSecret } = getGoogleDriveOAuthClientConfig();
  const refreshToken = (vaultState.driveRefreshToken || process.env.GOOGLE_DRIVE_REFRESH_TOKEN || '').trim();

  if (clientId && clientSecret && refreshToken) {
    if (
      !forceRefresh &&
      cachedOwnerAccessToken &&
      cachedOwnerAccessToken.refreshTokenUsed === refreshToken &&
      cachedOwnerAccessToken.expiresAtMs > Date.now() + 60_000
    ) {
      return { token: cachedOwnerAccessToken.token, authMode: 'REFRESH_TOKEN' };
    }

    try {
      const resp = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { access_token?: string; expires_in?: number };
        if (data.access_token) {
          const ttlMs = Math.max(60, Math.min((data.expires_in || 3600) - 120, 3200)) * 1000;
          cachedOwnerAccessToken = {
            token: data.access_token,
            expiresAtMs: Date.now() + ttlMs,
            refreshTokenUsed: refreshToken,
          };
          return { token: data.access_token, authMode: 'REFRESH_TOKEN' };
        }
      } else {
        const errTxt = await resp.text().catch(() => '');
        console.warn(`Refresh token Google Drive gagal (HTTP ${resp.status}):`, errTxt.slice(0, 200));
        cachedOwnerAccessToken = null;
      }
    } catch (err) {
      console.warn('Koneksi refresh token Google Drive bermasalah:', err);
    }
  }

  if (sessionToken) {
    return { token: sessionToken, authMode: 'SESSION_TOKEN' };
  }

  return { token: null, authMode: 'NONE' };
}

async function getOwnerDriveAccessToken(forceRefresh = false): Promise<string | null> {
  const res = await getOwnerDriveAccessTokenWithMode(forceRefresh);
  return res.token;
}

async function ensureDriveFolder(accessToken: string, name: string, parentId?: string): Promise<string> {
  const cacheKey = `${parentId || 'root'}:${name}`;
  const cachedFolderId = vaultState.driveFolders[cacheKey];
  if (cachedFolderId) {
    const lastVerified = verifiedDriveFolderTimestamps.get(cacheKey) || 0;
    if (Date.now() - lastVerified < FOLDER_VERIFY_TTL_MS) {
      return cachedFolderId;
    }
    try {
      const checkRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cachedFolderId)}?fields=id,trashed,parents`,
        { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10000) }
      );
      if (checkRes.status === 401) {
        throw new Error('DRIVE_UNAUTHORIZED');
      }
      if (checkRes.ok) {
        const meta = (await checkRes.json()) as {
          id?: string;
          trashed?: boolean;
          parents?: string[];
        };
        const parentMatches =
          !parentId || (Array.isArray(meta.parents) && meta.parents.includes(parentId));
        if (meta.id && !meta.trashed && parentMatches) {
          verifiedDriveFolderTimestamps.set(cacheKey, Date.now());
          return cachedFolderId;
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'DRIVE_UNAUTHORIZED') throw err;
      // Fall through to re-search/re-create
    }
    delete vaultState.driveFolders[cacheKey];
    verifiedDriveFolderTimestamps.delete(cacheKey);
    saveVaultState(vaultState);
  }

  const qParts = [
    `mimeType='application/vnd.google-apps.folder'`,
    `name='${name.replace(/'/g, "\\'")}'`,
    `trashed=false`,
  ];
  if (parentId) qParts.push(`'${parentId}' in parents`);

  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(qParts.join(' and '))}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10000) }
  );
  if (searchRes.status === 401) throw new Error('DRIVE_UNAUTHORIZED');
  if (searchRes.ok) {
    const found = (await searchRes.json()) as { files?: Array<{ id: string }> };
    if (found.files && found.files.length > 0) {
      vaultState.driveFolders[cacheKey] = found.files[0].id;
      verifiedDriveFolderTimestamps.set(cacheKey, Date.now());
      saveVaultState(vaultState);
      void persistDriveSecretsToSql();
      return found.files[0].id;
    }
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (createRes.status === 401) throw new Error('DRIVE_UNAUTHORIZED');
  if (!createRes.ok) {
    throw new Error('Gagal menyiapkan folder di Google Drive pemilik.');
  }
  const created = (await createRes.json()) as { id: string };
  vaultState.driveFolders[cacheKey] = created.id;
  verifiedDriveFolderTimestamps.set(cacheKey, Date.now());
  saveVaultState(vaultState);
  void persistDriveSecretsToSql();
  return created.id;
}

async function ensureStructuredDriveHierarchy(accessToken: string): Promise<Record<string, string>> {
  const rootId =
    process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID ||
    (await ensureDriveFolder(accessToken, 'Kelas_PAI_Digital_Data'));
  const profilePhotoFolder = await ensureDriveFolder(accessToken, '00_Foto_Profil', rootId);
  const materialFolder = await ensureDriveFolder(accessToken, '01_Bahan_Ajar_dan_Artikel', rootId);
  const submissionFolder = await ensureDriveFolder(accessToken, '02_Pengumpulan_Tugas_Siswa', rootId);
  const portfolioFolder = await ensureDriveFolder(accessToken, '03_Portofolio_Tugas_Terpilih', rootId);
  const archiveFolder = await ensureDriveFolder(accessToken, '04_Arsip_Nilai_dan_Rapor_Semester', rootId);
  const backupFolder = await ensureDriveFolder(accessToken, '05_Backup_Database_Firestore', rootId);

  return {
    PROFILE_PHOTO: profilePhotoFolder,
    MATERIAL_ATTACHMENT: materialFolder,
    ARTICLE_INLINE_MEDIA: materialFolder,
    STUDENT_SUBMISSION: submissionFolder,
    PORTFOLIO: portfolioFolder,
    GRADE_EXPORT_ARCHIVE: archiveFolder,
    FIRESTORE_BACKUP: backupFolder,
  };
}

async function uploadBufferToOwnerDrive(
  accessToken: string,
  folderId: string,
  fileName: string,
  mimeType: string,
  buffer: Buffer
): Promise<string> {
  const initRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(buffer.length),
      },
      body: JSON.stringify({
        name: fileName,
        parents: [folderId],
      }),
      signal: AbortSignal.timeout(15000),
    }
  );

  if (initRes.status === 401) {
    throw new Error('DRIVE_UNAUTHORIZED');
  }
  const uploadUrl = initRes.headers.get('location');
  if (!initRes.ok || !uploadUrl) {
    const errText = await initRes.text().catch(() => '');
    throw new Error(`Gagal memulai sesi unggah Google Drive (HTTP ${initRes.status}): ${errText.slice(0, 120)}`);
  }

  const putRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': mimeType,
      'Content-Length': String(buffer.length),
    },
    body: new Uint8Array(buffer),
    signal: AbortSignal.timeout(45000),
  });
  if (putRes.status === 401) {
    throw new Error('DRIVE_UNAUTHORIZED');
  }
  if (!putRes.ok) {
    const errText = await putRes.text().catch(() => '');
    throw new Error(`Gagal mengirim isi berkas ke Google Drive (HTTP ${putRes.status}): ${errText.slice(0, 120)}`);
  }
  const uploaded = (await putRes.json()) as { id: string };
  return uploaded.id;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES },
});

function resolveSafeOAuthOrigin(rawOrigin: string | undefined, req: Request): string {
  const hostProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim() || req.protocol || 'https';
  const reqHost = req.get('x-forwarded-host')?.split(',')[0]?.trim() || req.get('host');
  const rawEnvAppUrl = (process.env.APP_URL || '').trim();
  const validEnvAppUrl =
    rawEnvAppUrl && !rawEnvAppUrl.includes('MY_APP_URL') && /^https?:\/\//i.test(rawEnvAppUrl)
      ? rawEnvAppUrl
      : '';
  const vercelAutoUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : '';
  const fallbackOrigin = (
    validEnvAppUrl ||
    (reqHost ? `${reqHost.startsWith('localhost') || reqHost.startsWith('127.0.0.1') ? 'http' : hostProto}://${reqHost}` : '') ||
    vercelAutoUrl ||
    'http://localhost:3000'
  ).replace(/\/$/, '');

  if (!rawOrigin) return fallbackOrigin;
  try {
    const parsed = new URL(rawOrigin);
    const isLocal =
      parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    const isCloudRun =
      parsed.protocol === 'https:' && parsed.hostname.endsWith('.run.app');
    const isVercel =
      parsed.protocol === 'https:' && parsed.hostname.endsWith('.vercel.app');
    const matchesRequestHost = Boolean(reqHost) && parsed.host === reqHost;
    const matchesAppUrl =
      Boolean(validEnvAppUrl) &&
      parsed.origin === new URL(validEnvAppUrl).origin;
    if (isLocal || isCloudRun || isVercel || matchesRequestHost || matchesAppUrl) {
      return parsed.origin.replace(/\/$/, '');
    }
  } catch {
    // Fallback below
  }
  return fallbackOrigin;
}

async function exchangeDriveAuthCode(
  code: string,
  redirectUri: string
): Promise<{ email: string; hasRefreshToken: boolean }> {
  const { clientId, clientSecret } = getGoogleDriveOAuthClientConfig();
  if (!code || !clientId || !clientSecret) {
    throw new Error('Parameter otorisasi OAuth atau kredensial Drive server belum lengkap.');
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
    signal: AbortSignal.timeout(15000),
  });

  const tokenData = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!tokenRes.ok || tokenData.error || !tokenData.access_token) {
    throw new Error(
      tokenData.error_description ||
        tokenData.error ||
        `Google menolak pertukaran kode OAuth (HTTP ${tokenRes.status}).`
    );
  }

  let resolvedEmail = '';
  try {
    const aboutRes = await fetch(
      'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
        signal: AbortSignal.timeout(10000),
      }
    );
    if (aboutRes.ok) {
      const aboutJson = (await aboutRes.json()) as { user?: { emailAddress?: string } };
      resolvedEmail = (aboutJson.user?.emailAddress || '').trim();
    }
  } catch {
    // Non-fatal
  }

  const prevEmail = (vaultState.driveAccountEmail || '').trim().toLowerCase();
  if (!prevEmail || !resolvedEmail || prevEmail !== resolvedEmail.toLowerCase()) {
    vaultState.driveFolders = {};
  }
  vaultState.driveDisconnectedByAdmin = false;
  vaultState.driveSessionAccessToken = '';
  vaultState.driveSessionExpiresAtMs = 0;
  if (resolvedEmail) {
    vaultState.driveAccountEmail = resolvedEmail;
  }
  if (tokenData.refresh_token) {
    vaultState.driveRefreshToken = tokenData.refresh_token;
  }
  saveVaultState(vaultState);
  await persistDriveSecretsToSql();

  invalidateDriveAuthCaches();
  const activeRefresh = vaultState.driveRefreshToken || process.env.GOOGLE_DRIVE_REFRESH_TOKEN;
  if (activeRefresh) {
    const ttlMs = Math.max(60, Math.min((tokenData.expires_in || 3600) - 120, 3200)) * 1000;
    cachedOwnerAccessToken = {
      token: tokenData.access_token,
      expiresAtMs: Date.now() + ttlMs,
      refreshTokenUsed: activeRefresh,
    };
  }

  await ensureStructuredDriveHierarchy(tokenData.access_token);
  return { email: resolvedEmail, hasRefreshToken: Boolean(activeRefresh) };
}

export function createExpressAppSync(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  // Lazy Admin Auth + Cloud SQL hydration on first request (bounded timeout so serverless cold start never hangs)
  let initialHydrationPromise: Promise<void> | null = null;
  app.use((req: Request, _res: Response, next: express.NextFunction) => {
    if (driveSecretsHydrated || (!req.path.startsWith('/api') && !req.path.startsWith('/auth/callback'))) {
      next();
      return;
    }
    if (!initialHydrationPromise) {
      initialHydrationPromise = Promise.race([
        ensureAdminInitialized()
          .then(() => hydrateDriveSecretsFromSql())
          .catch((err) => {
            driveSecretsHydrated = true;
            console.warn('Pemulihan secret Drive awal melewati fallback lokal:', err);
          }),
        new Promise<void>((resolve) => setTimeout(resolve, 4000)),
      ]);
    }
    void initialHydrationPromise.finally(() => next());
  });

  const verifyBearerCaller = async (req: Request): Promise<{ uid: string; email: string; emailVerified: boolean } | null> => {
    const authHeader = req.headers.authorization || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const bodyToken =
      typeof (req.body as { idToken?: unknown })?.idToken === 'string'
        ? String((req.body as { idToken?: string }).idToken)
        : '';
    const rawToken = bearerToken || bodyToken;
    if (!rawToken) return null;
    return verifyFirebaseIdToken(rawToken);
  };

  const isCallerAuthorizedTeacher = async (caller: { uid: string; email: string; emailVerified: boolean }): Promise<boolean> => {
    if (!caller || !caller.emailVerified) return false;
    const emailLower = caller.email.toLowerCase();
    if (emailLower === 'donimursyad90@gmail.com') {
      return true;
    }
    if (!hasReachableSqlSocket()) {
      const cachedTeacher = vaultState.teacherAuthByUid?.[caller.uid];
      return Boolean(cachedTeacher && cachedTeacher.status === 'ACTIVE' && cachedTeacher.email === emailLower);
    }
    try {
      const [adm] = await db
        .select({ uid: schema.admins.uid })
        .from(schema.admins)
        .where(eq(schema.admins.uid, caller.uid))
        .limit(1);
      if (adm) return true;

      const [tchByUid] = await db
        .select({
          teacherId: schema.teachers.teacherId,
          uid: schema.teachers.uid,
          email: schema.teachers.email,
          fullName: schema.teachers.fullName,
          status: schema.teachers.status,
        })
        .from(schema.teachers)
        .where(and(eq(schema.teachers.uid, caller.uid), eq(schema.teachers.status, 'ACTIVE')))
        .limit(1);
      if (tchByUid) {
        vaultState.teacherAuthByUid = vaultState.teacherAuthByUid || {};
        vaultState.teacherAuthByUid[caller.uid] = {
          uid: tchByUid.uid,
          email: String(tchByUid.email || emailLower).toLowerCase(),
          status: tchByUid.status,
        };
        return true;
      }

      const [tchByEmail] = await db
        .select({
          teacherId: schema.teachers.teacherId,
          uid: schema.teachers.uid,
          email: schema.teachers.email,
          fullName: schema.teachers.fullName,
          status: schema.teachers.status,
        })
        .from(schema.teachers)
        .where(
          and(
            sql`lower(${schema.teachers.email}) = ${emailLower}`,
            eq(schema.teachers.status, 'ACTIVE')
          )
        )
        .limit(1);
      if (tchByEmail) {
        if (tchByEmail.uid !== caller.uid) {
          await db
            .update(schema.teachers)
            .set({ uid: caller.uid, updatedAt: new Date() })
            .where(eq(schema.teachers.teacherId, tchByEmail.teacherId));
          await db
            .insert(schema.teacherPublicProfiles)
            .values({
              teacherUid: caller.uid,
              fullName: tchByEmail.fullName || 'Guru PAI',
            })
            .onConflictDoNothing({ target: schema.teacherPublicProfiles.teacherUid });
        }
        vaultState.teacherAuthByUid = vaultState.teacherAuthByUid || {};
        vaultState.teacherAuthByUid[caller.uid] = {
          uid: caller.uid,
          email: String(tchByEmail.email || emailLower).toLowerCase(),
          status: tchByEmail.status,
        };
        return true;
      }

      if (vaultState.teacherAuthByUid?.[caller.uid]) {
        delete vaultState.teacherAuthByUid[caller.uid];
      }
      return false;
    } catch (err) {
      if (isSqlConnectionUnavailableError(err)) {
        markSqlConnectionUnavailable(err);
      } else {
        console.warn('isCallerAuthorizedTeacher SQL fallback:', err instanceof Error ? err.message : String(err));
      }
      const cachedTeacher = vaultState.teacherAuthByUid?.[caller.uid];
      if (cachedTeacher && cachedTeacher.status === 'ACTIVE' && cachedTeacher.email === emailLower) {
        return true;
      }
    }
    return false;
  };

  const verifyAuthorizedTeacher = async (req: Request): Promise<{ uid: string; email: string } | null> => {
    const verified = await verifyBearerCaller(req);
    if (!verified || !verified.emailVerified) return null;
    const ok = await isCallerAuthorizedTeacher(verified);
    return ok ? { uid: verified.uid, email: verified.email.toLowerCase() } : null;
  };

  // 1. System Diagnostics & Health Route
  app.get('/api/system/status', async (req: Request, res: Response) => {
    await hydrateDriveSecretsFromSql(true);
    const { token: driveToken, authMode: driveAuthMode } = await getOwnerDriveAccessTokenWithMode();
    const { clientId: oauthClientId, clientSecret: oauthClientSecret } =
      getGoogleDriveOAuthClientConfig();
    const activeFiles = Object.values(vaultState.filesById).filter((f) => f.status === 'ACTIVE');
    const totalVaultBytes = activeFiles.reduce((acc, item) => acc + item.sizeBytes, 0);
    const origin = resolveSafeOAuthOrigin(req.query.origin as string | undefined, req);

    let sqlReachable = false;
    let sqlErrorCode: string | null = null;
    if (!hasReachableSqlSocket()) {
      sqlErrorCode = 'SQL_SOCKET_UNAVAILABLE';
    } else {
      try {
        await Promise.race([
          db.execute(sql`SELECT 1`),
          new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 2500)),
        ]);
        sqlReachable = true;
      } catch (err) {
        if (isSqlConnectionUnavailableError(err)) {
          markSqlConnectionUnavailable(err);
        }
        const msg = err instanceof Error ? err.message : String(err);
        sqlErrorCode = msg.slice(0, 80);
      }
    }

    const databaseEngine = (process.env.DATABASE_URL || '').trim()
      ? 'NEON_POSTGRESQL'
      : 'CLOUD_SQL_POSTGRESQL';
    const neonObjectStorageActive = isNeonStorageConfigured();
    const neonRealtimeActive = isNeonRealtimeConfigured();

    res.json({
      status: 'ok',
      data: {
        timezone: 'Asia/Jakarta',
        serverTimeIso: new Date().toISOString(),
        firebaseProjectId: firebaseAppletConfig.projectId,
        firebaseAdminConfigured: adminReady,
        databaseEngine,
        neonDatabaseName: getNeonDatabaseName(),
        sqlReachable,
        sqlErrorCode,
        firestoreAdminReachable: sqlReachable,
        firestoreAdminErrorCode: sqlErrorCode,
        driveConnected: Boolean(driveToken),
        driveAuthMode,
        driveSessionExpiresAtMs: vaultState.driveSessionExpiresAtMs || 0,
        driveAccountEmail: vaultState.driveAccountEmail || '',
        driveOauthClientConfigured: Boolean(oauthClientId && oauthClientSecret),
        driveOauthRedirectUri: `${origin}/auth/callback`,
        storageMode: driveToken
          ? 'GOOGLE_DRIVE_OWNER'
          : neonObjectStorageActive
            ? 'NEON_OBJECT_STORAGE'
            : 'SERVER_ENCRYPTED_VAULT',
        neonObjectStorageConfigured: neonObjectStorageActive,
        neonObjectStorageBucket: neonObjectStorageActive ? NEON_STORAGE_BUCKET : null,
        neonRealtimeConfigured: neonRealtimeActive,
        activeFileCount: activeFiles.length,
        totalStoredBytes: totalVaultBytes,
        lastBackupIso: vaultState.lastBackupIso || null,
      },
      trace_id: crypto.randomUUID(),
    });
  });

  // 2. Owner Google Drive OAuth 2.0 Popup URL, Callback & PWA SW Fallback (Permanent Refresh Token, Flexible Any-Account)
  app.get('/api/drive/oauth-url', async (req: Request, res: Response) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Hanya Guru PAI / Pemilik aktif yang dapat menghubungkan Google Drive.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const { clientId, clientSecret } = getGoogleDriveOAuthClientConfig();
    const origin = resolveSafeOAuthOrigin(req.query.origin as string | undefined, req);
    const redirectUri = `${origin}/auth/callback`;

    if (!clientId || !clientSecret) {
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message:
          'GOOGLE_DRIVE_CLIENT_ID dan GOOGLE_DRIVE_CLIENT_SECRET belum diisi di Environment Variables untuk token permanen.',
        redirectUri,
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const statePayload = signDriveOAuthState(origin);

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'https://www.googleapis.com/auth/drive.file',
      access_type: 'offline',
      include_granted_scopes: 'true',
      prompt: 'select_account consent',
      state: statePayload,
    });

    res.json({
      status: 'ok',
      data: {
        url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
        redirectUri,
      },
      trace_id: crypto.randomUUID(),
    });
  });

  const oauthCallbackHandler = async (req: Request, res: Response) => {
    const oauthError = req.query.error as string | undefined;
    const code = req.query.code as string | undefined;
    const stateParam = req.query.state as string | undefined;

    const verifiedState = verifyDriveOAuthState(stateParam);
    const resolvedOrigin = resolveSafeOAuthOrigin(verifiedState?.origin, req);
    const redirectUri = `${resolvedOrigin}/auth/callback`;

    const renderPopupResultPage = (
      ok: boolean,
      title: string,
      detail: string,
      driveEmail = ''
    ) => {
      const safeTitle = title.replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeDetail = detail.replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const payload = ok
        ? JSON.stringify({ type: 'OAUTH_AUTH_SUCCESS', provider: 'google_drive', driveEmail })
        : JSON.stringify({ type: 'OAUTH_AUTH_ERROR', provider: 'google_drive', message: detail });
      res.status(ok ? 200 : 400).send(`<!doctype html>
<html lang="id">
  <body style="font-family:sans-serif;padding:24px;background:#f4efdf;color:#14274e;">
    <h3>${safeTitle}</h3>
    <p>${safeDetail}</p>
    <script>
      if (window.opener) {
        try { window.opener.postMessage(${payload}, '*'); } catch (e) {}
        setTimeout(function () { window.close(); }, ${ok ? 450 : 1800});
      }
    </script>
  </body>
</html>`);
    };

    if (oauthError) {
      renderPopupResultPage(
        false,
        'Otorisasi Google Drive Dibatalkan',
        `Google mengembalikan status: ${oauthError}`
      );
      return;
    }

    if (!verifiedState) {
      renderPopupResultPage(
        false,
        'Sesi Otorisasi Tidak Valid atau Kedaluwarsa',
        'Silakan tutup jendela ini dan tekan tombol Hubungkan / Ganti Akun Drive kembali.'
      );
      return;
    }

    if (!code) {
      renderPopupResultPage(
        false,
        'Parameter Otorisasi Tidak Lengkap',
        'Kode otorisasi Google Drive tidak diterima.'
      );
      return;
    }

    try {
      const result = await exchangeDriveAuthCode(code, redirectUri);
      renderPopupResultPage(
        true,
        'Google Drive Permanen Berhasil Terhubung',
        `Akun ${result.email || 'Google pilihan Anda'} dan 5 folder terstruktur Kelas PAI Digital siap digunakan.`,
        result.email
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menukar kode OAuth Google Drive.';
      console.error('OAuth callback Google Drive gagal:', msg);
      renderPopupResultPage(false, 'Gagal Menghubungkan Google Drive', msg);
    }
  };

  app.get(['/auth/callback', '/auth/callback/'], oauthCallbackHandler);

  // PWA Service Worker Fallback: /api/* is never intercepted by Workbox, so client can exchange ?code=... if SW served index.html
  app.post('/api/drive/exchange-code', async (req: Request, res: Response) => {
    const { code, origin, state } = req.body as {
      code?: string;
      origin?: string;
      state?: string;
    };
    const verifiedState = verifyDriveOAuthState(state);
    if (!verifiedState) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'State otorisasi OAuth tidak valid atau sudah kedaluwarsa.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }
    const resolvedOrigin = resolveSafeOAuthOrigin(verifiedState.origin || origin, req);
    const redirectUri = `${resolvedOrigin}/auth/callback`;

    if (!code) {
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message: 'Kode otorisasi Google Drive wajib dikirim.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    try {
      const result = await exchangeDriveAuthCode(code, redirectUri);
      res.json({
        status: 'ok',
        data: { connected: true, driveEmail: result.email },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      res.status(400).json({
        status: 'error',
        code: 'ERR_OAUTH_EXCHANGE',
        message: err instanceof Error ? err.message : 'Gagal menukar kode otorisasi Google Drive.',
        trace_id: crypto.randomUUID(),
      });
    }
  });

  // Connect Owner Google Drive immediately via Google Popup OAuth Access Token (works in Preview & Vercel without custom redirect URI)
  app.post('/api/drive/connect-session-token', async (req: Request, res: Response) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Hanya Guru PAI / Pemilik aktif yang dapat menghubungkan Google Drive.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const { accessToken, expiresInSeconds } = req.body as {
      accessToken?: string;
      expiresInSeconds?: number;
    };
    const cleanToken = String(accessToken || '').trim();
    if (!cleanToken) {
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message: 'Token akses Google Drive tidak ditemukan.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    try {
      const aboutRes = await fetch(
        'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',
        {
          headers: { Authorization: `Bearer ${cleanToken}` },
          signal: AbortSignal.timeout(10000),
        }
      );
      if (!aboutRes.ok) {
        const errText = await aboutRes.text().catch(() => '');
        res.status(400).json({
          status: 'error',
          code: 'ERR_DRIVE_TOKEN_INVALID',
          message: `Google Drive menolak izin akses (HTTP ${aboutRes.status}): ${errText.slice(0, 120)}`,
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      const aboutJson = (await aboutRes.json()) as { user?: { emailAddress?: string } };
      const resolvedEmail = (aboutJson.user?.emailAddress || '').trim();
      const prevEmail = (vaultState.driveAccountEmail || '').trim().toLowerCase();

      if (!prevEmail || !resolvedEmail || prevEmail !== resolvedEmail.toLowerCase()) {
        vaultState.driveFolders = {};
      }
      vaultState.driveRefreshToken = '';
      invalidateDriveAuthCaches();
      await ensureStructuredDriveHierarchy(cleanToken);

      const ttlSeconds = Math.max(300, Math.min(Number(expiresInSeconds) || 3300, 3600));
      vaultState.driveDisconnectedByAdmin = false;
      vaultState.driveSessionAccessToken = cleanToken;
      vaultState.driveSessionExpiresAtMs = Date.now() + ttlSeconds * 1000;
      vaultState.driveAccountEmail = resolvedEmail;
      saveVaultState(vaultState);
      await persistDriveSecretsToSql();

      res.json({
        status: 'ok',
        data: {
          connected: true,
          authMode: 'SESSION_TOKEN',
          driveEmail: resolvedEmail,
          expiresAtMs: vaultState.driveSessionExpiresAtMs,
        },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      res.status(500).json({
        status: 'error',
        code: 'ERR_DRIVE_SETUP',
        message:
          err instanceof Error
            ? err.message
            : 'Gagal menyiapkan folder Google Drive.',
        trace_id: crypto.randomUUID(),
      });
    }
  });

  // Toggle ON: Try reconnecting with stored/env refresh token first without popup
  app.post('/api/drive/connect', async (req: Request, res: Response) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Hanya Guru PAI / Pemilik aktif yang dapat menghubungkan Google Drive.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const { clientId, clientSecret } = getGoogleDriveOAuthClientConfig();
    const refreshToken = (vaultState.driveRefreshToken || process.env.GOOGLE_DRIVE_REFRESH_TOKEN || '').trim();

    if (clientId && clientSecret && refreshToken) {
      vaultState.driveDisconnectedByAdmin = false;
      invalidateDriveAuthCaches();
      const { token, authMode } = await getOwnerDriveAccessTokenWithMode(true);
      if (token) {
        try {
          await ensureStructuredDriveHierarchy(token);
        } catch {
          // Folder verify non-fatal
        }
        saveVaultState(vaultState);
        await persistDriveSecretsToSql();
        res.json({
          status: 'ok',
          data: {
            connected: true,
            needsPopup: false,
            authMode,
            driveEmail: vaultState.driveAccountEmail || teacher.email || '',
          },
          trace_id: crypto.randomUUID(),
        });
        return;
      }
    }

    res.json({
      status: 'ok',
      data: {
        connected: false,
        needsPopup: true,
      },
      trace_id: crypto.randomUUID(),
    });
  });

  // Toggle OFF: Disconnect Google Drive cleanly
  app.post('/api/drive/disconnect', async (req: Request, res: Response) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Hanya Guru PAI / Pemilik aktif yang dapat memutuskan sambungan Google Drive.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    invalidateDriveAuthCaches();
    vaultState.driveDisconnectedByAdmin = true;
    vaultState.driveRefreshToken = '';
    vaultState.driveSessionAccessToken = '';
    vaultState.driveSessionExpiresAtMs = 0;
    vaultState.driveAccountEmail = '';
    vaultState.driveFolders = {};
    saveVaultState(vaultState);
    await persistDriveSecretsToSql();

    res.json({
      status: 'ok',
      data: { connected: false },
      trace_id: crypto.randomUUID(),
    });
  });

  // Public/Shared Google Docs Importer Fallback (when teacher popups or Docs OAuth consent are blocked)
  app.post('/api/docs/import-public', async (req: Request, res: Response) => {
    const { docUrlOrId } = req.body as { docUrlOrId?: string };
    const raw = String(docUrlOrId || '').trim();
    const match = raw.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/);
    const docId = match?.[1] || (/^[a-zA-Z0-9_-]{20,120}$/.test(raw) ? raw : '');

    if (!docId || !/^[a-zA-Z0-9_-]{15,120}$/.test(docId)) {
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message: 'Tautan atau ID Google Docs tidak valid.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const exportUrl = `https://docs.google.com/document/d/${encodeURIComponent(docId)}/export?format=html`;
    try {
      const docRes = await fetch(exportUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: { Accept: 'text/html' },
        signal: AbortSignal.timeout(15000),
      });

      const htmlText = await docRes.text();
      if (
        docRes.status === 401 ||
        docRes.status === 403 ||
        docRes.url.includes('accounts.google.com') ||
        htmlText.includes('ServiceLogin')
      ) {
        res.status(403).json({
          status: 'error',
          code: 'ERR_DOC_PRIVATE',
          message:
            'Dokumen Google Docs ini masih bersifat Pribadi ("Dibatasi"). Klik "Hubungkan Google Docs" untuk membukanya, ATAU ubah setelan Bagikan dokumen di Google Docs menjadi "Siapa saja yang memiliki link (Pelihat)".',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      if (!docRes.ok) {
        res.status(docRes.status).json({
          status: 'error',
          code: 'ERR_DOC_FETCH',
          message: `Gagal memuat dokumen Google Docs (HTTP ${docRes.status}).`,
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const titleMatch = htmlText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const rawTitle = (titleMatch?.[1] || 'Materi Google Docs')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\s*-\s*Google\s+(Docs|Dokumen)\s*$/i, '')
        .trim();

      const bodyMatch = htmlText.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      const bodyHtml = (bodyMatch?.[1] || htmlText)
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '');

      res.json({
        status: 'ok',
        data: {
          documentId: docId,
          title: rawTitle || 'Materi Google Docs',
          editUrl: `https://docs.google.com/document/d/${encodeURIComponent(docId)}/edit`,
          viewUrl: `https://docs.google.com/document/d/${encodeURIComponent(docId)}/preview`,
          html: bodyHtml,
        },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      res.status(502).json({
        status: 'error',
        code: 'ERR_DOC_NETWORK',
        message: err instanceof Error ? err.message : 'Gagal menghubungi server Google Docs.',
        trace_id: crypto.randomUUID(),
      });
    }
  });

  // 3. Sync Roster Index from Teacher/Owner Import so Student Google Activation & Login is ready immediately
  app.post('/api/auth/sync-roster', async (req: Request, res: Response) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Autentikasi Guru / Pemilik diperlukan untuk menyinkronkan data kelas & siswa.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }
    const { students, classes, teachers, isSeedFallback } = req.body as {
      students?: Array<{
        studentId: string;
        studentUid?: string;
        googleEmail?: string;
        nis: string;
        nisn: string;
        fullName: string;
        status: 'AKTIF' | 'PINDAH' | 'LULUS';
        isActivated: boolean;
        activeClassId?: string;
        activeClassName?: string;
        activeGradeLevel: 'X' | 'XI' | 'XII';
      }>;
      classes?: Array<{
        classId: string;
        className?: string;
        gradeLevel?: 'X' | 'XI' | 'XII';
        accessOpened: boolean;
        deletedAtIso?: string;
      }>;
      teachers?: Array<{ uid: string; email: string; status: string }>;
      isSeedFallback?: boolean;
    };

    if (!Array.isArray(students)) {
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message: 'Daftar siswa tidak valid.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (Array.isArray(teachers)) {
      const nextTeachers: Record<string, { uid: string; email: string; status: string }> = {};
      for (const t of teachers) {
        if (t?.uid && t?.email) {
          nextTeachers[t.uid] = {
            uid: t.uid,
            email: t.email.trim().toLowerCase(),
            status: t.status || 'ACTIVE',
          };
        }
      }
      vaultState.teacherAuthByUid = {
        ...(vaultState.teacherAuthByUid || {}),
        ...nextTeachers,
      };
    }

    const isSeedClassId = (id: string) =>
      id === 'cls_xe1' || id === 'cls_xifm21' || id === 'cls_xiif1';
    const isSeedStudentId = (id: string) => /^stu_1[01]0\d$/.test(id);

    const hasRealExistingClasses = Object.keys(vaultState.classesById || {}).some(
      (id) => !isSeedClassId(id)
    );
    const hasRealExistingStudents = Object.values(vaultState.studentAuthByNis || {}).some(
      (rec) => !isSeedStudentId(rec.studentId)
    );

    if (isSeedFallback && (hasRealExistingClasses || hasRealExistingStudents)) {
      res.json({
        status: 'ok',
        data: { syncedCount: 0, skippedSeedBecauseRealDataExists: true },
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const incomingHasRealClasses = (classes || []).some(
      (cls) => cls?.classId && !isSeedClassId(cls.classId) && !cls.deletedAtIso
    );
    const incomingHasRealStudents = students.some(
      (s) => s?.studentId && !isSeedStudentId(s.studentId)
    );

    const classAccessMap = new Map<string, boolean>();
    const nextClassesById: Record<string, VaultClassInfo> = {
      ...(vaultState.classesById || {}),
    };
    if (!isSeedFallback && incomingHasRealClasses) {
      for (const existingCid of Object.keys(nextClassesById)) {
        if (isSeedClassId(existingCid)) {
          delete nextClassesById[existingCid];
        }
      }
    }
    (classes || []).forEach((cls) => {
      if (!cls?.classId) return;
      classAccessMap.set(cls.classId, Boolean(cls.accessOpened));
      if (cls.deletedAtIso) {
        delete nextClassesById[cls.classId];
        return;
      }
      if (isSeedFallback && nextClassesById[cls.classId]) {
        return;
      }
      if (cls.className) {
        nextClassesById[cls.classId] = {
          classId: cls.classId,
          className: String(cls.className),
          gradeLevel: (cls.gradeLevel as 'X' | 'XI' | 'XII') || 'X',
          accessOpened: Boolean(cls.accessOpened),
        };
      }
    });
    vaultState.classesById = nextClassesById;

    if (!isSeedFallback && incomingHasRealStudents) {
      for (const [nisKey, rec] of Object.entries(vaultState.studentAuthByNis)) {
        if (isSeedStudentId(rec.studentId)) {
          delete vaultState.studentAuthByNis[nisKey];
        }
      }
    }

    for (const s of students) {
      const existing = vaultState.studentAuthByNis[s.nis];
      if (isSeedFallback && existing) {
        continue;
      }
      const linkedUid = s.isActivated ? s.studentUid || existing?.studentUid : undefined;
      const rawEmail = (s.googleEmail || (s.isActivated ? existing?.googleEmail : undefined) || '')
        .trim()
        .toLowerCase();
      const linkedEmail = rawEmail || undefined;
      const hasActivation = Boolean(
        s.isActivated && (linkedUid || existing?.passwordHash)
      );

      vaultState.studentAuthByNis[s.nis] = {
        nis: s.nis,
        nisn: String(s.nisn).padStart(10, '0'),
        studentId: s.studentId,
        studentUid: linkedUid,
        googleEmail: linkedEmail,
        fullName: s.fullName,
        classId: s.activeClassId || '',
        className: s.activeClassName || '',
        gradeLevel: s.activeGradeLevel || 'X',
        accessOpened: s.activeClassId ? (classAccessMap.get(s.activeClassId) ?? true) : true,
        status: s.status,
        isActivated: hasActivation,
        passwordSalt: hasActivation ? existing?.passwordSalt : undefined,
        passwordHash: hasActivation ? existing?.passwordHash : undefined,
        failedAttempts: existing?.failedAttempts || 0,
        lockedUntilMs: existing?.lockedUntilMs || 0,
        sessionVersion:
          s.status !== 'AKTIF'
            ? (existing?.sessionVersion || 1) + 1
            : existing?.sessionVersion || 1,
      };
    }

    saveVaultState(vaultState);
    cachedAdminUnclaimedOptions = null;
    res.json({
      status: 'ok',
      data: { syncedCount: students.length },
      trace_id: crypto.randomUUID(),
    });
  });

  // 4. Student Self-Activation (BR-18, BR-38)
  app.post('/api/auth/activate', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const { nis, nisn, newPassword } = req.body as {
      nis?: string;
      nisn?: string;
      newPassword?: string;
    };

    const cleanNis = String(nis || '').trim();
    const cleanNisn = String(nisn || '').trim().padStart(10, '0');
    const cleanPass = String(newPassword || '');

    if (!cleanNis || !cleanNisn || cleanPass.length < 6) {
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message: 'NIS, NISN (10 digit), dan kata sandi baru (minimal 6 karakter) wajib diisi.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const record = vaultState.studentAuthByNis[cleanNis];
    if (!record) {
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: 'error',
        code: 'ERR_ACTIVATION_MISMATCH',
        message: 'Kombinasi NIS dan NISN tidak cocok atau belum terdaftar pada kelas aktif.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (record.lockedUntilMs > Date.now()) {
      const mins = Math.ceil((record.lockedUntilMs - Date.now()) / 60000);
      await enforceUniformAuthTiming(startedAt);
      res.status(429).json({
        status: 'error',
        code: 'ERR_ACCOUNT_LOCKED',
        message: `Terlalu banyak percobaan gagal. Silakan coba kembali dalam ${mins} menit.`,
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (record.status !== 'AKTIF') {
      await enforceUniformAuthTiming(startedAt);
      res.status(403).json({
        status: 'error',
        code: 'ERR_ACCOUNT_INACTIVE',
        message: 'Akun siswa berstatus tidak aktif (pindah atau lulus).',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (!record.accessOpened) {
      await enforceUniformAuthTiming(startedAt);
      res.status(403).json({
        status: 'error',
        code: 'ERR_CLASS_CLOSED',
        message: 'Akses aktivasi untuk kelas Anda belum dibuka oleh Guru PAI.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (record.isActivated && record.passwordHash) {
      await enforceUniformAuthTiming(startedAt);
      res.status(409).json({
        status: 'error',
        code: 'ERR_ALREADY_ACTIVATED',
        message: 'Akun ini sudah aktif. Silakan masuk, atau minta Guru mereset akun bila lupa kata sandi.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (record.nisn !== cleanNisn) {
      record.failedAttempts += 1;
      if (record.failedAttempts >= 5) {
        record.lockedUntilMs = Date.now() + 15 * 60 * 1000;
      }
      saveVaultState(vaultState);
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: 'error',
        code: 'ERR_ACTIVATION_MISMATCH',
        message: 'Kombinasi NIS dan NISN tidak cocok atau belum terdaftar pada kelas aktif.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const { salt, hash } = hashPasswordScrypt(cleanPass);
    record.passwordSalt = salt;
    record.passwordHash = hash;
    record.isActivated = true;
    record.failedAttempts = 0;
    record.lockedUntilMs = 0;
    saveVaultState(vaultState);

    let customToken: string | null = null;
    const internalEmail = `${record.studentId}@siswa.kelaspai.local`;
    if (adminReady && hasAdminServiceAccount) {
      try {
        const adminAuth = getAdminAuth();
        try {
          await adminAuth.updateUser(record.studentId, {
            email: internalEmail,
            password: cleanPass,
            displayName: record.fullName,
            emailVerified: true,
            disabled: false,
          });
        } catch {
          await adminAuth.createUser({
            uid: record.studentId,
            email: internalEmail,
            password: cleanPass,
            displayName: record.fullName,
            emailVerified: true,
          });
        }
        customToken = await adminAuth.createCustomToken(record.studentId, {
          role: 'SISWA',
          studentId: record.studentId,
        });
      } catch (e) {
        console.warn('Admin Auth createUser fallback:', e);
      }
    }

    await enforceUniformAuthTiming(startedAt);
    res.json({
      status: 'ok',
      data: {
        studentId: record.studentId,
        nis: record.nis,
        fullName: record.fullName,
        classId: record.classId,
        className: record.className,
        gradeLevel: record.gradeLevel,
        customToken,
      },
      trace_id: crypto.randomUUID(),
    });
  });

  // 4b. Lookup Linked Student by Verified Google Sign-In Token
  app.post('/api/auth/google-student-lookup', async (req: Request, res: Response) => {
    const { idToken } = req.body as { idToken?: string };
    const verified = await verifyFirebaseIdToken(String(idToken || ''));
    if (!verified) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Sesi Google tidak valid. Silakan masuk ulang menggunakan akun Google.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const isSeedStudentId = (id: string) => /^stu_1[01]0\d$/.test(id);
    const emailLower = verified.email.toLowerCase();
    let matched = Object.values(vaultState.studentAuthByNis).find((rec) => {
      if (isSeedStudentId(rec.studentId)) return false;
      if (rec.isActivated) {
        return (
          rec.studentUid === verified.uid ||
          (Boolean(emailLower) && rec.googleEmail?.toLowerCase() === emailLower)
        );
      }
      return (
        verified.emailVerified &&
        Boolean(emailLower) &&
        !rec.studentUid &&
        rec.googleEmail?.toLowerCase() === emailLower
      );
    });

    if (!matched && hasReachableSqlSocket()) {
      try {
        const byUidRows = await db
          .select()
          .from(schema.students)
          .where(eq(schema.students.studentUid, verified.uid))
          .limit(5);
        let matchedRow = byUidRows.find((r) => !r.deletedAtIso);
        if (!matchedRow && emailLower && verified.emailVerified) {
          const byEmailRows = await db
            .select()
            .from(schema.students)
            .where(sql`lower(${schema.students.googleEmail}) = ${emailLower}`)
            .limit(5);
          matchedRow = byEmailRows.find(
            (r) => !r.deletedAtIso && (Boolean(r.isActivated) || !String(r.studentUid || '').trim())
          );
        }
        if (matchedRow) {
          let accessOpened = true;
          if (matchedRow.activeClassId) {
            const [clsRow] = await db
              .select({ accessOpened: schema.classes.accessOpened })
              .from(schema.classes)
              .where(eq(schema.classes.classId, matchedRow.activeClassId))
              .limit(1);
            if (clsRow) {
              accessOpened = Boolean(clsRow.accessOpened ?? true);
            }
          }
          matched = {
            nis: String(matchedRow.nis || ''),
            nisn: String(matchedRow.nisn || ''),
            studentId: String(matchedRow.studentId),
            studentUid: matchedRow.studentUid ? String(matchedRow.studentUid) : undefined,
            googleEmail: String(matchedRow.googleEmail || emailLower),
            fullName: String(matchedRow.fullName || ''),
            classId: String(matchedRow.activeClassId || ''),
            className: String(matchedRow.activeClassName || ''),
            gradeLevel: (matchedRow.activeGradeLevel as 'X' | 'XI' | 'XII') || 'X',
            accessOpened,
            status: (matchedRow.status as 'AKTIF' | 'PINDAH' | 'LULUS') || 'AKTIF',
            isActivated: Boolean(matchedRow.isActivated),
            failedAttempts: 0,
            lockedUntilMs: 0,
            sessionVersion: 1,
          };
          if (matched.nis) {
            vaultState.studentAuthByNis[matched.nis] = matched;
            saveVaultState(vaultState);
          }
        }
      } catch (err) {
        console.warn('SQL google-student-lookup fallback warning:', err);
      }
    }

    if (!matched) {
      res.json({
        status: 'ok',
        data: { linked: false, uid: verified.uid, email: emailLower },
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (matched.status !== 'AKTIF') {
      res.status(403).json({
        status: 'error',
        code: 'ERR_ACCOUNT_INACTIVE',
        message: 'Akun siswa ini sudah dinonaktifkan (status pindah atau lulus).',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (!matched.isActivated && !matched.accessOpened) {
      res.status(403).json({
        status: 'error',
        code: 'ERR_CLASS_CLOSED',
        message: 'Akses masuk untuk kelas Anda belum dibuka oleh Guru PAI.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const needsClaimInFirestore = !matched.isActivated || !matched.studentUid;

    if (needsClaimInFirestore) {
      try {
        await db
          .update(schema.students)
          .set({
            studentUid: verified.uid,
            googleEmail: emailLower || matched.googleEmail || '',
            isActivated: true,
            updatedAt: new Date(),
          })
          .where(eq(schema.students.studentId, matched.studentId));
        await db
          .update(schema.classEnrollments)
          .set({ studentUid: verified.uid, updatedAt: new Date() })
          .where(eq(schema.classEnrollments.studentId, matched.studentId));
        await db
          .update(schema.studentActivationRoster)
          .set({ isClaimed: true, claimedByUid: verified.uid, updatedAt: new Date() })
          .where(eq(schema.studentActivationRoster.studentId, matched.studentId));
        await syncStudentUidIntoTaskGroupsAndSubmissions(matched.studentId, verified.uid);
        matched.isActivated = true;
        matched.studentUid = verified.uid;
        matched.googleEmail = emailLower || matched.googleEmail;
        if (matched.nis) {
          vaultState.studentAuthByNis[matched.nis] = matched;
          saveVaultState(vaultState);
        }
        cachedAdminUnclaimedOptions = null;
      } catch (err) {
        console.warn('Pre-linked student claim SQL warning:', err);
      }
    }

    res.json({
      status: 'ok',
      data: {
        linked: true,
        needsClaimInFirestore,
        student: {
          studentId: matched.studentId,
          studentUid: verified.uid,
          googleEmail: emailLower || matched.googleEmail,
          nis: matched.nis,
          fullName: matched.fullName,
          classId: matched.classId,
          className: matched.className,
          gradeLevel: matched.gradeLevel,
        },
      },
      trace_id: crypto.randomUUID(),
    });
  });

  // 4b-bis. Verify NIS + NISN against imported student roster BEFORE opening Google account chooser
  app.post('/api/auth/verify-student-identity', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const { nis, nisn } = req.body as { nis?: string; nisn?: string };

    const cleanNis = String(nis || '').trim();
    const cleanNisn = String(nisn || '').trim().padStart(10, '0');
    if (!cleanNis || cleanNisn.replace(/\D/g, '').length !== 10) {
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message: 'NIS dan 10 digit NISN wajib diisi.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    let record = vaultState.studentAuthByNis[cleanNis];
    if (!record) {
      try {
        const [stuRow] = await db
          .select()
          .from(schema.students)
          .where(and(eq(schema.students.nis, cleanNis), sql`${schema.students.deletedAtIso} IS NULL`))
          .limit(1);
        if (stuRow) {
          let accessOpened = true;
          if (stuRow.activeClassId) {
            const [clsRow] = await db
              .select({ accessOpened: schema.classes.accessOpened })
              .from(schema.classes)
              .where(eq(schema.classes.classId, stuRow.activeClassId))
              .limit(1);
            if (clsRow) accessOpened = Boolean(clsRow.accessOpened);
          }
          const [idxRow] = await db
            .select()
            .from(schema.studentIdentityIndex)
            .where(eq(schema.studentIdentityIndex.nis, cleanNis))
            .limit(1);
          record = {
            nis: String(stuRow.nis || cleanNis),
            nisn: String(stuRow.nisn || '').padStart(10, '0'),
            studentId: String(stuRow.studentId),
            studentUid: stuRow.studentUid ? String(stuRow.studentUid) : undefined,
            googleEmail: stuRow.googleEmail ? String(stuRow.googleEmail) : undefined,
            fullName: String(stuRow.fullName || ''),
            classId: String(stuRow.activeClassId || ''),
            className: String(stuRow.activeClassName || ''),
            gradeLevel: (stuRow.activeGradeLevel as 'X' | 'XI' | 'XII') || 'X',
            accessOpened,
            status: (stuRow.status as 'AKTIF' | 'PINDAH' | 'LULUS') || 'AKTIF',
            isActivated: Boolean(stuRow.isActivated),
            failedAttempts: Number(idxRow?.failedAttempts || 0),
            lockedUntilMs: Number(idxRow?.lockedUntilMs || 0),
            sessionVersion: 1,
          };
          vaultState.studentAuthByNis[cleanNis] = record;
        }
      } catch (err) {
        console.warn('SQL verify-student-identity lookup warning:', err);
      }
    }

    if (!record) {
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: 'error',
        code: 'ERR_ACTIVATION_MISMATCH',
        message: 'NIS atau NISN tidak cocok.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (record.lockedUntilMs > Date.now()) {
      const mins = Math.ceil((record.lockedUntilMs - Date.now()) / 60000);
      await enforceUniformAuthTiming(startedAt);
      res.status(429).json({
        status: 'error',
        code: 'ERR_ACCOUNT_LOCKED',
        message: `Terlalu banyak percobaan. Coba lagi dalam ${mins} menit.`,
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (record.status !== 'AKTIF') {
      await enforceUniformAuthTiming(startedAt);
      res.status(403).json({
        status: 'error',
        code: 'ERR_ACCOUNT_INACTIVE',
        message: 'Akun siswa tidak aktif.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (!record.accessOpened) {
      await enforceUniformAuthTiming(startedAt);
      res.status(403).json({
        status: 'error',
        code: 'ERR_CLASS_CLOSED',
        message: 'Akses kelas belum dibuka Guru.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (record.nisn !== cleanNisn) {
      record.failedAttempts += 1;
      if (record.failedAttempts >= 5) {
        record.lockedUntilMs = Date.now() + 15 * 60 * 1000;
      }
      saveVaultState(vaultState);
      try {
        await db
          .update(schema.studentIdentityIndex)
          .set({
            failedAttempts: record.failedAttempts,
            lockedUntilMs: record.lockedUntilMs,
            updatedAt: new Date(),
          })
          .where(eq(schema.studentIdentityIndex.nis, cleanNis));
      } catch (err) {
        console.warn('SQL studentIdentityIndex lockout update warning:', err);
      }
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: 'error',
        code: 'ERR_ACTIVATION_MISMATCH',
        message: 'NIS atau NISN tidak cocok.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (record.isActivated && (record.studentUid || record.googleEmail)) {
      await enforceUniformAuthTiming(startedAt);
      res.status(409).json({
        status: 'error',
        code: 'ERR_ALREADY_ACTIVATED',
        message: 'Akun sudah aktif. Silakan masuk dengan Google.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    record.failedAttempts = 0;
    record.lockedUntilMs = 0;
    saveVaultState(vaultState);
    try {
      await db
        .update(schema.studentIdentityIndex)
        .set({
          failedAttempts: 0,
          lockedUntilMs: 0,
          updatedAt: new Date(),
        })
        .where(eq(schema.studentIdentityIndex.nis, cleanNis));
    } catch (err) {
      console.warn('SQL studentIdentityIndex reset warning:', err);
    }

    await enforceUniformAuthTiming(startedAt);
    res.json({
      status: 'ok',
      data: {
        verified: true,
        studentId: record.studentId,
        fullName: record.fullName,
        className: record.className,
      },
      trace_id: crypto.randomUUID(),
    });
  });

  // 4c. Student Activation by Claiming Imported NIS+NISN & Linking Personal Google Account
  app.post('/api/auth/activate-google', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const { idToken, nis, nisn } = req.body as {
      idToken?: string;
      nis?: string;
      nisn?: string;
    };

    const verified = await verifyFirebaseIdToken(String(idToken || ''));
    if (!verified || !verified.email || !verified.emailVerified) {
      await enforceUniformAuthTiming(startedAt);
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Login Google belum terverifikasi. Silakan pilih akun Google Anda terlebih dahulu.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const cleanNis = String(nis || '').trim();
    const cleanNisn = String(nisn || '').trim().padStart(10, '0');
    if (!cleanNis || cleanNisn.replace(/\D/g, '').length !== 10) {
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message: 'NIS dan NISN (10 digit) wajib diisi dengan benar.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const emailLower = verified.email.toLowerCase();
    const alreadyBoundToOther = Object.values(vaultState.studentAuthByNis).find(
      (rec) =>
        rec.isActivated &&
        rec.nis !== cleanNis &&
        (rec.studentUid === verified.uid || rec.googleEmail?.toLowerCase() === emailLower)
    );
    if (alreadyBoundToOther) {
      await enforceUniformAuthTiming(startedAt);
      res.status(409).json({
        status: 'error',
        code: 'ERR_DUPLICATE',
        message:
          'Akun Google ini sudah tertaut ke siswa lain. Gunakan akun Google milik Anda sendiri.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    let record = vaultState.studentAuthByNis[cleanNis];
    if (!record) {
      try {
        const [stuRow] = await db
          .select()
          .from(schema.students)
          .where(and(eq(schema.students.nis, cleanNis), sql`${schema.students.deletedAtIso} IS NULL`))
          .limit(1);
        if (stuRow) {
          let accessOpened = true;
          if (stuRow.activeClassId) {
            const [clsRow] = await db
              .select({ accessOpened: schema.classes.accessOpened })
              .from(schema.classes)
              .where(eq(schema.classes.classId, stuRow.activeClassId))
              .limit(1);
            if (clsRow) accessOpened = Boolean(clsRow.accessOpened);
          }
          const [idxRow] = await db
            .select()
            .from(schema.studentIdentityIndex)
            .where(eq(schema.studentIdentityIndex.nis, cleanNis))
            .limit(1);
          record = {
            nis: String(stuRow.nis || cleanNis),
            nisn: String(stuRow.nisn || '').padStart(10, '0'),
            studentId: String(stuRow.studentId),
            studentUid: stuRow.studentUid ? String(stuRow.studentUid) : undefined,
            googleEmail: stuRow.googleEmail ? String(stuRow.googleEmail) : undefined,
            fullName: String(stuRow.fullName || ''),
            classId: String(stuRow.activeClassId || ''),
            className: String(stuRow.activeClassName || ''),
            gradeLevel: (stuRow.activeGradeLevel as 'X' | 'XI' | 'XII') || 'X',
            accessOpened,
            status: (stuRow.status as 'AKTIF' | 'PINDAH' | 'LULUS') || 'AKTIF',
            isActivated: Boolean(stuRow.isActivated),
            failedAttempts: Number(idxRow?.failedAttempts || 0),
            lockedUntilMs: Number(idxRow?.lockedUntilMs || 0),
            sessionVersion: 1,
          };
          vaultState.studentAuthByNis[cleanNis] = record;
        }
      } catch (err) {
        console.warn('SQL activate-google lookup warning:', err);
      }
    }

    if (!record) {
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: 'error',
        code: 'ERR_ACTIVATION_MISMATCH',
        message: 'Kombinasi NIS dan NISN tidak cocok atau belum terdaftar pada kelas aktif.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (record.lockedUntilMs > Date.now()) {
      const mins = Math.ceil((record.lockedUntilMs - Date.now()) / 60000);
      await enforceUniformAuthTiming(startedAt);
      res.status(429).json({
        status: 'error',
        code: 'ERR_ACCOUNT_LOCKED',
        message: `Terlalu banyak percobaan gagal. Silakan coba kembali dalam ${mins} menit.`,
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (record.status !== 'AKTIF') {
      await enforceUniformAuthTiming(startedAt);
      res.status(403).json({
        status: 'error',
        code: 'ERR_ACCOUNT_INACTIVE',
        message: 'Akun siswa berstatus tidak aktif (pindah atau lulus).',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (!record.accessOpened) {
      await enforceUniformAuthTiming(startedAt);
      res.status(403).json({
        status: 'error',
        code: 'ERR_CLASS_CLOSED',
        message: 'Akses aktivasi untuk kelas Anda belum dibuka oleh Guru PAI.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (record.isActivated && record.studentUid && record.studentUid !== verified.uid) {
      await enforceUniformAuthTiming(startedAt);
      res.status(409).json({
        status: 'error',
        code: 'ERR_ALREADY_ACTIVATED',
        message:
          'NIS ini sudah tertaut ke akun Google lain. Minta Guru PAI menekan Reset Aktivasi bila ingin mengganti akun Google.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (record.nisn !== cleanNisn) {
      record.failedAttempts += 1;
      if (record.failedAttempts >= 5) {
        record.lockedUntilMs = Date.now() + 15 * 60 * 1000;
      }
      saveVaultState(vaultState);
      try {
        await db
          .update(schema.studentIdentityIndex)
          .set({
            failedAttempts: record.failedAttempts,
            lockedUntilMs: record.lockedUntilMs,
            updatedAt: new Date(),
          })
          .where(eq(schema.studentIdentityIndex.nis, cleanNis));
      } catch (err) {
        console.warn('SQL studentIdentityIndex activate lockout warning:', err);
      }
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: 'error',
        code: 'ERR_ACTIVATION_MISMATCH',
        message: 'Kombinasi NIS dan NISN tidak cocok atau belum terdaftar pada kelas aktif.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    record.isActivated = true;
    record.studentUid = verified.uid;
    record.googleEmail = emailLower;
    record.failedAttempts = 0;
    record.lockedUntilMs = 0;
    saveVaultState(vaultState);
    try {
      await db
        .update(schema.studentIdentityIndex)
        .set({
          failedAttempts: 0,
          lockedUntilMs: 0,
          updatedAt: new Date(),
        })
        .where(eq(schema.studentIdentityIndex.nis, cleanNis));
    } catch (err) {
      console.warn('SQL studentIdentityIndex activate reset warning:', err);
    }

    let firestoreUpdatedByServer = false;
    if (hasReachableSqlSocket()) {
      try {
      await db
        .update(schema.students)
        .set({
          studentUid: verified.uid,
          googleEmail: emailLower,
          isActivated: true,
          updatedAt: new Date(),
        })
        .where(eq(schema.students.studentId, record.studentId));
      await db
        .update(schema.classEnrollments)
        .set({
          studentUid: verified.uid,
          updatedAt: new Date(),
        })
        .where(eq(schema.classEnrollments.studentId, record.studentId));
      await db
        .update(schema.studentActivationRoster)
        .set({
          isClaimed: true,
          claimedByUid: verified.uid,
          updatedAt: new Date(),
        })
        .where(eq(schema.studentActivationRoster.studentId, record.studentId));
      await syncStudentUidIntoTaskGroupsAndSubmissions(record.studentId, verified.uid);
      firestoreUpdatedByServer = true;
    } catch (err) {
      if (isSqlConnectionUnavailableError(err)) {
        markSqlConnectionUnavailable(err);
      } else {
        console.warn('SQL student Google link warning:', err instanceof Error ? err.message : String(err));
      }
    }
    }
    cachedAdminUnclaimedOptions = null;

    await enforceUniformAuthTiming(startedAt);
    res.json({
      status: 'ok',
      data: {
        studentId: record.studentId,
        studentUid: verified.uid,
        googleEmail: emailLower,
        nis: record.nis,
        nisn: record.nisn,
        fullName: record.fullName,
        classId: record.classId,
        className: record.className,
        gradeLevel: record.gradeLevel,
        firestoreUpdatedByServer,
      },
      trace_id: crypto.randomUUID(),
    });
  });

  // 4d. Authenticated Unclaimed Student Picker Options (Opsi A: Pilih Kelas & Nama setelah Google Sign-In, TANPA NIS/NISN)
  const GRADE_SORT_ORDER: Record<'X' | 'XI' | 'XII', number> = { X: 1, XI: 2, XII: 3 };
  const compareClassNatural = (
    a: { gradeLevel: 'X' | 'XI' | 'XII'; className: string },
    b: { gradeLevel: 'X' | 'XI' | 'XII'; className: string }
  ): number => {
    const gDiff = (GRADE_SORT_ORDER[a.gradeLevel] ?? 9) - (GRADE_SORT_ORDER[b.gradeLevel] ?? 9);
    if (gDiff !== 0) return gDiff;
    return String(a.className || '').localeCompare(String(b.className || ''), 'id', {
      numeric: true,
      sensitivity: 'base',
    });
  };

  let cachedAdminUnclaimedOptions: {
    savedAtMs: number;
    classes: Array<{
      classId: string;
      className: string;
      gradeLevel: 'X' | 'XI' | 'XII';
      unclaimedCount: number;
    }>;
    students: Array<{
      studentId: string;
      fullName: string;
      classId: string;
      className: string;
      gradeLevel: 'X' | 'XI' | 'XII';
    }>;
  } | null = null;
  const UNCLAIMED_SERVER_CACHE_TTL_MS = 60 * 1000;

  app.post('/api/auth/unclaimed-student-options', async (req: Request, res: Response) => {
    const { idToken } = req.body as { idToken?: string };
    const verified = await verifyFirebaseIdToken(String(idToken || ''));
    if (!verified || !verified.email) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Masuk dengan akun Google terlebih dahulu untuk memilih kelas dan nama Anda.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const emailLower = verified.email.toLowerCase();

    // Cek apakah akun Google ini sudah tertaut ke siswa aktif lain (abaikan data contoh/seed)
    const isSeedClassId = (id: string) =>
      id === 'cls_xe1' || id === 'cls_xifm21' || id === 'cls_xiif1';
    const isSeedStudentId = (id: string) => /^stu_1[01]0\d$/.test(id);
    const boundVault = Object.values(vaultState.studentAuthByNis).find(
      (rec) =>
        !isSeedStudentId(rec.studentId) &&
        rec.isActivated &&
        !rec.studentUid?.startsWith('sim_') &&
        (rec.studentUid === verified.uid || (Boolean(emailLower) && rec.googleEmail?.toLowerCase() === emailLower))
    );
    if (boundVault) {
      res.status(409).json({
        status: 'error',
        code: 'ERR_ALREADY_ACTIVATED',
        message: 'Akun Google ini sudah terhubung ke data siswa. Silakan muat ulang atau masuk ulang.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (hasReachableSqlSocket()) {
      try {
        const [byUidRows, byEmailRows] = await Promise.all([
        db
          .select()
          .from(schema.students)
          .where(eq(schema.students.studentUid, verified.uid))
          .limit(5),
        verified.emailVerified
          ? db
              .select()
              .from(schema.students)
              .where(sql`lower(${schema.students.googleEmail}) = ${emailLower}`)
              .limit(5)
          : Promise.resolve([]),
      ]);
      const isActiveBound = (rows: typeof byUidRows) =>
        rows.some((r) => !r.deletedAtIso && r.status === 'AKTIF' && Boolean(r.isActivated));
      if (isActiveBound(byUidRows) || isActiveBound(byEmailRows)) {
        res.status(409).json({
          status: 'error',
          code: 'ERR_ALREADY_ACTIVATED',
          message: 'Akun Google ini sudah terhubung ke data siswa. Silakan masuk ulang.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
    } catch (err) {
      if (isSqlConnectionUnavailableError(err)) {
        markSqlConnectionUnavailable(err);
      } else {
        console.warn('Cek duplikat akun Google pada unclaimed-student-options warning:', err);
      }
    }
    }

    interface SafeClassOption {
      classId: string;
      className: string;
      gradeLevel: 'X' | 'XI' | 'XII';
      unclaimedCount: number;
    }
    interface SafeStudentOption {
      studentId: string;
      fullName: string;
      classId: string;
      className: string;
      gradeLevel: 'X' | 'XI' | 'XII';
    }

    const classMap = new Map<string, SafeClassOption>();
    const studentList: SafeStudentOption[] = [];

    if (
      cachedAdminUnclaimedOptions &&
      Date.now() - cachedAdminUnclaimedOptions.savedAtMs < UNCLAIMED_SERVER_CACHE_TTL_MS
    ) {
      cachedAdminUnclaimedOptions.classes.forEach((c) => classMap.set(c.classId, { ...c }));
      studentList.push(...cachedAdminUnclaimedOptions.students.map((s) => ({ ...s })));
    } else if (hasReachableSqlSocket()) {
      try {
        const [semRows, clsRows, stuRows] = await Promise.all([
          db.select().from(schema.semesters),
          db.select().from(schema.classes),
          db.select().from(schema.students).where(eq(schema.students.status, 'AKTIF')),
        ]);

        const runningSemesterIds = new Set<string>();
        semRows.forEach((s) => {
          if (s.status === 'BERJALAN') {
            runningSemesterIds.add(String(s.semesterId));
          }
        });

        const allOpenClasses: Array<{
          classId: string;
          className: string;
          gradeLevel: 'X' | 'XI' | 'XII';
          semesterId: string;
        }> = [];

        clsRows.forEach((c) => {
          if (c.deletedAtIso) return;
          if (c.isActive === false) return;
          if (c.accessOpened === false) return;
          allOpenClasses.push({
            classId: String(c.classId),
            className: String(c.className || c.classId).trim(),
            gradeLevel: (c.gradeLevel as 'X' | 'XI' | 'XII') || 'X',
            semesterId: String(c.semesterId || ''),
          });
        });

        const preferredOpenClasses =
          runningSemesterIds.size > 0
            ? allOpenClasses.filter((c) => !c.semesterId || runningSemesterIds.has(c.semesterId))
            : allOpenClasses;
        const activeOpenClasses =
          preferredOpenClasses.length > 0 ? preferredOpenClasses : allOpenClasses;

        activeOpenClasses.forEach((c) => {
          classMap.set(c.classId, {
            classId: c.classId,
            className: c.className,
            gradeLevel: c.gradeLevel,
            unclaimedCount: 0,
          });
        });

        const classIdByName = new Map<string, SafeClassOption>();
        classMap.forEach((c) => {
          classIdByName.set(c.className.trim().toLowerCase(), c);
        });

        stuRows.forEach((d) => {
          if (d.deletedAtIso) return;
          if (d.isActivated) return;
          if (String(d.studentUid || '').trim()) return;

          const studentId = String(d.studentId);
          const fullName = String(d.fullName || '').trim();
          if (!fullName) return;

          const rawClassId = String(d.activeClassId || '').trim();
          const rawClassName = String(d.activeClassName || '').trim();
          const matchedClass =
            (rawClassId ? classMap.get(rawClassId) : undefined) ||
            (rawClassName ? classIdByName.get(rawClassName.toLowerCase()) : undefined);

          if (!matchedClass) return;

          matchedClass.unclaimedCount += 1;
          studentList.push({
            studentId,
            fullName,
            classId: matchedClass.classId,
            className: matchedClass.className,
            gradeLevel: matchedClass.gradeLevel,
          });
        });

        if (classMap.size > 0 || studentList.length > 0) {
          cachedAdminUnclaimedOptions = {
            savedAtMs: Date.now(),
            classes: Array.from(classMap.values()).map((c) => ({ ...c })),
            students: studentList.map((s) => ({ ...s })),
          };
        }
      } catch (err) {
        console.warn('SQL unclaimed-student-options query warning:', err);
      }
    }

    // Fallback ke VaultState non-seed jika Admin SDK tidak tersedia dan guru sudah menyinkronkan data asli
    if (classMap.size === 0 && studentList.length === 0) {
      Object.values(vaultState.classesById || {}).forEach((cls) => {
        if (!cls.accessOpened || isSeedClassId(cls.classId)) return;
        classMap.set(cls.classId, {
          classId: cls.classId,
          className: cls.className,
          gradeLevel: cls.gradeLevel || 'X',
          unclaimedCount: 0,
        });
      });

      Object.values(vaultState.studentAuthByNis).forEach((rec) => {
        if (isSeedStudentId(rec.studentId) || isSeedClassId(rec.classId)) return;
        if (rec.status !== 'AKTIF' || rec.isActivated || rec.studentUid || rec.googleEmail) return;
        if (!rec.accessOpened) return;
        const cid = rec.classId || rec.className;
        if (!cid || !rec.fullName) return;
        let clsOpt = classMap.get(cid);
        if (!clsOpt) {
          clsOpt = {
            classId: cid,
            className: rec.className || cid,
            gradeLevel: rec.gradeLevel || 'X',
            unclaimedCount: 0,
          };
          classMap.set(cid, clsOpt);
        }
        clsOpt.unclaimedCount += 1;
        studentList.push({
          studentId: rec.studentId,
          fullName: rec.fullName,
          classId: clsOpt.classId,
          className: clsOpt.className,
          gradeLevel: clsOpt.gradeLevel,
        });
      });
    }

    const sortedClasses = Array.from(classMap.values()).sort(compareClassNatural);
    const sortedStudents = [...studentList].sort((a, b) =>
      a.fullName.localeCompare(b.fullName, 'id', { sensitivity: 'base' })
    );

    res.json({
      status: 'ok',
      data: {
        classes: sortedClasses,
        students: sortedStudents,
      },
      trace_id: crypto.randomUUID(),
    });
  });

  // 4e. Atomic Claim Student Profile by Verified Google Sign-In + Class & Name Choice (No NIS/NISN required)
  app.post('/api/auth/claim-google-by-name', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const { idToken, studentId, confirmedByStudent } = req.body as {
      idToken?: string;
      studentId?: string;
      confirmedByStudent?: boolean;
    };

    const verified = await verifyFirebaseIdToken(String(idToken || ''));
    if (!verified || !verified.email || !verified.emailVerified) {
      await enforceUniformAuthTiming(startedAt);
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Login Google belum terverifikasi. Silakan pilih akun Google Anda terlebih dahulu.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const cleanStudentId = String(studentId || '').trim();
    if (!cleanStudentId || confirmedByStudent !== true) {
      await enforceUniformAuthTiming(startedAt);
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message: 'Pilih kelas, nama Anda, dan centang pernyataan konfirmasi sebelum melanjutkan.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const isSeedStudentId = (id: string) => /^stu_1[01]0\d$/.test(id);
    const emailLower = verified.email.toLowerCase();
    const alreadyBoundInVault = Object.values(vaultState.studentAuthByNis).find(
      (rec) =>
        !isSeedStudentId(rec.studentId) &&
        rec.isActivated &&
        rec.studentId !== cleanStudentId &&
        (rec.studentUid === verified.uid || rec.googleEmail?.toLowerCase() === emailLower)
    );
    if (alreadyBoundInVault) {
      await enforceUniformAuthTiming(startedAt);
      res.status(409).json({
        status: 'error',
        code: 'ERR_DUPLICATE',
        message:
          'Akun Google ini sudah tertaut ke siswa lain. Gunakan akun Google milik Anda sendiri.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (hasReachableSqlSocket()) {
      try {
        const [byUidRows, byEmailRows] = await Promise.all([
        db.select().from(schema.students).where(eq(schema.students.studentUid, verified.uid)).limit(2),
        db
          .select()
          .from(schema.students)
          .where(sql`lower(${schema.students.googleEmail}) = ${emailLower}`)
          .limit(2),
      ]);
      const conflictRow = [...byUidRows, ...byEmailRows].find(
        (r) => r.studentId !== cleanStudentId && !r.deletedAtIso && Boolean(r.isActivated)
      );
      if (conflictRow) {
        await enforceUniformAuthTiming(startedAt);
        res.status(409).json({
          status: 'error',
          code: 'ERR_DUPLICATE',
          message:
            'Akun Google ini sudah tertaut ke siswa lain. Gunakan akun Google milik Anda sendiri.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
    } catch (err) {
      if (isSqlConnectionUnavailableError(err)) {
        markSqlConnectionUnavailable(err);
      } else {
        console.warn('Cek konflik Google di SQL saat claim-google-by-name:', err);
      }
    }
    }

    let claimedData: {
      studentId: string;
      nis: string;
      fullName: string;
      classId: string;
      className: string;
      gradeLevel: 'X' | 'XI' | 'XII';
    } | null = null;
    let firestoreUpdatedByServer = false;

    if (hasReachableSqlSocket()) {
      try {
        claimedData = await db.transaction(async (tx) => {
        const [d] = await tx
          .select()
          .from(schema.students)
          .where(eq(schema.students.studentId, cleanStudentId))
          .limit(1);
        if (!d) {
          throw new Error('ERR_NOT_FOUND');
        }
        if (d.deletedAtIso || d.status !== 'AKTIF') {
          throw new Error('ERR_ACCOUNT_INACTIVE');
        }

        const existingUid = String(d.studentUid || '').trim();
        if (existingUid && existingUid !== verified.uid) {
          throw new Error('ERR_ALREADY_ACTIVATED');
        }
        if (d.isActivated && !existingUid) {
          throw new Error('ERR_ALREADY_ACTIVATED');
        }

        const classId = String(d.activeClassId || '').trim();
        let className = String(d.activeClassName || '').trim();
        let gradeLevel = (d.activeGradeLevel as 'X' | 'XI' | 'XII') || 'X';
        if (classId) {
          const [clsData] = await tx
            .select()
            .from(schema.classes)
            .where(eq(schema.classes.classId, classId))
            .limit(1);
          if (clsData) {
            if (clsData.deletedAtIso || clsData.accessOpened === false) {
              throw new Error('ERR_CLASS_CLOSED');
            }
            if (clsData.className) className = String(clsData.className);
            if (clsData.gradeLevel) gradeLevel = clsData.gradeLevel as 'X' | 'XI' | 'XII';
          }
        }

        await tx
          .update(schema.students)
          .set({
            studentUid: verified.uid,
            googleEmail: emailLower,
            isActivated: true,
            updatedAt: new Date(),
          })
          .where(eq(schema.students.studentId, cleanStudentId));

        await tx
          .update(schema.studentActivationRoster)
          .set({
            isClaimed: true,
            claimedByUid: verified.uid,
            updatedAt: new Date(),
          })
          .where(eq(schema.studentActivationRoster.studentId, cleanStudentId));

        return {
          studentId: String(d.studentId),
          nis: String(d.nis || ''),
          fullName: String(d.fullName || ''),
          classId,
          className,
          gradeLevel,
        };
      });
      firestoreUpdatedByServer = true;
    } catch (err) {
      const errCode = err instanceof Error ? err.message : '';
      if (errCode === 'ERR_NOT_FOUND') {
        await enforceUniformAuthTiming(startedAt);
        res.status(404).json({
          status: 'error',
          code: 'ERR_NOT_FOUND',
          message: 'Data siswa tidak ditemukan. Silakan muat ulang daftar kelas dan nama.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      if (errCode === 'ERR_ACCOUNT_INACTIVE') {
        await enforceUniformAuthTiming(startedAt);
        res.status(403).json({
          status: 'error',
          code: 'ERR_ACCOUNT_INACTIVE',
          message: 'Data siswa ini sudah tidak aktif (pindah atau lulus).',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      if (errCode === 'ERR_CLASS_CLOSED') {
        await enforceUniformAuthTiming(startedAt);
        res.status(403).json({
          status: 'error',
          code: 'ERR_CLASS_CLOSED',
          message: 'Akses aktivasi untuk kelas ini sedang ditutup oleh Guru PAI.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      if (errCode === 'ERR_ALREADY_ACTIVATED') {
        await enforceUniformAuthTiming(startedAt);
        res.status(409).json({
          status: 'error',
          code: 'ERR_ALREADY_ACTIVATED',
          message:
            'Nama siswa ini sudah ditautkan oleh akun Google lain. Jika keliru, minta Guru PAI menekan Reset Aktivasi.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      if (isSqlConnectionUnavailableError(err)) {
        markSqlConnectionUnavailable(err);
      } else {
        console.warn('SQL claim-google-by-name transaction fallback:', err);
      }
    }
    }

    // Sinkronkan VaultState & tangani fallback bila DB tidak mengembalikan record (abaikan data seed)
    const vaultMatch = Object.values(vaultState.studentAuthByNis).find(
      (rec) => !isSeedStudentId(rec.studentId) && rec.studentId === cleanStudentId
    );
    if (!claimedData) {
      if (!vaultMatch) {
        await enforceUniformAuthTiming(startedAt);
        res.status(404).json({
          status: 'error',
          code: 'ERR_NOT_FOUND',
          message: 'Data siswa belum tersinkronisasi. Minta Guru PAI membuka halaman Kelola Siswa.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      if (vaultMatch.status !== 'AKTIF') {
        await enforceUniformAuthTiming(startedAt);
        res.status(403).json({
          status: 'error',
          code: 'ERR_ACCOUNT_INACTIVE',
          message: 'Akun siswa berstatus tidak aktif.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      if (!vaultMatch.accessOpened) {
        await enforceUniformAuthTiming(startedAt);
        res.status(403).json({
          status: 'error',
          code: 'ERR_CLASS_CLOSED',
          message: 'Akses kelas ini sedang ditutup oleh Guru PAI.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      if (
        vaultMatch.isActivated &&
        ((vaultMatch.studentUid && vaultMatch.studentUid !== verified.uid) ||
          (vaultMatch.googleEmail && vaultMatch.googleEmail.toLowerCase() !== emailLower))
      ) {
        await enforceUniformAuthTiming(startedAt);
        res.status(409).json({
          status: 'error',
          code: 'ERR_ALREADY_ACTIVATED',
          message:
            'Nama siswa ini sudah ditautkan ke akun Google lain. Minta Guru PAI menekan Reset Aktivasi jika keliru.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      claimedData = {
        studentId: vaultMatch.studentId,
        nis: vaultMatch.nis,
        fullName: vaultMatch.fullName,
        classId: vaultMatch.classId,
        className: vaultMatch.className,
        gradeLevel: vaultMatch.gradeLevel,
      };
    }

    if (vaultMatch) {
      vaultMatch.isActivated = true;
      vaultMatch.studentUid = verified.uid;
      vaultMatch.googleEmail = emailLower;
      vaultMatch.failedAttempts = 0;
      vaultMatch.lockedUntilMs = 0;
      saveVaultState(vaultState);
    }

    if (firestoreUpdatedByServer) {
      try {
        await db
          .update(schema.classEnrollments)
          .set({
            studentUid: verified.uid,
            updatedAt: new Date(),
          })
          .where(eq(schema.classEnrollments.studentId, claimedData.studentId));
        await syncStudentUidIntoTaskGroupsAndSubmissions(claimedData.studentId, verified.uid);
      } catch (err) {
        console.warn('Sync enrollments/taskGroups setelah claim-google-by-name warning:', err);
      }
    }

    cachedAdminUnclaimedOptions = null;
    await enforceUniformAuthTiming(startedAt);
    res.json({
      status: 'ok',
      data: {
        studentId: claimedData.studentId,
        studentUid: verified.uid,
        googleEmail: emailLower,
        nis: claimedData.nis,
        fullName: claimedData.fullName,
        classId: claimedData.classId,
        className: claimedData.className,
        gradeLevel: claimedData.gradeLevel,
        firestoreUpdatedByServer,
      },
      trace_id: crypto.randomUUID(),
    });
  });

  // 5. Student Single-Door NIS Login (BR-41, Anti-Enumeration, 5x/15m Lockout)
  app.post('/api/auth/login-nis', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const { nis, password } = req.body as { nis?: string; password?: string };
    const cleanNis = String(nis || '').trim();
    const cleanPass = String(password || '');

    const record = vaultState.studentAuthByNis[cleanNis];
    if (!record) {
      // Dummy scrypt computation to equalize CPU timing against existing accounts
      hashPasswordScrypt(cleanPass || 'dummy', '0123456789abcdef0123456789abcdef');
      await enforceUniformAuthTiming(startedAt);
      res.status(401).json({
        status: 'error',
        code: 'ERR_INVALID_CREDENTIALS',
        message: 'Identitas atau kata sandi belum sesuai.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (record.lockedUntilMs > Date.now()) {
      const mins = Math.ceil((record.lockedUntilMs - Date.now()) / 60000);
      await enforceUniformAuthTiming(startedAt);
      res.status(429).json({
        status: 'error',
        code: 'ERR_ACCOUNT_LOCKED',
        message: `Akun dikunci sementara selama ${mins} menit karena 5 kali gagal masuk.`,
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (!record.isActivated || !record.passwordHash || !record.passwordSalt) {
      await enforceUniformAuthTiming(startedAt);
      res.status(401).json({
        status: 'error',
        code: 'ERR_INVALID_CREDENTIALS',
        message: 'Identitas atau kata sandi belum sesuai (pastikan akun sudah diaktivasi).',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const valid = verifyPasswordScrypt(cleanPass, record.passwordSalt, record.passwordHash);
    if (!valid) {
      record.failedAttempts += 1;
      if (record.failedAttempts >= 5) {
        record.lockedUntilMs = Date.now() + 15 * 60 * 1000;
      }
      saveVaultState(vaultState);
      await enforceUniformAuthTiming(startedAt);
      res.status(401).json({
        status: 'error',
        code: 'ERR_INVALID_CREDENTIALS',
        message: 'Identitas atau kata sandi belum sesuai.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (record.status !== 'AKTIF') {
      await enforceUniformAuthTiming(startedAt);
      res.status(403).json({
        status: 'error',
        code: 'ERR_ACCOUNT_INACTIVE',
        message: 'Akun siswa sudah dinonaktifkan (status pindah atau lulus).',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    record.failedAttempts = 0;
    record.lockedUntilMs = 0;
    saveVaultState(vaultState);

    let customToken: string | null = null;
    if (adminReady) {
      try {
        customToken = await getAdminAuth().createCustomToken(record.studentId, {
          role: 'SISWA',
          studentId: record.studentId,
        });
      } catch {
        // Fallback to verified session payload
      }
    }

    await enforceUniformAuthTiming(startedAt);
    res.json({
      status: 'ok',
      data: {
        studentId: record.studentId,
        nis: record.nis,
        fullName: record.fullName,
        classId: record.classId,
        className: record.className,
        gradeLevel: record.gradeLevel,
        customToken,
      },
      trace_id: crypto.randomUUID(),
    });
  });

  // 6. Student Change Password & Teacher Account Reset / Session Revocation (BR-16, BR-49, FT-05)
  app.post('/api/auth/change-student-password', async (req: Request, res: Response) => {
    const { nis, oldPassword, newPassword } = req.body as {
      nis?: string;
      oldPassword?: string;
      newPassword?: string;
    };
    const cleanNis = String(nis || '').trim();
    const record = vaultState.studentAuthByNis[cleanNis];

    if (!record || !record.passwordSalt || !record.passwordHash) {
      res.status(400).json({
        status: 'error',
        code: 'ERR_INVALID_CREDENTIALS',
        message: 'Kata sandi lama tidak sesuai.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (!newPassword || newPassword.length < 6) {
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message: 'Kata sandi baru siswa minimal 6 karakter.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (!verifyPasswordScrypt(String(oldPassword || ''), record.passwordSalt, record.passwordHash)) {
      res.status(400).json({
        status: 'error',
        code: 'ERR_INVALID_CREDENTIALS',
        message: 'Kata sandi lama tidak sesuai.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const { salt, hash } = hashPasswordScrypt(newPassword);
    record.passwordSalt = salt;
    record.passwordHash = hash;
    saveVaultState(vaultState);

    if (adminReady) {
      try {
        await getAdminAuth().updateUser(record.studentId, { password: newPassword });
      } catch {
        // Ignore if not yet in Firebase Auth
      }
    }

    res.json({
      status: 'ok',
      data: { updated: true },
      trace_id: crypto.randomUUID(),
    });
  });

  app.post('/api/auth/revoke-or-reset-student', async (req: Request, res: Response) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Autentikasi Guru / Pemilik diperlukan untuk mengubah status akun siswa.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }
    const { nis, studentId, mode } = req.body as {
      nis?: string;
      studentId?: string;
      mode?: 'RESET_ACTIVATION' | 'DEACTIVATE_PINDAH_LULUS' | 'REACTIVATE';
    };
    const cleanNis = String(nis || '').trim();
    const cleanStudentId = String(studentId || '').trim();
    let record = cleanNis ? vaultState.studentAuthByNis[cleanNis] : undefined;
    let resolvedStudentId = cleanStudentId || record?.studentId || '';
    let resolvedNis = cleanNis || record?.nis || '';
    let linkedGoogleUid = record?.studentUid;

    try {
      const stuLookup = resolvedStudentId
        ? await db
            .select()
            .from(schema.students)
            .where(eq(schema.students.studentId, resolvedStudentId))
            .limit(1)
        : resolvedNis
          ? await db
              .select()
              .from(schema.students)
              .where(eq(schema.students.nis, resolvedNis))
              .limit(1)
          : [];
      const stuRow = stuLookup[0];
      if (stuRow) {
        resolvedStudentId = String(stuRow.studentId);
        resolvedNis = String(stuRow.nis || resolvedNis);
        const uidVal = String(stuRow.studentUid || '').trim();
        if (uidVal) linkedGoogleUid = uidVal;
        if (!record && resolvedNis) {
          record = vaultState.studentAuthByNis[resolvedNis];
        }
      }

      if (resolvedStudentId || resolvedNis) {
        if (mode === 'RESET_ACTIVATION') {
          if (resolvedStudentId) {
            await db
              .update(schema.students)
              .set({
                isActivated: false,
                studentUid: '',
                googleEmail: '',
                updatedAt: new Date(),
              })
              .where(eq(schema.students.studentId, resolvedStudentId));
            await db
              .update(schema.classEnrollments)
              .set({
                studentUid: '',
                updatedAt: new Date(),
              })
              .where(eq(schema.classEnrollments.studentId, resolvedStudentId));
            await db
              .update(schema.studentActivationRoster)
              .set({
                isClaimed: false,
                claimedByUid: '',
                updatedAt: new Date(),
              })
              .where(eq(schema.studentActivationRoster.studentId, resolvedStudentId));
          }
          if (resolvedNis) {
            await db
              .update(schema.studentIdentityIndex)
              .set({
                failedAttempts: 0,
                lockedUntilMs: 0,
                updatedAt: new Date(),
              })
              .where(eq(schema.studentIdentityIndex.nis, resolvedNis));
          }
        } else if (mode === 'DEACTIVATE_PINDAH_LULUS') {
          if (resolvedStudentId) {
            await db
              .update(schema.students)
              .set({
                status: 'PINDAH',
                updatedAt: new Date(),
              })
              .where(eq(schema.students.studentId, resolvedStudentId));
            await db
              .update(schema.studentActivationRoster)
              .set({
                status: 'PINDAH',
                updatedAt: new Date(),
              })
              .where(eq(schema.studentActivationRoster.studentId, resolvedStudentId));
          }
        } else if (mode === 'REACTIVATE') {
          if (resolvedStudentId) {
            await db
              .update(schema.students)
              .set({
                status: 'AKTIF',
                updatedAt: new Date(),
              })
              .where(eq(schema.students.studentId, resolvedStudentId));
            await db
              .update(schema.studentActivationRoster)
              .set({
                status: 'AKTIF',
                updatedAt: new Date(),
              })
              .where(eq(schema.studentActivationRoster.studentId, resolvedStudentId));
          }
        }
      }
    } catch (sqlErr) {
      console.warn('SQL revoke-or-reset-student persistence warning:', sqlErr);
    }

    if (record) {
      if (mode === 'RESET_ACTIVATION') {
        record.isActivated = false;
        record.studentUid = undefined;
        record.googleEmail = undefined;
        record.passwordHash = undefined;
        record.passwordSalt = undefined;
        record.failedAttempts = 0;
        record.lockedUntilMs = 0;
      } else if (mode === 'DEACTIVATE_PINDAH_LULUS') {
        record.status = 'PINDAH';
        record.sessionVersion += 1;
      } else if (mode === 'REACTIVATE') {
        record.status = 'AKTIF';
      }
      saveVaultState(vaultState);
    }
    cachedAdminUnclaimedOptions = null;
    invalidateTeacherSqlCache();

    if (adminReady && hasAdminServiceAccount && (resolvedStudentId || linkedGoogleUid)) {
      try {
        const adminAuth = getAdminAuth();
        const targetUid = linkedGoogleUid || resolvedStudentId || '';
        if (targetUid) {
          await adminAuth.revokeRefreshTokens(targetUid);
        }
        if (resolvedStudentId && !linkedGoogleUid) {
          if (mode === 'DEACTIVATE_PINDAH_LULUS') {
            await adminAuth.updateUser(resolvedStudentId, { disabled: true });
          } else if (mode === 'REACTIVATE') {
            await adminAuth.updateUser(resolvedStudentId, { disabled: false });
          }
        }
      } catch {
        // User may not exist in Firebase Auth yet
      }
    }

    res.json({
      status: 'ok',
      data: { revoked: true },
      trace_id: crypto.randomUUID(),
    });
  });

  // Shared Real-Time Sync Signal State & Emitter (used by /api/uh/submit-attempt, /api/db, and /api/realtime/*)
  type RealtimeDomain =
    | 'assessments'
    | 'deadlines'
    | 'uhQuestions'
    | 'materials'
    | 'chapters'
    | 'submissions'
    | 'uhAttempts'
    | 'scores'
    | 'reportGrades'
    | 'taskGroups'
    | 'tahfidzTargets'
    | 'tahfidzSubmissions'
    | 'seasonalPrograms'
    | 'seasonalReports'
    | 'seasonalJournals'
    | 'attendanceSessions'
    | 'attendanceEntries'
    | 'notifications'
    | 'semesters'
    | 'settings'
    | 'teacherProfiles'
    | 'chatRooms'
    | 'chatMessages';

  type RealtimeScope = 'TEACHER' | 'USER' | 'CLASS' | 'GRADE' | 'ALL_STUDENTS';

  interface RealtimeSseClient {
    clientId: string;
    uid: string;
    role: 'OWNER' | 'GURU' | 'SISWA';
    teacherUid: string;
    classId?: string;
    gradeLevel?: 'X' | 'XI' | 'XII';
    res: Response;
  }

  const realtimeClients = new Map<string, RealtimeSseClient>();
  const domainVersionsByTeacher = new Map<string, Record<string, number>>();
  const VALID_REALTIME_DOMAINS = new Set<string>([
    'assessments',
    'deadlines',
    'uhQuestions',
    'materials',
    'chapters',
    'submissions',
    'uhAttempts',
    'scores',
    'reportGrades',
    'taskGroups',
    'tahfidzTargets',
    'tahfidzSubmissions',
    'seasonalPrograms',
    'seasonalReports',
    'seasonalJournals',
    'attendanceSessions',
    'attendanceEntries',
    'notifications',
    'semesters',
    'settings',
    'teacherProfiles',
    'chatRooms',
    'chatMessages',
  ]);

  const sendSseFrame = (res: Response, eventName: string, data: unknown) => {
    try {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      // Connection already closed
    }
  };

  setInterval(() => {
    for (const [cid, client] of realtimeClients.entries()) {
      try {
        client.res.write(': keepalive\n\n');
      } catch {
        realtimeClients.delete(cid);
      }
    }
  }, 25_000).unref();

  const emitRealtimeSignal = (input: SqlRealtimeEmitInput): { deliveredCount: number; atMs: number } => {
    const domains = Array.isArray(input.domains)
      ? Array.from(new Set(input.domains.filter((d) => VALID_REALTIME_DOMAINS.has(d))))
      : [];
    const atMs = Date.now();
    if (!input.teacherUid || domains.length === 0) {
      return { deliveredCount: 0, atMs };
    }
    const scope = input.scope;
    const versionMap = domainVersionsByTeacher.get(input.teacherUid) || {};
    if (scope === 'CLASS' || scope === 'GRADE' || scope === 'ALL_STUDENTS') {
      for (const dom of domains) {
        versionMap[dom] = atMs;
      }
      domainVersionsByTeacher.set(input.teacherUid, versionMap);
    }

    const targetUidSet = new Set<string>();
    if (input.targetUid) targetUidSet.add(String(input.targetUid));
    if (Array.isArray(input.targetUids)) {
      input.targetUids.slice(0, 30).forEach((u) => {
        if (u) targetUidSet.add(String(u));
      });
    }

    const payload = {
      eventId: crypto.randomUUID(),
      atMs,
      scope,
      ...(input.classId ? { classId: String(input.classId) } : {}),
      ...(input.gradeLevel ? { gradeLevel: input.gradeLevel } : {}),
      domains,
      ...(input.label ? { label: String(input.label).slice(0, 140) } : {}),
    };

    let deliveredCount = 0;
    for (const client of realtimeClients.values()) {
      if (input.excludeUid && client.uid === input.excludeUid) continue;
      if (client.teacherUid && client.teacherUid !== input.teacherUid) continue;

      let matched = false;
      if (scope === 'TEACHER') {
        matched = client.role === 'OWNER' || client.role === 'GURU';
      } else if (scope === 'USER') {
        matched = targetUidSet.has(client.uid);
      } else if (scope === 'CLASS') {
        matched = client.role === 'SISWA' && Boolean(input.classId && client.classId === input.classId);
      } else if (scope === 'GRADE') {
        matched =
          client.role === 'SISWA' && Boolean(input.gradeLevel && client.gradeLevel === input.gradeLevel);
      } else if (scope === 'ALL_STUDENTS') {
        matched = client.role === 'SISWA';
      }

      if (matched) {
        sendSseFrame(client.res, 'sync', payload);
        deliveredCount += 1;
      }
    }

    return { deliveredCount, atMs };
  };

  // 6b. Server-Side UH & Practice Auto-Grading (BR-20..BR-25, BR-29: Answer keys never sent to student browser)
  app.post('/api/uh/sync-keys', async (req: Request, res: Response) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Autentikasi Guru / Pemilik diperlukan untuk menyinkronkan kunci jawaban.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }
    const { answerKeys } = req.body as { answerKeys?: VaultAnswerKey[] };
    if (!Array.isArray(answerKeys)) {
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message: 'Format kunci jawaban tidak valid.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }
    // Hilangkan duplikat per questionId (ambil yang terakhir), lalu simpan sekaligus per bagian
    const dedupedKeys = new Map<string, VaultAnswerKey>();
    for (const k of answerKeys) {
      if (k.questionId && k.assessmentId && k.correctOption) {
        dedupedKeys.set(k.questionId, k);
        vaultState.uhKeysByQuestionId[k.questionId] = {
          questionId: k.questionId,
          assessmentId: k.assessmentId,
          correctOption: k.correctOption,
          explanation: k.explanation || '',
        };
      }
    }
    const keyRows = Array.from(dedupedKeys.values()).map((k) => ({
      questionId: k.questionId,
      assessmentId: k.assessmentId,
      teacherUid: teacher.uid,
      correctOption: k.correctOption,
      explanation: k.explanation || '',
      createdAt: new Date(),
      updatedAt: new Date(),
    }));
    for (let start = 0; start < keyRows.length; start += 200) {
      try {
        await db
          .insert(schema.uhAnswerKeys)
          .values(keyRows.slice(start, start + 200))
          .onConflictDoUpdate({
            target: schema.uhAnswerKeys.questionId,
            set: {
              assessmentId: sql`excluded.assessment_id`,
              correctOption: sql`excluded.correct_option`,
              explanation: sql`excluded.explanation`,
              updatedAt: new Date(),
            },
          });
      } catch (err) {
        console.warn('SQL uhAnswerKeys batch upsert warning:', err);
      }
    }
    saveVaultState(vaultState);
    res.json({
      status: 'ok',
      data: { syncedKeys: answerKeys.length },
      trace_id: crypto.randomUUID(),
    });
  });

  async function hydrateUhAnswerKeysFromSql(
    assessmentId: string,
    questionIds: string[],
    preferSql = false
  ): Promise<void> {
    const missingIds = questionIds.filter((qId) => !vaultState.uhKeysByQuestionId[qId]);
    if (!preferSql && missingIds.length === 0) return;

    try {
      const byAssRows = await db
        .select()
        .from(schema.uhAnswerKeys)
        .where(eq(schema.uhAnswerKeys.assessmentId, assessmentId));
      let updated = false;
      byAssRows.forEach((d) => {
        const qId = String(d.questionId);
        const correctOption = String(d.correctOption || '') as 'A' | 'B' | 'C' | 'D' | 'E';
        if (qId && ['A', 'B', 'C', 'D', 'E'].includes(correctOption)) {
          const prev = vaultState.uhKeysByQuestionId[qId];
          const nextExplanation = String(d.explanation || '');
          const nextAssessmentId = String(d.assessmentId || assessmentId);
          if (
            !prev ||
            prev.correctOption !== correctOption ||
            prev.explanation !== nextExplanation ||
            prev.assessmentId !== nextAssessmentId
          ) {
            vaultState.uhKeysByQuestionId[qId] = {
              questionId: qId,
              assessmentId: nextAssessmentId,
              correctOption,
              explanation: nextExplanation,
            };
            updated = true;
          }
        }
      });

      const targetIds = preferSql ? questionIds : missingIds;
      const stillMissing = targetIds.filter(
        (qId) => preferSql || !vaultState.uhKeysByQuestionId[qId]
      );
      if (stillMissing.length > 0) {
        const directRows = await db
          .select()
          .from(schema.uhAnswerKeys)
          .where(inArray(schema.uhAnswerKeys.questionId, stillMissing));
        directRows.forEach((d) => {
          const qId = String(d.questionId);
          const correctOption = String(d.correctOption || '') as 'A' | 'B' | 'C' | 'D' | 'E';
          if (qId && ['A', 'B', 'C', 'D', 'E'].includes(correctOption)) {
            const prev = vaultState.uhKeysByQuestionId[qId];
            const nextExplanation = String(d.explanation || '');
            const nextAssessmentId = String(d.assessmentId || assessmentId);
            if (
              !prev ||
              prev.correctOption !== correctOption ||
              prev.explanation !== nextExplanation ||
              prev.assessmentId !== nextAssessmentId
            ) {
              vaultState.uhKeysByQuestionId[qId] = {
                questionId: qId,
                assessmentId: nextAssessmentId,
                correctOption,
                explanation: nextExplanation,
              };
              updated = true;
            }
          }
        });
      }

      if (updated) {
        saveVaultState(vaultState);
      }
    } catch (err) {
      console.warn('SQL uhAnswerKeys fallback error:', err);
    }
  }

  app.post('/api/uh/check-practice-answer', async (req: Request, res: Response) => {
    try {
      await ensureCbtSchemaInitialized();
      const { assessmentId, questionId, selectedOption, idToken, isSimulation = false } =
        req.body as {
          assessmentId?: string;
          questionId?: string;
          selectedOption?: string;
          idToken?: string;
          isSimulation?: boolean;
        };

      if (!isSimulation) {
        let verified = await verifyBearerCaller(req);
        if (!verified && idToken) {
          verified = await verifyFirebaseIdToken(String(idToken));
        }
        if (!verified) {
          res.status(401).json({
            status: 'error',
            code: 'ERR_UNAUTHORIZED',
            message: 'Sesi login diperlukan untuk memeriksa jawaban latihan.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
      }

      const cleanAssId = String(assessmentId || '').trim();
      const cleanQId = String(questionId || '').trim();
      const chosen = String(selectedOption || '').trim().toUpperCase();
      if (!cleanAssId || !cleanQId || !['A', 'B', 'C', 'D', 'E'].includes(chosen)) {
        res.status(400).json({
          status: 'error',
          code: 'ERR_VALIDATION',
          message: 'Parameter pemeriksaan jawaban latihan tidak valid.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      if (!isSimulation) {
        const [assRow] = await db
          .select()
          .from(schema.assessments)
          .where(eq(schema.assessments.assessmentId, cleanAssId))
          .limit(1);
        const [qRow] = await db
          .select()
          .from(schema.uhQuestions)
          .where(eq(schema.uhQuestions.questionId, cleanQId))
          .limit(1);
        const isPracticeAllowed =
          assRow?.uhMethod === 'NONE' || qRow?.packetType === 'LATIHAN';
        if (!isPracticeAllowed) {
          res.status(403).json({
            status: 'error',
            code: 'ERR_FORBIDDEN',
            message: 'Pembahasan tidak ditampilkan selama Ulangan Harian berlangsung.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
      }

      await hydrateUhAnswerKeysFromSql(cleanAssId, [cleanQId], !isSimulation);
      const key = vaultState.uhKeysByQuestionId[cleanQId];
      if (!key) {
        res.status(404).json({
          status: 'error',
          code: 'ERR_NOT_FOUND',
          message: 'Kunci jawaban butir soal belum tersimpan di server.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      res.json({
        status: 'ok',
        data: {
          questionId: cleanQId,
          isCorrect: chosen === key.correctOption,
          correctOption: key.correctOption,
          explanation: key.explanation || '',
        },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      console.error('POST /api/uh/check-practice-answer error:', err);
      res.status(500).json({
        status: 'error',
        code: 'ERR_INTERNAL',
        message: 'Gagal memeriksa jawaban latihan.',
        trace_id: crypto.randomUUID(),
      });
    }
  });

  // Jam server untuk sinkronisasi waktu ujian (dipakai klien menghitung selisih jam)
  app.get('/api/app/server-time', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      data: { nowIso: new Date().toISOString() },
      trace_id: crypto.randomUUID(),
    });
  });

  app.post('/api/uh/submit-attempt', async (req: Request, res: Response) => {
    // Pastikan kolom diagnosa uh_attempts sudah ada sebelum menyimpan hasil ulangan
    await ensureCbtSchemaInitialized();
    const {
      requestId,
      assessmentId,
      questionIds = [],
      answers = {},
      mode = 'UH',
      mustSubmitByIso,
      autoSubmitted = false,
      idToken,
      isSimulation = false,
      attemptId,
      attemptKind = 'UTAMA',
      studentId,
      classId,
      semesterId,
    } = req.body as {
      requestId?: string;
      assessmentId?: string;
      questionIds?: string[];
      answers?: Record<string, string>;
      mode?: 'UH' | 'LATIHAN';
      mustSubmitByIso?: string;
      autoSubmitted?: boolean;
      idToken?: string;
      isSimulation?: boolean;
      attemptId?: string;
      attemptKind?: 'UTAMA' | 'REMEDIAL';
      studentId?: string;
      classId?: string;
      semesterId?: string;
    };

    const isLiveOfficialUh = mode === 'UH' && !isSimulation;
    let verifiedCaller: { uid: string; email: string; emailVerified: boolean } | null = null;
    if (isLiveOfficialUh) {
      verifiedCaller = await verifyBearerCaller(req);
      if (!verifiedCaller && idToken) {
        verifiedCaller = await verifyFirebaseIdToken(String(idToken));
      }
      if (!verifiedCaller) {
        res.status(401).json({
          status: 'error',
          code: 'ERR_UNAUTHORIZED',
          message: 'Sesi login Anda tidak valid untuk mengirim jawaban ujian.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
    } else if (idToken || req.headers.authorization) {
      verifiedCaller = await verifyBearerCaller(req);
    }

    if (requestId && vaultState.idempotencyMap[requestId]) {
      res.json({
        status: 'ok',
        data: vaultState.idempotencyMap[requestId].result,
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (requestId) {
      try {
        const [idemRow] = await db
          .select()
          .from(schema.idempotencyRecords)
          .where(eq(schema.idempotencyRecords.requestId, requestId))
          .limit(1);
        if (idemRow?.result && (!isLiveOfficialUh || idemRow.actorUid === verifiedCaller?.uid)) {
          res.json({
            status: 'ok',
            data: idemRow.result,
            trace_id: crypto.randomUUID(),
          });
          return;
        }
      } catch {
        // Ignore idempotency lookup failure
      }
    }

    if (!assessmentId || !Array.isArray(questionIds) || questionIds.length === 0) {
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message: 'Daftar soal ujian tidak ditemukan.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    let authoritativeAttemptRow: typeof schema.uhAttempts.$inferSelect | undefined;
    if (isLiveOfficialUh && attemptId && verifiedCaller) {
      try {
        const [attRow] = await db
          .select()
          .from(schema.uhAttempts)
          .where(eq(schema.uhAttempts.attemptId, String(attemptId)))
          .limit(1);
        if (attRow) {
          if (attRow.studentUid !== verifiedCaller.uid) {
            res.status(403).json({
              status: 'error',
              code: 'ERR_FORBIDDEN',
              message: 'Anda tidak memiliki izin mengirim attempt ujian ini.',
              trace_id: crypto.randomUUID(),
            });
            return;
          }
          if (attRow.status === 'TERKIRIM' || attRow.status === 'OTOMATIS_TERKIRIM') {
            res.status(409).json({
              status: 'error',
              code: 'ERR_ALREADY_SUBMITTED',
              message: 'Jawaban ujian untuk sesi ini sudah pernah dikirim dan dinilai.',
              trace_id: crypto.randomUUID(),
            });
            return;
          }
          authoritativeAttemptRow = attRow;
        }
      } catch (err) {
        console.warn('UH attempt pre-check SQL warning:', err);
      }
    }

    // Refresh UH answer keys from Cloud SQL so edited keys always take effect on live attempts
    await hydrateUhAnswerKeysFromSql(assessmentId, questionIds, !isSimulation);

    const effectiveDeadlineIso = authoritativeAttemptRow?.mustSubmitByIso || mustSubmitByIso;
    const serverNowMs = Date.now();
    const deadlineMs = effectiveDeadlineIso
      ? new Date(effectiveDeadlineIso).getTime()
      : serverNowMs + 60000;
    // Allow 15-second grace buffer for 0-5s jitter + mobile network latency (BR-24)
    const isPastWindow = !Number.isNaN(deadlineMs) && serverNowMs > deadlineMs + 15000;

    let correctCount = 0;
    let answeredCount = 0;
    const practiceFeedback: Array<{
      questionId: string;
      isCorrect: boolean;
      correctOption: string;
      explanation: string;
    }> = [];

    for (const qId of questionIds) {
      const key = vaultState.uhKeysByQuestionId[qId];
      const chosen = String(answers[qId] || '').toUpperCase();
      if (chosen && ['A', 'B', 'C', 'D', 'E'].includes(chosen)) {
        answeredCount += 1;
      }
      const isCorrect = Boolean(key && chosen && chosen === key.correctOption);
      if (isCorrect) correctCount += 1;
      if (mode === 'LATIHAN' && key) {
        practiceFeedback.push({
          questionId: qId,
          isCorrect,
          correctOption: key.correctOption,
          explanation: key.explanation || '',
        });
      }
    }

    // Penyebut nilai harus jumlah soal resmi paket di server, bukan jumlah soal yang kebetulan
    // terkirim dari klien. Jika klien hanya mengirim sebagian soal, sisanya dihitung salah
    // (bukan dihapus), sehingga 38 benar dari 40 tidak pernah menjadi 100.
    const expectedPacketType =
      attemptKind === 'REMEDIAL' ? 'REMEDIAL' : mode === 'LATIHAN' ? 'LATIHAN' : 'UTAMA';
    const officialRows = await db
      .select({ questionId: schema.uhQuestions.questionId })
      .from(schema.uhQuestions)
      .where(
        and(
          eq(schema.uhQuestions.assessmentId, assessmentId),
          eq(schema.uhQuestions.packetType, expectedPacketType)
        )
      );
    const scoreDenominator =
      officialRows.length > 0 ? Math.max(questionIds.length, officialRows.length) : questionIds.length;

    const wrongCount = Math.max(0, answeredCount - correctCount);
    const unansweredCount = Math.max(0, scoreDenominator - answeredCount);
    const computedScore = Math.round((correctCount / scoreDenominator) * 10000) / 100;
    const submittedAtIso = new Date(serverNowMs).toISOString();
    const finalStatus: 'TERKIRIM' | 'OTOMATIS_TERKIRIM' =
      autoSubmitted || isPastWindow ? 'OTOMATIS_TERKIRIM' : 'TERKIRIM';

    let scorePersistedToFirestore = false;
    let attemptPersistedToFirestore = false;
    let persistedEffectiveScore = computedScore;
    let persistedPublished = true;
    let shouldCacheIdempotency = true;
    let verifiedActorUid = verifiedCaller?.uid || 'anonymous';

    // Persist official UH Daring score directly into Cloud SQL with server-side key grading
    if (isLiveOfficialUh && verifiedCaller) {
      const verified = verifiedCaller;
      verifiedActorUid = verified.uid;
      try {
        let stuRow = studentId
          ? (
              await db
                .select()
                .from(schema.students)
                .where(eq(schema.students.studentId, String(studentId)))
                .limit(1)
            )[0]
          : undefined;
        if (!stuRow || stuRow.studentUid !== verified.uid) {
          const [byUidRow] = await db
            .select()
            .from(schema.students)
            .where(and(eq(schema.students.studentUid, verified.uid), eq(schema.students.status, 'AKTIF')))
            .limit(1);
          stuRow = byUidRow;
        }

        const [assRow] = await db
          .select()
          .from(schema.assessments)
          .where(eq(schema.assessments.assessmentId, assessmentId))
          .limit(1);

        if (stuRow && assRow) {
          if (
            stuRow.studentUid === verified.uid &&
            stuRow.status === 'AKTIF' &&
            assRow.type === 'UH' &&
            assRow.uhMethod === 'DARING'
          ) {
            const trustedStudentId = String(stuRow.studentId);
            const trustedTeacherUid = String(assRow.teacherUid || stuRow.teacherUid || '');
            const trustedSemesterId = String(assRow.semesterId || semesterId || '');
            const trustedClassId = String(stuRow.activeClassId || classId || '');
            const gradeLevel = (stuRow.activeGradeLevel || assRow.gradeLevel || 'X') as
              | 'X'
              | 'XI'
              | 'XII';

            if (trustedTeacherUid && trustedSemesterId && trustedClassId) {
              const [dlRow] = await db
                .select()
                .from(schema.classDeadlines)
                .where(
                  and(
                    eq(schema.classDeadlines.assessmentId, assessmentId),
                    eq(schema.classDeadlines.classId, trustedClassId)
                  )
                )
                .limit(1);
              if (dlRow) {
                persistedPublished = Boolean(dlRow.scoresPublished);
              }

              let kkm = 75;
              const [settingRow] = await db
                .select()
                .from(schema.systemSettings)
                .where(eq(schema.systemSettings.settingKey, 'grading'))
                .limit(1);
              if (settingRow) {
                kkm =
                  gradeLevel === 'X'
                    ? Number(settingRow.kkmX ?? 75)
                    : gradeLevel === 'XI'
                      ? Number(settingRow.kkmXI ?? 76)
                      : Number(settingRow.kkmXII ?? 77);
              }

              const scoreId = `${assessmentId}_${trustedStudentId}`;
              const [existingScore] = await db
                .select()
                .from(schema.assessmentScores)
                .where(eq(schema.assessmentScores.scoreId, scoreId))
                .limit(1);

              if (attemptKind === 'REMEDIAL' && existingScore) {
                const orig = Number(existingScore.originalScore ?? existingScore.rawScore ?? computedScore);
                const capped = Math.min(computedScore, kkm);
                persistedEffectiveScore = Math.round(Math.max(orig, capped) * 100) / 100;
                persistedPublished =
                  existingScore.isPublishedToStudent !== undefined
                    ? Boolean(existingScore.isPublishedToStudent)
                    : persistedPublished;
                await db
                  .update(schema.assessmentScores)
                  .set({
                    remedialScore: computedScore,
                    effectiveScore: persistedEffectiveScore,
                    studentUid: verified.uid,
                    updatedAt: new Date(),
                  })
                  .where(eq(schema.assessmentScores.scoreId, scoreId));
              } else {
                await db
                  .insert(schema.assessmentScores)
                  .values({
                    scoreId,
                    assessmentId,
                    assessmentType: 'UH',
                    semesterId: trustedSemesterId,
                    classId: trustedClassId,
                    studentId: trustedStudentId,
                    studentUid: verified.uid,
                    teacherUid: trustedTeacherUid,
                    rawScore: computedScore,
                    penaltyAppliedPercent: 0,
                    originalScore: computedScore,
                    effectiveScore: computedScore,
                    teacherComment: 'Dinilai otomatis oleh sistem ujian daring.',
                    isPublishedToStudent: persistedPublished,
                    createdAt: existingScore?.createdAt || new Date(),
                    updatedAt: new Date(),
                  })
                  .onConflictDoUpdate({
                    target: schema.assessmentScores.scoreId,
                    set: {
                      rawScore: computedScore,
                      penaltyAppliedPercent: 0,
                      originalScore: computedScore,
                      effectiveScore: computedScore,
                      studentUid: verified.uid,
                      teacherComment: 'Dinilai otomatis oleh sistem ujian daring.',
                      isPublishedToStudent: persistedPublished,
                      updatedAt: new Date(),
                    },
                  });
              }

              if (attemptId && authoritativeAttemptRow) {
                await db
                  .update(schema.uhAttempts)
                  .set({
                    status: finalStatus,
                    submittedAtIso,
                    computedScore,
                    submitRequestId: requestId || '',
                    submittedAnswers: answers as Record<string, string>,
                    correctCount,
                    answeredCount,
                    scoreDenominator,
                    officialQuestionCount: officialRows.length,
                    submittedQuestionCount: questionIds.length,
                    updatedAt: new Date(),
                  })
                  .where(eq(schema.uhAttempts.attemptId, String(attemptId)));
                attemptPersistedToFirestore = true;
              } else if (attemptId) {
                const [attRow] = await db
                  .select()
                  .from(schema.uhAttempts)
                  .where(eq(schema.uhAttempts.attemptId, String(attemptId)))
                  .limit(1);
                if (attRow && attRow.studentUid === verified.uid) {
                  await db
                    .update(schema.uhAttempts)
                    .set({
                      status: finalStatus,
                      submittedAtIso,
                      computedScore,
                      submitRequestId: requestId || '',
                      submittedAnswers: answers as Record<string, string>,
                      correctCount,
                      answeredCount,
                      scoreDenominator,
                      officialQuestionCount: officialRows.length,
                      submittedQuestionCount: questionIds.length,
                      updatedAt: new Date(),
                    })
                    .where(eq(schema.uhAttempts.attemptId, String(attemptId)));
                  attemptPersistedToFirestore = true;
                }
              }

              scorePersistedToFirestore = true;
              invalidateTeacherSqlCache(trustedTeacherUid);
              emitRealtimeSignal({
                teacherUid: trustedTeacherUid,
                scope: 'TEACHER',
                domains: ['scores', 'uhAttempts', 'reportGrades'],
                label: 'Nilai UH Daring masuk',
                excludeUid: verified.uid,
              });
            }
          }
        }
      } catch (persistErr) {
        console.error('Gagal menyimpan nilai UH otomatis ke Cloud SQL:', persistErr);
        shouldCacheIdempotency = false;
      }
      if (!scorePersistedToFirestore) {
        shouldCacheIdempotency = false;
      }
    }

    const resultPayload = {
      computedScore,
      effectiveScore: persistedEffectiveScore,
      isPublishedToStudent: persistedPublished,
      scorePersistedToFirestore,
      attemptPersistedToFirestore,
      correctCount,
      wrongCount,
      unansweredCount,
      totalQuestions: questionIds.length,
      submittedAtIso,
      status: finalStatus,
      ...(mode === 'LATIHAN' ? { practiceFeedback } : {}),
    };

    if (requestId && shouldCacheIdempotency) {
      vaultState.idempotencyMap[requestId] = { createdAtMs: serverNowMs, result: resultPayload };
      saveVaultState(vaultState);
      try {
        await db
          .insert(schema.idempotencyRecords)
          .values({
            requestId,
            actorUid: verifiedActorUid,
            operation: mode === 'UH' ? 'UH_SUBMIT' : 'PRACTICE_SUBMIT',
            result: resultPayload,
            createdAt: new Date(),
          })
          .onConflictDoNothing();
      } catch {
        // Non-fatal
      }
    }

    res.json({
      status: 'ok',
      data: resultPayload,
      trace_id: crypto.randomUUID(),
    });
  });

  // 7. Stateless 2 MiB Chunked Resumable Upload to Owner Google Drive (Bypasses Vercel 4.5 MB Limit)
  interface SealedDriveUploadSession {
    uploadUrl: string;
    fileId: string;
    safeName: string;
    canonicalMime: string;
    sizeBytes: number;
    category: string;
    retentionPolicy: string;
    isPinned: boolean;
    semesterId: string;
    ownerStudentId: string;
    uploadedByUid: string;
    requestId: string;
    expMs: number;
  }

  const getUploadSessionSecretKey = (): Buffer => {
    const raw =
      process.env.UPLOAD_SESSION_SECRET ||
      process.env.GOOGLE_DRIVE_CLIENT_SECRET ||
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
      firebaseAppletConfig.apiKey ||
      'kelas-pai-digital-upload-session-key';
    return crypto.createHash('sha256').update(raw).digest();
  };

  const sealDriveUploadSession = (payload: SealedDriveUploadSession): string => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', getUploadSessionSecretKey(), iv);
    const plaintext = Buffer.from(JSON.stringify(payload), 'utf-8');
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, ciphertext]).toString('base64url');
  };

  const openDriveUploadSession = (token: string): SealedDriveUploadSession | null => {
    try {
      const raw = Buffer.from(token, 'base64url');
      if (raw.length <= 28) return null;
      const iv = raw.subarray(0, 12);
      const tag = raw.subarray(12, 28);
      const ciphertext = raw.subarray(28);
      const decipher = crypto.createDecipheriv('aes-256-gcm', getUploadSessionSecretKey(), iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf-8');
      const parsed = JSON.parse(decrypted) as SealedDriveUploadSession;
      if (!parsed.uploadUrl || !parsed.fileId || parsed.expMs < Date.now()) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  };

  const signBackupDownloadToken = (fileName: string): string => {
    const exp = Date.now() + 15 * 60 * 1000;
    const payload = `${fileName}:${exp}`;
    const sig = crypto
      .createHmac('sha256', getUploadSessionSecretKey())
      .update(payload)
      .digest('base64url');
    return `${exp}.${sig}`;
  };

  const verifyBackupDownloadToken = (fileName: string, token: string): boolean => {
    try {
      const [expStr, sig] = String(token || '').split('.');
      const exp = Number(expStr);
      if (!sig || !Number.isFinite(exp) || exp < Date.now()) return false;
      const expectedSig = crypto
        .createHmac('sha256', getUploadSessionSecretKey())
        .update(`${fileName}:${exp}`)
        .digest('base64url');
      const a = Buffer.from(sig);
      const b = Buffer.from(expectedSig);
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    } catch {
      return false;
    }
  };

  const sanitizeDriveFolderLabel = (raw: string, maxLen = 60): string =>
    raw
      .trim()
      .replace(/[^a-zA-Z0-9\s._-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLen);

  const sanitizeDriveFileSegment = (raw: string, maxLen = 40): string =>
    raw
      .trim()
      .replace(/[^a-zA-Z0-9\s_-]/g, '')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, maxLen);

  const resolveUploadContextMetadata = async (params: {
    originalName: string;
    category: string;
    ownerStudentId: string;
    studentName: string;
    className: string;
    assessmentTitle: string;
    isPinned: boolean;
  }) => {
    const isPermanentCategory =
      params.category === 'PROFILE_PHOTO' ||
      params.category === 'MATERIAL_ATTACHMENT' ||
      params.category === 'ARTICLE_INLINE_MEDIA' ||
      params.category === 'GRADE_EXPORT_ARCHIVE' ||
      params.category === 'FIRESTORE_BACKUP' ||
      params.isPinned;
    const retentionPolicy = isPermanentCategory ? 'PERMANENT' : 'PURGE_30D_AFTER_CLOSE';
    const fileId = `fil_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const safeName = params.originalName.replace(/[^a-zA-Z0-9._\-\s]/g, '_').slice(0, 160);
    const shortToken = fileId.split('_').pop() || crypto.randomBytes(4).toString('hex');

    let resolvedStudentName = params.studentName.trim();
    let resolvedClassName = params.className.trim();
    if ((!resolvedStudentName || !resolvedClassName) && params.ownerStudentId) {
      const cachedStudent = Object.values(vaultState.studentAuthByNis).find(
        (st) => st.studentId === params.ownerStudentId
      );
      if (cachedStudent) {
        if (!resolvedStudentName) resolvedStudentName = cachedStudent.fullName || '';
        if (!resolvedClassName) resolvedClassName = cachedStudent.className || '';
      }
      if (!resolvedStudentName || !resolvedClassName) {
        try {
          const [sRow] = await db
            .select({ fullName: schema.students.fullName, activeClassName: schema.students.activeClassName })
            .from(schema.students)
            .where(eq(schema.students.studentId, params.ownerStudentId))
            .limit(1);
          if (sRow) {
            if (!resolvedStudentName) resolvedStudentName = String(sRow.fullName || '');
            if (!resolvedClassName) resolvedClassName = String(sRow.activeClassName || '');
          }
        } catch {
          // Non-fatal fallback
        }
      }
    }

    const studentSeg = sanitizeDriveFileSegment(resolvedStudentName, 40);
    const taskSeg = sanitizeDriveFileSegment(params.assessmentTitle, 36);
    const isStudentSubmissionFile =
      params.category === 'STUDENT_SUBMISSION' || params.category === 'PORTFOLIO';
    const driveUploadFileName =
      isStudentSubmissionFile && studentSeg
        ? [studentSeg, taskSeg, shortToken, safeName].filter(Boolean).join('_')
        : `${fileId}_${safeName}`;

    return {
      retentionPolicy,
      fileId,
      safeName,
      resolvedClassName,
      driveUploadFileName,
    };
  };

  const resolveDriveTargetFolder = async (
    accessToken: string,
    category: string,
    isPinned: boolean,
    resolvedClassName: string
  ): Promise<string> => {
    const folders = await ensureStructuredDriveHierarchy(accessToken);
    let targetFolder =
      category === 'PORTFOLIO' || (category === 'STUDENT_SUBMISSION' && isPinned)
        ? folders.PORTFOLIO
        : folders[category] || folders.STUDENT_SUBMISSION;

    if (category === 'STUDENT_SUBMISSION' && !isPinned) {
      const safeClassFolder = sanitizeDriveFolderLabel(resolvedClassName, 60);
      if (safeClassFolder) {
        targetFolder = await ensureDriveFolder(
          accessToken,
          safeClassFolder,
          folders.STUDENT_SUBMISSION
        );
      }
    }
    return targetFolder;
  };

  app.post('/api/files/drive-upload-session', async (req: Request, res: Response) => {
    try {
      const caller = await verifyBearerCaller(req);
      if (!caller) {
        res.status(401).json({
          status: 'error',
          code: 'ERR_UNAUTHORIZED',
          message: 'Silakan masuk terlebih dahulu sebelum mengunggah berkas.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const {
        requestId = '',
        fileName = '',
        mimeType = '',
        sizeBytes = 0,
        headBase64 = '',
        category = 'STUDENT_SUBMISSION',
        semesterId = '',
        ownerStudentId = '',
        studentName = '',
        className = '',
        assessmentTitle = '',
        isPinned = false,
      } = req.body as {
        requestId?: string;
        fileName?: string;
        mimeType?: string;
        sizeBytes?: number;
        headBase64?: string;
        category?: string;
        semesterId?: string;
        ownerStudentId?: string;
        studentName?: string;
        className?: string;
        assessmentTitle?: string;
        uploadedByUid?: string;
        isPinned?: boolean;
      };

      const isTeacher = await isCallerAuthorizedTeacher(caller);
      let effectiveOwnerStudentId = String(ownerStudentId || '').trim();
      if (!isTeacher) {
        const studentAllowedCategories = new Set(['PROFILE_PHOTO', 'STUDENT_SUBMISSION', 'PORTFOLIO']);
        if (!studentAllowedCategories.has(category)) {
          res.status(403).json({
            status: 'error',
            code: 'ERR_FORBIDDEN',
            message: 'Siswa tidak memiliki izin mengunggah kategori berkas ini.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
        const [stuRow] = await db
          .select({ studentId: schema.students.studentId })
          .from(schema.students)
          .where(and(eq(schema.students.studentUid, caller.uid), eq(schema.students.status, 'AKTIF')))
          .limit(1);
        if (!stuRow) {
          res.status(403).json({
            status: 'error',
            code: 'ERR_FORBIDDEN',
            message: 'Akun siswa aktif diperlukan untuk mengunggah berkas.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
        if (effectiveOwnerStudentId && effectiveOwnerStudentId !== stuRow.studentId) {
          res.status(403).json({
            status: 'error',
            code: 'ERR_FORBIDDEN',
            message: 'Anda hanya dapat mengunggah berkas untuk akun siswa Anda sendiri.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
        if (category === 'STUDENT_SUBMISSION' || category === 'PORTFOLIO') {
          effectiveOwnerStudentId = stuRow.studentId;
        }
      }
      const trustedUploadedByUid = caller.uid;

      if (requestId && vaultState.idempotencyMap[requestId]) {
        res.json({
          status: 'ok',
          data: {
            mode: 'ALREADY_COMPLETED',
            entry: vaultState.idempotencyMap[requestId].result,
          },
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const numSize = Number(sizeBytes);
      if (!fileName || !Number.isFinite(numSize) || numSize <= 0) {
        res.status(400).json({
          status: 'error',
          code: 'ERR_VALIDATION',
          message: 'Informasi berkas tidak valid.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      if (numSize > MAX_FILE_BYTES) {
        res.status(413).json({
          status: 'error',
          code: 'ERR_FILE_TOO_LARGE',
          message: 'Ukuran berkas melebihi batas maksimal 25 MB.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const canonicalMime = resolveCanonicalUploadMime(mimeType, fileName);
      const headBuf = Buffer.from(String(headBase64 || ''), 'base64');
      if (!ALLOWED_MIME_TYPES.has(canonicalMime) || !hasValidMagicBytes(headBuf, canonicalMime)) {
        res.status(415).json({
          status: 'error',
          code: 'ERR_FILE_TYPE',
          message:
            'Jenis berkas tidak diizinkan atau struktur biner berkas tidak sesuai (gunakan PDF, JPG, PNG, WEBP, DOC/DOCX, PPT/PPTX, atau XLSX asli).',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      if (category === 'PROFILE_PHOTO') {
        const profileImageMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
        if (!profileImageMimes.has(canonicalMime)) {
          res.status(415).json({
            status: 'error',
            code: 'ERR_FILE_TYPE',
            message: 'Foto profil harus berupa gambar JPG, PNG, atau WEBP.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
        if (numSize > 5 * 1024 * 1024) {
          res.status(413).json({
            status: 'error',
            code: 'ERR_FILE_TOO_LARGE',
            message: 'Ukuran foto profil maksimal 5 MB.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
      }

      const pinnedBool = Boolean(isPinned);
      const ctx = await resolveUploadContextMetadata({
        originalName: fileName,
        category,
        ownerStudentId: effectiveOwnerStudentId,
        studentName,
        className,
        assessmentTitle,
        isPinned: pinnedBool,
      });

      const initiateDriveSession = async (tokenToUse: string): Promise<string> => {
        const targetFolder = await resolveDriveTargetFolder(
          tokenToUse,
          category,
          pinnedBool,
          ctx.resolvedClassName
        );
        const initRes = await fetch(
          'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${tokenToUse}`,
              'Content-Type': 'application/json; charset=UTF-8',
              'X-Upload-Content-Type': canonicalMime,
              'X-Upload-Content-Length': String(numSize),
            },
            body: JSON.stringify({
              name: ctx.driveUploadFileName,
              parents: [targetFolder],
            }),
            signal: AbortSignal.timeout(15000),
          }
        );
        if (initRes.status === 401) throw new Error('DRIVE_UNAUTHORIZED');
        const location = initRes.headers.get('location');
        if (!initRes.ok || !location) {
          const errText = await initRes.text().catch(() => '');
          throw new Error(
            `Gagal memulai sesi unggah Google Drive (HTTP ${initRes.status}): ${errText.slice(0, 120)}`
          );
        }
        return location;
      };

      let driveToken = await getOwnerDriveAccessToken();
      let uploadUrl: string | null = null;

      if (driveToken) {
        try {
          uploadUrl = await initiateDriveSession(driveToken);
        } catch (err) {
          console.warn('Sesi Drive ke-1 gagal, menyegarkan token:', err);
          invalidateDriveAuthCaches();
          driveToken = await getOwnerDriveAccessToken(true);
          if (driveToken) {
            try {
              uploadUrl = await initiateDriveSession(driveToken);
            } catch (retryErr) {
              console.warn('Sesi resumable Drive gagal setelah refresh:', retryErr);
            }
          }
        }
      }

      if (!uploadUrl) {
        res.json({
          status: 'ok',
          data: {
            mode: 'SERVER_PROXY',
            chunkSizeBytes: DRIVE_CHUNK_BYTES,
          },
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const sessionToken = sealDriveUploadSession({
        uploadUrl,
        fileId: ctx.fileId,
        safeName: ctx.safeName,
        canonicalMime,
        sizeBytes: numSize,
        category,
        retentionPolicy: ctx.retentionPolicy,
        isPinned: pinnedBool,
        semesterId,
        ownerStudentId: effectiveOwnerStudentId,
        uploadedByUid: trustedUploadedByUid,
        requestId,
        expMs: Date.now() + 30 * 60 * 1000,
      });

      res.json({
        status: 'ok',
        data: {
          mode: 'CHUNKED_DRIVE',
          sessionToken,
          fileId: ctx.fileId,
          chunkSizeBytes: DRIVE_CHUNK_BYTES,
        },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      res.status(500).json({
        status: 'error',
        code: 'ERR_INTERNAL',
        message: err instanceof Error ? err.message : 'Gagal menyiapkan sesi unggah Google Drive.',
        trace_id: crypto.randomUUID(),
      });
    }
  });

  app.post(
    '/api/files/drive-upload-chunk',
    express.raw({ type: 'application/octet-stream', limit: '4mb' }),
    async (req: Request, res: Response) => {
      try {
        const sessionToken = String(req.headers['x-upload-session'] || '');
        const startByte = Number(req.headers['x-chunk-start']);
        const endByte = Number(req.headers['x-chunk-end']);

        const session = openDriveUploadSession(sessionToken);
        if (!session) {
          res.status(401).json({
            status: 'error',
            code: 'ERR_SESSION_EXPIRED',
            message: 'Sesi unggah berakhir atau tidak valid. Silakan pilih berkas dan kirim ulang.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }

        const chunkBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');
        if (
          !Number.isInteger(startByte) ||
          !Number.isInteger(endByte) ||
          startByte < 0 ||
          endByte < startByte ||
          endByte >= session.sizeBytes ||
          endByte - startByte + 1 !== chunkBuf.length ||
          chunkBuf.length === 0
        ) {
          res.status(400).json({
            status: 'error',
            code: 'ERR_VALIDATION',
            message: 'Potongan data berkas tidak valid.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }

        const drivePutRes = await fetch(session.uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': session.canonicalMime,
            'Content-Length': String(chunkBuf.length),
            'Content-Range': `bytes ${startByte}-${endByte}/${session.sizeBytes}`,
          },
          body: new Uint8Array(chunkBuf),
          signal: AbortSignal.timeout(45000),
        });

        // HTTP 308 = Resume Incomplete (Potongan diterima Google Drive, lanjut potongan berikutnya)
        if (drivePutRes.status === 308) {
          res.json({
            status: 'ok',
            data: {
              completed: false,
              nextOffset: endByte + 1,
            },
            trace_id: crypto.randomUUID(),
          });
          return;
        }

        if (!drivePutRes.ok) {
          const errText = await drivePutRes.text().catch(() => '');
          res.status(drivePutRes.status >= 400 && drivePutRes.status < 600 ? drivePutRes.status : 502).json({
            status: 'error',
            code: 'ERR_DRIVE_UPLOAD',
            message: `Google Drive menolak potongan berkas (HTTP ${drivePutRes.status}): ${errText.slice(0, 120)}`,
            trace_id: crypto.randomUUID(),
          });
          return;
        }

        const uploaded = (await drivePutRes.json()) as { id?: string };
        if (!uploaded.id) {
          res.status(502).json({
            status: 'error',
            code: 'ERR_DRIVE_UPLOAD',
            message: 'Google Drive tidak mengembalikan ID berkas setelah unggahan selesai.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }

        const entry: VaultFileEntry = {
          fileId: session.fileId,
          driveFileId: uploaded.id,
          storageBackend: 'GOOGLE_DRIVE',
          originalName: session.safeName,
          mimeType: session.canonicalMime,
          sizeBytes: session.sizeBytes,
          category: session.category,
          retentionPolicy: session.retentionPolicy,
          isPinned: session.isPinned,
          semesterId: session.semesterId,
          ownerStudentId: session.ownerStudentId,
          uploadedByUid: session.uploadedByUid,
          status: 'ACTIVE',
          purgeEligibleAfterIso: '',
          createdAtIso: new Date().toISOString(),
        };

        try {
          await db
            .insert(schema.files)
            .values({
              fileId: session.fileId,
              driveFileId: uploaded.id,
              teacherUid: session.uploadedByUid || 'system',
              ownerStudentId: session.ownerStudentId || null,
              semesterId: session.semesterId || null,
              category: session.category,
              retentionPolicy: session.retentionPolicy,
              isPinned: Boolean(session.isPinned),
              originalName: session.safeName,
              mimeType: session.canonicalMime,
              sizeBytes: session.sizeBytes,
              status: 'ACTIVE',
              purgeEligibleAfterIso: '',
              storageBackend: 'GOOGLE_DRIVE',
              createdAt: new Date(),
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: schema.files.fileId,
              set: {
                driveFileId: uploaded.id,
                status: 'ACTIVE',
                updatedAt: new Date(),
              },
            });
        } catch (sqlErr) {
          console.warn('Non-fatal Cloud SQL file metadata save:', sqlErr);
        }

        vaultState.filesById[session.fileId] = entry;
        if (session.requestId) {
          vaultState.idempotencyMap[session.requestId] = { createdAtMs: Date.now(), result: entry };
        }
        saveVaultState(vaultState);

        res.json({
          status: 'ok',
          data: {
            completed: true,
            entry,
          },
          trace_id: crypto.randomUUID(),
        });
      } catch (err) {
        res.status(500).json({
          status: 'error',
          code: 'ERR_INTERNAL',
          message: err instanceof Error ? err.message : 'Gagal mengirim potongan berkas ke Google Drive.',
          trace_id: crypto.randomUUID(),
        });
      }
    }
  );

  // 7b. Secure Direct File Upload Fallback via Backend to Owner's Google Drive / Server Vault (Max 25 MB, Idempotent)
  app.post('/api/files/upload', upload.single('file'), async (req: Request, res: Response) => {
    try {
      const caller = await verifyBearerCaller(req);
      if (!caller) {
        res.status(401).json({
          status: 'error',
          code: 'ERR_UNAUTHORIZED',
          message: 'Silakan masuk terlebih dahulu sebelum mengunggah berkas.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const file = req.file;
      const {
        requestId,
        category = 'STUDENT_SUBMISSION',
        semesterId = '',
        ownerStudentId = '',
        studentName = '',
        className = '',
        assessmentTitle = '',
        isPinned = 'false',
      } = req.body as Record<string, string>;

      const isTeacher = await isCallerAuthorizedTeacher(caller);
      let effectiveOwnerStudentId = String(ownerStudentId || '').trim();
      if (!isTeacher) {
        const studentAllowedCategories = new Set(['PROFILE_PHOTO', 'STUDENT_SUBMISSION', 'PORTFOLIO']);
        if (!studentAllowedCategories.has(category)) {
          res.status(403).json({
            status: 'error',
            code: 'ERR_FORBIDDEN',
            message: 'Siswa tidak memiliki izin mengunggah kategori berkas ini.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
        const [stuRow] = await db
          .select({ studentId: schema.students.studentId })
          .from(schema.students)
          .where(and(eq(schema.students.studentUid, caller.uid), eq(schema.students.status, 'AKTIF')))
          .limit(1);
        if (!stuRow) {
          res.status(403).json({
            status: 'error',
            code: 'ERR_FORBIDDEN',
            message: 'Akun siswa aktif diperlukan untuk mengunggah berkas.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
        if (effectiveOwnerStudentId && effectiveOwnerStudentId !== stuRow.studentId) {
          res.status(403).json({
            status: 'error',
            code: 'ERR_FORBIDDEN',
            message: 'Anda hanya dapat mengunggah berkas untuk akun siswa Anda sendiri.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
        if (category === 'STUDENT_SUBMISSION' || category === 'PORTFOLIO') {
          effectiveOwnerStudentId = stuRow.studentId;
        }
      }
      const trustedUploadedByUid = caller.uid;

      if (requestId && vaultState.idempotencyMap[requestId]) {
        res.json({
          status: 'ok',
          data: vaultState.idempotencyMap[requestId].result,
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      if (!file) {
        res.status(400).json({
          status: 'error',
          code: 'ERR_VALIDATION',
          message: 'Berkas tidak ditemukan pada permintaan unggah.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      if (file.size > MAX_FILE_BYTES) {
        res.status(413).json({
          status: 'error',
          code: 'ERR_FILE_TOO_LARGE',
          message: 'Ukuran berkas melebihi batas maksimal 25 MB.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const canonicalMime = resolveCanonicalUploadMime(file.mimetype, file.originalname);
      if (!ALLOWED_MIME_TYPES.has(canonicalMime) || !hasValidMagicBytes(file.buffer, canonicalMime)) {
        res.status(415).json({
          status: 'error',
          code: 'ERR_FILE_TYPE',
          message:
            'Jenis berkas tidak diizinkan atau struktur biner berkas tidak sesuai (gunakan PDF, JPG, PNG, WEBP, DOC/DOCX, PPT/PPTX, atau XLSX asli).',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      if (category === 'PROFILE_PHOTO') {
        const profileImageMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
        if (!profileImageMimes.has(canonicalMime)) {
          res.status(415).json({
            status: 'error',
            code: 'ERR_FILE_TYPE',
            message: 'Foto profil harus berupa gambar JPG, PNG, atau WEBP.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
        if (file.size > 5 * 1024 * 1024) {
          res.status(413).json({
            status: 'error',
            code: 'ERR_FILE_TOO_LARGE',
            message: 'Ukuran foto profil maksimal 5 MB.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
      }

      const pinnedBool = isPinned === 'true';
      const isPermanentCategory =
        category === 'PROFILE_PHOTO' ||
        category === 'MATERIAL_ATTACHMENT' ||
        category === 'ARTICLE_INLINE_MEDIA' ||
        category === 'GRADE_EXPORT_ARCHIVE' ||
        category === 'FIRESTORE_BACKUP' ||
        pinnedBool;

      const retentionPolicy = isPermanentCategory ? 'PERMANENT' : 'PURGE_30D_AFTER_CLOSE';
      const fileId = `fil_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const safeName = file.originalname.replace(/[^a-zA-Z0-9._\-\s]/g, '_').slice(0, 160);

      const shortToken = fileId.split('_').pop() || crypto.randomBytes(4).toString('hex');

      const sanitizeDriveFolderLabel = (raw: string, maxLen = 60): string =>
        raw
          .trim()
          .replace(/[^a-zA-Z0-9\s._-]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, maxLen);

      const sanitizeDriveFileSegment = (raw: string, maxLen = 40): string =>
        raw
          .trim()
          .replace(/[^a-zA-Z0-9\s_-]/g, '')
          .replace(/\s+/g, '_')
          .replace(/_+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, maxLen);

      let resolvedStudentName = studentName.trim();
      let resolvedClassName = className.trim();
      if ((!resolvedStudentName || !resolvedClassName) && effectiveOwnerStudentId) {
        const cachedStudent = Object.values(vaultState.studentAuthByNis).find(
          (st) => st.studentId === effectiveOwnerStudentId
        );
        if (cachedStudent) {
          if (!resolvedStudentName) resolvedStudentName = cachedStudent.fullName || '';
          if (!resolvedClassName) resolvedClassName = cachedStudent.className || '';
        }
        if (!resolvedStudentName || !resolvedClassName) {
          try {
            const [sRow] = await db
              .select({ fullName: schema.students.fullName, activeClassName: schema.students.activeClassName })
              .from(schema.students)
              .where(eq(schema.students.studentId, effectiveOwnerStudentId))
              .limit(1);
            if (sRow) {
              if (!resolvedStudentName) resolvedStudentName = String(sRow.fullName || '');
              if (!resolvedClassName) resolvedClassName = String(sRow.activeClassName || '');
            }
          } catch {
            // Non-fatal fallback
          }
        }
      }

      const studentSeg = sanitizeDriveFileSegment(resolvedStudentName, 40);
      const taskSeg = sanitizeDriveFileSegment(assessmentTitle, 36);
      const isStudentSubmissionFile =
        category === 'STUDENT_SUBMISSION' || category === 'PORTFOLIO';
      const driveUploadFileName =
        isStudentSubmissionFile && studentSeg
          ? [studentSeg, taskSeg, shortToken, safeName].filter(Boolean).join('_')
          : `${fileId}_${safeName}`;

      let driveFileId = `vault_${fileId}`;
      let storageBackend: 'GOOGLE_DRIVE' | 'NEON_OBJECT_STORAGE' | 'SERVER_VAULT' = 'SERVER_VAULT';
      let localPath: string | undefined;

      const attemptOwnerDriveUpload = async (tokenToUse: string): Promise<string> => {
        const folders = await ensureStructuredDriveHierarchy(tokenToUse);
        let targetFolder =
          category === 'PORTFOLIO' || (category === 'STUDENT_SUBMISSION' && pinnedBool)
            ? folders.PORTFOLIO
            : folders[category] || folders.STUDENT_SUBMISSION;

        if (category === 'STUDENT_SUBMISSION' && !pinnedBool) {
          const safeClassFolder = sanitizeDriveFolderLabel(resolvedClassName, 60);
          if (safeClassFolder) {
            targetFolder = await ensureDriveFolder(
              tokenToUse,
              safeClassFolder,
              folders.STUDENT_SUBMISSION
            );
          }
        }

        return uploadBufferToOwnerDrive(
          tokenToUse,
          targetFolder,
          driveUploadFileName,
          canonicalMime,
          file.buffer
        );
      };

      let driveToken = await getOwnerDriveAccessToken();
      if (driveToken) {
        try {
          driveFileId = await attemptOwnerDriveUpload(driveToken);
          storageBackend = 'GOOGLE_DRIVE';
        } catch (driveErr) {
          console.warn('Percobaan unggah Drive ke-1 gagal, menyegarkan token/folder:', driveErr);
          invalidateDriveAuthCaches();
          driveToken = await getOwnerDriveAccessToken(true);
          if (driveToken) {
            try {
              driveFileId = await attemptOwnerDriveUpload(driveToken);
              storageBackend = 'GOOGLE_DRIVE';
            } catch (retryErr) {
              console.warn('Drive upload fallback ke Neon Object Storage / Vault:', retryErr);
            }
          }
        }
      }

      if (storageBackend !== 'GOOGLE_DRIVE' && isNeonStorageConfigured()) {
        const objectKey = buildNeonObjectKey(category, fileId, safeName);
        try {
          await uploadToNeonStorage(objectKey, file.buffer, canonicalMime, {
            fileId,
            category,
            teacherUid: trustedUploadedByUid || 'system',
          });
          storageBackend = 'NEON_OBJECT_STORAGE';
          driveFileId = `neon_obj_${fileId}`;
          localPath = objectKey;
        } catch (neonStorageErr) {
          console.warn('Neon Object Storage upload fallback ke Server Vault:', neonStorageErr);
        }
      }

      if (storageBackend === 'SERVER_VAULT') {
        localPath = path.join(VAULT_FILES_DIR, `${fileId}_${safeName}`);
        fs.writeFileSync(localPath, file.buffer);
      }

      const entry: VaultFileEntry = {
        fileId,
        driveFileId,
        storageBackend,
        localPath,
        originalName: safeName,
        mimeType: canonicalMime,
        sizeBytes: file.size,
        category,
        retentionPolicy,
        isPinned: pinnedBool,
        semesterId,
        ownerStudentId: effectiveOwnerStudentId,
        uploadedByUid: trustedUploadedByUid,
        status: 'ACTIVE',
        purgeEligibleAfterIso: '',
        createdAtIso: new Date().toISOString(),
      };

      // Persist file metadata into Cloud SQL immediately
      try {
        await db
          .insert(schema.files)
          .values({
            fileId,
            driveFileId,
            teacherUid: trustedUploadedByUid || 'system',
            ownerStudentId: effectiveOwnerStudentId || null,
            semesterId: semesterId || null,
            category,
            retentionPolicy,
            isPinned: pinnedBool,
            originalName: safeName,
            mimeType: canonicalMime,
            sizeBytes: file.size,
            status: 'ACTIVE',
            purgeEligibleAfterIso: '',
            storageBackend,
            localPath: localPath || null,
            createdAt: new Date(),
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: schema.files.fileId,
            set: {
              driveFileId,
              status: 'ACTIVE',
              storageBackend,
              localPath: localPath || null,
              updatedAt: new Date(),
            },
          });
      } catch (sqlErr) {
        console.warn('Non-fatal Cloud SQL file metadata save:', sqlErr);
      }

      vaultState.filesById[fileId] = entry;
      if (requestId) {
        vaultState.idempotencyMap[requestId] = { createdAtMs: Date.now(), result: entry };
      }
      saveVaultState(vaultState);

      res.json({
        status: 'ok',
        data: entry,
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      res.status(500).json({
        status: 'error',
        code: 'ERR_INTERNAL',
        message: err instanceof Error ? err.message : 'Gagal memproses unggahan berkas.',
        trace_id: crypto.randomUUID(),
      });
    }
  });

  function mapSqlFileRowToVaultEntry(
    fileId: string,
    d: typeof schema.files.$inferSelect
  ): VaultFileEntry {
    const driveFileId = String(d.driveFileId || `vault_${fileId}`);
    const storageBackend: 'GOOGLE_DRIVE' | 'NEON_OBJECT_STORAGE' | 'SERVER_VAULT' =
      d.storageBackend === 'NEON_OBJECT_STORAGE' || driveFileId.startsWith('neon_obj_')
        ? 'NEON_OBJECT_STORAGE'
        : d.storageBackend === 'SERVER_VAULT' || driveFileId.startsWith('vault_')
          ? 'SERVER_VAULT'
          : 'GOOGLE_DRIVE';
    const originalName = String(d.originalName || 'berkas');
    const createdAtIso =
      d.createdAt instanceof Date ? d.createdAt.toISOString() : new Date().toISOString();

    return {
      fileId: String(d.fileId || fileId),
      driveFileId,
      storageBackend,
      localPath:
        storageBackend === 'NEON_OBJECT_STORAGE'
          ? d.localPath ||
            buildNeonObjectKey(String(d.category || 'STUDENT_SUBMISSION'), fileId, originalName)
          : storageBackend === 'SERVER_VAULT'
            ? d.localPath || path.join(VAULT_FILES_DIR, `${fileId}_${originalName}`)
            : undefined,
      originalName,
      mimeType: String(d.mimeType || 'application/octet-stream'),
      sizeBytes: Number(d.sizeBytes || 0),
      category: String(d.category || 'STUDENT_SUBMISSION'),
      retentionPolicy: String(d.retentionPolicy || 'PURGE_30D_AFTER_CLOSE'),
      isPinned: Boolean(d.isPinned),
      semesterId: String(d.semesterId || ''),
      ownerStudentId: String(d.ownerStudentId || ''),
      uploadedByUid: String(d.teacherUid || 'system'),
      status: (d.status as 'ACTIVE' | 'TRASHED' | 'PURGED') || 'ACTIVE',
      purgeEligibleAfterIso: String(d.purgeEligibleAfterIso || ''),
      createdAtIso,
    };
  }

  async function resolveFileEntryWithSqlFallback(
    fileId: string
  ): Promise<VaultFileEntry | undefined> {
    const cached = vaultState.filesById[fileId];
    if (cached) return cached;

    try {
      const [row] = await db
        .select()
        .from(schema.files)
        .where(eq(schema.files.fileId, fileId))
        .limit(1);
      if (!row) return undefined;
      const hydrated = mapSqlFileRowToVaultEntry(fileId, row);
      vaultState.filesById[fileId] = hydrated;
      saveVaultState(vaultState);
      return hydrated;
    } catch (err) {
      console.warn('Cloud SQL files fallback error:', err);
      return undefined;
    }
  }

  // Stream / Download Protected File via Backend (Never public on Drive!)
  app.get('/api/files/:fileId/download', async (req: Request, res: Response) => {
    const fileId = req.params.fileId;
    const meta = await resolveFileEntryWithSqlFallback(fileId);
    if (!meta || meta.status === 'PURGED') {
      res.status(404).json({
        status: 'error',
        code: 'ERR_NOT_FOUND',
        message: 'Berkas tidak ditemukan atau sudah dibersihkan sesuai kebijakan retensi 30 hari.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const requiresStrictAuth =
      meta.category === 'PROFILE_PHOTO' ||
      meta.category === 'STUDENT_SUBMISSION' ||
      meta.category === 'GRADE_EXPORT_ARCHIVE' ||
      meta.category === 'FIRESTORE_BACKUP' ||
      meta.mimeType.startsWith('video/');

    if (requiresStrictAuth) {
      const authHeader = String(req.headers.authorization || '');
      const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const caller = await verifyFirebaseIdToken(bearerToken);
      if (!caller) {
        res.status(401).json({
          status: 'error',
          code: 'ERR_UNAUTHORIZED',
          message: meta.mimeType.startsWith('video/')
            ? 'Autentikasi diperlukan untuk memutar video setoran.'
            : 'Autentikasi diperlukan untuk mengakses berkas terlindungi ini.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const isBootstrappedOwner =
        caller.email === 'donimursyad90@gmail.com' && caller.emailVerified;
      let isTeacherOrAdmin = isBootstrappedOwner;
      if (!isTeacherOrAdmin && vaultState.teacherAuthByUid?.[caller.uid]?.status === 'ACTIVE') {
        isTeacherOrAdmin = true;
      }

      if (meta.category === 'GRADE_EXPORT_ARCHIVE' || meta.category === 'FIRESTORE_BACKUP') {
        if (!isTeacherOrAdmin) {
          isTeacherOrAdmin = await isCallerAuthorizedTeacher(caller);
        }
        if (!isTeacherOrAdmin) {
          res.status(403).json({
            status: 'error',
            code: 'ERR_FORBIDDEN',
            message: 'Arsip nilai dan cadangan database hanya dapat diakses oleh Guru PAI atau Pemilik.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
      } else if (meta.ownerStudentId) {
        let isAuthorized = isTeacherOrAdmin;

        if (!isAuthorized && meta.uploadedByUid && caller.uid === meta.uploadedByUid) {
          isAuthorized = true;
        }
        if (!isAuthorized) {
          const cachedStudentMatch = Object.values(vaultState.studentAuthByNis || {}).find(
            (st) => st.studentId === meta.ownerStudentId
          );
          if (cachedStudentMatch?.studentUid && cachedStudentMatch.studentUid === caller.uid) {
            isAuthorized = true;
          }
        }
        if (!isAuthorized) {
          try {
            if (await isCallerAuthorizedTeacher(caller)) {
              isAuthorized = true;
            } else {
              const [stuRow] = await db
                .select({
                  studentUid: schema.students.studentUid,
                  status: schema.students.status,
                })
                .from(schema.students)
                .where(eq(schema.students.studentId, meta.ownerStudentId))
                .limit(1);
              if (stuRow && stuRow.studentUid === caller.uid && stuRow.status === 'AKTIF') {
                isAuthorized = true;
              } else if (meta.category === 'STUDENT_SUBMISSION') {
                const sharedSubs = await db
                  .select({ submissionId: schema.submissions.submissionId })
                  .from(schema.submissions)
                  .where(
                    and(
                      eq(schema.submissions.fileId, meta.fileId),
                      sql`${schema.submissions.sharedStudentUids} @> ${JSON.stringify([caller.uid])}::jsonb`
                    )
                  )
                  .limit(1);
                if (sharedSubs.length > 0) {
                  isAuthorized = true;
                }
              }
            }
          } catch {
            // Fall through to denial below if check fails
          }
        }

        if (!isAuthorized) {
          res.status(403).json({
            status: 'error',
            code: 'ERR_FORBIDDEN',
            message: meta.mimeType.startsWith('video/')
              ? 'Video setoran siswa hanya dapat dilihat oleh pemilik akun, Guru PAI, dan Pemilik aplikasi.'
              : 'Berkas siswa ini hanya dapat diakses oleh pemilik akun, anggota kelompok terkait, Guru PAI, dan Pemilik aplikasi.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
      }
      res.setHeader('Cache-Control', 'private, max-age=300');
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', meta.mimeType);
    const disposition =
      meta.mimeType === 'application/pdf' ||
      meta.mimeType.startsWith('image/') ||
      meta.mimeType.startsWith('video/')
        ? 'inline'
        : 'attachment';
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${encodeURIComponent(meta.originalName)}"`
    );

    let driveUnavailableReason = '';
    if (meta.storageBackend === 'GOOGLE_DRIVE') {
      let driveToken = await getOwnerDriveAccessToken();
      if (!driveToken) {
        driveUnavailableReason =
          'Sesi Google Drive saat ini sedang terputus atau kedaluwarsa. Silakan tautkan kembali akun Google Drive penyimpan berkas ini di menu Pengaturan.';
      } else {
        let driveResp = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(meta.driveFileId)}?alt=media`,
          { headers: { Authorization: `Bearer ${driveToken}` }, signal: AbortSignal.timeout(20000) }
        );
        if (driveResp.status === 401) {
          invalidateDriveAuthCaches();
          driveToken = await getOwnerDriveAccessToken(true);
          if (driveToken) {
            driveResp = await fetch(
              `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(meta.driveFileId)}?alt=media`,
              { headers: { Authorization: `Bearer ${driveToken}` }, signal: AbortSignal.timeout(20000) }
            );
          }
        }
        if (driveResp.ok && driveResp.body) {
          const contentLen = driveResp.headers.get('content-length');
          if (contentLen) {
            res.setHeader('Content-Length', contentLen);
          }
          const nodeStream = Readable.fromWeb(driveResp.body as unknown as NodeReadableStream);
          await pipeline(nodeStream, res);
          return;
        }
        if (driveResp.status === 403 || driveResp.status === 404) {
          driveUnavailableReason =
            'Berkas ini tersimpan di akun Google Drive lain yang sebelumnya ditautkan atau belum dibagikan ke akun Google Drive yang aktif saat ini.';
        }
      }
    }

    if (
      meta.storageBackend === 'NEON_OBJECT_STORAGE' &&
      meta.localPath &&
      isNeonStorageConfigured()
    ) {
      try {
        const stored = await downloadFromNeonStorage(meta.localPath);
        if (Number.isFinite(stored.size) && stored.size >= 0) {
          res.setHeader('Content-Length', String(stored.size));
        }
        const nodeStream = Readable.fromWeb(stored.stream() as unknown as NodeReadableStream);
        await pipeline(nodeStream, res);
        return;
      } catch (neonErr) {
        console.warn('Neon Object Storage download fallback:', neonErr);
      }
    }

    if (meta.localPath && fs.existsSync(meta.localPath)) {
      res.sendFile(meta.localPath);
      return;
    }

    res.status(404).json({
      status: 'error',
      code: 'ERR_NOT_FOUND',
      message: driveUnavailableReason || 'Konten fisik berkas tidak tersedia.',
      trace_id: crypto.randomUUID(),
    });
  });

  app.get('/api/files/:fileId/presigned', async (req: Request, res: Response) => {
    const fileId = req.params.fileId;
    const meta = await resolveFileEntryWithSqlFallback(fileId);
    if (!meta || meta.status === 'PURGED') {
      res.status(404).json({
        status: 'error',
        code: 'ERR_NOT_FOUND',
        message: 'Berkas tidak ditemukan atau sudah dibersihkan.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const caller = await verifyBearerCaller(req);
    if (!caller) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Autentikasi diperlukan untuk membuat tautan unduh.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const isTeacher = await isCallerAuthorizedTeacher(caller);
    if (!isTeacher && meta.ownerStudentId) {
      let authorized = meta.uploadedByUid === caller.uid;
      if (!authorized) {
        const [stuRow] = await db
          .select({ studentId: schema.students.studentId, studentUid: schema.students.studentUid })
          .from(schema.students)
          .where(eq(schema.students.studentId, meta.ownerStudentId))
          .limit(1);
        if (stuRow?.studentUid === caller.uid) authorized = true;
      }
      if (!authorized) {
        res.status(403).json({
          status: 'error',
          code: 'ERR_FORBIDDEN',
          message: 'Anda tidak memiliki izin mengakses berkas ini.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
    } else if (
      !isTeacher &&
      (meta.category === 'GRADE_EXPORT_ARCHIVE' || meta.category === 'FIRESTORE_BACKUP')
    ) {
      res.status(403).json({
        status: 'error',
        code: 'ERR_FORBIDDEN',
        message: 'Hanya Guru PAI atau Pemilik yang dapat mengakses arsip ini.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    if (
      meta.storageBackend !== 'NEON_OBJECT_STORAGE' ||
      !meta.localPath ||
      !isNeonStorageConfigured()
    ) {
      res.json({
        status: 'ok',
        data: {
          storageBackend: meta.storageBackend,
          url: `/api/files/${encodeURIComponent(fileId)}/download`,
          presigned: false,
        },
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    try {
      const signedUrl = await getNeonStoragePresignedUrl(meta.localPath, {
        expiresIn: 900,
        responseContentDisposition: `inline; filename="${encodeURIComponent(meta.originalName)}"`,
        responseContentType: meta.mimeType,
      });
      res.json({
        status: 'ok',
        data: {
          storageBackend: 'NEON_OBJECT_STORAGE',
          url: signedUrl,
          presigned: true,
          expiresInSeconds: 900,
        },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      res.status(500).json({
        status: 'error',
        code: 'ERR_INTERNAL',
        message: err instanceof Error ? err.message : 'Gagal membuat tautan pratinjau objek.',
        trace_id: crypto.randomUUID(),
      });
    }
  });

  // Toggle Portfolio Permanent Protection on Student Submission File (Tugas #8)
  app.post('/api/files/:fileId/pin', async (req: Request, res: Response) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Autentikasi Guru / Pemilik diperlukan untuk menyematkan portofolio.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }
    const fileId = req.params.fileId;
    const { isPinned } = req.body as { isPinned?: boolean };
    const pinnedBool = Boolean(isPinned);
    const nextPolicy = pinnedBool ? 'PERMANENT' : 'PURGE_30D_AFTER_CLOSE';
    const meta = await resolveFileEntryWithSqlFallback(fileId);
    if (meta) {
      meta.isPinned = pinnedBool;
      meta.retentionPolicy = nextPolicy;
      saveVaultState(vaultState);
    }

    try {
      await db
        .update(schema.files)
        .set({
          isPinned: pinnedBool,
          retentionPolicy: nextPolicy,
          updatedAt: new Date(),
        })
        .where(eq(schema.files.fileId, fileId));
    } catch {
      // Non-fatal if doc doesn't exist in Cloud SQL yet
    }

    res.json({
      status: 'ok',
      data: {
        fileId,
        isPinned: pinnedBool,
        retentionPolicy: nextPolicy,
      },
      trace_id: crypto.randomUUID(),
    });
  });

  // 8. Controlled Automated Backup Export (.json.gz + SHA-256 Checksum -> Owner Drive / Download)
  app.post('/api/admin/backup-export', async (req: Request, res: Response) => {
    try {
      const teacher = await verifyAuthorizedTeacher(req);
      if (!teacher) {
        res.status(401).json({
          status: 'error',
          code: 'ERR_UNAUTHORIZED',
          message: 'Autentikasi Guru / Pemilik diperlukan untuk mengekspor cadangan data kelas.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const { snapshotPayload, backupKind = 'MANUAL_EXPORT' } = req.body as {
        snapshotPayload?: Record<string, unknown>;
        backupKind?: string;
      };

      let exportData: Record<string, unknown> = snapshotPayload || {};

      if (Object.keys(exportData).length === 0) {
        await ensureCbtSchemaInitialized();
        const exportTables = [
          ['academicYears', schema.academicYears],
          ['semesters', schema.semesters],
          ['classes', schema.classes],
          ['students', schema.students],
          ['classEnrollments', schema.classEnrollments],
          ['teachers', schema.teachers],
          ['teacherPublicProfiles', schema.teacherPublicProfiles],
          ['chapters', schema.chapters],
          ['materials', schema.materials],
          ['assessments', schema.assessments],
          ['classDeadlines', schema.classDeadlines],
          ['taskGroups', schema.taskGroups],
          ['submissions', schema.submissions],
          ['files', schema.files],
          ['uhQuestions', schema.uhQuestions],
          ['uhAnswerKeys', schema.uhAnswerKeys],
          ['questionBanks', schema.questionBanks],
          ['questionBankItems', schema.questionBankItems],
          ['uhAttempts', schema.uhAttempts],
          ['practiceAttempts', schema.practiceAttempts],
          ['assessmentScores', schema.assessmentScores],
          ['gradeSummaries', schema.gradeSummaries],
          ['reportGrades', schema.reportGrades],
          ['reportTeacherNotes', schema.reportTeacherNotes],
          ['classSchedules', schema.classSchedules],
          ['trashItems', schema.trashItems],
          ['archives', schema.archives],
          ['systemSettings', schema.systemSettings],
          ['seasonalPrograms', schema.seasonalPrograms],
          ['seasonalJournals', schema.seasonalJournals],
          ['seasonalReports', schema.seasonalReports],
          ['attendanceSessions', schema.attendanceSessions],
          ['attendanceEntries', schema.attendanceEntries],
          ['tahfidzTargets', schema.tahfidzTargets],
          ['tahfidzSubmissions', schema.tahfidzSubmissions],
        ] as const;
        const fetched: Record<string, unknown[]> = {};
        for (const [colName, tbl] of exportTables) {
          fetched[colName] = await db.select().from(tbl);
        }
        exportData = fetched;
      }

      const envelope = {
        app: 'Kelas PAI Digital',
        backupKind,
        exportedAtIso: new Date().toISOString(),
        timezone: 'Asia/Jakarta',
        collections: exportData,
      };

      const jsonBuffer = Buffer.from(JSON.stringify(envelope, null, 2), 'utf-8');
      const gzipped = zlib.gzipSync(jsonBuffer);
      const sha256Checksum = crypto.createHash('sha256').update(gzipped).digest('hex');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupFileName = `backup_kelaspai_${backupKind.toLowerCase()}_${stamp}.json.gz`;
      const localBackupPath = path.join(VAULT_BACKUPS_DIR, backupFileName);
      fs.writeFileSync(localBackupPath, gzipped);

      let driveFileId = '';
      const driveToken = await getOwnerDriveAccessToken();
      if (driveToken) {
        try {
          const folders = await ensureStructuredDriveHierarchy(driveToken);
          driveFileId = await uploadBufferToOwnerDrive(
            driveToken,
            folders.FIRESTORE_BACKUP,
            backupFileName,
            'application/gzip',
            gzipped
          );
        } catch (e) {
          console.warn('Backup Drive upload fallback:', e);
        }
      }

      vaultState.lastBackupIso = envelope.exportedAtIso;
      saveVaultState(vaultState);
      void persistDriveSecretsToSql();

      const downloadToken = signBackupDownloadToken(backupFileName);
      res.json({
        status: 'ok',
        data: {
          backupFileName,
          sizeBytes: gzipped.length,
          sha256Checksum,
          driveFileId: driveFileId || null,
          exportedAtIso: envelope.exportedAtIso,
          downloadUrl: `/api/admin/backup-download/${encodeURIComponent(backupFileName)}?token=${encodeURIComponent(downloadToken)}`,
        },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      res.status(500).json({
        status: 'error',
        code: 'ERR_INTERNAL',
        message: err instanceof Error ? err.message : 'Gagal membuat paket cadangan database.',
        trace_id: crypto.randomUUID(),
      });
    }
  });

  app.get('/api/admin/backup-download/:fileName', async (req: Request, res: Response) => {
    const safeFile = path.basename(req.params.fileName);
    const tokenParam = typeof req.query.token === 'string' ? req.query.token : '';
    const hasValidSignedToken = tokenParam ? verifyBackupDownloadToken(safeFile, tokenParam) : false;
    const teacher = hasValidSignedToken ? null : await verifyAuthorizedTeacher(req);
    if (!hasValidSignedToken && !teacher) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Autentikasi Guru / Pemilik diperlukan untuk mengunduh berkas cadangan.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const fullPath = path.join(VAULT_BACKUPS_DIR, safeFile);
    if (!fs.existsSync(fullPath)) {
      res.status(404).send('Berkas cadangan tidak ditemukan.');
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFile}"`);
    res.sendFile(fullPath);
  });

  app.post('/api/admin/backup-parse', upload.single('file'), async (req: Request, res: Response) => {
    try {
      const teacher = await verifyAuthorizedTeacher(req);
      if (!teacher) {
        res.status(401).json({
          status: 'error',
          code: 'ERR_UNAUTHORIZED',
          message: 'Autentikasi Guru / Pemilik diperlukan untuk mengurai berkas cadangan.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      if (!req.file || !req.file.buffer) {
        res.status(400).json({
          status: 'error',
          code: 'ERR_VALIDATION',
          message: 'Berkas cadangan (.json.gz atau .json) belum dipilih.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const buf = req.file.buffer;
      const isGzipMagic = buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
      const jsonText = isGzipMagic
        ? zlib.gunzipSync(buf).toString('utf-8')
        : buf.toString('utf-8');
      const parsed = JSON.parse(jsonText) as unknown;

      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        res.status(400).json({
          status: 'error',
          code: 'ERR_VALIDATION',
          message: 'Isi berkas cadangan tidak berbentuk objek JSON Kelas PAI Digital.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      res.json({
        status: 'ok',
        data: { parsed },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message:
          err instanceof Error
            ? `Gagal membaca berkas cadangan: ${err.message}`
            : 'Berkas cadangan tidak valid atau rusak.',
        trace_id: crypto.randomUUID(),
      });
    }
  });

  // 9. 30-Day Post-Semester-Close File Retention Cleanup & Scheduled Cron Endpoint (Tugas #7 & #8)
  const executeRetentionCleanup = async (closedSemesterIds: string[]) => {
    const nowMs = Date.now();
    const closedSet = new Set(closedSemesterIds);
    const driveToken = await getOwnerDriveAccessToken();

    // Hydrate active files from Cloud SQL so cleanup also covers files created before server restart
    try {
      const activeRows = await db
        .select()
        .from(schema.files)
        .where(eq(schema.files.status, 'ACTIVE'));
      activeRows.forEach((row) => {
        if (!vaultState.filesById[row.fileId]) {
          vaultState.filesById[row.fileId] = mapSqlFileRowToVaultEntry(row.fileId, row);
        }
      });
    } catch (err) {
      console.warn('Cloud SQL retention hydration fallback:', err);
    }

    let purgedCount = 0;
    let skippedPermanentCount = 0;
    let freedBytes = 0;

    for (const entry of Object.values(vaultState.filesById)) {
      if (entry.status !== 'ACTIVE') continue;

      // STRICT 4-CLASS PROTECTION GUARD:
      // Never purge Material Attachments, Article Media, Grade Exports, Backups, or Pinned Portfolios!
      if (
        entry.retentionPolicy === 'PERMANENT' ||
        entry.isPinned ||
        entry.category === 'MATERIAL_ATTACHMENT' ||
        entry.category === 'ARTICLE_INLINE_MEDIA' ||
        entry.category === 'GRADE_EXPORT_ARCHIVE' ||
        entry.category === 'FIRESTORE_BACKUP'
      ) {
        skippedPermanentCount += 1;
        continue;
      }

      const eligibleByDate =
        entry.purgeEligibleAfterIso && new Date(entry.purgeEligibleAfterIso).getTime() <= nowMs;
      const eligibleByClosedSet = entry.semesterId && closedSet.has(entry.semesterId);

      if (eligibleByDate || eligibleByClosedSet) {
        if (entry.storageBackend === 'GOOGLE_DRIVE' && driveToken && entry.driveFileId) {
          try {
            await fetch(`https://www.googleapis.com/drive/v3/files/${entry.driveFileId}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${driveToken}` },
            });
          } catch {
            // Continue safely
          }
        }
        if (
          entry.storageBackend === 'NEON_OBJECT_STORAGE' &&
          entry.localPath &&
          isNeonStorageConfigured()
        ) {
          try {
            await deleteFromNeonStorage(entry.localPath);
          } catch {
            // Continue safely
          }
        } else if (entry.localPath && fs.existsSync(entry.localPath)) {
          try {
            fs.unlinkSync(entry.localPath);
          } catch {
            // Continue safely
          }
        }
        entry.status = 'PURGED';
        try {
          await db
            .update(schema.files)
            .set({ status: 'PURGED', updatedAt: new Date() })
            .where(eq(schema.files.fileId, entry.fileId));
        } catch {
          // Non-fatal
        }
        purgedCount += 1;
        freedBytes += entry.sizeBytes;
      }
    }

    saveVaultState(vaultState);
    return { purgedCount, skippedPermanentCount, freedBytes };
  };

  app.post('/api/admin/retention-cleanup', async (req: Request, res: Response) => {
    const teacher = await verifyAuthorizedTeacher(req);
    if (!teacher) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Autentikasi Guru / Pemilik diperlukan untuk menjalankan pembersihan retensi.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }
    const { closedSemesterIds = [] } = req.body as { closedSemesterIds?: string[] };
    const result = await executeRetentionCleanup(closedSemesterIds);
    res.json({
      status: 'ok',
      data: result,
      trace_id: crypto.randomUUID(),
    });
  });

  app.post('/api/cron/scheduled-maintenance', async (req: Request, res: Response) => {
    const expectedSecret = process.env.CRON_SECRET;
    const authHeader = req.headers.authorization || '';
    if (expectedSecret && authHeader !== `Bearer ${expectedSecret}`) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'CRON_SECRET tidak cocok.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const retentionSummary = await executeRetentionCleanup([]);
    res.json({
      status: 'ok',
      data: {
        executedAtIso: new Date().toISOString(),
        retentionSummary,
      },
      trace_id: crypto.randomUUID(),
    });
  });

  // 15. Web Push Notification Endpoints (VAPID Zero-Card Infrastructure)
  let vapidHydrated = false;
  const ensureWebPushVapidKeys = async (): Promise<{ publicKey: string; privateKey: string }> => {
    const envPub = String(process.env.VAPID_PUBLIC_KEY || '').trim();
    const envPriv = String(process.env.VAPID_PRIVATE_KEY || '').trim();
    if (envPub && envPriv) {
      webpush.setVapidDetails('mailto:donimursyad90@gmail.com', envPub, envPriv);
      return { publicKey: envPub, privateKey: envPriv };
    }

    if (vaultState.vapidKeys?.publicKey && vaultState.vapidKeys?.privateKey) {
      webpush.setVapidDetails(
        'mailto:donimursyad90@gmail.com',
        vaultState.vapidKeys.publicKey,
        vaultState.vapidKeys.privateKey
      );
      return vaultState.vapidKeys;
    }

    if (!vapidHydrated && hasReachableSqlSocket()) {
      vapidHydrated = true;
      try {
        const [row] = await db
          .select()
          .from(schema.systemSecrets)
          .where(eq(schema.systemSecrets.secretKey, 'webPushVapid'))
          .limit(1);
        const data = (row?.payload || null) as { publicKey?: string; privateKey?: string } | null;
        if (data?.publicKey && data?.privateKey) {
          vaultState.vapidKeys = { publicKey: data.publicKey, privateKey: data.privateKey };
          saveVaultState(vaultState);
          webpush.setVapidDetails('mailto:donimursyad90@gmail.com', data.publicKey, data.privateKey);
          return vaultState.vapidKeys;
        }
      } catch (err) {
        if (isSqlConnectionUnavailableError(err)) {
          markSqlConnectionUnavailable(err);
        } else {
          console.warn('Gagal memulihkan VAPID keys dari SQL:', err instanceof Error ? err.message : String(err));
        }
      }
    }

    const generated = webpush.generateVAPIDKeys();
    vaultState.vapidKeys = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
    };
    saveVaultState(vaultState);

    if (hasReachableSqlSocket()) {
      try {
        await db
          .insert(schema.systemSecrets)
          .values({
            secretKey: 'webPushVapid',
            payload: {
              publicKey: generated.publicKey,
              privateKey: generated.privateKey,
            },
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: schema.systemSecrets.secretKey,
            set: {
              payload: {
                publicKey: generated.publicKey,
                privateKey: generated.privateKey,
              },
              updatedAt: new Date(),
            },
          });
      } catch (err) {
        if (isSqlConnectionUnavailableError(err)) {
          markSqlConnectionUnavailable(err);
        } else {
          console.warn('Gagal menyimpan VAPID keys ke SQL:', err instanceof Error ? err.message : String(err));
        }
      }
    }

    webpush.setVapidDetails('mailto:donimursyad90@gmail.com', generated.publicKey, generated.privateKey);
    return vaultState.vapidKeys;
  };

  const extractBearerOrBodyToken = (req: Request): string => {
    const authHeader = req.headers.authorization || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const bodyToken =
      typeof (req.body as { idToken?: unknown })?.idToken === 'string'
        ? String((req.body as { idToken?: string }).idToken)
        : '';
    return bearerToken || bodyToken;
  };

  const listAllPushSubscriptions = async (): Promise<VaultPushSubscription[]> => {
    const map = new Map<string, VaultPushSubscription>();
    for (const sub of Object.values(vaultState.pushSubscriptionsById || {})) {
      map.set(sub.subId, sub);
    }
    if (hasReachableSqlSocket()) {
      try {
        const rows = await db.select().from(schema.pushSubscriptions);
        rows.forEach((v) => {
          if (v.subId && v.endpoint && v.p256dh && v.auth && v.uid) {
            map.set(v.subId, {
              subId: String(v.subId),
              uid: String(v.uid),
              role: (v.role as VaultPushSubscription['role']) || 'SISWA',
              teacherUid: String(v.teacherUid || ''),
              studentId: v.studentId ? String(v.studentId) : undefined,
              classId: v.classId ? String(v.classId) : undefined,
              gradeLevel: (v.gradeLevel as VaultPushSubscription['gradeLevel']) || undefined,
              endpoint: String(v.endpoint),
              p256dh: String(v.p256dh),
              auth: String(v.auth),
              updatedAtIso: String(v.updatedAtIso || new Date().toISOString()),
            });
          }
        });
      } catch (err) {
        if (isSqlConnectionUnavailableError(err)) {
          markSqlConnectionUnavailable(err);
        } else {
          console.warn('Gagal membaca pushSubscriptions dari SQL:', err instanceof Error ? err.message : String(err));
        }
      }
    }
    return Array.from(map.values());
  };

  const removePushSubscriptionById = async (subId: string): Promise<void> => {
    if (vaultState.pushSubscriptionsById?.[subId]) {
      delete vaultState.pushSubscriptionsById[subId];
      saveVaultState(vaultState);
    }
    if (!hasReachableSqlSocket()) return;
    try {
      await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.subId, subId));
    } catch {
      // Ignore cleanup errors
    }
  };

  app.get('/api/push/vapid-public-key', async (_req: Request, res: Response) => {
    try {
      const keys = await ensureWebPushVapidKeys();
      res.json({
        status: 'ok',
        data: { publicKey: keys.publicKey },
        trace_id: crypto.randomUUID(),
      });
    } catch (err) {
      res.status(500).json({
        status: 'error',
        code: 'ERR_INTERNAL',
        message: err instanceof Error ? err.message : 'Gagal menyiapkan kunci Web Push.',
        trace_id: crypto.randomUUID(),
      });
    }
  });

  app.post('/api/push/subscribe', async (req: Request, res: Response) => {
    const rawToken = extractBearerOrBodyToken(req);
    const verified = await verifyFirebaseIdToken(rawToken);
    if (!verified) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Token autentikasi tidak valid untuk pendaftaran notifikasi push.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const { subscription, role, teacherUid, studentId, classId, gradeLevel } = req.body as {
      subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
      role?: 'OWNER' | 'GURU' | 'SISWA';
      teacherUid?: string;
      studentId?: string;
      classId?: string;
      gradeLevel?: 'X' | 'XI' | 'XII';
    };

    const endpoint = String(subscription?.endpoint || '').trim();
    const p256dh = String(subscription?.keys?.p256dh || '').trim();
    const authKey = String(subscription?.keys?.auth || '').trim();

    if (!endpoint || !p256dh || !authKey) {
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message: 'Data subscription browser tidak lengkap.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const subId = `sub_${crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 32)}`;
    const nowIso = new Date().toISOString();
    const entry: VaultPushSubscription = {
      subId,
      uid: verified.uid,
      role: role === 'OWNER' || role === 'GURU' ? role : 'SISWA',
      teacherUid: String(teacherUid || verified.uid).slice(0, 128),
      ...(studentId ? { studentId: String(studentId).slice(0, 128) } : {}),
      ...(classId ? { classId: String(classId).slice(0, 128) } : {}),
      ...(gradeLevel ? { gradeLevel } : {}),
      endpoint: endpoint.slice(0, 1000),
      p256dh: p256dh.slice(0, 300),
      auth: authKey.slice(0, 200),
      updatedAtIso: nowIso,
    };

    vaultState.pushSubscriptionsById = vaultState.pushSubscriptionsById || {};
    vaultState.pushSubscriptionsById[subId] = entry;
    saveVaultState(vaultState);

    if (hasReachableSqlSocket()) {
      try {
        await db
          .insert(schema.pushSubscriptions)
          .values({
            subId: entry.subId,
            uid: entry.uid,
            role: entry.role,
            teacherUid: entry.teacherUid,
            studentId: entry.studentId || null,
            classId: entry.classId || null,
            gradeLevel: entry.gradeLevel || null,
            endpoint: entry.endpoint,
            p256dh: entry.p256dh,
            auth: entry.auth,
            updatedAtIso: entry.updatedAtIso,
            createdAt: new Date(),
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: schema.pushSubscriptions.subId,
            set: {
              uid: entry.uid,
              role: entry.role,
              teacherUid: entry.teacherUid,
              studentId: entry.studentId || null,
              classId: entry.classId || null,
              gradeLevel: entry.gradeLevel || null,
              endpoint: entry.endpoint,
              p256dh: entry.p256dh,
              auth: entry.auth,
              updatedAtIso: entry.updatedAtIso,
              updatedAt: new Date(),
            },
          });
      } catch (err) {
        if (isSqlConnectionUnavailableError(err)) {
          markSqlConnectionUnavailable(err);
        } else {
          console.warn('Gagal menyimpan pushSubscription ke SQL:', err instanceof Error ? err.message : String(err));
        }
      }
    }

    res.json({
      status: 'ok',
      data: { subId },
      trace_id: crypto.randomUUID(),
    });
  });

  app.post('/api/push/unsubscribe', async (req: Request, res: Response) => {
    const rawToken = extractBearerOrBodyToken(req);
    const verified = await verifyFirebaseIdToken(rawToken);
    if (!verified) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Sesi tidak valid.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const { endpoint } = req.body as { endpoint?: string };
    const cleanEndpoint = String(endpoint || '').trim();
    if (cleanEndpoint) {
      const subId = `sub_${crypto.createHash('sha256').update(cleanEndpoint).digest('hex').slice(0, 32)}`;
      await removePushSubscriptionById(subId);
    }

    res.json({
      status: 'ok',
      data: { removed: true },
      trace_id: crypto.randomUUID(),
    });
  });

  app.post('/api/push/dispatch', async (req: Request, res: Response) => {
    const rawToken = extractBearerOrBodyToken(req);
    const verified = await verifyFirebaseIdToken(rawToken);
    if (!verified) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Autentikasi diperlukan untuk mengirim notifikasi push.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const {
      recipientScope,
      recipientUid,
      classId,
      gradeLevel,
      includeTeacherUid,
      title,
      body,
      url,
      tag,
    } = req.body as {
      recipientScope?: 'USER' | 'CLASS' | 'GRADE' | 'ALL_STUDENTS';
      recipientUid?: string;
      classId?: string;
      gradeLevel?: 'X' | 'XI' | 'XII';
      includeTeacherUid?: string;
      title?: string;
      body?: string;
      url?: string;
      tag?: string;
    };

    const cleanTitle = String(title || 'Kelas PAI Digital').trim().slice(0, 140);
    const cleanBody = String(body || '').trim().slice(0, 400);
    if (!cleanBody) {
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message: 'Isi notifikasi tidak boleh kosong.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const isTeacher = await isCallerAuthorizedTeacher(verified);
    let effectiveClassId = classId;
    let effectiveIncludeTeacherUid = includeTeacherUid;
    if (!isTeacher) {
      const [stuRow] = await db
        .select({
          activeClassId: schema.students.activeClassId,
          teacherUid: schema.students.teacherUid,
        })
        .from(schema.students)
        .where(and(eq(schema.students.studentUid, verified.uid), eq(schema.students.status, 'AKTIF')))
        .limit(1);
      if (!stuRow) {
        res.status(403).json({
          status: 'error',
          code: 'ERR_FORBIDDEN',
          message: 'Hanya Guru PAI atau siswa aktif yang dapat mengirim notifikasi push.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      if (recipientScope === 'USER') {
        if (!recipientUid || recipientUid !== stuRow.teacherUid) {
          res.status(403).json({
            status: 'error',
            code: 'ERR_FORBIDDEN',
            message: 'Siswa hanya dapat mengirim notifikasi langsung kepada Guru pembimbingnya.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
      } else if (recipientScope === 'CLASS') {
        if (!classId || classId !== stuRow.activeClassId) {
          res.status(403).json({
            status: 'error',
            code: 'ERR_FORBIDDEN',
            message: 'Siswa hanya dapat mengirim notifikasi ke kelas aktifnya sendiri.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
        effectiveClassId = stuRow.activeClassId;
        effectiveIncludeTeacherUid = stuRow.teacherUid || undefined;
      } else {
        res.status(403).json({
          status: 'error',
          code: 'ERR_FORBIDDEN',
          message: 'Siswa tidak memiliki izin menyiarkan notifikasi tingkat atau seluruh siswa.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
    }

    await ensureWebPushVapidKeys();
    const allSubs = await listAllPushSubscriptions();

    const targets = allSubs.filter((sub) => {
      if (sub.uid === verified.uid) return false;
      if (recipientScope === 'USER') {
        return Boolean(recipientUid && sub.uid === recipientUid);
      }
      if (recipientScope === 'CLASS') {
        return Boolean(
          (effectiveClassId && sub.classId === effectiveClassId) ||
            (effectiveIncludeTeacherUid && sub.uid === effectiveIncludeTeacherUid)
        );
      }
      if (recipientScope === 'GRADE') {
        return Boolean(gradeLevel && sub.gradeLevel === gradeLevel && sub.role === 'SISWA');
      }
      if (recipientScope === 'ALL_STUDENTS') {
        return sub.role === 'SISWA';
      }
      return false;
    });

    const payloadJson = JSON.stringify({
      title: cleanTitle,
      body: cleanBody,
      url: url || '/',
      tag: tag || `pai-${Date.now()}`,
    });

    let sentCount = 0;
    await Promise.all(
      targets.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payloadJson
          );
          sentCount += 1;
        } catch (err) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await removePushSubscriptionById(sub.subId);
          }
        }
      })
    );

    res.json({
      status: 'ok',
      data: { targeted: targets.length, sent: sentCount },
      trace_id: crypto.randomUUID(),
    });
  });

  app.post('/api/push/test', async (req: Request, res: Response) => {
    const rawToken = extractBearerOrBodyToken(req);
    const verified = await verifyFirebaseIdToken(rawToken);
    if (!verified) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Masuk terlebih dahulu untuk menguji notifikasi push.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    await ensureWebPushVapidKeys();
    const allSubs = await listAllPushSubscriptions();
    const ownSubs = allSubs.filter((s) => s.uid === verified.uid);

    const payloadJson = JSON.stringify({
      title: 'Kelas PAI Digital',
      body: 'Notifikasi Push berhasil diaktifkan di perangkat Anda.',
      url: '/',
      tag: 'pai-push-test',
    });

    let sentCount = 0;
    await Promise.all(
      ownSubs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payloadJson
          );
          sentCount += 1;
        } catch (err) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await removePushSubscriptionById(sub.subId);
          }
        }
      })
    );

    res.json({
      status: 'ok',
      data: { sent: sentCount },
      trace_id: crypto.randomUUID(),
    });
  });

  // 16. Real-Time Sync Signal Stream (SSE) for Instant Teacher/Student UI Updates
  app.get('/api/realtime/stream', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const rawToken = bearer || queryToken;

    const verified = await verifyFirebaseIdToken(rawToken);
    if (!verified) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Token autentikasi tidak valid untuk stream pembaruan real-time.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const reqRoleRaw = typeof req.query.role === 'string' ? req.query.role.trim() : 'SISWA';
    let resolvedRole: 'OWNER' | 'GURU' | 'SISWA' = 'SISWA';
    if (reqRoleRaw === 'OWNER' || reqRoleRaw === 'GURU') {
      const emailLower = verified.email.toLowerCase();
      const isOwner = emailLower === 'donimursyad90@gmail.com';
      const isAdminOrTeacher = await isCallerAuthorizedTeacher(verified);
      if (isAdminOrTeacher && verified.emailVerified) {
        resolvedRole = isOwner ? 'OWNER' : 'GURU';
      }
    }

    const teacherUid =
      (typeof req.query.teacherUid === 'string' ? req.query.teacherUid.trim() : '') ||
      (resolvedRole === 'SISWA' ? '' : verified.uid);
    const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
    const gradeRaw = typeof req.query.gradeLevel === 'string' ? req.query.gradeLevel.trim() : '';
    const gradeLevel =
      gradeRaw === 'X' || gradeRaw === 'XI' || gradeRaw === 'XII' ? gradeRaw : undefined;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const clientId = crypto.randomUUID();
    const client: RealtimeSseClient = {
      clientId,
      uid: verified.uid,
      role: resolvedRole,
      teacherUid: teacherUid.slice(0, 128),
      ...(classId ? { classId: classId.slice(0, 128) } : {}),
      ...(gradeLevel ? { gradeLevel } : {}),
      res,
    };
    realtimeClients.set(clientId, client);

    const versions = domainVersionsByTeacher.get(client.teacherUid) || {};
    sendSseFrame(res, 'hello', {
      serverTimeMs: Date.now(),
      domainVersions: versions,
    });

    req.on('close', () => {
      realtimeClients.delete(clientId);
    });
  });

  app.post('/api/realtime/emit', async (req: Request, res: Response) => {
    const rawToken = extractBearerOrBodyToken(req);
    const verified = await verifyFirebaseIdToken(rawToken);
    if (!verified) {
      res.status(401).json({
        status: 'error',
        code: 'ERR_UNAUTHORIZED',
        message: 'Autentikasi diperlukan untuk mengirim sinyal sinkronisasi.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const body = req.body as {
      teacherUid?: string;
      scope?: RealtimeScope;
      targetUid?: string;
      targetUids?: string[];
      classId?: string;
      gradeLevel?: 'X' | 'XI' | 'XII';
      domains?: string[];
      label?: string;
    };

    const scope: RealtimeScope =
      body.scope === 'TEACHER' ||
      body.scope === 'USER' ||
      body.scope === 'CLASS' ||
      body.scope === 'GRADE' ||
      body.scope === 'ALL_STUDENTS'
        ? body.scope
        : 'TEACHER';

    const domains = Array.isArray(body.domains)
      ? Array.from(new Set(body.domains.filter((d) => VALID_REALTIME_DOMAINS.has(d)))) as RealtimeDomain[]
      : [];

    if (domains.length === 0) {
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message: 'Minimal satu domain sinkronisasi diperlukan.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    const teacherUid = String(body.teacherUid || '').trim().slice(0, 128);
    if (!teacherUid) {
      res.status(400).json({
        status: 'error',
        code: 'ERR_VALIDATION',
        message: 'teacherUid wajib diisi.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }

    // Authorize scope: only verified teacher/owner can broadcast to CLASS/GRADE/ALL_STUDENTS or arbitrary USER
    if (scope !== 'TEACHER') {
      const authorizedTeacher = await verifyAuthorizedTeacher(req);
      const isStudentGroupSubmission =
        scope === 'USER' &&
        domains.length === 1 &&
        domains[0] === 'submissions' &&
        Array.isArray(body.targetUids);
      if (!authorizedTeacher && !isStudentGroupSubmission) {
        res.status(403).json({
          status: 'error',
          code: 'ERR_FORBIDDEN',
          message: 'Hanya Guru PAI aktif yang dapat menyiarkan pembaruan ke kelas atau siswa.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
    }

    const { deliveredCount, atMs } = emitRealtimeSignal({
      teacherUid,
      scope,
      targetUid: body.targetUid,
      targetUids: body.targetUids,
      classId: body.classId,
      gradeLevel: body.gradeLevel,
      domains,
      label: body.label,
      excludeUid: verified.uid,
    });

    res.json({
      status: 'ok',
      data: { deliveredCount, atMs },
      trace_id: crypto.randomUUID(),
    });
  });

  // 16b. Neon Realtime Live SQL Query Sealing Endpoints (Protected by Firebase Auth + RBAC)
  app.post('/api/neon-realtime/live/chat-messages', async (req: Request, res: Response) => {
    try {
      const caller = await verifyBearerCaller(req);
      if (!caller) {
        res.status(401).json({
          status: 'error',
          code: 'ERR_UNAUTHORIZED',
          message: 'Sesi tidak valid untuk membuka live query pesan.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      const realtimeServer = getNeonRealtimeServer();
      if (!realtimeServer) {
        res.status(503).json({
          status: 'error',
          code: 'ERR_UNAVAILABLE',
          message: 'Neon Realtime belum dikonfigurasi.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const body = (req.body || {}) as {
        roomId?: string;
        roomType?: string;
        teacherUid?: string;
      };
      const roomId = String(body.roomId || '').trim();
      const roomType = String(body.roomType || '').trim();
      const teacherUid = String(body.teacherUid || '').trim();
      if (!roomId) {
        res.status(400).json({
          status: 'error',
          code: 'ERR_VALIDATION',
          message: 'roomId wajib diisi.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const isTeacher = await isCallerAuthorizedTeacher(caller);
      let query;
      if (isTeacher) {
        query = buildTeacherChatMessagesLiveQuery(roomId, teacherUid || undefined);
      } else if (roomType === 'CLASS_DISCUSSION') {
        const [stu] = await db
          .select({
            studentId: schema.students.studentId,
            activeClassId: schema.students.activeClassId,
          })
          .from(schema.students)
          .where(and(eq(schema.students.studentUid, caller.uid), eq(schema.students.status, 'AKTIF')))
          .limit(1);
        if (!stu) {
          res.status(403).json({
            status: 'error',
            code: 'ERR_FORBIDDEN',
            message: 'Akun siswa aktif tidak ditemukan.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
        const stuSanitizedCls = String(stu.activeClassId || '')
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 48);
        let hasClassAccess = Boolean(stuSanitizedCls && roomId === `room_cls_${stuSanitizedCls}`);
        if (!hasClassAccess) {
          const enrs = await db
            .select({ classId: schema.classEnrollments.classId })
            .from(schema.classEnrollments)
            .where(
              and(
                or(
                  eq(schema.classEnrollments.studentUid, caller.uid),
                  eq(schema.classEnrollments.studentId, stu.studentId)
                ),
                eq(schema.classEnrollments.visibilityToStudent, true)
              )
            );
          hasClassAccess = enrs.some(
            (e) =>
              roomId ===
              `room_cls_${String(e.classId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)}`
          );
        }
        if (!hasClassAccess) {
          res.status(403).json({
            status: 'error',
            code: 'ERR_FORBIDDEN',
            message: 'Anda tidak terdaftar di kelas diskusi ini.',
            trace_id: crypto.randomUUID(),
          });
          return;
        }
        query = buildClassChatMessagesLiveQuery(roomId);
      } else {
        query = buildPrivateStudentChatMessagesLiveQuery(roomId, caller.uid);
      }

      const sealed = await realtimeServer.seal({ query });
      res.json({ status: 'ok', data: sealed, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error('POST /api/neon-realtime/live/chat-messages error:', err);
      res.status(500).json({
        status: 'error',
        code: 'ERR_INTERNAL',
        message: 'Gagal menyegel live query pesan percakapan.',
        trace_id: crypto.randomUUID(),
      });
    }
  });

  app.post('/api/neon-realtime/live/chat-rooms', async (req: Request, res: Response) => {
    try {
      const caller = await verifyBearerCaller(req);
      if (!caller) {
        res.status(401).json({
          status: 'error',
          code: 'ERR_UNAUTHORIZED',
          message: 'Sesi tidak valid untuk membuka live query ruang percakapan.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      const realtimeServer = getNeonRealtimeServer();
      if (!realtimeServer) {
        res.status(503).json({
          status: 'error',
          code: 'ERR_UNAVAILABLE',
          message: 'Neon Realtime belum dikonfigurasi.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const body = (req.body || {}) as { teacherUid?: string };
      const isTeacher = await isCallerAuthorizedTeacher(caller);
      let query;
      if (isTeacher) {
        const teacherUid = String(body.teacherUid || caller.uid).trim() || caller.uid;
        query = buildTeacherChatRoomsLiveQuery(teacherUid);
      } else {
        const [stu] = await db
          .select({ activeClassId: schema.students.activeClassId })
          .from(schema.students)
          .where(and(eq(schema.students.studentUid, caller.uid), eq(schema.students.status, 'AKTIF')))
          .limit(1);
        const effectiveClassId = String(stu?.activeClassId || '').trim();
        const activeClassRoomId = effectiveClassId
          ? `room_cls_${effectiveClassId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)}`
          : undefined;
        query = buildStudentChatRoomsLiveQuery(caller.uid, activeClassRoomId);
      }

      const sealed = await realtimeServer.seal({ query });
      res.json({ status: 'ok', data: sealed, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error('POST /api/neon-realtime/live/chat-rooms error:', err);
      res.status(500).json({
        status: 'error',
        code: 'ERR_INTERNAL',
        message: 'Gagal menyegel live query ruang percakapan.',
        trace_id: crypto.randomUUID(),
      });
    }
  });

  app.post('/api/neon-realtime/live/notifications', async (req: Request, res: Response) => {
    try {
      const caller = await verifyBearerCaller(req);
      if (!caller) {
        res.status(401).json({
          status: 'error',
          code: 'ERR_UNAUTHORIZED',
          message: 'Sesi tidak valid untuk membuka live query notifikasi.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }
      const realtimeServer = getNeonRealtimeServer();
      if (!realtimeServer) {
        res.status(503).json({
          status: 'error',
          code: 'ERR_UNAVAILABLE',
          message: 'Neon Realtime belum dikonfigurasi.',
          trace_id: crypto.randomUUID(),
        });
        return;
      }

      const body = (req.body || {}) as {
        mode?: string;
        teacherUid?: string;
        classId?: string;
        gradeLevel?: string;
      };
      const isTeacher = await isCallerAuthorizedTeacher(caller);
      const mode = String(body.mode || (isTeacher ? 'teacher' : 'student'));

      let query;
      if (mode === 'teacher' && isTeacher) {
        const teacherUid = String(body.teacherUid || caller.uid).trim() || caller.uid;
        query = buildTeacherNotificationsLiveQuery(teacherUid);
      } else {
        const [stu] = await db
          .select({
            teacherUid: schema.students.teacherUid,
            activeClassId: schema.students.activeClassId,
            activeGradeLevel: schema.students.activeGradeLevel,
          })
          .from(schema.students)
          .where(and(eq(schema.students.studentUid, caller.uid), eq(schema.students.status, 'AKTIF')))
          .limit(1);
        query = buildStudentNotificationsLiveQuery({
          uid: caller.uid,
          teacherUid: String(stu?.teacherUid || body.teacherUid || '').trim(),
          classId: String(stu?.activeClassId || body.classId || '').trim(),
          gradeLevel: String(stu?.activeGradeLevel || body.gradeLevel || '').trim(),
        });
      }

      const sealed = await realtimeServer.seal({ query });
      res.json({ status: 'ok', data: sealed, trace_id: crypto.randomUUID() });
    } catch (err) {
      console.error('POST /api/neon-realtime/live/notifications error:', err);
      res.status(500).json({
        status: 'error',
        code: 'ERR_INTERNAL',
        message: 'Gagal menyegel live query notifikasi.',
        trace_id: crypto.randomUUID(),
      });
    }
  });

  // 17. Neon PostgreSQL Data API Router (Replaces Client-Side Firestore Queries)
  app.use(
    '/api/db',
    createSqlDataRouter({
      verifyBearerToken: verifyBearerCaller,
      isAuthorizedTeacher: isCallerAuthorizedTeacher,
      emitRealtime: emitRealtimeSignal,
      invalidateUnclaimedCache: () => {
        cachedAdminUnclaimedOptions = null;
      },
      onMutateTeachers: () => {
        vaultState.teacherAuthByUid = {};
        saveVaultState(vaultState);
      },
      onMutateAnswerKeys: (questionId, payload, removed) => {
        if (!questionId) return;
        if (removed) {
          delete vaultState.uhKeysByQuestionId[questionId];
          saveVaultState(vaultState);
          return;
        }
        if (payload) {
          const correctOption = String(payload.correctOption || '') as 'A' | 'B' | 'C' | 'D' | 'E';
          if (['A', 'B', 'C', 'D', 'E'].includes(correctOption)) {
            vaultState.uhKeysByQuestionId[questionId] = {
              questionId,
              assessmentId: String(payload.assessmentId || ''),
              correctOption,
              explanation: String(payload.explanation || ''),
            };
            saveVaultState(vaultState);
          }
        }
      },
    })
  );

  // Fallback 404 JSON specifically for unmatched /api/* routes
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({
      status: 'error',
      code: 'ERR_NOT_FOUND',
      message: 'Endpoint API tidak ditemukan.',
      trace_id: crypto.randomUUID(),
    });
  });

  // Multer & global API JSON error handler (prevents uncaught HTML 500 pages on serverless)
  app.use((err: unknown, req: Request, res: Response, next: express.NextFunction) => {
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({
        status: 'error',
        code: 'ERR_FILE_TOO_LARGE',
        message: 'Ukuran berkas melebihi batas maksimal 25 MB.',
        trace_id: crypto.randomUUID(),
      });
      return;
    }
    if (req.path.startsWith('/api') || req.path.startsWith('/auth/callback')) {
      console.error('Unhandled API error:', err);
      if (!res.headersSent) {
        res.status(500).json({
          status: 'error',
          code: 'ERR_INTERNAL',
          message:
            err instanceof Error ? err.message : 'Terjadi kesalahan internal pada server API.',
          trace_id: crypto.randomUUID(),
        });
      }
      return;
    }
    next(err);
  });

  return app;
}

let cachedSyncApp: express.Express | null = null;
export function getExpressAppSync(): express.Express {
  if (!cachedSyncApp) {
    cachedSyncApp = createExpressAppSync();
  }
  return cachedSyncApp;
}

export async function createExpressApp(): Promise<express.Express> {
  return getExpressAppSync();
}

async function attachStandaloneFrontendAndListen(): Promise<void> {
  void ensureAdminInitialized().catch((err) => {
    console.warn('Inisialisasi latar Firebase Admin gagal:', err);
  });
  const app = getExpressAppSync();
  if (!process.env.VERCEL && process.env.NODE_ENV !== 'production') {
    const vitePkgName = ['vi', 'te'].join('');
    const vitePromise = (
      import(/* @vite-ignore */ vitePkgName) as Promise<typeof import('vite')>
    ).then(({ createServer: createViteServer }) =>
      createViteServer({
        server: { middlewareMode: true, hmr: false, ws: false },
        appType: 'spa',
      })
    );
    vitePromise.catch((err) => {
      console.error('Gagal menginisialisasi Vite middleware:', err);
    });
    app.use((req: Request, res: Response, next: express.NextFunction) => {
      vitePromise
        .then((vite) => vite.middlewares(req, res, next))
        .catch(next);
    });
  } else if (!process.env.VERCEL) {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kelas PAI Digital server running on http://0.0.0.0:${PORT}`);
  });
}

const isDirectExecution =
  !process.env.VERCEL &&
  typeof import.meta?.url === 'string' &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  void attachStandaloneFrontendAndListen();
}

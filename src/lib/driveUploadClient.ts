import { auth } from './firebase';

export interface DriveUploadRequestPayload {
  file: File;
  category:
    | 'PROFILE_PHOTO'
    | 'MATERIAL_ATTACHMENT'
    | 'ARTICLE_INLINE_MEDIA'
    | 'STUDENT_SUBMISSION'
    | 'PORTFOLIO'
    | 'GRADE_EXPORT_ARCHIVE'
    | 'FIRESTORE_BACKUP';
  semesterId: string;
  uploadedByUid: string;
  isPinned: boolean;
  requestId: string;
  ownerStudentId?: string;
  studentName?: string;
  className?: string;
  assessmentTitle?: string;
}

export interface DriveUploadResult {
  fileId: string;
  driveFileId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}

const protectedBlobUrlCache = new Map<string, string>();
const protectedBlobInflight = new Map<string, Promise<string | null>>();

export function registerSimulationFileBlobUrl(fileId: string, blob: Blob): string {
  const url = URL.createObjectURL(blob);
  protectedBlobUrlCache.set(fileId, url);
  return url;
}

async function getFreshFirebaseIdToken(forceRefresh = false): Promise<string> {
  try {
    const authWithReady = auth as unknown as { authStateReady?: () => Promise<void> };
    if (typeof authWithReady.authStateReady === 'function') {
      await authWithReady.authStateReady().catch(() => {});
    }
    if (!auth.currentUser) return '';
    return await auth.currentUser.getIdToken(forceRefresh).catch(() => '');
  } catch {
    return '';
  }
}

const PERSIST_AVATAR_PREFIX = 'pai_protected_img:';
const PERSIST_MAX_CHARS = 350000;

/** Ambil URL gambar yang sudah pernah dimuat (memori atau penyimpanan lokal) tanpa menunggu jaringan. */
export function getCachedProtectedBlobUrl(fileId: string): string | null {
  const cleanId = String(fileId || '').trim();
  if (!cleanId) return null;
  const mem = protectedBlobUrlCache.get(cleanId);
  if (mem) return mem;
  try {
    const persisted = localStorage.getItem(PERSIST_AVATAR_PREFIX + cleanId);
    if (persisted) {
      protectedBlobUrlCache.set(cleanId, persisted);
      return persisted;
    }
  } catch {
    // Penyimpanan lokal tidak tersedia; lanjut tanpa cache.
  }
  return null;
}

/** Hapus cache bila gambar gagal dimuat, supaya tidak terus dipakai. */
export function invalidateProtectedBlobUrl(fileId: string): void {
  const cleanId = String(fileId || '').trim();
  if (!cleanId) return;
  protectedBlobUrlCache.delete(cleanId);
  try {
    localStorage.removeItem(PERSIST_AVATAR_PREFIX + cleanId);
  } catch {
    // abaikan
  }
}

function persistProtectedImage(cleanId: string, blob: Blob): void {
  if (!blob.type.startsWith('image/') || blob.size > 250000) return;
  try {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl || dataUrl.length > PERSIST_MAX_CHARS) return;
      try {
        localStorage.setItem(PERSIST_AVATAR_PREFIX + cleanId, dataUrl);
      } catch {
        // kuota penuh; abaikan
      }
    };
    reader.readAsDataURL(blob);
  } catch {
    // abaikan
  }
}

export async function fetchProtectedFileBlobUrl(fileId: string): Promise<string | null> {
  const cleanId = String(fileId || '').trim();
  if (!cleanId) return null;
  const cached = protectedBlobUrlCache.get(cleanId);
  if (cached) return cached;

  const existingPromise = protectedBlobInflight.get(cleanId);
  if (existingPromise) return existingPromise;

  const loadPromise = (async () => {
    try {
      const targetUrl = `/api/files/${encodeURIComponent(cleanId)}/download`;
      let idToken = await getFreshFirebaseIdToken(false);
      let res = await fetch(targetUrl, {
        headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
      });
      if (res.status === 401 && auth.currentUser) {
        idToken = await getFreshFirebaseIdToken(true);
        if (idToken) {
          res = await fetch(targetUrl, {
            headers: { Authorization: `Bearer ${idToken}` },
          });
        }
      }
      if (!res.ok) return null;
      const blob = await res.blob();
      if (!blob || blob.size === 0) return null;
      const objUrl = URL.createObjectURL(blob);
      protectedBlobUrlCache.set(cleanId, objUrl);
      persistProtectedImage(cleanId, blob);
      return objUrl;
    } catch {
      return null;
    } finally {
      protectedBlobInflight.delete(cleanId);
    }
  })();

  protectedBlobInflight.set(cleanId, loadPromise);
  return loadPromise;
}

export async function openProtectedFile(
  fileId: string,
  fallbackFileName?: string
): Promise<boolean> {
  const blobUrl = await fetchProtectedFileBlobUrl(fileId);
  if (!blobUrl) return false;
  const link = document.createElement('a');
  link.href = blobUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  if (
    fallbackFileName &&
    !/\.(pdf|png|jpe?g|webp|gif|mp4|webm|mov)$/i.test(fallbackFileName)
  ) {
    link.download = fallbackFileName;
  }
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return true;
}

export async function downloadAuthenticatedUrl(
  url: string,
  fileName: string
): Promise<boolean> {
  try {
    let idToken = await getFreshFirebaseIdToken(false);
    let res = await fetch(url, {
      headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
    });
    if (res.status === 401 && auth.currentUser) {
      idToken = await getFreshFirebaseIdToken(true);
      if (idToken) {
        res = await fetch(url, {
          headers: { Authorization: `Bearer ${idToken}` },
        });
      }
    }
    if (!res.ok) return false;
    const blob = await res.blob();
    if (!blob || blob.size === 0) return false;
    const objUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(objUrl), 60_000);
    return true;
  } catch {
    return false;
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

/**
 * Mengunggah berkas hingga 25 MB ke Google Drive Pemilik melalui potongan 2 MiB (resumable chunks),
 * sehingga bebas dari batas payload 4,5 MB pada serverless Vercel maupun masalah CORS browser.
 * Otomatis beralih ke /api/files/upload apabila Google Drive belum dihubungkan (mode offline/vault).
 */
export async function uploadFileToBackendOrDrive(
  payload: DriveUploadRequestPayload
): Promise<DriveUploadResult> {
  const { file } = payload;
  if (file.size > 25 * 1024 * 1024) {
    throw new Error('Ukuran berkas melebihi batas maksimal 25 MB.');
  }

  const headSlice = await file.slice(0, Math.min(file.size, 1024)).arrayBuffer();
  const headBase64 = arrayBufferToBase64(headSlice);
  let idToken = await getFreshFirebaseIdToken(false);

  const initPayloadBody = JSON.stringify({
    requestId: payload.requestId,
    fileName: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    headBase64,
    category: payload.category,
    semesterId: payload.semesterId,
    ownerStudentId: payload.ownerStudentId || '',
    studentName: payload.studentName || '',
    className: payload.className || '',
    assessmentTitle: payload.assessmentTitle || '',
    uploadedByUid: payload.uploadedByUid,
    isPinned: payload.isPinned,
  });

  const buildJsonHeaders = (token: string): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  let initRes = await fetch('/api/files/drive-upload-session', {
    method: 'POST',
    headers: buildJsonHeaders(idToken),
    body: initPayloadBody,
  });

  if (initRes.status === 401 && auth.currentUser) {
    const refreshed = await getFreshFirebaseIdToken(true);
    if (refreshed) {
      idToken = refreshed;
      initRes = await fetch('/api/files/drive-upload-session', {
        method: 'POST',
        headers: buildJsonHeaders(idToken),
        body: initPayloadBody,
      });
    }
  }

  const initRaw = await initRes.text();
  let initBody: {
    status?: string;
    message?: string;
    data?: {
      mode?: 'ALREADY_COMPLETED' | 'CHUNKED_DRIVE' | 'SERVER_PROXY';
      sessionToken?: string;
      chunkSizeBytes?: number;
      entry?: DriveUploadResult;
    };
  } = {};
  try {
    initBody = JSON.parse(initRaw);
  } catch {
    throw new Error(
      `Server mengembalikan respons tidak terduga saat menyiapkan unggahan (HTTP ${initRes.status}).`
    );
  }

  if (!initRes.ok || initBody.status !== 'ok' || !initBody.data) {
    throw new Error(initBody.message || `Gagal memulai unggahan (HTTP ${initRes.status}).`);
  }

  if (initBody.data.mode === 'ALREADY_COMPLETED' && initBody.data.entry) {
    return initBody.data.entry;
  }

  if (initBody.data.mode === 'CHUNKED_DRIVE' && initBody.data.sessionToken) {
    const chunkSize = initBody.data.chunkSizeBytes || 2 * 1024 * 1024;
    const sessionToken = initBody.data.sessionToken;
    let offset = 0;

    while (offset < file.size) {
      const end = Math.min(offset + chunkSize, file.size);
      const chunkBuffer = await file.slice(offset, end).arrayBuffer();

      const chunkRes = await fetch('/api/files/drive-upload-chunk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'x-upload-session': sessionToken,
          'x-chunk-start': String(offset),
          'x-chunk-end': String(end - 1),
        },
        body: chunkBuffer,
      });

      const chunkRaw = await chunkRes.text();
      let chunkBody: {
        status?: string;
        message?: string;
        data?: {
          completed?: boolean;
          nextOffset?: number;
          entry?: DriveUploadResult;
        };
      } = {};
      try {
        chunkBody = JSON.parse(chunkRaw);
      } catch {
        throw new Error(
          chunkRes.status === 413
            ? 'Potongan unggahan melebihi batas ukuran server.'
            : `Gagal mengirim potongan berkas (HTTP ${chunkRes.status}).`
        );
      }

      if (!chunkRes.ok || chunkBody.status !== 'ok' || !chunkBody.data) {
        throw new Error(
          chunkBody.message || `Gagal mengirim potongan berkas ke Google Drive (HTTP ${chunkRes.status}).`
        );
      }

      if (chunkBody.data.completed && chunkBody.data.entry) {
        return chunkBody.data.entry;
      }

      offset = typeof chunkBody.data.nextOffset === 'number' ? chunkBody.data.nextOffset : end;
    }

    throw new Error('Unggahan selesai tetapi konfirmasi Google Drive tidak diterima.');
  }

  // Fallback ke unggahan langsung apabila Google Drive belum dihubungkan (mode SERVER_PROXY)
  const buildUploadFormData = () => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', payload.category);
    fd.append('semesterId', payload.semesterId);
    fd.append('uploadedByUid', payload.uploadedByUid);
    fd.append('isPinned', payload.isPinned ? 'true' : 'false');
    fd.append('requestId', payload.requestId);
    if (payload.ownerStudentId) fd.append('ownerStudentId', payload.ownerStudentId);
    if (payload.studentName) fd.append('studentName', payload.studentName);
    if (payload.className) fd.append('className', payload.className);
    if (payload.assessmentTitle) fd.append('assessmentTitle', payload.assessmentTitle);
    return fd;
  };

  if (!idToken) {
    idToken = await getFreshFirebaseIdToken(false);
  }

  let res = await fetch('/api/files/upload', {
    method: 'POST',
    headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
    body: buildUploadFormData(),
  });

  if (res.status === 401 && auth.currentUser) {
    const refreshed = await getFreshFirebaseIdToken(true);
    if (refreshed) {
      idToken = refreshed;
      res = await fetch('/api/files/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
        body: buildUploadFormData(),
      });
    }
  }

  const rawText = await res.text();
  let body: {
    status?: string;
    message?: string;
    data?: DriveUploadResult;
  } = {};
  try {
    body = JSON.parse(rawText);
  } catch {
    throw new Error(
      res.status === 413
        ? 'Server membatasi unggahan > 4 MB karena Google Drive Pemilik belum terhubung. Hubungkan Google Drive di Pengaturan agar unggahan hingga 25 MB aktif.'
        : `Server mengembalikan respons tidak terduga saat mengunggah berkas (HTTP ${res.status}).`
    );
  }

  if (!res.ok || body.status !== 'ok' || !body.data) {
    throw new Error(body.message || `Gagal mengunggah berkas (HTTP ${res.status}).`);
  }

  if (
    body.data.fileId &&
    body.data.driveFileId?.startsWith('vault_') &&
    (file.type.startsWith('image/') || file.type.startsWith('video/'))
  ) {
    registerSimulationFileBlobUrl(body.data.fileId, file);
  }

  return body.data;
}

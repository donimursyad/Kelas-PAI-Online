import { Files, type StoredFile, type UploadResult } from 'files-sdk';
import { neon } from 'files-sdk/neon';

export const NEON_STORAGE_BUCKET = 'uploads';

let cachedFilesClient: Files | null = null;

export function isNeonStorageConfigured(): boolean {
  return Boolean(
    (process.env.AWS_ACCESS_KEY_ID || '').trim() &&
      (process.env.AWS_SECRET_ACCESS_KEY || '').trim() &&
      (process.env.AWS_ENDPOINT_URL_S3 || '').trim()
  );
}

export function getNeonFilesClient(): Files {
  if (!cachedFilesClient) {
    cachedFilesClient = new Files({
      adapter: neon({
        bucket: NEON_STORAGE_BUCKET,
      }),
    });
  }
  return cachedFilesClient;
}

export function buildNeonObjectKey(category: string, fileId: string, safeName: string): string {
  const safeCategory = String(category || 'general')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  const cleanName = String(safeName || 'file')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 140);
  return `kelas-pai/${safeCategory}/${fileId}_${cleanName}`;
}

export async function uploadToNeonStorage(
  key: string,
  body: Buffer | Uint8Array,
  contentType: string,
  metadata?: Record<string, string>
): Promise<UploadResult> {
  const files = getNeonFilesClient();
  return files.upload(key, body, {
    contentType,
    ...(metadata && Object.keys(metadata).length > 0 ? { metadata } : {}),
  });
}

export async function downloadFromNeonStorage(key: string): Promise<StoredFile> {
  const files = getNeonFilesClient();
  return files.download(key);
}

export async function existsInNeonStorage(key: string): Promise<boolean> {
  const files = getNeonFilesClient();
  return files.exists(key);
}

export async function getNeonStoragePresignedUrl(
  key: string,
  options?: {
    expiresIn?: number;
    responseContentDisposition?: string;
    responseContentType?: string;
  }
): Promise<string> {
  const files = getNeonFilesClient();
  return files.url(key, {
    expiresIn: options?.expiresIn ?? 900,
    ...(options?.responseContentDisposition
      ? { responseContentDisposition: options.responseContentDisposition }
      : {}),
    ...(options?.responseContentType ? { responseContentType: options.responseContentType } : {}),
  });
}

export async function deleteFromNeonStorage(key: string): Promise<void> {
  const files = getNeonFilesClient();
  await files.delete(key);
}

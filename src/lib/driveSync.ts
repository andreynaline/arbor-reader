import type { Book, CityItem, IdeaItem, WishlistItem } from '../types/library';

export const DRIVE_SYNC_FILENAME = 'my-library-sync.json';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export class DriveAuthError extends Error {
  constructor(message = 'Сессия Google Drive истекла. Подключитесь снова.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export interface DriveReaderState {
  abProgress?: Record<string, { page: number; total: number; pct: number }>;
  abNotes?: Record<string, string>;
  abBookmarks?: Record<string, boolean>;
  abBookmarkSnippets?: Record<string, string>;
  abDrawings?: Record<string, unknown>;
  abPaper?: string;
}

export interface DriveSyncPayload {
  version: 1;
  updatedAt: string;
  activeCategory: string;
  categories: string[];
  inProgressIds: string[];
  dismissedRecs: string[];
  dailyGoalMin: number;
  yearlyBookGoal?: number;
  theme: 'light' | 'dark';
  activeCityId: string;
  books: Book[];
  deletedBookIds: string[];
  wishlist: WishlistItem[];
  ideas: IdeaItem[];
  siteHistory: Record<string, number>;
  cities: CityItem[];
  reader?: DriveReaderState;
}

export interface DriveFileMeta {
  id: string;
  name: string;
  modifiedTime?: string;
}

export interface DriveCloudFileMeta extends DriveFileMeta {
  size?: string;
  appProperties?: {
    kind?: string;
    bookId?: string;
  };
}

function handleDriveResponse(res: Response): void {
  if (res.status === 401) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    throw new Error(`Ошибка Google Drive (${res.status})`);
  }
}

export async function findDriveSyncFile(accessToken: string): Promise<DriveFileMeta | null> {
  const q = encodeURIComponent(`name = '${DRIVE_SYNC_FILENAME}' and trashed = false`);
  const url = `${DRIVE_API_BASE}/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)&pageSize=5`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  handleDriveResponse(res);
  const data = (await res.json()) as { files?: DriveFileMeta[] };
  return data.files && data.files.length > 0 ? data.files[0] : null;
}

export async function downloadDriveSyncFile(
  accessToken: string,
  fileId: string
): Promise<DriveSyncPayload> {
  const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  handleDriveResponse(res);
  return (await res.json()) as DriveSyncPayload;
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  payload: DriveSyncPayload,
  boundary: string
): string {
  const body = JSON.stringify(payload);
  return [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    body,
    `--${boundary}--`,
  ].join('\r\n');
}

export async function createDriveSyncFile(
  accessToken: string,
  payload: DriveSyncPayload
): Promise<DriveFileMeta> {
  const boundary = `lib_sync_${Date.now()}`;
  const metadata = {
    name: DRIVE_SYNC_FILENAME,
    parents: ['appDataFolder'],
    mimeType: 'application/json',
  };
  const body = buildMultipartBody(metadata, payload, boundary);
  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,modifiedTime`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  handleDriveResponse(res);
  return (await res.json()) as DriveFileMeta;
}

export async function updateDriveSyncFile(
  accessToken: string,
  fileId: string,
  payload: DriveSyncPayload
): Promise<DriveFileMeta> {
  const boundary = `lib_sync_${Date.now()}`;
  const metadata = {
    name: DRIVE_SYNC_FILENAME,
    mimeType: 'application/json',
  };
  const body = buildMultipartBody(metadata, payload, boundary);
  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(fileId)}?uploadType=multipart&fields=id,name,modifiedTime`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  handleDriveResponse(res);
  return (await res.json()) as DriveFileMeta;
}

export async function deleteDriveSyncFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  handleDriveResponse(res);
}

export async function uploadBookFileToDrive(
  accessToken: string,
  bookId: string,
  file: Blob,
  fileName: string
): Promise<DriveFileMeta> {
  const boundary = `lib_book_${Date.now()}`;
  const metadata = {
    name: fileName,
    parents: ['appDataFolder'],
    mimeType: file.type || 'application/octet-stream',
    appProperties: { kind: 'book', bookId },
  };
  const preamble = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    `Content-Type: ${file.type || 'application/octet-stream'}`,
    '',
    '',
  ].join('\r\n');
  const epilogue = `\r\n--${boundary}--`;
  const body = new Blob([preamble, file, epilogue], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,modifiedTime`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  handleDriveResponse(res);
  return (await res.json()) as DriveFileMeta;
}

export async function downloadBookFileFromDrive(
  accessToken: string,
  fileId: string
): Promise<Blob> {
  const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  handleDriveResponse(res);
  return await res.blob();
}

export async function deleteDriveBookFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  handleDriveResponse(res);
}

export async function listDriveBookFiles(accessToken: string): Promise<DriveCloudFileMeta[]> {
  const q = encodeURIComponent(`appProperties has { key='kind' and value='book' } and trashed = false`);
  const url = `${DRIVE_API_BASE}/files?spaces=appDataFolder&q=${q}&fields=files(id,name,size,modifiedTime,appProperties)&pageSize=100`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  handleDriveResponse(res);
  const data = (await res.json()) as { files?: DriveCloudFileMeta[] };
  return Array.isArray(data.files) ? data.files : [];
}

export async function cleanupOrphanDriveFiles(
  accessToken: string,
  activeBooks: Book[],
  opts?: { graceMs?: number; existingFiles?: DriveCloudFileMeta[] }
): Promise<{ removedIds: string[]; freedBytes: number }> {
  const graceMs = opts?.graceMs ?? 10 * 60 * 1000;
  const files = opts?.existingFiles ?? (await listDriveBookFiles(accessToken));
  const activeDriveIds = new Set(
    activeBooks.map(b => b.driveFileId).filter((id): id is string => Boolean(id))
  );
  const now = Date.now();
  const removedIds: string[] = [];
  let freedBytes = 0;

  for (const file of files) {
    if (activeDriveIds.has(file.id)) continue;
    if (graceMs > 0 && file.modifiedTime) {
      const modTs = Date.parse(file.modifiedTime);
      if (Number.isFinite(modTs) && now - modTs < graceMs) continue;
    }
    try {
      await deleteDriveBookFile(accessToken, file.id);
      removedIds.push(file.id);
      freedBytes += Number(file.size) || 0;
    } catch (err) {
      if (err instanceof DriveAuthError) throw err;
    }
  }

  return { removedIds, freedBytes };
}

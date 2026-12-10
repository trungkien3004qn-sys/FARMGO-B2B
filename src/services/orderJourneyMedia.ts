/**
 * Media helper for Order Journey evidence (Photos & Videos).
 * Primary: uploads files to Backend (server/uploads/journey/) and stores URL in Supabase PostgreSQL MilestoneMedia.
 * Fallback: IndexedDB local browser storage when backend is offline.
 */
import { API_BASE_URL } from './apiClient';

const DB_NAME = 'farmgo_order_journey_media_v1';
const STORE_NAME = 'media_blobs';
const DB_VERSION = 1;

export interface StoredMediaMeta {
  id: string;
  kind: 'image' | 'video';
  name: string;
  mimeType: string;
  sizeBytes: number;
  url?: string;
  uploadedAt: string;
}

export function resolveMediaUrl(url?: string): string | null {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }
  const backendOrigin = API_BASE_URL.replace(/\/api\/?$/, '');
  return `${backendOrigin}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('Không đọc được tệp.'));
    reader.readAsDataURL(file);
  });
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Trình duyệt không hỗ trợ IndexedDB để lưu ảnh/video.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Không thể mở kho lưu trữ media.'));
  });
}

export async function saveMediaFile(file: File, kind: 'image' | 'video'): Promise<StoredMediaMeta> {
  const id = `media-${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const meta: StoredMediaMeta = {
    id,
    kind,
    name: file.name || `${kind}-${Date.now()}`,
    mimeType: file.type || (kind === 'image' ? 'image/jpeg' : 'video/mp4'),
    sizeBytes: file.size,
    uploadedAt: new Date().toISOString(),
  };

  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ id, blob: file, meta });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Lưu tệp thất bại.'));
    });
    db.close();
  } catch (err) {
    console.warn('IndexedDB save fallback warning:', err);
  }

  return meta;
}

export async function loadMediaObjectUrl(mediaId: string): Promise<string | null> {
  try {
    const db = await openMediaDb();
    const record = await new Promise<{ id: string; blob: Blob } | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(mediaId);
      req.onsuccess = () => resolve(req.result as { id: string; blob: Blob } | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!record?.blob) return null;
    return URL.createObjectURL(record.blob);
  } catch {
    return null;
  }
}

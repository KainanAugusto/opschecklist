/**
 * Armazenamento de fotos offline com retry exponencial (RN-E09).
 * Cada foto é armazenada no IndexedDB com estado de upload.
 */

import Dexie, { type Table } from 'dexie';

export interface StoredPhoto {
  id?: number;
  executionId: string;
  itemId: string;
  base64: string;
  contentType: string;
  width: number;
  height: number;
  uploadKey?: string; // S3 key após upload bem-sucedido
  uploadAttempts: number;
  lastAttemptAt?: Date;
  uploadedAt?: Date; // NULL = pendente
  error?: string; // Último erro, se houver
}

export class PhotoStoreDB extends Dexie {
  photos!: Table<StoredPhoto>;

  constructor(name = 'opsck-photos') {
    super(name);
    this.version(1).stores({
      photos: '++id, executionId, itemId, uploadedAt',
    });
  }
}

export class PhotoStore {
  private readonly db: PhotoStoreDB;

  constructor(db: PhotoStoreDB = new PhotoStoreDB()) {
    this.db = db;
  }

  async addPhoto(photo: Omit<StoredPhoto, 'id' | 'uploadAttempts'>): Promise<number> {
    return this.db.photos.add({
      ...photo,
      uploadAttempts: 0,
    });
  }

  async getPhotosByExecution(executionId: string): Promise<StoredPhoto[]> {
    return this.db.photos.where('executionId').equals(executionId).toArray();
  }

  async getPhotosByItem(executionId: string, itemId: string): Promise<StoredPhoto[]> {
    return this.db.photos.where('executionId').equals(executionId).and((p) => p.itemId === itemId).toArray();
  }

  /** Fotos pendentes de upload. */
  async getPending(): Promise<StoredPhoto[]> {
    return this.db.photos.where('uploadedAt').isUndefined().toArray();
  }

  /** Marca uma foto como tendo uma tentativa de upload. */
  async markAttempt(id: number, error?: string): Promise<void> {
    await this.db.photos.update(id, {
      uploadAttempts: (p) => p.uploadAttempts + 1,
      lastAttemptAt: new Date(),
      error,
    });
  }

  /** Marca uma foto como upload bem-sucedido. */
  async markUploaded(id: number, uploadKey: string): Promise<void> {
    await this.db.photos.update(id, {
      uploadKey,
      uploadedAt: new Date(),
      error: undefined,
    });
  }

  async deletePhoto(id: number): Promise<void> {
    await this.db.photos.delete(id);
  }

  async clear(): Promise<void> {
    await this.db.photos.clear();
  }
}

const globalPhotoStore = new PhotoStore();

export function getPhotoStore(): PhotoStore {
  return globalPhotoStore;
}

/**
 * Retry exponencial com jitter para uploads de foto.
 * Segue: base 2^attempt + jitter aleatório.
 */
export function calculateBackoffMs(attempt: number): number {
  const base = Math.pow(2, Math.min(attempt, 5)); // cap em 2^5 = 32 segundos
  const jitter = Math.random() * 1000; // até 1 segundo de jitter
  return base * 1000 + jitter;
}

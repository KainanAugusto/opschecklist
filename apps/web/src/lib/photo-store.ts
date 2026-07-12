/**
 * Fila de binárias pendentes de upload (RN-E09, doc 05 §4) — a metade cliente do
 * upload offline de evidências. Fotos e assinatura entram aqui como Blob (base64)
 * e sobem por retry exponencial quando a rede volta; a execução conclui sem
 * esperar o upload (`uploadedAt` = NULL marca a pendência).
 *
 * Sobrevive a fechar o navegador (IndexedDB), igual à fila de mutações (RN-E07).
 */

import Dexie, { type Table } from 'dexie';

export type BinaryKind = 'photo' | 'signature';

export interface PendingUpload {
  id?: number;
  /**
   * UUID da mutação de sync que ANEXA a evidência ao servidor. Estável entre
   * re-uploads do mesmo blob → idempotência total (o servidor devolve a Photo
   * original no replay, cenário 5 do doc 05 §6).
   */
  mutationUuid: string;
  kind: BinaryKind;
  executionId: string;
  itemId?: string; // só para foto (assinatura é da execução inteira)
  base64: string;
  contentType: string;
  width: number;
  height: number;
  bytes: number;
  uploadKey?: string; // chave do storage após upload bem-sucedido
  uploadAttempts: number;
  lastAttemptAt?: number; // epoch ms — base do backoff
  uploadedAt?: number; // epoch ms; undefined = pendente
  error?: string;
}

export class UploadQueueDB extends Dexie {
  uploads!: Table<PendingUpload, number>;

  constructor(name = 'opsck-uploads') {
    super(name);
    this.version(1).stores({
      uploads: '++id, executionId, itemId, kind',
    });
  }
}

export class UploadQueue {
  private readonly db: UploadQueueDB;

  constructor(db: UploadQueueDB = new UploadQueueDB()) {
    this.db = db;
  }

  async add(upload: Omit<PendingUpload, 'id' | 'uploadAttempts'>): Promise<number> {
    return this.db.uploads.add({ ...upload, uploadAttempts: 0 });
  }

  async byItem(executionId: string, itemId: string): Promise<PendingUpload[]> {
    return this.db.uploads
      .where('executionId')
      .equals(executionId)
      .and((u) => u.itemId === itemId)
      .toArray();
  }

  /** Binárias ainda não enviadas (scan pequeno — a fila é de poucos itens). */
  async pending(): Promise<PendingUpload[]> {
    return this.db.uploads.filter((u) => u.uploadedAt == null).toArray();
  }

  async markAttempt(id: number, error?: string): Promise<void> {
    const current = await this.db.uploads.get(id);
    if (!current) return;
    await this.db.uploads.update(id, {
      uploadAttempts: current.uploadAttempts + 1,
      lastAttemptAt: Date.now(),
      error,
    });
  }

  async markUploaded(id: number, uploadKey: string): Promise<void> {
    await this.db.uploads.update(id, {
      uploadKey,
      uploadedAt: Date.now(),
      error: undefined,
    });
  }

  async remove(id: number): Promise<void> {
    await this.db.uploads.delete(id);
  }

  async clear(): Promise<void> {
    await this.db.uploads.clear();
  }
}

let singleton: UploadQueue | null = null;

export function getUploadQueue(): UploadQueue {
  if (typeof window === 'undefined') throw new Error('UploadQueue só existe no cliente');
  if (!singleton) singleton = new UploadQueue();
  return singleton;
}

/**
 * Backoff exponencial com jitter entre tentativas de upload (doc 05 §4).
 * base = 2^attempt segundos (teto 32s) + até 1s de jitter.
 */
export function calculateBackoffMs(attempt: number): number {
  const base = Math.pow(2, Math.min(attempt, 5)) * 1000; // teto 32s
  const jitter = Math.random() * 1000;
  return base + jitter;
}

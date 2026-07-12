import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, resolve } from 'node:path';
import { Injectable } from '@nestjs/common';

/** Extensão aceita por content-type (evidências: fotos e assinatura, RN-E09/E04). */
const EXT_BY_TYPE: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export interface StoredObject {
  key: string;
  contentHash: string;
  bytes: number;
}

/**
 * Storage de objetos (RN-J03). Interface única; driver de DISCO local em dev.
 * Em produção troca-se por S3 (presigned) sem mudar os chamadores — por isso as
 * colunas continuam `*S3Key` guardando só a chave opaca.
 */
@Injectable()
export class StorageService {
  private readonly root = resolve(process.cwd(), process.env.STORAGE_DIR ?? '.storage');

  contentTypeFor(key: string): string {
    const ext = key.split('.').pop()?.toLowerCase();
    const entry = Object.entries(EXT_BY_TYPE).find(([, e]) => e === ext);
    return entry?.[0] ?? 'application/octet-stream';
  }

  isSupportedType(contentType: string): boolean {
    return contentType in EXT_BY_TYPE;
  }

  /** Grava um buffer sob uma chave opaca e inviolável (uuid). */
  async put(prefix: string, contentType: string, data: Buffer): Promise<StoredObject> {
    const key = `${prefix}/${randomUUID()}.${EXT_BY_TYPE[contentType]}`;
    const full = this.pathFor(key);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, data);
    return {
      key,
      contentHash: createHash('sha256').update(data).digest('hex'),
      bytes: data.byteLength,
    };
  }

  /** Grava bytes arbitrários (ex.: PDF de relatório, S06.3) sob uma chave opaca. */
  async putBytes(prefix: string, ext: string, data: Buffer): Promise<StoredObject> {
    const key = `${prefix}/${randomUUID()}.${ext}`;
    const full = this.pathFor(key);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, data);
    return {
      key,
      contentHash: createHash('sha256').update(data).digest('hex'),
      bytes: data.byteLength,
    };
  }

  async get(key: string): Promise<Buffer> {
    return readFile(this.pathFor(key));
  }

  /** Resolve a chave para um caminho DENTRO da raiz (barra o path traversal). */
  private pathFor(key: string): string {
    const full = normalize(join(this.root, key));
    if (!full.startsWith(this.root)) throw new Error('chave de storage inválida');
    return full;
  }
}

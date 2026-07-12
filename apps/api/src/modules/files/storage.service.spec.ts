import { createHash } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { StorageService } from './storage.service';

const storage = new StorageService();

afterAll(async () => {
  // Limpa só o prefixo de teste (STORAGE_DIR/test-org).
  await rm(resolve(process.cwd(), process.env.STORAGE_DIR ?? '.storage', 'test-org'), {
    recursive: true,
    force: true,
  });
});

describe('StorageService (RN-E04/E09)', () => {
  it('grava e lê de volta o mesmo conteúdo, com hash sha256', async () => {
    const data = Buffer.from('conteudo-de-assinatura');
    const stored = await storage.put('test-org/signatures', 'image/png', data);

    expect(stored.key.startsWith('test-org/signatures/')).toBe(true);
    expect(stored.key.endsWith('.png')).toBe(true);
    expect(stored.bytes).toBe(data.byteLength);
    expect(stored.contentHash).toBe(createHash('sha256').update(data).digest('hex'));

    const back = await storage.get(stored.key);
    expect(back.equals(data)).toBe(true);
  });

  it('reconhece tipos suportados e mapeia content-type pela extensão', () => {
    expect(storage.isSupportedType('image/png')).toBe(true);
    expect(storage.isSupportedType('application/pdf')).toBe(false);
    expect(storage.contentTypeFor('x/y/abc.jpg')).toBe('image/jpeg');
  });
});

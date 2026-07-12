import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncMutation } from '@opsck/shared';
import { UploadQueue, UploadQueueDB } from '@/lib/photo-store';
import { flushUploads } from '@/lib/uploader';

/**
 * Upload offline de binárias com retry (RN-E09, doc 05 §4). A foto/assinatura é
 * capturada sem rede, sobrevive no IndexedDB e sobe ao reconectar — nada se perde.
 */
describe('flushUploads — binárias offline (RN-E09)', () => {
  let store: UploadQueue;
  let enqueued: SyncMutation[];
  const enqueue = async (m: SyncMutation) => {
    enqueued.push(m);
  };

  beforeEach(() => {
    store = new UploadQueue(new UploadQueueDB(`test-${crypto.randomUUID()}`));
    enqueued = [];
  });

  const addPhoto = () =>
    store.add({
      mutationUuid: crypto.randomUUID(),
      kind: 'photo',
      executionId: crypto.randomUUID(),
      itemId: crypto.randomUUID(),
      base64: 'AAAA',
      contentType: 'image/jpeg',
      width: 1280,
      height: 960,
      bytes: 1000,
    });

  it('sucesso: sobe, enfileira execution.photo com o mutationUuid do blob e marca enviada', async () => {
    await addPhoto();
    const stored = (await store.pending())[0]!;
    const post = vi.fn().mockResolvedValue({ key: 'org/photos/x.jpg', contentHash: 'h', bytes: 900 });

    const res = await flushUploads('tok', { store, enqueue, post });

    expect(res).toEqual({ uploaded: 1, pending: 0 });
    expect(post).toHaveBeenCalledOnce();
    expect(enqueued).toHaveLength(1);
    expect(enqueued[0]!.kind).toBe('execution.photo');
    // Idempotência: a mutação reusa o UUID estável do blob (cenário 5, doc 05 §6).
    expect(enqueued[0]!.client_uuid).toBe(stored.mutationUuid);
    expect(enqueued[0]!.payload).toMatchObject({ s3_key: 'org/photos/x.jpg', bytes: 900 });
    expect(await store.pending()).toHaveLength(0);
  });

  it('falha de rede: nada perdido — marca tentativa e continua pendente para retry', async () => {
    await addPhoto();
    const post = vi.fn().mockRejectedValue(new Error('offline'));

    const res = await flushUploads('tok', { store, enqueue, post });

    expect(res).toEqual({ uploaded: 0, pending: 1 });
    expect(enqueued).toHaveLength(0);
    const still = (await store.pending())[0]!;
    expect(still.uploadAttempts).toBe(1);
    expect(still.lastAttemptAt).toBeTypeOf('number');
  });

  it('backoff: não retenta antes da janela exponencial expirar', async () => {
    await addPhoto();
    // 1ª tentativa falha (marca lastAttemptAt).
    await flushUploads('tok', { store, enqueue, post: vi.fn().mockRejectedValue(new Error('x')) });
    const after = (await store.pending())[0]!;

    // Logo em seguida (dentro do backoff de ~2s) → pula sem chamar o upload.
    const post = vi.fn().mockResolvedValue({ key: 'k', contentHash: 'h', bytes: 1 });
    await flushUploads('tok', {
      store,
      enqueue,
      post,
      now: () => (after.lastAttemptAt ?? 0) + 100,
    });
    expect(post).not.toHaveBeenCalled();
    expect(await store.pending()).toHaveLength(1);
  });

  it('assinatura: sobe e enfileira execution.sign com a chave real', async () => {
    await store.add({
      mutationUuid: crypto.randomUUID(),
      kind: 'signature',
      executionId: crypto.randomUUID(),
      base64: 'BBBB',
      contentType: 'image/png',
      width: 0,
      height: 0,
      bytes: 500,
    });
    const post = vi.fn().mockResolvedValue({ key: 'org/signatures/s.png', contentHash: 'h', bytes: 500 });

    await flushUploads('tok', { store, enqueue, post });

    expect(enqueued).toHaveLength(1);
    expect(enqueued[0]!.kind).toBe('execution.sign');
    expect(enqueued[0]!.payload).toMatchObject({ signature_key: 'org/signatures/s.png' });
  });

  it('sem token: não sobe nada e reporta os pendentes', async () => {
    await addPhoto();
    const post = vi.fn();
    const res = await flushUploads(null, { store, enqueue, post });
    expect(post).not.toHaveBeenCalled();
    expect(res).toEqual({ uploaded: 0, pending: 1 });
  });
});

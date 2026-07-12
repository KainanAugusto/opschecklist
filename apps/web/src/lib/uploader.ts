import type { SyncMutation } from '@opsck/shared';
import { apiFetch } from '@/lib/api';
import { calculateBackoffMs, getUploadQueue, type BinaryKind, type UploadQueue } from '@/lib/photo-store';
import { getQueue } from '@/lib/sync/client';

interface UploadResponse {
  key: string;
  contentHash: string;
  bytes: number;
}

/** POST /uploads real (default de produção). */
function defaultPost(
  body: { kind: BinaryKind; contentType: string; data: string },
  token: string,
): Promise<UploadResponse> {
  return apiFetch<UploadResponse>('/uploads', { method: 'POST', token, body });
}

export interface FlushDeps {
  store?: UploadQueue;
  enqueue?: (mutation: SyncMutation) => Promise<void>;
  post?: (
    body: { kind: BinaryKind; contentType: string; data: string },
    token: string,
  ) => Promise<UploadResponse>;
  now?: () => number;
}

/**
 * Drena a fila de binárias pendentes (RN-E09, doc 05 §4). Para cada foto/assinatura:
 *   1. POST /uploads (base64) → chave opaca do storage.
 *   2. Enfileira a mutação que ANEXA a evidência (execution.photo | execution.sign)
 *      reusando o `mutationUuid` do blob → idempotência (re-upload não duplica a
 *      Photo; cenário 5 do doc 05 §6).
 *   3. Marca a binária como enviada.
 *
 * Falha marca a tentativa e recua (backoff exponencial) para a próxima passada —
 * nada é perdido. As mutações enfileiradas aqui são despachadas pelo flush normal
 * da fila de sync.
 */
export async function flushUploads(
  token: string | null,
  deps: FlushDeps = {},
): Promise<{ uploaded: number; pending: number }> {
  const store = deps.store ?? getUploadQueue();
  const enqueue = deps.enqueue ?? ((m: SyncMutation) => getQueue().enqueue(m));
  const post = deps.post ?? defaultPost;
  const now = (deps.now ?? Date.now)();

  if (!token) return { uploaded: 0, pending: (await store.pending()).length };

  const pending = await store.pending();
  let uploaded = 0;

  for (const p of pending) {
    if (p.id == null) continue;
    // Respeita o backoff entre tentativas do mesmo blob.
    if (p.lastAttemptAt != null && now - p.lastAttemptAt < calculateBackoffMs(p.uploadAttempts)) {
      continue;
    }
    try {
      const up = await post({ kind: p.kind, contentType: p.contentType, data: p.base64 }, token);
      if (p.kind === 'photo') {
        if (!p.itemId) throw new Error('foto sem itemId');
        await enqueue({
          client_uuid: p.mutationUuid,
          kind: 'execution.photo',
          payload: {
            execution_id: p.executionId,
            item_id: p.itemId,
            s3_key: up.key,
            content_hash: up.contentHash,
            width: p.width,
            height: p.height,
            bytes: up.bytes,
          },
          device_time: new Date(now).toISOString(),
        });
      } else {
        // Assinatura enviada offline: troca o marcador pela chave real (RN-E04).
        await enqueue({
          client_uuid: p.mutationUuid,
          kind: 'execution.sign',
          payload: { execution_id: p.executionId, signature_key: up.key },
          device_time: new Date(now).toISOString(),
        });
      }
      await store.markUploaded(p.id, up.key);
      uploaded++;
    } catch (err) {
      await store.markAttempt(p.id, err instanceof Error ? err.message : 'upload_failed');
    }
  }

  return { uploaded, pending: (await store.pending()).length };
}

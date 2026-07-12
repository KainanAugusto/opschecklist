import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { SyncBatchResponse, SyncMutation, SyncMutationKind } from '@opsck/shared';
import { SyncQueue, SyncQueueDB } from './queue';

function makeMutation(kind: SyncMutationKind, payload: Record<string, unknown>): SyncMutation {
  return {
    client_uuid: crypto.randomUUID(),
    kind,
    payload,
    device_time: new Date().toISOString(),
  };
}

describe('SyncQueue — fila offline (doc 05 §6)', () => {
  let queue: SyncQueue;

  beforeEach(() => {
    // Banco isolado por teste (fake-indexeddb).
    queue = new SyncQueue(new SyncQueueDB(`test-${crypto.randomUUID()}`));
  });

  it('enfileira preservando a ordem do lote', async () => {
    const m1 = makeMutation('execution.claim', { execution_id: crypto.randomUUID() });
    const m2 = makeMutation('execution.answer', {
      execution_id: crypto.randomUUID(),
      item_id: crypto.randomUUID(),
      value: true,
    });
    await queue.enqueue(m1);
    await queue.enqueue(m2);

    const pending = await queue.pending();
    expect(pending.map((p) => p.client_uuid)).toEqual([m1.client_uuid, m2.client_uuid]);
  });

  it('flush marca synced/rejected e esvazia os pendentes', async () => {
    const m1 = makeMutation('execution.claim', { execution_id: crypto.randomUUID() });
    const m2 = makeMutation('execution.claim', { execution_id: crypto.randomUUID() });
    await queue.enqueue(m1);
    await queue.enqueue(m2);

    const send = async (batch: SyncMutation[]): Promise<SyncBatchResponse> => ({
      results: [
        { client_uuid: batch[0]!.client_uuid, status: 'applied' },
        { client_uuid: batch[1]!.client_uuid, status: 'rejected', code: 'execution_already_claimed' },
      ],
    });

    const res = await queue.flush(send);
    expect(res).toEqual({ accepted: 1, rejected: 1 });
    expect(await queue.pending()).toHaveLength(0);
  });

  it('re-flush não reenvia o que já foi sincronizado (idempotência local)', async () => {
    await queue.enqueue(makeMutation('execution.claim', { execution_id: crypto.randomUUID() }));

    let sends = 0;
    const send = async (batch: SyncMutation[]): Promise<SyncBatchResponse> => {
      sends++;
      return { results: batch.map((b) => ({ client_uuid: b.client_uuid, status: 'applied' as const })) };
    };

    await queue.flush(send);
    await queue.flush(send); // nada pendente → não chama send de novo
    expect(sends).toBe(1);
  });

  it('statusOf devolve o veredito do servidor por client_uuid (cenário 4)', async () => {
    const m = makeMutation('execution.complete', {
      execution_id: crypto.randomUUID(),
      signature_key: 'sig/x.png',
    });
    await queue.enqueue(m);
    const send = async (batch: SyncMutation[]): Promise<SyncBatchResponse> => ({
      results: [{ client_uuid: batch[0]!.client_uuid, status: 'rejected', code: 'window_expired' }],
    });
    await queue.flush(send);

    expect(await queue.statusOf(m.client_uuid)).toEqual({ status: 'rejected', code: 'window_expired' });
    expect(await queue.statusOf(crypto.randomUUID())).toBeNull();
  });

  it('replayed conta como aceito (servidor já tem)', async () => {
    await queue.enqueue(
      makeMutation('execution.answer', {
        execution_id: crypto.randomUUID(),
        item_id: crypto.randomUUID(),
        value: true,
      }),
    );

    const send = async (batch: SyncMutation[]): Promise<SyncBatchResponse> => ({
      results: [{ client_uuid: batch[0]!.client_uuid, status: 'replayed' }],
    });

    const res = await queue.flush(send);
    expect(res.accepted).toBe(1);
  });
});

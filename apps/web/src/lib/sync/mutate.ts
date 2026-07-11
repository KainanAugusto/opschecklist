import type { SyncMutationKind } from '@opsck/shared';
import { apiFetch } from '@/lib/api';

/** Resultado por mutação, espelho do servidor (doc 06 §3). */
export interface MutationOutcome {
  status: 'applied' | 'replayed' | 'rejected';
  code?: string;
  entity?: unknown;
}

/**
 * Caminho ONLINE de uma mutação de sync (S04.1) — envia um lote de 1 e devolve
 * o resultado único. O servidor é idempotente por client_uuid, então este
 * caminho convive com a fila Dexie offline (queue.ts) que entra no S04.2.
 */
export async function runSyncMutation(
  kind: SyncMutationKind,
  payload: Record<string, unknown>,
  token: string | null,
): Promise<MutationOutcome> {
  const res = await apiFetch<{ results: MutationOutcome[] }>('/sync/mutations', {
    method: 'POST',
    token,
    body: {
      mutations: [
        {
          client_uuid: crypto.randomUUID(),
          kind,
          payload,
          device_time: new Date().toISOString(),
        },
      ],
    },
  });
  // Um lote de 1 → um resultado. Se o servidor devolver vazio, tratamos como
  // rejeição defensiva em vez de estourar (a UI mostra o aviso e recarrega).
  return res.results[0] ?? { status: 'rejected', code: 'no_result' };
}

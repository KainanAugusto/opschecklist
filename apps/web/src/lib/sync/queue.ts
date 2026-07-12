import Dexie, { type Table } from 'dexie';
import type { SyncBatchResponse, SyncMutation } from '@opsck/shared';

/**
 * Fila de mutações offline (doc 05 §6) — a metade cliente do protocolo de sync.
 *
 * Toda escrita do operador é gravada aqui primeiro (offline-first) e aplicada
 * otimisticamente na UI. O flush envia o lote em ordem para POST /v1/sync/mutations;
 * o servidor é idempotente por client_uuid, então reenvio nunca duplica efeito.
 * A fila persiste no IndexedDB e sobrevive a fechar o navegador (RN-E07).
 */

export type QueueStatus = 'pending' | 'synced' | 'rejected';

export interface QueuedMutation extends SyncMutation {
  /** Ordem de enfileiramento (auto-increment) — preserva a ordem do lote. */
  seq?: number;
  status: QueueStatus;
  /** Código de rejeição do servidor, quando status = 'rejected'. */
  code?: string;
}

export class SyncQueueDB extends Dexie {
  mutations!: Table<QueuedMutation, number>;

  constructor(name = 'opsck-sync') {
    super(name);
    this.version(1).stores({
      // seq = PK auto-increment; índices por client_uuid e status.
      mutations: '++seq, client_uuid, status',
    });
  }
}

export type SendFn = (batch: SyncMutation[]) => Promise<SyncBatchResponse>;

export class SyncQueue {
  private readonly db: SyncQueueDB;

  constructor(db: SyncQueueDB = new SyncQueueDB()) {
    this.db = db;
  }

  /** Enfileira uma mutação (offline-first, aplicação otimista na UI acontece à parte). */
  async enqueue(mutation: SyncMutation): Promise<void> {
    await this.db.mutations.add({ ...mutation, status: 'pending' });
  }

  /** Mutações pendentes, em ordem de enfileiramento. */
  async pending(): Promise<QueuedMutation[]> {
    return this.db.mutations.where('status').equals('pending').sortBy('seq');
  }

  /** Situação de uma mutação por client_uuid — a UI lê o veredito do servidor. */
  async statusOf(clientUuid: string): Promise<{ status: QueueStatus; code?: string } | null> {
    const row = await this.db.mutations.where('client_uuid').equals(clientUuid).first();
    return row ? { status: row.status, code: row.code } : null;
  }

  /**
   * Envia o lote pendente em ordem e concilia os resultados (doc 06 §3).
   * Retorna quantas foram aceitas (applied/replayed). Rejeitadas ficam marcadas
   * para a UI explicar (ex.: conflito de claim, doc 07 §5).
   */
  async flush(send: SendFn): Promise<{ accepted: number; rejected: number }> {
    const pending = await this.pending();
    if (pending.length === 0) return { accepted: 0, rejected: 0 };

    const batch: SyncMutation[] = pending.map(({ client_uuid, kind, payload, device_time }) => ({
      client_uuid,
      kind,
      payload,
      device_time,
    }));

    const response = await send(batch);
    let accepted = 0;
    let rejected = 0;

    for (const result of response.results) {
      const item = pending.find((p) => p.client_uuid === result.client_uuid);
      if (item?.seq == null) continue;
      if (result.status === 'rejected') {
        rejected++;
        await this.db.mutations.update(item.seq, { status: 'rejected', code: result.code });
      } else {
        // applied | replayed — ambos significam "o servidor tem" (idempotência).
        accepted++;
        await this.db.mutations.update(item.seq, { status: 'synced' });
      }
    }

    return { accepted, rejected };
  }

  /**
   * Registra o Background Sync (Chrome/Android — caminho principal do doc 10 §3):
   * o SW acorda e chama o flush ao reconectar, mesmo com o app fechado.
   * No-op em ambientes sem a API (o flush em foreground é a rede de segurança).
   */
  async registerBackgroundSync(tag = 'opsck-sync'): Promise<boolean> {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.ready;
    const sync = (reg as ServiceWorkerRegistration & { sync?: { register(t: string): Promise<void> } })
      .sync;
    if (!sync) return false;
    await sync.register(tag);
    return true;
  }
}

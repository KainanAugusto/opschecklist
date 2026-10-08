import type { Table } from 'dexie';
import { publicSyncResponse, type PublicSyncResponse, type SyncMutation } from '@opsck/shared';
import { SyncQueue, SyncQueueDB } from './sync/queue';

export const DEMO_ITEMS = [
  { id: 'a0da00a1-0000-4000-8000-000000000001', label: 'surfaces' },
  { id: 'a0da00a1-0000-4000-8000-000000000002', label: 'labels' },
  { id: 'a0da00a1-0000-4000-8000-000000000003', label: 'equipment' },
] as const;
const EXECUTION_ID = 'a0da00a1-0000-4000-8000-000000000010';
type Answer = 'pass' | 'fail';

export interface DemoRun {
  id: string;
  capability: string;
  answers: Record<string, Answer>;
  signature: string;
  completedAt: string | null;
  serverCompletedAt: string | null;
  serverAnswers: Record<string, Answer>;
  syncedAt: string | null;
  acceptedIds: string[];
  receiptId: string | null;
}
const initialRun = (): DemoRun => ({
  id: 'turno-demo', capability: Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join(''),
  answers: {}, signature: '', completedAt: null, serverCompletedAt: null, serverAnswers: {}, syncedAt: null, acceptedIds: [], receiptId: null,
});
type Transport = (batch: SyncMutation[], capability: string) => Promise<PublicSyncResponse>;
const sendToServer: Transport = async (mutations, capability) => {
  const response = await fetch('/portfolio/opschecklist/api/sync', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${capability}` },
    body: JSON.stringify({ mutations }), signal: AbortSignal.timeout(8000), cache: 'no-store',
  });
  if (!response.ok) throw new Error('syncFailed');
  return publicSyncResponse.parse(await response.json());
};

/** Isolada do banco de produção. A fila é a mesma implementação usada pelo operador. */
export class DemoStore extends SyncQueueDB {
  runs!: Table<DemoRun, string>;
  readonly queue: SyncQueue;

  constructor(name = 'opsck-public-live-v2', private readonly send: Transport = sendToServer) {
    super(name);
    this.version(2).stores({ mutations: '++seq, client_uuid, status', runs: 'id' });
    this.queue = new SyncQueue(this);
  }

  async readRun() {
    return this.transaction('rw', this.runs, async () => {
      const existing = await this.runs.get('turno-demo');
      if (existing) {
        const run = { ...existing, serverCompletedAt: existing.serverCompletedAt ?? null, serverAnswers: existing.serverAnswers ?? {} };
        if (existing.serverCompletedAt === undefined || existing.serverAnswers === undefined) await this.runs.put(run);
        return run;
      }
      const run = initialRun();
      await this.runs.put(run);
      return run;
    });
  }

  async answer(itemId: string, answer: Answer) {
    if (!DEMO_ITEMS.some((item) => item.id === itemId)) throw new Error('invalidItem');
    await this.transaction('rw', this.runs, this.mutations, async () => {
      const run = await this.readRun();
      if (run.completedAt) throw new Error('completed');
      if (run.answers[itemId] === answer) return;
      // Keep one ledger slot for completion, including work queued while offline.
      if (await this.mutations.count() >= 199) throw new Error('runLimit');
      await this.queue.enqueue({ client_uuid: crypto.randomUUID(), kind: 'execution.answer',
        payload: { execution_id: EXECUTION_ID, item_id: itemId, value: answer === 'pass', result: answer },
        device_time: new Date().toISOString() });
      await this.runs.put({ ...run, answers: { ...run.answers, [itemId]: answer } });
    });
  }

  async complete(signature: string) {
    await this.transaction('rw', this.runs, this.mutations, async () => {
      const run = await this.readRun();
      if (run.completedAt) return;
      if (!DEMO_ITEMS.every((item) => run.answers[item.id]) || signature.trim().length < 2) {
        throw new Error('incomplete');
      }
      if (await this.mutations.count() >= 200) throw new Error('runLimit');
      const completedAt = new Date().toISOString();
      await this.queue.enqueue({ client_uuid: crypto.randomUUID(), kind: 'execution.complete',
        payload: { execution_id: EXECUTION_ID, signature_key: 'demo/local-signature' },
        device_time: completedAt });
      await this.runs.put({ ...run, signature: signature.trim().slice(0, 60), completedAt });
    });
  }

  /** Confirmação durável do servidor; falhas de rede preservam a fila no aparelho. */
  async synchronize() {
    return this.queue.flush(async (batch) => {
      const run = await this.readRun();
      let response: PublicSyncResponse | undefined;
      const results: PublicSyncResponse['results'] = [];
      for (let start = 0; start < batch.length; start += 100) {
        response = publicSyncResponse.parse(await this.send(batch.slice(start, start + 100), run.capability));
        results.push(...response.results);
      }
      if (!response) throw new Error('invalidReceipt');
      response.results = results;
      const ids = new Set(response.results.map((result) => result.client_uuid));
      if (ids.size !== batch.length || response.results.length !== batch.length || batch.some((mutation) => !ids.has(mutation.client_uuid))) throw new Error('invalidReceipt');
      await this.transaction('rw', this.runs, async () => {
        const current = await this.readRun();
        // Another tab may have reset the session while this request was in flight.
        if (current.capability !== run.capability) throw new Error('sessionChanged');
        await this.runs.put({ ...current, acceptedIds: response.receipt.acceptedIds,
          syncedAt: response.receipt.syncedAt, receiptId: response.receipt.id,
          serverCompletedAt: response.receipt.completedAt, serverAnswers: response.receipt.answers });
      });
      return response;
    });
  }

  async retry() {
    await this.mutations.where('status').equals('synced').modify({ status: 'pending' });
    return this.synchronize();
  }

  async resetDemo() {
    await this.transaction('rw', this.runs, this.mutations, async () => {
      await this.mutations.clear();
      await this.runs.put(initialRun());
    });
  }
}

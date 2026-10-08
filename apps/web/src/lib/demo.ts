import type { Table } from 'dexie';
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
  answers: Record<string, Answer>;
  signature: string;
  completedAt: string | null;
  syncedAt: string | null;
  acceptedIds: string[];
}
const initialRun = (): DemoRun => ({
  id: 'turno-demo', answers: {}, signature: '', completedAt: null, syncedAt: null, acceptedIds: [],
});

/** Isolada do banco de produção. A fila é a mesma implementação usada pelo operador. */
export class DemoStore extends SyncQueueDB {
  runs!: Table<DemoRun, string>;
  readonly queue: SyncQueue;

  constructor(name = 'opsck-public-demo-v1') {
    super(name);
    this.version(2).stores({ mutations: '++seq, client_uuid, status', runs: 'id' });
    this.queue = new SyncQueue(this);
  }

  async readRun() { return (await this.runs.get('turno-demo')) ?? initialRun(); }

  async answer(itemId: string, answer: Answer) {
    if (!DEMO_ITEMS.some((item) => item.id === itemId)) throw new Error('invalidItem');
    await this.transaction('rw', this.runs, this.mutations, async () => {
      const run = await this.readRun();
      if (run.completedAt) throw new Error('completed');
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
      const completedAt = new Date().toISOString();
      await this.queue.enqueue({ client_uuid: crypto.randomUUID(), kind: 'execution.complete',
        payload: { execution_id: EXECUTION_ID, signature_key: 'demo/local-signature' },
        device_time: completedAt });
      await this.runs.put({ ...run, signature: signature.trim().slice(0, 60), completedAt });
    });
  }

  /** O servidor demonstrativo é local; client_uuid preserva a semântica de replay. */
  async synchronize() {
    return this.queue.flush(async (batch) => {
      const run = await this.readRun();
      const accepted = new Set(run.acceptedIds);
      const results = batch.map((mutation) => {
        const status = accepted.has(mutation.client_uuid) ? 'replayed' as const : 'applied' as const;
        accepted.add(mutation.client_uuid);
        return { client_uuid: mutation.client_uuid, status };
      });
      await this.runs.put({ ...run, acceptedIds: [...accepted], syncedAt: new Date().toISOString() });
      return { results };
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

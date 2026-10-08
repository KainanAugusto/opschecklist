import 'fake-indexeddb/auto';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_ITEMS, DemoStore } from './demo';
import { publicSyncResponse, type SyncMutation } from '@opsck/shared';
import type * as LedgerModule from '../../../../deploy/public-api/ledger.mjs';
// Native import keeps Node 24's SQLite outside Vite 5's older built-in resolver.
const { DemoLedger, validateBatch } = createRequire(import.meta.url)('../../../../deploy/public-api/ledger.mjs') as typeof LedgerModule;

describe('Demonstração pública isolada', () => {
  const stores: DemoStore[] = [];
  const ledgers: InstanceType<typeof DemoLedger>[] = [];
  const ledgerForTest = () => {
    const ledger = new DemoLedger(':memory:');
    ledgers.push(ledger);
    return ledger;
  };
  const open = (name = `demo-test-${crypto.randomUUID()}`) => {
    const ledger = ledgerForTest();
    const db = new DemoStore(name, async (batch, capability) => publicSyncResponse.parse(ledger.sync(capability, validateBatch({ mutations: batch }))));
    stores.push(db); return db;
  };
  afterEach(async () => {
    const databases = stores.splice(0);
    for (const db of databases) db.close();
    for (const db of databases) await db.delete();
    for (const ledger of ledgers.splice(0)) ledger.close();
  });

  it('preserva respostas e a fila ao reabrir o banco do navegador', async () => {
    const name = `demo-test-${crypto.randomUUID()}`;
    const db = open(name);
    await db.answer(DEMO_ITEMS[0].id, 'fail');
    db.close();
    const reopened = open(name);
    expect((await reopened.readRun()).answers[DEMO_ITEMS[0].id]).toBe('fail');
    expect(await reopened.queue.pending()).toHaveLength(1);
  });

  it('exige respostas e assinatura antes de concluir', async () => {
    const db = open();
    await expect(db.complete('Operador demo')).rejects.toThrow('incomplete');
    for (const item of DEMO_ITEMS) await db.answer(item.id, 'pass');
    await expect(db.complete(' ')).rejects.toThrow('incomplete');
    expect((await db.readRun()).completedAt).toBeNull();
  });

  it('preserva fila se o servidor não responder', async () => {
    const db = new DemoStore(`demo-test-${crypto.randomUUID()}`, async () => { throw new Error('network'); });
    stores.push(db);
    await db.answer(DEMO_ITEMS[0].id, 'pass');
    await expect(db.synchronize()).rejects.toThrow('network');
    expect(await db.queue.pending()).toHaveLength(1);
    expect((await db.readRun()).acceptedIds).toHaveLength(0);
  });

  it('conclui uma vez, preserva falhas e reconhece reenvios sem duplicar IDs', async () => {
    const db = open();
    for (const [index, item] of DEMO_ITEMS.entries()) await db.answer(item.id, index ? 'pass' : 'fail');
    await db.complete('Operador demo');
    await db.complete('Operador demo');
    expect(await db.queue.pending()).toHaveLength(4);
    await db.synchronize();
    const first = await db.readRun();
    expect(first.acceptedIds).toHaveLength(4);
    expect(first.answers[DEMO_ITEMS[0].id]).toBe('fail');
    expect(first.serverAnswers[DEMO_ITEMS[0].id]).toBe('fail');
    expect(first.serverCompletedAt).not.toBeNull();
    await db.retry();
    expect((await db.readRun()).acceptedIds).toEqual(first.acceptedIds);
    expect(await db.queue.pending()).toHaveLength(0);
    await expect(db.answer(DEMO_ITEMS[0].id, 'pass')).rejects.toThrow('completed');
  });

  it('não enfileira a mesma resposta e reserva o último slot para concluir', async () => {
    const db = open();
    for (const item of DEMO_ITEMS) await db.answer(item.id, 'pass');
    await db.answer(DEMO_ITEMS[0].id, 'pass');
    expect(await db.queue.pending()).toHaveLength(3);
    for (let index = 0; index < 196; index++) await db.answer(DEMO_ITEMS[0].id, index % 2 ? 'pass' : 'fail');
    expect(await db.queue.pending()).toHaveLength(199);
    await expect(db.answer(DEMO_ITEMS[0].id, 'fail')).rejects.toThrow('runLimit');
    await db.complete('Operador');
    expect(await db.queue.pending()).toHaveLength(200);
    expect(await db.synchronize()).toEqual({ accepted: 200, rejected: 0 });
    expect((await db.readRun()).serverCompletedAt).not.toBeNull();
  });

  it('envia lotes de até 100 e conserva a confirmação final do servidor', async () => {
    const ledger = ledgerForTest();
    const sizes: number[] = [];
    const db = new DemoStore(`demo-test-${crypto.randomUUID()}`, async (batch, capability) => {
      sizes.push(batch.length);
      return publicSyncResponse.parse(ledger.sync(capability, validateBatch({ mutations: batch })));
    });
    stores.push(db);
    for (const item of DEMO_ITEMS) await db.answer(item.id, 'pass');
    for (let index = 0; index < 104; index++) await db.answer(DEMO_ITEMS[0].id, index % 2 ? 'pass' : 'fail');
    await db.complete('Operador');
    expect(await db.synchronize()).toEqual({ accepted: 108, rejected: 0 });
    expect(sizes).toEqual([100, 8]);
    expect((await db.readRun()).acceptedIds).toHaveLength(108);
    expect((await db.readRun()).serverCompletedAt).not.toBeNull();
  });

  it('não trata uma conclusão local rejeitada como confirmação do servidor', async () => {
    const ledger = ledgerForTest();
    const db = new DemoStore(`demo-test-${crypto.randomUUID()}`, async (batch, capability) => publicSyncResponse.parse(ledger.sync(capability, validateBatch({ mutations: batch }))));
    stores.push(db);
    for (const item of DEMO_ITEMS) await db.answer(item.id, 'pass');
    await db.synchronize();
    // Retenção vencida: o cliente ainda tem respostas, mas o servidor já as removeu.
    ledger.db.exec('DELETE FROM runs');
    await db.complete('Operador');
    expect(await db.synchronize()).toEqual({ accepted: 0, rejected: 1 });
    const run = await db.readRun();
    expect(run.completedAt).not.toBeNull();
    expect(run.serverCompletedAt).toBeNull();
    expect(run.serverAnswers).toEqual({});
    expect(run.acceptedIds).toEqual([]);
  });

  it('descarta um recibo atrasado quando outra aba troca a sessão', async () => {
    const ledger = ledgerForTest();
    let release!: () => void;
    let announceRequest!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const started = new Promise<void>((resolve) => { announceRequest = resolve; });
    const name = `demo-test-${crypto.randomUUID()}`;
    const db = new DemoStore(name, async (batch: SyncMutation[], capability) => {
      announceRequest();
      await gate;
      return publicSyncResponse.parse(ledger.sync(capability, validateBatch({ mutations: batch })));
    });
    stores.push(db);
    await db.answer(DEMO_ITEMS[0].id, 'pass');
    const firstCapability = (await db.readRun()).capability;
    const synchronization = db.synchronize();
    await started;
    const otherTab = open(name);
    await otherTab.resetDemo();
    await otherTab.answer(DEMO_ITEMS[1].id, 'fail');
    release();
    await expect(synchronization).rejects.toThrow('sessionChanged');
    const current = await otherTab.readRun();
    expect(current.capability).not.toBe(firstCapability);
    expect(current.receiptId).toBeNull();
    expect(current.serverCompletedAt).toBeNull();
    expect(current.acceptedIds).toEqual([]);
    expect((await otherTab.queue.pending()).map((mutation) => mutation.payload.item_id)).toEqual([DEMO_ITEMS[1].id]);
  });
});

import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_ITEMS, DemoStore } from './demo';

describe('Demonstração pública isolada', () => {
  const stores: DemoStore[] = [];
  const open = (name = `demo-test-${crypto.randomUUID()}`) => {
    const db = new DemoStore(name); stores.push(db); return db;
  };
  afterEach(async () => { for (const db of stores.splice(0)) await db.delete(); });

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
    await db.retry();
    expect((await db.readRun()).acceptedIds).toEqual(first.acceptedIds);
    expect(await db.queue.pending()).toHaveLength(0);
    await expect(db.answer(DEMO_ITEMS[0].id, 'pass')).rejects.toThrow('completed');
  });
});

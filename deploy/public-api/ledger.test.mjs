import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DemoLedger, ITEM_IDS, validateBatch } from './ledger.mjs';

const ledgers = [];
const open = () => { const ledger = new DemoLedger(':memory:'); ledgers.push(ledger); return ledger; };
const session = 'a'.repeat(64);
const mutation = (item, result = 'pass') => ({ client_uuid: randomUUID(), kind: 'execution.answer',
  device_time: new Date().toISOString(), payload: { execution_id: 'a0da00a1-0000-4000-8000-000000000010', item_id: item, result, value: result === 'pass' } });
const complete = () => ({ client_uuid: randomUUID(), kind: 'execution.complete', device_time: new Date().toISOString(),
  payload: { execution_id: 'a0da00a1-0000-4000-8000-000000000010', signature_key: 'demo/local-signature' } });
afterEach(() => ledgers.splice(0).forEach((ledger) => ledger.close()));

test('real ledger preserves failures, completion and replay without duplicate effects', () => {
  const ledger = open();
  const batch = validateBatch({ mutations: [...ITEM_IDS.map((item, i) => mutation(item, i ? 'pass' : 'fail')), complete()] });
  const first = ledger.sync(session, batch);
  assert.equal(first.receipt.acceptedIds.length, 4);
  assert.equal(first.receipt.answers[ITEM_IDS[0]], 'fail');
  assert.ok(first.receipt.completedAt);
  assert.ok(ledger.sync(session, batch).results.every((row) => row.status === 'replayed'));
  assert.equal(ledger.sync(session, batch).receipt.acceptedIds.length, 4);
  assert.equal(ledger.sync(session, [mutation(ITEM_IDS[0])]).results[0].code, 'completed');
});
test('sessions are isolated and incomplete completion is rejected by server', () => {
  const ledger = open();
  ledger.sync(session, [mutation(ITEM_IDS[0])]);
  const result = ledger.sync('b'.repeat(64), [complete()]);
  assert.equal(result.results[0].code, 'incomplete');
  assert.deepEqual(result.receipt.answers, {});
  assert.equal(result.receipt.acceptedIds.length, 0);
});
test('same client UUID cannot change payload, malformed and oversized input are rejected', () => {
  const ledger = open();
  const first = mutation(ITEM_IDS[0]);
  ledger.sync(session, [first]);
  assert.equal(ledger.sync(session, [{ ...first, payload: { ...first.payload, result: 'fail', value: false } }]).results[0].code, 'id_conflict');
  assert.throws(() => validateBatch({ mutations: [mutation('untrusted')] }), /invalid_answer/);
  assert.throws(() => validateBatch({ mutations: Array.from({ length: 101 }, () => first) }), /invalid_batch/);
});


test('confirmed answers survive closing and reopening a file-backed database', () => {
  const directory = mkdtempSync(join(tmpdir(), 'ops-ledger-'));
  const dbFile = join(directory, 'run.sqlite');
  try {
    const first = new DemoLedger(dbFile);
    const mutation = { client_uuid: crypto.randomUUID(), kind: 'execution.answer',
      device_time: new Date().toISOString(), payload: { execution_id: 'a0da00a1-0000-4000-8000-000000000010',
        item_id: ITEM_IDS[0], result: 'fail', value: false } };
    const initial = first.sync('persisted-session', validateBatch({ mutations: [mutation] }));
    first.close();
    const restored = new DemoLedger(dbFile);
    const result = restored.sync('persisted-session', validateBatch({ mutations: [mutation] }));
    assert.equal(result.results[0].status, 'replayed');
    assert.deepEqual(result.receipt.acceptedIds, initial.receipt.acceptedIds);
    assert.equal(result.receipt.answers[ITEM_IDS[0]], 'fail');
    restored.close();
  } finally { rmSync(directory, { recursive: true }); }
});

import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export const ITEM_IDS = [
  'a0da00a1-0000-4000-8000-000000000001',
  'a0da00a1-0000-4000-8000-000000000002',
  'a0da00a1-0000-4000-8000-000000000003',
];
const EXECUTION_ID = 'a0da00a1-0000-4000-8000-000000000010';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const hash = (value) => createHash('sha256').update(value).digest('hex');

export function validateBatch(body) {
  if (!body || !Array.isArray(body.mutations) || body.mutations.length < 1 || body.mutations.length > 100) {
    throw new Error('invalid_batch');
  }
  return body.mutations.map((mutation) => {
    if (!mutation || !uuid.test(mutation.client_uuid) || typeof mutation.device_time !== 'string' ||
        !Number.isFinite(Date.parse(mutation.device_time)) || mutation.device_time.length > 40 ||
        mutation.payload?.execution_id !== EXECUTION_ID) throw new Error('invalid_mutation');
    const payload = mutation.payload;
    if (mutation.kind === 'execution.answer') {
      if (!ITEM_IDS.includes(payload.item_id) || !['pass', 'fail'].includes(payload.result) ||
          payload.value !== (payload.result === 'pass')) throw new Error('invalid_answer');
      return { client_uuid: mutation.client_uuid, kind: mutation.kind, device_time: mutation.device_time,
        payload: { execution_id: EXECUTION_ID, item_id: payload.item_id, value: payload.value, result: payload.result } };
    }
    if (mutation.kind !== 'execution.complete' || payload.signature_key !== 'demo/local-signature') {
      throw new Error('invalid_completion');
    }
    return { client_uuid: mutation.client_uuid, kind: mutation.kind, device_time: mutation.device_time,
      payload: { execution_id: EXECUTION_ID, signature_key: 'demo/local-signature' } };
  });
}

/** Capability isolates each visitor; the server never stores the local signature. */
export class DemoLedger {
  constructor(path) {
    this.db = new DatabaseSync(path, { timeout: 1000 });
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY, answers TEXT NOT NULL DEFAULT '{}', completed_at TEXT,
        updated_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS mutations (
        run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
        id TEXT NOT NULL, payload_hash TEXT NOT NULL, status TEXT NOT NULL, code TEXT,
        PRIMARY KEY (run_id, id)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS runs_updated_at ON runs(updated_at);`);
    this.cleanup();
  }

  cleanup() {
    this.db.prepare('DELETE FROM runs WHERE updated_at < ?').run(new Date(Date.now() - 7 * 86400000).toISOString());
  }

  sync(capability, mutations) {
    const runId = hash(capability);
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      let run = this.db.prepare('SELECT answers, completed_at FROM runs WHERE id = ?').get(runId);
      if (!run) {
        if (this.db.prepare('SELECT COUNT(*) AS count FROM runs').get().count >= 10000) throw new Error('capacity');
        this.db.prepare('INSERT INTO runs (id, updated_at) VALUES (?, ?)').run(runId, now);
        run = { answers: '{}', completed_at: null };
      }
      const answers = JSON.parse(run.answers);
      let completedAt = run.completed_at;
      const lookup = this.db.prepare('SELECT payload_hash, status, code FROM mutations WHERE run_id = ? AND id = ?');
      const insert = this.db.prepare('INSERT INTO mutations (run_id, id, payload_hash, status, code) VALUES (?, ?, ?, ?, ?)');
      let count = this.db.prepare('SELECT COUNT(*) AS count FROM mutations WHERE run_id = ?').get(runId).count;
      const results = mutations.map((mutation) => {
        const digest = hash(JSON.stringify(mutation));
        const previous = lookup.get(runId, mutation.client_uuid);
        if (previous) {
          if (previous.payload_hash !== digest) return { client_uuid: mutation.client_uuid, status: 'rejected', code: 'id_conflict' };
          return previous.status === 'applied'
            ? { client_uuid: mutation.client_uuid, status: 'replayed' }
            : { client_uuid: mutation.client_uuid, status: 'rejected', code: previous.code };
        }
        if (count >= 200) return { client_uuid: mutation.client_uuid, status: 'rejected', code: 'run_limit' };
        let code = null;
        if (mutation.kind === 'execution.answer') {
          if (completedAt) code = 'completed';
          else answers[mutation.payload.item_id] = mutation.payload.result;
        } else if (!ITEM_IDS.every((id) => answers[id])) code = 'incomplete';
        else completedAt ??= now;
        const status = code ? 'rejected' : 'applied';
        insert.run(runId, mutation.client_uuid, digest, status, code);
        count++;
        return { client_uuid: mutation.client_uuid, status, ...(code ? { code } : {}) };
      });
      this.db.prepare('UPDATE runs SET answers = ?, completed_at = ?, updated_at = ? WHERE id = ?')
        .run(JSON.stringify(answers), completedAt, now, runId);
      const acceptedIds = this.db.prepare("SELECT id FROM mutations WHERE run_id = ? AND status = 'applied' ORDER BY rowid").all(runId).map((row) => row.id);
      this.db.exec('COMMIT');
      return { results, receipt: { id: runId.slice(0, 16), answers, completedAt, syncedAt: now, acceptedIds } };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  close() { this.db.close(); }
}

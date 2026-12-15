// PostgreSQL-backed repository path.
// - Normalized schema lives in prisma/schema.prisma (+ prisma/migrations SQL).
// - Runtime store: whole-domain snapshot in `app_state` JSONB (same DB shape as
//   JsonStore) with write-through queue, so the zero-dependency core runs
//   unchanged on Postgres today; per-entity Prisma repositories can replace
//   reads table-by-table without API changes.
// - Falls back to JsonStore when DATABASE_URL is unset/unreachable (reported, not hidden).
import pg from 'pg';
import { emptyDB, JsonStore, type DB, type Store } from './core.ts';

export interface PgClientLike { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>; end?(): Promise<void> }

export class PostgresStore implements Store {
  private cache: DB; private client: PgClientLike; private queue: Promise<unknown> = Promise.resolve();
  lastError: string | null = null;
  private constructor(client: PgClientLike, initial: DB) { this.client = client; this.cache = initial; }
  static async connect(url: string, client?: PgClientLike): Promise<PostgresStore> {
    const c: PgClientLike = client ?? new pg.Pool({ connectionString: url });
    await c.query(`CREATE TABLE IF NOT EXISTS app_state (id int PRIMARY KEY, data jsonb NOT NULL, "updatedAt" timestamptz NOT NULL DEFAULT now())`);
    const r = await c.query(`SELECT data FROM app_state WHERE id = 1`);
    const initial: DB = r.rows[0]?.data ? { ...emptyDB(), ...r.rows[0].data } : emptyDB();
    const store = new PostgresStore(c, initial);
    if (!r.rows[0]) store.save(initial);
    await store.flush();
    return store;
  }
  load(): DB { return this.cache; }
  save(db: DB) {
    this.cache = db;
    const snapshot = JSON.stringify(db);
    this.queue = this.queue.then(() =>
      this.client.query(
        `INSERT INTO app_state (id, data, "updatedAt") VALUES (1, $1::jsonb, now())
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, "updatedAt" = now()`, [snapshot]),
    ).catch(e => { this.lastError = String(e?.message ?? e); console.error('[postgres] save failed:', this.lastError); });
  }
  async flush() { await this.queue; if (this.lastError) throw new Error(this.lastError); }
  async close() { await this.flush().catch(() => {}); await this.client.end?.(); }
}

export async function openStore(): Promise<{ store: Store; kind: 'postgres' | 'json'; note: string }> {
  const url = (process.env.DATABASE_URL ?? '').trim();
  if (url) {
    try {
      const store = await PostgresStore.connect(url);
      return { store, kind: 'postgres', note: 'PostgreSQL app_state snapshot store (normalized Prisma schema in prisma/)' };
    } catch (e: any) {
      console.error('[postgres] unavailable, falling back to JSON:', e?.message ?? e);
      return { store: new JsonStore(process.env.DATA_FILE ?? 'data/imivela.json'), kind: 'json', note: `DATABASE_URL set but unreachable (${e?.message ?? e}); JSON fallback` };
    }
  }
  return { store: new JsonStore(process.env.DATA_FILE ?? 'data/imivela.json'), kind: 'json', note: 'No DATABASE_URL; JSON file store. docker compose up db + DATABASE_URL=postgres://imivela:imivela@localhost:5432/imivela for Postgres.' };
}

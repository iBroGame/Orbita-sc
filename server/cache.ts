import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface CacheEntry {
  body: string;
  fetchedAt: number;
}

export class DiskCache {
  private db: DatabaseSync;

  constructor(file: string) {
    mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS cache (
        key TEXT PRIMARY KEY,
        body TEXT NOT NULL,
        fetched_at INTEGER NOT NULL
      )
    `);
  }

  get(key: string): CacheEntry | null {
    const row = this.db.prepare("SELECT body, fetched_at FROM cache WHERE key = ?").get(key) as
      | { body: string; fetched_at: number }
      | undefined;
    if (!row) return null;
    return { body: row.body, fetchedAt: row.fetched_at };
  }

  set(key: string, body: string, fetchedAt = Date.now()): void {
    this.db
      .prepare(
        `INSERT INTO cache (key, body, fetched_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET body = excluded.body, fetched_at = excluded.fetched_at`,
      )
      .run(key, body, fetchedAt);
  }
}

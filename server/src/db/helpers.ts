import { getDb, saveDatabase } from './index.js';

export interface QueryResult<T = any> {
  rows: T[];
  changes?: number;
  lastInsertRowid?: number;
}

export function query<T = any>(sql: string, params: any[] = []): T[] {
  const db = getDb();
  const stmt = db.prepare(sql);
  if (params.length > 0) {
    stmt.bind(params.map(p => (p === undefined ? null : p)));
  }
  const rows: T[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as unknown as T);
  }
  stmt.free();
  return rows;
}

export function queryOne<T = any>(sql: string, params: any[] = []): T | null {
  const rows = query<T>(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

export function execute(sql: string, params: any[] = []): { changes: number } {
  const db = getDb();
  if (params.length > 0) {
    const stmt = db.prepare(sql);
    stmt.bind(params.map(p => (p === undefined ? null : p)));
    stmt.step();
    stmt.free();
  } else {
    db.run(sql);
  }
  saveDatabase();
  return { changes: db.getRowsModified() };
}


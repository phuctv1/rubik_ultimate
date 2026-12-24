import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import fs from 'fs';
import path from 'path';
import * as schema from './schema.js';

const dbPath =
  process.env.RUBIK_DB_PATH ||
  path.resolve(process.cwd(), 'data', 'rubik_ultimate.db');

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const sqlite = new Database(dbPath);
sqlite.pragma('journal_mode = WAL');

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    puzzle TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS solve_records (
    id TEXT PRIMARY KEY,
    puzzle TEXT NOT NULL,
    session_id TEXT NOT NULL,
    scramble TEXT NOT NULL,
    raw_time_ms INTEGER NOT NULL,
    penalty TEXT NOT NULL,
    effective_time_ms INTEGER,
    notes TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS scrambles (
    id TEXT PRIMARY KEY,
    puzzle TEXT NOT NULL,
    scramble TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS preferences (
    id TEXT PRIMARY KEY,
    data_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS favorites (
    alg_id TEXT PRIMARY KEY,
    puzzle TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS algorithm_meta (
    alg_id TEXT PRIMARY KEY,
    is_learned INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS training_progress (
    id TEXT PRIMARY KEY,
    puzzle TEXT NOT NULL,
    mode TEXT NOT NULL,
    case_id TEXT NOT NULL,
    attempts INTEGER NOT NULL,
    successes INTEGER NOT NULL,
    mistake_count INTEGER NOT NULL DEFAULT 0,
    best_time_ms INTEGER,
    avg_time_ms INTEGER,
    ease_factor REAL NOT NULL DEFAULT 2.5,
    interval_days REAL NOT NULL DEFAULT 0,
    next_review_at INTEGER NOT NULL DEFAULT 0,
    last_practiced_at INTEGER NOT NULL
  );
`);

// Safe additive migrations so existing V1.0 databases never lose data
function ensureColumn(table: string, column: string, definition: string): void {
  const cols = sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('solve_records', 'notes', 'TEXT');
ensureColumn('training_progress', 'mistake_count', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('training_progress', 'avg_time_ms', 'INTEGER');
ensureColumn('training_progress', 'ease_factor', 'REAL NOT NULL DEFAULT 2.5');
ensureColumn('training_progress', 'interval_days', 'REAL NOT NULL DEFAULT 0');
ensureColumn('training_progress', 'next_review_at', 'INTEGER NOT NULL DEFAULT 0');

export const db = drizzle(sqlite, { schema });

// Seed default sessions for 2x2, 3x3, 4x4, 5x5, and megaminx if missing
const defaultSessions = [
  { id: 'default-2x2', name: '2x2 Main', puzzle: '2x2' },
  { id: 'default-3x3', name: '3x3 Main', puzzle: '3x3' },
  { id: 'default-4x4', name: '4x4 Main', puzzle: '4x4' },
  { id: 'default-5x5', name: '5x5 Main', puzzle: '5x5' },
  { id: 'default-megaminx', name: 'Megaminx Main', puzzle: 'megaminx' },
];

const insertSession = sqlite.prepare(
  'INSERT OR IGNORE INTO sessions (id, name, puzzle, created_at) VALUES (?, ?, ?, ?)'
);
const now = Date.now();
for (const s of defaultSessions) {
  insertSession.run(s.id, s.name, s.puzzle, now);
}

import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import fs from 'fs';
import path from 'path';
import * as schema from './schema.js';
const dbPath = process.env.RUBIK_DB_PATH ||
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
  CREATE TABLE IF NOT EXISTS training_progress (
    id TEXT PRIMARY KEY,
    puzzle TEXT NOT NULL,
    mode TEXT NOT NULL,
    case_id TEXT NOT NULL,
    attempts INTEGER NOT NULL,
    successes INTEGER NOT NULL,
    best_time_ms INTEGER,
    last_practiced_at INTEGER NOT NULL
  );
`);
export const db = drizzle(sqlite, { schema });
// Seed default sessions for 2x2, 3x3, 4x4 if missing
const defaultSessions = [
    { id: 'default-2x2', name: '2x2 Main', puzzle: '2x2' },
    { id: 'default-3x3', name: '3x3 Main', puzzle: '3x3' },
    { id: 'default-4x4', name: '4x4 Main', puzzle: '4x4' },
];
const insertSession = sqlite.prepare('INSERT OR IGNORE INTO sessions (id, name, puzzle, created_at) VALUES (?, ?, ?, ?)');
const now = Date.now();
for (const s of defaultSessions) {
    insertSession.run(s.id, s.name, s.puzzle, now);
}

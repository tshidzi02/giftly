// Uses Node's built-in SQLite (Node 22+). No native build step required.
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const raw = new DatabaseSync(join(__dirname, 'registry.db'));

raw.exec(`
  CREATE TABLE IF NOT EXISTS receivers (
    uid          TEXT PRIMARY KEY,
    email        TEXT UNIQUE NOT NULL,
    display_name TEXT,
    dob          TEXT,
    age_turning  INTEGER,
    occasion     TEXT,
    profile_image TEXT,
    welcome_message TEXT,
    created_at   TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS gifters (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    receiver_uid TEXT NOT NULL,
    name         TEXT NOT NULL,
    code         TEXT UNIQUE NOT NULL,
    avatar       TEXT,
    created_at   TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS gifts (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    receiver_uid TEXT NOT NULL,
    title        TEXT NOT NULL,
    link         TEXT,
    image        TEXT,
    price        REAL,
    rating       INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    claimed_by   INTEGER,
    created_at   TEXT DEFAULT (datetime('now'))
  );
`);


// Thin compatibility layer so routes can use db.prepare(sql).get/all/run(...).
const db = {
  prepare(sql) {
    const stmt = raw.prepare(sql);
    return {
      get: (...args) => stmt.get(...args),
      all: (...args) => stmt.all(...args),
      run: (...args) => {
        const r = stmt.run(...args);
        return { lastInsertRowid: r.lastInsertRowid, changes: r.changes };
      },
    };
  },
  exec: (sql) => raw.exec(sql),
};

export default db;

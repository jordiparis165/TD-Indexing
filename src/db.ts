import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const schemaSql = `
CREATE TABLE IF NOT EXISTS transfers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_hash TEXT NOT NULL,
  block_number INTEGER NOT NULL,
  block_timestamp INTEGER NOT NULL,
  log_index INTEGER NOT NULL,
  token_address TEXT NOT NULL,
  sender TEXT NOT NULL,
  receiver TEXT NOT NULL,
  value TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(transaction_hash, log_index)
);

CREATE INDEX IF NOT EXISTS idx_transfers_sender ON transfers(sender);
CREATE INDEX IF NOT EXISTS idx_transfers_receiver ON transfers(receiver);
CREATE INDEX IF NOT EXISTS idx_transfers_token_address ON transfers(token_address);
CREATE INDEX IF NOT EXISTS idx_transfers_block_number ON transfers(block_number);
CREATE INDEX IF NOT EXISTS idx_transfers_value ON transfers(value);
CREATE INDEX IF NOT EXISTS idx_transfers_transaction_hash ON transfers(transaction_hash);

CREATE TABLE IF NOT EXISTS indexer_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

export const initDatabase = (dbPath: string): Database.Database => {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.exec(schemaSql);
  return db;
};

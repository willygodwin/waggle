// Tiny JSON-file datastore. Zero native dependencies so it runs anywhere Node does.
// Swap this module for a real Postgres/Prisma layer later — the rest of the app only
// touches `db.<collection>` arrays and calls save().
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// DATA_DIR lets a host (e.g. a Railway Volume) point persistence at durable storage.
// Without it the local ./data folder is used.
const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

const EMPTY = {
  users: [],
  dogs: [],
  swipes: [],
  matches: [],
  messages: [],
  walks: [],
  blocks: [],
  reports: [],
  tokens: {}, // token -> userId
};

function load() {
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    return { ...structuredClone(EMPTY), ...JSON.parse(raw) };
  } catch {
    return structuredClone(EMPTY);
  }
}

export const db = load();

export function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

export function id() {
  return crypto.randomUUID();
}

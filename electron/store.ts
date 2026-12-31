import { app } from 'electron';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { HistoryRow, Settings } from '../shared/api';
import { cleanSettings } from '../shared/validate';

let db: DatabaseSync | null = null;

function open(): DatabaseSync {
  if (db) return db;
  db = new DatabaseSync(path.join(app.getPath('userData'), 'mdt.sqlite'));
  db.exec(`CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, at TEXT NOT NULL, kind TEXT NOT NULL, disk TEXT NOT NULL, data TEXT NOT NULL);
           CREATE INDEX IF NOT EXISTS history_disk ON history (disk, id);
           CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL);`);
  return db;
}

export function record(kind: string, diskId: string, data: unknown): void {
  open().prepare('INSERT INTO history (at, kind, disk, data) VALUES (?, ?, ?, ?)')
    .run(new Date().toISOString(), kind, diskId, JSON.stringify(data));
}

export function history(diskId?: string, limit = 300): HistoryRow[] {
  const sql = 'SELECT id, at, kind, disk, data FROM history' + (diskId ? ' WHERE disk = ?' : '') + ' ORDER BY id DESC LIMIT ?';
  const rows = open().prepare(sql).all(...(diskId ? [diskId, limit] : [limit])) as Record<string, unknown>[];
  return rows.map((r) => ({ id: Number(r.id), at: String(r.at), kind: String(r.kind), diskId: String(r.disk), data: JSON.parse(String(r.data)) }));
}

export function getSettings(): Settings {
  const row = open().prepare('SELECT data FROM settings WHERE id = 1').get() as { data: string } | undefined;
  return cleanSettings(row ? JSON.parse(row.data) : null);
}

export function saveSettings(value: unknown): Settings {
  const settings = cleanSettings(value);
  open().prepare('INSERT OR REPLACE INTO settings (id, data) VALUES (1, ?)').run(JSON.stringify(settings));
  return settings;
}

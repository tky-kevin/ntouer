import { DatabaseSync, backup } from 'node:sqlite';
import { openSync, closeSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// SQLite backup includes committed WAL data. Never copy a live .sqlite file alone.
// Restoration prepares a NEW file, never overwrites a running database.
export async function copyNodeDatabase(source: string, target: string, restore = false) {
  if (resolve(source) === resolve(target)) throw new Error('SAME_DATABASE_PATH');
  const db = new DatabaseSync(source, { readOnly: true });
  let created = false;
  try {
    if (db.prepare('PRAGMA user_version').get()!.user_version !== 1)
      throw new Error('UNSUPPORTED_NODE_SCHEMA');
    closeSync(openSync(target, 'wx', 0o600));
    created = true;
    await backup(db, target);
    if (restore) {
      const restored = new DatabaseSync(target);
      try {
        // A restored backup must never resurrect sessions revoked after the backup.
        restored.exec(
          'DELETE FROM sessions; PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;',
        );
      } finally {
        restored.close();
      }
    }
  } catch (error) {
    if (created) unlinkSync(target);
    throw error;
  } finally {
    db.close();
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, source, target, extra] = process.argv.slice(2);
  if (!['backup', 'prepare-restore'].includes(mode) || !source || !target || extra) {
    console.error(
      'Usage: node backend/runtime/node/backup.ts backup|prepare-restore SOURCE NEW_TARGET',
    );
    process.exitCode = 1;
  } else {
    copyNodeDatabase(source, target, mode === 'prepare-restore')
      .then(() => {
        console.log(JSON.stringify({ event: 'node_database_copy_completed', mode }));
      })
      .catch(() => {
        console.error(JSON.stringify({ event: 'node_database_copy_failed' }));
        process.exitCode = 1;
      });
  }
}

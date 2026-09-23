import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openNodeStorage } from './sqlite.ts';
import { copyNodeDatabase } from './backup.ts';

test('live backup captures committed WAL and prepared restore cannot resurrect revoked sessions', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ntouer-backup-'));
  const file = join(dir, 'live.sqlite'),
    copy = join(dir, 'backup.sqlite'),
    restored = join(dir, 'restore.sqlite');
  const live = openNodeStorage(file);
  try {
    await live.sessions.insert('hash', 'encrypted', 99999999);
    await live.MONITOR.put('protocol:v1', '{"failures":2}');
    await copyNodeDatabase(file, copy);
    await assert.rejects(copyNodeDatabase(file, copy));
    await assert.rejects(copyNodeDatabase(file, file), /SAME_DATABASE_PATH/);
    const saved = openNodeStorage(copy);
    try {
      assert.ok(await saved.sessions.get('hash', 1));
    } finally {
      saved.close();
    }
    await live.sessions.delete('hash');
    await copyNodeDatabase(copy, restored, true);
    const recovered = openNodeStorage(restored);
    try {
      assert.equal(await recovered.sessions.get('hash', 1), null);
      assert.equal((await recovered.MONITOR.get('protocol:v1', 'json'))?.failures, 2);
    } finally {
      recovered.close();
    }
  } finally {
    live.close();
    rmSync(dir, { recursive: true });
  }
});

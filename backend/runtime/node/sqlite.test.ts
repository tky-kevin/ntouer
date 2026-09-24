import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openNodeStorage } from './sqlite.ts';
import { verifySessionCommit } from '../session-contract.ts';
import { createSession, getSession } from '../../auth/session.ts';
import { CookieJar } from 'tough-cookie';

test('SQLite session contract, replacement rollback and independent connections', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ntouer-sqlite-'));
  const file = join(dir, 'state.sqlite');
  const a = openNodeStorage(file),
    b = openNodeStorage(file);
  try {
    await verifySessionCommit(a.sessions);
    await a.sessions.replaceAccount('a', 'old', 'ciphertext', 1000);
    await a.sessions.replaceAccount('b', 'other', 'ciphertext', 1000);
    await assert.rejects(b.sessions.replaceAccount('a', 'other', 'ciphertext', 1000));
    assert.ok(await a.sessions.get('old', 1));
    await b.sessions.replaceAccount('a', 'new', 'ciphertext', 1000);
    assert.equal(await a.sessions.get('old', 1), null);
    assert.ok(await a.sessions.get('other', 1));
    assert.deepEqual(
      await Promise.all([a.sessions.acquire('new', 1, 121), b.sessions.acquire('new', 1, 121)]),
      [true, false],
    );
    await b.sessions.delete('new');
    assert.equal(await a.sessions.update('new', 'late', 2, 121), false);
  } finally {
    a.close();
    b.close();
    rmSync(dir, { recursive: true });
  }
});

test('SQLite restart retains encrypted sessions, revocations, monitor and limiter windows', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ntouer-restart-'));
  const file = join(dir, 'state.sqlite');
  let now = 1000;
  let storage = openNodeStorage(file, () => now);
  try {
    const secret = Buffer.alloc(32, 7).toString('base64');
    const session = await createSession(storage.sessions, secret, {
      username: 'SYNTHETIC',
      cookies: await new CookieJar().serialize(),
    });
    await storage.MONITOR.put('protocol:v1', JSON.stringify({ failures: 2, incident: true }));
    for (let i = 0; i < 5; i++)
      assert.equal((await storage.LOGIN_LIMITER.limit({ key: 'ip:local' })).success, true);
    storage.close();
    storage = openNodeStorage(file, () => now);
    assert.equal(
      (await getSession(storage.sessions, secret, session.token))?.username,
      'SYNTHETIC',
    );
    assert.equal((await storage.MONITOR.get('protocol:v1', 'json'))?.incident, true);
    assert.equal((await storage.LOGIN_LIMITER.limit({ key: 'ip:local' })).success, false);
    now += 60000;
    assert.equal((await storage.LOGIN_LIMITER.limit({ key: 'ip:local' })).success, true);
    const db = new DatabaseSync(file);
    const row = db.prepare('SELECT * FROM sessions').get()!;
    assert.ok(!JSON.stringify(row).includes('SYNTHETIC'));
    assert.ok(!JSON.stringify(row).includes(session.token));
    db.close();
    await storage.sessions.delete(row.token_hash as string);
    storage.close();
    storage = openNodeStorage(file, () => now);
    assert.equal(await getSession(storage.sessions, secret, session.token), null);
  } finally {
    storage.close();
    rmSync(dir, { recursive: true });
  }
});

test('future SQLite schema is rejected without modifying its data', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ntouer-version-'));
  const file = join(dir, 'state.sqlite');
  const db = new DatabaseSync(file);
  try {
    db.exec(
      "PRAGMA user_version = 2; CREATE TABLE future (value TEXT); INSERT INTO future VALUES ('keep')",
    );
    assert.throws(() => openNodeStorage(file), /UNSUPPORTED_NODE_SCHEMA/);
    assert.equal(db.prepare('SELECT value FROM future').get()!.value, 'keep');
  } finally {
    db.close();
    rmSync(dir, { recursive: true });
  }
});

test('shared proxy budget is configurable without relaxing account limits or resetting windows', async () => {
  let now = 1000;
  const storage = openNodeStorage(':memory:', () => now, 12);
  try {
    for (let i = 0; i < 12; i++)
      assert.equal((await storage.LOGIN_LIMITER.limit({ key: 'ip:proxy' })).success, true);
    assert.equal((await storage.LOGIN_LIMITER.limit({ key: 'ip:proxy' })).success, false);
    for (let i = 0; i < 5; i++)
      assert.equal((await storage.LOGIN_LIMITER.limit({ key: 'account:a' })).success, true);
    assert.equal((await storage.LOGIN_LIMITER.limit({ key: 'account:a' })).success, false);
    assert.equal((await storage.LOGIN_LIMITER.limit({ key: 'account:b' })).success, true);
    now += 60000;
    assert.equal((await storage.LOGIN_LIMITER.limit({ key: 'ip:proxy' })).success, true);
    assert.equal((await storage.LOGIN_LIMITER.limit({ key: 'account:a' })).success, true);
  } finally {
    storage.close();
  }
});

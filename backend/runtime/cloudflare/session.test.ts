import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1Sessions } from './index.ts';
import { verifySessionCommit } from '../session-contract.ts';

test('D1 migration preserves legacy records but expires unindexed credentials; account replacement is atomic', async () => {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync('migrations/0001_sessions.sql', 'utf8'));
  sql.exec("INSERT INTO sessions VALUES ('legacy','encrypted',9999999999,0)");
  sql.exec(readFileSync('migrations/0002_session_accounts.sql', 'utf8'));
  assert.equal(
    (
      sql.prepare("SELECT expires_at FROM sessions WHERE token_hash='legacy'").get() as {
        expires_at: number;
      }
    ).expires_at,
    0,
  );
  const db = {
    prepare(query: string) {
      let values: unknown[] = [];
      return {
        bind(...args: unknown[]) {
          values = args;
          return this;
        },
        async run() {
          return sql.prepare(query).run(...(values as never[]));
        },
        async first() {
          return sql.prepare(query).get(...(values as never[])) || null;
        },
      };
    },
    async batch(statements: { run: () => Promise<unknown> }[]) {
      sql.exec('BEGIN');
      try {
        for (const s of statements) await s.run();
        sql.exec('COMMIT');
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  };
  const store = d1Sessions(db as unknown as D1Database);
  await store.replaceAccount('account-a', 'old', 'encrypted', 9999999999);
  await store.replaceAccount('account-b', 'other', 'encrypted', 9999999999);
  await assert.rejects(store.replaceAccount('account-a', 'other', 'encrypted', 9999999999));
  assert.ok(await store.get('old', 1)); // Failed insert must roll back revocation.
  await store.replaceAccount('account-a', 'new', 'encrypted', 9999999999);
  assert.equal(await store.get('old', 1), null);
  assert.ok(await store.get('other', 1));
  assert.ok(await store.get('new', 1));
  await store.update('old', 'late write', 1, 121);
  assert.equal(await store.get('old', 1), null);
  await verifySessionCommit(store);
  sql.close();
});

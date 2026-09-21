import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyWorkspace } from '../platform/workspace-model.ts';
import { BackupImportRecoveryError, importBackup } from './import-backup.ts';
import { errorMessage } from './error-message.ts';
import { PREFERENCES_KEY } from './preferences.ts';

const backup = { workspace: emptyWorkspace('synthetic'), preferences: '{"theme":"coral"}' };
function fixture(initial: string | null = '{"theme":"harbor","unknown":"preserve"}') {
  let value = initial;
  const calls: string[] = [];
  const preferences = {
    get(key: string) {
      assert.equal(key, PREFERENCES_KEY);
      calls.push('read');
      return value;
    },
    set(key: string, next: string) {
      assert.equal(key, PREFERENCES_KEY);
      calls.push('write');
      value = next;
    },
    remove(key: string) {
      assert.equal(key, PREFERENCES_KEY);
      calls.push('remove');
      value = null;
    },
  };
  return { preferences, calls, value: () => value };
}

test('read rejection leaves preferences and workspace untouched', async () => {
  const store = fixture();
  const failure = new Error('read denied');
  store.preferences.get = () => {
    throw failure;
  };
  await assert.rejects(
    importBackup(backup, {
      preferences: store.preferences,
      saveWorkspace: async () => {
        assert.fail('Must not save workspace');
      },
    }),
    (error) => error === failure,
  );
  assert.deepEqual(store.calls, []);
  assert.equal(store.value(), '{"theme":"harbor","unknown":"preserve"}');
});

test('failed preference write stops before workspace commit and does not attempt rollback', async () => {
  const store = fixture();
  const failure = new DOMException('full', 'QuotaExceededError');
  store.preferences.set = () => {
    throw failure;
  };
  await assert.rejects(
    importBackup(backup, {
      preferences: store.preferences,
      saveWorkspace: async () => {
        assert.fail('Must not save workspace');
      },
    }),
    (error) => error === failure,
  );
  assert.deepEqual(store.calls, ['read']);
  assert.equal(store.value(), '{"theme":"harbor","unknown":"preserve"}');
});

for (const initial of [null, '', '{"theme":"harbor","unknown":"preserve"}']) {
  test(`workspace rejection restores exact previous preference: ${initial}`, async () => {
    const store = fixture(initial);
    const failure = new Error('workspace rejected');
    await assert.rejects(
      importBackup(backup, {
        preferences: store.preferences,
        saveWorkspace: async () => {
          throw failure;
        },
      }),
      (error) => error === failure,
    );
    assert.equal(store.value(), initial);
    assert.deepEqual(store.calls, ['read', 'write', 'read', initial === null ? 'remove' : 'write']);
  });
}

for (const recovery of ['read', 'write', 'remove']) {
  test(`recovery ${recovery} failure has explicit safe guidance instead of claiming rollback`, async () => {
    const store = fixture(recovery === 'remove' ? null : undefined);
    const failure = new Error('private import details');
    const recoveryFailure = new Error('private recovery details');
    await assert.rejects(
      importBackup(backup, {
        preferences: store.preferences,
        saveWorkspace: async () => {
          if (recovery === 'read')
            store.preferences.get = () => {
              throw recoveryFailure;
            };
          else if (recovery === 'write')
            store.preferences.set = () => {
              throw recoveryFailure;
            };
          else
            store.preferences.remove = () => {
              throw recoveryFailure;
            };
          throw failure;
        },
      }),
      (error) => {
        assert.ok(error instanceof BackupImportRecoveryError);
        assert.ok(error.cause instanceof AggregateError);
        assert.deepEqual(error.cause.errors, [failure, recoveryFailure]);
        const rendered = errorMessage(error);
        assert.equal(rendered.code, 'BACKUP_IMPORT_RECOVERY_FAILED');
        assert.match(rendered.message, /設定未能復原/);
        assert.doesNotMatch(JSON.stringify(rendered), /private/);
        return true;
      },
    );
    assert.equal(store.value(), backup.preferences);
  });
}

test('recovery preserves a newer preference written while workspace commit was pending', async () => {
  const store = fixture();
  let rejectCommit!: (error: unknown) => void;
  const commit = new Promise<void>((_resolve, reject) => {
    rejectCommit = reject;
  });
  const failure = new Error('conflict');
  const importing = importBackup(backup, {
    preferences: store.preferences,
    saveWorkspace: () => commit,
  });
  store.preferences.set(PREFERENCES_KEY, 'newer tab preference');
  rejectCommit(failure);
  await assert.rejects(importing, (error) => error === failure);
  assert.equal(store.value(), 'newer tab preference');
  assert.deepEqual(store.calls, ['read', 'write', 'write', 'read']);
});

test('a failed import can retry the same preview, commits once, and waits for persistence', async () => {
  const store = fixture();
  await assert.rejects(
    importBackup(backup, {
      preferences: store.preferences,
      saveWorkspace: async () => {
        throw new Error('offline storage');
      },
    }),
  );
  let complete!: () => void;
  let committed = false;
  let resolved = false;
  const importing = importBackup(backup, {
    preferences: store.preferences,
    saveWorkspace: async (workspace) => {
      assert.equal(workspace, backup.workspace);
      await new Promise<void>((resolve) => {
        complete = resolve;
      });
      committed = true;
    },
  }).then(() => {
    resolved = true;
  });
  await Promise.resolve();
  assert.equal(resolved, false);
  assert.equal(committed, false);
  complete();
  await importing;
  assert.equal(committed, true);
  assert.equal(store.value(), backup.preferences);
});

test('v1 backup without preferences adopts defaults only after successful import', async () => {
  const store = fixture();
  await importBackup(
    { ...backup, preferences: null },
    { preferences: store.preferences, saveWorkspace: async () => {} },
  );
  assert.equal(store.value(), '{}');
  assert.deepEqual(store.calls, ['read', 'write']);
});

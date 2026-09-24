import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IDBFactory } from 'fake-indexeddb';
import { emptyWorkspace, type Workspace } from '../platform/workspace-model.ts';
import { createLocalStore } from '../platform/local-store.ts';
import { runLogin } from './login-run.ts';
import { createWorkspaceWriter, WorkspaceWriteError } from '../platform/workspace-write.ts';

const input = { username: 'synthetic', password: 'synthetic', remember: false, fromSaved: false };
function harness(current = emptyWorkspace()) {
  const calls: string[] = [];
  const account = emptyWorkspace('account-a');
  let committed: Workspace | undefined;
  let published: Parameters<Parameters<typeof runLogin>[1]['publish']>[0] | undefined;
  let issues: unknown[] = [];
  const ports: Parameters<typeof runLogin>[1] = {
    current,
    active: () => true,
    api: {
      async login() {
        calls.push('login');
        return { authenticated: true, profileId: 'account-a' };
      },
      async session() {
        calls.push('session');
        return {
          authenticated: true,
          profileId: 'account-a',
          sessionExpiresAt: '2026-09-22T01:00:00.000Z',
        };
      },
    },
    async loadWorkspace(owner) {
      assert.equal(owner, 'account-a');
      calls.push('load');
      return account;
    },
    async activateWorkspace(w) {
      calls.push('commit');
      committed = w;
    },
    clearPendingLogout() {
      calls.push('clear-pending');
    },
    credentials: {
      async save(username, password) {
        assert.equal(username, input.username);
        assert.equal(password, input.password);
        calls.push('save-credentials');
        return 'device';
      },
      async forget() {
        calls.push('forget-credentials');
      },
    },
    publish(value) {
      calls.push('publish');
      published = value;
    },
    async synchronize(errors) {
      calls.push('sync');
      issues = errors;
    },
  };
  return {
    ports,
    calls,
    account,
    result: () => ({ committed, published, issues }),
  };
}

test('login confirms identity, commits activation, handles credential choice, then publishes and syncs once', async () => {
  const h = harness();
  await runLogin(input, h.ports);
  assert.deepEqual(h.calls, [
    'login',
    'session',
    'clear-pending',
    'load',
    'commit',
    'forget-credentials',
    'publish',
    'sync',
  ]);
  assert.equal(h.result().published?.workspace, h.result().committed);
  assert.equal(h.result().published?.sessionExpiresAt, '2026-09-22T01:00:00.000Z');
  assert.equal(h.result().published?.credentialsChanged, true);
});

test('another tab changing session after login cannot adopt or merge into its account', async () => {
  const guest = emptyWorkspace();
  guest.edits.private = { note: 'guest-only', color: '', hidden: false };
  const h = harness(guest);
  h.ports.api.session = async () => {
    h.calls.push('session');
    return { authenticated: true, profileId: 'account-b' };
  };
  // A changed session must be rejected before even loading that account.
  h.ports.loadWorkspace = async (owner) => {
    h.calls.push('load');
    return emptyWorkspace(owner);
  };
  await assert.rejects(runLogin({ ...input, remember: true }, h.ports), /帳號.*變更/);
  assert.deepEqual(h.calls, ['login', 'session']);
  assert.equal(h.result().committed, undefined);
  assert.equal(h.result().published, undefined);
});

test('oversized guest merge preserves both records and never publishes or saves credentials', async () => {
  const factory = new IDBFactory(),
    store = createLocalStore(() => factory);
  const writer = createWorkspaceWriter(store);
  const category = (prefix: string) =>
    Array.from({ length: 30 }, (_, i) => ({
      id: `${prefix}-${i}`,
      name: `${prefix}-${i}`,
      color: '#123456',
    }));
  const guest = { ...emptyWorkspace(), calendarCategories: category('guest') };
  const account = { ...emptyWorkspace('account-a'), calendarCategories: category('account') };
  await writer.write([
    ['workspace:local', guest],
    ['workspace:account-a', account],
    ['active-owner', 'local'],
  ]);
  const h = harness(guest);
  h.ports.loadWorkspace = (owner) => store.read<Workspace>(`workspace:${owner}`);
  h.ports.activateWorkspace = (w) =>
    writer.write([
      [`workspace:${w.owner}`, w],
      ['active-owner', w.owner],
    ]);
  await assert.rejects(runLogin({ ...input, remember: true }, h.ports), WorkspaceWriteError);
  assert.equal(await store.read('active-owner'), 'local');
  assert.equal(
    (await store.read<Workspace>('workspace:account-a'))?.calendarCategories?.length,
    30,
  );
  assert.equal((await store.read<Workspace>('workspace:local'))?.calendarCategories?.length, 30);
  assert.equal(h.result().published, undefined);
  assert.ok(!h.calls.includes('save-credentials'));
  assert.ok(!h.calls.includes('sync'));
});

test('invalid or missing authenticated owner cannot load, save credentials or synchronize', async () => {
  for (const session of [
    { authenticated: false },
    { authenticated: true },
    { authenticated: true, profileId: 'local' },
  ]) {
    const h = harness();
    h.ports.api.session = async () => session;
    await assert.rejects(runLogin(input, h.ports), /登入狀態無法確認/);
    assert.deepEqual(h.calls, ['login']);
  }
});

test('wrong workspace owner stops activation rather than crossing accounts', async () => {
  const h = harness();
  h.ports.loadWorkspace = async () => emptyWorkspace('account-b');
  await assert.rejects(runLogin(input, h.ports), /工作區帳號不符/);
  assert.ok(!h.calls.includes('commit'));
  assert.equal(h.result().published, undefined);
});

test('failed activation does not publish or touch credentials and retry still uses the guest', async () => {
  const guest = emptyWorkspace();
  guest.edits = { guest: { note: 'keep', color: '', hidden: false } };
  const h = harness(guest);
  const commit = h.ports.activateWorkspace;
  h.ports.activateWorkspace = async () => {
    throw new Error('storage failed');
  };
  await assert.rejects(runLogin(input, h.ports), /storage failed/);
  assert.equal(h.result().published, undefined);
  assert.ok(!h.calls.some((call) => call.includes('credentials') || call === 'sync'));
  assert.equal(h.ports.current.owner, 'local');
  h.ports.activateWorkspace = commit;
  await runLogin(input, h.ports);
  assert.deepEqual(h.result().committed?.edits, guest.edits);
});

test('waiting for commit cannot expose the account or begin sync early', async () => {
  const h = harness();
  let finish!: () => void;
  let started!: () => void;
  const entered = new Promise<void>((resolve) => {
    started = resolve;
  });
  h.ports.activateWorkspace = () => {
    started();
    return new Promise<void>((resolve) => {
      finish = resolve;
    });
  };
  const run = runLogin(input, h.ports);
  await entered;
  assert.equal(h.result().published, undefined);
  assert.ok(!h.calls.includes('sync'));
  finish();
  await run;
  assert.equal(h.calls.at(-1), 'sync');
});

test('same account uses its current workspace; switching authenticated accounts never merges their content', async () => {
  for (const owner of ['account-a', 'account-b']) {
    const current = emptyWorkspace(owner);
    current.edits.onlyHere = { note: 'private', color: '', hidden: false };
    const h = harness(current);
    await runLogin(input, h.ports);
    assert.equal(h.calls.includes('load'), owner !== 'account-a');
    assert.equal(h.result().committed, owner === 'account-a' ? current : h.account);
    if (owner === 'account-b') assert.deepEqual(h.result().committed?.edits, {});
  }
});

test('first account activation creates an empty destination without carrying a guest school snapshot', async () => {
  const h = harness();
  h.ports.loadWorkspace = async () => undefined;
  await runLogin(input, h.ports);
  assert.equal(h.result().committed?.owner, 'account-a');
  assert.equal(h.result().committed?.snapshot, undefined);
});

test('saved login never resaves credentials; manual remember publishes the actual storage mode', async () => {
  const saved = harness();
  await runLogin({ ...input, fromSaved: true, remember: true }, saved.ports);
  assert.ok(!saved.calls.some((call) => call.includes('credentials')));
  assert.equal(saved.result().published?.credentialsChanged, false);
  const manual = harness();
  await runLogin({ ...input, remember: true }, manual.ports);
  assert.equal(manual.result().published?.saved, 'device');
});

test('cancelled credential storage does not fall back or undo login; its warning reaches the single sync', async () => {
  const h = harness();
  const cancellation = new DOMException('cancelled', 'NotAllowedError');
  h.ports.credentials.save = async () => {
    h.calls.push('save-credentials');
    throw cancellation;
  };
  await runLogin({ ...input, remember: true }, h.ports);
  assert.equal(h.calls.filter((call) => call === 'save-credentials').length, 1);
  assert.ok(!h.calls.includes('forget-credentials'));
  assert.equal(h.result().published?.credentialsChanged, false);
  assert.deepEqual(h.result().issues, [cancellation]);
  assert.equal(h.calls.filter((call) => call === 'sync').length, 1);
});

test('login rejection preserves the original failure and does not retry or read session', async () => {
  const h = harness();
  const failure = new Error('login rejected');
  h.ports.api.login = async () => {
    h.calls.push('login');
    throw failure;
  };
  await assert.rejects(runLogin(input, h.ports), (error) => error === failure);
  assert.deepEqual(h.calls, ['login']);
});

test('superseded runs stop after every async boundary before later side effects', async () => {
  for (const step of ['before', 'login', 'session', 'load', 'commit', 'save-credentials']) {
    const h = harness();
    h.ports.active = () => step !== 'before' && !h.calls.includes(step);
    await runLogin({ ...input, remember: true }, h.ports);
    assert.equal(h.result().published, undefined, step);
    assert.ok(!h.calls.includes('sync'), step);
    if (step === 'before') assert.deepEqual(h.calls, []);
    else assert.equal(h.calls.at(-1), step);
  }
});

test('actual local store rolls back active-owner when a concurrent edit rejects account activation', async () => {
  const factory = new IDBFactory();
  const store = createLocalStore(() => factory);
  const other = createLocalStore(() => factory);
  await store.write([
    ['active-owner', 'local'],
    ['workspace:account-a', emptyWorkspace('account-a')],
  ]);
  await store.read('active-owner');
  const h = harness();
  h.ports.loadWorkspace = (owner) => store.read<Workspace>(`workspace:${owner}`);
  h.ports.activateWorkspace = async (w) => {
    await other.read('workspace:account-a');
    await other.write([
      [
        'workspace:account-a',
        {
          ...emptyWorkspace('account-a'),
          edits: { newer: { note: 'keep', color: '', hidden: false } },
        },
      ],
    ]);
    await store.write([
      ['workspace:account-a', w],
      ['active-owner', w.owner],
    ]);
  };
  await assert.rejects(runLogin(input, h.ports), /其他分頁/);
  const fresh = createLocalStore(() => factory);
  assert.equal(await fresh.read('active-owner'), 'local');
  assert.equal((await fresh.read<Workspace>('workspace:account-a'))?.edits.newer.note, 'keep');
  assert.equal(h.result().published, undefined);
});

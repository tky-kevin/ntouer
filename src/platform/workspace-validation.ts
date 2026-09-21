import { validateWorkspace, type Workspace } from './workspace-model.ts';

// IndexedDB is an input boundary too: older app versions could save invalid backups.
export function readWorkspaceRecord(value: unknown, owner: string): Workspace {
  const workspace = validateWorkspace(value);
  if (workspace.owner !== owner) throw Error('本機資料帳號不一致');
  return workspace;
}
export function recoveryJSON(value: unknown): string {
  return JSON.stringify(
    { format: 'ntouer-backup', version: 1, workspace: value, preferences: null },
    (key, value) =>
      /password|cookie|token|credential|sessionExpiresAt|__proto__|constructor|prototype/i.test(key)
        ? undefined
        : value,
    2,
  );
}

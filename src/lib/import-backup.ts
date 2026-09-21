import type { parseBackup, Workspace } from '../platform/workspace-model.ts';
import { PREFERENCES_KEY, type PreferencePort } from './preferences.ts';

export class BackupImportRecoveryError extends Error {
  constructor(importFailure: unknown, recoveryFailure: unknown) {
    super('匯入未完成，工作區未更新，但設定未能復原。請重新整理後檢查外觀設定，再重試匯入。', {
      cause: new AggregateError([importFailure, recoveryFailure]),
    });
  }
}

export async function importBackup(
  backup: ReturnType<typeof parseBackup>,
  ports: {
    preferences: PreferencePort & { remove(key: string): void };
    // Commit atomically without publishing to the current UI; the caller reloads on success.
    saveWorkspace(workspace: Workspace): Promise<void>;
  },
): Promise<void> {
  const previous = ports.preferences.get(PREFERENCES_KEY);
  const next = backup.preferences ?? '{}';
  // A failed synchronous storage write leaves the previous value intact.
  ports.preferences.set(PREFERENCES_KEY, next);
  try {
    await ports.saveWorkspace(backup.workspace);
  } catch (failure) {
    try {
      // Do not deliberately overwrite another tab's newer preference while recovering.
      if (ports.preferences.get(PREFERENCES_KEY) === next) {
        if (previous === null) ports.preferences.remove(PREFERENCES_KEY);
        else ports.preferences.set(PREFERENCES_KEY, previous);
      }
    } catch (recoveryFailure) {
      throw new BackupImportRecoveryError(failure, recoveryFailure);
    }
    throw failure;
  }
}

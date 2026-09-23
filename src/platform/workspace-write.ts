import { validateWorkspace, WorkspaceCapacityError, type Workspace } from './workspace-model.ts';
import type { createLocalStore } from './local-store.ts';

export class WorkspaceWriteError extends Error {}

type Store = Pick<ReturnType<typeof createLocalStore>, 'write'>;
export function createWorkspaceWriter(store: Store) {
  async function write(entries: [string, unknown][]) {
    const prepared: [string, unknown][] = [];
    for (const [key, value] of entries) {
      if (!key.startsWith('workspace:')) {
        prepared.push([key, value]);
        continue;
      }
      let next: Workspace;
      try {
        next = validateWorkspace(value);
        if (next.owner !== key.slice('workspace:'.length)) throw Error('工作區帳號不符');
      } catch (cause) {
        const reason =
          cause instanceof WorkspaceCapacityError ? cause.message : '本機資料格式或帳號不符。';
        throw new WorkspaceWriteError(`${reason}此次未保存，原有資料與表單仍保留。`, { cause });
      }
      prepared.push([key, next]);
    }
    // Shape/capacity checks never split activation: all entries still share one
    // version-checked transaction, including workspace and active-owner.
    await store.write(prepared);
  }
  return { write };
}

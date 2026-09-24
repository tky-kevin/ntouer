import { ApiClientError, type createApiClient } from '../../packages/api-client/index.ts';
import type { AcademicSnapshot, SyncSection } from '../../packages/contracts/index.ts';
import { cleanSnapshot, withSnapshot, type Workspace } from '../platform/workspace-model.ts';
import { historicalTerms, mergePart, sectionForView } from './sync.ts';
import { LocalDataConflictError } from '../platform/local-conflict.ts';
import { WorkspaceWriteError } from '../platform/workspace-write.ts';

type SyncPorts = {
  api: Pick<ReturnType<typeof createApiClient>, 'getCalendar' | 'getPart' | 'getTimetable'>;
  owner: string;
  authenticated: boolean;
  signal: AbortSignal;
  active: () => boolean;
  view: () => string;
  read: () => { workspace: Workspace; snapshot: AcademicSnapshot };
  publish: (workspace: Workspace, snapshot: AcademicSnapshot) => void;
  save: (workspace: Workspace) => Promise<void>;
  progress: (percent: number, pending: SyncSection[], pendingTerms: string[]) => void;
};

// Owns one synchronization run. React owns presentation; storage and HTTP are injected.
// A response may only update the account captured when this run began.
export async function runSync(ports: SyncPorts) {
  const errors: unknown[] = [];
  const pending: SyncSection[] = ports.authenticated
    ? ['courses', 'grades', 'calendar']
    : ['calendar'];
  let expired = false,
    accountChanged = false,
    stopped = false;
  let total = pending.length,
    completed = 0;
  const active = () =>
    ports.active() && !ports.signal.aborted && ports.read().workspace.owner === ports.owner;
  function requireOwner(profileId: string | undefined) {
    if (!profileId || profileId !== ports.owner)
      throw new ApiClientError(
        'ACCOUNT_CHANGED',
        '登入帳號已變更或無法確認，已停止同步。請重新登入要使用的帳號。',
      );
  }
  function failed(error: unknown) {
    errors.push(error);
    if (error instanceof LocalDataConflictError || error instanceof WorkspaceWriteError)
      stopped = true;
    if (error instanceof ApiClientError) {
      expired ||= error.code === 'UNAUTHORIZED';
      accountChanged ||= error.code === 'ACCOUNT_CHANGED';
      stopped ||=
        expired || accountChanged || error.code === 'RATE_LIMITED' || error.status === 429;
    }
  }
  async function commit(workspace: Workspace, snapshot: AcademicSnapshot) {
    try {
      await ports.save(workspace);
    } catch (error) {
      if (error instanceof LocalDataConflictError || error instanceof WorkspaceWriteError)
        throw error;
      errors.push('已取得資料，但無法保存於本機。請確認可用儲存空間後重試。');
    }
    if (active()) ports.publish(workspace, snapshot);
  }
  const queuedTerms = () => {
    const { snapshot, workspace } = ports.read();
    return ports.authenticated && !stopped
      ? historicalTerms(snapshot, Object.keys(workspace.timetables || {}))
      : [];
  };
  ports.progress(0, [...pending], queuedTerms());
  while (pending.length && active() && !stopped) {
    const preferred = sectionForView(ports.view());
    const section = pending.includes(preferred) ? preferred : pending[0];
    try {
      const part =
        section === 'calendar'
          ? await ports.api.getCalendar(ports.read().snapshot.term.id, ports.signal)
          : await ports.api.getPart(section, ports.signal);
      if (!active()) break;
      if (section !== 'calendar') requireOwner(part.profileId);
      const current = ports.read();
      if (
        section === 'courses' &&
        part.term?.id !== current.snapshot.term.id &&
        !pending.includes('calendar')
      ) {
        pending.push('calendar');
        total++;
      }
      const snapshot = mergePart(current.snapshot, part);
      const workspace =
        section === 'courses'
          ? withSnapshot(current.workspace, snapshot)
          : { ...current.workspace, snapshot: cleanSnapshot(snapshot) };
      await commit(workspace, snapshot);
      if (
        section === 'grades' &&
        (snapshot.gradesStatus === 'no_records_returned' || snapshot.gradesStatus === 'unavailable')
      )
        errors.push(
          Object.values(current.snapshot.gradeTerms).some((rows) => rows.length)
            ? '本次未取得成績；已保留上次保存的成績，請稍後再更新。'
            : '本次未取得成績，尚無已保存的成績可顯示，請稍後再更新。',
        );
      completed++;
    } catch (error) {
      if (!active()) break;
      failed(error);
    }
    pending.splice(pending.indexOf(section), 1);
    if (active())
      ports.progress(
        Math.round((completed / total) * (ports.authenticated ? 60 : 100)),
        [...pending],
        queuedTerms(),
      );
  }
  if (ports.authenticated && !stopped && active()) {
    const { workspace, snapshot } = ports.read();
    const terms = historicalTerms(snapshot, Object.keys(workspace.timetables || {}));
    for (const [index, term] of terms.entries()) {
      if (!active() || stopped) break;
      try {
        const table = await ports.api.getTimetable(term, ports.signal);
        if (!active()) break;
        requireOwner(table.profileId);
        if (table.term.id !== term) throw Error('課表學期不符，未保存資料');
        const current = ports.read();
        await commit(
          { ...current.workspace, timetables: { ...current.workspace.timetables, [term]: table } },
          current.snapshot,
        );
      } catch (error) {
        if (!active()) break;
        failed(error);
      }
      if (active())
        ports.progress(
          60 + Math.round(((index + 1) / terms.length) * 40),
          [],
          stopped ? [] : terms.slice(index + 1),
        );
    }
    if (!stopped && active()) ports.progress(100, [], []);
  }
  return { errors, expired, accountChanged };
}

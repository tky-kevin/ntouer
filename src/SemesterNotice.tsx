import type { AcademicSnapshot } from '../packages/contracts';
import { semesterUpdateHint } from './lib/semesters';

export function SemesterNotice({
  snapshot,
  today,
  syncing,
  onRefresh,
}: {
  snapshot: AcademicSnapshot;
  today: string;
  syncing: boolean;
  onRefresh: () => void;
}) {
  const expected = semesterUpdateHint(snapshot, today);
  if (!expected) return null;
  return (
    <aside className="semester-notice" aria-label="學期更新提醒">
      <p>
        目前保存 {snapshot.term.id} 學期資料；依日期可能已進入 {expected}{' '}
        學期。請更新確認，實際學期以教務回傳為準。
      </p>
      <button className="button" disabled={syncing} onClick={onRefresh}>
        {syncing ? '更新中…' : '檢查學期資料'}
      </button>
    </aside>
  );
}

import type { AcademicSnapshot } from '../packages/contracts';
import { semesterUpdateHint } from './lib/semesters';
import { StatusNotice } from './design-system/Feedback';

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
    <aside aria-label="學期更新提醒">
      <StatusNotice
        className="semester-notice"
        action={
          <button className="button" disabled={syncing} onClick={onRefresh}>
            {syncing ? '更新中…' : '檢查學期資料'}
          </button>
        }
      >
        可能已進入 {expected} 學期，更新確認。
      </StatusNotice>
    </aside>
  );
}

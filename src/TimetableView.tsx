import { SignalProgress } from './design-system/Surfaces';
import { courseScheduleNote } from './lib/course-schedule';
import { CalendarStatus } from './CalendarStatus';
import { usePageState, useRelativeDate, validTerm } from './lib/page-state';
import { useEffect } from 'react';
import { timetableTerms, selectedTerm, timetableSnapshot } from './lib/semesters';

import { useSurfaceMotion } from './design-system/interaction';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { AcademicSnapshot } from '../packages/contracts';
import { Timetable } from './Timetable';
import { visibleSnapshot, type Workspace } from './platform/workspace-model';
import { shiftDate, weekStart, type AgendaItem } from './lib/model';
import { SectionHeading, EmptyState } from './design-system/components';
export function TimetableView({
  snapshot,
  workspace,
  onEdit,
  onSelect,
  today,
  syncing,
}: {
  snapshot: AcademicSnapshot;
  workspace: Workspace;
  onEdit: (snapshot: AcademicSnapshot) => void;
  onSelect: (item: AgendaItem) => void;
  today: string;
  syncing: boolean;
}) {
  const [storedTerm, setTerm] = usePageState('timetable.term', snapshot.term.id, validTerm),
    [week, setWeek] = useRelativeDate('timetable.week', weekStart(today));
  const terms = timetableTerms(snapshot, workspace);
  const term = selectedTerm(storedTerm, terms, snapshot.term.id);
  useEffect(() => {
    if (storedTerm !== term) setTerm(term);
  }, [storedTerm, term]);
  const motion = useSurfaceMotion<HTMLDivElement>(`${term}:${week}`);
  const raw = timetableSnapshot(term, snapshot, workspace);
  const data = raw ? visibleSnapshot(workspace, raw) : undefined;
  const historical = term !== snapshot.term.id;
  return (
    <div ref={motion}>
      <div className="content-controls timetable-controls">
        {!historical && (
          <div className="date-controls">
            <button
              className="icon-button"
              aria-label="上一週"
              onClick={() => setWeek(shiftDate(week, -7))}
            >
              <ChevronLeft size={18} />
            </button>
            <button className="text-button" onClick={() => setWeek(weekStart(today))}>
              {week === weekStart(today) ? '本週' : week.slice(5).replace('-', '/')}
            </button>
            <button
              className="icon-button"
              aria-label="下一週"
              onClick={() => setWeek(shiftDate(week, 7))}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}
        <div className="timetable-term-controls">
          <button
            className="icon-button"
            aria-label="新增課程"
            title="新增課程"
            disabled={!raw}
            onClick={() => raw && onEdit(raw)}
          >
            <Plus size={21} />
          </button>
          <select aria-label="課表學期" value={term} onChange={(e) => setTerm(e.target.value)}>
            {terms.map((id) => (
              <option key={id} value={id}>
                {id} 學期
              </option>
            ))}
          </select>
        </div>
      </div>
      {data ? (
        <>
          <CalendarStatus snapshot={data} />
          <Timetable
            snapshot={data}
            week={week}
            today={today}
            recurring={historical}
            onSelect={(item) => onSelect(historical ? { ...item, academicTerm: term } : item)}
          />
          {historical && <p className="footnote">歷史學期顯示每週固定時段；已保存於本機。</p>}
          {historical && raw?.source === 'local' && (
            <p className="footnote">此學期僅有自訂課程，尚未取得教務課表。</p>
          )}
          {data.timetable?.status === 'partial' && (
            <p className="footnote">
              已略過 {data.timetable.ignoredCells} 個無法對應的格子，修課清單仍完整保留。
            </p>
          )}
          <section className="section-space">
            <SectionHeading title="學期課程" meta={`${data.enrolledCourses?.length || 0} 門課`} />
            <div className="course-index">
              {data.enrolledCourses?.map((c) => (
                <div key={c.id}>
                  <span>
                    {c.title}
                    {courseScheduleNote(c, data.courses) && (
                      <small className="course-schedule-note">
                        {courseScheduleNote(c, data.courses)}
                      </small>
                    )}
                  </span>
                  <span className="secondary">{c.credits} 學分</span>
                </div>
              ))}
            </div>
          </section>
        </>
      ) : syncing ? (
        <div className="timetable-loading" role="status">
          <SignalProgress label="讀取學期課表" />
          <p>正在背景取得 {term} 課表…</p>
        </div>
      ) : (
        <EmptyState title="尚未保存此學期課表">
          {snapshot.source === 'demo'
            ? '模擬資料未包含此學期課表。'
            : '點右上「更新資料」，一併同步課表、成績與校曆。'}
        </EmptyState>
      )}
    </div>
  );
}

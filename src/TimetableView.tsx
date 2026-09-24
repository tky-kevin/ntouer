import { ResourceView } from './design-system/ResourceView';
import { resourceState, hasTimetableContent } from './lib/resource-state';
import { StatusNotice } from './design-system/Feedback';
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
  authenticated,
  onLogin,
  pending,
  pendingTerms,
}: {
  snapshot: AcademicSnapshot;
  workspace: Workspace;
  onEdit: (snapshot: AcademicSnapshot) => void;
  onSelect: (item: AgendaItem) => void;
  today: string;
  authenticated: boolean;
  onLogin: () => void;
  pending: boolean;
  pendingTerms: string[];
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
  const state = resourceState({
    hasContent: hasTimetableContent(raw, workspace, term),
    pending: historical ? pendingTerms.includes(term) : pending,
    authenticated,
  });
  const hasAnyContent =
    hasTimetableContent(snapshot, workspace, snapshot.term.id) ||
    Object.keys(workspace.timetables || {}).length > 0 ||
    workspace.courses.length > 0;
  return (
    <div ref={motion}>
      {(hasAnyContent || state === 'empty') && (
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
      )}
      <ResourceView
        state={state}
        onLogin={onLogin}
        loadingMessage={historical ? `正在取得 ${term} 課表…` : '正在取得課表…'}
        loadingLabel={historical ? '讀取學期課表' : undefined}
        empty={
          <EmptyState title="尚未保存此學期課表">
            {snapshot.source === 'demo' ? '模擬資料未包含此學期課表。' : '到設定選擇「更新資料」。'}
          </EmptyState>
        }
      >
        {data && (
          <>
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
              <StatusNotice>部分課程未顯示時段，完整修課清單見下方。</StatusNotice>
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
            <CalendarStatus snapshot={data} />
          </>
        )}
      </ResourceView>
    </div>
  );
}

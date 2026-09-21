import { ArrowUpRight } from 'lucide-react';
import type { CampusEvent } from '../packages/contracts';
import type { Workspace } from './platform/workspace-model';
import { CourseDetailEditor } from './CourseDetailEditor';
import { CalendarAssignment } from './CalendarAssignment';
import { durationLabel } from './lib/calendar';
import { parseDate, type AgendaItem } from './lib/model';
const dateLabel = (value: string) =>
  new Intl.DateTimeFormat('zh-TW', { month: 'long', day: 'numeric', weekday: 'long' }).format(
    parseDate(value),
  );

export function AgendaDetail({
  detail,
  currentTerm,
  workspace,
  onChange,
  onClose,
  onEditEvent,
  onDay,
}: {
  detail: AgendaItem;
  currentTerm: string;
  workspace: Workspace;
  onChange: (workspace: Workspace) => Promise<void>;
  onClose: () => void;
  onEditEvent: (event: CampusEvent) => void;
  onDay: (date: string) => void;
}) {
  return (
    <>
      <span className="detail-kind">{detail.kind}</span>
      <dl className="detail-list">
        <div>
          <dt>{detail.academicTerm ? '學期' : '日期'}</dt>
          <dd>
            {detail.academicTerm
              ? `${detail.academicTerm} · 每週${'日一二三四五六'[parseDate(detail.date).getDay()]}`
              : dateLabel(detail.startDate || detail.date)}
            {detail.endDate && detail.endDate !== (detail.startDate || detail.date)
              ? ` — ${dateLabel(detail.endDate)}`
              : ''}
          </dd>
        </div>
        <div>
          <dt>時間</dt>
          <dd>{durationLabel(detail)}</dd>
        </div>
        <div>
          <dt>地點</dt>
          <dd>{detail.room}</dd>
        </div>
      </dl>
      <p className="secondary">
        {detail.kind === '課程' ? detail.description.split('\n')[0] : detail.description}
      </p>
      {detail.sourceUrl && (
        <p>
          <a href={detail.sourceUrl} target="_blank" rel="noreferrer">
            查看校方公告
          </a>
        </p>
      )}
      {detail.kind === '課程' ? (
        <CourseDetailEditor
          key={`${detail.academicTerm || currentTerm}:${detail.code || detail.id}`}
          item={detail}
          term={detail.academicTerm || currentTerm}
          workspace={workspace}
          onChange={onChange}
          onDone={onClose}
        />
      ) : workspace.events.some((e) => e.id === detail.id) ? (
        <button
          className="button button-primary full-width"
          onClick={() => {
            onEditEvent(workspace.events.find((e) => e.id === detail.id)!);
          }}
        >
          編輯活動
        </button>
      ) : (
        <CalendarAssignment
          item={detail}
          workspace={workspace}
          onChange={onChange}
          onDone={onClose}
        />
      )}
      <>
        {!detail.academicTerm && (
          <button
            className="button full-width"
            onClick={() => {
              onDay(detail.date);
            }}
          >
            在行事曆查看 <ArrowUpRight size={16} />
          </button>
        )}
      </>
    </>
  );
}

import { SignalProgress } from './design-system/Surfaces';
import { useState, type FormEvent } from 'react';
import type { CampusEvent } from '../packages/contracts';
import type { Workspace } from './platform/workspace-model';
import { calendars, calendarIdFor } from './lib/calendar-categories';
import { useErrorDialog } from './design-system/Errors';
export function EventEditor({
  event,
  date,
  workspace,
  onChange,
  onDone,
}: {
  event?: CampusEvent;
  date: string;
  workspace: Workspace;
  onChange: (w: Workspace) => Promise<void>;
  onDone: (date?: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const report = useErrorDialog();
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget);
    const start = String(f.get('start')),
      end = String(f.get('end')),
      date = String(f.get('date')),
      endDate = String(f.get('endDate'));
    if (
      endDate < date ||
      (start && (!end || (date === endDate && end <= start))) ||
      (!start && end)
    ) {
      report('請填寫有效的起訖時間；結束時間須晚於開始時間。');
      return;
    }
    if (!String(f.get('title')).trim()) {
      report('請填寫活動名稱。');
      return;
    }
    const id = event?.id || `personal-${crypto.randomUUID()}`;
    const updated: CampusEvent = {
      id,
      title: String(f.get('title')).trim(),
      date,
      endDate,
      start,
      end,
      room: String(f.get('room')).trim(),
      description: String(f.get('description')),
      category: event?.category || '個人',
    };
    setBusy(true);
    try {
      await onChange({
        ...workspace,
        events: event
          ? workspace.events.map((v) => (v.id === id ? updated : v))
          : [...workspace.events, updated],
        eventCalendarIds: { ...workspace.eventCalendarIds, [id]: String(f.get('calendar')) },
      });
      onDone(date);
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!event || busy) return;
    setBusy(true);
    const assignments = { ...workspace.eventCalendarIds };
    delete assignments[event.id];
    try {
      await onChange({
        ...workspace,
        events: workspace.events.filter((v) => v.id !== event!.id),
        eventCalendarIds: assignments,
      });
      onDone();
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="event-form" onSubmit={save}>
      <fieldset disabled={busy} className="editor-fields">
        <label className="field">
          活動名稱
          <input name="title" required maxLength={100} defaultValue={event?.title} />
        </label>
        <div className="form-pair">
          <label className="field">
            開始日期
            <input name="date" type="date" required defaultValue={event?.date || date} />
          </label>
          <label className="field">
            結束日期
            <input
              name="endDate"
              type="date"
              required
              defaultValue={event?.endDate || event?.date || date}
            />
          </label>
        </div>
        <div className="form-pair">
          <label className="field">
            開始時間
            <input name="start" type="time" defaultValue={event?.start} />
          </label>
          <label className="field">
            結束時間
            <input name="end" type="time" defaultValue={event?.end} />
          </label>
        </div>
        <p className="footnote">時間皆留空為全天活動。</p>
        <label className="field">
          日曆分類
          <select
            aria-label="日曆分類"
            name="calendar"
            defaultValue={
              event ? calendarIdFor({ ...event, kind: event.category }, workspace) : 'personal'
            }
          >
            {calendars(workspace)
              .filter((c) => c.id !== 'courses')
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>
        <label className="field">
          地點
          <input name="room" maxLength={100} defaultValue={event?.room} />
        </label>
        <label className="field">
          活動備註
          <textarea name="description" maxLength={2000} defaultValue={event?.description} />
        </label>
        <div className="local-actions">
          <button className="button button-primary" type="submit">
            {event ? '儲存活動' : '加入行事曆'}
          </button>
          {event && (
            <button
              className="text-button danger-button"
              type="button"
              onClick={() => void remove()}
            >
              刪除活動
            </button>
          )}
        </div>
      </fieldset>
      {busy && <SignalProgress label="正在保存活動" />}
    </form>
  );
}

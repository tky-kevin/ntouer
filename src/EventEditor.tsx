import { Disclosure } from './design-system/Disclosure';
import { FormField } from './design-system/FormField';
import { ActionMenu } from './design-system/ActionMenu';
import type { DeletedEvent } from './lib/event-undo';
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
  onRemoved,
}: {
  event?: CampusEvent;
  date: string;
  workspace: Workspace;
  onChange: (w: Workspace) => Promise<void>;
  onDone: (date?: string) => void;
  onRemoved: (event: DeletedEvent) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [validation, setValidation] = useState<Record<string, string>>({});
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
      const field = endDate < date ? 'endDate' : 'end';
      setValidation({ [field]: '結束時間須晚於開始時間。' });
      (e.currentTarget.elements.namedItem(field) as HTMLInputElement)?.focus();
      return;
    }
    if (!String(f.get('title')).trim()) {
      setValidation({ title: '請填寫活動名稱。' });
      (e.currentTarget.elements.namedItem('title') as HTMLInputElement)?.focus();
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
      onRemoved({
        owner: workspace.owner,
        event,
        calendarId: workspace.eventCalendarIds?.[event.id],
      });
      onDone();
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="event-form" onSubmit={save} onInput={() => setValidation({})}>
      <fieldset disabled={busy} className="editor-fields">
        <FormField label="活動名稱" error={validation.title}>
          <input name="title" required maxLength={100} defaultValue={event?.title} />
        </FormField>
        <div className="form-pair">
          <FormField label="開始日期">
            <input name="date" type="date" required defaultValue={event?.date || date} />
          </FormField>
          <FormField label="結束日期" error={validation.endDate}>
            <input
              name="endDate"
              type="date"
              required
              defaultValue={event?.endDate || event?.date || date}
            />
          </FormField>
        </div>
        <div className="form-pair">
          <FormField label="開始時間">
            <input name="start" type="time" defaultValue={event?.start} />
          </FormField>
          <FormField label="結束時間" error={validation.end}>
            <input name="end" type="time" defaultValue={event?.end} />
          </FormField>
        </div>
        <p className="secondary">時間留空為全天活動。</p>
        <Disclosure title="分類、地點與備註" className="optional-fields">
          <FormField label="日曆分類">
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
          </FormField>
          <FormField label="地點">
            <input name="room" maxLength={100} defaultValue={event?.room} />
          </FormField>
          <FormField label="活動備註">
            <textarea name="description" maxLength={2000} defaultValue={event?.description} />
          </FormField>
        </Disclosure>
        <div className="local-actions">
          <button className="button button-primary" type="submit">
            {event ? '儲存活動' : '加入行事曆'}
          </button>
          {event && (
            <ActionMenu
              label="更多操作"
              items={[
                { label: '刪除活動', danger: true, disabled: busy, onSelect: () => void remove() },
              ]}
            />
          )}
        </div>
      </fieldset>
      {busy && <SignalProgress label="正在保存活動" />}
    </form>
  );
}

import { SignalProgress } from './design-system/Surfaces';
import { useState } from 'react';
import { calendars, calendarIdFor } from './lib/calendar-categories';
import type { AgendaItem } from './lib/model';
import type { Workspace } from './platform/workspace-model';
import { useErrorDialog } from './design-system/Errors';
export function CalendarAssignment({
  item,
  workspace,
  onChange,
  onDone,
}: {
  item: AgendaItem;
  workspace: Workspace;
  onChange: (w: Workspace) => Promise<void>;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const report = useErrorDialog();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const id = String(new FormData(e.currentTarget).get('calendar'));
        setBusy(true);
        try {
          await onChange({
            ...workspace,
            eventCalendarIds: { ...workspace.eventCalendarIds, [item.id]: id },
          });
          onDone();
        } catch (error) {
          report(error);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="field">
        日曆分類
        <select
          aria-label="日曆分類"
          name="calendar"
          defaultValue={calendarIdFor(item, workspace)}
          disabled={busy}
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
      <button className="button" disabled={busy}>
        儲存活動分類
      </button>
      {busy && <SignalProgress label="正在保存活動分類" />}
    </form>
  );
}

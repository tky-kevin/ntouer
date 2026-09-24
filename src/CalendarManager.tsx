import { SignalProgress } from './design-system/Surfaces';
import { CourseColor } from './design-system/CourseColor';
import { ColorInput } from './design-system/ColorInput';
import { useState } from 'react';
import { calendars, defaultCalendars } from './lib/calendar-categories';
import type { Workspace } from './platform/workspace-model';
import { useErrorDialog } from './design-system/Errors';
export function CalendarManager({
  workspace,
  onChange,
  onDone,
}: {
  workspace: Workspace;
  onChange: (w: Workspace) => Promise<void>;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState(() => calendars(workspace)),
    [busy, setBusy] = useState(false);
  const report = useErrorDialog();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        if (draft.some((c) => !c.name.trim())) {
          report('請填寫分類名稱。');
          return;
        }
        setBusy(true);
        try {
          const ids = new Set(draft.map((c) => c.id));
          await onChange({
            ...workspace,
            calendarCategories: draft.map((c) => ({ ...c, name: c.name.trim() })),
            eventCalendarIds: Object.fromEntries(
              Object.entries(workspace.eventCalendarIds || {}).map(([id, category]) => [
                id,
                ids.has(category) ? category : 'personal',
              ]),
            ),
          });
          onDone();
        } catch (error) {
          report(error);
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset disabled={busy} className="editor-fields">
        <p className="footnote">內建分類可改名和顏色；刪除自訂分類時，活動會移到個人分類。</p>
        {draft.map((c) => (
          <div className="calendar-category-editor" key={c.id}>
            {c.id === 'courses' ? (
              <CourseColor
                label={`${c.name}顏色`}
                value={c.color}
                onChange={(color) =>
                  setDraft((v) => v.map((x) => (x.id === c.id ? { ...x, color } : x)))
                }
              />
            ) : (
              <ColorInput
                aria-label={`${c.name}顏色`}
                value={c.color}
                onChange={(e) =>
                  setDraft((v) =>
                    v.map((x) => (x.id === c.id ? { ...x, color: e.target.value } : x)),
                  )
                }
              />
            )}
            <input
              aria-label="分類名稱"
              required
              maxLength={40}
              value={c.name}
              onChange={(e) =>
                setDraft((v) => v.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)))
              }
            />
            {!defaultCalendars.some((d) => d.id === c.id) && (
              <button
                type="button"
                className="text-button"
                aria-label={`刪除分類 ${c.name}`}
                onClick={() => setDraft((v) => v.filter((x) => x.id !== c.id))}
              >
                刪除
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          className="text-button"
          disabled={draft.length >= 50}
          onClick={() =>
            setDraft((v) => [...v, { id: crypto.randomUUID(), name: '新分類', color: '#79b6aa' }])
          }
        >
          新增分類
        </button>
        <button className="button button-primary full-width">儲存分類</button>
      </fieldset>
      {busy && <SignalProgress label="正在保存分類" />}
    </form>
  );
}

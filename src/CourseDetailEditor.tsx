import { FormField } from './design-system/FormField';
import { SignalProgress } from './design-system/Surfaces';
import { CourseColor } from './design-system/CourseColor';
import { useState } from 'react';
import type { AgendaItem } from './lib/model';
import { courseKey, type Workspace } from './platform/workspace-model';
import { useErrorDialog } from './design-system/Errors';
export function CourseDetailEditor({
  item,
  term,
  workspace,
  onChange,
  onDone,
}: {
  item: AgendaItem;
  term: string;
  workspace: Workspace;
  onChange: (w: Workspace) => Promise<void>;
  onDone: () => void;
}) {
  const key = courseKey(term, item),
    local = workspace.courses.find((c) => c.code === item.code && c.id.startsWith(`${term}:`));
  const edit = workspace.edits[key] || {
    note: local?.note || '',
    color: local?.color || '',
    hidden: false,
  };
  const [color, setColor] = useState(edit.color);
  const [busy, setBusy] = useState(false);
  const report = useErrorDialog();
  async function save(w: Workspace) {
    if (busy) return;
    setBusy(true);
    try {
      await onChange(w);
      onDone();
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="event-form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void save({
          ...workspace,
          edits: {
            ...workspace.edits,
            [key]: { ...edit, note: String(f.get('note')), color: String(f.get('color')) },
          },
        });
      }}
    >
      <fieldset className="editor-fields" disabled={busy}>
        <FormField label="課程備註">
          <textarea name="note" defaultValue={edit.note} maxLength={2000} />
        </FormField>
        <CourseColor name="color" value={color} onChange={setColor} />
        <div className="local-actions">
          <button className="button button-primary">儲存課程</button>
          <button
            type="button"
            className="text-button danger-button"
            onClick={() =>
              void save({
                ...workspace,
                courses: local
                  ? workspace.courses.filter((c) => c.id !== local.id)
                  : workspace.courses,
                edits: { ...workspace.edits, [key]: { ...edit, hidden: true } },
              })
            }
          >
            刪除課程
          </button>
        </div>
        <p className="footnote">僅修改本機課表，不會變更教務選課。</p>
      </fieldset>
      {busy && <SignalProgress label="正在保存課程" />}
    </form>
  );
}

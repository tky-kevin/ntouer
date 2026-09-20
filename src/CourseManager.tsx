import { CourseColor } from './design-system/CourseColor';
import { ErrorNotice } from './design-system/Errors';
import { useState, type FormEvent } from 'react';
import type { AcademicSnapshot } from '../packages/contracts';
import { courseKey, type Workspace } from './platform/workspace-model';
export function CourseManager({
  snapshot,
  workspace,
  onChange,
  onDone,
}: {
  snapshot: AcademicSnapshot;
  workspace: Workspace;
  onChange: (w: Workspace) => Promise<void>;
  onDone: () => void;
}) {
  const [color, setColor] = useState('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const all = [
    ...snapshot.courses,
    ...(snapshot.enrolledCourses || []),
    ...workspace.courses.filter((c) => c.id.startsWith(`${snapshot.term.id}:`)),
  ];
  const unique = [...new Map(all.map((c) => [courseKey(snapshot.term.id, c), c])).values()];
  async function save(w: Workspace) {
    setBusy(true);
    setError('');
    try {
      await onChange(w);
      return true;
    } catch {
      setError('無法保存本機課表，請重試');
    } finally {
      setBusy(false);
    }
  }
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const start = String(fields.get('start')),
      end = String(fields.get('end'));
    if (!String(fields.get('title')).trim()) {
      setError('請填寫課程名稱');
      return;
    }
    if (end <= start) {
      setError('結束時間須晚於開始時間');
      return;
    }
    const id = `${snapshot.term.id}:${crypto.randomUUID()}`;
    const saved = await save({
      ...workspace,
      courses: [
        ...workspace.courses,
        {
          id,
          code: id,
          title: String(fields.get('title')).trim(),
          day: Number(fields.get('day')),
          start,
          end,
          room: String(fields.get('room')),
          teacher: '自訂',
          credits: 0,
          note: String(fields.get('note')),
          color: String(fields.get('color')),
        },
      ],
    });
    if (saved) onDone();
  }
  return (
    <>
      <p className="secondary">修改只影響本機課表，不會更改教務選課。刪除的校方課程可還原。</p>
      {unique.some((c) => workspace.edits[courseKey(snapshot.term.id, c)]?.hidden) && (
        <details>
          <summary>還原已刪除的校方課程</summary>
          {unique
            .filter((c) => workspace.edits[courseKey(snapshot.term.id, c)]?.hidden)
            .map((c) => (
              <button
                key={c.id}
                className="button full-width"
                disabled={busy}
                onClick={() =>
                  void save({
                    ...workspace,
                    edits: {
                      ...workspace.edits,
                      [courseKey(snapshot.term.id, c)]: {
                        ...workspace.edits[courseKey(snapshot.term.id, c)],
                        hidden: false,
                      },
                    },
                  })
                }
              >
                還原 {c.title}
              </button>
            ))}
        </details>
      )}

      <form className="event-form" onSubmit={add}>
        <label className="field">
          課程名稱
          <input name="title" required maxLength={100} />
        </label>
        <label className="field">
          星期
          <select name="day" aria-label="星期">
            {['日', '一', '二', '三', '四', '五', '六'].map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <div className="form-pair">
          <label className="field">
            開始時間
            <input name="start" type="time" required />
          </label>
          <label className="field">
            結束時間
            <input name="end" type="time" required />
          </label>
        </div>
        <label className="field">
          教室
          <input name="room" maxLength={100} />
        </label>
        <label className="field">
          備註
          <textarea name="note" maxLength={2000} />
        </label>
        <CourseColor name="color" value={color} onChange={setColor} />
        <button className="button button-primary" disabled={busy}>
          新增課程
        </button>
      </form>
      {busy && <progress aria-label="正在保存課表" />}
      <ErrorNotice message={error} />
    </>
  );
}

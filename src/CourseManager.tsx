import {ErrorNotice} from './design-system/Errors';
import { useState, type FormEvent } from 'react';
import type { AcademicSnapshot } from '../packages/contracts';
import { courseKey, type Workspace } from './platform/workspace-model';
export function CourseManager({
  snapshot,
  workspace,
  onChange,
}: {
  snapshot: AcademicSnapshot;
  workspace: Workspace;
  onChange: (w: Workspace) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const all = [
    ...snapshot.courses,
    ...(snapshot.enrolledCourses || []),
    ...workspace.courses.filter((c) => c.id.startsWith(`${snapshot.term.id}:`)),
  ];
  const unique = [
    ...new Map(all.map((c) => [courseKey(snapshot.term.id, c), c])).values(),
  ];
  async function save(w: Workspace) {
    setBusy(true);
    setError('');
    try {
      await onChange(w);
    } catch {
      setError('無法保存本機課表，請重試');
    } finally {
      setBusy(false);
    }
  }
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const start = String(fields.get('start')),
      end = String(fields.get('end'));
    if (end <= start) {
      setError('結束時間須晚於開始時間');
      return;
    }
    const id = `${snapshot.term.id}:${crypto.randomUUID()}`;
    await save({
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
  }
  return (
    <>
      <p className="secondary">
        修改只影響本機課表，不會更改教務選課。刪除的校方課程可還原。
      </p>
      <div className="local-course-list">
        {unique.map((course) => {
          const key = courseKey(snapshot.term.id, course),
            edit = workspace.edits[key] || {
              note: 'note' in course ? String(course.note) : '',
              color: 'color' in course ? String(course.color) : '#7ed8f3',
              hidden: false,
            };
          return (
            <form
              key={key}
              onSubmit={(event) => {
                event.preventDefault();
                const f = new FormData(event.currentTarget);
                void save({
                  ...workspace,
                  edits: {
                    ...workspace.edits,
                    [key]: {
                      ...edit,
                      note: String(f.get('note')),
                      color: String(f.get('color')),
                    },
                  },
                });
              }}
            >
              <h3>
                {course.title}
                {edit.hidden ? '（已刪除）' : ''}
              </h3>
              <label className="field">
                自訂備註
                <textarea
                  name="note"
                  key={edit.note}
                  defaultValue={edit.note}
                  maxLength={2000}
                />
              </label>
              <label className="field">
                課程顏色
                <input type="color" name="color" defaultValue={edit.color} />
              </label>
              <div className="local-actions">
                <button className="button" disabled={busy}>
                  儲存備註與顏色
                </button>
                <button
                  className="text-button"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void save({
                      ...workspace,
                      edits: {
                        ...workspace.edits,
                        [key]: { ...edit, hidden: !edit.hidden },
                      },
                    })
                  }
                >
                  {edit.hidden ? '還原課程' : '刪除課程'}
                </button>
              </div>
            </form>
          );
        })}
      </div>
      <h3>新增自訂課程</h3>
      <form className="event-form" onSubmit={add}>
        <label className="field">
          課程名稱
          <input name="title" required maxLength={100} />
        </label>
        <label className="field">
          星期
          <select name="day">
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
        <label className="field">
          顏色
          <input name="color" type="color" defaultValue="#7ed8f3" />
        </label>
        <button className="button button-primary" disabled={busy}>
          新增課程
        </button>
      </form>
      {busy && <progress aria-label="正在保存課表" />}
      <ErrorNotice message={error}/>
    </>
  );
}

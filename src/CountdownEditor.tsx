import { useState } from 'react';
import { Check } from 'lucide-react';
import type { CampusEvent } from '../packages/contracts';
import { EmptyState } from './design-system/components';
import { daysUntil } from './lib/model';
import { countdownSelection, type Preferences } from './lib/preferences';

export function CountdownEditor({
  upcoming,
  today,
  selected,
  primary,
  onSave,
}: {
  upcoming: CampusEvent[];
  today: string;
  selected: string[];
  primary: string;
  onSave: (selection: Pick<Preferences, 'countdowns' | 'primary'>) => void;
}) {
  const [draftCountdowns, setDraftCountdowns] = useState(() =>
    upcoming.filter((event) => selected.includes(event.id)).map((event) => event.id),
  );
  const [draftPrimary, setDraftPrimary] = useState(primary);
  return (
    <>
      <div className="modal-scroll-content">
        <p className="secondary">
          勾選首頁要顯示的日期，並選一個主要倒數。其他項目依日期排列，過期後自動隱藏。
        </p>
        {upcoming.length ? (
          <div className="countdown-choices">
            {upcoming.map((e) => (
              <div className="countdown-choice" key={e.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={draftCountdowns.includes(e.id)}
                    onChange={(event) => {
                      const ids = event.target.checked
                        ? [...draftCountdowns, e.id]
                        : draftCountdowns.filter((id) => id !== e.id);
                      setDraftCountdowns(ids);
                      if (!ids.includes(draftPrimary)) setDraftPrimary(ids[0] || '');
                    }}
                  />
                  <span>
                    {e.title}
                    <small>
                      {e.date} · {daysUntil(today, e.date)} 天
                    </small>
                  </span>
                </label>
                <button
                  className="text-button"
                  disabled={!draftCountdowns.includes(e.id)}
                  aria-label={`設為主要倒數：${e.title}`}
                  aria-pressed={
                    (draftCountdowns.includes(draftPrimary) ? draftPrimary : draftCountdowns[0]) ===
                    e.id
                  }
                  onClick={() => setDraftPrimary(e.id)}
                >
                  {(draftCountdowns.includes(draftPrimary) ? draftPrimary : draftCountdowns[0]) ===
                  e.id ? (
                    <>
                      <Check size={14} />
                      主要
                    </>
                  ) : (
                    '設為主要'
                  )}
                </button>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="目前沒有未來活動">到行事曆新增活動後即可選取。</EmptyState>
        )}
      </div>
      <div className="modal-footer">
        <button
          className="button button-primary full-width"
          onClick={() => {
            onSave(countdownSelection(draftCountdowns, draftPrimary, upcoming));
          }}
        >
          儲存倒數
        </button>
      </div>
    </>
  );
}

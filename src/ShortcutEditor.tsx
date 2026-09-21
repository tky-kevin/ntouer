import { useState } from 'react';
import { ArrowUp, ArrowDown } from 'lucide-react';
import { shortcuts, type Shortcut } from './lib/preferences';

export function ShortcutEditor({
  selected,
  onSave,
}: {
  selected: Shortcut[];
  onSave: (value: Shortcut[]) => void;
}) {
  const [draftShortcuts, setDraftShortcuts] = useState(() => [...selected]);
  function moveShortcut(index: number, offset: number) {
    setDraftShortcuts((previous) => {
      const copy = [...previous];
      [copy[index], copy[index + offset]] = [copy[index + offset], copy[index]];
      return copy;
    });
  }

  return (
    <>
      <p className="secondary">選擇最多 4 個入口，再調整顯示順序。</p>
      <div className="shortcut-choices">
        {shortcuts.map((s) => (
          <label key={s.id}>
            <input
              type="checkbox"
              checked={draftShortcuts.includes(s.id)}
              disabled={!draftShortcuts.includes(s.id) && draftShortcuts.length >= 4}
              onChange={(e) =>
                setDraftShortcuts((prev) =>
                  e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id),
                )
              }
            />
            {s.label}
          </label>
        ))}
      </div>
      <div className="reorder-list">
        {draftShortcuts.map((id, index) => (
          <div key={id}>
            <span className="data-label">0{index + 1}</span>
            <span>{shortcuts.find((s) => s.id === id)!.label}</span>
            <button
              className="icon-button"
              aria-label={`上移${shortcuts.find((s) => s.id === id)!.label}`}
              disabled={index === 0}
              onClick={() => moveShortcut(index, -1)}
            >
              <ArrowUp size={18} />
            </button>
            <button
              className="icon-button"
              aria-label={`下移${shortcuts.find((s) => s.id === id)!.label}`}
              disabled={index === draftShortcuts.length - 1}
              onClick={() => moveShortcut(index, 1)}
            >
              <ArrowDown size={18} />
            </button>
          </div>
        ))}
      </div>
      <button
        className="button button-primary full-width"
        onClick={() => {
          onSave(draftShortcuts);
        }}
      >
        儲存變更
      </button>
    </>
  );
}

import { useId, useState, type CSSProperties } from 'react';
import { Check } from 'lucide-react';
import { Panel } from './Surfaces';
import { ColorInput } from './ColorInput';
import { customTokens, isHex, themes, type Theme, type CustomPalette } from './palette';

export function PalettePicker({
  theme,
  custom,
  onSelect,
  onSave,
}: {
  theme: Theme;
  custom: CustomPalette;
  onSelect: (theme: Theme) => void;
  onSave: (palette: CustomPalette) => void;
}) {
  const [editing, setEditing] = useState(theme === 'custom');
  const fieldId = useId();
  const [draft, setDraft] = useState(custom);
  const valid = isHex(draft.canvas) && isHex(draft.accent);
  const tokens = customTokens(valid ? draft : custom);
  const previewStyle = Object.fromEntries(
    Object.entries(tokens).map(([key, value]) => [
      key === 'color-scheme' ? 'colorScheme' : `--${key}`,
      value,
    ]),
  ) as CSSProperties;
  return (
    <div className="palette-picker">
      <div className="theme-options">
        {themes.map((t) => (
          <button
            key={t.id}
            className={`theme-option ${theme === t.id ? 'selected' : ''}`}
            aria-pressed={theme === t.id}
            onClick={() => {
              onSelect(t.id);
              setEditing(false);
            }}
          >
            <span className="palette-strip" aria-hidden="true">
              <i style={{ background: t.canvas }} />
              <i style={{ background: t.color }} />
            </span>
            <span>{t.name}</span>
            {theme === t.id && <Check size={18} />}
          </button>
        ))}
      </div>
      <button
        className={`theme-option custom-choice ${theme === 'custom' ? 'selected' : ''}`}
        aria-expanded={editing}
        onClick={() => {
          setDraft(custom);
          setEditing(!editing);
        }}
      >
        <span className="palette-strip" aria-hidden="true">
          <i style={{ background: custom.canvas }} />
          <i style={{ background: customTokens(custom).accent }} />
        </span>
        <span>
          自訂調色盤<small>{theme === 'custom' ? '使用中' : '調整背景與強調色'}</small>
        </span>
        {theme === 'custom' && <Check size={18} />}
      </button>
      {editing && (
        <div className="custom-editor">
          <div className="color-fields">
            {(
              [
                { key: 'canvas', label: '背景色' },
                { key: 'accent', label: '強調色' },
              ] as const
            ).map(({ key, label }) => (
              <div key={key} className="field">
                <label htmlFor={`${fieldId}-${key}`}>{label}</label>
                <div className="color-control">
                  <ColorInput
                    aria-label={`選擇${label}`}
                    value={isHex(draft[key]) ? draft[key] : custom[key]}
                    onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                  />
                  <input
                    id={`${fieldId}-${key}`}
                    value={draft[key]}
                    spellCheck={false}
                    maxLength={7}
                    aria-invalid={!isHex(draft[key])}
                    aria-describedby={!valid ? `${fieldId}-error` : undefined}
                    onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                  />
                </div>
              </div>
            ))}
          </div>
          {!valid && (
            <p className="error-note" id={`${fieldId}-error`} role="status">
              請輸入完整色碼，例如 #80D8F7。
            </p>
          )}
          <Panel className="palette-preview" style={previewStyle} aria-label="自訂配色預覽">
            <span className="secondary">即時預覽</span>
            <div>
              <strong>56</strong>
              <span className="outline-type">DAYS</span>
            </div>
            <div className="palette-preview-row">
              <span>
                今日行程<small>09:10 · 微積分</small>
              </span>
              <span className="preview-action">主要操作</span>
            </div>
          </Panel>
          <p className="secondary">
            保留你選擇的強調色。文字與底色自動配對；彩色文字對比不足時，使用正文色。
          </p>
          <div className="palette-actions">
            <button
              className="button"
              onClick={() => {
                setDraft(custom);
                setEditing(false);
              }}
            >
              取消
            </button>
            <button
              className="button button-primary"
              disabled={!valid}
              onClick={() => {
                onSave({ ...draft });
                setEditing(false);
              }}
            >
              套用自訂配色
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

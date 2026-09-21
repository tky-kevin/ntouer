import { useErrorDialog } from './design-system/Errors';
import { useRef, useState } from 'react';
import { backupJSON, parseBackup, type Workspace } from './platform/workspace-model';
import { platform } from './platform';
import { forgetCredentials } from './platform/credentials';
import { readLocal } from './platform/local-db';
import { importBackup } from './lib/import-backup';
import { PREFERENCES_KEY } from './lib/preferences';
export function LocalDataTools({
  workspace,
  onImport,
  exportJSON,
}: {
  workspace: Workspace;
  onImport: (w: Workspace) => Promise<void>;
  exportJSON?: () => string;
}) {
  const report = useErrorDialog();
  const importing = useRef(false);
  const [pending, setPending] = useState<ReturnType<typeof parseBackup>>(),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  return (
    <>
      <p className="secondary">
        課表、成績、活動、自訂備註與配色保存在這個瀏覽器。JSON 不含帳密或登入憑證。
      </p>
      <div className="local-actions">
        <button
          className="button"
          disabled={busy}
          onClick={() => {
            try {
              const blob = new Blob(
                [
                  exportJSON
                    ? exportJSON()
                    : backupJSON(workspace, platform.preferences.get(PREFERENCES_KEY)),
                ],
                { type: 'application/json' },
              );
              const url = URL.createObjectURL(blob),
                link = document.createElement('a');
              link.href = url;
              link.download = `ntouer-${new Date().toISOString().slice(0, 10)}.json`;
              link.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
              setMessage('已匯出 JSON');
            } catch {
              report('匯出失敗，請確認儲存權限');
            }
          }}
        >
          匯出 JSON
        </button>
        <label className="field">
          匯入 JSON
          <input
            type="file"
            accept="application/json,.json"
            disabled={busy}
            onChange={async (event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (!file) return;
              setBusy(true);
              setPending(undefined);
              try {
                if (file.size > 5 * 1024 * 1024) throw Error('檔案超過 5 MB');
                const backup = parseBackup(await file.text());
                // Bind confirmation to the target record as it existed at preview time.
                await readLocal(`workspace:${backup.workspace.owner}`);
                setPending(backup);
                setMessage('請確認下方內容，再取代本機資料');
              } catch (e) {
                report(e);
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
      </div>
      {pending && (
        <section>
          <h3>匯入預覽</h3>
          <p>
            {pending.workspace.snapshot?.term.id || '未同步學期'} ·{' '}
            {pending.workspace.snapshot?.courses.length || 0} 個教務時段 ·{' '}
            {pending.workspace.courses.length} 個自訂時段 · {pending.workspace.events.length}{' '}
            個個人活動
          </p>
          <p className="secondary">
            取代備份所屬帳號的本機資料與目前設定；其他帳號的本機資料不變。可先匯出備份。
          </p>
          <button
            className="button button-primary"
            disabled={busy}
            onClick={async () => {
              if (importing.current) return;
              importing.current = true;
              setBusy(true);
              try {
                await importBackup(pending, {
                  preferences: platform.preferences,
                  saveWorkspace: onImport,
                });
                window.location.reload();
              } catch (error) {
                report(error);
              } finally {
                importing.current = false;
                setBusy(false);
              }
            }}
          >
            確認取代並重新載入
          </button>
          <button className="text-button" disabled={busy} onClick={() => setPending(undefined)}>
            取消匯入
          </button>
        </section>
      )}
      <button
        className="text-button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await forgetCredentials();
            setMessage('已移除本機保存的帳密');
          } catch (error) {
            report(error);
          } finally {
            setBusy(false);
          }
        }}
      >
        移除已儲存的帳密
      </button>
      {busy && <progress aria-label="處理本機資料" />}
      {message && <p role="status">{message}</p>}
    </>
  );
}

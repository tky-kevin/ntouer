import { SignalProgress } from './design-system/Surfaces';
import { useState } from 'react';
import { Modal, ModalPresence } from './design-system/components';
import { useErrorDialog } from './design-system/Errors';

export function DeleteLocalData({
  open,
  onClose,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  onDelete: () => Promise<void>;
}) {
  const [deleting, setDeleting] = useState(false);
  const reportError = useErrorDialog();
  return (
    <>
      <ModalPresence>
        {open && (
          <Modal
            title="刪除本機資料？"
            onClose={() => {
              if (!deleting) onClose();
            }}
          >
            <p>
              將登出並刪除這個瀏覽器的所有課表、成績、活動、備註、設定及已儲存帳密。其他裝置不受影響。
            </p>
            <p className="secondary">這個操作無法復原，建議先匯出 JSON 備份。</p>
            <button
              className="button full-width danger-button"
              disabled={deleting}
              onClick={async () => {
                setDeleting(true);
                try {
                  await onDelete();
                } catch (e) {
                  reportError(e);
                } finally {
                  setDeleting(false);
                }
              }}
            >
              {deleting ? '正在刪除…' : '確認刪除本機資料'}
            </button>
            {deleting && <SignalProgress label="正在刪除本機資料" />}
          </Modal>
        )}
      </ModalPresence>
    </>
  );
}

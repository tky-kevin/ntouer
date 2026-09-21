import { ArrowUpRight, Palette } from 'lucide-react';
import { PalettePicker } from './design-system/PalettePicker';
import type { Theme, CustomPalette } from './design-system/palette';
import { ErrorNotice } from './design-system/Errors';
import { AsyncStatus, type Operation } from './design-system/AsyncStatus';
import { DeleteLocalData } from './DeleteLocalData';
import { useState, type ComponentProps } from 'react';
import { Modal, ModalPresence } from './design-system/components';

export function SettingsDialog({
  open,
  onClose,
  onDeleteLocal,
  ...props
}: Omit<ComponentProps<typeof SettingsPanel>, 'onRequestDelete'> & {
  open: boolean;
  onClose: () => void;
  onDeleteLocal: () => Promise<void>;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <>
      <ModalPresence>
        {open && (
          <Modal title="設定" onClose={onClose}>
            <SettingsPanel {...props} onRequestDelete={() => setConfirmDelete(true)} />
          </Modal>
        )}
      </ModalPresence>
      <DeleteLocalData
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onDelete={onDeleteLocal}
      />
    </>
  );
}

function SettingsPanel({
  theme,
  custom,
  onTheme,
  onCustom,
  demo,
  today,
  onDate,
  authenticated,
  calendarAvailable,
  storageFailed,
  syncing,
  operation,
  onLogin,
  onLogout,
  onRequestDelete,
  onLocalData,
  onSystem,
}: {
  theme: Theme;
  custom: CustomPalette;
  onTheme: (theme: Theme) => void;
  onCustom: (custom: CustomPalette) => void;
  demo: boolean;
  today: string;
  onDate: (date: string) => void;
  authenticated: boolean;
  calendarAvailable: boolean;
  storageFailed: boolean;
  syncing: boolean;
  operation: Operation;
  onLogin: () => void;
  onLogout: () => Promise<void>;
  onRequestDelete: () => void;
  onLocalData: () => void;
  onSystem: () => void;
}) {
  return (
    <>
      <p className="secondary">外觀與預覽</p>
      <button className="button full-width" onClick={onLocalData}>
        本機資料與匯入／匯出
      </button>
      <h3 className="modal-subheading">調色盤</h3>
      <PalettePicker theme={theme} custom={custom} onSelect={onTheme} onSave={onCustom} />
      {demo && (
        <>
          <h3 className="modal-subheading">示範日期</h3>
          <label className="field">
            切換日期探索行程
            <input
              type="date"
              aria-label="示範日期"
              value={today}
              min="2026-01-01"
              max="2027-12-31"
              onChange={(e) => onDate(e.target.value)}
            />
          </label>
        </>
      )}
      <p className="secondary">
        {demo
          ? '目前為模擬模式，未連接教務系統。'
          : authenticated
            ? '已登入教務系統。'
            : '未登入；本機功能仍可使用。'}{' '}
        {calendarAvailable
          ? '已套用校方上課週次與公告停課日；臨時異動請依通知。'
          : '課程依週次重複，尚未套用校曆。'}
      </p>
      <button className="button full-width" onClick={onSystem}>
        <Palette size={18} />
        查看設計系統
        <ArrowUpRight size={16} />
      </button>
      <ErrorNotice message={storageFailed ? '瀏覽器無法保存設定，本次操作仍可使用。' : ''} />
      <button
        className="button full-width"
        disabled={syncing}
        onClick={() => {
          if (authenticated) void onLogout();
          else {
            onLogin();
          }
        }}
      >
        {syncing && operation === 'logout' ? '正在登出…' : authenticated ? '登出' : '登入教務帳號'}
      </button>
      {syncing && operation === 'logout' && <AsyncStatus operation="logout" />}
      <button
        className="button full-width danger-button"
        disabled={syncing}
        onClick={onRequestDelete}
      >
        刪除本機資料
      </button>
      <p className="footnote">
        外觀、倒數選擇及常用入口儲存於此瀏覽器；個人活動與課表自訂內容儲存在本機。
      </p>
    </>
  );
}

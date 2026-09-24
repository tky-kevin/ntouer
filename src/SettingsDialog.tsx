import { Disclosure } from './design-system/Disclosure';
import { RefreshCw } from 'lucide-react';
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
  storageFailed,
  syncing,
  operation,
  onLogin,
  onLogout,
  onRefresh,
  onRequestDelete,
  onLocalData,
  onAddCourse,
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
  storageFailed: boolean;
  syncing: boolean;
  operation: Operation;
  onLogin: () => void;
  onLogout: () => Promise<void>;
  onRefresh: () => void;
  onRequestDelete: () => void;
  onLocalData: () => void;
  onAddCourse: () => void;
  onSystem: () => void;
}) {
  return (
    <>
      {!demo && (
        <button
          className="button button-primary full-width"
          aria-label="更新資料"
          disabled={syncing}
          onClick={onRefresh}
        >
          <RefreshCw size={18} className={syncing ? 'loading-spinner' : ''} />
          {syncing ? '更新中…' : '更新資料'}
        </button>
      )}
      <button className="button full-width" onClick={onLocalData}>
        本機資料與匯入／匯出
      </button>
      <button className="button full-width" onClick={onAddCourse}>
        新增自訂課程
      </button>
      <Disclosure title="外觀配色">
        <PalettePicker theme={theme} custom={custom} onSelect={onTheme} onSave={onCustom} />
      </Disclosure>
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
      <p className="secondary">{demo ? '模擬資料' : authenticated ? '已登入教務系統' : '未登入'}</p>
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
      <Disclosure title="資料保存說明">
        <p className="secondary">資料保存在此瀏覽器；清除前可先匯出備份。</p>
      </Disclosure>
    </>
  );
}

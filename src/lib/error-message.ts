import { ApiClientError } from '../../packages/api-client/index.ts';
import { LocalDataConflictError } from '../platform/local-conflict.ts';
import { BackupImportRecoveryError } from './import-backup.ts';
import { WorkspaceWriteError } from '../platform/workspace-write.ts';
export type ErrorMessage = { message: string; code: string; requestId?: string; status?: number };
const guidance: Record<string, string> = {
  SERVICE_BUSY: '服務忙碌中，請稍後重試。已保存的本機資料仍可使用。',
  LOGIN_IP_RATE_LIMIT: '登入次數較多，請等候一分鐘後再試。',
  LOGIN_ACCOUNT_RATE_LIMIT: '登入次數較多，請等候一分鐘後再試。',
  SYNC_ALREADY_RUNNING: '這個帳號有資料正在同步，請等候同步結束後再試。',
  UNAUTHORIZED: '登入已過期。需要更新教務資料時，請重新登入；本機資料仍可使用。',
  LOGIN_REJECTED: '登入未成功，請確認學號與密碼後重試。',
  RATE_LIMITED: '操作較頻繁，請稍等一會再試。',
  FORBIDDEN: '這次操作未通過驗證，請重新整理頁面後再試。',
  API_UNAVAILABLE: '服務暫時無法使用，請稍後再試；本機資料仍可使用。',
  API_RESPONSE_INVALID: '收到的資料無法讀取，請稍後更新資料。若持續發生，請提供下方錯誤資訊。',
  NETWORK_UNAVAILABLE: '無法連線，請確認 Wi-Fi 或行動網路後再試。',
  REQUEST_TIMEOUT: '等待回應逾時，請稍後重試；不需要刪除本機資料。',
};
export function errorMessage(error: unknown): ErrorMessage {
  if (error instanceof WorkspaceWriteError)
    return { message: error.message, code: 'WORKSPACE_WRITE_REJECTED' };
  if (error instanceof BackupImportRecoveryError)
    return { message: error.message, code: 'BACKUP_IMPORT_RECOVERY_FAILED' };
  if (error instanceof LocalDataConflictError)
    return { message: error.message, code: 'LOCAL_DATA_CONFLICT' };
  if (error instanceof DOMException && error.name === 'QuotaExceededError')
    return {
      message: '本機儲存空間不足，資料未保存。請釋放空間後重試。',
      code: 'LOCAL_STORAGE_FULL',
    };
  if (error instanceof ApiClientError)
    return {
      message:
        guidance[error.diagnosticCode || error.code] || guidance[error.code] || error.message,
      code: error.diagnosticCode || error.code,
      status: error.status,
      requestId: error.requestId,
    };
  if (error instanceof SyntaxError)
    return {
      message: '檔案無法讀取，請選擇由 NTOUer 匯出的 JSON 備份。',
      code: 'BACKUP_INVALID_JSON',
    };
  const message = typeof error === 'string' ? error : error instanceof Error ? error.message : '';
  // Do not expose browser exception bodies or native implementation details.
  if (!/[\u3400-\u9fff]/.test(message))
    return {
      message: '操作未完成，請重新嘗試。若持續發生，請提供下方錯誤資訊。',
      code: 'LOCAL_OPERATION_FAILED',
    };
  return {
    message,
    code: /帳密|裝置驗證|裝置保護/.test(message)
      ? 'CREDENTIAL_OPERATION_FAILED'
      : /匯入|備份|格式|檔案/.test(message)
        ? 'BACKUP_INVALID'
        : /保存|儲存|本機資料/.test(message)
          ? 'LOCAL_STORAGE_FAILED'
          : 'ACTION_FAILED',
  };
}

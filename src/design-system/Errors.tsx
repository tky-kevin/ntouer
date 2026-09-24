import { Disclosure } from './Disclosure';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { errorMessage, type ErrorMessage } from '../lib/error-message';
import { Modal, ModalPresence } from './components';
const Context = createContext<(message: unknown) => void>(() => {});
export const useErrorDialog = () => useContext(Context);
export function ErrorDialogs({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<ErrorMessage[][]>([]);
  const report = useCallback((error: unknown) => {
    if (!error) return;
    const messages = (Array.isArray(error) ? error : [error]).map(errorMessage);
    const unique = messages.filter(
      (m, i) => messages.findIndex((x) => x.code === m.code && x.requestId === m.requestId) === i,
    );
    if (!unique.length) return;
    setQueue((q) =>
      q.some((group) => JSON.stringify(group) === JSON.stringify(unique)) ? q : [...q, unique],
    );
  }, []);
  const close = () => setQueue((q) => q.slice(1));
  return (
    <Context.Provider value={report}>
      {children}
      <ModalPresence>
        {!!queue.length && (
          <Modal title="無法完成操作" onClose={close}>
            <div role="alert">
              {[...new Set(queue[0].map((e) => e.message))].map((message) => (
                <p key={message}>{message}</p>
              ))}
            </div>
            <Disclosure className="error-diagnostics" title="錯誤資訊">
              {queue[0].map((error, i) => (
                <div key={i}>
                  <p>
                    狀態：{error.code}
                    {error.status ? ` · HTTP ${error.status}` : ''}
                  </p>
                  {error.requestId && <p>查詢編號：{error.requestId}</p>}
                </div>
              ))}
            </Disclosure>
            <button className="button button-primary full-width" onClick={close}>
              知道了
            </button>
          </Modal>
        )}
      </ModalPresence>
    </Context.Provider>
  );
}
export function ErrorNotice({ message }: { message: string }) {
  const report = useErrorDialog();
  useEffect(() => {
    if (message) report(message);
  }, [message, report]);
  return null;
}

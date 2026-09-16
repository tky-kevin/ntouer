import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { errorMessage, type ErrorMessage } from "../lib/error-message";
import { Modal, ModalPresence } from "./components";
const Context = createContext<(message: unknown) => void>(() => {});
export const useErrorDialog = () => useContext(Context);
export function ErrorDialogs({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<ErrorMessage[]>([]);
  const report = useCallback((error: unknown) => {
    if (!error) return;
    const message=errorMessage(error);
    setQueue((q) => q.some(x=>x.message===message.message&&x.requestId===message.requestId)?q:[...q,message]);
  }, []);
  const close = () => setQueue((q) => q.slice(1));
  return (
    <Context.Provider value={report}>
      {children}
      <ModalPresence>
        {!!queue.length && (
          <Modal title="無法完成操作" onClose={close}>
            <p role="alert">{queue[0].message}</p><details className="error-diagnostics"><summary>錯誤資訊</summary><p>狀態：{queue[0].code}{queue[0].status ? ` · HTTP ${queue[0].status}` : ''}</p>{queue[0].requestId&&<p>查詢編號：{queue[0].requestId}</p>}</details>
            <button
              className="button button-primary full-width"
              onClick={close}
            >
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

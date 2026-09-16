import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Modal, ModalPresence } from "./components";
const Context = createContext<(message: string) => void>(() => {});
export const useErrorDialog = () => useContext(Context);
export function ErrorDialogs({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<string[]>([]);
  const report = useCallback((message: string) => {
    if (message) setQueue((q) => (q.includes(message) ? q : [...q, message]));
  }, []);
  const close = () => setQueue((q) => q.slice(1));
  return (
    <Context.Provider value={report}>
      {children}
      <ModalPresence>
        {!!queue.length && (
          <Modal title="無法完成操作" onClose={close}>
            <p role="alert">{queue[0]}</p>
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

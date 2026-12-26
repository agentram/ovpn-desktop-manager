import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { Server } from "../api";
import type { Job } from "./api";
import { errorMessage, messages } from "./strings";
import type { Language } from "./strings";
import { diagnosticCode } from "./operator";
import { FailureDetail } from "./CopyDialog";
import { OperationProgress } from "./OperationStatus";
import { OperationFailure } from "./useOperation";

/** The frame of a dialog for one task: a title, one column and the buttons at the bottom. */
export function TaskDialog({
  title,
  language,
  servers,
  server,
  onServer,
  busy,
  job,
  error,
  onClose,
  onSubmit,
  actions,
  children,
}: {
  title: string;
  language: Language;
  /** Servers to choose from when the task is about one server. */
  servers?: Server[];
  server?: string;
  onServer?: (name: string) => void;
  busy: boolean;
  job?: Job | null;
  error: unknown;
  onClose: () => void;
  onSubmit?: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const t = messages(language);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    return () => ref.current?.close();
  }, []);
  return (
    <dialog ref={ref} className="desk-dialog" aria-labelledby="desk-task-title" onCancel={(event) => {
      event.preventDefault();
      onClose();
    }}>
      <header>
        <div>
          {server && <small>{server}</small>}
          <h2 id="desk-task-title">{title}</h2>
        </div>
        <button className="icon-button" aria-label={t.close} onClick={onClose}>×</button>
      </header>
      <form onSubmit={(event) => {
        event.preventDefault();
        onSubmit?.();
      }}>
        <div className="desk-form">
          {servers && onServer && (
            <label>
              {t.server}
              <select value={server ?? ""} disabled={busy} onChange={(event) => onServer(event.target.value)}>
                <option value="">{t.choose}</option>
                {servers.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
              </select>
            </label>
          )}
          {error !== null && (
            <div className="desk-alert danger" role="alert">
              <p>{errorMessage(error, language)}</p>
              <FailureDetail
                code={diagnosticCode(error)}
                detail={error instanceof OperationFailure ? error.text : undefined}
                label={t.details}
              />
            </div>
          )}
          {children}
          {busy && (job ? <OperationProgress job={job} entries={undefined} language={language} /> : <progress aria-label={t.preparing} />)}
        </div>
        <footer>
          <button type="button" className="button" onClick={onClose}>{t.close}</button>
          {actions}
        </footer>
      </form>
    </dialog>
  );
}

import { useEffect, useRef, useState } from "react";
import { copies, onRestoreRunning } from "./api";
import type { RestoreResult } from "./api";
import { copiesCopy, errorMessage, fill, messages } from "./strings";
import type { Language } from "./strings";
import { restoreTodo } from "./copyModel";
import { diagnosticCode } from "./operator";
import { FailureDetail } from "./CopyDialog";
import { PathField } from "./PathField";

const todoKey = { sshKey: "todoSshKey", sshAgent: "todoSshAgent", hostKey: "todoHostKey", routing: "todoRouting", secretKey: "todoSecretKey" } as const;

/** Puts a copy on a computer without servers. */
export function RestoreDialog({
  language,
  onClose,
  onRestored,
  onUsers,
}: {
  language: Language;
  onClose: () => void;
  onRestored: () => void;
  onUsers: () => void;
}) {
  const c = copiesCopy(language);
  const t = messages(language);
  const ref = useRef<HTMLDialogElement>(null);
  const [file, setFile] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: unknown; detail?: string } | null>(null);
  const [result, setResult] = useState<RestoreResult | null>(null);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
    return () => ref.current?.close();
  }, []);
  // The person wants to close Desk, and it waits for the end of the restore.
  useEffect(() => onRestoreRunning(() => setClosing(true)), []);
  async function restore() {
    setBusy(true);
    setClosing(false);
    setError(null);
    try {
      const next = await copies.restore(file, password);
      if (next.code) {
        setError({ code: new Error(next.code), detail: next.detail });
        // The workspace can be here all the same.
        if (next.code === "RESTORE_RESULT_UNKNOWN") onRestored();
      } else {
        setResult(next);
        setPassword("");
        onRestored();
      }
    } catch (failure) {
      setError({ code: failure });
    } finally {
      setBusy(false);
    }
  }
  const todo = (result?.todo ?? []).map(restoreTodo);
  return (
    <dialog
      ref={ref}
      className="desk-dialog desk-copy"
      aria-labelledby="desk-restore-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header>
        <h2 id="desk-restore-title">{result ? c.restored : c.restore}</h2>
        <button className="icon-button" aria-label={t.close} disabled={busy} onClick={onClose}>×</button>
      </header>
      {result ? (
        <>
          <div className="desk-form" role="status">
            <p className="desk-alert ok">{fill(c.restoredDetail, { servers: result.servers, users: result.users })}</p>
            <section>
              <h3>{c.todo}</h3>
              {todo.length ? (
                <ul className="desk-copy-todo">
                  {todo.map((item) => (
                    <li key={item.text}>
                      {item.kind ? fill(c[todoKey[item.kind]], { server: item.server ?? "", path: item.path ?? "" }) : item.text}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{c.todoNothing}</p>
              )}
            </section>
            <section>
              <h3>{c.compare}</h3>
              <p>{c.compareDetail}</p>
              {result.deliveryHeld && <p>{c.subscriptionsWait}</p>}
            </section>
            <p>{c.oneComputer}</p>
            {(todo.length > 0 || result.previous) && (
              <details>
                <summary>{t.details}</summary>
                {todo.map((item) => <p key={item.text}>{item.text}</p>)}
                {result.previous && <p>{fill(c.previous, { path: result.previous })}</p>}
              </details>
            )}
          </div>
          <footer>
            <button className="button" onClick={onClose}>{t.close}</button>
            <button className="button primary" onClick={onUsers}>{c.openUsers}</button>
          </footer>
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void restore();
          }}
        >
          <div className="desk-form">
            <p>{c.restoreIntro}</p>
            {error && (
              <div className="desk-alert danger" role="alert">
                <p>{errorMessage(error.code, language)}</p>
                <FailureDetail code={diagnosticCode(error.code)} detail={error.detail} label={t.details} />
              </div>
            )}
            {busy ? (
              <div role="status">
                <p><strong>{c.restoring}</strong></p>
                <progress aria-label={c.restoring} />
                {closing ? <p className="desk-alert warn" role="alert">{c.restoreNotStopped}</p> : <p>{c.restoringHint}</p>}
              </div>
            ) : (
              <>
                <PathField
                  label={c.restoreFile}
                  hint={c.restoreFileHint}
                  choose={c.choose}
                  unavailable={c.dialogUnavailable}
                  value={file}
                  onChange={setFile}
                  onChoose={() => copies.chooseFile(c.restoreFile)}
                />
                <label>
                  {c.restorePassword}
                  <input
                    type="password"
                    autoComplete="off"
                    value={password}
                    required
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </label>
              </>
            )}
          </div>
          <footer>
            <button type="button" className="button" disabled={busy} onClick={onClose}>{t.cancel}</button>
            <button className="button primary" disabled={busy || !file || !password}>{c.restoreRun}</button>
          </footer>
        </form>
      )}
    </dialog>
  );
}

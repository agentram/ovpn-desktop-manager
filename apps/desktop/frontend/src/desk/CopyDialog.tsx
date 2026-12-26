import { useEffect, useRef, useState } from "react";
import { copies } from "./api";
import type { CopyResult, CopySettings, CopyStatus } from "./api";
import { copiesCopy, errorMessage, fill, messages } from "./strings";
import type { Language } from "./strings";
import { copyAge, passwordProblem } from "./copyModel";
import { timestamp } from "./model";
import { diagnosticCode } from "./operator";
import { PathField } from "./PathField";

const periods = ["off", "daily", "weekly", "monthly"] as const;
const periodKey = { off: "everyOff", daily: "everyDaily", weekly: "everyWeekly", monthly: "everyMonthly" } as const;

/** Where the last copy is, one button for a new one, and the choices behind it. */
export function CopyDialog({
  status,
  language,
  onClose,
  onChanged,
}: {
  status: CopyStatus;
  language: Language;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const c = copiesCopy(language);
  const t = messages(language);
  const ref = useRef<HTMLDialogElement>(null);
  const [settings, setSettings] = useState<CopySettings>(status.settings);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [remember, setRemember] = useState(true);
  const [keychain, setKeychain] = useState<boolean | null>(null);
  // With a saved password a copy needs no form; the form then only changes the choices.
  const [retype, setRetype] = useState(!status.remembered);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [savedFolder, setSavedFolder] = useState(false);
  const [error, setError] = useState<{ code: unknown; detail?: string } | null>(null);
  const [result, setResult] = useState<CopyResult | null>(null);
  useEffect(() => {
    ref.current?.showModal();
    copies.keychain().then(setKeychain).catch(() => setKeychain(false));
    return () => ref.current?.close();
  }, []);
  useEffect(() => {
    // The first choice of a period is weekly: most people do not think of copies again.
    if (keychain && !status.remembered && !status.settings.folder)
      setSettings((old) => ({ ...old, every: "weekly" }));
  }, [keychain]);
  const problem = retype ? passwordProblem(password, again) : null;
  const saves = retype ? remember && keychain === true : true;
  const set = (change: Partial<CopySettings>) => {
    setSaved(false);
    setSettings((old) => ({ ...old, ...change }));
  };
  async function work(task: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await task();
    } catch (failure) {
      setError({ code: failure });
    } finally {
      await onChanged();
      setBusy(false);
    }
  }
  const make = (choice: CopySettings, secret: string) =>
    work(async () => {
      setResult(null);
      const next = await copies.make({ ...choice, every: saves ? choice.every : "off" }, secret, saves);
      if (next.code) {
        setError({ code: new Error(next.code), detail: next.detail });
        if (next.code === "COPY_PASSWORD_NEEDED") setRetype(true);
        return;
      }
      setResult(next);
      setPassword("");
      setAgain("");
      setRetype(secret ? !saves || next.keychainFailed : false);
    });
  const save = () =>
    work(async () => {
      const moved = settings.folder.trim() !== status.settings.folder;
      await copies.configure(settings);
      setSaved(true);
      setSavedFolder(moved && settings.every !== "off");
    });
  const forget = () =>
    work(async () => {
      await copies.forget();
      setRetype(true);
      set({ every: "off" });
    });
  const choices = (
    <>
      <PathField
        label={c.folder}
        hint={`${c.folderHint} ${fill(c.folderKeeps, { n: settings.keep || "…" })}`}
        choose={c.choose}
        unavailable={c.dialogUnavailable}
        value={settings.folder}
        onChange={(folder) => set({ folder })}
        onChoose={() => copies.chooseFolder(c.folder)}
      />
      {retype && (
        <>
          <p className="desk-alert desk-copy-warning">{c.passwordWarning}</p>
          <label>
            {c.password}
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              required
              aria-describedby="desk-copy-password-hint"
              onChange={(event) => setPassword(event.target.value)}
            />
            <small id="desk-copy-password-hint">{password && problem === "short" ? c.passwordShort : c.passwordHint}</small>
          </label>
          <label>
            {c.passwordAgain}
            <input
              type="password"
              autoComplete="new-password"
              value={again}
              required
              onChange={(event) => setAgain(event.target.value)}
            />
            {again && problem === "different" && <small className="desk-field-problem" role="status">{c.passwordDifferent}</small>}
          </label>
          {keychain ? (
            <div>
              <label className="desk-check">
                <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
                {c.remember}
              </label>
              <small className="desk-check-hint">{c.rememberHint}</small>
            </div>
          ) : (
            keychain === false && <p>{c.noKeychain}</p>
          )}
        </>
      )}
      {saves && (
        <label>
          {c.automatic}
          <select value={settings.every} onChange={(event) => set({ every: event.target.value as CopySettings["every"] })}>
            {periods.map((period) => (
              <option key={period} value={period}>{c[periodKey[period]]}</option>
            ))}
          </select>
        </label>
      )}
      <details>
        <summary>{t.advanced}</summary>
        <div className="desk-form advanced-fields">
          <label>
            {c.keep}
            <input
              type="number"
              min="1"
              max="100"
              step="1"
              required
              value={settings.keep || ""}
              onChange={(event) => set({ keep: Number(event.target.value) })}
            />
            <small>{c.keepHint}</small>
          </label>
          <div>
            <label className="desk-check">
              <input type="checkbox" checked={settings.withKeys} onChange={(event) => set({ withKeys: event.target.checked })} />
              {c.withKeys}
            </label>
            <small className="desk-check-hint">{c.withKeysHint}</small>
          </div>
        </div>
      </details>
    </>
  );
  return (
    <dialog
      ref={ref}
      className="desk-dialog desk-copy"
      aria-labelledby="desk-copy-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header>
        <h2 id="desk-copy-title">{c.title}</h2>
        <button className="icon-button" aria-label={t.close} disabled={busy} onClick={onClose}>×</button>
      </header>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (retype) void make(settings, password);
          else void save();
        }}
      >
        <div className="desk-form">
          <p>{c.intro}</p>
          <dl className="desk-copy-state">
            <div>
              <dt>{c.last}</dt>
              <dd>
                {status.lastAt ? (
                  <><strong>{copyAge(status.lastAt, language)}</strong> <small>{timestamp(status.lastAt)}</small></>
                ) : (
                  <strong>{status.lastUnknown ? c.clockWrong : c.never}</strong>
                )}
              </dd>
            </div>
            {status.lastFile && (
              <div>
                <dt>{c.file}</dt>
                <dd><code>{status.lastFile}</code></dd>
              </div>
            )}
            <div>
              <dt>{c.automatic}</dt>
              <dd>
                {c[periodKey[status.settings.every]]}
                {status.settings.every !== "off" && <small> · {fill(c.keepsLast, { n: status.settings.keep })}</small>}
              </dd>
            </div>
          </dl>
          {!busy && status.settingsUnreadable && <p className="desk-alert warn" role="status">{c.settingsUnreadable}</p>}
          {!busy && status.oldPassword && (
            <div className="desk-alert warn" role="status">
              <p>{c.oldPassword}</p>
              <button type="button" className="button" onClick={() => void forget()}>{c.removeOldPassword}</button>
            </div>
          )}
          {!busy && !result && status.settings.folder && status.folderMissing && (
            <p className="desk-alert" role="status">
              {c.folderMissing} {status.settings.every !== "off" && c.folderMissingAuto}
            </p>
          )}
          {!busy && !result && status.failure && !status.folderMissing && status.failure.code !== "COPY_FOLDER_MISSING" && (
            <div className="desk-alert warn" role="status">
              <p><strong>{c.failed}</strong> · {timestamp(status.failure.at)}</p>
              <p>{errorMessage(new Error(status.failure.code), language)} {c.failedNext}</p>
              <FailureDetail code={status.failure.code} detail={status.failure.detail} label={t.details} />
            </div>
          )}
          {error && (
            <div className="desk-alert danger" role="alert">
              <p>{errorMessage(error.code, language)}</p>
              <FailureDetail code={diagnosticCode(error.code)} detail={error.detail} label={t.details} />
            </div>
          )}
          {busy && (
            <div role="status">
              <p><strong>{c.making}</strong></p>
              <progress aria-label={c.making} />
              <p>{c.makingHint}</p>
            </div>
          )}
          {result && !busy && (
            <div className="desk-alert ok" role="status">
              <p><strong>{c.done}</strong></p>
              <p>{fill(c.doneDetail, { servers: result.servers, users: result.users, size: result.size ?? "" })}</p>
              {result.keychainFailed && <p>{c.keychainFailed}</p>}
              {[...(result.warnings ?? [])].map((line) => <p key={line}>{line}</p>)}
              {!!result.missing?.length && (
                <>
                  <p><strong>{c.missing}</strong></p>
                  <ul>{result.missing.map((line) => <li key={line}>{line}</li>)}</ul>
                </>
              )}
            </div>
          )}
          {!busy && !result && !retype && (
            <button type="button" className="button primary desk-copy-now" onClick={() => void make(status.settings, "")}>
              {c.makeNow}
            </button>
          )}
          {!busy && !(result && retype) && (
            retype ? choices : (
              <details>
                <summary>{c.settings}</summary>
                <div className="desk-form advanced-fields">
                  {choices}
                  <div className="desk-copy-actions">
                    <button className="button">{saved ? c.saved : c.save}</button>
                    <button type="button" className="text-button" onClick={() => setRetype(true)}>{c.newPassword}</button>
                    <button type="button" className="text-button" onClick={() => void forget()}>{c.forget}</button>
                  </div>
                  {saved && savedFolder && <p className="desk-alert ok" role="status">{c.savedNewFolder}</p>}
                  <small>{c.forgetHint}</small>
                </div>
              </details>
            )
          )}
        </div>
        <footer>
          <button type="button" className={`button ${result ? "primary" : ""}`} disabled={busy} onClick={onClose}>{t.close}</button>
          {retype && !result && (
            <button className="button primary" disabled={busy || problem !== null || keychain === null}>{c.make}</button>
          )}
        </footer>
      </form>
    </dialog>
  );
}

/** The code for a search and the words of Core, which are in English. */
export function FailureDetail({ code, detail, label }: { code?: string; detail?: string; label: string }) {
  if (!code && !detail) return null;
  return (
    <details>
      <summary>{label}</summary>
      {detail && <p>{detail}</p>}
      {code && <code>{code}</code>}
    </details>
  );
}

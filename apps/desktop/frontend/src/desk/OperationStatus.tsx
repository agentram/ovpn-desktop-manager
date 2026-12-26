import { useEffect, useRef, useState } from "react";
import { useNow } from "./useOperationLog";
import type { ObservationJob } from "../api";
import type { Job, Result } from "./api";
import { toolJobLabel, toolJobState } from "./toolModel";
import { actionName, fill, messages, operationLabel, profileName, operatorCopy } from "./strings";
import type { Language } from "./strings";
import { activeOperation, checkLabels, diagnosticChecks, operationProgress, profileRows } from "./operator";
import { elapsed, jobDuration, jobFraction } from "./operationLog";
import type { LogEntry } from "./operationLog";
import { phaseLine } from "./phase";
import { ProfileCheckTable } from "./ProfileCheckTable";
import { profileChecks } from "./profileModel";

export function progressStepLabel(job: Job, step: Job["steps"][number], language: Language) {
  if (!activeOperation(job) && step.state === "queued") return operatorCopy(language).notStarted;
  if (!activeOperation(job) && ["backing_up", "applying", "running"].includes(step.state))
    return messages(language).recover;
  return step.state === "applying"
    ? operatorCopy(language).processing
    : operationLabel(step.state, language, step.code);
}

export function JobProgress({
  job,
  language,
  showState = true,
  now: given,
}: {
  job: Job;
  language: Language;
  showState?: boolean;
  now?: number;
}) {
  const t = operatorCopy(language);
  const { finished, total, current } = operationProgress(job);
  const active = activeOperation(job);
  // Its own clock where the caller has none (Activity, the server wizard), so times tick.
  const ticking = useNow(active && given === undefined);
  const now = given ?? ticking;
  const phase = phaseLine(job, language, now);
  return (
    <div className="desk-job-progress">
      <div>
        {showState && <strong>{operationLabel(job.state, language, job.code)}</strong>}
        <span>
          {total > 0 && `${t.steps}: ${finished} / ${total} · `}
          {fill(job.state === "queued" ? t.waitingFor : active ? t.runningFor : t.took, { time: elapsed(jobDuration(job, now)) })}
        </span>
      </div>
      <progress aria-label={t.progress} max={1} value={jobFraction(job)} data-state={job.state} />
      {phase ? (
        <small className="desk-phase">{phase}</small>
      ) : (
        current && <small>{current.target.name} · {progressStepLabel(job, current, language)}</small>
      )}
    </div>
  );
}

/** The step the job is on, counted from one, for "Step n of m". */
function stepNumber(job: Job) {
  const { finished, total, current } = operationProgress(job);
  return Math.min(total, finished + (current ? 1 : 0)) || (total ? 1 : 0);
}

/** The progress of an operation in its panel: where it is, how long it runs and what Desk saw. */
export function OperationProgress({
  job,
  entries,
  language,
  folded = false,
}: {
  job: Job;
  entries: LogEntry[] | undefined;
  language: Language;
  folded?: boolean;
}) {
  const t = operatorCopy(language);
  const { total, current } = operationProgress(job);
  const active = activeOperation(job);
  const now = useNow(active);
  const started = Date.parse(job.startedAt);
  // The panel's heading already gives the job's state; this line names the step.
  // Core's in-step events say what happens inside the step; without them, the step's state.
  const headline =
    phaseLine(job, language, now) || (current ? `${current.target.name}: ${progressStepLabel(job, current, language)}` : "");
  return (
    <div className="desk-operation-progress">
      <p className="desk-progress-summary">
        {headline && <strong>{headline}</strong>}
        <span>
          {total > 0 && `${fill(t.stepOf, { n: stepNumber(job), total })} · `}
          <span className="desk-elapsed">{fill(job.state === "queued" ? t.waitingFor : active ? t.runningFor : t.took, { time: elapsed(jobDuration(job, now)) })}</span>
        </span>
      </p>
      <progress aria-label={t.progress} max={1} value={jobFraction(job)} data-state={job.state} />
      {entries && entries.length > 0 && (
        <details className="desk-progress-log" open={!folded}>
          <summary>{t.progressLog}</summary>
          <ol aria-label={t.progressLog}>
            {entries.map((entry, index) => (
              <li key={index}>
                <time>{elapsed(entry.at - (Number.isNaN(started) ? entries[0].at : started))}</time>
                <span>
                  {entry.target ? `${entry.target}: ` : ""}
                  {entry.target
                    ? entry.state === "applying" ? t.processing : operationLabel(entry.state, language, entry.code)
                    : entry.state === "running" ? t.started : operationLabel(entry.state, language, entry.code)}
                  {entry.target && entry.code && <code>{entry.code}</code>}
                </span>
              </li>
            ))}
          </ol>
          {active && <p className="desk-progress-hint">{t.progressHint}</p>}
        </details>
      )}
    </div>
  );
}

type Activity =
  | { kind: "operation"; job: Job }
  | { kind: "tool"; job: ObservationJob };

/**
 * A small indicator in the top bar while operations run. It expands to each
 * operation's progress; finished operations move to Activity and a notification.
 */
export function OperationsChip({
  jobs,
  tools,
  language,
  onActivity,
}: {
  jobs: Job[];
  tools: ObservationJob[];
  language: Language;
  onActivity: () => void;
}) {
  const [open, setOpen] = useState(false);
  const chip = useRef<HTMLDivElement>(null);
  // The popover closes like a menu: a click elsewhere or Escape.
  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!chip.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const t = operatorCopy(language);
  const running: Activity[] = [
    ...jobs.filter(activeOperation).map((job) => ({ kind: "operation", job }) as const),
    ...tools.filter((job) => job.state === "queued" || job.state === "running").map((job) => ({ kind: "tool", job }) as const),
  ];
  const now = useNow(running.length > 0);
  if (!running.length) return null;
  const first = running[0];
  const label =
    running.length > 1
      ? fill(t.operationsRunning, { n: running.length })
      : first.kind === "operation"
        ? actionName(first.job.action, first.job.title, language)
        : toolJobLabel(first.job, language);
  const fraction =
    first.kind === "operation" ? jobFraction(first.job) : first.job.total > 0 ? first.job.completed / first.job.total : 0;
  return (
    <div className="desk-ops-chip" ref={chip}>
      <button
        className="desk-ops-chip-button"
        aria-expanded={open}
        aria-label={`${t.activeOperations}: ${label}`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="status-dot warn desk-pulse" aria-hidden="true" />
        <span className="desk-ops-chip-label">{label}</span>
        {first.kind === "operation" && running.length === 1 && (
          <span className="desk-ops-chip-time">{elapsed(jobDuration(first.job, now))}</span>
        )}
        <progress aria-hidden="true" max={1} value={fraction} />
      </button>
      {open && (
        <section className="desk-ops-popover" aria-label={t.activeOperations} aria-live="polite">
          {running.map((item) => (
            <div key={`${item.kind}-${item.job.id}`}>
              {item.kind === "operation" ? (
                <>
                  <strong>{actionName(item.job.action, item.job.title, language)}</strong>
                  <JobProgress job={item.job} language={language} showState={false} now={now} />
                </>
              ) : (
                <>
                  <strong>{toolJobLabel(item.job, language)}</strong>
                  <div className="desk-job-progress">
                    <div>
                      <strong>{toolJobState(item.job.state, language)}</strong>
                      {item.job.total > 0 && <span>{item.job.completed} / {item.job.total}</span>}
                    </div>
                    <progress
                      aria-label={t.progress}
                      max={item.job.total > 0 ? item.job.total : 1}
                      value={item.job.total > 0 ? item.job.completed : 0}
                      data-state={item.job.state}
                    />
                  </div>
                </>
              )}
            </div>
          ))}
          <button
            className="text-button"
            onClick={() => {
              setOpen(false);
              onActivity();
            }}
          >
            {t.activity} →
          </button>
        </section>
      )}
    </div>
  );
}

/** Notifications for operations that finished while their panel was closed. */
export function OperationToasts({
  jobs,
  language,
  onDismiss,
  onActivity,
}: {
  jobs: Job[];
  language: Language;
  onDismiss: (id: string) => void;
  onActivity: () => void;
}) {
  const t = operatorCopy(language);
  const close = messages(language).close;
  if (!jobs.length) return null;
  return (
    <div className="desk-toasts" role="status" aria-live="polite">
      {jobs.map((job) => (
        <div key={job.id} className={`desk-toast ${job.state === "succeeded" ? "ok" : "danger"}`}>
          <span className={`status-dot ${job.state === "succeeded" ? "ok" : "danger"}`} aria-hidden="true" />
          <p>
            <strong>{actionName(job.action, job.title, language)}</strong>
            <span>
              {operationLabel(job.state, language, job.code)} · {fill(t.took, { time: elapsed(jobDuration(job, Date.now())) })}
            </span>
          </p>
          <button
            className="text-button"
            onClick={() => {
              onDismiss(job.id);
              onActivity();
            }}
          >
            {t.activity}
          </button>
          <button className="icon-button" aria-label={`${close}: ${actionName(job.action, job.title, language)}`} onClick={() => onDismiss(job.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

export function OperationOutput({
  result,
  action,
  language,
}: {
  result: Result;
  action: string;
  language: Language;
}) {
  const t = operatorCopy(language);
  const labels = messages(language);
  const [wrap, setWrap] = useState(false);
  const checks = action === "doctor" ? diagnosticChecks(result) : [];
  const profiles = action === "server.profile.list" ? profileRows(result) : [];
  const compared = action === "user.probe" ? profileChecks(result.text) : null;
  return (
    <>
      {checks.length > 0 && (
        <div className="table-scroll">
          <table className="desk-table">
            <thead><tr><th>{t.check}</th><th>{t.result}</th><th>{labels.details}</th></tr></thead>
            <tbody>
              {checks.map((check, index) => (
                <tr key={`${check.name}-${index}`}>
                  <td>{check.name}</td>
                  <td className={`desk-check-result ${check.status}`}>{t[checkLabels[check.status]]}</td>
                  <td>{check.message}{check.hint && <small>{check.hint}</small>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {compared && <ProfileCheckTable checks={compared} language={language} />}
      {profiles.length > 0 && (
        <div className="table-scroll desk-profile-results">
          <table className="desk-table" aria-label={t.profileTable}>
            <thead>
              <tr><th>{labels.profile}</th><th>{t.profilePort}</th><th>{labels.current}</th></tr>
            </thead>
            <tbody>
              {profiles.map((profile) => (
                <tr key={profile.name}>
                  <th scope="row">
                    <strong>{profileName(profile.name)}</strong>
                    <code>{profile.name}</code>
                    <small>{profile.description}</small>
                  </th>
                  <td>{profile.port}</td>
                  <td>
                    <strong>{profile.enabled ? t.profileEnabled : t.profileDisabled}</strong>
                    {profile.primary && <small>{t.profilePrimary}</small>}
                    <small title={t.profileType}>{profile.status}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {result.text && (
        <details className="desk-output" open={checks.length === 0 && profiles.length === 0 && !compared}>
          <summary>{labels.output}</summary>
          <label className="desk-check">
            <input type="checkbox" checked={wrap} onChange={(event) => setWrap(event.target.checked)} />
            {t.wrap}
          </label>
          <pre className={wrap ? "wrap" : undefined} tabIndex={0} aria-label={labels.output}>{result.text}</pre>
        </details>
      )}
    </>
  );
}

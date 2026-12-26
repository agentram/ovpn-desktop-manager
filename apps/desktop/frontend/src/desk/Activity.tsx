import { useRef, useState } from "react";
import { asksToCompare, sendsSubscriptions } from "./copyModel";
import type { Held } from "./copyModel";
import { HeldConfirm } from "./HeldSubscriptions";
import { OperationNotes } from "./OperationNotes";
import type { Server, Observation, ObservationJob } from "../api";
import { desk } from "./api";
import type { Job, Result } from "./api";
import type { Language } from "./strings";
import { actionName, messages, profileName, operationLabel, uiCopy, operatorCopy } from "./strings";
import { timestamp } from "./model";
import { toolName, toolJobLabel, toolJobState } from "./toolModel";
import { activeOperation } from "./operator";
import { JobProgress, OperationOutput, progressStepLabel } from "./OperationStatus";
import { Signal, Empty } from "./primitives";
import { activityCopy } from "./strings";
import { activityFilters, canDismiss, filterJobs, followUp, groupByDay, loadDismissed, saveDismissed } from "./activityModel";
import type { ActivityFilter } from "./activityModel";

export function Activity({
  language,
  jobs,
  history,
  toolJobs,
  nodes,
  reads,
  held,
  onDeployServer,
  onRefresh,
  onCreate,
}: {
  language: Language;
  jobs: Job[];
  history: Observation[];
  toolJobs: ObservationJob[];
  nodes: Server[];
  /** Catalog actions that change nothing. */
  reads: Set<string>;
  /** Subscriptions wait after a restore, and going on with an operation can send them. */
  held: Held;
  onDeployServer: (server: string) => void;
  onRefresh: () => void;
  /** Opens the create panel again, for a user create that created nobody. */
  onCreate?: (action: string) => void;
}) {
  const a = activityCopy(language);
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [dismissed, setDismissed] = useState(() => loadDismissed());
  const { rows, counts } = filterJobs(jobs, filter, reads, dismissed);
  const filters = counts.dismissed || filter === "dismissed" ? [...activityFilters, "dismissed" as const] : activityFilters;
  function toggleDismissed(id: string) {
    const next = new Set(dismissed);
    if (!next.delete(id)) next.add(id);
    saveDismissed(next);
    setDismissed(next);
  }
  const days = groupByDay(rows);
  const t = messages(language);
  const operator = operatorCopy(language);
  const [error, setError] = useState("");
  const [output, setOutput] = useState<{ id: string; result?: Result; failed?: boolean }>();
  const resultDialog = useRef<HTMLDialogElement>(null);
  // The operation that waits until the person has compared the list of users.
  const [asking, setAsking] = useState("");
  const [compared, setCompared] = useState(false);
  function resume(job: Job, confirmed = false) {
    setError("");
    setCompared(false);
    setAsking("");
    const targets = job.steps.map((step) => step.target.name);
    if (!confirmed && held !== "no" && sendsSubscriptions(job.action, targets, nodes)) {
      setAsking(job.id);
      return;
    }
    desk.resume(job.id, confirmed).then(onRefresh).catch((failure) => {
      if (asksToCompare(failure)) setAsking(job.id);
      else setError(t.operationError);
    });
  }
  async function openResult(id: string) {
    setOutput({ id });
    resultDialog.current?.showModal();
    try {
      const result = await desk.result(id);
      setOutput((current) => current?.id === id ? { id, result: { text: result.text, data: result.data } } : current);
    } catch {
      setOutput((current) => current?.id === id ? { id, failed: true } : current);
    }
  }
  const askingJob = jobs.find((job) => job.id === asking);
  const resultJob = jobs.find((job) => job.id === output?.id);
  if (!jobs.length && !history.length && !toolJobs.length)
    return <Empty title={t.activity} body={t.noActivity} />;
  return (
    <section className="panel">
      {error && <p role="alert">{error}</p>}
      {askingJob && (
        <div className="desk-resume-held" role="group" aria-label={actionName(askingJob.action, askingJob.title, language)}>
          <strong>{actionName(askingJob.action, askingJob.title, language)}</strong>
          <HeldConfirm language={language} unknown={held === "unknown"} compared={compared} onCompared={setCompared} />
          <div>
            <button className="button" onClick={() => setAsking("")}>{t.cancel}</button>
            <button className="button primary" disabled={!compared} onClick={() => resume(askingJob, true)}>{t.resume}</button>
          </div>
        </div>
      )}
      {jobs.length > 0 && (
        <div className="desk-filters" role="group" aria-label={a.filters}>
          {filters.map((key) => (
            <button
              key={key}
              className="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {a[key]} <span className="desk-count">{counts[key]}</span>
            </button>
          ))}
        </div>
      )}
      {jobs.length > 0 && rows.length === 0 && <p className="desk-empty-filter">{a.noMatches}</p>}
      <div className="table-scroll">
        <table className="desk-table desk-activity">
          <thead>
            <tr>
              <th>{t.action}</th>
              <th>{t.current}</th>
              <th>{t.servers}</th>
              <th><span className="sr-only">{a.actions}</span></th>
            </tr>
          </thead>
          <tbody>
            {days.flatMap(({ day, jobs: group }) => [
              <tr key={`day-${day}`} className="desk-day">
                <th colSpan={4} scope="rowgroup">
                  {day === "today" ? a.today : day === "yesterday" ? a.yesterday : day || "—"}
                </th>
              </tr>,
              ...group.map((job) => (
              <tr key={job.id}>
                <td>
                  <strong>{actionName(job.action, job.title, language)}</strong>
                  <small>
                    <time dateTime={job.startedAt}>{timestamp(job.startedAt)}</time> · <span className="mono">{job.id.slice(0, 8)}</span>
                  </small>
                </td>
                <td>
                  <Signal
                    text={operationLabel(job.state, language, job.code)}
                    tone={
                      job.state === "succeeded"
                        ? "ok"
                        : [
                              "running",
                              "queued",
                              "partial",
                              "blocked",
                              "recovery_required",
                            ].includes(job.state)
                          ? "warn"
                          : job.state === "failed"
                            ? "danger"
                            : "neutral"
                    }
                  />
                  {activeOperation(job) && <JobProgress job={job} language={language} />}
                  {followUp(job) === "recreate" && <small>{a.recreateHint}</small>}
                  {job.code && (
                    <details>
                      <summary>{t.details}</summary>
                      <code>{job.code}</code>
                    </details>
                  )}
                </td>
                <td>
                  {job.steps.map((step) => (
                    <div key={step.target.id} className="desk-step">
                      <span
                        className={`status-dot ${step.state === "succeeded" ? "ok" : step.state === "blocked" ? "neutral" : step.code ? "danger" : "neutral"}`}
                      />
                      <span>
                        {step.target.name} <small>{progressStepLabel(job, step, language)}</small>
                      </span>
                    </div>
                  ))}
                </td>
                <td className="desk-row-actions">
                  {!activeOperation(job) && (
                    <button className="text-button" onClick={() => void openResult(job.id)}>{operator.viewResult}</button>
                  )}
                  {activeOperation(job) && job.cancellable && (
                    <button
                      className="text-button"
                      onClick={() =>
                        void desk
                          .cancel(job.id)
                          .then(onRefresh)
                          .catch(() => setError(t.operationError))
                      }
                    >
                      {t.cancel}
                    </button>
                  )}
                  {!dismissed.has(job.id) && followUp(job) === "resume" && (
                    <button
                      className="text-button"
                      onClick={() => resume(job)}
                    >
                      {t.resume}
                    </button>
                  )}
                  {!dismissed.has(job.id) && followUp(job) === "recreate" && onCreate && (
                    <button className="text-button" onClick={() => onCreate(job.action)}>{a.createAgain}</button>
                  )}
                  {(dismissed.has(job.id) || canDismiss(job)) && (
                    <button
                      className="text-button"
                      aria-label={`${dismissed.has(job.id) ? a.restore : a.dismiss}: ${actionName(job.action, job.title, language)} ${job.id.slice(0, 8)}`}
                      onClick={() => toggleDismissed(job.id)}
                    >
                      {dismissed.has(job.id) ? a.restore : a.dismiss}
                    </button>
                  )}
                </td>
              </tr>
              )),
            ])}
          </tbody>
        </table>
      </div>
      <dialog
        ref={resultDialog}
        className="desk-dialog"
        onClose={() => setOutput(undefined)}
      >
        <header>
          <h2>{resultJob ? actionName(resultJob.action, resultJob.title, language) : operator.result}</h2>
          <button className="icon-button" aria-label={t.close} onClick={() => resultDialog.current?.close()}>×</button>
        </header>
        <div className="desk-form">
          {resultJob && (
            <>
              <JobProgress job={resultJob} language={language} />
              {!reads.has(resultJob.action) && (
                <OperationNotes
                  result={output?.result}
                  failed={resultJob.state !== "succeeded"}
                  language={language}
                  onDeploy={onDeployServer}
                />
              )}
              {output?.failed || (output?.result && !output.result.text && !output.result.data) ? (
                <p>{operator.fetchResultError}</p>
              ) : output?.result ? (
                <OperationOutput result={output.result} action={resultJob.action} language={language} />
              ) : (
                <progress aria-label={t.preparing} />
              )}
            </>
          )}
        </div>
      </dialog>
      {toolJobs.length > 0 && (
        <details className="desk-history desk-tool-history">
          <summary>
            {uiCopy(language).toolActivity}{" "}
            <span className="desk-count">{toolJobs.length}</span>
          </summary>
          <p>{uiCopy(language).toolActivityHint}</p>
          <div className="table-scroll">
            <table className="desk-table">
              <thead>
                <tr>
                  <th>{t.action}</th>
                  <th>{t.tool}</th>
                  <th>{t.current}</th>
                  <th>{t.time}</th>
                </tr>
              </thead>
              <tbody>
                {toolJobs
                  .slice()
                  .sort(
                    (a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt),
                  )
                  .slice(0, 10)
                  .map((job) => (
                    <tr key={job.id}>
                      <td>{toolJobLabel(job, language)}</td>
                      <td>{toolName(job.engine, language)}</td>
                      <td>
                        <Signal
                          text={toolJobState(job.state, language)}
                          tone={
                            job.state === "failed"
                              ? "danger"
                              : ["running", "queued"].includes(job.state)
                                ? "warn"
                                : "neutral"
                          }
                        />
                        {job.code && (
                          <details>
                            <summary>{t.details}</summary>
                            <code>{job.code}</code>
                          </details>
                        )}
                      </td>
                      <td>
                        <time>
                          {timestamp(job.finishedAt || job.startedAt)}
                        </time>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {history.length > 0 && (
        <section className="desk-history">
          <h2>{t.checks}</h2>
          <div className="table-scroll">
            <table className="desk-table">
              <thead>
                <tr>
                  <th>{t.user}</th>
                  <th>{t.server}</th>
                  <th>{t.profile}</th>
                  <th>{t.current}</th>
                  <th>{t.time}</th>
                </tr>
              </thead>
              <tbody>
                {history
                  .slice()
                  .sort(
                    (a, b) =>
                      Date.parse(b.measuredAt) - Date.parse(a.measuredAt),
                  )
                  .slice(0, 100)
                  .map((sample) => (
                    <tr key={sample.id}>
                      <td>{sample.target.username}</td>
                      <td>
                        {nodes.find(
                          (node) => node.id === sample.target.serverId,
                        )?.name ?? sample.target.serverId}
                      </td>
                      <td>
                        {profileName(sample.target.profile)}{" "}
                        <small>{sample.source}</small>
                      </td>
                      <td>
                        <Signal
                          text={
                            sample.outcome === "passed"
                              ? t.works
                              : sample.outcome === "failed"
                                ? t.failed
                                : t.unknown
                          }
                          tone={
                            sample.outcome === "passed"
                              ? "ok"
                              : sample.outcome === "failed"
                                ? "danger"
                                : "neutral"
                          }
                        />
                        {sample.code && (
                          <details>
                            <summary>{t.details}</summary>
                            <code>{sample.code}</code>
                          </details>
                        )}
                      </td>
                      <td>{timestamp(sample.measuredAt)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </section>
  );
}

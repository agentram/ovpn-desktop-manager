import { useState } from "react";
import type { ObservationJob } from "../api";
import type { Job, Result } from "./api";
import { toolJobLabel, toolJobState } from "./toolModel";
import { actionName, messages, operationLabel, profileName, operatorCopy } from "./strings";
import type { Language } from "./strings";
import { activeOperation, checkLabels, diagnosticChecks, operationProgress, profileRows } from "./operator";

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
}: {
  job: Job;
  language: Language;
  showState?: boolean;
}) {
  const t = operatorCopy(language);
  const { finished, total, current } = operationProgress(job);
  const observedSteps = total > 0;
  const measured = observedSteps && (total > 1 || !activeOperation(job));
  return (
    <div className="desk-job-progress">
      {(showState || observedSteps) && (
        <div>
          {showState && <strong>{operationLabel(job.state, language, job.code)}</strong>}
          {observedSteps && <span>{finished} / {total} {t.steps.toLocaleLowerCase(language)}</span>}
        </div>
      )}
      {(measured || activeOperation(job)) && (
        <progress
          aria-label={measured ? t.progress : t.processing}
          max={measured ? total : undefined}
          value={measured ? finished : undefined}
          data-state={job.state}
        />
      )}
      {current && (
        <small>{current.target.name} · {progressStepLabel(job, current, language)}</small>
      )}
    </div>
  );
}

export function OperationsRail({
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
  if (!jobs.length && !tools.length) return null;
  const t = operatorCopy(language);
  const activities = [
    ...jobs.map((job) => ({ kind: "operation", job } as const)),
    ...tools.map((job) => ({ kind: "tool", job } as const)),
  ];
  const running = activities.filter(({ job }) => job.state === "queued" || job.state === "running");
  const newest = activities.reduce((a, b) => Date.parse(a.job.startedAt) >= Date.parse(b.job.startedAt) ? a : b);
  const visible = running.length ? running : [newest];
  return (
    <section className="desk-operations-rail" aria-label={t.latestOperation}>
      <div>
        <strong>{running.length ? `${t.activeOperations} (${running.length})` : t.latestOperation}</strong>
        <button className="text-button" onClick={onActivity}>{t.activity} →</button>
      </div>
      <div className="desk-operations-list" aria-live="polite">
        {visible.map(({ kind, job }) => (
          <div key={`${kind}-${job.id}`}>
            {kind === "operation" ? (
              <>
                <strong>{actionName(job.action, job.title, language)}</strong>
                <JobProgress job={job} language={language} />
              </>
            ) : (
              <>
                <strong>{toolJobLabel(job, language)}</strong>
                <div className="desk-job-progress">
                  <div>
                    <strong>{toolJobState(job.state, language)}</strong>
                    {job.total > 0 && <span>{job.completed} / {job.total}</span>}
                  </div>
                  {(job.total > 0 || job.state === "running" || job.state === "queued") && (
                    <progress
                      aria-label={t.progress}
                      value={job.total > 0 ? job.completed : undefined}
                      max={job.total > 0 ? job.total : undefined}
                      data-state={job.state}
                    />
                  )}
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </section>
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
        <details className="desk-output" open={checks.length === 0 && profiles.length === 0}>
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

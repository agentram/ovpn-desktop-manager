import { usePanelJobs } from "./usePanelJobs";
import type { PanelHost } from "./panelJobs";
import { useEffect, useRef, useState } from "react";
import { asksToCompare, sendsSubscriptions } from "./copyModel";
import type { Held } from "./copyModel";
import { HeldConfirm } from "./HeldSubscriptions";
import { OperationNotes } from "./OperationNotes";
import { serverTasksCopy, uiCopy, actionName, operationLabel, errorMessage, fieldName, fill, messages, profileName, actionDescription, operatorCopy, usersCopy, invitationCopy } from "./strings";
import { expiryPresetsMonths, monthsFromNow, quotaPresetsGB } from "./usersModel";
import { backend } from "../api";
import type { Server, User } from "../api";
import { desk } from "./api";
import type { Action, Job, Plan, Result, Field } from "./api";
import type { Language } from "./strings";
import { requestKey } from "./model";
import { Invitation } from "./Invitation";
import { activeOperation, commandHelp, commandPreview, deployCommand, diagnosticCode, maintenanceStages, requiresSeparateDeploy } from "./operator";
import { OperationOutput, OperationProgress, progressStepLabel } from "./OperationStatus";
import { elapsed, stepActiveStates, stepSince } from "./operationLog";
import type { LogEntry } from "./operationLog";

export interface Selection {
  action: Action;
  values?: Record<string, string>;
  arguments?: string[];
  /** The person has compared the list of users already. */
  compared?: boolean;
}
export function ActionDialog({
  selection,
  language,
  servers,
  users,
  jobs,
  onClose,
  onStarted,
  onViewActivity,
  onShare,
  onCheck,
  updatesUnavailable,
  workerVersion,
  held = "unknown",
  onReviewDeploy,
  onDeployServer,
  onTakeOver,
  log,
  panel,
}: {
  selection: Selection;
  language: Language;
  servers: Server[];
  users: User[];
  jobs: Job[];
  onClose: () => void;
  onStarted: (job?: Job) => void;
  /** Where the panel registers the operations it shows. */
  panel?: PanelHost;
  onViewActivity: () => void;
  onShare?: (username: string) => void;
  onCheck?: (username: string, server: string, profile: string) => void;
  updatesUnavailable: boolean;
  workerVersion: string;
  /** Subscriptions wait after a restore; a deploy of their server sends them too. */
  held?: Held;
  onReviewDeploy: (server: string) => void;
  /** Opens the deploy that puts a server right, through the entry when it is in a pool. */
  onDeployServer: (server: string) => void;
  /** Opens the comparison with a server that was changed from another computer. */
  onTakeOver?: (server?: string) => void;
  /** The progress Desk observed for a job, by job id. */
  log?: (id: string) => LogEntry[] | undefined;
}) {
  const { action } = selection;
  const t = messages(language);
  const operator = operatorCopy(language);
  const ref = useRef<HTMLDialogElement>(null);
  const [values, setValues] = useState<Record<string, string>>(
    selection.values ?? {},
  );
  const [args, setArgs] = useState<string[]>(selection.arguments ?? []);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [jobId, setJobId] = useState("");
  // This panel shows the end of what it starts (it reads the same job list as the workspace).
  const shown = usePanelJobs(panel);
  const [result, setResult] = useState<Result | null>(null);
  const [resultFailed, setResultFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [confirmation, setConfirmation] = useState("");
  const [copied, setCopied] = useState(false);
  const [compared, setCompared] = useState(selection.compared === true);
  // The host knows better than the page that subscriptions wait.
  const [hostAsks, setHostAsks] = useState(false);
  const key = useRef(requestKey());
  const autoStarted = useRef(false);
  const job = jobs.find((job) => job.id === jobId);
  const selectedServer = servers.find(
    (server) =>
      server.name ===
      (values.server ||
        args[action.arguments.findIndex((field) => field.name === "server")]),
  );
  const trafficAction = ["user.probe", "observe.diagnose"].includes(action.id);
  const [eligible, setEligible] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    setEligible([]);
    if (!trafficAction || !selectedServer) return;
    async function load() {
      let cursor = "";
      const choices: string[] = [];
      do {
        const page = await backend.checkUsers(selectedServer!.id, cursor);
        choices.push(...page.items);
        cursor = page.nextCursor ?? "";
      } while (cursor);
      if (alive) {
        setEligible(choices);
        setValues((old) =>
          choices.includes(old.username) ? old : { ...old, username: "" },
        );
      }
    }
    void load().catch(() => {});
    return () => {
      alive = false;
    };
  }, [trafficAction, selectedServer?.id]);
  // The panel creates the user and then shows the access to share: it is named like the button that opens it.
  const title = action.id === "user.add" ? usersCopy(language).createAndShare : actionName(action.id, action.title, language);
  const description = actionDescription(action, language);
  const previewValues = action.id === "server.cleanup" ? { ...values, confirm: "CLEANUP" } : values;
  const preview = commandPreview(action, previewValues, args);
  const stages = maintenanceStages(action.id, language);
  const separateDeploy = requiresSeparateDeploy(action.id);
  const targets = plan ? plan.targets.map((target) => target.name) : selectedServer ? [selectedServer.name] : [];
  const mustCompare = hostAsks || (held !== "no" && sendsSubscriptions(action.id, targets, servers));
  const tasks = serverTasksCopy(language);
  const u = usersCopy(language);
  const creating = ["user.add", "user.subscription.create"].includes(action.id);
  const terminal = job && !activeOperation(job);
  const succeeded = job?.state === "succeeded";
  const failureCode = job?.code === "APPLY_UNVERIFIED"
    ? job.steps.find((step) => step.code)?.code ?? job.code
    : job?.code;
  const outdated = diagnosticCode(error) === "STATE_OUTDATED" ||
    (terminal && !succeeded && (failureCode === "STATE_OUTDATED" || job.steps.some((step) => step.code === "STATE_OUTDATED")));
  // The server that refused; without a code of its own only a single target is certain.
  const refused = job?.steps.find((step) => step.code === "STATE_OUTDATED")?.target.name ??
    (plan?.targets.length === 1 ? plan.targets[0].name : selectedServer?.name);
  const repeatableCheck = !action.mutation && ["doctor", "user.probe"].includes(action.id);
  const word =
    values.username || values.backend || args[0] || values.name || title;
  useEffect(() => {
    ref.current?.showModal();
    return () => ref.current?.close();
  }, []);
  // Create and share: a new user's access opens in the same place right away.
  useEffect(() => {
    if (terminal && succeeded && action.id === "user.add" && onShare && values.username)
      onShare(values.username);
  }, [terminal, succeeded]);
  useEffect(() => {
    if (!terminal) return;
    let alive = true;
    desk
      .result(jobId)
      .then((value) => {
        if (alive) setResult(value);
      })
      .catch(() => {
        if (alive) setResultFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [terminal, jobId, job?.finishedAt]);
  useEffect(() => {
    const ready =
      action.arguments.every((_, index) =>
        Boolean(selection.arguments?.[index]),
      ) &&
      action.fields.every(
        (field) => !field.required || Boolean(selection.values?.[field.name]),
      );
    if (action.mutation || trafficAction || !ready || autoStarted.current ||
        (action.id === "user.link" && !selectedServer)) return;
    autoStarted.current = true;
    setBusy(true);
    desk
      .plan({
        action: action.id,
        values: selection.values ?? {},
        arguments: selection.arguments ?? [],
      })
      .then(async (value) => {
        setPlan(value);
        const started = await desk.start(value, key.current);
        setJobId(started.id);
        shown.started(started);
      onStarted(started);
      })
      .catch((failure) => {
        autoStarted.current = false;
        setPlan(null);
        setError(failure);
      })
      .finally(() => setBusy(false));
  }, []);
  function set(name: string, value: string) {
    if (name === "server") setEligible([]);
    setValues((old) => {
      if (name !== "server" || !["user.link", "user.probe", "observe.diagnose"].includes(action.id))
        return { ...old, [name]: value };
      const server = servers.find((node) => node.name === value);
      const user = users.find((person) => person.username === old.username);
      const assigned = !user?.nodeIds || (server && user.nodeIds.includes(server.id));
      return {
        ...old,
        server: value,
        username: assigned ? old.username : "",
        profile: server?.profiles.includes(old.profile) ? old.profile : "",
      };
    });
  }
  async function review(event?: React.FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const input = { ...values };
      if (action.id === "server.cleanup") input.confirm = "CLEANUP";
      const created = await desk.plan({
        action: action.id,
        values: input,
        arguments: args,
      });
      setPlan(created);
      if (!created.mutation) {
        const started = await desk.start(created, key.current);
        setJobId(started.id);
        shown.started(started);
      onStarted(started);
      }
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    if (!plan) return;
    setBusy(true);
    setError(null);
    try {
      const started = await desk.start(plan, key.current, compared);
      setJobId(started.id);
      shown.started(started);
      onStarted(started);
    } catch (error) {
      refuse(error);
    } finally {
      setBusy(false);
    }
  }
  function refuse(error: unknown) {
    if (asksToCompare(error)) {
      setHostAsks(true);
      setCompared(false);
    } else setError(error);
  }
  async function resume() {
    if (job?.code === "STALE_PLAN") {
      autoStarted.current = false;
      setError(null);
      setJobId("");
      setPlan(null);
      setResult(null);
      setResultFailed(false);
      key.current = requestKey();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const started = await desk.resume(jobId, compared);
      setResult(null);
      setResultFailed(false);
      shown.started(started);
      onStarted(started);
    } catch (error) {
      refuse(error);
    } finally {
      setBusy(false);
    }
  }
  function input(field: Field, argumentIndex?: number) {
    const value =
      argumentIndex === undefined
        ? (values[field.name] ?? field.default ?? "")
        : (args[argumentIndex] ?? "");
    const change = (value: string) =>
      argumentIndex === undefined
        ? set(field.name, value)
        : setArgs((old) => {
            const next = [...old];
            next[argumentIndex] = value;
            return next;
          });
    const label = fieldName(field.name, language);
    if (["quota-bytes", "monthly-bytes"].includes(field.name))
      return (
        <label key={field.name}>
          {label} ({t.gb})
          <input
            type="number"
            min="1"
            step="1"
            placeholder={t.inherited}
            value={Number(value) > 0 ? String(Number(value) / 1073741824) : ""}
            onChange={(event) =>
              change(
                event.target.value
                  ? String(Math.round(Number(event.target.value) * 1073741824))
                  : "0",
              )
            }
          />
          {creating && (
            <span className="desk-presets" role="group" aria-label={u.quotaPresets}>
              {[0, ...quotaPresetsGB].map((gb) => {
                const bytes = String(gb * 1073741824);
                const active = gb ? value === bytes : !Number(value);
                return (
                  <button
                    type="button"
                    key={gb}
                    className={active ? "active" : ""}
                    aria-pressed={active}
                    onClick={() => change(gb ? bytes : "0")}
                  >
                    {gb ? fill(u.gigabytes, { n: gb }) : u.serverDefault}
                  </button>
                );
              })}
            </span>
          )}
          <small>
            {t.quotaWindow} · {t.inherited}
          </small>
        </label>
      );
    if (
      field.name === "from-server" ||
      field.name === "to-server" ||
      field.name === "server" ||
      field.name === "proxy" ||
      field.name === "backend"
    )
      return (
        <label key={field.name}>
          {label}
          <select
            required={field.required || (field.name === "server" && (trafficAction || action.id === "user.link"))}
            value={value}
            onChange={(event) => change(event.target.value)}
          >
            <option value="">{t.choose}</option>
            {servers
              .filter((server) =>
                field.name === "proxy"
                  ? server.role === "proxy"
                  : field.name === "backend"
                    ? server.role === "vpn" &&
                      server.enabled &&
                      server.profiles.includes("vless-reality-tcp-vision")
                    : action.id !== "server.set-xray-version" || server.role !== "proxy",
              )
              .map((server) => (
                <option key={server.id} value={server.name}>
                  {server.name}
                </option>
              ))}
          </select>
        </label>
      );
    if (field.name === "username" && !["user.add", "user.subscription.create"].includes(action.id))
      return (
        <label key={field.name}>
          {label}
          <select
            value={value}
            required={field.required}
            onChange={(event) => change(event.target.value)}
          >
            <option value="">{t.choose}</option>
            {/* A user created a moment ago is not in the inventory yet. */}
            {value && !trafficAction && !users.some((user) => user.username === value) && (
              <option key={value}>{value}</option>
            )}
            {users
              .filter((user) =>
                trafficAction
                  ? eligible.includes(user.username)
                  : !selectedServer ||
                    user.nodeIds?.includes(selectedServer.id) ||
                    user.username === value,
              )
              .map((user) => (
                <option key={user.username}>{user.username}</option>
              ))}
          </select>
        </label>
      );
    if (field.name === "format" && field.options?.includes("code")) {
      const labels = language === "ru"
        ? ["Способ выдачи", "Одноразовый код", "Новая HTTPS-ссылка", "Замена ссылки отключает обновления по старой ссылке и выданным кодам."]
        : language === "zh"
          ? ["交付方式", "一次性代码", "新 HTTPS 链接", "替换链接会停止旧链接和已签发代码的更新。"]
          : ["Delivery method", "One-time code", "New HTTPS link", "Replacing the link stops updates through the old link and issued codes."];
      return (
        <label key={field.name}>
          {labels[0]}
          <select value={value || "code"} onChange={(event) => change(event.target.value)}>
            <option value="code">{labels[1]}</option>
            <option value="link">{labels[2]}</option>
          </select>
          {action.id === "user.subscription.issue" && value === "link" && <small>{labels[3]}</small>}
        </label>
      );
    }
    if (field.name === "engine") {
      const options =
        action.id === "observe.diagnose"
          ? ["knife-xray", "knife-singbox"]
          : ["native", "checker"];
      return (
        <label key={field.name}>
          {label}
          <select value={value} onChange={(e) => change(e.target.value)}>
            {options.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
      );
    }
    if (field.type === "bool")
      return (
        <label key={field.name} className="desk-check">
          <input
            type="checkbox"
            checked={value === "true"}
            onChange={(event) => change(String(event.target.checked))}
          />
          {label}
        </label>
      );
    if (field.name === "profile") {
      const profiles = action.id.startsWith("server.profile.")
        ? (field.options ?? [])
        : (selectedServer?.profiles ?? [
            ...new Set(servers.flatMap((server) => server.profiles)),
          ]);
      return (
        <label key={field.name}>
          {label}
          <select
            required={field.required}
            value={value}
            onChange={(event) => change(event.target.value)}
          >
            <option value="">
              {!field.required && selectedServer?.primaryProfile
                ? `${operator.defaultProfile} · ${profileName(selectedServer.primaryProfile)}`
                : t.choose}
            </option>
            {profiles.map((profile) => (
              <option key={profile} value={profile}>
                {profileName(profile)}
              </option>
            ))}
          </select>
        </label>
      );
    }
    const type = field.secret
      ? "password"
      : ["expiry", "date"].includes(field.name)
        ? "date"
        : /^(int|uint|float)/.test(field.type)
          ? "number"
          : "text";
    return (
      <label key={field.name}>
        {label}
        <input
          type={type}
          value={value}
          required={field.required}
          maxLength={16384}
          autoComplete="off"
          onChange={(event) => change(event.target.value)}
        />
        {creating && field.name === "expiry" && (
          <span className="desk-presets" role="group" aria-label={u.expiryPresets}>
            {[0, ...expiryPresetsMonths].map((months) => {
              const date = months ? monthsFromNow(months) : "";
              const active = value === date;
              return (
                <button
                  type="button"
                  key={months}
                  className={active ? "active" : ""}
                  aria-pressed={active}
                  onClick={() => change(date)}
                >
                  {months ? u[`months${months}` as "months1"] : u.noEndDate}
                </button>
              );
            })}
          </span>
        )}
      </label>
    );
  }
  const order = [
    "username",
    "name",
    "server",
    "profile",
    "quota-bytes",
    "monthly-gb",
    "monthly-bytes",
    "expiry",
    "date",
  ];
  const showField = (field: Field) =>
    !field.advanced || field.name === "server" || field.name === "username";
  const basic = action.fields
    .filter(showField)
    .sort(
      (a, b) =>
        (order.includes(a.name) ? order.indexOf(a.name) : 99) -
        (order.includes(b.name) ? order.indexOf(b.name) : 99),
    );
  const advanced = action.fields.filter(
    (field) => !showField(field) && field.name !== "confirm",
  );
  // What the user came for. When it is ready it goes above the log and the servers.
  const delivered = !!succeeded && !!(result?.qrData || result?.content);
  const outcome = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (delivered) outcome.current?.scrollIntoView({ block: "start" });
  }, [delivered]);
  const share = (
    <>
      {result?.qrData && (
        <img className="desk-qr" src={result.qrData} alt={t.qr} />
      )}
      {result?.content && (
        <>
          <p>{t.sensitive}</p>
          <textarea
            readOnly
            value={result.content}
            aria-label={t.share}
          />
          <button
            className="button"
            onClick={() => {
              navigator.clipboard
                .writeText(result.content!)
                .then(() => setCopied(true))
                .catch(() => {});
            }}
          >
            {copied ? t.copied : t.copy}
          </button>
          <Invitation content={result.content} language={language} />
        </>
      )}
    </>
  );
  return (
    <dialog
      ref={ref}
      className="desk-dialog"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header>
        <div>
          <small>{t.action}</small>
          <h2>{title}</h2>
        </div>
        <button
          className="icon-button"
          aria-label={t.close}
          disabled={busy}
          onClick={onClose}
        >
          ×
        </button>
      </header>
      <section className="desk-command-context">
        {description && <p>{description}</p>}
        <p>{action.mutation ? operator.appliesChanges : operator.readsStatus}</p>
        {selectedServer && (autoStarted.current || plan) && (
          <p>
            <strong>{t.server}</strong> · {selectedServer.name}
            {action.fields.some((field) => field.name === "profile") &&
              (values.profile || selectedServer.primaryProfile) && (
                <> · {profileName(values.profile || selectedServer.primaryProfile)}</>
              )}
          </p>
        )}
        {action.id === "deploy" && workerVersion && (
          <p><strong>{operator.workerVersion}</strong> · {workerVersion}</p>
        )}
        {action.id === "server.set-xray-version" && !succeeded && selectedServer?.xrayVersion && (
          <p><strong>{operator.desiredXray}</strong> · {selectedServer.xrayVersion}</p>
        )}
        {action.id === "deploy" && plan?.targets[0]?.xrayImage && (
          <p><strong>{operator.plannedXrayImage}</strong> · <code>{plan.targets[0].xrayImage}</code></p>
        )}
        <div className="desk-command-preview">
          <strong>{operator.currentCommand}</strong>
          <code>{preview}</code>
          {preview.includes("<") && <small>{operator.placeholders}</small>}
          {separateDeploy && (
            <>
              <strong>{operator.nextCommand}</strong>
              <code>{deployCommand(selectedServer?.name ?? args[0])}</code>
            </>
          )}
        </div>
        <details>
          <summary>{operator.cli}</summary>
          {action.description && description !== action.description && <p>{action.description}</p>}
          <code>{commandHelp(action)}</code>
        </details>
        {stages.length > 0 && (
          <details open={plan !== null && !jobId}>
            <summary>{operator.stages}</summary>
            <ol>{stages.map((stage) => <li key={stage}>{stage}</li>)}</ol>
          </details>
        )}
      </section>
      {!succeeded && error !== null && (
        <div className="desk-alert danger" role="alert">
          <p>{errorMessage(error, language)}</p>
          {diagnosticCode(error) && (
            <details>
              <summary>{t.details}</summary>
              <code>{diagnosticCode(error)}</code>
            </details>
          )}
          {outdated && onTakeOver && !jobId && (
            <button className="button" onClick={() => onTakeOver(refused)}>{tasks.seeDifference}</button>
          )}
        </div>
      )}
      {!plan && !autoStarted.current && (
        <form onSubmit={(event) => void review(event)}>
          <div className="desk-form">
            {action.id === "user.subscription.create" && <p>{t.subscriptionPrerequisite}</p>}
            {action.arguments.map((field, index) => input(field, index))}
            {basic.map((field) => input(field))}
            {advanced.length > 0 && (
              <details>
                <summary>{t.advanced}</summary>
                <div className="desk-form advanced-fields">
                  {advanced.map((field) => input(field))}
                </div>
              </details>
            )}
          </div>
          <footer>
            <button type="button" className="button" onClick={onClose}>
              {t.cancel}
            </button>
            <button type="submit" className="button primary" disabled={busy}>
              {busy ? t.preparing : action.mutation ? t.review : t.continue}
            </button>
          </footer>
        </form>
      )}
      {plan && !jobId && !autoStarted.current && (
        <>
          <div className="desk-form">
            {action.id !== "server.set-xray-version" && <p>{t.reviewHint}</p>}
            {mustCompare && <HeldConfirm language={language} unknown={held === "unknown"} compared={compared} onCompared={setCompared} />}
            {plan.stopOnFailure && <p>{uiCopy(language).haApplyHint}</p>}
            {["user.add", "user.subscription.create"].includes(action.id) && !Number(values["quota-bytes"]) && (
              <p>
                {t.limit}: {t.inherited}
              </p>
            )}
            <dl className="desk-review-values">
              {action.arguments.map((field, i) => (
                <div key={field.name}>
                  <dt>{fieldName(field.name, language)}</dt>
                  <dd>{args[i]}</dd>
                </div>
              ))}
              {action.fields
                .filter(
                  (field) =>
                    !field.secret &&
                    values[field.name] !== undefined &&
                    field.name !== "confirm",
                )
                .map((field) => (
                  <div key={field.name}>
                    <dt>{fieldName(field.name, language)}</dt>
                    <dd>
                      {["quota-bytes", "monthly-bytes"].includes(field.name)
                        ? `${Number(values[field.name]) / 1073741824} ${t.gb}`
                        : values[field.name]}
                    </dd>
                  </div>
                ))}
            </dl>
            <h3>{t.affected}</h3>
            <ul className="desk-targets">
              {plan.targets.map((target) => (
                <li key={target.id}>
                  <span className="status-dot neutral" />
                  <strong>{target.name}</strong>
                </li>
              ))}
            </ul>
            {(plan?.destructive ?? action.destructive) && (
              <div className="desk-alert danger">
                <p>{t.destructive}</p>
                <label>
                  {t.typeConfirm} <strong>{word}</strong>
                  <input
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                    autoComplete="off"
                    autoFocus
                  />
                </label>
              </div>
            )}
          </div>
          <footer>
            <button
              className="button"
              disabled={busy}
              onClick={() => setPlan(null)}
            >
              {t.back}
            </button>
            <button
              className={`button ${(plan?.destructive ?? action.destructive) ? "destructive" : "primary"}`}
              disabled={
                busy ||
                (mustCompare && !compared) ||
                ((plan?.destructive ?? action.destructive) &&
                  confirmation !== word)
              }
              onClick={() => void apply()}
            >
              {busy ? t.preparing : action.id === "server.set-xray-version" ? operator.saveXray : t.confirm}
            </button>
          </footer>
        </>
      )}
      {autoStarted.current && !jobId && (
        <div className="desk-form" role="status">
          {t.preparing}
          <progress aria-label={t.preparing} />
        </div>
      )}
      {jobId && (
        <>
          <div className="desk-form" aria-live="polite">
            <h3 ref={outcome}>{job ? operationLabel(job.state, language, job.code) : t.queued}</h3>
            {delivered && share}
            {updatesUnavailable && !terminal && <p>{operator.jobs}</p>}
            {job ? (
              <OperationProgress job={job} entries={log?.(job.id)} language={language} folded={delivered} />
            ) : (
              <progress className="desk-slim-progress" aria-label={t.queued} max={1} value={0} />
            )}
            {terminal && action.mutation && (
              <OperationNotes result={result} failed={!succeeded} language={language} onDeploy={onDeployServer} />
            )}
            {terminal && !succeeded && failureCode && (
              <div className="desk-alert danger">
                <p>{errorMessage(new Error(failureCode), language)}</p>
                <details>
                  <summary>{t.details}</summary>
                  <code>{failureCode}</code>
                </details>
              </div>
            )}
            {terminal && !succeeded && action.id === "user.subscription.create" &&
              job?.steps.some((step) => step.state === "succeeded") && <p>{t.subscriptionResumeHint}</p>}
            <ul className="desk-targets">
              {job?.steps.map((step) => (
                <li key={step.target.id}>
                  <span
                    className={`status-dot ${step.state === "succeeded" ? "ok" : step.state === "blocked" ? "neutral" : step.code ? "danger" : "warn"}`}
                  />
                  <strong>{step.target.name}</strong>
                  <span>
                    {progressStepLabel(job, step, language)}
                    {!terminal && stepActiveStates.has(step.state) && (() => {
                      const since = stepSince(log?.(job.id), step.target.name, step.state);
                      return since === undefined ? null : <small className="desk-elapsed"> · {elapsed(Date.now() - since)}</small>;
                    })()}
                  </span>
                  {step.code && (
                    <details>
                      <summary>{t.details}</summary>
                      <code>{step.code}</code>
                    </details>
                  )}
                </li>
              ))}
            </ul>
            {!delivered && share}
            {result && <OperationOutput result={result} action={action.id} language={language} />}
            {resultFailed && <p>{operator.fetchResultError}</p>}
            {terminal && !succeeded && mustCompare && !(outdated && onTakeOver) && (
              <HeldConfirm language={language} unknown={held === "unknown"} compared={compared} onCompared={setCompared} />
            )}
          </div>
          <footer>
            {!terminal && job?.cancellable && (
              <button
                className="button"
                onClick={() => void desk.cancel(jobId).then(() => onStarted()).catch(setError)}
              >
                {t.cancel}
              </button>
            )}
            {succeeded && action.id === "user.link" && onCheck && selectedServer && values.username && (
              <button className="button" onClick={() => onCheck(values.username, selectedServer.name, values.profile ?? "")}>
                {invitationCopy(language).check}
              </button>
            )}
            {terminal && action.id === "user.link" && (
              <button
                className="button"
                onClick={() => {
                  autoStarted.current = false;
                  setPlan(null);
                  setJobId("");
                  setResult(null);
                  setResultFailed(false);
                  key.current = requestKey();
                }}
              >
                {t.profile}
              </button>
            )}
            {terminal && !succeeded && !(outdated && onTakeOver) && (
              <button className="button" disabled={busy || (mustCompare && !compared && job?.code !== "STALE_PLAN")} onClick={() => void resume()}>
                {job?.code === "STALE_PLAN" ? t.review : repeatableCheck ? operator.runAgain : t.resume}
              </button>
            )}
            {succeeded && action.id === "server.set-xray-version" && selectedServer && (
              <button className="button" onClick={() => onReviewDeploy(selectedServer.name)}>
                {operator.reviewDeploy}
              </button>
            )}
            <button className="button" onClick={onViewActivity}>{operator.activity}</button>
            <button className={outdated && onTakeOver ? "button" : "button primary"} onClick={onClose}>
              {job && !terminal ? operator.background : t.close}
            </button>
            {/* A repeat is refused again until the person has looked at the difference. */}
            {outdated && onTakeOver && (
              <button className="button primary" onClick={() => onTakeOver(refused)}>{tasks.seeDifference}</button>
            )}
          </footer>
        </>
      )}
    </dialog>
  );
}

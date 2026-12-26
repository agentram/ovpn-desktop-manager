import { useEffect, useRef, useState } from "react";
import type { Server } from "../api";
import { uiCopy, errorMessage, fill, messages, serversCopy } from "./strings";
import { installPlan, joinablePools, poolTargets } from "./serversModel";
import { desk } from "./api";
import { diagnosticChecks } from "./operator";
import type { ActionRequest, Job, Result } from "./api";
import type { Language } from "./strings";
import { asksToCompare, sendsSubscriptions } from "./copyModel";
import type { Held } from "./copyModel";
import { HeldConfirm } from "./HeldSubscriptions";
import { requestKey } from "./model";
import { OperationNotes } from "./OperationNotes";
import { JobProgress } from "./OperationStatus";
import { usePanelJobs } from "./usePanelJobs";
import type { PanelHost } from "./panelJobs";

// The wizard sends the same structured plans used by individual management actions.
export function ServerWizard({
  language,
  servers,
  onClose,
  onViewActivity,
  onChanged,
  onStarted,
  onFirstPerson,
  hasUsers,
  held,
  onDeployServer,
  panel,
}: {
  language: Language;
  servers: Server[];
  onClose: () => void;
  onViewActivity: () => void;
  onChanged: () => void;
  onStarted: (job: Job) => void;
  /** Opens the panel that creates a person and shows the QR code. */
  onFirstPerson: () => void;
  hasUsers: boolean;
  /** Subscriptions wait after a restore, and the apply of a pool can send them. */
  held: Held;
  onDeployServer: (server: string) => void;
  panel?: PanelHost;
}) {
  const t = messages(language);
  const ui = uiCopy(language);
  const [role, setRole] = useState("vpn");
  const [preset, setPreset] = useState("ru");
  const [backends, setBackends] = useState<string[]>([]);
  const [pool, setPool] = useState("");
  const [registered, setRegistered] = useState(false);
  const pools = joinablePools(servers);
  const sc = serversCopy(language);
  const eligibleBackends = servers.filter(
    (server) =>
      server.role === "vpn" &&
      server.enabled &&
      server.profiles.includes("vless-reality-tcp-vision"),
  );
  const ref = useRef<HTMLDialogElement>(null);
  const alive = useRef(true);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [name, setName] = useState("");
  const [host, setHost] = useState("");
  const [domain, setDomain] = useState("");
  const [user, setUser] = useState("root");
  const [port, setPort] = useState("22");
  const [identity, setIdentity] = useState("");
  const [login, setLogin] = useState<"key" | "password">("key");
  const [password, setPassword] = useState("");
  // The login with the password failed: the step with the host key asks for it again.
  const [askAgain, setAskAgain] = useState(false);
  // How many steps of the installation have succeeded: a retry goes on after them.
  const installed = useRef(0);
  // What the check of the server found, when it stops the installation.
  const [report, setReport] = useState<Result | null>(null);
  const problems = report ? diagnosticChecks(report).filter((check) => check.status === "fail" || check.status === "warn") : [];
  // What an installation step that failed warns about.
  const [failed, setFailed] = useState<Result | null>(null);
  // What the steps that succeeded reported, until the wizard is closed: the last page shows it too.
  const [reported, setReported] = useState<string[]>([]);
  const [unread, setUnread] = useState(false);
  const [compared, setCompared] = useState(false);
  const [hostAsks, setHostAsks] = useState(false);
  const mustCompare = hostAsks || (held !== "no" && installPlan(role, name, backends, pool).some((request) =>
    sendsSubscriptions(request.action, [...request.arguments, ...backends, ...(pool ? poolTargets(pool, servers) : [])], servers)));
  const [registeredPort, setRegisteredPort] = useState("");
  const [reviewedPort, setReviewedPort] = useState("");
  const [sshVerified, setSSHVerified] = useState(false);
  const portChanged = registeredPort !== port;
  const [keys, setKeys] = useState<{ fingerprint: string; line: string }[]>([]);
  const [fingerprint, setFingerprint] = useState("");
  const [job, setJob] = useState<Job | null>(null);
  useEffect(() => {
    ref.current?.showModal();
    return () => {
      alive.current = false;
      ref.current?.close();
    };
  }, []);
  const shown = usePanelJobs(panel);
  async function run(input: ActionRequest): Promise<Result> {
    const plan = await desk.plan(input);
    const started = await desk.start(plan, requestKey(), compared);
    if (alive.current) setJob(started);
    shown.started(started);
    onStarted(started);
    const deadline = Date.now() + 20 * 60 * 1000;
    while (Date.now() < deadline) {
      const rows = await desk.jobs();
      const current = rows.find((row) => row.id === started.id);
      if (current && alive.current) setJob(current);
      if (current && !["queued", "running"].includes(current.state)) {
        // The wizard polls faster than the workspace: its end is shown here first.
        shown.ended(current.id);
        onChanged();
        if (current.state !== "succeeded") {
          const found = await desk.result(current.id).catch(() => null);
          if (alive.current) (input.action === "server.test" ? setReport : setFailed)(found);
          throw new Error(
            current.steps.find((s) => s.code)?.code ||
              current.code ||
              "APPLY_UNVERIFIED",
          );
        }
        const found = await desk.result(current.id).catch(() => null);
        if (!found) {
          if (input.action === "server.inspect") throw new Error("OPERATION_RESULT_UNAVAILABLE");
          // The step has succeeded and is not repeated, but the person hears that a warning can be missing.
          if (alive.current && input.action !== "server.test") setUnread(true);
          return {};
        }
        const lines = input.action === "server.test" ? [] : (found.text ?? "").split("\n");
        if (alive.current) setReported((old) => [...new Set([...old, ...lines])]);
        return found;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error("INTERRUPTED");
  }
  async function execute(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setReport(null);
    setFailed(null);
    try {
      await work();
    } catch (e) {
      if (alive.current && asksToCompare(e)) {
        setHostAsks(true);
        setCompared(false);
      }
      if (alive.current) setError(e);
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function inspectKeys() {
    const result = await run({
      action: "server.inspect",
      values: { host, "ssh-port": port },
      arguments: [],
    });
    const found = result.data as { fingerprint: string; line: string }[];
    if (!Array.isArray(found) || !found.length)
      throw new Error("SSH_HOST_UNREACHABLE");
    setKeys(found);
    setFingerprint(found[0].fingerprint);
    setReviewedPort(port);
  }
  async function inspect() {
    await execute(async () => {
      if (servers.some((server) => server.name === name.trim())) throw new Error("SERVER_NAME_TAKEN");
      await inspectKeys();
      setAskAgain(false);
      setStep(1);
    });
  }
  async function check() {
    await run({ action: "server.test", values: { json: "true" }, arguments: [name] });
  }
  async function retest() {
    await execute(async () => {
      if (portChanged && reviewedPort !== port) {
        await inspectKeys();
        return;
      }
      await run({
        action: "server.set-ssh",
        arguments: [name],
        values: {
          "ssh-user": user,
          "ssh-port": port,
          "ssh-identity": identity,
          ...(portChanged ? { "trust-fingerprint": fingerprint } : {}),
        },
      });
      setRegisteredPort(port);
      await check();
      setSSHVerified(true);
    });
  }
  async function addServer(key: string) {
    await run({
        action: "server.add",
        values: {
          name,
          role,
          "proxy-preset": role === "proxy" ? preset : "",
          host,
          domain: domain.trim() || host,
          "ssh-user": user,
          "ssh-port": port,
          "ssh-identity": key,
          "trust-fingerprint": fingerprint,
        },
        arguments: [],
    });
    if (alive.current) {
      setRegistered(true);
      setRegisteredPort(port);
    }
  }
  async function installSteps() {
    for (const request of installPlan(role, name, backends, pool).slice(installed.current)) {
      // Closing the panel stops before the next step; what already ran stays
      // and the server card offers Install or Apply to finish.
      if (!alive.current) return;
      try {
        await run(request);
      } catch (failure) {
        if (alive.current && failure instanceof Error && failure.message === "SERVER_NOT_READY") {
          setSSHVerified(false);
          setStep(2);
          await check();
        }
        throw failure;
      }
      installed.current++;
    }
    if (alive.current) setStep(3);
  }
  // Step 2 in one action: save the server with the reviewed host key, confirm
  // SSH access, then install. A failed SSH check stops before any install and
  // offers to fix the SSH settings without saving the server again.
  async function trustAndInstall() {
    await execute(async () => {
      if (!registered) {
        let key = identity;
        if (login === "password") {
          // One try for each password that was typed.
          setPassword("");
          try {
            key = (await desk.installAccess({ host, port: Number(port), user, password, fingerprint })).identity;
          } catch (failure) {
            if (alive.current) setAskAgain(true);
            throw failure;
          }
          if (!alive.current) return;
          setIdentity(key);
          setLogin("key");
          setAskAgain(false);
        }
        await addServer(key);
        if (!alive.current) return;
      }
      try {
        await check();
      } catch (failure) {
        if (alive.current) setStep(2);
        throw failure;
      }
      if (alive.current) setSSHVerified(true);
      await installSteps();
    });
  }
  async function install() {
    await execute(installSteps);
  }
  return (
    <dialog
      ref={ref}
      className="desk-dialog"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header>
        <div>
          <small>
            {step < 3 ? fill(sc.steps, { n: step === 0 ? 1 : 2 }) : t.serverSetup}
          </small>
          <h2>{step === 0 ? t.addServer : step < 3 ? sc.verifyInstall : t.serverReady}</h2>
        </div>
        <button className="icon-button" aria-label={t.close} onClick={onClose}>
          ×
        </button>
      </header>
      {error !== null && (
        <div className="desk-alert danger" role="alert">
          <p>{errorMessage(error, language)}</p>
          <details>
            <summary>{t.details}</summary>
            <code>
              {error instanceof Error ? error.message : "SSH_ACCESS_FAILED"}
            </code>
          </details>
        </div>
      )}
      {failed && <div className="desk-form"><OperationNotes result={failed} failed language={language} onDeploy={onDeployServer} /></div>}
      <div className="desk-form">
        <OperationNotes result={{ text: reported.join("\n") }} failed={false} language={language} onDeploy={onDeployServer} />
        {unread && <p className="desk-alert warn" role="status">{sc.resultUnread}</p>}
      </div>
      {problems.length > 0 && (
        <section className="desk-form" aria-label={sc.fixFirst}>
          <h3>{sc.fixFirst}</h3>
          <ul className="desk-targets">
            {problems.map((check) => (
              <li key={check.name}>
                <span className={`status-dot ${check.status === "fail" ? "danger" : "warn"}`} />
                <strong>{check.name}</strong>
                <span>
                  {check.message}
                  {check.hint && <small> {check.hint}</small>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="desk-form">
        {step === 0 && (
          <form
            id="server-address"
            onSubmit={(event) => {
              event.preventDefault();
              void inspect();
            }}
            className="desk-form"
          >
            <p>{t.serverAddressHint}</p>
            <label>
              {ui.serverPurpose}
              <select value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="vpn">{ui.standardServer}</option>
                <option value="proxy">{ui.proxyServer}</option>
              </select>
            </label>
            {role === "proxy" && (
              <>
                <label>
                  {ui.routingPreset}
                  <select
                    value={preset}
                    onChange={(e) => setPreset(e.target.value)}
                  >
                    <option value="ru">RU</option>
                    <option value="cn">CN</option>
                  </select>
                </label>
                <fieldset className="desk-backend-choices">
                  <legend>{ui.backendChoice}</legend>
                  <p>{ui.backendChoiceHint}</p>
                  {eligibleBackends.map((server) => (
                    <label key={server.id}>
                      <input
                        type="checkbox"
                        checked={backends.includes(server.name)}
                        onChange={(e) =>
                          setBackends((old) =>
                            e.target.checked
                              ? [...old, server.name]
                              : old.filter((name) => name !== server.name),
                          )
                        }
                      />
                      {server.name}
                    </label>
                  ))}
                  {!eligibleBackends.length && <p>{ui.noBackends}</p>}
                </fieldset>
                <p>{ui.proxyWarning}</p>
              </>
            )}
            {role === "vpn" && pools.length > 0 && (
              <label>
                {sc.joinPool}
                <select value={pool} onChange={(e) => setPool(e.target.value)}>
                  <option value="">{sc.noPool}</option>
                  {pools.map((entry) => (
                    <option key={entry.id} value={entry.name}>
                      {entry.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {t.name}
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
              />
            </label>
            <label>
              {t.address}
              <input
                required
                value={host}
                onChange={(e) => setHost(e.target.value)}
                autoComplete="off"
                placeholder="server.example.com"
              />
            </label>
            <label>
              {t.domain}
              <input
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                autoComplete="off"
                placeholder="connect.example.com"
              />
              <small>{sc.domainHint}</small>
            </label>
            <label>
              {t.sshUser}
              <input
                required
                value={user}
                onChange={(e) => setUser(e.target.value)}
                autoComplete="off"
              />
            </label>
            <label>
              {sc.loginChoice}
              <select
                value={login}
                onChange={(e) => {
                  setLogin(e.target.value as "key" | "password");
                  setPassword("");
                }}
              >
                <option value="key">{sc.loginKey}</option>
                <option value="password">{sc.loginPassword}</option>
              </select>
            </label>
            {login === "password" ? (
              <label>
                {sc.password}
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="off"
                />
                <small>{sc.passwordHint}</small>
              </label>
            ) : (
              <label>
                {t.sshIdentity}
                <input
                  value={identity}
                  onChange={(e) => setIdentity(e.target.value)}
                  autoComplete="off"
                  placeholder={t.sshAgentHint}
                />
              </label>
            )}
            <details>
              <summary>{t.advanced}</summary>
              <label>
                {t.port}
                <input
                  type="number"
                  min="1"
                  max="65535"
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                />
              </label>
            </details>
          </form>
        )}
        {step === 1 && (
          <>
            <h3>
              {name} · {host}
            </h3>
            <p>{t.hostTrustHint}</p>
            <label>
              {t.fingerprint}
              <select
                value={fingerprint}
                disabled={registered}
                onChange={(e) => setFingerprint(e.target.value)}
              >
                {keys.map((k) => (
                  <option key={k.fingerprint}>{k.fingerprint}</option>
                ))}
              </select>
            </label>
            <code>{fingerprint}</code>
            {login === "password" && askAgain && (
              <label>
                {sc.password}
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
                <small>{sc.passwordHint}</small>
              </label>
            )}
            <p>{t.serverRegistrationHint}</p>
            <p>{t.installHint}</p>
            <p>{sc.methodsAfterInstall}</p>
            {role === "vpn" && pool && (
              <>
                <p>{sc.joinPoolHint}</p>
                <p>{fill(sc.joinPoolTargets, { names: poolTargets(pool, servers).join(", ") })}</p>
              </>
            )}
            {role === "proxy" && <p>{ui.haApplyHint}</p>}
          </>
        )}
        {step === 2 && (
          <>
            <h3>{name}</h3>
            {!sshVerified && (
              <form
                id="server-ssh-retry"
                className="desk-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void retest();
                }}
              >
                <label>
                  {t.sshUser}
                  <input required value={user} onChange={(e) => setUser(e.target.value)} autoComplete="off" />
                </label>
                <label>
                  {t.sshIdentity}
                  <input value={identity} onChange={(e) => setIdentity(e.target.value)} autoComplete="off" placeholder={t.sshAgentHint} />
                </label>
                <label>
                  {t.port}
                  <input required type="number" min="1" max="65535" value={port} onChange={(e) => {
                    setPort(e.target.value);
                    setReviewedPort("");
                  }} />
                </label>
                {portChanged && reviewedPort === port && (
                  <label>
                    {t.hostTrustHint}
                    <select value={fingerprint} onChange={(e) => setFingerprint(e.target.value)}>
                      {keys.map((key) => <option key={key.fingerprint}>{key.fingerprint}</option>)}
                    </select>
                  </label>
                )}
              </form>
            )}
            <p>{t.installHint}</p>
            {role === "proxy" && (
              <>
                <p>{ui.haApplyHint}</p>
                <ul className="desk-targets">
                  {backends.map((name) => (
                    <li key={name}>{name}</li>
                  ))}
                  <li>
                    {name} · {ui.entry}
                  </li>
                </ul>
                <p>{ui.proxyWarning}</p>
              </>
            )}
            <ul className="desk-targets">
              <li>{host}</li>
              {domain && domain !== host && <li>{domain}</li>}
            </ul>
          </>
        )}
        {step === 3 && (
          <div className="desk-success">
            <span className="status-dot ok" />
            <h3>{t.serverReady}</h3>
            <p>{t.serverReadyHint}</p>
          </div>
        )}
        {(step === 1 || step === 2) && mustCompare && !busy && (
          <HeldConfirm language={language} unknown={held === "unknown"} compared={compared} onCompared={setCompared} />
        )}
        {busy && (
          <div role="status" aria-live="polite">
            {job ? <JobProgress job={job} language={language} /> : <progress aria-label={t.preparing} />}
          </div>
        )}
      </div>
      <footer>
        <button className="button" onClick={busy ? onViewActivity : onClose}>
          {busy ? t.activity : t.cancel}
        </button>
        {step === 0 && (
          <button
            type="submit"
            form="server-address"
            className="button primary"
            disabled={busy || (role === "proxy" && !backends.length)}
          >
            {t.continue}
          </button>
        )}
        {step === 1 && !registered && !busy && (
          <button
            className="button"
            onClick={() => {
              setError(null);
              setStep(0);
            }}
          >
            {t.back}
          </button>
        )}
        {step === 1 && (
          <button
            className="button primary"
            disabled={busy || (mustCompare && !compared) || (login === "password" && !password)}
            onClick={() => void trustAndInstall()}
          >
            {sc.trustInstall}
          </button>
        )}
        {step === 2 && (
          <button
            className="button primary"
            disabled={busy || (mustCompare && !compared) || !sshVerified}
            onClick={() => void install()}
          >
            {t.installServer}
          </button>
        )}
        {step === 2 && !sshVerified && (
          <button className="button" type="submit" form="server-ssh-retry" disabled={busy}>
            {portChanged && reviewedPort !== port ? t.continue : portChanged ? t.trustContinue : t.retry}
          </button>
        )}
        {step === 3 && (
          <button className={`button ${role === "vpn" ? "" : "primary"}`} onClick={onClose}>
            {t.done}
          </button>
        )}
        {step === 3 && role === "vpn" && (
          <button className="button primary" onClick={onFirstPerson}>
            {hasUsers ? sc.nextPerson : sc.firstPerson}
          </button>
        )}
      </footer>
    </dialog>
  );
}

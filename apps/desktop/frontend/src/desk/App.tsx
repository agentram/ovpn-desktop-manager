import { useCallback, useEffect, useRef, useState } from "react";
import { backend, observerBackend, emptyObserver } from "../api";
import type { Server, User } from "../api";
import { desk, emptySnapshot } from "./api";
import type { Action, Job, Snapshot } from "./api";
import { ServerWizard } from "./ServerWizard";
import { ActionBrowser } from "./ActionBrowser";
import { uiCopy } from "./uiCopy";
import { actionValues, diagnosticCode, operatorCopy } from "./operator";
import { QuickActions } from "./QuickActions";
import { OperationsRail } from "./OperationStatus";
import { toolName } from "./toolModel";
import { ActionDialog } from "./ActionDialog";
import type { Selection } from "./ActionDialog";
import { Activity, Detail, Overview, Servers, Users } from "./components";
import { actionName, errorMessage, messages } from "./i18n";
import { readFailure } from "./reads";
import type { Language } from "./i18n";

type ReadSource = "inventory" | "catalog" | "telemetry" | "history" | "jobs";

type View = "overview" | "users" | "servers" | "activity";
function preference(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
export function App() {
  const [language, setLanguage] = useState<Language>(() => {
    const value = preference("ovpn-desk.language", "en");
    return value === "ru" || value === "zh" ? value : "en";
  });
  const [theme, setTheme] = useState(() =>
    preference("ovpn-desk.theme", "dark") === "light" ? "light" : "dark",
  );
  const [view, setView] = useState<View>("overview");
  const [serverWizard, setServerWizard] = useState(false);
  const [settings, setSettings] = useState(false);
  const [servers, setServers] = useState<Server[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [catalog, setCatalog] = useState<Action[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [observation, setObservation] = useState(emptyObserver);
  const [snapshot, setSnapshot] = useState<Snapshot>(emptySnapshot);
  const [busy, setBusy] = useState(true);
  const [readErrors, setReadErrors] = useState<Partial<Record<ReadSource, unknown>>>({});
  const [snapshotReady, setSnapshotReady] = useState(false);
  const [inventoryReady, setInventoryReady] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [detail, setDetail] = useState<{ user?: User; server?: Server } | null>(
    null,
  );
  const [version, setVersion] = useState("");
  const [workerVersion, setWorkerVersion] = useState("");
  const mounted = useRef(true);
  const pendingReads = useRef(new Set<ReadSource>());
  const readFailures = useRef<Partial<Record<ReadSource, number>>>({});
  const jobRevision = useRef(0);
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const t = messages(language);
  const operator = operatorCopy(language);
  useEffect(() => {
    document.documentElement.lang = language;
    try {
      localStorage.setItem("ovpn-desk.language", language);
    } catch {}
  }, [language]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("ovpn-desk.theme", theme);
    } catch {}
  }, [theme]);
  useEffect(() => {
    if (settings) settingsDialog.current?.showModal();
    else settingsDialog.current?.close();
  }, [settings]);
  const read = useCallback(async function attempt(source: ReadSource, task: () => Promise<void>): Promise<void> {
    if (pendingReads.current.has(source)) return;
    pendingReads.current.add(source);
    try {
      await task();
      readFailures.current[source] = 0;
      if (mounted.current) setReadErrors((current) => {
        if (!(source in current)) return current;
        const next = { ...current };
        delete next[source];
        return next;
      });
    } catch (failure) {
      const next = readFailure(readFailures.current[source] ?? 0);
      readFailures.current[source] = next.failures;
      if (next.retryAfterMs !== null) {
        setTimeout(() => {
          if (mounted.current) void attempt(source, task);
        }, next.retryAfterMs);
      } else if (mounted.current) {
        setReadErrors((current) => ({ ...current, [source]: failure }));
      }
    } finally {
      pendingReads.current.delete(source);
    }
  }, []);
  const refresh = useCallback(() => read("inventory", async () => {
    try {
      let cursor = "";
      const nodes: Server[] = [];
      do {
        const page = await backend.servers(cursor);
        nodes.push(...page.items);
        cursor = page.nextCursor ?? "";
      } while (cursor);
      const people: User[] = [];
      cursor = "";
      do {
        const page = await backend.users(cursor);
        people.push(...page.items);
        cursor = page.nextCursor ?? "";
      } while (cursor);
      if (mounted.current) {
        setServers(nodes);
        setUsers(people);
        setInventoryReady(true);
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }), [read]);
  const refreshCatalog = useCallback(() => read("catalog", async () => {
    const next = await desk.catalog();
    if (mounted.current) setCatalog(next);
    void backend.hello().then(({ engineVersion }) => {
      if (mounted.current) setWorkerVersion(engineVersion);
    }).catch(() => {
      if (mounted.current) setWorkerVersion("");
    });
  }), [read]);
  const refreshJobs = useCallback(() => read("jobs", async () => {
    const revision = jobRevision.current;
    const next = await desk.jobs();
    if (mounted.current && revision === jobRevision.current) setJobs(next);
  }), [read]);
  const refreshSnapshot = useCallback(() => read("telemetry", async () => {
    const next = await desk.snapshot();
    if (mounted.current) {
      setSnapshot(next);
      setSnapshotReady(true);
    }
  }), [read]);
  const refreshHistory = useCallback(() => read("history", async () => {
    const next = await observerBackend.status();
    if (mounted.current) setObservation(next);
  }), [read]);
  const retry = {
    inventory: refresh,
    catalog: refreshCatalog,
    jobs: refreshJobs,
    telemetry: refreshSnapshot,
    history: refreshHistory,
  };
  useEffect(() => {
    mounted.current = true;
    void backend.appVersion().then((appVersion) => {
      if (mounted.current) setVersion(appVersion);
    }).catch(() => {});
    const refreshWorkspace = () => {
      void refresh();
      void refreshCatalog();
      void refreshJobs();
      void refreshSnapshot();
      void refreshHistory();
    };
    refreshWorkspace();
    const inventory = setInterval(refresh, 30000);
    const changes = setInterval(refreshJobs, 2000);
    const readings = setInterval(refreshSnapshot, 5000);
    const history = setInterval(refreshHistory, 5000);
    function wake() {
      if (document.visibilityState === "visible") refreshWorkspace();
    }
    document.addEventListener("visibilitychange", wake);
    return () => {
      mounted.current = false;
      clearInterval(inventory);
      clearInterval(changes);
      clearInterval(readings);
      clearInterval(history);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [refresh, refreshCatalog, refreshJobs, refreshSnapshot, refreshHistory]);
  const completed = jobs
    .filter((job) => job.finishedAt)
    .map((job) => `${job.id}/${job.finishedAt}`)
    .join("|");
  useEffect(() => {
    if (completed) void refresh();
  }, [completed, refresh]);
  function onJobChange(job?: Job) {
    if (job) {
      jobRevision.current++;
      setJobs((old) => [job, ...old.filter((item) => item.id !== job.id)]);
    }
    void refreshJobs();
  }
  function choose(
    id: string,
    values: Record<string, string> = {},
    args: string[] = [],
  ) {
    if (id === "server.add") {
      setServerWizard(true);
      return;
    }
    const action = catalog.find((action) => action.id === id);
    if (!action) return;
    setDetail(null);
    setSelection({ action, values: actionValues(action, values), arguments: args });
  }
  async function configure(enabled: boolean) {
    setError(null);
    try {
      setSnapshot(await desk.configure(enabled));
      void refreshSnapshot();
    } catch (error) {
      setError(error);
    }
  }
  async function installTool(engine: string) {
    setError(null);
    try {
      const started = await observerBackend.install(engine);
      setObservation((current) => ({
        ...current,
        jobs: [started, ...current.jobs.filter((job) => job.id !== started.id)],
      }));
      void refreshHistory();
    } catch (error) {
      setError(error);
    }
  }
  function onAction(value: Selection) {
    setDetail(null);
    setSettings(false);
    setSelection({ ...value, values: actionValues(value.action, value.values) });
  }
  const visibleSnapshot = "telemetry" in readErrors ? { ...snapshot, running: false } : snapshot;
  const isQuickActionAvailable = (id: string) =>
    catalog.some((action) => action.id === id) &&
    (id === "server.add" || (servers.some((server) => server.enabled) &&
      (id !== "user.probe" || users.length > 0)));
  const title = view === "overview" ? t.welcome : t[view];
  return (
    <div className="desk-shell">
      <aside className="desk-sidebar">
        <button
          className="desk-brand"
          onClick={() => setView("overview")}
          aria-label="OVPN Desk"
        >
          <img src="/brand/ovpn.svg" alt="OVPN" />
          <span>
            OVPN<small>DESK</small>
          </span>
        </button>
        <nav aria-label="Workspace">
          {(["overview", "users", "servers", "activity"] as View[]).map(
            (item) => (
              <button
                key={item}
                aria-current={view === item ? "page" : undefined}
                onClick={() => {
                  setView(item);
                  setSettings(false);
                }}
              >
                <span aria-hidden>
                  {
                    { overview: "◫", users: "♙", servers: "▤", activity: "⌁" }[
                      item
                    ]
                  }
                </span>
                {t[item]}
              </button>
            ),
          )}
        </nav>
        <div className="desk-sidebar-bottom">
          <span className="desk-local-dot" />
          {t.current}
          <button onClick={() => setSettings(true)}>⚙ {t.settings}</button>
          <small>OVPN Desk {version}</small>
        </div>
      </aside>
      <div className="desk-body">
        <header className="desk-topbar">
          <span>
            OVPN Desk <span>/</span> {t[view]}
          </span>
          <button
            className="button"
            disabled={busy}
            onClick={() => {
              void refresh();
              void refreshCatalog();
              void refreshSnapshot();
              void refreshHistory();
              void refreshJobs();
            }}
          >
            {t.refresh}
          </button>
        </header>
        <OperationsRail jobs={jobs} tools={observation.jobs} language={language} onActivity={() => setView("activity")} />
        <main className="desk-main">
          <div className="desk-heading">
            <div>
              <h1>{title}</h1>
              {view === "overview" && <p>{t.intro}</p>}
            </div>
            <div className="desk-heading-actions">
              {view === "servers" ? (
                <button
                  className="button primary"
                  disabled={!catalog.length}
                  onClick={() =>
                    choose("server.add", {
                      "ssh-user": "root",
                      "ssh-identity": "",
                    })
                  }
                >
                  ＋ {t.addServer}
                </button>
              ) : view === "users" && catalog.some((action) => action.id === "user.subscription.create") ? (
                <>
                  <button className="button primary" onClick={() => choose("user.subscription.create")}>
                    ＋ {actionName("user.subscription.create", "Create subscription", language)}
                  </button>
                  <button className="button" onClick={() => choose("user.add")}>{t.addUser}</button>
                </>
              ) : (
                view === "users" && (
                  <button
                    className="button primary"
                    disabled={!catalog.length || !servers.length}
                    onClick={() => choose("user.add")}
                  >
                    ＋ {t.addUser}
                  </button>
                )
              )}
            </div>
          </div>
          {error !== null && (
            <p className="desk-alert danger" role="alert">{errorMessage(error, language)}</p>
          )}
          {(["inventory", "catalog", "telemetry", "jobs", "history"] as const)
            .filter((source) => source in readErrors && (source !== "history" || view === "activity" || settings))
            .map((source) => (
              <div className="desk-alert desk-read-notice" role="status" key={source}>
                <div>
                  <p>{operator[source]}</p>
                  {diagnosticCode(readErrors[source]) && <code>{diagnosticCode(readErrors[source])}</code>}
                </div>
                <button className="button" onClick={() => void retry[source]()}>{operator.tryAgain}</button>
              </div>
            ))}
          {view === "overview" && (
            <QuickActions language={language} isAvailable={isQuickActionAvailable} onChoose={choose} />
          )}
          {snapshotReady && (
            <section className={`desk-monitor-banner ${snapshot.enabled ? "enabled" : ""}`}>
              <div>
                <span className={`status-dot ${visibleSnapshot.running && snapshot.enabled ? "ok" : "neutral"}`} />
                <strong>
                  {"telemetry" in readErrors || (snapshot.enabled && !snapshot.running)
                    ? t.unknown
                    : snapshot.enabled ? t.autoRunning : t.autoPaused}
                </strong>
                <small>{snapshot.enabled ? `${t.coverage} ${snapshot.checked} / ${snapshot.total}` : t.autoHint}</small>
              </div>
              <button className="button" onClick={() => void configure(!snapshot.enabled)}>
                {snapshot.enabled ? t.pauseAuto : t.enableAuto}
              </button>
            </section>
          )}
          {!inventoryReady && view !== "activity" ? (
            !("inventory" in readErrors) && <p role="status">{operator.startDetails}…</p>
          ) : view === "overview" ? (
            <Overview
              language={language}
              servers={servers}
              users={users}
              snapshot={visibleSnapshot}
              jobs={jobs}
              onView={setView}
              onUser={(user) => setDetail({ user })}
              onServer={(server) => setDetail({ server })}
            />
          ) : view === "users" ? (
            <Users
              language={language}
              users={users}
              servers={servers}
              snapshot={visibleSnapshot}
              onOpen={(user) => setDetail({ user })}
              onAdd={() => choose("user.add")}
            />
          ) : view === "servers" ? (
            <Servers
              language={language}
              servers={servers}
              snapshot={visibleSnapshot}
              onOpen={(server) => setDetail({ server })}
              onAdd={() =>
                choose("server.add", { "ssh-user": "root", "ssh-identity": "" })
              }
            />
          ) : (
            <Activity
              language={language}
              jobs={jobs}
              history={observation.history}
              nodes={servers}
              toolJobs={observation.jobs}
              onRefresh={() => void refreshJobs()}
            />
          )}
        </main>
        <footer className="desk-footer">
          <span>{snapshotReady && (snapshot.enabled ? t.checkInfo : t.autoPaused)}</span>
          <span>
            {visibleSnapshot.running && snapshot.active
              ? `${snapshot.active} ${t.checking}`
              : `OVPN Desk ${version}`}
          </span>
        </footer>
      </div>
      {serverWizard && (
        <ServerWizard
          servers={servers}
          language={language}
          onClose={() => {
            setServerWizard(false);
            void refresh();
          }}
          onViewActivity={() => {
            setServerWizard(false);
            setView("activity");
            void refreshJobs();
          }}
          onStarted={onJobChange}
          onChanged={() => {
            void refresh();
            void refreshJobs();
          }}
        />
      )}
      {selection && (
        <ActionDialog
          key={selection.action.id + JSON.stringify(selection.values)}
          selection={selection}
          language={language}
          servers={servers}
          users={users}
          jobs={jobs}
          updatesUnavailable={"jobs" in readErrors}
          workerVersion={workerVersion}
          onReviewDeploy={(server) => choose("deploy", {}, [server])}
          onClose={() => {
            setSelection(null);
            void refresh();
          }}
          onShare={(username) =>
            choose("user.link", { username })
          }
          onStarted={onJobChange}
          onViewActivity={() => {
            setSelection(null);
            setView("activity");
          }}
        />
      )}
      {detail && (
        <Detail
          language={language}
          {...detail}
          servers={servers}
          snapshot={visibleSnapshot}
          catalog={catalog}
          onAction={onAction}
          onRefresh={() => void refreshSnapshot()}
          onClose={() => setDetail(null)}
        />
      )}
      <dialog
        ref={settingsDialog}
        className="desk-dialog"
        onCancel={() => setSettings(false)}
      >
        <header>
          <h2>{t.settings}</h2>
          <button
            className="icon-button"
            aria-label={t.close}
            onClick={() => setSettings(false)}
          >
            ×
          </button>
        </header>
        <div className="desk-form">
          <label>
            {t.language}
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value as Language)}
            >
              <option value="en">English</option>
              <option value="ru">Русский</option>
              <option value="zh">简体中文</option>
            </select>
          </label>
          <label>
            {t.appearance}
            <select
              value={theme}
              onChange={(event) => setTheme(event.target.value)}
            >
              <option value="dark">{t.dark}</option>
              <option value="light">{t.light}</option>
            </select>
          </label>
          <section>
            <h3>{t.tools}</h3>
            <p>{t.toolHint}</p>
            <div className="desk-tool-status">
              {observation.tools.map((tool) => (
                <p key={tool.engine}>
                  <span
                    className={`status-dot ${tool.configured ? "ok" : "neutral"}`}
                  />
                  <strong>{toolName(tool.engine, language)}</strong> ·{" "}
                  {tool.version} ·{" "}
                  {tool.configured
                    ? uiCopy(language).installed
                    : uiCopy(language).notInstalled}
                </p>
              ))}
              {observation.jobs
                .filter(
                  (job) => job.kind === "install" && job.state === "running",
                )
                .map((job) => (
                  <p key={job.id} role="status">
                    {t.preparing} {job.engine}
                  </p>
                ))}
            </div>
            <div className="desk-detail-actions">
              <button
                className="button"
                onClick={() => void installTool("checker")}
              >
                {t.installChecker}
              </button>
              <button
                className="button"
                onClick={() => void installTool("knife")}
              >
                {t.installKnife}
              </button>
            </div>
          </section>
          <details>
            <summary>{t.advanced}</summary>
            <p>{t.advancedHint}</p>
            <ActionBrowser
              actions={catalog}
              language={language}
              onChoose={(action) => onAction({ action })}
            />
          </details>
          <small>
            {t.about} · {version}
          </small>
        </div>
        <footer>
          <button className="button primary" onClick={() => setSettings(false)}>
            {t.close}
          </button>
        </footer>
      </dialog>
    </div>
  );
}

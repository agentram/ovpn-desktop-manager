import { useEffect, useMemo, useRef, useState } from "react";
import { observerBackend } from "../api";
import type { Server, User } from "../api";
import { desk } from "./api";
import type { Job } from "./api";
import { ServerWizard } from "./ServerWizard";
import { activityCopy, copiesCopy, fill, uiCopy, operatorCopy, actionName, errorMessage, messages, subscriptionsCopy, usersCopy } from "./strings";
import { Subscriptions } from "./Subscriptions";
import { shareMode } from "./subscriptionModel";
import { actionValues, diagnosticCode } from "./operator";
import { QuickActions } from "./QuickActions";
import { OperationsChip, OperationToasts } from "./OperationStatus";
import { useOperationLog } from "./useOperationLog";
import { PanelJobs, trimToasts } from "./panelJobs";
import type { PanelHost } from "./panelJobs";
import { toolName } from "./toolModel";
import { ActionDialog } from "./ActionDialog";
import type { Selection } from "./ActionDialog";
import { Activity } from "./Activity";
import { Detail } from "./Detail";
import { Overview } from "./Overview";
import type { Notice } from "./Overview";
import { shareDefaults } from "./usersModel";
import { Servers } from "./Servers";
import { Users } from "./Users";
import { useWorkspace } from "./useWorkspace";
import { CopyDialog } from "./CopyDialog";
import { copyAge, copyNotice } from "./copyModel";
import { HeldSubscriptions } from "./HeldSubscriptions";
import { RestoreDialog } from "./RestoreDialog";
import { ProfileChange } from "./ProfileChange";
import type { MethodAction } from "./profileModel";
import { ServerCertificate } from "./ServerCertificate";
import { ServerSettings } from "./ServerSettings";
import { SubscriptionInfoDialog } from "./SubscriptionInfoDialog";
import { TakeOver } from "./TakeOver";
import { cardAction } from "./serversModel";
import { useCopies } from "./useCopies";
import { CommandPalette } from "./CommandPalette";
import type { Screen } from "./CommandPalette";
import { Icon } from "./Icons";
import { isPaletteShortcut, paletteShortcut } from "./palette";
import type { Language } from "./strings";

// Actions with a dialog of their own instead of the form made from the catalog.
const tasks: Record<string, "settings" | "takeOver" | "certificate" | "info" | "profile"> = {
  "server.settings": "settings",
  "server.set-settings": "settings",
  "server.take-over": "takeOver",
  "server.certificate": "certificate",
  "server.profile.enable": "profile",
  "server.profile.disable": "profile",
  "server.profile.switch": "profile",
  "subscription.info": "info",
  "subscription.set-info": "info",
};
const serverTasks = { settings: ServerSettings, takeOver: TakeOver, certificate: ServerCertificate };
/** Both actions of a pair open the same dialog, so a search lists one of them. */
const sameDialog = ["server.set-settings", "subscription.info"];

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
    const value = preference("xraykeeper-desk.language", "en");
    return value === "ru" || value === "zh" ? value : "en";
  });
  const [theme, setTheme] = useState(() =>
    preference("xraykeeper-desk.theme", "dark") === "light" ? "light" : "dark",
  );
  const [view, setView] = useState<View>("overview");
  const [serverWizard, setServerWizard] = useState(false);
  const [settings, setSettings] = useState(false);
  const [palette, setPalette] = useState(false);
  const [task, setTask] = useState<{ kind: (typeof tasks)[string]; action: string; server?: string; profile?: string } | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [selection, setSelection] = useState<(Selection & { turn: number }) | null>(null);
  const turns = useRef(0);
  const [detail, setDetail] = useState<{ user?: User; server?: Server } | null>(
    null,
  );
  const {
    servers, users, catalog, jobs, observation, snapshot, busy, readErrors,
    snapshotReady, inventoryReady, version, workerVersion,
    setSnapshot, setObservation,
    refresh, refreshJobs, refreshSnapshot, refreshHistory, refreshAll,
    retry, onJobChange,
  } = useWorkspace();
  const { status: copyStatus, failed: copyFailed, held, refresh: refreshCopies } = useCopies(
    `${servers.length}/${jobs.filter((job) => job.finishedAt).map((job) => job.id + job.finishedAt).join()}`,
  );
  // The list of users asks for the comparison; before the first answer the operation itself does.
  const heldBanner = held === "yes" || copyFailed;
  // Operations an open panel shows: their end is reported there, not as a notification.
  const panelJobs = useRef(new PanelJobs());
  const panelHost = useMemo<PanelHost>(() => ({
    started: (id) => panelJobs.current.started(id),
    ended: (id) => panelJobs.current.ended(id),
    closed: (ids) => panelJobs.current.closed(ids),
  }), []);
  const [toasts, setToasts] = useState<Job[]>([]);
  const operationLog = useOperationLog(jobs, (finished) => {
    const ended = panelJobs.current.unseen(finished);
    if (!ended.length) return;
    setToasts((current) => trimToasts([...ended, ...current.filter((item) => !ended.some((job) => job.id === item.id))]));
    for (const job of ended)
      if (job.state === "succeeded")
        setTimeout(() => setToasts((current) => current.filter((item) => item.id !== job.id)), 10_000);
  });
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const t = messages(language);
  const operator = operatorCopy(language);
  useEffect(() => {
    document.documentElement.lang = language;
    try {
      localStorage.setItem("xraykeeper-desk.language", language);
    } catch {}
  }, [language]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("xraykeeper-desk.theme", theme);
    } catch {}
  }, [theme]);
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!isPaletteShortcut(event)) return;
      event.preventDefault();
      setPalette((open) => !open);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (settings) settingsDialog.current?.showModal();
    else settingsDialog.current?.close();
  }, [settings]);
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
    if (action) onAction({ action, values, arguments: args });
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
  function openCopies() {
    setSettings(false);
    setDetail(null);
    setSelection(null);
    setCopyOpen(true);
  }
  function onAction(value: Selection, compared = false) {
    setDetail(null);
    setSettings(false);
    // After a restore the person first compares the list of users; the button is there.
    if (heldBanner && value.action.id === "subscription.sync" && !compared) {
      setSelection(null);
      setView("users");
      return;
    }
    const kind = tasks[value.action.id];
    const server = value.arguments?.[0] || value.values?.server || undefined;
    const profile = value.arguments?.[1] || undefined;
    // Without a method there is nothing to explain yet: the form asks for it.
    if (kind && (kind !== "profile" || (server && profile))) {
      setSelection(null);
      setTask({ kind, action: value.action.id, server, profile });
      return;
    }
    setSelection({ ...value, values: actionValues(value.action, value.values), compared, turn: ++turns.current });
  }
  // The next step after a dialog. A server of a pool is deployed through its entry.
  function nextStep(action: string, name: string, profile?: string) {
    setTask(null);
    setSelection(null);
    setServerWizard(false);
    const server = servers.find((item) => item.name === name);
    if (action === "server.show") {
      void refresh();
      if (server) setDetail({ server });
      return;
    }
    const apply = action === "deploy" && server
      ? cardAction({ ...server, deploy: server.deploy === "never" ? "never" : "pending" }, servers)
      : null;
    if (apply?.id) choose(apply.id, {}, [apply.target]);
    else if (apply && server) setDetail({ server });
    else choose(action, {}, profile ? [name, profile] : [name]);
  }
  const ServerTask = task && task.kind !== "info" && task.kind !== "profile" ? serverTasks[task.kind] : null;
  const cc = copiesCopy(language);
  const canRestore = copyStatus !== null && !servers.length && !users.length;
  const syncAction = catalog.find((action) => action.id === "subscription.sync");
  const notice = copyNotice(copyStatus, servers.length);
  const notices: Notice[] = [
    ...(held === "yes" ? [{ id: "held", tone: "warn", title: cc.heldTitle, text: cc.heldShort, label: cc.heldOpen, run: () => setView("users") }] : []),
    ...(notice ? [{
      id: "copy",
      tone: "warn",
      title: notice === "settings" ? cc.noticeSettings
        : notice === "clock" ? cc.noticeClock
        : notice === "never" ? cc.noticeNever
        : notice === "old" ? fill(cc.noticeOld, { age: copyAge(copyStatus!.lastAt, language) })
        : notice === "folderAway" ? cc.noticeFolderAway : cc.noticeFailed,
      text: notice === "settings" ? cc.noticeSettingsDetail
        : notice === "clock" ? cc.noticeClockDetail
        : notice === "never" ? cc.noticeNeverDetail
        : notice === "old" ? cc.noticeOldDetail
        : notice === "folderAway" ? cc.folderMissingAuto : cc.failedNext,
      label: ["never", "old", "clock"].includes(notice) ? cc.noticeOpen : cc.noticeLook,
      run: openCopies,
    }] : []),
  ];
  const visibleSnapshot = "telemetry" in readErrors ? { ...snapshot, running: false } : snapshot;
  const isQuickActionAvailable = (id: string) =>
    catalog.some((action) => action.id === id) &&
    (id === "server.add" || (servers.some((server) => server.enabled) &&
      (id !== "user.probe" || users.length > 0)));
  const title = view === "overview" ? t.welcome : t[view];
  // Once subscriptions are served and offer a server, new users get one.
  const createAction =
    shareMode(servers) === "subscription" && catalog.some((action) => action.id === "user.subscription.create")
      ? "user.subscription.create"
      : "user.add";
  const monitorBanner = snapshotReady ? (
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
  ) : null;
  return (
    <div className="desk-shell">
      <aside className="desk-sidebar">
        <button
          className="desk-brand"
          onClick={() => setView("overview")}
          aria-label="XrayKeeper Desk"
        >
          <img src={`${import.meta.env.BASE_URL}brand/xraykeeper.svg`} alt="XrayKeeper" />
          <span>
            XrayKeeper<small>DESK</small>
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
                <Icon name={item} />
                {t[item]}
              </button>
            ),
          )}
        </nav>
        <div className="desk-sidebar-bottom">
          <button onClick={() => setSettings(true)}>
            <Icon name="settings" />
            {t.settings}
          </button>
          <small>XrayKeeper Desk {version}</small>
        </div>
      </aside>
      <div className="desk-body">
        <header className="desk-topbar">
          <span>
            XrayKeeper Desk <span>/</span> {t[view]}
          </span>
          <div className="desk-topbar-actions">
          <OperationsChip jobs={jobs} tools={observation.jobs} language={language} onActivity={() => setView("activity")} />
          <button
            className="button desk-palette-button"
            onClick={() => setPalette(true)}
            aria-keyshortcuts="Meta+K Control+K"
          >
            <Icon name="search" />
            {uiCopy(language).paletteOpen}
            <kbd>{paletteShortcut()}</kbd>
          </button>
          <button
            className="button"
            disabled={busy}
            onClick={refreshAll}
          >
            {t.refresh}
          </button>
          </div>
        </header>
        <main className="desk-main">
          {view !== "overview" && <div className="desk-heading">
            <div>
              <h1>{title}</h1>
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
              ) : (
                view === "users" && (
                  <>
                    <button
                      className="button primary"
                      disabled={!catalog.length || !servers.some((server) => server.enabled)}
                      onClick={() => choose(createAction)}
                    >
                      ＋ {usersCopy(language).createAndShare}
                    </button>
                    {createAction === "user.subscription.create" ? (
                      <button className="button" onClick={() => choose("user.add")}>
                        {subscriptionsCopy(language).directAccess}
                      </button>
                    ) : (
                      catalog.some((action) => action.id === "user.subscription.create") && (
                        <button className="button" onClick={() => choose("user.subscription.create")}>
                          {actionName("user.subscription.create", "Create subscription", language)}
                        </button>
                      )
                    )}
                  </>
                )
              )}
            </div>
          </div>}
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
          {/* The list of users says it in its own words. */}
          {copyFailed && view !== "users" && (
            <div className="desk-alert desk-read-notice" role="status">
              <p>{cc.statusUnreadable}</p>
              <button className="button" onClick={() => void refreshCopies()}>{operator.tryAgain}</button>
            </div>
          )}
          {view !== "overview" && monitorBanner}
          {!inventoryReady && view !== "activity" ? (
            !("inventory" in readErrors) && <p role="status">{operator.startDetails}…</p>
          ) : view === "overview" ? (
            <Overview
              language={language}
              servers={servers}
              users={users}
              snapshot={visibleSnapshot}
              jobs={jobs}
              notices={notices}
              onRestore={canRestore ? () => setRestoreOpen(true) : undefined}
              monitor={monitorBanner}
              quickActions={
                <QuickActions language={language} isAvailable={isQuickActionAvailable} onChoose={choose} />
              }
              canChoose={(id) => catalog.some((action) => action.id === id)}
              onChoose={(id, values, args) => choose(id, values, args)}
              onView={setView}
              onUser={(user) => setDetail({ user })}
              onServer={(server) => setDetail({ server })}
            />
          ) : view === "users" ? (
            <>
              {heldBanner && syncAction && (
                <HeldSubscriptions
                  key={held}
                  language={language}
                  unknown={held === "unknown"}
                  onRetry={() => void refreshCopies()}
                  onSend={() => onAction({ action: syncAction }, true)}
                />
              )}
              <Subscriptions
                servers={servers}
                language={language}
                canChoose={(id) => catalog.some((action) => action.id === id)}
                onChoose={(id, values, args) => choose(id, values, args)}
              />
              <Users
                language={language}
                users={users}
                servers={servers}
                snapshot={visibleSnapshot}
                onOpen={(user) => setDetail({ user })}
                onAdd={() => choose(createAction)}
              />
            </>
          ) : view === "servers" ? (
            <Servers
              language={language}
              servers={servers}
              snapshot={visibleSnapshot}
              canChoose={(id) => catalog.some((action) => action.id === id)}
              onChoose={(id, values, args) => choose(id, values, args)}
              onOpen={(server) => setDetail({ server })}
              onRestore={canRestore ? () => setRestoreOpen(true) : undefined}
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
              reads={new Set(catalog.filter((action) => !action.mutation).map((action) => action.id))}
              held={held}
              onDeployServer={(server) => nextStep("deploy", server)}
              onRefresh={() => void refreshJobs()}
              onCreate={(action) => choose(action)}
            />
          )}
        </main>
        <footer className="desk-footer">
          <span>{snapshotReady && (snapshot.enabled ? t.checkInfo : t.autoPaused)}</span>
          <span>
            {visibleSnapshot.running && snapshot.active
              ? `${snapshot.active} ${t.checking}`
              : `XrayKeeper Desk ${version}`}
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
          onFirstPerson={() => {
            setServerWizard(false);
            void refresh();
            choose(createAction);
          }}
          hasUsers={users.length > 0}
          held={held}
          onDeployServer={(server) => nextStep("deploy", server)}
          panel={panelHost}
          onChanged={() => {
            void refresh();
            void refreshJobs();
          }}
        />
      )}
      {selection && (
        <ActionDialog
          key={selection.turn}
          selection={selection}
          language={language}
          servers={servers}
          users={users}
          jobs={jobs}
          updatesUnavailable={"jobs" in readErrors}
          workerVersion={workerVersion}
          held={held}
          onTakeOver={catalog.some((action) => action.id === "server.take-over")
            ? (server) => {
                setSelection(null);
                setTask({ kind: "takeOver", action: "server.take-over", server });
              }
            : undefined}
          onReviewDeploy={(server) => choose("deploy", {}, [server])}
          onDeployServer={(server) => nextStep("deploy", server)}
          onClose={() => {
            setSelection(null);
            void refresh();
          }}
          onShare={(username) => choose("user.link", shareDefaults(username, servers))}
          onCheck={(username, server, profile) => choose("user.probe", { username, server, profile })}
          onStarted={onJobChange}
          panel={panelHost}
          log={operationLog}
          onViewActivity={() => {
            setSelection(null);
            setView("activity");
          }}
        />
      )}
      <CommandPalette
        open={palette}
        actions={catalog.filter((action) => !sameDialog.includes(action.id))}
        language={language}
        copies={copyStatus !== null}
        onClose={() => setPalette(false)}
        onScreen={(screen: Screen) => {
          if (screen === "copies") {
            openCopies();
            return;
          }
          if (screen === "settings") {
            setSelection(null);
            setDetail(null);
            setSettings(true);
            return;
          }
          setSettings(false);
          setView(screen);
        }}
        onAction={(action) => onAction({ action })}
      />
      {detail && (
        <Detail
          language={language}
          {...detail}
          server={detail.server && (servers.find((server) => server.id === detail.server!.id) ?? detail.server)}
          servers={servers}
          snapshot={visibleSnapshot}
          catalog={catalog}
          onAction={onAction}
          onRefresh={() => void refreshSnapshot()}
          onClose={() => setDetail(null)}
          onStarted={onJobChange}
          panel={panelHost}
        />
      )}
      {task && ServerTask && (
        <ServerTask
          key={task.kind + task.server}
          language={language}
          servers={servers}
          server={task.server}
          profile={task.profile}
          held={held}
          panel={panelHost}
          onStarted={onJobChange}
          onClose={() => setTask(null)}
          onNext={nextStep}
        />
      )}
      {task?.kind === "profile" && (
        <ProfileChange
          key={task.action + task.server + task.profile}
          language={language}
          servers={servers}
          server={task.server}
          profile={task.profile}
          action={task.action as MethodAction["action"]}
          held={held}
          panel={panelHost}
          onStarted={onJobChange}
          onClose={() => {
            setTask(null);
            void refresh();
          }}
          onNext={nextStep}
        />
      )}
      {task?.kind === "info" && (
        <SubscriptionInfoDialog
          language={language}
          held={held === "yes"}
          panel={panelHost}
          onStarted={onJobChange}
          onClose={() => setTask(null)}
        />
      )}
      {copyOpen && copyStatus && (
        <CopyDialog
          status={copyStatus}
          language={language}
          onClose={() => setCopyOpen(false)}
          onChanged={refreshCopies}
        />
      )}
      {restoreOpen && (
        <RestoreDialog
          language={language}
          onClose={() => setRestoreOpen(false)}
          onRestored={() => {
            refreshAll();
            void refreshCopies();
          }}
          onUsers={() => {
            setRestoreOpen(false);
            setView("users");
          }}
        />
      )}
      <OperationToasts
        jobs={toasts}
        language={language}
        onDismiss={(id) => setToasts((current) => current.filter((job) => job.id !== id))}
        onActivity={() => {
          setSelection(null);
          setView("activity");
        }}
      />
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
          {copyStatus && servers.length > 0 && (
            <section>
              <h3>{cc.title}</h3>
              <p>
                {copyStatus.lastAt
                  ? `${cc.last}: ${copyAge(copyStatus.lastAt, language)}`
                  : cc.never}
              </p>
              <button className="button" onClick={openCopies}>{cc.noticeLook}: {cc.title}</button>
            </section>
          )}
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
            <p>{fill(activityCopy(language).findActions, { keys: paletteShortcut() })}</p>
            <button
              className="button"
              onClick={() => {
                setSettings(false);
                setPalette(true);
              }}
            >
              {activityCopy(language).openSearch}
            </button>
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

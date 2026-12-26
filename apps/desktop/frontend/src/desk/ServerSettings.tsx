import { useEffect, useRef, useState } from "react";
import type { Server } from "../api";
import type { Job } from "./api";
import { fill, serverTasksCopy } from "./strings";
import type { Language } from "./strings";
import type { Held } from "./copyModel";
import type { PanelHost } from "./panelJobs";
import { parseSettings, secretCommand, settingArguments, settingChanges, settingList, settingProblem, settingsOther } from "./serverTasksModel";
import type { Setting, SettingGroup, SettingsReading } from "./serverTasksModel";
import { OtherLines } from "./OperationNotes";
import { TaskDialog } from "./TaskDialog";
import { useOperation } from "./useOperation";

export interface ServerTaskProps {
  language: Language;
  servers: Server[];
  server?: string;
  /** The connection method that the task is about, or that waits for its result. */
  profile?: string;
  /** Subscriptions wait after a restore, and a deploy can send them. */
  held: Held;
  panel?: PanelHost;
  onStarted: (job?: Job) => void;
  onClose: () => void;
  /** Opens the normal review of another action, such as the deploy that is the next step. */
  onNext: (action: string, server: string, profile?: string) => void;
}

const groups: [SettingGroup, "groupMain" | "groupTelegram" | "groupMonitoring" | "groupPorts" | "groupLogs" | "groupLimits" | "groupImages"][] = [
  ["main", "groupMain"], ["telegram", "groupTelegram"], ["monitoring", "groupMonitoring"], ["ports", "groupPorts"],
  ["logs", "groupLogs"], ["limits", "groupLimits"], ["images", "groupImages"],
];
/** The rest is for special cases and stays folded. */
const common: SettingGroup[] = ["main", "telegram"];

export function ServerSettings({ language, servers, server: chosen, panel, onStarted, onClose, onNext }: ServerTaskProps) {
  const c = serverTasksCopy(language);
  const [server, setServer] = useState(chosen ?? "");
  const [reading, setReading] = useState<SettingsReading | null>(null);
  const [unclear, setUnclear] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [review, setReview] = useState(false);
  const [saved, setSaved] = useState(false);
  const [other, setOther] = useState<string[]>([]);
  const { run, job, busy, error } = useOperation(panel, onStarted);
  const wanted = useRef(server);
  async function read(name: string) {
    wanted.current = name;
    setReading(null);
    setDraft({});
    setUnclear(false);
    if (!name) return;
    const result = await run({ action: "server.settings", values: {}, arguments: [name] });
    if (!result || wanted.current !== name) return;
    const next = parseSettings(result.text ?? "");
    setReading(next);
    setUnclear(!next);
  }
  useEffect(() => void read(server), [server]);
  const changes = reading ? settingChanges(reading, draft) : [];
  const problems = settingList.filter((setting) => settingProblem(setting, draft[setting.name] ?? ""));
  async function save() {
    const result = await run({ action: "server.set-settings", values: {}, arguments: [server, ...settingArguments(changes)] });
    if (!result) return;
    setOther(settingsOther(result.text));
    setSaved(true);
    setReview(false);
  }
  const text = c as unknown as Record<string, string>;
  const label = (setting: Setting) => text[setting.name] ?? <code>{setting.name}</code>;
  function field(setting: Setting) {
    const value = draft[setting.name] ?? reading?.values[setting.name] ?? "";
    if (setting.secret)
      return (
        <div key={setting.name} className="desk-secret-setting">
          <span>{label(setting)}</span>
          <strong>{reading?.values[setting.name] === "set" ? c.secretSet : c.secretNotSet}</strong>
          <details>
            <summary>{setting.name}</summary>
            <p>{c.secretHint}</p>
            <code>{secretCommand(server, setting)}</code>
          </details>
        </div>
      );
    const change = (next: string) => setDraft((old) => ({ ...old, [setting.name]: next }));
    const problem = settingProblem(setting, value);
    const hint = setting.name === "CONNECTION_DIAGNOSTICS" ? c.diagnosticsHint : setting.name === "SECURITY_PROFILE" ? c.securityHint : "";
    return (
      <label key={setting.name}>
        {label(setting)}
        {setting.options ? (
          <select value={value || setting.fallback} onChange={(event) => change(event.target.value)}>
            {setting.options.map((option) => <option key={option}>{option}</option>)}
          </select>
        ) : (
          <input type="text" value={value} placeholder={setting.fallback} spellCheck={false} autoComplete="off" onChange={(event) => change(event.target.value)} />
        )}
        {problem ? (
          <small className="desk-field-problem" role="status">
            {{ characters: c.problemCharacters, port: c.problemPort, number: c.problemNumber, ids: c.problemIds }[problem]}
          </small>
        ) : (
          <small>{hint} {setting.fallback && fill(c.byDefault, { value: setting.fallback })}</small>
        )}
      </label>
    );
  }
  const group = ([name, title]: (typeof groups)[number]) => (
    <fieldset key={name}>
      <legend>{c[title]}</legend>
      {settingList.filter((setting) => setting.group === name).map(field)}
    </fieldset>
  );
  const editing = reading && !busy && !review && !saved;
  return (
    <TaskDialog
      title={c.settingsTitle}
      language={language}
      server={server}
      servers={chosen ? undefined : servers}
      onServer={(name) => {
        setReview(false);
        setSaved(false);
        setServer(name);
      }}
      busy={busy}
      job={job}
      error={error}
      onClose={onClose}
      onSubmit={() => {
        if (review) void save();
        else if (editing && changes.length && !problems.length) setReview(true);
        else if (saved) onNext("deploy", server);
      }}
      actions={
        <>
          {review && <button type="button" className="button" disabled={busy} onClick={() => setReview(false)}>{c.back}</button>}
          {saved ? (
            <button className="button primary">{c.applyNext}</button>
          ) : review ? (
            <button className="button primary" disabled={busy}>{c.saveSettings}</button>
          ) : (
            reading && <button className="button primary" disabled={busy || !changes.length || problems.length > 0}>{c.reviewSettings}</button>
          )}
        </>
      }
    >
      {!saved && <p>{c.settingsIntro}</p>}
      {busy && !reading && <p role="status">{c.reading}</p>}
      {unclear && <p className="desk-alert">{c.settingsUnreadable}</p>}
      {saved && <p className="desk-alert ok" role="status">{c.settingsSaved}</p>}
      {saved && <OtherLines lines={other} language={language} />}
      {(review || saved) && (
        <section>
          <h3>{c.changes}</h3>
          <dl className="desk-setting-changes">
            {changes.map(({ setting, from, to }) => (
              <div key={setting.name}>
                <dt>{label(setting)}</dt>
                <dd><s>{from || "—"}</s> → <strong>{to || "—"}</strong></dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {editing && (
        <>
          {reading.fromServer && <p>{c.settingsFromServer}</p>}
          {reading.warnings.map((line) => <p key={line} className="desk-alert warn">{line}</p>)}
          {reading.pending.length > 0 && (
            <p className="desk-alert warn">
              {fill(c.settingsPending, { names: reading.pending.map((name) => text[name] ?? name).join(", ") })}
            </p>
          )}
          {groups.filter(([name]) => common.includes(name)).map(group)}
          <details open={problems.some((setting) => !common.includes(setting.group)) || undefined}>
            <summary>{c.allSettings}</summary>
            <div className="desk-form advanced-fields">
              <p>{c.empty}</p>
              {groups.filter(([name]) => !common.includes(name)).map(group)}
              {reading.unknown.length > 0 && <p>{fill(c.settingsUnknown, { names: reading.unknown.join(", ") })}</p>}
            </div>
          </details>
        </>
      )}
    </TaskDialog>
  );
}

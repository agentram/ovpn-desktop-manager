import { useEffect, useRef, useState } from "react";
import { fill, serverTasksCopy } from "./strings";
import { differenceChanged, parseDifference } from "./serverTasksModel";
import type { Difference } from "./serverTasksModel";
import type { ServerTaskProps } from "./ServerSettings";
import { OtherLines } from "./OperationNotes";
import { TaskDialog } from "./TaskDialog";
import { useOperation } from "./useOperation";

/** After STATE_OUTDATED: what a change from here would undo, and the choice to go on anyway. */
export function TakeOver({ language, servers, server: chosen, panel, onStarted, onClose, onNext }: ServerTaskProps) {
  const c = serverTasksCopy(language);
  const [server, setServer] = useState(chosen ?? "");
  const [difference, setDifference] = useState<Difference | null>(null);
  const [typed, setTyped] = useState("");
  const [done, setDone] = useState(false);
  // The server changed again between the first look and the yes.
  const [changed, setChanged] = useState(false);
  const { run, job, busy, error } = useOperation(panel, onStarted);
  const wanted = useRef(server);
  async function preview(name: string) {
    wanted.current = name;
    setDifference(null);
    setTyped("");
    setDone(false);
    setChanged(false);
    if (!name) return;
    const result = await run({ action: "server.take-over", values: {}, arguments: [name] });
    if (result && wanted.current === name) setDifference(parseDifference(result.text ?? ""));
  }
  useEffect(() => void preview(server), [server]);
  async function confirm() {
    const result = await run({ action: "server.take-over", values: { confirm: server }, arguments: [server] });
    if (!result) return;
    // Core compares once more before it accepts. A deploy is still to come, so a new difference is in time.
    const now = parseDifference(result.text ?? "");
    setChanged(!now.current && !!difference && differenceChanged(difference, now));
    setDifference(now);
    setDone(true);
  }
  const asks = difference && !difference.current && !done && !busy;
  const same = difference && difference.unknown === undefined && !difference.removes.length && !difference.adds.length && !difference.replaces.length;
  const list = (value: Difference) => value.unknown !== undefined ? (
    <div className="desk-alert warn">
      <p>{c.usersUnknown}</p>
      <p>{value.unknown}</p>
    </div>
  ) : (
    <dl className="desk-difference">
      {([["removes", c.removes, "danger"], ["adds", c.adds, "ok"], ["replaces", c.replaces, "warn"]] as const).map(
        ([key, title, tone]) =>
          value[key].length > 0 && (
            <div key={key}>
              <dt><span className={`status-dot ${tone}`} aria-hidden="true" />{title}</dt>
              <dd>{value[key].join(", ")}</dd>
            </div>
          ),
      )}
    </dl>
  );
  return (
    <TaskDialog
      title={c.takeOverTitle}
      language={language}
      server={server}
      servers={chosen ? undefined : servers}
      onServer={setServer}
      busy={busy}
      job={job}
      error={error}
      onClose={onClose}
      onSubmit={() => {
        if (done) onNext("deploy", server);
        else if (asks && typed === server) void confirm();
      }}
      actions={
        done ? (
          <button className="button primary">{c.applyNext}</button>
        ) : (
          asks && <button className="button destructive" disabled={typed !== server}>{c.goOnButton}</button>
        )
      }
    >
      {!server && <p>{c.chooseServer}</p>}
      {busy && !difference && <p role="status">{c.comparing}</p>}
      {difference?.current && !done && <p className="desk-alert ok" role="status">{fill(c.takeOverCurrent, { server })}</p>}
      {done && <p className={`desk-alert ${changed ? "" : "ok"}`} role="status">{fill(c.takenOver, { server })}</p>}
      {done && changed && difference && (
        <>
          <p className="desk-alert warn" role="alert">{c.differenceChanged}</p>
          {same && <p>{c.sameUsers}</p>}
          {list(difference)}
        </>
      )}
      {difference && !asks && !busy && <OtherLines lines={difference.other} language={language} />}
      {asks && (
        <>
          <p>{fill(c.takeOverIntro, { server })}</p>
          {same && <p>{c.sameUsers}</p>}
          {list(difference)}
          <OtherLines lines={difference.other} language={language} />
          <section>
            <h3>{c.better}</h3>
            <p>{c.betterDetail}</p>
          </section>
          <section>
            <h3>{c.goOn}</h3>
            <p>{c.goOnDetail}</p>
          </section>
          <label>
            <span>{c.typeServer} <strong>{server}</strong></span>
            <input value={typed} autoComplete="off" spellCheck={false} onChange={(event) => setTyped(event.target.value)} />
          </label>
        </>
      )}
    </TaskDialog>
  );
}

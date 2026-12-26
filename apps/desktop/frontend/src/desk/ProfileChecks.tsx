import { useEffect, useState } from "react";
import { backend } from "../api";
import type { Server } from "../api";
import { desk } from "./api";
import type { Job, Snapshot } from "./api";
import { bytes } from "./model";
import type { PanelHost } from "./panelJobs";
import { profileChecks } from "./profileModel";
import type { ProfileCheck } from "./profileModel";
import { errorMessage, fill, methodsCopy } from "./strings";
import type { Language } from "./strings";
import { OperationProgress } from "./OperationStatus";
import { ProfileCheckTable } from "./ProfileCheckTable";
import { OperationFailure, useOperation } from "./useOperation";

// What one method downloads, as the text above the button says.
const PER_METHOD = 10_000_000;

/** Checks every method that is on, as one of the people of the server. */
export function ProfileChecks({ server, snapshot, language, panel, onStarted }: {
  server: Server;
  snapshot: Snapshot;
  language: Language;
  panel?: PanelHost;
  onStarted: (job?: Job) => void;
}) {
  const c = methodsCopy(language);
  const [people, setPeople] = useState<string[] | null>(null);
  const [unread, setUnread] = useState(false);
  const [person, setPerson] = useState("");
  const [checks, setChecks] = useState<ProfileCheck[] | null>(null);
  const [stopped, setStopped] = useState(false);
  const { run, job, busy, error } = useOperation(panel, onStarted);
  useEffect(() => {
    let alive = true;
    async function load() {
      const names: string[] = [];
      let cursor = "";
      do {
        const page = await backend.checkUsers(server.id, cursor);
        names.push(...page.items);
        cursor = page.nextCursor ?? "";
      } while (cursor);
      if (!alive) return;
      setPeople(names);
    }
    load().catch(() => alive && setUnread(true));
    return () => {
      alive = false;
    };
  }, [server.id]);
  async function check() {
    setChecks(null);
    setStopped(false);
    // One method that does not work fails the operation, and then only its text has the report.
    const result = await run({ action: "user.probe", values: { server: server.name, username: person, "all-profiles": "true", json: "true" }, arguments: [] });
    if (result) setChecks(profileChecks(result.text));
  }
  const quota = snapshot.servers.find((row) => row.serverId === server.id)?.users.find((row) => row.username === person);
  const left = quota?.remainingBytes ?? null;
  const shown = checks ?? (error instanceof OperationFailure ? profileChecks(error.text) : null);
  return (
    <section className="desk-profile-checks" aria-labelledby="desk-checks-title">
      <h3 id="desk-checks-title">{c.checkTitle}</h3>
      <p>{c.checkHint}</p>
      {server.deploy === "pending" && <p className="desk-alert warn" role="status">{c.checkWaits}</p>}
      {unread && <p className="desk-alert warn" role="status">{c.checkUsersFailed}</p>}
      {people?.length === 0 && <p role="status">{c.checkNobody}</p>}
      {people !== null && people.length > 0 && (
        <div className="desk-profile-check-run">
          <label>
            {c.checkUser}
            <select value={person} disabled={busy} onChange={(event) => setPerson(event.target.value)}>
              <option value="">{c.checkChoose}</option>
              {people.map((name) => <option key={name}>{name}</option>)}
            </select>
          </label>
          {busy ? (
            <button type="button" className="button" disabled={!job || stopped} onClick={() => {
              if (!job) return;
              setStopped(true);
              void desk.cancel(job.id).catch(() => setStopped(false));
            }}>{c.checkStop}</button>
          ) : (
            <button type="button" className="button" disabled={!person} onClick={() => void check()}>{c.checkRun}</button>
          )}
        </div>
      )}
      {person && !busy && (
        quota?.quotaEnabled === false ? <p>{c.checkUnlimited}</p>
        : left === null ? <p>{c.checkQuotaUnknown}</p>
        : <p>{fill(c.checkQuota, { left: bytes(left) })}{left < PER_METHOD * server.profiles.length && ` ${c.checkQuotaLow}`}</p>
      )}
      <div role="status">
        {busy && <p>{c.checkRunning}</p>}
        {busy && job && <OperationProgress job={job} entries={undefined} language={language} />}
        {!busy && shown && <ProfileCheckTable checks={shown} language={language} />}
        {!busy && error !== null && !shown && (
          <p className="desk-alert warn">{stopped ? c.checkStopped : errorMessage(error, language)}</p>
        )}
      </div>
    </section>
  );
}

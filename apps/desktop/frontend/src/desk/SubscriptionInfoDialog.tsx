import { useEffect, useState } from "react";
import type { Job } from "./api";
import { fill, serverTasksCopy } from "./strings";
import type { Language } from "./strings";
import type { PanelHost } from "./panelJobs";
import { addressProblem, announceProblem, infoOther, infoValues, MAX_ANNOUNCE } from "./serverTasksModel";
import type { InfoProblem, SubscriptionInfo } from "./serverTasksModel";
import { OtherLines } from "./OperationNotes";
import { TaskDialog } from "./TaskDialog";
import { useOperation } from "./useOperation";

const empty = { support: "", page: "", announce: "" };

/** Whom people can ask and what is planned, for all managed subscriptions. */
export function SubscriptionInfoDialog({
  language,
  held,
  panel,
  onStarted,
  onClose,
}: {
  language: Language;
  /** Subscriptions wait after a restore: Core saves the texts and sends them later. */
  held: boolean;
  panel?: PanelHost;
  onStarted: (job?: Job) => void;
  onClose: () => void;
}) {
  const c = serverTasksCopy(language);
  const [before, setBefore] = useState<typeof empty | null>(null);
  const [draft, setDraft] = useState(empty);
  const [saved, setSaved] = useState(false);
  const [other, setOther] = useState<string[]>([]);
  const { run, job, busy, error, setError } = useOperation(panel, onStarted);
  useEffect(() => {
    void run({ action: "subscription.info", values: {}, arguments: [] }).then((result) => {
      if (!result) return;
      if (!result.data) {
        setError(new Error("OPERATION_RESULT_UNAVAILABLE"));
        return;
      }
      const info = result.data as SubscriptionInfo;
      const now = { support: info.support_url ?? "", page: info.profile_page_url ?? "", announce: info.announce ?? "" };
      setBefore(now);
      setDraft(now);
    });
  }, []);
  // A damaged file cannot be read, but saving again repairs it.
  const damaged = error instanceof Error && error.message === "SUBSCRIPTION_INFO_INVALID";
  useEffect(() => {
    if (damaged && !before) setBefore(empty);
  }, [damaged]);
  const heldBack = held && error instanceof Error && error.message === "DELIVERY_HELD";
  const problems = { support: addressProblem(draft.support), page: addressProblem(draft.page), announce: announceProblem(draft.announce) };
  const changed = damaged || (before && Object.keys(empty).some((key) => draft[key as "page"].trim() !== before[key as "page"]));
  const broken = Object.values(problems).some(Boolean);
  const problem = (value: InfoProblem | null) =>
    value && <small className="desk-field-problem" role="status">{{ address: c.infoAddress, long: c.infoLong, lines: c.infoLines }[value]}</small>;
  async function save() {
    const values = infoValues(draft, damaged ? null : before);
    const result = await run({ action: "subscription.set-info", values, arguments: [] });
    if (!result) return;
    setOther(infoOther(result.text));
    setSaved(true);
  }
  const set = (key: keyof typeof empty) => (event: { target: { value: string } }) => {
    const { value } = event.target;
    setSaved(false);
    setError(null);
    setDraft((old) => ({ ...old, [key]: value }));
  };
  const done = saved || heldBack;
  return (
    <TaskDialog
      title={c.infoTitle}
      language={language}
      busy={busy}
      job={job}
      error={heldBack ? null : error}
      onClose={onClose}
      onSubmit={() => {
        if (changed && !broken && !busy && !done) void save();
      }}
      actions={!done && <button className="button primary" disabled={busy || !changed || broken}>{c.infoSave}</button>}
    >
      <p>{c.infoIntro}</p>
      {done && <p className="desk-alert ok" role="status">{saved ? c.infoSaved : c.infoHeld}</p>}
      {saved && <OtherLines lines={other} language={language} />}
      {before && (
        <>
          <label>
            {c.infoSupport}
            <input type="text" inputMode="url" value={draft.support} disabled={busy} spellCheck={false} autoComplete="off" onChange={set("support")} />
            {problem(problems.support) ?? <small>{c.infoSupportHint}</small>}
          </label>
          <label>
            {c.infoPage}
            <input type="text" inputMode="url" value={draft.page} disabled={busy} spellCheck={false} autoComplete="off" onChange={set("page")} />
            {problem(problems.page)}
          </label>
          <label>
            {c.infoAnnounce}
            <input type="text" value={draft.announce} disabled={busy} autoComplete="off" onChange={set("announce")} />
            {problem(problems.announce) ?? (
              <small>{fill(c.infoAnnounceHint, { n: MAX_ANNOUNCE - [...draft.announce.trim()].length })}</small>
            )}
          </label>
          <small>{c.infoEmpty}</small>
        </>
      )}
    </TaskDialog>
  );
}

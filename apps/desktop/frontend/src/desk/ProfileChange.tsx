import { useRef, useState } from "react";
import { backend } from "../api";
import type { Job } from "./api";
import { fill, methodsCopy, profileName, reasonText, serversCopy, serverTasksCopy } from "./strings";
import type { ServerTaskProps } from "./ServerSettings";
import { asksToCompare, sendsSubscriptions } from "./copyModel";
import { HeldConfirm } from "./HeldSubscriptions";
import { OperationNotes } from "./OperationNotes";
import { PLAIN_XHTTP, asksForDeploy, changedServers, isBlocked, isRelease, methodStates, portNotes, portOf, profileEffect, profilesAfter, profileWarnings, runningProfiles, undoSteps, withoutChange } from "./profileModel";
import type { MethodAction, PortNote, ProfileSet } from "./profileModel";
import { cardAction, poolTargets } from "./serversModel";
import { operationNotes } from "./serverTasksModel";
import { TaskDialog } from "./TaskDialog";
import { OperationFailure, useOperation } from "./useOperation";
import { useProfileLists, useProfiles } from "./useProfiles";

type Step = "review" | "certificate" | "save" | "warned" | "deploy" | "done" | "undo" | "back" | "undone";

/** The methods that are saved for a server now. */
async function savedProfiles(name: string): Promise<ProfileSet> {
  for (let cursor = ""; ;) {
    const page = await backend.servers(cursor);
    const found = page.items.find((item) => item.name === name);
    if (found) return found;
    if (!page.nextCursor) throw new Error("SERVER_NOT_FOUND");
    cursor = page.nextCursor;
  }
}

/**
 * Turns a connection method on or off, or makes it the default: shows what that does to people,
 * looks for the certificate, saves the change and applies it to the server. Taking a change back also
 * applies the former methods, unless Core said that every server works again as before.
 */
export function ProfileChange({ language, servers, server: name = "", profile = "", action: wanted, held, panel, onStarted, onClose, onNext }: ServerTaskProps & { action: MethodAction["action"] }) {
  const c = methodsCopy(language);
  const tasks = serverTasksCopy(language);
  // The server as it was: the list of servers changes while the dialog works.
  const [server] = useState(() => servers.find((item) => item.name === name));
  const was = server?.profiles ?? [];
  const before = useProfiles(was);
  const state = server && before.profiles && methodStates(server, before.profiles).find((row) => row.profile.name === profile);
  // After a certificate the same method can be asked for again, and then it may have to take the place of another one.
  const action = state && (state.actions.find((item) => item.action === wanted) ??
    (wanted === "server.profile.enable" ? state.actions.find((item) => item.kind === "replace443") : undefined));
  const will = action ? profilesAfter(was, action.action, profile) : was;
  const after = useProfileLists([will]);
  const [step, setStep] = useState<Step>("review");
  const [saved, setSaved] = useState("");
  const [applied, setApplied] = useState("");
  const [compared, setCompared] = useState(false);
  // Servers may have the change although the saved methods are as before.
  const changedBefore = useRef<string[]>([]);
  // A server that was changed from another computer. Core refuses to deploy to it, so it is not among the ones above.
  const outdatedBefore = useRef("");
  const { run, read, job, busy, error, setError } = useOperation(panel, onStarted);

  const label = profileName(profile) === profile ? state?.profile.label ?? profile : profileName(profile);
  const nameOf = (id: string) => before.profiles?.find((row) => row.name === id && profileName(id) === id)?.label ?? profileName(id);
  const code = error instanceof Error ? error.message : "";
  // A server of a pool is applied through its entry.
  const apply = server && cardAction({ ...server, deploy: server.deploy === "never" ? "never" : "pending" }, servers);
  const deploys = apply?.kind === "apply" && apply.id && apply.via?.kind !== "entryFirst" ? apply.id : null;
  const waits = apply?.kind === "apply" && !deploys && apply.via ? apply.via.entry : "";
  const targets = !apply ? [] : apply.id === "server.ha-apply" ? poolTargets(apply.target, servers) : [apply.target];
  const failed = error !== null && !busy;
  const returned = operationNotes(error instanceof OperationFailure ? error.text : "", true).returned.map((item) => item.server);
  const present = servers.find((item) => item.name === name);
  // What the last deploy did, server by server. Without a job nobody knows whether it began.
  const deployEnded = (step === "deploy" || step === "back") && failed && !asksToCompare(error);
  const steps: Job["steps"] = !deployEnded ? [] : job?.steps ?? targets.map((target) => ({ target: { id: "", name: target }, state: "unknown" }));
  const back = returned.filter((target) => servers.find((item) => item.name === target)?.deployed?.known !== false);
  const outdated = code === "STATE_OUTDATED" ? job?.steps.find((item) => item.code === code)?.target.name ?? name : outdatedBefore.current;
  const changed = changedServers(changedBefore.current, steps, step === "back", back, [name, apply?.target ?? ""]).filter((target) => target !== outdated);
  const undone = step === "undone" || (step === "back" && failed && !changed.length);
  const differs = changed.length > 0 || present?.deploy === "pending" || present?.deploy === "unknown";
  const mustCompare = deploys !== null && (asksToCompare(error) || (held !== "no" && sendsSubscriptions(deploys, targets, servers)));
  const effect = server && action && after.current ? profileEffect(runningProfiles(server), after.profiles![0], will) : null;
  // The same deploy brings the saved methods to the other servers of the pool.
  const others = !deploys ? [] : servers.filter((item) => item.name !== name && targets.includes(item.name) && item.deploy !== "current");
  const othersSaved = useProfileLists(others.map((item) => item.profiles));
  const otherEffects = others.map((item, index) => ({ server: item.name, will: item.profiles, effect: othersSaved.current ? profileEffect(runningProfiles(item), othersSaved.profiles![index], item.profiles) : null }));
  const newDefault = action && action.action === "server.profile.switch" && !state!.primary;
  const looksForCertificate = state?.notes.includes("needsCertificate");
  const missingCertificate = step === "certificate" && code.startsWith("CERTIFICATE_");
  // The workspace needs the release already when one server has a method of it or of a later one.
  const needed = state?.enabled ? undefined : state?.release;
  const release = needed && servers.some((item) => item.profileOptions?.some((option) =>
    option.needsRelease && item.profiles.includes(option.name) && isRelease(option.needsRelease, needed))) ? undefined : needed;
  const startsPlain = [effect, ...otherEffects.map((other) => other.effect)].some((item) => item?.starts.includes(PLAIN_XHTTP));
  const turnsOnPlain = startsPlain || (profile === PLAIN_XHTTP && !!state && !state.enabled);
  const warnings = profileWarnings(saved);
  const notes = portNotes(saved);
  const closed = notes.filter((note) => note.state === "closed");

  async function deploy() {
    if (!deploys || !apply) {
      setStep("done");
      return;
    }
    changedBefore.current = changed;
    setStep("deploy");
    const result = await run({ action: deploys, values: {}, arguments: [apply.target] }, compared);
    if (!result) return;
    setApplied(result.text ?? "");
    setStep("done");
  }
  /** Brings the former methods to the servers that may have the change. */
  async function deployBack() {
    changedBefore.current = changed;
    outdatedBefore.current = outdated;
    setStep("back");
    // Core refuses the whole pool because of one outdated server, but it deploys a server behind the entry alone.
    const alone = outdated && !changed.includes(apply!.target);
    for (const request of !changed.length ? [] : alone ? changed.map((target) => ({ action: "deploy", target })) : [{ action: deploys!, target: apply!.target }]) {
      const result = await run({ action: request.action, values: {}, arguments: [request.target] }, compared);
      if (!result) return;
      changedBefore.current = alone ? changedBefore.current.filter((target) => target !== request.target) : [];
      setApplied(result.text ?? "");
    }
    setStep("undone");
  }
  async function change() {
    if (!action) return;
    if (looksForCertificate) {
      setStep("certificate");
      // Without the yes to the terms this only looks: it gets nothing and changes nothing.
      if (!(await run({ action: "server.certificate", values: {}, arguments: [name] }))) return;
    }
    setStep("save");
    const result = await run({ action: action.action, values: {}, arguments: [name, profile] });
    if (!result) return;
    setSaved(result.text ?? "");
    const stop = profileWarnings(result.text).some((line) => !(deploys && asksForDeploy(line)));
    if (stop || portNotes(result.text).some((note) => note.state === "closed")) setStep("warned");
    else await deploy();
  }
  async function undo() {
    changedBefore.current = changed;
    outdatedBefore.current = outdated;
    setStep("undo");
    const saved = await read(() => savedProfiles(name));
    if (!saved) return;
    const old = { profiles: was, primaryProfile: server!.primaryProfile };
    const primaryProfile = action!.action === "server.profile.switch" ? profile : old.primaryProfile;
    for (const next of undoSteps(withoutChange(saved, old, { profiles: will, primaryProfile }), saved))
      if (!(await run({ action: next.action, values: {}, arguments: [name, next.profile] }))) return;
    await deployBack();
  }

  const title = fill(wanted === "server.profile.disable" ? c.titleDisable : action?.kind === "makePrimary" ? c.titlePrimary : c.titleEnable, { name: label });
  const blocked = mustCompare && !compared;
  const toServer = <button type="button" className="button primary" onClick={() => onNext("server.show", name)}>{c.toMethods}</button>;
  const difference = <button type="button" className="button primary" onClick={() => onNext("server.take-over", outdated)}>{tasks.seeDifference}</button>;
  const undoButton = <button type="button" className="button" onClick={() => void undo()}>{c.undo}</button>;
  const portNote = ({ port, state: known }: PortNote) => {
    const owner = nameOf(after.profiles?.[0].find((row) => will.includes(row.name) && portOf(row) === port)?.name ?? profile);
    return (
      <div key={port} className={`desk-alert ${known === "open" ? "" : "warn"}`}>
        {known === "closed" && <p>{fill(c.portClosed, { port, name: owner })}</p>}
        {known === "closed" && <code>ufw allow {port}</code>}
        <p>{fill(known === "unknown" ? c.portUnknown : c.portPanel, { port, name: owner })}</p>
      </div>
    );
  };
  return (
    <TaskDialog
      title={title}
      language={language}
      server={name}
      busy={busy}
      job={job}
      error={missingCertificate && code === "CERTIFICATE_TERMS_REQUIRED" ? null : error}
      onClose={onClose}
      actions={
        busy ? null
        : undone && outdated ? difference
        : step === "done" || undone ? (
          step === "done" && waits ? <button type="button" className="button primary" onClick={() => onNext("deploy", name)}>{tasks.applyNext}</button> : toServer
        )
        : missingCertificate ? <button type="button" className="button primary" onClick={() => onNext("server.certificate", name, profile)}>{tasks.certificateOffer}</button>
        : code === "STATE_OUTDATED" && step !== "back" && step !== "undo" ? <>{step === "deploy" && undoButton}{difference}</>
        : step === "warned" ? <>{undoButton}<button type="button" className="button primary" disabled={blocked} onClick={() => void deploy()}>{deploys ? c.apply : tasks.applyNext}</button></>
        : step === "deploy" && failed ? <>{undoButton}<button type="button" className="button primary" disabled={blocked} onClick={() => void deploy()}>{c.tryAgain}</button></>
        : step === "back" ? <button type="button" className="button primary" disabled={blocked} onClick={() => void deployBack()}>{c.apply}</button>
        : step === "undo" && failed ? (
          <>
            <button type="button" className="button" onClick={() => onNext("server.show", name)}>{c.toMethods}</button>
            {differs && (outdated ? difference : <button type="button" className="button" onClick={() => onNext("deploy", name)}>{c.apply}</button>)}
            <button type="button" className="button primary" onClick={() => void undo()}>{c.tryAgain}</button>
          </>
        )
        : action ? (
          <button type="button" className="button primary" disabled={blocked || !effect || !othersSaved.current} onClick={() => {
            setError(null);
            void change();
          }}>
            {!deploys ? c.goSave : action.kind === "disable" ? c.goDisable : action.kind === "makePrimary" ? c.goPrimary : c.goEnable}
          </button>
        )
        : state && isBlocked(state, "XRAY_TOO_OLD") ? <button type="button" className="button primary" onClick={() => onNext("update.apply", name)}>{c.updateServer}</button>
        : state && isBlocked(state, "DOMAIN_REQUIRED") ? <button type="button" className="button primary" onClick={() => onNext("server.set-domain", name)}>{c.setDomain}</button>
        : null
      }
    >
      {(before.failed || after.failed || othersSaved.failed) && <p className="desk-alert warn" role="status">{c.unreadable}</p>}
      {step === "review" || (step === "save" && failed) || (step === "certificate" && failed) ? (
        <>
          {missingCertificate && <p className="desk-alert warn" role="status">{fill(c.noCertificate, { name: label })}</p>}
          {!action && state?.blocked.map((reason) => <p key={reason.code} className="desk-alert warn">{reasonText(reason, language)}</p>)}
          {!missingCertificate && effect && action && (
            <>
              <h3>{c.whatChanges}</h3>
              <ul className="desk-effects">
                {!effect.known && <li className="danger">{fill(c.effectUnknown, { names: will.map(nameOf).join(", ") })}</li>}
                {effect.stops.map((id) => <li key={id} className="danger">{fill(c.effectStops, { name: nameOf(id) })}</li>)}
                {effect.moves.map((move) => <li key={move.name} className="danger">{fill(c.effectMoves, { ...move, name: nameOf(move.name) })}</li>)}
                {effect.keeps.length > 0 && <li>{effect.stops.length || effect.moves.length ? c.effectKeeps : c.effectKeepsAll}</li>}
                {effect.known && server!.deploy !== "never" && effect.starts.filter((id) => id !== profile).map((id) => <li key={id}>{fill(c.effectStarts, { name: nameOf(id) })}</li>)}
                {newDefault && <li>{fill(c.effectDefault, { name: label })}</li>}
                {(!effect.known || effect.stops.length > 0 || effect.moves.length > 0) && <li>{turnsOnPlain ? c.effectStoppedLinks : c.effectSubscriptions}</li>}
                {effect.opens.map((port) => <li key={port}>{fill(c.effectOpens, { port })}</li>)}
                {!state!.enabled && !effect.stops.length && profile !== PLAIN_XHTTP && <li>{fill(c.effectNewLink, { name: label })}</li>}
                {turnsOnPlain && <li>{fill(c.effectNewLinkPlain, { name: nameOf(PLAIN_XHTTP) })}</li>}
              </ul>
              {release && <p className="desk-alert warn">{fill(c.noWayBack, { name: label, release })}</p>}
              {state!.notes.filter((note) => note !== "needsPort").map((note) => <p key={note} className="desk-method-note">{c[note]}</p>)}
              <p>{deploys ? (apply!.id === "server.ha-apply" ? fill(c.effectPool, { entry: apply!.target }) : c.effectDeploy) : waits ? fill(c.effectWaits, { entry: waits }) : server!.deploy === "never" ? c.effectNotInstalled : c.doneSaved}</p>
              {deploys && server!.deploy === "pending" && <p>{c.effectPending}</p>}
              {otherEffects.map((other) => other.effect && (
                <div key={other.server}>
                  <p>{fill(c.effectOther, { server: other.server })}</p>
                  <ul className="desk-effects">
                    {!other.effect.known && <li className="danger">{fill(c.effectUnknown, { names: other.will.map(nameOf).join(", ") })}</li>}
                    {other.effect.stops.map((id) => <li key={id} className="danger">{fill(c.effectStops, { name: nameOf(id) })}</li>)}
                    {other.effect.moves.map((move) => <li key={move.name} className="danger">{fill(c.effectMoves, { ...move, name: nameOf(move.name) })}</li>)}
                    {other.effect.known && other.effect.starts.map((id) => <li key={id}>{fill(c.effectTurnsOn, { name: nameOf(id) })}</li>)}
                    {other.effect.opens.map((port) => <li key={port}>{fill(c.effectOpens, { port })}</li>)}
                  </ul>
                </div>
              ))}
            </>
          )}
        </>
      ) : step === "warned" ? (
        <>
          <div className="desk-alert warn" role="status">
            <p><strong>{c.savedWarnings}</strong></p>
            {warnings.map((line) => <p key={line}>{line}</p>)}
          </div>
          {closed.map(portNote)}
        </>
      ) : (step === "deploy" || step === "back") && failed && !undone ? (
        <>
          <OperationNotes
            result={{ text: error instanceof OperationFailure ? error.text : "" }}
            failed
            language={language}
            onDeploy={(target) => onNext("deploy", target)}
          />
          <p className="desk-alert warn" role="status">
            {step === "back" ? fill(c.mayDiffer, { names: changed.join(", ") })
              : outdated ? [fill(c.outdated, { name: outdated }), changed.length && fill(c.changeStays, { names: changed.join(", ") })].filter(Boolean).join(" ")
              : c.deployFailed}
          </p>
        </>
      ) : step === "undo" && failed ? (
        <p className="desk-alert warn" role="status">{differs && !outdated ? `${c.undoFailed} ${c.undoDiffers}` : c.undoFailed}</p>
      ) : undone ? (
        <>
          <OperationNotes result={{ text: applied }} failed={false} language={language} onDeploy={(target) => onNext("deploy", target)} />
          <p className={`desk-alert ${outdated ? "warn" : "ok"}`} role="status">{outdated ? fill(c.undoneOutdated, { name: outdated }) : c.undone}</p>
        </>
      ) : step === "done" ? (
        <>
          <p className="desk-alert ok" role="status">
            {!deploys ? c.doneSaved : fill(action?.kind === "disable" ? c.doneDisable : action?.kind === "makePrimary" ? c.donePrimary : c.doneEnable, { name: label })}
          </p>
          <OperationNotes result={{ text: applied }} failed={false} language={language} onDeploy={(target) => onNext("deploy", target)} />
          {apply?.via?.kind === "entryBlocks" && <p className="desk-alert warn">{fill(serversCopy(language).entryBlocks, { name: apply.via.entry })}</p>}
          {notes.map(portNote)}
        </>
      ) : (
        <>
          <p><strong>{{ certificate: c.stepCertificate, save: c.stepSave, deploy: c.stepDeploy, undo: c.stepUndo, back: c.stepBack }[step]}</strong></p>
          {step === "back" || (step === "undo" && changed.length > 0) ? <p>{c.keepOpenBack}</p> : step !== "undo" && deploys && <p>{c.keepOpen}</p>}
        </>
      )}
      {mustCompare && !busy && ["review", "warned", "deploy", "back"].includes(step) && (
        <HeldConfirm language={language} unknown={held !== "yes"} compared={compared} onCompared={setCompared} />
      )}
    </TaskDialog>
  );
}

import type { Server } from "../api";
import type { Snapshot } from "./api";
import type { Language } from "./strings";
import { fill, methodsCopy, profileName, reasonText, serversCopy, serverTasksCopy } from "./strings";
import { bytes } from "./model";
import { profileUsage } from "./overviewModel";
import { ENCRYPTED_XHTTP, HYSTERIA2, PLAIN_XHTTP, REALITY, TLS, XHTTP_REALITY, XHTTP_TLS, isBlocked, methodStates, portOf, runningProfiles } from "./profileModel";
import type { CoreProfile, MethodAction, MethodState } from "./profileModel";
import { cardAction } from "./serversModel";
import { useProfiles } from "./useProfiles";

type Copy = ReturnType<typeof methodsCopy>;
/** Texts in the language of the person. A profile that is not here keeps the words of Core. */
const about: Record<string, [keyof Copy, keyof Copy]> = {
  [REALITY]: ["aboutReality", "appsAlmostAll"],
  [TLS]: ["aboutTls", "appsAlmostAll"],
  [ENCRYPTED_XHTTP]: ["aboutEncrypted", "appsXray"],
  [PLAIN_XHTTP]: ["aboutPlain", "appsPlain"],
  [XHTTP_REALITY]: ["aboutXhttpReality", "appsXrayNew"],
  [XHTTP_TLS]: ["aboutXhttpTls", "appsXrayNew"],
  [HYSTERIA2]: ["aboutHysteria", "appsHysteria"],
};
const nameOf = (profile: CoreProfile) => (about[profile.name] ? profileName(profile.name) : profile.label);

export function ConnectionMethods({
  server,
  servers,
  snapshot,
  language,
  canChoose,
  onChoose,
}: {
  server: Server;
  servers: Server[];
  snapshot: Snapshot;
  language: Language;
  canChoose: (id: string) => boolean;
  onChoose: (id: string, named: Record<string, string>) => void;
}) {
  const c = methodsCopy(language);
  const sc = serversCopy(language);
  const { profiles, failed } = useProfiles(server.profiles);
  // What people use now comes first.
  const states = methodStates(server, profiles ?? [])
    .sort((a, b) => Number(b.primary) - Number(a.primary) || Number(b.enabled) - Number(a.enabled));
  // Without a way to know what the server runs, only a deploy makes it sure.
  const unknown = runningProfiles(server) === null;
  const apply = cardAction(unknown ? { ...server, deploy: "pending" } : server, servers);
  const usage = profileUsage([server], snapshot)?.rows ?? [];
  const label = (action: MethodAction) =>
    action.kind === "enable"
      ? c.enable
      : action.kind === "disable"
        ? c.disable
        : action.kind === "makePrimary"
          ? c.makePrimary
          : fill(c.replace443, { name: profileName(action.replaces) });
  const certified = states.find((state) => state.enabled && state.profile.certificate);
  /** The dialog that brings what is missing, or that renews what is there. */
  function help(state: MethodState): [string, string] | null {
    if (isBlocked(state, "XRAY_TOO_OLD")) return ["update.apply", c.updateServer];
    if (isBlocked(state, "DOMAIN_REQUIRED")) return ["server.set-domain", c.setDomain];
    if (state.notes.includes("needsCertificate") || state === certified)
      return ["server.certificate", serverTasksCopy(language).certificateOffer];
    return null;
  }
  return (
    <section className="desk-methods" aria-labelledby="desk-methods-title">
      <div className="desk-section-heading">
        <h3 id="desk-methods-title">{c.title}</h3>
        <small>{c.hint}</small>
      </div>
      {(unknown || server.deploy === "pending") && (
        <div className="desk-alert desk-methods-pending" role="status">
          <p>{unknown ? c.unknownRuns : c.pending}</p>
          {apply?.id && canChoose(apply.id) && (
            <button className="button primary" onClick={() => onChoose(apply.id!, { server: apply.target })}>
              {apply.via?.kind === "through"
                ? fill(c.applyVia, { name: apply.via.entry })
                : apply.via?.kind === "entryFirst"
                  ? fill(sc.applyFirst, { name: apply.via.entry })
                  : c.apply}
            </button>
          )}
          {apply?.via?.kind === "entryBlocks" && <p>{fill(sc.entryBlocks, { name: apply.via.entry })}</p>}
        </div>
      )}
      {failed && <p className="desk-alert warn" role="status">{c.unreadable}</p>}
      <ul>
        {states.map((state) => {
          const { profile } = state;
          const texts = about[profile.name];
          const name = nameOf(profile);
          const used = usage.find((row) => row.profile === profile.name);
          const missing = help(state);
          const actions = state.actions.filter((action) => canChoose(action.action));
          return (
            <li key={profile.name} className={`desk-method ${state.enabled ? "on" : "off"}`} aria-label={name}>
              <div className="desk-method-head">
                <strong>{name}</strong>
                <span className={`desk-method-state ${state.primary ? "primary" : state.enabled ? "on" : ""}`}>
                  {state.primary ? c.primary : state.enabled ? c.on : c.off}
                </span>
              </div>
              <p>{texts ? c[texts[0]] : profile.description}</p>
              <p>
                {fill(c.port, { port: portOf(profile) })} · {fill(c.apps, { apps: texts ? c[texts[1]] : profile.apps })}
              </p>
              {state.enabled && used && (
                <p>{fill(c.traffic, { today: bytes(used.today), total: bytes(used.total) })}</p>
              )}
              {state.blocked.map((reason) => (
                <p key={reason.code} className="desk-method-blocked">
                  {reasonText(reason, language)}
                </p>
              ))}
              {state.notes.map((note) => (
                <p key={note} className="desk-method-note">
                  {fill(c[note], { port: portOf(profile) })}
                </p>
              ))}
              {(actions.length > 0 || (missing && canChoose(missing[0]))) && (
                <div className="desk-method-actions">
                  {missing && canChoose(missing[0]) && (
                    <button className="button" onClick={() => onChoose(missing[0], { server: server.name })}>
                      {missing[1]}
                    </button>
                  )}
                  {actions.map((action) => (
                    <button
                      key={action.kind}
                      className={`button ${action.kind === "disable" || action.kind === "makePrimary" ? "" : "primary"}`}
                      aria-label={`${label(action)}: ${name}`}
                      onClick={() => onChoose(action.action, { server: server.name, profile: profile.name })}
                    >
                      {label(action)}
                    </button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

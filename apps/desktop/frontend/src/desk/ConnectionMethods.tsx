import type { Server } from "../api";
import type { Language } from "./strings";
import { fill, methodsCopy, profileName, serversCopy, serverTasksCopy } from "./strings";
import { ENCRYPTED_XHTTP, PLAIN_XHTTP, REALITY, TLS, methodStates } from "./profileModel";
import type { MethodAction } from "./profileModel";
import { cardAction } from "./serversModel";

const about: Record<string, "aboutReality" | "aboutTls" | "aboutEncrypted" | "aboutPlain"> = {
  [REALITY]: "aboutReality",
  [TLS]: "aboutTls",
  [ENCRYPTED_XHTTP]: "aboutEncrypted",
  [PLAIN_XHTTP]: "aboutPlain",
};

export function ConnectionMethods({
  server,
  servers,
  language,
  canChoose,
  onChoose,
}: {
  server: Server;
  servers: Server[];
  language: Language;
  canChoose: (id: string) => boolean;
  onChoose: (id: string, named: Record<string, string>) => void;
}) {
  const c = methodsCopy(language);
  const sc = serversCopy(language);
  const states = methodStates(server, servers);
  const apply = cardAction(server, servers);
  const label = (action: MethodAction) =>
    action.kind === "enable"
      ? c.enable
      : action.kind === "disable"
        ? c.disable
        : action.kind === "makePrimary"
          ? c.makePrimary
          : fill(c.replace443, { name: profileName(action.replaces) });
  const certificate = (profile: string) =>
    profile === TLS && server.role !== "proxy" && canChoose("server.certificate");
  return (
    <section className="desk-methods" aria-labelledby="desk-methods-title">
      <div className="desk-section-heading">
        <h3 id="desk-methods-title">{c.title}</h3>
        <small>{c.hint}</small>
      </div>
      {server.deploy === "pending" && (
        <div className="desk-alert desk-methods-pending" role="status">
          <p>{c.pending}</p>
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
      <ul>
        {states.map((state) => (
          <li
            key={state.profile}
            className={`desk-method ${state.enabled ? "on" : "off"}`}
            aria-label={profileName(state.profile)}
          >
            <div className="desk-method-head">
              <strong>{profileName(state.profile)}</strong>
              <span className={`desk-method-state ${state.primary ? "primary" : state.enabled ? "on" : ""}`}>
                {state.primary ? c.primary : state.enabled ? c.on : c.off}
              </span>
            </div>
            <p>{c[about[state.profile]]}</p>
            {state.blocked.map((reason) => (
              <p key={reason} className="desk-method-blocked">
                {c[reason]}
              </p>
            ))}
            {state.notes
              .filter((note) => note === "noTransportEncryption" || !state.enabled)
              .map((note) => (
                <p key={note} className="desk-method-note">
                  {c[note]}
                </p>
              ))}
            {(state.actions.some((action) => canChoose(action.action)) || certificate(state.profile)) && (
              <div className="desk-method-actions">
                {certificate(state.profile) && (
                  <button className="button" onClick={() => onChoose("server.certificate", { server: server.name })}>
                    {serverTasksCopy(language).certificateOffer}
                  </button>
                )}
                {state.actions
                  .filter((action) => canChoose(action.action))
                  .map((action) => (
                    <button
                      key={action.kind}
                      className={`button ${action.kind === "disable" ? "" : action.kind === "makePrimary" ? "" : "primary"}`}
                      aria-label={`${label(action)}: ${profileName(state.profile)}`}
                      onClick={() =>
                        onChoose(action.action, { server: server.name, profile: state.profile })
                      }
                    >
                      {label(action)}
                    </button>
                  ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

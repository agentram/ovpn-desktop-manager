import type { Server } from "../api";
import type { Language } from "./strings";
import { fill, serversCopy, serverTasksCopy, subscriptionsCopy } from "./strings";
import { Flag } from "./primitives";
import { applyFor, deliveryCandidates, publishToggle, subscriptionSetup } from "./subscriptionModel";

/**
 * Subscription mode on the Users screen: where subscriptions are served from,
 * which servers they offer, and the step that is still missing.
 */
export function Subscriptions({
  servers,
  language,
  canChoose,
  onChoose,
}: {
  servers: Server[];
  language: Language;
  canChoose: (id: string) => boolean;
  onChoose: (id: string, values: Record<string, string>, args: string[]) => void;
}) {
  const c = subscriptionsCopy(language);
  const sc = serversCopy(language);
  const info = serverTasksCopy(language);
  const setup = subscriptionSetup(servers);
  const delivery = setup.delivery;
  const apply = delivery ? applyFor(delivery, servers) : null;
  const candidates = deliveryCandidates(servers);
  const ready = candidates.filter((candidate) => !candidate.blocked.length);
  const summary =
    setup.mode === "off"
      ? c.off
      : setup.mode === "starting" || setup.mode === "unconfirmed"
        ? fill(c[setup.mode], { name: delivery!.name })
        : fill(setup.published ? c.on : c.onNothingPublished, { name: delivery!.name });
  const run = (id: string, values: Record<string, string>, target: string) => {
    if (canChoose(id)) onChoose(id, values, [target]);
  };
  return (
    <section className={`panel desk-subscriptions ${setup.mode}`} aria-labelledby="desk-subscriptions-title">
      <header>
        <span className={`status-dot ${setup.mode === "on" ? "good" : setup.mode === "off" ? "" : "warn"}`} aria-hidden="true" />
        <div>
          <h2 id="desk-subscriptions-title">{c.title}</h2>
          <p>{summary}</p>
        </div>
        {setup.mode !== "on" && apply?.id && canChoose(apply.id) && (
          <button className="button primary" onClick={() => run(apply.id!, {}, apply.target)}>
            {apply.via ? fill(sc.applyVia, { name: apply.via.entry }) : sc.apply}
          </button>
        )}
      </header>
      <details open={setup.mode === "starting" || setup.mode === "unconfirmed"}>
        <summary>{setup.mode === "off" ? c.setUp : c.manage}</summary>
        {setup.mode === "off" && (
          <div className="desk-subscriptions-step">
            <h3>{c.chooseDelivery}</h3>
            <p>{c.chooseHint}</p>
            {ready.length === 0 && <p className="desk-subscriptions-empty">{c.noCandidate}</p>}
            <ul aria-label={c.chooseDelivery}>
              {candidates.map(({ server, blocked }) => (
                <li key={server.id} className={blocked.length ? "blocked" : ""}>
                  <strong><Flag country={server.country} />{server.name}</strong>
                  {blocked.length ? (
                    <small>{blocked.map((reason) => c[reason]).join(" · ")}</small>
                  ) : (
                    canChoose("server.delivery") && (
                      <button
                        className="button"
                        onClick={() => run("server.delivery", { enable: "true" }, server.name)}
                      >
                        {fill(c.serveFrom, { name: server.name })}
                      </button>
                    )
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="desk-subscriptions-step">
          <h3>{c.manage}</h3>
          {servers.some((server) => server.role === "proxy") && <p>{c.haHint}</p>}
          {setup.published > 0 && <p>{setup.published === 1 && delivery ? c.lastOfferedHint : c.offerHint}</p>}
          <ul aria-label={c.manage}>
            {setup.entrypoints.map((server) => {
              const toggle = publishToggle(server);
              const pendingApply = server.subscription === "pending" ? applyFor(server, servers) : null;
              return (
                <li key={server.id}>
                  <strong><Flag country={server.country} />{server.name}</strong>
                  <small>
                    {server.subscription === "published"
                      ? c.published
                      : server.subscription === "pending"
                        ? c.pending
                        : c.notOffered}
                  </small>
                  <span className="desk-subscriptions-actions">
                    {pendingApply?.id && canChoose(pendingApply.id) && (
                      <button className="button" onClick={() => run(pendingApply.id!, {}, pendingApply.target)}>
                        {pendingApply.via ? fill(sc.applyVia, { name: pendingApply.via.entry }) : sc.apply}
                      </button>
                    )}
                    {canChoose("server.subscription") && (
                      <button
                        className="button"
                        aria-label={`${toggle.publish ? c.offer : c.stopOffering}: ${server.name}`}
                        onClick={() => run("server.subscription", toggle.values, server.name)}
                      >
                        {toggle.publish ? c.offer : c.stopOffering}
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        {delivery && canChoose("subscription.set-info") && (
          <div className="desk-subscriptions-step">
            <h3>{info.infoTitle}</h3>
            <p>{info.infoIntro}</p>
            <button className="button" onClick={() => onChoose("subscription.set-info", {}, [])}>{c.change}</button>
          </div>
        )}
        {delivery && canChoose("server.delivery") && (
          <div className="desk-subscriptions-step">
            <p>{c.stopHint}</p>
            <button className="button" onClick={() => run("server.delivery", { disable: "true" }, delivery.name)}>
              {c.stop}
            </button>
          </div>
        )}
      </details>
    </section>
  );
}

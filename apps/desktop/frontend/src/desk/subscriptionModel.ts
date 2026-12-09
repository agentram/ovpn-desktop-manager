import type { Server } from "../api";
import { TLS, isPoolBackend } from "./profileModel.ts";
import { cardAction } from "./serversModel.ts";
import type { CardAction } from "./serversModel.ts";

/** Why a server cannot deliver subscriptions. */
export type DeliveryBlock = "disabled" | "entryServer" | "poolBackend" | "needsDomain" | "needsTLS";

export interface DeliveryCandidate {
  server: Server;
  blocked: DeliveryBlock[];
}

/**
 * Core serves subscriptions from one server's own HTTPS origin: it needs the
 * self-SNI TLS method and a domain, and cannot be an HA entry or backend.
 */
export function deliveryCandidates(servers: Server[]): DeliveryCandidate[] {
  return servers.map((server) => {
    const blocked: DeliveryBlock[] = [];
    if (!server.enabled) blocked.push("disabled");
    if (server.role === "proxy") blocked.push("entryServer");
    else if (isPoolBackend(server, servers)) blocked.push("poolBackend");
    if (server.hasDomain === false) blocked.push("needsDomain");
    if (!server.profiles.includes(TLS)) blocked.push("needsTLS");
    return { server, blocked };
  });
}

/**
 * off: no server delivers subscriptions, so Desk shares direct links.
 * starting: the delivery server has saved changes that are not applied.
 * unconfirmed: the delivery server was last deployed by an older Core, which
 * did not record its settings, so Desk cannot tell whether delivery was part
 * of that deploy.
 * on: the last deploy applied the saved settings, delivery included.
 */
export type SubscriptionMode = "off" | "starting" | "unconfirmed" | "on";

export interface SubscriptionSetup {
  mode: SubscriptionMode;
  delivery?: Server;
  /** Servers that can be offered in subscriptions, with their state. */
  entrypoints: Server[];
  published: number;
}

export function subscriptionSetup(servers: Server[]): SubscriptionSetup {
  const delivery = servers.find((server) => server.delivery);
  const mode: SubscriptionMode = !delivery
    ? "off"
    : delivery.deploy === "current"
      ? "on"
      : delivery.deploy === "unknown" || delivery.deploy === undefined
        ? "unconfirmed"
        : "starting";
  const entrypoints = servers.filter((server) => server.enabled);
  return {
    mode,
    delivery,
    entrypoints,
    published: entrypoints.filter((server) => server.subscription === "published").length,
  };
}

/**
 * Apply for a server whose saved state differs from what runs on it. Offering
 * a server in subscriptions is not part of the deploy fingerprint, so a server
 * can wait for a deploy while Core reports its settings as current.
 */
export function applyFor(server: Server, servers: Server[]): CardAction | null {
  const action = cardAction(server, servers);
  if (action) return action;
  const waiting = server.subscription === "pending" || (server.delivery && server.deploy !== "current");
  return waiting ? cardAction({ ...server, deploy: "pending" }, servers) : null;
}

/** The action that adds a server to subscriptions or takes it out. */
export function publishToggle(server: Server): { values: Record<string, string>; publish: boolean } {
  const publish = server.subscription !== "published" && server.subscription !== "pending";
  return { values: { publish: String(publish) }, publish };
}

/**
 * New users get a subscription once delivery is deployed and at least one
 * server is published; until then "Create and share" gives direct access.
 */
export function shareMode(servers: Server[]): "subscription" | "direct" {
  const setup = subscriptionSetup(servers);
  return setup.mode === "on" && setup.published > 0 ? "subscription" : "direct";
}

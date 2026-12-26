import type { Server } from "../api";
import type { ServerLive, Snapshot } from "./api";
import { serverSignal } from "./haModel.ts";
import { isRecent } from "./model.ts";
import type { Tone } from "./model.ts";

export interface ServerCard {
  server: Server;
  tone: Tone;
  status: string;
  /** Traffic of all users on this server in the rolling window, when every reading is fresh. */
  traffic: number | null;
  agentVersion?: string;
  /** For a backend: whether its link to the entry server is enabled. */
  linked?: boolean;
  /** Notes about saved settings and delivery, most important first. */
  notes: ServerNote[];
}

export type ServerNote = "notInstalled" | "changesPending" | "deployUnknown" | "deliversSubscriptions";

export interface ServerPool {
  entry: ServerCard;
  backends: ServerCard[];
  /** Backends with an enabled link that the entry server reports as available. */
  up: number;
  /** Backends with an enabled link. */
  total: number;
}

function live(server: Server, snapshot: Snapshot): ServerLive | undefined {
  return snapshot.running
    ? snapshot.servers.find((row) => row.serverId === server.id)
    : undefined;
}

export function serverNotes(server: Server): ServerNote[] {
  const notes: ServerNote[] = [];
  if (server.deploy === "never") notes.push("notInstalled");
  if (server.deploy === "pending") notes.push("changesPending");
  if (server.deploy === "unknown") notes.push("deployUnknown");
  if (server.delivery) notes.push("deliversSubscriptions");
  return notes;
}

export function serverCard(server: Server, snapshot: Snapshot, linked?: boolean): ServerCard {
  const reading = live(server, snapshot);
  const signal = serverSignal(server, reading);
  const users = reading?.users ?? [];
  const traffic =
    users.length && users.every((row) => row.usedBytes !== null && isRecent(row.trafficAt))
      ? users.reduce((sum, row) => sum + row.usedBytes!, 0)
      : null;
  return {
    server,
    tone: signal.tone,
    status: signal.key,
    traffic,
    agentVersion: reading?.agentVersion,
    linked,
    notes: serverNotes(server),
  };
}

/** HA entry servers with their backends, then every other server. */
export function groupServers(servers: Server[], snapshot: Snapshot) {
  const byId = new Map(servers.map((server) => [server.id, server]));
  const pooled = new Set<string>();
  const pools: ServerPool[] = servers
    .filter((server) => server.role === "proxy")
    .map((entry) => {
      const ha = live(entry, snapshot)?.ha;
      const fresh = ha?.supported && !ha.code && isRecent(ha.checkedAt);
      const links = [...(entry.backends ?? [])].sort((a, b) => a.priority - b.priority);
      const backends = links.flatMap((link) => {
        const backend = byId.get(link.serverId);
        if (!backend) return [];
        pooled.add(backend.id);
        return [serverCard(backend, snapshot, link.enabled)];
      });
      const enabled = links.filter((link) => link.enabled && byId.has(link.serverId));
      const up = fresh
        ? enabled.filter(
            (link) => ha!.backends.find((row) => row.serverId === link.serverId)?.available === true,
          ).length
        : 0;
      return { entry: serverCard(entry, snapshot), backends, up, total: enabled.length };
    });
  const standalone = servers
    .filter((server) => server.role !== "proxy" && !pooled.has(server.id))
    .map((server) => serverCard(server, snapshot));
  return { pools, standalone };
}

/** Enabled HA entry servers a new standalone server can join as a backend. */
export function joinablePools(servers: Server[]): Server[] {
  return servers.filter((server) => server.role === "proxy" && server.enabled);
}

export interface CardAction {
  /** The action to run; null when the card must wait for an entry server. */
  id: "server.init" | "server.ha-apply" | "deploy" | null;
  kind: "install" | "apply";
  /** Server name passed to the action. */
  target: string;
  /**
   * through: the server is in a pool, so its entry applies it (backends first,
   * then the entry). entryFirst: an entry has changes that may include a
   * removed link to this server; the entry must stop routing here before this
   * server is deployed without the pool service user. entryBlocks: such an
   * entry cannot be applied (no enabled backend, or disabled), so deploying
   * this server could cut users who still connect through that entry.
   */
  via?: { kind: "through" | "entryFirst" | "entryBlocks"; entry: string };
}

function hasEnabledBackends(entry: Server): boolean {
  return (entry.backends ?? []).some((link) => link.enabled);
}

/** The Install or Apply action a server card offers, or null. */
export function cardAction(server: Server, servers: Server[]): CardAction | null {
  // After a deploy that failed without a return nobody knows what the server runs, until the next one.
  const kind = server.deploy === "never" ? "install" : server.deploy === "pending" || server.deploy === "unknown" ? "apply" : null;
  if (!kind) return null;
  const applicable = (entry: Server) => entry.enabled && hasEnabledBackends(entry);
  if (server.role === "proxy")
    return applicable(server) ? { id: "server.ha-apply", kind, target: server.name } : null;
  const entry = servers.find(
    (item) =>
      item.role === "proxy" &&
      item.enabled &&
      (item.backends ?? []).some((link) => link.serverId === server.id && link.enabled),
  );
  if (entry)
    return { id: "server.ha-apply", kind, target: entry.name, via: { kind: "through", entry: entry.name } };
  if (kind === "install") return { id: "server.init", kind, target: server.name };
  // An entry deployed before Core recorded its settings reports "unknown", so
  // it may also still route to a server removed from it since.
  const unapplied = servers.filter(
    (item) => item.role === "proxy" && (item.deploy === "pending" || item.deploy === "unknown"),
  );
  const blocking = unapplied.find((item) => !applicable(item));
  if (blocking)
    return { id: null, kind, target: server.name, via: { kind: "entryBlocks", entry: blocking.name } };
  const waiting = unapplied.find(applicable);
  if (waiting)
    return { id: "server.ha-apply", kind, target: waiting.name, via: { kind: "entryFirst", entry: waiting.name } };
  return { id: "deploy", kind, target: server.name };
}

/**
 * Operations that install a new server. An entry server attaches its backends
 * and applies the pool. A server joining a pool is installed on its own first,
 * then attached; applying the pool deploys every backend, the new one with the
 * pool service user, before the entry starts routing to it.
 */
export function installPlan(
  role: string,
  name: string,
  backends: string[],
  pool: string,
): { action: string; values: Record<string, string>; arguments: string[] }[] {
  if (role === "proxy")
    return [
      ...backends.map((backend) => ({
        action: "server.backend.attach",
        values: { proxy: name, backend },
        arguments: [],
      })),
      { action: "server.ha-apply", values: {}, arguments: [name] },
    ];
  const plan = [{ action: "server.init", values: {}, arguments: [name] }];
  if (pool)
    plan.push(
      { action: "server.backend.attach", values: { proxy: pool, backend: name }, arguments: [] },
      { action: "server.ha-apply", values: {}, arguments: [pool] },
    );
  return plan;
}

/** Servers a pool apply touches: its enabled backends, then the entry. */
export function poolTargets(entryName: string, servers: Server[]): string[] {
  const entry = servers.find((item) => item.role === "proxy" && item.name === entryName);
  if (!entry) return [];
  const names = (entry.backends ?? [])
    .filter((link) => link.enabled)
    .flatMap((link) => servers.filter((item) => item.id === link.serverId).map((item) => item.name));
  return [...names, entry.name];
}

import type { Server, User } from "../api";
import type { Job, Snapshot } from "./api";
import { serverSignal } from "./haModel.ts";
import { accessState, closestQuota, connectedState, isRecent } from "./model.ts";
import type { Tone } from "./model.ts";
import { daysLeft } from "./usersModel.ts";

export type VerdictKey =
  | "verdictSetup"
  | "verdictPaused"
  | "verdictChecking"
  | "verdictWorks"
  | "verdictIssues"
  | "verdictProblem";

export interface Verdict {
  key: VerdictKey;
  tone: Tone;
  /** Names of the servers behind a problem or an issue, worst first. */
  servers: string[];
  /** Number of users whose measured access needs attention. */
  users: number;
  /** Number of users that are not set up on every assigned server. */
  missing: number;
}

export type AttentionReason =
  | "userMissing"
  | "serverDown"
  | "serverDegraded"
  | "userFailed"
  | "userQuota"
  | "userExpiry";

export interface AttentionItem {
  id: string;
  tone: Tone;
  reason: AttentionReason;
  server?: Server;
  user?: User;
  /** Status key of a server, or remaining bytes / days for a user. */
  detail?: string | number;
}

/** Line states on the setup map; the legend shows each of them once. */
export type MapLineTone = "ok" | "warn" | "danger" | "off";
export const MAP_LEGEND: readonly MapLineTone[] = ["ok", "warn", "danger", "off"];

/** The line a node draws: its state, or "off" with no result yet or outside its pool. */
export function mapLineTone(node: Pick<TopologyNode, "tone" | "linked">): MapLineTone {
  if (node.linked === false || node.tone === "neutral") return "off";
  return node.tone;
}

export interface TopologyNode {
  server: Server;
  tone: Tone;
  status: string;
  /** For an HA entry server: whether the link to this backend is enabled. */
  linked?: boolean;
}

export interface Topology {
  pools: { entry: TopologyNode; backends: TopologyNode[] }[];
  direct: TopologyNode[];
}

const QUOTA_SHARE = 0.1;
const EXPIRY_DAYS = 7;
const DAY = 86_400_000;

function liveRows(snapshot: Snapshot, username: string) {
  return snapshot.servers
    .flatMap((server) => server.users)
    .filter((row) => row.username === username);
}

function signalOf(server: Server, snapshot: Snapshot) {
  const live = snapshot.running
    ? snapshot.servers.find((row) => row.serverId === server.id)
    : undefined;
  return serverSignal(server, live);
}

const order: Record<Tone, number> = { danger: 0, warn: 1, neutral: 2, ok: 3 };

/** One answer to "does access work right now?" built only from confirmed results. */
export function verdict(
  servers: Server[],
  users: User[],
  snapshot: Snapshot,
): Verdict {
  const active = servers.filter((server) => server.enabled);
  const missing = users.filter((user) => (user.missingNodes ?? 0) > 0).length;
  const empty = { servers: [], users: 0, missing };
  if (!active.length) return { key: "verdictSetup", tone: "neutral", ...empty, missing: 0 };
  if (!snapshot.enabled || !snapshot.running)
    return { key: "verdictPaused", tone: "neutral", ...empty };
  const signals = active
    .map((server) => ({ server, signal: signalOf(server, snapshot) }))
    .sort((a, b) => order[a.signal.tone] - order[b.signal.tone]);
  // Missing assignments are counted on their own; only measured results count here.
  const measured = users
    .filter((user) => !user.missingNodes)
    .map((user) => accessState(user, liveRows(snapshot, user.username), true, true).key);
  const failing = measured.filter((key) => key === "failed").length;
  const partial = measured.filter((key) => key === "partial").length;
  const down = signals.filter((row) => row.signal.tone === "danger");
  if (down.length || failing)
    return {
      key: "verdictProblem",
      tone: "danger",
      servers: down.map((row) => row.server.name),
      users: failing + partial,
      missing,
    };
  const degraded = signals.filter((row) => row.signal.tone === "warn");
  if (degraded.length || partial || missing)
    return {
      key: "verdictIssues",
      tone: "warn",
      servers: degraded.map((row) => row.server.name),
      users: partial,
      missing,
    };
  if (signals.some((row) => row.signal.tone === "neutral"))
    return { key: "verdictChecking", tone: "neutral", ...empty };
  return { key: "verdictWorks", tone: "ok", ...empty };
}

/** Servers and users that need an operator, worst first, one item per cause. */
export function attention(
  servers: Server[],
  users: User[],
  snapshot: Snapshot,
  now = Date.now(),
): AttentionItem[] {
  const items: AttentionItem[] = [];
  if (snapshot.enabled && snapshot.running) {
    for (const server of servers.filter((row) => row.enabled)) {
      const signal = signalOf(server, snapshot);
      if (signal.tone === "danger" || signal.tone === "warn")
        items.push({
          id: `server:${server.id}`,
          tone: signal.tone,
          reason: signal.tone === "danger" ? "serverDown" : "serverDegraded",
          server,
          detail: signal.key,
        });
    }
  }
  for (const user of users) {
    const rows = liveRows(snapshot, user.username);
    if (user.missingNodes) {
      items.push({
        id: `user:${user.username}:missing`,
        tone: "warn",
        reason: "userMissing",
        user,
        detail: user.missingNodes,
      });
      continue;
    }
    const checked = snapshot.enabled && snapshot.running;
    const access = accessState(user, rows, snapshot.running, snapshot.enabled);
    if (checked && (access.key === "failed" || access.key === "partial")) {
      items.push({
        id: `user:${user.username}:access`,
        tone: access.tone,
        reason: "userFailed",
        user,
      });
      continue;
    }
    if (user.eligibleNodes === 0) continue;
    const quota = closestQuota(rows.filter((row) => isRecent(row.trafficAt)));
    if (
      quota &&
      quota.remainingBytes! <= quota.quotaBytes! * QUOTA_SHARE
    ) {
      items.push({
        id: `user:${user.username}:quota`,
        tone: "warn",
        reason: "userQuota",
        user,
        detail: quota.remainingBytes!,
      });
      continue;
    }
    const expiry = user.earliestExpiry ? Date.parse(user.earliestExpiry) : NaN;
    if (Number.isFinite(expiry) && expiry > now && expiry - now <= EXPIRY_DAYS * DAY)
      items.push({
        id: `user:${user.username}:expiry`,
        tone: "warn",
        reason: "userExpiry",
        user,
        // Counted as on the Users screen.
        detail: daysLeft(user, now)!,
      });
  }
  return items.sort((a, b) => order[a.tone] - order[b.tone]);
}

/** HA pools with their backends, then servers that users reach directly. */
export function topology(servers: Server[], snapshot: Snapshot): Topology {
  const node = (server: Server, linked?: boolean): TopologyNode => {
    const signal = signalOf(server, snapshot);
    return { server, tone: signal.tone, status: signal.key, linked };
  };
  const byId = new Map(servers.map((server) => [server.id, server]));
  const pooled = new Set<string>();
  const pools = servers
    .filter((server) => server.role === "proxy")
    .map((entry) => {
      const backends = [...(entry.backends ?? [])]
        .sort((a, b) => a.priority - b.priority)
        .flatMap((link) => {
          const backend = byId.get(link.serverId);
          if (!backend) return [];
          pooled.add(backend.id);
          return [node(backend, link.enabled)];
        });
      return { entry: node(entry), backends };
    });
  const direct = servers
    .filter((server) => server.role !== "proxy" && !pooled.has(server.id))
    .map((server) => node(server));
  return { pools, direct };
}

/** Facts shown next to the verdict; null when not measured yet. */
export function facts(users: User[], snapshot: Snapshot) {
  const presence = users.map((user) =>
    connectedState(liveRows(snapshot, user.username), snapshot.running),
  );
  const known = presence.filter((value) => value !== null).length;
  const online = presence.filter((value) => value === true).length;
  const readings = snapshot.servers.flatMap((server) => server.users);
  const trafficKnown =
    readings.length > 0 &&
    readings.length === users.reduce((sum, user) => sum + user.configuredNodes, 0) &&
    readings.every((row) => row.usedBytes !== null && isRecent(row.trafficAt));
  return {
    traffic: trafficKnown ? readings.reduce((sum, row) => sum + row.usedBytes!, 0) : null,
    online: snapshot.running && (known === users.length || online > 0) ? online : null,
    onlinePartial: known < users.length,
    withAccess: users.filter((user) => user.eligibleNodes > 0).length,
  };
}

export interface ProfileUsageRow {
  server: Server;
  /** Profile ID, or the inbound tag when the profile is unknown. */
  profile: string;
  today: number;
  total: number;
  accepted: number | null;
  blocked: number | null;
  activeUsers: number | null;
}

export interface ProfileUsageSummary {
  /** UTC day of the reports; null when no server reported one. */
  date: string | null;
  rows: ProfileUsageRow[];
  /** Servers whose agent does not report usage per profile until the next deploy. */
  updateRequired: Server[];
  /** Servers that gave no report. */
  unanswered: Server[];
  /** Reporting servers that do not count connections and active users. */
  connectionsOff: Server[];
}

/** Today's usage per transport profile on each enabled server; null while checks are off. */
export function profileUsage(servers: Server[], snapshot: Snapshot): ProfileUsageSummary | null {
  if (!snapshot.enabled || !snapshot.running) return null;
  const summary: ProfileUsageSummary = {
    date: null,
    rows: [],
    updateRequired: [],
    unanswered: [],
    connectionsOff: [],
  };
  for (const server of servers.filter((row) => row.enabled)) {
    const report = snapshot.servers.find((row) => row.serverId === server.id)?.profileUsage;
    if (!report || report.code) {
      (report?.code === "AGENT_UPDATE_REQUIRED" ? summary.updateRequired : summary.unanswered).push(server);
      continue;
    }
    if (report.date && (!summary.date || report.date > summary.date)) summary.date = report.date;
    if (!report.connectionsAvailable) summary.connectionsOff.push(server);
    const rows = report.profiles
      .map((usage) => ({
        server,
        profile: usage.profile || usage.inboundTag,
        today: usage.uplinkBytes + usage.downlinkBytes,
        total: usage.totalUplinkBytes + usage.totalDownlinkBytes,
        accepted: report.connectionsAvailable ? usage.acceptedConnections : null,
        blocked: report.connectionsAvailable ? usage.blockedConnections : null,
        activeUsers: report.connectionsAvailable ? usage.activeUsers : null,
      }))
      .sort((a, b) => b.today - a.today || b.total - a.total || a.profile.localeCompare(b.profile));
    summary.rows.push(...rows);
  }
  return summary;
}

/** The newest operations, for the one-line summary on the Overview. */
export function recentJobs(jobs: Job[], count = 3): Job[] {
  return [...jobs].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)).slice(0, count);
}

export function jobTone(job: Pick<Job, "state">): Tone {
  if (job.state === "succeeded") return "ok";
  if (job.state === "running" || job.state === "queued") return "warn";
  if (job.state === "cancelled") return "neutral";
  return "danger";
}

import type { Server, User } from "../api";
import type { Snapshot, UserLive } from "./api";
import { accessState, closestQuota, connectedState, isRecent } from "./model.ts";

export type UserFilter = "all" | "online" | "attention" | "disabled";
export const userFilters: UserFilter[] = ["all", "online", "attention", "disabled"];

const QUOTA_SHARE = 0.1;
const EXPIRY_DAYS = 7;
const DAY = 86_400_000;

export function liveRows(snapshot: Snapshot, username: string): UserLive[] {
  return snapshot.servers
    .flatMap((server) => server.users)
    .filter((row) => row.username === username);
}

/** The filters a user belongs to besides "all". */
export function userGroups(user: User, snapshot: Snapshot, now = Date.now()): Set<UserFilter> {
  const groups = new Set<UserFilter>(["all"]);
  if (user.eligibleNodes === 0) {
    groups.add("disabled");
    return groups;
  }
  const rows = liveRows(snapshot, user.username);
  if (connectedState(rows, snapshot.running) === true) groups.add("online");
  const access = accessState(user, rows, snapshot.running, snapshot.enabled);
  const quota = closestQuota(rows.filter((row) => isRecent(row.trafficAt)));
  const expiry = user.earliestExpiry ? Date.parse(user.earliestExpiry) : NaN;
  if (
    access.tone === "warn" ||
    access.tone === "danger" ||
    (quota && quota.remainingBytes! <= quota.quotaBytes! * QUOTA_SHARE) ||
    (Number.isFinite(expiry) && expiry >= now && expiry - now <= EXPIRY_DAYS * DAY)
  )
    groups.add("attention");
  return groups;
}

export function filterUsers(
  users: User[],
  snapshot: Snapshot,
  filter: UserFilter,
  query: string,
  now = Date.now(),
) {
  const groups = new Map(users.map((user) => [user.username, userGroups(user, snapshot, now)]));
  const counts = Object.fromEntries(
    userFilters.map((name) => [
      name,
      users.filter((user) => groups.get(user.username)!.has(name)).length,
    ]),
  ) as Record<UserFilter, number>;
  const needle = query.trim().toLowerCase();
  const rows = users.filter(
    (user) =>
      groups.get(user.username)!.has(filter) &&
      (!needle || user.username.toLowerCase().includes(needle)),
  );
  return { rows, counts };
}

/** Days until the earliest access end (negative once it passed), or null without an end date. */
export function daysLeft(user: User, now = Date.now()): number | null {
  const expiry = user.earliestExpiry ? Date.parse(user.earliestExpiry) : NaN;
  if (!Number.isFinite(expiry)) return null;
  if (expiry <= now) return -1;
  return Math.floor((expiry - now) / DAY);
}

export const quotaPresetsGB = [50, 100, 300];
export const expiryPresetsMonths = [1, 3, 12];

/** The UTC calendar date a number of months from now, as YYYY-MM-DD. */
export function monthsFromNow(months: number, now = Date.now()): string {
  const date = new Date(now);
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(), last));
  return target.toISOString().slice(0, 10);
}

/**
 * Values for sharing a new user's access. A single enabled HA entry server,
 * or else a single enabled server, is chosen so the link opens at once.
 */
export function shareDefaults(username: string, servers: Server[]): Record<string, string> {
  const enabled = servers.filter((server) => server.enabled);
  const entries = enabled.filter((server) => server.role === "proxy");
  const only = entries.length === 1 ? entries[0] : enabled.length === 1 ? enabled[0] : undefined;
  return only ? { username, server: only.name } : { username };
}

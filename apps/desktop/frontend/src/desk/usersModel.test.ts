import { test } from "node:test";
import assert from "node:assert/strict";
import { daysLeft, filterUsers, monthsFromNow, shareDefaults, userGroups } from "./usersModel.ts";
import type { Server } from "../api";
import type { Snapshot, UserLive } from "./api";
import type { User } from "../api";

const now = Date.parse("2030-01-10T12:00:00Z");
const fresh = new Date(Date.now() - 5_000).toISOString();

function user(username: string, extra: Partial<User> = {}): User {
  return {
    username,
    configuredNodes: 1,
    enabledNodes: 1,
    eligibleNodes: 1,
    disabledNodes: 0,
    expiredNodes: 0,
    blockedNodes: 0,
    quotaMinBytes: 0,
    quotaMaxBytes: 0,
    policyDiff: false,
    identityConflict: false,
    ...extra,
  };
}
function row(username: string, extra: Partial<UserLive> = {}): UserLive {
  return {
    serverId: "1",
    username,
    connected: false,
    presenceAt: fresh,
    trafficAt: fresh,
    usedBytes: 1,
    quotaBytes: null,
    remainingBytes: null,
    quotaEnabled: null,
    runtimeApplied: true,
    routesTotal: 1,
    routesPassed: 1,
    routesFailed: 0,
    ...extra,
  };
}
function snapshot(users: UserLive[], extra: Partial<Snapshot> = {}): Snapshot {
  return {
    enabled: true,
    running: true,
    servers: [{ serverId: "1", state: "online", checkedAt: fresh, users }],
    routes: [],
    checked: 1,
    total: 1,
    active: 1,
    ...extra,
  };
}

test("users are grouped by presence, attention and disabled access", () => {
  const live = snapshot([
    row("alice", { connected: true }),
    row("bob", { quotaBytes: 100, remainingBytes: 4 }),
    row("carol"),
    row("dave", { routesPassed: 0, routesFailed: 1 }),
  ]);
  assert.deepEqual([...userGroups(user("alice"), live, now)], ["all", "online"]);
  assert.deepEqual([...userGroups(user("bob"), live, now)], ["all", "attention"]);
  assert.deepEqual(
    [...userGroups(user("carol", { earliestExpiry: "2030-01-12T00:00:00Z" }), live, now)],
    ["all", "attention"],
  );
  assert.deepEqual([...userGroups(user("dave"), live, now)], ["all", "attention"]);
  assert.deepEqual(
    [...userGroups(user("erin", { eligibleNodes: 0, disabledNodes: 1 }), live, now)],
    ["all", "disabled"],
  );
});

test("filters count every group and combine with the search", () => {
  const users = [
    user("alice"),
    user("alfred", { eligibleNodes: 0, expiredNodes: 1 }),
    user("bob"),
  ];
  const live = snapshot([row("alice", { connected: true }), row("bob")]);
  const all = filterUsers(users, live, "all", "", now);
  assert.deepEqual(all.counts, { all: 3, online: 1, attention: 0, disabled: 1 });
  assert.deepEqual(
    filterUsers(users, live, "all", " AL ", now).rows.map((item) => item.username),
    ["alice", "alfred"],
  );
  assert.deepEqual(
    filterUsers(users, live, "disabled", "", now).rows.map((item) => item.username),
    ["alfred"],
  );
});

test("presence is unknown, not offline, while checks are stopped", () => {
  const stopped = snapshot([row("alice", { connected: true })], { running: false });
  assert.equal(userGroups(user("alice"), stopped, now).has("online"), false);
});

test("days left count whole days, a passed end is negative and no end date is null", () => {
  assert.equal(daysLeft(user("a"), now), null);
  assert.equal(daysLeft(user("a", { earliestExpiry: "2030-01-12T00:00:00Z" }), now), 1);
  assert.equal(daysLeft(user("a", { earliestExpiry: "2030-01-10T18:00:00Z" }), now), 0);
  assert.equal(daysLeft(user("a", { earliestExpiry: "2030-01-10T00:00:00Z" }), now), -1);
});

test("end date presets add calendar months and clamp to the month's last day", () => {
  assert.equal(monthsFromNow(1, now), "2030-02-10");
  assert.equal(monthsFromNow(12, now), "2031-01-10");
  assert.equal(monthsFromNow(1, Date.parse("2030-01-31T10:00:00Z")), "2030-02-28");
});

test("sharing picks the only HA entry or the only server, otherwise asks", () => {
  const node = (name: string, role = "vpn", enabled = true) =>
    ({ id: name, name, role, enabled, primaryProfile: "", profiles: [], xrayVersion: "", runtime: "" }) as Server;
  assert.deepEqual(shareDefaults("a", [node("one")]), { username: "a", server: "one" });
  assert.deepEqual(shareDefaults("a", [node("one"), node("two", "vpn", false)]), { username: "a", server: "one" });
  assert.deepEqual(shareDefaults("a", [node("one"), node("two")]), { username: "a" });
  assert.deepEqual(shareDefaults("a", [node("one"), node("two"), node("entry", "proxy")]), { username: "a", server: "entry" });
});

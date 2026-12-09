import { test } from "node:test";
import assert from "node:assert/strict";
import { attention, facts, topology, verdict } from "./overviewModel.ts";
import type { ServerLive, Snapshot, UserLive } from "./api";
import type { Server, User } from "../api";

const now = Date.parse("2030-01-10T12:00:00Z");
const fresh = new Date(Date.now() - 5_000).toISOString();

function server(id: string, extra: Partial<Server> = {}): Server {
  return {
    id,
    name: `node-${id}`,
    role: "vpn",
    enabled: true,
    primaryProfile: "reality",
    profiles: ["reality"],
    xrayVersion: "",
    runtime: "",
    ...extra,
  };
}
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
function row(serverId: string, username: string, extra: Partial<UserLive> = {}): UserLive {
  return {
    serverId,
    username,
    connected: false,
    presenceAt: fresh,
    trafficAt: fresh,
    usedBytes: 10,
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
function live(serverId: string, state: string, users: UserLive[] = [], extra: Partial<ServerLive> = {}): ServerLive {
  return { serverId, state, checkedAt: fresh, users, ...extra };
}
function snapshot(servers: ServerLive[], extra: Partial<Snapshot> = {}): Snapshot {
  return { enabled: true, running: true, servers, routes: [], checked: 1, total: 1, active: 1, ...extra };
}

test("the verdict needs servers and running checks before it says anything", () => {
  assert.equal(verdict([], [], snapshot([])).key, "verdictSetup");
  assert.equal(verdict([server("1", { enabled: false })], [], snapshot([])).key, "verdictSetup");
  assert.equal(verdict([server("1")], [], snapshot([], { enabled: false })).key, "verdictPaused");
  assert.equal(verdict([server("1")], [], snapshot([], { running: false })).key, "verdictPaused");
});

test("the verdict is grey until every server has a fresh result", () => {
  const servers = [server("1"), server("2")];
  const result = verdict(servers, [], snapshot([live("1", "online")]));
  assert.deepEqual([result.key, result.tone], ["verdictChecking", "neutral"]);
  assert.equal(verdict(servers, [], snapshot([live("1", "online"), live("2", "online")])).key, "verdictWorks");
});

test("a confirmed server failure is a problem; an unreachable agent is an issue", () => {
  const servers = [server("1"), server("2")];
  const down = verdict(servers, [], snapshot([live("1", "failed"), live("2", "online")]));
  assert.deepEqual([down.key, down.tone, down.servers], ["verdictProblem", "danger", ["node-1"]]);
  const agent = verdict(servers, [], snapshot([live("1", "unreachable"), live("2", "online")]));
  assert.deepEqual([agent.key, agent.tone, agent.servers], ["verdictIssues", "warn", ["node-1"]]);
});

test("users whose measured access fails turn the verdict red", () => {
  const servers = [server("1")];
  const users = [user("alice"), user("bob")];
  const result = verdict(
    servers,
    users,
    snapshot([live("1", "online", [row("1", "alice", { routesPassed: 0, routesFailed: 1 }), row("1", "bob")])]),
  );
  assert.deepEqual([result.key, result.users], ["verdictProblem", 1]);
});

test("attention lists failing servers, then users near their limit or end date", () => {
  const servers = [server("1"), server("2")];
  const users = [
    user("alice"),
    user("bob"),
    user("carol", { earliestExpiry: "2030-01-12T00:00:00Z" }),
    user("dave", { earliestExpiry: "2030-03-01T00:00:00Z" }),
    user("erin", { eligibleNodes: 0, disabledNodes: 1, earliestExpiry: "2030-01-11T00:00:00Z" }),
  ];
  const items = attention(
    servers,
    users,
    snapshot([
      live("1", "online", [
        row("1", "alice", { quotaBytes: 100, remainingBytes: 5 }),
        row("1", "bob", { quotaBytes: 100, remainingBytes: 50 }),
        row("1", "carol"),
        row("1", "dave"),
      ]),
      live("2", "failed"),
    ]),
    now,
  );
  assert.deepEqual(
    items.map((item) => [item.id, item.reason, item.detail]),
    [
      ["server:2", "serverDown", "xrayUnavailable"],
      ["user:alice:quota", "userQuota", 5],
      ["user:carol:expiry", "userExpiry", 2],
    ],
  );
});

test("attention stays quiet about servers while checks are off", () => {
  const items = attention([server("1")], [], snapshot([live("1", "failed")], { running: false }), now);
  assert.equal(items.length, 0);
});

test("the topology groups HA backends under their entry server", () => {
  const entry = server("p", {
    role: "proxy",
    backends: [
      { serverId: "b", enabled: true, priority: 2 },
      { serverId: "a", enabled: false, priority: 1 },
    ],
  });
  const map = topology([server("a"), server("b"), entry, server("d")], snapshot([live("b", "failed")]));
  assert.equal(map.pools.length, 1);
  assert.deepEqual(
    map.pools[0].backends.map((node) => [node.server.id, node.linked, node.tone]),
    [
      ["a", false, "neutral"],
      ["b", true, "danger"],
    ],
  );
  assert.deepEqual(map.direct.map((node) => node.server.id), ["d"]);
});

test("facts stay unknown until presence and traffic are measured", () => {
  const users = [user("alice"), user("bob", { eligibleNodes: 0 })];
  assert.deepEqual(facts(users, snapshot([])), {
    traffic: null,
    online: null,
    onlinePartial: true,
    withAccess: 1,
  });
  const measured = facts(
    users,
    snapshot([live("1", "online", [row("1", "alice", { connected: true }), row("1", "bob")])]),
  );
  assert.deepEqual(measured, { traffic: 20, online: 1, onlinePartial: false, withAccess: 1 });
});

test("users missing on assigned servers are an issue of their own, also while checks are off", () => {
  const servers = [server("1")];
  const users = [user("alice", { missingNodes: 1 }), user("bob")];
  const paused = snapshot([live("1", "online", [row("1", "bob")])], { enabled: false });
  assert.deepEqual(
    attention(servers, users, paused, now).map((item) => [item.reason, item.detail]),
    [["userMissing", 1]],
  );
  assert.equal(verdict(servers, users, paused).missing, 1);
  const running = verdict(servers, users, snapshot([live("1", "online", [row("1", "bob")])]));
  assert.deepEqual([running.key, running.users, running.missing], ["verdictIssues", 0, 1]);
});

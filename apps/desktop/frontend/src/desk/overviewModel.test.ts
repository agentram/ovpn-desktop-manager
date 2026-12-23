import { test } from "node:test";
import assert from "node:assert/strict";
import { attention, facts, jobTone, MAP_LEGEND, mapLineTone, profileUsage, recentJobs, topology, verdict } from "./overviewModel.ts";
import type { ProfileUsage, ServerLive, Snapshot, UserLive } from "./api";
import type { Server, User } from "../api";
import { daysLeft } from "./usersModel.ts";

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
      ["user:carol:expiry", "userExpiry", 1],
    ],
  );
});

test("attention counts the days left as the Users screen does", () => {
  for (const [earliestExpiry, days] of [
    ["2030-01-15T06:00:00Z", 4],
    ["2030-01-11T18:00:00Z", 1],
    ["2030-01-10T18:00:00Z", 0],
  ] as const) {
    const person = user("carol", { earliestExpiry });
    const [item] = attention([], [person], snapshot([]), Date.parse("2030-01-10T12:00:00Z"));
    assert.equal(item.detail, days);
    assert.equal(item.detail, daysLeft(person, Date.parse("2030-01-10T12:00:00Z")));
  }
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

function usage(profile: string, today: number, extra: Partial<ProfileUsage> = {}): ProfileUsage {
  return {
    profile,
    inboundTag: `${profile}-in`,
    uplinkBytes: today / 4,
    downlinkBytes: (today * 3) / 4,
    totalUplinkBytes: today,
    totalDownlinkBytes: today * 9,
    acceptedConnections: 7,
    blockedConnections: 1,
    activeUsers: 3,
    ...extra,
  };
}

test("usage by connection method waits for running checks", () => {
  const servers = [server("1")];
  const reported = live("1", "online", [], {
    profileUsage: { date: "2030-01-10", connectionsAvailable: true, profiles: [usage("vless-reality-tcp-vision", 400)] },
  });
  assert.equal(profileUsage(servers, snapshot([reported], { enabled: false })), null);
  assert.equal(profileUsage(servers, snapshot([reported], { running: false })), null);
});

test("usage lists each server's methods, busiest first, with today's and total bytes", () => {
  const servers = [server("1"), server("2"), server("3", { enabled: false })];
  const result = profileUsage(
    servers,
    snapshot([
      live("1", "online", [], {
        profileUsage: {
          date: "2030-01-10",
          connectionsAvailable: true,
          profiles: [usage("vless-xhttp-plain", 100), usage("vless-reality-tcp-vision", 400)],
        },
      }),
      live("2", "online", [], {
        profileUsage: {
          date: "2030-01-10",
          connectionsAvailable: false,
          profiles: [usage("", 80, { inboundTag: "custom-in", acceptedConnections: null, blockedConnections: null, activeUsers: null })],
        },
      }),
      live("3", "online", [], {
        profileUsage: { date: "2030-01-10", connectionsAvailable: true, profiles: [usage("vless-reality-tcp-vision", 1)] },
      }),
    ]),
  )!;
  assert.equal(result.date, "2030-01-10");
  assert.deepEqual(
    result.rows.map((row) => [row.server.id, row.profile, row.today, row.total, row.accepted, row.blocked, row.activeUsers]),
    [
      ["1", "vless-reality-tcp-vision", 400, 4000, 7, 1, 3],
      ["1", "vless-xhttp-plain", 100, 1000, 7, 1, 3],
      // An unknown profile is shown by its inbound tag; no connection diagnostics, no counts.
      ["2", "custom-in", 80, 800, null, null, null],
    ],
  );
  assert.deepEqual(result.connectionsOff.map((row) => row.id), ["2"]);
  assert.deepEqual([result.updateRequired, result.unanswered], [[], []]);
});

test("usage names servers whose agent is too old or did not answer", () => {
  const servers = [server("1"), server("2"), server("3")];
  const result = profileUsage(
    servers,
    snapshot([
      live("1", "online", [], { profileUsage: { connectionsAvailable: false, code: "AGENT_UPDATE_REQUIRED", profiles: [] } }),
      live("2", "unreachable"),
      live("3", "online", [], { profileUsage: { connectionsAvailable: false, code: "AGENT_UNAVAILABLE", profiles: [] } }),
    ]),
  )!;
  assert.equal(result.date, null);
  assert.deepEqual(result.rows, []);
  assert.deepEqual(result.updateRequired.map((row) => row.id), ["1"]);
  assert.deepEqual(result.unanswered.map((row) => row.id), ["2", "3"]);
});

test("every map line state has a legend entry and a neutral or unlinked server is drawn as idle", () => {
  const tones = ["ok", "warn", "danger", "neutral"] as const;
  for (const tone of tones) {
    for (const linked of [undefined, true, false]) {
      const line = mapLineTone({ tone, linked });
      assert.ok(MAP_LEGEND.includes(line), `${tone}/${linked} draws ${line}`);
      if (linked === false || tone === "neutral") assert.equal(line, "off");
      else assert.equal(line, tone);
    }
  }
  assert.deepEqual([...MAP_LEGEND].sort(), ["danger", "off", "ok", "warn"]);
});

test("the overview summarizes the three newest operations", () => {
  const job = (id: string, startedAt: string, state = "succeeded") =>
    ({ id, planId: id, action: "deploy", title: "deploy", state, startedAt, steps: [] });
  const jobs = [
    job("old", "2030-01-01T00:00:00Z"),
    job("new", "2030-01-04T00:00:00Z", "running"),
    job("mid", "2030-01-03T00:00:00Z", "failed"),
    job("older", "2029-12-31T00:00:00Z"),
  ];
  assert.deepEqual(recentJobs(jobs).map((j) => j.id), ["new", "mid", "old"]);
  assert.deepEqual(recentJobs(jobs).map(jobTone), ["warn", "danger", "ok"]);
  assert.equal(jobTone({ state: "cancelled" }), "neutral");
});

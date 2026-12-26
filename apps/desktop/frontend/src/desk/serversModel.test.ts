import { test } from "node:test";
import assert from "node:assert/strict";
import { cardAction, groupServers, installPlan, joinablePools, poolTargets, serverNotes } from "./serversModel.ts";
import type { ServerLive, Snapshot, UserLive } from "./api";
import type { Server } from "../api";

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
function usage(serverId: string, usedBytes: number | null, trafficAt = fresh): UserLive {
  return {
    serverId,
    username: `u-${serverId}-${usedBytes}`,
    connected: null,
    trafficAt,
    usedBytes,
    quotaBytes: null,
    remainingBytes: null,
    quotaEnabled: null,
    runtimeApplied: true,
    routesTotal: 0,
    routesPassed: 0,
    routesFailed: 0,
  };
}
function snapshot(servers: ServerLive[], running = true): Snapshot {
  return { enabled: true, running, servers, routes: [], checked: 0, total: 0, active: 0 };
}

test("pools group backends under their entry server by priority and count available ones", () => {
  const entry = server("p", {
    role: "proxy",
    backends: [
      { serverId: "b", enabled: true, priority: 2 },
      { serverId: "a", enabled: true, priority: 1 },
      { serverId: "c", enabled: false, priority: 3 },
    ],
  });
  const groups = groupServers(
    [server("a"), server("b"), server("c"), entry, server("d")],
    snapshot([
      {
        serverId: "p",
        state: "online",
        checkedAt: fresh,
        users: [],
        ha: {
          supported: true,
          state: "ok",
          checkedAt: fresh,
          backends: [
            { serverId: "a", available: true },
            { serverId: "b", available: false },
          ],
        },
      },
    ]),
  );
  assert.equal(groups.pools.length, 1);
  const pool = groups.pools[0];
  assert.deepEqual(pool.backends.map((card) => [card.server.id, card.linked]), [
    ["a", true],
    ["b", true],
    ["c", false],
  ]);
  assert.deepEqual([pool.up, pool.total], [1, 2]);
  assert.deepEqual(groups.standalone.map((card) => card.server.id), ["d"]);
});

test("a pool without fresh HA readings reports no available backends", () => {
  const entry = server("p", { role: "proxy", backends: [{ serverId: "a", enabled: true, priority: 1 }] });
  const pool = groupServers([server("a"), entry], snapshot([], false)).pools[0];
  assert.deepEqual([pool.up, pool.total], [0, 1]);
});

test("server traffic needs every reading to be fresh", () => {
  const groups = groupServers(
    [server("1"), server("2")],
    snapshot([
      { serverId: "1", state: "online", checkedAt: fresh, users: [usage("1", 10), usage("1", 5)] },
      { serverId: "2", state: "online", checkedAt: fresh, users: [usage("2", 10), usage("2", null)] },
    ]),
  );
  assert.deepEqual(groups.standalone.map((card) => card.traffic), [15, null]);
});

test("notes report saved settings waiting for a deploy and subscription delivery", () => {
  assert.deepEqual(serverNotes(server("1")), []);
  assert.deepEqual(serverNotes(server("1", { deploy: "never" })), ["notInstalled"]);
  assert.deepEqual(serverNotes(server("1", { deploy: "current", delivery: true })), ["deliversSubscriptions"]);
  assert.deepEqual(serverNotes(server("1", { deploy: "pending", delivery: true })), [
    "changesPending",
    "deliversSubscriptions",
  ]);
  // A failed deploy without a return: nobody knows what runs there.
  assert.deepEqual(serverNotes(server("1", { deploy: "unknown" })), ["deployUnknown"]);
});

test("only enabled entry servers can take a new backend", () => {
  assert.deepEqual(
    joinablePools([server("a"), server("p", { role: "proxy" }), server("q", { role: "proxy", enabled: false })]).map(
      (row) => row.id,
    ),
    ["p"],
  );
});

test("card actions route pooled servers through their entry", () => {
  const base = { enabled: true, primaryProfile: "", profiles: [], xrayVersion: "", runtime: "" };
  const vpn = (id: string, deploy: Server["deploy"]): Server => ({ ...base, id, name: id, role: "vpn", deploy });
  const entry = (deploy: Server["deploy"], links: { serverId: string; enabled: boolean }[]): Server => ({
    ...base, id: "e", name: "entry", role: "proxy", deploy,
    backends: links.map((link, i) => ({ ...link, priority: i + 1 })),
  });
  // Standalone servers install with init and apply with deploy.
  assert.deepEqual(cardAction(vpn("a", "never"), [vpn("a", "never")]), { id: "server.init", kind: "install", target: "a" });
  assert.deepEqual(cardAction(vpn("a", "pending"), [vpn("a", "pending")]), { id: "deploy", kind: "apply", target: "a" });
  assert.deepEqual(cardAction(vpn("a", "unknown"), [vpn("a", "unknown")]), { id: "deploy", kind: "apply", target: "a" });
  assert.equal(cardAction(vpn("a", "current"), [vpn("a", "current")]), null);
  // A linked backend is applied through the entry, never on its own.
  const pooled = [vpn("a", "pending"), entry("current", [{ serverId: "a", enabled: true }])];
  assert.deepEqual(cardAction(pooled[0], pooled), {
    id: "server.ha-apply", kind: "apply", target: "entry", via: { kind: "through", entry: "entry" },
  });
  // After a backend is removed, the pending entry is applied first so it stops routing there.
  const removed = [vpn("a", "pending"), vpn("b", "current"), entry("pending", [{ serverId: "b", enabled: true }, { serverId: "a", enabled: false }])];
  assert.deepEqual(cardAction(removed[0], removed), {
    id: "server.ha-apply", kind: "apply", target: "entry", via: { kind: "entryFirst", entry: "entry" },
  });
  // The last backend removed: the entry cannot be applied, so the server waits.
  const last = [vpn("a", "pending"), entry("pending", [{ serverId: "a", enabled: false }])];
  assert.deepEqual(cardAction(last[0], last), {
    id: null, kind: "apply", target: "a", via: { kind: "entryBlocks", entry: "entry" },
  });
  // An entry deployed by an older Core may still route to a removed server.
  const older = [vpn("a", "pending"), vpn("b", "current"), entry("unknown", [{ serverId: "b", enabled: true }])];
  assert.equal(cardAction(older[0], older)?.via?.kind, "entryFirst");
  // A disabled entry cannot apply its pool; its linked backend keeps the service user.
  const disabled = [vpn("a", "pending"), { ...entry("current", [{ serverId: "a", enabled: true }]), enabled: false }];
  assert.deepEqual(cardAction(disabled[0], disabled), { id: "deploy", kind: "apply", target: "a" });
  // The entry applies the pool; without backends there is nothing to apply.
  assert.deepEqual(cardAction(removed[2], removed), { id: "server.ha-apply", kind: "apply", target: "entry" });
  assert.equal(cardAction(entry("never", []), [entry("never", [])]), null);
});

test("install plans attach before applying and apply the pool last", () => {
  assert.deepEqual(installPlan("vpn", "new", [], "").map((step) => step.action), ["server.init"]);
  assert.deepEqual(installPlan("vpn", "new", [], "entry"), [
    { action: "server.init", values: {}, arguments: ["new"] },
    { action: "server.backend.attach", values: { proxy: "entry", backend: "new" }, arguments: [] },
    { action: "server.ha-apply", values: {}, arguments: ["entry"] },
  ]);
  assert.deepEqual(installPlan("proxy", "entry", ["a", "b"], "ignored").map((step) => step.action), [
    "server.backend.attach", "server.backend.attach", "server.ha-apply",
  ]);
});

test("pool targets list the enabled backends, then the entry", () => {
  const base = { enabled: true, primaryProfile: "", profiles: [], xrayVersion: "", runtime: "" };
  const servers: Server[] = [
    { ...base, id: "a", name: "a", role: "vpn" },
    { ...base, id: "b", name: "b", role: "vpn" },
    { ...base, id: "e", name: "entry", role: "proxy", backends: [
      { serverId: "a", enabled: true, priority: 1 }, { serverId: "b", enabled: false, priority: 2 },
    ] },
  ];
  assert.deepEqual(poolTargets("entry", servers), ["a", "entry"]);
  assert.deepEqual(poolTargets("missing", servers), []);
});

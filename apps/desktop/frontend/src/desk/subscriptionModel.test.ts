import { test } from "node:test";
import assert from "node:assert/strict";
import { applyFor, deliveryCandidates, publishToggle, shareMode, subscriptionSetup } from "./subscriptionModel.ts";
import { REALITY, TLS } from "./profileModel.ts";
import type { Server } from "../api";

function server(id: string, extra: Partial<Server> = {}): Server {
  return {
    id, name: id, role: "vpn", enabled: true, primaryProfile: TLS, profiles: [TLS],
    xrayVersion: "", runtime: "", hasDomain: true, deploy: "current", subscription: "off", ...extra,
  };
}

test("only a standalone TLS server with a domain can deliver subscriptions", () => {
  const servers = [
    server("ok"),
    server("reality", { primaryProfile: REALITY, profiles: [REALITY] }),
    server("nodomain", { hasDomain: false }),
    server("backend", { primaryProfile: REALITY, profiles: [REALITY] }),
    server("entry", { role: "proxy", backends: [{ serverId: "backend", enabled: true, priority: 1 }] }),
    server("off", { enabled: false }),
  ];
  const blocked = Object.fromEntries(deliveryCandidates(servers).map((c) => [c.server.id, c.blocked]));
  assert.deepEqual(blocked, {
    ok: [],
    reality: ["needsTLS"],
    nodomain: ["needsDomain"],
    backend: ["poolBackend", "needsTLS"],
    entry: ["entryServer"],
    off: ["disabled"],
  });
});

test("subscription mode follows the delivery server's deploy state", () => {
  assert.equal(subscriptionSetup([server("a")]).mode, "off");
  assert.equal(subscriptionSetup([server("a", { delivery: true, deploy: "pending" })]).mode, "starting");
  assert.equal(subscriptionSetup([server("a", { delivery: true, deploy: "never" })]).mode, "starting");
  assert.equal(subscriptionSetup([server("a", { delivery: true, deploy: "current" })]).mode, "on");
  assert.equal(subscriptionSetup([server("a", { delivery: true, deploy: "unknown" })]).mode, "unconfirmed");
});

test("create and share switches to subscriptions once delivery runs and a server is published", () => {
  assert.equal(shareMode([server("a")]), "direct");
  assert.equal(shareMode([server("a", { delivery: true })]), "direct");
  assert.equal(shareMode([server("a", { delivery: true, deploy: "pending", subscription: "published" })]), "direct");
  assert.equal(shareMode([server("a", { delivery: true, subscription: "pending" })]), "direct");
  assert.equal(shareMode([server("a", { delivery: true }), server("b", { subscription: "published" })]), "subscription");
  // Delivery on a server last deployed by an older Core may not be serving yet.
  assert.equal(shareMode([server("a", { delivery: true, deploy: "unknown", subscription: "published" })]), "direct");
});

test("the publish toggle adds an unpublished server and removes a published or pending one", () => {
  assert.deepEqual(publishToggle(server("a")), { values: { publish: "true" }, publish: true });
  assert.deepEqual(publishToggle(server("a", { subscription: "pending" })), { values: { publish: "false" }, publish: false });
  assert.deepEqual(publishToggle(server("a", { subscription: "published" })), { values: { publish: "false" }, publish: false });
});

test("a server waiting to be offered or confirmed gets Apply even when its settings are current", () => {
  assert.equal(applyFor(server("a"), [server("a")]), null);
  assert.deepEqual(applyFor(server("a", { subscription: "pending" }), [server("a")]), { id: "deploy", kind: "apply", target: "a" });
  assert.deepEqual(applyFor(server("a", { delivery: true, deploy: "unknown" }), [server("a")]), { id: "deploy", kind: "apply", target: "a" });
  const entry = server("e", { role: "proxy", subscription: "pending", backends: [{ serverId: "b", enabled: true, priority: 1 }] });
  assert.deepEqual(applyFor(entry, [entry, server("b")]), { id: "server.ha-apply", kind: "apply", target: "e" });
});

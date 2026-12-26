import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ENCRYPTED_XHTTP, HYSTERIA2, PLAIN_XHTTP, REALITY, TLS, XHTTP_REALITY, XHTTP_TLS,
  methodStates, portNotes, profileChecks, profileEffect, profilesAfter, profileWarnings, undoSteps,
} from "./profileModel.ts";
import type { CoreProfile } from "./profileModel.ts";
import type { Server } from "../api";

function server(extra: Partial<Server> = {}): Server {
  return {
    id: "1",
    name: "node-1",
    role: "vpn",
    enabled: true,
    primaryProfile: REALITY,
    profiles: [REALITY],
    xrayVersion: "",
    runtime: "",
    hasDomain: true,
    ...extra,
  };
}
/** What the host answers for these enabled profiles. */
function core(enabled: string[]): CoreProfile[] {
  const row = (name: string, port: number, network = "tcp", certificate = false) =>
    ({ name, label: name, description: "text", apps: "apps", port, network, certificate });
  return [
    row(REALITY, 443), row(TLS, 443, "tcp", true), row(ENCRYPTED_XHTTP, 13180), row(PLAIN_XHTTP, 13179),
    row(XHTTP_REALITY, enabled.includes(TLS) ? 8443 : 443), row(XHTTP_TLS, 443), row(HYSTERIA2, 443, "udp", true),
    row("later-profile", 9443),
  ];
}
const byProfile = (srv: Server, all: Server[] = [srv]) =>
  Object.fromEntries(methodStates(srv, all, core(srv.profiles)).map((state) => [state.profile.name, state]));
const kinds = (state: { actions: { kind: string }[] }) => state.actions.map((a) => a.kind);

test("a new server has REALITY as primary; the others can be turned on later", () => {
  const states = byProfile(server());
  assert.deepEqual(kinds(states[REALITY]), []);
  assert.deepEqual(states[REALITY].blocked, ["primaryCannotBeDisabled"]);
  assert.deepEqual(kinds(states[TLS]), ["replace443"]);
  assert.deepEqual(kinds(states[ENCRYPTED_XHTTP]), ["enable"]);
  assert.deepEqual(kinds(states[PLAIN_XHTTP]), ["enable"]);
  assert.deepEqual(states[PLAIN_XHTTP].notes, ["noTransportEncryption", "needsPort"]);
  assert.deepEqual(states[ENCRYPTED_XHTTP].notes, ["needsPort"]);
});

test("TLS replaces REALITY on port 443 instead of being enabled next to it", () => {
  const tls = byProfile(server())[TLS];
  assert.deepEqual(tls.actions, [{ kind: "replace443", action: "server.profile.switch", replaces: REALITY }]);
  const reality = byProfile(server({ primaryProfile: TLS, profiles: [TLS] }))[REALITY];
  assert.deepEqual(reality.actions, [{ kind: "replace443", action: "server.profile.switch", replaces: TLS }]);
});

test("TLS needs a domain", () => {
  const tls = byProfile(server({ hasDomain: false }))[TLS];
  assert.deepEqual([kinds(tls), tls.blocked], [[], ["needsDomain"]]);
});

test("HA backends keep REALITY", () => {
  const backend = server();
  const entry = server({ id: "p", name: "entry", role: "proxy", backends: [{ serverId: "1", enabled: true, priority: 1 }] });
  const states = byProfile(backend, [backend, entry]);
  assert.deepEqual([kinds(states[TLS]), states[TLS].blocked], [[], ["poolBackendKeepsReality"]]);
  const withFallback = server({ primaryProfile: ENCRYPTED_XHTTP, profiles: [ENCRYPTED_XHTTP, REALITY] });
  const reality = byProfile(withFallback, [withFallback, entry])[REALITY];
  assert.deepEqual([kinds(reality), reality.blocked], [["makePrimary"], ["poolBackendKeepsReality"]]);
  // A link taken out of the pool no longer binds the server.
  const out = server({ id: "p", role: "proxy", backends: [{ serverId: "1", enabled: false, priority: 1 }] });
  assert.deepEqual(kinds(byProfile(backend, [backend, out])[TLS]), ["replace443"]);
});

test("a subscription delivery server keeps TLS", () => {
  const delivery = server({ primaryProfile: ENCRYPTED_XHTTP, profiles: [ENCRYPTED_XHTTP, TLS], delivery: true });
  const states = byProfile(delivery);
  assert.deepEqual([kinds(states[TLS]), states[TLS].blocked], [["makePrimary"], ["deliveryNeedsTLS"]]);
  assert.deepEqual([kinds(states[REALITY]), states[REALITY].blocked], [[], ["deliveryNeedsTLS"]]);
});

test("enabled methods other than the primary can become primary or be disabled", () => {
  const states = byProfile(server({ profiles: [REALITY, PLAIN_XHTTP, ENCRYPTED_XHTTP] }));
  assert.deepEqual(kinds(states[PLAIN_XHTTP]), ["makePrimary", "disable"]);
  assert.deepEqual(kinds(states[ENCRYPTED_XHTTP]), ["makePrimary", "disable"]);
  assert.equal(states[PLAIN_XHTTP].enabled, true);
});

test("a profile that Desk does not know can be turned on like any other", () => {
  const later = byProfile(server())["later-profile"];
  assert.deepEqual([kinds(later), later.notes], [["enable"], ["needsPort"]]);
});

test("Hysteria2 names the certificate and the port that are missing", () => {
  const states = byProfile(server());
  assert.deepEqual([kinds(states[HYSTERIA2]), states[HYSTERIA2].notes], [["enable"], ["needsCertificate", "needsPort"]]);
  assert.deepEqual(byProfile(server({ hasDomain: false }))[HYSTERIA2].blocked, ["needsDomain"]);
  // The certificate of the TLS profile serves both.
  assert.deepEqual(byProfile(server({ primaryProfile: TLS, profiles: [TLS] }))[HYSTERIA2].notes, ["needsPort"]);
  assert.deepEqual(byProfile(server({ role: "proxy" }))[HYSTERIA2].blocked, ["notOnEntry"]);
  assert.deepEqual(byProfile(server({ role: "proxy" }))[TLS].notes, ["needsCertificate"]);
});

test("XHTTP + TLS lives next to TLS", () => {
  assert.deepEqual(byProfile(server())[XHTTP_TLS].blocked, ["needsTLS"]);
  assert.deepEqual(kinds(byProfile(server({ primaryProfile: TLS, profiles: [TLS] }))[XHTTP_TLS]), ["enable"]);
  const tls = byProfile(server({ primaryProfile: HYSTERIA2, profiles: [HYSTERIA2, TLS, XHTTP_TLS] }))[TLS];
  assert.deepEqual([kinds(tls), tls.blocked], [["makePrimary"], ["xhttpNeedsTLS"]]);
});

function effect(was: string[], action: "server.profile.enable" | "server.profile.disable" | "server.profile.switch", profile: string) {
  const will = profilesAfter(was, action, profile);
  return profileEffect(core(was), was, core(will), will);
}

test("the effect names the links that stop and the ports to open", () => {
  assert.deepEqual(effect([REALITY], "server.profile.enable", HYSTERIA2), { stops: [], moves: [], opens: ["443/udp"] });
  assert.deepEqual(effect([REALITY, HYSTERIA2], "server.profile.disable", HYSTERIA2), { stops: [HYSTERIA2], moves: [], opens: [] });
  // TLS takes port 443, so XHTTP + REALITY has to move.
  assert.deepEqual(effect([REALITY, XHTTP_REALITY], "server.profile.switch", TLS), {
    stops: [REALITY], moves: [{ name: XHTTP_REALITY, from: "443/tcp", to: "8443/tcp" }], opens: ["8443/tcp"],
  });
  assert.deepEqual(effect([TLS, XHTTP_TLS, HYSTERIA2], "server.profile.switch", REALITY).stops, [TLS, XHTTP_TLS]);
  assert.deepEqual(effect([REALITY, HYSTERIA2], "server.profile.switch", HYSTERIA2), { stops: [], moves: [], opens: [] });
});

test("a change can be taken back to the same profiles", () => {
  const apply = (from: { profiles: string[]; primaryProfile: string }, steps: ReturnType<typeof undoSteps>) =>
    steps.reduce((now, step) => ({
      profiles: profilesAfter(now.profiles, step.action, step.profile),
      primaryProfile: step.action === "server.profile.switch" ? step.profile : now.primaryProfile,
    }), from);
  const cases = [
    [{ profiles: [REALITY], primaryProfile: REALITY }, "server.profile.enable", HYSTERIA2],
    [{ profiles: [REALITY, HYSTERIA2], primaryProfile: REALITY }, "server.profile.disable", HYSTERIA2],
    [{ profiles: [REALITY, XHTTP_REALITY], primaryProfile: REALITY }, "server.profile.switch", TLS],
    [{ profiles: [TLS, XHTTP_TLS, HYSTERIA2], primaryProfile: TLS }, "server.profile.switch", REALITY],
    [{ profiles: [ENCRYPTED_XHTTP, TLS], primaryProfile: ENCRYPTED_XHTTP }, "server.profile.switch", REALITY],
    // XHTTP + TLS comes back only next to TLS.
    [{ profiles: [TLS, XHTTP_TLS], primaryProfile: XHTTP_TLS }, "server.profile.switch", REALITY],
    [{ profiles: [XHTTP_TLS, TLS, HYSTERIA2], primaryProfile: HYSTERIA2 }, "server.profile.switch", REALITY],
  ] as const;
  for (const [was, action, profile] of cases) {
    const before = { profiles: [...was.profiles], primaryProfile: was.primaryProfile };
    const now = { profiles: profilesAfter(before.profiles, action, profile), primaryProfile: action === "server.profile.switch" ? profile : before.primaryProfile };
    const back = apply(now, undoSteps(before, now));
    assert.deepEqual([[...back.profiles].sort(), back.primaryProfile], [[...before.profiles].sort(), before.primaryProfile], `${action} ${profile}`);
  }
});

test("a change that Core refuses changes nothing", () => {
  assert.deepEqual(profilesAfter([REALITY], "server.profile.enable", XHTTP_TLS), [REALITY]);
  assert.deepEqual(profilesAfter([REALITY], "server.profile.switch", XHTTP_TLS), [REALITY]);
  assert.deepEqual(profilesAfter([HYSTERIA2, TLS, XHTTP_TLS], "server.profile.disable", TLS), [HYSTERIA2, TLS, XHTTP_TLS]);
});

const sentences = JSON.parse(readFileSync(new URL("./testdata/core-text.json", import.meta.url), "utf8")) as Record<string, string>;
const words = (name: string, ...values: string[]) => sentences[name].replace(/%[sdv]/g, () => values.shift()!);

test("the notes of Core about ports and warnings are understood", () => {
  const text = [
    "enabled profile hysteria2 on node-1",
    words("portClosed", "443/udp", "443/udp", "udp"),
    words("portOpen", "8443/tcp"),
    words("portUnknown", "13180/tcp", "tcp"),
    words("profileMoves", XHTTP_REALITY, "443", "tcp", "8443", "tcp"),
    words("xhttpTlsOff", XHTTP_TLS),
    "warning: subscription delivery stops",
    "note: something new",
  ].join("\n");
  assert.deepEqual(portNotes(text), [
    { port: "443/udp", state: "closed" }, { port: "8443/tcp", state: "open" }, { port: "13180/tcp", state: "unknown" },
  ]);
  assert.deepEqual(profileWarnings(text), ["warning: subscription delivery stops", "note: something new"]);
  assert.deepEqual(profileWarnings(undefined), []);
});

test("checks are sorted from the best method to the one that fails", () => {
  const row = (profile: string, extra: object) => ({ profile, label: profile, port: 443, network: "tcp", checked: true, success: true, ttfb_ms: 100, ...extra });
  const text = JSON.stringify({ server: "node-1", profiles: [
    row("fails", { success: false, error_code: "timeout" }), row("skipped", { checked: false, success: false }),
    row("slow", { speed_mbps: 10 }), row("near", { speed_mbps: 90, ttfb_ms: 40 }), row("far", { speed_mbps: 90, ttfb_ms: 200 }), row("unmeasured", {}),
  ] });
  assert.deepEqual(profileChecks(text)!.map((item) => item.profile), ["near", "far", "slow", "unmeasured", "skipped", "fails"]);
  assert.equal(profileChecks("traffic probe passed: HTTP 200"), null);
  assert.equal(profileChecks("null"), null);
  assert.equal(profileChecks(undefined), null);
});

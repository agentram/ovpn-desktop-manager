import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ENCRYPTED_XHTTP, HYSTERIA2, PLAIN_XHTTP, REALITY, TLS, XHTTP_REALITY, XHTTP_TLS,
  asksForDeploy, changedServers, isBlocked, isRelease, methodStates, portNotes, profileChecks, profileEffect, profilesAfter, profileWarnings, runningProfiles, undoSteps, withoutChange,
} from "./profileModel.ts";
import type { CoreProfile, MethodAction } from "./profileModel.ts";
import type { ProfileOption, ProfileReason, Server } from "../api";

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
const reason = (code: string, params?: Record<string, string>, blocks = true): ProfileReason => ({ code, params, blocks, text: `text of ${code}` });
const option = (name: string, reasons: Partial<ProfileOption>): ProfileOption => ({ name, enable: [], disable: [], makeDefault: [], ...reasons });
const byProfile = (srv: Server) =>
  Object.fromEntries(methodStates(srv, core(srv.profiles)).map((state) => [state.profile.name, state]));
const kinds = (state: { actions: { kind: string }[] }) => state.actions.map((a) => a.kind);
const codes = (state: { blocked: ProfileReason[] }) => state.blocked.map((item) => item.code);

test("a method without a reason against it can be turned on", () => {
  const states = byProfile(server());
  assert.deepEqual([kinds(states[ENCRYPTED_XHTTP]), states[ENCRYPTED_XHTTP].notes], [["enable"], ["needsPort"]]);
  assert.deepEqual([kinds(states[PLAIN_XHTTP]), states[PLAIN_XHTTP].notes], [["enable"], ["noTransportEncryption", "needsPort"]]);
  assert.deepEqual([kinds(states["later-profile"]), states["later-profile"].notes], [["enable"], ["needsPort"]]);
});

test("a method on a taken port replaces the one that has it", () => {
  const conflict = reason("PORT_CONFLICT", { port: "443/tcp", profile: REALITY });
  const certificate = reason("CERTIFICATE_NEEDED", undefined, false);
  const tls = byProfile(server({ profileOptions: [option(TLS, { enable: [conflict, certificate], makeDefault: [certificate] })] }))[TLS];
  assert.deepEqual([tls.actions, tls.blocked, tls.notes], [[{ kind: "replace443", action: "server.profile.switch", replaces: REALITY }], [], ["needsCertificate"]]);
  const pool = reason("ENTRY_NEEDS_PROFILE", { profile: REALITY, entry: "entry", state: "attached" });
  const backend = byProfile(server({ profileOptions: [option(TLS, { enable: [conflict, certificate], makeDefault: [certificate, pool] })] }))[TLS];
  assert.deepEqual([kinds(backend), codes(backend), backend.notes], [[], ["ENTRY_NEEDS_PROFILE"], []]);
});

test("the reasons of Core block a method, and then nothing asks for a certificate", () => {
  const old = byProfile(server({ profileOptions: [option(HYSTERIA2, {
    needsRelease: "2.3.0", enable: [reason("XRAY_TOO_OLD", { needs: "26.12.22", has: "26.6.27" }), reason("CERTIFICATE_NEEDED", undefined, false)],
  })] }))[HYSTERIA2];
  assert.deepEqual([kinds(old), codes(old), old.notes, old.release], [[], ["XRAY_TOO_OLD"], [], "2.3.0"]);
  const ready = byProfile(server({ profileOptions: [option(HYSTERIA2, { enable: [reason("CERTIFICATE_NEEDED", undefined, false)] })] }))[HYSTERIA2];
  assert.deepEqual([kinds(ready), ready.notes], [["enable"], ["needsCertificate", "needsPort"]]);
});

test("the default method stays, the others can become the default or be turned off", () => {
  const states = byProfile(server({ profiles: [REALITY, PLAIN_XHTTP], profileOptions: [option(REALITY, { disable: [reason("DEFAULT_PROFILE")] })] }));
  assert.deepEqual([kinds(states[REALITY]), codes(states[REALITY])], [[], ["DEFAULT_PROFILE"]]);
  assert.deepEqual(kinds(states[PLAIN_XHTTP]), ["makePrimary", "disable"]);
  const only = byProfile(server({ profileOptions: [option(REALITY, { disable: [reason("DEFAULT_PROFILE"), reason("LAST_PROFILE")] })] }));
  assert.deepEqual(codes(only[REALITY]), ["DEFAULT_PROFILE"]);
});

test("a server that delivers subscriptions keeps TLS, although Core only warns", () => {
  const keeps = reason("DELIVERY_NEEDS_PROFILE", { profile: TLS }, false);
  const states = byProfile(server({ primaryProfile: ENCRYPTED_XHTTP, profiles: [ENCRYPTED_XHTTP, TLS], profileOptions: [
    option(TLS, { disable: [keeps] }), option(REALITY, { enable: [reason("PORT_CONFLICT", { profile: TLS })], makeDefault: [keeps] }),
  ] }));
  assert.deepEqual([kinds(states[TLS]), codes(states[TLS])], [["makePrimary"], ["DELIVERY_NEEDS_PROFILE"]]);
  assert.deepEqual([kinds(states[REALITY]), codes(states[REALITY])], [[], ["DELIVERY_NEEDS_PROFILE"]]);
});

function effect(was: string[], action: "server.profile.enable" | "server.profile.disable" | "server.profile.switch", profile: string) {
  const will = profilesAfter(was, action, profile);
  const runs = core(was).filter((row) => was.includes(row.name));
  const { stops, moves, opens } = profileEffect(runs, core(will), will);
  return { stops, moves, opens };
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

test("the effect is about what the server runs, not about what is saved", () => {
  const runs = (deployed?: Server["deployed"], deploy: Server["deploy"] = "pending") => runningProfiles(server({ deploy, deployed }));
  const hysteria = { name: HYSTERIA2, port: 443, network: "udp" };
  // REALITY was replaced earlier, but the server still has it.
  const waits = runs({ known: true, primaryProfile: REALITY, profiles: [{ name: REALITY, port: 443, network: "tcp" }, hysteria] });
  assert.deepEqual(profileEffect(waits, core([TLS, XHTTP_TLS]), [TLS, XHTTP_TLS]),
    { known: true, keeps: [], stops: [REALITY, HYSTERIA2], moves: [], starts: [TLS, XHTTP_TLS], opens: [] });
  const unknown = runs({ known: false, profiles: [] });
  assert.deepEqual([unknown, runs(undefined), profileEffect(unknown, core([REALITY]), [REALITY]).known], [null, null, false]);
  assert.deepEqual(runs({ known: false, profiles: [] }, "never"), []);
  assert.deepEqual(profileEffect([hysteria], core([HYSTERIA2, TLS]), [HYSTERIA2, TLS]).keeps, [HYSTERIA2]);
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
    const steps = undoSteps(withoutChange(now, before, now), now);
    // Also when an earlier try stopped after some of the steps.
    for (let done = 0; done <= steps.length; done++) {
      const saved = apply(now, steps.slice(0, done));
      const back = apply(saved, undoSteps(withoutChange(saved, before, now), saved));
      assert.deepEqual([[...back.profiles].sort(), back.primaryProfile], [[...before.profiles].sort(), before.primaryProfile], `${action} ${profile} after ${done} steps`);
    }
  }
});

test("taking a change back leaves what was changed since then", () => {
  const was = { profiles: [REALITY], primaryProfile: REALITY };
  const will = { profiles: [REALITY, XHTTP_REALITY], primaryProfile: REALITY };
  const saved = { profiles: [REALITY, XHTTP_REALITY, HYSTERIA2], primaryProfile: HYSTERIA2 };
  assert.deepEqual(undoSteps(withoutChange(saved, was, will), saved), [{ action: "server.profile.disable", profile: XHTTP_REALITY }]);
  assert.deepEqual(undoSteps(withoutChange(was, was, will), was), []);
});

test("only servers that a deploy reached may have the change", () => {
  const step = (name: string, state: string, code?: string) => ({ target: { id: name, name }, state, code });
  const pool = [step("one", "succeeded"), step("two", "succeeded"), step("entry", "failed", "STATE_OUTDATED"), step("old", "blocked", "DEPENDENCY_FAILED")];
  // The other server of the pool only got its own saved settings.
  assert.deepEqual(changedServers([], pool, false, [], ["one", "entry"]), ["one"]);
  assert.deepEqual(changedServers([], [step("one", "recovery_required")], false, [], ["one"]), ["one"]);
  assert.deepEqual(changedServers([], [step("one", "recovery_required")], false, ["one"], ["one"]), []);
  // A server that returned from the second try still has what the first one brought.
  assert.deepEqual(changedServers(["one"], [step("one", "recovery_required")], true, ["one"], ["one"]), ["one"]);
  assert.deepEqual(changedServers(["one", "entry"], [step("one", "succeeded"), step("entry", "failed")], true, [], ["one", "entry"]), ["entry"]);
});

test("releases are compared by their numbers", () => {
  assert.equal(isRelease("2.3.0", "2.3.0"), true);
  assert.equal(isRelease("2.10.0", "2.9.1"), true);
  assert.equal(isRelease("2.3.0", "2.4.0"), false);
  assert.equal(isRelease("3.0.0", "2.4.1"), true);
});

// The tests of the host compare the same list with the rules of Core.
test("the profiles after a change are the ones that Core saves", () => {
  const changes = JSON.parse(readFileSync(new URL("./testdata/profile-changes.json", import.meta.url), "utf8")) as { profiles: string[]; action: MethodAction["action"]; profile: string; after: string[] }[];
  for (const { profiles, action, profile, after } of changes)
    assert.deepEqual(profilesAfter(profiles, action, profile).toSorted(), after.toSorted(), `${action} ${profile} on ${profiles}`);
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

test("a note that asks only for the deploy is told apart from other notes", () => {
  // The text of Core 2.3.0 for a server whose version is older or unknown.
  const note = "note: node 1 runs an XrayKeeper before 2.3.0: deploy it now, because changes of users and limits can fail there until then";
  assert.deepEqual(profileWarnings(note), [note]);
  assert.equal(asksForDeploy(note), true);
  assert.equal(asksForDeploy("note: something new"), false);
  assert.equal(asksForDeploy("warning: subscription delivery stops"), false);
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

// The host compares the same file with what Core answers.
test("the page reads the answers of Core", () => {
  const { servers, probe } = JSON.parse(readFileSync(new URL("./testdata/core-answers.json", import.meta.url), "utf8")) as { servers: Server[]; probe: object };
  const [web, old, entry, plain] = servers;
  const states = (item: Server) => new Map(methodStates(item, core(item.profiles)).map((state) => [state.profile.name, state]));
  const kinds = (item: Server, name: string) => states(item).get(name)!.actions.map((action) => action.kind);

  assert.deepEqual(runningProfiles(web), [{ name: TLS, port: 443, network: "tcp" }]);
  assert.equal(runningProfiles(old), null);
  assert.deepEqual(runningProfiles(entry), []);
  assert.equal(runningProfiles(plain)!.length, 1);
  assert.deepEqual(profileEffect(runningProfiles(web), core(web.profiles), web.profiles).starts.sort(), [PLAIN_XHTTP, XHTTP_TLS].sort());

  assert.deepEqual(kinds(web, TLS), []);
  assert.ok(isBlocked(states(web).get(REALITY)!, "DELIVERY_NEEDS_PROFILE"));
  assert.deepEqual(kinds(web, PLAIN_XHTTP), ["makePrimary", "disable"]);
  assert.equal(states(web).get(XHTTP_TLS)!.release, "2.3.0");
  assert.ok(isBlocked(states(old).get(HYSTERIA2)!, "XRAY_TOO_OLD"));
  assert.ok(isBlocked(states(old).get(TLS)!, "ENTRY_NEEDS_PROFILE"));
  assert.ok(isBlocked(states(entry).get(ENCRYPTED_XHTTP)!, "ROLE_UNSUPPORTED"));
  assert.deepEqual(kinds(plain, TLS), ["replace443"]);
  assert.deepEqual(states(plain).get(HYSTERIA2)!.notes, ["needsCertificate", "needsPort"]);

  const checks = profileChecks(JSON.stringify(probe))!;
  assert.deepEqual(checks.map((row) => [row.profile, row.checked, row.success]), [
    [HYSTERIA2, true, true], [ENCRYPTED_XHTTP, false, false], [TLS, true, false], [PLAIN_XHTTP, true, false], [XHTTP_TLS, true, false],
  ]);
  assert.deepEqual([checks[0].label, checks[0].port, checks[0].network, checks[0].ttfb_ms, checks[0].speed_mbps], ["Hysteria2", 443, "udp", 80, 85.2]);
  assert.equal(checks[2].error_code, "timeout");
});

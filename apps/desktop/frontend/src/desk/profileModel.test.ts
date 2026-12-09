import { test } from "node:test";
import assert from "node:assert/strict";
import { ENCRYPTED_XHTTP, PLAIN_XHTTP, REALITY, TLS, methodStates } from "./profileModel.ts";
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
const byProfile = (srv: Server, all: Server[] = [srv]) =>
  Object.fromEntries(methodStates(srv, all).map((state) => [state.profile, state]));
const kinds = (state: { actions: { kind: string }[] }) => state.actions.map((a) => a.kind);

test("a new server has REALITY as primary; the others can be turned on later", () => {
  const states = byProfile(server());
  assert.deepEqual(kinds(states[REALITY]), []);
  assert.deepEqual(states[REALITY].blocked, ["primaryCannotBeDisabled"]);
  assert.deepEqual(kinds(states[TLS]), ["replace443"]);
  assert.deepEqual(kinds(states[ENCRYPTED_XHTTP]), ["enable"]);
  assert.deepEqual(kinds(states[PLAIN_XHTTP]), ["enable"]);
  assert.deepEqual(states[PLAIN_XHTTP].notes, ["noTransportEncryption"]);
  assert.deepEqual(states[ENCRYPTED_XHTTP].notes, ["port13180"]);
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

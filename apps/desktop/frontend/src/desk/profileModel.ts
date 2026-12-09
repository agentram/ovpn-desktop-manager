import type { Server } from "../api";

export const REALITY = "vless-reality-tcp-vision";
export const TLS = "vless-tcp-tls-selfsni-web";
export const ENCRYPTED_XHTTP = "vless-xhttp-vlessenc";
export const PLAIN_XHTTP = "vless-xhttp-plain";

/** Every connection method Core supports, in display order. */
export const connectionMethods = [REALITY, TLS, ENCRYPTED_XHTTP, PLAIN_XHTTP];

const PORT_443 = new Set([REALITY, TLS]);

/** Why an action is not offered. Shown next to the method. */
export type MethodBlock =
  | "needsDomain"
  | "poolBackendKeepsReality"
  | "deliveryNeedsTLS"
  | "primaryCannotBeDisabled";

/** Preparation outside Desk that a method needs before clients can connect. */
export type MethodNote = "tlsPreparation" | "port13180" | "noTransportEncryption";

export type MethodAction =
  | { kind: "enable"; action: "server.profile.enable" }
  | { kind: "replace443"; action: "server.profile.switch"; replaces: string }
  | { kind: "makePrimary"; action: "server.profile.switch" }
  | { kind: "disable"; action: "server.profile.disable" };

export interface MethodState {
  profile: string;
  enabled: boolean;
  primary: boolean;
  actions: MethodAction[];
  blocked: MethodBlock[];
  notes: MethodNote[];
}

/** Whether a server is an enabled backend of an HA entry server. */
export function isPoolBackend(server: Server, servers: Server[]): boolean {
  return servers.some(
    (entry) =>
      entry.role === "proxy" &&
      (entry.backends ?? []).some((link) => link.serverId === server.id && link.enabled),
  );
}

/**
 * What the operator may do with each connection method of a server, following
 * Core's rules: REALITY and TLS share port 443 and replace each other; the
 * primary method cannot be disabled; TLS needs a domain; HA backends keep
 * REALITY; a subscription delivery server keeps TLS.
 */
export function methodStates(server: Server, servers: Server[]): MethodState[] {
  const enabled = new Set(server.profiles);
  const primary = server.primaryProfile;
  const backend = server.role !== "proxy" && isPoolBackend(server, servers);
  return connectionMethods.map((profile) => {
    const state: MethodState = {
      profile,
      enabled: enabled.has(profile),
      primary: profile === primary,
      actions: [],
      blocked: [],
      notes: [],
    };
    if (profile === TLS) state.notes.push("tlsPreparation");
    if (profile === ENCRYPTED_XHTTP) state.notes.push("port13180");
    if (profile === PLAIN_XHTTP) state.notes.push("noTransportEncryption");
    if (!state.enabled) {
      if (profile === TLS && server.hasDomain === false) state.blocked.push("needsDomain");
      if (profile === TLS && backend) state.blocked.push("poolBackendKeepsReality");
      const conflict = PORT_443.has(profile)
        ? [...enabled].find((other) => other !== profile && PORT_443.has(other))
        : undefined;
      if (conflict === TLS && server.delivery) state.blocked.push("deliveryNeedsTLS");
      if (!state.blocked.length) {
        state.actions.push(
          conflict
            ? { kind: "replace443", action: "server.profile.switch", replaces: conflict }
            : { kind: "enable", action: "server.profile.enable" },
        );
      }
      return state;
    }
    if (!state.primary) {
      state.actions.push({ kind: "makePrimary", action: "server.profile.switch" });
      if (profile === TLS && server.delivery) state.blocked.push("deliveryNeedsTLS");
      else if (profile === REALITY && backend) state.blocked.push("poolBackendKeepsReality");
      else state.actions.push({ kind: "disable", action: "server.profile.disable" });
    } else {
      state.blocked.push("primaryCannotBeDisabled");
    }
    return state;
  });
}

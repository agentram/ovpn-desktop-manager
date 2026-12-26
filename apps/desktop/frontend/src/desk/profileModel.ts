import type { Server } from "../api";

export const REALITY = "vless-reality-tcp-vision";
export const TLS = "vless-tcp-tls-selfsni-web";
export const ENCRYPTED_XHTTP = "vless-xhttp-vlessenc";
export const PLAIN_XHTTP = "vless-xhttp-plain";
export const XHTTP_REALITY = "vless-xhttp-reality";
export const XHTTP_TLS = "vless-xhttp-tls";
export const HYSTERIA2 = "hysteria2";

/** A connection profile of Core, with its port next to the enabled ones. */
export interface CoreProfile {
  name: string;
  label: string;
  description: string;
  apps: string;
  port: number;
  network: string;
  /** It needs a domain with a certificate. */
  certificate: boolean;
  /** Programs before this release refuse a workspace with the profile. */
  release?: string;
}

const PORT_443 = new Set([REALITY, TLS]);
/** Core refuses these on an HA entry server. */
const NOT_ON_ENTRY = new Set([HYSTERIA2, ENCRYPTED_XHTTP]);

/** Why an action is not offered. Shown next to the method. */
export type MethodBlock =
  | "needsDomain"
  | "needsTLS"
  | "notOnEntry"
  | "poolBackendKeepsReality"
  | "deliveryNeedsTLS"
  | "xhttpNeedsTLS"
  | "primaryCannotBeDisabled";

/** What else a method needs, or what a person should know before turning it on. */
export type MethodNote = "needsCertificate" | "needsPort" | "noTransportEncryption";

export type MethodAction =
  | { kind: "enable"; action: "server.profile.enable" }
  | { kind: "replace443"; action: "server.profile.switch"; replaces: string }
  | { kind: "makePrimary"; action: "server.profile.switch" }
  | { kind: "disable"; action: "server.profile.disable" };

export interface MethodState {
  profile: CoreProfile;
  enabled: boolean;
  primary: boolean;
  actions: MethodAction[];
  blocked: MethodBlock[];
  notes: MethodNote[];
}

/** The public port as people write it for a firewall: "443/udp". */
export const portOf = (profile: CoreProfile) => `${profile.port}/${profile.network}`;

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
 * primary method cannot be disabled; some methods need a domain with a
 * certificate; HA backends keep REALITY; a subscription delivery server keeps TLS.
 */
export function methodStates(server: Server, servers: Server[], profiles: CoreProfile[]): MethodState[] {
  const enabled = new Set(server.profiles);
  const backend = server.role !== "proxy" && isPoolBackend(server, servers);
  const on = profiles.filter((profile) => enabled.has(profile.name));
  // Port 443/tcp is open on every server.
  const open = new Set(["443/tcp", ...on.map(portOf)]);
  return profiles.map((profile) => {
    const { name } = profile;
    const state: MethodState = {
      profile,
      enabled: enabled.has(name),
      primary: name === server.primaryProfile,
      actions: [],
      blocked: [],
      notes: [],
    };
    if (name === PLAIN_XHTTP) state.notes.push("noTransportEncryption");
    if (!state.enabled) {
      const conflict = PORT_443.has(name)
        ? [...enabled].find((other) => other !== name && PORT_443.has(other))
        : undefined;
      if (server.role === "proxy" && NOT_ON_ENTRY.has(name)) state.blocked.push("notOnEntry");
      else if (name === XHTTP_TLS && !enabled.has(TLS)) state.blocked.push("needsTLS");
      else if (profile.certificate && server.hasDomain === false) state.blocked.push("needsDomain");
      if (name === TLS && backend) state.blocked.push("poolBackendKeepsReality");
      if (conflict === TLS && server.delivery) state.blocked.push("deliveryNeedsTLS");
      if (!state.blocked.length) {
        if (profile.certificate && !on.some((other) => other.certificate)) state.notes.push("needsCertificate");
        if (!open.has(portOf(profile))) state.notes.push("needsPort");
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
      if (name === TLS && server.delivery) state.blocked.push("deliveryNeedsTLS");
      else if (name === TLS && enabled.has(XHTTP_TLS)) state.blocked.push("xhttpNeedsTLS");
      else if (name === REALITY && backend) state.blocked.push("poolBackendKeepsReality");
      else state.actions.push({ kind: "disable", action: "server.profile.disable" });
    } else {
      state.blocked.push("primaryCannotBeDisabled");
    }
    return state;
  });
}

/** The enabled profiles after a change, as Core saves them. A change that Core refuses leaves them as they are. */
export function profilesAfter(enabled: string[], action: MethodAction["action"], profile: string): string[] {
  const alone = action === "server.profile.disable" ? profile === TLS && enabled.includes(XHTTP_TLS) : profile === XHTTP_TLS && !enabled.includes(TLS);
  if (alone) return enabled;
  if (action === "server.profile.disable") return enabled.filter((name) => name !== profile);
  const kept = action === "server.profile.enable"
    ? enabled
    : enabled.filter((name) =>
        name === profile || (!(PORT_443.has(name) && PORT_443.has(profile)) && !(name === XHTTP_TLS && profile === REALITY)));
  return kept.includes(profile) ? kept : [...kept, profile];
}

export interface ProfileEffect {
  /** Links with these methods stop working. */
  stops: string[];
  /** Links with these methods stop working too, because the port changes. */
  moves: { name: string; from: string; to: string }[];
  /** Ports that must be open in the firewalls. */
  opens: string[];
}

/** What a change does to people. The two lists are the profiles of Core before and after it. */
export function profileEffect(before: CoreProfile[], was: string[], after: CoreProfile[], will: string[]): ProfileEffect {
  const old = new Map(before.filter((profile) => was.includes(profile.name)).map((profile) => [profile.name, portOf(profile)]));
  const next = after.filter((profile) => will.includes(profile.name));
  const used = new Set(["443/tcp", ...old.values()]);
  return {
    stops: [...old.keys()].filter((name) => !will.includes(name)),
    moves: next.flatMap((profile) => {
      const from = old.get(profile.name);
      return from && from !== portOf(profile) ? [{ name: profile.name, from, to: portOf(profile) }] : [];
    }),
    opens: [...new Set(next.map(portOf))].filter((port) => !used.has(port)),
  };
}

export interface ProfileSet {
  profiles: string[];
  primaryProfile: string;
}

/** The local operations that bring the saved profiles back to what they were. */
export function undoSteps(before: ProfileSet, now: ProfileSet): { action: MethodAction["action"]; profile: string }[] {
  const steps: { action: MethodAction["action"]; profile: string }[] = [];
  let enabled = now.profiles;
  const step = (action: MethodAction["action"], profile: string) => {
    steps.push({ action, profile });
    enabled = profilesAfter(enabled, action, profile);
  };
  if (now.primaryProfile !== before.primaryProfile) {
    // XHTTP + TLS works only next to TLS.
    if (before.primaryProfile === XHTTP_TLS && !enabled.includes(TLS)) step("server.profile.switch", TLS);
    step("server.profile.switch", before.primaryProfile);
  }
  for (const name of enabled.filter((name) => !before.profiles.includes(name))) step("server.profile.disable", name);
  const missing = before.profiles.filter((name) => !enabled.includes(name));
  for (const name of missing.sort((a, b) => Number(b === TLS) - Number(a === TLS))) step("server.profile.enable", name);
  return steps;
}

export interface PortNote {
  port: string;
  /** What the server knows about its own firewall. */
  state: "open" | "closed" | "unknown";
}

/** What Core says about the firewall after it saved a change. */
export function portNotes(text: string | undefined): PortNote[] {
  return (text ?? "").split("\n").flatMap((line): PortNote[] => {
    const found = /^port (\d+\/(?:tcp|udp)) is (open|closed) on the server/.exec(line);
    if (found) return [{ port: found[1], state: found[2] as PortNote["state"] }];
    const unknown = /^open (\d+\/(?:tcp|udp)) in the firewall of the server/.exec(line);
    return unknown ? [{ port: unknown[1], state: "unknown" }] : [];
  });
}

// The dialog says these before the change.
const knownNotes = [
  /^note: \S+ moves from \S+ to \S+ with the next deploy: links /,
  /^note: vless-xhttp-plain adds no transport encryption: /,
  /^note: (use the encrypted profile instead: |a proxy does not support )/,
  /^note: vless-xhttp-tls is off too, /,
];
/** Warnings and notes of Core after it saved a change that the dialog did not say before. */
export function profileWarnings(text: string | undefined): string[] {
  return (text ?? "").split("\n").map((line) => line.trimEnd())
    .filter((line) => /^(warning|note): /.test(line) && !knownNotes.some((known) => known.test(line)));
}

/** One row of `user probe --all-profiles --json`. */
export interface ProfileCheck {
  profile: string;
  label: string;
  port: number;
  network: string;
  checked: boolean;
  success: boolean;
  ttfb_ms: number;
  error_code?: string;
  speed_mbps?: number;
}

/** The checks from best to worst; null when the text is something else. A failed operation has them in its text too. */
export function profileChecks(text: string | undefined): ProfileCheck[] | null {
  let report: { profiles?: unknown } | null;
  try {
    report = JSON.parse(text ?? "");
  } catch {
    return null;
  }
  if (!Array.isArray(report?.profiles)) return null;
  const rank = (row: ProfileCheck) => (!row.checked ? 1 : row.success ? 0 : 2);
  return report.profiles
    .filter((row): row is ProfileCheck => typeof row?.profile === "string" && typeof row.checked === "boolean")
    .sort((a, b) => rank(a) - rank(b) || (b.speed_mbps ?? 0) - (a.speed_mbps ?? 0) || a.ttfb_ms - b.ttfb_ms);
}

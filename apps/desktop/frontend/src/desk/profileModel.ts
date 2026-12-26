import type { DeployedProfile, ProfileReason, Server } from "../api";
import type { Job } from "./api";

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
}

const PORT_443 = new Set([REALITY, TLS]);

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
  /** Why an action is not offered. Shown next to the method. */
  blocked: ProfileReason[];
  notes: MethodNote[];
  /** Programs before this release refuse a workspace with the method. */
  release?: string;
}

/** The public port as people write it for a firewall: "443/udp". */
export const portOf = (profile: { port: number; network: string }) => `${profile.port}/${profile.network}`;

/** Whether a server is an enabled backend of an HA entry server. */
export function isPoolBackend(server: Server, servers: Server[]): boolean {
  return servers.some(
    (entry) =>
      entry.role === "proxy" &&
      (entry.backends ?? []).some((link) => link.serverId === server.id && link.enabled),
  );
}

/** Core lets TLS go from a server that delivers subscriptions, but then it refuses the next deploy. */
const blocks = (reason: ProfileReason) => reason.blocks || reason.code === "DELIVERY_NEEDS_PROFILE";
export const isBlocked = (state: MethodState, code: string) => state.blocked.some((reason) => reason.code === code);

/** What the operator may do with each connection method of a server, by the rules of Core. */
export function methodStates(server: Server, profiles: CoreProfile[]): MethodState[] {
  const on = new Set(server.profiles);
  // Port 443/tcp is open on every server.
  const open = new Set(["443/tcp", ...profiles.filter((profile) => on.has(profile.name)).map(portOf)]);
  return profiles.map((profile) => {
    const { name } = profile;
    const option = server.profileOptions?.find((item) => item.name === name);
    const { enable = [], disable = [], makeDefault = [] } = option ?? {};
    const state: MethodState = {
      profile,
      enabled: on.has(name),
      primary: name === server.primaryProfile,
      actions: [],
      blocked: [],
      notes: name === PLAIN_XHTTP ? ["noTransportEncryption"] : [],
      release: option?.needsRelease,
    };
    const offer = (action: MethodAction, reasons: ProfileReason[]) => {
      const against = reasons.filter(blocks);
      if (!against.length) state.actions.push(action);
      state.blocked.push(...against.filter((reason) => !isBlocked(state, reason.code)));
      return !against.length;
    };
    if (state.enabled) {
      if (!state.primary) offer({ kind: "makePrimary", action: "server.profile.switch" }, makeDefault);
      // The default method is also the last one when there is no other.
      offer({ kind: "disable", action: "server.profile.disable" },
        state.primary ? disable.filter((reason) => reason.code !== "LAST_PROFILE") : disable);
      return state;
    }
    // The method takes the place of the one on its port.
    const taken = enable.find((reason) => reason.code === "PORT_CONFLICT")?.params?.profile;
    const reasons = taken ? makeDefault : enable;
    const offered = taken
      ? offer({ kind: "replace443", action: "server.profile.switch", replaces: taken }, reasons)
      : offer({ kind: "enable", action: "server.profile.enable" }, reasons);
    if (offered) {
      if (reasons.some((reason) => reason.code === "CERTIFICATE_NEEDED")) state.notes.push("needsCertificate");
      if (!open.has(portOf(profile))) state.notes.push("needsPort");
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
  /** False when nobody knows what the server runs, so nothing is known about present links either. */
  known: boolean;
  /** Links with these methods work as before. */
  keeps: string[];
  /** Links with these methods stop working. */
  stops: string[];
  /** Links with these methods stop working too, because the port changes. */
  moves: { name: string; from: string; to: string }[];
  /** The server gets these methods. */
  starts: string[];
  /** Ports that must be open in the firewalls. */
  opens: string[];
}

/** What a deploy does to people: from the profiles that the server runs to the ones that are saved for it. */
export function profileEffect(runs: DeployedProfile[] | null, saved: CoreProfile[], will: string[]): ProfileEffect {
  const old = new Map((runs ?? []).map((profile) => [profile.name, portOf(profile)]));
  const next = saved.filter((profile) => will.includes(profile.name));
  const used = new Set(["443/tcp", ...old.values()]);
  return {
    known: runs !== null,
    keeps: next.filter((profile) => old.get(profile.name) === portOf(profile)).map((profile) => profile.name),
    stops: [...old.keys()].filter((name) => !will.includes(name)),
    moves: next.flatMap((profile) => {
      const from = old.get(profile.name);
      return from && from !== portOf(profile) ? [{ name: profile.name, from, to: portOf(profile) }] : [];
    }),
    starts: next.map((profile) => profile.name).filter((name) => !old.has(name)),
    opens: [...new Set(next.map(portOf))].filter((port) => !used.has(port)),
  };
}

/** The profiles that a server runs; null when they are not known. */
export function runningProfiles(server: Server): DeployedProfile[] | null {
  if (server.deploy === "never") return [];
  return server.deployed?.known ? server.deployed.profiles : null;
}

export interface ProfileSet {
  profiles: string[];
  primaryProfile: string;
}

/**
 * What must be saved to take a change back, and nothing else: something else can have changed since,
 * and an earlier try can have taken a part back already.
 */
export function withoutChange(present: ProfileSet, was: ProfileSet, will: ProfileSet): ProfileSet {
  const kept = present.profiles.filter((name) => was.profiles.includes(name) || !will.profiles.includes(name));
  const removed = was.profiles.filter((name) => !will.profiles.includes(name) && !kept.includes(name));
  return { profiles: [...kept, ...removed], primaryProfile: (was.primaryProfile === will.primaryProfile ? present : was).primaryProfile };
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

/**
 * The servers that may run a change after one more operation, which brought it there or took it back.
 * Core replaces nothing on a server whose step failed or did not start.
 */
export function changedServers(before: string[], steps: Job["steps"], takesBack: boolean, returned: string[], carriers: string[]): string[] {
  const changed = new Set(before);
  for (const { target: { name }, state } of steps) {
    if (["queued", "blocked", "failed", "backing_up"].includes(state)) continue;
    if (state !== "succeeded") {
      if (!returned.includes(name)) changed.add(name);
    } else if (takesBack) changed.delete(name);
    else if (carriers.includes(name)) changed.add(name);
  }
  return [...changed];
}

/** Whether a release is the same as another one or later: "2.10.0" is later than "2.9.1". */
export function isRelease(release: string, atLeast: string): boolean {
  const [a, b] = [release, atLeast].map((text) => text.split(".").map(Number));
  const i = b.findIndex((part, index) => part !== (a[index] ?? 0));
  return i < 0 || (a[i] ?? 0) > b[i];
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

/** True for a note that asks only for the deploy: a change that is applied at once needs no stop for it. */
export function asksForDeploy(line: string): boolean {
  return /^note: .+ runs an XrayKeeper before \S+: deploy it now, /.test(line);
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

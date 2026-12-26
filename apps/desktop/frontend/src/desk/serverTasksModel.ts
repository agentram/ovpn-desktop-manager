/** Settings of a deploy, as `server settings` prints them and `server set-settings` takes them. */
export type SettingGroup = "main" | "telegram" | "monitoring" | "ports" | "logs" | "limits" | "images";
export interface Setting {
  name: string;
  group: SettingGroup;
  /** What Core uses when nothing is saved; empty when nothing is. */
  fallback?: string;
  options?: string[];
  /** Never typed into Desk: it would be in the journal. */
  secret?: boolean;
}
const limit = (way: string): Setting[] =>
  ["AFTER_BYTES", "BYTES_PER_SEC", "BURST_BYTES_PER_SEC"].map((what) => ({ name: `REALITY_LIMIT_FALLBACK_${way}_${what}`, group: "limits" }));
const image = (name: string): Setting => ({ name: `${name}_IMAGE`, group: "images" });

// The list of Core 2.2 (internal/cli/deploy_settings.go). Core checks every value again.
export const settingList: Setting[] = [
  { name: "CONNECTION_DIAGNOSTICS", group: "main", fallback: "basic", options: ["basic", "debug", "off"] },
  { name: "SECURITY_PROFILE", group: "main", fallback: "minimal", options: ["minimal", "off"] },
  { name: "THREAT_DNS_SERVERS", group: "main", fallback: "9.9.9.9,149.112.112.112" },
  { name: "TELEGRAM_BOT_TOKEN", group: "telegram", secret: true },
  { name: "TELEGRAM_OWNER_USER_ID", group: "telegram" },
  { name: "TELEGRAM_NOTIFY_CHAT_IDS", group: "telegram" },
  { name: "TELEGRAM_ADMIN_TOKEN", group: "telegram", secret: true },
  { name: "TELEGRAM_API_FALLBACK_IPS", group: "telegram", fallback: "149.154.167.220" },
  { name: "TELEGRAM_CLIENTS_PDF_PATH", group: "telegram", fallback: "/opt/xraykeeper-telegram-bot/assets/clients.pdf" },
  { name: "TELEGRAM_CLIENTS_RU_PDF_PATH", group: "telegram", fallback: "/opt/xraykeeper-telegram-bot/assets/clients-ru.pdf" },
  { name: "GRAFANA_ADMIN_USER", group: "monitoring", fallback: "xraykeeper" },
  { name: "GRAFANA_ADMIN_PASSWORD", group: "monitoring", secret: true },
  { name: "GRAFANA_PORT", group: "monitoring", fallback: "3000" },
  { name: "AGENT_HOST_PORT", group: "ports", fallback: "19000" },
  { name: "TELEGRAM_BOT_HOST_PORT", group: "ports", fallback: "19001" },
  { name: "XRAY_ACCESS_LOG", group: "logs", fallback: "/var/log/xraykeeper/xray-access.log" },
  { name: "XRAY_ACCESS_LOG_MAX_BYTES", group: "logs", fallback: "31457280" },
  { name: "AGENT_CERT_FILE", group: "logs", fallback: "/tmp/xraykeeper-agent-cert.pem" },
  { name: "CERT_FULLCHAIN_PATH", group: "logs", fallback: "/dev/null" },
  ...limit("UPLOAD"),
  ...limit("DOWNLOAD"),
  ...["HAPROXY", "TELEGRAM_BOT", "PROMETHEUS", "ALERTMANAGER", "GRAFANA", "NODE_EXPORTER", "CADVISOR"].map(image),
];

const PREFIX = "XRAYKEEPER_";
const bare = (name: string) => name.replace(PREFIX, "");

export interface SettingsReading {
  /** Only what differs from the default; a secret is "set". */
  values: Record<string, string>;
  /** Names that Desk does not know, from a newer Core. They are shown, not changed. */
  unknown: string[];
  /** Saved after the last deploy. */
  pending: string[];
  /** Read from the server, because the workspace did not have them yet. */
  fromServer: boolean;
  warnings: string[];
}

export function parseSettings(text: string): SettingsReading | null {
  const reading: SettingsReading = { values: {}, unknown: [], pending: [], fromServer: false, warnings: [] };
  let listed = false;
  for (const line of text.split("\n")) {
    const row = /^ {2}(XRAYKEEPER_[A-Z0-9_]+)=(.*)$/.exec(line);
    if (row) {
      const name = bare(row[1]);
      // A variable of the computer that Desk runs on; it is not saved.
      if (/ \(from this terminal, for this command only\)$/.test(row[2])) continue;
      reading.values[name] = row[2];
      if (!settingList.some((setting) => setting.name === name)) reading.unknown.push(name);
    } else if (/^settings of .+:$/.test(line)) listed = true;
    else if (line.startsWith("read from the server;")) reading.fromServer = true;
    else if (line.startsWith("changed after the last deploy: "))
      reading.pending = line.slice("changed after the last deploy: ".length).split(";")[0].split(", ").map(bare);
    else if (line.includes("warning: ")) reading.warnings.push(line.slice(line.indexOf("warning: ") + "warning: ".length));
  }
  return listed ? reading : null;
}

export interface SettingChange {
  setting: Setting;
  from: string;
  to: string;
}

/** What the person changed. An empty field means the default value. */
export function settingChanges(reading: SettingsReading, draft: Record<string, string>): SettingChange[] {
  return settingList.flatMap((setting) => {
    if (setting.secret || draft[setting.name] === undefined) return [];
    const from = reading.values[setting.name] ?? "";
    const typed = draft[setting.name].trim();
    const to = typed === setting.fallback ? "" : typed;
    return from === to ? [] : [{ setting, from: from || setting.fallback || "", to: to || setting.fallback || "" }];
  });
}

export const settingArguments = (changes: SettingChange[]) =>
  changes.map(({ setting, to }) => `${setting.name}=${to === setting.fallback ? "" : to}`);

export type SettingProblem = "characters" | "port" | "number" | "ids";
/** The checks that need no server; Core has the last word. */
export function settingProblem(setting: Setting, value: string): SettingProblem | null {
  const text = value.trim();
  if (!text) return null;
  if (/[\s'"`$\\;&|<>()#\x00-\x1f\x7f]/.test(text)) return "characters";
  if (/_PORT$/.test(setting.name)) return /^\d+$/.test(text) && Number(text) > 0 && Number(text) <= 65535 ? null : "port";
  if (/BYTES(_PER_SEC)?$/.test(setting.name)) return /^\d+$/.test(text) ? null : "number";
  if (/_USER_ID$/.test(setting.name)) return /^\d+$/.test(text) ? null : "ids";
  if (/_CHAT_IDS$/.test(setting.name)) return /^-?\d+(,-?\d+)*$/.test(text) ? null : "ids";
  return null;
}

/** The command that saves a secret: the value comes from a file, never from the command line. */
export const secretCommand = (server: string, setting: Setting) =>
  `${PREFIX}${setting.name}_FILE=./secret.txt xraykeeper server set-settings ${shellWord(server)} ${setting.name}`;

export const shellWord = (word: string) => (/^[\w./:@-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`);

export interface Difference {
  /** This computer has the last change already. */
  current: boolean;
  /** The next change from here removes, adds or replaces these users on the server. */
  removes: string[];
  adds: string[];
  replaces: string[];
  /** The users could not be compared. */
  unknown?: string;
  /** What Desk does not know, in the words of Core. */
  other: string[];
}

const otherLines = (text: string | undefined, known: RegExp[]) =>
  (text ?? "").split("\n").map((line) => line.trimEnd()).filter((line) => line && !known.some((part) => part.test(line)));

/** Lines that Desk does not know after `server set-settings` and `subscription set-info` have saved. */
export const settingsOther = (text: string | undefined) =>
  otherLines(text, [/^XRAYKEEPER_[A-Z0-9_]+: (.* -> .*|saved|removed from the workspace)$/, /^saved; (apply with )?`xraykeeper (deploy|server init) /]);
export const infoOther = (text: string | undefined) =>
  otherLines(text, [/^(support contact|web page|announcement): /, /^Apps show it after they refresh the subscription\.$/]);

/** What `server take-over` says before anything is confirmed. */
export function parseDifference(text: string): Difference {
  const result: Difference = { current: false, removes: [], adds: [], replaces: [], other: [] };
  let compared = false;
  const names = (line: string) => line.slice(line.indexOf(": ") + 2).split(", ").filter(Boolean);
  for (const line of text.split("\n")) {
    if (line.startsWith("users on the server but not on this computer")) result.removes = names(line);
    else if (line.startsWith("users on this computer but not on the server")) result.adds = names(line);
    else if (line.startsWith("users with another access")) result.replaces = names(line);
    else if (line.endsWith(" accepts changes from this computer already")) result.current = true;
    else if (line.startsWith("the users are the same;")) compared = true;
    else if (line.startsWith("warning: the users of ")) result.unknown = line.slice("warning: ".length);
    else result.other.push(...otherLines(line, [/^nothing changed\. The other computer /, / accepts changes from this computer again\. /]));
  }
  // Never say "the same" about an answer that Desk does not understand.
  if (!compared && !result.current && !result.removes.length && !result.adds.length && !result.replaces.length && result.unknown === undefined) {
    result.unknown = text.trim();
    result.other = [];
  }
  return result;
}

/** Users that the second look at a server puts in another place than the first one. */
export function differenceChanged(shown: Difference, now: Difference): boolean {
  const key = (value: Difference) =>
    JSON.stringify([value.removes, value.adds, value.replaces].map((names) => [...names].sort()).concat([[String(value.unknown !== undefined)]]));
  return key(shown) !== key(now);
}

export interface CertificateResult {
  /** The date as Core prints it, YYYY-MM-DD. */
  until?: string;
  /** Something else got the certificate and renews it. */
  foreign: boolean;
  /** What is left to do before the certificate works and renews itself. */
  next: ("switch" | "init" | "deploy" | "restart")[];
  /** The TLS profile takes the place of REALITY: links with REALITY stop. */
  replacesReality: boolean;
  /** Hysteria2 can use the certificate too, next to the other profiles. */
  hysteria: boolean;
  /** certbot would bring the old certificate back; this ends its renewal on the server. */
  certbot?: string;
  /** Addresses of a domain that leads to more than one. */
  addresses?: string;
  /** What Desk does not know, in the words of Core. */
  other: string[];
}

const knownCertificateLines = [
  / has a certificate for .+, valid until \d{4}-\d{2}-\d{2}(\. (XrayKeeper did not get it,|The server renews it from ).+)?$/,
  /^terms that you accepted: /,
  /^The old files stay on the server with the ending \.previous\. If certbot got the old certificate/,
  /^ {2}sudo certbot delete --cert-name /,
  /^note: .+ has several addresses \(/,
  /^(next:| {5}) xraykeeper (server profile switch|server init|deploy|restart) /,
  /^The TLS profile takes the place of REALITY /,
  /^To add Hysteria2 instead and keep the other profiles: /,
  /^Xray takes the new certificate within an hour; /,
];

export function parseCertificate(text: string): CertificateResult {
  const next = [
    ["switch", /^(next:| {5}) xraykeeper server profile switch /m],
    ["init", /^(next:| {5}) xraykeeper server init /m],
    ["deploy", /^(next:| {5}) xraykeeper deploy /m],
    ["restart", /^(next:| {5}) xraykeeper restart /m],
  ] as const;
  return {
    until: /valid until (\d{4}-\d{2}-\d{2})/.exec(text)?.[1],
    foreign: text.includes("XrayKeeper did not get it"),
    next: next.filter(([, line]) => line.test(text)).map(([step]) => step),
    replacesReality: text.includes("takes the place of REALITY"),
    hysteria: text.includes("To add Hysteria2 instead"),
    certbot: /^ {2}(sudo certbot delete --cert-name \S+)/m.exec(text)?.[1],
    addresses: /^note: .+ has several addresses \((.+?)\)/m.exec(text)?.[1],
    other: otherLines(text, knownCertificateLines),
  };
}

export interface Returned {
  server: string;
  /** Users whose changes wait for the next deploy. */
  waiting: string[];
  subscriptionsMissing: boolean;
  activationsLost: boolean;
}
export interface OpenAccess {
  server?: string;
  /** The words of Core with the reason. */
  text: string;
}
export interface OperationNotes {
  /** Removed people can use these servers again: the most important thing that Core says. */
  open: OpenAccess[];
  /** Servers that a failed deploy or update brought back to their backup. */
  returned: Returned[];
  /** Warnings that Desk does not know, as they are. */
  other: string[];
}

const OPEN = "WARNING: people whom you removed or disabled";
const WAITING = "changes of these users wait for the next deploy: ";
const NOT_COPIED = "warning: subscriptions were not copied to the server";
const NOT_SAVED = "warning: devices that were activated";

/**
 * The warnings and notes of an operation. Core gives a failed operation no other text, so there each
 * line that is not known is one; the text of a good one has other lines too.
 */
export function operationNotes(text: string | undefined, failed: boolean): OperationNotes {
  const lines = (text ?? "").split("\n").map((line) => line.trimEnd()).filter(Boolean);
  const known = new Set<string>();
  const open = lines.filter((line) => line.startsWith(OPEN) || line.includes(`: ${OPEN}`)).map((line) => {
    known.add(line);
    const at = line.indexOf(OPEN);
    return { server: / can have access to (.+?) again/.exec(line)?.[1] ?? (line.slice(0, at).replace(/: $/, "") || undefined), text: line.slice(at) };
  });
  const returned = !failed ? [] : lines.flatMap((line) => {
    const server = /^(.+): works again as before the (?:deploy|update)$/.exec(line)?.[1];
    if (!server) return [];
    const own = lines.filter((other) => other.startsWith(`${server}: `));
    const find = (start: string) => {
      const found = own.find((other) => other.startsWith(start, server.length + 2));
      if (found) known.add(found);
      return found?.slice(server.length + 2 + start.length);
    };
    known.add(line);
    find("the deploy failed; returning to the backup");
    find("the update failed; returning to the backup");
    return [{
      server,
      waiting: find(WAITING)?.split(", ") ?? [],
      subscriptionsMissing: find(NOT_COPIED) !== undefined,
      activationsLost: find(NOT_SAVED) !== undefined,
    }];
  });
  const other = lines.filter((line) => !known.has(line) && (failed || /(^|: )(warning|note): /i.test(line)));
  return { open, returned, other };
}

/** Support contact and announcement of managed subscriptions. */
export interface SubscriptionInfo {
  support_url?: string;
  profile_page_url?: string;
  announce?: string;
}
export interface InfoDraft {
  support: string;
  page: string;
  announce: string;
}
const infoFields = { support: "support-url", page: "web-page-url", announce: "announce" } as const;
/** Only what the person changed: Core keeps the rest. Without values from before everything is new. */
export function infoValues(draft: InfoDraft, before: InfoDraft | null): Record<string, string> {
  return Object.fromEntries(
    (Object.keys(infoFields) as (keyof InfoDraft)[])
      .filter((key) => !before || draft[key].trim() !== before[key])
      .map((key) => [infoFields[key], draft[key].trim()]),
  );
}
export const MAX_ANNOUNCE = 200;
export type InfoProblem = "address" | "long" | "lines";
export function addressProblem(value: string): InfoProblem | null {
  const text = value.trim();
  if (!text) return null;
  if (!/^[\x21-\x7e]+$/.test(text) || !text.startsWith("https://") || !URL.canParse(text)) return "address";
  const url = new URL(text);
  if (!url.hostname || url.username || url.password) return "address";
  return text.length > 512 ? "long" : null;
}
export function announceProblem(value: string): InfoProblem | null {
  const text = value.trim();
  if (/[\x00-\x1f\x7f-\x9f]/.test(text)) return "lines";
  return [...text].length > MAX_ANNOUNCE ? "long" : null;
}

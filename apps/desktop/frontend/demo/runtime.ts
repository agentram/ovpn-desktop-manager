import catalogData from "./catalog.json";
import qr from "./qr.png";
import type { ProfileOption, ProfileReason, Server, User } from "../src/api";
import { ENCRYPTED_XHTTP as XHTTP, HYSTERIA2, PLAIN_XHTTP, REALITY, TLS, XHTTP_REALITY, XHTTP_TLS, profilesAfter } from "../src/desk/profileModel";
import type { CoreProfile, MethodAction } from "../src/desk/profileModel";
import type { Action, ActionRequest, CopyResult, CopyStatus, Job, Plan, ProgressEvent, Result, Route, ServerLive, UserLive } from "../src/desk/api";

// Stands in for the worker in the browser demo. It answers the calls Desk makes with
// made-up servers and users, keeps the changes in memory and forgets them on reload.

declare const __DESK_VERSION__: string;
declare const __CORE_VERSION__: string;

const catalog = catalogData as Action[];
const NEW_XRAY = "26.12.22";
const GB = 1024 ** 3;
const DAY = 86_400_000;
/** Every profile of Core; the page has its own texts for them. */
const profiles = (enabled: string[]): CoreProfile[] => {
  const row = (name: string, label: string, port: number, network = "tcp", certificate = false) =>
    ({ name, label, port, network, certificate, description: label, apps: "" });
  return [
    row(REALITY, "REALITY", 443), row(TLS, "TLS", 443, "tcp", true), row(XHTTP, "Encrypted XHTTP", 13180), row(PLAIN_XHTTP, "Plain XHTTP", 13179),
    row(XHTTP_REALITY, "XHTTP + REALITY", enabled.includes(TLS) ? 8443 : 443), row(XHTTP_TLS, "XHTTP + TLS", 443),
    row(HYSTERIA2, "Hysteria2", 443, "udp", true),
  ];
};
// The test code opens a page of the project site that says what a real one does.
const LINK = "https://agentram.github.io/xraykeeper/demo/code/";
const iso = (ms: number) => new Date(ms).toISOString();

// Settings that this demo saved per server, and the contact for people with a subscription.
const saved: Record<string, Record<string, string>> = { frankfurt: { TELEGRAM_BOT_TOKEN: "set", TELEGRAM_OWNER_USER_ID: "100200300" } };
const waiting: Record<string, string[]> = {};
let info = { support_url: "https://t.me/example", profile_page_url: "", announce: "Sunday 03:00 UTC: short maintenance" };

interface Person {
  username: string;
  used: number;
  quota: number;
  expiry?: number;
  disabled?: boolean;
  /** The server this person is connected to now. */
  online?: string;
}

// A real server asks which country its address is in. Here the name has to do.
const countries: Record<string, string> = {
  london: "GB", madrid: "ES", milan: "IT", oslo: "NO", stockholm: "SE", tokyo: "JP", vienna: "AT", warsaw: "PL", zurich: "CH",
};
const countryOf = (name = "") => countries[name.toLowerCase().split(/[^a-z]/)[0]] ?? "SE";
const deployed = (enabled: string[]) => ({
  known: true, primaryProfile: enabled[0],
  profiles: profiles(enabled).filter((row) => enabled.includes(row.name)).map(({ name, port, network }) => ({ name, port, network })),
});
/** The rules of Core, as far as the servers of this demo need them. */
function options(server: Server): ProfileOption[] {
  const on = (name: string) => server.profiles.includes(name);
  const inPool = servers.some((entry) => entry.backends?.some((link) => link.serverId === server.id));
  const reason = (code: string, params?: Record<string, string>, blocks = true): ProfileReason => ({ code, params, blocks, text: code });
  const when = (yes: boolean, ...found: ProfileReason[]) => (yes ? found : []);
  return profiles(server.profiles).map(({ name, certificate }) => {
    const turnOn = on(name) ? [] : [
      ...when(server.role === "proxy" && [XHTTP, HYSTERIA2].includes(name), reason("ROLE_UNSUPPORTED")),
      ...when(name === HYSTERIA2 && server.xrayVersion !== NEW_XRAY, reason("XRAY_TOO_OLD", { needs: NEW_XRAY, has: server.xrayVersion })),
      ...when(name === XHTTP_TLS && !on(TLS), reason("PROFILE_REQUIRED", { profile: TLS })),
      ...when(certificate && !on(TLS) && !on(HYSTERIA2), reason("CERTIFICATE_NEEDED", undefined, false)),
    ];
    const other = name === TLS ? REALITY : TLS;
    const taken = !on(name) && [REALITY, TLS].includes(name) && on(other);
    const lost = (profile: string) => [
      ...when(inPool && profile === REALITY, reason("ENTRY_NEEDS_PROFILE", { profile: REALITY, state: "attached" })),
      ...when(!!server.delivery && profile === TLS, reason("DELIVERY_NEEDS_PROFILE", { profile: TLS }, false)),
    ];
    return {
      name,
      needsRelease: [XHTTP_REALITY, XHTTP_TLS, HYSTERIA2].includes(name) ? "2.3.0" : undefined,
      enable: [...when(taken, reason("PORT_CONFLICT", { port: "443/tcp", profile: other })), ...turnOn],
      makeDefault: [...turnOn, ...(taken ? lost(other) : [])],
      disable: !on(name) ? [] : [
        ...when(name === server.primaryProfile, reason("DEFAULT_PROFILE")),
        ...when(name === TLS && on(XHTTP_TLS), reason("PROFILE_IN_USE", { profile: XHTTP_TLS })),
        ...lost(name),
      ],
    };
  });
}
const vpn = (id: string, name: string, country: string, profiles: string[], extra: Partial<Server> = {}): Server => ({
  id, name, country, role: "vpn", enabled: true, primaryProfile: profiles[0], profiles, xrayVersion: "26.6.27",
  runtime: "not_checked", hasDomain: true, delivery: false, subscription: "published", deploy: "current", deployed: deployed(profiles), ...extra,
});

let servers: Server[] = [
  vpn("helsinki", "helsinki", "FI", [TLS, HYSTERIA2], { delivery: true, xrayVersion: NEW_XRAY }),
  vpn("paris", "paris-entry", "FR", [REALITY], {
    role: "proxy",
    backends: [
      { serverId: "frankfurt", enabled: true, priority: 1 },
      { serverId: "amsterdam", enabled: true, priority: 2 },
    ],
  }),
  vpn("frankfurt", "frankfurt", "DE", [REALITY, XHTTP]),
  vpn("amsterdam", "amsterdam", "NL", [REALITY, XHTTP]),
];
let people: Person[] = [
  { username: "alex", used: 42, quota: 300, online: "helsinki" },
  { username: "daniel", used: 18, quota: 100, expiry: Date.now() + 4.5 * DAY },
  { username: "emma", used: 71, quota: 300, online: "paris" },
  { username: "lucas", used: 9, quota: 100 },
  { username: "mia", used: 93, quota: 100 },
  { username: "noah", used: 26, quota: 300, online: "helsinki" },
  { username: "olivia", used: 55, quota: 300, online: "helsinki" },
  { username: "sofia", used: 12, quota: 100, online: "paris" },
];
let checking = true;

/** How the traffic of a person splits between the servers; the entry only passes it on. */
const share = (server: Server, person: Person) => {
  if (server.role === "proxy") return 0;
  const near = person.username === "mia" ? 0.99 : 0.62;
  return { helsinki: near, frankfurt: (1 - near) * 0.6, amsterdam: (1 - near) * 0.4 }[server.id] ?? 0;
};
const active = (person: Person) => !person.disabled && !(person.expiry && person.expiry <= Date.now());

function user(person: Person): User {
  const on = active(person) ? servers.length : 0;
  return {
    username: person.username,
    nodeIds: servers.map((server) => server.id),
    configuredNodes: servers.length,
    enabledNodes: person.disabled ? 0 : servers.length,
    eligibleNodes: on,
    disabledNodes: person.disabled ? servers.length : 0,
    expiredNodes: !person.disabled && !on ? servers.length : 0,
    blockedNodes: 0,
    earliestExpiry: person.expiry ? iso(person.expiry) : undefined,
    quotaMinBytes: person.quota * GB,
    quotaMaxBytes: person.quota * GB,
    defaultQuotaNodes: 0,
    unmeteredNodes: 0,
    policyDiff: false,
    identityConflict: false,
  };
}

function userLive(server: Server, person: Person, at: string): UserLive {
  const used = Math.round(person.used * GB * share(server, person));
  const routes = active(person) ? server.profiles.length : 0;
  return {
    serverId: server.id, username: person.username, connected: active(person) && person.online === server.id,
    presenceAt: at, trafficAt: at, accessAt: at, nextCheckAt: iso(Date.now() + 9 * 60_000),
    usedBytes: used, quotaBytes: person.quota * GB, remainingBytes: Math.max(0, person.quota * GB - used),
    quotaEnabled: true, blockedByQuota: false, runtimeApplied: true,
    routesTotal: routes, routesPassed: routes, routesFailed: 0,
  };
}

function live(server: Server): ServerLive {
  const at = iso(Date.now() - 1500);
  const online = people.filter((person) => active(person) && person.online === server.id).length;
  const today = { helsinki: 9.4, paris: 6.6, frankfurt: 4.1, amsterdam: 2.5 }[server.id] ?? 0;
  return {
    serverId: server.id, state: "online", checkedAt: at, agentVersion: __CORE_VERSION__,
    ...(server.role === "proxy" && {
      ha: {
        supported: true, state: "online", checkedAt: at,
        backends: (server.backends ?? []).filter((row) => row.enabled).map((row) => ({ serverId: row.serverId, available: true })),
      },
    }),
    users: people.map((person) => userLive(server, person, at)),
    profileUsage: {
      date: at.slice(0, 10),
      connectionsAvailable: true,
      profiles: server.profiles.map((profile, index) => {
        const bytes = Math.round(today * GB * (index ? 0.28 : 1));
        return {
          profile, inboundTag: profile,
          uplinkBytes: Math.round(bytes * 0.08), downlinkBytes: Math.round(bytes * 0.92),
          totalUplinkBytes: bytes * 2, totalDownlinkBytes: bytes * 24,
          acceptedConnections: Math.round((bytes / GB) * 410), blockedConnections: index || !bytes ? 0 : 3,
          activeUsers: index ? 0 : online,
        };
      }),
    },
  };
}

function snapshot() {
  const rows = checking ? servers.map(live) : [];
  const total = rows.flatMap((row) => row.users).reduce((sum, row) => sum + row.routesTotal, 0);
  return { enabled: checking, running: true, servers: rows, routes: [], checked: total, total, active: 0 };
}

function routes(serverId: string, username: string): Route[] {
  return servers
    .filter((server) => !serverId || server.id === serverId)
    .flatMap((server, row) => server.profiles.map((profile, index) => {
      const target = { serverId: server.id, username: username || people[0]?.username || "", profile };
      return {
        target, state: "passed", nextAt: iso(Date.now() + 9 * 60_000),
        sample: {
          id: row * 10 + index + 1, jobId: "demo", target, source: "desk", engineVersion: "26.6.27", revision: "demo",
          outcome: "passed", statusCode: 204, durationMs: 182 + row * 31 + index * 24, ttfbMs: 96 + row * 18 + index * 9,
          bytes: 0, measuredAt: iso(Date.now() - 42_000 - row * 7000), sessionId: "demo", fresh: true,
          freshForSeconds: 900, unverified: [],
        },
      };
    }));
}

// Operations: a plan, then a job that walks through its servers.

interface Running {
  plan: Plan;
  request: ActionRequest;
  startedAt: number;
  finished?: boolean;
  cancelledAt?: number;
}
const plans = new Map<string, { plan: Plan; request: ActionRequest }>();
const running = new Map<string, Running>();
const results = new Map<string, Result>();
let counter = 0;

const past = (action: string, hoursAgo: number, seconds: number, names: string[]): Job => {
  const at = Date.now() - hoursAgo * 3_600_000;
  const id = `demo-${++counter}`;
  return {
    id, planId: id, action, title: title(action), state: "succeeded", startedAt: iso(at), finishedAt: iso(at + seconds * 1000),
    steps: servers.filter((server) => names.includes(server.name)).map(({ id: key, name }) => ({ target: { id: key, name }, state: "succeeded" })),
  };
};
const title = (action: string) => catalog.find((item) => item.id === action)?.title ?? action;
const everywhere = servers.map((server) => server.name);
const history: Job[] = [
  past("deploy", 3, 74, ["frankfurt"]),
  past("server.backup", 3.2, 9, ["frankfurt"]),
  past("user.quota-set", 20, 21, everywhere),
  past("user.subscription.create", 27, 24, everywhere),
  past("doctor", 28, 6, ["helsinki"]),
  past("server.ha-apply", 51, 88, ["frankfurt", "amsterdam", "paris-entry"]),
];

const byName = (name?: string) => servers.find((server) => server.name === name || server.id === name);

function targets(request: ActionRequest): Plan["targets"] {
  const name = request.values.server || request.arguments[0] || request.values.proxy;
  const server = byName(name);
  const pick = (rows: Server[]) => rows.map(({ id, name: label }) => ({ id, name: label }));
  if (server && ["server.ha-apply", "deploy"].includes(request.action) && server.role === "proxy")
    return pick([...servers.filter((row) => server.backends?.some((link) => link.serverId === row.id)), server]);
  if (server) return pick([server]);
  if (request.action.startsWith("user.") || request.action.startsWith("subscription.")) return pick(servers);
  return [{ id: "workspace", name: request.values.name || request.values.host || "workspace" }];
}

function makePlan(request: ActionRequest): Plan {
  const action = catalog.find((item) => item.id === request.action);
  if (!action) throw new Error("ACTION_UNAVAILABLE");
  if (["user.add", "user.subscription.create"].includes(request.action)) {
    const name = request.values.username?.trim();
    if (!name) throw new Error("INVALID_REQUEST");
    if (people.some((person) => person.username === name)) throw new Error("USER_ALREADY_EXISTS");
  }
  const id = `demo-${++counter}`;
  const plan: Plan = {
    id, action: action.id, title: action.title, digest: id, targets: targets(request),
    destructive: action.destructive, mutation: action.mutation, createdAt: iso(Date.now()),
  };
  plans.set(id, { plan, request });
  return plan;
}

function phases(plan: Plan): [string, number][] {
  if (!plan.mutation) return [["lock", 500]];
  if (["user.rm", "user.disable"].includes(plan.action)) return [["lock", 250], ["backup.remote", 700], ["runtime.user.remove", 550]];
  if (plan.action.startsWith("user.")) return [["lock", 250], ["backup.remote", 700], ["runtime.user.add", 550]];
  return [["lock", 250], ["backup.remote", 700], ["config.persist", 600], ["verify", 550]];
}

function job(run: Running): Job {
  const { plan, startedAt } = run;
  const steps = phases(plan);
  const each = steps.reduce((sum, [, ms]) => sum + ms, 0);
  const now = run.cancelledAt ?? Date.now();
  const total = each * plan.targets.length;
  const ended = !run.cancelledAt && now - startedAt >= total;
  if (ended && !run.finished) {
    run.finished = true;
    results.set(plan.id, apply(run.request, plan));
  }
  const progress: ProgressEvent[] = [];
  plan.targets.forEach((target, index) => {
    let at = startedAt + index * each;
    for (const [step, ms] of steps) {
      if (now >= at) progress.push({ server: target.name, step, state: "started", at: iso(at) });
      if (now >= at + ms) progress.push({ server: target.name, step, state: "succeeded", at: iso(at + ms), durationMs: ms });
      at += ms;
    }
  });
  const current = Math.floor((now - startedAt) / each);
  const stepState = (index: number) =>
    ended || index < current ? "succeeded" : run.cancelledAt ? "cancelled" : index === current ? "applying" : "queued";
  return {
    id: plan.id, planId: plan.id, action: plan.action, title: plan.title, cancellable: !ended && !run.cancelledAt,
    state: ended ? "succeeded" : run.cancelledAt ? "cancelled" : "running", startedAt: iso(startedAt),
    finishedAt: ended ? iso(startedAt + total) : run.cancelledAt ? iso(run.cancelledAt) : undefined,
    steps: plan.targets.map((target, index) => ({ target, state: stepState(index) })),
    progress,
  };
}

const jobs = (): Job[] => [...[...running.values()].map(job).reverse(), ...history];

function apply(request: ActionRequest, plan: Plan): Result {
  const { action, values } = request;
  const name = values.username?.trim() ?? "";
  const person = people.find((row) => row.username === name);
  const server = byName(values.server || request.arguments[0]);
  const profile = request.arguments[1] ?? "";
  const access: Result = { qrData: qr, content: LINK };
  switch (action) {
    case "user.add":
    case "user.subscription.create":
      people = [...people, {
        username: name, used: 0, quota: (Number(values["quota-bytes"]) || 300 * GB) / GB,
        expiry: values.expiry ? Date.parse(`${values.expiry}T00:00:00Z`) : undefined,
      }].sort((a, b) => a.username.localeCompare(b.username));
      return action === "user.add" ? { text: `user added: ${name}` } : access;
    case "user.link":
    case "user.qr":
    case "user.subscription.issue":
    case "user.invite":
      return access;
    case "user.rm":
      people = people.filter((row) => row !== person);
      return { text: `user removed: ${name}` };
    case "user.disable":
    case "user.enable":
      if (person) person.disabled = action === "user.disable";
      return { text: `user ${action === "user.disable" ? "disabled" : "enabled"}: ${name}` };
    case "user.expiry-set":
      if (person) person.expiry = Date.parse(`${values.date}T00:00:00Z`);
      return { text: `expiry set: ${name} ${values.date}` };
    case "user.expiry-clear":
      if (person) person.expiry = undefined;
      return { text: `expiry cleared: ${name}` };
    case "user.quota-set": {
      const quota = Number(values["monthly-gb"]) || Number(values["monthly-bytes"]) / GB;
      if (person && quota) person.quota = quota;
      return { text: `quota set: ${name}` };
    }
    case "user.quota-reset":
      if (person) person.used = 0;
      return { text: `quota reset: ${name}` };
    case "server.inspect":
      return { data: [{ fingerprint: "SHA256:DemoFingerprintOfASampleServerKey0000000000", line: "sample-host ssh-ed25519 demo" }] };
    case "server.add":
      servers = [...servers, vpn(`demo-${++counter}`, values.name, countryOf(values.name), [REALITY], {
        role: values.role || "vpn", deploy: "never", subscription: "off", ...(values.role === "proxy" && { backends: [] }),
      })];
      return { text: `server added: ${values.name}` };
    case "server.backend.attach": {
      const entry = byName(values.proxy);
      const backend = byName(values.backend);
      if (entry && backend)
        servers = servers.map((row) => row === entry
          ? { ...row, backends: [...(row.backends ?? []), { serverId: backend.id, enabled: true, priority: (row.backends?.length ?? 0) + 1 }] }
          : row);
      return { text: `backend attached: ${values.backend}` };
    }
    case "server.backend.detach": {
      const backend = byName(values.backend);
      servers = servers.map((row) => row.name === values.proxy
        ? { ...row, backends: row.backends?.filter((link) => link.serverId !== backend?.id) }
        : row);
      return { text: `backend detached: ${values.backend}` };
    }
    case "server.remove":
    case "server.cleanup":
      servers = servers.filter((row) => row !== server)
        .map((row) => ({ ...row, backends: row.backends?.filter((link) => link.serverId !== server?.id) }));
      return { text: `server removed: ${server?.name ?? ""}` };
    case "server.profile.enable":
    case "server.profile.switch":
    case "server.profile.disable":
      if (server)
        servers = servers.map((row) => row !== server ? row : {
          ...row, deploy: "pending",
          profiles: profilesAfter(row.profiles, action as MethodAction["action"], profile),
          primaryProfile: action === "server.profile.switch" ? profile : row.primaryProfile,
        });
      return { text: `saved for ${server?.name ?? ""}; deploy to apply` };
    case "server.set-country":
      if (server) servers = servers.map((row) => row === server ? { ...row, country: /^[a-z]{2}$/i.test(profile) ? profile.toUpperCase() : "" } : row);
      return { text: "country saved" };
    case "server.settings": {
      const rows = Object.entries(saved[server?.id ?? ""] ?? {}).map(([key, value]) => `  XRAYKEEPER_${key}=${value}`);
      const pending = waiting[server?.id ?? ""] ?? [];
      return {
        text: [`settings of ${server?.name}:`, ...rows, rows.length ? "  everything else has its default value" : "  all have their default values",
          ...(pending.length ? [`changed after the last deploy: ${pending.map((key) => `XRAYKEEPER_${key}`).join(", ")}; apply with \`xraykeeper deploy ${server?.name}\``] : [])].join("\n"),
      };
    }
    case "server.set-settings": {
      if (!server) return { text: "" };
      const values = (saved[server.id] ??= {});
      for (const [key, value] of request.arguments.slice(1).map((item) => item.split("="))) {
        if (value) values[key] = value;
        else delete values[key];
        waiting[server.id] = [...new Set([...(waiting[server.id] ?? []), key])];
      }
      servers = servers.map((row) => row === server ? { ...row, deploy: "pending" } : row);
      return { text: `saved; apply with \`xraykeeper deploy ${server.name}\`` };
    }
    case "server.take-over":
      return { text: `${server?.name} accepts changes from this computer already` };
    case "server.certificate":
      return { text: `${server?.name} has a certificate for ${server?.name}.example.com, valid until ${iso(Date.now() + 71 * DAY).slice(0, 10)}. The server renews it from ${iso(Date.now() + 41 * DAY).slice(0, 10)}.` };
    case "subscription.info":
      return { data: info, text: "" };
    case "subscription.set-info":
      info = { support_url: values["support-url"] ?? "", profile_page_url: values["web-page-url"] ?? "", announce: values.announce ?? "" };
      return { data: info, text: "Apps show it after they refresh the subscription." };
    case "deploy":
    case "server.init":
    case "server.ha-apply":
      for (const target of plan.targets) delete waiting[target.id];
      servers = servers.map((row) => plan.targets.some((target) => target.id === row.id)
        ? { ...row, deploy: "current", lastDeployAt: iso(Date.now()), subscription: "published", deployed: deployed(row.profiles) }
        : row);
      return { text: `${plan.targets.map((target) => target.name).join(", ")}: deployed, agent reaches the Xray API` };
    case "doctor":
      return {
        text: JSON.stringify({
          checks: [
            ["ssh", "Connected with the saved host key"],
            ["docker", "Docker and Compose are ready"],
            ["containers", "xraykeeper-xray and xraykeeper-agent are running"],
            ["xray.api", "The agent reaches the Xray API"],
            ["ports", "443/tcp accepts connections"],
            ["dns", "The domain points to this server"],
            ["clock", "The clock is in sync"],
            ["disk", "68% free"],
          ].map(([check, message]) => ({ name: check, status: "pass", message })),
        }, null, 2),
      };
    case "server.profile.list":
      return {
        data: {
          profiles: profiles(server?.profiles ?? []).map((row) => ({
            ...row, status: "recommended",
            enabled: !!server?.profiles.includes(row.name), primary: server?.primaryProfile === row.name,
          })),
        },
      };
    case "user.probe":
      if (values["all-profiles"] === "true")
        return {
          text: JSON.stringify({
            server: server?.name,
            profiles: profiles(server?.profiles ?? []).filter((row) => server?.profiles.includes(row.name)).map((row, index) => ({
              profile: row.name, label: row.label, port: row.port, network: row.network, checked: row.name !== PLAIN_XHTTP, success: true,
              ttfb_ms: 96 + index * 23, speed_mbps: row.name === HYSTERIA2 ? 211.4 : 164.2 - index * 38,
            })),
          }),
        };
      return { text: `${name} on ${server?.name ?? ""}: connected, HTTP 204, 184 ms` };
    case "server.monitor.status":
      return {
        text: ["NAME STATUS", ...["prometheus", "alertmanager", "grafana", "node-exporter", "cadvisor", "xraykeeper-telegram-bot"]
          .map((service) => `${service} Up 3 days (healthy)`)].join("\n"),
      };
    case "server.logs":
      return { text: "xraykeeper-xray   started, 26.6.27\nxraykeeper-agent  collecting usage every 60s\nxraykeeper-agent  8 users in sync" };
    default:
      return { text: `Demo: "${plan.title}" finished. The app shows the real output here.` };
  }
}

// Copies of the workspace: made at once, and never written anywhere.
const copy: CopyStatus = {
  settings: { folder: "/Volumes/Backup/XrayKeeper", every: "weekly", keep: 10, withKeys: false },
  remembered: true, folderMissing: false, running: false, due: false, deliveryHeld: false,
  lastUnknown: false, settingsUnreadable: false, oldPassword: false, restoring: false,
  lastAt: iso(Date.now() - 2.2 * DAY), lastFileAt: iso(Date.now() - 2.2 * DAY),
};
const copyFile = (at: number) =>
  `${copy.settings.folder}/xraykeeper-7c1f20-${iso(at).slice(0, 19).replace(/[-:]/g, "").replace("T", "-")}.xkcopy`;
copy.lastFile = copyFile(Date.parse(copy.lastAt!));

function makeCopy(input: { settings: CopyStatus["settings"]; password: string; remember: boolean }): CopyResult {
  Object.assign(copy, { settings: input.settings, remembered: input.remember || (copy.remembered && !input.password) });
  Object.assign(copy, { lastAt: iso(Date.now()), lastFileAt: iso(Date.now()), lastFile: copyFile(Date.now()), due: false });
  return { file: copy.lastFile, size: "184 KB", servers: servers.length, users: people.length, missing: [], warnings: [], keychainFailed: false, oldPassword: false };
}

const observer = () => ({
  running: true, owner: "desk", sessionId: "demo", policies: [], tools: [{ engine: "xray", version: "26.6.27", configured: true }],
  jobs: [], latest: [], history: [], retainedSamples: 0, historyLimit: 5000,
});

function answer(method: string, args: any[]): unknown {
  switch (method) {
    case "AppVersion": return __DESK_VERSION__;
    case "Hello": return { protocolVersion: 1, engineVersion: __CORE_VERSION__, capabilities: ["operations.progress"] };
    case "Catalog": return catalog;
    case "Servers": return { items: servers.map((row) => ({ ...row, profileOptions: options(row) })) };
    case "Users": return { items: people.map(user) };
    case "ConnectionProfiles": return profiles(args[0]);
    case "CheckUsers": return { items: people.map((person) => person.username) };
    case "DeskConfigure": checking = !!args[0]?.enabled; return snapshot();
    case "DeskSnapshot": return snapshot();
    case "DeskRoutes": return { items: routes(args[0].serverId, args[0].username) };
    case "ObserverStatus": return observer();
    case "OperationList": return jobs();
    case "OperationPlan": return makePlan(args[0]);
    case "OperationStart": {
      const saved = plans.get(args[0].planId);
      if (!saved) throw new Error("STALE_PLAN");
      const run = { ...saved, startedAt: Date.now() };
      running.set(saved.plan.id, run);
      return job(run);
    }
    case "OperationCancel": {
      const run = running.get(args[0]);
      if (run && !run.finished) run.cancelledAt = Date.now();
      return null;
    }
    case "OperationResume": {
      const run = running.get(args[0]);
      if (!run) throw new Error("JOB_NOT_FOUND");
      Object.assign(run, { startedAt: Date.now(), cancelledAt: undefined, finished: false });
      return job(run);
    }
    case "OperationResult": return results.get(args[0]) ?? { text: "Demo: this operation finished before the page opened." };
    case "CopyStatus": return copy;
    case "CopyKeychain": return true;
    case "CopyConfigure": copy.settings = args[0]; return null;
    case "CopyForget": copy.remembered = false; copy.settings.every = "off"; return null;
    case "CopyMake": return makeCopy(args[0]);
    case "CopyChooseFolder": return "/Volumes/Backup/XrayKeeper";
    default: return null;
  }
}

/** The demo restores nothing, so nothing keeps it from closing. */
export const Events = { On: (_name: string, _callback: () => void) => () => {} };

export const Call = {
  async ByName(name: string, ...args: unknown[]) {
    await new Promise((resolve) => setTimeout(resolve, 40));
    // The page owns what it gets, as it does with the worker's JSON.
    return structuredClone(answer(name.split(".").pop() ?? "", args));
  },
};

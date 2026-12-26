import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Server } from "../src/api";
import type { ActionRequest, Job, Plan } from "../src/desk/api";

// The worker saves the changes. What needs a real server is answered here: the certificate, the
// deploy and the traffic of a check.
interface Answer {
  state?: string;
  code?: string;
  text?: string;
  /** Server by server for a pool; without it the operation has one step. */
  steps?: [name: string, state: string, code?: string][];
}

async function shot(page: Page, name: string) {
  if (process.env.XRAYKEEPER_DESK_SCREENSHOTS)
    await page.screenshot({ path: `${process.env.XRAYKEEPER_DESK_SCREENSHOTS}/${name}.png` });
}

const REALITY = "vless-reality-tcp-vision";
const on443 = (name: string) => ({ name, port: 443, network: name === "hysteria2" ? "udp" : "tcp" });
/** The fixture was never installed, and a change of such a server is only saved. */
const installed = (server: Server): Server => ({ ...server, deploy: "current", deployed: { known: true, primaryProfile: server.primaryProfile, profiles: server.profiles.map(on443) } });

/** Answers these actions in order, the last answer again and again, and returns every request of the page. */
async function answers(page: Page, prepared: Record<string, Answer[]>, servers = (items: Server[]) => items) {
  const sent: string[] = [];
  const jobs = new Map<string, { job: Job; text: string }>();
  const plans = new Map<string, { plan: Plan; answer: Answer }>();
  await page.route("**/wails/runtime", async (route) => {
    const call = route.request().postDataJSON()?.args;
    const at = new Date().toISOString();
    switch (call?.methodName) {
      case "main.DeskService.Servers": {
        const response = await route.fetch();
        const page = await response.json();
        return route.fulfill({ json: { ...page, items: servers(page.items.map(installed)) } });
      }
      case "main.DeskService.OperationPlan": {
        const request: ActionRequest = call.args[0];
        sent.push([request.action, ...request.arguments.slice(1), ...Object.keys(request.values)].join(" "));
        const list = prepared[request.action];
        if (!list) return route.fallback();
        const target = { id: "2", name: request.arguments[0] || request.values.server };
        const plan: Plan = { id: `answer-${sent.length}`, action: request.action, title: request.action, digest: "d", targets: [target], destructive: false, mutation: true, createdAt: at };
        plans.set(plan.id, { plan, answer: list.length > 1 ? list.shift()! : list[0] });
        return route.fulfill({ json: plan });
      }
      case "main.DeskService.OperationStart": {
        const found = plans.get(call.args[0].planId);
        if (!found) return route.fallback();
        const { plan, answer: { state = "succeeded", code, text = "", steps = [[plan.targets[0].name, code === "APPLY_UNVERIFIED" ? "recovery_required" : state, code]] } } = found;
        const job: Job = { id: plan.id, planId: plan.id, action: plan.action, title: plan.title, state, code, cancellable: state === "running", startedAt: at, finishedAt: state === "running" ? undefined : at, steps: steps.map(([name, state, code]) => ({ target: { id: name, name }, state, code })) };
        jobs.set(job.id, { job, text });
        return route.fulfill({ json: job });
      }
      case "main.DeskService.OperationCancel": {
        const found = jobs.get(call.args[0]);
        if (!found) return route.fallback();
        found.job = { ...found.job, state: "failed", code: "APPLY_UNVERIFIED", finishedAt: at, steps: found.job.steps.map((step) => ({ ...step, state: "recovery_required", code: "APPLY_UNVERIFIED" })) };
        return route.fulfill({ json: null });
      }
      case "main.DeskService.OperationList": {
        const response = await route.fetch();
        return route.fulfill({ json: [...[...jobs.values()].map(({ job }) => job).reverse(), ...((await response.json()) ?? [])] });
      }
      case "main.DeskService.OperationResult": {
        const found = jobs.get(call.args[0]);
        return found ? route.fulfill({ json: { text: found.text } }) : route.fallback();
      }
      default: return route.fallback();
    }
  });
  return sent;
}

async function openServer(page: Page, url = "/") {
  await page.goto(url);
  await page.getByRole("navigation").getByRole("button", { name: "Servers", exact: true }).click();
  await page.getByRole("button", { name: /Backup fixture/ }).first().click();
  return page.getByRole("dialog");
}

test("a method that needs a certificate gets it on the way and is turned on", async ({ page }) => {
  const sent = await answers(page, {
    "server.certificate": [
      { state: "failed", code: "CERTIFICATE_TERMS_REQUIRED" },
      { text: "Backup fixture has a certificate for fixture.invalid, valid until 2027-03-20\nnext: xraykeeper server profile switch Backup fixture vless-tcp-tls-selfsni-web\n      xraykeeper deploy Backup fixture\nTo add Hysteria2 instead and keep the other profiles: xraykeeper server profile enable Backup fixture hysteria2\n" },
    ],
    deploy: [{}],
  });
  const dialog = await openServer(page);
  const card = dialog.getByRole("listitem", { name: "Hysteria2" });
  await expect(card.getByText("Off", { exact: true })).toBeVisible();
  await expect(card.getByText(/^Port 443\/udp · Apps: /)).toBeVisible();
  await expect(card.getByText("Needs a certificate on the server", { exact: false })).toBeVisible();
  await expect(card.getByText("Needs port 443/udp open", { exact: false })).toBeVisible();
  await card.getByRole("button", { name: "Turn on: Hysteria2" }).click();
  await expect(dialog.getByText("Links that people have keep working.")).toBeVisible();
  await expect(dialog.getByText("Port 443/udp must be open in the firewall", { exact: false })).toBeVisible();
  await expect(dialog.getByText("XrayKeeper before 2.3.0 and older versions of Desk cannot open this workspace", { exact: false })).toBeVisible();
  await shot(page, "method-on");
  await dialog.getByRole("button", { name: "Turn on and apply" }).click();
  await expect(dialog.getByText("Nothing was changed. Get the certificate", { exact: false })).toBeVisible();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await shot(page, "method-no-certificate");
  expect(sent).toEqual(["server.certificate"]);

  await dialog.getByRole("button", { name: "Get a TLS certificate" }).click();
  await dialog.getByLabel("I accept the terms of Let's Encrypt").check();
  await dialog.getByRole("button", { name: "Get the certificate" }).click();
  await dialog.getByRole("button", { name: "Continue with Hysteria2" }).click();
  await dialog.getByRole("button", { name: "Turn on and apply" }).click();
  await expect(dialog.getByText("Hysteria2 is on, and the server uses it.")).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByText("Open port 443/udp in the firewall of the server and of its provider", { exact: false })).toBeVisible();
  await shot(page, "method-ready");
  expect(sent.slice(1)).toEqual(["server.certificate accept-terms", "server.certificate", "server.profile.enable hysteria2", "deploy"]);
  await dialog.getByRole("button", { name: "Back to the server" }).click();
  await expect(card.getByText("On", { exact: true })).toBeVisible();
});

test("a method is turned off, and a deploy that fails can be taken back", async ({ page }) => {
  const sent = await answers(page, {
    deploy: [{ state: "failed", code: "APPLY_UNVERIFIED", text: "Backup fixture: the deploy failed; returning to the backup\nBackup fixture: works again as before the deploy\n" }, {}],
  });
  const dialog = await openServer(page);
  const card = dialog.getByRole("listitem", { name: "Hysteria2" });
  await expect(dialog.getByRole("listitem", { name: "REALITY", exact: true }).getByRole("button", { name: /^Turn off/ })).toHaveCount(0);
  await card.getByRole("button", { name: "Turn off: Hysteria2" }).click();
  await expect(dialog.getByText("Links with Hysteria2 stop working.")).toBeVisible();
  await dialog.getByRole("button", { name: "Turn off and apply" }).click();
  await expect(dialog.getByText("Backup fixture works again as before")).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole("button", { name: "Try again" })).toBeVisible();
  await shot(page, "method-deploy-failed");
  await dialog.getByRole("button", { name: "Take the change back" }).click();
  await expect(dialog.getByText("The change was taken back.", { exact: false })).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole("button", { name: "Back to the server" }).click();
  await expect(card.getByText("On", { exact: true })).toBeVisible();

  await card.getByRole("button", { name: "Turn off: Hysteria2" }).click();
  await dialog.getByRole("button", { name: "Turn off and apply" }).click();
  await expect(dialog.getByText("Hysteria2 is off.")).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole("button", { name: "Back to the server" }).click();
  await expect(card.getByText("Off", { exact: true })).toBeVisible();
  expect(sent).toEqual([
    "server.profile.disable hysteria2", "deploy", "server.profile.enable hysteria2", "server.profile.disable hysteria2", "deploy",
  ]);
});

const failed = (text = ""): Answer => ({ state: "failed", code: "APPLY_UNVERIFIED", text });
const back = (server: string) => `${server}: the deploy failed; returning to the backup\n${server}: works again as before the deploy\n`;

async function turnOnXhttp(page: Page, name = "XHTTP + REALITY", url = "/") {
  const dialog = await openServer(page, url);
  await dialog.getByRole("button", { name: `Turn on: ${name}` }).click();
  await dialog.getByRole("button", { name: "Turn on and apply" }).click();
  return dialog;
}

const pooled = (items: Server[]): Server[] => [...items, {
  ...items[0], id: "entry", name: "Entry fixture", role: "proxy", profiles: [REALITY], primaryProfile: REALITY,
  backends: items.map((item) => ({ serverId: item.id, enabled: true, priority: 1 })),
}];

test("a pool where only a part of the servers returned gets the former methods again", async ({ page }) => {
  const sent = await answers(page, {
    "server.ha-apply": [{ ...failed(back("Primary fixture")), steps: [
      ["Backup fixture", "succeeded"], ["Primary fixture", "recovery_required", "APPLY_UNVERIFIED"], ["Entry fixture", "blocked", "DEPENDENCY_FAILED"],
    ] }, {}],
  }, pooled);
  const dialog = await turnOnXhttp(page);
  await expect(dialog.getByText("Primary fixture works again as before")).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole("button", { name: "Take the change back" }).click();
  await expect(dialog.getByText("The connection methods are as before.", { exact: false })).toBeVisible({ timeout: 30_000 });
  expect(sent).toEqual(["server.profile.enable vless-xhttp-reality", "server.ha-apply", "server.profile.disable vless-xhttp-reality", "server.ha-apply"]);
});

test("a server that did not return never counts as unchanged", async ({ page }) => {
  const sent = await answers(page, { deploy: [failed(), failed(), {}] });
  const dialog = await turnOnXhttp(page);
  await dialog.getByRole("button", { name: "Take the change back" }).click({ timeout: 30_000 });
  await expect(dialog.getByText("It can still be on Backup fixture", { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByText("as before.", { exact: false })).toHaveCount(0);
  await shot(page, "method-may-differ");
  await dialog.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(dialog.getByText("The connection methods are as before.", { exact: false })).toBeVisible({ timeout: 30_000 });
  expect(sent).toEqual(["server.profile.enable vless-xhttp-reality", "deploy", "server.profile.disable vless-xhttp-reality", "deploy", "deploy"]);
});

test("a deploy that failed without a return stays visible until the server is applied", async ({ page, request }) => {
  // The real worker answers here: the containers of the fake nodes do not start.
  test.setTimeout(120_000);
  const nodes = process.env.XRAYKEEPER_E2E_NODES_URL!;
  const post = async (path: string) => expect((await request.post(`${nodes}/fixture/${path}`)).status()).toBe(204);
  const note = "Desk does not know whether the server uses the saved settings.";
  const servers = async (tab: Page) => {
    await tab.goto(nodes);
    await tab.getByRole("navigation").getByRole("button", { name: "Servers", exact: true }).click();
    return tab.getByRole("article").filter({ hasText: "Backup fixture" });
  };
  try {
    await post("broken?on=true");
    const dialog = await turnOnXhttp(page, "XHTTP + REALITY", nodes);
    await expect(dialog.getByText("the server did not take it", { exact: false })).toBeVisible({ timeout: 45_000 });
    const other = await page.context().newPage();
    await expect((await servers(other)).getByText(note, { exact: false })).toBeVisible();
    await other.close();
    await dialog.getByRole("button", { name: "Take the change back" }).click();
    await expect(dialog.getByText("It can still be on Backup fixture", { exact: false })).toBeVisible({ timeout: 45_000 });
    await dialog.getByRole("button", { name: "Close", exact: true }).first().click();

    await post("restart");
    const card = await servers(page);
    await expect(card.getByText(note, { exact: false })).toBeVisible();
    await expect(card.getByRole("button", { name: "Apply: Backup fixture" })).toBeVisible();
    await shot(page, "server-unknown");
    await card.getByRole("button", { name: /Backup fixture/ }).first().click();
    await expect(dialog.getByText("Desk does not know which methods the server uses now.", { exact: false })).toBeVisible();
    await expect(dialog.getByRole("listitem", { name: "XHTTP + REALITY" }).getByText("Off", { exact: true })).toBeVisible();

    await post("broken?on=false");
    await dialog.getByRole("button", { name: "Turn on: XHTTP + REALITY" }).click();
    await dialog.getByRole("button", { name: "Turn on and apply" }).click();
    await expect(dialog.getByText("XHTTP + REALITY is on, and the server uses it.")).toBeVisible({ timeout: 45_000 });
    await dialog.getByRole("button", { name: "Back to the server" }).click();
    await expect(dialog.getByText("Desk does not know which methods", { exact: false })).toHaveCount(0);
    await dialog.getByRole("button", { name: "Turn off: XHTTP + REALITY" }).click();
    await dialog.getByRole("button", { name: "Turn off and apply" }).click();
    await expect(dialog.getByText("XHTTP + REALITY is off.")).toBeVisible({ timeout: 45_000 });
  } finally {
    await post("broken?on=false");
  }
});

test("a server behind an outdated entry gets the former methods alone", async ({ page }) => {
  const sent = await answers(page, {
    "server.ha-apply": [{ state: "partial", code: "STATE_OUTDATED", steps: [
      ["Primary fixture", "succeeded"], ["Backup fixture", "succeeded"], ["Entry fixture", "failed", "STATE_OUTDATED"],
    ] }],
    deploy: [failed(), {}],
    "server.take-over": [{}],
  }, pooled);
  const dialog = await turnOnXhttp(page);
  await expect(dialog.getByText("Entry fixture was changed from another computer", { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByText("The change can be on Backup fixture already.", { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Take the change back" }).click();
  await expect(dialog.getByText("It can still be on Backup fixture", { exact: false })).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(dialog.getByText("Entry fixture was changed from another computer", { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByText("The change was taken back on this computer.", { exact: false })).toBeVisible();
  await shot(page, "method-outdated-entry");
  await dialog.getByRole("button", { name: "See what differs" }).click();
  await expect(dialog.getByText("Entry fixture").first()).toBeVisible();
  await expect.poll(() => sent).toEqual([
    "server.profile.enable vless-xhttp-reality", "server.ha-apply", "server.profile.disable vless-xhttp-reality", "deploy", "deploy", "server.take-over",
  ]);
});

test("a change that cannot be taken back has a way out", async ({ page }) => {
  const sent = await answers(page, {
    deploy: [failed()], "server.profile.disable": [{ state: "failed", code: "WORKSPACE_BUSY" }],
  });
  const dialog = await turnOnXhttp(page);
  await dialog.getByRole("button", { name: "Take the change back" }).click({ timeout: 30_000 });
  await expect(dialog.getByText("The server may use other methods than Desk shows for it now.", { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Apply", exact: true })).toBeVisible();
  await shot(page, "method-undo-refused");
  await page.unroute("**/wails/runtime");
  await answers(page, { deploy: [{}] });
  sent.length = 0;
  await dialog.getByRole("button", { name: "Back to the server" }).click();
  await expect(dialog.getByRole("listitem", { name: "XHTTP + REALITY" }).getByText("On", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Turn off: XHTTP + REALITY" }).click();
  await dialog.getByRole("button", { name: "Turn off and apply" }).click();
  await expect(dialog.getByText("XHTTP + REALITY is off.")).toBeVisible({ timeout: 30_000 });
});

test("a server that another computer changed is not called unchanged", async ({ page }) => {
  const sent = await answers(page, { deploy: [{ state: "failed", code: "STATE_OUTDATED" }] });
  const dialog = await turnOnXhttp(page);
  await expect(dialog.getByText("its connection methods can differ from the ones in Desk", { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole("button", { name: "See what differs" })).toBeVisible();
  await dialog.getByRole("button", { name: "Take the change back" }).click();
  await expect(dialog.getByText("The change was taken back on this computer.", { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole("button", { name: "See what differs" })).toBeVisible();
  await shot(page, "method-outdated");
  expect(sent).toEqual(["server.profile.enable vless-xhttp-reality", "deploy", "server.profile.disable vless-xhttp-reality"]);
});

test("XHTTP + TLS becomes the default again after a change is taken back", async ({ page }) => {
  const sent = await answers(page, {
    "server.certificate": [{ text: "Backup fixture has a certificate for fixture.invalid, valid until 2027-03-20\n" }],
    deploy: [{}, {}, {}, failed(back("Backup fixture")), {}],
  });
  const dialog = await openServer(page);
  const change = async (choose: string, confirm: string, done: string) => {
    await dialog.getByRole("button", { name: choose }).click();
    await dialog.getByRole("button", { name: confirm }).click();
    await expect(dialog.getByText(done)).toBeVisible({ timeout: 30_000 });
  };
  const toServer = () => dialog.getByRole("button", { name: "Back to the server" }).click();
  await change("Use instead of REALITY: TLS", "Turn on and apply", "TLS is on, and the server uses it.");
  await toServer();
  await change("Turn on: XHTTP + TLS", "Turn on and apply", "XHTTP + TLS is on, and the server uses it.");
  await toServer();
  await change("Make default: XHTTP + TLS", "Make default and apply", "XHTTP + TLS is the default now.");
  await toServer();
  sent.length = 0;
  await change("Use instead of TLS: REALITY", "Turn on and apply", "Backup fixture works again as before");
  await dialog.getByRole("button", { name: "Take the change back" }).click();
  await expect(dialog.getByText("The connection methods are as before.", { exact: false })).toBeVisible({ timeout: 30_000 });
  expect(sent).toEqual([
    `server.profile.switch ${REALITY}`, "deploy", "server.profile.switch vless-tcp-tls-selfsni-web", "server.profile.switch vless-xhttp-tls",
  ]);
  await toServer();
  await expect(dialog.getByRole("listitem", { name: "XHTTP + TLS" }).getByText("Default", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("listitem", { name: "TLS", exact: true }).getByText("On", { exact: true })).toBeVisible();
  await change("Use instead of TLS: REALITY", "Turn on and apply", "REALITY is on, and the server uses it.");
});

test("a change that waits is part of the preview, and an unknown state promises nothing", async ({ page }) => {
  let known = true;
  await answers(page, {}, (items) => items.map((item) => ({ ...item, deploy: "pending", deployed: known
    ? { known, primaryProfile: "hysteria2", profiles: [on443("hysteria2")] } : { known, profiles: [] } })));
  const dialog = await openServer(page);
  await expect(dialog.getByText("Saved changes are not on the server yet.", { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Turn on: Encrypted XHTTP" }).click();
  await expect(dialog.getByText("Links with Hysteria2 stop working.")).toBeVisible();
  await expect(dialog.getByText("REALITY is turned on too: this was saved earlier.")).toBeVisible();
  await expect(dialog.getByText("keep working", { exact: false })).toHaveCount(0);
  await shot(page, "method-waiting");

  known = false;
  await openServer(page);
  await expect(dialog.getByText("Desk does not know which methods the server uses now.", { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Turn on: Encrypted XHTTP" }).click();
  await expect(dialog.getByText("links with any other method stop working", { exact: false })).toBeVisible();
  await expect(dialog.getByText("keep working", { exact: false })).toHaveCount(0);
});

test("plain XHTTP needs a link of its own, and a later release is named although an earlier one is needed already", async ({ page }) => {
  await answers(page, {}, (items) => items.map((item) => ({
    ...item, deployed: { known: false, profiles: [] },
    profileOptions: item.profileOptions!.map((option) => ({ ...option, needsRelease: option.name === "vless-xhttp-plain" ? "2.10.0" : "2.9.0" })),
  })));
  const dialog = await openServer(page);
  await dialog.getByRole("button", { name: "Turn on: Plain XHTTP" }).click();
  await expect(dialog.getByText("Subscriptions do not offer it", { exact: false })).toBeVisible();
  await expect(dialog.getByText("Apps with a subscription get", { exact: false })).toHaveCount(0);
  await expect(dialog.getByText("XrayKeeper before 2.10.0", { exact: false })).toBeVisible();
});

test("a closed port stops the change before the deploy", async ({ page }) => {
  const sent = await answers(page, {
    "server.profile.enable": [{ text: "port 13180/tcp is closed on the server: run `ufw allow 13180/tcp` there\n" }],
    deploy: [{}],
  });
  const dialog = await turnOnXhttp(page, "Encrypted XHTTP");
  await expect(dialog.getByText("Port 13180/tcp is closed on the server", { exact: false })).toBeVisible();
  await expect(dialog.getByText("ufw allow 13180/tcp")).toBeVisible();
  await shot(page, "method-port-closed");
  expect(sent).toEqual(["server.profile.enable vless-xhttp-vlessenc"]);
  await dialog.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(dialog.getByText("Encrypted XHTTP is on, and the server uses it.")).toBeVisible({ timeout: 30_000 });
});

test("a method that needs a newer Xray leads to the update, not to a certificate", async ({ page }) => {
  await answers(page, {}, (items) => items.map((item) => ({ ...item, profileOptions: item.profileOptions!.map((option) => option.name !== "hysteria2" ? option : {
    ...option, enable: [
      { code: "XRAY_TOO_OLD", params: { needs: "26.12.22", has: "26.6.27" }, blocks: true, text: "" },
      { code: "CERTIFICATE_NEEDED", blocks: false, text: "" },
    ],
  }) })));
  const card = (await openServer(page)).getByRole("listitem", { name: "Hysteria2" });
  await expect(card.getByText("Needs Xray 26.12.22 or later. This server uses 26.6.27.")).toBeVisible();
  await expect(card.getByRole("button")).toHaveText(["Update the server"]);
});

test("the other method on port 443 warns that present links stop", async ({ page }) => {
  await answers(page, {});
  const dialog = await openServer(page);
  await dialog.getByRole("button", { name: "Use instead of REALITY: TLS" }).click();
  await expect(dialog.getByText("Links with REALITY stop working.")).toBeVisible();
  await expect(dialog.getByText("New links use TLS.")).toBeVisible();
  await expect(dialog.getByText("Other people need a new link.", { exact: false })).toBeVisible();
  await shot(page, "method-replace");
});

test("all methods are checked at once, and one that fails does not hide the others", async ({ page }) => {
  const row = (profile: string, label: string, extra: object) => ({ profile, label, port: 443, network: "tcp", checked: true, success: true, duration_ms: 300, bytes: 1, ttfb_ms: 80, ...extra });
  await answers(page, {
    "user.probe": [
      { state: "running" },
      {
        state: "failed", code: "APPLY_UNVERIFIED",
        text: JSON.stringify({ server: "Backup fixture", profiles: [
          row("vless-reality-tcp-vision", "REALITY", { speed_mbps: 40.5 }),
          row("hysteria2", "Hysteria2", { network: "udp", success: false, error_code: "timeout" }),
          row("vless-xhttp-reality", "XHTTP + REALITY", { speed_mbps: 85.2, ttfb_ms: 120 }),
        ] }),
      },
    ],
  });
  const dialog = await openServer(page);
  const checks = dialog.getByRole("region", { name: "Which method works best from here?" });
  await expect(checks.getByLabel("Check as")).toHaveValue("");
  await expect(checks.getByRole("button", { name: "Check all methods" })).toBeDisabled();
  await checks.getByLabel("Check as").selectOption("bob");
  await expect(checks.getByText(/quota|traffic limit/i)).toBeVisible();
  await checks.getByRole("button", { name: "Check all methods" }).click();
  await expect(checks.getByText("Checking one method after another", { exact: false })).toBeVisible();
  await checks.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(checks.getByText("The check was stopped.")).toBeVisible();
  await checks.getByRole("button", { name: "Check all methods" }).click();
  await expect(checks.getByRole("rowheader")).toHaveText([/^XHTTP \+ REALITY/, /^REALITY/, /^Hysteria2/]);
  await expect(checks.getByRole("row").nth(1)).toContainText("85.2 Mbit/s");
  await expect(checks.getByRole("row").nth(3)).toContainText("Does not work");
  await expect(checks.getByText("look at its port in both firewalls", { exact: false })).toBeVisible();
  await checks.scrollIntoViewIfNeeded();
  await shot(page, "method-checks");
});

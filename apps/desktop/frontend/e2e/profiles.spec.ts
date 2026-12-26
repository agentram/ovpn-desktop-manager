import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ActionRequest, Job, Plan } from "../src/desk/api";

// The worker saves the changes. What needs a real server is answered here: the certificate, the
// deploy and the traffic of a check.
interface Answer {
  state?: string;
  code?: string;
  text?: string;
}

async function shot(page: Page, name: string) {
  if (process.env.XRAYKEEPER_DESK_SCREENSHOTS)
    await page.screenshot({ path: `${process.env.XRAYKEEPER_DESK_SCREENSHOTS}/${name}.png` });
}

/** Answers these actions in order, the last answer again and again, and returns every request of the page. */
async function answers(page: Page, prepared: Record<string, Answer[]>) {
  const sent: string[] = [];
  const jobs = new Map<string, { job: Job; text: string }>();
  const plans = new Map<string, { plan: Plan; answer: Answer }>();
  await page.route("**/wails/runtime", async (route) => {
    const call = route.request().postDataJSON()?.args;
    const at = new Date().toISOString();
    switch (call?.methodName) {
      case "main.DeskService.Servers": {
        // The fixture was never installed, and a change of such a server is only saved.
        const response = await route.fetch();
        const page = await response.json();
        return route.fulfill({ json: { ...page, items: page.items.map((item: object) => ({ ...item, deploy: "current" })) } });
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
        const { plan, answer: { state = "succeeded", code, text = "" } } = found;
        const job: Job = { id: plan.id, planId: plan.id, action: plan.action, title: plan.title, state, code, cancellable: state === "running", startedAt: at, finishedAt: state === "running" ? undefined : at, steps: [{ target: plan.targets[0], state, code }] };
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

async function openServer(page: Page) {
  await page.goto("/");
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
  await expect(checks.getByLabel("Check as")).toHaveValue("bob");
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

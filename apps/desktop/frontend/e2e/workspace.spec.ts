import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Job, Plan } from "../src/desk/api";

async function openServerWizard(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
  const servers = page.getByRole("navigation").getByRole("button", { name: "Servers", exact: true });
  await servers.click();
  await expect(servers).toHaveAttribute("aria-current", "page");
  await page.locator(".desk-heading-actions").getByRole("button", { name: /Add server/ }).click();
  return page.getByRole("dialog");
}

/** Every line on the setup map has the colour of the legend entry for its state. */
async function expectMapLinesFollowLegend(page: Page) {
  const map = page.getByRole("group", { name: "Setup" });
  const { legend, lines } = await map.evaluate((svg) => {
    const stroke = (element: Element) => getComputedStyle(element).stroke;
    const legend: Record<string, string> = {};
    for (const sample of svg.querySelectorAll(".desk-map-legend [data-tone]")) {
      legend[sample.getAttribute("data-tone")!] = stroke(sample.querySelector(".desk-map-line")!);
    }
    const lines = [...svg.querySelectorAll(".desk-map-line")]
      .filter((line) => !line.closest(".desk-map-legend"))
      .map((line) => ({
        tone: [...line.classList].find((name) => name in legend) ?? line.getAttribute("class")!,
        direct: line.classList.contains("direct"),
        stroke: stroke(line),
      }));
    return { legend, lines };
  });
  expect(Object.keys(legend).sort()).toEqual(["danger", "off", "ok", "warn"]);
  expect(new Set(Object.values(legend)).size, "legend colours are distinct").toBe(4);
  expect(lines.length).toBeGreaterThan(0);
  for (const line of lines) {
    expect(Object.keys(legend), `line state ${line.tone} is in the legend`).toContain(line.tone);
    expect(line.stroke, `${line.direct ? "direct" : "HA"} ${line.tone} line uses the legend colour`).toBe(legend[line.tone]);
  }
  return lines;
}

test("users can be found across inventory pages and access is disclosed only on request", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Users", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "expired-51", exact: true }),
  ).toBeVisible();
  await expect(page.locator("body")).not.toContainText("vless://");
  await page.getByRole("searchbox").fill("bob");
  await page.getByRole("button", { name: "bob", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "Share access", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("img", { name: "Scan to connect" }),
  ).toBeVisible({ timeout: 20000 });
  await expect(
    dialog.getByRole("textbox", { name: "Share access" }),
  ).toHaveValue(/^vless:\/\//);
  await dialog
    .getByRole("button", { name: "Close", exact: true })
    .last()
    .click();
  await expect(page.locator("body")).not.toContainText("vless://");
});

test("creating access reviews every enabled server before any write", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Add user", exact: false })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: "User", exact: true })
    .fill("new-user");
  await dialog.getByRole("button", { name: "Review changes" }).click();
  await expect(
    dialog.getByText("Primary fixture", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByText("Backup fixture", { exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(
    dialog.getByRole("textbox", { name: "User", exact: true }),
  ).toHaveValue("new-user");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Users", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "new-user", exact: true }),
  ).toHaveCount(0);
});

test("server details execute the existing profile action with its positional server argument", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Servers", exact: true })
    .click();
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Primary fixture", exact: true }),
    })
    .click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "More actions", exact: true })
    .click();
  await dialog
    .getByRole("searchbox", { name: "Find an action" })
    .fill("server.profile.list");
  await dialog
    .locator(".desk-action-list")
    .getByRole("button", { name: "Connection methods", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Completed", exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await expect(dialog.locator("pre")).toContainText("tls");
});

test("three languages, light theme, small window and enlarged text remain usable", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: false }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Appearance").selectOption("light");
  await dialog.getByLabel("Language").selectOption("zh");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh");
  await dialog.getByLabel("语言").selectOption("ru");
  await dialog.getByLabel("Язык").selectOption("en");
  await dialog
    .getByRole("button", { name: "Close", exact: true })
    .last()
    .click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.setViewportSize({ width: 960, height: 720 });
  await page.addStyleTag({ content: "html{font-size:24px}" });
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Users", exact: true })
    .click();
  await expect(page.getByRole("searchbox")).toBeVisible();
  await page.getByRole("searchbox").fill("alice");
  await page.getByRole("button", { name: "alice", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page
      .getByRole("dialog")
      .getByRole("heading", { name: "alice", exact: true }),
  ).toBeVisible();
});

test("a stale reviewed change fails before backup or remote writes", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Add user", exact: false })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: "User", exact: true })
    .fill("stale-user");
  await dialog.getByRole("button", { name: "Review changes" }).click();
  const apply = dialog.getByRole("button", { name: "Apply changes" });
  await expect(apply).toBeEnabled();
  expect((await request.post("/fixture/disable-alice")).status()).toBe(204);
  await apply.click();
  await expect(
    dialog.getByText(
      "The configuration changed. Review a new plan before applying.",
    ),
  ).toBeVisible({ timeout: 15000 });
  await dialog.getByText("Details", { exact: true }).click();
  await expect(
    dialog.locator("code").filter({ hasText: "STALE_PLAN" }),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: "Close", exact: true })
    .last()
    .click();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Activity", exact: true })
    .click();
  await expect(
    page
      .getByRole("row")
      .filter({ hasText: "Add user" })
      .getByText("Failed", { exact: true }),
  ).toBeVisible();
});

test("automatic checks discover eligible assignments without reporting probes as connected users", async ({
  page,
}) => {
  // A failed check is reported only after its repeat 30 seconds later.
  test.setTimeout(120_000);
  await page.goto("/");
  await page
    .getByRole("button", { name: "Enable automatic checks", exact: true })
    .click();
  await expect(
    page.getByText("Automatic checks are running", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Users", exact: true })
    .click();
  await page.getByRole("searchbox").fill("bob");
  await page.getByRole("button", { name: "bob", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("table").getByText("REALITY", { exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await expect(
    dialog.getByRole("table").getByText("Connection failed", { exact: true }),
  ).toHaveCount(0);
  await expect(
    dialog.getByRole("table").getByText("Connection failed", { exact: true }),
  ).toBeVisible({ timeout: 80000 });
  await expect(dialog.getByText("Connected now", { exact: true })).toHaveCount(
    0,
  );
  await dialog
    .getByRole("button", { name: "Close", exact: true })
    .last()
    .click();
  await page
    .getByRole("button", { name: "Pause automatic checks", exact: true })
    .click();
  await expect(
    page.getByText("Automatic checks are paused", { exact: true }).first(),
  ).toBeVisible();
});

test("linked design screens expose the main user journey", async ({ page }) => {
  await page.goto("/");
  const version = process.env.XRAYKEEPER_DESK_EXPECTED_VERSION ?? "dev";
  await expect(page.getByText(`XrayKeeper Desk ${version}`, { exact: true }).first()).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: "Access is not being checked" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  const capture = async (name: string) => {
    if (process.env.XRAYKEEPER_DESK_SCREENSHOTS)
      await page.screenshot({
        path: `${process.env.XRAYKEEPER_DESK_SCREENSHOTS}/${name}.png`,
        fullPage: true,
      });
  };
  await capture("overview");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Users", exact: true })
    .click();
  await page.getByRole("searchbox").fill("bob");
  await capture("users");
  await page
    .getByRole("button", { name: "Create and share", exact: false })
    .first()
    .click();
  await capture("add-user");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Servers", exact: true })
    .click();
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Primary fixture", exact: true }),
    })
    .click();
  await capture("server");
});

test("connection checks offer only eligible users assigned to the selected server", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: false }).click();
  await page.getByRole("dialog").getByText("Advanced settings", { exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Search actions", exact: true }).click();
  const palette = page.getByRole("dialog", { name: "Search screens and actions" });
  await palette.getByRole("combobox").fill("user.probe");
  await palette.getByRole("option", { name: /Check now/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "Server", exact: true })
    .selectOption({ label: "Backup fixture" });
  const users = dialog.getByRole("combobox", { name: "User", exact: true });
  await expect(users.locator('option:not([value=""])')).toHaveText(["bob"]);
  await users.selectOption("bob");
  await dialog
    .getByRole("combobox", { name: "Server", exact: true })
    .selectOption({ label: "Primary fixture" });
  await expect(users).toHaveValue("");
  await expect(users.locator('option:not([value=""])')).toHaveCount(0);
});

test("user actions stay compact and searchable without unrelated controls", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Users", exact: true })
    .click();
  await page.getByRole("searchbox").fill("bob");
  await page.getByRole("button", { name: "bob", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".desk-detail-actions > button")).toHaveCount(3);
  await expect(
    dialog.getByRole("button", { name: "Change traffic limit", exact: true }),
  ).toHaveCount(0);
  await dialog
    .getByRole("button", { name: "More actions", exact: true })
    .click();
  await dialog
    .getByRole("searchbox", { name: "Find an action" })
    .fill("user.quota-set");
  await expect(dialog.locator(".desk-action-list > button")).toHaveCount(1);
  await dialog
    .getByRole("button", { name: "Change traffic limit", exact: true })
    .click();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("heading", { name: "Change traffic limit", exact: true }),
  ).toBeVisible();
});

test("managed subscription creation reviews the servers before publishing", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Users", exact: true }).click();
  const create = page.getByRole("button", { name: "Create subscription" });
  test.skip(await create.count() === 0, "The paired worker predates managed subscriptions");
  await create.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("combobox", { name: "Delivery method" })).toHaveValue("code");
  await dialog.getByRole("textbox", { name: "User", exact: true }).fill("subscription-pilot");
  // The address defaults to a delivery server, so it is an advanced setting.
  await dialog.getByText("Advanced settings", { exact: true }).click();
  await dialog.getByRole("textbox", { name: "HTTPS profile service address", exact: true }).fill("https://subscriptions.example.test");
  await dialog.getByRole("button", { name: "Review changes", exact: true }).click();
  await expect(dialog.getByText("Publish subscription", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Primary fixture", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Backup fixture", { exact: true })).toBeVisible();
});

test("subscription Resume clears old errors and shows the result of the latest attempt", async ({ page }) => {
  const plan: Plan = {
    id: "fixture-subscription-job",
    action: "user.subscription.create",
    title: "Create subscription",
    digest: "fixture-digest",
    targets: [{ id: "node-1", name: "Primary fixture" }, { id: "workspace", name: "Publish subscription" }],
    destructive: false,
    mutation: true,
    createdAt: "2026-01-01T00:00:00Z",
  };
  let job: Job | undefined;
  let resumes = 0;
  const result = "fixture-setup-code";
  await page.route("**/wails/runtime", async (route) => {
    const call = route.request().postDataJSON()?.args;
    switch (call?.methodName) {
      case "main.DeskService.OperationPlan":
        await route.fulfill({ json: plan });
        return;
      case "main.DeskService.OperationStart":
        job = {
          id: plan.id, planId: plan.id, action: plan.action, title: plan.title,
          state: "partial", code: "APPLY_UNVERIFIED", startedAt: plan.createdAt,
          finishedAt: "2026-01-01T00:00:01Z",
          steps: plan.targets.map((target, index) => ({ target, state: index === 0 ? "succeeded" : "failed" })),
        };
        await route.fulfill({ json: job });
        return;
      case "main.DeskService.OperationList":
        await route.fulfill({ json: job ? [job] : [] });
        return;
      case "main.DeskService.OperationResult":
        await route.fulfill({ json: job?.state === "succeeded" ? { content: result } : {} });
        return;
      case "main.DeskService.OperationResume":
        expect(call.args).toEqual([plan.id, false]);
        resumes++;
        if (resumes === 1) {
          await route.fulfill({ status: 400, json: { kind: "RuntimeError", message: "WORKSPACE_BUSY" } });
          return;
        }
        if (!job) throw new Error("No operation to resume");
        job = {
          ...job,
          // The worker can keep the previous error code on a resumed success.
          code: "DELIVERY_UNAVAILABLE",
          finishedAt: resumes === 2 ? "2026-01-01T00:00:02Z" : "2026-01-01T00:00:03Z",
          state: resumes === 2 ? "partial" : "succeeded",
          steps: job.steps.map((step) => ({ ...step, state: resumes === 3 ? "succeeded" : step.state })),
        };
        await route.fulfill({ json: job });
        return;
      default:
        await route.continue();
    }
  });

  await page.goto("/");
  const navigation = page.getByRole("navigation");
  await navigation.getByRole("button", { name: "Users", exact: true }).click();
  await page.getByRole("button", { name: "Create subscription" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "User", exact: true }).fill("subscription-pilot");
  // The address defaults to a delivery server, so it is an advanced setting.
  await dialog.getByText("Advanced settings", { exact: true }).click();
  await dialog.getByRole("textbox", { name: "HTTPS profile service address", exact: true }).fill("https://subscriptions.example.test");
  await dialog.getByRole("button", { name: "Review changes", exact: true }).click();
  await dialog.getByRole("button", { name: "Apply changes", exact: true }).click();
  const resume = dialog.getByRole("button", { name: "Continue after checking state" });
  await expect(dialog.getByRole("heading", { name: "Completed on some servers" })).toBeVisible();

  await resume.click();
  await expect(dialog.getByRole("alert")).toContainText("Another change is running");
  await resume.click();
  await expect(dialog.getByText("Profile delivery is unavailable over HTTPS.", { exact: false })).toBeVisible();
  await expect(dialog.getByRole("alert")).toHaveCount(0);

  await resume.click();
  await expect(dialog.getByRole("heading", { name: "Completed", exact: true })).toBeVisible();
  await expect(dialog.getByText("Profile delivery is unavailable over HTTPS.", { exact: false })).toHaveCount(0);
  await expect(dialog.getByRole("textbox", { name: "Share access" })).toHaveValue(result);

  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
  await navigation.getByRole("button", { name: "Activity", exact: true }).click();
  const historical = page.getByRole("row").filter({ hasText: "Create subscription" });
  await historical.getByText("Details", { exact: true }).click();
  await expect(historical.getByText("DELIVERY_UNAVAILABLE", { exact: true })).toBeVisible();
});

test("setup code asks for a delivery URL without sign-in settings", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Users", exact: true }).click();
  await page.getByRole("searchbox").fill("bob");
  await page.getByRole("button", { name: "bob", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "More actions", exact: true }).click();
  await dialog.getByRole("searchbox", { name: "Find an action" }).fill("user.invite");
  await dialog.getByRole("button", { name: "Create setup code", exact: true }).click();
  await expect(dialog.getByLabel("HTTPS profile service address")).toBeVisible();
  await expect(dialog.getByLabel(/recipient.*email/i)).toHaveCount(0);
});

test("entry-server setup requires an eligible backend and explains its failure boundary", async ({
  page,
}) => {
  const dialog = await openServerWizard(page);
  await dialog
    .getByRole("combobox", { name: "Connection type", exact: true })
    .selectOption("proxy");
  await expect(
    dialog.getByRole("button", { name: "Continue", exact: true }),
  ).toBeDisabled();
  await expect(dialog.getByRole("checkbox")).toHaveCount(1);
  await dialog
    .getByRole("checkbox", { name: "Backup fixture", exact: true })
    .check();
  await expect(
    dialog.getByRole("button", { name: "Continue", exact: true }),
  ).toBeEnabled();
  await expect(dialog.getByText(/single point of failure/)).toBeVisible();
});

test("missing user telemetry does not hide the workspace", async ({ page }) => {
  await page.route("**/wails/runtime", async (route) => {
    const request = route.request().postDataJSON();
    if (request?.args?.methodName !== "main.DeskService.DeskSnapshot") {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const snapshot = await response.json();
    snapshot.enabled = true;
    snapshot.running = true;
    snapshot.checked = 0;
    snapshot.total = 1;
    snapshot.servers.push({ serverId: "no-user-samples", state: "unknown", users: null });
    await route.fulfill({ response, json: snapshot });
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
  await expect(page.getByText("Connections checked 0 / 1", { exact: true })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Servers", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Primary fixture", exact: true })).toBeVisible();
});

test("HA topology reviews backend-first application without writing to any server", async ({
  page,
  request,
}) => {
  expect((await request.post("/fixture/add-ha")).status()).toBe(204);
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Servers", exact: true })
    .click();
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Entry fixture", exact: true }),
    })
    .click();
  let dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("region", { name: "High availability" }),
  ).toBeVisible();
  await expect(dialog.locator(".desk-ha-backend")).toHaveCount(2);
  await expect(dialog.getByText(/single point of failure/)).toBeVisible();
  await expect(
    dialog.getByText("Backend status is not available", { exact: true }),
  ).toBeVisible();
  if (process.env.XRAYKEEPER_DESK_SCREENSHOTS)
    await page.screenshot({
      path: `${process.env.XRAYKEEPER_DESK_SCREENSHOTS}/ha-topology.png`,
      fullPage: true,
    });
  await dialog
    .getByRole("button", { name: "Apply HA configuration", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "Review changes", exact: true })
    .click();
  await expect(dialog.locator(".desk-targets li")).toHaveText([
    "Primary fixture",
    "Backup fixture",
    "Entry fixture",
  ]);
  await expect(dialog.getByText(/A failed step stops/)).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Apply changes", exact: true }),
  ).toBeEnabled();
});

test("translated action menus wrap long labels and remain keyboard accessible", async ({
  page,
}) => {
  const translations = [
    {
      lang: "en",
      users: "Users",
      more: "More actions",
      search: "Find an action",
    },
    {
      lang: "ru",
      users: "Пользователи",
      more: "Ещё",
      search: "Найти действие",
    },
    { lang: "zh", users: "用户", more: "更多操作", search: "搜索操作" },
  ];
  await page.goto("/");
  for (const copy of translations) {
    await page.locator(".desk-sidebar button").last().click();
    await page
      .getByRole("dialog")
      .getByRole("combobox")
      .first()
      .selectOption(copy.lang);
    await expect(page.locator("html")).toHaveAttribute("lang", copy.lang);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.setViewportSize({ width: 960, height: 820 });
    await page.addStyleTag({
      content:
        ".desk-action-list button,.desk-action-categories button{font-size:20px}",
    });
    await page
      .getByRole("navigation")
      .getByRole("button", { name: copy.users, exact: true })
      .click();
    await page.getByRole("searchbox").fill("bob");
    await page.getByRole("button", { name: "bob", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: copy.more, exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(
      dialog.getByRole("searchbox", { name: copy.search }),
    ).toBeVisible();
    await expect(dialog.locator(".desk-action-list > button")).not.toHaveCount(
      0,
    );
    expect(
      await dialog
        .locator(".desk-action-list > button")
        .evaluateAll((buttons) =>
          buttons.every((button) => button.scrollWidth <= button.clientWidth),
        ),
    ).toBe(true);
    if (copy.lang === "ru" && process.env.XRAYKEEPER_DESK_SCREENSHOTS)
      await page.screenshot({
        path: `${process.env.XRAYKEEPER_DESK_SCREENSHOTS}/user-menu-ru.png`,
        fullPage: true,
      });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
});

test("server setup recovers from a rejected SSH key without registering the node again", async ({
  page, request,
}) => {
  const ssh = await (await request.get("/fixture/ssh")).json();
  let registrations = 0;
  page.on("request", (sent) => {
    const body = sent.postData() ?? "";
    if (body.includes("main.DeskService.OperationPlan") && /server\.add\\?"/.test(body)) registrations++;
  });
  const dialog = await openServerWizard(page);
  await dialog.getByLabel("Name", { exact: true }).fill("SSH recovery fixture");
  await dialog.getByLabel("Server address", { exact: true }).fill("127.0.0.1");
  await dialog.getByRole("textbox", { name: /^Connection domain/ }).fill("ssh-recovery.example.test");
  await dialog.getByLabel("SSH username", { exact: true }).fill("operator");
  await dialog.getByLabel("SSH key file", { exact: true }).fill(ssh.wrong);
  await dialog.getByText("Advanced settings", { exact: true }).click();
  await dialog.getByLabel("SSH port", { exact: true }).fill(String(ssh.port));
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await dialog.getByRole("button", { name: "Trust this key and install" }).click();
  await expect(dialog.getByRole("alert")).toContainText(/SSH access failed/i, { timeout: 20000 });
  await expect(dialog.getByRole("button", { name: "Install XrayKeeper", exact: true })).toBeDisabled();
  await dialog.getByLabel("SSH key file", { exact: true }).fill(ssh.identity);
  await dialog.getByRole("button", { name: "Retry", exact: true }).click();
  // The key works now. The synthetic host is no server for XrayKeeper: the wizard
  // lists why and does not offer the installation.
  await expect(dialog.getByRole("region", { name: "Fix these points and try again" })).toBeVisible({ timeout: 20000 });
  await expect(dialog.getByRole("button", { name: "Install XrayKeeper", exact: true })).toBeDisabled();
  expect(registrations).toBe(1);

  // Leave the next request pending to exercise the busy wizard footer
  // without deploying services on the synthetic SSH host.
  let release: () => void = () => {};
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/wails/runtime", async (route) => {
    if (route.request().postDataJSON()?.args?.methodName === "main.DeskService.OperationStart") {
      await pending;
      await route.abort();
    } else {
      await route.continue();
    }
  });
  try {
    await dialog.getByRole("button", { name: "Retry", exact: true }).click();
    await dialog.getByRole("button", { name: "Activity", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("navigation").getByRole("button", { name: "Activity" })).toHaveAttribute("aria-current", "page");
  } finally {
    release();
  }
});

test("a password opens a new server once and is not part of any operation", async ({ page, request }) => {
  const ssh = await (await request.get("/fixture/ssh")).json();
  const secret = "one-time-password";
  let access: { password?: string; fingerprint?: string } = {};
  const tried: string[] = [];
  const leaks: string[] = [];
  await page.route("**/wails/runtime", async (route) => {
    const body = route.request().postData() ?? "";
    const call = JSON.parse(body || "{}")?.args;
    if (call?.methodName === "main.DeskService.InstallAccess") {
      access = call.args[0];
      tried.push(call.args[0].password);
      if (call.args[0].password !== secret) {
        await route.fulfill({ status: 400, json: { kind: "RuntimeError", message: "SSH_PASSWORD_REFUSED" } });
        return;
      }
      await route.fulfill({ json: { identity: ssh.identity } });
      return;
    }
    if (body.includes(secret)) leaks.push(call?.methodName);
    await route.continue();
  });
  const dialog = await openServerWizard(page);
  await dialog.getByLabel("Name", { exact: true }).fill("Password fixture");
  await dialog.getByLabel("Server address", { exact: true }).fill("127.0.0.1");
  await dialog.getByLabel("SSH username", { exact: true }).fill("operator");
  await dialog.getByRole("combobox", { name: /^How do you log in to this server/ }).selectOption("password");
  await dialog.getByLabel(/^Password/).fill("mistyped");
  await dialog.getByText("Advanced settings", { exact: true }).click();
  await dialog.getByLabel("SSH port", { exact: true }).fill(String(ssh.port));
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await dialog.getByRole("button", { name: "Trust this key and install" }).click();
  // A refused password is asked for again and never sent a second time.
  await expect(dialog.getByRole("alert")).toContainText("The server refused the password", { timeout: 20000 });
  await expect(dialog.getByRole("button", { name: "Trust this key and install" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Back", exact: true })).toBeVisible();
  await dialog.getByLabel(/^Password/).fill(secret);
  await dialog.getByRole("button", { name: "Trust this key and install" }).click();
  await expect(dialog.getByLabel("SSH key file", { exact: true })).toBeVisible({ timeout: 20000 });
  expect(tried).toEqual(["mistyped", secret]);
  // The synthetic host is no server that XrayKeeper can be installed on: the check says why.
  await expect(dialog.getByRole("alert")).toBeVisible({ timeout: 20000 });
  expect(access.password).toBe(secret);
  expect(access.fingerprint).toMatch(/^SHA256:/);
  expect(leaks).toEqual([]);
  await expect(dialog.getByLabel("SSH key file", { exact: true })).toHaveValue(ssh.identity);
});

test("a history failure cannot hide live server data and can be retried from Activity", async ({ page }) => {
  let historyAvailable = false;
  let telemetryAvailable = true;
  const checkedAt = new Date().toISOString();
  await page.route("**/wails/runtime", async (route) => {
    const method = route.request().postDataJSON()?.args?.methodName;
    if (method === "main.DeskService.ObserverStatus" && !historyAvailable) {
      await route.fulfill({ status: 400, json: { kind: "RuntimeError", message: "WORKER_UNAVAILABLE" } });
      return;
    }
    if (method === "main.DeskService.DeskSnapshot") {
      await route.fulfill(telemetryAvailable ? {
        json: {
          enabled: true, running: true,
          servers: [{ serverId: "node-1", state: "online", checkedAt, users: [] }],
          routes: [], total: 3, checked: 2, active: 1,
        },
      } : { status: 400, json: { kind: "RuntimeError", message: "WORKER_UNAVAILABLE" } });
      return;
    }
    await route.continue();
  });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Quick actions" })).toBeVisible();
  await expect(page.getByText("Connections checked 2 / 3")).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Activity", exact: true }).click();
  const error = page.getByRole("status").filter({ hasText: "Could not refresh diagnostic history." });
  await expect(error).toBeVisible();
  historyAvailable = true;
  await error.getByRole("button", { name: "Retry now" }).click();
  await expect(error).toHaveCount(0);
  await expect(page.getByText("Connections checked 2 / 3")).toBeVisible();

  await page.getByRole("navigation").getByRole("button", { name: "Servers", exact: true }).click();
  await page.getByRole("button").filter({ has: page.getByRole("heading", { name: "Primary fixture", exact: true }) }).click();
  const dialog = page.getByRole("dialog");
  const timestamp = dialog.getByText(/Last service check/);
  await expect(timestamp).toBeVisible();
  const received = await timestamp.textContent();
  telemetryAvailable = false;
  await dialog.getByRole("button", { name: "Retry now", exact: true }).click();
  await expect(timestamp).toHaveText(`${received?.trim()} · Stale`);
  await expect(dialog.getByText("Agent can reach the Xray API", { exact: true })).toHaveCount(0);
});

test("opening Activity preserves in-flight progress and shows a failed diagnostic report", async ({ page }) => {
  const target = { id: "node-1", name: "Primary fixture" };
  const plan: Plan = {
    id: "fixture-doctor",
    action: "doctor",
    title: "Run server diagnostics",
    digest: "fixture-digest",
    targets: [target],
    mutation: false,
    destructive: false,
    createdAt: "2026-01-01T00:00:00Z",
  };
  let job: Job | undefined;
  await page.route("**/wails/runtime", async (route) => {
    const call = route.request().postDataJSON()?.args;
    switch (call?.methodName) {
      case "main.DeskService.OperationPlan":
        expect(call.args[0].arguments).toEqual([target.name]);
        expect(call.args[0].values.json).toBe("true");
        await route.fulfill({ json: plan });
        return;
      case "main.DeskService.OperationStart":
        job = {
          id: plan.id, planId: plan.id, action: plan.action, title: plan.title,
          state: "running", startedAt: plan.createdAt, steps: [{ target, state: "applying" }],
        };
        await route.fulfill({ json: job });
        return;
      case "main.DeskService.OperationList":
        await route.fulfill({ json: job ? [job] : [] });
        return;
      case "main.DeskService.OperationResult":
        await route.fulfill({ json: { text: JSON.stringify({ checks: [{ name: "Agent health", status: "fail", message: "API unreachable" }] }) } });
        return;
      default:
        await route.continue();
    }
  });
  await page.goto("/");
  await page.getByRole("region", { name: "Quick actions" }).getByRole("button", { name: "Run server diagnostics" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("xraykeeper doctor <server> --json=true", { exact: true })).toBeVisible();
  await dialog.getByText("CLI command and help", { exact: true }).click();
  await expect(dialog.getByText("xraykeeper doctor --help", { exact: true })).toBeVisible();
  await dialog.getByRole("combobox", { name: "Server", exact: true }).selectOption({ label: target.name });
  await expect(dialog.getByText("xraykeeper doctor 'Primary fixture' --json=true", { exact: true })).toBeVisible();
  await dialog.locator("button[type=submit]").click();
  // A single-step operation still shows where it is: the bar is half full while its command runs.
  await expect(dialog.getByRole("progressbar")).toHaveAttribute("value", "0.5");
  await expect(dialog.locator(".desk-progress-summary strong")).toHaveText("Primary fixture: Running command");
  await dialog.getByRole("button", { name: "View activity", exact: true }).click();
  const chip = page.getByRole("button", { name: /^Operations in progress: / });
  await expect(chip).toBeVisible();
  if (!job) throw new Error("No operation started");
  job = { ...job, state: "failed", code: "APPLY_UNVERIFIED", finishedAt: "2026-01-01T00:00:01Z", steps: [{ target, state: "recovery_required" }] };
  // Its panel is closed, so its end is reported as a notification.
  await expect(page.locator(".desk-toast")).toContainText("Failed");
  await expect(chip).toHaveCount(0);
  await page.getByRole("button", { name: "View result", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("row", { name: "Agent health Failed API unreachable" })).toBeVisible();
});

test("failed VPN connection output is readable and a retry replaces it", async ({ page }) => {
  const target = { id: "node-2", name: "Backup fixture" };
  const plan: Plan = {
    id: "fixture-probe",
    action: "user.probe",
    title: "Check connection",
    digest: "fixture-digest",
    targets: [target],
    mutation: false,
    destructive: false,
    createdAt: "2026-01-01T00:00:00Z",
  };
  let job: Job | undefined;
  await page.route("**/wails/runtime", async (route) => {
    const call = route.request().postDataJSON()?.args;
    switch (call?.methodName) {
      case "main.DeskService.OperationPlan":
        expect(call.args[0].action).toBe("user.probe");
        expect(call.args[0].values).toMatchObject({ server: target.name, username: "bob" });
        await route.fulfill({ json: plan });
        return;
      case "main.DeskService.OperationStart":
        job = {
          id: plan.id, planId: plan.id, action: plan.action, title: plan.title,
          state: "failed", code: "APPLY_UNVERIFIED", startedAt: plan.createdAt,
          finishedAt: "2026-01-01T00:00:01Z",
          steps: [{ target, state: "recovery_required" }],
        };
        await route.fulfill({ json: job });
        return;
      case "main.DeskService.OperationResume":
        expect(call.args).toEqual([plan.id, false]);
        if (!job) throw new Error("Expected an earlier connection check");
        job = {
          ...job,
          state: "succeeded",
          finishedAt: "2026-01-01T00:00:02Z",
          steps: [{ target, state: "succeeded" }],
        };
        await route.fulfill({ json: job });
        return;
      case "main.DeskService.OperationList":
        await route.fulfill({ json: job ? [job] : [] });
        return;
      case "main.DeskService.OperationResult":
        await route.fulfill({ json: {
          text: job?.state === "failed" ? "traffic probe failed: TLS_FAILED (103 ms)" : "traffic probe passed: HTTP 200, 10 bytes, 100 ms (TTFB 85 ms)",
        } });
        return;
      default:
        await route.continue();
    }
  });
  await page.goto("/");
  await page.getByRole("region", { name: "Quick actions" }).getByRole("button", { name: "Check VPN connection" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Server", exact: true }).selectOption({ label: target.name });
  await dialog.getByRole("combobox", { name: "User", exact: true }).selectOption("bob");
  await dialog.locator("button[type=submit]").click();
  await expect(dialog.getByText("traffic probe failed: TLS_FAILED (103 ms)", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Run again", exact: true }).click();
  await expect(dialog.getByText(/traffic probe passed: HTTP 200/)).toBeVisible();
  await expect(dialog.getByText(/TLS_FAILED/)).toHaveCount(0);
});

async function openPrimaryServer(page: Page) {
  await page.getByRole("navigation").getByRole("button", { name: "Servers", exact: true }).click();
  await page.getByRole("button").filter({ has: page.getByRole("heading", { name: "Primary fixture", exact: true }) }).click();
  return page.getByRole("dialog");
}

test("profile output uses a native table and preserves box drawing at narrow widths", async ({ page }) => {
  await page.setViewportSize({ width: 490, height: 780 });
  const target = { id: "node-1", name: "Primary fixture" };
  const plan: Plan = {
    id: "fixture-profiles", action: "server.profile.list", title: "Connection methods",
    digest: "fixture-digest", targets: [target], mutation: false, destructive: false,
    createdAt: "2026-01-01T00:00:00Z",
  };
  const box = `╭${"─".repeat(134)}╮\n│ vless-tcp-tls-selfsni-web ${" ".repeat(105)}│\n╰${"─".repeat(134)}╯`;
  const profiles = [{
    name: "vless-tcp-tls-selfsni-web", status: "camouflage", port: 443, enabled: true, primary: true,
    description: "VLESS over TCP/TLS with HTTPS fallback to an internal web service.",
  }];
  let job: Job | undefined;
  let structured = true;
  await page.route("**/wails/runtime", async (route) => {
    const call = route.request().postDataJSON()?.args;
    switch (call?.methodName) {
      case "main.DeskService.OperationPlan":
        expect(call.args[0].arguments).toEqual([target.name]);
        await route.fulfill({ json: plan });
        return;
      case "main.DeskService.OperationStart":
        job = {
          id: plan.id, planId: plan.id, action: plan.action, title: plan.title, state: "succeeded",
          startedAt: plan.createdAt, finishedAt: "2026-01-01T00:00:01Z",
          steps: [{ target, state: "succeeded" }],
        };
        await route.fulfill({ json: job });
        return;
      case "main.DeskService.OperationList":
        await route.fulfill({ json: job ? [job] : [] });
        return;
      case "main.DeskService.OperationResult":
        await route.fulfill({ json: { text: box, ...(structured ? { data: { profiles } } : {}) } });
        return;
      default:
        await route.continue();
    }
  });
  await page.goto("/");
  const openProfileList = async () => {
    let dialog = await openPrimaryServer(page);
    await dialog.getByRole("button", { name: "More actions", exact: true }).click();
    await dialog.getByRole("searchbox").fill("server.profile.list");
    await dialog.getByRole("button", { name: "Connection methods", exact: true }).click();
    dialog = page.getByRole("dialog");
    return dialog;
  };
  const dialog = await openProfileList();
  await expect(dialog.getByText("xraykeeper server profile list 'Primary fixture'", { exact: true })).toBeVisible();
  const table = dialog.getByRole("table", { name: "Configured profiles" });
  await expect(table.getByRole("row").filter({ hasText: "vless-tcp-tls-selfsni-web" })).toContainText("Primary");
  await expect(table.getByRole("columnheader", { name: "Port" })).toBeVisible();
  await expect(dialog.locator("pre")).toBeHidden();
  const layout = await table.evaluate((element) => ({
    tableFits: element.getBoundingClientRect().right <= element.closest("dialog")!.getBoundingClientRect().right,
    dialogFits: element.closest("dialog")!.scrollWidth <= element.closest("dialog")!.clientWidth,
  }));
  expect(layout).toEqual({ tableFits: true, dialogFits: true });
  await dialog.screenshot({ path: test.info().outputPath("narrow-configured-profiles.png") });
  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();

  structured = false;
  await openProfileList();
  const fallback = dialog.locator("pre");
  await expect(fallback).toHaveText(box);
  await expect(dialog.getByRole("checkbox", { name: "Wrap lines" })).not.toBeChecked();
  await expect(fallback).toHaveCSS("white-space", "pre");
  const { contained, horizontalScroll } = await fallback.evaluate((element) => ({
    contained: element.getBoundingClientRect().right <= element.closest("dialog")!.getBoundingClientRect().right,
    horizontalScroll: element.scrollWidth > element.clientWidth,
  }));
  expect(contained).toBe(true);
  expect(horizontalScroll).toBe(true);
});

test("maintenance reviews a local Xray setting and a separate remote deploy without applying either", async ({ page }) => {
  const target = { id: "node-1", name: "Primary fixture" };
  const reviewed: { action: string; arguments: string[] }[] = [];
  let started = 0;
  await page.route("**/wails/runtime", async (route) => {
    const call = route.request().postDataJSON()?.args;
    if (call?.methodName === "main.DeskService.OperationPlan") {
      const request = call.args[0];
      reviewed.push({ action: request.action, arguments: request.arguments });
      await route.fulfill({ json: {
        id: request.action, action: request.action, title: request.action, digest: "fixture-digest",
        targets: request.action === "deploy" ? [{ ...target, xrayImage: "ghcr.io/xtls/xray-core:26.7.28" }] : [target],
        mutation: true, destructive: false, createdAt: "2026-01-01T00:00:00Z",
      } satisfies Plan });
      return;
    }
    if (call?.methodName === "main.DeskService.OperationStart") {
      started++;
      await route.abort();
      return;
    }
    await route.continue();
  });
  await page.goto("/");
  let dialog = await openPrimaryServer(page);
  await dialog.getByRole("button", { name: "Change desired Xray version", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "version", exact: true }).fill("26.7.28");
  await expect(dialog.getByText("xraykeeper server set-xray-version 'Primary fixture' 26.7.28", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Separate next operation", { exact: true })).toBeVisible();
  await expect(dialog.getByText("xraykeeper deploy 'Primary fixture'", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Review changes", exact: true }).click();
  await expect(dialog.getByText("Back up the local workspace.", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Save desired version", exact: true })).toBeEnabled();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();

  dialog = await openPrimaryServer(page);
  await dialog.getByRole("button", { name: "Deploy XrayKeeper release and configuration", exact: true }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByText("xraykeeper deploy 'Primary fixture'", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/Matched XrayKeeper worker/)).toBeVisible();
  await dialog.getByRole("button", { name: "Review changes", exact: true }).click();
  await expect(dialog.getByText("ghcr.io/xtls/xray-core:26.7.28", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/26\.4\.1/)).toHaveCount(0);
  await expect(dialog.getByText("Create and verify backups.", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Check that the agent can reach the Xray API.", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Apply changes", exact: true })).toBeEnabled();
  expect(reviewed).toEqual([
    { action: "server.set-xray-version", arguments: [target.name, "26.7.28"] },
    { action: "deploy", arguments: [target.name] },
  ]);
  expect(started).toBe(0);
});

test("the command palette opens screens and actions from the keyboard", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Search/ })).toBeEnabled();
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Search screens and actions" });
  await expect(palette).toBeVisible();
  await palette.getByRole("combobox").fill("serv");
  await expect(palette.getByRole("option").first()).toContainText("Servers");
  await page.keyboard.press("Enter");
  await expect(palette).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "Servers" })).toBeVisible();

  await page.getByRole("button", { name: /^Search/ }).click();
  await palette.getByRole("combobox").fill("user.probe");
  await palette.getByRole("option", { name: /Check now/ }).click();
  await expect(palette).toBeHidden();
  await expect(
    page.getByRole("dialog").getByRole("combobox", { name: "Server", exact: true }),
  ).toBeVisible();
});

test("the overview answers whether access works and maps the setup", async ({ page }) => {
  await page.goto("/");
  const verdict = page.getByRole("heading", { level: 1 });
  await expect(verdict).toHaveText("Access is not being checked");
  await expect(page.getByText(/^Turn on automatic checks to see whether access works\./)).toBeVisible();
  const usage = page.getByRole("region", { name: "Usage by connection method" });
  await expect(usage).toContainText("Turn on automatic checks to see today's usage by connection method.");
  const map = page.getByRole("group", { name: "Setup" });
  const primary = map.getByRole("button", { name: /^Primary fixture:/ });
  await expect(primary).toBeVisible();
  await expect(map.getByRole("button", { name: /^Backup fixture:/ })).toBeVisible();
  const attention = page.getByRole("region", { name: "Needs attention" });
  await expect(attention).toBeVisible();
  // The fixture has many users to look at: the Overview shows four and links to the rest.
  await expect(attention.getByRole("listitem")).toHaveCount(4);
  await expect(attention.getByRole("button", { name: /^And \d+ more →$/ })).toBeVisible();
  await primary.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Primary fixture" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).last().click();
  await page.getByRole("button", { name: "Enable automatic checks", exact: true }).click();
  await expect(verdict).not.toHaveText("Access is not being checked");
  await expect(page.getByText("Automatic checks are running", { exact: true })).toBeVisible();
  await expect(usage).toContainText(/No report from Primary fixture, Backup fixture\b/);
  await expect(usage.getByRole("table")).toHaveCount(0);
  await expectMapLinesFollowLegend(page);

  // The fixture servers have no agent. Diagnose starts the check for that server at once.
  await page.getByRole("button", { name: "Diagnose: Primary fixture", exact: true }).click({ timeout: 45_000 });
  const diagnose = page.getByRole("dialog");
  await expect(diagnose.getByText("xraykeeper doctor 'Primary fixture' --json=true", { exact: true })).toBeVisible();
  await expect(diagnose.getByText("INVALID_PARAMS", { exact: true })).toBeHidden();
  await expect(diagnose.getByText("Local config sanity", { exact: true })).toBeVisible({ timeout: 45_000 });
});

test("the embedded worker reports deploy and subscription state per server", async ({ page }) => {
  const responses: unknown[] = [];
  page.on("response", async (response) => {
    if (!response.url().includes("/wails/runtime")) return;
    if (response.request().postDataJSON()?.args?.methodName !== "main.DeskService.Servers") return;
    responses.push(await response.json().catch(() => null));
  });
  await page.goto("/");
  await expect.poll(() => responses.length).toBeGreaterThan(0);
  const page0 = responses[0] as { items: Record<string, unknown>[] };
  expect(page0.items.length).toBeGreaterThan(0);
  for (const server of page0.items) {
    expect(["never", "unknown", "current", "pending"]).toContain(server.deploy);
    expect(["off", "pending", "published"]).toContain(server.subscription);
    expect(typeof server.hasDomain).toBe("boolean");
    expect(typeof server.delivery).toBe("boolean");
    // Addresses and domains never reach the UI.
    expect(server).not.toHaveProperty("host");
    expect(server).not.toHaveProperty("domain");
  }
});

test("users are filtered and a new user's access opens right after it is created", async ({ page }) => {
  const targets = [{ id: "node-1", name: "Primary fixture" }];
  const plans: Record<string, Plan> = {};
  const jobs: Job[] = [];
  await page.route("**/wails/runtime", async (route) => {
    const call = route.request().postDataJSON()?.args;
    const request = call?.args?.[0];
    switch (call?.methodName) {
      case "main.DeskService.OperationPlan": {
        const plan: Plan = {
          id: `plan-${request.action}`,
          action: request.action,
          title: request.action,
          digest: "fixture-digest",
          targets,
          mutation: request.action === "user.add",
          destructive: false,
          createdAt: "2026-01-01T00:00:00Z",
        };
        plans[plan.id] = plan;
        await route.fulfill({ json: plan });
        return;
      }
      case "main.DeskService.OperationStart": {
        const plan = plans[request.planId];
        const job: Job = {
          id: `job-${plan.action}`, planId: plan.id, action: plan.action, title: plan.title,
          state: "succeeded", startedAt: plan.createdAt, finishedAt: plan.createdAt,
          steps: [{ target: targets[0], state: "succeeded" }],
        };
        jobs.unshift(job);
        await route.fulfill({ json: job });
        return;
      }
      case "main.DeskService.OperationList":
        await route.fulfill({ json: jobs });
        return;
      case "main.DeskService.OperationResult":
        await route.fulfill({
          json: request === "job-user.link"
            ? { content: "vless://example.invalid/share-fixture", text: "" }
            : { text: "{}" },
        });
        return;
      default:
        await route.continue();
    }
  });
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Users", exact: true }).click();
  const filters = page.getByRole("group", { name: "Show users" });
  await expect(filters.getByRole("button", { name: /^All/ })).toHaveAttribute("aria-pressed", "true");
  const disabled = filters.getByRole("button", { name: /^Disabled/ });
  await disabled.click();
  await expect(disabled).toHaveAttribute("aria-pressed", "true");
  const count = Number((await disabled.locator("span").textContent()) ?? "-1");
  await expect(page.locator(".desk-person")).toHaveCount(count);
  await expect(page.getByRole("button", { name: "expired-00", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "bob", exact: true })).toHaveCount(0);
  await filters.getByRole("button", { name: /^All/ }).click();
  await expect(page.getByRole("columnheader", { name: "Access ends" })).toBeVisible();

  await page.getByRole("button", { name: "Create and share" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "User", exact: true }).fill("grace");
  const limits = dialog.getByRole("group", { name: "Traffic limit presets" });
  await expect(limits.getByRole("button", { name: "Server default" })).toHaveAttribute("aria-pressed", "true");
  await limits.getByRole("button", { name: "100 GB" }).click();
  await expect(dialog.getByRole("spinbutton")).toHaveValue("100");
  const ends = dialog.getByRole("group", { name: "Access end presets" });
  await ends.getByRole("button", { name: "1 month" }).click();
  await expect(ends.getByRole("button", { name: "1 month" })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Review changes" }).click();
  await dialog.getByRole("button", { name: "Apply changes" }).click();
  // The share step opens by itself with the new user filled in. With one
  // enabled server it starts at once; otherwise it asks for the server.
  const serverChoice = dialog.getByRole("combobox", { name: "Server", exact: true });
  const shared = dialog.getByRole("textbox", { name: "Share access" });
  await expect(serverChoice.or(shared)).toBeVisible();
  if (await serverChoice.isVisible()) {
    await expect(dialog.getByRole("combobox", { name: "User", exact: true })).toHaveValue("grace");
    await serverChoice.selectOption({ index: 1 });
    await dialog.locator("button[type=submit]").click();
  }
  await expect(shared).toHaveValue("vless://example.invalid/share-fixture");
});

test("the overview shows today's usage by connection method from each server's agent", async ({ page }) => {
  // This workspace's servers are fake nodes whose agents report usage per profile.
  const nodes = process.env.XRAYKEEPER_E2E_NODES_URL;
  expect(nodes, "TestDeskBrowserJourneys serves the fake-node workspace").toBeTruthy();
  await page.goto(nodes!);
  const usage = page.getByRole("region", { name: "Usage by connection method" });
  await expect(usage).toContainText("Turn on automatic checks to see today's usage by connection method.");
  await page.getByRole("button", { name: "Enable automatic checks", exact: true }).click();
  const rows = usage.getByRole("table").getByRole("row");
  await expect(rows).toHaveCount(3, { timeout: 45_000 });
  await expect(rows.nth(0)).toHaveText(/Server\s*Connection method\s*Today\s*Total\s*Connections\s*Blocked\s*Active users/);
  await expect(rows.nth(1)).toHaveText(/Primary fixture\s*TLS\s*3\.0 GiB\s*150\.0 GiB\s*412\s*3\s*2/);
  // Connection diagnostics are off on the second server: bytes only.
  await expect(rows.nth(2)).toHaveText(/Backup fixture\s*REALITY\s*1\.0 GiB\s*64\.0 GiB\s*—\s*—\s*—/);
  // Both fake nodes answer: their direct lines are drawn in the legend's "working" colour.
  await expect(page.getByRole("group", { name: "Setup" }).locator(".desk-map-line.direct.ok")).toHaveCount(2);
  await expectMapLinesFollowLegend(page);
  const today = new Date().toISOString().slice(0, 10);
  await expect(usage.getByText(`today, ${today} UTC`, { exact: true })).toBeVisible();
  await expect(usage).toContainText(
    "Connection diagnostics are off on Backup fixture, so connections and active users are not counted there.",
  );
  await page.getByRole("button", { name: "Pause automatic checks", exact: true }).click();
  await expect(page.getByText("Automatic checks are paused", { exact: true }).first()).toBeVisible();
});

test("Create and share creates a user on every server and shares its access through the worker", async ({ page }) => {
  // This workspace's servers are fake nodes: the worker runs the whole create there.
  const nodes = process.env.XRAYKEEPER_E2E_NODES_URL;
  expect(nodes, "TestDeskBrowserJourneys serves the fake-node workspace").toBeTruthy();
  await page.goto(nodes!);
  await page.getByRole("navigation").getByRole("button", { name: "Users", exact: true }).click();
  await page.getByRole("button", { name: "Create and share" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "User", exact: true }).fill("pilot-direct");
  await dialog.getByRole("group", { name: "Traffic limit presets" }).getByRole("button", { name: "100 GB" }).click();
  await dialog.getByRole("group", { name: "Access end presets" }).getByRole("button", { name: "1 month" }).click();
  await dialog.getByRole("button", { name: "Review changes" }).click();
  await expect(dialog.getByText("Primary fixture", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Backup fixture", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Apply changes" }).click();
  // The share step opens with the new user once the create succeeded on both servers.
  const serverChoice = dialog.getByRole("combobox", { name: "Server", exact: true });
  await expect(serverChoice).toBeVisible({ timeout: 45_000 });
  await expect(dialog.getByRole("combobox", { name: "User", exact: true })).toHaveValue("pilot-direct");
  await serverChoice.selectOption({ label: "Primary fixture" });
  await dialog.locator("button[type=submit]").click();
  await expect(dialog.getByRole("textbox", { name: "Share access" })).toHaveValue(/^vless:\/\//, { timeout: 30_000 });
  await expect(dialog.getByRole("img", { name: "Scan to connect" })).toBeInViewport({ ratio: 1 });
  await dialog.locator("footer").getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("searchbox").fill("pilot-direct");
  await expect(page.getByRole("button", { name: "pilot-direct", exact: true })).toBeVisible();
});

test("servers group an HA pool with its entry and offer a two-step setup that can join it", async ({ page, request }) => {
  // The HA journey may have added the pool already; the fixture refuses a second copy.
  expect([204, 500]).toContain((await request.post("/fixture/add-ha")).status());
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Servers", exact: true }).click();
  const pool = page.getByRole("region", { name: "HA pool via Entry fixture" });
  await expect(pool).toBeVisible();
  await expect(pool.getByRole("heading", { name: "Entry fixture", exact: true })).toBeVisible();
  await expect(pool.locator(".desk-server-card")).toHaveCount(3);
  await expect(pool.getByText("Entry", { exact: true })).toBeVisible();
  await expect(pool.getByText("Apply from the entry: it updates its servers, then itself")).toBeVisible();

  await page.locator(".desk-server-add").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Step 1 of 2", { exact: true })).toBeVisible();
  const join = dialog.getByRole("combobox", { name: "Add to an HA pool" });
  await expect(join).toHaveValue("");
  await join.selectOption({ label: "Entry fixture" });
  await dialog.getByLabel("Connection type").selectOption("proxy");
  await expect(join).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
});

test("connection methods follow Core rules and open the matching change", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Servers", exact: true }).click();
  await page.getByRole("button").filter({ has: page.getByRole("heading", { name: "Primary fixture", exact: true }) }).click();
  const dialog = page.getByRole("dialog");
  const methods = dialog.getByRole("region", { name: "Connection methods" });
  // Every profile that Core knows, the default first.
  await expect(methods.getByRole("listitem")).toHaveCount(7);
  const tls = methods.getByRole("listitem", { name: "TLS", exact: true });
  await expect(methods.getByRole("listitem").first()).toHaveAccessibleName("TLS");
  await expect(tls.getByText("Default", { exact: true })).toBeVisible();
  await expect(tls.getByText("Make another method the default to turn this one off.")).toBeVisible();
  // Nothing to turn off here: the only button gets a certificate.
  await expect(tls.getByRole("button")).toHaveText(["Get a TLS certificate"]);
  // The fixture keeps REALITY on next to the TLS default (the 443 replacement
  // rule is covered by unit tests); it can become the default but is never
  // offered as a second enable.
  const reality = methods.getByRole("listitem", { name: "REALITY", exact: true });
  await expect(reality.getByRole("button", { name: "Make default: REALITY" })).toBeVisible();
  await expect(reality.getByRole("button", { name: /^Turn on/ })).toHaveCount(0);
  const plain = methods.getByRole("listitem", { name: "Plain XHTTP" });
  await expect(plain.getByText(/does not encrypt/)).toBeVisible();
  const encrypted = methods.getByRole("listitem", { name: "Encrypted XHTTP" });
  await expect(encrypted.getByText(/Needs port 13180\/tcp open/)).toBeVisible();
  await encrypted.getByRole("button", { name: "Turn on: Encrypted XHTTP" }).click();
  const change = page.getByRole("dialog");
  await expect(change.getByRole("heading", { name: "Turn on Encrypted XHTTP" })).toBeVisible();
  // Nothing was installed on the fixture, so nobody has a link that works and there is nothing to deploy.
  await expect(change.getByText("Port 13180/tcp must be open", { exact: false })).toBeVisible();
  await expect(change.getByText("keep working", { exact: false })).toHaveCount(0);
  await expect(change.getByText("The server is not installed yet", { exact: false })).toBeVisible();
  await expect(change.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
  await change.getByRole("button", { name: "Close", exact: true }).last().click();
});

test("subscription mode shows where subscriptions come from and offers the next step", async ({ page, request }) => {
  // With the HA pool in place no fixture server can deliver: each one says why.
  expect([204, 500]).toContain((await request.post("/fixture/add-ha")).status());
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Users", exact: true }).click();
  const panel = page.getByRole("region", { name: "Subscriptions" });
  await expect(panel.getByText("Off. New users get direct links to each server.")).toBeVisible();
  await panel.getByText("Set up subscriptions", { exact: true }).click();
  const candidates = panel.getByRole("list", { name: "Choose the server that serves subscriptions" });
  await expect(candidates.getByRole("listitem").filter({ hasText: "Primary fixture" })).toContainText("In an HA pool");
  await expect(candidates.getByRole("listitem").filter({ hasText: "Entry fixture" })).toContainText("HA entry server");
  await expect(candidates.getByRole("button")).toHaveCount(0);
  await expect(panel.getByText(/No server can serve subscriptions yet/)).toBeVisible();
  await expect(panel.getByText(/For HA, offer the entry server/)).toBeVisible();
  // Without delivery, Create and share still gives direct access.
  await page.getByRole("button", { name: /Create and share/ }).first().click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Create and share" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click();
  const offered = panel.getByRole("list", { name: "Servers offered" });
  await offered.getByRole("button", { name: "Offer: Entry fixture" }).click();
  const change = page.getByRole("dialog");
  await expect(change.getByRole("heading", { name: "Publish server in subscriptions" })).toBeVisible();
  await change.getByRole("button", { name: "Cancel", exact: true }).click();
});

test("monitoring is checked on request and keeps Telegram setup out of an HA pool", async ({ page, request }) => {
  // Primary fixture serves in the HA pool, where Telegram setup would redeploy it out of order.
  expect([204, 500]).toContain((await request.post("/fixture/add-ha")).status());
  const targets = [{ id: "node-1", name: "Primary fixture" }];
  const plans: Record<string, Plan> = {};
  const jobs: Job[] = [];
  const status = [
    "NAME   IMAGE   COMMAND   SERVICE   CREATED   STATUS   PORTS",
    ...["prometheus", "alertmanager", "grafana", "node-exporter", "cadvisor"].map(
      (service) => `xraykeeper-${service}   image:v1   "/bin/run"   ${service}   1 hour ago   Up 1 hour   `,
    ),
  ].join("\n");
  await page.route("**/wails/runtime", async (route) => {
    const call = route.request().postDataJSON()?.args;
    const request = call?.args?.[0];
    if (call?.methodName === "main.DeskService.OperationPlan" && request.action === "server.monitor.status") {
      const plan: Plan = {
        id: "plan-monitor", action: request.action, title: request.action, digest: "fixture-digest",
        targets, mutation: false, destructive: false, createdAt: "2026-01-01T00:00:00Z",
      };
      plans[plan.id] = plan;
      await route.fulfill({ json: plan });
    } else if (call?.methodName === "main.DeskService.OperationStart" && plans[request.planId]) {
      const plan = plans[request.planId];
      // Like a real check over SSH, the job runs a few seconds: Desk's poll sees it running.
      const job: Job = {
        id: "job-monitor", planId: plan.id, action: plan.action, title: plan.title, state: "running",
        startedAt: new Date().toISOString(), steps: [{ target: targets[0], state: "running" }],
      };
      jobs.unshift(job);
      await route.fulfill({ json: job });
    } else if (call?.methodName === "main.DeskService.OperationList" && jobs.length) {
      for (const job of jobs)
        if (job.state === "running" && Date.now() - Date.parse(job.startedAt) > 2_500)
          Object.assign(job, { state: "succeeded", finishedAt: new Date().toISOString(), steps: [{ target: targets[0], state: "succeeded" }] });
      await route.fulfill({ json: jobs });
    } else if (call?.methodName === "main.DeskService.OperationResult" && request === "job-monitor") {
      await route.fulfill({ json: { text: status } });
    } else {
      await route.continue();
    }
  });
  await page.goto("/");
  await page.evaluate(() => localStorage.removeItem("xraykeeper-desk-monitor:node-1"));
  await page.getByRole("navigation").getByRole("button", { name: "Servers", exact: true }).click();
  await page.getByRole("button").filter({ has: page.getByRole("heading", { name: "Primary fixture", exact: true }) }).click();
  const monitoring = page.getByRole("dialog").getByRole("region", { name: "Monitoring" });
  await expect(monitoring.getByText("Not checked yet.")).toBeVisible();
  await expect(monitoring.getByRole("button", { name: "Set up Telegram alerts" })).toHaveCount(0);
  await monitoring.getByRole("button", { name: "Check", exact: true }).click();
  await expect(monitoring.getByText("Monitoring runs. Telegram alerts are not set up.")).toBeVisible({ timeout: 15_000 });
  await expect(monitoring.getByText(/^Checked /)).toBeVisible();
  await expect(monitoring.getByRole("button", { name: "Turn on monitoring" })).toHaveCount(0);
  await expect(monitoring.getByRole("button", { name: "Set up Telegram alerts" })).toHaveCount(0);
  await expect(monitoring.getByText(/in an HA pool. Telegram setup redeploys it/)).toBeVisible();
  // The check's result is in the open panel. Once the workspace's poll sees the end
  // (the top-bar indicator goes), no notification repeats it. Counted once: a success
  // notification leaves on its own, so a retrying assertion would wait it out.
  await expect(page.getByRole("button", { name: /^Operations in progress: / })).toHaveCount(0, { timeout: 10_000 });
  await page.waitForTimeout(500);
  expect(await page.locator(".desk-toast").count()).toBe(0);
});

test("activity groups operations by day and filters what needs attention", async ({ page }) => {
  const now = new Date();
  const earlier = new Date(now.getTime() - 3 * 86_400_000).toISOString();
  const jobs: Job[] = [
    { id: "job-ok", planId: "p1", action: "user.add", title: "user.add", state: "succeeded", startedAt: now.toISOString(),
      steps: [{ target: { id: "node-1", name: "Primary fixture" }, state: "succeeded" }] },
    { id: "job-failed", planId: "p2", action: "deploy", title: "deploy", state: "failed", code: "SSH_UNREACHABLE", startedAt: earlier,
      steps: [{ target: { id: "node-1", name: "Primary fixture" }, state: "failed", code: "SSH_UNREACHABLE" }] },
  ];
  await page.route("**/wails/runtime", async (route) => {
    if (route.request().postDataJSON()?.args?.methodName === "main.DeskService.OperationList") await route.fulfill({ json: jobs });
    else await route.continue();
  });
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Activity", exact: true }).click();
  const filters = page.getByRole("group", { name: "Show operations" });
  await expect(filters.getByRole("button", { name: /^All/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("rowheader", { name: "Today" })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: earlier.slice(0, 10) })).toBeVisible();
  await filters.getByRole("button", { name: /^Needs attention/ }).click();
  await expect(page.getByRole("rowheader", { name: "Today" })).toHaveCount(0);
  await expect(page.getByRole("row").filter({ hasText: "Primary fixture" })).toHaveCount(1);
  await filters.getByRole("button", { name: /^Checks/ }).click();
  await expect(page.getByText("No operations match this filter.")).toBeVisible();
});

test("a failed user create is created again, failed operations can be dismissed, and rows fit the window", async ({ page }) => {
  const now = new Date();
  const jobs: Job[] = [
    { id: "c0ffee01-create", planId: "p1", action: "user.subscription.create", title: "user.subscription.create", state: "failed",
      code: "APPLY_UNVERIFIED", startedAt: now.toISOString(),
      steps: [
        { target: { id: "node-1", name: "Primary fixture" }, state: "failed", code: "INVALID_PARAMS" },
        { target: { id: "node-2", name: "Backup fixture" }, state: "failed", code: "INVALID_PARAMS" },
      ] },
    { id: "deadbe02-deploy", planId: "p2", action: "deploy", title: "deploy", state: "failed", code: "SSH_UNREACHABLE",
      startedAt: new Date(now.getTime() - 60_000).toISOString(),
      steps: [{ target: { id: "node-1", name: "Primary fixture" }, state: "failed", code: "SSH_UNREACHABLE" }] },
  ];
  await page.route("**/wails/runtime", async (route) => {
    if (route.request().postDataJSON()?.args?.methodName === "main.DeskService.OperationList") await route.fulfill({ json: jobs });
    else await route.continue();
  });
  await page.setViewportSize({ width: 960, height: 720 });
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Activity", exact: true }).click();
  const create = page.getByRole("row").filter({ hasText: "c0ffee01" });
  const deploy = page.getByRole("row").filter({ hasText: "deadbe02" });
  // Core 1.19.1: a create that failed with APPLY_UNVERIFIED created nobody and is made again, not resumed.
  await expect(create.getByText("No user was created. Create it again: this operation cannot be continued.")).toBeVisible();
  await expect(create.getByRole("button", { name: "Continue after checking state" })).toHaveCount(0);
  await expect(deploy.getByRole("button", { name: "Continue after checking state" })).toBeVisible();
  // Every action stays inside the window at a narrow width, on one line.
  for (const button of await page.locator(".desk-row-actions .text-button").all()) {
    const box = (await button.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(960);
    expect(box.height, `${await button.textContent()} stays on one line`).toBeLessThan(30);
  }

  const filters = page.getByRole("group", { name: "Show operations" });
  await expect(filters.getByRole("button", { name: /^Needs attention/ })).toContainText("2");
  await create.getByRole("button", { name: /^Dismiss: / }).click();
  await expect(create).toHaveCount(0);
  await expect(filters.getByRole("button", { name: /^Needs attention/ })).toContainText("1");
  // Dismissing is kept on this computer.
  await page.reload();
  await page.getByRole("navigation").getByRole("button", { name: "Activity", exact: true }).click();
  await expect(deploy).toBeVisible();
  await expect(create).toHaveCount(0);
  await filters.getByRole("button", { name: /^Dismissed/ }).click();
  await expect(create).toBeVisible();
  await expect(deploy).toHaveCount(0);
  await expect(create.getByRole("button", { name: "Create again" })).toHaveCount(0);
  await create.getByRole("button", { name: /^Restore: / }).click();
  await filters.getByRole("button", { name: /^All/ }).click();
  await create.getByRole("button", { name: "Create again", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("textbox", { name: "User", exact: true })).toBeVisible();
});

test("the overview summarizes the three newest operations on one line each and links to Activity", async ({ page }) => {
  const now = Date.now();
  const jobs: Job[] = ["deploy", "user.add", "doctor", "user.remove", "deploy"].map((action, index) => ({
    id: `recent-${index}`, planId: `p${index}`, action, title: action, state: index === 1 ? "failed" : "succeeded",
    startedAt: new Date(now - index * 60_000).toISOString(),
    steps: [{ target: { id: "node-1", name: "Primary fixture" }, state: "succeeded" }],
  }));
  await page.route("**/wails/runtime", async (route) => {
    if (route.request().postDataJSON()?.args?.methodName === "main.DeskService.OperationList") await route.fulfill({ json: jobs });
    else await route.continue();
  });
  await page.goto("/");
  const recent = page.getByRole("region", { name: "Recent activity" });
  const items = recent.getByRole("listitem");
  await expect(items).toHaveCount(3);
  await expect(items.nth(1)).toContainText("Failed");
  for (const item of await items.all()) expect((await item.boundingBox())!.height).toBeLessThan(44);
  await expect(page.getByRole("heading", { name: "Recent changes" })).toHaveCount(0);
  await recent.getByRole("button", { name: "All activity", exact: true }).click();
  await expect(page.getByRole("navigation").getByRole("button", { name: "Activity", exact: true })).toHaveAttribute("aria-current", "page");
});

test("a slow operation shows its step, elapsed time and log, continues in the background and reports its end", async ({ page, request }) => {
  // This workspace's servers are fake nodes; each of their writes takes a while here.
  test.setTimeout(120_000);
  const nodes = process.env.XRAYKEEPER_E2E_NODES_URL;
  expect(nodes, "TestDeskBrowserJourneys serves the fake-node workspace").toBeTruthy();
  try {
    // A user on both servers to delete; it is created before the nodes slow down.
    expect((await request.post(`${nodes}/fixture/delay?d=0s`)).status()).toBe(204);
    await page.goto(nodes!);
    await page.getByRole("navigation").getByRole("button", { name: "Users", exact: true }).click();
    await page.getByRole("button", { name: "Create and share" }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox", { name: "User", exact: true }).fill("slow-remove");
    await dialog.getByRole("button", { name: "Review changes" }).click();
    await dialog.getByRole("button", { name: "Apply changes" }).click();
    await expect(dialog.getByRole("combobox", { name: "Server", exact: true })).toBeVisible({ timeout: 45_000 });
    await dialog.locator("header").getByRole("button", { name: "Close", exact: true }).click();
    // The creation ended in its open panel: no notification repeats it, even after the
    // next poll (counted once; a success notification would leave on its own).
    await page.waitForTimeout(2_500);
    expect(await page.locator(".desk-toast").count()).toBe(0);
    expect((await request.post(`${nodes}/fixture/delay?d=1500ms`)).status()).toBe(204);

    await page.getByRole("searchbox").fill("slow-remove");
    await page.getByRole("button", { name: "slow-remove", exact: true }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "More actions", exact: true }).click();
    await dialog.getByRole("searchbox", { name: "Find an action" }).fill("user.rm");
    await dialog.getByRole("button", { name: "Delete user", exact: true }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Review changes" }).click();
    await dialog.getByRole("textbox", { name: /Type the name to confirm/ }).fill("slow-remove");
    await dialog.getByRole("button", { name: "Apply changes" }).click();

    // While it runs, the panel says what happens right now inside the step (Core's in-step
    // events), on which server and for how long, next to how far and how long in all.
    const phase =
      "(Waiting for the server lock|Backing up the server|Removing the user|Saving the configuration|Updating access rules|Updating traffic limits|Checking the result|Sending a notification)";
    // Subscriptions are refreshed once for all servers, at the end.
    const anyPhase = `(${phase} on (Primary|Backup) fixture|Updating subscriptions)`;
    const summary = dialog.locator(".desk-progress-summary");
    await expect(summary).toHaveText(
      new RegExp(`${phase} on (Primary|Backup) fixture · \\d+:\\d\\d.*Step [12] of 2 · running for \\d+:\\d\\d`),
      { timeout: 20_000 },
    );
    // Core's step names never reach the operator.
    await expect(summary).not.toContainText(/backup\.remote|config\.persist|runtime\.user/);
    const bar = dialog.locator(".desk-operation-progress progress");
    await expect(bar).toHaveAttribute("max", "1");
    await expect(bar).toHaveAttribute("value", /^0\.\d+$/);
    // The log lists what Desk saw, timed from the start.
    const log = dialog.getByRole("list", { name: "Progress" });
    // A queued start logs its wait first; the start itself is logged once.
    await expect(log.getByRole("listitem").first()).toHaveText(/^0:00\s*(Started|Waiting to start)$/);
    await expect(log.getByRole("listitem").filter({ hasText: /^\d+:\d\d\s*Started$/ })).toHaveCount(1);
    await expect(log).toContainText(/\d:\d\d\s*(Primary|Backup) fixture: (Saving a backup|Running command)/);
    await expect(dialog.getByText("Desk shows each server's step as it changes.", { exact: false })).toBeVisible();
    // The clock keeps running between polls.
    const clock = summary.locator(".desk-elapsed");
    const before = await clock.textContent();
    await expect.poll(() => clock.textContent(), { timeout: 5_000 }).not.toBe(before);

    // The panel can be closed while the operation continues.
    await dialog.getByRole("button", { name: "Continue in background", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const chip = page.getByRole("button", { name: /^Operations in progress: Delete user/ });
    await expect(chip).toBeVisible();
    await expect(chip).toContainText(/\d+:\d\d/);
    await chip.click();
    await expect(page.getByRole("region", { name: "Operations in progress" })).toContainText(/Steps: \d \/ 2 · running for \d+:\d\d/);
    await expect(page.getByRole("region", { name: "Operations in progress" }).locator(".desk-phase")).toHaveText(
      new RegExp(`${anyPhase} · \\d+:\\d\\d`),
      { timeout: 10_000 },
    );
    // It closes like a menu: Escape, or a click elsewhere.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("region", { name: "Operations in progress" })).toHaveCount(0);
    await chip.click();
    await page.getByRole("heading", { level: 1 }).click();
    await expect(page.getByRole("region", { name: "Operations in progress" })).toHaveCount(0);

    // Its end is reported as a notification, and the indicator goes away.
    const toast = page.locator(".desk-toast").filter({ hasText: "Delete user" });
    await expect(toast).toContainText(/Completed · took \d+:\d\d/, { timeout: 60_000 });
    await expect(chip).toHaveCount(0);
    await toast.getByRole("button", { name: "View activity", exact: true }).click();
    await expect(page.getByRole("row").filter({ hasText: "Delete user" }).first()).toContainText("Completed");
  } finally {
    await request.post(`${nodes}/fixture/delay?d=0s`);
  }
});

test("the users table fits the window at the default and the smallest width", async ({ page }) => {
  // Russian labels are the longest: both languages must fit.
  const copy = {
    en: { users: "Users", details: /^Open user /, servers: /^\d+ servers?$/ },
    ru: { users: "Пользователи", details: /^Открыть пользователя /, servers: /^\d+ сервер(а|ов)?$/ },
  };
  for (const language of ["en", "ru"] as const) {
    for (const width of [1280, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      await page.evaluate((value) => localStorage.setItem("xraykeeper-desk.language", value), language);
      await page.reload();
      await page.getByRole("navigation").getByRole("button", { name: copy[language].users, exact: true }).click();
      const table = page.locator(".desk-users-table");
      await expect(table.getByRole("row").nth(1)).toBeVisible();
      const fits = await table.evaluate((element) => {
        const scroll = element.parentElement!;
        return scroll.scrollWidth <= scroll.clientWidth + 1;
      });
      expect(fits, `users table fits at ${width}px in ${language}`).toBe(true);
      const details = table.getByRole("button", { name: copy[language].details }).first();
      const box = (await details.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      await expect(table.getByText(copy[language].servers).first()).toBeVisible();
    }
  }
  await page.evaluate(() => localStorage.removeItem("xraykeeper-desk.language"));
});

test("the tables of a server panel fit the panel at the smallest window width", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Servers", exact: true }).click();
  await page.getByRole("button").filter({ has: page.getByRole("heading", { name: "Primary fixture", exact: true }) }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Connection checks" })).toBeVisible();
  const tables = dialog.locator(".table-scroll");
  await expect(tables.first()).toBeVisible();
  for (const table of await tables.all()) {
    const overflow = await table.evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(overflow, "a server panel table scrolls sideways").toBeLessThanOrEqual(1);
  }
});

test("a server shows the flag of its country", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
  await expect(page.getByRole("group", { name: "Setup" })).toContainText("🇩🇪 Backup fixture");
  await page.screenshot({ path: info.outputPath("overview.png") });
  await page.getByRole("navigation").getByRole("button", { name: "Servers", exact: true }).click();
  const heading = page.getByRole("heading", { name: "Germany Backup fixture", exact: true });
  await expect(heading).toBeVisible();
  await expect(page.getByRole("heading", { name: "Primary fixture", exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "Germany" })).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("servers.png") });
});

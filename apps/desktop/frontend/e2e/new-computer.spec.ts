import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Job, Plan } from "../src/desk/api";

// These journeys follow each other on one new computer: a copy of the workspace is restored, the
// subscriptions wait, and later another computer changes a server.
const url = process.env.XRAYKEEPER_E2E_NEW_URL!;
const go = (page: Page, name: string) =>
  page.getByRole("navigation").getByRole("button", { name, exact: true }).click();

async function shot(page: Page, name: string) {
  if (!process.env.XRAYKEEPER_DESK_SCREENSHOTS) return;
  for (const theme of ["dark", "light"])
    for (const [size, width, height] of [["", 1280, 900], ["-narrow", 720, 560]] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${process.env.XRAYKEEPER_DESK_SCREENSHOTS}/${name}-${theme}${size}.png` });
    }
  await page.setViewportSize({ width: 1280, height: 900 });
}

async function open(page: Page, language = "en") {
  await page.addInitScript((value) => localStorage.setItem("xraykeeper-desk.language", value), language);
  await page.goto(url);
}

/** Lets one operation end in a way that the fake nodes cannot show. */
async function answerOperation(page: Page, state: string, code: string | undefined, text: string) {
  const sent: { action: string; values: Record<string, string>; arguments: string[] }[] = [];
  let job: Job | undefined;
  await page.route("**/wails/runtime", async (route) => {
    const call = route.request().postDataJSON()?.args;
    const at = new Date().toISOString();
    switch (call?.methodName) {
      case "main.DeskService.OperationPlan": {
        const request = call.args[0];
        sent.push(request);
        const target = { id: "1", name: request.arguments[0] };
        const plan: Plan = { id: "p", action: request.action, title: request.action, digest: "d", targets: [target], destructive: false, mutation: true, createdAt: at };
        job = { id: "p", planId: "p", action: plan.action, title: plan.title, state, code, startedAt: at, finishedAt: at, steps: [{ target, state, code }] };
        return route.fulfill({ json: plan });
      }
      case "main.DeskService.OperationStart": return route.fulfill({ json: job });
      case "main.DeskService.OperationList": return route.fulfill({ json: job ? [job] : [] });
      case "main.DeskService.OperationResult": return route.fulfill({ json: { text } });
      default: return route.continue();
    }
  });
  return sent;
}

test("a copy brings the workspace to a new computer and the subscriptions wait for the person", async ({ page, request }) => {
  const copy = await (await request.get(`${url}/fixture/copy`)).json();
  await open(page);
  const restore = page.getByRole("button", { name: "Restore a workspace", exact: true });
  await expect(page.getByRole("button", { name: /Add server/ }).first()).toBeVisible();
  await expect(restore).toBeVisible();
  await shot(page, "first-screen");
  await restore.click();
  const dialog = page.getByRole("dialog");
  // The window of the system does not exist here; the path can be typed.
  await dialog.getByRole("button", { name: /Choose/ }).click();
  await expect(dialog.getByText("Type the path instead.", { exact: false })).toBeVisible();
  await dialog.getByLabel("File of the copy", { exact: true }).fill(copy.file);
  await dialog.getByLabel("Password of the copy").fill("not the password");
  await shot(page, "restore-form");
  await dialog.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("does not open this file");
  await dialog.getByLabel("Password of the copy").fill(copy.password);
  await dialog.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "The workspace is here" })).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByText("Servers: 2 · Users: 54")).toBeVisible();
  await expect(dialog.getByText("Add the key to the agent of this computer", { exact: false }).first()).toBeVisible();
  await shot(page, "restored");
  await dialog.getByRole("button", { name: "Open the list of users" }).click();

  const send = page.getByRole("button", { name: "Send subscriptions", exact: true });
  await expect(page.getByRole("heading", { name: "Subscriptions wait for you" })).toBeVisible();
  await expect(send).toBeDisabled();
  await shot(page, "held-subscriptions");
  // Another way to the same action leads to the comparison, not around it.
  await go(page, "Overview");
  await expect(page.getByRole("button", { name: /Compare: Subscriptions wait/ })).toBeVisible();
  await expect(restore).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox").fill("Refresh subscriptions");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByLabel("I compared the list of users, and it is right").check();
  await send.click();
  await page.getByRole("dialog").getByRole("button", { name: "Review changes" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Apply changes" }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Completed" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "Subscriptions wait for you" })).toHaveCount(0);
});

test("a copy is made with a typed password first and with one click later", async ({ page, request }) => {
  const { folder } = await (await request.get(`${url}/fixture/copy`)).json();
  // The reminder of Core comes after a week; the page only shows it.
  let due = true;
  const passwords: string[] = [];
  await page.route("**/wails/runtime", async (route) => {
    const call = route.request().postDataJSON()?.args;
    if (call?.methodName === "main.DeskService.CopyMake") passwords.push(call.args[0].password);
    if (call?.methodName !== "main.DeskService.CopyStatus" || !due) return route.continue();
    const response = await route.fetch();
    await route.fulfill({ json: { ...(await response.json()), due: true, lastAt: undefined } });
  });
  await open(page);
  await expect(page.getByText("No copy of the keys and users outside this computer")).toBeVisible();
  await shot(page, "copy-reminder");
  await page.getByRole("button", { name: /^Make a copy: / }).click();
  const dialog = page.getByRole("dialog");
  const make = dialog.getByRole("button", { name: "Make a copy", exact: true });
  await expect(dialog.getByText("the password cannot be reset", { exact: false })).toBeVisible();
  await dialog.getByLabel("Folder for copies", { exact: true }).fill(folder);
  await dialog.getByLabel("Password of the copy").fill("short");
  await expect(dialog.getByText("The password needs at least 12 characters.")).toBeVisible();
  await expect(make).toBeDisabled();
  await dialog.getByLabel("Password of the copy").fill("four random words here");
  await dialog.getByLabel("The same password again").fill("four random words");
  await expect(dialog.getByText("The two passwords differ.")).toBeVisible();
  await expect(make).toBeDisabled();
  await dialog.getByLabel("The same password again").fill("four random words here");
  await expect(dialog.getByLabel("Automatic copies")).toHaveValue("weekly");
  await shot(page, "copy-form");
  due = false;
  await make.click();
  await expect(dialog.getByText("The copy is ready")).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByText("Servers: 2 · Users: 54", { exact: false })).toBeVisible();
  await shot(page, "copy-ready");
  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(page.getByText("No copy of the keys and users outside this computer")).toHaveCount(0);

  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox").fill("Copy of the workspace");
  await page.keyboard.press("Enter");
  await expect(dialog.getByText("Every week", { exact: false }).first()).toBeVisible();
  await dialog.getByRole("button", { name: "Make a copy now" }).click();
  await expect(dialog.getByText("The copy is ready")).toBeVisible({ timeout: 30_000 });
  // The saved password does not come back to the page.
  expect(passwords).toEqual(["four random words here", ""]);
});

test("a change from another computer stops the operation and shows who would lose access", async ({ page, request }) => {
  expect((await request.post(`${url}/fixture/change-elsewhere`)).ok()).toBe(true);
  await open(page);
  await go(page, "Users");
  await page.getByRole("button", { name: "Create and share" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "User", exact: true }).fill("dave");
  await dialog.getByRole("button", { name: "Review changes" }).click();
  await dialog.getByRole("button", { name: "Apply changes" }).click();
  await expect(dialog.getByText("was changed from another computer", { exact: false })).toBeVisible({ timeout: 30_000 });
  await shot(page, "state-outdated");
  await dialog.getByRole("button", { name: "See what differs" }).click();
  await expect(dialog.getByRole("heading", { name: "Changes from another computer" })).toBeVisible();
  // The change was for two servers, and the refusal does not name the one: the person chooses.
  await dialog.getByRole("combobox", { name: "Server", exact: true }).selectOption("Primary fixture");
  await expect(dialog.getByRole("definition").filter({ hasText: "carol" })).toBeVisible({ timeout: 30_000 });
  await shot(page, "take-over");
  const confirm = dialog.getByRole("button", { name: "Go on from this computer" });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("textbox").fill("Primary fixture");
  await confirm.click();
  await expect(dialog.getByText("accepts changes from this computer again", { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole("button", { name: "Review the deploy" })).toBeVisible();
});

test("deploy settings are changed with a review and secrets stay in the terminal", async ({ page }) => {
  await open(page);
  await go(page, "Servers");
  await page.getByRole("button", { name: /Backup fixture/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Deploy settings", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Connection diagnostics").selectOption("debug");
  await dialog.getByLabel("Your Telegram user ID").fill("me");
  await expect(dialog.getByText("Use digits", { exact: false })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Review the changes" })).toBeDisabled();
  await dialog.getByLabel("Your Telegram user ID").fill("100200300");
  await dialog.getByText("TELEGRAM_BOT_TOKEN", { exact: true }).click();
  await expect(dialog.getByText("XRAYKEEPER_TELEGRAM_BOT_TOKEN_FILE=./secret.txt xraykeeper server set-settings 'Backup fixture' TELEGRAM_BOT_TOKEN")).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "Bot token" })).toHaveCount(0);
  await shot(page, "settings");
  await dialog.getByRole("button", { name: "Review the changes" }).click();
  await expect(dialog.getByRole("definition")).toHaveText(["basic → debug", "— → 100200300"]);
  await shot(page, "settings-review");
  await dialog.getByRole("button", { name: "Save the settings" }).click();
  await expect(dialog.getByText("after the next deploy", { exact: false })).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox").fill("Deploy settings");
  await page.keyboard.press("Enter");
  await dialog.getByRole("combobox", { name: "Server", exact: true }).selectOption("Backup fixture");
  await expect(dialog.getByLabel("Connection diagnostics")).toHaveValue("debug", { timeout: 30_000 });
});

test("people with a subscription get a contact and an announcement", async ({ page }) => {
  await open(page);
  await go(page, "Users");
  const contact = page.getByRole("button", { name: "Support contact and announcement", exact: true });
  await contact.click();
  const dialog = page.getByRole("dialog");
  const save = dialog.getByRole("button", { name: "Save and send" });
  await dialog.getByLabel("Address for help").fill("t.me/example");
  await expect(dialog.getByText("starts with https://", { exact: false })).toBeVisible();
  await expect(save).toBeDisabled();
  await dialog.getByLabel("Address for help").fill("https://t.me/example");
  await dialog.getByLabel("Announcement").fill("Sunday 03:00 UTC: short maintenance");
  await shot(page, "subscription-info");
  await save.click();
  await expect(dialog.getByText("after they refresh the subscription", { exact: false })).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
  await contact.click();
  await expect(dialog.getByLabel("Address for help")).toHaveValue("https://t.me/example", { timeout: 30_000 });
});

test("a certificate needs a yes to the terms and names the next step", async ({ page }) => {
  await open(page);
  await go(page, "Servers");
  await page.getByRole("button", { name: /Primary fixture/ }).first().click();
  const sent = await answerOperation(page, "succeeded", undefined,
    "Primary fixture has a certificate for fixture.invalid, valid until 2027-03-20\nnext: xraykeeper deploy Primary fixture (it starts the automatic renewal)\n");
  await page.getByRole("dialog").getByRole("button", { name: "Get a TLS certificate" }).click();
  const dialog = page.getByRole("dialog");
  const get = dialog.getByRole("button", { name: "Get the certificate" });
  await expect(get).toBeDisabled();
  await dialog.getByLabel("I accept the terms of Let's Encrypt").check();
  await shot(page, "certificate");
  await get.click();
  await expect(dialog.getByText("valid until 2027-03-20", { exact: false })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Review the deploy" })).toBeVisible();
  expect(sent).toEqual([{ action: "server.certificate", values: { "accept-terms": "true" }, arguments: ["Primary fixture"] }]);
});

test("a deploy that returned to the backup says that the server works", async ({ page }) => {
  await open(page);
  await go(page, "Servers");
  await answerOperation(page, "failed", "APPLY_UNVERIFIED",
    "Backup fixture: the deploy failed; returning to the backup\nBackup fixture: changes of these users wait for the next deploy: bob\nBackup fixture: works again as before the deploy\n");
  await page.getByRole("button", { name: /Backup fixture/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: /Deploy XrayKeeper release/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Review changes" }).click();
  await dialog.getByRole("button", { name: "Apply changes" }).click();
  await expect(dialog.getByText("Backup fixture works again as before")).toBeVisible();
  await expect(dialog.getByText("wait for the next deploy: bob", { exact: false }).first()).toBeVisible();
  await shot(page, "returned-to-backup");
});

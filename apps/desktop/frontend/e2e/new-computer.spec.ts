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

/** Changes the answer of Desk to one call; `null` lets the call fail. */
async function answer(page: Page, method: string, change: (json: any) => object | null | Promise<object | null>) {
  await page.route("**/wails/runtime", async (route) => {
    const call = route.request().postDataJSON()?.args;
    if (call?.methodName !== `main.DeskService.${method}`) return route.fallback();
    const response = await route.fetch();
    const json = await change(await response.json());
    return json ? route.fulfill({ json }) : route.fulfill({ status: 400, json: { kind: "RuntimeError", message: "COPY_STATUS_UNAVAILABLE" } });
  });
}

/** Opens an action of a server from its panel. */
async function serverAction(page: Page, server: string, action: string | RegExp) {
  await go(page, "Servers");
  await page.getByRole("button", { name: new RegExp(server) }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: action }).click();
}

/** Lets one operation end in a way that the fake nodes cannot show. */
async function answerOperation(page: Page, state: string, code: string | undefined, ...texts: string[]) {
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
      case "main.DeskService.OperationResult": return route.fulfill({ json: { text: texts.length > 1 ? texts.shift() : texts[0] } });
      default: return route.fallback();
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
  let end = () => {};
  await answer(page, "WorkspaceRestore", async (json) => {
    await new Promise<void>((resolve) => (end = resolve));
    return json;
  });
  await dialog.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(dialog.getByText("It cannot be closed until the end", { exact: false })).toBeVisible();
  // The host sends this when it refuses to close.
  await page.evaluate(() => (window as any)._wails.dispatchWailsEvent({ name: "desk:restore-running", data: null }));
  await expect(dialog.getByRole("alert")).toContainText("Desk closes only after the end");
  await shot(page, "restore-running");
  await expect.poll(() => { end(); return dialog.getByText("Restoring…").count(); }, { timeout: 30_000 }).toBe(0);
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
  // A deploy of the server that delivers the subscriptions sends them too.
  await serverAction(page, "Primary fixture", /Deploy XrayKeeper release/);
  await page.getByRole("dialog").getByRole("button", { name: "Review changes" }).click();
  const apply = page.getByRole("dialog").getByRole("button", { name: "Apply changes" });
  await expect(apply).toBeDisabled();
  await shot(page, "held-deploy");
  await page.getByRole("dialog").getByLabel("I compared the list of users, and it is right").check();
  await expect(apply).toBeEnabled();
  await page.getByRole("dialog").getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click();
  await go(page, "Users");
  await page.getByLabel("I compared the list of users, and it is right").check();
  await send.click();
  await page.getByRole("dialog").getByRole("button", { name: "Review changes" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Apply changes" }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Completed" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "Subscriptions wait for you" })).toHaveCount(0);
});

test("without an answer Desk treats the subscriptions as waiting", async ({ page }) => {
  let broken = true;
  await answer(page, "CopyStatus", (json) => (broken ? null : json));
  await open(page);
  const unread = page.getByText("Desk could not read when the last copy was made", { exact: false });
  await expect(unread).toBeVisible();
  await go(page, "Users");
  await expect(page.getByRole("heading", { name: "Desk could not check whether the subscriptions wait" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send subscriptions", exact: true })).toBeDisabled();
  await shot(page, "held-unknown");
  await serverAction(page, "Primary fixture", /Deploy XrayKeeper release/);
  await page.getByRole("dialog").getByRole("button", { name: "Review changes" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Apply changes" })).toBeDisabled();
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).first().click();
  broken = false;
  await go(page, "Overview");
  await page.getByRole("button", { name: "Retry now" }).click();
  await expect(unread).toHaveCount(0);
  await go(page, "Users");
  await expect(page.getByRole("button", { name: "Send subscriptions", exact: true })).toHaveCount(0);
});

test("the host has the last word about subscriptions that wait", async ({ page }) => {
  await open(page);
  const compared: boolean[] = [];
  await page.route("**/wails/runtime", async (route) => {
    const call = route.request().postDataJSON()?.args;
    const at = new Date().toISOString();
    const target = { id: "1", name: "Primary fixture" };
    const job: Job = { id: "0123456789", planId: "p", action: "deploy", title: "deploy", state: "failed", code: "APPLY_UNVERIFIED", startedAt: at, finishedAt: at, steps: [{ target, state: "failed", code: "APPLY_UNVERIFIED" }] };
    if (call?.methodName === "main.DeskService.OperationList") return route.fulfill({ json: [job] });
    if (call?.methodName !== "main.DeskService.OperationResume") return route.fallback();
    compared.push(call.args[1]);
    return call.args[1] ? route.fulfill({ json: job }) : route.fulfill({ status: 400, json: { kind: "RuntimeError", message: "USERS_NOT_COMPARED" } });
  });
  await go(page, "Activity");
  await page.getByRole("button", { name: "Continue after checking state" }).click();
  const question = page.getByRole("group", { name: /Deploy XrayKeeper release/ });
  await expect(question.getByRole("button", { name: "Continue after checking state" })).toBeDisabled();
  await shot(page, "held-resume");
  await question.getByLabel("I compared the list of users, and it is right").check();
  await question.getByRole("button", { name: "Continue after checking state" }).click();
  await expect(question).toHaveCount(0);
  await expect.poll(() => compared).toEqual([false, true]);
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
  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
  await answer(page, "CopyStatus", (json) => ({ ...json, oldPassword: true, settingsUnreadable: true, remembered: false, lastAt: undefined, lastUnknown: true, due: true }));
  await page.reload();
  await expect(page.getByText("The settings of the copies are lost")).toBeVisible();
  await page.getByRole("button", { name: /The settings of the copies are lost/ }).click();
  await expect(dialog.getByText("Not known: the clock was wrong", { exact: false })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Remove it" })).toBeVisible();
  await expect(dialog.getByText("Newest copies of this workspace that stay in the folder: 10", { exact: false })).toBeVisible();
  await shot(page, "copy-problems");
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

test("a server that changes again before the yes shows the new difference", async ({ page }) => {
  await open(page);
  const adds = "users on this computer but not on the server; the next deploy adds them: dave";
  await answerOperation(page, "succeeded", undefined, `${adds}\nwarning: a line of a later Core`,
    `users on the server but not on this computer; the next deploy or user change removes them: erin\n${adds}\nwarning: another line of a later Core\nPrimary fixture accepts changes from this computer again. The next deploy or user change replaces what the other computer changed; to do it now, run \`xraykeeper deploy Primary fixture\``);
  await expect(page.getByRole("button", { name: /Primary fixture/ }).first()).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox").fill("Go on from this computer");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Server", exact: true }).selectOption("Primary fixture");
  await expect(dialog.getByRole("definition")).toHaveText(["dave"]);
  await expect(dialog.getByText("warning: a line of a later Core", { exact: true })).toBeVisible();
  await dialog.getByRole("textbox").fill("Primary fixture");
  await dialog.getByRole("button", { name: "Go on from this computer" }).click();
  await expect(dialog.getByRole("alert")).toContainText("changed again while you looked");
  await expect(dialog.getByRole("definition")).toHaveText(["erin", "dave"]);
  await expect(dialog.getByRole("status").last()).toHaveText("Also reportedwarning: another line of a later Core");
  await shot(page, "take-over-changed");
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
  // Only the changed text is sent, and Core keeps the other one.
  await dialog.getByLabel("Announcement").fill("");
  const sent = page.waitForRequest((request) => request.postDataJSON()?.args?.args?.[0]?.action === "subscription.set-info");
  await save.click();
  expect((await sent).postDataJSON().args.args[0].values).toEqual({ announce: "" });
  await expect(dialog.getByText("after they refresh the subscription", { exact: false })).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
  await contact.click();
  await expect(dialog.getByLabel("Announcement")).toHaveValue("", { timeout: 30_000 });
  await expect(dialog.getByLabel("Address for help")).toHaveValue("https://t.me/example");
  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
  // Texts that could not be read are not shown as empty ones, and nothing can be saved over them.
  await answer(page, "OperationResult", () => null);
  await contact.click();
  await expect(dialog.getByRole("alert")).toContainText("could not read its answer", { timeout: 30_000 });
  await expect(dialog.getByRole("textbox")).toHaveCount(0);
  await expect(save).toBeDisabled();
});

test("a certificate needs a yes to the terms and names the next step", async ({ page }) => {
  await open(page);
  await go(page, "Servers");
  await page.getByRole("button", { name: /Primary fixture/ }).first().click();
  const sent = await answerOperation(page, "succeeded", undefined,
    "note: fixture.invalid has several addresses (192.0.2.1, 2001:db8::1). All of them must lead to Primary fixture, also an IPv6 one, or the check can fail.\nPrimary fixture has a certificate for fixture.invalid, valid until 2027-03-20\nThe old files stay on the server with the ending .previous. If certbot got the old certificate, end its renewal too, or it comes back:\n  sudo certbot delete --cert-name fixture.invalid   (on the server)\nWith Ansible, also remove xraykeeper_camouflage_enabled from the inventory.\nnext: xraykeeper deploy Primary fixture (it starts the automatic renewal)\n");
  await page.getByRole("dialog").getByRole("button", { name: "Get a TLS certificate" }).click();
  const dialog = page.getByRole("dialog");
  const get = dialog.getByRole("button", { name: "Get the certificate" });
  await expect(get).toBeDisabled();
  await dialog.getByLabel("I accept the terms of Let's Encrypt").check();
  await shot(page, "certificate");
  await get.click();
  await expect(dialog.getByText("valid until 2027-03-20", { exact: false })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Review the deploy" })).toBeVisible();
  await expect(dialog.getByText("sudo certbot delete --cert-name fixture.invalid", { exact: true })).toBeVisible();
  await expect(dialog.getByText("192.0.2.1, 2001:db8::1", { exact: false })).toBeVisible();
  await expect(dialog.getByText("With Ansible, also remove", { exact: false })).toBeVisible();
  await shot(page, "certificate-ready");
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

test("removed people who can have access again are never shown as success", async ({ page }) => {
  await open(page);
  const text = "Backup fixture: the deploy failed; returning to the backup\nBackup fixture: WARNING: people whom you removed or disabled after this backup can have access to Backup fixture again, because the server did not take it away: no answer. Run `xraykeeper deploy 'Backup fixture'`; until it succeeds, their access is open\nBackup fixture: works again as before the deploy\nBackup fixture: a warning of a later Core\n";
  await answerOperation(page, "failed", "APPLY_UNVERIFIED", text);
  await serverAction(page, "Backup fixture", /Deploy XrayKeeper release/);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Review changes" }).click();
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 720, height: 560 });
  await dialog.getByRole("button", { name: "Apply changes" }).click();
  await expect(dialog.getByRole("alert").first()).toContainText("Removed people can have access to Backup fixture again");
  // Also in a small window the person sees it without scrolling.
  await expect(dialog.getByText("Removed people can have access to Backup fixture again")).toBeInViewport();
  await page.setViewportSize(size);
  await expect(dialog.getByText("Backup fixture: a warning of a later Core", { exact: true })).toBeVisible();
  await expect(dialog.locator(".desk-alert.ok")).toHaveCount(0);
  await shot(page, "access-open");
  await dialog.getByRole("button", { name: "Review the deploy of Backup fixture" }).click();
  // A new review, not the result of the failed one.
  await expect(dialog.getByRole("button", { name: "Review changes" })).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await go(page, "Activity");
  await page.getByRole("button", { name: "View result" }).click();
  await expect(dialog.getByRole("alert").first()).toContainText("Removed people can have access to Backup fixture again");
});

test("a note of Core after a good operation is shown", async ({ page }) => {
  await open(page);
  const note = "note: Backup fixture was adopted and waits for your answer, so this change does not reach it, and people keep their present access there. To take it into use: `xraykeeper server adopt --accept 'Backup fixture'`";
  await answerOperation(page, "succeeded", undefined, `saved\n${note}`);
  const dialog = page.getByRole("dialog");
  await go(page, "Users");
  await page.getByRole("searchbox").fill("bob");
  await page.getByRole("button", { name: "bob", exact: true }).click();
  await dialog.getByRole("button", { name: "More actions", exact: true }).click();
  await dialog.getByRole("button", { name: /^Disable access/ }).first().click();
  await dialog.getByRole("button", { name: "Review changes" }).click();
  await dialog.getByRole("button", { name: "Apply changes" }).click();
  await expect(dialog.locator(".desk-alert").getByText(note, { exact: true })).toBeVisible();
  await shot(page, "adopted-waits");
  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();

  await go(page, "Servers");
  await page.getByRole("button", { name: /Backup fixture/ }).first().click();
  await page.unrouteAll();
  await dialog.getByRole("button", { name: "Deploy settings", exact: true }).click();
  await dialog.getByLabel("Connection diagnostics").selectOption("off");
  await dialog.getByRole("button", { name: "Review the changes" }).click();
  await answerOperation(page, "succeeded", undefined, "XRAYKEEPER_CONNECTION_DIAGNOSTICS: basic -> off\nwarning: a line of a later Core\nsaved; apply with `xraykeeper deploy 'Backup fixture'`");
  await dialog.getByRole("button", { name: "Save the settings" }).click();
  await expect(dialog.getByText("warning: a line of a later Core", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();

  await page.unrouteAll();
  await go(page, "Users");
  await page.getByRole("button", { name: "Support contact and announcement", exact: true }).click();
  await dialog.getByLabel("Announcement").fill("Sunday");
  await answer(page, "OperationResult", (json) => ({ ...json, text: `${json.text}\nwarning: news of a later Core` }));
  await dialog.getByRole("button", { name: "Save and send" }).click();
  await expect(dialog.getByRole("status").last()).toHaveText("Also reportedwarning: news of a later Core", { timeout: 30_000 });
});

test("the wizard keeps the warnings of the steps that succeeded", async ({ page }) => {
  await open(page);
  const text: Record<string, string> = {
    "server.init": "installed\nwarning: a line of the installation",
    "server.test": "{}",
  };
  let job: Job | undefined;
  await page.route("**/wails/runtime", async (route) => {
    const call = route.request().postDataJSON()?.args;
    const at = new Date().toISOString();
    switch (call?.methodName) {
      case "main.DeskService.OperationPlan": {
        const { action } = call.args[0];
        const target = { id: "1", name: "New" };
        job = { id: action, planId: action, action, title: action, state: "succeeded", startedAt: at, finishedAt: at, steps: [{ target, state: "succeeded" }] };
        return route.fulfill({ json: { id: action, action, title: action, digest: "d", targets: [target], destructive: false, mutation: true, createdAt: at } });
      }
      case "main.DeskService.OperationStart": return route.fulfill({ json: job });
      case "main.DeskService.OperationList": return route.fulfill({ json: job ? [job] : [] });
      case "main.DeskService.OperationResult": {
        const id = call.args[0];
        if (id === "server.add") return route.fulfill({ status: 400, json: { kind: "RuntimeError", message: "x" } });
        if (id === "server.inspect") return route.fulfill({ json: { data: [{ fingerprint: "SHA256:fixture", line: "192.0.2.1 ssh-ed25519 fixture" }] } });
        return route.fulfill({ json: { text: text[id] ?? "" } });
      }
      default: return route.fallback();
    }
  });
  await go(page, "Servers");
  await page.getByRole("button", { name: /Add server/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("New");
  await dialog.getByLabel("Server address", { exact: true }).fill("192.0.2.1");
  await dialog.getByLabel("SSH username", { exact: true }).fill("operator");
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await dialog.getByRole("button", { name: "Trust this key and install" }).click();
  await expect(dialog.getByRole("button", { name: "Done", exact: true })).toBeVisible();
  await expect(dialog.getByText("warning: a line of the installation", { exact: true })).toBeVisible();
  // The report of one step could not be read: the step is not repeated, and the person hears it.
  await expect(dialog.getByText("a warning can be missing here", { exact: false })).toBeVisible();
  await shot(page, "wizard-warnings");
});

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";

const go = (page: Page, name: string) =>
  page.getByRole("navigation").getByRole("button", { name, exact: true }).click();

test("a visitor creates access, sees progress and gets a code, and the page talks to no other host", async ({ page, baseURL }) => {
  const outside: string[] = [];
  const errors: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith(baseURL!) && !request.url().startsWith("data:")) outside.push(request.url());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Access works" })).toBeVisible();
  await expect(page.getByText("Demo with sample data. Nothing leaves this page.")).toBeVisible();

  await go(page, "Users");
  await page.getByRole("button", { name: "Create and share" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "User", exact: true }).fill("mark");
  await dialog.getByRole("group", { name: "Traffic limit presets" }).getByRole("button", { name: "100 GB" }).click();
  await dialog.getByRole("button", { name: "Review changes" }).click();
  await dialog.getByRole("button", { name: "Apply changes" }).click();
  await expect(dialog.getByRole("heading", { name: "In progress" })).toBeVisible();
  await expect(dialog.getByRole("img", { name: "Scan to connect" })).toBeVisible({ timeout: 20_000 });
  // The code is what the visitor came for: on screen at once, with the log folded under it.
  await expect(dialog.getByRole("img", { name: "Scan to connect" })).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole("list", { name: "Progress" })).toBeHidden();
  await expect(dialog.getByText("This is a test code. It gives no access", { exact: false })).toBeVisible();
  await expect(dialog.getByText("Share this access only", { exact: false })).toHaveCount(0);
  await expect(dialog.getByRole("textbox", { name: "Share access" })).toHaveValue("https://agentram.github.io/xraykeeper/demo/code/");
  await dialog.locator("footer").getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("button", { name: "mark", exact: true })).toBeVisible();

  await go(page, "Activity");
  await expect(page.getByRole("row").filter({ hasText: "Create subscription" }).first()).toBeVisible();
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

test("a visitor adds a server and it joins the workspace", async ({ page }) => {
  await page.goto("/?theme=light");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await go(page, "Servers");
  await page.getByRole("button", { name: "Add server", exact: false }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("oslo");
  await dialog.getByLabel(/address/i).first().fill("203.0.113.10");
  await dialog.getByLabel("Connection domain").fill("oslo.example.com");
  await dialog.getByLabel("SSH key file", { exact: true }).fill("~/.ssh/id_ed25519");
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await dialog.getByRole("button", { name: "Trust this key and install", exact: true }).click();
  await expect(dialog.getByRole("heading", { level: 2, name: "XrayKeeper is installed" })).toBeVisible({ timeout: 25_000 });
  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "Norway oslo", exact: true })).toBeVisible();
});

test("a visitor turns on a connection method and compares all of them", async ({ page }) => {
  await page.goto("/");
  await go(page, "Servers");
  await page.getByRole("button", { name: /helsinki/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Turn on: XHTTP + TLS" }).click();
  await expect(dialog.getByText("Links that people have keep working.")).toBeVisible();
  await dialog.getByRole("button", { name: "Turn on and apply" }).click();
  await expect(dialog.getByText("XHTTP + TLS is on, and the server uses it.")).toBeVisible({ timeout: 20_000 });
  await dialog.getByRole("button", { name: "Back to the server" }).click();
  await dialog.getByLabel("Check as").selectOption("alex");
  await dialog.getByRole("button", { name: "Check all methods" }).click();
  await expect(dialog.getByRole("table", { name: "Which method works best from here?" }).getByRole("rowheader")).toHaveText([/^Hysteria2/, /^TLS/, /^XHTTP \+ TLS/], { timeout: 20_000 });
});

test("the demo starts in the language and theme of the page that embeds it", async ({ page }) => {
  await page.goto("/?lang=ru&theme=dark");
  await expect(page.getByRole("heading", { level: 1, name: "Доступ работает" })).toBeVisible();
  await expect(page.getByText("Демо на вымышленных данных", { exact: false })).toBeVisible();
});

test("the recorded catalog holds nothing of the computer it was made on", () => {
  const text = readFileSync(new URL("./catalog.json", import.meta.url), "utf8");
  const fields = JSON.parse(text).flatMap((action: { fields?: { name: string; default?: string }[] }) => action.fields ?? []);
  const users = fields.filter((field: { name: string }) => field.name === "ssh-user").map((field: { default?: string }) => field.default || "root");
  expect(new Set(users)).toEqual(new Set(["root"]));
  expect(text).not.toContain(homedir());
  if (!["root", "runner"].includes(userInfo().username)) expect(text).not.toContain(userInfo().username);
});

test("the demo carries the licenses of its libraries", async ({ request }) => {
  const text = await (await request.get("/licenses.md")).text();
  for (const name of ["react", "react-dom", "scheduler"]) expect(text).toContain(`## ${name} - `);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { isPaletteShortcut, paletteResults, paletteShortcut } from "./palette.ts";

const items = [
  { id: "view.users", label: "Users", detail: "Go to" },
  { id: "user.add", label: "Add user", detail: "Create a user" },
  { id: "server.logs", label: "View logs", detail: "Shows recent log entries", keywords: "xraykeeper server logs" },
  { id: "deploy", label: "Apply server configuration", detail: "Deploys over SSH" },
];

test("labels that start with the query come first", () => {
  assert.deepEqual(paletteResults("user", items).map((i) => i.id), ["view.users", "user.add"]);
  assert.deepEqual(paletteResults("add", items).map((i) => i.id), ["user.add"]);
});

test("ids, details and command keywords also match", () => {
  assert.deepEqual(paletteResults("ssh", items).map((i) => i.id), ["deploy"]);
  assert.deepEqual(paletteResults("xraykeeper server", items).map((i) => i.id), ["server.logs"]);
  assert.deepEqual(paletteResults("nothing", items), []);
});

test("an empty query lists items in their order, up to the limit", () => {
  assert.deepEqual(paletteResults("  ", items, 2).map((i) => i.id), ["view.users", "user.add"]);
});

test("Cmd+K and Ctrl+K open the palette, other chords do not", () => {
  const key = { key: "k", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false };
  assert.equal(isPaletteShortcut({ ...key, metaKey: true }), true);
  assert.equal(isPaletteShortcut({ ...key, ctrlKey: true, key: "K" }), true);
  assert.equal(isPaletteShortcut(key), false);
  assert.equal(isPaletteShortcut({ ...key, metaKey: true, shiftKey: true }), false);
});

test("the shortcut is written as on the keyboard of the person", () => {
  assert.equal(paletteShortcut("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"), "⌘K");
  assert.equal(paletteShortcut("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "Ctrl K");
  assert.equal(paletteShortcut("Mozilla/5.0 (X11; Linux x86_64)"), "Ctrl K");
});

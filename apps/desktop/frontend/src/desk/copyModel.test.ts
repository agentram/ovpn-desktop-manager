import { test } from "node:test";
import { strict as assert } from "node:assert";
import { asksToCompare, copyAge, copyNotice, heldState, passwordProblem, restoreTodo, sendsSubscriptions } from "./copyModel.ts";
import type { CopyStatus } from "./api";

const status = (change: Partial<CopyStatus> = {}): CopyStatus => ({
  settings: { folder: "/copies", every: "weekly", keep: 10, withKeys: false },
  remembered: true, folderMissing: false, running: false, due: false, deliveryHeld: false,
  lastUnknown: false, settingsUnreadable: false, oldPassword: false, restoring: false, ...change,
});

test("the overview is quiet about copies unless something needs the person", () => {
  assert.equal(copyNotice(null, 2), null);
  assert.equal(copyNotice(status(), 2), null);
  assert.equal(copyNotice(status({ due: true }), 0), null);
  assert.equal(copyNotice(status({ due: true }), 2), "never");
  assert.equal(copyNotice(status({ due: true, lastAt: "2026-10-01T00:00:00Z" }), 2), "old");
  assert.equal(copyNotice(status({ due: true, lastUnknown: true }), 2), "clock");
  assert.equal(copyNotice(status({ settingsUnreadable: true }), 2), "settings");
  assert.equal(copyNotice(status({ restoring: true, due: true }), 2), null);
  const at = "2026-12-01T00:00:00Z";
  assert.equal(copyNotice(status({ failure: { code: "COMMAND_FAILED", at } }), 2), "failed");
  assert.equal(copyNotice(status({ failure: { code: "COPY_FOLDER_MISSING", at }, folderMissing: true }), 2), "folderAway");
  // The drive is back: the next automatic copy clears the note by itself.
  assert.equal(copyNotice(status({ failure: { code: "COPY_FOLDER_MISSING", at } }), 2), null);
  // A folder that is away between two copies is no reason to say anything.
  assert.equal(copyNotice(status({ folderMissing: true }), 2), null);
});

test("the age of a copy is in the language of the page", () => {
  const now = Date.parse("2026-12-26T12:00:00Z");
  assert.equal(copyAge("2026-12-23T12:00:00Z", "en", now), "3 days ago");
  assert.equal(copyAge("2026-12-23T12:00:00Z", "ru", now), "3 дня назад");
  assert.equal(copyAge("2026-12-26T09:00:00Z", "en", now), "3 hours ago");
  assert.equal(copyAge("2026-12-26T12:00:30Z", "en", now), "this minute");
  assert.equal(copyAge(undefined, "en", now), "");
});

test("a new password is long enough and typed twice", () => {
  assert.equal(passwordProblem("eleven char", "eleven char"), "short");
  assert.equal(passwordProblem("twelve chars", "twelve char"), "different");
  assert.equal(passwordProblem("twelve chars", "twelve chars"), null);
  assert.equal(passwordProblem("пароль дома!", "пароль дома!"), null);
});

test("what is left after a restore names the server and the step", () => {
  const lines = [
    "node: its SSH key is not here. Copy it to /home/me/.ssh/id, or run `xraykeeper server set-ssh node --ssh-identity <key>`.",
    "node: it was opened with a key of the SSH agent. Add this key to the agent here.",
    "my node: its host key was not saved. Run `xraykeeper server inspect --host 192.0.2.1`, compare the fingerprint, then `xraykeeper server set-ssh 'my node' --trust-fingerprint SHA256:...`.",
    "entry: run `xraykeeper config validate --server entry` once to download its routing lists.",
    "the server keys are encrypted, and XrayKeeper reads the secret key only from /a. Copy /b there.",
    "something new.",
  ];
  assert.deepEqual(lines.map((line) => restoreTodo(line).kind), ["sshKey", "sshAgent", "hostKey", "routing", "secretKey", undefined]);
  assert.deepEqual(lines.map((line) => restoreTodo(line).server), ["node", "node", "my node", "entry", undefined, undefined]);
  assert.equal(restoreTodo(lines[0]).path, "/home/me/.ssh/id");
  assert.equal(restoreTodo("node: its SSH key is not here. Copy it to '/a b/id', or run `x`.").path, "/a b/id");
});

test("subscriptions count as waiting until Desk knows better", () => {
  assert.equal(heldState(status(), true), "no");
  assert.equal(heldState(status({ deliveryHeld: true }), true), "yes");
  // Before the first answer, after a failed one and during a restore.
  assert.equal(heldState(null, true), "unknown");
  assert.equal(heldState(status(), false), "unknown");
  assert.equal(heldState(status({ restoring: true }), true), "unknown");
});

test("each operation that sends subscriptions asks for the comparison", () => {
  const servers = [{ name: "entry", delivery: true }, { name: "node" }];
  for (const action of ["deploy", "server.init", "server.ha-apply", "update.apply", "server.monitor.telegram-setup"]) {
    assert.equal(sendsSubscriptions(action, ["node", "entry"], servers), true, action);
    assert.equal(sendsSubscriptions(action, ["node"], servers), false, action);
  }
  assert.equal(sendsSubscriptions("subscription.sync", [], servers), true);
  assert.equal(sendsSubscriptions("doctor", ["entry"], servers), false);
  assert.equal(asksToCompare(new Error("USERS_NOT_COMPARED")), true);
  assert.equal(asksToCompare(new Error("DELIVERY_STATE_UNKNOWN")), true);
  assert.equal(asksToCompare(new Error("DELIVERY_HELD")), false);
});

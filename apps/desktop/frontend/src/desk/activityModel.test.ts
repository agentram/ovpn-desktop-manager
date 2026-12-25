import { test } from "node:test";
import assert from "node:assert/strict";
import { canDismiss, filterJobs, followUp, groupByDay, loadDismissed, saveDismissed } from "./activityModel.ts";
import type { Job } from "./api";

const job = (id: string, action: string, state: string, startedAt: string): Job => ({
  id, planId: id, action, title: action, state, startedAt, steps: [],
});
const jobs = [
  job("1", "user.add", "succeeded", "2026-12-09T09:00:00Z"),
  job("2", "doctor", "failed", "2026-12-09T08:00:00Z"),
  job("3", "deploy", "partial", "2026-12-08T22:00:00Z"),
  job("4", "server.status", "succeeded", "2026-12-01T10:00:00Z"),
];
const reads = new Set(["doctor", "server.status"]);

test("filters split changes from checks and collect what needs attention", () => {
  const all = filterJobs(jobs, "all", reads);
  assert.deepEqual(all.counts, { all: 4, attention: 2, changes: 2, checks: 2, dismissed: 0 });
  assert.deepEqual(filterJobs(jobs, "attention", reads).rows.map((j) => j.id), ["2", "3"]);
  assert.deepEqual(filterJobs(jobs, "changes", reads).rows.map((j) => j.id), ["1", "3"]);
  assert.deepEqual(filterJobs(jobs, "checks", reads).rows.map((j) => j.id), ["2", "4"]);
});

test("operations are grouped by UTC day, newest first", () => {
  const groups = groupByDay([jobs[3], jobs[1], jobs[2], jobs[0]], new Date("2026-12-09T12:00:00Z"));
  assert.deepEqual(groups.map((g) => [g.day, g.jobs.map((j) => j.id)]), [
    ["today", ["1", "2"]],
    ["yesterday", ["3"]],
    ["2026-12-01", ["4"]],
  ]);
});

test("dismissed operations leave every filter and show only under Dismissed", () => {
  const dismissed = new Set(["2"]);
  const all = filterJobs(jobs, "all", reads, dismissed);
  assert.deepEqual(all.rows.map((j) => j.id), ["1", "3", "4"]);
  assert.deepEqual(all.counts, { all: 3, attention: 1, changes: 2, checks: 1, dismissed: 1 });
  assert.deepEqual(filterJobs(jobs, "attention", reads, dismissed).rows.map((j) => j.id), ["3"]);
  assert.deepEqual(filterJobs(jobs, "dismissed", reads, dismissed).rows.map((j) => j.id), ["2"]);
});

test("only finished operations that need attention can be dismissed", () => {
  assert.equal(canDismiss(job("a", "deploy", "failed", "")), true);
  assert.equal(canDismiss(job("b", "deploy", "partial", "")), true);
  assert.equal(canDismiss(job("c", "deploy", "running", "")), false);
  assert.equal(canDismiss(job("d", "deploy", "succeeded", "")), false);
});

test("a user create that failed with APPLY_UNVERIFIED is created again, not resumed", () => {
  const failed = (action: string, code?: string): Job => ({ ...job("x", action, "failed", ""), code });
  assert.equal(followUp(failed("user.subscription.create", "APPLY_UNVERIFIED")), "recreate");
  assert.equal(followUp(failed("user.add", "APPLY_UNVERIFIED")), "recreate");
  assert.equal(followUp(failed("user.subscription.create", "SSH_UNREACHABLE")), "resume");
  assert.equal(followUp(failed("deploy", "APPLY_UNVERIFIED")), "resume");
  assert.equal(followUp(job("y", "deploy", "succeeded", "")), null);
  assert.equal(followUp(job("z", "deploy", "running", "")), null);
});

test("dismissed ids survive a restart and bad storage reads as empty", () => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) };
  saveDismissed(new Set(["a", "b"]), storage);
  assert.deepEqual([...loadDismissed(storage)], ["a", "b"]);
  values.set("xraykeeper-desk.dismissed-operations", "{not json");
  assert.equal(loadDismissed(storage).size, 0);
});

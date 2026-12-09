import { test } from "node:test";
import assert from "node:assert/strict";
import { filterJobs, groupByDay } from "./activityModel.ts";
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
  assert.deepEqual(all.counts, { all: 4, attention: 2, changes: 2, checks: 2 });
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

import { test } from "node:test";
import assert from "node:assert/strict";
import { elapsed, emptyLog, jobDuration, jobFraction, observeJob, observeJobs, stepSince } from "./operationLog.ts";
import type { Job } from "./api";

const start = Date.parse("2030-01-10T12:00:00Z");
const remove = (state: string, steps: [string, string][], extra: Partial<Job> = {}): Job => ({
  id: "job-1", planId: "plan-1", action: "user.rm", title: "user.rm", state,
  startedAt: new Date(start).toISOString(),
  steps: steps.map(([name, stepState]) => ({ target: { id: name, name }, state: stepState })),
  ...extra,
});

test("the log records each step's state change at the time Desk saw it", () => {
  const log = emptyLog();
  observeJobs(log, [remove("running", [["Primary", "queued"], ["Backup", "queued"]])], start + 500);
  observeJobs(log, [remove("running", [["Primary", "backing_up"], ["Backup", "queued"]])], start + 2_000);
  observeJobs(log, [remove("running", [["Primary", "backing_up"], ["Backup", "queued"]])], start + 4_000);
  observeJobs(log, [remove("running", [["Primary", "applying"], ["Backup", "queued"]])], start + 6_000);
  const { finished } = observeJobs(
    log,
    [remove("succeeded", [["Primary", "succeeded"], ["Backup", "succeeded"]], { finishedAt: new Date(start + 9_000).toISOString() })],
    start + 10_000,
  );
  assert.deepEqual(log.entries.get("job-1"), [
    { at: start, state: "running" },
    { at: start + 2_000, target: "Primary", state: "backing_up", code: undefined },
    { at: start + 6_000, target: "Primary", state: "applying", code: undefined },
    // Core finished at 9 s and Desk saw it at 10 s: the last steps ended by 9 s, like the job.
    { at: start + 9_000, target: "Primary", state: "succeeded", code: undefined },
    { at: start + 9_000, target: "Backup", state: "succeeded", code: undefined },
    { at: start + 9_000, state: "succeeded", code: undefined },
  ]);
  assert.deepEqual(finished.map((job) => job.id), ["job-1"]);
  assert.equal(stepSince(log.entries.get("job-1"), "Primary", "succeeded"), start + 9_000);
});

test("operations that finished before Desk saw them are not followed", () => {
  const log = emptyLog();
  const { changed, finished } = observeJobs(log, [remove("failed", [["Primary", "failed"]])], start);
  assert.equal(changed, false);
  assert.deepEqual(finished, []);
  assert.equal(log.entries.size, 0);
});

test("a job first seen mid-run starts its log at its start with the states already reached", () => {
  const entries = observeJob(undefined, remove("running", [["Primary", "succeeded"], ["Backup", "applying"]]), start + 30_000);
  assert.deepEqual(entries.map((entry) => [entry.at - start, entry.target, entry.state]), [
    [0, undefined, "running"],
    [30_000, "Primary", "succeeded"],
    [30_000, "Backup", "applying"],
  ]);
});

test("progress moves within a step and elapsed time reads as a clock", () => {
  assert.equal(jobFraction(remove("running", [["Primary", "queued"]])), 0);
  assert.equal(jobFraction(remove("running", [["Primary", "backing_up"]])), 0.25);
  assert.equal(jobFraction(remove("running", [["Primary", "succeeded"], ["Backup", "applying"]])), 0.75);
  assert.equal(jobFraction(remove("failed", [["Primary", "failed"], ["Backup", "cancelled"]])), 1);
  assert.equal(elapsed(52_400), "0:52");
  assert.equal(elapsed(61_000), "1:01");
  assert.equal(elapsed(3_725_000), "1:02:05");
  assert.equal(jobDuration(remove("running", []), start + 42_000), 42_000);
  assert.equal(jobDuration(remove("succeeded", [], { finishedAt: new Date(start + 52_000).toISOString() }), start + 99_000), 52_000);
});

test("a queued job logs its wait, then its start once", () => {
  const log = emptyLog();
  observeJobs(log, [remove("queued", [["Primary", "queued"]])], start + 100);
  observeJobs(log, [remove("running", [["Primary", "backing_up"]])], start + 2_000);
  observeJobs(log, [remove("running", [["Primary", "applying"]])], start + 4_000);
  assert.deepEqual(log.entries.get("job-1")?.map((entry) => [entry.target, entry.state]), [
    [undefined, "queued"],
    // The start is logged before the first step seen with it.
    [undefined, "running"],
    ["Primary", "backing_up"],
    ["Primary", "applying"],
  ]);
});

test("a stale copy of a finished job does not report its end twice, a resumed run does", () => {
  const log = emptyLog();
  const ended = { finishedAt: new Date(start + 5_000).toISOString() };
  observeJobs(log, [remove("running", [["Primary", "running"]])], start + 1_000);
  assert.equal(observeJobs(log, [remove("succeeded", [["Primary", "succeeded"]], ended)], start + 6_000).finished.length, 1);
  // A late start response puts the running copy back for one poll.
  observeJobs(log, [remove("running", [["Primary", "running"]])], start + 6_500);
  assert.equal(observeJobs(log, [remove("succeeded", [["Primary", "succeeded"]], ended)], start + 8_000).finished.length, 0);
  // A resumed run ends at its own time.
  observeJobs(log, [remove("queued", [["Primary", "queued"]])], start + 9_000);
  const again = { finishedAt: new Date(start + 12_000).toISOString() };
  assert.equal(observeJobs(log, [remove("succeeded", [["Primary", "succeeded"]], again)], start + 13_000).finished.length, 1);
});

test("the log keeps the most recent operations and never drops a running one", () => {
  const log = emptyLog();
  const job = (id: string, state: string) => ({ ...remove(state, [["Primary", state === "running" ? "applying" : "succeeded"]]), id });
  const running = job("still-running", "running");
  observeJobs(log, [running], start);
  for (let index = 0; index < 120; index++) {
    observeJobs(log, [running, job(`job-${index}`, "running")], start + index);
    observeJobs(log, [running, job(`job-${index}`, "succeeded")], start + index + 1);
  }
  assert.ok(log.jobs.size <= 100);
  assert.ok(log.entries.has("still-running"));
  assert.ok(log.entries.has("job-119"));
  assert.ok(!log.entries.has("job-0"));
});

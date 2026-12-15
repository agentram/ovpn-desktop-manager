import { test } from "node:test";
import assert from "node:assert/strict";
import type { Job, ProgressEvent } from "./api.ts";
import { currentPhase, phaseLine } from "./phase.ts";
import { phaseCopy } from "./strings/index.ts";

const start = Date.parse("2026-12-15T10:00:00Z");
const at = (s: number) => new Date(start + s * 1000).toISOString();
function job(progress: ProgressEvent[] | undefined, state = "running"): Job {
  return {
    id: "j1", planId: "p1", action: "user.add", title: "Add user", state, startedAt: at(0),
    steps: [{ target: { id: "s1", name: "germany-1" }, state: "running" }], progress,
  };
}

test("without Core's in-step events the panel keeps naming steps", () => {
  assert.equal(currentPhase(job(undefined)), undefined);
  assert.equal(currentPhase(job([])), undefined);
  assert.equal(phaseLine(job(undefined), "en", start), "");
});

test("the step that started last and has not ended is what happens now, timed from its start", () => {
  const events: ProgressEvent[] = [
    { server: "germany-1", step: "lock", state: "started", at: at(0) },
    { server: "germany-1", step: "lock", state: "succeeded", at: at(1), durationMs: 1000 },
    { server: "germany-1", step: "backup.remote", state: "started", at: at(2) },
  ];
  assert.deepEqual(currentPhase(job(events)), { server: "germany-1", step: "backup.remote", since: start + 2000 });
  assert.equal(phaseLine(job(events), "en", start + 8000), "Backing up the server on germany-1 · 0:06");
  assert.equal(phaseLine(job(events), "ru", start + 8000), "Делаем резервную копию сервера · germany-1 · 0:06");
});

test("a retry keeps the step's time and names the attempt", () => {
  const events: ProgressEvent[] = [
    { server: "germany-1", step: "config.persist", state: "started", at: at(0) },
    { server: "germany-1", step: "config.persist", state: "retrying", attempt: 1, at: at(4), message: "connection reset" },
  ];
  assert.equal(phaseLine(job(events), "en", start + 5000), "Saving the configuration on germany-1 · 0:05 · attempt 2");
});

test("an ended step or an ended operation shows nothing in progress", () => {
  const events: ProgressEvent[] = [
    { server: "germany-1", step: "backup.remote", state: "started", at: at(0) },
    { server: "germany-1", step: "backup.remote", state: "failed", at: at(3), message: "timeout" },
  ];
  assert.equal(currentPhase(job(events)), undefined);
  assert.equal(currentPhase(job([{ server: "germany-1", step: "verify", state: "started", at: at(0) }], "succeeded")), undefined);
});

test("a step without a server and an unknown step read plainly, never as Core's names", () => {
  const events: ProgressEvent[] = [{ step: "subscriptions.refresh", state: "started", at: at(0) }];
  assert.equal(phaseLine(job(events), "en", start + 1000), "Updating subscriptions · 0:01");
  const unknown: ProgressEvent[] = [{ server: "germany-1", step: "something.new", state: "started", at: at(0) }];
  assert.equal(phaseLine(job(unknown), "ru", start), "Выполняется · germany-1 · 0:00");
});

test("every step Core reports has a plain name in each language", () => {
  const steps = Object.keys(phaseCopy("en").names);
  assert.equal(steps.length, 12);
  for (const language of ["en", "ru", "zh"] as const) {
    for (const step of steps) {
      const name = phaseCopy(language).names[step];
      assert.ok(name && name !== step && !name.includes("."), `${language} ${step}`);
    }
  }
});

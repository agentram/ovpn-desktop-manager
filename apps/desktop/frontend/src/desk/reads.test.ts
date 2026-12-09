import { test } from "node:test";
import assert from "node:assert/strict";
import { dueReads, readAttempts, readFailure } from "./reads.ts";

test("a single failed read is retried before it is reported", () => {
  const first = readFailure(0);
  assert.equal(first.report, false);
  assert.ok(first.retryAfterMs && first.retryAfterMs > 0);
  const second = readFailure(first.failures);
  assert.equal(second.failures, readAttempts);
  assert.equal(second.report, true);
  assert.equal(second.retryAfterMs, null);
  assert.equal(readFailure(second.failures).report, true);
});

test("one schedule reads each source at its own pace", () => {
  const last = { jobs: 0, telemetry: 0, history: 0, inventory: 0 };
  assert.deepEqual(dueReads(1000, last, false), []);
  assert.deepEqual(dueReads(2000, last, false), ["jobs"]);
  assert.deepEqual(dueReads(5000, last, false).sort(), ["history", "jobs", "telemetry"]);
  assert.deepEqual(dueReads(30000, last, false).sort(), ["history", "inventory", "jobs", "telemetry"]);
  assert.deepEqual(dueReads(0, {}, false).sort(), ["history", "inventory", "jobs", "telemetry"]);
});

test("a hidden window keeps only telemetry, which keeps checks running", () => {
  assert.deepEqual(dueReads(60000, { telemetry: 0 }, true), ["telemetry"]);
  assert.deepEqual(dueReads(1000, { telemetry: 0 }, true), []);
});

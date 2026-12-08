import { test } from "node:test";
import assert from "node:assert/strict";
import { readAttempts, readFailure } from "./reads.ts";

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

import { test } from "node:test";
import { strict as assert } from "node:assert";
import { PanelJobs, trimToasts } from "./panelJobs.ts";
import type { Job } from "./api.ts";

const job = (id: string, state = "succeeded") => ({ id, action: "user.rm", title: "", state, startedAt: "", steps: [] }) as unknown as Job;

test("an operation ending in its open panel is not reported again", () => {
  const panels = new PanelJobs();
  panels.started("a");
  assert.deepEqual(panels.unseen([job("a")]), []);
});

test("an operation left to run in the background is reported when it ends", () => {
  const panels = new PanelJobs();
  panels.started("a");
  panels.closed(["a"]);
  assert.deepEqual(panels.unseen([job("a")]).map((item) => item.id), ["a"]);
});

test("a panel that showed the end first keeps a slower poll from reporting it", () => {
  const panels = new PanelJobs();
  panels.started("wizard");
  panels.ended("wizard");
  panels.closed(["wizard"]);
  assert.deepEqual(panels.unseen([job("wizard")]), []);
});

test("a shown end covers one later report only, and only for a while", () => {
  const panels = new PanelJobs();
  panels.started("a");
  panels.ended("a", 1_000);
  panels.closed(["a"]);
  assert.deepEqual(panels.unseen([job("a")], 2_000), []);
  // Resumed from Activity under the same id, its next end is reported.
  assert.deepEqual(panels.unseen([job("a", "failed")], 60_000).map((item) => item.id), ["a"]);
  // An end the workspace never saw run does not linger either.
  panels.started("b");
  panels.ended("b", 1_000);
  panels.closed(["b"]);
  assert.deepEqual(panels.unseen([job("b")], 40_000).map((item) => item.id), ["b"]);
});

test("closing one panel leaves another panel's operation alone", () => {
  const panels = new PanelJobs();
  panels.started("a");
  panels.started("b");
  panels.closed(["a"]);
  assert.deepEqual(panels.unseen([job("a"), job("b")]).map((item) => item.id), ["a"]);
});

test("an operation resumed in a panel is followed again", () => {
  const panels = new PanelJobs();
  panels.started("a");
  panels.ended("a");
  panels.closed(["a"]);
  panels.started("a");
  panels.closed(["a"]);
  assert.deepEqual(panels.unseen([job("a", "failed")]).map((item) => item.id), ["a"]);
});

test("too many notifications drop successes before failures", () => {
  const list = [job("s1"), job("s2"), job("f1", "failed"), job("s3"), job("f2", "failed")];
  assert.deepEqual(trimToasts(list).map((item) => item.id), ["s1", "f1", "f2"]);
  assert.deepEqual(trimToasts([job("f1", "failed"), job("f2", "failed"), job("f3", "failed"), job("f4", "failed")]).map((item) => item.id), ["f1", "f2", "f3"]);
  assert.deepEqual(trimToasts([job("s1")]).map((item) => item.id), ["s1"]);
});

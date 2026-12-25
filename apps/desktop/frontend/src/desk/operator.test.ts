import { test } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "../api";
import type { Action, Job, ServerLive } from "./api";
import { serverSignal } from "./haModel.ts";
import { actionValues, commandPreview, commandHelp, deployCommand, diagnosticChecks, diagnosticCode, operationProgress, profileRows, requiresSeparateDeploy } from "./operator.ts";

test("progress preserves unfinished and failed steps separately from success", () => {
  const steps = [
    { target: { id: "one", name: "First" }, state: "succeeded" },
    { target: { id: "two", name: "Second" }, state: "backing_up" },
    { target: { id: "three", name: "Third" }, state: "queued" },
  ];
  const job = { state: "running", steps } as Job;
  assert.deepEqual(operationProgress(job), { finished: 1, total: 3, current: steps[1] });
  job.steps[1].state = "recovery_required";
  assert.deepEqual(operationProgress(job), { finished: 2, total: 3, current: undefined });
});

test("missing and failed telemetry describe the evidence instead of implying offline", () => {
  const server = { enabled: true, role: "vpn" } as Server;
  const live = { checkedAt: new Date().toISOString() } as ServerLive;
  assert.equal(serverSignal(server).key, "unknown");
  assert.deepEqual(serverSignal(server, { ...live, state: "unreachable" }), { key: "agentUnavailable", tone: "warn" });
  assert.equal(serverSignal(server, { ...live, state: "failed" }).key, "xrayUnavailable");
  assert.equal(serverSignal(server, { ...live, state: "online" }).key, "xrayReady");
});

test("CLI help and examples contain only command names and placeholders", () => {
  const doctor = { id: "doctor", fields: [{ name: "json" }], arguments: [{ name: "server" }] } as Action;
  assert.equal(commandHelp({ id: "server.status" }), "xraykeeper server status --help");
  assert.equal(commandPreview(doctor, { json: "true" }, []), "xraykeeper doctor <server> --json=true");
  assert.equal(commandPreview(doctor, { json: "true" }, ["Team One"]), "xraykeeper doctor 'Team One' --json=true");
  const unsafe = { ...doctor, fields: [...doctor.fields, { name: "token", secret: true }, { name: "ssh-identity" }] } as Action;
  assert.equal(
    commandPreview(unsafe, { token: "never-print", "ssh-identity": "private-file" }, ["-tricky"]),
    "xraykeeper doctor --token=<token> --ssh-identity=<ssh-identity> -- -tricky",
  );
  assert.equal(deployCommand("O'Reilly"), `xraykeeper deploy 'O'"'"'Reilly'`);
  assert.equal(requiresSeparateDeploy("server.set-xray-version"), true);
  assert.deepEqual(actionValues(doctor, { server: "fixture" }), { json: "true", server: "fixture" });
  assert.deepEqual(actionValues({ ...doctor, fields: [] }), {});
  assert.equal(diagnosticCode(new Error("WORKER_UNAVAILABLE")), "WORKER_UNAVAILABLE");
  assert.equal(diagnosticCode(new Error("private details: /example")), undefined);
});

test("diagnostic checks validate the report and tolerate plain text output", () => {
  const check = { name: "Agent", status: "warn", message: "Sample detail" };
  assert.deepEqual(diagnosticChecks({ text: JSON.stringify({ checks: [check, null, { ...check, status: "other" }] }) }), [check]);
  assert.deepEqual(diagnosticChecks({ text: "plain line output" }), []);
  assert.deepEqual(diagnosticChecks({ data: { checks: [check] } }), [check]);
});

test("native profile rows reject malformed data and keep terminal fallback available", () => {
  const profile = { name: "fixture-profile", status: "fallback", port: 443, enabled: true, primary: false, description: "Test profile." };
  assert.deepEqual(profileRows({ data: { profiles: [profile, { ...profile, port: "443" }] } }), [profile]);
  assert.deepEqual(profileRows({ text: "wide profile table" }), []);
});

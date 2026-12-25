import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMonitorStatus, saveReading, savedReading } from "./monitorModel.ts";

const header = "NAME   IMAGE   COMMAND   SERVICE   CREATED   STATUS   PORTS";
// Compose sets container_name, so NAME is xraykeeper-<service> (the bot is xraykeeper-telegram-bot).
const row = (service: string, status: string) =>
  `${service.startsWith("xraykeeper-") ? service : `xraykeeper-${service}`}   prom/image:v1   "/bin/run"   ${service}   2 hours ago   ${status}   `;
const at = "2026-12-09T10:00:00Z";

test("all services up with the bot means monitoring and Telegram work", () => {
  const text = [header, ...["prometheus", "alertmanager", "grafana", "node-exporter", "cadvisor"].map((s) => row(s, "Up 2 hours (healthy)")), row("xraykeeper-telegram-bot", "Up 2 hours")].join("\n");
  assert.deepEqual(parseMonitorStatus(text, at), { checkedAt: at, state: "running", telegram: true, down: [] });
});

test("a stack without a bot token runs without Telegram", () => {
  const text = [header, ...["prometheus", "alertmanager", "grafana", "node-exporter", "cadvisor"].map((s) => row(s, "Up 5 minutes"))].join("\n");
  const reading = parseMonitorStatus(text, at);
  assert.equal(reading.state, "running");
  assert.equal(reading.telegram, false);
});

test("exited or missing services are reported as down", () => {
  const text = [header, row("prometheus", "Up 1 hour"), row("grafana", "Exited (1) 3 minutes ago")].join("\n");
  const reading = parseMonitorStatus(text, at);
  assert.equal(reading.state, "partial");
  assert.deepEqual(reading.down, ["alertmanager", "grafana", "node-exporter", "cadvisor"]);
  assert.equal(parseMonitorStatus(header, at).state, "off");
  assert.equal(parseMonitorStatus("", at).state, "off");
});

test("the last reading is kept per server and ignores broken values", () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  assert.equal(savedReading("1", storage), null);
  saveReading("1", { checkedAt: at, state: "running", telegram: false, down: [] }, storage);
  assert.equal(savedReading("1", storage)?.state, "running");
  assert.equal(savedReading("2", storage), null);
  store.set("xraykeeper-desk-monitor:3", "{broken");
  assert.equal(savedReading("3", storage), null);
});

test("unhealthy, paused and restarting services count as down", () => {
  const ok = ["prometheus", "alertmanager", "node-exporter"].map((s) => row(s, "Up 2 hours"));
  const text = [header, ...ok, row("grafana", "Up 2 hours (unhealthy)"), row("cadvisor", "Restarting (1) 5 seconds ago"), row("xraykeeper-telegram-bot", "Up 1 hour (Paused)")].join("\n");
  const reading = parseMonitorStatus(text, at);
  assert.deepEqual([reading.state, reading.down, reading.telegram], ["partial", ["grafana", "cadvisor"], false]);
});

import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { addressProblem, announceProblem, parseCertificate, parseDifference, parseSettings, operationNotes, differenceChanged, infoOther, infoValues, settingsOther, secretCommand, settingArguments, settingChanges, settingList, settingProblem } from "./serverTasksModel.ts";

const setting = (name: string) => settingList.find((item) => item.name === name)!;

test("the settings of a server are read as Core prints them", () => {
  const reading = parseSettings([
    "read from the server; the next deploy or user change saves them in the workspace",
    "settings of node:",
    "  XRAYKEEPER_CONNECTION_DIAGNOSTICS=debug",
    "  XRAYKEEPER_TELEGRAM_BOT_TOKEN=set",
    "  XRAYKEEPER_GRAFANA_PORT=3100 (from this terminal, for this command only)",
    "  XRAYKEEPER_FUTURE=1",
    "  everything else has its default value",
    "changed after the last deploy: XRAYKEEPER_CONNECTION_DIAGNOSTICS, XRAYKEEPER_FUTURE; apply with `xraykeeper deploy node`",
  ].join("\n"))!;
  assert.deepEqual(reading.values, { CONNECTION_DIAGNOSTICS: "debug", TELEGRAM_BOT_TOKEN: "set", FUTURE: "1" });
  assert.deepEqual(reading.unknown, ["FUTURE"]);
  assert.deepEqual(reading.pending, ["CONNECTION_DIAGNOSTICS", "FUTURE"]);
  assert.equal(reading.fromServer, true);
  assert.deepEqual(parseSettings("settings of a:\n  all have their default values\n")!.values, {});
  assert.equal(parseSettings("something else"), null);
});

test("only changes are saved, a default goes back to empty, and a secret never leaves Desk", () => {
  const reading = parseSettings("settings of node:\n  XRAYKEEPER_CONNECTION_DIAGNOSTICS=debug\n  XRAYKEEPER_GRAFANA_PORT=3100\n")!;
  const changes = settingChanges(reading, {
    CONNECTION_DIAGNOSTICS: "basic", GRAFANA_PORT: "3100", AGENT_HOST_PORT: "19000", TELEGRAM_OWNER_USER_ID: " 42 ", TELEGRAM_BOT_TOKEN: "123:secret",
  });
  assert.deepEqual(changes.map(({ setting: item, from, to }) => [item.name, from, to]), [
    ["CONNECTION_DIAGNOSTICS", "debug", "basic"], ["TELEGRAM_OWNER_USER_ID", "", "42"],
  ]);
  assert.deepEqual(settingArguments(changes), ["CONNECTION_DIAGNOSTICS=", "TELEGRAM_OWNER_USER_ID=42"]);
  assert.deepEqual(settingList.filter((item) => item.secret).map((item) => item.name), ["TELEGRAM_BOT_TOKEN", "TELEGRAM_ADMIN_TOKEN", "GRAFANA_ADMIN_PASSWORD"]);
  assert.equal(secretCommand("my node", setting("TELEGRAM_BOT_TOKEN")),
    "XRAYKEEPER_TELEGRAM_BOT_TOKEN_FILE=./secret.txt xraykeeper server set-settings 'my node' TELEGRAM_BOT_TOKEN");
});

test("a value that Core refuses is named before the review", () => {
  assert.equal(settingProblem(setting("GRAFANA_ADMIN_USER"), "a b"), "characters");
  assert.equal(settingProblem(setting("GRAFANA_ADMIN_USER"), "a$b"), "characters");
  assert.equal(settingProblem(setting("GRAFANA_PORT"), "70000"), "port");
  assert.equal(settingProblem(setting("XRAY_ACCESS_LOG_MAX_BYTES"), "30MB"), "number");
  assert.equal(settingProblem(setting("TELEGRAM_NOTIFY_CHAT_IDS"), "-1001,22"), null);
  assert.equal(settingProblem(setting("TELEGRAM_NOTIFY_CHAT_IDS"), "@me"), "ids");
  assert.equal(settingProblem(setting("GRAFANA_PORT"), ""), null);
});

test("the difference with a server names who loses access", () => {
  const difference = parseDifference([
    "users on the server but not on this computer; the next deploy or user change removes them: eve, mallory",
    "users on this computer but not on the server; the next deploy adds them: bob",
    "users with another access, end date or limit on the server; the next deploy or user change replaces these: alice",
    "nothing changed. The other computer may have newer users, keys and settings. To drop them and go on from here, run `xraykeeper server take-over node --confirm node`",
  ].join("\n"));
  assert.deepEqual(difference, { current: false, removes: ["eve", "mallory"], adds: ["bob"], replaces: ["alice"], other: [] });
  assert.equal(parseDifference("node accepts changes from this computer already\n").current, true);
  assert.ok(parseDifference("warning: the users of node could not be compared: timeout").unknown);
  assert.equal(parseDifference("the users are the same; keys, profiles and settings can differ\n").unknown, undefined);
  assert.equal(parseDifference("another text").unknown, "another text");
});

test("a certificate names its end and the next step", () => {
  assert.deepEqual(parseCertificate("node has a certificate for vpn.example.test, valid until 2027-03-20\nnext: xraykeeper deploy node (it starts the automatic renewal)\n"),
    { until: "2027-03-20", foreign: false, next: ["deploy"], replacesReality: false, hysteria: false, certbot: undefined, addresses: undefined, other: [] });
  const result = parseCertificate("node has a certificate for vpn.example.test, valid until 2027-03-20. XrayKeeper did not get it, so it stays as it is and whatever got it renews it.\nnext: xraykeeper server profile switch node vless-tcp-tls-selfsni-web\n      xraykeeper deploy node\nThe TLS profile takes the place of REALITY on port 443: links with REALITY stop working, subscriptions update themselves.\n");
  assert.deepEqual(result, { until: "2027-03-20", foreign: true, next: ["switch", "deploy"], replacesReality: true, hysteria: false, certbot: undefined, addresses: undefined, other: [] });
  const both = parseCertificate("node has a certificate for vpn.example.test, valid until 2027-03-20\nnext: xraykeeper server profile switch node vless-tcp-tls-selfsni-web\n      xraykeeper deploy node\nTo add Hysteria2 instead and keep the other profiles: xraykeeper server profile enable node hysteria2\n");
  assert.deepEqual([both.hysteria, both.other], [true, []]);
  assert.deepEqual(parseCertificate("Xray takes the new certificate within an hour; `xraykeeper restart node` does it now.").next, []);
});

test("a certificate keeps the notes of Core", () => {
  const result = parseCertificate([
    "note: vpn.example.test has several addresses (192.0.2.1, 2001:db8::1). All of them must lead to node, also an IPv6 one, or the check can fail.",
    "node has a certificate for vpn.example.test, valid until 2027-03-20",
    "terms that you accepted: https://example.test/terms.pdf",
    "The old files stay on the server with the ending .previous. If certbot got the old certificate, end its renewal too, or it comes back:",
    "  sudo certbot delete --cert-name vpn.example.test   (on the server)",
    "With Ansible, also remove xraykeeper_camouflage_enabled from the inventory.",
    "next: xraykeeper deploy node (it starts the automatic renewal)",
    "a line of a later Core",
  ].join("\n"));
  assert.equal(result.certbot, "sudo certbot delete --cert-name vpn.example.test");
  assert.equal(result.addresses, "192.0.2.1, 2001:db8::1");
  assert.deepEqual(result.other, ["With Ansible, also remove xraykeeper_camouflage_enabled from the inventory.", "a line of a later Core"]);
});

// A Go test looks for the same sentences in Core, so other words there fail a test.
const core: Record<string, string> = JSON.parse(readFileSync(new URL("./testdata/core-text.json", import.meta.url), "utf8"));
const says = (name: string, ...values: string[]) => core[name].replace(/%[sv]/g, () => values.shift() ?? "?");
const openAccess = says("accessOpen", "main", "connection refused", "main");

test("a deploy that returned to the backup is told apart from one that broke the server", () => {
  const text = [
    "main: the deploy failed; returning to the backup",
    "main: changes of these users wait for the next deploy: bob, eve",
    "main: warning: subscriptions were not copied to the server; run `xraykeeper subscription sync`",
    "main: works again as before the deploy",
    "other: the deploy failed; returning to the backup",
  ].join("\n");
  assert.deepEqual(operationNotes(text, true), {
    open: [],
    returned: [{ server: "main", waiting: ["bob", "eve"], subscriptionsMissing: true, activationsLost: false }],
    // This server did not come back.
    other: ["other: the deploy failed; returning to the backup"],
  });
  assert.deepEqual(operationNotes(undefined, true), { open: [], returned: [], other: [] });
});

test("access that is open again is never lost in the text of an operation", () => {
  const returned = operationNotes(`main: the deploy failed; returning to the backup\nmain: ${openAccess}\nmain: works again as before the deploy\n`, true);
  assert.deepEqual(returned.open, [{ server: "main", text: openAccess }]);
  assert.equal(returned.returned.length, 1);
  assert.deepEqual(returned.other, []);
  // The result of a restore has it without the name before it, and the operation succeeded.
  assert.deepEqual(operationNotes(`restored main\n${openAccess}`, false), { open: [{ server: "main", text: openAccess }], returned: [], other: [] });
  // Other words after the beginning are still the same warning.
  assert.deepEqual(operationNotes("main: WARNING: people whom you removed or disabled can connect.", true).open,
    [{ server: "main", text: "WARNING: people whom you removed or disabled can connect." }]);
});

test("warnings that Desk does not know are shown as they are", () => {
  assert.deepEqual(operationNotes("main: works again as before the update\nmain: something new", true).other, ["main: something new"]);
  assert.deepEqual(operationNotes("deployed main\nwarning: something new\nmain: warning: more", false).other, ["warning: something new", "main: warning: more"]);
});

test("an adopted server that waits is named after a change of a user", () => {
  const note = says("adoptedWaits", "second", "this change does not reach it, and people keep their present access there", "second");
  assert.deepEqual(operationNotes(`disabled bob\n${note}`, false).other, [note]);
  assert.deepEqual(operationNotes(note, true).other, [note]);
});

test("a line that Desk does not know stays next to the ones that it knows", () => {
  const news = "warning: a line of a later Core";
  const adds = `users ${core.adds}: bob`;
  for (const end of [says("takeOverPreview", "main", "main"), says("takenOver", "main", "main")]) {
    const difference = parseDifference([adds, news, end].join("\n"));
    assert.deepEqual([difference.adds, difference.other], [["bob"], [news]]);
  }
  assert.deepEqual(parseDifference(`${says("notCompared", "main", "timeout")}\n${news}`).other, [news]);
  assert.deepEqual(parseDifference(`${says("current", "main")}\n${news}`).other, [news]);

  assert.deepEqual(settingsOther(["XRAYKEEPER_GRAFANA_PORT: 3000 -> 3100", "XRAYKEEPER_TELEGRAM_BOT_TOKEN: removed from the workspace", news, says("settingsApply", "main")].join("\n")), [news]);
  assert.deepEqual(settingsOther(`${says("settingsInit", "main")}\nsaved; main waits`), ["saved; main waits"]);
  assert.deepEqual(infoOther(`support contact: —\nweb page: —\nannouncement: Sunday\n${news}\n${says("infoSaved")}`), [news]);
});

test("names of users come after the first colon", () => {
  assert.deepEqual(parseDifference("users on the server but not on this computer; the next change from here removes them: a: b, c").removes, ["a: b", "c"]);
});

test("a second look at the server that finds something else is noticed", () => {
  const shown = parseDifference("users on this computer but not on the server; the next deploy adds them: bob, eve");
  assert.equal(differenceChanged(shown, parseDifference("users on this computer but not on the server; the next deploy adds them: eve, bob\nmain accepts changes from this computer again.")), false);
  assert.equal(differenceChanged(shown, parseDifference("users on the server but not on this computer; removes them: carol\nusers on this computer but not on the server; the next deploy adds them: bob, eve")), true);
  assert.equal(differenceChanged(shown, parseDifference("warning: the users of main could not be compared: timeout")), true);
});

test("only changed texts are sent, and all of them when nothing could be read", () => {
  const before = { support: "https://t.me/example", page: "", announce: "Sunday" };
  assert.deepEqual(infoValues({ ...before, announce: " " }, before), { announce: "" });
  assert.deepEqual(infoValues(before, before), {});
  assert.deepEqual(infoValues({ support: "", page: "", announce: "x" }, null), { "support-url": "", "web-page-url": "", announce: "x" });
});

test("the support contact is a full address and the announcement one line", () => {
  assert.equal(addressProblem("https://t.me/example"), null);
  assert.equal(addressProblem(""), null);
  for (const bad of ["t.me/example", "http://example.test", "https://", "https://пример.рф", "https://a b.test", "https://user:pw@example.test"])
    assert.equal(addressProblem(bad), "address", bad);
  assert.equal(addressProblem(`https://example.test/${"a".repeat(500)}`), "long");
  assert.equal(announceProblem("Работы в воскресенье 🛠"), null);
  assert.equal(announceProblem("a\tb"), "lines");
  assert.equal(announceProblem("я".repeat(201)), "long");
});

test("every sentence of Core that Desk reads is understood", () => {
  const notes = operationNotes([
    says("returning", "update"), openAccess, says("usersWait", "bob, eve"), says("notCopied"), says("notSaved", "timeout"), says("worksAgain", "update"),
  ].map((line) => `main: ${line}`).join("\n"), true);
  assert.deepEqual(notes, {
    open: [{ server: "main", text: openAccess }],
    returned: [{ server: "main", waiting: ["bob", "eve"], subscriptionsMissing: true, activationsLost: true }],
    other: [],
  });

  const users = (name: string, names: string) => `users ${core[name]}: ${names}`;
  assert.deepEqual(parseDifference([users("removes", "a"), users("adds", "b, c"), users("replaces", "d")].join("\n")),
    { current: false, removes: ["a"], adds: ["b", "c"], replaces: ["d"], other: [] });
  assert.equal(parseDifference(says("sameUsers")).unknown, undefined);
  assert.equal(parseDifference(says("current", "main")).current, true);
  assert.equal(parseDifference(says("notCompared", "main", "timeout")).unknown, "the users of main could not be compared: timeout");

  const domain = "vpn.example.test";
  const got = parseCertificate([
    says("addresses", domain, "192.0.2.1, 2001:db8::1", "main"), says("certificate", "main", domain, "2027-03-20"), says("terms", "https://example.test/terms"),
    says("oldFiles"), says("certbot", domain), says("nextSwitch", "main", "vless-tcp-tls-selfsni-web"), says("hysteriaToo", "main", "hysteria2"), says("reality"), says("withinAnHour", "main"),
  ].join("\n"));
  assert.deepEqual(got, { until: "2027-03-20", foreign: false, next: ["switch"], replacesReality: true, hysteria: true,
    certbot: `sudo certbot delete --cert-name ${domain}`, addresses: "192.0.2.1, 2001:db8::1", other: [] });
  const foreign = parseCertificate(says("certificateForeign", "main", domain, "2027-03-20"));
  assert.deepEqual([foreign.foreign, foreign.other], [true, []]);
  assert.deepEqual(parseCertificate(says("certificateRenews", "main", domain, "2027-03-20", "2027-02-20")).other, []);
  assert.deepEqual(["nextInit", "nextDeploy", "nextRestart"].flatMap((name) => parseCertificate(says(name, "main")).next), ["init", "deploy", "restart"]);
});

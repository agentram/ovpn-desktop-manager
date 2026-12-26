import { test } from "node:test";
import { strict as assert } from "node:assert";
import { actionLabels, codeTexts, copiesCopy, errorMessage, fill, messages, serverCount, serverTasksCopy, operatorCopy, activityCopy, methodsCopy, reasonText, monitoringCopy, overviewCopy, subscriptionsCopy, serversCopy, uiCopy, usersCopy, invitation, invitationCopy } from "./index.ts";
import type { Language } from "./index.ts";
import { readFileSync } from "node:fs";
import type { Server } from "../../api";

const languages: Language[] = ["en", "ru", "zh"];
const catalogs = { messages, ui: uiCopy, operator: operatorCopy, overview: overviewCopy, users: usersCopy, servers: serversCopy, methods: methodsCopy, subscriptions: subscriptionsCopy, monitoring: monitoringCopy, activity: activityCopy, invitation: invitationCopy, copies: copiesCopy, serverTasks: serverTasksCopy };

for (const [name, catalog] of Object.entries(catalogs)) {
  test(`${name} strings exist in every supported language`, () => {
    const keys = Object.keys(catalog("en")).sort();
    for (const language of languages) {
      const dictionary = catalog(language) as Record<string, string>;
      assert.deepEqual(Object.keys(dictionary).sort(), keys, language);
      for (const [key, value] of Object.entries(dictionary))
        assert.ok(value.trim(), `${language}.${key} is empty`);
    }
  });
}

test("action labels have Russian and Chinese names", () => {
  for (const [id, [ru, zh]] of Object.entries(actionLabels)) {
    assert.ok(ru.trim(), `${id} ru`);
    assert.ok(zh.trim(), `${id} zh`);
  }
});

test("a subscription without ready profiles names the user's limits and the servers", () => {
  const causes = {
    en: ["expired", "traffic limit", "offered"],
    ru: ["истёк", "лимит трафика", "предлагается"],
    zh: ["过期", "流量额度", "提供"],
  };
  for (const language of languages) {
    const text = errorMessage(new Error("SUBSCRIPTION_NO_READY_PROFILES"), language);
    for (const cause of causes[language]) assert.ok(text.includes(cause), `${language}: ${cause}`);
  }
});

test("placeholders are filled and unknown ones stay visible", () => {
  assert.equal(fill("{up} of {total}", { up: 2, total: 3 }), "2 of 3");
  assert.equal(fill("{missing}", {}), "{missing}");
  for (const language of languages) {
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const [name, catalog] of Object.entries({ overview: overviewCopy, copies: copiesCopy, serverTasks: serverTasksCopy, methods: methodsCopy, activity: activityCopy })) {
      const en = catalog("en") as Record<string, string>;
      for (const [key, value] of Object.entries(catalog(language)))
        assert.deepEqual(placeholders(value), placeholders(en[key]), `${language}.${name}.${key}`);
    }
  }
});

test("server counts use the plural form of each language", () => {
  assert.deepEqual([1, 2, 5].map((n) => serverCount(n, "en")), ["1 server", "2 servers", "5 servers"]);
  assert.deepEqual([1, 3, 5, 11, 21, 22].map((n) => serverCount(n, "ru")), [
    "1 сервер", "3 сервера", "5 серверов", "11 серверов", "21 сервер", "22 сервера",
  ]);
  assert.equal(serverCount(2, "zh"), "2 台服务器");
});

test("codes of Core have a text of their own in every language", () => {
  const codes = ["SSH_HOST_UNREACHABLE", "SSH_HOST_KEY_CHANGED", "SSH_HOST_KEY_UNKNOWN", "SSH_ACCESS_FAILED", "SSH_PASSWORD_REFUSED", "SSH_PASSWORD_CHANGE_REQUIRED", "SSH_KEY_INSTALL_FAILED", "SERVER_IN_USE", "SSH_SUDO_REQUIRED", "SERVER_NOT_FOUND", "USER_NOT_FOUND", "SERVER_NOT_READY", "SUBSCRIPTION_USER_NOT_FOUND", ...Object.keys(codeTexts)];
  for (const language of languages) {
    const texts = codes.map((code) => errorMessage(new Error(code), language));
    assert.ok(!texts.includes(messages(language).operationError), language);
    assert.equal(new Set(texts).size, codes.length, language);
  }
});

test("a reason of Core against a method is said in every language", () => {
  const reason = (code: string, params: Record<string, string>) => ({ code, params, blocks: true, text: "words of Core" });
  const { servers } = JSON.parse(readFileSync(new URL("../testdata/core-answers.json", import.meta.url), "utf8")) as { servers: Server[] };
  const answers = servers.flatMap((server) => server.profileOptions!.flatMap(({ enable, disable, makeDefault }) => [...enable, ...disable, ...makeDefault]))
    // The page says these two with a note and with a button.
    .filter((item) => !["CERTIFICATE_NEEDED", "PORT_CONFLICT"].includes(item.code));
  assert.ok(answers.length > 0);
  for (const language of languages) {
    const texts = [...answers, reason("ENTRY_NEEDS_PROFILE", { profile: "vless-reality-tcp-vision", entry: "entry", state: "routed" })]
      .map((item) => reasonText(item, language));
    assert.ok(texts.every((text) => text !== "words of Core" && !/[{}]|vless/.test(text)), `${language}: ${texts.join(" | ")}`);
    assert.equal(reasonText(reason("LATER_REASON", {}), language), "words of Core");
  }
});

test("an invitation names the app, holds the access and warns", () => {
  for (const language of languages) {
    for (const access of ["vless://id@vpn.example.com:443?type=tcp#home", "hysteria2://id@vpn.example.com:443?sni=vpn.example.com#home", "https://vpn.example.com/s/token", "OT1:abc"]) {
      const text = invitation(`${access}\n`, language)!;
      assert.ok(text.includes(`\n${access}\n`) && ["1. ", "2. ", "3. "].every((step) => text.includes(step)), `${language} ${access}`);
      assert.equal(text.includes(".apk"), access.startsWith("OT1:"), `${language} ${access}`);
      assert.equal(text.includes("Hysteria2"), access.startsWith("hysteria2:"), `${language} ${access}`);
    }
    assert.equal(invitation("vless://one\nvless://two", language), undefined);
    assert.equal(invitation("plain text", language), undefined);
  }
});

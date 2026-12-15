import { test } from "node:test";
import { strict as assert } from "node:assert";
import { actionLabels, errorMessage, fill, messages, serverCount, operatorCopy, activityCopy, methodsCopy, monitoringCopy, overviewCopy, subscriptionsCopy, serversCopy, uiCopy, usersCopy } from "./index.ts";
import type { Language } from "./index.ts";

const languages: Language[] = ["en", "ru", "zh"];
const catalogs = { messages, ui: uiCopy, operator: operatorCopy, overview: overviewCopy, users: usersCopy, servers: serversCopy, methods: methodsCopy, subscriptions: subscriptionsCopy, monitoring: monitoringCopy, activity: activityCopy };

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
    const en = overviewCopy("en") as Record<string, string>;
    for (const [key, value] of Object.entries(overviewCopy(language)))
      assert.deepEqual(placeholders(value), placeholders(en[key]), `${language}.${key}`);
  }
});

test("server counts use the plural form of each language", () => {
  assert.deepEqual([1, 2, 5].map((n) => serverCount(n, "en")), ["1 server", "2 servers", "5 servers"]);
  assert.deepEqual([1, 3, 5, 11, 21, 22].map((n) => serverCount(n, "ru")), [
    "1 сервер", "3 сервера", "5 серверов", "11 серверов", "21 сервер", "22 сервера",
  ]);
  assert.equal(serverCount(2, "zh"), "2 台服务器");
});

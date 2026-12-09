import { test } from "node:test";
import { strict as assert } from "node:assert";
import { actionLabels, messages, operatorCopy, uiCopy } from "./index.ts";
import type { Language } from "./index.ts";

const languages: Language[] = ["en", "ru", "zh"];
const catalogs = { messages, ui: uiCopy, operator: operatorCopy };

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

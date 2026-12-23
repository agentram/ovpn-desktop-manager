import assert from "node:assert/strict";
import test from "node:test";
import { countryFlag, countryMark, countryName } from "./flag.ts";

test("a country code becomes a flag", () => {
  assert.equal(countryFlag("DE"), "🇩🇪");
  for (const value of [undefined, "", "de", "DEU", "D1"]) assert.equal(countryFlag(value), "");
});

test("Windows shows the code because it has no flag emoji", () => {
  assert.equal(countryMark("DE", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "DE");
  assert.equal(countryMark("DE", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"), "🇩🇪");
  assert.equal(countryMark(undefined, "Windows"), "");
});

test("a country is named in the interface language", () => {
  assert.equal(countryName("DE", "ru"), "Германия");
  assert.equal(countryName("DE", "en"), "Germany");
});

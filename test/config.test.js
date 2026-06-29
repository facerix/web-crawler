import { test } from "node:test";
import assert from "node:assert/strict";
import { validateConfig, DEFAULTS } from "../src/config.js";

const base = { seeds: ["https://example.com"] };

test("applies defaults to a minimal config", () => {
  const cfg = validateConfig(base);
  assert.equal(cfg.scope, DEFAULTS.scope);
  assert.equal(cfg.maxPages, DEFAULTS.maxPages);
  assert.deepEqual(cfg.seeds, ["https://example.com"]);
});

test("overrides win over file values", () => {
  const cfg = validateConfig({ ...base, scope: "same-domain" }, { overrides: { scope: "any-domain", maxPages: 5 } });
  assert.equal(cfg.scope, "any-domain");
  assert.equal(cfg.maxPages, 5);
});

test("undefined overrides do not clobber", () => {
  const cfg = validateConfig({ ...base, maxPages: 7 }, { overrides: { maxPages: undefined } });
  assert.equal(cfg.maxPages, 7);
});

test("rejects non-object config", () => {
  assert.throws(() => validateConfig(null), /must be a JSON object/);
  assert.throws(() => validateConfig([]), /must be a JSON object/);
});

test("rejects empty or missing seeds", () => {
  assert.throws(() => validateConfig({ seeds: [] }), /non-empty array/);
  assert.throws(() => validateConfig({}), /non-empty array/);
});

test("rejects non-http seeds", () => {
  assert.throws(() => validateConfig({ seeds: ["ftp://x.com"] }), /must be http/);
  assert.throws(() => validateConfig({ seeds: ["nonsense"] }), /not a valid URL/);
});

test("rejects unknown scope", () => {
  assert.throws(() => validateConfig({ ...base, scope: "everywhere" }), /scope must be one of/);
});

test("rejects bad integers", () => {
  assert.throws(() => validateConfig({ ...base, concurrency: 0 }), /concurrency/);
  assert.throws(() => validateConfig({ ...base, maxPages: -1 }), /maxPages/);
  assert.throws(() => validateConfig({ ...base, retries: 1.5 }), /retries/);
});

test("rejects wrong types for flags", () => {
  assert.throws(() => validateConfig({ ...base, respectRobots: "yes" }), /respectRobots/);
  assert.throws(() => validateConfig({ ...base, userAgent: "" }), /userAgent/);
});

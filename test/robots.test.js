import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRobots, isPathAllowed, getCrawlDelay, RobotsCache } from "../src/robots.js";

const SAMPLE = `
# comment
User-agent: *
Disallow: /private
Allow: /private/public
Crawl-delay: 2

User-agent: BadBot
Disallow: /
`;

test("parses groups, rules, and crawl-delay", () => {
  const g = parseRobots(SAMPLE);
  assert.equal(g.length, 2);
  assert.deepEqual(g[0].agents, ["*"]);
  assert.equal(g[0].crawlDelay, 2);
  assert.equal(g[1].agents[0], "badbot");
});

test("longest match wins (allow overrides shorter disallow)", () => {
  const g = parseRobots(SAMPLE);
  assert.equal(isPathAllowed(g, "MyBot", "/private/secret"), false);
  assert.equal(isPathAllowed(g, "MyBot", "/private/public/x"), true);
  assert.equal(isPathAllowed(g, "MyBot", "/open"), true);
});

test("specific user-agent group overrides wildcard", () => {
  const g = parseRobots(SAMPLE);
  assert.equal(isPathAllowed(g, "BadBot/1.0", "/anything"), false);
});

test("wildcards and end-anchors in patterns", () => {
  const g = parseRobots(`User-agent: *\nDisallow: /*.pdf$`);
  assert.equal(isPathAllowed(g, "x", "/doc.pdf"), false);
  assert.equal(isPathAllowed(g, "x", "/doc.pdf?v=1"), true); // $ anchors the end
  assert.equal(isPathAllowed(g, "x", "/doc.html"), true);
});

test("empty disallow means allow all", () => {
  const g = parseRobots(`User-agent: *\nDisallow:`);
  assert.equal(isPathAllowed(g, "x", "/anything"), true);
});

test("getCrawlDelay reads the matching group", () => {
  const g = parseRobots(SAMPLE);
  assert.equal(getCrawlDelay(g, "MyBot"), 2);
  assert.equal(getCrawlDelay(g, "BadBot"), null);
});

test("RobotsCache fetches once per origin and applies rules", async () => {
  let calls = 0;
  const fetchImpl = async (url) => {
    calls++;
    assert.equal(url, "https://a.com/robots.txt");
    return { ok: true, status: 200, text: async () => "User-agent: *\nDisallow: /no" };
  };
  const rc = new RobotsCache({ userAgent: "MyBot", fetchImpl });
  assert.equal(await rc.isAllowed("https://a.com/no/page"), false);
  assert.equal(await rc.isAllowed("https://a.com/yes"), true);
  assert.equal(calls, 1); // cached
});

test("RobotsCache allows all when robots.txt is 404", async () => {
  const fetchImpl = async () => ({ ok: false, status: 404, text: async () => "" });
  const rc = new RobotsCache({ userAgent: "MyBot", fetchImpl });
  assert.equal(await rc.isAllowed("https://a.com/whatever"), true);
});

test("RobotsCache allows all (and warns) on network error", async () => {
  const warnings = [];
  const fetchImpl = async () => {
    throw new Error("ECONNREFUSED");
  };
  const rc = new RobotsCache({
    userAgent: "MyBot",
    fetchImpl,
    logger: { warn: (m) => warnings.push(m) },
  });
  assert.equal(await rc.isAllowed("https://a.com/x"), true);
  assert.equal(warnings.length, 1);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchPage } from "../src/fetcher.js";

function res({ ok = true, status = 200, contentType = "text/html", body = "<html>" }) {
  return { ok, status, url: "https://a.com/", headers: { get: () => contentType }, text: async () => body };
}

test("returns parsed response on success", async () => {
  const out = await fetchPage("https://a.com/", {
    userAgent: "UA",
    timeoutMs: 1000,
    retries: 0,
    fetchImpl: async () => res({ body: "<h1>hi</h1>" }),
  });
  assert.equal(out.ok, true);
  assert.equal(out.status, 200);
  assert.equal(out.body, "<h1>hi</h1>");
  assert.match(out.contentType, /text\/html/);
});

test("sends our user-agent", async () => {
  let seen;
  await fetchPage("https://a.com/", {
    userAgent: "MyCrawler/1.0",
    timeoutMs: 1000,
    retries: 0,
    fetchImpl: async (_url, opts) => {
      seen = opts.headers["user-agent"];
      return res({});
    },
  });
  assert.equal(seen, "MyCrawler/1.0");
});

test("retries on 5xx then succeeds", async () => {
  let n = 0;
  const out = await fetchPage("https://a.com/", {
    userAgent: "UA",
    timeoutMs: 1000,
    retries: 2,
    fetchImpl: async () => {
      n++;
      return n < 2 ? res({ ok: false, status: 503 }) : res({ body: "ok" });
    },
  });
  assert.equal(n, 2);
  assert.equal(out.body, "ok");
});

test("does not retry 4xx, returns it", async () => {
  let n = 0;
  const out = await fetchPage("https://a.com/", {
    userAgent: "UA",
    timeoutMs: 1000,
    retries: 3,
    fetchImpl: async () => {
      n++;
      return res({ ok: false, status: 404 });
    },
  });
  assert.equal(n, 1);
  assert.equal(out.status, 404);
});

test("throws after exhausting retries on network error", async () => {
  let n = 0;
  await assert.rejects(
    fetchPage("https://a.com/", {
      userAgent: "UA",
      timeoutMs: 1000,
      retries: 1,
      fetchImpl: async () => {
        n++;
        throw new Error("boom");
      },
    }),
    /fetch failed/,
  );
  assert.equal(n, 2); // initial + 1 retry
});

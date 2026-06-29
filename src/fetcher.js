import { delay, backoff } from "./util.js";

/**
 * Fetch a URL with a timeout and bounded retries.
 * Retries only on network errors and 5xx responses; 4xx is returned as-is.
 * `fetchImpl` is injectable for testing.
 */
export async function fetchPage(url, opts) {
  const {
    userAgent,
    timeoutMs,
    retries = 0,
    fetchImpl = globalThis.fetch,
  } = opts;

  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await delay(backoff(attempt));

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, {
        headers: { "user-agent": userAgent, accept: "text/html,*/*" },
        redirect: "follow",
        signal: ctrl.signal,
      });
      clearTimeout(timer);

      if (res.status >= 500 && attempt < retries) {
        lastErr = new Error(`HTTP ${res.status}`);
        continue; // retry server errors
      }

      const contentType = res.headers.get("content-type") || "";
      const body = await res.text();
      return {
        ok: res.ok,
        status: res.status,
        contentType,
        body,
        finalUrl: res.url || url,
      };
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      // fall through to retry (or exhaust)
    }
  }
  throw new Error(`fetch failed for ${url}: ${lastErr?.message ?? "unknown error"}`);
}

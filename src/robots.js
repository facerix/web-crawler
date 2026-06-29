/**
 * Minimal robots.txt support: parsing, allow/disallow precedence (longest
 * match wins), user-agent group selection, and Crawl-delay.
 *
 * The pure functions are exported for testing; RobotsCache wires in fetching
 * and per-origin caching.
 */

/** Parse robots.txt text into user-agent groups. */
export function parseRobots(text) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;

  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/#.*$/, "").trim();
    if (!line) continue;

    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const field = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();

    if (field === "user-agent") {
      // Consecutive User-agent lines share one group.
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }

    if (!current) continue; // directive before any user-agent
    lastWasAgent = false;

    if (field === "disallow") current.rules.push({ type: "disallow", path: value });
    else if (field === "allow") current.rules.push({ type: "allow", path: value });
    else if (field === "crawl-delay") {
      const n = Number(value);
      if (!Number.isNaN(n)) current.crawlDelay = n;
    }
  }
  return groups;
}

/** Pick the most specific matching group for our user-agent, else the "*" group. */
function selectGroup(groups, userAgent) {
  const ua = userAgent.toLowerCase();
  let starGroup = null;
  let best = null;
  let bestLen = -1;
  for (const g of groups) {
    for (const a of g.agents) {
      if (a === "*") {
        starGroup = g;
      } else if (ua.includes(a) && a.length > bestLen) {
        best = g;
        bestLen = a.length;
      }
    }
  }
  return best ?? starGroup ?? null;
}

/** Convert a robots path pattern (supports * and $) into a prefix-anchored regex. */
function patternToRegex(pattern) {
  let re = "^";
  for (const ch of pattern) {
    if (ch === "*") re += ".*";
    else if (ch === "$") re += "$";
    else re += ch.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(re);
}

/** Is `path` allowed for `userAgent` given parsed groups? */
export function isPathAllowed(groups, userAgent, path) {
  const g = selectGroup(groups, userAgent);
  if (!g) return true;

  let decision = null; // { type, len }
  for (const r of g.rules) {
    if (r.path === "") continue; // empty Disallow = allow all; empty Allow = noop
    if (patternToRegex(r.path).test(path)) {
      const len = r.path.length;
      if (len > (decision?.len ?? -1)) decision = { type: r.type, len };
    }
  }
  if (!decision) return true;
  return decision.type === "allow";
}

/** Crawl-delay (seconds) for our user-agent, or null. */
export function getCrawlDelay(groups, userAgent) {
  const g = selectGroup(groups, userAgent);
  return g ? g.crawlDelay : null;
}

/**
 * Fetches and caches robots.txt per origin.
 *
 * If robots.txt is missing (4xx) or unreachable we treat the host as
 * fully allowed — the conventional default — and log a warning so the
 * decision is visible rather than hidden.
 */
export class RobotsCache {
  constructor({ userAgent, timeoutMs = 10000, fetchImpl = globalThis.fetch, logger = console }) {
    this.userAgent = userAgent;
    this.timeoutMs = timeoutMs;
    this.fetchImpl = fetchImpl;
    this.logger = logger;
    this.cache = new Map(); // origin -> groups
  }

  async #groupsFor(origin) {
    if (this.cache.has(origin)) return this.cache.get(origin);

    let groups = [];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(`${origin}/robots.txt`, {
        headers: { "user-agent": this.userAgent },
        redirect: "follow",
        signal: ctrl.signal,
      });
      if (res.ok) {
        groups = parseRobots(await res.text());
      } else if (res.status >= 500) {
        // Server trouble — be conservative but visible: still allow, warn.
        this.logger.warn?.(`robots.txt for ${origin} returned ${res.status}; assuming allow-all`);
      }
      // 4xx => no robots.txt => allow all (groups stays empty)
    } catch (err) {
      this.logger.warn?.(`could not fetch robots.txt for ${origin}: ${err.message}; assuming allow-all`);
    } finally {
      clearTimeout(timer);
    }

    this.cache.set(origin, groups);
    return groups;
  }

  async isAllowed(url) {
    const u = new URL(url);
    const groups = await this.#groupsFor(u.origin);
    return isPathAllowed(groups, this.userAgent, u.pathname + u.search);
  }

  async crawlDelay(origin) {
    const groups = await this.#groupsFor(origin);
    return getCrawlDelay(groups, this.userAgent);
  }
}

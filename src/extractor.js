import { normalizeUrl } from "./normalize.js";

// Matches href="...", href='...', or href=bare. Good enough for static HTML;
// swap in a real parser if you ever need JS-rendered pages.
const HREF_RE = /<a\b[^>]*?\shref\s*=\s*("([^"]*)"|'([^']*)'|([^\s">]+))/gi;

const SKIP_SCHEME = /^(mailto:|tel:|javascript:|data:|#)/i;

/**
 * Extract absolute, normalized http(s) links from HTML.
 * Malformed hrefs are skipped (intentional filtering, not a silent fallback).
 */
export function extractLinks(html, baseUrl) {
  const out = new Set();
  HREF_RE.lastIndex = 0;
  let m;
  while ((m = HREF_RE.exec(html)) !== null) {
    const raw = (m[2] ?? m[3] ?? m[4] ?? "").trim();
    if (!raw || SKIP_SCHEME.test(raw)) continue;
    try {
      const norm = normalizeUrl(raw, baseUrl);
      const proto = new URL(norm).protocol;
      if (proto === "http:" || proto === "https:") out.add(norm);
    } catch {
      // unparseable href — drop it
    }
  }
  return [...out];
}

/** Decide whether a discovered link should be followed under the given scope. */
export function inScope(url, seedUrl, scope) {
  if (scope === "any-domain") return true;
  if (scope === "same-domain") {
    return new URL(url).hostname === new URL(seedUrl).hostname;
  }
  return false; // seeds-only never follows links
}

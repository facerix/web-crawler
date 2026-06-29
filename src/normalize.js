/**
 * Canonicalize a URL so the frontier can dedupe reliably.
 *
 * Throws on an unparseable URL — callers that handle untrusted input
 * (e.g. the link extractor) should catch and skip rather than swallow
 * the error silently elsewhere.
 */
export function normalizeUrl(input, base) {
  const u = new URL(input, base);

  // Fragments never change what gets fetched.
  u.hash = "";

  // Hosts are case-insensitive; paths/queries are not.
  u.hostname = u.hostname.toLowerCase();

  // Drop default ports so :80 / :443 don't create phantom duplicates.
  if (
    (u.protocol === "http:" && u.port === "80") ||
    (u.protocol === "https:" && u.port === "443")
  ) {
    u.port = "";
  }

  // Treat a bare origin as "/".
  if (u.pathname === "") u.pathname = "/";

  return u.toString();
}

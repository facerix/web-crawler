/** Small shared helpers. */

/** Resolve after `ms` milliseconds. */
export function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Exponential backoff (capped) for retry attempt N (1-based). */
export function backoff(attempt) {
  return Math.min(1000 * 2 ** (attempt - 1), 8000);
}

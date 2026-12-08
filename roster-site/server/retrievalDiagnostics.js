// Classification and sanitised diagnostics for player retrieval.
//
// Nothing here ever receives or emits a credential, a request header, a full
// URL, or a player's personal data. Events are built from a fixed allowlist of
// scalar fields so a future caller cannot accidentally log a secret.

export const CATEGORIES = Object.freeze([
  'auth_rejected',        // provider rejected our API credential (401/403)
  'rate_limited',         // provider asked us to retry later (429)
  'timeout',              // provider did not answer in time
  'network',              // connection failed before any response
  'server_error',         // provider answered 5xx
  'unexpected_response',  // HTML or otherwise non-JSON body
  'schema_changed',       // JSON, but not the shape we verify
  'empty_roster',         // verified shape, zero members: never authoritative
  'stale',                // provider answered from cache and is still refreshing
  'unverified',           // roster identity/completeness/freshness check failed
  'rejected_request',     // provider said 400/404 to our request
  'budget_paused',        // our own credit guard paused the call
  'budget_unavailable',   // our own credit guard could not be consulted
  'not_configured',       // credential missing or malformed on this deployment
  'shared_storage',       // shared workspace storage unavailable (never fatal)
  'unknown',
]);

// Only these are worth a bounded retry. Everything else will fail the same
// way again and would only spend provider credits.
export const RETRYABLE = Object.freeze(new Set(['timeout', 'network', 'server_error', 'rate_limited']));

export const MAX_RETRY_AFTER_MS = 10_000;     // longest wait we will sit through in-request
export const MAX_REPORTED_RETRY_AFTER_MS = 3_600_000;

/** Retry-After is delta-seconds or an HTTP date. Returns milliseconds or null. */
export function parseRetryAfter(value, now = Date.now()) {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value).trim();
  let ms = NaN;
  if (/^\d{1,7}$/.test(text)) ms = Number(text) * 1000;
  else {
    const at = Date.parse(text);
    if (Number.isFinite(at)) ms = at - now;
  }
  if (!Number.isFinite(ms)) return null;
  return Math.min(Math.max(ms, 0), MAX_REPORTED_RETRY_AFTER_MS);
}

/** Map a provider HTTP status to a failure category. */
export function categoryForStatus(status) {
  if (status === 401 || status === 403) return 'auth_rejected';
  if (status === 429) return 'rate_limited';
  if (status === 400 || status === 404) return 'rejected_request';
  if (status >= 500 && status <= 599) return 'server_error';
  return 'unknown';
}

/** Map a thrown fetch error to a category without reading its message. */
export function categoryForThrown(error) {
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return 'timeout';
  return 'network';
}

/**
 * Pick the category that best explains a set of per-alliance failures.
 * Credential problems outrank everything because retrying cannot help.
 */
const PRECEDENCE = ['auth_rejected', 'not_configured', 'rate_limited', 'budget_paused', 'budget_unavailable',
  'timeout', 'network', 'server_error', 'unexpected_response', 'schema_changed', 'stale', 'empty_roster',
  'unverified', 'rejected_request', 'shared_storage', 'unknown'];
export function dominantCategory(categories) {
  const set = new Set(categories.filter(Boolean));
  return PRECEDENCE.find(category => set.has(category)) ?? 'unknown';
}

/** HTTP status our API should answer with for a wholly failed retrieval. */
export function statusForCategory(category) {
  // Never 401/403: the browser treats those as "signed out" and would lock the
  // leader out of the app because the *provider* rejected our credential.
  if (category === 'rate_limited' || category === 'budget_paused') return 429;
  if (category === 'not_configured' || category === 'budget_unavailable') return 503;
  return 502;
}

const FIELD_TYPES = {
  event: 'string', correlationId: 'string', alliance: 'string', stage: 'string', category: 'string',
  outcome: 'string', retry: 'string', persistence: 'string', remote: 'string', mode: 'string',
  status: 'number', providerStatus: 'number', durationMs: 'number', attempts: 'number',
  received: 'number', accepted: 'number', retryAfterMs: 'number', succeeded: 'number',
  unavailable: 'number', requested: 'number',
};

/** Build a log-safe event from the allowlist only. Unknown keys are dropped. */
export function diagnosticEvent(fields) {
  const event = {at: new Date().toISOString()};
  for (const [key, type] of Object.entries(FIELD_TYPES)) {
    const value = fields[key];
    if (value === undefined || value === null) continue;
    if (type === 'number' && Number.isFinite(value)) event[key] = Math.round(value);
    else if (type === 'string' && typeof value === 'string') event[key] = value.slice(0, 64).replace(/[^\w:.\- ]/g, '_');
  }
  return event;
}

export function logDiagnostic(fields, sink = console.log) {
  const event = diagnosticEvent(fields);
  sink(JSON.stringify(event));
  return event;
}

/** Plain-language, actionable text for each category. Shown to organisers. */
export const CATEGORY_MESSAGES = Object.freeze({
  auth_rejected: 'The player information service rejected our authentication. An administrator needs to check the Whiteout Stats API key.',
  rate_limited: 'The player information service has requested a retry later.',
  timeout: 'The player information service took too long to answer. Try again shortly.',
  network: 'We could not reach the player information service. Try again shortly.',
  server_error: 'The player information service is temporarily unavailable.',
  unexpected_response: 'The player information service returned something unexpected. Existing player data was not changed.',
  schema_changed: 'The player information service changed its response format. Existing player data was not changed.',
  empty_roster: 'The player information service returned an empty alliance list, so it was ignored. Existing player data was not changed.',
  stale: 'The player information service is still refreshing this alliance. Try again in a minute.',
  unverified: 'The alliance list could not be verified as complete and current, so it was ignored.',
  rejected_request: 'The player information service did not accept the request.',
  budget_paused: 'Player updates are paused to protect the shared request allowance. Try again later.',
  budget_unavailable: 'Player updates are paused because the request-allowance check is unavailable. Try again later.',
  not_configured: 'Player information access is not configured on this deployment.',
  shared_storage: 'Player information was retrieved. Cross-device sync is unavailable.',
  unknown: 'Player information could not be retrieved.',
});

export function categoryMessage(category) {
  return CATEGORY_MESSAGES[category] ?? CATEGORY_MESSAGES.unknown;
}

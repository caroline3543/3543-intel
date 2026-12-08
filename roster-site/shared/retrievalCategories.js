// Failure categories and the plain-language text organisers see. Pure data,
// shared by the server (to classify) and the browser (to explain).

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
  'busy',                 // another refresh is already running
  'unknown',
]);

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
  busy: 'A player refresh is already running. Check again in a moment.',
  unknown: 'Player information could not be retrieved.',
});

export function categoryMessage(category) {
  return CATEGORY_MESSAGES[category] ?? CATEGORY_MESSAGES.unknown;
}

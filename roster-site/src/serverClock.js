// A small reference to server time so organisers whose device clocks disagree still agree on when a
// dashboard deadline passes. The offset comes from the HTTP Date header of normal workspace requests
// (no extra requests, no new infrastructure). A missing header, an implausible offset or no response yet
// falls back to the device clock, and the offset is never persisted.
let offset = 0;
const MAX_OFFSET_MS = 12 * 3_600_000;

// `sentAt`/`receivedAt` are device times around the request; the server stamped it somewhere between.
export function recordServerTime(dateHeader, sentAt = Date.now(), receivedAt = Date.now()) {
  const server = Date.parse(dateHeader || '');
  if (!Number.isFinite(server)) return offset;
  const measured = server - (sentAt + receivedAt) / 2;
  // HTTP Date has one-second resolution, so differences under two seconds are noise.
  offset = Math.abs(measured) > MAX_OFFSET_MS ? offset : Math.abs(measured) < 2000 ? 0 : Math.round(measured);
  return offset;
}
export const trustedNow = () => Date.now() + offset;
export const clockOffset = () => offset;
export const resetServerClock = () => { offset = 0; };

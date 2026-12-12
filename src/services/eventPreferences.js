// Personal Events workspace preferences (UI state only, never shared event state).
//
// Stored per organiser. The key is the authenticated organiser principal the session already exposes
// (draftScope.principal); before that is known, or when the session cannot be reached, a device scope is
// used so the filter still survives reloads and outages. Nothing here is written to the shared workspace,
// so one organiser's filter can never change another's.
//
// Limitation: preferences live in the browser that wrote them. They follow an organiser between reloads
// and browser sessions on one device. Following an organiser to a second device needs a server-side
// preference store keyed by the same principal, which does not exist yet (adding one means new
// infrastructure, so it was deliberately not introduced). The key format is already principal-scoped so a
// remote store can be added later without changing callers.
import {currentAllianceTag} from './formerAllianceNames.js';

const PREFIX = '3573:events-prefs:v1:';
const LEGACY_ALLIANCE = 'caroline3573-events-alliance';
export const DEVICE_SCOPE = 'device';
export const DEFAULT_PREFS = Object.freeze({alliance:'', hintDismissed:false});

const scopeKey = scope => PREFIX + (/^[a-z0-9_-]{1,80}$/i.test(scope || '') ? scope : DEVICE_SCOPE);
const safe = (storage, fn, fallback) => { try { return fn(storage); } catch { return fallback; } };

export function readEventPrefs(storage, scope = DEVICE_SCOPE) {
  return safe(storage, store => {
    const raw = store.getItem(scopeKey(scope));
    if (raw) {
      const value = JSON.parse(raw);
      return {alliance:typeof value.alliance === 'string' ? (/^(device|demo)_[0-9]+_$/.test(scope)?value.alliance:currentAllianceTag(value.alliance)) : '', hintDismissed:value.hintDismissed === true};
    }
    // The pre-V3 device-wide filter is adopted by the device scope only, never by a named organiser.
    const legacy = scope === DEVICE_SCOPE ? store.getItem(LEGACY_ALLIANCE) : null;
    return {...DEFAULT_PREFS, ...(legacy ? {alliance:currentAllianceTag(legacy), hintDismissed:true} : {})};
  }, {...DEFAULT_PREFS});
}

export function saveEventPrefs(storage, scope, patch) {
  const next = {...readEventPrefs(storage, scope), ...patch};
  const stored = safe(storage, store => { store.setItem(scopeKey(scope), JSON.stringify(next)); return true; }, false);
  return {prefs:next, stored};
}

// The alliance to show. A remembered alliance that is no longer configured falls back to All alliances,
// and the reason is returned so the screen can say so instead of silently changing.
export function resolveAlliance(remembered, available) {
  if (!remembered) return {alliance:'', notice:''};
  const tag = available.includes(remembered)?remembered:currentAllianceTag(remembered);
  if (available.includes(tag)) return {alliance:tag, notice:''};
  return {alliance:'', notice:remembered + ' is no longer available, so all alliances are shown.'};
}

// Amber guidance appears on the first relevant visit only: no alliance chosen yet and not dismissed.
export const shouldShowAllianceHint = prefs => !prefs.hintDismissed && !prefs.alliance;

// Where the organiser was inside Events (segment, attention filter, expanded alliances). Session scoped, so
// returning to Events from a planner or another tab lands on the same workspace context.
const CONTEXT_PREFIX = '3573:events-context:v1:';
const contextKey = scope => CONTEXT_PREFIX + (/^[a-z0-9_-]{1,80}$/i.test(scope || '') ? scope : DEVICE_SCOPE);
export function readEventContext(storage, scope = DEVICE_SCOPE) {
  return safe(storage, store => {
    const value = JSON.parse(store.getItem(contextKey(scope)) || '{}');
    return {view:['Events', 'Calendar', 'Reliability'].includes(value.view) ? value.view : 'Events', attention:value.attention === true,
      expanded:value.expanded && typeof value.expanded === 'object' && !Array.isArray(value.expanded) ? value.expanded : {}};
  }, {view:'Events', attention:false, expanded:{}});
}
export function saveEventContext(storage, scope, context) {
  safe(storage, store => store.setItem(contextKey(scope), JSON.stringify({view:context.view, attention:Boolean(context.attention), expanded:context.expanded || {}})), false);
}

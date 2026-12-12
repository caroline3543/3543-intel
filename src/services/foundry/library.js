// Foundry programme R05/R07: reusable strategies live beside the deployed team-setup library, in the same shared,
// alliance-and-event-specific record: talTeamPreferences.libraries['foundry:ARC'] = {setups, identities, defaultId,
// strategies}. Setups and identities are managed by the deployed Teams library (TeamLibrary.jsx). Strategies hold
// intent only — never registrations, power, teams, locks or assignments — and carry a revision so a stale device
// cannot silently overwrite a newer edit.
const clean = s => String(s ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, 40);
export const libraryScope = (kind, alliance) => kind + ':' + alliance;
export const libraryOf = (prefs, kind, alliance) => ({setups: {}, identities: {}, strategies: {}, ...(prefs?.libraries?.[libraryScope(kind, alliance)] || {})});

export function saveStrategy(prefs, kind, alliance, {itemId, item, expected}) {
  const scope = libraryScope(kind, alliance), lib = libraryOf(prefs, kind, alliance);
  const name = clean(item?.name);
  if (!name) return {status: 'rejected', reason: 'name', prefs};
  const current = lib.strategies[itemId];
  if (current && expected !== undefined && (current.rev || 0) !== expected) return {status: 'rejected', reason: 'stale', prefs, current};
  if (Object.entries(lib.strategies).some(([k, v]) => k !== itemId && v.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return {status: 'rejected', reason: 'duplicate-name', prefs};
  const {registrations: _r, teams: _t, teamLocks: _l, powerByPlayer: _p, assignments: _a, ...battle} = item.battle || {};
  const strategies = {...lib.strategies, [itemId]: {name, battle, rev: (current?.rev || 0) + 1, at: item.at}};
  return {status: 'applied', prefs: {...prefs, libraries: {...prefs?.libraries, [scope]: {...prefs?.libraries?.[scope], strategies}}}};
}
export function deleteStrategy(prefs, kind, alliance, itemId) {
  const scope = libraryScope(kind, alliance), lib = libraryOf(prefs, kind, alliance);
  if (!lib.strategies[itemId]) return {status: 'rejected', reason: 'missing', prefs};
  const strategies = {...lib.strategies}; delete strategies[itemId];
  return {status: 'applied', prefs: {...prefs, libraries: {...prefs?.libraries, [scope]: {...prefs?.libraries?.[scope], strategies}}}};
}

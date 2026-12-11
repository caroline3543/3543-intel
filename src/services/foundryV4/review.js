// Foundry V4 post-battle review data (organiser-private). Pure, immutable updates. Lives at plan.v4.review:
//   performance:  { "<playerId>|<category>": {playerId, category, by:[{by, at}], note?} }   one entry per player+category
//   coordination: [{id, players:[ids], context, notes, by, at}]
//   notes:        [{id, text, by, at}]
//   history:      [{id, label, before}]   bounded undo stack of previous review states
// None of this is ever read by share/instruction generation. Unknown power or missing data never scores or ranks anyone.
export const CATEGORIES = Object.freeze(['Gathering', 'Looting', 'Battle commanding', 'Rally/Garrison', 'Reinforcement', 'Floating', 'Burning', 'Communication']);
export const HISTORY_LIMIT = 20;
export const empty = () => ({performance:{}, coordination:[], notes:[], history:[]});

const base = review => ({...empty(), ...(review || {})});
const snapshot = review => { const {history, ...rest} = review; return rest; };
const withHistory = (review, label, next, id) => ({...next, history:[...(review.history || []), {id, label, before:snapshot(review)}].slice(-HISTORY_LIMIT)});
const key = (playerId, category) => playerId + '|' + category;

/** Bulk-first: many players, many categories, one save. Duplicate (player, category) pairs merge their provenance. */
export function addPerformance(review, {players, categories, by = 'Organiser', at = new Date().toISOString(), id = 'op-' + at}) {
  const current = base(review);
  const valid = categories.filter(c => CATEGORIES.includes(c));
  if (!players.length || !valid.length) return {review:current, added:0, merged:0};
  const performance = {...current.performance};
  let added = 0, merged = 0;
  for (const playerId of players) for (const category of valid) {
    const k = key(playerId, category), existing = performance[k];
    if (!existing) { performance[k] = {playerId, category, by:[{by, at}]}; added++; }
    else if (existing.by.some(entry => entry.by === by)) continue;
    else { performance[k] = {...existing, by:[...existing.by, {by, at}]}; merged++; }
  }
  if (!added && !merged) return {review:current, added, merged};
  return {review:withHistory(current, 'Recorded ' + (added + merged) + ' performance entries', {...current, performance}, id), added, merged};
}
export function removePerformance(review, keys, {id = 'op-remove'} = {}) {
  const current = base(review), performance = {...current.performance};
  for (const k of keys) delete performance[k];
  return withHistory(current, 'Removed performance entries', {...current, performance}, id);
}

/** A group needs at least two players and a context. Pairs are never inferred. */
export function validateGroup({players = [], context = ''}) {
  const unique = new Set(players);
  if (unique.size < 2) return 'Choose at least two players.';
  if (!String(context).trim()) return 'Say what the group did together.';
  return null;
}
export function addGroup(review, {players, context, notes = '', by = 'Organiser', at = new Date().toISOString(), id = 'grp-' + at}) {
  const current = base(review), error = validateGroup({players, context});
  if (error) return {review:current, error};
  const group = {id, players:[...new Set(players)].sort(), context:context.trim(), notes:String(notes).trim(), by, at};
  return {review:withHistory(current, 'Added coordination group', {...current, coordination:[...current.coordination, group]}, id)};
}
export const removeGroup = (review, groupId) => { const current = base(review); return withHistory(current, 'Removed coordination group', {...current, coordination:current.coordination.filter(g => g.id !== groupId)}, 'rm-' + groupId); };

export function addNote(review, {text, by = 'Organiser', at = new Date().toISOString(), id = 'note-' + at}) {
  const current = base(review);
  if (!String(text).trim()) return current;
  return withHistory(current, 'Added battle note', {...current, notes:[...current.notes, {id, text:String(text).trim(), by, at}]}, id);
}
export const removeNote = (review, noteId) => { const current = base(review); return withHistory(current, 'Removed battle note', {...current, notes:current.notes.filter(n => n.id !== noteId)}, 'rm-' + noteId); };

export function canUndo(review) { return (review?.history || []).length > 0; }
export function undo(review) {
  const current = base(review), last = current.history.at(-1);
  if (!last) return {review:current, label:null};
  return {review:{...empty(), ...last.before, history:current.history.slice(0, -1)}, label:last.label};
}

/** Draft recovery: serialise/restore what the organiser had selected but not saved. */
export const draftKey = (slot) => 'foundry-v4-review-draft:' + slot;
export const sanitiseDraft = value => {
  const d = value && typeof value === 'object' ? value : {};
  return {players:Array.isArray(d.players) ? d.players.map(String) : [], categories:Array.isArray(d.categories) ? d.categories.filter(c => CATEGORIES.includes(c)) : [], note:typeof d.note === 'string' ? d.note : ''};
};

/** Merge two organisers' reviews: union by key, provenance combined, groups/notes by id. Used by conflict handling (M6). */
export function mergeReviews(a, b) {
  const x = base(a), y = base(b), performance = {...x.performance};
  for (const [k, entry] of Object.entries(y.performance)) {
    const have = performance[k];
    performance[k] = have ? {...have, by:[...have.by, ...entry.by.filter(e => !have.by.some(h => h.by === e.by))]} : entry;
  }
  const byId = list => Object.values(Object.fromEntries(list.map(item => [item.id, item])));
  return {...empty(), performance, coordination:byId([...x.coordination, ...y.coordination]), notes:byId([...x.notes, ...y.notes]), history:[]};
}

/** Per-player filter helpers for the bulk UI. */
export const filterPlayers = (players, {query = '', attended = null, status = {}}) => players
  .filter(p => !query || p.name.toLowerCase().includes(query.trim().toLowerCase()))
  .filter(p => attended === null || (status[p.id] === 'attended') === attended);

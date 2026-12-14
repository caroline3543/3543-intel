// Optional battle details kept on an event record as `event.battle`. Every field is optional and unknown
// values stay empty: nothing here invents an opponent, a result or a score.
//
// event.battle = {
//   opponentTag:   'ICE'            // alliance tag, without brackets
//   opponentName:  'Frostfang'      // full alliance name, shown on the event page only
//   opponentState: '3512'
//   result:        'victory' | 'defeat' | 'draw' | 'unknown'   (Castle Battle: 'held' | 'lost' | 'unknown')
//   ourScore, theirScore: whole numbers
// }

export const RESULT_OPTIONS = {
  foundry: ['victory', 'defeat', 'draw', 'unknown'],
  canyon: ['victory', 'defeat', 'draw', 'unknown'],
  castle: ['held', 'lost', 'unknown'],
};
const LABELS = { victory: 'Victory', defeat: 'Defeat', draw: 'Draw', held: 'Held', lost: 'Lost' };
const TONES = { victory: 'win', held: 'win', defeat: 'loss', lost: 'loss', draw: 'neutral' };

const text = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const whole = (v) => (v === '' || v == null ? null : Number.isSafeInteger(Number(v)) && Number(v) >= 0 ? Number(v) : null);

// Cleans a stored or entered value. Returns null when nothing is known.
export function normaliseBattle(input, kind) {
  if (!input || typeof input !== 'object') return null;
  const out = {};
  const tag = text(input.opponentTag).replace(/^\[|\]$/g, '').trim();
  if (tag) out.opponentTag = tag;
  const name = text(input.opponentName);
  if (name) out.opponentName = name;
  const state = text(input.opponentState).replace(/\D/g, '');
  if (state) out.opponentState = state;
  const allowed = RESULT_OPTIONS[kind] || RESULT_OPTIONS.foundry;
  if (allowed.includes(input.result)) out.result = input.result;
  const ours = whole(input.ourScore), theirs = whole(input.theirScore);
  if (ours != null) out.ourScore = ours;
  if (theirs != null) out.theirScore = theirs;
  return Object.keys(out).length ? out : null;
}

// What the ledger shows: result word and tone, and a compact opponent line ('ICE · 3512' or 'State 3512').
// 'unknown' is a deliberate answer, so it shows nothing rather than repeating itself.
export function battleSummary(event) {
  const b = normaliseBattle(event?.battle, event?.kind);
  if (!b) return { result: '', tone: '', opponent: '' };
  const result = LABELS[b.result] || '';
  const opponent = b.opponentTag
    ? [b.opponentTag, b.opponentState].filter(Boolean).join(' · ')
    : b.opponentState ? 'State ' + b.opponentState : '';
  return { result, tone: result ? TONES[b.result] : '', opponent };
}

// Attendance colour bands: green from 90%, gold from 80%, red below 80%.
export const attendanceTone = (rate) => (rate >= 90 ? 'good' : rate >= 80 ? 'warn' : 'low');

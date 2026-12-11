// What the organiser reads for each save outcome. Concise, accurate, and always paired with a way forward.
import {SAVE_STATES as S} from './importSaver.js';

const STALE = {
  'event-changed': 'The event changed while you were reviewing. Review the import again.',
  'roster-changed': 'The roster changed while you were reviewing. Review the import again.',
  'blocked-conflict': 'Resolve the workspace conflict first, then save the import.',
  'choose-copy': 'Open the shared roster first, then save the import.',
  'power-only': 'Troop power imports can’t change registration.',
  'invalid': 'This import can’t be saved. Review it again.',
};

export const BUTTONS = {
  save: 'Save import', saving: 'Saving import…', retrySync: 'Retry sync', continueOffline: 'Continue offline',
  tryAgain: 'Try again', back: 'Back to review', verify: 'Verify save',
};

// actions: which buttons to offer, primary first.
export function describeSaveOutcome(outcome) {
  switch (outcome?.state) {
    case S.fullySaved:
      return {tone: 'success', title: 'Import saved', body: '', actions: []};
    case S.savedPending:
    case S.syncFailed:
      return {tone: 'warning', title: 'Saved on this device', body: 'Other organisers cannot see these changes yet.', actions: ['retrySync', 'continueOffline']};
    case S.conflict:
      return {tone: 'warning', title: 'Another organiser changed this roster', body: 'Your import is saved on this device. Review the conflict to choose which version to keep.', actions: ['retrySync', 'continueOffline']};
    case S.localFailed: {
      if (outcome.notSaved) return {tone: 'error', title: 'That import wasn’t saved', body: 'Your import draft is still available.', actions: ['tryAgain', 'back']};
      if (outcome.reason === 'blocked') return {tone: 'error', title: 'Import isn’t available here', body: outcome.detail || 'Open the shared roster to import players.', actions: ['back']};
      const stale = STALE[outcome.reason];
      if (stale || outcome.stale) return {tone: 'error', title: 'Import couldn’t be saved', body: stale ?? STALE['roster-changed'], actions: ['back']};
      return {tone: 'error', title: 'Import couldn’t be saved', body: 'Your import draft is still available.', actions: ['tryAgain', 'back']};
    }
    case S.uncertain:
      return {tone: 'warning', title: 'We couldn’t confirm whether your changes were saved.', body: '', actions: ['verify', 'back']};
    default:
      return {tone: 'neutral', title: '', body: '', actions: []};
  }
}

// Secondary line explaining why shared sync didn't complete. Plain, never blames the organiser.
export function describeReason(outcome) {
  if (![S.savedPending, S.syncFailed].includes(outcome?.state)) return '';
  switch (outcome.reason) {
    case 'storage': return 'Shared saving is temporarily limited.';
    case 'unavailable': return 'The shared roster isn’t reachable right now.';
    case 'timeout': case 'waiting': return 'The shared roster is slow to answer.';
    default: return 'We couldn’t reach the shared roster.';
  }
}

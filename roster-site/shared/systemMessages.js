const messages = {
  healthy: ['Up to date', 'Your shared player information is up to date.'],
  updating: ['Updating player information', 'You can continue using the app while updates are completed.'],
  membership: ['Some player information needs checking', 'We couldn’t check some alliance memberships. Previously confirmed information is still available.'],
  provider: ['Player updates temporarily unavailable', 'We couldn’t reach the player information service. Check again later.'],
  limit: ['Player updates temporarily paused', 'We’ve reached the current update limit. Try again later.'],
  storage: ['Saving changes is temporarily limited', 'Some changes may need to wait until saving becomes available again.'],
  offline: ['Shared roster temporarily unavailable', 'We couldn’t connect to the shared roster. Check again in a moment.'],
  pending: ['Changes waiting to sync', 'Your changes are saved on this device. The app will try to sync them again.'],
  unsaved: ['Changes could not be saved', 'Download a device backup or retry before closing the app.'],
  fallback: ['Using spreadsheet data', 'The main database is temporarily unavailable. You’re viewing the last confirmed player information from Google Sheets.'],
  sheet: ['Spreadsheet changes haven’t synced', 'We couldn’t complete spreadsheet sync. Check the workbook before trying again.'],
  conflict: ['Some changes need reviewing', 'The same information was updated in two places. Review the differences before choosing which version to keep.'],
  expired: ['Please sign in again', 'Your session has expired. Sign in again to continue.'],
  denied: ['Access needed', 'Ask the workspace owner for access to this action.'],
  busy: ['Update already running', 'An update is already running. Check again in a moment.'],
  password: ['Couldn’t open the roster', 'Check the password and try again.'],
  unknown: ['Something didn’t work', 'We couldn’t complete this action. Please try again.'],
};

export function systemMessage(kind) {
  const [title, description] = messages[kind]??messages.unknown;
  return {title,description};
}

export function failureKind(error, fallback='unknown') {
  if (error?.code==='storage_restricted'||error?.status===402) return 'storage';
  if (error?.providerStatus===429||error?.status===429) return 'limit';
  if (error?.status===401) return 'expired';
  if (error?.status===403) return 'denied';
  if (error?.status===423) return 'busy';
  if (error?.status===409) return 'conflict';
  if (error?.name==='TimeoutError'||error?.name==='AbortError'||error instanceof TypeError) return fallback==='unknown'?'offline':fallback;
  return fallback;
}

export function publicFailure(error, fallback) {
  return systemMessage(failureKind(error,fallback)).description;
}

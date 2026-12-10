// Keep the receipt tied to the original scope and each record's last operation.
// The server still checks the same expectations against the latest revision.
export function guardedUndoChanges(receipt, scope, readOperation) {
  if (!receipt || receipt.battle !== scope || !receipt.changes.length) return null;
  return receipt.changes.every(change => readOperation(change.player) === change.expected)
    ? receipt.changes : null;
}

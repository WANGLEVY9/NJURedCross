/* Only confirmed public discards. This is a display record, separate from engine state.
 * Never inspect an opponent's hand or try to infer someone else's choices from a pending action. */
export function createRiver() {
  return { rows: [[],[],[],[]], center: null };
}

function settleCenter(history) {
  const old = history.center;
  if (!old) return;
  const row = history.rows[old.by];
  row.push(old.tile);
  if (row.length > 6) row.shift();
  history.center = null;
}

/** Call exactly once after accepting an action. A deferred claim may resolve on a subsequent pass. */
export function recordRiver(history, action, state) {
  if (action.type === 'discard' && state.lastDiscard) {
    settleCenter(history);
    const { by, tile } = state.lastDiscard;
    history.center = { by, tile };
  } else if (action.type === 'claim' && (!state.lastDiscard || action.choice === 'hu')) {
    history.center = null;
  } else if (action.type === 'gang' && !state.lastDiscard) {
    // A self-declared kong is from hand, not from the previous seat's discard.
    settleCenter(history);
  }
}

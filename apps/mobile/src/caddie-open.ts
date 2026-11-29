let queued = false;
let askOnly = false;

/** Home Ask opens the caddie sheet and does not start a round. */
export function queueCaddieSheet(): void {
  queued = true;
  askOnly = true;
}

export function consumeCaddieSheet(): boolean {
  const open = queued;
  queued = false;
  return open;
}

/** True while Home Ask is open. Reading it does not start a round or clear the flag. */
export function isAskOnly(): boolean {
  return askOnly;
}

export function clearAskOnly(): void {
  askOnly = false;
}

export function consumeAskOnly(): boolean {
  const visit = askOnly;
  askOnly = false;
  return visit;
}

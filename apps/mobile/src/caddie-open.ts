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

export function consumeAskOnly(): boolean {
  const visit = askOnly;
  askOnly = false;
  return visit;
}

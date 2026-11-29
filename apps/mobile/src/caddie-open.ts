let queued = false;

/** Home Ask asks the round screen to open the caddie sheet on top. */
export function queueCaddieSheet(): void {
  queued = true;
}

export function consumeCaddieSheet(): boolean {
  const open = queued;
  queued = false;
  return open;
}

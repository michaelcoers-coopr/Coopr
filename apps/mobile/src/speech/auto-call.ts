/** Pure rules for when the caddie may speak a shot. No audio, no React. */

export const SETTLE_MS = 2500;
export const MOVE_YARDS = 4;
export const MEANINGFUL_YARDS = 12;
export const CLUB_HOLD_YARDS = 5;
export const GPS_MAX_AGE_MS = 30_000;
export const LOST_START_MS = 2000;

export interface ShotPick {
  label: string;
  yards: number;
  aim: string;
  fromTee: boolean;
}

export interface AutoCallState {
  hole: number | null;
  tee: string | null;
  spokenKey: string | null;
  pendingKey: string | null;
  spokenYards: number | null;
  spokenClub: string | null;
  spokeTeePlan: boolean;
  lastGpsYards: number | null;
  lastGpsAt: number | null;
  stableSince: number | null;
  gpsLive: boolean;
  muted: boolean;
  attempts: number;
  failed: boolean;
  pendingAt: number | null;
}

export interface AutoCallInput {
  hole: number;
  pick: ShotPick | null;
  source: 'Card' | 'GPS' | 'Manual';
  gpsYards: number | null;
  gpsAt: number | null;
  screenYards: number | null;
  tee: string;
  now: number;
  muted: boolean;
  started: boolean;
  inFlight: boolean;
  failed: boolean;
}

export function emptyAutoCall(): AutoCallState {
  return {
    hole: null,
    tee: null,
    spokenKey: null,
    pendingKey: null,
    spokenYards: null,
    spokenClub: null,
    spokeTeePlan: false,
    lastGpsYards: null,
    lastGpsAt: null,
    stableSince: null,
    gpsLive: false,
    muted: false,
    attempts: 0,
    failed: false,
    pendingAt: null,
  };
}

export function displayAim(pick: ShotPick, screenYards: number): string {
  const shown = Math.round(screenYards);
  if (pick.yards < shown) return 'Comes up short';
  if (shown - pick.yards > 16 || pick.aim === 'Wide fairway') return 'This shot';
  return pick.aim;
}

export function shortCall(pick: ShotPick, screenYards: number): string {
  const shown = Math.round(screenYards);
  if (pick.yards < shown) return shown + ' yards. ' + pick.label + ' comes up short.';
  if (shown - pick.yards > 16) return shown + ' yards. ' + pick.label + ' for this shot.';
  return shown + ' yards. ' + pick.label + '. ' + displayAim(pick, screenYards) + '.';
}

function shownYards(input: AutoCallInput): number | null {
  if (input.screenYards != null && Number.isFinite(input.screenYards) && input.screenYards > 0) {
    return input.screenYards;
  }
  if (input.pick && Number.isFinite(input.pick.yards) && input.pick.yards > 0) return input.pick.yards;
  return null;
}

function callKey(hole: number, tee: string, screenYards: number, pick: ShotPick): string {
  return [hole, tee, Math.round(screenYards), pick.label, pick.aim, Math.round(pick.yards)].join('|');
}

function gpsEligible(input: AutoCallInput): boolean {
  if (input.source !== 'GPS' || input.gpsYards == null || input.gpsAt == null) return false;
  if (!Number.isFinite(input.gpsYards) || input.gpsYards <= 0) return false;
  const age = input.now - input.gpsAt;
  return age >= -1000 && age < GPS_MAX_AGE_MS;
}

function moving(state: AutoCallState, yards: number): boolean {
  if (state.lastGpsYards == null) return false;
  return Math.abs(yards - state.lastGpsYards) >= MOVE_YARDS;
}

function confirm(state: AutoCallState, started: boolean): AutoCallState {
  if (!state.pendingKey) return state;
  if (started) {
    return { ...state, spokenKey: state.pendingKey, pendingKey: null, pendingAt: null };
  }
  return state;
}

export function advanceAutoCall(
  state: AutoCallState,
  input: AutoCallInput,
): { state: AutoCallState; speak: string | null; stop: boolean } {
  const holeChanged = state.hole != null && state.hole !== input.hole;
  const teeChanged = state.tee != null && state.tee !== input.tee;

  if (input.muted) {
    let next: AutoCallState = holeChanged || teeChanged
      ? { ...emptyAutoCall(), hole: input.hole, tee: input.tee, muted: true }
      : { ...confirm(state, input.started), hole: input.hole, tee: input.tee, muted: true };
    if (!input.started) next = { ...next, pendingKey: null };
    return { state: next, speak: null, stop: !state.muted || holeChanged || teeChanged };
  }

  let next: AutoCallState = holeChanged || teeChanged
    ? { ...emptyAutoCall(), hole: input.hole, tee: input.tee }
    : { ...confirm(state, input.started), hole: input.hole, tee: input.tee, muted: false };
  const stop = holeChanged || teeChanged;
  const yards = shownYards(input);

  if (!input.pick || yards == null) {
    return { state: next, speak: null, stop };
  }

  if (next.failed || input.failed) {
    return { state: { ...next, failed: true, pendingKey: null }, speak: null, stop };
  }
  if (next.pendingKey && !input.started) {
    if (input.inFlight) return { state: next, speak: null, stop };
    const waited = next.pendingAt == null ? 0 : input.now - next.pendingAt;
    if (waited < LOST_START_MS) return { state: next, speak: null, stop };
    if (next.attempts >= 2) {
      return { state: { ...next, failed: true, pendingKey: null }, speak: null, stop };
    }
    next = { ...next, attempts: next.attempts + 1, pendingAt: input.now };
    return { state: next, speak: shortCall(input.pick, yards), stop };
  }

  const live = gpsEligible(input);
  if (live && input.gpsYards != null) {
    const gpsYards = input.gpsYards;
    const isMoving = moving(next, gpsYards);
    const stableSince = isMoving || next.stableSince == null ? input.now : next.stableSince;
    next = {
      ...next,
      gpsLive: true,
      lastGpsYards: gpsYards,
      lastGpsAt: input.now,
      stableSince: isMoving ? input.now : stableSince,
    };
    if (isMoving || input.now - (next.stableSince ?? input.now) < SETTLE_MS) {
      return { state: next, speak: null, stop };
    }
    const key = callKey(input.hole, input.tee, yards, input.pick);
    if (next.spokenKey === key) return { state: next, speak: null, stop };
    const clubChanged = next.spokenClub != null && next.spokenClub !== input.pick.label;
    if (clubChanged && next.spokenYards != null && Math.abs(yards - next.spokenYards) < CLUB_HOLD_YARDS) {
      return { state: next, speak: null, stop };
    }
    if (
      !clubChanged &&
      next.spokenYards != null &&
      Math.abs(yards - next.spokenYards) < MEANINGFUL_YARDS &&
      next.spokenKey != null
    ) {
      return { state: next, speak: null, stop };
    }
    next = {
      ...next,
      pendingKey: key,
      pendingAt: input.now,
      attempts: 1,
      failed: false,
      spokenYards: yards,
      spokenClub: input.pick.label,
    };
    return { state: next, speak: shortCall(input.pick, yards), stop };
  }

  next = { ...next, gpsLive: false, lastGpsYards: null, lastGpsAt: null, stableSince: null };

  // No eligible GPS. Card and manual distances are on screen. Do not invent a GPS position.
  if (input.source === 'GPS') return { state: next, speak: null, stop };
  if (input.source !== 'Card' && input.source !== 'Manual') return { state: next, speak: null, stop };

  const key = callKey(input.hole, input.tee, yards, input.pick);
  if (next.spokenKey === key) return { state: next, speak: null, stop };
  if (next.spokenKey && next.spokenClub === input.pick.label && next.tee === input.tee && next.spokenYards === Math.round(yards) && Math.round(input.pick.yards) === Number(next.spokenKey.split('|')[5])) {
    return { state: next, speak: null, stop };
  }
  next = {
    ...next,
    pendingKey: key,
    pendingAt: input.now,
    attempts: 1,
    failed: false,
    spokenYards: yards,
    spokenClub: input.pick.label,
    spokeTeePlan: true,
  };
  return { state: next, speak: shortCall(input.pick, yards), stop };
}

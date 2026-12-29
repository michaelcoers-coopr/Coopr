/** Pure rules for when the caddie may speak a shot. No audio, no React. */

export const SETTLE_MS = 2500;
export const MOVE_YARDS = 4;
export const MEANINGFUL_YARDS = 12;
export const GPS_MAX_AGE_MS = 30_000;

export interface ShotPick {
  label: string;
  yards: number;
  aim: string;
  fromTee: boolean;
}

export interface AutoCallState {
  hole: number | null;
  spokenKey: string | null;
  spokenYards: number | null;
  spokeTeePlan: boolean;
  lastGpsYards: number | null;
  lastGpsAt: number | null;
  stableSince: number | null;
  gpsLive: boolean;
}

export interface AutoCallInput {
  hole: number;
  pick: ShotPick | null;
  source: 'Card' | 'GPS' | 'Manual';
  gpsYards: number | null;
  gpsAt: number | null;
  now: number;
  muted: boolean;
}

export function emptyAutoCall(): AutoCallState {
  return {
    hole: null,
    spokenKey: null,
    spokenYards: null,
    spokeTeePlan: false,
    lastGpsYards: null,
    lastGpsAt: null,
    stableSince: null,
    gpsLive: false,
  };
}

export function shortCall(pick: ShotPick): string {
  return Math.round(pick.yards) + ' yards. ' + pick.label + '. ' + pick.aim + '.';
}

function callKey(hole: number, pick: ShotPick): string {
  return [hole, Math.round(pick.yards), pick.label, pick.aim].join('|');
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

export function advanceAutoCall(
  state: AutoCallState,
  input: AutoCallInput,
): { state: AutoCallState; speak: string | null; stop: boolean } {
  if (input.muted) {
    return { state: { ...state, hole: input.hole }, speak: null, stop: true };
  }

  const holeChanged = state.hole !== input.hole;
  let next: AutoCallState = holeChanged
    ? { ...emptyAutoCall(), hole: input.hole }
    : { ...state, hole: input.hole };
  const stop = holeChanged;

  if (!input.pick || !Number.isFinite(input.pick.yards) || input.pick.yards <= 0) {
    return { state: next, speak: null, stop };
  }

  const live = gpsEligible(input);
  if (live && input.gpsYards != null) {
    const yards = input.gpsYards;
    const isMoving = moving(next, yards);
    const stableSince = isMoving || next.stableSince == null ? input.now : next.stableSince;
    next = {
      ...next,
      gpsLive: true,
      lastGpsYards: yards,
      lastGpsAt: input.now,
      stableSince: isMoving ? input.now : stableSince,
    };
    if (isMoving || input.now - (next.stableSince ?? input.now) < SETTLE_MS) {
      return { state: next, speak: null, stop };
    }
    const key = callKey(input.hole, input.pick);
    if (next.spokenKey === key) return { state: next, speak: null, stop };
    if (
      next.spokenYards != null &&
      Math.abs(input.pick.yards - next.spokenYards) < MEANINGFUL_YARDS &&
      next.spokenKey != null
    ) {
      return { state: next, speak: null, stop };
    }
    next = { ...next, spokenKey: key, spokenYards: input.pick.yards };
    return { state: next, speak: shortCall(input.pick), stop };
  }

  next = { ...next, gpsLive: false, lastGpsYards: null, lastGpsAt: null, stableSince: null };

  // No eligible GPS. Tee plan only, and only before a live position was used.
  if (next.spokeTeePlan || next.spokenKey) return { state: next, speak: null, stop };
  if (input.source === 'Manual') return { state: next, speak: null, stop };
  if (!input.pick.fromTee && input.source !== 'Card') return { state: next, speak: null, stop };

  const key = callKey(input.hole, input.pick);
  next = { ...next, spokenKey: key, spokenYards: input.pick.yards, spokeTeePlan: true };
  return { state: next, speak: shortCall(input.pick), stop };
}

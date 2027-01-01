/** Pure rules for when the caddie may speak a shot. No audio, no React. */

export const SETTLE_MS = 2500;
export const MOVE_YARDS = 4;
export const MEANINGFUL_YARDS = 12;
export const GPS_MAX_AGE_MS = 30_000;
export const LOST_START_MS = 2000;
export const GPS_WAIT_MS = 2000;
export const CORRECT_MS = 20_000;
/** A new shot is a settled move of at least this many yards from the last spoken number. */
export const SHOT_YARDS = 25;
/** Do not start another automatic call until this long after the last one began. */
export const SHOT_COOLDOWN_MS = 1_000;

export function correctionLine(yards: number, club: string, kind: 'gps' | 'weather'): string {
  const shown = Math.round(yards);
  return (kind === 'gps' ? 'GPS has you at ' : 'Weather has you at ') + shown + '. ' + club + '.';
}

/** One shot yardage for the card and the automatic line. */
export function cardShotYards(input: {
  gpsCenter?: number | null;
  playsLike?: number | null;
  yardage?: number | null;
}): number | null {
  if (input.gpsCenter != null && Number.isFinite(input.gpsCenter)) return input.gpsCenter;
  if (input.playsLike != null && Number.isFinite(input.playsLike)) return input.playsLike;
  return input.yardage ?? null;
}

export interface ShotPick {
  label: string;
  yards: number;
  aim: string;
  fromTee: boolean;
  metric?: 'carry' | 'total' | null;
}

export interface CallFacts {
  par?: number | null;
  atTee?: boolean | null;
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
  failedKey: string | null;
  pendingAt: number | null;
  outcomeKey: string | null;
  outcome: LineOutcome | null;
  waitStartedAt: number | null;
  spokenAt: number | null;
  spokeGps: boolean;
  corrected: boolean;
}

export type LineOutcome = 'finished' | 'cancelled-after-start' | 'cancelled-before-start' | 'failed-before-start';

export interface AutoCallInput {
  hole: number;
  pick: ShotPick | null;
  source: 'Card' | 'GPS' | 'Manual';
  gpsYards: number | null;
  gpsAt: number | null;
  screenYards: number | null;
  tee: string;
  par?: number | null;
  atTee?: boolean | null;
  now: number;
  muted: boolean;
  started: boolean;
  inFlight: boolean;
  failed: boolean;
  retry?: boolean;
  outcome?: LineOutcome | null;
  outcomeKey?: string | null;
  gpsOn?: boolean;
  gpsOffHole?: boolean;
  askOpen?: boolean;
  /** Score panel is open. Hold the call the same way Ask does. */
  scoreOpen?: boolean;
  scored?: boolean;
  listening?: boolean;
  /** Full and Calls only speak again after a settled new shot position. */
  everyShot?: boolean;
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
    failedKey: null,
    pendingAt: null,
    outcomeKey: null,
    outcome: null,
    waitStartedAt: null,
    spokenAt: null,
    spokeGps: false,
    corrected: false,
  };
}

function startedOutcome(outcome: LineOutcome | null): boolean {
  return outcome === 'finished' || outcome === 'cancelled-after-start';
}

const REACH_YARDS = 16;

function storedYards(pick: ShotPick): number | null {
  if (!Number.isFinite(pick.yards) || pick.yards <= 0) return null;
  return Math.round(pick.yards);
}

function metricKnown(pick: ShotPick): pick is ShotPick & { metric: 'carry' | 'total' } {
  return pick.metric === 'carry' || pick.metric === 'total';
}

function onTee(pick: ShotPick, facts?: CallFacts): boolean | null {
  if (facts?.atTee === true || facts?.atTee === false) return facts.atTee;
  if (pick.fromTee === true || pick.fromTee === false) return pick.fromTee;
  return null;
}

function knownPar(facts?: CallFacts): number | null {
  if (facts?.par == null || !Number.isFinite(facts.par)) return null;
  return facts.par;
}

/** Gap only when the stored distance and its carry/total type are both known. */
function honestGap(pick: ShotPick, shown: number): number | null {
  const yards = storedYards(pick);
  if (yards == null || !metricKnown(pick)) return null;
  const gap = shown - yards;
  return gap > 0 ? gap : null;
}

function shortBy(pick: ShotPick, shown: number): number | null {
  const yards = storedYards(pick);
  if (yards == null) return null;
  const gap = shown - yards;
  return gap > 0 ? gap : null;
}

type ShotKind = 'reach-short' | 'position-tee' | 'position-away' | 'neutral-short' | 'cover';

function shotKind(pick: ShotPick, shown: number, facts?: CallFacts): ShotKind {
  if (storedYards(pick) == null) return 'neutral-short';
  const gap = shortBy(pick, shown);
  if (gap == null) return 'cover';
  if (gap <= REACH_YARDS) return 'reach-short';
  const par = knownPar(facts);
  const tee = onTee(pick, facts);
  if (par === 3 && tee === true) return 'reach-short';
  if ((par === 4 || par === 5) && tee === true) return 'position-tee';
  if (tee === false) return 'position-away';
  return 'neutral-short';
}

function shortPhrase(pick: ShotPick, shown: number): string {
  const gap = honestGap(pick, shown);
  if (gap == null) return 'comes up short';
  if (pick.metric === 'carry') return 'carry comes up about ' + gap + ' short';
  return 'comes up about ' + gap + ' short';
}

export function displayAim(pick: ShotPick, screenYards: number, facts?: CallFacts): string {
  const shown = Math.round(screenYards);
  const kind = shotKind(pick, shown, facts);
  if (kind === 'reach-short') {
    const gap = honestGap(pick, shown);
    if (gap == null) return 'Comes up short';
    return pick.metric === 'carry' ? 'Carry comes up about ' + gap + ' short' : 'Comes up about ' + gap + ' short';
  }
  if (kind === 'position-tee') return 'Off the tee';
  if (kind === 'position-away') return 'Move it up';
  if (kind === 'neutral-short') return 'This shot';
  const yards = storedYards(pick);
  if (yards != null && yards - shown > REACH_YARDS) return 'This shot';
  if (pick.aim === 'Wide fairway') return 'This shot';
  return pick.aim;
}

export function shortCall(pick: ShotPick, screenYards: number, facts?: CallFacts): string {
  const shown = Math.round(screenYards);
  const kind = shotKind(pick, shown, facts);
  if (kind === 'reach-short') return shown + ' yards. ' + pick.label + ' ' + shortPhrase(pick, shown) + '.';
  if (kind === 'position-tee') return shown + ' yards. ' + pick.label + ' off the tee.';
  if (kind === 'position-away') return shown + ' yards. ' + pick.label + ' to move it up.';
  if (kind === 'neutral-short') return shown + ' yards. ' + pick.label + '.';
  const yards = storedYards(pick);
  if (yards != null && yards - shown > REACH_YARDS) return shown + ' yards. ' + pick.label + ' for this shot.';
  return shown + ' yards. ' + pick.label + '. ' + displayAim(pick, screenYards, facts) + '.';
}

function callFacts(input: AutoCallInput): CallFacts {
  return { par: input.par, atTee: input.atTee ?? input.pick?.fromTee ?? null };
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
  if (next.waitStartedAt == null) next = { ...next, waitStartedAt: input.now };

  if (next.spokenKey != null && !next.corrected) {
    const opened = next.waitStartedAt ?? next.spokenAt ?? input.now;
    const inWindow = input.now - opened <= CORRECT_MS;
    const clubChanged = next.spokenClub != null && input.pick.label !== next.spokenClub;
    const leftTee = next.spokenYards != null && yards < next.spokenYards * 0.5;
    const gpsLate = !!input.gpsOn && !next.spokeGps && !input.gpsOffHole && gpsEligible(input);
    const weatherLate = input.source === 'Card' && !gpsEligible(input) && next.spokenYards != null && Math.round(yards) !== next.spokenYards;
    const blocked = !!input.askOpen || !!input.scoreOpen || !!input.scored || !!input.listening || input.inFlight || !!input.gpsOffHole || leftTee;
    if (inWindow && clubChanged && (gpsLate || weatherLate) && !blocked) {
      next = { ...next, corrected: true, pendingKey: 'correct|' + input.hole, pendingAt: input.now };
      return {
        state: next,
        speak: correctionLine(yards, input.pick.label, gpsLate ? 'gps' : 'weather'),
        stop: false,
      };
    }
    if (!inWindow || input.scored || leftTee) {
      next = { ...next, corrected: true };
    }
  }

  const keyNow = callKey(input.hole, input.tee, yards, input.pick);
  if (input.outcome && input.outcomeKey === keyNow) {
    next = { ...next, outcome: input.outcome, outcomeKey: input.outcomeKey };
    if (startedOutcome(input.outcome)) {
      next = { ...next, spokenKey: input.outcomeKey, pendingKey: null, pendingAt: null, failed: false, failedKey: null };
    } else if (input.outcome === 'cancelled-before-start') {
      next = { ...next, pendingKey: null, pendingAt: null, failed: false, failedKey: null };
    } else if (input.outcome === 'failed-before-start') {
      next = { ...next, pendingKey: input.outcomeKey, failed: false };
    }
  }
  const unmuted = state.muted && !input.muted;
  if (next.outcomeKey === keyNow && startedOutcome(next.outcome)) {
    return { state: { ...next, spokenKey: keyNow, pendingKey: null }, speak: null, stop };
  }
  if ((unmuted || input.retry) && next.outcomeKey === keyNow && !startedOutcome(next.outcome)) {
    next = { ...next, failed: false, failedKey: null, attempts: 0, outcome: null, pendingKey: null, pendingAt: null };
  }
  if (next.outcomeKey === keyNow && next.outcome === 'cancelled-before-start' && !unmuted && !input.retry) {
    return { state: next, speak: null, stop };
  }
  if (next.failed && next.failedKey === keyNow && !unmuted && !input.retry) {
    return { state: next, speak: null, stop };
  }
  if (next.outcomeKey === keyNow && next.outcome === 'failed-before-start' && next.attempts < 2 && !input.inFlight) {
    next = { ...next, attempts: next.attempts + 1, pendingKey: keyNow, pendingAt: input.now, outcome: null };
    return { state: next, speak: shortCall(input.pick, yards, callFacts(input)), stop };
  }
  if (next.outcomeKey === keyNow && next.outcome === 'failed-before-start' && next.attempts >= 2) {
    return { state: { ...next, failed: true, failedKey: keyNow, pendingKey: null }, speak: null, stop };
  }
  if (next.pendingKey && !input.started) {
    if (input.inFlight) return { state: next, speak: null, stop };
    return { state: next, speak: null, stop };
  }

  if (input.gpsOn && next.spokenKey == null) {
    const waitStartedAt = next.waitStartedAt ?? input.now;
    if (next.waitStartedAt == null) next = { ...next, waitStartedAt };
    const waited = input.now - waitStartedAt;
    const usable = !input.gpsOffHole && gpsEligible(input);
    if (!input.gpsOffHole && !usable && waited < GPS_WAIT_MS) {
      return { state: next, speak: null, stop };
    }
    if (usable && input.gpsYards != null) {
      const gpsYards = input.gpsYards;
      const isMoving = moving(next, gpsYards);
      next = {
        ...next,
        gpsLive: true,
        lastGpsYards: gpsYards,
        lastGpsAt: input.now,
        stableSince: isMoving || next.stableSince == null ? input.now : next.stableSince,
      };
      if (isMoving && waited < GPS_WAIT_MS) {
        return { state: next, speak: null, stop };
      }
      const key = callKey(input.hole, input.tee, yards, input.pick);
      next = {
        ...next,
        pendingKey: key,
        pendingAt: input.now,
        attempts: 1,
        failed: false,
        failedKey: null,
        outcome: null,
        outcomeKey: null,
        spokenYards: yards,
        spokenClub: input.pick.label,
        spokenAt: input.now,
        spokeGps: true,
      };
      return { state: next, speak: shortCall(input.pick, yards, callFacts(input)), stop };
    }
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
    if (next.spokenKey === key || (next.outcomeKey === key && startedOutcome(next.outcome))) {
      return { state: next, speak: null, stop };
    }
    // Without every-shot talk, GPS movement never speaks a second line on this hole.
    if (next.spokenKey != null && !input.everyShot) {
      return { state: next, speak: null, stop };
    }
    if (next.spokenKey != null && input.everyShot) {
      const moved = next.spokenYards != null && Math.abs(yards - next.spokenYards) >= SHOT_YARDS;
      const cooled = next.spokenAt == null || input.now - next.spokenAt >= SHOT_COOLDOWN_MS;
      const blocked = !!input.askOpen || !!input.scoreOpen || !!input.scored || !!input.listening || input.inFlight;
      if (!moved || !cooled || blocked) {
        return { state: next, speak: null, stop };
      }
    }
    next = {
      ...next,
      pendingKey: key,
      pendingAt: input.now,
      attempts: 1,
      failed: false,
      failedKey: null,
      outcome: null,
      outcomeKey: null,
      spokenYards: yards,
      spokenClub: input.pick.label,
      spokenAt: input.now,
      spokeGps: true,
    };
    return { state: next, speak: shortCall(input.pick, yards, callFacts(input)), stop };
  }

  next = { ...next, gpsLive: false, lastGpsYards: null, lastGpsAt: null, stableSince: null };

  // No eligible GPS. Card and manual distances are on screen. Do not invent a GPS position.
  if (input.source === 'GPS') return { state: next, speak: null, stop };
  if (input.source !== 'Card' && input.source !== 'Manual') return { state: next, speak: null, stop };

  const key = callKey(input.hole, input.tee, yards, input.pick);
  if (next.spokenKey === key || (next.outcomeKey === key && startedOutcome(next.outcome))) {
    return { state: next, speak: null, stop };
  }
  // Weather or a bag edit can change the card after the hole line. The card
  // updates. The automatic line does not speak again on this hole and tee.
  if (next.spokenKey != null && input.source === 'Card') {
    return { state: next, speak: null, stop };
  }
  if (next.spokenKey != null && input.everyShot && input.source === 'Manual') {
    const changed = next.spokenYards == null || Math.round(yards) !== next.spokenYards || next.spokenClub !== input.pick.label;
    const cooled = next.spokenAt == null || input.now - next.spokenAt >= SHOT_COOLDOWN_MS;
    const blocked = !!input.askOpen || !!input.scoreOpen || !!input.scored || !!input.listening || input.inFlight;
    if (!changed || !cooled || blocked) {
      return { state: next, speak: null, stop };
    }
  }
  if (next.spokenKey && next.spokenClub === input.pick.label && next.tee === input.tee && next.spokenYards === Math.round(yards) && Math.round(input.pick.yards) === Number(next.spokenKey.split('|')[5])) {
    return { state: next, speak: null, stop };
  }
  next = {
    ...next,
    pendingKey: key,
    pendingAt: input.now,
    attempts: 1,
    failed: false,
    failedKey: null,
    outcome: null,
    outcomeKey: null,
    spokenYards: yards,
    spokenClub: input.pick.label,
    spokeTeePlan: true,
    spokenAt: input.now,
    spokeGps: false,
  };
  return { state: next, speak: shortCall(input.pick, yards, callFacts(input)), stop };
}

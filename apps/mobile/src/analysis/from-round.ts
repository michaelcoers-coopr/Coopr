import type { FairwayResult, RoundInput, ShotInput } from '@coopr/analysis';
import { carryLandingOf, type CarryLanding } from '@coopr/engine';

export interface CardHole {
  holeNumber: number;
  par: number | null;
  strokeIndex: number | null;
  yards: number | null;
}

export interface OpenRoundInput {
  holes: readonly (number | null)[];
  putts: readonly (number | null)[];
  penalties: readonly (number | null)[];
  playedOn: string;
  courseName: string;
  card: readonly CardHole[];
}

/** A round the phone already stored. Nulls stay null. Nothing here is sample data. */
export interface StoredRound {
  privateNotes?: import("../hole/private-note").NoteBook;
  id: string;
  playedOn: string;
  courseName: string;
  holes: {
    number: number;
    par: number | null;
    yards: number | null;
    strokeIndex: number | null;
    strokes: number | null;
    putts: number | null;
    penalties: number | null;
    fairway?: FairwayResult | null;
    gir?: boolean | null;
  }[];
}

export interface StoredShot {
  carryLanding?: CarryLanding;
  id: string;
  club: string;
  environment: 'course' | 'range' | 'simulator';
  carry: number | null;
  total: number | null;
  quality: 'measured' | 'user_confirmed' | 'estimated' | 'derived' | 'provisional' | 'unknown';
}

export function storedShots(
  shots: readonly {
    id: string;
    clubId?: string;
    swingMode?: string;
    carryLanding?: CarryLanding;
    clubLabel: string;
    environment: StoredShot['environment'];
    carry: number | null;
    total: number | null;
    origin: string;
  }[],
): StoredShot[] {
  // Dispersion groups by label. Do not merge two clubs or count repeated shot IDs.
  const seen = new Set<string>(), repeated = new Set<string>();
  const clubs = new Map<string, string | null>();
  // Unresolved storage references mean the batch could be incomplete.
  const unresolved = shots.some(s => s.id.startsWith('sim-pair-v1-'));
  const pairs = shots.map(shot => {
    if (seen.has(shot.id)) repeated.add(shot.id);
    seen.add(shot.id);
    if (unresolved || !shot.carryLanding || shot.origin !== 'csv' || shot.environment !== 'simulator' ||
        shot.swingMode !== 'stock' || !shot.clubId?.trim() || !shot.id.trim() || !shot.clubLabel.trim()) return;
    const pair = carryLandingOf(shot.carry, shot.carryLanding);
    if (!pair) return;
    const prior = clubs.get(shot.clubLabel);
    clubs.set(shot.clubLabel, prior === undefined || prior === shot.clubId ? shot.clubId : null);
    return pair;
  });
  return shots.map((shot, i) => {
    const carryLanding = !repeated.has(shot.id) && clubs.get(shot.clubLabel) === shot.clubId
      ? pairs[i] : undefined;
    return {
      ...(carryLanding && { carryLanding }),
      id: shot.id,
      club: shot.clubLabel,
      environment: shot.environment,
      carry: shot.carry,
      total: shot.total,
      quality: shot.origin === 'csv' ? 'measured' : 'user_confirmed',
    };
  });
}

export function openRound(input: OpenRoundInput): StoredRound | null {
  if (!input.holes.some((strokes) => strokes != null)) return null;
  const holes = input.holes.map((strokes, index) => {
    const card = input.card.find((hole) => hole.holeNumber === index + 1);
    return {
      number: index + 1,
      par: card?.par ?? null,
      yards: card?.yards ?? null,
      strokeIndex: card?.strokeIndex ?? null,
      strokes,
      putts: input.putts[index] ?? null,
      penalties: input.penalties[index] ?? null,
      fairway: null,
      gir: null,
    };
  });
  return { id: 'open', playedOn: input.playedOn, courseName: input.courseName, holes };
}

function landingOffsets(shot: StoredShot) {
  const pair = shot.environment === 'simulator' && shot.quality === 'measured'
    ? carryLandingOf(shot.carry, shot.carryLanding) : undefined;
  return {
    lateralYds: pair?.sideYds ?? null,
    longitudinalYds: pair && shot.carry != null ? shot.carry - pair.intendedCarryYds : null,
  };
}

export function toEngine(rounds: readonly StoredRound[], shots: readonly StoredShot[]): { rounds: RoundInput[]; shots: ShotInput[] } {
  return {
    rounds: rounds.map((round) => ({
      id: round.id,
      playedOn: round.playedOn,
      courseId: null,
      courseName: round.courseName,
      teeName: null,
      startPeriod: null,
      format: null,
      targetScore: null,
      isSample: false,
      quality: 'user_confirmed',
      holes: round.holes.map((hole) => ({
        number: hole.number,
        par: hole.par,
        yards: hole.yards,
        strokeIndex: hole.strokeIndex,
        strokes: hole.strokes,
        putts: hole.putts,
        penalties: hole.penalties ?? null,
        fairway: hole.fairway ?? null,
        gir: hole.gir ?? null,
        firstPuttFeet: null,
        teeClub: null,
        pressure: [],
        bbNet: null,
      })),
    })),
    shots: shots.map((shot) => ({
      id: shot.id,
      roundId: null,
      environment: shot.environment,
      hole: null,
      seq: null,
      club: shot.club,
      startLie: null,
      startDistToPinYds: null,
      endLie: null,
      endDistToPinYds: null,
      penaltyStrokes: 0,
      carryYds: shot.carry,
      totalYds: shot.total,
      carryQuality: shot.quality,
      ...landingOffsets(shot),
      isSample: false,
    })),
  };
}

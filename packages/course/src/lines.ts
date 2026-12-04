import { recommend, strategicTargetFor, type Hazard as CaddieHazard } from '@coopr/engine';
import { estimatedPlaysLike } from './auburn';
import geometry from './fixtures/auburn/geometry.json';

export const PLAY_LINES = ['conservative', 'balanced', 'aggressive'] as const;
export type PlayLineId = (typeof PLAY_LINES)[number];

const PLAY_TITLES: Record<PlayLineId, string> = {
  conservative: 'Conservative',
  balanced: 'Balanced',
  aggressive: 'Aggressive',
};

/** The button reads a title. The stored id stays lowercase. */
export function playTitle(id: PlayLineId): string {
  return PLAY_TITLES[id];
}

export interface PlayHazard {
  kind: string;
  side: 'left' | 'right' | 'front' | 'back';
  reach: number;
  carry: number;
  /** Yards off the hole line. Null when the extract has no offset. */
  offLineYd: number | null;
}

export interface PlayLine {
  id: PlayLineId;
  /** From the existing caddie target rules. */
  target: string;
  reason: string;
  carryYards: number;
  /** Card yardage, or a map reach/carry. Map numbers are Estimated. */
  carryLabel: 'Card' | 'Estimated';
  /** Present only when wind, elevation, and temperature were all supplied. */
  playsLikeYards: number | null;
  /** The hazard this line reaches. Absent when none is in play. */
  hazard: string | null;
}

export interface PlanPoint {
  x: number;
  y: number;
}

interface GeomFeature {
  kind: string | null;
  side: string | null;
  reachYd: number | null;
  offLineYd: number | null;
}

interface GeomHole {
  line: [number, number][];
  green: [number, number][];
  features?: GeomFeature[];
}

const geomHoles = (geometry as unknown as { holes: Record<string, GeomHole> }).holes;

/** What the three plays need. Auburn and High Cedars both satisfy it. */
export interface LineHazard<Tee extends string> {
  kind: string;
  side: string;
  offLineYd?: number | null;
  byTee: Partial<Record<Tee, { reach: number; carry: number }>>;
}

export interface LineHole<Tee extends string> {
  hole: number;
  elevationFt: number | null;
  lineYd: number;
  frontFromLineEndYd: number | null;
  backFromLineEndYd: number | null;
  yards: Record<Tee, number>;
  hazards: readonly LineHazard<Tee>[];
}

function positiveYard(value: number): number | null {
  if (!Number.isFinite(value) || value <= 0 || value > 800) return null;
  return Math.round(value);
}

function playDistances<Tee extends string>(hole: LineHole<Tee>, tee: Tee): { center: number; front: number | null; back: number | null } {
  const center = hole.yards[tee];
  const shift = center - hole.lineYd;
  return {
    center,
    front: hole.frontFromLineEndYd == null ? null : positiveYard(hole.lineYd + hole.frontFromLineEndYd + shift),
    back: hole.backFromLineEndYd == null ? null : positiveYard(hole.lineYd + hole.backFromLineEndYd + shift),
  };
}

function sideOf(value: string): PlayHazard['side'] | null {
  if (value === 'left' || value === 'right' || value === 'front' || value === 'back') return value;
  if (value === 'crosses') return 'front';
  return null;
}

/**
 * Beside the line of play. A bunker whose offset is at least half its reach is
 * mostly sideways (40 yards offline at 49 yards). One 39 yards offline at 167
 * still sits along the hole. A missing offset is not treated as offline.
 */
export function besideTheLine(offLineYd: number | null, reach: number): boolean {
  if (offLineYd == null || !Number.isFinite(offLineYd)) return true;
  if (!(reach > 0)) return false;
  return offLineYd * 2 <= reach;
}

function offsetsFor(holeNumber: number, rows: readonly { kind: string; side: string; reach: number }[]): (number | null)[] {
  const features = (geomHoles[String(holeNumber)]?.features ?? []).filter(
    (feature) => feature.offLineYd != null && Number.isFinite(feature.offLineYd),
  );
  const offsets = rows.map(() => null as number | null);
  const groups = new Map<string, number[]>();
  rows.forEach((row, index) => {
    const key = `${row.kind}|${row.side}`;
    const list = groups.get(key) ?? [];
    list.push(index);
    groups.set(key, list);
  });
  for (const [key, indexes] of groups) {
    const [kind, side] = key.split('|');
    const matched = features.filter((feature) => feature.kind === kind && (feature.side === side || (side === 'front' && feature.side === 'crosses')));
    const byHazard = [...indexes].sort((a, b) => rows[a]!.reach - rows[b]!.reach);
    const byMap = [...matched].sort((a, b) => (a.reachYd ?? 0) - (b.reachYd ?? 0));
    byHazard.forEach((index, order) => {
      const feature = byMap[order];
      offsets[index] = feature?.offLineYd ?? null;
    });
  }
  return offsets;
}

export function hazardsForTee<Tee extends string>(hole: LineHole<Tee>, tee: Tee): PlayHazard[] {
  const rows: PlayHazard[] = [];
  for (const hazard of hole.hazards) {
    const span = hazard.byTee[tee];
    const side = sideOf(hazard.side);
    if (!span || !side) continue;
    if (!Number.isFinite(span.reach) || !Number.isFinite(span.carry) || span.carry <= 0 || span.reach <= 0) continue;
    rows.push({ kind: hazard.kind, side, reach: span.reach, carry: span.carry, offLineYd: hazard.offLineYd ?? null });
  }
  const offsets = rows.some((row) => row.offLineYd != null) ? rows.map((row) => row.offLineYd) : offsetsFor(hole.hole, rows);
  return rows
    .map((row, index) => ({ ...row, offLineYd: row.offLineYd ?? offsets[index] ?? null }))
    .sort((a, b) => a.reach - b.reach);
}

/** Hazards a shot at this tee actually meets: beside the line, and short of the green. */
export function rankedHazards<Tee extends string>(hole: LineHole<Tee>, tee: Tee): PlayHazard[] {
  const center = hole.yards[tee];
  return hazardsForTee(hole, tee).filter((hazard) => besideTheLine(hazard.offLineYd, hazard.reach) && hazard.reach < center);
}

function engineHazards(rows: readonly PlayHazard[]): CaddieHazard[] {
  return rows.map((row) => ({ side: row.side, kind: row.kind, carryToClearYards: row.carry }));
}

function hazardName(row: PlayHazard | undefined): string | null {
  if (!row) return null;
  return `${row.kind} ${row.side}`;
}

function playsLike<Tee extends string>(yards: number, hole: LineHole<Tee>, headwindMph: number | null, temperatureF: number | null): number | null {
  const played = estimatedPlaysLike({
    rawYards: yards,
    headwindMph,
    elevationFeet: hole.elevationFt,
    temperatureF,
  });
  return played.yards;
}

/**
 * Three plays, or fewer when the map has nothing to separate them.
 * No club is named here. `clubCall` stays empty until a measured sample exists.
 */
export function buildPlayLines<Tee extends string>(
  hole: LineHole<Tee>,
  tee: Tee,
  input: { headwindMph: number | null; temperatureF: number | null },
): PlayLine[] {
  const distances = playDistances(hole, tee);
  const center = distances.center;
  const rows = rankedHazards(hole, tee);
  const first = rows[0];
  const lines: PlayLine[] = [];
  if (first) {
    const target = strategicTargetFor({ hazards: engineHazards(rows), intent: 'lay_up' });
    lines.push({
      id: 'conservative',
      target,
      reason: `Short of the ${first.kind} ${first.side}.`,
      carryYards: Math.round(first.reach),
      carryLabel: 'Estimated',
      playsLikeYards: playsLike(first.reach, hole, input.headwindMph, input.temperatureF),
      hazard: hazardName(first),
    });
  }
  const balancedTarget = strategicTargetFor({ hazards: engineHazards(rows), intent: 'neutral' });
  lines.push({
    id: 'balanced',
    target: balancedTarget,
    reason: balancedTarget,
    carryYards: center,
    carryLabel: 'Card',
    playsLikeYards: playsLike(center, hole, input.headwindMph, input.temperatureF),
    hazard: null,
  });
  if (first && first.carry < center) {
    const target = strategicTargetFor({ hazards: engineHazards(rows), intent: 'attack_pin' });
    lines.push({
      id: 'aggressive',
      target,
      reason: `Carry the ${first.kind} ${first.side}.`,
      carryYards: Math.round(first.carry),
      carryLabel: 'Estimated',
      playsLikeYards: playsLike(first.carry, hole, input.headwindMph, input.temperatureF),
      hazard: hazardName(first),
    });
  }
  return lines;
}

/** Null when no measured club fits. An empty bag does not get a guessed club. */
export function clubCall(targetYards: number, hazards: readonly PlayHazard[]): string | null {
  const card = recommend({
    targetDistanceYards: targetYards,
    targetMetric: 'carry',
    hazards: engineHazards(hazards),
    intent: 'neutral',
    riskPreference: 'neutral',
    profiles: [],
  });
  return card.clubLabel;
}

export function selectPlayLine(current: PlayLineId | null, tapped: PlayLineId, available: readonly PlayLineId[]): PlayLineId | null {
  if (!available.includes(tapped)) return current;
  return tapped;
}

export function planFromLatLon(line: readonly [number, number][], green: readonly [number, number][]): { line: PlanPoint[]; green: PlanPoint[] } | null {
  if (line.length < 2) return null;
  const points = [...line, ...green];
  const lats = points.map((point) => point[0]);
  const lons = points.map((point) => point[1]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const latSpan = maxLat - minLat || 1;
  const lonSpan = maxLon - minLon || 1;
  const project = (pair: readonly [number, number]): PlanPoint => ({
    x: ((pair[1] - minLon) / lonSpan) * 100,
    y: ((maxLat - pair[0]) / latSpan) * 100,
  });
  return { line: line.map(project), green: green.map(project) };
}

export function holePlan(holeNumber: number): { line: PlanPoint[]; green: PlanPoint[] } | null {
  const hole = geomHoles[String(holeNumber)];
  if (!hole || hole.green.length < 3) return null;
  return planFromLatLon(hole.line, hole.green);
}

/** Point along the mapped line at a fraction of its segments. Null when the line is missing. */
export function pointAtFraction(line: readonly PlanPoint[], fraction: number): PlanPoint | null {
  if (line.length < 2 || !Number.isFinite(fraction)) return null;
  const clamped = Math.max(0, Math.min(1, fraction));
  const lengths: number[] = [];
  let total = 0;
  for (let index = 1; index < line.length; index += 1) {
    const previous = line[index - 1];
    const current = line[index];
    if (!previous || !current) continue;
    const length = Math.hypot(current.x - previous.x, current.y - previous.y);
    lengths.push(length);
    total += length;
  }
  if (total <= 0) return line[0] ?? null;
  let remaining = total * clamped;
  for (let index = 1; index < line.length; index += 1) {
    const previous = line[index - 1];
    const current = line[index];
    const span = lengths[index - 1] ?? 0;
    if (!previous || !current) continue;
    if (remaining <= span || index === line.length - 1) {
      const t = span === 0 ? 0 : remaining / span;
      return { x: previous.x + (current.x - previous.x) * t, y: previous.y + (current.y - previous.y) * t };
    }
    remaining -= span;
  }
  return line[line.length - 1] ?? null;
}

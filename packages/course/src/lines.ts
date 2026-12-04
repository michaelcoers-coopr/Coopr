import { recommend, strategicTargetFor, type Hazard as CaddieHazard } from '@coopr/engine';
import type { AuburnHole, AuburnTee } from './auburn';
import { distancesForTee, estimatedPlaysLike } from './auburn';
import geometry from './fixtures/auburn/geometry.json';

export const PLAY_LINES = ['conservative', 'balanced', 'aggressive'] as const;
export type PlayLineId = (typeof PLAY_LINES)[number];

export interface PlayHazard {
  kind: string;
  side: 'left' | 'right' | 'front' | 'back';
  reach: number;
  carry: number;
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

interface GeomHole {
  line: [number, number][];
  green: [number, number][];
}

const geomHoles = (geometry as unknown as { holes: Record<string, GeomHole> }).holes;

function sideOf(value: string): PlayHazard['side'] | null {
  if (value === 'left' || value === 'right' || value === 'front' || value === 'back') return value;
  if (value === 'crosses') return 'front';
  return null;
}

export function hazardsForTee(hole: AuburnHole, tee: AuburnTee): PlayHazard[] {
  const rows: PlayHazard[] = [];
  for (const hazard of hole.hazards) {
    const span = hazard.byTee[tee];
    const side = sideOf(hazard.side);
    if (!span || !side) continue;
    if (!Number.isFinite(span.reach) || !Number.isFinite(span.carry) || span.carry <= 0 || span.reach <= 0) continue;
    rows.push({ kind: hazard.kind, side, reach: span.reach, carry: span.carry });
  }
  return rows.sort((a, b) => a.reach - b.reach);
}

function engineHazards(rows: readonly PlayHazard[]): CaddieHazard[] {
  return rows.map((row) => ({ side: row.side, kind: row.kind, carryToClearYards: row.carry }));
}

function hazardName(row: PlayHazard | undefined): string | null {
  if (!row) return null;
  return `${row.kind} ${row.side}`;
}

function playsLike(yards: number, hole: AuburnHole, headwindMph: number | null, temperatureF: number | null): number | null {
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
export function buildPlayLines(
  hole: AuburnHole,
  tee: AuburnTee,
  input: { headwindMph: number | null; temperatureF: number | null },
): PlayLine[] {
  const distances = distancesForTee(hole, tee);
  const center = distances.center;
  const rows = hazardsForTee(hole, tee);
  const first = rows.find((row) => row.reach < center);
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

export function holePlan(holeNumber: number): { line: PlanPoint[]; green: PlanPoint[] } | null {
  const hole = geomHoles[String(holeNumber)];
  if (!hole || hole.line.length < 2 || hole.green.length < 3) return null;
  const points = [...hole.line, ...hole.green];
  const lats = points.map((point) => point[0]);
  const lons = points.map((point) => point[1]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const latSpan = maxLat - minLat || 1;
  const lonSpan = maxLon - minLon || 1;
  const project = (pair: [number, number]): PlanPoint => ({
    x: ((pair[1] - minLon) / lonSpan) * 100,
    y: ((maxLat - pair[0]) / latSpan) * 100,
  });
  return { line: hole.line.map(project), green: hole.green.map(project) };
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

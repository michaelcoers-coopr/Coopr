import { parseNotes, type NoteBook } from '../hole/private-note';
import { parseAdvicePolicy, type RoundAdvicePolicy } from '@coopr/engine';
import { validRoundRevision } from '../round-revision';
import type { FairwayResult, FixId } from '@coopr/analysis';
import { parseFoursomeSave, type FoursomeSave } from '@coopr/games';
import type { StoredRound } from '../analysis/from-round';
import { sanitizeClub, sanitizeFit } from '../bag-scan/logic';
import { EMPTY_FIT, type ScanClub, type StoredFit } from '../bag-scan/types';
import { parseVoice, type CaddieVoice } from '../design/caddie-voice';
import { parseCaddieTalk, type CaddieTalk } from '../speech/uncle-dan/talk-mode';

/** The caddie reads this shape. The saved bag stays a scan club. */
export interface PlayingClubView {
  id: string;
  label: string;
  slot: 'in_play' | 'testing';
  note: string | null;
}

import type { ClubNumber } from '@coopr/engine';
export type Tone = 'Straight' | 'Needle' | 'Roast';
export interface DeviceSettings {
  tone?: Tone;
  lastCourse?: string;
  tees?: Record<string,string>;
  numbers?: Record<string,ClubNumber>;
  roundHumor?: Record<string,{ id:string; used:string[]; picks:Record<string,string>; plays:Record<string,string> }>;

  voice: CaddieVoice;
  handsFree: boolean;
  callouts: boolean;
  onboarded: boolean;
  displayName: string;
  caddieTalk: CaddieTalk;
}

export interface DeviceSnapshot {
  version: 1;
  bag: ScanClub[];
  fit: StoredFit;
  settings: DeviceSettings;
  rounds: StoredRound[];
  lastFix: { id: FixId; strokesPer18: number } | null;
  foursome: FoursomeSave | null;
  foursomeHistory: FoursomeSave[];
  /** In-progress Auburn round. Not a finished round, so the home dots ignore it. */
  auburnOpen: AuburnOpenRound | null;
  /** In-progress High Cedars round. Same rule: not a finished round. */
  highCedarsOpen: HighCedarsOpenRound | null;
  /** In-progress rounds for the generic course route, keyed by course id. */
  courseOpen: Record<string, { hole: number; strokes: Array<number | null>; advicePolicy?: RoundAdvicePolicy }> | null;
}

export interface HighCedarsOpenRound {
  privateNotes?: NoteBook;
  advicePolicy?: RoundAdvicePolicy;
  putts?: Array<number | null>;
  penalties?: Array<number | null>;
  hole: number;
  tee: 'blue' | 'white' | 'gold' | 'red';
  strokes: Array<number | null>;
  id?: string;
  revision?: number;
}

export interface AuburnOpenRound {
  id?: string;
  privateNotes?: NoteBook;
  advicePolicy?: RoundAdvicePolicy;
  hole: number;
  tee: 'blue' | 'white' | 'gold';
  strokes: Array<number | null>;
}

export const MAX_ROUNDS = 40;

const FAIRWAYS: readonly FairwayResult[] = ['hit', 'left', 'right', 'short', 'long'];

export function emptySettings(): DeviceSettings {
  return { voice: 'chirpy', handsFree: false, callouts: false, onboarded: false, displayName: '', caddieTalk: 'full' };
}

export function emptySnapshot(): DeviceSnapshot {
  return { version: 1, bag: [], fit: { ...EMPTY_FIT }, settings: emptySettings(), rounds: [], lastFix: null, foursome: null, foursomeHistory: [], auburnOpen: null, highCedarsOpen: null, courseOpen: null };
}

function courseOpenOf(value: unknown): DeviceSnapshot['courseOpen'] {
  if (!value || typeof value !== 'object') return null;
  const out: NonNullable<DeviceSnapshot['courseOpen']> = {};
  for (const [id, row] of Object.entries(value as Record<string, unknown>)) {
    if (!row || typeof row !== 'object') continue;
    const item = row as Record<string, unknown>;
    const hole = typeof item.hole === 'number' ? Math.round(item.hole) : 1;
    const strokes = Array.isArray(item.strokes) && item.strokes.length === 18
      ? item.strokes.map((stroke) => (typeof stroke === 'number' ? stroke : null))
      : Array.from({ length: 18 }, () => null);
    out[id] = { hole, strokes, ...(item.advicePolicy !== undefined ? { advicePolicy: parseAdvicePolicy(item.advicePolicy) ?? undefined } : {}) };
  }
  return out;
}

function auburnOpenOf(value: unknown): AuburnOpenRound | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const tee = row.tee === 'blue' || row.tee === 'white' || row.tee === 'gold' ? row.tee : null;
  const hole = typeof row.hole === 'number' && row.hole >= 1 && row.hole <= 18 ? Math.round(row.hole) : null;
  if (!tee || !hole || !Array.isArray(row.strokes) || row.strokes.length !== 18) return null;
  const strokes: Array<number | null> = [];
  for (const item of row.strokes) {
    if (item == null) {
      strokes.push(null);
      continue;
    }
    if (typeof item !== 'number' || !Number.isSafeInteger(item) || item < 1) return null;
    strokes.push(item);
  }
  return { hole, tee, strokes, ...parseNotes(row.privateNotes), ...(typeof row.id === "string" ? { id: row.id } : {}), ...(row.advicePolicy !== undefined ? { advicePolicy: parseAdvicePolicy(row.advicePolicy) ?? undefined } : {}) };
}

function optionalCounts(value: unknown): Array<number | null> | undefined {
  if (!Array.isArray(value) || value.length !== 18) return undefined;
  return value.map((item) => typeof item === 'number' && Number.isSafeInteger(item) && item >= 0 ? item : null);
}

function highCedarsOpenOf(value: unknown): HighCedarsOpenRound | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const tee = row.tee === 'blue' || row.tee === 'white' || row.tee === 'gold' || row.tee === 'red' ? row.tee : null;
  const hole = typeof row.hole === 'number' && row.hole >= 1 && row.hole <= 18 ? Math.round(row.hole) : null;
  if (!tee || !hole || !Array.isArray(row.strokes) || row.strokes.length !== 18) return null;
  const strokes: Array<number | null> = [];
  for (const item of row.strokes) {
    if (item == null) {
      strokes.push(null);
      continue;
    }
    if (typeof item !== 'number' || !Number.isSafeInteger(item) || item < 1) return null;
    strokes.push(item);
  }
  const id = typeof row.id === 'string' && row.id.length > 0 ? row.id : undefined;
  return { hole, tee, strokes, id, ...parseNotes(row.privateNotes), ...(row.advicePolicy !== undefined ? { advicePolicy: parseAdvicePolicy(row.advicePolicy) ?? undefined } : {}), ...(row.putts !== undefined ? { putts: optionalCounts(row.putts) } : {}), ...(row.penalties !== undefined ? { penalties: optionalCounts(row.penalties) } : {}), ...(validRoundRevision(row.revision) ? { revision: row.revision } : {}) };
}

function fairwayOf(value: unknown): FairwayResult | null {
  return typeof value === 'string' && (FAIRWAYS as readonly string[]).includes(value) ? (value as FairwayResult) : null;
}

function roundOf(value: unknown): StoredRound | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || typeof row.playedOn !== 'string' || typeof row.courseName !== 'string' || !Array.isArray(row.holes)) return null;
  const holes: StoredRound['holes'] = [];
  for (const item of row.holes) {
    if (!item || typeof item !== 'object') continue;
    const hole = item as Record<string, unknown>;
    if (typeof hole.number !== 'number') continue;
    holes.push({
      number: hole.number,
      par: typeof hole.par === 'number' ? hole.par : null,
      yards: typeof hole.yards === 'number' ? hole.yards : null,
      strokeIndex: typeof hole.strokeIndex === 'number' ? hole.strokeIndex : null,
      strokes: typeof hole.strokes === 'number' ? hole.strokes : null,
      putts: typeof hole.putts === 'number' ? hole.putts : null,
      penalties: typeof hole.penalties === 'number' ? hole.penalties : null,
      fairway: fairwayOf(hole.fairway),
      gir: typeof hole.gir === 'boolean' ? hole.gir : null,
    });
  }
  return { id: row.id, playedOn: row.playedOn, courseName: row.courseName, holes, ...parseNotes(row.privateNotes) };
}

function foursomesOf(value: unknown): FoursomeSave[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const save = parseFoursomeSave(item);
    return save ? [save] : [];
  });
}

function roundsOf(value: unknown): StoredRound[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const round = roundOf(item);
    return round && round.id !== 'open' ? [round] : [];
  });
}

function fixOf(value: unknown): DeviceSnapshot['lastFix'] {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { id?: unknown; strokesPer18?: unknown };
  if (typeof raw.id !== 'string' || typeof raw.strokesPer18 !== 'number') return null;
  return { id: raw.id as FixId, strokesPer18: raw.strokesPer18 };
}

function readGolfSettings(raw: Record<string, unknown>): Partial<DeviceSettings> {
  const settings: Partial<DeviceSettings> = {};
  if (raw.tone==='Straight'||raw.tone==='Needle'||raw.tone==='Roast') settings.tone=raw.tone;
  if (typeof raw.lastCourse==='string') settings.lastCourse=raw.lastCourse;
  if (raw.tees && typeof raw.tees==='object') settings.tees=Object.fromEntries(Object.entries(raw.tees).filter(([,v])=>typeof v==='string'));
  if (raw.numbers && typeof raw.numbers==='object') settings.numbers=Object.fromEntries(Object.entries(raw.numbers).filter(([,n])=>
    n && ['total','carry'].includes(n.metric) && ['entered','estimated'].includes(n.source) && Number.isInteger(n.yards) && n.yards>0 && n.yards<=500));
  if(raw.roundHumor && typeof raw.roundHumor==='object')settings.roundHumor=Object.fromEntries(Object.entries(raw.roundHumor).filter(([,v])=>
    v && typeof v.id==='string' && Array.isArray(v.used) && v.used.every((line:unknown)=>typeof line==='string') &&
    [v.picks,v.plays].every(obj=>obj && typeof obj==='object' && Object.values(obj).every(x=>typeof x==='string'))));
  return settings;
}
function settingsOf(value: unknown): DeviceSettings {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return {
    ...readGolfSettings(raw),
    voice: parseVoice(raw.voice),
    handsFree: raw.handsFree === true,
    callouts: raw.callouts === true,
    onboarded: raw.onboarded === true,
    displayName: typeof raw.displayName === 'string' ? raw.displayName : '',
    caddieTalk: parseCaddieTalk(raw.caddieTalk),
  };
}

function bagOf(value: unknown): ScanClub[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const club = sanitizeClub(item);
    return club ? [club] : [];
  });
}

export function parseSnapshot(raw: string | null): DeviceSnapshot {
  if (!raw) return emptySnapshot();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return emptySnapshot();
    const row = parsed as Record<string, unknown>;
    return {
      version: 1,
      bag: bagOf(row.bag),
      fit: sanitizeFit(row.fit),
      settings: settingsOf(row.settings),
      rounds: roundsOf(row.rounds).slice(-MAX_ROUNDS),
      lastFix: fixOf(row.lastFix),
      foursome: parseFoursomeSave(row.foursome),
      foursomeHistory: foursomesOf(row.foursomeHistory).slice(-MAX_ROUNDS),
      auburnOpen: auburnOpenOf(row.auburnOpen),
      highCedarsOpen: highCedarsOpenOf(row.highCedarsOpen),
      courseOpen: courseOpenOf(row.courseOpen),
    };
  } catch {
    return emptySnapshot();
  }
}

export function serializeSnapshot(snapshot: DeviceSnapshot): string {
  return JSON.stringify({ ...snapshot, version: 1 });
}

/**
 * A finished round is appended. An id that is already saved is left as it was.
 * The open round is renamed so the in-progress row can be cleared afterwards.
 */
/** A finished foursome is appended. An id that is already saved is left as it was. */
export function appendFoursome(snapshot: DeviceSnapshot, save: FoursomeSave): DeviceSnapshot {
  if (snapshot.foursomeHistory.some((item) => item.id === save.id)) return snapshot;
  const finished = { ...save, finishedOn: save.finishedOn ?? new Date().toISOString() };
  return { ...snapshot, foursomeHistory: [...snapshot.foursomeHistory, finished].slice(-MAX_ROUNDS) };
}

/**
 * History is written first. The open game is cleared only when it is the round that just finished.
 * The owner's gross is appended to round history and is not overwritten if that id is already there.
 */
export function finishFoursome(snapshot: DeviceSnapshot, finished: FoursomeSave, owner: StoredRound | null): DeviceSnapshot {
  if (snapshot.foursome?.id !== finished.id) return snapshot;
  let next = appendFoursome(snapshot, finished);
  if (owner) next = appendCompletedRound(next, owner);
  if (next.foursome?.id !== finished.id) return next;
  return { ...next, foursome: null };
}

export function appendCompletedRound(snapshot: DeviceSnapshot, round: StoredRound): DeviceSnapshot {
  const id = round.id === 'open' ? `round-${Date.now()}` : round.id;
  if (snapshot.rounds.some((item) => item.id === id)) return snapshot;
  const prior = snapshot.rounds.filter((item) => item.id !== 'open');
  return { ...snapshot, rounds: [...prior, { ...round, id }].slice(-MAX_ROUNDS) };
}

export function clubLabel(club: ScanClub): string {
  const brandModel = [club.brand, club.model].filter(Boolean).join(' ');
  if (brandModel) return brandModel;
  const typed = [club.type, club.clubNumber].filter(Boolean).join(' ');
  if (typed) return typed;
  return club.slot;
}

export function playingFromBag(bag: readonly ScanClub[]): PlayingClubView[] {
  return bag.map((club) => ({
    id: club.id,
    label: clubLabel(club),
    slot: club.inPlay ? 'in_play' : 'testing',
    note: null,
  }));
}

function thinClub(club: PlayingClubView): ScanClub {
  return {
    id: club.id,
    slot: club.label,
    inPlay: club.slot === 'in_play',
    brand: null,
    model: club.label,
    type: null,
    loft: null,
    flex: null,
    ironBuild: null,
    photoUri: null,
    fitAck: null,
    fitAckOn: null,
    clubNumber: null,
    identifiedBy: 'typed',
  };
}

/** Scan clubs keep loft and photos. A club typed in the caddie becomes a thin scan club. */
export function mergePlayingIntoBag(bag: readonly ScanClub[], playing: readonly PlayingClubView[]): ScanClub[] {
  const byId = new Map(bag.map((club) => [club.id, club]));
  return playing.map((club) => {
    const existing = byId.get(club.id);
    if (existing) return { ...existing, inPlay: club.slot === 'in_play' };
    return thinClub(club);
  });
}

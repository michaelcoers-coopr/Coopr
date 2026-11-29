import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PERSONALITY_LABELS, type CaddiePersonality, type EnvironmentName } from '@coopr/domain';
import {
  buildProfiles,
  confirmedPhotoImport,
  parseSimulatorCsv,
  rememberDebrief,
  reportedDistanceProfile,
  scoreRound,
  withSameMetricBlends,
  type ConfirmedPhotoImport,
  type DistanceObservation,
  type DistanceProfile,
  type DistanceUnit,
  type ExistingPhotoRecords,
  type PhotoReviewItem,
  type WedgeLength,
} from '@coopr/engine';
import { analyze } from '@coopr/analysis';
import { calendarDate } from '@coopr/games';
import { roundCourse } from './courses/pick';
import { courseKeyForName } from './courses/pick';
import { eventRoundCard, parForHole } from './events/card';
import { loadFounderDataset, profilesFromFounder } from '@coopr/seed';
import { archiveRound, readArchive, readLastFix, writeLastFix } from './analysis/archive';
import { openRound, storedShots, toEngine } from './analysis/from-round';
import { DEFAULT_VOICE, parseVoice, VOICE_LABELS, type CaddieVoice } from './design/caddie-voice';
import { bagSubscriptionUpdate } from './device/bag-sync';
import { dropLastMeasuredShot, hydrateDevice, readDevice, readPlayerFit, reviseMeasuredShot, subscribeDevice, writePlayerBag, writePlayerFit, writePlayerSettings } from './device-store';
import { playingFromBag, type PlayingClubView } from './device/snapshot';
import { FOUNDER_TOOLS_ENABLED } from './founder-flag';
import { hasWebStorage, readRound, readRoundSync, writeRound } from './round-save-io';
import { EMPTY_FAIRWAYS, EMPTY_GIRS, EMPTY_PUTTS, FRESH_CONDITIONS, type RoundConditions, type RoundSave, type SavedLie, type SavedMark } from './round-save';

export type { DistanceUnit };
export type LandingResult = 'fairway' | 'left' | 'right' | 'short' | 'rough' | 'green' | 'hazard';
export type { SavedMark };

export interface LocalShot {
  id: string;
  clubId: string;
  clubLabel: string;
  environment: EnvironmentName;
  swingMode: string;
  carry: number | null;
  total: number | null;
  lateralMiss: 'left' | 'right' | 'none';
  origin: 'manual' | 'csv' | 'photo' | 'tag';
  sourceApp: string | null;
  capturedOn: string | null;
}

export interface ReportedAverage {
  id: string;
  clubLabel: string;
  metric: 'carry' | 'total';
  yards: number;
  sampleSize: number | null;
  environment: EnvironmentName | null;
  sourceApp: string | null;
  capturedOn: string | null;
}

export interface PhotoScoreHole {
  hole: number;
  par: number | null;
  strokeIndex: number | null;
  yardage: number | null;
  strokes: number | null;
}

export interface PhotoScorecard {
  id: string;
  courseName: string | null;
  sourceApp: string | null;
  capturedOn: string | null;
  holes: PhotoScoreHole[];
}

export interface KeptPhoto {
  id: string;
  uri: string;
}

export interface PlayingClub {
  id: string;
  label: string;
  slot: 'in_play' | 'testing';
  note: string | null;
}

export interface TaggedShot {
  id: string;
  hole: number;
  clubId: string;
  clubLabel: string;
  result: LandingResult;
  /** The yardage on screen when the shot was tagged. Not a measured carry or total. */
  shownYards: number | null;
  carry: number | null;
  total: number | null;
}

interface FounderShell {
  displayName: string;
  caddieName: string;
  personality: CaddiePersonality;
  bagStatus: 'provisional' | 'confirmed' | null;
  bagNote: string | null;
  clubs: PlayingClub[];
  profiles: DistanceProfile[];
}

function loadShell(): FounderShell | null {
  if (!FOUNDER_TOOLS_ENABLED) return null;
  let dataset: ReturnType<typeof loadFounderDataset>;
  try {
    dataset = loadFounderDataset();
  } catch {
    // A friend web bundle stubs this module. The home screen still renders.
    return null;
  }
  const inPlay = dataset.bags.find((bag) => bag.kind === 'in_play');
  const testing = dataset.bags.find((bag) => bag.kind === 'testing');
  const clubs: PlayingClub[] = [];
  const take = (bagId: string | undefined, slot: PlayingClub['slot']) => {
    if (!bagId) return;
    for (const membership of dataset.memberships.filter((item) => item.bagId === bagId)) {
      const club = dataset.clubs.find((item) => item.id === membership.clubId);
      if (!club) continue;
      const identity = [club.brand, club.model].filter((part) => part && !club.label.includes(part)).join(' ');
      clubs.push({
        id: club.id,
        label: identity ? `${club.label} · ${identity}` : club.label,
        slot,
        note: membership.note,
      });
    }
  };
  take(inPlay?.id, 'in_play');
  take(testing?.id, 'testing');
  return {
    displayName: dataset.user.displayName,
    caddieName: dataset.caddie.name,
    personality: dataset.caddie.personality,
    bagStatus: inPlay?.status ?? null,
    bagNote: inPlay?.note ?? null,
    clubs,
    profiles: profilesFromFounder(dataset),
  };
}

const SHELL = loadShell();
interface LocalStore {
  founderTools: boolean;
  displayName: string;
  caddieName: string;
  personality: CaddiePersonality;
  personalityLabel: string;
  voice: CaddieVoice;
  voiceLabel: string;
  setVoice: (voice: CaddieVoice) => void;
  bagStatus: 'provisional' | 'confirmed' | null;
  bagNote: string | null;
  clubs: PlayingClub[];
  bagMessage: string;
  moveClub: (id: string, slot: PlayingClub['slot']) => void;
  addClub: (label: string) => void;
  shots: LocalShot[];
  addShot: (shot: Omit<LocalShot, 'id' | 'origin' | 'sourceApp' | 'capturedOn'> & Partial<Pick<LocalShot, 'origin' | 'sourceApp' | 'capturedOn'>>) => void;
  importCsv: (text: string) => string;
  reportedAverages: ReportedAverage[];
  photoScorecards: PhotoScorecard[];
  keptPhotos: KeptPhoto[];
  photoExisting: () => ExistingPhotoRecords;
  savePhotoImport: (input: { items: readonly PhotoReviewItem[]; applyStrokes: boolean; imageUris: readonly string[] }) => { saved: boolean; message: string };
  holes: Array<number | null>;
  setStrokes: (hole: number, strokes: number | null) => void;
  profiles: DistanceProfile[];
  score: ReturnType<typeof scoreRound>;
  courseReviews: Readonly<Record<number, 'verified' | 'rejected'>>;
  setCourseReview: (hole: number, decision: 'verified' | 'rejected') => void;
  unit: DistanceUnit;
  setUnit: (unit: DistanceUnit) => void;
  currentHole: number;
  setCurrentHole: (hole: number | ((current: number) => number)) => void;
  manualYards: Readonly<Record<number, number | null>>;
  setManualYards: (hole: number, yards: number | null) => void;
  tagged: readonly TaggedShot[];
  tagShot: (shot: Omit<TaggedShot, 'id'> & { swingMode: string }) => void;
  removeTag: (id: string) => void;
  setCaddieName: (name: string) => void;
  setPersonality: (personality: CaddiePersonality) => void;
  plans: Readonly<Record<number, { clubLabel: string; target: string }>>;
  setPlan: (hole: number, patch: { clubLabel?: string; target?: string }) => void;
  debriefs: readonly { hole: number; choice: 'plan' | 'swing'; note: string }[];
  setDebrief: (entry: { hole: number; choice: 'plan' | 'swing'; note: string }) => void;
  wedges: Readonly<Record<string, Partial<Record<WedgeLength, number | null>>>>;
  setWedgeCarry: (clubId: string, length: WedgeLength, yards: number | null) => void;
  putts: readonly (number | null)[];
  setPutts: (hole: number, count: number | null) => void;
  penalties: readonly (number | null)[];
  setPenalties: (hole: number, count: number | null) => void;
  fairways: readonly ('hit' | 'left' | 'right' | 'short' | 'long' | null)[];
  setFairway: (hole: number, result: 'hit' | 'left' | 'right' | 'short' | 'long' | null) => void;
  girs: readonly (boolean | null)[];
  setGir: (hole: number, hit: boolean | null) => void;
  marks: readonly SavedMark[];
  recordMark: (mark: { hole: number; lat: number; lon: number; clubId: string | null; clubLabel: string | null; close: { yards: number; lie: SavedLie | null } | null }) => void;
  dropLastMark: () => void;
  deleteLastShot: () => void;
  adjustLastShot: (delta: number) => void;
  setLastShotYards: (yards: number) => void;
  reassignLastShot: (clubId: string, clubLabel: string) => void;
  reassignShot: (markId: string, clubId: string, clubLabel: string) => void;
  conditions: RoundConditions;
  setConditions: (patch: Partial<RoundConditions>) => void;
  startNewRound: () => void;
  /** Stores the open card in Past rounds without clearing the hole. */
  finishRound: (patch?: { hole?: number; strokes?: number; putts?: number | null; penalties?: number; fairway?: 'hit' | 'left' | 'right' | 'short' | 'long' | null; gir?: boolean | null; gameNote?: string | null }) => void;
  inProgress: boolean;
  /** The course this round is scored on. */
  courseKey: string | null;
  roundId: string | null;
  setRoundCourse: (key: string) => void;
  /** True after Finish. Home does not resume, and a second Finish does not save again. */
  finished: boolean;
  gameNote: string | null;
  setGameNote: (note: string | null) => void;
  startingHole: number | null;
  setStartingHole: (hole: number | null) => void;
  /** Remember that a round was opened, even on hole 1 with no score. */
  markRoundStarted: () => void;
  onboarded: boolean;
  finishOnboarding: (entry: { name: string; handicap: number | null; driverSpeed: number | null }) => void;
}

const Ctx = createContext<LocalStore | null>(null);

function sideMiss(side: number | null): 'left' | 'right' | 'none' {
  if (side == null || Math.abs(side) <= 2) return 'none';
  return side > 0 ? 'right' : 'left';
}

function applyConfirmed(
  confirmed: ConfirmedPhotoImport,
  input: { applyStrokes: boolean; imageUris: readonly string[]; holes: Array<number | null> },
): {
  shots: LocalShot[];
  reported: ReportedAverage[];
  scorecards: PhotoScorecard[];
  photos: KeptPhoto[];
  clubKeys: ExistingPhotoRecords['clubs'];
  clubs: PlayingClub[];
  strokes: Array<number | null> | null;
  bagMessage: string;
  message: string;
} {
  const stamp = Date.now();
  const shots: LocalShot[] = confirmed.shots.map((shot, index) => ({
    id: `photo-shot-${stamp}-${index + 1}`,
    clubId: shot.clubLabel,
    clubLabel: shot.clubLabel,
    environment: 'simulator',
    swingMode: 'unknown',
    carry: shot.carry,
    total: shot.total,
    lateralMiss: sideMiss(shot.side),
    origin: 'photo',
    sourceApp: shot.sourceApp,
    capturedOn: shot.capturedOn,
  }));
  const reported: ReportedAverage[] = confirmed.reported.map((row, index) => ({
    id: `photo-reported-${stamp}-${index + 1}`,
    clubLabel: row.clubLabel,
    metric: row.metric,
    yards: row.yards,
    sampleSize: row.sampleSize,
    environment: row.environment,
    sourceApp: row.sourceApp,
    capturedOn: row.capturedOn,
  }));
  const byCard = new Map<string, PhotoScorecard>();
  for (const score of confirmed.scores) {
    const key = `${score.courseName ?? ''}|${score.sourceApp ?? ''}|${score.capturedOn ?? ''}`;
    const card = byCard.get(key) ?? {
      id: `photo-card-${stamp}-${byCard.size + 1}`,
      courseName: score.courseName,
      sourceApp: score.sourceApp,
      capturedOn: score.capturedOn,
      holes: [],
    };
    card.holes.push({
      hole: score.hole,
      par: score.par,
      strokeIndex: score.strokeIndex,
      yardage: score.yardage,
      strokes: score.strokes,
    });
    byCard.set(key, card);
  }
  const clubNotes = new Map<string, string>();
  for (const shot of confirmed.shots) {
    const where = [shot.sourceApp, shot.capturedOn].filter(Boolean).join(', ');
    clubNotes.set(shot.clubLabel, `Photo of a launch monitor${where ? `, ${where}` : ''}. You confirmed this read.`);
  }
  for (const row of confirmed.reported) {
    const where = [row.sourceApp, row.capturedOn].filter(Boolean).join(', ');
    clubNotes.set(row.clubLabel, `Their reported number${where ? `, ${where}` : ''}. Not a COOPR measurement.`);
  }
  for (const club of confirmed.clubs) {
    const where = [club.sourceApp, club.capturedOn].filter(Boolean).join(', ');
    clubNotes.set(club.label, `Photo${where ? `, ${where}` : ''}. Shaft ${club.shaft ?? 'unknown'}.`);
  }
  const clubs: PlayingClub[] = [...clubNotes.entries()].map(([label, note]) => ({
    id: label,
    label,
    slot: 'in_play',
    note,
  }));
  let strokes: Array<number | null> | null = null;
  let strokeNote = 'Strokes were not written onto the High Cedars card.';
  if (input.applyStrokes) {
    strokes = [...input.holes];
    let written = 0;
    let skipped = 0;
    for (const score of confirmed.scores) {
      if (score.strokes == null) continue;
      const current = strokes[score.hole - 1];
      if (current != null) {
        skipped += 1;
        continue;
      }
      strokes[score.hole - 1] = score.strokes;
      written += 1;
    }
    strokeNote = `Wrote ${written} stroke${written === 1 ? '' : 's'} onto blank High Cedars holes.${skipped ? ` Left ${skipped} hole${skipped === 1 ? '' : 's'} that already had a score.` : ''} Photo pars were not copied onto the open course.`;
  }
  const held = reported.filter((row) => row.sampleSize == null || row.environment == null).length;
  const photos = input.imageUris.map((uri, index) => ({ id: `photo-file-${stamp}-${index + 1}`, uri }));
  const parts = [
    `${shots.length} launch-monitor shot${shots.length === 1 ? '' : 's'} saved as a simulator read you confirmed.`,
    `${reported.length} reported number${reported.length === 1 ? '' : 's'} saved.`,
    held ? `${held} stay out of the blend until you set a sample size and an environment.` : '',
    `${confirmed.scores.length} scorecard row${confirmed.scores.length === 1 ? '' : 's'} kept beside the open course.`,
    strokeNote,
    `${confirmed.clubs.length} club${confirmed.clubs.length === 1 ? '' : 's'} from a photo. A full in-play bag sends a new club to testing.`,
    photos.length ? `${photos.length} photo URI${photos.length === 1 ? '' : 's'} kept on this phone for this session.` : 'No photo was kept on this phone.',
  ].filter(Boolean);
  return {
    shots,
    reported,
    scorecards: [...byCard.values()],
    photos,
    clubKeys: confirmed.clubs.map((club) => ({ brand: club.brand, model: club.model, loft: club.loft })),
    clubs,
    strokes,
    bagMessage: confirmed.clubs.length ? 'A club read from a photo goes to testing when the in-play 14 is already full.' : '',
    message: parts.join(' '),
  };
}

function samePlaying(current: readonly PlayingClub[], next: readonly PlayingClubView[]): boolean {
  return current.length === next.length && current.every((club, index) => {
    const other = next[index];
    return !!other && club.id === other.id && club.label === other.label && club.slot === other.slot && club.note === other.note;
  });
}

function placeClub(current: PlayingClub[], club: PlayingClub): PlayingClub[] {
  if (current.some((item) => item.id === club.id)) return current;
  const inPlay = current.filter((item) => item.slot === 'in_play').length;
  return [...current, { ...club, slot: inPlay >= 14 ? 'testing' : club.slot }];
}

const EMPTY_HOLES = Array.from({ length: 18 }, () => null) as Array<number | null>;

function manualFrom(save: RoundSave | null): Record<number, number | null> {
  if (!save) return {};
  return Object.fromEntries(Object.entries(save.manualYards).map(([hole, yards]) => [Number(hole), yards]));
}

function plansFrom(save: RoundSave | null): Record<number, { clubLabel: string; target: string }> {
  if (!save) return {};
  return Object.fromEntries(Object.entries(save.plans).map(([hole, plan]) => [Number(hole), plan]));
}

function applySavedRound(
  save: RoundSave | null,
  apply: {
    setShots: (shots: LocalShot[]) => void;
    setHoles: (holes: Array<number | null>) => void;
    setUnit: (unit: DistanceUnit) => void;
    setCurrentHole: (hole: number) => void;
    setManual: (yards: Record<number, number | null>) => void;
    setTagged: (shots: TaggedShot[]) => void;
    setPlans: (plans: Record<number, { clubLabel: string; target: string }>) => void;
    setDebriefs: (debriefs: Array<{ hole: number; choice: 'plan' | 'swing'; note: string }>) => void;
    setWedges: (wedges: Record<string, Partial<Record<WedgeLength, number | null>>>) => void;
    setPutts: (putts: Array<number | null>) => void;
    setPenalties: (penalties: Array<number | null>) => void;
    setFairways: (fairways: RoundSave['fairways']) => void;
    setGirs: (girs: RoundSave['girs']) => void;
    setMarks: (marks: SavedMark[]) => void;
    setConditionsState: (conditions: RoundConditions) => void;
    setInProgress: (started: boolean) => void;
    setCourseKey: (key: string | null) => void;
    setRoundId: (id: string | null) => void;
    setFinished: (finished: boolean) => void;
    setGameNote: (note: string | null) => void;
    setStartingHole: (hole: number | null) => void;
  },
) {
  if (!save) return;
  apply.setShots(save.localShots);
  apply.setHoles(save.holes);
  apply.setUnit(save.unit);
  apply.setCurrentHole(save.currentHole);
  apply.setManual(manualFrom(save));
  apply.setTagged(save.tagged);
  apply.setPlans(plansFrom(save));
  apply.setDebriefs(save.debriefs);
  apply.setWedges(save.wedges);
  apply.setPutts(save.putts);
  apply.setPenalties(save.penalties);
  apply.setFairways(save.fairways);
  apply.setGirs(save.girs);
  apply.setMarks(save.marks);
  apply.setConditionsState(save.conditions);
  apply.setInProgress(save.inProgress);
  apply.setCourseKey(save.courseKey);
  apply.setRoundId(save.roundId);
  apply.setFinished(save.finished);
  apply.setGameNote(save.gameNote);
  apply.setStartingHole(save.startingHole);
}

function freshRoundId(): string {
  return `round-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function LocalStoreProvider({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  // Server rendering has no localStorage. Reading it in useState made the
  // server paint nothing and the browser paint the round, which is the
  // hydration mismatch. Both sides start empty; the effect fills the round.
  const [hydrated, setHydrated] = useState(false);
  const [shots, setShots] = useState<LocalShot[]>([]);
  const [reportedAverages, setReportedAverages] = useState<ReportedAverage[]>([]);
  const [photoScorecards, setPhotoScorecards] = useState<PhotoScorecard[]>([]);
  const [keptPhotos, setKeptPhotos] = useState<KeptPhoto[]>([]);
  const [knownClubs, setKnownClubs] = useState<ExistingPhotoRecords['clubs']>([]);
  const [holes, setHoles] = useState<Array<number | null>>(EMPTY_HOLES);
  const [clubs, setClubs] = useState<PlayingClub[]>(SHELL?.clubs ?? []);
  const [displayName, setDisplayName] = useState(SHELL?.displayName ?? '');
  const [onboarded, setOnboarded] = useState(false);
  const [bagMessage, setBagMessage] = useState('');
  const [courseReviews, setCourseReviews] = useState<Record<number, 'verified' | 'rejected'>>({});
  const [unit, setUnit] = useState<DistanceUnit>('yd');
  const [currentHole, setCurrentHole] = useState(1);
  const [manualYards, setManual] = useState<Record<number, number | null>>({});
  const [tagged, setTagged] = useState<TaggedShot[]>([]);
  const [caddieName, setCaddieName] = useState(SHELL?.caddieName ?? 'COOPR');
  const [personality, setPersonality] = useState<CaddiePersonality>(SHELL?.personality ?? 'funny_knowledgeable');
  const [voice, setVoiceState] = useState<CaddieVoice>(DEFAULT_VOICE);
  const [plans, setPlans] = useState<Record<number, { clubLabel: string; target: string }>>({});
  const [debriefs, setDebriefs] = useState<Array<{ hole: number; choice: 'plan' | 'swing'; note: string }>>([]);
  const [wedges, setWedges] = useState<Record<string, Partial<Record<WedgeLength, number | null>>>>({});
  const [putts, setPutts] = useState<Array<number | null>>([...EMPTY_PUTTS]);
  const [penalties, setPenalties] = useState<Array<number | null>>([...EMPTY_PUTTS]);
  const [fairways, setFairways] = useState<RoundSave['fairways']>([...EMPTY_FAIRWAYS]);
  const [girs, setGirs] = useState<RoundSave['girs']>([...EMPTY_GIRS]);
  const [marks, setMarks] = useState<SavedMark[]>([]);
  const [conditions, setConditionsState] = useState<RoundConditions>({ ...FRESH_CONDITIONS });
  const [inProgress, setInProgress] = useState(false);
  const [courseKey, setCourseKey] = useState<string | null>(null);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [gameNote, setGameNote] = useState<string | null>(null);
  const [startingHole, setStartingHole] = useState<number | null>(null);
  const roundArchived = useRef(false);
  const finishedRef = useRef(false);
  finishedRef.current = finished;

  const markRoundStarted = useCallback(() => {
    if (finishedRef.current) return;
    setInProgress((current) => (current ? current : true));
    setRoundId((current) => current ?? freshRoundId());
  }, []);

  const value = useMemo<LocalStore>(() => {
    const observations: DistanceObservation[] = [];
    for (const shot of shots) {
      const base = {
        clubId: shot.clubId,
        clubLabel: shot.clubLabel,
        environment: shot.environment,
        swingMode: shot.swingMode || 'unknown',
        qualityLabel: 'unknown' as const,
        aggregation: 'shot' as const,
        lateralMiss: shot.lateralMiss,
      };
      if (shot.carry != null) observations.push({ ...base, metric: 'carry', yards: shot.carry });
      if (shot.total != null) observations.push({ ...base, metric: 'total', yards: shot.total });
    }
    const entered = holes.flatMap((strokes, index) => (strokes == null ? [] : [{ hole: index + 1, strokes }]));
    return {
      founderTools: FOUNDER_TOOLS_ENABLED,
      displayName,
      caddieName,
      personality,
      personalityLabel: PERSONALITY_LABELS[personality],
      voice,
      voiceLabel: VOICE_LABELS[voice],
      setVoice: (next) => {
        const parsed = parseVoice(next);
        setVoiceState(parsed);
        writePlayerSettings({ voice: parsed });
      },
      bagStatus: SHELL?.bagStatus ?? null,
      bagNote: SHELL?.bagNote ?? null,
      clubs,
      bagMessage,
      moveClub: (id, slot) => {
        const inPlay = clubs.filter((club) => club.slot === 'in_play').length;
        const target = clubs.find((club) => club.id === id);
        if (!target || target.slot === slot) return;
        if (slot === 'in_play' && inPlay >= 14) {
          setBagMessage('In-play bag is limited to 14 clubs. Move one out before adding another.');
          return;
        }
        setBagMessage('');
        const next = clubs.map((club) => (club.id === id ? { ...club, slot } : club));
        setClubs(next);
        writePlayerBag(next);
      },
      addClub: (label) => {
        const trimmed = label.trim();
        if (!trimmed) return;
        if (clubs.some((club) => club.label.toLowerCase() === trimmed.toLowerCase())) {
          setBagMessage(`${trimmed} is already in the bag.`);
          return;
        }
        const inPlay = clubs.filter((club) => club.slot === 'in_play').length;
        if (inPlay >= 14) {
          setBagMessage('In-play bag is limited to 14 clubs. The new club was set aside for testing.');
        } else setBagMessage('');
        const next = placeClub(clubs, { id: trimmed, label: trimmed, slot: 'in_play', note: 'Added on this device' });
        setClubs(next);
        writePlayerBag(next);
      },
      shots,
      addShot: (shot) =>
        setShots((current) => [
          ...current,
          {
            ...shot,
            id: `local-${current.length + 1}`,
            origin: shot.origin ?? 'manual',
            sourceApp: shot.sourceApp ?? null,
            capturedOn: shot.capturedOn ?? null,
          },
        ]),
      importCsv: (text) => {
        const result = parseSimulatorCsv(text);
        if (result.error) return result.error;
        setShots((current) => [
          ...current,
          ...result.shots.map((shot, index) => ({
            id: `csv-${current.length + index + 1}`,
            clubId: shot.clubLabel,
            clubLabel: shot.clubLabel,
            environment: shot.environment,
            swingMode: shot.swingMode,
            carry: shot.carry,
            total: shot.total,
            lateralMiss: shot.lateralMiss,
            origin: 'csv' as const,
            sourceApp: null,
            capturedOn: null,
          })),
        ]);
        const nextClubs = result.shots.reduce(
          (next, shot) => placeClub(next, { id: shot.clubLabel, label: shot.clubLabel, slot: 'in_play', note: 'CSV import on this device' }),
          clubs,
        );
        setClubs(nextClubs);
        writePlayerBag(nextClubs);
        const imported = `${result.shots.length} shot${result.shots.length === 1 ? '' : 's'} imported.`;
        return [imported, ...result.warnings].join(' ');
      },
      reportedAverages,
      photoScorecards,
      keptPhotos,
      photoExisting: () => ({
        shots: shots.map((shot) => ({ clubLabel: shot.clubLabel, carry: shot.carry, total: shot.total })),
        reported: reportedAverages.map((row) => ({
          sourceApp: row.sourceApp,
          clubLabel: row.clubLabel,
          metric: row.metric,
          yards: row.yards,
        })),
        scores: [
          ...photoScorecards.flatMap((card) =>
            card.holes.flatMap((hole) =>
              hole.strokes == null ? [] : [{ courseName: card.courseName, hole: hole.hole, strokes: hole.strokes }],
            ),
          ),
          ...holes.flatMap((strokes, index) => (strokes == null ? [] : [{ courseName: 'High Cedars', hole: index + 1, strokes }])),
        ],
        clubs: knownClubs,
      }),
      savePhotoImport: ({ items, applyStrokes, imageUris }) => {
        const confirmed = confirmedPhotoImport(items);
        if ('error' in confirmed) return { saved: false, message: confirmed.error };
        const saved = applyConfirmed(confirmed, { applyStrokes, imageUris, holes });
        setShots((current) => [...current, ...saved.shots]);
        setReportedAverages((current) => [...current, ...saved.reported]);
        setPhotoScorecards((current) => [...current, ...saved.scorecards]);
        setKeptPhotos((current) => [...current, ...saved.photos]);
        setKnownClubs((current) => [...current, ...saved.clubKeys]);
        const nextClubs = saved.clubs.reduce((next, club) => placeClub(next, club), clubs);
        setClubs(nextClubs);
        writePlayerBag(nextClubs);
        if (saved.strokes) setHoles(saved.strokes);
        if (saved.bagMessage) setBagMessage(saved.bagMessage);
        return { saved: true, message: saved.message };
      },
      holes,
      setStrokes: (hole, strokes) => {
        setHoles((current) => current.map((value, index) => (index === hole - 1 ? strokes : value)));
        setDebriefs((current) => current.filter((item) => item.hole !== hole));
      },
      profiles: withSameMetricBlends([
        ...(SHELL?.profiles ?? []),
        ...buildProfiles(observations),
        ...reportedAverages.flatMap((average) =>
          average.sampleSize == null || average.environment == null
            ? []
            : [
                reportedDistanceProfile({
                  clubLabel: average.clubLabel,
                  metric: average.metric,
                  yards: average.yards,
                  sampleSize: average.sampleSize,
                  environment: average.environment,
                  sourceApp: average.sourceApp,
                }),
              ],
        ),
      ]),
      score: scoreRound(entered),
      courseReviews,
      setCourseReview: (hole, decision) => {
        if (!FOUNDER_TOOLS_ENABLED) return;
        setCourseReviews((current) => ({ ...current, [hole]: decision }));
      },
      unit,
      setUnit,
      currentHole,
      setCurrentHole: (hole) =>
        setCurrentHole((current) => {
          const next = typeof hole === 'function' ? hole(current) : hole;
          if (!Number.isFinite(next)) return current;
          return Math.min(18, Math.max(1, Math.round(next)));
        }),
      manualYards,
      setManualYards: (hole, yards) => setManual((current) => ({ ...current, [hole]: yards })),
      tagged,
      removeTag: (id) => setTagged((current) => current.filter((shot) => shot.id !== id)),
      tagShot: (shot) => {
        const id = `tag-${tagged.length + 1}`;
        setTagged((current) => [...current, { ...shot, id }]);
        if (shot.carry != null || shot.total != null) {
          setShots((current) => [
            ...current,
            {
              id: `local-tag-${current.length + 1}`,
              clubId: shot.clubId,
              clubLabel: shot.clubLabel,
              environment: 'course',
              swingMode: shot.swingMode,
              carry: shot.carry,
              total: shot.total,
              lateralMiss: shot.result === 'left' ? 'left' : shot.result === 'right' ? 'right' : 'none',
              origin: 'tag',
              sourceApp: null,
              capturedOn: null,
            },
          ]);
        }
      },
      setCaddieName: (name) => setCaddieName(name.trim() || 'COOPR'),
      setPersonality,
      plans,
      setPlan: (hole, patch) =>
        setPlans((current) => ({
          ...current,
          [hole]: {
            clubLabel: patch.clubLabel ?? current[hole]?.clubLabel ?? '',
            target: patch.target ?? current[hole]?.target ?? '',
          },
        })),
      debriefs,
      setDebrief: (entry) => setDebriefs((current) => rememberDebrief(current, entry)),
      wedges,
      setWedgeCarry: (clubId, length, yards) =>
        setWedges((current) => ({ ...current, [clubId]: { ...current[clubId], [length]: yards } })),
      putts,
      setPutts: (hole, count) => {
        setPutts((current) => current.map((value, index) => (index === hole - 1 ? count : value)));
      },
      penalties,
      setPenalties: (hole, count) => {
        setPenalties((current) => current.map((value, index) => (index === hole - 1 ? count : value)));
      },
      fairways,
      setFairway: (hole, result) => {
        setFairways((current) => current.map((value, index) => (index === hole - 1 ? result : value)));
      },
      girs,
      setGir: (hole, hit) => {
        setGirs((current) => current.map((value, index) => (index === hole - 1 ? hit : value)));
      },
      marks,
      recordMark: (mark) => {
        setMarks((current) => {
          const next = current.map((item) => ({ ...item }));
          if (mark.close) {
            for (let index = next.length - 1; index >= 0; index -= 1) {
              const prior = next[index];
              if (prior && prior.hole === mark.hole && prior.yards == null) {
                next[index] = { ...prior, yards: mark.close.yards, lie: mark.close.lie };
                break;
              }
            }
          }
          next.push({
            id: `mark-${next.length + 1}`,
            hole: mark.hole,
            lat: mark.lat,
            lon: mark.lon,
            clubId: mark.clubId,
            clubLabel: mark.clubLabel,
            yards: null,
            lie: null,
          });
          return next;
        });
      },
      dropLastMark: () => {
        setMarks((current) => current.slice(0, -1));
      },
      deleteLastShot: () => {
        setMarks((current) => {
          if (current.length === 0) return current;
          const last = current[current.length - 1]!;
          const rest = current.slice(0, -1);
          if (last.yards != null && last.clubId) dropLastMeasuredShot(last.clubId);
          if (last.yards == null && rest.length > 0) {
            const prior = rest[rest.length - 1]!;
            if (prior.hole === last.hole && prior.yards != null) {
              if (prior.clubId) dropLastMeasuredShot(prior.clubId);
              rest[rest.length - 1] = { ...prior, yards: null, lie: null };
            }
          }
          return rest;
        });
      },
      adjustLastShot: (delta) => {
        setMarks((current) => {
          const index = [...current].reverse().findIndex((mark) => mark.yards != null);
          if (index < 0) return current;
          const at = current.length - 1 - index;
          const mark = current[at];
          if (!mark || mark.yards == null) return current;
          const yards = Math.max(1, Math.min(400, Math.round(mark.yards + delta)));
          if (mark.clubId) reviseMeasuredShot({ clubId: mark.clubId, yards: mark.yards }, { clubId: mark.clubId, yards });
          return current.map((item, itemIndex) => (itemIndex === at ? { ...item, yards } : item));
        });
      },
      setLastShotYards: (yards) => {
        setMarks((current) => {
          const index = [...current].reverse().findIndex((mark) => mark.yards != null);
          if (index < 0) return current;
          const at = current.length - 1 - index;
          const mark = current[at];
          if (!mark || mark.yards == null) return current;
          const next = Math.max(1, Math.min(400, Math.round(yards)));
          if (mark.clubId) reviseMeasuredShot({ clubId: mark.clubId, yards: mark.yards }, { clubId: mark.clubId, yards: next });
          return current.map((item, itemIndex) => (itemIndex === at ? { ...item, yards: next } : item));
        });
      },
      reassignLastShot: (clubId, clubLabel) => {
        setMarks((current) => {
          if (!clubId) return current;
          const openIndex = [...current].reverse().findIndex((mark) => mark.yards == null);
          const closedIndex = [...current].reverse().findIndex((mark) => mark.yards != null);
          const index = openIndex >= 0 ? openIndex : closedIndex;
          if (index < 0) return current;
          const at = current.length - 1 - index;
          const mark = current[at];
          if (!mark) return current;
          if (mark.yards != null && mark.clubId && mark.clubId !== clubId) {
            reviseMeasuredShot({ clubId: mark.clubId, yards: mark.yards }, { clubId, yards: mark.yards });
          }
          return current.map((item, itemIndex) => (itemIndex === at ? { ...item, clubId, clubLabel } : item));
        });
      },
      reassignShot: (markId, clubId, clubLabel) => {
        setMarks((current) => {
          if (!clubId) return current;
          const mark = current.find((item) => item.id === markId);
          if (!mark) return current;
          if (mark.yards != null && mark.clubId && mark.clubId !== clubId) {
            reviseMeasuredShot({ clubId: mark.clubId, yards: mark.yards }, { clubId, yards: mark.yards });
          }
          return current.map((item) => (item.id === markId ? { ...item, clubId, clubLabel } : item));
        });
      },
      conditions,
      setConditions: (patch) => setConditionsState((current) => ({ ...current, ...patch })),
      onboarded,
      finishOnboarding: (entry) => {
        const name = entry.name.trim();
        writePlayerSettings({ onboarded: true, ...(name ? { displayName: name } : {}) });
        setOnboarded(true);
        if (name) setDisplayName(name);
        if (entry.handicap == null && entry.driverSpeed == null) return;
        const fit = readPlayerFit();
        writePlayerFit({
          ...fit,
          handicapIndex: entry.handicap ?? fit.handicapIndex,
          handicapQuality: entry.handicap == null ? fit.handicapQuality : 'user_confirmed',
          driverSpeedMph: entry.driverSpeed ?? fit.driverSpeedMph,
          speedQuality: entry.driverSpeed == null ? fit.speedQuality : 'user_confirmed',
        });
      },
      inProgress,
      courseKey,
      roundId,
      setRoundCourse: (key: string) => setCourseKey(key),
      finished,
      gameNote,
      setGameNote,
      startingHole,
      setStartingHole,
      markRoundStarted,
      finishRound: (patch) => {
        if (roundArchived.current || finishedRef.current) return;
        const id = roundId ?? freshRoundId();
        const eventCard = eventRoundCard();
        const played = roundCourse(eventCard ? courseKeyForName(eventCard.courseName) ?? courseKey : courseKey);
        const scored = patch?.hole != null && patch.strokes != null;
        const note = patch?.gameNote ?? gameNote;
        if (note) setGameNote(note);
        const nextHoles = scored ? holes.map((value, index) => (index === patch!.hole! - 1 ? patch!.strokes! : value)) : holes;
        const nextPutts = scored ? putts.map((value, index) => (index === patch!.hole! - 1 ? patch!.putts ?? null : value)) : putts;
        const nextPenalties = scored ? penalties.map((value, index) => (index === patch!.hole! - 1 ? patch!.penalties ?? 0 : value)) : penalties;
        const nextFairways = scored ? fairways.map((value, index) => (index === patch!.hole! - 1 ? patch!.fairway ?? null : value)) : fairways;
        const nextGirs = scored ? girs.map((value, index) => (index === patch!.hole! - 1 ? patch!.gir ?? null : value)) : girs;
        const open = openRound({
          id,
          holes: nextHoles,
          putts: nextPutts,
          penalties: nextPenalties,
          fairways: nextFairways,
          girs: nextGirs,
          playedOn: calendarDate(new Date()),
          courseName: eventCard?.courseName || played.courseName,
          card: eventCard
            ? played.card.map((hole) => ({ ...hole, par: parForHole(hole.holeNumber, eventCard.pars, hole.par) }))
            : played.card,
          gameNote: note,
        });
        if (!open) return;
        archiveRound(open);
        roundArchived.current = true;
        finishedRef.current = true;
        setRoundId(id);
        setFinished(true);
        setInProgress(false);
        const engine = toEngine(readArchive(), storedShots(shots));
        const result = analyze({ rounds: engine.rounds, shots: engine.shots, lastFix: readLastFix() });
        const fix = result.oneFix.status === 'ready' ? result.oneFix.value?.fix : null;
        if (fix && !result.meta.sample) writeLastFix({ id: fix.id, strokesPer18: fix.strokesPer18 });
      },
      startNewRound: () => {
        if (!roundArchived.current && !finishedRef.current) {
          const id = roundId ?? freshRoundId();
          const eventCard = eventRoundCard();
          const played = roundCourse(eventCard ? courseKeyForName(eventCard.courseName) ?? courseKey : courseKey);
          const open = openRound({
            id,
            holes,
            putts,
            penalties,
            fairways,
            girs,
            playedOn: calendarDate(new Date()),
            courseName: eventCard?.courseName || played.courseName,
            card: eventCard
              ? played.card.map((hole) => ({ ...hole, par: parForHole(hole.holeNumber, eventCard.pars, hole.par) }))
              : played.card,
          });
          if (open) {
            archiveRound(open);
            const engine = toEngine(readArchive(), storedShots(shots));
            const result = analyze({ rounds: engine.rounds, shots: engine.shots, lastFix: readLastFix() });
            const fix = result.oneFix.status === 'ready' ? result.oneFix.value?.fix : null;
            if (fix && !result.meta.sample) writeLastFix({ id: fix.id, strokesPer18: fix.strokesPer18 });
          }
        }
        roundArchived.current = false;
        finishedRef.current = false;
        setFinished(false);
        setGameNote(null);
        setStartingHole(null);
        setRoundId(freshRoundId());
        setInProgress(false);
        setHoles(EMPTY_HOLES);
        setCurrentHole(1);
        setManual({});
        setTagged([]);
        setMarks([]);
        setDebriefs([]);
        setPlans({});
        setShots((current) => current.filter((shot) => shot.origin !== 'tag'));
        setUnit('yd');
        setPutts([...EMPTY_PUTTS]);
        setPenalties([...EMPTY_PUTTS]);
        setFairways([...EMPTY_FAIRWAYS]);
        setGirs([...EMPTY_GIRS]);
        setConditionsState({ ...FRESH_CONDITIONS });
      },
    };
  }, [shots, reportedAverages, photoScorecards, keptPhotos, knownClubs, holes, clubs, bagMessage, courseReviews, unit, currentHole, manualYards, tagged, caddieName, personality, voice, plans, debriefs, wedges, putts, penalties, fairways, girs, conditions, marks, displayName, onboarded, inProgress, courseKey, roundId, finished, gameNote, startingHole, markRoundStarted]);

  useEffect(() => {
    let cancel = false;
    const apply = (save: RoundSave | null) => {
      if (cancel) return;
      applySavedRound(save, {
        setShots,
        setHoles,
        setUnit,
        setCurrentHole,
        setManual,
        setTagged,
        setPlans,
        setDebriefs,
        setWedges,
        setPutts,
        setPenalties,
        setFairways,
        setGirs,
        setMarks,
        setConditionsState,
        setInProgress,
        setCourseKey,
        setRoundId,
        setFinished,
        setGameNote,
        setStartingHole,
      });
    };
    const applyDevice = () => {
      if (cancel) return;
      const snap = readDevice();
      setVoiceState(snap.settings.voice || DEFAULT_VOICE);
      setOnboarded(snap.settings.onboarded);
      if (snap.settings.displayName) setDisplayName(snap.settings.displayName);
      if (snap.bag.length > 0) setClubs(playingFromBag(snap.bag));
      else if (!FOUNDER_TOOLS_ENABLED) setClubs([]);
    };
    let sawBag = readDevice().bag.length > 0;
    const unsub = subscribeDevice(() => {
      if (cancel) return;
      const snap = readDevice();
      const next = bagSubscriptionUpdate({ bagLength: snap.bag.length, founderTools: FOUNDER_TOOLS_ENABLED, sawBag });
      sawBag = next.sawBag;
      if (next.clear) {
        setClubs([]);
        setWedges({});
        return;
      }
      if (!next.clear && snap.bag.length === 0) return;
      const playing = playingFromBag(snap.bag);
      setClubs((current) => (samePlaying(current, playing) ? current : playing));
      setWedges((current) => {
        const ids = new Set(playing.map((club) => club.id));
        let changed = false;
        const kept: typeof current = {};
        for (const [id, cells] of Object.entries(current)) {
          if (!ids.has(id)) {
            changed = true;
            continue;
          }
          kept[id] = cells;
        }
        return changed ? kept : current;
      });
    });
    void (async () => {
      await hydrateDevice();
      if (cancel) return;
      try {
        apply(hasWebStorage() ? readRoundSync() : await readRound());
      } catch {
        apply(null);
      }
      applyDevice();
      if (!cancel) setHydrated(true);
    })();
    return () => {
      cancel = true;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const manual: Record<string, number> = {};
    for (const [hole, yards] of Object.entries(manualYards)) {
      if (yards != null && yards > 0) manual[hole] = yards;
    }
    const wedgeSave: RoundSave['wedges'] = {};
    for (const [clubId, cells] of Object.entries(wedges)) {
      const next: Partial<Record<WedgeLength, number>> = {};
      for (const [length, yards] of Object.entries(cells ?? {})) {
        if (typeof yards === 'number' && yards > 0) next[length as WedgeLength] = yards;
      }
      if (Object.keys(next).length > 0) wedgeSave[clubId] = next;
    }
    const planSave: RoundSave['plans'] = {};
    for (const [hole, plan] of Object.entries(plans)) planSave[hole] = plan;
    void writeRound({
      version: 1,
      holes,
      currentHole,
      manualYards: manual,
      tagged,
      debriefs,
      wedges: wedgeSave,
      unit,
      plans: planSave,
      localShots: shots,
      putts,
      penalties,
      fairways,
      girs,
      conditions,
      marks,
      inProgress,
      courseKey,
      roundId,
      finished,
      gameNote,
      startingHole,
    });
  }, [hydrated, holes, currentHole, manualYards, tagged, debriefs, wedges, unit, plans, shots, putts, penalties, fairways, girs, conditions, marks, inProgress, courseKey, roundId, finished, gameNote, startingHole]);

  if (!hydrated) return fallback;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLocalStore(): LocalStore {
  const value = useContext(Ctx);
  if (!value) throw new Error('Local store missing');
  return value;
}

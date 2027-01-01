import { createHash, timingSafeEqual } from 'node:crypto';

function secretOk(header: string | null, expected: string) {
  if (!header || !expected) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(header), digest(expected));
}
import { buildDemoEvent } from './demo';
import { inspectLogo } from './logos';
import { courseByKey } from './courses';
import { decideMulligan, mulliganLimit, usesFor } from './mulligans';
import { parseRosterCsv, publicPlayerName, teamNameProblem } from './teams-csv';
import { nextOpenStart, shotgunStarts } from './starts';
import { holeStrokes, leaderboard } from './scoring';
import { reviewSurvey } from './survey';
import {
  DEMO_CODE,
  DEMO_SEED_VERSION,
  GROUP_MAX,
  HIGH_CEDARS_KEY,
  HIGH_CEDARS_NAME,
  HIGH_CEDARS_PARS,
  PANTHERS_ACCENT,
  HOLE_COUNT,
  HOLE_SLOTS,
  LOGO_MAX_COUNT,
  validResetVersion,
  isLogoSlot,
  type CreateEventInput,
  type EventFormat,
  type GuestRole,
  type HoleScore,
  type OrganizerView,
  type PublicEvent,
  type PublicMulligan,
  type ScoreSource,
  type StartStyle,
  type StoredEvent,
} from './types';

export interface StoreOptions {
  now?: () => string;
  rng?: () => number;
  onChange?: (events: StoredEvent[]) => void;
}

export type StoreFailure = { resetRequired?: boolean; ok: false; status: 400 | 401 | 403 | 404 | 409; error: string };

export type ApplyResult =
  | { ok: true; duplicate: boolean; stale: boolean; scorerId: string | null; score: HoleScore | null }
  | (StoreFailure & { scoreConflict?: 'identity' | 'locked' });

type MulliganOwner = { scorerId: string; groupId: string; playerId: string };
type MulliganResult =
  | ({ ok: true; duplicate: boolean; used: number; cap: number } & MulliganOwner)
  | (StoreFailure & { refusal?: MulliganOwner });

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function defaultRng(): number {
  const bytes = new Uint8Array(1);
  crypto.getRandomValues(bytes);
  return (bytes[0] ?? 0) / 256;
}

function cleanName(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > max) return null;
  return trimmed;
}

/**
 * LEGAL REVIEW: a plain http(s) link. COOPR does not collect the gift.
 */
export function cleanCharityUrl(value: unknown): string | null | 'bad' {
  if (value == null || value === '') return null;
  if (typeof value !== 'string') return 'bad';
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^https?:\/\//i.test(trimmed) || trimmed.length > 300) return 'bad';
  return trimmed;
}

function cleanDate(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return value;
}

/** 24-hour HH:MM. Empty stays empty. Anything else is rejected. */
function cleanTime(value: unknown): string | null | 'bad' {
  if (value == null || value === '') return null;
  if (typeof value !== 'string') return 'bad';
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return 'bad';
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) return 'bad';
  return `${String(hour).padStart(2, '0')}:${match[2]}`;
}

function playerName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return cleanName(publicPlayerName(value), 60);
}

function isFormat(value: unknown): value is EventFormat {
  return value === 'scramble' || value === 'stroke';
}

function isStart(value: unknown): value is StartStyle {
  return value === 'shotgun' || value === 'modified-shotgun' || value === 'tee-times';
}

function isRole(value: unknown): value is GuestRole {
  return value === 'scorer' || value === 'viewer';
}

const wrongRound = {
  ok: false, status: 409, resetRequired: true,
  error: 'Event reset or missing round version. Refresh the card and review before entering new scores or mulligans.',
} as const;

export function createEventStore(options: StoreOptions = {}) {
  const now = options.now ?? (() => new Date().toISOString());
  const rng = options.rng ?? defaultRng;
  const events = new Map<string, StoredEvent>();

  const persist = () => {
    options.onChange?.(clone([...events.values()]));
  };

  const put = (event: StoredEvent) => {
    event.updatedAt = now();
    events.set(event.code, event);
    persist();
  };

  const id = () => {
    let value = '';
    for (let index = 0; index < 16; index += 1) value += Math.floor(rng() * 16).toString(16);
    return value;
  };

  const token = () => {
    let value = '';
    for (let index = 0; index < 32; index += 1) value += Math.floor(rng() * 16).toString(16);
    return value;
  };

  const code = () => {
    let value = '';
    for (let index = 0; index < 6; index += 1) {
      const pick = ALPHABET[Math.floor(rng() * ALPHABET.length)] ?? 'A';
      value += pick;
    }
    return value;
  };

  const freshCode = () => {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const next = code();
      if (next !== DEMO_CODE && !events.has(next)) return next;
    }
    return `E${id().slice(0, 5).toUpperCase()}`;
  };

  const toPublic = (event: StoredEvent): PublicEvent => ({
    code: event.code,
    resetVersion: event.resetVersion,
    name: event.name,
    charityName: event.charityName,
    charityDetail: event.charityDetail,
    charityUrl: event.charityUrl,
    courseName: event.courseName,
    courseAddress: event.courseAddress,
    pars: [...event.pars],
    date: event.date,
    startTime: event.startTime,
    format: event.format,
    startStyle: event.startStyle,
    teamSize: event.teamSize,
    includesCart: event.includesCart,
    mulliganPriceLabel: event.mulliganPriceLabel,
    mulliganScope: event.mulliganScope,
    mulliganMax: event.mulliganMax,
    tiebreak: event.tiebreak,
    accent: event.accent,
    contests: { closestToPin: [...event.contests.closestToPin], longestDrive: [...event.contests.longestDrive] },
    contestAwards: [...(event.contestAwards ?? [])],
    contestsLocked: event.contestsLocked === true,
    friends: [...event.friends],
    groups: event.groups.map((group) => ({
      id: group.id,
      name: group.name,
      nameClaimed: group.nameClaimed,
      waitlist: group.waitlist,
      startingHole: group.startingHole ?? null,
      startWave: group.startWave ?? null,
      checkedIn: group.checkedIn === true,
      players: group.players.map((player) => ({
        id: player.id,
        name: player.name,
        role: player.role,
        claimed: player.claimed,
      })),
    })),
    logos: event.logos.map((logo) => ({ ...logo })),
    rows: leaderboard(event).map((row) => {
      const group = event.groups.find((item) => item.id === row.groupId);
      const used = event.mulligans.filter((item) => item.groupId === row.groupId).length;
      return { ...row, mulligansUsed: used, mulliganCap: mulliganLimit(event.mulliganScope, event.mulliganMax, group?.players.length ?? 0) };
    }),
    mulligans: mulliganTotals(event),
    updatedAt: event.updatedAt,
  });

  const organizerOk = (event: StoredEvent, header: string | null) => secretOk(header, event.organizerToken);

  const findGuest = (event: StoredEvent, header: string | null) => {
    if (!header) return null;
    for (const group of event.groups) {
      for (const player of group.players) {
        if (player.token && secretOk(header, player.token)) return { group, player, watcher: false };
      }
    }
    for (const watcher of event.watchers) {
      if (secretOk(header, watcher.token)) {
        const group = event.groups.find((item) => item.id === watcher.groupId) ?? null;
        if (!group) return null;
        return { group, player: null, watcher: true };
      }
    }
    return null;
  };

  return {
    load(saved: StoredEvent[]) {
      const loaded = saved.map(event => hydrate(clone(event)));
      events.clear();
      for (const event of loaded) events.set(event.code, event);
    },
    snapshot(): StoredEvent[] {
      return clone([...events.values()]);
    },
    ensureDemo(): PublicEvent {
      const existing = events.get(DEMO_CODE);
      if (existing && existing.seedVersion >= DEMO_SEED_VERSION) return toPublic(existing);
      const demo = buildDemoEvent();
      if (existing) demo.resetVersion = existing.resetVersion + 1;
      events.set(demo.code, demo);
      persist();
      return toPublic(demo);
    },
    create(input: CreateEventInput): { ok: true; organizerToken: string; event: PublicEvent } | StoreFailure {
      const name = cleanName(input.name, 80);
      const charityName = cleanName(input.charityName, 80);
      const date = cleanDate(input.date);
      const startTime = cleanTime(input.startTime ?? '');
      const charityUrl = cleanCharityUrl(input.charityUrl ?? null);
      if (!name || !charityName || !date || charityUrl === 'bad' || startTime === 'bad' || !isFormat(input.format) || !isStart(input.startStyle)) {
        return { ok: false, status: 400, error: startTime === 'bad' ? 'Use a start time like 07:30.' : 'Add a name, a charity, and a date.' };
      }
      if (!Array.isArray(input.groups) || input.groups.length < 1 || input.groups.length > GROUP_MAX) {
        return { ok: false, status: 400, error: 'Add at least one group.' };
      }
      if (/\bpanthers\b/i.test(name) && ((input.mulliganMax != null && input.mulliganMax !== 4) || (input.mulliganScope && input.mulliganScope !== 'team'))) {
        return { ok: false, status: 400, error: 'Panthers allows four mulligans per team.' };
      }
      const max = input.mulliganMax === undefined ? 4 : input.mulliganMax;
      if (!validMulliganMax(max)) return { ok: false, status: 400, error: 'Enter a whole mulligan limit from 0 to 20.' };
      if (input.mulliganScope !== undefined && input.mulliganScope !== 'team' && input.mulliganScope !== 'player') {
        return { ok: false, status: 400, error: 'Mulligans are counted per player or per team.' };
      }
      const groups = [];
      const starts = shotgunStarts(input.groups.length);
      for (const group of input.groups) {
        const groupName = cleanName(group.name, 60);
        if (!groupName) return { ok: false, status: 400, error: 'Name each group.' };
        if (!Array.isArray(group.players) || group.players.length < 1 || group.players.length > 6) {
          return { ok: false, status: 400, error: 'Each group needs a scorer.' };
        }
        const players = [];
        for (const player of group.players) {
          if (!isRole(player.role)) return { ok: false, status: 400, error: 'Name each player.' };
          const named = playerName(player.name);
          if (!named && player.role !== 'scorer') return { ok: false, status: 400, error: 'Name each player.' };
          players.push({ id: id(), name: named ?? '', role: player.role, token: null, claimed: false });
        }
        if (players.filter((player) => player.role === 'scorer').length !== 1) {
          return { ok: false, status: 400, error: 'Each group needs one scorer.' };
        }
        groups.push({ id: id(), name: groupName, nameClaimed: true, waitlist: group.waitlist === true, startingHole: input.startStyle === "tee-times" ? null : starts[groups.length]!.hole, startWave: input.startStyle === "tee-times" ? null : starts[groups.length]!.wave, checkedIn: false, players });
      }
      const picked = courseByKey(typeof input.courseKey === 'string' ? input.courseKey : '') ?? {
        key: HIGH_CEDARS_KEY,
        name: HIGH_CEDARS_NAME,
        address: '',
        pars: HIGH_CEDARS_PARS,
      };
      const accent = cleanAccent(input.accent ?? PANTHERS_ACCENT);
      const stamp = now();
      const event: StoredEvent = {
        resetVersion: 0,
        id: id(),
        code: freshCode(),
        name,
        charityName,
        charityUrl,
        courseKey: picked.key,
        courseName: picked.name,
        pars: [...picked.pars],
        courseAddress: picked.address,
        charityDetail: '',
        date,
        startTime: startTime ?? '',
        format: input.format,
        startStyle: input.startStyle,
        teamSize: input.format === 'scramble' ? 4 : 1,
        includesCart: false,
        mulliganPriceLabel: '',
        mulliganScope: input.mulliganScope === 'player' ? 'player' : 'team',
        mulliganMax: max,
        accent: accent === 'bad' ? PANTHERS_ACCENT : accent,
        tiebreak: 'back-nine',
        contests: { closestToPin: [], longestDrive: [] },
        contestAwards: [],
        contestsLocked: false,
        friends: [],
        groups,
        watchers: [],
        logos: [],
        scores: [],
        mulligans: [],
        surveys: [],
        seenKeys: [],
        locks: [],
        seedVersion: 0,
        organizerToken: token(),
        createdAt: stamp,
        updatedAt: stamp,
      };
      events.set(event.code, event);
      persist();
      return { ok: true, organizerToken: event.organizerToken, event: toPublic(event) };
    },
    verifiedRateKey(code: string, guest: string | null, organizer: string | null): string | null {
      const event = events.get(code.trim().toUpperCase());
      if (!event) return null;
      if (organizer && organizerOk(event, organizer)) return `organizer:${event.code}`;
      if (guest && findGuest(event, guest)) return `guest:${event.code}:${guest}`;
      return null;
    },
    publicView(code: string): PublicEvent | null {
      const event = events.get(code.trim().toUpperCase());
      return event ? toPublic(event) : null;
    },
    organizerView(code: string, header: string | null): OrganizerView | StoreFailure {
      const event = events.get(code.trim().toUpperCase());
      if (!event) return { ok: false, status: 404, error: 'No event with that code.' };
      if (!organizerOk(event, header)) return { ok: false, status: 401, error: 'This phone cannot edit the event.' };
      const scores = [];
      if (event.format === 'scramble') {
        for (const group of event.groups) {
          for (let hole = 1; hole <= HOLE_COUNT; hole += 1) {
            const strokes = holeStrokes(event, group.id, null, hole);
            const writer = group.players.find((player) => player.role === 'scorer')?.id ?? group.players[0]?.id;
            if (strokes == null || !writer) continue;
            scores.push({ groupId: group.id, playerId: writer, hole, strokes });
          }
        }
      } else {
        for (const group of event.groups) {
          for (const player of group.players) {
            for (let hole = 1; hole <= HOLE_COUNT; hole += 1) {
              const strokes = holeStrokes(event, group.id, player.id, hole);
              if (strokes == null) continue;
              scores.push({ groupId: group.id, playerId: player.id, hole, strokes });
            }
          }
        }
      }
      return { ...toPublic(event), scores, surveys: event.surveys.map((item) => ({ ...item })) };
    },
    update(code: string, header: string | null, patch: { name?: unknown; charityName?: unknown; charityUrl?: unknown; date?: unknown; startTime?: unknown; closestToPin?: unknown; longestDrive?: unknown; friends?: unknown; accent?: unknown; tiebreak?: unknown; mulliganScope?: unknown; mulliganMax?: unknown; starts?: unknown; checkIn?: unknown; contestAward?: unknown; lockContests?: unknown; addTeam?: unknown }): { ok: true; event: PublicEvent } | StoreFailure {
      const saved = events.get(code.trim().toUpperCase());
      if (!saved) return { ok: false, status: 404, error: 'No event with that code.' };
      if (!organizerOk(saved, header)) return { ok: false, status: 401, error: 'This phone cannot edit the event.' };
      const event = clone(saved);
      if (patch.name !== undefined) {
        const name = cleanName(patch.name, 80);
        if (!name) return { ok: false, status: 400, error: 'Add a name.' };
        event.name = name;
      }
      if (patch.charityName !== undefined) {
        const charityName = cleanName(patch.charityName, 80);
        if (!charityName) return { ok: false, status: 400, error: 'Add the charity.' };
        event.charityName = charityName;
      }
      if (patch.charityUrl !== undefined) {
        const charityUrl = cleanCharityUrl(patch.charityUrl);
        if (charityUrl === 'bad') return { ok: false, status: 400, error: 'The charity link must start with http:// or https://.' };
        event.charityUrl = charityUrl;
      }
      if (patch.date !== undefined) {
        const date = cleanDate(patch.date);
        if (!date) return { ok: false, status: 400, error: 'Use a date like 2026-06-14.' };
        event.date = date;
      }
      if (patch.startTime !== undefined) {
        const startTime = cleanTime(patch.startTime);
        if (startTime === 'bad' || startTime == null) return { ok: false, status: 400, error: 'Use a start time like 07:30.' };
        event.startTime = startTime;
      }
      if (patch.closestToPin !== undefined || patch.longestDrive !== undefined) {
        if (event.contestsLocked) return { ok: false, status: 409, error: 'Contest results are locked.' };
        const closest = patch.closestToPin === undefined ? event.contests.closestToPin : holeList(patch.closestToPin);
        const drive = patch.longestDrive === undefined ? event.contests.longestDrive : holeList(patch.longestDrive);
        if (!closest || !drive) return { ok: false, status: 400, error: 'Contest holes are 1 to 18, with no repeats.' };
        event.contests = { closestToPin: closest, longestDrive: drive };
      }
      if (patch.friends !== undefined) {
        const friends = nameList(patch.friends);
        if (!friends) return { ok: false, status: 400, error: 'Friend of the Panthers is a list of names.' };
        event.friends = friends;
      }
      if (patch.accent !== undefined) {
        const accent = cleanAccent(patch.accent);
        if (accent === 'bad') return { ok: false, status: 400, error: 'Use a color like #1EC8C8.' };
        event.accent = accent;
      }
      if (patch.tiebreak !== undefined) {
        if (patch.tiebreak !== 'back-nine' && patch.tiebreak !== 'share') return { ok: false, status: 400, error: 'The tiebreak is back nine or shared.' };
        event.tiebreak = patch.tiebreak;
      }
      if ((event.code === DEMO_CODE || /\bpanthers\b/i.test(event.name)) && ((patch.mulliganMax ?? event.mulliganMax) !== 4 || (patch.mulliganScope ?? event.mulliganScope) !== 'team')) {
        return { ok: false, status: 400, error: 'Panthers allows four mulligans per team.' };
      }
      if (patch.mulliganScope !== undefined) {
        if (patch.mulliganScope !== 'player' && patch.mulliganScope !== 'team') return { ok: false, status: 400, error: 'Mulligans are counted per player or per team.' };
        event.mulliganScope = patch.mulliganScope;
      }
      if (patch.mulliganMax !== undefined) {
        const max = patch.mulliganMax;
        if (!validMulliganMax(max)) return { ok: false, status: 400, error: 'Enter a whole mulligan limit from 0 to 20.' };
        event.mulliganMax = max;
      }
      if (patch.checkIn !== undefined) {
        const record = patch.checkIn as { groupId?: unknown; in?: unknown };
        const group = typeof record.groupId === 'string' ? event.groups.find((item) => item.id === record.groupId) : undefined;
        if (!group) return { ok: false, status: 400, error: 'That team is not on this event.' };
        group.checkedIn = record.in !== false;
      }
      if (patch.contestAward !== undefined) {
        if (event.contestsLocked) return { ok: false, status: 409, error: 'Contest results are locked.' };
        const award = patch.contestAward as { kind?: unknown; hole?: unknown; winner?: unknown };
        const kind = award.kind === 'closest' || award.kind === 'drive' ? award.kind : null;
        const hole = Number(award.hole);
        const winner = typeof award.winner === 'string' ? award.winner.trim() : '';
        if (!kind || !Number.isInteger(hole)) return { ok: false, status: 400, error: 'Name the contest and the hole.' };
        const holes = kind === 'closest' ? event.contests.closestToPin : event.contests.longestDrive;
        if (!holes.includes(hole)) return { ok: false, status: 400, error: 'That contest hole is not set.' };
        if (!winner || winner.includes('@')) return { ok: false, status: 400, error: 'The winner is a name, not an email.' };
        event.contestAwards = event.contestAwards.filter((item) => !(item.kind === kind && item.hole === hole));
        event.contestAwards.push({ kind, hole, winner });
      }
      if (patch.lockContests === true) {
        const holes = [
          ...event.contests.closestToPin.map((hole) => ({ kind: 'closest' as const, hole })),
          ...event.contests.longestDrive.map((hole) => ({ kind: 'drive' as const, hole })),
        ];
        const blank = holes.filter((item) => !event.contestAwards.some((award) => award.kind === item.kind && award.hole === item.hole && award.winner.trim()));
        if (blank.length > 0) return { ok: false, status: 400, error: 'Enter a winner on every contest hole before locking.' };
        event.contestsLocked = true;
      }
      if (patch.lockContests === false) event.contestsLocked = false;
      if (patch.addTeam !== undefined) {
        const added = appendTeam(event, patch.addTeam, id);
        if (!added.ok) return added;
      }
      if (patch.starts !== undefined) {
        const assigned = startList(event, patch.starts);
        if (!assigned) return { ok: false, status: 400, error: 'Starting holes are 1 to 18. The same hole can be shared.' };
        for (const start of assigned) {
          const group = event.groups.find((item) => item.id === start.groupId);
          if (!group) continue;
          const finished = new Set(event.scores.filter((score) => score.groupId === group.id && score.strokes != null).map((score) => score.hole)).size >= HOLE_COUNT;
          if (finished && group.startingHole !== start.hole) {
            return { ok: false, status: 400, error: `${group.name} has finished. Leave their start.` };
          }
          group.startingHole = start.hole;
        }
      }
      put(event);
      return { ok: true, event: toPublic(event) };
    },
    addLogo(code: string, header: string | null, name: unknown, dataUrl: unknown): { ok: true; event: PublicEvent } | StoreFailure {
      const event = events.get(code.trim().toUpperCase());
      if (!event) return { ok: false, status: 404, error: 'No event with that code.' };
      if (!organizerOk(event, header)) return { ok: false, status: 401, error: 'This phone cannot edit the event.' };
      const label = cleanName(name, 60);
      if (!label) return { ok: false, status: 400, error: 'Name the sponsor.' };
      if (typeof dataUrl !== 'string') return { ok: false, status: 400, error: 'Choose a logo file.' };
      const checked = inspectLogo(dataUrl);
      if (!checked.ok) return { ok: false, status: 400, error: checked.error };
      if (event.logos.length >= LOGO_MAX_COUNT) return { ok: false, status: 400, error: 'This event already has its logos.' };
      event.logos.push({ id: id(), name: label, dataUrl, slot: 'library', hole: null });
      put(event);
      return { ok: true, event: toPublic(event) };
    },
    assignLogo(code: string, header: string | null, logoId: unknown, slot: unknown, hole: unknown): { ok: true; event: PublicEvent } | StoreFailure {
      const event = events.get(code.trim().toUpperCase());
      if (!event) return { ok: false, status: 404, error: 'No event with that code.' };
      if (!organizerOk(event, header)) return { ok: false, status: 401, error: 'This phone cannot edit the event.' };
      const logo = event.logos.find((item) => item.id === logoId);
      if (!logo || typeof logoId !== 'string') return { ok: false, status: 404, error: 'That logo is gone.' };
      if (!isLogoSlot(slot)) return { ok: false, status: 400, error: 'Pick a place for the logo.' };
      const needsHole = HOLE_SLOTS.includes(slot);
      const nextHole = needsHole ? Number(hole) : null;
      if (needsHole && (!Number.isInteger(nextHole) || nextHole == null || nextHole < 1 || nextHole > HOLE_COUNT)) {
        return { ok: false, status: 400, error: 'Pick a hole from 1 to 18.' };
      }
      for (const other of event.logos) {
        if (other.id === logo.id) continue;
        const samePlace = needsHole ? other.slot === slot && other.hole === nextHole : other.slot === slot && slot !== 'library';
        if (samePlace) {
          other.slot = 'library';
          other.hole = null;
        }
      }
      logo.slot = slot;
      logo.hole = needsHole ? nextHole : null;
      put(event);
      return { ok: true, event: toPublic(event) };
    },
    removeLogo(code: string, header: string | null, logoId: unknown): { ok: true; event: PublicEvent } | StoreFailure {
      const event = events.get(code.trim().toUpperCase());
      if (!event) return { ok: false, status: 404, error: 'No event with that code.' };
      if (!organizerOk(event, header)) return { ok: false, status: 401, error: 'This phone cannot edit the event.' };
      const before = event.logos.length;
      event.logos = event.logos.filter((logo) => logo.id !== logoId);
      if (event.logos.length === before) return { ok: false, status: 404, error: 'That logo is gone.' };
      put(event);
      return { ok: true, event: toPublic(event) };
    },
    join(code: string, body: { groupId?: unknown; playerId?: unknown; name?: unknown; playerName?: unknown; teamName?: unknown }):
      | { ok: true; token: string; role: GuestRole; groupId: string; playerId: string; name: string; eventName: string; format: EventFormat; scorerName: string }
      | StoreFailure {
      const event = events.get(code.trim().toUpperCase());
      if (!event) return { ok: false, status: 404, error: 'No event with that code.' };
      const group = event.groups.find((item) => item.id === body.groupId);
      if (!group || typeof body.groupId !== 'string') return { ok: false, status: 400, error: 'Pick a group.' };
      if (typeof body.playerId === 'string' && body.playerId) {
        const player = group.players.find((item) => item.id === body.playerId);
        if (!player) return { ok: false, status: 404, error: 'That player is not on this group.' };
        if (!player.claimed || !player.token) {
          const claimedName = typeof body.playerName === 'string' ? cleanName(publicPlayerName(body.playerName), 60) : null;
          if (claimedName) player.name = claimedName;
          if (player.role === 'scorer') claimName(group, body.teamName);
          player.token = token();
          player.claimed = true;
          put(event);
          return { ok: true, token: player.token, role: player.role, groupId: group.id, playerId: player.id, name: player.name, eventName: event.name, format: event.format, scorerName: group.players.find((item) => item.role === 'scorer')?.name ?? 'the scorer' };
        }
        const watchToken = token();
        const watcherId = id();
        event.watchers.push({ id: watcherId, groupId: group.id, name: player.name, token: watchToken });
        put(event);
        return { ok: true, token: watchToken, role: 'viewer', groupId: group.id, playerId: watcherId, name: player.name, eventName: event.name, format: event.format, scorerName: group.players.find((item) => item.role === 'scorer')?.name ?? 'the scorer' };
      }
      const name = cleanName(body.name, 60);
      if (!name) return { ok: false, status: 400, error: 'Add your name.' };
      const watchToken = token();
      const watcherId = id();
      event.watchers.push({ id: watcherId, groupId: group.id, name, token: watchToken });
      put(event);
      return { ok: true, token: watchToken, role: 'viewer', groupId: group.id, playerId: watcherId, name, eventName: event.name, format: event.format, scorerName: group.players.find((item) => item.role === 'scorer')?.name ?? 'the scorer' };
    },
    lockHole(code: string, header: string | null, body: { resetVersion?: unknown; groupId?: unknown; playerId?: unknown; hole?: unknown; locked?: unknown }): { ok: true } | StoreFailure {
      const event = events.get(code.trim().toUpperCase());
      if (!event) return { ok: false, status: 404, error: 'No event with that code.' };
      if (body.resetVersion !== event.resetVersion) return wrongRound;
      if (!organizerOk(event, header)) return { ok: false, status: 401, error: 'This phone cannot edit the event.' };
      const hole = body.hole;
      if (typeof hole !== 'number' || !Number.isInteger(hole) || hole < 1 || hole > HOLE_COUNT) return { ok: false, status: 400, error: 'Pick a hole from 1 to 18.' };
      const group = event.groups.find((item) => item.id === body.groupId);
      if (!group) return { ok: false, status: 400, error: 'Pick a group.' };
      const playerId = event.format === 'stroke' ? (typeof body.playerId === 'string' ? body.playerId : null) : null;
      if (event.format === 'stroke' && !group.players.some((player) => player.id === playerId)) {
        return { ok: false, status: 400, error: 'Pick a player.' };
      }
      event.locks = event.locks.filter((lock) => !(lock.groupId === group.id && lock.hole === hole && lock.playerId === playerId));
      if (body.locked !== false) event.locks.push({ groupId: group.id, playerId, hole });
      put(event);
      return { ok: true };
    },
    applyScore(code: string, actor: { organizer: string | null; guest: string | null }, body: {
      resetVersion?: unknown;
      groupId?: unknown;
      playerId?: unknown;
      hole?: unknown;
      strokes?: unknown;
      clientSeq?: unknown;
      idempotencyKey?: unknown;
    }): ApplyResult {
      const event = events.get(code.trim().toUpperCase());
      if (!event) return { ok: false, status: 404, error: 'No event with that code.' };
      if (body.resetVersion !== event.resetVersion) return wrongRound;
      const hole = body.hole;
      const clientSeq = body.clientSeq;
      const key = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
      if (typeof hole !== 'number' || !Number.isInteger(hole) || hole < 1 || hole > HOLE_COUNT) return { ok: false, status: 400, error: 'Pick a hole from 1 to 18.' };
      if (typeof clientSeq !== 'number' || !Number.isSafeInteger(clientSeq) || clientSeq < 1) return { ok: false, status: 400, error: 'The score needs a sequence.' };
      if (key !== body.idempotencyKey || key.length < 8 || key.length > 80) return { ok: false, status: 400, error: 'The score needs an idempotency key.' };
      // Only an explicit null clears a score. Never coerce an incomplete write.
      const strokes = body.strokes;
      if (strokes !== null && (typeof strokes !== 'number' || !Number.isInteger(strokes) || strokes < 1 || strokes > 25)) {
        return { ok: false, status: 400, error: 'Enter a score from 1 to 25.' };
      }
      const group = event.groups.find((item) => item.id === body.groupId);
      if (!group || typeof body.groupId !== 'string') return { ok: false, status: 400, error: 'Pick a group.' };
      const player = group.players.find((item) => item.id === body.playerId);
      if (!player || typeof body.playerId !== 'string') return { ok: false, status: 400, error: 'Pick a player.' };
      let scorerId: string | null = null;
      let source: ScoreSource = 'guest';
      if (organizerOk(event, actor.organizer)) {
        source = 'organizer';
      } else {
        const guest = findGuest(event, actor.guest);
        if (!guest) return { ok: false, status: 401, error: 'Join the event before posting a score.' };
        if (guest.watcher || !guest.player || guest.player.role !== 'scorer' || guest.group.id !== group.id) {
          return { ok: false, status: 403, error: 'Only the scorer for this group can post.' };
        }
        scorerId = guest.player.id;
      }
      const identity = JSON.stringify([group.id, player.id, scorerId, hole, strokes, clientSeq]);
      if (event.seenKeys.includes(key)) {
        const prior = event.scoreReceipts?.find(item => item.key === key);
        // Legacy keys alone cannot prove the actor or the original payload.
        if (prior?.identity !== identity) return { ok: false, status: 409, scoreConflict: 'identity', error: 'Score identity conflict. Review the board.' };
        return { ok: true, duplicate: true, stale: prior.stale, scorerId, score: currentScore(event, group.id, player.id, hole) };
      }
      const cardPlayer = event.format === 'scramble' ? null : player.id;
      const locked = event.locks.some((lock) => lock.groupId === group.id && lock.hole === hole && lock.playerId === cardPlayer);
      if (locked && source !== 'organizer') return { ok: false, status: 409, scoreConflict: 'locked', error: 'Held. The organizer locked this hole.' };
      const existing = event.scores.filter((score) => sameCard(event, score, group.id, player.id, hole));
      const winner = existing.length === 0 ? null : existing.reduce((best, item) => (item.clientSeq >= best.clientSeq ? item : best));
      const older = winner != null && winner.clientSeq > clientSeq;
      const sameMoment = winner != null && winner.clientSeq === clientSeq && source !== 'organizer';
      if (winner && (older || sameMoment)) {
        event.seenKeys.push(key);
        (event.scoreReceipts ??= []).push({ key, identity, stale: true });
        put(event);
        return { ok: true, duplicate: false, stale: true, scorerId, score: winner };
      }
      const score: HoleScore = {
        id: id(),
        groupId: group.id,
        playerId: player.id,
        hole,
        strokes,
        clientSeq,
        idempotencyKey: key,
        source,
        writtenAt: now(),
      };
      event.scores = event.scores.filter((item) => !sameCard(event, item, group.id, player.id, hole));
      event.scores.push(score);
      event.seenKeys.push(key);
      (event.scoreReceipts ??= []).push({ key, identity, stale: false });
      put(event);
      return { ok: true, duplicate: false, stale: false, scorerId, score };
    },
    claimTeam(code: string, guest: string | null, teamName: unknown): { ok: true; event: PublicEvent } | StoreFailure {
      const event = events.get(code.trim().toUpperCase());
      if (!event) return { ok: false, status: 404, error: 'No event with that code.' };
      const actor = findGuest(event, guest);
      if (!actor || actor.watcher || !actor.player) return { ok: false, status: 401, error: 'Join the team before naming it.' };
      if (actor.player.role !== 'scorer') return { ok: false, status: 403, error: 'The scorer names the team.' };
      const name = cleanName(teamName, 60);
      if (!name) return { ok: false, status: 400, error: 'Add a team name.' };
      if (actor.group.nameClaimed && actor.group.name !== name) return { ok: false, status: 409, error: 'This team already has a name.' };
      actor.group.name = name;
      actor.group.nameClaimed = true;
      put(event);
      return { ok: true, event: toPublic(event) };
    },
    useMulligan(code: string, guest: string | null, body: { resetVersion?: unknown; hole?: unknown; idempotencyKey?: unknown; playerId?: unknown }): MulliganResult {
      const event = events.get(code.trim().toUpperCase());
      if (!event) return { ok: false, status: 404, error: 'No event with that code.' };
      if (body.resetVersion !== event.resetVersion) return wrongRound;
      const actor = findGuest(event, guest);
      if (!actor || actor.watcher || !actor.player) return { ok: false, status: 401, error: 'Join the team before counting a mulligan.' };
      if (actor.player.role !== 'scorer') return { ok: false, status: 403, error: 'The scorer counts mulligans.' };
      const hole = body.hole;
      const key = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
      if (typeof hole !== 'number' || !Number.isInteger(hole) || hole < 1 || hole > HOLE_COUNT) return { ok: false, status: 400, error: 'Pick a hole from 1 to 18.' };
      if (key !== body.idempotencyKey || key.length < 8 || key.length > 80) return { ok: false, status: 400, error: 'The mulligan needs an idempotency key.' };
      const conflict = { ok: false, status: 409, error: 'Mulligan identity conflict.' } as const;
      const prior = event.mulligans.find(item => item.idempotencyKey === key);
      if (prior && prior.groupId !== actor.group.id) return conflict;
      // Omission means self. An explicit target must identify a roster member.
      const requested = body.playerId === undefined
        ? actor.player
        : actor.group.players.find(player => typeof body.playerId === 'string' && player.id === body.playerId);
      if (!requested) return { ok: false, status: 400, error: 'That player is not on this team.' };
      const owner = { scorerId: actor.player.id, groupId: actor.group.id, playerId: requested.id };
      const identity = JSON.stringify([owner.scorerId, owner.groupId, owner.playerId, hole]);
      if (prior) {
        if (prior.hole !== hole || prior.groupId !== owner.groupId || prior.playerId !== owner.playerId
          || prior.scorerId !== owner.scorerId || !prior.counted) return conflict;
        return { ok: true, duplicate: true, ...owner, ...prior.counted };
      }
      const refusal = event.refusedUses?.find(item => item.key === key);
      if (refusal) {
        if (refusal.identity !== identity) return conflict;
        return { ok: false, status: 409, error: refusal.error, refusal: owner };
      }
      const decision = decideMulligan({
        uses: event.mulligans, ...owner, scope: event.mulliganScope, max: event.mulliganMax, idempotencyKey: key,
      });
      // A delayed refusal is definitive only if every concurrent retry sees it too.
      if (!decision.ok) {
        (event.refusedUses ??= []).push({ key, identity, error: decision.error });
        put(event);
        return { ok: false, status: 409, error: decision.error, refusal: owner };
      }
      // Freeze the same allowance that authorized this use. A team total can
      // exceed today's aggregate limit after a switch to per-player rules.
      const counted = {
        used: usesFor(event.mulligans, owner.groupId, event.mulliganScope === 'player' ? owner.playerId : undefined).length + 1,
        cap: event.mulliganMax,
      };
      event.mulligans.push({ id: id(), ...owner, counted, hole, idempotencyKey: key });
      put(event);
      return { ok: true, duplicate: false, ...owner, ...counted };
    },
    clearScores(code: string, header: string | null, expected: unknown): { ok: true; event: PublicEvent } | StoreFailure {
      const event = events.get(code.trim().toUpperCase());
      if (!event) return { ok: false, status: 404, error: 'No event with that code.' };
      if (!organizerOk(event, header)) return { ok: false, status: 401, error: 'This phone cannot edit the event.' };
      if (expected !== event.resetVersion || !validResetVersion(event.resetVersion + 1)) return wrongRound;
      event.resetVersion += 1;
      event.scores = [];
      event.seenKeys = [];
      event.scoreReceipts = [];
      event.refusedUses = [];
      event.mulligans = [];
      event.locks = [];
      put(event);
      return { ok: true, event: toPublic(event) };
    },
    importTeams(code: string, header: string | null, csv: unknown): { ok: true; event: PublicEvent; teams: number } | StoreFailure {
      const event = events.get(code.trim().toUpperCase());
      if (!event) return { ok: false, status: 404, error: 'No event with that code.' };
      if (!organizerOk(event, header)) return { ok: false, status: 401, error: 'This phone cannot edit the event.' };
      if (typeof csv !== 'string') return { ok: false, status: 400, error: 'Paste the team file.' };
      const parsed = parseRosterCsv(csv);
      if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };
      // CSV replacement allocates new IDs, even when all display names match.
      if (event.scores.length || event.seenKeys.length || event.scoreReceipts?.length ||
          event.mulligans.length || event.refusedUses?.length || event.locks.length) {
        return { ok: false, status: 409, error: 'Scores, mulligan activity or hole locks depend on this roster. Use Add a team.' };
      }
      if (parsed.teams.length > GROUP_MAX) return { ok: false, status: 400, error: 'That file has too many teams.' };
      const starts = shotgunStarts(parsed.teams.length);
      event.groups = parsed.teams.map((team, teamIndex) => groupFromCsv(team, [], id, starts[teamIndex] ?? null));
      event.watchers = [];
      put(event);
      return { ok: true, event: toPublic(event), teams: event.groups.length };
    },
    saveSurvey(code: string, guest: string | null, body: Record<string, unknown>): { ok: true } | StoreFailure {
      const event = events.get(code.trim().toUpperCase());
      if (!event) return { ok: false, status: 404, error: 'No event with that code.' };
      const actor = findGuest(event, guest);
      if (!actor || actor.watcher || !actor.player) return { ok: false, status: 401, error: 'Join the event before answering.' };
      if (event.surveys.some((item) => item.playerId === actor.player?.id)) return { ok: false, status: 409, error: 'This phone already sent the three questions.' };
      const reviewed = reviewSurvey({ ...body, name: actor.player.name });
      if (!reviewed.ok) return { ok: false, status: 400, error: reviewed.error };
      event.surveys.push({
        id: id(),
        groupId: actor.group.id,
        playerId: actor.player.id,
        name: reviewed.name,
        ease: reviewed.ease,
        wouldUse: reviewed.wouldUse,
        next: reviewed.next,
        email: reviewed.email,
        emailConsent: reviewed.emailConsent,
        createdAt: now(),
      });
      put(event);
      return { ok: true };
    },
  };
}

function sameCard(event: StoredEvent, score: HoleScore, groupId: string, playerId: string, hole: number): boolean {
  if (score.groupId !== groupId || score.hole !== hole) return false;
  if (event.format === 'scramble') return true;
  return score.playerId === playerId;
}

function currentScore(event: StoredEvent, groupId: string, playerId: string | null, hole: number): HoleScore | null {
  const matches = event.scores.filter((score) => sameCard(event, score, groupId, playerId ?? '', hole) || (event.format === 'scramble' && score.groupId === groupId && score.hole === hole));
  if (event.format === 'stroke' && playerId) {
    return matches.find((score) => score.playerId === playerId && score.hole === hole) ?? null;
  }
  return matches[matches.length - 1] ?? null;
}

function claimName(group: { name: string; nameClaimed: boolean }, teamName: unknown) {
  if (group.nameClaimed) return;
  const name = cleanName(teamName, 60);
  if (!name) return;
  group.name = name;
  group.nameClaimed = true;
}

function groupFromCsv(
  team: { name: string; players: string[] },
  taken: readonly { startingHole: number | null; startWave?: 'A' | 'B' | null }[],
  makeId: () => string,
  start?: { hole: number; wave: 'A' | 'B' } | null,
) {
  const slot = start === undefined ? nextOpenStart(taken) : start;
  const names = team.players.map((name) => publicPlayerName(name)).filter(Boolean);
  const roster = names.length > 0 ? names : [''];
  return {
    id: makeId(),
    name: team.name,
    nameClaimed: true,
    waitlist: false,
    startingHole: slot?.hole ?? null,
    startWave: slot?.wave ?? null,
    checkedIn: false,
    players: roster.map((name, index) => ({
      id: makeId(),
      name,
      role: index === 0 ? 'scorer' as const : 'viewer' as const,
      token: null,
      claimed: false,
    })),
  };
}

function appendTeam(event: StoredEvent, value: unknown, makeId: () => string): { ok: true } | StoreFailure {
  const record = (typeof value === 'object' && value != null ? value : {}) as { name?: unknown; players?: unknown };
  const name = cleanName(record.name, 60);
  if (!name) return { ok: false, status: 400, error: 'Name the team.' };
  const problem = teamNameProblem(name);
  if (problem) return { ok: false, status: 400, error: problem };
  if (event.groups.some((group) => group.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, status: 400, error: 'That team name is already on the card.' };
  }
  if (event.groups.length >= GROUP_MAX) return { ok: false, status: 400, error: 'This event already has its teams.' };
  const players = Array.isArray(record.players)
    ? record.players.flatMap((item) => {
        const named = typeof item === 'string' ? publicPlayerName(item) : '';
        return named ? [named] : [];
      })
    : [];
  event.groups.push(groupFromCsv({ name, players }, event.groups, makeId));
  return { ok: true };
}

function startList(event: StoredEvent, value: unknown): { groupId: string; hole: number | null }[] | null {
  if (!Array.isArray(value)) return null;
  const starts: { groupId: string; hole: number | null }[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item == null) return null;
    const record = item as { groupId?: unknown; hole?: unknown };
    if (typeof record.groupId !== 'string' || !event.groups.some((group) => group.id === record.groupId)) return null;
    if (record.hole == null || record.hole === '') {
      starts.push({ groupId: record.groupId, hole: null });
      continue;
    }
    const hole = Number(record.hole);
    if (!Number.isInteger(hole) || hole < 1 || hole > HOLE_COUNT) return null;
    starts.push({ groupId: record.groupId, hole });
  }
  return starts;
}

function validMulliganMax(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 20;
}

function holeList(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null;
  const holes: number[] = [];
  for (const item of value) {
    const hole = Number(item);
    if (!Number.isInteger(hole) || hole < 1 || hole > HOLE_COUNT || holes.includes(hole)) return null;
    holes.push(hole);
  }
  return holes;
}

function nameList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length > 80) return null;
  const names: string[] = [];
  for (const item of value) {
    const name = cleanName(item, 60);
    if (!name) return null;
    names.push(name);
  }
  return names;
}

function cleanAccent(value: unknown): string | null | 'bad' {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(value)) return 'bad';
  return value.toUpperCase();
}

function mulliganTotals(event: StoredEvent): PublicMulligan[] {
  const totals = new Map<string, PublicMulligan>();
  for (const use of event.mulligans) {
    const key = `${use.groupId}:${use.playerId}`;
    const current = totals.get(key) ?? { groupId: use.groupId, playerId: use.playerId, count: 0 };
    current.count += 1;
    totals.set(key, current);
  }
  return [...totals.values()];
}

function hydrate(event: StoredEvent): StoredEvent {
  // Only older documents lack this field. Never coerce a damaged version to zero.
  const resetVersion = event.resetVersion === undefined ? 0 : event.resetVersion;
  if (!validResetVersion(resetVersion)) throw new Error('Invalid event reset version');
  return {
    ...event,
    resetVersion,
    courseAddress: event.courseAddress ?? '',
    charityDetail: event.charityDetail ?? '',
    startTime: event.startTime ?? '',
    teamSize: event.teamSize ?? 1,
    includesCart: event.includesCart ?? false,
    mulliganPriceLabel: event.mulliganPriceLabel ?? '',
    mulliganScope: event.mulliganScope ?? 'team',
    mulliganMax: event.mulliganMax ?? 0,
    tiebreak: event.tiebreak ?? 'back-nine',
    accent: event.accent ?? null,
    contests: event.contests ?? { closestToPin: [], longestDrive: [] },
    contestAwards: event.contestAwards ?? [],
    contestsLocked: event.contestsLocked === true,
    friends: event.friends ?? [],
    mulligans: event.mulligans ?? [],
    surveys: event.surveys ?? [],
    seedVersion: event.seedVersion ?? 0,
      groups: event.groups.map((group) => ({
      ...group,
      nameClaimed: group.nameClaimed ?? true,
      waitlist: group.waitlist ?? false,
      startingHole: group.startingHole ?? null,
      startWave: group.startWave ?? null,
      checkedIn: group.checkedIn === true,
    })),
  };
}

export type EventStore = ReturnType<typeof createEventStore>;

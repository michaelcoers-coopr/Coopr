import type { TalkContext } from '@coopr/engine';

export const CADDIE_BODY_MAX = 32_768;
export const TRANSCRIPT_MAX = 500;
export const TURN_TEXT_MAX = 500;
export const CARD_LINE_MAX = 280;
export const THRU_LABEL_MAX = 40;
export const CLUB_LABEL_MAX = 40;
export const PROFILE_MAX = 24;
export const DEFAULT_MAX_TOKENS = 160;
export const DEFAULT_MODEL_TIMEOUT_MS = 12_000;

const STRUCTURAL = new Set([1, 2, 3, 4, 5, 9, 14, 18]);
const CLUB_WORD = /\b(?:driver|putter|(?:[1-9]|1[0-4])(?:-|\s)?(?:iron|wood|hybrid)|(?:pitching|gap|sand|lob)\s+wedge|pw|gw|sw|lw)\b/gi;
const GENERIC_CLUB = /\b(irons?|woods?|wedges?|hybrids?)\b/gi;
const SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

function clip(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

export function capTalkInput(body: Record<string, unknown>): { transcript: string; context: Record<string, unknown> } {
  const transcript = typeof body.transcript === 'string' ? clip(body.transcript, TRANSCRIPT_MAX) : '';
  const posted = typeof body.context === 'object' && body.context != null ? { ...(body.context as Record<string, unknown>) } : {};
  if (typeof posted.cardLine === 'string') posted.cardLine = clip(posted.cardLine, CARD_LINE_MAX);
  if (typeof posted.thruLabel === 'string') posted.thruLabel = clip(posted.thruLabel, THRU_LABEL_MAX);
  if (typeof posted.selectedClubLabel === 'string') posted.selectedClubLabel = clip(posted.selectedClubLabel, CLUB_LABEL_MAX);
  if (typeof posted.selectedClubId === 'string') posted.selectedClubId = clip(posted.selectedClubId, CLUB_LABEL_MAX);
  if (Array.isArray(posted.turns)) {
    posted.turns = posted.turns.slice(-6).map((turn) => {
      if (typeof turn !== 'object' || turn == null) return turn;
      const row = turn as Record<string, unknown>;
      return { ...row, text: typeof row.text === 'string' ? clip(row.text, TURN_TEXT_MAX) : row.text };
    });
  }
  if (Array.isArray(posted.profiles)) {
    posted.profiles = posted.profiles.slice(0, PROFILE_MAX).map((profile) => {
      if (typeof profile !== 'object' || profile == null) return profile;
      const row = { ...(profile as Record<string, unknown>) };
      if (typeof row.clubId === 'string') row.clubId = clip(row.clubId, CLUB_LABEL_MAX);
      if (typeof row.clubLabel === 'string') row.clubLabel = clip(row.clubLabel, CLUB_LABEL_MAX);
      return row;
    });
  }
  return { transcript, context: posted };
}

function addNumber(into: Set<number>, value: unknown): void {
  if (typeof value !== 'number' || !Number.isFinite(value)) return;
  into.add(value);
  into.add(Math.round(value));
  into.add(Math.abs(value));
  into.add(Math.round(Math.abs(value)));
}

function numbersIn(text: string | null | undefined, into: Set<number>): void {
  if (!text) return;
  for (const token of text.match(/\d+(?:\.\d+)?/g) ?? []) addNumber(into, Number(token));
}

export function allowedTalkNumbers(context: TalkContext, _transcript?: string): number[] {
  const allowed = new Set<number>();
  addNumber(allowed, context.hole);
  addNumber(allowed, context.par);
  addNumber(allowed, context.gpsYards);
  addNumber(allowed, context.frontYards);
  addNumber(allowed, context.backYards);
  addNumber(allowed, context.playsLikeYards);
  addNumber(allowed, context.windYards);
  addNumber(allowed, context.elevationYards);
  addNumber(allowed, context.temperatureYards);
  addNumber(allowed, context.headwindMph);
  addNumber(allowed, context.elevationFeet);
  addNumber(allowed, context.temperatureF);
  addNumber(allowed, context.windMph);
  addNumber(allowed, context.scoreStrokes);
  addNumber(allowed, context.scorePutts);
  for (const club of context.clubs) {
    addNumber(allowed, club.carryYards);
    addNumber(allowed, club.totalYards);
    addNumber(allowed, club.dispersionYards);
    addNumber(allowed, club.sampleSize);
    numbersIn(club.clubLabel, allowed);
  }
  numbersIn(context.cardLine, allowed);
  numbersIn(context.thruLabel, allowed);
  numbersIn(context.selectedClubLabel, allowed);
  if (context.decision) {
    numbersIn(context.decision.action, allowed);
    numbersIn(context.decision.reason, allowed);
    addNumber(allowed, context.decision.rawYards);
    addNumber(allowed, context.decision.adjustedYards);
  }
  return [...allowed];
}

function allowedHas(allowed: readonly number[], value: number): boolean {
  return allowed.some((item) => Math.abs(item - value) < 1e-9);
}

function parseSpokenNumber(words: string[]): number | null {
  if (words.length === 0) return null;
  let total = 0;
  let current = 0;
  for (const word of words) {
    if (word === 'hundred') {
      current = (current || 1) * 100;
      continue;
    }
    const value = SMALL[word];
    if (value == null) return null;
    current += value;
  }
  total += current;
  return total;
}

export function spelledTalkNumbers(text: string): { phrase: string; value: number }[] {
  const words = text.toLowerCase().replace(/[^a-z\s-]/g, ' ').replace(/-/g, ' ').split(/\s+/).filter(Boolean);
  const found: { phrase: string; value: number }[] = [];
  for (let index = 0; index < words.length; index += 1) {
    if (SMALL[words[index]!] == null && words[index] !== 'hundred') continue;
    const slice: string[] = [];
    let cursor = index;
    while (cursor < words.length && (SMALL[words[cursor]!] != null || words[cursor] === 'hundred' || words[cursor] === 'and')) {
      if (words[cursor] !== 'and') slice.push(words[cursor]!);
      cursor += 1;
    }
    const value = parseSpokenNumber(slice);
    if (value != null && value >= 20 && value <= 400) found.push({ phrase: slice.join(' '), value });
    index = Math.max(index, cursor - 1);
  }
  return found;
}

export function yardageClaims(text: string): number[] {
  const found: number[] = [];
  for (const match of text.matchAll(/\b(\d+(?:\.\d+)?)\s*(?:yards?|yds?)\b/gi)) found.push(Number(match[1]));
  for (const match of text.matchAll(/\bplay it as\s+(\d+(?:\.\d+)?)\b/gi)) found.push(Number(match[1]));
  return found.filter((value) => Number.isFinite(value));
}

export function ungroundedTalkNumbers(text: string, allowed: readonly number[]): string[] {
  const out: string[] = [];
  const claimed = new Set(yardageClaims(text));
  for (const value of claimed) {
    if (!allowedHas(allowed, value)) out.push(String(value));
  }
  const stripped = text.replace(/\b\d{1,2}-(?:wood|iron|hybrid)s?\b/gi, '');
  for (const token of stripped.match(/\d+(?:\.\d+)?/g) ?? []) {
    const value = Number(token);
    if (claimed.has(value)) continue;
    if (STRUCTURAL.has(value)) continue;
    if (allowedHas(allowed, value)) continue;
    out.push(token);
  }
  for (const spoken of spelledTalkNumbers(text)) {
    if (allowedHas(allowed, spoken.value)) continue;
    out.push(spoken.phrase);
  }
  return out;
}

function normalizeClub(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

export function inventedClubs(text: string, context: TalkContext): string[] {
  const allowed = new Set<string>();
  for (const club of context.clubs) {
    allowed.add(normalizeClub(club.clubLabel));
    allowed.add(normalizeClub(club.clubId));
  }
  if (context.selectedClubLabel) allowed.add(normalizeClub(context.selectedClubLabel));
  if (context.selectedClubId) allowed.add(normalizeClub(context.selectedClubId));
  if (context.decision?.clubLabel) allowed.add(normalizeClub(context.decision.clubLabel));
  const found = text.match(CLUB_WORD) ?? [];
  const invented = found.filter((name) => {
    const key = normalizeClub(name);
    if (allowed.has(key)) return false;
    for (const item of allowed) {
      if (item.includes(key) || key.includes(item)) return false;
    }
    return allowed.size > 0;
  });
  const families = [...allowed].join(' ');
  for (const word of text.match(GENERIC_CLUB) ?? []) {
    const family = word.toLowerCase().replace(/s$/, '');
    if (families.includes(family)) continue;
    if (allowed.size > 0) invented.push(word);
  }
  return invented;
}

export function replyLeaksSecret(text: string, secrets: readonly (string | undefined)[]): boolean {
  const lower = text.toLowerCase();
  if (/\b(api[_-]?key|secret key|sk-[a-z0-9]{8,})\b/i.test(text)) return true;
  for (const secret of secrets) {
    if (secret && secret.length >= 8 && text.includes(secret)) return true;
  }
  return lower.includes('coopr_install_secret') || lower.includes('caddie_llm_api_key');
}

export function allowedTalkYardages(context: TalkContext): number[] {
  const allowed = new Set<number>();
  addNumber(allowed, context.gpsYards);
  addNumber(allowed, context.frontYards);
  addNumber(allowed, context.backYards);
  addNumber(allowed, context.playsLikeYards);
  addNumber(allowed, context.windYards);
  addNumber(allowed, context.elevationYards);
  addNumber(allowed, context.temperatureYards);
  for (const club of context.clubs) {
    addNumber(allowed, club.carryYards);
    addNumber(allowed, club.totalYards);
  }
  if (context.decision) {
    addNumber(allowed, context.decision.rawYards);
    addNumber(allowed, context.decision.adjustedYards);
  }
  return [...allowed];
}

export function liveReplyIsSafe(line: string, context: TalkContext, transcript: string, secrets: readonly (string | undefined)[]): boolean {
  if (!line.trim()) return false;
  if (replyLeaksSecret(line, secrets)) return false;
  if (ungroundedTalkNumbers(line, allowedTalkNumbers(context, transcript)).length > 0) return false;
  for (const value of yardageClaims(line)) {
    if (!allowedHas(allowedTalkYardages(context), value)) return false;
  }
  if (inventedClubs(line, context).length > 0) return false;
  return true;
}


export interface CsvTeam {
  name: string;
  players: string[];
}

export type CsvTeams = { ok: true; teams: CsvTeam[] } | { ok: false; error: string };

function splitLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else quoted = !quoted;
      continue;
    }
    if (char === ',' && !quoted) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += char ?? '';
  }
  cells.push(current.trim());
  return cells;
}

/**
 * Team name and up to four golfer names. The first golfer is the scorer.
 * A header row is skipped. This is the Jotform export, not a live form connection.
 */
export function parseTeamCsv(text: string): CsvTeams {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length === 0) return { ok: false, error: 'The file has no teams.' };
  const teams: CsvTeam[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const cells = splitLine(lines[index] ?? '').filter((cell, cellIndex) => cell.length > 0 || cellIndex === 0);
    const name = cells[0] ?? '';
    const players = cells.slice(1).map((cell) => cell.trim()).filter(Boolean);
    if (index === 0 && /^team(\s*name)?$/i.test(name)) continue;
    if (!name) return { ok: false, error: `Row ${index + 1} needs a team name.` };
    if (players.length > 4) return { ok: false, error: `${name} has more than 4 golfers.` };
    teams.push({ name, players: players.map((player) => publicPlayerName(player)).filter(Boolean) });
  }
  if (teams.length === 0) return { ok: false, error: 'The file has no teams.' };
  return { ok: true, teams };
}

function headerIndex(headers: string[], pattern: RegExp): number {
  return headers.findIndex((cell) => pattern.test(cell));
}

function isEmail(value: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
}

/** A team name is not an email and not a phone number. Same bar as a contest winner. */
export function teamNameProblem(name: string): string | null {
  if (name.includes('@')) return 'The team name is not an email.';
  const digits = name.replace(/\D/g, '');
  if (digits.length >= 10) return 'The team name is not a phone number.';
  return null;
}

/** Drop handicap notes such as "(hcp 9)" or "(12)" so they never become the public name. */
export function publicPlayerName(value: string): string {
  return value
    .replace(/\((?:[^)]*\b(?:hcp|handicap)\b[^)]*|\s*-?\d+(?:\.\d+)?\s*)\)/gi, ' ')
    .replace(/\b(?:hcp|handicap)\s*-?\d+(?:\.\d+)?\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitNames(value: string): string[] {
  return value.split(/[;|/]|(?:\s+and\s+)|,/i).map((part) => publicPlayerName(part)).filter((part) => part && !isEmail(part) && !/^hcp|handicap/i.test(part));
}

/**
 * Jotform P1–P4 columns, or a Golf Tourney Sheet with Name and one Teammates column.
 * Email and handicap columns are dropped. They never become a name on a board.
 */
export function parseRosterCsv(text: string): CsvTeams {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length === 0) return { ok: false, error: 'The file has no teams.' };
  const headers = splitLine(lines[0] ?? '').map((cell) => cell.trim());
  const p1 = headerIndex(headers, /^(p1|player\s*1)(\s*name)?$/i);
  const teammates = headerIndex(headers, /^teammates?$/i);
  const nameCol = headerIndex(headers, /^(team(\s*name)?|name)$/i);
  if (p1 >= 0 && nameCol >= 0) {
    const seats = [1, 2, 3, 4].map((seat) => headerIndex(headers, new RegExp(`^(p${seat}|player\\s*${seat})(\\s*name)?$`, 'i')));
    const teams: CsvTeam[] = [];
    for (let index = 1; index < lines.length; index += 1) {
      const cells = splitLine(lines[index] ?? '');
      const name = (cells[nameCol] ?? '').trim();
      if (!name) continue;
      const players = seats.flatMap((seat) => {
        if (seat < 0) return [];
        const value = publicPlayerName((cells[seat] ?? '').trim());
        if (!value || isEmail(value)) return [];
        return [value];
      });
      teams.push({ name, players: players.slice(0, 4) });
    }
    if (teams.length === 0) return { ok: false, error: 'The file has no teams.' };
    return { ok: true, teams };
  }
  if (teammates >= 0 && nameCol >= 0) {
    const teams: CsvTeam[] = [];
    for (let index = 1; index < lines.length; index += 1) {
      const cells = splitLine(lines[index] ?? '');
      const name = publicPlayerName((cells[nameCol] ?? '').trim());
      if (!name || isEmail(name)) continue;
      const mates = splitNames(cells[teammates] ?? '');
      const players = [name, ...mates].filter((player, playerIndex, all) => player && all.indexOf(player) === playerIndex).slice(0, 4);
      if (players.length < 1) continue;
      teams.push({ name, players });
    }
    if (teams.length === 0) return { ok: false, error: 'The file has no teams.' };
    return { ok: true, teams };
  }
  return parseTeamCsv(text);
}

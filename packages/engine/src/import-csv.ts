import type { DistanceMetric } from '@coopr/domain';

/** Paired first-landing measurement. Positive side is right of the intended line. */
export interface CarryLanding {
  sideYds: number;
  intendedCarryYds: number;
}

/** CSV and restored v1 records use the same bounds. Never coerce blanks to zero. */
export function carryLandingOf(carry: number | null, value: unknown): CarryLanding | undefined {
  if (carry == null || !Number.isFinite(carry) || carry <= 0 || carry > 500 ||
      !value || typeof value !== 'object' || Array.isArray(value)) return;
  const { sideYds, intendedCarryYds } = value as Partial<CarryLanding>;
  if (typeof sideYds !== 'number' || !Number.isFinite(sideYds) || Math.abs(sideYds) > 150 ||
      typeof intendedCarryYds !== 'number' || !Number.isFinite(intendedCarryYds) ||
      intendedCarryYds <= 0 || intendedCarryYds > 500) return;
  return { sideYds, intendedCarryYds };
}

export interface ImportedSimShot {
  /** A positive Shot ordinal distinguishes equal measurements within this table only. */
  shotNumber?: number;
  carryLanding?: CarryLanding;
  clubLabel: string;
  carry: number | null;
  total: number | null;
  lateralMiss: 'left' | 'right' | 'none';
  environment: 'simulator';
  swingMode: 'unknown';
  note: string;
}

export interface CsvImportResult {
  shots: ImportedSimShot[];
  warnings: string[];
  error: string | null;
}

const CLUB_HEADERS = new Set(['club', 'club name', 'club type']);
const CARRY_HEADERS = new Set(['carry', 'carry distance', 'carry flat', 'carry flat distance']);
const TOTAL_HEADERS = new Set(['total', 'total distance', 'total flat', 'total flat distance']);
const SIDE_HEADERS = new Set(['side', 'side distance', 'offline']);

function headerName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)/g, '')
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function headerUnit(raw: string): 'yd' | 'm' | null {
  const text = raw.toLowerCase();
  if (/\[m\]|\(m\)|\bmeters?\b|\bmetres?\b/.test(text)) return 'm';
  if (/\[yds?\]|\(yds?\)|\byards?\b/.test(text)) return 'yd';
  return null;
}

function parseRows(text: string, delimiter = ',') {
  const rows: string[][] = [];
  let cell = '';
  let row: string[] = [];
  // Keep malformed quotes local to their field. Never join numeric fragments.
  let quoted = false;
  let closed = false;
  const malformed = new Set<string[]>();
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];
    if (quoted && char === '"' && next === '"') {
      cell += '"';
      index += 1;
      continue;
    }
    if (char === '"') {
      if (quoted) {
        quoted = false;
        closed = true;
      } else if (!closed && cell === '') {
        quoted = true;
      } else {
        malformed.add(row);
        cell += char;
      }
      continue;
    }
    if (closed && char !== delimiter && char !== '\n') {
      malformed.add(row);
      cell += '"';
      closed = false;
    }
    if (!quoted && char === delimiter) {
      closed = false;
      row.push(cell);
      cell = '';
      continue;
    }
    if (!quoted && char === '\n') {
      closed = false;
      row.push(cell);
      if (row.some((item) => item.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
      continue;
    }
    cell += char ?? '';
  }
  row.push(cell);
  if (row.some((item) => item.trim() !== '')) rows.push(row);
  return { rows, quoted, malformed };
}

function toYards(raw: string, unit: 'yd' | 'm' | null): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return null;
  return unit === 'm' ? value / 0.9144 : value;
}

/**
 * Reads a TrackMan TPS-style CSV, or any file with Club plus Carry and/or Total.
 * Missing distances stay null. Carry is never copied into total.
 * A header without a unit is stored as yards and warned.
 */
export function parseSimulatorCsv(text: string): CsvImportResult {
  const { rows } = parseRows(text.trim());
  const header = rows[0];
  if (!header || rows.length < 2) {
    return { shots: [], warnings: [], error: 'The CSV needs a header row and at least one shot.' };
  }
  const names = header.map(headerName);
  const clubIndex = names.findIndex((name) => CLUB_HEADERS.has(name));
  const carryIndex = names.findIndex((name) => CARRY_HEADERS.has(name));
  const totalIndex = names.findIndex((name) => TOTAL_HEADERS.has(name));
  const sideIndex = names.findIndex((name) => SIDE_HEADERS.has(name));
  if (clubIndex < 0 || (carryIndex < 0 && totalIndex < 0)) {
    return {
      shots: [],
      warnings: [],
      error: `This CSV needs a Club column and a Carry or Total column. Found: ${header.join(', ')}.`,
    };
  }
  const carryUnit = carryIndex >= 0 ? headerUnit(header[carryIndex] ?? '') : null;
  const totalUnit = totalIndex >= 0 ? headerUnit(header[totalIndex] ?? '') : null;
  const warnings: string[] = [];
  if ((carryIndex >= 0 && carryUnit == null) || (totalIndex >= 0 && totalUnit == null)) {
    warnings.push('No unit on a distance header. Those numbers are stored as yards. Do not import a meter file this way.');
  }
  if (carryUnit === 'm' || totalUnit === 'm') {
    warnings.push('A meter column was converted to yards for storage. Carry and total were not copied into each other.');
  }
  if (sideIndex >= 0) warnings.push('Positive Side is stored as right. Confirm that matches this TrackMan export.');

  const shots: ImportedSimShot[] = [];
  let skipped = 0;
  for (const row of rows.slice(1)) {
    const clubLabel = (row[clubIndex] ?? '').trim();
    const carry = carryIndex >= 0 ? toYards(row[carryIndex] ?? '', carryUnit) : null;
    const total = totalIndex >= 0 ? toYards(row[totalIndex] ?? '', totalUnit) : null;
    if (!clubLabel || (carry == null && total == null)) {
      skipped += 1;
      continue;
    }
    if ((carryIndex >= 0 && (row[carryIndex] ?? '').trim() !== '' && carry == null) || (totalIndex >= 0 && (row[totalIndex] ?? '').trim() !== '' && total == null)) {
      skipped += 1;
      continue;
    }
    const sideRaw = sideIndex >= 0 ? (row[sideIndex] ?? '').trim() : '';
    const side = sideRaw === '' ? null : Number(sideRaw);
    const lateralMiss = side == null || !Number.isFinite(side) || Math.abs(side) <= 2 ? 'none' : side > 0 ? 'right' : 'left';
    shots.push(simShot(clubLabel, carry, total, lateralMiss));
  }
  if (skipped > 0) warnings.push(`${skipped} row${skipped === 1 ? '' : 's'} skipped because the club or both distances were blank or not a number.`);
  if (shots.length === 0) {
    return { shots, warnings, error: 'No shot rows could be read.' };
  }
  return { shots, warnings, error: null };
}

export function importedMetrics(shot: ImportedSimShot): DistanceMetric[] {
  const metrics: DistanceMetric[] = [];
  if (shot.carry != null) metrics.push('carry');
  if (shot.total != null) metrics.push('total');
  return metrics;
}

function simShot(
  clubLabel: string, carry: number | null, total: number | null,
  lateralMiss: ImportedSimShot['lateralMiss'],
): ImportedSimShot {
  const noteParts = ['TrackMan-style CSV on this device.'];
  if (carry == null) noteParts.push('Carry was blank and stays unknown.');
  if (total == null) noteParts.push('Total was blank and stays unknown.');
  return {
    clubLabel,
    carry,
    total,
    lateralMiss,
    environment: 'simulator',
    swingMode: 'unknown',
    note: noteParts.join(' '),
  };
}

export interface TrackManPreview extends CsvImportResult {
  needsUnit: boolean;
  /** All ignored data rows, including duplicates. */
  skipped: number;
  duplicates: number;
}

type Unit = 'yd' | 'm';

function unitOf(cell: string): Unit | undefined {
  const token = cell.trim().toLowerCase().replace(/[[\]()]/g, '').trim();
  if (/^(m|metres?|meters?)$/.test(token)) return 'm';
  if (/^(yds?|yards?)$/.test(token)) return 'yd';
  return undefined;
}

function columnName(cell: string): string {
  return headerName(cell.replace(/\s+(yds?|yards?|m|metres?|meters?)$/i, ''));
}

function distance(raw: string, unit: Unit | undefined): number | null {
  if (!raw) return null;
  if (!unit || !/^\d+(?:[.,]\d+)?$/.test(raw)) return NaN;
  const yards = toYards(raw.replace(',', '.'), unit);
  return yards != null && yards > 0 && yards <= 500 ? yards : NaN;
}

// Opt-in columns only. Generic Side/Offline may include roll or use a different sign.
// Unlike the distance preview, this path requires explicit units on every axis.
function landingReader(header: string[], names: string[], unitsRow: string[] | undefined, carry: number) {
  const side = names.indexOf('carry side');
  const target = names.indexOf('intended carry');
  if (carry < 0 || side < 0 || target < 0 || names.some(name => SIDE_HEADERS.has(name)) ||
      names.filter(name => CLUB_HEADERS.has(name)).length !== 1 ||
      names.filter(name => name === 'carry side').length !== 1 ||
      names.filter(name => name === 'intended carry').length !== 1) return;
  function explicitUnit(i: number, prefix: RegExp) {
    const label = header[i]?.trim();
    if (!label || !prefix.test(label)) return;
    const suffix = label.replace(prefix, '').trim();
    const below = unitsRow?.[i]?.trim() ?? '';
    const parse = (s: string) => /^(?:[a-z]+|\[[a-z]+\]|\([a-z]+\))$/i.test(s) ? unitOf(s) : undefined;
    const a = parse(suffix), b = parse(below);
    if ((suffix && !a) || (below && !b) || (a && b && a !== b)) return;
    return a ?? b;
  }
  const lateralUnit = explicitUnit(side, /^carry side \(\+right\)/i);
  const targetUnit = explicitUnit(target, /^intended carry\b/i);
  if (!lateralUnit || !targetUnit || !explicitUnit(carry, /^carry(?: distance)?\b/i)) return;
  return (row: string[], c: number | null) => {
    const raw = row[side]!;
    if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(raw)) return;
    return carryLandingOf(c, {
      sideYds: toYards(raw.replace(',', '.'), lateralUnit),
      intendedCarryYds: distance(row[target]!, targetUnit),
    });
  };
}

const SUMMARY = /\b(avg|average|mean|median|std|stdev|standard deviation|consistency|summary|subtotal|totals?)\b|^(min|max|minimum|maximum)$/i;

/** Local review only. Explicit units always override the user's fallback for unlabeled columns. */
export function previewTrackManCsv(text: string, fallbackUnit?: Unit): TrackManPreview {
  const result: TrackManPreview = {
    shots: [], warnings: [], error: null, needsUnit: false, skipped: 0, duplicates: 0,
  };
  const fail = (error: string): TrackManPreview => ({ ...result, shots: [], error });
  if (text.length > 1_000_000 || text.includes('\0')) return fail('Use a smaller, plain-text shot export.');
  // Locate the table after optional report metadata. Preserve tabs and trailing blank cells.
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n', 10_003);
  if (lines.length > 10_002) return fail('Split this export into smaller tables of up to 10,000 shots.');
  const start = lines.findIndex(line => /\bclub\b/i.test(line) && /\b(carry|total)\b/i.test(line) && /[,;\t]/.test(line));
  if (start < 0) return fail('Choose a shot table with Club and Carry or Total. A scorecard alone has no club distances.');
  const headerLine = lines[start]!;
  const delimiter = headerLine.includes('\t') ? '\t' : headerLine.includes(';') ? ';' : ',';
  const { rows, quoted, malformed } = parseRows(lines.slice(start).join('\n'), delimiter);
  if (quoted) return fail('An unfinished quoted field was found. Export the table again.');
  const header = rows.shift() ?? [];
  if (malformed.has(header)) return fail('Invalid quoting in the header. Check the column names and units.');
  const names = header.map(columnName);
  const club = [...CLUB_HEADERS].map(name => names.indexOf(name)).find(index => index >= 0) ?? -1;
  const carry = names.findIndex(name => CARRY_HEADERS.has(name));
  const total = names.findIndex(name => TOTAL_HEADERS.has(name));
  const side = names.findIndex(name => SIDE_HEADERS.has(name));
  if (club < 0 || (carry < 0 && total < 0)) return fail('Choose a shot table with Club and Carry or Total.');
  if ([CARRY_HEADERS, TOTAL_HEADERS].some(set => names.filter(name => set.has(name)).length > 1)) {
    return fail('Keep just one Carry and one Total column to avoid mixing measurements.');
  }
  const columns = [carry, total].filter(i => i >= 0);
  const first = rows[0] ?? [];
  const optional = names.flatMap((name, i) => ['carry side', 'intended carry'].includes(name) ? [i] : []);
  // A units line may describe only the two optional axes. Never eat a shot with
  // a real distance just because an optional cell looks like a unit.
  const unitToken = (v: string) => !!unitOf(v) || /^(ft|feet|cm|km)$/i.test(v.trim());
  const unitsLine = (r: string[]) => columns.some(i => unitToken(r[i] ?? '')) ||
    (!columns.some(i => r[i]?.trim()) && optional.some(i => unitToken(r[i] ?? '') ||
      (!r[club]?.trim() && !!r[i]?.trim() && !/^[+-]?\d/.test(r[i]!.trim()))));
  const unitsRow = unitsLine(first) ? rows.shift() : undefined;
  if (unitsRow && (malformed.has(unitsRow) || unitsRow.length > header.length))
    return fail('Invalid units row. Check quoting and column alignment.');
  if (rows.some(unitsLine)) return fail('Conflicting unit rows. Use one units row directly below the header.');
  if (rows.some(row => columns.some(i => {
    const name = columnName(row[i] ?? '');
    return CARRY_HEADERS.has(name) || TOTAL_HEADERS.has(name);
  }))) return fail('Import one shot table at a time so units stay consistent.');
  const units = new Map<number, Unit>();
  for (const i of columns) {
    const suffix = header[i]!.match(/(?:\[[^\]]*\]|\([^)]*\)|\b(?:yds?|yards?|m|meters?|metres?))\s*$/i)?.[0];
    if (suffix && headerUnit(header[i]!.slice(0, header[i]!.lastIndexOf(suffix)))) {
      return fail('Multiple distance units on one column. Keep one unit per distance.');
    }
    const fromHeader = unitOf(suffix ?? '');
    const below = unitsRow?.[i]?.trim();
    const fromRow = !below || /^(?:[a-z]+|\[[a-z]+\]|\([a-z]+\))$/i.test(below) ? unitOf(below ?? '') : undefined;
    if ((suffix && !fromHeader) || (below && !fromRow) || (fromHeader && fromRow && fromHeader !== fromRow)) {
      return fail('Conflicting or unsupported distance units. Use yards or meters.');
    }
    const unit = fromHeader ?? fromRow ?? fallbackUnit;
    if (unit) units.set(i, unit);
    else if (rows.some(row => row[i]?.trim())) result.needsUnit = true;
  }
  if (result.needsUnit) return fail('Select yards or meters for distances without a unit.');
  if ([...units.values()].includes('m')) result.warnings.push('Meters converted to yards.');
  if (side >= 0) result.warnings.push('Positive Side is read as right. Check this matches your export.');
  const sideUnit = unitOf(unitsRow?.[side] ?? '') ?? headerUnit(header[side] ?? '') ?? fallbackUnit ?? 'yd';
  const landing = landingReader(header, names, unitsRow, carry);
  const shotIndex = names.indexOf('shot');
  const seen = new Set<string>();
  let withheld = 0;
  for (const raw of rows) {
    const row = raw.map(cell => cell.trim());
    const label = row[club] ?? '';
    const c = distance(row[carry] ?? '', units.get(carry));
    const t = distance(row[total] ?? '', units.get(total));
    if (row.length !== header.length || !label || label.length > 80 || /^[=+@-]|[\x00-\x1f]/.test(label)
      || row.some(cell => SUMMARY.test(cell)) || (c == null && t == null) || Number.isNaN(c) || Number.isNaN(t)) {
      result.skipped++;
      continue;
    }
    // Distinct shot numbers/timestamps preserve legitimate equal distances.
    const key = JSON.stringify(row);
    if (seen.has(key)) {
      result.duplicates++;
      result.skipped++;
      continue;
    }
    seen.add(key);
    const offset = toYards(row[side]?.replace(',', '.') ?? '', sideUnit) ?? NaN;
    const miss = !Number.isFinite(offset) || Math.abs(offset) <= 2 || Math.abs(offset) > 150
      ? 'none' : offset > 0 ? 'right' : 'left';
    const shot = simShot(label, c, t, miss);
    const ordinal = row[shotIndex] ?? '';
    if (shotIndex >= 0 && names.lastIndexOf('shot') === shotIndex && /^\d+$/.test(ordinal)
        && Number.isSafeInteger(+ordinal) && +ordinal > 0) shot.shotNumber = +ordinal;
    const pair = malformed.has(raw) ? undefined : landing?.(row, c);
    if (!pair && optional.length) withheld++;
    if (pair) shot.carryLanding = pair;
    result.shots.push(shot);
  }
  if (withheld) result.warnings.push(
    `${withheld} distance ${withheld === 1 ? 'row' : 'rows'} kept without dispersion. Missing or invalid measurements, quotes or units. Check Carry, Carry Side (+right) and Intended Carry in yd or m.`,
  );
  if (result.skipped) result.warnings.push(`Skipped ${result.skipped} rows including ${result.duplicates} exact duplicates.`);
  return result.shots.length ? result : fail('No valid individual shots. Check club names and distances (up to 500 yards).');
}

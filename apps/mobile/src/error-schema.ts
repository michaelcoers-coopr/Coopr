/** Shared crash-report shape. No location, names, emails, Ask text, photos, or secrets. */

export const ERROR_REPORT_VERSION = 1;
export const MAX_ERROR_BODY_BYTES = 32 * 1024;
export const MAX_ERROR_BATCH = 8;
export const MAX_ERROR_QUEUE = 40;
export const MAX_ERROR_MESSAGE = 400;
export const MAX_ERROR_STACK = 3500;
export const MAX_ERROR_SCREEN = 80;
export const MAX_ERROR_VERSION = 32;
export const MAX_ERROR_BUILD = 32;
export const MAX_INSTALL_ID = 64;
export const ERROR_KINDS = ['boundary', 'js', 'rejection'] as const;

export type ErrorKind = (typeof ERROR_KINDS)[number];

export interface ErrorReport {
  v: typeof ERROR_REPORT_VERSION;
  installId: string;
  version: string;
  build: string;
  screen: string;
  kind: ErrorKind;
  message: string;
  stack: string;
  at: string;
}

export const ERROR_REPORT_KEYS = [
  'v',
  'installId',
  'version',
  'build',
  'screen',
  'kind',
  'message',
  'stack',
  'at',
] as const;

const FORBIDDEN_KEY = /^(lat|lon|latitude|longitude|location|email|name|displayName|transcript|photo|image|imageBase64|token|password|secret|authorization|cookie)$/i;

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const BEARER = /\b(bearer\s+)[A-Za-z0-9._\-+=\/]+/gi;
const COORD_PAIR = /\b-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}\b/g;
const COORD_SPACE = /\b-?\d{1,3}\.\d{3,}\s+-?\d{1,3}\.\d{3,}\b/g;
const COORD_LABELLED =
  /\b(?:lat(?:itude)?|lon(?:gitude)?|lng)\s*[:=]?\s*-?\d{1,3}(?:\.\d+)?\b/gi;
const COORD_DMS =
  /\b\d{1,3}\s*[°º]\s*\d{1,2}\s*['′]\s*(?:\d{1,2}(?:\.\d+)?\s*["″]\s*)?[NSEW]\b/gi;
const DATA_URL = /data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+/gi;
const LONG_BASE64 = /\b[A-Za-z0-9+/]{40,}={0,2}/g;
const LONG_HEX = /\b(?:0x)?[A-Fa-f0-9]{32,}\b/g;
const OPENAI_KEY = /\bsk-[A-Za-z0-9_-]{8,}\b/g;
const KEY_VALUE =
  /\b(?:api[_-]?key|access[_-]?token|auth[_-]?token|token|secret|password|passwd|pwd)\s*[=:]\s*['"]?[^\s'"]+/gi;
const PHONE =
  /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b/g;

export function scrubErrorText(value: string, max: number): string {
  const cleaned = value
    .replace(EMAIL, '[redacted]')
    .replace(BEARER, '$1[redacted]')
    .replace(OPENAI_KEY, '[redacted]')
    .replace(KEY_VALUE, '[redacted]')
    .replace(DATA_URL, '[redacted]')
    .replace(LONG_HEX, '[redacted]')
    .replace(LONG_BASE64, '[redacted]')
    .replace(PHONE, '[redacted]')
    .replace(COORD_DMS, '[redacted]')
    .replace(COORD_LABELLED, '[redacted]')
    .replace(COORD_PAIR, '[redacted]')
    .replace(COORD_SPACE, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= max) return cleaned;
  return cleaned.slice(0, max).trim();
}

export function isErrorKind(value: unknown): value is ErrorKind {
  return value === 'boundary' || value === 'js' || value === 'rejection';
}

function textField(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return scrubErrorText(trimmed, max);
}

function isoTime(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 40) return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

function installIdOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^[A-Za-z0-9-]{8,64}$/.test(trimmed)) return null;
  return trimmed;
}

/** Drop unknown keys. Reject a payload that tries to send a forbidden field. */
export function parseErrorReport(input: unknown): ErrorReport | { error: string } {
  if (typeof input !== 'object' || input == null || Array.isArray(input)) {
    return { error: 'Each report must be an object.' };
  }
  const row = input as Record<string, unknown>;
  for (const key of Object.keys(row)) {
    if (FORBIDDEN_KEY.test(key)) return { error: 'The report included a field that is not collected.' };
    if (!(ERROR_REPORT_KEYS as readonly string[]).includes(key)) {
      return { error: 'The report included a field that is not collected.' };
    }
  }
  if (row.v !== ERROR_REPORT_VERSION) return { error: 'The report version is not supported.' };
  const installId = installIdOf(row.installId);
  const version = textField(row.version, MAX_ERROR_VERSION);
  const build = textField(row.build, MAX_ERROR_BUILD);
  const screen = textField(row.screen, MAX_ERROR_SCREEN);
  const message = textField(row.message, MAX_ERROR_MESSAGE);
  const stack = typeof row.stack === 'string' ? scrubErrorText(row.stack, MAX_ERROR_STACK) : '';
  const at = isoTime(row.at);
  if (!installId || !version || !build || !screen || !message || !at || !isErrorKind(row.kind)) {
    return { error: 'The report was missing a required field.' };
  }
  return {
    v: ERROR_REPORT_VERSION,
    installId,
    version,
    build,
    screen,
    kind: row.kind,
    message,
    stack,
    at,
  };
}

export function parseErrorBatch(input: unknown): ErrorReport[] | { error: string } {
  if (typeof input !== 'object' || input == null || Array.isArray(input)) {
    return { error: 'POST a JSON object with a reports list.' };
  }
  const body = input as Record<string, unknown>;
  for (const key of Object.keys(body)) {
    if (key !== 'reports') return { error: 'The report included a field that is not collected.' };
    if (FORBIDDEN_KEY.test(key)) return { error: 'The report included a field that is not collected.' };
  }
  if (!Array.isArray(body.reports)) return { error: 'POST a JSON object with a reports list.' };
  if (body.reports.length === 0) return { error: 'The reports list was empty.' };
  if (body.reports.length > MAX_ERROR_BATCH) return { error: 'The batch is larger than 8 reports.' };
  const reports: ErrorReport[] = [];
  for (const item of body.reports) {
    const parsed = parseErrorReport(item);
    if ('error' in parsed) return parsed;
    reports.push(parsed);
  }
  return reports;
}

export function reportHasForbiddenField(report: ErrorReport): boolean {
  return Object.keys(report).some((key) => FORBIDDEN_KEY.test(key));
}

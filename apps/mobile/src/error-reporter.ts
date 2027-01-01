import {
  ERROR_REPORT_VERSION,
  MAX_ERROR_BATCH,
  MAX_ERROR_BODY_BYTES,
  MAX_ERROR_QUEUE,
  parseErrorReport,
  scrubErrorText,
  MAX_ERROR_MESSAGE,
  MAX_ERROR_STACK,
  type ErrorKind,
  type ErrorReport,
} from './error-schema';
import { errorReportUrl } from './error-origin';
import { readErrorFacts, type ErrorFacts } from './error-facts';
import { errorStorage, type ErrorStorage } from './error-store';

export const INSTALL_KEY = 'coopr.errors.install.v1';
export const QUEUE_KEY = 'coopr.errors.queue.v1';
export const RECENT_KEY = 'coopr.errors.recent.v1';
export const CLIENT_SEND_GAP_MS = 10_000;
export const CLIENT_SENDS_PER_MINUTE = 6;
export const RECENT_LIMIT = 20;

export interface ReporterClock {
  now(): number;
}

export interface ReporterDeps {
  storage?: ErrorStorage;
  fetchImpl?: typeof fetch;
  origin?: string | null;
  facts?: () => ErrorFacts;
  clock?: ReporterClock;
  randomId?: () => string;
}

const defaultClock: ReporterClock = { now: () => Date.now() };

let sendTimes: number[] = [];
let lastSendAt = 0;
let flushing = false;

function storeOf(deps?: ReporterDeps): ErrorStorage {
  return deps?.storage ?? errorStorage();
}

function readJson<T>(store: ErrorStorage, key: string): T | null {
  const raw = store.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(store: ErrorStorage, key: string, value: unknown): void {
  store.setItem(key, JSON.stringify(value));
}

function newInstallId(deps?: ReporterDeps): string {
  if (deps?.randomId) return deps.randomId();
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function installId(deps?: ReporterDeps): string {
  const store = storeOf(deps);
  const saved = store.getItem(INSTALL_KEY)?.trim() ?? '';
  if (/^[A-Za-z0-9-]{8,64}$/.test(saved)) return saved;
  const next = newInstallId(deps);
  store.setItem(INSTALL_KEY, next);
  return next;
}

function asReports(value: unknown): ErrorReport[] {
  if (!Array.isArray(value)) return [];
  const reports: ErrorReport[] = [];
  for (const item of value) {
    const parsed = parseErrorReport(item);
    if (!('error' in parsed)) reports.push(parsed);
  }
  return reports;
}

export function readErrorQueue(deps?: ReporterDeps): ErrorReport[] {
  return asReports(readJson(storeOf(deps), QUEUE_KEY));
}

export function readRecentErrors(deps?: ReporterDeps): ErrorReport[] {
  return asReports(readJson(storeOf(deps), RECENT_KEY));
}

function writeQueue(store: ErrorStorage, reports: ErrorReport[]): void {
  writeJson(store, QUEUE_KEY, reports.slice(-MAX_ERROR_QUEUE));
}

function rememberRecent(store: ErrorStorage, report: ErrorReport): void {
  const recent = asReports(readJson(store, RECENT_KEY));
  writeJson(store, RECENT_KEY, [...recent, report].slice(-RECENT_LIMIT));
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message || error.name || 'Unknown error';
  if (typeof error === 'string') return error;
  return 'Unknown error';
}

function stackOf(error: unknown): string {
  if (error instanceof Error && typeof error.stack === 'string') return error.stack;
  return '';
}

export function buildErrorReport(
  error: unknown,
  kind: ErrorKind,
  deps?: ReporterDeps,
): ErrorReport {
  const facts = (deps?.facts ?? readErrorFacts)();
  const at = new Date((deps?.clock ?? defaultClock).now()).toISOString();
  const draft: ErrorReport = {
    v: ERROR_REPORT_VERSION,
    installId: installId(deps),
    version: facts.version,
    build: facts.build,
    screen: facts.screen,
    kind,
    message: scrubErrorText(messageOf(error) || 'Unknown error', MAX_ERROR_MESSAGE) || 'Unknown error',
    stack: scrubErrorText(stackOf(error), MAX_ERROR_STACK),
    at,
  };
  const parsed = parseErrorReport(draft);
  if ('error' in parsed) {
    return {
      ...draft,
      message: 'Unknown error',
      stack: '',
      screen: 'Home',
      version: '2.0.1',
      build: 'not reported',
    };
  }
  return parsed;
}

function allowClientSend(now: number): boolean {
  sendTimes = sendTimes.filter((at) => now - at < 60_000);
  if (lastSendAt > 0 && now - lastSendAt < CLIENT_SEND_GAP_MS) return false;
  if (sendTimes.length >= CLIENT_SENDS_PER_MINUTE) return false;
  return true;
}

function markSend(now: number): void {
  lastSendAt = now;
  sendTimes.push(now);
}

export function enqueueError(error: unknown, kind: ErrorKind, deps?: ReporterDeps): ErrorReport {
  const store = storeOf(deps);
  const report = buildErrorReport(error, kind, deps);
  const queue = readErrorQueue(deps);
  writeQueue(store, [...queue, report]);
  rememberRecent(store, report);
  return report;
}

export async function flushErrorQueue(deps?: ReporterDeps): Promise<{ sent: number; kept: number }> {
  if (flushing) return { sent: 0, kept: readErrorQueue(deps).length };
  const origin = deps && 'origin' in deps ? deps.origin ?? null : errorReportUrl();
  const queue = readErrorQueue(deps);
  if (origin == null || queue.length === 0) return { sent: 0, kept: queue.length };
  const now = (deps?.clock ?? defaultClock).now();
  if (!allowClientSend(now)) return { sent: 0, kept: queue.length };
  const batch = queue.slice(0, MAX_ERROR_BATCH);
  const body = JSON.stringify({ reports: batch });
  if (body.length > MAX_ERROR_BODY_BYTES) {
    writeQueue(storeOf(deps), queue.slice(1));
    return { sent: 0, kept: readErrorQueue(deps).length };
  }
  flushing = true;
  markSend(now);
  try {
    const fetchImpl = deps?.fetchImpl ?? fetch;
    const response = await fetchImpl(`${origin}/v1/errors`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
    if (!response.ok) return { sent: 0, kept: queue.length };
    writeQueue(storeOf(deps), queue.slice(batch.length));
    return { sent: batch.length, kept: readErrorQueue(deps).length };
  } catch {
    return { sent: 0, kept: queue.length };
  } finally {
    flushing = false;
  }
}

export async function reportCaughtError(error: unknown, kind: ErrorKind, deps?: ReporterDeps): Promise<ErrorReport> {
  const report = enqueueError(error, kind, deps);
  await flushErrorQueue(deps);
  return report;
}

export function resetReporterForTests(): void {
  sendTimes = [];
  lastSendAt = 0;
  flushing = false;
}

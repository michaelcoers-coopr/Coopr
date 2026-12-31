import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CLIENT_SEND_GAP_MS,
  QUEUE_KEY,
  enqueueError,
  flushErrorQueue,
  installId,
  readErrorQueue,
  readRecentErrors,
  reportCaughtError,
  resetReporterForTests,
} from '../src/error-reporter';
import { MAX_ERROR_MESSAGE, parseErrorBatch, parseErrorReport, scrubErrorText } from '../src/error-schema';
import { resetErrorMemoryForTests, type ErrorStorage } from '../src/error-store';

vi.mock('expo-constants', () => ({
  default: {
    expoConfig: { version: '2.0.1' },
    nativeAppVersion: '2.0.1',
    nativeBuildVersion: '14',
    platform: { ios: { buildNumber: '14' } },
  },
}));

function memoryStore(): ErrorStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

const facts = () => ({ version: '2.0.1', build: '14', screen: 'cedars/play' });

beforeEach(() => {
  resetReporterForTests();
  resetErrorMemoryForTests();
});

afterEach(() => {
  resetReporterForTests();
});

describe('crash reporter queue, caps, and fields', () => {
  it('keeps a random install id and queues a report while offline', async () => {
    const storage = memoryStore();
    const fetchImpl = vi.fn(async () => {
      throw new Error('offline');
    });
    const deps = { storage, fetchImpl, origin: 'https://caddie.example', facts, randomId: () => 'install-aaaa-bbbb' };
    const first = installId(deps);
    expect(first).toBe('install-aaaa-bbbb');
    expect(installId(deps)).toBe(first);
    await reportCaughtError(new Error('board failed'), 'js', deps);
    const queued = readErrorQueue(deps);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      installId: first,
      version: '2.0.1',
      build: '14',
      screen: 'cedars/play',
      kind: 'js',
      message: 'board failed',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(storage.getItem(QUEUE_KEY)).toContain('board failed');
  });

  it('sends a later batch after the phone is online and drops the sent rows', async () => {
    const storage = memoryStore();
    let online = false;
    const fetchImpl = vi.fn(async () => {
      if (!online) throw new Error('offline');
      return new Response(JSON.stringify({ ok: true }), { status: 202 });
    });
    let now = 1_000;
    const deps = {
      storage,
      fetchImpl,
      origin: 'https://caddie.example',
      facts,
      randomId: () => 'install-cccc-dddd',
      clock: { now: () => now },
    };
    await reportCaughtError(new Error('first'), 'rejection', deps);
    expect(readErrorQueue(deps)).toHaveLength(1);
    online = true;
    now += CLIENT_SEND_GAP_MS;
    const flushed = await flushErrorQueue(deps);
    expect(flushed).toEqual({ sent: 1, kept: 0 });
    expect(readErrorQueue(deps)).toHaveLength(0);
    const init = fetchImpl.mock.calls.at(-1)?.[1] as { body?: string } | undefined;
    const body = JSON.parse(String(init?.body ?? '{}')) as { reports?: Record<string, unknown>[] };
    expect(Object.keys(body.reports?.[0] ?? {}).sort()).toEqual(
      ['at', 'build', 'installId', 'kind', 'message', 'screen', 'stack', 'v', 'version'].sort(),
    );
  });

  it('caps the queue, message, and stack, and never stores PII fields', () => {
    const storage = memoryStore();
    const deps = { storage, origin: null, facts, randomId: () => 'install-eeee-ffff' };
    for (let i = 0; i < 45; i += 1) enqueueError(new Error(`fail ${i} ${'x'.repeat(500)}`), 'boundary', deps);
    const queued = readErrorQueue(deps);
    expect(queued.length).toBe(40);
    expect(queued[0]?.message.length).toBeLessThanOrEqual(400);
    const dirty = enqueueError(
      new Error('Ask transcript what club for Pat at 47.3226,-122.2023 email pat@example.com Bearer abc.def'),
      'js',
      deps,
    );
    expect(dirty.message).not.toContain('pat@example.com');
    expect(dirty.message).not.toContain('47.3226');
    expect(dirty.message).not.toContain('abc.def');
    expect(dirty).not.toHaveProperty('email');
    expect(dirty).not.toHaveProperty('lat');
    expect(dirty).not.toHaveProperty('transcript');
    expect(dirty).not.toHaveProperty('location');
    expect(JSON.stringify(dirty)).not.toMatch(/latitude|longitude|displayName|imageBase64/);
    expect(readRecentErrors(deps).length).toBeLessThanOrEqual(20);
  });

  it('does not post when no caddie origin is set', async () => {
    const fetchImpl = vi.fn();
    const deps = { storage: memoryStore(), fetchImpl, origin: null, facts, randomId: () => 'install-gggg-hhhh' };
    await reportCaughtError(new Error('kept locally'), 'js', deps);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(readErrorQueue(deps)).toHaveLength(1);
  });

  it('rejects unknown or forbidden report fields', () => {
    expect(parseErrorReport({ v: 1, installId: 'install-iiii-jjjj', version: '2.0.1', build: '14', screen: 'Home', kind: 'js', message: 'x', stack: '', at: '2026-12-31T00:00:00.000Z', email: 'a@b.c' })).toEqual({
      error: 'The report included a field that is not collected.',
    });
    expect(parseErrorBatch({ reports: [], extra: true })).toEqual({ error: 'The report included a field that is not collected.' });
    expect(scrubErrorText('hello pat@example.com', 400)).toBe('hello [redacted]');
  });

  it('scrubs phone numbers, secrets, and extra coordinate formats', () => {
    expect(scrubErrorText('call 206-555-0148 now', 400)).toBe('call [redacted] now');
    expect(scrubErrorText('call (206) 555-0148 now', 400)).toBe('call [redacted] now');
    expect(scrubErrorText('key sk-proj-abc123XYZ', 400)).toBe('key [redacted]');
    expect(scrubErrorText('digest aa11bb22cc33dd44ee55ff6677889900', 400)).toBe('digest [redacted]');
    expect(scrubErrorText('blob abcdefghijklmnopqrstuvwxyz0123456789ABCD==', 400)).toBe('blob [redacted]');
    expect(scrubErrorText('password=hunter2 token: abc123 secret=xyz', 400)).toBe('[redacted] [redacted] [redacted]');
    expect(scrubErrorText('api_key=live-secret', 400)).toBe('[redacted]');
    expect(scrubErrorText('lat=47.3226 lng=-122.2023', 400)).toBe('[redacted] [redacted]');
    expect(scrubErrorText('at 47.3226 -122.2023', 400)).toBe('at [redacted]');
    expect(scrubErrorText('fix 47°19\'21.4"N 122°12\'08.3"W', 400)).toBe('fix [redacted] [redacted]');
  });

  it('truncates a long error message to the report cap', () => {
    const storage = memoryStore();
    const deps = { storage, origin: null, facts, randomId: () => 'install-kkkk-llll' };
    const report = enqueueError(new Error(`boom ${'hole '.repeat(200)}`), 'js', deps);
    expect(report.message.length).toBeLessThanOrEqual(MAX_ERROR_MESSAGE);
    expect(report.message.length).toBeGreaterThan(20);
    expect(report.message.startsWith('boom ')).toBe(true);
    expect(report.message).not.toContain('hole '.repeat(200).trim());
    const capped = scrubErrorText(`note ${'play '.repeat(200)}`, MAX_ERROR_MESSAGE);
    expect(capped.length).toBeLessThanOrEqual(MAX_ERROR_MESSAGE);
    expect(capped.length).toBeGreaterThan(20);
  });
});

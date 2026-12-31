import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { platformClientIp } from '../src/api-guard';
import { ERROR_GLOBAL_RATE_LIMIT, serveErrors, resetErrorHostForTests } from '../src/error-host';
import { MAX_ERROR_BODY_BYTES } from '../src/error-schema';

const report = {
  v: 1,
  installId: 'install-1234-5678',
  version: '2.0.1',
  build: '14',
  screen: 'cedars/play',
  kind: 'js',
  message: 'board failed',
  stack: 'Error: board failed',
  at: '2026-12-31T03:00:00.000Z',
};

function post(body: unknown, ip: string, headers: Record<string, string> = {}) {
  return new Request('https://coopr.example/v1/errors', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function postWithHeaders(body: unknown, headers: Record<string, string>) {
  return new Request('https://coopr.example/v1/errors', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  resetErrorHostForTests();
  delete process.env.DATABASE_URL;
});

afterEach(() => {
  resetErrorHostForTests();
  vi.restoreAllMocks();
});

describe('error report endpoint', () => {
  it('accepts a valid batch, logs structured lines, and does not need DATABASE_URL', async () => {
    expect(process.env.DATABASE_URL).toBeUndefined();
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const response = await serveErrors(post({ reports: [report] }, '203.0.113.80'));
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ ok: true, accepted: 1 });
    expect(info).toHaveBeenCalledTimes(1);
    const line = JSON.parse(String(info.mock.calls[0]?.[0]));
    expect(line).toMatchObject({
      type: 'coopr.error',
      installId: report.installId,
      version: '2.0.1',
      build: '14',
      screen: 'cedars/play',
      kind: 'js',
      message: 'board failed',
    });
    expect(JSON.stringify(line)).not.toMatch(/email|latitude|longitude|transcript|photo/i);
  });

  it('rejects PII fields, oversized bodies, and empty batches', async () => {
    const pii = await serveErrors(post({ reports: [{ ...report, email: 'pat@example.com' }] }, '203.0.113.81'));
    expect(pii.status).toBe(400);
    const empty = await serveErrors(post({ reports: [] }, '203.0.113.82'));
    expect(empty.status).toBe(400);
    const huge = 'x'.repeat(MAX_ERROR_BODY_BYTES + 10);
    const tooBig = await serveErrors(post(huge, '203.0.113.83', { 'content-length': String(huge.length) }));
    expect(tooBig.status).toBe(413);
  });

  it('rate limits one address', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    for (let i = 0; i < 20; i += 1) {
      const ok = await serveErrors(post({ reports: [report] }, '203.0.113.84'));
      expect(ok.status).toBe(202);
    }
    const blocked = await serveErrors(post({ reports: [report] }, '203.0.113.84'));
    expect(blocked.status).toBe(429);
  });

  it('does not let a fake x-forwarded-for reset the per-IP limit', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    expect(
      platformClientIp(
        new Request('https://coopr.example/v1/errors', {
          headers: { 'x-real-ip': '203.0.113.90', 'x-forwarded-for': '198.51.100.1, 203.0.113.90' },
        }),
      ),
    ).toBe('203.0.113.90');
    expect(
      platformClientIp(
        new Request('https://coopr.example/v1/errors', {
          headers: { 'x-forwarded-for': '198.51.100.9, 203.0.113.91' },
        }),
      ),
    ).toBe('203.0.113.91');
    for (let i = 0; i < 20; i += 1) {
      const ok = await serveErrors(
        postWithHeaders({ reports: [report] }, { 'x-real-ip': '203.0.113.90', 'x-forwarded-for': `198.51.100.${i}` }),
      );
      expect(ok.status).toBe(202);
    }
    const blocked = await serveErrors(
      postWithHeaders({ reports: [report] }, { 'x-real-ip': '203.0.113.90', 'x-forwarded-for': '198.51.100.200' }),
    );
    expect(blocked.status).toBe(429);
  });

  it('applies a global cap so spoofed addresses cannot flood logs', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    for (let i = 0; i < ERROR_GLOBAL_RATE_LIMIT; i += 1) {
      const ok = await serveErrors(postWithHeaders({ reports: [report] }, { 'x-forwarded-for': `198.51.100.${i}` }));
      expect(ok.status).toBe(202);
    }
    const blocked = await serveErrors(postWithHeaders({ reports: [report] }, { 'x-forwarded-for': '198.51.100.250' }));
    expect(blocked.status).toBe(429);
  });

  it('scrubs leftover emails in a message before logging', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const response = await serveErrors(
      post({ reports: [{ ...report, message: 'failed for pat@example.com' }] }, '203.0.113.85'),
    );
    expect(response.status).toBe(202);
    const line = String(info.mock.calls[0]?.[0]);
    expect(line).toContain('[redacted]');
    expect(line).not.toContain('pat@example.com');
  });
});

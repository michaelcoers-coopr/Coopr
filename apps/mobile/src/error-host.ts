import { withBrowserAccess } from './browser-access';
import { allowRequest, clientIp } from './api-guard';
import { MAX_ERROR_BODY_BYTES, parseErrorBatch, type ErrorReport } from './error-schema';

const HITS = new Map<string, number[]>();
export const ERROR_RATE_LIMIT = 20;
export const ERROR_RATE_WINDOW_MS = 60_000;

const RESPONSE_HEADERS: Record<string, string> = {
  'cache-control': 'no-store',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...RESPONSE_HEADERS },
  });
}

function logReports(reports: ErrorReport[]): void {
  for (const report of reports) {
    console.info(
      JSON.stringify({
        type: 'coopr.error',
        at: report.at,
        installId: report.installId,
        version: report.version,
        build: report.build,
        screen: report.screen,
        kind: report.kind,
        message: report.message,
        stack: report.stack,
      }),
    );
  }
}

export async function serveErrors(request: Request): Promise<Response> {
  return withBrowserAccess(request, 'POST', () => processErrors(request));
}

async function processErrors(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'POST the reports.' });
  if (!allowRequest(clientIp(request), HITS, Date.now(), ERROR_RATE_LIMIT, ERROR_RATE_WINDOW_MS)) {
    return json(429, { error: 'Too many error reports. Wait a minute.' });
  }
  const declared = request.headers.get('content-length');
  if (declared) {
    const size = Number(declared);
    if (Number.isFinite(size) && size > MAX_ERROR_BODY_BYTES) {
      return json(413, { error: 'The error report is too large.' });
    }
  }
  const raw = new Uint8Array(await request.arrayBuffer());
  if (raw.byteLength > MAX_ERROR_BODY_BYTES) {
    return json(413, { error: 'The error report is too large.' });
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return json(400, { error: 'The error report was not JSON.' });
  }
  const reports = parseErrorBatch(parsed);
  if ('error' in reports) return json(400, reports);
  logReports(reports);
  return json(202, { ok: true, accepted: reports.length });
}

export function resetErrorHostForTests(): void {
  HITS.clear();
}

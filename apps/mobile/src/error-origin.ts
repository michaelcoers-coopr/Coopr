import { extractionUrl } from './extract-client';

/** Same host as Ask and weather. Native needs the publish-time origin. */
export function errorReportUrl(): string | null {
  const hosted = extractionUrl();
  if (hosted) return hosted;
  if (typeof window !== 'undefined' && /^https?:$/.test(window.location?.protocol ?? '')) return '';
  return null;
}

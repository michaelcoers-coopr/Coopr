import { createHash } from 'node:crypto';

export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function sha256(text: string | Buffer): string {
  return createHash('sha256').update(text).digest('hex');
}

/**
 * Combined build digest. UTF-8 path, one 0x00, the raw file bytes, one 0x00, in this order.
 * `courses/build-proof.json` is not an input. The earlier figure 44523452… hashed a
 * different list, including that proof file, and it was taken before the typed registry
 * was written. It is not a digest of the committed tree.
 */
export const COMBINED_HASH_INPUTS = [
  'apps/mobile/src/courses/generated/registry.ts',
  'apps/mobile/src/courses/generated/images.ts',
  'apps/mobile/src/courses/generated/scorecards.ts',
  'apps/mobile/src/courses/generated/registry.shipped.ts',
  'apps/mobile/src/courses/generated/images.shipped.ts',
  'apps/mobile/src/courses/generated/scorecards.shipped.ts',
  'courses/registry.json',
  'courses/auburn/package.json',
  'courses/auburn/manifest.json',
  'courses/high-cedars/package.json',
  'courses/high-cedars/manifest.json',
  'courses/sample-links/package.json',
  'courses/sample-links/manifest.json',
] as const;

export const COMBINED_HASH_ENCODING = 'utf8 path, 0x00, raw file bytes, 0x00, in COMBINED_HASH_INPUTS order';

export function combinedBuildHash(files: readonly { path: string; body: string | Buffer }[]): string {
  const hash = createHash('sha256');
  for (const path of COMBINED_HASH_INPUTS) {
    const file = files.find((item) => item.path === path);
    if (!file) throw new Error(`Combined hash is missing ${path}`);
    hash.update(path, 'utf8');
    hash.update('\0');
    hash.update(file.body);
    hash.update('\0');
  }
  return hash.digest('hex');
}

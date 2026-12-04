import type { MasterScheme, StorageRef } from './types';

/** Directory of originals and full-resolution masters. Outside git and outside the app bundle. */
export const MASTERS_DIR_ENV = 'COOPR_MASTERS_DIR';

/**
 * Storage locator stored on the package. It does not include a machine path, so a rebuild
 * stays byte-identical. `file` resolves under COOPR_MASTERS_DIR. `r2` is the same asset id
 * as a future Cloudflare R2 object key and is never fetched.
 */
export function storageRef(input: {
  assetId: string;
  sourceRef: string;
  version: string;
  sha256: string | null;
  scheme: MasterScheme;
  note: string;
  provisional?: boolean;
}): StorageRef {
  const uri = input.scheme === 'repo' ? `repo://${input.assetId}` : `coopr-master://${input.scheme}/${input.assetId}`;
  return {
    assetId: input.assetId,
    sourceRef: input.sourceRef,
    version: input.version,
    sha256: input.sha256,
    scheme: input.scheme,
    uri,
    provisional: input.provisional ?? input.scheme !== 'repo',
    note: input.note,
  };
}

/** Local path for a file master. Null when the directory is unset or the id leaves that directory. */
export function masterPath(assetId: string, mastersDir = process.env[MASTERS_DIR_ENV]): string | null {
  if (!mastersDir || !assetId) return null;
  if (assetId.startsWith('/') || assetId.split(/[/\\]/).includes('..')) return null;
  return `${mastersDir.replace(/[/\\]+$/, '')}/${assetId}`;
}

import { parseAdvicePolicy, type RoundAdvicePolicy } from '@coopr/engine';
/** Shared JSON metadata; old saves without it remain readable. */
export interface RoundIdentity {
  advicePolicy?: RoundAdvicePolicy;
  id: string;
  revision: number;
  tee: 'blue' | 'white' | 'gold' | 'red';
}
let lastRevision = 0;
export function validRoundRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
export function nextRoundRevision(...known: Array<number | undefined>): number {
  const maximum = Math.max(lastRevision, ...known.filter(validRoundRevision));
  lastRevision = maximum + 1;
  if (!Number.isSafeInteger(lastRevision)) throw new Error('Round revision exhausted.');
  return lastRevision;
}
export function parseRoundIdentity(value: unknown): RoundIdentity | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || !row.id || !validRoundRevision(row.revision)) return undefined;
  if (!['blue', 'white', 'gold', 'red'].includes(String(row.tee))) return undefined;
  return { id: row.id, revision: row.revision, tee: row.tee as RoundIdentity['tee'], ...(row.advicePolicy !== undefined ? { advicePolicy: parseAdvicePolicy(row.advicePolicy) ?? undefined } : {}) };
}

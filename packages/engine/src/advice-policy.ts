export type AdviceMode = 'practice' | 'distance_only' | 'devices_prohibited';
export interface RoundAdvicePolicy {
  mode: AdviceMode;
  competitive: boolean;
  /** Unknown competition permission remains restricted. */
  confirmed: boolean;
}
export function adviceMode(policy?: RoundAdvicePolicy | null): AdviceMode {
  if (policy?.mode === 'devices_prohibited') return 'devices_prohibited';
  if (policy?.mode === 'distance_only' || (policy?.competitive && !policy.confirmed)) return 'distance_only';
  return 'practice';
}
export function parseAdvicePolicy(value: unknown): RoundAdvicePolicy | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (!['practice', 'distance_only', 'devices_prohibited'].includes(String(row.mode))
    || typeof row.competitive !== 'boolean' || typeof row.confirmed !== 'boolean') return null;
  return { mode: row.mode as AdviceMode, competitive: row.competitive, confirmed: row.confirmed };
}

export const PRACTICE_POLICY: RoundAdvicePolicy = { mode: 'practice', competitive: false, confirmed: true };
export const RESTRICTED_POLICY: RoundAdvicePolicy = { mode: 'distance_only', competitive: true, confirmed: false };

/** When copies disagree, a round never silently regains stronger advice. */
export function stricterAdvicePolicy(a?: RoundAdvicePolicy, b?: RoundAdvicePolicy): RoundAdvicePolicy | undefined {
  if (!a) return b;
  if (!b) return a;
  const rank = { practice: 0, distance_only: 1, devices_prohibited: 2 };
  const mode = rank[adviceMode(a)] >= rank[adviceMode(b)] ? adviceMode(a) : adviceMode(b);
  return { mode, competitive: a.competitive || b.competitive, confirmed: a.confirmed && b.confirmed };
}

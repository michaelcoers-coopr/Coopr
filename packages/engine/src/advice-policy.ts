// Read compatibility for rounds saved before the single full-caddie experience.
// Old fields are never a switch for advice, location, or permission.
export type AdviceMode = 'practice' | 'distance_only' | 'devices_prohibited';
export interface RoundAdvicePolicy {
  mode: AdviceMode;
  competitive: boolean;
  confirmed: boolean;
}
export const PRACTICE_POLICY: RoundAdvicePolicy = { mode: 'practice', competitive: false, confirmed: true };
export function adviceMode(_legacy?: RoundAdvicePolicy | null): AdviceMode {
  return 'practice';
}
export function parseAdvicePolicy(value: unknown): RoundAdvicePolicy | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as RoundAdvicePolicy;
  return ['practice', 'distance_only', 'devices_prohibited'].includes(v.mode) &&
    typeof v.confirmed === 'boolean' &&
    typeof v.competitive === 'boolean'
    ? v
    : null;
}
export function stricterAdvicePolicy(a?: RoundAdvicePolicy, b?: RoundAdvicePolicy) {
  return a || b ? PRACTICE_POLICY : undefined;
}

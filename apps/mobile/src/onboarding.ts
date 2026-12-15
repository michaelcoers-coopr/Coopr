import { HANDICAP_MAX, HANDICAP_MIN, SPEED_MAX, SPEED_MIN } from './bag-scan/logic';

export const NAME_LIMIT = 100;
export const handicapHint = `From ${HANDICAP_MIN} to ${HANDICAP_MAX}. COOPR does not compute a handicap index.`;
export const speedHint = `From ${SPEED_MIN} to ${SPEED_MAX} mph. Enter your own estimate.`;

export type ProfileDraft = { name: string; handicap: string; driverSpeed: string };
type Entry = { name: string; handicap: number | null; driverSpeed: number | null };
type Result = { entry: Entry } | { field: keyof ProfileDraft; message: string };

// Accept a decimal point or comma from the keyboard, never grouping or JS number literals.
function optionalDecimal(text: string, min: number, max: number): number | null | undefined {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (!/^[+−-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(trimmed)) return undefined;
  const value = Number(trimmed.replace('−', '-').replace(',', '.'));
  if (!Number.isFinite(value) || value < min || value > max) return undefined;
  return value === 0 ? 0 : value;
}

export function validateProfile(draft: ProfileDraft): Result {
  const name = draft.name.trim();
  if (Array.from(name).length > NAME_LIMIT || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(name)) {
    return { field: 'name', message: `Use one line with up to ${NAME_LIMIT} characters for your name.` };
  }
  const handicap = optionalDecimal(draft.handicap, HANDICAP_MIN, HANDICAP_MAX);
  if (handicap === undefined) {
    return { field: 'handicap', message: `Handicap has to be a number from ${HANDICAP_MIN} to ${HANDICAP_MAX}. Try 12.5 or leave it blank.` };
  }
  const driverSpeed = optionalDecimal(draft.driverSpeed, SPEED_MIN, SPEED_MAX);
  if (driverSpeed === undefined) {
    return { field: 'driverSpeed', message: `Driver speed has to be a number from ${SPEED_MIN} to ${SPEED_MAX} mph. Try 95 or leave it blank.` };
  }
  return { entry: { name, handicap, driverSpeed } };
}

import { resolveHoleImagery, type ImageryView } from './resolve';

export type { ImageryView };

export interface ViewChoice {
  available: ImageryView[];
  defaultView: ImageryView | null;
  showSelector: boolean;
}

/** Views come from the registry. The same file is never offered twice. Caddie's Eye is the default only when that cinematic plate is visually approved. */
export function viewChoice(courseId: string, hole: number): ViewChoice {
  const cinematic = resolveHoleImagery(courseId, hole, 'cinematic');
  const tactical = resolveHoleImagery(courseId, hole, 'tactical');
  const available: ImageryView[] = [];
  if (cinematic.available) available.push('cinematic');
  if (tactical.available && tactical.sha256 !== cinematic.sha256) available.push('tactical');
  const defaultView: ImageryView | null = cinematic.available && cinematic.visuallyApproved
    ? 'cinematic'
    : available.includes('tactical')
      ? 'tactical'
      : available[0] ?? null;
  return { available, defaultView, showSelector: available.length >= 2 };
}

/** Keep the player's choice when this hole has it. Otherwise use this hole's own default. */
export function persistedView(choice: ViewChoice, picked: ImageryView | null): ImageryView | null {
  if (picked && choice.available.includes(picked)) return picked;
  return choice.defaultView;
}

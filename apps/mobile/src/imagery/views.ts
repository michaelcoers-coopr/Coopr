import { resolveHoleImagery, type ImageryView } from './resolve';

export type { ImageryView };

export interface ViewPlate {
  view: ImageryView;
  sha256: string;
  visuallyApproved: boolean;
}

export interface ViewChoice {
  available: ImageryView[];
  defaultView: ImageryView | null;
  showSelector: boolean;
}

/** Only visually approved plates are offered. The same sha is never two views. Caddie's Eye is the default only when that cinematic plate is approved. */
export function chooseViews(plates: readonly ViewPlate[]): ViewChoice {
  const approved = plates.filter((plate) => plate.visuallyApproved);
  const available: ImageryView[] = [];
  for (const plate of approved) {
    if (available.includes(plate.view)) continue;
    if (available.some((view) => approved.find((item) => item.view === view)?.sha256 === plate.sha256)) continue;
    available.push(plate.view);
  }
  const cinematic = approved.find((plate) => plate.view === 'cinematic');
  const defaultView: ImageryView | null = cinematic ? 'cinematic' : available.includes('tactical') ? 'tactical' : available[0] ?? null;
  return { available, defaultView, showSelector: available.length >= 2 };
}

export function viewChoice(courseId: string, hole: number): ViewChoice {
  const plates: ViewPlate[] = (['cinematic', 'tactical'] as const).map((view) => {
    const plate = resolveHoleImagery(courseId, hole, view);
    return { view, sha256: plate.sha256, visuallyApproved: plate.available && plate.visuallyApproved };
  });
  return chooseViews(plates);
}

/** Keep the player's choice when this hole has it. Otherwise use this hole's own default. */
export function persistedView(choice: ViewChoice, picked: ImageryView | null): ImageryView | null {
  if (picked && choice.available.includes(picked)) return picked;
  return choice.defaultView;
}

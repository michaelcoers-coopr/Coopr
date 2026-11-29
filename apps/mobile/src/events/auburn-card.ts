import { loadAuburnPilot } from '@coopr/course';
import { holeOverlay } from '@coopr/engine';

export interface AuburnHoleCard {
  hole: number;
  par: number | null;
  strokeIndex: number | null;
  blue: number | null;
  white: number | null;
  gold: number | null;
  /** Only when an OSM water polygon meets this hole. Not a carry. */
  waterNote: string | null;
  teeNote: string;
  layupNote: string;
}

const TEE_NOTE = 'Blue, white, and gold yardages from the published card. The committee has not named the tees.';
const LAYUP_NOTE = 'A layup is the yardage you still have to the green.';
const WATER_NOTE = 'Map data shows water on this hole. Not a carry and not a survey.';

/** Published card plus the holes whose map water actually meets the hole. No bunker carries. */
export function auburnHoleCards(): AuburnHoleCard[] {
  const pilot = loadAuburnPilot();
  return pilot.record.scorecard.map((hole) => {
    const overlay = holeOverlay(pilot.features, pilot.record.scorecard, hole.holeNumber);
    return {
      hole: hole.holeNumber,
      par: hole.par,
      strokeIndex: hole.strokeIndex,
      blue: hole.yardagesByTee.blue ?? null,
      white: hole.yardagesByTee.white ?? null,
      gold: hole.yardagesByTee.gold ?? null,
      waterNote: overlay.hazards.length > 0 ? WATER_NOTE : null,
      teeNote: TEE_NOTE,
      layupNote: LAYUP_NOTE,
    };
  });
}

export function auburnHoleCard(hole: number): AuburnHoleCard | null {
  return auburnHoleCards().find((item) => item.hole === hole) ?? null;
}

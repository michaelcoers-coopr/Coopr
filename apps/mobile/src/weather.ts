import {
  elevationChangeFeet,
  headwindMph,
  openMeteoCurrentUrl,
  openMeteoElevationUrl,
  parseOpenMeteoCurrent,
  parseOpenMeteoElevation,
  shotBearing,
  type OpenMeteoCurrent,
} from '@coopr/engine';
import type { LatLon } from '@coopr/domain';

export interface WeatherRead {
  targetKey?: string;
  current: OpenMeteoCurrent | null;
  headwindMph: number | null;
  /** Target height minus player height. Null when either height is missing. */
  elevationFeet: number | null;
}

/**
 * Wind, temperature, and pressure come from Open-Meteo. Elevation is the same
 * service's terrain heights from the player to the green. A missing elevation
 * stays null. Pressure is kept and is not turned into yards.
 */
export async function readWeather(input: {
  at: LatLon;
  holeLine: readonly LatLon[];
  player: LatLon | null;
  greenCenter: LatLon | null;
  targetKey?: string;
  signal?: AbortSignal;
}): Promise<WeatherRead> {
  const { signal } = input;
  const cancelled = { targetKey: input.targetKey, current: null, headwindMph: null, elevationFeet: null };
  if (signal?.aborted) return cancelled;
  let current: OpenMeteoCurrent | null = null;
  try {
    const response = await fetch(openMeteoCurrentUrl(input.at.lat, input.at.lon), { signal });
    const payload: unknown = await response.json();
    const parsed = parseOpenMeteoCurrent(payload);
    if (!('error' in parsed)) current = parsed;
  } catch {
    current = null;
  }
  if (signal?.aborted) return cancelled;
  const bearing = input.player && input.greenCenter ? shotBearing([input.player, input.greenCenter]) : null;
  const head = current && bearing != null ? headwindMph({ windFromDeg: current.windFromDeg, windMph: current.windMph, shotBearingDeg: bearing }) : null;
  let elevationFeet: number | null = null;
  if (input.player && input.greenCenter) {
    try {
      const response = await fetch(openMeteoElevationUrl([input.player, input.greenCenter]), { signal });
      const payload: unknown = await response.json();
      const parsed = parseOpenMeteoElevation(payload);
      if (!('error' in parsed) && parsed.meters.length >= 2) {
        elevationFeet = elevationChangeFeet(parsed.meters[0]!, parsed.meters[1]!);
      }
    } catch {
      elevationFeet = null;
    }
  }
  if (signal?.aborted) return cancelled;
  return { targetKey: input.targetKey, current, headwindMph: head, elevationFeet };
}

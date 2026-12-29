import { headwindMph, PLAYS_LIKE_RULES, type DistanceEvidence } from '@coopr/engine';

export type CardConditions = {
  hole: number;
  bearingDeg: number | null;
  elevationFt: number | null;
  sky: { available: false } | {
    available: true;
    observedAt?: number | null;
    temperatureF: number;
    windMph: number;
    windFromDeg: number;
    station?: string;
    /** Set in code from the request that produced this reading. A station field in hosted data is ignored. */
    reading?: 'station' | 'hosted';
  };
};

/** Only the card center has this line and height. Never transfer them to a ball or hazard. */
export function cardConditions(card: CardConditions | undefined, hole: number, targetId: string) {
  const line = card?.hole === hole ? card : undefined;
  const sky = line?.sky && line.sky.available ? line.sky : null;
  const bearing = line?.bearingDeg;
  const feet = line?.elevationFt;
  const rules = PLAYS_LIKE_RULES;
  const weather: DistanceEvidence = {
    source: 'weather', observedAt: sky?.observedAt, ...(sky?.reading === 'station' ? { provider: 'station' } : {}),
  };
  return {
    headwindMph: sky && sky.windMph <= rules.maxWindMph && sky.windFromDeg >= 0 && sky.windFromDeg <= 360 &&
      bearing != null && bearing >= 0 && bearing <= 360
      ? headwindMph({ windMph: sky.windMph, windFromDeg: sky.windFromDeg, shotBearingDeg: bearing })
      : null,
    temperatureF: sky && Number.isFinite(sky.temperatureF) &&
      sky.temperatureF >= rules.minTemperatureF && sky.temperatureF <= rules.maxTemperatureF
      ? sky.temperatureF : null,
    elevationFeet: feet == null ? null : Number.isFinite(feet) && Math.abs(feet) <= rules.maxElevationFeet ? feet : NaN,
    evidence: {
      wind: { ...weather, targetId },
      temperature: weather,
      elevation: { source: 'terrain' as const, targetId },
    },
  };
}

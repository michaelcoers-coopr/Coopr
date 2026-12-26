import honesty from './hole-honesty-data.json';

export interface HoleHazardHonesty {
  kind: string;
  side?: string;
  basis: 'card' | 'osm' | 'estimated';
}

export interface HoleHonesty {
  featuresVerified: boolean;
  hazards: HoleHazardHonesty[];
}

const DATA = honesty as Record<string, Record<string, HoleHonesty>>;

/** Package honesty for a shipped hole. Unknown holes stay unverified. */
export function holeHonesty(course: string, hole: number): HoleHonesty {
  const row = DATA[course]?.[String(hole)];
  if (!row) return { featuresVerified: false, hazards: [] };
  return {
    featuresVerified: row.featuresVerified === true,
    hazards: Array.isArray(row.hazards) ? row.hazards : [],
  };
}

export function hazardBasisForKind(honesty: HoleHonesty, kind: string): 'card' | 'osm' | 'estimated' | null {
  const match = honesty.hazards.find((hazard) => hazard.kind === kind || (kind === 'hazard' && hazard.kind === 'water'));
  if (match) return match.basis;
  if (honesty.hazards.some((hazard) => hazard.basis === 'estimated')) return 'estimated';
  return honesty.featuresVerified ? 'osm' : 'estimated';
}

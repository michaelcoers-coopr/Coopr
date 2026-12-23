import type { HoleQuality, MapFeature, OpenCourseRecord, ScorecardHole, TeeSet } from '@coopr/domain';
import { assessHoleQuality } from '@coopr/engine';
import overpassJson from './fixtures/auburn/overpass.json';
import scorecardJson from './fixtures/auburn/scorecard.json';
import { featuresFromOverpass, type OverpassDocument } from './osm';

export const AUBURN_COURSE_KEY = 'auburn-golf-course';

interface ScorecardFile {
  source: string;
  sourceNote: string;
  retrievedOn: string;
  name: string;
  locality: string;
  region: string;
  par: number;
  tees: {
    blue: { rating: number; slope: number };
    white: { rating: number; slope: number; womenRating: number; womenSlope: number };
    gold: { rating: number; slope: number; womenRating: number; womenSlope: number };
  };
  holes: Array<{ hole: number; par: number; handicap: number; womenHandicap: number; blue: number; white: number; gold: number }>;
}

const card = scorecardJson as ScorecardFile;

const osmFeatures = featuresFromOverpass(overpassJson as unknown as OverpassDocument, {
  provider: 'openstreetmap',
  license: 'ODbL-1.0',
  attribution: '© OpenStreetMap contributors',
  retrievedOn: card.retrievedOn,
  datasetClass: 'open',
  upstreamTimestamp: (overpassJson as { osm3s?: { timestamp_osm_base?: string } }).osm3s?.timestamp_osm_base ?? null,
});

function courseCenter(features: readonly MapFeature[]): { lat: number; lon: number } | null {
  const course = features.find((feature) => feature.kind === 'course' && feature.rings[0] && feature.rings[0].length > 0);
  const ring = course?.rings[0];
  if (!ring || ring.length === 0) return null;
  let lat = 0;
  let lon = 0;
  for (const point of ring) {
    lat += point.lat;
    lon += point.lon;
  }
  return { lat: lat / ring.length, lon: lon / ring.length };
}

const center = courseCenter(osmFeatures);

function tee(key: string, name: string, color: string, gender: string | null, yardage: number, rating: number, slope: number): TeeSet {
  return { key, name, color, gender, yardage, par: card.par, courseRating: rating, slope };
}

const scorecard: ScorecardHole[] = card.holes.map((hole) => ({
  holeNumber: hole.hole,
  par: hole.par,
  strokeIndex: hole.handicap,
  yardagesByTee: { blue: hole.blue, white: hole.white, gold: hole.gold },
}));

const record: OpenCourseRecord = {
  provider: 'official-scorecard',
  externalId: 'auburngolf.org/scorecard/2022-03',
  name: card.name,
  locality: card.locality,
  region: card.region,
  latitude: center?.lat ?? null,
  longitude: center?.lon ?? null,
  holeCount: 18,
  par: card.par,
  license: 'course scorecard © Auburn Golf Course; geometry ODbL',
  attribution: `Scorecard: ${card.source}. Geometry: © OpenStreetMap contributors.`,
  scorecard,
  teeSets: [
    tee('blue', 'Blue', 'blue', null, card.holes.reduce((sum, hole) => sum + hole.blue, 0), card.tees.blue.rating, card.tees.blue.slope),
    tee('white', 'White', 'white', 'M', card.holes.reduce((sum, hole) => sum + hole.white, 0), card.tees.white.rating, card.tees.white.slope),
    tee('white-women', 'White', 'white', 'L', card.holes.reduce((sum, hole) => sum + hole.white, 0), card.tees.white.womenRating, card.tees.white.womenSlope),
    tee('gold', 'Gold', 'gold', 'M', card.holes.reduce((sum, hole) => sum + hole.gold, 0), card.tees.gold.rating, card.tees.gold.slope),
    tee('gold-women', 'Gold', 'gold', 'L', card.holes.reduce((sum, hole) => sum + hole.gold, 0), card.tees.gold.womenRating, card.tees.gold.womenSlope),
  ],
};

export interface AuburnPilot {
  courseKey: string;
  record: OpenCourseRecord;
  features: readonly MapFeature[];
  quality: readonly HoleQuality[];
  womenHandicap: readonly number[];
  scorecardSource: string;
  scorecardNote: string;
  osmTimestamp: string | null;
}

export function loadAuburnPilot(): AuburnPilot {
  return {
    courseKey: AUBURN_COURSE_KEY,
    record,
    features: osmFeatures,
    quality: assessHoleQuality(osmFeatures, record.scorecard),
    womenHandicap: card.holes.map((hole) => hole.womenHandicap),
    scorecardSource: card.source,
    scorecardNote: card.sourceNote,
    osmTimestamp: (overpassJson as { osm3s?: { timestamp_osm_base?: string } }).osm3s?.timestamp_osm_base ?? null,
  };
}

import type { CourseDataProvider, HoleQuality, MapFeature, OpenCourseRecord } from '@coopr/domain';
import { assessHoleQuality } from '@coopr/engine';
import holesJson from './fixtures/high-cedars/opengolfapi-holes.json';
import courseJson from './fixtures/high-cedars/opengolfapi-course.json';
import manifest from './fixtures/high-cedars/manifest.json';
import teesJson from './fixtures/high-cedars/opengolfapi-tees.json';
import overpassJson from './fixtures/high-cedars/overpass.json';
import { commercialCourseStub } from './commercial';
import { featuresFromOverpass, type OverpassDocument } from './osm';
import { openCourseFromApi, openGolfApiProvider, yardageDiscrepancies } from './opengolfapi';

export const HIGH_CEDARS_KEY = 'high-cedars-orting';

const record = openCourseFromApi(courseJson, holesJson.holes, teesJson.tees);

const osmFeatures = featuresFromOverpass(overpassJson as unknown as OverpassDocument, {
  provider: 'openstreetmap',
  license: 'ODbL-1.0',
  attribution: '© OpenStreetMap contributors',
  retrievedOn: manifest.retrievedOn,
  datasetClass: 'open',
  upstreamTimestamp: manifest.openstreetmap.osmTimestamp,
});

export interface HighCedarsPilot {
  courseKey: string;
  record: OpenCourseRecord;
  features: readonly MapFeature[];
  quality: readonly HoleQuality[];
  attribution: string;
  osmAttribution: string;
  osmTimestamp: string;
  discrepancies: readonly string[];
  executiveHoleWays: number;
}

function executiveHoleWays(features: readonly MapFeature[]): number {
  return features.filter((feature) => feature.kind === 'hole' && feature.handicap != null).length;
}

export function loadHighCedarsPilot(): HighCedarsPilot {
  return {
    courseKey: HIGH_CEDARS_KEY,
    record,
    features: osmFeatures,
    quality: assessHoleQuality(osmFeatures, record.scorecard),
    attribution: record.attribution,
    osmAttribution: '© OpenStreetMap contributors',
    osmTimestamp: manifest.openstreetmap.osmTimestamp,
    discrepancies: yardageDiscrepancies(record),
    executiveHoleWays: executiveHoleWays(osmFeatures),
  };
}

export function highCedarsProviders(): {
  scorecard: CourseDataProvider;
  geometry: CourseDataProvider;
  commercial: CourseDataProvider;
} {
  const pilot = loadHighCedarsPilot();
  return {
    scorecard: openGolfApiProvider(pilot.record),
    geometry: {
      id: 'openstreetmap',
      state: 'available',
      datasetClass: 'open',
      async search() {
        return [];
      },
      async loadScorecard() {
        return null;
      },
      async loadGeometry(courseKey: string) {
        return courseKey === HIGH_CEDARS_KEY ? pilot.features : [];
      },
    },
    commercial: commercialCourseStub(),
  };
}

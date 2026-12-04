import { highCedarsCourse, HIGH_CEDARS_GOLD_PRINTED_TOTAL } from '../high-cedars-course';
import { auburnCourse } from '../auburn';
import { storageRef } from './masters';
import { COURSE_SCHEMA, type CoursePackage, type GeorefRecord, type ImageRecord, type SourceRights } from './types';

export interface AssetFact {
  file: string;
  sha256: string;
  bytes: number;
  width: number;
  height: number;
}

export interface GeorefRow {
  hole: number;
  widthPx: number;
  heightPx: number;
  centerLat: number;
  centerLng: number;
  m00: number;
  m01: number;
  m10: number;
  m11: number;
  teePx: readonly [number, number];
  greenPx: readonly [number, number];
  tests: readonly { name: string; lat: number; lng: number; expectedPx: readonly [number, number] }[];
}

function image(view: 'cinematic' | 'tactical', fact: AssetFact, provenanceRef: string[], captureDate: string | null, disclosure: string | null): ImageRecord {
  return {
    view,
    file: fact.file,
    sha256: fact.sha256,
    bytes: fact.bytes,
    width: fact.width,
    height: fact.height,
    aiGenerated: false,
    captureDate,
    disclosure,
    provenanceRef,
    storage: storageRef({
      assetId: fact.file,
      sourceRef: provenanceRef[0] ?? view,
      version: 'delivery',
      sha256: fact.sha256,
      scheme: 'repo',
      note: 'V1 delivery file already in the repo. Originals and full-resolution masters are not stored here.',
    }),
  };
}

function base(id: string, name: string): Pick<CoursePackage, 'schema' | 'id' | 'name' | 'delivery' | 'version' | 'contentHash' | 'approval' | 'plateApprovals' | 'candidates'> {
  return {
    schema: COURSE_SCHEMA,
    id,
    name,
    delivery: 'bundled-static-v1',
    version: '1.0.0',
    contentHash: '',
    approval: { visual: null, geographic: null, legal: { commercialUse: 'pending', reviewedBy: null, date: null } },
    plateApprovals: [],
    candidates: [],
  };
}

export function withBaselineApprovals(course: CoursePackage, view: 'cinematic' | 'tactical', note: string): CoursePackage {
  const plateApprovals = course.holes.flatMap((hole) => {
    const image = hole.images[view];
    if (!image) return [];
    return [{ hole: hole.hole, view, sha256: image.sha256, gate: 'visual' as const, score: 90, by: 'baseline', date: '2026-12-04', note, baseline: true }];
  });
  return { ...course, plateApprovals };
}

export function assembleAuburn(facts: Record<number, AssetFact>): CoursePackage {
  const google: SourceRights = {
    id: 'google-earth-stills',
    role: 'reference-still',
    attribution: 'Google Earth reference stills',
    license: 'unresolved',
    commercialUse: 'denied',
    derivativeRestrictions: 'Not for AI generation or distribution.',
    rightsState: 'quarantined',
    quarantineReason: 'Licence unresolved. Quarantined. Not for AI generation or distribution.',
    storage: storageRef({
      assetId: 'auburn/google-earth-stills',
      sourceRef: 'google-earth-stills',
      version: 'unrecorded',
      sha256: null,
      scheme: 'file',
      note: 'Originals live under COOPR_MASTERS_DIR, outside git and the app bundle. An r2 locator would use this same asset id. Not fetched.',
    }),
  };
  return {
    ...base('auburn', auburnCourse.name),
    aliases: [],
    locality: auburnCourse.locality,
    region: auburnCourse.region,
    country: 'US',
    location: { lat: auburnCourse.latitude, lng: auburnCourse.longitude, timezone: auburnCourse.timezone },
    holeCount: 18,
    par: auburnCourse.par,
    tees: auburnCourse.tees.map((tee) => ({ key: tee.key, name: tee.name, totalYards: tee.totalYards })),
    discrepancies: [],
    public: true,
    synthetic: false,
    status: 'shipped',
    provenance: [
      google,
      {
        id: 'auburn-card-2022',
        role: 'scorecard',
        attribution: auburnCourse.attribution.card,
        license: 'course card, use as recorded on the 2022 card',
        commercialUse: 'pending',
        derivativeRestrictions: 'Do not alter printed yardages.',
        rightsState: 'unresolved',
        storage: storageRef({
          assetId: 'packages/course/src/fixtures/auburn/course.json',
          sourceRef: 'auburn-card-2022',
          version: '2022',
          sha256: null,
          scheme: 'repo',
          note: 'Shipped scorecard fixture.',
        }),
      },
      {
        id: 'auburn-illustration',
        role: 'cinematic',
        attribution: 'Illustration: Auburn GC',
        license: 'existing app illustration',
        commercialUse: 'pending',
        derivativeRestrictions: 'Delivery JPEG only. No tactical registration.',
        rightsState: 'unresolved',
        storage: storageRef({
          assetId: 'apps/mobile/assets/courses/auburn',
          sourceRef: 'auburn-illustration',
          version: 'delivery',
          sha256: null,
          scheme: 'repo',
          note: 'Shipped cinematic JPEGs. Per-hole sha256 is on the image record.',
        }),
      },
      {
        id: 'auburn-osm',
        role: 'geometry',
        attribution: auburnCourse.attribution.osm,
        license: 'ODbL 1.0',
        commercialUse: 'pending',
        derivativeRestrictions: 'Share-alike has not been reviewed by counsel.',
        rightsState: 'unresolved',
        storage: storageRef({
          assetId: 'packages/course/src/fixtures/auburn/course.json',
          sourceRef: 'auburn-osm',
          version: auburnCourse.osmTimestamp,
          sha256: null,
          scheme: 'repo',
          note: 'The Overpass extract is not stored as its own file. The fixture records the timestamp and the derived green-edge yardages used by distancesForTee.',
        }),
      },
      {
        id: 'usgs-3dep',
        role: 'elevation',
        attribution: auburnCourse.attribution.dem,
        license: 'USGS public domain',
        commercialUse: 'pending',
        derivativeRestrictions: 'Slope adjustment is a rule of thumb, labeled Estimated. Not a surveyed green contour.',
        rightsState: 'unresolved',
        storage: storageRef({
          assetId: 'packages/course/src/fixtures/auburn/course.json',
          sourceRef: 'usgs-3dep',
          version: 'fixture',
          sha256: null,
          scheme: 'repo',
          note: 'No 3DEP tile is stored in the repo. Tee-to-green elevationFt values on the Auburn fixture are credited to USGS 3DEP bare earth.',
        }),
      },
    ],
    attribution: { short: 'Illustration: Auburn GC', long: `${auburnCourse.attribution.card} ${auburnCourse.attribution.osm} ${auburnCourse.attribution.dem}` },
    holes: auburnCourse.holes.map((hole) => ({
      hole: hole.hole,
      par: hole.par,
      strokeIndex: { default: hole.strokeIndex, byTee: { gold: hole.strokeIndexGold } },
      yards: { ...hole.yards },
      bearingDeg: hole.bearingDeg,
      elevationFt: hole.elevationFt,
      lineYd: hole.lineYd,
      hazards: hole.hazards.map((hazard) => ({ kind: hazard.kind, side: hazard.side, basis: 'estimated' as const })),
      unverified: ['Front, back, and hazard distances are Estimated.'],
      featuresVerified: false,
      images: { cinematic: image('cinematic', facts[hole.hole]!, ['auburn-illustration'], null, 'Illustrative, not a measuring surface.') },
      georef: null,
      gps: null,
      playsLikeInputs: { elevation: true, wind: false, temperature: false },
      playerSampleSize: null,
    })),
  };
}

export function assembleHighCedars(facts: Record<number, AssetFact>, rows: readonly GeorefRow[]): CoursePackage {
  const byHole = new Map(rows.map((row) => [row.hole, row]));
  return {
    ...base('high-cedars', highCedarsCourse.name),
    aliases: ['high-cedars-orting', '2d198fce-e499-4e5e-9372-5329346fa54d'],
    locality: highCedarsCourse.locality,
    region: highCedarsCourse.region,
    country: 'US',
    location: { lat: highCedarsCourse.latitude, lng: highCedarsCourse.longitude, timezone: 'America/Los_Angeles' },
    holeCount: 18,
    par: highCedarsCourse.par,
    tees: highCedarsCourse.tees.map((tee) => ({
      key: tee.key,
      name: tee.name,
      totalYards: tee.key === 'gold' ? HIGH_CEDARS_GOLD_PRINTED_TOTAL : tee.totalYards,
      ratings: [
        tee.menRating ? { ...tee.menRating, gender: 'men' as const } : null,
        tee.womenRating ? { ...tee.womenRating, gender: 'women' as const } : null,
      ].filter((rating): rating is { course: number; slope: number; gender: 'men' | 'women' } => rating != null),
    })),
    discrepancies: [{
      id: 'gold-printed-total',
      tee: 'gold',
      note: `The 2019 card prints Gold ${HIGH_CEDARS_GOLD_PRINTED_TOTAL}. The hole digits sum to 5577. The two yards are not assigned.`,
    }],
    public: true,
    synthetic: false,
    status: 'shipped',
    provenance: [
      {
        id: 'hc-card-2019',
        role: 'scorecard',
        attribution: highCedarsCourse.cardSource,
        license: 'club scorecard',
        commercialUse: 'pending',
        derivativeRestrictions: 'Do not alter printed hole yardages.',
        rightsState: 'unresolved',
        storage: storageRef({
          assetId: 'packages/course/src/high-cedars-course.ts',
          sourceRef: 'hc-card-2019',
          version: '2019',
          sha256: null,
          scheme: 'repo',
          note: 'Card digits already in the app.',
        }),
      },
      {
        id: 'usda-naip-2023',
        role: 'tactical',
        attribution: 'Imagery: NAIP 2023',
        license: 'USDA NAIP, US public domain',
        commercialUse: 'pending',
        derivativeRestrictions: 'Corrected tonal derivative of the 2023-08-16 scene. Not a new survey.',
        rightsState: 'unresolved',
        storage: storageRef({
          assetId: 'high-cedars/naip-2023/original',
          sourceRef: 'usda-naip-2023',
          version: '2023-08-16',
          sha256: null,
          scheme: 'file',
          note: 'Full-resolution original lives under COOPR_MASTERS_DIR. Delivery JPEGs are the repo copies. An r2 locator would use this same asset id. Not fetched.',
        }),
      },
      {
        id: 'osm-odbl',
        role: 'geometry',
        attribution: highCedarsCourse.geometrySource,
        license: 'ODbL 1.0',
        commercialUse: 'pending',
        derivativeRestrictions: 'Share-alike has not been reviewed by counsel.',
        rightsState: 'unresolved',
        storage: storageRef({
          assetId: 'packages/course/src/high-cedars.ts',
          sourceRef: 'osm-odbl',
          version: 'extract',
          sha256: null,
          scheme: 'repo',
          note: 'OSM extract already used by the app.',
        }),
      },
      {
        id: 'opengolfapi-high-cedars',
        role: 'scorecard-copy',
        attribution: '© OpenStreetMap contributors (ODbL 1.0) via OpenGolfAPI — https://opengolfapi.org/attribution',
        license: 'ODbL 1.0',
        commercialUse: 'pending',
        derivativeRestrictions: 'Separate third-party copy. Not the yardages or ratings shown on the hole screen.',
        rightsState: 'unresolved',
        storage: storageRef({
          assetId: 'packages/course/src/fixtures/high-cedars/opengolfapi-course.json',
          sourceRef: 'opengolfapi-high-cedars',
          version: '2d198fce-e499-4e5e-9372-5329346fa54d',
          sha256: null,
          scheme: 'repo',
          note: 'The hole screen uses the 2019 club card. This OpenGolfAPI record is the pilot copy in high-cedars.ts. Its ratings are not written onto the card.',
        }),
      },
    ],
    attribution: { short: 'Imagery: NAIP 2023', long: 'Imagery: USDA NAIP, 2023. Geometry © OpenStreetMap contributors, ODbL. OpenGolfAPI is a separate ODbL copy and is not the yardages on this card.' },
    holes: highCedarsCourse.holes.map((hole) => {
      const fact = facts[hole.hole]!;
      const row = byHole.get(hole.hole)!;
      const georef: GeorefRecord = {
        projection: 'local_equirectangular_affine',
        bindsToImageSha256: fact.sha256,
        widthPx: row.widthPx,
        heightPx: row.heightPx,
        center: { lat: row.centerLat, lng: row.centerLng },
        matrix: { m00: row.m00, m01: row.m01, m10: row.m10, m11: row.m11 },
        teePx: [row.teePx[0], row.teePx[1]],
        greenPx: [row.greenPx[0], row.greenPx[1]],
        controlPoints: row.tests.map((point) => ({
          name: point.name,
          lat: point.lat,
          lng: point.lng,
          expectedPx: [point.expectedPx[0], point.expectedPx[1]],
          usedInFit: point.name === 'tee' || point.name === 'green_center',
          independent: false,
        })),
        visualApprovalSha256: null,
        geographicApprovalSha256: null,
        humanAlignment: false,
      };
      return {
        hole: hole.hole,
        par: hole.par,
        strokeIndex: { default: hole.strokeIndex, byTee: { red: hole.strokeIndexRed } },
        yards: { ...hole.yards },
        bearingDeg: hole.bearingDeg,
        elevationFt: null,
        lineYd: hole.lineMissing ? null : hole.lineYd,
        hazards: hole.hazards.map((hazard) => ({ kind: hazard.kind, side: hazard.side, basis: 'osm' as const })),
        unverified: [...hole.unverified],
        featuresVerified: false,
        images: {
          tactical: image('tactical', fact, ['usda-naip-2023'], '2023-08-16', 'Tonal correction of USDA NAIP. Not a measuring surface until overlays are approved.'),
        },
        georef,
        gps: null,
        playsLikeInputs: { elevation: false, wind: false, temperature: false },
        playerSampleSize: null,
      };
    }),
  };
}

/** Synthetic acceptance fixture. Not a real course, never public, no tactical plate. */
export function assembleSampleLinks(): CoursePackage {
  const tees = [
    { key: 'blue', name: 'Blue', totalYards: 0 },
    { key: 'white', name: 'White', totalYards: 0 },
  ];
  const holes = Array.from({ length: 18 }, (_, index) => {
    const hole = index + 1;
    const par = [4, 4, 3, 5, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5, 4][index]!;
    const white = 280 + hole * 7;
    const blue = white + 20;
    const yards: Record<string, number> = { blue, white };
    return {
      hole,
      par,
      strokeIndex: { default: ((index * 5) % 18) + 1 },
      yards,
      bearingDeg: null,
      elevationFt: null,
      lineYd: null,
      hazards: [],
      unverified: ['Synthetic fixture. Not a real course.'],
      featuresVerified: false,
      images: {},
      georef: null,
      gps: null,
      playsLikeInputs: { elevation: false, wind: false, temperature: false },
      playerSampleSize: null,
    };
  });
  // Make stroke indexes a real permutation.
  holes.forEach((hole, index) => { hole.strokeIndex.default = index + 1; });
  for (const tee of tees) tee.totalYards = holes.reduce((sum, hole) => sum + (hole.yards[tee.key] ?? 0), 0);
  return {
    ...base('sample-links', 'Sample Links'),
    aliases: [],
    locality: 'Nowhere',
    region: 'XX',
    country: 'US',
    location: { lat: 0, lng: 0, timezone: 'UTC' },
    holeCount: 18,
    par: holes.reduce((sum, hole) => sum + hole.par, 0),
    tees,
    discrepancies: [],
    public: false,
    synthetic: true,
    status: 'draft',
    provenance: [{
      id: 'sample-links-synthetic',
      role: 'fixture',
      attribution: 'Synthetic fixture. Not a real course.',
      license: 'test-only',
      commercialUse: 'not-applicable',
      derivativeRestrictions: 'Never publish.',
      rightsState: 'approved',
      storage: storageRef({
        assetId: 'packages/course/src/package/assemble.ts',
        sourceRef: 'sample-links-synthetic',
        version: 'fixture',
        sha256: null,
        scheme: 'repo',
        note: 'Generated in memory. No imagery.',
      }),
    }],
    attribution: { short: 'Synthetic fixture', long: 'Sample Links is synthetic and is not a real course.' },
    holes,
  };
}

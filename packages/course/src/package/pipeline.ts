import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname } from 'node:path';
import { featuresFromOverpass, type OverpassDocument } from '../osm';
import { projectAffinePx } from './affine';
import { sha256 } from './hash';
import { masterPath, storageRef } from './masters';
import { COURSE_SCHEMA, VISUAL_APPROVAL_MIN, type AiImportMeta, type CoursePackage, type CourseStatus, type HolePackage, type ImageryView, type ImageRecord } from './types';

export const OPTIMIZE_RECIPE = 'pillow-jpeg-q80-box1080x1920@2';

export interface ScorecardFile {
  name: string;
  locality: string;
  region: string;
  country: string;
  lat: number;
  lng: number;
  timezone: string;
  par: number;
  tees: { key: string; name: string; totalYards?: number }[];
  holes: { hole: number; par: number; strokeIndex: number; yards: Record<string, number>; bearingDeg?: number | null; elevationFt?: number | null }[];
  discrepancies?: { id: string; tee?: string; note: string }[];
  status?: CourseStatus;
  synthetic?: boolean;
}

export interface ControlInput {
  name: string;
  lat: number;
  lng: number;
  expectedPx: [number, number];
  usedInFit: boolean;
  independent: boolean;
  source: string;
}

function emptyHole(hole: number): HolePackage {
  return {
    hole,
    par: 4,
    strokeIndex: { default: hole },
    yards: {},
    bearingDeg: null,
    elevationFt: null,
    lineYd: null,
    hazards: [],
    unverified: ['Scorecard has not been ingested.'],
    featuresVerified: false,
    images: {},
    georef: null,
    gps: null,
    playsLikeInputs: { elevation: false, wind: false, temperature: false },
    playerSampleSize: null,
  };
}

/** A draft course. It is not public. Init does not invent yardages. */
export function initCourse(id: string, name: string, holeCount: 9 | 18 = 18): CoursePackage {
  return {
    schema: COURSE_SCHEMA,
    id,
    aliases: [],
    name,
    locality: '',
    region: '',
    country: '',
    location: { lat: 0, lng: 0, timezone: 'UTC' },
    holeCount,
    par: holeCount === 18 ? 72 : 36,
    tees: [],
    discrepancies: [],
    public: false,
    synthetic: true,
    status: 'draft',
    version: '1.0.0',
    contentHash: '',
    approval: { visual: null, geographic: null, legal: { commercialUse: 'pending', reviewedBy: null, date: null } },
    provenance: [],
    attribution: { short: name, long: `${name} is a draft package.` },
    holes: Array.from({ length: holeCount }, (_, index) => emptyHole(index + 1)),
    delivery: 'bundled-static-v1',
    plateApprovals: [],
    candidates: [],
  };
}

export function applyScorecard(course: CoursePackage, card: ScorecardFile): CoursePackage {
  const next = JSON.parse(JSON.stringify(course)) as CoursePackage;
  next.name = card.name;
  next.locality = card.locality;
  next.region = card.region;
  next.country = card.country;
  next.location = { lat: card.lat, lng: card.lng, timezone: card.timezone };
  next.par = card.par;
  next.discrepancies = card.discrepancies ?? [];
  next.tees = card.tees.map((tee) => ({
    key: tee.key,
    name: tee.name,
    totalYards: tee.totalYards ?? card.holes.reduce((sum, hole) => sum + (hole.yards[tee.key] ?? 0), 0),
  }));
  for (const row of card.holes) {
    const hole = next.holes.find((item) => item.hole === row.hole);
    if (!hole) continue;
    hole.par = row.par;
    hole.strokeIndex = { default: row.strokeIndex };
    hole.yards = { ...row.yards };
    hole.bearingDeg = row.bearingDeg ?? null;
    hole.elevationFt = row.elevationFt ?? null;
    hole.playsLikeInputs.elevation = hole.elevationFt != null;
    hole.unverified = hole.unverified.filter((item) => item !== 'Scorecard has not been ingested.');
  }
  if (card.status) next.status = card.status;
  if (typeof card.synthetic === 'boolean') next.synthetic = card.synthetic;
  if (next.synthetic) next.public = false;
  next.provenance = next.provenance.filter((item) => item.id !== `${course.id}-scorecard`);
  next.provenance.push({
    id: `${course.id}-scorecard`,
    role: 'scorecard',
    attribution: 'Scorecard file supplied offline.',
    license: 'source file',
    commercialUse: 'pending',
    derivativeRestrictions: 'Do not alter printed yardages.',
    rightsState: 'unresolved',
    storage: storageRef({
      assetId: `${course.id}/scorecard.json`,
      sourceRef: `${course.id}-scorecard`,
      version: 'ingested',
      sha256: null,
      scheme: 'repo',
      note: 'Offline scorecard. No network fetch.',
    }),
  });
  return next;
}

/** Hazards come only from features already in the saved extract. */
export function applyOsmHazards(course: CoursePackage, document: OverpassDocument): CoursePackage {
  const next = JSON.parse(JSON.stringify(course)) as CoursePackage;
  const features = featuresFromOverpass(document, {
    provider: 'OpenStreetMap',
    license: 'ODbL 1.0',
    attribution: '© OpenStreetMap contributors, ODbL',
    retrievedOn: 'offline-file',
    datasetClass: 'open',
    upstreamTimestamp: null,
  });
  for (const hole of next.holes) {
    const found = features.filter((feature) => feature.holeRef === hole.hole && (feature.kind === 'bunker' || feature.kind === 'hazard'));
    for (const feature of found) {
      hole.hazards.push({ kind: feature.kind, side: 'unknown', basis: 'osm' });
    }
  }
  if (!next.provenance.some((item) => item.id === `${course.id}-osm`)) {
    next.provenance.push({
      id: `${course.id}-osm`,
      role: 'geometry',
      attribution: '© OpenStreetMap contributors, ODbL',
      license: 'ODbL 1.0',
      commercialUse: 'pending',
      derivativeRestrictions: 'Share-alike has not been reviewed by counsel.',
      rightsState: 'unresolved',
      storage: storageRef({
        assetId: `${course.id}/overpass.json`,
        sourceRef: `${course.id}-osm`,
        version: 'offline-file',
        sha256: null,
        scheme: 'repo',
        note: 'Human-saved extract. The pipeline does not call Overpass.',
      }),
    });
  }
  return next;
}

/** Write a master once. A second different body is refused and the file is left unchanged. */
export function writeMaster(mastersDir: string, assetId: string, bytes: Buffer): { sha256: string; written: boolean; path: string } {
  const path = masterPath(assetId, mastersDir);
  if (!path) throw new Error(`Master id ${assetId} is not inside ${mastersDir}`);
  const digest = sha256(bytes);
  if (existsSync(path)) {
    const existing = sha256(readFileSync(path));
    if (existing !== digest) throw new Error(`Master ${assetId} is immutable. The stored sha256 is ${existing}.`);
    return { sha256: existing, written: false, path };
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes, { flag: 'wx' });
  return { sha256: digest, written: true, path };
}

export function addQuarantinedSource(course: CoursePackage, id: string, assetId: string, reason: string): CoursePackage {
  const next = JSON.parse(JSON.stringify(course)) as CoursePackage;
  next.provenance.push({
    id,
    role: 'reference-still',
    attribution: 'Quarantined reference',
    license: 'unresolved',
    commercialUse: 'denied',
    derivativeRestrictions: 'Not for AI generation or distribution.',
    rightsState: 'quarantined',
    quarantineReason: reason,
    storage: storageRef({
      assetId,
      sourceRef: id,
      version: 'unrecorded',
      sha256: null,
      scheme: 'file',
      note: 'Kept under COOPR_MASTERS_DIR. Not a delivery file and not a generation source.',
    }),
  });
  return next;
}

export function importExternalPlate(course: CoursePackage, input: {
  mastersDir: string;
  assetId: string;
  bytes: Buffer;
  hole: number;
  view: ImageryView;
  deliveryFile: string;
  meta: AiImportMeta;
}): { course: CoursePackage; masterSha256: string } {
  for (const field of ['tool', 'promptId', 'generatedOn', 'importedBy', 'termsRef'] as const) {
    if (!input.meta[field]) throw new Error(`AI import is missing ${field}.`);
  }
  if (input.view !== 'cinematic' && input.view !== 'tactical') throw new Error('Invalid imagery view.');
  if (!course.holes.some((hole) => hole.hole === input.hole)) throw new Error(`Hole ${input.hole} is not in ${course.id}.`);
  if (!Array.isArray(input.meta.derivedFrom) || input.meta.derivedFrom.some((ref) => typeof ref !== 'string' || !ref.trim())) {
    throw new Error('AI import derivedFrom must list provenance source IDs.');
  }
  for (const ref of input.meta.derivedFrom) {
    const source = course.provenance.find((item) => item.id === ref);
    if (!source) throw new Error(`AI import source ${ref} is missing from provenance.`);
    if (source.rightsState === 'quarantined') throw new Error(`AI import source ${ref} is quarantined and cannot be used for generation or distribution.`);
  }
  const digest = sha256(input.bytes);
  const existing = [course.holes.find((hole) => hole.hole === input.hole)?.images[input.view],
    ...(course.candidates ?? []).filter((item) => item.hole === input.hole && item.view === input.view).map((item) => item.image)]
    .find((image) => image && (image.sha256 === digest || image.derivedFromSha256 === digest));
  // Re-importing known bytes must preserve rejection, approval and delivery history.
  if (existing) return { course: JSON.parse(JSON.stringify(course)) as CoursePackage, masterSha256: digest };
  const master = writeMaster(input.mastersDir, input.assetId, input.bytes);
  const next = JSON.parse(JSON.stringify(course)) as CoursePackage;
  const hole = next.holes.find((item) => item.hole === input.hole);
  if (!hole) throw new Error(`Hole ${input.hole} is not in ${course.id}.`);
  const sourceId = `${course.id}-${input.view}-${master.sha256}-import`;
  if (!next.provenance.some((item) => item.id === sourceId)) {
    next.provenance.push({
      id: sourceId,
      role: input.view,
      attribution: `Imported ${input.meta.tool} plate`,
      license: input.meta.termsRef,
      commercialUse: 'pending',
      derivativeRestrictions: 'External image. Not generated here. Not approved for overlays.',
      rightsState: 'unresolved',
      storage: storageRef({
        assetId: input.assetId,
        sourceRef: sourceId,
        version: input.meta.generatedOn,
        sha256: master.sha256,
        scheme: 'file',
        note: 'Immutable master under COOPR_MASTERS_DIR.',
      }),
    });
  }
  const image: ImageRecord = {
    view: input.view,
    file: input.deliveryFile,
    sha256: master.sha256,
    bytes: input.bytes.length,
    width: 0,
    height: 0,
    aiGenerated: true,
    captureDate: input.meta.generatedOn,
    disclosure: input.view === 'cinematic' ? 'Illustrative import. Not a measuring surface.' : 'Imported tactical plate. Overlays stay off until an independent review is approved.',
    provenanceRef: [...new Set([sourceId, ...input.meta.derivedFrom])],
    storage: storageRef({
      assetId: input.assetId,
      sourceRef: sourceId,
      version: input.meta.generatedOn,
      sha256: master.sha256,
      scheme: 'file',
      note: 'Master. The delivery file is a later derivative.',
    }),
    ai: input.meta,
    alignmentReview: { by: null, date: null, sheetSha256: null, result: 'pending', featureFidelity: 'unreviewed' },
    derivedFromSha256: master.sha256,
    recipe: null,
  };
  // Even the first image for a view is a candidate until approved AND built.
  const extension = extname(input.deliveryFile);
  const stem = extension ? input.deliveryFile.slice(0, -extension.length) : input.deliveryFile;
  image.file = `${stem}-${master.sha256.slice(0, 12)}.jpg`;
  next.candidates = [...(next.candidates ?? []), { hole: input.hole, view: input.view, sha256: image.sha256, state: 'pending', image }];
  return { course: next, masterSha256: master.sha256 };
}

export interface ReviewPoint {
  name: string;
  independent: boolean;
  usedInFit: boolean;
  source: string;
  expectedPx: [number, number];
  observedPx: [number, number];
  residualPx: number;
  pass: boolean;
}

/**
 * Checkpoints for one sheet. A cinematic plate has no georef of its own.
 * Residuals are in the rendered image's pixel space: georef pixels are scaled
 * by rendered/georef. The pass limit scales with that same factor (0.25 georef px).
 */
export function reviewPoints(hole: HolePackage, view: ImageryView = 'tactical', rendered?: { width: number; height: number }): ReviewPoint[] {
  if (view !== 'tactical') return [];
  const geo = hole.georef;
  if (!geo || geo.widthPx <= 0 || geo.heightPx <= 0) return [];
  const destW = rendered && rendered.width > 0 ? rendered.width : geo.widthPx;
  const destH = rendered && rendered.height > 0 ? rendered.height : geo.heightPx;
  const sx = destW / geo.widthPx;
  const sy = destH / geo.heightPx;
  const limit = 0.25 * Math.max(Math.abs(sx), Math.abs(sy));
  return geo.controlPoints.map((point) => {
    const observed = projectAffinePx(geo, point.lat, point.lng);
    const expectedPx: [number, number] = [point.expectedPx[0] * sx, point.expectedPx[1] * sy];
    const observedPx: [number, number] = [observed.x * sx, observed.y * sy];
    const residualPx = Math.hypot(observedPx[0] - expectedPx[0], observedPx[1] - expectedPx[1]);
    return {
      name: point.name,
      independent: point.independent,
      usedInFit: point.usedInFit,
      source: point.independent ? 'hold-out' : 'fit',
      expectedPx,
      observedPx,
      residualPx,
      pass: residualPx <= limit,
    };
  });
}

export interface BatchPlate {
  hole: number;
  view: ImageryView;
  file: string;
}

/** `hole-01-cinematic.jpg` and `hole-1-tactical.jpeg`. */
export function platesFromNames(names: readonly string[]): BatchPlate[] {
  const plates: BatchPlate[] = [];
  for (const name of names) {
    const match = /hole-0*(\d{1,2})-(cinematic|tactical)\./i.exec(name);
    if (!match) continue;
    plates.push({ hole: Number(match[1]), view: match[2]!.toLowerCase() as ImageryView, file: name });
  }
  return plates.sort((a, b) => a.hole - b.hole || a.view.localeCompare(b.view));
}

/**
 * Record only the control points the caller supplied.
 * A good fit does not approve the plate and does not invent hold-out points.
 */
export function registerControls(hole: HolePackage, imageSha256: string, controls: readonly ControlInput[], frame: {
  widthPx: number;
  heightPx: number;
  center: { lat: number; lng: number };
  matrix: { m00: number; m01: number; m10: number; m11: number };
} | null): HolePackage {
  const next = JSON.parse(JSON.stringify(hole)) as HolePackage;
  if (controls.length === 0 || !frame) {
    next.georef = null;
    next.featuresVerified = false;
    return next;
  }
  next.featuresVerified = false;
  next.georef = {
    projection: 'local_equirectangular_affine',
    bindsToImageSha256: imageSha256,
    widthPx: frame.widthPx,
    heightPx: frame.heightPx,
    center: frame.center,
    matrix: frame.matrix,
    teePx: controls.find((point) => point.name === 'tee')?.expectedPx ?? [0, 0],
    greenPx: controls.find((point) => point.name === 'green_center')?.expectedPx ?? [0, 0],
    controlPoints: controls.map((point) => ({
      name: point.name,
      lat: point.lat,
      lng: point.lng,
      expectedPx: point.expectedPx,
      usedInFit: point.usedInFit,
      independent: point.independent,
    })),
    visualApprovalSha256: null,
    geographicApprovalSha256: null,
    humanAlignment: false,
  };
  return next;
}

export function attachReviewSheet(hole: HolePackage, view: ImageryView, sheetSha256: string): HolePackage {
  const next = JSON.parse(JSON.stringify(hole)) as HolePackage;
  const image = next.images[view];
  if (!image) return next;
  image.alignmentReview = {
    by: null,
    date: null,
    sheetSha256,
    result: 'pending',
    featureFidelity: image.alignmentReview?.featureFidelity ?? 'unreviewed',
  };
  return next;
}

export function visualGateNote(): { threshold: number; score: null; autoApproved: false } {
  return { threshold: VISUAL_APPROVAL_MIN, score: null, autoApproved: false };
}

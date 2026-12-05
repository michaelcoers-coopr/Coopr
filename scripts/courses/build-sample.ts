import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { projectAffinePx } from '../../packages/course/src/package/affine';
import { recordPlateApproval, publishApprovedCandidates } from '../../packages/course/src/package/approvals';
import { sha256 } from '../../packages/course/src/package/hash';
import {
  addQuarantinedSource,
  applyOsmHazards,
  applyScorecard,
  attachReviewSheet,
  importExternalPlate,
  initCourse,
  registerControls,
  type ScorecardFile,
} from '../../packages/course/src/package/pipeline';
import { validateCourse } from '../../packages/course/src/package/validate';
import type { CoursePackage } from '../../packages/course/src/package/types';

const root = process.cwd();
const id = 'pipeline-sample';
const courseDir = join(root, 'courses', id);
const masters = process.env.COOPR_MASTERS_DIR ?? '/tmp/coopr-phase2-masters';
const holes = Array.from({ length: 18 }, (_, index) => ({
  hole: index + 1,
  par: 4,
  strokeIndex: index + 1,
  yards: { white: 300 + index },
}));
const card: ScorecardFile = {
  name: 'Pipeline Sample',
  locality: 'Nowhere',
  region: 'XX',
  country: 'US',
  lat: 47.1,
  lng: -122.2,
  timezone: 'America/Los_Angeles',
  par: 72,
  tees: [{ key: 'white', name: 'White' }],
  holes,
  discrepancies: [],
};

function jpeg(path: string, color: string) {
  mkdirSync(dirname(path), { recursive: true });
  execFileSync('python3', ['-c', `from PIL import Image\nImage.new('RGB', (64, 96), (${color})).save(${JSON.stringify(path)}, format='JPEG', quality=80, subsampling=2)\n`]);
}

const cinematicSrc = join('/tmp', 'coopr-pipeline-cinematic-src.jpg');
const tacticalSrc = join('/tmp', 'coopr-pipeline-tactical-src.jpg');
jpeg(cinematicSrc, '20, 40, 80');
jpeg(tacticalSrc, '180, 40, 40');

let course = applyScorecard(initCourse(id, 'Pipeline Sample'), card);
course = applyOsmHazards(course, {
  elements: [{
    type: 'way',
    id: 11,
    tags: { golf: 'bunker', ref: '1' },
    geometry: [{ lat: 47.11, lon: -122.23 }, { lat: 47.111, lon: -122.231 }, { lat: 47.112, lon: -122.229 }],
  }],
});
course = addQuarantinedSource(course, 'google-earth-stills', `${id}/google-earth-stills`, 'Google Earth reference. Not for AI generation or distribution.');
const meta = { tool: 'ChatGPT', promptId: 'sample-fixture', generatedOn: '2026-12-04', importedBy: 'courses:import-ai', termsRef: 'fixture-only', derivedFrom: [] as string[] };
course = importExternalPlate(course, {
  mastersDir: masters,
  assetId: `${id}/masters/hole-01-cinematic.jpg`,
  bytes: readFileSync(cinematicSrc),
  hole: 1,
  view: 'cinematic',
  deliveryFile: `courses/${id}/delivery/hole-01-cinematic.jpg`,
  meta,
}).course;
course = importExternalPlate(course, {
  mastersDir: masters,
  assetId: `${id}/masters/hole-01-tactical.jpg`,
  bytes: readFileSync(tacticalSrc),
  hole: 1,
  view: 'tactical',
  deliveryFile: `courses/${id}/delivery/hole-01-tactical.jpg`,
  meta: { ...meta, promptId: 'sample-fixture-tactical' },
}).course;

// Explicit approvals apply only to these synthetic test plates, never real assets.
for (const view of ['cinematic', 'tactical'] as const) {
  course = recordPlateApproval(course, { hole: 1, view, gate: 'visual', by: 'synthetic-fixture', note: 'Synthetic fixture only', date: '2026-12-04' });
}
course = publishApprovedCandidates(course);
const regenerated: string[] = [];
for (const image of Object.values(course.holes[0]!.images)) {
  if (!image) continue;
  const master = join(masters, image.storage.assetId);
  const delivery = join(root, image.file);
  const thumb = delivery.replace(/\.jpg$/, '-thumb.jpg');
  const report = `${delivery}.opt.json`;
  mkdirSync(dirname(delivery), { recursive: true });
  execFileSync('python3', [join(root, 'scripts/courses/pillow_opt.py'), master, delivery, thumb, report, '800000']);
  const body = JSON.parse(readFileSync(report, 'utf8')) as { regenerated: string[]; deliverySha256?: string };
  const bytes = readFileSync(delivery);
  image.sha256 = sha256(bytes);
  image.bytes = bytes.length;
  image.width = 64;
  image.height = 96;
  image.recipe = 'pillow-jpeg-q80-box1080x1920@2';
  image.derivedFromSha256 = sha256(readFileSync(master));
  regenerated.push(...body.regenerated.map((path) => path.startsWith(root) ? path.slice(root.length + 1) : path));
}

const frame = {
  widthPx: 64,
  heightPx: 96,
  center: { lat: 47.12, lng: -122.24 },
  matrix: { m00: 1, m01: 0, m10: 0, m11: 1 },
};
const controls = [
  { name: 'tee', lat: 47.12, lng: -122.24, usedInFit: true, independent: false, source: 'survey' },
  { name: 'bunker', lat: 47.1204, lng: -122.2404, usedInFit: false, independent: true, source: 'licensed-naip' },
].map((point) => {
  const hit = projectAffinePx(frame, point.lat, point.lng);
  return { ...point, expectedPx: [hit.x, hit.y] as [number, number] };
});
const tactical = course.holes[0]!.images.tactical!;
course.holes[0] = registerControls(course.holes[0]!, tactical.sha256, controls, frame);
const sheet = join(courseDir, 'review', 'hole-01-tactical.png');
const sheetMeta = join(courseDir, 'review', 'hole-01-tactical.json');
mkdirSync(dirname(sheetMeta), { recursive: true });
writeFileSync(sheetMeta, JSON.stringify({
  title: 'Pipeline Sample hole 1 tactical',
  points: controls,
  result: 'pending',
}, null, 2));
const digest = execFileSync('python3', [join(root, 'scripts/courses/review_sheet.py'), join(root, tactical.file), sheet, sheetMeta], { encoding: 'utf8' }).trim();
course.holes[0] = attachReviewSheet(course.holes[0]!, 'tactical', digest);
const report = validateCourse(course);
if (report.errors.length > 0) {
  for (const error of report.errors) console.error(error);
  process.exit(1);
}
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
writeFileSync(join(courseDir, 'package.json'), json(course));
const { holes: holeRows, ...header } = course;
writeFileSync(join(courseDir, 'course.json'), json(header));
for (const hole of holeRows) {
  const dir = join(courseDir, `hole-${String(hole.hole).padStart(2, '0')}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'metadata.json'), json(hole));
}
writeFileSync(join(courseDir, 'validation-report.json'), json(report));
writeFileSync(join(courseDir, 'manifest.json'), json({
  id,
  version: course.version,
  synthetic: true,
  public: false,
  files: Object.values(course.holes[0]!.images).filter((image) => image != null).map((image) => ({
    hole: 1, view: image!.view, file: image!.file, sha256: image!.sha256, bytes: image!.bytes,
  })),
}));
writeFileSync(join(courseDir, 'optimization-report.json'), json({ id, regenerated, visualScore: null, visualThreshold: 90, autoApproved: false }));
writeFileSync(join(courseDir, 'import-report.json'), json({
  id,
  tool: 'ChatGPT',
  generatedHere: false,
  overlays: report.holes[0]!.geographicOverlays,
  reviewSheet: 'courses/pipeline-sample/review/hole-01-tactical.png',
  reviewSheetSha256: digest,
}));
console.log(`sample ${id} errors=${report.errors.length} overlays=${report.holes[0]!.geographicOverlays} sheet=${digest}`);

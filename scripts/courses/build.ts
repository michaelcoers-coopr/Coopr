import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { HIGH_CEDARS_AERIAL_ROWS } from '../../apps/mobile/src/aerial/high-cedars-georef';
import { assembleAuburn, assembleHighCedars, assembleSampleLinks, withBaselineApprovals, type AssetFact, type GeorefRow } from '../../packages/course/src/package/assemble';
import { COMBINED_HASH_ENCODING, COMBINED_HASH_INPUTS, combinedBuildHash, sha256 } from '../../packages/course/src/package/hash';
import { commitStaged, publicationErrors } from '../../packages/course/src/package/publish';
import { publishApprovedCandidates } from '../../packages/course/src/package/approvals';
import { playerCourse, reconcileDelivery } from '../../packages/course/src/package/persist';
import { renderImageModule, renderRegistryModule, renderScorecardModule, stampVersion } from '../../packages/course/src/package/render-registry';
import { checkDeliveredFiles, validateCourse } from '../../packages/course/src/package/validate';
import type { CoursePackage } from '../../packages/course/src/package/types';

const repoRoot = process.cwd();
const coursesArg = process.argv.indexOf('--root');
const coursesDir = coursesArg >= 0 ? resolve(process.argv[coursesArg + 1] ?? '') : join(repoRoot, 'courses');
const publishRoot = coursesArg >= 0 ? dirname(coursesDir) : repoRoot;

function jpegSize(buf: Buffer): { width: number; height: number } {
  let offset = 2;
  while (offset < buf.length) {
    if (buf[offset] !== 0xff) break;
    const marker = buf[offset + 1]!;
    if (marker === 0xc0 || marker === 0xc2) {
      return { height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7) };
    }
    offset += 2 + buf.readUInt16BE(offset + 2);
  }
  throw new Error('JPEG size marker missing');
}

function fact(file: string): AssetFact {
  const buf = readFileSync(join(repoRoot, file));
  const size = jpegSize(buf);
  return { file, sha256: sha256(buf), bytes: buf.length, width: size.width, height: size.height };
}

function facts(pattern: (hole: number) => string): Record<number, AssetFact> {
  const out: Record<number, AssetFact> = {};
  for (let hole = 1; hole <= 18; hole += 1) out[hole] = fact(pattern(hole));
  return out;
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function readPrevious(id: string): CoursePackage | null {
  const path = join(coursesDir, id, 'package.json');
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8')) as CoursePackage;
}

function readBytes(file: string): Buffer | null {
  const published = join(publishRoot, file);
  if (existsSync(published)) return readFileSync(published);
  const repoFile = join(repoRoot, file);
  if (repoFile !== published && existsSync(repoFile)) return readFileSync(repoFile);
  return null;
}

const adapters = new Map<string, CoursePackage>([
  ['auburn', withBaselineApprovals(assembleAuburn(facts((hole) => `apps/mobile/assets/courses/auburn/auburn-${hole}.jpg`)), 'cinematic', 'Shipped Auburn illustration. Approved baseline.')],
  ['high-cedars', withBaselineApprovals(assembleHighCedars(facts((hole) => `apps/mobile/assets/aerials/corrected/hole${hole}.jpg`), HIGH_CEDARS_AERIAL_ROWS as unknown as GeorefRow[]), 'tactical', 'Shipped High Cedars NAIP aerial. Approved baseline.')],
  ['sample-links', assembleSampleLinks()],
]);
const discovered = readdirSync(coursesDir).filter((name) => existsSync(join(coursesDir, name, 'package.json'))).sort();
const assembled = discovered.flatMap((id) => {
  if (adapters.has(id)) return [adapters.get(id)!];
  const stored = JSON.parse(readFileSync(join(coursesDir, id, 'package.json'), 'utf8')) as CoursePackage;
  if (stored.status === 'draft') return [];
  return [stored];
});
const reconciled = assembled.map((course) => reconcileDelivery(readPrevious(course.id), adapters.get(course.id) ?? course));
const keptBack = reconciled.flatMap((item) => item.issues);
if (keptBack.length > 0) {
  for (const error of keptBack) console.error(`ERROR ${error.id} ${error.scope}: ${error.message}`);
  console.error('courses:build refused to publish. A changed delivery file needs a new approval.');
  process.exit(1);
}
const courses = reconciled.map((item) => stampVersion(publishApprovedCandidates(item.course), readPrevious(item.course.id)));
const diskIssues = courses.flatMap((course) => checkDeliveredFiles(course, readBytes).issues);
const errors = publicationErrors(courses, diskIssues);
if (errors.length > 0) {
  for (const error of errors) console.error(`ERROR ${error.id} ${error.scope}: ${error.message}`);
  console.error(`courses:build refused to publish ${errors.length} validation error${errors.length === 1 ? '' : 's'}`);
  process.exit(1);
}

const files = new Map<string, string>();
for (const course of courses) {
  const { holes, ...header } = course;
  const dir = `courses/${course.id}`;
  files.set(`${dir}/course.json`, json(header));
  for (const hole of holes) files.set(`${dir}/hole-${String(hole.hole).padStart(2, '0')}/metadata.json`, json(hole));
  files.set(`${dir}/package.json`, json(course));
  const report = validateCourse(course);
  files.set(`${dir}/validation-report.json`, json(report));
  const listed = holes.flatMap((hole) => Object.values(hole.images).filter((image) => image != null).map((image) => ({
    hole: hole.hole, view: image!.view, file: image!.file, sha256: image!.sha256, bytes: image!.bytes,
  })));
  files.set(`${dir}/manifest.json`, json({
    id: course.id, version: course.version, contentHash: course.contentHash, delivery: course.delivery, files: listed, bytes: report.bytes,
  }));
  const versionsPath = join(publishRoot, dir, 'versions.json');
  const versions = existsSync(versionsPath) ? JSON.parse(readFileSync(versionsPath, 'utf8')) as { version: string; contentHash: string }[] : [];
  if (!versions.some((item) => item.contentHash === course.contentHash)) {
    versions.push({ version: course.version, contentHash: course.contentHash });
    files.set(`${dir}/versions/${course.version}.json`, json(course));
  }
  files.set(`${dir}/versions.json`, json(versions));
  console.log(`${course.id} ${course.version} 0 errors, ${report.warnings.length} warnings, ${report.bytes} bytes`);
}
files.set('courses/registry.json', json(courses.map((course) => ({
  id: course.id, version: course.version, contentHash: course.contentHash, status: course.status, public: course.public, synthetic: course.synthetic,
}))));
const playerFacing = courses.map((course) => playerCourse(course, adapters.get(course.id) ?? null));
const shipped = playerFacing.filter((course) => course.public && !course.synthetic && course.status === 'shipped');
files.set('apps/mobile/src/courses/generated/registry.ts', renderRegistryModule(playerFacing));
files.set('apps/mobile/src/courses/generated/images.ts', renderImageModule(playerFacing));
files.set('apps/mobile/src/courses/generated/scorecards.ts', renderScorecardModule(courses));
// Until the High Cedars rights review is complete, keep its card and geometry
// while omitting both the images and their metadata from the public modules.
const publicCourses = shipped.map(course => course.id !== 'high-cedars' ? course : {
  ...course,
  attribution: { ...course.attribution, short: '', long: '' },
  holes: course.holes.map(hole => ({ ...hole, images: {} })),
});
files.set('apps/mobile/src/courses/generated/registry.shipped.ts', renderRegistryModule(publicCourses));
files.set('apps/mobile/src/courses/generated/images.shipped.ts', renderImageModule(publicCourses));
files.set('apps/mobile/src/courses/generated/scorecards.shipped.ts', renderScorecardModule(shipped));
const hash = combinedBuildHash(COMBINED_HASH_INPUTS.map((path) => ({ path, body: files.get(path) ?? '' })));
files.set('courses/build-proof.json', json({
  algorithm: 'sha256',
  encoding: COMBINED_HASH_ENCODING,
  inputs: COMBINED_HASH_INPUTS,
  hash,
  supersedes: '44523452 hashed a different file list, including build-proof.json, before the typed registry was written. It is not a digest of the committed tree.',
}));
commitStaged(publishRoot, [...files].map(([path, body]) => ({ path, body })));
console.log(`combined ${hash}`);

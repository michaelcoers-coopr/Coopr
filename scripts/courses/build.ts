import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { HIGH_CEDARS_AERIAL_ROWS } from '../../apps/mobile/src/aerial/high-cedars-georef';
import { assembleAuburn, assembleHighCedars, assembleSampleLinks, type AssetFact, type GeorefRow } from '../../packages/course/src/package/assemble';
import { renderImageModule, renderRegistryModule, sha256, stampVersion } from '../../packages/course/src/package/render-registry';
import { validateCourse } from '../../packages/course/src/package/validate';
import type { CoursePackage } from '../../packages/course/src/package/types';

const root = process.cwd();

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
  const buf = readFileSync(join(root, file));
  const size = jpegSize(buf);
  return { file, sha256: sha256(buf), bytes: buf.length, width: size.width, height: size.height };
}

function facts(pattern: (hole: number) => string): Record<number, AssetFact> {
  const out: Record<number, AssetFact> = {};
  for (let hole = 1; hole <= 18; hole += 1) out[hole] = fact(pattern(hole));
  return out;
}

function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function readPrevious(id: string): CoursePackage | null {
  const path = join(root, 'courses', id, 'package.json');
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8')) as CoursePackage;
}

function writeCourse(course: CoursePackage) {
  const dir = join(root, 'courses', course.id);
  const { holes, ...header } = course;
  writeJson(join(dir, 'course.json'), header);
  for (const hole of holes) writeJson(join(dir, `hole-${String(hole.hole).padStart(2, '0')}`, 'metadata.json'), hole);
  writeJson(join(dir, 'package.json'), course);
  const report = validateCourse(course);
  writeJson(join(dir, 'validation-report.json'), report);
  const files = holes.flatMap((hole) => Object.values(hole.images).filter((image) => image != null).map((image) => ({
    hole: hole.hole,
    view: image!.view,
    file: image!.file,
    sha256: image!.sha256,
    bytes: image!.bytes,
  })));
  const versionsPath = join(dir, 'versions.json');
  const versions = existsSync(versionsPath) ? JSON.parse(readFileSync(versionsPath, 'utf8')) as { version: string; contentHash: string }[] : [];
  if (!versions.some((item) => item.contentHash === course.contentHash)) {
    versions.push({ version: course.version, contentHash: course.contentHash });
    writeJson(join(dir, 'versions', `${course.version}.json`), course);
  }
  writeJson(versionsPath, versions);
  writeJson(join(dir, 'manifest.json'), {
    id: course.id,
    version: course.version,
    contentHash: course.contentHash,
    delivery: course.delivery,
    files,
    bytes: report.bytes,
  });
  if (report.errors.length > 0) {
    console.error(`${course.id} has ${report.errors.length} validation errors`);
    for (const error of report.errors) console.error(`  ${error.id} ${error.scope}: ${error.message}`);
  }
  console.log(`${course.id} ${course.version} ${report.errors.length} errors, ${report.warnings.length} warnings, ${report.bytes} bytes`);
}

const auburn = stampVersion(assembleAuburn(facts((hole) => `apps/mobile/assets/courses/auburn/auburn-${hole}.jpg`)), readPrevious('auburn'));
const highCedars = stampVersion(assembleHighCedars(facts((hole) => `apps/mobile/assets/aerials/corrected/hole${hole}.jpg`), HIGH_CEDARS_AERIAL_ROWS as unknown as GeorefRow[]), readPrevious('high-cedars'));
const sample = stampVersion(assembleSampleLinks(), readPrevious('sample-links'));
const courses = [auburn, highCedars, sample];
for (const course of courses) writeCourse(course);
writeJson(join(root, 'courses', 'registry.json'), courses.map((course) => ({
  id: course.id,
  version: course.version,
  contentHash: course.contentHash,
  status: course.status,
  public: course.public,
  synthetic: course.synthetic,
})));
mkdirSync(join(root, 'apps/mobile/src/courses/generated'), { recursive: true });
writeFileSync(join(root, 'apps/mobile/src/courses/generated/registry.ts'), renderRegistryModule(courses));
writeFileSync(join(root, 'apps/mobile/src/courses/generated/images.ts'), renderImageModule(courses));
writeJson(join(root, 'courses', 'build-proof.json'), courses.map((course) => ({ id: course.id, version: course.version, contentHash: course.contentHash })));

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { sha256 } from '../../packages/course/src/package/hash';
import { assertMastersOutsideRepo, MASTERS_DIR_ENV, resolveDelivery } from '../../packages/course/src/package/masters';
import {
  addQuarantinedSource,
  applyOsmHazards,
  applyScorecard,
  attachReviewSheet,
  importExternalPlate,
  initCourse,
  platesFromNames,
  registerControls,
  reviewPoints,
  writeMaster,
  type ControlInput,
  type ScorecardFile,
} from '../../packages/course/src/package/pipeline';
import { plateVisuallyApproved } from '../../packages/course/src/package/persist';
import { validateCourse } from '../../packages/course/src/package/validate';
import type { AiImportMeta, CoursePackage, ImageryView } from '../../packages/course/src/package/types';

const root = process.cwd();
const [command, ...rest] = process.argv.slice(2);

function flag(name: string): string | null {
  const index = rest.indexOf(name);
  return index >= 0 ? rest[index + 1] ?? null : null;
}

function coursePath(id: string): string {
  return join(flag('--root') ?? join(root, 'courses'), id, 'package.json');
}

function readCourse(id: string): CoursePackage {
  return JSON.parse(readFileSync(coursePath(id), 'utf8')) as CoursePackage;
}

function writeCourse(course: CoursePackage) {
  const path = coursePath(course.id);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(course, null, 2)}\n`);
}

function outputFile(file: string): string {
  if (file.startsWith('/')) return file;
  const coursesRoot = flag('--root');
  if (coursesRoot && file.startsWith('courses/')) return join(resolve(coursesRoot), file.slice('courses/'.length));
  return resolveDelivery(root, file);
}

function masters(): string {
  const dir = flag('--masters') ?? process.env[MASTERS_DIR_ENV];
  if (!dir) throw new Error('Set COOPR_MASTERS_DIR or pass --masters. Masters stay outside the repo.');
  assertMastersOutsideRepo(dir, root);
  return resolve(dir);
}

function optimizeCourse(course: CoursePackage, candidateFiles?: Set<string>): string[] {
  const regenerated: string[] = [];
  for (const hole of course.holes) {
    for (const image of Object.values(hole.images)) {
      if (candidateFiles) continue;
      if (!image?.storage.assetId || image.storage.scheme !== 'file') continue;
      const master = join(masters(), image.storage.assetId);
      if (!existsSync(master)) continue;
      const delivery = outputFile(image.file);
      const thumb = delivery.replace(/\.jpe?g$/, '-thumb.jpg');
      const report = `${delivery}.opt.json`;
      mkdirSync(dirname(delivery), { recursive: true });
      execFileSync('python3', [join(root, 'scripts/courses/pillow_opt.py'), master, delivery, thumb, report, '800000']);
      const body = JSON.parse(readFileSync(report, 'utf8')) as { regenerated: string[]; deliverySha256?: string; width?: number; height?: number };
      if (body.deliverySha256) {
        const previousSha = image.sha256;
        const bytes = readFileSync(delivery);
        image.sha256 = body.deliverySha256;
        image.bytes = bytes.length;
        image.width = body.width && body.width > 0 ? body.width : image.width;
        image.height = body.height && body.height > 0 ? body.height : image.height;
        image.recipe = 'pillow-jpeg-q80-box1080x1920@2';
        image.derivedFromSha256 = sha256(readFileSync(master));
        if (previousSha !== image.sha256 && hole.georef?.bindsToImageSha256 === previousSha && image.view === 'tactical') {
          hole.georef.bindsToImageSha256 = image.sha256;
          hole.georef.visualApprovalSha256 = null;
          hole.georef.geographicApprovalSha256 = null;
          hole.georef.humanAlignment = false;
        }
      }
      regenerated.push(...body.regenerated);
    }
  }
  for (const candidate of course.candidates ?? []) {
    const image = candidate.image;
    if (candidateFiles && !candidateFiles.has(image.file)) continue;
    if (!image.storage.assetId || image.storage.scheme !== 'file') continue;
    const master = join(masters(), image.storage.assetId);
    if (!existsSync(master)) continue;
    const delivery = outputFile(image.file);
    const thumb = delivery.replace(/\.jpe?g$/, '-thumb.jpg');
    const report = `${delivery}.opt.json`;
    mkdirSync(dirname(delivery), { recursive: true });
    execFileSync('python3', [join(root, 'scripts/courses/pillow_opt.py'), master, delivery, thumb, report, '800000']);
    const body = JSON.parse(readFileSync(report, 'utf8')) as { regenerated: string[]; deliverySha256?: string; width?: number; height?: number };
    if (body.deliverySha256) {
      const bytes = readFileSync(delivery);
      image.sha256 = body.deliverySha256;
      candidate.sha256 = body.deliverySha256;
      image.bytes = bytes.length;
      image.width = body.width && body.width > 0 ? body.width : image.width;
      image.height = body.height && body.height > 0 ? body.height : image.height;
      image.recipe = 'pillow-jpeg-q80-box1080x1920@2';
      image.derivedFromSha256 = sha256(readFileSync(master));
    }
    regenerated.push(...body.regenerated);
  }
  return regenerated;
}

function writeSheet(course: CoursePackage, holeNumber: number, view: ImageryView, imageFile: string) {
  const hole = course.holes.find((item) => item.hole === holeNumber);
  if (!hole) return;
  const candidate = (course.candidates ?? []).find((item) => item.hole === holeNumber && item.view === view && item.image.file === imageFile);
  const image = candidate?.image ?? hole.images[view];
  const rendered = image && image.width > 0 && image.height > 0 ? { width: image.width, height: image.height } : undefined;
  const matchingGeoref = image && hole.georef?.bindsToImageSha256 === image.sha256;
  const points = matchingGeoref ? reviewPoints(hole, view, rendered) : [];
  const sha = image?.sha256 ?? 'unknown';
  const status = candidate?.state === 'rejected' ? 'rejected' : image && plateVisuallyApproved(course, holeNumber, view, image.sha256) ? 'approved' : 'pending';
  const stem = `hole-${String(holeNumber).padStart(2, '0')}-${view}-${sha.slice(0, 12)}`;
  const sheet = join(dirname(coursePath(course.id)), 'review', `${stem}.png`);
  const metaPath = join(dirname(sheet), `${stem}.json`);
  mkdirSync(dirname(metaPath), { recursive: true });
  writeFileSync(metaPath, JSON.stringify({
    title: `${course.id} hole ${holeNumber} ${view}`,
    sha256: sha,
    status,
    points,
    result: status,
    note: view === 'cinematic' ? 'no georef, illustrative' : !matchingGeoref ? 'No registration bound to this image. Alignment has not been evaluated.' : `Pixel space: rendered delivery ${rendered?.width ?? 'georef'}x${rendered?.height ?? 'georef'}. Residuals are in that space.`,
    pixelSpace: rendered ?? null,
  }, null, 2));
  const digest = execFileSync('python3', [join(root, 'scripts/courses/review_sheet.py'), outputFile(imageFile), sheet, metaPath], { encoding: 'utf8' }).trim();
  if (candidate && candidate.state === 'pending') {
    candidate.image.alignmentReview = { by: null, date: null, sheetSha256: digest, result: 'pending', featureFidelity: candidate.image.alignmentReview?.featureFidelity ?? 'unreviewed' };
    return;
  }
  const updated = attachReviewSheet(hole, view, digest);
  course.holes = course.holes.map((item) => (item.hole === holeNumber ? updated : item));
}

function importOne(course: CoursePackage, plate: { hole: number; view: ImageryView; file: string; assetId?: string; delivery?: string }, meta: AiImportMeta): CoursePackage {
  const bytes = readFileSync(plate.file);
  const digest = sha256(bytes).slice(0, 12);
  const asset = plate.assetId ?? `${course.id}/masters/hole-${String(plate.hole).padStart(2, '0')}-${plate.view}-${digest}.jpg`;
  const delivery = plate.delivery ?? `courses/${course.id}/delivery/hole-${String(plate.hole).padStart(2, '0')}-${plate.view}.jpg`;
  return importExternalPlate(course, { mastersDir: masters(), assetId: asset, bytes, hole: plate.hole, view: plate.view, deliveryFile: delivery, meta }).course;
}

const flagValues = new Set(['--root', '--masters', '--card', '--osm', '--source', '--file', '--meta', '--hole', '--view', '--controls', '--asset', '--delivery', '--manifest', '--dir'].flatMap((name) => {
  const value = flag(name);
  return value ? [value] : [];
}));
const id = rest.find((arg) => !arg.startsWith('--') && !flagValues.has(arg));

if (!command || !id) {
  console.error('Usage: pipeline-cli.ts <init|ingest-geo|ingest-imagery|import-ai|register|optimize> <id>');
  console.error('Batch import: courses:import-ai -- <id> --manifest plates.json');
  console.error('         or: courses:import-ai -- <id> --dir ./plates --meta ai.json');
  process.exit(1);
}

if (command === 'init') {
  const mastersDir = flag('--masters') ?? process.env[MASTERS_DIR_ENV];
  if (mastersDir) assertMastersOutsideRepo(mastersDir, root);
  if (existsSync(coursePath(id))) {
    console.error(`${id} already has a package. Init will not overwrite it.`);
    process.exit(1);
  }
  writeCourse(initCourse(id, id));
  console.log(`draft ${id} public=false`);
} else if (command === 'ingest-geo') {
  const card = JSON.parse(readFileSync(flag('--card')!, 'utf8')) as ScorecardFile;
  let course = applyScorecard(readCourse(id), card);
  const osm = flag('--osm');
  if (osm) course = applyOsmHazards(course, JSON.parse(readFileSync(osm, 'utf8')));
  writeCourse(course);
  console.log(`ingested ${id} holes=${course.holes.length}`);
} else if (command === 'ingest-imagery') {
  const source = flag('--source')!;
  const asset = flag('--asset') ?? `${id}/originals/${source.split('/').pop()}`;
  const bytes = readFileSync(source);
  const saved = writeMaster(masters(), asset, bytes);
  let course = readCourse(id);
  const quarantine = flag('--quarantine');
  if (quarantine) course = addQuarantinedSource(course, quarantine, asset, 'Quarantined at ingest. Not for generation or distribution.');
  writeCourse(course);
  console.log(`${saved.written ? 'wrote' : 'kept'} ${asset} ${saved.sha256}`);
} else if (command === 'import-ai') {
  let course = readCourse(id);
  const jobs: { hole: number; view: ImageryView; file: string; assetId?: string; delivery?: string }[] = [];
  let meta: AiImportMeta;
  if (flag('--manifest')) {
    const body = JSON.parse(readFileSync(flag('--manifest')!, 'utf8')) as { meta: AiImportMeta; plates: typeof jobs };
    meta = body.meta;
    jobs.push(...body.plates);
  } else if (flag('--dir')) {
    const folder = flag('--dir')!;
    meta = JSON.parse(readFileSync(flag('--meta')!, 'utf8')) as AiImportMeta;
    for (const plate of platesFromNames(readdirSync(folder))) jobs.push({ ...plate, file: join(folder, plate.file) });
  } else {
    meta = JSON.parse(readFileSync(flag('--meta')!, 'utf8')) as AiImportMeta;
    jobs.push({ hole: Number(flag('--hole')), view: flag('--view') as ImageryView, file: flag('--file')!, assetId: flag('--asset') ?? undefined, delivery: flag('--delivery') ?? undefined });
  }
  const added: { hole: number; view: ImageryView; file: string }[] = [];
  for (const job of jobs) {
    const count = course.candidates?.length ?? 0;
    course = importOne(course, job, meta);
    if ((course.candidates?.length ?? 0) > count) {
      const candidate = course.candidates!.at(-1)!;
      added.push({ hole: candidate.hole, view: candidate.view, file: candidate.image.file });
    }
  }
  const regenerated = added.length ? optimizeCourse(course, new Set(added.map((item) => item.file))) : [];
  for (const job of added) writeSheet(course, job.hole, job.view, job.file);
  if (added.length) writeCourse(course);
  console.log(`imported ${added.length} new plates for ${id}; ${jobs.length - added.length} unchanged; optimize regenerated ${regenerated.length}; overlays stay off until the alignment gate passes`);
} else if (command === 'register') {
  const holeNumber = Number(flag('--hole'));
  const controls = JSON.parse(readFileSync(flag('--controls')!, 'utf8')) as { controls: ControlInput[]; frame: { widthPx: number; heightPx: number; center: { lat: number; lng: number }; matrix: { m00: number; m01: number; m10: number; m11: number } } | null };
  const course = readCourse(id);
  const hole = course.holes.find((item) => item.hole === holeNumber)!;
  const image = hole.images.tactical;
  if (!image) throw new Error('No tactical plate to register.');
  const registered = registerControls(hole, image.sha256, controls.controls, controls.frame);
  course.holes = course.holes.map((item) => (item.hole === holeNumber ? registered : item));
  writeSheet(course, holeNumber, 'tactical', image.file);
  writeCourse(course);
  const report = validateCourse(course);
  console.log(`registered hole ${holeNumber} overlays=${report.holes[holeNumber - 1]!.geographicOverlays} points=${controls.controls.length}`);
} else if (command === 'optimize') {
  const course = readCourse(id);
  const regenerated = optimizeCourse(course);
  writeCourse(course);
  const summary = { id, regenerated, visualScore: null, visualThreshold: 90 };
  writeFileSync(join(dirname(coursePath(id)), 'optimization-report.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`optimize ${id} regenerated=${regenerated.length}`);
} else {
  console.error(`Unknown command ${command}`);
  process.exit(1);
}

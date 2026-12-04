import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { sha256 } from '../../packages/course/src/package/hash';
import { MASTERS_DIR_ENV } from '../../packages/course/src/package/masters';
import {
  addQuarantinedSource,
  applyOsmHazards,
  applyScorecard,
  attachReviewSheet,
  importExternalPlate,
  initCourse,
  registerControls,
  writeMaster,
  type ControlInput,
  type ScorecardFile,
} from '../../packages/course/src/package/pipeline';
import { validateCourse } from '../../packages/course/src/package/validate';
import type { CoursePackage, ImageryView } from '../../packages/course/src/package/types';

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

function masters(): string {
  const dir = flag('--masters') ?? process.env[MASTERS_DIR_ENV];
  if (!dir) throw new Error('Set COOPR_MASTERS_DIR or pass --masters. Masters stay outside the repo.');
  return resolve(dir);
}

const id = rest.find((arg) => !arg.startsWith('--') && arg !== flag('--root') && arg !== flag('--masters') && arg !== flag('--card') && arg !== flag('--osm') && arg !== flag('--source') && arg !== flag('--file') && arg !== flag('--meta') && arg !== flag('--hole') && arg !== flag('--view') && arg !== flag('--controls') && arg !== flag('--asset') && arg !== flag('--delivery'));

if (!command || !id) {
  console.error('Usage: pipeline-cli.ts <init|ingest-geo|ingest-imagery|import-ai|register|optimize> <id> [--masters dir]');
  process.exit(1);
}

if (command === 'init') {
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
  const view = flag('--view') as ImageryView;
  const hole = Number(flag('--hole'));
  const file = flag('--file')!;
  const meta = JSON.parse(readFileSync(flag('--meta')!, 'utf8'));
  const asset = flag('--asset') ?? `${id}/masters/hole-${String(hole).padStart(2, '0')}-${view}.jpg`;
  const delivery = flag('--delivery') ?? `courses/${id}/delivery/hole-${String(hole).padStart(2, '0')}-${view}.jpg`;
  const imported = importExternalPlate(readCourse(id), { mastersDir: masters(), assetId: asset, bytes: readFileSync(file), hole, view, deliveryFile: delivery, meta });
  const sheet = join(dirname(coursePath(id)), 'review', `hole-${String(hole).padStart(2, '0')}-${view}.png`);
  const metaPath = join(dirname(sheet), 'sheet.json');
  mkdirSync(dirname(metaPath), { recursive: true });
  writeFileSync(metaPath, JSON.stringify({ title: `${id} hole ${hole} ${view}`, points: [], result: 'pending' }));
  const digest = execFileSync('python3', [join(root, 'scripts/courses/review_sheet.py'), file, sheet, metaPath], { encoding: 'utf8' }).trim();
  const holeRow = attachReviewSheet(imported.course.holes.find((item) => item.hole === hole)!, view, digest);
  imported.course.holes = imported.course.holes.map((item) => (item.hole === hole ? holeRow : item));
  writeCourse(imported.course);
  console.log(`imported ${id} hole ${hole} ${view} master ${imported.masterSha256} sheet ${digest} overlays=off`);
} else if (command === 'register') {
  const holeNumber = Number(flag('--hole'));
  const controls = JSON.parse(readFileSync(flag('--controls')!, 'utf8')) as { controls: ControlInput[]; frame: { widthPx: number; heightPx: number; center: { lat: number; lng: number }; matrix: { m00: number; m01: number; m10: number; m11: number } } | null };
  const course = readCourse(id);
  const hole = course.holes.find((item) => item.hole === holeNumber)!;
  const image = hole.images.tactical;
  if (!image) throw new Error('No tactical plate to register.');
  const registered = registerControls(hole, image.sha256, controls.controls, controls.frame);
  course.holes = course.holes.map((item) => (item.hole === holeNumber ? registered : item));
  writeCourse(course);
  const report = validateCourse(course);
  console.log(`registered hole ${holeNumber} overlays=${report.holes[holeNumber - 1]!.geographicOverlays} points=${controls.controls.length}`);
} else if (command === 'optimize') {
  const course = readCourse(id);
  const regenerated: string[] = [];
  for (const hole of course.holes) {
    for (const image of Object.values(hole.images)) {
      if (!image?.storage.assetId || image.storage.scheme !== 'file') continue;
      const master = join(masters(), image.storage.assetId);
      if (!existsSync(master)) continue;
      const delivery = join(root, image.file);
      const thumb = delivery.replace(/\.jpg$/, '-thumb.jpg');
      const report = delivery + '.opt.json';
      execFileSync('python3', [join(root, 'scripts/courses/pillow_opt.py'), master, delivery, thumb, report, '800000']);
      const body = JSON.parse(readFileSync(report, 'utf8')) as { regenerated: string[]; deliverySha256?: string };
      if (body.deliverySha256) {
        const bytes = readFileSync(delivery);
        image.sha256 = body.deliverySha256;
        image.bytes = bytes.length;
        image.recipe = 'pillow-jpeg-q80-max1080@1';
        image.derivedFromSha256 = sha256(readFileSync(master));
      }
      regenerated.push(...body.regenerated);
    }
  }
  writeCourse(course);
  const summary = { id, regenerated, visualScore: null, visualThreshold: 90 };
  writeFileSync(join(dirname(coursePath(id)), 'optimization-report.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`optimize ${id} regenerated=${regenerated.length}`);
} else {
  console.error(`Unknown command ${command}`);
  process.exit(1);
}

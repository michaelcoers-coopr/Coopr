import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import type { CoursePackage, ImageryView } from '../../packages/course/src/package/types';
import { sha256 } from '../../packages/course/src/package/hash';

/** Rewrite the sheet for this sha. Older sheets for other shas stay where they are. */
export function refreshSheetStatus(coursesDir: string, id: string, hole: number, view: ImageryView, sha: string, status: 'pending' | 'approved' | 'rejected'): void {
  const stem = `hole-${String(hole).padStart(2, '0')}-${view}-${sha.slice(0, 12)}`;
  const metaPath = join(coursesDir, id, 'review', `${stem}.json`);
  if (!existsSync(metaPath)) return;
  const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as { status?: string; sha256?: string; result?: string };
  meta.status = status;
  meta.sha256 = sha;
  meta.result = status;
  writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`);
  const course = JSON.parse(readFileSync(join(coursesDir, id, 'package.json'), 'utf8')) as CoursePackage;
  const row = course.holes.find((item) => item.hole === hole);
  const image = row?.images[view]?.sha256 === sha ? row.images[view] : (course.candidates ?? []).find((item) => item.hole === hole && item.view === view && item.sha256 === sha)?.image;
  if (!image) return;
  const file = isAbsolute(image.file) ? image.file : image.file.startsWith('courses/') ? join(coursesDir, image.file.slice('courses/'.length)) : resolve(image.file);
  if (!existsSync(file)) return;
  const png = join(dirname(metaPath), `${stem}.png`);
  execFileSync('python3', [resolve('scripts/courses/review_sheet.py'), file, png, metaPath]);
  if (image.alignmentReview) {
    image.alignmentReview.sheetSha256 = sha256(readFileSync(png));
    writeFileSync(join(coursesDir, id, 'package.json'), `${JSON.stringify(course, null, 2)}\n`);
  }
}

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { validateCourse, validateLibrary, checkDeliveredFiles } from '../../packages/course/src/package/validate';
import type { CoursePackage } from '../../packages/course/src/package/types';

const root = process.cwd();
const ids = readdirSync(join(root, 'courses')).filter((name) => existsSync(join(root, 'courses', name, 'package.json')));
let failed = false;
const loaded: CoursePackage[] = [];
for (const id of ids) {
  const recorded = JSON.parse(readFileSync(join(root, 'courses', id, 'package.json'), 'utf8')) as CoursePackage;
  const disk = checkDeliveredFiles(recorded, (file) => {
    const path = join(root, file);
    return existsSync(path) ? readFileSync(path) : null;
  });
  loaded.push(recorded);
  const report = validateCourse(disk.course);
  const errors = [...disk.issues, ...report.errors];
  console.log(`${id}: ${errors.length} errors, ${report.warnings.length} warnings`);
  for (const error of errors) console.log(`  ERROR ${error.id} ${error.scope}: ${error.message}`);
  if (errors.length > 0) failed = true;
}
for (const issue of validateLibrary(loaded)) {
  console.log(`  ${issue.severity.toUpperCase()} ${issue.id} ${issue.scope}: ${issue.message}`);
  if (issue.severity === 'error') failed = true;
}
if (failed) process.exit(1);

import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { validateCourse, validateLibrary } from './validate';
import type { CoursePackage, ValidationIssue } from './types';

export function publicationErrors(courses: readonly CoursePackage[], extra: readonly ValidationIssue[] = []): ValidationIssue[] {
  const reports = courses.map((course) => validateCourse(course));
  const library = validateLibrary(courses).filter((item) => item.severity === 'error');
  return [...reports.flatMap((report) => report.errors), ...library, ...extra.filter((item) => item.severity === 'error')];
}

/**
 * Write every file under a staging directory, then rename each one onto destRoot.
 * A caller that has errors must not call this. Renames stay on destRoot's filesystem.
 */
export function commitStaged(destRoot: string, files: readonly { path: string; body: string }[]): void {
  const staging = mkdtempSync(join(destRoot, '.course-staging-'));
  try {
    for (const file of files) {
      const dest = join(staging, file.path);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, file.body);
    }
    for (const file of files) {
      const to = join(destRoot, file.path);
      mkdirSync(dirname(to), { recursive: true });
      renameSync(join(staging, file.path), to);
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

/** Returns false without writing when errors is non-empty. */
export function publishCourses(destRoot: string, files: readonly { path: string; body: string }[], errors: readonly { id: string }[]): boolean {
  if (errors.length > 0) return false;
  commitStaged(destRoot, files);
  return true;
}

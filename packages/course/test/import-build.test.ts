import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sha256 } from '../src/package/hash';
import type { CoursePackage } from '../src/package/types';

const repo = join(import.meta.dirname, '../../..');
const meta = {
  tool: 'ChatGPT',
  promptId: 'existing-plate',
  generatedOn: '2026-12-04',
  importedBy: 'import-build-test',
  termsRef: 'fixture',
  derivedFrom: [] as string[],
};

function run(args: string[]) {
  return execFileSync('npx', ['vite-node', ...args], { cwd: repo, encoding: 'utf8' });
}

describe('imported plates survive courses:build', () => {
  it('imports one cinematic plate and a batch of three, then publishes them with overlays off', () => {
    const work = mkdtempSync(join(tmpdir(), 'coopr-import-build-'));
    const masters = mkdtempSync(join(tmpdir(), 'coopr-import-masters-'));
    const plates = join(work, 'plates');
    try {
      mkdirSync(join(work, 'courses', 'high-cedars'), { recursive: true });
      copyFileSync(join(repo, 'courses/high-cedars/package.json'), join(work, 'courses/high-cedars/package.json'));
      mkdirSync(plates, { recursive: true });
      for (const [index, file] of ['hole1.jpg', 'hole2.jpg', 'hole3.jpg'].entries()) {
        const source = join(repo, 'apps/mobile/assets/aerials/corrected', file);
        const dest = join(plates, `hole-0${index + 1}-cinematic.jpg`);
        execFileSync('python3', ['-c', `from PIL import Image\nim = Image.open(${JSON.stringify(source)})\nim.putpixel((0, 0), (${index + 1}, 2, 3))\nim.save(${JSON.stringify(dest)}, format='JPEG', quality=80)\n`]);
      }
      const metaPath = join(work, 'ai.json');
      writeFileSync(metaPath, JSON.stringify(meta));
      const courses = join(work, 'courses');
      run(['scripts/courses/pipeline-cli.ts', 'import-ai', 'high-cedars', '--root', courses, '--masters', masters, '--hole', '1', '--view', 'cinematic', '--file', join(plates, 'hole-01-cinematic.jpg'), '--meta', metaPath]);
      run(['scripts/courses/pipeline-cli.ts', 'import-ai', 'high-cedars', '--root', courses, '--masters', masters, '--hole', '1', '--view', 'cinematic', '--file', join(plates, 'hole-01-cinematic.jpg'), '--meta', metaPath]);
      const restamped = JSON.parse(readFileSync(join(courses, 'high-cedars/package.json'), 'utf8')) as CoursePackage;
      const cinematic = restamped.holes[0]!.images.cinematic!;
      const delivery = readFileSync(join(courses, 'high-cedars/delivery/hole-01-cinematic.jpg'));
      expect(cinematic.width).toBeGreaterThan(0);
      expect(cinematic.height).toBeGreaterThan(0);
      expect(cinematic.sha256).toBe(sha256(delivery));
      expect(cinematic.sha256).toBe(sha256(readFileSync(join(plates, 'hole-01-cinematic.jpg'))));
      run(['scripts/courses/pipeline-cli.ts', 'import-ai', 'high-cedars', '--root', courses, '--masters', masters, '--dir', plates, '--meta', metaPath]);
      run(['scripts/courses/build.ts', '--root', courses]);
      const hidden = readFileSync(join(work, 'apps/mobile/src/courses/generated/images.ts'), 'utf8');
      expect(hidden).not.toContain('high-cedars:1:cinematic');
      const report = readFileSync(join(courses, 'high-cedars/validation-report.json'), 'utf8');
      expect(report).toContain('V-unapproved');
      const published = JSON.parse(readFileSync(join(courses, 'high-cedars/package.json'), 'utf8')) as CoursePackage;
      expect(published.provenance.some((item) => item.id === 'high-cedars-cinematic-import')).toBe(true);
      for (const hole of [0, 1, 2]) {
        const plate = published.holes[hole]!.images.cinematic!;
        expect(plate.provenanceRef).toContain('high-cedars-cinematic-import');
        expect(plate.aiGenerated).toBe(true);
      }
      run(['scripts/courses/approve.ts', 'high-cedars', '--root', courses, '--hole', '1', '--view', 'cinematic', '--visual', '--by', 'mike', '--note', 'accepted for the test', '--date', '2026-12-04']);
      run(['scripts/courses/build.ts', '--root', courses]);
      const images = readFileSync(join(work, 'apps/mobile/src/courses/generated/images.ts'), 'utf8');
      const registry = readFileSync(join(work, 'apps/mobile/src/courses/generated/registry.ts'), 'utf8');
      expect(images).toContain('high-cedars:1:cinematic');
      expect(images).not.toContain('high-cedars:2:cinematic');
      expect(registry).toContain('Illustration: AI-generated (ChatGPT)');
      expect(registry).toMatch(/"cinematic": \{[^}]*"allowOverlays": false/);
    } finally {
      rmSync(work, { recursive: true, force: true });
      rmSync(masters, { recursive: true, force: true });
    }
  }, 180000);

  it('refuses courses:init when the masters directory is inside the repo', () => {
    const work = mkdtempSync(join(tmpdir(), 'coopr-init-'));
    try {
      const result = execFileSync('npx', ['vite-node', 'scripts/courses/pipeline-cli.ts', 'init', 'scratch', '--root', join(work, 'courses'), '--masters', join(repo, 'masters')], { cwd: repo, encoding: 'utf8' });
      expect(result).toBe('unreachable');
    } catch (error) {
      const failed = error as { status?: number; stderr?: string };
      expect(failed.status).not.toBe(0);
      expect(`${failed.stderr ?? ''}`).toMatch(/inside the repo/);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
});

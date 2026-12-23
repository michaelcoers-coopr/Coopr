import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { sha256 } from '../src/package/hash';
import type { CoursePackage } from '../src/package/types';

const repo = join(import.meta.dirname, '../../..');
const created: string[] = [];

afterAll(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
});

function jpeg(dir: string, name: string, color: string): string {
  const file = join(dir, name);
  execFileSync('python3', ['-c', `from PIL import Image\nImage.new('RGB', (64, 96), (${color})).save(${JSON.stringify(file)}, format='JPEG', quality=80)\n`]);
  return file;
}

describe('public course CLI', () => {
  it('imports, approves, rejects, and replaces through npm scripts', () => {
    const work = mkdtempSync(join(tmpdir(), 'coopr-cli-'));
    const masters = mkdtempSync(join(tmpdir(), 'coopr-cli-masters-'));
    created.push(work, masters);
    const courses = join(work, 'courses');
    const run = (script: string, args: string[]) => execFileSync('npm', ['run', script, '--', ...args], {
      cwd: repo,
      encoding: 'utf8',
      env: { ...process.env, COOPR_MASTERS_DIR: masters },
    });
    try {
      mkdirSync(join(courses, 'high-cedars'), { recursive: true });
      writeFileSync(join(courses, 'high-cedars/package.json'), readFileSync(join(repo, 'courses/high-cedars/package.json')));
      // Establish this runtime's assembled baseline before testing candidate-only changes.
      run('courses:build', ['--root', courses]);
      const meta = join(work, 'ai.json');
      writeFileSync(meta, JSON.stringify({ tool: 'ChatGPT', promptId: 'cli', generatedOn: '2026-12-04', importedBy: 'cli-lifecycle', termsRef: 'fixture', derivedFrom: [] }));
      const fileA = jpeg(work, 'a.jpg', '10, 20, 30');
      // Exercise actual content detection, downscaling and master/delivery hash differences.
      execFileSync('python3', ['-c', `from PIL import Image\nImage.new('RGB', (2160, 3840), (10,20,30)).save(${JSON.stringify(fileA)}, format='PNG')`]);
      const fileB = jpeg(work, 'b.jpg', '40, 50, 60');
      const fileC = jpeg(work, 'c.jpg', '70, 80, 90');
      const common = ['high-cedars', '--root', courses, '--masters', masters, '--hole', '1', '--view', 'cinematic', '--meta', meta];
      const original = JSON.parse(readFileSync(join(courses, 'high-cedars/package.json'), 'utf8')) as CoursePackage;
      run('courses:import-ai', [...common, '--file', fileA]);
      run('courses:build', ['--root', courses]);
      const pendingA = JSON.parse(readFileSync(join(courses, 'high-cedars/package.json'), 'utf8')) as CoursePackage;
      expect(pendingA.version).toBe(original.version);
      expect(pendingA.holes[0]!.images.cinematic).toBeUndefined();
      expect(pendingA.candidates).toHaveLength(1);
      const pendingSha = pendingA.candidates[0]!.sha256;
      const sheet = join(courses, 'high-cedars/review', `hole-01-cinematic-${pendingSha.slice(0, 12)}`);
      run('courses:approve', ['high-cedars', '--root', courses, '--hole', '1', '--view', 'cinematic', '--geographic', '--by', 'test', '--date', '2026-12-04']);
      expect(JSON.parse(readFileSync(`${sheet}.json`, 'utf8')).status).toBe('pending');
      const pendingPng = sha256(readFileSync(`${sheet}.png`));
      run('courses:approve', ['high-cedars', '--root', courses, '--hole', '1', '--view', 'cinematic', '--visual', '--sha', sha256(readFileSync(fileA)).slice(0, 12), '--by', 'mike', '--note', 'plate A', '--date', '2026-12-04']);
      run('courses:build', ['--root', courses]);
      const afterA = JSON.parse(readFileSync(join(courses, 'high-cedars/package.json'), 'utf8')) as CoursePackage;
      const liveA = afterA.holes[0]!.images.cinematic!.sha256;
      expect(liveA).toBe(pendingSha);
      expect(liveA).not.toBe(sha256(readFileSync(fileA)));
      expect(readFileSync(join(work, afterA.holes[0]!.images.cinematic!.file)).subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
      const versionA = afterA.version;
      expect(JSON.parse(readFileSync(`${sheet}.json`, 'utf8')).status).toBe('approved');
      expect(sha256(readFileSync(`${sheet}.png`))).not.toBe(pendingPng);
      expect(afterA.holes[0]!.images.cinematic!.alignmentReview?.sheetSha256).toBe(sha256(readFileSync(`${sheet}.png`)));
      const beforeDuplicate = readFileSync(join(courses, 'high-cedars/package.json'), 'utf8');
      run('courses:import-ai', [...common, '--file', fileA]);
      expect(readFileSync(join(courses, 'high-cedars/package.json'), 'utf8')).toBe(beforeDuplicate);
      run('courses:import-ai', [...common, '--file', fileB]);
      run('courses:approve', ['high-cedars', '--root', courses, '--hole', '1', '--view', 'cinematic', '--reject']);
      const afterB = JSON.parse(readFileSync(join(courses, 'high-cedars/package.json'), 'utf8')) as CoursePackage;
      expect(afterB.holes[0]!.images.cinematic!.sha256).toBe(liveA);
      expect(afterB.candidates.some((item) => item.state === 'rejected')).toBe(true);
      expect(afterB.version).toBe(versionA);
      run('courses:import-ai', [...common, '--file', fileB]);
      expect(JSON.parse(readFileSync(join(courses, 'high-cedars/package.json'), 'utf8')).candidates).toEqual(afterB.candidates);
      run('courses:import-ai', [...common, '--file', fileC]);
      run('courses:approve', ['high-cedars', '--root', courses, '--hole', '1', '--view', 'cinematic', '--visual', '--by', 'mike', '--note', 'plate C', '--date', '2026-12-04']);
      const beforeBuild = JSON.parse(readFileSync(join(courses, 'high-cedars/package.json'), 'utf8')) as CoursePackage;
      expect(beforeBuild.holes[0]!.images.cinematic!.sha256).toBe(liveA);
      run('courses:build', ['--root', courses]);
      const afterC = JSON.parse(readFileSync(join(courses, 'high-cedars/package.json'), 'utf8')) as CoursePackage;
      expect(afterC.holes[0]!.images.cinematic!.sha256).toBe(sha256(readFileSync(fileC)));
      expect(afterC.plateApprovals.some((item) => item.sha256 === liveA && item.gate === 'visual')).toBe(true);
      const images = readFileSync(join(work, 'apps/mobile/src/courses/generated/images.ts'), 'utf8');
      const shipped = readFileSync(join(work, 'apps/mobile/src/courses/generated/images.shipped.ts'), 'utf8');
      expect(images).toContain('high-cedars:1:cinematic');
      expect(shipped).not.toContain('sample-links');
      expect(shipped).not.toContain('high-cedars:');
      const publicIndex = readFileSync(join(work, 'apps/mobile/src/courses/generated/registry.shipped.ts'), 'utf8');
      expect(publicIndex).toContain('high-cedars');
      expect(publicIndex).not.toContain('NAIP');
      expect(readFileSync(join(work, 'apps/mobile/src/courses/generated/registry.shipped.ts'), 'utf8')).not.toContain('sample-links');
      // Reject newest then older pending candidate without an explicit SHA.
      const fileD = jpeg(work, 'd.jpg', '90, 100, 110');
      const fileE = jpeg(work, 'e.jpg', '120, 130, 140');
      for (const file of [fileD, fileE]) run('courses:import-ai', [...common, '--file', file, '--delivery', 'courses/high-cedars/delivery/custom.png']);
      for (const file of [fileE, fileD]) {
        run('courses:approve', ['high-cedars', '--root', courses, '--hole', '1', '--view', 'cinematic', '--reject']);
        const stem = `hole-01-cinematic-${sha256(readFileSync(file)).slice(0, 12)}`;
        expect(JSON.parse(readFileSync(join(courses, 'high-cedars/review', `${stem}.json`), 'utf8')).status).toBe('rejected');
      }
      // Approve two replacements before a build. Rebuilds must keep the newest.
      const fileF = jpeg(work, 'f.jpg', '150, 160, 170');
      const fileG = jpeg(work, 'g.jpg', '180, 190, 200');
      for (const file of [fileF, fileG]) {
        run('courses:import-ai', [...common, '--file', file]);
        run('courses:approve', ['high-cedars', '--root', courses, '--hole', '1', '--view', 'cinematic', '--visual', '--by', 'test', '--date', '2026-12-04']);
      }
      run('courses:build', ['--root', courses]);
      const published = readFileSync(join(courses, 'high-cedars/package.json'), 'utf8');
      expect(JSON.parse(published).holes[0].images.cinematic.sha256).toBe(sha256(readFileSync(fileG)));
      for (let i = 0; i < 2; i++) {
        run('courses:build', ['--root', courses]);
        expect(readFileSync(join(courses, 'high-cedars/package.json'), 'utf8')).toBe(published);
      }
      // A replacement tactical image must not borrow the live image's checkpoints.
      run('courses:import-ai', ['high-cedars', '--root', courses, '--masters', masters, '--hole', '1', '--view', 'tactical', '--meta', meta, '--file', fileF]);
      const tacticalPackage = JSON.parse(readFileSync(join(courses, 'high-cedars/package.json'), 'utf8')) as CoursePackage;
      const tactical = tacticalPackage.candidates.find((item) => item.view === 'tactical')!;
      expect(tacticalPackage.holes[0]!.georef?.controlPoints.length).toBeGreaterThan(0);
      expect(tactical.sha256).not.toBe(tacticalPackage.holes[0]!.georef?.bindsToImageSha256);
      const tacticalSheet = JSON.parse(readFileSync(join(courses, 'high-cedars/review', `hole-01-tactical-${tactical.sha256.slice(0, 12)}.json`), 'utf8'));
      expect(tacticalSheet.points).toEqual([]);
      expect(tacticalSheet.status).toBe('pending');
      expect(tacticalSheet.note).toContain('Alignment has not been evaluated');
    } finally {
      rmSync(work, { recursive: true, force: true });
      rmSync(masters, { recursive: true, force: true });
    }
  }, 180000);
});

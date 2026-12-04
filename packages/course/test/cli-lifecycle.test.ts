import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sha256 } from '../src/package/hash';
import type { CoursePackage } from '../src/package/types';

const repo = join(import.meta.dirname, '../../..');

function jpeg(dir: string, name: string, color: string): string {
  const file = join(dir, name);
  execFileSync('python3', ['-c', `from PIL import Image\nImage.new('RGB', (64, 96), (${color})).save(${JSON.stringify(file)}, format='JPEG', quality=80)\n`]);
  return file;
}

describe('public course CLI', () => {
  it('imports, approves, rejects, and replaces through npm scripts', () => {
    const work = mkdtempSync(join(tmpdir(), 'coopr-cli-'));
    const masters = mkdtempSync(join(tmpdir(), 'coopr-cli-masters-'));
    const courses = join(work, 'courses');
    const lines: string[] = [];
    const run = (script: string, args: string[]) => {
      const command = `npm run ${script} -- ${args.join(' ')}`;
      const out = execFileSync('npm', ['run', script, '--', ...args], {
        cwd: repo,
        encoding: 'utf8',
        env: { ...process.env, COOPR_MASTERS_DIR: masters },
      });
      lines.push(`$ ${command}`, out.trim(), '');
      return out;
    };
    try {
      mkdirSync(join(courses, 'high-cedars'), { recursive: true });
      writeFileSync(join(courses, 'high-cedars/package.json'), readFileSync(join(repo, 'courses/high-cedars/package.json')));
      const meta = join(work, 'ai.json');
      writeFileSync(meta, JSON.stringify({ tool: 'ChatGPT', promptId: 'cli', generatedOn: '2026-12-04', importedBy: 'cli-lifecycle', termsRef: 'fixture', derivedFrom: [] }));
      const fileA = jpeg(work, 'a.jpg', '10, 20, 30');
      const fileB = jpeg(work, 'b.jpg', '40, 50, 60');
      const fileC = jpeg(work, 'c.jpg', '70, 80, 90');
      const common = ['high-cedars', '--root', courses, '--masters', masters, '--hole', '1', '--view', 'cinematic', '--meta', meta];
      run('courses:import-ai', [...common, '--file', fileA]);
      run('courses:approve', ['high-cedars', '--root', courses, '--hole', '1', '--view', 'cinematic', '--visual', '--by', 'mike', '--note', 'plate A', '--date', '2026-12-04']);
      run('courses:build', ['--root', courses]);
      const afterA = JSON.parse(readFileSync(join(courses, 'high-cedars/package.json'), 'utf8')) as CoursePackage;
      const liveA = afterA.holes[0]!.images.cinematic!.sha256;
      expect(liveA).toBe(sha256(readFileSync(fileA)));
      const versionA = afterA.version;
      run('courses:import-ai', [...common, '--file', fileB]);
      run('courses:approve', ['high-cedars', '--root', courses, '--hole', '1', '--view', 'cinematic', '--reject']);
      const afterB = JSON.parse(readFileSync(join(courses, 'high-cedars/package.json'), 'utf8')) as CoursePackage;
      expect(afterB.holes[0]!.images.cinematic!.sha256).toBe(liveA);
      expect(afterB.candidates.some((item) => item.state === 'rejected')).toBe(true);
      expect(afterB.version).toBe(versionA);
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
      expect(readFileSync(join(work, 'apps/mobile/src/courses/generated/registry.shipped.ts'), 'utf8')).not.toContain('sample-links');
      mkdirSync('/cursor/stores/self/ws00-p3/loop2', { recursive: true });
      writeFileSync('/cursor/stores/self/ws00-p3/loop2/cli-lifecycle.txt', `${lines.join('\n')}\n`);
    } finally {
      rmSync(work, { recursive: true, force: true });
      rmSync(masters, { recursive: true, force: true });
    }
  }, 180000);
});

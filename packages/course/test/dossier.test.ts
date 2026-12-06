import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';

const dir = join(import.meta.dirname, '../../../docs/course-research');
const validate = (file: string) => spawnSync('python3', [join(dir, 'validate_dossier.py'), join(dir, file)], { encoding: 'utf8' });

describe('canonical research dossier validation', () => {
  it.each(['research', 'source'])('rejects invalid %s dates', (location) => {
    const work = mkdtempSync(join(tmpdir(), 'coopr-dossier-date-'));
    try {
      const dossier = JSON.parse(readFileSync(join(dir, 'auburn.dossier.json'), 'utf8'));
      if (location === 'research') dossier.research.date = 'definitely-not-a-date';
      else dossier.sources[0].date = '2026-12-04T12:00:00+99:99';
      const file = join(work, 'invalid.json');
      writeFileSync(file, JSON.stringify(dossier));
      const result = spawnSync('python3', [join(dir, 'validate_dossier.py'), file], { encoding: 'utf8' });
      expect(result.status, result.stdout + result.stderr).toBe(1);
      expect(result.stdout).toMatch(/date/);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
  it.each(['auburn', 'high-cedars'])('accepts the sourced %s dossier', (id) => {
    const result = validate(`${id}.dossier.json`);
    expect(result.status, result.stdout + result.stderr).toBe(0);
  });
  it.each(['invalid-ai-sole-source', 'invalid-dangling-ref-and-placeholder'])('rejects %s evidence', (name) => {
    const result = validate(`examples/${name}.dossier.json`);
    expect(result.status, result.stdout + result.stderr).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/FAIL/);
  });
});

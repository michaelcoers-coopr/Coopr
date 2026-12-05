import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = join(import.meta.dirname, '../../../docs/course-research');
const validate = (file: string) => spawnSync('python3', [join(dir, 'validate_dossier.py'), join(dir, file)], { encoding: 'utf8' });

describe('canonical research dossier validation', () => {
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

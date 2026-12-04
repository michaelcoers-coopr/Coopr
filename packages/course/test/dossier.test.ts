import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = join(import.meta.dirname, '../../../docs/course-research');
const schema = JSON.parse(readFileSync(join(dir, 'dossier.schema.json'), 'utf8')) as { required: string[] };

describe('course research dossiers', () => {
  it('requires a source on every fact and stays an inventory', () => {
    const files = readdirSync(dir).filter((name) => name.endsWith('.dossier.json'));
    expect(files.sort()).toEqual(['auburn.dossier.json', 'high-cedars.dossier.json']);
    for (const name of files) {
      const dossier = JSON.parse(readFileSync(join(dir, name), 'utf8')) as {
        schema: string;
        facts: { source: { title: string; locator: string } }[];
        verification: { status: string };
      };
      for (const key of schema.required) expect(dossier).toHaveProperty(key);
      expect(dossier.schema).toBe('coopr.course-research/1');
      expect(dossier.facts.length).toBeGreaterThan(0);
      for (const fact of dossier.facts) {
        expect(fact.source.title.length).toBeGreaterThan(0);
        expect(fact.source.locator.length).toBeGreaterThan(0);
      }
      expect(dossier.verification.status).not.toBe('approved');
    }
  });
});

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const home = readFileSync(join(here, '../app/index.tsx'), 'utf8');

it('keeps the launch path free of network, permission, founder and event clutter', () => {
  expect(home).not.toMatch(/requestTalk|useCourseWeather|subscribeGps|Swing Lab|TrackMan|tournaments|Mike/);
  expect(home).toContain('Resume hole');
  expect(home).toContain('current.route');
  const tabs = readFileSync(join(here, '../src/home/tabs.tsx'), 'utf8');
  expect([...tabs.matchAll(/label: '([^']+)', href/g)].map((m) => m[1])).toEqual(['Play', 'Bag', 'Rounds', 'Me']);
});

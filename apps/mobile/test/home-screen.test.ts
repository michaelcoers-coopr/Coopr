import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const home = readFileSync(join(here, '../app/index.tsx'), 'utf8');

describe('home tee sheet', () => {
  it('leads with the course on a light page, and does not invent weather or a name', () => {
    expect(home).toContain('RESUME ROUND');
    expect(home).toContain('START ROUND');
    expect(home).toContain('Auburn');
    expect(home).toContain('Play High Cedars');
    expect(home).toContain('readCourseWeather');
    expect(home).not.toContain('Coming soon');
    expect(home).not.toContain('readWeather(');
    expect(home).toContain('Waiting on the sky');
    expect(home).toContain('Foursome games');
    expect(home).toContain("router.push('/games')");
    expect(home).not.toContain('Coming to the TestFlight build.');
    expect(home).toContain('No rounds yet. Your first one lands here.');
    expect(home).toContain("router.push('/more')");
    expect(home).toContain("'/courses'");
    expect(home).toContain("router.push('/bag')");
    expect(home).toContain('coursePill(');
    expect(home).toContain("started || resumeHole > 1 ? 'NEXT HOLE' : 'FIRST HOLE'");
    expect(home).toContain('summary.kept >= 3 && summary.lastKept?.gross != null');
    expect(home).toContain("router.push('/rounds')");
    expect(home).toContain('backgroundColor: colors.bg');
    expect(home).not.toContain("backgroundColor: '#02060E'");
    expect(home).not.toContain('Glass');
    expect(home).toContain('displayName.trim()');
    expect(home).not.toContain("Let's go, Mike");
    expect(home).not.toContain('White tees');
    expect(home).not.toContain('57°');
    expect(home).not.toContain('2 mph');
    const play = readFileSync(join(here, '../app/auburn/play.tsx'), 'utf8');
    expect(play).toContain("router.replace('/')");
    expect(play).not.toContain("router.replace('/courses')");
    expect(play).toContain('DecisionEvidence');
    expect(play).toContain('onHome={goHome}');
  });
});

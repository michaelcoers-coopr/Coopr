import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string) => readFileSync(join(here, path), 'utf8');

describe('QA hold regressions', () => {
  it('does not cancel automatic speech on the talk overlay first mount', () => {
    const overlay = read('../src/talk-overlay.tsx');
    const effect = overlay.slice(overlay.indexOf('}, [input.hole, input.gpsYards]);'));
    const block = effect.slice(0, effect.indexOf('useFocusEffect'));
    expect(block).toContain('contextKey');
    expect(block).toMatch(/first|mounted|seen/);
    expect(block.indexOf('stopCaddieSpeech')).toBeGreaterThan(block.search(/first|mounted|seen/));
  });

  it('stops GPS when leaving Auburn or High Cedars', () => {
    for (const file of ['../app/auburn/play.tsx', '../app/cedars/play.tsx']) {
      const play = read(file);
      expect(play).toContain('useState(true)');
      expect(play).toMatch(/goHome[\s\S]*enable\(false\)/);
    }
  });

  it('keeps Hear my club pick available while muted', () => {
    const listen = read('../src/listen-to-pick.tsx');
    expect(listen).not.toMatch(/if \(playbackState\(\)\.muted\) return;/);
    expect(listen).toContain('speakCaddie(text, true)');
  });
});

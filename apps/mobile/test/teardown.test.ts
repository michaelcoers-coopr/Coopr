import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { chooseCourse, FAR_COURSE_YARDS, loadPlayCourse } from '../src/courses/pick';
import { recapSummary } from '../src/design/recap-math';
import { saveButtonLabel } from '../src/design/spoken-score';
import { boardWindow } from '../src/events/scoring';
import type { BoardRow } from '../src/events/types';

const play = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../app/play.tsx'), 'utf8');

function row(partial: Partial<BoardRow> & Pick<BoardRow, 'key' | 'name'>): BoardRow {
  return {
    groupId: partial.key,
    playerId: null,
    thru: 0,
    gross: 0,
    toPar: null,
    rank: null,
    waitlist: false,
    startingHole: null,
    mulligansUsed: 0,
    mulliganCap: 0,
    ...partial,
  };
}

describe('teardown', () => {
  it('has one finish path and that path saves the hole first', () => {
    expect(play).not.toContain('Finish hole');
    expect(play).not.toContain('hole-finish-pill');
    expect(play).toContain('finishRound({');
    expect(saveButtonLabel(4, 4, true)).toBe('Finish · Par');
    expect(saveButtonLabel(6, 5, true)).toBe('Finish · Save 6 · Bogey');
  });

  it('names the one save button and keeps par as one tap', () => {
    expect(saveButtonLabel(4, 4, false)).toBe('Par');
    expect(saveButtonLabel(6, 5, false)).toBe('Save 6 · Bogey');
    expect(saveButtonLabel(3, 4, false)).toBe('Save 3 · Birdie');
    const dock = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/design/score-dock.tsx'), 'utf8');
    expect(dock).not.toContain('Save and next hole');
    expect(dock).not.toContain('accessibilityLabel="Score"');
    expect(dock).toContain('const commit = (finish: boolean, fromMenu = false)');
  });

  it('picks the nearest course and asks before a green more than two miles away', () => {
    const auburn = loadPlayCourse('auburn-golf-course');
    const cedars = loadPlayCourse('high-cedars-orting');
    expect(auburn.record.latitude).not.toBeNull();
    expect(cedars.record.latitude).not.toBeNull();
    const atAuburn = { lat: auburn.record.latitude!, lon: auburn.record.longitude! };
    const atCedars = { lat: cedars.record.latitude!, lon: cedars.record.longitude! };
    expect(chooseCourse({ here: atAuburn, selectedKey: null, eventKey: null }).key).toBe('auburn-golf-course');
    expect(chooseCourse({ here: atCedars, selectedKey: null, eventKey: null }).key).toBe('high-cedars-orting');
    const standingOnAuburn = chooseCourse({ here: atAuburn, selectedKey: 'high-cedars-orting', eventKey: null });
    expect(standingOnAuburn.key).toBe('auburn-golf-course');
    expect(standingOnAuburn.ask).toBe(true);
    expect(standingOnAuburn.yards).toBeGreaterThan(FAR_COURSE_YARDS);
    expect(chooseCourse({ here: atAuburn, selectedKey: 'high-cedars-orting', eventKey: 'auburn-golf-course' })).toMatchObject({
      key: 'auburn-golf-course',
      ask: false,
    });
  });

  it('pins the top five and counts teams that have not started', () => {
    const rows = [
      row({ key: 'a', name: 'A', thru: 4, toPar: -2, rank: 1 }),
      row({ key: 'b', name: 'B', thru: 4, toPar: -1, rank: 2 }),
      row({ key: 'c', name: 'C', thru: 3, toPar: 0, rank: 3 }),
      row({ key: 'd', name: 'D', thru: 3, toPar: 1, rank: 4 }),
      row({ key: 'e', name: 'E', thru: 2, toPar: 1, rank: 5 }),
      row({ key: 'f', name: 'F', thru: 2, toPar: 2, rank: 6 }),
      row({ key: 'g', name: 'G', thru: 0, rank: null }),
      row({ key: 'h', name: 'H', thru: 0, rank: null }),
    ];
    const windowed = boardWindow(rows);
    expect(windowed.pinned.map((item) => item.key)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(windowed.rest.map((item) => item.key)).toEqual(['f']);
    expect(windowed.yetToStart).toBe(2);
  });

  it('hides recap stats that were never entered', () => {
    const summary = recapSummary([{ par: 4, strokes: 5, putts: null, fairway: null, gir: null }]);
    expect(summary.headline).toBe('Gross 5 · +1');
    expect(summary.fairways).toBeNull();
    expect(summary.greens).toBeNull();
    expect(summary.putts).toBeNull();
    const entered = recapSummary([{ par: 4, strokes: 4, putts: 2, fairway: 'hit', gir: true }]);
    expect(entered.fairways).toBe('Fairways 1 of 1');
    expect(entered.putts).toBe('Putts 2');
  });
});

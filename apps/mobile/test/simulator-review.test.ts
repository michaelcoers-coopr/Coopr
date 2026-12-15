import { describe, expect, it } from 'vitest';
import { previewTrackManCsv } from '@coopr/engine';
import type { PlayingClub } from '../src/local-store';
import { reviewSimulator } from '../src/simulator-review';

const parse = (lines: string) => previewTrackManCsv('Club,Carry (yd),Total (yd),Shot\n' + lines).shots;
const bag: PlayingClub[] = [{ id: 'saved-id', label: '7i', slot: 'testing', note: 'keep' }];

describe('Simulator review', () => {
  it('links to existing IDs without putting benched clubs in play or assuming stock', () => {
    const p = reviewSimulator(parse('7I,150,155,1'), bag, []);
    expect(p.clubs).toEqual(bag);
    expect(p.shots[0]).toMatchObject({ clubId: 'saved-id', swingMode: 'unknown', carry: 150 });
    expect(p.groups[0]?.added).toBe(false);
  });
  it('keeps distinct numbered shots and rejects re-imports after storage', () => {
    const rows = parse('7i,150,155,1\n7i,150,155,2\n6i,,165,3');
    const p = reviewSimulator(rows, bag, []);
    expect(p.shots).toHaveLength(3);
    expect(p.shots[2]?.carry).toBeNull();
    expect(p.groups[1]?.totalOnly).toBe(1);
    expect(reviewSimulator(rows, p.clubs, JSON.parse(JSON.stringify(p.shots))).duplicate).toBe(3);
  });
  it('respects the 14 club limit without dropping readings', () => {
    const full: PlayingClub[] = Array.from({ length: 14 }, (_, i) => ({
      id: String(i),
      label: String(i),
      slot: 'in_play',
      note: null,
    }));
    const p = reviewSimulator(parse('8i,130,,1'), full, []);
    expect(p.groups[0]?.club.slot).toBe('testing');
    expect(p.shots).toHaveLength(1);
  });
  it('prevents ambiguous club matching without partially importing', () => {
    const p = reviewSimulator(parse('8i,135,,1\n7i,150,,2'), [...bag, { ...bag[0]!, id: 'second' }], []);
    expect(p.error).toMatch(/distinct names/);
    expect(p.shots).toHaveLength(0);
  });
});

it('matches the equipment suffix on preview clubs without creating a second club', () => {
  const bag: PlayingClub[] = [{id:'iron',label:'7-iron · Demo',slot:'in_play',note:null}];
  const result = reviewSimulator(parse('7i,150,155,1'),bag,[]);
  expect(result.clubs).toEqual(bag);
  expect(result.shots[0]?.clubId).toBe('iron');
});

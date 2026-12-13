import { describe, expect, it } from 'vitest';
import { previewTrackManCsv } from '../src';

describe('TrackMan local preview', () => {
  it('accepts report metadata, semicolons, decimal commas and units on a separate row', () => {
    const result = previewTrackManCsv('\uFEFFTrackMan\r\nClub Type;Carry;Total;Side\r\n;[m];[yds];[yd]\r\n7 Iron;91,44;108;-3');
    expect(result.error).toBeNull();
    expect(result.shots[0]).toMatchObject({ clubLabel: '7 Iron', total: 108, lateralMiss: 'left' });
    expect(result.shots[0]?.carry).toBeCloseTo(100);
  });

  it('requires an explicit fallback only for populated unitless columns', () => {
    const csv = 'Club Name\tCarry Distance\tTotal (m)\nPW\t90\t91.44\nSW\t\t80';
    expect(previewTrackManCsv(csv)).toMatchObject({ shots: [], needsUnit: true });
    const preview = previewTrackManCsv(csv, 'yd');
    expect(preview.shots[0]?.carry).toBe(90);
    expect(preview.shots[0]?.total).toBeCloseTo(100);
    expect(preview.shots[1]?.carry).toBeNull();
    expect(previewTrackManCsv('Club,Carry yards,Total\n5W,200,').shots[0]?.total).toBeNull();
    expect(previewTrackManCsv('Club,Carry\nPW,91.44', 'm').shots[0]?.carry).toBeCloseTo(100);
  });

  it('retains quoted labels, skips summaries and exact duplicates but preserves distinct shot ids', () => {
    const row = '"Driver, Max",250';
    const result = previewTrackManCsv(['Shot,Club,Carry [yd]', '1,' + row, '2,' + row, '1,' + row,
      'Average,' + row, 'Std. Dev.,7i,16', ',7i Average,153'].join('\n'));
    expect(result).toMatchObject({ skipped: 4, duplicates: 1, error: null });
    expect(result.shots).toHaveLength(2);
    expect(result.shots[0]?.clubLabel).toBe('Driver, Max');
  });

  it('ignores bad distances, shifted cells, empty labels and formulas', () => {
    const result = previewTrackManCsv(['Club,Carry yd,Total yd', '7i,-2,5', '7i,0,140', '7i,15X,160', ',20,30',
      '7i,501,502', '7i,1e2,120', '7i,150,1,234', '=formula,123,140', 'PW,,110'].join('\n'));
    expect(result.shots).toHaveLength(1);
    expect(result.shots[0]).toMatchObject({ clubLabel: 'PW', carry: null, total: 110 });
    expect(result.skipped).toBe(8);
  });

  it.each([
    'Hole,Score\n1,4', 'Club,Carry [ft]\n7i,450', 'Club,Carry\n,feet\n7i,400',
    'Club,Carry (m)\n,yd\n7i,150', 'Club,Carry,Carry\n7i,150,155',
    'Club,Carry\n"7i,140', 'Club,Carry yd\n7i,150\nClub,Carry m\n8i,120',
  ])('rejects unsafe or ambiguous table %s', csv => {
    const preview = previewTrackManCsv(csv, 'yd');
    expect(preview.shots).toEqual([]);
    expect(preview.error).toBeTruthy();
  });
});

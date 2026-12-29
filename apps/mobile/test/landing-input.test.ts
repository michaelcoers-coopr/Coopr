import { describe, expect, it } from 'vitest';
import { analyze } from '@coopr/analysis';
import { previewTrackManCsv } from '@coopr/engine';
import { storedShots, toEngine } from '../src/analysis/from-round';
import { parseRoundSave } from '../src/round-save';
import { safeSavedRead, safeSavedWrite } from '../src/safe-saved-read';
import { reviewSimulator } from '../src/simulator-review';

const header = 'Club,Carry [yd],Carry Side (+right) [yd],Intended Carry [yd],Shot';
const preview = (body: string) => previewTrackManCsv(header + '\n' + body);
const reviewed = (body: string) => reviewSimulator(preview(body).shots, [], []);
// Mirror saveSimulator's explicit stock confirmation. Unchecked history is tested separately.
const stock = (body: string) => reviewed(body).shots.map(s => ({ ...s, swingMode: 'stock' }));
function restore(localShots: unknown[]) {
  return parseRoundSave(JSON.stringify({
    version: 1, unit: 'm', holes: Array(18).fill(null), currentHole: 1, localShots,
  }))!.localShots;
}
const inputs = (shots: ReturnType<typeof restore>) => toEngine([], storedShots(shots));
const pattern = (n: number, constant = false) => Array.from({ length: n }, (_, i) =>
  ['Example', 148 + (i % 5), constant ? 5 : i % 3 - 1, 150, i + 1].join(',')).join('\n');

describe('first landing relative to intended carry', () => {
  it('retains signed sub-threshold measurements and measured zero through v1 storage', () => {
    const rows = stock('Example,148,-1.5,150,1\nExample,150,0,150,2\nExample,152,+1.5,150,3');
    const saved = restore(rows);
    expect(saved).toEqual(rows);
    expect(inputs(saved).shots.map(s => [s.lateralYds, s.longitudinalYds])).toEqual([[-1.5,-2],[0,0],[1.5,2]]);
    expect(saved.map(s => s.lateralMiss)).toEqual(['none','none','none']);
  });

  it('normalizes units per column once and keeps carry, total and SG fields separate', () => {
    const p = previewTrackManCsv('Club;Carry;Total;Carry Side (+right);Intended Carry\n;[m];[yd];[m];[yd]\nExample;137,16;167;-4,572;147');
    const rows = reviewSimulator(p.shots, [], []).shots.map(s => ({ ...s, swingMode:'stock' }));
    const shot = inputs(restore(restore(rows))).shots[0]!;
    expect(shot.carryYds).toBeCloseTo(150);
    expect(shot.lateralYds).toBeCloseTo(-5);
    expect(shot.longitudinalYds).toBeCloseTo(3);
    expect(shot).toMatchObject({ totalYds:167, startLie:null, endLie:null, startDistToPinYds:null,
      endDistToPinYds:null, roundId:null, hole:null, seq:null, penaltyStrokes:0 });
  });

  it.each([
    'Side [yd]', 'Offline (m)', 'Carry Side [yd]', 'Carry Side (+left) [yd]',
    'Carry Side (+right)', 'Carry Side (+right) [ft]', 'Carry Side (+right) [m] [yd]',
  ])('does not infer a validated side from %s, even with a fallback', field => {
    const csv = 'Club,Carry [yd],' + field + ',Intended Carry [yd]\nExample,149,7,150';
    const p = previewTrackManCsv(csv, 'yd');
    expect(p.shots[0]?.carry).toBe(149);
    expect(p.shots[0]).not.toHaveProperty('carryLanding');
    if (field.startsWith('Side') || field.startsWith('Offline')) expect(p.shots[0]?.lateralMiss).toBe('right');
  });

  it.each([
    header + ',Club Name\nExample,149,2,150,1,Other',
    header + ',Carry Side (+right) [yd]\nExample,149,2,150,1,3',
    header + ',Intended Carry [yd]\nExample,149,2,150,1,155',
    header + ',Side [yd]\nExample,149,2,150,1,-5',
    header + '\n,yd,m,yd,\nExample,149,2,150,1',
    header.replace('Intended Carry [yd]', 'Target') + '\nExample,149,2,150,1',
    header.replace('Carry [yd]', 'Carry Flat [yd]') + '\nExample,149,2,150,1',
    header.replace('Carry [yd]', 'Carry') + '\nExample,149,2,150,1',
    header.replace('Intended Carry [yd]', 'Intended Carry') + '\nExample,149,2,150,1',
    'Club,Total [yd],Carry Side (+right) [yd],Intended Carry [yd]\nExample,160,7,150',
  ])('keeps distance data when the frame is incomplete or ambiguous (%#)', csv => {
    const p = previewTrackManCsv(csv, 'yd');
    expect(p.shots).toHaveLength(1);
    expect(p.shots[0]).not.toHaveProperty('carryLanding');
  });

  it('does not salvage offsets from different shots, malformed values or totals', () => {
    const rows = stock(['149,,150','149,4,','149,NaN,150','149,1e2,150','149,151,150',
      '149,-151,150','149,0,501','149,0,0','149,0,-1','149,0,=150','149,0x10,150']
      .map((v,i) => 'Example,' + v + ',' + i).join('\n'));
    expect(rows).toHaveLength(11);
    expect(rows.every(s => !('carryLanding' in s))).toBe(true);
    expect(analyze(inputs(restore(rows))).dispersion.status).toBe('not_collected');
  });

  it('preserves legacy saves and discards invalid new metadata without losing the shot', () => {
    const old = { id:'old', clubId:'E', clubLabel:'Example', environment:'simulator', origin:'csv',
      swingMode:'stock', lateralMiss:'right', carry:149, total:160, capturedOn:null, sourceApp:'Simulator' };
    expect(restore([old])).toEqual([old]);
    for (const carryLanding of [null, 3, {}, {sideYds:1}, {sideYds:'0',intendedCarryYds:150},
      {sideYds:151,intendedCarryYds:150}, {sideYds:0,intendedCarryYds:null}, {sideYds:1,intendedCarryYds:501}]) {
      expect(restore([{ ...old, carryLanding }])).toEqual([old]);
    }
    const unpaired = restore([{ ...old, carry:null, carryLanding:{sideYds:5,intendedCarryYds:150} }]);
    expect(unpaired).toEqual([{ ...old, carry:null }]);
    expect(inputs(unpaired).shots[0]).toMatchObject({carryYds:null,totalYds:160,lateralYds:null,longitudinalYds:null});
  });

  it('round-trips through strict storage and refuses lossy reads or writes', () => {
    const localShots = stock('Example,150,0,150,1\nExample,149,-4,150,2');
    const save = parseRoundSave(JSON.stringify({
      version:1, unit:'yd', holes:Array(18).fill(null), currentHole:1, localShots,
    }))!;
    const raw = safeSavedWrite(save, parseRoundSave);
    expect(safeSavedRead(raw, parseRoundSave)?.localShots).toEqual(localShots);
    const bad = {...save, localShots:localShots.map(s => ({...s, carryLanding:{sideYds:151,intendedCarryYds:150}}))};
    expect(() => safeSavedRead(JSON.stringify(bad), parseRoundSave)).toThrow(/completely/);
    expect(() => safeSavedWrite(bad, parseRoundSave)).toThrow(/completely/);
    expect(safeSavedRead(raw, parseRoundSave)).toEqual(save);
  });

  it('keeps distinct measured pairs while suppressing repeated imports after restore', () => {
    const first = reviewed('Example,149,5,150,1');
    const more = preview('Example,149,5,150,1\nExample,149,15,150,2\nExample,149,5,155,3');
    const next = reviewSimulator(more.shots, first.clubs, restore(first.shots));
    expect(next.duplicate).toBe(1);
    expect(next.shots).toHaveLength(2);
    const all = restore([...first.shots, ...next.shots]);
    expect(reviewSimulator(more.shots, first.clubs, all).shots).toHaveLength(0);
  });

  it('keeps legacy duplicate counts in both directions without upgrading prior records', () => {
    const old = previewTrackManCsv('Club,Carry [yd]\nExample,149').shots;
    const prior = reviewSimulator(old, [], []);
    const precise = preview('Example,149,-6,150,1').shots;
    const updated = reviewSimulator(precise, [], []);
    expect(reviewSimulator(precise, prior.clubs, restore(prior.shots)).duplicate).toBe(1);
    expect(reviewSimulator(old, updated.clubs, restore(updated.shots)).duplicate).toBe(1);
    expect(prior.shots[0]).not.toHaveProperty('carryLanding');
  });

  it('keeps unchecked measurements as history without counting them toward stock confidence', () => {
    const history = reviewed('Example,150,5,151,1').shots;
    const saved = restore(history);
    expect(saved[0]?.carryLanding).toEqual({sideYds:5,intendedCarryYds:151});
    expect(inputs(saved).shots[0]).toMatchObject({carryYds:150,lateralYds:null,longitudinalYds:null});
    const partial = [...stock(pattern(9)), {...saved[0]!,id:'unchecked'}];
    expect(analyze(inputs(partial)).dispersion).toMatchObject({n:9,status:'needs_more',value:null});
  });

  it('revalidates the adapter boundary and never treats missing values as zero', () => {
    const shot = storedShots(stock('Example,150,1,149,1'))[0]!;
    for (const bad of [{ ...shot, carry:null }, { ...shot, quality:'estimated' as const },
      { ...shot, carryLanding:{sideYds:Infinity,intendedCarryYds:149} },
      { ...shot, carryLanding:{sideYds:0,intendedCarryYds:NaN} }]) {
      expect(toEngine([], [bad]).shots[0]).toMatchObject({lateralYds:null,longitudinalYds:null});
    }
  });

  it('excludes unconfirmed swings, wrong sources, repeats and ambiguous club identity', () => {
    const rows = stock(pattern(10));
    for (const group of [reviewed(pattern(10)).shots, rows.map(s=>({...s,origin:'manual' as const})),
      rows.map(s=>({...s,environment:'course' as const})), Array(10).fill(rows[0]),
      rows.map((s,i)=>({...s,clubId:i%2 ? 'one':'two'}))]) {
      expect(analyze(inputs(restore(group))).dispersion.status).toBe('not_collected');
    }
  });

  it.each([[1,'needs_more','insufficient'],[9,'needs_more','insufficient'],[10,'ready','limited'],
    [20,'ready','moderate'],[40,'ready','solid']] as const)('uses existing sample gates at %i', (n,status,confidence) => {
    const result = analyze(inputs(restore(stock(pattern(n)))));
    expect(result.dispersion).toMatchObject({n,status,confidence});
    if (n < 10) expect(result.dispersion.value).toBeNull();
    else expect(result.dispersion.value?.clubs[0]).toMatchObject({ n, environment:'simulator', aimOffsetYds:null });
    expect(result.strokesGained.status).toBe('not_collected');
  });

  it('does not manufacture aim certainty from a constant lateral reading', () => {
    const result = analyze(inputs(restore(stock(pattern(10,true))))).dispersion;
    expect(result).toMatchObject({status:'needs_more', confidence:'insufficient', n:10, value:null, take:null});
    expect(result.invitation).toMatch(/variation/);
  });

  it('withholds constant depth, keeps a valid second club, and leaves all other insights alone', () => {
    const flat = Array.from({length:20}, (_,i) => ['Flat',150,i-10,150,i].join(',')).join('\n');
    expect(analyze(inputs(stock(flat))).dispersion.status).toBe('needs_more');
    const rows = restore(stock(flat + '\n' + pattern(10)));
    const {dispersion,...rest} = analyze(inputs(rows));
    const legacy = analyze(inputs(rows.map(({carryLanding, ...old}) => old)));
    expect(dispersion.value?.clubs.map(c => c.club)).toEqual(['Example']);
    expect(dispersion.confidence).toBe('limited');
    expect(legacy).toEqual({...rest,dispersion:legacy.dispersion});
    expect(legacy.dispersion.status).toBe('not_collected');
  });

  it('does not count an invalid pair toward the gate or silently trim a real extreme', () => {
    const nine = stock(pattern(9) + '\nExample,150,151,150,10');
    expect(analyze(inputs(nine)).dispersion).toMatchObject({n:9,status:'needs_more',value:null});
    const ten = stock(pattern(9) + '\nExample,150,120,150,10');
    const result = analyze(inputs(ten)).dispersion;
    expect(result).toMatchObject({n:10,confidence:'limited'});
    expect(result.value?.clubs[0]).toMatchObject({biasLateralYds:12,aimOffsetYds:null});
  });
});

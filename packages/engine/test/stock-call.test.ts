import { describe, expect, it } from 'vitest';
import {
  bagNumbers,
  buildCaddieDecision,
  buildTalkContext,
  calculateDistance,
  chooseStockClub,
  sampleTalkReply,
  starterBag,
  stockCall,
  STOCK_LONG_ALLOWANCE_YARDS,
  STOCK_SHORT_ALLOWANCE_YARDS,
  type BagNumber,
  type DistanceResult,
} from '@coopr/engine';

const starter = starterBag(4);
const starterNumbers = bagNumbers(starter.clubs, [], starter.numbers);

function club(
  label: string,
  yards: number,
  metric: BagNumber['metric'] = 'total',
  clubId = label,
): BagNumber {
  return { clubId, label, yards, metric, source: 'entered' };
}

const ownerBag = [
  club('Driver', 186),
  club('5 iron', 162),
  club('7 iron', 154),
  club('9 iron', 146),
];

function cardDistance(rawYards: number, targetId: string): DistanceResult {
  const d = calculateDistance({
    context: 'holeCard',
    rawYards,
    headwindMph: null,
    elevationFeet: null,
    temperatureF: null,
    target: { id: targetId, kind: 'hole' },
    evidence: {
      raw: { source: 'card' },
      wind: { source: 'weather' },
      elevation: { source: 'terrain', targetId },
      temperature: { source: 'weather' },
    },
  });
  if ('error' in d) throw new Error(d.error);
  return d;
}

describe('ordinary club pick', () => {
  it('keeps the named short and long allowances', () => {
    expect(STOCK_SHORT_ALLOWANCE_YARDS).toBe(3);
    expect(STOCK_LONG_ALLOWANCE_YARDS).toBe(15);
  });

  it.each([
    [151, '5 iron'],
    [148, '6 iron'],
    [193, '3 wood'],
    [195, 'Driver'],
    [196, 'Driver'],
    [168, '4 hybrid'],
    [380, 'Driver'],
  ] as const)('starter bag at %i calls %s', (yards, label) => {
    expect(stockCall(starterNumbers, yards, true)?.label).toBe(label);
  });

  it.each([
    [170, '5 iron'],
    [168, '5 iron'],
    [155, '7 iron'],
    [148, '9 iron'],
  ] as const)('owner bag at %i calls %s', (yards, label) => {
    expect(stockCall(ownerBag, yards, false)?.label).toBe(label);
  });

  it('treats gaps of -4, -3, 0, +15 and +16 by the reach window', () => {
    expect(stockCall([club('Short', 146), club('Long', 160)], 150, false)?.label).toBe('Long');
    expect(stockCall([club('Short', 147), club('Long', 160)], 150, false)?.label).toBe('Short');
    expect(stockCall([club('Even', 150), club('Long', 166)], 150, false)?.label).toBe('Even');
    expect(stockCall([club('Short', 140), club('Long', 165)], 150, false)?.label).toBe('Long');
    expect(stockCall([club('Short', 136), club('Long', 166)], 150, false)?.label).toBe('Short');
  });

  it('picks the only usable club, and returns null for an empty or unusable bag', () => {
    expect(stockCall([club('7 iron', 150)], 180, false)?.label).toBe('7 iron');
    expect(stockCall([], 150, false)).toBeNull();
    expect(stockCall([club('7 iron', 0), club('8 iron', Number.NaN)], 150, false)).toBeNull();
    expect(chooseStockClub([], 150)).toBeNull();
  });

  it('breaks duplicate yardages by carry, then the longer club, then a stable id', () => {
    const same = [club('8 iron', 150, 'total', 'b-eight'), club('7 iron', 150, 'carry', 'a-seven')];
    expect(stockCall(same, 150, false)).toMatchObject({ label: '7 iron', metric: 'carry' });
    expect(stockCall([...same].reverse(), 150, false)).toMatchObject({ label: '7 iron', metric: 'carry' });
    const tiedGap = [club('Short', 140, 'total', 'short'), club('Long', 160, 'total', 'long')];
    expect(stockCall(tiedGap, 150, false)?.label).toBe('Long');
    expect(stockCall([...tiedGap].reverse(), 150, false)?.label).toBe('Long');
    const twins = [club('PW', 105, 'total', 'pw-b'), club('GW', 105, 'total', 'pw-a')];
    expect(stockCall(twins, 105, false)?.clubId).toBe('pw-a');
    expect(stockCall([...twins].reverse(), 105, false)?.clubId).toBe('pw-a');
  });

  it('does not mix carry and total, and still prefers carry on a tied gap', () => {
    const mixed = [club('Driver', 200, 'total', 'driver'), club('3 wood', 200, 'carry', '3w')];
    expect(stockCall(mixed, 200, false)).toMatchObject({ label: '3 wood', metric: 'carry', yards: 200 });
    expect(starterNumbers.every((n) => n.metric === 'total')).toBe(true);
    expect(stockCall(starterNumbers, 151, true)?.metric).toBe('total');
  });

  it('ignores bag order, including a reversed starter bag', () => {
    const shuffled = [...starterNumbers].reverse();
    for (const yards of [151, 148, 193, 195, 196, 168, 380]) {
      expect(stockCall(shuffled, yards, true)).toEqual(stockCall(starterNumbers, yards, true));
    }
  });

  it('uses the shortest club on a very short target and Driver beyond every club', () => {
    expect(stockCall(starterNumbers, 20, false)?.label).toBe('LW');
    expect(stockCall(starterNumbers, 400, true)?.label).toBe('Driver');
    expect(stockCall(starterNumbers, 0, true)).toBeNull();
    expect(stockCall(starterNumbers, 1001, true)).toBeNull();
  });

  it('uses the yards it is given, so an already adjusted target is not adjusted again', () => {
    expect(stockCall(starterNumbers, 151, false)?.label).toBe('5 iron');
    expect(stockCall(starterNumbers, 148, false)?.label).toBe('6 iron');
  });

  it('says Closest only when that is true, Gets you there when clubbing up, and how far a short club is', () => {
    expect(stockCall(starterNumbers, 168, true)?.reason).toBe('Closest to your yardage.');
    expect(stockCall(starterNumbers, 151, true)?.reason).toBe(
      'Gets you there, about 9 yd long. Ease off a little.',
    );
    expect(stockCall(starterNumbers, 195, true)?.reason).toBe(
      'Gets you there, about 15 yd long. Ease off a little.',
    );
    expect(stockCall(starterNumbers, 148, true)?.reason).toBe('About 3 yd short.');
    expect(stockCall(starterNumbers, 380, true)?.reason).toBe('About 170 yd left on line.');
    expect(stockCall(starterNumbers, 151, true)?.reason).not.toMatch(/Closest to your yardage/);
    expect(stockCall(starterNumbers, 151, true)?.reason).not.toMatch(/clear|hazard|will reach/i);
    expect(stockCall(starterNumbers, 168, true)?.aim).toBe('Green center');
    expect(stockCall(starterNumbers, 380, true)?.aim).toBe('Wide fairway');
    expect(stockCall(starterNumbers, 20, false)?.aim).toBe('Soft shot');
    expect(stockCall(starterNumbers, 151, true)?.basis).toBe('estimated total');
  });

  it('says how far past only when the club is more than 5 yards long', () => {
    const clubUp = [club('Short', 146), club('Five', 155), club('Six', 156)];
    expect(stockCall([club('Short', 146), club('Five', 155)], 150, false)?.reason).toBe('Gets you there.');
    expect(stockCall(clubUp, 150, false)?.label).toBe('Five');
    expect(stockCall([club('Short', 146), club('Six', 156)], 150, false)?.reason).toBe(
      'Gets you there, about 6 yd long. Ease off a little.',
    );
    const spoken =
      'Driver, 210 yards estimated total. Green center. ' + stockCall(starterNumbers, 195, true)!.reason;
    expect(spoken).toBe(
      'Driver, 210 yards estimated total. Green center. Gets you there, about 15 yd long. Ease off a little.',
    );
    expect(stockCall(starterNumbers, 380, true)?.reason).toBe('About 170 yd left on line.');
    expect(stockCall(starterNumbers, 380, true)?.reason).not.toMatch(/Gets you there/);
    expect(stockCall(starterNumbers, 355, true)?.reason).not.toMatch(/Gets you there/);
  });

  it('keeps the -3 and +15 limits inclusive despite subtraction noise', () => {
    expect(128.05 - 113.05).toBeGreaterThan(15);
    expect(125.05 - 128.05).toBeLessThan(-3);
    expect(stockCall([club('Short', 110), club('Limit', 128.05)], 113.05, false)?.label).toBe('Limit');
    expect(stockCall([club('Limit', 125.05), club('Long', 140)], 128.05, false)?.label).toBe('Limit');
    expect(stockCall([club('Short', 110), club('Over', 128.15)], 113.05, false)?.label).toBe('Short');
    expect(stockCall([club('Under', 124.95), club('Long', 140)], 128.05, false)?.label).toBe('Long');
  });

  it('never prints 0 yards short and treats a rounded-zero miss as on the number', () => {
    expect(stockCall([club('7 iron', 145)], 145.4, false)?.reason).toBe('Closest to your yardage.');
    expect(stockCall([club('7 iron', 145)], 145.4, false)?.reason).not.toMatch(/0 yd short/);
    expect(stockCall(starterNumbers, 145.4, false)?.reason).not.toMatch(/About 0 yd short/);
  });
});

describe('card, Ask, and spoken pick share the ordinary call', () => {
  it.each([151, 148, 193, 195, 168] as const)('agrees on club and yards at %i', async (yards) => {
    const pick = stockCall(starterNumbers, yards, true)!;
    const targetId = 'card-' + yards;
    const decision = buildCaddieDecision({
      scope: { roundId: 'r', courseId: 'auburn', hole: 14, tee: 'white', targetId, profileRevision: '1' },
      distance: cardDistance(yards, targetId),
      metric: 'total',
      profiles: [],
      numbers: starterNumbers,
    });
    expect(decision.clubLabel).toBe(pick.label);
    expect(decision.pick?.yards).toBe(pick.yards);
    expect(decision.pick?.label).toBe(pick.label);
    const context = buildTalkContext({
      hole: 14,
      par: 3,
      gpsYards: yards,
      decision,
      profiles: [],
    });
    const ask = await sampleTalkReply(context, 'What should I hit?');
    expect(ask.line).toContain(pick.label);
    expect(ask.line).toContain(String(pick.yards));
    expect(decision.clubLabel).toBe(pick.label);
    expect(decision.pick?.yards).toBe(pick.yards);
    expect(decision.reason).toContain(String(pick.yards));
  });
});

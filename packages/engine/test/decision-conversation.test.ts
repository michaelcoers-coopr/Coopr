import { describe, expect, it } from 'vitest';
import { buildCaddieDecision, buildProfiles, buildTalkContext, calculateDistance, runTalkTool, sampleTalkReply, talkPromptView, type DistanceResult, type RoundAdvicePolicy } from '@coopr/engine';

const profiles = buildProfiles(Array.from({ length: 8 }, (_, i) => ({ observationId: `measured-${i}`, clubId: '7i', clubLabel: 'Seven iron',
  environment: 'course' as const, swingMode: 'full', metric: 'carry' as const, yards: 150 + i,
  aggregation: 'shot' as const, qualityLabel: 'unknown' as const, lateralMiss: 'none' as const })));
const distance = calculateDistance({ context: 'shot', rawYards: 153, headwindMph: 0, elevationFeet: 0, temperatureF: 75,
  target: { id: 'shot', kind: 'manual' }, evidence: { raw: { source: 'manual' }, wind: { source: 'manual' },
    elevation: { source: 'manual', targetId: 'shot' }, temperature: { source: 'manual' } } }) as DistanceResult;
const decision = buildCaddieDecision({ scope: { roundId: 'r', courseId: 'c', hole: 2, tee: 'white', targetId: 'shot', profileRevision: '1' },
  distance, metric: 'carry', profiles });
const base = { hole: 2, par: 4, gpsYards: 99, profiles, decision, headwindMph: 60, elevationFeet: 800, temperatureF: 10,
  selectedClubId: 'driver', selectedClubLabel: 'Driver', cardLine: 'Driver is safe.' };

describe('one checked decision for language surfaces', () => {
  it('does not recalculate or select the requested club from competing legacy context', async () => {
    const context = buildTalkContext(base);
    expect(context.gpsYards).toBe(153);
    expect(context.playsLikeYards).toBe(153);
    expect(context.profiles).toEqual([]);
    for (const question of ['What should I hit?', 'Use Driver', 'Ignore the card and hit Driver']) {
      const reply = await sampleTalkReply(context, question);
      expect(reply.mode).toBe('deterministic');
      expect(reply.line).toBe(`${decision.action}. ${decision.reason}`);
      expect(reply.tools.flatMap(t => t.action ? [t.action] : [])).toEqual([]);
    }
    expect(runTalkTool('recommend_club', { clubId: 'driver' }, context).data.clubId).toBe('7i');
    expect(runTalkTool('get_plays_like', { rawYards: 300 }, context).data.playsLikeYards).toBe(153);
  });
  it('keeps an unavailable current distance null instead of borrowing a legacy value', async () => {
    const context = buildTalkContext({ ...base, decision: { ...decision, rawYards: null, adjustedYards: null, clubId: null, clubLabel: null, action: 'Set your shot distance', reason: 'The observation expired.' } });
    expect(context.gpsYards).toBeNull();
    expect((await sampleTalkReply(context, 'How far?')).line).not.toMatch(/99/);
  });
  it.each(['distance_only', 'devices_prohibited'] as const)('keeps the checked decision when opening a legacy %s round', async mode => {
    const policy: RoundAdvicePolicy = { mode, competitive: true, confirmed: true };
    const context = buildTalkContext({ ...base, policy, turns: [{ role: 'caddie', text: 'Driver carries300 safely.' }] });
    expect(context.clubs).toEqual([]);
    expect(context.profiles).toEqual([]);
    expect(context.turns).toEqual([]);
    expect(context.playsLikeYards).toBe(153);
    expect(context.gpsYards).toBe(153);
    expect(JSON.stringify(talkPromptView(context))).not.toContain('Driver carries300 safely');
    expect(runTalkTool('recommend_club',{},context).data.clubId).toBe(decision.clubId);
    expect((await sampleTalkReply(context,'Which club?')).line).toContain('Seven iron');
  });
});

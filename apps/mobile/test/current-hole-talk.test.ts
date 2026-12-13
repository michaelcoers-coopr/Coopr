import { afterEach, expect, it, vi } from 'vitest';
import { buildCaddieDecision, buildTalkContext, type RoundAdvicePolicy } from '@coopr/engine';
import { requestTalk } from '../src/talk-client';

const checked = (hole: number, courseId = 'high-cedars', decisionHole = hole, policy?: RoundAdvicePolicy) => {
  const decision = buildCaddieDecision({
    scope: { roundId: 'saved', courseId, hole: decisionHole, tee: 'white', targetId: 'unknown', profileRevision: '' },
    distance: null, metric: 'carry', profiles: [], policy,
  });
  return buildTalkContext({ decision, policy, hole, par: 4, gpsYards: null });
};

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it.each([
  ['What hole am I on?', 2, 'high-cedars'],
  [' WHICH   hole are we playing right now?! ', 18, 'auburn'],
  ['What’s my current hole number?', 1, 'other-course'],
  ['what hole number am I on', 5, 'auburn'],
] as const)('answers %s from this round without network, club advice or actions', async (question, hole, course) => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  vi.stubEnv('EXPO_PUBLIC_EXTRACT_URL', 'https://example.invalid');
  const reply = await requestTalk(question, checked(hole, course));
  const line = `Your round is on hole ${hole}.`;
  expect(reply).toMatchObject({ line, sentences: [line], mode: 'deterministic', tools: [] });
  expect(fetch).not.toHaveBeenCalled();
});

it('does not guess from missing, ambiguous, invalid or stale selections', async () => {
  const contexts = [checked(0, 'unknown'), checked(2, 'unknown'), checked(19), checked(1.5),
    checked(4, 'auburn', 3), buildTalkContext({ hole: 7, par: null, gpsYards: null })];
  for (const context of contexts) {
    const reply = await requestTalk('Current hole?', context);
    expect(reply.line).toBe('Open a round to see your current hole.');
    expect(reply.tools).toEqual([]);
  }
});

it.each(['distance_only', 'devices_prohibited', 'practice'] as const)('retains restrictions for competitive %s', async mode => {
  const context = checked(7, 'auburn', 7, { mode, competitive: true, confirmed: mode !== 'practice' });
  const reply = await requestTalk('What hole am I on?', context);
  expect(reply.line).toContain('Follow the restrictions');
  expect(reply.line).not.toContain('7');
  expect(reply.tools).toEqual([]);
});

it('keeps commands and unrelated advice on their original paths', async () => {
  const context = checked(6);
  expect((await requestTalk('Next hole', context)).tools[0]?.action?.tool).toBe('next_hole');
  expect((await requestTalk('What should I hit?', context)).line).toContain('Set your shot distance');
});

import { sampleTalkReply, type TalkAction, type TalkContext, type TalkReply, type TalkToolResult } from '@coopr/engine';
import { askIntent, asksAboutClearance, asksAboutLocation, checkedAnswer, CLEARANCE_LINE, locationAnswer } from './checked-answer';
import { parseAsk } from '@coopr/engine';
import type { CourseWeather } from './auburn-weather';
import { talkSentences } from '@coopr/engine';
import { extractionUrl } from './extract-client';
import { hostedAuthHeaders } from './install-client';

/** Shown whenever the reply is the on-phone script, including when no server is set. */
export const SAMPLE_ANSWER_LABEL = 'Sample answer. Not from a live caddie.';

function parseStream(text: string): TalkReply | null {
  let mode: TalkReply['mode'] = 'sample';
  const sentences: string[] = [];
  const tools: TalkToolResult[] = [];
  let line = '';
  for (const block of text.split('\n\n')) {
    const row = block.split('\n').find((item) => item.startsWith('data:'));
    if (!row) continue;
    let payload: { type?: string; mode?: string; text?: string; line?: string; name?: string; ok?: boolean; data?: Record<string, unknown>; action?: TalkAction | null };
    try {
      payload = JSON.parse(row.slice(5).trim()) as typeof payload;
    } catch {
      continue;
    }
    if (payload.type === 'mode' && (payload.mode === 'live' || payload.mode === 'sample')) mode = payload.mode;
    if (payload.type === 'delta' && payload.text) sentences.push(payload.text);
    if (payload.type === 'tool' && payload.name) {
      tools.push({
        name: payload.name,
        ok: payload.ok === true,
        data: payload.data ?? {},
        action: payload.action ?? null,
        line: '',
      });
    }
    if (payload.type === 'done' && payload.line) line = payload.line;
  }
  if (!line && sentences.length === 0) return null;
  return { mode, line: line || sentences.join(' '), sentences: sentences.length > 0 ? sentences : [line], tools, heard: mode === 'live' };
}

// Match only a standalone position question. Leave navigation and scoring commands alone.
function asksCurrentHole(transcript: string): boolean {
  const text = transcript.trim().toLowerCase().replace(/[’]/g, "'").replace(/[.?!]+$/, '').trim().replace(/\s+/g, ' ');
  return /^(?:what|which) hole(?: number)? (?:am i|are we) (?:on|playing)(?: (?:now|right now))?$/.test(text)
    || /^(?:what is|what's) (?:my|our|the) (?:current )?hole(?: number)?$/.test(text)
    || /^(?:current hole|hole number)$/.test(text);
}

export const PLAN_HAZARD_NOTE = "I haven't checked for water or bunkers.";

function withPlanNote(
  reply: TalkReply & { crossing?: boolean; offerYards?: number },
  context: TalkContext,
): TalkReply & { crossing?: boolean; offerYards?: number } {
  const line = reply.line;
  if (!line || /can't confirm clearance|Check hazards separately|haven't checked for water or bunkers/i.test(line)) return reply;
  const decision = context.decision;
  const plan = !!(decision?.action && decision.reason && line.includes(decision.action) && line.includes(decision.reason)
    && decision.action !== 'Set your shot distance');
  if (!plan) return reply;
  const next = `${line.replace(/\s*$/, '')} ${PLAN_HAZARD_NOTE}`;
  return { ...reply, line: next, sentences: talkSentences(next) };
}

/** Local checked answers take precedence over the hosted caddie. */
export async function requestTalk(
  transcript: string, context: TalkContext, sky?: CourseWeather, pendingCrossing = false,
): Promise<TalkReply & { crossing?: boolean; offerYards?: number }> {
  return withPlanNote(await answerTalk(transcript, context, sky, pendingCrossing), context);
}

async function answerTalk(
  transcript: string, context: TalkContext, sky?: CourseWeather, pendingCrossing = false,
): Promise<TalkReply & { crossing?: boolean; offerYards?: number }> {
  const intent = askIntent(transcript, pendingCrossing);
  const crossing = intent === 'clearance' || asksAboutClearance(transcript, pendingCrossing);
  const answer = checkedAnswer(transcript, context, sky, crossing);
  if (answer) return { crossing, mode: 'deterministic', line: answer, sentences: talkSentences(answer), tools: [], heard: false };
  if (crossing) {
    return { crossing: true, mode: 'deterministic', line: CLEARANCE_LINE, sentences: talkSentences(CLEARANCE_LINE), tools: [], heard: false };
  }
  if (intent === 'location' || asksAboutLocation(transcript)) {
    const line = locationAnswer(transcript, context);
    return { mode: 'deterministic', line, sentences: talkSentences(line), tools: [], heard: false };
  }
  const spoken = await parseAsk(transcript);
  const yards = spoken.distanceYards;
  const spokenBits = transcript.toLowerCase().split(/\bor\b|,/).map(part => part.trim()).filter(Boolean);
  const spokenYards = (await Promise.all(spokenBits.map(part => parseAsk(part)))).map(part => part.distanceYards).filter((value): value is number => value != null);
  const found = [...transcript.toLowerCase().matchAll(/\b(\d{2,3})\b/g)].map(match => Number(match[1]));
  const ambiguous = new Set([...found, ...spokenYards].filter(value => value >= 20 && value <= 500)).size > 1;
  const current = context.decision?.rawYards;
  const asksClubForYards = /\b(?:club|what should i|which)\b/i.test(transcript);
  const bareYards = /^(?:\d{2,3}|(?:thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[-\s](?:one|two|three|four|five|six|seven|eight|nine))?)\s*(?:yards?|yds?)?$/i
    .test(transcript.trim().replace(/[.?!]+$/, ''));
  if (!ambiguous && (asksClubForYards || bareYards) && yards != null && current != null && Math.round(yards) !== Math.round(current)) {
    const line = `That is your number, ${Math.round(yards)} yards. I will not reuse the previous plan. Tap Use ${Math.round(yards)} yards to set it.`;
    return { mode: 'deterministic', line, sentences: talkSentences(line), tools: [], heard: false, offerYards: Math.round(yards) };
  }
  if (/\b(?:yards?|yds?)\b/.test(transcript) && yards == null && /\b(?:club|hit|play)\b/i.test(transcript)) {
    const line = 'Enter that distance in How far is your target in yards?';
    return { mode: 'deterministic', line, sentences: talkSentences(line), tools: [], heard: false };
  }
  if (pendingCrossing && intent === 'unclear' && context.decision) {
    const club = `${context.decision.action}. ${context.decision.reason}`;
    const line = `${club} COOPR cannot confirm the carry.`;
    return { crossing: true, mode: 'deterministic', line, sentences: talkSentences(line), tools: [], heard: false };
  }
  if (asksCurrentHole(transcript)) {
    // This describes the scorecard selection, never a GPS position.
    const scope = context.decision?.scope;
    const hole = context.hole;
    const known = scope?.courseId && scope.courseId !== 'unknown' && scope.roundId
      && scope.hole === hole && Number.isInteger(hole) && hole >= 1 && hole <= 18;
    const line = known ? `Your round is on hole ${hole}.` : 'Open a round to see your current hole.';
    return { mode: 'deterministic', line, sentences: [line], tools: [], heard: false };
  }
  const scope = context.decision?.scope;
  const scoped = !!(scope?.courseId && scope.courseId !== 'unknown' && scope.roundId
    && scope.hole === context.hole && Number.isInteger(context.hole) && context.hole >= 1 && context.hole <= 18);
  // A mismatched or incomplete checked card cannot be reused as club advice.
  if (context.decision && !scoped) {
    const line = 'Set your shot distance in COOPR Caddie. Use the yards from your ball to the spot you want to land it.';
    return { mode: 'deterministic', line, sentences: talkSentences(line), tools: [], heard: false };
  }
  // The checked card is authoritative. Language cannot replace its decision or restrictions.
  if (context.decision) {
    const reply = await sampleTalkReply(context, transcript);
    return { ...reply, mode: 'deterministic' };
  }
  const base = extractionUrl();
  if (!base) return sampleTalkReply(context, transcript);
  try {
    const response = await fetch(`${base}/v1/caddie`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await hostedAuthHeaders()) },
      body: JSON.stringify({ transcript, context }),
    });
    if (!response.ok) return sampleTalkReply(context, transcript);
    const text = await response.text();
    return parseStream(text) ?? sampleTalkReply(context, transcript);
  } catch {
    return sampleTalkReply(context, transcript);
  }
}

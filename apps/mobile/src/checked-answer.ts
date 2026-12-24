import { type TalkContext } from '@coopr/engine';
import type { CourseWeather } from './auburn-weather';

function wind(sky?: CourseWeather) {
  const unavailable = "I don't have a recent wind reading. Check the flag at your target.";
  if (!sky?.available || !Number.isFinite(sky.observedAt) || sky.observedAt == null) return unavailable;
  const age = Date.now() - sky.observedAt;
  if (
    age < -60000 ||
    age > 90 * 60000 ||
    !Number.isFinite(sky.windMph) ||
    sky.windMph < 0 ||
    !Number.isFinite(sky.windFromDeg) ||
    sky.windFromDeg < 0 ||
    sky.windFromDeg > 360
  )
    return unavailable;
  const place = 'station' in sky ? 'The nearby station' : 'Apple Weather';
  const direction = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][
    Math.round(sky.windFromDeg / 45) % 8
  ];
  const condition = sky.windMph < 0.5 ? 'calm winds' : `${Math.round(sky.windMph)} mph from the ${direction}`;
  const minutes = Math.floor(age / 60000);
  return `${place} reported ${condition} ${minutes < 1 ? 'just now' : minutes === 1 ? 'a minute ago' : minutes + ' minutes ago'}. Check the flag at your target.`;
}

// Only answer a whole question. Never reinterpret a command or choose a different club.
export function checkedAnswer(text: string, context: TalkContext, sky?: CourseWeather): string | null {
  const d = context.decision;
  if (
    !d ||
    d.scope.hole !== context.hole ||
    !d.scope.roundId ||
    !d.scope.courseId ||
    d.scope.courseId === 'unknown' ||
    !Number.isInteger(context.hole) ||
    context.hole < 1 ||
    context.hole > 18
  )
    return null;
  const q = text
    .trim()
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/[.?!]+$/, '')
    .trim()
    .replace(/\s+/g, ' ');
  if (
    /^(?:wind|wind check|how(?:'s| is) the wind|what(?:'s| is) the wind(?: doing| like)?|which way is the wind blowing)$/.test(
      q,
    )
  )
    return wind(sky);
  if (
    /^(?:my score|what(?:'s| is) my score(?: here| on this hole)?|what did i score(?: here| on this hole)?)$/.test(
      q,
    )
  ) {
    const score = context.scoreStrokes;
    return score != null && Number.isInteger(score) && score > 0
      ? `You have ${score} ${score === 1 ? 'stroke' : 'strokes'} on hole ${context.hole}.`
      : `You haven't entered a score for hole ${context.hole} yet.`;
  }
  if (
    /^(?:can (?:i|we) (?:carry|clear)|will (?:it|this|that) (?:carry|clear)|is (?:this|that) (?:safe|enough))(?: .*)?$/.test(
      q,
    )
  ) {
    return "I can't confirm clearance. Measure the far edge from your ball and check the landing area.";
  }
  const why =
    /^(?:why(?: that club| this club| that pick)?|how confident are you|what(?:'s| is) my range|how far do i carry it)$/.test(
      q,
    );
  const pick =
    /^(?:club pick|what(?:'s| is) the play|what (?:club )?should i (?:hit|play|use)|which club(?: should i (?:hit|use))?|what would you hit)$/.test(
      q,
    );
  if (!why && !pick) return null;
  if (d.pick) {
    if (q === 'how far do i carry it' && d.pick.metric === 'total')
      return 'I only have a total. Measure where the ball lands for carry.';
    return d.action + '. ' + d.reason;
  }
  if (d.status === 'unavailable' || !d.clubLabel) {
    if (d.action === 'Set your shot distance')
      return 'Set your shot distance in COOPR Caddie. Use the yards from your ball to the spot you want to land it.';
    return `${d.action}. ${d.reason}`;
  }
  // Wedges, verified hazards and custom aiming instructions carry their own caveats.
  if (
    !d.sampleCount ||
    !d.rawYards ||
    d.aim ||
    d.reason.includes('not guaranteed') ||
    d.scope.targetId.endsWith(':card')
  )
    return null;
  const club = d.clubLabel.split(' · ')[0]?.trim() || d.clubLabel;
  const target = Math.round(d.adjustedYards ?? d.rawYards);
  const yardage = d.adjustedYards == null ? `${target} yards before adjustments` : `an estimated ${target} yards`;
  const tentative = d.status === 'preliminary';
  const choice = tentative ? "I'd lean toward your" : "I'd play your";
  const band = d.observedBand;
  if (why && band && d.sampleCount >= 5 && band.metric === 'carry') {
    return `Your ${club} has a median carry of ${Math.round(band.p50)} yards over ${d.sampleCount} shots. The middle range was ${Math.round(band.p20)} to ${Math.round(band.p80)} yards.${tentative ? ' This is a tentative pick.' : ''}`;
  }
  const lead = `For ${yardage}, ${choice} ${club}.`;
  if (!band || d.sampleCount < 5)
    return (
      lead +
      (d.sampleCount === 1 ? ' I only have one shot to go on.' : ` That's based on just ${d.sampleCount} shots.`)
    );
  return lead + (tentative ? ' Treat that as a starting point.' : '');
}

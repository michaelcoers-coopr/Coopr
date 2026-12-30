import type { CaddieDecision, DistanceProfile } from '@coopr/engine';
import type { LocalShot } from './local-store';

type SpokenDecision = Pick<CaddieDecision,
  'pick' | 'status' | 'clubLabel' | 'rawYards' | 'adjustedYards' | 'sampleCount' | 'teePlan'
> & Partial<Pick<CaddieDecision, 'action' | 'reason'>>;

export function clubCall(d: SpokenDecision) {
  if (d.teePlan && d.action && d.reason) return d.action + '. ' + d.reason;
  if (d.pick) return (d.pick.fromTee?'Tee plan from the card. ':'')+d.pick.label+', '+d.pick.yards+' yards '+d.pick.basis+'. '+d.pick.aim+'. '+d.pick.reason;
  if (!d.clubLabel || !d.rawYards || d.sampleCount < 1 ||
      (d.status !== 'preliminary' && d.status !== 'recommend')) return null;
  const distance = d.adjustedYards == null
    ? 'You have ' + Math.round(d.rawYards) + ' yards, before adjustments.'
    : 'This plays about ' + Math.round(d.adjustedYards) + ' yards.';
  const club = d.status === 'preliminary' ? 'My tentative pick is your ' : 'I’d take your ';
  return distance + ' ' + club + d.clubLabel + '. Check the carry over any trouble.';
}

export function measuredSource(profile: DistanceProfile, shots: readonly LocalShot[]) {
  if (process.env.EXPO_PUBLIC_FOUNDER_TOOLS !== '1') return null;
  const ids = new Set(profile.measured?.observationIds ?? []);
  if (!ids.size || profile.environment !== 'simulator' || profile.metric !== 'carry') return null;
  const matched = new Set(shots.filter(s => ids.has(s.id) && s.clubId === profile.clubId &&
    s.environment === 'simulator' && s.sourceApp === 'TrackMan transcription' && s.carry != null).map(s => s.id));
  return matched.size ? matched.size + ' of ' + ids.size + ' from TrackMan' : null;
}

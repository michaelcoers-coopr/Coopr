export type CaddieTalk = 'full' | 'calls' | 'off';

export const DEFAULT_CADDIE_TALK: CaddieTalk = 'full';

export const CADDIE_TALK_LABELS: Record<CaddieTalk, string> = {
  full: 'Full',
  calls: 'Calls only',
  off: 'Off',
};

export function parseCaddieTalk(value: unknown): CaddieTalk {
  return value === 'calls' || value === 'off' || value === 'full' ? value : DEFAULT_CADDIE_TALK;
}

export function golfCallsOn(mode: CaddieTalk): boolean {
  return mode === 'full' || mode === 'calls';
}

export function roastsOn(mode: CaddieTalk): boolean {
  return mode === 'full';
}

export function reactionsOn(mode: CaddieTalk): boolean {
  return mode === 'full';
}

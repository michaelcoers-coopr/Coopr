import { readDevice } from '../../device-store';
import { DEFAULT_CADDIE_TALK, parseCaddieTalk, type CaddieTalk } from './talk-mode';

export function readCaddieTalk(): CaddieTalk {
  try {
    return parseCaddieTalk(readDevice().settings.caddieTalk);
  } catch {
    return DEFAULT_CADDIE_TALK;
  }
}

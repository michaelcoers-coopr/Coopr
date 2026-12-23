import { loadAuburnPilot, loadHighCedarsPilot } from '@coopr/course';
import { AUBURN_KEY, HIGH_CEDARS_KEY } from '../events/types';

export function loadPlayCourse(key: string) {
  if (key === AUBURN_KEY) return loadAuburnPilot();
  if (key === HIGH_CEDARS_KEY) return loadHighCedarsPilot();
  throw new Error('No verified course card');
}

export function courseKeyForName(name?: string) {
  if (name?.toLowerCase().includes('auburn')) return AUBURN_KEY;
  if (name?.toLowerCase().includes('high cedars')) return HIGH_CEDARS_KEY;
  return null;
}

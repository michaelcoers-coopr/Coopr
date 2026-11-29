import { loadFounderDataset } from '@coopr/seed';
import type { SwingHand } from '@coopr/swing';

/** The profile hand when this phone has one. Otherwise right. */
export function profileHand(): SwingHand {
  try {
    const hand = loadFounderDataset().player.dominantHand;
    return hand === 'left' ? 'left' : 'right';
  } catch {
    return 'right';
  }
}

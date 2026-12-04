/** Production exports set EXPO_PUBLIC_FOUNDER_TOOLS=0. Dev and test leave it unset. */
export function courseFixturesEnabled(flag: string | undefined = process.env.EXPO_PUBLIC_FOUNDER_TOOLS): boolean {
  return flag !== '0';
}

/** Dedicated routes own the tee, weather, and caddie. The generic path must not invent a different card. */
export function dedicatedPlayPath(courseId: string): '/auburn/play' | '/cedars/play' | null {
  if (courseId === 'auburn') return '/auburn/play';
  if (courseId === 'high-cedars') return '/cedars/play';
  return null;
}

/** Shipped public courses only. Synthetic, draft, and review packages stay off Home and Courses. */
export function courseIsDiscoverable(card: { public: boolean; synthetic: boolean; status: string } | null): boolean {
  return !!card && card.public && !card.synthetic && card.status === 'shipped';
}

export function courseIsPlayable(card: { public: boolean; synthetic: boolean; status: string } | null, flag?: string): boolean {
  if (!courseIsDiscoverable(card)) return courseFixturesEnabled(flag);
  return true;
}

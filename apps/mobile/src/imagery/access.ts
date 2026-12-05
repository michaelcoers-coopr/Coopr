/** Production exports set EXPO_PUBLIC_FOUNDER_TOOLS=0. An explicit argument wins, including undefined. */
export function courseFixturesEnabled(flag?: string): boolean {
  const value = arguments.length === 0 ? process.env.EXPO_PUBLIC_FOUNDER_TOOLS : flag;
  return value !== '0';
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
  if (courseIsDiscoverable(card)) return true;
  const value = arguments.length >= 2 ? flag : process.env.EXPO_PUBLIC_FOUNDER_TOOLS;
  return value !== '0';
}

import { StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, font } from '@coopr/tokens';
import { courseFixturesEnabled } from './access';
import type { ImageryView } from './resolve';
import type { ViewChoice } from './views';

/** Dev and test only. Production metro swaps this file for fixture-views-off. */
export function fixturePlay(flag: string | string[] | undefined): { on: boolean; choice: ViewChoice | null; pictureCourse: (view: ImageryView | null, courseId: string) => string } {
  const on = flag === 'views' && courseFixturesEnabled();
  if (!on) return { on: false, choice: null, pictureCourse: (_view, courseId) => courseId };
  return {
    on: true,
    choice: { available: ['cinematic', 'tactical'], defaultView: 'cinematic', showSelector: true },
    pictureCourse: (view, _courseId) => (view === 'tactical' ? 'high-cedars' : 'auburn'),
  };
}

export function FixtureBanner({ on }: { on: boolean }) {
  const insets = useSafeAreaInsets();
  if (!on) return null;
  return <Text style={[styles.fixture, { top: insets.top + 232 }]}>TEST FIXTURE - not approved</Text>;
}

const styles = StyleSheet.create({
  fixture: { position: 'absolute', left: 16, right: 16, textAlign: 'center', backgroundColor: colors.navy, color: colors.white, fontFamily: font.family, fontSize: 14, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 8 },
});

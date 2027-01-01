import { View, Text } from 'react-native';
import { Card, Choice, Muted } from '../../ui';
import { writePlayerSettings } from '../../device-store';
import { useSnapshot } from '../../golf';
import { CADDIE_TALK_LABELS, parseCaddieTalk, type CaddieTalk } from './talk-mode';

const MODES: CaddieTalk[] = ['full', 'calls', 'off'];

export function UncleDanTalkSettings() {
  const { settings } = useSnapshot();
  const mode = parseCaddieTalk(settings.caddieTalk);
  return (
    <Card>
      <Muted>Uncle Dan talks from recorded lines on this phone. No live voice bill.</Muted>
      <View style={{ gap: 8 }}>
        {MODES.map((value) => (
          <Choice
            key={value}
            label={CADDIE_TALK_LABELS[value]}
            selected={mode === value}
            onPress={() => writePlayerSettings({ caddieTalk: value })}
          />
        ))}
      </View>
      <Text style={{ color: '#5C6B7A', fontSize: 14, lineHeight: 20 }}>
        {mode === 'full'
          ? 'Full: a golf call on the shot, plus reactions after the hole is scored.'
          : mode === 'calls'
            ? 'Calls only: yardage, club, and conditions. No roasts.'
            : 'Off: the caddie stays quiet unless you ask.'}
      </Text>
    </Card>
  );
}

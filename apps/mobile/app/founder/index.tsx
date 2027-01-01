import { router } from 'expo-router';
import { FOUNDER_TOOLS_ENABLED } from '../../src/founder-flag';
import { readRecentErrors } from '../../src/error-reporter';
import { Button, Card, Muted, Screen, Title } from '../../src/ui';

const FLOWS = [
  ['a', 'A · 100 yard wedge'],
  ['b', 'B · 174 yard par 3'],
  ['c', 'C · 41 yard 54° pitch'],
  ['d', 'D · which club to replace'],
  ['bag', 'Founder bag'],
  ['round', 'High Cedars scorecard'],
] as const;

export default function FounderIndex() {
  if (!FOUNDER_TOOLS_ENABLED) {
    return (
      <Screen>
        <Title>Founder verification</Title>
        <Muted>Founder tools are off in this build.</Muted>
      </Screen>
    );
  }
  return (
    <Screen>
      <Title>Founder</Title>
      <Button label="Swing Lab" onPress={()=>router.push('/swing')}/>
      <Button label="TrackMan import" onPress={()=>router.push('/bag/distances')}/>
      <Button label="Course quality" onPress={()=>router.push('/course')}/>
      <Card>
        <Muted>Private. This is not a public demo. Founder history stays on this route.</Muted>
      </Card>
      {FLOWS.map(([id, label]) => (
        <Button key={id} label={label} onPress={() => router.push(`/founder/${id}`)} />
      ))}
      <Card>
        <Muted>Recent errors on this phone. They stay here for founder review. Nothing here is a name, email, Ask line, photo, or location.</Muted>
        {readRecentErrors().length === 0 ? <Muted>No recent errors on this phone.</Muted> : null}
        {readRecentErrors().map((report) => (
          <Muted key={`${report.at}-${report.kind}-${report.message}`}>
            {`${report.at} · ${report.kind} · ${report.screen} · ${report.message}`}
          </Muted>
        ))}
      </Card>
    </Screen>
  );
}

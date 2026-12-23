import { Stack } from 'expo-router';
import { ScrollView, Text } from 'react-native';
import { AERIAL_CREDIT } from '../src/aerial/project';
import { AI_ATTRIBUTION } from '../src/bag-scan/copy';
import { s } from '../src/clubhouse';
export default function About() {
  return (
    <ScrollView style={s.page} contentContainerStyle={s.pad}>
      <Stack.Screen options={{ title: 'About COOPR' }} />
      <Text style={s.title}>On the course</Text>
      <Text style={s.body}>
        Map data © OpenStreetMap contributors (ODbL). Card distances use course scorecards, including the 2019
        High Cedars card. Event cards also use OpenGolfAPI.
      </Text>
      <Text style={s.body}>
        Course drawings and tee positions are approximate. Some hazards are missing. Confirm distances on the
        course.
      </Text>
      {process.env.EXPO_PUBLIC_FOUNDER_TOOLS === '1' && <Text style={s.body}>{AERIAL_CREDIT}</Text>}
      <Text style={s.body}>
        Weather comes from Apple Weather or a nearby National Weather Service station when available.
      </Text>
      <Text style={s.body}>{AI_ATTRIBUTION}</Text>
    </ScrollView>
  );
}

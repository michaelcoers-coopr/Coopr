import { Redirect } from 'expo-router';
// Existing bookmarks and calendar links resolve to the same live scorecard.
export default function PlayLink() {
  return <Redirect href="/cedars/play" />;
}

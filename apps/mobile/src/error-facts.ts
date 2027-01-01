import Constants from 'expo-constants';
import { rememberedScreen } from './screen-name';

export interface ErrorFacts {
  version: string;
  build: string;
  screen: string;
}

function reported(value: string | null | undefined, fallback: string): string {
  const trimmed = value?.trim() ?? '';
  return trimmed || fallback;
}

/** Version, build, and screen only. No device name, location, or account. */
export function readErrorFacts(): ErrorFacts {
  const ios = Constants.platform?.ios;
  return {
    version: reported(Constants.expoConfig?.version ?? Constants.nativeAppVersion, '2.0.1'),
    build: reported(Constants.nativeBuildVersion ?? ios?.buildNumber, 'not reported'),
    screen: rememberedScreen() || 'Home',
  };
}

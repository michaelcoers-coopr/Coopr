import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const app = JSON.parse(readFileSync(join(here, '../app.json'), 'utf8')) as {
  expo: {
    ios: {
      privacyManifests: {
        NSPrivacyTracking: boolean;
        NSPrivacyCollectedDataTypes: { NSPrivacyCollectedDataType: string; NSPrivacyCollectedDataTypeTracking: boolean }[];
        NSPrivacyAccessedAPITypes: { NSPrivacyAccessedAPIType: string; NSPrivacyAccessedAPITypeReasons: string[] }[];
      };
    };
  };
};

describe('iOS privacy manifest config', () => {
  it('declares the collected data the app actually sends, with tracking off', () => {
    const manifest = app.expo.ios.privacyManifests;
    expect(manifest.NSPrivacyTracking).toBe(false);
    const types = manifest.NSPrivacyCollectedDataTypes.map((row) => row.NSPrivacyCollectedDataType);
    expect(types).toEqual([
      'NSPrivacyCollectedDataTypePreciseLocation',
      'NSPrivacyCollectedDataTypeName',
      'NSPrivacyCollectedDataTypeEmailAddress',
      'NSPrivacyCollectedDataTypePhotosorVideos',
      'NSPrivacyCollectedDataTypeOtherUserContent',
      'NSPrivacyCollectedDataTypeGameplayContent',
      'NSPrivacyCollectedDataTypeCrashData',
      'NSPrivacyCollectedDataTypeOtherDiagnosticData',
      'NSPrivacyCollectedDataTypeDeviceID',
    ]);
    expect(manifest.NSPrivacyCollectedDataTypes.every((row) => row.NSPrivacyCollectedDataTypeTracking === false)).toBe(true);
  });

  it('declares required-reason APIs used by the app and its iOS libraries', () => {
    const reasons = Object.fromEntries(
      app.expo.ios.privacyManifests.NSPrivacyAccessedAPITypes.map((row) => [row.NSPrivacyAccessedAPIType, row.NSPrivacyAccessedAPITypeReasons]),
    );
    expect(reasons.NSPrivacyAccessedAPICategoryUserDefaults).toEqual(['CA92.1']);
    expect(reasons.NSPrivacyAccessedAPICategoryFileTimestamp).toEqual(['C617.1', '3B52.1']);
    expect(reasons.NSPrivacyAccessedAPICategoryDiskSpace).toEqual(['E174.1', '85F4.1']);
    expect(reasons.NSPrivacyAccessedAPICategorySystemBootTime).toEqual(['35F9.1']);
    expect(JSON.stringify(reasons)).not.toContain('0A2A.1');
    expect(JSON.stringify(reasons)).not.toContain('1C8F.1');
  });

  it('keeps the privacy draft marked for Mike and does not rewrite the lawyer policy', () => {
    const draft = readFileSync(join(here, '../../../docs/APP_STORE_PRIVACY.md'), 'utf8');
    expect(draft).toContain('DRAFT for Mike');
    expect(draft).toContain('Precise Location');
    expect(draft).toContain('Crash Data');
    const privacy = readFileSync(join(here, '../app/privacy.tsx'), 'utf8');
    expect(privacy).toContain('DRAFT for lawyer review');
  });
});

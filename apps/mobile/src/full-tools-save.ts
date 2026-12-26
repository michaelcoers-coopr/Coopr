import { useCallback, useEffect, useRef, useState } from 'react';
import { usePreventRemove } from 'expo-router';
import { deviceSaveFailed, retryDeviceSave } from './device-store';
import { useLocalStore } from './local-store';
import { useRoundSaveFailed } from './personal-round-save';

/** Confirm both current copies before an app-controlled departure. */
export function useFullToolsSave() {
  const { roundSaveFailed, roundSavePending, retryRoundSave } = useLocalStore();
  const deviceFailed = useRoundSaveFailed();
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const retry = useCallback(async () => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setSaving(true);
    try {
      retryDeviceSave();
      const legacySaved = await retryRoundSave();
      return mounted.current && legacySaved && !deviceSaveFailed();
    } catch {
      return false;
    } finally {
      inFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  }, [retryRoundSave]);
  const failed = deviceFailed || roundSaveFailed;
  // The installed Expo Router hook also protects browser document unload.
  const disablePrevention = usePreventRemove(failed || saving || roundSavePending, ({ repeat }) => {
    void retry().then((saved) => { if (saved && mounted.current) repeat(); });
  });
  const leave = useCallback(async (navigate: () => void) => {
    if (!await retry() || !mounted.current) return;
    disablePrevention();
    navigate();
  }, [retry, disablePrevention]);
  return { failed, saving, retry, leave };
}

import { useSyncExternalStore } from 'react';
import { bagNumbers, starterBag } from '@coopr/engine';
import { readDevice, subscribeDevice, tryUpdateDevice } from './device-store';
import { mergePlayingIntoBag } from './device/snapshot';
import { useLocalStore } from './local-store';
export const useSnapshot = () => useSyncExternalStore(subscribeDevice, readDevice, readDevice);
export function useNumbers() {
  const { clubs, profiles, founderTools } = useLocalStore();
  const { settings } = useSnapshot();
  const numbers = bagNumbers(clubs, profiles, settings.numbers);
  const fallback = starterBag(4);
  return {
    numbers,
    active:
      !clubs.length && !founderTools
        ? bagNumbers(fallback.clubs, [], fallback.numbers)
        : numbers.filter((n) => clubs.some((c) => c.id === n.clubId && c.slot === 'in_play')),
  };
}
export function prepareBag(index: number) {
  const { clubs, numbers } = starterBag(index);
  return tryUpdateDevice((s) =>
    s.bag.length ? s : { ...s, bag: mergePlayingIntoBag([], clubs), settings: { ...s.settings, numbers } },
  );
}

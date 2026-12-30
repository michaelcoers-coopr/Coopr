import { createContext, useLayoutEffect, useMemo, useRef } from 'react';

// The editor is constructed above the shell, but Clear belongs to one open Why panel.
export const WhyIsOpen = createContext<() => boolean>(() => false);

export function usePanelLifetime(open: boolean) {
  const active = useRef<object | null>(null);
  const token = useMemo(() => ({}), [open]);
  useLayoutEffect(() => {
    active.current = open ? token : null;
    return () => { active.current = null; };
  }, [open, token]);
  return useMemo(() => ({
    current: () => active.current === token,
    // Revoke synchronously, before React commits a batched dismissal.
    finish() {
      if (active.current !== token) return false;
      active.current = null;
      return true;
    },
  }), [token]);
}

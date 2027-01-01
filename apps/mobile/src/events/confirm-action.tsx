import { useLayoutEffect, useRef, useState } from 'react';
import { BigButton, Note } from './ui';

/** Bind a confirmation to the displayed event and exact records under review. */
export function ConfirmAction({ scope, label, warning, run }: {
  scope: string; label: string; warning: string; run: () => void | Promise<void>;
}) {
  const [armed, arm] = useState<object | null>(null);
  const [busy, setBusy] = useState(false);
  const current = useRef<object | null>(null);
  const sending = useRef(false);
  useLayoutEffect(() => {
    arm(null);
    return () => { current.current = null; };
  }, [scope]);
  function cancel() {
    current.current = null;
    arm(null);
  }
  async function confirm() {
    if (!armed || current.current !== armed || sending.current) return;
    cancel();
    sending.current = true;
    setBusy(true);
    try { await run(); }
    finally { sending.current = false; setBusy(false); }
  }
  if (busy) return <Note>Saving…</Note>;
  if (!armed) return <BigButton label={label} tone="navy" onPress={() => {
    if (!sending.current) arm(current.current = {});
  }} />;
  return <>
    <Note>{warning}</Note>
    <BigButton label="Cancel" tone="navy" onPress={cancel} />
    <BigButton label={'Confirm: ' + label} onPress={() => void confirm()} />
  </>;
}

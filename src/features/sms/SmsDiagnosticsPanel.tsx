import { useState } from 'react';
import type { NativeSmsDiagnostics } from '../../../modules/kharcha-sms-parser';
import { clearNativeSmsDiagnostics, getNativePermissionSnapshot, getNativeSmsDiagnostics } from '../../parser/native';
import { useSms } from '../../state/SmsProvider';
import { Button } from '../../ui/Button';
import { Fact } from '../../ui/Facts';
import { SectionHead } from '../../ui/Rule';
import { Txt } from '../../ui/Text';

export const OUTCOME: Record<NonNullable<NativeSmsDiagnostics['live']>, string> = {
  checking: 'Received; processing not finished',
  queued: 'Parsed and queued',
  source_not_approved: 'Sender not enabled for your accounts',
  filtered: 'Skipped by SMS filters',
  unrecognized: 'Payment format not recognized',
  failed: 'Could not process or queue the message',
};

function time(value?: number) {
  return value ? new Date(value).toLocaleString() : 'None yet';
}

export function SmsDiagnosticsPanel() {
  const { tracking } = useSms();
  const snapshot = getNativePermissionSnapshot();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<NativeSmsDiagnostics | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = async (clear = false) => {
    setBusy(true);
    setError(false);
    try {
      if (clear) await clearNativeSmsDiagnostics();
      setData(await getNativeSmsDiagnostics());
    } catch {
      setData(null);
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button kind="quiet" label={open ? 'Hide SMS diagnostics' : 'Show SMS diagnostics'} disabled={busy} onPress={() => {
        setOpen(!open);
        if (!open) void refresh();
      }} />
      {open ? (
        <>
          <SectionHead title="SMS diagnostics" />
          <Txt variant="caption" tone="inkMuted">Stays on this phone. No message text, phone numbers or amounts are logged.</Txt>
          <Fact term="Track new alerts" value={tracking ? 'On' : 'Off'} />
          <Fact term="Android receive permission" value={!snapshot ? 'Unknown' : snapshot.receiveSmsGranted ? 'Allowed' : 'Not allowed'} />
          {data ? (
            <>
              <Fact term="Live receiver" value={data.receiverEnabled ? 'Enabled' : 'Disabled'} />
              <Fact term="Latest recognized sender alert" value={time(data.liveAt)} />
              {data.live ? <Fact term="Live processing" value={OUTCOME[data.live]} /> : null}
              <Fact term="Waiting in queue" value={data.pending == null ? 'Unknown' : String(data.pending)} />
              <Fact term="Last SMS / app alert save" value={time(data.drainAt)} />
              {data.drainAt ? <Fact term="Save result" value={data.failed ? 'Save interrupted; pending alerts retry later' : `${data.stored ?? 0} stored · ${data.duplicate ?? 0} duplicates · ${data.rejected ?? 0} rejected`} /> : null}
            </>
          ) : !busy ? (
            <Txt variant="caption">{error ? 'Could not read diagnostics.' : 'This installed build does not include the diagnostics log.'}</Txt>
          ) : null}
          <Button kind="secondary" label="Refresh diagnostics" disabled={busy} onPress={() => void refresh()} />
          {data ? <Button kind="quiet" label="Clear diagnostics only" disabled={busy} onPress={() => void refresh(true)} /> : null}
        </>
      ) : null}
    </>
  );
}

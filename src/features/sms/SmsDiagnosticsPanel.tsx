import { useState } from 'react';
import { Alert } from 'react-native';
import type { NativeSmsDiagnostics } from '../../../modules/kharcha-sms-parser';
import { fileSystem, shareSheet } from '../../import/deviceFiles';
import { clearNativeSmsDiagnostics, exportNativeRawCaptures, getNativePermissionSnapshot, getNativeSmsDiagnostics } from '../../parser/native';
import { loadLearningData, rawCaptureExportFile } from '../../services/rawCaptureExport';
import { useLedger } from '../../state/LedgerProvider';
import { useSnack } from '../../ui/Snackbar';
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
  const { ctx } = useLedger();
  const snack = useSnack();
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

  const exportRaw = async () => {
    setBusy(true);
    try {
      const json = await exportNativeRawCaptures();
      if (json == null) return snack('Raw capture export needs a newer build of the app.');
      const file = rawCaptureExportFile(json, await loadLearningData(ctx.db), Date.now());
      if (!file.count) return snack('No raw captures saved yet.');
      const { File, Paths } = await fileSystem();
      const sharing = await shareSheet();
      if (!await sharing.isAvailableAsync()) return snack('Sharing is unavailable on this phone.');
      const out = new File(Paths.cache, file.name);
      try {
        out.create();
        await out.write(file.contents);
        await sharing.shareAsync(out.uri, { mimeType: 'application/json', dialogTitle: 'Export raw captures' });
      } finally {
        try { out.delete(); } catch { /* Already gone. */ }
      }
      snack(`Exported ${file.count} raw captures.`);
    } catch (e) {
      snack(e instanceof Error ? e.message : 'Raw capture export failed.');
    } finally {
      setBusy(false);
    }
  };

  const confirmExportRaw = () => Alert.alert(
    'Export raw captures?',
    'This file contains the full text of every saved bank SMS, app notification and shared receipt, with your corrections. Anyone with the file can read your financial alerts. Share it only with someone you trust.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Export', style: 'destructive', onPress: () => void exportRaw() },
    ],
  );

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
          <Button kind="secondary" label="Export raw captures" disabled={busy} onPress={confirmExportRaw} testID="export-raw-captures" />
          <Txt variant="caption" tone="inkMuted">Saved SMS, notification and receipt text with your corrections, as JSON, for improving the parser. Sensitive: share carefully.</Txt>
          {data ? <Button kind="quiet" label="Clear diagnostics only" disabled={busy} onPress={() => void refresh(true)} /> : null}
        </>
      ) : null}
    </>
  );
}

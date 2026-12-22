import { useState } from 'react';
import { Alert, StyleSheet, Switch, View } from 'react-native';

import { fileSystem, shareSheet } from '../import/deviceFiles';
import { exportNativeRawCaptures, recoverNativeCapture, setNativeSampleCollection } from '../parser/native';
import { loadLearningData, rawCaptureExportFile } from '../services/rawCaptureExport';
import { useLedger } from '../state/LedgerProvider';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Fact } from '../ui/Facts';
import { SectionHead } from '../ui/Rule';
import { useSnack } from '../ui/Snackbar';
import { Txt } from '../ui/Text';
import { useCaptureHealth } from './CaptureHealth';

/** How many alerts are saved on this phone, the switch to keep more of them, and the export. */
export function AlertHistory() {
  const { palette } = useTheme();
  const { ctx } = useLedger();
  const { health } = useCaptureHealth();
  const snack = useSnack();
  const [busy, setBusy] = useState(false);
  if (!health || health.total === undefined) return null;

  const setCollecting = async (on: boolean) => {
    try {
      await setNativeSampleCollection(on);
      if (on) await recoverNativeCapture();
      snack(on ? 'Saving more alerts. Use Scan past SMS to add older ones.' : 'Off. Alerts already saved stay.');
    } catch {
      snack('Could not change this setting.');
    }
  };

  const confirmCollecting = (on: boolean) => {
    if (!on) return void setCollecting(false);
    Alert.alert(
      'Save alerts from every bank and app?',
      'Kharcha will also keep payment messages from banks and apps you have not added, and failed or pending payments. They stay encrypted on this phone and never change your balance. One-time codes, messages from people and advertisements are never saved.',
      [{ text: 'Cancel', style: 'cancel' }, { text: 'Turn on', onPress: () => void setCollecting(true) }],
    );
  };

  const exportAll = async () => {
    setBusy(true);
    try {
      const json = await exportNativeRawCaptures();
      if (json == null) return snack('Exporting alerts needs a newer build of the app.');
      const file = rawCaptureExportFile(json, await loadLearningData(ctx.db), Date.now());
      if (!file.count) return snack('No alerts saved yet.');
      const { File, Paths } = await fileSystem();
      const sharing = await shareSheet();
      if (!await sharing.isAvailableAsync()) return snack('Sharing is unavailable on this phone.');
      const out = new File(Paths.cache, file.name);
      try {
        out.create();
        await out.write(file.contents);
        await sharing.shareAsync(out.uri, { mimeType: 'application/json', dialogTitle: 'Export saved alerts' });
      } finally {
        try { out.delete(); } catch { /* Already gone. */ }
      }
      snack(`Exported ${file.count} saved alerts and receipts.`);
    } catch (e) {
      snack(e instanceof Error ? e.message : 'Could not export the alerts.');
    } finally {
      setBusy(false);
    }
  };

  const confirmExport = () => Alert.alert(
    'Export saved alerts?',
    'This file contains the full text of every saved SMS, app notification and shared receipt, with your corrections. Anyone with the file can read your financial alerts. Share it only with someone you trust.',
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Export', style: 'destructive', onPress: () => void exportAll() }],
  );

  return (
    <>
      <SectionHead title="Alert history" />
      <Card>
        <Fact term="Saved on this phone" value={String(health.total)} />
        <Fact term="Recorded as payments" value={String(health.archived)} />
        <Fact term="Waiting for you" value={String(health.review)} />
        <Fact term="From other banks and apps" value={String(health.samples ?? 0)} />
        <View style={styles.row}>
          <View style={styles.flex}>
            <Txt variant="body">Save alerts from every bank and app</Txt>
            <Txt variant="caption" tone="inkMuted">Only to improve Kharcha. Never changes your balance, never saves one-time codes.</Txt>
          </View>
          <Switch
            value={!!health.collectSamples}
            onValueChange={confirmCollecting}
            accessibilityLabel="Save alerts from every bank and app"
            trackColor={{ true: palette.accent, false: palette.ruleStrong }}
            thumbColor={palette.raised}
            testID="collect-samples"
          />
        </View>
        <Button kind="secondary" label="Export saved alerts" disabled={busy} onPress={confirmExport} testID="export-raw-captures" />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64 },
});

import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, StyleSheet, Switch, View } from 'react-native';

import { AlertHistory } from '../features/AlertHistory';
import { CaptureStatus } from '../features/CaptureHealth';
import { shortDate } from '../domain/time';
import { loadMessages } from '../features/loaders';
import { NotificationPanel } from '../features/notifications/NotificationPanel';
import { SmsDisclosure } from '../features/sms/SmsDisclosure';
import { forgetSender } from '../services/manage';
import { useNotificationTracking } from '../state/NotificationProvider';
import { useSms, type SmsImportRange } from '../state/SmsProvider';
import { useLedgerAction, useLedgerQuery } from '../state/useLedgerQuery';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Rule, SectionHead } from '../ui/Rule';
import { AppLogButton } from '../diagnostics/AppLogButton';
import { Card } from '../ui/Card';
import { Screen, TopBar } from '../ui/Screen';
import { useSnack } from '../ui/Snackbar';
import { Txt } from '../ui/Text';
import { getNativePermissionSnapshot, nativeSmsAvailable } from '../parser/native';
import { SmsDiagnosticsPanel } from '../features/sms/SmsDiagnosticsPanel';
import { BUILD_PROBLEM_TEXT, isRestricted, RESTRICTED_TEXT } from '../permissions/diagnostics';

const RANGES: { value: SmsImportRange; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 30, label: '30 days' },
  { value: 90, label: '3 months' },
  { value: 180, label: '6 months' },
  { value: 365, label: '1 year' },
];

function ImportPanel() {
  const { palette } = useTheme();
  const snack = useSnack();
  const { access, importState, startImport, resumeImport, cancelImport, syncing } = useSms();
  const [range, setRange] = useState<SmsImportRange>(90);
  const [dateReference] = useState(Date.now);
  const canImport = access.kind === 'granted' || (access.kind === 'partial' && access.canImport);
  const s = importState;
  const running = s?.state === 'running';
  const share = s && s.total > 0 ? Math.min(1, s.scanned / s.total) : 0;

  const begin = async () => {
    try {
      const ok = await startImport(range);
      snack(ok ? 'Reading past messages in the background' : 'An import is already running');
    } catch (e) {
      snack(e instanceof Error ? e.message : 'Could not start the import');
    }
  };

  return (
    <View style={styles.block}>
      {s ? (
        <View style={styles.block} accessible accessibilityLabel={`Last import ${s.state}. ${s.scanned} of ${s.total} messages checked, ${s.accepted} financial.`}>
          <Txt variant="body">
            {running
              ? `Checking messages: ${s.scanned} of ${s.total}`
              : s.state === 'done'
                ? `Last import finished ${shortDate(s.updatedAt, dateReference)}`
                : s.state === 'cancelled'
                  ? 'Last import was cancelled'
                  : s.state === 'interrupted'
                    ? 'Last import was interrupted'
                    : s.failure === 'permission'
                      ? 'Last import stopped: SMS permission was removed'
                      : 'Last import stopped because of an error'}
          </Txt>
          {running ? (
            <View style={[styles.track, { backgroundColor: palette.chartTrack }]}>
              <View style={[styles.fill, { width: `${share * 100}%`, backgroundColor: palette.accent }]} />
            </View>
          ) : null}
          <Txt variant="caption" tone="inkMuted">
            {`${s.accepted} financial alerts found · ${s.ignored} outside the ledger`}
            {syncing ? ' · recording…' : ''}
          </Txt>
          <View style={styles.actions}>
            {running ? <Button kind="secondary" label="Cancel" onPress={() => void cancelImport()} testID="import-cancel" /> : null}
            {!running && (s.state === 'interrupted' || s.state === 'cancelled' || s.state === 'failed') && canImport ? (
              <Button kind="secondary" label="Resume scan" onPress={() => void resumeImport()} testID="import-resume" />
            ) : null}
          </View>
        </View>
      ) : null}
      {!running ? (
        <>
          <View style={styles.chips}>
            {RANGES.map((r) => (
              <Chip key={r.value} label={r.label} selected={range === r.value} onPress={() => setRange(r.value)} />
            ))}
          </View>
          <Button label={range === 'today' ? 'Scan today’s messages' : s ? 'Rescan messages' : 'Scan messages'} icon="sms" disabled={!canImport} onPress={begin} testID="import-start" />
        </>
      ) : null}
    </View>
  );
}

export default function MessagesScreen() {
  const { palette } = useTheme();
  const snack = useSnack();
  const act = useLedgerAction();
  const sms = useSms();
  const { sourceError, retrySources } = useNotificationTracking();
  const q = useLedgerQuery(loadMessages, [], 'messages');
  const { access } = sms;
  const [showSenders, setShowSenders] = useState(false);
  const [scan, setScan] = useState(false);
  const running = sms.importState?.state === 'running';
  const canImport = access.kind === 'granted' || (access.kind === 'partial' && access.canImport);

  const allow = async () => {
    const result = await sms.requestPermission();
    if (result === 'blocked') {
      Alert.alert('Allow SMS in Android settings', 'Android will not show the prompt again. Open Kharcha’s app settings, then Permissions, then SMS.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open settings', onPress: () => void Linking.openSettings() },
      ]);
    } else if (result === 'denied') {
      snack('SMS access not allowed. Kharcha keeps working with entries you add.');
    } else {
      try {
        await sms.setTracking(true);
        snack('Message tracking is on');
      } catch {
        snack('Allowed reading past messages only. New alerts need the receive permission.');
      }
    }
  };

  const toggle = async (on: boolean) => {
    try {
      await sms.setTracking(on);
      snack(on ? 'Message tracking is on' : 'Tracking off. Everything already recorded stays.');
    } catch (e) {
      snack(e instanceof Error ? e.message : 'Could not change tracking');
    }
  };

  const statusText =
    access.kind === 'unavailable'
      ? nativeSmsAvailable ? 'This build could not report SMS access. Check again or update the installed app.' : BUILD_PROBLEM_TEXT.module_missing
      : access.kind === 'not_declared'
        ? BUILD_PROBLEM_TEXT.sms_not_declared
        : access.kind === 'deferred'
          ? 'Not part of this release.'
          : access.kind === 'needs_disclosure'
            ? 'Not set up. Read how it works first.'
            : access.kind === 'needs_permission'
              ? 'SMS permission not granted.'
              : access.kind === 'partial'
                ? access.canReceive
                  ? 'New alerts allowed; reading past messages is not.'
                  : 'Past messages allowed; new alerts are not.'
                : 'Allowed.';

  return (
    <Screen header={<TopBar title="Automatic tracking" />} testID="messages-screen">
      {sourceError ? (
        <>
          <Txt variant="caption" tone="review" style={styles.note}>{sourceError}</Txt>
          <Button kind="secondary" label="Sync accounts again" onPress={retrySources} />
        </>
      ) : null}
      <Card>
        {access.kind !== 'granted' && <Txt variant="caption" tone="inkSoft">{statusText}</Txt>}
        {(access.kind === 'needs_permission' || access.kind === 'partial') && isRestricted(getNativePermissionSnapshot()?.restrictedSettings) ? (
          <Txt variant="caption" tone="review" style={styles.note} testID="sms-restricted">
            {RESTRICTED_TEXT}
          </Txt>
        ) : null}
        {access.kind === 'not_declared' || access.kind === 'unavailable' ? (
          <Button label="Check SMS access again" kind="secondary" onPress={() => void sms.refresh().catch(() => snack('Could not check SMS access.'))} />
        ) : null}
        {sms.pausedByRevocation ? (
          <Txt variant="caption" tone="review" style={styles.note}>
            SMS tracking paused. Restore permission to resume.
          </Txt>
        ) : null}

        {access.kind === 'needs_disclosure' ? (
          <>
            <SmsDisclosure />
            <Button
              label="I understand, continue"
              onPress={async () => {
                await sms.acceptDisclosure();
                await allow();
              }}
              stretch
              testID="sms-accept"
            />
          </>
        ) : null}

        {access.kind === 'needs_permission' || (access.kind === 'partial' && (!access.canImport || !access.canReceive)) ? (
          <View style={styles.actions}>
            <Button label="Allow SMS access" icon="sms" onPress={allow} testID="sms-allow" />
          </View>
        ) : null}

        {access.kind === 'granted' || access.kind === 'partial' ? (
          <View style={styles.switchRow}>
            <View style={styles.flex}>
              <Txt variant="body">Bank SMS</Txt>
              <Txt variant="caption" tone="inkMuted">{sms.tracking ? 'On' : 'Off'}</Txt>
            </View>
            <Switch
              value={sms.tracking}
              disabled={access.kind === 'partial' && !access.canReceive}
              onValueChange={(v) => void toggle(v)}
              accessibilityLabel="Track new bank and wallet alerts"
              trackColor={{ true: palette.accent, false: palette.ruleStrong }}
              thumbColor={palette.raised}
              testID="sms-tracking"
            />
          </View>
        ) : null}
        <Rule />
        <NotificationPanel />
        <Rule />
        <Button kind="quiet" icon="accounts" label="Manage linked accounts" onPress={() => router.push('/accounts')} />
        {q.status === 'error' && <Button kind="quiet" label="Retry loading senders" onPress={q.reload} />}
        {q.status === 'ready' && q.data.senders.length > 0 && (
          <>
            <Button kind="quiet" icon="sms" label={showSenders ? 'Hide senders' : `Confirmed senders (${q.data.senders.length})`}
              onPress={() => setShowSenders(!showSenders)} />
            {showSenders && q.data.senders.map((s) => (
              <View key={s.sender} style={styles.senderRow}>
                <View style={styles.flex}>
                  <Txt variant="bodyStrong">{s.sender}</Txt>
                  <Txt variant="caption" tone="inkMuted">{s.institutionName}</Txt>
                </View>
                <Button
                  kind="quiet"
                  label="Forget"
                  onPress={async () => {
                    const r = await act((ctx) => forgetSender(ctx, s.sender));
                    snack(r.ok ? `${s.sender} forgotten. Past payments are unchanged.` : r.error);
                  }}
                />
              </View>
            ))}
          </>
        )}
      </Card>

      <SectionHead title="Check payments" />
      <Card>
        <CaptureStatus />
        {q.status === 'ready' && q.data.unassigned > 0 && (
          <Button kind="quiet" icon="review" label={`Assign alerts in Review (${q.data.unassigned})`} onPress={() => router.push('/review')} />
        )}
        {canImport && !running && (
          <Button kind="quiet" icon="sms" label={scan ? 'Hide SMS scan' : 'Scan past SMS'} onPress={() => setScan(!scan)} />
        )}
        {(running || (canImport && scan)) && <ImportPanel />}
        <Button kind="quiet" icon="accounts" label="Compare a statement" onPress={() => router.push('/data')} />
      </Card>
      <AlertHistory />
      <AppLogButton />
      <SmsDiagnosticsPanel />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { gap: space.sm },
  note: { marginTop: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  track: { height: 4, overflow: 'hidden' },
  fill: { height: 4 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64 },
  senderRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs },
});

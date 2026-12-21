import Constants from 'expo-constants';
import { AppLogButton } from '../../diagnostics/AppLogButton';
import { router } from 'expo-router';
import { Alert, Linking, StyleSheet, Switch, View } from 'react-native';

import { loadSettings } from '../../features/loaders';
import { NOTIFICATION_STATE_LABEL } from '../../permissions/notificationAccess';
import type { SmsAccessState } from '../../permissions/smsAccess';
import type { Appearance } from '../../services/manage';
import { useAmountVisibility } from '../../state/amountVisibility';
import { useLedger } from '../../state/LedgerProvider';
import { useNotificationTracking } from '../../state/NotificationProvider';
import { useSms } from '../../state/SmsProvider';
import { useLedgerQuery } from '../../state/useLedgerQuery';
import { ACCENTS } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Fact } from '../../ui/Facts';
import { Icon } from '../../ui/Icon';
import { Rule, SectionHead } from '../../ui/Rule';
import { Spot } from '../../ui/Postcard';
import { useSnack } from '../../ui/Snackbar';
import { PageTitle, Screen } from '../../ui/Screen';
import { LoadingRows } from '../../ui/States';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';

const RELEASES_URL = 'https://github.com/Aayush0966/kharcha/releases/latest';

async function openUpdates() {
  try {
    await Linking.openURL(RELEASES_URL);
  } catch {
    Alert.alert('Couldn’t open GitHub', 'Open Kharcha’s GitHub Releases page in your browser to check for updates.');
  }
}

const SMS_STATUS: Record<SmsAccessState['kind'], string> = {
  deferred: 'Not in this version',
  unavailable: 'Not in the installed build',
  not_declared: 'Installed build lacks SMS permissions',
  needs_disclosure: 'Not set up',
  needs_permission: 'Permission not granted',
  partial: 'Partly allowed',
  granted: 'Allowed',
};

const MODE_LABEL: Record<Appearance, string> = { system: 'Follows system', light: 'Light', dark: 'Dark' };

/** Its own component so a theme change re-renders this row only. */
function ThemeRow() {
  const { palette, preference, accent } = useTheme();
  const name = ACCENTS.find((a) => a.id === accent)?.name ?? 'Ocean';
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={`Theme. ${name}, ${MODE_LABEL[preference]}`}
      onPress={() => router.push('/themes')}
      pressTint
      pressScale={1}
      style={styles.option}
      testID="open-themes"
    >
      <View style={styles.samples}>
        {[palette.income, palette.review, palette.accent].map((color, i) => (
          <View key={i} style={[styles.swatch, { backgroundColor: color, borderColor: palette.paper, left: 4 + i * 9, transform: [{ rotate: `${i * 22 - 22}deg` }] }]} />
        ))}
      </View>
      <View style={styles.flex}>
        <Txt variant="body">Theme</Txt>
        <Txt variant="caption" tone="inkMuted">
          {`${name} · ${MODE_LABEL[preference]}`}
        </Txt>
      </View>
      <Icon name="chevron" size={20} color={palette.inkMuted} />
    </Tap>
  );
}

/** The same app-wide switch as the eye on Overview and Accounts. */
function HideAmountsRow() {
  const { palette } = useTheme();
  const { hidden, setHidden } = useAmountVisibility();
  const snack = useSnack();
  return (
    <View style={styles.option}>
      <Icon name={hidden ? 'lock' : 'eye'} color={palette.accent} />
      <View style={styles.flex}>
        <Txt variant="body">Hide amounts</Txt>
        <Txt variant="caption" tone="inkMuted">Everywhere except Activity</Txt>
      </View>
      <Switch
        value={hidden}
        accessibilityLabel="Hide amounts everywhere except Activity"
        onValueChange={(v) => void setHidden(v).catch(() => snack('Could not save that choice'))}
        trackColor={{ true: palette.accent, false: palette.ruleStrong }}
        thumbColor={palette.raised}
        testID="hide-amounts-switch"
      />
    </View>
  );
}

/** Its own component so import progress and listener changes re-render this row only. */
function MessagesRow() {
  const { palette } = useTheme();
  const { access, tracking, importState } = useSms();
  const notifications = useNotificationTracking();
  const sms =
    importState?.state === 'running'
      ? `Importing · ${importState.scanned} of ${importState.total}`
      : access.kind === 'granted' || access.kind === 'partial'
        ? `${SMS_STATUS[access.kind]} · tracking ${tracking ? 'on' : 'off'}`
        : SMS_STATUS[access.kind];
  const selectedApps = notifications.status?.apps.filter((a) => a.selected).length ?? 0;
  const notif =
    notifications.state.kind === 'active'
      ? `On · ${selectedApps} ${selectedApps === 1 ? 'app' : 'apps'}`
      : NOTIFICATION_STATE_LABEL[notifications.state.kind];
  const detail = `SMS: ${sms}\nApp notifications: ${notif}`;
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={`Automatic tracking. ${detail}`}
      accessibilityHint="SMS and app notification tracking, permissions, import and sources"
      onPress={() => router.push('/messages')}
      pressTint
      pressScale={1}
      style={styles.option}
      testID="open-messages"
    >
      <Icon name="track" color={palette.accent} />
      <View style={styles.flex}>
        <Txt variant="body">Automatic tracking</Txt>
        <Txt variant="caption" tone="inkMuted">{notifications.sourceError ? 'Check sources' : tracking && notifications.state.kind === 'active' ? 'Both sources active' : tracking ? 'SMS on' : notif}</Txt>
      </View>
      <Icon name="chevron" size={20} color={palette.inkMuted} />
    </Tap>
  );
}

export default function SettingsScreen() {
  const { palette } = useTheme();
  const { eraseAll } = useLedger();
  const q = useLedgerQuery(loadSettings, [], 'settings');

  const erase = () =>
    Alert.alert(
      'Erase everything on this phone?',
      'All accounts, transactions, phones and settings are deleted, along with the encryption key. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Erase',
          style: 'destructive',
          onPress: () =>
            Alert.alert('Last check', 'Kharcha will start over as if newly installed.', [
              { text: 'Keep my data', style: 'cancel' },
              { text: 'Erase now', style: 'destructive', onPress: () => void eraseAll() },
            ]),
        },
      ],
    );

  return (
    <Screen header={<View style={styles.pad}><PageTitle title="Settings" /></View>} testID="settings-screen">
      {q.status !== 'ready' ? (
        <LoadingRows rows={3} />
      ) : (
        <>
          <Card>
            <MessagesRow />
            <Rule />
            <AppLogButton />
            <Rule />
            <Button kind="quiet" icon="review" label="Review payments" onPress={() => router.push('/review')} />
          </Card>
          <SectionHead title="Personalize" />
          <Card>
          <ThemeRow />
          <Rule />
          <HideAmountsRow />
          <Rule />
          <Button kind="quiet" icon="home" label="Home screen widgets" onPress={() => router.push('/widgets')} testID="open-widgets" />
          <Rule />
          <Tap accessibilityRole="button" onPress={() => router.push('/accounts')} pressTint pressScale={1} style={styles.option}>
            <Spot subject="bank" />
            <Txt variant="body" style={styles.flex}>
              Accounts and wallets
            </Txt>
            <Txt variant="meta" tone="inkMuted">
              {q.data.counts.accounts}
            </Txt>
            <Icon name="chevron" size={20} color={palette.inkMuted} />
          </Tap>
          <Rule />
          <Tap accessibilityRole="button" onPress={() => router.push('/phones')} pressTint pressScale={1} style={styles.option}>
            <Spot subject="sim" />
            <Txt variant="body" style={styles.flex}>
              Phones and SIMs
            </Txt>
            <Txt variant="meta" tone="inkMuted">
              {q.data.counts.phones}
            </Txt>
            <Icon name="chevron" size={20} color={palette.inkMuted} />
          </Tap>
          </Card>
          <SectionHead title="Your data" />
          <Card>
          <Button kind="quiet" icon="shield" label="Privacy and security" onPress={() => router.push('/privacy')} testID="open-privacy" />
          <Rule />
          <Tap accessibilityRole="button" onPress={() => router.push('/analytics')} pressTint pressScale={1} style={styles.option} testID="open-analytics">
            <Spot subject="chart" />
            <View style={styles.flex}>
              <Txt variant="body">Analytics</Txt>

            </View>
            <Icon name="chevron" size={20} color={palette.inkMuted} />
          </Tap>
          <Rule />
          <Tap accessibilityRole="button" onPress={() => router.push('/data')} pressTint pressScale={1} style={styles.option} testID="open-data">
            <Spot subject="files" />
            <View style={styles.flex}>
              <Txt variant="body">Import and export</Txt>

            </View>
            <Icon name="chevron" size={20} color={palette.inkMuted} />
          </Tap>
          <Rule />
          </Card>
          <View style={styles.erase}>
            <Button kind="danger" icon="trash" label="Erase all local data" onPress={erase} testID="erase-all" />
          </View>

          <SectionHead title="About" />
          <Fact term="Version" value={Constants.expoConfig?.version ?? 'Unknown'} mono />
          <Button kind="quiet" label="Check for updates" onPress={() => void openUpdates()} testID="check-for-updates" />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: space.xl },
  flex: { flex: 1 },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  samples: { width: 48, height: 36 },
  swatch: { width: 21, height: 34, borderRadius: 6, borderWidth: 1.5, position: 'absolute' },
  erase: { marginTop: space.lg },
});

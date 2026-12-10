import { router } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';

import { loadSettings } from '../../features/loaders';
import type { Appearance } from '../../services/manage';
import { NOTIFICATION_STATE_LABEL } from '../../permissions/notificationAccess';
import type { SmsAccessState } from '../../permissions/smsAccess';
import { useLedger } from '../../state/LedgerProvider';
import { useNotificationTracking } from '../../state/NotificationProvider';
import { useSms } from '../../state/SmsProvider';
import { useLedgerQuery } from '../../state/useLedgerQuery';
import { useTheme } from '../../theme/ThemeProvider';
import { FAMILIES, VARIANT_NAME } from '../../theme/themes';
import { palettes, space, type Palette } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Fact } from '../../ui/Facts';
import { Icon } from '../../ui/Icon';
import { Rule, SectionHead } from '../../ui/Rule';
import { PageTitle, Screen } from '../../ui/Screen';
import { LoadingRows } from '../../ui/States';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';

const MODE_LABEL: Record<Appearance, string> = { system: 'Follows the system', light: 'Always light', dark: 'Always dark' };

/** Paper, ink and accent of the light and dark variants, side by side. */
function Swatch({ light, dark }: { light: Palette; dark: Palette }) {
  const { palette, look } = useTheme();
  return (
    <View style={[styles.swatch, { borderColor: palette.ruleStrong, borderRadius: look.radius.control }]}>
      {[light, dark].map((p, i) => (
        <View key={i} style={[styles.half, { backgroundColor: p.paper }]}>
          <View style={[styles.ink, { backgroundColor: p.ink }]} />
          <View style={[styles.ink, { backgroundColor: p.accent }]} />
        </View>
      ))}
    </View>
  );
}

const SMS_STATUS: Record<SmsAccessState['kind'], string> = {
  deferred: 'Not in this version',
  unavailable: 'Not available in this build',
  not_declared: 'Not enabled in this build',
  needs_disclosure: 'Not set up',
  needs_permission: 'Permission not granted',
  partial: 'Partly allowed',
  granted: 'Allowed',
};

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
      <Icon name="sms" size={22} color={palette.inkSoft} />
      <View style={styles.flex}>
        <Txt variant="body">SMS and app notifications</Txt>
        <Txt variant="caption" tone="inkMuted">
          {detail}
        </Txt>
      </View>
      <Icon name="chevron" size={20} color={palette.inkMuted} />
    </Tap>
  );
}

export default function SettingsScreen() {
  const { palette, preference, family: familyId, scheme } = useTheme();
  const current = FAMILIES.find((f) => f.id === familyId)!;
  const { eraseAll } = useLedger();
  const q = useLedgerQuery(loadSettings, []);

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
      <SectionHead title="Appearance" />
      <Tap
        accessibilityRole="button"
        accessibilityLabel={`Themes. ${current.name}, ${MODE_LABEL[preference]}`}
        accessibilityHint="Opens theme families and light or dark"
        onPress={() => router.push('/themes')}
        pressTint
        pressScale={1}
        style={styles.option}
        testID="open-themes"
      >
        <Swatch light={palettes[current.light]} dark={palettes[current.dark]} />
        <View style={styles.flex}>
          <Txt variant="body">Themes</Txt>
          <Txt variant="caption" tone="inkMuted">
            {`${current.name} · ${VARIANT_NAME[scheme]} · ${MODE_LABEL[preference]}`}
          </Txt>
        </View>
        <Icon name="chevron" size={20} color={palette.inkMuted} />
      </Tap>
      <Rule />

      {q.status !== 'ready' ? (
        <LoadingRows rows={3} />
      ) : (
        <>
          <SectionHead title="Automatic tracking" />
          <MessagesRow />
          <Rule />
          <Txt variant="caption" tone="inkMuted" style={styles.note}>
            {q.data.smsChoice === 'without_sms'
              ? 'You chose to add spending yourself. You can turn on SMS or notification tracking here at any time.'
              : 'Manual entry always works, with or without automatic tracking.'}
          </Txt>

          <SectionHead title="Privacy" />
          <Button kind="quiet" icon="shield" label="How your data is kept" onPress={() => router.push('/privacy')} testID="open-privacy" />

          <SectionHead title="Sources" />
          <Tap accessibilityRole="button" onPress={() => router.push('/accounts')} pressTint pressScale={1} style={styles.option}>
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
            <Txt variant="body" style={styles.flex}>
              Phones and SIMs
            </Txt>
            <Txt variant="meta" tone="inkMuted">
              {q.data.counts.phones}
            </Txt>
            <Icon name="chevron" size={20} color={palette.inkMuted} />
          </Tap>
          <Rule />

          <SectionHead title="Your data" />
          <Fact term="Transactions" value={String(q.data.counts.transactions)} mono />
          <Fact term="Stored in" value="Encrypted, on this phone only" />
          <View style={styles.erase}>
            <Button kind="danger" icon="trash" label="Erase all local data" onPress={erase} testID="erase-all" />
          </View>

          <SectionHead title="About" />
          <Fact term="Version" value="Kharcha 1.0 · preview" mono />
          <Fact term="Parser" value={q.data.parserVersion ?? 'Not in this build'} mono />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: space.xl },
  flex: { flex: 1 },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  swatch: { flexDirection: 'row', width: 48, height: 36, borderWidth: 1, overflow: 'hidden' },
  half: { flex: 1, justifyContent: 'flex-end', padding: 4, gap: 3 },
  ink: { height: 3, width: '70%' },
  note: { marginTop: space.sm },
  erase: { marginTop: space.lg },
});

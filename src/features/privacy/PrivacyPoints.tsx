import { StyleSheet, View } from 'react-native';

import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Icon, type IconName } from '../../ui/Icon';
import { Txt } from '../../ui/Text';

export const PRIVACY_POINTS: { icon: IconName; title: string; body: string }[] = [
  {
    icon: 'lock',
    title: 'Stays on this phone',
    body: 'Your ledger is an encrypted database. Its key lives in Android’s hardware-backed keystore and never leaves the device.',
  },
  {
    icon: 'shield',
    title: 'No account, no cloud, no ads',
    body: 'Kharcha has no server. There is nothing to sign in to and nothing is uploaded. Production builds do not even request internet access.',
  },
  {
    icon: 'sms',
    title: 'Messages are read, then forgotten',
    body: 'If you allow SMS access, messages are filtered on this phone. Payment details may include the amount, date, sender ID, account ending, full transaction reference and recipient wallet number. Message text, OTPs, PINs, personal chats and promotions are never stored, logged or sent.',
  },
  {
    icon: 'shield',
    title: 'Notifications: only the apps you pick',
    body: 'Android’s notification access covers every app and cannot be narrowed. Kharcha narrows it itself: it ignores, without reading, all notifications except those from the apps of banks and wallets you added as accounts, and keeps only payment fields from those. Notification text is never stored.',
  },
  {
    icon: 'trash',
    title: 'Yours to erase',
    body: 'Settings has one button that deletes the database and its key. After that, nothing can be recovered, by you or anyone else.',
  },
];

export function PrivacyPoints() {
  const { palette } = useTheme();
  return (
    <View style={styles.list}>
      {PRIVACY_POINTS.map((p) => (
        <View key={p.title} style={styles.point} accessible accessibilityLabel={`${p.title}. ${p.body}`}>
          <Icon name={p.icon} color={palette.accent} />
          <View style={styles.flex}>
            <Txt variant="bodyStrong">{p.title}</Txt>
            <Txt variant="body" tone="inkSoft">
              {p.body}
            </Txt>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.xl, marginVertical: space.lg },
  point: { flexDirection: 'row', gap: space.lg },
  flex: { flex: 1, gap: 2 },
});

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
    title: 'Payment alerts stay encrypted',
    body: 'Kharcha saves full payment SMS from linked senders on this phone. It filters out OTPs, PINs, personal messages and promotions.',
  },
  {
    icon: 'shield',
    title: 'Notifications: only the apps you pick',
    body: 'Android grants access to all apps. Kharcha reads only linked financial apps and encrypts payment alert text locally.',
  },
  {
    icon: 'trash',
    title: 'Yours to erase',
    body: 'Receipts and statements you share are read here, then kept as encrypted text. Erase all data removes them with the ledger and saved alerts. Deleting a transaction alone leaves the source archive intact.',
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

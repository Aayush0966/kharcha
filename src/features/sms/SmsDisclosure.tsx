import { StyleSheet, View } from 'react-native';

import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Icon, type IconName } from '../../ui/Icon';
import { Txt } from '../../ui/Text';

/** A sample of what is kept from one alert: fields, not text. Clearly fictional. */
export function KeptFields() {
  const { palette, look } = useTheme();
  const rows: [string, string][] = [
    ['Amount', 'Rs 800'],
    ['Direction', 'Paid'],
    ['Sender ID', 'SAMPLE-BANK'],
    ['Reference', '····4821'],
    ['Message text', 'Not kept'],
  ];
  return (
    <View
      style={[styles.sample, { borderColor: palette.rule, borderRadius: look.radius.card, backgroundColor: palette.raised }]}
      accessible
      accessibilityLabel="Example of what is kept from a message: amount, direction, sender ID and the last digits of a reference. The message text is not kept."
    >
      <Txt variant="meta" tone="inkMuted">
        EXAMPLE · FICTIONAL ALERT
      </Txt>
      {rows.map(([k, v]) => (
        <View key={k} style={styles.sampleRow}>
          <Txt variant="caption" tone="inkMuted" style={styles.flex}>
            {k}
          </Txt>
          <Txt variant="meta" tone={k === 'Message text' ? 'accent' : 'ink'}>
            {v}
          </Txt>
        </View>
      ))}
    </View>
  );
}

const POINTS: { icon: IconName; title: string; body: string }[] = [
  {
    icon: 'sms',
    title: 'Why Kharcha asks',
    body: 'Banks and wallets send an SMS for every payment. Reading those alerts lets Kharcha record spending for you instead of you typing it.',
  },
  {
    icon: 'warning',
    title: 'Android’s permission is broad',
    body: 'Android has no “bank messages only” permission. Allowing SMS access lets Kharcha read every SMS on this phone. Kharcha filters them here, on the phone, before anything is kept.',
  },
  {
    icon: 'shield',
    title: 'What is dropped',
    body: 'Messages from personal numbers are never parsed. One-time passwords, PINs, verification codes, promotions and failed payments are discarded. No message text is ever stored, logged or sent.',
  },
  {
    icon: 'lock',
    title: 'What is kept',
    body: 'Only the amount, date, sender ID, the last digits of your account and reference, and a short payee name, encrypted on this phone. Nothing is uploaded; Kharcha has no server.',
  },
  {
    icon: 'rotate',
    title: 'Your choice, any time',
    body: 'You can switch tracking off or remove the permission in Android settings. Turning it off keeps what was already recorded. Kharcha never sends SMS and never replaces your messaging app.',
  },
];

/**
 * The in-app disclosure shown before Android's permission prompt. Required by
 * docs/SMS_PRIVACY_RULES.md and by Google Play's prominent-disclosure rule.
 */
export function SmsDisclosure() {
  const { palette } = useTheme();
  return (
    <View style={styles.list}>
      {POINTS.map((p) => (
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
      <KeptFields />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { gap: space.lg, marginVertical: space.md },
  point: { flexDirection: 'row', gap: space.lg },
  sample: { borderWidth: 1, padding: space.md, gap: 6 },
  sampleRow: { flexDirection: 'row', alignItems: 'baseline' },
});

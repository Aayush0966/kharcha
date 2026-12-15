import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { OnboardingFrame } from '../../features/onboarding/OnboardingFrame';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Txt } from '../../ui/Text';

export default function Intro() {
  const { palette } = useTheme();
  return (
    <OnboardingFrame step={0} back={false} title="See where your money goes"
      lede="Track banks, wallets and cash together. Transfers between your own accounts don’t count as spending."
      footer={<Button label="Get started" forward onPress={() => router.push('/onboarding/privacy')} stretch testID="onboarding-begin" />}>
      <View style={[styles.example, { borderColor: palette.rule, backgroundColor: palette.raised }]}>
        <Txt variant="meta" tone="inkMuted">EXAMPLE</Txt>
        <View style={styles.row}>
          <Icon name="transfer" size={20} color={palette.transfer} />
          <Txt variant="label" style={styles.label}>Bank to eSewa</Txt>
          <Txt variant="amount" tone="inkSoft">Rs 5,000</Txt>
        </View>
        <View style={styles.row}>
          <Icon name="accounts" size={20} color={palette.review} />
          <Txt variant="label" style={styles.label}>Lunch from eSewa</Txt>
          <Txt variant="amount">Rs 800</Txt>
        </View>
        <View style={[styles.row, styles.total, { borderColor: palette.rule }]}>
          <Txt variant="bodyStrong" style={styles.label}>Total spent</Txt>
          <Txt variant="amountLarge" tone="accent">Rs 800</Txt>
        </View>
      </View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  example: { gap: space.sm, padding: space.lg, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  label: { flex: 1 },
  total: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.sm },
});

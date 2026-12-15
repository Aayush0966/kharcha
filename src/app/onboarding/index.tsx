import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { OnboardingFrame } from '../../features/onboarding/OnboardingFrame';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Icon } from '../../ui/Icon';
import { Txt } from '../../ui/Text';

export default function Intro() {
  const { palette } = useTheme();
  return (
    <OnboardingFrame step={0} back={false} title="See where your money goes"
      lede="Track your banks, wallets and cash together. Kharcha separates purchases from transfers between your own accounts."
      footer={<Button label="Get started" forward onPress={() => router.push('/onboarding/privacy')} stretch testID="onboarding-begin" />}>
      <Card style={styles.sample}>
        <Txt variant="section" tone="inkMuted">EXAMPLE</Txt>
        <View style={styles.row}>
          <Icon name="transfer" color={palette.transfer} />
          <View style={styles.flex}><Txt variant="label">Bank to eSewa</Txt><Txt variant="caption" tone="inkSoft">Transfer</Txt></View>
          <Txt variant="amount">Rs 5,000</Txt>
        </View>
        <View style={styles.row}>
          <Icon name="accounts" color={palette.accent} />
          <View style={styles.flex}><Txt variant="label">Lunch from eSewa</Txt><Txt variant="caption" tone="inkSoft">Spending</Txt></View>
          <Txt variant="amount">Rs 800</Txt>
        </View>
        <View style={[styles.total, { borderColor: palette.rule }]}>
          <Txt variant="bodyStrong">Total spent</Txt><Txt variant="amountLarge" tone="accent">Rs 800</Txt>
        </View>
      </Card>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  sample: { gap: space.md },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  total: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, paddingTop: space.md },
});

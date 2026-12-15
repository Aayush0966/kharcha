import { useEffect, type ReactNode } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useMotion } from '../../theme/motion';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Postcard } from '../../ui/Postcard';
import { Screen, TopBar } from '../../ui/Screen';
import { Txt } from '../../ui/Text';

export const ONBOARDING_STEPS = ['index', 'privacy', 'sms', 'accounts', 'phones', 'ready'] as const;
const steps = [
  ['Welcome', 'wallet'], ['Privacy', 'lock'], ['Tracking', 'message'],
  ['Accounts', 'bank'], ['SIM cards', 'sim'], ['Summary', 'done'],
] as const;

export function OnboardingFrame({ step, title, lede, children, footer, back = true, editing = false, onBack }: {
  step: number;
  title: string;
  lede?: string;
  children: ReactNode;
  footer?: ReactNode;
  back?: boolean;
  editing?: boolean;
  onBack?: () => void;
}) {
  const { palette } = useTheme();
  const m = useMotion();
  useEffect(() => {
    if (!onBack) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; });
    return () => sub.remove();
  }, [onBack]);
  const [label, subject] = steps[step]!;
  return (
    <Screen
      header={
        <View>
          {back ? <TopBar title={label} onBack={onBack} trailing={<Txt variant="meta" tone="inkSoft" style={styles.counter}>{step + 1} of {steps.length}</Txt>} />
            : <View style={styles.brand}><Txt variant="title">Kharcha</Txt><Txt variant="meta" tone="inkMuted">{step + 1} of {steps.length}</Txt></View>}
          <View style={styles.progress} accessible accessibilityRole="progressbar" accessibilityLabel={label}
            accessibilityValue={{ min: 1, max: steps.length, now: step + 1 }}>
            {steps.map(([name], i) => <View key={name} style={[styles.seg, { backgroundColor: i <= step ? palette.accent : palette.rule }]} />)}
          </View>
        </View>
      }
      footer={footer ? <View style={[styles.footer, { borderColor: palette.rule }]}>{footer}</View> : null}
      testID={`onboarding-${ONBOARDING_STEPS[step]}`}
    >
      <Animated.View entering={m.enter} style={styles.body}>
        {!editing && <Postcard subject={subject} compact={step !== 0} />}
        <Txt variant="headline" accessibilityRole="header">{title}</Txt>
        {lede ? <Txt variant="body" tone="inkSoft">{lede}</Txt> : null}
        {children}
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.xl, minHeight: 56, alignItems: 'center' },
  counter: { marginRight: space.lg },
  progress: { flexDirection: 'row', gap: 5, marginBottom: space.lg, marginHorizontal: space.xl },
  seg: { flex: 1, height: 4, borderRadius: 2 },
  body: { gap: space.md },
  footer: { paddingHorizontal: space.xl, paddingVertical: space.md, borderTopWidth: StyleSheet.hairlineWidth },
});

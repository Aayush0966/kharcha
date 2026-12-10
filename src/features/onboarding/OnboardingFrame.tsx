import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useMotion } from '../../theme/motion';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Illustration, type IllustrationName } from '../../ui/Illustration';
import { Screen, TopBar } from '../../ui/Screen';
import { Txt } from '../../ui/Text';

export const ONBOARDING_STEPS = ['index', 'privacy', 'sms', 'accounts', 'phones', 'ready'] as const;

function Progress({ step }: { step: number }) {
  const { palette } = useTheme();
  return (
    <View
      style={styles.progress}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${step + 1} of ${ONBOARDING_STEPS.length}`}
      accessibilityValue={{ min: 1, max: ONBOARDING_STEPS.length, now: step + 1 }}
    >
      {ONBOARDING_STEPS.map((s, i) => (
        <View key={s} style={[styles.seg, { backgroundColor: i <= step ? palette.ink : palette.rule }]} />
      ))}
    </View>
  );
}

export function OnboardingFrame({
  step,
  title,
  lede,
  children,
  footer,
  back = true,
  art,
}: {
  step: number;
  title: string;
  lede?: string;
  children?: ReactNode;
  footer: ReactNode;
  back?: boolean;
  /** Illustration above the title. */
  art?: IllustrationName;
}) {
  const m = useMotion();
  return (
    <Screen
      header={
        <View>
          {back ? <TopBar /> : <View style={styles.spacer} />}
          <View style={styles.pad}>
            <Progress step={step} />
          </View>
        </View>
      }
      footer={<View style={styles.footer}>{footer}</View>}
      testID={`onboarding-${ONBOARDING_STEPS[step]}`}
    >
      <Animated.View entering={m.enter} style={styles.body}>
        {art ? (
          <View style={styles.art}>
            <Illustration name={art} width={260} />
          </View>
        ) : null}
        <Txt variant="headline" accessibilityRole="header">
          {title}
        </Txt>
        {lede ? (
          <Txt variant="lede" tone="inkSoft">
            {lede}
          </Txt>
        ) : null}
        {children}
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: space.xl },
  spacer: { height: 56 },
  progress: { flexDirection: 'row', gap: 4, marginBottom: space.lg },
  seg: { flex: 1, height: 2 },
  body: { gap: space.md },
  art: { alignItems: 'center', marginBottom: space.sm },
  footer: { paddingHorizontal: space.xl, gap: space.sm, paddingTop: space.sm },
});

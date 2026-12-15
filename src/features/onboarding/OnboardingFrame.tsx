import { router } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { BackHandler, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMotion } from '../../theme/motion';
import { ArtworkTheme } from '../../theme/ThemeProvider';
import { scenic, space } from '../../theme/tokens';
import { Icon } from '../../ui/Icon';
import { SceneDetails, Scenery, SceneHeader } from '../../ui/Scenery';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';

export const ONBOARDING_STEPS = ['index', 'privacy', 'sms', 'accounts', 'phones', 'ready'] as const;
const steps = [
  ['Kharcha', 'summit'], ['Privacy', 'city'], ['Tracking', 'dawn'],
  ['Accounts', 'terraces'], ['SIM cards', 'evening'], ['Summary', 'pokhara'],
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
  const m = useMotion();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!onBack) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; });
    return () => sub.remove();
  }, [onBack]);

  const [label, scene] = steps[step]!;
  const spaceForArt = editing || height < 520 ? space.lg : height * (step === 0 ? 0.23 : 0.16);
  const goBack = onBack ?? (() => router.canGoBack() ? router.back() : router.replace('/onboarding'));
  return (
    <ArtworkTheme>
      <View style={styles.page} testID={`onboarding-${ONBOARDING_STEPS[step]}`}>
        <Scenery scene={scene} />
        <SceneHeader>
          <View style={styles.head}>
            {back ? (
              <Tap accessibilityRole="button" accessibilityLabel="Back" onPress={goBack} style={styles.back} testID="back">
                <Icon name="back" color={scenic.text} />
              </Tap>
            ) : null}
            <Txt variant={step === 0 ? 'title' : 'bodyStrong'} style={styles.name}>{label}</Txt>
            <Txt variant="meta" tone="inkSoft">{step + 1} of {steps.length}</Txt>
          </View>
          <View style={styles.progress} accessible accessibilityRole="progressbar" accessibilityLabel={label}
            accessibilityValue={{ min: 1, max: steps.length, now: step + 1 }}>
            {steps.map(([name], i) => <View key={name} style={[styles.segment, i <= step && styles.filled]} />)}
          </View>
        </SceneHeader>
        <ScrollView key={editing ? 'edit' : 'step'} contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
          <View style={{ minHeight: spaceForArt, flexGrow: 1 }} />
          <SceneDetails>
            <Animated.View entering={m.enter} style={[styles.body, !footer && { paddingBottom: insets.bottom + space.xl }]}>
              <Txt variant={step === 0 ? 'display' : 'headline'} accessibilityRole="header"
                style={step === 0 ? styles.welcome : styles.title}>{title}</Txt>
              {lede ? <Txt variant="body" tone="inkSoft">{lede}</Txt> : null}
              <View style={styles.controls}>{children}</View>
            </Animated.View>
          </SceneDetails>
        </ScrollView>
        {footer ? <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>{footer}</View> : null}
      </View>
    </ArtworkTheme>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: scenic.shade },
  head: { flexDirection: 'row', paddingHorizontal: space.xl, minHeight: 56, alignItems: 'center' },
  name: { flex: 1 },
  back: { width: 48, alignItems: 'center', justifyContent: 'center', marginLeft: -space.md },
  progress: { flexDirection: 'row', gap: 5, paddingBottom: space.sm, marginHorizontal: space.xl },
  segment: { flex: 1, height: 3, borderRadius: 2, backgroundColor: scenic.line },
  filled: { backgroundColor: scenic.text },
  scroll: { flexGrow: 1 },
  body: { paddingHorizontal: space.xl, paddingBottom: space.lg, gap: space.sm },
  controls: { marginTop: space.sm, gap: space.md },
  welcome: { fontFamily: 'Fraunces-SemiBold', fontSize: 42, lineHeight: 47, letterSpacing: -1 },
  title: { fontFamily: 'Fraunces-SemiBold', fontSize: 32, lineHeight: 38 },
  footer: { backgroundColor: `${scenic.shade}E6`, paddingHorizontal: space.xl, paddingTop: space.md },
});

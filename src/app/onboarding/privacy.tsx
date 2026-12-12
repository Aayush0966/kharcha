import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { OnboardingFrame } from '../../features/onboarding/OnboardingFrame';
import { PRIVACY_POINTS } from '../../features/privacy/PrivacyPoints';
import { scenic, space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';

export default function OnboardingPrivacy() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <OnboardingFrame
      step={1}
      title="Your data stays here"
      lede="Kharcha works offline. Tap a topic to see what’s saved and what you control."
      footer={<Button label="Choose how to track" forward onPress={() => router.push('/onboarding/sms')} stretch testID="onboarding-next" />}
    >
      <View>
        {PRIVACY_POINTS.map(({ title, body, icon }, index) => (
          <View key={title} style={styles.item}>
            <Tap accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open === index }}
              onPress={() => setOpen(open === index ? null : index)} style={styles.row} haptics="selection" pressScale={0.99}>
              <Icon name={icon} color={scenic.spending} size={20} />
              <Txt variant="label" style={styles.title}>{title}</Txt>
              <Icon name={open === index ? 'minus' : 'plus'} size={18} color={scenic.secondary} />
            </Tap>
            {open === index && <Txt variant="caption" tone="inkSoft" style={styles.detail}>{body}</Txt>}
          </View>
        ))}
      </View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  item: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: scenic.line },
  row: { flexDirection: 'row', gap: space.md, alignItems: 'center', paddingVertical: space.sm },
  title: { flex: 1 },
  detail: { marginLeft: space.xxl, marginBottom: space.md },
});

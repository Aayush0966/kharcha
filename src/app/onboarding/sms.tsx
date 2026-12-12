import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';

import { OnboardingFrame } from '../../features/onboarding/OnboardingFrame';
import { SmsDisclosure } from '../../features/sms/SmsDisclosure';
import type { SmsChoice } from '../../services/manage';
import { useSms } from '../../state/SmsProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { SectionHead } from '../../ui/Rule';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';

function Choice({ selected, title, body, onPress, testID }: { selected: boolean; title: string; body: string; onPress: () => void; testID: string }) {
  const { palette, look } = useTheme();
  return (
    <Tap
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${title}. ${body}`}
      haptics="selection"
      onPress={onPress}
      style={[styles.choice, { borderColor: selected ? palette.accent : palette.rule, borderRadius: look.radius.card, backgroundColor: selected ? palette.selected : 'transparent' }]}
      testID={testID}
    >
      <View style={styles.radioRow}>
        <Txt variant="bodyStrong" style={{ flex: 1 }}>{title}</Txt>
        <View style={[styles.radio, { borderColor: selected ? palette.accent : palette.ruleStrong, backgroundColor: selected ? palette.accent : palette.paper }]}>
          {selected && <Icon name="check" size={16} color={palette.onAccent} />}
        </View>
      </View>
      <Txt variant="caption" tone="inkSoft">
        {body}
      </Txt>
    </Tap>
  );
}

export default function OnboardingSms() {
  const sms = useSms();
  const canRead = sms.available && sms.access.kind !== 'not_declared' && sms.access.kind !== 'deferred';
  const [choice, setChoice] = useState<SmsChoice>(canRead ? 'automatic' : 'without_sms');
  const [busy, setBusy] = useState(false);

  const next = (c: SmsChoice) => router.push({ pathname: '/onboarding/accounts', params: { sms: c } });

  const proceed = async () => {
    if (choice !== 'automatic') return next(choice);
    setBusy(true);
    try {
      await sms.acceptDisclosure();
      const result = await sms.requestPermission();
      if (result === 'granted' || result === 'partial') {
        // RECEIVE_SMS may be the missing half; tracking then stays off and Settings explains.
        await sms.setTracking(true).catch(() => undefined);
        return next('automatic');
      }
      if (result === 'blocked') {
        Alert.alert(
          'SMS access is blocked',
          'Android will not ask again. You can allow it later in Android settings. Kharcha works with entries you add until then.',
          [
            { text: 'Continue without', onPress: () => next('without_sms') },
            { text: 'Open settings', onPress: () => void Linking.openSettings() },
          ],
        );
        return;
      }
      // Denied: no nagging. Manual entry, and the user can turn it on in Settings.
      next('without_sms');
    } finally {
      setBusy(false);
    }
  };

  return (
    <OnboardingFrame
      step={2}
      title="How do you want to track spending?"
      lede="Choose a method now. You can switch in Settings."
      footer={<Button label={choice === 'automatic' ? 'Request SMS access' : 'Continue with manual entry'} forward busy={busy} onPress={proceed} stretch testID="onboarding-next" />}
    >
      {canRead ? null : (
        <Txt variant="body" tone="inkSoft">
          SMS tracking is unavailable in this build. You can still record payments by hand.
        </Txt>
      )}
      <View accessibilityRole="radiogroup" style={styles.choices}>
        {canRead ? (
          <Choice
            selected={choice === 'automatic'}
            title="Use bank and wallet alerts"
            body="Allow SMS access for new alerts. Past messages are only scanned when you ask, from Settings."
            onPress={() => setChoice('automatic')}
            testID="sms-automatic"
          />
        ) : null}
        <Choice
          selected={choice === 'without_sms'}
          title="Add spending myself"
          body="No SMS permission is requested. You can turn message tracking on later in Settings."
          onPress={() => setChoice('without_sms')}
          testID="sms-without"
        />
      </View>
      {choice === 'automatic' && <><SectionHead title="Before you allow access" /><SmsDisclosure /></>}
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  radioRow: { flexDirection: 'row', gap: space.sm, alignItems: 'center', marginBottom: 4 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  choices: { gap: space.sm },
  choice: { borderWidth: 1, padding: space.md, gap: 2 },
});

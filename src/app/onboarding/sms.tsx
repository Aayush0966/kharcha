import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';

import { OnboardingFrame } from '../../features/onboarding/OnboardingFrame';
import { SmsDisclosure } from '../../features/sms/SmsDisclosure';
import type { SmsChoice } from '../../services/manage';
import { useAppState } from '../../state/AppState';
import { useSms } from '../../state/SmsProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Rule, SectionHead } from '../../ui/Rule';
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
      style={[styles.choice, { borderColor: selected ? palette.ink : palette.rule, borderRadius: look.radius.card, backgroundColor: selected ? palette.selected : 'transparent' }]}
      testID={testID}
    >
      <Txt variant="bodyStrong">{title}</Txt>
      <Txt variant="caption" tone="inkSoft">
        {body}
      </Txt>
    </Tap>
  );
}

export default function OnboardingSms() {
  const { firstSetup } = useAppState();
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
      title="About bank messages"
      lede="Global IME Bank, eSewa and Khalti, like most Nepali banks and wallets, send an SMS for every payment. Kharcha can read those alerts on this phone, if you allow it."
      footer={<Button label="Continue" busy={busy} onPress={proceed} stretch testID="onboarding-next" />}
    >
      <SectionHead title="Before you choose" />
      <SmsDisclosure />
      <Rule />
      {canRead ? null : (
        <Txt variant="body" tone="inkSoft">
          This build cannot read messages. Add transactions yourself; everything works the same.
        </Txt>
      )}
      <View accessibilityRole="radiogroup" style={styles.choices}>
        {canRead ? (
          <Choice
            selected={choice === 'automatic'}
            title="Track new bank and wallet alerts"
            body={firstSetup
              ? 'Allow SMS access to scan the last three months during setup and track new alerts.'
              : 'Allow SMS access for new alerts. Scan older messages manually from Settings.'}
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
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  choices: { gap: space.sm },
  choice: { borderWidth: 1, padding: space.md, gap: 2 },
});

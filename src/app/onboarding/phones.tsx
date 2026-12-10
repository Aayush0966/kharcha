import { router, useLocalSearchParams } from 'expo-router';

import { OnboardingFrame } from '../../features/onboarding/OnboardingFrame';
import { PhoneEditor } from '../../features/phones/PhoneEditor';
import { Button } from '../../ui/Button';
import { Txt } from '../../ui/Text';

export default function OnboardingPhones() {
  const { sms } = useLocalSearchParams<{ sms?: string }>();
  return (
    <OnboardingFrame
      step={4}
      title="Phones and SIMs"
      lede="With two SIMs, your bank may text one number and eSewa the other. List them, then link each account to the SIM that gets its alerts from the account’s page."
      footer={
        <Button label="Continue" onPress={() => router.push({ pathname: '/onboarding/ready', params: { sms: sms ?? 'without_sms' } })} stretch testID="onboarding-next" />
      }
    >
      <PhoneEditor />
      <Txt variant="caption" tone="inkMuted">
        Only the last few digits are stored. A SIM getting a bank’s alerts is never taken as proof that the account is yours.
      </Txt>
    </OnboardingFrame>
  );
}

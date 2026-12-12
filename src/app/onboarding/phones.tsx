import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { OnboardingFrame } from '../../features/onboarding/OnboardingFrame';
import { PhoneEditor } from '../../features/phones/PhoneEditor';
import { Button } from '../../ui/Button';
import { Txt } from '../../ui/Text';

export default function OnboardingPhones() {
  const { sms } = useLocalSearchParams<{ sms?: string }>();
  const [adding, setAdding] = useState(false);
  return (
    <OnboardingFrame
      step={4}
      title={adding ? "Add a SIM" : "Which SIM gets alerts?"} editing={adding}
      onBack={adding ? () => setAdding(false) : undefined}
      lede="Optional. Add a SIM if you use different numbers for your bank and wallet. Link them later in Accounts."
      footer={
        !adding && <Button label="Review setup" forward onPress={() => router.push({ pathname: '/onboarding/ready', params: { sms: sms ?? 'without_sms' } })} stretch testID="onboarding-next" />
      }
    >
      <PhoneEditor editing={adding} onEditing={setAdding} />
      <Txt variant="caption" tone="inkMuted">
        Only the last few digits are stored. A SIM getting a bank’s alerts is never taken as proof that the account is yours.
      </Txt>
    </OnboardingFrame>
  );
}

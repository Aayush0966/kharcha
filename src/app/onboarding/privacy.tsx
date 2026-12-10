import { router } from 'expo-router';

import { OnboardingFrame } from '../../features/onboarding/OnboardingFrame';
import { PrivacyPoints } from '../../features/privacy/PrivacyPoints';
import { Button } from '../../ui/Button';

export default function OnboardingPrivacy() {
  return (
    <OnboardingFrame
      step={1}
      title="Private by construction"
      art="privacy"
      footer={<Button label="Continue" onPress={() => router.push('/onboarding/sms')} stretch testID="onboarding-next" />}
    >
      <PrivacyPoints />
    </OnboardingFrame>
  );
}

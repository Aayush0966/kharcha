import { router } from 'expo-router';

import { OnboardingFrame } from '../../features/onboarding/OnboardingFrame';
import { PrivacyPoints } from '../../features/privacy/PrivacyPoints';
import { Button } from '../../ui/Button';

export default function OnboardingPrivacy() {
  return (
    <OnboardingFrame
      step={1}
      title="Your data stays here"
      footer={<Button label="Choose how to track" forward onPress={() => router.push('/onboarding/sms')} stretch testID="onboarding-next" />}
    >
      <PrivacyPoints />
    </OnboardingFrame>
  );
}

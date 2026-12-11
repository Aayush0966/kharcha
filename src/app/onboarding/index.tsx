import { router } from 'expo-router';

import { OnboardingFrame } from '../../features/onboarding/OnboardingFrame';
import { Button } from '../../ui/Button';
import { Txt } from '../../ui/Text';

export default function Intro() {
  return (
    <OnboardingFrame
      step={0}
      back={false}
      art="welcome"
      title="Where did this month’s money go?"
      lede="Kharcha keeps a private ledger of your banks, wallets and cash, and tells spending apart from money you only moved between your own accounts."
      footer={<Button label="Begin" onPress={() => router.push('/onboarding/privacy')} stretch testID="onboarding-begin" />}
    >
      <Txt variant="body" tone="inkSoft">
        Loading eSewa from your bank is not spending. Paying a shop from eSewa is. Kharcha counts the second, once.
      </Txt>
    </OnboardingFrame>
  );
}

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';

import type { NativeSimSuggestion } from '../../../modules/kharcha-sms-parser';

import { OnboardingFrame } from '../../features/onboarding/OnboardingFrame';
import { CARRIER_LABEL, PhoneEditor } from '../../features/phones/PhoneEditor';
import { listNativeSimSuggestions, simDiscoveryAvailable } from '../../parser/native';
import { Button } from '../../ui/Button';
import { Txt } from '../../ui/Text';

export default function OnboardingPhones() {
  const { sms } = useLocalSearchParams<{ sms?: string }>();
  const [adding, setAdding] = useState(false);
  const [suggested, setSuggested] = useState<NativeSimSuggestion>();
  const [sims, setSims] = useState<NativeSimSuggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>();
  const onEditing = (value: boolean) => {
    if (!value) setSuggested(undefined);
    setAdding(value);
  };
  const detect = async () => {
    if (busy) return;
    setSims([]);
    setStatus(undefined);
    if (Platform.OS !== 'android' || !simDiscoveryAvailable) {
      setStatus('SIM detection needs an updated Android build. You can still add one manually.');
      return;
    }
    setBusy(true);
    try {
      const { READ_PHONE_STATE, READ_PHONE_NUMBERS } = PermissionsAndroid.PERMISSIONS;
      const permissions = await PermissionsAndroid.requestMultiple(
        Number(Platform.Version) >= 26 ? [READ_PHONE_STATE, READ_PHONE_NUMBERS] : [READ_PHONE_STATE],
      );
      if (permissions[READ_PHONE_STATE] !== PermissionsAndroid.RESULTS.GRANTED) {
        setStatus('SIM access was not granted. You can still add one manually.');
        return;
      }
      const found = await listNativeSimSuggestions();
      setSims(found);
      setStatus(found.length ? 'Confirm the SIM you want to save. If digits are unavailable, you can enter them yourself.' : 'Android didn’t report any active SIMs. You can still add one manually.');
    } catch {
      setStatus('Could not detect SIMs. You can still add one manually.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <OnboardingFrame
      step={4}
      title={adding ? "Add a SIM" : "Which SIM gets alerts?"} editing={adding}
      onBack={adding ? () => onEditing(false) : undefined}
      lede="Optional. Add a SIM if you use different numbers for your bank and wallet. Link them later in Accounts."
      footer={
        !adding && <Button label="Review setup" forward onPress={() => router.push({ pathname: '/onboarding/ready', params: { sms: sms ?? 'without_sms' } })} stretch testID="onboarding-next" />
      }
    >
      {!adding ? (
        <>
          <Button kind="secondary" label="Detect SIMs" stretch busy={busy} onPress={() => void detect()} testID="detect-sims" />
          <Txt variant="caption" tone="inkMuted">Android may ask for phone access to find active slots and, when available, the last four digits. No contacts or call history are read.</Txt>
          {status ? <Txt variant="caption" tone="inkMuted">{status}</Txt> : null}
          {sims.map((sim) => (
            <Button key={sim.subscriptionId} kind="secondary" stretch
              label={['SIM ' + sim.slot, sim.carrierName || CARRIER_LABEL[sim.carrier], sim.numberHint ? '··' + sim.numberHint : null].filter(Boolean).join(' · ')}
              onPress={() => { setSuggested(sim); setAdding(true); }}
              testID={'detected-sim-' + sim.slot} />
          ))}
        </>
      ) : null}
      <PhoneEditor key={suggested?.subscriptionId ?? 'manual'} editing={adding} onEditing={onEditing} suggested={suggested} />
      <Txt variant="caption" tone="inkMuted">
        Only the last few digits are stored. A SIM getting a bank’s alerts is never taken as proof that the account is yours.
      </Txt>
    </OnboardingFrame>
  );
}

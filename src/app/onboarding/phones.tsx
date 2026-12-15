import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';

import type { NativeSimSuggestion } from '../../../modules/kharcha-sms-parser';

import { DetectedRow } from '../../features/onboarding/DetectedRow';
import { OnboardingFrame } from '../../features/onboarding/OnboardingFrame';
import { CARRIER_LABEL, PhoneEditor } from '../../features/phones/PhoneEditor';
import { listNativeSimSuggestions, simDiscoveryAvailable } from '../../parser/native';
import { addPhone } from '../../services/manage';
import { repos } from '../../storage/repositories';
import { useLedgerAction, useLedgerQuery } from '../../state/useLedgerQuery';
import { Button } from '../../ui/Button';
import { Txt } from '../../ui/Text';

export default function OnboardingPhones() {
  const { sms } = useLocalSearchParams<{ sms?: string }>();
  const [adding, setAdding] = useState(false);
  const [suggested, setSuggested] = useState<NativeSimSuggestion>();
  const [sims, setSims] = useState<NativeSimSuggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>();
  const phones = useLedgerQuery(ctx => repos(ctx.db).phones.list(), []);
  const saved = (id: number) => phones.data?.some(p => p.subscriptionId === id) ?? false;
  const [addingSim, setAddingSim] = useState<number>();
  const act = useLedgerAction();
  const onEditing = (value: boolean) => {
    if (!value) setSuggested(undefined);
    setAdding(value);
  };
  const addDetected = async (sim: NativeSimSuggestion) => {
    if (saved(sim.subscriptionId) || addingSim !== undefined) return;
    setAddingSim(sim.subscriptionId);
    const r = await act((ctx) =>
      addPhone(ctx, { label: 'SIM ' + sim.slot, carrier: sim.carrier, simSlot: sim.slot, numberHint: sim.numberHint || null, numberFingerprint: sim.numberFingerprint }, sim.subscriptionId),
    );
    setAddingSim(undefined);
    setStatus(r.ok ? undefined : r.error);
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
      setStatus(found.length ? 'Use the pencil to check or enter your number before adding.' : 'Android didn’t report any active SIMs. You can still add one manually.');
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
        !adding && <Button label="Review setup" disabled={busy || addingSim !== undefined} forward onPress={() => router.push({ pathname: '/onboarding/ready', params: { sms: sms ?? 'without_sms' } })} stretch testID="onboarding-next" />
      }
    >
      {!adding ? (
        <>
          <Button kind="secondary" label="Detect SIMs" disabled={addingSim !== undefined} stretch busy={busy} onPress={() => void detect()} testID="detect-sims" />
          <Txt variant="caption" tone="inkMuted">Android may ask for access to active SIMs and their numbers. No contacts or call history are read.</Txt>
          {status ? <Txt variant="caption" tone="inkMuted">{status}</Txt> : null}
          {sims.map((sim) => {
            const label = ['SIM ' + sim.slot, sim.carrierName || CARRIER_LABEL[sim.carrier], sim.numberHint ? '··' + sim.numberHint : null].filter(Boolean).join(' · ');
            const isAdded = saved(sim.subscriptionId);
            return (
              <DetectedRow key={sim.subscriptionId} label={label} added={isAdded} busy={addingSim === sim.subscriptionId}
                locked={addingSim !== undefined} testID={'detected-sim-' + sim.slot} editID={'detected-sim-edit-' + sim.slot}
                onAdd={() => void addDetected(sim)}
                onEdit={() => { setSuggested(sim); setAdding(true); }} />
            );
          })}
        </>
      ) : null}
      <PhoneEditor key={suggested?.subscriptionId ?? 'manual'} editing={adding} onEditing={onEditing} suggested={suggested} />
      <Txt variant="caption" tone="inkMuted">
        Kharcha uses the last four digits and a secure fingerprint when available to match your wallet payments.
      </Txt>
    </OnboardingFrame>
  );
}

import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AccountForm } from '../../features/accounts/AccountForm';
import { loadLookups } from '../../features/loaders';
import { OnboardingFrame } from '../../features/onboarding/OnboardingFrame';
import { accountLabel } from '../../features/present';
import { getNativeNotificationStatus } from '../../parser/native';
import { useLedgerQuery } from '../../state/useLedgerQuery';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Spot } from '../../ui/Postcard';
import { ErrorState, LoadingRows } from '../../ui/States';
import { Txt } from '../../ui/Text';

export default function OnboardingAccounts() {
  const { sms } = useLocalSearchParams<{ sms?: string }>();
  const { palette, look } = useTheme();
  const q = useLedgerQuery(loadLookups, [], 'lookups');
  const [editing, setEditing] = useState(false);
  const [mode, setMode] = useState<'list' | 'detect'>('list');
  const [suggested, setSuggested] = useState<{ kind: 'bank_account' | 'wallet'; institutionId: string }>();
  const [detected, setDetected] = useState<string[]>([]);
  const [detectState, setDetectState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const detection = useRef(0);
  const manual = () => { setSuggested(undefined); setEditing(true); };
  const detect = async () => {
    const request = ++detection.current;
    setMode('detect');
    setDetectState('loading');
    try {
      const status = await getNativeNotificationStatus();
      if (detection.current !== request) return;
      setDetected([...new Set((status?.apps ?? []).filter((a) => a.installed).map((a) => a.providerId))]);
      setDetectState(status ? 'ready' : 'unavailable');
    } catch {
      if (detection.current === request) setDetectState('unavailable');
    }
  };
  const accounts = q.data ? [...q.data.accounts.values()] : [];
  const next = () => router.push({ pathname: '/onboarding/phones', params: { sms: sms ?? 'without_sms' } });

  if (editing) {
    return (
      <OnboardingFrame key="edit" step={3} editing onBack={() => setEditing(false)} title="Add an account">
        <AccountForm suggested={suggested} onCreated={() => { setMode('list'); setEditing(false); }} />
        <Button kind="quiet" label="Cancel" onPress={() => setEditing(false)} stretch />
      </OnboardingFrame>
    );
  }

  if (mode === 'detect') {
    const institutions = detected.flatMap((id) => {
      const institution = q.data?.institutions.get(id);
      return institution?.kind === 'bank' || institution?.kind === 'wallet' ? [institution] : [];
    });
    return (
      <OnboardingFrame key="detect" step={3} editing
        onBack={() => { detection.current++; setMode('list'); }}
        title="Apps on this phone"
        lede="Pick a bank or wallet you actually use. Kharcha checks only supported apps and can’t see their accounts or balances.">
        {detectState === 'loading' ? <LoadingRows rows={2} /> : detectState === 'unavailable' ? (
          <Txt variant="body" tone="inkMuted">App detection isn’t available in this build. You can still add any account manually.</Txt>
        ) : institutions.length ? institutions.map((i) => (
          <Button key={i.id} kind="secondary" stretch
            label={i.name}
            onPress={() => { setSuggested({ kind: i.kind === 'wallet' ? 'wallet' : 'bank_account', institutionId: i.id }); setEditing(true); }}
            testID={'detected-account-' + i.id} />
        )) : <Txt variant="body" tone="inkMuted">No supported bank or wallet apps found. You can still add an account manually.</Txt>}
        <Button kind="quiet" label="Add manually" onPress={manual} stretch />
      </OnboardingFrame>
    );
  }

  return (
    <OnboardingFrame key="list" step={3}
      title={accounts.length ? 'Your accounts' : 'Where do you keep money?'}
      lede="Add the accounts you use so Kharcha can recognize transfers between them. You can add more later."
      footer={q.status === 'ready' && (accounts.length
        ? <Button label="Continue to SIM cards" forward onPress={next} stretch testID="onboarding-next" />
        : <Button kind="quiet" label="Skip for now" onPress={next} stretch testID="onboarding-next" />)}>
      {q.status === 'error' ? <ErrorState message={q.error} onRetry={q.reload} /> : q.status === 'loading' ? <LoadingRows rows={2} /> : (
        <>
          {accounts.map(a => (
            <View key={a.id} style={[styles.account, { borderRadius: look.radius.card, backgroundColor: palette.raised, borderColor: palette.rule }]}>
              <Spot subject={a.kind === 'bank_account' ? 'bank' : a.kind === 'other' ? 'wallet' : a.kind} />
              <View style={styles.flex}>
                <Txt variant="bodyStrong">{accountLabel(a, q.data.institutions)}</Txt>
                <Txt variant="caption" tone="income">Added</Txt>
              </View>
              <Icon name="check" color={palette.income} />
            </View>
          ))}
          <Button kind="secondary" label="Detect automatically" onPress={() => void detect()} stretch testID="detect-accounts" />
          <Button kind="quiet" icon="plus" stretch label="Add manually"
            onPress={manual} testID={accounts.length ? 'add-another' : 'add-first'} />
        </>
      )}
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  account: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderWidth: 1 },
});

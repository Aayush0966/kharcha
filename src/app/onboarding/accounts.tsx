import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AccountForm } from '../../features/accounts/AccountForm';
import { loadLookups } from '../../features/loaders';
import { OnboardingFrame } from '../../features/onboarding/OnboardingFrame';
import { accountLabel } from '../../features/present';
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
  const accounts = q.data ? [...q.data.accounts.values()] : [];
  const next = () => router.push({ pathname: '/onboarding/phones', params: { sms: sms ?? 'without_sms' } });

  if (editing) {
    return (
      <OnboardingFrame key="edit" step={3} editing onBack={() => setEditing(false)} title="Add an account">
        <AccountForm onCreated={() => setEditing(false)} />
        <Button kind="quiet" label="Cancel" onPress={() => setEditing(false)} stretch />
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
          <Button kind={accounts.length ? 'secondary' : 'primary'} icon="plus" stretch
            label={accounts.length ? 'Add another account' : 'Add your first account'}
            onPress={() => setEditing(true)} testID={accounts.length ? 'add-another' : 'add-first'} />
        </>
      )}
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  account: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderWidth: 1 },
});

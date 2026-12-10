import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AccountForm } from '../../features/accounts/AccountForm';
import { loadLookups } from '../../features/loaders';
import { OnboardingFrame } from '../../features/onboarding/OnboardingFrame';
import { accountLabel } from '../../features/present';
import { useLedgerQuery } from '../../state/useLedgerQuery';
import { Button } from '../../ui/Button';
import { Rule, SectionHead } from '../../ui/Rule';
import { Txt } from '../../ui/Text';

export default function OnboardingAccounts() {
  const { sms } = useLocalSearchParams<{ sms?: string }>();
  const q = useLedgerQuery(loadLookups, []);
  const [formOpen, setFormOpen] = useState(true);
  const accounts = q.data ? [...q.data.accounts.values()] : [];
  return (
    <OnboardingFrame
      step={3}
      title="Your banks and wallets"
      art={accounts.length ? undefined : 'connect'}
      lede="Add the accounts you spend from. Only accounts you add here are treated as yours; transfers between them are never counted as spending."
      footer={
        <Button
          label={accounts.length ? 'Continue' : 'Skip for now'}
          kind={accounts.length ? 'primary' : 'secondary'}
          onPress={() => router.push({ pathname: '/onboarding/phones', params: { sms: sms ?? 'without_sms' } })}
          stretch
          testID="onboarding-next"
        />
      }
    >
      {accounts.length ? (
        <View>
          <SectionHead title="Added" />
          {accounts.map((a) => (
            <View key={a.id}>
              <Txt variant="body" style={{ paddingVertical: 10 }}>
                {accountLabel(a, q.data?.institutions)}
              </Txt>
              <Rule />
            </View>
          ))}
        </View>
      ) : null}
      {formOpen ? (
        <AccountForm onCreated={() => setFormOpen(false)} />
      ) : (
        <Button kind="secondary" icon="plus" label="Add another" onPress={() => setFormOpen(true)} testID="add-another" />
      )}
    </OnboardingFrame>
  );
}

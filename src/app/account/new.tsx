import { router } from 'expo-router';

import { AccountForm } from '../../features/accounts/AccountForm';
import { Screen, TopBar } from '../../ui/Screen';
import { useSnack } from '../../ui/Snackbar';
import { Txt } from '../../ui/Text';

export default function NewAccountScreen() {
  const snack = useSnack();
  return (
    <Screen header={<TopBar title="Add an account" />} testID="new-account-screen">
      <Txt variant="body" tone="inkSoft">
        Add only accounts that are yours. Kharcha treats money moving between them as transfers, never as spending.
      </Txt>
      <AccountForm
        onCreated={(id) => {
          snack('Account added');
          router.replace(`/account/${id}`);
        }}
      />
    </Screen>
  );
}

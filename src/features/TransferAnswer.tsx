import { StyleSheet, View } from 'react-native';

import type { Account } from '../domain/models';
import { space } from '../theme/tokens';
import { Button } from '../ui/Button';

/** The answers to "was it your own account, or someone else?", next to the question wherever it is shown. */
export function TransferAnswer({ named, busy, onAccount, onPick, onSomeoneElse, testID }: {
  /** The user's own account the message points to, if there is just one. */
  named: Account | null;
  busy?: boolean;
  onAccount: (account: Account) => void;
  /** Opens the account list, for when it was another account of theirs. */
  onPick: () => void;
  onSomeoneElse: () => void;
  testID: string;
}) {
  return (
    <View style={styles.answers}>
      {named ? <Button disabled={busy} label={`My ${named.name}`} icon="check" haptics="none" onPress={() => onAccount(named)} testID={`named-${testID}`} /> : null}
      <Button disabled={busy} kind={named ? 'secondary' : 'primary'} label="Someone else" onPress={onSomeoneElse} testID={`others-${testID}`} />
      <Button disabled={busy} kind={named ? 'quiet' : 'secondary'} label={named ? 'Another account of mine' : 'My own account'} onPress={onPick} testID={`mine-${testID}`} />
    </View>
  );
}

const styles = StyleSheet.create({
  answers: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});

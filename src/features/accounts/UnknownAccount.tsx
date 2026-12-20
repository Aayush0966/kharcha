import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { Id, SmsObservation } from '../../domain/models';
import { shortDate } from '../../domain/time';
import { useMoney } from '../../state/amountVisibility';
import { useMotion } from '../../theme/motion';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { AccountPicker } from '../../ui/Pickers';
import { Txt } from '../../ui/Text';
import type { Lookups } from '../loaders';

/**
 * A message Kharcha read but could not tie to one of the user's accounts.
 * Shows only sanitised fields (sender ID, amount, last digits); the native archive stays separate.
 */
export function UnknownAccount({
  obs, lookups, now, busy, onAssign,
}: {
  obs: SmsObservation;
  lookups: Lookups;
  now: number;
  busy: boolean;
  onAssign: (accountId: Id, remember: boolean) => void;
}) {
  const { palette } = useTheme();
  const m = useMotion();
  const money = useMoney();
  const [open, setOpen] = useState(false);
  const [accountId, setAccountId] = useState<Id | null>(null);
  const [remember, setRemember] = useState(true);
  const inst = obs.institutionId ? lookups.institutions.get(obs.institutionId) : undefined;
  // Notifications are tied to a provider by their app, not by a sender ID, so there is nothing to remember.
  const isNotification = obs.sourceType === 'notification';
  return (
    <View style={styles.wrap} testID={`unknown-${obs.id}`}>
      <Txt variant="bodyStrong">
        {obs.direction === 'debit' ? 'Paid' : 'Received'} {money(obs.amountMinor)}
      </Txt>
      <Txt variant="meta" tone="inkMuted">
        {[isNotification ? 'App notification' : obs.sender, inst?.name, obs.accountHint ? `account ··${obs.accountHint}` : null, shortDate(obs.receivedAt, now)].filter(Boolean).join(' · ')}
      </Txt>
      {open ? (
        <Animated.View entering={m.enter}>
          <AccountPicker label="Your account" accounts={[...lookups.accounts.values()]} institutions={lookups.institutions} value={accountId} onChange={setAccountId} />
          {isNotification ? null : (
            <View style={styles.remember}>
              <Txt variant="body" style={styles.flex}>
                Remember {obs.sender} for this bank or wallet
              </Txt>
              <Switch
                value={remember}
                onValueChange={setRemember}
                accessibilityLabel={`Remember ${obs.sender}`}
                trackColor={{ true: palette.accent, false: palette.ruleStrong }}
                thumbColor={palette.raised}
              />
            </View>
          )}
          <Button
            label="Assign"
            disabled={!accountId || busy}
            busy={busy}
            onPress={() => { if (accountId) onAssign(accountId, remember && !isNotification); }}
          />
        </Animated.View>
      ) : (
        <View style={styles.actions}>
          <Button disabled={busy} kind="secondary" label="It’s my account" onPress={() => setOpen(true)} testID={`assign-${obs.id}`} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: space.md, gap: 4 },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  remember: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
});

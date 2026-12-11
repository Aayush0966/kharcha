import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { OnboardingFrame } from '../../features/onboarding/OnboardingFrame';
import type { SmsChoice } from '../../services/manage';
import { useAppState } from '../../state/AppState';
import { useSms } from '../../state/SmsProvider';
import { useLedgerQuery } from '../../state/useLedgerQuery';
import { repos } from '../../storage/repositories';
import { useMotion } from '../../theme/motion';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Icon, type IconName } from '../../ui/Icon';
import { Rule } from '../../ui/Rule';
import { LoadingRows } from '../../ui/States';
import { Txt } from '../../ui/Text';

type State = 'done' | 'later' | 'skipped';

function Step({ state, title, detail, index }: { state: State; title: string; detail: string; index: number }) {
  const { palette } = useTheme();
  const m = useMotion();
  const icon: IconName = state === 'done' ? 'check' : state === 'later' ? 'sms' : 'minus';
  const color = state === 'done' ? palette.income : palette.inkMuted;
  return (
    <Animated.View entering={m.reduced ? m.enter : m.enter.delay(index * 90)}>
      <View style={styles.step} accessible accessibilityLabel={`${title}: ${detail}`}>
        <Icon name={icon} color={color} />
        <View style={styles.flex}>
          <Txt variant="bodyStrong">{title}</Txt>
          <Txt variant="caption" tone="inkSoft">
            {detail}
          </Txt>
        </View>
      </View>
      <Rule />
    </Animated.View>
  );
}

/** Import preparation and status: what is set up, what arrives later. */
export default function OnboardingReady() {
  const { sms } = useLocalSearchParams<{ sms?: string }>();
  const choice: SmsChoice = sms === 'automatic' ? 'automatic' : sms === 'later' ? 'later' : 'without_sms';
  const { completeOnboarding } = useAppState();
  const { access, tracking, startImport } = useSms();
  const canImport = access.kind === 'granted' || (access.kind === 'partial' && access.canImport);
  const autoImport = choice === 'automatic' && canImport;
  const [busy, setBusy] = useState(false);
  const q = useLedgerQuery(async (ctx) => {
    const r = repos(ctx.db);
    const [accounts, phones] = await Promise.all([r.accounts.listAll(), r.phones.list()]);
    return { accounts: accounts.length, phones: phones.length };
  }, []);

  return (
    <OnboardingFrame
      step={5}
      title="Ready when you are"
      art="insights"
      footer={
        <Button
          label="Open Kharcha"
          busy={busy}
          onPress={async () => {
            setBusy(true);
            // Runs natively in the background; the app opens immediately.
            if (autoImport) await startImport(90).catch(() => false);
            await completeOnboarding(choice);
          }}
          stretch
          testID="onboarding-finish"
        />
      }
    >
      {q.status !== 'ready' ? (
        <LoadingRows rows={3} />
      ) : (
        <View>
          <Step index={0} state="done" title="Encrypted ledger" detail="Created on this phone; key held by Android’s keystore." />
          <Step
            index={1}
            state={q.data.accounts ? 'done' : 'skipped'}
            title="Accounts"
            detail={q.data.accounts ? `${q.data.accounts} added` : 'None yet. Add them any time from Accounts.'}
          />
          <Step
            index={2}
            state={q.data.phones ? 'done' : 'skipped'}
            title="Phones and SIMs"
            detail={q.data.phones ? `${q.data.phones} listed` : 'None listed. Optional.'}
          />
          <Step
            index={3}
            state={autoImport ? 'done' : choice === 'automatic' ? 'later' : 'skipped'}
            title="Bank messages"
            detail={
              autoImport
                ? `The last 3 months of alerts are read in the background after you open Kharcha.${tracking ? ' New alerts are recorded as they arrive.' : ''} Anything uncertain waits in Review.`
                : choice === 'automatic'
                  ? 'SMS access was not allowed. Turn it on any time in Settings.'
                  : 'You chose to add spending yourself. Turn on message tracking any time in Settings.'
            }
          />
        </View>
      )}
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  step: { flexDirection: 'row', gap: space.lg, paddingVertical: space.md, alignItems: 'flex-start' },
});

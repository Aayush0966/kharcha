import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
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
import { useSnack } from '../../ui/Snackbar';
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

/** Summarizes what the user enabled during setup. */
export default function OnboardingReady() {
  const { sms } = useLocalSearchParams<{ sms?: string }>();
  const choice: SmsChoice = sms === 'automatic' ? 'automatic' : sms === 'later' ? 'later' : 'without_sms';
  const { completeOnboarding, firstSetup } = useAppState();
  const { access, tracking, scanDuringSetup, importState, cancelImport } = useSms();
  const snack = useSnack();
  const canImport = access.kind === 'granted' || (access.kind === 'partial' && access.canImport);
  const smsState = tracking || canImport ? 'done' : choice === 'automatic' ? 'later' : 'skipped';
  const shouldScan = firstSetup && choice === 'automatic' && canImport;
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const smsDetail = shouldScan
    ? 'We’ll scan the last three months. Unrecognized purchases go to Other expense. Check them in Review after setup.'
    : tracking
    ? 'New bank and wallet alerts are tracked. To scan past messages, open Automatic tracking in Settings.'
    : canImport
      ? 'You can scan past messages from Automatic tracking in Settings.'
      : 'You can set up SMS access from Automatic tracking in Settings.';
  const [busy, setBusy] = useState(false);
  const q = useLedgerQuery(async (ctx) => {
    const r = repos(ctx.db);
    const [accounts, phones] = await Promise.all([r.accounts.listAll(), r.phones.list()]);
    return { accounts: accounts.length, phones: phones.length };
  }, []);

  return (
    <OnboardingFrame
      step={5}
      back={!busy}
      title={busy && shouldScan ? 'Sorting your messages' : 'Ready when you are'}
      art="insights"
      footer={
        <View>
          {busy && shouldScan ? (
            <View>
              <Txt variant="caption" align="center" accessibilityLiveRegion="polite">
                {importState?.state === 'running' ? `${importState.scanned} of ${importState.total} checked · ${importState.accepted} alerts` : 'Saving transactions…'}
              </Txt>
              {importState?.state === 'running' ? <Button kind="quiet" label="Stop scan" onPress={cancelImport} /> : null}
            </View>
          ) : null}
          <Button
            label={shouldScan ? 'Scan and open Kharcha' : 'Open Kharcha'}
            busy={busy}
            onPress={async () => {
              setBusy(true);
              try {
                if (shouldScan) {
                  const finished = await scanDuringSetup().catch(() => false);
                  if (!active.current) return;
                  if (!finished) snack('Scan incomplete. You can scan again in Settings.');
                }
                await completeOnboarding(choice);
              } catch {
                snack('Could not finish setup. Try again.');
              } finally {
                setBusy(false);
              }
            }}
            stretch
            testID="onboarding-finish"
          />
        </View>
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
            state={smsState}
            title="Bank messages"
            detail={smsDetail}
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

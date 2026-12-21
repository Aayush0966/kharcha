import { useState } from 'react';
import { Linking, StyleSheet, Switch, View } from 'react-native';

import type { NotificationOutcome } from '../../../modules/kharcha-sms-parser';
import { NOTIFICATION_STATE_LABEL } from '../../permissions/notificationAccess';
import { useNotificationTracking } from '../../state/NotificationProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { useSnack } from '../../ui/Snackbar';
import { Txt } from '../../ui/Text';
import { BUILD_PROBLEM_TEXT, isRestricted, notificationBuildProblem, RESTRICTED_TEXT } from '../../permissions/diagnostics';

export const OUTCOME_LABEL: Record<NotificationOutcome, string> = {
  processed: 'Financial notification processed',
  duplicate: 'Repeat of one already recorded',
  ignored: 'No payment recorded',
  unsupported_format: 'Unrecognized payment format',
  redacted: 'Notification text was hidden or empty',
  rejected_source: 'App could not be verified (skipped, not read)',
};

// Linked accounts determine which apps are eligible. Only the global switch is editable here.
export function NotificationPanel() {
  const { palette } = useTheme();
  const snack = useSnack();
  const n = useNotificationTracking();
  const [reconnecting, setReconnecting] = useState(false);
  const s = n.status;
  const state = n.state;

  if (state.kind === 'checking') return <Txt tone="inkSoft">Checking notification access…</Txt>;
  if (state.kind === 'check_failed') {
    return (
      <View style={styles.block}>
        <Txt tone="review">Could not read notification status from Android.</Txt>
        <Button label="Check again" kind="secondary" onPress={() => void n.refresh()} />
      </View>
    );
  }
  if (state.kind === 'unavailable' || !s) {
    const problem = notificationBuildProblem(s);
    return (
      <Txt variant="body" tone="inkSoft" testID="notif-build-problem">
        {problem ? BUILD_PROBLEM_TEXT[problem] : 'Android could not report notification support. Check access in system settings.'}
      </Txt>
    );
  }

  const openAccess = async () => {
    if (!(await n.openAccessSettings().catch(() => false))) {
      snack('Open Android Settings and search for Notification access.');
    }
  };

  const toggle = async (on: boolean) => {
    try {
      await n.setTracking(on);
      if (on && !s.accessGranted) {
        snack('Now allow notification access for Kharcha');
        await openAccess();
      } else {
        snack(on ? 'Notification tracking is on' : 'Tracking off. Everything already recorded stays.');
      }
    } catch (e) {
      snack(e instanceof Error ? e.message : 'Could not change notification tracking');
    }
  };

  // Older native builds do not report `allowed`; treat their selection as the source of truth.
  const linked = s.apps.filter((a) => (a.allowed ?? a.selected) && a.installed);
  const active = linked.filter((a) => a.selected && a.signerMatches !== false);
  const blocked = linked.filter((a) => a.signerMatches === false);
  const detail = state.kind === 'active' && active.length
    ? active.map((a) => a.displayName).join(' · ')
    : NOTIFICATION_STATE_LABEL[state.kind];

  return (
    <View style={styles.block}>
      <View style={styles.switchRow}>
        <View style={styles.flex}>
          <Txt variant="body">App notifications</Txt>
          <Txt variant="caption" tone="inkMuted">
            {detail}
          </Txt>
        </View>
        <Switch
          value={s.trackingEnabled}
          onValueChange={(v) => void toggle(v)}
          accessibilityLabel="Track bank and wallet app notifications"
          trackColor={{ true: palette.accent, false: palette.ruleStrong }}
          thumbColor={palette.raised}
          testID="notif-tracking"
        />
      </View>

      {(!s.accessGranted || !s.trackingEnabled) && (
        <Txt variant="caption" tone="inkSoft">
          Android grants access to all notifications. Kharcha saves only eligible alerts from linked financial apps, encrypted on this phone. OTPs are filtered out.
        </Txt>
      )}
      {s.trackingEnabled && !s.accessGranted ? (
        <>
          {isRestricted(s.restrictedSettings) ? (
            <Txt variant="caption" tone="review" testID="notif-restricted">
              {RESTRICTED_TEXT}
            </Txt>
          ) : null}
          <View style={styles.actions}>
            <Button label="Open notification access" icon="shield" onPress={() => void openAccess()} testID="notif-open-access" />
          </View>
        </>
      ) : null}
      {state.kind === 'disconnected' ? (
        <>
          <Txt variant="caption" tone="review">
            If this keeps happening, allow Autostart and set battery use to Unrestricted.
          </Txt>
          <Button
            label={reconnecting ? 'Reconnecting…' : 'Reconnect now'}
            kind="secondary"
            disabled={reconnecting}
            testID="notif-reconnect"
            onPress={() => {
              setReconnecting(true);
              void n.reconnect()
                .then((ok) => snack(ok
                  ? 'Listener connected. New payment alerts will be tracked.'
                  : 'Still not connected. Open Notification access and turn Kharcha off, then on again.'))
                .catch(() => snack('Could not reconnect. Check notification access.'))
                .finally(() => setReconnecting(false));
            }}
          />
          <Button label="Open notification access" kind="quiet" onPress={() => void openAccess()} testID="notif-open-access-disconnected" />
          <Button label="Battery settings" kind="quiet" onPress={() => void Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS').catch(() => Linking.openSettings()).catch(() => snack('Open Android battery settings and set Kharcha to Unrestricted.'))} />
        </>
      ) : null}
      {s.accessGranted && !s.trackingEnabled ? (
        <Txt variant="caption" tone="inkMuted">
          Access granted. Nothing is read while tracking is off.
        </Txt>
      ) : null}

      {s.trackingEnabled && s.accessGranted && blocked.length > 0 && (
        <Txt variant="caption" tone="danger">
          {`Identity check failed for ${blocked.map((a) => a.displayName).join(', ')}. These apps are ignored. Check the installed apps before linking them again.`}
        </Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { gap: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64 },
});

import { useState } from 'react';
import { Linking, StyleSheet, Switch, View } from 'react-native';

import type { NotificationOutcome } from '../../../modules/kharcha-sms-parser';
import { shortDate } from '../../domain/time';
import { NOTIFICATION_STATE_LABEL } from '../../permissions/notificationAccess';
import { useNotificationTracking } from '../../state/NotificationProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Fact } from '../../ui/Facts';
import { ProviderMark } from '../../ui/ProviderMark';
import { Rule } from '../../ui/Rule';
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

/**
 * Notification tracking controls for the Automatic tracking screen: the
 * switch, Android notification access, and which supported apps to read.
 * Every app is off until the user turns it on.
 */
export function NotificationPanel({ reviewCount, expanded = true }: { reviewCount: number; expanded?: boolean }) {
  const { palette } = useTheme();
  const snack = useSnack();
  const n = useNotificationTracking();
  const [dateReference] = useState(Date.now);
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
  const mine = s.apps.filter((a) => a.allowed ?? a.selected);
  const reading = mine.filter((a) => a.installed);
  const missing = mine.filter((a) => !a.installed);

  return (
    <View style={styles.block}>
      {(!s.accessGranted || !s.trackingEnabled) && (
        <Txt variant="caption" tone="inkSoft">
          Android grants access to all notifications. Kharcha encrypts eligible alert text from linked financial apps on this phone. OTPs are filtered out.
        </Txt>
      )}

      <View style={styles.switchRow}>
        <View style={styles.flex}>
          <Txt variant="body">App notifications</Txt>
          <Txt variant="caption" tone="inkMuted">
            {NOTIFICATION_STATE_LABEL[state.kind]}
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

      {s.trackingEnabled && !s.accessGranted ? (
        <>
          <Txt variant="caption" tone="review">
            Notification access is not granted, or was removed. Kharcha reads nothing until you allow it in Android settings.
          </Txt>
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
            Android granted access but unbound the listener (common after reboot, app update, or Xiaomi/HyperOS battery killing). Kharcha reconnects automatically when you open it. If it keeps dropping, set Kharcha battery to Unrestricted and allow Autostart in phone settings.
          </Txt>
          <Button label="Reconnect now" kind="secondary" onPress={() => void n.setTracking(true).catch(() => snack('Could not reconnect. Check notification access.'))} />
          <Button label="Battery settings" kind="quiet" onPress={() => void Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS').catch(() => Linking.openSettings()).catch(() => snack('Open Android battery settings and set Kharcha to Unrestricted.'))} />
        </>
      ) : null}
      {s.accessGranted && !s.trackingEnabled ? (
        <Txt variant="caption" tone="inkMuted">
          Kharcha still has notification access in Android settings but reads nothing while tracking is off. You can remove the access there.
        </Txt>
      ) : null}

      {expanded && <>
      <Rule />
      <Txt variant="bodyStrong">Apps</Txt>
      {mine.length === 0 ? (
        <Txt variant="body" tone="inkSoft" testID="notif-no-account-apps">
          None of your accounts has a supported app. Add a Global IME, Laxmi Sunrise, eSewa or Khalti account to read its app’s notifications.
        </Txt>
      ) : (
        reading.map((a) => (
          <View key={a.packageName} style={styles.app} testID={`notif-app-${a.providerId}`}>
            <ProviderMark id={a.providerId} />
            <View style={styles.flex}>
              <Txt variant="body">{a.displayName}</Txt>
              <Txt variant="caption" tone="inkMuted">
                {a.packageName}
              </Txt>
              <Txt variant="caption" tone={a.signerMatches === false || !a.selected ? 'danger' : 'inkMuted'}>
                {[
                  a.selected && a.signerMatches !== false ? 'Linked to your account' : 'Identity check failed. Ignored',
                  a.selected && a.signerMatches ? (a.identity === 'signature_pinned' ? 'publisher certificate verified' : 'signer pinned on this phone') : null,
                  a.signerMatches === false ? 'signer changed since it was pinned: ignored until you remove and re-add the account' : null,
                  a.formatVerified ? 'notification format verified' : 'format not verified: entries stay provisional',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Txt>
            </View>
          </View>
        ))
      )}
      {missing.length ? (
        <Txt variant="caption" tone="inkMuted">
          {`Not installed: ${missing.map((a) => a.displayName).join(', ')}`}
        </Txt>
      ) : null}

      <Rule />
      <Fact
        term="Last financial notification"
        value={s.lastProcessedAt ? shortDate(s.lastProcessedAt, dateReference) : 'None yet'}
      />
      {s.lastOutcome ? <Fact term="Last result" value={OUTCOME_LABEL[s.lastOutcome] ?? s.lastOutcome} /> : null}
      <Fact term="Processed" value={String(s.counts.processed ?? 0)} mono />
      <Fact term="Unsupported format" value={String(s.counts.unsupported_format ?? 0)} mono />
      {reviewCount > 0 ? <Fact term="Need review" value={String(reviewCount)} mono /> : null}
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { gap: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64 },
  app: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs },
});

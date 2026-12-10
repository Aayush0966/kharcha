import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import type { NativeNotificationApp, NotificationOutcome } from '../../../modules/kharcha-sms-parser';
import { shortDate } from '../../domain/time';
import { NOTIFICATION_STATE_LABEL } from '../../permissions/notificationAccess';
import { useNotificationTracking } from '../../state/NotificationProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Fact } from '../../ui/Facts';
import { Rule } from '../../ui/Rule';
import { useSnack } from '../../ui/Snackbar';
import { Txt } from '../../ui/Text';

const OUTCOME_LABEL: Record<NotificationOutcome, string> = {
  processed: 'Financial notification processed',
  duplicate: 'Repeat of one already recorded',
  ignored: 'Not a completed payment (skipped, not kept)',
  unsupported_format: 'Unsupported notification format (skipped, not kept)',
  redacted: 'Notification text was hidden or empty',
  rejected_source: 'App could not be verified (skipped, not read)',
};

/**
 * Notification tracking controls for the Automatic tracking screen: the
 * switch, Android notification access, and which supported apps to read.
 * Every app is off until the user turns it on.
 */
export function NotificationPanel({ reviewCount }: { reviewCount: number }) {
  const { palette } = useTheme();
  const snack = useSnack();
  const n = useNotificationTracking();
  const [dateReference] = useState(Date.now);
  const s = n.status;
  const state = n.state;

  if (state.kind === 'unavailable' || !s) {
    return (
      <Txt variant="body" tone="inkSoft">
        This build cannot read app notifications (it needs the Kharcha development or release build, not Expo Go).
      </Txt>
    );
  }

  const toggle = async (on: boolean) => {
    try {
      await n.setTracking(on);
      if (on && !s.accessGranted) {
        snack('Now allow notification access for Kharcha');
        await n.openAccessSettings();
      } else {
        snack(on ? 'Notification tracking is on' : 'Tracking off. Everything already recorded stays.');
      }
    } catch (e) {
      snack(e instanceof Error ? e.message : 'Could not change notification tracking');
    }
  };

  const select = async (app: NativeNotificationApp, on: boolean) => {
    try {
      const ok = await n.setAppSelected(app.packageName, on);
      if (!ok) snack(`${app.displayName} is not installed, or its identity could not be checked`);
    } catch (e) {
      snack(e instanceof Error ? e.message : 'Could not change the app selection');
    }
  };

  const installed = s.apps.filter((a) => a.installed || a.selected);
  const missing = s.apps.filter((a) => !a.installed && !a.selected);

  return (
    <View style={styles.block}>
      <Txt variant="body" tone="inkSoft">
        Android gives a notification reader access to every app’s notifications; it cannot be limited to chosen apps. Kharcha ignores, without reading, everything except the bank and wallet apps you switch on below, and from those it keeps only payment fields. Notification text, OTPs and other apps’ notifications are never stored.
      </Txt>

      <View style={styles.switchRow}>
        <View style={styles.flex}>
          <Txt variant="body">Track app notifications</Txt>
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
          <View style={styles.actions}>
            <Button label="Open notification access" icon="shield" onPress={() => void n.openAccessSettings()} testID="notif-open-access" />
          </View>
        </>
      ) : null}
      {state.kind === 'disconnected' ? (
        <Txt variant="caption" tone="review">
          Access is granted but Android has not connected Kharcha’s listener. It usually reconnects on its own; turning tracking off and on again also helps. Notifications posted while disconnected cannot be recovered once dismissed.
        </Txt>
      ) : null}
      {s.accessGranted && !s.trackingEnabled ? (
        <Txt variant="caption" tone="inkMuted">
          Kharcha still has notification access in Android settings but reads nothing while tracking is off. You can remove the access there.
        </Txt>
      ) : null}

      <Rule />
      <Txt variant="bodyStrong">Apps</Txt>
      {installed.length === 0 ? (
        <Txt variant="body" tone="inkSoft">
          None of the supported apps (Global IME Smart Plus, eSewa, Khalti) is installed on this phone.
        </Txt>
      ) : (
        installed.map((a) => (
          <View key={a.packageName} style={styles.app}>
            <View style={styles.flex}>
              <Txt variant="body">{a.displayName}</Txt>
              <Txt variant="caption" tone="inkMuted">
                {a.packageName}
              </Txt>
              <Txt variant="caption" tone={a.signerMatches === false ? 'danger' : 'inkMuted'}>
                {[
                  a.identity === 'signature_pinned' ? 'Publisher certificate verified' : 'Store package name; signer pinned on this phone when you turn it on',
                  a.signerMatches === false ? 'signer changed since you turned it on: ignored until you turn it off and on' : null,
                  a.formatVerified ? 'notification format verified' : 'format not verified: entries stay provisional',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Txt>
            </View>
            <Switch
              value={a.selected}
              disabled={!a.installed && !a.selected}
              onValueChange={(v) => void select(a, v)}
              accessibilityLabel={`Read ${a.displayName} notifications`}
              trackColor={{ true: palette.accent, false: palette.ruleStrong }}
              thumbColor={palette.raised}
              testID={`notif-app-${a.providerId}`}
            />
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
      <Txt variant="caption" tone="inkMuted">
        Only notifications that are posted while tracking is on and Kharcha is connected can be read. Kharcha cannot recover notifications that were never shown, were dismissed earlier, or that Android hid.
      </Txt>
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

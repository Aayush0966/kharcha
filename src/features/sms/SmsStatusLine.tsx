import { router } from 'expo-router';
import { StyleSheet } from 'react-native';

import { useCaptureHealth } from '../CaptureHealth';
import { useNotificationTracking } from '../../state/NotificationProvider';
import { useSms } from '../../state/SmsProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Icon } from '../../ui/Icon';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';

/**
 * One line on Overview about message coverage. Lives in its own component so
 * import progress re-renders only this line, not the whole Overview.
 */
export function SmsStatusLine({ smsCount, manualOnly }: { smsCount: number; manualOnly: boolean }) {
  const { palette } = useTheme();
  const { available, tracking, importState, syncing, pausedByRevocation } = useSms();
  const { health, attention } = useCaptureHealth();
  const notifications = useNotificationTracking();
  const active = notifications.state.kind === 'active';
  let text: string;
  if (!available) text = 'Automatic tracking is unavailable in this build.';
  else if (notifications.sourceError) text = notifications.sourceError;
  else if (pausedByRevocation) text = 'Message tracking paused: SMS permission was removed in Android settings.';
  else if (importState?.state === 'running') text = `Reading past messages… ${importState.scanned} of ${importState.total} checked.`;
  else if (syncing) text = 'Recording new messages…';
  else if (tracking || active) {
    const source = tracking && active ? 'SMS and notification tracking' : active ? 'Notification tracking' : 'SMS tracking';
    text = `${source} on · ${smsCount} recorded from alerts in this period`;
  } else if (notifications.status?.trackingEnabled) text = 'Notification tracking needs attention. Check access and linked apps.';
  else text = manualOnly ? 'Set up automatic tracking for bank and wallet payments.' : 'Automatic tracking is off.';
  if (attention) text = 'Alert recovery needs attention.';
  else if (health?.review) text = health.review + ' alerts need review.';
  const alert = attention || pausedByRevocation || !!notifications.sourceError ||
    (!!notifications.status?.trackingEnabled && !active);
  const label = alert ? 'Check tracking'
    : health?.review ? health.review + ' unmatched'
    : importState?.state === 'running' ? 'Scanning SMS…'
    : syncing ? 'Recording…'
    : tracking && active ? 'Tracking active'
    : active ? 'Notifications on' : tracking ? 'SMS on' : 'Tracking off';
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityHint={!alert && health?.review ? 'Opens Review' : 'Opens bank message settings'}
      onPress={() => router.push(!alert && health?.review ? '/review' : '/messages')}
      pressTint
      pressScale={1}
      style={styles.row}
      testID="sms-status"
    >
      <Icon name="track" size={18} color={alert ? palette.review : palette.accent} />
      <Txt variant="caption" tone={alert ? 'review' : 'accent'} style={styles.flex}>
        {label}
      </Txt>
    </Tap>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  flex: { flex: 1 },
});

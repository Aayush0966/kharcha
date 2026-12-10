import { router } from 'expo-router';
import { StyleSheet } from 'react-native';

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
  let text: string;
  if (!available) text = manualOnly ? 'Everything here was entered by hand. This build cannot read messages.' : '';
  else if (pausedByRevocation) text = 'Message tracking paused: SMS permission was removed in Android settings.';
  else if (importState?.state === 'running') text = `Reading past messages… ${importState.scanned} of ${importState.total} checked.`;
  else if (syncing) text = 'Recording new messages…';
  else if (tracking) text = smsCount ? `${smsCount} recorded from bank and wallet messages this month.` : 'Watching for bank and wallet alerts. None this month yet.';
  else text = manualOnly ? 'Everything here was entered by hand. Turn on message tracking in Settings to record payments automatically.' : 'Message tracking is off.';
  if (!text) return null;
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityHint="Opens bank message settings"
      onPress={() => router.push('/messages')}
      pressTint
      pressScale={1}
      style={styles.row}
      testID="sms-status"
    >
      <Icon name="sms" size={18} color={pausedByRevocation ? palette.review : palette.inkMuted} />
      <Txt variant="caption" tone={pausedByRevocation ? 'review' : 'inkMuted'} style={styles.flex}>
        {text}
      </Txt>
    </Tap>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm, paddingVertical: space.xs },
  flex: { flex: 1 },
});

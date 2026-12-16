import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, Share, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { APP_EVENTS, clearAppLog, readAppLog, type Code } from '../diagnostics/appLog';
import { OUTCOME_LABEL } from '../features/notifications/NotificationPanel';
import { OUTCOME } from '../features/sms/SmsDiagnosticsPanel';
import { getNativeNotificationStatus, getNativeSmsDiagnostics } from '../parser/native';
import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { Rule } from '../ui/Rule';
import { Screen, TopBar } from '../ui/Screen';
import { Txt } from '../ui/Text';

type Row = { at: number; title: string; group: string };
const filters = ['All', 'Issues', 'Saved', 'Matched', 'Review', 'Scans', 'System'];
function groupFor(code: Code) {
  if (/failed|rejected|removed/.test(code)) return 'Issues';
  if (code.endsWith('_linked')) return 'Saved';
  if (/duplicate|matched|replay/.test(code)) return 'Matched';
  if (code.endsWith('_unresolved_account')) return 'Review';
  return code.includes('scan') ? 'Scans' : 'System';
}

async function history(): Promise<Row[]> {
  const [saved, sms, app] = await Promise.all([
    readAppLog(), getNativeSmsDiagnostics().catch(() => null), getNativeNotificationStatus().catch(() => null),
  ]);
  const rows = saved.map(({ at, code }) => ({ at, title: APP_EVENTS[code], group: groupFor(code) } as Row));
  // These are snapshots, not proof that the ledger write succeeded.
  if (sms?.liveAt && sms.live && sms.live !== 'queued') {
    rows.push({ at: sms.liveAt, title: 'SMS · ' + OUTCOME[sms.live],
      group: ['failed', 'unrecognized'].includes(sms.live) ? 'Issues' : 'System' });
  }
  if (app?.lastProcessedAt && app.lastOutcome && app.lastOutcome !== 'processed') {
    const kind = app.lastOutcome;
    rows.push({ at: app.lastProcessedAt, title: 'Notification · ' + OUTCOME_LABEL[kind],
      group: kind === 'duplicate' ? 'Matched' : kind === 'ignored' ? 'System' : 'Issues' });
  }
  return rows.sort((a,b) => b.at - a.at);
}

export default function EventsScreen() {
  const { palette } = useTheme();
  const motion = useMotion();
  const [filter, setFilter] = useState('All');
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let live = true;
    void history().then(result => {
      if (live) { setRows(result); setError(''); }
    }).catch(() => { if (live) setError('Could not read events.'); });
    return () => { live = false; };
  }, [revision]);

  const visible = rows.filter(row => filter === 'All' || row.group === filter);
  const share = () => {
    const message = visible.map(r => new Date(r.at).toISOString() + '  ' + r.title).join('\n');
    void Share.share({ message }).catch(() => setError('Could not share events.'));
  };
  const clear = () => Alert.alert('Clear saved events?', 'Latest Android source status will still be shown. Payments stay on this device.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Clear', style: 'destructive', onPress: () => {
      void clearAppLog().then(() => setRevision(n => n+1)).catch(() => setError('Could not clear events.'));
    } },
  ]);

  return (
    <Screen header={<TopBar title="Event log" trailing={<Button kind="quiet" icon="rotate" label="Refresh" onPress={() => setRevision(n => n+1)} />} />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {filters.map(label => <Chip key={label} label={label} selected={filter === label} onPress={() => setFilter(label)} />)}
      </ScrollView>
      {filter === 'Issues' && <Button label="Check tracking" icon="track" kind="secondary" onPress={() => router.push('/messages')} />}
      {filter === 'Review' && <Button label="Open review" icon="review" kind="secondary" onPress={() => router.push('/review')} />}
      {!!error && <Txt tone="review">{error}</Txt>}
      {!visible.length && !error && <Txt tone="inkMuted">No events here yet.</Txt>}
      {visible.map((row, i) => {
        const issue = row.group === 'Issues';
        return (
          <Animated.View key={row.at + ':' + row.title + ':' + i} entering={i < 6 ? motion.rise(i) : undefined}>
            <View style={styles.row}>
              <View style={[styles.icon, { backgroundColor: issue ? palette.reviewTint : palette.accentTint }]}>
                <Icon name={issue ? 'warning' : row.group === 'Saved' ? 'check' : row.group === 'Matched' ? 'link' : row.group === 'Review' ? 'review' : 'track'}
                  size={18} color={issue ? palette.review : palette.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong">{row.title}</Txt>
                <Txt variant="caption" tone="inkMuted">{new Date(row.at).toLocaleString()}</Txt>
              </View>
            </View>
            <Rule />
          </Animated.View>
        );
      })}
      <View style={styles.actions}>
        <Button kind="quiet" label="Share filtered events" disabled={!visible.length} onPress={share} />
        <Button kind="quiet" label="Clear saved events" onPress={clear} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { gap: space.sm, paddingVertical: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  icon: { height: 36, width: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: space.md },
});

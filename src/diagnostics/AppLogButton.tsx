import { useState } from 'react';
import { Modal, Share, View } from 'react-native';

import { space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { Rule } from '../ui/Rule';
import { Screen, TopBar } from '../ui/Screen';
import { Txt } from '../ui/Text';
import { APP_EVENTS, clearAppLog, readAppLog } from './appLog';

export function AppLogButton() {
  const [visible, setVisible] = useState(false);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof readAppLog>>>([]);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = async (clear = false) => {
    setBusy(true);
    setProblem('');
    try {
      if (clear) await clearAppLog();
      setRows(await readAppLog());
    } catch {
      setRows([]);
      setProblem(clear ? 'Could not clear the app log.' : 'Could not read the app log.');
    } finally {
      setBusy(false);
    }
  };
  const share = async () => {
    try {
      const message = ['Kharcha app log', ...rows.map(({ at, code }) => new Date(at).toISOString() + '  ' + APP_EVENTS[code])].join('\n');
      await Share.share({ message });
    } catch {
      setProblem('Could not open the share sheet.');
    }
  };
  const close = () => setVisible(false);
  return (
    <>
      <Button kind="quiet" label="App diagnostics" onPress={() => { setVisible(true); void refresh(); }} />
      <Modal visible={visible} animationType="none" onRequestClose={close}>
        <Screen header={<TopBar title="App diagnostics" onBack={close} />}>
          <Txt variant="body">Recent app events</Txt>
          <Txt variant="caption" tone="inkMuted">Up to 80 startup, storage, import and tracking events. No transaction details or raw messages. Nothing is sent unless you share it.</Txt>
          <View style={{ gap: space.xs, marginVertical: space.md }}>
            <Button kind="secondary" label="Refresh log" disabled={busy} onPress={() => void refresh()} />
            <Button kind="quiet" label="Share app log" disabled={busy || !rows.length} onPress={() => void share()} />
            <Button kind="quiet" label="Clear app log" disabled={busy || !rows.length} onPress={() => void refresh(true)} />
          </View>
          {problem ? <Txt variant="body">{problem}</Txt> : null}
          {!busy && !problem && !rows.length ? <Txt tone="inkMuted">No events recorded yet.</Txt> : null}
          {rows.map(({ at, code }, i) => (
            <View key={at + ':' + code + ':' + i} style={{ gap: space.xs, paddingVertical: space.xs }}>
              <Txt variant="body">{APP_EVENTS[code]}</Txt>
              <Txt variant="meta" tone="inkMuted">{new Date(at).toLocaleString()}</Txt>
              <Rule />
            </View>
          ))}
        </Screen>
      </Modal>
    </>
  );
}

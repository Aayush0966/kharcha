import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, AppState, Linking, View } from 'react-native';
import Animated from 'react-native-reanimated';

import Native from '../../modules/kharcha-sms-parser';
import { onNativeListenerState, onNativePending } from '../parser/native';
import { useMotion } from '../theme/motion';
import { space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { useSnack } from '../ui/Snackbar';
import { Txt } from '../ui/Text';

type Health = Awaited<ReturnType<NonNullable<NonNullable<typeof Native>['captureHealth']>>>;

// Only counters cross this boundary. Read an unmatched alert on a tap in Review.
export function useCaptureHealth() {
  const [health, setHealth] = useState<Health | null>(null);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (!Native?.captureHealth) return;
    let live = true;
    let request = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      const id = ++request;
      timer = setTimeout(async () => {
        try {
          const next = await Native?.captureHealth?.();
          if (live && id === request && next) {
            setHealth(next);
            setOffline(false);
          }
        } catch {
          if (live && id === request) setOffline(true);
        }
      }, 160);
    };
    refresh();
    const listener = onNativeListenerState(refresh);
    const pending = onNativePending(refresh);
    const active = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => {
      live = false;
      clearTimeout(timer);
      listener();
      pending();
      active.remove();
    };
  }, []);
  return { health, offline, attention: offline || !!health?.failed || !!health?.damaged || !!health?.lastFailure };
}

export function CaptureStatus({ expanded }: { expanded: boolean }) {
  const { health, offline } = useCaptureHealth();
  const snack = useSnack();
  const motion = useMotion();
  if (offline) return <Txt tone="review">Can’t read the local alert archive. Reopen Kharcha to retry.</Txt>;
  if (!health) return null;
  const h = health;
  return (
    <View style={{ gap: space.xs }}>
      {h.failed && <Txt tone="review">Missed-alert recovery could not run. Usually SMS permission was removed or the phone stopped Kharcha in the background. Tap Check for missed alerts; if it stays, allow SMS access and set battery to Unrestricted.</Txt>}
      {h.damaged > 0 && <Txt tone="review">{h.damaged} unreadable alerts. Compare your statement.</Txt>}
      {h.lastFailure > 0 && (
        <>
          <Txt variant="caption" tone="review">Last capture error · {new Date(h.lastFailure).toLocaleString()}. Check your statement for gaps.</Txt>
          <Button kind="quiet" label="Dismiss warning" onPress={() => void Native?.dismissCaptureWarning?.(h.lastFailure).catch(() => snack('Could not dismiss warning.'))} />
        </>
      )}
      {h.review > 0 && <Button kind="secondary" icon="review" label={`Pending alerts in Activity (${h.review})`} onPress={() => router.push('/activity')} />}
      {h.scanning && <Txt variant="caption" tone="accent">Checking for missed alerts…</Txt>}
      {expanded && (
        <Animated.View entering={motion.rise()} style={{ gap: space.sm }}>
          <Txt variant="caption" tone="inkSoft">{h.archived} processed · {h.pending} waiting to save · {h.review} unmatched</Txt>
          <Txt variant="caption" tone="inkSoft">{h.scheduled ? 'Background checks scheduled' : 'Background checks off'}
            {h.lastScan > 0 ? ' · Last SMS check ' + new Date(h.lastScan).toLocaleString() : ''}</Txt>
          {(h.scheduled || h.failed) && <Button kind="secondary" label="Check for missed alerts" disabled={h.scanning}
            onPress={() => void Native?.recoverNow?.().catch(() => snack('Could not start recovery.'))} />}
          {h.batteryOptimized && h.scheduled && <Button kind="quiet" label="Battery optimization settings"
            onPress={() => void Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS')
              .catch(() => Linking.openSettings()).catch(() => snack('Open Android battery settings.'))} />}
        </Animated.View>
      )}
    </View>
  );
}

export function AlertReview({ count }: { count: number }) {
  const snack = useSnack();
  const motion = useMotion();
  const open = async () => {
    try {
      const item = await Native?.nextCaptureReview?.();
      if (!item) return snack('No pending alert available.');
      Alert.alert(item.source, new Date(item.at).toLocaleString() + '\n\n' + item.body, [
        { text: 'Later', style: 'cancel' },
        { text: 'Add manually', onPress: () => router.push('/add') },
        { text: 'Mark reviewed', onPress: () => void Native?.resolveCapture?.(item.id).catch(() => snack('Could not mark reviewed.')) },
      ]);
    } catch {
      snack('Could not read this alert.');
    }
  };
  return (
    <Animated.View entering={motion.rise()} style={{ gap: space.sm }}>
      <Txt variant="label" tone="review">{count} pending {count === 1 ? 'alert' : 'alerts'} to check</Txt>
      <Txt variant="caption" tone="inkSoft">Kharcha could not match {count === 1 ? 'this alert' : 'these alerts'} to an account, so {count === 1 ? 'it is' : 'they are'} not in your balance yet. Open it here, then add it or mark it reviewed.</Txt>
      <Button kind="secondary" label="Show pending alert" onPress={() => void open()} />
    </Animated.View>
  );
}

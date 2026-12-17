import { router } from 'expo-router';
import { Button } from '../ui/Button';

export function AppLogButton() {
  return <Button kind="quiet" icon="activity" label="Event log" onPress={() => router.push('/events')} />;
}

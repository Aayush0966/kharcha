import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';

import KharchaSmsParser from '../../modules/kharcha-sms-parser';
import { useTheme } from '../theme/ThemeProvider';
import { Icon } from './Icon';

const cache = new Map<string, Promise<string | null>>();

function lookup(id: string) {
  const existing = cache.get(id);
  if (existing) return existing;
  const task = KharchaSmsParser?.providerIcon?.(id)?.catch(() => null) ?? Promise.resolve(null);
  cache.set(id, task);
  void task.then((uri) => { if (!uri) cache.delete(id); });
  return task;
}

export function ProviderMark({ id, size = 30 }: { id: string | null; size?: number }) {
  const { palette } = useTheme();
  const [icon, setIcon] = useState<{ id: string; uri: string } | null>(null);
  useEffect(() => {
    let live = true;
    if (id) void lookup(id).then((uri) => { if (uri && live) setIcon({ id, uri }); });
    return () => { live = false; };
  }, [id]);
  const shape = { width: size, height: size, borderRadius: size * 0.32 };
  return icon && icon.id === id ? (
    <Image source={{ uri: icon.uri }} style={shape} accessible={false} onError={() => setIcon(null)} />
  ) : (
    <View style={{ ...shape, backgroundColor: palette.accentTint, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="accounts" color={palette.accent} size={size * 0.62} />
    </View>
  );
}

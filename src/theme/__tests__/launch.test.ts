import type { ExpoConfig } from 'expo/config';

import { variantOf } from '../themes';
import { palettes } from '../tokens';

function loadConfig(variant?: string): ExpoConfig {
  let config: ExpoConfig | undefined;
  const previous = process.env.APP_VARIANT;
  if (variant) process.env.APP_VARIANT = variant;
  else delete process.env.APP_VARIANT;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const make = require('../../../app.config').default as (c: { config: Partial<ExpoConfig> }) => ExpoConfig;
    config = make({ config: {} });
  });
  if (previous === undefined) delete process.env.APP_VARIANT;
  else process.env.APP_VARIANT = previous;
  return config!;
}

function splash(config: ExpoConfig) {
  const entry = config.plugins!.find((p) => Array.isArray(p) && p[0] === 'expo-splash-screen') as [string, Record<string, unknown>];
  return entry[1] as { backgroundColor: string; imageWidth: number; dark: { backgroundColor: string; image: string } };
}

test('the native launch screen uses the app paper in light and in dark', () => {
  const s = splash(loadConfig());
  expect(s.backgroundColor).toBe(palettes[variantOf('kharcha', 'light')].paper);
  expect(s.dark.backgroundColor).toBe(palettes[variantOf('kharcha', 'dark')].paper);
  expect(s.dark.image).toBe('./assets/kharcha-launch-mark.png');
  // src/app/_layout.tsx draws the mark at this size to take over without a jump.
  expect(s.imageWidth).toBe(164);
});

test('production stays offline', () => {
  expect(loadConfig('production').android?.blockedPermissions).toContain('android.permission.INTERNET');
});

import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * KHARCHA app config.
 *
 * Privacy posture (see docs/PRIVACY.md):
 * - Phase 3 declares READ_SMS (history import) and RECEIVE_SMS (new alerts)
 *   through `plugins/withSmsIntake.js`. Nothing is requested at install: the
 *   app shows its own disclosure first, then Android's prompt. SEND_SMS,
 *   MMS/WAP push, contacts and phone state stay blocked so that no dependency
 *   can add them through manifest merging. Kharcha never becomes the default
 *   SMS app.
 * - Google Play restricts SMS permissions. Distribution there needs an
 *   approved Permissions Declaration ("SMS-based money management"); that is a
 *   separate step from this build and is not implied by it.
 * - Android Auto Backup is off: the database is encrypted with a key that lives
 *   in the Android Keystore and never leaves the device, so a backed-up copy
 *   would be unreadable anyway, and financial data must not go to cloud backup.
 * - Production builds (APP_VARIANT=production) also block INTERNET. The app is
 *   offline-only; development builds keep INTERNET for Metro and the dev client.
 */

const IS_PRODUCTION = process.env.APP_VARIANT === 'production';

/** Launch screen backgrounds: the Kharcha theme's paper (tokens.ts `day` and `night`). A test keeps them equal. */
export const SPLASH_LIGHT = '#FAF9F3';
export const SPLASH_DARK = '#101E19';

/** SMS-group permissions Kharcha does not need. READ_SMS/RECEIVE_SMS come from withSmsIntake. */
const SMS_PERMISSIONS_NOT_NEEDED = [
  'android.permission.RECEIVE_MMS',
  'android.permission.RECEIVE_WAP_PUSH',
  'android.permission.SEND_SMS',
  'android.permission.WRITE_SMS',
];

const NEVER_NEEDED = [
  'android.permission.READ_CONTACTS',
  'android.permission.READ_CALL_LOG',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.RECORD_AUDIO',
  'android.permission.CAMERA',
  'android.permission.SYSTEM_ALERT_WINDOW',
];

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: IS_PRODUCTION ? 'Kharcha' : 'Kharcha (dev)',
  slug: 'kharcha',
  scheme: 'kharcha',
  version: '0.1.12',
  orientation: 'portrait',
  icon: './assets/kharcha-launcher.png',
  // Light and dark both exist; the native launch screen follows the system (or, from
  // Android 12, the choice saved in the app: modules/kharcha-appearance).
  userInterfaceStyle: 'automatic',
  platforms: ['android'],
  android: {
    package: IS_PRODUCTION ? 'np.kharcha.app' : 'np.kharcha.app.dev',
    versionCode: 14,
    allowBackup: false,
    adaptiveIcon: {
      backgroundColor: '#FEF7E8',
      foregroundImage: './assets/kharcha-adaptive.png',
      monochromeImage: './assets/kharcha-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // Requested only from the optional Detect SIMs step.
    permissions: ['android.permission.READ_PHONE_STATE', 'android.permission.READ_PHONE_NUMBERS'],
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      ...SMS_PERMISSIONS_NOT_NEEDED,
      ...NEVER_NEEDED,
      ...(IS_PRODUCTION ? ['android.permission.INTERNET'] : []),
    ],
  },
  plugins: [
    'expo-router',
    // The native K fades over the first screen. Match the day and night paper colours.
    ['expo-splash-screen', {
      backgroundColor: SPLASH_LIGHT,
      image: './assets/kharcha-launch-mark.png',
      imageWidth: 164,
      resizeMode: 'contain',
      dark: { backgroundColor: SPLASH_DARK, image: './assets/kharcha-launch-mark.png' },
    }],
    ['expo-sqlite', { useSQLCipher: true }],
    // Backup is disabled entirely (allowBackup: false), so SecureStore's own
    // backup-exclusion rules are not needed.
    ['expo-secure-store', { configureAndroidBackup: false }],
    './plugins/withSmsIntake',
    // Share a transaction receipt PDF/text from eSewa or Khalti into Kharcha.
    './plugins/withShareReceipt',
  ],
  experiments: {
    typedRoutes: true,
  },
});

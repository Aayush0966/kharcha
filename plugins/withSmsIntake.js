/**
 * Phase 3: declares the two SMS permissions Kharcha uses.
 *
 * - READ_SMS: user-started import of past financial messages.
 * - RECEIVE_SMS: new financial alerts, handled by the module's SmsReceiver.
 *
 * Both are runtime permissions; the app asks only after its own disclosure
 * (docs/SMS_PRIVACY_RULES.md). SEND_SMS and the rest of the SMS group stay in
 * `blockedPermissions` in app.config.ts. The receiver itself is declared in
 * modules/kharcha-sms-parser/android/src/main/AndroidManifest.xml.
 */
const { withAndroidManifest } = require('expo/config-plugins');

const SMS_PERMISSIONS = ['android.permission.READ_SMS', 'android.permission.RECEIVE_SMS'];

/** Pure manifest transform, exported for tests. Idempotent. */
function addSmsPermissions(manifest) {
  const root = manifest.manifest;
  root['uses-permission'] = root['uses-permission'] ?? [];
  for (const name of SMS_PERMISSIONS) {
    const entry = root['uses-permission'].find((p) => p.$ && p.$['android:name'] === name);
    if (entry) {
      // Prebuilding over a Phase 2 tree can leave a manifest merger removal marker.
      if (entry.$['tools:node'] === 'remove') delete entry.$['tools:node'];
    } else root['uses-permission'].push({ $: { 'android:name': name } });
  }
  return manifest;
}

function withSmsIntake(config) {
  return withAndroidManifest(config, (cfg) => {
    cfg.modResults = addSmsPermissions(cfg.modResults);
    return cfg;
  });
}

module.exports = withSmsIntake;
module.exports.addSmsPermissions = addSmsPermissions;
module.exports.SMS_PERMISSIONS = SMS_PERMISSIONS;

/**
 * Share-receipt import: lets eSewa/Khalti (or any app) share a transaction
 * receipt PDF, screenshot or plain text straight into Kharcha.
 *
 * Adds ACTION_SEND / ACTION_SEND_MULTIPLE intent filters for
 * application/pdf, image/* and text/plain to the main activity. No permission is
 * involved: Android grants read access to the shared URI with the intent.
 * The native side (modules/kharcha-pdf-text) copies the shared file into
 * the app cache and hands it to JavaScript for the review screen.
 *
 * Screenshots are read by ML Kit with its model inside the APK. That library
 * also ships a usage reporter. Kharcha has no internet permission, so it could
 * never send anything, but its upload service is removed as well.
 */
const { withAndroidManifest } = require('expo/config-plugins');

const SHARE_FILTERS = ['android.intent.action.SEND', 'android.intent.action.SEND_MULTIPLE'].flatMap((action) =>
  ['application/pdf', 'image/*', 'text/plain'].map((mimeType) => [action, mimeType]));

const USAGE_REPORTER = 'com.google.android.datatransport.runtime.backends.TransportBackendDiscovery';

function filterFor(action, mimeType) {
  return {
    action: [{ $: { 'android:name': action } }],
    category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
    data: [{ $: { 'android:mimeType': mimeType } }],
  };
}

function hasFilter(activity, action, mimeType) {
  return (activity['intent-filter'] ?? []).some(
    (f) =>
      (f.action ?? []).some((a) => a.$ && a.$['android:name'] === action) &&
      (f.data ?? []).some((d) => d.$ && d.$['android:mimeType'] === mimeType),
  );
}

/** Pure manifest transform, exported for tests. Idempotent. */
function addShareIntentFilters(manifest) {
  const application = manifest.manifest.application?.[0];
  const activities = application?.activity ?? [];
  const main =
    activities.find((a) =>
      (a['intent-filter'] ?? []).some((f) =>
        (f.action ?? []).some((x) => x.$ && x.$['android:name'] === 'android.intent.action.MAIN'),
      ),
    ) ?? activities[0];
  if (!main) return manifest;
  // One task: sharing into a running Kharcha delivers onNewIntent to the
  // existing activity instead of stacking a second copy of the app.
  main.$ = main.$ ?? {};
  if (!main.$['android:launchMode']) main.$['android:launchMode'] = 'singleTask';
  main['intent-filter'] = main['intent-filter'] ?? [];
  for (const [action, mimeType] of SHARE_FILTERS) {
    if (!hasFilter(main, action, mimeType)) main['intent-filter'].push(filterFor(action, mimeType));
  }
  return manifest;
}

/** Pure manifest transform, exported for tests. Idempotent. */
function removeUsageReporter(manifest) {
  const application = manifest.manifest.application?.[0];
  if (!application) return manifest;
  manifest.manifest.$ = { ...manifest.manifest.$, 'xmlns:tools': 'http://schemas.android.com/tools' };
  application.service = [
    ...(application.service ?? []).filter((s) => s.$['android:name'] !== USAGE_REPORTER),
    { $: { 'android:name': USAGE_REPORTER, 'tools:node': 'remove' } },
  ];
  return manifest;
}

function withShareReceipt(config) {
  return withAndroidManifest(config, (cfg) => {
    cfg.modResults = removeUsageReporter(addShareIntentFilters(cfg.modResults));
    return cfg;
  });
}

module.exports = withShareReceipt;
module.exports.addShareIntentFilters = addShareIntentFilters;
module.exports.removeUsageReporter = removeUsageReporter;

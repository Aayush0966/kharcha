// eslint-disable-next-line @typescript-eslint/no-require-imports
const { addShareIntentFilters, removeUsageReporter } = require('../withShareReceipt');

function manifest() {
  return {
    manifest: {
      application: [
        {
          activity: [
            {
              $: { 'android:name': '.MainActivity' },
              'intent-filter': [
                {
                  action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
                  category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
                },
              ],
            },
          ],
        },
      ],
    },
  };
}

test('adds SEND and SEND_MULTIPLE filters for PDF, images and text, idempotently', () => {
  const once = addShareIntentFilters(manifest());
  const twice = addShareIntentFilters(JSON.parse(JSON.stringify(once)));
  expect(twice).toEqual(once);

  const activity = once.manifest.application[0].activity[0];
  const filters = activity['intent-filter'].map((f: never) => [
    (f as { action: { $: Record<string, string> }[] }).action[0]!.$['android:name'],
    (f as { data?: { $: Record<string, string> }[] }).data?.[0]?.$['android:mimeType'] ?? null,
  ]);
  expect(filters).toContainEqual(['android.intent.action.SEND', 'application/pdf']);
  expect(filters).toContainEqual(['android.intent.action.SEND', 'text/plain']);
  expect(filters).toContainEqual(['android.intent.action.SEND', 'image/*']);
  expect(filters).toContainEqual(['android.intent.action.SEND_MULTIPLE', 'application/pdf']);
  expect(filters).toContainEqual(['android.intent.action.SEND_MULTIPLE', 'text/plain']);
  expect(activity.$['android:launchMode']).toBe('singleTask');
});

test('removes the text recognition library\'s usage reporter once', () => {
  const out = removeUsageReporter(removeUsageReporter(manifest()));
  expect(out.manifest.$['xmlns:tools']).toBe('http://schemas.android.com/tools');
  expect(out.manifest.application[0].service).toEqual([
    { $: { 'android:name': expect.stringMatching(/TransportBackendDiscovery$/), 'tools:node': 'remove' } },
  ]);
});

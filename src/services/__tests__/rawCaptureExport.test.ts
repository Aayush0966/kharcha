import { rawCaptureExportFile } from '../rawCaptureExport';

const payload = (captures: unknown[], count = captures.length) =>
  JSON.stringify({ format: 'kharcha-raw-captures', version: 1, exportedAt: 1, count, captures });

test('builds a named JSON file with every capture', () => {
  const file = rawCaptureExportFile(payload([
    { id: 'a', state: 'saved', source: 'live', sender: 'BANK', body: 'Debited Rs 100', at: 1, envelope: { event: {} } },
    { id: 'b', state: 'review', source: 'notification', sender: 'np.example.bank', body: 'Paid Rs 50', at: 2, envelope: null },
  ]), 123);
  expect(file.name).toBe('kharcha-raw-captures-123.json');
  expect(file.count).toBe(2);
  expect(JSON.parse(file.contents).captures[1].body).toBe('Paid Rs 50');
});

test('an empty archive still exports', () => {
  expect(rawCaptureExportFile(payload([]), 1).count).toBe(0);
});

test('rejects unreadable, foreign and incomplete payloads', () => {
  expect(() => rawCaptureExportFile('not json', 1)).toThrow('unreadable');
  expect(() => rawCaptureExportFile('{"format":"other","captures":[]}', 1)).toThrow('unreadable');
  expect(() => rawCaptureExportFile(payload([], 3), 1)).toThrow('incomplete');
});

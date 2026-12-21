/**
 * Validates the native raw-capture export before it is written to a shareable
 * file, so a malformed payload fails in the app instead of producing a
 * truncated or misleading archive.
 */
export function rawCaptureExportFile(json: string, now: number): { name: string; contents: string; count: number } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('Raw capture export was unreadable. Nothing was shared.');
  }
  const record = parsed as { format?: unknown; captures?: unknown; count?: unknown } | null;
  if (!record || record.format !== 'kharcha-raw-captures' || !Array.isArray(record.captures)) {
    throw new Error('Raw capture export was unreadable. Nothing was shared.');
  }
  const count = record.captures.length;
  if (typeof record.count === 'number' && record.count !== count) {
    throw new Error('Raw capture export was incomplete. Nothing was shared.');
  }
  return {
    name: `kharcha-raw-captures-${now}.json`,
    contents: JSON.stringify(parsed, null, 2),
    count,
  };
}

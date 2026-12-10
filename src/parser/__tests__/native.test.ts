import {
  ackNativeQueue,
  cancelNativeImport,
  drainNativeQueue,
  getNativeImportState,
  getNativeParserInfo,
  getNativePermissionSnapshot,
  isNativeTrackingEnabled,
  onNativeImportProgress,
  onNativePending,
  resetNativeSmsState,
  resumeNativeImport,
  setNativeTrackingEnabled,
  setNativeIntakeSources,
  startNativeImport,
} from '../native';

jest.mock('../../../modules/kharcha-sms-parser', () => ({
  __esModule: true,
  default: {},
}));

test('native wrappers tolerate an installed bridge missing newer methods', async () => {
  expect(getNativeParserInfo()).toBeNull();
  expect(getNativePermissionSnapshot()).toBeNull();
  expect(isNativeTrackingEnabled()).toBe(false);
  await expect(setNativeTrackingEnabled(true)).resolves.toBeUndefined();
  await expect(startNativeImport(0, 1)).resolves.toBe(false);
  await expect(resumeNativeImport()).resolves.toBe(false);
  await expect(cancelNativeImport()).resolves.toBeUndefined();
  await expect(getNativeImportState()).resolves.toBeNull();
  await expect(drainNativeQueue(10)).resolves.toEqual([]);
  await expect(ackNativeQueue(['event'])).resolves.toBeUndefined();
  await expect(resetNativeSmsState()).resolves.toBeUndefined();
  expect(() => onNativePending(jest.fn())).not.toThrow();
  expect(() => onNativeImportProgress(jest.fn())).not.toThrow();
});

test('an older bridge cannot silently claim to have synced account sources', async () => {
  await expect(setNativeIntakeSources(['gibl'], [])).rejects.toThrow('newer Kharcha build');
});

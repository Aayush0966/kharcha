import { deviceBackend } from '../deviceBackend';
import { openEncryptedDatabase, deleteEncryptedDatabase } from '../../storage/expoDriver';
import { deleteDatabaseKey } from '../../storage/keyStore';
import { migrate } from '../../storage/migrations';
import { resetNativeSmsState } from '../../parser/native';

jest.mock('expo-crypto', () => ({ randomUUID: jest.fn() }));
jest.mock('../../storage/expoDriver', () => ({
  openEncryptedDatabase: jest.fn(),
  deleteEncryptedDatabase: jest.fn(),
}));
jest.mock('../../storage/keyStore', () => ({
  getOrCreateDatabaseKey: jest.fn(async () => ({ hex: '0'.repeat(64) })),
  deleteDatabaseKey: jest.fn(),
}));
jest.mock('../../storage/migrations', () => ({ migrate: jest.fn() }));
const mockClearWidgets = jest.fn(async () => undefined);
jest.mock('../../../modules/kharcha-widgets', () => ({ __esModule: true, default: { clear: () => mockClearWidgets() } }));
jest.mock('../../parser/native', () => ({ resetNativeSmsState: jest.fn() }));

test('a failed migration closes its handle and concurrent opens share one live handle', async () => {
  const failed = { close: jest.fn(async () => undefined) };
  const live = { close: jest.fn(async () => undefined) };
  jest.mocked(openEncryptedDatabase)
    .mockResolvedValueOnce(failed as unknown as Awaited<ReturnType<typeof openEncryptedDatabase>>)
    .mockResolvedValueOnce(live as unknown as Awaited<ReturnType<typeof openEncryptedDatabase>>);
  jest.mocked(migrate).mockRejectedValueOnce(new Error('migration failed'));

  await expect(deviceBackend.open()).rejects.toThrow('migration failed');
  expect(failed.close).toHaveBeenCalledTimes(1);
  expect(deleteEncryptedDatabase).not.toHaveBeenCalled();

  const [a, b] = await Promise.all([deviceBackend.open(), deviceBackend.open()]);
  expect(a.db).toBe(b.db);
  expect(openEncryptedDatabase).toHaveBeenCalledTimes(2);

  jest.mocked(deleteEncryptedDatabase).mockRejectedValueOnce(new Error('database is currently open'));
  await expect(deviceBackend.erase()).rejects.toThrow('database is currently open');
  expect(live.close.mock.invocationCallOrder[0]).toBeLessThan(jest.mocked(deleteEncryptedDatabase).mock.invocationCallOrder[0]!);
  expect(resetNativeSmsState).not.toHaveBeenCalled();
  expect(mockClearWidgets).not.toHaveBeenCalled();
  expect(deleteDatabaseKey).not.toHaveBeenCalled();
});

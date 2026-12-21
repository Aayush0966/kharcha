import { ALL_PROFILES } from '../../institutions/profiles';
import { migrate } from '../migrations';
import { repos } from '../repositories';
import { NodeSqliteDriver } from '../testing/nodeSqliteDriver';

test('a bank added in an update reaches a phone that already has the app', async () => {
  const db = NodeSqliteDriver.open();
  await migrate(db);
  await db.run("DELETE FROM institutions WHERE id = 'laxmi-sunrise'");
  await db.run("UPDATE institutions SET aliases = '[]' WHERE id = 'gibl'");
  await db.run("INSERT INTO institutions (id, name, kind, aliases, is_builtin) VALUES ('mine', 'My co-op', 'bank', '[]', 0)");

  expect(await migrate(db)).toEqual([]);

  const list = await repos(db).institutions.list();
  expect(list).toHaveLength(ALL_PROFILES.length + 1);
  expect(list.find((i) => i.id === 'laxmi-sunrise')?.name).toBe('Laxmi Sunrise Bank');
  expect(list.find((i) => i.id === 'gibl')?.aliases).toContain('glbbn');
  expect(list.find((i) => i.id === 'mine')?.name).toBe('My co-op');
  await db.close();
});

test('every institution id is unique', () => {
  expect(new Set(ALL_PROFILES.map((p) => p.id)).size).toBe(ALL_PROFILES.length);
});

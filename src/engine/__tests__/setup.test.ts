import { CATEGORY, selectableCategory } from '../../domain/categories';
import { parseLocalDate, threeMonthsAgoNpt } from '../../domain/time';
import { MIGRATIONS, migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { addExpense, createAccount } from '../../services/ledger';
import { categoryAt } from '../../ui/categoryDrop';
import { categorizeByKeywords } from '../categorizer';

test.each([
  ['2026-05-31', '2026-02-28'],
  ['2024-05-31', '2024-02-29'],
  ['2026-01-15', '2025-10-15'],
])('three months before %s in Nepal is %s', (today, past) => {
  expect(threeMonthsAgoNpt(parseLocalDate(today)!)).toBe(parseLocalDate(past));
});

test('upgrading removes retired choices and adds EMI without removing custom categories', async () => {
  const db = NodeSqliteDriver.open();
  try {
    await migrate(db, MIGRATIONS.slice(0, 5));
    await db.exec("DELETE FROM categories WHERE id = 'emi'");
    const r = repos(db);
    await r.categories.insert({ id: 'travel', name: 'Travel', kind: 'expense', isBuiltin: true });
    await r.categories.insert({ id: 'my-health', name: 'Health', kind: 'expense', isBuiltin: false });
    await migrate(db);
    const ids = (await r.categories.list()).filter(selectableCategory).map(c => c.id);
    expect(ids).toContain('my-health');
    expect(ids).toContain('emi');
    for (const id of ['travel', 'health', 'fees_charges', 'taxes_government', 'education', 'utilities', 'insurance', 'transport']) {
      expect(ids).not.toContain(id);
    }
    expect(categorizeByKeywords('Loan installment')).toBe(CATEGORY.emi);
    expect(categorizeByKeywords('EMI payment')).toBe(CATEGORY.emi);
    expect(categorizeByKeywords('City hospital')).toBeNull();
  } finally {
    await db.close();
  }
});

test('only dropping inside a category tile commits a selection', () => {
  const tiles = { food: { x: 0, y: 56, width: 100, height: 48 }, emi: { x: 108, y: 56, width: 100, height: 48 } };
  expect(categoryAt(tiles, 105, 68)).toBeNull();
  expect(categoryAt(tiles, 130, 80)).toBe('emi');
  expect(categoryAt(tiles, 96, 56)).toBe('food');
  expect(categoryAt(tiles, 10, 104)).toBeNull();
});

test('upgrading queues previous automatic Other expense but keeps an explicit Other expense choice', async () => {
  const db = NodeSqliteDriver.open();
  try {
    await migrate(db, MIGRATIONS.slice(0, 9));
    let id = 0;
    const ctx = { db, newId: () => String(++id), now: () => 100 };
    const a = await createAccount(ctx, { name: 'Cash', kind: 'cash', institutionId: null });
    const guessed = await addExpense(ctx, { accountId: a.id, amountMinor: 200, occurredAt: 100, categoryId: CATEGORY.otherExpense, categorySource: 'fallback' });
    const chosen = await addExpense(ctx, { accountId: a.id, amountMinor: 300, occurredAt: 100, categoryId: CATEGORY.otherExpense });
    await migrate(db);
    const r = repos(db);
    expect(await r.transactions.get(guessed.id)).toMatchObject({ categoryId: null, amountMinor: 200 });
    expect(await r.transactions.get(chosen.id)).toMatchObject({ categoryId: CATEGORY.otherExpense, amountMinor: 300 });
    expect((await r.reviews.categoriesForReview()).map(t => t.id)).toEqual([guessed.id]);
  } finally {
    await db.close();
  }
});

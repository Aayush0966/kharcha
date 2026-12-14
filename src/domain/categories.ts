import type { Category } from './models';

export const CATEGORY = {
  emi: 'emi',
  food: 'food_dining',
  groceries: 'groceries',
  fuel: 'fuel',
  mobileInternet: 'mobile_internet',
  rent: 'rent_housing',
  shopping: 'shopping',
  entertainment: 'entertainment',
  family: 'family_gifts',
  cash: 'cash_withdrawal',
  otherExpense: 'other_expense',
  salary: 'salary',
  interest: 'interest',
  otherIncome: 'other_income',
  transfer: 'transfer',
} as const;

export type BuiltinCategoryId = (typeof CATEGORY)[keyof typeof CATEGORY];

export const BUILTIN_CATEGORIES: readonly Category[] = [
  { id: CATEGORY.emi, name: 'EMI', kind: 'expense', isBuiltin: true },
  { id: CATEGORY.food, name: 'Food & dining', kind: 'expense', isBuiltin: true },
  { id: CATEGORY.groceries, name: 'Groceries', kind: 'expense', isBuiltin: true },
  { id: CATEGORY.fuel, name: 'Fuel', kind: 'expense', isBuiltin: true },
  { id: CATEGORY.mobileInternet, name: 'Mobile & internet', kind: 'expense', isBuiltin: true },
  { id: CATEGORY.rent, name: 'Rent & housing', kind: 'expense', isBuiltin: true },
  { id: CATEGORY.shopping, name: 'Shopping', kind: 'expense', isBuiltin: true },
  { id: CATEGORY.entertainment, name: 'Entertainment', kind: 'expense', isBuiltin: true },
  { id: CATEGORY.family, name: 'Family & gifts', kind: 'expense', isBuiltin: true },
  { id: CATEGORY.cash, name: 'Cash withdrawal', kind: 'expense', isBuiltin: true },
  { id: CATEGORY.otherExpense, name: 'Other expense', kind: 'expense', isBuiltin: true },
  { id: CATEGORY.salary, name: 'Salary', kind: 'income', isBuiltin: true },
  { id: CATEGORY.interest, name: 'Interest', kind: 'income', isBuiltin: true },
  { id: CATEGORY.otherIncome, name: 'Other income', kind: 'income', isBuiltin: true },
  { id: CATEGORY.transfer, name: 'Transfer between my accounts', kind: 'system', isBuiltin: true },
];

const activeIds = new Set(BUILTIN_CATEGORIES.map(c => c.id));
export function selectableCategory(category: Category) {
  return !category.isBuiltin || activeIds.has(category.id);
}

import { formatMinor } from '../../domain/money';
import { longDate } from '../../domain/time';
import { goalPlan, type Goal } from '../../services/goals';

/** Short place for a goal's date in the list. */
export function goalDue(goal: Goal, now: number): string {
  switch (goalPlan(goal, now).kind) {
    case 'reached': return 'You made it';
    case 'no_date': return 'No date';
    case 'late': return `Was due ${longDate(goal.dueAt!, now)}`;
    default: return `By ${longDate(goal.dueAt!, now)}`;
  }
}

/** What to do next, in one sentence. `bold` is the figure to stand out. */
export function goalAdvice(goal: Pick<Goal, 'targetMinor' | 'savedMinor' | 'dueAt'>, now: number): { before: string; bold: string; after: string } {
  const plan = goalPlan(goal, now);
  switch (plan.kind) {
    case 'reached': return { before: 'You have ', bold: 'reached this goal', after: '.' };
    case 'no_date': return { before: 'No date set. ', bold: '', after: 'Add one to see how much to put aside each month.' };
    case 'late': return { before: 'The date has passed with ', bold: formatMinor(plan.remaining), after: ' to go. Pick a new date when you are ready.' };
    case 'this_month': return { before: 'Put aside ', bold: formatMinor(plan.remaining), after: ` to reach it by ${longDate(goal.dueAt!, now)}.` };
    case 'monthly': return { before: 'Put aside ', bold: `${formatMinor(plan.perMonth)} a month`, after: ` to reach it by ${longDate(goal.dueAt!, now)}.` };
  }
}

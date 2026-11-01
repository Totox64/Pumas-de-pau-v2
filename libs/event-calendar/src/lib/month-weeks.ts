import { monthCells, monthOf } from '@pumas/shared-contracts';

/** One cell of a month grid and its state on that day. */
export interface MonthDay {
  /** `YYYY-MM-DD`. */
  readonly date: string;
  /** Day of the month, 1 to 31. */
  readonly day: number;
  /** `false` for the days of the neighbouring months that complete a week. */
  readonly inMonth: boolean;
  readonly isToday: boolean;
  readonly isPast: boolean;
  readonly isSelected: boolean;
  /** The only cell of the grid in the tab order. */
  readonly tabbable: boolean;
}

const DAYS_PER_WEEK = 7;

/** Full weeks of a month, Monday first, ready to render as grid rows. */
export function monthWeeks(
  month: string,
  today: string,
  selectedDay: string | null,
): readonly (readonly MonthDay[])[] {
  const entryDay = [selectedDay, today].find(
    (date) => date !== null && monthOf(date) === month,
  );
  const tabbableDate = entryDay ?? `${month}-01`;
  const days = monthCells(month).map(({ date, inMonth }): MonthDay => ({
    date,
    inMonth,
    day: Number(date.slice(8, 10)),
    isToday: date === today,
    isPast: date < today,
    isSelected: date === selectedDay,
    tabbable: date === tabbableDate,
  }));
  const weeks: MonthDay[][] = [];
  for (let i = 0; i < days.length; i += DAYS_PER_WEEK) {
    weeks.push(days.slice(i, i + DAYS_PER_WEEK));
  }
  return weeks;
}

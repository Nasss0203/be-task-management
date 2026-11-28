export function sumTrendDays<T extends { date: string }>(
  days: T[],
  fields: Array<Exclude<keyof T, 'date'>>,
): Omit<T, 'date'> {
  const totals = {} as Record<Exclude<keyof T, 'date'>, number>;

  for (const field of fields) {
    totals[field] = days.reduce((sum, day) => sum + Number(day[field]), 0);
  }

  return totals as unknown as Omit<T, 'date'>;
}

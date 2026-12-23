// Suma un mes a una fecha AAAA-MM-DD respetando el día de cobro (30 ene → 28 feb → 30 mar).
export function nextMonth(date: string, billingDay = 0): { due: string; day: number } {
  const [y, m, d] = date.split('-').map(Number);
  const day = billingDay || d;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return { due: new Date(Date.UTC(y, m, Math.min(day, last))).toISOString().slice(0, 10), day };
}

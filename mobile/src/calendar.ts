import { localDay } from './domain.ts';

export function dayOffset(offset: number, reference = Date.now()) {
  const date = new Date(reference);
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  return localDay(date.getTime());
}

export function monthCells(year: number, month: number): (string | null)[][] {
  const first = new Date(year, month, 1, 12);
  const leading = (first.getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0, 12).getDate();
  const cells = Array.from({ length: Math.ceil((leading + count) / 7) * 7 }, (_, index) => {
    const day = index - leading + 1;
    return day > 0 && day <= count ? localDay(new Date(year, month, day, 12).getTime()) : null;
  });
  return Array.from({ length: cells.length / 7 }, (_, index) => cells.slice(index * 7, index * 7 + 7));
}

export function displayDate(day: string, options: Intl.DateTimeFormatOptions) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date, 12).toLocaleDateString('en-GB', options).replace('Sept', 'Sep');
}

// Fechas sin hora como texto ISO («2026-08-12»): se ordenan solas y no dependen de la zona horaria.

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const MONTH_INITIALS = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

const pad = (n: number) => String(n).padStart(2, '0');

export const toIsoDate = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const partsOf = (iso: string) => iso.split('-').map(Number) as [number, number, number];

/** A mediodía, para que un cambio de hora no la mueva de día. */
export function fromIsoDate(iso: string): Date {
  const [year, month, day] = partsOf(iso);
  return new Date(year, month - 1, day, 12);
}

export const todayIso = (): string => toIsoDate(new Date());

export const yearOf = (iso: string): number => partsOf(iso)[0];
/** De 0 a 11. */
export const monthOf = (iso: string): number => partsOf(iso)[1] - 1;

/** Días de un intervalo contando el primero y el último. */
export function daysInclusive(start: string, end: string): number {
  const utc = (iso: string) => {
    const [year, month, day] = partsOf(iso);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((utc(end) - utc(start)) / 86_400_000) + 1;
}

export function formatDate(iso: string): string {
  const [year, month, day] = partsOf(iso);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** «12–20 ago 2026», «28 jul – 3 ago 2026», «28 dic 2025 – 3 ene 2026». */
export function formatRange(start: string, end: string): string {
  if (start === end) return formatDate(start);
  const [startYear, startMonth, startDay] = partsOf(start);
  const [endYear, endMonth] = partsOf(end);
  if (startYear !== endYear) return `${formatDate(start)} – ${formatDate(end)}`;
  if (startMonth !== endMonth) {
    return `${startDay} ${MONTHS[startMonth - 1]} – ${formatDate(end)}`;
  }
  return `${startDay}–${formatDate(end)}`;
}

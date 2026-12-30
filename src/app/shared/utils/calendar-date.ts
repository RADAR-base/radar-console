import {format, isValid, parseISO} from 'date-fns';

/**
 * A plain calendar day ("yyyy-MM-dd") from a date picker value. The datepicker holds a local-midnight Date,
 * which JSON would send as UTC text (the previous day east of UTC); unchanged values are already strings.
 */
export function toCalendarDate(value: string | Date | undefined | null): string | undefined {
  if (!value) return undefined;
  const date = typeof value === 'string' ? parseISO(value) : value;
  return isValid(date) ? format(date, 'yyyy-MM-dd') : undefined;
}

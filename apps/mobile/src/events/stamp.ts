const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Sun May 23 2027. Noon UTC so the calendar day does not slip. */
export function eventDateLabel(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return iso.trim();
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  if (Number.isNaN(date.getTime())) return iso.trim();
  const week = WEEK[date.getUTCDay()] ?? '';
  const name = MONTH[date.getUTCMonth()] ?? '';
  return `${week} ${name} ${day} ${year}`;
}

export function eventClockLabel(value: string): string {
  const [hourText, minute] = value.split(':');
  const hour = Number(hourText);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23 || minute == null || minute.length === 0) return value.trim();
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const shown = hour % 12 === 0 ? 12 : hour % 12;
  return `${shown}:${minute} ${suffix}`;
}

/** Name, date, and the shotgun clock. The same line on the phone, the web board, and the TV. */
export function eventStamp(input: { name: string; date: string; startTime: string; startStyle: string }): string {
  const when = eventDateLabel(input.date);
  const clock = input.startTime.trim() ? eventClockLabel(input.startTime) : '';
  const how = input.startStyle === 'tee-times' ? 'tee times' : 'shotgun';
  const start = clock ? `${clock} ${how}` : how;
  return [input.name.trim(), when, start].filter(Boolean).join(' · ');
}

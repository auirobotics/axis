export const priorities = ['Low', 'Medium', 'High', 'Urgent'] as const;
export type Priority = (typeof priorities)[number];

// Decree 2.26.530 returned Morocco to GMT at 02:00 local on 20 September 2026.
export function clubTimeZone(instant: Date) {
  return instant.getTime() >= Date.UTC(2026, 8, 20, 1) ? 'UTC' : 'Africa/Casablanca';
}

export function localDay(instant = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: clubTimeZone(instant),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const value = (name: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === name)?.value;
  return [value('year'), value('month'), value('day')].join('-');
}

export function dayLabel(day: string) {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' })
    .format(new Date(day + 'T00:00:00Z'));
}

export function taskGroups<T extends { id: string; due: string | null; priority: Priority }>(
  items: readonly T[],
  now?: Date,
) {
  const today = localDay(now);
  const sunday = new Date(today + 'T00:00:00Z');
  sunday.setUTCDate(sunday.getUTCDate() + ((7 - sunday.getUTCDay()) % 7));
  const thisWeek = sunday.toISOString().slice(0, 10);
  const groups: { label: string; entries: T[] }[] = [
    { label: 'Overdue', entries: [] },
    { label: 'Today', entries: [] },
    { label: 'This week', entries: [] },
    { label: 'Later', entries: [] },
  ];
  const sorted = [...items].sort((first, second) =>
    (first.due ?? '9999').localeCompare(second.due ?? '9999') ||
    priorities.indexOf(second.priority) - priorities.indexOf(first.priority) ||
    first.id.localeCompare(second.id),
  );
  for (const item of sorted) {
    if (!item.due || item.due > thisWeek) {
      groups[3].entries.push(item);
    } else if (item.due < today) {
      groups[0].entries.push(item);
    } else if (item.due === today) {
      groups[1].entries.push(item);
    } else {
      groups[2].entries.push(item);
    }
  }
  return groups;
}

export function safeLink(candidate: string) {
  if (/[\s\\]/u.test(candidate)) return null;
  try {
    const url = new URL(candidate);
    const obviousSecrets = /^(token|access_token|sig|signature|key|password|code|x-amz-.*)$/i;
    if (url.protocol !== 'https:' || url.username || url.password ||
      Array.from(url.searchParams.keys()).some(key => obviousSecrets.test(key)) ||
      Array.from(new URLSearchParams(url.hash.slice(1)).keys()).some(key => obviousSecrets.test(key))) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

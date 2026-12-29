const greetingText = {
  morning: 'Good morning',
  afternoon: 'Good afternoon',
  evening: 'Good evening',
  night: 'Good night',
};

export const greetingPeriods = ['morning', 'afternoon', 'evening', 'night'];

export function greetingPeriodFromHour(hour) {
  const value = Number(hour);
  const normalized = Number.isFinite(value) ? ((Math.floor(value) % 24) + 24) % 24 : 0;
  if (normalized >= 5 && normalized < 12) return 'morning';
  if (normalized >= 12 && normalized < 18) return 'afternoon';
  if (normalized >= 18 && normalized < 22) return 'evening';
  return 'night';
}

export function localHourAt(date = new Date(), timeZone) {
  const instant = date instanceof Date && Number.isFinite(date.getTime()) ? date : new Date();
  if (!timeZone) return instant.getHours();
  const hourPart = new Intl.DateTimeFormat('en-US', { timeZone, hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(instant).find(part => part.type === 'hour');
  return Number(hourPart?.value ?? instant.getHours()) % 24;
}

export function greetingPeriodAt(date = new Date(), timeZone) {
  return greetingPeriodFromHour(localHourAt(date, timeZone));
}

export function displayGreeting(date = new Date(), title = 'Monarch', timeZone) {
  const period = greetingPeriodAt(date, timeZone);
  const identity = String(title || 'Monarch').trim() || 'Monarch';
  return greetingText[period] + ', ' + identity + '.';
}

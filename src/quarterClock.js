const NY = 'America/New_York';
const DAY = 86400;
const DAILY_NAMES = ['Asia', 'London', 'NY AM', 'NY PM'];
const TRUE_OPENS = [
  { label: 'Asia session', hour: 19, minute: 30 },
  { label: 'London session', hour: 1, minute: 30 },
  { label: 'NY AM session', hour: 7, minute: 30 },
  { label: 'NY PM session', hour: 13, minute: 30 },
];

function wallParts(date, timeZone = NY) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const result = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return { year: Number(result.year), month: Number(result.month), day: Number(result.day), hour: Number(result.hour), minute: Number(result.minute), second: Number(result.second) };
}

export function formatInTimeZone(date, timeZone) {
  return new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(date);
}

export function getQuarterPositions(date = new Date(), timeZone = NY) {
  const local = wallParts(date, timeZone);
  const seconds = local.hour * 3600 + local.minute * 60 + local.second;
  const offset = (seconds - 18 * 3600 + DAY) % DAY;
  const dailyIndex = Math.floor(offset / (6 * 3600));
  const sessionSeconds = offset % (6 * 3600);
  const ninetyIndex = Math.floor(sessionSeconds / (90 * 60));
  const ninetySeconds = sessionSeconds % (90 * 60);
  const microSeconds = 22.5 * 60;
  const microIndex = Math.min(3, Math.floor(ninetySeconds / microSeconds));
  const secondsToDaily = 6 * 3600 - sessionSeconds;
  const secondsToNinety = 90 * 60 - (sessionSeconds % (90 * 60));
  const secondsToMicro = microSeconds - (ninetySeconds % microSeconds);
  return {
    date: `${local.year}-${String(local.month).padStart(2, '0')}-${String(local.day).padStart(2, '0')}`,
    local,
    daily: dailyIndex + 1,
    session: DAILY_NAMES[dailyIndex],
    ninetyMinute: ninetyIndex + 1,
    micro: microIndex + 1,
    sequence: `${dailyIndex + 1}-${ninetyIndex + 1}-${microIndex + 1}`,
    remaining: { daily: secondsToDaily, ninetyMinute: secondsToNinety, micro: secondsToMicro },
    // These cycles are defined by local wall-clock partitions. On daylight-saving
    // transition days a wall boundary can be skipped or repeated by the clock.
    daylightTransitionNote: 'Cycle labels follow America/New_York wall time; DST can skip or repeat a wall-clock interval.',
  };
}

function possibleWallInstants(day, open, timeZone = NY) {
  const targetWall = Date.UTC(day.year, day.month - 1, day.day, open.hour, open.minute);
  const offsets = new Set();
  const noon = Date.UTC(day.year, day.month - 1, day.day, 12);
  for (let delta = -18 * 3600000; delta <= 18 * 3600000; delta += 3 * 3600000) {
    const instant = new Date(noon + delta);
    const parts = wallParts(instant, timeZone);
    const represented = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    offsets.add(represented - instant.getTime());
  }
  const results = [];
  for (const offset of offsets) {
    const instant = new Date(targetWall - offset);
    const actual = wallParts(instant, timeZone);
    if (actual.year === day.year && actual.month === day.month && actual.day === day.day && actual.hour === open.hour && actual.minute === open.minute) results.push(instant);
  }
  return results;
}

export function getUpcomingTrueOpens(date = new Date(), displayZone = NY) {
  const now = date.getTime();
  const ny = wallParts(date, NY);
  const candidates = [];
  for (let dayOffset = 0; dayOffset <= 1; dayOffset++) {
    const base = new Date(Date.UTC(ny.year, ny.month - 1, ny.day + dayOffset, 12));
    const day = wallParts(base, NY);
    for (const open of TRUE_OPENS) {
      for (const instant of possibleWallInstants(day, open, NY)) {
        if (instant.getTime() > now) candidates.push({ label: open.label, instant, display: formatInTimeZone(instant, displayZone) });
      }
    }
  }
  return candidates.sort((a, b) => a.instant - b.instant).slice(0, 4);
}

export function secondsLabel(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const whole = Math.ceil(seconds);
  const hours = Math.floor(whole / 3600), minutes = Math.floor((whole % 3600) / 60), rest = whole % 60;
  if (hours) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  return `${minutes}m ${String(rest).padStart(2, '0')}s`;
}

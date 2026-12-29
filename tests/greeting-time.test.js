import test from 'node:test';
import assert from 'node:assert/strict';
import { displayGreeting, greetingPeriodAt, greetingPeriodFromHour, localHourAt } from '../src/timeGreeting.js';
import { greetingFor, normalizeAudio } from '../src/audioModel.js';

const atUtc = hour => new Date('2027-01-01T' + String(hour).padStart(2, '0') + ':00:00.000Z');

test('device-time greeting follows all four requested time ranges and boundaries', () => {
  const cases = [
    [4, 'night'], [5, 'morning'], [11, 'morning'], [12, 'afternoon'],
    [17, 'afternoon'], [18, 'evening'], [21, 'evening'], [22, 'night'], [23, 'night'], [0, 'night'],
  ];
  for (const [hour, period] of cases) assert.equal(greetingPeriodFromHour(hour), period, 'hour ' + hour);
  assert.equal(displayGreeting(atUtc(5), 'Monarch', 'UTC'), 'Good morning, Monarch.');
  assert.equal(displayGreeting(atUtc(12), 'Monarch', 'UTC'), 'Good afternoon, Monarch.');
  assert.equal(displayGreeting(atUtc(18), 'Monarch', 'UTC'), 'Good evening, Monarch.');
  assert.equal(displayGreeting(atUtc(22), 'Monarch', 'UTC'), 'Good night, Monarch.');
});

test('midnight stays a night greeting and the 05:00 boundary changes to morning', () => {
  const beforeMidnight = new Date('2027-01-01T23:59:00.000Z');
  const midnight = new Date('2027-01-02T00:00:00.000Z');
  const beforeMorning = new Date('2027-01-02T04:59:00.000Z');
  const morning = new Date('2027-01-02T05:00:00.000Z');
  assert.equal(displayGreeting(beforeMidnight, 'Monarch', 'UTC'), 'Good night, Monarch.');
  assert.equal(displayGreeting(midnight, 'Monarch', 'UTC'), 'Good night, Monarch.');
  assert.equal(displayGreeting(beforeMorning, 'Monarch', 'UTC'), 'Good night, Monarch.');
  assert.equal(displayGreeting(morning, 'Monarch', 'UTC'), 'Good morning, Monarch.');
});

test('IANA device zones select greetings without location permission', () => {
  const instant = new Date('2027-01-01T12:00:00.000Z');
  assert.equal(localHourAt(instant, 'America/Los_Angeles'), 4);
  assert.equal(greetingPeriodAt(instant, 'America/Los_Angeles'), 'night');
  assert.equal(greetingPeriodAt(instant, 'UTC'), 'afternoon');
  assert.equal(greetingPeriodAt(instant, 'Asia/Tokyo'), 'evening');
  assert.equal(displayGreeting(instant, 'Honored One', 'Asia/Tokyo'), 'Good evening, Honored One.');
  const summer = new Date('2027-07-01T08:00:00.000Z');
  assert.equal(localHourAt(summer, 'America/New_York'), 4);
});

test('time-based voice preferences use the same four local periods', () => {
  const config = normalizeAudio({ voice: { greeting: 'time' } }).voice;
  assert.equal(greetingFor(config, 'welcome', 4), 'Good night, Master.');
  assert.equal(greetingFor(config, 'welcome', 5), 'Good morning, Master.');
  assert.equal(greetingFor(config, 'welcome', 12), 'Welcome back, Master.');
  assert.equal(greetingFor(config, 'welcome', 18), 'Welcome back, Master. Let us review the day.');
  assert.equal(greetingFor(config, 'welcome', 22), 'Good night, Master.');
});

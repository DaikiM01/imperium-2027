import test from 'node:test';
import assert from 'node:assert/strict';
import { deviceTimeZone, formatLocalTime, normalizePersonalization, removeUploadedBackground, mobileNavigationChoices, setMobileNavigationDestination, moveMobileNavigation, defaultMobileNavigation, quickRecordChoices, toggleQuickRecordAction, moveQuickRecordAction, backgroundFor } from '../src/personalization.js';

test('time preference defaults to 24-hour and normalizes only supported formats', () => {
  assert.equal(normalizePersonalization({}).timeFormat, '24h');
  assert.equal(normalizePersonalization({ timeFormat: '12h' }).timeFormat, '12h');
  assert.equal(normalizePersonalization({ timeFormat: 'invalid' }).timeFormat, '24h');
});

test('clock formatting supports 12-hour and 24-hour output in a selected timezone', () => {
  const instant = new Date('2027-01-15T13:05:00.000Z');
  assert.equal(formatLocalTime(instant, '24h', 'UTC', 'en-US'), '13:05');
  assert.equal(formatLocalTime(instant, '12h', 'UTC', 'en-US'), '01:05 PM');
});

test('device timezone comes from the browser or operating-system setting', () => {
  assert.equal(deviceTimeZone(), Intl.DateTimeFormat().resolvedOptions().timeZone);
});

test('deleting an uploaded background clears its section and eye references only', () => {
  const input = normalizePersonalization({
    gallery: [{ id: 'upload-1', name: 'Uploaded 1', image: 'data:image/jpeg;base64,one' }, { id: 'upload-2', name: 'Uploaded 2', image: 'data:image/jpeg;base64,two' }],
    backgrounds: { Home: 'upload-1', 'Vision board': 'nocturne', Habits: 'upload-2' },
    eyes: { imageId: 'upload-1', enabled: true },
  });
  const result = removeUploadedBackground(input, 'upload-1');
  assert.deepEqual(result.gallery.map(item => item.id), ['upload-2']);
  assert.deepEqual(result.backgrounds, { 'Vision board': 'nocturne', Habits: 'upload-2' });
  assert.equal(result.eyes, null);
});

test('built-in backgrounds cannot be deleted from the uploaded gallery', () => {
  const input = normalizePersonalization({ gallery: [{ id: 'upload-1', image: 'data:image/jpeg;base64,one' }], backgrounds: { Home: 'celestial' } });
  const result = removeUploadedBackground(input, 'celestial');
  assert.deepEqual(result.gallery, input.gallery);
  assert.deepEqual(result.backgrounds, input.backgrounds);
});

test('mobile navigation stays at three unique account-scoped destinations and resets safely', () => {
  const defaults = normalizePersonalization({}).mobileNav;
  assert.deepEqual(defaults, defaultMobileNavigation);
  assert.equal(new Set(defaults).size, 3);
  assert.deepEqual(setMobileNavigationDestination(defaults, 0, defaults[2]), [defaults[2], defaults[1], defaults[0]]);
  assert.deepEqual(moveMobileNavigation(defaults, 2, -1), ['Habits','Trading zone','The Forge']);
  assert.ok(mobileNavigationChoices.includes('Nocturne'));
});
test('Quick Record actions remain editable, ordered, unique, and nonempty', () => {
  const prefs = normalizePersonalization({});
  assert.equal(prefs.quickRecordActions.length, quickRecordChoices.length);
  const removed = toggleQuickRecordAction(prefs.quickRecordActions, 'trade', false);
  assert.ok(!removed.includes('trade'));
  assert.ok(removed.length);
  assert.deepEqual(moveQuickRecordAction(removed, 0, 1), [removed[1], removed[0], ...removed.slice(2)]);
});
test('mobile background inherits desktop section choice unless a mobile override exists', () => {
  const prefs = normalizePersonalization({ theme:'chosen', backgrounds:{Home:'nocturne'}, mobileBackgrounds:{Habits:'embers'} });
  assert.equal(backgroundFor(prefs, 'Home', {mobile:true}).id, 'nocturne');
  assert.equal(backgroundFor(prefs, 'Habits', {mobile:true}).id, 'embers');
  assert.equal(normalizePersonalization({}).wallpaperOpacity, 25);
});

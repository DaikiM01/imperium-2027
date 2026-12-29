import test from 'node:test';
import assert from 'node:assert/strict';
import { deviceTimeZone, formatLocalTime, normalizePersonalization, removeUploadedBackground } from '../src/personalization.js';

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

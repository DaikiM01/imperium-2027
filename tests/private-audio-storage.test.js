import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PRIVATE_AUDIO_BYTES, PRIVATE_AUDIO_BUCKET, privateAudioSyncEnabled, validatePrivateAudioFile } from '../src/privateAudioStorage.js';

test('private audio sync is gated until Storage policies have been verified', () => {
  assert.equal(privateAudioSyncEnabled, false);
  assert.equal(PRIVATE_AUDIO_BUCKET, 'imperium-private-audio');
});
test('private audio file validation accepts supported types and rejects invalid or oversized files', () => {
  assert.equal(validatePrivateAudioFile({ type: 'audio/mpeg', size: 1024 }), true);
  assert.throws(() => validatePrivateAudioFile({ type: 'image/png', size: 1024 }), /supported audio file/);
  assert.throws(() => validatePrivateAudioFile({ type: 'audio/mpeg', size: MAX_PRIVATE_AUDIO_BYTES + 1 }), /50 MiB/);
});

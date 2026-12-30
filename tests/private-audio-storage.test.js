import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PRIVATE_AUDIO_BYTES, PRIVATE_AUDIO_BUCKET, cleanPrivateAudioCategory, isOwnedPrivateAudioPath, privateAudioSyncEnabled, validatePrivateAudioFile } from '../src/privateAudioStorage.js';
import { readFile } from 'node:fs/promises';

test('private audio sync is gated until Storage policies have been verified', () => {
  assert.equal(privateAudioSyncEnabled, false);
  assert.equal(PRIVATE_AUDIO_BUCKET, 'imperium-private-audio');
});
test('private audio file validation accepts supported types and rejects invalid or oversized files', () => {
  assert.equal(validatePrivateAudioFile({ type: 'audio/mpeg', size: 1024 }), true);
  assert.equal(validatePrivateAudioFile({ type: 'audio/m4a', size: 1024 }), true);
  assert.equal(validatePrivateAudioFile({ type: '', name: 'recording.m4a', size: 1024 }), true);
  assert.throws(() => validatePrivateAudioFile({ type: 'image/png', size: 1024 }), /supported audio file/);
  assert.throws(() => validatePrivateAudioFile({ type: 'audio/mpeg', size: MAX_PRIVATE_AUDIO_BYTES + 1 }), /50 MiB/);
});
test('private audio paths are owner-scoped and future category names stay path-safe', () => {
  assert.equal(isOwnedPrivateAudioPath('user-a', 'user-a/voice/welcome-abc.mp3'), true);
  assert.equal(isOwnedPrivateAudioPath('user-a', 'user-b/voice/welcome-abc.mp3'), false);
  assert.equal(isOwnedPrivateAudioPath('user-a', 'user-a/voice/../welcome.mp3'), false);
  assert.equal(isOwnedPrivateAudioPath('user-a', 'user-a/voice/nested/welcome.mp3'), false);
  assert.equal(cleanPrivateAudioCategory('achievement-sounds'), 'achievement-sounds');
  assert.throws(() => cleanPrivateAudioCategory('../other-user'), /letters, numbers or hyphens/);
});
test('prepared Storage migration uses a private bucket and authenticated UUID ownership for every operation', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261226000200_imperium_private_audio_storage.sql', import.meta.url), 'utf8');
  assert.match(sql, /'imperium-private-audio',[\s\S]*?false/);
  assert.equal((sql.match(/\(select auth\.uid\(\)\)::text/g) || []).length, 5);
  assert.match(sql, /for select to authenticated/);
  assert.match(sql, /for insert to authenticated/);
  assert.match(sql, /for update to authenticated[\s\S]*with check/);
  assert.match(sql, /for delete to authenticated/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sharedMusicEnabled } from '../src/sharedMusicCloud.js';
import { SHARED_MUSIC_BUCKET } from '../src/sharedMusicModel.js';

test('shared music is disabled unless the reviewed flag and library key are configured', () => {
  assert.equal(sharedMusicEnabled, false);
  assert.equal(SHARED_MUSIC_BUCKET, 'imperium-shared-music');
});

test('shared music migration creates a private member-scoped library without touching personal workspace or voice storage', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261228000100_imperium_shared_music_library.sql', import.meta.url), 'utf8');
  const executable = sql.replace(/--.*$/gm, '');
  assert.match(sql, /imperium_music_library_members/);
  assert.match(sql, /imperium_shared_music_tracks/);
  assert.match(sql, /'imperium-shared-music', 'imperium-shared-music', false/);
  assert.match(sql, /for select to authenticated/);
  assert.match(sql, /for insert to authenticated/);
  assert.ok(sql.includes('for update to authenticated'));
  assert.ok(sql.includes('with check'));
  assert.ok(sql.includes('storage.foldername(name))[1]'));
  assert.doesNotMatch(sql, /for delete to authenticated/);
  assert.doesNotMatch(executable, /imperium-private-audio/);
  assert.doesNotMatch(executable, /imperium_workspaces/);
  assert.ok(sql.includes('After review, create one library and add only the two intended auth.users UUIDs'));
});


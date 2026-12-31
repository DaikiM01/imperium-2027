import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { createPlaylist, defaultAudio, deletePlaylist, normalizeAudio, renamePlaylist, updatePlaylistMetadata } from '../src/audioModel.js';

function parseEnv(source) {
  const values = {};
  for (const line of source.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match || line.trim().startsWith('#')) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[match[1]] = value;
  }
  return values;
}
let tests = {}, app = {};
try { tests = parseEnv(await readFile(new URL('../.env.test.local', import.meta.url), 'utf8')); } catch {}
try { app = parseEnv(await readFile(new URL('../.env.local', import.meta.url), 'utf8')); } catch {}
const value = key => process.env[key] || tests[key];
const config = {
  url: value('IMPERIUM_TEST_SUPABASE_URL') || app.VITE_SUPABASE_URL,
  key: value('IMPERIUM_TEST_SUPABASE_PUBLISHABLE_KEY') || app.VITE_SUPABASE_PUBLISHABLE_KEY,
  email: value('IMPERIUM_TEST_USER_A_EMAIL'),
  password: value('IMPERIUM_TEST_USER_A_PASSWORD'),
};
const ready = Object.values(config).every(Boolean);

test('disposable account playlist create, edit, deletion, and cloud rereads preserve its workspace', {
  skip: !ready && 'Configure the existing disposable account A in .env.test.local.',
}, async () => {
  const client = createClient(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data: auth, error: authError } = await client.auth.signInWithPassword({ email: config.email, password: config.password });
  assert.ifError(authError);
  const userId = auth.user.id;
  let original = null;
  let currentRevision = null;
  const playlistId = `website-release-${randomUUID()}`;
  const title = `Disposable website playlist ${randomUUID()}`;
  async function save(workspace) {
    const updatedAt = new Date(Math.max(Date.now(), Date.parse(currentRevision || 0) + 1)).toISOString();
    const { data, error } = await client.from('imperium_workspaces').update({ workspace, updated_at: updatedAt })
      .eq('user_id', userId).eq('updated_at', currentRevision).select('updated_at').maybeSingle();
    assert.ifError(error);
    assert.ok(data?.updated_at, 'The conditional workspace write must return the new server revision.');
    currentRevision = data.updated_at;
  }
  async function read() {
    const { data, error } = await client.from('imperium_workspaces').select('workspace,updated_at').eq('user_id', userId).maybeSingle();
    assert.ifError(error);
    assert.ok(data, 'The disposable account must have a workspace row before this test.');
    currentRevision = data.updated_at;
    return data.workspace;
  }
  try {
    original = await read();
    const initialAudio = normalizeAudio(original?.audio || defaultAudio());
    const createdAudio = createPlaylist(initialAudio, title, playlistId);
    const created = { ...original, audio: createdAudio };
    await save(created);
    let cloud = await read();
    let stored = normalizeAudio(cloud.audio);
    assert.equal(stored.playlists.find(item => item.id === playlistId)?.name, title, 'Creation must be independently readable from the cloud workspace.');
    const { audio: ignoredCloudAudio, ...cloudUnrelated } = cloud;
    const { audio: ignoredCreatedAudio, ...createdUnrelated } = created;
    assert.deepEqual(cloudUnrelated, createdUnrelated, 'The playlist write must leave unrelated workspace fields unchanged.');

    const editedAudio = updatePlaylistMetadata(renamePlaylist(stored, playlistId, `${title} · corrected`), playlistId, {
      description: 'Disposable persistence check', cover: 'data:image/svg+xml,<svg></svg>',
    });
    await save({ ...cloud, audio: editedAudio });
    cloud = await read();
    stored = normalizeAudio(cloud.audio);
    const edited = stored.playlists.find(item => item.id === playlistId);
    assert.equal(edited?.id, playlistId, 'Editing must preserve the stable playlist identifier.');
    assert.equal(edited?.name, `${title} · corrected`);
    assert.equal(edited?.description, 'Disposable persistence check');
    assert.equal(edited?.cover, 'data:image/svg+xml,<svg></svg>');

    await save({ ...cloud, audio: deletePlaylist(stored, playlistId) });
    cloud = await read();
    stored = normalizeAudio(cloud.audio);
    assert.equal(stored.playlists.some(item => item.id === playlistId), false, 'Deletion must survive a fresh cloud read.');
    assert.ok(stored.deletedPlaylistIds.includes(playlistId), 'Deletion intent must remain in the workspace tombstone list.');
  } finally {
    if (original) {
      const { data: current, error: currentError } = await client.from('imperium_workspaces').select('updated_at').eq('user_id', userId).maybeSingle();
      assert.ifError(currentError);
      const restoreRevision = new Date(Math.max(Date.now(), Date.parse(current?.updated_at || 0) + 1)).toISOString();
      const { data: restored, error: restoreError } = await client.from('imperium_workspaces').update({ workspace: original, updated_at: restoreRevision })
        .eq('user_id', userId).eq('updated_at', current?.updated_at).select('user_id').maybeSingle();
      assert.ifError(restoreError);
      assert.ok(restored?.user_id, 'The disposable account workspace snapshot must be restored.');
      const { data: verified, error: verifyError } = await client.from('imperium_workspaces').select('workspace').eq('user_id', userId).maybeSingle();
      assert.ifError(verifyError);
      assert.deepEqual(verified?.workspace, original, 'The exact pre-test workspace must be restored.');
    }
    await client.auth.signOut();
  }
});

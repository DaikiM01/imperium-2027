import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { sharedMusicObjectPath } from '../src/sharedMusicModel.js';
import { createEncryptedBackupFile, decryptBackupPayload, encryptBackupPayload } from '../src/backupEncryption.js';
import { validateSharedMusicBackup } from '../src/sharedMusicBackupModel.js';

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
let local = {}, app = {};
try { local = parseEnv(await readFile(new URL('../.env.test.local', import.meta.url), 'utf8')); } catch {}
try { app = parseEnv(await readFile(new URL('../.env.local', import.meta.url), 'utf8')); } catch {}
const get = name => process.env[name] || local[name];
const config = {
  url: get('IMPERIUM_TEST_SUPABASE_URL') || app.VITE_SUPABASE_URL,
  key: get('IMPERIUM_TEST_SUPABASE_PUBLISHABLE_KEY') || app.VITE_SUPABASE_PUBLISHABLE_KEY,
  emailA: get('IMPERIUM_TEST_USER_A_EMAIL'), passwordA: get('IMPERIUM_TEST_USER_A_PASSWORD'),
  emailB: get('IMPERIUM_TEST_USER_B_EMAIL'), passwordB: get('IMPERIUM_TEST_USER_B_PASSWORD'),
  memberLibraryKey: get('IMPERIUM_SHARED_MUSIC_TEST_LIBRARY_KEY'),
  nonmemberLibraryKey: get('IMPERIUM_SHARED_MUSIC_TEST_NONMEMBER_LIBRARY_KEY'),
};
const ready = Object.values(config).every(Boolean);

function testWav() {
  const bytes = Buffer.alloc(48, 128);
  bytes.write('RIFF', 0); bytes.writeUInt32LE(40, 4); bytes.write('WAVE', 8);
  bytes.write('fmt ', 12); bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(8000, 24); bytes.writeUInt32LE(8000, 28);
  bytes.writeUInt16LE(1, 32); bytes.writeUInt16LE(8, 34); bytes.write('data', 36); bytes.writeUInt32LE(4, 40);
  return bytes;
}
async function visibleLibrary(client, key) {
  const { data, error } = await client.from('imperium_music_libraries').select('id,library_key').eq('library_key', key).maybeSingle();
  assert.ifError(error);
  assert.ok(data?.id, 'The authenticated user must be an explicit member of this test library.');
  return data;
}
async function getOrCreateTestTrack(client, library, bytes, hash, path) {
  const existing = await client.from('imperium_shared_music_tracks').select('*').eq('library_id', library.id).eq('sha256', hash).maybeSingle();
  assert.ifError(existing.error);
  if (existing.data) return existing.data;
  const uploaded = await client.storage.from('imperium-shared-music').upload(path, bytes, { contentType: 'audio/wav', upsert: false });
  if (uploaded.error) {
    const raced = await client.storage.from('imperium-shared-music').download(path);
    assert.ifError(raced.error);
    assert.deepEqual(Buffer.from(await raced.data.arrayBuffer()), bytes);
  }
  const inserted = await client.from('imperium_shared_music_tracks').insert({
    library_id: library.id, sha256: hash, title: 'IMPERIUM disposable shared audio verification', artist: 'Synthetic test fixture',
    object_path: path, content_type: 'audio/wav', byte_size: bytes.length,
  }).select('*').maybeSingle();
  if (inserted.error) {
    const raced = await client.from('imperium_shared_music_tracks').select('*').eq('library_id', library.id).eq('sha256', hash).maybeSingle();
    assert.ifError(raced.error);
    assert.ok(raced.data);
    return raced.data;
  }
  return inserted.data;
}

test('shared Music Bank Storage is restricted to explicit library members', {
  skip: !ready && 'Apply the reviewed migration to a test project, seed two disposable members plus a separate nonmember-only test library, and add both library keys to .env.test.local.',
}, async () => {
  const client = () => createClient(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const a = client(), b = client(), anonymous = client();
  const signA = await a.auth.signInWithPassword({ email: config.emailA, password: config.passwordA }); assert.ifError(signA.error);
  const signB = await b.auth.signInWithPassword({ email: config.emailB, password: config.passwordB }); assert.ifError(signB.error);
  assert.notEqual(signA.data.user.id, signB.data.user.id);
  const primary = await visibleLibrary(a, config.memberLibraryKey);
  const bPrimary = await visibleLibrary(b, config.memberLibraryKey);
  assert.equal(primary.id, bPrimary.id, 'Both disposable accounts must be members of the same test library.');
  const memberOnly = await visibleLibrary(a, config.nonmemberLibraryKey);
  assert.notEqual(primary.id, memberOnly.id, 'The nonmember check must use a distinct disposable test library.');

  const bytes = testWav(), hash = createHash('sha256').update(bytes).digest('hex');
  const path = sharedMusicObjectPath(primary.id, hash);
  try {
    const row = await getOrCreateTestTrack(a, primary, bytes, hash, path);
    const seenByB = await b.from('imperium_shared_music_tracks').select('*').eq('library_id', primary.id).eq('id', row.id).maybeSingle();
    assert.ifError(seenByB.error);
    assert.ok(seenByB.data, 'Account B must read the row uploaded by A.');
    const fileFromB = await b.storage.from('imperium-shared-music').download(row.object_path);
    assert.ifError(fileFromB.error);
    assert.deepEqual(Buffer.from(await fileFromB.data.arrayBuffer()), bytes, 'Account B must retrieve the same single audio object.');
    const signed = await b.storage.from('imperium-shared-music').createSignedUrl(row.object_path, 60);
    assert.ifError(signed.error);
    const played = await fetch(signed.data.signedUrl);
    assert.equal(played.ok, true, 'An authenticated member signed link must retrieve the playable synthetic WAV.');

    const sameRows = await b.from('imperium_shared_music_tracks').select('id').eq('library_id', primary.id).eq('sha256', hash);
    assert.ifError(sameRows.error);
    assert.equal(sameRows.data.length, 1, 'Content-addressed retries must resolve to one shared library row.');
    const repeatedObjectUpload = await b.storage.from('imperium-shared-music').upload(path, bytes, { contentType: 'audio/wav', upsert: false });
    assert.ok(repeatedObjectUpload.error, 'The content-addressed object path must not create a second cloud copy.');

    const bytesB = Buffer.from(bytes); bytesB[44] = 127;
    const hashB = createHash('sha256').update(bytesB).digest('hex');
    const rowB = await getOrCreateTestTrack(b, primary, bytesB, hashB, sharedMusicObjectPath(primary.id, hashB));
    const seenByA = await a.from('imperium_shared_music_tracks').select('id').eq('library_id', primary.id).eq('id', rowB.id).maybeSingle();
    assert.ifError(seenByA.error);
    assert.ok(seenByA.data, 'Account A must see a song uploaded by B.');
    const audioFromA = await a.storage.from('imperium-shared-music').download(rowB.object_path);
    assert.ifError(audioFromA.error);
    assert.deepEqual(Buffer.from(await audioFromA.data.arrayBuffer()), bytesB, 'Account A must play B’s shared bytes.');

    const renamed = await b.from('imperium_shared_music_tracks').update({ title: 'Updated synthetic shared title', updated_at: new Date().toISOString() }).eq('id', row.id).eq('library_id', primary.id).select('title').single();
    assert.ifError(renamed.error);
    assert.equal(renamed.data.title, 'Updated synthetic shared title', 'Either member can update common song metadata.');

    // Exercise the complete encrypted export/download/decrypt/validation path
    // against the authorized disposable library and its actual private objects.
    const allTracks = await a.from('imperium_shared_music_tracks').select('id,library_id,sha256,title,artist,object_path,content_type,byte_size,created_at,updated_at,archived_at').eq('library_id', primary.id);
    assert.ifError(allTracks.error);
    const files = new Map();
    for (const track of allTracks.data || []) {
      if (files.has(track.object_path)) continue;
      const audio = await a.storage.from('imperium-shared-music').download(track.object_path);
      assert.ifError(audio.error);
      const objectBytes = Buffer.from(await audio.data.arrayBuffer());
      assert.equal(createHash('sha256').update(objectBytes).digest('hex'), track.sha256);
      assert.equal(objectBytes.byteLength, Number(track.byte_size));
      files.set(track.object_path, { path: track.object_path, sha256: track.sha256, type: track.content_type, size: objectBytes.byteLength, data: objectBytes.toString('base64') });
    }
    const sharedPayload = { format: 'imperium-shared-music', version: 1, createdAt: new Date().toISOString(), libraryId: primary.id,
      trackCount: allTracks.data.length, objectCount: files.size,
      tracks: allTracks.data.map(track => ({ id: track.id, title: track.title, artist: track.artist || '', sha256: track.sha256,
        objectPath: track.object_path, contentType: track.content_type, byteSize: Number(track.byte_size), createdAt: track.created_at,
        updatedAt: track.updated_at, archivedAt: track.archived_at })), audioFiles: [...files.values()], complete: true };
    const encryptedShared = await encryptBackupPayload(sharedPayload, 'temporary-shared-backup-passphrase');
    const downloadedSharedFile = createEncryptedBackupFile(encryptedShared, 'synthetic-shared-library.enc');
    const reopenedSharedFile = JSON.parse(await downloadedSharedFile.blob.text());
    const decryptedShared = await decryptBackupPayload(reopenedSharedFile, 'temporary-shared-backup-passphrase');
    const validatedShared = validateSharedMusicBackup(decryptedShared, primary.id);
    assert.equal(downloadedSharedFile.filename, 'synthetic-shared-library.enc');
    assert.equal(decryptedShared.trackCount, allTracks.data.length);
    assert.equal(validatedShared.files.size, files.size, 'Every private object is integrity checked again after decryption.');

    const nonmemberRow = await getOrCreateTestTrack(a, memberOnly, bytes, hash, sharedMusicObjectPath(memberOnly.id, hash));
    const nonmemberRead = await b.storage.from('imperium-shared-music').download(nonmemberRow.object_path);
    assert.ok(nonmemberRead.error || !nonmemberRead.data, 'An authenticated nonmember cannot retrieve another test library object.');
    const nonmemberList = await b.from('imperium_shared_music_tracks').select('id').eq('library_id', memberOnly.id);
    assert.ifError(nonmemberList.error);
    assert.equal(nonmemberList.data.length, 0, 'RLS must hide rows in a library where B is not a member.');

    const anonRead = await anonymous.storage.from('imperium-shared-music').download(row.object_path);
    assert.ok(anonRead.error || !anonRead.data, 'Anonymous users cannot read shared music.');
    const anonRows = await anonymous.from('imperium_shared_music_tracks').select('id').eq('library_id', primary.id);
    assert.ok(anonRows.error || !anonRows.data?.length, 'Anonymous users cannot read shared metadata.');

    const deniedDelete = await b.from('imperium_shared_music_tracks').delete().eq('id', row.id).select('id');
    assert.ok(deniedDelete.error || !deniedDelete.data?.length, 'Shared rows cannot be permanently deleted by clients.');
    const deniedStorageDelete = await b.storage.from('imperium-shared-music').remove([row.object_path]);
    assert.ok(deniedStorageDelete.error || !deniedStorageDelete.data?.length, 'Shared audio objects cannot be permanently deleted by clients.');
    const afterDeleteAttempt = await a.storage.from('imperium-shared-music').download(row.object_path);
    assert.ifError(afterDeleteAttempt.error);

    const archived = await a.from('imperium_shared_music_tracks').update({ archived_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', row.id).select('archived_at').single();
    assert.ifError(archived.error);
    assert.ok(archived.data.archived_at);
    const restored = await b.from('imperium_shared_music_tracks').update({ archived_at: null, updated_at: new Date().toISOString() }).eq('id', row.id).select('archived_at').single();
    assert.ifError(restored.error);
    assert.equal(restored.data.archived_at, null);
  } finally {
    await a.auth.signOut(); await b.auth.signOut();
  }
});


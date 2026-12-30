import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { Upload } from 'tus-js-client';
import { matchingPrivateAudioObjects } from '../src/audioSync.js';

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
};
const ready = Object.values(config).every(Boolean);
const bucket = 'imperium-private-audio';
// Node's tus-js-client FileReader adapter requires Buffer or Readable. Browser
// uploads in src/privateAudioStorage.js continue to receive native File/Blob.
const bytes = value => Buffer.from(value);
function silentWav() {
  const sampleCount = 80, payloadSize = sampleCount;
  const wav = Buffer.alloc(44 + payloadSize, 128);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + payloadSize, 4); wav.write('WAVE', 8);
  wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(payloadSize, 40);
  return wav;
}
function resumableEndpoint() {
  const parsed = new URL(config.url);
  return parsed.hostname.endsWith('.supabase.co')
    ? `https://${parsed.hostname.slice(0, -'.supabase.co'.length)}.storage.supabase.co/storage/v1/upload/resumable`
    : `${config.url.replace(/\/$/, '')}/storage/v1/upload/resumable`;
}
async function uploadWithTus(client, userId, path, file, contentType = 'audio/mpeg') {
  const { data, error } = await client.auth.getSession();
  assert.ifError(error);
  return new Promise((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: resumableEndpoint(),
      retryDelays: [0, 100, 300],
      headers: { apikey: config.key, authorization: `Bearer ${data.session.access_token}`, 'x-upsert': 'true' },
      metadata: { bucketName: bucket, objectName: path, contentType, cacheControl: '300' },
      chunkSize: 6 * 1024 * 1024,
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      fingerprint: async () => `test:${userId}:${path}`,
      onError: reject,
      onSuccess: resolve,
    });
    upload.findPreviousUploads().then(previous => {
      if (previous.length) upload.resumeFromPreviousUpload(previous[0]);
      upload.start();
    }).catch(reject);
  });
}

test('direct Supabase Storage requests enforce private audio ownership across two accounts', {
  skip: !ready && 'Create .env.test.local with two disposable account emails and passwords. The Supabase URL and publishable key are read from .env.local.',
}, async () => {
  const client = () => createClient(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const a = client(), b = client(), aOtherDevice = client();
  const { data: authA, error: signA } = await a.auth.signInWithPassword({ email: config.emailA, password: config.passwordA });
  assert.ifError(signA);
  const { data: authB, error: signB } = await b.auth.signInWithPassword({ email: config.emailB, password: config.passwordB });
  assert.ifError(signB);
  const userA = authA.user.id, userB = authB.user.id;
  assert.notEqual(userA, userB, 'Test accounts must have different authenticated UUIDs.');
  const suffix = randomUUID(), pathA = `${userA}/audio/${suffix}-a-v1.mp3`, pathAReplacement = `${userA}/audio/${suffix}-a-v2.wav`, pathB = `${userB}/audio/${suffix}-b.mp3`;
  const stableRecordingId = `voice-${suffix}`;
  const reconciledPath = `${userA}/voice/${stableRecordingId}-0123456789abcdef0123.wav`;
  const forgedPath = `${userB}/audio/${suffix}-forged.mp3`;
  try {
    await uploadWithTus(a, userA, pathA, bytes('account-a'));
    const putB = await b.storage.from(bucket).upload(pathB, bytes('account-b'), { contentType: 'audio/mpeg' });
    assert.ifError(putB.error);
    const ownA = await a.storage.from(bucket).download(pathA);
    assert.ifError(ownA.error);
    assert.equal(await ownA.data.text(), 'account-a');
    const ownB = await b.storage.from(bucket).download(pathB);
    assert.ifError(ownB.error);
    assert.equal(await ownB.data.text(), 'account-b');

    const listA = await a.storage.from(bucket).list(`${userA}/audio`, { limit: 1000 });
    assert.ifError(listA.error);
    assert.ok(listA.data.some(item => item.name === `${suffix}-a-v1.mp3`), 'A can list its own files.');
    assert.ok(!listA.data.some(item => item.name === `${suffix}-b.mp3`), 'A’s listing must not expose B’s files.');
    const listBFromA = await a.storage.from(bucket).list(`${userB}/audio`, { limit: 1000 });
    assert.ok(listBFromA.error || !listBFromA.data?.some(item => item.name === `${suffix}-b.mp3`), 'A must not list B’s folder.');

    const crossRead = await a.storage.from(bucket).download(pathB);
    assert.ok(crossRead.error || !crossRead.data, 'A must not read B private audio.');
    const crossSigned = await a.storage.from(bucket).createSignedUrl(pathB, 60);
    assert.ok(crossSigned.error || !crossSigned.data?.signedUrl, 'A must not create a signed URL for B private audio.');
    const forged = await a.storage.from(bucket).upload(forgedPath, bytes('forged'), { contentType: 'audio/mpeg' });
    assert.ok(forged.error, 'A must not create objects inside B’s UUID folder.');
    const crossUpdate = await a.storage.from(bucket).update(pathB, bytes('tampered'), { upsert: true, contentType: 'audio/mpeg' });
    assert.ok(crossUpdate.error, 'A must not update B private audio.');
    const crossDelete = await a.storage.from(bucket).remove([pathB]);
    assert.ok(crossDelete.error || !crossDelete.data?.some(item => item.name?.includes(suffix)), 'A must not delete B private audio.');
    const verifyB = await b.storage.from(bucket).download(pathB);
    assert.ifError(verifyB.error);
    assert.equal(await verifyB.data.text(), 'account-b', 'B’s audio must remain unchanged after A’s denied operations.');

    const anonymous = client();
    const anonRead = await anonymous.storage.from(bucket).download(pathA);
    assert.ok(anonRead.error || !anonRead.data, 'Anonymous requests must not read private audio.');
    const publicUrl = anonymous.storage.from(bucket).getPublicUrl(pathA).data.publicUrl;
    const publicRead = await fetch(publicUrl);
    assert.equal(publicRead.ok, false, 'A private bucket must not serve an unauthenticated permanent public URL.');
    const anonList = await anonymous.storage.from(bucket).list(`${userA}/audio`, { limit: 1000 });
    assert.ok(anonList.error || !anonList.data?.some(item => item.name === `${suffix}-a.mp3`), 'Anonymous requests must not list private audio.');
    const anonUpload = await anonymous.storage.from(bucket).upload(`${userA}/audio/${suffix}-anon.mp3`, bytes('anonymous'), { contentType: 'audio/mpeg' });
    assert.ok(anonUpload.error, 'Anonymous requests must not upload private audio.');
    const anonUpdate = await anonymous.storage.from(bucket).update(pathA, bytes('anonymous-tamper'), { upsert: true, contentType: 'audio/mpeg' });
    assert.ok(anonUpdate.error, 'Anonymous requests must not update private audio.');
    await anonymous.storage.from(bucket).remove([pathA]);
    const verifyAfterAnonDelete = await a.storage.from(bucket).download(pathA);
    assert.ifError(verifyAfterAnonDelete.error);
    assert.equal(await verifyAfterAnonDelete.data.text(), 'account-a', 'Anonymous delete attempts must not alter the owner’s audio.');
    // Replacement uses a new immutable path, then the old path is removed only
    // after the new object is present and readable. This avoids stale CDN data.
    const replacementAudio = silentWav();
    await uploadWithTus(a, userA, pathAReplacement, replacementAudio, 'audio/wav');
    const verifyReplacement = await a.storage.from(bucket).download(pathAReplacement);
    assert.ifError(verifyReplacement.error);
    const replacementBytes = Buffer.from(await verifyReplacement.data.arrayBuffer());
    assert.deepEqual(replacementBytes, replacementAudio, 'The verified replacement retains its playable WAV bytes.');
    const sameAccountOnAnotherDevice = await aOtherDevice.auth.signInWithPassword({ email: config.emailA, password: config.passwordA });
    assert.ifError(sameAccountOnAnotherDevice.error);
    const crossDeviceRead = await aOtherDevice.storage.from(bucket).download(pathAReplacement);
    assert.ifError(crossDeviceRead.error);
    assert.deepEqual(Buffer.from(await crossDeviceRead.data.arrayBuffer()), replacementAudio, 'A separate authenticated client for the same account can retrieve the synchronized WAV file.');
    await uploadWithTus(a, userA, reconciledPath, replacementAudio, 'audio/wav');
    const voiceObjects = await a.storage.from(bucket).list(`${userA}/voice`, { limit: 1000 });
    assert.ifError(voiceObjects.error);
    const matches = matchingPrivateAudioObjects({ fileId: stableRecordingId, category: 'voice' }, voiceObjects.data.map(item => ({ ...item, path: `${userA}/voice/${item.name}` })), userA);
    assert.equal(matches.length, 1, 'The exact stable voice ID and category can be reconciled to one account-owned cloud object.');
    const voiceSigned = await aOtherDevice.storage.from(bucket).createSignedUrl(matches[0].path, 60);
    assert.ifError(voiceSigned.error);
    assert.equal((await fetch(voiceSigned.data.signedUrl)).ok, true, 'A second client for the same account can create a fresh playback URL for a reconciled voice recording.');
    const accountBVoiceRead = await b.storage.from(bucket).download(matches[0].path);
    assert.ok(accountBVoiceRead.error || !accountBVoiceRead.data, 'The second account cannot read the reconciled voice file.');
    const removePrevious = await a.storage.from(bucket).remove([pathA]);
    assert.ifError(removePrevious.error);
    assert.ok(removePrevious.data?.length, 'The previous version should be removed after its replacement verifies.');
    const oldVersionLink = await a.storage.from(bucket).createSignedUrl(pathA, 60);
    assert.ok(oldVersionLink.error || !oldVersionLink.data?.signedUrl, 'A removed version must not receive a new playback URL.');
    const listAfterReplace = await a.storage.from(bucket).list(`${userA}/audio`, { limit: 1000 });
    assert.ifError(listAfterReplace.error);
    assert.ok(!listAfterReplace.data.some(item => item.name === `${suffix}-a-v1.mp3`), 'The replaced version must be absent from the owner listing.');

    const shortLink = await a.storage.from(bucket).createSignedUrl(pathAReplacement, 2);
    assert.ifError(shortLink.error);
    assert.ok(shortLink.data?.signedUrl);
    assert.equal((await fetch(shortLink.data.signedUrl)).ok, true, 'A fresh signed URL should play for the owner.');
    await new Promise(resolve => setTimeout(resolve, 2300));
    assert.equal((await fetch(shortLink.data.signedUrl)).ok, false, 'An expired signed URL must stop serving audio.');
    const refreshedLink = await a.storage.from(bucket).createSignedUrl(pathAReplacement, 60);
    assert.ifError(refreshedLink.error);
    assert.equal((await fetch(refreshedLink.data.signedUrl)).ok, true, 'The owner can refresh an expired playback URL.');
    const ownDelete = await a.storage.from(bucket).remove([pathAReplacement]);
    assert.ifError(ownDelete.error);
    assert.ok(ownDelete.data?.length, 'The owner must be able to delete their own private audio.');
    const deletedOwnLink = await a.storage.from(bucket).createSignedUrl(pathAReplacement, 60);
    assert.ok(deletedOwnLink.error || !deletedOwnLink.data?.signedUrl, 'A deleted object must not receive a new playback URL.');
  } finally {
    await a.storage.from(bucket).remove([pathA, pathAReplacement, forgedPath, reconciledPath]);
    await b.storage.from(bucket).remove([pathB]);
    await a.auth.signOut(); await b.auth.signOut(); await aOtherDevice.auth.signOut();
  }
});

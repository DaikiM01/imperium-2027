import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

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
const bytes = value => new Blob([value], { type: 'audio/mpeg' });

test('direct Supabase Storage requests enforce private audio ownership across two accounts', {
  skip: !ready && 'Create .env.test.local with two disposable account emails and passwords. The Supabase URL and publishable key are read from .env.local.',
}, async () => {
  const client = () => createClient(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const a = client(), b = client();
  const { data: authA, error: signA } = await a.auth.signInWithPassword({ email: config.emailA, password: config.passwordA });
  assert.ifError(signA);
  const { data: authB, error: signB } = await b.auth.signInWithPassword({ email: config.emailB, password: config.passwordB });
  assert.ifError(signB);
  const userA = authA.user.id, userB = authB.user.id;
  assert.notEqual(userA, userB, 'Test accounts must have different authenticated UUIDs.');
  const suffix = randomUUID(), pathA = `${userA}/audio/${suffix}-a.mp3`, pathB = `${userB}/audio/${suffix}-b.mp3`;
  const forgedPath = `${userB}/audio/${suffix}-forged.mp3`;
  try {
    const putA = await a.storage.from(bucket).upload(pathA, bytes('account-a'), { contentType: 'audio/mpeg' });
    assert.ifError(putA.error);
    const putB = await b.storage.from(bucket).upload(pathB, bytes('account-b'), { contentType: 'audio/mpeg' });
    assert.ifError(putB.error);
    const ownA = await a.storage.from(bucket).download(pathA);
    assert.ifError(ownA.error);
    assert.equal(await ownA.data.text(), 'account-a');
    const ownB = await b.storage.from(bucket).download(pathB);
    assert.ifError(ownB.error);
    assert.equal(await ownB.data.text(), 'account-b');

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
    const anonUpload = await anonymous.storage.from(bucket).upload(`${userA}/audio/${suffix}-anon.mp3`, bytes('anonymous'), { contentType: 'audio/mpeg' });
    assert.ok(anonUpload.error, 'Anonymous requests must not upload private audio.');
    const anonUpdate = await anonymous.storage.from(bucket).update(pathA, bytes('anonymous-tamper'), { upsert: true, contentType: 'audio/mpeg' });
    assert.ok(anonUpdate.error, 'Anonymous requests must not update private audio.');
    await anonymous.storage.from(bucket).remove([pathA]);
    const verifyAfterAnonDelete = await a.storage.from(bucket).download(pathA);
    assert.ifError(verifyAfterAnonDelete.error);
    assert.equal(await verifyAfterAnonDelete.data.text(), 'account-a', 'Anonymous delete attempts must not alter the owner’s audio.');
    const ownUpdate = await a.storage.from(bucket).update(pathA, bytes('account-a-updated'), { upsert: true, contentType: 'audio/mpeg' });
    assert.ifError(ownUpdate.error);
    const verifyUpdate = await a.storage.from(bucket).download(pathA);
    assert.ifError(verifyUpdate.error);
    assert.equal(await verifyUpdate.data.text(), 'account-a-updated');
    const ownDelete = await a.storage.from(bucket).remove([pathA]);
    assert.ifError(ownDelete.error);
    const deletedOwn = await a.storage.from(bucket).download(pathA);
    assert.ok(deletedOwn.error || !deletedOwn.data, 'The owner must be able to delete their own private audio.');
  } finally {
    await a.storage.from(bucket).remove([pathA, forgedPath]);
    await b.storage.from(bucket).remove([pathB]);
    await a.auth.signOut(); await b.auth.signOut();
  }
});

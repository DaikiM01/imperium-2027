import { execFileSync, spawn } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { createClient } from '@supabase/supabase-js';
import { buildAcademySeedRecord } from '../src/academyModel.js';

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

function askLine(label) {
  return new Promise((resolveAnswer, reject) => {
    const prompt = createInterface({ input: stdin, output: stdout });
    prompt.question(label).then(answer => { prompt.close(); resolveAnswer(answer.trim()); }, error => { prompt.close(); reject(error); });
  });
}

function askHidden(label) {
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') throw new Error('Run this guided setup in an interactive Terminal window. Passwords are entered with echo disabled.');
  return new Promise((resolvePassword, reject) => {
    let value = '';
    const done = error => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdout.write('\n');
      error ? reject(error) : resolvePassword(value);
    };
    const onData = chunk => {
      for (const character of chunk.toString('utf8')) {
        if (character === '\r' || character === '\n') return done();
        if (character === '\u0003') return done(new Error('Setup cancelled.'));
        if (character === '\u007f' || character === '\b') value = value.slice(0, -1);
        else if (character >= ' ') value += character;
      }
    };
    stdout.write(label);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', onData);
  });
}

async function askAccount(label) {
  const email = await askLine(`${label} email: `);
  if (!email || !email.includes('@')) throw new Error(`Enter a valid email for ${label}.`);
  const password = await askHidden(`${label} password (hidden): `);
  if (!password) throw new Error(`A password is required for ${label}.`);
  return { email, password };
}

function run(command, args, env = process.env) {
  return new Promise((resolveCode, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', env });
    child.once('error', reject);
    child.once('close', (code, signal) => resolveCode(code ?? (signal ? 1 : 1)));
  });
}

function assertPrivateGitBoundary() {
  const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  const sensitiveTracked = tracked.filter(path => /(^|\/)\.env(?:$|\.)/i.test(path) || /private-working-rules|academy-seed\.mjs|Infinite Sequence Method — Working Rules\.md/i.test(path));
  if (sensitiveTracked.length) throw new Error('Git still tracks an environment or private Academy file. Remove it from the index before continuing.');
  for (const path of ['.env.local', '.env.test.local', '.env.example', 'private-working-rules/academy-seed.mjs', 'private-working-rules/Infinite Sequence Method — Working Rules.md']) {
    try { execFileSync('git', ['check-ignore', '--quiet', path]); }
    catch { throw new Error(`Git ignore protection is missing for ${path}.`); }
  }
  execFileSync('git', ['diff', '--check'], { stdio: 'inherit' });
  execFileSync('git', ['diff', '--cached', '--check'], { stdio: 'inherit' });
}

async function assertPrivateSeedIsNotInBundle(seed, sourceDocument) {
  const assets = await readdir(resolve('dist/assets'));
  const jsFiles = assets.filter(file => file.endsWith('.js'));
  const bundle = (await Promise.all(jsFiles.map(file => readFile(resolve('dist/assets', file), 'utf8')))).join('\n');
  const probes = [];
  const collect = value => {
    if (typeof value === 'string') {
      if (value.trim().length >= 60) probes.push(value.trim());
    } else if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') Object.values(value).forEach(collect);
  };
  collect(seed);
  probes.push(...sourceDocument.split(/\r?\n/).map(line => line.trim()).filter(line => line.length >= 60));
  if ([...new Set(probes)].some(text => bundle.includes(text))) throw new Error('Private Academy text was found in a public JavaScript asset. No account was initialized.');
  if (seed.priorityPatterns?.length && bundle.includes(seed.priorityPatterns.join(','))) throw new Error('The private priority-pattern list was found in a public JavaScript asset. No account was initialized.');
}

async function signIn(supabase, account, label) {
  const { data, error } = await supabase.auth.signInWithPassword({ email: account.email, password: account.password });
  account.password = '';
  if (error || !data?.user?.id) throw new Error(`${label} sign-in failed: ${error?.message || 'No authenticated user was returned.'}`);
  return { supabase, user: data.user, label };
}

async function writeAcademy(target, seed, sourceDocument) {
  const { data: existing, error: readError } = await target.supabase.from('imperium_research')
    .select('record').eq('user_id', target.user.id).eq('record_id', 'academy').maybeSingle();
  if (readError) throw new Error(`${target.label} Academy read failed: ${readError.message}`);
  const record = buildAcademySeedRecord(existing?.record, seed, sourceDocument);
  const { error } = await target.supabase.from('imperium_research').upsert({
    user_id: target.user.id, record_id: 'academy', record,
  }, { onConflict: 'user_id,record_id' });
  if (error) throw new Error(`${target.label} Academy initialization failed: ${error.message}`);
}

async function main() {
  if (execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim() !== 'infinite-sequence-academy') {
    throw new Error('Switch to the infinite-sequence-academy branch before running this procedure.');
  }
  const envFile = parseEnv(await readFile(resolve('.env.local'), 'utf8'));
  const url = envFile.VITE_SUPABASE_URL;
  const key = envFile.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (url !== 'https://uuixvkwplejeirsmrfci.supabase.co') throw new Error('The existing IMPERIUM Supabase project URL is missing or does not match.');
  if (!key?.startsWith('sb_publishable_') || /service_role|sb_secret_/i.test(key)) throw new Error('A Supabase publishable key is required. Service-role and secret keys are refused.');

  stdout.write('This guided procedure never creates users, changes Supabase Auth settings, or deploys.\n');
  stdout.write('First enter two disposable Supabase test accounts. Sign into the local app once with each beforehand so both workspace rows exist.\n');
  const testA = await askAccount('Disposable privacy test account A');
  const testB = await askAccount('Disposable privacy test account B');
  if (testA.email.toLowerCase() === testB.email.toLowerCase()) throw new Error('The two privacy test accounts must be different users.');

  const testEnv = {
    ...process.env,
    IMPERIUM_TEST_SUPABASE_URL: url,
    IMPERIUM_TEST_SUPABASE_PUBLISHABLE_KEY: key,
    IMPERIUM_TEST_USER_A_EMAIL: testA.email,
    IMPERIUM_TEST_USER_A_PASSWORD: testA.password,
    IMPERIUM_TEST_USER_B_EMAIL: testB.email,
    IMPERIUM_TEST_USER_B_PASSWORD: testB.password,
  };
  stdout.write('\nRunning the full test suite. The direct two-account Supabase CRUD test is included. Academy initialization is blocked unless every test passes.\n');
  let tests;
  try { tests = await run('npm', ['test'], testEnv); }
  finally {
    testA.password = ''; testB.password = '';
    for (const name of Object.keys(testEnv)) if (name.startsWith('IMPERIUM_TEST_')) delete testEnv[name];
  }
  if (tests !== 0) throw new Error('Tests failed or privacy verification did not pass. No Academy content was uploaded.');

  stdout.write('\nRunning the production build.\n');
  if (await run('npm', ['run', 'build']) !== 0) throw new Error('Production build failed. No Academy content was uploaded.');

  const [{ default: seed }, sourceDocument] = await Promise.all([
    import('../private-working-rules/academy-seed.mjs'),
    readFile(resolve('private-working-rules/Infinite Sequence Method — Working Rules.md'), 'utf8'),
  ]);
  assertPrivateGitBoundary();
  await assertPrivateSeedIsNotInBundle(seed, sourceDocument);
  stdout.write(`Preflight passed: ${seed.books.length} Academy books, ${seed.books.reduce((sum, book) => sum + book.chapters.length, 0)} chapters, ${seed.books.reduce((sum, book) => sum + book.chapters.reduce((count, chapter) => count + chapter.lessons.length, 0), 0)} lessons. Private text is absent from public assets.\n`);

  stdout.write('\nNow enter the two existing accounts that should each receive a separate private Academy copy. No user will be created.\n');
  const personal = await askAccount('Personal account');
  const cousin = await askAccount('Cousin account');
  const testEmails = new Set([testA.email.toLowerCase(), testB.email.toLowerCase()]);
  if (testEmails.has(personal.email.toLowerCase()) || testEmails.has(cousin.email.toLowerCase())) throw new Error('Use the existing personal and cousin accounts here; do not use either disposable test account.');
  if (personal.email.toLowerCase() === cousin.email.toLowerCase()) throw new Error('The Academy must be initialized for two different accounts.');

  const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
  const targets = [];
  try {
    targets.push(await signIn(createClient(url, key, options), personal, 'Personal account'));
    targets.push(await signIn(createClient(url, key, options), cousin, 'Cousin account'));
    if (targets[0].user.id === targets[1].user.id) throw new Error('Both email addresses resolved to the same Supabase UUID. No Academy was uploaded.');
    const personalConfirm = await askLine(`Type ${targets[0].user.email || personal.email} to confirm the personal account target: `);
    const cousinConfirm = await askLine(`Type ${targets[1].user.email || cousin.email} to confirm the cousin account target: `);
    if (personalConfirm.toLowerCase() !== (targets[0].user.email || personal.email).toLowerCase() || cousinConfirm.toLowerCase() !== (targets[1].user.email || cousin.email).toLowerCase()) {
      throw new Error('Account confirmation did not match. No Academy content was uploaded.');
    }
    await writeAcademy(targets[0], seed, sourceDocument);
    stdout.write('Personal account Academy initialized.\n');
    await writeAcademy(targets[1], seed, sourceDocument);
    stdout.write('Cousin account Academy initialized separately.\n');
    stdout.write('Both copies are owned by different authenticated Supabase UUIDs. This procedure did not commit, push, merge, or deploy.\n');
  } finally {
    await Promise.all(targets.map(target => target.supabase.auth.signOut({ scope: 'local' }).catch(() => {})));
    personal.password = ''; cousin.password = '';
  }
}

main().catch(error => {
  stdout.write(`Guided Academy setup stopped: ${error.message}\n`);
  process.exitCode = 1;
});

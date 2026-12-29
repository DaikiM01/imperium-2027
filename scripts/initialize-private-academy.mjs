import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { createClient } from '@supabase/supabase-js';
import { buildAcademySeedRecord } from '../src/academyModel.js';

function parseEnv(source) {
  const result = {};
  for (const line of source.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    result[match[1]] = value;
  }
  return result;
}

function promptHidden(label) {
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') throw new Error('Run this command in an interactive terminal so the password can be entered without echo.');
  return new Promise((resolvePassword, reject) => {
    stdout.write(label);
    let value = '';
    stdin.setRawMode(true);
    stdin.resume();
    const done = error => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdout.write('\n');
      error ? reject(error) : resolvePassword(value);
    };
    const onData = chunk => {
      for (const character of chunk.toString('utf8')) {
        if (character === '\r' || character === '\n') return done();
        if (character === '\u0003') return done(new Error('Cancelled.'));
        if (character === '\u007f' || character === '\b') value = value.slice(0, -1);
        else if (character >= ' ') value += character;
      }
    };
    stdin.on('data', onData);
  });
}

async function main() {
  if (process.env.IMPERIUM_PRIVATE_SEED_SECURITY_VERIFIED !== '1') {
    throw new Error('Refusing to upload the private Academy. First apply the account-isolation migration and pass the two-account direct API test, then rerun with IMPERIUM_PRIVATE_SEED_SECURITY_VERIFIED=1.');
  }
  const envFile = parseEnv(await readFile(resolve('.env.local'), 'utf8'));
  const url = process.env.VITE_SUPABASE_URL || envFile.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || envFile.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.');

  const seedPath = resolve('private-working-rules/academy-seed.mjs');
  const sourcePath = resolve('private-working-rules/Infinite Sequence Method — Working Rules.md');
  const [{ default: seed }, sourceDocument] = await Promise.all([import(seedPath), readFile(sourcePath, 'utf8')]);
  const readline = createInterface({ input: stdin, output: stdout });
  const email = (await readline.question('Account email to initialize: ')).trim();
  readline.close();
  const password = await promptHidden('Password (hidden): ');
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  try {
    const { data: signedIn, error: authError } = await supabase.auth.signInWithPassword({ email, password });
    if (authError) throw new Error(`Authentication failed: ${authError.message}`);
    const ownerId = signedIn.user.id;
    const accountEmail = signedIn.user.email || email;
    stdout.write(`Authenticated account: ${accountEmail} · ${ownerId}\n`);
    const confirmation = (await new Promise(resolveConfirmation => {
      const prompt = createInterface({ input: stdin, output: stdout });
      prompt.question('Retype that account email to confirm this private seed target: ', answer => { prompt.close(); resolveConfirmation(answer.trim()); });
    }));
    if (confirmation !== accountEmail) throw new Error('Confirmation did not match the authenticated account. No data was written.');

    const { data: existingRow, error: readError } = await supabase.from('imperium_research')
      .select('record').eq('user_id', ownerId).eq('record_id', 'academy').maybeSingle();
    if (readError) throw new Error(`Could not read the account-private Academy record: ${readError.message}`);
    const nextRecord = buildAcademySeedRecord(existingRow?.record, seed, sourceDocument);
    if (nextRecord === existingRow?.record) {
      stdout.write('The account already has this seed version. No changes were made.\n');
      return;
    }
    const { error: writeError } = await supabase.from('imperium_research').upsert({
      user_id: ownerId, record_id: 'academy', record: nextRecord,
    }, { onConflict: 'user_id,record_id' });
    if (writeError) throw new Error(`The private seed was not saved: ${writeError.message}`);
    stdout.write(`Initialized ${seed.books.length} Academy books on the authenticated account. No service-role credential was used.\n`);
  } finally {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  }
}

main().catch(error => {
  stdout.write(`Private Academy initialization stopped: ${error.message}\n`);
  process.exitCode = 1;
});

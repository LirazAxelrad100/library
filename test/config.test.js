/* The one place the settings live.
 *
 * Rescued from test/vault.test.js when the vault importer was removed: the
 * importer is gone, this is not. A publishable key typed from memory into one
 * endpoint instead of copied once made Supabase reject a real session, and the
 * app told someone who was signed in to sign in. The symptom pointed at the
 * session; the cause was a constant written down twice.
 *
 * So: every endpoint reads lib/supabase.js, which reads config.js, which is the
 * file the browser itself loads. Nothing in api/ may write a key down again.
 * This walks the folder rather than naming files, so a new endpoint is covered
 * the day it is added.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('the endpoints and the browser agree on which Supabase project this is', () => {
  const config = fs.readFileSync(path.join(root, 'config.js'), 'utf8');
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = require('../lib/supabase.js');

  assert.ok(config.includes(SUPABASE_URL), 'config.js does not hold this URL');
  assert.ok(config.includes(SUPABASE_ANON_KEY), 'config.js does not hold this key');
  assert.ok(SUPABASE_ANON_KEY.startsWith('sb_publishable_'),
    'only the publishable key belongs in a public repo');
});

test('no endpoint writes a Supabase key down instead of reading config.js', () => {
  const dir = path.join(root, 'api');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
  assert.ok(files.length, 'there are no endpoints to check — has api/ moved?');
  for (const name of files) {
    const source = fs.readFileSync(path.join(dir, name), 'utf8');
    assert.ok(!/sb_publishable_[A-Za-z0-9_-]/.test(source),
      `api/${name} writes a key down again instead of reading config.js`);
  }
});

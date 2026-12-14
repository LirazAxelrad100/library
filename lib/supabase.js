/* Which Supabase project the server-side code talks to.
 *
 * Read out of `config.js` rather than written down again here, because
 * `config.js` is what the browser loads — so the two can never drift apart.
 *
 * They did drift, once, and it cost the first run of the vault import: the key
 * was typed into api/scan.js from memory instead of copied, so Supabase was
 * asked "is this session real?" with a key from no project at all and answered
 * no. The app said "Sign in first" to someone who was signed in. One file now.
 *
 * Nothing secret lives here. The publishable key is designed to be public and
 * the repo is public; row level security is what protects the data.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');

function read(name) {
  const source = fs.readFileSync(path.join(__dirname, '..', 'config.js'), 'utf8');
  const found = new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`).exec(source);
  if (!found) throw new Error(`config.js has no ${name}`);
  return found[1];
}

module.exports = {
  SUPABASE_URL: read('SUPABASE_URL'),
  SUPABASE_ANON_KEY: read('SUPABASE_ANON_KEY'),
};

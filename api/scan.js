/* /api/scan — read the Obsidian vault off this machine's disk.
 *
 * Why this exists at all: a browser is never told where on disk a file lives.
 * Drop a file into a web page and it gets the bytes and the name, never the
 * path — that is a browser security rule, the same one that makes the old
 * clipper route through a local helper. So importing a folder needs something
 * running locally that can read it.
 *
 * Why it only reads: the browser is already signed in to Supabase and does all
 * the writing itself, exactly as it does when you save a page by hand. This
 * endpoint never sees a password and holds no key — it hands back JSON and
 * that is all it can do.
 *
 * LOCAL ONLY. It refuses on Vercel and refuses any request that did not come in
 * on 127.0.0.1. The deployed copy of this app has no business reading anyone's
 * disk, and the file would be deployed whether or not it did anything, so the
 * refusal is written down rather than assumed.
 */

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { scanVault } = require('../lib/vault.js');

const { SUPABASE_URL, SUPABASE_ANON_KEY } = require('../lib/supabase.js');

/** Where the vault is. Set VAULT_PATH to move it; the browser never says. */
function vaultPath() {
  return process.env.VAULT_PATH || path.join(os.homedir(), 'Documents', 'Obsidian Vault');
}

/** Same check as /api/extract: a real session, verified against Supabase. */
async function signedIn(req) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return false;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, authorization: auth },
  });
  return r.ok;
}

/** True only for a request that arrived on the loopback address. */
function isLocalRequest(req) {
  if (process.env.VERCEL || process.env.VERCEL_ENV) return false;
  const host = String(req.headers.host || '').split(':')[0].toLowerCase();
  return host === '127.0.0.1' || host === 'localhost' || host === '[::1]' || host === '::1';
}

module.exports = async function handler(req, res) {
  if (!isLocalRequest(req)) {
    res.status(403).json({
      error: 'The importer only runs on your own machine. '
        + 'Start it with `npm run dev` and open http://127.0.0.1:4242.',
    });
    return;
  }
  if (!(await signedIn(req))) {
    res.status(401).json({ error: 'Sign in first' });
    return;
  }

  const root = vaultPath();
  let stat;
  try {
    stat = fs.statSync(root);
  } catch {
    res.status(404).json({ error: `No vault at ${root}. Set VAULT_PATH to where it lives.` });
    return;
  }
  if (!stat.isDirectory()) {
    res.status(400).json({ error: `${root} is not a folder.` });
    return;
  }

  const { items, skipped, byName } = scanVault(root);

  // Grouped counts, so the import screen can offer whole folders at a time
  // rather than 260 checkboxes.
  const groups = {};
  for (const item of items) {
    const g = (groups[item.group] ||= { name: item.group, count: 0, words: 0, articles: 0, notes: 0 });
    g.count += 1;
    g.words += item.words;
    if (item.kind === 'article') g.articles += 1; else g.notes += 1;
  }

  res.status(200).json({
    root,
    items,
    skipped,
    byName,
    groups: Object.values(groups).sort((a, b) => b.count - a.count),
  });
};

module.exports.isLocalRequest = isLocalRequest;
module.exports.vaultPath = vaultPath;

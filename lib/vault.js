/* Reading the Obsidian vault.
 *
 * Phase 2: the vault is the only thing being imported. Downloads was surveyed
 * and dropped on purpose — 113 files, most of them invoices, passport scans and
 * other admin that has no business in a library of things worth keeping.
 *
 * Two rules shape everything here:
 *
 * 1. FLAT. The vault's folders do not become structure. They survive as tags
 *    at most, and several of them not even that. Folders are the thing that
 *    made the vault stop being used; importing them would import the problem.
 *
 * 2. IDEMPOTENT. Every item's id is derived from its path inside the vault, so
 *    running the import twice imports nothing twice. This is not a nicety: the
 *    first run of a 272-note import will be wrong about something, and being
 *    able to fix the mapping and run it again is how that gets sorted out.
 *
 * Nothing in the vault is written to, moved or deleted. It is read and left
 * exactly as it was found.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { splitFrontmatter, asList, asDate } = require('./frontmatter.js');

/** Folders that are machinery, not content. */
const SKIP_DIRS = new Set(['.obsidian', '.trash', '.git', 'templates', '_to_delete']);

/** Obsidian's own boilerplate, and the old clipper's working files. */
const SKIP_FILES = new Set([
  'welcome.md',
  'obsidian cheat sheet.md',
  'claude.md',
  'clipper-inbox.md',
]);

/* Folder names that say nothing about the content. `raw` is just the clipper's
 * dumping ground; `clippings`, `items`, `import` and `hebrew` are containers
 * inside one project's working folder. Tagging by these would add noise to
 * every single item, which is the opposite of what a tag is for. */
const DULL_FOLDERS = new Set([
  'raw', 'clippings', 'items', 'import', 'hebrew', 'images', 'templates', '_to_delete',
]);

/* Which folder wins when the same note name appears in two of them. Her own
 * synthesized WIKI page is what a bare [[link]] means; the raw clipping it came
 * from is cited by full path. `shebuilld-seeds` is another project's working
 * copy of the same material and never wins. */
const GROUP_RANK = { WIKI: 0, raw: 1, 'shebuilld-seeds': 2 };

/** Tags carried by so many notes that they tell you nothing. */
const DULL_TAGS = new Set(['clippings', 'clipping']);

/**
 * One id per path inside the vault, stable across runs.
 * Prefixed so a glance at the database says where a row came from.
 */
function idFor(relpath) {
  const hash = crypto.createHash('sha1').update(relpath).digest('hex');
  return `vault-${hash.slice(0, 20)}`;
}

/** Every .md file under root, as paths relative to it, in a stable order. */
function walk(root) {
  const found = [];
  const visit = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith('.') && entry.name !== '.obsidian') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name.toLowerCase())) continue;
        visit(full);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        found.push(path.relative(root, full));
      }
    }
  };
  visit(root);
  return found;
}

/** The top-level folder a note sits in — what the import screen groups by. */
function groupOf(relpath) {
  const parts = relpath.split(path.sep);
  return parts.length > 1 ? parts[0] : '(root)';
}

/** Folder names worth keeping as tags. Never more than two, never the dull ones. */
function folderTags(relpath) {
  return relpath.split(path.sep).slice(0, -1)
    .map((name) => name.trim().toLowerCase())
    .filter((name) => name && !DULL_FOLDERS.has(name))
    .slice(0, 2);
}

/** `[[Some Page|shown]]`, `[[folder/Some Page#heading]]` → `folder/Some Page`. */
function linkTarget(raw) {
  return String(raw)
    .replace(/^\[\[/, '').replace(/\]\]$/, '')
    .split('|')[0]
    .split('#')[0]
    .trim();
}

/** Every [[wiki link]] in the frontmatter's `related` and in the body. */
function wikiLinks(data, body) {
  const found = [];
  for (const raw of asList(data.related)) found.push(linkTarget(raw));
  for (const match of String(body).match(/\[\[[^\]\n]+\]\]/g) || []) {
    found.push(linkTarget(match));
  }
  return [...new Set(found.filter(Boolean))];
}

/** The first real sentence, for the import screen to show. */
function opening(body) {
  return String(body)
    .replace(/^#.*$/gm, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[\[([^\]|]+)(\|[^\]]*)?\]\]/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#*_>`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

/* The first heading in the body, when it actually reads like a title.
 *
 * Most WIKI pages carry no `title:` in their frontmatter — the title is the
 * `# heading` at the top. Taking it blindly makes things worse, though: some
 * pages open with a date and some with a bare URL, so `Mindstorms` would have
 * become `*December 1, 2004*` and a Pema Chödrön page would have become a
 * lionsroar.com address. Hence the guards. Anything that does not clearly read
 * as a title is refused, and the filename is used instead — a plain filename is
 * a worse title than a good heading but a better one than a wrong guess.
 */
const MONTHS = /^(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d/i;

function headingTitle(body) {
  // `[ \t]` and not `\s`: \s matches a newline, so `# ` on its own line would
  // reach down and take the next line as the title.
  const found = /^#[ \t]+(.+)$/m.exec(String(body));
  if (!found) return null;
  const text = found[1].trim()
    .replace(/[*_`]/g, '')
    .replace(/^\[(.*)\]\(.*\)$/, '$1')      // a heading that is one link
    .trim();
  if (!text) return null;
  if (/^https?:\/\//i.test(text)) return null;       // a bare address
  if (/^[\d\s.,/-]+$/.test(text)) return null;       // only digits and punctuation
  if (MONTHS.test(text)) return null;                // a date
  if (text.length < 3 || text.length > 120) return null;
  return text;
}

/**
 * Read one note into the shape the `items` table wants.
 * Returns null for a file that is not worth a row.
 */
function readNote(root, relpath) {
  const full = path.join(root, relpath);
  let text;
  let stat;
  try {
    text = fs.readFileSync(full, 'utf8');
    stat = fs.statSync(full);
  } catch {
    return null;
  }

  const { data, body } = splitFrontmatter(text);
  const trimmed = body.trim();
  const basename = path.basename(relpath, '.md');

  // A note with no frontmatter worth keeping and no body is an empty file.
  if (!trimmed && !data.title) return null;

  const sourceUrl = String(data.source || data.source_url || '').trim() || null;

  // `created` is the vault's own record of when this was saved, and it is worth
  // more than today's date: phase 5 wants to line the library up against the
  // diary week by week. The file's own timestamp is the fallback.
  const created = asDate(data.created) || asDate(data.date) || asDate(data.saved)
    || stat.mtime.toISOString().slice(0, 10);

  const group = groupOf(relpath);

  // WIKI pages are her own writing — she already decided each one was worth
  // making, so they do not need reviewing again. Everything else lands in the
  // inbox, which is what an inbox is for.
  const status = group === 'WIKI' ? 'kept' : 'inbox';

  const tags = [...new Set([
    ...asList(data.tags).map((t) => t.replace(/^#/, '').trim().toLowerCase()),
    ...folderTags(relpath),
  ].filter((t) => t && !DULL_TAGS.has(t)))];

  return {
    id: idFor(relpath),
    relpath,
    group,
    // An item with a source URL is a clipped page; one without is her own note.
    kind: sourceUrl ? 'article' : 'note',
    // Frontmatter first, then the body's own heading, then the filename.
    title: String(data.title || '').trim() || headingTitle(trimmed) || basename,
    // The clipper wrote authors as wiki links — author: "[[Liraz Axelrad]]".
    author: linkTarget(String(data.author || '').trim()) || null,
    source_url: sourceUrl,
    source_date: asDate(data.published) || asDate(data.posted) || null,
    // The vault file stays exactly where it is. This records where that is.
    file_path: full,
    body: trimmed,
    // Only a real `why` counts. A site's own `description` is marketing copy,
    // not a reason for keeping something, and faking this field would hollow
    // out the one field the whole library is built around.
    why: String(data.why || '').trim(),
    status,
    created_at: `${created}T12:00:00Z`,
    tags,
    links: wikiLinks(data, body),
    words: trimmed ? trimmed.split(/\s+/).length : 0,
    opening: opening(trimmed),
  };
}

/**
 * Scan a vault.
 * Returns the items, the files deliberately left out, and a lookup from every
 * name a [[wiki link]] might use to the id it points at.
 */
function scanVault(root) {
  const items = [];
  const skipped = [];

  for (const relpath of walk(root)) {
    if (SKIP_FILES.has(path.basename(relpath).toLowerCase())) {
      skipped.push({ relpath, reason: 'boilerplate' });
      continue;
    }
    const note = readNote(root, relpath);
    if (!note) { skipped.push({ relpath, reason: 'empty' }); continue; }
    items.push(note);
  }

  // Obsidian resolves [[a link]] by basename first and by path second, so both
  // are offered.
  //
  // 54 basenames appear more than once, 44 of them as a WIKI page and the raw
  // clipping it was written from. The vault's own convention settles which is
  // meant: WIKI pages link to each other by bare name and cite their source
  // with the full path — `Raw: [[raw/Work-PM-AI/Bookmark This…]]`. So a bare
  // name goes to the WIKI page, and a path always wins over a bare name.
  const byName = new Map();
  const rank = (group) => GROUP_RANK[group] ?? 99;

  for (const item of items) {
    const withoutExt = item.relpath.replace(/\.md$/i, '');
    byName.set(withoutExt.toLowerCase(), item.id);   // full path: never ambiguous
  }
  const bases = new Map();
  for (const item of items) {
    const base = path.basename(item.relpath, '.md').toLowerCase();
    const held = bases.get(base);
    if (!held || rank(item.group) < rank(held.group)) bases.set(base, item);
  }
  for (const [base, item] of bases) {
    if (!byName.has(base)) byName.set(base, item.id);
  }

  return { items, skipped, byName: Object.fromEntries(byName) };
}

module.exports = {
  scanVault, readNote, walk, idFor, groupOf, folderTags, headingTitle,
  linkTarget, wikiLinks, opening,
  SKIP_DIRS, SKIP_FILES, DULL_FOLDERS, DULL_TAGS, GROUP_RANK,
};

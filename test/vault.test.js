/* Phase 2 — reading an Obsidian vault.
 *
 * Built against a throwaway vault in the temp folder, never the real one: a
 * test that depends on 260 of her notes staying exactly as they are would start
 * failing the next time she writes something. The shapes below were taken from
 * the real vault first and then written down here.
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { splitFrontmatter, asList, asDate } = require('../lib/frontmatter.js');
const {
  scanVault, readNote, walk, idFor, groupOf, folderTags, linkTarget, wikiLinks,
} = require('../lib/vault.js');

// ----------------------------------------------------------------- a vault

function makeVault(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'library-vault-'));
  for (const [relpath, text] of Object.entries(files)) {
    const full = path.join(root, relpath);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
  }
  return root;
}

const CLIPPING = `---
title: "Making Sense of Samādhi"
source: "https://example.com/p/samadhi"
author: "[[Currents of Dhamma]]"
published: 2026-09-12
created: 2026-09-14
description:
tags:
  - "clippings"
---
So far I have painted the two main schools of thought.
`;

const WIKI_PAGE = `---
tags: [ai, learning, pm]
created: 2026-08-17
updated: 2026-08-17
source_type: external
related: [[samadhi-notes]]
---

# AI Learning Path

The bottleneck is not access, it is sequence.

## Source
Raw: [[raw/buddhism/Making Sense of Samādhi]]
`;

// -------------------------------------------------------------- frontmatter

test('a quoted scalar loses its quotes and keeps its content', () => {
  const { data } = splitFrontmatter(CLIPPING);
  assert.equal(data.title, 'Making Sense of Samādhi');
  assert.equal(data.source, 'https://example.com/p/samadhi');
});

test('a key with nothing after it is null, not an empty string pretending to be a value', () => {
  const { data } = splitFrontmatter(CLIPPING);
  assert.equal(data.description, null);
});

test('a block list and an inline list both come back as a list', () => {
  assert.deepEqual(splitFrontmatter(CLIPPING).data.tags, ['clippings']);
  assert.deepEqual(splitFrontmatter(WIKI_PAGE).data.tags, ['ai', 'learning', 'pm']);
});

test('a wiki link in a value is kept whole, brackets and all', () => {
  assert.equal(splitFrontmatter(WIKI_PAGE).data.related, '[[samadhi-notes]]');
});

test('the body starts after the closing fence, not inside it', () => {
  const { body } = splitFrontmatter(CLIPPING);
  assert.ok(body.startsWith('So far I have painted'));
  assert.ok(!body.includes('---'));
});

test('a note with no frontmatter is all body', () => {
  const { data, body } = splitFrontmatter('Just a thought.\n');
  assert.deepEqual(data, {});
  assert.equal(body, 'Just a thought.\n');
});

test('an unterminated frontmatter block is treated as text, not silently eaten', () => {
  const { body } = splitFrontmatter('---\ntitle: "Oops"\nand then nothing closes it\n');
  assert.ok(body.includes('title: "Oops"'));
});

test('a comma inside quotes does not split a list', () => {
  const { data } = splitFrontmatter('---\ntags: ["grief, loss", practice]\n---\nx\n');
  assert.deepEqual(data.tags, ['grief, loss', 'practice']);
});

test('only a real date survives; a blank or a word becomes null', () => {
  assert.equal(asDate('2026-08-16'), '2026-08-16');
  assert.equal(asDate('2026-08-16T09:00:00Z'), '2026-08-16');
  assert.equal(asDate(''), null);
  assert.equal(asDate('soon'), null);
  assert.equal(asDate(null), null);
  assert.equal(asDate('2026-13-45'), null);          // would be rejected by Postgres
});

test('asList flattens every shape a key can hold', () => {
  assert.deepEqual(asList(null), []);
  assert.deepEqual(asList(''), []);
  assert.deepEqual(asList('one'), ['one']);
  assert.deepEqual(asList(['a', 'b']), ['a', 'b']);
});

// -------------------------------------------------------------- wiki links

test('a wiki link is stripped of its display text and its heading', () => {
  assert.equal(linkTarget('[[Some Page]]'), 'Some Page');
  assert.equal(linkTarget('[[Some Page|shown instead]]'), 'Some Page');
  assert.equal(linkTarget('[[folder/Some Page#a heading]]'), 'folder/Some Page');
});

test('links are collected from the frontmatter and the body, without repeats', () => {
  const { data, body } = splitFrontmatter(WIKI_PAGE);
  const links = wikiLinks(data, body);
  assert.deepEqual(links, ['samadhi-notes', 'raw/buddhism/Making Sense of Samādhi']);
});

// ------------------------------------------------------------------ a note

test('a clipping becomes an article and a note of her own becomes a note', () => {
  const root = makeVault({
    'raw/buddhism/Making Sense of Samādhi.md': CLIPPING,
    'WIKI/ai-learning-path.md': WIKI_PAGE,
  });
  const clip = readNote(root, path.join('raw', 'buddhism', 'Making Sense of Samādhi.md'));
  const page = readNote(root, path.join('WIKI', 'ai-learning-path.md'));
  assert.equal(clip.kind, 'article');
  assert.equal(page.kind, 'note');
});

test('the author is unwrapped from its wiki link', () => {
  const root = makeVault({ 'raw/x.md': CLIPPING });
  assert.equal(readNote(root, 'raw/x.md').author, 'Currents of Dhamma');
});

test('the vault keeps its own dates: created_at is when it was saved, not today', () => {
  const root = makeVault({ 'raw/x.md': CLIPPING });
  const note = readNote(root, 'raw/x.md');
  assert.ok(note.created_at.startsWith('2026-09-14'), note.created_at);
  assert.equal(note.source_date, '2026-09-12');       // published, which is different
});

test('a note with no title falls back to its filename', () => {
  const root = makeVault({ 'raw/Ajahn Sucitto retreat.md': 'Some talk notes.\n' });
  assert.equal(readNote(root, 'raw/Ajahn Sucitto retreat.md').title, 'Ajahn Sucitto retreat');
});

test('why is only ever her own, never the site\'s description', () => {
  const root = makeVault({
    'raw/x.md': '---\ntitle: "X"\ndescription: "Subscribe to our newsletter!"\n---\nbody\n',
    'raw/y.md': '---\ntitle: "Y"\nwhy: "the bit about sequence"\n---\nbody\n',
  });
  assert.equal(readNote(root, 'raw/x.md').why, '');
  assert.equal(readNote(root, 'raw/y.md').why, 'the bit about sequence');
});

test('the original is recorded where it actually lives and is not touched', () => {
  const root = makeVault({ 'raw/x.md': CLIPPING });
  const before = fs.readFileSync(path.join(root, 'raw/x.md'), 'utf8');
  const note = readNote(root, 'raw/x.md');
  assert.equal(note.file_path, path.join(root, 'raw/x.md'));
  assert.equal(fs.readFileSync(path.join(root, 'raw/x.md'), 'utf8'), before);
});

// ------------------------------------------------------------------- tags

test('a folder becomes a tag, but only when the folder name says something', () => {
  assert.deepEqual(folderTags(path.join('raw', 'buddhism', 'x.md')), ['buddhism']);
  assert.deepEqual(folderTags(path.join('raw', 'x.md')), []);          // `raw` says nothing
  assert.deepEqual(folderTags('x.md'), []);
  assert.deepEqual(folderTags(path.join('WIKI', 'x.md')), ['wiki']);
});

test('the clippings tag is dropped — every clipping has it, so it tells you nothing', () => {
  const root = makeVault({ 'raw/buddhism/x.md': CLIPPING });
  assert.deepEqual(readNote(root, path.join('raw', 'buddhism', 'x.md')).tags, ['buddhism']);
});

// ------------------------------------------------------------------ a scan

test('the vault is read whole, and its machinery is left out', () => {
  const root = makeVault({
    'raw/buddhism/a.md': CLIPPING,
    'WIKI/b.md': WIKI_PAGE,
    'Welcome.md': 'Obsidian says hello\n',
    'Obsidian Cheat Sheet.md': 'shortcuts\n',
    'clipper-inbox.md': '- a clip\n',
    'templates/note.md': '{{title}}\n',
    '.obsidian/app.json': '{}',
    'raw/empty.md': '   \n',
    'images/a.png': 'not markdown',
  });
  const { items, skipped } = scanVault(root);
  assert.deepEqual(items.map((i) => i.relpath).sort(),
    [path.join('WIKI', 'b.md'), path.join('raw', 'buddhism', 'a.md')]);
  assert.ok(skipped.some((s) => s.reason === 'empty'));
  assert.ok(skipped.some((s) => s.relpath === 'Welcome.md'));
});

test('an id is the same every run, so importing twice imports nothing twice', () => {
  const files = { 'raw/buddhism/a.md': CLIPPING, 'WIKI/b.md': WIKI_PAGE };
  const first = scanVault(makeVault(files)).items.map((i) => i.id);
  const second = scanVault(makeVault(files)).items.map((i) => i.id);
  assert.deepEqual(first, second);
  assert.equal(new Set(first).size, first.length);
  assert.notEqual(idFor('raw/a.md'), idFor('raw/b.md'));
});

test('her own page wins a name it shares with the clipping it was written from', () => {
  const root = makeVault({
    'raw/buddhism/Mindstorms.md': CLIPPING,
    'WIKI/Mindstorms.md': WIKI_PAGE,
    'shebuilld-seeds/items/Mindstorms.md': CLIPPING,
  });
  const { items, byName } = scanVault(root);
  const wiki = items.find((i) => i.group === 'WIKI');
  assert.equal(byName.mindstorms, wiki.id);
});

test('a link written as a full path still reaches the right note', () => {
  const root = makeVault({
    'raw/buddhism/Mindstorms.md': CLIPPING,
    'WIKI/Mindstorms.md': WIKI_PAGE,
  });
  const { items, byName } = scanVault(root);
  const raw = items.find((i) => i.group === 'raw');
  assert.equal(byName['raw/buddhism/mindstorms'], raw.id);
});

test('WIKI pages are kept and everything else waits in the inbox', () => {
  const root = makeVault({ 'raw/buddhism/a.md': CLIPPING, 'WIKI/b.md': WIKI_PAGE });
  const { items } = scanVault(root);
  assert.equal(items.find((i) => i.group === 'WIKI').status, 'kept');
  assert.equal(items.find((i) => i.group === 'raw').status, 'inbox');
});

test('a folder with nothing in it scans to nothing, rather than failing', () => {
  const { items, skipped } = scanVault(makeVault({}));
  assert.deepEqual(items, []);
  assert.deepEqual(skipped, []);
});

test('a vault that is not there is reported, not thrown', () => {
  const { items } = scanVault('/no/such/vault/anywhere');
  assert.deepEqual(items, []);
});

test('every item carries only what the items table can store', () => {
  const root = makeVault({ 'raw/buddhism/a.md': CLIPPING, 'WIKI/b.md': WIKI_PAGE });
  for (const item of scanVault(root).items) {
    assert.ok(['article', 'pdf', 'image', 'file', 'note', 'doc'].includes(item.kind));
    assert.ok(['inbox', 'kept', 'archived'].includes(item.status));
    assert.equal(typeof item.title, 'string');
    assert.ok(item.title.length > 0);
    assert.ok(item.source_date === null || /^\d{4}-\d{2}-\d{2}$/.test(item.source_date));
    assert.ok(!Number.isNaN(Date.parse(item.created_at)));
  }
});

// ------------------------------------------------------- the scan endpoint

test('the scan endpoint refuses anything that did not come in on this machine', () => {
  const { isLocalRequest } = require('../api/scan.js');
  assert.equal(isLocalRequest({ headers: { host: '127.0.0.1:4242' } }), true);
  assert.equal(isLocalRequest({ headers: { host: 'localhost:4242' } }), true);
  assert.equal(isLocalRequest({ headers: { host: 'library-beta-beryl.vercel.app' } }), false);
  assert.equal(isLocalRequest({ headers: {} }), false);
});

test('walk finds markdown at every depth and ignores everything else', () => {
  const root = makeVault({
    'a.md': 'x', 'one/b.md': 'x', 'one/two/c.md': 'x',
    'one/d.txt': 'x', 'one/two/three/e.MD': 'x',
  });
  assert.equal(walk(root).length, 4);
});

test('the top folder is what the import screen groups by', () => {
  assert.equal(groupOf(path.join('raw', 'buddhism', 'a.md')), 'raw');
  assert.equal(groupOf('a.md'), '(root)');
});

// ------------------------------------------- the one place the settings live

test('the endpoints and the browser agree on which Supabase project this is', () => {
  const config = fs.readFileSync(path.join(__dirname, '..', 'config.js'), 'utf8');
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = require('../lib/supabase.js');
  // Not a style point. A key typed from memory into one endpoint instead of
  // copied made Supabase reject a real session, and the app told someone who
  // was signed in to sign in.
  assert.ok(config.includes(SUPABASE_URL), 'config.js does not hold this URL');
  assert.ok(config.includes(SUPABASE_ANON_KEY), 'config.js does not hold this key');
  assert.ok(SUPABASE_ANON_KEY.startsWith('sb_publishable_'),
    'only the publishable key belongs in a public repo');
  for (const name of ['scan.js', 'extract.js']) {
    const source = fs.readFileSync(path.join(__dirname, '..', 'api', name), 'utf8');
    assert.ok(!/sb_publishable_[A-Za-z0-9_-]/.test(source),
      `api/${name} writes a key down again instead of reading config.js`);
  }
});

// ----------------------------------------------------- titles from headings

test('a note with no frontmatter title takes the heading at the top of its body', () => {
  const root = makeVault({ 'WIKI/ai-learning-path-2026.md': WIKI_PAGE });
  assert.equal(readNote(root, path.join('WIKI', 'ai-learning-path-2026.md')).title,
    'AI Learning Path');
});

test('a frontmatter title still wins over the heading', () => {
  const root = makeVault({ 'raw/x.md': '---\ntitle: "The real one"\n---\n# A heading\n\nbody\n' });
  assert.equal(readNote(root, 'raw/x.md').title, 'The real one');
});

test('a heading that is a date or an address is refused, and the filename is used', () => {
  const { headingTitle } = require('../lib/vault.js');
  // Both of these are real: Mindstorms opens with a date, and a Pema Chödrön
  // page opens with the address it was taken from.
  assert.equal(headingTitle('# *December 1, 2004*\n\ntext'), null);
  assert.equal(headingTitle('# https://www.lionsroar.com/six-kinds-of-loneliness/\n\ntext'), null);
  assert.equal(headingTitle('# 2026-10-11\n\ntext'), null);
  assert.equal(headingTitle('# \n\ntext'), null);
  assert.equal(headingTitle('no heading at all'), null);

  const root = makeVault({ 'raw/Mindstorms.md': '# *December 1, 2004*\n\ntext\n' });
  assert.equal(readNote(root, 'raw/Mindstorms.md').title, 'Mindstorms');
});

test('a heading keeps its wording and loses only its markup', () => {
  const { headingTitle } = require('../lib/vault.js');
  assert.equal(headingTitle('# **AI Evals**: A Hands-On Guide\n'), 'AI Evals: A Hands-On Guide');
  assert.equal(headingTitle('# [LLM Wiki](https://example.com)\n'), 'LLM Wiki');
});

test('only the first heading is considered, not a later one', () => {
  const { headingTitle } = require('../lib/vault.js');
  assert.equal(headingTitle('# First\n\ntext\n\n# Second\n'), 'First');
});

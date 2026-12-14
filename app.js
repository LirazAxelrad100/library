/* Library — phase 1.
 *
 * Save a thing, say why, find it again. No highlighting and no AI yet; those are
 * phases 3 and 5, and the shape of the data here is what they will read.
 *
 * The browser writes to Supabase directly. That is on purpose: row level
 * security decides what may be written, so there is no server here to trust and
 * no secret key anywhere in this file. The one server-side piece is
 * /api/extract, which exists only because a browser is not allowed to fetch
 * another site's page.
 */

'use strict';

const $ = (id) => document.getElementById(id);

// Never call this `supabase` — the CDN library already owns that global.
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const state = {
  user: null,
  status: 'inbox',
  query: '',
  items: [],
  tags: [],          // every tag name I have used, for suggestions
  open: null,        // the item being read, if any
  pending: null,     // what the add panel has prepared but not saved
  scan: null,        // the vault, as the local server last read it
  tag: null,         // the one tag being filtered on, if any
};

const KIND_LABEL = {
  article: 'Web page', pdf: 'PDF', image: 'Image',
  file: 'File', note: 'Thought', doc: 'Document',
};

// ---------------------------------------------------------------- helpers

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

/** Only addresses a browser should follow. Blocks javascript: and data: URLs. */
function safeUrl(raw) {
  const value = String(raw || '').trim();
  if (!/^(https?:|mailto:)/i.test(value)) return '';
  return value.replace(/"/g, '%22');
}

function when(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const days = Math.round((Date.now() - d) / 86400000);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/* The date to show on a card.
 *
 * Two different dates exist and they are not interchangeable: `source_date` is
 * when the thing was written, `created_at` is when she kept it. 62 of the
 * imported notes carry a published date and those reach back to 2019, while
 * every saved date starts in August 2026 when the vault did — so showing only
 * the saved date hides years of history and makes a 2019 essay look like
 * something from last month.
 *
 * Both are labelled, because an unlabelled date here would be a quiet lie.
 */
function dateLine(item) {
  return item.source_date
    ? `Written ${when(item.source_date)}`
    : `Saved ${when(item.created_at)}`;
}

function host(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

/* Where an imported note came from, for the line above its title.
 *
 * This is provenance, not structure — the same job the hostname does for a
 * clipped page. Nothing filters or groups by it and nothing ever should: the
 * rule against a folder tree stands. But labelling 111 WIKI pages "Thought"
 * told her nothing about any of them, and "WIKI" or "buddhism" does.
 *
 * `raw` is dropped because it is the clipper's dumping ground and says nothing.
 */
function vaultFolder(filePath) {
  const parts = String(filePath || '').split('/');
  const at = parts.lastIndexOf('Obsidian Vault');
  if (at === -1) return '';
  return parts.slice(at + 1, -1)
    .filter((name) => name && name.toLowerCase() !== 'raw')
    .join(' / ');
}

/** The small line above a title: where it came from, and where it was published. */
function provenance(item) {
  const where = vaultFolder(item.file_path) || KIND_LABEL[item.kind] || item.kind;
  const site = host(item.source_url || '');
  return site ? `${where} · ${site}` : where;
}

function say(el, message, bad = false) {
  el.textContent = message;
  el.classList.toggle('bad', Boolean(bad));
}

function debounce(fn, ms) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
}

// ------------------------------------------------------- markdown → HTML
// A small renderer for the snapshots. Everything is escaped *first*, so a saved
// page cannot inject markup or script into this app — the body text is arbitrary
// content from the open web and is treated as such throughout.

function inline(text) {
  return text
    .replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g,
      (m, alt, src) => (safeUrl(src) ? `<img src="${safeUrl(src)}" alt="${alt}" loading="lazy">` : ''))
    .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g,
      (m, label, href) => (safeUrl(href)
        ? `<a href="${safeUrl(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`
        : label))
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
    .replace(/ {2}$/gm, '<br>');
}

function renderMarkdown(source) {
  const lines = esc(source || '').split('\n');
  const out = [];
  let i = 0;

  const flushParagraph = (buffer) => {
    if (buffer.length) out.push(`<p>${inline(buffer.join(' '))}</p>`);
    buffer.length = 0;
  };
  const buffer = [];

  while (i < lines.length) {
    const line = lines[i];

    if (/^```/.test(line)) {                       // fenced code, kept verbatim
      flushParagraph(buffer);
      const code = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i])) { code.push(lines[i]); i += 1; }
      i += 1;
      out.push(`<pre><code>${code.join('\n')}</code></pre>`);
      continue;
    }

    if (/^\s*$/.test(line)) { flushParagraph(buffer); i += 1; continue; }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph(buffer);
      const level = Math.min(heading[1].length + 1, 6);   // a snapshot's h1 is an h2 here
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      i += 1; continue;
    }

    if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) {
      flushParagraph(buffer); out.push('<hr>'); i += 1; continue;
    }

    if (/^\s*&gt;/.test(line)) {                   // blockquote (already escaped)
      flushParagraph(buffer);
      const quoted = [];
      while (i < lines.length && /^\s*&gt;/.test(lines[i])) {
        quoted.push(lines[i].replace(/^\s*&gt;\s?/, '')); i += 1;
      }
      out.push(`<blockquote>${renderMarkdown(unescapeForNest(quoted.join('\n')))}</blockquote>`);
      continue;
    }

    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      flushParagraph(buffer);
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, ''));
        i += 1;
        // a wrapped list item continues on an indented line
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
          items[items.length - 1] += ` ${lines[i].trim()}`; i += 1;
        }
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map((t) => `<li>${inline(t)}</li>`).join('')}</${tag}>`);
      continue;
    }

    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || '')) {
      flushParagraph(buffer);
      const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { rows.push(cells(lines[i])); i += 1; }
      out.push(`<table><thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead>`
        + `<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }

    buffer.push(line);
    i += 1;
  }
  flushParagraph(buffer);
  return out.join('\n');
}

// Blockquote contents are re-rendered, so the one level of escaping already
// applied has to come back off before the nested pass escapes it again.
function unescapeForNest(text) {
  return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}

// ------------------------------------------------------------------ data

// Everything except `body` and `fts`. The list only needs enough to draw a card,
// and a few hundred full snapshots is megabytes of text nobody is reading yet —
// the body is fetched when an item is actually opened.
const CARD_COLUMNS = 'id, kind, title, author, source_url, source_date, '
  + 'file_path, storage_path, why, status, created_at';

async function loadItems() {
  const { data, error } = await db.rpc('search_items', { q: state.query }).select(CARD_COLUMNS);
  if (error) { console.error(error); return; }
  state.items = data || [];

  // Tags, for the suggestion row and the cards.
  const ids = state.items.map((it) => it.id);
  state.itemTags = {};
  if (ids.length) {
    const { data: joins } = await db
      .from('item_tags').select('item_id, tags(name)').in('item_id', ids);
    for (const row of joins || []) {
      if (row.tags?.name) (state.itemTags[row.item_id] ||= []).push(row.tags.name);
    }
  }
  renderList();
}

async function loadTags() {
  const { data } = await db.from('tags').select('name').order('name');
  state.tags = (data || []).map((t) => t.name);
  renderTagHints();
}

/* What the list shows: the status tab, narrowed by a tag if one is clicked.
 *
 * The tag is a filter, not a folder. One item can carry several and often does,
 * nothing is ever required to have one, and there is no tree — clicking a tag
 * is a way of asking a question, not of putting things away. That distinction
 * is the whole lesson of this project and the reason tags may do this while
 * folders may not.
 */
function withTag(rows) {
  if (!state.tag) return rows;
  return rows.filter((it) => (state.itemTags?.[it.id] || []).includes(state.tag));
}

function visible() {
  const rows = withTag(state.items);
  return state.status === 'all' ? rows : rows.filter((it) => it.status === state.status);
}

/* Renaming a tag, which is also how two tags become one.
 *
 * Her vault grew `work-pm` and `work-pm-ai` as separate tags for the same
 * subject, so clicking either missed half of it. Rather than a synonym table
 * guessing which names mean the same thing, renaming one to the other joins
 * them: if the new name already exists the items move onto it, and if it does
 * not, this is simply a rename. One action covers both.
 *
 * The old tag row is deleted last, and deleting it takes its `item_tags` rows
 * with it — so the items are safely on the new tag before anything is dropped.
 * Nothing is ever removed from an item: a merge only ever moves a label.
 */
async function renameTag(from, to) {
  const target = String(to || '').trim();
  if (!target || target === from) return { moved: 0, merged: false };

  const { data: oldTag, error: e1 } = await db.from('tags').select('id').eq('name', from).maybeSingle();
  if (e1 || !oldTag) throw new Error(`No tag called “${from}”.`);

  const { data: existing } = await db.from('tags').select('id').eq('name', target).maybeSingle();
  const merged = Boolean(existing);

  let targetId = existing?.id;
  if (!targetId) {
    targetId = crypto.randomUUID();
    const { error } = await db.from('tags').insert({ id: targetId, name: target });
    if (error) throw new Error(`Could not make “${target}”: ${error.message}`);
  }

  const { data: joins, error: e2 } = await db.from('item_tags').select('item_id').eq('tag_id', oldTag.id);
  if (e2) throw new Error(`Could not read what is tagged “${from}”: ${e2.message}`);

  const rows = (joins || []).map((j) => ({ item_id: j.item_id, tag_id: targetId }));
  for (let i = 0; i < rows.length; i += 100) {
    const { error } = await db.from('item_tags')
      .upsert(rows.slice(i, i + 100), { onConflict: 'item_id,tag_id', ignoreDuplicates: true });
    if (error) throw new Error(`Could not move them: ${error.message}`);
  }

  // Only now, with everything on the new tag, drop the old one.
  const { error: e3 } = await db.from('tags').delete().eq('id', oldTag.id);
  if (e3) throw new Error(`Moved, but “${from}” would not go away: ${e3.message}`);

  return { moved: rows.length, merged };
}

async function askToRenameTag() {
  const from = state.tag;
  if (!from) return;
  const to = prompt(
    `Rename “${from}” to what?\n\n`
    + 'If you type the name of a tag you already have, the two become one.',
    from,
  );
  if (to === null) return;

  try {
    const { moved, merged } = await renameTag(from, to.trim());
    state.tag = to.trim();
    await Promise.all([loadItems(), loadTags()]);
    renderList();
    alert(merged
      ? `Done. ${moved} items moved onto “${to.trim()}”, and “${from}” is gone.`
      : `Done. “${from}” is now “${to.trim()}”.`);
  } catch (err) {
    alert(err.message);
  }
}

function setTag(name) {
  state.tag = state.tag === name ? null : name;   // clicking the same one clears it
  closeReader();
  renderList();
}

// --------------------------------------------------------------- the list

function renderList() {
  const scoped = withTag(state.items);
  const counts = { inbox: 0, kept: 0, archived: 0, all: scoped.length };
  for (const it of scoped) counts[it.status] = (counts[it.status] || 0) + 1;

  const pill = $('tagFilter');
  pill.hidden = !state.tag;
  $('tagRename').hidden = !state.tag;
  if (state.tag) pill.textContent = `${state.tag} ✕`;
  for (const span of document.querySelectorAll('[data-count]')) {
    span.textContent = counts[span.dataset.count] || '';
  }

  const rows = visible();
  const list = $('list');
  list.innerHTML = '';

  for (const it of rows) {
    const card = document.createElement('button');
    card.className = 'card';
    card.type = 'button';
    const tags = (state.itemTags?.[it.id] || []).filter(Boolean);
    card.innerHTML = `
      <span class="kind">${esc(provenance(it))}</span>
      <h3 dir="auto">${esc(it.title || 'Untitled')}</h3>
      ${it.why ? `<p class="why" dir="auto">${esc(it.why)}</p>` : ''}
      ${tags.length ? `<span class="tagRow">${tags.map((t) => `<span class="chip" data-tag="${esc(t)}" role="button" tabindex="0">${esc(t)}</span>`).join('')}</span>` : ''}
      <span class="meta">${esc(dateLine(it))}</span>`;
    card.addEventListener('click', (e) => {
      // A chip inside the card filters; it does not open what it sits on.
      // It is a span and not a button on purpose — a button inside a button is
      // invalid, and the browser quietly does its own thing with it.
      const chip = e.target.closest('.chip');
      if (chip) { e.stopPropagation(); setTag(chip.dataset.tag); return; }
      openItem(it.id);
    });
    list.appendChild(card);
  }

  const nothing = rows.length === 0;
  $('empty').hidden = !nothing;
  if (nothing) {
    $('empty').textContent = state.query
      ? `Nothing matches “${state.query}”.`
      : state.tag
        ? `Nothing tagged “${state.tag}” here. Try Everything.`
        : state.status === 'inbox'
          ? 'Nothing in the inbox. Save something.'
          : 'Nothing here yet.';
  }
}

// ------------------------------------------------------------- the reader

async function openItem(id) {
  // Usually it is already loaded. Following a connection can reach one that the
  // current search or tag filter left out, so fall back to fetching it.
  let item = state.items.find((it) => it.id === id);
  if (!item) {
    const { data } = await db.from('items').select('*').eq('id', id).maybeSingle();
    if (!data) return;
    item = data;
  }
  state.open = item;

  // The snapshot was left out of the list query; fetch it now, once.
  if (item.body === undefined) {
    const { data } = await db.from('items').select('body').eq('id', id).maybeSingle();
    item.body = data?.body || '';
  }

  $('rdTitle').textContent = item.title || 'Untitled';
  const bits = [vaultFolder(item.file_path) || KIND_LABEL[item.kind] || item.kind];
  if (item.author) bits.push(item.author);
  if (item.source_date) bits.push(`written ${when(item.source_date)}`);
  bits.push(`saved ${when(item.created_at)}`);
  const link = safeUrl(item.source_url);
  $('rdMeta').innerHTML = esc(bits.join(' · '))
    + (link ? ` · <a href="${link}" target="_blank" rel="noopener noreferrer">${esc(host(link))}</a>` : '');

  $('rdWhy').value = item.why || '';
  say($('whyState'), '');
  $('statusPick').value = item.status;

  if (item.body) {
    $('rdBody').innerHTML = renderMarkdown(item.body);
  } else if (item.storage_path) {
    const { data } = await db.storage.from('originals').createSignedUrl(item.storage_path, 3600);
    const url = data?.signedUrl;
    $('rdBody').innerHTML = url
      ? (item.kind === 'image'
        ? `<img src="${esc(url)}" alt="${esc(item.title)}">`
        : `<p><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open the original</a></p>`)
      : '<p class="meta">The original could not be opened.</p>';
  } else {
    $('rdBody').innerHTML = '<p class="meta">No text was stored for this one. '
      + 'Reading PDFs and images comes in a later phase.</p>';
  }

  await Promise.all([renderNotes(), renderLinks()]);
  $('reader').hidden = false;
  $('list').hidden = true;
  $('empty').hidden = true;
  $('addPanel').hidden = true;
  $('importPanel').hidden = true;
  document.querySelector('.filters').hidden = true;
  window.scrollTo(0, 0);
}

/* The connections on an item — the 1,051 [[links]] she drew in the vault,
 * which until now were imported and then invisible.
 *
 * A link has a direction and reads differently from each end, so both ends are
 * fetched and worded separately. Showing one side only would make half of them
 * look missing.
 */
function sideOfLink(reason, outgoing) {
  return outgoing ? 'Links to' : 'Linked from';
}

async function renderLinks() {
  const box = $('rdLinks');
  const wrap = $('rdConnections');
  box.innerHTML = '';
  wrap.hidden = true;
  if (!state.open) return;

  const id = state.open.id;
  const [{ data: out }, { data: into }] = await Promise.all([
    db.from('links').select('to_item, reason').eq('from_item', id),
    db.from('links').select('from_item, reason').eq('to_item', id),
  ]);

  const edges = [
    ...(out || []).map((l) => ({ other: l.to_item, reason: l.reason, outgoing: true })),
    ...(into || []).map((l) => ({ other: l.from_item, reason: l.reason, outgoing: false })),
  ];
  if (!edges.length) return;

  const { data: others } = await db.from('items')
    .select('id, title, file_path, status').in('id', [...new Set(edges.map((e) => e.other))]);
  const byId = new Map((others || []).map((o) => [o.id, o]));

  // Grouped by what the relationship is called from this end, so a page reads
  // "Written from … / Links to … / Linked from …" rather than one flat pile.
  const groups = new Map();
  for (const edge of edges) {
    const item = byId.get(edge.other);
    if (!item) continue;                       // the other end is deleted
    const heading = sideOfLink(edge.reason, edge.outgoing);
    if (!groups.has(heading)) groups.set(heading, []);
    groups.get(heading).push(item);
  }
  if (!groups.size) return;

  const order = ['Links to', 'Linked from'];
  for (const heading of order) {
    const rows = groups.get(heading);
    if (!rows?.length) continue;
    const seen = new Set();
    const list = document.createElement('div');
    list.className = 'linkGroup';
    list.innerHTML = `<h3>${esc(heading)}</h3>`;
    const ul = document.createElement('ul');
    for (const item of rows.sort((a, b) => a.title.localeCompare(b.title))) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.dir = 'auto';
      button.innerHTML = `<span class="linkWhere">${esc(vaultFolder(item.file_path) || '')}</span>`
        + `<span class="linkTitle">${esc(item.title)}</span>`;
      button.addEventListener('click', () => openItem(item.id));
      li.appendChild(button);
      ul.appendChild(li);
    }
    list.appendChild(ul);
    box.appendChild(list);
  }
  wrap.hidden = false;
}

function closeReader() {
  state.open = null;
  $('reader').hidden = true;
  $('list').hidden = false;
  document.querySelector('.filters').hidden = false;
  renderList();
}

async function renderNotes() {
  const { data } = await db.from('notes').select('*')
    .eq('item_id', state.open.id).eq('deleted', false).order('created_at');
  $('rdNotes').innerHTML = (data || []).map((n) => `
    <li dir="auto">${esc(n.body)}<span class="when">${esc(when(n.created_at))}</span></li>`).join('');
}

// ----------------------------------------------------------- the add panel

function setKind(kind) {
  for (const tab of document.querySelectorAll('.kindTab')) {
    tab.classList.toggle('is-on', tab.dataset.kind === kind);
  }
  for (const body of document.querySelectorAll('.kindBody')) {
    body.hidden = body.dataset.for !== kind;
  }
  state.addKind = kind;
  state.pending = null;
  $('preview').hidden = true;
  say($('fetchState'), '');
  say($('fileState'), '');
  say($('saveState'), '');
}

function openAdd() {
  $('addPanel').hidden = false;
  $('importPanel').hidden = true;
  $('reader').hidden = true;
  setKind('link');
  $('url').value = ''; $('why').value = ''; $('tags').value = '';
  $('noteTitle').value = ''; $('noteBody').value = '';
  $('url').focus();
}

async function fetchUrl() {
  const url = $('url').value.trim();
  if (!url) return;
  $('fetchBtn').disabled = true;
  say($('fetchState'), 'Reading the page…');
  $('preview').hidden = true;

  try {
    const { data: session } = await db.auth.getSession();
    const res = await fetch('/api/extract', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${session?.session?.access_token || ''}`,
      },
      body: JSON.stringify({ url }),
    });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || 'That page could not be read');

    state.pending = out;
    $('pvTitle').textContent = out.title;
    $('pvMeta').textContent = [out.author, out.source_date, `${out.words} words`]
      .filter(Boolean).join(' · ');
    // Strip the Markdown properly rather than just deleting its punctuation.
    // Deleting brackets turned "[Rani Molla](https://…/rani-molla)" into
    // "Rani Mollahttps://…/rani-molla" — the name welded to its own link.
    $('pvOpening').textContent = (out.body || out.description || '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')     // images: drop entirely
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')   // links: keep the words
      .replace(/[#*_>`]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 240);
    $('preview').hidden = false;
    say($('fetchState'), out.note || 'Read. Now say why you are saving it.', Boolean(out.note));
    $('why').focus();
  } catch (err) {
    say($('fetchState'), err.message, true);
  } finally {
    $('fetchBtn').disabled = false;
  }
}

function kindOfFile(file) {
  const type = file.type || '';
  if (type.includes('pdf')) return 'pdf';
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('text/') || /\.(md|markdown|txt)$/i.test(file.name)) return 'note';
  return 'file';
}

async function takeFile(file) {
  if (!file) return;
  const kind = kindOfFile(file);
  const mb = (file.size / 1048576).toFixed(1);

  state.pending = {
    kind,
    title: file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() || file.name,
    author: null, source_date: null, body: '', file,
    tooBig: file.size > MAX_UPLOAD_BYTES,
  };

  // Text and Markdown are read straight into the body, so they are searchable
  // immediately. A PDF's or an image's text needs real extraction, which is a
  // later phase; for now the record is saved and the original is kept.
  if (kind === 'note') {
    state.pending.body = (await file.text()).slice(0, 200000);
  }

  say($('fileState'), state.pending.tooBig
    ? `${file.name} — ${mb} MB, too big to upload. The record will be saved and the file stays on your disk; the phase 2 importer will link it up.`
    : `${file.name} — ${mb} MB. Now say why you are saving it.`, state.pending.tooBig);
  $('why').focus();
}

async function save() {
  const why = $('why').value.trim();
  const kind = state.addKind;

  if (kind === 'note') {
    const body = $('noteBody').value.trim();
    if (!body && !why) { say($('saveState'), 'Write the thought first.', true); return; }
    state.pending = {
      kind: 'note',
      title: $('noteTitle').value.trim() || body.split('\n')[0].slice(0, 80) || 'A thought',
      author: null, source_date: null, body,
    };
  }

  if (!state.pending) {
    say($('saveState'), kind === 'link' ? 'Read the page first.' : 'Choose a file first.', true);
    return;
  }

  $('saveBtn').disabled = true;
  say($('saveState'), 'Saving…');

  try {
    const id = crypto.randomUUID();
    const p = state.pending;
    let storagePath = null;

    if (p.file && !p.tooBig) {
      storagePath = `${state.user.id}/${id}-${p.file.name}`.replace(/\s+/g, '_');
      const { error } = await db.storage.from('originals')
        .upload(storagePath, p.file, { contentType: p.file.type || undefined });
      if (error) throw new Error(`The file would not upload: ${error.message}`);
    }

    const { error } = await db.from('items').insert({
      id,
      kind: p.kind,
      title: p.title || 'Untitled',
      author: p.author || null,
      source_url: p.source_url || null,
      source_date: p.source_date || null,
      // Only a hint until the phase 2 importer records a real path: a browser is
      // never told where on disk the file it was given actually lives.
      file_path: p.tooBig ? p.file.name : null,
      storage_path: storagePath,
      body: p.body || '',
      why,
      status: 'inbox',
    });
    if (error) throw new Error(error.message);

    await saveTags(id, $('tags').value);

    $('addPanel').hidden = true;
    state.pending = null;
    await Promise.all([loadItems(), loadTags()]);
    say($('saveState'), '');
  } catch (err) {
    say($('saveState'), err.message, true);
  } finally {
    $('saveBtn').disabled = false;
  }
}

async function saveTags(itemId, raw) {
  const names = [...new Set(raw.split(',').map((t) => t.trim()).filter(Boolean))];
  if (!names.length) return;
  for (const name of names) {
    let { data: existing } = await db.from('tags').select('id').eq('name', name).maybeSingle();
    let tagId = existing?.id;
    if (!tagId) {
      tagId = crypto.randomUUID();
      const { error } = await db.from('tags').insert({ id: tagId, name });
      if (error) {   // a race with another tab, or already there
        ({ data: existing } = await db.from('tags').select('id').eq('name', name).maybeSingle());
        tagId = existing?.id;
      }
    }
    if (tagId) await db.from('item_tags').insert({ item_id: itemId, tag_id: tagId });
  }
}

function renderTagHints() {
  const box = $('tagHints');
  box.innerHTML = '';
  for (const name of state.tags.slice(0, 12)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = name;
    b.addEventListener('click', () => {
      const current = $('tags').value.split(',').map((t) => t.trim()).filter(Boolean);
      if (!current.includes(name)) current.push(name);
      $('tags').value = current.join(', ');
    });
    box.appendChild(b);
  }
}

// --------------------------------------------------------- importing a vault
/* Phase 2. The local server reads the Obsidian vault off disk and hands back
 * JSON; this writes it to Supabase using the session already signed in here.
 * No password and no key ever go near the importer — it is the same write path
 * as saving a page by hand, just 260 times.
 *
 * Everything below is written to be safe to run twice. Items already in the
 * library are left untouched, edits and all, so a first run that gets something
 * wrong can be fixed and run again.
 */

/* Items are sent in batches sized by how much text they carry, not by how many
 * they are. The vault's notes run from a few lines to 110 KB, so twenty at a
 * time is a 7 KB request for one folder and a 684 KB one for another — and the
 * big one is the request that gets refused. 250 KB a time is well under any
 * limit and still only a dozen round trips for the whole vault. */
/* Why a connection exists. One reason so far: she drew it herself, in the
 * vault. Phase 5's AI will add its own, which is why `made_by` exists. */
const LINKED = 'Linked in the vault';

const BATCH_BYTES = 250 * 1024;
const BATCH_MAX = 25;

/** Split rows so that no batch carries more than BATCH_BYTES of text. */
function batched(rows, sizeOf) {
  const out = [];
  let current = [];
  let bytes = 0;
  for (const row of rows) {
    const size = sizeOf(row);
    if (current.length && (bytes + size > BATCH_BYTES || current.length >= BATCH_MAX)) {
      out.push(current); current = []; bytes = 0;
    }
    current.push(row);
    bytes += size;
  }
  if (current.length) out.push(current);
  return out;
}

/** The importer needs the local server; the deployed copy cannot read a disk. */
function isLocal() {
  return ['127.0.0.1', 'localhost', '::1'].includes(location.hostname);
}

function logLine(text) {
  const box = $('importLog');
  box.hidden = false;
  box.textContent += `${text}\n`;
  box.scrollTop = box.scrollHeight;
}

async function openImport() {
  $('importPanel').hidden = false;
  $('addPanel').hidden = true;
  $('reader').hidden = true;
  $('importLog').hidden = true;
  $('importLog').textContent = '';
  $('importGroups').innerHTML = '';
  $('importRun').disabled = true;
  say($('importState'), '');
  say($('importRoot'), 'Reading the vault…');

  try {
    const { data: session } = await db.auth.getSession();
    const res = await fetch('/api/scan', {
      headers: { authorization: `Bearer ${session?.session?.access_token || ''}` },
    });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || 'The vault could not be read');

    state.scan = out;
    say($('importRoot'), `${out.root} — ${out.items.length} notes`);
    renderImportGroups();
  } catch (err) {
    say($('importRoot'), err.message, true);
  }
}

function renderImportGroups() {
  const box = $('importGroups');
  box.innerHTML = '';

  for (const g of state.scan.groups) {
    const row = document.createElement('label');
    row.className = 'groupRow';
    // Her own two folders are the point of this. The third is another project's
    // working copy of material already in the first two, so it starts unticked.
    const on = g.name === 'WIKI' || g.name === 'raw';
    row.innerHTML = `
      <input class="groupPick" type="checkbox" value="${esc(g.name)}" ${on ? 'checked' : ''}>
      <span class="groupName" dir="auto">${esc(g.name)}</span>
      <span class="groupWhat">${g.count} notes · ${g.articles} clipped, ${g.notes} your own
        · ${g.words.toLocaleString()} words</span>`;
    box.appendChild(row);
  }

  const skipped = state.scan.skipped.length;
  if (skipped) {
    const note = document.createElement('p');
    note.className = 'state';
    note.textContent = `${skipped} files left out: Obsidian's own Welcome and cheat sheet, `
      + "the old clipper's inbox, and empty files.";
    box.appendChild(note);
  }

  for (const pick of box.querySelectorAll('.groupPick')) {
    pick.addEventListener('change', updateImportButton);
  }
  updateImportButton();
}

function chosenItems() {
  const chosen = new Set([...document.querySelectorAll('.groupPick:checked')].map((c) => c.value));
  return (state.scan?.items || []).filter((it) => chosen.has(it.group));
}

function updateImportButton() {
  const n = chosenItems().length;
  $('importRun').disabled = n === 0;
  $('importRun').textContent = n ? `Import ${n} notes` : 'Import';
}

/** Which of these ids the library already holds. Asked in chunks: 260 ids in
 *  one query string is a URL long enough to be refused. */
async function alreadyThere(ids) {
  const held = new Set();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await db.from('items').select('id').in('id', ids.slice(i, i + 100));
    if (error) throw new Error(`Could not check what is already there: ${error.message}`);
    for (const row of data || []) held.add(row.id);
  }
  return held;
}

/** Make sure every name exists in `tags`, and give back name → id. */
async function tagIds(names) {
  const map = new Map();
  if (!names.length) return map;

  const { data: existing, error } = await db.from('tags').select('id, name');
  if (error) throw new Error(`Could not read the tags: ${error.message}`);
  for (const row of existing || []) map.set(row.name, row.id);

  const missing = names.filter((n) => !map.has(n));
  for (let i = 0; i < missing.length; i += 50) {
    const slice = missing.slice(i, i + 50).map((name) => ({ id: crypto.randomUUID(), name }));
    const { error: bad } = await db.from('tags').insert(slice);
    if (bad) throw new Error(`Could not add the tags: ${bad.message}`);
    for (const row of slice) map.set(row.name, row.id);
  }
  return map;
}

async function runImport() {
  const picked = chosenItems();
  if (!picked.length) return;

  $('importRun').disabled = true;
  $('importLog').textContent = '';
  say($('importState'), 'Working…');

  try {
    // ---------------------------------------------------------------- items
    const held = await alreadyThere(picked.map((it) => it.id));
    const fresh = picked.filter((it) => !held.has(it.id));
    logLine(`${picked.length} chosen, ${held.size} already in the library, ${fresh.length} to add.`);

    const rowFor = (it) => ({
      id: it.id,
      kind: it.kind,
      title: it.title,
      author: it.author,
      source_url: it.source_url,
      source_date: it.source_date,
      file_path: it.file_path,
      body: it.body,
      why: it.why,
      status: it.status,
      created_at: it.created_at,
    });

    let added = 0;
    for (const slice of batched(fresh.map(rowFor), (r) => r.body.length + 500)) {
      const { error } = await db.from('items').insert(slice);
      if (error) throw new Error(`Around item ${added + 1} of ${fresh.length}: ${error.message}`);
      added += slice.length;
      say($('importState'), `Saved ${added} of ${fresh.length}…`);
    }
    if (added) logLine(`Added ${added} items.`);

    // ----------------------------------------------------------------- tags
    const names = [...new Set(fresh.flatMap((it) => it.tags))].sort();
    const ids = await tagIds(names);
    const joins = fresh.flatMap((it) => it.tags
      .map((name) => ({ item_id: it.id, tag_id: ids.get(name) }))
      .filter((row) => row.tag_id));
    for (let i = 0; i < joins.length; i += 100) {
      const { error } = await db.from('item_tags')
        .upsert(joins.slice(i, i + 100), { onConflict: 'item_id,tag_id', ignoreDuplicates: true });
      if (error) throw new Error(`Tagging: ${error.message}`);
    }
    if (joins.length) logLine(`${names.length} tags across ${joins.length} items.`);

    // ---------------------------------------------------------------- links
    // Both ends have to exist as rows, so this is worked out after the items
    // are in and counts only pairs the library actually holds. An id is built
    // from the two ends, so running the import again re-proposes nothing.
    const inLibrary = new Set([...held, ...fresh.map((it) => it.id)]);
    const byName = state.scan.byName || {};
    const pairs = new Map();
    let dangling = 0;

    for (const it of picked) {
      if (!inLibrary.has(it.id)) continue;
      for (const name of it.links) {
        const to = byName[String(name).toLowerCase()];
        if (!to) { dangling += 1; continue; }
        if (to === it.id || !inLibrary.has(to)) continue;
        pairs.set(`${it.id}>${to}`, {
          id: `link-${it.id.slice(6)}-${to.slice(6)}`,
          from_item: it.id,
          to_item: to,
          reason: LINKED,
          made_by: 'me',
          accepted: true,      // her own link, not a proposal to judge
        });
      }

    }
    const rows = [...pairs.values()];
    for (let i = 0; i < rows.length; i += 100) {
      // Not ignoreDuplicates: a re-run should be able to correct a reason.
      const { error } = await db.from('links').upsert(rows.slice(i, i + 100), { onConflict: 'id' });
      if (error) throw new Error(`Connections: ${error.message}`);
    }
    logLine(`${rows.length} connections from your own [[links]]`
      + (dangling ? `, ${dangling} pointing at notes that are not there.` : '.'));

    // ----------------------------------------------------------------- done
    await Promise.all([loadItems(), loadTags()]);
    say($('importState'),
      added ? `Done. ${added} notes are in the library.` : 'Nothing new — it was all there already.');
    logLine('Your vault was not changed.');
  } catch (err) {
    say($('importState'), err.message, true);
    logLine(`Stopped: ${err.message}`);
    logLine('What was already saved stays saved. Fix the problem and run it again.');
  } finally {
    $('importRun').disabled = false;
  }
}

// ------------------------------------------------------------------ wiring

function wire() {
  $('addBtn').addEventListener('click', openAdd);
  $('importBtn').hidden = !isLocal();
  $('importBtn').addEventListener('click', openImport);
  $('importClose').addEventListener('click', () => { $('importPanel').hidden = true; });
  $('importRun').addEventListener('click', runImport);
  $('tagFilter').addEventListener('click', () => setTag(state.tag));
  $('tagRename').addEventListener('click', askToRenameTag);
  $('addClose').addEventListener('click', () => { $('addPanel').hidden = true; });
  $('homeBtn').addEventListener('click', () => {
    $('addPanel').hidden = true; $('importPanel').hidden = true;
    state.tag = null; state.query = ''; $('search').value = '';
    closeReader(); loadItems();
  });
  $('backBtn').addEventListener('click', closeReader);
  $('fetchBtn').addEventListener('click', fetchUrl);
  $('saveBtn').addEventListener('click', save);

  $('url').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fetchUrl(); } });

  for (const tab of document.querySelectorAll('.kindTab')) {
    tab.addEventListener('click', () => setKind(tab.dataset.kind));
  }
  for (const tab of document.querySelectorAll('.tab')) {
    tab.addEventListener('click', () => {
      state.status = tab.dataset.status;
      for (const t of document.querySelectorAll('.tab')) t.classList.toggle('is-on', t === tab);
      renderList();
    });
  }

  $('search').addEventListener('input', debounce(async (e) => {
    state.query = e.target.value.trim();
    await loadItems();
  }, 250));

  // File picking and dropping
  $('file').addEventListener('change', (e) => takeFile(e.target.files[0]));
  const drop = $('drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault(); drop.classList.remove('over');
    takeFile(e.dataTransfer.files[0]);
  });

  // The why is saved as it is typed — it is the field that matters, and losing
  // it to a closed tab would be the worst small failure this app could have.
  $('rdWhy').addEventListener('input', debounce(async (e) => {
    if (!state.open) return;
    const why = e.target.value;
    const { error } = await db.from('items')
      .update({ why, updated_at: new Date().toISOString() }).eq('id', state.open.id);
    if (error) { say($('whyState'), 'Not saved. Check the connection.', true); return; }
    state.open.why = why;
    say($('whyState'), 'Saved.');
  }, 600));

  $('statusPick').addEventListener('change', async (e) => {
    if (!state.open) return;
    const status = e.target.value;
    await db.from('items').update({ status, updated_at: new Date().toISOString() })
      .eq('id', state.open.id);
    state.open.status = status;
  });

  $('addNote').addEventListener('click', async () => {
    const body = $('newNote').value.trim();
    if (!body || !state.open) return;
    await db.from('notes').insert({ id: crypto.randomUUID(), item_id: state.open.id, body });
    $('newNote').value = '';
    await renderNotes();
  });

  $('deleteBtn').addEventListener('click', async () => {
    if (!state.open) return;
    if (!confirm(`Delete “${state.open.title}”? This cannot be undone.`)) return;
    await db.from('items').update({ deleted: true }).eq('id', state.open.id);
    closeReader();
    await loadItems();
  });

  $('signOut').addEventListener('click', async () => {
    await db.auth.signOut();
    location.reload();
  });

  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('loginBtn').disabled = true;
    say($('loginError'), '');
    const { error } = await db.auth.signInWithPassword({
      email: $('email').value.trim(), password: $('password').value,
    });
    $('loginBtn').disabled = false;
    if (error) { say($('loginError'), error.message, true); return; }
    await start();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (state.open) { closeReader(); return; }
    if (state.tag) setTag(state.tag);
  });
}

async function start() {
  const { data } = await db.auth.getSession();
  const session = data?.session;
  if (!session) { $('gate').hidden = false; $('shell').hidden = true; return; }
  state.user = session.user;
  $('gate').hidden = true;
  $('shell').hidden = false;
  await Promise.all([loadItems(), loadTags()]);
}

wire();
start();

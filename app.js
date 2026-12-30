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
  scope: 'all',      // what the page shows: all · mine · ai
  finding: false,    // is the search page open
  query: '',
  items: [],
  tags: [],          // every tag name I have used, for suggestions
  open: null,        // the item being read, if any
  pending: null,     // what the add panel has prepared but not saved
  tag: null,         // the one tag being filtered on, if any
  highlights: [],    // the open item's highlights, as drawn
  mark: null,        // the highlight she just clicked, if any
  // The conversation about the open PDF, while it is open. It lives here and
  // nowhere else until she keeps it: leaving the item throws it away, which is
  // what `Keep as a thought` exists to prevent.
  chat: null,        // { turns: [{role, text}], asking: boolean } or null
  // Both are redrawn from scratch whenever a highlight changes, so both have
  // to be held: `bodyHtml` is the body exactly as `openItem` built it, the
  // appended original and all, and `notes` is the rows the list is drawn from.
  bodyHtml: '',
  notes: [],
  // The AI's summary of the open item: its row, null when there is none, and
  // undefined until that is known, so nothing is offered too early.
  summary: undefined,
  listY: 0,          // how far down the time line she was: see `keepPlace`
};

/* ------------------------------------------------- the browser's own copy
 *
 * `store.js` holds the reasoning. In short: her changes are written here first
 * and go to Supabase afterwards, so writing does not wait on a network and
 * survives not having one.
 *
 * Every change to an `items` row goes through `changeItem` below. The one
 * exception is the first insert in `save()`, which the write view replaces, and
 * which is followed straight away by a reload — so it cannot leave this copy
 * holding something stale.
 */

const store = window.LibraryStore.makeStore(window.localStorage);
const { editedAt, placeOf, byPlace } = window.LibraryStore;
const fmt = window.LibraryFormat;

let flushing = false;
let flushTimer = null;
let lastRefusal = '';          // what the server last said no to, for the pill

/** Try again in a while. Also the debounce: typing settles before an upsert. */
function later(ms = 20000) {
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => { flush(); }, ms);
}

/* Changing a row that exists and creating one that does not are two different
 * statements, and one `upsert` does neither.
 *
 * This was tried as an upsert first and it failed on the very first real edit.
 * An upsert has to be able to insert, so Postgres checks the whole proposed row
 * before it looks for the conflict — and a patch carrying only `title` and
 * `body` has no `kind`, which is the one column in `items` with no default. The
 * statement was refused outright, the row stayed queued, and two lines she had
 * written sat in the browser with the pill reading `↑ 1`.
 *
 * So: update what is there. Only if nothing was updated is this an item the
 * server has never seen, and only then is it an insert — which is the one case
 * that carries a `kind`, because whoever creates an item knows what it is.
 */
async function sendRow(row) {
  const { id, ...fields } = row;

  /* A deleted row is deleted, not flagged.
   *
   * `deleted: true` is still what the queue carries, because that is what
   * marks the tombstone the stream must not draw while it waits for a
   * connection. What reaches the server is a real `delete`: her decision,
   * 2026-12-17 — *"if i delete something let it go, remove it for the db,
   * gone forever."* The item's tags and highlights go with it, through the
   * table's own `on delete cascade`.
   */
  if (fields.deleted === true) {
    const { error: gone } = await db.from('items').delete().eq('id', id);
    return gone || null;
  }

  const { data, error } = await db.from('items')
    .update(fields).eq('id', id).select('id');
  if (error) return error;
  if (data && data.length) return null;        // it was there, and now holds hers

  const { error: insertError } = await db.from('items').insert(row);
  return insertError || null;
}

/* Send what is waiting, one row at a time — PostgREST refuses a bulk write whose
 * rows do not all carry the same columns, and a patch of `why` and a patch of
 * `body` never do.
 *
 * A row the server keeps refusing stays in the queue and the count stays at 1.
 * That is on purpose: a number that will not go down is a visible fault, and
 * quietly throwing her words away would be the other kind. What the server said
 * is kept, so the pill can be asked rather than guessed at.
 */
async function flush() {
  if (flushing || !state.user) return;
  if (!navigator.onLine) { showSync(); return; }

  flushing = true;
  const sent = [];
  try {
    for (const item of store.waiting()) {
      const refusal = await sendRow(item.row);
      if (refusal) {
        lastRefusal = refusal.message || String(refusal);
        console.error('not sent', item.id, refusal);
        continue;
      }
      sent.push(item);
    }
    if (sent.length) lastRefusal = '';
  } finally {
    store.settle(sent);
    flushing = false;
    showSync();
    if (store.unsent()) later();
  }
}

/* Wait until an item's own row is on the server.
 *
 * Tags and highlights are rows that point at it, and the table refuses one
 * that points at nothing. `flush` returns at once when another is already
 * running, so awaiting it alone does not mean the row has gone. Five seconds,
 * then the caller carries on: the writing is in the queue either way.
 */
async function itemSent(id) {
  for (let i = 0; i < 20; i += 1) {
    if (!store.queue()[id]) return true;
    if (!navigator.onLine) return false;
    await flush();
    if (!store.queue()[id]) return true;
    await new Promise((done) => { setTimeout(done, 250); });
  }
  return false;
}

/* One place where an item changes.
 *
 * Queues it and keeps the three copies of a row in step: the queue, the item
 * being read, and the card in the stream. It cannot fail, so nothing that calls
 * it needs an error branch any more — which is why "Saved." is now true the
 * moment it is said instead of one round trip later.
 */
function changeItem(id, fields) {
  const queued = store.change(id, fields);
  // The edit time goes with the words, or the entry keeps its old place and its
  // old label until a reload.
  const changed = queued ? { ...fields, updated_at: queued.updated_at } : fields;
  if (state.open && state.open.id === id) {
    Object.assign(state.open, changed);
    showMeta(state.open);
  }
  /* A deleted row leaves the stream here, not on the next load.
   *
   * `state.items` is the stream's third copy of a row and nothing filtered
   * `deleted` out of it, so the entry stayed on screen after she deleted it and
   * only went when a reload fetched the list again — by which time the row was
   * already out of the table, so it looked like the delete had worked the
   * second time. `store.cards()` had always dropped it; this copy had not.
   * Reported on the web and the phone, 2026-12-20.
   */
  if (fields.deleted === true) {
    state.items = state.items.filter((it) => it.id !== id);
  } else {
    const card = state.items.find((it) => it.id === id);
    if (card) Object.assign(card, changed);
  }
  showSync();
  later(1200);
  return Boolean(queued);
}

/* Anything the server hands back may be older than what is still waiting to go
 * up to it. Opening a page she edited with no signal has to show her text, not
 * the copy the server still has: the old text reads as writing that was lost,
 * and the natural response to that is to type it again, on top of itself.
 */
function withQueued(row) {
  if (!row) return row;
  const waiting = store.queue()[row.id];
  if (!waiting) return row;
  const fields = { ...waiting };
  delete fields._seq;
  return { ...row, ...fields };
}

/** The snapshot, which the list query leaves out. Hers wins if she has one. */
async function loadBody(item) {
  if (item.body !== undefined) return item.body;
  const waiting = store.queue()[item.id];
  if (waiting && typeof waiting.body === 'string') {
    item.body = waiting.body;
    return item.body;
  }
  const { data } = await db.from('items').select('body').eq('id', item.id).maybeSingle();
  item.body = data?.body || '';
  return item.body;
}

/* The only thing in the top bar about syncing, and only when there is something
 * to say: how many changes have not gone, or that there is no connection.
 * Tapping it tries now. Silent when everything has landed.
 */
function showSync() {
  const el = $('sync');
  if (!el) return;
  const n = store.unsent();
  const offline = !navigator.onLine;
  el.hidden = !n && !offline;
  el.textContent = offline
    ? (n ? `Offline \u00b7 ${n}` : 'Offline')
    : (n ? `\u2191 ${n}` : '');
  el.title = offline
    ? 'No connection. Your writing is kept here and goes up when it comes back.'
    : lastRefusal
      ? `The server refused this: ${lastRefusal}. Your writing is safe here.`
      : `${n} change${n === 1 ? '' : 's'} still to go. Tap to try now.`;
}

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
  // Calendar days, not 24-hour blocks: last night is yesterday, this morning is
  // today. Rounded because a day is 23 or 25 hours long twice a year.
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function clock(iso) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

/* Saved, and edited since — two facts about one item, and the second only when
 * it is true. The saved date is never replaced by the edit.
 *
 * ~~The stream stays ordered by when a thing was saved.~~ Overtaken 2026-12-30,
 * her decision: an edited item moves to the top. So this label is also what
 * explains why an old thing is up there. `editedAt` in `store.js` decides both,
 * so an entry can never move without saying why.
 */
function whenLabel(item) {
  const saved = `saved ${when(item.created_at)}`;
  const edited = editedAt(item);
  return edited ? `${saved} \u00b7 edited ${when(edited)}, ${clock(edited)}` : saved;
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

// A bare URL in the text is a link too. It is turned into a markdown link
// labelled with its host *before* the link rules below run, so a saved page
// that is a column of raw addresses reads as a list of places rather than as a
// wall of percent-encoded Hebrew. A URL already inside `](...)` is preceded by
// an opening bracket and is left alone.
function linkLabel(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}

function autolink(text) {
  return text.replace(/(^|[^(\[\w])(https?:\/\/[^\s<>()[\]"']+)/g,
    (m, before, url) => `${before}[${linkLabel(url)}](${url})`);
}

/* Which way a line of her writing runs.
 *
 * It has to be worked out and written down, not left to dir="auto": the lines
 * inside are isolated, and an isolate is invisible to the browser's own guess,
 * so a Hebrew poem would quietly come out aligned left.
 *
 * **Counted, not first-strong.** The Unicode rule is "whichever strong letter
 * comes first decides", and on her library that rule is wrong often enough to
 * be the bug she reported: a Hebrew line that opens with an English book title
 * — `Listening to the Heart מתוך הספר`, `M.A. בפסיכותרפיה` — is a Hebrew line,
 * and first-strong put it on the left. Her reading is full of these: Pali
 * terms, English titles, Latin names inside Hebrew prose.
 *
 * So the letters are counted instead. A line with a real share of Hebrew in it
 * is Hebrew. A quarter is the line, which is low on purpose — **Hebrew never
 * aligns left**, and an English sentence quoting one Hebrew word stays well
 * under it.
 */
const RTL_CHAR = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const RTL_RUN = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/g;
const LTR_RUN = /[A-Za-z\u00C0-\u024F]/g;
const RTL_SHARE = 0.25;

function baseDir(text) {
  const line = String(text || '');
  const rtl = (line.match(RTL_RUN) || []).length;
  if (!rtl) return 'ltr';
  const ltr = (line.match(LTR_RUN) || []).length;
  return rtl / (rtl + ltr) >= RTL_SHARE ? 'rtl' : 'ltr';
}

/* Set an element's direction from the text it is about to show.
 *
 * `dir="auto"` in the markup is left on the fields she types into, where the
 * browser should follow her keystrokes. Everywhere text is *shown* it is set
 * here instead, because auto is first-strong and first-strong is what put
 * "Listening to the Heart מתוך הספר" on the left.
 */
function setDir(el, text) {
  if (el) el.dir = baseDir(text);
}

/* Each line, on its own side.
 *
 * Her writing puts Hebrew and English in one piece, and a line belongs to the
 * language it is in: a Hebrew line reads from the right, an English line from
 * the left, whichever block they share. So a line is its own element with its
 * own direction, rather than a run inside someone else's paragraph.
 *
 * `render` is how a line's text becomes HTML — markdown or already escaped —
 * and it is passed in because both renderers want this and neither should
 * know about the other.
 */
function lineSpans(lines, render = (l) => l, from = null) {
  return lines
    .map((line, n) => {
      // A bulleted line hangs its wrapped text under the words, not under the
      // bullet. The bullet stays a character in her text — nothing here turns
      // lines into a <ul>, because grouping them would break the one rule this
      // function exists for: one line, one block, its own direction.
      const mark = fmt.isBulleted(line) ? ' bullet' : '';
      /* Which line of her text this is, when the caller knows.
       *
       * Only `renderPlain` does. It draws one span per line of the stored text,
       * so the two can be numbered against each other and a tap on a word can
       * be turned back into a position in the field. Markdown reflows — its
       * blocks are rebuilt, not copied — so there is no honest number to give,
       * and it gives none rather than a wrong one.
       */
      const at = from === null ? '' : ` data-line="${from + n}"`;
      return `<span class="ln${mark}"${at} dir="${baseDir(line)}">${render(line) || '&nbsp;'}</span>`;
    })
    .join('');
}

/* The addresses of the pictures in the item being rendered, read off the
 * `[1]: https://…` lines at its foot. The extractor puts them there so that
 * sixty characters of URL are not sitting in the middle of what she reads and
 * writes into; this is the other half of that, and without it a clipped post
 * shows no pictures at all. */
let imageRefs = Object.create(null);

function inline(text) {
  return autolink(text)
    .replace(/!\[([^\]]*)\]\[(\d+)\]/g, (whole, alt, n) => {
      const src = imageRefs[n] ? safeUrl(imageRefs[n]) : '';
      return src ? `<img src="${src}" alt="${alt}" loading="lazy">` : '';
    })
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
  /* The picture addresses come off the raw text, before escaping, because an
   * escaped `&` in a query string is not the address any more. A blockquote is
   * rendered by calling this again, so the outer item's pictures are kept and
   * put back afterwards rather than lost halfway down the page. */
  const outerRefs = imageRefs;
  const found = Object.create(null);
  const text = String(source || '')
    .replace(/^\[(\d+)\]:\s*(\S+)[^\n]*$/gm, (whole, n, url) => { found[n] = url; return ''; })
    .trimEnd();
  imageRefs = Object.assign(Object.create(null), outerRefs, found);

  const lines = esc(text).split('\n');
  const out = [];
  let i = 0;

  /* A line break she typed is a line break she meant.
   *
   * Standard markdown folds single newlines into one run — correct for a
   * document, wrong for a library of her own writing, where the first thing
   * she edited was a poem and it came back as a paragraph.
   *
   * Each line is also isolated with <bdi>. Her poem is Hebrew and English
   * together, and in one joined run the browser reorders the ends of mixed
   * lines: a Hebrew line ending in an English word puts that word somewhere
   * she did not write it, which reads as the word having gone missing. <bdi>
   * gives every line its own direction, worked out from its own text.
   */
  const flushParagraph = (buffer) => {
    if (buffer.length) {
      // The direction is written down rather than left to dir="auto" on the
      // container: that guess cannot see inside the lines' own direction, so a
      // Hebrew paragraph would come out aligned left. Hebrew never aligns left.
      const html = buffer.length > 1 ? lineSpans(buffer, inline) : inline(buffer[0]);
      out.push(`<p dir="${baseDir(buffer.join(' '))}">${html}</p>`);
    }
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
      out.push(`<h${level} dir="${baseDir(heading[2])}">${inline(heading[2])}</h${level}>`);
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
      out.push(`<blockquote dir="${baseDir(quoted.join(' '))}">`
        + `${renderMarkdown(unescapeForNest(quoted.join('\n')))}</blockquote>`);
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
      // The list is given the side its items mostly take, so the bullets sit on
      // the right of a Hebrew list; each item then keeps its own direction, so
      // one English line among them still reads from the left.
      out.push(`<${tag} dir="${baseDir(items.join(' '))}">`
        + `${items.map((t) => `<li dir="${baseDir(t)}">${inline(t)}</li>`).join('')}</${tag}>`);
      continue;
    }

    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || '')) {
      flushParagraph(buffer);
      const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const cell = (tag, c) => `<${tag} dir="${baseDir(c)}">${inline(c)}</${tag}>`;
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { rows.push(cells(lines[i])); i += 1; }
      out.push(`<table dir="${baseDir(head.join(' '))}">`
        + `<thead><tr>${head.map((c) => cell('th', c)).join('')}</tr></thead>`
        + `<tbody>${rows.map((r) => `<tr>${r.map((c) => cell('td', c)).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }

    buffer.push(line);
    i += 1;
  }
  flushParagraph(buffer);
  imageRefs = outerRefs;
  return out.join('\n');
}

/* ----------------------------------------------- her own writing, as typed
 * A note she wrote is not a document format. She typed a poem, and markdown
 * folded its lines into a paragraph and read its punctuation as syntax — her
 * answer was "no markdown". So what she writes is shown exactly as written:
 * every line break kept, and — apart from the two marks she asked for and can
 * see, below — every character a character.
 *
 * Two things are still rendered, because their text *is* markdown and showing
 * it raw would be worse than showing it formatted:
 *   - a saved web page, whose body the extractor wrote as markdown;
 *   - an imported vault note (it carries a `file_path`), written as markdown
 *     before this app existed.
 * Everything she types here, from now on, is plain.
 *
 * <bdi> per line, as above: her writing is Hebrew and English together, and
 * each line has to work out its own direction or the browser moves words to
 * the wrong end of a line.
 *
 * **Two marks were added to this on 2026-12-22, and the rest of it stands.**
 * She asked for bullets and bold, in her words *"both in writing and editing
 * state"*, and chose marks she can see while she writes over a rich-text field.
 * So `**bold**` is rendered inside a line and a line starting with `• ` hangs
 * its wrapped text under the words. `format.js` has the reasoning and the
 * tests; what matters here is what has **not** changed: every line break is
 * still a line break, every other character is still itself, and the marks are
 * matched one line at a time, so an unclosed `**` reaches nothing. A dash at
 * the start of a line still means nothing, because her old notes are full of
 * them.
 */
function isPlainNote(item) {
  return Boolean(item) && item.kind === 'note' && !item.file_path;
}

function renderPlain(source) {
  const text = esc(source || '');
  const blocks = text.split(/\n{2,}/);               // a blank line, a new block
  const gaps = text.match(/\n{2,}/g) || [];
  let line = 0;                 // which line of her text this block starts on
  return blocks
    .map((block, b) => {
      const lines = block.split('\n');
      const html = `<p dir="${baseDir(block)}">${lineSpans(lines, fmt.boldSpans, line)}</p>`;
      // The run of breaks between two blocks is one more than the blank lines
      // it draws, so the next block starts that much further down.
      line += lines.length + (gaps[b] ? gaps[b].length - 1 : 0);
      return html;
    })
    .join('\n');
}

function renderBody(item) {
  return isPlainNote(item) ? renderPlain(item.body) : renderMarkdown(item.body);
}

// Blockquote contents are re-rendered, so the one level of escaping already
// applied has to come back off before the nested pass escapes it again.
function unescapeForNest(text) {
  return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}

// ------------------------------------------------------------------ data

// Everything except `body` and `fts`. The stream only needs enough to draw an
// entry, and a few hundred full snapshots is megabytes of text nobody is
// reading yet — the body is fetched when an item is actually opened.
const CARD_COLUMNS = 'id, kind, title, author, source_url, source_date, '
  + 'file_path, storage_path, why, status, created_at, updated_at';

async function loadItems() {
  const { data, error } = await db.rpc('search_items', { q: state.query }).select(CARD_COLUMNS);

  /* No signal, or the server said no. Draw this browser's copy rather than
   * nothing: before this layer existed, a failed fetch left an empty page that
   * looked exactly like having saved nothing. */
  if (error) {
    console.error(error);
    state.items = store.view();
    renderList();
    showSync();
    return;
  }

  // Only the whole stream is worth keeping; a search result is a slice of it.
  if (!state.query) store.remember(data || []);
  const found = data || [];
  if (state.query) found.push(...await foundBySummary(state.query, found));
  state.items = store.view(found);

  // Tags, for the suggestion row and the entries.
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

/* Items whose summary answers the search, that nothing else about them did.
 *
 * A PDF has no text of its own here, so its summary is the only thing that can
 * find it by what it says. `search_items` reads `items` alone. */
async function foundBySummary(query, already) {
  const { data: rows } = await db.from('notes').select('item_id')
    .eq('source', SUMMARY).eq('deleted', false)
    .textSearch('body', query, { type: 'websearch', config: 'simple' });
  const have = new Set(already.map((it) => it.id));
  const ids = [...new Set((rows || []).map((r) => r.item_id))].filter((id) => !have.has(id));
  if (!ids.length) return [];
  const { data } = await db.from('items').select(CARD_COLUMNS).in('id', ids).eq('deleted', false);
  return data || [];
}

/* Every tag she has used, most-used first.
 *
 * The order is the whole point. The suggestion row shows twelve of these, and
 * alphabetically the first twelve of 215 tags were twelve words starting with
 * "a" — `agents`, `ai`, `ajahn-amaro`, `ajahn-chah` and so on. That is the
 * alphabet, not a suggestion, and it hid every tag she actually uses.
 *
 * How often a tag is used is derived from the items themselves, so it needs no
 * tidying and cannot go stale. The count arrives as an embedded aggregate; if
 * that ever stops working the names still come back, so the row falls back to
 * alphabetical rather than emptying out.
 */
async function loadTags() {
  let { data, error } = await db.from('tags').select('name, item_tags(count)').order('name');
  if (error) ({ data } = await db.from('tags').select('name').order('name'));
  state.tags = (data || [])
    .map((t) => ({ name: t.name, used: Number(t.item_tags?.[0]?.count ?? 0) }))
    .sort((a, b) => b.used - a.used || a.name.localeCompare(b.name));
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

/* Which items the page shows.
 *
 * There are no tabs any more. The home page is one stream holding everything
 * she has — her saves and the AI's notes together, newest first — and the
 * narrowing lives on the search page as chips: Everything · Only mine · AI
 * notes · Archived. The tabs were four permanent buttons answering a question
 * that gets asked about once a week.
 *
 * `claude-written` is still how an AI note is known: the tag is the fact, and
 * anything the AI writes later carries it by itself. Archived is the one state
 * she sets by hand, and the only thing `status` still decides.
 *
 * All 111 of them were hidden on 2026-12-16, and the controls that narrowed to
 * them went with it — the "AI notes" and "Only mine" chips and the foot's AI
 * link. With nothing tagged, "Only mine" showed exactly what "Everything"
 * showed and "AI notes" showed an empty page: three controls answering a
 * question that no longer exists. The filtering below is kept, so restoring
 * the rows restores the behaviour; only the buttons are gone, and each is one
 * line in the git history.
 */
function isAiNote(item) {
  return (state.itemTags?.[item.id] || []).includes('claude-written');
}

function visible() {
  const live = withTag(state.items);
  if (state.scope === 'ai') return live.filter(isAiNote);
  if (state.scope === 'mine') return live.filter((it) => !isAiNote(it));
  return live;                       // the home page: everything she has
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
  leaveInside();
  renderList();
}

// --------------------------------------------------------------- the list

/* ------------------------------------------------------------- the timeline
 * Everything in one column, newest first, the way the diary reads.
 *
 * Sorted and grouped by `placeOf`: the last edit, or when a thing entered the
 * library if she has not edited it (2026-12-30, her decision). The month and the
 * date in the margin follow the same date, and an edited entry carries both
 * dates in its grey line. Every item has a `created_at`, and for the imported notes it is the vault's own date, not the
 * day of the import, so this runs back to 2026-08 rather than starting at a
 * flat wall of December. Where a page also carries a published date and the
 * two differ, the row says so: a 2019 essay saved last month is both, and
 * hiding either would be a quiet lie about which date this is.
 *
 * Clicking an entry opens the item on the reading page. It opened a preview in
 * place until 2026-12-28; her words: *"it does not add value."* The body is not
 * in the list query — a few hundred snapshots is megabytes nobody is reading —
 * so `openItem` fetches that one item's text and keeps it.
 */
function monthOf(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}`;
}

function monthName(iso) {
  return new Date(iso).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

/* The date in the left margin: the day large, the weekday under it. The month
   is not repeated here — the hairline above the entry carries it. */
function dayNum(iso) {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric' });
}

function dayWeek(iso) {
  return new Date(iso).toLocaleDateString(undefined, { weekday: 'short' });
}

const TRASH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" '
  + 'stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'
  + '<path d="M4 7h16"/><path d="M10 11v6"/><path d="M14 11v6"/>'
  + '<path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/></svg>';

/* Deleting, from wherever she is: the entry in the stream or the reader.
 *
 * One function because a delete is permanent now and the question asked before
 * it must be the same question in both places — a second copy of this dialog
 * is a second chance to word it more softly.
 */
function deleteItem(item) {
  if (!item) return false;
  if (!confirm(`Delete \u201c${item.title || 'Untitled'}\u201d?\n\n`
    + 'It is removed from the database, with its tags and any highlights in '
    + 'it. There is no undo and no archive: this really is gone.')) return false;
  changeItem(item.id, { deleted: true });
  if (state.open && state.open.id === item.id) backToList();
  renderList();
  flush();
  return true;
}

/* Archive is gone, 2026-12-17. It hid an item without deleting it, which is
 * what Delete already did, so the two were one feature wearing two names. Her
 * decision: *"no need for an archive feature, if i delete something let it go,
 * remove it for the db, gone forever."* The `status` column is left in the
 * table; nothing reads it now.
 */

/* Slide an entry aside to uncover the bin, the way a phone's list does.
 *
 * Her idea, and the right one for a delete with no undo: on a phone the bin
 * was simply hidden, because a button sitting under a thumb is pressed by
 * accident. A pull to the side cannot be an accident, and it still takes a
 * second, aimed tap to delete.
 *
 * Only a touch does this. A mouse keeps hover, which is already two moves and
 * costs nothing on a screen with room for it.
 *
 * The browser keeps vertical scrolling: `touch-action: pan-y` on the entry
 * leaves it in charge up and down, and the first few pixels decide which
 * gesture this is — anything more vertical than sideways is a scroll and this
 * lets go of it at once. A thumb is never straight.
 */
const SWIPE_OPEN = 62;      // what the entry uncovers, matching the CSS
const SWIPE_DECIDE = 8;     // pixels before the gesture is one thing or another
let swipedRow = null;

function closeSwipe() {
  if (!swipedRow) return;
  swipedRow.classList.remove('is-open');
  swipedRow.querySelector('.tlHead').style.transform = '';
  swipedRow = null;
}

function swipeToReveal(row) {
  const head = row.querySelector('.tlHead');
  let startX = 0, startY = 0, shift = 0, down = false, sideways = false;

  row.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    if (swipedRow && swipedRow !== row) closeSwipe();
    startX = e.clientX; startY = e.clientY;
    shift = row.classList.contains('is-open') ? -SWIPE_OPEN : 0;
    down = true; sideways = false;
  });

  row.addEventListener('pointermove', (e) => {
    if (!down) return;
    const byX = e.clientX - startX;
    const byY = e.clientY - startY;
    if (!sideways) {
      if (Math.abs(byY) > Math.abs(byX)) { down = false; return; }   // a scroll
      if (Math.abs(byX) < SWIPE_DECIDE) return;
      sideways = true;
      row.classList.add('is-dragging');
    }
    const from = row.classList.contains('is-open') ? -SWIPE_OPEN : 0;
    shift = Math.max(-SWIPE_OPEN, Math.min(0, from + byX));
    head.style.transform = `translateX(${shift}px)`;
  });

  const letGo = () => {
    if (!down) return;
    down = false;
    row.classList.remove('is-dragging');
    if (!sideways) return;
    head.style.transform = '';
    // Past halfway it opens, short of it it falls back. Nothing is deleted by
    // the gesture itself.
    if (shift < -SWIPE_OPEN / 2) { row.classList.add('is-open'); swipedRow = row; }
    else if (swipedRow === row) closeSwipe();
    else row.classList.remove('is-open');
  };
  row.addEventListener('pointerup', letGo);
  row.addEventListener('pointercancel', letGo);
}

function renderTimeline(rows, list) {
  const sorted = [...rows].sort(byPlace);
  let month = '';

  for (const it of sorted) {
    const place = placeOf(it);
    if (monthOf(place) !== month) {
      month = monthOf(place);
      const head = document.createElement('h2');
      head.className = 'tlMonth';
      head.id = `m-${month}`;
      head.textContent = monthName(place);
      list.appendChild(head);
    }

    const row = document.createElement('article');
    row.className = 'tl';
    const written = it.source_date && when(it.source_date) !== when(it.created_at)
      ? `written ${when(it.source_date)}` : '';
    const edited = editedAt(it) ? whenLabel(it) : '';
    /* The why rides on the closed entry, set as prose. It is the field this
     * library is built around, and an entry that has one should not look like
     * an entry that does not — that difference is the map of what she has
     * actually thought about. */
    row.innerHTML = `
      <button class="tlHead" type="button">
        <span class="tlDate">
          <b>${esc(dayNum(place))}</b>${esc(dayWeek(place))}
          ${isAiNote(it) ? '<span class="ai">AI</span>' : ''}
        </span>
        <span class="tlMain">
          <span class="tlTitle" dir="${baseDir(it.title)}">${esc(it.title || 'Untitled')}</span>
          ${it.why ? `<span class="tlLine" dir="${baseDir(it.why)}">${esc(it.why)}</span>` : ''}
          <span class="tlMeta">${esc(provenance(it))}${written ? ` · ${esc(written)}` : ''}${edited ? ` · ${esc(edited)}` : ''}</span>
        </span>
      </button>
      <span class="tlActs">
        <button class="iconBtn danger" type="button"
                title="Delete" aria-label="Delete">${TRASH_ICON}</button>
      </span>`;

    row.querySelector('.tlHead').addEventListener('click', async () => {
      // An entry pulled aside is waiting for an answer, so the tap that lands
      // on it puts it back rather than opening the item underneath.
      if (row.classList.contains('is-open')) { closeSwipe(); return; }
      // The text is fetched first, so the entry shows it heard the click.
      row.classList.add('is-opening');
      try { await openItem(it.id); } finally { row.classList.remove('is-opening'); }
    });
    swipeToReveal(row);
    row.querySelector('.tlActs button').addEventListener('click', (e) => {
      e.stopPropagation();
      if (deleteItem(it)) swipedRow = null; else closeSwipe();
    });
    list.appendChild(row);
  }
}

function renderList() {
  const scoped = withTag(state.items);
  const counts = { all: 0, mine: 0, ai: 0 };
  for (const it of scoped) {
    counts.all += 1;                        // the page holds both kinds
    if (isAiNote(it)) counts.ai += 1; else counts.mine += 1;
  }

  const pill = $('tagFilter');
  pill.hidden = !state.tag;
  $('tagRename').hidden = !state.tag;
  if (state.tag) pill.textContent = `${state.tag} ✕`;
  for (const span of document.querySelectorAll('[data-count]')) {
    span.textContent = counts[span.dataset.count] || '';
  }
  for (const chip of document.querySelectorAll('.scope')) {
    chip.classList.toggle('is-on', chip.dataset.scope === state.scope);
  }

  const rows = visible();
  const list = $('list');
  list.innerHTML = '';
  list.classList.add('stream');
  renderTimeline(rows, list);

  const nothing = rows.length === 0;
  $('empty').hidden = !nothing;
  if (nothing) {
    $('empty').textContent = state.query
      ? `Nothing matches “${state.query}”.`
      : state.tag
        ? `Nothing tagged “${state.tag}” here.`
        : 'Nothing saved yet.';
  }
}

/* The search page: one field, and the chips that used to be tabs.
 *
 * It is a page rather than a dropdown on purpose. Searching is also where
 * "show me everything I have about X" will one day live, and that answer needs
 * room — so the shape is already right for it. */
function openFind() {
  state.finding = true;
  $('findPanel').hidden = false;
  $('findBtn').classList.add('is-on');
  $('search').focus();
  $('search').select();
}

function closeFind({ clear = true } = {}) {
  state.finding = false;
  $('findPanel').hidden = true;
  $('findBtn').classList.remove('is-on');
  if (!clear) return;
  const had = state.query || state.scope !== 'all';
  $('search').value = '';
  state.query = '';
  state.scope = 'all';
  if (had) loadItems();
}

function setScope(scope) {
  state.scope = scope;
  renderList();
}

// ------------------------------------------------------------- the reader

async function openItem(id) {
  // Usually it is already loaded. Following a connection can reach one that the
  // current search or tag filter left out, so fall back to fetching it.
  let item = state.items.find((it) => it.id === id);
  if (!item) {
    const { data } = await db.from('items').select('*').eq('id', id).maybeSingle();
    if (!data) return;
    item = withQueued(data);
  }
  state.open = item;
  /* Every wait below ends in this question. A second click, Back or + while the
   * first item is still loading must win, or the slow one draws over it. */
  const movedOn = () => state.open !== item;
  await loadBody(item);
  if (movedOn()) return;

  titleOf = null;
  showTitle(item.title);
  showMeta(item);

  renderReaderTags(item);
  $('rdWhy').value = item.why || '';
  showWhy(item.why);
  say($('whyState'), '');
  say($('readState'), '');

  /* The original is shown whenever there is one — text or no text.
   *
   * This was an `else`: a stored file appeared only when nothing had been
   * written. That was true of every file until 2026-12-19, when a PDF could
   * suddenly have a body — the summary — and the summary quietly took the
   * paper's place. She was left holding a description of a document with no way
   * to open the document, which is the exact opposite of what a summary is for.
   * Her own words on reading the first one: *"not sure if the best approach
   * would be to add ai chat there or send myself to actaully read the
   * article."* It could not send her anywhere; the link was gone.
   *
   * So a summary now **ends in the paper**, and an image with notes on it still
   * shows the image.
   */
  let original = '';
  if (item.storage_path) {
    const { data } = await db.storage.from('originals').createSignedUrl(item.storage_path, 3600);
    if (movedOn()) return;
    const url = data?.signedUrl;
    original = url
      ? (item.kind === 'image'
        ? `<img src="${esc(url)}" alt="${esc(item.title)}">`
        : `<p class="original"><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">`
          + 'Open the original</a></p>')
      : '<p class="meta">The original could not be opened.</p>';
  }

  /* The pointer says the words can be written in.
   *
   * Tapping her own note opens it for writing, and nothing on a reading page
   * announces that. A text cursor over the words is the whole explanation,
   * costs no space, and says nothing on anything she cannot tap — the same
   * move as the `+` on a tag pill. */
  $('rdBody').classList.toggle('writable', isPlainNote(item) && canEdit(item));

  /* Built once and kept, because every highlight redraws it.
   *
   * It used to be assigned here and then rebuilt by hand in three other places
   * with `renderMarkdown(body)` — which was wrong twice over: it rendered one
   * of her own plain notes as markdown, and it dropped the link to the original
   * appended below, so highlighting the summary of a PDF took away the only way
   * to open the paper until she reloaded. `paintReader` draws from this. */
  state.original = original;
  state.bodyHtml = bodyHtmlFor(item);
  $('rdBody').innerHTML = state.bodyHtml;
  setDir($('rdBody'), item.body);

  state.summary = undefined;
  drawSummary();
  say($('summariseState'), summarising.has(item.id) ? 'Reading it\u2026' : '');
  showSummarise();

  // A conversation belongs to one document, so opening another ends it. Nothing
  // of it is written down unless she kept it, and that is on purpose.
  state.chat = null;
  showAsk(item);

  /* The notes before the highlights, and not beside them.
   *
   * `paintReader` draws a mark into the note it was taken from, so the note has
   * to exist first. In a `Promise.all` the two finish in whatever order the
   * network decides, and on the slow half of those orders every mark inside a
   * note silently did not draw. */
  state.notes = [];
  await renderNotes();
  if (movedOn()) return;
  await Promise.all([renderLinks(), renderHighlights()]);
  if (movedOn()) return;
  keepPlace();
  readerActions(true);
  $('reader').hidden = false;
  $('list').hidden = true;
  $('empty').hidden = true;
  $('foot').hidden = true;
  $('writePanel').hidden = true;
  $('tagLine').hidden = true;
  closeFind({ clear: false });
  window.scrollTo(0, 0);
  enterInside();
}

/** The grey line under the title. Redrawn on an edit, so its time is current. */
function showMeta(item) {
  const bits = [vaultFolder(item.file_path) || KIND_LABEL[item.kind] || item.kind];
  if (item.author) bits.push(item.author);
  if (item.source_date) bits.push(`written ${when(item.source_date)}`);
  bits.push(whenLabel(item));
  const link = safeUrl(item.source_url);
  $('rdMeta').innerHTML = esc(bits.join(' · '))
    + (link ? ` · <a href="${link}" target="_blank" rel="noopener noreferrer">${esc(host(link))}</a>` : '');
}

/** The text, and under it the way to the original when there is one. */
function bodyHtmlFor(item) {
  if (item.body) return renderBody(item) + (state.original || '');
  return state.original || '<p class="meta">No text was stored for this one.</p>';
}

/* Re-read is gone, 2026-12-17.
 *
 * It fetched the page again from the server and replaced the saved text. The
 * clipper took its reason away: the server cannot get past Yahoo, a login or a
 * page that builds itself in the browser, which is the whole point of the
 * extension, so on most of what she saves now Re-read could only fail or come
 * back with less. Clipping the page again does the same job from inside the
 * browser and keeps the why, the tags and the highlights.
 *
 * It was also the one control in the app that could overwrite her own writing,
 * and a bulk version of it once destroyed a poem she had typed a third of
 * herself. Her answer when asked whether it was still needed: take it away.
 * `offerUndo` went with it — it existed only to catch that mistake.
 */

/* ------------------------------------------------------------- editing it
 *
 * There is no editor in the reader any more. Editing a clipped page and
 * writing something new are the same act — her decision, 2026-12-16 — so Edit
 * opens the write screen on this item and the form that used to live here is
 * gone, along with its Save, its Cancel and its "leave without saving?"
 * question. Nothing can be left unsaved now, so there is nothing to ask about.
 *
 * Highlights are still anchored to their quote rather than to a position, so a
 * mark whose sentence survives the edit is found again and re-drawn. One whose
 * text she removed stops drawing; the row and its note stay, which is how an
 * orphaned highlight has always behaved here.
 */

/* An original with no text of its own — a PDF or an image — is not editable
 * yet: the reader shows the file where the text would go, and writing into
 * `body` would quietly replace it on screen. Everything that has words, has
 * Edit. */
function canEdit(item) {
  return Boolean(item) && (Boolean(item.body) || !item.storage_path);
}

/* The tags an item has, on the page where she is deciding what it is.
 *
 * **The reading page had never shown them.** Not out of step with the database
 * — absent: there was no markup for a tag in the reader at all, and nothing had
 * ever drawn one. They were on a card in the stream and in the write screen's
 * field, which are the two places you look when you are *finding* something or
 * *changing* it, and nowhere in the one place you look when you are reading it.
 * So the categoriser's whole job was invisible on the page where its answer
 * matters.
 *
 * Found by her, 2026-12-19: *"in reading mode i dont see the tags so something
 * is off or not synced properly there."* The instinct was right and the
 * diagnosis was not, which is worth writing down — she was ready to leave it as
 * a glitch that might heal, and a gap does not heal.
 *
 * They go with the grey machinery under the title, not under her reason: what a
 * thing has been called is the same kind of fact as what kind of thing it is
 * and when it was saved. Tapping one filters the stream by it, exactly as on a
 * card — `setTag` already closes the reader, so there is nothing to add for
 * that.
 */
function renderReaderTags(item) {
  const box = $('rdTags');
  const tags = (state.itemTags?.[item.id] || []).filter(Boolean);
  box.hidden = !tags.length;
  box.innerHTML = tags
    .map((t) => `<span class="chip" data-tag="${esc(t)}" role="button" tabindex="0">${esc(t)}</span>`)
    .join('');
  for (const chip of box.querySelectorAll('.chip')) {
    chip.addEventListener('click', () => setTag(chip.dataset.tag));
    chip.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      setTag(chip.dataset.tag);
    });
  }
}

/* The why, shown rather than parked in a form field.
 *
 * It used to live in a textarea for good, so a reason she had already written
 * looked exactly like an empty form: three lines tall, scrolling if it was
 * long, and easy to read as "nothing here yet". It is the one field this whole
 * library is built around, so it reads as prose, and **the prose itself is the
 * control** — clicking the line turns it into a field (`editWhy`).
 *
 * ~~**An item with no reason shows nothing at all.**~~ **Half of this was
 * wrong, and she found it 2026-12-18.** Her words, 2026-12-16, were: *"this
 * should appear only the first time an item is saved, not every time (we have a
 * way to add thoughts)."* What that argued against was **a form** — an empty
 * three-row textarea standing over every one of the 121 imported items, asking
 * to be filled in on every page she opens to read. What was built instead was
 * nothing at all, which also removed the only way in: with no box, no field and
 * no why on the write screen, a reason could never be added to an item that
 * arrived without one. Her question: *"if i have no technical way to add them
 * how can i go back and fill them?"*
 *
 * So an item with no reason now shows **one grey line in the place the reason
 * would be** — `WHY_PROMPT`, which becomes the field when she clicks it. It is
 * the same control as a written reason, not a second one, and it is a line
 * rather than a form.
 *
 * ~~The Edit button beside it.~~ **Gone 2026-12-18.** One button for one line,
 * a few inches under a pencil at the top of the page that edits everything
 * else. Her words: *"i only mean the separate button."* Nothing it did is lost
 * — the line it sat under does it.
 *
 * This reverses the note from 2026-12-15 that an empty why should still be a
 * field. That was reasoned from the save flow; this is from reading. The
 * reversal still stands: a field is not what came back, a line is.
 */
const WHY_PROMPT = 'Why did you save this?';

function showWhy(why, open = false) {
  const written = Boolean(String(why || '').trim());
  const read = $('rdWhyRead');
  // An empty reason reads as an invitation, not as a blank: one grey line in
  // the place the reason would be.
  read.textContent = written ? why : WHY_PROMPT;
  read.classList.toggle('none', !written);
  setDir(read, read.textContent);
  // `open` is the field she is standing in: clearing a reason and tabbing away
  // must not swap the field out from under her mid-sentence.
  read.hidden = open;
  $('rdWhy').hidden = !open;
}

/* The title, changed the way the reason is: click the words, type, click away.
 *
 * Her own notes had no way in at all. Their title is the first line of the text,
 * and the write screen hides the field on purpose (*"title - no need"*), so the
 * reading page is the one place that works for every kind of item. Her words,
 * 2026-12-28: *"i can't edit the title, i am not sure how it's created."*
 *
 * `titleOf` is the item being renamed. Back hides the field while she is still
 * in it, and by then `state.open` is already empty.
 */
let titleOf = null;
let titleWas = '';        // before she clicked: deleting letter by letter saves each step

function showTitle(title) {
  $('rdTitle').textContent = title || 'Untitled';
  setDir($('rdTitle'), title);
  $('rdTitle').hidden = false;
  $('rdTitleField').hidden = true;
}

function editTitle() {
  if (!state.open || !window.getSelection().isCollapsed) return;   // a drag is copying
  titleOf = state.open;
  titleWas = titleOf.title || '';
  const field = $('rdTitleField');
  field.value = titleOf.title || '';
  setDir(field, field.value);
  $('rdTitle').hidden = true;
  field.hidden = false;
  autoGrow(field);
  field.focus();
}

/* Saved as she types, like everything else. An emptied field is not saved as a
 * blank: when she leaves it, her own note goes back to its first line, and
 * anything else keeps the title it had. */
function typeTitle() {
  const field = $('rdTitleField');
  autoGrow(field);
  setDir(field, field.value);
  const title = field.value.replace(/\s+/g, ' ').trim();
  if (titleOf && title) changeItem(titleOf.id, { title });
}

function leaveTitle() {
  const item = titleOf;
  if (!item) return;
  titleOf = null;
  let title = $('rdTitleField').value.replace(/\s+/g, ' ').trim();
  if (!title) {
    title = (isPlainNote(item) && firstLine(item.body)) || titleWas;
    if (title !== (item.title || '')) changeItem(item.id, { title });   // only a change is an edit
  }
  showTitle(title);
}

/* Into the field, from the line. */
function editWhy() {
  $('rdWhyRead').hidden = true;
  $('rdWhy').hidden = false;
  $('rdWhy').focus();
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

  // `deleted = false` is not optional here. A delete in this app is a tombstone,
  // not a removal, and row level security still hands her own hidden rows back —
  // so the 111 AI notes went on showing as connections after they were hidden,
  // which is how she found this.
  const { data: others } = await db.from('items')
    .select('id, title, file_path, status').eq('deleted', false)
    .in('id', [...new Set(edges.map((e) => e.other))]);
  const byId = new Map((others || []).map((o) => [o.id, o]));

  // Grouped by what the relationship is called from this end, so a page reads
  // "Written from … / Links to … / Linked from …" rather than one flat pile.
  const groups = new Map();
  for (const edge of edges) {
    const item = byId.get(edge.other);
    if (!item) continue;                       // the other end is gone or hidden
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

/* Where she was in the time line, so Back puts her there and not at the top.
 *
 * Every look at an item leaves the list now that there is no preview, so losing
 * the place would cost her a scroll each time. Something that did not come from
 * the list — a page just captured — goes back to the top, where it is. */
function keepPlace() {
  if (!$('list').hidden) state.listY = window.scrollY;
  else if ($('reader').hidden) state.listY = 0;
}

/** Leaving the reading page for the time line, at the entry she left from. */
function backToList() {
  closeReader();
  window.scrollTo(0, state.listY);
  leaveInside();
}

/* The browser's own Back, and the swipe from the edge of a phone.
 *
 * The app is one page that hides and shows its parts, so the browser had never
 * seen her go anywhere and its Back button stayed grey. Her words, 2026-12-28:
 * *"the only way to do back is to scroll up and use the tool option."*
 *
 * So being inside an item, reading or writing, is **one** step in the browser's
 * history, however she moves in there: Back from anything is the time line, the
 * same as the app's own. Leaving by the app's Back takes that step out again, or
 * the browser's button would stay lit with nothing behind it.
 *
 * `history.back()` answers later, not at once. `leaving` says the answer on its
 * way is ours, so it can never close something she opened in the meantime.
 */
let leaving = false;
history.scrollRestoration = 'manual';       // `listY` does this, and knows the list

const insideId = () => state.write?.id || state.open?.id;

function enterInside() {
  if (leaving) return;                      // `onBrowserBack` puts the step back
  const step = { inside: true, id: insideId() };
  if (history.state?.inside) history.replaceState(step, '');
  else history.pushState(step, '');
}

function leaveInside() {
  if (leaving || !history.state?.inside) return;
  leaving = true;
  history.back();
}

async function onBrowserBack(e) {
  if (leaving) {
    leaving = false;
    if (insideId()) enterInside();
    return;
  }
  if (e.state?.inside) {                    // Forward: the item she just left
    await openItem(e.state.id);
    if (!insideId()) leaveInside();         // it has been deleted since
    return;
  }
  if ($('whyAsk').open) $('whyAsk').close();
  if (state.write) endWrite();
  else if (state.open) backToList();
}

function closeReader() {
  hideTip();
  readerActions(false);
  state.chat = null;
  $('askBox').hidden = true;
  $('askPanel').hidden = true;
  state.open = null;
  $('reader').hidden = true;
  $('list').hidden = false;
  $('foot').hidden = false;
  $('tagLine').hidden = false;
  renderList();
}

/* A thought about the whole item, written later.
 *
 * It moved below the text, and went quiet when there is nothing in it: it used
 * to open every item with an empty form above the first word, which is the
 * wrong way round — a later thought is had *after* reading. Her question was
 * whether the highlight tooltip had replaced it. It has not: a highlight's
 * note is tied to a passage, and coming back to a whole piece a month on has
 * no passage to select.
 */
async function renderNotes() {
  const { id } = state.open;
  const { data } = await db.from('notes').select('*')
    .eq('item_id', id).eq('deleted', false).order('created_at');
  if (state.open?.id !== id) return;       // she has opened something else
  const rows = data || [];
  // The summary is a note in the table and never one in her list.
  state.notes = rows.filter((n) => n.source !== SUMMARY);
  if (data) state.summary = rows.filter((n) => n.source === SUMMARY).pop() || null;
  paintReader();
  showSummarise();
}

/* The AI's summary, above the text and apart from it, for an article and a PDF
 * alike. A PDF's used to fill the item's empty body, where nothing said it was
 * not hers; those written before 2026-12-26 are still there.
 *
 * Nothing may be put over the text, so this is a row in `notes` marked
 * `source: 'summary'`: it can be highlighted like any note (`note_id`), it is
 * deleted with its item, and it is never mistaken for something she thought. */
const SUMMARY = 'summary';

function drawSummary() {
  const row = state.summary;
  $('rdSummary').hidden = !row;
  // Each paragraph on the side its own language belongs to.
  $('rdSummaryText').innerHTML = !row ? '' : row.body.split(/\n+/).filter((p) => p.trim())
    .map((p) => `<p dir="${baseDir(p)}">${esc(p)}</p>`).join('');
}

/* Really deleted, like everything here, and its marks go with it. */
async function dropSummary() {
  const row = state.summary;
  if (!row || !state.open) return;
  const marked = state.highlights.some((h) => h.note_id === row.id);
  if (!confirm(marked
    ? 'Delete this summary, and what you highlighted in it?'
    : 'Delete this summary?')) return;
  const { error } = await db.from('notes').delete().eq('id', row.id);
  if (error) { say($('summariseState'), `Not deleted. ${error.message}`, true); return; }
  if (state.summary?.id !== row.id) return;
  hideTip();
  state.summary = null;
  state.highlights = state.highlights.filter((h) => h.note_id !== row.id);
  paintReader();
  showSummarise();
}

/* The notes list from `state.notes`. Drawing is separate from fetching because
 * a note is redrawn every time a highlight inside it changes, and refetching
 * the list to move one mark would be a network round trip for nothing. */
function drawNotes() {
  const rows = state.notes;
  /* Two spans that are not decoration.
   *
   * `.noteText` is the markable root — a highlight taken from a note is found
   * again inside this span, so the date and the `AI` beside it stay outside
   * any quote. `data-note` on the `li` is how a mark knows which note it
   * belongs to when it is drawn back.
   *
   * `source` is null on everything she has typed, so `AI` draws on a kept
   * transcript and nowhere else. It is here because she chose to keep those in
   * this list rather than apart from it, and a list of her own thoughts must
   * not quietly contain something she did not think. */
  $('rdNotes').innerHTML = rows.map((n) => `
    <li data-note="${esc(n.id)}" dir="${baseDir(n.body)}">${n.source === 'ai' ? '<span class="who">AI</span>' : ''}<span class="noteText">${esc(n.body)}</span><span class="when">${esc(when(n.created_at))}</span></li>`).join('');
  $('rdNotesHead').hidden = rows.length === 0;
  $('noteRow').hidden = true;
  $('noteOpen').hidden = false;
  $('noteOpen').textContent = rows.length ? '+ Add another' : '+ Add a thought';
}

// ------------------------------------------------------------- highlighting
/* Select text in the reader and a small tooltip offers to keep it.
 *
 * Selecting is the browser's own — nothing here reimplements it, which is the
 * whole point: it behaves like selecting text anywhere else, on a phone
 * included. All this adds is the offer.
 *
 * A highlight stores the WORDS, never a position: the quote, plus ~40
 * characters either side. Offsets break the moment a page is re-extracted or a
 * typo is fixed; the quote does not, and the context either side is what tells
 * two copies of the same sentence apart. If the text is gone the highlight
 * simply does not draw — it is still a row, and still carries its note.
 */
const CONTEXT = 40;

/* The body as one run of plain text, with a note of where each text node
 * starts in it. This is the map between what she selected on screen and what
 * is written down. */
function textMap(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let text = '';
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    nodes.push({ node: n, at: text.length, len: n.nodeValue.length });
    text += n.nodeValue;
  }
  return { text, nodes };
}

/* It took a root from 2026-12-26. Until then there was one markable thing on
 * the page and this function knew which it was; now there are several, and
 * which one a quote belongs to is written down in `highlights.note_id`. */
function bodyText() { return textMap($('rdBody')); }

/* Counted with a range rather than looked up among the text nodes, because a
 * selection often ends on an element: a triple click ends at the start of the
 * next line's. Those were saved with a quote that could never be found again. */
function offsetIn(root, node, offset) {
  const upTo = document.createRange();
  upTo.selectNodeContents(root);
  upTo.setEnd(node, offset);
  return upTo.toString().length;
}

/* Back the other way: a place in the plain text → a place in the document. */
function pointAt(map, at, atEnd) {
  for (const n of map.nodes) {
    const stop = n.at + n.len;
    if (atEnd ? (at > n.at && at <= stop) : (at >= n.at && at < stop)) {
      return { node: n.node, offset: at - n.at };
    }
  }
  const last = map.nodes[map.nodes.length - 1];
  return last ? { node: last.node, offset: last.len } : null;
}

/* Which markable text a node sits in, if any.
 *
 * Two kinds, and the difference is the whole of `note_id`: the item's own text,
 * which is what could be marked until 2026-12-26, and a single note's words.
 * A note's `.noteText` span is the root rather than its `<li>`, so the date
 * under it and the `AI` beside it cannot be selected into a quote — they are
 * machinery, and a highlight that swallowed them would never match again.
 */
function markableRoot(node) {
  const el = node.nodeType === 1 ? node : node.parentElement;
  if (!el) return null;
  if ($('rdBody').contains(el)) return { root: $('rdBody'), noteId: null };
  if (state.summary && $('rdSummaryText').contains(el)) {
    return { root: $('rdSummaryText'), noteId: state.summary.id };
  }
  const text = el.closest ? el.closest('.noteText') : null;
  if (text && $('rdNotes').contains(text)) {
    const li = text.closest('li[data-note]');
    if (li) return { root: text, noteId: li.dataset.note };
  }
  return null;
}

/* The selection, if there is one and it is in something that can be marked.
 *
 * **A selection that runs past the text is cut back to it, not refused.** It
 * used to need both ends inside, so dragging a little below the last line, or
 * triple-clicking it, gave no tooltip — and the tap she made next to see why
 * opened the piece for editing. Her report, 2026-12-27. */
function selectionInText() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const whole = sel.getRangeAt(0);
  const places = [markableRoot(whole.startContainer), markableRoot(whole.endContainer)];
  if (whole.intersectsNode($('rdBody'))) places.push({ root: $('rdBody'), noteId: null });

  for (const where of places) {
    if (!where) continue;
    const range = document.createRange();
    range.selectNodeContents(where.root);
    if (whole.compareBoundaryPoints(Range.START_TO_START, range) > 0) {
      range.setStart(whole.startContainer, whole.startOffset);
    }
    if (whole.compareBoundaryPoints(Range.END_TO_END, range) < 0) {
      range.setEnd(whole.endContainer, whole.endOffset);
    }
    if (range.toString().trim().length >= 2) return { range, ...where };
  }
  return null;
}

/* What a note is for, asked the same way wherever it is asked. */
const NOTE_ASK = 'What does this one say to you?\n\n'
  + 'This is what the AI reads when it looks for connections — the mark says '
  + 'it mattered, the note says why.';

/* The tooltip in its three states: offering to highlight what is selected;
 * what can be done to a mark that has no note; and — for a mark that has one —
 * the note itself, which is the reason it was written. A hover title cannot be
 * read on a phone, so clicking is what shows it. */
function showTip(rect, { adding, note }) {
  const tip = $('hlTip');
  const text = $('hlText');
  $('hlAdd').hidden = !adding;
  $('hlAddNote').hidden = !adding;
  $('hlNote').hidden = adding;
  $('hlDrop').hidden = adding;
  text.hidden = adding || !note;
  text.textContent = note || '';
  setDir(text, note);
  $('hlNote').textContent = note ? 'Edit' : 'Note';
  tip.hidden = false;
  const left = window.scrollX + rect.left + (rect.width / 2) - (tip.offsetWidth / 2);
  const above = window.scrollY + rect.top - tip.offsetHeight - 8;
  tip.style.left = `${Math.max(8, Math.min(left, window.innerWidth - tip.offsetWidth - 8))}px`;
  // Above the selection, unless that is off the top of the page; and never
  // below the screen, which is where a selection taller than it would put it.
  const lowest = window.scrollY + window.innerHeight - tip.offsetHeight - 8;
  tip.style.top = `${above < window.scrollY
    ? Math.min(window.scrollY + rect.bottom + 8, lowest) : above}px`;
}

function hideTip() {
  $('hlTip').hidden = true;
  state.mark = null;
}

/* Where the quote sits now. The same sentence can appear twice, so when there
 * is more than one candidate the words either side decide. */
function findQuote(text, row) {
  const hits = [];
  for (let i = text.indexOf(row.quote); i !== -1; i = text.indexOf(row.quote, i + 1)) hits.push(i);
  if (hits.length < 2) return hits.length ? hits[0] : -1;

  const tailMatch = (a, b) => {
    let n = 0;
    while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n += 1;
    return n;
  };
  const headMatch = (a, b) => {
    let n = 0;
    while (n < a.length && n < b.length && a[n] === b[n]) n += 1;
    return n;
  };

  let best = hits[0];
  let score = -1;
  for (const at of hits) {
    const before = text.slice(Math.max(0, at - CONTEXT), at);
    const after = text.slice(at + row.quote.length, at + row.quote.length + CONTEXT);
    const here = tailMatch(before, row.prefix) + headMatch(after, row.suffix);
    if (here > score) { score = here; best = at; }
  }
  return best;
}

/* Wrap a stretch of the body in <mark>, one text node at a time.
 *
 * A selection can run across paragraphs, and surroundContents refuses a range
 * that half-contains an element — so each text node in the range is wrapped
 * separately and they share an id. Wrapped from the end backwards, because
 * splitting a node moves everything after it. */
function paint(map, from, to, row) {
  const start = pointAt(map, from, false);
  const end = pointAt(map, to, true);
  if (!start || !end) return;
  const span = document.createRange();
  span.setStart(start.node, start.offset);
  span.setEnd(end.node, end.offset);

  const pieces = [];
  for (const n of map.nodes) {
    if (!span.intersectsNode(n.node)) continue;
    const a = n.node === span.startContainer ? span.startOffset : 0;
    const b = n.node === span.endContainer ? span.endOffset : n.len;
    if (b > a) pieces.push({ node: n.node, a, b });
  }

  for (const piece of pieces.reverse()) {
    const r = document.createRange();
    r.setStart(piece.node, piece.a);
    r.setEnd(piece.node, piece.b);
    const mark = document.createElement('mark');
    mark.className = row.note ? 'hl hasNote' : 'hl';
    mark.dataset.id = row.id;
    if (row.note) mark.title = row.note;
    try { r.surroundContents(mark); } catch { /* an awkward range: leave it unmarked */ }
  }
}

async function renderHighlights() {
  if (!state.open) return;
  const { data, error } = await db.from('highlights').select('*')
    .eq('item_id', state.open.id).eq('deleted', false).order('created_at');
  // The table may not exist yet. The reader is still a reader without it.
  if (error) { state.highlights = []; return; }
  state.highlights = data || [];
  paintReader();
}

/* Everything that can carry a mark, rebuilt and then marked.
 *
 * **It rebuilds before it paints, so calling it twice draws the same page
 * rather than marks on top of marks.** That is the whole reason it exists as
 * one function: the body and the notes are fetched by different calls that
 * finish in whatever order the network decides, and before this there were
 * three places that each reset the body by hand and none that reset a note.
 *
 * The body comes from `state.bodyHtml` rather than from `renderBody` again,
 * because `openItem` appends the link to the original after it — and the three
 * old redraws dropped that link every time she highlighted something, leaving
 * a PDF with no way to open the paper until she reloaded.
 */
function paintReader() {
  if (!state.open) return;
  $('rdBody').innerHTML = state.bodyHtml || '';
  setDir($('rdBody'), state.open.body);
  drawNotes();
  drawSummary();

  for (const row of state.highlights) {
    let root = $('rdBody');
    if (row.note_id && row.note_id === state.summary?.id) root = $('rdSummaryText');
    else if (row.note_id) {
      root = $('rdNotes').querySelector(`li[data-note="${CSS.escape(row.note_id)}"] .noteText`);
    }
    if (!root) continue;                    // its note is gone, or not drawn yet
    const map = textMap(root);              // re-read: each mark changes the nodes
    const at = findQuote(map.text, row);
    if (at < 0) continue;                   // the text moved or changed; the row stays
    paint(map, at, at + row.quote.length, row);
  }
}

/* What to write down for the current selection.
 *
 * The quote is cut from the body's own text, not from what the selection says
 * it is. The two differ across a paragraph break — the browser reports a blank
 * line, the document holds whatever whitespace the markup put there — and a
 * quote that does not appear in the text it came from can never be found
 * again. Taking it from the same text that will later be searched means a
 * highlight always finds its way home.
 */
function quoteForSelection(picked, map) {
  return quoteAt(map.text,
    offsetIn(picked.root, picked.range.startContainer, picked.range.startOffset),
    offsetIn(picked.root, picked.range.endContainer, picked.range.endOffset));
}

function quoteAt(text, start, end) {
  let from = start;
  let to = end;
  // Trim the edges, so a sloppy selection does not store its own whitespace.
  while (from < to && /\s/.test(text[from])) from += 1;
  while (to > from && /\s/.test(text[to - 1])) to -= 1;

  return {
    quote: text.slice(from, to),
    prefix: text.slice(Math.max(0, from - CONTEXT), from),
    suffix: text.slice(to, to + CONTEXT),
  };
}

/* Highlight what is selected, and — when she asked for it on the same
 * tooltip — write the note then and there.
 *
 * The note used to be a second visit: highlight now, click the mark later. The
 * trouble with later is that the reason is strongest at the moment of
 * selecting, which is the whole argument for the `why` field as well. So both
 * are offered at once, and neither is required.
 */
async function keepSelection(askNote) {
  if (state.write) { await keepWritten(askNote); return; }
  const picked = selectionInText();
  if (!picked || !state.open) return;
  // The map is of whatever she selected in — the item's text, or one note.
  const map = textMap(picked.root);

  const row = {
    id: crypto.randomUUID(),
    item_id: state.open.id,
    note_id: picked.noteId,
    ...quoteForSelection(picked, map),
  };

  const { error } = await db.from('highlights').insert(row);
  window.getSelection().removeAllRanges();
  hideTip();
  if (error) {
    say($('whyState'), `Not highlighted. ${error.message}`, true);
    return;
  }

  if (askNote) {
    const note = prompt(NOTE_ASK, '');
    if (note && note.trim()) await db.from('highlights').update({ note }).eq('id', row.id);
  }

  await renderHighlights();
}

async function noteOnHighlight() {
  const row = state.mark;
  if (!row) return;
  const note = prompt(NOTE_ASK, row.note || '');
  hideTip();
  if (note === null) return;
  await db.from('highlights').update({ note }).eq('id', row.id);
  await redrawMarks();
}

async function dropHighlight() {
  const row = state.mark;
  if (!row) return;
  hideTip();
  await db.from('highlights').update({ deleted: true }).eq('id', row.id);
  await redrawMarks();
}

/** Whichever screen she is on. */
async function redrawMarks() {
  if (state.write) await loadMarks(state.write);
  else await renderHighlights();
}

/* ------------------------------------------- highlighting while she writes
 *
 * Her ask, 2026-12-27: *"in edit mode add the option to highlight."* The same
 * tooltip over the same gesture, and the same row in the table, so a line
 * marked here is marked on the reading page and the other way round.
 *
 * A textarea can neither hold a mark nor say where on screen its selection is.
 * `#wShade` answers both: the same words, laid out the same way, behind it.
 */

/** The item's own highlights. Ones inside a note are not in this field. */
async function loadMarks(w) {
  const { data } = await db.from('highlights').select('*')
    .eq('item_id', w.id).eq('deleted', false).order('created_at');
  if (state.write !== w) return;
  // One she has just made may still be on its way, and is not in the answer.
  const here = new Set((data || []).map((row) => row.id));
  w.marks = [...(data || []).filter((row) => !row.note_id),
    ...(w.sending || []).filter((row) => !here.has(row.id))];
  drawShade();
}

function drawShade() {
  const w = state.write;
  if (!w) return;
  const field = $('wText');
  const shade = $('wShade');
  const text = field.value;

  w.spans = (w.marks || [])
    .map((row) => ({ row, ...fmt.findShown(text, row) }))
    .filter((s) => s.to > s.from)
    .sort((a, b) => a.from - b.from);

  let html = '';
  let at = 0;
  for (const { row, from, to } of w.spans) {
    if (to <= at) continue;                 // wholly inside the one before it
    const start = Math.max(from, at);
    html += esc(text.slice(at, start));
    html += `<mark class="${row.note ? 'hl hasNote' : 'hl'}">${esc(text.slice(start, to))}</mark>`;
    at = to;
  }
  // The last character gives a trailing line break its line, as the field does.
  shade.innerHTML = `${html}${esc(text.slice(at))}\u200b`;

  const like = getComputedStyle(field);
  shade.style.direction = like.direction;
  shade.style.unicodeBidi = like.unicodeBidi;
  // In Hebrew the scrollbar is on the left, and the words start after it.
  shade.style.left = `${field.clientLeft}px`;
  shade.style.width = `${field.clientWidth}px`;
  shade.style.height = `${field.clientHeight}px`;
  shade.scrollTop = field.scrollTop;
}

/* Where a stretch of the field is on screen, cut to the part she can see. */
function rectInField(from, to) {
  drawShade();
  const map = textMap($('wShade'));
  const start = pointAt(map, from, false);
  const end = pointAt(map, to, true);
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  const r = range.getBoundingClientRect();
  const box = $('wText').getBoundingClientRect();
  const top = Math.min(Math.max(r.top, box.top), box.bottom);
  const bottom = Math.max(Math.min(r.bottom, box.bottom), top);
  return { left: r.left, width: r.width, top, bottom };
}

function offerInField() {
  const field = $('wText');
  const { selectionStart: from, selectionEnd: to } = field;
  const chosen = document.activeElement === field
    && field.value.slice(from, to).trim().length >= 2;
  if (!chosen) { if (!state.mark) hideTip(); return; }
  state.mark = null;
  showTip(rectInField(from, to), { adding: true });
}

/** A tap on a line already marked: its note, and the way to take it off. */
function tapInField() {
  const field = $('wText');
  const at = field.selectionStart;
  if (!state.write || at !== field.selectionEnd) return;
  const hit = (state.write.spans || []).find((s) => at > s.from && at < s.to);
  if (!hit) { hideTip(); return; }
  state.mark = hit.row;
  showTip(rectInField(hit.from, hit.to), { adding: false, note: hit.row.note });
}

/* The quote for a stretch of the field, as the reading page will show it.
 *
 * A highlight is found again by its words, and the page's words are not the
 * field's: `**bold**` has lost its marks there. So a character she cannot type
 * is put in at each end, the text is drawn as the page draws it, and where the
 * character comes out is the place. If putting it there changed anything else —
 * it landed inside a `**` or a link's address — it moves in by one and tries
 * again.
 */
const PIN = '\uE000';

function quoteFromField(text, start, end) {
  const w = state.write;
  const shown = (body) => {
    const page = document.createElement('template');     // inert: loads no pictures
    page.innerHTML = renderBody({ kind: w.kind, file_path: w.filePath, body });
    return textMap(page.content).text;
  };
  const whole = shown(text);
  const place = (from, step, stop) => {
    for (let at = from, n = 0; at !== stop && n < 300; at += step, n += 1) {
      const pinned = shown(text.slice(0, at) + PIN + text.slice(at));
      const found = pinned.indexOf(PIN);
      if (found !== -1 && pinned.replace(PIN, '') === whole) return found;
    }
    return -1;
  };

  let from = start;
  let to = end;
  while (from < to && /\s/.test(text[from])) from += 1;
  while (to > from && /\s/.test(text[to - 1])) to -= 1;
  const a = place(from, 1, to);
  const b = place(to, -1, from);
  return a === -1 || b <= a ? null : quoteAt(whole, a, b);
}

async function keepWritten(askNote) {
  const w = state.write;
  const field = $('wText');
  const { selectionStart: from, selectionEnd: to } = field;
  if (from === to) return;
  const quoted = quoteFromField(field.value, from, to);
  hideTip();
  field.setSelectionRange(to, to);          // the caret stays where she was
  if (!quoted || !quoted.quote) {
    say($('writeWhen'), 'Not highlighted \u2014 select the words themselves.', true);
    return;
  }

  // Yellow at once. The item's own row has to be on the server before this one
  // can point at it, and for something just written it may not be there yet.
  const row = { id: crypto.randomUUID(), item_id: w.id, note_id: null, note: '', ...quoted };
  w.marks = [...(w.marks || []), row];
  w.sending = [...(w.sending || []), row];
  drawShade();
  if (askNote) row.note = (prompt(NOTE_ASK, '') || '').trim();

  saveWrite();
  const sent = await itemSent(w.id);
  const { error } = sent ? await db.from('highlights').insert(row)
    : { error: { message: 'There is no connection. Your writing is kept.' } };
  w.sending = w.sending.filter((m) => m !== row);
  if (error) w.marks = w.marks.filter((m) => m.id !== row.id);
  if (state.write !== w) return;
  drawShade();
  if (error) say($('writeWhen'), `Not highlighted. ${error.message}`, true);
}

// ----------------------------------------------------------- the add panel

/* ------------------------------------------------------- the write screen
 *
 * Her design, settled 2026-12-16, and the half of this product that was still
 * a form.
 *
 * **One screen for both halves.** Something she writes from nothing, and
 * something captured from the web, a PDF or a message, arrive in the same place
 * and look the same. They differ only in what they bring with them — a title, a
 * writer, a link — and those fields are not shown when there is nothing to put
 * in them. Her rule for an empty title field: *"title - no need."*
 *
 * **No kind tabs.** They are gone. Her test instead: *"if a text appears in one
 * batch its from the out side, if it appears word by word it's mine."* That is
 * what `onWriteInput` watches. Mostly it will not have to — the clipper says
 * what it is sending — but a paste is covered by it and needs no button.
 *
 * **No Save button**, which is the whole shape of this. It saves while she
 * writes, into the browser first (`store.js`), and the piece moves up into the
 * stream when she stops. The diary has worked this way for three months.
 *
 * It is also the editor: Edit on a saved item opens this screen on that item.
 * Editing a clipped page and writing a new thought are the same act.
 */

const SAVE_MS = 900;                    // how long typing settles before a save
const WRITE_IDLE_MS = 5 * 60 * 1000;    // a writing session this quiet has ended
const BLOCK_CHARS = 40;                 // a jump this big did not come from a keyboard

/* Nothing she writes starts with a tag. `note` was the one default, chosen on
 * the reasoning that a thought is a note — but everything she types here is a
 * note, so the tag said nothing she could not see, and she deleted it by hand
 * twice. Her decision, 2026-12-17: "have no default tags for writing."
 */
const TAGS_PLACEHOLDER = 'none yet — type one, or tap below';

let writeSaveTimer = null;
let writeIdleTimer = null;
let lastTextLength = 0;

const firstLine = (text) => String(text || '').trim().split('\n')[0].slice(0, 80);

/** One row that grows with the text, to the cap the stylesheet sets. */
function autoGrow(el) {
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
  if (el.id === 'wText') drawShade();
}

/* The top bar belongs to the library, not to this screen. While she is writing,
 * the pencil would open what is already open and the magnifier would take her
 * out of it — her words, looking at the two of them: "because i am in writing
 * mode, this appearence here is strange". Back is the way out, and nothing is
 * lost by taking it, because nothing here is unsaved.
 */
/* The top right belongs to wherever she is.
 *
 * Reading, the magnifier and the pencil are two things she cannot want — she
 * is already inside something — so Edit and Delete take their place, and the
 * reader's own row of words is down to ← Back. Her words: *"maybe like in
 * write view, we dont need this options here and can use it for the delete
 * and edit?"*
 */
function readerActions(on) {
  $('findBtn').hidden = on;
  $('addBtn').hidden = on;
  $('editBtn').hidden = !on;
  $('deleteBtn').hidden = !on;
  if (!on) $('summarise').hidden = true;   // `showSummarise` decides when it shows
}

function hideTopActions() { $('findBtn').hidden = true; $('addBtn').hidden = true; }
function showTopActions() {
  if (state.open) return;              // the reader owns the corner
  $('findBtn').hidden = false;
  $('addBtn').hidden = false;
}

/** Tags exist once there is something to tag, and not a moment earlier. */
function revealTags() { $('tagBox').hidden = false; }

/* The only thing this screen says about saving.
 *
 * It said `saved today` from the moment it opened, above an empty page, before
 * a word existed — her note: "not the right place or time, nothing was inside
 * the text field". Now nothing is said until something is saved, and then it
 * is said under the words, with the time on it, which is the diary's caption
 * and the one she has read every day for three months.
 */
function savedCaption() {
  const w = state.write;
  if (!w || w.reading) return;     // the extractor is mid-sentence; let it finish
  const at = clock(Date.now());
  const kept = w.isNew ? '' : `saved ${when(w.createdAt)}`;
  say($('writeWhen'), kept ? `${kept} \u00b7 edited ${at}` : `saved ${at}`);
}

/* What the screen shows depends only on whether this thing came from somewhere
 * else. Nothing is disabled or greyed: a field she does not need is not there.
 */
function showWriteFields() {
  const w = state.write;
  const captured = Boolean(w && w.captured);
  $('wTitle').hidden = !captured;
  $('wFrom').hidden = !captured;

  const url = (w && w.sourceUrl) || '';
  $('wLink').textContent = url ? host(url) : '';
  $('wLink').href = safeUrl(url) || '#';
  $('wLink').hidden = !url;

  $('wText').placeholder = captured ? '' : 'Write.';
}

/* What the model can be given of an item, or null when there is nothing worth
 * giving.
 *
 * **An article and a PDF are the same thing here** — her question, 2026-12-26:
 * *"why would we have a different, in terms of features and ui, between a
 * captured article or uploaded pdf?"* This is the one place that knows which is
 * which: a PDF is sent as its file, an article as its text. Summarise and Ask
 * are both offered on exactly what this returns something for.
 *
 * An article has to be somebody else's writing and long enough for either to
 * save her anything. Neither ever runs by itself: `docs/notes/decisions.md`.
 */
const WORTH_READING = 1500;         // characters, about 250 words

function sourceOf(item) {
  if (!item) return null;
  if (item.kind === 'pdf') return item.storage_path ? { path: item.storage_path } : null;
  if (item.kind === 'image' || isPlainNote(item)) return null;
  const text = String(item.body || '');
  return text.trim().length >= WORTH_READING ? { title: item.title || '', text } : null;
}

/** What to call it, to her. */
const nameOf = (item) => (item?.kind === 'pdf' ? 'this PDF' : 'this article');

const summarising = new Set();      // ids being read now; she may leave and return

function showSummarise() {
  const item = state.open;
  const name = `Summarise ${nameOf(item)}`;
  $('summarise').title = name;
  $('summarise').setAttribute('aria-label', name);
  $('summarise').hidden = !(sourceOf(item) && state.summary === null && !summarising.has(item.id));
}

/** Ask the server. Always an answer, never a throw. */
async function fetchSummary(what) {
  try {
    const { data: { session } } = await db.auth.getSession();
    const r = await fetch('/api/summarise', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${session?.access_token || ''}`,
      },
      body: JSON.stringify(what),
    });
    return await r.json();
  } catch {
    return { fault: true, reason: 'it could not be reached' };
  }
}

/* The summary goes beside the text and never into it, so there are no words of
 * hers it could land on. It is kept even if she has left the page. */
async function summarise() {
  const item = state.open;
  const what = sourceOf(item);
  if (!what || state.summary !== null || summarising.has(item.id)) return;

  const { id, title, kind } = item;
  const tell = (message, bad) => {
    if (state.open?.id === id) { say($('summariseState'), message, bad); showSummarise(); }
  };
  summarising.add(id);
  tell('Reading it\u2026');
  const out = await fetchSummary(what);

  let fault = '';
  if (!out || out.fault || !out.text) {
    fault = `Not summarised \u2014 ${out?.reason || 'it could not run'}.`;
  } else {
    const { error } = await db.from('notes')
      .insert({ id: crypto.randomUUID(), item_id: id, body: out.text, source: SUMMARY });
    if (error) fault = `The summary was not saved. ${error.message}`;
  }
  summarising.delete(id);
  if (!fault && state.open?.id === id) await renderNotes();
  tell(fault, Boolean(fault));

  // An article was tagged by its text when it was saved. A PDF had none, so
  // this is the first time there are words to tag it by.
  if (!fault && kind === 'pdf') {
    if (!(state.itemTags?.[id] || []).length) addTags(id, suggestTags(title, out.text));
    recognise(title, out.text, { summary: true, id });
  }
}

/* ------------------------------------------- asking about an open item
 *
 * Her words, 2026-12-26: *"i've now uploaded a pdf and got a good summerise of
 * it, however, i still would like to explore issues in the same text and
 * context, i have questions i would like to clarify. i want to be able to
 * continue the conversation without changing context."*
 *
 * **The context she means is two things at once**, and only one of them is the
 * model's. `api/ask.js` keeps the paper, her summary and the thread in front of
 * the model on every turn — and this keeps *her* in the same place while it
 * happens: the conversation opens inside the reading page, under the text she
 * was reading, with the title, the summary and her reason still above it and
 * the paper itself still one click away. Nothing navigates anywhere.
 *
 * It waits to be asked, like everything expensive here. The offer is one grey
 * line; the panel is empty until she types. `docs/notes/decisions.md`.
 */

/* The ceiling, also enforced in `api/ask.js`. Ten questions and ten answers:
 * every turn re-sends the whole PDF, so a thread that runs away keeps costing
 * money, and past ten exchanges about one paper the answer is a new
 * conversation rather than a longer one. */
const MAX_TURNS = 20;

/* What a kept transcript calls the two of them. English in a Hebrew
 * conversation, which is a little odd to read and unambiguous, and the
 * alternative — guessing her language from the thread — is worse. */
const WHO_SAID = { user: 'You', assistant: 'Claude' };

/* Offered on whatever Summarise is, article or PDF: see `sourceOf`.
 *
 * It is offered whether or not she has summarised it, because a question is sometimes the faster way in. The summary goes along as
 * context when there is one, and its absence costs nothing.
 */
function showAsk(item) {
  $('askBox').hidden = !sourceOf(item);
  $('askPanel').hidden = true;
  $('askThread').innerHTML = '';
  $('askText').value = '';
  $('askKeep').hidden = true;
  say($('askState'), '');
  /* Every one of these is reset because every one of them is left changed by
   * the item before. `askOpen` is the one that mattered: `openAsk` hides it,
   * so a second PDF opened after a conversation on the first showed no offer at
   * all — the panel was shut and the only way back into it was gone. The others
   * are here for the same reason, found at the same time. */
  $('askOpen').hidden = false;
  $('askOpen').textContent = `Ask about ${nameOf(item)}`;
  $('askSend').disabled = false;
  $('askText').style.height = 'auto';
}

function openAsk() {
  if (!state.open) return;
  state.chat = state.chat || { turns: [], asking: false, noteId: null };
  $('askPanel').hidden = false;
  $('askOpen').hidden = true;
  $('askText').focus();
}

/* Closing hides it and keeps the thread.
 *
 * She can shut the panel to read a paragraph again and open it where she left
 * off, which is the whole reason this lives on the reading page. Leaving the
 * item is what ends a conversation — `openItem` and `closeReader` both clear
 * it — and that is the one thing `Keep as a thought` is for.
 */
function closeAsk() {
  $('askPanel').hidden = true;
  $('askOpen').hidden = false;
  $('askOpen').textContent = (state.chat?.turns.length)
    ? 'Back to the conversation' : `Ask about ${nameOf(state.open)}`;
}

function renderChat() {
  const turns = state.chat?.turns || [];
  $('askThread').innerHTML = turns.map((t) => `
    <div class="askTurn ${t.role === 'user' ? 'mine' : 'theirs'}" dir="${baseDir(t.text)}">${esc(t.text)}</div>`).join('');
  // Worth keeping once there is something to keep: a question with no answer
  // under it is not a conversation.
  const answered = turns.some((t) => t.role === 'assistant');
  $('askKeep').hidden = !answered;
  $('askKeep').textContent = state.chat?.noteId ? 'Update the kept thought' : 'Keep as a thought';
}

/** Her question, the paper, and everything said so far. */
async function askAbout() {
  const item = state.open;
  const chat = state.chat;
  if (!item || !chat || chat.asking) return;

  const question = $('askText').value.trim();
  if (!question) return;
  if (chat.turns.length >= MAX_TURNS) {
    say($('askState'), 'This conversation is as long as it goes \u2014 open it again for a fresh one.', true);
    return;
  }

  // Hers goes up straight away. The answer takes a few seconds and the question
  // should not sit in the field looking unsent for them.
  chat.turns.push({ role: 'user', text: question });
  $('askText').value = '';
  autoGrow($('askText'));
  chat.asking = true;
  $('askSend').disabled = true;
  renderChat();
  say($('askState'), 'Reading it\u2026');

  let out = null;
  try {
    const { data: { session } } = await db.auth.getSession();
    const r = await fetch('/api/ask', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${session?.access_token || ''}`,
      },
      body: JSON.stringify({
        ...sourceOf(item),
        // Two pieces of context, sent as they are. A PDF summarised before
        // 2026-12-26 has its summary in the body, which is why that is read too.
        summary: state.summary?.body || (item.kind === 'pdf' && item.body) || '',
        why: item.why || '',
        turns: chat.turns,
      }),
    });
    out = await r.json();
  } catch {
    out = { fault: true, reason: 'it could not be reached' };
  }

  chat.asking = false;
  $('askSend').disabled = false;

  if (!out || out.fault || !out.text) {
    /* A question that was not answered goes back in the field.
     *
     * It is hers and she typed it; leaving it in the thread above an error
     * would mean retyping it, and sending the thread again with an unanswered
     * question at the end of it would be refused by `api/ask.js` anyway. */
    chat.turns.pop();
    $('askText').value = question;
    autoGrow($('askText'));
    renderChat();
    say($('askState'), `Not answered \u2014 ${out?.reason || 'it could not run'}.`, true);
    return;
  }

  chat.turns.push({ role: 'assistant', text: out.text });
  renderChat();
  say($('askState'), '');
  $('askThread').lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/* Keeping it, as she asked: *"perhaps even save a transcript of the
 * conversation with the same view."*
 *
 * **One conversation is one note, and keeping it again rewrites that note**
 * rather than adding a second copy of everything said before. The row carries
 * `source = 'ai'`, which is the only thing in the notes table that is not hers
 * and the reason the column exists.
 */
async function keepTranscript() {
  const chat = state.chat;
  if (!state.open || !chat || !chat.turns.length) return;

  const body = chat.turns
    .map((t) => `${WHO_SAID[t.role]}: ${t.text}`)
    .join('\n\n');

  $('askKeep').disabled = true;
  let error = null;
  if (chat.noteId) {
    ({ error } = await db.from('notes').update({ body }).eq('id', chat.noteId));
  } else {
    const id = crypto.randomUUID();
    ({ error } = await db.from('notes')
      .insert({ id, item_id: state.open.id, body, source: 'ai' }));
    if (!error) chat.noteId = id;
  }
  $('askKeep').disabled = false;

  if (error) {
    say($('askState'), 'Not kept \u2014 it could not be saved.', true);
    return;
  }
  say($('askState'), 'Kept, under Later thoughts.');
  renderChat();
  await renderNotes();
}

/** Start something of her own. */
function openWrite() {
  closeReader();
  closeFind({ clear: false });
  state.write = {
    id: crypto.randomUUID(),
    kind: 'note',
    captured: false,
    isNew: true,
    asked: false,                   // the why has not been put to her
    started: false,                 // nothing written, so no row exists yet
    createdAt: new Date().toISOString(),
    sourceUrl: '', sourceDate: null, file: null, storagePath: '',
  };

  $('wTitle').value = '';
  $('wAuthor').value = '';
  $('wText').value = '';
  // Nothing written yet, so the browser follows her first keystroke.
  $('wText').dir = 'auto';
  $('wTitle').dir = 'auto';
  $('tags').value = '';            // she tags what she writes, or nothing does
  tagsFault('');
  $('file').value = '';
  say($('fileState'), '');
  $('writeWhen').textContent = '';   // nothing is saved yet, so nothing is said
  $('tagBox').hidden = true;         // nor is there anything to tag yet
  lastTextLength = 0;

  showWriteFields();
  renderTagHints();
  $('writePanel').hidden = false;
  hideTopActions();
  $('list').hidden = true;
  $('empty').hidden = true;     // "Nothing saved yet." is not about this screen
  $('foot').hidden = true;
  autoGrow($('wText'));
  enterInside();
  $('wText').focus();               // the cursor is in the text, as she asked
}

/* ---------------------------------------------- tapping her own words
 *
 * Her question, 2026-12-22: *"in order to edit it i must click edit. why?
 * could we not just enter and use the cursor to activate the text field into
 * edit mode?"*
 *
 * **A tap and a drag are different things, which is what makes this possible.**
 * Selecting text in the reader is how she highlights — her own feature, in her
 * own words — and it was the reason to think a tap could not also mean edit.
 * It is not: a drag leaves a selection behind and a tap does not, so the two
 * never have to be told apart by guessing. Dragging across a sentence still
 * offers Highlight; tapping a word opens it for writing, with the caret on the
 * word she tapped.
 *
 * **Only her own notes.** On a clipped article a tap is how she reads —
 * following a link, resting the pointer — and opening a hundred-paragraph
 * piece for editing because she clicked it would be the opposite of helpful.
 * There is also nothing honest to do with the caret there: markdown reflows,
 * so a line on screen is not a line in the field. The pencil still opens
 * those, exactly as before.
 */
/* Whether the press now under way began with something selected or the tooltip
 * open. That tap puts it away and does nothing else: it used to clear the
 * selection and open the editor in one go. The next tap edits. */
let tapDismisses = false;

function tapToEdit(e) {
  const item = state.open;
  if (!item || !isPlainNote(item) || !canEdit(item)) return;
  if (state.mark) return;                  // a highlight's tooltip is open
  if (tapDismisses) return;                // she was closing something, not opening
  if (selectionInText()) return;           // a drag: she is selecting, not tapping
  if (e.target.closest && e.target.closest('a, img, button')) return;

  openWriteFor(item, caretFromTap(e, item));
}

/* Where she tapped, as a position in the stored text.
 *
 * Two translations, and both have to hold or the caret lands somewhere she did
 * not point at. Which line: `data-line` on the span, put there by
 * `renderPlain`, which draws one span per line. Where in the line: the browser
 * says which character was under the pointer, and `rawOffset` turns that into
 * a position in the text she typed, stepping over the `**` that are on screen
 * as weight rather than as characters.
 *
 * Anything it cannot answer returns 0, which is where the pencil has always
 * left her.
 */
function caretFromTap(e, item) {
  const span = e.target.closest ? e.target.closest('.ln[data-line]') : null;
  if (!span) return 0;
  const n = Number(span.dataset.line);
  if (!Number.isInteger(n) || n < 0) return 0;

  const lines = String(item.body || '').split('\n');
  if (n >= lines.length) return 0;

  return fmt.lineStart(item.body, n) + fmt.rawOffset(lines[n], shownOffset(span, e));
}

/* How many characters into the line the pointer was.
 *
 * `caretRangeFromPoint` answers in a text node; the span may hold several once
 * a word in it is bold, so what comes back is counted from the start of the
 * span rather than from the start of that node. Where the browser will not say
 * — Firefox spells it differently, and a tap past the end of a short line hits
 * nothing — the end of the line is the honest answer, because that is where
 * the words run out.
 */
function shownOffset(span, e) {
  const shown = span.textContent.length;
  const point = document.caretRangeFromPoint
    ? document.caretRangeFromPoint(e.clientX, e.clientY)
    : null;
  if (!point || !span.contains(point.startContainer)) return shown;

  const upTo = document.createRange();
  upTo.selectNodeContents(span);
  try {
    upTo.setEnd(point.startContainer, point.startOffset);
  } catch { return shown; }
  return upTo.toString().length;
}

/** Open something that already exists, to write into it. */
async function openWriteFor(item, caret = 0) {
  if (!item) return;
  // Tags still on their way in must be in the field before it opens: `saveTags`
  // removes whatever the field does not say.
  await tagsLanding;
  await loadBody(item);
  keepPlace();
  closeReader();

  state.write = {
    id: item.id,
    kind: item.kind,
    captured: Boolean(item.source_url || item.author || item.kind !== 'note'),
    isNew: false,
    started: true,
    asked: true,                    // not asked again for something already kept
    createdAt: item.created_at,
    oldTitle: item.title || '',     // what it is called if she empties the text
    sourceUrl: item.source_url || '',
    sourceDate: item.source_date || null,
    file: null,
    storagePath: item.storage_path || '',
    filePath: item.file_path || '',
    // `fromReader` was here until 2026-12-22 and decided where Back went. What
    // the item is decides that now, so the door she came through is no longer
    // written down: see `endWrite`.
  };

  /* A title that is only the first line is not one she chose, so it is left out
   * of the hidden field and `saveWrite` takes it from the text again. It used to
   * go in, and the title kept the old words after she had changed the line. One
   * she typed herself differs from the first line, and stays. */
  const followsText = !state.write.captured && item.title === firstLine(item.body);
  $('wTitle').value = followsText ? '' : item.title || '';
  $('wAuthor').value = item.author || '';
  $('wText').value = item.body || '';
  $('tags').value = (state.itemTags?.[item.id] || []).join(', ');
  $('tags').value += $('tags').value ? ', ' : '';
  say($('fileState'), '');
  lastTextLength = $('wText').value.length;
  state.write.saved = JSON.stringify(writeFields());   // as it opened: not an edit

  showWriteFields();
  renderTagHints();
  /* The field she edits in has to face the way the writing does.
   *
   * `#wText` carried no direction at all, so a Hebrew note opened for editing
   * was laid out left to right: the dashes of her list ended up on the right,
   * the question mark of her first line on the left, and the whole piece sat
   * against the wrong margin. Her words: *"when i edit hebrew notes the text
   * jumps to the left."*
   *
   * Set from the text rather than left to `dir="auto"`, because auto is
   * first-strong: one English word at the top of a Hebrew note would decide
   * for the whole of it. `baseDir` counts instead, and anything from a quarter
   * Hebrew upwards reads from the right.
   */
  setDir($('wText'), item.body);
  setDir($('wTitle'), item.title);
  loadMarks(state.write);          // not waited for: the words come first
  say($('writeWhen'), whenLabel(item));
  $('tagBox').hidden = !($('tags').value.trim() || item.body || item.title);
  $('writePanel').hidden = false;
  enterInside();
  hideTopActions();
  $('list').hidden = true;
  $('empty').hidden = true;     // "Nothing saved yet." is not about this screen
  $('foot').hidden = true;
  autoGrow($('wText'));

  /* The caret goes to the first character, not the last.
   *
   * `focus()` on a textarea puts the caret at the end of its value and the
   * browser scrolls there, so pressing the pencil on a long article threw her
   * at its last line — her words: *"the focus moves to the end of the article.
   * it should stay at the top, the beginning, and not jump to the end."*
   * Editing starts where reading starts. The field grows to its full height
   * here rather than scrolling inside itself, so the page is what has to be
   * put back to the top.
   */
  const text = $('wText');
  /* Unless she pointed at a word, and then the caret is on that word.
   *
   * Tapping the text to edit it and being thrown to the top of it would be the
   * same complaint as the pencil throwing her to the bottom, one line further
   * on. `caretFromTap` works the position out; 0 is what every other way in
   * passes, which is the behaviour above. The page is only put back to the top
   * when that is where the caret is — otherwise the browser is left to bring
   * the caret into view, which is the whole point of having one.
   */
  const at = Math.max(0, Math.min(caret, text.value.length));
  text.setSelectionRange(at, at);
  if (at === 0) {
    text.focus({ preventScroll: true });
    text.scrollTop = 0;
    window.scrollTo({ top: 0 });
  } else {
    text.focus();            // no preventScroll: bring her word into view
  }
}

/* ------------------------------------------------- the two marks on the field
 *
 * `format.js` works out *what* the change is; this applies it. Every change is
 * one splice — one range replaced by one string — and it goes in through
 * `insertText` rather than by assigning `value`.
 *
 * **That is the whole reason this function exists.** Setting `.value` empties
 * the browser's undo stack, so one press of the bullet button would cost her
 * every undo step of the hour she had been writing. `insertText` is an edit
 * like any she typed, so ⌘Z walks back through it.
 *
 * `insertText` also fires `input` itself, which is `onWriteInput` — the
 * autosave, the growing field and the direction all follow for free. The
 * fallback path has to say so by hand.
 */
function applyMark(field, splice) {
  if (!splice) return;
  field.focus();

  /* A splice that changes nothing must do nothing.
   *
   * `execCommand('delete')` over an empty range is backspace, so a no-op
   * splice — empty insert, empty range — came out as deleting the character
   * before the caret. Pressing Bullets on a blank line ate the line break
   * above it. `format.js` no longer produces that splice; this is the second
   * guard, because the first one was an assumption about what the caller
   * sends and this is a field she writes in.
   */
  const current = field.value.slice(splice.from, splice.to);
  if (current === splice.insert) {
    field.setSelectionRange(splice.selStart, splice.selEnd);
    return;
  }

  field.setSelectionRange(splice.from, splice.to);

  let done = false;
  try {
    done = splice.insert
      ? document.execCommand('insertText', false, splice.insert)
      : document.execCommand('delete');
  } catch { done = false; }

  if (!done) {
    const text = field.value;
    field.value = text.slice(0, splice.from) + splice.insert + text.slice(splice.to);
    field.setSelectionRange(splice.selStart, splice.selEnd);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  field.setSelectionRange(splice.selStart, splice.selEnd);
}

/* The buttons, and the keys.
 *
 * Both work the same way in both halves of this screen, because there is only
 * one screen: writing something new and editing a clipped page are the same
 * field. Her ask was *"both in writing and editing state"*, and the answer is
 * that they were never two things.
 */
function markBold() { applyMark($('wText'), boldSplice($('wText'))); }
function markBullet() { applyMark($('wText'), bulletSplice($('wText'))); }

function boldSplice(field) {
  return fmt.toggleBold(field.value, field.selectionStart, field.selectionEnd);
}

function bulletSplice(field) {
  return fmt.toggleBullets(field.value, field.selectionStart, field.selectionEnd);
}

/* Enter on a bulleted line.
 *
 * Without this every item costs two keystrokes and the button is not worth
 * pressing. Enter on a bullet with nothing after it ends the list instead,
 * which is the only way out that is not deleting characters by hand.
 */
function onWriteKey(e) {
  const field = $('wText');
  const key = e.key.toLowerCase();
  const meta = e.metaKey || e.ctrlKey;

  if (meta && key === 'b') { e.preventDefault(); markBold(); return; }
  // ⇧⌘8 is the bullet list everywhere else she writes.
  if (meta && e.shiftKey && (key === '8' || key === '*')) {
    e.preventDefault(); markBullet(); return;
  }
  if (e.key !== 'Enter' || e.shiftKey || meta) return;
  if (field.selectionStart !== field.selectionEnd) return;

  const splice = fmt.continueBullet(field.value, field.selectionStart);
  if (!splice) return;                       // an ordinary line: Enter is Enter
  e.preventDefault();
  applyMark(field, splice);
}

/* Text that arrived in one block came from outside, so the screen grows the
 * fields that belong to someone else's words and asks why it is being kept.
 *
 * Only when it is the first thing in the field. A sentence pasted into the
 * middle of her own writing is writing, not a capture, and must not make a
 * title field appear underneath her.
 */
function arrivedFromOutside(text) {
  const w = state.write;
  w.captured = true;
  showWriteFields();

  const url = text.trim();
  if (/^https?:\/\/\S+$/i.test(url) && !/\s/.test(url)) { readPageInto(url); return; }

  offerTags($('wTitle').value.trim(), text);
  if (!w.asked) askWhy(w.id);
}

function onWriteInput() {
  const w = state.write;
  if (!w) return;
  hideTip();
  const text = $('wText').value;
  const jump = text.length - lastTextLength;
  const wasEmpty = lastTextLength === 0;
  lastTextLength = text.length;

  autoGrow($('wText'));
  /* While a new piece is being written the direction follows what is actually
   * there, which first-strong cannot do: she often opens in English and the
   * piece turns out to be Hebrew. Something she opened for editing is left
   * alone — its direction was settled when it opened, and a field that turns
   * round under her hands mid-sentence is worse than one facing the wrong way.
   */
  if (w.isNew) setDir($('wText'), text);
  if (text.trim()) revealTags();
  if (!w.captured && wasEmpty && jump >= BLOCK_CHARS) arrivedFromOutside(text);

  clearTimeout(writeSaveTimer);
  clearTimeout(writeIdleTimer);
  writeSaveTimer = setTimeout(saveWrite, SAVE_MS);
  writeIdleTimer = setTimeout(endWrite, WRITE_IDLE_MS);
}

/** The row as the write screen has it now. */
function writeFields() {
  const w = state.write;
  const text = $('wText').value;
  const title = $('wTitle').value.trim();
  return {
    body: text,
    title: title || firstLine(text) || w.oldTitle,
    author: $('wAuthor').value.trim() || null,
    kind: w.kind,
    source_url: w.sourceUrl || null,
    source_date: w.sourceDate || null,
  };
}

/* The autosave. There is no other save.
 *
 * A piece with nothing in it is not an item: until something is written there is
 * no row, and emptying a new one again takes the row back out rather than
 * leaving a blank entry in the stream. The diary does exactly this.
 */
function saveWrite() {
  const w = state.write;
  if (!w) return;

  const text = $('wText').value;
  const title = $('wTitle').value.trim();

  if (!text.trim() && !title && !w.oldTitle) {
    if (w.started && w.isNew) {
      changeItem(w.id, { deleted: true });
      w.started = false;
    }
    return;
  }

  /* Everything that can still change is written every time.
   *
   * These four were first-write-only, and that was wrong in the one case that
   * matters most. Pasting a link saves once while the fetch is still in the
   * air — the body is the bare URL and there is no `source_url` yet — so by the
   * time the page came back the item counted as started and the link, the kind
   * and the published date were never written at all. The item had no address,
   * which is exactly what Re-read needs, so Re-read was not offered. Found by
   * her, 2026-12-16, on the first page she captured.
   */
  const fields = writeFields();

  /* Nothing changed, so nothing is saved. Back always comes through here, and
   * without this, opening a note and leaving it counted as an edit: it would
   * move to the top of the time line for having been looked at. */
  const now = JSON.stringify(fields);
  if (w.started && w.saved === now) return;

  /* Only these belong to the first write. `created_at` is the moment she asked
   * to have stamped, and writing it again later would move it — `store.js` has
   * the note on why nothing may invent a `created_at`. */
  if (!w.started) {
    Object.assign(fields, { created_at: w.createdAt, status: 'inbox', why: '' });
    w.started = true;
  }

  if (changeItem(w.id, fields)) w.saved = now;
  savedCaption();
}

/* The end of a writing session: she pressed Done, pressed Escape, or stopped
 * for five minutes. What she wrote moves up into the stream.
 */
async function endWrite() {
  clearTimeout(writeSaveTimer);
  clearTimeout(writeIdleTimer);
  if (!state.write) return;

  const w = state.write;
  saveWrite();
  if (w.started) await saveTags(w.id, $('tags').value);

  /* Back is the time line, for everything.
   *
   * An item holding a file used to go to the reading page instead (2026-12-19,
   * narrowed on the 22nd), because that was the only way to reach highlighting
   * after a capture. Captures open there by themselves now, so the exception
   * was left doing only harm. Her words, 2026-12-26: *"when i do back i am not
   * really back... mentally i am already in a different place, i am expecting
   * to see the timeline."*
   */
  hideTip();
  state.write = null;
  $('writePanel').hidden = true;
  $('writeWhen').textContent = '';
  showTopActions();
  $('list').hidden = false;
  $('foot').hidden = false;
  if (!w.isNew) window.scrollTo(0, state.listY);
  leaveInside();

  /* Drawn from this browser at once, so what she edited is already at the top.
   * Then sent before the list is asked for again, or the answer can be older
   * than the edit and put the entry back where it was. */
  state.items = store.view(state.items);
  renderList();
  await flush();
  await Promise.all([loadItems(), loadTags()]);
}

/* Something captured is something to read, so it opens on the reading page.
 *
 * It used to stay on the write screen, which is a typing field and cannot hold
 * a highlight. Her words, 2026-12-26: *"my flow is reading something, capturing
 * it way before i finished reading, and then in the tool i continue reading and
 * i can't mark anything."*
 *
 * The row is on the server before the page opens, or the first highlight would
 * point at an item that does not exist yet. If she presses Back meanwhile,
 * `endWrite` has finished the job and there is nothing left to do here.
 */
async function landOnReader(message = '', bad = false) {
  const w = state.write;
  if (!w) return;
  saveWrite();
  if (!w.started) return;            // nothing came in, so there is nothing to read
  await itemSent(w.id);
  if (state.write !== w) return;

  clearTimeout(writeSaveTimer);
  clearTimeout(writeIdleTimer);
  saveWrite();                       // anything typed while it was going up
  const tags = $('tags').value.split(',').map((t) => t.trim()).filter(Boolean);
  state.write = null;                // from here a late tag goes to the item itself
  $('writePanel').hidden = true;
  $('writeWhen').textContent = '';

  await openItem(w.id);
  if (message) say($('readState'), message, bad);
  else if (w.tagFault) say($('readState'), `Not tagged \u2014 ${w.tagFault}.`);
  if (!w.asked) askWhy(w.id);
  addTags(w.id, tags);
}

/* Why she is keeping it — asked once, when something arrives from outside, and
 * closeable empty.
 *
 * It is a question rather than a field because that is what she asked for, and
 * it is skippable because the rule of this project is that nothing is required.
 * Her own writing is never interrupted by it: she is already saying why.
 */
function askWhy(id) {
  if (state.write?.id === id) state.write.asked = true;
  state.asking = id;                 // the item may be open for reading or for writing
  $('whyAskText').value = '';
  $('whyAskTitle').textContent = 'Why are you saving this?';
  if (typeof $('whyAsk').showModal === 'function') $('whyAsk').showModal();
}

function keepWhy() {
  const id = state.asking;
  const why = $('whyAskText').value.trim();
  $('whyAsk').close();
  if (!id || !why) return;
  const w = state.write?.id === id ? state.write : null;
  if (w) {
    saveWrite();                     // make sure the row exists before patching it
    if (w.started) changeItem(id, { why });
    $('wText').focus();
    return;
  }
  changeItem(id, { why });
  if (state.open?.id === id) {
    $('rdWhy').value = why;
    showWhy(why);
  }
}

/* A page handed over by the clipper extension.
 *
 * The extension never talks to the database and holds no account of hers. It
 * puts the captured page into this page's own storage and opens the tab; this
 * is already signed in, and it is still the only thing that writes to `items`.
 * One writer, one save path, no second copy of any of it.
 *
 * What arrives goes through the write screen exactly as a paste does, so it is
 * tagged by the recogniser, saved as she looks at it, and left in the time line
 * if she walks away without touching it. That was her requirement, in her own
 * words: it should appear in the text field, and save itself if she does not
 * touch it.
 */
const CLIP_KEY = 'library:clip';


/* Clipping a page she already has means "this page, now" — so the text is
 * taken again, unless taking it would step on work of hers.
 *
 * There is no button for this and there should not be: a control that exists
 * for one path is a control she has to learn, and the app can tell the two
 * cases apart itself. Her verdict on the first attempt, which did have a
 * button: *"this is a bad solution, adding a button just for this use case."*
 *
 * Work of hers is either of two things, and both are asked plainly:
 * **she has written into the text since it was captured**, or **she has
 * highlighted inside it** — a highlight is tied to words, and replacing the
 * words beneath it leaves it drawing nothing.
 *
 * Three minutes, because an autosave lands within a second of the capture and
 * a sentence of her own does not. It is a heuristic and it errs the safe way:
 * a wrong answer keeps her copy, which is never worse than losing it.
 */
const HER_EDIT_MS = 3 * 60 * 1000;

async function herWorkIsIn(item) {
  const written = new Date(item.updated_at) - new Date(item.created_at) > HER_EDIT_MS;
  if (written) return true;
  const { count } = await db.from('highlights')
    .select('id', { count: 'exact', head: true })
    .eq('item_id', item.id).eq('deleted', false);
  return Boolean(count);
}

/* A page arriving from outside, however it got here.
 *
 * Two doors lead in and both end up here: the Chrome extension, which hands
 * over the page's own HTML, and the phone's share sheet, which can only hand
 * over the address. With no HTML the server fetches the page itself, which is
 * what the library did before the extension existed.
 */
async function receive(url, html = '') {
  // The same page twice is not two items. Open the one she has instead, which
  // also shows her what she wrote about it the first time.
  if (state.write) await endWrite();   // whatever she was writing is finished first
  const already = state.items.find((i) => i.source_url === url);
  if (already) {
    if (await herWorkIsIn(already)) {
      await openItem(already.id);
      say($('readState'), `saved ${when(already.created_at)} \u00b7 your copy kept`);
      return;
    }
    await openWriteFor(already);
    await readPageInto(url, html);
    return;
  }

  openWrite();
  await readPageInto(url, html);
}

async function takeClip() {
  if (!state.user) return;        // signed out: the clip waits in storage
  const raw = localStorage.getItem(CLIP_KEY);
  if (!raw) return;
  localStorage.removeItem(CLIP_KEY);
  let clip = null;
  try { clip = JSON.parse(raw); } catch { return; }
  if (!clip || !clip.url || !clip.html) return;
  await receive(clip.url, clip.html);
}

/* Shared from a phone.
 *
 * iOS gives a web app no way into the share sheet — no share target, no
 * extension without an App Store app — so the share sheet reaches the library
 * the only way it can: a Shortcut she adds once, which opens
 * `…/?clip=<address>`. The library is already signed in in her Safari, so
 * nothing about her account travels in the address.
 *
 * Only the address comes. On a phone there is no page to read the HTML from,
 * so the server fetches it, and the handful of sites it cannot reach are the
 * same handful as before the extension. `docs/notes/clipper.md`.
 *
 * The address is cleared from the bar straight away: a reload should not save
 * the same page twice, and the library's own URL should not grow a tail she
 * has to look at.
 */
function sharedLink() {
  /* Everything after `clip=` is the address, encoded or not.
   *
   * `searchParams` would be the tidy way to read this and it costs her a step
   * she should not have to take: a shared address carries its own `?` and `&`,
   * which split the query and cut the address in half unless the Shortcut
   * percent-encodes it first. Encoding is the one instruction she could not
   * follow — *"search url where? what is action list?"* — and it is machinery,
   * not a decision. So the parameter is read by hand, as the whole of the
   * rest of the address, and the Shortcut is one action with nothing to
   * encode. An address that *is* encoded still works: it is decoded when its
   * own scheme is.
   */
  const tail = location.search + location.hash;
  const at = tail.indexOf('clip=');
  if (at < 0) return '';
  let shared = tail.slice(at + 'clip='.length).trim();
  if (/^https?%3A/i.test(shared)) {
    try { shared = decodeURIComponent(shared); } catch { /* leave it as it came */ }
  }
  history.replaceState(null, '', location.pathname);
  return /^https?:\/\//i.test(shared) ? shared : '';
}

/* A page, read and brought in whole. The one thing a browser cannot do for
 * itself, which is why `api/extract` exists at all.
 */
async function readPageInto(url, html = '') {
  const w = state.write;
  w.reading = true;
  say($('writeWhen'), 'Reading the page…');
  try {
    const { data: session } = await db.auth.getSession();
    const res = await fetch('/api/extract', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${session?.session?.access_token || ''}`,
      },
      // `html` is the clipper's path: the page as her browser already had it.
      body: JSON.stringify({ url, html }),
    });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || 'That page could not be read');
    if (!state.write || state.write.id !== w.id) return;   // she moved on

    w.kind = 'article';
    w.sourceUrl = url;
    w.sourceDate = out.source_date || null;
    $('wTitle').value = out.title || '';
    $('wAuthor').value = out.author || '';
    $('wText').value = out.body || '';
    setDir($('wText'), out.body || '');
    lastTextLength = $('wText').value.length;
    showWriteFields();
    autoGrow($('wText'));
    setDir($('wTitle'), $('wTitle').value);
    // There is something to tag now, whoever ends up doing it. The box waits
    // for content, never for the recogniser: on a page it cannot read she
    // still has her own hands. Her words, from a Yahoo Finance article that
    // came back untagged: *"that would be a miss, because i can manually tag."*
    revealTags();

    offerTags(out.title || '', out.body || '', { url, author: out.author || '' });
    w.reading = false;
    await landOnReader(out.note || '', true);
  } catch (err) {
    w.reading = false;
    say($('writeWhen'), err.message, true);
  }
}

function kindOfFile(file) {
  const type = file.type || '';
  if (type.includes('pdf')) return 'pdf';
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('text/') || /\.(md|markdown|txt)$/i.test(file.name)) return 'note';
  return 'file';
}

/* A PDF or an image, which is the one thing that cannot arrive as text. Hence
 * the quiet attach line under the tags rather than a tab of its own.
 */
async function takeFile(file) {
  if (!file || !state.write) return;
  const w = state.write;
  const mb = (file.size / 1048576).toFixed(1);
  // A file added to something she is writing, or already has, is an attachment
  // and must not take her out of it. A file on an empty screen is a capture.
  const capture = w.isNew && !$('wText').value.trim();

  w.kind = kindOfFile(file);
  w.captured = true;
  w.file = file.size > MAX_UPLOAD_BYTES ? null : file;
  w.tooBig = file.size > MAX_UPLOAD_BYTES;
  w.fileName = file.name;

  if (!$('wTitle').value.trim()) {
    $('wTitle').value = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()
      || file.name;
  }
  // Text and Markdown are read straight into the field, so she can write into
  // them at once. A PDF's or an image's own text needs real extraction, which
  // is a later phase; the record is kept and the original goes to storage.
  if (w.kind === 'note') {
    $('wText').value = (await file.text()).slice(0, 200000);
    lastTextLength = $('wText').value.length;
    autoGrow($('wText'));
  }

  showWriteFields();
  say($('fileState'), w.tooBig
    ? `${file.name} — ${mb} MB, too big to upload. The record is saved and the file stays on your disk.`
    : `${file.name} — ${mb} MB.`, w.tooBig);

  offerTags($('wTitle').value.trim(), $('wText').value);
  saveWrite();
  const text = $('wText').value;
  await uploadPending();
  if (state.write !== w) return;                 // she went back while it uploaded
  // An upload that failed stays here, where the message about it is.
  if (capture && w.storagePath && !w.file && $('wText').value === text) {
    await landOnReader('Done, the file is attached.');
    return;
  }
  if (!w.asked) askWhy(w.id);
}

/* The original itself, if it is small enough to be worth having on her phone.
 *
 * **It uploaded twice, and told her the first one was in the way.** `#file`
 * had two `change` listeners, both in `wire()`, so choosing one file called
 * `takeFile` twice; two uploads of the same path raced, the first stored the
 * file and the second came back *"The resource already exists"* — in red, on
 * the first file ever to go through this app. Her question was the right one:
 * *"how can it already be attached? this is the first time."* It could not.
 * It was itself, 200ms earlier. Found 2026-12-19, on a PDF that had in fact
 * saved perfectly well.
 *
 * Three things stop it now, and the first alone would have been enough:
 *
 * - **The duplicate listener is gone.**
 * - **`uploading` guards the function**, so no two runs can overlap however
 *   many times it is called. A bug that only shows up when two copies of the
 *   same call race is not one she should ever have to report twice.
 * - **`upsert`**, so attaching a file again *replaces* it. That is the only
 *   thing "attach it again" can sensibly mean, and it is the opposite of the
 *   rule about `upsert` in `store.js` for a reason: an object in a bucket is
 *   one whole thing, not a patch of columns that has to pass a NOT NULL check.
 */
async function uploadPending() {
  const w = state.write;
  if (!w || !w.file || w.uploading) return;
  w.uploading = true;
  const path = `${state.user.id}/${w.id}-${w.file.name}`.replace(/\s+/g, '_');
  const { error } = await db.storage.from('originals')
    .upload(path, w.file, { contentType: w.file.type || undefined, upsert: true });
  w.uploading = false;
  if (error) { say($('fileState'), `The file would not upload: ${error.message}`, true); return; }
  w.file = null;
  w.storagePath = path;
  changeItem(w.id, { storage_path: path });
  // Her words, 2026-12-19. The line before this one was the file's name and
  // size, which says what was picked and not what became of it.
  say($('fileState'), 'Done, the file is attached.');
}

async function putTag(itemId, name) {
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

/* Tags for an item that is not on the write screen.
 *
 * The recogniser answers a second or two after a capture, and by then she is
 * reading. So the tags go straight to the item and appear under its title. This
 * **only ever adds**: `saveTags` below makes an item match the field, and here
 * there is no field to match.
 *
 * One at a time, because two of these reloading the stream at once can finish
 * in the wrong order and draw the older answer last.
 */
let tagsLanding = Promise.resolve();

function addTags(itemId, names) {
  tagsLanding = tagsLanding.then(async () => {
    if (names.length) {
      await itemSent(itemId);
      const { data: joins } = await db.from('item_tags')
        .select('tags(name)').eq('item_id', itemId);
      const have = new Set((joins || []).map((r) => r.tags?.name?.toLowerCase()));
      for (const name of names) {
        if (!have.has(name.toLowerCase())) await putTag(itemId, name);
      }
    }
    await Promise.all([loadItems(), loadTags()]);
    if (!state.open) return;
    $('empty').hidden = true;        // `renderList` speaks for a list she is not on
    renderReaderTags(state.open);
  }).catch((err) => console.error(err));
  return tagsLanding;
}

/* The tags on an item become exactly what the field says — added *and*
 * removed.
 *
 * This only ever added. It was written for the add panel, where an item was
 * created once and tags could only accumulate, and that was true until the
 * write screen became the editor too. Her report, 2026-12-16: *"i keep removing
 * the tag 'notes' that appeared by default and is mistaken and then saving, and
 * it keep coming back."* It came back because deleting it from the field did
 * nothing at all — the join row stayed, and the next time the field was filled
 * from the database the tag was in it again. Emptying the field entirely was
 * the same bug at its worst: the function returned before doing anything.
 *
 * The `tags` rows themselves are left alone when the last item stops using one.
 * A name she has used before is worth keeping in the suggestions, and the row
 * sorts itself to the bottom because that list is ordered by how often a tag is
 * actually used.
 */
async function saveTags(itemId, raw) {
  const wanted = new Map(
    raw.split(',').map((t) => t.trim()).filter(Boolean).map((t) => [t.toLowerCase(), t]),
  );

  const { data: joins } = await db.from('item_tags')
    .select('tag_id, tags(name)').eq('item_id', itemId);
  const have = new Map();
  for (const row of joins || []) {
    if (row.tags?.name) have.set(row.tags.name.toLowerCase(), row.tag_id);
  }

  // Taken out of the field.
  for (const [key, tagId] of have) {
    if (wanted.has(key)) continue;
    await db.from('item_tags').delete().eq('item_id', itemId).eq('tag_id', tagId);
  }

  // Put into it.
  for (const [key, name] of wanted) {
    if (have.has(key)) continue;
    await putTag(itemId, name);
  }
}

/* The five categories she actually thinks in, named by her on 2026-12-16.
 *
 * These are always offered, whether or not a tag row exists yet — tapping one
 * and saving is what creates it. They are here because **text matching cannot
 * see them**: `research`, `my-writing` and `work-pm-ai` describe what a thing
 * is *to her*, and those words do not appear in the thing itself. A piece of
 * research does not say "research" anywhere in it.
 *
 * Her words: *"never mind old items, use this as suggested tags: buddhism,
 * literature, research, my writing, work-pm-ai."*
 *
 * This is **not** the rules file coming back. Nothing here reads a text and
 * decides; these five are five buttons, and she taps them or does not. The
 * moment anything in this list starts being applied automatically, it has
 * become the thing that killed the vault.
 */
const HER_CATEGORIES = ['buddhism', 'literature', 'research', 'my-writing', 'work-pm-ai'];

/* The suggestion row under the tag field.
 *
 * Twelve is all that fits, so which twelve matters: what she is typing narrows
 * the list, and an empty field shows her five standing categories first, then
 * the tags she already has. Between them every tag is reachable without her
 * remembering how it was spelled. (This said "every one of the 215" until the
 * AI's pages were deleted and 207 of those tags went with them — see the
 * status in CLAUDE.md. Eight were ever on her own saves.)
 *
 * The last comma-separated word is the one being typed; the ones before it are
 * finished and are never suggested back.
 */
/* Tags matched from her own vocabulary.
 *
 * Her 215 tags are the only training data this needs: they are specific enough
 * to be decisive — `ajahn-chah`, `satipatthana`, `thai-forest` either appear in
 * a text or they do not. So when a page has been read, the strong hits are
 * written into the tag field for her to keep or delete. Suggested, never
 * required, and never overwriting something she typed.
 *
 * This is what makes a hurried save still arrive tagged. It is not a
 * classifier and must not become one: no rules file, no folders by another
 * name. If a tag is not already hers, it is not suggested.
 *
 * Word boundaries are Unicode-aware, so `ai` does not match inside "said" and
 * Hebrew tags match Hebrew text. A hyphenated tag also matches its spaced
 * form, because "ajahn-chah" is written "Ajahn Chah" in prose.
 */
function tagMatches(name, haystack) {
  const forms = [...new Set([name, name.replace(/-/g, ' ')])];
  let hits = 0;
  for (const form of forms) {
    const safe = form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])${safe}([^\\p{L}\\p{N}]|$)`, 'giu');
    hits += (haystack.match(re) || []).length;
  }
  return hits;
}

/* How many mentions a tag needs before it is worth suggesting.
 *
 * One passing mention is not evidence. A Hebrew note that happened to contain
 * the word "AI" once came back tagged `ai` and nothing else — technically
 * present, and wrong about what the note was. The shorter the tag the weaker a
 * single hit is, because short words turn up by accident; `satipatthana`
 * appearing once says what a piece is about, `ai` appearing once does not.
 *
 * A tag in the title always counts: that is a decision, not an accident.
 */
function hitsNeeded(name) {
  if (name.length <= 4) return 3;
  if (name.length <= 7) return 2;
  return 1;
}

/* One tag that comes from what a thing IS, not from any word inside it.
 *
 * Her 215 tags contain **no Hebrew at all**, so a note written in Hebrew can
 * only ever match a Latin word that happens to appear in it — which is exactly
 * how one stray "AI" became the only tag on a Hebrew note. `hebrew` is the
 * honest answer and is already hers.
 *
 * **`my-writing` is not decided here.** It briefly was, for anything she typed
 * into the app, and that was wrong — her words: *"my writing is for things i
 * wrote in my blog or website or linkedin."* So it is about **authorship, not
 * where it was typed**, and it is settled in `api/categorise.js`: by address for
 * the sites she publishes on, and otherwise by the model reading the byline.
 */
function contextTags(title, body) {
  const has = (name) => state.tags.some((t) => t.name === name);
  const text = `${title} ${body || ''}`;
  const hebrew = (text.match(/[\u0590-\u05FF]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;

  const out = [];
  if (hebrew > latin && has('hebrew')) out.push('hebrew');
  return out;
}

function suggestTags(title, body, opts = {}) {
  // The title counts twice: what a piece is called says more about it than any
  // one mention in the middle of it.
  const hay = `${title} ${title} ${String(body || '').slice(0, 20000)}`;
  if (!hay.trim()) return [];

  const inTitle = (name) => tagMatches(name, String(title || '')) > 0;

  const scored = [];
  for (const { name } of state.tags) {
    if (name.length < 2 || name === 'claude-written') continue;
    const hits = tagMatches(name, hay);
    if (!hits) continue;
    if (!inTitle(name) && hits < hitsNeeded(name)) continue;
    scored.push({ name, hits });
  }

  // Most mentions first, and a longer tag wins a tie: `thai-forest` says more
  // than `forest`.
  scored.sort((a, b) => b.hits - a.hits || b.name.length - a.name.length);
  return [...new Set([...contextTags(title, body), ...scored.map((t) => t.name)])]
    .slice(0, 4);
}

/* Put them in the field — but only if she has not typed her own.
 *
 * Two passes, and the order matters. The word matcher runs here and now, so the
 * field is filled before she has finished looking at the preview. The model is
 * asked at the same time and answers a second or two later, and what it found
 * is added to whatever is already there.
 *
 * **Nothing waits for the model.** If it is slow, offline, rate-limited or has
 * no key, this function has already done its job and the save is unaffected —
 * a save that waits on a network round trip is a save she stops making.
 */
function offerTags(title, body, opts = {}) {
  /* The matcher stops when the field has something; **the model does not.**
   *
   * This whole function used to return at the first line, so one word found in
   * a file name silenced the only thing that can read what a piece *is*. Found
   * by her, 2026-12-19, on the first PDF she summarised: the file was called
   * *Levin Doctor Biology, Buddhism, and AI Care…*, the matcher pulled
   * `buddhism` and `ai` out of that title at upload, and from then on the field
   * was not empty — so when the summary arrived, the categoriser was never
   * asked. Her report: *"the tagging system did not recognize it's a research
   * (but did ai and buddahism)."* Those two were the giveaway: both are in the
   * title and neither is one of her five.
   *
   * The matcher can only ever find words that are present. `research`,
   * `literature` and `my-writing` are never present — they are what the model
   * is for. So a match may fill the field and must never close the question.
   * `recognise` only adds, and leaves anything she has typed alone.
   */
  if (!$('tags').value.trim()) {
    const found = suggestTags(title, body, opts);
    if (found.length) {
      $('tags').value = `${found.join(', ')}, `;
      renderTagHints();
      revealTags();
    }
  }
  recognise(title, body, opts);        // deliberately not awaited
}

/* Ask the model what this thing is — one of her five, or none.
 *
 * Her reason for it, after being offered five buttons to tap: *"no reason for
 * me to do it manually."* And what it has to do that matching cannot: *"the
 * clipper should be able to recognize my writing, a research, a literature
 * text."* `research` is not a word in a piece of research.
 *
 * It only ever adds. Anything she has typed since is left exactly as it is,
 * and a category already in the field is not repeated.
 */
/* A fault in the tagger, said in the one place she is already looking.
 *
 * It goes in the tags field's own placeholder rather than a banner, because
 * it is only ever true of an empty field and it disappears the moment she
 * types. An item with no tags is normal and must never look like an error, so
 * this is shown only when the server reports `fault` — "it could not run" —
 * and never when the model simply chose none of the five.
 *
 * Why it exists: on 2026-12-16 the key went into Vercel and nothing happened,
 * four times over, and there was no way to see which of four silent returns
 * it was. An evening went on that. She will not open developer tools, and she
 * should not have to.
 */
function tagsFault(reason) {
  const field = $('tags');
  if (!field) return;
  field.placeholder = reason ? `not tagged — ${reason}` : TAGS_PLACEHOLDER;
}

/* The same fault, wherever she is by the time it is known. An image or an
 * unread PDF has no words to tag, which is not a fault worth a line. */
function sayTagFault(id, reason, body) {
  if (state.write?.id === id) {
    tagsFault(reason);
    if (String(body || '').trim()) state.write.tagFault = reason;
    return;
  }
  if (state.open?.id !== id || !String(body || '').trim()) return;
  if (!$('readState').textContent) say($('readState'), `Not tagged \u2014 ${reason}.`);
}

async function recognise(title, body, opts = {}) {
  const w = state.write;
  const id = opts.id || w?.id;
  const before = $('tags').value;
  try {
    const { data: session } = await db.auth.getSession();
    const res = await fetch('/api/categorise', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${session?.session?.access_token || ''}`,
      },
      body: JSON.stringify({
        title,
        text: String(body || '').slice(0, 8000),
        url: opts.url || '',
        author: opts.author || '',
        // A summary is a text *about* a document, and the guide tells the model
        // to judge what a text IS rather than what it mentions — so without
        // this it reads a summary of a paper as writing about a paper, and
        // declines `research`, correctly by its own instruction.
        summary: Boolean(opts.summary),
      }),
    });
    if (!res.ok) {
      // 401 here is her session, not the key: the tagger wants her signed in.
      sayTagFault(id, 'the tagger could not be reached', body);
      return;
    }
    const out = await res.json();
    if (out && out.fault) sayTagFault(id, out.reason || 'it could not run', body);
    const tags = out && out.tags;
    if (!Array.isArray(tags) || !tags.length) return;

    // She has left the write screen, or the capture has opened for reading.
    // The field may belong to another item by now, so it is not touched.
    if (state.write?.id !== id) { addTags(id, tags); return; }

    // She may have typed while it was thinking. Her words win; this only adds.
    const field = $('tags');
    if (state.write === w && field.value !== before && field.value.trim() && !before.trim()) return;

    const have = field.value.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    const add = tags.filter((t) => !have.includes(t.toLowerCase()));
    if (!add.length) return;
    field.value = `${[...have.filter(Boolean), ...add].join(', ')}, `;
    renderTagHints();
    revealTags();
  } catch {
    // The request itself fell over — offline, most likely. Worth saying, since
    // it is a fault rather than the model declining.
    sayTagFault(id, 'no connection to the tagger', body);
  }
}

function renderTagHints() {
  const box = $('tagHints');
  if (!box) return;
  const parts = $('tags').value.split(',').map((t) => t.trim());
  const typing = (parts[parts.length - 1] || '').toLowerCase();
  const done = new Set(parts.slice(0, -1).map((t) => t.toLowerCase()).filter(Boolean));

  // Her five first and always, then her existing tags. A name is listed once
  // however it arrives, so a category that now has a tag row does not double.
  const seen = new Set();
  const pool = [];
  for (const name of [...HER_CATEGORIES, ...state.tags.map((t) => t.name)]) {
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    pool.push({ name });
  }

  const matches = pool
    .filter((t) => !done.has(t.name.toLowerCase()))
    .filter((t) => !typing || t.name.toLowerCase().includes(typing))
    .slice(0, 12);

  box.innerHTML = '';
  if (typing && !matches.length) {
    box.textContent = `No tag like “${typing}” yet — saving will make it.`;
    return;
  }

  for (const { name } of matches) {
    const b = document.createElement('button');
    b.type = 'button';
    // The + is the whole explanation: these are not the tags on this item, they
    // are tags she can add. Without it a row of grey pills under a field that
    // already says "note," reads as though everything is already applied.
    b.textContent = `+ ${name}`;
    b.title = `Add the tag ${name}`;
    b.addEventListener('click', () => {
      const field = $('tags');
      const words = field.value.split(',').map((t) => t.trim());
      const last = (words[words.length - 1] || '').toLowerCase();
      // Clicking finishes the word being typed, unless it is a finished tag of
      // its own — "pm" must not disappear because she then clicked "buddhism".
      const completing = Boolean(last) && name.toLowerCase().includes(last);
      const kept = (completing ? words.slice(0, -1) : words).filter(Boolean);
      if (!kept.some((t) => t.toLowerCase() === name.toLowerCase())) kept.push(name);
      field.value = `${kept.join(', ')}, `;
      field.focus();
      renderTagHints();
    });
    box.appendChild(b);
  }
}

// ------------------------------------------------------------------ wiring

function wire() {
  $('addBtn').addEventListener('click', openWrite);
  $('tagFilter').addEventListener('click', () => setTag(state.tag));
  $('tagRename').addEventListener('click', askToRenameTag);
  $('homeBtn').addEventListener('click', () => {
    endWrite();
    state.tag = null; state.query = ''; $('search').value = '';
    state.scope = 'all';
    closeFind({ clear: false });
    closeReader(); loadItems();
    leaveInside();
    window.scrollTo(0, 0);
  });

  // The magnifier opens the search page; it is also how to close it again.
  $('findBtn').addEventListener('click', () => {
    if (state.finding) { closeFind(); renderList(); return; }
    openFind();
  });
  $('findClose').addEventListener('click', () => { closeFind(); renderList(); });
  $('backBtn').addEventListener('click', backToList);

  // Edit opens the write screen on this item. There is no editor in the reader.
  $('editBtn').addEventListener('click', () => openWriteFor(state.open));

  // --- the write screen. Nothing here is a Save button, Back least of all.
  $('writeBack').addEventListener('click', endWrite);
  $('wText').addEventListener('input', onWriteInput);
  $('wTitle').addEventListener('input', () => {
    clearTimeout(writeSaveTimer);
    writeSaveTimer = setTimeout(saveWrite, SAVE_MS);
  });
  $('wAuthor').addEventListener('input', () => {
    clearTimeout(writeSaveTimer);
    writeSaveTimer = setTimeout(saveWrite, SAVE_MS);
  });
  // A paste is direct evidence of text from somewhere else, whatever its size,
  // as long as it is the first thing in an empty field.
  $('wText').addEventListener('paste', () => {
    if (state.write && !state.write.captured && !$('wText').value.trim()) {
      setTimeout(() => {
        if (state.write && !state.write.captured) arrivedFromOutside($('wText').value);
      }, 0);
    }
  });
  $('wTitle').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); $('wText').focus(); }
  });
  $('summarise').addEventListener('click', () => summarise());
  $('dropSummary').addEventListener('click', dropSummary);

  /* Asking about the open PDF. The offer, the send, keeping it, and the way
     out — and nothing here runs until one of them is clicked. */
  $('askOpen').addEventListener('click', openAsk);
  $('askSend').addEventListener('click', askAbout);
  $('askKeep').addEventListener('click', keepTranscript);
  $('askClose').addEventListener('click', closeAsk);
  $('askText').addEventListener('input', () => autoGrow($('askText')));
  /* Enter sends, Shift+Enter makes a line.
     A question is almost always one line and this is the one field in the app
     where waiting for a button press would feel wrong. Shift is the way to a
     second line, which is the convention everywhere else that does this. */
  $('askText').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); askAbout(); }
  });

  /* The two marks. `mousedown` is where the press is stopped, not `click`:
     pressing a button blurs the field, and a blurred textarea has no selection
     to format. Stopping the default keeps the caret exactly where she left it. */
  for (const [id, run] of [['markBold', markBold], ['markBullet', markBullet]]) {
    $(id).addEventListener('mousedown', (e) => e.preventDefault());
    $(id).addEventListener('click', run);
  }
  $('wText').addEventListener('keydown', onWriteKey);
  // `#file` is wired once, with the drop handler further down. It was wired
  // here as well, so every attach ran twice. See `uploadPending`.

  $('whyAskKeep').addEventListener('click', keepWhy);
  $('whyAskSkip').addEventListener('click', () => { $('whyAsk').close(); if (state.write) $('wText').focus(); });
  // Escape inside the dialog closes the dialog, never the writing behind it.
  $('whyAsk').addEventListener('cancel', (e) => { e.preventDefault(); $('whyAsk').close(); });

  $('tags').addEventListener('input', renderTagHints);

  // --- highlighting. The selection is the browser's; this is only the offer.
  $('hlAdd').addEventListener('click', () => keepSelection(false));
  $('hlAddNote').addEventListener('click', () => keepSelection(true));
  $('hlNote').addEventListener('click', noteOnHighlight);
  $('hlDrop').addEventListener('click', dropHighlight);
  // Pressing a button inside the tooltip must not take the selection away
  // before the button has had its click.
  $('hlTip').addEventListener('mousedown', (e) => e.preventDefault());

  // A selection appears, changes or goes away — on a phone too, where there is
  // no mouseup to listen for.
  document.addEventListener('selectionchange', debounce(() => {
    if (state.write) { offerInField(); return; }
    if (!state.open) return;
    const picked = selectionInText();
    if (!picked) { if (!state.mark) $('hlTip').hidden = true; return; }
    // Words selected inside the highlight she has open are still that highlight.
    // Anything else is a new selection, and the old one must not stand in its way.
    if (state.mark && [picked.range.startContainer, picked.range.endContainer].every((n) => (
      n.parentElement?.closest('mark.hl')?.dataset.id === state.mark.id))) return;
    state.mark = null;
    showTip(picked.range.getBoundingClientRect(), { adding: true });
  }, 180));

  // The same offer in the field she writes in. Not every browser tells the
  // document about a selection inside a field, so the field is asked too.
  $('wText').addEventListener('select', debounce(() => { if (state.write) offerInField(); }, 180));
  $('wText').addEventListener('click', tapInField);
  $('wText').addEventListener('scroll', () => {
    hideTip();
    $('wShade').scrollTop = $('wText').scrollTop;
  }, { passive: true });
  window.addEventListener('resize', drawShade);

  document.addEventListener('pointerdown', () => {
    tapDismisses = !$('hlTip').hidden || !window.getSelection().isCollapsed;
  }, true);

  // Clicking a mark offers what can be done to it.
  $('rdBody').addEventListener('click', (e) => {
    const mark = e.target.closest ? e.target.closest('mark.hl') : null;
    if (!mark) {
      if (!selectionInText()) hideTip();
      tapToEdit(e);
      return;
    }
    const row = state.highlights.find((h) => h.id === mark.dataset.id);
    if (!row) return;
    state.mark = row;
    showTip(mark.getBoundingClientRect(), { adding: false, note: row.note });
  });

  /* The same offer on a mark inside a note. Not folded into the body's handler
     because that one also runs `tapToEdit`, and a tap on a note is not a way
     into the write screen — her notes are edited nowhere yet. */
  const onNoteMark = (e) => {
    const mark = e.target.closest ? e.target.closest('mark.hl') : null;
    if (!mark) { if (!selectionInText()) hideTip(); return; }
    const row = state.highlights.find((h) => h.id === mark.dataset.id);
    if (!row) return;
    state.mark = row;
    showTip(mark.getBoundingClientRect(), { adding: false, note: row.note });
  };
  $('rdNotes').addEventListener('click', onNoteMark);
  $('rdSummaryText').addEventListener('click', onNoteMark);

  window.addEventListener('scroll', () => { if (state.mark) hideTip(); }, { passive: true });


  /* An entry left open is a question still on screen. Touching anything else,
     or scrolling away, is an answer: put it back. */
  document.addEventListener('pointerdown', (e) => {
    if (swipedRow && !swipedRow.contains(e.target)) closeSwipe();
  }, true);
  window.addEventListener('scroll', closeSwipe, { passive: true });

  for (const chip of document.querySelectorAll('.scope')) {
    chip.addEventListener('click', () => setScope(chip.dataset.scope));
  }

  /* A foot link opens the search page already narrowed, so there is one way
     to narrow the library and not two. Nothing uses this now that Archived is
     gone; it costs a line and the next scope will want it. */
  for (const link of document.querySelectorAll('.foot button[data-scope]')) {
    link.addEventListener('click', () => {
      openFind();
      setScope(link.dataset.scope);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  $('search').addEventListener('input', debounce(async (e) => {
    state.query = e.target.value.trim();
    await loadItems();
  }, 250));

  // File picking and dropping
  $('file').addEventListener('change', (e) => takeFile(e.target.files[0]));
  /* A file dropped anywhere on the write screen. There is no drop zone to aim
   * at any more — the screen is the drop zone, which is one less thing to see
   * and one less thing to miss. */
  const panel = $('writePanel');
  panel.addEventListener('dragover', (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault(); panel.classList.add('over');
  });
  panel.addEventListener('dragleave', () => panel.classList.remove('over'));
  panel.addEventListener('drop', (e) => {
    panel.classList.remove('over');
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    e.preventDefault();
    takeFile(file);
  });

  $('rdTitle').addEventListener('click', editTitle);
  $('rdTitle').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    editTitle();
  });
  $('rdTitleField').addEventListener('input', typeTitle);
  $('rdTitleField').addEventListener('blur', leaveTitle);
  // Enter and Escape finish the title. Escape must not also leave the page.
  $('rdTitleField').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    leaveTitle();
  });

  $('rdWhyRead').addEventListener('click', editWhy);
  // A line that can be typed into has to answer the keyboard as well as the
  // mouse, or it is only there for one of them.
  $('rdWhyRead').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    editWhy();
  });

  // Back to prose when she leaves the field. The saved value may still be in
  // flight (the save below waits 600ms), so what she can see is what is in the
  // field — never a stale copy of it. If the save then fails, the line under it
  // says so and the words are still on screen. A reason she has just cleared
  // comes back as the prompt, which is where she would start again.
  $('rdWhy').addEventListener('blur', (e) => showWhy(e.target.value));

  // The why is saved as it is typed — it is the field that matters, and losing
  // it to a closed tab would be the worst small failure this app could have.
  $('rdWhy').addEventListener('input', debounce(async (e) => {
    if (!state.open) return;
    const why = e.target.value;
    changeItem(state.open.id, { why });
    state.open.why = why;
    $('rdWhyRead').textContent = why || WHY_PROMPT;
    $('rdWhyRead').classList.toggle('none', !why.trim());
    setDir($('rdWhyRead'), $('rdWhyRead').textContent);
    say($('whyState'), 'Saved.');
  }, 600));

  $('noteOpen').addEventListener('click', () => {
    $('noteRow').hidden = false;
    $('noteOpen').hidden = true;
    $('newNote').focus();
  });

  $('addNote').addEventListener('click', async () => {
    const body = $('newNote').value.trim();
    if (!body || !state.open) return;
    await db.from('notes').insert({ id: crypto.randomUUID(), item_id: state.open.id, body });
    $('newNote').value = '';
    await renderNotes();
  });

  $('deleteBtn').addEventListener('click', () => deleteItem(state.open));

  $('signOut').addEventListener('click', async () => {
    store.forget();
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

  /* When to try the queue again. Coming back to the tab and coming back online
   * are the two moments something changed outside the app; leaving the tab is
   * the moment most likely to be followed by closing it. */
  window.addEventListener('online', () => { showSync(); flush(); });
  window.addEventListener('offline', showSync);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { flush(); return; }
    if (state.write) saveWrite();
    flush();
  });
  $('sync').addEventListener('click', () => { showSync(); flush(); });

  window.addEventListener('popstate', onBrowserBack);

  // The clipper, when this tab was already open and waiting.
  window.addEventListener('library:clip', takeClip);

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if ($('whyAsk').open) return;      // the dialog's own Escape, not the page's
    if (state.write) { endWrite(); return; }
    if (state.open) { backToList(); return; }
    if (state.finding) { closeFind(); renderList(); return; }
    if (state.tag) setTag(state.tag);
  });
}

async function start() {
  const { data } = await db.auth.getSession();
  const session = data?.session;
  if (!session) { $('gate').hidden = false; $('shell').hidden = true; return; }
  state.user = session.user;
  leaveInside();             // a reload inside an item starts on the time line
  $('gate').hidden = true;
  $('shell').hidden = false;

  /* Draw what this browser already has before asking the network anything. The
   * stream is up immediately, and it is still up if the network never answers.
   * Then send anything last session could not. */
  state.items = store.view();
  if (state.items.length) renderList();
  showSync();
  flush();

  await Promise.all([loadItems(), loadTags()]);
  await takeClip();          // anything the clipper left, including before sign-in

  const shared = sharedLink();
  if (shared) await receive(shared);
}

wire();
start();

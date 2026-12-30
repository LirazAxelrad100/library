/* The app and its page, kept in step.
 *
 * `app.js` reaches for elements by id and `index.html` is where they live, and
 * nothing connects the two but spelling. Removing the add panel broke this in
 * three places at once — `$('url')`, `$('drop')` and the whole inline editor —
 * and none of it threw until the line ran, which for a drop handler is when a
 * file is dropped and not before.
 *
 * So: every id the app asks for must exist. This is the test that would have
 * caught it, and it costs nothing to keep.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const idsInPage = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
const idsAskedFor = new Set([...app.matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]));

test('every element the app asks for is in the page', () => {
  const missing = [...idsAskedFor].filter((id) => !idsInPage.has(id)).sort();
  assert.deepEqual(missing, [],
    `app.js reaches for ${missing.join(', ')}, which index.html does not have`);
});

/* One listener per element per event.
 *
 * `#file` had two `change` listeners, so choosing one file ran the whole
 * attach twice: two uploads of the same path, one storing the file and the
 * other reporting "The resource already exists" in red. Nothing threw, nothing
 * logged, and the only symptom was an error message about a file that had just
 * saved correctly. A duplicate is always a mistake here — anything that really
 * wants two things done on one event does them in one handler.
 */
test('no element has the same event wired twice', () => {
  const seen = new Map();
  for (const m of app.matchAll(/\$\('([^']+)'\)\.addEventListener\('([^']+)'/g)) {
    const key = `${m[1]} ${m[2]}`;
    seen.set(key, (seen.get(key) || 0) + 1);
  }
  const twice = [...seen].filter(([, n]) => n > 1).map(([k]) => k);
  assert.deepEqual(twice, [],
    `wired more than once: ${twice.join(', ')} — one handler per element per event`);
});

test('the page and the stylesheet are cache-busted together with app.js', () => {
  // A changed stylesheet served from a phone's cache looks like a styling bug
  // that cannot be reproduced. The diary lost an evening to this.
  for (const file of ['app.js', 'style.css', 'store.js']) {
    const found = new RegExp(`${file.replace('.', '\\.')}\\?v=(\\d+)`).exec(html);
    assert.ok(found, `${file} is loaded without a ?v= version`);
  }
});

test('nothing is left pointing at the form the write screen replaced', () => {
  // These were the add panel and the reader's inline editor. If a name comes
  // back, it is a half-finished revert rather than a new feature.
  for (const gone of ['addPanel', 'saveBtn', 'kindTab', 'rdBodyEdit', 'rdTitleEdit']) {
    assert.ok(!app.includes(`'${gone}'`), `app.js still refers to ${gone}`);
    assert.ok(!html.includes(`id="${gone}"`), `index.html still has ${gone}`);
  }
});

test('the write screen starts silent, untagged, and with a way back', () => {
  // Her notes on the first version, 2026-12-17: a `saved today` line sitting
  // above an empty page, a `Done` button that read like Save, and a tag field
  // holding `note` before a word had been written.
  assert.ok(idsInPage.has('writeBack'), 'the write screen has no way back');
  assert.ok(idsInPage.has('tagBox'), 'the tags have nothing to hide behind');
  assert.ok(html.includes('<div id="tagBox" hidden>'), 'the tags must start hidden');
  assert.ok(!app.includes('NEW_NOTE_TAGS'), 'writing starts with no default tag');
  assert.ok(!/>\s*Done\s*</.test(html), 'nothing here ends with Done');
});

test('the write screen is there, and has no Save button', () => {
  for (const id of ['writePanel', 'wText', 'wTitle', 'wAuthor', 'whyAsk']) {
    assert.ok(idsInPage.has(id), `the write screen is missing ${id}`);
  }
  // The point of the thing: it saves while she writes.
  assert.ok(!/>\s*Save\s*</.test(html), 'the write screen must not grow a Save button');
});

test('the extension and the page agree on how a clip is handed over', () => {
  // The extension writes to this key in the library page's own storage and the
  // app reads it. They are in one repo precisely so this cannot drift — but
  // nothing in either file would fail if it did, hence this test.
  const background = fs.readFileSync(path.join(root, 'extension', 'background.js'), 'utf8');
  const key = /const CLIP_KEY = '([^']+)'/.exec(app);
  assert.ok(key, 'app.js no longer names the clip key');
  assert.ok(background.includes(`'${key[1]}'`), 'the extension writes a different key than the app reads');
  assert.ok(background.includes("new Event('library:clip')"), 'the extension no longer tells the page it arrived');
  assert.ok(app.includes("addEventListener('library:clip'"), 'the page no longer listens for a clip');
});

// A page the recogniser cannot tag still has to be taggable by hand.
test('the tag box is tied to content, not to the recogniser', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const reading = app.slice(app.indexOf('async function readPageInto'));
  const body = reading.slice(0, reading.indexOf('\n}'));
  assert.ok(body.includes('revealTags()'),
    'a captured page must reveal the tag field, whether or not it was tagged');
  assert.ok(app.includes("$('tagBox').hidden = !($('tags').value.trim() || item.body || item.title)"),
    'an item opened for editing must show the tag field even with no tags yet');
});

// 2026-12-17: the reader's row of words is two icons in the top bar, Re-read
// and Archive are gone, and Delete deletes.
test('the reader owns the top-right corner, and nothing else is offered', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

  for (const gone of ['rereadBtn', 'archiveBtn', 'data-scope="archived"']) {
    assert.ok(!html.includes(gone), `${gone} is still in the markup`);
  }
  for (const gone of ['rereadBtn', 'archiveBtn', 'setArchived', 'offerUndo']) {
    assert.ok(!app.includes(`$('${gone}')`) && !app.includes(`${gone}(`),
      `${gone} is still in app.js`);
  }

  // Both live in the header, beside the magnifier, and start hidden.
  const head = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
  for (const id of ['editBtn', 'deleteBtn']) {
    assert.ok(head.includes(`id="${id}"`), `${id} is not in the top bar`);
    const tag = head.slice(head.indexOf(`id="${id}"`));
    assert.ok(tag.slice(0, tag.indexOf('>')).includes('hidden'), `${id} must start hidden`);
  }
  assert.ok(app.includes('function readerActions'), 'nothing swaps the corner over');
});

test('a delete reaches the server as a delete', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const send = app.slice(app.indexOf('async function sendRow'));
  const body = send.slice(0, send.indexOf('\n}'));
  assert.ok(body.includes("from('items').delete().eq('id', id)"),
    'a queued tombstone must delete the row, not flag it');
  assert.ok(body.indexOf('.delete()') < body.indexOf('.update('),
    'the delete has to be decided before the update is attempted');
});

// The bin on a stream entry, back as a real delete (her request, 2026-12-17).
test('an entry can be deleted from the stream, and asks the same question', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.ok(app.includes('function deleteItem'), 'there is no shared delete');
  assert.equal((app.match(/There is no undo and no archive/g) || []).length, 1,
    'the warning must exist exactly once: two copies drift apart');
  assert.ok(app.includes('deleteItem(it)'), 'the stream entry cannot delete');
  assert.ok(app.includes('deleteItem(state.open)'), 'the reader cannot delete');
  assert.ok(app.includes('TRASH_ICON'), 'the entry has no bin to press');
});

// Slide an entry aside on a phone to uncover the bin (her idea, 2026-12-17).
test('a touch can pull an entry aside, and only a touch', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');

  const swipe = app.slice(app.indexOf('function swipeToReveal'));
  const body = swipe.slice(0, swipe.indexOf('\nfunction renderTimeline'));
  assert.ok(body.includes("e.pointerType !== 'touch'"), 'a mouse must not swipe');
  assert.ok(body.includes('Math.abs(byY) > Math.abs(byX)'),
    'a drag more vertical than sideways is a scroll and must be let go of');
  assert.ok(!/deleteItem|changeItem/.test(body), 'the gesture itself must never delete');

  assert.ok(/\.tl \{[^}]*touch-action: pan-y/.test(css),
    'the browser has to keep vertical scrolling on an entry');
  const phone = css.slice(css.indexOf('@media (max-width: 560px)'));
  assert.ok(!/\.tlActs \{[^}]*display: none/.test(phone.slice(0, 700)),
    'the bin is revealed on a phone now, not hidden');
});

/* Editing starts where reading starts (her report, 2026-12-17).
 *
 * The rule was literally "the caret at character 0" until 2026-12-22, when
 * tapping a word became a way in and the caret had somewhere better to be.
 * What it was always about survives and is what is checked here: the caret is
 * **placed** before the field takes focus, so it is never left sitting at the
 * end of a long article with the page scrolled to the bottom. The default is
 * still the first character, which is what the pencil passes.
 */
test('opening an item to edit never leaves the caret at the end', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const open = app.slice(app.indexOf('async function openWriteFor'));
  const body = open.slice(0, open.indexOf('\n}'));
  assert.match(open.slice(0, 60), /openWriteFor\(item, caret = 0\)/,
    'the caret has to default to the first character');
  assert.ok(body.includes('setSelectionRange(at, at)'), 'the caret is left at the end');
  assert.ok(body.includes('focus({ preventScroll: true })'),
    'opening at the top must not scroll the page to the caret');
  assert.ok(body.indexOf('setSelectionRange(at, at)') < body.indexOf('text.focus('),
    'the caret has to be moved before the field takes focus');
});

/* A tap is a way in; a drag is still a highlight.
 *
 * These two guards are the whole reason tapping her words does not cost her
 * the feature she asked for on 15 December. If either goes, selecting a
 * sentence to highlight it would open the piece for editing instead.
 */
test('tapping to edit gives way to a selection, and to her clippings', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const fn = app.slice(app.indexOf('function tapToEdit'));
  const body = fn.slice(0, fn.indexOf('\n}'));
  // `selectionInBody` until 2026-12-26, when a note became markable too and the
  // function had to say *which* text the selection was in. The guard is the
  // same one: a drag anywhere markable is a highlight, not a way into editing.
  assert.ok(body.includes('selectionInText()'), 'a drag has to stay a highlight');
  assert.ok(body.includes('isPlainNote(item)'), 'only her own writing opens on a tap');
  assert.ok(body.includes('state.mark'), "an open highlight's tooltip comes first");
});

// A Hebrew note opened for editing faced the wrong way (her report, 2026-12-17).
test('the writing field is given a direction, not left to guess', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

  for (const id of ['wText', 'wTitle']) {
    const tag = html.slice(html.indexOf(`id="${id}"`));
    assert.ok(tag.slice(0, tag.indexOf('>')).includes('dir="auto"'),
      `${id} must start by following her keystrokes`);
  }
  const open = app.slice(app.indexOf('async function openWriteFor'));
  const body = open.slice(0, open.indexOf('\n}'));
  assert.ok(body.includes("setDir($('wText'), item.body)"),
    'an item opened for editing must be faced by its own text');
  assert.ok(app.includes("if (w.isNew) setDir($('wText'), text)"),
    'a new piece follows what is being written, which first-strong cannot');
});

// The phone's share sheet arrives as ?clip=<address> (her idea, 2026-12-17).
test('a shared address is taken once, and only if it is a web address', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const fn = app.slice(app.indexOf('function sharedLink'));
  const body = fn.slice(0, fn.indexOf('\n}'));
  assert.ok(body.includes('replaceState'),
    'the address must be cleared, or a reload saves the page twice');
  assert.ok(body.includes('/^https?:\\/\\//i.test'), 'anything not a web address must be refused');
  assert.ok(!body.includes('searchParams.get'),
    'reading it as a query parameter is what forced her to encode it');
  assert.ok(app.includes('async function receive('), 'both doors must meet in one place');
  const start = app.slice(app.indexOf('async function start()'));
  assert.ok(start.slice(0, start.indexOf('\n}')).includes('sharedLink()'),
    'nothing reads the shared address on the way in');
});

/* The page has to load what the app reads at its first line.
 *
 * `app.js` does `window.LibraryFormat` at the top of the file, so a missing
 * script tag is not a feature that quietly does nothing — it is every note on
 * the stream failing to render. The same was true of `store.js` and has never
 * been checked.
 */
test('the page loads the scripts the app reads on load', () => {
  for (const [file, global] of [['store.js', 'LibraryStore'], ['format.js', 'LibraryFormat']]) {
    assert.ok(app.includes(`window.${global}`),
      `app.js no longer reads window.${global} \u2014 drop it from this test`);
    assert.match(html, new RegExp(`<script src="${file}`),
      `index.html does not load ${file}, which app.js reads as window.${global}`);
  }
});

/* Highlighting a note — her use, 2026-12-26.
 *
 * She kept a transcript of a conversation about a PDF, came back to it, and
 * tried to mark the line that answered her question. She could not: the
 * highlighter only ever looked inside the item's own text. These four guards
 * are what makes a note markable, and each of them has a way of looking
 * harmless to remove.
 */
test('a highlight remembers which text it was taken from', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const fn = app.slice(app.indexOf('async function keepSelection'));
  const body = fn.slice(0, fn.indexOf('\n}'));
  assert.ok(body.includes('note_id: picked.noteId'),
    'without this a mark from a note is hunted for in the article and never found');
  assert.ok(body.includes('textMap(picked.root)'),
    'the quote has to be cut from the text it was selected in');
});

test('a note offers its words to be marked, and nothing else of itself', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const fn = app.slice(app.indexOf('function markableRoot'));
  const body = fn.slice(0, fn.indexOf('\n}\n'));
  assert.ok(body.includes(".closest('.noteText')"),
    'the date and the AI mark must stay outside any quote');
  const draw = app.slice(app.indexOf('function drawNotes'));
  assert.ok(draw.slice(0, draw.indexOf('\n}')).includes('data-note='),
    'a mark needs to know which note to draw itself back into');
});

/* The three hand-rolled redraws that `paintReader` replaced each did
 * `renderMarkdown(state.open.body)`, which rendered one of her own plain notes
 * as markdown and threw away the link to the original appended under it — so
 * highlighting the summary of a PDF took away the only way to open the paper. */
test('redrawing the reader keeps the link to the original', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const fn = app.slice(app.indexOf('function paintReader'));
  const body = fn.slice(0, fn.indexOf('\n}\n'));
  assert.ok(body.includes('state.bodyHtml'),
    'the body is redrawn from what openItem built, original and all');
  assert.ok(!body.includes('renderMarkdown('),
    'rebuilding with renderMarkdown drops the original and mis-renders a plain note');
});

/* `paintReader` draws a mark into the note it came from, so the note has to be
 * on the page first. Run beside each other in a `Promise.all`, the two finish
 * in whatever order the network decides, and on half of those orders every
 * mark inside a note silently did not draw. */
test('the notes are on the page before the marks are painted', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const fn = app.slice(app.indexOf('async function openItem'));
  const body = fn.slice(0, fn.indexOf('\n}\n'));
  const notes = body.indexOf('await renderNotes()');
  const marks = body.indexOf('renderHighlights()');
  assert.ok(notes > -1 && marks > notes, 'renderNotes has to be awaited first');
  assert.ok(!/Promise\.all\(\[renderNotes/.test(body),
    'they cannot race: a mark would land on a note that is not drawn yet');
});

/* Captures open for reading, and Back is the time line (her report, 2026-12-26).
 *
 * She clips a page before she has finished reading it and carries on here, and
 * the write screen is a typing field that cannot hold a highlight.
 */
const bodyOf = (name) => {
  const fn = app.slice(app.indexOf(`function ${name}(`));
  return fn.slice(0, fn.indexOf('\n}\n'));
};

test('a captured page or file opens on the reading page', () => {
  assert.ok(bodyOf('readPageInto').includes('landOnReader('), 'a page stays on the write screen');
  assert.ok(bodyOf('takeFile').includes('landOnReader('), 'a file stays on the write screen');
  const land = bodyOf('landOnReader');
  assert.ok(land.indexOf('await itemSent(') < land.indexOf('await openItem('),
    'a highlight needs the item to be on the server first');
});

test('leaving the write screen never opens the reading page', () => {
  assert.ok(!bodyOf('endWrite').includes('openItem('), 'Back must be the time line, for everything');
});

test('a late tag goes to its own item, not to whatever the field holds now', () => {
  assert.ok(bodyOf('recognise').includes('state.write?.id !== id'),
    'the answer arrives after she has moved on, and the field may be another item');
  assert.ok(!bodyOf('addTags').includes('.delete()'), 'a late tag only ever adds');
  assert.ok(bodyOf('openWriteFor').includes('await tagsLanding'),
    'a tag still landing would be missing from the field, and saveTags would delete it');
});

/* A summary lives beside the text, for an article and a PDF alike (2026-12-26). */
test('a summary never touches the text', () => {
  const fn = bodyOf('summarise');
  assert.ok(!fn.includes('changeItem('), 'the text of the article must stay as it was saved');
  assert.ok(fn.includes('source: SUMMARY'), 'it has to be marked as not hers');
  assert.ok(bodyOf('renderNotes').includes('n.source !== SUMMARY'),
    'it must not appear in the list of her own thoughts');
});

test('a summary can be highlighted, and a mark finds its way back to it', () => {
  assert.ok(bodyOf('markableRoot').includes("$('rdSummaryText')"));
  assert.ok(bodyOf('paintReader').includes("$('rdSummaryText')"));
});

test('nothing summarises by itself', () => {
  const calls = app.match(/(?<!function )(?<![\w.'])summarise\(\)/g) || [];
  assert.equal(calls.length, 1, 'only the button may start it');
});

test('Summarise is with the icons at the top, and leaves with them', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const bar = html.slice(html.indexOf('<header class="topbar">'), html.indexOf('</header>'));
  assert.ok(bar.includes('id="summarise"'), 'she looked for it and could not find it anywhere else');
  assert.ok(bodyOf('readerActions').includes("$('summarise').hidden = true"));
});

/* Her question: "why would we have a different, in terms of features and ui,
 * between a captured article or uploaded pdf?" (2026-12-26) */
test('an article and a PDF are offered the same things', () => {
  for (const name of ['showSummarise', 'summarise', 'showAsk', 'askAbout']) {
    assert.ok(bodyOf(name).includes('sourceOf('), `${name} decides for itself what can be read`);
  }
});

test('a PDF can still be found by what its summary says', () => {
  assert.ok(bodyOf('loadItems').includes('foundBySummary('));
});

/* Selecting and getting nothing, then tapping and landing in the editor: her
 * report, 2026-12-27. Two causes, and a third thing she asked for. */
test('a new selection is never blocked by the highlight opened before it', () => {
  const at = app.indexOf("document.addEventListener('selectionchange'");
  const body = app.slice(at, app.indexOf('}, 180));', at));
  assert.ok(!/state\.mark\) return;/.test(body.split('const picked')[0]),
    'an open highlight must not stop the offer');
  assert.ok(body.includes('offerInField()'), 'the write screen offers it too');
});

test('a tap that puts a selection away does not also open the editor', () => {
  const fn = app.slice(app.indexOf('function tapToEdit'));
  assert.ok(fn.slice(0, fn.indexOf('\n}')).includes('if (tapDismisses) return'));
});

test('a click on the time line opens the item, and Back keeps her place', () => {
  assert.ok(!/tlBody|expandRow/.test(app), 'the preview is back');
  assert.match(app, /classList\.add\('is-opening'\);\s*try \{ await openItem\(it\.id\)/);
  assert.match(app, /\$\('backBtn'\)\.addEventListener\('click', backToList\)/);
});

test('the title is edited where it is read, and is never saved empty', () => {
  assert.match(app, /\$\('rdTitle'\)\.addEventListener\('click', editTitle\)/);
  assert.match(app, /if \(titleOf && title\) changeItem\(titleOf\.id, \{ title \}\)/);
});

test('a title she did not choose follows the first line', () => {
  assert.match(app, /followsText = !state\.write\.captured && item\.title === firstLine\(item\.body\)/);
  assert.match(app, /title: title \|\| firstLine\(text\) \|\| w\.oldTitle/);
});

test('a hover never reveals anything on an entry on a touch screen', () => {
  const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  const rest = css.replace(/@media \(hover: hover\) \{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  assert.ok(!/\.tl(Head)?:hover/.test(rest), 'iOS would swallow the first touch');
});

/* The browser's Back was grey because the app never told it she had moved. */
test('every way into an item is a step the browser can go back from', () => {
  assert.match(app, /addEventListener\('popstate', onBrowserBack\)/);
  for (const name of ['async function openItem', 'function openWrite()', 'async function openWriteFor']) {
    const fn = app.slice(app.indexOf(name));
    assert.ok(fn.slice(0, fn.indexOf('\n}')).includes('enterInside()'), `${name} must take the step`);
  }
  for (const name of ['function backToList', 'async function endWrite', 'function setTag']) {
    const fn = app.slice(app.indexOf(name));
    assert.ok(fn.slice(0, fn.indexOf('\n}')).includes('leaveInside()'), `${name} must take it out again`);
  }
});

/* Back saves on its way out. Once an edit moves an entry to the top, that save
 * must not happen for a note she only opened and looked at. */
test('opening something to write in it and leaving is not an edit', () => {
  assert.match(bodyOf('openWriteFor'), /state\.write\.saved = JSON\.stringify\(writeFields\(\)\)/);
  const save = bodyOf('saveWrite');
  const skip = save.indexOf('w.started && w.saved === now) return');
  assert.ok(skip > -1 && skip < save.indexOf('changeItem(w.id, fields)'), 'the check comes before the save');
});

test('an edit reaches the entry on the time line with its time', () => {
  assert.match(bodyOf('changeItem'), /updated_at: queued\.updated_at/);
  assert.match(bodyOf('renderTimeline'), /sort\(byPlace\)/);
});

/* The two marks, and the edges of them.
 *
 * None of this is visible on screen until it is wrong: a bullet added to the
 * line below the one selected, a `**` that reaches down the page, a word
 * un-bolded with its asterisks left behind. Each of those is a silent edit to
 * something she wrote, which is the one kind of bug this project cannot have.
 */

const test = require('node:test');
const assert = require('node:assert');

const {
  BULLET, toggleBullets, continueBullet, toggleBold, boldSpans, isBulleted,
} = require('../format.js');

/** Apply a splice, the way the field does. */
function apply(text, s) {
  return text.slice(0, s.from) + s.insert + text.slice(s.to);
}

// ------------------------------------------------------------- bullets

test('the bullet goes on the line the caret is in', () => {
  const text = 'one\ntwo\nthree';
  assert.equal(apply(text, toggleBullets(text, 5, 5)), 'one\n• two\nthree');
});

test('a selection across lines bullets all of them', () => {
  const text = 'one\ntwo\nthree';
  assert.equal(apply(text, toggleBullets(text, 1, 9)), '• one\n• two\n• three');
});

/* A selection that ends on the line break belongs to the line before it.
 * Select a whole line by triple-click and the selection runs to the newline;
 * without this the line below gets a bullet she never asked for. */
test('a selection ending on the newline does not reach the next line', () => {
  const text = 'one\ntwo';
  assert.equal(apply(text, toggleBullets(text, 0, 4)), '• one\ntwo');
});

test('pressing it again takes the bullets off', () => {
  const text = `${BULLET}one\n${BULLET}two`;
  assert.equal(apply(text, toggleBullets(text, 0, text.length)), 'one\ntwo');
});

test('a half-bulleted selection gets bulleted, not cleared', () => {
  const text = `${BULLET}one\ntwo`;
  assert.equal(apply(text, toggleBullets(text, 0, text.length)),
    `${BULLET}one\n${BULLET}two`);
});

test('a blank line between items stays blank', () => {
  const text = 'one\n\ntwo';
  assert.equal(apply(text, toggleBullets(text, 0, text.length)),
    `${BULLET}one\n\n${BULLET}two`);
});

/* Her existing notes are full of lines that start with a dash — the Hebrew
 * list in `docs/notes/text-and-direction.md` is one. A dash means nothing
 * here and must keep meaning nothing. */
test('a dash is not a bullet', () => {
  assert.equal(isBulleted('- not a bullet'), false);
  const text = '- one';
  assert.equal(apply(text, toggleBullets(text, 0, 5)), `${BULLET}- one`);
});

test('the selection afterwards still covers the lines it changed', () => {
  const text = 'one\ntwo';
  const s = toggleBullets(text, 0, 7);
  const after = apply(text, s);
  assert.equal(after.slice(s.selStart, s.selEnd), after);
});

// --------------------------------------------------------- Enter on a bullet

test('Enter at the end of an item starts the next one', () => {
  const text = `${BULLET}one`;
  const s = continueBullet(text, text.length);
  assert.equal(apply(text, s), `${BULLET}one\n${BULLET}`);
  assert.equal(s.selStart, text.length + 1 + BULLET.length);
});

test('Enter on an empty item ends the list', () => {
  const text = `${BULLET}one\n${BULLET}`;
  const s = continueBullet(text, text.length);
  assert.equal(apply(text, s), `${BULLET}one\n`);
});

test('Enter on an ordinary line is left alone', () => {
  assert.equal(continueBullet('one', 3), null);
  assert.equal(continueBullet('- one', 5), null);
});

// ---------------------------------------------------------------- bold

test('a selection is wrapped, and the selection follows the words', () => {
  const text = 'hello world';
  const s = toggleBold(text, 6, 11);
  const after = apply(text, s);
  assert.equal(after, 'hello **world**');
  assert.equal(after.slice(s.selStart, s.selEnd), 'world');
});

test('with nothing selected it bolds the word the caret is in', () => {
  const text = 'hello world';
  assert.equal(apply(text, toggleBold(text, 8, 8)), 'hello **world**');
});

test('pressing it again on a bold word takes the marks off', () => {
  const text = 'hello **world**';
  // Caret inside the word, marks outside the selection.
  assert.equal(apply(text, toggleBold(text, 8, 13)), 'hello world');
});

test('a selection that includes the marks also unwraps', () => {
  const text = 'hello **world**';
  assert.equal(apply(text, toggleBold(text, 6, 15)), 'hello world');
});

test('an empty field gives her the marks with the caret between them', () => {
  const s = toggleBold('', 0, 0);
  assert.equal(apply('', s), '****');
  assert.equal(s.selStart, 2);
});

test('the bullet is not part of the word', () => {
  const text = `${BULLET}word`;
  assert.equal(apply(text, toggleBold(text, text.length, text.length)),
    `${BULLET}**word**`);
});

test('Hebrew is a word like any other', () => {
  const text = 'שלום עולם';
  assert.equal(apply(text, toggleBold(text, 7, 7)), 'שלום **עולם**');
});

// -------------------------------------------------------------- rendering

test('bold is rendered inside a line', () => {
  assert.equal(boldSpans('a **b** c'), 'a <strong>b</strong> c');
});

/* The reason the renderer gets one line at a time. An unclosed `**` used to be
 * able to reach down a whole page in a markdown renderer; here there is nothing
 * for it to reach. */
test('an unclosed mark is left as typed', () => {
  assert.equal(boldSpans('**not closed'), '**not closed');
});

test('a space against the mark is not bold', () => {
  assert.equal(boldSpans('2 ** 3 ** 4'), '2 ** 3 ** 4');
});

test('multiplication survives', () => {
  assert.equal(boldSpans('2 * 3 * 4'), '2 * 3 * 4');
});

/* It runs after escaping, so what it is handed has already had its angle
 * brackets turned into entities, and it must not undo that. */
test('it does not unescape what it is given', () => {
  assert.equal(boldSpans('&lt;b&gt; **x**'), '&lt;b&gt; <strong>x</strong>');
});

test('two bold runs in one line', () => {
  assert.equal(boldSpans('**a** and **b**'),
    '<strong>a</strong> and <strong>b</strong>');
});

test('Hebrew renders bold', () => {
  assert.equal(boldSpans('**שלום** עולם'), '<strong>שלום</strong> עולם');
});

/* Starting a list is pressing the button on an empty line, which is the one
 * case the first version did nothing in — and "nothing" reached the field as
 * an empty insert over an empty range, which the browser reads as backspace.
 * It deleted the line break above. Found by typing a list into the real page. */
test('the button on an empty line starts a list', () => {
  const text = 'a line\n';
  const s = toggleBullets(text, 7, 7);
  assert.equal(apply(text, s), `a line\n${BULLET}`);
});

test('and pressing it again on the empty bullet takes it off', () => {
  const text = `a line\n${BULLET}`;
  assert.equal(apply(text, toggleBullets(text, text.length, text.length)), 'a line\n');
});

test('an empty field starts a list too', () => {
  assert.equal(apply('', toggleBullets('', 0, 0)), BULLET);
});

/* No splice this file produces may be a no-op over an empty range, whatever
 * the caller then does with it. */
test('nothing it returns is an empty insert over an empty range', () => {
  for (const text of ['', 'a', 'a\n', `${BULLET}`, `${BULLET}x`, 'a\n\nb']) {
    for (let i = 0; i <= text.length; i += 1) {
      for (const s of [toggleBullets(text, i, i), toggleBold(text, i, i)]) {
        assert.ok(!(s.from === s.to && s.insert === ''),
          `a no-op splice at ${i} of ${JSON.stringify(text)}`);
      }
    }
  }
});

/* Collapsed in, collapsed out.
 *
 * The bullet came back selected, so the first letter typed after pressing the
 * button replaced it — which is exactly how a list gets written. The button
 * worked and looked broken. Found by typing a list into the real page.
 */
test('a caret stays a caret, after the bullet', () => {
  const text = 'line\n';
  const s = toggleBullets(text, 5, 5);
  assert.equal(s.selStart, s.selEnd, 'the new bullet must not come back selected');
  assert.equal(apply(text, s).slice(0, s.selStart), `line\n${BULLET}`);
});

test('and after the bullet is taken off', () => {
  const text = `${BULLET}word`;
  const s = toggleBullets(text, 4, 4);
  assert.equal(s.selStart, s.selEnd);
  assert.equal(apply(text, s), 'word');
  assert.equal(s.selStart, 2);               // still in front of the same letter
});

test('a caret stays a caret after bolding a word', () => {
  const text = 'hello world';
  const s = toggleBold(text, 8, 8);
  assert.equal(s.selStart, s.selEnd);
  assert.equal(apply(text, s).slice(s.selStart), '');   // ready to carry on typing
});

test('a caret stays a caret after un-bolding a word', () => {
  const text = 'hello **world** again';
  const s = toggleBold(text, 10, 10);
  assert.equal(s.selStart, s.selEnd);
  assert.equal(apply(text, s), 'hello world again');
});

/* A selection is the other case, and keeps its selection: she chose those
 * lines, and seeing what the button did to them is the point. */
test('a selection still comes back selected', () => {
  const text = 'one\ntwo';
  const s = toggleBullets(text, 0, 7);
  assert.notEqual(s.selStart, s.selEnd);
});

// ------------------------------------------------- where a tapped word is

const { rawOffset, lineStart } = require('../format.js');

/* The line on screen and the line in the field are different strings: one
 * shows bold, the other shows `**bold**`. Tapping a word and landing two
 * characters early is the kind of bug nobody reports — she would just stop
 * tapping. */
test('a plain line maps straight across', () => {
  for (let i = 0; i <= 5; i += 1) assert.equal(rawOffset('hello', i), i);
});

test('the marks of a bold word are stepped over', () => {
  const line = 'a **b** c';
  assert.equal(rawOffset(line, 0), 0);          // before a
  assert.equal(rawOffset(line, 2), 4);          // before the bold b
  assert.equal(rawOffset(line, 3), 7);          // after it, past the closing **
  assert.equal(rawOffset(line, 5), 9);          // end of the line
});

test('a caret never lands between two asterisks', () => {
  const line = '**word** and more';
  for (let i = 0; i <= 'word and more'.length; i += 1) {
    const at = rawOffset(line, i);
    assert.notEqual(line.slice(at - 1, at + 1), '**',
      `the caret sat inside the marks at rendered ${i}`);
  }
});

/* A `**` that is not bold on screen is two characters on screen, and tapping
 * past it has to count them. Otherwise the one case where the marks are
 * visible is the one where the caret is wrong. */
test('a stray mark counts as the characters it shows', () => {
  assert.equal(rawOffset('2 ** 3', 6), 6);
});

test('the bullet is a character like any other', () => {
  assert.equal(rawOffset(`${BULLET}word`, 2), 2);
});

test('Hebrew counts in characters, not bytes', () => {
  assert.equal(rawOffset('**שלום** עולם', 4), 8);
});

test('a line start counts the breaks', () => {
  const text = 'one\ntwo\nthree';
  assert.equal(lineStart(text, 0), 0);
  assert.equal(lineStart(text, 1), 4);
  assert.equal(lineStart(text, 2), 8);
  assert.equal(text.slice(lineStart(text, 2)), 'three');
});

test('a blank line still takes a line', () => {
  const text = 'one\n\nthree';
  assert.equal(text.slice(lineStart(text, 2)), 'three');
});

// ---- a highlight, found in the field she writes in (2026-12-27)

const fmt = require('../format.js');

const foundIn = (raw, row) => {
  const at = fmt.findShown(raw, row);
  return at && raw.slice(at.from, at.to);
};

test('a highlight is found in the field through what the page does not show', () => {
  assert.equal(foundIn('a **bold** idea here', { quote: 'bold idea' }), 'bold** idea');
  assert.equal(foundIn('one line\ntwo line', { quote: 'one linetwo line' }), 'one line\ntwo line');
  assert.equal(foundIn('see [the page](https://x.y/z) now', { quote: 'the page now' }),
    'the page](https://x.y/z) now');
  assert.equal(foundIn('שלום\n• עולם', { quote: 'שלום• עולם' }), 'שלום\n• עולם');
});

test('a repeated line is told apart by what is around it', () => {
  const raw = 'first yes end\nsecond yes stop';
  const at = fmt.findShown(raw, { quote: 'yes', prefix: 'second ', suffix: ' stop' });
  assert.equal(at.from, raw.lastIndexOf('yes'));
});

test('a highlight whose words are gone is not drawn somewhere else', () => {
  assert.equal(fmt.findShown('nothing of it', { quote: 'the old words' }), null);
  assert.equal(fmt.findShown('', { quote: 'x' }), null);
  assert.equal(fmt.findShown('text', { quote: '' }), null);
});

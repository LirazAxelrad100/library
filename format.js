/* Two marks she can see: bold, and a bullet.
 *
 * Her writing is plain text and stays plain text. `docs/notes/text-and-direction.md`
 * has the reason — markdown folded a poem of hers into one paragraph and read
 * its punctuation as syntax, and her answer was "no markdown". That decision is
 * not reversed here. What is added is two marks and nothing else:
 *
 *   **bold**   inside one line
 *   • a bullet at the start of a line
 *
 * Her choice when it was put to her, 2026-12-22: marks she can see while she
 * writes, rather than a rich-text field that looks bold as she types. A field
 * that shows bold is a `contenteditable`, and a `contenteditable` would have to
 * carry the per-line direction, the offline queue and "every character a
 * character" on top of it. Two marks cost none of that.
 *
 * **Why the bullet is `•` and not `-`.** A dash at the start of a line is
 * something she has already typed, in notes that already exist — the Hebrew
 * list in `text-and-direction.md` is made of dashes. Giving `-` a meaning now
 * would change writing she did before this existed. `•` has never been typed
 * here, and it is the bullet itself, so even unrendered the line reads as a
 * bullet. Nothing in this file touches a dash.
 *
 * **Every function here returns one splice**, `{ from, to, insert, selStart,
 * selEnd }` — a single range of the field replaced by a single string. That is
 * what lets the app apply it with `insertText`, which keeps the browser's own
 * undo: `value = …` would empty the undo stack, and this is a field she writes
 * in for an hour at a time.
 *
 * It runs in the browser and in node, like `store.js`, so the awkward parts —
 * where a line starts, what counts as already bold — are tested rather than
 * looked at on screen.
 */
(function (root) {
  const BULLET = '\u2022 ';

  /* The start of the line `at` sits on, and the end of the line `to` sits on.
   * A selection that ends exactly on a line break belongs to the line before
   * it, not the empty one after: pressing the bullet with a whole line selected
   * must bullet that line and not the next one as well. */
  function lineRange(text, at, to = at) {
    const start = text.lastIndexOf('\n', at - 1) + 1;
    const from = to > at && text[to - 1] === '\n' ? to - 1 : to;
    const nl = text.indexOf('\n', from);
    return { start, end: nl === -1 ? text.length : nl };
  }

  function isBulleted(line) {
    return line.startsWith(BULLET);
  }

  /* Add the bullet to every line the selection touches, or take it off all of
   * them if they all have it. Mixed lines get it: the button's job is to make
   * a list, and half a list is the thing she was trying to fix.
   *
   * A blank line *inside* a selection is left blank — a bullet with nothing
   * after it is not an item, and she would have to delete it by hand.
   *
   * **A blank line she is standing on is the opposite case**, and reading them
   * as one rule was a bug: starting a list is pressing the button on an empty
   * line, which is exactly when there is nothing to bullet. The button did
   * nothing at the one moment it is most likely to be pressed.
   *
   * It was also the one splice that came back empty over an empty range, and
   * `applyMark` turned that into `execCommand('delete')`, which on a collapsed
   * selection is backspace — so it would have eaten the line break above.
   * Never seen on screen, because the case was fixed here first; `applyMark`
   * guards it as well, and a test here asserts no splice is ever a no-op.
   */
  function toggleBullets(text, start, end) {
    const { start: from, end: to } = lineRange(text, start, end);
    const lines = text.slice(from, to).split('\n');
    const real = lines.filter((l) => l.trim());
    const off = real.length > 0 && real.every(isBulleted);
    const empty = real.length === 0;     // nothing but blank lines: she is starting one

    const out = lines.map((line) => {
      if (!line.trim() && !empty) return line;
      if (off && isBulleted(line)) return line.slice(BULLET.length);
      return isBulleted(line) ? line : BULLET + line;
    });

    const insert = out.join('\n');

    /* A caret stays a caret.
     *
     * Selecting what changed is right when she selected lines to bullet — she
     * can see what the button did. It is wrong when she only had the cursor
     * somewhere: the new `• ` came back **selected**, so the first letter she
     * typed replaced it and the bullet vanished under her hands. Which is
     * exactly how a list is written — press the button, start typing — so the
     * button worked and looked broken. Found by typing a list into the page.
     *
     * Collapsed in, collapsed out: the caret moves by what this line gained or
     * lost, which keeps it after the bullet rather than before it.
     */
    if (start === end) {
      const moved = Math.max(from, Math.min(start + (insert.length - (to - from)),
        from + insert.length));
      return { from, to, insert, selStart: moved, selEnd: moved };
    }
    return { from, to, insert, selStart: from, selEnd: from + insert.length };
  }

  /* The line she is on, continued.
   *
   * Enter at the end of a bulleted line starts the next one already bulleted —
   * without it every item is two keystrokes and the button stops being worth
   * pressing. Enter on a bullet with nothing after it ends the list instead and
   * takes that bullet away, which is the only way out that does not involve
   * deleting characters. Returns null when the line is not a bullet, and then
   * Enter is just Enter. */
  function continueBullet(text, caret) {
    const { start, end } = lineRange(text, caret);
    const line = text.slice(start, end);
    if (!isBulleted(line)) return null;
    if (!line.slice(BULLET.length).trim()) {
      return { from: start, to: end, insert: '', selStart: start, selEnd: start };
    }
    return {
      from: caret, to: caret, insert: `\n${BULLET}`,
      selStart: caret + 1 + BULLET.length, selEnd: caret + 1 + BULLET.length,
    };
  }

  const WORD = /[^\s\u2022]/;

  /* What gets bolded when nothing is selected: the word the caret is in, or
   * touching. Bolding nothing would leave her with four asterisks to type
   * between, which is worse than the button not existing. */
  function wordAt(text, caret) {
    let from = caret;
    let to = caret;
    while (from > 0 && WORD.test(text[from - 1])) from -= 1;
    while (to < text.length && WORD.test(text[to])) to += 1;
    return { from, to };
  }

  /** `**…**` around the range, or off it if it is already there. */
  function toggleBold(text, start, end) {
    let from = start;
    let to = end;
    // Collapsed in, collapsed out, for the same reason as the bullet: the word
    // must not come back selected, or the next letter she types replaces it.
    const collapsed = from === to;
    if (collapsed) ({ from, to } = wordAt(text, from));

    // Already wrapped, either inside the marks or around them.
    const inside = text.slice(from - 2, from) === '**' && text.slice(to, to + 2) === '**';
    if (inside) {
      const insert = text.slice(from, to);
      const at = from - 2 + insert.length;
      return {
        from: from - 2, to: to + 2, insert,
        selStart: collapsed ? at : from - 2, selEnd: at,
      };
    }
    const chosen = text.slice(from, to);
    if (chosen.startsWith('**') && chosen.endsWith('**') && chosen.length > 4) {
      const insert = chosen.slice(2, -2);
      const at = from + insert.length;
      return { from, to, insert, selStart: collapsed ? at : from, selEnd: at };
    }

    // Nothing to bold — an empty field, or the caret on a space. Give her the
    // marks with the caret between them, which is the only useful thing left.
    if (from === to) {
      return { from, to, insert: '****', selStart: from + 2, selEnd: from + 2 };
    }
    const insert = `**${chosen}**`;
    if (collapsed) return { from, to, insert, selStart: from + insert.length, selEnd: from + insert.length };
    return { from, to, insert, selStart: from + 2, selEnd: from + 2 + chosen.length };
  }

  /* `**x**` within one already-escaped line.
   *
   * Applied after escaping, never before: `esc` leaves `*` alone, so the order
   * is safe and the alternative is not. No `*` inside, and no space against
   * either mark, so `2 * 3 * 4` is multiplication and `** ` is two asterisks.
   * One line at a time by construction — the renderer has already split them —
   * which is what keeps a stray `**` from reaching down the page and bolding
   * four paragraphs.
   */
  const BOLD = /\*\*([^*\s](?:[^*]*[^*\s])?)\*\*/g;

  function boldSpans(escapedLine) {
    return String(escapedLine).replace(BOLD, '<strong>$1</strong>');
  }

  /* Where the caret goes when she taps a word she can see.
   *
   * The line on screen and the line in the field are not the same string: the
   * screen shows *bold*, the field shows `**bold**`. Tapping the `b` of a bold
   * word and landing two characters early would be its own small bug, and the
   * kind nobody reports — they just stop tapping.
   *
   * So the two are walked in step. Only the `**` that `boldSpans` actually
   * consumed are skipped, found with the same match, so a stray `**` that is
   * not bold counts as the two characters it is on screen. A caret that lands
   * on a mark is pushed past it: the marks are not places in her text.
   */
  function boldMarks(line) {
    const skip = new Set();
    const re = new RegExp(BOLD.source, 'g');
    let m = re.exec(line);
    while (m) {
      const end = m.index + m[0].length;
      skip.add(m.index).add(m.index + 1).add(end - 2).add(end - 1);
      m = re.exec(line);
    }
    return skip;
  }

  function rawOffset(rawLine, renderedIndex) {
    const line = String(rawLine || '');
    const skip = boldMarks(line);
    let seen = 0;
    let i = 0;
    while (i < line.length && seen < renderedIndex) {
      if (!skip.has(i)) seen += 1;
      i += 1;
    }
    while (i < line.length && skip.has(i)) i += 1;
    return i;
  }

  /** The offset of the start of line `n`, counting the breaks. */
  function lineStart(text, n) {
    const lines = String(text || '').split('\n');
    let at = 0;
    for (let i = 0; i < n && i < lines.length; i += 1) at += lines[i].length + 1;
    return at;
  }

  /* Where a highlight's words sit in the field she writes in.
   *
   * A quote is stored as it reads on the page, and the field holds what she
   * typed: `**bold**`, a link with its address, a line break where the page has
   * a new block. So the two are walked in step, stepping over what the page
   * does not show. Only used to draw; nothing is written from it, so an answer
   * of null costs a missing yellow line and never a word.
   */
  const NOT_SHOWN = /[\s*_`~>#|\u2022[\]!\\-]/;
  const UNSEEN = [
    /!\[[^\]\n]*\](?:\[\d+\]|\([^)\n]*\))/y,     // a picture
    /\]\([^)\n]*\)/y,                              // the address of a link
  ];

  function stepOver(raw, i) {
    for (const re of UNSEEN) {
      re.lastIndex = i;
      const m = re.exec(raw);
      if (m) return m[0].length;
    }
    if (i === 0 || raw[i - 1] === '\n') {
      const m = /^\d+\.\s+/.exec(raw.slice(i, i + 12));   // `1. ` opens a list item
      if (m) return m[0].length;
    }
    return NOT_SHOWN.test(raw[i]) ? 1 : 0;
  }

  function matchFrom(raw, at, quote) {
    let i = at;
    let q = 0;
    let end = at;
    while (q < quote.length) {
      if (/\s/.test(quote[q])) { q += 1; continue; }
      if (i >= raw.length) return -1;
      if (raw[i] === quote[q]) { i += 1; q += 1; end = i; continue; }
      const skip = stepOver(raw, i);
      if (!skip) return -1;
      i += skip;
    }
    return end;
  }

  const bare = (s) => String(s || '').replace(/[\s*_`~>#|\u2022[\]!\\-]/g, '');

  /** `{ from, to }` in the raw text, or null. Context settles a repeat. */
  function findShown(raw, row) {
    const quote = String(row.quote || '').trim();
    if (!quote) return null;
    const before = bare(row.prefix);
    const after = bare(row.suffix);
    let best = null;
    let score = -1;
    for (let at = raw.indexOf(quote[0]); at !== -1; at = raw.indexOf(quote[0], at + 1)) {
      const to = matchFrom(raw, at, quote);
      if (to === -1) continue;
      const a = bare(raw.slice(Math.max(0, at - 80), at));
      const b = bare(raw.slice(to, to + 80));
      let here = 0;
      for (let n = 1; n <= Math.min(a.length, before.length) && a.at(-n) === before.at(-n); n += 1) here += 1;
      for (let n = 0; n < Math.min(b.length, after.length) && b[n] === after[n]; n += 1) here += 1;
      if (here > score) { score = here; best = { from: at, to }; }
    }
    return best;
  }

  const api = {
    findShown, BULLET, lineRange, isBulleted, toggleBullets, continueBullet,
    wordAt, toggleBold, boldSpans, rawOffset, lineStart,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LibraryFormat = api;
}(typeof globalThis !== 'undefined' ? globalThis : this));

# Text: Hebrew, English, and what she typed

How text is shown, and why her own writing is not treated as markdown.

## Direction, counted not guessed (2026-12-16)

Her ask: *"would be good to solve the hebrew english issue, showing both
language in one note in the correct direction per language."*

**`dir="auto"` and the old `baseDir` both used the Unicode first-strong rule —
whichever strong letter comes first decides — and on her library that rule is
simply wrong.** A Hebrew line that opens with an English book title is a Hebrew
line: `Listening to the Heart מתוך הספר`, `M.A. בפסיכותרפיה`. First-strong put
both on the left. Her reading is full of these — Pali terms, English titles,
Latin names inside Hebrew prose.

**So the letters are counted.** A line whose letters are at least a quarter
Hebrew is a Hebrew line. The quarter is low on purpose: **Hebrew never aligns
left**, and an English sentence quoting one Hebrew word stays well under it.
Verified both ways on screen — "This is an English paragraph about chanda, with
one Hebrew word תשוקה in it" stays left.

**And it is applied everywhere text is shown, not only to paragraphs.** That was
the other half of the bug: headings, list items, blockquotes and table cells
carried no direction at all, so a Hebrew heading inherited whatever the
container had guessed. Now every one of them gets its own, and so do the stream
rows (title and `why`), the reader's title, the `why` blockquote, a highlight's
note, the preview and the later thoughts. `setDir(el, text)` does it for text
set from JavaScript.

**`dir="auto"` stays on the fields she types into** — a textarea or an input
should follow her keystrokes as she writes, not a count made before she started.

A list takes the side of its items, and each item keeps its own, so an English
line among Hebrew ones has its bullet on the left. That looks slightly ragged
and it is correct: a line belongs to the language it is in.

**Checked by driving the page**, which is the rule for browser code here — a
mixed reader body and a mixed stream, both screenshotted. **Not checked at
375px**, and not on a phone.

## Her own writing is plain text, not markdown (2026-12-15)

The first thing she edited was a poem, and it came back wrong: the lines folded
into one paragraph, and a word looked like it had gone missing. Her answer was
**"no markdown"**.

- **What she types is what she sees.** A note she wrote here (`kind` is `note`
  and it carries no `file_path`) is rendered line for line, every character a
  character. `renderPlain`, chosen by `isPlainNote` in `renderBody`.
- **Two things are still rendered as markdown**, because their text *is*
  markdown and showing it raw would be worse: a saved web page, whose body the
  extractor wrote; and an imported vault note, which carries a `file_path`.
- **The missing word was bidi, not a lost line.** Her poem is Hebrew and
  English together. Folded into one run, the browser moves an English word to
  the far end of a Hebrew line — it is on screen, in the wrong place, which
  reads as gone. Each line is now isolated in `<bdi>`.
- **Every line is aligned by its own language.** `lineSpans()` makes each line
  its own block with its own `dir`, so a Hebrew line sits right and an English
  line sits left *inside the same stanza* — her writing mixes them line by
  line, and a line belongs to the language it is in. The block keeps a `dir`
  too (`baseDir()`), because `dir="auto"` cannot work out a direction it is not
  allowed to see inside. **Hebrew is never aligned left.**
- **Markdown itself still keeps the line breaks** (`flushParagraph` joins with
  `<br>`, each line in a `<bdi>`), so a snapshot does not lose its shape either.
  Checked first that the vault's notes are not hard-wrapped, which is what
  would have made that change ragged across the 232 imported items.


## The one field nobody gave a direction (2026-12-17)

Every place that shows text had been through this twice, and `#wText` — the
field she actually writes in — had no `dir` attribute at all. So a Hebrew note
opened for editing was laid out left to right: the dashes of her list collected
on the right, the question mark of her first line sat on the left, and the
whole piece pushed against the wrong margin. *"When i edit hebrew notes the
text jumps to the left."*

**What it gets now.** `dir="auto"` in the markup, which matters only while the
field is empty, and an explicit `setDir` from the text whenever something is
loaded into it — an item opened for editing, or a page just clipped. The title
field had the same gap and gets the same treatment.

**Why not leave it at `auto`.** Auto is first-strong, and first-strong is the
thing this file exists to argue with: one English word at the top of a Hebrew
note would decide the direction of the whole of it. `baseDir` counts instead,
and a quarter Hebrew is enough to read from the right.

**While she is writing something new**, the direction follows the text on every
keystroke, because she often opens in English and the piece turns out to be
Hebrew. **Something opened for editing is left alone** after it opens: a field
that turns round under her hands mid-sentence is worse than one facing the
wrong way, and the direction it was given was already right.

Checked with her own note: field and title both `rtl`, and a new piece that
starts *"today I thought about…"* flips to `rtl` as soon as the Hebrew outweighs
it.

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


## Two marks she can see (2026-12-22)

Her ask: *"i want to add to the text field a few formatting options - bullets,
bold mainly. both in writing and editing state."*

**"Both states" turned out to be one field.** Writing something new and editing
a clipped page are the same screen and the same `#wText` — `docs/notes/writing.md`
— so there was nothing to do twice. Worth saying because it is the kind of ask
that looks like two pieces of work and is one.

**It does not reopen "no markdown".** That decision was about what markdown
*did* to her poem: folded the lines into a paragraph and read her punctuation as
syntax. Everything above still holds. What was added is two marks and no others:

| | |
|---|---|
| `**bold**` | inside one line, rendered as `<strong>` |
| `• ` at the start of a line | the wrapped text hangs under the words |

Everything else is still a character. No headings, no links, no quotes, no
emphasis, no code — none of them is in the renderer, so none of them can fire on
something she typed for another reason.

**The choice was hers, and the alternative was real.** Put to her as: marks you
can see while you write, or a field that looks bold as you type. The second is a
`contenteditable`, which would have had to carry the per-line direction, the
offline queue and "every character a character" on top of it. Her answer was the
first. So `**` is visible in the field and gone in the reading view, and that is
the deal, not an oversight.

**Why `•` and not `-`.** A dash at the start of a line is something she has
already typed — the list in "The one field nobody gave a direction" above is
made of them. Giving `-` a meaning on 2026-12-22 would silently restyle notes
written before this existed. `•` has never been typed in this app, and it is the
bullet itself, so the line reads as a list item even unrendered. **Nothing in
`format.js` touches a dash**, and a test says so.

**Direction needed nothing new.** A bulleted line is still a line, still its own
`.ln` block with its own counted direction, so a Hebrew item hangs its bullet on
the right and an English item among them hangs on the left. The indent is
`padding-inline-start` + a negative `text-indent`, which are logical, so neither
side is written down anywhere. Checked at 375px with a long item in each
language.

**What is not a `<ul>`, and why.** Grouping bulleted lines into a list element
would mean taking the `•` out of her text and regrouping lines — which is the
one thing `lineSpans` exists to not do. The bullet stays a character she typed;
only the wrap position changes.

### Two bugs in the editing half, both about the caret

`format.js` works out what the change is; `applyMark` in `app.js` applies it.
Every change is one splice, applied with `execCommand('insertText')` rather than
by assigning `.value` — **assigning empties the browser's undo stack**, and one
press of a button would have cost her every undo step of the hour before it.
Confirmed in the page: undo walks back `• a list item` → `a list item` → empty.

- **The new bullet came back selected**, so the first letter she typed replaced
  it — which is exactly how a list is written: press the button, start typing.
  The button worked and looked broken. A caret now stays a caret; a *selection*
  still comes back selected, because there she chose the lines and seeing what
  happened to them is the point. **Found by typing a list into the real page**,
  not by reading the code.
- **The button did nothing on an empty line** — the one moment it is most likely
  to be pressed, since that is how a list starts. "A blank line is left blank"
  was right inside a selection and wrong for the line she is standing on. That
  same case was also the only splice that came back empty over an empty range,
  and `execCommand('delete')` on a collapsed selection is backspace: it would
  have eaten the line break above. Fixed in both places, and a test asserts no
  splice is ever a no-op.

**Checked**: 35 tests in `test/format.test.js`, and in the browser — a list
typed by hand in English and Hebrew, Enter continuing it, Enter on an empty
bullet ending it, ⌘B on a Hebrew word inside a bulleted line, the reading view
in both languages, 375px with no sideways scroll and 36×34 tap targets, dark
mode, and no console errors. ~~Not checked against a signed-in account~~ —
**she tested it on the live site herself the same day and it works**, which
covers the one thing driving it signed out cannot: a note with bullets and bold
going to Supabase and coming back. **Still not checked on her real phone.**

Everything above was driven signed out, which the write screen allows because it
needs no session.

# Reading, highlighting and editing

The reading page and everything she can do to an item once it is saved.

## Phase 3 — highlighting (built 2026-12-15)

Select text in the reader, as anywhere else, and a small tooltip offers
**Highlight**. Clicking an existing mark offers **Note** and **Remove**. That is
the whole interface, at her word: *"i want to be able to select a section, like
normal, nothing to develop, BUT once it is selected see a small tooltip with the
option to highlight."* Nothing reimplements selecting.

**A highlight stores the words, never a position.** `quote`, plus ~40 characters
either side as `prefix`/`suffix`. Offsets break when a page is re-extracted; the
quote does not. When the same sentence appears twice, the context either side
decides which one was meant — tested, and it picks correctly. If the text is
gone the mark simply does not draw; the row and its note stay.

**The quote is cut from the body's own text, not from `selection.toString()`.**
This one is not obvious and cost a rewrite: across a paragraph break the browser
reports `"a habit.\n\nThe mind"` while the document holds `"a habit.\nThe
mind"`. Storing what the selection said would have written down a quote that
could never be found again. Both come from the same text now.

**Both options sit on one tooltip, and a note is shown where it was made.**
Two changes she asked for after using it: **Highlight** and **Highlight +
note** are offered together on the selection rather than in two visits, because
the reason is strongest at the moment of selecting — the same argument as the
`why` field. And clicking a mark that carries a note shows **the note itself**,
with Edit and Remove, instead of buttons alone. Before this the note existed
only as a hover `title`, which a phone cannot show at all.

**The note on a highlight is the point**, not decoration. The mark says *this
mattered*; the note says *why*, and phase 5's AI reads the note. A marked
highlight with a note is underlined as well as filled, so the two are told apart
at a glance.

**One mark per text node.** A selection can run across paragraphs and
`surroundContents` refuses a range that half-contains an element, so each text
node in the range is wrapped separately and they share a `data-id`. Wrapped from
the end backwards, because splitting a node moves everything after it.

**The row shows the `why` where there is one** — one line, clipped, in the
reader's serif. A row that has a reason should not look like a row that does
not; that difference is the map of what she has actually thought about. The
expanded view shows 700 characters of the text, not 400: too little to tell two
essays apart.

**Navigation is a month strip, not paging.** Only months that have something,
newest first, click to jump — the diary's own answer to the same problem.
Nothing is hidden and nothing is paged: 232 rows is nothing for a browser, and
seeing the shape of her own collecting is the reason this view exists. Revisit
around a thousand items.

Not built yet, and deliberately: a page listing every highlight across
everything. The right shape for it depends on what twenty of them look like.

## Time line (2026-12-15)

> **The preview is gone, 2026-12-28.** Clicking an entry opens the item on the
> reading page. Her words: *"i am not sure i need the preview on the time line,
> it does not add value. let's try clicking an item and moving to read mode full
> item."* It began as a try and she kept it the same day: `excerpt()` and `expandRow()` are in git if she wants
> them back. Everything below about a row opening in place, 700 characters, and
> the compact row is history. The reason under the title stays on the entry.
>
> Two things came with it. **Back returns to the entry she left**, not to the
> top (`keepPlace`, `backToList`), because every look now leaves the list. And
> **a slow item cannot draw over a later click** (`movedOn` in `openItem`).

A fifth tab beside Inbox / Kept / Archived / Everything: everything in one
column, newest first, a row per item that opens in place — the diary's stream,
not a wall of cards. Her words: *"a compact version of an item, data visible +
option to expand (resembling the diary view)."*

**It is a view, not a status.** `visible()` filters by status for the three
real ones and returns everything for `all` and `timeline`. Nothing was added to
the `status` column, and nothing should be.

> **Overtaken 2026-12-30:** an edited item moves to the top. Last section.

**Sorted and grouped by `created_at`** — when a thing entered the library.
Every item has one, and for the 232 imported notes it is the vault's own date
rather than the day of the import, so the timeline runs back to August 2026
instead of starting at a flat wall of December. Where a page also carries a
published date and the two differ, the row says *written …* as well. If she
ever wants it ordered by when things were **written** instead, that is the sort
key and the grouping to change, in `renderTimeline`.

**A row is one line until asked.** The list query still does not fetch `body`,
so opening a row fetches that one item's text and keeps it on the object. Only
one row is open at a time — this is for reading down a list.

### The compact row shows the note, not a flattened copy of it (2026-12-15)

Three things she found on the first read down the time line, all one cause: the
preview took the body, deleted `# > * _` from it and printed the remains as one
paragraph.

- **A note written as a list came back as grey lines.** The excerpt is now cut
  short as *markdown* and then rendered — a list stays a list, a heading a
  heading. `excerpt()` + `renderMarkdown()`, not a character strip.
- **A link was neither a link nor clickable.** Markdown links render as real
  links now, and a **bare** URL anywhere in the app becomes one too, labelled
  with its host (`autolink()` in `inline()`, so the reader gains this as well).
- **An item that is mostly links previewed as nothing.** The 700-character
  budget was counted on raw text, and a page of percent-encoded Hebrew URLs
  spends it all on addresses. It is counted on **visible** text now
  (`plainLength`), so the same item shows all four of its lines. The cut never
  falls inside a link — half a link renders as its own broken syntax.

Checked by drawing her three real rows in a throwaway page against the live
`style.css`, not by reasoning about it.

## Editing an item after it is saved (2026-12-15)

> **Overtaken 2026-12-16 by the write screen.** Everything below describes the
> in-place editor, which no longer exists: **Edit** now opens the write screen
> on the item, because editing a clipped page and writing a new thought are the
> same act — her decision. `docs/notes/writing.md`. What survived unchanged is
> the stored-markdown rule, how highlights behave, and `canEdit`. What went is
> Save, Cancel and the "leave without saving?" question: nothing can be left
> unsaved now, so there is nothing to ask about. The reasoning below is kept
> because the one claim it got wrong is worth having in writing.

**Edit** in the reader's top bar turns the title into a field and the text into
a textarea. Her words: *"option to edit a note after it's saved, from the full
note view."*

- **What is edited is the stored markdown, not the rendered copy.** A note
  written as a list comes back as a list; nothing is lost in a round trip
  through HTML.
- ~~**Save and Cancel, not save-as-you-type.**~~ **Wrong, and reversed a day
  later.** The argument was that a stray keystroke in a long snapshot should be
  something she can walk away from, so the body got Save and Cancel while the
  `why` autosaved. She chose otherwise for the write screen: no Save button
  anywhere. The flaw in the reasoning was treating Cancel as an undo — it only
  undoes the keystroke you have not yet saved, and it does nothing at all about
  the far more likely loss, a closed tab. A real undo is version history, which
  this does not have either way.
- **Highlights survive it.** They are anchored to their quote, so a mark whose
  sentence is still there is found and re-drawn after a save. One whose text
  she removed stops drawing, which is how an orphaned highlight has always
  behaved.
- **An original with no text of its own has no Edit** (`canEdit`): a PDF or an
  image shows the file where the text would go, and writing into `body` would
  quietly replace it on screen.
- ⌘/Ctrl+Enter saves, Escape cancels; the connections and later thoughts are
  hidden while editing so Save is not a screen away.

**Later thoughts moved below the text, same day.** She asked whether the
highlight tooltip had made the box redundant. It has not — a highlight's note
is tied to a passage, and coming back to a whole piece a month on has no
passage to select — but it was in the wrong place: an empty form stood above
the first word of every item. Now it sits under the text, the heading appears
only when there are some, and the field opens from **+ Add a thought**. If it
turns out she has written almost none of them, removing it is still the right
call; that is a count to take before deleting a feature.

**Not verified against the database.** The toggles, layout and shortcuts were
driven in a browser; the `update` itself needs her signed-in session, so the
first real save is hers to try.

## Two found by her on the reading page (2026-12-16)

**A hidden item still showed as a connection.** The 111 AI notes went out, and
the first item she opened said *Linked from: WIKI — Thanissara on Chanda*,
which is one of them. `renderLinks` fetched the other end by id and never asked
whether it was deleted — a delete here is a tombstone, and row level security
hands her own hidden rows straight back. `.eq('deleted', false)` now. **Any
query that resolves an id to an item needs it.**

**An item with no reason shows no `why` box at all.** Her words: *"this should
appear only the first time an item is saved, not every time (we have a way to
add thoughts)."* The reason is asked for once, while saving, when it is
strongest; an empty box over every one of the 121 imported items is a form
asking to be filled in on every page she opens to read. **This reverses
yesterday's note** that an empty why should still be a field — that was
reasoned from the save flow, this is from reading, and reading wins.

> **Overtaken 2026-12-18 — see "The reason edits itself" below.** The part
> about the form was right and still stands. The part about showing *nothing*
> went too far: it took away the only way in, and she found that two days
> later. An item without a reason now shows one grey line, which is not a form.

- Clearing a reason and tabbing out does **not** make the box vanish under her
  (`showWhy(value, keep)`); it vanishes next time the item is opened.
- There is deliberately no "+ Add a reason". **+ Add a thought** under the text
  is the way back in, and she has said she is not going back to fill in the old
  ones. **Wrong on both counts, 2026-12-18**: *+ Add a thought* writes a row in
  `notes`, which is a different thing from the reason and always was, so it was
  never a way back into the `why`; and not going back to fill the old ones is
  her choice to make each time she opens one, which needs the door to exist.


## The reading view loses three things and gains two icons (2026-12-17)

Her annotations on a Yahoo Finance article she had just clipped, and what each
one settled.

**Re-read: "do we need this?"** No. It fetched the page again *from the
server*, and the clipper is the admission that the server cannot reach most of
what she saves — Yahoo, anything behind a login, anything built in the browser.
On those it could only fail or come back with less than she already had. The
honest replacement is clipping the page again, which runs inside the browser
where she is already signed in, and now keeps her copy if she has worked on it.
It was also the one control that could overwrite her own writing; a bulk
version of it destroyed a poem once. Gone, and `offerUndo` with it — that
existed only to catch this one mistake.

**Archive: "remove".** Asked whether she meant the button or the word, her
answer went further than either: *"no need for an archive feature, if i delete
something let it go, remove it for the db, gone forever."* Archive and Delete
were one feature wearing two names — both hid an item from the stream and both
kept the row. So Archive is gone from the reader, from the timeline rows, from
the search chips and from the foot, and **Delete now deletes**: a real `delete`
against `items`, with the item's tags and highlights going by cascade.

**The `status` column stays in the table** and nothing reads it. Removing a
column is a migration with no benefit; leaving it costs nothing and reading it
is now a bug anybody can see.

**The dialog is finally true.** It said *"This cannot be undone"* while setting
a flag that one update could clear — the app was harsher than the truth, which
is its own kind of lie. It now names what goes and why there is no way back.

**The top right belongs to wherever she is.** Reading, the magnifier and the
pencil are two things she cannot want — she is already inside something — so
Edit and Delete take their place and the reader's own row is down to `← Back`.
Her words: *"maybe like in write view, we dont need this options here and can
use it for the delete and edit?"* The same rule the write screen got this
morning, now stated once in `readerActions`.

**What this costs.** There is still no export, so a delete is the one action in
this app with no way back at all. That is now true in the dialog as well as in
the code, which is better than before, but it is an argument for the export
sooner rather than later.


### The bin came back, ten minutes later

Taking Archive out took the icon off every entry in the stream with it, and she
noticed at once: *"there was — 10 min ago — an option to delete an item from
the timeline, via a trash bin icon. it's now gone. why? can we bring it back?"*

**It was never a delete.** The icon was `ARCHIVE_ICON`, a box, and pressing it
archived the entry. She had read it as a bin, which is a fair reading of a box
with a line across it and a plain lesson about drawing an icon for a feature
nobody asked for: **if she reads it as delete, it is delete.**

So the bin is back on the entry, this time as what it looks like. Both routes
go through one `deleteItem`, and a test counts the warning string to keep it at
exactly one copy — two dialogs for one act is two chances to word the second
one more gently. Still hidden on a phone, where the entry needs its width and a
permanent delete is better one tap away from a thumb.

**What it means for anything she archived before today:** archiving set
`status`, nothing now reads `status`, so those items are simply back in the
stream. Nothing was lost, and there is nothing to restore.


### Slide an entry aside, as a phone does (2026-12-17)

Her idea, straight after the bin came back: *"can\'t we do on phone the slide
to side that expose the bucket, like in ios?"* Right pattern, and right for
this particular button — the bin was hidden on a phone precisely because
something sitting under a thumb gets pressed by accident, and a pull to the
side cannot be an accident.

**How it behaves.** A touch that moves sideways drags the entry with it, up to
62px. Past halfway it stays open and the bin is uncovered; short of that it
falls back. **The gesture never deletes** — it only uncovers the button, and
deleting is a second, aimed tap that asks the same question as everywhere
else. Tapping the entry while it is open puts it back rather than opening the
item, and so does a touch anywhere else or a scroll.

**What it must not break is the list.** `touch-action: pan-y` leaves the
browser in charge up and down, and the first 8 pixels decide what the gesture
is: anything more vertical than sideways is let go of at once, because a thumb
is never straight. A mouse is excluded by `pointerType`, so the desktop keeps
hover, which is already two moves on a screen with room for them.

**Checked at 375px with synthetic touch events** — the drag follows the finger,
opens past halfway, a mostly-vertical drag stays a scroll, a mouse does
nothing, and a touch elsewhere closes it. **Not checked on a real iPhone**,
which is still true of this whole app.


## The reason edits itself, and an empty one says so (2026-12-18)

Two things she found in one question, a day after the reading view was last
touched: *"today we have a seperate edit for the 'why i saved this', seperate
from the edit to the full page. why and do we need and if not can we remove
it?"* — and then, reading the answer, *"if i have no technical way to add them
how can i go back and fill them?"*

**They were never two edits of the same thing.** The pencil at the top of the
reader opens the write screen, which holds the title, the author, the body and
the tags — and no `why` at all. The small **Edit** inside the why box edited
one line. Two controls a few inches apart, doing different jobs, both called
some version of edit: the confusion was the design's, not hers.

**The button is gone. The line is the control.** Clicking the reason turns it
into the field it always became; `editWhy` is what the button called, now bound
to the prose instead. Enter or Space do the same from the keyboard, because a
line that can be typed into has to answer both. Nothing else changed — it still
saves as it is typed, 600ms after the last keystroke, and leaving the field puts
the prose back.

Her reasoning for keeping the capability where it is, in her words: *"yes, the
feature is important, i only mean the separate button."* The alternative — move
the `why` into the write screen so there is one edit for everything — was
rejected here: changing one sentence would mean opening the full-text editor on
a 5,000-word article, and the reason would stop being fixable at the moment she
notices it is wrong, which is while reading it.

**An item with no reason now shows the prompt, not a blank.** `WHY_PROMPT` —
*"Why did you save this?"* — one grey italic line where the reason would be, in
the same place, becoming the same field when clicked. This is the narrow part
of 2026-12-16's decision reversed, and only the narrow part: what she objected
to was a three-row textarea standing open on every page, and that is not what
came back. **Before this there was no way at all to give an item a reason after
the dialog at save time** — no box on the reading page, no field on the write
screen — which made "she is not going back to fill in the old ones" a decision
the code had already taken for her. All 121 imported items are reachable now.

**The accent rule follows the text.** `border-left` became
`border-inline-start`, so a Hebrew reason has its mark on the right, where the
words start. It had been drawing on the far side of the text since the box was
built; it took putting Hebrew in one to see it.

**Checked in a browser at 127.0.0.1, not against the database.** The empty
prompt, the click, the typing, the return to prose, the keyboard, and the
Hebrew side were all driven and watched; the save itself needs her signed-in
session, as everything on this page does.

## The reading page had no tags at all (2026-12-19)

Her words: *"it's also wired because in reading mode i dont see the tags so
something is off or not synced properly there, but i will also leave this one
until it bothers me again."*

**The instinct was right and the diagnosis was not**, and the difference
decided what to do about it. Nothing was out of step with the database: there
was **no markup for a tag in the reader at all**. Nothing had ever drawn one.
A glitch might heal on its own and is worth leaving until it annoys you twice;
an absence will not, and waiting only costs the time you spend wondering.

Where tags were, before today:

| | |
|---|---|
| A card in the stream, expanded | chips, clickable, filtering |
| The write screen | the editable field |
| **The reading page** | **nowhere** |

Which is the wrong way round: those are the two places you look when you are
*finding* something or *changing* it, and the missing one is where you look
when you are deciding what a thing actually is. It also meant the categoriser's
whole job was invisible on the page where its answer matters — it tags a PDF,
and the screen she opens next does not mention it.

**They sit under the title with the rest of the grey machinery**, above her own
reason, because what a thing has been called is the same kind of fact as what
kind of thing it is and when it was saved — and her reason, which is hers, stays
the last thing before the text. Nothing is drawn when there are none. Tapping
one filters the stream by it, exactly as on a card; `setTag` already closed the
reader, so that needed no new code.

**Checked** with a tagged item, an untagged one (nothing drawn, no empty row),
and a tap: the filter is set, the reader closes and the stream comes back.


## Tapping her own words, and where Back goes (2026-12-22)

Two things she noticed in one message, and they are the same thing: **editing
is a place rather than a mode**, so it needs a door in and a door out, and she
had complaints about both.

> *"i enter a full item screen, in order to edit it i must click edit. why?
> could we not just enter and use the cursor to activate the text field into
> edit mode?"*
>
> *"after i finish i click back and i stay on the same screen just not in edit
> mode. my expectation was to be moved back to the list view."*

### A tap and a drag are different things

The reason to think a tap could not mean "edit" was her own feature: selecting
text in the reader is how she highlights, asked for on 15 December in those
words. One click cannot be both.

**It does not have to be.** A drag leaves a selection behind and a tap does
not, so the two tell themselves apart without anything being guessed. Dragging
across a sentence still offers **Highlight**; tapping a word opens the piece
for writing. Put to her as a trade-off first — highlight your own writing, or
tap it to edit — and that framing was wrong: she can have both, and said she
wanted highlighting on her own writing too.

Three guards, and `test/markup.test.js` fails if any of them goes:

- a selection in the body wins (`selectionInBody`), so a drag is never an edit;
- an open highlight's tooltip wins (`state.mark`);
- **only her own notes** (`isPlainNote`). On a clipped article a tap is how she
  reads, and opening a hundred paragraphs for editing because she clicked them
  is the opposite of helpful. The pencil still opens those.

**The caret goes on the word she tapped**, which is the part worth building
rather than opening at the top. Two translations: `data-line` on each rendered
line says which line of the stored text it is — `renderPlain` draws one span per
line, so the numbering is exact, and it accounts for the blank lines that
separate blocks. Then `rawOffset` turns the character under the pointer into a
position in the text she typed, stepping over the `**` that are weight on
screen and characters in the field. Tapping the middle of a bold word lands in
the middle of that word, tested in the page: `**impo|rtant**`.

**Markdown gets no line numbers at all**, deliberately. Its blocks are rebuilt
rather than copied, so a line on screen is not a line in the field and any
number would be a wrong one.

**A text cursor over the words is the only thing that announces this.** It is
set on the reading page's body for her own notes and nowhere else — the same
move as the `+` on a tag pill: it turns a label into a button without a word of
instruction.

### Back follows what the item is, not which door she used

`docs/notes/writing.md` has the 19 December change that sent Back to the
reading page: she had summarised her first PDF and wanted to highlight it, and
the list was two screens away. That was right and it is still right. What was
wrong was the second half of the rule — **anything opened with the pencil** also
stayed on the reading page, and that is the case she is describing above.

Both readings are correct about different moments. Finishing a piece of her own
writing is leaving; finishing a summary of a paper she is about to mark is not.
So the rule now asks **what the item is**: an item holding a file stays on the
reading page, everything else goes to the list. `fromReader` is gone, which also
means the new way in behaves like the old one instead of the way out depending
on which of them she used.

**Checked** in the browser: tapping a bold word opens it with the caret inside
that word; dragging across a sentence offers Highlight and does not open
anything; a clipped article ignores a tap and carries no line numbers; Back
from a note lands on the list; Back from a PDF reopens it on the reading page;
the pencil still opens at the first character. 146 tests. **Not on her phone** —
a tap there is a finger, and iOS draws its own callout over a selection.

## A conversation about the open PDF (2026-12-26)

The reading page gained its first thing that answers back. The design, her three
decisions and the bug it has already had are in `docs/notes/decisions.md` under
"Asking about a PDF you have already summarised"; what belongs here is where it
sits and why.

**Under the body, above *Later thoughts*.** A question comes after reading and
before the thought it leads to, so it goes between them. It is a `<section>`
with the same top rule as the notes block, which makes the bottom of a reading
page three things in order: the paper, the questions about it, the thoughts
after it.

**The offer is `.wSummarise` wearing a different id.** Same grey italic serif,
same no-border, same hover. The two expensive things in this app now look like
each other and like nothing else in it, which is the only signal she has for
*this one costs money and waits to be asked*. Keep them matching.

**Her question and the answer are told apart by weight and a rule, not colour.**
Hers is `--ink` and semi-bold with a 2px border on the inline start; the answer
is `--ink-soft` and plain. Two tinted bubbles would have made a chat window out
of a reading page, and the reading page is the product.

**Each turn gets its own direction.** `baseDir` per turn, not on the thread — a
Hebrew question about an English paper is the ordinary case here, and both have
to sit against their own margin. `dir="auto"` would have been wrong for the same
first-strong reason it is always wrong; `docs/notes/text-and-direction.md`.

**Enter sends, Shift+Enter makes a line.** The one field in the app that works
this way. A question is almost always one line and waiting for a button press
would feel wrong in a conversation; everywhere else she writes, Enter is a
newline, because everywhere else she is writing rather than asking.

### A note's line breaks were being thrown away

Found while building this, and older than it. A note is written in a textarea
and shown in an `li`, and `.notes li` had no `white-space`, so **every line
break she typed in a later thought arrived as a space.** A thought in three
paragraphs rendered as one. Nobody noticed because nobody had written a long
one — a kept transcript is nothing *but* line breaks, which is how it surfaced.

`white-space: pre-wrap` on `.notes li` fixes it, and it fixes it **for
everything already stored**: the breaks were always in the database, only the
rendering lost them. So notes she wrote days ago may suddenly look different,
and that is them looking right for the first time.

## A note can be highlighted (2026-12-26)

**Her use, hours after the conversation shipped:** she kept a transcript, came
back to it, and tried to mark the line that answered her question —

> You: what is "reproaches" in this context?
> Claude: It means blaming or faulting himself…

— and could not. Nothing was broken. **Highlighting had only ever looked inside
`#rdBody`**, the item's own text, and a note is not in it. The conversation
panel is not in it either. So the most interesting sentence on the page was the
one sentence that could not be marked.

Offered three ways out, she chose the widest: **a highlight now remembers which
text it came from**, so a kept transcript *and* any later thought of her own can
be marked.

**`highlights.note_id`, null for the article.** Null on every highlight made
before today, because the article was the only markable thing there was. The
column is not bookkeeping: a highlight stores the words and goes looking for
them again when the page draws, so without it a mark taken from a note would be
hunted for in the article, never found, and silently stop drawing — **it would
look like it had worked and then lose it**, which is worse than not offering it.

**`.noteText` is the root, not the `<li>`.** The date under a note and the `AI`
beside a transcript are machinery; a quote that swallowed either would never
match the note's own text again.

**`paintReader` is now the only thing that draws the reader.** It rebuilds the
body and the notes from their stored text and then paints every mark on them,
which makes it idempotent by construction — calling it twice draws the same
page rather than marks on top of marks.

### Two bugs it uncovered, both older than it

**Highlighting a PDF's summary took away the link to the paper.** The three
places that redrew after a highlight each did
`$('rdBody').innerHTML = renderMarkdown(state.open.body)`, which rebuilds the
body **without the original appended under it** — so the *Open the original*
line vanished until she reloaded. That is the same loss `openItem` was fixed for
on 2026-12-19, reintroduced from a different direction. `state.bodyHtml` now
holds the body as `openItem` built it, link and all, and `paintReader` draws
from that.

**The same three lines rendered her own plain notes as markdown.** `openItem`
chooses `renderPlain` or `renderMarkdown` by what the item is; the redraws
always chose markdown. Highlighting a sentence in her own writing re-rendered it
under the rules her writing is explicitly not subject to. Nobody had highlighted
their own note yet, which is the only reason it had not been seen.

### And one the change could have introduced

`renderNotes` and `renderHighlights` ran beside each other in a `Promise.all`.
A mark is drawn into the note it came from, so the note has to be on the page
first — and in a `Promise.all` the two finish in whatever order the network
decides. On the slow half of those orders every mark inside a note would
silently not draw. The notes are awaited first now, and a test holds the order.

**Confirmed by her on the live site, 2026-12-26**, the day it was built: she
marked the line inside the kept transcript that had sent her looking for this in
the first place. The feature's first use was the use it was built for, which is
rare enough here to write down.

## No tooltip, then thrown into the editor (2026-12-27)

Her report, on a post pasted from Facebook: some lines could be highlighted, on
others no tooltip came, and touching the text to see why opened it for editing —
where there was no highlighting at all. Reproduced with a mouse, two causes:

- **A selection that ran past the text was refused.** Both ends had to be inside
  the body, so dragging a little below the last line gave nothing.
  `selectionInText` cuts the selection back to the text now.
- **A highlight she had just opened blocked the next one.** `state.mark` stayed
  set, so a new selection kept showing Note / Remove for the old one.

Two more found on the way. A **triple click** ends on an element rather than in
a text node, and its quote was stored in a form that could never be found again:
saved, and never drawn. And the tap that puts a selection away also opened the
editor; now it only puts it away (`tapDismisses`), and the next tap edits.

**Highlighting in the edit screen**, her ask: the same tooltip, the same row in
the table. A textarea can neither hold a mark nor say where its selection is, so
`#wShade` sits behind it with the same words, transparent, and only the yellow
shows. Two translations, both needed because the page does not show `**` or a
link's address: `quoteFromField` finds the words as the page will show them (it
puts an invisible character in the text, draws it, and looks where it came out),
and `findShown` in `format.js` finds them again in the field.

**Confirmed by her on the live site the same day**: *"it works."* On the
computer only: **not tested on her iPhone yet**, where iOS draws its own menu
over a selection and may cover ours.

## Changing a title (2026-12-28)

Her words: *"i can't edit the title, i am not sure how it's created, and i
myself can't edit it."* She was right about her own notes: the title was the
first line, and the write screen hides the field on purpose. So the title is
edited **on the reading page, by clicking it**, like the reason, on every kind
of item. The write screen did not change.

- **An untouched title follows the first line.** It used to freeze the first
  time a note was reopened. "Untouched" means the title still equals the first
  line; nothing is stored for it. A note whose title froze before today looks
  like one she named: clearing the title sets it right.
- **It is never saved empty.** Her own note goes back to its first line,
  anything else to the title it had before she clicked.
- **Emptying a note's text keeps its title**, so the change is still saved.

**Confirmed by her on the live site the same day**, with the click that opens an
item: *"it works on the live site, both worked, great."* iPhone not reported.

## The first touch did nothing on the iPhone (2026-12-28)

Her report, the day a click began opening the item. The likely cause: iOS plays
a touch as a mouse hover first, and if the hover makes something appear it can
stop there and hold the click back. `.tl:hover` made the bin appear. Hover
styles on an entry are now inside `@media (hover: hover)`, so a phone never sees
them. **Confirmed by her on her iPhone the same day**: one touch opens the item.
It could not be reproduced here: there is no Xcode on this Mac, and a desktop
browser at phone width does not do this.

## The browser's own Back (2026-12-28)

Her question: *"on both mobile and desktop the browser own back button appears
disabled, so the only way to do back is to scroll up and use the tool option."*
The app is one page that shows and hides its parts, so the browser never saw her
move.

**Being inside an item is one step in the history, reading or writing.** So Back
from the edit screen is the time line, not the reading page: her rule of
2026-12-26, that Back always leaves to the time line. Forward reopens the item.
The app's own Back takes the step out again, or the browser's button would stay
lit with nothing behind it. `enterInside`, `leaveInside`, `onBrowserBack`.

`history.back()` answers later, so opening an item right after Back could have
been closed by the late answer. `leaving` is the guard.

**The search page is not a step.** Back from there leaves the library, as before.

Tried in a browser with made-up rows. Not yet by her, and not on an iPhone.

## An edit moves an item to the top (2026-12-30)

Her decision: *"if i edited an item it moves to the top of the timeline AND get
an indication inside the item that keeps the creation time and add the edit
time."* It reverses the order kept since 2026-12-16 (`docs/notes/writing.md`,
"Both dates").

`editedAt`, `placeOf` and `byPlace` in `store.js` are the one rule. The order,
the month heading, the date in the margin and the label all come from it, so an
entry cannot move without saying why: `saved 4 Aug 2026 · edited today, 14:32`,
on the time line and under the title in the item.

- **What counts:** the text, title, author, reason, or an attached file. **Tags,
  highlights and thoughts do not**: they are rows of their own and never touch
  the item's `updated_at`.
- **Nothing before 2026-12-30 12:52 UTC counts** (`HER_EDITS_FROM`). The import and
  the bulk re-read stamped every clipping, and later so did only opening an item.
  Her rule: *"only update the "edit" if a "save" was done."* The price: a real
  edit from before that moment is not shown either. The dates are still stored.
- **The first three minutes are still the saving**, not an edit.
- **Looking is not editing.** Back always saves, so opening a note and leaving
  stamped it as edited. `saveWrite` now skips when nothing changed (`w.saved`).
  The same for clicking an empty title and leaving it.
- `endWrite` draws from the browser first and sends before it reloads the list,
  or an older answer could put the entry back in its old place.
- `when()` counts calendar days now. It counted 24-hour blocks, so an edit from
  last night could read "today".

Tried in a browser with made-up rows. Not yet by her on the live site.
